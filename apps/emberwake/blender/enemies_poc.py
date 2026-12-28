"""Shared enemy builders for Emberwake's Blender-authored cast.

Each build_*() returns (objects, meta) where meta has:
  name, bones (list of (name, head, tail, parent, connect)), weight(name, co) -> [(bone, w)],
  target_tris, scale (Three.js root scale), mats_main (material names to tint on hit/freeze).
All geometry is created in world coords facing -Y (Blender), origin at the feet.
"""
import bpy, math
import hero_poc as HP
from mathutils import Vector, Euler, Matrix

RIGID_MAP = [
    ('hips_', 'hips'), ('spine_', 'spine'), ('chest_', 'chest'), ('neck_', 'neck'), ('head_', 'head'),
    ('shoulderL_', 'shoulder.L'), ('shoulderR_', 'shoulder.R'), ('armL_', 'upper_arm.L'), ('armR_', 'upper_arm.R'),
    ('forearmL_', 'forearm.L'), ('forearmR_', 'forearm.R'), ('handL_', 'hand.L'), ('handR_', 'hand.R'),
    ('thighL_', 'thigh.L'), ('thighR_', 'thigh.R'), ('shinL_', 'shin.L'), ('shinR_', 'shin.R'),
    ('footL_', 'foot.L'), ('footR_', 'foot.R'),
    ('capeA_', 'cape_1'), ('capeB_', 'cape_2'), ('halo_', 'halo'), ('focus_', 'focus'), ('stones_', 'stones'), ('orb_', 'orb'),
    ('body_', 'body'), ('tailA_', 'tail_1'), ('tailB_', 'tail_2'), ('tailC_', 'tail_3'), ('jaw_', 'jaw'),
    ('legFL_', 'leg_FL'), ('legFR_', 'leg_FR'), ('legBL_', 'leg_BL'), ('legBR_', 'leg_BR'),
]

def smoothstep(a, b, x):
    if a == b: return 0.0 if x < a else 1.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)

def make_wf(special=None, rigid=RIGID_MAP, default='hips'):
    def wf(name, co):
        if special is not None:
            r = special(name, co)
            if r: return r
        for p, b in rigid:
            if name.startswith(p): return [(b, 1.0)]
        print('WARN unclassified', name)
        return [(default, 1.0)]
    return wf

def palette(spec):
    out = {}
    for name, s in spec.items():
        color, metal, rough = s[0], s[1], s[2]
        em = s[3] if len(s) > 3 else None
        es = s[4] if len(s) > 4 else 0.0
        out[name] = HP.make_mat(name, color, metallic=metal, roughness=rough, emission=em, emission_strength=es)
    return out

# --------------------------------------------------------------------------- geometry sugar
def tube(objs, name, pts, radii, mat, n=20, up=(0, 1, 0), e=2.0, subsurf=1, closed=False, cap=True, thick=0.0):
    ob = HP.sweep(name, pts, radii, mat, n=n, up=Vector(up), e=e, closed=closed, cap=cap, subsurf=subsurf, thick=thick)
    objs.append(ob); return ob

def loftz(objs, name, rows, mat, n=32, e=2.0, subsurf=2, cap_s=True, cap_e=True, thick=0.0, offset=0.0):
    rings = []
    for row in rows:
        z, rx, ry = row[0], row[1], row[2]
        yc = row[3] if len(row) > 3 else 0.0
        xc = row[4] if len(row) > 4 else 0.0
        ee = row[5] if len(row) > 5 else e
        rings.append(HP.ring_xy(z, rx, ry, n, ee, yc, xc))
    ob = HP.loft(name, rings, mat, cap_start=cap_s, cap_end=cap_e, subsurf=subsurf, thick=thick, offset=offset)
    objs.append(ob); return ob

def loxty(objs, name, sections, mat, n=32, e=2.5, subsurf=2, band_mats=None, mats=None):
    """sections: (y, cx, cz, rx, rz)"""
    ob = HP.loft_y(name, sections, mat, n=n, e=e, subsurf=subsurf, band_mats=band_mats, mats=mats)
    objs.append(ob); return ob

def sphere(objs, name, center, scale, mat, rot=(0, 0, 0), segs=24, rings=14):
    ob = HP.uv_sphere(name, center, scale, mat, segs=segs, rings=rings, rot=rot); objs.append(ob); return ob

def gem(objs, name, center, scale, mat, rot=(0, 0, 0)):
    ob = HP.diamond(name, center, scale, mat, rot=rot); objs.append(ob); return ob

def shell(objs, name, center, radii, theta_max, rot, mat, thick=0.02, theta_min=0.0, subsurf=1, segs=40, rows=12):
    ob = HP.dome_shell(name, center, radii, theta_max, rot, mat, thick=thick, theta_min=theta_min, subsurf=subsurf, segs=segs, rows=rows)
    objs.append(ob); return ob

def rim(objs, name, center, radii, theta_max, rot, r, mat):
    ob = HP.dome_rim(name, center, radii, theta_max, rot, r, mat); objs.append(ob); return ob

def band(objs, name, rx, ry, r, z, mat, xc=0.0, yc=0.0, n=64, seg=10):
    ob = HP.ellipse_band(name, rx, ry, r, z, mat, yc=yc, xc=xc, n=n, seg=seg); objs.append(ob); return ob

def grid(objs, name, nu, nv, fn, mat, mat_border=None, border=1, thick=0.01, subsurf=1):
    ms = [mat] + ([mat_border] if mat_border is not None else [])
    ob = HP.grid_cloth(name, nu, nv, fn, ms, border=border if mat_border is not None else 0, thick=thick, subsurf=subsurf)
    objs.append(ob); return ob

def arc(objs, name, zs, rxs, rys, a_center, a_half, mat, a_half_u=None, mat_edge=None, point=0.0, thick=0.018, subsurf=1, nu=14, e=2.2, yc=0.0, xc=0.0, gold_last=False):
    mats = [mat] + ([mat_edge] if mat_edge is not None else [])
    ob = HP.arc_shell(name, zs, rxs, rys, a_center, a_half, mats, e=e, yc=yc, point=point, thick=thick, subsurf=subsurf, nu=nu, gold_last=gold_last, xc=xc)
    objs.append(ob); return ob

def ring_xz(objs, name, center, R, r, mat, sx=1.0, sz=1.0, n=56, seg=10):
    ob = HP.ring_xz(name, center, R, r, mat, sx=sx, sz=sz, n=n, seg=seg); objs.append(ob); return ob

def ring_around(objs, name, center, tangent, R, r, mat, n=40, seg=10, squash=1.0):
    ob = HP.ring_around(name, center, tangent, R, r, mat, n=n, seg=seg, squash=squash); objs.append(ob); return ob

def sun(objs, name, center, scale, M, gold_key='Gold', ember_key='Glow'):
    objs.extend(HP.sun_emblem(name, center, scale, {**{k: v for k, v in M.items()}, 'gold': M[gold_key], 'gold_dk': M.get('GoldDark', M[gold_key]), 'ember': M[ember_key]}))

def mat_xyz(pos, d, up_hint=(0, 0, 1)):
    """Matrix placing local +Z along d, with local +Y toward up_hint."""
    z = Vector(d).normalized()
    uh = Vector(up_hint)
    y = (uh - z * z.dot(uh))
    if y.length < 1e-5:
        y = Vector((0, 1, 0)) - z * z.y
    y.normalize()
    x = y.cross(z).normalized()
    p = Vector(pos)
    return Matrix(((x.x, y.x, z.x, p.x), (x.y, y.y, z.y, p.y), (x.z, y.z, z.z, p.z), (0, 0, 0, 1)))

def transform_new(objs, start, M):
    for ob in objs[start:]:
        HP.transform_verts(ob, M)

def make_hood(objs, name, ctrl, outer, inner=None, thick=0.014, nrows=26, nseg=60, z0=None, z1=None, fold_amp=0.03, wave_amp=0.04):
    def interp(z):
        if z <= ctrl[0][0]: return ctrl[0][1:]
        for i in range(len(ctrl) - 1):
            za, zb = ctrl[i][0], ctrl[i + 1][0]
            if z <= zb:
                t = (z - za) / (zb - za)
                return tuple(ctrl[i][k] + (ctrl[i + 1][k] - ctrl[i][k]) * t for k in range(1, 5))
        return ctrl[-1][1:]
    z0 = ctrl[0][0] if z0 is None else z0
    z1 = ctrl[-1][0] if z1 is None else z1
    span = max(0.2, z1 - z0)
    def pt(i, j, infl=1.0):
        z = z0 + (z1 - z0) * i / nrows
        rx, ry, yc, gap = interp(z)
        th = 2 * math.pi * j / nseg
        drape = max(0.0, 1.0 - (z - z0) / (span * 0.4))
        fold = 1.0 + drape * fold_amp * (math.sin(5 * th + 5.0 * z) + 0.5 * math.sin(9 * th - 2 * z + 0.6))
        crease = 1.0 - 0.05 * math.exp(-(math.sin(th / 2.0) ** 2) * 55.0) * min(1.0, max(0.0, (z - (z0 + span * 0.3)) / 0.12)) * (1 - 0.5 * drape)
        wave = -wave_amp * drape * (0.5 + 0.5 * math.sin(3 * th + 0.5))
        return Vector((rx * fold * crease * infl * math.sin(th), yc + ry * fold * crease * infl * math.cos(th), z + wave))
    verts = []; faces = []
    for i in range(nrows + 1):
        for j in range(nseg):
            verts.append(pt(i, j))
    ctop = sum((pt(nrows, j) for j in range(nseg)), Vector()) / nseg
    ci = len(verts); verts.append(ctop)
    for i in range(nrows):
        za = z0 + (z1 - z0) * i / nrows; zb = z0 + (z1 - z0) * (i + 1) / nrows
        ga = interp(za)[3]; gb = interp(zb)[3]
        for j in range(nseg):
            thm = 2 * math.pi * (j + 0.5) / nseg
            dm = abs(math.atan2(math.sin(thm - math.pi), math.cos(thm - math.pi)))
            if dm < (ga + gb) * 0.5: continue
            a = i * nseg + j; b = i * nseg + (j + 1) % nseg; c = (i + 1) * nseg + (j + 1) % nseg; d = (i + 1) * nseg + j
            faces.append((a, b, c, d))
    for j in range(nseg):
        faces.append((ci, nrows * nseg + j, nrows * nseg + (j + 1) % nseg))
    mats = [outer] + ([inner] if inner is not None else [])
    hood = HP.new_obj(name, verts, faces, outer, True, mats if len(mats) > 1 else None)
    HP.add_solidify(hood, thick, offset=-0.5, mat_offset=1 if inner is not None else 0)
    HP.add_subsurf(hood, 1)
    objs.append(hood)
    return hood

def scatter_stars(objs, name, rows_fn, mat, n=18, seed=1, size=0.035, zmax=None, zmin=None):
    import random
    rnd = random.Random(seed)
    for i in range(n):
        z = rnd.uniform(zmin, zmax)
        th = rnd.uniform(0, 2 * math.pi)
        pos = rows_fn(z, th)
        s = size * rnd.uniform(0.6, 1.5)
        gem(objs, f'{name}_{i}', pos, (s, s * 0.8, s * 1.5), mat, rot=(0, 0, rnd.uniform(-0.6, 0.6)))

