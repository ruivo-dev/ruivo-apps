# Blood Summit Rush — CC0 asset round (Blender normalisation)

CC0-only asset round: 10 scanned Poly Haven / ambientCG models and 4 snow/ice
surface maps normalised through headless Blender 5.3.1 into the expedition art
language (warm grey-brown rock, dark slate, snow accents) as a compact runtime
pack. Everything here is additive: the base hero pack, biome pack, `codec.js`,
`materials.js`, `world.js`, `textures.js`, docs and tests are untouched.

* Normalised models: `apps/blood-summit-rush/render/assets/models/cc0/`
  (`index.js`, `materials.js`, `models/*.js`, `src/*.glb`, `README.md`)
* Normalised textures: `apps/blood-summit-rush/render/assets/tex/cc0/`
  (`snow_diff.jpg`, `snow_nor.jpg`, `ice_diff.jpg`, `ice_nor.jpg`, `README.md`)
* Pipeline: `tools/blender/cc0_normalize.py`, `cc0_convert.py`,
  `cc0_textures.py`, `cc0_render_previews.py`, `cc0_palette.py`,
  `cc0_index.template.js`, `cc0_build_all.sh`, `verify_cc0.mjs`
* Verification: `node tools/blender/verify_cc0.mjs` → **PASS** (report in
  `qa-shots/blender/cc0/verify-report.txt`, data in `normalize_report.json`)

## Verification summary

* **10 models, 8,229 tris / 5,200 verts, 146.6 KB base64** (cap 9,000 tris);
  every model is inside its per-model budget.
* 0 degenerate triangles, 0 out-of-range indices, 0 non-unit normals, 0
  out-of-range colours, 0 inverted-winding triangles, all vertex colours finite
  and non-flat; closed model shells carry positive signed volume
  (`rock_07` 1.68 m³, `moon_rock_02` 0.39 m³) and scan shells that remain open
  (cliff sheets, lamp, branches, fire-pit ring) are reported as open.
* Pivot contract on every model: X/Z AABB centred at 0, ground contact y = 0,
  embedded skirt min.y = −0.10 m, +Y up, −Z forward. Exact bounds below.
* API contract matches the hero/biome packs:
  `listCC0Models`, `hasCC0Model`, `cc0MaterialNames`, `cc0MaterialSpec`,
  `cc0ModelInfo`, `cc0PackInfo`, `getCC0ModelData`, `createCC0Material`,
  `createCC0Geometry`, `createCC0Object`, `disposeCC0Object`,
  `disposeCC0Geometry`; base64 decode works through both `atob` and `Buffer`.
* Textures: 4 × 512×512 JPEG, **110.5 KB** total (budget ~300 KB).
* Previews: 16 Eevee renders in `qa-shots/blender/cc0/` (10 per-model hero
  shots + 4 detail/angle shots + `lineup_all.png` + true-scale `lineup_scale.png`).

## Normalisation pipeline (`tools/blender/cc0_normalize.py`)

1. Import raw glTF 1k scan + diffuse, bake node/world transforms into mesh data.
2. Clear imported custom normals; weld glTF seam-duplicated vertices
   (`remove_doubles`) so UV-island-split scans decimate as connected surfaces
   (earlier UV-split decimation shattered the cliff scans into shards).
3. Optional authored yaw (`rock_face_01/02`: 180° about +Y) so the detailed
   up-sloping cliff face points at −Z (front) and rises away from the corridor.
4. Uniform scale to game metres, then base-centre pivot (X/Z centred, min.y =
   −0.10 m embed skirt); re-seated once more after cleanup.
5. Decimate (collapse, triangulated) to per-model budget; multi-primitive lamp
   is split by material first so the glass panes (28 tris) and bulb (16 tris)
   keep their own primitives. Degenerate faces removed, re-triangulated.
6. Slot assignment per face on the final topology (`cc0_palette.CC0_SLOTS`):
   * rocks / cliff bands: `rock` + `snowRoof` cap patches driven by up-facing
     normal, height fraction and coherent noise patches, capped by `max_frac`
     (seeded per model, deterministic);
   * moon rocks: `stone` (dark slate);
   * stump / branches: `bark` (new CC0 slot) + `snowRoof` cap patches;
   * lamp: original material identity → body split at 16% height into `dark`
     cast-iron base and `metal` post, `glass` + `bulb` → `lantern`;
   * fire pit: rim → `stone`, low inner bed → `dark` ash, innermost up-facing
     centre → `warning` embers.
   Edges between different slots are split so every vertex belongs to one slot.
