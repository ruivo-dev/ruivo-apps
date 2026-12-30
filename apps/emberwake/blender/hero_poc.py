"""Emberwake hero — Blender proof-of-concept (v0.3).

Builds a smooth, authored "Emberwake Spellblade" from lofted / swept surfaces,
renders review stills and (optionally) rigs + exports a GLB.

Run:  blender -b --python apps/emberwake/blender/hero_poc.py -- --render review
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Euler, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
OUT = os.path.join(ROOT, 'art-review', 'hero-poc')

# --------------------------------------------------------------------------- scene utils
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def srgb(r, g, b):
    def c(x):
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)

def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0,
             sheen=0.0, coat=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = srgb(*color) if max(color) > 1.0 or True else color
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = srgb(*emission)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    if sheen > 0:
        bsdf.inputs['Sheen Weight'].default_value = sheen
        bsdf.inputs['Sheen Roughness'].default_value = 0.4
    if coat > 0:
        bsdf.inputs['Coat Weight'].default_value = coat
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else m.blend_method
    return m

def new_obj(name, verts, faces, mat=None, smooth=True, mats=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mats:
        for m in mats:
            me.materials.append(m)
    elif mat is not None:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob

def add_solidify(ob, thick, offset=0.0, mat_offset=0):
    m = ob.modifiers.new('Solidify', 'SOLIDIFY')
    m.thickness = thick
    m.offset = offset
    if mat_offset:
        m.material_offset = mat_offset
    return m

def add_subsurf(ob, levels=2, render=None):
    m = ob.modifiers.new('Subsurf', 'SUBSURF')
    m.levels = levels
    m.render_levels = levels if render is None else render
    return m

def add_bevel(ob, width=0.008, segments=2, angle=40):
    m = ob.modifiers.new('Bevel', 'BEVEL')
    m.width = width
    m.segments = segments
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    return m

# --------------------------------------------------------------------------- geometry helpers
def ring_xy(z, rx, ry, n=36, e=2.0, yc=0.0, xc=0.0):
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        ca, sa = math.cos(a), math.sin(a)
        x = math.copysign(abs(ca) ** (2.0 / e), ca) * rx
        y = math.copysign(abs(sa) ** (2.0 / e), sa) * ry
        pts.append(Vector((xc + x, yc + y, z)))
    return pts

def loft(name, rings, mat, cap_start=True, cap_end=True, subsurf=2, thick=0.0, offset=0.0,
         mats=None, mat_idx=None, smooth=True, solid_offset=0.0):
    """Loft closed rings (lists of points, equal length)."""
    n = len(rings[0])
    verts = []
    for r in rings:
        verts.extend(r)
    faces = []
    R = len(rings)
    for i in range(R - 1):
        for j in range(n):
            a = i * n + j
            b = i * n + (j + 1) % n
            c = (i + 1) * n + (j + 1) % n
            d = (i + 1) * n + j
            faces.append((a, b, c, d))
    if cap_start:
        c = sum((Vector(p) for p in rings[0]), Vector()) / n
        ci = len(verts); verts.append(tuple(c))
        for j in range(n):
            faces.append((ci, (j + 1) % n, j))
    if cap_end:
        c = sum((Vector(p) for p in rings[-1]), Vector()) / n
        ci = len(verts); verts.append(tuple(c))
        base = (R - 1) * n
        for j in range(n):
            faces.append((ci, base + j, base + (j + 1) % n))
    ob = new_obj(name, verts, faces, mat, smooth, mats)
    if mat_idx is not None:
        for p, mi in zip(ob.data.polygons, mat_idx):
            p.material_index = mi
    if thick:
        add_solidify(ob, thick, offset, solid_offset)
    if subsurf:
        add_subsurf(ob, subsurf)
    return ob

def sweep(name, path, radii, mat, n=20, up=Vector((0, 1, 0)), e=2.0, cap=True, closed=False,
          subsurf=1, thick=0.0, mats=None, mat_fn=None, smooth=True):
    P = [Vector(p) for p in path]
    m = len(P)
    rings = []
    for i, p in enumerate(P):
        if closed:
            t = P[(i + 1) % m] - P[(i - 1) % m]
        elif i == 0:
            t = P[1] - P[0]
        elif i == m - 1:
            t = P[-1] - P[-2]
        else:
            t = P[i + 1] - P[i - 1]
        t.normalize()
        side = t.cross(up)
        if side.length < 1e-5:
            side = t.cross(Vector((1, 0, 0)))
        side.normalize()
        up2 = side.cross(t).normalized()
        r = radii[i] if isinstance(radii[i], (tuple, list)) else (radii[i], radii[i])
        rx, ry = r
        ring = []
        for j in range(n):
            a = 2 * math.pi * j / n
            ca, sa = math.cos(a), math.sin(a)
            uu = math.copysign(abs(ca) ** (2.0 / e), ca)
            vv = math.copysign(abs(sa) ** (2.0 / e), sa)
            ring.append(p + side * (uu * rx) + up2 * (vv * ry))
        rings.append(ring)
    if closed:
        rings.append(rings[0])
    verts = []
    for r in rings:
        verts.extend(r)
    faces = []
    R = len(rings)
    for i in range(R - 1):
        for j in range(n):
            a = i * n + j
            b = i * n + (j + 1) % n
            c = (i + 1) * n + (j + 1) % n
            d = (i + 1) * n + j
            faces.append((a, b, c, d))
    if not closed and cap:
        c0 = sum((Vector(p) for p in rings[0]), Vector()) / n
        ci = len(verts); verts.append(tuple(c0))
        for j in range(n):
            faces.append((ci, (j + 1) % n, j))
        c1 = sum((Vector(p) for p in rings[-1]), Vector()) / n
        ci = len(verts); verts.append(tuple(c1))
        base = (R - 1) * n
        for j in range(n):
            faces.append((ci, base + j, base + (j + 1) % n))
    ob = new_obj(name, verts, faces, mat, smooth, mats)
    if mat_fn is not None:
        for p in ob.data.polygons:
            p.material_index = mat_fn(p.index)
    if thick:
        add_solidify(ob, thick)
    if subsurf:
        add_subsurf(ob, subsurf)
    return ob

def ellipse_band(name, rx, ry, tube, z, mat, yc=0.0, xc=0.0, n=64, seg=10, tilt_x=0.0, tilt_y=0.0,
                 rot_z=0.0, center=None, subsurf=0):
    """Closed ring/tube following an ellipse (for gold trims, belts)."""
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        pts.append((xc + math.cos(a) * rx, yc + math.sin(a) * ry, z))
    ob = sweep(name, pts, [tube] * n, mat, n=seg, up=Vector((0, 0, 1)), closed=True, cap=False, subsurf=subsurf)
    if center is not None:
        # rotate around custom center (used for tilted bands)
        M = Matrix.Translation(Vector(center)) @ Euler((tilt_x, tilt_y, rot_z)).to_matrix().to_4x4() @ Matrix.Translation(-Vector(center))
        for v in ob.data.vertices:
            v.co = M @ v.co
    return ob

def sphere_cap(name, center, radii, theta_max, mat, thick=0.02, segs=48, rows=14, theta_min=0.0,
               rot=(0, 0, 0), subsurf=1, scale=(1, 1, 1)):
    rings = []
    for i in range(rows + 1):
        th = theta_min + (theta_max - theta_min) * i / rows
        if theta_min == 0 and i == 0:
            th = 0.035
        rr, zz = math.sin(th), math.cos(th)
        ring = []
        for j in range(segs):
            a = 2 * math.pi * j / segs
            ring.append(Vector((math.cos(a) * rr * radii[0] * scale[0] + center[0],
                                math.sin(a) * rr * radii[1] * scale[1] + center[1],
                                zz * radii[2] * scale[2] + center[2])))
        rings.append(ring)
    return loft(name, rings, mat, cap_start=(theta_min == 0), cap_end=False, subsurf=0, thick=thick)

def finish_obj(ob, rot=(0, 0, 0), loc=(0, 0, 0)):
    """Bake rot/loc into mesh data (keeps modifiers)."""
    M = Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4()
    for v in ob.data.vertices:
        v.co = M @ v.co
    return ob

def ellipse_pts_3d(rx, ry, n, xc=0.0, yc=0.0, z=0.0):
    return [(xc + math.cos(2 * math.pi * i / n) * rx, yc + math.sin(2 * math.pi * i / n) * ry, z) for i in range(n)]

def tube_along(name, pts, r, mat, seg=10, subsurf=0):
    return sweep(name, pts, [r] * len(pts), mat, n=seg, closed=True, cap=False, subsurf=subsurf)

def octa(name, center, scale, mat, subdiv=0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0) if subdiv >= 0 else None
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    for v in me.vertices:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    for p in me.polygons:
        p.use_smooth = True
    return ob

def uv_sphere(name, center, scale, mat, segs=32, rings=16, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    M = Matrix.Translation(Vector(center)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal(Vector((*scale, 1)))
    for v in me.vertices:
        v.co = M @ v.co
    for p in me.polygons:
        p.use_smooth = True
    return ob

def diamond(name, center, scale, mat, rot=(0, 0, 0)):
    """Faceted gem: an octahedron stretched between z tips."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    # keep it simple: use cone-ish diamond from 6 verts
    bm.free()
    verts = [
        (0, 0, 1), (0, 0, -1),
        (1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0),
    ]
    faces = [(0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 2), (1, 3, 2), (1, 4, 3), (1, 5, 4), (1, 2, 5)]
    ob = new_obj(name, verts, faces, mat, smooth=False)
    M = Matrix.Translation(Vector(center)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal(Vector((*scale, 1)))
    for v in ob.data.vertices:
        v.co = M @ v.co
    return ob

# --------------------------------------------------------------------------- extra helpers
def loft_y(name, sections, mat, n=36, e=2.6, subsurf=2, mats=None, band_mats=None, smooth=True):
    """Loft rings in XZ planes stacked along Y (feet, sabatons)."""
    rings = []
    for (y, cx, cz, rx, rz) in sections:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            x = math.copysign(abs(ca) ** (2.0 / e), ca) * rx
            z = math.copysign(abs(sa) ** (2.0 / e), sa) * rz
            ring.append(Vector((cx + x, y, cz + z)))
        rings.append(ring)
    R = len(rings)
    verts = [v for ring in rings for v in ring]
    faces = []
    for i in range(R - 1):
        for j in range(n):
            a = i * n + j; b = i * n + (j + 1) % n; c = (i + 1) * n + (j + 1) % n; d = (i + 1) * n + j
            faces.append((a, b, c, d))
    c0 = sum((Vector(p) for p in rings[0]), Vector()) / n; ci = len(verts); verts.append(tuple(c0))
    for j in range(n): faces.append((ci, (j + 1) % n, j))
    c1 = sum((Vector(p) for p in rings[-1]), Vector()) / n; ci = len(verts); verts.append(tuple(c1))
    base = (R - 1) * n
    for j in range(n): faces.append((ci, base + j, base + (j + 1) % n))
    ob = new_obj(name, verts, faces, mat, smooth, mats)
    if band_mats is not None:
        idx = 0
        for i in range(R - 1):
            mi = band_mats[i] if i < len(band_mats) else 0
            for j in range(n):
                ob.data.polygons[idx].material_index = mi; idx += 1
        for _ in range(2 * n):
            ob.data.polygons[idx].material_index = 0; idx += 1
    if subsurf:
        add_subsurf(ob, subsurf)
    return ob

def arc_shell(name, zs, rxs, rys, a_center, a_half, mats, e=2.2, yc=0.0, point=0.0, thick=0.016,
              subsurf=1, nu=14, gold_last=True, xc=0.0):
    """Curved armor plate: partial superellipse shell around Z."""
    R = len(zs)
    verts = []
    for i, z in enumerate(zs):
        for j in range(nu + 1):
            t = j / nu * 2 - 1      # -1..1 across plate
            a = a_center + t * a_half
            ca, sa = math.cos(a), math.sin(a)
            x = math.copysign(abs(ca) ** (2.0 / e), ca) * rxs[i]
            y = math.copysign(abs(sa) ** (2.0 / e), sa) * rys[i]
            zz = z - (point * math.cos(t * math.pi / 2) if i == R - 1 else 0.0)
            verts.append(Vector((xc + x, yc + y, zz)))
    faces = []
    for i in range(R - 1):
        for j in range(nu):
            a = i * (nu + 1) + j
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    ob = new_obj(name, verts, faces, mats[0], True, mats if len(mats) > 1 else None)
    if len(mats) > 1 and gold_last:
        idx = 0
        for i in range(R - 1):
            mi = 1 if i == R - 2 else 0
            for j in range(nu):
                ob.data.polygons[idx].material_index = mi; idx += 1
    add_solidify(ob, thick, offset=0.0)
    if subsurf:
        add_subsurf(ob, subsurf)
    return ob

def ring_xz(name, center, R, tube, mat, sx=1.0, sz=1.0, n=56, seg=10):
    cx, cy, cz = center
    pts = [(cx + math.cos(2 * math.pi * i / n) * R * sx, cy, cz + math.sin(2 * math.pi * i / n) * R * sz) for i in range(n)]
    return sweep(name, pts, [tube] * n, mat, n=seg, up=Vector((0, 1, 0)), closed=True, cap=False, subsurf=0)

def ring_around(name, center, tangent, R, tube, mat, n=48, seg=10, squash=1.0):
    c = Vector(center); t = Vector(tangent).normalized()
    side = t.cross(Vector((0, 1, 0)))
    if side.length < 1e-4:
        side = t.cross(Vector((1, 0, 0)))
    side.normalize()
    up2 = side.cross(t).normalized()
    pts = [c + side * (math.cos(2 * math.pi * i / n) * R) + up2 * (math.sin(2 * math.pi * i / n) * R * squash) for i in range(n)]
    return sweep(name, pts, [tube] * n, mat, n=seg, up=t, closed=True, cap=False, subsurf=0)

def grid_cloth(name, nu, nv, fn, mats, border=1, thick=0.01, subsurf=1, solidify_offset=0.0):
    verts = []
    for iv in range(nv + 1):
        v = iv / nv
        for iu in range(nu + 1):
            u = iu / nu * 2 - 1
            verts.append(Vector(fn(u, v)))
    faces = []
    m_idx = []
    for iv in range(nv):
        for iu in range(nu):
            a = iv * (nu + 1) + iu
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
            m_idx.append(1 if (iu < border or iu >= nu - border or iv >= nv - border) else 0)
    ob = new_obj(name, verts, faces, mats[0], True, mats if len(mats) > 1 else None)
    if len(mats) > 1:
        for p, mi in zip(ob.data.polygons, m_idx):
            p.material_index = mi
    add_solidify(ob, thick, offset=solidify_offset)
    if subsurf:
        add_subsurf(ob, subsurf)
    return ob

def dome_shell(name, center, radii, theta_max, rot, mat, thick=0.02, theta_min=0.0, segs=48, rows=14,
               subsurf=1, scale=(1, 1, 1)):
    Rm = Euler(rot).to_matrix()
    c = Vector(center)
    rings = []
    for i in range(rows + 1):
        th = theta_min + (theta_max - theta_min) * i / rows
        if theta_min == 0 and i == 0:
            th = 0.035
        rr, zz = math.sin(th), math.cos(th)
        ring = []
        for j in range(segs):
            a = 2 * math.pi * j / segs
            loc = Vector((math.cos(a) * rr * radii[0] * scale[0], math.sin(a) * rr * radii[1] * scale[1], zz * radii[2] * scale[2]))
            ring.append(c + Rm @ loc)
        rings.append(ring)
    return loft(name, rings, mat, cap_start=(theta_min == 0), cap_end=False, subsurf=0, thick=thick)

def dome_rim(name, center, radii, theta_max, rot, tube, mat, segs=64, seg=10):
    Rm = Euler(rot).to_matrix()
    c = Vector(center)
    rr, zz = math.sin(theta_max), math.cos(theta_max)
    pts = [c + Rm @ Vector((math.cos(2 * math.pi * j / segs) * rr * radii[0], math.sin(2 * math.pi * j / segs) * rr * radii[1], zz * radii[2])) for j in range(segs)]
    return sweep(name, pts, [tube] * segs, mat, n=seg, closed=True, cap=False, subsurf=0)

def sun_emblem(prefix, center, scale, mats, facing='y'):
    """Gold ring + ember core + gold rays placed on an XZ plane facing -Y."""
    cx, cy, cz = center
    s = scale
    parts = []
    parts.append(ring_xz(prefix + '_Ring', center, 0.060 * s, 0.011 * s, mats['gold'], n=48, seg=10))
    parts.append(diamond(prefix + '_Core', (cx, cy - 0.004 * s, cz), (0.027 * s, 0.018 * s, 0.036 * s), mats['ember']))
    parts.append(diamond(prefix + '_Bezel', (cx, cy + 0.004 * s, cz), (0.042 * s, 0.014 * s, 0.052 * s), mats['gold_dk']))
    for k in range(8):
        ang = k * math.pi / 4
        rx_, rz_ = math.cos(ang), math.sin(ang)
        px = cx + rx_ * 0.094 * s
        pz = cz + rz_ * 0.094 * s
        py = cy + 0.020 * s - 0.008 * s * abs(rx_)
        d = diamond(prefix + f'_Ray{k}', (px, py, pz), (0.013 * s, 0.010 * s, 0.030 * s), mats['gold'], rot=(0, -ang + math.pi / 2, 0))
        parts.append(d)
    return parts

def transform_verts(ob, M):
    for v in ob.data.vertices:
        v.co = M @ v.co
    return ob

# --------------------------------------------------------------------------- character build
def build_hero():
    # ---------------------------------------------------------------- materials
    M_crimson = make_mat('Cloth_Crimson', (0.42, 0.022, 0.035), roughness=0.92, sheen=0.22)
    M_crimson_dk = make_mat('Cloth_CrimsonInner', (0.13, 0.008, 0.016), roughness=0.9, sheen=0.15)
    M_crimson_hi = make_mat('Cloth_CrimsonTrim', (0.60, 0.075, 0.075), roughness=0.72, sheen=0.6)
    M_gold = make_mat('Gold', (0.95, 0.64, 0.23), metallic=1.0, roughness=0.24)
    M_gold_dk = make_mat('Gold_Antique', (0.60, 0.38, 0.13), metallic=1.0, roughness=0.36)
    M_armor = make_mat('Armor_Navy', (0.080, 0.102, 0.185), metallic=0.82, roughness=0.36)
    M_armor_hi = make_mat('Armor_NavyEdge', (0.145, 0.175, 0.285), metallic=0.84, roughness=0.30)
    M_leather = make_mat('Leather', (0.070, 0.047, 0.038), roughness=0.62)
    M_suit = make_mat('Suit', (0.040, 0.045, 0.075), roughness=0.78)
    M_trouser = make_mat('Trouser', (0.056, 0.062, 0.098), roughness=0.84)
    M_void = make_mat('Void', (0.006, 0.005, 0.010), roughness=0.95)
    M_ember = make_mat('Ember', (1.0, 0.35, 0.06), roughness=0.35, emission=(1.0, 0.28, 0.035), emission_strength=8.0)
    M_eye = make_mat('EmberEye', (1.0, 0.72, 0.28), roughness=0.2, emission=(1.0, 0.62, 0.18), emission_strength=18.0)
    M_blade = make_mat('Blade_Steel', (0.56, 0.59, 0.68), metallic=0.88, roughness=0.24)
    M_blade_edge = make_mat('Blade_Edge', (0.74, 0.76, 0.84), metallic=1.0, roughness=0.12)
    M_grip = make_mat('Grip_Leather', (0.14, 0.026, 0.032), roughness=0.74)
    M = dict(crimson=M_crimson, crimson_dk=M_crimson_dk, crimson_hi=M_crimson_hi, gold=M_gold, gold_dk=M_gold_dk,
             armor=M_armor, armor_hi=M_armor_hi, leather=M_leather, suit=M_suit, trouser=M_trouser,
             void=M_void, ember=M_ember, eye=M_eye, blade=M_blade, blade_edge=M_blade_edge, grip=M_grip)

    objs = []
    # ================================================================ under-suit body
    torso_rows = [
        (0.92, 0.180, 0.130, 0.000, 2.4), (1.00, 0.166, 0.120, 0.000, 2.4), (1.08, 0.152, 0.112, 0.000, 2.4),
        (1.18, 0.168, 0.120, -0.004, 2.4), (1.28, 0.205, 0.138, -0.006, 2.4), (1.38, 0.245, 0.158, -0.006, 2.4),
        (1.46, 0.262, 0.166, -0.002, 2.4), (1.51, 0.215, 0.146, 0.000, 2.2), (1.55, 0.130, 0.112, 0.000, 2.0),
        (1.59, 0.088, 0.086, 0.000, 2.0), (1.63, 0.080, 0.080, 0.004, 2.0),
    ]
    objs.append(loft('Suit_Torso', [ring_xy(z, rx, ry, 36, e, yc) for z, rx, ry, yc, e in torso_rows], M_suit, subsurf=2))
    pelvis_rows = [
        (0.83, 0.150, 0.110, 0.000, 2.3), (0.88, 0.188, 0.135, 0.000, 2.4), (0.95, 0.196, 0.140, 0.000, 2.4),
        (1.02, 0.182, 0.130, 0.000, 2.4), (1.07, 0.158, 0.116, 0.000, 2.4),
    ]
    objs.append(loft('Suit_Pelvis', [ring_xy(z, rx, ry, 36, e, yc) for z, rx, ry, yc, e in pelvis_rows], M_suit, subsurf=2))

    for s, tag in ((1, 'L'), (-1, 'R')):
        bx = s * 0.105
        path = [(bx, 0.000, 0.99), (bx * 1.01, -0.004, 0.86), (bx * 1.03, -0.012, 0.72), (bx * 1.05, -0.014, 0.60),
                (bx * 1.06, 0.004, 0.46), (bx * 1.06, 0.016, 0.30), (bx * 1.06, 0.018, 0.14)]
        radii = [(0.132, 0.136), (0.126, 0.130), (0.116, 0.122), (0.096, 0.104), (0.099, 0.108), (0.086, 0.094), (0.066, 0.072)]
        objs.append(sweep('Suit_Leg_' + tag, path, radii, M_trouser, n=28, up=Vector((0, 1, 0)), e=2.15, subsurf=1))

    # left arm (character's left = +X): relaxed A-pose
    larm = [(0.225, 0.000, 1.490), (0.285, 0.000, 1.425), (0.335, 0.000, 1.310), (0.378, 0.012, 1.180),
            (0.412, -0.014, 1.050), (0.438, -0.050, 0.925)]
    lrad = [(0.092, 0.096), (0.100, 0.102), (0.088, 0.092), (0.073, 0.078), (0.074, 0.080), (0.056, 0.060)]
    objs.append(sweep('Suit_Arm_L', larm, lrad, M_suit, n=28, up=Vector((0, 1, 0)), e=2.1, subsurf=1))

    # right arm (character's right = -X): bent forward, holding the sword
    rarm = [(-0.225, 0.000, 1.490), (-0.292, -0.006, 1.430), (-0.345, -0.014, 1.340), (-0.385, -0.022, 1.245),
            (-0.396, -0.060, 1.232), (-0.408, -0.115, 1.243), (-0.422, -0.175, 1.260), (-0.434, -0.245, 1.285), (-0.441, -0.305, 1.305)]
    rrad = [(0.094, 0.098), (0.102, 0.104), (0.094, 0.097), (0.080, 0.085), (0.079, 0.084), (0.082, 0.088), (0.080, 0.086), (0.072, 0.078), (0.058, 0.062)]
    objs.append(sweep('Suit_Arm_R', rarm, rrad, M_suit, n=28, up=Vector((0, 1, 0)), e=2.1, subsurf=1))

    # ================================================================ boots + greaves
    for s, tag in ((1, 'L'), (-1, 'R')):
        cx = s * 0.108
        boot_secs = [(0.085, cx, 0.078, 0.068, 0.074), (0.034, cx, 0.092, 0.079, 0.092), (-0.030, cx, 0.084, 0.088, 0.084),
                     (-0.105, cx, 0.066, 0.085, 0.066), (-0.180, cx, 0.049, 0.074, 0.05), (-0.238, cx, 0.036, 0.052, 0.036),
                     (-0.284, cx, 0.023, 0.02, 0.023)]
        objs.append(loft_y('Boot_' + tag, boot_secs, M_armor, n=36, e=2.7, subsurf=2))
        # gold toe cap
        toe_secs = [(-0.196, cx, 0.048, 0.0765, 0.049), (-0.242, cx, 0.035, 0.053, 0.034), (-0.29, cx, 0.022, 0.021, 0.02)]
        objs.append(loft_y('BootToe_' + tag, toe_secs, M_gold, n=32, e=2.5, subsurf=2))
        # greave
        gr_rows = [(0.175, 0.078, 0.084, 0.016, 2.2), (0.24, 0.088, 0.095, 0.012, 2.2), (0.34, 0.104, 0.112, 0.004, 2.2),
                   (0.46, 0.116, 0.126, -0.004, 2.2), (0.56, 0.105, 0.114, -0.012, 2.2), (0.615, 0.097, 0.106, -0.016, 2.2)]
        objs.append(loft('Greave_' + tag, [ring_xy(z, rx, ry, 32, e, yc, xc=cx) for z, rx, ry, yc, e in gr_rows], M_armor, subsurf=2))
        # gold bands
        objs.append(ellipse_band('GreaveTop_' + tag, 0.104, 0.113, 0.013, 0.612, M_gold, yc=-0.016, xc=cx))
        objs.append(ellipse_band('GreaveAnkle_' + tag, 0.084, 0.09, 0.013, 0.196, M_gold, yc=0.014, xc=cx))
        # knee cop (smooth dome) + gold stud
        objs.append(uv_sphere('Knee_' + tag, (cx, -0.07, 0.605), (0.09, 0.08, 0.098), M_armor, segs=28, rings=16))
        objs.append(diamond('KneeStud_' + tag, (cx, -0.148, 0.605), (0.026, 0.02, 0.038), M_gold))
        # front greave ridge
        ridge = [(cx, -0.07, 0.60), (cx, -0.112, 0.50), (cx, -0.12, 0.38), (cx, -0.098, 0.26), (cx, -0.082, 0.185)]
        objs.append(sweep('GreaveRidge_' + tag, ridge, [0.017, 0.02, 0.018, 0.014, 0.012], M_armor_hi, n=10, up=Vector((0, 1, 0)), subsurf=1))

    # ================================================================ cuirass
    cuir_rows = [
        (1.125, 0.170, 0.126, 0.000, 2.5), (1.19, 0.186, 0.134, -0.004, 2.5), (1.28, 0.222, 0.148, -0.007, 2.5),
        (1.37, 0.262, 0.167, -0.009, 2.4), (1.44, 0.280, 0.175, -0.004, 2.4), (1.49, 0.252, 0.163, 0.000, 2.3),
        (1.52, 0.178, 0.134, 0.000, 2.1), (1.548, 0.120, 0.108, 0.000, 2.0),
    ]
    objs.append(loft('Cuirass', [ring_xy(z, rx, ry, 40, e, yc) for z, rx, ry, yc, e in cuir_rows], M_armor, subsurf=2))
    objs.append(ellipse_band('CuirassHem', 0.181, 0.136, 0.014, 1.132, M_gold, yc=0.0))
    objs.append(ellipse_band('CuirassCollar', 0.163, 0.124, 0.013, 1.528, M_gold, yc=0.0))
    # raised central keel down the chest
    keel = [(0.0, -0.150, 1.50), (0.0, -0.176, 1.44), (0.0, -0.177, 1.37), (0.0, -0.158, 1.28), (0.0, -0.138, 1.19), (0.0, -0.132, 1.135)]
    objs.append(sweep('CuirassKeel', keel, [(0.022, 0.012), (0.030, 0.016), (0.028, 0.016), (0.024, 0.014), (0.020, 0.012), (0.016, 0.010)], M_armor_hi, n=12, up=Vector((1, 0, 0)), subsurf=1))
    # hip lames around the waist (two floating bands that follow the torso)
    lame_rows = [(1.09, 0.182, 0.137, 0.002, 2.5), (1.055, 0.196, 0.147, 0.002, 2.5), (1.025, 0.200, 0.150, 0.002, 2.5)]
    objs.append(loft('WaistLame', [ring_xy(z, rx, ry, 40, e, yc) for z, rx, ry, yc, e in lame_rows], M_armor, cap_start=False, cap_end=False, subsurf=1, thick=0.014))
    # chest sun emblem
    objs.extend(sun_emblem('ChestSun', (0.0, -0.190, 1.345), 1.0, M))

    # ================================================================ belt, buckle, sash
    objs.append(ellipse_band('Belt', 0.186, 0.141, 0.020, 1.098, M_leather))
    objs.append(ellipse_band('BeltTrim', 0.189, 0.143, 0.006, 1.098, M_gold))
    objs.append(diamond('Buckle', (0.0, -0.158, 1.098), (0.050, 0.022, 0.058), M_gold))
    objs.append(diamond('BuckleGem', (0.0, -0.174, 1.098), (0.026, 0.018, 0.034), M_ember))

    # ================================================================ tassets (hip plates)
    tz = [1.082, 1.015, 0.945, 0.878]
    trx = [0.188, 0.204, 0.220, 0.230]
    try_ = [0.138, 0.150, 0.162, 0.170]
    for nm, ac, ah, pt in (('TassetFL', -58, 23, 0.055), ('TassetSL', -8, 22, 0.030), ('TassetFR', -122, 23, 0.055), ('TassetSR', -172, 22, 0.030)):
        objs.append(arc_shell(nm, tz, trx, try_, math.radians(ac), math.radians(ah), [M_armor, M_gold], point=pt, thick=0.016, nu=14))

    # thigh plates (cuisses) peeking out under the tassets
    cz = [0.872, 0.80, 0.725, 0.655]
    crx = [0.122, 0.121, 0.114, 0.100]
    cry = [0.124, 0.123, 0.116, 0.102]
    for s, tag in ((1, 'L'), (-1, 'R')):
        objs.append(arc_shell('Cuisse_' + tag, cz, crx, cry, math.radians(-90), math.radians(58), [M_armor, M_gold], yc=-0.004, xc=s * 0.105, point=0.022, thick=0.014, nu=16))

    # ================================================================ tabard (front)
    def tabard_fn(u, v):
        w = 0.112 + 0.064 * (v ** 1.15)
        x = u * w + 0.030 * (v ** 2)
        z = 1.085 - v * 0.585 - 0.075 * v * (1 - u * u)
        y = -0.136 - 0.018 * (1 - 0.5 * v) + 0.055 * u * u + 0.024 * v - 0.016 * math.sin(u * 4.2 + v * 2.0) * v * (0.4 + 0.6 * abs(u)) + 0.010 * math.sin(v * 7.0 + u * 2.0) * v
        return (x, y, z)
    objs.append(grid_cloth('TabardFront', 22, 22, tabard_fn, [M_crimson, M_gold], border=1, thick=0.010, subsurf=1))
    # tabard sigil
    objs.append(ring_xz('TabardRing', (0.016, -0.150, 0.865), 0.045, 0.009, M_gold))
    objs.append(diamond('TabardGem', (0.016, -0.156, 0.865), (0.022, 0.014, 0.030), M_ember))
    for k in range(4):
        ang = k * math.pi / 2 + math.pi / 4
        objs.append(diamond('TabardRay%d' % k, (0.016 + math.cos(ang) * 0.068, -0.148, 0.865 + math.sin(ang) * 0.068), (0.011, 0.008, 0.024), M_gold, rot=(0, -ang + math.pi / 2, 0)))

    # ================================================================ hood, cowl & face
    hood_ctrl = [
        (1.455, 0.330, 0.236, 0.030, 1.30), (1.500, 0.296, 0.218, 0.028, 1.20), (1.560, 0.220, 0.195, 0.022, 1.06),
        (1.620, 0.189, 0.189, 0.016, 0.93), (1.680, 0.177, 0.191, 0.012, 0.86), (1.740, 0.171, 0.197, 0.014, 0.86),
        (1.790, 0.163, 0.201, 0.024, 0.95), (1.830, 0.151, 0.197, 0.036, 1.06), (1.862, 0.137, 0.183, 0.050, 0.18),
        (1.895, 0.113, 0.169, 0.072, 0.0), (1.930, 0.081, 0.142, 0.105, 0.0), (1.958, 0.043, 0.098, 0.142, 0.0),
        (1.982, 0.016, 0.048, 0.170, 0.0),
    ]
    def interp_ctrl(z):
        if z <= hood_ctrl[0][0]: return hood_ctrl[0][1:]
        for i in range(len(hood_ctrl) - 1):
            z0, z1 = hood_ctrl[i][0], hood_ctrl[i + 1][0]
            if z <= z1:
                t = (z - z0) / (z1 - z0)
                return tuple(hood_ctrl[i][k] + (hood_ctrl[i + 1][k] - hood_ctrl[i][k]) * t for k in range(1, 5))
        return hood_ctrl[-1][1:]
    NROWS, NSEG = 34, 76
    z0, z1 = hood_ctrl[0][0], hood_ctrl[-1][0]
    def hood_pt(i, j, infl=1.0):
        z = z0 + (z1 - z0) * i / NROWS
        rx, ry, yc, gap = interp_ctrl(z)
        th = 2 * math.pi * j / NSEG
        drape = max(0.0, 1.0 - (z - z0) / 0.30)
        fold = 1.0 + drape * (0.040 * math.sin(5 * th + 5.0 * z) + 0.018 * math.sin(9 * th - 2.0 * z + 0.6))
        crease = 1.0 - 0.050 * math.exp(-(math.sin(th / 2.0) ** 2) * 55.0) * min(1.0, max(0.0, (z - 1.56) / 0.12)) * (1.0 - 0.55 * drape)
        wave = -0.030 * drape * (0.5 + 0.5 * math.sin(3 * th + 0.5)) - 0.040 * drape * (0.5 + 0.5 * math.sin(2 * th - 1.0))
        rxx, ryy = rx * fold * crease * infl, ry * fold * crease * infl
        return Vector((rxx * math.sin(th), yc + ryy * math.cos(th), z + wave))
    hverts = []; hfaces = []
    for i in range(NROWS + 1):
        for j in range(NSEG):
            hverts.append(hood_pt(i, j))
    # top cap
    ctop = sum((hood_pt(NROWS, j) for j in range(NSEG)), Vector()) / NSEG
    ctop_i = len(hverts); hverts.append(ctop)
    for i in range(NROWS):
        za = z0 + (z1 - z0) * i / NROWS; zb = z0 + (z1 - z0) * (i + 1) / NROWS
        ga = interp_ctrl(za)[3]; gb = interp_ctrl(zb)[3]
        for j in range(NSEG):
            thm = 2 * math.pi * (j + 0.5) / NSEG
            dm = abs(math.atan2(math.sin(thm - math.pi), math.cos(thm - math.pi)))
            if dm < (ga + gb) * 0.5:
                continue
            a = i * NSEG + j; b = i * NSEG + (j + 1) % NSEG; c = (i + 1) * NSEG + (j + 1) % NSEG; d = (i + 1) * NSEG + j
            hfaces.append((a, b, c, d))
    for j in range(NSEG):
        hfaces.append((ctop_i, NROWS * NSEG + j, NROWS * NSEG + (j + 1) % NSEG))
    hood = new_obj('Hood', hverts, hfaces, M_crimson, True, [M_crimson, M_gold, M_crimson_dk])
    add_solidify(hood, 0.017, offset=-0.5, mat_offset=2)
    add_subsurf(hood, 1)
    objs.append(hood)
    # gold piping along the hem and the front opening
    hem = [hood_pt(0, j, 1.004) for j in range(0, NSEG + 1)]
    gap0 = interp_ctrl(z0)[3]
    # hem from one side of opening around the back to the other
    j0 = int(round(gap0 / (2 * math.pi) * NSEG))
    hempts = [hood_pt(0, j, 1.006) for j in range(j0, NSEG - j0 + 1)]
    if len(hempts) > 2:
        objs.append(sweep('HoodHemPipe', hempts, [0.0105] * len(hempts), M_gold, n=10, closed=False, cap=True, subsurf=1))
    for side in (-1, 1):
        pts = []
        for i in range(NROWS):
            z = z0 + (z1 - z0) * i / NROWS
            rx, ry, yc, gap = interp_ctrl(z)
            if gap < 0.06:
                break
            th = math.pi + side * gap
            drape = max(0.0, 1.0 - (z - z0) / 0.30)
            fold = 1.0 + drape * (0.040 * math.sin(5 * th + 5.0 * z) + 0.018 * math.sin(9 * th - 2.0 * z + 0.6))
            wave = -0.030 * drape * (0.5 + 0.5 * math.sin(3 * th + 0.5)) - 0.040 * drape * (0.5 + 0.5 * math.sin(2 * th - 1.0))
            pts.append(Vector((rx * fold * 1.006 * math.sin(th), yc + ry * fold * 1.006 * math.cos(th), z + wave)))
        if len(pts) > 2:
            objs.append(sweep('HoodEdgePipe' + ('L' if side < 0 else 'R'), pts, [0.0085] * len(pts), M_gold, n=8, closed=False, cap=True, subsurf=1))
    # diadem across the brow
    dpts = []
    for k in range(25):
        th = math.pi + (k / 24 * 2 - 1) * 1.12
        z = 1.856
        rx, ry, yc, gap = interp_ctrl(z)
        dpts.append(Vector((rx * 1.035 * math.sin(th), yc + ry * 1.035 * math.cos(th), z)))
    objs.append(sweep('Diadem', dpts, [0.0105] * len(dpts), M_gold, n=10, closed=False, cap=True, subsurf=1))
    objs.append(diamond('DiademBezel', (0.0, -0.166, 1.872), (0.036, 0.018, 0.046), M_gold))
    objs.append(diamond('DiademGem', (0.0, -0.178, 1.872), (0.020, 0.014, 0.027), M_ember))
    # armoured gorget filling the lower hood opening
    gor = [(1.495, 0.152, 0.130, 0.004, 2.2), (1.550, 0.124, 0.113, 0.004, 2.1), (1.610, 0.104, 0.100, 0.006, 2.0), (1.665, 0.110, 0.104, 0.008, 2.0)]
    objs.append(loft('Gorget', [ring_xy(z, rx, ry, 32, e, yc) for z, rx, ry, yc, e in gor], M_armor, subsurf=2))
    objs.append(ellipse_band('GorgetTrim', 0.111, 0.105, 0.008, 1.664, M_gold, yc=0.008))
    objs.append(ellipse_band('GorgetBase', 0.132, 0.117, 0.009, 1.560, M_gold_dk, yc=0.004))
    # shadowed face + ember eyes
    objs.append(uv_sphere('FaceVoid', (0.0, 0.012, 1.738), (0.108, 0.120, 0.135), M_void, segs=32, rings=18))
    for s in (-1, 1):
        objs.append(uv_sphere('Eye_' + ('L' if s > 0 else 'R'), (s * 0.046, -0.104, 1.752), (0.031, 0.011, 0.0115), M_eye, segs=24, rings=10, rot=(0, -s * 0.30, 0)))
    nasal = [(0.0, -0.106, 1.846), (0.0, -0.120, 1.805), (0.0, -0.124, 1.760), (0.0, -0.119, 1.708)]
    objs.append(sweep('Nasal', nasal, [(0.016, 0.010), (0.014, 0.010), (0.010, 0.008), (0.005, 0.005)], M_armor_hi, n=12, up=Vector((0, 1, 0)), subsurf=1))
    objs.append(diamond('NasalBoss', (0.0, -0.132, 1.800), (0.018, 0.012, 0.026), M_gold))

    # ================================================================ cape
    def cape_fn(u, v):
        w = 0.238 + 0.195 * (v ** 1.15)
        x = u * w + 0.145 * (v ** 1.8) + 0.028 * math.sin(v * 5.2) * v
        fold1 = 0.050 * math.sin(u * 3.4 * math.pi + 0.6 + v * 1.1) * (v ** 0.85)
        fold2 = 0.022 * math.sin(u * 6.6 * math.pi - 0.9 * v) * (v ** 1.1)
        y = 0.114 + 0.072 * v + 0.090 * v * (u * u) + 0.045 * v * u + fold1 + fold2
        hem = 0.050 * math.sin(u * 2.4 * math.pi + 0.8) + 0.045 * u
        z = 1.455 - v * 0.985 + (v ** 2.2) * hem - 0.03 * v * (1 - u * u)
        return (x, y, z)
    objs.append(grid_cloth('Cape', 30, 28, cape_fn, [M_crimson, M_gold], border=1, thick=0.012, subsurf=1))
    # ember sigil + gold studs on the cape back (the gameplay camera sees the hero mostly from behind)
    cpx, cpy, cpz = cape_fn(0.5, 0.42)
    objs.append(diamond('CapeSigilBezel', (cpx, cpy + 0.016, cpz), (0.072, 0.014, 0.108), M_gold))
    objs.append(diamond('CapeSigil', (cpx, cpy + 0.028, cpz), (0.044, 0.012, 0.066), M_ember))
    for vv, nm in ((0.22, 'A'), (0.64, 'B')):
        px, py, pz = cape_fn(0.5, vv)
        objs.append(diamond('CapeStud' + nm, (px, py + 0.018, pz), (0.028, 0.012, 0.040), M_gold))

    # ================================================================ pauldrons
    def dome_crest(name, center, radii, theta_min, theta_max, rot, mat, tube=0.014):
        Rm = Euler(rot).to_matrix(); c = Vector(center)
        pts = []; rr = []
        n = 22
        for i in range(n + 1):
            t = i / n
            if t < 0.5:
                th = theta_min + (0.06 - theta_min) * (t * 2); a = math.pi
            else:
                th = 0.06 + (theta_max - 0.06) * ((t - 0.5) * 2); a = 0.0
            loc = Vector((math.cos(a) * math.sin(th) * radii[0] * 1.022, math.sin(a) * math.sin(th) * radii[1] * 1.022, math.cos(th) * radii[2] * 1.022))
            pts.append(c + Rm @ loc)
            rr.append(tube * (0.55 + 0.55 * math.sin(math.pi * t)))
        return sweep(name, pts, [(r, r * 0.72) for r in rr], mat, n=12, up=Vector((0, 1, 0)), subsurf=1)

    # left (+X): flattened layered pauldron with overlapping cap plate and swept gold horn
    PL_C = (0.315, 0.0, 1.496); PL_R = (0.205, 0.170, 0.112); PL_ROT = (0.05, 0.36, 0.0)
    objs.append(dome_shell('PauldronL_Main', PL_C, PL_R, 1.88, PL_ROT, M_armor, thick=0.024, subsurf=1))
    objs.append(dome_rim('PauldronL_Rim', PL_C, PL_R, 1.88, PL_ROT, 0.012, M_gold))
    objs.append(dome_shell('PauldronL_Cap', (0.30, 0.0, 1.535), (0.188, 0.158, 0.108), 1.08, (0.05, 0.36, 0.0), M['armor_hi'], thick=0.018, subsurf=1))
    objs.append(dome_rim('PauldronL_CapRim', (0.30, 0.0, 1.535), (0.188, 0.158, 0.108), 1.08, (0.05, 0.36, 0.0), 0.009, M_gold))
    objs.append(dome_crest('PauldronL_Crest', PL_C, PL_R, 1.25, 1.88, PL_ROT, M_gold, tube=0.016))
    objs.append(dome_shell('PauldronL_Lame', (0.36, 0.0, 1.40), (0.178, 0.160, 0.115), 2.20, (0.05, 0.54, 0.0), M_armor, thick=0.020, theta_min=1.30, subsurf=1))
    objs.append(dome_rim('PauldronL_LameRim', (0.36, 0.0, 1.40), (0.178, 0.160, 0.115), 2.20, (0.05, 0.54, 0.0), 0.010, M_gold))
    objs.append(dome_shell('PauldronL_Lame2', (0.396, 0.0, 1.322), (0.148, 0.142, 0.095), 2.30, (0.05, 0.64, 0.0), M_armor, thick=0.018, theta_min=1.35, subsurf=1))
    objs.append(dome_rim('PauldronL_Lame2Rim', (0.396, 0.0, 1.322), (0.148, 0.142, 0.095), 2.30, (0.05, 0.64, 0.0), 0.009, M_gold_dk))
    objs.append(diamond('PauldronL_Bezel', (0.414, -0.016, 1.60), (0.048, 0.038, 0.056), M_gold_dk, rot=(0, 0.36, 0)))
    objs.append(diamond('PauldronL_Gem', (0.43, -0.040, 1.61), (0.027, 0.022, 0.034), M_ember, rot=(0, 0.36, 0)))
    horn = [(0.372, 0.060, 1.548), (0.462, 0.085, 1.635), (0.534, 0.095, 1.752), (0.542, 0.084, 1.88), (0.496, 0.058, 1.992)]
    objs.append(sweep('PauldronL_Horn', horn, [(0.058, 0.055), (0.050, 0.047), (0.037, 0.035), (0.022, 0.021), (0.004, 0.004)], M_gold, n=18, up=Vector((0, 1, 0)), subsurf=1))
    objs.append(ring_around('PauldronL_HornBand', (0.41, 0.068, 1.585), (0.55, 0.13, 0.55), 0.061, 0.010, M_gold_dk, n=32, seg=8))
    # right (-X): smaller flattened pauldron with cap plate and short fin
    PR_C = (-0.305, 0.0, 1.494); PR_R = (0.19, 0.162, 0.105); PR_ROT = (0.05, -0.34, 0.0)
    objs.append(dome_shell('PauldronR_Main', PR_C, PR_R, 1.86, PR_ROT, M_armor, thick=0.024, subsurf=1))
    objs.append(dome_rim('PauldronR_Rim', PR_C, PR_R, 1.86, PR_ROT, 0.012, M_gold))
    objs.append(dome_shell('PauldronR_Cap', (-0.292, 0.0, 1.53), (0.172, 0.15, 0.10), 1.06, (0.05, -0.34, 0.0), M['armor_hi'], thick=0.018, subsurf=1))
    objs.append(dome_rim('PauldronR_CapRim', (-0.292, 0.0, 1.53), (0.172, 0.15, 0.10), 1.06, (0.05, -0.34, 0.0), 0.009, M_gold))
    objs.append(dome_crest('PauldronR_Crest', PR_C, PR_R, 1.22, 1.86, PR_ROT, M_gold, tube=0.015))
    objs.append(dome_shell('PauldronR_Lame', (-0.352, 0.0, 1.40), (0.164, 0.15, 0.11), 2.20, (0.05, -0.52, 0.0), M_armor, thick=0.020, theta_min=1.30, subsurf=1))
    objs.append(dome_rim('PauldronR_LameRim', (-0.352, 0.0, 1.40), (0.164, 0.15, 0.11), 2.20, (0.05, -0.52, 0.0), 0.010, M_gold))
    objs.append(dome_shell('PauldronR_Lame2', (-0.384, 0.0, 1.326), (0.137, 0.136, 0.092), 2.30, (0.05, -0.62, 0.0), M_armor, thick=0.018, theta_min=1.35, subsurf=1))
    objs.append(dome_rim('PauldronR_Lame2Rim', (-0.384, 0.0, 1.326), (0.137, 0.136, 0.092), 2.30, (0.05, -0.62, 0.0), 0.009, M_gold_dk))
    objs.append(diamond('PauldronR_Bezel', (-0.4, -0.016, 1.59), (0.042, 0.034, 0.05), M_gold_dk, rot=(0, -0.34, 0)))
    objs.append(diamond('PauldronR_Gem', (-0.414, -0.038, 1.60), (0.024, 0.02, 0.03), M_ember, rot=(0, -0.34, 0)))
    fin = [(-0.372, 0.030, 1.556), (-0.452, 0.045, 1.64), (-0.512, 0.050, 1.752), (-0.532, 0.045, 1.86)]
    objs.append(sweep('PauldronR_Fin', fin, [(0.032, 0.042), (0.025, 0.035), (0.015, 0.024), (0.003, 0.004)], M_gold, n=14, up=Vector((0, 1, 0)), subsurf=1))

    # ================================================================ bracers + gauntlets
    # left bracer
    lbracer = [(0.386, 0.009, 1.165), (0.404, -0.006, 1.085), (0.421, -0.028, 1.005), (0.439, -0.050, 0.925)]
    lbrace_r = [(0.090, 0.096), (0.084, 0.090), (0.073, 0.078), (0.064, 0.070)]
    objs.append(sweep('Bracer_L', lbracer, lbrace_r, M_armor, n=28, up=Vector((0, 1, 0)), e=2.1, subsurf=1))
    objs.append(ring_around('Bracer_L_ElbowBand', (0.388, 0.007, 1.158), (0.37, -0.30, -1.0), 0.094, 0.011, M_gold, squash=1.03))
    objs.append(ring_around('Bracer_L_WristBand', (0.436, -0.047, 0.938), (0.37, -0.30, -1.0), 0.068, 0.010, M_gold, squash=1.05))
    objs.append(uv_sphere('Hand_L', (0.450, -0.060, 0.858), (0.062, 0.072, 0.088), M_armor, segs=28, rings=16, rot=(0.25, 0, -0.28)))
    for k in range(3):
        objs.append(sweep('Hand_L_Finger%d' % k, [(0.412 + k * 0.024, -0.108, 0.895), (0.420 + k * 0.024, -0.122, 0.845), (0.418 + k * 0.024, -0.108, 0.800)], [0.012, 0.014, 0.011], M_armor_hi, n=10, up=Vector((0, 1, 0)), subsurf=1))
    objs.append(diamond('Hand_L_Knuckle', (0.488, -0.095, 0.878), (0.030, 0.034, 0.022), M_gold, rot=(0.2, 0.3, -0.4)))
    # right bracer (posed forearm)
    rbracer = [(-0.392, -0.045, 1.232), (-0.408, -0.115, 1.248), (-0.428, -0.200, 1.275), (-0.441, -0.300, 1.305)]
    rbrace_r = [(0.092, 0.098), (0.086, 0.092), (0.076, 0.082), (0.066, 0.072)]
    objs.append(sweep('Bracer_R', rbracer, rbrace_r, M_armor, n=28, up=Vector((0, 1, 0)), e=2.1, subsurf=1))
    rdir = Vector((-0.05, -0.285, 0.08)).normalized()
    objs.append(ring_around('Bracer_R_ElbowBand', (-0.394, -0.052, 1.234), rdir, 0.096, 0.011, M_gold, squash=1.03))
    objs.append(ring_around('Bracer_R_WristBand', (-0.438, -0.278, 1.300), rdir, 0.071, 0.010, M_gold, squash=1.05))
    # right gauntlet fist around the grip
    grip_c = Vector((-0.445, -0.365, 1.335))
    objs.append(uv_sphere('Hand_R', (grip_c.x, grip_c.y, grip_c.z), (0.064, 0.072, 0.082), M_armor, segs=28, rings=16, rot=(0.3, 0.2, 0.2)))
    for k in range(3):
        objs.append(sweep('Hand_R_Finger%d' % k, [(grip_c.x - 0.035, grip_c.y - 0.040 - k * 0.010, grip_c.z + 0.035), (grip_c.x - 0.045, grip_c.y - 0.058 - k * 0.010, grip_c.z + 0.010), (grip_c.x - 0.038, grip_c.y - 0.060 - k * 0.010, grip_c.z - 0.022)], [0.012, 0.014, 0.011], M_armor_hi, n=10, up=Vector((0, 1, 0)), subsurf=1))
    objs.append(diamond('Hand_R_Knuckle', (-0.478, -0.398, 1.372), (0.034, 0.030, 0.026), M_gold, rot=(0.6, -0.3, 0.3)))

    # ================================================================ sword
    def build_sword():
        parts = []
        BLADE_LEN = 1.28
        gzs = [-0.160 + i * 0.275 / 9 for i in range(10)]
        grings = [ring_xy(z, 0.032 + 0.004 * (i % 2), 0.032 + 0.004 * (i % 2), 20, 2.0) for i, z in enumerate(gzs)]
        parts.append(loft('Sword_Grip', grings, M_grip, subsurf=1))
        # pommel
        parts.append(loft('Sword_PommelCollar', [ring_xy(-0.194, 0.036, 0.036, 20, 2.0), ring_xy(-0.174, 0.046, 0.044, 20, 2.0), ring_xy(-0.154, 0.038, 0.038, 20, 2.0)], M_gold, subsurf=1))
        parts.append(diamond('Sword_Pommel', (0, 0, -0.242), (0.054, 0.040, 0.078), M_gold))
        parts.append(diamond('Sword_PommelGemF', (0, -0.030, -0.242), (0.027, 0.018, 0.046), M_ember))
        parts.append(diamond('Sword_PommelGemB', (0, 0.030, -0.242), (0.027, 0.018, 0.046), M_ember))
        # guard core
        grings2 = [ring_xy(0.098, 0.042, 0.038, 24, 2.2), ring_xy(0.122, 0.070, 0.056, 24, 2.2), ring_xy(0.146, 0.066, 0.052, 24, 2.2), ring_xy(0.166, 0.058, 0.046, 24, 2.2), ring_xy(0.180, 0.064, 0.042, 24, 2.2)]
        parts.append(loft('Sword_GuardCore', grings2, M_gold, subsurf=1))
        for s in (-1, 1):
            wp = [(s * 0.055, 0.0, 0.132), (s * 0.125, 0.004, 0.134), (s * 0.200, 0.012, 0.170), (s * 0.255, 0.020, 0.226), (s * 0.278, 0.026, 0.296)]
            wr = [(0.038, 0.030), (0.042, 0.026), (0.032, 0.022), (0.019, 0.014), (0.005, 0.005)]
            parts.append(sweep('Sword_Wing' + ('L' if s > 0 else 'R'), wp, wr, M_gold, n=14, up=Vector((0, 1, 0)), subsurf=1))
        parts.append(diamond('Sword_GuardBezel', (0, -0.050, 0.140), (0.062, 0.022, 0.070), M_gold_dk))
        parts.append(diamond('Sword_GuardGem', (0, -0.070, 0.140), (0.036, 0.022, 0.046), M_ember))
        # blade — a broad, heavy cleaver with a glowing fuller
        N = 22
        brings = []
        fuller_pts_f = []; fuller_pts_b = []
        def blade_x(t): return 0.105 * (t ** 1.8)
        def blade_rx(t): return 0.104 * (0.86 + 0.30 * math.sin(t * math.pi * 0.85)) * (1 - t ** 2.6) + 0.007
        def blade_ry(t): return 0.027 * (1 - 0.68 * t) + 0.0034
        for i in range(N + 1):
            t = i / N
            z = 0.180 + BLADE_LEN * t
            x = blade_x(t); rx = blade_rx(t); ry = blade_ry(t)
            brings.append(ring_xy(z, rx, ry, 20, 1.4, xc=x))
            if 0.04 <= t <= 0.68:
                fuller_pts_f.append((x, -(ry * 0.80 + 0.003), z))
                fuller_pts_b.append((x, (ry * 0.80 + 0.003), z))
        parts.append(loft('Sword_Blade', brings, M_blade, subsurf=1))
        # bright beveled cutting edges (both sides) + ember fuller
        edgeA = [(blade_x(i / N) + blade_rx(i / N), 0.0, 0.180 + BLADE_LEN * (i / N)) for i in range(1, N + 1)]
        edgeB = [(blade_x(i / N) - blade_rx(i / N), 0.0, 0.180 + BLADE_LEN * (i / N)) for i in range(1, N + 1)]
        parts.append(sweep('Sword_EdgeA', edgeA, [0.012] * N, M_blade_edge, n=8, up=Vector((0, 1, 0)), e=2.4, subsurf=1))
        parts.append(sweep('Sword_EdgeB', edgeB, [0.012] * N, M_blade_edge, n=8, up=Vector((0, 1, 0)), e=2.4, subsurf=1))
        parts.append(sweep('Sword_FullerF', fuller_pts_f, [0.0105] * len(fuller_pts_f), M_ember, n=8, up=Vector((0, 1, 0)), subsurf=1))
        parts.append(sweep('Sword_FullerB', fuller_pts_b, [0.0105] * len(fuller_pts_b), M_ember, n=8, up=Vector((0, 0, 1)), subsurf=1))
        parts.append(loft('Sword_BladeCollar', [ring_xy(0.172, 0.108, 0.050, 24, 2.2), ring_xy(0.202, 0.112, 0.048, 24, 2.2), ring_xy(0.228, 0.100, 0.042, 24, 2.2)], M_gold, subsurf=1))
        return parts
    sword_parts = build_sword()
    d = Vector((-0.26, -0.18, 0.95)).normalized()
    y_axis = (Vector((0, -1, 0)) - d * d.dot(Vector((0, -1, 0)))).normalized()
    x_axis = y_axis.cross(d).normalized()
    Msw = Matrix(((x_axis.x, y_axis.x, d.x, grip_c.x),
                  (x_axis.y, y_axis.y, d.y, grip_c.y),
                  (x_axis.z, y_axis.z, d.z, grip_c.z),
                  (0, 0, 0, 1)))
    for o in sword_parts:
        transform_verts(o, Msw)
    objs.extend(sword_parts)

    return objs, M
# --------------------------------------------------------------------------- render setup
def setup_world_and_lights():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    sc.view_settings.exposure = 0.55

    world = bpy.data.worlds.new('World')
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputWorld')
    mix = nt.nodes.new('ShaderNodeMixShader'); lp = nt.nodes.new('ShaderNodeLightPath')
    bg_cam = nt.nodes.new('ShaderNodeBackground'); bg_light = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB'); mr = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    mr.inputs['From Min'].default_value = -0.06; mr.inputs['From Max'].default_value = 0.58
    nt.links.new(mr.outputs[0], ramp.inputs['Fac'])
    els = ramp.color_ramp.elements
    els[0].position = 0.0; els[0].color = srgb(0.135, 0.072, 0.105)
    els[1].position = 1.0; els[1].color = srgb(0.012, 0.012, 0.032)
    mid = ramp.color_ramp.elements.new(0.30); mid.color = srgb(0.048, 0.034, 0.080)
    nt.links.new(ramp.outputs['Color'], bg_cam.inputs['Color'])
    bg_cam.inputs['Strength'].default_value = 1.0
    bg_light.inputs['Color'].default_value = srgb(0.05, 0.056, 0.108)
    bg_light.inputs['Strength'].default_value = 0.9
    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs['Fac'])
    nt.links.new(bg_light.outputs[0], mix.inputs[1])
    nt.links.new(bg_cam.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])

    def area(name, loc, target, energy, color, size, shape='DISK'):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.energy = energy
        ld.color = srgb(*color)[:3]
        ld.shape = shape
        ld.size = size
        ob = bpy.data.objects.new(name, ld)
        ob.location = loc
        ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(ob)
        return ob

    area('Key', (-3.0, -4.0, 3.5), (0.0, 0.0, 1.35), 600, (1.0, 0.93, 0.84), 2.6)
    area('Fill', (3.8, -3.2, 2.2), (0.0, 0.0, 1.25), 230, (0.50, 0.62, 0.96), 3.4)
    area('RimWarm', (1.5, 3.4, 3.2), (0.0, 0.0, 1.4), 900, (1.0, 0.42, 0.16), 1.8)
    area('RimCool', (-3.0, 2.8, 2.8), (0.0, 0.0, 1.4), 520, (0.30, 0.48, 1.0), 2.2)
    area('Bounce', (0.0, -3.4, 0.35), (0.0, 0.0, 1.0), 60, (1.0, 0.55, 0.35), 3.2)

