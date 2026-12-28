"""Emberwake bosses for the Blender pipeline: Warden, Chorister, Regent."""
import bpy, math
import hero_poc as HP
import enemies_poc as EP
from mathutils import Vector, Matrix

tube = EP.tube; loftz = EP.loftz; loxty = EP.loxty; sphere = EP.sphere; gem = EP.gem
shell = EP.shell; rim = EP.rim; band = EP.band; grid = EP.grid; arc = EP.arc
ring_xz = EP.ring_xz; ring_around = EP.ring_around

def dome_crest(objs, name, center, radii, theta_min, theta_max, rot, mat, tube_r=0.03):
    Rm = HP.Euler(rot).to_matrix() if hasattr(HP, 'Euler') else __import__('mathutils').Euler(rot).to_matrix()
    c = Vector(center)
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
        rr.append(tube_r * (0.55 + 0.55 * math.sin(math.pi * t)))
    ob = HP.sweep(name, pts, [(r, r * 0.72) for r in rr], mat, n=12, up=Vector((0, 1, 0)), subsurf=1)
    objs.append(ob); return ob

def crack(objs, name, pts, mat, r=0.028, n=8):
    return tube(objs, name, pts, [r] * len(pts), mat, n=n, subsurf=1)

# =========================================================================== HEAVY KNIGHT (Warden + Regent)
def heavy_bones():
    return [
        ('root', (0, 0, 0), (0, 0.4, 0), None, False), ('hips', (0, 0, 1.95), (0, 0, 2.2), 'root', False),
        ('spine', (0, 0, 2.2), (0, 0, 2.5), 'hips', True), ('chest', (0, 0, 2.5), (0, 0, 3.0), 'spine', True),
        ('neck', (0, 0, 3.0), (0, 0, 3.14), 'chest', True), ('head', (0, 0, 3.14), (0, 0, 3.74), 'neck', True),
        ('shoulder.L', (0.12, 0, 2.86), (0.62, 0, 2.82), 'chest', False),
        ('upper_arm.L', (0.62, 0, 2.82), (0.86, -0.12, 2.36), 'shoulder.L', True),
        ('forearm.L', (0.86, -0.12, 2.36), (0.80, -0.50, 2.25), 'upper_arm.L', True),
        ('hand.L', (0.80, -0.50, 2.25), (0.77, -0.64, 2.24), 'forearm.L', True),
        ('shoulder.R', (-0.12, 0, 2.86), (-0.62, 0, 2.82), 'chest', False),
        ('upper_arm.R', (-0.62, 0, 2.82), (-0.86, 0.02, 2.36), 'shoulder.R', True),
        ('forearm.R', (-0.86, 0.02, 2.36), (-0.92, -0.36, 2.22), 'upper_arm.R', True),
        ('hand.R', (-0.92, -0.36, 2.22), (-0.94, -0.50, 2.18), 'forearm.R', True),
        ('thigh.L', (0.34, 0, 1.88), (0.36, -0.06, 1.0), 'hips', False),
        ('shin.L', (0.36, -0.06, 1.0), (0.37, 0.0, 0.28), 'thigh.L', True),
        ('foot.L', (0.37, 0.0, 0.28), (0.37, -0.44, 0.08), 'shin.L', True),
        ('thigh.R', (-0.34, 0, 1.88), (-0.36, -0.06, 1.0), 'hips', False),
        ('shin.R', (-0.36, -0.06, 1.0), (-0.37, 0.0, 0.28), 'thigh.R', True),
        ('foot.R', (-0.37, 0.0, 0.28), (-0.37, -0.44, 0.08), 'shin.R', True),
        ('cape_1', (0, 0.28, 3.0), (0, 0.36, 2.15), 'chest', False),
        ('cape_2', (0, 0.36, 2.15), (0.1, 0.46, 1.15), 'cape_1', True),
    ]

def heavy_wf(name, co):
    z = co.z
    if name.startswith('WlegL_'):
        t = EP.smoothstep(1.1, 0.9, z); return [('thigh.L', 1 - t), ('shin.L', t)]
    if name.startswith('WlegR_'):
        t = EP.smoothstep(1.1, 0.9, z); return [('thigh.R', 1 - t), ('shin.R', t)]
    if name.startswith('WarmL_'):
        t = EP.smoothstep(-0.06, 0.10, (co - Vector((0.86, -0.12, 2.36))).dot(Vector((-0.1, -0.7, -0.6))))
        return [('upper_arm.L', 1 - t), ('forearm.L', t)]
    if name.startswith('WarmR_'):
        t = EP.smoothstep(-0.06, 0.10, (co - Vector((-0.86, 0.02, 2.36))).dot(Vector((-0.08, -0.66, -0.5))))
        return [('upper_arm.R', 1 - t), ('forearm.R', t)]
    if name.startswith('Wcape_'):
        t1 = EP.smoothstep(2.92, 2.55, z); t2 = EP.smoothstep(2.25, 1.95, z)
        return [('chest', 1 - t1), ('cape_1', t1 * (1 - t2)), ('cape_2', t1 * t2)]
    return None

