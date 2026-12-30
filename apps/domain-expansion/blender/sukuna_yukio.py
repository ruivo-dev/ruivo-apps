"""Rig, pose and face-rig the Heian Sukuna GLB for Malevolent Shrine.

Source asset: "Ryomen Sukuna from Jujutsu Kaisen" by Ainef (Sketchfab), CC BY 4.0.
The source is a static A/T-pose model with 15 mesh parts and no skeleton. This
script:
  1. joins the parts into one skinned mesh,
  2. builds a temporary humanoid armature with custom distance-based weights
     (decal/outline shells copy weights from the underlying body so they never
     tear through the kimono; face/hair stay rigid to the head),
  3. adds an articulated hand rig (thumb + 3 phalanges per finger on both hands)
     and poses the Enmaten / Malevolent Shrine seal: palms pressed together in
     front of the face with the fingertips converging at the nose bridge,
     middle + ring fingers extended and pressed together, index and pinky
     fingers folded with their second knuckles meeting near the centreline, and
     thumbs tucked down along the palms,
  4. bakes that pose and re-rigs the deformed mesh to a small 5-bone spine rig
     (Hips, Spine, Chest, Neck, Head) that the web app layers breathing and
     aim-tracking onto,
  5. authors four facial morph targets (blink, brow_angry, brow_raise, jaw_open)
     from the separated eyelid/eyebrow/jaw islands of the face mesh so the cast
     can act (eyes closed -> burning glare, furrowed brows, speaking jaw),
  6. scales the result to metres and exports assets/sukuna_yukio.glb.

Usage (Blender 5.x):
  blender -b --factory-startup --python apps/domain-expansion/blender/sukuna_yukio.py -- \
      /path/to/ryomen_sukuna_from_jujutsu_kaisen.glb [output.glb]

Set PREVIEW=1 (and optionally PREVIEW_DIR=/some/dir) to render check views of
the posed rig with EEVEE before export; DIAG=1 prints bone diagnostics.
"""
import bpy
import math
import os
import sys
import tempfile
from mathutils import kdtree, Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if not argv:
    raise SystemExit('Pass the source Sukuna GLB path after --')
SRC = os.path.abspath(os.path.expanduser(argv[0]))
APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.abspath(os.path.expanduser(argv[1])) if len(argv) > 1 else os.path.join(APP_DIR, 'assets', 'sukuna_yukio.glb')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in meshes:
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
mesh = bpy.context.view_layer.objects.active
mesh.name = 'SukunaYukio'
for o in list(bpy.context.scene.objects):
    if o.type == 'EMPTY':
        bpy.data.objects.remove(o, do_unlink=True)


# ---------------------------------------------------------------- temporary full-body armature
def seg_dist(p, a, b):
    ab = b - a
    l2 = ab.length_squared
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2)) if l2 > 1e-9 else 0.0
    return (p - (a + ab * t)).length


def add_bone(edit_bones, name, head, tail, parent=None, connect=False, deform=True):
    b = edit_bones.new(name)
    b.head = Vector(head)
    b.tail = Vector(tail)
    b.use_deform = deform
    if parent:
        b.parent = edit_bones[parent]
        b.use_connect = connect
    return b


bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
arm = bpy.context.view_layer.objects.active
arm.name = 'TempRig'
arm.data.name = 'TempRig'
eb = arm.data.edit_bones
for b in list(eb):
    eb.remove(b)
