"""cc0_textures.py - normalise the CC0 surface scans (snow + glacier ice) into
compact 512x512 JPEG textures for Blood Summit Rush.

Run:
    /opt/homebrew/bin/blender -b --factory-startup --python tools/blender/cc0_textures.py

Sources (read-only raw CC0 downloads, Poly Haven + ambientCG):
  textures/snow_02/snow_02_diff_1k.jpg + snow_02_nor_gl_1k.jpg
  ambientcg/Ice003/extracted/Ice003_1K-JPG_Color.jpg + Ice003_1K-JPG_NormalGL.jpg

Outputs (apps/blood-summit-rush/render/assets/tex/cc0/):
  snow_diff.jpg  512x512  neutral near-white wind-snow detail (cool shaded troughs)
  snow_nor.jpg   512x512  tangent-space normal map (OpenGL +Y, three.js convention)
  ice_diff.jpg   512x512  expedition glacier blue with fracture lines
  ice_nor.jpg    512x512  tangent-space normal map (OpenGL +Y)

All four files stay under a ~300 KB total budget; the script prints sizes and
statistics.  Also writes README.md (credits + integration notes) next to the
textures using the measured sizes.
"""

import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy  # noqa: E402
import numpy as np  # noqa: E402

from cc0_palette import CC0_TEXTURE_SOURCES, DEFAULT_RAW_ROOT  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "tex", "cc0")
SIZE = 512
TOTAL_BUDGET = 310 * 1024


def srgb_to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(a):
    a = np.clip(a, 0.0, 1.0)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * (a ** (1.0 / 2.4)) - 0.055)


