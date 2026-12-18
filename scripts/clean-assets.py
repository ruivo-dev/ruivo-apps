#!/usr/bin/env python3
"""Clean downloaded CC0 assets into assets/library/<id>/LOD{0,1,2}.gltf.

Reads untouched originals from assets/originals/*.zip (never modified),
bakes node translations, normalizes scale (target height) and pivot
(grounded at y=0, centred on x/z), drops normal/roughness textures
(only the <=1024 diffuse is kept), and generates LODs by vertex
clustering (grid-averaged vertices, degenerate triangles dropped,
normals recomputed). Stdlib only.

  python3 scripts/clean-assets.py
"""
import json, math, struct, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIG = ROOT / "assets/originals"
LIB = ROOT / "assets/library"

COMP = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2),
        5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

def read_accessor(doc, buf, ai):
    acc = doc["accessors"][ai]
    bv = doc["bufferViews"][acc["bufferView"]]
    fmt, sz = COMP[acc["componentType"]]
    n = NCOMP[acc["type"]]
    stride = bv.get("byteStride", sz * n)
    start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    out = []
    for i in range(acc["count"]):
        vals = struct.unpack_from("<" + fmt * n, buf, start + i * stride)
        out.append(vals)
    return out

def parse_glb(data):
    magic, ver, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not GLB"
    clen, ctype = struct.unpack_from("<II", data, 12)
    doc = json.loads(data[20:20 + clen])
    off = 20 + clen
    blen, btype = struct.unpack_from("<II", data, off)
    return doc, data[off + 8:off + 8 + blen]

def quat_rotate(q, v):
    x, y, z, w = q
    ux, uy, uz = x, y, z
    s = v[0] * (y * w + z * uy - 0)  # placeholder replaced below
    # proper quaternion rotation: v + 2*cross(q.xyz, cross(q.xyz,v) + w*v)
    cx = uy * v[2] - uz * v[1] + w * v[0]
    cy = uz * v[0] - ux * v[2] + w * v[1]
    cz = ux * v[1] - uy * v[0] + w * v[2]
    return (v[0] + 2 * (uy * cz - uz * cy),
            v[1] + 2 * (uz * cx - ux * cz),
            v[2] + 2 * (ux * cy - uy * cx))

def bake_node(doc, buf, node_filter):
    """Return list of primitives with world-space positions."""
    prims = []
    def add_mesh(mi, trans, rot, scale):
        for pr in doc["meshes"][mi]["primitives"]:
            pos = read_accessor(doc, buf, pr["attributes"]["POSITION"])
            uv = read_accessor(doc, buf, pr["attributes"]["TEXCOORD_0"]) if "TEXCOORD_0" in pr["attributes"] else None
            idx = [t[0] for t in read_accessor(doc, buf, pr["indices"])] if "indices" in pr else list(range(len(pos)))
            world = []
            for (x, y, z) in pos:
                v = (x * scale[0], y * scale[1], z * scale[2])
                if rot: v = quat_rotate(rot, v)
                world.append((v[0] + trans[0], v[1] + trans[1], v[2] + trans[2]))
            prims.append({"pos": world, "uv": uv, "idx": idx,
                          "material": pr.get("material"),
                          "group": mi})
    scene_nodes = doc.get("scenes", [{}])[0].get("nodes", list(range(len(doc.get("nodes", [])))))
    def walk(ni, trans=(0, 0, 0), rot=None, scale=(1, 1, 1)):
        node = doc["nodes"][ni]
        t = node.get("translation", [0, 0, 0])
        # parent rotation applied to child translation is ignored (assets use
        # identity or translation-only parents; verified per source).
        nt = (trans[0] + t[0], trans[1] + t[1], trans[2] + t[2])
        nr = node.get("rotation", rot)
        ns = node.get("scale", scale)
        if "mesh" in node and (node_filter is None or node_filter(node.get("name", ""), node["mesh"])):
            add_mesh(node["mesh"], nt, nr, ns)
        for c in node.get("children", []):
            walk(c, nt, nr, ns)
    for ni in scene_nodes:
        walk(ni)
    return prims

