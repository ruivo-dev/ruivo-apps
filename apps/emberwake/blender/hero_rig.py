"""Emberwake hero — rig, skin, decimate and export the Blender PoC to GLB.

Run:  blender -b --python apps/emberwake/blender/hero_rig.py
Builds the hero using hero_poc.py, applies a game-resolution decimate, assigns
bone weights by part/height, parents to an armature and exports
apps/emberwake/assets/hero.glb (+ a rigged .blend for reference).
"""
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hero_poc as HP
from mathutils import Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
ASSETS = os.path.join(ROOT, 'apps', 'emberwake', 'assets')
OUT = os.path.join(ROOT, 'art-review', 'hero-poc')

def smoothstep(a, b, x):
    if a == b:
        return 0.0 if x < a else 1.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)

def set_game_subsurf(objs, max_level=1):
    for ob in objs:
        for m in ob.modifiers:
            if m.type == 'SUBSURF':
                m.levels = min(m.levels, max_level)
                m.render_levels = m.levels

def bake_modifiers(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in objs:
        ev = ob.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        old = ob.data
        ob.modifiers.clear()
        ob.data = me
        if old.users == 0:
            bpy.data.meshes.remove(old)

def count_tris(ob):
    me = ob.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)

def build_armature():
    arm = bpy.data.armatures.new('HeroArmature')
    arm_ob = bpy.data.objects.new('HeroRig', arm)
    bpy.context.collection.objects.link(arm_ob)
    bpy.context.view_layer.objects.active = arm_ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    def bone(name, head, tail, parent=None, connected=False):
        b = eb.new(name)
        b.head = Vector(head); b.tail = Vector(tail)
        if parent is not None:
            b.parent = eb[parent]
            b.use_connect = connected
        return b
    bone('root', (0, 0, 0), (0, 0.22, 0))
    bone('hips', (0, 0, 0.98), (0, 0, 1.12), 'root')
    bone('spine', (0, 0, 1.12), (0, 0, 1.28), 'hips', True)
    bone('chest', (0, 0, 1.28), (0, 0, 1.50), 'spine', True)
    bone('neck', (0, 0, 1.50), (0, 0, 1.62), 'chest', True)
    bone('head', (0, 0, 1.62), (0, 0, 1.95), 'neck', True)
    for s, tag in ((1, 'L'), (-1, 'R')):
        if tag == 'L':
            elb = (0.378, 0.012, 1.18); wri = (0.438, -0.05, 0.925); hnd = (0.458, -0.105, 0.785)
        else:
            elb = (-0.385, -0.022, 1.245); wri = (-0.441, -0.305, 1.305); hnd = (-0.447, -0.405, 1.340)
        bone('shoulder.' + tag, (s * 0.06, 0, 1.49), (s * 0.225, 0, 1.49), 'chest')
        bone('upper_arm.' + tag, (s * 0.225, 0, 1.49), elb, 'shoulder.' + tag, True)
        bone('forearm.' + tag, elb, wri, 'upper_arm.' + tag, True)
        bone('hand.' + tag, wri, hnd, 'forearm.' + tag, True)
        hip = (s * 0.105, 0, 0.98); knee = (s * 0.111, -0.012, 0.60); ank = (s * 0.111, 0.018, 0.14); toe = (s * 0.108, -0.25, 0.035)
        bone('thigh.' + tag, hip, knee, 'hips')
        bone('shin.' + tag, knee, ank, 'thigh.' + tag, True)
        bone('foot.' + tag, ank, toe, 'shin.' + tag, True)
    bone('cape_1', (0, 0.12, 1.45), (0, 0.19, 1.05), 'chest')
    bone('cape_2', (0, 0.19, 1.05), (0.05, 0.26, 0.70), 'cape_1', True)
    bone('cape_3', (0.05, 0.26, 0.70), (0.11, 0.30, 0.42), 'cape_2', True)
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_ob

ARM_ELBOW_L = Vector((0.378, 0.012, 1.18)); ARM_DIR_L = (Vector((0.438, -0.05, 0.925)) - ARM_ELBOW_L).normalized()
ARM_ELBOW_R = Vector((-0.385, -0.022, 1.245)); ARM_DIR_R = (Vector((-0.441, -0.305, 1.305)) - ARM_ELBOW_R).normalized()

