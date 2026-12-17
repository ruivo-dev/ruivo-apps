#!/usr/bin/env node
// LD-032 glTF pipeline test: a dependency-free sanity check for a .gltf file.
// It does not render: it validates the parts a runtime loader depends on
// (buffers, bufferViews, accessors, primitives, materials, index ranges) and
// prints a summary with triangle count and bounds.
//
//   node scripts/gltf-check.mjs docs/assets/parasol-hero.gltf
//
// Exit code 0 = valid file, 1 = invalid (with the reasons on stderr).

import fs from "node:fs";

const file = process.argv[2];
const errors = [];
function fail(msg) { errors.push(msg); }

if (!file) {
  console.error("usage: node scripts/gltf-check.mjs <file.gltf>");
  process.exit(2);
}

const json = JSON.parse(fs.readFileSync(file, "utf8"));
if (!json.asset || json.asset.version !== "2.0") fail("asset.version must be 2.0");

const COMPONENT = {
  5120: { bytes: 1, read: (b, o) => b.readInt8(o) },
  5121: { bytes: 1, read: (b, o) => b.readUInt8(o) },
  5122: { bytes: 2, read: (b, o) => b.readInt16LE(o) },
  5123: { bytes: 2, read: (b, o) => b.readUInt16LE(o) },
  5125: { bytes: 4, read: (b, o) => b.readUInt32LE(o) },
  5126: { bytes: 4, read: (b, o) => b.readFloatLE(o) },
};
const TYPE_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

// ---------- buffers (embedded data URIs only: no network in the test) ----------
const buffers = (json.buffers || []).map((buf, i) => {
  if (!buf.uri || !buf.uri.startsWith("data:")) {
    fail(`buffer ${i}: only embedded data URIs are supported`);
    return Buffer.alloc(0);
  }
  const comma = buf.uri.indexOf(",");
  const meta = buf.uri.slice(5, comma);
  const payload = buf.uri.slice(comma + 1);
  const data = meta.includes("base64") ? Buffer.from(payload, "base64") : Buffer.from(decodeURIComponent(payload));
  if (data.length !== buf.byteLength) fail(`buffer ${i}: byteLength ${buf.byteLength} != decoded ${data.length}`);
  return data;
});

// ---------- bufferViews ----------
const views = (json.bufferViews || []).map((view, i) => {
  const buf = buffers[view.buffer];
  if (!buf) fail(`bufferView ${i}: missing buffer ${view.buffer}`);
  const start = view.byteOffset || 0;
  if (start + view.byteLength > (buf ? buf.length : 0)) fail(`bufferView ${i}: range exceeds buffer`);
  return { start, length: view.byteLength, stride: view.byteStride };
});

// ---------- accessors ----------
function readAccessor(index) {
  const acc = (json.accessors || [])[index];
  if (!acc) { fail(`accessor ${index}: missing`); return null; }
  const comp = COMPONENT[acc.componentType];
  const ncomp = TYPE_COUNT[acc.type];
  if (!comp || !ncomp) { fail(`accessor ${index}: bad componentType/type`); return null; }
  const view = views[acc.bufferView];
  if (!view) { fail(`accessor ${index}: missing bufferView`); return null; }
  const buf = buffers[(json.bufferViews || [])[acc.bufferView].buffer];
  const base = view.start + (acc.byteOffset || 0);
  const stride = view.stride || comp.bytes * ncomp;
  const need = stride * (acc.count - 1) + comp.bytes * ncomp;
  if ((acc.byteOffset || 0) + need > view.length) fail(`accessor ${index}: range exceeds bufferView`);
  return {
    acc, comp, ncomp, stride,
    read(i, k) { return comp.read(buf, base + i * stride + k * comp.bytes); },
  };
}

// ---------- meshes / primitives ----------
const summary = { file, meshes: 0, primitives: 0, vertices: 0, triangles: 0, materials: (json.materials || []).length, bounds: null };
for (let mi = 0; mi < (json.meshes || []).length; mi++) {
  const mesh = json.meshes[mi];
  summary.meshes++;
  for (let pi = 0; pi < (mesh.primitives || []).length; pi++) {
    const prim = mesh.primitives[pi];
    summary.primitives++;
    if (prim.mode !== undefined && prim.mode !== 4) fail(`mesh ${mi} primitive ${pi}: only TRIANGLES (mode 4) supported`);
    if (prim.material !== undefined && !(json.materials || [])[prim.material]) fail(`mesh ${mi} primitive ${pi}: missing material ${prim.material}`);
    const pos = readAccessor(prim.attributes.POSITION);
    if (!pos) continue;
    summary.vertices += pos.acc.count;
    if (!pos.acc.min || !pos.acc.max) fail(`POSITION accessor ${prim.attributes.POSITION}: min/max required`);
    summary.bounds = summary.bounds || { min: pos.acc.min, max: pos.acc.max };
    if (prim.attributes.NORMAL === undefined) fail(`mesh ${mi} primitive ${pi}: NORMAL missing (gouache shading needs it)`);
    if (prim.indices !== undefined) {
      const idx = readAccessor(prim.indices);
      if (!idx) continue;
      if (idx.acc.type !== "SCALAR") fail(`index accessor ${prim.indices}: must be SCALAR`);
      summary.triangles += idx.acc.count / 3;
      if (idx.acc.count % 3 !== 0) fail(`index accessor ${prim.indices}: count not a multiple of 3`);
      let bad = 0;
      for (let i = 0; i < idx.acc.count; i++) {
        if (idx.read(i, 0) >= pos.acc.count) bad++;
      }
      if (bad) fail(`mesh ${mi} primitive ${pi}: ${bad} indices outside vertex range`);
    } else {
      summary.triangles += pos.acc.count / 3;
    }
  }
}

if (errors.length) {
  console.error("INVALID " + file);
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log(JSON.stringify(summary, null, 2));