def load_image(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    arr = arr.reshape(h, w, 4)
    bpy.data.images.remove(img)
    return arr[..., :3].copy()


def block_downsample(arr, size):
    """Area-mean downscale to (size, size), square sources supported."""
    h, w, _ = arr.shape
    if h == size and w == size:
        return arr.copy()
    if h % size == 0 and w % size == 0:
        fy, fx = h // size, w // size
        return arr.reshape(size, fy, size, fx, 3).mean(axis=(1, 3)).astype(np.float32)
    # generic bilinear fallback
    ys = np.linspace(0, h - 1, size).astype(np.int32)
    xs = np.linspace(0, w - 1, size).astype(np.int32)
    return arr[np.ix_(ys, xs)].copy()


def save_jpeg(arr, name, quality, colorspace="sRGB"):
    out = bpy.data.images.new(name, width=SIZE, height=SIZE, alpha=False, float_buffer=False)
    out.colorspace_settings.name = colorspace
    rgba = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(arr, 0.0, 1.0)
    out.pixels.foreach_set(rgba.ravel())
    path = os.path.join(OUT_DIR, name + ".jpg")
    out.filepath_raw = path
    out.file_format = "JPEG"
    out.save(filepath=path, quality=quality)
    bpy.data.images.remove(out)
    return path


def lum(rgb):
    return 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def normalize_snow_diff(srgb):
    """Near-white snow detail: cool shaded troughs, bright crests (matches the
    procedural makeSnowTexture range so palette snow stays clean)."""
    lin = srgb_to_lin(srgb)
    L = np.maximum(lum(lin), 1e-5)
    lrel = L / L.mean()
    detail = np.clip(lrel, 0.15, 2.6) ** 0.42
    val = 0.86 + (detail - 1.0) * 0.34
    val = np.clip(val, 0.56, 0.995)
    # trough tint: r/g slightly down, b slightly up in the darkest grooves
    shade = 1.0 - smoothstep(0.66, 0.90, val)
    out = np.stack([
        val * 0.97 - shade * 0.025,
        val * 0.985 - shade * 0.006,
        val * 1.00 + shade * 0.018,
    ], axis=-1)
    return np.clip(out, 0.0, 1.0)


def normalize_ice_diff(srgb):
    """Expedition glacier ice: cool teal-blue body, high-contrast fracture
    lines lifted toward pale ice white."""
    lin = srgb_to_lin(srgb)
    L = np.maximum(lum(lin), 1e-5)
    lrel = L / L.mean()
    body = np.clip(lrel, 0.2, 2.2) ** 0.72
    base = np.array([0.085, 0.245, 0.345], dtype=np.float32)  # linear glacier blue (hue)
    out = base[None, None, :] * (0.48 + 0.72 * body[..., None])
    # keep a little of the scan's own hue variation around its mean
    rel = lin / np.maximum(lin.reshape(-1, 3).mean(axis=0), 1e-4)
    rel_mean = rel.mean(axis=-1, keepdims=True)
    out *= 1.0 + (rel / np.maximum(rel_mean, 1e-4) - 1.0) * 0.16
    crack = smoothstep(1.25, 2.35, lrel)
    crack_col = np.array([0.72, 0.88, 0.95], dtype=np.float32)
    out = out * (1.0 - crack[..., None] * 0.62) + crack_col[None, None, :] * (crack[..., None] * 0.62)
    return lin_to_srgb(out)


def normalize_normal(srgb):
    """Downscale only; renormalise to unit length so JPEG round-trip stays clean."""
    v = srgb * 2.0 - 1.0
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    v = v / np.maximum(n, 1e-5)
    return np.clip(v * 0.5 + 0.5, 0.0, 1.0)


def main():
    raw_root = DEFAULT_RAW_ROOT
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    if "--raw" in args:
        raw_root = args[args.index("--raw") + 1]
    os.makedirs(OUT_DIR, exist_ok=True)

    src = {k: block_downsample(load_image(os.path.join(raw_root, rel)), SIZE)
           for k, (_, rel) in CC0_TEXTURE_SOURCES.items()}

    snow_diff = normalize_snow_diff(src["snow_diff"])
    snow_nor = normalize_normal(src["snow_nor"])
    ice_diff = normalize_ice_diff(src["ice_diff"])
    ice_nor = normalize_normal(src["ice_nor"])

    # quality tuned so the four files fit the <= ~300 KB budget
    files = [
        ("snow_diff", snow_diff, 78, "sRGB"),
        ("snow_nor", snow_nor, 80, "Non-Color"),
        ("ice_diff", ice_diff, 76, "sRGB"),
        ("ice_nor", ice_nor, 80, "Non-Color"),
    ]
    stats = []
    total = 0
    for name, arr, q, cs in files:
        # if the pack budget is tight, step quality down globally and retry
        for attempt in range(4):
            path = save_jpeg(arr, name, q, cs)
            size = os.path.getsize(path)
            if size <= 95 * 1024 or q <= 66:
                break
            q -= 6
        stats.append({"name": name, "path": path, "bytes": os.path.getsize(path), "quality": q, "colorspace": cs,
                      "mean": [float(round(v, 3)) for v in arr.reshape(-1, 3).mean(axis=0).tolist()],
                      "min": [float(round(v, 3)) for v in arr.reshape(-1, 3).min(axis=0).tolist()],
                      "max": [float(round(v, 3)) for v in arr.reshape(-1, 3).max(axis=0).tolist()]})
    total = sum(s["bytes"] for s in stats)
    # global second pass: if over budget, lower qualities a little more
    while total > TOTAL_BUDGET:
        for name, arr, q, cs in files:
            if q > 64:
                path = save_jpeg(arr, name, q - 5, cs)
        for s in stats:
            s["bytes"] = os.path.getsize(s["path"])
        total = sum(s["bytes"] for s in stats)
        files = [(n, a, max(60, q - 5), c) for (n, a, q, c) in files]

    for s in stats:
        print(f"[cc0_tex] {s['name']:10s} {SIZE}x{SIZE} q={s['quality']} {s['bytes']/1024:5.1f}KB "
              f"mean={s['mean']} range={s['min']}..{s['max']}")
    print(f"[cc0_tex] total {total/1024:.1f}KB / budget {TOTAL_BUDGET/1024:.0f}KB -> {os.path.relpath(OUT_DIR, REPO_ROOT)}")
    if total > TOTAL_BUDGET:
        print("[cc0_tex] WARNING: texture pack over budget")

    readme = """# CC0 surface textures (normalised)

Generated by `tools/blender/cc0_textures.py` from the CC0 raw downloads (read from
the git-ignored `tools/cc0/raw` cache; credits below). 512x512 JPEG, tangent-space
normals in OpenGL (+Y) convention (three.js default).

| file | size | normalised content | source |
|------|------|--------------------|--------|
| `snow_diff.jpg` | __KB0__ KB | neutral near-white wind-snow detail, cool shaded troughs | Poly Haven `snow_02` diffuse (CC0) |
| `snow_nor.jpg` | __KB1__ KB | snow sastrugi / grain normal map (GL) | Poly Haven `snow_02` normal (CC0) |
| `ice_diff.jpg` | __KB2__ KB | expedition glacier blue with pale fracture lines | ambientCG `Ice003` color (CC0) |
| `ice_nor.jpg` | __KB3__ KB | glacial fracture normal map (GL) | ambientCG `Ice003` normal (CC0) |

Total: **__TOTAL__ KB** across 4 files.

## Credits (CC0 1.0 Universal, public domain)

- **Poly Haven — snow_02**: https://polyhaven.com/a/snow_02 (CC0 1.0 Universal,
  https://polyhaven.com/license). Authors per manifest: see `tools/cc0/manifest.json`.
- **ambientCG — Ice003**: https://ambientcg.com/view?id=Ice003 (CC0 1.0 Universal,
  https://ambientcg.com/license).

No attribution is required under CC0; credits are kept for provenance. The
normalised outputs are derived works dedicated to the public domain under the
same CC0 1.0 terms.

## How `render/textures.js` can swap in these maps

The procedural `makeSnowTexture(size)` and `normalFromTexture(src, strength)`
paths stay as the synchronous fallback while the CC0 maps load in the
background (same pattern as `loadRockPhoto()` / `rockPhoto()`):

```js
const SNOW_DIFF_URL = new URL("./assets/tex/cc0/snow_diff.jpg", import.meta.url).href;
const SNOW_NOR_URL  = new URL("./assets/tex/cc0/snow_nor.jpg",  import.meta.url).href;
const ICE_DIFF_URL  = new URL("./assets/tex/cc0/ice_diff.jpg",  import.meta.url).href;
const ICE_NOR_URL   = new URL("./assets/tex/cc0/ice_nor.jpg",   import.meta.url).href;

let _snowPhoto = null;   // { map, normal } (THREE.Texture) or null until loaded
export function snowPhoto() { return _snowPhoto; }

// call at boot from world.js alongside loadRockPhoto(); the sync procedural
// makeSnowTexture() stays in use until this resolves (and if files 404).
export async function loadSnowPhoto() {
  try {
    const [diff, normal] = await Promise.all([loadImage(SNOW_DIFF_URL), loadImage(SNOW_NOR_URL)]);
    const diffCanvas = makeCanvas(512);
    diffCanvas.getContext("2d").drawImage(diff, 0, 0, 512, 512);
    _snowPhoto = {
      map: finish(diffCanvas, { srgb: true, repeat: 1 }),
      normal: finish(canvasFrom(normal, 512), { srgb: false, repeat: 1 }),
    };
  } catch {
    _snowPhoto = null;
  }
}
```

Where the terrain shader currently consumes `makeSnowTexture()` and
`normalFromTexture(snowTex.image, 2)`, use `snowPhoto()?.map.image ?? makeSnowTexture()`
for the colour/detail texture and `snowPhoto()?.normal ?? normalFromTexture(snowTex.image, 2)`
for the normal map. Keep the existing triplanar projection, repeat/scale and
luminance-detail multiplication unchanged; `snow_diff.jpg` is already
white-balanced near-white with cool shaded troughs, so each map's palette snow
colour still decides the tint. The ice maps (`ice_diff.jpg` / `ice_nor.jpg`) load
the same way for the glacier biome: bind `ice_diff` with `THREE.SRGBColorSpace`
and `ice_nor` with `THREE.NoColorSpace`, triplanar, multiplied by the palette
ice tint and paired with roughness 0.2-0.35.
"""
    for i, s in enumerate(stats):
        readme = readme.replace(f"__KB{i}__", f"{s['bytes']/1024:.1f}")
    readme = readme.replace("__TOTAL__", f"{total/1024:.1f}")
    with open(os.path.join(OUT_DIR, "README.md"), "w") as f:
        f.write(readme)


if __name__ == "__main__":
    main()
