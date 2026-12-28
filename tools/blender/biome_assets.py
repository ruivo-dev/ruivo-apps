"""biome_assets.py - headless Blender builder for the Blood Summit Rush BIOME
hero-asset pack (10 map-defining obstacle set pieces).

Run:
    /opt/homebrew/bin/blender -b --factory-startup \
        --python tools/blender/biome_assets.py -- [--only name[,name]] [--verbose] [--out dir]

Coordinates are authored in glTF/Three space (+X right, +Y up, -Z forward,
metres), mapped into Blender at vertex creation time by bsr_kit.G() so the
stock +Y-up glTF exporter lands assets in game coordinates.

Every asset is built with real bmesh modelling operations (loft / lathe /
bevel / sweep / torus / faceted crystal), baked through Blender modifiers
(Triangulate + Weighted Normal, optional bevels), vertex-coloured from final
position/normal, joined per model into one mesh with one primitive per
material slot, and exported as GLB under
apps/blood-summit-rush/render/assets/models/biome/src/.
"""

import os
import sys
import math
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import palette  # noqa: E402
from biome_palette import BIOME_MATERIALS, BIOME_MODEL_ORDER, BIOME_TRI_BUDGET  # noqa: E402

# Make the biome slots visible to bsr_kit.material() without editing palette.py.
palette.MATERIALS.update(BIOME_MATERIALS)

import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402

import bsr_kit as K  # noqa: E402
from bsr_kit import G, T, R, S, mix, mul, clamp, smoothstep, vnoise, hash3, frame  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "biome", "src")


# ===========================================================================
# shared helpers
# ===========================================================================

def lerp(a, b, t):
    return a + (b - a) * t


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


def add_box(bm, center, size, color=(1.0, 1.0, 1.0), rot=None, bevel=0.0, bevel_segments=1,
            bevel_color=None):
    """Axis-aligned (or locally rotated) box centred at `center` (glTF)."""
    mat = T(center[0], center[1], center[2])
    if rot is not None:
        mat = mat @ rot
    K.bm_box(bm, (0.0, 0.0, 0.0), size, color=color, mat=mat, bevel=bevel,
             bevel_segments=bevel_segments, bevel_color=bevel_color)


def add_beam(bm, p0, p1, w, h, color=(1.0, 1.0, 1.0), bevel=0.0, bevel_segments=1,
             bevel_color=None, up=(0.0, 1.0, 0.0)):
    """Box beam from p0 to p1 (glTF), cross-section w (side) x h (up-ish)."""
    a, b = Vector(p0), Vector(p1)
    d = b - a
    L = d.length
    if L < 1e-6:
        return
    dn = d / L
    upv = Vector(up)
    if abs(dn.dot(upv)) > 0.92:
        upv = Vector((0.0, 0.0, 1.0)) if abs(dn.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    u = upv.cross(dn).normalized()
    v = dn.cross(u).normalized()
    rot = frame((0.0, 0.0, 0.0), u, v, dn)
    mid = (a + b) * 0.5
    mat = T(mid.x, mid.y, mid.z) @ rot
    K.bm_box(bm, (0.0, 0.0, 0.0), (w, h, L), color=color, mat=mat, bevel=bevel,
             bevel_segments=bevel_segments, bevel_color=bevel_color)


def add_tube(bm, path, radii, sides=5, color=(1.0, 1.0, 1.0), caps=True, phase=0.0):
    """Closed tube lofted along a 3D polyline (parallel-transport frames)."""
    pts = [Vector(p) for p in path]
    n = len(pts)
    if n < 2:
        return
    tangents = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-9:
            t = Vector((0.0, 1.0, 0.0))
        tangents.append(t.normalized())
    ref = Vector((0.0, 0.0, 1.0))
    if abs(tangents[0].dot(ref)) > 0.9:
        ref = Vector((1.0, 0.0, 0.0))
    u = tangents[0].cross(ref).normalized()
    rings = []
    for i in range(n):
        t = tangents[i]
        u = u - t * u.dot(t)
        if u.length < 1e-6:
            u = t.cross(Vector((0.0, 0.0, 1.0)))
            if u.length < 1e-6:
                u = Vector((1.0, 0.0, 0.0))
        u.normalize()
        v = t.cross(u).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        ring = []
        for k in range(sides):
            a = phase + 2.0 * math.pi * k / sides
            p = pts[i] + (u * math.cos(a) + v * math.sin(a)) * r
            ring.append((p.x, p.y, p.z))
        rings.append(ring)
    K.bm_loft(bm, rings, closed=True, cap_start=caps, cap_end=caps, color=color)


def add_torus(bm, center, axis, R_major, r_minor, n_major=8, n_minor=4, color=(1.0, 1.0, 1.0)):
    """Closed low-poly torus (ring) around `axis` at `center`."""
    mat = orient_z(center, axis)
    cl = K._cl(bm)
    vrings = []
    for i in range(n_major):
        a = 2.0 * math.pi * i / n_major
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(n_minor):
            b = 2.0 * math.pi * j / n_minor
            rr = R_major + r_minor * math.cos(b)
            p = mat @ Vector((rr * ca, rr * sa, r_minor * math.sin(b)))
            ring.append(bm.verts.new(G(p.x, p.y, p.z)))
        vrings.append(ring)
    for i in range(n_major):
        va = vrings[i]
        vb = vrings[(i + 1) % n_major]
        for j in range(n_minor):
            j2 = (j + 1) % n_minor
            K._new_face(bm, [va[j], va[j2], vb[j2], vb[j]], color, cl)


def add_sweep_xy(bm, path, half_w, half_d, sides=8, color=(1.0, 1.0, 1.0), z=0.0, cap=True,
                 p_exp=1.0, phase=0.0):
    """Sweep a closed cross-section along a path parallel to XY (glTF).

    half_w: in-plane half-width (normal to path); half_d: Z half-depth.
    Either may be a callable(t) with t in 0..1.
    """
    pts = [Vector((p[0], p[1], p[2] if len(p) > 2 else z)) for p in path]
    n = len(pts)
    rings = []
    for i in range(n):
        if i == 0:
            ti = pts[1] - pts[0]
        elif i == n - 1:
            ti = pts[-1] - pts[-2]
        else:
            ti = pts[i + 1] - pts[i - 1]
        ti.z = 0.0
        if ti.length < 1e-9:
            ti = Vector((1.0, 0.0, 0.0))
        ti.normalize()
        ni = Vector((-ti.y, ti.x, 0.0))
        t = i / (n - 1) if n > 1 else 0.0
        hw = half_w(t) if callable(half_w) else half_w
        hd = half_d(t) if callable(half_d) else half_d
        ring = []
        for k in range(sides):
            a = phase + 2.0 * math.pi * k / sides
            c, s = math.cos(a), math.sin(a)
            if p_exp != 1.0:
                c = sgnpow(c, p_exp)
                s = sgnpow(s, p_exp)
            p = Vector((pts[i].x + ni.x * hw * c, pts[i].y + ni.y * hw * c,
                        pts[i].z + hd * s))
            ring.append((p.x, p.y, p.z))
        rings.append(ring)
    return K.bm_loft(bm, rings, closed=True, cap_start=cap, cap_end=cap, color=color)


def add_icicle(bm, base, tip, radius, sides=4, color=(1.0, 1.0, 1.0), seed=0.0, jitter=0.12):
    """Closed faceted cone/icicle: ring at base, apex at tip."""
    b, t = Vector(base), Vector(tip)
    d = t - b
    if d.length < 1e-6:
        return
    d.normalize()
    ref = Vector((0.0, 0.0, 1.0)) if abs(d.z) < 0.9 else Vector((0.0, 1.0, 0.0))
    u = ref.cross(d).normalized()
    v = d.cross(u).normalized()
    cl = K._cl(bm)
    ring = []
    for k in range(sides):
        a = 2.0 * math.pi * k / sides + seed * 0.37
        rr = radius * (1.0 + jitter * (2.0 * hash3(seed, k * 1.7, 0.0) - 1.0))
        p = b + (u * math.cos(a) + v * math.sin(a)) * rr
        ring.append(bm.verts.new(G(p.x, p.y, p.z)))
    apex = bm.verts.new(G(t.x, t.y, t.z))
    for k in range(sides):
        k2 = (k + 1) % sides
        K._new_face(bm, [ring[k], ring[k2], apex], color, cl)
    f = K._new_face(bm, list(reversed(ring)), color, cl)
    return f


def add_crystal(bm, base, tip, radius, sides=5, color=(1.0, 1.0, 1.0), phase=0.0,
                jitter=0.14, seed=0.0, profile=((0.0, 0.55), (0.34, 1.0), (0.64, 0.82))):
    """Closed faceted crystal shard from base to tip (lofted rings + apex)."""
    b, t = Vector(base), Vector(tip)
    d = t - b
    L = d.length
    if L < 1e-6:
        return
    dn = d / L
    ref = Vector((0.0, 0.0, 1.0)) if abs(dn.z) < 0.9 else Vector((0.0, 1.0, 0.0))
    u = ref.cross(dn).normalized()
    v = dn.cross(u).normalized()
    rings = []
    for li, (tf, rs) in enumerate(profile):
        c = b + dn * (L * tf)
        ring = []
        for k in range(sides):
            a = phase + 2.0 * math.pi * k / sides
            rr = radius * rs * (1.0 + jitter * (2.0 * hash3(seed + li * 1.7, k * 1.9, 5.0) - 1.0))
            p = c + (u * math.cos(a) + v * math.sin(a)) * rr
            ring.append((p.x, p.y, p.z))
        rings.append(ring)
    vr, _ = K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=False, color=color)
    cl = K._cl(bm)
    apex = bm.verts.new(G(t.x, t.y, t.z))
    for k in range(sides):
        k2 = (k + 1) % sides
        K._new_face(bm, [vr[-1][k], vr[-1][k2], apex], color, cl)


def add_tri_prism(bm, a, b, c, thickness, normal, color=(1.0, 1.0, 1.0)):
    """Closed triangular prism (pennants/flags): triangle a,b,c extruded along normal."""
    n = Vector(normal)
    n.normalize()
    n *= thickness * 0.5
    A, B, C = Vector(a), Vector(b), Vector(c)
    pts = [A + n, B + n, C + n, A - n, B - n, C - n]
    v = [bm.verts.new(G(p.x, p.y, p.z)) for p in pts]
    cl = K._cl(bm)
    for tri in ((0, 1, 2), (3, 5, 4), (0, 3, 4), (0, 4, 1), (1, 4, 5), (1, 5, 2),
                (2, 5, 3), (2, 3, 0)):
        K._new_face(bm, [v[i] for i in tri], color, cl)


def add_rock(bm, center, rx, ry, rz, sides=5, color=(1.0, 1.0, 1.0), seed=0.0,
             shape=((0.0, 0.55), (0.35, 1.0), (0.78, 0.86), (1.0, 0.42))):
    """Faceted boulder chunk centred at `center` (glTF)."""
    cx, cy, cz = center
    rings = []
    for li, (tf, sc) in enumerate(shape):
        ring = []
        for k in range(sides):
            a = 2.0 * math.pi * k / sides + seed * 0.7 + li * 0.13
            rr = sc * (0.86 + 0.28 * hash3(seed + li * 1.3, k * 1.9, 3.0))
            x = cx + rx * rr * math.cos(a)
            z = cz + rz * rr * math.sin(a)
            y = cy - ry * 0.5 + ry * tf
            ring.append((x, y, z))
        rings.append(ring)
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True, color=color)


def add_lathe_solid(bm, profile, segments, origin=(0.0, 0.0, 0.0), axis=(0.0, 1.0, 0.0),
                    color=(1.0, 1.0, 1.0), spin=0.0):
    """Lathe a (radius, height) profile around `axis` at `origin`."""
    mat = orient_z(origin, axis, spin)
    K.bm_lathe(bm, profile, segments, color=color, mat=mat)


def add_box_prism_ring(bm, rings_xy, z0, z1, color=(1.0, 1.0, 1.0)):
    """Closed prism: polygon ring `rings_xy` extruded along Z from z0 to z1."""
    r0 = [(x, y, z0) for (x, y) in rings_xy]
    r1 = [(x, y, z1) for (x, y) in rings_xy]
    K.bm_loft(bm, [r0, r1], closed=True, cap_start=True, cap_end=True, color=color)


def transform_bm_gltf(bm, M):
    """Apply a 4x4 glTF-space matrix to every vertex of a bmesh in place."""
    for v in bm.verts:
        p = K.to_gltf(v.co)
        q = M @ p
        v.co = K.G(q.x, q.y, q.z)


def strata(p, freq=0.4, phase=0.0, wob=0.25):
    """Horizontal strata wave in [-1,1] for sedimentary / rock banding."""
    return math.sin(p[1] * freq + phase + wob * math.sin(p[0] * 0.23 + p[2] * 0.21))


def grime(p, n, c=None, f=5.0, amt=0.14):
    return (1.0 - amt * 0.5) + amt * vnoise(p, f)


def snow_top(p, n, base, snow_lo=0.45, snow_hi=0.85, snow_col=(0.97, 0.99, 1.02)):
    """Mix `base` toward bright snow on upward-facing normals."""
    s = smoothstep(snow_lo, snow_hi, n[1])
    return mix(base, snow_col, s)


# ===========================================================================
# 1. peak_lodge_gate  (The Peak / Mirror Tarn - alpine expedition gateway)
# ===========================================================================

