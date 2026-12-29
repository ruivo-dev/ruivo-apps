"""Rig, pose and face-rig the Heian Sukuna GLB for Malevolent Shrine.

Source asset: "Ryomen Sukuna from Jujutsu Kaisen" by Ainef (Sketchfab), CC BY 4.0.
The source is a static A/T-pose model with 15 mesh parts and no skeleton. This
script:
  1. joins the parts into one skinned mesh,
  2. builds a temporary humanoid armature with custom distance-based weights
     (decal/outline shells copy weights from the underlying body so they never
     tear through the kimono; face/hair stay rigid to the head),
  3. adds an articulated hand rig (thumb + 3 phalanges per finger on both hands)
     and poses the Enmaten / Malevolent Shrine seal: hands raised in front of the
     face, middle + ring fingers extended and pressed together touching the nose
     bridge, index and pinky fingers folded so their knuckles meet on the
     centreline, thumbs tucked across in front,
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
"""
import bpy
import math
import os
import sys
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
    'Thumb': [(52.8, -1.6, 98.0), (55.2, -4.7, 91.6), (57.9, -6.8, 86.6)],
    'Index': [(58.7, -1.85, 94.7), (63.4, -1.6, 90.8), (66.6, -1.45, 88.2), (71.2, -1.3, 85.9)],
    'Middle': [(58.7, 1.0, 94.9), (63.4, 0.9, 90.9), (66.6, 0.95, 88.1), (71.2, 1.25, 85.9)],
    'Ring': [(58.7, 3.7, 94.7), (63.4, 3.6, 90.8), (66.6, 3.75, 88.0), (71.2, 4.1, 86.1)],
    'Pinky': [(58.5, 6.7, 94.1), (62.4, 6.5, 91.0), (65.4, 6.5, 88.6), (68.8, 6.6, 87.2)],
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
bones = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones if b.use_deform]
raw = []
for v in me.vertices:
    p = v.co
    ds = []
    for name, a, b in bones:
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

# material tags per vertex: decals/outlines copy body weights, face parts stay rigid to Head
vmat = {}
for poly in me.polygons:
    mn = me.materials[poly.material_index].name if me.materials and poly.material_index < len(me.materials) else ''
    for vi in poly.vertices:
        vmat.setdefault(vi, set()).add(mn)


def has(v, keys):
    return any(any(k in m for k in keys) for m in vmat.get(v, ()))


SHELL = ('Outline', 'Decal')
HEADM = ('Face', 'Eyes', 'Iris', 'Hair', 'DecayDecal', 'Toonline')
for i in range(len(raw)):
    if has(i, HEADM) and not has(i, SHELL):
        raw[i] = [('Head', 1.0)]
body_ids = [i for i in range(len(me.vertices)) if not has(i, SHELL) and not has(i, HEADM)]
kd = kdtree.KDTree(len(body_ids))
for idx, i in enumerate(body_ids):
    kd.insert(me.vertices[i].co, idx)
kd.balance()
for i in range(len(me.vertices)):
    if has(i, SHELL):
        _, idx, _ = kd.find(me.vertices[i].co)
        raw[i] = list(raw[body_ids[idx]])

# ---- articulated finger weights for the hand vertices (Skin material, |x| > 50.5)
fb = {}
for side, sgn in (('L', 1), ('R', -1)):
    for fname, fpts in FINGER_CHAINS.items():
        for k in range(len(fpts) - 1):
            a, b = fpts[k], fpts[k + 1]
            fb[(fname, k + 1, side)] = (Vector((sgn * a[0], a[1], a[2])), Vector((sgn * b[0], b[1], b[2])))


