#!/usr/bin/env python3
"""glb_to_js.py - convert Blender-exported GLBs into the runtime JS asset pack.

Pure Python stdlib (no Blender, no numpy).  Run:

    python3 tools/blender/glb_to_js.py [--src DIR] [--out DIR] [--only a,b]

Reads   apps/blood-summit-rush/render/assets/models/src/<name>.glb
Writes  apps/blood-summit-rush/render/assets/models/
          materials.js      PBR slot specs (from palette.py, linear RGB)
          models/<name>.js  one module per model: bounds/meta + base64 BSM1 chunks
          index.js          runtime API (from tools/blender/index.template.js)

Each mesh primitive is merged per material slot, then quantized:
positions -> uint16 within the primitive bounds, normals -> int8, linear vertex
colours -> uint8, indices -> uint16 (uint32 if needed).  codec.js decodes the
chunks back into Float32Array/Uint16Array at runtime.
"""

import argparse
import base64
import json
import math
import os
import struct
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from palette import MATERIALS, MODEL_ORDER, MODEL_META, TRI_BUDGET, hex_lin  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
DEFAULT_SRC = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "src")
DEFAULT_OUT = os.path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models")
TEMPLATE = os.path.join(SCRIPT_DIR, "index.template.js")

CT = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


# --------------------------------------------------------------------------- GLB parsing

def parse_glb(path):
    data = open(path, "rb").read()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2:
        raise ValueError(f"{path}: not a GLB v2 file")
    off = 12
    js = None
    bin_chunk = b""
    while off < length:
        clen, ctype = struct.unpack_from("<I4s", data, off)
        body = data[off + 8: off + 8 + clen]
        if ctype == b"JSON":
            js = json.loads(body.decode("utf-8"))
        elif ctype == b"BIN\x00":
            bin_chunk = body
        off += 8 + clen + ((4 - clen % 4) % 4 if clen % 4 else 0)
    if js is None:
        raise ValueError(f"{path}: missing JSON chunk")
    return js, bin_chunk


def read_accessor(js, blob, idx):
    acc = js["accessors"][idx]
    bv = js["bufferViews"][acc["bufferView"]]
    fmt, csize = CT[acc["componentType"]]
    nc = NC[acc["type"]]
    count = acc["count"]
    stride = bv.get("byteStride") or nc * csize
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    unpack = struct.Struct("<" + fmt * nc).unpack_from
    out = [unpack(blob, base + i * stride) for i in range(count)]
    normalized = bool(acc.get("normalized", False))
    ct = acc["componentType"]
    if normalized and ct == 5123:
        out = [tuple(v / 65535.0 for v in row) for row in out]
    elif normalized and ct == 5121:
        out = [tuple(v / 255.0 for v in row) for row in out]
    elif normalized and ct == 5120:
        out = [tuple(max(v / 127.0, -1.0) for v in row) for row in out]
    elif normalized and ct == 5122:
        out = [tuple(max(v / 32767.0, -1.0) for v in row) for row in out]
    return out, nc


def mat4_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def node_matrix(node):
    if "matrix" in node:
        m = node["matrix"]
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = node.get("translation", [0, 0, 0])
    q = node.get("rotation", [0, 0, 0, 1])
    s = node.get("scale", [1, 1, 1])
    x, y, z, w = q
    rot = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    m = [[rot[r][c] * s[c] for c in range(3)] + [t[r]] for r in range(3)]
    m.append([0.0, 0.0, 0.0, 1.0])
    return m