def make_backdrop():
    """Soft radial haze plane for review renders (not exported)."""
    m = bpy.data.materials.new('Backdrop')
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sub = nt.nodes.new('ShaderNodeVectorMath'); sub.operation = 'SUBTRACT'; sub.inputs[1].default_value = (0.50, 0.43, 0.0)
    mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = (1.25, 1.0, 0.0)
    ln = nt.nodes.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'
    mr = nt.nodes.new('ShaderNodeMath'); mr.operation = 'MULTIPLY'; mr.inputs[1].default_value = 1.55
    nt.links.new(tc.outputs['Generated'], sub.inputs[0])
    nt.links.new(sub.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], ln.inputs[0])
    nt.links.new(ln.outputs['Value'], mr.inputs[0])
    nt.links.new(mr.outputs[0], ramp.inputs['Fac'])
    els = ramp.color_ramp.elements
    els[0].position = 0.0; els[0].color = srgb(0.30, 0.135, 0.115)
    els[1].position = 0.62; els[1].color = srgb(0.014, 0.014, 0.036)
    mid = ramp.color_ramp.elements.new(0.26); mid.color = srgb(0.075, 0.050, 0.12)
    nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
    em.inputs['Strength'].default_value = 1.0
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    planes = []
    for y, rotx in ((6.0, math.radians(90)), (-6.8, math.radians(-90))):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, y, 3.0), rotation=(rotx, 0, 0))
        pl = bpy.context.object
        pl.name = 'Backdrop'
        pl.scale = (28, 28, 1)
        pl.data.materials.append(m)
        planes.append(pl)
    return planes