add_bone(eb, 'Root', (0, 0, 0), (0, 0, 12), deform=False)
add_bone(eb, 'Hips', (0, 0, 88), (0, 0, 102), 'Root')
add_bone(eb, 'Spine', (0, 0, 102), (0, 0, 121), 'Hips', True)
add_bone(eb, 'Chest', (0, 0, 121), (0, 0, 144), 'Spine', True)
add_bone(eb, 'Neck', (0, 0, 144), (0, 0, 153), 'Chest', True)
add_bone(eb, 'Head', (0, 0, 153), (0, 0, 172), 'Neck', True)
FINGER_CHAINS = {
    'Thumb': [(54.6, -2.6, 96.0), (56.4, -4.8, 90.6), (57.6, -6.4, 86.3)],
    'Index': [(58.9, -1.95, 94.3), (64.6, -1.85, 90.4), (68.3, -1.60, 87.5), (71.3, -1.32, 85.5)],
    'Middle': [(59.0, 0.75, 94.9), (64.8, 0.65, 90.9), (68.4, 0.80, 87.7), (71.6, 1.27, 85.4)],
    'Ring': [(59.0, 3.78, 94.9), (64.8, 3.62, 90.8), (68.3, 3.95, 87.8), (71.3, 4.07, 85.7)],
    'Pinky': [(58.9, 6.7, 94.1), (63.2, 6.6, 91.4), (66.0, 6.6, 89.0), (68.7, 6.6, 87.4)],
}
for s, n in ((1, 'L'), (-1, 'R')):
    add_bone(eb, f'Shoulder.{n}', (s * 4, 0, 143), (s * 15, 0, 143), 'Chest')
    add_bone(eb, f'UpperArm.{n}', (s * 15, 0, 143), (s * 38, 1, 116), f'Shoulder.{n}', True)
    add_bone(eb, f'LowerArm.{n}', (s * 38, 1, 116), (s * 54, 1, 98), f'UpperArm.{n}', True)
    add_bone(eb, f'Hand.{n}', (s * 54, 1, 98), (s * 68, 1, 88), f'LowerArm.{n}', True)
    for fname, fpts in FINGER_CHAINS.items():
        prev = f'Hand.{n}'
        for k in range(len(fpts) - 1):
            a, b = fpts[k], fpts[k + 1]
            bn = f'{fname}{k + 1}.{n}'
            add_bone(eb, bn, (s * a[0], a[1], a[2]), (s * b[0], b[1], b[2]), prev, k > 0)
            prev = bn
    add_bone(eb, f'UpperLeg.{n}', (s * 8, 0, 86), (s * 9, 0, 46), 'Hips')
    add_bone(eb, f'LowerLeg.{n}', (s * 9, 0, 46), (s * 10, 0, 9), f'UpperLeg.{n}', True)
    add_bone(eb, f'Foot.{n}', (s * 10, 0, 9), (s * 10, -18, 3), f'LowerLeg.{n}', True)
bpy.ops.object.mode_set(mode='OBJECT')
# finger bones are deform helpers for the pose bake; mark them explicitly (use_deform already True)

# ---------------------------------------------------------------- custom skin weights (rest pose)
me = mesh.data
FINGER_PREFIX = ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')
bones = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones if b.use_deform]
bones_body = [(n, a, b) for n, a, b in bones if not n.startswith(FINGER_PREFIX)]

raw = []
for v in me.vertices:
    p = v.co
    ds = []
    for name, a, b in bones_body:
        boost = 1.0
        if name.startswith(('UpperArm', 'LowerArm', 'Hand')):
            boost = 1.25
        if name.startswith('Shoulder'):
            boost = 0.9
        if name.startswith(('UpperLeg', 'LowerLeg', 'Foot')):
            boost = 0.8
        ds.append((boost / (seg_dist(p, a, b) + 2.2) ** 4.2, name))
    ds.sort(reverse=True)
    top = ds[:4]
    sm = sum(w for w, _ in top)
    raw.append([(n, w / sm) for w, n in top])

# smooth the weights across mesh edges to soften joint seams
adj = [[] for _ in me.vertices]
for e in me.edges:
    a, b = e.vertices
    adj[a].append(b)
    adj[b].append(a)
for _ in range(2):
    new = []
    for i, ws in enumerate(raw):
        acc = {}
        for n, w in ws:
            acc[n] = acc.get(n, 0.0) + w * 0.55
        nb = adj[i]
        if nb:
            f = 0.45 / len(nb)
            for j in nb:
                for n, w in raw[j]:
                    acc[n] = acc.get(n, 0.0) + w * f
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
        sm = sum(w for _, w in top)
        new.append([(n, w / sm) for n, w in top])
    raw = new

# material tags per vertex: face parts stay rigid to Head, decals/outline shells copy body weights
vmat = {}
for poly in me.polygons:
    mn = me.materials[poly.material_index].name if me.materials and poly.material_index < len(me.materials) else ''
    for vi in poly.vertices:
        vmat.setdefault(vi, set()).add(mn)


def has(v, keys):
    return any(any(k in m for k in keys) for m in vmat.get(v, ()))


HEADM = ('Face', 'Eyes', 'Iris', 'Hair', 'DecayDecal', 'Toonline')
for i in range(len(raw)):
    if has(i, HEADM):
        raw[i] = [('Head', 1.0)]

