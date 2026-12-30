"""cc0_normalize.py - headless Blender CC0 scan normaliser for Blood Summit Rush.

Turns the raw Poly Haven / ambientCG scanned models (glTF 1k + textures) into
compact, style-consistent game props:

  1. import raw glTF, bake node/world transforms into mesh data
  2. normalise size + pivot: base centre on X/Z, ground contact at y=0,
     embed skirt at y=-0.1 m (+Y up, -Z forward)
  3. per-object Decimate (collapse) to the model's triangle target
  4. clean degenerate faces, triangulate
  5. assign expedition material slots per face (rock / stone / timber / metal /
     dark / snowRoof / lantern / warning) and split edges on slot boundaries
  6. UV-sample the raw 1k diffuse texture into linear RGB, normalise it against
     its own mean, desaturate and tint into the expedition palette, then write
     the result as a per-vertex (POINT domain) linear colour attribute "Col"
     (vertex colours are multipliers on the slot base colour, matching the
     runtime JS pack and palette.py)
  7. Weighted Normal modifier (face area + angle), smooth shading
  8. join to one mesh, export GLB to render/assets/models/cc0/src/<name>.glb

Run:
    /opt/homebrew/bin/blender -b --factory-startup \
        --python tools/blender/cc0_normalize.py -- [--only name[,name]] [--raw DIR]

The exported GLBs are converted to the runtime JS pack by cc0_convert.py.
"""

import argparse
import json
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy  # noqa: E402
import bmesh  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import cc0_palette as P  # noqa: E402
from palette import srgb_to_linear_channel  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
CC0_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "cc0")
SRC_DIR = os.path.join(CC0_DIR, "src")
QA_DIR = os.path.join(REPO_ROOT, "qa-shots", "blender", "cc0")
REPORT_JSON = os.path.join(QA_DIR, "normalize_report.json")

# Per-material decimation budgets for multi-primitive scans (lamp keeps glass
# panes and bulb as their own small primitives so they survive decimation).
PER_MATERIAL_TRIS = {
    "street_lamp_01": {
        "street_lamp_01": 856,
        "street_lamp_01_glass": 28,
        "street_lamp_01_bulb": 16,
    },
}
# Models whose separate glTF node meshes get proportional decimation budgets
# (dry_branches_medium_01 has three branch objects; split evenly-ish by source
# triangle share).
PROPORTIONAL_OBJECTS = {"dry_branches_medium_01"}

CANON_SLOT_ORDER = ["rock", "stone", "bark", "timber", "metal", "dark", "snowRoof", "lantern", "warning"]
SHADED_SLOTS = {"rock", "stone", "bark", "timber"}


# --------------------------------------------------------------------------- math helpers

def clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else hi if x > hi else x