def build_peak_lodge_gate():
    parts = []

    # ---- stone plinths + buttresses (stone) -------------------------------------------
    bm = K.new_bm()
    for sx in (-1.0, 1.0):
        cx = 28.5 * sx
        add_box(bm, (cx, 1.2, 0.0), (12.4, 4.2, 13.0), bevel=0.42, bevel_color=(0.86, 0.9, 0.96))
        add_box(bm, (cx, 5.3, 0.0), (10.2, 4.0, 11.0), bevel=0.34, bevel_color=(0.82, 0.86, 0.92))
        add_box(bm, (cx, 8.2, 0.0), (11.8, 1.1, 12.6), bevel=0.26, bevel_color=(0.88, 0.92, 0.98))
        # inner buttress block facing the corridor (unbeveled, saves tris)
        add_box(bm, (cx - sx * 5.7, 1.7, 0.0), (3.2, 4.8, 8.2), color=(0.86, 0.9, 0.96))
        # front/back buttress shoulders
        add_box(bm, (cx, 1.9, -7.2), (7.0, 4.6, 2.4), color=(0.86, 0.9, 0.96))
        add_box(bm, (cx, 1.9, 7.2), (7.0, 4.6, 2.4), color=(0.86, 0.9, 0.96))
    K.recalc(bm)

    def stone_col(p, n, c):
        tone = 0.80 + 0.22 * vnoise(p, 0.35) + 0.08 * strata(p, 0.9, 0.4, 0.5)
        base = mul((0.94, 0.96, 1.0), clamp(tone, 0.6, 1.0))
        base = snow_top(p, n, base, 0.42, 0.8)
        return mul(base, grime(p, n, f=1.4, amt=0.16))

    parts.append(K.finish_part("lodge_stone", bm, "stone", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=stone_col))

    # ---- timber gatehouse frames (timber) ---------------------------------------------
    bm = K.new_bm()
    for sx in (-1.0, 1.0):
        cx = 28.5 * sx
        # 4 corner posts
        for dx in (-4.0, 4.0):
            for dz in (-4.4, 4.4):
                add_box(bm, (cx + dx, 15.2, dz), (1.0, 13.0, 1.0), color=(0.95, 0.95, 0.95))
        # tie beams (front/back) at two levels
        for y in (13.2, 20.4):
            for dz in (-4.4, 4.4):
                add_box(bm, (cx, y, dz), (8.8, 0.72, 0.72), color=(0.9, 0.9, 0.9))
        # diagonal brace on the front face only
        add_beam(bm, (cx - 3.7, 13.5, -4.45), (cx, 19.9, -4.45), 0.62, 0.62, color=(0.86, 0.86, 0.86))
        # upper wall infill panels (front/back) - give the lanterns a wall
        for dz in (-4.86, 4.86):
            add_box(bm, (cx, 17.9, dz), (8.6, 6.2, 0.34), color=(0.72, 0.72, 0.74))
        # timber roof prism (gable ends become the gable wall)
        roof_ring = [(cx - 6.9, 21.25, 0.0), (cx + 6.9, 21.25, 0.0), (cx, 29.35, 0.0)]
        r0 = [(p[0], p[1], -7.0) for p in roof_ring]
        r1 = [(p[0], p[1], 7.0) for p in roof_ring]
        K.bm_loft(bm, [r0, r1], closed=True, cap_start=True, cap_end=True, color=(0.66, 0.64, 0.62))
        # bargeboards along eaves
        for dz in (-7.18, 7.18):
            add_box(bm, (cx, 21.45, dz), (14.2, 0.55, 0.42), color=(0.82, 0.8, 0.78))
    # ---- central bridging truss (timber) ----------------------------------------------
    add_box(bm, (0.0, 19.25, 0.0), (52.0, 1.45, 1.45), color=(0.86, 0.86, 0.86), bevel=0.14)
    add_box(bm, (0.0, 15.45, 0.0), (49.6, 0.62, 0.62), color=(0.84, 0.84, 0.84))
    # diagonals between chords (4 bays)
    for i, x in enumerate((-19.4, -6.5, 6.5, 19.4)):
        add_beam(bm, (x - 3.3, 15.7, 0.0), (x, 19.0, 0.0), 0.36, 0.36, color=(0.8, 0.8, 0.8))
    # knee braces from inner posts up to top chord
    for sx in (-1.0, 1.0):
        add_beam(bm, (sx * 24.4, 11.6, 0.0), (sx * 19.4, 18.9, 0.0), 0.7, 0.7, color=(0.88, 0.88, 0.88))
    # hanging central crest plaque (hex) + centre post
    hex_pts = []
    for k in range(6):
        a = 2.0 * math.pi * k / 6 + math.pi / 6.0
        hex_pts.append((2.1 * math.cos(a), 15.55 + 2.1 * math.sin(a)))
    add_box_prism_ring(bm, hex_pts, -0.32, 0.32, color=(0.82, 0.82, 0.84))
    add_box(bm, (0.0, 18.0, 0.0), (0.34, 2.2, 0.34), color=(0.8, 0.8, 0.8))
    K.recalc(bm)

    def timber_col(p, n, c):
        # grain streaks along verticals / noise, snow dusting on upward faces
        grain = 0.82 + 0.22 * vnoise((p[0] * 0.9, p[1] * 0.35, p[2] * 0.9), 2.4)
        base = mul(c, grain)
        base = snow_top(p, n, base, 0.55, 0.9, (0.86, 0.88, 0.92))
        return mul(base, 0.94 + 0.12 * hash3(p[0] * 0.6, p[1] * 1.7, p[2] * 0.6))

    parts.append(K.finish_part("lodge_timber", bm, "timber", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=timber_col))

    # ---- snow-laden pitched roofs (snowRoof) -----------------------------------------
    bm = K.new_bm()
    snow_prof = [(-7.15, 21.55), (0.0, 30.25), (7.15, 21.55), (6.95, 21.15), (0.0, 28.65), (-6.95, 21.15)]
    for sx in (-1.0, 1.0):
        cx = 28.5 * sx
        rings = []
        for dz, bulge in ((-7.4, 0.0), (-3.6, 0.55), (3.6, 0.55), (7.4, 0.0)):
            ring = []
            for (px, py) in snow_prof:
                # pillow the mid cross-section slightly upward
                lift = bulge * (0.25 + 0.75 * clamp((py - 21.0) / 8.6))
                ring.append((cx + px, py + lift, dz))
            rings.append(ring)
        K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True, color=(1.0, 1.0, 1.0))
    # snow strip on bridge top chord + lintel pads
    add_box(bm, (0.0, 20.2, 0.0), (38.0, 0.36, 1.65), color=(0.96, 0.98, 1.0))
    for sx in (-1.0, 1.0):
        cx = 28.5 * sx
        add_box(bm, (cx, 8.95, 0.0), (9.6, 0.34, 10.4), color=(0.94, 0.97, 1.0))
    K.recalc(bm)

    def snow_col(p, n, c):
        shade = 0.86 + 0.14 * clamp(n[1] * 0.5 + 0.5) + 0.06 * vnoise(p, 0.5)
        return mul(c, clamp(shade, 0.7, 1.0))

    parts.append(K.finish_part("lodge_snow", bm, "snowRoof", smooth=True, sharp_angle=60,
                               weighted=True, color_fn=snow_col))

    # ---- glowing windows + hanging lanterns (lantern) ---------------------------------
    bm = K.new_bm()
    # wall windows front/back (1 lit window per tower face) + diamond gable oculus
    for sx in (-1.0, 1.0):
        cx = 28.5 * sx
        for dz in (-5.06, 5.06):
            add_box(bm, (cx, 17.3, dz), (1.5, 2.0, 0.22), color=(1.0, 0.96, 0.88))
            add_box(bm, (cx, 24.5, dz), (1.15, 1.15, 0.2), color=(1.0, 0.92, 0.78), rot=R("Z", 45.0))
    # hanging lantern bodies under the bridge (3-band 6-gon lathe)
    lan_prof = [(0.0, 0.0), (0.34, 0.16), (0.40, 0.86), (0.0, 1.12)]
    for lx in (-16.0, -8.0, 8.0, 16.0):
        add_lathe_solid(bm, lan_prof, 6, origin=(lx, 17.1, 0.0), axis=(0.0, 1.0, 0.0), color=(1.0, 0.95, 0.86))
    # tiny warm strip under the crest
    add_box(bm, (0.0, 15.55, -0.42), (1.15, 1.15, 0.16), color=(1.0, 0.9, 0.72),
            rot=R("Z", 45.0))
    K.recalc(bm)

    def lantern_col(p, n, c):
        glow = 0.82 + 0.18 * clamp((p[1] - 15.0) / 6.0) + 0.06 * math.sin(p[0] * 1.7)
        return mul(c, clamp(glow, 0.7, 1.0))

    parts.append(K.finish_part("lodge_lanterns", bm, "lantern", smooth=True, sharp_angle=60,
                               weighted=True, color_fn=lantern_col))

    # ---- dark iron brackets / lantern caps / rope (dark) ------------------------------
    bm = K.new_bm()
    for lx in (-16.0, -8.0, 8.0, 16.0):
        add_box(bm, (lx, 18.28, 0.0), (0.9, 0.55, 0.9), color=(0.9, 0.9, 0.95))
    # tower eave brackets (iron straps on posts)
    for sx in (-1.0, 1.0):
        cx = 28.5 * sx
        for dz in (-4.4, 4.4):
            add_box(bm, (cx, 21.0, dz), (9.4, 0.34, 0.9), color=(0.82, 0.84, 0.9))
    # sagging pennant rope across the gateway (front side)
    rope = []
    for i in range(9):
        t = i / 8.0
        x = lerp(-24.4, 24.4, t)
        y = 17.0 - 2.5 * (1.0 - (2.0 * t - 1.0) ** 2)
        rope.append((x, y, -0.75))
    add_tube(bm, rope, 0.085, sides=4, color=(0.9, 0.9, 0.95))
    K.recalc(bm)

    parts.append(K.finish_part("lodge_iron", bm, "dark", smooth=True, sharp_angle=75,
                               weighted=True, color_fn=lambda p, n, c: mul(c, grime(p, n, f=2.5, amt=0.2))))

    # ---- pennants (warning orange) + canvas pennants ----------------------------------
    def pennant(bm, i, color):
        t = (i + 0.5) / 9.0
        x = lerp(-24.4, 24.4, t)
        y = 17.0 - 2.5 * (1.0 - (2.0 * t - 1.0) ** 2)
        w = 1.0
        add_tri_prism(bm, (x - w, y, -0.75), (x + w, y, -0.75), (x, y - 1.75, -0.75),
                      0.12, (0.0, 0.0, 1.0), color=color)

    bm = K.new_bm()
    for i in (1, 3, 5, 7):
        pennant(bm, i, (1.0, 0.92, 0.86))
    # warning diamond on crest plaque (front/back)
    for zz in (-0.45, 0.45):
        add_box(bm, (0.0, 15.55, zz), (1.15, 1.15, 0.12), color=(1.0, 0.95, 0.85), rot=R("Z", 45.0))
    K.recalc(bm)
    parts.append(K.finish_part("lodge_warning", bm, "warning", smooth=False, weighted=False,
                               color_fn=lambda p, n, c: mul(c, 0.86 + 0.14 * clamp(n[1] * 0.5 + 0.5))))

    bm = K.new_bm()
    for i in (0, 2, 4, 6, 8):
        pennant(bm, i, (1.0, 0.92, 0.84))
    # orange-ish festival banners hanging from centre chord
    for sx in (-2.9, 2.9):
        add_box(bm, (sx, 15.75, 0.0), (1.35, 3.5, 0.14), color=(0.95, 0.38, 0.18))
        add_box(bm, (sx, 16.8, 0.0), (1.35, 0.42, 0.17), color=(0.98, 0.9, 0.78))
    K.recalc(bm)
    parts.append(K.finish_part("lodge_banners", bm, "canvas", smooth=True, sharp_angle=30,
                               weighted=True, color_fn=lambda p, n, c: mul(c, 0.86 + 0.14 * vnoise(p, 0.8))))

    # ---- icicle fringe under the roof eaves (ice) ------------------------------------
    bm = K.new_bm()
    for sx in (-1.0, 1.0):
        cx = 28.5 * sx
        for i in range(8):
            fx = cx + lerp(-6.3, 6.3, i / 7.0)
            ln = 0.9 + 1.5 * hash3(i * 1.7 + sx, 3.0, 6.0)
            add_icicle(bm, (fx, 21.15, -7.25), (fx + 0.05, 21.15 - ln, -7.25), 0.16 + 0.08 * hash3(i, sx, 2.0),
                       sides=4, seed=i * 1.3 + sx)
    K.recalc(bm)
    parts.append(K.finish_part("lodge_icicles", bm, "ice", smooth=True, sharp_angle=100, weighted=True,
                               color_fn=lambda p, n, c: mul((0.72, 0.88, 1.0),
                                                            0.72 + 0.34 * clamp(n[0] * 0.3 + n[2] * 0.3 + 0.6))))
    return parts


# ===========================================================================
# 2. needle_spire  (Needle Ridge - jagged basalt needle obelisk)
# ===========================================================================

# levels: (y, radius, cx, cz, twist_deg)
NEEDLE_LEVELS = [
    (-0.8, 5.4, 0.00, 0.00, 0.0),
    (0.6, 4.7, 0.05, -0.05, 8.0),
    (4.6, 3.7, 0.20, -0.10, 18.0),
    (9.0, 3.35, -0.30, 0.05, 28.0),
    (13.2, 2.62, 0.42, 0.16, 38.0),
    (17.0, 2.42, 0.92, 0.08, 48.0),
    (21.0, 1.78, 0.52, -0.10, 58.0),
    (25.0, 1.66, -0.18, -0.22, 68.0),
    (29.0, 1.18, -0.82, -0.10, 78.0),
    (33.0, 0.98, -0.46, 0.14, 88.0),
    (37.4, 0.60, 0.20, 0.24, 98.0),
    (41.0, 0.40, 0.62, 0.18, 108.0),
    (43.2, 0.24, 0.86, 0.14, 118.0),
]
NEEDLE_TABLE = [(p[0], p[1], p[2], p[3]) for p in NEEDLE_LEVELS]


def needle_at(y):
    r, cx, cz = lerp_table3(NEEDLE_TABLE, y)
    return r, cx, cz


def lerp_table3(table, x):
    if x <= table[0][0]:
        return table[0][1:]
    if x >= table[-1][0]:
        return table[-1][1:]
    for i in range(len(table) - 1):
        x0, x1 = table[i][0], table[i + 1][0]
        if x0 <= x <= x1:
            t = (x - x0) / (x1 - x0) if x1 > x0 else 0.0
            return tuple(table[i][k] + (table[i + 1][k] - table[i][k]) * t for k in range(1, len(table[i])))
    return table[-1][1:]