7. Bake scan diffuse into per-vertex linear RGB (`Col`, POINT domain): UV-sample
   at corners, bilinear on the raw 1k JPEG, average per vertex, normalise against
   the texture mean luminance, desaturate to 10–18% scan chroma, tint to the
   expedition palette, then add macro shading (normal-facing lift, fbm mottle,
   strata banding on `rock`/`stone`; cool snow shading with patchy mottle on
   `snowRoof`). Result is a linear multiplier on the slot base colour, exactly
   like the hero/biome packs.
8. Weighted Normal modifier (face-area + angle, weight 50), smooth shading, then
   folded-over sliver triangles whose 3 corner normals oppose the winding
   (1–6 per model from decimation/weighted-normal) are pruned and the modifier
   re-applied (max 3 passes) so verify sees zero inverted-winding triangles.
9. Export GLB (`export_vertex_color="ACTIVE"`, no UVs), convert via
   `cc0_convert.py` reusing `glb_to_js.py` BSM1 quantization and `../codec.js`.

`cc0/materials.js` imports the untouched base `../materials.js` and adds only
the CC0 slots: `rock` (warm grey-brown alpine rock), `bark` (weathered
grey-brown bark; extra slot for the forest-floor props), plus `snowRoof`,
`timber` and `lantern` with the same values as the biome pack so both packs
agree when instanced together. Base slots used: `stone`, `dark`, `metal`,
`warning`.

## Per-model results (runtime space: +Y up, −Z forward, metres)

| model | raw tris | tris | verts | JS KB | GLB KB | scale | bounds min → max (x, y, z) | material slots (tris) | silhouette / role |
|---|---|---|---|---|---|---|---|---|---|
| `rock_07` | 14,844 | 900 | 492 | 14.8 | 22.7 | 7.494 | (−0.628, −0.100, −1.201) → (0.628, 0.970, 1.201) | rock 852, snowRoof 48 | angular boulder, valley flanks / ridge edges |
| `rock_09` | 12,416 | 796 | 550 | 14.9 | 24.0 | 13.829 | (−0.513, −0.100, −0.997) → (0.513, 0.359, 0.997) | rock 650, snowRoof 146 | snow-capped slab / ledge rock |
| `rock_face_01` | 20,174 | 1,044 | 782 | 20.5 | 32.8 | 1.291 | (−3.183, −0.100, −2.471) → (3.183, 4.527, 2.471) | rock 814, snowRoof 230 | 6.4 m × 4.6 m single-sided cliff band (faces −Z, rises +Z) |
| `rock_face_02` | 29,564 | 1,091 | 649 | 18.9 | 29.0 | 1.699 | (−2.305, −0.100, −1.793) → (2.305, 4.115, 1.793) | rock 1058, snowRoof 33 | 4.6 m × 4.2 m overhanging cliff chunk (faces −Z) |
| `moon_rock_02` | 3,304 | 560 | 282 | 8.8 | 13.3 | 4.061 | (−0.501, −0.100, −0.510) → (0.501, 0.722, 0.510) | stone 560 | dark-slate blocky mesa stone |
| `moon_rock_04` | 7,636 | 559 | 282 | 8.8 | 13.3 | 6.330 | (−0.380, −0.100, −0.546) → (0.380, 0.244, 0.546) | stone 559 | dark-slate flat scree slab |
| `tree_stump_01` | 41,046 | 946 | 732 | 19.0 | 30.6 | 1.153 | (−0.821, −0.100, −0.916) → (0.821, 0.566, 0.916) | bark 736, snowRoof 210 | mossy old-growth stump / forest-floor detail |
| `dry_branches_medium_01` | 16,803 | 846 | 503 | 14.6 | 22.8 | 1.693 | (−0.896, −0.100, −1.097) → (0.896, 0.454, 1.097) | bark 779, snowRoof 67 | three fallen snow-dusted branches |
| `street_lamp_01` | 30,610 | 890 | 552 | 15.7 | 25.5 | 0.878 | (−0.309, −0.100, −0.167) → (0.309, 3.298, 0.167) | metal 762, dark 85, lantern 43 | 3.4 m alpine/city patrol lamp, amber lantern |
| `stone_fire_pit` | 3,887 | 597 | 364 | 10.5 | 17.9 | 0.794 | (−0.571, −0.100, −0.568) → (0.571, 0.208, 0.568) | stone 547, dark 46, warning 4 | 1.15 m expedition fire ring, ash bed + embers |
| **total** | — | **8,229** | **5,200** | **146.6** | — | — | cap 9,000 tris | 19 slots defined (5 added) | |

