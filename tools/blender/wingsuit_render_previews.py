"""wingsuit_render_previews.py - Eevee studio renders of the exported WINGSUIT
kit GLBs assembled with the PILOT detail kit (headless Blender).

Run:
    /opt/homebrew/bin/blender -b --factory-startup \
        --python tools/blender/wingsuit_render_previews.py -- [--size 1400x950] [--samples 32]

Renders into qa-shots/blender/wingsuit/:
  * wingsuit_body_core.png, wingsuit_wing_kestrel.png (hero part shots)
  * wingsuit_full_assembly.png / _top.png / _belly.png / _closeup.png: the
    complete modelled flyer (wingsuit body + wings + pilot detail kit) with
    Kestrel livery tints, using the exact render/models.js transforms.
  * wingsuit_lineup.png: all 8 character wing silhouettes in a row.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import palette  # noqa: E402
from pilot_palette import PILOT_MATERIALS, PILOT_MODEL_ORDER  # noqa: E402
from wingsuit_palette import (  # noqa: E402
    WINGSUIT_MATERIALS,
    WING_CHARACTERS,
    WING_SHAPES,
)

palette.MATERIALS.update(PILOT_MATERIALS)
palette.MATERIALS.update(WINGSUIT_MATERIALS)

import bpy  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402
import bsr_kit as K  # noqa: E402
import render_previews as RP  # noqa: E402
import pilot_render_previews as PRP  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
WS_SRC = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "wingsuit", "src")
PILOT_SRC = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "pilot", "src")
QA_DIR = os.path.join(REPO_ROOT, "qa-shots", "blender", "wingsuit")
RP.QA_DIR = QA_DIR
PRP.QA_DIR = QA_DIR

# Kestrel livery (matches render/models.js / main.js)
LIVERY = {
    "wingsuitSuit": "#ff8a3d",
    "wingsuitDark": "#94512b",
    "wingsuitAccent": "#1b2430",
    "wingsuitMembrane": "#ffb37a",
    "wingsuitSeam": "#9e6c47",
    "wingsuitTrim": "#151c26",
    "pilotShell": "#f4e9d8",
    "pilotSuit": "#ff8a3d",
    "pilotAccent": "#1b2430",
}


def import_ws(name, tint_map=None, gltf_matrix=None):
    PRP.SRC_DIR = WS_SRC
    return PRP.import_part(name, tint_map=tint_map, gltf_matrix=gltf_matrix, drop=False)


def import_pilot(name, tint_map=None, gltf_matrix=None):
    PRP.SRC_DIR = PILOT_SRC
    return PRP.import_part(name, tint_map=tint_map, gltf_matrix=gltf_matrix, drop=False)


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
         + (u ** 2) * p["droop"]
         + lift)
    return Vector((x, y, z))


def orient_matrix(from_pt, to_pt):
    """glTF-space matrix: +Y axis at from_pt aimed toward to_pt."""
    d = Vector(to_pt) - Vector(from_pt)
    length = d.length
    q = Vector((0.0, 1.0, 0.0)).rotation_difference(d.normalized())
    M = Matrix.Translation(tuple(from_pt)) @ q.to_matrix().to_4x4()
    return M, length


def build_flyer(character="kestrel"):
    """Full modelled flyer in glTF space, exact render/models.js hierarchy."""
    p = WING_SHAPES[character]
    objs = []
    priv = []

    # core body, neck collar, pilot kit torso/pack/head
    priv.append(import_ws("body_core", LIVERY))
    priv.append(import_ws("body_neck", LIVERY,
                          Matrix.Translation((0.0, 0.1, -0.64)) @ Matrix.Translation((0.0, -0.005, 0.13))))
    priv.append(import_pilot("harness_detail", LIVERY, Matrix.Translation((0.0, 0.02, 0.03))))
    priv.append(import_pilot("pack_detail", LIVERY, Matrix.Translation((0.0, 0.2, 0.14))))
    M_head = Matrix.Translation((0.0, 0.1, -0.64))
    priv.append(import_pilot("helmet_detail", LIVERY, M_head))
    priv.append(import_pilot("visor_detail", LIVERY, M_head))

    # arms + wings
    for side in (-1, 1):
        wo = Vector((side * 0.19, 0.055, -0.24))
        M_wing = Matrix.Translation(tuple(wo))
        w = import_ws("wing_" + character, LIVERY, M_wing)
        if side < 0:
            # mirror across X for left side (preview-only negative scale)
            w["root"].matrix_world = w["root"].matrix_world @ Matrix.Diagonal((-1.0, 1.0, 1.0, 1.0))
        priv.append(w)

        shoulder = wo + Vector((0.0, 0.035, 0.02))
        elbow = wo + wing_point(p, side, 0.44, 0.08, 0.042)
        wrist = wo + wing_point(p, side, 0.84, 0.06, 0.034)
        M_up, len_up = orient_matrix(shoulder, elbow)
        up = import_ws("body_upper_arm", LIVERY, M_up)
        up["root"].scale.y = len_up / 0.5
        priv.append(up)

        M_fo, len_fo = orient_matrix(elbow, wrist)
        fo = import_ws("body_forearm", LIVERY, M_fo)
        fo["root"].scale.y = len_fo / 0.5
        priv.append(fo)

        cuff_dir = (wrist - elbow).normalized()
        Rq = Vector((0.0, 0.0, -1.0)).rotation_difference(cuff_dir).to_matrix().to_4x4()
        priv.append(import_pilot("glove_detail", LIVERY, Matrix.Translation(tuple(wrist)) @ Rq))

    # legs
    for side in (-1, 1):
        hip = Vector((0.0, -0.02, 0.46)) + Vector((side * 0.10, 0.0, 0.0))
        priv.append(import_ws("body_thigh", LIVERY, Matrix.Translation(tuple(hip))))
        shin = hip + Vector((0.0, 0.0, 0.27))
        priv.append(import_ws("body_shin", LIVERY, Matrix.Translation(tuple(shin))))
        boot = Matrix.Translation(tuple(shin)) @ Matrix.Translation((0.0, -0.005, 0.25)) @ Matrix.Rotation(math.pi, 4, "Y")
        priv.append(import_pilot("boot_detail", LIVERY, boot))

    bpy.context.view_layer.update()
    all_meshes = [m for p_ in priv for m in p_["meshes"]]
    return all_meshes


def prep_scene(res_x, res_y, samples, az, floor_z=None):
    PRP.setup_scene(res_x, res_y, samples, floor_z=floor_z)
    if floor_z is not None:
        RP.add_studio_lights(az)


def shot_assembly(filename, az, el, res_x=1500, res_y=1000, samples=32, mode="full"):
    PRP.setup_scene(res_x, res_y, samples)
    meshes = build_flyer("kestrel")
    mn, mx = PRP.world_bbox(meshes)
    if mode != "belly":
        PRP.add_ground(mn.z - 0.015, (0.022, 0.030, 0.046))
        RP.add_studio_lights(az)
    else:
        RP.add_sun("KeyUnder", az - 34.0, -40.0, 4.4, (1.0, 0.94, 0.86))
        RP.add_sun("FillUnder", az + 58.0, -15.0, 1.1, (0.72, 0.82, 1.0))
        RP.add_sun("RimUnder", az + 158.0, -24.0, 3.0, (0.78, 0.88, 1.0))
    cam = RP.make_camera()
    if mode == "closeup":
        focus = Vector(((mn.x + mx.x) * 0.5, (mn.y + mx.y) * 0.5, mn.z + (mx.z - mn.z) * 0.62))
        half = (mx - mn) * 0.32
        fmn, fmx = focus - half, focus + half
    else:
        fmn, fmx = mn, mx
    RP.frame_camera(cam, fmn, fmx, az, el, margin=0.92, res_x=res_x, res_y=res_y)
    PRP.render(os.path.join(QA_DIR, filename + ".png"))


def shot_lineup(res_x=1850, res_y=620, samples=28):
    PRP.setup_scene(res_x, res_y, samples, floor_z=0.0, floor_rgb=(0.022, 0.030, 0.046))
    all_m = []
    for i, ch in enumerate(WING_CHARACTERS):
        M = (Matrix.Translation((-5.4 + i * 1.55, 0.0, 0.0))
             @ Matrix.Rotation(math.pi * 0.5, 4, "Y"))
        w = import_ws("wing_" + ch, LIVERY, M)
        all_m += w["meshes"]
    mn, mx = PRP.world_bbox(all_m)
    RP.add_studio_lights(32.0)
    cam = RP.make_camera()
    RP.frame_camera(cam, mn, mx, 0.0, 88.0, margin=0.90, res_x=res_x, res_y=res_y)
    PRP.render(os.path.join(QA_DIR, "wingsuit_lineup.png"))


def main():
    os.makedirs(QA_DIR, exist_ok=True)
    t0 = time.time()
    PRP.SRC_DIR = WS_SRC
    PRP.QA_DIR = QA_DIR
    PRP.shot_part("body_core", 1100, 820, 28, cfg={"az": 34.0, "el": 24.0}, filename="wingsuit_body_core")
    PRP.shot_part("wing_kestrel", 1200, 820, 28, cfg={"az": 28.0, "el": 48.0}, filename="wingsuit_wing_kestrel")
    shot_lineup()
    shot_assembly("wingsuit_full_assembly", az=34.0, el=26.0)
    shot_assembly("wingsuit_full_top", az=18.0, el=62.0)
    shot_assembly("wingsuit_full_belly", az=30.0, el=-30.0, mode="belly")
    shot_assembly("wingsuit_full_closeup", az=42.0, el=22.0, mode="closeup")
    print(f"[wingsuit-preview] done in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
