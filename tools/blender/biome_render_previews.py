"""biome_render_previews.py - Eevee hero renders of the exported BIOME GLB pack.

Run:
    /opt/homebrew/bin/blender -b --factory-startup --python tools/blender/biome_render_previews.py -- \
        [--only name[,name]] [--no-lineups] [--no-extras] [--size 1100x800] [--samples 32]

Imports the *exported* GLBs from
apps/blood-summit-rush/render/assets/models/biome/src, swaps in the shared
palette materials (base + biome slots, base colour * vertex colour), and
renders per-model hero shots (with biome-specific studio lighting) plus
lineups into qa-shots/blender/biome/.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import palette  # noqa: E402
from biome_palette import BIOME_MATERIALS, BIOME_MODEL_ORDER  # noqa: E402

# biome slots visible to bsr_kit / preview material builder (no base file edit)
palette.MATERIALS.update(BIOME_MATERIALS)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import bsr_kit as K  # noqa: E402
import render_previews as RP  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "biome", "src")
QA_DIR = os.path.join(REPO_ROOT, "qa-shots", "blender", "biome")
RP.QA_DIR = QA_DIR  # RP.render() prints relative to REPO_ROOT and writes under QA_DIR

# Per-model hero shot: az from front (+Y blender) toward right (+X), el deg above horizon.
# floor/bg are linear RGB; light tint multipliers shape each mountain's mood.
SHOT = {
    "peak_lodge_gate": {
        "az": 24.0, "el": 11.0, "margin": 0.88,
        "bg": (0.060, 0.070, 0.105), "floor": (0.15, 0.16, 0.19),
        "key": (1.15, 0.86, 0.62), "fill": (0.6, 0.72, 0.95), "rim": (0.95, 0.82, 0.7),
        "key_s": 4.6, "fill_s": 0.9, "rim_s": 2.8,
    },
    "needle_spire": {
        "az": 30.0, "el": 8.0, "margin": 0.86,
        "bg": (0.028, 0.040, 0.072), "floor": (0.075, 0.10, 0.145),
        "key": (0.86, 0.93, 1.0), "fill": (0.5, 0.68, 0.95), "rim": (0.82, 0.9, 1.0),
        "key_s": 4.4, "fill_s": 0.9, "rim_s": 3.0,
    },
    "giant_ribcage": {
        "az": 28.0, "el": 9.0, "margin": 0.9,
        "bg": (0.040, 0.056, 0.042), "floor": (0.07, 0.085, 0.065),
        "key": (1.05, 1.0, 0.78), "fill": (0.62, 0.78, 0.62), "rim": (0.95, 0.95, 0.72),
        "key_s": 4.3, "fill_s": 0.9, "rim_s": 2.6,
    },
    "red_obelisk": {
        "az": 30.0, "el": 9.0, "margin": 0.86,
        "bg": (0.085, 0.052, 0.038), "floor": (0.135, 0.085, 0.065),
        "key": (1.15, 0.82, 0.58), "fill": (0.72, 0.58, 0.55), "rim": (1.1, 0.7, 0.45),
        "key_s": 4.5, "fill_s": 0.8, "rim_s": 2.8,
    },
    "storm_belltower": {
        "az": 26.0, "el": 7.0, "margin": 0.86,
        "bg": (0.032, 0.042, 0.060), "floor": (0.065, 0.08, 0.105),
        "key": (0.85, 0.92, 1.0), "fill": (0.5, 0.62, 0.82), "rim": (0.86, 0.93, 1.0),
        "key_s": 4.0, "fill_s": 0.85, "rim_s": 3.0,
    },
    "glass_crown_spire": {
        "az": 24.0, "el": 8.0, "margin": 0.88,
        "bg": (0.045, 0.022, 0.070), "floor": (0.06, 0.038, 0.085),
        "key": (1.05, 0.82, 1.0), "fill": (0.62, 0.45, 0.95), "rim": (1.0, 0.55, 0.92),
        "key_s": 4.1, "fill_s": 1.0, "rim_s": 3.1,
    },
    "blue_bore_arch": {
        "az": 24.0, "el": 8.0, "margin": 0.9,
        "bg": (0.022, 0.046, 0.078), "floor": (0.075, 0.115, 0.155),
        "key": (0.82, 0.93, 1.0), "fill": (0.5, 0.72, 1.0), "rim": (0.7, 0.92, 1.0),
        "key_s": 4.3, "fill_s": 0.95, "rim_s": 3.0,
    },
    "icebreaker_wreck": {
        "az": 38.0, "el": 14.0, "margin": 0.88,
        "bg": (0.030, 0.052, 0.085), "floor": (0.085, 0.125, 0.165),
        "key": (1.0, 0.92, 0.82), "fill": (0.56, 0.74, 0.98), "rim": (0.86, 0.94, 1.0),
        "key_s": 4.5, "fill_s": 0.95, "rim_s": 2.9,
    },
    "avalanche_gate": {
        "az": 26.0, "el": 12.0, "margin": 0.88,
        "bg": (0.042, 0.056, 0.085), "floor": (0.125, 0.14, 0.175),
        "key": (1.05, 0.93, 0.82), "fill": (0.62, 0.75, 0.96), "rim": (0.95, 0.9, 0.84),
        "key_s": 4.4, "fill_s": 0.9, "rim_s": 2.8,
    },
    "quarry_derrick": {
        "az": 36.0, "el": 9.0, "margin": 0.88,
        "bg": (0.078, 0.048, 0.036), "floor": (0.125, 0.082, 0.062),
        "key": (1.12, 0.84, 0.62), "fill": (0.7, 0.58, 0.54), "rim": (1.08, 0.72, 0.48),
        "key_s": 4.5, "fill_s": 0.85, "rim_s": 2.7,
    },
}

EXTRA = [
    ("giant_ribcage_side", "giant_ribcage", {"az": 76.0, "el": 8.0, "margin": 0.9}),
    ("icebreaker_wreck_stern", "icebreaker_wreck", {"az": 152.0, "el": 13.0, "margin": 0.88}),
    ("glass_crown_spire_side", "glass_crown_spire", {"az": 70.0, "el": 10.0, "margin": 0.9}),
    ("peak_lodge_gate_wide", "peak_lodge_gate", {"az": 42.0, "el": 14.0, "margin": 0.92}),
]


def setup_biome_render(res_x, res_y, samples, bg):
    sc = RP.clear_scene()
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = res_x
    sc.render.resolution_y = res_y
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.compression = 90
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
    world = bpy.data.worlds.new("BiomeWorld")
    world.use_nodes = True
    node = world.node_tree.nodes.get("Background")
    node.inputs[0].default_value = (bg[0], bg[1], bg[2], 1.0)
    node.inputs[1].default_value = 1.0
    sc.world = world
    return sc


def add_biome_lights(az, cfg):
    key = cfg.get("key", (1.0, 0.95, 0.88))
    fill = cfg.get("fill", (0.72, 0.82, 1.0))
    rim = cfg.get("rim", (0.78, 0.88, 1.0))
    RP.add_sun("Key", az - 42.0, 44.0, cfg.get("key_s", 4.2), key)
    RP.add_sun("Fill", az + 62.0, 18.0, cfg.get("fill_s", 0.8), fill)
    RP.add_sun("Rim", az + 158.0, 28.0, cfg.get("rim_s", 3.0), rim)
    RP.add_sun("Under", az + 20.0, -35.0, 0.32, fill)


def shot_biome(name, res_x, res_y, samples, cfg=None, filename=None):
    base = SHOT.get(name, {})
    cfg = {**base, **(cfg or {})}
    setup_biome_render(res_x, res_y, samples, cfg["bg"])
    RP.add_floor(cfg["floor"])
    info = RP.import_model(name, SRC_DIR, drop_to_floor=True)
    mn, mx = info["min"], info["max"]
    add_biome_lights(cfg.get("az", 30.0), cfg)
    cam = RP.make_camera()
    RP.frame_camera(cam, mn, mx, cfg.get("az", 30.0), cfg.get("el", 10.0),
                    margin=cfg.get("margin", 0.88), res_x=res_x, res_y=res_y)
    out = os.path.join(QA_DIR, (filename or name) + ".png")
    RP.render(out)
    return out


def shot_grid_lineup(names, filename, res_x, res_y, samples, cols, cell_size, az=28.0, el=15.0,
                     bg=(0.018, 0.025, 0.040), floor=(0.036, 0.048, 0.068)):
    """2-row (or N-row) grid lineup; each model normalised to `cell_size` max dimension."""
    setup_biome_render(res_x, res_y, samples, bg)
    RP.add_floor(floor)
    rows = math.ceil(len(names) / cols)
    placed = []
    objs = []
    gap_x = cell_size * 0.30
    gap_y = cell_size * 0.48
    for i, n in enumerate(names):
        r = i // cols
        c = i % cols
        info = RP.import_model(n, SRC_DIR, drop_to_floor=True)
        mn, mx = RP.world_bbox(info["meshes"])
        dim = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
        sc = cell_size / dim
        info["root"].scale = (sc, sc, sc)
        bpy.context.view_layer.update()
        mn, mx = RP.world_bbox(info["meshes"])
        cx = (c - (cols - 1) * 0.5) * (cell_size + gap_x)
        cy = (r - (rows - 1) * 0.5) * -(cell_size * 0.85 + gap_y)
        info["root"].location.x += cx - (mn.x + mx.x) * 0.5
        info["root"].location.y += cy - (mn.y + mx.y) * 0.5
        bpy.context.view_layer.update()
        placed.append(info)
        objs.extend(info["meshes"])
        print(f"[preview] lineup cell {i}: {n} scale={sc:.3f}")
    bpy.context.view_layer.update()
    mn, mx = RP.world_bbox(objs)
    RP.add_sun("Key", az - 40.0, 46.0, 4.3, (1.0, 0.95, 0.88))
    RP.add_sun("Fill", az + 60.0, 20.0, 0.9, (0.72, 0.82, 1.0))
    RP.add_sun("Rim", az + 160.0, 26.0, 3.0, (0.8, 0.9, 1.0))
    cam = RP.make_camera()
    cam.data.lens = 58.0
    RP.frame_camera(cam, mn, mx, az, el, margin=0.9, res_x=res_x, res_y=res_y)
    RP.render(os.path.join(QA_DIR, filename))


def shot_row_lineup(names, filename, res_x, res_y, samples, az=26.0, el=12.0):
    """Single-row lineup normalised to the same max dimension (reads span differences)."""
    setup_biome_render(res_x, res_y, samples, (0.018, 0.025, 0.040))
    RP.add_floor((0.036, 0.048, 0.068))
    size = 5.0
    gap = 1.6
    x = 0.0
    placed = []
    objs = []
    for n in names:
        info = RP.import_model(n, SRC_DIR, drop_to_floor=True)
        mn, mx = RP.world_bbox(info["meshes"])
        dim = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
        sc = size / dim
        info["root"].scale = (sc, sc, sc)
        bpy.context.view_layer.update()
        mn, mx = RP.world_bbox(info["meshes"])
        w = mx.x - mn.x
        info["root"].location.x += x + w * 0.5 - (mn.x + mx.x) * 0.5
        info["root"].location.y += -(mn.y + mx.y) * 0.5
        x += w + gap
        placed.append(info)
        objs.extend(info["meshes"])
    bpy.context.view_layer.update()
    mn, mx = RP.world_bbox(objs)
    shift = -(mn.x + mx.x) * 0.5
    for info in placed:
        info["root"].location.x += shift
    bpy.context.view_layer.update()
    mn, mx = RP.world_bbox(objs)
    RP.add_sun("Key", az - 40.0, 44.0, 4.3, (1.0, 0.95, 0.88))
    RP.add_sun("Fill", az + 60.0, 20.0, 0.9, (0.72, 0.82, 1.0))
    RP.add_sun("Rim", az + 160.0, 26.0, 3.0, (0.8, 0.9, 1.0))
    cam = RP.make_camera()
    RP.frame_camera(cam, mn, mx, az, el, margin=0.9, res_x=res_x, res_y=res_y)
    RP.render(os.path.join(QA_DIR, filename))


def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    only = None
    lineups = True
    extras = True
    res_x, res_y = 1100, 800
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
    names = [n for n in BIOME_MODEL_ORDER if os.path.exists(os.path.join(SRC_DIR, n + ".glb"))]
    if only is not None:
        names = [n for n in names if n in only]
    os.makedirs(QA_DIR, exist_ok=True)
    t0 = time.time()
    for n in names:
        shot_biome(n, res_x, res_y, samples)
    if extras:
        for fname, model_name, cfg in EXTRA:
            if model_name in names and os.path.exists(os.path.join(SRC_DIR, model_name + ".glb")):
                shot_biome(model_name, res_x, res_y, samples, cfg=cfg, filename=fname)
    if lineups:
        all_names = [n for n in BIOME_MODEL_ORDER if os.path.exists(os.path.join(SRC_DIR, n + ".glb"))]
        shot_grid_lineup(all_names, "lineup_all.png", 2400, 1180, samples, cols=5, cell_size=8.0)
        shot_row_lineup(["peak_lodge_gate", "giant_ribcage", "glass_crown_spire",
                         "blue_bore_arch", "avalanche_gate"],
                        "lineup_arches.png", 2400, 760, samples, az=22.0, el=11.0)
        shot_row_lineup(["needle_spire", "red_obelisk", "storm_belltower",
                         "quarry_derrick", "icebreaker_wreck"],
                        "lineup_landmarks.png", 2400, 900, samples, az=32.0, el=12.0)
    print(f"[preview] biome previews done in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