def finger_weights(p):
    side = 'L' if p.x > 0 else 'R'
    sgn = 1 if p.x > 0 else -1
    q = Vector((abs(p.x), p.y, p.z))
    hand_name = f'Hand.{side}'
    if q.x < 50.5:
        return None
    # thumb region first
    is_thumb = q.y < -2.7 and q.x < 59.0
    if q.x < 57.6 and not is_thumb:
        return [(hand_name, 1.0)]
    if is_thumb:
        owner = 'Thumb'
    else:
        # nearest finger centerline in the (y, z) plane at this x
        best = None
        for fname in ('Index', 'Middle', 'Ring', 'Pinky'):
            pts = FINGER_CHAINS[fname]
            # piecewise linear interpolation of y,z along x
            if q.x <= pts[0][0]:
                cy, cz = pts[0][1], pts[0][2]
            elif q.x >= pts[-1][0]:
                cy, cz = pts[-1][1], pts[-1][2]
            else:
                cy = cz = None
                for k in range(len(pts) - 1):
                    if pts[k][0] <= q.x <= pts[k + 1][0]:
                        f = (q.x - pts[k][0]) / (pts[k + 1][0] - pts[k][0])
                        cy = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f
                        cz = pts[k][2] + (pts[k + 1][2] - pts[k][2]) * f
                        break
            d2 = (q.y - cy) ** 2 + (q.z - cz) ** 2
            if best is None or d2 < best[0]:
                best = (d2, fname)
        owner = best[1]
    cands = [(hand_name, (Vector((sgn * 51.0, 1.0, 99.0)), Vector((sgn * 59.0, 1.0, 94.0))))]
    for k in range(1, len(FINGER_CHAINS[owner])):
        key = (owner, k, side)
        if key in fb:
            cands.append((f'{owner}{k}.{side}', fb[key]))
    ws = []
    for nm, (a, b) in cands:
        d = seg_dist(p, a, b)
        ws.append((1.0 / (d + 0.9) ** 4, nm))
    ws.sort(reverse=True)
    top = ws[:2]
    sm = sum(w for w, _ in top)
    return [(nm, w / sm) for w, nm in top]


for i, v in enumerate(me.vertices):
    if has(i, ('Skin',)) and abs(v.co.x) > 50.5:
        fw = finger_weights(v.co)
        if fw:
            raw[i] = fw

groups = {name: mesh.vertex_groups.new(name=name) for name, _, _ in bones}
for i, ws in enumerate(raw):
    for n, w in ws:
        if w > 0.002:
            groups[n].add([i], w, 'REPLACE')
mod = mesh.modifiers.new('Armature', 'ARMATURE')
mod.object = arm
mesh.parent = arm
mesh.matrix_parent_inverse = arm.matrix_world.inverted()

# ---------------------------------------------------------------- pose: prayer / domain seal
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
pb = arm.pose.bones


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
    # elbows down, slightly forward and tucked close to the body
    aim(f'UpperArm.{n}', (s * 0.145, -0.61, -0.775))
    # forearms up and inward so wrists meet at the centreline
    aim(f'LowerArm.{n}', (-s * 0.753, -0.206, 0.626))
    # palms rolled to face each other, fingers straight up in the seal
    aim(f'Hand.{n}', (-s * 0.08, -0.05, 0.995), twist=s * 45.0)
# ---- Enmaten seal: middle+ring pressed together and upright, index + pinky folded with knuckles meeting at centre, thumbs tucked
for s, n in ((1, 'L'), (-1, 'R')):
    def md(vx, vy, vz):
        return (s * vx, vy, vz)
    # middle + ring: straight up, converge onto each other
    aim(f'Middle1.{n}', md(-0.06, -0.12, 0.99)); aim(f'Middle2.{n}', md(-0.06, -0.12, 0.99)); aim(f'Middle3.{n}', md(-0.06, -0.12, 0.99))
    aim(f'Ring1.{n}', md(-0.10, 0.13, 0.985)); aim(f'Ring2.{n}', md(-0.10, 0.13, 0.985)); aim(f'Ring3.{n}', md(-0.10, 0.13, 0.985))
    # index: first phalanx sweeps forward+inward so the PIP knuckles meet on the centreline
    aim(f'Index1.{n}', md(-0.28, -0.55, 0.79))
    aim(f'Index2.{n}', md(0.12, -0.35, -0.93))
    aim(f'Index3.{n}', md(0.55, 0.45, 0.70))
    # pinky: folds across in front of the joined palms, PIP knuckles meeting lower down
    aim(f'Pinky1.{n}', md(-0.95, -0.25, -0.15))
    aim(f'Pinky2.{n}', md(0.10, -0.35, -0.93))
    aim(f'Pinky3.{n}', md(0.60, 0.50, 0.62))
    # thumbs tuck down/in and cross in front of the wrists
    aim(f'Thumb1.{n}', md(-0.45, -0.45, -0.77))
    aim(f'Thumb2.{n}', md(0.35, -0.45, 0.82))
bpy.context.view_layer.update()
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
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False, export_yup=True, export_apply=False, export_materials='EXPORT')
print(f'Exported {OUT} ({os.path.getsize(OUT)} bytes, {len(new_me.vertices)} verts)')
