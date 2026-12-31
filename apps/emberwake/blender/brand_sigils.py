"""Vowbrand sigil emblems for Emberwake's elites (v0.8.0).

Three low-poly floating emblems — Kindled (flame diamond), Frostbound (six-armed
ice crystal) and Warded (hex shield plate) — exported as one GLB that the host
hovers above branded enemies.

Run:  blender -b --python apps/emberwake/blender/brand_sigils.py
"""
import bpy, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
OUT = os.path.join(ROOT, 'apps', 'emberwake', 'assets', 'models', 'brands.glb')


def srgb(c):
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def make_mat(name, color, emission, strength, metallic=0.25, roughness=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*srgb(color), 1.0)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = roughness
    b.inputs['Emission Color'].default_value = (*srgb(emission), 1.0)
    b.inputs['Emission Strength'].default_value = strength
    return m


def mesh_obj(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    return ob


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def rot_z(x, y, a):
    c, s = math.cos(a), math.sin(a)
    return x * c - y * s, x * s + y * c


def bipyramid(name, r, top, bottom, sides, mat, center=(0, 0, 0), tilt=(0, 0, 0), twist=0.0):
    """Diamond along local Z with a ring at the waist, then tilted (Euler XYZ) and moved."""
    cx, cy, cz = center
    tx, ty, tz = tilt
    def xform(p):
        x, y, z = p
        # rotate X then Y then Z (simple Euler)
        y, z = y * math.cos(tx) - z * math.sin(tx), y * math.sin(tx) + z * math.cos(tx)
        x, z = x * math.cos(ty) + z * math.sin(ty), -x * math.sin(ty) + z * math.cos(ty)
        x, y = x * math.cos(tz) - y * math.sin(tz), x * math.sin(tz) + y * math.cos(tz)
        return (x + cx, y + cy, z + cz)
    verts = [xform((0, 0, top)), xform((0, 0, -bottom))]
    for i in range(sides):
        a = twist + i * 2 * math.pi / sides
        verts.append(xform((math.cos(a) * r, math.sin(a) * r, 0.0)))
    faces = []
    for i in range(sides):
        j = (i + 1) % sides
        faces.append((0, 2 + i, 2 + j))
        faces.append((1, 2 + j, 2 + i))
    return mesh_obj(name, verts, faces, mat)


def prism(name, radius, thick, sides, mat, y0=0.0, twist=0.0):
    """Regular prism with its axis along local Z, spanning z in [y0 - thick/2, y0 + thick/2]."""
    top = []
    bot = []
    for i in range(sides):
        a = twist + i * 2 * math.pi / sides
        top.append((math.cos(a) * radius, math.sin(a) * radius, y0 + thick / 2))
        bot.append((math.cos(a) * radius, math.sin(a) * radius, y0 - thick / 2))
    verts = top + bot
    faces = [tuple(range(sides)), tuple(range(2 * sides - 1, sides - 1, -1))]
    for i in range(sides):
        j = (i + 1) % sides
        faces.append((i, j, sides + j, sides + i))
    return mesh_obj(name, verts, faces, mat)


def build_kindled():
    m_main = make_mat('BrandKindled', (1.0, 0.42, 0.12), (1.0, 0.34, 0.06), 7.5, metallic=0.1)
    m_core = make_mat('BrandKindledCore', (1.0, 0.86, 0.5), (1.0, 0.78, 0.36), 12.0, metallic=0.0)
    objs = [
        bipyramid('k_main', 0.118, 0.25, 0.17, 6, m_main, twist=0.3),
        bipyramid('k_core', 0.05, 0.12, 0.08, 4, m_core, center=(0, 0, 0.02), twist=0.78),
        bipyramid('k_shardL', 0.048, 0.15, 0.1, 4, m_main, center=(0.15, 0.0, -0.04), tilt=(0.0, 0.42, 0.0)),
        bipyramid('k_shardR', 0.048, 0.15, 0.1, 4, m_main, center=(-0.15, 0.0, -0.04), tilt=(0.0, -0.42, 0.0)),
        bipyramid('k_crown', 0.04, 0.09, 0.05, 4, m_core, center=(0.0, 0.0, 0.27), twist=0.4),
    ]
    return join(objs, 'SigilKindled')


def build_frostbound():
    m_ray = make_mat('BrandFrostbound', (0.56, 0.86, 1.0), (0.32, 0.76, 1.0), 6.5, metallic=0.15)
    m_core = make_mat('BrandFrostboundCore', (0.92, 0.98, 1.0), (0.8, 0.94, 1.0), 11.0, metallic=0.0)
    objs = [prism('f_hub', 0.062, 0.05, 6, m_ray)]
    for k in range(6):
        a = k * math.pi / 3
        # ray: long thin bipyramid lying along the radial direction
        rx, ry = rot_z(0.0, 0.155, a)
        objs.append(bipyramid(f'f_ray{k}', 0.034, 0.17, 0.17, 4, m_ray, center=(rx, ry, 0.0), tilt=(math.pi / 2, 0.0, a + math.pi / 2), twist=0.785))
        # outer tip crystal
        tx, ty = rot_z(0.0, 0.30, a)
        objs.append(bipyramid(f'f_tip{k}', 0.03, 0.075, 0.075, 4, m_core, center=(tx, ty, 0.0), tilt=(math.pi / 2, 0.0, a + math.pi / 2), twist=0.785))
        # barbs at +-60 deg near the tip
        for s in (-1, 1):
            bx, by = rot_z(0.0, 0.235 + 0.035, a + s * math.pi / 3)
            ox, oy = rot_z(0.0, 0.035, a + math.pi / 2)
            objs.append(bipyramid(f'f_barb{k}{s}', 0.02, 0.075, 0.075, 4, m_ray, center=(bx + ox, by + oy, 0.0), tilt=(math.pi / 2, 0.0, a + s * math.pi / 3 + math.pi / 2), twist=0.785))
    objs.append(bipyramid('f_core', 0.04, 0.075, 0.075, 4, m_core, tilt=(0, 0, 0.6)))
    return join(objs, 'SigilFrostbound')


def build_warded():
    m_plate = make_mat('BrandWarded', (0.78, 0.6, 0.3), (1.0, 0.74, 0.34), 4.2, metallic=0.65, roughness=0.32)
    m_rim = make_mat('BrandWardedRim', (1.0, 0.86, 0.56), (1.0, 0.82, 0.46), 8.0, metallic=0.5, roughness=0.25)
    objs = [
        prism('w_plate', 0.165, 0.05, 6, m_plate, twist=math.pi / 6),
        prism('w_inner', 0.118, 0.066, 6, m_rim, twist=math.pi / 6),
        prism('w_dark', 0.09, 0.074, 6, m_plate, twist=math.pi / 6),
        bipyramid('w_boss', 0.055, 0.11, 0.11, 4, m_rim, twist=0.0),
        prism('w_stud', 0.03, 0.03, 6, m_rim, y0=0.11),
    ]
    return join(objs, 'SigilWarded')


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs = [build_kindled(), build_frostbound(), build_warded()]
    # preview layout in the file (game overrides transforms): spread along X
    objs[0].location = (0.0, 0.0, 0.0)
    objs[1].location = (0.5, 0.0, 0.0)
    objs[2].location = (1.0, 0.0, 0.0)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True,
                              export_animations=False, export_skins=False, export_yup=True,
                              export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False)
    for o in objs:
        me = o.data
        me.calc_loop_triangles()
        print('SIGIL %-16s tris=%d mats=%d' % (o.name, len(me.loop_triangles), len(me.materials)))
    print('EXPORTED', OUT, os.path.getsize(OUT), 'bytes')


if __name__ == '__main__':
    main()
