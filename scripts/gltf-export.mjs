#!/usr/bin/env node
// LD-032 glTF pipeline prototype: export a parasol-hero mesh to a single-file
// glTF 2.0 (embedded base64 buffer, vertex colors, no textures, no external
// dependencies). Blender is not installed in this environment, so this script
// stands in for a DCC export: it produces the same file format a Blender
// glTF export would, so the runtime/validation questions can be tested.
//
//   node scripts/gltf-export.mjs [out.gltf]
//
// The mesh is the same shape family as apps/lumen-drift/heroes.js: a tapered
// trunk, a scalloped umbrella canopy with a painted underside, and three
// lantern bells. ~400 triangles, one draw call.

import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] || "docs/assets/parasol-hero.gltf");
const TAU = Math.PI * 2;

const positions = [];
const normals = [];
const colors = [];
const indices = [];

const C = {
  barkDark: [0.30, 0.22, 0.16],
  barkLight: [0.85, 0.71, 0.53],
  canopyDeep: [0.33, 0.39, 0.25],
  canopyMid: [0.55, 0.61, 0.36],
  canopyRim: [0.95, 0.90, 0.74],
  underWarm: [0.66, 0.53, 0.42],
  underDark: [0.43, 0.35, 0.30],
  bell: [1.0, 0.80, 0.55],
};

function pushVertex(x, y, z, nx, ny, nz, col) {
  positions.push(x, y, z);
  normals.push(nx, ny, nz);
  colors.push(col[0], col[1], col[2]);
  return positions.length / 3 - 1;
}

function lerp(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// ---------- trunk: tapered 6-sided tube following an S-curve ----------
const trunkPts = [[0, -0.2, 0], [0.18, 1.2, 0.05], [-0.1, 2.5, 0.02], [0.2, 3.8, 0.06], [0.05, 4.9, 0]];
const rings = 5;
const sides = 6;
const trunkBase = positions.length / 3;
for (let r = 0; r < rings; r++) {
  const t = r / (rings - 1);
  const p = trunkPts[Math.min(trunkPts.length - 1, Math.round(t * (trunkPts.length - 1)))];
  const rad = 0.3 * (1 - t * 0.65);
  for (let s = 0; s < sides; s++) {
    const a = (s / sides) * TAU;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    pushVertex(p[0] + cx * rad, p[1], p[2] + cz * rad, cx, 0.15, cz, lerp(C.barkDark, C.barkLight, t));
  }
}
for (let r = 0; r < rings - 1; r++) {
  for (let s = 0; s < sides; s++) {
    const a = trunkBase + r * sides + s;
    const b = trunkBase + r * sides + ((s + 1) % sides);
    const c = a + sides;
    const d = b + sides;
    indices.push(a, c, b, b, c, d);
  }
}

// ---------- canopy: scalloped umbrella, top + painted underside ----------
function canopy(radius, height, y, lobes, seed) {
  const seg = 14;
  const rows = 4;
  const droop = radius * 0.2;
  const tilt = 0.14;
  function ringPoint(t, a) {
    const lob = 1 + 0.13 * Math.cos(lobes * a + seed) * t * t;
    const rad = radius * t * lob;
    const yy = y + height * (1 - t * t) - droop * t * t * t + tilt * Math.cos(a + seed * 1.7) * t * t;
    return { x: Math.cos(a) * rad, y: yy, z: Math.sin(a) * rad };
  }
  const topBase = positions.length / 3;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * TAU;
      const p = ringPoint(t, a);
      const n = [Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35];
      const nl = Math.hypot(n[0], n[1], n[2]);
      pushVertex(p.x, p.y, p.z, n[0] / nl, n[1] / nl, n[2] / nl, lerp(lerp(C.canopyDeep, C.canopyMid, t), C.canopyRim, Math.pow(t, 4)));
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const a = topBase + r * (seg + 1) + s;
      const b = a + 1;
      const c = a + seg + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const underBase = positions.length / 3;
  for (let r = 0; r < rows; r++) {
    const t = 1 - r / (rows - 1);
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * TAU;
      const p = ringPoint(t, a);
      const under = 0.06 + 0.05 * Math.pow(t, 1.6);
      pushVertex(p.x * (1 - 0.02 * t), p.y - under, p.z * (1 - 0.02 * t), -Math.cos(a) * 0.3, -1, -Math.sin(a) * 0.3, lerp(C.underWarm, C.underDark, 0.3 + t * 0.6));
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const a = underBase + r * (seg + 1) + s;
      const b = a + 1;
      const c = a + seg + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  // rim seal
  const topRim = topBase + (rows - 1) * (seg + 1);
  for (let s = 0; s < seg; s++) {
    const a = topRim + s;
    const b = a + 1;
    const c = underBase + s;
    const d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
}

canopy(3.2, 1.35, 4.7, 5, 0.6);
canopy(1.95, 0.95, 6.0, 6, 2.3);
canopy(1.05, 0.66, 7.0, 4, 4.1);

// ---------- three hanging bells ----------
for (let i = 0; i < 3; i++) {
  const a = 0.6 + (i / 3) * TAU;
  const bx = Math.cos(a) * 2.6;
  const bz = Math.sin(a) * 2.6;
  const top = 4.3;
  const drop = 1.1 + i * 0.12;
  const coneBase = positions.length / 3;
  const seg = 5;
  for (let s = 0; s <= seg; s++) {
    const ca = (s / seg) * TAU;
    const cx = Math.cos(ca) * 0.13;
    const cz = Math.sin(ca) * 0.13;
    pushVertex(bx + cx, top - drop, bz + cz, cx, 0.2, cz, C.bell);
  }
  const tip = pushVertex(bx, top - drop - 0.34, bz, 0, -1, 0, lerp(C.bell, C.canopyDeep, 0.4));
  for (let s = 0; s < seg; s++) indices.push(coneBase + s, tip, coneBase + s + 1);
  const stemBase = positions.length / 3;
  for (let s = 0; s < 2; s++) {
    pushVertex(bx, top - (drop * s) / 1, bz, 0, 1, 0, C.underDark);
  }
  indices.push(stemBase, stemBase + 1, tip);
}

// ---------- pack glTF ----------
const posArr = new Float32Array(positions);
const norArr = new Float32Array(normals);
const colArr = new Float32Array(colors);
const idxArr = new Uint16Array(indices);

function minMax(arr) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < arr.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (arr[i + k] < min[k]) min[k] = arr[i + k];
      if (arr[i + k] > max[k]) max[k] = arr[i + k];
    }
  }
  return { min, max };
}
const posBounds = minMax(posArr);