def cluster_lod(prims, cell, keep_uv=True):
    """Vertex-cluster one primitive; returns (pos, uv, idx)."""
    pos, idx = prims["pos"], prims["idx"]
    uv = prims["uv"] if keep_uv else None
    if cell <= 0:
        # dedupe exact vertices only
        cmap, npos, nuv, remap = {}, [], [], []
        for i, p in enumerate(pos):
            k = (round(p[0], 6), round(p[1], 6), round(p[2], 6),
                 tuple(round(u, 6) for u in uv[i]) if uv else None)
            if k not in cmap:
                cmap[k] = len(npos); npos.append(list(p))
                if uv: nuv.append(uv[i])
            remap.append(cmap[k])
        order = remap
    else:
        cells = {}
        for i, p in enumerate(pos):
            k = (math.floor(p[0] / cell), math.floor(p[1] / cell), math.floor(p[2] / cell),
                 tuple(round(u * 4) for u in uv[i]) if uv else None)
            cells.setdefault(k, []).append(i)
        npos, nuv, order = [], [], [0] * len(pos)
        for k, members in cells.items():
            j = len(npos)
            npos.append([sum(pos[m][a] for m in members) / len(members) for a in range(3)])
            if uv: nuv.append(tuple(sum(uv[m][a] for m in members) / len(members) for a in range(len(uv[0]))))
            for m in members: order[m] = j
    nidx = []
    for a, b, c in zip(idx[0::3], idx[1::3], idx[2::3]):
        ia, ib, ic = order[a], order[b], order[c]
        if ia != ib and ib != ic and ia != ic:
            nidx += [ia, ib, ic]
    return npos, (nuv if uv else None), nidx

def face_normals(pos, idx):
    nrm = [[0.0, 0.0, 0.0] for _ in pos]
    for a, b, c in zip(idx[0::3], idx[1::3], idx[2::3]):
        ax, ay, az = pos[a]; bx, by, bz = pos[b]; cx, cy, cz = pos[c]
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        for i in (a, b, c):
            nrm[i][0] += nx; nrm[i][1] += ny; nrm[i][2] += nz
    out = []
    for n in nrm:
        l = math.sqrt(sum(v * v for v in n)) or 1.0
        out.append(tuple(v / l for v in n))
    return out

def write_gltf(out_dir, name, lod_prims, materials, tex_uri):
    """lod_prims: list of dicts {pos, normal, uv, idx, material}. One .bin."""
    bin_data = bytearray()
    buffer_views, accessors = [], []
    def add_view(data_bytes):
        while len(bin_data) % 4: bin_data.append(0)
        off = len(bin_data); bin_data.extend(data_bytes)
        buffer_views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data_bytes)})
        return len(buffer_views) - 1
    def add_acc(data_bytes, comp, typ, count, mn=None, mx=None):
        bv = add_view(data_bytes)
        acc = {"bufferView": bv, "componentType": comp, "type": typ, "count": count}
        if mn is not None: acc["min"] = mn; acc["max"] = mx
        accessors.append(acc); return len(accessors) - 1
    meshes = []
    for lp in lod_prims:
        pos = lp["pos"]
        mn = [min(p[a] for p in pos) for a in range(3)]
        mx = [max(p[a] for p in pos) for a in range(3)]
        attrs = {
            "POSITION": add_acc(struct.pack("<" + "f" * len(pos) * 3, *[v for p in pos for v in p]), 5126, "VEC3", len(pos), mn, mx),
            "NORMAL": add_acc(struct.pack("<" + "f" * len(lp["normal"]) * 3, *[v for p in lp["normal"] for v in p]), 5126, "VEC3", len(lp["normal"])),
        }
        if lp.get("uv"):
            attrs["TEXCOORD_0"] = add_acc(struct.pack("<" + "f" * len(lp["uv"]) * 2, *[v for p in lp["uv"] for v in p]), 5126, "VEC2", len(lp["uv"]))
        prim = {"attributes": attrs,
                "indices": add_acc(struct.pack("<" + "I" * len(lp["idx"]), *lp["idx"]), 5125, "SCALAR", len(lp["idx"])),
                "material": lp["material"]}
        meshes.append({"name": name, "primitives": [prim]})
    doc = {"asset": {"version": "2.0", "generator": "lumen-drift clean-assets.py"},
           "scene": 0, "scenes": [{"nodes": list(range(len(meshes)))}],
           "nodes": [{"mesh": i, "name": f"{name}_{i}"} for i in range(len(meshes))],
           "meshes": meshes, "materials": materials,
           "buffers": [{"uri": f"{name}.bin", "byteLength": len(bin_data)}],
           "bufferViews": buffer_views, "accessors": accessors}
    if tex_uri:
        doc["textures"] = [{"source": 0}]
        doc["images"] = [{"uri": tex_uri, "mimeType": "image/jpeg"}]
    (out_dir / f"{name}.gltf").write_text(json.dumps(doc))
    (out_dir / f"{name}.bin").write_bytes(bytes(bin_data))

def normalize(prims, target_h):
    allp = [p for pr in prims for p in pr["pos"]]
    mn = [min(p[a] for p in allp) for a in range(3)]
    mx = [max(p[a] for p in allp) for a in range(3)]
    h = mx[1] - mn[1] or 1.0
    s = target_h / h
    cx, cz = (mn[0] + mx[0]) / 2, (mn[2] + mx[2]) / 2
    for pr in prims:
        pr["pos"] = [((p[0] - cx) * s, (p[1] - mn[1]) * s, (p[2] - cz) * s) for p in pr["pos"]]
    return target_h

