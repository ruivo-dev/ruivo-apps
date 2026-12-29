"""Malevolent Shrine — authored in Blender for the Domain Expansion app.

Run:  blender -b --python apps/domain-expansion/blender/shrine.py
Builds a grotesque two-tier Buddhist shrine (gaping fanged maw, horned bull
skull crest, tiled hip roofs, hanging human skulls, skull-strewn base and
gnarled corner trees) and exports apps/domain-expansion/assets/shrine.glb.

Front faces -Y in Blender, which becomes +Z after glTF's Y-up conversion.
Separate objects are kept for runtime animation:
  Shrine_Body, Shrine_Jaw, Shrine_SkullCrest, Shrine_Skulls, Shrine_Core, Shrine_Trees
"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
ASSETS = os.path.join(ROOT, 'apps', 'domain-expansion', 'assets')
OUT = os.path.join(ROOT, 'art-review', 'domain-expansion')
os.makedirs(ASSETS, exist_ok=True)
os.makedirs(OUT, exist_ok=True)

# --------------------------------------------------------------------------- scene + materials
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def srgb(r, g, b):
    def c(x): return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)

def mat(name, color, rough=0.6, metal=0.0, emit=None, emit_strength=0.0, double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = srgb(*color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit is not None:
        b.inputs['Emission Color'].default_value = srgb(*emit)
        b.inputs['Emission Strength'].default_value = emit_strength
    m.use_backface_culling = not double
    return m

M = {}
def make_materials():
    M['wood'] = mat('Shrine_Wood', (0.075, 0.042, 0.038), 0.72)
    M['wood_hi'] = mat('Shrine_WoodLight', (0.16, 0.085, 0.06), 0.68)
    M['red'] = mat('Shrine_LacquerRed', (0.43, 0.045, 0.045), 0.42)
    M['red_dark'] = mat('Shrine_LacquerDark', (0.19, 0.022, 0.026), 0.5)
    M['roof'] = mat('Shrine_Roof', (0.052, 0.055, 0.075), 0.42, 0.15, double=True)
    M['roof_rib'] = mat('Shrine_RoofRib', (0.105, 0.105, 0.14), 0.38, 0.25, double=True)
    M['gold'] = mat('Shrine_Gold', (0.6, 0.42, 0.16), 0.3, 0.85)
    M['bronze'] = mat('Shrine_Bronze', (0.24, 0.16, 0.075), 0.4, 0.75)
    M['bone'] = mat('Shrine_Bone', (0.72, 0.63, 0.48), 0.72)
    M['bone_dark'] = mat('Shrine_BoneDark', (0.47, 0.38, 0.28), 0.78)
    M['horn'] = mat('Shrine_Horn', (0.16, 0.125, 0.105), 0.52)
    M['horn_tip'] = mat('Shrine_HornTip', (0.05, 0.04, 0.038), 0.4)
    M['flesh'] = mat('Shrine_Flesh', (0.32, 0.045, 0.055), 0.5)
    M['flesh_hi'] = mat('Shrine_FleshLight', (0.53, 0.085, 0.09), 0.48)
    M['tongue'] = mat('Shrine_Tongue', (0.66, 0.11, 0.15), 0.4)
    M['dark'] = mat('Shrine_Void', (0.006, 0.004, 0.006), 0.9)
    M['stone'] = mat('Shrine_Stone', (0.11, 0.1, 0.105), 0.82)
    M['stone_dark'] = mat('Shrine_StoneDark', (0.05, 0.045, 0.05), 0.86)
    M['glow'] = mat('Shrine_Glow', (0.9, 0.16, 0.06), 0.4, emit=(1.0, 0.16, 0.05), emit_strength=11.0)
    M['glow_hot'] = mat('Shrine_GlowHot', (1.0, 0.55, 0.25), 0.3, emit=(1.0, 0.48, 0.2), emit_strength=16.0)
    M['glow_dim'] = mat('Shrine_GlowDim', (0.45, 0.08, 0.04), 0.5, emit=(1.0, 0.18, 0.06), emit_strength=4.0)
    M['eye'] = mat('Shrine_Eye', (1.0, 0.2, 0.08), 0.2, emit=(1.0, 0.22, 0.08), emit_strength=20.0)
    M['paper'] = mat('Shrine_Paper', (0.72, 0.68, 0.58), 0.85, double=True)
    M['straw'] = mat('Shrine_Straw', (0.42, 0.33, 0.19), 0.85)

# --------------------------------------------------------------------------- mesh helpers
def new_obj(name, verts, faces, material, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if material is not None:
        me.materials.append(material)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return ob

def box(name, center, size, material, rot=(0, 0, 0)):
    cx, cy, cz = center; sx, sy, sz = size[0] / 2, size[1] / 2, size[2] / 2
    vs = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
          (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    fs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = new_obj(name, vs, fs, material)
    R = Euler(rot, 'XYZ').to_matrix().to_4x4()
    ob.data.transform(Matrix.Translation(center) @ R)
    return ob

def sphere(name, center, scale, material, seg=18, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if material is not None: me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    me.transform(Matrix.Translation(center) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0)))
    return ob

def ico(name, center, scale, material, subdiv=2, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if material is not None: me.materials.append(material)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    me.transform(Matrix.Translation(center) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0)))
    return ob

def tube(name, pts, radii, material, sides=8, smooth=True, cap=True):
    pts = [Vector(p) for p in pts]
    n = len(pts)
    if not isinstance(radii, (list, tuple)): radii = [radii] * n
    if len(radii) != n: radii = [radii[0]] * n
    verts = []; faces = []
    prev_n = None
    for i, p in enumerate(pts):
        if i == 0: t = (pts[1] - pts[0])
        elif i == n - 1: t = (pts[-1] - pts[-2])
        else: t = (pts[i + 1] - pts[i - 1])
        if t.length < 1e-7: t = Vector((0, 0, 1))
        t.normalize()
        ref = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
        if prev_n is not None:
            ref = prev_n
            if abs(t.dot(ref)) > 0.95: ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        a = t.cross(ref).normalized(); b = t.cross(a).normalized()
        prev_n = a
        for s in range(sides):
            ang = 2 * math.pi * s / sides
            verts.append(p + a * math.cos(ang) * radii[i] + b * math.sin(ang) * radii[i])
    for i in range(n - 1):
        for s in range(sides):
            a = i * sides + s; b = i * sides + (s + 1) % sides
            c = (i + 1) * sides + (s + 1) % sides; d = (i + 1) * sides + s
            faces.append((a, b, c, d))
    if cap:
        verts.append(pts[0]); c0 = len(verts) - 1
        verts.append(pts[-1]); c1 = len(verts) - 1
        base = (n - 1) * sides
        for s in range(sides):
            faces.append((c0, (s + 1) % sides, s))
            faces.append((c1, base + s, base + (s + 1) % sides))
    return new_obj(name, verts, faces, material, smooth=smooth)

def cone(name, base, tip, r0, material, sides=7, r1=0.004):
    return tube(name, [base, tip], [r0, r1], material, sides=sides, smooth=False)

def superellipse_ring(y, rx, rz, zc, n=16, e=2.6):
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        ca, sa = math.cos(a), math.sin(a)
        x = math.copysign(abs(ca) ** (2.0 / e), ca) * rx
        z = zc + math.copysign(abs(sa) ** (2.0 / e), sa) * rz
        pts.append((x, y, z))
    return pts

def loft_y(name, sections, material, n=18, e=2.6, smooth=True):
    """Loft superellipse rings along Blender Y. sections: (y, rx, rz, zc, e?)."""
    rings = []
    for sec in sections:
        y, rx, rz, zc = sec[:4]
        ee = sec[4] if len(sec) > 4 else e
        rings.append(superellipse_ring(y, rx, rz, zc, n, ee))
    verts = [p for r in rings for p in r]; faces = []
    for i in range(len(rings) - 1):
        for j in range(n):
            a = i * n + j; b = i * n + (j + 1) % n; c = (i + 1) * n + (j + 1) % n; d = (i + 1) * n + j
            faces.append((a, b, c, d))
    # caps
    c0 = sum((Vector(p) for p in rings[0]), Vector()) / n; ci = len(verts); verts.append(c0)
    for j in range(n): faces.append((ci, (j + 1) % n, j))
    c1 = sum((Vector(p) for p in rings[-1]), Vector()) / n; ci = len(verts); verts.append(c1)
    base = (len(rings) - 1) * n
    for j in range(n): faces.append((ci, base + j, base + (j + 1) % n))
    return new_obj(name, verts, faces, material, smooth=smooth)

def ring_torus(name, center, rx, ry, tube_r, material, seg=28, sides=8, plane='xz'):
    pts = []
    for i in range(seg + 1):
        a = 2 * math.pi * i / seg
        c = math.cos(a); s = math.sin(a)
        if plane == 'xz': p = (center[0] + rx * c, center[1], center[2] + ry * s)
        elif plane == 'xy': p = (center[0] + rx * c, center[1] + ry * s, center[2])
        else: p = (center[0], center[1] + rx * c, center[2] + ry * s)
        pts.append(p)
    return tube(name, pts[:-1] + [pts[0]], tube_r, material, sides=sides)

def join(objs, name, pivot=None):
    objs = [o for o in objs if o is not None]
    if not objs: return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name; ob.data.name = name
    if pivot is not None:
        p = Vector(pivot)
        ob.data.transform(Matrix.Translation(-p))
        ob.location = p
    return ob

def apply_transform(ob, mtx):
    if ob.location.length > 0 or any(abs(v) > 1e-6 for v in ob.rotation_euler) or any(abs(v - 1) > 1e-6 for v in ob.scale):
        pass
    ob.data.transform(mtx)

# --------------------------------------------------------------------------- roofs
def roof_patch(name, side, inner, outer, corner_lift, power, mat_top, ribs, rib_mat, sag=0.0):
    """One sloping side of a hip roof. inner/outer = (hx, hy, z)."""
    ihx, ihy, iz = inner; ohx, ohy, oz = outer
    NU = 12; NV = 10
    def P(u, v, lift=0.0):
        wave = v ** power
        z = iz + (oz - iz) * wave
        z += corner_lift * (abs(u) ** 3.0) * (v ** 2.4)
        z += sag * math.sin(math.pi * v) * (1.0 - 0.5 * abs(u))
        if side == 'front':
            return Vector((u * (ihx + (ohx - ihx) * v), -(ihy + (ohy - ihy) * v), z + lift))
        if side == 'back':
            return Vector((u * (ihx + (ohx - ihx) * v), (ihy + (ohy - ihy) * v), z + lift))
        if side == 'left':
            return Vector((-(ihx + (ohx - ihx) * v), u * (ihy + (ohy - ihy) * v), z + lift))
        return Vector(((ihx + (ohx - ihx) * v), u * (ihy + (ohy - ihy) * v), z + lift))
    verts = []; faces = []
    for iv in range(NV + 1):
        v = iv / NV
        for iu in range(NU + 1):
            u = -1.0 + 2.0 * iu / NU
            verts.append(P(u, v))
    for iv in range(NV):
        for iu in range(NU):
            a = iv * (NU + 1) + iu; b = a + 1; c = a + NU + 2; d = a + NU + 1
            faces.append((a, b, c, d))
    top = new_obj(name, verts, faces, mat_top, smooth=True)
    rib_objs = []
    if ribs:
        nrib = 18 if side in ('front', 'back') else 12
        for k in range(nrib):
            u = -0.93 + 1.86 * (k + 0.5) / nrib
            pts = [P(u, j / 8.0, 0.035) for j in range(9)]
            rib_objs.append(tube(name + '_rib', pts, [0.028, 0.036, 0.04, 0.044, 0.046, 0.046, 0.046, 0.045, 0.04], rib_mat, sides=5, smooth=True, cap=False))
        # outer eave edge beam, slightly under the tiles
        edge = [P(-1.0 + 2.0 * j / 16.0, 1.0, -0.02) for j in range(17)]
        rib_objs.append(tube(name + '_eave', edge, 0.11, M['wood_hi'], sides=6, smooth=False))
    return [top] + rib_objs

def make_roof(inner, outer, corner_lift, power, ribs=True, sag=0.0):
    objs = []
    for side in ('front', 'back', 'left', 'right'):
        objs += roof_patch('Roof_' + side, side, inner, outer, corner_lift, power, M['roof'], ribs, M['roof_rib'], sag)
    # fascia / eave trim along outer perimeter at z=outer[2]+corner lift handled by curved tubes
    ohx, ohy, oz = outer
    for side in ('front', 'back'):
        y = -ohy if side == 'front' else ohy
        pts = []
        for j in range(17):
            u = -1 + 2 * j / 16; x = u * ohx
            z = oz + corner_lift * (abs(u) ** 3.0) + sag * 0.0
            pts.append((x, y, z - 0.11))
        objs.append(tube('EaveTrim', pts, 0.14, M['gold'], sides=6, smooth=False))
    for side in ('left', 'right'):
        x = -ohx if side == 'left' else ohx
        pts = []
        for j in range(13):
            u = -1 + 2 * j / 12; y = u * ohy
            z = oz + corner_lift * (abs(u) ** 3.0)
            pts.append((x, y, z - 0.11))
        objs.append(tube('EaveTrimS', pts, 0.14, M['gold'], sides=6, smooth=False))
    return objs

# --------------------------------------------------------------------------- skulls
def bull_skull(prefix, center, scale, yaw=0.0, pitch=0.0, roll=0.0, horn_scale=1.0, horn_mat='horn', bone_mat='bone', eyes=True, teeth=True):
    rnd = prefix
    parts = []
    sections = [
        (0.56, 0.50, 0.50, 0.10), (0.25, 0.76, 0.68, 0.16), (-0.12, 0.74, 0.62, 0.10),
        (-0.48, 0.56, 0.47, -0.08), (-0.82, 0.46, 0.38, -0.26), (-1.14, 0.38, 0.31, -0.42),
        (-1.38, 0.30, 0.24, -0.53), (-1.50, 0.18, 0.15, -0.59),
    ]
    parts.append(loft_y(rnd + '_cranium', sections, M[bone_mat], n=18, e=2.7))
    # brow ridge + cheek bones
    for s in (-1, 1):
        parts.append(sphere(rnd + '_brow', (s * 0.42, -0.38, 0.22), (0.34, 0.22, 0.18), M[bone_mat], seg=12, rings=7))
        parts.append(sphere(rnd + '_cheek', (s * 0.52, -0.58, -0.15), (0.22, 0.28, 0.2), M[bone_mat], seg=12, rings=7))
        # eye sockets
        parts.append(sphere(rnd + '_socket', (s * 0.56, -0.54, 0.0), (0.225, 0.16, 0.205), M['dark'], seg=14, rings=8))
        if eyes:
            parts.append(sphere(rnd + '_eye', (s * 0.575, -0.675, 0.005), (0.07, 0.05, 0.072), M['eye'], seg=10, rings=6))
    # nasal cavity
    parts.append(sphere(rnd + '_nose', (0, -1.44, -0.55), (0.13, 0.10, 0.115), M['dark'], seg=10, rings=6))
    # ridge along the top
    parts.append(tube(rnd + '_ridge', [(0, 0.45, 0.70), (0, 0.05, 0.88), (0, -0.3, 0.62), (0, -0.75, 0.18)], [0.06, 0.09, 0.08, 0.045], M[bone_mat], sides=6))
    # upper teeth along the sides of the snout
    if teeth:
        for s in (-1, 1):
            for k in range(4):
                yy = -1.33 + k * 0.18
                xx = s * (0.2 + k * 0.035)
                base = (xx, yy, -0.58 - k * 0.035)
                parts.append(cone(rnd + '_tooth', base, (xx * 1.02, yy - 0.02, base[2] - 0.2 - 0.03 * (3 - k)), 0.055, M['bone_dark'], sides=6))
    # huge curved horns
    for s in (-1, 1):
        pts = [(s * 0.62, 0.05, 0.40), (s * 1.02, -0.02, 0.55), (s * 1.42, -0.06, 0.78),
               (s * 1.76, -0.02, 1.12), (s * 1.86, 0.05, 1.5), (s * 1.64, 0.10, 1.86), (s * 1.32, 0.12, 2.04)]
        radii = [0.30, 0.27, 0.235, 0.195, 0.15, 0.10, 0.03]
        if horn_scale != 1.0:
            pts = [(s * 0.62 + (p[0] - s * 0.62) * horn_scale, p[1] * horn_scale, 0.40 + (p[2] - 0.40) * horn_scale) for p in pts]
            radii = [r * min(1.15, horn_scale) for r in radii]
        parts.append(tube(rnd + '_horn', pts, radii, M[horn_mat], sides=10))
        # horn tip band + rings
        parts.append(sphere(rnd + '_hornroot', (s * 0.64, 0.05, 0.42), (0.33, 0.3, 0.33), M['bone_dark'], seg=12, rings=7))
        parts.append(ring_torus(rnd + '_hornring', (pts[2][0], pts[2][1], pts[2][2]), 0.0, 0.0, 0.0, M['gold'])) if False else None
    allp = [p for p in parts if p is not None]
    rot = Euler((pitch, roll, yaw), 'XYZ').to_matrix().to_4x4()
    mtx = Matrix.Translation(center) @ rot @ Matrix.Diagonal((scale, scale, scale, 1.0))
    for o in allp: o.data.transform(mtx)
    return allp

def human_skull(prefix, center, scale, yaw=0.0, pitch=0.0):
    parts = []
    parts.append(sphere(prefix + '_cranium', (0, 0.02, 0.18), (0.44, 0.5, 0.5), M['bone'], seg=14, rings=9))
    parts.append(sphere(prefix + '_face', (0, -0.25, -0.06), (0.32, 0.31, 0.36), M['bone'], seg=14, rings=8))
    parts.append(sphere(prefix + '_jaw', (0, -0.28, -0.3), (0.24, 0.22, 0.2), M['bone_dark'], seg=12, rings=7))
    for s in (-1, 1):
        parts.append(sphere(prefix + '_socket', (s * 0.17, -0.48, 0.1), (0.13, 0.07, 0.15), M['dark'], seg=10, rings=6))
        parts.append(sphere(prefix + '_cheek', (s * 0.27, -0.32, -0.08), (0.11, 0.14, 0.18), M['bone_dark'], seg=10, rings=6))
    parts.append(sphere(prefix + '_nose', (0, -0.515, -0.12), (0.065, 0.05, 0.1), M['dark'], seg=8, rings=5))
    for k in range(5):
        x = -0.14 + k * 0.07
        parts.append(box(prefix + '_tooth', (x, -0.47, -0.28), (0.05, 0.045, 0.11), M['bone']))
    rot = Euler((pitch, 0, yaw), 'XYZ').to_matrix().to_4x4()
    mtx = Matrix.Translation(center) @ rot @ Matrix.Diagonal((scale, scale, scale, 1.0))
    for o in parts: o.data.transform(mtx)
    return parts

# --------------------------------------------------------------------------- gnarly trees
def gnarled_tree(prefix, base, height, seed, with_lantern=True):
    rng = random.Random(seed); parts = []
    bx, by, bz = base
    def branch(p0, dirv, length, r0, depth, twist):
        pts = [Vector(p0)]; radii = [r0]; d = Vector(dirv).normalized(); p = Vector(p0)
        segs = 5 + depth
        for i in range(segs):
            ang = twist * (i * 0.95 + seed) + (rng.random() - 0.5) * 0.7
            d = (d + Vector((math.cos(ang) * 0.42, math.sin(ang) * 0.42, 0.18 + 0.12 * rng.random()))).normalized()
            p = p + d * (length / segs)
            pts.append(p.copy()); radii.append(r0 * (1.0 - 0.82 * (i + 1) / segs))
        parts.append(tube(prefix + '_br', pts, radii, M['wood'], sides=7))
        if depth > 0:
            n = 2 if depth == 1 else 3
            for b in range(n):
                idx = 1 + (b + 1) * segs // (n + 1)
                nd = (d + Vector(((rng.random() - 0.5) * 1.7, (rng.random() - 0.5) * 1.7, 0.45 + rng.random() * 0.5))).normalized()
                branch(pts[idx], nd, length * (0.52 + rng.random() * 0.16), radii[idx] * 0.8, depth - 1, twist + 1.7)
    base_dir = Vector(((rng.random() - 0.5) * 0.4, (rng.random() - 0.5) * 0.4, 1.0))
    branch((bx, by, bz), base_dir, height, 0.30, 2, rng.random() * 2.0)
    # root flare
    for k in range(5):
        a = k * math.pi * 2 / 5 + seed
        parts.append(tube(prefix + '_root', [(bx + math.cos(a) * 0.05, by + math.sin(a) * 0.05, bz + 0.28), (bx + math.cos(a) * 0.38, by + math.sin(a) * 0.38, bz + 0.05), (bx + math.cos(a) * 0.72, by + math.sin(a) * 0.72, bz - 0.02)], [0.17, 0.12, 0.04], M['wood'], sides=6))
    if with_lantern:
        # hanging paper charm
        parts.append(sphere(prefix + '_orb', (bx + 0.42, by - 0.2, bz + height * 0.58), (0.15, 0.15, 0.2), M['glow'], seg=10, rings=6))
        parts.append(tube(prefix + '_cord', [(bx + 0.42, by - 0.2, bz + height * 0.58 + 0.18), (bx + 0.42, by - 0.2, bz + height * 0.58 + 0.62)], 0.022, M['dark'], sides=5))
    return parts

# --------------------------------------------------------------------------- main build
def build():
    clear_scene(); make_materials()
    Z0 = 0.62  # stage top
    body = []; core = []; jaw = []; skulls = []; trees = []; crest = []

    # ---- plinth and steps
    body.append(box('Plinth', (0, 0, 0.29), (11.0, 7.6, 0.58), M['stone_dark']))
    body.append(box('PlinthTop', (0, 0, Z0 - 0.06), (10.7, 7.3, 0.14), M['stone']))
    body.append(box('PlinthTrim', (0, 0, 0.53), (11.15, 7.75, 0.13), M['stone']))
    for k in range(4):
        body.append(box('Step%d' % k, (0, -4.12 - k * 0.36, 0.52 - k * 0.135), (4.0 - k * 0.28, 0.48, 0.2), M['stone']))
    # carved stone side kerbs
    for s in (-1, 1):
        body.append(box('Kerb', (s * 5.05, -4.1, 0.42), (0.72, 0.62, 0.48), M['stone']))
        body.append(sphere('KerbOrb', (s * 5.05, -4.1, 0.8), (0.28, 0.28, 0.32), M['stone'], seg=12, rings=7))

    # ---- first storey: columns
    col_xs = [-3.66, -2.26, -1.14, 1.14, 2.26, 3.66]
    cols = []
    for y in (-2.34, 2.34):
        for x in col_xs: cols.append((x, y))
    for x in (-3.68, 3.68):
        for y in (-0.78, 0.78, 2.34, -2.34): cols.append((x, y))
    # dedupe
    cols = list(dict.fromkeys(cols))
    for i, (x, y) in enumerate(cols):
        body.append(tube('ColBase', [(x, y, Z0), (x, y, Z0 + 0.22)], [0.25, 0.22], M['stone'], sides=8, smooth=False))
        body.append(tube('Col', [(x, y, Z0 + 0.2), (x, y, Z0 + 1.3), (x, y, Z0 + 2.52)], [0.175, 0.17, 0.16], M['red'], sides=10))
        body.append(ring_torus('ColBand', (x, y, Z0 + 2.2), 0.18, 0.18, 0.035, M['gold'], seg=12, sides=5, plane='xy'))
        # bracket block stack above column
        body.append(box('BracketA', (x, y, Z0 + 2.64), (0.46, 0.46, 0.18), M['red_dark']))
        body.append(box('BracketB', (x, y - (0.16 if y < 0 else -0.16), Z0 + 2.80), (0.82, 0.34, 0.16), M['red']))
        body.append(box('BracketC', (x, y - (0.26 if y < 0 else -0.26), Z0 + 2.93), (1.08, 0.3, 0.12), M['gold']))

    # walls (recessed inside the colonnade)
    body.append(box('WallBack', (0, 2.34, Z0 + 1.25), (7.3, 0.2, 2.5), M['wood']))
    body.append(box('WallLeft', (-3.68, 0, Z0 + 1.25), (0.2, 4.78, 2.5), M['wood']))
    body.append(box('WallRight', (3.68, 0, Z0 + 1.25), (0.2, 4.78, 2.5), M['wood']))
    for s in (-1, 1):
        xc = s * 2.4
        body.append(box('WallFrontSide', (xc, -2.34, Z0 + 1.25), (2.5, 0.18, 2.5), M['wood']))
        # lattice window, dim red glow
        core.append(box('WindowGlow', (xc, -2.455, Z0 + 1.45), (1.45, 0.04, 1.18), M['glow_dim']))
        for gx in range(-3, 4):
            body.append(box('LatticeV', (xc + gx * 0.2, -2.49, Z0 + 1.45), (0.055, 0.05, 1.25), M['red_dark']))
        for gz in range(-2, 3):
            body.append(box('LatticeH', (xc, -2.49, Z0 + 1.45 + gz * 0.28), (1.52, 0.055, 0.05), M['red_dark']))
        # side wall window slits
        for wy in (-1.2, -0.35, 0.5, 1.35):
            core.append(box('SideGlow', (s * 3.8, wy, Z0 + 1.5), (0.035, 0.5, 0.95), M['glow_dim']))
            body.append(box('SideBarA', (s * 3.83, wy, Z0 + 1.5), (0.055, 0.08, 1.02), M['red_dark']))
            body.append(box('SideBarB', (s * 3.83, wy, Z0 + 1.2), (0.05, 0.56, 0.07), M['red_dark']))
            body.append(box('SideBarC', (s * 3.83, wy, Z0 + 1.8), (0.05, 0.56, 0.07), M['red_dark']))
        # horizontal red bands on facade
        body.append(box('BaseBand', (xc, -2.455, Z0 + 0.16), (2.56, 0.08, 0.2), M['red_dark']))

    # lintels and tie beams
    for y in (-2.4, 2.4):
        body.append(box('Lintel', (0, y, Z0 + 2.55), (8.28, 0.34, 0.38), M['wood_hi']))
        body.append(box('LintelCap', (0, y, Z0 + 2.55), (8.48, 0.42, 0.1), M['gold']))
        body.append(box('TieBeam', (0, y + (0.08 if y < 0 else -0.08), Z0 + 2.3), (8.1, 0.22, 0.2), M['red']))
    for s in (-1, 1):
        body.append(box('SideBeam', (s * 3.86, 0, Z0 + 2.55), (0.32, 5.2, 0.38), M['wood_hi']))
        body.append(box('SideBeamCap', (s * 3.86, 0, Z0 + 2.55), (0.38, 5.35, 0.1), M['gold']))
        body.append(box('SideTie', (s * 3.87, 0, Z0 + 2.3), (0.24, 5.0, 0.2), M['red']))

    # interior: altar, fire, glow wall, lanterns
    core.append(box('InnerGlow', (0, 2.2, Z0 + 1.25), (2.3, 0.05, 2.3), M['glow']))
    body.append(box('Altar', (0, 1.25, Z0 + 0.42), (2.2, 1.1, 0.84), M['dark']))
    body.append(box('AltarTop', (0, 1.25, Z0 + 0.88), (2.5, 1.3, 0.14), M['red_dark']))
    core.append(ico('InnerFire', (0, 0.95, Z0 + 1.45), (0.42, 0.42, 0.52), M['glow_hot'], subdiv=2))
    for s in (-1, 1):
        core.append(sphere('HangOrb', (s * 1.62, -1.64, Z0 + 1.86), (0.19, 0.19, 0.24), M['glow'], seg=12, rings=7))
        body.append(tube('HangOrbCap', [(s * 1.62, -1.64, Z0 + 2.08), (s * 1.62, -1.64, Z0 + 2.34)], 0.055, M['dark'], sides=6))
    # ceiling
    body.append(box('Ceiling', (0, 0.02, Z0 + 2.46), (7.3, 4.7, 0.14), M['wood']))

    # ---- great maw (front central doorway)
    # flesh lip columns / corners
    for s in (-1, 1):
        body.append(tube('MawCorner', [(s * 1.1, -2.44, Z0 + 0.06), (s * 1.16, -2.5, Z0 + 0.55), (s * 1.07, -2.5, Z0 + 1.35), (s * 1.15, -2.5, Z0 + 2.05), (s * 1.1, -2.44, Z0 + 2.42)], [0.16, 0.2, 0.17, 0.2, 0.16], M['flesh'], sides=8))
    # upper palate & teeth
    body.append(sphere('UpperPalate', (0, -2.44, Z0 + 2.37), (1.1, 0.34, 0.2), M['flesh'], seg=16, rings=8))
    upper_tooth = [(-0.9, 0.44), (-0.64, 0.58), (-0.36, 0.38), (-0.0, 0.62), (0.36, 0.42), (0.64, 0.6), (0.9, 0.40)]
    for x, ln in upper_tooth:
        body.append(cone('UpperFang', (x, -2.61, Z0 + 2.42), (x * 0.96, -2.67, Z0 + 2.42 - ln), 0.115, M['bone'], sides=7))
    # inner row deeper in
    for x, ln in [(-0.72, 0.3), (-0.24, 0.36), (0.24, 0.34), (0.72, 0.3)]:
        body.append(cone('InnerFang', (x, -2.15, Z0 + 2.32), (x, -2.12, Z0 + 2.32 - ln), 0.085, M['bone_dark'], sides=6))

    # lower jaw (animatable), pivot at the back of the mouth
    jaw.append(sphere('LowerGum', (0, -2.46, Z0 + 0.16), (1.08, 0.38, 0.22), M['flesh_hi'], seg=16, rings=8))
    lower_tooth = [(-0.82, 0.42), (-0.54, 0.3), (-0.22, 0.5), (0.12, 0.34), (0.44, 0.52), (0.82, 0.4)]
    for x, ln in lower_tooth:
        jaw.append(cone('LowerFang', (x, -2.62, Z0 + 0.24), (x * 0.95, -2.68, Z0 + 0.24 + ln), 0.105, M['bone'], sides=7))
    for x in (-0.7, -0.35, 0.0, 0.35, 0.7):
        jaw.append(cone('LowerSmallTooth', (x, -2.4, Z0 + 0.25), (x, -2.36, Z0 + 0.5), 0.07, M['bone_dark'], sides=6))
    # tongue
    jaw.append(sphere('TongueBase', (0, -1.65, Z0 + 0.27), (0.56, 0.98, 0.13), M['tongue'], seg=16, rings=8))
    jaw.append(sphere('TongueTip', (0.04, -2.56, Z0 + 0.26), (0.36, 0.42, 0.11), M['tongue'], seg=14, rings=7))
    jaw.append(tube('TongueGroove', [(0, -1.05, Z0 + 0.39), (0, -1.7, Z0 + 0.41), (0, -2.4, Z0 + 0.37)], 0.025, M['flesh'], sides=5))
    # tongue root inside
    body.append(sphere('TongueRoot', (0, -0.72, Z0 + 0.3), (0.55, 0.78, 0.16), M['flesh'], seg=14, rings=7))

    # ---- side wall maws
    for s in (-1, 1):
        cx = s * 3.82
        body.append(sphere('SideMawBack', (cx, -0.2, Z0 + 1.56), (0.16, 0.86, 0.95), M['flesh'], seg=16, rings=9))
        core.append(sphere('SideMawGlow', (s * 3.97, -0.2, Z0 + 1.56), (0.08, 0.62, 0.68), M['glow_dim'], seg=14, rings=8))
        body.append(tube('SideMawTongue', [(s * 3.99, -0.3, Z0 + 1.12), (s * 4.08, -0.25, Z0 + 1.22), (s * 4.14, -0.35, Z0 + 1.35)], [0.27, 0.22, 0.1], M['tongue'], sides=7))
        for k in range(5):
            yy = -0.72 + k * 0.26
            body.append(cone('SideMawToothU', (s * 3.98, yy, Z0 + 2.3), (s * 4.02, yy, Z0 + 1.98 - 0.05 * (k % 2)), 0.085, M['bone'], sides=6))
            if k % 2 == 0:
                body.append(cone('SideMawToothL', (s * 3.98, yy + 0.13, Z0 + 0.9), (s * 4.02, yy + 0.13, Z0 + 1.2), 0.075, M['bone_dark'], sides=6))
        body.append(ring_torus('SideMawLip', (s * 3.97, -0.2, Z0 + 1.56), 0.82, 0.92, 0.14, M['flesh_hi'], seg=26, sides=7, plane='yz'))

    # rope + shide charms across the front
    rope_pts = [(-3.85, -2.66, Z0 + 2.18), (-2.6, -2.72, Z0 + 2.05), (-1.3, -2.74, Z0 + 1.98), (0, -2.75, Z0 + 1.95), (1.3, -2.74, Z0 + 1.98), (2.6, -2.72, Z0 + 2.05), (3.85, -2.66, Z0 + 2.18)]
    body.append(tube('Shimenawa', rope_pts, [0.07, 0.09, 0.11, 0.12, 0.11, 0.09, 0.07], M['straw'], sides=7))
    for sx in (-3.25, -2.7, 2.7, 3.25):
        zt = Z0 + 2.07
        for k in range(4):
            xoff = (0.13 if k % 2 == 0 else -0.1)
            body.append(box('Shide', (sx + xoff, -2.76, zt - 0.16 - k * 0.19), (0.21, 0.025, 0.22), M['paper'], rot=(0, 0, 0.42 if k % 2 == 0 else -0.42)))

    # ---- lower skirt roof (between storeys)
    low_inner = (3.45, 1.85, 4.16); low_outer = (5.48, 3.98, 3.22)
    body += make_roof(low_inner, low_outer, 0.46, 1.0, ribs=True, sag=-0.06)

    # ---- upper storey
    body.append(box('UpperBase', (0, 0.04, 4.22), (5.8, 3.86, 0.26), M['wood']))
    body.append(box('UpperBaseTrim', (0, 0.04, 4.31), (6.0, 4.06, 0.1), M['gold']))
    body.append(box('UpperWall', (0, 0.04, 4.98), (4.9, 3.05, 1.32), M['wood']))
    for s in (-1, 1):
        for yy in (-1.4, 1.5):
            body.append(tube('UpperCol', [(s * 2.42, yy, 4.36), (s * 2.42, yy, 4.98), (s * 2.42, yy, 5.66)], [0.15, 0.14, 0.15], M['red'], sides=9))
    # upper front glowing doors + small maw
    core.append(box('UpperFrontGlow', (0, -1.52, 4.98), (1.0, 0.04, 0.86), M['glow_dim']))
    for gx in range(-2, 3):
        body.append(box('UpperLatticeV', (gx * 0.22, -1.55, 4.98), (0.05, 0.05, 0.92), M['red_dark']))
    for gz in (-0.28, 0.0, 0.28):
        body.append(box('UpperLatticeH', (0, -1.55, 4.98 + gz), (1.1, 0.055, 0.045), M['red_dark']))
    body.append(sphere('UpperMaw', (0, -1.6, 5.33), (0.62, 0.22, 0.32), M['flesh'], seg=14, rings=7))
    core.append(sphere('UpperMawGlow', (0, -1.74, 5.33), (0.38, 0.1, 0.16), M['glow'], seg=10, rings=6))
    for k in range(5):
        x = -0.5 + k * 0.25
        body.append(cone('UpperMawT', (x, -1.76, 5.56), (x, -1.8, 5.34 - 0.03 * (k % 2)), 0.07, M['bone'], sides=6))
        body.append(cone('UpperMawB', (x + 0.07, -1.76, 5.13), (x + 0.07, -1.8, 5.32), 0.055, M['bone_dark'], sides=6))
    # side glow slits on upper storey
    for s in (-1, 1):
        for wy in (-0.8, 0.1, 1.0):
            core.append(box('UpperSideGlow', (s * 2.46, wy, 4.99), (0.035, 0.45, 0.72), M['glow_dim']))
            body.append(box('UpperSideBar', (s * 2.49, wy, 4.99), (0.055, 0.07, 0.8), M['red_dark']))
    # bracket rows under top roof
    for s in (-1, 1):
        for k in range(7):
            x = -2.4 + k * 0.8
            body.append(box('UpBracket', (x, s * 1.55, 5.68), (0.5, 0.4, 0.16), M['red_dark']))
            body.append(box('UpBracket2', (x, s * 1.7, 5.8), (0.7, 0.32, 0.13), M['gold']))

    # ---- upper grand roof
    up_inner = (2.55, 0.045, 8.55); up_outer = (6.25, 4.95, 5.5)
    body += make_roof(up_inner, up_outer, 1.08, 0.84, ribs=True, sag=0.0)
    # roof ridge cap and gold bands
    ridge_pts = []
    for k in range(17):
        x = -3.0 + 6.0 * k / 16
        z = 8.62 + 0.26 * (abs(x / 3.0) ** 4.0)
        ridge_pts.append((x, 0.0, z))
    body.append(tube('RidgeBeam', ridge_pts, [0.2 + 0.07 * (abs(-3 + 6 * k / 16) / 3) ** 3 for k in range(17)], M['roof_rib'], sides=10))
    for xx in (-1.9, -0.65, 0.65, 1.9):
        body.append(box('RidgeBand', (xx, 0, 8.65), (0.2, 0.5, 0.52), M['gold']))
    # curling ridge-end ornaments
    for s in (-1, 1):
        pts = [(s * 2.82, 0, 8.62), (s * 3.18, 0, 8.88), (s * 3.42, 0, 9.3), (s * 3.48, 0, 9.78), (s * 3.32, 0, 10.12), (s * 3.12, 0, 10.22)]
        body.append(tube('RidgeFinial', pts, [0.24, 0.22, 0.18, 0.14, 0.09, 0.025], M['bronze'], sides=9))
        body.append(sphere('FinialJewel', (s * 3.12, 0, 10.24), (0.12, 0.12, 0.14), M['gold'], seg=10, rings=6))

    # ---- giant horned bull-skull crest on the roof front
    crest += bull_skull('CrestSkull', (0, -2.05, 7.98), 1.16, yaw=0.0, pitch=0.13, roll=0.0, horn_scale=1.14, horn_mat='bone_dark', bone_mat='bone', eyes=True, teeth=True)
    # crown horns rising behind the skull
    for s in (-1, 1):
        pts = [(s * 1.05, 0.45, 8.25), (s * 1.85, 0.25, 8.72), (s * 2.65, 0.05, 9.3), (s * 3.28, -0.08, 9.95), (s * 3.62, -0.12, 10.62), (s * 3.52, -0.1, 11.05)]
        crest.append(tube('CrownHorn', pts, [0.34, 0.31, 0.27, 0.22, 0.15, 0.03], M['horn'], sides=11))
        crest.append(sphere('CrownHornRoot', (s * 1.08, 0.45, 8.27), (0.42, 0.4, 0.42), M['horn'], seg=14, rings=8))
        # gold collars on horns
        crest.append(tube('CrownBand', [(s * 1.86, 0.245, 8.73), (s * 1.93, 0.23, 8.78)], [0.33, 0.325], M['gold'], sides=11, cap=False))
    # decorative gold crest jewel between horns
    crest.append(sphere('CrestEye', (0, -2.72, 8.64), (0.15, 0.1, 0.19), M['eye'], seg=10, rings=6))
    crest.append(ring_torus('CrestHalo', (0, -2.34, 8.62), 0.42, 0.42, 0.055, M['gold'], seg=24, sides=6, plane='xz'))

    # ---- hanging human skulls from roof corners and front eave
    hangs = [(-5.55, -4.25, 6.3, 2.55), (5.55, -4.25, 6.3, 2.55), (-5.55, 4.25, 6.3, 2.55), (5.55, 4.25, 6.3, 2.55),
             (-2.85, -4.72, 6.28, 2.1), (2.85, -4.72, 6.28, 2.1)]
    for i, (hx, hy, hz, ln) in enumerate(hangs):
        top_z = hz + 0.28
        bot_z = hz - ln
        body.append(tube('HangChain', [(hx, hy, top_z), (hx, hy, bot_z + 0.24)], 0.035, M['bronze'], sides=5))
        skulls += human_skull('HangHuman%d' % i, (hx, hy, bot_z + 0.1), 0.5, yaw=(0.2 if hx > 0 else -0.2), pitch=0.12)
        body.append(sphere('HangKnot', (hx, hy, top_z), (0.09, 0.09, 0.09), M['gold'], seg=8, rings=5))

    # ---- skull-strewn base
    base_skulls = [
        (-5.3, -4.7, 0.3, 0.78, 0.55, -0.14, 0.24), (-3.2, -5.45, 0.22, 0.68, -0.18, -0.1, -0.18),
        (-0.4, -5.85, 0.25, 0.72, 0.08, -0.08, 0.05), (2.7, -5.55, 0.24, 0.66, 0.3, -0.12, 0.2),
        (5.5, -4.55, 0.3, 0.8, -0.6, -0.12, -0.26), (-6.9, -1.35, 0.24, 0.72, 1.02, -0.08, 0.16),
        (6.95, -1.1, 0.26, 0.76, -0.98, -0.1, -0.14), (-7.1, 1.55, 0.2, 0.64, 1.32, -0.06, 0.1),
        (7.05, 1.85, 0.2, 0.66, -1.25, -0.06, -0.12), (-3.3, 5.15, 0.24, 0.74, 2.78, -0.08, 0.1),
        (0.7, 5.4, 0.22, 0.68, 3.22, -0.06, -0.06), (4.2, 4.9, 0.24, 0.7, -2.72, -0.1, 0.1),
        (-5.7, 4.2, 0.22, 0.62, 2.35, -0.05, 0.16), (5.74, -2.9, 0.2, 0.56, -1.15, -0.08, -0.1),
    ]
    for i, (sx, sy, sz, sc, yaw, pitch, roll) in enumerate(base_skulls):
        skulls += bull_skull('BaseBull%d' % i, (sx, sy, sz), sc, yaw=yaw, pitch=pitch, roll=roll, horn_scale=1.0, horn_mat=('horn' if i % 3 else 'bone_dark'), bone_mat=('bone' if i % 4 else 'bone_dark'), eyes=(i % 3 == 0), teeth=True)

    # ---- gnarled corner trees with hanging embers
    for i, (tx, ty, th) in enumerate([(-4.85, -3.75, 3.25), (4.85, -3.75, 3.4), (-4.85, 3.7, 3.3), (4.85, 3.7, 3.2), (-7.1, 3.2, 2.6), (7.1, 3.0, 2.7)]):
        trees += gnarled_tree('Tree%d' % i, (tx, ty, 0.12), th, 31 + i * 7, with_lantern=True)

    # ---- join groups into named objects
    out_objs = []
    body_ob = join(body, 'Shrine_Body')
    jaw_ob = join(jaw, 'Shrine_Jaw', pivot=(0, -2.14, Z0 + 0.2))
    crest_ob = join(crest, 'Shrine_SkullCrest', pivot=(0, -1.6, 8.2))
    skull_ob = join(skulls, 'Shrine_Skulls')
    core_ob = join(core, 'Shrine_Core')
    tree_ob = join(trees, 'Shrine_Trees')
    for ob in (body_ob, jaw_ob, crest_ob, skull_ob, core_ob, tree_ob):
        if ob: out_objs.append(ob)

    # stats
    total_tris = 0
    for ob in out_objs:
        ob.data.calc_loop_triangles()
        tris = len(ob.data.loop_triangles)
        total_tris += tris
        print('OBJ %-18s verts=%6d tris=%6d mats=%d loc=%s' % (ob.name, len(ob.data.vertices), tris, len(ob.data.materials), tuple(round(v, 2) for v in ob.location)))
    print('TOTAL TRIS', total_tris)

    # export GLB
    bpy.ops.object.select_all(action='DESELECT')
    for ob in out_objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = out_objs[0]
    glb = os.path.join(ASSETS, 'shrine.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=True,
                              export_animations=False, export_skins=False, export_yup=True,
                              export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False)
    print('EXPORTED', glb, os.path.getsize(glb), 'bytes')
    try:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'shrine.blend'))
    except Exception as e:
        print('save blend failed', e)

if __name__ == '__main__':
    build()