IDENT = [[1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]


def is_ident(m):
    return all(abs(m[i][j] - IDENT[i][j]) < 1e-6 for i in range(4) for j in range(4))


def load_glb_model(path):
    """Return list of primitives: {material, positions, normals, colors, indices}."""
    js, blob = parse_glb(path)
    scene = js["scenes"][js.get("scene", 0)]
    prims = []
    world = {}

    def walk(ni, parent):
        node = js["nodes"][ni]
        m = mat4_mul(parent, node_matrix(node))
        if "mesh" in node:
            world[ni] = m
            mesh = js["meshes"][node["mesh"]]
            for p in mesh["primitives"]:
                pos, _ = read_accessor(js, blob, p["attributes"]["POSITION"])
                nrm, _ = read_accessor(js, blob, p["attributes"]["NORMAL"])
                if "COLOR_0" in p["attributes"]:
                    col, cnc = read_accessor(js, blob, p["attributes"]["COLOR_0"])
                    col = [(c[0], c[1], c[2]) for c in col]
                else:
                    col = None
                if "indices" in p:
                    idx = [int(v[0]) for v in read_accessor(js, blob, p["indices"])[0]]
                else:
                    idx = list(range(len(pos)))
                if not is_ident(m):
                    pos = [tuple(sum(m[r][k] * v[k] for k in range(3)) + m[r][3] for r in range(3)) for v in pos]
                    # rotation/scale: transform normals by upper 3x3, then renormalize
                    out_n = []
                    for v in nrm:
                        w = [sum(m[r][k] * v[k] for k in range(3)) for r in range(3)]
                        ln = math.sqrt(sum(x * x for x in w)) or 1.0
                        out_n.append(tuple(x / ln for x in w))
                    nrm = out_n
                mat_name = "metal"
                if "material" in p:
                    mat_name = js["materials"][p["material"]]["name"].split(".")[0]
                prims.append({"material": mat_name, "pos": pos, "nrm": nrm, "col": col, "idx": idx})
        for ch in node.get("children", []):
            walk(ch, m)

    for ni in scene["nodes"]:
        walk(ni, IDENT)

    # merge primitives that share a material slot
    merged = {}
    order = []
    for p in prims:
        m = p["material"]
        if m not in merged:
            merged[m] = {"material": m, "pos": [], "nrm": [], "col": None, "idx": []}
            order.append(m)
        tgt = merged[m]
        if p["col"] is not None:
            if tgt["col"] is None:
                tgt["col"] = [(1.0, 1.0, 1.0)] * len(tgt["pos"])
            tgt["col"].extend(p["col"])
        elif tgt["col"] is not None:
            tgt["col"].extend([(1.0, 1.0, 1.0)] * len(p["pos"]))
        base = len(tgt["pos"])
        tgt["pos"].extend(p["pos"])
        tgt["nrm"].extend(p["nrm"])
        tgt["idx"].extend(i + base for i in p["idx"])
    return [merged[m] for m in order]


# --------------------------------------------------------------------------- quantization

def f32(v):
    return struct.unpack("<f", struct.pack("<f", v))[0]


def clamp01(v):
    return 0.0 if v < 0.0 else 1.0 if v > 1.0 else v


def encode_chunk(pos, nrm, col, idx, name=""):
    vc, ic = len(pos), len(idx)
    if vc > 65535:
        raise ValueError(f"{name}: too many vertices ({vc}) for uint16 indices")
    mn = [f32(min(p[i] for p in pos)) for i in range(3)]
    mx = [f32(max(p[i] for p in pos)) for i in range(3)]
    rng = [mx[i] - mn[i] for i in range(3)]
    flags = (1 if col is not None else 0)
    out = bytearray()
    out += b"BSM1"
    out += struct.pack("<BBHII", flags, 0, 0, vc, ic)
    out += struct.pack("<3f", *mn) + struct.pack("<3f", *mx)
    for p in pos:
        q = [0 if rng[i] <= 0.0 else int(round(clamp01((p[i] - mn[i]) / rng[i]) * 65535)) for i in range(3)]
        q = [0 if v < 0 else 65535 if v > 65535 else v for v in q]
        out += struct.pack("<3H", *q)
    for n in nrm:
        ln = math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) or 1.0
        q = [max(-127, min(127, int(round(n[i] / ln * 127.0)))) for i in range(3)]
        out += struct.pack("<3b", *q)
    if col is not None:
        for c in col:
            out += bytes(max(0, min(255, int(round(clamp01(c[i]) * 255.0)))) for i in range(3))
    out += struct.pack(f"<{ic}H", *idx)
    return bytes(out), mn, mx