def smoothstep(a, b, x):
    if a == b:
        return 0.0 if x < a else 1.0
    t = clamp((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def hash2(x, y):
    s = math.sin(x * 127.1 + y * 311.7 + 17.31) * 43758.5453
    return s - math.floor(s)


def vnoise2(x, y):
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = x - ix, y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    a = hash2(ix, iy)
    b = hash2(ix + 1, iy)
    c = hash2(ix, iy + 1)
    d = hash2(ix + 1, iy + 1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy


def fbm2(x, y, octaves=3):
    v = 0.0
    amp = 0.5
    norm = 0.0
    for _ in range(octaves):
        v += vnoise2(x, y) * amp
        norm += amp
        x = x * 2.03 + 13.7
        y = y * 2.03 + 7.3
        amp *= 0.5
    return v / norm


def to_gltf(v):
    """Blender (x, y, z) Z-up -> glTF (x, z, -y) Y-up."""
    return Vector((v.x, v.z, -v.y))


def mesh_gltf_bounds(objs):
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for ob in objs:
        for v in ob.data.vertices:
            p = to_gltf(v.co)
            for i in range(3):
                if p[i] < mn[i]:
                    mn[i] = p[i]
                if p[i] > mx[i]:
                    mx[i] = p[i]
    return mn, mx


# --------------------------------------------------------------------------- texture sampler

class DiffuseSampler:
    """Bilinear UV sampler over the raw 1k diffuse JPEG (linear RGB output)."""

    def __init__(self, path):
        img = bpy.data.images.load(path, check_existing=False)
        w, h = img.size
        arr = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        self.w, self.h = w, h
        self.arr = arr.reshape(h, w, 4)[:, :, :3]
        bpy.data.images.remove(img)
        # Blender stores JPEG pixels sRGB-encoded; build a linear lookup table
        # (256-entry LUT is plenty for 8-bit source data).
        lut = np.arange(256, dtype=np.float32) / 255.0
        self.lut = np.where(lut <= 0.04045, lut / 12.92, np.clip((lut + 0.055) / 1.055, 0, None) ** 2.4).astype(
            np.float32
        )
        self.mean = self._mean_linear()
        self.mean_lum = max(1e-5, 0.2126 * self.mean[0] + 0.7152 * self.mean[1] + 0.0722 * self.mean[2])

    def _to_lin_index(self, srgb):
        return np.clip(np.rint(srgb * 255.0), 0, 255).astype(np.int32)

    def _mean_linear(self):
        idx = self._to_lin_index(self.arr)
        lin = self.lut[idx]
        return lin.reshape(-1, 3).mean(axis=0)

    def sample(self, u, v):
        u = u - math.floor(u)
        v = v - math.floor(v)
        x = u * self.w - 0.5
        y = v * self.h - 0.5
        x0 = math.floor(x)
        y0 = math.floor(y)
        fx = x - x0
        fy = y - y0
        x1 = (x0 + 1) % self.w
        y1 = (y0 + 1) % self.h
        x0 %= self.w
        y0 %= self.h
        a = self.arr[y0, x0]
        b = self.arr[y0, x1]
        c = self.arr[y1, x0]
        d = self.arr[y1, x1]
        s = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
        idx = self._to_lin_index(s)
        return (float(self.lut[idx[0]]), float(self.lut[idx[1]]), float(self.lut[idx[2]]))


# --------------------------------------------------------------------------- grading

def grade_color(slot, lin, tex_mean, tex_mean_lum, ny, pos, seed):
    """Normalise a sampled linear scan colour into the expedition palette."""
    g = P.CC0_GRADES[slot]
    r, gg, b = lin
    lum = max(1e-6, 0.2126 * r + 0.7152 * gg + 0.0722 * b)
    lum_rel = clamp(lum / tex_mean_lum, 0.05, 3.0)
    if slot == "snowRoof":
        # Snow caps: bright cool tops, blue-grey shaded undersides, soft
        # patchy mottle; scan luminance only nudges the result.
        mot = fbm2(pos[0] * 2.6 + seed, pos[2] * 2.6 + seed * 1.7, 2)
        val = 0.80 + 0.13 * smoothstep(-0.1, 0.95, ny) + 0.09 * (mot - 0.5) + 0.025 * clamp(lum_rel - 1.0, -1.0, 1.0)
        t = g["tint"]
        return (
            clamp(val * t[0], g["lo"], g["hi"]),
            clamp(val * t[1], g["lo"], g["hi"]),
            clamp(val * t[2], g["lo"], g["hi"]),
        )
    k = g["m0"] * (lum_rel ** g["contrast"])
    # macro shading for natural surfaces: surface-facing lift (pseudo-AO),
    # patchy mottle, and soft horizontal strata banding so vertex colours keep
    # carrying rock/bark structure even after aggressive decimation
    shade = 1.0
    if slot in SHADED_SLOTS:
        shade = 0.84 + 0.18 * smoothstep(-0.55, 0.8, ny)
        shade *= 0.93 + 0.14 * fbm2(pos[0] * 2.7 + seed, pos[2] * 2.7 + seed * 2.1, 2)
        if slot in ("rock", "stone"):
            band = fbm2(pos[0] * 0.9 + seed * 0.7, pos[2] * 0.9 + seed, 2)
            strata = 0.5 + 0.5 * math.sin(pos[1] * 5.2 + band * 4.2 + seed)
            amp = 0.24 if slot == "stone" else 0.18
            shade *= (1.0 - amp * 0.5) + amp * strata
    k *= shade
    out = []
    for i, c in enumerate((r, gg, b)):
        rel = (c / max(1e-5, tex_mean[i])) / max(lum_rel, 0.05)
        v = k * (1.0 + (rel - 1.0) * g["sat"]) * g["tint"][i]
        out.append(clamp(v, g["lo"], g["hi"]))
    return tuple(out)


# --------------------------------------------------------------------------- blender ops helpers

def select_only(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply_modifier(ob, mod):
    select_only(ob)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def weld_mesh(ob, dist=1e-5):
    """Merge glTF seam-duplicated vertices (keeps per-loop UVs) so collapse
    decimation works on connected surfaces instead of UV-island fragments."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(me)
    bm.free()
    me.update()


def clean_mesh(ob, dist=2e-5):
    """Delete zero-area faces + loose verts, then triangulate."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    dead = [f for f in bm.faces if f.calc_area() < dist * dist]
    if dead:
        bmesh.ops.delete(bm, geom=dead, context="FACES")
    loose_v = [v for v in bm.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context="VERTS")
    loose_e = [e for e in bm.edges if not e.link_faces]
    if loose_e:
        bmesh.ops.delete(bm, geom=loose_e, context="EDGES")
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(me)
    bm.free()
    me.update()


def decimate_to(ob, target_tris):
    """Collapse-decimate + triangulate one object to ~target_tris."""
    me = ob.data
    tri = ob.modifiers.new("tri0", "TRIANGULATE")
    tri.quad_method = "BEAUTY"
    tri.ngon_method = "BEAUTY"
    apply_modifier(ob, tri)
    cur = tri_count(ob)
    if cur <= target_tris:
        return
    ratio = max(0.002, min(0.999, target_tris / float(cur)))
    dec = ob.modifiers.new("dec", "DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = ratio
    dec.use_collapse_triangulate = True
    dec.use_symmetry = False
    apply_modifier(ob, dec)
    tri = ob.modifiers.new("tri1", "TRIANGULATE")
    tri.quad_method = "BEAUTY"
    tri.ngon_method = "BEAUTY"
    apply_modifier(ob, tri)
    cur = tri_count(ob)
    # second pass if collapse overshot the budget
    if cur > target_tris * 1.05:
        ratio = max(0.03, target_tris / float(cur) * 0.985)
        dec = ob.modifiers.new("dec2", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = ratio
        dec.use_collapse_triangulate = True
        apply_modifier(ob, dec)
        tri = ob.modifiers.new("tri2", "TRIANGULATE")
        tri.quad_method = "BEAUTY"
        tri.ngon_method = "BEAUTY"
        apply_modifier(ob, tri)
    clean_mesh(ob)


# --------------------------------------------------------------------------- slot assignment

def assign_slots(name, me, orig_names):
    """Return (slot_names_ordered, face_slot_names). Runs on a bmesh copy so
    slot-boundary edges can be split before vertex colours are computed."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bm.faces.index_update()
    bm.normal_update()
    rule = P.CC0_SLOTS[name]
    base = rule["base"]

    # gltf-space vertex bounds for height / radius rules
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    gpts = []
    for v in bm.verts:
        p = to_gltf(v.co)
        gpts.append((p.x, p.y, p.z))
        for i in range(3):
            mn[i] = min(mn[i], p[i])
            mx[i] = max(mx[i], p[i])
    ext = [mx[i] - mn[i] for i in range(3)]
    cx = 0.5 * (mn[0] + mx[0])
    cz = 0.5 * (mn[2] + mx[2])

    face_slot = []
    if "lamp" in rule:
        lr = rule["lamp"]
        split_y = mn[1] + lr["split"] * ext[1]
        for f in bm.faces:
            c = to_gltf(f.calc_center_median())
            on = orig_names[f.index] if f.index < len(orig_names) else ""
            if "glass" in on:
                face_slot.append(lr["glass"])
            elif "bulb" in on:
                face_slot.append(lr["bulb"])
            else:
                face_slot.append("dark" if c.y < split_y else base)
    elif "fire" in rule:
        fr = rule["fire"]
        max_r = 0.0
        for (x, y, z) in gpts:
            max_r = max(max_r, math.hypot(x - cx, z - cz))
        max_r = max(max_r, 1e-5)
        bed_y = mn[1] + 0.32 * ext[1]
        for f in bm.faces:
            c = to_gltf(f.calc_center_median())
            n = to_gltf(f.normal)
            r = math.hypot(c.x - cx, c.z - cz) / max_r
            if r < fr["bed_r"] and c.y < bed_y:
                if r < fr["ember_r"] and n.y > 0.15:
                    face_slot.append("warning")
                else:
                    face_slot.append("dark")
            else:
                face_slot.append(base)
    elif "snow_cap" in rule:
        sr = rule["snow_cap"]
        span = max(ext[0], ext[2], 1e-5)
        freq = sr.get("freq", 2.4 / span)
        cands = []
        for f in bm.faces:
            c = to_gltf(f.calc_center_median())
            n = to_gltf(f.normal)
            h = (c.y - mn[1]) / max(ext[1], 1e-6)
            if n.y >= sr["ny"] and h >= sr["min_h"]:
                nz = fbm2(c.x * freq + sr["seed"], c.z * freq + sr["seed"] * 1.7, 2)
                cands.append((nz, f.index))
        max_faces = int(len(bm.faces) * sr["max_frac"])
        chosen = set()
        if cands and max_faces > 0:
            # cands is sorted strongest-noise first, so the strongest coherent
            # patches survive the max_frac cap.
            cands.sort(key=lambda t: (-t[0], t[1]))
            keep = [idx for (nz, idx) in cands if nz >= sr["noise"]]
            if len(keep) > max_faces:
                keep = keep[:max_faces]
            chosen = set(keep)
        face_slot = [("snowRoof" if f.index in chosen else base) for f in bm.faces]
    else:
        face_slot = [base] * len(bm.faces)

    # deterministic slot order
    used = set(face_slot)
    slots = [s for s in CANON_SLOT_ORDER if s in used]
    for s in sorted(used):
        if s not in slots:
            slots.append(s)
    slot_index = {s: i for i, s in enumerate(slots)}
    for f in bm.faces:
        f.material_index = slot_index[face_slot[f.index]]

    # split edges lying between faces of different slots so each vertex has a
    # single slot (clean per-vertex colour baking and runtime primitive split)
    boundary = [
        e for e in bm.edges
        if len(e.link_faces) == 2 and e.link_faces[0].material_index != e.link_faces[1].material_index
    ]
    if boundary:
        bmesh.ops.split_edges(bm, edges=boundary)
        bm.faces.ensure_lookup_table()
        bm.normal_update()

    # face slot lookup after split (material_index preserved; face order may
    # shift, so re-derive from face.material_index)
    # replace material slots BEFORE writing the bmesh so face material indices
    # are kept (clearing slots afterwards would clamp every face to index 0)
    me.materials.clear()
    for s in slots:
        mat = bpy.data.materials.new(s)
        mat.use_nodes = True
        me.materials.append(mat)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return slots


# --------------------------------------------------------------------------- main per-model

def normalize_model(name, raw_root):
    spec = P.CC0_BUILD[name]
    budget_lo, budget_hi = P.CC0_TRI_BUDGET[name]
    target = spec["tris"]
    raw_dir = os.path.join(raw_root, "models", name)
    gltf_path = os.path.join(raw_dir, name + "_1k.gltf")
    if not os.path.exists(gltf_path):
        raise FileNotFoundError(gltf_path)
    diff_path = os.path.join(raw_dir, "textures", name + "_diff_1k.jpg")
    if not os.path.exists(diff_path):
        raise FileNotFoundError(diff_path)
    seed = (sum(ord(c) for c in name) % 97) * 0.17 + 1.3

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gltf_path)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # bake world transforms into mesh data
    for ob in meshes:
        mw = ob.matrix_world.copy()
        ob.parent = None
        ob.matrix_world = mw
    bpy.context.view_layer.update()
    for ob in meshes:
        ob.data.transform(ob.matrix_world)
        ob.matrix_world = Matrix.Identity(4)
        ob.data.update()
        if len(ob.data.uv_layers) == 0:
            raise RuntimeError(f"{name}: {ob.name} has no UV layer")
        ob.data.uv_layers[0].name = "UVMap"

    # optional authored yaw (degrees about glTF +Y / Blender +Z) before scale:
    # turns the cliff-face scans so their detailed up-sloping side faces the
    # glTF front (-Z) and rises away from the corridor.
    yaw = spec.get("yaw", 0.0)
    if abs(yaw) > 1e-6:
        Rz = Matrix.Rotation(math.radians(yaw), 4, "Z")
        for ob in meshes:
            ob.data.transform(Rz)
            ob.data.update()

    # ---- normalise size + pivot (base centre X/Z, ground contact y=0, skirt -0.1)
    mn, mx = mesh_gltf_bounds(meshes)
    ext = [mx[i] - mn[i] for i in range(3)]
    kind, metres = spec["size"]
    if kind == "max":
        s = metres / max(ext)
    elif kind == "height":
        s = metres / max(ext[1], 1e-6)
    else:
        raise ValueError(kind)
    for ob in meshes:
        ob.data.transform(Matrix.Scale(s, 4))
        ob.data.update()
    mn, mx = mesh_gltf_bounds(meshes)
    dx = -0.5 * (mn[0] + mx[0])
    dz = -0.5 * (mn[2] + mx[2])
    dy = -P.CC0_EMBED - mn[1]
    # gltf (x, y, z) = blender (x, z, -y)
    T = Matrix.Translation((dx, -dz, dy))
    for ob in meshes:
        ob.data.transform(T)
        ob.data.update()

    # ---- weld seam-split glTF vertices + clear imported custom normals so the
    # scan behaves as one connected surface for decimation
    for ob in meshes:
        select_only(ob)
        try:
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        except Exception:
            pass
        weld_mesh(ob)

    # ---- split multi-material primitives (lamp) before decimation
    if name in PER_MATERIAL_TRIS:
        for ob in list(meshes):
            if len(ob.data.materials) > 1:
                select_only(ob)
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_all(action="SELECT")
                bpy.ops.mesh.separate(type="MATERIAL")
                bpy.ops.object.mode_set(mode="OBJECT")
        meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    # ---- decimate per object
    src_counts = {ob.name: tri_count(ob) for ob in meshes}
    total_src = sum(src_counts.values())
    for ob in meshes:
        orig_mats = [m.name.split(".")[0] if m else "" for m in ob.data.materials]
        if name in PER_MATERIAL_TRIS and orig_mats:
            tgt = PER_MATERIAL_TRIS[name].get(orig_mats[0], max(24, target // 4))
        else:
            tgt = max(24, int(round(target * src_counts[ob.name] / max(1, total_src))))
        decimate_to(ob, tgt)

    # ---- join
    bpy.ops.object.select_all(action="DESELECT")
    for ob in meshes:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    me = ob.data
    me.name = name

    # re-seat pivot after decimation/cleanup (bounds can shift slightly when
    # tiny loose scan fragments are removed)
    mn, mx = mesh_gltf_bounds([ob])
    dx = -0.5 * (mn[0] + mx[0])
    dz = -0.5 * (mn[2] + mx[2])
    dy = -P.CC0_EMBED - mn[1]
    me.transform(Matrix.Translation((dx, -dz, dy)))
    me.update()

    # original material names per polygon (glTF primitive identity)
    orig_names = [m.name.split(".")[0] if m else "" for m in me.materials]
    poly_orig = [orig_names[p.material_index] if orig_names else "" for p in me.polygons]

    # ---- slots + boundary split
    slots = assign_slots(name, me, poly_orig)
    poly_used_slot = [slots[p.material_index] for p in me.polygons]

    # ---- sample diffuse -> per-vertex linear colours
    sampler = DiffuseSampler(diff_path)
    tex_mean = tuple(float(v) for v in sampler.mean)
    tex_mean_lum = float(sampler.mean_lum)
    uvl = me.uv_layers.active.data
    nverts = len(me.vertices)
    acc = [[0.0, 0.0, 0.0] for _ in range(nverts)]
    cnt = [0] * nverts
    vslot = [None] * nverts
    voverride = [None] * nverts
    for p in me.polygons:
        slot = poly_used_slot[p.index]
        on = poly_orig[p.index] if p.index < len(poly_orig) else ""
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            uv = uvl[li].uv
            c = sampler.sample(uv.x, uv.y)
            a = acc[vi]
            a[0] += c[0]
            a[1] += c[1]
            a[2] += c[2]
            cnt[vi] += 1
            vslot[vi] = slot
            if name == "street_lamp_01":
                if "glass" in on:
                    voverride[vi] = (0.56, 0.60, 0.66)
                elif "bulb" in on:
                    voverride[vi] = (1.0, 0.97, 0.90)

    # glTF-front normals for snow shading: recompute after slot split
    me.update()
    corner_normals = me.corner_normals
    vny = [0.0] * nverts
    vny_cnt = [0] * nverts
    for p in me.polygons:
        n = to_gltf(p.normal)
        for vi in p.vertices:
            vny[vi] += n.y
            vny_cnt[vi] += 1

    ca = me.color_attributes.get("Col")
    if ca is None:
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    for vi in range(nverts):
        slot = vslot[vi] or P.CC0_SLOTS[name]["base"]
        if voverride[vi] is not None:
            col = voverride[vi]
        else:
            n = cnt[vi] or 1
            lin = (acc[vi][0] / n, acc[vi][1] / n, acc[vi][2] / n)
            ny = vny[vi] / max(1, vny_cnt[vi])
            pos = to_gltf(me.vertices[vi].co)
            col = grade_color(slot, lin, tex_mean, tex_mean_lum, ny, (pos.x, pos.y, pos.z), seed)
        ca.data[vi].color = (clamp(col[0]), clamp(col[1]), clamp(col[2]), 1.0)
    for extra in list(me.color_attributes):
        if extra.name != "Col":
            me.color_attributes.remove(extra)
    idx = [c.name for c in me.color_attributes].index("Col")
    me.color_attributes.active_color_index = idx
    me.color_attributes.render_color_index = idx

    # ---- smooth shading + Weighted Normal modifier
    for p in me.polygons:
        p.use_smooth = True

    def apply_weighted_normal():
        wn = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
        wn.keep_sharp = False
        wn.weight = 50
        wn.mode = "FACE_AREA_WITH_ANGLE"
        apply_modifier(ob, wn)

    def prune_flipped_slivers():
        """Delete folded-over sliver tris whose 3 corner normals all oppose the
        geometric winding (decimation / weighted-normal artefacts)."""
        m = ob.data
        cn = m.corner_normals
        bad = []
        for p in m.polygons:
            n = p.normal
            if all(cn[li].vector.dot(n) < 0.0 for li in p.loop_indices):
                bad.append(p.index)
        if not bad:
            return 0
        bm = bmesh.new()
        bm.from_mesh(m)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in bad], context="FACES")
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")
        bm.to_mesh(m)
        bm.free()
        m.update()
        return len(bad)

    apply_weighted_normal()
    for _ in range(3):
        if prune_flipped_slivers() == 0:
            break
        apply_weighted_normal()
    me = ob.data
    ca = me.color_attributes.get("Col")
    if ca is None:
        raise RuntimeError(f"{name}: colour attribute lost after Weighted Normal")
    ca_idx = [c.name for c in me.color_attributes].index("Col")
    me.color_attributes.active_color_index = ca_idx
    me.color_attributes.render_color_index = ca_idx

    # ---- export GLB
    os.makedirs(SRC_DIR, exist_ok=True)
    out_glb = os.path.join(SRC_DIR, name + ".glb")
    select_only(ob)
    ob.location = (0.0, 0.0, 0.0)
    ob.rotation_euler = (0.0, 0.0, 0.0)
    ob.scale = (1.0, 1.0, 1.0)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_tangents=False,
        export_texcoords=False,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_attributes=False,
    )

    mn, mx = mesh_gltf_bounds([ob])
    tris = tri_count(ob)
    slot_tris = {}
    for p in ob.data.polygons:
        sl = slots[p.material_index] if p.material_index < len(slots) else "?"
        slot_tris[sl] = slot_tris.get(sl, 0) + 1
    info = {
        "name": name,
        "tris": tris,
        "verts": len(ob.data.vertices),
        "bounds": {"min": [round(v, 4) for v in mn], "max": [round(v, 4) for v in mx]},
        "scale_from_scan": round(s, 5),
        "raw_tris": total_src,
        "slots": slot_tris,
        "glb_bytes": os.path.getsize(out_glb),
        "budget": [budget_lo, budget_hi],
        "in_budget": budget_lo <= tris <= budget_hi,
    }
    flag = "OK" if info["in_budget"] else "OUT-OF-BUDGET"
    print(
        f"[cc0] {name:24s} tris={tris:5d} verts={info['verts']:5d} raw={total_src:6d} "
        f"scale={s:.4f} glb={info['glb_bytes']/1024:5.1f}KB ({flag} {budget_lo}-{budget_hi}) "
        f"bounds=({mn[0]:.2f},{mn[1]:.2f},{mn[2]:.2f})..({mx[0]:.2f},{mx[1]:.2f},{mx[2]:.2f}) slots={slot_tris}"
    )
    return info


def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    only = None
    raw_root = P.DEFAULT_RAW_ROOT
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--only":
            only = args[i + 1].split(",")
            i += 2
        elif a == "--raw":
            raw_root = args[i + 1]
            i += 2
        else:
            i += 1
    names = [n for n in P.CC0_MODEL_ORDER if os.path.exists(
        os.path.join(raw_root, "models", n, n + "_1k.gltf"))]
    if only:
        names = [n for n in names if n in only]
    if not names:
        print("[cc0] no raw models found under", raw_root)
        sys.exit(1)
    os.makedirs(QA_DIR, exist_ok=True)
    report = {}
    if os.path.exists(REPORT_JSON):
        try:
            with open(REPORT_JSON) as f:
                report = json.load(f)
        except Exception:
            report = {}
    for n in names:
        info = normalize_model(n, raw_root)
        report[n] = info
    report["_total_tris"] = sum(v["tris"] for k, v in report.items() if not k.startswith("_"))
    with open(REPORT_JSON, "w") as f:
        json.dump(report, f, indent=2, sort_keys=True)
    print(f"[cc0] wrote {len(names)} GLB(s) -> {os.path.relpath(SRC_DIR, REPO_ROOT)}; "
          f"total tris so far {report['_total_tris']} / cap {P.CC0_TOTAL_TRI_CAP}")


if __name__ == "__main__":
    main()
