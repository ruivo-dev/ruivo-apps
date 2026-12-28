"""build_assets.py - headless Blender procedural hero-asset builder for Blood Summit Rush.

Run:
    /opt/homebrew/bin/blender -b --factory-startup \
        --python tools/blender/build_assets.py -- [--only name[,name]] [--out dir]

Each model is modelled with bmesh / curve / modifier operations, baked through
Triangulate + Weighted Normal modifiers, joined into a single mesh with one
primitive per material slot, and exported to GLB under
apps/blood-summit-rush/render/assets/models/src/.

Coordinates are authored in glTF/Three space (X right, Y up, -Z forward); use
bsr_kit.G() to place geometry into Blender space for the stock +Y-up exporter.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402

import bsr_kit as K  # noqa: E402
from bsr_kit import (G, T, R, S, mix, mul, clamp, smoothstep, vnoise, hash3)  # noqa: E402
from palette import MODEL_ORDER, TRI_BUDGET, MODEL_META  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "src")


# ===========================================================================
# shared helpers
# ===========================================================================

def hex_axis(radius, height, segments=6, mat=None, cap=True):
    """Closed (or bottom-capped) n-gon prism along +Z from z=0..height."""
    bm = K.new_bm()
    prof = [(0.0, 0.0), (radius, 0.0), (radius, height), (0.0, height)]
    K.bm_lathe(bm, prof, segments, mat=mat)
    K.recalc(bm)
    return bm


def add_hex_bolt(bm, radius, height, mat, color):
    """Appends a hexagonal bolt prism to an existing bmesh."""
    prof = [(0.0, 0.0), (radius, 0.0), (radius, height), (0.0, height)]
    faces = K.bm_lathe(bm, prof, 6, color=color, mat=mat, ang_offset=math.radians(15))
    return faces


def lerp_table(table, x):
    """Linear interpolation over a sorted list of (x, *vals) tuples."""
    if x <= table[0][0]:
        return table[0][1:]
    if x >= table[-1][0]:
        return table[-1][1:]
    for i in range(len(table) - 1):
        x0, x1 = table[i][0], table[i + 1][0]
        if x0 <= x <= x1:
            t = (x - x0) / (x1 - x0) if x1 > x0 else 0.0
            return tuple(table[i][k] + (table[i + 1][k] - table[i][k]) * t
                         for k in range(1, len(table[i])))
    return table[-1][1:]


def shard_tris(bm, base, direction, length, radius, sides=5, color=(1, 1, 1), seed=0.0,
               bulge=0.18, waist=0.62):
    """Faceted crystal shard / icicle: jittered ring pyramid with a shoulder."""
    d = Vector(direction).normalized()
    up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    u = d.cross(up).normalized()
    v = d.cross(u).normalized()
    b = Vector(base)
    rings = []
    for k, (t, rk) in enumerate(((0.0, 0.88), (waist, 1.0 + bulge * 0.2), (1.0, 0.0))):
        if rk == 0.0:
            rings.append([b + d * length])
            continue
        ring = []
        for i in range(sides):
            a = 2.0 * math.pi * i / sides + seed * 0.37
            jit = 0.86 + 0.28 * hash3(seed + i * 1.7, k * 2.3, t * 5.0)
            rr = radius * rk * jit
            ring.append(b + d * (length * (t if k else 0.0)) + (u * math.cos(a) + v * math.sin(a)) * rr)
        rings.append(ring)
    # loft: ring0 -> ring1 -> apex
    cl = bm.loops.layers.float_color.get(K.COL) or bm.loops.layers.float_color.new(K.COL)
    vr = [[bm.verts.new(G(p.x, p.y, p.z)) for p in ring] for ring in rings]
    faces = []
    for i in range(len(vr) - 1):
        a, c = vr[i], vr[i + 1]
        for j in range(sides):
            j2 = (j + 1) % sides
            pts = [a[j], a[j2], c[j2], c[j]] if len(c) > 1 else [a[j], a[j2], c[0]]
            try:
                f = bm.faces.new(pts)
            except ValueError:
                continue
            for l in f.loops:
                l[cl] = (color[0], color[1], color[2], 1.0)
            faces.append(f)
    # base cap
    try:
        f = bm.faces.new(list(reversed(vr[0])))
        for l in f.loops:
            l[cl] = (color[0], color[1], color[2], 1.0)
        faces.append(f)
    except ValueError:
        pass
    return faces


def arc_profile_loft(bm, profile, arc, segments, mat, color=(1, 1, 1), ang_offset=0.0,
                     cap_start=True, cap_end=True):
    """Sweep a closed (r, z) profile around Z between arc[0]..arc[1] degrees."""
    rings = []
    for k in range(segments + 1):
        a = math.radians(ang_offset + arc[0] + (arc[1] - arc[0]) * k / segments)
        ca, sa = math.cos(a), math.sin(a)
        rings.append([(r * ca, r * sa, z) for (r, z) in profile])
    return K.bm_loft(bm, rings, closed=True, cap_start=cap_start, cap_end=cap_end,
                     color=color, mat=mat)


# ===========================================================================
# 1. fan_blade
# ===========================================================================
# stations: (x, chord, thickness_ratio, twist_deg, sweep_y, camber)
BLADE_STATIONS = [
    (0.000, 0.140, 0.46, 44.0, 0.000, 0.000),
    (0.050, 0.180, 0.34, 43.0, 0.000, 0.018),
    (0.120, 0.205, 0.24, 39.0, 0.002, 0.028),
    (0.240, 0.205, 0.160, 32.0, 0.008, 0.040),
    (0.380, 0.188, 0.115, 26.0, 0.018, 0.046),
    (0.520, 0.168, 0.095, 21.0, 0.030, 0.048),
    (0.660, 0.146, 0.082, 17.0, 0.045, 0.046),
    (0.780, 0.126, 0.070, 14.0, 0.060, 0.040),
    (0.870, 0.106, 0.064, 12.0, 0.074, 0.032),
    (0.935, 0.082, 0.066, 11.0, 0.085, 0.022),
    (0.980, 0.054, 0.085, 10.0, 0.093, 0.011),
    (1.000, 0.024, 0.110, 10.0, 0.097, 0.004),
]
BLADE_TABLE = [(s[0], s[1], s[2], s[3], s[4], s[5]) for s in BLADE_STATIONS]


def blade_section(x, chord, tr, twist, sweep, camber, inflate=0.0, n_up=7):
    c = chord + 2.0 * inflate
    t = tr * chord + 2.0 * inflate
    tr2 = t / c
    loop = K.airfoil(c, tr2, camber / max(c, 1e-6), n_up=n_up)
    ct, st = math.cos(math.radians(twist)), math.sin(math.radians(twist))
    out = []
    for (a, b) in loop:
        out.append((x, sweep + a * ct - b * st, a * st + b * ct))
    return out


def blade_station_ring(x, inflate=0.0, n_up=7):
    chord, tr, twist, sweep, camber = lerp_table(BLADE_TABLE, x)
    return blade_section(x, chord, tr, twist, sweep, camber, inflate=inflate, n_up=n_up)


def blade_local_point(x, rel, side, inflate=0.0):
    """Point on the blade surface at span x, chord fraction rel (-0.5 LE..0.5 TE),
    thickness side (-1 pressure / +1 suction), offset outward by `inflate`."""
    chord, tr, twist, sweep, camber = lerp_table(BLADE_TABLE, x)
    c = chord + 2.0 * inflate
    t = tr * chord + 2.0 * inflate
    xf = clamp(rel + 0.5)
    yt = 5.0 * (t / c) * (0.2969 * math.sqrt(xf) - 0.1260 * xf - 0.3516 * xf ** 2
                          + 0.2843 * xf ** 3 - 0.1036 * xf ** 4)
    yc = 4.0 * camber * xf * (1.0 - xf)
    a = rel * c
    b = (yc + side * yt) * c
    ct, st = math.cos(math.radians(twist)), math.sin(math.radians(twist))
    return (x, sweep + a * ct - b * st, a * st + b * ct)


def blade_color(p, n, c):
    x, y, z = p
    chord, tr, twist, sweep, camber = lerp_table(BLADE_TABLE, clamp(x, 0.0, 1.0))
    u = clamp(x, 0.0, 1.0)
    # spanwise alloy gradient: dark forged root -> bright mid -> pale tip
    g = mix((0.56, 0.59, 0.65), (1.02, 1.0, 0.97), smoothstep(0.04, 0.5, u))
    g = mix(g, (1.06, 1.03, 0.98), smoothstep(0.62, 1.0, u) * 0.55)
    rel = (y - sweep) / max(chord, 1e-5)
    # polished leading edge, sooty trailing edge
    le = smoothstep(-0.2, -0.46, rel)
    te = smoothstep(0.2, 0.46, rel)
    g = mix(g, (1.14, 1.13, 1.1), le * 0.8)
    g = mix(g, (0.66, 0.64, 0.62), te * 0.75)
    # brushed grime mottling
    gr = 0.9 + 0.16 * vnoise((x * 7.0, y * 20.0, z * 20.0), 1.0)
    g = mul(g, gr)
    return mul(g, c)


def build_fan_blade():
    parts = []
    cl = K.COL

    # ---- main lofted, twisted, swept airfoil blade -------------------------
    bm = K.new_bm()
    rings = [blade_station_ring(s[0]) for s in BLADE_STATIONS]
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)
    parts.append(K.finish_part("blade_body", bm, "metal", smooth=True, sharp_angle=None,
                               weighted=True, color_fn=blade_color))

    # ---- root platform block + bolts ---------------------------------------
    bm = K.new_bm()
    K.bm_box(bm, (0.284, 0.004, 0.0), (0.096, 0.228, 0.088), color=(0.62, 0.64, 0.68),
             bevel=0.013, bevel_segments=1, bevel_color=(0.86, 0.87, 0.9))
    K.recalc(bm)
    parts.append(K.finish_part("blade_root", bm, "metal", smooth=True, sharp_angle=55,
                               color_fn=lambda p, n, c: mul(c, 0.92 + 0.12 * vnoise(p, 14.0))))

    bm = K.new_bm()
    for sy in (-1, 1):
        for sz in (-1, 1):
            mat = T(0.284, 0.004 + sy * 0.066, sz * 0.042) @ (R("X", 90) if sz > 0 else R("X", -90))
            add_hex_bolt(bm, 0.014, 0.014, mat, (0.78, 0.8, 0.84))
    K.recalc(bm)
    parts.append(K.finish_part("blade_bolts", bm, "dark", smooth=True, sharp_angle=40))

    # ---- warning bands near the tip ----------------------------------------
    bm = K.new_bm()
    for (x0, x1) in ((0.792, 0.842), (0.852, 0.902)):
        r0 = blade_station_ring(x0, inflate=0.0045)
        r1 = blade_station_ring(x1, inflate=0.0045)
        K.bm_loft(bm, [r0, r1], closed=True, cap_start=True, cap_end=True,
                  color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("blade_bands", bm, "warning", smooth=True, sharp_angle=55,
                               color_fn=lambda p, n, c: mul(c, 0.9 + 0.14 * vnoise(p, 22.0))))

    # ---- ice / snow accretion (tip frost cap + root shards) ----------------
    bm = K.new_bm()
    frost_rings = [blade_station_ring(0.912, inflate=0.003),
                   blade_station_ring(0.952, inflate=0.010),
                   blade_station_ring(0.988, inflate=0.011),
                   blade_station_ring(1.003, inflate=0.004)]
    K.bm_loft(bm, frost_rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)
    # root ice chunks hugging leading edge, trailing edge and suction face
    specs = [
        ((0.150, *blade_local_point(0.150, -0.46, 1, 0.0)[1:]), (-0.10, -1.0, 0.28), 0.090, 0.024),
        ((0.205, *blade_local_point(0.205, 0.44, -1, 0.0)[1:]), (0.05, 1.0, -0.42), 0.075, 0.021),
        ((0.400, *blade_local_point(0.400, -0.45, 1, 0.0)[1:]), (-0.08, -1.0, 0.22), 0.062, 0.017),
        ((0.330, *blade_local_point(0.330, -0.05, 1, 0.0)[1:]), (0.02, 0.25, 1.0), 0.050, 0.019),
    ]
    for i, (base, d, ln, rad) in enumerate(specs):
        shard_tris(bm, base, d, ln, rad, sides=5, color=(0.95, 0.99, 1.0), seed=i * 3.1 + 1.0,
                   bulge=0.3, waist=0.55)
    K.recalc(bm)

    def ice_color(p, n, c):
        # snow-white on the tip cap, cool blue in the crevices, crystal facets on shards
        facet = 0.82 + 0.26 * max(0.0, n[2] * 0.5 + n[0] * 0.35 + n[1] * 0.3)
        if p[0] > 0.90:
            base = mix((0.86, 0.95, 1.0), (1.04, 1.04, 1.05), clamp((p[0] - 0.90) / 0.1))
            return mul(mul(base, facet), c)
        return mul((0.78, 0.9, 1.0), facet * 0.95)

    parts.append(K.finish_part("blade_ice", bm, "ice", smooth=True, sharp_angle=42,
                               color_fn=ice_color))
    return parts


# ===========================================================================
# 2. fan_shroud
# ===========================================================================

def build_fan_shroud():
    parts = []
    SEG = 32

    # ---- outer duct ring (lathe of a closed duct cross-section) ------------
    bm = K.new_bm()
    profile = [
        (0.986, -0.090), (1.000, -0.074), (1.000, 0.074), (0.986, 0.090),
        (0.948, 0.090), (0.934, 0.060), (0.922, 0.000), (0.934, -0.060), (0.948, -0.090),
    ]
    profile.append(profile[0])
    ring_cols = [
        (0.86, 0.88, 0.92), (1.0, 1.0, 1.0), (1.0, 1.0, 1.0), (0.86, 0.88, 0.92),
        (0.66, 0.69, 0.74), (0.58, 0.61, 0.66), (0.52, 0.55, 0.6), (0.58, 0.61, 0.66), (0.66, 0.69, 0.74),
    ]
    ring_cols.append(ring_cols[0])
    K.bm_lathe(bm, profile, SEG, ring_colors=ring_cols)
    K.recalc(bm)

    def ring_color(p, n, c):
        r = math.hypot(p[0], p[1])
        ang = math.atan2(p[1], p[0])
        # circumferential brushed bands + grime near the inner duct
        band = 0.94 + 0.07 * math.sin(ang * 16.0 + p[2] * 30.0)
        grime = 0.9 + 0.14 * vnoise(p, 5.0)
        k = smoothstep(0.99, 0.93, r)  # 0 outer shell, 1 inner duct
        base = mul(c, band * grime * (1.0 - 0.1 * k))
        # warm hazard glint on the leading rim
        rim = smoothstep(-0.078, -0.09, p[2]) * smoothstep(0.975, 0.995, r)
        return mix(base, (1.05, 0.86, 0.68), rim * 0.25)

    parts.append(K.finish_part("shroud_ring", bm, "metal", smooth=True, sharp_angle=34,
                               weighted=True, color_fn=ring_color))

    # ---- hub collar (dark) ---------------------------------------------------
    bm = K.new_bm()
    collar = [(0.274, -0.085), (0.338, -0.085), (0.350, -0.070), (0.350, 0.076),
              (0.334, 0.092), (0.274, 0.092)]
    collar.append(collar[0])
    cols = [(0.8, 0.82, 0.86), (0.95, 0.96, 1.0), (1.0, 1.0, 1.0), (0.92, 0.94, 0.98),
            (0.8, 0.82, 0.86), (0.62, 0.64, 0.7), (0.8, 0.82, 0.86)]
    K.bm_lathe(bm, collar, 24, ring_colors=cols)
    K.recalc(bm)

    # bolts around shroud front face
    for k in range(6):
        a = math.radians(30.0 + 60.0 * k)
        px, py = 0.966 * math.cos(a), 0.966 * math.sin(a)
        mat = T(px, py, -0.090) @ R("X", 180)
        add_hex_bolt(bm, 0.0125, 0.010, mat, (0.82, 0.84, 0.88))
    parts.append(K.finish_part("shroud_dark", bm, "dark", smooth=True, sharp_angle=40,
                               color_fn=lambda p, n, c: mul(c, 0.9 + 0.16 * vnoise(p, 9.0))))

    # ---- 4 streamlined support struts ----------------------------------------
    bm = K.new_bm()
    stations = [(0.335, 0.060, 0.080), (0.63, 0.047, 0.072), (0.932, 0.036, 0.062)]
    for k in range(4):
        ang = math.radians(45.0 + 90.0 * k)
        ca, sa = math.cos(ang), math.sin(ang)
        rings = []
        for (rr, hw, hz) in stations:
            ring = []
            for (t, z) in ((0.0, -hz), (0.62 * hw, -hz * 0.86), (hw, -hz * 0.34), (hw, hz * 0.34),
                           (0.62 * hw, hz * 0.86), (0.0, hz), (-0.62 * hw, hz * 0.86),
                           (-hw, hz * 0.34), (-hw, -hz * 0.34), (-0.62 * hw, -hz * 0.86)):
                # radial = +X, tangential = +Y
                ring.append((rr * ca - t * sa, rr * sa + t * ca, z))
            rings.append(ring)
        K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def strut_color(p, n, c):
        r = math.hypot(p[0], p[1])
        g = mix((0.72, 0.75, 0.8), (1.03, 1.02, 1.0), smoothstep(0.34, 0.93, r))
        return mul(g, 0.92 + 0.12 * vnoise(p, 11.0))

    parts.append(K.finish_part("shroud_struts", bm, "metal", smooth=True, sharp_angle=50,
                               color_fn=strut_color))

    # ---- warning arc plates on the front face --------------------------------
    bm = K.new_bm()
    for k in range(4):
        a0 = 90.0 * k - 16.0
        arc_profile_loft(bm, [(0.955, -0.0955), (0.994, -0.0955), (0.994, -0.082), (0.955, -0.082)],
                         (a0, a0 + 32.0), 3, None, color=(1.0, 1.0, 1.0),
                         cap_start=True, cap_end=True)
    K.recalc(bm)

    def warn_color(p, n, c):
        ang = math.atan2(p[1], p[0])
        # diagonal hazard chevrons via vertex colour stripes
        stripe = 0.86 + 0.14 * smoothstep(0.2, 0.8, 0.5 + 0.5 * math.sin(ang * 26.0 + math.hypot(p[0], p[1]) * 90.0))
        return mul(c, stripe)

    parts.append(K.finish_part("shroud_warn", bm, "warning", smooth=True, sharp_angle=45,
                               color_fn=warn_color))

    # ---- cyan running-light ring inside the duct -----------------------------
    bm = K.new_bm()
    glow = [(0.914, -0.014), (0.926, -0.014), (0.926, 0.014), (0.914, 0.014)]
    glow.append(glow[0])
    K.bm_lathe(bm, glow, 16)
    K.recalc(bm)
    parts.append(K.finish_part("shroud_glow", bm, "cyan", smooth=True, sharp_angle=60))
    return parts


# ===========================================================================
# 3. fan_hub
# ===========================================================================

def build_fan_hub():
    parts = []
    SEG = 18

    # ---- spinner body (lathe, nose at -Z) ------------------------------------
    bm = K.new_bm()
    profile = [
        (0.000, -0.268),  # nose tip
        (0.060, -0.248),
        (0.125, -0.205),
        (0.185, -0.140),
        (0.232, -0.066),
        (0.256, 0.004),
        (0.262, 0.040),
        (0.250, 0.047),   # cooling groove
        (0.250, 0.059),
        (0.262, 0.066),
        (0.268, 0.080),
        (0.268, 0.108),
        (0.248, 0.128),
        (0.232, 0.128),
        (0.232, 0.030),
        (0.000, 0.030),
    ]
    cols = [(v, v, v) for v in (1.0, 1.0, 0.98, 0.96, 0.95, 0.96, 1.0, 0.9, 0.9, 1.0, 1.0, 1.0, 0.86, 0.8, 0.7, 0.7)]
    K.bm_lathe(bm, profile, SEG, ring_colors=cols)
    K.recalc(bm)

    def hub_color(p, n, c):
        r = math.hypot(p[0], p[1])
        ang = math.atan2(p[1], p[0])
        # sunburst radial brushed metal
        streak = 0.93 + 0.08 * math.sin(ang * 9.0 + r * 26.0)
        base = mul(c, streak * (0.92 + 0.12 * vnoise(p, 12.0)))
        # darken the cooling groove
        if 0.043 < p[2] < 0.064 and r < 0.257:
            base = mix(base, (0.3, 0.32, 0.37), 0.8)
        # warm lit nose highlight
        nose = smoothstep(-0.1, -0.25, p[2]) if False else smoothstep(-0.10, -0.24, p[2])
        return mix(base, (1.08, 1.05, 1.0), nose * 0.2)

    parts.append(K.finish_part("hub_body", bm, "metal", smooth=True, sharp_angle=42,
                               weighted=True, color_fn=hub_color))

    # ---- warning band wrapped around the front cone ---------------------------
    bm = K.new_bm()
    # cone segment (0.185,-0.140)->(0.232,-0.066); band z=-0.122..-0.090, proud 0.0055
    def cone_r(z):
        return 0.185 + (z + 0.140) * (0.047 / 0.074)
    z0, z1 = -0.122, -0.090
    r0, r1 = cone_r(z0), cone_r(z1)
    ox, oz = 0.0046, -0.0029   # outward cone normal offset
    band = [(r0, z0), (r0 + ox, z0 + oz), (r1 + ox, z1 + oz), (r1, z1)]
    band.append(band[0])
    K.bm_lathe(bm, band, SEG, ring_colors=[(0.82, 0.82, 0.82), (1.0, 1.0, 1.0), (1.0, 1.0, 1.0),
                                           (0.82, 0.82, 0.82), (0.82, 0.82, 0.82)])
    K.recalc(bm)
    parts.append(K.finish_part("hub_band", bm, "warning", smooth=True, sharp_angle=50,
                               color_fn=lambda p, n, c: mul(c, 0.88 + 0.18 * vnoise(p, 24.0))))

    # ---- dark bolt ring on the cone shoulder ---------------------------------
    bm = K.new_bm()
    # cone normal at r=0.2 between (0.185,-0.140) and (0.232,-0.066)
    tilt = math.degrees(math.atan2(0.074, 0.047)) + 90.0
    for k in range(6):
        th = 30.0 + 60.0 * k
        mat = R("Z", th) @ T(0.200, 0.0, -0.1165) @ R("Y", tilt - 90.0)
        add_hex_bolt(bm, 0.0145, 0.012, mat, (0.86, 0.88, 0.92))
    K.recalc(bm)
    parts.append(K.finish_part("hub_bolts", bm, "dark", smooth=True, sharp_angle=40))

    # ---- cyan nose beacon dome ------------------------------------------------
    bm = K.new_bm()
    dome = [(0.000, -0.288), (0.022, -0.284), (0.036, -0.274), (0.046, -0.258)]
    K.bm_lathe(bm, dome, 12)
    K.recalc(bm)
    parts.append(K.finish_part("hub_beacon", bm, "cyan", smooth=True, sharp_angle=60))

    # ---- cyan collar light ring behind the nose ---------------------------------
    bm = K.new_bm()
    def cone_r2(z):
        return 0.125 + (z + 0.205) * (0.060 / 0.065)
    cz0, cz1 = -0.196, -0.182
    cr0, cr1 = cone_r2(cz0) + 0.003, cone_r2(cz1) + 0.003
    ox2, oz2 = 0.0026, -0.0024
    ring = [(cr0, cz0), (cr0 + ox2, cz0 + oz2), (cr1 + ox2, cz1 + oz2), (cr1, cz1)]
    ring.append(ring[0])
    K.bm_lathe(bm, ring, 16)
    K.recalc(bm)
    parts.append(K.finish_part("hub_glow", bm, "cyan", smooth=True, sharp_angle=60))
    return parts


# ===========================================================================
# extra shared helpers for the vehicle / environment models
# ===========================================================================

def rrect2d(ha, hb, r, n=1, ca=0.0, cb=0.0):
    """Rounded-rectangle outline points (u, v) with half extents ha, hb."""
    r = min(r, ha * 0.96, hb * 0.96)
    pts = []
    for (sa, sb, a0) in ((1, 1, 0.0), (-1, 1, 90.0), (-1, -1, 180.0), (1, -1, 270.0)):
        oa, ob = sa * (ha - r), sb * (hb - r)
        for k in range(n + 1):
            a = math.radians(a0 + 90.0 * k / n)
            pts.append((ca + oa + r * math.cos(a), cb + ob + r * math.sin(a)))
    return pts


def add_pane(bm, ring, want_dir, c_center=(1.0, 1.0, 1.0), c_edge=(0.8, 0.8, 0.8)):
    """Single-sided emissive/glazing pane: fan around a centre vertex (glTF points).

    Winding is forced so the face normal points along `want_dir`.
    """
    cl = K._cl(bm)
    n = len(ring)
    ctr = Vector((sum(p[0] for p in ring) / n, sum(p[1] for p in ring) / n, sum(p[2] for p in ring) / n))
    vc = bm.verts.new(G(ctr.x, ctr.y, ctr.z))
    vr = [bm.verts.new(G(*p)) for p in ring]
    wd = Vector(want_dir)
    faces = []
    for i in range(n):
        j = (i + 1) % n
        pa = Vector(ring[i]) - ctr
        pb = Vector(ring[j]) - ctr
        tri = (vr[i], vr[j]) if pa.cross(pb).dot(wd) >= 0.0 else (vr[j], vr[i])
        try:
            f = bm.faces.new([vc, tri[0], tri[1]])
        except ValueError:
            continue
        for l in f.loops:
            col = c_center if l.vert == vc else c_edge
            l[cl] = (col[0], col[1], col[2], 1.0)
        faces.append(f)
    return faces


def pane_yz(x, zc, yc, hz, hy, r=0.08, n=1, want=1):
    """Rounded-rect pane lying in the YZ plane at `x`, normal +/-X."""
    return [(x, yc + v, zc + u) for (u, v) in rrect2d(hz, hy, r, n=n)]


def pane_xy(z, xc, yc, hx, hy, r=0.08, n=1):
    """Rounded-rect pane lying in the XY plane at `z` (normal +/-Z)."""
    return [(xc + u, yc + v, z) for (u, v) in rrect2d(hx, hy, r, n=n)]


def grime(p, n, c, f=6.0, amt=0.15):
    return mul(c, (1.0 - amt * 0.5) + amt * vnoise(p, f))


def tube_loft(bm, path, radii, sides=8, color=(1.0, 1.0, 1.0), cap=True):
    """Sweep a round cross-section along a polyline using parallel-transport frames."""
    pts = [Vector(p) for p in path]
    n = len(pts)
    tangents = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        tangents.append(t.normalized())
    ref = Vector((0, 0, 1))
    if abs(tangents[0].dot(ref)) > 0.9:
        ref = Vector((1, 0, 0))
    u = tangents[0].cross(ref).normalized()
    rings = []
    for i in range(n):
        t = tangents[i]
        u = (u - t * u.dot(t)).normalized()
        v = t.cross(u).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append([tuple(pts[i] + (u * math.cos(2.0 * math.pi * k / sides)
                                      + v * math.sin(2.0 * math.pi * k / sides)) * r)
                      for k in range(sides)])
    return K.bm_loft(bm, rings, closed=True, cap_start=cap, cap_end=cap, color=color)


def cone_spike(bm, base, tip, radius, sides=5, color=(1.0, 1.0, 1.0), phase=0.0, jitter=0.12, seed=0.0):
    """Closed faceted cone (ring at `base`, apex at `tip`) - icicles, spikes."""
    cl = K._cl(bm)
    b = Vector(base)
    t = Vector(tip)
    d = (t - b).normalized()
    u = d.cross(Vector((0, 0, 1)))
    if u.length < 1e-3:
        u = Vector((1, 0, 0))
    u.normalize()
    v = d.cross(u).normalized()
    ring = []
    for k in range(sides):
        a = phase + 2.0 * math.pi * k / sides
        rr = radius * (1.0 + jitter * (2.0 * hash3(seed, k * 1.7, 0.0) - 1.0))
        p = b + u * (rr * math.cos(a)) + v * (rr * math.sin(a))
        ring.append(bm.verts.new(G(p.x, p.y, p.z)))
    apex = bm.verts.new(G(t.x, t.y, t.z))
    for k in range(sides):
        k2 = (k + 1) % sides
        K._new_face(bm, [ring[k], ring[k2], apex], color, cl)
    _cap(bm, list(reversed(ring)), color, cl)


# ===========================================================================
# 4. airship
# ===========================================================================
AIR_ENV = [(-20.0, 0.0), (-19.7, 1.35), (-19.0, 2.45), (-17.8, 3.35), (-16.0, 4.05), (-13.5, 4.50),
           (-10.5, 4.75), (-7.0, 4.85), (-3.0, 4.85), (1.0, 4.78), (5.0, 4.62), (8.5, 4.35),
           (11.5, 3.98), (14.3, 3.45), (16.7, 2.78), (18.6, 1.95), (19.7, 1.10), (20.0, 0.0)]
AIR_GORES = 24
AIR_NAC = (5.55, -0.85, 3.4)   # outboard engine nacelle centre (x, y, z)


def air_r(z):
    return lerp_table(AIR_ENV, z)[0]


def build_airship():
    parts = []
    N = AIR_GORES

    # ---- pillowed multi-gore envelope (loft + pole fans) ---------------------
    bm = K.new_bm()
    cl = K._cl(bm)
    rings = []
    for (z, r) in AIR_ENV[1:-1]:
        ring = []
        for k in range(N):
            phi = 2.0 * math.pi * k / N
            rr = r * (1.016 if (k % 2 == 1) else 0.996)
            ring.append((rr * math.sin(phi), rr * math.cos(phi), z))
        rings.append(ring)
    vr, _ = K.bm_loft(bm, rings, closed=True, color=(1, 1, 1))
    pn = bm.verts.new(G(0, 0, AIR_ENV[0][0]))
    pt = bm.verts.new(G(0, 0, AIR_ENV[-1][0]))
    for k in range(N):
        k2 = (k + 1) % N
        K._new_face(bm, [pn, vr[0][k2], vr[0][k]], (0.9, 0.9, 0.9), cl)
        K._new_face(bm, [pt, vr[-1][k], vr[-1][k2]], (0.8, 0.8, 0.8), cl)
    K.recalc(bm)

    def env_color(p, n, c):
        x, y, z = p
        if y * y + x * x < 1e-6:
            k = 0
        else:
            phi = math.atan2(x, y)
            k = int(round(phi / (2.0 * math.pi / N))) % N
        if k % 2 == 0:
            base = (0.79, 0.79, 0.82)          # gore seam
        elif (k // 2) % 2 == 0:
            base = (1.0, 0.985, 0.95)          # warm cream gore
        else:
            base = (0.92, 0.95, 1.01)          # cool grey gore
        top = smoothstep(-4.5, 3.8, y)
        base = mul(base, mix((0.66, 0.67, 0.72), (1.03, 1.02, 1.0), top))
        tail = smoothstep(9.0, 20.0, z)
        nose = smoothstep(-12.0, -20.0, z)
        base = mul(base, 1.0 - 0.16 * tail - 0.05 * nose)
        base = mul(base, 0.92 + 0.12 * vnoise(p, 1.5))
        return base

    parts.append(K.finish_part("air_env", bm, "canvas", smooth=True, sharp_angle=None,
                               weighted=True, color_fn=env_color))

    # ---- dark hardware: nose/tail caps, reinforcing hoops, struts, skid ------
    bm = K.new_bm()
    nose = [(0.0, -20.46), (0.22, -20.36), (0.44, -20.14), (0.60, -19.84), (0.64, -19.55), (0.0, -19.55)]
    K.bm_lathe(bm, nose, 12, ring_colors=[(1.0, 1.0, 1.0), (0.9, 0.9, 0.92), (0.82, 0.84, 0.88),
                                          (0.72, 0.74, 0.8), (0.66, 0.68, 0.74), (0.6, 0.6, 0.66)])
    tail = [(0.0, 19.55), (0.64, 19.55), (0.44, 19.92), (0.20, 20.24), (0.0, 20.38)]
    K.bm_lathe(bm, tail, 12, ring_colors=[(0.6, 0.6, 0.66), (0.7, 0.72, 0.78), (0.82, 0.84, 0.88), (0.9, 0.9, 0.95),
                                          (1.0, 1.0, 1.0)])
    for (z0, z1) in ((-8.3, -7.65), (5.9, 6.55)):
        r0, r1 = air_r(z0), air_r(z1)
        prof = [(r0 * 0.985, z0), (r0 * 1.016 + 0.06, z0 + 0.10), (r1 * 1.016 + 0.06, z1 - 0.10),
                (r1 * 0.985, z1)]
        prof.append(prof[0])
        K.bm_lathe(bm, prof, N, ring_colors=[(0.84, 0.86, 0.9), (1.0, 1.0, 1.0), (1.0, 1.0, 1.0),
                                             (0.84, 0.86, 0.9), (0.84, 0.86, 0.9)])
    # gondola suspension pylons (3 pairs)
    for zc in (-4.75, -1.75, 0.55):
        ytop = -air_r(zc) - 0.12
        ybot = -4.44
        for sx in (-1, 1):
            K.bm_box(bm, (sx * 0.62, (ytop + ybot) * 0.5, zc), (0.17, ytop - ybot, 0.55),
                     color=(0.78, 0.8, 0.85))
    # gondola keel skid
    K.bm_box(bm, (0.0, -6.50, -1.1), (0.20, 0.16, 4.2), color=(0.8, 0.82, 0.86),
             bevel=0.035, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("air_dark", bm, "dark", smooth=True, sharp_angle=38,
                               weighted=True, color_fn=lambda p, n, c: grime(p, n, c, 4.0, 0.14)))

    # ---- dark nose chevron accent (warning ring around the bow) ---------------
    bm = K.new_bm()
    z0, z1 = -17.35, -16.45
    r0, r1 = air_r(z0), air_r(z1)
    prof = [(r0 * 0.985, z0), (r0 * 1.016 + 0.055, z0 + 0.09), (r1 * 1.016 + 0.055, z1 - 0.09),
            (r1 * 0.985, z1)]
    prof.append(prof[0])
    K.bm_lathe(bm, prof, N, ring_colors=[(0.82, 0.82, 0.82), (1.0, 1.0, 1.0), (1.0, 1.0, 1.0),
                                         (0.82, 0.82, 0.82), (0.82, 0.82, 0.82)])
    K.recalc(bm)

    def nose_band_color(p, n, c):
        phi = math.atan2(p[0], p[1])
        zig = 0.86 + 0.14 * smoothstep(0.3, 0.7, 0.5 + 0.5 * math.sin(phi * 12.0 + p[2] * 1.6))
        return mul(c, zig * (0.92 + 0.12 * vnoise(p, 4.0)))

    parts.append(K.finish_part("air_band", bm, "warning", smooth=True, sharp_angle=45,
                               color_fn=nose_band_color))

    # ---- tail fins (4x) + orange tip bands ------------------------------------
    fin_shape = [(0.0, 0.30), (0.10, 0.90), (0.32, 1.0), (0.66, 0.58), (1.0, 0.14)]

    def fin_ring(a, r, th, le, te, th_extra=0.0, le_extra=0.0, te_extra=0.0):
        er = Vector((math.sin(a), math.cos(a), 0.0))
        et = Vector((math.cos(a), -math.sin(a), 0.0))
        z0f, z1f = le - le_extra, te + te_extra
        ch = z1f - z0f
        t = th + th_extra
        ring = []
        for (u, tv) in fin_shape:
            ring.append(tuple(er * r + et * (t * tv) + Vector((0.0, 0.0, z0f + u * ch))))
        for (u, tv) in reversed(fin_shape):
            ring.append(tuple(er * r + et * (-t * tv) + Vector((0.0, 0.0, z0f + u * ch))))
        return ring

    bm = K.new_bm()
    for k in range(4):
        a = math.radians(90.0 * k)
        rings = [fin_ring(a, 3.25, 0.17, 10.6, 19.1),
                 fin_ring(a, 5.7, 0.125, 13.3, 20.1),
                 fin_ring(a, 8.3, 0.06, 16.9, 20.85)]
        K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True, color=(1.0, 1.0, 1.0))
    K.recalc(bm)

    def fin_color(p, n, c):
        r = math.hypot(p[0], p[1])
        g = mix((0.74, 0.77, 0.83), (1.03, 1.02, 1.0), smoothstep(3.4, 8.3, r))
        # bright leading edge
        return mul(g, 0.92 + 0.12 * vnoise(p, 3.0))

    parts.append(K.finish_part("air_fins", bm, "metal", smooth=True, sharp_angle=48,
                               color_fn=fin_color))

    bm = K.new_bm()
    for k in range(4):
        a = math.radians(90.0 * k)
        rings = [fin_ring(a, 7.52, 0.125, 13.3, 20.1, th_extra=0.04, le_extra=0.10, te_extra=0.05),
                 fin_ring(a, 8.26, 0.06, 16.9, 20.85, th_extra=0.04, le_extra=0.10, te_extra=0.05)]
        K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True, color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("air_fin_bands", bm, "warning", smooth=True, sharp_angle=50,
                               color_fn=lambda p, n, c: grime(p, n, c, 9.0, 0.14)))

    # ---- under-slung gondola (lofted hull) -------------------------------------
    GOND = [(-7.4, -4.62, -4.95, 0.30), (-6.9, -4.55, -5.35, 0.74), (-5.8, -4.52, -5.95, 1.10),
            (-4.2, -4.50, -6.30, 1.34), (-2.2, -4.50, -6.42, 1.42), (0.0, -4.52, -6.40, 1.42),
            (1.3, -4.60, -6.15, 1.20), (2.1, -4.72, -5.80, 0.74)]
    bm = K.new_bm()
    rings = []
    for (z, yt, yb, w) in GOND:
        rings.append(K.rounded_rect_y(w, (yt - yb) * 0.5, min(w, (yt - yb) * 0.5) * 0.52,
                                      n_corner=2, cy=(yt + yb) * 0.5, z=z))
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def gond_color(p, n, c):
        y = p[1]
        white = (1.0, 0.985, 0.94)
        orange = (0.97, 0.36, 0.09)
        navy = (0.12, 0.21, 0.37)
        red = (0.37, 0.14, 0.09)
        base = mix(white, orange, smoothstep(-4.92, -4.99, y))
        base = mix(base, navy, smoothstep(-5.03, -5.08, y))
        base = mix(base, red, smoothstep(-5.48, -5.62, y))
        return mul(base, 0.9 + 0.16 * vnoise(p, 5.0))

    parts.append(K.finish_part("air_gondola", bm, "enamel", smooth=True, sharp_angle=None,
                               weighted=True, color_fn=gond_color))

    # ---- gondola lit windows -----------------------------------------------------
    bm = K.new_bm()
    for sx in (-1, 1):
        for zc in (-3.75, -3.0, -2.25, -1.5, -0.75, 0.0):
            ring = pane_yz(sx * 1.432, zc, -5.42, 0.30, 0.30, r=0.10, n=1, want=sx)
            warm = 0.88 + 0.12 * hash3(zc * 3.1, sx * 1.7, 2.0)
            add_pane(bm, ring, (sx, 0, 0), c_center=(1.0 * warm, 0.94 * warm, 0.8 * warm),
                     c_edge=(0.66 * warm, 0.52 * warm, 0.34 * warm))
    parts.append(K.finish_part("air_windows", bm, "emissive", weighted=False))

    # ---- engine nacelles + pylons (metal) ----------------------------------------
    NAC = [(0.0, -1.95), (0.34, -1.78), (0.58, -1.38), (0.70, -0.80), (0.72, -0.10),
           (0.70, 0.55), (0.60, 1.10), (0.44, 1.62), (0.32, 1.80), (0.0, 1.64)]
    nx, ny, nz = AIR_NAC
    bm = K.new_bm()
    for sx in (-1, 1):
        mat = T(sx * nx, ny, nz)
        K.bm_lathe(bm, NAC, 10, mat=mat)
        # streamlined pylon from the envelope flank out to the nacelle
        sec_pts = [(1.0, 0.0), (0.55, 0.85), (0.0, 1.0), (-0.55, 0.85), (-1.0, 0.0),
                   (-0.55, -0.85), (0.0, -1.0), (0.55, -0.85)]
        r0 = []
        r1 = []
        for x, ch, th, yc in ((sx * 3.05, 1.02, 0.20, ny + 0.06), (sx * (nx - 0.02), 0.78, 0.13, ny + 0.03)):
            ring = [(x, yc + th * tv, nz + ch * cu) for (cu, tv) in sec_pts]
            (r0 if x * sx < 3.4 else r1).append(ring)
        K.bm_loft(bm, [r0[0], r1[0]], closed=True, cap_start=True, cap_end=True,
                  color=(0.86, 0.88, 0.92))
    K.recalc(bm)

    def nac_color(p, n, c):
        lz = p[2] - nz
        # dark intake lip, bright cowling, hot/darker exhaust
        k = 1.0
        if lz < -1.30:
            k = 0.42 + 0.58 * smoothstep(-1.80, -1.25, lz)
        elif lz > 1.35:
            k = 1.0 - 0.38 * smoothstep(1.35, 1.8, lz)
        dx, dy = abs(p[0]) - nx, p[1] - ny
        streak = 0.93 + 0.08 * math.sin(math.atan2(dy, dx) * 6.0 + lz * 3.0)
        return mul(mul(c, k * streak), 0.9 + 0.15 * vnoise(p, 5.0))

    parts.append(K.finish_part("air_nacelles", bm, "metal", smooth=True, sharp_angle=44,
                               weighted=True, color_fn=nac_color))

    # ---- propeller spinner hubs (dark) ---------------------------------------------
    bm = K.new_bm()
    prop_hub = [(0.0, 2.44), (0.12, 2.32), (0.19, 2.06), (0.19, 1.80), (0.0, 1.80)]
    for sx in (-1, 1):
        K.bm_lathe(bm, prop_hub, 8, mat=T(sx * nx, ny, nz), color=(0.8, 0.82, 0.86))
    K.recalc(bm)
    parts.append(K.finish_part("air_prop_hubs", bm, "dark", smooth=True, sharp_angle=40))

    # ---- propeller blades (warning orange, 3 per engine) -----------------------------
    bm = K.new_bm()
    blade_sec = [(0.5, 0.0), (0.22, 0.5), (-0.28, 0.5), (-0.5, 0.0), (-0.28, -0.5), (0.22, -0.5)]
    for sx in (-1, 1):
        cx, cy, cz = sx * nx, ny, nz
        for b in range(3):
            beta = math.radians(90.0 + 120.0 * b + (15.0 if sx > 0 else 0.0))
            er = Vector((math.cos(beta), math.sin(beta), 0.0))
            ec = Vector((-math.sin(beta), math.cos(beta), 0.0))
            rings = []
            for (rr, ch, th, pitch) in ((0.15, 0.22, 0.055, 40.0), (0.55, 0.30, 0.040, 25.0),
                                        (1.04, 0.15, 0.028, 15.0)):
                cp, sp = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
                ring = []
                for (cu, tv) in blade_sec:
                    a, bb = cu * ch, tv * th
                    ca = a * cp - bb * sp
                    cb = a * sp + bb * cp
                    p = Vector((cx, cy, cz + 2.03)) + er * rr + ec * ca + Vector((0, 0, cb))
                    ring.append((p.x, p.y, p.z))
                rings.append(ring)
            K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True, color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("air_props", bm, "warning", smooth=True, sharp_angle=55,
                               color_fn=lambda p, n, c: grime(p, n, c, 7.0, 0.12)))
    return parts


# ===========================================================================
# 5. gondola (cable-car cabin)
# ===========================================================================

def build_gondola():
    parts = []

    # ---- rounded cabin shell (superellipse loft, weighted normals) -----------
    CAB = [(-3.70, 0.70, 1.42, 0.30), (-3.56, 0.92, 1.64, 0.34), (-3.10, 1.00, 1.75, 0.36),
           (-2.20, 1.00, 1.75, 0.36), (-1.74, 1.00, 1.75, 0.36), (-1.60, 0.95, 1.70, 0.34),
           (-1.52, 0.80, 1.52, 0.30), (-1.49, 0.52, 1.20, 0.26)]
    bm = K.new_bm()
    rings = [[(x, y, z) for (x, y, z) in K.rounded_rect(hx, hz, r, n_corner=3, y=y)]
             for (y, hx, hz, r) in CAB]
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def cabin_color(p, n, c):
        y = p[1]
        graphite = (0.14, 0.17, 0.22)
        ivory = (0.985, 0.97, 0.935)
        roofc = (0.80, 0.84, 0.90)
        base = mix(graphite, ivory, smoothstep(-3.30, -3.05, y))
        base = mix(base, roofc, smoothstep(-1.66, -1.54, y))
        # gentle vertical shading + grime near the underside
        base = mul(base, 0.94 + 0.08 * smoothstep(-3.3, -1.7, y))
        base = mul(base, 0.93 + 0.12 * vnoise(p, 5.0))
        return base

    parts.append(K.finish_part("gon_cabin", bm, "enamel", smooth=True, sharp_angle=None,
                               weighted=True, color_fn=cabin_color))

    # ---- dark window frames --------------------------------------------------------
    bm = K.new_bm()
    for sx in (-1, 1):
        ring = pane_yz(sx * 1.004, 0.0, -2.43, 1.37, 0.40, r=0.07, n=1, want=sx)
        add_pane(bm, ring, (sx, 0, 0), c_center=(0.82, 0.84, 0.88), c_edge=(0.82, 0.84, 0.88))
    for sz in (-1, 1):
        ring = pane_xy(sz * 1.754, 0.0, -2.43, 0.62, 0.40, r=0.07, n=1)
        add_pane(bm, ring, (0, 0, sz), c_center=(0.82, 0.84, 0.88), c_edge=(0.82, 0.84, 0.88))
    parts.append(K.finish_part("gon_frames", bm, "dark", weighted=False))

    # ---- warm panoramic windows (emissive) --------------------------------------------
    bm = K.new_bm()
    for sx in (-1, 1):
        for zc in (-1.08, -0.54, 0.0, 0.54, 1.08):
            ring = pane_yz(sx * 1.021, zc, -2.43, 0.225, 0.30, r=0.075, n=1, want=sx)
            w = 0.86 + 0.14 * hash3(zc * 4.3, sx * 2.1, 1.0)
            add_pane(bm, ring, (sx, 0, 0), c_center=(1.0 * w, 0.95 * w, 0.82 * w),
                     c_edge=(0.60 * w, 0.47 * w, 0.30 * w))
    for sz in (-1, 1):
        for xc in (-0.29, 0.29):
            ring = pane_xy(sz * 1.772, xc, -2.43, 0.215, 0.30, r=0.075, n=1)
            w = 0.86 + 0.14 * hash3(xc * 5.0, sz * 3.0, 4.0)
            add_pane(bm, ring, (0, 0, sz), c_center=(1.0 * w, 0.95 * w, 0.82 * w),
                     c_edge=(0.60 * w, 0.47 * w, 0.30 * w))
    parts.append(K.finish_part("gon_windows", bm, "emissive", weighted=False))

    # ---- warning belt under the window band -------------------------------------------
    bm = K.new_bm()
    r0 = K.rounded_rect(1.004, 1.754, 0.36, n_corner=2, y=-2.95)
    r1 = K.rounded_rect(1.004, 1.754, 0.36, n_corner=2, y=-2.86)
    K.bm_loft(bm, [r0, r1], closed=True, color=(1.0, 1.0, 1.0), flip=True)
    parts.append(K.finish_part("gon_belt", bm, "warning", smooth=True, sharp_angle=60,
                               color_fn=lambda p, n, c: grime(p, n, c, 10.0, 0.12)))

    # ---- swept hanger arm (lofted tube along a curved spine) + roof flange --------------
    bm = K.new_bm()
    arm_path = [(0.0, -1.45, -0.46), (0.0, -1.25, -0.36), (0.0, -1.01, -0.25), (0.0, -0.77, -0.13),
                (0.0, -0.54, -0.04), (0.0, -0.34, 0.01), (0.0, -0.18, 0.02), (0.0, -0.04, 0.02)]
    arm_rad = [0.104, 0.094, 0.082, 0.078, 0.078, 0.082, 0.092, 0.104]
    tube_loft(bm, arm_path, arm_rad, sides=8, color=(0.93, 0.95, 0.98))
    K.bm_box(bm, (0.0, -1.405, -0.44), (0.34, 0.075, 0.72), color=(0.86, 0.88, 0.92),
             bevel=0.02, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("gon_arm", bm, "metal", smooth=True, sharp_angle=48,
                               color_fn=lambda p, n, c: grime(p, n, c, 8.0, 0.12)))

    # ---- metal grip assembly at the origin --------------------------------------------
    bm = K.new_bm()
    K.bm_box(bm, (0.0, 0.0, 0.0), (0.27, 0.075, 1.02), color=(0.86, 0.88, 0.92),
             bevel=0.022, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    for sz in (-1, 1):
        K.bm_box(bm, (0.0, -0.055, sz * 0.355), (0.21, 0.21, 0.155), color=(0.78, 0.8, 0.85),
                 bevel=0.032, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("gon_grip", bm, "metal", smooth=True, sharp_angle=42,
                               color_fn=lambda p, n, c: grime(p, n, c, 9.0, 0.14)))

    # ---- roof rack slab + undercarriage rails (dark) -----------------------------------
    bm = K.new_bm()
    K.bm_box(bm, (0.0, -1.455, 0.0), (1.22, 0.07, 2.16), color=(0.82, 0.84, 0.88),
             bevel=0.022, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    K.bm_box(bm, (0.0, -1.402, -0.42), (0.42, 0.07, 0.66), color=(0.85, 0.87, 0.9),
             bevel=0.018, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    for sx in (-1, 1):
        K.bm_box(bm, (sx * 0.52, -3.75, 0.0), (0.113, 0.105, 2.55), color=(0.8, 0.82, 0.86),
                 bevel=0.026, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    for sz in (-0.86, 0.86):
        K.bm_box(bm, (0.0, -3.70, sz), (1.12, 0.075, 0.12), color=(0.76, 0.78, 0.82))
    K.recalc(bm)
    parts.append(K.finish_part("gon_dark", bm, "dark", smooth=True, sharp_angle=42,
                               color_fn=lambda p, n, c: grime(p, n, c, 7.0, 0.14)))
    return parts


# ===========================================================================
# 6. city_car
# ===========================================================================
CAR_CAGE = [(-2.14, 0.50, 0.30, 0.74, 0.20), (-1.92, 0.76, 0.24, 0.86, 0.20),
            (-1.42, 0.90, 0.22, 0.95, 0.18), (-0.82, 0.93, 0.21, 1.01, 0.16),
            (-0.12, 0.94, 0.21, 1.04, 0.16), (0.95, 0.94, 0.21, 1.06, 0.16),
            (1.68, 0.91, 0.24, 1.01, 0.16), (2.12, 0.80, 0.32, 0.93, 0.18)]


def build_city_car():
    parts = []

    # ---- body: low-res cage -> Subdivision Surface -> Decimate -> weighted normals
    bm = K.new_bm()
    rings = [K.rounded_rect_y(hx, (yt - yb) * 0.5, r, n_corner=1, cy=(yt + yb) * 0.5, z=z)
             for (z, hx, yb, yt, r) in CAR_CAGE]
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def car_body_color(p, n, c):
        x, y, z = p
        body = (0.97, 0.33, 0.085)           # signal orange-red enamel
        graphite = (0.15, 0.17, 0.215)
        base = mix(body, graphite, smoothstep(0.47, 0.37, y))
        for wz, ax in ((-1.30, 0.60), (1.32, 0.60)):
            d2 = ((z - wz) / 0.60) ** 2 + ((y - 0.42) / 0.45) ** 2
            arch = smoothstep(1.12, 0.72, d2)
            base = mix(base, (0.13, 0.15, 0.19), arch * 0.94)
        # rocker / sill shadow + light top gradient
        base = mul(base, 0.93 + 0.09 * smoothstep(0.45, 1.04, y))
        base = mul(base, 0.95 + 0.08 * vnoise(p, 7.0))
        return base

    parts.append(K.finish_part("car_body", bm, "enamel", smooth=True, sharp_angle=None,
                               weighted=True, color_fn=car_body_color,
                               modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                          {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.46}]))

    # ---- glass canopy (lofted greenhouse) ----------------------------------------
    CAN = [(-0.80, 0.60, 0.97, 1.03, 0.10), (-0.32, 0.72, 0.98, 1.46, 0.16),
           (0.45, 0.74, 0.99, 1.52, 0.16), (1.10, 0.70, 0.99, 1.45, 0.16),
           (1.58, 0.58, 0.98, 1.04, 0.10)]
    bm = K.new_bm()
    rings = [K.rounded_rect_y(hx, (yt - yb) * 0.5, r, n_corner=1, cy=(yt + yb) * 0.5, z=z)
             for (z, hx, yb, yt, r) in CAN]
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def glass_color(p, n, c):
        # cool reflective gradient, brighter on upward-facing glass
        g = mix((0.72, 0.80, 0.92), (1.10, 1.08, 1.04), smoothstep(1.0, 1.5, p[1]))
        return mul(g, 0.9 + 0.16 * vnoise(p, 6.0))

    parts.append(K.finish_part("car_glass", bm, "glass", smooth=True, sharp_angle=52,
                               weighted=True, color_fn=glass_color))

    # ---- ivory roof panel + lidar pod ------------------------------------------------
    bm = K.new_bm()
    K.bm_box(bm, (0.0, 1.518, 0.47), (1.14, 0.062, 1.30), color=(0.97, 0.33, 0.085),
             mat=T(0.0, 1.518, 0.47) @ R("X", 2.4) @ T(0.0, -1.518, -0.47),
             bevel=0.028, bevel_segments=1, bevel_color=(1.0, 0.86, 0.76))
    K.recalc(bm)
    parts.append(K.finish_part("car_roof", bm, "enamel", smooth=True, sharp_angle=48,
                               color_fn=lambda p, n, c: mul(c, 0.92 + 0.1 * smoothstep(1.45, 0.85, p[2]))
                               if False else mul((0.97, 0.33, 0.085), 0.93 + 0.1 * vnoise(p, 8.0))))

    bm = K.new_bm()
    pod = [(0.0, 0.0), (0.115, 0.0), (0.105, 0.045), (0.065, 0.075), (0.0, 0.085)]
    K.bm_lathe(bm, pod, 8, mat=T(0.0, 1.552, 0.10), color=(0.86, 0.88, 0.92))
    K.recalc(bm)
    parts.append(K.finish_part("car_lidar", bm, "dark", smooth=True, sharp_angle=45))

    # ---- front + rear light bars ------------------------------------------------------
    bm = K.new_bm()
    ring = pane_xy(-2.145, 0.0, 0.655, 0.345, 0.032, r=0.03, n=1)
    add_pane(bm, ring, (0, 0, -1), c_center=(1.0, 1.0, 1.0), c_edge=(0.72, 0.86, 1.0))
    parts.append(K.finish_part("car_headlights", bm, "lamp", weighted=False))

    bm = K.new_bm()
    ring = pane_xy(2.125, 0.0, 0.86, 0.40, 0.034, r=0.03, n=1)
    add_pane(bm, ring, (0, 0, 1), c_center=(1.0, 0.95, 0.9), c_edge=(0.8, 0.5, 0.42))
    parts.append(K.finish_part("car_taillights", bm, "tail", weighted=False))

    # ---- dark trim: splitter, diffuser, mirrors ---------------------------------------
    bm = K.new_bm()
    K.bm_box(bm, (0.0, 0.275, -1.98), (1.22, 0.075, 0.26), color=(0.82, 0.84, 0.88),
             bevel=0.02, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    K.bm_box(bm, (0.0, 0.30, 2.02), (1.34, 0.10, 0.20), color=(0.82, 0.84, 0.88),
             bevel=0.02, bevel_segments=1, bevel_color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("car_trim", bm, "dark", smooth=True, sharp_angle=44))

    # ---- 4 wheels: tyre (rubber) + hub cap (metal) -------------------------------------
    bm_t = K.new_bm()
    bm_h = K.new_bm()
    tyre = [(0.25, -0.105), (0.355, -0.085), (0.355, 0.085), (0.25, 0.105)]
    tyre.append(tyre[0])
    hub = [(0.0, 0.0), (0.245, 0.0), (0.17, 0.054), (0.0, 0.06)]
    for (sx, wz, wx) in ((-1, -1.30, 0.826), (1, -1.30, 0.826), (-1, 1.32, 0.858), (1, 1.32, 0.858)):
        # lathe around +Z; rotate so axle points outwards (+X for right side, -X for left)
        mat = T(sx * wx, 0.362, wz) @ R("Y", 90 if sx > 0 else -90)
        K.bm_lathe(bm_t, tyre, 8, mat=mat, color=(1.0, 1.0, 1.0))
        K.bm_lathe(bm_h, hub, 8, mat=mat, color=(0.92, 0.94, 0.98))
    K.recalc(bm_t)
    K.recalc(bm_h)
    parts.append(K.finish_part("car_tyres", bm_t, "rubber", smooth=True, sharp_angle=55))
    parts.append(K.finish_part("car_hubs", bm_h, "metal", smooth=True, sharp_angle=50,
                               color_fn=lambda p, n, c: mul(c, 0.92 + 0.12 * vnoise(p, 15.0))))
    return parts


# ===========================================================================
# 7. river_boat
# ===========================================================================
BOAT = [(-7.0, 0.22, 0.20, 0.14, 0.34), (-6.35, 1.10, 1.00, 0.68, 0.58), (-5.3, 1.92, 1.78, 1.24, 0.80),
        (-3.5, 2.20, 2.05, 1.50, 0.85), (-1.0, 2.20, 2.05, 1.50, 0.85), (2.0, 2.20, 2.05, 1.52, 0.85),
        (4.6, 2.16, 2.02, 1.50, 0.84), (6.4, 2.02, 1.88, 1.40, 0.82), (7.0, 1.90, 1.76, 1.32, 0.80)]
BOAT_TABLE = [(b[0], b[1]) for b in BOAT]


def boat_ring(z, wt, w1, w0, d, deck=0.74):
    return [(-wt, deck, z), (-w1, 0.14, z), (-w0, -d + 0.28, z), (-w0 * 0.72, -d, z),
            (-w0 * 0.28, -d - 0.02, z), (w0 * 0.28, -d - 0.02, z), (w0 * 0.72, -d, z),
            (w0, -d + 0.28, z), (w1, 0.14, z), (wt, deck, z), (0.0, deck + 0.035, z)]


def build_river_boat():
    parts = []

    # ---- lofted barge hull -----------------------------------------------------------
    bm = K.new_bm()
    rings = [boat_ring(*b) for b in BOAT]
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def hull_color(p, n, c):
        x, y, z = p
        red = (0.42, 0.16, 0.11)
        navy_d = (0.08, 0.12, 0.21)
        navy = (0.11, 0.24, 0.42)
        base = mix(red, navy_d, smoothstep(-0.10, -0.02, y))
        base = mix(base, navy, smoothstep(0.05, 0.16, y))
        base = mix(base, (0.16, 0.31, 0.50), smoothstep(0.2, 0.74, y) * 0.7)
        # ice/salt wash near the waterline
        wash = smoothstep(-0.06, 0.0, y) * smoothstep(0.10, 0.02, y)
        base = mix(base, (0.62, 0.68, 0.76), wash * 0.35)
        return mul(base, 0.9 + 0.16 * vnoise(p, 3.0))

    parts.append(K.finish_part("boat_hull", bm, "enamel", smooth=True, sharp_angle=42,
                               weighted=True, color_fn=hull_color))

    # ---- timber deck (closed thin slab, plank vertex colours) ---------------------------
    bm = K.new_bm()
    deck_rings = []
    for z in (-6.88, -6.45, -5.7, -4.6, -3.2, -1.2, 1.0, 3.0, 4.8, 6.1, 6.86):
        w = max(0.06, lerp_table(BOAT_TABLE, z)[0] - 0.15)
        deck_rings.append([(-w, 0.735, z), (-w, 0.780, z), (w, 0.780, z), (w, 0.735, z)])
    K.bm_loft(bm, deck_rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def deck_color(p, n, c):
        plank = math.floor((p[0] + 3.0) / 0.44)
        seam = abs(((p[0] + 3.0) / 0.44) - plank - 0.5)
        tone = 0.80 + 0.22 * hash3(plank * 1.31, 0.7, 0.0)
        k = tone * (0.72 if seam > 0.44 else 1.0)
        return mul((0.96, 0.9, 0.84), k)

    parts.append(K.finish_part("boat_deck", bm, "wood", smooth=True, sharp_angle=50,
                               weighted=True, color_fn=deck_color))

    # ---- deckhouse + pilothouse + roofs (enamel) ---------------------------------------
    def house_color(p, n, c):
        y = p[1]
        white = (0.97, 0.955, 0.92)
        navy = (0.11, 0.22, 0.39)
        orange = (0.96, 0.36, 0.09)
        base = mix(navy, white, smoothstep(1.16, 1.24, y))
        base = mix(base, orange, smoothstep(1.12, 1.17, y) * smoothstep(1.31, 1.26, y))
        return mul(base, 0.92 + 0.14 * vnoise(p, 4.0))

    def roof_color(p, n, c):
        return mul((0.80, 0.83, 0.88), 0.9 + 0.16 * vnoise(p, 4.0))

    bm = K.new_bm()
    K.bm_box(bm, (0.0, 1.63, 1.15), (2.90, 1.80, 4.30), bevel=0.07, bevel_segments=1,
             bevel_color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("boat_house", bm, "enamel", smooth=True, sharp_angle=46,
                               weighted=True, color_fn=house_color))

    bm = K.new_bm()
    K.bm_box(bm, (0.0, 1.64, 2.15), (2.20, 0.86, 1.80), bevel=0.06, bevel_segments=1,
             bevel_color=(1.0, 1.0, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("boat_pilot", bm, "enamel", smooth=True, sharp_angle=46,
                               weighted=True, color_fn=house_color))

    bm = K.new_bm()
    K.bm_box(bm, (0.0, 2.60, 1.15), (3.24, 0.14, 4.66), bevel=0.04, bevel_segments=1,
             bevel_color=(1.08, 1.08, 1.08))
    K.bm_box(bm, (0.0, 3.46, 2.15), (2.56, 0.12, 2.16), bevel=0.035, bevel_segments=1,
             bevel_color=(1.08, 1.08, 1.08))
    K.recalc(bm)
    parts.append(K.finish_part("boat_roofs", bm, "enamel", smooth=True, sharp_angle=46,
                               weighted=True, color_fn=roof_color))

    # ---- bulwark handrail loop (curve-to-mesh, poly spline) ------------------------------
    rail_pts = [(-0.25, 0.86, -6.86), (-1.55, 0.86, -5.75), (-2.07, 0.86, -3.4), (-2.07, 0.86, 0.0),
                (-2.07, 0.86, 3.2), (-1.84, 0.86, 6.45), (-1.72, 0.86, 6.88), (1.72, 0.86, 6.88),
                (1.84, 0.86, 6.45), (2.07, 0.86, 3.2), (2.07, 0.86, 0.0), (2.07, 0.86, -3.4),
                (1.55, 0.86, -5.75), (0.25, 0.86, -6.86)]
    rail = K.curve_part("boat_rail", rail_pts, radius=0.062, mat_name="enamel",
                        color=(0.95, 0.94, 0.91), resolution=1, bevel_res=0, cyclic=True,
                        spline="POLY", color_fn=lambda p, n, c: grime(p, n, c, 5.0, 0.14))
    parts.append(rail)

    # ---- dark frames behind glazing --------------------------------------------------------
    bm = K.new_bm()
    for sx in (-1, 1):
        ring = pane_yz(sx * 1.457, 1.10, 1.95, 1.86, 0.42, r=0.07, n=1, want=sx)
        add_pane(bm, ring, (sx, 0, 0), c_center=(0.8, 0.82, 0.86), c_edge=(0.8, 0.82, 0.86))
        ring = pane_yz(sx * 1.107, 2.15, 2.98, 0.84, 0.34, r=0.06, n=1, want=sx)
        add_pane(bm, ring, (sx, 0, 0), c_center=(0.8, 0.82, 0.86), c_edge=(0.8, 0.82, 0.86))
    ring = pane_xy(-1.007, 0.0, 1.95, 1.32, 0.42, r=0.07, n=1)
    add_pane(bm, ring, (0, 0, -1), c_center=(0.8, 0.82, 0.86), c_edge=(0.8, 0.82, 0.86))
    ring = pane_xy(1.247, 0.0, 2.98, 0.98, 0.34, r=0.06, n=1)
    add_pane(bm, ring, (0, 0, -1), c_center=(0.8, 0.82, 0.86), c_edge=(0.8, 0.82, 0.86))
    parts.append(K.finish_part("boat_frames", bm, "dark", weighted=False))

    # ---- lit windows (emissive) ---------------------------------------------------------------
    bm = K.new_bm()
    for sx in (-1, 1):
        for zc in (-0.45, 0.25, 0.95, 1.65, 2.35):
            ring = pane_yz(sx * 1.472, zc, 1.95, 0.25, 0.29, r=0.075, n=1, want=sx)
            w = 0.86 + 0.14 * hash3(zc * 3.7, sx * 2.3, 1.0)
            add_pane(bm, ring, (sx, 0, 0), c_center=(1.0 * w, 0.95 * w, 0.82 * w),
                     c_edge=(0.60 * w, 0.47 * w, 0.30 * w))
        for zc in (1.75, 2.55):
            ring = pane_yz(sx * 1.122, zc, 2.98, 0.30, 0.23, r=0.07, n=1, want=sx)
            w = 0.86 + 0.14 * hash3(zc * 2.9, sx * 1.9, 2.0)
            add_pane(bm, ring, (sx, 0, 0), c_center=(1.0 * w, 0.95 * w, 0.82 * w),
                     c_edge=(0.60 * w, 0.47 * w, 0.30 * w))
    for xc in (-0.55, 0.55):
        ring = pane_xy(-1.022, xc, 1.95, 0.42, 0.29, r=0.075, n=1)
        w = 0.86 + 0.14 * hash3(xc * 4.1, 1.0, 3.0)
        add_pane(bm, ring, (0, 0, -1), c_center=(1.0 * w, 0.95 * w, 0.82 * w),
                 c_edge=(0.60 * w, 0.47 * w, 0.30 * w))
    for xc in (-0.45, 0.45):
        ring = pane_xy(1.262, xc, 2.98, 0.34, 0.23, r=0.07, n=1)
        w = 0.86 + 0.14 * hash3(xc * 4.6, 2.0, 4.0)
        add_pane(bm, ring, (0, 0, -1), c_center=(1.0 * w, 0.95 * w, 0.82 * w),
                 c_edge=(0.60 * w, 0.47 * w, 0.30 * w))
    parts.append(K.finish_part("boat_windows", bm, "emissive", weighted=False))

    # ---- funnel, mast, bollards, ramp (dark) ---------------------------------------------------
    bm = K.new_bm()
    fmat = T(0.0, 2.60, 1.85) @ R("X", -90)       # local +Z -> +Y
    funnel = [(0.0, 0.0), (0.36, 0.0), (0.34, 0.62), (0.30, 1.10), (0.33, 1.48), (0.30, 1.56), (0.0, 1.52)]
    K.bm_lathe(bm, funnel, 8, mat=fmat, color=(0.86, 0.88, 0.92))
    # mast on pilothouse roof
    mmat = T(0.0, 3.52, 1.50)
    mast = [(0.0, 0.0), (0.055, 0.0), (0.045, 0.85), (0.02, 1.25), (0.0, 1.25)]
    K.bm_lathe(bm, mast, 6, mat=mmat, color=(0.9, 0.92, 0.96))
    K.bm_box(bm, (0.0, 4.47, 1.50), (0.86, 0.05, 0.05), color=(0.9, 0.92, 0.96))
    # bollards fore & aft
    bol = [(0.0, 0.0), (0.09, 0.0), (0.09, 0.22), (0.13, 0.29), (0.0, 0.31)]
    for (bx, bz) in ((-0.95, -4.45), (1.35, 5.95)):
        K.bm_lathe(bm, bol, 6, mat=T(bx, 0.78, bz), color=(0.86, 0.88, 0.92))
    # bow loading ramp
    K.bm_box(bm, (0.0, 0.86, -5.90), (1.05, 0.07, 1.30), color=(0.72, 0.75, 0.8),
             mat=T(0.0, 0.0, 0.0) @ R("X", -11.0))
    K.recalc(bm)
    parts.append(K.finish_part("boat_dark", bm, "dark", smooth=True, sharp_angle=42,
                               weighted=True, color_fn=lambda p, n, c: grime(p, n, c, 5.0, 0.15)))

    # ---- funnel warning band (warning) ----------------------------------------------------------
    bm = K.new_bm()
    band = [(0.285, 1.05), (0.352, 1.07), (0.362, 1.38), (0.285, 1.40)]
    band.append(band[0])
    K.bm_lathe(bm, band, 8, mat=fmat, ring_colors=[(0.82, 0.82, 0.82), (1.0, 1.0, 1.0),
                                                    (1.0, 1.0, 1.0), (0.82, 0.82, 0.82), (0.82, 0.82, 0.82)])
    K.recalc(bm)
    parts.append(K.finish_part("boat_funnel_band", bm, "warning", smooth=True, sharp_angle=50,
                               color_fn=lambda p, n, c: grime(p, n, c, 9.0, 0.12)))

    # ---- cargo crates on the foredeck (wood) -------------------------------------------------------
    bm = K.new_bm()
    K.bm_box(bm, (-0.95, 1.14, -3.30), (1.00, 0.72, 1.10), color=(0.95, 0.9, 0.84),
             mat=T(-0.95, 1.14, -3.30) @ R("Y", 8.0) @ T(0.95, -1.14, 3.30), bevel=0.0)
    K.bm_box(bm, (0.88, 1.06, -3.05), (0.90, 0.56, 0.90), color=(0.78, 0.76, 0.72),
             mat=T(0.88, 1.06, -3.05) @ R("Y", -12.0) @ T(-0.88, -1.06, 3.05))
    K.bm_box(bm, (-0.92, 1.74, -3.26), (0.62, 0.46, 0.64), color=(1.0, 0.95, 0.88),
             mat=T(-0.92, 1.74, -3.26) @ R("Y", 22.0) @ T(0.92, -1.74, 3.26))
    K.recalc(bm)
    parts.append(K.finish_part("boat_crates", bm, "wood", smooth=True, sharp_angle=50,
                               weighted=True, color_fn=lambda p, n, c: mul(c, 0.88 + 0.18 * vnoise(p, 6.0))))
    return parts


# ===========================================================================
# 8. ice_crystal
# ===========================================================================

def ice_shard(bm, base, direction, height, radius, sides=6, rot_deg=0.0, seed=0.0,
              profile=((0.0, 0.80), (0.14, 1.0), (0.66, 0.96), (0.83, 0.72), (0.93, 0.42)),
              tip_off=0.3, jitter=0.15, color=(1.0, 1.0, 1.0)):
    cl = K._cl(bm)
    b = Vector(base)
    d = Vector(direction).normalized()
    u = d.cross(Vector((0, 0, 1)))
    if u.length < 1e-3:
        u = Vector((1, 0, 0))
    u.normalize()
    v = d.cross(u).normalized()
    rot = math.radians(rot_deg)
    rk = []
    for k in range(sides):
        rk.append(radius * (1.0 + jitter * (2.0 * hash3(seed, k * 1.37, 0.0) - 1.0)))
    rings = []
    for (t, rf) in profile:
        ring = []
        bend = (t * t) * tip_off * radius * 0.4
        for k in range(sides):
            a = rot + 2.0 * math.pi * k / sides
            r = rk[k] * rf
            p = b + d * (height * t) + u * (bend + r * math.cos(a)) + v * (r * math.sin(a))
            ring.append(bm.verts.new(G(p.x, p.y, p.z)))
        rings.append(ring)
    ang = seed * 2.1
    apex_p = b + d * height + u * (math.cos(ang) * tip_off * radius) + v * (math.sin(ang) * tip_off * radius)
    apex = bm.verts.new(G(apex_p.x, apex_p.y, apex_p.z))
    faces = []
    for i in range(len(rings) - 1):
        a, c = rings[i], rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            f = K._new_face(bm, [a[k], a[k2], c[k2], c[k]], color, cl)
            if f:
                faces.append(f)
    top = rings[-1]
    for k in range(sides):
        k2 = (k + 1) % sides
        f = K._new_face(bm, [top[k], top[k2], apex], color, cl)
        if f:
            faces.append(f)
    f = _cap(bm, list(reversed(rings[0])), color, cl)
    return faces


def _cap(bm, verts, color, cl):
    try:
        f = bm.faces.new(verts)
    except ValueError:
        return None
    for l in f.loops:
        l[cl] = (color[0], color[1], color[2], 1.0)
    return f


def build_ice_crystal():
    parts = []
    SHARDS = [
        # x, z, height, radius, tilt_deg, tilt_dir_deg, rot_deg, shade_seed
        (0.00, 0.02, 5.15, 0.62, 4.0, 20.0, 15.0, 0.10),
        (-0.50, 0.26, 3.45, 0.43, 15.0, 200.0, 40.0, 0.35),
        (0.55, 0.10, 3.85, 0.47, 19.0, 20.0, -25.0, 0.55),
        (0.20, -0.52, 2.65, 0.36, 25.0, 110.0, 70.0, 0.72),
        (-0.40, -0.46, 2.25, 0.32, 27.0, 220.0, 110.0, 0.88),
        (0.78, -0.40, 1.55, 0.27, 33.0, 125.0, 10.0, 0.21),
        (-0.84, -0.06, 1.28, 0.25, 37.0, 265.0, -40.0, 0.47),
        (0.36, 0.62, 1.75, 0.26, 29.0, 35.0, 150.0, 0.63),
        (-0.10, 0.66, 1.10, 0.22, 34.0, 180.0, 80.0, 0.81),
    ]
    bm = K.new_bm()
    for i, (x, z, h, rad, tilt, tdir, rot, seed) in enumerate(SHARDS):
        a = math.radians(tdir)
        t = math.radians(tilt)
        d = (math.sin(t) * math.cos(a), math.cos(t), math.sin(t) * math.sin(a))
        ice_shard(bm, (x, -0.14, z), d, h, rad, sides=6, rot_deg=rot, seed=seed, tip_off=0.34,
                  jitter=0.16)
    def ice_color(p, n, c):
        h = clamp(p[1] / 5.0, 0.0, 1.0)
        base = mix((0.18, 0.44, 0.92), (0.52, 0.82, 1.0), smoothstep(0.0, 0.42, h))
        base = mix(base, (0.92, 0.985, 1.0), smoothstep(0.52, 1.0, h))
        # crisp facet shading from the flat face normal
        l = (0.42, 0.74, 0.34)
        ndl = n[0] * l[0] + n[1] * l[1] + n[2] * l[2]
        facet = 0.60 + 0.55 * clamp(ndl * 0.5 + 0.5)
        base = mul(base, facet)
        # deep-blue shadow facets, snow dusting on upward-facing low facets
        snow = smoothstep(0.42, 0.85, n[1]) * smoothstep(1.3, 0.25, p[1])
        base = mix(base, (0.98, 0.99, 1.0), snow * 0.9)
        return mul(base, 0.92 + 0.14 * hash3(p[0] * 3.0, p[2] * 3.0, p[1] * 2.0))

    parts.append(K.finish_part("crystal_ice", bm, "ice", flat=True, weighted=False,
                               color_fn=ice_color))

    # ---- soft snow drift mound under the cluster (smooth shaded, same slot) ---------
    bm = K.new_bm()
    drift = [(0.0, -0.10), (1.36, -0.10), (1.36, 0.0), (1.04, 0.11), (0.56, 0.19), (0.0, 0.22)]
    K.bm_lathe(bm, drift, 14, mat=R("X", -90))
    K.recalc(bm)
    parts.append(K.finish_part("crystal_snow", bm, "ice", smooth=True, sharp_angle=70,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(mix((0.62, 0.8, 0.98), (0.97, 0.99, 1.0),
                                                                smoothstep(0.0, 0.2, p[1])),
                                                            0.82 + 0.25 * clamp(n[1] * 0.5 + 0.5))))

    # ---- glowing inner cores peeking between the shards (cyan, flat) ----------------
    bm = K.new_bm()
    ice_shard(bm, (0.26, -0.10, 0.14), (0.16, 1.0, -0.10), 1.55, 0.23, sides=5, rot_deg=20.0,
              seed=0.4, profile=((0.0, 0.85), (0.35, 1.0), (0.78, 0.62)), tip_off=0.2, jitter=0.12)
    ice_shard(bm, (-0.22, -0.08, -0.06), (-0.18, 1.0, 0.12), 1.15, 0.20, sides=5, rot_deg=55.0,
              seed=0.8, profile=((0.0, 0.85), (0.35, 1.0), (0.78, 0.62)), tip_off=0.2, jitter=0.12)
    K.recalc(bm)
    parts.append(K.finish_part("crystal_glow", bm, "cyan", flat=True, weighted=False,
                               color_fn=lambda p, n, c: mul((0.85, 0.96, 1.0),
                                                            0.75 + 0.35 * clamp(p[1] / 1.3))))
    return parts


# ===========================================================================
# 9. icicle_pillar
# ===========================================================================
PILLAR_LEVELS = [
    # y, radius, cx, cz, twist
    (-0.35, 1.34, 0.00, 0.00, 0.0),
    (0.45, 1.24, 0.05, -0.03, 6.0),
    (1.45, 1.06, -0.10, 0.06, 14.0),
    (2.55, 0.92, -0.16, 0.02, 22.0),
    (3.65, 0.88, -0.07, -0.07, 30.0),
    (4.55, 1.00, 0.04, -0.06, 38.0),
    (5.12, 1.18, 0.02, 0.00, 44.0),
    (5.42, 0.78, 0.00, 0.02, 50.0),
    (5.56, 0.94, 0.00, 0.00, 56.0),
]
PILLAR_TABLE = [(p[0], p[1], p[2], p[3]) for p in PILLAR_LEVELS]


def pillar_at(y):
    r, cx, cz = lerp_table(PILLAR_TABLE, y)
    return r, cx, cz


def build_icicle_pillar():
    parts = []
    SIDES = 10

    # ---- faceted frozen rock column -----------------------------------------------
    bm = K.new_bm()
    rings = []
    for li, (y, r, cx, cz, tw) in enumerate(PILLAR_LEVELS):
        ring = []
        for k in range(SIDES):
            a = math.radians(tw + 360.0 * k / SIDES)
            jr = 1.0 + 0.17 * (2.0 * hash3(li * 1.71, k * 2.13, 4.0) - 1.0)
            jy = 0.10 * (hash3(li * 0.91, k * 1.37, 9.0) - 0.5) if 0 < li < len(PILLAR_LEVELS) - 1 else 0.0
            ring.append((cx + r * jr * math.cos(a), y + jy, cz + r * jr * math.sin(a)))
        rings.append(ring)
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def rock_color(p, n, c):
        # cold slate rock with snow/frost on upward faces and icy glazing
        rock = mix((0.42, 0.47, 0.56), (0.78, 0.83, 0.92), smoothstep(0.0, 5.2, p[1]))
        strata = 0.92 + 0.1 * math.sin(p[1] * 4.3 + p[0] * 1.7)
        base = mul(rock, strata)
        l = (0.4, 0.72, 0.35)
        ndl = n[0] * l[0] + n[1] * l[1] + n[2] * l[2]
        base = mul(base, 0.74 + 0.4 * clamp(ndl * 0.5 + 0.5))
        snow = smoothstep(0.42, 0.82, n[1])
        base = mix(base, (0.95, 0.98, 1.02), snow * 0.9)
        frost = smoothstep(4.3, 5.5, p[1]) * 0.4
        base = mix(base, (0.88, 0.95, 1.02), frost)
        return mul(base, 0.92 + 0.14 * hash3(p[0] * 2.0, p[1] * 2.5, p[2] * 2.0))

    parts.append(K.finish_part("pillar_rock", bm, "stone", flat=True, weighted=False,
                               color_fn=rock_color))

    # ---- faceted snow cap + ice fringe (ice) ------------------------------------------
    bm = K.new_bm()
    cap_rings = []
    for (y, r, cx, cz, tw) in ((5.50, 0.97, 0.0, 0.0, 56.0), (5.80, 0.86, 0.05, 0.02, 60.0),
                               (6.05, 0.52, 0.10, 0.0, 66.0)):
        ring = []
        for k in range(SIDES):
            a = math.radians(tw + 360.0 * k / SIDES)
            jr = 1.0 + 0.10 * (2.0 * hash3(y * 3.1, k * 1.9, 7.0) - 1.0)
            ring.append((cx + r * jr * math.cos(a), y + 0.04 * (hash3(k, y, 2.0) - 0.5),
                         cz + r * jr * math.sin(a)))
        cap_rings.append(ring)
    vr, _ = K.bm_loft(bm, cap_rings, closed=True, cap_start=True, color=(0.9, 0.95, 1.0))
    cl = K._cl(bm)
    apex = bm.verts.new(G(0.16, 6.20, 0.02))
    last_ring = vr[-1]
    for k in range(SIDES):
        k2 = (k + 1) % SIDES
        K._new_face(bm, [last_ring[k], last_ring[k2], apex], (1.0, 1.0, 1.0), cl)
    K.recalc(bm)

    def snow_color(p, n, c):
        snow = mix((0.74, 0.86, 1.0), (1.0, 1.0, 1.02), smoothstep(5.45, 5.95, p[1]))
        l = (0.4, 0.72, 0.35)
        ndl = n[0] * l[0] + n[1] * l[1] + n[2] * l[2]
        return mul(snow, 0.68 + 0.42 * clamp(ndl * 0.5 + 0.5))

    parts.append(K.finish_part("pillar_snow", bm, "ice", flat=True, weighted=False,
                               color_fn=snow_color))

    # ---- hanging icicles under the overhang (flat shaded ice) ------------------------
    bm = K.new_bm()
    icicles = [(-1.02, 5.26, 0.20, 0.95), (0.96, 5.28, 0.14, 0.80), (-0.50, 5.32, -1.00, 1.20),
               (0.56, 5.30, -0.96, 0.78), (-1.08, 5.24, -0.34, 0.62), (1.08, 5.24, -0.20, 0.58),
               (0.05, 5.26, -1.12, 0.92), (0.68, 5.24, 0.80, 0.60), (-0.76, 5.24, 0.78, 0.68),
               (-0.10, 5.24, 1.08, 0.55)]
    for i, (x, y, z, ln) in enumerate(icicles):
        rad = 0.10 + 0.055 * hash3(i * 1.3, 0.4, 0.0)
        cone_spike(bm, (x, y, z), (x + 0.03 * (hash3(i, 2.0, 1.0) - 0.5), y - ln,
                                    z + 0.03 * (hash3(i, 3.0, 1.0) - 0.5)),
                   rad, sides=5, color=(0.9, 0.96, 1.0), phase=i * 0.6, seed=i * 0.77)
    K.recalc(bm)
    parts.append(K.finish_part("pillar_icicles", bm, "ice", flat=True, weighted=False,
                               color_fn=lambda p, n, c: mul(mix((0.58, 0.80, 0.99), (0.97, 0.995, 1.0),
                                                                smoothstep(5.3, 4.2, p[1])),
                                                            0.66 + 0.46 * clamp(n[0] * 0.4 + n[1] * 0.25 + n[2] * 0.4 + 0.5))))

    # ---- base ice shards + small snow drift (ice, flat) --------------------------------
    bm = K.new_bm()
    for i, (x, z, tdir, h, rad) in enumerate(((1.10, 0.50, 30.0, 0.95, 0.22), (-1.05, 0.66, 130.0, 0.80, 0.2),
                                              (0.72, -1.02, 300.0, 0.85, 0.2), (-0.92, -0.86, 225.0, 0.65, 0.17))):
        a = math.radians(tdir)
        d = (math.sin(math.radians(34.0)) * math.cos(a), math.cos(math.radians(34.0)),
             math.sin(math.radians(34.0)) * math.sin(a))
        ice_shard(bm, (x, -0.10, z), d, h, rad, sides=5, rot_deg=i * 35.0, seed=0.3 + i * 0.21,
                  profile=((0.0, 0.82), (0.2, 1.0), (0.72, 0.66)), tip_off=0.25, jitter=0.14)
    K.recalc(bm)
    parts.append(K.finish_part("pillar_shards", bm, "ice", flat=True, weighted=False,
                               color_fn=lambda p, n, c: mul(mix((0.5, 0.76, 0.98), (0.94, 0.99, 1.0),
                                                                clamp(p[1] / 0.9)),
                                                            0.7 + 0.4 * clamp(n[0] * 0.4 + n[1] * 0.5 + n[2] * 0.35 + 0.5))))

    # ---- warning band wrapped around the column ----------------------------------------
    bm = K.new_bm()
    band_rings = []
    for (y, dr) in ((3.48, 0.035), (3.55, 0.08), (3.86, 0.08), (3.93, 0.035)):
        r, cx, cz = pillar_at(y)
        ring = []
        for k in range(SIDES):
            a = 2.0 * math.pi * k / SIDES
            ring.append((cx + (r + dr) * math.cos(a), y, cz + (r + dr) * math.sin(a)))
        band_rings.append(ring)
    K.bm_loft(bm, band_rings, closed=True, cap_start=True, cap_end=True, color=(1.0, 1.0, 1.0))
    K.recalc(bm)

    def band_color(p, n, c):
        ang = math.atan2(p[2] - 0.0, p[0] + 0.05)
        stripe = 0.8 + 0.2 * smoothstep(0.25, 0.75, 0.5 + 0.5 * math.sin(ang * 7.0 + p[1] * 11.0))
        return mul(c, stripe * (0.92 + 0.12 * vnoise(p, 8.0)))

    parts.append(K.finish_part("pillar_band", bm, "warning", smooth=True, sharp_angle=40,
                               color_fn=band_color))

    # ---- glowing beacon crystal on the summit (warning orange, flat) ---------------------
    bm = K.new_bm()
    cl = K._cl(bm)
    def hring(y, r, ox, oz, seed):
        pts = []
        for k in range(6):
            a = 2.0 * math.pi * k / 6 + 0.35
            rr = r * (0.88 + 0.24 * hash3(seed, k * 1.9, 0.0))
            pts.append(bm.verts.new(G(ox + rr * math.cos(a), y, oz + rr * math.sin(a))))
        return pts
    r1 = hring(6.26, 0.34, 0.10, 0.02, 1.0)
    r2 = hring(6.64, 0.30, 0.11, 0.01, 2.0)
    bot = bm.verts.new(G(0.05, 5.94, 0.03))
    top = bm.verts.new(G(0.16, 7.06, -0.02))
    for k in range(6):
        k2 = (k + 1) % 6
        K._new_face(bm, [bot, r1[k2], r1[k]], (0.85, 0.85, 0.85), cl)
        K._new_face(bm, [r1[k], r1[k2], r2[k2], r2[k]], (1.0, 1.0, 1.0), cl)
        K._new_face(bm, [r2[k], r2[k2], top], (1.1, 1.1, 1.1), cl)
    K.recalc(bm)
    parts.append(K.finish_part("pillar_beacon", bm, "warning", flat=True, weighted=False,
                               color_fn=lambda p, n, c: mul(c, 0.86 + 0.28 * clamp((p[1] - 5.9) / 1.1))))
    return parts



# ===========================================================================
# registry + main
# ===========================================================================

BUILDERS = {
    "fan_blade": build_fan_blade,
    "fan_shroud": build_fan_shroud,
    "fan_hub": build_fan_hub,
    "airship": build_airship,
    "gondola": build_gondola,
    "city_car": build_city_car,
    "river_boat": build_river_boat,
    "ice_crystal": build_ice_crystal,
    "icicle_pillar": build_icicle_pillar,
}


def build_model(name, out_dir, verbose=False):
    K.clear_scene()
    t0 = time.time()
    parts = BUILDERS[name]()
    if verbose:
        for pt in parts:
            print(f'[part] {name}.{pt.name}: {K.tri_count(pt)} tris, mat={pt.data.materials[0].name}, verts={len(pt.data.vertices)}')
    ob = K.join_parts(name, parts)
    tris = K.tri_count(ob)
    mn, mx = K.bounds_gltf(ob)
    lo, hi = TRI_BUDGET[name]
    status = "OK" if lo <= tris <= hi else "OUT-OF-BUDGET"
    path = os.path.join(out_dir, name + ".glb")
    K.export_glb(ob, path)
    size = os.path.getsize(path)
    print(f"[build] {name:14s} tris={tris:5d} (budget {lo}-{hi}) {status}  "
          f"bounds min=({mn[0]:.3f},{mn[1]:.3f},{mn[2]:.3f}) max=({mx[0]:.3f},{mx[1]:.3f},{mx[2]:.3f})  "
          f"glb={size/1024:.1f}KB  {time.time()-t0:.2f}s")
    return {"name": name, "tris": tris, "bounds": (mn, mx), "glb_bytes": size,
            "in_budget": lo <= tris <= hi}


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
    names = [n for n in MODEL_ORDER if n in BUILDERS]
    if only:
        names = [n for n in only if n in BUILDERS]
        missing = [n for n in only if n not in BUILDERS]
        if missing:
            print("[build] unknown models:", missing)
    results = []
    for n in names:
        results.append(build_model(n, out_dir, verbose=verbose))
    bad = [r["name"] for r in results if not r["in_budget"]]
    print(f"[build] done: {len(results)} models, {sum(r['tris'] for r in results)} tris total, "
          f"{sum(r['glb_bytes'] for r in results)/1024:.1f}KB glb" + (f", OUT OF BUDGET: {bad}" if bad else ""))
    if bad:
        sys.exit(2)


if __name__ == "__main__":
    main()
