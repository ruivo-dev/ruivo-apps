"""render_previews.py - Eevee hero renders of the exported GLB pack (headless Blender).

Run:
    /opt/homebrew/bin/blender -b --factory-startup --python tools/blender/render_previews.py -- \
        [--only name[,name]] [--lineups] [--size 1100x800] [--samples 32]

Imports the *exported* GLBs from apps/blood-summit-rush/render/assets/models/src,
swaps in the shared palette materials (base colour * vertex colour so previews
match the runtime), then renders studio 3/4 hero shots and lineups into
qa-shots/blender/.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402
import bsr_kit as K  # noqa: E402
from palette import MODEL_ORDER, MODEL_META  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "src")
QA_DIR = os.path.join(REPO_ROOT, "qa-shots", "blender")

# per-model hero shot settings (azimuth from front/+Y toward right/+X, elevation deg)
SHOT = {
    "fan_blade":     {"az": 40.0, "el": 24.0, "floor": (0.022, 0.03, 0.046), "podium": True},
    "fan_shroud":    {"az": 34.0, "el": 26.0, "floor": (0.022, 0.03, 0.046), "podium": True},
    "fan_hub":       {"az": 42.0, "el": 20.0, "floor": (0.022, 0.03, 0.046), "podium": True},
    "airship":       {"az": 58.0, "el": 15.0, "floor": (0.07, 0.09, 0.13), "podium": False},
    "gondola":       {"az": 36.0, "el": 14.0, "floor": (0.022, 0.03, 0.046), "podium": True},
    "city_car":      {"az": 38.0, "el": 20.0, "floor": (0.022, 0.03, 0.046), "podium": True},
    "river_boat":    {"az": 54.0, "el": 19.0, "floor": (0.028, 0.05, 0.075), "podium": False},
    "ice_crystal":   {"az": 30.0, "el": 14.0, "floor": (0.035, 0.06, 0.095), "podium": True},
    "icicle_pillar": {"az": 32.0, "el": 12.0, "floor": (0.035, 0.06, 0.095), "podium": True},
}


# --------------------------------------------------------------------------- scene setup

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    K.reset_material_cache()


def setup_render(res_x, res_y, samples):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = res_x
    sc.render.resolution_y = res_y
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.compression = 95
    sc.render.film_transparent = False
    sc.eevee.taa_render_samples = samples
    try:
        sc.eevee.use_raytracing = True
    except Exception:
        pass
    try:
        sc.eevee.use_shadows = True
    except Exception:
        pass
    sc.view_settings.view_transform = "AgX"
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    world = bpy.data.worlds.new("BSRWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.018, 0.026, 0.045, 1.0)
    bg.inputs[1].default_value = 1.0
    sc.world = world
    return sc


def flat_mat(name, rgb, rough=0.85, metal=0.0, emission=None):
    m = bpy.data.materials.get(name)
    if m:
        bpy.data.materials.remove(m)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission[0], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission[1]
    return m


def add_floor(rgb):
    bpy.ops.mesh.primitive_plane_add(size=400.0, location=(0, 0, -0.16))
    ob = bpy.context.active_object
    ob.name = "StudioFloor"
    ob.data.materials.append(flat_mat("StudioFloor", rgb, rough=0.78))
    return ob


def add_podium(radius, rgb):
    bpy.ops.mesh.primitive_cylinder_add(vertices=72, radius=radius, depth=0.16, location=(0, 0, -0.08))
    ob = bpy.context.active_object
    ob.name = "Podium"
    m = flat_mat("Podium", rgb, rough=0.55, metal=0.1)
    ob.data.materials.append(m)
    bevel = ob.modifiers.new("bev", "BEVEL")
    bevel.width = 0.03
    bevel.segments = 2
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


_LIGHT_DIRS = {}


def add_sun(name, az_deg, el_deg, strength, color):
    # az measured from +Y toward +X (same convention as the camera)
    az, el = math.radians(az_deg), math.radians(el_deg)
    to_light = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    ld = bpy.data.lights.new(name, "SUN")
    ld.energy = strength
    ld.color = color
    ld.angle = math.radians(6.0)
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = to_light.to_track_quat("Z", "Y")
    return ob


def add_studio_lights(key_az):
    # key: warm-white from front-left-above, fill: cool from right, rim: strong cool from behind
    add_sun("Key", key_az - 42.0, 44.0, 4.2, (1.0, 0.94, 0.86))
    add_sun("Fill", key_az + 62.0, 18.0, 0.8, (0.72, 0.82, 1.0))
    add_sun("Rim", key_az + 160.0, 28.0, 3.2, (0.78, 0.88, 1.0))
    add_sun("Under", key_az + 20.0, -35.0, 0.35, (0.6, 0.7, 0.95))


# --------------------------------------------------------------------------- import

def import_model(name, src_dir, scale=1.0, loc=(0.0, 0.0, 0.0), rot_z=0.0, drop_to_floor=True):
    """Import a GLB, swap in palette preview materials, return root empty + bbox."""
    path = os.path.join(src_dir, name + ".glb")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new_objs = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new_objs if o.type == "MESH"]
    root = bpy.data.objects.new("root_" + name, None)
    bpy.context.scene.collection.objects.link(root)
    for o in meshes:
        o.parent = root
    bpy.context.view_layer.update()
    # materials + color attribute naming for the preview shader
    for o in meshes:
        me = o.data
        names = []
        for slot in o.material_slots:
            base = slot.material.name.split(".")[0] if slot.material else "metal"
            names.append(base)
        for i, base in enumerate(names):
            o.material_slots[i].material = K.material(base if base in K.MATERIALS else "metal")
        if "Col" not in [c.name for c in me.color_attributes] and len(me.color_attributes):
            me.color_attributes[0].name = "Col"
    root.scale = (scale, scale, scale)
    root.rotation_euler = (0.0, 0.0, math.radians(rot_z))
    root.location = Vector(loc)
    bpy.context.view_layer.update()
    # drop to floor (Blender Z-up)
    if drop_to_floor:
        zmin = min((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
        root.location.z -= zmin
        bpy.context.view_layer.update()
    mn, mx = world_bbox(meshes)
    return {"root": root, "meshes": meshes, "min": mn, "max": mx}


def world_bbox(objs):
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            for i in range(3):
                mn[i] = min(mn[i], w[i])
                mx[i] = max(mx[i], w[i])
    return mn, mx


# --------------------------------------------------------------------------- camera

def make_camera():
    cd = bpy.data.cameras.new("Cam")
    cd.lens = 52.0
    cd.sensor_width = 36.0
    cd.clip_start = 0.05
    cd.clip_end = 2000.0
    cam = bpy.data.objects.new("Cam", cd)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    return cam


def frame_camera(cam, mn, mx, az_deg, el_deg, margin=0.86, res_x=1100, res_y=800, shadow_pt=None):
    az, el = math.radians(az_deg), math.radians(el_deg)
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))  # target -> cam
    center = (mn + mx) * 0.5
    # camera basis
    fwd = -d
    right = fwd.cross(Vector((0, 0, 1)))
    if right.length < 1e-6:
        right = Vector((1, 0, 0))
    right.normalize()
    up = right.cross(fwd).normalized()
    hfov = 2.0 * math.atan(18.0 / cam.data.lens)
    vfov = 2.0 * math.atan((18.0 * res_y / res_x) / cam.data.lens)
    # corners of the bounding box
    corners = [Vector((x, y, z)) for x in (mn.x, mx.x) for y in (mn.y, mx.y) for z in (mn.z, mx.z)]
    dist = 0.0
    for c in corners:
        v = c - center
        xr, yu, zv = v.dot(right), v.dot(up), v.dot(d)  # zv = toward camera
        dist = max(dist,
                   zv + abs(xr) / (math.tan(hfov * 0.5) * margin),
                   zv + abs(yu) / (math.tan(vfov * 0.5) * margin))
    cam.location = center + d * dist
    look = center
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (look - cam.location).to_track_quat("-Z", "Y")
    return dist


def render(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("[preview] wrote", os.path.relpath(path, REPO_ROOT))


# --------------------------------------------------------------------------- shots

# extra QA angles (alt views that exercise the other side of each asset)
EXTRA = [
    ("airship_front", "airship", {"az": -46.0, "el": 13.0, "floor": (0.07, 0.09, 0.13), "podium": False}),
    ("city_car_rear", "city_car", {"az": 146.0, "el": 20.0, "floor": (0.022, 0.03, 0.046), "podium": True}),
    ("gondola_rear", "gondola", {"az": 152.0, "el": 16.0, "floor": (0.022, 0.03, 0.046), "podium": True}),
    ("river_boat_bow", "river_boat", {"az": 20.0, "el": 16.0, "floor": (0.028, 0.05, 0.075), "podium": False}),
]


def shot_model(name, src_dir, res_x, res_y, samples, cfg=None, filename=None):
    cfg = cfg if cfg is not None else SHOT.get(name, {})
    clear_scene()
    setup_render(res_x, res_y, samples)
    add_floor(cfg.get("floor", (0.022, 0.03, 0.046)))
    info = import_model(name, src_dir, drop_to_floor=True)
    mn, mx = info["min"], info["max"]
    span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
    if cfg.get("podium"):
        add_podium(span * 0.60, (0.045, 0.062, 0.095))
    add_studio_lights(cfg.get("az", 38.0))
    cam = make_camera()
    frame_camera(cam, mn, mx, cfg.get("az", 38.0), cfg.get("el", 20.0),
                 margin=cfg.get("margin", 0.86), res_x=res_x, res_y=res_y)
    out = os.path.join(QA_DIR, (filename or name) + ".png")
    render(out)
    return out


def shot_rotor_assembly(src_dir, res_x, res_y, samples):
    """fan_hub + 3x fan_blade + fan_shroud assembled in the studio."""
    clear_scene()
    setup_render(res_x, res_y, samples)
    add_floor((0.022, 0.03, 0.046))
    hub = import_model("fan_hub", src_dir, drop_to_floor=False, loc=(0, 0, 0))
    bpy.context.view_layer.update()
    # glTF origin is at the hub centre; after import the object root sits at the
    # origin, rotor axis = Blender Y (glTF Z), rotor disc = Blender XZ plane.
    hub["root"].location = (0.0, 0.0, 1.25)
    for k in range(3):
        ang = 90.0 + 120.0 * k
        b = import_model("fan_blade", src_dir, drop_to_floor=False)
        b["root"].rotation_euler = (0.0, math.radians(ang), 0.0)
        b["root"].location = (0.0, 0.0, 1.25)
    shroud = import_model("fan_shroud", src_dir, drop_to_floor=False)
    shroud["root"].location = (0.0, 0.0, 1.25)
    bpy.context.view_layer.update()
    allm = hub["meshes"] + shroud["meshes"]
    for k in range(3):
        pass
    objs = [o for o in bpy.data.objects if o.type == "MESH" and o.name != "StudioFloor"]
    mn, mx = world_bbox(objs)
    add_podium(1.55, (0.045, 0.062, 0.095))
    add_studio_lights(36.0)
    cam = make_camera()
    frame_camera(cam, mn, mx, 36.0, 22.0, margin=0.86, res_x=res_x, res_y=res_y)
    out = os.path.join(QA_DIR, "rotor_assembly.png")
    render(out)
    return out


def shot_lineup(src_dir, names, filename, res_x, res_y, samples, az=32.0, el=18.0, size=4.2):
    clear_scene()
    setup_render(res_x, res_y, samples)
    add_floor((0.022, 0.03, 0.046))
    x = 0.0
    objs = []
    gap = size * 0.22
    placed = []
    for n in names:
        info = import_model(n, src_dir, drop_to_floor=True)
        mn, mx = info["min"], info["max"]
        dim = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
        sc = size / dim
        info["root"].scale = (sc, sc, sc)
        bpy.context.view_layer.update()
        mn, mx = world_bbox(info["meshes"])
        width = mx.x - mn.x
        cx = x + width * 0.5
        info["root"].location.x += cx - (mn.x + mx.x) * 0.5
        info["root"].location.y += -(mn.y + mx.y) * 0.5
        x += width + gap
        placed.append(info)
        objs.extend(info["meshes"])
    # centre the line
    bpy.context.view_layer.update()
    mn, mx = world_bbox(objs)
    shift = -(mn.x + mx.x) * 0.5
    for info in placed:
        info["root"].location.x += shift
    bpy.context.view_layer.update()
    mn, mx = world_bbox(objs)
    add_studio_lights(az)
    cam = make_camera()
    frame_camera(cam, mn, mx, az, el, margin=0.9, res_x=res_x, res_y=res_y)
    out = os.path.join(QA_DIR, filename)
    render(out)
    return out


def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    only = None
    lineups = True
    extras = True
    res_x, res_y = 1100, 800
    samples = 32
    src_dir = SRC_DIR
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
        elif a == "--src":
            src_dir = args[i + 1]
            i += 2
        else:
            i += 1
    names = [n for n in MODEL_ORDER if os.path.exists(os.path.join(src_dir, n + ".glb"))]
    if only is not None:
        names = [n for n in names if n in only]
    os.makedirs(QA_DIR, exist_ok=True)
    t0 = time.time()
    for n in names:
        shot_model(n, src_dir, res_x, res_y, samples)
    if extras:
        for fname, model_name, cfg in EXTRA:
            if model_name in names and os.path.exists(os.path.join(src_dir, model_name + ".glb")):
                shot_model(model_name, src_dir, res_x, res_y, samples, cfg=cfg, filename=fname)
    if lineups:
        shot_rotor_assembly(src_dir, res_x, res_y, samples)
        small = [n for n in ("gondola", "city_car", "ice_crystal", "icicle_pillar", "river_boat")
                 if os.path.exists(os.path.join(src_dir, n + ".glb"))]
        if small:
            shot_lineup(src_dir, small, "lineup_props.png", res_x + 400, int(res_y * 0.72), samples,
                        az=24.0, el=17.0, size=4.0)
    print(f"[preview] done in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
