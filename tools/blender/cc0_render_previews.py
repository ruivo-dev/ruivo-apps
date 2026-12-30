"""cc0_render_previews.py - Eevee hero renders of the exported CC0 prop pack.

Run:
    /opt/homebrew/bin/blender -b --factory-startup --python tools/blender/cc0_render_previews.py -- \
        [--only name[,name]] [--no-lineups] [--size 1100x800] [--samples 32]

Imports the *exported* GLBs from
apps/blood-summit-rush/render/assets/models/cc0/src, swaps in the shared
palette materials (base + CC0 slots, base colour * vertex colour), and renders
per-model hero shots (cold alpine studio light) plus lineups into
qa-shots/blender/cc0/.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import palette  # noqa: E402
from cc0_palette import CC0_MATERIALS, CC0_MODEL_ORDER  # noqa: E402

# CC0 slots visible to bsr_kit / preview material builder (no base file edit)
palette.MATERIALS.update(CC0_MATERIALS)

import bpy  # noqa: E402
import bsr_kit as K  # noqa: E402
import render_previews as RP  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "cc0", "src")
QA_DIR = os.path.join(REPO_ROOT, "qa-shots", "blender", "cc0")
RP.QA_DIR = QA_DIR

# Per-model hero shot: az from front (+Y blender) toward right (+X), el deg above horizon.
SHOT = {
    "rock_07": {"az": 34.0, "el": 20.0, "floor": (0.10, 0.115, 0.14)},
    "rock_09": {"az": 42.0, "el": 26.0, "floor": (0.10, 0.115, 0.14)},
    "rock_face_01": {"az": 28.0, "el": 12.0, "floor": (0.09, 0.105, 0.13)},
    "rock_face_02": {"az": 36.0, "el": 14.0, "floor": (0.09, 0.105, 0.13)},
    "moon_rock_02": {"az": 34.0, "el": 20.0, "floor": (0.085, 0.10, 0.12)},
    "moon_rock_04": {"az": 42.0, "el": 24.0, "floor": (0.085, 0.10, 0.12)},
    "tree_stump_01": {"az": 32.0, "el": 22.0, "floor": (0.075, 0.09, 0.085)},
    "dry_branches_medium_01": {"az": 30.0, "el": 28.0, "floor": (0.075, 0.088, 0.085)},
    "street_lamp_01": {"az": 36.0, "el": 12.0, "floor": (0.07, 0.082, 0.105), "margin": 0.9},
    "stone_fire_pit": {"az": 34.0, "el": 30.0, "floor": (0.085, 0.092, 0.10)},
}

EXTRA = [
    ("rock_face_01_angle", "rock_face_01", {"az": -32.0, "el": 20.0}),
    ("rock_face_02_angle", "rock_face_02", {"az": 70.0, "el": 16.0}),
    ("street_lamp_01_closeup", "street_lamp_01", {"az": 30.0, "el": 4.0, "margin": 0.8}),
    ("stone_fire_pit_top", "stone_fire_pit", {"az": 20.0, "el": 52.0}),
]


def setup_cc0_render(res_x, res_y, samples, bg=(0.030, 0.040, 0.062)):
    RP.clear_scene()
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
    world = bpy.data.worlds.new("CC0World")
    world.use_nodes = True
    node = world.node_tree.nodes.get("Background")
    node.inputs[0].default_value = (bg[0], bg[1], bg[2], 1.0)
    node.inputs[1].default_value = 1.0
    sc.world = world
    return sc


def add_cc0_lights(az):
    RP.add_sun("Key", az - 42.0, 44.0, 4.3, (1.0, 0.95, 0.87))
    RP.add_sun("Fill", az + 62.0, 18.0, 0.9, (0.70, 0.82, 1.0))
    RP.add_sun("Rim", az + 158.0, 28.0, 3.1, (0.78, 0.88, 1.0))
    RP.add_sun("Under", az + 20.0, -35.0, 0.32, (0.6, 0.7, 0.95))


def shot_cc0(name, res_x, res_y, samples, cfg=None, filename=None):
    cfg = {**SHOT.get(name, {}), **(cfg or {})}
    setup_cc0_render(res_x, res_y, samples)
    RP.add_floor(cfg.get("floor", (0.085, 0.10, 0.12)))
    info = RP.import_model(name, SRC_DIR, drop_to_floor=True)
    mn, mx = info["min"], info["max"]
    add_cc0_lights(cfg.get("az", 34.0))
    cam = RP.make_camera()
    RP.frame_camera(cam, mn, mx, cfg.get("az", 34.0), cfg.get("el", 18.0),
                    margin=cfg.get("margin", 0.86), res_x=res_x, res_y=res_y)
    out = os.path.join(QA_DIR, (filename or name) + ".png")
    RP.render(out)
    return out


def shot_grid_lineup(names, filename, res_x, res_y, samples, cols, cell_size, az=28.0, el=16.0):
    setup_cc0_render(res_x, res_y, samples)
    RP.add_floor((0.085, 0.10, 0.12))
    rows = math.ceil(len(names) / cols)
    placed = []
    objs = []
    gap_x = cell_size * 0.30
    gap_y = cell_size * 0.46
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
    bpy.context.view_layer.update()
    mn, mx = RP.world_bbox(objs)
    add_cc0_lights(az)
    cam = RP.make_camera()
    cam.data.lens = 56.0
    RP.frame_camera(cam, mn, mx, az, el, margin=0.9, res_x=res_x, res_y=res_y)
    RP.render(os.path.join(QA_DIR, filename))


def shot_row_lineup(names, filename, res_x, res_y, samples, az=26.0, el=14.0):
    """True-scale row: every model at its runtime metre size."""
    setup_cc0_render(res_x, res_y, samples)
    RP.add_floor((0.085, 0.10, 0.12))
    gap = 0.9
    x = 0.0
    placed = []
    objs = []
    for n in names:
        info = RP.import_model(n, SRC_DIR, drop_to_floor=True)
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
    add_cc0_lights(az)
    cam = RP.make_camera()
    cam.data.lens = 58.0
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
    names = [n for n in CC0_MODEL_ORDER if os.path.exists(os.path.join(SRC_DIR, n + ".glb"))]
    if only is not None:
        names = [n for n in names if n in only]
    os.makedirs(QA_DIR, exist_ok=True)
    t0 = time.time()
    for n in names:
        shot_cc0(n, res_x, res_y, samples)
    if extras:
        for fname, model_name, cfg in EXTRA:
            if model_name in names and os.path.exists(os.path.join(SRC_DIR, model_name + ".glb")):
                shot_cc0(model_name, res_x, res_y, samples, cfg=cfg, filename=fname)
    if lineups:
        all_names = [n for n in CC0_MODEL_ORDER if os.path.exists(os.path.join(SRC_DIR, n + ".glb"))]
        if len(all_names) == len(CC0_MODEL_ORDER):
            shot_grid_lineup(all_names, "lineup_all.png", 2200, 1200, samples, cols=5, cell_size=4.0)
            shot_row_lineup(
                ["rock_face_02", "street_lamp_01", "rock_face_01", "tree_stump_01",
                 "rock_07", "dry_branches_medium_01", "rock_09", "stone_fire_pit",
                 "moon_rock_02", "moon_rock_04"],
                "lineup_scale.png", 2400, 860, samples, az=20.0, el=16.0,
            )
    print(f"[preview] cc0 previews done in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