def build_needle_spire():
    parts = []
    SIDES = 8

    # ---- main jagged basalt needle (stone, faceted) ------------------------------------
    bm = K.new_bm()
    cl = K._cl(bm)
    vrings = []
    for li, (y, r, cx, cz, tw) in enumerate(NEEDLE_LEVELS):
        ring = []
        for k in range(SIDES):
            a = math.radians(tw + 360.0 * k / SIDES)
            jr = 1.0 + 0.19 * (2.0 * hash3(li * 1.71, k * 2.13, 4.0) - 1.0)
            jy = 0.28 * (hash3(li * 0.91, k * 1.37, 9.0) - 0.5) if 0 < li < len(NEEDLE_LEVELS) - 1 else 0.0
            p = (cx + r * jr * math.cos(a), y + jy, cz + r * jr * math.sin(a))
            ring.append(bm.verts.new(G(*p)))
        vrings.append(ring)
    for i in range(len(vrings) - 1):
        a, b = vrings[i], vrings[i + 1]
        for k in range(SIDES):
            k2 = (k + 1) % SIDES
            K._new_face(bm, [a[k], a[k2], b[k2], b[k]], (1, 1, 1), cl)
    K._new_face(bm, list(reversed(vrings[0])), (1, 1, 1), cl)
    apex = bm.verts.new(G(0.95, 45.0, 0.10))
    for k in range(SIDES):
        k2 = (k + 1) % SIDES
        K._new_face(bm, [vrings[-1][k], vrings[-1][k2], apex], (1, 1, 1), cl)

    # secondary needle (leaning out right/back, clearly separate silhouette)
    SEC = [(-0.5, 2.6, 4.0, 1.3, 0.0), (3.5, 2.2, 4.5, 1.35, 15.0), (8.0, 1.75, 5.0, 1.45, 30.0),
           (13.0, 1.35, 5.5, 1.6, 45.0), (18.0, 0.9, 6.0, 1.72, 60.0), (22.0, 0.48, 6.35, 1.8, 75.0)]
    vr2 = []
    for li, (y, r, cx, cz, tw) in enumerate(SEC):
        ring = []
        for k in range(6):
            a = math.radians(tw + 60.0 * k)
            jr = 1.0 + 0.2 * (2.0 * hash3(li * 2.1 + 7.0, k * 1.7, 2.0) - 1.0)
            ring.append(bm.verts.new(G(cx + r * jr * math.cos(a), y, cz + r * jr * math.sin(a))))
        vr2.append(ring)
    for i in range(len(vr2) - 1):
        a, b = vr2[i], vr2[i + 1]
        for k in range(6):
            k2 = (k + 1) % 6
            K._new_face(bm, [a[k], a[k2], b[k2], b[k]], (0.92, 0.94, 0.98), cl)
    K._new_face(bm, list(reversed(vr2[0])), (0.9, 0.92, 0.96), cl)
    apex2 = bm.verts.new(G(6.58, 24.6, 1.86))
    for k in range(6):
        k2 = (k + 1) % 6
        K._new_face(bm, [vr2[-1][k], vr2[-1][k2], apex2], (0.95, 0.96, 1.0), cl)

    # third stub needle (left/front, clearly separate silhouette)
    ST3 = [(-0.4, 1.8, -3.7, -1.9, 0.0), (2.5, 1.45, -4.05, -2.0, 20.0),
           (6.0, 1.0, -4.45, -2.1, 40.0), (9.5, 0.62, -4.8, -2.2, 60.0)]
    vr3 = []
    for li, (y, r, cx, cz, tw) in enumerate(ST3):
        ring = []
        for k in range(6):
            a = math.radians(tw + 60.0 * k)
            jr = 1.0 + 0.2 * (2.0 * hash3(li * 1.9 + 3.0, k * 2.3, 6.0) - 1.0)
            ring.append(bm.verts.new(G(cx + r * jr * math.cos(a), y, cz + r * jr * math.sin(a))))
        vr3.append(ring)
    for i in range(len(vr3) - 1):
        a, b = vr3[i], vr3[i + 1]
        for k in range(6):
            k2 = (k + 1) % 6
            K._new_face(bm, [a[k], a[k2], b[k2], b[k]], (0.86, 0.88, 0.94), cl)
    K._new_face(bm, list(reversed(vr3[0])), (0.84, 0.86, 0.92), cl)
    apex3 = bm.verts.new(G(-5.08, 12.9, -2.26))
    for k in range(6):
        k2 = (k + 1) % 6
        K._new_face(bm, [vr3[-1][k], vr3[-1][k2], apex3], (0.9, 0.92, 0.97), cl)

    # base boulders
    add_rock(bm, (3.6, 0.4, -2.1), 2.7, 2.6, 2.4, sides=4, seed=1.3)
    add_rock(bm, (-2.6, 0.2, 2.5), 2.4, 2.1, 2.5, sides=4, seed=2.7)
    add_rock(bm, (0.4, 0.1, 4.0), 2.4, 1.8, 2.0, sides=4, seed=4.1)
    K.recalc(bm)

    def basalt_col(p, n, c):
        # dark charcoal-blue basalt with cold strata, sparse snow dusting on upward ledges
        tone = 0.62 + 0.34 * strata(p, 0.85, 0.3, 0.7) ** 2
        base = mul((0.48, 0.52, 0.64), clamp(tone, 0.38, 1.0))
        base = mul(base, 0.78 + 0.26 * vnoise(p, 0.42))
        # snow only on near-horizontal top faces
        base = snow_top(p, n, base, 0.58, 0.88, (0.92, 0.95, 1.0))
        # warm sunlit faces on one side, cold shadow on the other
        l = (0.45, 0.35, -0.82)
        ndl = clamp(n[0] * l[0] + n[1] * l[1] + n[2] * l[2])
        base = mix(mul(base, (0.62, 0.7, 0.86)), mul(base, (1.08, 1.0, 0.96)), 0.35 + 0.62 * ndl)
        # light snow/frost streak on the upper third near the summit
        summit = smoothstep(30.0, 43.0, p[1]) * smoothstep(0.0, 0.6, n[1] + 0.35)
        base = mix(base, (0.82, 0.86, 0.94), summit * 0.55)
        return mul(base, 0.9 + 0.16 * hash3(p[0] * 1.1, p[1] * 0.9, p[2] * 1.1))

    parts.append(K.finish_part("needle_body", bm, "stone", smooth=True, sharp_angle=38,
                               weighted=True, color_fn=basalt_col))

    # ---- snow ledges, caps & icicles (snowRoof) ---------------------------------------
    bm = K.new_bm()
    # main ledges (two tiers) as faceted snow discs hugging the needle
    for (y0, thick, extra, twist0) in ((10.6, 0.95, 1.55, 0.22), (22.6, 0.9, 1.35, 0.5)):
        r, cx, cz = needle_at(y0)
        r_out = r + extra
        ring_b = []
        for k in range(SIDES):
            a = twist0 + 2.0 * math.pi * k / SIDES
            jr = 1.0 + 0.16 * (2.0 * hash3(y0, k * 1.3, 7.0) - 1.0)
            ring_b.append((cx + (r_out * 0.96) * jr * math.cos(a), y0 - 0.15, cz + (r_out * 0.96) * jr * math.sin(a)))
        ring_t = [(cx + (x - cx) * 0.70, y0 + thick + 0.12 * (hash3(idx, y0, 1.0) - 0.5),
                   cz + (z - cz) * 0.70) for idx, (x, _, z) in enumerate(ring_b)]
        K.bm_loft(bm, [ring_b, ring_t], closed=True, cap_start=True, cap_end=True)
    # snow caps on the two secondary tips (small faceted caps)
    for (tipx, tipy, tipz, rad) in ((6.05, 22.7, 1.82, 1.25), (-4.65, 9.95, -2.18, 0.95)):
        K.bm_loft(bm, [
            [(tipx + rad * math.cos(a), tipy - 0.55, tipz + rad * math.sin(a))
             for a in [2 * math.pi * k / 6 for k in range(6)]],
            [(tipx + rad * 0.28 * math.cos(a), tipy + 0.62, tipz + rad * 0.28 * math.sin(a))
             for a in [2 * math.pi * k / 6 + 0.3 for k in range(6)]],
        ], closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def snow_col(p, n, c):
        shade = 0.78 + 0.22 * clamp(n[1] * 0.55 + 0.55) + 0.08 * vnoise(p, 0.6)
        return mul((0.97, 0.99, 1.02), clamp(shade, 0.62, 1.0))

    parts.append(K.finish_part("needle_snow", bm, "snowRoof", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=snow_col))

    # ---- icicle fringe under ledges (ice) ---------------------------------------------
    bm = K.new_bm()
    for (y0, count, seed) in ((10.4, 7, 1.0), (22.4, 5, 2.0)):
        r, cx, cz = needle_at(y0)
        for i in range(count):
            a = 2.0 * math.pi * i / count + 0.35 + seed * 0.2
            if i % 2:
                a += 0.22
            rr = r + 1.15 + 0.3 * hash3(seed, i * 1.3, 4.0)
            ln = 1.2 + 1.9 * hash3(seed + 2.0, i * 1.9, 5.0)
            b = (cx + rr * math.cos(a), y0 - 0.1, cz + rr * math.sin(a))
            add_icicle(bm, b, (b[0] + 0.06, b[1] - ln, b[2] - 0.05), 0.2 + 0.08 * hash3(i, seed, 1.0),
                       sides=4, seed=i + seed)
    K.recalc(bm)
    parts.append(K.finish_part("needle_icicles", bm, "ice", smooth=True, sharp_angle=100,
                               weighted=True,
                               color_fn=lambda p, n, c: mul((0.7, 0.88, 1.0), 0.72 + 0.36 * clamp(n[0] * 0.4 + n[2] * 0.3 + 0.6))))

    # ---- iron climbing rings + pegs (metal) -------------------------------------------
    bm = K.new_bm()
    for i, y in enumerate((8.0, 15.4, 23.0, 31.0)):
        r, cx, cz = needle_at(y)
        zc = cz - r * 0.9 - 0.5
        add_torus(bm, (cx, y, zc), (0.0, 0.0, 1.0), 0.98 + 0.12 * (i % 2), 0.15, n_major=7, n_minor=3,
                  color=(1.0, 0.96, 0.9))
        # single iron mounting peg from rock face into the ring
        add_beam(bm, (cx, y, cz - r * 0.72), (cx, y, zc + 0.7), 0.26, 0.26, color=(0.82, 0.82, 0.86))
    K.recalc(bm)
    parts.append(K.finish_part("needle_rings", bm, "metal", smooth=True, sharp_angle=80,
                               weighted=True, color_fn=lambda p, n, c: mul(c, 0.8 + 0.2 * vnoise(p, 1.1))))

    # ---- warning beacon on the tip (warning orange) + steel cage ----------------------
    bm = K.new_bm()
    add_crystal(bm, (0.86, 41.9, 0.16), (0.92, 45.4, 0.10), 0.62, sides=6, color=(1.0, 0.96, 0.9),
                profile=((0.0, 0.42), (0.32, 1.0), (0.62, 0.72)), seed=3.0)
    K.recalc(bm)
    parts.append(K.finish_part("needle_beacon", bm, "warning", flat=True, weighted=False,
                               color_fn=lambda p, n, c: mul(c, 0.78 + 0.24 * clamp((p[1] - 42.0) / 3.4))))

    bm = K.new_bm()
    add_lathe_solid(bm, [(0.0, 41.55), (0.58, 41.65), (0.36, 42.3), (0.0, 42.35)],
                    6, origin=(0.86, 0.0, 0.16), axis=(0.0, 1.0, 0.0), color=(0.9, 0.9, 0.95))
    # 3 beacon cage prongs
    for k in range(3):
        a = 2.0 * math.pi * k / 3 + 0.4
        px, pz = 0.86 + 0.72 * math.cos(a), 0.16 + 0.72 * math.sin(a)
        add_beam(bm, (px, 41.9, pz), (0.88 + 0.34 * math.cos(a), 44.7, 0.14 + 0.34 * math.sin(a)),
                 0.13, 0.13, color=(0.86, 0.88, 0.94))
    K.recalc(bm)
    parts.append(K.finish_part("needle_beacon_cage", bm, "dark", smooth=True, sharp_angle=75,
                               weighted=True, color_fn=lambda p, n, c: mul(c, 0.86 + 0.18 * vnoise(p, 1.2))))
    return parts


# ===========================================================================
# 3. giant_ribcage  (Hollow Giant - colossal petrified ribcage tunnel arch)
# ===========================================================================

def build_giant_ribcage():
    parts = []
    RIB_Z = (-11.0, -5.5, 0.0, 5.5, 11.0)
    FOOT_X = 42.5
    RIB_STEPS = 7

    def rib_path(side, z0, steps=RIB_STEPS, t0=0.0, t1=1.0):
        pts = []
        for i in range(steps):
            t = lerp(t0, t1, i / (steps - 1))
            ang = t * math.radians(87.0)
            x = side * FOOT_X * math.cos(ang)
            y = -1.2 + 52.2 * (math.sin(ang) ** 0.84)
            # ribs curve slightly forward/back in z for organic ribcage feel
            z = z0 + 1.2 * math.sin(math.pi * t) * (1.0 if z0 <= 0 else -1.0) * 0.5
            pts.append((x, y, z))
        return pts

    # ---- petrified ribs (bone, faceted/smooth weighted) --------------------------------
    bm = K.new_bm()
    for z0 in RIB_Z:
        for side in (-1.0, 1.0):
            path = rib_path(side, z0, RIB_STEPS)
            add_sweep_xy(
                bm, path,
                half_w=lambda t: lerp(2.8, 1.3, t ** 0.85) * (1.0 + 0.10 * math.sin(t * 9.0 + z0)),
                half_d=lambda t: lerp(1.5, 0.82, t),
                sides=6, color=(1.0, 1.0, 1.0), p_exp=0.86, phase=0.26, cap=True,
            )
    # vertebrae knuckles at rib feet (same bone mesh, painted darker)
    for z0 in RIB_Z:
        for side in (-1.0, 1.0):
            add_rock(bm, (side * (FOOT_X - 0.6), 1.3, z0), 4.1, 4.2, 2.7, sides=5, seed=z0 * 0.7 + side * 2.0,
                     shape=((0.0, 0.78), (0.45, 1.0), (1.0, 0.55)))
    # spine core along Z (draped between rib tops)
    spine_path = [(0.0, 52.4 - 1.5 * math.cos(z * 0.14), z) for z in (-13.4, -8.9, -4.4, 0.0, 4.4, 8.9, 13.4)]
    add_tube(bm, spine_path, [1.55, 2.15, 2.35, 2.45, 2.35, 2.15, 1.55], sides=6, color=(0.94, 0.92, 0.86))
    # dorsal vertebra blocks + upward spines along the spine
    for i, z in enumerate((-10.6, -7.1, -3.5, 0.0, 3.5, 7.1, 10.6)):
        sy = 52.0 - 1.5 * math.cos(z * 0.14)
        add_rock(bm, (0.0, sy + 1.3, z), 2.6, 2.8, 1.75, sides=5, seed=7.0 + i * 1.3,
                 shape=((0.12, 0.84), (0.9, 1.0)))
        tip = (0.35 * math.sin(i * 1.7), sy + 5.6 + 0.8 * math.cos(i * 1.3), z + 0.5 * math.cos(i * 1.1))
        add_icicle(bm, (0.0, sy + 2.1, z), tip, 1.15, sides=4, seed=i * 0.9, jitter=0.18)
    K.recalc(bm)

    def bone_col(p, n, c):
        x, y, z = p
        # weathered fossil bone: warm tan-grey with dark mossy lower growth,
        # crevice striations and snow/frost on upward ridges
        ivory = (0.76, 0.72, 0.6)
        mol = 0.5 + 0.5 * math.sin(x * 0.21 + y * 0.33 + z * 0.17 + 2.0 * math.sin(z * 0.4))
        moss_mask = clamp(0.7 * (1.0 - smoothstep(2.0, 28.0, y)) + 0.36 * mol + 0.26 * clamp(-n[1]))
        base = mix(ivory, (0.26, 0.42, 0.2), moss_mask * 0.86)
        # bone striations / age streaks along the arch
        stri = 0.72 + 0.28 * math.sin(y * 0.72 + x * 0.27 + 1.7 * math.sin(z * 0.55))
        age = 0.74 + 0.26 * vnoise((x * 0.11, y * 0.15, z * 0.14), 2.4)
        base = mul(base, clamp(stri * age, 0.38, 1.0))
        # snow crust on upward faces
        base = snow_top(p, n, base, 0.46, 0.86, (0.95, 0.97, 1.02))
        # warm key / cool shadow + underside occlusion
        l = (0.38, 0.62, -0.55)
        ndl = clamp(n[0] * l[0] + n[1] * l[1] + n[2] * l[2] * 0.4 + 0.5)
        base = mul(base, 0.62 + 0.44 * ndl + 0.2 * clamp(n[1] * 0.5 + 0.5))
        return mul(base, 0.88 + 0.2 * hash3(x * 0.5, y * 0.5, z * 0.5))

    parts.append(K.finish_part("ribcage_bone", bm, "bone", smooth=True, sharp_angle=42,
                               weighted=True, color_fn=bone_col))  # weathered fossil bone

    # ---- snow ridges along spine and upper rib crests (snowRoof) ----------------------
    bm = K.new_bm()
    # spine snow blanket
    rings = []
    for z in (-13.2, -8.8, -4.4, 0.0, 4.4, 8.8, 13.2):
        sy = 54.7 - 1.5 * math.cos(z * 0.14)
        w = 2.15 - 0.15 * abs(z) / 13.2
        rings.append([(-w, sy - 0.5, z), (-w * 0.82, sy + 0.55, z), (0.0, sy + 1.05, z),
                      (w * 0.82, sy + 0.55, z), (w, sy - 0.5, z), (0.0, sy - 0.7, z)])
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    # snow caps along the top of each rib pair (upper half of rib, wider than the blade)
    for z0 in RIB_Z:
        for side in (-1.0, 1.0):
            path = rib_path(side, z0, 4, t0=0.44, t1=0.985)
            add_sweep_xy(bm, path, half_w=lambda t: lerp(1.55, 0.95, t), half_d=0.56,
                         sides=4, color=(1.0, 1.0, 1.0), p_exp=0.9, phase=0.42, cap=True)
    K.recalc(bm)
    parts.append(K.finish_part("ribcage_snow", bm, "snowRoof", smooth=True, sharp_angle=80,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.82 + 0.2 * clamp(n[1] * 0.6 + 0.5) + 0.05 * vnoise(p, 0.5))))

    # ---- hanging icicles under ribs and spine (ice) -----------------------------------
    bm = K.new_bm()
    for ri, z0 in enumerate(RIB_Z):
        for side in (-1.0, 1.0):
            r, cx, cz = 0.0, 0.0, 0.0
            for si, t in enumerate((0.34, 0.55, 0.76)):
                ang = t * math.radians(87.0)
                x = side * FOOT_X * math.cos(ang)
                y = -1.2 + 52.2 * (math.sin(ang) ** 0.84)
                z = z0
                # icicle hangs from underside of rib (in-plane normal shifts it inward)
                off = 0.9 + 0.5 * hash3(ri * 1.3 + si, z0, side + 4.0)
                base = (x - side * off * 0.7, y - 2.0 - 0.4 * (si % 2), z + 0.5 * (si - 1.5))
                ln = 1.6 + 3.2 * hash3(ri * 2.1 + 1.0, si * 1.7 + 0.5, side + 9.0)
                add_icicle(bm, base, (base[0], base[1] - ln, base[2]),
                           0.42 + 0.25 * hash3(ri, si + side, 3.0), sides=4, seed=ri * 1.7 + si + side)
    # icicles under the spine centre
    for i, z in enumerate((-10.2, -5.6, -1.0, 3.6, 8.4)):
        sy = 50.0 - 1.5 * math.cos(z * 0.14)
        ln = 2.0 + 2.6 * hash3(i * 1.9, z, 8.0)
        add_icicle(bm, (0.8 * math.sin(i * 1.4), sy, z), (0.8 * math.sin(i * 1.4) + 0.1, sy - ln, z + 0.2),
                   0.55, sides=4, seed=i * 2.2)
    K.recalc(bm)
    parts.append(K.finish_part("ribcage_icicles", bm, "ice", smooth=True, sharp_angle=100,
                               weighted=True,
                               color_fn=lambda p, n, c: mul((0.68, 0.86, 1.0),
                                                            0.7 + 0.38 * clamp(n[0] * 0.3 + n[1] * 0.2 + n[2] * 0.3 + 0.55))))
    return parts


# ===========================================================================
# 4. red_obelisk  (Redhorn - carved red-sandstone monolith)
# ===========================================================================

def oct_ring(cx, y, cz, r, phase=math.radians(22.5), sides=8, jitter=0.0, seed=0.0):
    pts = []
    for k in range(sides):
        a = phase + 2.0 * math.pi * k / sides
        rr = r * (1.0 + jitter * (2.0 * hash3(seed, k * 1.7, 4.0) - 1.0))
        pts.append((cx + rr * math.cos(a), y, cz + rr * math.sin(a)))
    return pts