# =========================================================================== THRALL
def build_thrall():
    M = palette({
        'Body': ((0.15, 0.17, 0.19), 0.25, 0.72),
        'Cloth': ((0.34, 0.035, 0.045), 0.0, 0.9),
        'ClothDark': ((0.14, 0.022, 0.028), 0.0, 0.92),
        'Bone': ((0.78, 0.71, 0.57), 0.05, 0.55),
        'Iron': ((0.25, 0.24, 0.26), 0.85, 0.48),
        'Rust': ((0.36, 0.17, 0.07), 0.55, 0.62),
        'Leather': ((0.09, 0.055, 0.04), 0.1, 0.68),
        'Glow': ((1.0, 0.36, 0.06), 0.2, 0.4, (1.0, 0.26, 0.04), 8.0),
        'GlowEye': ((1.0, 0.68, 0.28), 0.1, 0.25, (1.0, 0.55, 0.16), 14.0),
        'Void': ((0.006, 0.005, 0.01), 0.0, 0.95),
    })
    objs = []
    # legs
    for s, tag in ((1, 'L'), (-1, 'R')):
        x = s * 0.115
        tube(objs, f'Wleg{tag}_Suit', [(x, -0.01, 0.88), (x * 1.04, -0.045, 0.66), (x * 1.07, -0.05, 0.50), (x * 1.08, -0.015, 0.34), (x * 1.08, 0.005, 0.13)],
             [(0.080, 0.085), (0.070, 0.075), (0.056, 0.060), (0.058, 0.066), (0.040, 0.045)], M['Body'], n=20, e=2.1, subsurf=1)
        # shin wraps + foot
        tube(objs, f'shin{tag}_Wrap', [(x * 1.07, -0.045, 0.44), (x * 1.08, -0.02, 0.34), (x * 1.08, 0.0, 0.25)], [(0.064, 0.070), (0.066, 0.074), (0.058, 0.064)], M['ClothDark'], n=18, subsurf=1)
        loxty(objs, f'foot{tag}_Paw', [(0.075, x, 0.065, 0.045, 0.055), (0.02, x, 0.062, 0.058, 0.060), (-0.06, x, 0.046, 0.060, 0.042), (-0.13, x, 0.028, 0.044, 0.026), (-0.18, x * 1.02, 0.018, 0.020, 0.016)], M['Body'], n=20, e=2.6, subsurf=1)
        for k in (-1, 0, 1):
            tube(objs, f'foot{tag}_Claw{k}', [(x + k * 0.026, -0.13, 0.036), (x + k * 0.034, -0.205, 0.018), (x + k * 0.036, -0.245, 0.006)], [(0.017, 0.014), (0.011, 0.009), (0.002, 0.002)], M['Bone'], n=10, subsurf=1)
    # torso (hunched)
    loftz(objs, 'Wtorso_Hide', [(0.83, 0.15, 0.11, 0.0), (0.94, 0.13, 0.10, 0.0), (1.05, 0.135, 0.10, -0.008), (1.16, 0.165, 0.115, -0.02), (1.27, 0.19, 0.13, -0.03), (1.36, 0.165, 0.12, -0.035), (1.42, 0.09, 0.085, -0.03)], M['Body'], n=28, e=2.2, subsurf=2)
    # bony spine ridges on back
    for i, z in enumerate((1.02, 1.12, 1.22, 1.31, 1.38)):
        y = 0.085 + i * 0.008
        tube(objs, f'Wtorso_Spine{i}', [(0, y, z), (0, y + 0.045, z + 0.02), (0, y + 0.075, z + 0.065)], [(0.032, 0.026), (0.022, 0.018), (0.003, 0.003)], M['Bone'], n=10, subsurf=1)
    # ragged crimson loincloth (front + back)
    def clothf(u, v):
        w = 0.105 + 0.045 * v; z = 0.99 - 0.46 * v - 0.05 * v * (1 - abs(u))
        x = u * w; y = -0.105 - 0.035 * (1 - v) + 0.035 * u * u + 0.014 * math.sin(u * 5 + v * 3) * v
        return (x, y, z)
    grid(objs, 'hips_RagFront', 12, 12, clothf, M['Cloth'], M['ClothDark'], border=1, thick=0.009, subsurf=1)
    def clothb(u, v):
        w = 0.12 + 0.05 * v; z = 0.99 - 0.42 * v - 0.04 * v * math.sin(u * 4 + 1)
        return (u * w, 0.10 + 0.05 * v + 0.03 * u * u + 0.015 * math.sin(u * 5) * v, z)
    grid(objs, 'hips_RagBack', 12, 10, clothb, M['ClothDark'], M['Cloth'], border=1, thick=0.009, subsurf=1)
    # belt + torn collar wrap
    band(objs, 'hips_Belt', 0.142, 0.108, 0.018, 0.985, M['Leather'])
    arc(objs, 'chest_Collar', [1.34, 1.42, 1.47], [0.185, 0.15, 0.12], [0.135, 0.12, 0.10], math.radians(180), math.radians(115), M['Cloth'], mat_edge=M['ClothDark'], thick=0.012, nu=14, xc=0.0)
    # head: skull hidden under a tattered cowl, void face + ember eyes
    sphere(objs, 'head_Skull', (0, -0.05, 1.51), (0.10, 0.11, 0.11), M['Bone'], rot=(0.1, 0, 0))
    loftz(objs, 'head_Jaw', [(1.39, 0.045, 0.05, -0.08), (1.43, 0.072, 0.07, -0.078), (1.46, 0.078, 0.06, -0.076)], M['Bone'], n=18, e=2.2, subsurf=1)
    sphere(objs, 'head_FaceVoid', (0.0, -0.085, 1.545), (0.098, 0.085, 0.10), M['Void'], segs=22, rings=12)
    for s2, tag in ((1, 'L'), (-1, 'R')):
        gem(objs, f'head_Eye{tag}', (s2 * 0.045, -0.16, 1.56), (0.03, 0.012, 0.013), M['GlowEye'], rot=(0, -s2 * 0.32, 0))
        gem(objs, f'head_Tooth{tag}', (s2 * 0.04, -0.145, 1.445), (0.012, 0.01, 0.024), M['Bone'], rot=(0.3, 0, 0))
    ctrl = [(1.33, 0.20, 0.175, 0.0, 1.08), (1.43, 0.18, 0.17, -0.012, 0.92), (1.53, 0.165, 0.165, -0.012, 0.82),
            (1.63, 0.153, 0.16, -0.008, 0.82), (1.71, 0.14, 0.15, 0.004, 0.94), (1.77, 0.118, 0.132, 0.02, 0.22),
            (1.83, 0.082, 0.10, 0.045, 0.0), (1.87, 0.03, 0.05, 0.07, 0.0)]
    make_hood(objs, 'head_Cowl', ctrl, M['ClothDark'], M['Cloth'], thick=0.012, nrows=20, nseg=44, fold_amp=0.04, wave_amp=0.035)
    for s2, tag in ((1, 'L'), (-1, 'R')):
        tube(objs, f'head_Horn{tag}', [(s2 * 0.11, -0.01, 1.68), (s2 * 0.19, 0.0, 1.77), (s2 * 0.215, -0.02, 1.86)], [(0.03, 0.026), (0.02, 0.017), (0.003, 0.003)], M['Bone'], n=10, subsurf=1)
    # arms: left (clawed, reaching forward), right (weapon)
    tube(objs, 'WarmL_Arm', [(0.185, -0.02, 1.30), (0.26, -0.05, 1.18), (0.30, -0.08, 1.04), (0.30, -0.19, 0.97), (0.30, -0.29, 0.94)],
         [(0.060, 0.062), (0.052, 0.055), (0.044, 0.046), (0.048, 0.050), (0.040, 0.042)], M['Body'], n=18, e=2.1, subsurf=1)
    sphere(objs, 'handL_Palm', (0.30, -0.335, 0.925), (0.052, 0.062, 0.046), M['Body'], segs=18, rings=10)
    sphere(objs, 'forearmL_Shield', (0.315, -0.34, 0.97), (0.165, 0.038, 0.215), M['Iron'], segs=24, rings=12, rot=(0.22, 0.3, 0.1))
    ring_xz(objs, 'forearmL_ShieldRim', (0.315, -0.34, 0.97), 0.19, 0.018, M['Rust'], sx=0.88, sz=1.12)
    sphere(objs, 'forearmL_ShieldBoss', (0.295, -0.38, 0.97), (0.062, 0.03, 0.062), M['Bone'], segs=16, rings=8)
    for k in (-1, 0, 1):
        tube(objs, f'handL_Claw{k}', [(0.30 + k * 0.025, -0.37, 0.92), (0.30 + k * 0.035, -0.43, 0.885), (0.30 + k * 0.040, -0.47, 0.845)], [(0.017, 0.015), (0.012, 0.010), (0.002, 0.002)], M['Bone'], n=10, subsurf=1)
    # left iron pauldron + spike
    shell(objs, 'shoulderL_Pauldron', (0.205, -0.01, 1.31), (0.115, 0.115, 0.10), 1.95, (0.1, 0.42, 0.0), M['Iron'], thick=0.016, segs=28, rows=9)
    rim(objs, 'shoulderL_PauldronRim', (0.205, -0.01, 1.31), (0.115, 0.115, 0.10), 1.95, (0.1, 0.42, 0.0), 0.012, M['Rust'])
    tube(objs, 'shoulderL_Spike', [(0.235, 0.0, 1.39), (0.29, 0.01, 1.47), (0.325, 0.015, 1.55)], [(0.032, 0.03), (0.022, 0.02), (0.004, 0.004)], M['Iron'], n=12, subsurf=1)
    tube(objs, 'WarmR_Arm', [(-0.185, -0.02, 1.30), (-0.265, -0.02, 1.16), (-0.315, -0.02, 1.02), (-0.33, -0.10, 0.90), (-0.335, -0.20, 0.82)],
         [(0.060, 0.062), (0.052, 0.055), (0.045, 0.047), (0.046, 0.049), (0.038, 0.042)], M['Body'], n=18, e=2.1, subsurf=1)
    sphere(objs, 'handR_Fist', (-0.335, -0.235, 0.805), (0.046, 0.056, 0.056), M['Body'], segs=18, rings=10)
    # cleaver in right hand (local +Z then xform)
    st = len(objs)
    loftz(objs, 'tmp_Grip', [(-0.12, 0.022, 0.022), (-0.02, 0.026, 0.026), (0.10, 0.024, 0.024)], M['Leather'], n=14, subsurf=1)
    # blade: flat plate in XZ plane, +Z forward, thickness Y
    loftz(objs, 'tmp_Blade', [(0.10, 0.045, 0.018), (0.18, 0.12, 0.018), (0.40, 0.155, 0.016), (0.62, 0.150, 0.014), (0.78, 0.115, 0.012), (0.86, 0.06, 0.008), (0.90, 0.015, 0.004)], M['Iron'], n=20, e=3.2, subsurf=1)
    loftz(objs, 'tmp_Edge', [(0.12, 0.046, 0.008), (0.3, 0.158, 0.007), (0.62, 0.152, 0.006), (0.84, 0.075, 0.004), (0.90, 0.012, 0.003)], M['Glow'], n=16, e=2.6, subsurf=1)
    Ms = mat_xyz((-0.335, -0.25, 0.80), (-0.06, -0.72, 0.68), up_hint=(0, 0.7, -0.7))
    # blade plane should face mostly sideways (X axis is thickness? loft ring rx is X width, ry is Y thickness); use up_hint so local Y stays width/thickness? keep local Y normal toward camera-ish
    Ms = mat_xyz((-0.335, -0.25, 0.80), (-0.05, -0.70, 0.71), up_hint=(0.4, -0.4, -0.8))
    transform_new(objs, st, Ms)
    for ob in objs[st:]: ob.name = 'handR_' + ob.name

    bones = [
        ('root', (0, 0, 0), (0, 0.2, 0), None, False), ('hips', (0, 0, 0.86), (0, 0, 1.0), 'root', False),
        ('spine', (0, 0, 1.0), (0, -0.01, 1.16), 'hips', True), ('chest', (0, -0.01, 1.16), (0, -0.03, 1.38), 'spine', True),
        ('neck', (0, -0.03, 1.38), (0, -0.045, 1.46), 'chest', True), ('head', (0, -0.045, 1.46), (0, -0.05, 1.72), 'neck', True),
        ('shoulder.L', (0.06, -0.02, 1.30), (0.185, -0.02, 1.30), 'chest', False),
        ('upper_arm.L', (0.185, -0.02, 1.30), (0.30, -0.08, 1.04), 'shoulder.L', True),
        ('forearm.L', (0.30, -0.08, 1.04), (0.30, -0.29, 0.94), 'upper_arm.L', True),
        ('hand.L', (0.30, -0.29, 0.94), (0.30, -0.42, 0.90), 'forearm.L', True),
        ('shoulder.R', (-0.06, -0.02, 1.30), (-0.185, -0.02, 1.30), 'chest', False),
        ('upper_arm.R', (-0.185, -0.02, 1.30), (-0.315, -0.02, 1.02), 'shoulder.R', True),
        ('forearm.R', (-0.315, -0.02, 1.02), (-0.335, -0.20, 0.82), 'upper_arm.R', True),
        ('hand.R', (-0.335, -0.20, 0.82), (-0.34, -0.30, 0.77), 'forearm.R', True),
        ('thigh.L', (0.115, 0, 0.88), (0.12, -0.05, 0.50), 'hips', False), ('shin.L', (0.12, -0.05, 0.50), (0.122, 0.0, 0.14), 'thigh.L', True), ('foot.L', (0.122, 0.0, 0.14), (0.12, -0.2, 0.03), 'shin.L', True),
        ('thigh.R', (-0.115, 0, 0.88), (-0.12, -0.05, 0.50), 'hips', False), ('shin.R', (-0.12, -0.05, 0.50), (-0.122, 0.0, 0.14), 'thigh.R', True), ('foot.R', (-0.122, 0.0, 0.14), (-0.12, -0.2, 0.03), 'shin.R', True),
    ]
    def special(name, co):
        if name.startswith('WlegL_'):
            t = smoothstep(0.58, 0.46, co.z); return [('thigh.L', 1 - t), ('shin.L', t)]
        if name.startswith('WlegR_'):
            t = smoothstep(0.58, 0.46, co.z); return [('thigh.R', 1 - t), ('shin.R', t)]
        if name.startswith('Wtorso_'):
            h = smoothstep(1.04, 0.94, co.z); c = smoothstep(1.10, 1.24, co.z); s = max(0.0, 1 - h - c)
            return [('hips', h), ('spine', s), ('chest', c)]
        if name.startswith('WarmL_'):
            t = smoothstep(-0.10, 0.04, (co - Vector((0.30, -0.08, 1.04))).dot(Vector((0, -0.55, -0.35))));
            return [('upper_arm.L', 1 - t), ('forearm.L', t)]
        if name.startswith('WarmR_'):
            t = smoothstep(-0.10, 0.04, (co - Vector((-0.315, -0.02, 1.02))).dot(Vector((-0.12, -0.55, -0.55))));
            return [('upper_arm.R', 1 - t), ('forearm.R', t)]
        return None
    return objs, dict(name='thrall', bones=bones, weight=make_wf(special), target_tris=14000, scale=1.0, mats_main=['Body'])