GLB sources: `render/assets/models/cc0/src/<name>.glb`; model modules:
`render/assets/models/cc0/models/<name>.js`.

## Textures (`render/assets/tex/cc0/`)

| file | size | normalised content | raw CC0 source |
|---|---|---|---|
| `snow_diff.jpg` | 14.5 KB | neutral near-white wind-snow detail, cool shaded troughs (mean sRGB 0.83/0.85/0.86, range 0.63–0.90) | Poly Haven `snow_02` diffuse 1k |
| `snow_nor.jpg` | 51.6 KB | snow grain/sastrugi normal (OpenGL +Y) | Poly Haven `snow_02` normal 1k |
| `ice_diff.jpg` | 36.3 KB | expedition glacier blue with pale fracture lines (mean sRGB 0.38/0.59/0.67) | ambientCG `Ice003` Color 1k |
| `ice_nor.jpg` | 8.0 KB | glacial fracture normal (OpenGL +Y) | ambientCG `Ice003` NormalGL 1k |
| **total** | **110.5 KB** | 512×512 JPEG | CC0 1.0 Universal |

Credits and the exact texture swap snippet are in `tex/cc0/README.md`.
(Poly Haven `snow_02` was chosen over `snow_03`: `snow_03` is a grass/rock mix,
while `snow_02` is clean snow matching the snow detail role.)

## Previews (`qa-shots/blender/cc0/`)

* Per-model hero shots: `rock_07.png`, `rock_09.png`, `rock_face_01.png`,
  `rock_face_02.png`, `moon_rock_02.png`, `moon_rock_04.png`,
  `tree_stump_01.png`, `dry_branches_medium_01.png`, `street_lamp_01.png`,
  `stone_fire_pit.png`
* Detail / alt angles: `rock_face_01_angle.png`, `rock_face_02_angle.png`,
  `street_lamp_01_closeup.png`, `stone_fire_pit_top.png`
* Lineups: `lineup_all.png` (normalised cells), `lineup_scale.png`
  (true relative metres at scale 1)

Iteration history: pass 1 showed UV-seam-split scans shattering under collapse
decimation and cliff faces facing away from the front → added vertex weld and
180° yaw for cliff scans; pass 2 showed over-snowed branches and orange timber →
added `bark` slot, reduced branch snow cap, stronger rock/stone vertex-colour
contrast; pass 3 finalised snow cap fractions, stone strata, smaller ember patch,
then pruned folded sliver triangles so weighted normals verify clean.

## Integration guide — `render/world.js`

Import the pack (do not edit existing packs; they stay as-is):

```js
import {
  createCC0Geometry, createCC0Material, createCC0Object, cc0ModelInfo,
  disposeCC0Object, listCC0Models,
} from "./assets/models/cc0/index.js";
```

* **Placement**: seat on terrain with the existing `heightAt(x, z)` helper
  (`seatBase()` in `biome.js` already samples the footprint and presses in by
  `embed`). The CC0 pivot has an explicit −0.1 m skirt, so `y = seatBase(..., embed=0.08)`
  hides the base cleanly; rotate `rock_face_01/02` so their −Z relief faces the
  corridor (`yaw = tangentYaw(z) + Math.PI` when placed on the left flank, or
  `tangentYaw(z)` on the right — the detailed slope faces local −Z). Place cliff
  bands with their back (+Z) pressed into the slope (offset 18–70 m from the
  corridor centreline, scaled 1.0–1.8) so the single-sided sheet reads as an
  exposed cliff face; never mirror (`scale.x = -1`) or the winding flips.