function pad4(n) { return (n + 3) & ~3; }
const posBytes = posArr.byteLength;
const norBytes = norArr.byteLength;
const colBytes = colArr.byteLength;
const idxBytes = idxArr.byteLength;
const offNor = pad4(posBytes);
const offCol = pad4(offNor + norBytes);
const offIdx = pad4(offCol + colBytes);
const total = pad4(offIdx + idxBytes);
const buffer = Buffer.alloc(total);
Buffer.from(posArr.buffer).copy(buffer, 0);
Buffer.from(norArr.buffer).copy(buffer, offNor);
Buffer.from(colArr.buffer).copy(buffer, offCol);
Buffer.from(idxArr.buffer).copy(buffer, offIdx);

const gltf = {
  asset: { version: "2.0", generator: "Lumen Drift scripts/gltf-export.mjs (LD-032)" },
  scene: 0,
  scenes: [{ name: "ParasolHero", nodes: [0] }],
  nodes: [{ name: "ParasolHero", mesh: 0 }],
  meshes: [{
    name: "ParasolHero",
    primitives: [{
      attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
      indices: 3,
      material: 0,
      mode: 4,
    }],
  }],
  materials: [{
    name: "GouacheVertexColor",
    doubleSided: true,
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.92 },
  }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: posArr.length / 3, type: "VEC3", min: posBounds.min, max: posBounds.max },
    { bufferView: 1, componentType: 5126, count: norArr.length / 3, type: "VEC3" },
    { bufferView: 2, componentType: 5126, count: colArr.length / 3, type: "VEC3" },
    { bufferView: 3, componentType: 5123, count: idxArr.length, type: "SCALAR" },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: posBytes, target: 34962 },
    { buffer: 0, byteOffset: offNor, byteLength: norBytes, target: 34962 },
    { buffer: 0, byteOffset: offCol, byteLength: colBytes, target: 34962 },
    { buffer: 0, byteOffset: offIdx, byteLength: idxBytes, target: 34963 },
  ],
  buffers: [{ byteLength: total, uri: "data:application/octet-stream;base64," + buffer.toString("base64") }],
};

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(gltf, null, 2) + "\n");
const tris = idxArr.length / 3;
console.log(JSON.stringify({
  out,
  bytes: fs.statSync(out).size,
  vertices: posArr.length / 3,
  triangles: tris,
  bounds: posBounds,
}, null, 2));