# =========================================================================== HEXER
def build_hexer():
    M = palette({
        'Cloth': ((0.17, 0.085, 0.34), 0.0, 0.86),
        'ClothInner': ((0.07, 0.03, 0.15), 0.0, 0.9),
        'ClothDark': ((0.05, 0.022, 0.11), 0.0, 0.9),
        'Gold': ((0.72, 0.52, 0.28), 0.9, 0.32),
        'GoldDark': ((0.42, 0.29, 0.16), 0.9, 0.4),
        'Bone': ((0.74, 0.69, 0.6), 0.05, 0.55),
        'Void': ((0.006, 0.005, 0.012), 0.0, 0.95),
        'Glow': ((0.3, 0.88, 1.0), 0.1, 0.3, (0.22, 0.78, 1.0), 10.5),
        'GlowEye': ((0.7, 0.95, 1.0), 0.1, 0.25, (0.55, 0.9, 1.0), 14.0),
        'Leather': ((0.08, 0.05, 0.06), 0.05, 0.7),
    })
    objs = []
    # robe: fold-perturbed loft from floating hem (z .30) to shoulders (z 1.50)
    rows = [(0.30, 0.36, 0.28, 0.0), (0.52, 0.33, 0.26, 0.0), (0.78, 0.29, 0.23, 0.0), (1.02, 0.24, 0.19, 0.0), (1.22, 0.20, 0.16, 0.0), (1.38, 0.19, 0.145, 0.005), (1.48, 0.22, 0.155, 0.01), (1.54, 0.15, 0.12, 0.01)]
    rings = []
    nseg = 40
    for ri, (z, rx, ry, yc) in enumerate(rows):
        ring = []
        for j in range(nseg):
            th = 2 * math.pi * j / nseg
            f = 1.0 + 0.055 * math.sin(6 * th + 2.2 * z) * max(0.15, (1.5 - z) / 1.2)
            ring.append(Vector((rx * f * math.sin(th), yc + ry * f * math.cos(th), z)))
        rings.append(ring)
    robe = HP.loft('Wrobe_Robe', rings, M['Cloth'], cap_start=False, cap_end=True, subsurf=2)
    objs.append(robe)
    # inner dark front panel + tattered hem shards
    for i in range(7):
        th = math.pi + (i - 3) * 0.42
        x = 0.35 * math.sin(th); y = 0.27 * math.cos(th)
        tube(objs, f'hips_Hem{i}', [(x, y, 0.42), (x * 1.03, y * 1.03, 0.15), (x * 1.0, y * 1.0, 0.02)], [(0.075, 0.022), (0.05, 0.016), (0.004, 0.004)], M['ClothDark'] if i % 2 else M['Cloth'], n=12, up=(x, y, 0), subsurf=1)
    # front sash panel with rune gems
    def sash(u, v):
        z = 1.18 - 0.78 * v - 0.06 * v * (1 - abs(u)); w = 0.075 + 0.035 * v
        th = math.pi + u * 0.40
        r = 0.25 + 0.10 * v
        return (r * math.sin(th), -0.02 + (r * 0.82) * math.cos(th), z)
    grid(objs, 'Wrobe_Sash', 8, 12, sash, M['ClothInner'], M['Gold'], border=1, thick=0.008, subsurf=1)
    for i, zz in enumerate((1.02, 0.86, 0.70)):
        gem(objs, f'hips_Rune{i}', (0.0, -0.268 - i * 0.04, zz), (0.035, 0.022, 0.05), M['Glow'])
    # bronze belt + hanging charms
    band(objs, 'hips_Belt', 0.252, 0.20, 0.022, 1.04, M['Gold'], yc=0.0)
    gem(objs, 'hips_Buckle', (0.0, -0.215, 1.04), (0.07, 0.035, 0.085), M['Gold'])
    gem(objs, 'hips_BuckleGem', (0.0, -0.245, 1.04), (0.034, 0.025, 0.044), M['Glow'])
    # high collar spikes fan behind head
    for i in range(7):
        th = math.pi + (i - 3) * 0.33
        bx = 0.20 * math.sin(th); by = 0.11 + 0.16 * math.cos(th)
        h = 0.62 - abs(i - 3) * 0.055
        tube(objs, f'chest_CollarFin{i}', [(bx, by, 1.50), (bx * 1.25, by + 0.05, 1.62), (bx * 1.5, by + 0.11, 1.50 + h)],
             [(0.055, 0.022), (0.036, 0.016), (0.004, 0.004)], M['ClothInner'] if i % 2 else M['Cloth'], n=12, up=(math.sin(th), math.cos(th), 0.3), subsurf=1)
    band(objs, 'chest_CollarBand', 0.205, 0.17, 0.018, 1.50, M['Gold'], yc=0.01)
    # hood (crimson→violet cowl) with opening; top ~2.0
    ctrl = [(1.50, 0.215, 0.17, 0.01, 1.05), (1.58, 0.19, 0.165, 0.01, 0.88), (1.68, 0.175, 0.17, 0.01, 0.82), (1.78, 0.165, 0.175, 0.015, 0.86), (1.85, 0.145, 0.17, 0.025, 0.95), (1.90, 0.125, 0.155, 0.04, 0.2), (1.95, 0.10, 0.14, 0.07, 0.0), (2.00, 0.06, 0.10, 0.11, 0.0), (2.04, 0.02, 0.04, 0.14, 0.0)]
    make_hood(objs, 'head_Hood', ctrl, M['Cloth'], M['ClothInner'], thick=0.014, nrows=24, nseg=52, fold_amp=0.035, wave_amp=0.03)
    # gold trim across brow
    dpts = []
    for k in range(21):
        th = math.pi + (k / 20 * 2 - 1) * 1.1; z = 1.872
        rx, ry, yc = 0.136, 0.164, 0.034
        dpts.append(Vector((rx * 1.04 * math.sin(th), yc + ry * 1.04 * math.cos(th), z)))
    tube(objs, 'head_Diadem', dpts, [0.012] * len(dpts), M['Gold'], n=10, subsurf=1)
    # void face + cyan eyes
    sphere(objs, 'head_Void', (0.0, 0.0, 1.72), (0.115, 0.12, 0.14), M['Void'], segs=28, rings=16)
    for s, tag in ((1, 'L'), (-1, 'R')):
        gem(objs, f'head_Eye{tag}', (s * 0.048, -0.108, 1.735), (0.034, 0.012, 0.014), M['GlowEye'], rot=(0, -s * 0.32, 0))
    # big curved horns from the hood sides
    for s, tag in ((1, 'L'), (-1, 'R')):
        tube(objs, f'head_Horn{tag}', [(s * 0.115, 0.03, 1.86), (s * 0.23, 0.05, 1.95), (s * 0.29, 0.03, 2.11), (s * 0.255, -0.03, 2.26)],
             [(0.052, 0.048), (0.044, 0.04), (0.028, 0.025), (0.004, 0.004)], M['Bone'], n=14, subsurf=1)
        ring_around(objs, f'head_HornBand{tag}', (s * 0.165, 0.04, 1.905), (s * 0.85, 0.2, 0.7), 0.052, 0.012, M['Gold'], n=24, seg=8)
    # sleeves / arms cradling the orb
    for s, tag in ((1, 'L'), (-1, 'R')):
        tube(objs, f'Warm{tag}_Sleeve', [(s * 0.19, 0.0, 1.42), (s * 0.33, -0.05, 1.36), (s * 0.38, -0.20, 1.30), (s * 0.30, -0.34, 1.28), (s * 0.20, -0.42, 1.29)],
             [(0.085, 0.08), (0.10, 0.09), (0.135, 0.115), (0.15, 0.125), (0.115, 0.10)], M['Cloth'] if tag == 'L' else M['Cloth'], n=20, subsurf=1, cap=True)
        sphere(objs, f'hand{tag}_Claw', (s * 0.14, -0.47, 1.31), (0.045, 0.07, 0.04), M['Bone'], segs=16, rings=10, rot=(0, 0, s * 0.5))
        for k in (-1, 0, 1):
            tube(objs, f'hand{tag}_Finger{k}', [(s * 0.14 + k * 0.018, -0.50, 1.32), (s * 0.13 + k * 0.026, -0.55, 1.30), (s * 0.125 + k * 0.03, -0.57, 1.27)], [(0.014, 0.012), (0.010, 0.009), (0.002, 0.002)], M['Bone'], n=8, subsurf=1)
        # gold sleeve cuff
        ring_around(objs, f'Warm{tag}_Cuff', (s * 0.31, -0.33, 1.283), (-0.2, -0.25, -0.03), 0.14, 0.014, M['Gold'], n=32, seg=8, squash=0.85)
    # floating orb (bone 'orb') + cage rings + shards
    sphere(objs, 'orb_Core', (0.0, -0.56, 1.42), (0.13, 0.13, 0.13), M['Glow'], segs=24, rings=14)
    ring_xz(objs, 'orb_RingA', (0.0, -0.56, 1.42), 0.185, 0.015, M['GoldDark'], n=40, seg=8)
    ring_around(objs, 'orb_RingB', (0.0, -0.56, 1.42), (0.3, 1.0, 0.4), 0.195, 0.013, M['Gold'], n=40, seg=8)
    ring_around(objs, 'orb_RingC', (0.0, -0.56, 1.42), (0.8, -0.4, 0.4), 0.205, 0.011, M['GoldDark'], n=40, seg=8)
    for k in range(4):
        a = k * math.pi / 2 + 0.5
        gem(objs, f'orb_Shard{k}', (math.cos(a) * 0.24, -0.56 + math.sin(a) * 0.05, 1.42 + math.sin(a) * 0.24), (0.035, 0.028, 0.06), M['GlowEye'], rot=(a, a * 0.7, 0))

    bones = [
        ('root', (0, 0, 0), (0, 0.2, 0), None, False), ('hips', (0, 0, 0.72), (0, 0, 1.0), 'root', False),
        ('spine', (0, 0, 1.0), (0, 0, 1.20), 'hips', True), ('chest', (0, 0, 1.20), (0, 0, 1.44), 'spine', True),
        ('neck', (0, 0, 1.44), (0, 0, 1.56), 'chest', True), ('head', (0, 0, 1.56), (0, 0, 1.98), 'neck', True),
        ('shoulder.L', (0.06, 0, 1.42), (0.19, 0, 1.42), 'chest', False),
        ('upper_arm.L', (0.19, 0, 1.42), (0.38, -0.20, 1.30), 'shoulder.L', True),
        ('forearm.L', (0.38, -0.20, 1.30), (0.20, -0.42, 1.29), 'upper_arm.L', True),
        ('hand.L', (0.20, -0.42, 1.29), (0.12, -0.53, 1.31), 'forearm.L', True),
        ('shoulder.R', (-0.06, 0, 1.42), (-0.19, 0, 1.42), 'chest', False),
        ('upper_arm.R', (-0.19, 0, 1.42), (-0.38, -0.20, 1.30), 'shoulder.R', True),
        ('forearm.R', (-0.38, -0.20, 1.30), (-0.20, -0.42, 1.29), 'upper_arm.R', True),
        ('hand.R', (-0.20, -0.42, 1.29), (-0.12, -0.53, 1.31), 'forearm.R', True),
        ('orb', (0.0, -0.56, 1.42), (0.0, -0.56, 1.60), 'chest', False),
    ]
    def special(name, co):
        if name.startswith('Wrobe_'):
            t = smoothstep(0.92, 1.16, co.z); c = smoothstep(1.2, 1.38, co.z); s = max(0.0, t - c)
            return [('hips', 1 - t), ('spine', s), ('chest', c)]
        if name.startswith('WarmL_'):
            return [('upper_arm.L', 0.6), ('forearm.L', 0.4)] if co.y < -0.2 else [('upper_arm.L', 1.0)]
        if name.startswith('WarmR_'):
            return [('upper_arm.R', 0.6), ('forearm.R', 0.4)] if co.y < -0.2 else [('upper_arm.R', 1.0)]
        if name.startswith('handL_'): return [('hand.L', 1.0)]
        if name.startswith('handR_'): return [('hand.R', 1.0)]
        return None
    return objs, dict(name='hexer', bones=bones, weight=make_wf(special), target_tris=16000, scale=1.0, mats_main=['Cloth'])