* **Per map** (map ids match `biome.js` `MAP_STYLE`):
  * **0 The Peak** (warm golden hour): `rock_face_01/02` cliff bands on both
    flanks below the saddle (z −300…−2500, offsets 35–90 m, scale 1.1–1.5);
    `rock_07/09` boulders scattered 14–40 m off the lane every ~140 m;
    `tree_stump_01` + `dry_branches_medium_01` forest-floor clusters at 10–22 m
    (2–3 branches + 1 stump per cluster); `street_lamp_01` pair flanking the
    lodge approach (z ≈ −1460, offset ±7 m) and the two patrol gates
    (z ≈ −380, −1000); `stone_fire_pit` camp with stump/branches near the lodge
    turn-out (z ≈ −1360, 16 m off-lane) — lantern/warning slots feed the
    existing pulse system (warm tint `0xffd6a0`, emissive `0xffb347`).
  * **1 Needle Ridge** (cold steel blue): `rock_face_01/02` tight against the
    chute walls (offsets 22–58 m, scale 1.2–1.7, tint `0xc3d0e0` on `rock`);
    `moon_rock_02/04` screes at spire bases plus `rock_07/09`; one lamp pair at
    the start gate with cool override (`tint 0xcfe9ff`, `emissive 0x7cc8ff`);
    optional `stone_fire_pit` at the mid-course ledge (z ≈ −1390).
  * **2 Hollow Giant** (bone + snow hollow): `rock_face_01/02` as bowl-rim
    walls around z ≈ −1200…−2800 (offsets 60–110 m, scale 1.4–1.8);
    `moon_rock_02/04` + `rock_07/09` scree around ribcage feet; stump, branches
    and one `stone_fire_pit` camp on the hollow floor off-lane.
  * **3 Redhorn** (red dusk rock): `rock_face_02/01` as mesa steps/cliff bands
    with warm red override (`createCC0Material("rock", { tint: 0xd98a66 })` or
    per-map material map); `rock_07/09` terrace boulders; `moon_rock_04/02`
    rubble; `street_lamp_01` + `stone_fire_pit` at derrick/obelisk camps
    (lantern `emissive 0xff6a2a`, `warning 0xff5a26`).
  * **4 Gale Pass** (cold steel, wind): `rock_face_01/02` exposed wind-scoured
    bands with their baked snow caps (offsets 30–80 m); `rock_07/09` +
    `moon_rock_02/04` boulder/scree lines along the flank; lamp pairs with
    ice-blue override (`color 0xbfe6ff`, `emissive 0x7cc8ff`) at lane pinch
    points; fire pit + stump/branches cluster as a wind-break camp.
  * **5 Glassfall** (city/violet dusk): `street_lamp_01` lining the crystal
    approach with violet override (`emissive 0xff4fd0`, `intensity 1.8`,
    `metal tint 0xd6c4ee`); `rock_face_01/02` as dark basalt backdrop (cool
    `rock` tint 0xb8a8d8); `moon_rock_02/04` rubble at spire feet; keep
    stump/branches to the outer fringes.
  * **6 Glacier Bores** (glacier): `rock_face_01/02` as ice-scoured blue-grey
    walls (`rock` tint `0xb0cfe6`); `rock_07/09` + `moon_rock_02/04`
    ice-crusted boulder fields; `stone_fire_pit` camps near wrecks; lamp with
    cyan override (`0x7fe3ff`); sparse frozen stump/branches. Pair this map
    with the `ice_diff.jpg` / `ice_nor.jpg` maps below.
* **Instancing / cost**: total pack is 5,200 verts / 8,229 tris across 10 models.
  For repeated rocks/branches/stumps use one `InstancedMesh` per material slot
  (reuse the `createCC0Geometry()` parts, as `assets/kit.js` does for the hero
  pack); use `createCC0Object()` for the few unique lamps and fire pits. Share
  one `{ slot: Material }` map per map/theme (build with
  `createCC0Material(slot, overrides)`), dispose via `disposeCC0Object()` /
  geometry dispose in `World.dispose()` next to `this._biome?.dispose()`.
  Emissive pulses: animate `lantern` and `warning` emissiveIntensity with a
  small sin curve (as `biome.js` does) — `stone_fire_pit` `warning` has only 4
  tris but reads as glowing embers in the ash bed.

## Integration guide — `render/textures.js`

`render/assets/tex/cc0/` already holds the normalised maps, so `textures.js`
needs no binary blobs and no new vendor deps:

