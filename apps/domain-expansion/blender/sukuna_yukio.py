"""Rig and pose the unrigged Heian Sukuna GLB for Malevolent Shrine.

Source asset: "Ryomen Sukuna from Jujutsu Kaisen" by Ainef (Sketchfab), CC BY 4.0.
The source is a static A/T-pose model with 15 mesh parts and no skeleton. This
script:
  1. joins the parts into one skinned mesh,
  2. builds a temporary humanoid armature and custom distance-based weights
     (decal/outline shells copy weights from the underlying body so they never
     tear through the kimono; face/hair stay rigid to the head),
  3. poses the arms into Sukuna's prayer/domain seal, elbows tucked, palms
     together in front of the chin, with a slight forward lean,
  4. bakes that pose and re-rigs the deformed mesh to a small 5-bone spine rig
     (Hips, Spine, Chest, Neck, Head) that the web app layers breathing and
     aim-tracking onto,
  5. scales the result to metres and exports assets/sukuna_yukio.glb.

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
for s, n in ((1, 'L'), (-1, 'R')):
    add_bone(eb, f'Shoulder.{n}', (s * 4, 0, 143), (s * 15, 0, 143), 'Chest')
    add_bone(eb, f'UpperArm.{n}', (s * 15, 0, 143), (s * 38, 1, 116), f'Shoulder.{n}', True)
    add_bone(eb, f'LowerArm.{n}', (s * 38, 1, 116), (s * 54, 1, 98), f'UpperArm.{n}', True)
    add_bone(eb, f'Hand.{n}', (s * 54, 1, 98), (s * 68, 1, 88), f'LowerArm.{n}', True)
    add_bone(eb, f'UpperLeg.{n}', (s * 8, 0, 86), (s * 9, 0, 46), 'Hips')
    add_bone(eb, f'LowerLeg.{n}', (s * 9, 0, 46), (s * 10, 0, 9), f'UpperLeg.{n}', True)
    add_bone(eb, f'Foot.{n}', (s * 10, 0, 9), (s * 10, -18, 3), f'LowerLeg.{n}', True)
bpy.ops.object.mode_set(mode='OBJECT')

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
    aim(f'UpperArm.{n}', (s * 0.20, -0.48, -0.855))
    # forearms up and inward so wrists meet at the centreline
    aim(f'LowerArm.{n}', (-s * 0.75, -0.28, 0.56))
    # palms rolled to face each other, fingers straight up in the seal
    aim(f'Hand.{n}', (-s * 0.08, -0.05, 0.995), twist=s * 85.0)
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
