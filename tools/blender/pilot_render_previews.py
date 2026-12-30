"""pilot_render_previews.py - Eevee studio renders of the exported PILOT
detail-kit GLBs (headless Blender).

Run:
    /opt/homebrew/bin/blender -b --factory-startup --python tools/blender/pilot_render_previews.py -- \
        [--only name[,name]] [--no-lineups] [--no-extras] [--size 1100x820] [--samples 32]

Imports the *exported* GLBs from
apps/blood-summit-rush/render/assets/models/pilot/src, swaps in preview
materials built from palette.py + PILOT_MATERIALS (base colour * vertex colour,
matching the runtime), and renders:
  * per-part hero shots (helmet_detail.png, visor_detail.png, pack_detail.png,
    harness_detail.png, boot_detail.png, glove_detail.png)
  * helmet + visor assembled front/rear close-ups
  * pilot_parts_lineup.png (all six parts, normalised)
  * pilot_kit_assembly.png / _rear.png / _closeup.png: the kit fitted onto a
    matte proxy flyer using the exact render/models.js integration transforms,
    with Kestrel livery tints on pilotShell / pilotSuit / pilotAccent.
Outputs into qa-shots/blender/pilot/.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import palette  # noqa: E402
from palette import hex_lin  # noqa: E402
from pilot_palette import PILOT_MATERIALS, PILOT_MODEL_ORDER  # noqa: E402

# Make the pilot slots visible to bsr_kit.material() without editing palette.py.
palette.MATERIALS.update(PILOT_MATERIALS)

import bpy  # noqa: E402
from mathutils import Vector, Matrix, Quaternion  # noqa: E402
import bsr_kit as K  # noqa: E402
import render_previews as RP  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "pilot", "src")
QA_DIR = os.path.join(REPO_ROOT, "qa-shots", "blender", "pilot")
RP.QA_DIR = QA_DIR

# glTF (x, y, z) -> Blender (x, -z, y)
B = Matrix(((1.0, 0.0, 0.0, 0.0), (0.0, 0.0, -1.0, 0.0), (0.0, 1.0, 0.0, 0.0), (0.0, 0.0, 0.0, 1.0)))
B_INV = B.inverted()


def bl(p):
    """glTF point/tuple -> Blender Vector."""
    return Vector((p[0], -p[2], p[1]))


def mat_to_blender(m):
    return B @ m @ B_INV


# --------------------------------------------------------------------------- preview materials

_MAT_CACHE = {}


def make_preview_material(slot, tint_hex=None):
    key = (slot, tint_hex)
    if key in _MAT_CACHE:
        return _MAT_CACHE[key]
    spec = palette.MATERIALS[slot]
    base = hex_lin(spec["base"])
    if tint_hex:
        t = hex_lin(tint_hex)
        base = (base[0] * t[0], base[1] * t[1], base[2] * t[2])
    name = f"PV_{slot}" + (f"_{tint_hex}" if tint_hex else "")
    mat = bpy.data.materials.get(name)
    if mat is not None:
        bpy.data.materials.remove(mat)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (80, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    bsdf.inputs["Metallic"].default_value = spec.get("metalness", 0.0)
    bsdf.inputs["Roughness"].default_value = spec.get("roughness", 0.5)
    if spec.get("emissive"):
        bsdf.inputs["Emission Color"].default_value = (*hex_lin(spec["emissive"]), 1.0)
        bsdf.inputs["Emission Strength"].default_value = spec.get("emissiveIntensity", 1.0)
    if slot == "visorGlass":
        for cname in ("Coat Weight", "Coat Roughness"):
            try:
                if cname == "Coat Weight":
                    bsdf.inputs[cname].default_value = 1.0
                elif cname == "Coat Roughness":
                    bsdf.inputs[cname].default_value = 0.05
            except Exception:
                pass
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    vc.location = (-420, 40)
    rgb = nt.nodes.new("ShaderNodeRGB")
    rgb.outputs[0].default_value = (*base, 1.0)
    rgb.location = (-420, -160)
    vm = nt.nodes.new("ShaderNodeVectorMath")
    vm.operation = "MULTIPLY"
    vm.location = (-180, -40)
    nt.links.new(vc.outputs["Color"], vm.inputs[0])
    nt.links.new(rgb.outputs[0], vm.inputs[1])
    nt.links.new(vm.outputs["Vector"], bsdf.inputs["Base Color"])
    _MAT_CACHE[key] = mat
    return mat


def make_flat_material(name, rgb, rough=0.82, metal=0.0, double_sided=False):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        bpy.data.materials.remove(mat)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    return mat


# --------------------------------------------------------------------------- import helpers

def import_part(name, tint_map=None, rot_blender=(0.0, 0.0, 0.0), scale=1.0, drop=True,
                gltf_matrix=None):
    """Import a pilot GLB at origin, swap preview materials, wrap in an empty root."""
    path = os.path.join(SRC_DIR, name + ".glb")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new_objs = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new_objs if o.type == "MESH"]
    root = bpy.data.objects.new("root_" + name, None)
    bpy.context.scene.collection.objects.link(root)
    for o in meshes:
        o.parent = root
        me = o.data
        if "Col" not in [c.name for c in me.color_attributes] and len(me.color_attributes):
            me.color_attributes[0].name = "Col"
        if "Col" in [c.name for c in me.color_attributes]:
            idx = [c.name for c in me.color_attributes].index("Col")
            me.color_attributes.active_color_index = idx
            me.color_attributes.render_color_index = idx
        for i, slot in enumerate(o.material_slots):
            base = slot.material.name.split(".")[0] if slot.material else "metal"
            tint = tint_map.get(base) if tint_map else None
            slot.material = make_preview_material(base if base in palette.MATERIALS else "metal", tint)
        for poly in me.polygons:
            poly.use_smooth = True
    bpy.context.view_layer.update()
    if gltf_matrix is not None:
        root.matrix_world = mat_to_blender(gltf_matrix)
    else:
        root.rotation_euler = rot_blender
        root.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    if drop:
        zmin = min((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
        M = root.matrix_world.copy()
        root.matrix_world = Matrix.Translation((0.0, 0.0, -zmin)) @ M
        bpy.context.view_layer.update()
    return {"root": root, "meshes": meshes}


def world_bbox(objs):
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            for i in range(3):
                mn[i] = min(mn[i], w[i])
                mx[i] = max(mx[i], w[i])
    return mn, mx


def add_ground(z, rgb):
    bpy.ops.mesh.primitive_plane_add(size=600.0, location=(0.0, 0.0, z))
    ob = bpy.context.active_object
    ob.name = "StudioFloor"
    ob.data.materials.append(make_flat_material("StudioFloorPg", rgb, rough=0.80))
    return ob


def setup_scene(res_x, res_y, samples, floor_z=None, floor_rgb=(0.022, 0.030, 0.046)):
    RP.clear_scene()
    _MAT_CACHE.clear()
    sc = RP.setup_render(res_x, res_y, samples)
    if floor_z is not None:
        add_ground(floor_z, floor_rgb)
    return sc


def render(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("[pilot-preview] wrote", os.path.relpath(path, REPO_ROOT))


# --------------------------------------------------------------------------- per-part shots

SHOT = {
    "helmet_detail":  {"az": 34.0, "el": 15.0, "rot": (0.0, 0.0, 0.0), "podium": True},
    "visor_detail":   {"az": 22.0, "el": 8.0,  "rot": (0.0, 0.0, 0.0), "podium": True},
    "pack_detail":    {"az": 148.0, "el": 18.0, "rot": (0.0, 0.0, 0.0), "podium": True},
    "harness_detail": {"az": 24.0, "el": 34.0, "rot": (0.0, math.pi, 0.0), "podium": True},
    "boot_detail":    {"az": 36.0, "el": 16.0, "rot": (0.0, 0.0, 0.0), "podium": True},
    "glove_detail":   {"az": 34.0, "el": 26.0, "rot": (0.0, 0.0, 0.0), "podium": True},
}


def shot_part(name, res_x, res_y, samples, cfg=None, filename=None):
    base = SHOT.get(name, {})
    cfg = {**base, **(cfg or {})}
    setup_scene(res_x, res_y, samples, floor_z=-0.16)
    info = import_part(name, tint_map=KESTREL_LIVERY, rot_blender=cfg.get("rot", (0.0, 0.0, 0.0)), drop=True)
    mn, mx = world_bbox(info["meshes"])
    span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
    if cfg.get("podium", True):
        RP.add_podium(span * 0.62, (0.042, 0.058, 0.090))
    RP.add_studio_lights(cfg.get("az", 34.0))
    cam = RP.make_camera()
    RP.frame_camera(cam, mn, mx, cfg.get("az", 34.0), cfg.get("el", 16.0),
                    margin=cfg.get("margin", 0.86), res_x=res_x, res_y=res_y)
    out = os.path.join(QA_DIR, (filename or name) + ".png")
    render(out)


def shot_helmet_visor(res_x, res_y, samples, az=34.0, el=13.0, filename="helmet_visor_assembly"):
    setup_scene(res_x, res_y, samples, floor_z=-0.16)
    h = import_part("helmet_detail", tint_map=KESTREL_LIVERY, drop=False)
    v = import_part("visor_detail", tint_map=KESTREL_LIVERY, drop=False)
    objs = h["meshes"] + v["meshes"]
    mn, mx = world_bbox(objs)
    span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
    # shift both roots down so assembly sits on the podium
    shift = Matrix.Translation((0.0, 0.0, -mn.z))
    for r in (h["root"], v["root"]):
        r.matrix_world = shift @ r.matrix_world
    bpy.context.view_layer.update()
    mn, mx = world_bbox(objs)
    RP.add_podium(span * 0.66, (0.042, 0.058, 0.090))
    RP.add_studio_lights(az)
    cam = RP.make_camera()
    RP.frame_camera(cam, mn, mx, az, el, margin=0.86, res_x=res_x, res_y=res_y)
    render(os.path.join(QA_DIR, filename + ".png"))


# --------------------------------------------------------------------------- parts lineup

def shot_parts_lineup(res_x, res_y, samples):
    setup_scene(res_x, res_y, samples, floor_z=0.0, floor_rgb=(0.022, 0.030, 0.046))
    size = 1.0
    gap = 0.26
    x = 0.0
    placed = []
    objs = []
    for n in PILOT_MODEL_ORDER:
        rot = SHOT.get(n, {}).get("rot", (0.0, 0.0, 0.0))
        info = import_part(n, tint_map=KESTREL_LIVERY, rot_blender=rot, drop=True)
        mn, mx = world_bbox(info["meshes"])
        dim = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
        sc = size / dim
        info["root"].scale = (sc, sc, sc)
        bpy.context.view_layer.update()
        mn, mx = world_bbox(info["meshes"])
        w = mx.x - mn.x
        info["root"].location.x += x + w * 0.5 - (mn.x + mx.x) * 0.5
        info["root"].location.y += -(mn.y + mx.y) * 0.5
        x += w + gap
        placed.append(info)
        objs.extend(info["meshes"])
        bpy.context.view_layer.update()
    mn, mx = world_bbox(objs)
    shift = -(mn.x + mx.x) * 0.5
    for info in placed:
        info["root"].location.x += shift
    bpy.context.view_layer.update()
    mn, mx = world_bbox(objs)
    az, el = 28.0, 20.0
    RP.add_studio_lights(az)
    cam = RP.make_camera()
    cam.data.lens = 58.0
    RP.frame_camera(cam, mn, mx, az, el, margin=0.90, res_x=res_x, res_y=res_y)
    render(os.path.join(QA_DIR, "pilot_parts_lineup.png"))


# --------------------------------------------------------------------------- proxy flyer + assembly

KESTREL_WING = {"span": 0.96, "root": 0.62, "tip": 0.24, "sweep": 0.17, "droop": -0.045,
                "jag": 0.010, "fin": 0.16, "dihedral": 0.02}

KESTREL_LIVERY = {
    "pilotShell": "f4e9d8",   # c.helmet
    "pilotSuit": "ff8a3d",    # c.suit
    "pilotAccent": "1b2430",  # c.accent
}


def wing_point(p, side, u, v, lift=0.0):
    chord = p["root"] + (p["tip"] - p["root"]) * (u ** 0.72)
    lead_z = -0.02 - u * p["sweep"]
    trail_z = lead_z + chord
    z = lead_z + (trail_z - lead_z) * v
    if v > 0.75 and p["jag"] > 0:
        teeth = math.sin(u * math.pi * 9) * 0.5 + 0.5
        z += p["jag"] * teeth * ((v - 0.75) / 0.25)
    x = side * (0.03 + u * p["span"])
    y = (math.sin(v * math.pi) * 0.078 * (1 - 0.4 * u)
         + math.sin(u * math.pi) * (0.028 + p["dihedral"])
         + (u ** 2) * p["droop"] + lift)
    return Vector((x, y, z))


def add_proxy_ellipsoid(center, radii, mat, name="proxy"):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=1.0, location=bl(center))
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (radii[0], radii[2], radii[1])
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def add_proxy_capsule(p1, p2, r, mat, name="proxy_limb"):
    a, b = bl(p1), bl(p2)
    d = b - a
    length = max(1e-4, d.length)
    mid = (a + b) * 0.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=r, depth=length, location=mid)
    cyl = bpy.context.active_object
    cyl.name = name
    cyl.rotation_mode = "QUATERNION"
    cyl.rotation_quaternion = d.to_track_quat("Z", "Y")
    cyl.data.materials.append(mat)
    for p in cyl.data.polygons:
        p.use_smooth = True
    objs = [cyl]
    for end in (a, b):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=r, location=end)
        s = bpy.context.active_object
        s.name = name + "_cap"
        s.data.materials.append(mat)
        for p in s.data.polygons:
            p.use_smooth = True
        objs.append(s)
    return objs


def add_proxy_wing(side, origin, mat, name):
    SU, SV = 10, 5
    verts = []
    faces = []
    for iv in range(SV + 1):
        for iu in range(SU + 1):
            u, v = iu / SU, iv / SV
            p = wing_point(KESTREL_WING, side, u, v, 0.0) + Vector(origin)
            verts.append(tuple(bl(p)))
    for iv in range(SV):
        for iu in range(SU):
            a = iv * (SU + 1) + iu
            b = a + 1
            c = a + (SU + 1)
            d = c + 1
            if side > 0:
                faces.append((a, c, b))
                faces.append((b, c, d))
            else:
                faces.append((a, b, c))
                faces.append((b, d, c))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def build_proxy_flyer():
    """Matte proxy wingsuit flyer matching render/models.js (kestrel silhouette)."""
    mat_body = make_flat_material("ProxyBody", (0.028, 0.036, 0.054), rough=0.86)
    mat_wing = make_flat_material("ProxyWing", (0.042, 0.056, 0.084), rough=0.78, double_sided=True)
    mat_accent = make_flat_material("ProxyAccent", (0.070, 0.058, 0.036), rough=0.62, double_sided=True)
    objs = []
    # torso, hips, neck, skull
    objs.append(add_proxy_ellipsoid((0.0, 0.02, 0.03), (0.205, 0.185, 0.375), mat_body, "proxy_torso"))
    objs.append(add_proxy_ellipsoid((0.0, -0.01, 0.33), (0.20, 0.155, 0.24), mat_body, "proxy_hips"))
    objs += add_proxy_capsule((0.0, 0.02, -0.50), (0.0, 0.08, -0.62), 0.068, mat_body, "proxy_neck")
    objs.append(add_proxy_ellipsoid((0.0, 0.10, -0.64), (0.145, 0.135, 0.155), mat_body, "proxy_skull"))
    # legs + knees
    for side in (-1, 1):
        leg_o = Vector((side * 0.10, -0.02, 0.46))
        objs += add_proxy_capsule(leg_o + Vector((0, 0, -0.03)), leg_o + Vector((0, 0, 0.26)), 0.082, mat_body, "proxy_thigh")
        objs.append(add_proxy_ellipsoid(tuple(leg_o + Vector((0, 0, 0.27))), (0.072, 0.062, 0.075), mat_body, "proxy_knee"))
        shin_o = leg_o + Vector((0, 0, 0.27))
        objs += add_proxy_capsule(shin_o + Vector((0, 0, -0.01)), shin_o + Vector((0, 0, 0.25)), 0.064, mat_body, "proxy_shin")
    # wings + arms + elbow pads + small tip fins
    for side in (-1, 1):
        wo = Vector((side * 0.19, 0.055, -0.24))
        objs.append(add_proxy_wing(side, wo, mat_wing, f"proxy_wing_{side}"))
        shoulder = wo + Vector((0.0, 0.035, 0.02))
        elbow = wo + wing_point(KESTREL_WING, side, 0.44, 0.08, 0.042)
        wrist = wo + wing_point(KESTREL_WING, side, 0.84, 0.06, 0.034)
        objs += add_proxy_capsule(shoulder, elbow, 0.060, mat_body, "proxy_upperarm")
        objs.append(add_proxy_ellipsoid(tuple(elbow), (0.064, 0.064, 0.064), mat_body, "proxy_elbow"))
        objs += add_proxy_capsule(elbow, wrist, 0.048, mat_body, "proxy_forearm")
        # wing tip fin
        tip = wo + wing_point(KESTREL_WING, side, 0.985, 0.07, 0.02)
        fin_top = tip + Vector((0.0, 0.075, 0.04))
        objs += add_proxy_capsule(tip, fin_top, 0.012, mat_accent, "proxy_tipfin")
    return objs


def wing_attach(side):
    wo = Vector((side * 0.19, 0.055, -0.24))
    elbow = wing_point(KESTREL_WING, side, 0.44, 0.08, 0.042)
    wrist = wing_point(KESTREL_WING, side, 0.84, 0.06, 0.034)
    shoulder = Vector((0.0, 0.035, 0.02))
    return wo, shoulder, elbow, wrist


def place_kit(livery_tints):
    """Fits the 6 pilot parts with the exact integration transforms in render/models.js."""
    placed = []
    # head parts share the `head` group origin (0, 0.1, -0.64)
    M_head = Matrix.Translation((0.0, 0.1, -0.64))
    placed.append(import_part("helmet_detail", tint_map=livery_tints, gltf_matrix=M_head, drop=False))
    placed.append(import_part("visor_detail", tint_map=livery_tints, gltf_matrix=M_head, drop=False))
    # pack at group (0, 0.2, 0.14)
    placed.append(import_part("pack_detail", tint_map=livery_tints,
                              gltf_matrix=Matrix.Translation((0.0, 0.2, 0.14)), drop=False))
    # harness at torso centre (0, 0.02, 0.03)
    placed.append(import_part("harness_detail", tint_map=livery_tints,
                              gltf_matrix=Matrix.Translation((0.0, 0.02, 0.03)), drop=False))
    # boots on each shin: legs (0,-0.02,0.46) -> leg (side*0.1,0,0) -> shin (0,0,0.27)
    # -> boot pivot (0,-0.005,0.25) rotated PI about Y so the toe points +Z (trailing)
    for side in (-1, 1):
        M_shin = (Matrix.Translation((0.0, -0.02, 0.46))
                  @ Matrix.Translation((side * 0.10, 0.0, 0.0))
                  @ Matrix.Translation((0.0, 0.0, 0.27)))
        M_boot = (M_shin
                  @ Matrix.Translation((0.0, -0.005, 0.25))
                  @ Matrix.Rotation(math.pi, 4, "Y"))
        placed.append(import_part("boot_detail", tint_map=livery_tints, gltf_matrix=M_boot, drop=False))
    # gloves on each fore group at wrist, fingers (-Z) aimed along cuffDir
    for side in (-1, 1):
        wo, shoulder, elbow, wrist = wing_attach(side)
        wrist_world = wo + wrist
        cuff_dir = (wrist - elbow).normalized()
        Rq = Vector((0.0, 0.0, -1.0)).rotation_difference(cuff_dir).to_matrix().to_4x4()
        M_glove = Matrix.Translation(tuple(wrist_world)) @ Rq
        placed.append(import_part("glove_detail", tint_map=livery_tints, gltf_matrix=M_glove, drop=False))
    return placed


def shot_assembly(res_x, res_y, samples, mode="full", az=34.0, el=26.0, filename="pilot_kit_assembly"):
    RP.clear_scene()
    _MAT_CACHE.clear()
    # build proxy + kit first (no floor yet) so the floor can sit under the lowest point
    proxy = build_proxy_flyer()
    placed = place_kit(KESTREL_LIVERY)
    kit_meshes = [m for p in placed for m in p["meshes"]]
    all_meshes = [o for o in proxy if o.type == "MESH"] + kit_meshes
    bpy.context.view_layer.update()
    mn, mx = world_bbox(all_meshes)
    RP.setup_render(res_x, res_y, samples)
    if mode != "belly":
        add_ground(mn.z - 0.012, (0.022, 0.030, 0.046))
        RP.add_studio_lights(az)
    else:
        # underside studio: lights from below so the belly harness, boot soles
        # and glove grip pads read clearly
        RP.add_sun("KeyUnder", az - 34.0, -40.0, 4.4, (1.0, 0.94, 0.86))
        RP.add_sun("FillUnder", az + 58.0, -15.0, 1.1, (0.72, 0.82, 1.0))
        RP.add_sun("RimUnder", az + 158.0, -24.0, 3.0, (0.78, 0.88, 1.0))
    cam = RP.make_camera()
    if mode in ("full", "rear", "belly"):
        frame_mn, frame_mx = mn, mx
    else:  # close-up on helmet + visor + pack + harness
        focus = placed[0]["meshes"] + placed[1]["meshes"] + placed[2]["meshes"] + placed[3]["meshes"]
        frame_mn, frame_mx = world_bbox(focus)
    RP.frame_camera(cam, frame_mn, frame_mx, az, el, margin=0.90, res_x=res_x, res_y=res_y)
    render(os.path.join(QA_DIR, filename + ".png"))


def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    only = None
    lineups = True
    extras = True
    res_x, res_y = 1100, 820
    samples = 32
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--only":
            only = args[i + 1].split(",")
            i += 2
        elif a == "--no-lineups":
            lineups = False
            i += 1
        elif a == "--no-extras":
            extras = False
            i += 1
        elif a == "--lineups-only":
            only = []
            i += 1
        elif a == "--size":
            res_x, res_y = (int(v) for v in args[i + 1].split("x"))
            i += 2
        elif a == "--samples":
            samples = int(args[i + 1])
            i += 2
        else:
            i += 1
    names = [n for n in PILOT_MODEL_ORDER if os.path.exists(os.path.join(SRC_DIR, n + ".glb"))]
    if only is not None:
        names = [n for n in names if n in only]
    os.makedirs(QA_DIR, exist_ok=True)
    t0 = time.time()
    for n in names:
        shot_part(n, res_x, res_y, samples)
    if extras and (only is None or "helmet_detail" in names):
        shot_helmet_visor(res_x, res_y, samples, az=34.0, el=13.0, filename="helmet_visor_assembly")
        shot_helmet_visor(res_x, res_y, samples, az=146.0, el=16.0, filename="helmet_visor_assembly_rear")
    if extras and (only is None or "pack_detail" in names):
        shot_part("pack_detail", res_x, res_y, samples, cfg={"az": 58.0, "el": 16.0}, filename="pack_detail_side")
    if extras and (only is None or "harness_detail" in names):
        shot_part("harness_detail", res_x, res_y, samples, cfg={"az": 152.0, "el": 30.0}, filename="harness_detail_back")
    if lineups:
        shot_parts_lineup(res_x + 600, int(res_y * 0.66), samples)
        shot_assembly(1500, 1000, samples, mode="full", az=34.0, el=26.0, filename="pilot_kit_assembly")
        shot_assembly(1500, 1000, samples, mode="rear", az=148.0, el=24.0, filename="pilot_kit_assembly_rear")
        shot_assembly(1300, 950, samples, mode="closeup", az=42.0, el=22.0, filename="pilot_kit_assembly_closeup")
        shot_assembly(1500, 1000, samples, mode="belly", az=30.0, el=-30.0, filename="pilot_kit_assembly_belly")
    print(f"[pilot-preview] done in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