```js
const SNOW_DIFF_URL = new URL("./assets/tex/cc0/snow_diff.jpg", import.meta.url).href;
const SNOW_NOR_URL  = new URL("./assets/tex/cc0/snow_nor.jpg",  import.meta.url).href;
const ICE_DIFF_URL  = new URL("./assets/tex/cc0/ice_diff.jpg",  import.meta.url).href;
const ICE_NOR_URL   = new URL("./assets/tex/cc0/ice_nor.jpg",   import.meta.url).href;

let _snowPhoto = null;            // { map, normal } (THREE.Texture) or null
export function snowPhoto() { return _snowPhoto; }
export async function loadSnowPhoto() {
  try {
    const [diff, normal] = await Promise.all([loadImage(SNOW_DIFF_URL), loadImage(SNOW_NOR_URL)]);
    const c = makeCanvas(512);
    c.getContext("2d").drawImage(diff, 0, 0, 512, 512);
    const cn = makeCanvas(512);
    cn.getContext("2d").drawImage(normal, 0, 0, 512, 512);
    _snowPhoto = {
      map: finish(c, { srgb: true, repeat: 1 }),
      normal: finish(cn, { srgb: false, repeat: 1 }),
    };
  } catch { _snowPhoto = null; }
}
```

* In `scene.js` (where `loadRockPhoto()` and `applyRockPhoto()` are awaited at
  boot) call `loadSnowPhoto()` then `applySnowPhoto(snowPhoto())`.
* In `world.js`, mirror `rockTexture()` / `rockNormalTexture()` /
  `applyRockPhoto()`: `snowTexture()` returns `snowPhoto()?.map ?? makeSnowTexture()`
  and a new `snowNormalTexture()` returns `snowPhoto()?.normal ?? null`. Add
  `uSnowN: { value: snowNormalTexture() }` to the terrain material uniforms and
  swap its `.value.image` in `applySnowPhoto()` (no rebuild, same pattern as
  `applyRockPhoto`).
* Shader: keep `uSnow` sampled exactly where it is (`texture2D(uSnow, wp.xz *
  0.085 + vec2(wp.y * 0.06, wp.y * 0.045)).r` → `snowCol *= 0.87 + sn * 0.22`);
  `snow_diff.jpg` is already white-balanced near-white (mean R ≈ 0.83), so the
  formula stays in range and the per-map palette snow colour still owns the
  tint. Keep the procedural fallback when `uSnowN` is a null/placeholder 1×1
  texture.
* Snow micro-normal: in the `normal_fragment_maps` block, when `uSnowN` is
  available replace the two `tnoiseGrad(suv …)` evaluations with a tangent-space
  lookup along the same wind-aligned `suv` (`vec3 sn = texture2D(uSnowN, suv *
  0.11).xyz * 2.0 - 1.0; wn2 += (vec3(wind.x, 0.0, wind.y) * sn.x +
  vec3(-wind.y, 0.0, wind.x) * sn.y) * 0.16 * gSnowAmt * fade;`), keeping the
  existing fade/strength rules and the rock-normal branch untouched.
* Glacier ice: bind `ice_diff.jpg` (`THREE.SRGBColorSpace`) and `ice_nor.jpg`
  (`THREE.NoColorSpace`) with the same triplanar projection as rock (scales
  0.03–0.12), multiply by the palette ice tint (`uIceColor`, or use it in place
  of the `uTheme > 1.5` crevasse streaks for a scanned-ice look), plus the
  existing roughness ~0.2–0.35 ice branch.

## Licence

All raw sources are CC0 1.0 Universal (Poly Haven `rock_07`, `rock_09`,
`rock_face_01`, `rock_face_02`, `moon_rock_02`, `moon_rock_04`,
`tree_stump_01`, `dry_branches_medium_01`, `street_lamp_01`, `stone_fire_pit`,
`snow_02`; ambientCG `Ice003`). Manifest with URLs, authors and SHA-256 hashes:
`tools/cc0/manifest.json` in the asset-fetch worktree. No attribution is
required under CC0; credits are kept in `tex/cc0/README.md` and in
`tools/blender/cc0_palette.py`.

## Notes / follow-ups

* Raw downloads are read read-only from the git-ignored
  `tools/cc0/raw` cache; no downloads are performed by this pipeline. Override
  with `--raw DIR` on the Blender scripts or `RAW_DIR=... tools/blender/cc0_build_all.sh`.
* Rebuild everything: `tools/blender/cc0_build_all.sh`
  (`SKIP_PREVIEWS=1` skips the ~100 s Eevee pass).
* `rock_face_01/02` are single-sided open scan sheets (intended for terrain
  backing); if you need camera-facing back sides, clone the geometry with flipped
  winding in the integration rather than changing the pack.
* Moon rock silhouettes follow the rounded raw scans; they read as dark slate
  blocks/ slabs. If a sharper faceted scree look is wanted later, add a planar
  decimate pass or a hand-built variation in a follow-up round.
* Integration into `world.js` / `textures.js` is intentionally left to the
  separate integration workstream (this branch only adds new files).
