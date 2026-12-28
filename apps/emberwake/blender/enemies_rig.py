"""Rig, skin, decimate and export the Emberwake enemy + boss GLBs.

Run:  blender -b --python apps/emberwake/blender/enemies_rig.py [-- --only=warden]
"""
import bpy, sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import hero_poc as HP
import enemies_poc as EP
import bosses_poc as BP
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
ASSETS = os.path.join(ROOT, 'apps', 'emberwake', 'assets', 'models')

ALL = dict(EP.BUILDERS); ALL.update(BP.BUILDERS)

def set_subsurf(objs, max_level=1):
    for ob in objs:
        for m in ob.modifiers:
            if m.type == 'SUBSURF':
                m.levels = min(m.levels, max_level); m.render_levels = m.levels

def bake_mods(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in objs:
        ev = ob.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        old = ob.data; ob.modifiers.clear(); ob.data = me
        if old.users == 0: bpy.data.meshes.remove(old)

def tris(ob):
    me = ob.data; me.calc_loop_triangles(); return len(me.loop_triangles)

def assign_weights(ob, wf):
    me = ob.data; name = ob.name
    weights = []
    for v in me.vertices:
        ws = wf(name, v.co) or [('hips', 1.0)]
        tot = sum(w for _, w in ws) or 1.0
        weights.append([(b, w / tot) for b, w in ws if w > 1e-4])
    groups = {}
    for ws in weights:
        for b, _ in ws:
            if b not in groups: groups[b] = ob.vertex_groups.new(name=b)
    for i, ws in enumerate(weights):
        for b, w in ws: groups[b].add([i], w, 'REPLACE')

def join_objs(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs: ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name; ob.data.name = name
    return ob

def build_armature(name, bones):
    arm = bpy.data.armatures.new(name + 'Armature')
    ob = bpy.data.objects.new(name + 'Rig', arm)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    for (bn, head, tail, parent, connect) in bones:
        b = eb.new(bn); b.head = Vector(head); b.tail = Vector(tail)
        if parent is not None:
            b.parent = eb[parent]; b.use_connect = connect
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob

def process(name, fn):
    HP.clear_scene()
    objs, meta = fn()
    set_subsurf(objs, 1)
    bake_mods(objs)
    pre = sum(tris(o) for o in objs)
    for ob in objs:
        assign_weights(ob, meta['weight'])
    mesh = join_objs(objs, name.capitalize())
    target = meta['target_tris']
    ratio = 1.0
    if pre > target:
        ratio = target / pre
        mod = mesh.modifiers.new('Decimate', 'DECIMATE'); mod.decimate_type = 'COLLAPSE'; mod.ratio = ratio; mod.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get(); ev = mesh.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        old = mesh.data; mesh.modifiers.clear(); mesh.data = me
        if old.users == 0: bpy.data.meshes.remove(old)
    final = tris(mesh)
    arm = build_armature(name, meta['bones'])
    mesh.parent = arm
    mod = mesh.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    bad = 0
    for v in mesh.data.vertices:
        s = sum(g.weight for g in v.groups)
        if abs(s - 1.0) > 0.03: bad += 1
    os.makedirs(ASSETS, exist_ok=True)
    glb = os.path.join(ASSETS, name + '.glb')
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True); mesh.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=False,
                              export_animations=False, export_skins=True, export_yup=True,
                              export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False)
    print('EXPORTED %-10s pre=%-6d final=%-6d ratio=%.3f verts=%-6d mats=%-2d bones=%-2d badw=%d size=%d' % (
        name, pre, final, ratio, len(mesh.data.vertices), len(mesh.data.materials), len(meta['bones']), bad, os.path.getsize(glb)))

def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = None
    for a in args:
        if a.startswith('--only='): only = a.split('=', 1)[1]
    for name, fn in ALL.items():
        if only and name != only: continue
        try:
            process(name, fn)
        except Exception as e:
            import traceback; traceback.print_exc()
            print('FAILED', name, e)

if __name__ == '__main__':
    main()
