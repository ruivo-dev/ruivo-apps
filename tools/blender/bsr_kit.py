"""bsr_kit.py - procedural modelling toolkit for the Blood Summit Rush Blender asset pipeline.

All geometry helpers take and return coordinates in *glTF / Three.js* space:
    +X right, +Y up, +Z back (nose / forward = -Z)
`G()` rotates into Blender's Z-up space (bx = gx, by = -gz, bz = gy) so the stock
glTF exporter's +Y-up conversion lands the asset back in the coordinates the
game expects.

Every part is built in a bmesh with a linear float colour layer ("Col") used as
a per-loop tint multiplier, baked through real Blender modifiers (Subdivision
Surface, Bevel, Solidify, Decimate, Triangulate, Weighted Normal), optionally
post-coloured from final position/normal, then joined per model and exported as
GLB.  tools/blender/glb_to_js.py converts those GLBs into the runtime JS pack.
"""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from palette import MATERIALS, hex_lin

# --------------------------------------------------------------------------- colours


def clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else hi if x > hi else x


def smoothstep(a, b, x):
    if a == b:
        return 0.0 if x < a else 1.0
    t = clamp((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def mix(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def mul(a, k):
    if isinstance(k, (int, float)):
        return (a[0] * k, a[1] * k, a[2] * k)
    return (a[0] * k[0], a[1] * k[1], a[2] * k[2])


def hash3(x, y, z):
    """Deterministic 0..1 pseudo-noise (no RNG state, stable across runs)."""
    s = math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
    return s - math.floor(s)


def vnoise(p, f=1.0):
    """Cheap smooth-ish tiling-free 0..1 noise for grime / panel mottling."""
    x, y, z = p[0] * f, p[1] * f, p[2] * f
    return 0.5 + 0.5 * math.sin(x * 1.7 + math.sin(y * 2.3) * 1.4 + math.sin(z * 1.9 + x * 0.6) * 1.2)


# --------------------------------------------------------------------------- space


def G(x, y=None, z=None):
    """glTF/Three (x right, y up, z back) -> Blender (x, z, -y)."""
    if y is None:
        x, y, z = x
    return Vector((x, -z, y))


def to_gltf(v):
    return Vector((v.x, v.z, -v.y))


def T(x, y, z):
    return Matrix.Translation((x, y, z))


def R(axis, deg):
    return Matrix.Rotation(math.radians(deg), 4, axis)


def S(x, y=None, z=None):
    if y is None:
        y = z = x
    m = Matrix.Identity(4)
    m[0][0], m[1][1], m[2][2] = x, y, z
    return m


def frame(origin, x_axis=None, y_axis=None, z_axis=None):
    """Build a 4x4 matrix whose columns are the given axes (glTF space)."""
    m = Matrix.Identity(4)
    if x_axis is not None:
        for i in range(3):
            m[i][0] = x_axis[i]
    if y_axis is not None:
        for i in range(3):
            m[i][1] = y_axis[i]
    if z_axis is not None:
        for i in range(3):
            m[i][2] = z_axis[i]
    for i in range(3):
        m[i][3] = origin[i]
    return m


# --------------------------------------------------------------------------- materials

_mats = {}


def material(name):
    """Preview / export material: Principled BSDF with base * vertex colour."""
    if name in _mats:
        return _mats[name]
    spec = MATERIALS[name]
    mat = bpy.data.materials.get(name)
    if mat is not None:
        bpy.data.materials.remove(mat)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True   # previews match Three.js FrontSide; also hints winding bugs
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (80, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    base = hex_lin(spec["base"])
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    bsdf.inputs["Metallic"].default_value = spec.get("metalness", 0.0)
    bsdf.inputs["Roughness"].default_value = spec.get("roughness", 0.5)
    if spec.get("emissive"):
        bsdf.inputs["Emission Color"].default_value = (*hex_lin(spec["emissive"]), 1.0)
        bsdf.inputs["Emission Strength"].default_value = spec.get("emissiveIntensity", 1.0)
    # vertex colour (linear multiplier) * base colour
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    vc.location = (-420, 40)
    rgb = nt.nodes.new("ShaderNodeRGB")
    rgb.outputs[0].default_value = (*base, 1.0)
    rgb.location = (-420, -160)
    vm = nt.nodes.new("ShaderNodeVectorMath")
    vm.operation = "MULTIPLY"
    vm.location = (-180, -40)
    nt.links.new(vc.outputs["Color"], vm.inputs[0])
    nt.links.new(rgb.outputs[0], vm.inputs[1])
    nt.links.new(vm.outputs["Vector"], bsdf.inputs["Base Color"])
    _mats[name] = mat
    return mat


def reset_material_cache():
    _mats.clear()


# --------------------------------------------------------------------------- bmesh core

COL = "Col"


def new_bm():
    bm = bmesh.new()
    bm.loops.layers.float_color.new(COL)
    return bm


def _cl(bm):
    return bm.loops.layers.float_color.get(COL) or bm.loops.layers.float_color.new(COL)


def paint_faces(bm, faces, color):
    cl = _cl(bm)
    for f in faces:
        for l in f.loops:
            l[cl] = (color[0], color[1], color[2], 1.0)


def paint_all(bm, color):
    paint_faces(bm, bm.faces, color)


def _new_face(bm, verts, color, cl):
    try:
        f = bm.faces.new(verts)
    except ValueError:
        return None
    for l in f.loops:
        l[cl] = (color[0], color[1], color[2], 1.0)
    return f


def _tf(mat, p):
    if mat is not None:
        p = mat @ Vector(p)
    return p


# --------------------------------------------------------------------------- primitives


def bm_loft(bm, rings, closed=True, cap_start=False, cap_end=False, color=(1, 1, 1),
            ring_colors=None, mat=None, cap_color=None, flip=False):
    """Loft a list of rings (each a list of glTF-space 3-tuples) into a tube."""
    cl = _cl(bm)
    vrings = []
    for ring in rings:
        vrings.append([bm.verts.new(G(_tf(mat, p))) for p in ring])
    n = len(rings[0])
    faces = []
    rng = range(n) if closed else range(n - 1)
    for i in range(len(vrings) - 1):
        a, b = vrings[i], vrings[i + 1]
        ca = ring_colors[i] if ring_colors else color
        cb = ring_colors[i + 1] if ring_colors else color
        cmid = mix(ca, cb, 0.5)
        for j in rng:
            j2 = (j + 1) % n
            quad = [a[j], a[j2], b[j2], b[j]]
            if flip:
                quad.reverse()
            f = _new_face(bm, quad, cmid, cl)
            if f:
                faces.append(f)
    if cap_start:
        c = cap_color or (ring_colors[0] if ring_colors else color)
        f = _new_face(bm, list(vrings[0]) if flip else list(reversed(vrings[0])), c, cl)
        if f:
            faces.append(f)
    if cap_end:
        c = cap_color or (ring_colors[-1] if ring_colors else color)
        f = _new_face(bm, list(reversed(vrings[-1])) if flip else list(vrings[-1]), c, cl)
        if f:
            faces.append(f)
    return vrings, faces


def bm_lathe(bm, profile, segments, color=(1, 1, 1), ring_colors=None, mat=None, arc=None,
             cap_start=False, cap_end=False, ang_offset=0.0):
    """Lathe a (radius, z) profile around +Z in glTF space.

    profile points with r <= 1e-6 collapse into a pole vertex.  `mat` (4x4 in
    glTF space) re-orients the whole solid.  `arc=(a0, a1)` degrees revolves
    partially (open ends unless cap_start/cap_end create flat fan caps).
    """
    cl = _cl(bm)
    full = arc is None
    if full:
        angs = [ang_offset + 2.0 * math.pi * k / segments for k in range(segments)]
    else:
        a0, a1 = math.radians(arc[0]), math.radians(arc[1])
        angs = [ang_offset + a0 + (a1 - a0) * k / segments for k in range(segments + 1)]
    na = len(angs)

    def color_at(i):
        return ring_colors[i] if ring_colors is not None else color

    def mk(x, y, z):
        return bm.verts.new(G(_tf(mat, (x, y, z))))

    rows = []
    for i, (r, z) in enumerate(profile):
        if r <= 1e-6:
            rows.append(([mk(0.0, 0.0, z)], True))
        else:
            rows.append(([mk(r * math.cos(a), r * math.sin(a), z) for a in angs], False))

    faces = []
    cols = segments if full else segments
    for i in range(len(rows) - 1):
        va, pa = rows[i]
        vb, pb = rows[i + 1]
        cmid = mix(color_at(i), color_at(i + 1), 0.5)
        if pa and pb:
            continue
        if pa and not pb:
            for k in range(cols):
                k2 = (k + 1) % na if full else k + 1
                f = _new_face(bm, [va[0], vb[k2], vb[k]], cmid, cl)
                if f:
                    faces.append(f)
        elif pb and not pa:
            for k in range(cols):
                k2 = (k + 1) % na if full else k + 1
                f = _new_face(bm, [va[k], va[k2], vb[0]], cmid, cl)
                if f:
                    faces.append(f)
        else:
            for k in range(cols):
                k2 = (k + 1) % na if full else k + 1
                f = _new_face(bm, [va[k], va[k2], vb[k2], vb[k]], cmid, cl)
                if f:
                    faces.append(f)
    if not full:
        if cap_start and not rows[0][1]:
            f = _new_face(bm, list(reversed(rows[0][0])), color_at(0), cl)
            if f:
                faces.append(f)
        if cap_end and not rows[-1][1]:
            f = _new_face(bm, list(rows[-1][0]), color_at(-1), cl)
            if f:
                faces.append(f)
    return faces


def bm_box(bm, center, size, color=(1, 1, 1), mat=None, bevel=0.0, bevel_segments=1,
           bevel_color=None, name=None):
    """Axis-aligned box (glTF space) with optional bevel."""
    cl = _cl(bm)
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    corners = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
               (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    pts = []
    for c in corners:
        p = Vector((c[0] + cx, c[1] + cy, c[2] + cz))
        if mat is not None:
            p = mat @ p
        pts.append(p)
    vs = [bm.verts.new(G(p)) for p in pts]
    quads = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    faces = []
    for q in quads:
        f = _new_face(bm, [vs[i] for i in q], color, cl)
        if f:
            faces.append(f)
    if bevel > 0.0:
        edges = list({e for f in faces for e in f.edges})
        prev = set(bm.faces)
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=bevel_segments,
                        affect="EDGES", clamp_overlap=True, profile=0.5, loop_slide=True)
        bc = bevel_color if bevel_color is not None else color
        for f in bm.faces:
            if f not in prev:
                for l in f.loops:
                    l[cl] = (bc[0], bc[1], bc[2], 1.0)
    return faces


def bm_bevel(bm, edges, offset, segments=1, color=None, profile=0.5, clamp=True):
    """bmesh bevel on selected edges; new faces painted with `color`."""
    if not edges:
        return
    cl = _cl(bm)
    prev = set(bm.faces)
    bmesh.ops.bevel(bm, geom=list(edges), offset=offset, offset_type="OFFSET", segments=segments,
                    affect="EDGES", profile=profile, clamp_overlap=clamp, loop_slide=True)
    if color is not None:
        for f in bm.faces:
            if f not in prev:
                for l in f.loops:
                    l[cl] = (color[0], color[1], color[2], 1.0)


def bm_bevel_angle(bm, offset, segments=1, angle_deg=30.0, color=None, profile=0.5):
    edges = [e for e in bm.edges
             if len(e.link_faces) == 2 and e.calc_face_angle(0.0) >= math.radians(angle_deg)]
    bm_bevel(bm, edges, offset, segments=segments, color=color, profile=profile)


def recalc(bm):
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))


def bm_transform(bm, mat, verts=None):
    vs = verts if verts is not None else bm.verts
    for v in vs:
        v.co = mat @ v.co


# --------------------------------------------------------------------------- curves / lathe helpers


def poly_ring(cx, cy, cz, rx, ry, n=12, plane="xy", phase=0.0):
    """Ellipse ring of n points centred at (cx,cy,cz)."""
    pts = []
    for k in range(n):
        a = phase + 2.0 * math.pi * k / n
        u, v = rx * math.cos(a), ry * math.sin(a)
        if plane == "xy":
            pts.append((cx + u, cy + v, cz))
        elif plane == "xz":
            pts.append((cx + u, cy, cz + v))
        else:  # yz
            pts.append((cx, cy + u, cz + v))
    return pts


def rounded_rect(hx, hz, r, n_corner=3, cx=0.0, cz=0.0, y=0.0):
    """Rounded rectangle outline in the XZ plane (glTF, CCW seen from +Y)."""
    r = min(r, hx * 0.98, hz * 0.98)
    pts = []
    # corners: (+x,+z) 0deg..90, (-x,+z) 90..180, (-x,-z) 180..270, (+x,-z) 270..360
    corners = [((hx - r), (hz - r), 0.0), (-(hx - r), (hz - r), 90.0),
               (-(hx - r), -(hz - r), 180.0), ((hx - r), -(hz - r), 270.0)]
    for (ox, oz, a0) in corners:
        for k in range(n_corner + 1):
            a = math.radians(a0 + 90.0 * k / n_corner)
            pts.append((cx + ox + r * math.cos(a), y, cz + oz + r * math.sin(a)))
    return pts


def rounded_rect_y(hx, hy, r, n_corner=2, cx=0.0, cy=0.0, z=0.0):
    """Rounded rectangle outline in the XY plane (glTF, CCW seen from +Z)."""
    r = min(r, hx * 0.98, hy * 0.98)
    pts = []
    corners = [((hx - r), (hy - r), 0.0), (-(hx - r), (hy - r), 90.0),
               (-(hx - r), -(hy - r), 180.0), ((hx - r), -(hy - r), 270.0)]
    for (ox, oy, a0) in corners:
        for k in range(n_corner + 1):
            a = math.radians(a0 + 90.0 * k / n_corner)
            pts.append((cx + ox + r * math.cos(a), cy + oy + r * math.sin(a), z))
    return pts


def airfoil(chord, thick_ratio, camber_ratio=0.0, n_up=8, te_ratio=0.0):
    """NACA-style closed airfoil loop in (chord, thickness) local coords.

    Chord spans [-chord/2, +chord/2] on the first coordinate; thickness is the
    second coordinate (centred on the chord line + camber).  Returns 2*n_up-2
    points ordered upper LE->TE then lower TE->LE (closed, no duplicate TE).
    """
    xs = [0.0, 0.02, 0.07, 0.16, 0.30, 0.50, 0.72, 0.90, 1.0][: n_up + 1]
    if len(xs) < n_up + 1:
        xs = [i / n_up for i in range(n_up + 1)]

    def yt(x):
        if x >= 1.0:
            return te_ratio * 0.5
        return 5.0 * thick_ratio * (0.2969 * math.sqrt(x) - 0.1260 * x - 0.3516 * x * x
                                    + 0.2843 * x ** 3 - 0.1036 * x ** 4)

    def yc(x):
        return 4.0 * camber_ratio * x * (1.0 - x)

    upper = []
    for x in xs:
        upper.append(((x - 0.5) * chord, (yc(x) + yt(x)) * chord))
    lower = []
    for x in reversed(xs[1:-1]):
        lower.append(((x - 0.5) * chord, (yc(x) - yt(x)) * chord))
    if te_ratio > 0.0:
        lower = [((0.5) * chord, (yc(1.0) - te_ratio * 0.5) * chord)] + lower
        return upper + lower
    return upper + lower


# --------------------------------------------------------------------------- bake pipeline


def _add_mod(ob, spec):
    mod = ob.modifiers.new(spec.get("name", spec["type"]), spec["type"])
    for k, v in spec.items():
        if k in ("type", "name"):
            continue
        setattr(mod, k, v)
    return mod


def _apply_color_fn(me, col_attr, fn):
    cn = me.corner_normals
    for li, loop in enumerate(me.loops):
        vi = loop.vertex_index
        p = me.vertices[vi].co
        n = cn[li].vector
        pg = (p.x, p.z, -p.y)
        ng = (n.x, n.z, -n.y)
        c = col_attr.data[li].color
        r, g, b = fn(pg, ng, (c[0], c[1], c[2]))
        col_attr.data[li].color = (clamp(r), clamp(g), clamp(b), 1.0)


def finish_part(name, bm, mat_name, *, modifiers=None, smooth=True, sharp_angle=None,
                flat=False, weighted=True, color_fn=None, keep_sharp=True):
    """Bake a bmesh into a modifier-applied, triangulated Blender part object."""
    me = bpy.data.meshes.new(name)
    cl = bm.loops.layers.float_color.get(COL)
    if cl is None:
        cl = bm.loops.layers.float_color.new(COL)
    if flat:
        for f in bm.faces:
            f.smooth = False
    else:
        for f in bm.faces:
            f.smooth = True
        if sharp_angle is not None and sharp_angle < 179.5:
            thr = math.radians(sharp_angle)
            for e in bm.edges:
                if len(e.link_faces) == 2:
                    e.smooth = e.calc_face_angle(0.0) < thr
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()

    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(material(mat_name))

    for spec in (modifiers or []):
        _add_mod(ob, spec)
    tri = ob.modifiers.new("tri", "TRIANGULATE")
    tri.quad_method = "BEAUTY"
    tri.ngon_method = "BEAUTY"
    tri.min_vertices = 4
    if weighted and not flat:
        wn = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
        wn.keep_sharp = keep_sharp
        wn.weight = 50
        wn.mode = "FACE_AREA_WITH_ANGLE"

    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    baked = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)

    ob.modifiers.clear()
    old = ob.data
    ob.data = baked
    bpy.data.meshes.remove(old)
    baked.name = name

    col = baked.color_attributes.get(COL)
    if col is None:
        col = baked.color_attributes.new(COL, "FLOAT_COLOR", "CORNER")
        for d in col.data:
            d.color = (1.0, 1.0, 1.0, 1.0)
    if color_fn is not None:
        _apply_color_fn(baked, col, color_fn)
    return ob


def join_parts(name, parts):
    """Join baked part objects into one mesh object at the origin."""
    parts = [p for p in parts if p is not None]
    if not parts:
        raise RuntimeError("no parts for " + name)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    ca = ob.data.color_attributes
    if COL not in [c.name for c in ca]:
        raise RuntimeError("joined mesh lost color attribute: " + name)
    idx = [c.name for c in ca].index(COL)
    ca.active_color_index = idx
    ca.render_color_index = idx
    # drop any stray color attributes so the GLB carries exactly one COLOR_0
    for c in list(ca):
        if c.name != COL:
            ca.remove(c)
    return ob


def curve_part(name, pts, radius, mat_name, *, color=(1, 1, 1), resolution=6, bevel_res=2,
                cyclic=False, color_fn=None, modifiers=None, smooth=True, flat=False,
                weighted=True, sharp_angle=None, radii=None, spline="NURBS"):
    """Curve-to-mesh part: sweeps a round bevel along a 3D curve (glTF points)."""
    cu = bpy.data.curves.new(name + "_cu", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_res
    cu.resolution_u = resolution
    cu.use_fill_caps = True
    if spline == "NURBS":
        sp = cu.splines.new("NURBS")
        sp.points.add(len(pts) - 1)
        for i, p in enumerate(pts):
            v = G(*p)
            sp.points[i].co = (v.x, v.y, v.z, 1.0)
            if radii is not None:
                sp.points[i].radius = radii[i]
        sp.use_endpoint_u = True
        sp.order_u = min(4, len(pts))
    elif spline == "BEZIER":
        sp = cu.splines.new("BEZIER")
        sp.bezier_points.add(len(pts) - 1)
        for i, p in enumerate(pts):
            v = G(*p)
            sp.bezier_points[i].co = (v.x, v.y, v.z)
            sp.bezier_points[i].handle_left_type = "AUTO"
            sp.bezier_points[i].handle_right_type = "AUTO"
            if radii is not None:
                sp.bezier_points[i].radius = radii[i]
    else:
        sp = cu.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for i, p in enumerate(pts):
            v = G(*p)
            sp.points[i].co = (v.x, v.y, v.z, 1.0)
    sp.use_cyclic_u = cyclic
    ob_c = bpy.data.objects.new(name + "_curve", cu)
    bpy.context.scene.collection.objects.link(ob_c)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob_c.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=False, depsgraph=dg)
    bpy.data.objects.remove(ob_c)
    bpy.data.curves.remove(cu)
    # wrap in a part object, painting the baked geometry with `color`
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    col = me.color_attributes.new(COL, "FLOAT_COLOR", "CORNER")
    for d in col.data:
        d.color = (color[0], color[1], color[2], 1.0)
    me.materials.append(material(mat_name))
    # bake modifiers / triangulate / weighted normals through finish-like flow
    for spec in (modifiers or []):
        _add_mod(ob, spec)
    tri = ob.modifiers.new("tri", "TRIANGULATE")
    tri.quad_method = "BEAUTY"
    tri.ngon_method = "BEAUTY"
    if weighted and not flat:
        wn = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
        wn.keep_sharp = True
        wn.weight = 50
    if flat:
        for p in me.polygons:
            p.use_smooth = False
    else:
        for p in me.polygons:
            p.use_smooth = True
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    baked = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.clear()
    old = ob.data
    ob.data = baked
    bpy.data.meshes.remove(old)
    baked.name = name
    c2 = baked.color_attributes.get(COL)
    if c2 is None:
        c2 = baked.color_attributes.new(COL, "FLOAT_COLOR", "CORNER")
        for d in c2.data:
            d.color = (color[0], color[1], color[2], 1.0)
    if color_fn is not None:
        _apply_color_fn(baked, c2, color_fn)
    return ob


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def bounds_gltf(ob):
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for v in ob.data.vertices:
        p = to_gltf(v.co)
        for i in range(3):
            if p[i] < mn[i]:
                mn[i] = p[i]
            if p[i] > mx[i]:
                mx[i] = p[i]
    return mn, mx


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    reset_material_cache()


def export_glb(ob, path):
    import os
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.location = (0.0, 0.0, 0.0)
    ob.rotation_euler = (0.0, 0.0, 0.0)
    ob.scale = (1.0, 1.0, 1.0)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_tangents=False,
        export_texcoords=False,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_attributes=False,
    )
