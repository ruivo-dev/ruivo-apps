"""wingsuit_kit.py - headless Blender builder for the Blood Summit Rush
WINGSUIT kit: complete sculpted body + wing replacement for the procedural
wingsuit flyer (torso/pelvis/tail, neck collar, upper/fore arms with elbow
armor, thighs/shins with knee armor, and 8 character-specific cambered closed
airfoil wing membranes with ribs, trim, livery tip panels, tip fins and lights).

Run:
    /opt/homebrew/bin/blender -b --factory-startup \
        --python tools/blender/wingsuit_kit.py -- [--only name[,name]] [--verbose] [--out dir]

Coordinates are authored in glTF/Three space (+X right, +Y up, -Z forward,
belly -Y), mapped into Blender at vertex creation time by bsr_kit.G().  Every
part is built with real bmesh lofting, baked through Triangulate + Weighted
Normal modifiers, smooth-shaded with crisp sharp-edge thresholds, vertex-
coloured from position/normal, joined per model into one mesh with one
primitive per material slot, and exported as GLB under
apps/blood-summit-rush/render/assets/models/wingsuit/src/.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import palette  # noqa: E402
from pilot_palette import PILOT_MATERIALS  # noqa: E402
from wingsuit_palette import (  # noqa: E402
    WINGSUIT_MATERIALS,
    WINGSUIT_MODEL_ORDER,
    WINGSUIT_TRI_BUDGET,
    WING_CHARACTERS,
    WING_SHAPES,
)

# Both pilot hardware slots and wingsuit slots are visible to bsr_kit.material().
palette.MATERIALS.update(PILOT_MATERIALS)
palette.MATERIALS.update(WINGSUIT_MATERIALS)

import bpy  # noqa: E402
import bmesh  # noqa: E402

import bsr_kit as K  # noqa: E402
import pilot_kit as P  # noqa: E402
from bsr_kit import G, T, mix, mul, clamp, smoothstep, vnoise  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "wingsuit", "src")

WHITE = (1.0, 1.0, 1.0)
sgnpow = P.sgnpow
super_ring = P.super_ring
add_loft = P.add_loft
add_box = P.add_box
build_part = P.build_part
grad_color = P.grad_color


def xy_section(z, hx, y_bot, y_top, n=12, p=0.74, phase=0.0):
    cy = (y_bot + y_top) * 0.5
    ry = max(1e-4, (y_top - y_bot) * 0.5)
    return P.super_ring(0.0, cy, z, hx, ry, n=n, p=p, plane="xy", phase=phase)


def xz_section(y, rx, rz, cx=0.0, cz=0.0, n=10, p=0.78, phase=0.0):
    """Closed superellipse ring in the glTF XZ plane at height y."""
    return P.super_ring(cx, y, cz, rx, rz, n=n, p=p, plane="xz", phase=phase)


def tube_ring(center, radius, n=6, axis="z", pitch=0.0):
    """Small closed polygon ring around `center` perpendicular to `axis`."""
    cx, cy, cz = center
    pts = []
    for k in range(n):
        a = 2.0 * math.pi * k / n + pitch
        u = radius * math.cos(a)
        v = radius * math.sin(a)
        if axis == "x":
            pts.append((cx, cy + u, cz + v))
        elif axis == "y":
            pts.append((cx + u, cy, cz + v))
        else:
            pts.append((cx + u, cy + u * 0.0 + v, cz))
    return pts


def edge_tube(bm, centers, radii, n=6, color=(0.92, 0.93, 0.96)):
    """Loft a closed tube along a 3D polyline with tangent-oriented rings."""
    rings = []
    for i, c in enumerate(centers):
        if i == 0:
            t = (centers[1][0] - c[0], centers[1][1] - c[1], centers[1][2] - c[2])
        elif i == len(centers) - 1:
            t = (c[0] - centers[i - 1][0], c[1] - centers[i - 1][1], c[2] - centers[i - 1][2])
        else:
            t = (centers[i + 1][0] - centers[i - 1][0],
                 centers[i + 1][1] - centers[i - 1][1],
                 centers[i + 1][2] - centers[i - 1][2])
        tl = math.sqrt(sum(v * v for v in t)) or 1.0
        t = (t[0] / tl, t[1] / tl, t[2] / tl)
        up = (0.0, 1.0, 0.0)
        if abs(t[1]) > 0.92:
            up = (1.0, 0.0, 0.0)
        # b = t x up, n = b x t
        bx = t[1] * up[2] - t[2] * up[1]
        by = t[2] * up[0] - t[0] * up[2]
        bz = t[0] * up[1] - t[1] * up[0]
        bl = math.sqrt(bx * bx + by * by + bz * bz) or 1.0
        b = (bx / bl, by / bl, bz / bl)
        nvec = (b[1] * t[2] - b[2] * t[1], b[2] * t[0] - b[0] * t[2], b[0] * t[1] - b[1] * t[0])
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        ring = []
        for k in range(n):
            a = 2.0 * math.pi * k / n
            ca, sa = math.cos(a) * r, math.sin(a) * r
            ring.append((c[0] + b[0] * ca + nvec[0] * sa,
                         c[1] + b[1] * ca + nvec[1] * sa,
                         c[2] + b[2] * ca + nvec[2] * sa))
        rings.append(ring)
    return add_loft(bm, rings, color=color, cap_start=True, cap_end=True)


# ===========================================================================
# 1. body_core - sculpted torso, chest keel, shoulder cowls, pelvis, tail
# ===========================================================================
TORSO_STATIONS = [
    # z, hx, y_bot, y_top, p
    (-0.335, 0.088, -0.082, 0.100, 0.78),
    (-0.285, 0.150, -0.128, 0.142, 0.76),
    (-0.225, 0.205, -0.155, 0.168, 0.72),
    (-0.140, 0.222, -0.165, 0.175, 0.70),
    (-0.030, 0.212, -0.158, 0.168, 0.70),
    ( 0.090, 0.196, -0.146, 0.155, 0.72),
    ( 0.200, 0.188, -0.136, 0.146, 0.72),
    ( 0.300, 0.198, -0.138, 0.148, 0.72),
    ( 0.390, 0.182, -0.122, 0.130, 0.74),
    ( 0.455, 0.140, -0.095, 0.105, 0.76),
    ( 0.500, 0.080, -0.058, 0.068, 0.78),
]


def build_body_core():
    parts = []

    # ---- primary sculpted torso + pelvis shell (wingsuitSuit) ----
    bm = K.new_bm()
    rings = [xy_section(z, hx, yb, yt, n=16, p=p) for (z, hx, yb, yt, p) in TORSO_STATIONS]
    add_loft(bm, rings, color=(0.96, 0.97, 0.99))

    def torso_color(p, n, c):
        x, y, z = p
        # soft fabric highlight on the upper chest, shadow in the waist/underarm
        k = 0.90 + 0.10 * smoothstep(-0.14, 0.13, y)
        k *= 0.94 + 0.08 * smoothstep(-0.25, -0.05, z) * smoothstep(0.32, 0.12, z)
        k *= 1.0 - 0.09 * math.exp(-((z - 0.18) / 0.075) ** 2) * smoothstep(0.0, 0.16, abs(x))
        k *= 0.97 + 0.04 * vnoise(p, 14.0)
        return grad_color(c, k)

    parts.append(build_part("core_shell", bm, "wingsuitSuit", sharp_angle=58, color_fn=torso_color,
                            modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                       {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.52}]))

    # ---- shoulder cowls / aero yoke (wingsuitAccent) ----
    bm = K.new_bm()
    for side in (-1, 1):
        cowl = [
            (side * 0.145, 0.045, -0.275, 0.062, 0.058),
            (side * 0.185, 0.052, -0.235, 0.072, 0.066),
            (side * 0.220, 0.058, -0.185, 0.068, 0.062),
            (side * 0.255, 0.064, -0.145, 0.045, 0.045),
        ]
        rings = [xz_section(cy, rx, rz, cx, cz, n=10, p=0.76) for (cx, cy, cz, rx, rz) in cowl]
        add_loft(bm, rings, color=(0.95, 0.96, 0.99))
    parts.append(build_part("core_shoulder_cowls", bm, "wingsuitAccent", sharp_angle=48))

    # ---- back spine fairing + lower lumbar panel (wingsuitDark) ----
    bm = K.new_bm()
    spine = [
        (-0.28, 0.075, 0.145, 0.175),
        (-0.14, 0.088, 0.160, 0.190),
        ( 0.02, 0.082, 0.152, 0.182),
        ( 0.16, 0.074, 0.138, 0.165),
        ( 0.30, 0.068, 0.132, 0.158),
    ]
    rings = []
    for (z, hx, y_lo, y_hi) in spine:
        outer = [(-hx, y_lo + 0.008, z), (-hx * 0.45, y_hi, z), (0.0, y_hi + 0.010, z),
                 (hx * 0.45, y_hi, z), (hx, y_lo + 0.008, z)]
        inner = [(hx * 0.86, y_lo - 0.012, z), (0.0, y_lo - 0.016, z), (-hx * 0.86, y_lo - 0.012, z)]
        rings.append(outer + inner)
    add_loft(bm, rings, color=(0.90, 0.91, 0.95))
    parts.append(build_part("core_spine_fairing", bm, "wingsuitDark", sharp_angle=46))

    # ---- belly zip channel / centre seam (webbing) ----
    bm = K.new_bm()
    zst = [-0.25, -0.12, 0.02, 0.16, 0.30, 0.40]
    rings = []
    for z in zst:
        y = -0.150 + 0.014 * smoothstep(-0.25, 0.30, z)
        rings.append([(-0.013, y, z), (0.013, y, z), (0.013, y - 0.010, z), (-0.013, y - 0.010, z)])
    add_loft(bm, rings, color=(0.86, 0.88, 0.92))
    parts.append(build_part("core_zip_tape", bm, "webbing", sharp_angle=42))

    # ---- flank livery stripes (wingsuitAccent) ----
    bm = K.new_bm()
    for side in (-1, 1):
        rings = []
        for (z, hx, yb, yt, _) in TORSO_STATIONS[1:9]:
            x = side * (hx - 0.004)
            cy = (yb + yt) * 0.5 + 0.012
            h = max(0.010, (yt - yb) * 0.10)
            rings.append([(x, cy - h, z), (x, cy + h, z),
                          (x - side * 0.012, cy + h, z), (x - side * 0.012, cy - h, z)])
        add_loft(bm, rings, color=(0.96, 0.97, 1.0))
    parts.append(build_part("core_flank_stripes", bm, "wingsuitAccent", sharp_angle=44))

    # ---- sculpted tail stabiliser between the legs (wingsuitAccent + wingsuitDark) ----
    bm = K.new_bm()
    tail = [
        (0.40, 0.098, 0.028, 0.060),
        (0.48, 0.088, 0.032, 0.056),
        (0.58, 0.060, 0.036, 0.044),
        (0.68, 0.026, 0.038, 0.026),
        (0.73, 0.008, 0.040, 0.010),
    ]
    rings = []
    for (z, hx, yc, hy) in tail:
        rings.append([(-hx, yc, z), (0.0, yc + hy, z), (hx, yc, z), (0.0, yc - hy * 0.7, z)])
    add_loft(bm, rings, color=(0.95, 0.96, 0.99))
    parts.append(build_part("core_tail", bm, "wingsuitAccent", sharp_angle=42))

    # ---- hip-cuff trim rings around leg sockets (wingsuitDark) ----
    bm = K.new_bm()
    for side in (-1, 1):
        rings = []
        for z in (0.395, 0.420, 0.445):
            rings.append(xy_section(z, 0.105, -0.072, 0.078, n=10, p=0.8))
        # shift ring pair to ±0.1 on X by translating the bmesh after loft
        before = set(bm.verts)
        add_loft(bm, rings, color=(0.88, 0.90, 0.94))
        newv = [v for v in bm.verts if v not in before]
        for v in newv:
            v.co = v.co + G(side * 0.10, 0.0, 0.0)
    parts.append(build_part("core_leg_cuffs", bm, "wingsuitDark", sharp_angle=46))
    return parts


# ===========================================================================
# 2. body_neck - ribbed collar under the helmet
# ===========================================================================
def build_body_neck():
    parts = []
    bm = K.new_bm()
    collar = [
        (-0.135, 0.074, 0.068, 0.000),
        (-0.080, 0.080, 0.072, -0.002),
        (-0.010, 0.084, 0.076, -0.004),
        ( 0.070, 0.090, 0.082, -0.005),
        ( 0.150, 0.098, 0.090, -0.006),
        ( 0.205, 0.105, 0.096, -0.004),
    ]
    rings = [xy_section(z, rx, -ry + cy, ry + cy, n=12, p=0.78) for (z, rx, ry, cy) in collar]
    add_loft(bm, rings, color=(0.92, 0.93, 0.97))

    def neck_color(p, n, c):
        k = 0.88 + 0.10 * smoothstep(-0.13, 0.20, p[2])
        k *= 0.94 + 0.08 * smoothstep(-0.06, 0.07, p[1])
        return grad_color(c, k)

    parts.append(build_part("neck_collar", bm, "wingsuitDark", sharp_angle=52, color_fn=neck_color,
                            modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                       {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.55}]))

    # gasket ribs (webbing)
    bm = K.new_bm()
    for z in (-0.06, 0.015, 0.090):
        rings = [xy_section(z - 0.009, 0.087, -0.080, 0.080, n=12, p=0.78),
                 xy_section(z + 0.009, 0.087, -0.080, 0.080, n=12, p=0.78)]
        add_loft(bm, rings, color=(0.86, 0.88, 0.92))
    parts.append(build_part("neck_gaskets", bm, "webbing", sharp_angle=40))

    # alloy collar clasp at throat (alloy)
    bm = K.new_bm()
    add_box(bm, (0.0, 0.082, 0.090), (0.036, 0.012, 0.030), color=(0.96, 0.97, 1.0),
            bevel=0.0025, bevel_color=(1.0, 1.0, 1.0))
    parts.append(build_part("neck_clasp", bm, "alloy", sharp_angle=40))
    return parts


# ===========================================================================
# 3. body_upper_arm - canonical +Y, length 0.5 (shoulder -> elbow)
# ===========================================================================
UPPER_ARM_PROFILE = [
    (0.000, 0.072, 0.078),
    (0.045, 0.075, 0.078),
    (0.120, 0.069, 0.071),
    (0.230, 0.061, 0.063),
    (0.350, 0.055, 0.056),
    (0.445, 0.051, 0.052),
    (0.500, 0.049, 0.050),
]


def build_body_upper_arm():
    parts = []

    # ---- tapered sleeve (wingsuitSuit) ----
    bm = K.new_bm()
    rings = [xz_section(y, rx, rz, n=12, p=0.80) for (y, rx, rz) in UPPER_ARM_PROFILE]
    add_loft(bm, rings, color=(0.96, 0.97, 0.99))

    def arm_color(p, n, c):
        k = 0.90 + 0.10 * smoothstep(-0.05, 0.06, p[1])
        k *= 1.0 - 0.08 * math.exp(-((p[1] - 0.34) / 0.05) ** 2)
        return grad_color(c, k)

    parts.append(build_part("upper_sleeve", bm, "wingsuitSuit", sharp_angle=58, color_fn=arm_color,
                            modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                       {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.55}]))

    # ---- shoulder cowl accent band (wingsuitAccent) ----
    bm = K.new_bm()
    rings = [xz_section(y, rx, rz, n=10, p=0.80) for (y, rx, rz) in
             [(0.008, 0.076, 0.082), (0.055, 0.078, 0.082), (0.112, 0.071, 0.074)]]
    add_loft(bm, rings, color=(0.96, 0.97, 1.0))
    parts.append(build_part("upper_shoulder_band", bm, "wingsuitAccent", sharp_angle=46))

    # ---- sculpted elbow armour cap (wingsuitAccent) + flex gusset (rubberGrip) ----
    bm = K.new_bm()
    rings = [xz_section(y, rx, rz, n=10, p=0.80) for (y, rx, rz) in
             [(0.415, 0.056, 0.057), (0.460, 0.060, 0.061), (0.500, 0.054, 0.055), (0.525, 0.036, 0.038)]]
    add_loft(bm, rings, color=(0.95, 0.96, 0.99))
    parts.append(build_part("upper_elbow_cap", bm, "wingsuitAccent", sharp_angle=44))

    bm = K.new_bm()
    rings = [xz_section(y, 0.052, 0.053, n=10, p=0.80) for y in (0.395, 0.425)]
    add_loft(bm, rings, color=(0.86, 0.88, 0.92))
    parts.append(build_part("upper_elbow_gusset", bm, "rubberGrip", sharp_angle=40))
    return parts


# ===========================================================================
# 4. body_forearm - canonical +Y, length 0.5 (elbow -> wrist)
# ===========================================================================
def build_body_forearm():
    parts = []
    bm = K.new_bm()
    profile = [(0.000, 0.050, 0.051), (0.100, 0.049, 0.050),
               (0.250, 0.046, 0.047), (0.400, 0.042, 0.043), (0.500, 0.040, 0.041)]
    rings = [xz_section(y, rx, rz, n=12, p=0.80) for (y, rx, rz) in profile]
    add_loft(bm, rings, color=(0.96, 0.97, 0.99))

    def fore_color(p, n, c):
        k = 0.90 + 0.09 * smoothstep(-0.05, 0.05, p[0]) + 0.04 * smoothstep(-0.05, 0.05, p[1])
        return grad_color(c, k)

    parts.append(build_part("fore_sleeve", bm, "wingsuitSuit", sharp_angle=58, color_fn=fore_color,
                            modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                       {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.52}]))

    # wrist cuff band (wingsuitDark)
    bm = K.new_bm()
    rings = [xz_section(y, rx, rz, n=10, p=0.80) for (y, rx, rz) in
             [(0.420, 0.044, 0.045), (0.470, 0.043, 0.044), (0.505, 0.041, 0.042)]]
    add_loft(bm, rings, color=(0.92, 0.93, 0.97))
    parts.append(build_part("fore_cuff", bm, "wingsuitDark", sharp_angle=46))

    # cuff webbing keeper ribbon (webbing)
    bm = K.new_bm()
    rings = [xz_section(y, 0.046, 0.047, n=10, p=0.80) for y in (0.365, 0.385)]
    add_loft(bm, rings, color=(0.86, 0.88, 0.92))
    parts.append(build_part("fore_keeper", bm, "webbing", sharp_angle=40))
    return parts


# ===========================================================================
# 5. body_thigh - leg-local +Z from -0.03 to 0.27, with sculpted knee cap
# ===========================================================================
def build_body_thigh():
    parts = []
    bm = K.new_bm()
    stations = [
        (-0.035, 0.094, -0.078, 0.078, 0.78),
        ( 0.030, 0.092, -0.076, 0.076, 0.78),
        ( 0.130, 0.084, -0.072, 0.072, 0.78),
        ( 0.220, 0.074, -0.068, 0.068, 0.78),
        ( 0.275, 0.070, -0.065, 0.065, 0.78),
    ]
    rings = [xy_section(z, hx, yb, yt, n=14, p=p) for (z, hx, yb, yt, p) in stations]
    add_loft(bm, rings, color=(0.96, 0.97, 0.99))

    def thigh_color(p, n, c):
        k = 0.90 + 0.10 * smoothstep(-0.07, 0.07, p[1])
        k *= 1.0 - 0.08 * math.exp(-((p[2] - 0.18) / 0.06) ** 2)
        return grad_color(c, k)

    parts.append(build_part("thigh_sleeve", bm, "wingsuitSuit", sharp_angle=56, color_fn=thigh_color,
                            modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                       {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.52}]))

    # knee flex gusset (wingsuitDark)
    bm = K.new_bm()
    rings = [xy_section(z, 0.070, -0.066, 0.066, n=12, p=0.78) for z in (0.235, 0.265)]
    add_loft(bm, rings, color=(0.88, 0.90, 0.94))
    parts.append(build_part("knee_gusset", bm, "wingsuitDark", sharp_angle=42))

    # sculpted knee armour cap (wingsuitAccent)
    bm = K.new_bm()
    cap = [
        (0.225, 0.071, -0.062, 0.068),
        (0.265, 0.077, -0.070, 0.082),
        (0.300, 0.072, -0.064, 0.078),
        (0.320, 0.052, -0.050, 0.058),
    ]
    rings = [xy_section(z, hx, yb, yt, n=10, p=0.72) for (z, hx, yb, yt) in cap]
    add_loft(bm, rings, color=(0.95, 0.96, 0.99))
    parts.append(build_part("knee_cap", bm, "wingsuitAccent", sharp_angle=44))
    return parts


# ===========================================================================
# 6. body_shin - shin-local +Z from -0.01 to 0.25, with ankle cuff
# ===========================================================================
def build_body_shin():
    parts = []
    bm = K.new_bm()
    stations = [
        (-0.015, 0.071, -0.068, 0.068, 0.78),
        ( 0.080, 0.067, -0.064, 0.064, 0.78),
        ( 0.180, 0.060, -0.058, 0.058, 0.78),
        ( 0.250, 0.055, -0.054, 0.054, 0.78),
    ]
    rings = [xy_section(z, hx, yb, yt, n=14, p=p) for (z, hx, yb, yt, p) in stations]
    add_loft(bm, rings, color=(0.94, 0.95, 0.98))

    def shin_color(p, n, c):
        k = 0.90 + 0.10 * smoothstep(-0.06, 0.06, p[1])
        k *= 0.96 + 0.05 * vnoise(p, 18.0)
        return grad_color(c, k)

    parts.append(build_part("shin_sleeve", bm, "wingsuitDark", sharp_angle=56, color_fn=shin_color,
                            modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                       {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.52}]))

    # ankle cuff ring (wingsuitAccent)
    bm = K.new_bm()
    rings = [xy_section(z, hx, -hy, hy, n=12, p=0.78) for (z, hx, hy) in
             [(0.190, 0.062, 0.060), (0.235, 0.060, 0.058), (0.262, 0.056, 0.055)]]
    add_loft(bm, rings, color=(0.96, 0.97, 1.0))
    parts.append(build_part("ankle_cuff", bm, "wingsuitAccent", sharp_angle=46))

    # shin webbing retention strap with alloy cam (webbing)
    bm = K.new_bm()
    rings = [xy_section(z, hx, -hy, hy, n=12, p=0.78) for (z, hx, hy) in
             [(0.135, 0.064, 0.061), (0.155, 0.064, 0.061)]]
    add_loft(bm, rings, color=(0.86, 0.88, 0.92))
    parts.append(build_part("shin_strap", bm, "webbing", sharp_angle=40))
    return parts


# ===========================================================================
# 7. wing_<character> - closed cambered airfoil + ribs + trim + fin + light
# ===========================================================================
def wing_point(p, u, v, lift=0.0):
    """Identical parametric surface to render/models.js wingPoint(), side +X."""
    chord = p["root"] + (p["tip"] - p["root"]) * (u ** 0.72)
    lead_z = -0.02 - u * p["sweep"]
    trail_z = lead_z + chord
    z = lead_z + (trail_z - lead_z) * v
    if v > 0.75 and p["jag"] > 0:
        teeth = math.sin(u * math.pi * 9) * 0.5 + 0.5
        z += p["jag"] * teeth * ((v - 0.75) / 0.25)
    x = 0.03 + u * p["span"]
    y = (math.sin(v * math.pi) * 0.078 * (1 - 0.4 * u)
         + math.sin(u * math.pi) * (0.028 + p["dihedral"])
         + (u ** 2) * p["droop"]
         + lift)
    return (x, y, z)


def airfoil_ring(p, u, n_chord=7):
    """Closed airfoil section in the chord plane: upper v=0..1 then lower 1..0."""
    vs = [i / (n_chord - 1) for i in range(n_chord)]
    upper = []
    lower = []
    for v in vs:
        x, y, z = wing_point(p, u, v)
        thick = 0.048 * (1 - 0.52 * u) * (math.sin(v * math.pi) ** 0.62) + 0.004 * (1 - 0.5 * u)
        upper.append((x, y + 0.56 * thick, z))
        lower.append((x, y - 0.44 * thick, z))
    return upper + list(reversed(lower[1:-1]))


def surface_point(p, u, v, lift=0.0):
    x, y, z = wing_point(p, u, v, lift)
    return (x, y, z)


def build_wing(name):
    ch = name[len("wing_"):]
    p = dict(WING_SHAPES[ch])
    parts = []

    # ---- closed cambered airfoil shell (wingsuitMembrane) ----
    bm = K.new_bm()
    n_u = 13
    rings = [airfoil_ring(p, i / (n_u - 1), n_chord=7) for i in range(n_u)]
    add_loft(bm, rings, color=(0.96, 0.97, 1.0), cap_start=True, cap_end=True)

    def membrane_color(q, n, c):
        x, y, z = q
        # spanwise airflow shading + faint panel-to-panel variation
        k = 0.91 + 0.09 * smoothstep(-0.06, 0.10, y)
        k *= 0.96 + 0.06 * smoothstep(0.0, 0.9, x)
        k *= 1.0 - 0.05 * math.exp(-((z + 0.08) / 0.09) ** 2)
        k *= 0.98 + 0.03 * vnoise(q, 9.0)
        return grad_color(c, k)

    parts.append(build_part("membrane_shell", bm, "wingsuitMembrane", sharp_angle=52,
                            color_fn=membrane_color))

    # ---- raised spanwise rib / panel seams (wingsuitSeam) ----
    bm = K.new_bm()
    n_ribs = p["ribs"]
    for ri in range(1, n_ribs):
        ur = ri / n_ribs
        du = 0.011
        vs = [0.05 + 0.88 * (j / 6) for j in range(7)]
        outer = [surface_point(p, max(0.0, ur - du), v, 0.0065) for v in vs]
        outer += [surface_point(p, min(1.0, ur + du), v, 0.0065) for v in reversed(vs)]
        inner = [surface_point(p, max(0.0, ur - du), v, -0.001) for v in vs]
        inner += [surface_point(p, min(1.0, ur + du), v, -0.001) for v in reversed(vs)]
        # lofted thin ribbon: outer strip + inner strip stitched along chord
        strip = []
        for j in range(len(vs)):
            a = outer[j]
            b = outer[len(vs) * 2 - 1 - j]
            c = inner[len(vs) * 2 - 1 - j]
            d = inner[j]
            strip.append([a, b, c, d])
        add_loft(bm, strip, color=(0.90, 0.92, 0.96))
    parts.append(build_part("wing_ribs", bm, "wingsuitSeam", sharp_angle=44))

    # ---- leading & trailing aero trim tubes (wingsuitTrim) ----
    bm = K.new_bm()
    centers_lead = [surface_point(p, i / 10, 0.0, 0.002) for i in range(11)]
    radii_lead = [0.019 * (1 - 0.45 * (i / 10)) for i in range(11)]
    edge_tube(bm, centers_lead, radii_lead, n=6)
    centers_trail = [surface_point(p, i / 10, 1.0, 0.001) for i in range(11)]
    radii_trail = [0.011 * (1 - 0.35 * (i / 10)) for i in range(11)]
    edge_tube(bm, centers_trail, radii_trail, n=5)
    parts.append(build_part("wing_edge_trim", bm, "wingsuitTrim", sharp_angle=46))

    # ---- livery tip panel on upper + lower surface (wingsuitAccent) ----
    bm = K.new_bm()
    us = [0.68, 0.78, 0.88, 0.985]
    vs = [0.06, 0.30, 0.60, 0.90]
    for side_sign, lift in ((1, 0.006), (-1, -0.006)):
        rings = []
        for u in us:
            upper = [surface_point(p, u, v, lift * 1.0 if side_sign > 0 else 0.0) for v in vs]
            lower = [surface_point(p, u, v, 0.0 if side_sign > 0 else lift) for v in vs]
            rings.append(upper + list(reversed(lower)))
        add_loft(bm, rings, color=(0.96, 0.97, 1.0))
    parts.append(build_part("wing_tip_livery", bm, "wingsuitAccent", sharp_angle=44))

    # ---- sculpted wingtip aero fin (wingsuitAccent) ----
    bm = K.new_bm()
    fin_h = 0.085 * (p["fin"] / 0.16)
    bx, by, bz = surface_point(p, 0.96, 0.12, 0.01)
    tx, ty, tz = surface_point(p, 1.00, 0.12, 0.01)
    fin = [
        [(bx - 0.012, by - 0.006, bz - 0.055), (bx + 0.012, by - 0.006, bz - 0.055),
         (bx + 0.010, by + 0.008, bz - 0.055), (bx - 0.010, by + 0.008, bz - 0.055)],
        [(tx - 0.010, by + fin_h * 0.55, tz - 0.095), (tx + 0.010, by + fin_h * 0.55, tz - 0.095),
         (tx + 0.008, by + fin_h * 0.55 + 0.010, tz - 0.095), (tx - 0.008, by + fin_h * 0.55 + 0.010, tz - 0.095)],
        [(tx - 0.006, by + fin_h, tz - 0.145), (tx + 0.006, by + fin_h, tz - 0.145),
         (tx + 0.004, by + fin_h + 0.006, tz - 0.145), (tx - 0.004, by + fin_h + 0.006, tz - 0.145)],
    ]
    add_loft(bm, fin, color=(0.95, 0.96, 0.99), cap_start=True, cap_end=True)
    parts.append(build_part("wing_tip_fin", bm, "wingsuitAccent", sharp_angle=42))

    # ---- leading-edge cell intake vents (wingsuitSeam) ----
    bm = K.new_bm()
    for u in (0.28, 0.52, 0.76):
        x0, y0, z0 = surface_point(p, u - 0.018, 0.13, 0.010)
        x1, y1, z1 = surface_point(p, u + 0.018, 0.13, 0.010)
        rings = []
        for t in (0.0, 0.5, 1.0):
            x = x0 + (x1 - x0) * t
            y = y0 + (y1 - y0) * t
            z = z0 + (z1 - z0) * t
            rings.append([(x, y, z - 0.018), (x, y, z + 0.018),
                          (x, y - 0.006, z + 0.018), (x, y - 0.006, z - 0.018)])
        add_loft(bm, rings, color=(0.80, 0.83, 0.88))
    parts.append(build_part("wing_vents", bm, "wingsuitSeam", sharp_angle=40))

    # ---- wingtip navigation light (wingsuitGlow) ----
    bm = K.new_bm()
    lx, ly, lz = surface_point(p, 0.985, 0.04, 0.020)
    rings = []
    for k, r in enumerate((0.023, 0.024, 0.018, 0.008)):
        z = lz - 0.024 + k * 0.016
        rings.append([(lx + r * math.cos(2 * math.pi * j / 6), ly + r * math.sin(2 * math.pi * j / 6), z)
                      for j in range(6)])
    add_loft(bm, rings, color=(0.98, 0.99, 1.0), cap_start=True, cap_end=True)
    parts.append(build_part("wing_tip_light", bm, "wingsuitGlow", sharp_angle=60))
    return parts


# ===========================================================================
# build / export
# ===========================================================================
BUILDERS = {
    "body_core": build_body_core,
    "body_neck": build_body_neck,
    "body_upper_arm": build_body_upper_arm,
    "body_forearm": build_body_forearm,
    "body_thigh": build_body_thigh,
    "body_shin": build_body_shin,
}
for _n in WING_CHARACTERS:
    BUILDERS["wing_" + _n] = (lambda _ch: (lambda: build_wing("wing_" + _ch)))(_n)


def build_model(name, out_dir, verbose=False):
    K.clear_scene()
    t0 = time.time()
    parts = BUILDERS[name]()
    if verbose:
        for pt in parts:
            print(f"[part] {name}.{pt.name}: {K.tri_count(pt)} tris, mat={pt.data.materials[0].name}, "
                  f"verts={len(pt.data.vertices)}")
    ob = K.join_parts(name, parts)
    tris = K.tri_count(ob)
    mn, mx = K.bounds_gltf(ob)
    lo, hi = WINGSUIT_TRI_BUDGET[name]
    status = "OK" if lo <= tris <= hi else "OUT-OF-BUDGET"
    path = os.path.join(out_dir, name + ".glb")
    K.export_glb(ob, path)
    size = os.path.getsize(path)
    print(f"[wingsuit] {name:16s} tris={tris:5d} (budget {lo}-{hi}) {status}  "
          f"bounds min=({mn[0]:.3f},{mn[1]:.3f},{mn[2]:.3f}) max=({mx[0]:.3f},{mx[1]:.3f},{mx[2]:.3f})  "
          f"glb={size/1024:.1f}KB  {time.time()-t0:.2f}s")
    return {"name": name, "tris": tris, "bounds": (mn, mx), "glb_bytes": size, "in_budget": lo <= tris <= hi}


def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    only = None
    verbose = False
    out_dir = SRC_DIR
    i = 0
    while i < len(args):
        if args[i] == "--only":
            only = args[i + 1].split(",")
            i += 2
        elif args[i] == "--verbose":
            verbose = True
            i += 1
        elif args[i] == "--out":
            out_dir = args[i + 1]
            i += 2
        else:
            i += 1
    names = [n for n in WINGSUIT_MODEL_ORDER if n in BUILDERS]
    if only:
        names = [n for n in only if n in BUILDERS]
        missing = [n for n in only if n not in BUILDERS]
        if missing:
            print("[wingsuit] unknown models:", missing)
    results = []
    for n in names:
        results.append(build_model(n, out_dir, verbose=verbose))
    bad = [r["name"] for r in results if not r["in_budget"]]
    print(f"[wingsuit] done: {len(results)} models, {sum(r['tris'] for r in results)} tris total, "
          f"{sum(r['glb_bytes'] for r in results)/1024:.1f}KB glb" + (f", OUT OF BUDGET: {bad}" if bad else ""))
    if bad:
        sys.exit(2)


if __name__ == "__main__":
    main()