def build_red_obelisk():
    parts = []
    SHAFT = [
        (6.9, 6.25, 0.0), (10.3, 5.80, 0.0), (10.9, 5.98, 0.0), (12.9, 5.98, 0.0),
        (13.5, 5.28, 0.0), (19.8, 4.72, 0.0), (20.4, 5.05, 0.0), (22.6, 5.05, 0.0),
        (23.2, 4.42, 0.0), (29.6, 3.95, 0.0), (30.2, 4.28, 0.0), (32.4, 4.28, 0.0),
        (33.0, 3.72, 0.0), (38.4, 3.32, 0.0), (39.0, 3.62, 0.0), (40.5, 3.58, 0.0),
        (41.2, 3.05, 0.0),
    ]
    RUNE_BANDS = ((11.9, 1.5), (21.5, 1.45), (31.3, 1.4), (39.8, 1.2))

    # ---- terraced base + shaft + capital (redRock) ------------------------------------
    bm = K.new_bm()
    for (y0, y1, r0, r1, seed) in ((-0.4, 2.6, 12.4, 11.8, 1.0), (2.4, 4.9, 9.9, 9.3, 2.0),
                                   (4.7, 7.0, 7.8, 7.2, 3.0)):
        K.bm_loft(bm, [oct_ring(0.0, y0, 0.0, r0, jitter=0.02, seed=seed),
                       oct_ring(0.0, y1, 0.0, r1, jitter=0.025, seed=seed + 5.0)],
                  closed=True, cap_start=True, cap_end=True)
    rings = [oct_ring(0.0, y, 0.0, r, jitter=0.018, seed=y * 0.7) for (y, r, _) in SHAFT]
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    for (y0, y1, r0, r1) in ((41.0, 41.7, 3.1, 4.55), (41.7, 43.1, 4.55, 4.85), (43.1, 43.5, 4.85, 4.15)):
        K.bm_loft(bm, [oct_ring(0.0, y0, 0.0, r0, jitter=0.015, seed=y0),
                       oct_ring(0.0, y1, 0.0, r1, jitter=0.015, seed=y1 + 2.0)],
                  closed=True, cap_start=True, cap_end=True)
    # collar under crystal
    K.bm_loft(bm, [oct_ring(0.0, 43.4, 0.0, 2.6), oct_ring(0.0, 44.2, 0.0, 2.85),
                   oct_ring(0.0, 44.6, 0.0, 2.3)], closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def redrock_col(p, n, c):
        x, y, z = p
        band = 0.5 + 0.5 * strata(p, 0.52, 0.6, 0.55)
        deep = (0.66, 0.5, 0.44)
        ochre = (1.0, 0.92, 0.76)
        base = mix(deep, ochre, band * 0.82)
        # carved-petroglyph collars darker, with glyph-like dashes
        for (yr, _h) in RUNE_BANDS:
            if abs(y - yr) <= _h * 0.5 + 0.75:
                ang = math.atan2(z, x)
                dash = 0.72 + 0.28 * smoothstep(0.1, 0.6, 0.5 + 0.5 * math.sin(ang * 16.0 + y * 1.5))
                base = mix(base, (0.54, 0.4, 0.34), 0.58)
                base = mul(base, dash)
        base = mul(base, 0.86 + 0.2 * vnoise(p, 0.28))
        base = snow_top(p, n, base, 0.62, 0.95, (0.96, 0.9, 0.82))
        l = (0.45, 0.55, -0.6)
        ndl = clamp(n[0] * l[0] + n[1] * l[1] + n[2] * l[2] + 0.5)
        return mul(base, 0.82 + 0.26 * ndl)

    parts.append(K.finish_part("obelisk_rock", bm, "redRock", smooth=True, sharp_angle=52,
                               weighted=True, color_fn=redrock_col))

    # ---- 4 stone claw prongs cradling crystal (redRock) -------------------------------
    bm = K.new_bm()
    for k in range(4):
        a = math.radians(45.0 + 90.0 * k)
        ca, sa = math.cos(a), math.sin(a)
        p0 = (4.2 * ca, 42.0, 4.2 * sa)
        p1 = (3.65 * ca, 45.3, 3.65 * sa)
        p2 = (2.35 * ca, 47.2, 2.35 * sa)
        add_tube(bm, [p0, p1, p2], [1.08, 0.86, 0.42], sides=4, color=(0.9, 0.82, 0.78))
    K.recalc(bm)
    parts.append(K.finish_part("obelisk_claws", bm, "redRock", smooth=True, sharp_angle=100,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(mix((0.86, 0.76, 0.7), (1.0, 0.94, 0.84),
                                                               clamp(n[1] * 0.5 + 0.5)), 0.9 + 0.14 * vnoise(p, 0.6))))

    # ---- glowing rune inlays on the petroglyph bands (lantern) ------------------------
    FACE_DIRS = ((0.0, -1.0), (1.0, 0.0), (0.0, 1.0), (-1.0, 0.0))
    def face_radius(y, face_i):
        # collar face distance along axis for octagon radius r at height y (approx)
        for i in range(len(SHAFT) - 1):
            y0, r0, _ = SHAFT[i]
            y1, r1, _ = SHAFT[i + 1]
            if y0 <= y <= y1:
                t = (y - y0) / (y1 - y0) if y1 > y0 else 0.0
                r = lerp(r0, r1, t)
                return r * math.cos(math.radians(22.5))
        return 3.0

    bm = K.new_bm()
    # rune tiles on four petroglyph bands per face (thin axis rotated to face outward)
    for (yc, hh) in RUNE_BANDS:
        for (dx, dz) in FACE_DIRS:
            rr = face_radius(yc, 0) + 0.08
            cx, cz = dx * rr, dz * rr
            rot = R("Y", math.degrees(math.atan2(dx, dz)))
            tx, tz = dz, -dx  # tangential direction along the face
            # main rune lozenge (diamond) + flanking bar
            add_box(bm, (cx, yc, cz), (0.68, 0.68, 0.32), color=(1.0, 0.95, 0.82),
                    rot=rot @ R("Z", 45.0))
            add_box(bm, (cx + tx * 1.15, yc - hh * 0.12, cz + tz * 1.15), (0.38, hh * 0.82, 0.3),
                    color=(0.92, 0.82, 0.66), rot=rot)
    K.recalc(bm)
    parts.append(K.finish_part("obelisk_runes", bm, "lantern", smooth=False, weighted=False,
                               color_fn=lambda p, n, c: mul(c, 0.82 + 0.18 * clamp((p[1] - 8.0) / 34.0))))

    # ---- crown crystal + side crystals (lantern, faceted) -----------------------------
    bm = K.new_bm()
    add_crystal(bm, (0.0, 44.4, 0.0), (0.35, 50.4, -0.2), 2.45, sides=6,
                color=(1.0, 0.96, 0.88), profile=((0.0, 0.46), (0.30, 1.0), (0.62, 0.86), (0.84, 0.42)),
                seed=2.0, phase=0.4)
    for k in range(4):
        a = math.radians(45.0 + 90.0 * k)
        ca, sa = math.cos(a), math.sin(a)
        bx, bz = 2.55 * ca, 2.55 * sa
        add_crystal(bm, (bx, 44.6, bz), (bx * 1.85 + 0.15 * ca, 48.6 - 0.5 * (k % 2), bz * 1.85),
                    1.0, sides=4, color=(0.96, 0.88, 0.78), seed=4.0 + k, phase=0.3)
    K.recalc(bm)
    parts.append(K.finish_part("obelisk_crystal", bm, "lantern", flat=True, weighted=False,
                               color_fn=lambda p, n, c: mul(mix((1.0, 0.82, 0.55), (0.96, 0.74, 0.42),
                                                               clamp((p[1] - 44.4) / 5.8)),
                                                            0.58 + 0.3 * clamp(n[1] * 0.45 + 0.55)
                                                            + 0.12 * clamp((p[1] - 44.4) / 5.8))))

    # ---- warning-orange rune accents on the base terrace (warning) --------------------
    bm = K.new_bm()
    for (dx, dz) in FACE_DIRS:
        rr = 12.07 * math.cos(math.radians(22.5)) + 0.08
        yc = 1.25
        cx, cz = dx * rr, dz * rr
        rot = R("Y", math.degrees(math.atan2(dx, dz)))
        tx, tz = dz, -dx
        # three stepped stair glyph bars facing outward (2 bars to hold budget)
        for j, off in enumerate((-1.35, 1.35)):
            hh = 1.45 if j == 1 else 1.15
            add_box(bm, (cx + tx * off, yc, cz + tz * off), (0.55, hh, 0.34),
                    color=(1.0, 0.92, 0.82), rot=rot)
    K.recalc(bm)
    parts.append(K.finish_part("obelisk_base_runes", bm, "warning", smooth=False, weighted=False,
                               color_fn=lambda p, n, c: mul(c, 0.85 + 0.15 * clamp(n[0] * 0.3 + n[2] * 0.3 + 0.6))))
    return parts


# ===========================================================================
# 5. storm_belltower  (Gale Pass - Weeping Wall storm bell / weather tower)
# ===========================================================================

def build_storm_belltower():
    parts = []

    # ---- rock plinth + tower shaft (stone) --------------------------------------------
    bm = K.new_bm()
    SIDES = 8
    PLINTH = [(-1.0, 7.4, 0.0), (2.0, 7.0, 4.0), (4.6, 5.6, 10.0), (6.2, 5.2, 16.0)]
    rings = []
    for li, (y, r, tw) in enumerate(PLINTH):
        ring = []
        for k in range(SIDES):
            a = math.radians(tw + 360.0 * k / SIDES)
            jr = 1.0 + 0.14 * (2.0 * hash3(li * 1.7, k * 2.3, 4.0) - 1.0)
            ring.append((r * jr * math.cos(a), y, r * jr * math.sin(a)))
        rings.append(ring)
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    # tower shaft (octagonal, slight taper) y=5.8..22.2
    SHAFT = [(5.8, 4.45, 0.0), (9.5, 4.15, 4.0), (13.8, 3.8, 8.0), (18.0, 3.45, 12.0),
             (22.0, 3.15, 16.0)]
    rings = []
    for li, (y, r, tw) in enumerate(SHAFT):
        ring = []
        for k in range(SIDES):
            a = math.radians(tw) + 2.0 * math.pi * k / SIDES
            ring.append((r * math.cos(a), y, r * math.sin(a)))
        rings.append(ring)
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def stone_col(p, n, c):
        tone = 0.72 + 0.24 * vnoise(p, 0.32) + 0.1 * strata(p, 0.9, 0.2, 0.7)
        base = mul((0.86, 0.9, 0.97), clamp(tone, 0.5, 1.0))
        base = snow_top(p, n, base, 0.4, 0.78)
        return mul(base, 0.92 + 0.12 * hash3(p[0] * 0.7, p[1] * 1.1, p[2] * 0.7))

    parts.append(K.finish_part("tower_stone", bm, "stone", smooth=True, sharp_angle=52,
                               weighted=True, color_fn=stone_col))

    # ---- weathered iron belts, roof, vane, chains (steel + dark) ----------------------
    # steel: belts, roof spire, eave slabs, belfry frame, chains, vane arms
    bm = K.new_bm()
    # 2 iron belts around the shaft
    for (y, r_shaft) in ((9.6, 4.15), (18.3, 3.42)):
        add_lathe_solid(bm, [(0.0, y - 0.38), (r_shaft + 0.36, y - 0.36), (r_shaft + 0.42, y),
                             (r_shaft + 0.36, y + 0.36), (0.0, y + 0.38)],
                        SIDES, origin=(0.0, 0.0, 0.0), axis=(0.0, 1.0, 0.0), color=(0.82, 0.86, 0.92),
                        spin=4.0)
    # 4 vertical iron buttress ribs on the shaft diagonals
    for k in range(4):
        a = math.radians(45.0 + 90.0 * k)
        ca, sa = math.cos(a), math.sin(a)
        add_beam(bm, (4.55 * ca, 5.8, 4.55 * sa), (3.15 * ca, 22.2, 3.15 * sa), 0.62, 0.42,
                 color=(0.78, 0.82, 0.88))
    # belfry frame: 4 posts + bottom deck + top plate + mid rails
    for k in range(4):
        a = math.radians(45.0 + 90.0 * k)
        px, pz = 3.0 * math.cos(a), 3.0 * math.sin(a)
        add_box(bm, (px, 26.7, pz), (0.72, 9.0, 0.72), color=(0.72, 0.76, 0.82))
        # diagonal bracing from shaft shoulder up to belfry post foot (front/back only)
        if k < 2:
            add_beam(bm, (3.25 * math.cos(a), 21.9, 3.25 * math.sin(a)), (px, 23.2, pz), 0.4, 0.4,
                     color=(0.74, 0.78, 0.84))
    add_box(bm, (0.0, 22.45, 0.0), (7.6, 0.55, 7.6), color=(0.66, 0.62, 0.58))
    add_box(bm, (0.0, 30.75, 0.0), (7.9, 0.6, 7.9), color=(0.7, 0.74, 0.8))
    # steep octagonal iron spire roof
    ROOF = [(31.0, 5.05), (32.6, 4.2), (34.4, 2.35), (35.6, 0.72)]
    rrings = [oct_ring(0.0, y, 0.0, r, phase=math.radians(22.5), jitter=0.03, seed=y) for (y, r) in ROOF]
    K.bm_loft(bm, rrings, closed=True, cap_start=True, cap_end=True)
    # eave slab under the roof rim
    add_lathe_solid(bm, [(0.0, 30.6), (5.45, 30.62), (5.45, 31.05), (0.0, 31.1)],
                    SIDES, origin=(0.0, 0.0, 0.0), axis=(0.0, 1.0, 0.0), color=(0.62, 0.68, 0.78),
                    spin=22.5)
    # weather vane: rod + cardinal cross + arrow shaft + arrowhead + fin (as steel)
    add_tube(bm, [(0.0, 35.2, 0.0), (0.0, 38.35, 0.0)], 0.16, sides=4, color=(0.82, 0.86, 0.92))
    # cardinal cross arms along X and Z at y=36.9
    add_beam(bm, (-2.6, 36.9, 0.0), (2.6, 36.9, 0.0), 0.18, 0.24, color=(0.78, 0.82, 0.9))
    add_beam(bm, (0.0, 36.9, -2.6), (0.0, 36.9, 2.6), 0.18, 0.24, color=(0.78, 0.82, 0.9))
    # arrow shaft pointing -Z at y=37.75; arrowhead + tail fins
    add_beam(bm, (0.0, 37.75, -3.4), (0.0, 37.75, 3.4), 0.22, 0.28, color=(0.86, 0.9, 0.96))
    # arrowhead as a thin box wedge (two boxes angled) + horizontal flat arrowhead cone
    add_crystal(bm, (0.0, 37.75, -3.2), (0.0, 37.75, -4.6), 0.72, sides=4, color=(0.9, 0.94, 1.0),
                profile=((0.0, 1.0),), phase=math.pi / 4.0, jitter=0.0)
    add_box(bm, (0.0, 37.75, 4.7), (1.3, 0.16, 2.0), color=(0.82, 0.86, 0.94))
    # small finial collar at rod top
    add_lathe_solid(bm, [(0.0, 38.25), (0.42, 38.3), (0.3, 38.72), (0.0, 38.95)],
                    6, origin=(0.0, 0.0, 0.0), axis=(0.0, 1.0, 0.0), color=(0.86, 0.9, 0.96))
    K.recalc(bm)

    def steel_col(p, n, c):
        x, y, z = p
        if y > 35.4:
            base = mix((0.72, 0.78, 0.9), (0.95, 0.98, 1.0), clamp(n[1] * 0.5 + 0.5))
        elif y > 30.3:
            # dark slate-blue iron roof with rusted edges (snow cap lives in snowRoof)
            base = mix((0.34, 0.4, 0.54), (0.58, 0.54, 0.52), clamp(vnoise(p, 0.5) * 1.1))
            base = snow_top(p, n, base, 0.62, 0.95, (0.92, 0.95, 1.0))
        else:
            base = mix((0.62, 0.68, 0.78), (0.86, 0.7, 0.55), 0.34 * vnoise(p, 0.7))
        return mul(base, 0.88 + 0.16 * vnoise(p, 1.2))

    parts.append(K.finish_part("tower_steel", bm, "steel", smooth=True, sharp_angle=42,
                               weighted=True, color_fn=steel_col))

    # ---- giant bronze bell + clapper (metal) ------------------------------------------
    bm = K.new_bm()
    BELL = [(0.0, 28.9), (0.46, 28.45), (0.86, 26.4), (1.55, 24.4), (2.3, 22.95),
            (2.34, 22.4), (1.9, 22.35), (0.0, 23.0)]
    add_lathe_solid(bm, BELL, 8, origin=(0.0, 0.0, 0.0), axis=(0.0, 1.0, 0.0),
                    color=(1.0, 0.82, 0.5))
    # yoke beam across the belfry + bell hanger
    add_box(bm, (0.0, 29.25, 0.0), (5.6, 0.55, 0.62), color=(0.86, 0.82, 0.76))
    K.recalc(bm)

    def bell_col(p, n, c):
        # bronze patina: greenish verdigris in crevices/low faces, bright rim highlights
        pat = clamp(vnoise((p[0] * 0.9, p[1] * 0.7, p[2] * 0.9), 2.0) * 0.5 + 0.42 * (1.0 - smoothstep(22.4, 23.6, p[1])))
        base = mix(c, (0.5, 0.82, 0.68), pat * 0.5)
        return mul(base, 0.86 + 0.2 * clamp(n[1] * 0.4 + 0.6))

    parts.append(K.finish_part("tower_bell", bm, "metal", smooth=True, sharp_angle=60,
                               weighted=True, color_fn=bell_col))

    # ---- dark iron: clapper, window frames, door, chains, brackets (dark) -------------
    bm = K.new_bm()
    # bell clapper + pull rope/chain down through belfry
    add_tube(bm, [(0.0, 23.2, 0.0), (0.0, 20.4, 0.0)], 0.13, sides=4, color=(0.9, 0.9, 0.95))
    add_rock(bm, (0.0, 22.8, 0.0), 0.48, 0.72, 0.48, sides=4, seed=1.0, shape=((0.15, 0.7), (0.85, 1.0)))
    # tower door on -Z face at base
    add_box(bm, (0.0, 8.6, -4.45), (2.1, 4.0, 0.6), color=(0.78, 0.76, 0.78))
    # hanging chains (3 chains, 5 points each) with iron counterweights
    chain_specs = [((-4.2, 30.4, -4.2), -9.2), ((4.2, 30.4, -4.2), -10.8), ((4.2, 30.4, 4.2), -8.4)]
    for ci, (top, drop) in enumerate(chain_specs):
        pts = []
        for i in range(5):
            t = i / 4.0
            sway = 0.26 * math.sin(t * math.pi * 2.0 + ci * 1.7)
            pts.append((top[0] + sway, top[1] + drop * t, top[2] + sway * 0.5))
        add_tube(bm, pts, 0.14, sides=4, color=(0.86, 0.88, 0.94))
        end = pts[-1]
        add_lathe_solid(bm, [(0.0, 0.0), (0.44, 0.22), (0.24, 0.7), (0.0, 0.95)],
                        6, origin=(end[0], end[1] - 0.95, end[2]), axis=(0.0, 1.0, 0.0),
                        color=(0.72, 0.74, 0.82))
    K.recalc(bm)
    parts.append(K.finish_part("tower_dark", bm, "dark", smooth=True, sharp_angle=75,
                               weighted=True, color_fn=lambda p, n, c: mul(c, 0.84 + 0.2 * vnoise(p, 0.9))))

    # ---- warm lantern windows + clock eye + hanging lamps (lantern) -------------------
    bm = K.new_bm()
    # glowing lancet windows on 4 faces, two levels
    for k in range(4):
        a = math.radians(90.0 * k)
        nx, nz = math.cos(a), math.sin(a)
        for (y, rr) in ((10.6, 4.18), (16.1, 3.6)):
            cx, cz = nx * (rr * 0.982), nz * (rr * 0.982)
            add_box(bm, (cx, y, cz), (0.34, 2.5, 1.35), color=(1.0, 0.93, 0.8),
                    rot=R("Y", -math.degrees(a)))
    # belfry opening lamps at 4 corners (simple glowing lantern crystals)
    for k in range(4):
        a = math.radians(45.0 + 90.0 * k)
        px, pz = 3.4 * math.cos(a), 3.4 * math.sin(a)
        add_lathe_solid(bm, [(0.0, 0.0), (0.34, 0.28), (0.0, 0.95)],
                        6, origin=(px, 24.2, pz), axis=(0.0, 1.0, 0.0), color=(1.0, 0.94, 0.82))
    # warning clock/eye on -Z face at y=18.4
    add_lathe_solid(bm, [(0.0, 0.0), (1.15, 0.12), (1.15, 0.45), (0.0, 0.46)],
                    8, origin=(0.0, 18.4, -3.42), axis=(0.0, 0.0, -1.0), color=(1.0, 0.86, 0.62))
    # door lamp above door
    add_box(bm, (0.0, 11.15, -4.72), (0.8, 0.7, 0.3), color=(1.0, 0.9, 0.76))
    K.recalc(bm)
    parts.append(K.finish_part("tower_lanterns", bm, "lantern", smooth=True, sharp_angle=60,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.84 + 0.16 * vnoise(p, 0.6))))

    # ---- weeping-ice eaves + icicles + snow ledges (iceBlue + snowRoof) ---------------
    bm = K.new_bm()
    # icicles around the eave rim (heavier toward -Z "weeping" wall)
    for i in range(10):
        a = 2.0 * math.pi * i / 10.0 + 0.22
        rr = 5.25
        bx, bz = rr * math.cos(a), rr * math.sin(a)
        bias = 0.65 + 0.75 * clamp((-math.sin(a)) * 0.5 + 0.5)  # longer toward -Z
        ln = (1.1 + 2.6 * hash3(i * 1.9, 2.0, 5.0)) * bias
        add_icicle(bm, (bx, 30.5, bz), (bx * 0.98, 30.5 - ln, bz * 0.98),
                   0.26 + 0.14 * hash3(i * 2.3, 1.0, 9.0), sides=4, seed=i * 1.3)
    # icicles under belfry deck corners
    for i in range(6):
        a = 2.0 * math.pi * i / 6.0 + 0.3
        bx, bz = 3.55 * math.cos(a), 3.55 * math.sin(a)
        ln = 0.9 + 1.6 * hash3(i * 1.7, 4.0, 2.0)
        add_icicle(bm, (bx, 22.15, bz), (bx, 22.15 - ln, bz), 0.22, sides=4, seed=5.0 + i)
    K.recalc(bm)
    parts.append(K.finish_part("tower_ice", bm, "iceBlue", smooth=True, sharp_angle=100,
                               weighted=True,
                               color_fn=lambda p, n, c: mul((0.72, 0.9, 1.0),
                                                            0.72 + 0.36 * clamp(n[0] * 0.3 + n[2] * 0.3 + 0.6))))

    # ---- snow ledges + roof dusting (snowRoof) ----------------------------------------
    bm = K.new_bm()
    # snow drift wedges on the plinth top shoulders
    for k in range(4):
        a = math.radians(45.0 + 90.0 * k)
        ca, sa = math.cos(a), math.sin(a)
        add_rock(bm, (4.4 * ca, 6.45, 4.4 * sa), 2.2, 0.9, 1.8, sides=4, seed=k * 2.1,
                 shape=((0.0, 0.82), (0.55, 1.0), (1.0, 0.45)))
    # snow cap ring on roof + ridge
    add_lathe_solid(bm, [(0.0, 31.0), (4.75, 31.05), (4.25, 31.55), (2.6, 32.42), (0.0, 32.7)],
                    8, origin=(0.0, 0.0, 0.0), axis=(0.0, 1.0, 0.0), color=(0.98, 0.99, 1.0), spin=22.5)
    # heavy snow collars on the front/back belfry plate corners
    for k in (0, 1):
        a = math.radians(225.0 + 90.0 * k)
        add_rock(bm, (3.3 * math.cos(a), 31.05, 3.3 * math.sin(a)), 1.7, 0.85, 1.7, sides=4, seed=11.0 + k,
                 shape=((0.0, 0.82), (0.55, 1.0), (1.0, 0.5)))
    K.recalc(bm)
    parts.append(K.finish_part("tower_snow", bm, "snowRoof", smooth=True, sharp_angle=65,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.82 + 0.18 * clamp(n[1] * 0.55 + 0.55))))

    # ---- warning-orange beacon tips on the vane + hanging lamp (warning) --------------
    bm = K.new_bm()
    add_lathe_solid(bm, [(0.0, 0.0), (0.34, 0.12), (0.28, 0.7), (0.0, 0.9)], 6,
                    origin=(0.0, 38.42, 0.0), axis=(0.0, 1.0, 0.0), color=(1.0, 0.9, 0.8))
    # hanging warning lamp replacing the first chain's counterweight look
    add_lathe_solid(bm, [(0.0, 0.0), (0.32, 0.12), (0.38, 0.6), (0.2, 0.82), (0.0, 0.88)], 6,
                    origin=(-4.2, 20.4, -4.2), axis=(0.0, 1.0, 0.0), color=(1.0, 0.86, 0.72))
    K.recalc(bm)
    parts.append(K.finish_part("tower_warning", bm, "warning", smooth=True, sharp_angle=50,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.84 + 0.18 * clamp(n[1] * 0.4 + 0.6))))
    return parts