# =========================================================================== BRUTE
def build_brute():
    M = palette({
        'Body': ((0.21, 0.175, 0.17), 0.15, 0.78),
        'Cloth': ((0.30, 0.045, 0.04), 0.0, 0.9),
        'ClothDark': ((0.14, 0.025, 0.028), 0.0, 0.92),
        'Iron': ((0.17, 0.17, 0.19), 0.85, 0.5),
        'IronEdge': ((0.30, 0.30, 0.34), 0.88, 0.42),
        'Rust': ((0.36, 0.17, 0.075), 0.55, 0.64),
        'Leather': ((0.085, 0.05, 0.035), 0.08, 0.7),
        'Bone': ((0.78, 0.72, 0.58), 0.05, 0.55),
        'Wood': ((0.15, 0.09, 0.055), 0.1, 0.72),
        'Glow': ((1.0, 0.34, 0.06), 0.2, 0.4, (1.0, 0.27, 0.04), 8.5),
        'GlowEye': ((1.0, 0.66, 0.26), 0.1, 0.25, (1.0, 0.5, 0.14), 14.0),
        'Void': ((0.006, 0.005, 0.01), 0.0, 0.95),
    })
    objs = []
    # legs
    for s, tag in ((1, 'L'), (-1, 'R')):
        x = s * 0.23
        tube(objs, f'Wleg{tag}_Leg', [(x, 0.0, 0.98), (x * 1.06, -0.04, 0.76), (x * 1.08, -0.06, 0.56), (x * 1.1, -0.02, 0.36), (x * 1.1, 0.015, 0.14)],
             [(0.185, 0.19), (0.175, 0.18), (0.135, 0.14), (0.135, 0.145), (0.10, 0.11)], M['Body'], n=24, e=2.1, subsurf=1)
        # rusty greave shell
        loftz(objs, f'shin{tag}_Greave', [(0.16, 0.115, 0.125, 0.01, x * 1.1), (0.28, 0.14, 0.15, 0.0, x * 1.1), (0.42, 0.15, 0.16, -0.01, x * 1.09), (0.56, 0.15, 0.155, -0.03, x * 1.08)], M['Iron'], n=24, e=2.3, subsurf=1, cap_s=False, cap_e=False, thick=0.02)
        band(objs, f'shin{tag}_GreaveBand', 0.152, 0.16, 0.02, 0.27, M['Rust'], xc=x * 1.1, yc=0.0)
        shell(objs, f'shin{tag}_Knee', (x * 1.08, -0.075, 0.57), (0.105, 0.085, 0.10), 1.8, (1.5, 0, 0), M['Iron'], thick=0.022, segs=24, rows=8)
        gem(objs, f'shin{tag}_KneeSpike', (x * 1.08, -0.175, 0.60), (0.04, 0.05, 0.085), M['IronEdge'], rot=(-0.5, 0, 0))
        # heavy foot
        loxty(objs, f'foot{tag}_Foot', [(0.10, x, 0.085, 0.085, 0.085), (0.03, x, 0.088, 0.12, 0.088), (-0.06, x, 0.072, 0.125, 0.072), (-0.16, x, 0.052, 0.11, 0.052), (-0.24, x, 0.035, 0.07, 0.036), (-0.29, x, 0.026, 0.025, 0.024)], M['Iron'], n=24, e=2.6, subsurf=1)
        band(objs, f'foot{tag}_ToeBand', 0.112, 0.075, 0.018, 0.045, M['Rust'], xc=x, yc=-0.13)
    # torso
    loftz(objs, 'Wtorso_Body', [(0.84, 0.30, 0.23, 0.0), (0.96, 0.34, 0.26, 0.0), (1.10, 0.39, 0.29, -0.015), (1.28, 0.44, 0.32, -0.03), (1.48, 0.50, 0.34, -0.045), (1.68, 0.54, 0.35, -0.05), (1.84, 0.50, 0.33, -0.035), (1.96, 0.34, 0.26, -0.02), (2.02, 0.20, 0.18, -0.015)], M['Body'], n=36, e=2.3, subsurf=2)
    # belly/chest iron plate (front arc)
    arc(objs, 'chest_BellyPlate', [1.02, 1.25, 1.5, 1.74], [0.34, 0.385, 0.46, 0.50], [0.255, 0.295, 0.335, 0.345], math.radians(-90), math.radians(98), M['Iron'], mat_edge=M['Rust'], point=0.07, thick=0.03, nu=18, xc=0.0)
    band(objs, 'chest_BellyRim', 0.47, 0.34, 0.025, 1.52, M['Rust'], yc=-0.04)
    # glowing core / cracks on chest
    gem(objs, 'chest_Core', (0.0, -0.385, 1.46), (0.085, 0.05, 0.12), M['Glow'])
    rim(objs, 'chest_CoreRing', (0.0, -0.375, 1.46), (0.13, 0.13, 0.13), 1.2, (math.pi / 2, 0, 0), 0.022, M['IronEdge'])
    for k in range(3):
        x = (k - 1) * 0.16
        tube(objs, f'chest_Crack{k}', [(x * 0.8, -0.36, 1.2), (x, -0.375, 1.3), (x * 0.82, -0.37, 1.42)], [0.016, 0.02, 0.014], M['Glow'], n=8, subsurf=1)
    # ragged belt + loincloth
    band(objs, 'hips_Belt', 0.355, 0.275, 0.035, 0.99, M['Leather'], yc=0.0)
    gem(objs, 'hips_Buckle', (0.0, -0.30, 0.99), (0.095, 0.04, 0.11), M['IronEdge'])
    def clothf(u, v):
        w = 0.20 + 0.10 * v; z = 0.99 - 0.55 * v - 0.07 * v * (1 - abs(u))
        return (u * w, -0.265 - 0.06 * (1 - v) + 0.06 * u * u + 0.02 * math.sin(u * 4 + v * 3) * v, z)
    grid(objs, 'hips_LoinFront', 14, 12, clothf, M['Cloth'], M['ClothDark'], border=1, thick=0.012, subsurf=1)
    def clothb(u, v):
        w = 0.22 + 0.08 * v; z = 0.99 - 0.42 * v - 0.05 * v * abs(u)
        return (u * w, 0.26 + 0.06 * v + 0.05 * u * u + 0.02 * math.sin(u * 4) * v, z)
    grid(objs, 'hips_LoinBack', 12, 10, clothb, M['ClothDark'], M['Cloth'], border=1, thick=0.012, subsurf=1)
    # shoulder girdle / iron collar
    band(objs, 'chest_Collar', 0.37, 0.29, 0.05, 1.93, M['Iron'], yc=-0.02)
    # shoulders: stacked flat iron slabs + rust trim + bone spikes (no ball domes)
    for s2, tag in ((1, 'L'), (-1, 'R')):
        sphere(objs, f'shoulder{tag}_SlabA', (s2 * 0.5, -0.03, 1.9), (0.35, 0.31, 0.085), M['Iron'], segs=26, rings=12, rot=(0.06, s2 * 0.14, s2 * 0.1))
        sphere(objs, f'shoulder{tag}_SlabTrimA', (s2 * 0.5, -0.03, 1.865), (0.375, 0.33, 0.07), M['Rust'], segs=26, rings=10, rot=(0.06, s2 * 0.14, s2 * 0.1))
        sphere(objs, f'shoulder{tag}_SlabB', (s2 * 0.6, -0.03, 1.74), (0.32, 0.285, 0.078), M['Iron'], segs=24, rings=10, rot=(0.04, s2 * 0.24, s2 * 0.13))
        sphere(objs, f'shoulder{tag}_SlabTrimB', (s2 * 0.6, -0.03, 1.705), (0.34, 0.30, 0.062), M['Rust'], segs=24, rings=10, rot=(0.04, s2 * 0.24, s2 * 0.13))
        sphere(objs, f'shoulder{tag}_SlabC', (s2 * 0.68, 0.0, 1.58), (0.275, 0.255, 0.07), M['Iron'], segs=22, rings=10, rot=(0.03, s2 * 0.32, s2 * 0.15))
        sphere(objs, f'shoulder{tag}_SlabTrimC', (s2 * 0.68, 0.0, 1.55), (0.29, 0.27, 0.055), M['Rust'], segs=22, rings=8, rot=(0.03, s2 * 0.32, s2 * 0.15))
        for k, (dx, dz, sp) in enumerate(((0.03, 0.12, 0.3), (-0.08, 0.13, 0.36), (0.16, 0.07, 0.26))):
            bx = s2 * (0.48 + dx); bz = 1.965 - abs(dx) * 0.2
            tube(objs, f'shoulder{tag}_Spike{k}', [(bx, -0.03, bz), (bx + s2 * sp * 0.45, -0.02, bz + sp * 0.5), (bx + s2 * sp * 0.7, 0.0, bz + sp)], [(0.06, 0.052), (0.04, 0.034), (0.004, 0.004)], M['Bone'] if k == 1 else M['IronEdge'], n=12, subsurf=1)
    # head (low between shoulders): iron helm + tusks + ember eyes
    loftz(objs, 'head_Helm', [(1.86, 0.19, 0.19, -0.10), (1.94, 0.225, 0.215, -0.10), (2.06, 0.215, 0.205, -0.10), (2.16, 0.17, 0.16, -0.095), (2.22, 0.10, 0.09, -0.09)], M['Iron'], n=28, e=2.3, subsurf=2)
    band(objs, 'head_HelmBand', 0.223, 0.213, 0.026, 1.96, M['Rust'], yc=-0.10)
    gem(objs, 'head_BrowSpike', (0.0, -0.13, 2.239), (0.05, 0.05, 0.085), M['IronEdge'], rot=(-0.3, 0, 0))
    sphere(objs, 'head_Jaw', (0.0, -0.19, 1.92), (0.15, 0.12, 0.10), M['Body'], segs=20, rings=12)
    sphere(objs, 'head_Muzzle', (0.0, -0.265, 1.965), (0.10, 0.07, 0.06), M['Body'], segs=18, rings=10)
    for s, tag in ((1, 'L'), (-1, 'R')):
        gem(objs, f'head_Eye{tag}', (s * 0.085, -0.292, 2.055), (0.038, 0.02, 0.022), M['GlowEye'], rot=(0, -s * 0.25, 0))
        tube(objs, f'head_Tusk{tag}', [(s * 0.10, -0.30, 1.93), (s * 0.135, -0.33, 1.99), (s * 0.13, -0.32, 2.075)], [(0.036, 0.034), (0.026, 0.024), (0.004, 0.004)], M['Bone'], n=12, subsurf=1)
        sphere(objs, f'head_Socket{tag}', (s * 0.088, -0.278, 2.055), (0.046, 0.02, 0.03), M['Void'], segs=16, rings=8)
    # arms: massive
    tube(objs, 'WarmL_Arm', [(0.52, -0.03, 1.84), (0.62, -0.06, 1.68), (0.69, -0.09, 1.48), (0.68, -0.18, 1.32), (0.64, -0.29, 1.18)],
         [(0.185, 0.19), (0.175, 0.18), (0.145, 0.15), (0.15, 0.155), (0.12, 0.13)], M['Body'], n=24, e=2.1, subsurf=1)
    # iron bracer + giant fist left
    tube(objs, 'forearmL_Bracer', [(0.68, -0.14, 1.38), (0.67, -0.22, 1.27), (0.645, -0.285, 1.185)], [(0.158, 0.16), (0.16, 0.165), (0.135, 0.145)], M['Iron'], n=22, e=2.3, subsurf=1)
    ring_around(objs, 'forearmL_BracerBand', (0.67, -0.24, 1.25), (-0.12, -0.85, -0.5), 0.162, 0.022, M['Rust'], n=32, seg=8)
    sphere(objs, 'handL_Fist', (0.635, -0.36, 1.125), (0.135, 0.15, 0.155), M['Body'], segs=24, rings=14)
    for k in range(3):
        sphere(objs, f'handL_Knuckle{k}', (0.545 + k * 0.07, -0.40, 1.17 - k * 0.01), (0.045, 0.06, 0.05), M['IronEdge'], segs=14, rings=8)
    tube(objs, 'WarmR_Arm', [(-0.52, -0.03, 1.84), (-0.62, -0.05, 1.68), (-0.68, -0.06, 1.47), (-0.66, -0.15, 1.30), (-0.60, -0.26, 1.15)],
         [(0.185, 0.19), (0.175, 0.18), (0.145, 0.15), (0.15, 0.155), (0.12, 0.13)], M['Body'], n=24, e=2.1, subsurf=1)
    tube(objs, 'forearmR_Bracer', [(-0.67, -0.11, 1.37), (-0.645, -0.19, 1.25), (-0.605, -0.26, 1.15)], [(0.158, 0.16), (0.16, 0.165), (0.135, 0.145)], M['Iron'], n=22, e=2.3, subsurf=1)
    ring_around(objs, 'forearmR_BracerBand', (-0.645, -0.21, 1.24), (0.12, -0.8, -0.55), 0.162, 0.022, M['Rust'], n=32, seg=8)
    sphere(objs, 'handR_Fist', (-0.585, -0.33, 1.10), (0.13, 0.145, 0.15), M['Body'], segs=24, rings=14)
    # maul in right hand
    st = len(objs)
    loftz(objs, 'tmp_Handle', [(-0.5, 0.045, 0.045), (-0.2, 0.05, 0.05), (0.2, 0.05, 0.05), (0.7, 0.058, 0.058), (1.02, 0.062, 0.062)], M['Wood'], n=16, subsurf=1)
    loftz(objs, 'tmp_Head', [(0.94, 0.17, 0.15), (1.0, 0.30, 0.23), (1.15, 0.33, 0.25), (1.32, 0.32, 0.24), (1.42, 0.24, 0.19), (1.48, 0.12, 0.10)], M['Iron'], n=24, e=3.0, subsurf=1)
    band(objs, 'tmp_HeadBandA', 0.335, 0.255, 0.03, 1.09, M['Rust'], n=32, seg=8)
    band(objs, 'tmp_HeadBandB', 0.33, 0.25, 0.028, 1.27, M['Rust'], n=32, seg=8)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        dx, dy = math.cos(a), math.sin(a)
        tube(objs, f'tmp_HeadSpike{k}', [(dx * 0.26, dy * 0.2, 1.18), (dx * 0.44, dy * 0.335, 1.18), (dx * 0.55, dy * 0.42, 1.18)], [(0.07, 0.06), (0.05, 0.04), (0.005, 0.005)], M['IronEdge'], n=12, subsurf=1)
    gem(objs, 'tmp_HeadGemA', (0.0, -0.26, 1.18), (0.08, 0.05, 0.11), M['Glow'])
    gem(objs, 'tmp_HeadGemB', (0.0, 0.26, 1.18), (0.08, 0.05, 0.11), M['Glow'])
    tube(objs, 'tmp_HandleGrip', [(-0.34, 0, 0), (-0.1, 0, 0), (0.16, 0, 0)], [(0.056, 0.056)] * 3, M['Leather'], n=14, subsurf=1)
    Mm = mat_xyz((-0.585, -0.34, 1.10), (-0.20, 0.24, 0.95), up_hint=(0, -1, 0))
    transform_new(objs, st, Mm)
    for ob in objs[st:]:
        ob.name = 'handR_' + ob.name

    bones = [
        ('root', (0, 0, 0), (0, 0.3, 0), None, False), ('hips', (0, 0, 0.95), (0, 0, 1.14), 'root', False),
        ('spine', (0, 0, 1.14), (0, -0.02, 1.40), 'hips', True), ('chest', (0, -0.02, 1.40), (0, -0.04, 1.86), 'spine', True),
        ('neck', (0, -0.04, 1.86), (0, -0.08, 2.0), 'chest', True), ('head', (0, -0.08, 2.0), (0, -0.10, 2.24), 'neck', True),
        ('shoulder.L', (0.14, -0.02, 1.84), (0.52, -0.03, 1.84), 'chest', False),
        ('upper_arm.L', (0.52, -0.03, 1.84), (0.69, -0.09, 1.48), 'shoulder.L', True),
        ('forearm.L', (0.69, -0.09, 1.48), (0.64, -0.29, 1.18), 'upper_arm.L', True),
        ('hand.L', (0.64, -0.29, 1.18), (0.63, -0.44, 1.08), 'forearm.L', True),
        ('shoulder.R', (-0.14, -0.02, 1.84), (-0.52, -0.03, 1.84), 'chest', False),
        ('upper_arm.R', (-0.52, -0.03, 1.84), (-0.68, -0.06, 1.47), 'shoulder.R', True),
        ('forearm.R', (-0.68, -0.06, 1.47), (-0.60, -0.26, 1.15), 'upper_arm.R', True),
        ('hand.R', (-0.60, -0.26, 1.15), (-0.58, -0.40, 1.05), 'forearm.R', True),
        ('thigh.L', (0.23, 0, 0.96), (0.25, -0.06, 0.56), 'hips', False), ('shin.L', (0.25, -0.06, 0.56), (0.25, 0.0, 0.16), 'thigh.L', True), ('foot.L', (0.25, 0.0, 0.16), (0.25, -0.25, 0.05), 'shin.L', True),
        ('thigh.R', (-0.23, 0, 0.96), (-0.25, -0.06, 0.56), 'hips', False), ('shin.R', (-0.25, -0.06, 0.56), (-0.25, 0.0, 0.16), 'thigh.R', True), ('foot.R', (-0.25, 0.0, 0.16), (-0.25, -0.25, 0.05), 'shin.R', True),
    ]
    def special(name, co):
        if name.startswith('WlegL_'):
            t = smoothstep(0.62, 0.5, co.z); return [('thigh.L', 1 - t), ('shin.L', t)]
        if name.startswith('WlegR_'):
            t = smoothstep(0.62, 0.5, co.z); return [('thigh.R', 1 - t), ('shin.R', t)]
        if name.startswith('Wtorso_'):
            h = smoothstep(1.06, 0.94, co.z); c = smoothstep(1.16, 1.34, co.z); s = max(0.0, 1 - h - c)
            return [('hips', h), ('spine', s), ('chest', c)]
        if name.startswith('WarmL_'):
            t = smoothstep(-0.1, 0.05, (co - Vector((0.69, -0.09, 1.48))).dot(Vector((-0.2, -0.7, -1.0))));
            return [('upper_arm.L', 1 - t), ('forearm.L', t)]
        if name.startswith('WarmR_'):
            t = smoothstep(-0.1, 0.05, (co - Vector((-0.68, -0.06, 1.47))).dot(Vector((0.2, -0.7, -1.0))));
            return [('upper_arm.R', 1 - t), ('forearm.R', t)]
        return None
    return objs, dict(name='brute', bones=bones, weight=make_wf(special), target_tris=22000, scale=1.0, mats_main=['Body'])