def build_heavy(kind):
    warden = kind == 'warden'
    if warden:
        spec = {
            'Teal': ((0.075, 0.27, 0.31), 0.78, 0.4),
            'TealEdge': ((0.17, 0.48, 0.52), 0.8, 0.32),
            'Gold': ((0.88, 0.62, 0.25), 1.0, 0.27),
            'GoldDark': ((0.5, 0.33, 0.13), 1.0, 0.38),
            'Bone': ((0.82, 0.76, 0.63), 0.05, 0.5),
            'Fur': ((0.24, 0.165, 0.105), 0.0, 0.96),
            'Cloth': ((0.36, 0.035, 0.045), 0.0, 0.9),
            'ClothInner': ((0.16, 0.015, 0.022), 0.0, 0.92),
            'Glow': ((0.25, 0.85, 1.0), 0.15, 0.3, (0.2, 0.78, 1.0), 7.5),
            'GlowEye': ((0.72, 0.96, 1.0), 0.1, 0.25, (0.55, 0.92, 1.0), 14.0),
            'Void': ((0.006, 0.006, 0.01), 0.0, 0.95),
            'Leather': ((0.07, 0.05, 0.04), 0.1, 0.68),
            'Blade': ((0.58, 0.63, 0.72), 0.9, 0.25),
        }
        A = 'Teal'; AE = 'TealEdge'
    else:
        spec = {
            'Iron': ((0.05, 0.043, 0.045), 0.65, 0.55),
            'IronEdge': ((0.11, 0.09, 0.085), 0.7, 0.45),
            'Gold': ((0.9, 0.62, 0.24), 1.0, 0.28),
            'GoldDark': ((0.52, 0.34, 0.13), 1.0, 0.38),
            'Bone': ((0.80, 0.73, 0.6), 0.05, 0.5),
            'Fur': ((0.16, 0.10, 0.08), 0.0, 0.95),
            'Cloth': ((0.34, 0.03, 0.038), 0.0, 0.9),
            'ClothInner': ((0.15, 0.015, 0.022), 0.0, 0.92),
            'Glow': ((1.0, 0.32, 0.05), 0.2, 0.4, (1.0, 0.3, 0.04), 9.0),
            'GlowHot': ((1.0, 0.62, 0.2), 0.1, 0.3, (1.0, 0.55, 0.14), 15.0),
            'GlowEye': ((1.0, 0.68, 0.28), 0.1, 0.25, (1.0, 0.52, 0.14), 15.0),
            'Void': ((0.005, 0.004, 0.006), 0.0, 0.95),
            'Leather': ((0.07, 0.045, 0.035), 0.1, 0.68),
            'Blade': ((0.48, 0.46, 0.5), 0.9, 0.3),
        }
        A = 'Iron'; AE = 'IronEdge'
    M = EP.palette(spec)
    objs = []
    # ------------------------------------------------------------------ legs
    for s, tag in ((1, 'L'), (-1, 'R')):
        x = s * 0.36
        tube(objs, f'Wleg{tag}_Leg', [(x, 0, 1.92), (x * 1.03, -0.03, 1.66), (x * 1.05, -0.055, 1.34), (x * 1.05, -0.06, 1.02), (x * 1.04, -0.02, 0.8), (x * 1.03, 0.0, 0.5)],
             [(0.245, 0.25), (0.24, 0.245), (0.21, 0.215), (0.175, 0.185), (0.19, 0.2), (0.15, 0.16)], M[A], n=26, e=2.1, subsurf=1)
        # cuisse
        arc(objs, f'thigh{tag}_Cuisse', [1.78, 1.6, 1.38, 1.16], [0.265, 0.26, 0.245, 0.215], [0.27, 0.265, 0.25, 0.22], math.radians(-90), math.radians(76), M[A], mat_edge=M['Gold'], point=0.07, thick=0.026, nu=16, xc=x, yc=-0.02, gold_last=True)
        # greave
        gx = x * 1.03
        loftz(objs, f'shin{tag}_Greave', [(0.30, 0.15, 0.16, 0.008, gx), (0.42, 0.165, 0.178, 0.002, gx), (0.56, 0.175, 0.188, -0.005, gx), (0.72, 0.20, 0.212, -0.015, gx), (0.88, 0.215, 0.226, -0.03, gx), (1.0, 0.20, 0.212, -0.05, gx)], M[A], n=30, e=2.25, subsurf=2, cap_s=False, cap_e=False, thick=0.022)
        band(objs, f'shin{tag}_TopBand', 0.21, 0.222, 0.034, 0.985, M['Gold'], xc=gx, yc=-0.05)
        band(objs, f'shin{tag}_AnkleBand', 0.158, 0.168, 0.03, 0.33, M['Gold'], xc=gx, yc=0.006)
        # knee cop + gold stud
        shell(objs, f'shin{tag}_Knee', (x, -0.155, 1.01), (0.2, 0.185, 0.195), 1.85, (math.pi / 2, 0, 0), M[A], thick=0.03, segs=32, rows=10)
        rim(objs, f'shin{tag}_KneeRim', (x, -0.155, 1.01), (0.2, 0.185, 0.195), 1.85, (math.pi / 2, 0, 0), 0.03, M['Gold'])
        gem(objs, f'shin{tag}_KneeGem', (x, -0.355, 1.01), (0.058, 0.045, 0.08), M['Gold'])
        gem(objs, f'shin{tag}_KneeGemCore', (x, -0.385, 1.01), (0.032, 0.028, 0.048), M['Glow'] if warden else M['Glow'])
        tube(objs, f'shin{tag}_KneeSpike', [(x, -0.3, 1.12), (x, -0.34, 1.24), (x, -0.34, 1.36)], [(0.055, 0.05), (0.036, 0.03), (0.005, 0.005)], M['Bone'], n=12, subsurf=1)
        # boots
        bx = x * 1.04
        loxty(objs, f'foot{tag}_Boot', [(0.17, bx, 0.135, 0.11, 0.13), (0.08, bx, 0.142, 0.148, 0.142), (-0.03, bx, 0.128, 0.158, 0.128), (-0.16, bx, 0.102, 0.15, 0.102), (-0.30, bx, 0.078, 0.126, 0.078), (-0.42, bx, 0.054, 0.086, 0.054), (-0.52, bx, 0.036, 0.032, 0.036)], M[A], n=30, e=2.7, subsurf=2)
        loxty(objs, f'foot{tag}_ToeCap', [(-0.35, bx, 0.068, 0.108, 0.066), (-0.43, bx, 0.052, 0.086, 0.052), (-0.53, bx, 0.035, 0.032, 0.035)], M['Gold'], n=26, e=2.5, subsurf=2)
        band(objs, f'foot{tag}_AnkleBand', 0.152, 0.162, 0.026, 0.27, M['Gold'], xc=bx, yc=0.012)
        # ember/gold instep plate
        gem(objs, f'foot{tag}_Instep', (bx, -0.16, 0.242), (0.085, 0.11, 0.03), M['Gold'])
    # ------------------------------------------------------------------ hips & tassets
    band(objs, 'hips_Belt', 0.46, 0.33, 0.058, 2.02, M['Leather'])
    band(objs, 'hips_BeltTrim', 0.472, 0.342, 0.016, 2.04, M['Gold'])
    gem(objs, 'hips_Buckle', (0.0, -0.355, 2.02), (0.105, 0.045, 0.125), M['Gold'])
    gem(objs, 'hips_BuckleGem', (0.0, -0.39, 2.02), (0.055, 0.035, 0.07), M['Glow'])
    tz = [2.0, 1.86, 1.7, 1.55]; trx = [0.445, 0.485, 0.515, 0.525]; try_ = [0.33, 0.365, 0.39, 0.40]
    for nm, ac, ah, pt in (('hips_TassetFL', -64, 27, 0.12), ('hips_TassetFR', -116, 27, 0.12), ('hips_TassetSL', -12, 28, 0.05), ('hips_TassetSR', -168, 28, 0.05), ('hips_TassetBL', 30, 26, 0.05), ('hips_TassetBR', 150, 26, 0.05)):
        arc(objs, nm, tz, trx, try_, math.radians(ac), math.radians(ah), M[A], mat_edge=M['Gold'], point=pt, thick=0.028, nu=14, gold_last=True)
    # front tabard
    def tab(u, v):
        w = 0.24 + 0.10 * v; z = 2.02 - 1.02 * v - 0.15 * v * (1 - u * u)
        return (u * w, -0.335 - 0.035 * (1 - v) + 0.10 * u * u + 0.035 * v - 0.032 * math.sin(u * 4.2 + v * 2.6) * v, z)
    grid(objs, 'hips_Tabard', 18, 20, tab, M['Cloth'], M['Gold'], border=1, thick=0.016, subsurf=1)
    ring_xz(objs, 'hips_TabardRing', (0.02, -0.40, 1.6), 0.125, 0.026, M['Gold'])
    gem(objs, 'hips_TabardGem', (0.02, -0.418, 1.6), (0.06, 0.035, 0.085), M['Glow'])
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        gem(objs, f'hips_TabardRay{k}', (0.02 + math.cos(a) * 0.19, -0.40, 1.6 + math.sin(a) * 0.19), (0.032, 0.022, 0.068), M['Gold'], rot=(0, -a + math.pi / 2, 0))
    # ------------------------------------------------------------------ cuirass
    loftz(objs, 'chest_Cuirass', [(1.96, 0.40, 0.30, 0.0), (2.1, 0.385, 0.29, -0.005), (2.28, 0.44, 0.31, -0.012), (2.5, 0.56, 0.36, -0.014), (2.72, 0.64, 0.39, -0.01), (2.9, 0.60, 0.37, 0.0), (3.02, 0.42, 0.30, 0.0), (3.09, 0.26, 0.22, 0.0)], M[A], n=44, e=2.3, subsurf=2)
    band(objs, 'chest_Hem', 0.412, 0.312, 0.036, 1.975, M['Gold'], yc=0.0)
    band(objs, 'chest_Collar', 0.365, 0.28, 0.032, 3.04, M['Gold'], yc=0.0)
    tube(objs, 'chest_Keel', [(0.0, -0.30, 3.04), (0.0, -0.365, 2.86), (0.0, -0.405, 2.62), (0.0, -0.38, 2.34), (0.0, -0.32, 2.06)], [(0.05, 0.03), (0.065, 0.038), (0.07, 0.04), (0.06, 0.035), (0.045, 0.028)], M[AE], n=14, up=(1, 0, 0), subsurf=1)
    # chest emblem (sun ring + gem)
    ring_xz(objs, 'chest_SunRing', (0.0, -0.425, 2.6), 0.145, 0.03, M['Gold'])
    gem(objs, 'chest_SunBezel', (0.0, -0.41, 2.6), (0.115, 0.045, 0.15), M['GoldDark'])
    gem(objs, 'chest_SunGem', (0.0, -0.438, 2.6), (0.072, 0.045, 0.10), M['Glow'])
    for k in range(8):
        a = k * math.pi / 4
        gem(objs, f'chest_SunRay{k}', (math.cos(a) * 0.225, -0.415 + 0.035 * abs(math.cos(a)), 2.6 + math.sin(a) * 0.225), (0.032, 0.024, 0.075), M['Gold'], rot=(0, -a + math.pi / 2, 0))
    # fur mantle (warden) / furnace stacks (regent)
    if warden:
        import random
        rnd = random.Random(5)
        for i in range(22):
            a = 2 * math.pi * i / 22
            rx = math.cos(a) * 0.68; ry = 0.02 + math.sin(a) * 0.48
            z = 3.03 + 0.04 * math.sin(3 * a)
            sphere(objs, f'chest_Mantle{i}', (rx, ry, z), (0.17 + rnd.uniform(-0.02, 0.03), 0.155, 0.13 + rnd.uniform(-0.02, 0.03)), M['Fur'], segs=14, rings=8, rot=(0, rnd.uniform(0, 3), 0))
            if i % 2 == 0:
                tube(objs, f'chest_MantleC{i}', [(rx * 1.08, ry * 1.08, z - 0.05), (rx * 1.2, ry * 1.2, z - 0.16), (rx * 1.18, ry * 1.18, z - 0.26)], [(0.11, 0.085), (0.075, 0.06), (0.01, 0.01)], M['Fur'], n=10, subsurf=1)
        for i in range(10):
            a = 2 * math.pi * i / 10 + 0.2
            px = math.cos(a) * 0.62; py = 0.28 + math.sin(a) * 0.42
            sphere(objs, f'chest_MantleLow{i}', (px, py, 2.78), (0.18, 0.14, 0.16), M['Fur'], segs=12, rings=8)
    else:
        # furnace chimney stacks behind shoulders + glowing vents
        for s in (-1, 1):
            x = s * 0.42
            loftz(objs, f'chest_Chimney{s}', [(2.5, 0.12, 0.12, 0.3, x), (2.72, 0.115, 0.11, 0.34, x), (3.02, 0.125, 0.12, 0.42, x), (3.28, 0.15, 0.145, 0.48, x), (3.36, 0.155, 0.15, 0.5, x)], M[AE], n=20, e=2.2, subsurf=1)
            band(objs, f'chest_ChimneyBand{s}', 0.152, 0.148, 0.022, 3.3, M['Gold'], xc=x, yc=0.5)
            sphere(objs, f'chest_ChimneyGlow{s}', (x, 0.5, 3.37), (0.12, 0.115, 0.04), M['GlowHot'], segs=18, rings=8)
            for k in range(3):
                gem(objs, f'chest_ChimneyEmber{s}{k}', (x + (k - 1) * 0.07, 0.5 + (k - 1) * 0.04, 3.43 + 0.03 * (k % 2)), (0.035, 0.03, 0.055), M['Glow'], rot=(0.4, 0.3 * k, 0))
        # molten cracks across chest/belly
        crack(objs, 'chest_Crack0', [(0.24, -0.34, 2.86), (0.33, -0.36, 2.72), (0.26, -0.355, 2.6), (0.34, -0.33, 2.46), (0.27, -0.30, 2.34)], M['Glow'], 0.024)
        crack(objs, 'chest_Crack1', [(-0.22, -0.355, 2.8), (-0.3, -0.36, 2.66), (-0.24, -0.35, 2.5), (-0.3, -0.31, 2.34), (-0.2, -0.29, 2.22)], M['Glow'], 0.022)
        crack(objs, 'chest_Crack2', [(0.08, -0.36, 2.38), (0.14, -0.34, 2.28), (0.06, -0.31, 2.18), (0.13, -0.29, 2.08)], M['GlowHot'], 0.018)
        crack(objs, 'chest_Crack3', [(-0.1, -0.355, 2.36), (-0.04, -0.33, 2.26), (-0.12, -0.31, 2.15)], M['Glow'], 0.016)
        sphere(objs, 'chest_FurnaceCore', (0.0, -0.345, 2.3), (0.16, 0.05, 0.12), M['Glow'], segs=20, rings=10)
        gem(objs, 'chest_FurnaceJewel', (0.0, -0.47, 2.6), (0.085, 0.06, 0.115), M['GlowHot'])
        # molten cracks across limbs
        crack(objs, 'thighL_Crack', [(0.3, -0.235, 1.72), (0.4, -0.255, 1.6), (0.33, -0.26, 1.48), (0.41, -0.235, 1.36)], M['Glow'], 0.022)
        crack(objs, 'thighR_Crack', [(-0.3, -0.235, 1.7), (-0.39, -0.25, 1.58), (-0.33, -0.25, 1.44)], M['Glow'], 0.02)
        crack(objs, 'shinL_Crack', [(0.37, -0.215, 0.92), (0.43, -0.235, 0.82), (0.36, -0.24, 0.72), (0.42, -0.22, 0.62)], M['Glow'], 0.02)
        crack(objs, 'shinR_Crack', [(-0.38, -0.215, 0.9), (-0.44, -0.235, 0.8), (-0.37, -0.24, 0.7)], M['GlowHot'], 0.018)
        crack(objs, 'WarmL_Crack', [(0.68, -0.16, 2.72), (0.76, -0.2, 2.64), (0.8, -0.24, 2.52)], M['Glow'], 0.022)
        crack(objs, 'WarmR_Crack', [(-0.68, -0.14, 2.72), (-0.76, -0.19, 2.63), (-0.81, -0.22, 2.52)], M['GlowHot'], 0.02)
    # ------------------------------------------------------------------ cape
    def cape(u, v):
        if warden:
            w = 0.55 + 0.42 * (v ** 1.15)
            x = u * w + 0.17 * (v ** 1.8) + 0.03 * math.sin(v * 5.0) * v
            f1 = 0.09 * math.sin(u * 3.3 * math.pi + 0.6 + v * 1.2) * (v ** 0.85)
            f2 = 0.035 * math.sin(u * 6.4 * math.pi - 0.9 * v) * (v ** 1.1)
            y = 0.26 + 0.14 * v + 0.16 * v * (u * u) + 0.08 * v * u + f1 + f2
            hem = 0.08 * math.sin(u * 2.3 * math.pi + 0.8) + 0.07 * u
            z = 3.0 - v * 2.22 + (v ** 2.2) * hem
        else:
            # ragged, asymmetric ember cloak trailing to one side
            w = 0.5 + 0.46 * (v ** 1.1)
            x = u * w + 0.34 * (v ** 1.7) + 0.04 * math.sin(v * 6.0) * v
            f1 = 0.11 * math.sin(u * 3.1 * math.pi + 0.3 + v * 1.3) * (v ** 0.85)
            f2 = 0.045 * math.sin(u * 7.0 * math.pi - 0.8 * v) * (v ** 1.15)
            y = 0.27 + 0.17 * v + 0.14 * v * (u * u) + 0.07 * v * u + f1 + f2
            hem = 0.11 * math.sin(u * 3.7 * math.pi + 0.4) + 0.10 * math.sin(u * 6.3 + 1.7) + 0.12 * u
            z = 2.96 - v * 2.12 + (v ** 2.3) * hem - 0.18 * v * max(0.0, -u)
        return (x, y, z)
    grid(objs, 'Wcape_Cape', 30, 28, cape, M['Cloth'], M['Gold'], border=1, thick=0.018, subsurf=1)
    # ------------------------------------------------------------------ pauldrons
    for s, tag in ((1, 'L'), (-1, 'R')):
        big = (s > 0)  # shield/left side gets the colossal horn
        c = (s * (0.72 if big else 0.7), 0.0, 2.82)
        R = (0.39 if big else 0.36, 0.34, 0.27)
        rot = (0.05, s * 0.38, 0)
        shell(objs, f'shoulder{tag}_Main', c, R, 1.95, rot, M[A], thick=0.032, segs=40, rows=12)
        rim(objs, f'shoulder{tag}_Rim', c, R, 1.95, rot, 0.034, M['Gold'])
        dome_crest(objs, f'shoulder{tag}_Crest', c, R, 1.25, 1.95, rot, M['Gold'], tube_r=0.036)
        shell(objs, f'shoulder{tag}_Lame', (s * 0.78, 0.0, 2.64), (0.33, 0.305, 0.225), 2.2, (0.05, s * 0.5, 0), M[A], thick=0.026, theta_min=1.3, segs=34, rows=10)
        rim(objs, f'shoulder{tag}_LameRim', (s * 0.78, 0.0, 2.64), (0.33, 0.305, 0.225), 2.2, (0.05, s * 0.5, 0), 0.03, M['Gold'])
        shell(objs, f'shoulder{tag}_Lame2', (s * 0.84, 0.0, 2.46), (0.275, 0.27, 0.19), 2.3, (0.05, s * 0.58, 0), M[A], thick=0.024, theta_min=1.35, segs=30, rows=8)
        rim(objs, f'shoulder{tag}_Lame2Rim', (s * 0.84, 0.0, 2.46), (0.275, 0.27, 0.19), 2.3, (0.05, s * 0.58, 0), 0.026, M['GoldDark'])
        # gem boss
        gx = s * (0.95 if big else 0.92)
        gem(objs, f'shoulder{tag}_Bezel', (gx, -0.04, 3.02), (0.095, 0.07, 0.115), M['GoldDark'], rot=(0, s * 0.38, 0))
        gem(objs, f'shoulder{tag}_Gem', (gx + s * 0.03, -0.08, 3.03), (0.052, 0.04, 0.068), M['Glow'], rot=(0, s * 0.38, 0))
        # horn / fin
        if big:
            hx = s * 0.86
            tube(objs, f'shoulder{tag}_Horn', [(hx, 0.05, 2.98), (s * 1.08, 0.09, 3.28), (s * 1.2, 0.1, 3.62), (s * 1.16, 0.04, 3.92), (s * 1.0, -0.04, 4.16)], [(0.105, 0.1), (0.092, 0.086), (0.066, 0.06), (0.04, 0.036), (0.006, 0.006)], M['Gold'], n=20, subsurf=1)
            ring_around(objs, f'shoulder{tag}_HornBand', (s * 0.94, 0.066, 3.11), (s * 0.6, 0.1, 0.8), 0.11, 0.024, M['GoldDark'], n=36, seg=8)
        else:
            tube(objs, f'shoulder{tag}_Fin', [(s * 0.86, 0.03, 3.0), (s * 1.02, 0.06, 3.2), (s * 1.1, 0.07, 3.44), (s * 1.06, 0.04, 3.66)], [(0.05, 0.08), (0.04, 0.06), (0.024, 0.038), (0.004, 0.006)], M['Gold'], n=16, subsurf=1)
    # ------------------------------------------------------------------ head + crown
    if warden:
        # closed great-helm: faceplate, visor slit, nasal, swept gold crest fin (no crown)
        loftz(objs, 'head_Helm', [(3.08, 0.27, 0.27, 0.0), (3.18, 0.32, 0.32, 0.0), (3.36, 0.34, 0.335, 0.005), (3.56, 0.325, 0.32, 0.008), (3.74, 0.27, 0.27, 0.012), (3.88, 0.17, 0.18, 0.02), (3.97, 0.06, 0.07, 0.03)], M[A], n=36, e=2.3, subsurf=2)
        sphere(objs, 'head_FacePlate', (0.0, -0.19, 3.43), (0.285, 0.175, 0.225), M[AE], segs=30, rings=16)
        sphere(objs, 'head_VisorSlit', (0.0, -0.33, 3.475), (0.215, 0.05, 0.034), M['Void'], segs=24, rings=10)
        for s2, tag in ((1, 'L'), (-1, 'R')):
            gem(objs, f'head_Eye{tag}', (s2 * 0.088, -0.37, 3.476), (0.06, 0.016, 0.016), M['GlowEye'], rot=(0, -s2 * 0.2, 0))
            tube(objs, f'head_Cheek{tag}', [(s2 * 0.27, -0.19, 3.6), (s2 * 0.3, -0.235, 3.42), (s2 * 0.25, -0.285, 3.24), (s2 * 0.16, -0.3, 3.13)], [(0.065, 0.095), (0.078, 0.11), (0.066, 0.09), (0.035, 0.05)], M[AE], n=14, subsurf=1)
            tube(objs, f'head_Vent{tag}', [(s2 * 0.205, -0.315, 3.35), (s2 * 0.14, -0.345, 3.28)], [(0.028, 0.022), (0.02, 0.016)], M['Void'], n=8, subsurf=1)
            tube(objs, f'head_Rivet{tag}', [(s2 * 0.24, -0.285, 3.54), (s2 * 0.245, -0.31, 3.54)], [(0.03, 0.026), (0.022, 0.02)], M['Gold'], n=10, subsurf=1)
        tube(objs, 'head_Nasal', [(0.0, -0.365, 3.68), (0.0, -0.41, 3.5), (0.0, -0.37, 3.32)], [(0.05, 0.038), (0.045, 0.035), (0.026, 0.024)], M['Gold'], n=12, subsurf=1)
        tube(objs, 'head_Chin', [(-0.22, -0.3, 3.2), (0.0, -0.375, 3.15), (0.22, -0.3, 3.2)], [(0.05, 0.06), (0.064, 0.075), (0.05, 0.06)], M['Gold'], n=12, up=(0, 0, 1), subsurf=1)
        band(objs, 'head_HelmBand', 0.33, 0.335, 0.036, 3.74, M['Gold'], yc=0.012)
        tube(objs, 'head_CrestFin', [(0.0, -0.29, 3.72), (0.0, -0.14, 3.94), (0.0, 0.08, 4.04), (0.0, 0.3, 3.92), (0.0, 0.42, 3.66)], [(0.04, 0.08), (0.045, 0.12), (0.048, 0.13), (0.04, 0.10), (0.01, 0.035)], M['Gold'], n=16, up=(1, 0, 0), e=2.4, subsurf=1)
        for i in range(6):
            a = i * math.pi / 3 + 0.4
            cx = math.cos(a) * 0.15; cy = 0.02 + math.sin(a) * 0.27
            tube(objs, f'head_CrestRivet{i}', [(cx, cy, 3.9 + 0.07 * math.cos(a)), (cx * 1.08, cy * 1.08, 3.99 + 0.07 * math.cos(a))], [(0.026, 0.02), (0.004, 0.004)], M[AE], n=8, subsurf=1)
        gem(objs, 'head_BrowBezel', (0.0, -0.405, 3.67), (0.08, 0.04, 0.105), M['GoldDark'])
        gem(objs, 'head_BrowGem', (0.0, -0.44, 3.67), (0.044, 0.03, 0.062), M['Glow'])
    else:
        loftz(objs, 'head_Helm', [(3.1, 0.25, 0.25, 0.0), (3.2, 0.31, 0.31, 0.0), (3.38, 0.325, 0.325, 0.005), (3.56, 0.305, 0.305, 0.008), (3.7, 0.23, 0.235, 0.012), (3.79, 0.12, 0.125, 0.015)], M[A], n=36, e=2.25, subsurf=2)
        sphere(objs, 'head_FaceVoid', (0.0, -0.20, 3.43), (0.22, 0.12, 0.125), M['Void'], segs=24, rings=14)
        for s2, tag in ((1, 'L'), (-1, 'R')):
            gem(objs, f'head_Eye{tag}', (s2 * 0.095, -0.292, 3.445), (0.06, 0.024, 0.024), M['GlowEye'], rot=(0, -s2 * 0.28, 0))
        tube(objs, 'head_BrowBar', [(-0.27, -0.265, 3.56), (-0.1, -0.312, 3.585), (0.1, -0.312, 3.585), (0.27, -0.265, 3.56)], [(0.04, 0.03), (0.052, 0.038), (0.052, 0.038), (0.04, 0.03)], M['Gold'], n=12, up=(0, 0, 1), subsurf=1)
        tube(objs, 'head_Nasal', [(0.0, -0.325, 3.56), (0.0, -0.335, 3.47), (0.0, -0.31, 3.38)], [(0.03, 0.022), (0.026, 0.02), (0.014, 0.012)], M[AE], n=10, subsurf=1)
        for s2, tag in ((1, 'L'), (-1, 'R')):
            tube(objs, f'head_Cheek{tag}', [(s2 * 0.285, -0.16, 3.56), (s2 * 0.305, -0.2, 3.42), (s2 * 0.26, -0.25, 3.28), (s2 * 0.2, -0.27, 3.2)], [(0.06, 0.085), (0.07, 0.095), (0.06, 0.08), (0.035, 0.045)], M[AE], n=12, subsurf=1)
            tube(objs, f'head_Tusk{tag}', [(s2 * 0.2, -0.27, 3.24), (s2 * 0.235, -0.32, 3.35), (s2 * 0.22, -0.34, 3.47)], [(0.042, 0.038), (0.03, 0.026), (0.004, 0.004)], M['Bone'], n=12, subsurf=1)
        # 9-spike crown with ember gems, tall centre
        band(objs, 'head_CrownRing', 0.30, 0.305, 0.042, 3.72, M['Gold'], yc=0.012)
        for i in range(9):
            a = i * 2 * math.pi / 9 + 0.2
            cx = math.cos(a) * 0.285; cy = 0.012 + math.sin(a) * 0.29
            h = 0.78 if i == 0 else 0.44 + (i % 3) * 0.14
            tube(objs, f'head_CrownSpike{i}', [(cx, cy, 3.74), (cx * 1.06, cy * 1.06, 3.74 + h * 0.55), (cx * 1.0, cy * 1.0, 3.74 + h)], [(0.08 if i == 0 else 0.064, 0.065 if i == 0 else 0.052), (0.045, 0.038), (0.005, 0.005)], M['Gold'] if i % 2 == 0 else M['GlowHot'], n=12, subsurf=1)
            gem(objs, f'head_CrownGem{i}', (cx * 1.12, cy * 1.12, 3.81 + h * 0.3), (0.032, 0.028, 0.05), M['GlowHot'], rot=(0, -a + math.pi / 2, 0))
        gem(objs, 'head_CrownHeart', (0.0, 0.02, 3.96), (0.1, 0.075, 0.2), M['Ember'] if False else M['GlowHot'])
        gem(objs, 'head_BrowBezel', (0.0, -0.30, 3.68), (0.085, 0.045, 0.105), M['GoldDark'])
        gem(objs, 'head_BrowGem', (0.0, -0.335, 3.68), (0.05, 0.035, 0.068), M['GlowHot'])
        for s2, tag in ((1, 'L'), (-1, 'R')):
            tube(objs, f'head_Horn{tag}', [(s2 * 0.27, 0.02, 3.62), (s2 * 0.5, 0.06, 3.74), (s2 * 0.64, 0.04, 3.96), (s2 * 0.56, -0.03, 4.14)], [(0.085, 0.078), (0.07, 0.062), (0.045, 0.04), (0.006, 0.006)], M['Bone'], n=16, subsurf=1)
            ring_around(objs, f'head_HornBand{tag}', (s2 * 0.37, 0.04, 3.68), (s2 * 0.8, 0.15, 0.45), 0.086, 0.02, M['Gold'], n=28, seg=8)
    # ------------------------------------------------------------------ arms
    # left (+X): shield arm
    tube(objs, 'WarmL_Arm', [(0.62, 0, 2.8), (0.72, -0.04, 2.68), (0.82, -0.08, 2.5), (0.86, -0.13, 2.36), (0.84, -0.3, 2.3), (0.8, -0.5, 2.25)],
         [(0.175, 0.18), (0.17, 0.175), (0.155, 0.16), (0.135, 0.14), (0.14, 0.145), (0.115, 0.12)], M[A], n=24, e=2.1, subsurf=1)
    tube(objs, 'forearmL_Bracer', [(0.86, -0.1, 2.38), (0.845, -0.2, 2.34), (0.83, -0.34, 2.29), (0.8, -0.5, 2.25)], [(0.158, 0.165), (0.162, 0.168), (0.15, 0.156), (0.128, 0.134)], M[A], n=24, e=2.25, subsurf=1)
    ring_around(objs, 'forearmL_BandA', (0.845, -0.2, 2.34), (-0.12, -0.8, -0.3), 0.164, 0.024, M['Gold'], n=36, seg=8)
    ring_around(objs, 'forearmL_BandB', (0.81, -0.44, 2.26), (-0.12, -0.8, -0.3), 0.138, 0.022, M['Gold'], n=36, seg=8)
    sphere(objs, 'handL_Fist', (0.77, -0.58, 2.23), (0.11, 0.125, 0.14), M[A], segs=22, rings=12)
    # right (-X): sword arm
    tube(objs, 'WarmR_Arm', [(-0.62, 0, 2.8), (-0.72, 0.0, 2.68), (-0.82, 0.01, 2.5), (-0.86, 0.02, 2.36), (-0.88, -0.14, 2.3), (-0.92, -0.36, 2.22)],
         [(0.175, 0.18), (0.17, 0.175), (0.155, 0.16), (0.135, 0.14), (0.14, 0.145), (0.115, 0.12)], M[A], n=24, e=2.1, subsurf=1)
    tube(objs, 'forearmR_Bracer', [(-0.86, 0.0, 2.38), (-0.885, -0.1, 2.33), (-0.905, -0.24, 2.27), (-0.92, -0.36, 2.22)], [(0.158, 0.165), (0.162, 0.168), (0.15, 0.156), (0.128, 0.134)], M[A], n=24, e=2.25, subsurf=1)
    ring_around(objs, 'forearmR_BandA', (-0.885, -0.1, 2.33), (0.12, -0.8, -0.34), 0.164, 0.024, M['Gold'], n=36, seg=8)
    ring_around(objs, 'forearmR_BandB', (-0.915, -0.32, 2.24), (0.12, -0.8, -0.34), 0.138, 0.022, M['Gold'], n=36, seg=8)
    sphere(objs, 'handR_Fist', (-0.93, -0.44, 2.18), (0.11, 0.12, 0.135), M[A], segs=22, rings=12)
    # ------------------------------------------------------------------ sword (right hand)
    st = len(objs)
    loftz(objs, 'tmp_Grip', [(-0.2, 0.04, 0.04), (-0.06, 0.047, 0.047), (0.08, 0.045, 0.045), (0.16, 0.04, 0.04)], M['Leather'], n=18, subsurf=1)
    for z in (-0.14, 0.0, 0.1):
        band(objs, f'tmp_GripBand{z}', 0.049, 0.049, 0.012, z, M['Gold'], n=32, seg=8)
    gem(objs, 'tmp_Pommel', (0, 0, -0.28), (0.085, 0.065, 0.115), M['Gold'])
    gem(objs, 'tmp_PommelGemF', (0, -0.05, -0.28), (0.042, 0.03, 0.07), M['Glow'])
    gem(objs, 'tmp_PommelGemB', (0, 0.05, -0.28), (0.042, 0.03, 0.07), M['Glow'])
    loftz(objs, 'tmp_GuardCore', [(0.15, 0.065, 0.06), (0.18, 0.11, 0.085), (0.21, 0.10, 0.08), (0.24, 0.085, 0.07), (0.26, 0.095, 0.065)], M['Gold'], n=24, e=2.2, subsurf=1)
    for s in (-1, 1):
        tube(objs, f'tmp_Wing{s}', [(s * 0.08, 0, 0.19), (s * 0.19, 0.01, 0.2), (s * 0.32, 0.03, 0.26), (s * 0.41, 0.05, 0.37), (s * 0.46, 0.07, 0.5)], [(0.06, 0.052), (0.064, 0.046), (0.052, 0.036), (0.032, 0.022), (0.006, 0.006)], M['Gold'], n=16, subsurf=1)
    gem(objs, 'tmp_GuardBezel', (0, -0.075, 0.2), (0.105, 0.04, 0.115), M['GoldDark'])
    gem(objs, 'tmp_GuardGem', (0, -0.098, 0.2), (0.056, 0.042, 0.07), M['Glow'])
    # blade
    N = 22
    brings = []
    for i in range(N + 1):
        t = i / N
        z = 0.255 + 2.85 * t
        x = 0.16 * (t ** 1.9)
        rx = 0.18 * (0.86 + 0.30 * math.sin(t * math.pi * 0.85)) * (1 - t ** 2.4) + 0.01
        ry = 0.045 * (1 - 0.72 * t) + 0.007
        brings.append(HP.ring_xy(z, rx, ry, 22, 1.45, xc=x))
    blade = HP.loft('tmp_Blade', brings, M['Blade'], subsurf=1); objs.append(blade)
    fpts = [(0.16 * (t ** 1.9), -(0.045 * (1 - 0.72 * t) + 0.007) * 0.78 - 0.006, 0.255 + 2.85 * t) for t in [0.03 + 0.6 * k / 12 for k in range(13)]]
    tube(objs, 'tmp_Fuller', fpts, [0.02] * len(fpts), M['GlowHot'] if not warden else M['Glow'], n=10, up=(0, 1, 0), subsurf=1)
    for k in range(4):
        t = 0.12 + k * 0.11
        gem(objs, f'tmp_Rune{k}', (0.16 * t ** 1.9, -0.042 * (1 - 0.6 * t) - 0.012, 0.255 + 2.85 * t), (0.03, 0.02, 0.055), M['Glow'] if not warden else M['GlowEye'])
    loftz(objs, 'tmp_BladeCollar', [(0.25, 0.215, 0.065), (0.32, 0.225, 0.062), (0.42, 0.2, 0.056)], M['Gold'], n=24, e=2.2, subsurf=1)
    d_sw = (-0.36, -0.2, 0.91) if warden else (-0.34, -0.22, 0.915)
    Mm = EP.mat_xyz((-0.93, -0.45, 2.18), d_sw, up_hint=(0, -1, 0))
    EP.transform_new(objs, st, Mm)
    for ob in objs[st:]: ob.name = 'handR_Sword_' + ob.name[4:]
    # ------------------------------------------------------------------ shield (Warden only)
    if warden:
        st = len(objs)
        su, sv = 16, 26
        def sh_fn(u, v):
            z = 2.4 - 2.38 * v
            taper = 1.0 - 0.78 * max(0.0, (v - 0.5) / 0.5) ** 1.55
            crown = 0.9 + 0.1 * min(1.0, v / 0.16)
            w = 0.68 * taper * crown
            x = u * w
            y = -0.12 * (1 - u * u) * (0.82 + 0.18 * math.sin(v * math.pi)) - 0.02 - 0.10 * math.sin(v * math.pi)
            return (x, y, z)
        grid(objs, 'tmp_ShieldFace', su, sv, sh_fn, M[A], M['Gold'], border=1, thick=0.07, subsurf=1)
        # gold frame sides + top bar
        tube(objs, 'tmp_FrameTop', [(-0.6, -0.045, 2.4), (0.0, -0.13, 2.43), (0.6, -0.045, 2.4)], [(0.075, 0.06), (0.09, 0.07), (0.075, 0.06)], M['Gold'], n=14, up=(0, 0, 1), subsurf=1)
        for s in (-1, 1):
            tube(objs, f'tmp_FrameSide{s}', [(s * 0.58, -0.05, 2.38), (s * 0.66, -0.075, 1.95), (s * 0.63, -0.10, 1.45), (s * 0.5, -0.10, 1.05), (s * 0.3, -0.07, 0.62), (s * 0.05, -0.02, 0.22)], [(0.07, 0.055)] * 6, M['Gold'], n=14, subsurf=1)
        # central gold diamond + gem
        gem(objs, 'tmp_Bezel', (0.0, -0.238, 1.62), (0.30, 0.09, 0.40), M['Gold'])
        gem(objs, 'tmp_Gem', (0.0, -0.29, 1.62), (0.185, 0.075, 0.26), M['Glow'])
        ring_xz(objs, 'tmp_GemRing', (0.0, -0.27, 1.62), 0.34, 0.045, M['GoldDark'], sx=0.82)
        # filigree scrolls
        for s in (-1, 1):
            tube(objs, f'tmp_ScrollA{s}', [(s * 0.12, -0.21, 1.98), (s * 0.3, -0.2, 2.06), (s * 0.44, -0.17, 2.0), (s * 0.46, -0.16, 1.88), (s * 0.38, -0.17, 1.83)], [(0.04, 0.036), (0.038, 0.034), (0.034, 0.03), (0.03, 0.026), (0.02, 0.018)], M['Gold'], n=10, subsurf=1)
            tube(objs, f'tmp_ScrollB{s}', [(s * 0.14, -0.22, 1.3), (s * 0.32, -0.2, 1.22), (s * 0.44, -0.16, 1.27), (s * 0.42, -0.16, 1.38), (s * 0.33, -0.17, 1.4)], [(0.04, 0.036), (0.036, 0.032), (0.032, 0.028), (0.026, 0.024), (0.016, 0.016)], M['Gold'], n=10, subsurf=1)
            # side spikes
            tube(objs, f'tmp_SideSpike{s}', [(s * 0.62, -0.06, 2.02), (s * 0.78, -0.03, 2.0), (s * 0.9, 0.0, 1.94)], [(0.085, 0.075), (0.06, 0.05), (0.006, 0.006)], M['Bone'], n=12, subsurf=1)
        # top crest
        gem(objs, 'tmp_CrestA', (0.0, -0.06, 2.52), (0.085, 0.06, 0.16), M['Gold'])
        gem(objs, 'tmp_CrestGem', (0.0, -0.11, 2.54), (0.04, 0.03, 0.075), M['Glow'])
        for s in (-1, 1):
            tube(objs, f'tmp_CrestHorn{s}', [(s * 0.22, -0.06, 2.42), (s * 0.34, -0.05, 2.56), (s * 0.4, -0.04, 2.72)], [(0.055, 0.05), (0.036, 0.032), (0.005, 0.005)], M['Gold'], n=12, subsurf=1)
        Ms = Matrix.Translation(Vector((0.93, -0.66, 0.86))) @ Matrix.Diagonal(Vector((1.14, 1.0, 1.26, 1.0)))
        EP.transform_new(objs, st, Ms)
        for ob in objs[st:]: ob.name = 'forearmL_Shield_' + ob.name[4:]
    objs = [o for o in objs if o is not None]
    meta = dict(name=kind, bones=heavy_bones(), weight=EP.make_wf(heavy_wf), target_tris=36000, scale=1.06, mats_main=[A])
    return objs, meta