# ===========================================================================
# 6. glass_crown_spire  (Glassfall - crystalline glass/neon cathedral crown arch)
# ===========================================================================

def build_glass_crown_spire():
    parts = []
    SPX = 31.5

    def spire_ring(cx, y, r, phase=0.0, jitter=0.16, seed=0.0, sides=8, cz=0.0):
        pts = []
        for k in range(sides):
            a = phase + 2.0 * math.pi * k / sides
            rr = r * (1.0 + jitter * (2.0 * hash3(seed + k * 1.7, y * 0.3, 6.0) - 1.0))
            yy = y + 0.22 * (hash3(k, seed, y) - 0.5) if 0 < y < 50 else y
            if 6.0 <= y <= 20.0:
                yy = y + 0.22 * (hash3(k, seed, y) - 0.5) * 0.0  # keep base rings seated on y=0 base
            pts.append((cx + rr * math.cos(a), yy, cz + rr * math.sin(a)))
        return pts

    # ---- structural base plinths + buttress fins (metal) ------------------------------
    bm = K.new_bm()
    for sx in (-1.0, 1.0):
        cx = SPX * sx
        # faceted plinth tiers
        K.bm_loft(bm, [spire_ring(cx, -0.5, 8.2, seed=1.0 + sx, jitter=0.04),
                       spire_ring(cx, 2.2, 7.8, seed=2.0 + sx, jitter=0.05, phase=0.2),
                       spire_ring(cx, 6.4, 5.7, seed=3.0 + sx, jitter=0.07, phase=0.4)],
                  closed=True, cap_start=True, cap_end=True)
        # outer anchor buttress fins (two per side, one front one back)
        for zz in (-4.6, 4.6):
            base_pl = [(cx + sx * 4.6, 0.0, zz * 0.9), (cx + sx * 8.4, 0.0, zz * 1.35),
                       (cx + sx * 6.4, 3.2, zz * 1.05)]
            K.bm_loft(bm, [[(x, y, z - 0.7 * abs(zz) / 4.6) for (x, y, z) in base_pl],
                           [(x, y, z + 0.7 * abs(zz) / 4.6) for (x, y, z) in base_pl]],
                      closed=True, cap_start=True, cap_end=True)
        # small snow/ice crystal base pedestals could be added; keep structural
    K.recalc(bm)

    def metal_col(p, n, c):
        # deep indigo / violet structural metal with cyan kiss on top faces
        base = mix((0.42, 0.46, 0.72), (0.76, 0.72, 0.94), clamp(n[1] * 0.4 + 0.55))
        base = mix(base, (0.55, 0.85, 1.05), 0.22 * clamp(n[0] * 0.4 + n[2] * 0.4 + 0.4))
        return mul(base, 0.86 + 0.18 * vnoise(p, 0.45))

    parts.append(K.finish_part("crown_metal", bm, "metal", smooth=True, sharp_angle=52,
                               weighted=True, color_fn=metal_col))

    # ---- twin faceted glass spires + satellites + buttress plumes (glass) -------------
    bm = K.new_bm()
    SPIRE_LEVELS = [(6.0, 5.6), (12.0, 4.95), (20.0, 3.98), (29.0, 3.02),
                    (38.0, 2.08), (45.5, 1.2), (51.2, 0.4)]
    for sx in (-1.0, 1.0):
        cx = SPX * sx
        rings = [spire_ring(cx - 0.15 * sx * (i / 6.0), y, r, phase=i * 0.2 + (0.2 if sx > 0 else 0.0),
                            jitter=0.16, seed=i * 1.1 + sx * 3.0)
                 for i, (y, r) in enumerate(SPIRE_LEVELS)]
        K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
        # satellites: 2 per side (front/back), 6-sided jagged spires
        for (ox, oz, h, r0) in ((sx * -7.4, -4.0, 27.5, 2.5), (sx * -7.2, 4.2, 22.0, 2.15)):
            sx_c = cx + ox
            SAT = [(0.0, r0), (h * 0.26, r0 * 0.84), (h * 0.58, r0 * 0.56), (h * 0.86, r0 * 0.24)]
            srings = [spire_ring(sx_c - 0.08 * ox * (i / 3.0), 1.0 + y, r, phase=i * 0.35 + ox,
                                 jitter=0.2, seed=ox + oz + i, sides=6, cz=oz + 0.06 * ox * (i / 3.0))
                      for i, (y, r) in enumerate(SAT)]
            # sculpt the satellite to lean outward slightly
            for ri, ring in enumerate(srings):
                srings[ri] = [(x + sx * ri * 0.38, y, z) for (x, y, z) in ring]
            K.bm_loft(bm, srings, closed=True, cap_start=True, cap_end=True)
        # glass fin wings flanking the main spire base
        for zz in (-3.8, 3.8):
            fin = [(cx + sx * 3.5, 5.2, zz * 0.7), (cx + sx * 6.4, 6.0, zz * 1.15),
                   (cx + sx * 5.0, 16.5, zz * 0.95), (cx + sx * 2.1, 13.5, zz * 0.6)]
            f0 = [(x, y, z - 0.42) for (x, y, z) in fin]
            f1 = [(x, y, z + 0.42) for (x, y, z) in fin]
            K.bm_loft(bm, [f0, f1], closed=True, cap_start=True, cap_end=True)
    # close main spire tops with small pyramids? add tiny top caps via crystal tips reused in neon
    K.recalc(bm)

    def glass_col(p, n, c):
        x, y, z = p
        # crystalline glass: deep indigo at base, violet-magenta mid, icy white tips
        t = clamp((y - 4.0) / 46.0)
        low = (0.32, 0.38, 0.92)
        midc = (0.96, 0.3, 0.9)
        high = (1.0, 0.92, 1.0)
        base = mix(low, midc, smoothstep(0.0, 0.5, t))
        base = mix(base, high, smoothstep(0.55, 1.0, t))
        # facet glints from normal + noise + diagonal leaded-glass weave
        glint = 0.62 + 0.42 * clamp(abs(n[0]) * 0.34 + abs(n[2]) * 0.34 + n[1] * 0.3 + 0.25)
        base = mul(base, clamp(glint, 0.45, 1.0))
        weave = 0.74 + 0.28 * smoothstep(0.35, 0.75, 0.5 + 0.5 * math.sin(y * 0.85 + abs(x) * 0.2 + z * 0.55))
        # cyan glass curtains on the lower third
        cyan_kiss = (1.0 - smoothstep(0.0, 0.3, t)) * (0.45 + 0.25 * math.sin(abs(x) * 0.3 + y * 0.5))
        base = mix(base, (0.45, 0.88, 1.0), clamp(cyan_kiss) * 0.6)
        return mul(base, weave * (0.88 + 0.16 * hash3(x * 0.4, y * 0.3, z * 0.4)))

    parts.append(K.finish_part("crown_glass", bm, "crystal", smooth=True, sharp_angle=70,
                               weighted=True, color_fn=glass_col))

    # ---- pointed crown arch structural rib + spandrel spokes (metal) ------------------
    bm = K.new_bm()
    # pointed ogive: left foot at spire inner face -> apex -> right foot
    def ogive(side, n=6):
        pts = []
        for i in range(n):
            t = i / (n - 1)
            x = side * 26.0 * math.cos(t * math.pi * 0.5)
            y = 20.5 + (54.2 - 20.5) * math.sin(t * math.pi * 0.5)
            pts.append((x, y))
        return pts
    arch_path = list(reversed(ogive(-1.0))) + ogive(1.0)[1:]
    add_sweep_xy(bm, arch_path, half_w=1.22, half_d=1.9, sides=6, color=(1.0, 1.0, 1.0),
                 p_exp=0.82, phase=0.26, cap=True)
    # stone-like keystone block at apex
    add_box(bm, (0.0, 54.2, 0.0), (3.0, 3.0, 5.0), color=(1.0, 0.9, 1.0), rot=R("Z", 45.0))
    # spandrel web: radial spokes between arch and spires (2 per side)
    for side in (-1.0, 1.0):
        for (px, py, tx, ty) in ((28.8, 26.0, 24.2, 29.0), (29.4, 40.5, 14.6, 45.6)):
            add_beam(bm, (side * px, py, 0.0), (side * tx, ty, 0.0), 0.8, 1.6, color=(0.9, 0.9, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("crown_arch_metal", bm, "metal", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=lambda p, n, c: mul((0.62, 0.56, 0.86),
                                                                          0.84 + 0.2 * clamp(n[1] * 0.4 + 0.55))))

    # ---- luminous neon ribs on the arch front/back + spire edges + crown spikes -------
    bm = K.new_bm()
    for zz in (-2.12, 2.12):
        add_sweep_xy(bm, [(x, y, zz) for (x, y) in arch_path], half_w=0.52, half_d=0.34,
                     sides=4, color=(1.0, 0.96, 0.98), p_exp=0.9, phase=0.3, cap=True)
    # vertical neon ribs on the two main spires (3 control points per edge)
    for sx in (-1.0, 1.0):
        cx = SPX * sx
        for (ang, zoff) in ((math.radians(45.0), -0.55), (math.radians(135.0), -0.55),
                            (math.radians(225.0), 0.55), (math.radians(315.0), 0.55)):
            steps = [(8.5, 5.15), (30.0, 2.75), (48.5, 0.98)]
            pts = []
            for i, (y, r) in enumerate(steps):
                rr = r * 0.94 + 0.34
                pts.append((cx + rr * math.cos(ang) * (1.0 + 0.05 * i), y,
                            rr * math.sin(ang) + zoff * (0.4 + 0.12 * i)))
            add_tube(bm, pts, [0.32, 0.22, 0.11], sides=4, color=(1.0, 0.94, 0.98))
    # glow windows (lozenges) on spire front/back faces (2 levels)
    for sx in (-1.0, 1.0):
        cx = SPX * sx
        for zz in (-1.0, 1.0):
            for (y, sc) in ((15.5, 1.0), (27.5, 0.88)):
                add_box(bm, (cx, y, zz * 4.15 * (1.0 - (y - 6.0) / 70.0)), (1.15 * sc, 4.4 * sc, 0.5),
                        color=(0.9, 0.9, 1.0), rot=R("Y", 0.0))
    K.recalc(bm)
    parts.append(K.finish_part("crown_neon_pink", bm, "neonPink", smooth=True, sharp_angle=75,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.8 + 0.2 * clamp(p[1] / 52.0))))

    # ---- crown crystal spikes atop the arch (glass + neon tips + cyan base) -----------
    bm = K.new_bm()
    CROWN = [((0.0, 53.2, 0.0), (0.35, 67.5, 0.1), 2.35, 6, ((0.0, 0.78), (0.32, 1.0))),
             ((-5.8, 51.6, 0.0), (-7.4, 63.0, 0.4), 1.7, 5, ((0.0, 0.8), (0.36, 1.0))),
             ((5.8, 51.6, 0.0), (7.4, 63.0, -0.4), 1.7, 5, ((0.0, 0.8), (0.36, 1.0))),
             ((-11.2, 48.4, 0.0), (-13.6, 57.4, 0.3), 1.35, 4, ((0.0, 0.82), (0.4, 1.0))),
             ((11.2, 48.4, 0.0), (13.6, 57.4, -0.3), 1.35, 4, ((0.0, 0.82), (0.4, 1.0)))]
    for i, (b, t, rad, sides, prof) in enumerate(CROWN):
        add_crystal(bm, b, t, rad, sides=sides, color=(1.0, 0.95, 1.0), profile=prof,
                    seed=2.0 + i * 1.7, phase=0.3 * i)
    # luminous apex crystal tips on the twin main spires
    for sx in (-1.0, 1.0):
        add_crystal(bm, (SPX * sx, 51.05, 0.0), (SPX * sx + 0.25 * sx, 57.6, 0.2 * sx), 0.76,
                    sides=5, color=(1.0, 0.96, 1.0), profile=((0.0, 0.82), (0.38, 1.0)),
                    seed=13.0 + sx, phase=0.2)
    K.recalc(bm)
    parts.append(K.finish_part("crown_crystals", bm, "crystal", smooth=True, sharp_angle=32,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(mix((0.62, 0.42, 0.96), (1.0, 0.92, 1.0),
                                                               clamp((p[1] - 48.0) / 19.0)),
                                                            0.8 + 0.26 * clamp(n[1] * 0.45 + 0.55))))

    # ---- cyan glow accents: pendants under arch + crown bases + spire ring lights ----
    bm = K.new_bm()
    for (px, py) in ((-14.0, 47.9), (-7.0, 51.9), (0.0, 52.8), (7.0, 51.9), (14.0, 47.9)):
        add_crystal(bm, (px, py, 0.0), (px, py - 3.4 - 0.5 * (px == 0), 0.0), 0.66, sides=4,
                    color=(0.95, 0.98, 1.0), profile=((0.0, 0.45), (0.34, 1.0)), seed=px + 7.0)
    # glowing collar rings at spire shoulder (one per spire, closed triangle section)
    for sx in (-1.0, 1.0):
        cx = SPX * sx
        y, r = 22.5, 3.72
        add_lathe_solid(bm, [(r - 0.34, y - 0.32), (r + 0.26, y), (r - 0.34, y + 0.32), (r - 0.34, y - 0.32)],
                        6, origin=(cx, 0.0, 0.0), axis=(0.0, 1.0, 0.0), color=(0.9, 0.97, 1.0),
                        spin=22.5)
    # crown base rings (3 luminous collars, closed triangle sections)
    for (bx, by, br) in ((0.0, 53.2, 2.4), (-5.8, 51.6, 1.8), (5.8, 51.6, 1.8)):
        add_lathe_solid(bm, [(br - 0.26, by - 0.34), (br + 0.24, by), (br - 0.26, by + 0.32), (br - 0.26, by - 0.34)],
                        6, origin=(bx, 0.0, 0.0), axis=(0.0, 1.0, 0.0), color=(0.94, 0.98, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("crown_cyan", bm, "cyan", smooth=True, sharp_angle=100,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.84 + 0.18 * clamp(n[1] * 0.4 + 0.6))))
    return parts


# ===========================================================================
# 7. blue_bore_arch  (Glacier Bores - massive glacial ice bore / tunnel ring)
# ===========================================================================

BORE_OUT_A = 47.5
BORE_OUT_B = 52.0
BORE_IN_SCALE = 0.70
BORE_DEPTH = 7.0
BORE_EXP = 2.5
BORE_PROFILE = [(-1.0, -0.72), (-1.0, 0.72), (-0.74, 1.0), (0.74, 1.0),
                (1.0, 0.72), (1.0, -0.72), (0.74, -1.0), (-0.74, -1.0)]


def superellipse_xy(phi, a, b, exponent):
    c, s = math.cos(phi), math.sin(phi)
    p = 2.0 / exponent
    x = a * math.copysign(abs(c) ** p, c)
    y = b * (abs(s) ** p)
    return x, y


def bore_m(x, y):
    ax = abs(x) / BORE_OUT_A
    ay = max(y, 0.0) / BORE_OUT_B
    return (ax ** BORE_EXP + ay ** BORE_EXP) ** (1.0 / BORE_EXP)


