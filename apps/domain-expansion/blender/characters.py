"""Stylised fan-made casters for Domain Expansion — authored in Blender.

Run: blender -b --python apps/domain-expansion/blender/characters.py
Builds three fixed-pose, anime-proportioned figures:
  sukuna.glb  — Ryomen Sukuna, hands pressed in prayer before his face
  gojo.glb    — Satoru Gojo, blindfolded, floating cross-legged with a crossed-finger sign
  megumi.glb  — Megumi Fushiguro, hands clasped before his chest

Each figure exports as a single multi-material mesh with its domain hand sign
already posed, so the Three.js layer only has to light and breathe it.
Front faces -Y in Blender (becomes +Z after glTF's Y-up conversion).
"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
ASSETS = os.path.join(ROOT, 'apps', 'domain-expansion', 'assets')
OUT = os.path.join(ROOT, 'art-review', 'domain-expansion')
os.makedirs(ASSETS, exist_ok=True); os.makedirs(OUT, exist_ok=True)
PI = math.pi

# --------------------------------------------------------------------------- scene / materials
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def srgb(r, g, b):
    def c(x): return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)

MATS = {}
def mat(name, color=None, rough=0.62, metal=0.0, emit=None, emit_strength=0.0, double=False):
    if name in MATS: return MATS[name]
    if color is None: raise KeyError(name)
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = srgb(*color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit is not None:
        b.inputs['Emission Color'].default_value = srgb(*emit)
        b.inputs['Emission Strength'].default_value = emit_strength
    m.use_backface_culling = not double
    MATS[name] = m
    return m

def make_materials():
    MATS.clear()
    mat('Skin_Sukuna', (0.88, 0.72, 0.61), 0.6)
    mat('Skin_Gojo', (0.94, 0.83, 0.76), 0.58)
    mat('Skin_Megumi', (0.90, 0.79, 0.71), 0.6)
    mat('SkinShade', (0.63, 0.43, 0.35), 0.65)
    mat('EyeShadow', (0.33, 0.17, 0.14), 0.62)
    mat('EyeWhiteDim', (0.66, 0.68, 0.73), 0.4)
    mat('IrisRedDim', (0.44, 0.045, 0.06), 0.3)
    mat('HairPink', (0.83, 0.44, 0.50), 0.42)
    mat('HairPinkDark', (0.58, 0.24, 0.32), 0.44)
    mat('HairWhite', (0.93, 0.95, 0.98), 0.36)
    mat('HairWhiteBlue', (0.72, 0.82, 0.95), 0.38)
    mat('HairBlack', (0.045, 0.06, 0.12), 0.4)
    mat('HairBlue', (0.11, 0.17, 0.33), 0.38)
    mat('JacketNavy', (0.065, 0.085, 0.16), 0.68)
    mat('JacketNavyHi', (0.095, 0.125, 0.22), 0.64)
    mat('JacketRed', (0.66, 0.085, 0.10), 0.6)
    mat('HoodRed', (0.55, 0.052, 0.075), 0.62)
    mat('HoodRedHi', (0.69, 0.082, 0.105), 0.58)
    mat('ShoeRed', (0.50, 0.05, 0.06), 0.5)
    mat('SoleCream', (0.82, 0.78, 0.70), 0.65)
    mat('JacketRedDark', (0.42, 0.05, 0.07), 0.62)
    mat('JacketBlack', (0.035, 0.04, 0.06), 0.62)
    mat('JacketBlackHi', (0.075, 0.08, 0.11), 0.58)
    mat('PantsNavy', (0.05, 0.065, 0.115), 0.7)
    mat('PantsBlack', (0.03, 0.032, 0.045), 0.68)
    mat('Shoe', (0.028, 0.026, 0.032), 0.5)
    mat('EyeWhite', (0.86, 0.88, 0.91), 0.35)
    mat('IrisRed', (0.60, 0.07, 0.085), 0.3, emit=(0.85, 0.06, 0.065), emit_strength=0.35)
    mat('IrisGreen', (0.13, 0.32, 0.27), 0.3)
    mat('Ink', (0.018, 0.015, 0.022), 0.55)
    mat('InkSoft', (0.16, 0.1, 0.1), 0.6)
    mat('Lip', (0.55, 0.28, 0.28), 0.55)
    mat('Blindfold', (0.028, 0.032, 0.05), 0.72)
    mat('BlindfoldHi', (0.075, 0.085, 0.13), 0.62)
    mat('Metal', (0.56, 0.58, 0.64), 0.32, 0.85)
    mat('Belt', (0.09, 0.06, 0.05), 0.55)
    mat('Nail', (0.10, 0.035, 0.16), 0.32)

# --------------------------------------------------------------------------- mesh helpers
def new_obj(name, verts, faces, material, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if material is not None: me.materials.append(material)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return ob

def tube(name, pts, radii, material, sides=10, smooth=True, cap=True):
    pts = [Vector(p) for p in pts]; n = len(pts)
    if not isinstance(radii, (list, tuple)): radii = [radii] * n
    if len(radii) != n:
        # resample radii linearly
        rr = []
        for i in range(n):
            t = i / max(1, n - 1) * (len(radii) - 1); a = int(t); b = min(len(radii) - 1, a + 1); f = t - a
            rr.append(radii[a] * (1 - f) + radii[b] * f)
        radii = rr
    verts = []; faces = []; prev_n = None
    for i, p in enumerate(pts):
        if i == 0: t = pts[1] - pts[0]
        elif i == n - 1: t = pts[-1] - pts[-2]
        else: t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-8: t = Vector((0, 0, 1))
        t.normalize()
        ref = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
        if prev_n is not None and abs(t.dot(prev_n)) < 0.93: ref = prev_n
        a = t.cross(ref).normalized(); b = t.cross(a).normalized(); prev_n = a
        for s in range(sides):
            ang = 2 * PI * s / sides
            verts.append(p + a * math.cos(ang) * radii[i] + b * math.sin(ang) * radii[i])
    for i in range(n - 1):
        for s in range(sides):
            a = i * sides + s; b = i * sides + (s + 1) % sides
            c = (i + 1) * sides + (s + 1) % sides; d = (i + 1) * sides + s
            faces.append((a, b, c, d))
    if cap:
        verts.append(pts[0]); c0 = len(verts) - 1; verts.append(pts[-1]); c1 = len(verts) - 1
        base = (n - 1) * sides
        for s in range(sides):
            faces.append((c0, (s + 1) % sides, s)); faces.append((c1, base + s, base + (s + 1) % sides))
    return new_obj(name, verts, faces, material, smooth=smooth)

def ellipsoid(name, center, scale, material, rot=(0, 0, 0), seg=18, rings=11):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if material is not None: me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    R = Euler(rot, 'XYZ').to_matrix().to_4x4()
    me.transform(Matrix.Translation(center) @ R @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0)))
    return ob

def box(name, center, size, material, rot=(0, 0, 0)):
    sx, sy, sz = size[0] / 2, size[1] / 2, size[2] / 2
    vs = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    fs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = new_obj(name, vs, fs, material, smooth=False)
    ob.data.transform(Matrix.Translation(center) @ Euler(rot, 'XYZ').to_matrix().to_4x4())
    return ob

def superellipse_ring_xy(z, rx, ry, yc=0.0, n=24, e=2.4, xc=0.0):
    pts = []
    for i in range(n):
        a = 2 * PI * i / n; ca, sa = math.cos(a), math.sin(a)
        x = xc + math.copysign(abs(ca) ** (2.0 / e), ca) * rx
        y = yc + math.copysign(abs(sa) ** (2.0 / e), sa) * ry
        pts.append((x, y, z))
    return pts

def loft_z(name, sections, material, n=24, e=2.4, cap_top=True, cap_bottom=True, smooth=True):
    """Loft superellipse rings around Z. sections: (z, rx, ry, yc) or (z, rx, ry, yc, e)."""
    rings = []
    for sec in sections:
        z, rx, ry = sec[0], sec[1], sec[2]; yc = sec[3] if len(sec) > 3 else 0.0; ee = sec[4] if len(sec) > 4 else e
        xc = sec[5] if len(sec) > 5 else 0.0
        rings.append(superellipse_ring_xy(z, rx, ry, yc, n, ee, xc))
    verts = [p for r in rings for p in r]; faces = []
    for i in range(len(rings) - 1):
        for j in range(n):
            a = i * n + j; b = i * n + (j + 1) % n; c = (i + 1) * n + (j + 1) % n; d = (i + 1) * n + j
            faces.append((a, b, c, d))
    if cap_bottom:
        c0 = sum((Vector(p) for p in rings[0]), Vector()) / n; ci = len(verts); verts.append(c0)
        for j in range(n): faces.append((ci, (j + 1) % n, j))
    if cap_top:
        c1 = sum((Vector(p) for p in rings[-1]), Vector()) / n; ci = len(verts); verts.append(c1)
        base = (len(rings) - 1) * n
        for j in range(n): faces.append((ci, base + j, base + (j + 1) % n))
    return new_obj(name, verts, faces, material, smooth=smooth)

def ring_xy(name, center, rx, ry, tube_r, material, seg=24, sides=7):
    pts = [(center[0] + math.cos(2 * PI * i / seg) * rx, center[1] + math.sin(2 * PI * i / seg) * ry, center[2]) for i in range(seg)]
    pts.append(pts[0])
    return tube(name, pts[:-1] + [pts[0]], tube_r, material, sides=sides, smooth=True)

def bez(p0, p1, p2, t):
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2); u = 1 - t
    return p0 * (u * u) + p1 * (2 * u * t) + p2 * (t * t)

def sample_bez(p0, p1, p2, n=5):
    return [bez(p0, p1, p2, i / (n - 1)) for i in range(n)]

def curve_tube(name, ctrl, radii, material, n=10, sides=10):
    pts = sample_bez(ctrl[0], ctrl[1], ctrl[2], n)
    return tube(name, pts, radii, material, sides=sides)

# --------------------------------------------------------------------------- head
def build_head(objs, ch, skin, hair, hair2, eye_iris, blindfold=False, markings=False, fangs=False):
    # neck
    objs.append(tube('Neck', [(0, 0.012, 1.50), (0, 0.005, 1.62)], [0.062, 0.056], skin, sides=14))
    # head shell
    objs.append(loft_z('Head', [
        (1.582, 0.032, 0.038, -0.054), (1.604, 0.060, 0.064, -0.038), (1.640, 0.083, 0.085, -0.017),
        (1.685, 0.096, 0.096, -0.006), (1.735, 0.103, 0.102, 0.001), (1.785, 0.100, 0.101, 0.006),
        (1.828, 0.086, 0.090, 0.012), (1.862, 0.060, 0.065, 0.016), (1.878, 0.022, 0.025, 0.018),
    ], skin, n=26, e=2.15))
    # ears
    for s in (-1, 1):
        objs.append(ellipsoid('Ear', (s * 0.101, 0.008, 1.70), (0.020, 0.034, 0.050), skin, rot=(0, s * 0.1, s * 0.15), seg=12, rings=8))
    # nose
    objs.append(loft_z('Nose', [(1.662, 0.014, 0.016, -0.118), (1.682, 0.018, 0.028, -0.122), (1.706, 0.013, 0.020, -0.109), (1.728, 0.008, 0.010, -0.098)], skin, n=10, e=2.2, cap_top=False, cap_bottom=False))
    # mouth: a subtle curved line
    mouth_pts = [(-0.034, -0.098, 1.630), (-0.016, -0.110, 1.625), (0.0, -0.114, 1.624), (0.016, -0.110, 1.625), (0.034, -0.098, 1.630)]
    if ch == 'sukuna':
        # smirking grin
        mouth_pts = [(-0.040, -0.094, 1.635), (-0.020, -0.110, 1.623), (0.0, -0.114, 1.620), (0.020, -0.110, 1.623), (0.040, -0.094, 1.635)]
    elif ch == 'gojo':
        mouth_pts = [(-0.032, -0.099, 1.628), (-0.015, -0.111, 1.624), (0.0, -0.115, 1.624), (0.018, -0.110, 1.626), (0.037, -0.096, 1.633)]
    objs.append(tube('MouthLine', mouth_pts, [0.003, 0.0038, 0.0042, 0.0038, 0.003], mat('Ink'), sides=6))
    # lower lip hint
    objs.append(ellipsoid('LowerLip', (0, -0.108, 1.615), (0.017, 0.006, 0.0052), mat('Lip'), seg=10, rings=6))
    if not blindfold:
        for s in (-1, 1):
            ex = s * 0.044; ez = 1.727
            # sclera (slightly angled around Z to wrap the face)
            objs.append(ellipsoid('Sclera', (ex, -0.096, ez), (0.030, 0.012, 0.0148 if ch == 'sukuna' else 0.0170), mat('EyeWhite'), rot=(0.0, s * -0.08, s * -0.13), seg=18, rings=9))
            if ch == 'sukuna':
                objs.append(ellipsoid('Iris', (ex - s * 0.002, -0.1065, ez), (0.0108, 0.006, 0.0115), eye_iris, rot=(0, 0, s * -0.13), seg=14, rings=8))
                objs.append(ellipsoid('Pupil', (ex - s * 0.002, -0.1115, ez), (0.0048, 0.0035, 0.0052), mat('Ink'), seg=10, rings=6))
                objs.append(ellipsoid('Glint', (ex + 0.0055, -0.113, ez + 0.0045), (0.003, 0.0018, 0.003), mat('EyeWhite'), seg=8, rings=5))
            elif ch == 'megumi':
                objs.append(ellipsoid('Iris', (ex, -0.107, ez), (0.011, 0.006, 0.0125), eye_iris, seg=14, rings=8))
                objs.append(ellipsoid('Pupil', (ex, -0.112, ez), (0.005, 0.0035, 0.0055), mat('Ink'), seg=10, rings=6))
                objs.append(ellipsoid('Glint', (ex + 0.005, -0.1135, ez + 0.0055), (0.003, 0.0018, 0.003), mat('EyeWhite'), seg=8, rings=5))
            # upper lash / lid: darker tube, angled meaner for Sukuna
            outer = (s * 0.079, -0.098, ez + 0.014); inner = (s * 0.014, -0.112, ez + 0.006)
            if ch == 'sukuna': outer = (s * 0.081, -0.097, ez + 0.012); inner = (s * 0.012, -0.112, ez + 0.001)
            objs.append(curve_tube('Lash', [outer, (s * 0.048, -0.110, ez + 0.011), inner], [0.0055, 0.0065, 0.0038], mat('Ink'), n=6, sides=6))
            # lower lid
            objs.append(curve_tube('LidLow', [(s * 0.074, -0.100, ez - 0.015), (s * 0.044, -0.108, ez - 0.020), (s * 0.018, -0.109, ez - 0.013)], [0.0022, 0.0026, 0.002], mat('InkSoft'), n=5, sides=5))
            # eyebrow
            by = ez + 0.045
            if ch == 'sukuna':
                objs.append(tube('Brow', [(s * 0.079, -0.094, by + 0.012), (s * 0.052, -0.104, by + 0.006), (s * 0.022, -0.108, by - 0.004)], [0.006, 0.0075, 0.005], mat('HairPinkDark'), sides=6))
            else:
                objs.append(tube('Brow', [(s * 0.078, -0.094, by + 0.004), (s * 0.050, -0.104, by + 0.002), (s * 0.022, -0.108, by + 0.001)], [0.005, 0.006, 0.004], mat('Ink'), sides=6))
    # Sukuna's second pair of eyes (closed slits) and tattoo markings
    if markings:
        ink = mat('Ink')
        for s in (-1, 1):
            # closed lower eyes
            objs.append(curve_tube('LowerEye', [(s * 0.079, -0.096, 1.696), (s * 0.055, -0.106, 1.690), (s * 0.026, -0.106, 1.697)], [0.004, 0.005, 0.003], ink, n=6, sides=6))
            # cheek tattoo stripes
            objs.append(curve_tube('CheekStripeA', [(s * 0.094, -0.052, 1.684), (s * 0.083, -0.082, 1.674), (s * 0.060, -0.102, 1.646), (s * 0.044, -0.105, 1.624)], [0.006, 0.009, 0.008, 0.004], ink, n=7, sides=6))
            objs.append(curve_tube('CheekStripeB', [(s * 0.096, -0.044, 1.654), (s * 0.082, -0.080, 1.644), (s * 0.064, -0.100, 1.624)], [0.005, 0.008, 0.004], ink, n=6, sides=6))
            objs.append(curve_tube('CheekStripeC', [(s * 0.052, -0.100, 1.700), (s * 0.046, -0.105, 1.676), (s * 0.040, -0.104, 1.652)], [0.006, 0.007, 0.004], ink, n=5, sides=6))
            # forehead crown lines: a sharp crest flanked by sweeping blades
            objs.append(curve_tube('BrowMark', [(s * 0.014, -0.106, 1.834), (s * 0.030, -0.105, 1.806), (s * 0.046, -0.098, 1.776)], [0.004, 0.009, 0.0035], ink, n=6, sides=6))
            objs.append(curve_tube('BrowMark2', [(s * 0.024, -0.109, 1.798), (s * 0.040, -0.102, 1.786), (s * 0.058, -0.089, 1.776)], [0.0035, 0.007, 0.003], ink, n=6, sides=6))
        objs.append(ellipsoid('ForeheadMark', (0, -0.107, 1.808), (0.016, 0.010, 0.030), ink, rot=(0.08, 0, 0), seg=12, rings=7))
    # Gojo's blindfold
    if blindfold:
        objs.append(loft_z('Blindfold', [(1.690, 0.105, 0.107, 0.0), (1.696, 0.110, 0.112, 0.0), (1.738, 0.113, 0.118, 0.001), (1.780, 0.109, 0.113, 0.004), (1.788, 0.103, 0.106, 0.005)], mat('Blindfold'), n=28, e=2.15, cap_top=False, cap_bottom=False))
        # tight wrap seams
        for zz in (1.700, 1.735, 1.770):
            pts = [(math.cos(2 * PI * i / 28) * 0.114, math.sin(2 * PI * i / 28) * 0.118 + 0.002, zz) for i in range(28)]
            objs.append(tube('BlindfoldSeam', pts + [pts[0]], 0.0035, mat('BlindfoldHi'), sides=5, cap=False))
        # knot and trailing tails at the back
        objs.append(ellipsoid('BlindfoldKnot', (0.02, 0.116, 1.735), (0.035, 0.03, 0.032), mat('Blindfold'), seg=12, rings=7))
        objs.append(curve_tube('BlindfoldTailA', [(0.035, 0.125, 1.73), (0.075, 0.155, 1.66), (0.060, 0.150, 1.56)], [0.022, 0.020, 0.012], mat('Blindfold'), n=7, sides=7))
        objs.append(curve_tube('BlindfoldTailB', [(0.015, 0.13, 1.725), (0.015, 0.17, 1.64), (-0.015, 0.16, 1.55)], [0.020, 0.018, 0.010], mat('Blindfold'), n=7, sides=7))

# --------------------------------------------------------------------------- hair
def spike(objs, base, tip, w, material, bend=(0, 0, 0), sides=6, flat=1.0):
    base = Vector(base); tip = Vector(tip); bend = Vector(bend)
    mid1 = base.lerp(tip, 0.38) + bend * 0.75
    mid2 = base.lerp(tip, 0.72) + bend * 0.5
    pts = [base, mid1, mid2, tip]
    radii = [w, w * 0.82, w * 0.46, 0.0025]
    objs.append(tube('Spike', pts, radii, material, sides=sides))

def hair_cap(objs, sections, hair, n=26):
    objs.append(loft_z('HairCap', sections, hair, n=n, e=2.15))

def hair_sukuna(objs):
    hair = mat('HairPink'); dark = mat('HairPinkDark')
    hair_cap(objs, [(1.792, 0.104, 0.104, 0.006), (1.826, 0.112, 0.114, 0.012), (1.868, 0.092, 0.098, 0.020), (1.900, 0.048, 0.058, 0.022)], hair)
    rng = random.Random(7)
    # top & back spikes swept upward and backwards
    tops = [(-0.085, 0.015, 1.848, -0.165, 0.075, 1.985, 0.050), (-0.055, -0.035, 1.865, -0.115, 0.02, 2.02, 0.052),
            (-0.015, -0.045, 1.878, -0.03, 0.04, 2.04, 0.055), (0.025, -0.045, 1.876, 0.065, 0.035, 2.035, 0.052),
            (0.060, -0.03, 1.865, 0.13, 0.035, 2.012, 0.052), (0.088, 0.02, 1.846, 0.175, 0.085, 1.985, 0.048),
            (-0.065, 0.075, 1.845, -0.115, 0.18, 1.955, 0.052), (-0.02, 0.095, 1.855, -0.035, 0.215, 1.965, 0.055),
            (0.03, 0.092, 1.852, 0.060, 0.21, 1.96, 0.052), (0.072, 0.07, 1.842, 0.13, 0.17, 1.94, 0.05),
            (-0.105, -0.005, 1.810, -0.205, 0.035, 1.905, 0.045), (0.105, -0.005, 1.81, 0.205, 0.035, 1.905, 0.045),
            (-0.103, 0.045, 1.79, -0.175, 0.11, 1.86, 0.047), (0.103, 0.045, 1.79, 0.175, 0.11, 1.86, 0.047),
            (-0.095, 0.085, 1.78, -0.14, 0.165, 1.815, 0.047), (0.095, 0.085, 1.78, 0.14, 0.165, 1.815, 0.047),
            (0.0, 0.10, 1.80, 0.01, 0.185, 1.86, 0.05)]
    for bx, by, bz, tx, ty, tz, w in tops:
        spike(objs, (bx, by, bz), (tx, ty, tz), w, hair, bend=(0.01, 0.025, 0.025))
    # extra mid spikes for volume
    for i in range(8):
        a = i / 8 * 2 * PI + 0.2
        bx = math.cos(a) * 0.075; by = math.sin(a) * 0.075 + 0.02
        spike(objs, (bx, by, 1.87), (bx * 1.9, by * 1.9 + 0.04, 1.985 + 0.03 * math.sin(i * 2.1)), 0.045, dark if i % 2 else hair, bend=(0, 0.02, 0.02))
    # temple sweeps
    for s in (-1, 1):
        spike(objs, (s * 0.093, -0.045, 1.835), (s * 0.13, -0.095, 1.93), 0.038, hair, bend=(s * 0.02, -0.03, 0.02))
        spike(objs, (s * 0.1, -0.03, 1.79), (s * 0.16, -0.055, 1.835), 0.03, dark, bend=(0, -0.01, 0.01))
        spike(objs, (s * 0.098, 0.01, 1.77), (s * 0.135, 0.02, 1.79), 0.028, dark, bend=(0, 0.01, 0.0))

def hair_gojo(objs):
    hair = mat('HairWhite'); shade = mat('HairWhiteBlue')
    hair_cap(objs, [(1.772, 0.108, 0.106, 0.007), (1.812, 0.122, 0.122, 0.014), (1.862, 0.108, 0.114, 0.02), (1.908, 0.06, 0.07, 0.02)], hair)
    rng = random.Random(21)
    # wild crown of spikes
    for i in range(22):
        a = i * 2.399963 + 0.4; rr = 0.055 + 0.035 * ((i * 7) % 5) / 4
        bx = math.cos(a) * rr; by = math.sin(a) * rr + 0.015
        up = 0.2 + 0.09 * ((i * 3) % 5) / 4
        outx = math.cos(a) * (0.1 + 0.06 * ((i * 5) % 4) / 3) + (rng.random() - 0.5) * 0.03
        outy = math.sin(a) * (0.1 + 0.06 * ((i * 2) % 4) / 3) + 0.015 + (rng.random() - 0.5) * 0.03
        base = (bx, by, 1.865 + 0.02 * math.sin(i))
        tip = (bx + outx, by + outy, base[2] + up)
        spike(objs, base, tip, 0.05, shade if i % 4 == 0 else hair, bend=(outx * 0.15, outy * 0.1, 0.03))
    # front bangs resting on the blindfold
    bangs = [(-0.085, -0.07, 1.87, -0.122, -0.13, 1.79), (-0.05, -0.085, 1.89, -0.07, -0.145, 1.775),
             (-0.012, -0.09, 1.90, -0.032, -0.15, 1.77), (0.03, -0.09, 1.895, 0.025, -0.15, 1.775),
             (0.065, -0.08, 1.885, 0.068, -0.143, 1.785), (0.092, -0.06, 1.865, 0.122, -0.12, 1.80),
             (0.0, -0.06, 1.925, 0.01, -0.12, 1.86)]
    for bx, by, bz, tx, ty, tz in bangs:
        spike(objs, (bx, by, bz), (tx, ty, tz), 0.04, hair, bend=(0, -0.03, 0.04))
    for s in (-1, 1):
        spike(objs, (s * 0.10, -0.02, 1.79), (s * 0.155, -0.055, 1.80), 0.035, hair, bend=(s * 0.01, -0.02, 0.01))
        spike(objs, (s * 0.10, 0.045, 1.80), (s * 0.17, 0.07, 1.86), 0.04, shade, bend=(0, 0.02, 0.02))

def hair_megumi(objs):
    hair = mat('HairBlack'); hi = mat('HairBlue')
    hair_cap(objs, [(1.762, 0.108, 0.107, 0.008), (1.812, 0.123, 0.122, 0.015), (1.864, 0.107, 0.112, 0.02), (1.905, 0.058, 0.068, 0.02)], hair)
    # back and top spikes, mostly swept up/back
    for i in range(17):
        a = i / 17 * 2 * PI + 0.15
        rr = 0.075 if i % 3 else 0.05
        bx = math.cos(a) * rr; by = math.sin(a) * rr + 0.02
        tx = bx * 1.75 + math.cos(a) * 0.045; ty = by * 1.7 + 0.045
        tz = 1.97 + 0.05 * math.sin(i * 1.7)
        spike(objs, (bx, by, 1.855 + 0.02 * math.cos(i)), (tx, ty, tz), 0.048, hi if i % 5 == 0 else hair, bend=(0, 0.03, 0.025))
    # forehead bangs falling in front, deliberate gaps around the eyes
    bangs = [
        (-0.095, -0.055, 1.85, -0.118, -0.10, 1.705, 0.034), (-0.072, -0.075, 1.87, -0.088, -0.135, 1.705, 0.036),
        (-0.036, -0.085, 1.88, -0.022, -0.14, 1.75, 0.034), (-0.008, -0.09, 1.885, 0.008, -0.142, 1.685, 0.036),
        (0.024, -0.088, 1.885, 0.038, -0.14, 1.748, 0.034), (0.058, -0.08, 1.875, 0.066, -0.137, 1.70, 0.035),
        (0.088, -0.06, 1.855, 0.105, -0.115, 1.70, 0.034), (0.102, -0.035, 1.83, 0.13, -0.07, 1.68, 0.03),
        (-0.105, -0.03, 1.825, -0.128, -0.075, 1.69, 0.03),
    ]
    for bx, by, bz, tx, ty, tz, w in bangs:
        spike(objs, (bx, by, bz), (tx, ty, tz), w, hair, bend=(-0.005 if tx < 0 else 0.005, -0.045, 0.04))
    # a couple of highlights
    spike(objs, (-0.06, -0.06, 1.89), (-0.105, -0.09, 1.86), 0.022, hi, bend=(0, -0.015, 0.01))
    spike(objs, (0.05, -0.07, 1.885), (0.095, -0.09, 1.85), 0.022, hi, bend=(0, -0.01, 0.01))

# --------------------------------------------------------------------------- torso + legs
def build_torso(objs, ch, jacket, jacket2, collar=None, collar_rot=0.0):
    if ch == 'sukuna':
        secs = [(0.905, 0.142, 0.102, 0.0), (0.99, 0.138, 0.104, 0.0), (1.10, 0.158, 0.108, -0.002), (1.24, 0.196, 0.124, -0.006),
                (1.37, 0.222, 0.137, -0.004), (1.455, 0.224, 0.132, 0.0), (1.505, 0.13, 0.10, 0.008)]
        objs.append(loft_z('Torso', secs, jacket, n=28, e=2.5))
        # red hooded collar bunched around the neck & shoulders
        red = mat('JacketRed'); red2 = mat('JacketRedDark')
        objs.append(ring_xy('HoodRing', (0, 0.015, 1.475), 0.155, 0.135, 0.067, red, seg=28, sides=10))
        objs.append(ellipsoid('HoodBack', (0, 0.135, 1.47), (0.19, 0.105, 0.14), red, rot=(0.35, 0, 0), seg=20, rings=11))
        for s in (-1, 1):
            objs.append(ellipsoid('HoodFold', (s * 0.088, -0.102, 1.438), (0.085, 0.082, 0.10), red, rot=(0.25, s * 0.25, s * -0.3), seg=18, rings=10))
            objs.append(ellipsoid('HoodInner', (s * 0.048, -0.113, 1.44), (0.055, 0.06, 0.08), red2, rot=(0.2, s * 0.2, 0), seg=14, rings=8))
        # zipper / seam down the front
        objs.append(tube('Zip', [(0, -0.136, 1.38), (0, -0.126, 1.25), (0, -0.111, 1.1), (0, -0.105, 0.99)], 0.006, mat('Metal'), sides=5))
        objs.append(ring_xy('Belt', (0, 0, 0.97), 0.142, 0.107, 0.021, mat('Belt'), seg=26, sides=7))
        objs.append(box('Buckle', (0, -0.112, 0.97), (0.055, 0.02, 0.042), mat('Metal')))
    elif ch == 'gojo':
        secs = [(0.905, 0.128, 0.094, 0.0), (0.99, 0.118, 0.09, 0.0), (1.10, 0.132, 0.093, -0.002), (1.24, 0.168, 0.108, -0.004),
                (1.36, 0.196, 0.118, -0.002), (1.445, 0.205, 0.116, 0.0), (1.505, 0.10, 0.09, 0.008)]
        objs.append(loft_z('Torso', secs, jacket, n=26, e=2.35))
        # high collar up to the jaw
        objs.append(loft_z('Collar', [(1.44, 0.132, 0.108, 0.012), (1.49, 0.108, 0.099, 0.008), (1.555, 0.094, 0.092, 0.006), (1.605, 0.090, 0.090, 0.004)], jacket, n=24, e=2.25, cap_top=False, cap_bottom=False))
        objs.append(tube('CollarEdge', [(math.cos(2 * PI * i / 24) * 0.09, math.sin(2 * PI * i / 24) * 0.09 + 0.004, 1.604) for i in range(25)], 0.007, mat('JacketBlackHi'), sides=5, cap=False))
        # jacket seam + buttons
        objs.append(tube('Zip', [(0.028, -0.109, 1.43), (0.035, -0.114, 1.3), (0.045, -0.099, 1.12), (0.04, -0.092, 0.99)], 0.0055, mat('JacketBlackHi'), sides=5))
        for zz, yy in ((1.32, -0.12), (1.21, -0.112), (1.10, -0.101)):
            objs.append(ellipsoid('Button', (0.06, yy, zz), (0.012, 0.008, 0.012), mat('Metal'), seg=10, rings=6))
        objs.append(ring_xy('Belt', (0, 0, 0.978), 0.121, 0.094, 0.016, mat('Belt'), seg=24, sides=6))
    else:
        secs = [(0.905, 0.126, 0.092, 0.0), (0.99, 0.118, 0.09, 0.0), (1.10, 0.130, 0.092, -0.002), (1.24, 0.164, 0.106, -0.004),
                (1.35, 0.190, 0.114, -0.002), (1.435, 0.198, 0.114, 0.0), (1.50, 0.095, 0.088, 0.008)]
        objs.append(loft_z('Torso', secs, jacket, n=26, e=2.35))
        objs.append(loft_z('Collar', [(1.435, 0.125, 0.105, 0.012), (1.49, 0.103, 0.096, 0.008), (1.555, 0.092, 0.091, 0.006), (1.596, 0.090, 0.089, 0.004)], jacket, n=24, e=2.25, cap_top=False, cap_bottom=False))
        objs.append(tube('CollarEdge', [(math.cos(2 * PI * i / 24) * 0.09, math.sin(2 * PI * i / 24) * 0.09 + 0.004, 1.595) for i in range(25)], 0.0065, mat('JacketNavyHi'), sides=5, cap=False))
        # white shirt triangle at collar centre + gold button
        objs.append(ellipsoid('CollarButton', (0, -0.111, 1.50), (0.018, 0.01, 0.018), mat('Metal'), seg=10, rings=6))
        objs.append(tube('Zip', [(0, -0.11, 1.43), (0, -0.108, 1.3), (0, -0.096, 1.12), (0, -0.092, 0.99)], 0.0055, mat('JacketNavyHi'), sides=5))
        objs.append(ring_xy('Belt', (0, 0, 0.978), 0.12, 0.094, 0.016, mat('Belt'), seg=24, sides=6))
        objs.append(box('Buckle', (0, -0.102, 0.978), (0.048, 0.018, 0.038), mat('Metal')))
    objs.append(ellipsoid('Pelvis', (0, 0, 0.94), (0.145, 0.104, 0.1), MATS['PantsBlack'] if ch != 'sukuna' else MATS['PantsNavy'], seg=20, rings=10))

def build_legs_standing(objs, pants, shoes, spread=1.0):
    for s in (-1, 1):
        hip = (s * 0.085, 0, 0.93); knee = (s * 0.105 * spread, -0.022, 0.5); ankle = (s * 0.106 * spread, 0.012, 0.085)
        pts = sample_bez(hip, (s * 0.10, -0.03, 0.70), knee, 4) + sample_bez(knee, (s * 0.105, -0.018, 0.3), ankle, 4)[1:]
        objs.append(tube('Leg', pts, [0.086, 0.084, 0.078, 0.066, 0.064, 0.060, 0.054, 0.049], pants, sides=14))
        objs.append(ellipsoid('Knee', knee, (0.064, 0.066, 0.072), pants, seg=14, rings=8))
        # shoe
        objs.append(ellipsoid('Shoe', (s * 0.11 * spread, -0.062, 0.052), (0.058, 0.135, 0.052), shoes, rot=(0, 0, s * 0.07), seg=18, rings=9))
        objs.append(box('Sole', (s * 0.11 * spread, -0.06, 0.018), (0.105, 0.25, 0.022), mat('Blindfold'), rot=(0, 0, s * 0.07)))
        # trouser cuff
        objs.append(tube('Cuff', [(s * 0.105 * spread, 0.009, 0.08), (s * 0.105 * spread, 0.01, 0.12)], [0.052, 0.054], pants, sides=12))

def build_legs_lotus(objs, pants, shoes):
    # left leg tucked underneath, right leg crossed above
    for s, zoff in ((1, 0.0), (-1, 0.06)):
        hip = (s * 0.085, 0, 0.93); knee = (s * 0.355, -0.15, 0.84 + zoff); ankle = (-s * 0.03, -0.335, 0.80 + zoff); foot = (-s * 0.15, -0.35, 0.80 + zoff)
        pts = sample_bez(hip, (s * 0.22, -0.05, 0.92 + zoff), knee, 4) + sample_bez(knee, (s * 0.20, -0.30, 0.82 + zoff), ankle, 4)[1:] + [foot]
        objs.append(tube('LotusLeg', pts, [0.086, 0.088, 0.086, 0.08, 0.078, 0.068, 0.062, 0.056, 0.05, 0.046], pants, sides=14))
        objs.append(ellipsoid('LotusKnee', knee, (0.07, 0.07, 0.072), pants, seg=14, rings=8))
        direction = Vector(foot) - Vector(ankle)
        ang = math.atan2(direction.y, direction.x)
        objs.append(ellipsoid('LotusShoe', ((foot[0] + ankle[0]) / 2, (foot[1] + ankle[1]) / 2, foot[2] - 0.01), (0.135, 0.056, 0.048), shoes, rot=(0, 0, ang), seg=18, rings=9))

# --------------------------------------------------------------------------- arms + hands
def sleeve(objs, shoulder, elbow_ctrl, elbow, wrist, material, cuff_mat, radii=(0.075, 0.061, 0.05), wrist_skin=None):
    upper = sample_bez(shoulder, elbow_ctrl, elbow, 5)
    fore_ctrl = ((elbow[0] + wrist[0]) / 2 + (elbow[0] - shoulder[0]) * 0.12, (elbow[1] + wrist[1]) / 2 - 0.05, (elbow[2] + wrist[2]) / 2 - 0.03)
    fore = sample_bez(elbow, fore_ctrl, wrist, 5)
    pts = upper + fore[1:]
    rr = [radii[0] * 1.15, radii[0], radii[0] * 0.92, radii[0] * 0.83, radii[1], radii[1], radii[1] * 0.94, radii[2] * 1.08, radii[2]]
    objs.append(tube('Sleeve', pts, rr, material, sides=14))
    objs.append(ellipsoid('Elbow', elbow, (radii[1], radii[1], radii[1]), material, seg=14, rings=8))
    # cuff ring near the wrist
    d = Vector(wrist) - Vector(fore[-2]).normalized() * 0.0
    dirv = (Vector(wrist) - Vector(fore[-2])).normalized()
    c0 = Vector(wrist) - dirv * 0.035; c1 = Vector(wrist) - dirv * 0.004
    objs.append(tube('Cuff', [c0, c1], [radii[2] * 1.12, radii[2] * 1.08], cuff_mat, sides=14))
    # wrist skin
    objs.append(tube('Wrist', [Vector(wrist) - dirv * 0.01, Vector(wrist) + dirv * 0.03], [radii[2] * 0.72, radii[2] * 0.7], wrist_skin, sides=12))

def finger(objs, name, pts, radii, skin, nail=None, tip=True):
    objs.append(tube(name, pts, radii, skin, sides=9))
    if tip:
        r = radii[-1] if isinstance(radii, (list, tuple)) else radii
        objs.append(ellipsoid(name + '_tip', pts[-1], (r, r, r), skin, seg=10, rings=6))
    if nail is not None:
        objs.append(ellipsoid(name + '_nail', nail[0], nail[1], mat('Nail'), seg=8, rings=5))

def arm_sukuna(objs, s, skin):
    shoulder = (s * 0.212, 0.005, 1.44)
    elbow = (s * 0.365, -0.10, 1.225)
    wrist = (s * 0.068, -0.238, 1.468)
    sleeve(objs, shoulder, (s * 0.40, -0.02, 1.35), elbow, wrist, mat('JacketNavy'), mat('JacketNavyHi'), radii=(0.082, 0.064, 0.048), wrist_skin=skin)
    # forearm skin between cuff and palm
    objs.append(tube('ForearmSkin', [(s * 0.064, -0.243, 1.475), (s * 0.046, -0.275, 1.50)], [0.043, 0.04], skin, sides=12))
    # palm pressed to centre plane x = 0
    objs.append(ellipsoid('Palm', (s * 0.027, -0.305, 1.54), (0.029, 0.054, 0.068), skin, rot=(0, 0, s * -0.07), seg=20, rings=12))
    # fingers steepled upward, tips touching at the centre
    fingers = [(-0.337, 1.588, 1.686, 0.0135), (-0.314, 1.596, 1.703, 0.0140), (-0.291, 1.588, 1.686, 0.0130), (-0.269, 1.570, 1.654, 0.0115)]
    for i, (fy, zb, zt, r) in enumerate(fingers):
        xb = s * 0.031; xm = s * 0.020; xt = s * 0.006 + (0.002 if s > 0 else -0.002) + (0.001 if i in (1, 2) else 0.0)
        pts = [(xb, fy, zb), (xm, fy - 0.010, (zb + zt) * 0.5), (xt, fy - 0.004, zt)]
        finger(objs, 'Finger', pts, [r, r * 0.92, r * 0.72], skin, tip=True)
        # knuckle bump
        objs.append(ellipsoid('Knuckle', (xm, fy - 0.011, (zb + zt) * 0.5), (r * 1.02, r * 0.98, r * 1.02), skin, seg=10, rings=6))
    # thumb crossing in front of the other thumb
    pts = [(s * 0.060, -0.285, 1.512), (s * 0.030, -0.338, 1.532), (-s * 0.012, -0.358, 1.556)]
    finger(objs, 'Thumb', pts, [0.018, 0.016, 0.012], skin, tip=True)
    objs.append(ellipsoid('ThumbBase', (s * 0.056, -0.29, 1.515), (0.022, 0.028, 0.03), skin, seg=12, rings=7))

def arm_megumi(objs, s, skin):
    shoulder = (s * 0.198, 0.004, 1.43)
    elbow = (s * 0.335, -0.10, 1.17)
    wrist = (s * 0.074, -0.246, 1.305)
    sleeve(objs, shoulder, (s * 0.375, -0.015, 1.31), elbow, wrist, mat('JacketNavy'), mat('JacketNavyHi'), radii=(0.07, 0.054, 0.041), wrist_skin=skin)
    objs.append(tube('ForearmSkin', [(s * 0.072, -0.25, 1.31), (s * 0.052, -0.283, 1.34)], [0.036, 0.033], skin, sides=12))
    # palms pressed flat at the centre, a little lower and tilted forward
    objs.append(ellipsoid('Palm', (s * 0.026, -0.312, 1.378), (0.028, 0.052, 0.062), skin, rot=(-0.24, 0, s * -0.1), seg=20, rings=12))
    # interlaced fingers: alternate front/back along Y and left/right start
    fdefs = [(-0.342, 1.43, 1.512), (-0.318, 1.438, 1.53), (-0.294, 1.432, 1.512), (-0.27, 1.414, 1.482)]
    for i, (fy, zb, zt) in enumerate(fdefs):
        shift = 0.013 if (i + (1 if s > 0 else 0)) % 2 == 0 else -0.013
        y = fy + (0.011 if s > 0 else 0.0) + shift
        xb = s * 0.028; xm = s * 0.016; xt = -s * 0.002
        pts = [(xb, y, zb - 0.015), (xm, y - 0.036, zb + 0.03), (xt, y - 0.048, zt)]
        r = 0.0135 if i < 3 else 0.0115
        finger(objs, 'ClaspFinger', pts, [r, r * 0.93, r * 0.72], skin, tip=True)
        objs.append(ellipsoid('Knuckle', (xm, y - 0.036, zb + 0.03), (r, r, r), skin, seg=10, rings=6))
    # thumbs resting across the front
    finger(objs, 'Thumb', [(s * 0.058, -0.292, 1.335), (s * 0.020, -0.355, 1.372), (-s * 0.012, -0.366, 1.395)], [0.017, 0.015, 0.011], skin, tip=True)

def arm_gojo(objs, s, skin):
    if s < 0:
        # raised right hand: index & middle fingers crossed
        shoulder = (-0.196, 0.004, 1.43); elbow = (-0.345, -0.10, 1.235); wrist = (-0.085, -0.30, 1.475)
        sleeve(objs, shoulder, (-0.385, -0.01, 1.335), elbow, wrist, mat('JacketBlack'), mat('JacketBlackHi'), radii=(0.065, 0.05, 0.038), wrist_skin=skin)
        objs.append(tube('ForearmSkin', [(-0.085, -0.30, 1.475), (-0.07, -0.326, 1.505)], [0.034, 0.031], skin, sides=12))
        objs.append(ellipsoid('Palm', (-0.068, -0.338, 1.535), (0.041, 0.025, 0.056), skin, rot=(-0.12, 0, 0.12), seg=20, rings=12))
        # crossed index + middle fingers, forming a clear X sign
        finger(objs, 'IndexCross', [(-0.098, -0.348, 1.572), (-0.062, -0.36, 1.64), (-0.018, -0.355, 1.715)], [0.0145, 0.0135, 0.0095], skin, tip=True)
        finger(objs, 'MiddleCross', [(-0.034, -0.35, 1.575), (-0.074, -0.366, 1.645), (-0.122, -0.352, 1.712)], [0.0148, 0.0135, 0.0095], skin, tip=True)
        # ring and pinky curled into the palm
        finger(objs, 'RingCurl', [(-0.022, -0.342, 1.56), (-0.008, -0.372, 1.585), (-0.034, -0.365, 1.575), (-0.04, -0.35, 1.55)], [0.0135, 0.0125, 0.011, 0.008], skin, tip=True)
        finger(objs, 'PinkyCurl', [(-0.064 + 0.055, -0.336, 1.555), (-0.004, -0.358, 1.565), (-0.022, -0.36, 1545e-3), (-0.03, -0.345, 1.528)], [0.012, 0.011, 0.0095, 0.007], skin, tip=True)
        # thumb folded over the curled fingers
        finger(objs, 'ThumbFold', [(-0.03, -0.335, 1.50), (-0.004, -0.374, 1.532), (-0.032, -0.382, 1.558)], [0.016, 0.014, 0.01], skin, tip=True)
    else:
        # left hand resting beneath the raised right forearm
        shoulder = (0.196, 0.004, 1.43); elbow = (0.34, -0.105, 1.235); wrist = (0.08, -0.288, 1.345)
        sleeve(objs, shoulder, (0.38, -0.01, 1.33), elbow, wrist, mat('JacketBlack'), mat('JacketBlackHi'), radii=(0.065, 0.05, 0.038), wrist_skin=skin)
        objs.append(tube('ForearmSkin', [(0.08, -0.288, 1.345), (0.052, -0.315, 1.36)], [0.034, 0.031], skin, sides=12))
        objs.append(ellipsoid('Palm', (0.018, -0.33, 1.365), (0.048, 0.022, 0.05), skin, rot=(-0.18, 0.22, 0.2), seg=20, rings=12))
        for i, (x0, length) in enumerate(((0.0, 0.075), (-0.02, 0.082), (-0.038, 0.072), (-0.054, 0.06))):
            bx = -0.012 + x0 - 0.022; base = (bx, -0.35, 1.36 - 0.01 * i)
            tip = (bx - 0.068 - 0.012 * i, -0.372, 1.405 - 0.012 * i)
            mid = ((base[0] + tip[0]) / 2 + 0.008, -0.376, (base[2] + tip[2]) / 2 - 0.004)
            finger(objs, 'SupportFinger', [base, mid, tip], [0.0125, 0.012, 0.0085], skin, tip=True)
        finger(objs, 'Thumb', [(-0.025, -0.315, 1.34), (0.015, -0.355, 1.352), (0.045, -0.368, 1.38)], [0.016, 0.014, 0.01], skin, tip=True)

# --------------------------------------------------------------------------- Sukuna v2
def build_sukuna_v2(objs):
    """A closer take on Episode 4 Sukuna: swept-back pink undercut, four-eye markings,
    zig-zag cheek seals, ear bands, sculpted red cowl and long nailed hands in the
    Enma-Ten prayer seal."""
    skin = mat('Skin_Sukuna'); navy = mat('JacketNavy'); navy_hi = mat('JacketNavyHi')
    hood = mat('HoodRed'); hood_hi = mat('HoodRedHi'); hair = mat('HairPink'); hair_d = mat('HairPinkDark')
    ink = mat('Ink'); ink2 = mat('InkSoft'); nail = mat('Nail')

    # ---------------- torso + legs
    secs = [(0.925, 0.146, 0.102, 0.0), (1.00, 0.136, 0.098, 0.0), (1.10, 0.154, 0.104, -0.002),
            (1.23, 0.190, 0.119, -0.004), (1.35, 0.226, 0.133, -0.004), (1.435, 0.243, 0.132, 0.0),
            (1.495, 0.14, 0.102, 0.007)]
    objs.append(loft_z('Torso', secs, navy, n=32, e=2.45))
    objs.append(tube('Zip', [(0, -0.135, 1.37), (0, -0.126, 1.25), (0, -0.111, 1.10), (0, -0.105, 0.99)], 0.0055, mat('Metal'), sides=5))
    objs.append(ring_xy('Belt', (0, 0, 0.972), 0.143, 0.106, 0.022, mat('Belt'), seg=28, sides=7))
    objs.append(box('Buckle', (0, -0.112, 0.972), (0.058, 0.02, 0.044), mat('Metal')))
    objs.append(box('BuckleInset', (0, -0.124, 0.972), (0.036, 0.008, 0.024), mat('Belt')))
    objs.append(ellipsoid('Pelvis', (0, 0, 0.942), (0.146, 0.105, 0.10), mat('PantsNavy'), seg=22, rings=11))
    for s in (-1, 1):
        hip = (s * 0.086, 0, 0.93); knee = (s * 0.102, -0.018, 0.50); ankle = (s * 0.104, 0.012, 0.09)
        pts = sample_bez(hip, (s * 0.101, -0.03, 0.70), knee, 5) + sample_bez(knee, (s * 0.104, -0.012, 0.30), ankle, 5)[1:]
        objs.append(tube('Leg', pts, [0.095, 0.094, 0.089, 0.080, 0.070, 0.067, 0.063, 0.059, 0.053, 0.049], mat('PantsNavy'), sides=16))
        objs.append(ellipsoid('Knee', knee, (0.066, 0.07, 0.078), mat('PantsNavy'), seg=16, rings=9))
        objs.append(tube('Cuff', [(s * 0.104, 0.009, 0.085), (s * 0.104, 0.010, 0.125)], [0.051, 0.054], mat('PantsNavy'), sides=14))
        # red high-top sneakers (Yuji's uniform shoes)
        objs.append(ellipsoid('Shoe', (s * 0.111, -0.060, 0.064), (0.060, 0.142, 0.060), mat('ShoeRed'), rot=(0, 0, s * 0.07), seg=20, rings=10))
        objs.append(ellipsoid('ShoeToe', (s * 0.113, -0.155, 0.057), (0.054, 0.060, 0.046), mat('JacketRedDark'), rot=(0, 0, s * 0.07), seg=16, rings=9))
        objs.append(ellipsoid('Sole', (s * 0.112, -0.058, 0.022), (0.063, 0.155, 0.022), mat('SoleCream'), rot=(0, 0, s * 0.07), seg=20, rings=8))
        objs.append(tube('ShoeCollar', [(s * 0.104, 0.012, 0.055), (s * 0.104, 0.014, 0.118)], [0.055, 0.052], mat('JacketRedDark'), sides=14))
        for k in range(3):
            objs.append(tube('Lace', [(s * 0.075, -0.085 - k * 0.03, 0.108 - k * 0.012), (s * 0.148, -0.085 - k * 0.03, 0.108 - k * 0.012)], 0.0045, mat('SoleCream'), sides=5))

    # ---------------- neck + red hooded cowl
    objs.append(tube('Neck', [(0, 0.012, 1.485), (0, 0.004, 1.555), (0, -0.004, 1.625)], [0.069, 0.064, 0.060], skin, sides=18))
    objs.append(ring_xy('HoodNeck', (0, 0.018, 1.565), 0.142, 0.124, 0.055, hood, seg=30, sides=10))
    objs.append(ellipsoid('HoodBack', (0, 0.146, 1.53), (0.205, 0.125, 0.17), hood, rot=(0.34, 0, 0), seg=24, rings=12))
    objs.append(ellipsoid('HoodBackFoldA', (0, 0.172, 1.455), (0.175, 0.095, 0.105), hood_hi, rot=(0.55, 0, 0), seg=20, rings=10))
    objs.append(ellipsoid('HoodBackFoldB', (-0.07, 0.155, 1.57), (0.11, 0.085, 0.09), hood_hi, rot=(0.25, -0.2, -0.25), seg=18, rings=9))
    objs.append(tube('HoodRim', [(-0.16, -0.015, 1.565), (-0.18, 0.075, 1.61), (-0.10, 0.17, 1.642), (0, 0.205, 1.652), (0.10, 0.17, 1.642), (0.18, 0.075, 1.61), (0.16, -0.015, 1.565)],
                     [0.044, 0.055, 0.064, 0.07, 0.064, 0.055, 0.044], hood_hi, sides=10))
    for s in (-1, 1):
        objs.append(ellipsoid('HoodShoulderA', (s * 0.132, -0.058, 1.475), (0.125, 0.092, 0.076), hood_hi, rot=(0.15, s * -0.15, s * -0.34), seg=22, rings=11))
        objs.append(ellipsoid('HoodShoulderB', (s * 0.198, 0.012, 1.458), (0.098, 0.094, 0.086), hood, rot=(0.1, s * 0.25, s * 0.16), seg=20, rings=10))
        objs.append(ellipsoid('HoodLapel', (s * 0.082, -0.113, 1.435), (0.062, 0.060, 0.09), hood, rot=(0.25, s * -0.2, s * -0.22), seg=18, rings=10))
        objs.append(ellipsoid('HoodFoldHi', (s * 0.104, -0.072, 1.505), (0.060, 0.074, 0.042), hood_hi, rot=(0.2, s * -0.15, s * -0.55), seg=16, rings=8))
        objs.append(ellipsoid('HoodSideFold', (s * 0.176, -0.04, 1.54), (0.07, 0.062, 0.052), hood_hi, rot=(0.2, s * -0.2, s * -0.6), seg=16, rings=8))
    # dark inner shirt V under the hood
    objs.append(ellipsoid('ShirtV', (0, -0.109, 1.43), (0.055, 0.036, 0.075), mat('Blindfold'), seg=16, rings=9))

    # ---------------- head
    head_secs = [
        (1.578, 0.020, 0.030, -0.052, 2.1), (1.596, 0.046, 0.060, -0.038, 2.3), (1.622, 0.070, 0.082, -0.021, 2.5),
        (1.656, 0.086, 0.094, -0.010, 2.6), (1.694, 0.094, 0.100, -0.003, 2.8), (1.734, 0.096, 0.101, 0.001, 2.8),
        (1.774, 0.093, 0.099, 0.005, 2.75), (1.812, 0.087, 0.094, 0.009, 2.65), (1.848, 0.075, 0.084, 0.012, 2.5),
        (1.873, 0.050, 0.062, 0.014, 2.4), (1.887, 0.018, 0.026, 0.016, 2.3),
    ]
    objs.append(loft_z('Head', head_secs, skin, n=34, e=2.6))
    def fy(x, z, off=0.0):
        sec = head_secs[0]
        for i in range(len(head_secs) - 1):
            a = head_secs[i]; b = head_secs[i + 1]
            if a[0] <= z <= b[0] or i == len(head_secs) - 2:
                t = max(0.0, min(1.0, (z - a[0]) / (b[0] - a[0])))
                return a[3] + (b[3] - a[3]) * t - (a[2] + (b[2] - a[2]) * t) * (1.0 - min(0.999, abs(x) / (a[1] + (b[1] - a[1]) * t)) ** (a[4] + (b[4] - a[4]) * t)) ** (1.0 / (a[4] + (b[4] - a[4]) * t)) - off
        return sec[3] - sec[2] - off
    # ears + inner ear + tattoo bands
    for s in (-1, 1):
        objs.append(ellipsoid('Ear', (s * 0.100, 0.006, 1.692), (0.018, 0.031, 0.051), skin, rot=(0.02, s * 0.1, s * 0.12), seg=18, rings=10))
        objs.append(ellipsoid('EarInner', (s * 0.108, -0.012, 1.693), (0.006, 0.014, 0.031), mat('SkinShade'), rot=(0.05, 0, s * 0.12), seg=12, rings=8))
        for k, zz in enumerate((1.712, 1.697, 1.682)):
            objs.append(tube('EarMark', [(s * 0.092, -0.018, zz + 0.004), (s * 0.103, -0.026, zz), (s * 0.113, -0.010, zz - 0.004)], [0.0028, 0.0036, 0.0022], ink, sides=6))
    # nose
    objs.append(loft_z('Nose', [(1.666, 0.009, 0.007, -0.099), (1.684, 0.012, 0.013, -0.104), (1.700, 0.013, 0.017, -0.108),
                               (1.714, 0.011, 0.014, -0.103), (1.732, 0.007, 0.008, -0.098), (1.748, 0.006, 0.005, -0.095)], skin, n=14, e=2.0, cap_top=False, cap_bottom=False))
    objs.append(ellipsoid('NostrilL', (-0.008, -0.122, 1.673), (0.004, 0.004, 0.003), ink2, seg=8, rings=5))
    objs.append(ellipsoid('NostrilR', (0.008, -0.122, 1.673), (0.004, 0.004, 0.003), ink2, seg=8, rings=5))
    # eyes, brows, lower eyes
    for s in (-1, 1):
        ex = s * 0.041; ez = 1.7205
        objs.append(ellipsoid('Sclera', (ex, fy(ex, ez) + 0.0035, ez), (0.0285, 0.0125, 0.0104), mat('EyeWhite'), rot=(0.0, -s * 0.22, s * 0.03), seg=22, rings=12))
        ix = s * 0.037; iz = 1.7195
        objs.append(ellipsoid('Iris', (ix, fy(ix, iz, 0.0095), iz), (0.0106, 0.0052, 0.0112), mat('IrisRed'), rot=(0, -s * 0.18, 0), seg=16, rings=9))
        objs.append(ellipsoid('Pupil', (ix, fy(ix, iz, 0.0135), iz), (0.0046, 0.0030, 0.0059), ink, seg=12, rings=7))
        objs.append(ellipsoid('Glint', (ix + 0.0046, fy(ix, iz, 0.0168), iz + 0.0042), (0.0024, 0.0016, 0.0024), mat('EyeWhite'), seg=8, rings=5))
        # upper lash + wing
        lash = [(s * 0.0125, 1.7165), (s * 0.022, 1.7245), (s * 0.041, 1.7312), (s * 0.063, 1.7338), (s * 0.080, 1.7355), (s * 0.088, 1.7390)]
        objs.append(tube('UpperLash', [(x, fy(x, z, 0.005), z) for x, z in lash], [0.0032, 0.0062, 0.0066, 0.0052, 0.0034, 0.0012], ink, sides=7))
        low = [(s * 0.017, 1.7152), (s * 0.037, 1.7116), (s * 0.060, 1.7190), (s * 0.076, 1.7280)]
        objs.append(tube('LowerLash', [(x, fy(x, z, 0.004), z) for x, z in low], [0.0016, 0.0024, 0.0024, 0.0016], ink2, sides=6))
        # warm eye-shadow crease
        objs.append(ellipsoid('EyeShadow', (s * 0.045, fy(s * 0.045, 1.739) - 0.001, 1.7395), (0.031, 0.0042, 0.0052), mat('EyeShadow'), rot=(0, -s * 0.3, 0), seg=18, rings=8))
        # sharp brow
        brow = [(s * 0.011, 1.7560), (s * 0.029, 1.7608), (s * 0.054, 1.7670), (s * 0.075, 1.7725), (s * 0.088, 1.7735)]
        objs.append(tube('Brow', [(x, fy(x, z, 0.004), z) for x, z in brow], [0.0046, 0.0064, 0.0060, 0.0044, 0.0016], ink, sides=7))
        # second pair of eyes (squinting lower slits with red irises)
        lex = s * 0.050; lez = 1.6995
        objs.append(ellipsoid('LowerSclera', (lex, fy(lex, lez) + 0.004, lez), (0.0205, 0.0082, 0.0046), mat('EyeWhiteDim'), rot=(0, -s * 0.17, 0), seg=18, rings=9))
        lix = s * 0.057
        objs.append(ellipsoid('LowerIris', (lix, fy(lix, lez) - 0.0005, lez + 0.0005), (0.0060, 0.0040, 0.0046), mat('IrisRedDim'), seg=14, rings=8))
        objs.append(ellipsoid('LowerPupil', (lix, fy(lix, lez) - 0.0035, lez + 0.0005), (0.0024, 0.0022, 0.0028), ink, seg=10, rings=6))
        lid_u = [(s * 0.026, 1.6982), (s * 0.050, 1.7024), (s * 0.077, 1.7058)]
        objs.append(tube('LowerLidU', [(x, fy(x, z, 0.005), z) for x, z in lid_u], [0.0024, 0.0038, 0.0026], ink, sides=6))
        lid_l = [(s * 0.027, 1.6974), (s * 0.049, 1.6952), (s * 0.072, 1.6980)]
        objs.append(tube('LowerLidL', [(x, fy(x, z, 0.004), z) for x, z in lid_l], [0.0014, 0.0022, 0.0014], ink2, sides=6))
    # ---------------- curse markings
    # forehead crest: central teardrop + two swept horns meeting in a V + central spear
    objs.append(ellipsoid('ForeheadGem', (0, fy(0, 1.818, 0.003), 1.818), (0.0105, 0.0060, 0.0180), ink, seg=14, rings=8))
    for s in (-1, 1):
        horn = [(s * 0.055, 1.848), (s * 0.044, 1.836), (s * 0.030, 1.820), (s * 0.016, 1.803), (s * 0.005, 1.790)]
        objs.append(tube('CrestHorn', [(x, fy(x, z, 0.0035), z) for x, z in horn], [0.0022, 0.0062, 0.0068, 0.0054, 0.0032], ink, sides=7))
        # cheek zig-zag "seal"
        zig = [(s * 0.086, 1.684), (s * 0.070, 1.668), (s * 0.080, 1.655), (s * 0.062, 1.638), (s * 0.073, 1.622), (s * 0.058, 1.606), (s * 0.064, 1.595)]
        objs.append(tube('CheekBolt', [(x, fy(x, z, 0.0035), z) for x, z in zig], [0.0030, 0.0060, 0.0062, 0.0062, 0.0060, 0.0052, 0.0022], ink, sides=7))
        zig2 = [(s * 0.089, 1.662), (s * 0.078, 1.645), (s * 0.068, 1.626), (s * 0.062, 1.612)]
        objs.append(tube('CheekBoltB', [(x, fy(x, z, 0.0032), z) for x, z in zig2], [0.0028, 0.0050, 0.0044, 0.0020], ink, sides=6))
        # under-eye hook pointing toward the nose
        hook = [(s * 0.020, 1.6915), (s * 0.034, 1.6800), (s * 0.051, 1.6785), (s * 0.059, 1.6870)]
        objs.append(tube('UnderEyeHook', [(x, fy(x, z, 0.0032), z) for x, z in hook], [0.0022, 0.0048, 0.0046, 0.0018], ink, sides=6))
        # short outer temple tick
        tick = [(s * 0.092, 1.703), (s * 0.088, 1.692), (s * 0.081, 1.683)]
        objs.append(tube('TempleTick', [(x, fy(x, z, 0.003), z) for x, z in tick], [0.0020, 0.0040, 0.0020], ink, sides=5))
    objs.append(tube('CrestSpear', [(0, fy(0, 1.798, 0.0035), 1.798), (0, fy(0, 1.782, 0.004), 1.782), (0, fy(0, 1.762, 0.003), 1.762)], [0.0042, 0.0050, 0.0014], ink, sides=6))

    # ---------------- swept-back pink hair (undercut, flared temple tufts)
    objs.append(loft_z('HairCap', [(1.772, 0.094, 0.088, 0.022, 2.7), (1.815, 0.097, 0.092, 0.020, 2.65), (1.852, 0.089, 0.089, 0.019, 2.5),
                                   (1.880, 0.067, 0.073, 0.020, 2.4), (1.902, 0.030, 0.038, 0.020, 2.3)], hair, n=30))
    def tuft(base, tip, w, material, bend=(0, 0, 0)):
        base = Vector(base); tip = Vector(tip); bend = Vector(bend)
        mid1 = base.lerp(tip, 0.36) + bend * 0.85
        mid2 = base.lerp(tip, 0.72) + bend * 0.55 + Vector((0, 0, w * 0.25))
        objs.append(tube('Tuft', [base, mid1, mid2, tip], [w, w * 0.86, w * 0.5, 0.0022], material, sides=6))
    top_tufts = [
        (-0.075, -0.02, 1.885, -0.128, 0.05, 1.952, 0.038, hair, (-0.016, 0.0, 0.02)),
        (-0.046, -0.036, 1.892, -0.09, 0.048, 1.982, 0.038, hair, (-0.012, 0.012, 0.02)),
        (-0.015, -0.042, 1.896, -0.035, 0.034, 1.996, 0.040, hair_d, (-0.004, 0.01, 0.02)),
        (0.015, -0.042, 1.896, 0.032, 0.034, 1.996, 0.040, hair, (0.004, 0.01, 0.02)),
        (0.046, -0.036, 1.892, 0.09, 0.048, 1.982, 0.038, hair_d, (0.012, 0.012, 0.02)),
        (0.075, -0.02, 1.885, 0.128, 0.05, 1.952, 0.038, hair, (0.016, 0.0, 0.02)),
        (-0.060, 0.035, 1.884, -0.104, 0.148, 1.965, 0.042, hair, (-0.012, 0.02, 0.02)),
        (-0.020, 0.05, 1.89, -0.04, 0.182, 1.972, 0.044, hair_d, (-0.005, 0.02, 0.02)),
        (0.020, 0.05, 1.89, 0.042, 0.182, 1.968, 0.044, hair, (0.005, 0.02, 0.02)),
        (0.062, 0.035, 1.884, 0.108, 0.148, 1.962, 0.042, hair_d, (0.012, 0.02, 0.02)),
        (-0.075, 0.072, 1.864, -0.125, 0.19, 1.925, 0.045, hair, (-0.012, 0.025, 0.01)),
        (-0.030, 0.088, 1.865, -0.05, 0.232, 1.915, 0.046, hair_d, (-0.006, 0.02, 0.01)),
        (0.000, 0.09, 1.865, 0.0, 0.25, 1.898, 0.045, hair, (0, 0.02, 0.01)),
        (0.030, 0.088, 1.865, 0.05, 0.232, 1.915, 0.046, hair_d, (0.006, 0.02, 0.01)),
        (0.078, 0.072, 1.864, 0.125, 0.19, 1.922, 0.045, hair, (0.012, 0.025, 0.01)),
        (-0.035, -0.055, 1.874, -0.072, 0.002, 1.946, 0.030, hair, (-0.01, 0.012, 0.015)),
        (0.0, -0.060, 1.878, -0.004, 0.0, 1.958, 0.030, hair_d, (0, 0.012, 0.015)),
        (0.035, -0.055, 1.874, 0.073, 0.002, 1.945, 0.030, hair, (0.01, 0.012, 0.015)),
    ]
    for bx, by, bz, tx, ty, tz, w, m, bend in top_tufts:
        tuft((bx, by, bz), (tx, ty, tz), w, m, bend)
    # side-flared tufts + undercut temple pieces
    side_specs = [
        (0.085, -0.03, 1.875, 0.158, -0.058, 1.925, 0.036, hair, (0.010, -0.01, 0.012)),
        (0.092, -0.015, 1.845, 0.194, -0.016, 1.884, 0.038, hair_d, (0.012, 0.0, 0.008)),
        (0.094, 0.010, 1.83, 0.20, 0.045, 1.85, 0.036, hair, (0.012, 0.008, 0.004)),
        (0.09, 0.045, 1.83, 0.168, 0.115, 1.856, 0.038, hair_d, (0.01, 0.01, 0.006)),
        (0.086, 0.075, 1.845, 0.145, 0.158, 1.882, 0.038, hair, (0.01, 0.012, 0.008)),
        (0.088, -0.05, 1.842, 0.137, -0.086, 1.858, 0.028, hair_d, (0.01, -0.01, 0.006)),
        (0.075, -0.04, 1.878, 0.130, -0.06, 1.896, 0.030, hair, (0.01, -0.006, 0.008)),
        (0.09, 0.06, 1.80, 0.128, 0.092, 1.79, 0.026, hair_d, (0.008, 0.008, -0.004)),
    ]
    for s in (-1, 1):
        for bx, by, bz, tx, ty, tz, w, m, bend in side_specs:
            tuft((s * bx, by, bz), (s * tx, ty, tz), w, m, (s * bend[0], bend[1], bend[2]))
        # sideburns hugging the undercut
        tuft((s * 0.09, -0.04, 1.812), (s * 0.099, -0.046, 1.748), 0.021, hair_d, (s * 0.003, -0.004, 0))
        tuft((s * 0.094, -0.028, 1.80), (s * 0.106, -0.030, 1.762), 0.020, hair, (s * 0.003, -0.002, 0))
        tuft((s * 0.088, 0.085, 1.80), (s * 0.112, 0.125, 1.79), 0.028, hair_d, (s * 0.004, 0.006, -0.004))

    # ---------------- arms + Enma-Ten prayer hands
    for s in (-1, 1):
        shoulder = (s * 0.228, 0.005, 1.445)
        elbow = (s * 0.368, -0.085, 1.225)
        wrist = (s * 0.060, -0.243, 1.49)
        upper = sample_bez(shoulder, (s * 0.405, -0.02, 1.36), elbow, 5)
        fore_ctrl = ((elbow[0] + wrist[0]) / 2 + 0.03 * s, (elbow[1] + wrist[1]) / 2 - 0.075, (elbow[2] + wrist[2]) / 2 - 0.025)
        fore = sample_bez(elbow, fore_ctrl, wrist, 5)
        pts = upper + fore[1:]
        objs.append(tube('Sleeve', pts, [0.094, 0.087, 0.080, 0.072, 0.064, 0.060, 0.057, 0.054, 0.051], navy, sides=16))
        objs.append(ellipsoid('Elbow', elbow, (0.063, 0.063, 0.063), navy, seg=16, rings=9))
        dirv = (Vector(wrist) - Vector(pts[-2])).normalized()
        wv = Vector(wrist)
        objs.append(tube('Cuff', [wv - dirv * 0.060, wv - dirv * 0.024, wv + dirv * 0.004], [0.055, 0.054, 0.050], navy_hi, sides=16))
        # skin wrist to heel of hand
        wp = wv + dirv * 0.006
        heel = Vector((s * 0.033, -0.273, 1.508))
        objs.append(tube('WristSkin', [wp, wp.lerp(heel, 0.5), heel], [0.043, 0.040, 0.040], skin, sides=16))
        objs.append(ellipsoid('HandHeel', (s * 0.033, -0.273, 1.512), (0.036, 0.040, 0.046), skin, rot=(0.2, 0, s * -0.25), seg=18, rings=10))
        objs.append(ellipsoid('Palm', (s * 0.0255, -0.301, 1.558), (0.0265, 0.048, 0.064), skin, rot=(-0.05, 0, s * -0.05), seg=22, rings=13))
        # four slender fingers pressed together
        fdefs = [(-0.340, 1.604, 1.713, 0.0122, 0.027, 0.0048), (-0.315, 1.614, 1.727, 0.0126, 0.027, 0.0032),
                 (-0.291, 1.606, 1.704, 0.0120, 0.026, 0.0058), (-0.268, 1.586, 1.667, 0.0106, 0.026, 0.0122)]
        for k, (ybase, zb, zt, r, xb0, xt0) in enumerate(fdefs):
            xb = s * xb0; xt = s * xt0
            pts_f = [(xb, ybase, zb), (xb + (xt - xb) * 0.42, ybase - 0.008, zb + (zt - zb) * 0.42),
                     (xb + (xt - xb) * 0.78, ybase - 0.005, zb + (zt - zb) * 0.78), (xt, ybase, zt)]
            rad = [r, r * 0.95, r * 0.86, r * 0.72]
            objs.append(tube('Finger', pts_f, rad, skin, sides=10))
            objs.append(ellipsoid('Knuckle1', pts_f[1], (rad[1] * 1.03, rad[1] * 1.03, rad[1] * 1.03), skin, seg=10, rings=6))
            objs.append(ellipsoid('Knuckle2', pts_f[2], (rad[2] * 1.03, rad[2] * 1.03, rad[2] * 1.03), skin, seg=10, rings=6))
            objs.append(ellipsoid('FingerTip', pts_f[3], (rad[3], rad[3], rad[3]), skin, seg=12, rings=7))
            # dark purple lacquer nail on the outer edge of each fingertip
            objs.append(ellipsoid('Nail', (s * (abs(xt) + 0.0082), ybase - 0.001, zt - 0.0075), (0.0032, 0.0062, 0.0098), nail, seg=12, rings=7))
        # thumbs folded upright in front of the index bases
        tpts = [(s * 0.064, -0.279, 1.512), (s * 0.043, -0.322, 1.546), (s * 0.023, -0.339, 1.584), (s * 0.0105, -0.341, 1.614)]
        trad = [0.0185, 0.0158, 0.0128, 0.0092]
        objs.append(tube('Thumb', tpts, trad, skin, sides=11))
        objs.append(ellipsoid('ThumbJoint', tpts[1], (0.0160, 0.0160, 0.0160), skin, seg=12, rings=7))
        objs.append(ellipsoid('ThumbJoint2', tpts[2], (0.0130, 0.0130, 0.0130), skin, seg=12, rings=7))
        objs.append(ellipsoid('ThumbTip', tpts[3], (0.0094, 0.0094, 0.0094), skin, seg=12, rings=7))
        objs.append(ellipsoid('ThumbNail', (s * 0.0105, -0.3488, 1.609), (0.0045, 0.0022, 0.0078), nail, seg=12, rings=7))


# --------------------------------------------------------------------------- assemble
def make_character(ch):
    clear_scene(); make_materials()
    objs = []
    if ch == 'sukuna':
        build_sukuna_v2(objs)
    elif ch == 'gojo':
        skin = mat('Skin_Gojo'); jacket = mat('JacketBlack')
        build_torso(objs, ch, jacket, mat('JacketBlackHi'))
        build_legs_lotus(objs, mat('PantsBlack'), mat('Shoe'))
        build_head(objs, ch, skin, mat('HairWhite'), mat('HairWhiteBlue'), None, blindfold=True, markings=False)
        hair_gojo(objs)
        for s in (-1, 1): arm_gojo(objs, s, skin)
    else:
        skin = mat('Skin_Megumi'); jacket = mat('JacketNavy')
        build_torso(objs, ch, jacket, mat('JacketNavyHi'))
        build_legs_standing(objs, mat('PantsBlack'), mat('Shoe'))
        build_head(objs, ch, skin, mat('HairBlack'), mat('HairBlue'), mat('IrisGreen'), blindfold=False, markings=False)
        hair_megumi(objs)
        for s in (-1, 1): arm_megumi(objs, s, skin)
    # join everything
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ch.capitalize(); ob.data.name = ch.capitalize()
    # recompute normals outside
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    # stats
    ob.data.calc_loop_triangles()
    print('CHAR', ch, 'verts', len(ob.data.vertices), 'tris', len(ob.data.loop_triangles), 'mats', len(ob.data.materials))
    glb = os.path.join(ASSETS, ch + '.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=True,
                              export_animations=False, export_skins=False, export_yup=True,
                              export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False)
    print('EXPORTED', glb, os.path.getsize(glb), 'bytes')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, ch + '.blend'))

if __name__ == '__main__':
    which = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for ch in (which or ['sukuna', 'gojo', 'megumi']):
        make_character(ch)
