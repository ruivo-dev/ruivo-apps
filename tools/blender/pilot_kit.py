"""pilot_kit.py - headless Blender builder for the Blood Summit Rush PILOT
detail-kit (6 game-ready parts that replace the procedural wingsuit pilot's
primitive helmet, visor, backpack, harness, boots and gloves).

Run:
    /opt/homebrew/bin/blender -b --factory-startup \
        --python tools/blender/pilot_kit.py -- [--only name[,name]] [--verbose] [--out dir]

Coordinates are authored in glTF/Three space (+X right, +Y up, -Z forward,
belly -Y), mapped into Blender at vertex creation time by bsr_kit.G() so the
stock +Y-up glTF exporter lands assets in game coordinates.

Every part is built with real bmesh modelling operations (loft / arc sweep /
lathe / bevel / closed-loop sweep), baked through Blender modifiers
(Subdivision Surface -> Decimate on the organic shells, Triangulate +
Weighted Normal everywhere), smooth-shaded with crisp sharp-edge thresholds,
vertex-coloured from material/position/normal, joined per model into one mesh
with one primitive per material slot, and exported as GLB under
apps/blood-summit-rush/render/assets/models/pilot/src/.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import palette  # noqa: E402
from pilot_palette import PILOT_MATERIALS, PILOT_MODEL_ORDER, PILOT_TRI_BUDGET  # noqa: E402

# Make the pilot slots visible to bsr_kit.material() without editing palette.py.
palette.MATERIALS.update(PILOT_MATERIALS)

import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402

import bsr_kit as K  # noqa: E402
from bsr_kit import G, T, R, S, mix, mul, clamp, smoothstep, vnoise, hash3, frame  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "pilot", "src")

WHITE = (1.0, 1.0, 1.0)


# ===========================================================================
# shared helpers
# ===========================================================================

def sgnpow(v, p):
    return math.copysign(abs(v) ** p, v)


def orient_z(origin=(0.0, 0.0, 0.0), axis=(0.0, 0.0, 1.0), spin=0.0):
    """4x4 glTF-space matrix: local +Z maps to `axis`, origin at `origin`."""
    z = Vector(axis)
    if z.length < 1e-9:
        z = Vector((0.0, 0.0, 1.0))
    z.normalize()
    ref = Vector((0.0, 1.0, 0.0)) if abs(z.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    x = ref.cross(z).normalized()
    y = z.cross(x).normalized()
    if spin:
        a = math.radians(spin)
        c, s = math.cos(a), math.sin(a)
        x, y = x * c + y * s, y * c - x * s
    return frame(origin, x, y, z)


def frame_normal(origin, normal, up=(0.0, 1.0, 0.0)):
    """4x4 glTF-space matrix: local +Z = outward normal, +Y = up (projected)."""
    z = Vector(normal).normalized()
    y = Vector(up)
    y = y - z * y.dot(z)
    if y.length < 1e-6:
        y = Vector((1.0, 0.0, 0.0))
        y = y - z * y.dot(z)
    y.normalize()
    x = y.cross(z).normalized()
    return frame(origin, x, y, z)


def add_box(bm, center, size, color=WHITE, rot=None, bevel=0.0, bevel_segments=1, bevel_color=None):
    mat = T(center[0], center[1], center[2])
    if rot is not None:
        mat = mat @ rot
    return K.bm_box(bm, (0.0, 0.0, 0.0), size, color=color, mat=mat, bevel=bevel,
                    bevel_segments=bevel_segments, bevel_color=bevel_color)


def add_lathe(bm, origin, profile, segments, color=WHITE, ring_colors=None, axis=(0.0, 0.0, 1.0),
              spin=0.0, cap_start=False, cap_end=False, arc=None, ang_offset=0.0):
    mat = orient_z(origin, axis, spin)
    return K.bm_lathe(bm, profile, segments, color=color, ring_colors=ring_colors, mat=mat,
                      arc=arc, cap_start=cap_start, cap_end=cap_end, ang_offset=ang_offset)


def add_loft(bm, rings, color=WHITE, cap_start=True, cap_end=True, ring_colors=None,
             cap_color=None, flip=False):
    return K.bm_loft(bm, rings, closed=True, cap_start=cap_start, cap_end=cap_end, color=color,
                     ring_colors=ring_colors, cap_color=cap_color, flip=flip)


def super_ring(cx, cy, cz, rx, ry, n=12, p=0.72, plane="xy", phase=0.0):
    pts = []
    for k in range(n):
        a = phase + 2.0 * math.pi * k / n
        u = rx * sgnpow(math.cos(a), p)
        v = ry * sgnpow(math.sin(a), p)
        if plane == "xy":
            pts.append((cx + u, cy + v, cz))
        elif plane == "xz":
            pts.append((cx + u, cy, cz + v))
        else:  # yz
            pts.append((cx, cy + u, cz + v))
    return pts


def yz_section(z, hx, y_bot, y_top, n=10, p=0.72, grow=0.0, phase=0.0):
    cy = (y_bot + y_top) * 0.5
    ry = max(1e-4, (y_top - y_bot) * 0.5)
    return super_ring(0.0, cy, z, hx + grow, ry + grow, n=n, p=p, plane="xy", phase=phase)


def chamfer_rect(t, h, ch=None):
    """8-pt chamfered rounded-rectangle cross-section in (dr, dy)."""
    if ch is None:
        ch = min(t, h) * 0.55
    return [(t, -h + ch), (t, h - ch), (t - ch, h), (-t + ch, h),
            (-t, h - ch), (-t, -h + ch), (-t + ch, -h), (t - ch, -h)]


def hex_section(t, h):
    """6-pt hex cross-section in (dr, dy)."""
    return [(t, 0.0), (t * 0.55, h), (-t * 0.55, h), (-t, 0.0), (-t * 0.55, -h), (t * 0.55, -h)]


def eval_maybe(v, a):
    return v(a) if callable(v) else v


def arc_sweep(bm, a0, a1, stations, rx, rz, zc, y_center, rad_half, vert_half,
              radial_offset=0.0, color=WHITE, ring_colors=None, section="rect",
              color_fn_ring=None):
    """Sweep a closed rounded cross-section along a horizontal ellipse arc.

    Angle a=0 is front (-Z), a=+90deg is +X.  Cross-section sits in the
    (radial, vertical) plane around the base ellipse (rx, rz).
    """
    rings = []
    cols = []
    for i in range(stations + 1):
        t = i / stations
        a = a0 + (a1 - a0) * t
        sa, ca = math.sin(a), math.cos(a)
        yc = eval_maybe(y_center, a)
        rh = eval_maybe(rad_half, a)
        vh = eval_maybe(vert_half, a)
        prof = chamfer_rect(rh, vh) if section == "rect" else hex_section(rh, vh)
        roff = eval_maybe(radial_offset, a)
        ring = []
        for (dr, dy) in prof:
            rr = roff + dr
            ring.append(((rx + rr) * sa, yc + dy, zc - (rz + rr) * ca))
        rings.append(ring)
        cols.append(color_fn_ring(t, a) if color_fn_ring else (ring_colors[i] if ring_colors else color))
    return K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True,
                     color=color, ring_colors=cols)


def add_closed_loop(bm, mat, rx, rz, tube_r, color=WHITE, n_path=8, p=0.55):
    """Closed D-ring / loop: superellipse path in local XZ plane, diamond section."""
    rings = []
    for i in range(n_path):
        a = 2.0 * math.pi * i / n_path
        cx = rx * sgnpow(math.cos(a), p)
        cz = rz * sgnpow(math.sin(a), p)
        # outward in-plane normal of the superellipse (approx)
        nx = sgnpow(math.cos(a), 2.0 - p) / max(rx, 1e-4)
        nz = sgnpow(math.sin(a), 2.0 - p) / max(rz, 1e-4)
        nl = math.hypot(nx, nz) or 1.0
        nx, nz = nx / nl, nz / nl
        c = Vector((cx, 0.0, cz))
        n = Vector((nx, 0.0, nz))
        yv = Vector((0.0, 1.0, 0.0))
        sec = [c + n * tube_r, c + yv * tube_r, c - n * tube_r, c - yv * tube_r]
        rings.append([tuple(mat @ (p_ + Vector((0.0, 0.0, 0.0)))) for p_ in sec])
    rings.append(rings[0])
    out = K.bm_loft(bm, rings, closed=True, color=color)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=2e-5)
    return out


def fix_outward(bm):
    """Flip any closed connected island whose signed volume is negative."""
    bm.normal_update()
    bm.faces.index_update()
    visited = set()
    for f in bm.faces:
        if f.index in visited:
            continue
        stack = [f]
        visited.add(f.index)
        comp = []
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf.index not in visited:
                        visited.add(nf.index)
                        stack.append(nf)
        vol6 = 0.0
        for fc in comp:
            vs = [v.co for v in fc.verts]
            a = vs[0]
            for k in range(1, len(vs) - 1):
                b_, c_ = vs[k], vs[k + 1]
                vol6 += a.x * (b_.y * c_.z - b_.z * c_.y) - a.y * (b_.x * c_.z - b_.z * c_.x) + a.z * (b_.x * c_.y - b_.y * c_.x)
        if vol6 < 0.0:
            bmesh.ops.reverse_faces(bm, faces=comp)


def build_part(name, bm, mat_name, *, modifiers=None, smooth=True, sharp_angle=42.0,
               flat=False, color_fn=None):
    if bm is None:
        return None
    K.recalc(bm)
    fix_outward(bm)
    return K.finish_part(name, bm, mat_name, modifiers=modifiers, smooth=smooth,
                         sharp_angle=sharp_angle, flat=flat, weighted=True, color_fn=color_fn)


def clamp_col(c, lo=0.0, hi=1.0):
    return (max(lo, min(hi, c[0])), max(lo, min(hi, c[1])), max(lo, min(hi, c[2])))


def grad_color(c, k):
    return clamp_col((c[0] * k, c[1] * k, c[2] * k))


# ===========================================================================
# 1. helmet_detail
# ===========================================================================
HELMET_DOME = [
    # y, rx, rz, zc, front_squash
    (-0.085, 0.166, 0.184, 0.020, 0.94),
    (-0.055, 0.181, 0.198, 0.018, 0.95),
    (-0.015, 0.189, 0.205, 0.016, 0.95),
    (0.030, 0.190, 0.206, 0.016, 0.95),
    (0.075, 0.180, 0.198, 0.014, 0.96),
    (0.118, 0.160, 0.177, 0.010, 1.00),
    (0.158, 0.122, 0.138, 0.006, 1.00),
    (0.186, 0.072, 0.084, 0.002, 1.00),
    (0.198, 0.028, 0.032, 0.000, 1.00),
]


def dome_ring(y, rx, rz, zc, fs, n=16):
    pts = []
    for k in range(n):
        a = 2.0 * math.pi * k / n
        cz = -math.cos(a)
        x = rx * math.sin(a)
        z = zc + rz * cz * (fs if cz < 0.0 else 1.0)
        pts.append((x, y, z))
    return pts


def build_helmet_detail():
    parts = []

    # ---- sculpted dome: low-res quad cage -> SUBSURF -> DECIMATE -> weighted normals ----
    bm = K.new_bm()
    rings = [dome_ring(*row, n=16) for row in HELMET_DOME]
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True, color=(0.98, 0.98, 1.0))

    def dome_color(p, n, c):
        x, y, z = p
        k = 0.86 + 0.14 * smoothstep(-0.09, 0.10, y)
        k *= 0.93 + 0.09 * smoothstep(-0.4, 0.7, n[1])
        k *= 0.92 + 0.10 * smoothstep(-0.13, 0.05, y)
        return (c[0] * k, c[1] * k, c[2] * k)

    parts.append(build_part("helmet_dome", bm, "pilotShell", smooth=True, sharp_angle=58,
                            color_fn=dome_color,
                            modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                       {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.44}]))

    # ---- brow ridge: swept shell lip over the visor ----
    bm = K.new_bm()
    arc_sweep(
        bm, math.radians(-104), math.radians(104), 10, 0.168, 0.197, 0.012,
        y_center=lambda a: 0.103 - 0.014 * (abs(a) / 1.815) ** 1.5,
        rad_half=0.013, vert_half=lambda a: 0.020 - 0.005 * (abs(a) / 1.815),
        radial_offset=lambda a: 0.004 - 0.022 * (abs(a) / 1.815) ** 3,
        color=(0.97, 0.97, 1.0),
        color_fn_ring=lambda t, a: grad_color((0.97, 0.97, 1.0), 0.88 + 0.12 * (1 - abs(t * 2 - 1))),
    )
    parts.append(build_part("helmet_brow", bm, "pilotShell", sharp_angle=44,
                            color_fn=lambda p, n, c: grad_color(c, 0.94 + 0.06 * smoothstep(0.06, 0.12, p[1]))))

    # ---- brow accent trim line ----
    bm = K.new_bm()
    arc_sweep(
        bm, math.radians(-60), math.radians(60), 7, 0.176, 0.203, 0.012,
        y_center=lambda a: 0.1245 - 0.005 * (abs(a) / 1.05) ** 1.5,
        rad_half=0.0050, vert_half=0.0050,
        radial_offset=lambda a: 0.004 - 0.022 * (abs(a) / 1.05) ** 3,
        color=(0.95, 0.95, 0.95),
    )
    parts.append(build_part("helmet_brow_trim", bm, "pilotAccent", sharp_angle=40))

    # ---- chin guard: swept jaw wrap ----
    bm = K.new_bm()
    arc_sweep(
        bm, math.radians(-118), math.radians(118), 11, 0.166, 0.183, 0.014,
        y_center=lambda a: -0.104 - 0.034 * max(math.cos(a), 0.0) ** 1.2,
        rad_half=0.019, vert_half=lambda a: 0.036 + 0.008 * max(math.cos(a), 0.0),
        radial_offset=0.0, color=(0.94, 0.94, 0.98),
        color_fn_ring=lambda t, a: grad_color((0.95, 0.95, 0.98), 0.86 + 0.10 * max(math.cos(a), 0.0)),
    )

    def chin_color(p, n, c):
        x, y, z = p
        k = 0.86 + 0.10 * smoothstep(-0.19, -0.09, y)
        # side panel shading near jaw ends
        k *= 0.92 + 0.08 * smoothstep(0.20, 0.10, abs(x))
        return grad_color(c, k)

    parts.append(build_part("helmet_chin", bm, "pilotShell", sharp_angle=46, color_fn=chin_color))

    # ---- top aero spine (accent) ----
    bm = K.new_bm()
    spine = [
        (-0.085, 0.176, 0.052, 0.012),
        (-0.040, 0.190, 0.056, 0.015),
        (0.020, 0.190, 0.052, 0.015),
        (0.080, 0.174, 0.046, 0.014),
        (0.130, 0.150, 0.036, 0.012),
        (0.165, 0.124, 0.026, 0.009),
    ]
    srings = []
    for (z, yb, w, h) in spine:
        hw = w * 0.5
        srings.append([(-hw, yb, z), (-hw * 0.72, yb + h * 0.80, z), (-hw * 0.30, yb + h, z),
                       (hw * 0.30, yb + h, z), (hw * 0.72, yb + h * 0.80, z), (hw, yb, z)])
    add_loft(bm, srings, color=(0.97, 0.97, 0.97))
    parts.append(build_part("helmet_spine", bm, "pilotAccent", sharp_angle=38,
                            color_fn=lambda p, n, c: grad_color(c, 0.88 + 0.12 * smoothstep(-0.08, 0.12, p[2]))))

    # ---- rear stabiliser fin (accent) ----
    bm = K.new_bm()
    fin = [
        (0.150, 0.086, 0.072, 0.015),
        (0.200, 0.100, 0.066, 0.013),
        (0.245, 0.124, 0.048, 0.010),
        (0.280, 0.152, 0.026, 0.006),
        (0.298, 0.170, 0.008, 0.003),
    ]
    frings = []
    for (z, yc, half, t) in fin:
        frings.append([(t, yc, z), (0.0, yc + half, z), (-t, yc, z), (0.0, yc - half, z)])
    add_loft(bm, frings, color=(0.98, 0.98, 0.98), cap_color=(0.85, 0.85, 0.85))
    parts.append(build_part("helmet_fin", bm, "pilotAccent", sharp_angle=32,
                            color_fn=lambda p, n, c: grad_color(c, 0.80 + 0.18 * smoothstep(0.15, 0.27, p[2]))))

    # ---- ear pods (accent housing, dark inner disc, alloy bolt) ----
    bm_pod = K.new_bm()
    bm_disc = K.new_bm()
    bm_bolt = K.new_bm()
    pod_prof = [(0.0, 0.0), (0.050, 0.002), (0.052, 0.016), (0.040, 0.028), (0.0, 0.028)]
    disc_prof = [(0.0, 0.027), (0.029, 0.027), (0.029, 0.033), (0.0, 0.033)]
    bolt_prof = [(0.0, 0.032), (0.011, 0.032), (0.011, 0.039), (0.0, 0.039)]
    for side in (-1, 1):
        org = (side * 0.166, -0.012, 0.016)
        add_lathe(bm_pod, org, pod_prof, 10, color=(0.92, 0.92, 0.95), axis=(side, 0, 0))
        add_lathe(bm_disc, org, disc_prof, 10, color=(0.80, 0.82, 0.86), axis=(side, 0, 0))
        add_lathe(bm_bolt, org, bolt_prof, 6, color=(0.95, 0.96, 1.0), axis=(side, 0, 0))
    parts.append(build_part("helmet_earpods", bm_pod, "pilotAccent", sharp_angle=42))
    parts.append(build_part("helmet_eardiscs", bm_disc, "dark", sharp_angle=42))
    parts.append(build_part("helmet_earbolts", bm_bolt, "alloy", sharp_angle=36, flat=True))

    # ---- breather port + grille ----
    bm_b = K.new_bm()
    bm_g = K.new_bm()
    breather_prof = [(0.0, 0.0), (0.029, 0.0), (0.032, 0.010), (0.028, 0.024), (0.021, 0.031), (0.0, 0.031)]
    grille_prof = [(0.0, 0.030), (0.019, 0.030), (0.019, 0.035), (0.0, 0.035)]
    add_lathe(bm_b, (0.0, -0.136, -0.184), breather_prof, 12, color=(0.94, 0.95, 1.0), axis=(0, 0, -1))
    add_lathe(bm_g, (0.0, -0.136, -0.184), grille_prof, 10, color=(0.78, 0.80, 0.86), axis=(0, 0, -1))
    parts.append(build_part("helmet_breather", bm_b, "metal", sharp_angle=44))
    parts.append(build_part("helmet_breather_grille", bm_g, "dark", sharp_angle=40))

    # ---- brow lamp housing + emissive strip ----
    bm_h = K.new_bm()
    add_box(bm_h, (0.0, 0.104, -0.190), (0.086, 0.024, 0.024), color=(0.82, 0.84, 0.88),
            bevel=0.004, bevel_color=(0.95, 0.95, 1.0))
    parts.append(build_part("helmet_lamp_housing", bm_h, "dark", sharp_angle=44))
    bm_l = K.new_bm()
    add_box(bm_l, (0.0, 0.104, -0.2035), (0.062, 0.011, 0.007), color=(1.0, 1.0, 1.0))
    parts.append(build_part("helmet_lamp", bm_l, "lamp", sharp_angle=40, flat=True))

    # ---- chin intake vents (dark slats) + rear crown vents ----
    bm = K.new_bm()
    for side in (-1, 1):
        for aa in (26.0, -26.0):
            a = math.radians(aa)
            sa, ca = math.sin(a), math.cos(a)
            # chin guard outer surface at this angle, y=-0.118
            rx, rz, zc = 0.166 + 0.019, 0.183 + 0.019, 0.014
            n = Vector((sa, 0.0, -ca))
            pt = Vector((rx * sa, -0.118, zc - rz * ca)) - n * 0.002
            mat = frame_normal(pt, n)
            add_box(bm, (0.0, 0.0, 0.0), (0.040, 0.012, 0.010), color=(0.78, 0.80, 0.86), rot=mat)
    # rear crown vent slats on the dome shoulders
    vent_rows = [(0.052, 0.184, 0.202), (0.070, 0.181, 0.197), (0.088, 0.176, 0.191)]
    for side in (-1, 1):
        for (yv, rxv, rzv) in vent_rows:
            phi = math.radians(35.0)
            sp, cp = math.sin(phi), math.cos(phi)
            n = Vector((side * sp, 0.0, cp))
            pt = Vector((rxv * side * sp, yv, 0.014 + rzv * cp)) - n * 0.0025
            mat = frame_normal(pt, n)
            add_box(bm, (0.0, 0.0, 0.0), (0.046, 0.008, 0.010), color=(0.76, 0.78, 0.84), rot=mat)
    parts.append(build_part("helmet_vents", bm, "dark", sharp_angle=36))

    # ---- neck collar gasket (rear arc) ----
    bm = K.new_bm()
    arc_sweep(
        bm, math.radians(102), math.radians(258), 7, 0.156, 0.170, 0.020,
        y_center=-0.086, rad_half=0.013, vert_half=0.016, radial_offset=0.0,
        color=(0.74, 0.76, 0.82),
    )
    parts.append(build_part("helmet_collar", bm, "dark", sharp_angle=40))

    # ---- cam buckles (cheek webbing + alloy cam + accent lever) + rear anchors ----
    bm_w = K.new_bm()
    bm_a = K.new_bm()
    bm_lv = K.new_bm()
    for side in (-1, 1):
        # cheek cam buckle on lower side of dome
        n = Vector((side * 0.90, -0.10, -0.42)).normalized()
        base = Vector((side * 0.150, -0.080, -0.052))
        mat = frame_normal(base, n)
        add_box(bm_w, (0.0, 0.0, 0.0), (0.030, 0.058, 0.012), color=(0.92, 0.92, 0.95), rot=mat @ T(0, 0, -0.004))
        add_box(bm_a, (0.0, 0.0, 0.0), (0.040, 0.036, 0.018), color=(0.97, 0.98, 1.0),
                rot=mat @ T(0, 0, 0.006), bevel=0.003, bevel_color=(1.0, 1.0, 1.0))
        add_box(bm_lv, (0.0, 0.0, 0.0), (0.018, 0.011, 0.008), color=(0.96, 0.96, 0.96),
                rot=mat @ T(0, 0.010, 0.016))
        # rear strap anchor tab near lower rear rim
        n2 = Vector((side * 0.52, -0.30, 0.80)).normalized()
        base2 = Vector((side * 0.108, -0.082, 0.162))
        mat2 = frame_normal(base2, n2)
        add_box(bm_w, (0.0, 0.0, 0.0), (0.026, 0.046, 0.010), color=(0.88, 0.88, 0.92), rot=mat2 @ T(0, 0, -0.002))
        add_box(bm_a, (0.0, 0.0, 0.0), (0.032, 0.024, 0.014), color=(0.95, 0.96, 1.0),
                rot=mat2 @ T(0, 0, 0.006))
    parts.append(build_part("helmet_webbing", bm_w, "webbing", sharp_angle=40))
    parts.append(build_part("helmet_buckles", bm_a, "alloy", sharp_angle=40))
    parts.append(build_part("helmet_buckle_levers", bm_lv, "pilotAccent", sharp_angle=40))
    return parts


# ===========================================================================
# 2. visor_detail
# ===========================================================================
VISOR_RX = 0.180
VISOR_RZ = 0.212
VISOR_ZC = 0.012
VISOR_AMAX = math.radians(52.0)


def visor_edges(a):
    t = min(abs(a) / VISOR_AMAX, 1.3)
    y_top = 0.090 - 0.012 * (t ** 1.6)
    y_bot = -0.072 + 0.028 * math.exp(-(a / 0.20) ** 2) + 0.006 * (t ** 2)
    return y_bot, y_top


def visor_pt(a, dr, y, rx=VISOR_RX, rz=VISOR_RZ, zc=VISOR_ZC):
    return ((rx + dr) * math.sin(a), y, zc - (rz + dr) * math.cos(a))


def build_visor_detail():
    parts = []
    stations = 12
    ridge_y = 0.040
    rings = []
    for i in range(stations + 1):
        a = -VISOR_AMAX + 2.0 * VISOR_AMAX * i / stations
        yb, yt = visor_edges(a)
        ym1 = yt + (ridge_y - yt) * 0.5
        ym2 = ridge_y + (yb - ridge_y) * 0.5
        prof = [(0.0, yt), (0.0018, ym1), (0.0048, ridge_y), (0.0018, ym2), (0.0, yb),
                (-0.011, yb), (-0.011, ridge_y), (-0.011, yt)]
        rings.append([visor_pt(a, dr, y) for (dr, y) in prof])
    bm = K.new_bm()
    add_loft(bm, rings, color=(0.86, 0.88, 0.92))

    def visor_color(p, n, c):
        x, y, z = p
        k = 0.78 + 0.18 * math.exp(-((y - ridge_y) / 0.034) ** 2)
        k += 0.05 * max(0.0, -n[2])  # front-facing glint lift
        return clamp_col((c[0] * k, c[1] * k, c[2] * k))

    parts.append(build_part("visor_lens", bm, "visorGlass", sharp_angle=72, color_fn=visor_color))

    # ---- frame top / bottom rails (dark) ----
    bm = K.new_bm()
    FRX, FRZ = 0.183, 0.215
    n_rail = 8
    for which in ("top", "bot"):
        rrings = []
        for i in range(n_rail + 1):
            a = -math.radians(54) + 2.0 * math.radians(54) * i / n_rail
            yb, yt = visor_edges(max(-VISOR_AMAX, min(VISOR_AMAX, a)))
            yc = (yt + 0.0080) if which == "top" else (yb - 0.0080)
            ring = []
            for (dr, dy) in hex_section(0.0085, 0.011):
                ring.append(visor_pt(a, dr, yc + dy, FRX, FRZ, VISOR_ZC))
            rrings.append(ring)
        add_loft(bm, rrings, color=(0.84, 0.86, 0.92))

    # side end rails at a = +/-62deg
    a_end = math.radians(54.0)
    sa, ca = math.sin(a_end), math.cos(a_end)
    n_out = Vector((sa, 0.0, -ca))
    t_tan = Vector((ca, 0.0, sa))
    for side in (-1, 1):
        aa = a_end * side
        yb, yt = visor_edges(aa)
        rrings = []
        for k in range(4):
            y = (yb - 0.012) + ((yt + 0.012) - (yb - 0.012)) * k / 3.0
            base = Vector(visor_pt(aa, 0.0, y, FRX, FRZ, VISOR_ZC))
            ring = []
            for (dr, dt) in hex_section(0.009, 0.009):
                pt = base + n_out * dr + t_tan * dt
                ring.append((pt.x, pt.y, pt.z))
            rrings.append(ring)
        add_loft(bm, rrings, color=(0.84, 0.86, 0.92))

    parts.append(build_part("visor_frame", bm, "dark", sharp_angle=40,
                            color_fn=lambda p, n, c: grad_color(c, 0.86 + 0.14 * smoothstep(-0.18, -0.05, p[1]))))

    # ---- subtle reflection ridge across the upper lens ----
    bm = K.new_bm()
    rrings = []
    for i in range(9):
        a = -math.radians(46) + 2.0 * math.radians(46) * i / 8.0
        ring = []
        for (dr, dy) in [(0.0055, 0.0), (0.0, 0.0042), (-0.002, 0.0), (0.0, -0.0042)]:
            ring.append(visor_pt(a, dr, ridge_y + dy))
        rrings.append(ring)
    add_loft(bm, rrings, color=(1.0, 1.0, 1.0))
    parts.append(build_part("visor_ridge", bm, "visorGlass", sharp_angle=32, flat=True))

    # ---- alloy nose-bridge clasp + brow centre plate ----
    bm = K.new_bm()
    yb0, yt0 = visor_edges(0.0)
    add_box(bm, (0.0, yb0 - 0.0080, VISOR_ZC - FRZ - 0.004), (0.024, 0.012, 0.014),
            color=(0.96, 0.97, 1.0), bevel=0.0025, bevel_color=(1.0, 1.0, 1.0))
    add_box(bm, (0.0, yt0 + 0.0080, VISOR_ZC - FRZ - 0.004), (0.032, 0.010, 0.012),
            color=(0.96, 0.97, 1.0), bevel=0.002, bevel_color=(1.0, 1.0, 1.0))
    parts.append(build_part("visor_clasps", bm, "alloy", sharp_angle=40))
    return parts


# ===========================================================================
# 3. pack_detail
# ===========================================================================
PACK_SHELL = [
    # z, hx, hy, cy
    (-0.235, 0.060, 0.040, 0.000),
    (-0.205, 0.105, 0.062, 0.004),
    (-0.150, 0.132, 0.076, 0.006),
    (-0.075, 0.145, 0.082, 0.008),
    (0.010, 0.148, 0.084, 0.008),
    (0.095, 0.142, 0.080, 0.006),
    (0.165, 0.122, 0.070, 0.004),
    (0.215, 0.088, 0.052, 0.002),
    (0.238, 0.050, 0.030, 0.000),
]


def build_pack_detail():
    parts = []

    # ---- main contoured shell: cage -> SUBSURF -> DECIMATE ----
    bm = K.new_bm()
    rings = []
    for (z, hx, hy, cy) in PACK_SHELL:
        rings.append(super_ring(0.0, cy, z, hx, hy, n=16, p=0.78, plane="xy"))
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True, color=(0.95, 0.95, 0.97))

    def pack_color(p, n, c):
        x, y, z = p
        k = 0.84 + 0.14 * smoothstep(-0.07, 0.06, y)
        k *= 0.92 + 0.10 * vnoise(p, 14.0)
        k *= 0.93 + 0.10 * smoothstep(-0.24, -0.08, z)
        return grad_color(c, k)

    parts.append(build_part("pack_shell", bm, "pilotAccent", smooth=True, sharp_angle=56,
                            color_fn=pack_color,
                            modifiers=[{"type": "SUBSURF", "levels": 1, "render_levels": 1},
                                       {"type": "DECIMATE", "decimate_type": "COLLAPSE", "ratio": 0.36}]))

    # ---- side fairing panels (pilotShell) ----
    bm = K.new_bm()
    fair = [
        (-0.135, 0.110, 0.010, 0.011, 0.028),
        (-0.070, 0.130, 0.012, 0.018, 0.046),
        (0.020, 0.134, 0.012, 0.020, 0.050),
        (0.105, 0.124, 0.010, 0.017, 0.044),
        (0.165, 0.102, 0.008, 0.011, 0.028),
    ]
    for side in (-1, 1):
        frings = []
        for (z, xc, yc, rx, ry) in fair:
            frings.append(super_ring(side * xc, yc, z, rx, ry, n=6, p=0.80, plane="xy"))
        add_loft(bm, frings, color=(0.96, 0.96, 0.99))
    parts.append(build_part("pack_fairings", bm, "pilotShell", sharp_angle=48,
                            color_fn=lambda p, n, c: grad_color(c, 0.88 + 0.12 * smoothstep(-0.07, 0.06, p[1]))))

    # ---- top spine (dark) ----
    bm = K.new_bm()
    spine = [
        (-0.200, 0.052, 0.040, 0.010),
        (-0.140, 0.072, 0.060, 0.015),
        (-0.050, 0.086, 0.064, 0.017),
        (0.050, 0.086, 0.060, 0.017),
        (0.140, 0.070, 0.050, 0.015),
        (0.208, 0.050, 0.036, 0.011),
    ]
    srings = []
    for (z, yb, w, h) in spine:
        hw = w * 0.5
        srings.append([(-hw, yb, z), (-hw * 0.72, yb + h * 0.80, z), (-hw * 0.30, yb + h, z),
                       (hw * 0.30, yb + h, z), (hw * 0.72, yb + h * 0.80, z), (hw, yb, z)])
    add_loft(bm, srings, color=(0.82, 0.84, 0.90))
    parts.append(build_part("pack_spine", bm, "dark", sharp_angle=38))

    # ---- canister (metal) + clamps (alloy) + hazard band (warning) + valve (alloy) ----
    bm_m = K.new_bm()
    can_prof = [(0.0, -0.110), (0.022, -0.106), (0.032, -0.094), (0.036, -0.080),
                (0.036, 0.080), (0.032, 0.094), (0.022, 0.106), (0.0, 0.110)]
    add_lathe(bm_m, (0.0, 0.134, 0.020), can_prof, 12, color=(0.95, 0.96, 1.0), axis=(0, 0, 1))
    parts.append(build_part("pack_canister", bm_m, "metal", sharp_angle=50,
                            color_fn=lambda p, n, c: grad_color(c, 0.86 + 0.14 * smoothstep(0.10, 0.17, p[1]))))

    bm_a = K.new_bm()
    band_prof = [(0.0, -0.008), (0.0405, -0.008), (0.0405, 0.008), (0.0, 0.008)]
    for bz in (-0.040, 0.070):
        add_lathe(bm_a, (0.0, 0.134, 0.020 + bz), band_prof, 10, color=(0.96, 0.97, 1.0), axis=(0, 0, 1))
    valve_prof = [(0.0, 0.0), (0.014, 0.0), (0.014, 0.016), (0.008, 0.022), (0.0, 0.022)]
    add_lathe(bm_a, (0.0, 0.134, -0.088), valve_prof, 6, color=(0.92, 0.94, 1.0), axis=(0, 0, -1))
    parts.append(build_part("pack_canister_alloy", bm_a, "alloy", sharp_angle=44))

    bm_w = K.new_bm()
    warn_prof = [(0.0, -0.011), (0.0378, -0.011), (0.0378, 0.011), (0.0, 0.011)]
    add_lathe(bm_w, (0.0, 0.134, -0.075), warn_prof, 12, color=(0.96, 0.94, 0.90), axis=(0, 0, 1))
    parts.append(build_part("pack_canister_band", bm_w, "warning", sharp_angle=40))

    # ---- rear stabiliser fin (accent) + alloy trailing cap ----
    bm = K.new_bm()
    fin = [
        (0.125, 0.086, 0.066, 0.015),
        (0.190, 0.100, 0.060, 0.013),
        (0.245, 0.120, 0.046, 0.010),
        (0.292, 0.140, 0.030, 0.006),
        (0.320, 0.152, 0.012, 0.003),
    ]
    frings = []
    for (z, yc, half, t) in fin:
        frings.append([(t, yc, z), (0.0, yc + half, z), (-t, yc, z), (0.0, yc - half, z)])
    add_loft(bm, frings, color=(0.95, 0.95, 0.97))
    parts.append(build_part("pack_fin", bm, "pilotAccent", sharp_angle=32,
                            color_fn=lambda p, n, c: grad_color(c, 0.82 + 0.16 * smoothstep(0.13, 0.32, p[2]))))

    bm = K.new_bm()
    add_box(bm, (0.0, 0.158, 0.311), (0.010, 0.018, 0.030), color=(0.97, 0.98, 1.0),
            rot=R("X", -14), bevel=0.0025, bevel_color=(1.0, 1.0, 1.0))
    parts.append(build_part("pack_fin_cap", bm, "alloy", sharp_angle=40))

    # ---- strobe housing + lens + cyan side markers ----
    bm = K.new_bm()
    add_box(bm, (0.0, 0.052, 0.228), (0.086, 0.044, 0.040), color=(0.80, 0.82, 0.88),
            bevel=0.005, bevel_color=(0.95, 0.95, 1.0))
    parts.append(build_part("pack_strobe_housing", bm, "dark", sharp_angle=44))

    bm = K.new_bm()
    lens_prof = [(0.0, 0.0), (0.016, 0.0), (0.017, 0.008), (0.013, 0.018), (0.008, 0.023), (0.0, 0.025)]
    add_lathe(bm, (0.0, 0.052, 0.246), lens_prof, 8, color=(1.0, 1.0, 1.0), axis=(0, 0, 1))
    parts.append(build_part("pack_strobe_lens", bm, "lamp", sharp_angle=50))

    bm = K.new_bm()
    for side in (-1, 1):
        add_box(bm, (side * 0.045, 0.052, 0.228), (0.005, 0.011, 0.026), color=(1.0, 1.0, 1.0))
    parts.append(build_part("pack_strobe_markers", bm, "cyan", sharp_angle=40, flat=True))

    # ---- strap anchors (4x webbing tab + alloy loop bar) ----
    bm_w = K.new_bm()
    bm_a = K.new_bm()
    for side in (-1, 1):
        for az in (-0.100, 0.085):
            n = Vector((side * 0.94, -0.34, 0.0)).normalized()
            base = Vector((side * 0.138, -0.038, az))
            mat = frame_normal(base, n, up=(0, 0, 1))
            add_box(bm_w, (0.0, 0.0, 0.0), (0.030, 0.044, 0.012), color=(0.88, 0.88, 0.92),
                    rot=mat @ T(0, 0, 0.002))
            add_box(bm_a, (0.0, 0.0, 0.0), (0.038, 0.018, 0.016), color=(0.96, 0.97, 1.0),
                    rot=mat @ T(0, 0, 0.011), bevel=0.0025, bevel_color=(1.0, 1.0, 1.0))
    parts.append(build_part("pack_anchors_webbing", bm_w, "webbing", sharp_angle=40))
    parts.append(build_part("pack_anchors_alloy", bm_a, "alloy", sharp_angle=40))

    # ---- side zip seam + slider + pull ----
    bm = K.new_bm()
    zip_st = [(-0.155, 0.130), (-0.080, 0.145), (0.010, 0.150), (0.090, 0.144), (0.155, 0.128)]
    zrings = []
    for (z, xc) in zip_st:
        yc = 0.012
        zrings.append([(xc - 0.004, yc - 0.010, z), (xc + 0.006, yc - 0.009, z),
                       (xc + 0.006, yc + 0.009, z), (xc - 0.004, yc + 0.010, z)])
    add_loft(bm, zrings, color=(0.80, 0.82, 0.88))
    parts.append(build_part("pack_zip_seam", bm, "dark", sharp_angle=40))

    bm = K.new_bm()
    add_box(bm, (0.152, 0.010, 0.105), (0.014, 0.020, 0.030), color=(0.97, 0.98, 1.0),
            bevel=0.003, bevel_color=(1.0, 1.0, 1.0))
    add_box(bm, (0.156, 0.010, 0.074), (0.008, 0.014, 0.036), color=(0.94, 0.95, 1.0),
            rot=R("Y", 6))
    parts.append(build_part("pack_zip_pull", bm, "alloy", sharp_angle=40))

    # ---- rear shoulder vent slats (placed on the interpolated superellipse shell) ----
    def pack_shell_at(z):
        for i in range(len(PACK_SHELL) - 1):
            z0, hx0, hy0, cy0 = PACK_SHELL[i]
            z1, hx1, hy1, cy1 = PACK_SHELL[i + 1]
            if z1 <= z <= z0:
                t = (z - z0) / (z1 - z0) if z1 != z0 else 0.0
                return (hx0 + (hx1 - hx0) * t, hy0 + (hy1 - hy0) * t, cy0 + (cy1 - cy0) * t)
        return PACK_SHELL[-1][1:]

    def pack_surface(z, a, p=0.78):
        hx, hy, cy = pack_shell_at(z)
        return Vector((hx * sgnpow(math.cos(a), p), cy + hy * sgnpow(math.sin(a), p), z))

    def pack_normal(z, a, p=0.78):
        da = 1e-3
        t_a = pack_surface(z, a + da, p) - pack_surface(z, a - da, p)
        dz = 1e-3
        t_z = pack_surface(min(0.235, z + dz), a, p) - pack_surface(max(-0.232, z - dz), a, p)
        n = t_a.cross(t_z)
        if n.length < 1e-9:
            n = Vector((0.0, 1.0, 0.0))
        n.normalize()
        if n.dot(Vector((math.cos(a), math.sin(a), 0.0))) < 0.0:
            n = -n
        return n

    bm = K.new_bm()
    for side in (-1, 1):
        for adeg in (44.0, 54.0, 64.0):
            a = math.radians(adeg) * 1.0
            sa = a if side > 0 else math.pi - a
            zc_v = 0.178
            n = pack_normal(zc_v, sa)
            pt = pack_surface(zc_v, sa) - n * 0.003
            mat = frame_normal(pt, n, up=(0, 0, 1))
            add_box(bm, (0.0, 0.0, 0.0), (0.010, 0.048, 0.010), color=(0.78, 0.80, 0.86), rot=mat)
    parts.append(build_part("pack_vents", bm, "dark", sharp_angle=36))
    return parts


# ===========================================================================
# 4. harness_detail
# ===========================================================================
def torso_factor(z):
    az = abs(z)
    if az <= 0.135:
        return 1.0
    t = (az - 0.135) / 0.27
    if t >= 0.995:
        return 0.0
    return math.sqrt(1.0 - t * t)


def torso_rx_ry(z):
    f = max(torso_factor(z), 0.05)
    return 0.21 * f, 0.19 * f


def belly_y(x, z):
    rx, ry = torso_rx_ry(z)
    q = max(0.0, 1.0 - (x / rx) ** 2)
    return -ry * math.sqrt(q)


def back_y(x, z):
    rx, ry = torso_rx_ry(z)
    q = max(0.0, 1.0 - (x / rx) ** 2)
    return ry * math.sqrt(q)


def build_harness_detail():
    parts = []

    # ---- chest/belly pad (accent, conforms to the torso capsule) ----
    pad_st = [(-0.262, 0.066), (-0.220, 0.098), (-0.150, 0.116), (-0.060, 0.120),
              (0.035, 0.110), (0.108, 0.062)]
    xs = (-1.0, -0.55, 0.0, 0.55, 1.0)
    rings = []
    for (z, w) in pad_st:
        outer = []
        inner = []
        for sx in xs:
            x = sx * w
            ys = belly_y(x, z)
            outer.append((x, ys - 0.012, z))
            inner.append((x, ys + 0.012, z))
        rings.append(outer + list(reversed(inner)))
    bm = K.new_bm()
    add_loft(bm, rings, color=(0.94, 0.94, 0.96))

    def pad_color(p, n, c):
        x, y, z = p
        k = 0.80 + 0.14 * smoothstep(0.125, 0.045, abs(x))
        k *= 0.86 + 0.12 * smoothstep(-0.26, -0.06, z)
        k *= 0.93 + 0.09 * vnoise(p, 22.0)
        return grad_color(c, k)

    parts.append(build_part("harness_pad", bm, "pilotAccent", sharp_angle=46, color_fn=pad_color))

    # ---- pair of belly webbing straps ----
    bm = K.new_bm()
    st_z = [-0.250, -0.180, -0.090, 0.010, 0.110]
    for side in (-1, 1):
        x0 = side * 0.082
        hw = 0.018
        srings = []
        for z in st_z:
            ys = belly_y(x0, z)
            yo = ys - 0.025
            yi = ys + 0.010
            srings.append([(x0 - hw, belly_y(x0 - hw, z) - 0.023, z),
                           (x0, yo, z),
                           (x0 + hw, belly_y(x0 + hw, z) - 0.023, z),
                           (x0 + hw, belly_y(x0 + hw, z) + 0.010, z),
                           (x0 + hw * 0.5, yi, z),
                           (x0 - hw * 0.5, yi, z),
                           (x0 - hw, belly_y(x0 - hw, z) + 0.010, z)])
        add_loft(bm, srings, color=(0.88, 0.90, 0.94))
    parts.append(build_part("harness_belly_straps", bm, "webbing", sharp_angle=40,
                            color_fn=lambda p, n, c: grad_color(c, 0.86 + 0.12 * (0.5 + 0.5 * math.sin(p[2] * 210.0)))))

    # ---- chest cross strap (webbing) ----
    bm = K.new_bm()
    cst = [-0.118, -0.082, -0.040, 0.0, 0.040, 0.082, 0.118]
    zc = -0.100
    crings = []
    for x in cst:
        ys = belly_y(x, zc)
        yo = ys - 0.036
        yi = ys - 0.022
        crings.append([(x, yo, zc - 0.016), (x, yo, zc + 0.016), (x, yi, zc + 0.016), (x, yi, zc - 0.016)])
    add_loft(bm, crings, color=(0.84, 0.86, 0.92))
    parts.append(build_part("harness_cross_strap", bm, "webbing", sharp_angle=40))

    # ---- quick-release buckles (alloy bodies + accent release tabs) ----
    bm_a = K.new_bm()
    bm_t = K.new_bm()
    for side in (-1, 1):
        x = side * 0.050
        ys = belly_y(x, zc)
        add_box(bm_a, (x, ys - 0.047, zc), (0.040, 0.020, 0.052), color=(0.96, 0.97, 1.0),
                bevel=0.0035, bevel_color=(1.0, 1.0, 1.0))
        add_box(bm_t, (x, ys - 0.060, zc + 0.004), (0.022, 0.008, 0.026), color=(0.95, 0.95, 0.95))
    parts.append(build_part("harness_buckles", bm_a, "alloy", sharp_angle=40))
    parts.append(build_part("harness_release_tabs", bm_t, "pilotAccent", sharp_angle=40))

    # ---- shoulder loops wrapping the torso at shoulder line z=-0.218 ----
    bm = K.new_bm()
    zsh = -0.218
    f = torso_factor(zsh)
    th_max = math.radians(64.0)
    for side in (-1, 1):
        lrings = []
        for i in range(8):
            th = -th_max + 2.0 * th_max * i / 7.0
            cth, sth = math.cos(th), math.sin(th)
            n = Vector((side * cth, sth, 0.0))
            base = Vector((0.21 * f * side * cth, 0.19 * f * sth, zsh))
            c = base + n * 0.002
            prof = [c + n * 0.008 + Vector((0, 0, -0.020)),
                    c + n * 0.008 + Vector((0, 0, 0.020)),
                    c - n * 0.008 + Vector((0, 0, 0.020)),
                    c - n * 0.008 + Vector((0, 0, -0.020))]
            lrings.append([(p.x, p.y, p.z) for p in prof])
        add_loft(bm, lrings, color=(0.88, 0.90, 0.94))
    parts.append(build_part("harness_shoulder_loops", bm, "webbing", sharp_angle=40,
                            color_fn=lambda p, n, c: grad_color(c, 0.84 + 0.12 * smoothstep(-0.21, 0.12, p[1]))))

    # ---- back straps emerging toward the pack ----
    bm = K.new_bm()
    bst_z = [-0.212, -0.170, -0.125, -0.090]
    for side in (-1, 1):
        x0 = side * 0.100
        hw = 0.019
        brings = []
        for z in bst_z:
            yo = back_y(x0, z) + 0.010
            yi = back_y(x0, z) - 0.008
            brings.append([(x0 - hw, back_y(x0 - hw, z) + 0.008, z),
                           (x0, yo, z),
                           (x0 + hw, back_y(x0 + hw, z) + 0.008, z),
                           (x0 + hw, back_y(x0 + hw, z) - 0.008, z),
                           (x0 - hw, back_y(x0 - hw, z) - 0.008, z)])
        add_loft(bm, brings, color=(0.86, 0.88, 0.92))
    parts.append(build_part("harness_back_straps", bm, "webbing", sharp_angle=40))

    # ---- shoulder strap keepers (alloy) ----
    bm = K.new_bm()
    for side in (-1, 1):
        th = math.radians(42.0)
        cth, sth = math.cos(th), math.sin(th)
        n = Vector((side * cth, sth, 0.0))
        base = Vector((0.21 * f * side * cth, 0.19 * f * sth, zsh)) + n * 0.012
        mat = frame_normal(base, n, up=(0, 0, 1))
        add_box(bm, (0.0, 0.0, 0.0), (0.030, 0.046, 0.012), color=(0.96, 0.97, 1.0),
                rot=mat)
    parts.append(build_part("harness_keepers", bm, "alloy", sharp_angle=40))

    # ---- D-rings on the lower chest sides, joined to the pad by webbing tabs ----
    bm_tab = K.new_bm()
    bm = K.new_bm()
    zd = 0.050
    for side in (-1, 1):
        xd = side * 0.132
        yd = belly_y(min(abs(xd), 0.19), zd) - 0.010
        n = Vector((side * 0.56, -0.83, 0.0)).normalized()
        org = Vector((xd, yd, zd))
        xax = Vector((0.0, 0.0, 1.0))
        zax = xax.cross(n).normalized()
        mat = frame(org, xax, n, zax)
        add_closed_loop(bm, mat, 0.020, 0.017, 0.0055, color=(0.96, 0.97, 1.0), n_path=8, p=0.55)
        # webbing tab from pad edge to the D-ring
        tab_org = Vector((side * 0.108, belly_y(0.108, zd) - 0.017, zd))
        tab_n = Vector((side * 0.60, -0.80, 0.0)).normalized()
        tab_mat = frame_normal(tab_org, tab_n, up=(0, 0, 1))
        add_box(bm_tab, (0.0, 0.0, 0.0), (0.040, 0.030, 0.010), color=(0.86, 0.88, 0.92), rot=tab_mat)
    parts.append(build_part("harness_dring_tabs", bm_tab, "webbing", sharp_angle=40))
    parts.append(build_part("harness_drings", bm, "alloy", sharp_angle=36))

    # ---- centre zip seam + slider + pull ----
    bm = K.new_bm()
    zst = [-0.256, -0.205, -0.145, -0.075, 0.000, 0.070, 0.125, 0.150]
    zrings = []
    for z in zst:
        ys = belly_y(0.0, z)
        yo = ys - 0.022
        yi = ys - 0.006
        hw = 0.0075
        zrings.append([(-hw, yo, z), (hw, yo, z), (hw, yi, z), (-hw, yi, z)])
    add_loft(bm, zrings, color=(0.78, 0.80, 0.86))
    parts.append(build_part("harness_zip", bm, "dark", sharp_angle=38))

    bm = K.new_bm()
    ys0 = belly_y(0.0, -0.012)
    add_box(bm, (0.0, ys0 - 0.028, -0.012), (0.017, 0.011, 0.028), color=(0.97, 0.98, 1.0),
            bevel=0.0025, bevel_color=(1.0, 1.0, 1.0))
    ys1 = belly_y(0.0, 0.022)
    add_box(bm, (0.0, ys1 - 0.031, 0.022), (0.012, 0.006, 0.036), color=(0.94, 0.95, 1.0),
            rot=R("X", 4))
    parts.append(build_part("harness_zip_pull", bm, "alloy", sharp_angle=40))
    return parts


# ===========================================================================
# 5. boot_detail
# ===========================================================================
BOOT_UPPER = [
    # z, hx, y_bot, y_top
    (0.058, 0.030, -0.038, 0.020),
    (0.040, 0.048, -0.056, 0.058),
    (0.005, 0.056, -0.058, 0.078),
    (-0.040, 0.058, -0.058, 0.070),
    (-0.085, 0.060, -0.056, 0.036),
    (-0.135, 0.062, -0.054, 0.012),
    (-0.190, 0.062, -0.053, -0.002),
    (-0.235, 0.056, -0.051, -0.012),
    (-0.262, 0.040, -0.044, -0.022),
    (-0.272, 0.020, -0.036, -0.027),
]


def build_boot_detail():
    parts = []

    # ---- sculpted boot upper (accent, 11-segment loft, smooth weighted shading) ----
    bm = K.new_bm()
    rings = [yz_section(z, hx, yb, yt, n=11, p=0.70) for (z, hx, yb, yt) in BOOT_UPPER]
    add_loft(bm, rings, color=(0.94, 0.94, 0.97))

    def boot_color(p, n, c):
        x, y, z = p
        k = 0.86 + 0.12 * smoothstep(-0.06, 0.04, y)
        k *= 0.92 + 0.10 * smoothstep(-0.275, -0.08, z)
        k *= 1.0 - 0.10 * smoothstep(-0.038, -0.060, y)
        return grad_color(c, k)

    parts.append(build_part("boot_upper", bm, "pilotAccent", sharp_angle=64, color_fn=boot_color))

    # ---- toe cap bumper (pilotShell) ----
    bm = K.new_bm()
    toecap = [
        (-0.218, 0.061, -0.052, -0.004),
        (-0.252, 0.048, -0.048, -0.017),
        (-0.274, 0.022, -0.034, -0.024),
    ]
    rings = [yz_section(z, hx, yb, yt, n=11, p=0.70, grow=0.005) for (z, hx, yb, yt) in toecap]
    add_loft(bm, rings, color=(0.96, 0.96, 0.99))
    parts.append(build_part("boot_toecap", bm, "pilotShell", sharp_angle=52,
                            color_fn=lambda p, n, c: grad_color(c, 0.86 + 0.12 * smoothstep(-0.275, -0.20, p[2]))))

    # ---- ankle cuff band (pilotShell) ----
    bm = K.new_bm()
    cuff = [
        (0.030, 0.052, -0.060, 0.066),
        (0.002, 0.061, -0.063, 0.084),
        (-0.028, 0.062, -0.063, 0.080),
    ]
    rings = [yz_section(z, hx, yb, yt, n=11, p=0.66) for (z, hx, yb, yt) in cuff]
    add_loft(bm, rings, color=(0.94, 0.94, 0.97))
    parts.append(build_part("boot_cuff", bm, "pilotShell", sharp_angle=52,
                            color_fn=lambda p, n, c: grad_color(c, 0.84 + 0.14 * smoothstep(0.00, 0.08, p[1]))))

    # ---- sole slab (rubberGrip) + tread lugs ----
    bm = K.new_bm()
    SOLE = [
        (0.066, 0.042), (0.036, 0.056), (-0.020, 0.063), (-0.095, 0.066),
        (-0.175, 0.065), (-0.245, 0.056), (-0.280, 0.026),
    ]
    srings = []
    for (z, hx) in SOLE:
        srings.append(super_ring(0.0, -0.069, z, hx, 0.0135, n=8, p=0.45, plane="xy"))
    add_loft(bm, srings, color=(0.92, 0.92, 0.94))
    for (z, hx) in ((0.030, 0.044), (-0.060, 0.054), (-0.150, 0.055), (-0.236, 0.048)):
        add_box(bm, (0.0, -0.0825, z), (hx * 2.0, 0.011, 0.030), color=(0.84, 0.84, 0.88))
    parts.append(build_part("boot_sole", bm, "rubberGrip", sharp_angle=36,
                            color_fn=lambda p, n, c: grad_color(c, 0.84 + 0.14 * smoothstep(-0.086, -0.056, p[1]))))

    # ---- instep strap ribbon hugging the boot upper (webbing) + alloy buckle ----
    def upper_at(z):
        for i in range(len(BOOT_UPPER) - 1):
            z0, hx0, yb0, yt0 = BOOT_UPPER[i]
            z1, hx1, yb1, yt1 = BOOT_UPPER[i + 1]
            if z1 <= z <= z0:
                t = (z - z0) / (z1 - z0) if z1 != z0 else 0.0
                return (hx0 + (hx1 - hx0) * t, (yb0 + yb1) * 0.5 + ((yt0 + yt1) - (yb0 + yb1)) * 0.5 * t, 0.0) if False else (
                    hx0 + (hx1 - hx0) * t,
                    ((yb0 + yt0) * 0.5) + (((yb1 + yt1) - (yb0 + yt0)) * 0.5) * t,
                    ((yt0 - yb0) * 0.5) + (((yt1 - yb1) - (yt0 - yb0)) * 0.5) * t,
                )
        return BOOT_UPPER[-1][1], -0.00, 0.02

    def boot_top(x, z, p=0.70):
        hx, cy, hy = upper_at(z)
        u = min(1.0, abs(x) / max(hx, 1e-4))
        return cy + hy * ((1.0 - u ** (2.0 / p)) ** (p * 0.5))

    bm = K.new_bm()
    zc_s = -0.078
    srings = []
    for x in (-0.050, -0.026, 0.0, 0.026, 0.050):
        yt_ = boot_top(x, zc_s) + 0.0035
        yi_ = boot_top(x, zc_s) - 0.008
        srings.append([(x, yt_, zc_s - 0.014), (x, yt_, zc_s + 0.014), (x, yi_, zc_s + 0.014), (x, yi_, zc_s - 0.014)])
    add_loft(bm, srings, color=(0.88, 0.90, 0.94))
    parts.append(build_part("boot_strap", bm, "webbing", sharp_angle=40))

    bm = K.new_bm()
    add_box(bm, (0.020, boot_top(0.020, zc_s) + 0.0105, zc_s), (0.030, 0.012, 0.034), color=(0.96, 0.97, 1.0),
            bevel=0.0025, bevel_color=(1.0, 1.0, 1.0))
    parts.append(build_part("boot_buckle", bm, "alloy", sharp_angle=40))
    return parts


# ===========================================================================
# 6. glove_detail
# ===========================================================================
GLOVE_BODY = [
    # z, hx, hy, cy
    (0.050, 0.040, 0.032, 0.000),
    (0.032, 0.046, 0.035, 0.000),
    (0.005, 0.045, 0.034, -0.001),
    (-0.035, 0.051, 0.032, -0.002),
    (-0.075, 0.055, 0.030, -0.003),
    (-0.110, 0.054, 0.027, -0.004),
    (-0.142, 0.050, 0.022, -0.004),
    (-0.165, 0.042, 0.016, -0.003),
    (-0.176, 0.027, 0.009, -0.002),
]


def build_glove_detail():
    parts = []

    # ---- ergonomic glove body (pilotSuit) ----
    bm = K.new_bm()
    rings = [super_ring(0.0, cy, z, hx, hy, n=10, p=0.80, plane="xy") for (z, hx, hy, cy) in GLOVE_BODY]
    add_loft(bm, rings, color=(0.94, 0.94, 0.97))

    def glove_color(p, n, c):
        x, y, z = p
        k = 0.90 + 0.08 * smoothstep(-0.04, 0.035, y)
        k *= 1.0 - 0.10 * math.exp(-((z + 0.084) / 0.011) ** 2)
        k *= 1.0 - 0.08 * math.exp(-((z + 0.124) / 0.010) ** 2)
        k *= 1.0 - 0.07 * math.exp(-(x / 0.014) ** 2) * smoothstep(-0.10, -0.15, z)
        return grad_color(c, k)

    parts.append(build_part("glove_body", bm, "pilotSuit", sharp_angle=60, color_fn=glove_color))

    # ---- wrist cuff band (pilotAccent) ----
    bm = K.new_bm()
    cuff = [
        (0.052, 0.046, 0.038, 0.000),
        (0.032, 0.052, 0.041, 0.000),
        (0.012, 0.051, 0.040, -0.001),
    ]
    rings = [super_ring(0.0, cy, z, hx, hy, n=10, p=0.76, plane="xy") for (z, hx, hy, cy) in cuff]
    add_loft(bm, rings, color=(0.94, 0.94, 0.96))
    parts.append(build_part("glove_cuff", bm, "pilotAccent", sharp_angle=46))

    # helpers for the glove body top/bottom surface at any z
    def body_at(z):
        for i in range(len(GLOVE_BODY) - 1):
            z0, hx0, hy0, cy0 = GLOVE_BODY[i]
            z1, hx1, hy1, cy1 = GLOVE_BODY[i + 1]
            if z1 <= z <= z0:
                t = (z - z0) / (z1 - z0) if z1 != z0 else 0.0
                return (hx0 + (hx1 - hx0) * t, hy0 + (hy1 - hy0) * t, cy0 + (cy1 - cy0) * t)
        return GLOVE_BODY[-1][1:]

    def glove_top(x, z, p=0.80):
        hx, hy, cy = body_at(z)
        u = min(1.0, abs(x) / max(hx, 1e-4))
        return cy + hy * ((1.0 - u ** (2.0 / p)) ** (p * 0.5))

    # ---- sculpted knuckle guard plate hugging the back of the hand (pilotAccent) ----
    bm = K.new_bm()
    kn_st = [(-0.084, 0.86), (-0.110, 1.0), (-0.136, 0.84)]
    outer_f = (-1.0, -0.62, -0.25, 0.0, 0.25, 0.62, 1.0)
    inner_f = (0.80, 0.40, 0.0, -0.40, -0.80)
    krings = []
    for (z, wf) in kn_st:
        hx, hy, cy = body_at(z)
        w = hx * wf * 0.84
        outer = []
        inner = []
        for f in outer_f:
            x = f * w
            bump = 0.0025 + 0.0065 * abs(math.sin(2.0 * math.pi * f)) if abs(f) < 0.99 else 0.0025
            outer.append((x, glove_top(x, z) + bump + 0.0025, z))
        for f in inner_f:
            x = f * w
            inner.append((x, glove_top(x, z) - 0.012, z))
        krings.append(outer + inner)
    add_loft(bm, krings, color=(0.94, 0.94, 0.96))
    parts.append(build_part("glove_knuckles", bm, "pilotAccent", sharp_angle=44,
                            color_fn=lambda p, n, c: grad_color(c, 0.88 + 0.12 * smoothstep(0.022, 0.034, p[1]))))

    # ---- palm grip pad (rubberGrip) ----
    bm = K.new_bm()
    gst = [(-0.032, 0.88), (-0.062, 0.98), (-0.095, 1.00), (-0.126, 0.86)]
    xs_n = (-1.0, -0.5, 0.0, 0.5, 1.0)
    rings = []
    for (z, wf) in gst:
        hx, hy, cy = body_at(z)
        w = hx * wf * 0.88
        outer = []
        inner = []
        for sx in xs_n:
            x = sx * w
            yb = cy - hy * ((1.0 - min(1.0, abs(x) / max(hx, 1e-4)) ** (2.0 / 0.80)) ** 0.40)
            outer.append((x, yb - 0.005, z))
            inner.append((x, yb + 0.007, z))
        rings.append(outer + list(reversed(inner)))
    add_loft(bm, rings, color=(0.86, 0.88, 0.92))
    parts.append(build_part("glove_grip", bm, "rubberGrip", sharp_angle=42,
                            color_fn=lambda p, n, c: grad_color(c, 0.82 + 0.14 * (0.5 + 0.5 * math.sin(p[2] * 180.0)) + 0.04 * vnoise(p, 30.0))))

    # ---- wrist strap ribbon (webbing) + micro buckle (alloy) ----
    def cuff_top(x, z):
        # cuff ellipses at z=0.032 (hx .052, hy .041, p .76) ~ z=0.026
        hx, hy, cy = 0.0518, 0.0408, -0.0003
        u = min(1.0, abs(x) / hx)
        return cy + hy * ((1.0 - u ** (2.0 / 0.76)) ** 0.38)

    zs = 0.026
    bm = K.new_bm()
    srings = []
    for x in (-0.042, -0.021, 0.0, 0.021, 0.042):
        yt_ = cuff_top(x, zs) + 0.0035
        yi_ = cuff_top(x, zs) - 0.006
        srings.append([(x, yt_, zs - 0.010), (x, yt_, zs + 0.010), (x, yi_, zs + 0.010), (x, yi_, zs - 0.010)])
    add_loft(bm, srings, color=(0.88, 0.90, 0.94))
    parts.append(build_part("glove_strap", bm, "webbing", sharp_angle=40))

    bm = K.new_bm()
    add_box(bm, (0.018, cuff_top(0.018, zs) + 0.009, zs), (0.024, 0.010, 0.026), color=(0.96, 0.97, 1.0),
            bevel=0.002, bevel_color=(1.0, 1.0, 1.0))
    parts.append(build_part("glove_buckle", bm, "alloy", sharp_angle=40))
    return parts


# ===========================================================================
# build / export
# ===========================================================================
BUILDERS = {
    "helmet_detail": build_helmet_detail,
    "visor_detail": build_visor_detail,
    "pack_detail": build_pack_detail,
    "harness_detail": build_harness_detail,
    "boot_detail": build_boot_detail,
    "glove_detail": build_glove_detail,
}


def build_model(name, out_dir, verbose=False):
    K.clear_scene()
    t0 = time.time()
    parts = BUILDERS[name]()
    if verbose:
        for pt in parts:
            print(f'[part] {name}.{pt.name}: {K.tri_count(pt)} tris, mat={pt.data.materials[0].name}, '
                  f'verts={len(pt.data.vertices)}')
    ob = K.join_parts(name, parts)
    tris = K.tri_count(ob)
    mn, mx = K.bounds_gltf(ob)
    lo, hi = PILOT_TRI_BUDGET[name]
    status = "OK" if lo <= tris <= hi else "OUT-OF-BUDGET"
    path = os.path.join(out_dir, name + ".glb")
    K.export_glb(ob, path)
    size = os.path.getsize(path)
    print(f"[pilot] {name:15s} tris={tris:5d} (budget {lo}-{hi}) {status}  "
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
    names = [n for n in PILOT_MODEL_ORDER if n in BUILDERS]
    if only:
        names = [n for n in only if n in BUILDERS]
        missing = [n for n in only if n not in BUILDERS]
        if missing:
            print("[pilot] unknown models:", missing)
    results = []
    for n in names:
        results.append(build_model(n, out_dir, verbose=verbose))
    bad = [r["name"] for r in results if not r["in_budget"]]
    print(f"[pilot] done: {len(results)} models, {sum(r['tris'] for r in results)} tris total, "
          f"{sum(r['glb_bytes'] for r in results)/1024:.1f}KB glb" + (f", OUT OF BUDGET: {bad}" if bad else ""))
    if bad:
        sys.exit(2)


if __name__ == "__main__":
    main()