# ---- articulated finger weights (palm + fingers of the Skin mesh, both hands)
F0 = Vector((0.813, 0.0, -0.581)).normalized()
D0 = Vector((0.581, 0.0, 0.813)).normalized()
WRIST0 = Vector((53.0, 1.0, 98.0))


def smooth01(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def polyline_param(q, pts):
    """closest point on a polyline: (distance, arc-length, seg length)"""
    best = None
    arc = 0.0
    for k in range(len(pts) - 1):
        a, b = pts[k], pts[k + 1]
        ab = b - a
        l = ab.length
        t = max(0.0, min(1.0, (q - a).dot(ab) / (l * l)))
        d = (q - (a + ab * t)).length
        s = arc + t * l
        if best is None or d < best[0]:
            best = (d, s, l)
        arc += l
    return best


def hand_weights(p, side):
    q = Vector((abs(p.x), p.y, p.z))
    u = (q - WRIST0).dot(F0)
    best = None
    for fname, fpts in FINGER_CHAINS.items():
        pts = [Vector((a[0], a[1], a[2])) for a in fpts]
        d, s, l = polyline_param(q, pts)
        base_u = (pts[0] - WRIST0).dot(F0)
        score = d + max(0.0, base_u - u) * 0.9
        if best is None or score < best[0]:
            best = (score, fname, s)
    _, fname, s = best
    hand = f'Hand.{side}'
    if fname == 'Thumb':
        t_hand = smooth01(s / 2.0)
        L1 = (Vector(FINGER_CHAINS['Thumb'][1]) - Vector(FINGER_CHAINS['Thumb'][0])).length
        b = smooth01((s - L1 + 1.1) / 2.2)
        w = {hand: 1.0 - t_hand, f'Thumb1.{side}': t_hand * (1.0 - b), f'Thumb2.{side}': t_hand * b}
    else:
        t_hand = smooth01((u - 5.7) / 1.9)
        pts = [Vector((a[0], a[1], a[2])) for a in FINGER_CHAINS[fname]]
        L1 = (pts[1] - pts[0]).length
        L2 = L1 + (pts[2] - pts[1]).length
        r = 1.35
        a1 = smooth01((s - L1 + r) / (2 * r))
        a2 = smooth01((s - L2 + r) / (2 * r))
        w = {hand: 1.0 - t_hand,
             f'{fname}1.{side}': t_hand * (1.0 - a1),
             f'{fname}2.{side}': t_hand * a1 * (1.0 - a2),
             f'{fname}3.{side}': t_hand * a1 * a2}
    return w


for i, v in enumerate(me.vertices):
    if not has(i, ('Skin',)) or abs(v.co.x) < 47.0:
        continue
    q = Vector((abs(v.co.x), v.co.y, v.co.z))
    u = (q - WRIST0).dot(F0)
    if u < 2.2:
        continue
    hw = hand_weights(q, 'L' if v.co.x > 0 else 'R')
    t = smooth01((u - 2.2) / 1.8)
    acc = {}
    for n, w in raw[i]:
        acc[n] = acc.get(n, 0.0) + w * (1.0 - t)
    for n, w in hw.items():
        if w > 0.0005:
            acc[n] = acc.get(n, 0.0) + w * t
    raw[i] = [(n, w) for n, w in acc.items() if w > 0.002]

# decals / outline shells copy the finished weights of the nearest surface vertex
SHELL = ('Outline', 'Decal')
is_shell = [has(i, SHELL) for i in range(len(me.vertices))]
kd = kdtree.KDTree(len(me.vertices))
for i in range(len(me.vertices)):
    if not is_shell[i]:
        kd.insert(me.vertices[i].co, i)
kd.balance()
for i in range(len(me.vertices)):
    if is_shell[i]:
        _, idx, _ = kd.find(me.vertices[i].co)
        raw[i] = list(raw[idx])

groups = {name: mesh.vertex_groups.new(name=name) for name, _, _ in bones}
for i, ws in enumerate(raw):
    for n, w in ws:
        if w > 0.002:
            groups[n].add([i], w, 'REPLACE')
mod = mesh.modifiers.new('Armature', 'ARMATURE')
mod.object = arm
mesh.parent = arm
mesh.matrix_parent_inverse = arm.matrix_world.inverted()

# ---------------------------------------------------------------- pose: Enmaten / Malevolent Shrine seal
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
pb = arm.pose.bones
REST = {b.name: b.matrix_local.copy() for b in arm.data.bones}


def aim(name, direction, twist=0.0):
    bpy.context.view_layer.update()
    b = pb[name]
    m = b.matrix.copy()
    head = m.translation.copy()
    cur = (m.to_3x3() @ Vector((0, 1, 0))).normalized()
    d = Vector(direction).normalized()
    q = cur.rotation_difference(d)
    newm = Matrix.Translation(head) @ q.to_matrix().to_4x4() @ Matrix.Translation(-head) @ m
    if twist:
        rt = Matrix.Rotation(math.radians(twist), 4, d)
        newm = Matrix.Translation(head) @ rt @ Matrix.Translation(-head) @ newm
    b.matrix = newm
    bpy.context.view_layer.update()


aim('Spine', (0, -0.03, 1))
aim('Chest', (0, -0.07, 1))
aim('Neck', (0, -0.11, 1))
aim('Head', (0, -0.15, 1))
for s, n in ((1, 'L'), (-1, 'R')):
    aim(f'Shoulder.{n}', (s * 1.0, -0.06, 0.08))
bpy.context.view_layer.update()

def _basis(cols):
    return Matrix(cols).transposed()


def rest_hand_frame(s, n):
    HH = Vector((s * 54.0, 1.0, 98.0))          # Hand bone head in the rest pose
    F0h = (REST[f'Hand.{n}'].to_3x3() @ Vector((0, 1, 0))).normalized()
    D0h = (Vector((0, 0, 1)) - F0h * F0h.z).normalized()
    A0h = _basis([F0h, D0h, F0h.cross(D0h)])
    return HH, F0h, D0h, A0h


def hand_rot(Fw, Dw, A0h):
    F = Vector(Fw).normalized()
    D = Vector(Dw)
    D = (D - F * D.dot(F)).normalized()
    N = F.cross(D)
    A = _basis([F, D, N])
    return A @ A0h.transposed(), F, D


def finger_points(s, fname):
    return [Vector((s * a[0], a[1], a[2])) for a in FINGER_CHAINS[fname]]


# per-finger joint flexions (degrees) at MCP, PIP, DIP
FINGER_FLEX = {
    'Index': (68.0, 88.0, 28.0),
    'Middle': (2.0, 5.0, 4.0),
    'Ring': (2.0, 5.0, 4.0),
    'Pinky': (50.0, 100.0, 25.0),
}

for s, n in ((1, 'L'), (-1, 'R')):
    HH, F0h, D0h, A0h = rest_hand_frame(s, n)
    # target hand frame: fingers up & converging on the centreline, leaning back against the face
    R, F, D = hand_rot((-s * 0.04, 0.30, 0.953), (s * 0.93, -0.28, 0.17), A0h)
    mid = finger_points(s, 'Middle')
    tip_target = Vector((s * 1.55, -9.8, 159.5))
    W = tip_target - R @ (mid[-1] - HH)

    # two-bone IK for the arm, elbows down & forward
    S = pb[f'UpperArm.{n}'].head.copy()
    a = (REST[f'UpperArm.{n}'].translation - REST[f'LowerArm.{n}'].translation).length
    b = (REST[f'LowerArm.{n}'].translation - REST[f'Hand.{n}'].translation).length
    d = (W - S).length
    dir_n = (W - S).normalized()
    x = (a * a - b * b + d * d) / (2.0 * d)
    r = math.sqrt(max(0.0, a * a - x * x))
    C = S + dir_n * x
    pole = Vector((s * 1.0, -0.30, -0.90))
    u = (pole - dir_n * pole.dot(dir_n))
    u.normalize()
    E = C + u * r
    aim(f'UpperArm.{n}', E - S)
    aim(f'LowerArm.{n}', W - E)
    bpy.context.view_layer.update()
    if os.environ.get('DIAG', '') == '1':
        print('IK', n, 'S', tuple(round(v, 1) for v in S), 'E', tuple(round(v, 1) for v in E), 'W', tuple(round(v, 1) for v in W), 'a,b,d', round(a, 1), round(b, 1), round(d, 1))

    # hand orientation
    pb[f'Hand.{n}'].matrix = Matrix.Translation(pb[f'Hand.{n}'].head) @ (R @ REST[f'Hand.{n}'].to_3x3()).to_4x4()
    bpy.context.view_layer.update()
    hand_head = pb[f'Hand.{n}'].head.copy()

    # fingers (parallel hinge flexion in the rest hand plane, mapped through R)
    for fname, angles in FINGER_FLEX.items():
        pts = finger_points(s, fname)
        f0 = (pts[-1] - pts[0]).normalized()
        h = f0.cross(-D0h).normalized()
        cum = 0.0
        prev_head = None
        prev_cum = 0.0
        for k in range(3):
            cum += math.radians(angles[k])
            bone = f'{fname}{k + 1}.{n}'
            rot_k = Matrix.Rotation(cum, 3, h)
            if k == 0:
                head = hand_head + R @ (pts[0] - HH)
            else:
                head = prev_head + R @ (Matrix.Rotation(prev_cum, 3, h) @ (pts[k] - pts[k - 1]))
            world_rot = R @ rot_k @ REST[bone].to_3x3()
            pb[bone].matrix = Matrix.Translation(head) @ world_rot.to_4x4()
            bpy.context.view_layer.update()
            prev_head = head
            prev_cum = cum

    # thumbs tucked inward and down between the palms, hidden behind the folded pinkies
    aim(f'Thumb1.{n}', (s * -0.60, 0.14, -0.79))
    aim(f'Thumb2.{n}', (s * -0.45, 0.20, -0.87))
bpy.context.view_layer.update()
if os.environ.get('DIAG', '') == '1':
    for nm in ('Hand.L', 'Index1.L', 'Index2.L', 'Index3.L', 'Middle1.L', 'Middle3.L', 'Ring1.L', 'Pinky1.L', 'Pinky2.L', 'Pinky3.L', 'Thumb1.L', 'Thumb2.L'):
        bb = pb[nm]
        print('FBONE', nm, 'head', tuple(round(v, 1) for v in bb.head), 'tail', tuple(round(v, 1) for v in bb.tail))

# ---------------------------------------------------------------- bake pose into a clean 5-bone spine rig
arm_dom = [sum(w for n, w in ws if n.startswith(('UpperArm', 'LowerArm', 'Hand', 'Shoulder'))) > 0.45 for ws in raw]
posed_bones = {}
for nm in ('Hips', 'Spine', 'Chest', 'Neck', 'Head'):
    b = pb[nm]
    posed_bones[nm] = ((arm.matrix_world @ b.head) * 0.01, (arm.matrix_world @ b.tail) * 0.01)
# feet sit below the hips; keep the lower robe with the hips in the spine-only rig
bpy.context.view_layer.update()
deps = bpy.context.evaluated_depsgraph_get()
new_me = bpy.data.meshes.new_from_object(mesh.evaluated_get(deps))
new_me.name = 'SukunaYukioMesh'
new_obj = bpy.data.objects.new('SukunaYukio', new_me)
bpy.context.scene.collection.objects.link(new_obj)
new_obj.matrix_world = mesh.matrix_world.copy()
for v in new_me.vertices:
    v.co = v.co * 0.01  # centimetres -> metres
new_obj.matrix_world = Matrix.Identity(4)

# ---- classify facial components on the rest mesh (cm) for morph targets
def _face_sets(src_me):
    fverts = [i for i in range(len(src_me.vertices)) if has(i, ('Face',))]
    fset = set(fverts)
    fadj = {i: [] for i in fverts}
    for e in src_me.edges:
        a, b = e.vertices
        if a in fset and b in fset:
            fadj[a].append(b); fadj[b].append(a)
    seen = set(); comps = []
    for i in fverts:
        if i in seen: continue
        stack = [i]; seen.add(i); comp = []
        while stack:
            u = stack.pop(); comp.append(u)
            for w in fadj[u]:
                if w not in seen:
                    seen.add(w); stack.append(w)
        comps.append(comp)
    out = {'upper': {'L': [], 'R': []}, 'lower': {'L': [], 'R': []}, 'brow': {'L': [], 'R': []}, 'jaw': [], 'lip_low': []}
    for comp in comps:
        xs = [src_me.vertices[i].co.x for i in comp]; ys = [src_me.vertices[i].co.y for i in comp]; zs = [src_me.vertices[i].co.z for i in comp]
        n = len(comp); mx = sum(xs) / n; ax0, ax1 = min(abs(x) for x in xs), max(abs(x) for x in xs)
        z0, z1 = min(zs), max(zs); y0, y1 = min(ys), max(ys)
        side = 'L' if mx > 0 else 'R'
        if 30 <= n <= 50 and z0 > 158.2 and z1 < 160.1 and 1.0 < ax0 and ax1 < 6.4 and y1 < -4.0:
            out['upper'][side] = comp
        elif 18 <= n <= 32 and z0 > 157.5 and z1 < 159.2 and 1.8 < ax0 and ax1 < 6.2 and y1 < -4.0:
            out['lower'][side] = comp
        elif 15 <= n <= 30 and z0 > 160.2 and z1 < 161.8 and 0.6 < ax0 and ax1 < 6.2 and y1 < -5.0:
            out['brow'][side] = comp
        elif n > 200 and z0 < 142.0:
            out['jaw'] = comp
        elif 90 <= n <= 270 and 151.0 < z0 and z1 < 154.0 and ax1 < 4.3:
            if abs(mx) < 0.6 and z1 < 153.7 and n < 180:
                out['lip_low'] = comp
    out['eyes'] = [i for i in range(len(src_me.vertices)) if has(i, ('Eyes', 'Iris'))]
    return out
face_sets = _face_sets(me)
print('FACE_SETS', {k: ({s: len(v) for s, v in d.items()} if isinstance(d, dict) else len(d)) for k, d in face_sets.items()})
rest_co = [v.co.copy() for v in me.vertices]

bpy.data.objects.remove(mesh, do_unlink=True)
bpy.data.objects.remove(arm, do_unlink=True)

bpy.ops.object.select_all(action='DESELECT')
bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
farm = bpy.context.view_layer.objects.active
farm.name = 'SukunaRig'
farm.data.name = 'SukunaRig'
feb = farm.data.edit_bones
for b in list(feb):
    feb.remove(b)
prev = None
for nm in ('Hips', 'Spine', 'Chest', 'Neck', 'Head'):
    h, t = posed_bones[nm]
    b = feb.new(nm)
    b.head = h
    b.tail = t
    if prev is not None:
        b.parent = feb[prev]
        b.use_connect = (h - feb[prev].tail).length < 0.01
    prev = nm
rb = feb.new('Root')
rb.head = Vector((0, 0, 0))
rb.tail = Vector((0, 0, 0.12))
rb.use_deform = False
feb['Hips'].parent = rb
bpy.ops.object.mode_set(mode='OBJECT')

bones2 = [(nm, posed_bones[nm][0], posed_bones[nm][1]) for nm in ('Hips', 'Spine', 'Chest', 'Neck', 'Head')]
vgs = {nm: new_obj.vertex_groups.new(name=nm) for nm, _, _ in bones2}
for i, v in enumerate(new_me.vertices):
    if arm_dom[i]:
        vgs['Chest'].add([i], 1.0, 'REPLACE')
        continue
    if has(i, HEADM) and not has(i, SHELL):
        vgs['Head'].add([i], 1.0, 'REPLACE')
        continue
    ds = []
    for nm, a, b in bones2:
        ds.append((1.0 / (seg_dist(v.co, a, b) + 0.02) ** 4.2, nm))
    ds.sort(reverse=True)
    top = ds[:2]
    sm = sum(w for w, _ in top)
    for w, nm in top:
        if w / sm > 0.01:
            vgs[nm].add([i], w / sm, 'REPLACE')
mod = new_obj.modifiers.new('Armature', 'ARMATURE')
mod.object = farm
new_obj.parent = farm
new_obj.matrix_parent_inverse = Matrix.Identity(4)

# ---- morph targets for facial animation (values 0..1, driven at runtime)
new_obj.shape_key_add(name='Basis')
mverts = new_me.vertices
set_u = {k: set(v) for k, v in face_sets['upper'].items()}
set_l = {k: set(v) for k, v in face_sets['lower'].items()}
ey_pts = [mverts[i].co for i in face_sets['eyes']]
eye_zc = sum(p.z for p in ey_pts) / max(1, len(ey_pts))
set_eyes = set(face_sets['eyes'])

def _add_key(name, fn):
    kb = new_obj.shape_key_add(name=name)
    for i, v in enumerate(mverts):
        d = fn(i)
        if d is not None and (abs(d[0]) + abs(d[1]) + abs(d[2])) > 1e-8:
            kb.data[i].co = v.co + Vector(d)
    kb.value = 0.0
    return kb

def _blink(i):
    co = mverts[i].co
    for side in ('L', 'R'):
        if i in set_u[side]: return (0.0, -0.0015, -0.0138)
        if i in set_l[side]: return (0.0, -0.0004, 0.0026)
    if i in set_eyes:
        return (0.0, 0.0, -0.88 * (co.z - eye_zc))
    return None
_add_key('blink', _blink)

def _brow_angry(i):
    for side, sgn in (('L', 1.0), ('R', -1.0)):
        if i in face_sets['brow'][side]:
            ax = abs(rest_co[i].x)
            inner = max(0.0, min(1.0, (5.3 - ax) / 4.0)) ** 1.25
            return (-sgn * 0.0022 * inner, -0.0012 * inner, -0.0052 * inner + 0.0014 * (1.0 - inner))
    return None
_add_key('brow_angry', _brow_angry)

def _brow_raise(i):
    for side in ('L', 'R'):
        if i in face_sets['brow'][side]:
            ax = abs(rest_co[i].x)
            inner = max(0.0, min(1.0, (5.3 - ax) / 4.0))
            return (0.0, -0.0006, 0.0042 + 0.0022 * inner)
    return None
_add_key('brow_raise', _brow_raise)

def _jaw_open(i):
    if i in face_sets['jaw']:
        z = rest_co[i].z
        f = max(0.0, min(1.0, (152.2 - z) / 10.5)) ** 1.15
        return (0.0, 0.0030 * f, -0.019 * f)
    if i in face_sets['lip_low']:
        return (0.0, 0.0005, -0.006)
    return None
_add_key('jaw_open', _jaw_open)

for o in list(bpy.context.scene.objects):
    if o not in (new_obj, farm):
        bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
new_obj.select_set(True)
farm.select_set(True)
bpy.context.view_layer.objects.active = farm
if os.environ.get('PREVIEW', '') == '1':
    sc = bpy.context.scene
    cd = bpy.data.cameras.new('Cam'); cam = bpy.data.objects.new('Cam', cd); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = 760; sc.render.resolution_y = 760
    sc.world = bpy.data.worlds.new('W'); sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.07, 0.03, 0.03, 1); sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.85
    sun = bpy.data.lights.new('Sun', 'SUN'); so = bpy.data.objects.new('Sun', sun); sc.collection.objects.link(so); so.rotation_euler = (math.radians(58), 0, math.radians(18)); sun.energy = 3.1
    fill = bpy.data.lights.new('Fill', 'SUN'); fo = bpy.data.objects.new('Fill', fill); sc.collection.objects.link(fo); fo.rotation_euler = (math.radians(78), 0, math.radians(-130)); fill.energy = 1.3
    rim = bpy.data.lights.new('Rim', 'SUN'); ro = bpy.data.objects.new('Rim', rim); sc.collection.objects.link(ro); ro.rotation_euler = (math.radians(105), 0, math.radians(170)); rim.energy = 1.0

    def _look(pos, target, lens=55):
        cd.lens = lens; cam.location = Vector(pos)
        dvec = Vector(target) - Vector(pos); cam.rotation_euler = dvec.to_track_quat('-Z', 'Y').to_euler()

    PV = os.environ.get('PREVIEW_DIR', os.path.join(tempfile.gettempdir(), 'sukuna_yukio_preview'))
    os.makedirs(PV, exist_ok=True)
    views = {
        'front_full': ((0.0, -2.6, 1.15), (0.0, -0.04, 1.02), 45),
        'robeside': ((1.9, -1.6, 1.15), (0.0, -0.08, 1.0), 45),
        'closeup': ((0.005, -0.62, 1.54), (0.0, -0.11, 1.51), 46),
        'face': ((0.0, -0.50, 1.585), (0.0, -0.05, 1.575), 62),
        'q3': ((0.46, -0.56, 1.60), (0.0, -0.11, 1.50), 55),
        'side': ((0.74, -0.34, 1.52), (0.0, -0.12, 1.49), 60),
        'hands_low': ((0.0, -0.46, 1.42), (0.0, -0.13, 1.43), 50),
    }
    for name, (pos, tgt, lens) in views.items():
        _look(pos, tgt, lens)
        sc.render.filepath = os.path.join(PV, name + '.png')
        bpy.ops.render.render(write_still=True)
    for o in [cam, so, fo, ro]:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False, export_yup=True, export_apply=False, export_materials='EXPORT')
print(f'Exported {OUT} ({os.path.getsize(OUT)} bytes, {len(new_me.vertices)} verts)')