# =========================================================================== VOWGUARD
def build_vowguard():
    M = palette({
        'Steel': ((0.30, 0.36, 0.46), 0.85, 0.38),
        'ArmorDark': ((0.075, 0.095, 0.15), 0.8, 0.45),
        'SteelEdge': ((0.5, 0.57, 0.68), 0.88, 0.3),
        'Cloth': ((0.055, 0.12, 0.20), 0.0, 0.86),
        'ClothDark': ((0.03, 0.06, 0.11), 0.0, 0.9),
        'Gold': ((0.86, 0.62, 0.26), 0.95, 0.28),
        'GoldDark': ((0.5, 0.34, 0.14), 0.9, 0.38),
        'ShieldField': ((0.075, 0.30, 0.36), 0.35, 0.42),
        'Leather': ((0.075, 0.05, 0.035), 0.08, 0.7),
        'Void': ((0.006, 0.006, 0.01), 0.0, 0.95),
        'Glow': ((0.3, 0.9, 0.95), 0.15, 0.3, (0.18, 0.82, 0.9), 9.5),
        'GlowEye': ((0.72, 0.98, 1.0), 0.1, 0.25, (0.55, 0.95, 1.0), 14.0),
    })
    objs = []
    # legs
    for s, tag in ((1, 'L'), (-1, 'R')):
        x = s * 0.155
        tube(objs, f'Wleg{tag}_Leg', [(x, 0.0, 1.0), (x * 1.05, -0.02, 0.78), (x * 1.08, -0.025, 0.56), (x * 1.1, 0.0, 0.36), (x * 1.1, 0.015, 0.15)],
             [(0.125, 0.13), (0.118, 0.125), (0.092, 0.098), (0.09, 0.10), (0.07, 0.078)], M['ArmorDark'], n=22, e=2.1, subsurf=1)
        loftz(objs, f'shin{tag}_Greave', [(0.16, 0.082, 0.088, 0.012, x * 1.1), (0.28, 0.098, 0.105, 0.004, x * 1.1), (0.42, 0.108, 0.116, -0.006, x * 1.09), (0.56, 0.098, 0.105, -0.018, x * 1.08)], M['Steel'], n=24, e=2.2, subsurf=1, cap_s=False, cap_e=False, thick=0.016)
        band(objs, f'shin{tag}_TopBand', 0.102, 0.11, 0.014, 0.555, M['Gold'], xc=x * 1.08, yc=-0.018)
        band(objs, f'shin{tag}_AnkleBand', 0.086, 0.094, 0.013, 0.20, M['Gold'], xc=x * 1.1, yc=0.008)
        shell(objs, f'shin{tag}_Knee', (x * 1.08, -0.065, 0.57), (0.088, 0.075, 0.092), 1.85, (1.35, 0, 0), M['Steel'], thick=0.018, segs=24, rows=8)
        gem(objs, f'shin{tag}_KneeStud', (x * 1.08, -0.145, 0.58), (0.028, 0.026, 0.04), M['Gold'])
        loxty(objs, f'foot{tag}_Boot', [(0.07, x * 1.1, 0.082, 0.058, 0.068), (0.025, x * 1.1, 0.088, 0.072, 0.086), (-0.035, x * 1.1, 0.078, 0.076, 0.074), (-0.105, x * 1.1, 0.062, 0.07, 0.058), (-0.17, x * 1.1, 0.045, 0.056, 0.042), (-0.22, x * 1.1, 0.03, 0.03, 0.028), (-0.255, x * 1.1, 0.02, 0.012, 0.016)], M['Steel'], n=24, e=2.7, subsurf=1)
        loxty(objs, f'foot{tag}_ToeCap', [(-0.16, x * 1.1, 0.045, 0.058, 0.0435), (-0.21, x * 1.1, 0.031, 0.034, 0.03), (-0.26, x * 1.1, 0.02, 0.012, 0.017)], M['Gold'], n=20, e=2.5, subsurf=1)
    # torso
    loftz(objs, 'Wtorso_Suit', [(0.9, 0.21, 0.155, 0.0), (1.02, 0.20, 0.15, 0.0), (1.14, 0.215, 0.16, 0.0), (1.30, 0.27, 0.185, -0.005), (1.44, 0.315, 0.20, -0.005), (1.54, 0.29, 0.185, 0.0), (1.6, 0.16, 0.13, 0.0)], M['ArmorDark'], n=32, e=2.3, subsurf=2)
    loftz(objs, 'chest_Cuirass', [(1.12, 0.205, 0.16, 0.0), (1.2, 0.235, 0.175, -0.004), (1.32, 0.295, 0.20, -0.008), (1.44, 0.335, 0.215, -0.006), (1.52, 0.31, 0.20, 0.0), (1.565, 0.20, 0.15, 0.0), (1.595, 0.13, 0.115, 0.0)], M['Steel'], n=32, e=2.4, subsurf=2)
    band(objs, 'chest_Collar', 0.185, 0.14, 0.018, 1.585, M['Gold'])
    band(objs, 'hips_Belt', 0.215, 0.165, 0.032, 1.075, M['Leather'])
    band(objs, 'hips_BeltTrim', 0.22, 0.17, 0.008, 1.075, M['Gold'])
    gem(objs, 'hips_Buckle', (0.0, -0.185, 1.075), (0.062, 0.028, 0.072), M['Gold'])
    gem(objs, 'hips_BuckleGem', (0.0, -0.205, 1.075), (0.03, 0.02, 0.04), M['Glow'])
    # teal chevron/sun emblem on cuirass? teal gem in gold
    ring_xz(objs, 'chest_CrestRing', (0.0, -0.222, 1.385), 0.062, 0.013, M['Gold'], n=36, seg=8)
    gem(objs, 'chest_CrestGem', (0.0, -0.212, 1.385), (0.045, 0.025, 0.055), M['GoldDark'])
    gem(objs, 'chest_CrestEye', (0.0, -0.228, 1.385), (0.024, 0.018, 0.036), M['Glow'])
    # waist plates (front/side/back) — dark steel with gold edge
    tz = [1.075, 1.0, 0.925, 0.86]; trx = [0.22, 0.238, 0.255, 0.262]; try_ = [0.168, 0.182, 0.194, 0.20]
    for nm, ac, ah, pt in (('hips_TassetFL', -68, 22, 0.04), ('hips_TassetFR', -112, 22, 0.04), ('hips_TassetSL', -22, 26, 0.02), ('hips_TassetSR', -158, 26, 0.02), ('hips_TassetBL', 22, 26, 0.02), ('hips_TassetBR', 158, 26, 0.02)):
        arc(objs, nm, tz, trx, try_, math.radians(ac), math.radians(ah), M['ArmorDark'], mat_edge=M['Gold'], point=pt, thick=0.016, nu=12, gold_last=True)
    # front tabard strip (blue) with gold trim
    def tab(u, v):
        w = 0.095 + 0.03 * v; z = 1.07 - v * 0.6 - 0.04 * v * (1 - u * u)
        return (u * w, -0.175 - 0.03 * v + 0.045 * u * u + 0.012 * math.sin(u * 4 + v * 3) * v, z)
    grid(objs, 'hips_Tabard', 12, 14, tab, M['Cloth'], M['Gold'], border=1, thick=0.009, subsurf=1)
    # pauldrons + arms
    for s, tag in ((1, 'L'), (-1, 'R')):
        c = (s * 0.335, 0.0, 1.50); R = (0.16, 0.155, 0.12); rot = (0.05, s * 0.34, 0)
        shell(objs, f'shoulder{tag}_Pauldron', c, R, 1.9, rot, M['Steel'], thick=0.022, segs=28, rows=9)
        rim(objs, f'shoulder{tag}_PauldronRim', c, R, 1.9, rot, 0.015, M['Gold'])
        shell(objs, f'shoulder{tag}_Lame', (s * 0.37, 0.0, 1.40), (0.135, 0.135, 0.10), 2.15, (0.05, s * 0.46, 0), M['Steel'], thick=0.018, theta_min=1.3, segs=24, rows=8)
        rim(objs, f'shoulder{tag}_LameRim', (s * 0.37, 0.0, 1.40), (0.135, 0.135, 0.10), 2.15, (0.05, s * 0.46, 0), 0.012, M['Gold'])
        gem(objs, f'shoulder{tag}_Crest', (s * 0.36, -0.02, 1.575), (0.035, 0.03, 0.05), M['Gold'])
        # short crest fin
        tube(objs, f'shoulder{tag}_Fin', [(s * 0.36, 0.02, 1.58), (s * 0.44, 0.035, 1.66), (s * 0.50, 0.04, 1.76)], [(0.028, 0.032), (0.018, 0.022), (0.003, 0.004)], M['Gold'], n=12, subsurf=1)
    # left arm (shield arm) bent forward
    tube(objs, 'WarmL_Arm', [(0.31, 0.0, 1.46), (0.385, -0.01, 1.36), (0.44, -0.05, 1.24), (0.44, -0.16, 1.2), (0.415, -0.28, 1.22)],
         [(0.085, 0.09), (0.085, 0.088), (0.068, 0.072), (0.068, 0.074), (0.055, 0.06)], M['ArmorDark'], n=20, e=2.1, subsurf=1)
    tube(objs, 'forearmL_Bracer', [(0.44, -0.09, 1.225), (0.44, -0.18, 1.205), (0.415, -0.285, 1.22)], [(0.076, 0.08), (0.076, 0.082), (0.064, 0.07)], M['Steel'], n=20, e=2.2, subsurf=1)
    ring_around(objs, 'forearmL_Band', (0.43, -0.22, 1.212), (-0.08, -0.95, 0.06), 0.077, 0.012, M['Gold'], n=32, seg=8)
    sphere(objs, 'handL_Fist', (0.405, -0.325, 1.225), (0.05, 0.06, 0.062), M['Steel'], segs=18, rings=10)
    # right arm holding mace
    tube(objs, 'WarmR_Arm', [(-0.31, 0.0, 1.46), (-0.385, 0.0, 1.35), (-0.435, 0.01, 1.22), (-0.445, -0.06, 1.10), (-0.445, -0.15, 0.985)],
         [(0.085, 0.09), (0.085, 0.088), (0.068, 0.072), (0.068, 0.074), (0.055, 0.06)], M['ArmorDark'], n=20, e=2.1, subsurf=1)
    tube(objs, 'forearmR_Bracer', [(-0.44, -0.02, 1.16), (-0.445, -0.08, 1.075), (-0.445, -0.16, 0.98)], [(0.076, 0.08), (0.076, 0.082), (0.064, 0.07)], M['Steel'], n=20, e=2.2, subsurf=1)
    ring_around(objs, 'forearmR_Band', (-0.443, -0.10, 1.04), (0.0, -0.5, -0.86), 0.077, 0.012, M['Gold'], n=32, seg=8)
    sphere(objs, 'handR_Fist', (-0.445, -0.175, 0.955), (0.052, 0.06, 0.064), M['Steel'], segs=18, rings=10)
    # mace
    st = len(objs)
    loftz(objs, 'tmp_Shaft', [(-0.26, 0.024, 0.024), (-0.05, 0.028, 0.028), (0.32, 0.032, 0.032), (0.46, 0.038, 0.038)], M['Leather'], n=14, subsurf=1)
    loftz(objs, 'tmp_Head', [(0.42, 0.06, 0.06), (0.48, 0.12, 0.12), (0.58, 0.135, 0.135), (0.68, 0.12, 0.12), (0.74, 0.055, 0.055), (0.77, 0.02, 0.02)], M['Steel'], n=20, e=2.0, subsurf=1)
    for k in range(5):
        a = k * 2 * math.pi / 5
        dx, dy = math.cos(a), math.sin(a)
        tube(objs, f'tmp_Flange{k}', [(dx * 0.10, dy * 0.10, 0.52), (dx * 0.19, dy * 0.19, 0.58), (dx * 0.23, dy * 0.23, 0.695), (dx * 0.17, dy * 0.17, 0.74)], [(0.045, 0.032), (0.04, 0.028), (0.03, 0.02), (0.004, 0.004)], M['Gold'], n=12, subsurf=1)
    gem(objs, 'tmp_Gem', (0.0, 0.0, 0.76), (0.05, 0.05, 0.075), M['Glow'])
    band(objs, 'tmp_ShaftBand', 0.04, 0.04, 0.014, 0.42, M['Gold'], n=24, seg=8)
    Mm = mat_xyz((-0.445, -0.18, 0.95), (-0.08, -0.16, 0.98), up_hint=(0, -1, 0))
    transform_new(objs, st, Mm)
    for ob in objs[st:]: ob.name = 'handR_' + ob.name
    # head: helm + crest + face
    loftz(objs, 'head_Helm', [(1.60, 0.115, 0.12, 0.0), (1.68, 0.145, 0.15, 0.0), (1.80, 0.15, 0.155, 0.005), (1.90, 0.135, 0.14, 0.01), (1.96, 0.08, 0.09, 0.012)], M['Steel'], n=28, e=2.3, subsurf=2)
    band(objs, 'head_HelmBand', 0.152, 0.157, 0.016, 1.70, M['Gold'], yc=0.0)
    # visor: dark face plate + glowing eyes + gold nasal
    sphere(objs, 'head_Visor', (0.0, -0.095, 1.76), (0.105, 0.075, 0.07), M['Void'], segs=20, rings=10)
    for s, tag in ((1, 'L'), (-1, 'R')):
        gem(objs, f'head_Eye{tag}', (s * 0.045, -0.152, 1.77), (0.028, 0.014, 0.012), M['GlowEye'], rot=(0, -s * 0.25, 0))
    tube(objs, 'head_Nasal', [(0.0, -0.16, 1.86), (0.0, -0.175, 1.80), (0.0, -0.165, 1.735)], [0.016, 0.014, 0.008], M['Gold'], n=10, subsurf=1)
    # teal crest/plume ridge
    tube(objs, 'head_Crest', [(0.0, -0.11, 1.93), (0.0, 0.0, 2.01), (0.0, 0.12, 1.95), (0.0, 0.2, 1.84), (0.0, 0.235, 1.70)], [(0.022, 0.045), (0.03, 0.07), (0.03, 0.062), (0.022, 0.045), (0.006, 0.012)], M['Cloth'], n=14, up=(1, 0, 0), e=2.3, subsurf=1)
    gem(objs, 'head_CrestGem', (0.0, -0.14, 1.93), (0.028, 0.026, 0.04), M['Gold'])
    # shield on left forearm: curved kite shield facing -Y
    st = len(objs)
    su, sv = 14, 22
    def shield_fn(u, v):
        z = 1.92 - 1.58 * v
        w = 0.40 * (1.0 - 0.74 * max(0.0, (v - 0.52) / 0.48) ** 1.45) * (0.86 + 0.14 * min(1.0, v / 0.18))
        x = u * w
        y = -0.10 - 0.09 * (1 - u * u) * (1 - 0.35 * v) - 0.05 * math.sin(v * math.pi)
        return (x, y, z)
    sh = grid(objs, 'tmp_ShieldFace', su, sv, shield_fn, M['ShieldField'], M['Gold'], border=1, thick=0.03, subsurf=1)
    # gold top bar + central spine + top crest
    tube(objs, 'tmp_ShieldTop', [(-0.33, -0.115, 1.92), (0.0, -0.16, 1.94), (0.33, -0.115, 1.92)], [(0.032, 0.038), (0.046, 0.044), (0.032, 0.038)], M['Gold'], n=12, up=(0, 0, 1), subsurf=1)
    # central teal eye emblem
    sphere(objs, 'tmp_EyeLid', (0.0, -0.195, 1.5), (0.20, 0.034, 0.125), M['ClothDark'], segs=26, rings=12)
    gem(objs, 'tmp_EyeIris', (0.0, -0.222, 1.5), (0.108, 0.032, 0.105), M['ShieldField'])
    sphere(objs, 'tmp_EyeGlow', (0.0, -0.244, 1.5), (0.064, 0.024, 0.064), M['Glow'], segs=20, rings=10)
    sphere(objs, 'tmp_EyePupil', (0.0, -0.263, 1.5), (0.022, 0.012, 0.046), M['Void'], segs=14, rings=8)
    for s in (-1, 1):
        tube(objs, f'tmp_Wing{s}', [(s * 0.12, -0.19, 1.57), (s * 0.31, -0.165, 1.645), (s * 0.43, -0.12, 1.61), (s * 0.48, -0.085, 1.53)], [(0.034, 0.022), (0.042, 0.026), (0.03, 0.02), (0.005, 0.005)], M['Gold'], n=12, subsurf=1)
        tube(objs, f'tmp_Wing2_{s}', [(s * 0.13, -0.19, 1.46), (s * 0.3, -0.16, 1.40), (s * 0.43, -0.115, 1.40)], [(0.027, 0.017), (0.032, 0.02), (0.005, 0.005)], M['Gold'], n=10, subsurf=1)
    for i in range(3):
        z = 1.26 - i * 0.095
        tube(objs, f'tmp_Chevron{i}', [(-0.09, -0.21, z), (0.0, -0.228, z + 0.058), (0.09, -0.21, z)], [(0.02, 0.015), (0.026, 0.02), (0.02, 0.015)], M['Gold'], n=10, subsurf=1)
    # shield top crown point
    tube(objs, 'tmp_Crest', [(0.0, -0.125, 1.92), (0.0, -0.10, 2.06), (0.0, -0.06, 2.19)], [(0.058, 0.046), (0.04, 0.032), (0.005, 0.005)], M['Gold'], n=12, subsurf=1)
    Ms = Matrix.Translation(Vector((0.37, -0.44, 0.0)))
    transform_new(objs, st, Ms)
    for ob in objs[st:]:
        ob.name = 'forearmL_' + ob.name.replace('tmp_', 'Shield_')

    bones = [
        ('root', (0, 0, 0), (0, 0.25, 0), None, False), ('hips', (0, 0, 1.0), (0, 0, 1.14), 'root', False),
        ('spine', (0, 0, 1.14), (0, 0, 1.30), 'hips', True), ('chest', (0, 0, 1.30), (0, 0, 1.56), 'spine', True),
        ('neck', (0, 0, 1.56), (0, 0, 1.64), 'chest', True), ('head', (0, 0, 1.64), (0, 0, 2.0), 'neck', True),
        ('shoulder.L', (0.07, 0, 1.48), (0.31, 0, 1.47), 'chest', False),
        ('upper_arm.L', (0.31, 0, 1.46), (0.44, -0.05, 1.24), 'shoulder.L', True),
        ('forearm.L', (0.44, -0.05, 1.24), (0.415, -0.285, 1.22), 'upper_arm.L', True),
        ('hand.L', (0.415, -0.285, 1.22), (0.40, -0.39, 1.23), 'forearm.L', True),
        ('shoulder.R', (-0.07, 0, 1.48), (-0.31, 0, 1.47), 'chest', False),
        ('upper_arm.R', (-0.31, 0, 1.46), (-0.435, 0.01, 1.22), 'shoulder.R', True),
        ('forearm.R', (-0.435, 0.01, 1.22), (-0.445, -0.16, 0.98), 'upper_arm.R', True),
        ('hand.R', (-0.445, -0.16, 0.98), (-0.445, -0.25, 0.93), 'forearm.R', True),
        ('thigh.L', (0.155, 0, 1.0), (0.167, -0.025, 0.56), 'hips', False), ('shin.L', (0.167, -0.025, 0.56), (0.17, 0.015, 0.16), 'thigh.L', True), ('foot.L', (0.17, 0.015, 0.16), (0.17, -0.22, 0.035), 'shin.L', True),
        ('thigh.R', (-0.155, 0, 1.0), (-0.167, -0.025, 0.56), 'hips', False), ('shin.R', (-0.167, -0.025, 0.56), (-0.17, 0.015, 0.16), 'thigh.R', True), ('foot.R', (-0.17, 0.015, 0.16), (-0.17, -0.22, 0.035), 'shin.R', True),
    ]
    def special(name, co):
        if name.startswith('WlegL_'):
            t = smoothstep(0.62, 0.5, co.z); return [('thigh.L', 1 - t), ('shin.L', t)]
        if name.startswith('WlegR_'):
            t = smoothstep(0.62, 0.5, co.z); return [('thigh.R', 1 - t), ('shin.R', t)]
        if name.startswith('Wtorso_'):
            h = smoothstep(1.12, 1.0, co.z); c = smoothstep(1.16, 1.32, co.z); s = max(0.0, 1 - h - c)
            return [('hips', h), ('spine', s), ('chest', c)]
        if name.startswith('WarmL_'):
            t = smoothstep(-0.06, 0.04, co.y + 0.05);
            return [('upper_arm.L', 1 - t), ('forearm.L', t)] if co.y < -0.02 else [('upper_arm.L', 1.0)]
        if name.startswith('WarmR_'):
            t = smoothstep(1.18, 1.08, co.z)
            return [('upper_arm.R', 1 - t), ('forearm.R', t)]
        return None
    return objs, dict(name='vowguard', bones=bones, weight=make_wf(special), target_tris=20000, scale=1.0, mats_main=['Steel', 'ArmorDark'])