def build_blue_bore_arch():
    parts = []
    N_ST = 13

    # ---- main ice tunnel ring (iceBlue) -----------------------------------------------
    bm = K.new_bm()
    rings = []
    for i in range(N_ST):
        phi = math.pi * (1.0 - i / (N_ST - 1))
        ox, oy = superellipse_xy(phi, BORE_OUT_A, BORE_OUT_B, BORE_EXP)
        ix, iy = BORE_IN_SCALE * ox, BORE_IN_SCALE * oy
        cx, cy = (ox + ix) * 0.5, (oy + iy) * 0.5
        rdx, rdy = ox - ix, oy - iy
        rl = math.hypot(rdx, rdy)
        rdx /= rl
        rdy /= rl
        ht = rl * 0.5
        ring = []
        for (ss, zz) in BORE_PROFILE:
            # slight faceted strata stepping: alternate radial scale
            px = cx + rdx * ht * ss
            py = cy + rdy * ht * ss
            pz = zz * BORE_DEPTH
            ring.append((px, py, pz))
        rings.append(ring)
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def iceblue_col(p, n, c):
        x, y, z = p
        m = bore_m(x, y)
        s = clamp((m - BORE_IN_SCALE) / (1.0 - BORE_IN_SCALE))  # 0 inner -> 1 outer
        ang = math.atan2(y, x)
        # layered blue ice strata: deep sapphire core, cyan mid, pale frost outer
        deep = (0.52, 0.68, 0.94)
        midc = (0.78, 0.9, 1.0)
        pale = (1.0, 0.99, 1.0)
        base = mix(deep, midc, smoothstep(0.0, 0.55, s))
        base = mix(base, pale, smoothstep(0.62, 1.0, s))
        # narrow compressed-ice bands parallel to the bore
        band = 0.66 + 0.34 * smoothstep(0.25, 0.8, 0.5 + 0.5 * math.sin(s * 48.0 + 0.6 * math.sin(ang * 5.0 + y * 0.12)))
        base = mul(base, band)
        # cracks / trapped air streaks along the tunnel
        crack = 0.86 + 0.14 * smoothstep(0.55, 0.9, 0.5 + 0.5 * math.sin(ang * 23.0 + s * 9.0 + z * 0.35))
        base = mul(base, crack)
        # frost/snow on upward outer faces
        base = snow_top(p, n, base, 0.4, 0.85, (0.98, 1.0, 1.0))
        # deep-blue occlusion on the inner bore wall
        base = mix(base, mul(base, (0.5, 0.64, 0.9)), (1.0 - smoothstep(0.0, 0.28, s)) * 0.65)
        l = (0.4, 0.5, -0.76)
        ndl = clamp(n[0] * l[0] + n[1] * l[1] + n[2] * l[2] + 0.5)
        return mul(base, 0.8 + 0.26 * ndl)

    parts.append(K.finish_part("bore_body", bm, "iceBlue", smooth=True, sharp_angle=62,
                               weighted=True, color_fn=iceblue_col))

    # ---- layered rib arches front/back (ice) -----------------------------------------
    def radial_curve(scale, n=13, top_only=False):
        pts = []
        st = n
        for i in range(st):
            phi = math.pi * (1.0 - i / (st - 1))
            x, y = superellipse_xy(phi, BORE_OUT_A * scale, BORE_OUT_B * scale, BORE_EXP)
            pts.append((x, y))
        return pts

    bm = K.new_bm()
    for zz in (-BORE_DEPTH - 0.55, BORE_DEPTH + 0.55):
        add_sweep_xy(bm, [(x, y, zz) for (x, y) in radial_curve(0.82, 13)], half_w=1.45, half_d=1.15,
                     sides=6, color=(1.0, 0.98, 0.96), p_exp=0.86, phase=0.28, cap=True)
    # outer secondary front/back ribs
    for zz in (-BORE_DEPTH - 0.2, BORE_DEPTH + 0.2):
        add_sweep_xy(bm, [(x, y, zz) for (x, y) in radial_curve(0.94, 9)], half_w=0.95, half_d=0.85,
                     sides=5, color=(0.94, 0.97, 1.0), p_exp=0.85, phase=0.3, cap=True)
    K.recalc(bm)

    def ice_rib_col(p, n, c):
        s = clamp((abs(p[2]) - 1.0) / 9.0)
        base = mix((0.78, 0.9, 1.0), (1.0, 1.0, 1.0), s)
        base = snow_top(p, n, base, 0.42, 0.82)
        return mul(base, 0.84 + 0.2 * clamp(n[0] * 0.25 + n[1] * 0.3 + n[2] * 0.25 + 0.5)
                   * (0.86 + 0.16 * vnoise(p, 0.35)))

    parts.append(K.finish_part("bore_ribs", bm, "ice", smooth=True, sharp_angle=80,
                               weighted=True, color_fn=ice_rib_col))

    # ---- outer crest snow drift cap (snowRoof) + base drifts --------------------------
    bm = K.new_bm()
    crest = []
    for i in range(9):
        phi = math.pi * (1.0 - (i + 3) / 11.0) if False else math.radians(36.0 + 108.0 * i / 8.0)
        x, y = superellipse_xy(phi, BORE_OUT_A * 1.015, BORE_OUT_B * 1.025, BORE_EXP)
        crest.append((x, y))
    # sweep a snow cornice along the outer crest (top-lying)
    crest7 = []
    for i in range(7):
        phi = math.radians(39.0 + 102.0 * i / 6.0)
        crest7.append(superellipse_xy(phi, BORE_OUT_A * 1.015, BORE_OUT_B * 1.025, BORE_EXP))
    add_sweep_xy(bm, crest7, half_w=lambda t: 2.05 + 0.6 * math.sin(math.pi * t), half_d=2.5,
                 sides=5, color=(0.98, 0.99, 1.0), p_exp=0.85, phase=0.3, cap=True)
    # snow drifts at the two feet
    for sx in (-1.0, 1.0):
        add_rock(bm, (sx * 40.6, 0.4, 0.0), 7.0, 2.6, 9.0, sides=6, seed=3.0 + sx,
                 shape=((0.0, 0.82), (0.45, 1.0), (0.8, 0.86), (1.0, 0.5)))
        add_rock(bm, (sx * 35.0, 0.1, -4.0), 4.4, 1.7, 4.4, sides=5, seed=6.0 + sx,
                 shape=((0.0, 0.85), (0.5, 1.0), (1.0, 0.45)))
    K.recalc(bm)
    parts.append(K.finish_part("bore_snow", bm, "snowRoof", smooth=True, sharp_angle=70,
                               weighted=True,
                               color_fn=lambda p, n, c: mul((0.97, 0.99, 1.0),
                                                            0.8 + 0.22 * clamp(n[1] * 0.55 + 0.52))))

    # ---- hanging icicles from inner ceiling (ice) ------------------------------------
    bm = K.new_bm()
    for i in range(12):
        t = (i + 0.5) / 12.0
        phi = math.radians(28.0 + 124.0 * t)
        ix, iy = superellipse_xy(phi, BORE_OUT_A * BORE_IN_SCALE * 0.985,
                                 BORE_OUT_B * BORE_IN_SCALE * 0.985, BORE_EXP)
        # hang from inner ceiling near the front or back edge alternating
        z0 = -5.2 + 10.4 * ((i * 37) % 11) / 10.0
        ln = 2.2 + 3.6 * hash3(i * 1.7, 2.0, 5.0)
        rad = 0.42 + 0.3 * hash3(i * 2.1, 3.0, 1.0)
        add_icicle(bm, (ix * 0.96, iy - 0.4, z0), (ix * 0.97, iy - ln, z0 + 0.2 * (hash3(i, 4.0, 1.0) - 0.5)),
                   rad, sides=4, seed=i * 1.2)
    # outer eave icicles near the crest sides
    for i in range(8):
        side = -1.0 if i < 4 else 1.0
        phi = math.radians(52.0 + 11.0 * (i % 4))
        ox, oy = superellipse_xy(math.pi - phi if side < 0 else phi, BORE_OUT_A * 1.0, BORE_OUT_B * 0.99, BORE_EXP)
        ln = 1.6 + 2.2 * hash3(i * 1.3, 7.0, 2.0)
        add_icicle(bm, (ox, oy - 0.7, -BORE_DEPTH - 0.2), (ox, oy - 0.7 - ln, -BORE_DEPTH - 0.15),
                   0.36, sides=4, seed=10.0 + i)
    K.recalc(bm)
    parts.append(K.finish_part("bore_icicles", bm, "ice", smooth=True, sharp_angle=100,
                               weighted=True,
                               color_fn=lambda p, n, c: mul((0.68, 0.86, 1.0),
                                                            0.7 + 0.36 * clamp(n[0] * 0.3 + n[2] * 0.3 + 0.6))))

    # ---- inner rim seracs / ice teeth + pressure shards (iceBlue, faceted) ------------
    bm = K.new_bm()
    for i in range(7):
        phi = math.radians(36.0 + 108.0 * i / 6.0)
        ox, oy = superellipse_xy(phi, BORE_OUT_A * BORE_IN_SCALE, BORE_OUT_B * BORE_IN_SCALE, BORE_EXP)
        # tooth projects inward toward origin
        dx, dy = -ox, -oy
        dl = math.hypot(dx, dy)
        dx, dy = dx / dl, dy / dl
        tip = (ox + dx * (3.0 + 1.2 * (i % 2) + 0.6), oy + dy * (2.4 + 1.0 * (i % 2)) - 0.8, 0.0)
        add_crystal(bm, (ox - dx * 1.2, oy - dy * 1.2, 0.0), tip, 1.6 + 0.35 * (i % 2), sides=4,
                    color=(0.9, 0.96, 1.0), seed=i * 1.9, phase=i * 0.4,
                    profile=((0.0, 0.82), (0.46, 1.0)))
    # base pressure shards at both feet
    for sx in (-1.0, 1.0):
        for j in range(2):
            bx = sx * (39.4 + 3.2 * j)
            bz = -5.2 + 10.4 * j
            add_crystal(bm, (bx, -0.8, bz), (bx + sx * 1.5, 5.4 + 1.6 * j, bz - 1.2 * sx),
                        1.6, sides=4, color=(0.86, 0.94, 1.0), seed=sx * 3.0 + j + 5.0,
                        profile=((0.0, 0.78), (0.42, 1.0)))
    K.recalc(bm)
    parts.append(K.finish_part("bore_seracs", bm, "iceBlue", smooth=True, sharp_angle=65,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(mix((0.56, 0.78, 1.0), (1.0, 1.0, 1.0),
                                                               clamp((p[1] + 1.0) / 12.0)),
                                                            0.76 + 0.3 * clamp(n[0] * 0.3 + n[1] * 0.35 + 0.45))))

    # ---- frozen rock teeth embedded in flanks + feet (stone) ------------------------
    bm = K.new_bm()
    for i, (x, y, z, rx, ry, rz) in enumerate((
        (-43.4, 3.0, -7.2, 3.2, 4.4, 3.0), (43.2, 2.6, -7.0, 3.1, 4.0, 3.0),
        (-43.6, 1.8, 7.2, 3.1, 4.2, 2.8), (43.5, 2.0, 7.0, 3.0, 3.8, 2.7),
        (-31.5, 39.6, -7.1, 2.8, 2.6, 2.2), (9.0, 50.8, -7.1, 2.5, 2.2, 2.1),
    )):
        add_rock(bm, (x, y, z), rx, ry, rz, sides=5, seed=i * 1.7 + 1.0)
    K.recalc(bm)
    parts.append(K.finish_part("bore_rocks", bm, "stone", smooth=True, sharp_angle=44,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(snow_top(p, n, mul((0.36, 0.45, 0.62),
                                                                             0.62 + 0.3 * vnoise(p, 0.5)),
                                                                     0.55, 0.88, (0.74, 0.84, 0.96)),
                                                            0.88 + 0.18 * hash3(p[0], p[1], p[2]))))

    # ---- cyan glowing ice veins on front face + arch glow strips (cyan) --------------
    bm = K.new_bm()
    # vertical glowing melt-vein strips across the front/back wall at a few angles
    for i, phi_deg in enumerate((62.0, 88.0, 116.0)):
        phi = math.radians(phi_deg)
        px, py = superellipse_xy(phi, BORE_OUT_A * 0.80, BORE_OUT_B * 0.80, BORE_EXP)
        px2, py2 = superellipse_xy(phi + 0.06, BORE_OUT_A * 0.72, BORE_OUT_B * 0.72, BORE_EXP)
        px3, py3 = superellipse_xy(phi - 0.05, BORE_OUT_A * 0.93, BORE_OUT_B * 0.93, BORE_EXP)
        for zz in (-BORE_DEPTH - 0.08, BORE_DEPTH + 0.08):
            add_tube(bm, [(px2, py2, zz), ((px + px3) * 0.5, (py + py3) * 0.5, zz), (px3, py3, zz)],
                     [0.2, 0.42, 0.16], sides=4, color=(1.0, 0.98, 1.0))
    # inner-bore glowing melt ring (thin loop on front edge)
    inner_pts = []
    for i in range(7):
        phi = math.radians(38.0 + 104.0 * i / 6.0)
        px, py = superellipse_xy(phi, BORE_OUT_A * BORE_IN_SCALE * 0.985,
                                 BORE_OUT_B * BORE_IN_SCALE * 0.985, BORE_EXP)
        inner_pts.append((px, py, -BORE_DEPTH - 0.42))
    add_tube(bm, inner_pts, 0.24, sides=4, color=(1.0, 0.96, 1.0))
    K.recalc(bm)
    parts.append(K.finish_part("bore_glow", bm, "cyan", smooth=True, sharp_angle=95,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.8 + 0.22 * clamp(n[1] * 0.4 + 0.6))))
    return parts


# ===========================================================================
# 8. icebreaker_wreck  (Glacier Bores - frozen steel icebreaker in ice floe)
# ===========================================================================