def build_warden():
    return build_heavy('warden')

def build_regent():
    return build_heavy('regent')

# =========================================================================== CHORISTER
def build_chorister():
    M = EP.palette({
        'Robe': ((0.075, 0.09, 0.25), 0.0, 0.86),
        'RobeEdge': ((0.14, 0.17, 0.44), 0.0, 0.82),
        'RobeInner': ((0.04, 0.048, 0.14), 0.0, 0.9),
        'Gold': ((0.9, 0.72, 0.36), 0.95, 0.25),
        'GoldDark': ((0.5, 0.38, 0.2), 0.95, 0.36),
        'Star': ((1.0, 0.95, 0.8), 0.2, 0.35, (0.95, 0.88, 0.68), 7.5),
        'Glow': ((0.5, 0.4, 1.0), 0.15, 0.3, (0.42, 0.34, 1.0), 9.5),
        'GlowEye': ((0.82, 0.76, 1.0), 0.1, 0.25, (0.7, 0.64, 1.0), 16.0),
        'Bone': ((0.86, 0.84, 0.82), 0.1, 0.45),
        'Void': ((0.006, 0.005, 0.014), 0.0, 0.95),
        'Veil': ((0.58, 0.66, 1.0), 0.05, 0.35, (0.3, 0.35, 0.7), 0.4),
    })
    M['Veil'] = HP.make_mat('Veil', (0.58, 0.66, 1.0), metallic=0.05, roughness=0.35, emission=(0.3, 0.35, 0.7), emission_strength=0.4, alpha=0.2)
    objs = []
    # ---------------------------------------------------------------- robe
    base_rows = [(0.55, 1.28, 0.98, 0.02), (0.8, 1.2, 0.92, 0.02), (1.1, 1.08, 0.84, 0.015), (1.45, 0.94, 0.74, 0.01), (1.8, 0.78, 0.62, 0.005), (2.1, 0.64, 0.52, 0.0), (2.4, 0.52, 0.43, 0.0), (2.66, 0.44, 0.37, 0.0), (2.86, 0.5, 0.37, 0.0), (3.0, 0.42, 0.32, 0.0), (3.08, 0.26, 0.26, 0.0)]
    def row_at(z):
        if z <= base_rows[0][0]: return base_rows[0][1:]
        for i in range(len(base_rows) - 1):
            z0, z1 = base_rows[i][0], base_rows[i + 1][0]
            if z <= z1:
                t = (z - z0) / (z1 - z0)
                return tuple(base_rows[i][k] + (base_rows[i + 1][k] - base_rows[i][k]) * t for k in (1, 2, 3))
        return base_rows[-1][1:]
    def robe_pt(z, th, infl=1.0):
        rx, ry, yc = row_at(z)
        w = max(0.0, min(1.0, (2.7 - z) / 2.0))
        f = 1.0 + 0.055 * math.sin(7 * th + 2.2 * z) * w + 0.02 * math.sin(13 * th - 1.5 * z) * w
        return Vector((rx * f * infl * math.sin(th), yc + ry * f * infl * math.cos(th), z))
    nseg = 56
    zs = [0.55 + (3.08 - 0.55) * i / 14 for i in range(15)]
    rings = [[robe_pt(z, 2 * math.pi * j / nseg) for j in range(nseg)] for z in zs]
    robe = HP.loft('Wrobe_Robe', rings, M['Robe'], cap_start=False, cap_end=True, subsurf=2); objs.append(robe)
    # hem bands + waist gold rope
    band(objs, 'Wrobe_Hem', 1.30, 1.0, 0.04, 0.575, M['Gold'], yc=0.02, n=80, seg=12)
    band(objs, 'Wrobe_Hem2', 1.24, 0.95, 0.024, 0.74, M['GoldDark'], yc=0.02, n=80, seg=10)
    band(objs, 'Wrobe_Waist', 0.62, 0.51, 0.045, 2.07, M['Gold'], n=72, seg=12)
    gem(objs, 'Wrobe_WaistGem', (0.0, -0.545, 2.07), (0.12, 0.06, 0.155), M['Gold'])
    gem(objs, 'Wrobe_WaistGemCore', (0.0, -0.585, 2.07), (0.06, 0.045, 0.085), M['Glow'])
    # hanging gold stole strips down the front
    for s in (-1, 1):
        tube(objs, f'Wrobe_Stole{s}', [(s * 0.2, -0.50, 2.0), (s * 0.28, -0.72, 1.65), (s * 0.33, -0.86, 1.25), (s * 0.36, -0.9, 0.95)], [(0.05, 0.02), (0.055, 0.02), (0.055, 0.02), (0.04, 0.018)], M['GoldDark'], n=12, up=(s * 0.4, -1, 0), subsurf=1)
    # constellation stars scattered on the robe (front + sides + back)
    import random
    rnd = random.Random(7)
    for i in range(34):
        z = rnd.uniform(0.85, 2.62); th = rnd.uniform(0, 2 * math.pi)
        pos = robe_pt(z, th, 1.02)
        sz = rnd.uniform(0.03, 0.065)
        gem(objs, f'Wrobe_Star{i}', pos, (sz, sz * 0.8, sz * 1.5), M['Star'] if i % 4 else M['Glow'], rot=(0, 0, rnd.uniform(-0.6, 0.6)))
    # translucent over-veil
    veil_rows = [(1.35, 1.0, 0.78), (1.8, 0.86, 0.68), (2.3, 0.68, 0.55), (2.85, 0.56, 0.43)]
    vrings = [[Vector((rx * math.sin(2 * math.pi * j / 44), 0.0 + ry * math.cos(2 * math.pi * j / 44), z)) for j in range(44)] for z, rx, ry in veil_rows]
    veil = HP.loft('Wrobe_Veil', vrings, M['Veil'], cap_start=False, cap_end=False, subsurf=1); objs.append(veil)
    # tattered hem shards
    for i in range(10):
        th = 2 * math.pi * i / 10 + 0.2
        rx, ry, yc = row_at(0.6)
        x = rx * math.sin(th); y = yc + ry * math.cos(th)
        tube(objs, f'hips_Hem{i}', [(x, y, 0.66), (x * 1.03, y * 1.03, 0.42), (x * 1.0, y * 1.0, 0.26)], [(0.14, 0.03), (0.09, 0.024), (0.005, 0.005)], M['RobeEdge'] if i % 2 else M['Robe'], n=12, up=(x, y, 0), subsurf=1)
    # ---------------------------------------------------------------- shoulders + sleeves + hands
    for s, tag in ((1, 'L'), (-1, 'R')):
        # shoulder cloud roll
        sphere(objs, f'shoulder{tag}_Roll', (s * 0.44, 0.0, 2.83), (0.27, 0.25, 0.22), M['Robe'], segs=22, rings=12)
        shell(objs, f'shoulder{tag}_Cap', (s * 0.46, 0.0, 2.86), (0.27, 0.25, 0.2), 1.9, (0.05, s * 0.42, 0), M['RobeEdge'], thick=0.024, segs=28, rows=8)
        rim(objs, f'shoulder{tag}_CapRim', (s * 0.46, 0.0, 2.86), (0.27, 0.25, 0.2), 1.9, (0.05, s * 0.42, 0), 0.026, M['Gold'])
        tube(objs, f'Warm{tag}_Sleeve', [(s * 0.44, 0.0, 2.82), (s * 0.6, -0.08, 2.66), (s * 0.68, -0.18, 2.55), (s * 0.56, -0.4, 2.54), (s * 0.42, -0.56, 2.58)],
             [(0.17, 0.16), (0.19, 0.175), (0.22, 0.2), (0.25, 0.215), (0.17, 0.15)], M['Robe'], n=24, subsurf=1)
        ring_around(objs, f'Warm{tag}_Cuff', (s * 0.44, -0.54, 2.575), (-s * 0.6, -0.55, -0.1), 0.175, 0.024, M['Gold'], n=36, seg=8)
        sphere(objs, f'hand{tag}_Palm', (s * 0.36, -0.63, 2.6), (0.075, 0.10, 0.065), M['Bone'], segs=18, rings=10, rot=(0, 0, s * 0.5))
        for k in (-1, 0, 1):
            tube(objs, f'hand{tag}_Finger{k}', [(s * 0.36 + k * 0.03, -0.68, 2.61), (s * 0.35 + k * 0.04, -0.75, 2.6), (s * 0.34 + k * 0.045, -0.79, 2.57)], [(0.02, 0.018), (0.015, 0.013), (0.003, 0.003)], M['Bone'], n=8, subsurf=1)
    # ---------------------------------------------------------------- collar fan behind head
    for i in range(9):
        th = math.pi + (i - 4) * 0.3
        bx = 0.42 * math.sin(th); by = 0.02 + 0.32 * math.cos(th)
        h = 0.85 - abs(i - 4) * 0.075
        tube(objs, f'chest_Collar{i}', [(bx, by, 2.95), (bx * 1.28, by + 0.1, 3.12), (bx * 1.6, by + 0.22, 3.02 + h)], [(0.085, 0.03), (0.06, 0.022), (0.004, 0.004)], M['RobeEdge'] if i % 2 else M['Robe'], n=14, up=(math.sin(th), math.cos(th), 0.3), subsurf=1)
        gem(objs, f'chest_CollarGem{i}', (bx * 1.55, by + 0.2, 3.06 + h * 0.82), (0.032, 0.026, 0.06), M['Gold'] if i % 2 else M['Star'])
    band(objs, 'chest_CollarBand', 0.43, 0.33, 0.035, 3.02, M['Gold'], yc=0.0)
    # ---------------------------------------------------------------- head, hood, crown
    ctrl = [(3.02, 0.47, 0.41, 0.02, 1.15), (3.12, 0.34, 0.32, 0.02, 0.96), (3.25, 0.28, 0.29, 0.02, 0.88), (3.4, 0.262, 0.276, 0.02, 0.88), (3.52, 0.25, 0.266, 0.03, 0.95), (3.62, 0.225, 0.245, 0.05, 1.0), (3.7, 0.175, 0.205, 0.08, 0.2), (3.79, 0.11, 0.16, 0.11, 0.0), (3.87, 0.04, 0.08, 0.145, 0.0)]
    EP.make_hood(objs, 'head_Hood', ctrl, M['Robe'], M['RobeInner'], thick=0.022, nrows=24, nseg=56, fold_amp=0.04, wave_amp=0.035)
    # gold brow circlet
    dpts = []
    for k in range(21):
        th = math.pi + (k / 20 * 2 - 1) * 1.12; z = 3.585
        dpts.append(Vector((0.245 * 1.04 * math.sin(th), 0.05 + 0.255 * 1.04 * math.cos(th), z)))
    tube(objs, 'head_Diadem', dpts, [0.028] * len(dpts), M['Gold'], n=10, subsurf=1)
    gem(objs, 'head_DiademBezel', (0.0, -0.235, 3.62), (0.085, 0.04, 0.115), M['GoldDark'])
    gem(objs, 'head_DiademGem', (0.0, -0.262, 3.62), (0.05, 0.03, 0.075), M['Glow'])
    sphere(objs, 'head_Void', (0.0, 0.02, 3.34), (0.215, 0.235, 0.27), M['Void'], segs=28, rings=16)
    for s, tag in ((1, 'L'), (-1, 'R')):
        gem(objs, f'head_Eye{tag}', (s * 0.095, -0.20, 3.365), (0.072, 0.026, 0.028), M['GlowEye'], rot=(0, -s * 0.3, 0))
        # side gold horns / lappets
        tube(objs, f'head_SideHorn{tag}', [(s * 0.25, 0.02, 3.5), (s * 0.4, 0.04, 3.66), (s * 0.47, 0.02, 3.86), (s * 0.42, -0.03, 4.0)], [(0.06, 0.055), (0.05, 0.044), (0.032, 0.028), (0.005, 0.005)], M['Gold'], n=14, subsurf=1)
    # miter crown
    band(objs, 'head_MiterBand', 0.215, 0.22, 0.04, 3.74, M['Gold'], yc=0.035)
    tube(objs, 'head_MiterSpike', [(0.0, 0.03, 3.76), (0.0, 0.03, 3.98), (0.0, 0.05, 4.2), (0.0, 0.08, 4.38)], [(0.09, 0.05), (0.07, 0.04), (0.045, 0.028), (0.005, 0.005)], M['Gold'], n=14, up=(0, 1, 0), subsurf=1)
    for s, tag in ((1, 'L'), (-1, 'R')):
        tube(objs, f'head_MiterProng{tag}', [(s * 0.16, 0.02, 3.76), (s * 0.24, 0.01, 3.9), (s * 0.27, 0.0, 4.06)], [(0.04, 0.034), (0.028, 0.022), (0.004, 0.004)], M['Gold'], n=12, subsurf=1)
    # ---------------------------------------------------------------- halo (behind, facing -Y)
    hc = (0.0, 0.64, 3.42)
    ring_xz(objs, 'halo_Ring1', hc, 1.16, 0.048, M['Gold'], n=72, seg=12)
    ring_xz(objs, 'halo_Ring2', hc, 0.84, 0.03, M['Star'], n=64, seg=10)
    ring_xz(objs, 'halo_Ring3', hc, 1.46, 0.026, M['GoldDark'], n=84, seg=10)
    for i in range(14):
        a = i * 2 * math.pi / 14 + 0.22
        gem(objs, f'halo_Spike{i}', (math.cos(a) * 1.33, 0.64, 3.42 + math.sin(a) * 1.33), (0.04, 0.032, 0.13), M['Gold'] if i % 2 == 0 else M['Star'], rot=(0, math.pi / 2 - a, 0))
    for i in range(8):
        a = i * 2 * math.pi / 8 + 0.1
        gem(objs, f'halo_Dot{i}', (math.cos(a) * 1.0, 0.64, 3.42 + math.sin(a) * 1.0), (0.035, 0.03, 0.06), M['Glow'], rot=(0, math.pi / 2 - a, 0))
    # ---------------------------------------------------------------- focus orb
    fc = (0.0, -0.80, 2.74)
    sphere(objs, 'focus_Core', fc, (0.17, 0.17, 0.17), M['Glow'], segs=26, rings=16)
    ring_xz(objs, 'focus_RingA', fc, 0.25, 0.024, M['Gold'])
    ring_around(objs, 'focus_RingB', fc, (0.35, 1.0, 0.3), 0.27, 0.02, M['Star'])
    ring_around(objs, 'focus_RingC', fc, (0.9, -0.35, 0.3), 0.29, 0.018, M['GoldDark'])
    for k in range(4):
        a = k * math.pi / 2 + 0.6
        gem(objs, f'focus_Shard{k}', (math.cos(a) * 0.38, -0.8 + math.sin(a) * 0.06, 2.74 + math.sin(a) * 0.38), (0.06, 0.045, 0.11), M['GlowEye'] if k % 2 else M['Star'], rot=(a, a * 0.7, 0))
    # ---------------------------------------------------------------- hymn stones
    for k in range(8):
        a = k * 2 * math.pi / 8 + 0.4
        R = 1.25 + 0.18 * (k % 2)
        gem(objs, f'stones_Stone{k}', (math.cos(a) * R, 0.28 + math.sin(a) * R * 0.72, 2.55 + 0.32 * math.sin(a * 2 + 0.5)), (0.085, 0.07, 0.165), M['Glow'] if k % 3 == 0 else (M['Gold'] if k % 3 == 1 else M['Star']), rot=(0.3, a * 1.7, 0.2))

    bones = [
        ('root', (0, 0, 0), (0, 0.35, 0), None, False), ('hips', (0, 0, 0.9), (0, 0, 1.55), 'root', False),
        ('spine', (0, 0, 1.55), (0, 0, 2.2), 'hips', True), ('chest', (0, 0, 2.2), (0, 0, 2.88), 'spine', True),
        ('neck', (0, 0, 2.88), (0, 0, 3.05), 'chest', True), ('head', (0, 0, 3.05), (0, 0, 3.8), 'neck', True),
        ('shoulder.L', (0.12, 0, 2.84), (0.44, 0, 2.83), 'chest', False),
        ('upper_arm.L', (0.44, 0, 2.82), (0.68, -0.18, 2.55), 'shoulder.L', True),
        ('forearm.L', (0.68, -0.18, 2.55), (0.42, -0.56, 2.58), 'upper_arm.L', True),
        ('hand.L', (0.42, -0.56, 2.58), (0.32, -0.76, 2.58), 'forearm.L', True),
        ('shoulder.R', (-0.12, 0, 2.84), (-0.44, 0, 2.83), 'chest', False),
        ('upper_arm.R', (-0.44, 0, 2.82), (-0.68, -0.18, 2.55), 'shoulder.R', True),
        ('forearm.R', (-0.68, -0.18, 2.55), (-0.42, -0.56, 2.58), 'upper_arm.R', True),
        ('hand.R', (-0.42, -0.56, 2.58), (-0.32, -0.76, 2.58), 'forearm.R', True),
        ('halo', (0.0, 0.64, 3.42), (0.0, 0.64, 4.3), 'chest', False),
        ('focus', (0.0, -0.8, 2.74), (0.0, -0.8, 2.95), 'chest', False),
        ('stones', (0.0, 0.2, 2.6), (0.0, 0.2, 3.2), 'chest', False),
    ]
    def special(name, co):
        z = co.z
        if name.startswith('Wrobe_'):
            t = EP.smoothstep(1.8, 2.5, z); h = EP.smoothstep(1.65, 1.05, z); s = max(0.0, 1 - t - h)
            return [('hips', h), ('spine', s), ('chest', t)]
        if name.startswith('WarmL_'):
            return [('upper_arm.L', 1.0)] if co.y > -0.22 else [('forearm.L', 1.0)]
        if name.startswith('WarmR_'):
            return [('upper_arm.R', 1.0)] if co.y > -0.22 else [('forearm.R', 1.0)]
        if name.startswith('handL_'): return [('hand.L', 1.0)]
        if name.startswith('handR_'): return [('hand.R', 1.0)]
        return None
    return objs, dict(name='chorister', bones=bones, weight=EP.make_wf(special), target_tris=36000, scale=1.0, mats_main=['Robe'])

BUILDERS = {'warden': build_warden, 'chorister': build_chorister, 'regent': build_regent}