# --------------------------------------------------------------------------- emit JS

def js_num(v):
    if abs(v) < 5e-7:
        v = 0.0
    s = f"{v:.6f}".rstrip("0").rstrip(".")
    return s if s else "0"


def js_vec3(v, short=False):
    r = 4 if short else 6
    parts = []
    for x in v:
        if abs(x) < 5e-7:
            x = 0.0
        s = f"{x:.{r}f}".rstrip("0").rstrip(".")
        parts.append(s if s and s != "-0" else "0")
    return "[" + ", ".join(parts) + "]"


def rgb_lin(hex_color):
    return [round(v, 6) for v in hex_lin(hex_color)]


def write_materials_js(out_dir):
    lines = [
        "// materials.js — PBR material slot specs for the Blood Summit Rush asset pack.",
        "// GENERATED by tools/blender/glb_to_js.py from palette.py. Do not edit by hand.",
        "//",
        "// Colours are linear-sRGB (Three.js working colour space): create a material with",
        "//   new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...spec.baseColor),",
        "//     metalness: spec.metalness, roughness: spec.roughness, vertexColors: true,",
        "//     emissive: spec.emissive ? new THREE.Color().setRGB(...spec.emissive) : undefined,",
        "//     emissiveIntensity: spec.emissiveIntensity })",
        "// Geometry vertex colours are linear multipliers on `baseColor`.",
        "export const MATERIAL_SPECS = {",
    ]
    for name, spec in MATERIALS.items():
        base = rgb_lin(spec["base"])
        row = f"  {name}: {{ baseColor: {js_vec3(base, True)}, metalness: {spec.get('metalness', 0.0)}, roughness: {spec.get('roughness', 0.5)}"
        if spec.get("emissive"):
            row += f", emissive: {js_vec3(rgb_lin(spec['emissive']), True)}, emissiveIntensity: {spec.get('emissiveIntensity', 1.0)}"
        row += " },"
        lines.append(row)
    lines.append("};")
    lines.append("")
    with open(os.path.join(out_dir, "materials.js"), "w") as f:
        f.write("\n".join(lines))


def write_model_js(name, glb_path, out_dir, total_budget):
    prims = load_glb_model(glb_path)
    parts = []
    mn_all = [1e9, 1e9, 1e9]
    mx_all = [-1e9, -1e9, -1e9]
    total_tris = 0
    total_verts = 0
    total_bytes = 0
    for p in prims:
        if p["material"] not in MATERIALS:
            raise ValueError(f"{name}: material slot '{p['material']}' missing from palette.py")
        if len(p["idx"]) % 3 != 0:
            raise ValueError(f"{name}/{p['material']}: index count not a multiple of 3")
        chunk, mn, mx = encode_chunk(p["pos"], p["nrm"], p["col"], p["idx"], f"{name}:{p['material']}")
        b64 = base64.b64encode(chunk).decode("ascii")
        tris = len(p["idx"]) // 3
        verts = len(p["pos"])
        parts.append({"material": p["material"], "tris": tris, "verts": verts, "bytes": len(b64),
                      "data": b64, "min": mn, "max": mx})
        for i in range(3):
            mn_all[i] = min(mn_all[i], mn[i])
            mx_all[i] = max(mx_all[i], mx[i])
        total_tris += tris
        total_verts += verts
        total_bytes += len(b64)
    meta = MODEL_META.get(name, {})
    lines = [
        f"// models/{name}.js — GENERATED by tools/blender/glb_to_js.py from src/{name}.glb. Do not edit.",
        f"// bounds are exact primitive AABBs in glTF/Three space (metres, +Y up, -Z forward).",
        "export default {",
        f"  name: {json.dumps(name)},",
        f"  tris: {total_tris},",
        f"  verts: {total_verts},",
        f"  bytes: {total_bytes},",
        f"  bounds: {{ min: {js_vec3(mn_all)}, max: {js_vec3(mx_all)} }},",
        f"  pivot: {json.dumps(meta.get('pivot', ''))},",
        f"  axes: {json.dumps(meta.get('axes', ''))},",
        f"  scale: {json.dumps(meta.get('scale', 'metres'))},",
        "  parts: [",
    ]
    for pt in parts:
        lines.append(f"    {{ material: {json.dumps(pt['material'])}, tris: {pt['tris']}, verts: {pt['verts']}, "
                     f"bytes: {pt['bytes']}, data: {json.dumps(pt['data'])} }},")
    lines.append("  ],")
    lines.append("};")
    lines.append("")
    os.makedirs(os.path.join(out_dir, "models"), exist_ok=True)
    with open(os.path.join(out_dir, "models", name + ".js"), "w") as f:
        f.write("\n".join(lines))
    lo, hi = TRI_BUDGET.get(name, (0, 10 ** 9))
    return {
        "name": name, "tris": total_tris, "verts": total_verts, "bytes": total_bytes,
        "bounds": (mn_all, mx_all), "parts": [(pt["material"], pt["tris"], pt["verts"], pt["bytes"]) for pt in parts],
        "in_budget": lo <= total_tris <= hi, "budget": (lo, hi),
    }