def process(spec):
    zpath = ORIG / spec["zip"]
    z = zipfile.ZipFile(zpath)
    entry = spec["entry"]
    if entry.endswith(".glb"):
        doc, buf = parse_glb(z.read(entry))
    else:
        doc = json.loads(z.read(entry))
        buf = z.read(spec["bin_entry"])
    prims = bake_node(doc, buf, spec.get("node_filter"))
    target_h = normalize(prims, spec["target_h"])
    out = LIB / spec["id"]; out.mkdir(parents=True, exist_ok=True)
    mats_in = doc.get("materials", [])
    if spec.get("texture"):
        tex_bytes = z.read(spec["texture_entry"])
        (out / spec["texture"]).parent.mkdir(parents=True, exist_ok=True)
        (out / spec["texture"]).write_bytes(tex_bytes)
        materials = [{"name": spec["id"], "doubleSided": True,
                      "alphaCutoff": 0.5, "alphaMode": "MASK" if spec.get("alpha") else "OPAQUE",
                      "pbrMetallicRoughness": {"baseColorTexture": {"index": 0},
                                                "metallicFactor": 0.0, "roughnessFactor": 1.0}}]
        mat_of_group = lambda g: 0
        tex_uri = spec["texture"]
    else:
        materials = []
        for m in mats_in:
            pbr = m.get("pbrMetallicRoughness", {})
            materials.append({"name": m.get("name", "mat"), "doubleSided": bool(m.get("doubleSided")),
                              "pbrMetallicRoughness": {"baseColorFactor": pbr.get("baseColorFactor", [1, 1, 1, 1]),
                                                        "metallicFactor": 0.0, "roughnessFactor": 1.0}})
        # first-seen order of materials used by baked prims
        remap = {}
        for pr in prims:
            if pr["material"] not in remap:
                remap[pr["material"]] = len(remap)
        mat_of_group = None
        tex_uri = None
    stats = {}
    keep_uv = bool(tex_uri)
    for lod, frac in enumerate(spec["lods"]):
        cell = target_h * frac
        lod_prims = []
        tris = 0
        for pr in prims:
            pos, uv, idx = cluster_lod(pr, cell, keep_uv)
            if not idx: continue
            tris += len(idx) // 3
            mat_idx = 0 if tex_uri else remap[pr["material"]]
            lod_prims.append({"pos": pos, "uv": uv, "idx": idx,
                              "normal": face_normals(pos, idx), "material": mat_idx})
        if not tex_uri:
            # rebuild material list in remap order
            mats_sorted = [None] * len(remap)
            for old, new in remap.items(): mats_sorted[new] = materials[old if old is not None else 0]
            cur_mats = mats_sorted
        else:
            cur_mats = materials
        write_gltf(out, f"LOD{lod}", lod_prims, cur_mats, tex_uri)
        stats[f"LOD{lod}"] = tris
    total0 = [p for p in prims]
    print(f"{spec['id']}: height={target_h} prims={len(prims)} tris={stats}")
    return stats

SPECS = [
    {"id": "kenney-pine-round-a", "zip": "kenney_nature-kit.zip",
     "entry": "Models/GLTF format/tree_pineRoundA.glb", "target_h": 7.0,
     "lods": [0.0, 0.10, 0.25]},
    {"id": "kenney-rock-large-a", "zip": "kenney_nature-kit.zip",
     "entry": "Models/GLTF format/rock_largeA.glb", "target_h": 1.6,
     "lods": [0.0, 0.35, 0.62]},
    {"id": "polyhaven-fern-02", "zip": "polyhaven-fern_02-1k.zip",
     "entry": "fern_02_1k.gltf", "bin_entry": "fern_02.bin", "target_h": 1.1,
     "texture": "textures/fern_02-diff-1k.jpg",
     "texture_entry": "fern_02_diff_1k.jpg", "alpha": True,
     "lods": [0.0, 0.09, 0.20]},
    {"id": "polyhaven-rock-moss-01", "zip": "polyhaven-rock_moss_set_01-1k.zip",
     "entry": "rock_moss_set_01_1k.gltf", "bin_entry": "rock_moss_set_01.bin",
     "target_h": 1.8, "node_filter": lambda name, mi: name.endswith("rock01"),
     "texture": "textures/rock_moss_set_01-diff-1k.jpg",
     "texture_entry": "rock_moss_set_01_diff_1k.jpg",
     "lods": [0.0, 0.07, 0.17]},
]

if __name__ == "__main__":
    for spec in SPECS:
        if not (ORIG / spec["zip"]).exists():
            print(f"MISSING original {spec['zip']} (see assets/library/MANIFEST.md)", file=sys.stderr); sys.exit(1)
        process(spec)
    print("done")