def weights_for(n, co):
    x, y, z = co.x, co.y, co.z
    # sword
    if n.startswith('Sword_'):
        return [('hand.R', 1.0)]
    # hands / bracers / pauldrons
    if n.startswith('Hand_L'):
        return [('hand.L', 1.0)]
    if n.startswith('Hand_R'):
        return [('hand.R', 1.0)]
    if n.startswith('Bracer_L'):
        return [('forearm.L', 1.0)]
    if n.startswith('Bracer_R'):
        return [('forearm.R', 1.0)]
    if n.startswith('PauldronL'):
        return [('shoulder.L', 1.0)]
    if n.startswith('PauldronR'):
        return [('shoulder.R', 1.0)]
    # legs
    if n in ('Boot_L', 'BootToe_L'):
        return [('foot.L', 1.0)]
    if n in ('Boot_R', 'BootToe_R'):
        return [('foot.R', 1.0)]
    if n.startswith(('Greave', 'Knee')):
        return [('shin.L' if n.endswith('_L') else 'shin.R', 1.0)]
    if n.startswith('Cuisse_'):
        return [('thigh.L' if n.endswith('_L') else 'thigh.R', 1.0)]
    # suit
    if n == 'Suit_Pelvis':
        return [('hips', 1.0)]
    if n == 'Suit_Torso':
        wc = smoothstep(1.18, 1.34, z)
        wh = smoothstep(1.12, 1.00, z)
        ws = max(0.0, 1.0 - wc - wh)
        return [('hips', wh), ('spine', ws), ('chest', wc)]
    if n in ('Suit_Leg_L', 'Suit_Leg_R'):
        tag = n[-1]
        sh = smoothstep(0.66, 0.53, z)
        return [('thigh.' + tag, 1.0 - sh), ('shin.' + tag, sh)]
    if n in ('Suit_Arm_L', 'Suit_Arm_R'):
        tag = n[-1]
        elb, d = (ARM_ELBOW_L, ARM_DIR_L) if tag == 'L' else (ARM_ELBOW_R, ARM_DIR_R)
        s = (co - elb).dot(d)
        wf = smoothstep(-0.055, 0.075, s)
        return [('upper_arm.' + tag, 1.0 - wf), ('forearm.' + tag, wf)]
    # head group
    if n.startswith(('FaceVoid', 'Eye_', 'Nasal', 'Diadem')):
        return [('head', 1.0)]
    # hood + its piping: head at top, chest at mantle
    if n == 'Hood' or n.startswith('Hood'):
        wh = smoothstep(1.50, 1.66, z)
        return [('head', wh), ('chest', 1.0 - wh)]
    # cape
    if n == 'Cape' or n.startswith('Cape'):
        t1 = smoothstep(1.46, 1.33, z)
        t2 = smoothstep(1.10, 0.94, z)
        t3 = smoothstep(0.76, 0.60, z)
        wc = 1.0 - t1
        w1 = t1 * (1.0 - t2)
        w2 = t2 * (1.0 - t3)
        w3 = t3
        return [('chest', wc), ('cape_1', w1), ('cape_2', w2), ('cape_3', w3)]
    # cuirass & chest pieces
    if n.startswith(('Cuirass', 'ChestSun', 'Gorget')):
        return [('chest', 1.0)]
    # hips pieces
    if n.startswith(('Belt', 'Buckle', 'Tasset', 'WaistLame', 'Tabard')):
        return [('hips', 1.0)]
    print('WARN unclassified object', n)
    return [('hips', 1.0)]

def assign_vertex_groups(ob):
    n = ob.name
    me = ob.data
    weights = []
    for v in me.vertices:
        ws = weights_for(n, v.co)
        tot = sum(w for _, w in ws) or 1.0
        ws = [(b, w / tot) for b, w in ws if w > 1e-4]
        weights.append(ws)
    groups = {}
    for ws in weights:
        for b, _ in ws:
            if b not in groups:
                groups[b] = ob.vertex_groups.new(name=b)
    for i, ws in enumerate(weights):
        for b, w in ws:
            groups[b].add([i], w, 'REPLACE')

def join_objects(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob

def main():
    os.makedirs(ASSETS, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    HP.clear_scene()
    objs, mats = HP.build_hero()
    # glTF sheen exports as a white KHR_materials_sheen layer that washes cloth out in Three.js
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED' and 'Sheen Weight' in n.inputs:
                n.inputs['Sheen Weight'].default_value = 0.0
    set_game_subsurf(objs, 1)
    bake_modifiers(objs)
    total = sum(count_tris(o) for o in objs)
    print('GAME-MESH pre-decimate tris:', total, 'objects:', len(objs))
    for ob in objs:
        assign_vertex_groups(ob)
    hero = join_objects(objs, 'Hero')
    target = 32000
    tris = count_tris(hero)
    if tris > target:
        ratio = target / tris
        mod = hero.modifiers.new('Decimate', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get()
        ev = hero.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        old = hero.data
        hero.modifiers.clear()
        hero.data = me
        if old.users == 0:
            bpy.data.meshes.remove(old)
        print('decimate ratio', round(ratio, 3))
    print('GAME-MESH final tris:', count_tris(hero), 'verts:', len(hero.data.vertices), 'materials:', len(hero.data.materials))
    # armature
    arm_ob = build_armature()
    hero.parent = arm_ob
    mod = hero.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_ob
    # verify weights
    bad = 0
    for v in hero.data.vertices:
        s = sum(g.weight for g in v.groups)
        if abs(s - 1.0) > 0.02:
            bad += 1
    print('weight-sum anomalies:', bad)
    # save blend
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'hero_rigged.blend'))
    # export GLB
    bpy.ops.object.select_all(action='DESELECT')
    arm_ob.select_set(True); hero.select_set(True)
    bpy.context.view_layer.objects.active = arm_ob
    glb = os.path.join(ASSETS, 'hero.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=False,
                              export_animations=False, export_skins=True, export_yup=True,
                              export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False)
    print('EXPORTED', glb, os.path.getsize(glb), 'bytes')

if __name__ == '__main__':
    main()