def setup_stage():
    # floor
    bpy.ops.mesh.primitive_plane_add(size=160, location=(0, 0, 0))
    plane = bpy.context.object
    plane.name = 'Floor'
    fm = bpy.data.materials.new('FloorMat')
    fm.use_nodes = True
    b = fm.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(0.028, 0.026, 0.046)
    b.inputs['Roughness'].default_value = 0.86
    b.inputs['Metallic'].default_value = 0.0
    plane.data.materials.append(fm)
    # floating embers (review-only FX)
    import random
    rnd = random.Random(11)
    em = make_mat('FxEmber', (1.0, 0.38, 0.08), emission=(1.0, 0.30, 0.05), emission_strength=6.0, roughness=0.4)
    em2 = make_mat('FxEmberGold', (1.0, 0.58, 0.18), emission=(1.0, 0.48, 0.12), emission_strength=4.5, roughness=0.4)
    n = 0
    while n < 18:
        x = rnd.uniform(-1.6, 1.6); y = rnd.uniform(-0.5, 1.0); z = rnd.uniform(0.20, 2.55)
        if abs(x) < 0.55 and abs(y) < 0.5 and 0.4 < z < 2.2:
            continue
        r = rnd.choice([0.004, 0.005, 0.006, 0.008, 0.010])
        uv_sphere('FxEmber_%02d' % n, (x, y, z), (r, r, r * rnd.uniform(1.0, 1.6)), em if rnd.random() < 0.6 else em2, segs=8, rings=6)
        n += 1

def setup_camera(loc, look, lens=78, res=(900, 1200)):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('Cam'); cam.lens = lens
    ob = bpy.data.objects.new('Cam', cam)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    d = Vector(look) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = ob
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    return ob

def render_to(path):
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('SAVED', path)

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    quick = '--quick' in args
    tag = 'v3'
    for a in args:
        if a.startswith('--tag='):
            tag = a.split('=', 1)[1]
    os.makedirs(OUT, exist_ok=True)
    clear_scene()
    objs, mats = build_hero()
    setup_world_and_lights()
    setup_stage()
    if quick:
        bpy.context.scene.cycles.samples = 24
        bpy.context.scene.render.resolution_percentage = 75
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'hero_poc.blend'))
    setup_camera((2.55, -4.85, 2.05), (-0.06, -0.05, 1.33), lens=72, res=(900, 1200))
    render_to(os.path.join(OUT, f'hero-{tag}-front.png'))
    setup_camera((-3.35, 3.95, 2.05), (0.0, 0.0, 1.30), lens=70, res=(900, 1200))
    render_to(os.path.join(OUT, f'hero-{tag}-back.png'))