def write_index_js(out_dir, names):
    tpl = open(TEMPLATE).read()
    imports = "\n".join(f'import {n} from "./models/{n}.js";' for n in names)
    mmap = "\n".join(f"  {n}," for n in names)
    body = tpl.replace("/*__IMPORTS__*/", imports).replace("/*__MODEL_MAP__*/", mmap)
    with open(os.path.join(out_dir, "index.js"), "w") as f:
        f.write(body)


def main():
    ap = argparse.ArgumentParser(description="Convert BSR model GLBs to the JS asset pack")
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--only", default="")
    ap.add_argument("--no-index", action="store_true")
    args = ap.parse_args()
    only = [s for s in args.only.split(",") if s]
    names = [n for n in MODEL_ORDER if os.path.exists(os.path.join(args.src, n + ".glb"))]
    if only:
        names = [n for n in names if n in only]
    if not names:
        print("[glb_to_js] no GLBs found in", args.src)
        sys.exit(1)
    os.makedirs(args.out, exist_ok=True)
    write_materials_js(args.out)
    results = []
    for n in names:
        r = write_model_js(n, os.path.join(args.src, n + ".glb"), args.out, TRI_BUDGET.get(n))
        results.append(r)
        lo, hi = r["budget"]
        mn, mx = r["bounds"]
        flag = "OK" if r["in_budget"] else "OUT-OF-BUDGET"
        print(f"[glb_to_js] {n:14s} tris={r['tris']:5d} verts={r['verts']:5d} js={r['bytes']/1024:6.1f}KB "
              f"({flag} {lo}-{hi})  bounds=({mn[0]:.2f},{mn[1]:.2f},{mn[2]:.2f})..({mx[0]:.2f},{mx[1]:.2f},{mx[2]:.2f})")
        for (mat, t, v, b) in r["parts"]:
            print(f"               - {mat:9s} tris={t:5d} verts={v:5d} b64={b/1024:5.1f}KB")
    if not only and not args.no_index:
        write_index_js(args.out, [n for n in MODEL_ORDER if n in names])
        print(f"[glb_to_js] wrote index.js, materials.js, {len(names)} model modules -> {os.path.relpath(args.out, REPO_ROOT)}")
    tot = sum(r["bytes"] for r in results)
    print(f"[glb_to_js] total base64 payload: {tot/1024:.1f}KB across {len(results)} models "
          f"({sum(r['tris'] for r in results)} tris, {sum(r['verts'] for r in results)} verts)")
    if any(not r["in_budget"] for r in results):
        print("[glb_to_js] WARNING: some models are outside their triangle budget")


if __name__ == "__main__":
    main()