# =========================================================================== CINDERHOUND
def build_hound():
    M = palette({
        'Hide': ((0.085, 0.065, 0.062), 0.45, 0.58),
        'HideEdge': ((0.14, 0.11, 0.11), 0.55, 0.5),
        'Glow': ((1.0, 0.38, 0.06), 0.2, 0.4, (1.0, 0.3, 0.04), 10.0),
        'GlowEye': ((1.0, 0.72, 0.3), 0.1, 0.25, (1.0, 0.58, 0.16), 17.0),
        'Bone': ((0.80, 0.73, 0.6), 0.05, 0.5),
        'Tooth': ((0.88, 0.84, 0.74), 0.05, 0.35),
        'Iron': ((0.16, 0.15, 0.16), 0.85, 0.5),
        'Leather': ((0.08, 0.05, 0.04), 0.08, 0.7),
        'Void': ((0.006, 0.005, 0.01), 0.0, 0.95),
    })
    objs = []
    # body: molten dark hide, loft along Y
    loxty(objs, 'body_Hide', [(-0.68, 0.0, 0.86, 0.17, 0.19), (-0.48, 0.0, 0.90, 0.25, 0.26), (-0.2, 0.0, 0.88, 0.245, 0.26), (0.1, 0.0, 0.86, 0.215, 0.235), (0.38, 0.0, 0.86, 0.22, 0.245), (0.58, 0.0, 0.9, 0.185, 0.21), (0.70, 0.0, 0.93, 0.10, 0.12)], M['Hide'], n=32, e=2.25, subsurf=2)
    # shoulder hump
    sphere(objs, 'body_Hump', (0.0, -0.42, 1.06), (0.21, 0.28, 0.16), M['Hide'], segs=24, rings=14)
    # molten cracks along flanks/back (emissive sweeps)
    crack_lines = [
        [(0.22, -0.5, 0.92), (0.255, -0.35, 0.98), (0.235, -0.2, 0.92), (0.22, -0.05, 0.86), (0.21, 0.12, 0.9)],
        [(-0.22, -0.46, 0.96), (-0.255, -0.3, 0.9), (-0.24, -0.12, 0.86), (-0.225, 0.06, 0.92), (-0.2, 0.24, 0.9)],
        [(0.0, -0.5, 1.16), (0.06, -0.38, 1.2), (-0.03, -0.24, 1.15), (0.03, -0.08, 1.12), (-0.02, 0.12, 1.09), (0.05, 0.3, 1.11)],
        [(0.16, 0.18, 0.8), (0.19, 0.3, 0.76), (0.15, 0.42, 0.78), (0.17, 0.55, 0.84)],
        [(-0.16, 0.16, 0.8), (-0.19, 0.3, 0.77), (-0.15, 0.44, 0.8), (-0.16, 0.56, 0.86)],
        [(0.23, -0.36, 1.0), (0.26, -0.24, 1.04), (0.24, -0.1, 1.0)],
        [(-0.23, -0.34, 1.0), (-0.26, -0.2, 1.03), (-0.24, -0.06, 0.99)],
    ]
    for i, pts in enumerate(crack_lines):
        tube(objs, f'body_Crack{i}', pts, [0.018] * len(pts), M['Glow'], n=8, subsurf=1)
        # small branches
        p0 = Vector(pts[1]); p1 = Vector(pts[2])
        mid = (p0 + p1) * 0.5
        tube(objs, f'body_CrackBr{i}', [mid, mid + Vector((0.04 if mid.x >= 0 else -0.04, 0.05, -0.05)), mid + Vector((0.05 if mid.x >= 0 else -0.05, 0.11, -0.07))], [0.012, 0.010, 0.006], M['Glow'], n=6, subsurf=1)
    # furnace belly glow patches
    sphere(objs, 'body_BellyGlow', (0.0, 0.02, 0.72), (0.16, 0.24, 0.05), M['Glow'], segs=20, rings=10)
    # spine ridges
    for i, (y, h) in enumerate(((-0.34, 0.24), (-0.16, 0.30), (0.04, 0.32), (0.24, 0.30), (0.44, 0.26), (0.6, 0.2))):
        zc = 1.08 + 0.06 * math.sin(i * 0.7)
        tube(objs, f'body_Spine{i}', [(0.0, y, zc), (0.0, y + 0.05, zc + h * 0.55), (0.0, y + 0.14, zc + h)], [(0.055, 0.045), (0.038, 0.03), (0.005, 0.005)], M['Bone'] if i % 2 else M['HideEdge'], n=12, up=(1, 0, 0), subsurf=1)
    # ember seam running between the spine ridges
    tube(objs, 'body_SpineGlow', [(0.0, -0.36 + i * 0.19, 1.105 + 0.035 * math.sin(i * 1.3)) for i in range(6)], [0.026] * 6, M['Glow'], n=8, subsurf=1)
    # forge collar around neck / shoulders
    loxty(objs, 'body_Collar', [(-0.74, 0.0, 0.94, 0.20, 0.16), (-0.66, 0.0, 0.93, 0.245, 0.21), (-0.52, 0.0, 0.93, 0.26, 0.235)], M['Iron'], n=28, e=2.6, subsurf=1)
    band(objs, 'body_CollarGlow', 0.24, 0.20, 0.016, 0.965, M['Glow'], yc=-0.55)
    for k in range(5):
        a = -math.pi / 2 + (k - 2) * 0.35
        gem(objs, f'body_CollarStud{k}', (math.cos(a) * 0.235, -0.56 + math.sin(a) * 0.19, 0.98), (0.028, 0.028, 0.04), M['Bone'])
    # neck
    tube(objs, 'neck_Neck', [(0.0, -0.66, 0.92), (0.0, -0.78, 0.98), (0.0, -0.9, 1.03)], [(0.14, 0.135), (0.13, 0.125), (0.12, 0.115)], M['Hide'], n=22, up=(0, 0, 1), subsurf=1)
    # head
    loxty(objs, 'head_Skull', [(-0.84, 0.0, 1.03, 0.13, 0.115), (-0.96, 0.0, 1.03, 0.155, 0.135), (-1.08, 0.0, 1.0, 0.135, 0.115), (-1.2, 0.0, 0.965, 0.095, 0.085), (-1.33, 0.0, 0.94, 0.055, 0.055), (-1.4, 0.0, 0.928, 0.025, 0.028)], M['Hide'], n=26, e=2.4, subsurf=2)
    # brow ridges and ears
    for s, tag in ((1, 'L'), (-1, 'R')):
        sphere(objs, f'head_Socket{tag}', (s * 0.088, -1.04, 1.06), (0.05, 0.035, 0.038), M['Void'], segs=16, rings=10)
        gem(objs, f'head_Eye{tag}', (s * 0.094, -1.074, 1.064), (0.042, 0.022, 0.022), M['GlowEye'], rot=(0, -s * 0.32, 0))
        tube(objs, f'head_Ear{tag}', [(s * 0.115, -0.9, 1.12), (s * 0.185, -0.86, 1.24), (s * 0.18, -0.8, 1.36)], [(0.055, 0.036), (0.042, 0.026), (0.005, 0.005)], M['HideEdge'], n=12, subsurf=1)
        # snout ridge horn
        tube(objs, f'head_SnoutHorn{tag}', [(s * 0.065, -1.16, 1.035), (s * 0.075, -1.2, 1.09), (s * 0.06, -1.27, 1.12)], [(0.028, 0.024), (0.018, 0.015), (0.003, 0.003)], M['Bone'], n=10, subsurf=1)
    # lower jaw (weighted to jaw bone) + teeth + ember mouth
    loxty(objs, 'jaw_Jaw', [(-0.86, 0.0, 0.93, 0.11, 0.055), (-0.99, 0.0, 0.9, 0.12, 0.05), (-1.12, 0.0, 0.875, 0.095, 0.04), (-1.26, 0.0, 0.86, 0.055, 0.028), (-1.35, 0.0, 0.855, 0.022, 0.016)], M['Hide'], n=22, e=2.5, subsurf=1)
    sphere(objs, 'head_MouthGlow', (0.0, -1.1, 0.895), (0.07, 0.19, 0.028), M['Glow'], segs=18, rings=10)
    for s, tag in ((1, 'L'), (-1, 'R')):
        for k in range(3):
            y = -1.02 - k * 0.085
            tube(objs, f'head_Fang{tag}{k}', [(s * 0.075 - k * 0.012, y, 0.905), (s * 0.07 - k * 0.012, y - 0.012, 0.86)], [(0.022, 0.018), (0.004, 0.004)], M['Tooth'], n=8, subsurf=1)
            tube(objs, f'jaw_Tooth{tag}{k}', [(s * 0.07 - k * 0.012, y - 0.03, 0.90), (s * 0.066 - k * 0.012, y - 0.035, 0.94)], [(0.018, 0.014), (0.004, 0.004)], M['Tooth'], n=8, subsurf=1)
    gem(objs, 'jaw_VenomFang', (-0.045, -1.16, 0.9), (0.026, 0.02, 0.06), M['Glow'])
    # tail: curved up with ember tip; blended tail_1..3 by y
    tube(objs, 'Wtail_Skin', [(0.0, 0.68, 0.95), (0.0, 0.9, 1.05), (0.05, 1.12, 1.12), (0.13, 1.3, 1.1), (0.2, 1.44, 1.02)], [(0.11, 0.11), (0.09, 0.09), (0.07, 0.07), (0.052, 0.052), (0.036, 0.036)], M['Hide'], n=20, up=(0, 0, 1), subsurf=1)
    for i, (y, z) in enumerate(((0.88, 1.12), (1.04, 1.19), (1.2, 1.16))):
        tube(objs, f'tailB_Spike{i}', [(0.01 + i * 0.02, y, z - 0.03), (0.03 + i * 0.03, y - 0.02, z + 0.08), (0.05 + i * 0.04, y - 0.05, z + 0.16)], [(0.04, 0.035), (0.026, 0.022), (0.004, 0.004)], M['Bone'], n=10, subsurf=1)
    tube(objs, 'tailC_EmberTip', [(0.19, 1.42, 1.03), (0.24, 1.58, 0.98), (0.27, 1.72, 0.9)], [(0.045, 0.045), (0.03, 0.03), (0.004, 0.004)], M['Glow'], n=12, subsurf=1)
    # four legs (single bone each)
    leg_defs = {
        'FL': (0.225, -0.42, 1.0, 'legFL_'), 'FR': (-0.225, -0.42, -1.0, 'legFR_'),
        'BL': (0.225, 0.42, 1.0, 'legBL_'), 'BR': (-0.225, 0.42, -1.0, 'legBR_'),
    }
    # careful: define tuples properly
    leg_defs = {'FL': (0.225, -0.42), 'FR': (-0.225, -0.42), 'BL': (0.225, 0.42), 'BR': (-0.225, 0.42)}
    for key, (lx, ly) in leg_defs.items():
        front = key[0] == 'F'; s = 1 if lx > 0 else -1
        x0 = lx; y0 = ly; z0 = 0.88
        knee = (lx * 1.28, ly + (-0.10 if front else 0.13), 0.56)
        ankle = (lx * 1.12, ly + (-0.02 if front else -0.06), 0.2)
        paw = (lx * 1.12, ly + (-0.11 if front else -0.14), 0.06)
        tube(objs, f'leg{key}_Leg', [(x0, y0, z0), (lx * 1.16, ly + (-0.04 if front else 0.05), 0.72), knee, ankle, paw],
             [(0.10, 0.11), (0.095, 0.105), (0.075, 0.085), (0.06, 0.068), (0.085, 0.06)], M['Hide'], n=20, up=(0, 0, 1), subsurf=1)
        # ember joint band + claws
        ring_around(objs, f'leg{key}_Crack', (lx * 1.24, knee[1], 0.58), (lx * 1.1, -0.4 if front else 0.45, -1.0), 0.082, 0.013, M['Glow'], n=24, seg=6)
        for c in (-1, 0, 1):
            tube(objs, f'leg{key}_Claw{c}', [(paw[0] + c * 0.035, paw[1] - 0.05, 0.045), (paw[0] + c * 0.045, paw[1] - 0.12, 0.02), (paw[0] + c * 0.045, paw[1] - 0.165, 0.008)], [(0.022, 0.02), (0.013, 0.011), (0.002, 0.002)], M['Bone'], n=8, subsurf=1)

    bones = [
        ('root', (0, 0, 0), (0, 0.3, 0), None, False),
        ('body', (0, 0.1, 0.86), (0, -0.3, 0.9), 'root', False),
        ('neck', (0, -0.62, 0.92), (0, -0.82, 1.0), 'body', False),
        ('head', (0, -0.84, 1.02), (0, -1.3, 0.94), 'neck', True),
        ('jaw', (0, -0.86, 0.94), (0, -1.3, 0.85), 'head', False),
        ('tail_1', (0, 0.68, 0.95), (0, 0.9, 1.05), 'body', False),
        ('tail_2', (0, 0.9, 1.05), (0.08, 1.14, 1.12), 'tail_1', True),
        ('tail_3', (0.08, 1.14, 1.12), (0.24, 1.58, 0.98), 'tail_2', True),
        ('leg_FL', (0.225, -0.42, 0.88), (0.25, -0.5, 0.05), 'body', False),
        ('leg_FR', (-0.225, -0.42, 0.88), (-0.25, -0.5, 0.05), 'body', False),
        ('leg_BL', (0.225, 0.42, 0.88), (0.25, 0.34, 0.05), 'body', False),
        ('leg_BR', (-0.225, 0.42, 0.88), (-0.25, 0.34, 0.05), 'body', False),
    ]
    def special(name, co):
        if name.startswith('Wtail_'):
            t1 = smoothstep(0.74, 0.9, co.y); t2 = smoothstep(0.94, 1.12, co.y); t3 = smoothstep(1.16, 1.34, co.y)
            return [('tail_1', 1 - t1), ('tail_2', t1 * (1 - t2)), ('tail_3', t2 * (1 - t3) + t3)] if t1 > 0 else [('body', 1.0)]
        return None
    return objs, dict(name='hound', bones=bones, weight=make_wf(special), target_tris=16000, scale=1.0, mats_main=['Hide'])

BUILDERS = {
    'thrall': build_thrall, 'hexer': build_hexer, 'brute': build_brute,
    'vowguard': build_vowguard, 'hound': build_hound,
}