def build_icebreaker_wreck():
    parts = []
    # Ship transform: bow pitched down / stern lifted (prop clears the floe) + slight roll.
    M_SHIP = R("Z", 7.0) @ R("X", -7.0)

    BX, BY, BZ = -7.0, 9.2, -16.8

    def add_ship_part(name, bm, mat, **kw):
        K.recalc(bm)
        transform_bm_gltf(bm, M_SHIP)
        return K.finish_part(name, bm, mat, **kw)

    # ---- icebreaker steel hull (steel) ------------------------------------------------
    HULL = [
        # z, half beam, deck y, keel y
        (-18.0, 0.65, 6.95, 2.35),
        (-16.3, 2.65, 6.45, 0.15),
        (-13.4, 4.6, 6.05, -1.85),
        (-9.0, 5.9, 5.85, -2.85),
        (-2.6, 6.4, 5.75, -3.2),
        (4.6, 6.4, 5.8, -3.15),
        (10.6, 5.75, 5.88, -2.75),
        (17.6, 3.25, 6.05, -1.45),
    ]

    def hull_ring(z, b, dy, ky):
        h = dy - ky
        pts = [
            (-0.92 * b, dy, z), (-b, dy - 0.95, z), (-0.965 * b, ky + 0.55 * h, z),
            (-0.78 * b, ky + 0.24 * h, z), (-0.38 * b, ky + 0.04 * h, z), (0.0, ky, z),
            (0.38 * b, ky + 0.04 * h, z), (0.78 * b, ky + 0.24 * h, z),
            (0.965 * b, ky + 0.55 * h, z), (b, dy - 0.95, z), (0.92 * b, dy, z),
            (0.5 * b, dy + 0.22, z), (0.0, dy + 0.27, z), (-0.5 * b, dy + 0.22, z),
        ]
        return pts

    bm = K.new_bm()
    rings = [hull_ring(*st) for st in HULL]
    K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def hull_col(p, n, c):
        x, y, z = p
        # painted icebreaker hull (enamel slot so red/navy paint reads brightly):
        # oxide-red lower hull visible above the ice floe, orange boot stripe, navy topsides
        red = (0.86, 0.17, 0.1)
        navy = (0.1, 0.16, 0.3)
        dark_upper = (0.2, 0.26, 0.4)
        base = mix(red, navy, smoothstep(1.85, 2.55, y))
        base = mix(base, dark_upper, smoothstep(3.8, 4.8, y))
        # ice-scoured bare steel plate at the bow + scuffs
        bow = smoothstep(-8.0, -15.0, z) * smoothstep(-2.4, -0.2, y) * (1.0 - smoothstep(2.2, 3.8, y))
        base = mix(base, (0.56, 0.62, 0.72), bow * 0.7)
        # bright orange boot stripe just above the red lower hull
        stripe = smoothstep(1.56, 1.7, y) * (1.0 - smoothstep(1.92, 2.1, y))
        base = mix(base, (1.0, 0.42, 0.12), stripe * 0.9)
        # rust streaks running down from the scuppers
        rust = smoothstep(0.62, 0.9, vnoise((x * 0.9, y * 0.2, z * 0.8), 2.0)) * smoothstep(2.2, 3.6, y)
        base = mix(base, (0.45, 0.2, 0.1), rust * 0.45)
        base = mul(base, 0.84 + 0.2 * vnoise(p, 0.32))
        # frost/snow accumulating above deck edges
        base = snow_top(p, n, base, 0.6, 0.94, (0.9, 0.95, 1.0))
        return mul(base, 0.92 + 0.12 * hash3(p[0] * 0.6, p[1] * 0.8, p[2] * 0.5))

    parts.append(add_ship_part("ship_hull", bm, "enamel", smooth=True, sharp_angle=58,
                               weighted=True, color_fn=hull_col))

    # ---- timber decks (timber) --------------------------------------------------------
    bm = K.new_bm()
    d_rings = []
    for (z, b, dy, ky) in HULL:
        w = max(0.3, 0.84 * b)
        d_rings.append([(-w, dy + 0.16, z), (-w * 0.94, dy + 0.34, z), (0.0, dy + 0.44, z),
                        (w * 0.94, dy + 0.34, z), (w, dy + 0.16, z), (0.0, dy + 0.08, z)])
    K.bm_loft(bm, d_rings, closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def deck_col(p, n, c):
        plank = math.floor((p[2] + 0.0) / 0.62)
        seam = abs(((p[2]) / 0.62) - plank - 0.5)
        tone = 0.78 + 0.24 * hash3(plank * 1.31, 0.7, 0.0)
        k = tone * (0.66 if seam > 0.44 else 1.0)
        return snow_top(p, n, mul((0.94, 0.88, 0.8), k), 0.45, 0.85, (0.86, 0.92, 1.0))

    parts.append(add_ship_part("ship_deck", bm, "timber", smooth=True, sharp_angle=58,
                               weighted=True, color_fn=deck_col))

    # ---- superstructure: deckhouse, bridge, funnel housing (enamel) -------------------
    bm = K.new_bm()
    add_box(bm, (0.0, 8.15, 6.6), (8.4, 3.6, 11.2), color=(1.0, 1.0, 1.0), bevel=0.32)
    add_box(bm, (0.0, 10.95, 3.7), (6.1, 2.3, 4.9), color=(1.0, 1.0, 1.0), bevel=0.24)
    # wheelhouse/skybridge roof slabs
    add_box(bm, (0.0, 12.28, 3.7), (6.7, 0.34, 5.5), color=(0.92, 0.94, 0.98))
    add_box(bm, (0.0, 10.0, 6.6), (8.9, 0.28, 11.7), color=(0.9, 0.92, 0.96))
    # bow breakwater / ice deflector plates
    add_box(bm, (0.0, 6.25, -11.8), (5.2, 1.5, 0.55), color=(0.96, 0.96, 0.98), rot=R("X", -24.0))
    # stern bulwark rail
    add_box(bm, (0.0, 6.75, 16.6), (5.4, 0.9, 0.42), color=(0.95, 0.95, 0.97))
    K.recalc(bm)

    def enamel_col(p, n, c):
        x, y, z = p
        # white superstructure, orange-red lower sheer band on deckhouse, ice staining low
        band = smoothstep(6.35, 6.55, y) * (1.0 - smoothstep(7.15, 7.4, y))
        orange = (0.96, 0.3, 0.08)
        base = mix((0.98, 0.97, 0.94), orange, band * 0.85)
        # blue-grey window-sill band on bridge
        sill = smoothstep(10.0, 10.15, y) * (1.0 - smoothstep(10.5, 10.65, y))
        base = mix(base, (0.22, 0.32, 0.48), sill * 0.5)
        base = mul(base, 0.88 + 0.14 * vnoise(p, 0.4))
        base = snow_top(p, n, base, 0.55, 0.9, (0.94, 0.97, 1.0))
        return mul(base, 0.94 + 0.1 * hash3(p[0] * 0.5, p[1] * 0.8, p[2] * 0.5))

    parts.append(add_ship_part("ship_super", bm, "enamel", smooth=True, sharp_angle=52,
                               weighted=True, color_fn=enamel_col))

    # ---- funnel + lifeboats + accent stripes (warning orange) ------------------------
    bm = K.new_bm()
    # funnel (lathe, raked slightly aft)
    FUN = [(0.0, 0.0), (1.32, 0.0), (1.24, 2.5), (1.06, 4.35), (0.0, 4.6)]
    add_lathe_solid(bm, FUN, 8, origin=(0.0, 12.35, 8.0), axis=(0.0, 1.0, -0.12), color=(1.0, 0.96, 0.92))
    # lifeboats on davits (orange capsules)
    for sx in (-1.0, 1.0):
        bx, bz = sx * 4.55, 8.2
        add_lathe_solid(bm, [(0.0, -1.95), (0.68, -1.65), (0.88, 0.0), (0.68, 1.65), (0.0, 1.95)],
                        7, origin=(bx, 8.55, bz), axis=(0.0, 0.0, 1.0), color=(1.0, 0.92, 0.86))
    # bow ice-breaker stripe plates + stern name band
    add_box(bm, (0.0, 5.0, -16.4), (3.8, 0.65, 0.5), color=(1.0, 0.86, 0.76), rot=R("X", 28.0))
    # mast warning bands (painted on mast via separate thin collars)
    add_lathe_solid(bm, [(0.0, 0.0), (0.44, 0.0), (0.44, 0.5), (0.0, 0.5)], 6,
                    origin=(0.0, 21.4, 4.35), axis=(0.0, 1.0, 0.0), color=(1.0, 0.92, 0.84))
    K.recalc(bm)

    def orange_col(p, n, c):
        base = c
        # funnel band colouring: orange body with white band via tint (c already tinted)
        return mul(base, 0.88 + 0.16 * vnoise(p, 0.6))

    parts.append(add_ship_part("ship_orange", bm, "warning", smooth=True, sharp_angle=58,
                               weighted=True, color_fn=orange_col))

    # ---- dark steel fittings: mast, yards, rigging, rails, davits, officer (dark) -----
    bm = K.new_bm()
    # mast: raked slightly aft from bridge roof
    add_tube(bm, [(0.0, 12.2, 3.7), (0.0, 16.0, 4.0), (0.0, 19.6, 4.35), (0.0, 23.2, 4.7)],
             [0.42, 0.36, 0.3, 0.2], sides=6, color=(0.92, 0.94, 0.98))
    # mast yards (crossbars)
    add_beam(bm, (-4.4, 19.3, 4.33), (4.4, 19.3, 4.33), 0.28, 0.28, color=(0.86, 0.88, 0.94))
    add_beam(bm, (-3.0, 21.7, 4.52), (3.0, 21.7, 4.52), 0.22, 0.22, color=(0.86, 0.88, 0.94))
    # crow's nest drum at 20.1
    add_lathe_solid(bm, [(0.0, 19.95), (1.2, 20.0), (1.25, 20.5), (0.0, 20.55)],
                    8, origin=(0.0, 0.0, 4.44), axis=(0.0, 1.0, 0.0), color=(0.86, 0.9, 0.96))
    # rigging cables: mast top to bow, stern, and port bridge corner
    rig = [
        ((0.0, 22.9, 4.68), (0.0, 6.8, -14.8)),
        ((0.0, 22.9, 4.68), (0.0, 7.2, 16.4)),
        ((0.0, 22.9, 4.68), (-2.9, 12.1, 2.6)),
    ]
    for a, b in rig:
        mid = ((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5 - 0.5, (a[2] + b[2]) * 0.5)
        add_tube(bm, [a, mid, b], 0.11, sides=4, color=(0.84, 0.86, 0.92))
    # deck railings: one top rail + one stanchion per side segment
    for sx in (-1.0, 1.0):
        for (z0, z1, y0, y1) in ((-11.0, -2.0, 6.65, 6.75), (1.0, 15.2, 7.0, 7.1)):
            add_beam(bm, (sx * 4.6, y0 + 0.85, z0), (sx * 5.1, y1 + 0.85, z1), 0.14, 0.14,
                     color=(0.9, 0.92, 0.96))
            zz, yy, xx = (z0 + z1) * 0.5, (y0 + y1) * 0.5, sx * 4.85
            add_box(bm, (xx, yy + 0.45, zz), (0.14, 0.9, 0.14), color=(0.84, 0.86, 0.92))
    # lifeboat davits (one A-frame per side)
    for sx in (-1.0, 1.0):
        add_beam(bm, (sx * 4.1, 9.9, 8.2), (sx * 5.15, 9.8, 8.2), 0.24, 0.24, color=(0.84, 0.86, 0.92))
        add_beam(bm, (sx * 5.15, 9.8, 8.2), (sx * 5.0, 8.6, 8.2), 0.2, 0.2, color=(0.84, 0.86, 0.92))
    # bow anchor pockets + fairleads
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 2.9, 6.0, -15.2), (0.55, 0.9, 0.55), color=(0.82, 0.84, 0.9))
    K.recalc(bm)

    parts.append(add_ship_part("ship_dark", bm, "dark", smooth=True, sharp_angle=75,
                               weighted=True, color_fn=lambda p, n, c: mul(c, 0.84 + 0.2 * vnoise(p, 0.8))))

    # ---- bridge / deckhouse lit windows (lantern) ------------------------------------
    bm = K.new_bm()
    # bridge front (facing -Z) window strip + sides
    for dx in (-1.85, 0.0, 1.85):
        add_box(bm, (dx, 11.25, 1.27), (1.42, 0.86, 0.2), color=(1.0, 0.94, 0.82))
    for sx in (-1.0, 1.0):
        for dz in (2.6, 4.3):
            add_box(bm, (sx * 3.07, 11.25, dz), (0.2, 0.86, 1.2), color=(0.95, 0.9, 0.78))
    # deckhouse side portholes (lit) + aft door window
    for sx in (-1.0, 1.0):
        for dz in (3.4, 8.6):
            add_box(bm, (sx * 4.22, 8.7, dz), (0.18, 0.7, 0.95), color=(1.0, 0.92, 0.78))
    add_box(bm, (0.0, 8.9, 12.22), (1.2, 0.8, 0.2), color=(0.94, 0.88, 0.76))
    K.recalc(bm)
    parts.append(add_ship_part("ship_windows", bm, "lantern", smooth=False, weighted=False,
                               color_fn=lambda p, n, c: mul(c, 0.82 + 0.18 * clamp(n[0] * 0.2 + n[1] * 0.2 + 0.65))))

    # ---- stern propeller + rudder (metal) ---------------------------------------------
    bm = K.new_bm()
    # hub along Z at stern, below waterline in upright coords (lifts above floe after pitch)
    add_lathe_solid(bm, [(0.0, 0.0), (0.48, 0.0), (0.62, 0.55), (0.56, 1.5), (0.32, 2.05), (0.0, 2.1)],
                    8, origin=(0.0, -1.15, 16.9), axis=(0.0, 0.0, 1.0), color=(1.0, 0.9, 0.72))
    # 4 pitched propeller blades radiating in the XY plane around the Z hub axis
    for k in range(4):
        a = 2.0 * math.pi * k / 4 + 0.25
        ca, sa = math.cos(a), math.sin(a)
        rad = Vector((ca, sa, 0.0))
        tan = Vector((-sa, ca, 0.0))
        ax = Vector((0.0, 0.0, 1.0))
        rings = []
        for (r0, w, h, pitch) in ((0.52, 0.62, 0.3, 0.0), (1.45, 1.18, 0.2, 0.42), (2.75, 0.58, 0.12, 0.42)):
            tdir = tan * math.cos(pitch) + ax * math.sin(pitch)
            hdir = ax * math.cos(pitch) - tan * math.sin(pitch)
            center = Vector((0.0, -1.15, 17.85)) + rad * r0
            ring = []
            for (u, v) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = center + tdir * (u * w * 0.5) + hdir * (v * h * 0.5)
                ring.append((p.x, p.y, p.z))
            rings.append(ring)
        K.bm_loft(bm, rings, closed=True, cap_start=True, cap_end=True)
    # rudder blade
    add_box(bm, (0.0, -2.15, 17.2), (0.28, 4.2, 2.1), color=(0.9, 0.78, 0.66))
    K.recalc(bm)

    parts.append(add_ship_part("ship_prop", bm, "metal", smooth=True, sharp_angle=62,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.8 + 0.24 * clamp(n[2] * 0.4 + 0.55) * (0.86 + 0.16 * vnoise(p, 1.0)))))

    # ---- level ice floe slab + snow patches (iceBlue + snowRoof) ----------------------
    bm = K.new_bm()
    N_FLOE = 12
    def floe_ring(y, scale, seed, jitter=0.16):
        pts = []
        for k in range(N_FLOE):
            a = 2.0 * math.pi * k / N_FLOE + 0.18
            # elongated irregular floe: long axis along Z
            rx, rz = 11.2 * scale, 16.2 * scale
            jr = 1.0 + jitter * (2.0 * hash3(seed + k * 1.3, y, 7.0) - 1.0)
            z_shift = -4.6
            pts.append((rx * jr * math.cos(a), y + 0.3 * (hash3(k * 1.7, seed, 2.0) - 0.5), z_shift + rz * jr * math.sin(a)))
        return pts
    rb = floe_ring(-2.1, 0.82, 1.0)
    rm = floe_ring(-0.5, 1.0, 2.0)
    rt = floe_ring(0.95, 0.86, 3.0)
    vr, _ = K.bm_loft(bm, [rb, rm, rt], closed=True, cap_start=True, cap_end=True)
    K.recalc(bm)

    def floe_col(p, n, c):
        x, y, z = p
        # deep blue floe sides/bottom, pale blue-white top, crack lines
        base = mix((0.52, 0.72, 0.98), (0.9, 0.96, 1.0), smoothstep(-1.9, 0.9, y))
        crack = 0.84 + 0.16 * smoothstep(0.55, 0.9, 0.5 + 0.5 * math.sin(x * 0.9 + z * 0.55 + 1.3 * math.sin(z * 0.3)))
        base = mul(base, crack)
        base = snow_top(p, n, base, 0.55, 0.9, (1.0, 1.0, 1.0))
        return mul(base, 0.86 + 0.2 * vnoise(p, 0.35))

    parts.append(K.finish_part("floe_main", bm, "iceBlue", smooth=True, sharp_angle=58,
                               weighted=True, color_fn=floe_col))

    # ---- jagged ice chunks / pressure ridges around the floe (iceBlue + ice) ----------
    bm = K.new_bm()
    CHUNKS = [
        (-9.6, 9.6, 3.1, 2.8, 2.6), (10.2, 8.4, 2.8, 2.4, 2.4), (-11.4, 1.2, 2.6, 2.2, 2.2),
        (-8.6, -11.0, 3.4, 3.1, 3.0), (8.4, -12.0, 3.2, 2.9, 2.8),
        (5.2, 13.4, 3.4, 2.5, 2.4), (1.4, -17.6, 4.6, 4.4, 3.7),
    ]
    for i, (x, z, rx, ry, rz) in enumerate(CHUNKS):
        add_crystal(bm, (x, -1.7, z), (x + 0.25 * ((i % 3) - 1), 0.6 + ry * 1.15, z + 0.2 * ((i % 2) * 2 - 1)),
                    rx * 0.72, sides=5, color=(0.94, 0.97, 1.0), seed=i * 1.7 + 1.0, phase=i * 0.5,
                    profile=((0.0, 1.0), (0.35, 0.88), (0.72, 0.62)))
    K.recalc(bm)
    parts.append(K.finish_part("floe_chunks", bm, "iceBlue", smooth=True, sharp_angle=36,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(mix((0.5, 0.72, 0.96), (1.0, 1.0, 1.0),
                                                               clamp((p[1] + 1.8) / 4.4)),
                                                            0.68 + 0.34 * clamp(n[0] * 0.28 + n[1] * 0.36 + 0.42)
                                                            * (0.86 + 0.18 * vnoise(p, 0.7)))))

    # ---- snow patches on floe + superstructure roofs + decks (snowRoof) --------------
    bm = K.new_bm()
    # snow slabs on floe top
    for (x, y, z, rx, ry, rz, seed) in ((-7.0, 0.95, -6.8, 4.6, 1.25, 5.0, 1.0),
                                        (0.8, 1.0, -1.0, 4.6, 1.1, 4.8, 3.0),
                                        (-3.5, 1.0, 9.6, 3.2, 0.9, 3.2, 4.0),
                                        (4.8, 0.95, 7.8, 2.8, 0.85, 3.0, 5.0)):
        add_rock(bm, (x, y, z), rx, ry, rz, sides=5, seed=seed, shape=((0.0, 0.82), (0.5, 1.0), (1.0, 0.5)))
    K.recalc(bm)
    parts.append(K.finish_part("floe_snow", bm, "snowRoof", smooth=True, sharp_angle=65,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.82 + 0.2 * clamp(n[1] * 0.55 + 0.52))))

    # ship snow: roof cap on deckhouse/bridge + funnel (in ship frame)
    bm = K.new_bm()
    add_box(bm, (0.0, 12.52, 3.7), (5.6, 0.3, 4.5), color=(0.96, 0.98, 1.0))
    add_box(bm, (0.0, 10.2, 6.6), (7.8, 0.24, 10.5), color=(0.94, 0.97, 1.0))
    # funnel top snow (origin/axis match the funnel)
    add_lathe_solid(bm, [(0.0, 4.35), (1.12, 4.4), (0.74, 4.82), (0.0, 5.0)], 8,
                    origin=(0.0, 12.35, 8.0), axis=(0.0, 1.0, -0.12), color=(0.97, 0.99, 1.0))
    # deck ice chunk on foredeck
    add_rock(bm, (2.0, 7.2, -10.5), 1.8, 1.05, 2.1, sides=5, seed=5.0)
    K.recalc(bm)
    parts.append(add_ship_part("ship_snow", bm, "snowRoof", smooth=True, sharp_angle=65,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.82 + 0.2 * clamp(n[1] * 0.55 + 0.52))))

    # ---- dark frozen / rock outcrops in floe (stone) ---------------------------------
    bm = K.new_bm()
    for i, (x, z, rx, ry, rz) in enumerate(((-10.8, 5.5, 1.5, 1.0, 1.6), (10.4, 9.6, 1.6, 0.9, 1.4))):
        add_rock(bm, (x, 0.2, z), rx, ry, rz, sides=5, seed=3.0 + i)
    K.recalc(bm)
    parts.append(K.finish_part("floe_rocks", bm, "stone", smooth=True, sharp_angle=72,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(snow_top(p, n, (0.72, 0.8, 0.92), 0.2, 0.75),
                                                            0.8 + 0.2 * vnoise(p, 0.8))))
    return parts


# ===========================================================================
# 9. avalanche_gate  (The Peak / Needle corridor - ski-patrol avalanche barrier)
# ===========================================================================

def build_avalanche_gate():
    parts = []

    # ---- stone/concrete footings (stone) ----------------------------------------------
    bm = K.new_bm()
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 14.4, 0.9, 0.0), (3.4, 2.6, 3.8), bevel=0.22, bevel_color=(0.9, 0.92, 0.96))
        # anchor blocks for the guy cables (unbeveled)
        add_box(bm, (sx * 15.9, 0.25, 0.0), (1.2, 1.15, 1.7), color=(0.88, 0.9, 0.96))
    K.recalc(bm)
    parts.append(K.finish_part("avalanche_footings", bm, "stone", smooth=True, sharp_angle=55,
                               weighted=True,
                               color_fn=lambda p, n, c: snow_top(
                                   p, n, mul((0.86, 0.9, 0.96), 0.82 + 0.2 * vnoise(p, 0.5)), 0.4, 0.8)))

    # ---- heavy timber A-frame towers + top beam (timber) ------------------------------
    bm = K.new_bm()
    for sx in (-1.0, 1.0):
        cx = 14.0 * sx
        # 4 raked legs per tower
        for lx in (-1.55, 1.55):
            for lz in (-1.0, 1.0):
                add_beam(bm, (cx + lx, 1.6, lz), (cx + lx * 0.22, 12.0, lz * 0.5), 0.56, 0.56,
                         color=(0.94, 0.94, 0.94))
        # horizontal ties at 2 levels (along X)
        for y in (5.4, 9.4):
            w = lerp(3.1, 0.9, (y - 1.6) / 10.4)
            add_box(bm, (cx, y, 0.0), (w + 0.4, 0.45, 0.45), color=(0.9, 0.9, 0.9))
        # single diagonal brace on footing-facing face
        add_beam(bm, (cx - 1.45, 2.4, 0.0), (cx + 0.35, 9.2, 0.0), 0.36, 0.36, color=(0.86, 0.86, 0.86))
        # snow cap on tower top
        add_box(bm, (cx, 12.15, 0.0), (1.3, 0.34, 1.7), color=(0.94, 0.96, 1.0))
    # timber top girder bridging the towers (heavy beam)
    add_box(bm, (0.0, 11.95, 0.0), (30.2, 0.95, 0.95), color=(0.96, 0.96, 0.96), bevel=0.14)
    K.recalc(bm)

    def timber_col(p, n, c):
        grain = 0.82 + 0.22 * vnoise((p[0] * 0.6, p[1] * 0.4, p[2] * 0.9), 2.4)
        base = mul(c, grain)
        base = snow_top(p, n, base, 0.5, 0.88, (0.9, 0.92, 0.96))
        return mul(base, 0.93 + 0.12 * hash3(p[0] * 0.5, p[1] * 1.4, p[2] * 0.5))

    parts.append(K.finish_part("avalanche_timber", bm, "timber", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=timber_col))

    # ---- steel truss chord, baffle frames, cable (steel) ------------------------------
    bm = K.new_bm()
    # lower rail chord
    add_box(bm, (0.0, 10.15, 0.0), (28.6, 0.34, 0.34), color=(0.9, 0.93, 0.98))
    # 5 baffle top rails
    for x in (-9.6, -4.8, 0.0, 4.8, 9.6):
        add_box(bm, (x, 10.0, 0.0), (4.25, 0.2, 0.26), color=(0.88, 0.92, 0.98))
    # cables: 2 outboard guys + front back stays + 1 sagging catenary in front of the girder
    for sx in (-1.0, 1.0):
        add_tube(bm, [(sx * 14.0, 12.1, 0.0), (sx * 15.4, 6.2, 0.0), (sx * 16.2, 0.9, 0.0)], 0.12,
                 sides=4, color=(0.9, 0.93, 0.98))
        add_tube(bm, [(sx * 14.0, 11.8, -0.5), (sx * 14.3, 6.0, -3.0), (sx * 14.6, 0.5, -5.6)],
                 0.1, sides=4, color=(0.86, 0.9, 0.96))
    cat = []
    for i in range(5):
        t = i / 4.0
        x = lerp(-13.4, 13.4, t)
        y = 11.65 - 1.15 * (1.0 - (2.0 * t - 1.0) ** 2)
        cat.append((x, y, -0.66))
    add_tube(bm, cat, 0.11, sides=3, color=(0.9, 0.93, 0.98))
    K.recalc(bm)
    parts.append(K.finish_part("avalanche_steel", bm, "steel", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=lambda p, n, c: mul(c, 0.86 + 0.18 * vnoise(p, 0.9))))

    # ---- orange/cream slatted avalanche baffles (canvas, vertex-coloured) ------------
    # Each 4 m x 3.85 m baffle is 3 louvred slats so the orange/cream hazard bands
    # read crisply (vertex colours can only vary across geometry, not within a face).
    bm = K.new_bm()
    ORANGE = (1.0, 0.255, 0.075)
    CREAM = (1.0, 0.95, 0.86)
    for i, x in enumerate((-9.6, -4.8, 0.0, 4.8, 9.6)):
        tilt = 24.0 if i % 2 == 0 else -24.0
        th = math.radians(tilt)
        ct, st = math.cos(th), math.sin(th)
        slat_cols = [ORANGE, CREAM, ORANGE] if i % 2 == 0 else [CREAM, ORANGE, CREAM]
        for k, dy in enumerate((1.30, 0.0, -1.30)):
            cy = 8.1 + dy * ct
            cz = dy * st
            add_box(bm, (x, cy, cz), (4.0, 1.14, 0.18), color=slat_cols[k], rot=R("X", tilt))
    K.recalc(bm)
    parts.append(K.finish_part("avalanche_baffles", bm, "canvas", smooth=True, sharp_angle=50,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, (0.82 + 0.18 * vnoise(p, 0.8))
                                                            * (0.86 + 0.14 * clamp(n[1] * 0.4 + 0.7)))))

    # ---- dark hanger straps/sign + lantern beacon (dark + lantern) --------------------
    bm = K.new_bm()
    for x in (-9.6, -4.8, 0.0, 4.8, 9.6):
        for dx in (-1.5, 1.5):
            add_box(bm, (x + dx, 10.2, 0.0), (0.2, 0.85, 0.2), color=(0.86, 0.88, 0.94))
    # control/protection box at right tower base
    add_box(bm, (14.0, 2.5, 1.9), (1.5, 1.5, 0.9), color=(0.84, 0.86, 0.92))
    # beacon mast on centre top
    add_tube(bm, [(0.0, 12.3, 0.0), (0.0, 13.15, 0.0)], 0.16, sides=4, color=(0.86, 0.88, 0.94))
    K.recalc(bm)
    parts.append(K.finish_part("avalanche_dark", bm, "dark", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=lambda p, n, c: mul(c, 0.84 + 0.18 * vnoise(p, 1.0))))

    # warning beacon crystal + reflector plates on baffles
    bm = K.new_bm()
    add_crystal(bm, (0.0, 13.05, 0.0), (0.0, 14.15, 0.0), 0.44, sides=6, color=(1.0, 0.94, 0.86),
                profile=((0.0, 0.42), (0.3, 1.0), (0.68, 0.7)), seed=2.0)
    K.recalc(bm)
    parts.append(K.finish_part("avalanche_warning", bm, "warning", flat=True, weighted=False,
                               color_fn=lambda p, n, c: mul(c, 0.82 + 0.2 * clamp((p[1] - 13.0) / 1.15))))
    return parts


# ===========================================================================
# 10. quarry_derrick  (Redhorn - redrock mining derrick with suspended bucket)
# ===========================================================================

def build_quarry_derrick():
    parts = []
    BX, BY, BZ = -7.0, 9.2, -16.8

    # ---- red sandstone footings + ore boulders (redRock) ------------------------------
    bm = K.new_bm()
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            if sz < 0:
                add_box(bm, (sx * 5.8, 0.8, sz * 5.8), (3.6, 2.9, 3.6), bevel=0.22,
                        bevel_color=(0.9, 0.8, 0.74))
            else:
                add_box(bm, (sx * 5.8, 0.8, sz * 5.8), (3.6, 2.9, 3.6), color=(0.92, 0.84, 0.78))
    # ore boulders at base near shed
    add_rock(bm, (6.6, 0.7, -2.2), 2.5, 1.9, 2.2, sides=4, seed=1.4)
    add_rock(bm, (7.9, 0.5, 0.2), 1.6, 1.3, 1.7, sides=4, seed=2.8)
    K.recalc(bm)
    parts.append(K.finish_part("derrick_rock", bm, "redRock", smooth=True, sharp_angle=70,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(mix((0.36, 0.44, 0.56), (0.72, 0.76, 0.8),
                                                               clamp(n[1] * 0.45 + 0.55)),
                                                            0.78 + 0.26 * vnoise(p, 0.45)
                                                            * (0.86 + 0.14 * strata(p, 0.9, 0.3, 0.5)))))

    # ---- steel lattice tower legs, girts, X-braces, crown, sheave, jib (steel) --------
    bm = K.new_bm()
    def leg_xy(y):
        t = clamp((y - 1.4) / 34.0)
        return lerp(5.2, 1.35, t)

    LEG_TOP = 35.4
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            add_beam(bm, (sx * 5.2, 1.2, sz * 5.2), (sx * 1.35, LEG_TOP, sz * 1.35), 0.56, 0.56,
                     color=(0.92, 0.9, 0.86))
    # ring girts (3 levels)
    for y in (10.0, 23.5, 34.2):
        w = leg_xy(y)
        for (a, b) in (((-w, y, -w), (w, y, -w)), ((-w, y, w), (w, y, w)),
                       ((-w, y, -w), (-w, y, w)), ((w, y, -w), (w, y, w))):
            add_beam(bm, a, b, 0.36, 0.36, color=(0.86, 0.84, 0.8))
    # X braces on front (-Z) face, two lower bays (readable from the course)
    for (y0, y1) in ((10.0, 23.5), (23.5, 34.2)):
        w0, w1 = leg_xy(y0), leg_xy(y1)
        add_beam(bm, (-w0, y0, -w0), (w1, y1, -w1), 0.24, 0.24, color=(0.84, 0.82, 0.78))
        add_beam(bm, (w0, y0, -w0), (-w1, y1, -w1), 0.24, 0.24, color=(0.82, 0.8, 0.76))
    # crown A-frame supports + axle
    for sx in (-1.0, 1.0):
        add_beam(bm, (sx * 1.35, 35.5, 0.0), (sx * 1.35, 38.6, 0.0), 0.42, 0.5, color=(0.9, 0.88, 0.84))
        add_beam(bm, (sx * 1.35, 35.5, 1.7), (sx * 1.35, 38.5, 0.6), 0.3, 0.3, color=(0.84, 0.82, 0.78))
    add_tube(bm, [(-1.7, 38.6, 0.6), (1.7, 38.6, 0.6)], 0.34, sides=6, color=(0.9, 0.9, 0.92))
    # sheave wheel rim (torus in YZ plane, axis X) + spokes + hub
    add_torus(bm, (0.0, 38.6, 0.6), (1.0, 0.0, 0.0), 2.72, 0.38, n_major=12, n_minor=4,
              color=(0.9, 0.88, 0.84))
    for k in range(4):
        a = math.pi * k / 4.0 + 0.25
        ca, sa = math.cos(a), math.sin(a)
        add_beam(bm, (-0.18, 38.6 + 0.55 * sa, 0.6 + 0.55 * ca),
                 (-0.18, 38.6 + 2.55 * sa, 0.6 + 2.55 * ca), 0.26, 0.34, color=(0.84, 0.82, 0.78))
    add_lathe_solid(bm, [(0.0, -0.62), (0.72, -0.55), (0.72, 0.55), (0.0, 0.62)],
                    8, origin=(0.0, 38.6, 0.6), axis=(1.0, 0.0, 0.0), color=(0.88, 0.86, 0.82))
    # jib boom: attaches to front face of tower around y=15.5, reaches out -Z/-X
    PIVOT = (0.0, 16.0, -3.0)
    TIP = (-7.6, 26.2, -17.2)
    # two main chords, offset above/below
    for dy, dz in ((0.55, 0.0), (-0.55, 0.0), (0.0, 0.62), (0.0, -0.62)):
        add_beam(bm, (PIVOT[0], PIVOT[1] + dy, PIVOT[2] + dz),
                 (TIP[0], TIP[1] + dy * 0.35, TIP[2] + dz * 0.35), 0.24, 0.24, color=(0.9, 0.88, 0.84))
    # boom cross struts at 2 stations
    for t in (0.32, 0.68):
        px = lerp(PIVOT[0], TIP[0], t)
        py = lerp(PIVOT[1], TIP[1], t)
        pz = lerp(PIVOT[2], TIP[2], t)
        add_beam(bm, (px, py + 0.5, pz), (px, py - 0.5, pz), 0.18, 0.18, color=(0.84, 0.82, 0.78))
        add_beam(bm, (px - 0.2, py, pz + 0.5), (px + 0.2, py, pz - 0.5), 0.18, 0.18, color=(0.84, 0.82, 0.78))
    # boom tip sheave (small)
    add_torus(bm, (-7.3, 26.2, -17.0), (0.85, 0.0, 0.5), 0.82, 0.18, n_major=8, n_minor=3,
              color=(0.9, 0.9, 0.94))
    # counterweight tie from crown to rear (keeps silhouette balanced)
    add_beam(bm, (0.0, 35.2, 1.6), (0.0, 24.0, 7.4), 0.26, 0.26, color=(0.84, 0.82, 0.78))
    K.recalc(bm)

    def steel_col(p, n, c):
        x, y, z = p
        # dark weathered steel with rust bloom and red dust; warm sunlit side
        base = mix((0.62, 0.66, 0.74), (0.88, 0.66, 0.5), clamp(vnoise(p, 0.35) * 1.15))
        base = snow_top(p, n, base, 0.68, 0.95, (0.85, 0.8, 0.76))  # pale dust on flat tops
        l = (0.42, 0.5, -0.76)
        ndl = clamp(n[0] * l[0] + n[1] * l[1] + n[2] * l[2] + 0.5)
        return mul(base, 0.84 + 0.24 * ndl)

    parts.append(K.finish_part("derrick_steel", bm, "steel", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=steel_col))

    # ---- timber crown platform, railings, winch shed, deck (timber) ------------------
    bm = K.new_bm()
    # crown deck platform
    add_box(bm, (0.0, 35.72, 0.0), (4.4, 0.44, 4.4), color=(0.94, 0.9, 0.84))
    # railing: 2 front posts + 3 top rails
    for sx in (-1.9, 1.9):
        add_box(bm, (sx, 36.5, -1.9), (0.17, 1.35, 0.17), color=(0.88, 0.84, 0.78))
    for (a, b) in (((-1.9, 37.15, -1.9), (1.9, 37.15, -1.9)),
                   ((-1.9, 37.15, -1.9), (-1.9, 37.15, 1.9)), ((1.9, 37.15, -1.9), (1.9, 37.15, 1.9))):
        add_beam(bm, a, b, 0.14, 0.14, color=(0.88, 0.82, 0.74))
    # winch shed at base (+X, +Z side)
    SH = (6.6, 1.7, 3.4)
    add_box(bm, SH, (4.4, 3.4, 5.0), color=(0.92, 0.86, 0.78), bevel=0.14)
    # shed pitched roof
    r0 = [(SH[0] - 2.6, 3.55, SH[2] - 2.9), (SH[0] + 2.6, 3.55, SH[2] - 2.9), (SH[0], 4.85, SH[2] - 2.9)]
    r1 = [(SH[0] - 2.6, 3.55, SH[2] + 2.9), (SH[0] + 2.6, 3.55, SH[2] + 2.9), (SH[0], 4.85, SH[2] + 2.9)]
    K.bm_loft(bm, [r0, r1], closed=True, cap_start=True, cap_end=True, color=(0.82, 0.76, 0.7))
    # timber support sleeper under boom pivot
    add_box(bm, (0.0, 15.2, -2.7), (2.4, 0.55, 1.2), color=(0.9, 0.86, 0.8))
    K.recalc(bm)

    def timber_col(p, n, c):
        grain = 0.8 + 0.24 * vnoise((p[0] * 0.8, p[1] * 0.4, p[2] * 0.8), 2.6)
        base = mul(c, grain)
        base = snow_top(p, n, base, 0.66, 0.95, (0.94, 0.86, 0.78))  # dusty pale
        return mul(base, 0.92 + 0.12 * hash3(p[0] * 0.6, p[1] * 1.2, p[2] * 0.6))

    parts.append(K.finish_part("derrick_timber", bm, "timber", smooth=True, sharp_angle=55,
                               weighted=True, color_fn=timber_col))

    # ---- dark steel bucket, cables, winch drum, sheave groove (dark) -----------------
    bm = K.new_bm()
    # suspended bucket under boom tip (BX/BY/BZ defined at top of builder)
    BUCKET = [(0.0, 0.0), (1.32, 0.12), (1.72, 1.3), (2.25, 3.85), (2.48, 4.2), (2.15, 4.36),
              (1.98, 3.85), (0.0, 3.3)]
    add_lathe_solid(bm, BUCKET, 8, origin=(BX, BY, BZ), axis=(0.0, 1.0, 0.0), color=(0.92, 0.88, 0.84))
    # bucket bail arms (to apex above bucket)
    add_tube(bm, [(BX - 2.05, BY + 4.15, BZ), (BX, BY + 6.25, BZ), (BX + 2.05, BY + 4.15, BZ)], 0.18,
             sides=4, color=(0.86, 0.84, 0.8))
    # hoist cables: sheave -> boom tip -> bucket bail; crown sheave -> winch
    add_tube(bm, [(0.0, 41.25, 0.6), (TIP[0], TIP[1] + 0.4, TIP[2]), (BX, BY + 6.3, BZ), (BX, BY + 4.9, BZ)],
             0.13, sides=4, color=(0.8, 0.82, 0.88))
    add_tube(bm, [(0.0, 36.15, 0.6), (5.4, 5.1, 3.2), (7.6, 5.0, 4.4)], 0.12, sides=4,
             color=(0.78, 0.8, 0.86))
    # boom stay cables (crown to boom mid)
    add_tube(bm, [(0.0, 35.6, -1.0), (-3.6, 27.2, -9.6), (TIP[0], TIP[1] + 0.2, TIP[2])], 0.12,
             sides=4, color=(0.82, 0.84, 0.9))
    # winch drum at ground between shed and tower
    add_lathe_solid(bm, [(0.0, -1.35), (0.98, -1.15), (0.98, 1.15), (0.0, 1.35)],
                    6, origin=(3.9, 3.9, 3.4), axis=(1.0, 0.0, 0.0), color=(0.86, 0.84, 0.8))
    # shed door + support frames
    add_box(bm, (SH[0] - 2.22, 1.7, SH[2] + 0.6), (0.16, 2.4, 1.5), color=(0.82, 0.8, 0.82))
    K.recalc(bm)
    parts.append(K.finish_part("derrick_dark", bm, "dark", smooth=True, sharp_angle=75,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.84 + 0.2 * vnoise(p, 0.8) + 0.08 * smoothstep(10.0, 22.0, p[1]))))

    # ---- warning beacons: hoist-cable lamp + crown beacon post (warning) -------------
    bm = K.new_bm()
    add_crystal(bm, (BX, BY + 13.4, BZ), (BX, BY + 15.0, BZ), 0.42, sides=6, color=(1.0, 0.9, 0.8),
                profile=((0.0, 0.42), (0.3, 1.0), (0.68, 0.68)), seed=1.0)
    # crown beacon on a short post at the back-left platform corner
    add_box(bm, (-1.75, 36.65, 1.75), (0.2, 1.5, 0.2), color=(0.82, 0.78, 0.72))
    add_crystal(bm, (-1.75, 37.35, 1.75), (-1.75, 38.55, 1.75), 0.45, sides=6, color=(1.0, 0.9, 0.8),
                profile=((0.0, 0.45), (0.32, 1.0), (0.66, 0.66)), seed=3.0)
    K.recalc(bm)
    parts.append(K.finish_part("derrick_warning", bm, "warning", smooth=True, sharp_angle=40,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(c, 0.84 + 0.18 * clamp(n[1] * 0.4 + 0.6))))

    # ---- ore rocks in bucket + shed window glow (redRock + lantern) -------------------
    bm = K.new_bm()
    for i, (ox, oz) in enumerate(((-0.7, 0.25), (0.65, -0.5))):
        add_rock(bm, (BX + ox, BY + 4.25 + 0.15 * (i % 2), BZ + oz), 1.05, 0.85, 1.0, sides=5,
                 seed=2.0 + i * 1.4)
    K.recalc(bm)
    parts.append(K.finish_part("derrick_ore", bm, "redRock", smooth=True, sharp_angle=65,
                               weighted=True,
                               color_fn=lambda p, n, c: mul(mix((0.32, 0.38, 0.48), (0.72, 0.72, 0.72),
                                                               clamp(n[1] * 0.5 + 0.55)),
                                                            0.78 + 0.26 * vnoise(p, 0.6))))

    bm = K.new_bm()
    add_box(bm, (SH[0] - 2.23, 2.1, SH[2] - 1.2), (0.16, 0.85, 1.05), color=(1.0, 0.92, 0.8))
    K.recalc(bm)
    parts.append(K.finish_part("derrick_lantern", bm, "lantern", smooth=False, weighted=False,
                               color_fn=lambda p, n, c: mul(c, 0.86 + 0.14 * clamp(n[1] * 0.3 + 0.6))))

    # note: BX/BY/BZ referenced in warning/ore code must exist in scope
    return parts


# ===========================================================================
# registry + main
# ===========================================================================

BUILDERS = {
    "peak_lodge_gate": build_peak_lodge_gate,
    "needle_spire": build_needle_spire,
    "giant_ribcage": build_giant_ribcage,
    "red_obelisk": build_red_obelisk,
    "storm_belltower": build_storm_belltower,
    "glass_crown_spire": build_glass_crown_spire,
    "blue_bore_arch": build_blue_bore_arch,
    "icebreaker_wreck": build_icebreaker_wreck,
    "avalanche_gate": build_avalanche_gate,
    "quarry_derrick": build_quarry_derrick,
}


def build_model(name, out_dir, verbose=False):
    K.clear_scene()
    t0 = time.time()
    parts = BUILDERS[name]()
    if verbose:
        for pt in parts:
            print(f"[part] {name}.{pt.name}: {K.tri_count(pt)} tris, "
                  f"mat={pt.data.materials[0].name}, verts={len(pt.data.vertices)}")
    ob = K.join_parts(name, parts)
    tris = K.tri_count(ob)
    mn, mx = K.bounds_gltf(ob)
    lo, hi = BIOME_TRI_BUDGET[name]
    status = "OK" if lo <= tris <= hi else "OUT-OF-BUDGET"
    path = os.path.join(out_dir, name + ".glb")
    K.export_glb(ob, path)
    size = os.path.getsize(path)
    print(f"[biome] {name:18s} tris={tris:5d} (budget {lo}-{hi}) {status}  "
          f"bounds min=({mn[0]:.2f},{mn[1]:.2f},{mn[2]:.2f}) max=({mx[0]:.2f},{mx[1]:.2f},{mx[2]:.2f})  "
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
    names = [n for n in BIOME_MODEL_ORDER if n in BUILDERS]
    if only:
        names = [n for n in only if n in BUILDERS]
        missing = [n for n in only if n not in BUILDERS]
        if missing:
            print("[biome] unknown models:", missing)
    results = []
    for n in names:
        results.append(build_model(n, out_dir, verbose=verbose))
    bad = [r["name"] for r in results if not r["in_budget"]]
    print(f"[biome] done: {len(results)} models, {sum(r['tris'] for r in results)} tris total, "
          f"{sum(r['glb_bytes'] for r in results)/1024:.1f}KB glb" + (f", OUT OF BUDGET: {bad}" if bad else ""))
    if bad:
        sys.exit(2)


if __name__ == "__main__":
    main()
