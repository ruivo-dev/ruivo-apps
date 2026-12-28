#!/usr/bin/env node
// verify_biome.mjs — Node-side contract check for the Blood Summit Rush BIOME asset pack.
//
// Run:  node tools/blender/verify_biome.mjs [--out qa-shots/blender/biome/verify-report.txt]
//
// Imports the generated biome runtime modules (no Blender, no DOM), decodes
// every chunk, validates counts/bounds/normals/colours/indices/winding,
// requires positive signed volume on every part (no open sheets, no degenerate
// triangles), exercises both base64 decoder paths, builds THREE.BufferGeometries
// and THREE.Groups through the public biome API, prints a table with per-model
// tris/verts/JS size/bounds/material slots and writes the same summary to a report.
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const MODELS_DIR = path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "biome");
const BASE_MODELS_DIR = path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models");
const indexMod = await import(path.join(MODELS_DIR, "index.js"));
const matsMod = await import(path.join(MODELS_DIR, "materials.js"));
const baseMatsMod = await import(path.join(BASE_MODELS_DIR, "materials.js"));
const codec = await import(path.join(BASE_MODELS_DIR, "codec.js"));

const {
  listBiomeModels, hasBiomeModel, biomeMaterialNames, biomeMaterialSpec, biomeModelInfo, biomePackInfo,
  getBiomeModelData, createBiomeMaterial, createBiomeGeometry, createBiomeObject, disposeBiomeObject,
  disposeBiomeGeometry,
} = indexMod;

const EXPECT = {
  peak_lodge_gate: [1200, 1800],
  needle_spire: [600, 1000],
  giant_ribcage: [1400, 2200],
  red_obelisk: [700, 1200],
  storm_belltower: [900, 1500],
  glass_crown_spire: [1200, 1800],
  blue_bore_arch: [1200, 1800],
  icebreaker_wreck: [1200, 1800],
  avalanche_gate: [500, 900],
  quarry_derrick: [900, 1400],
};
const NEW_SLOTS = ["bone", "snowRoof", "timber", "redRock", "iceBlue", "neonPink", "crystal", "steel", "lantern"];
const MAX_TOTAL_TRIS = 15000;
const MAX_JS_BYTES = 400 * 1024;

const errors = [];
const lines = [];
const fail = (msg) => { errors.push(msg); lines.push("  FAIL " + msg); };
const info = (msg) => lines.push(msg);
const fmt = (x, d = 2) => (Math.abs(x) < 1e-9 ? 0 : x).toFixed(d);

// ------------------------------------------------------------------ codec fallback test
{
  const sample = Buffer.from("BSR-biome-codec-portability").toString("base64");
  const a = codec.decodeBase64(sample);
  const origAtob = globalThis.atob;
  let b;
  try {
    globalThis.atob = undefined;
    b = codec.decodeBase64(sample);
  } finally {
    globalThis.atob = origAtob;
  }
  const same = a.length === b.length && a.every((v, i) => v === b[i]);
  if (!same) fail("codec.decodeBase64 differs between atob and Buffer paths");
  else info(`codec base64 fallback: atob and Buffer paths agree (${a.length} bytes) — reuses ../codec.js`);
}

// ------------------------------------------------------------------ shared materials reuse
{
  for (const k of Object.keys(baseMatsMod.MATERIAL_SPECS)) {
    if (!matsMod.MATERIAL_SPECS[k]) fail(`biome materials missing base slot "${k}"`);
    else if (matsMod.MATERIAL_SPECS[k] !== baseMatsMod.MATERIAL_SPECS[k]) fail(`base slot "${k}" was altered/duplicated`);
  }
  for (const k of NEW_SLOTS) {
    if (!matsMod.BIOME_MATERIAL_SPECS[k]) fail(`missing biome material slot "${k}"`);
    if (!matsMod.MATERIAL_SPECS[k]) fail(`merged MATERIAL_SPECS missing "${k}"`);
  }
  info(`materials: ${Object.keys(baseMatsMod.MATERIAL_SPECS).length} base slots reused from ../materials.js + ` +
       `${Object.keys(matsMod.BIOME_MATERIAL_SPECS).length} biome slots (${NEW_SLOTS.join(", ")})`);
}

// ------------------------------------------------------------------ pack-level checks
const names = listBiomeModels();
info(`pack: ${names.length} biome models, ${biomeMaterialNames().length} available material slots`);
for (const n of Object.keys(EXPECT)) {
  if (!hasBiomeModel(n)) fail(`missing biome model "${n}"`);
  else if (!names.includes(n)) fail(`listBiomeModels() missing "${n}"`);
}
if (names.length !== Object.keys(EXPECT).length) fail(`expected ${Object.keys(EXPECT).length} models, got ${names.length}`);

const pack = biomePackInfo();
info(`pack totals: tris=${pack.totalTris} verts=${pack.totalVerts} base64=${(pack.totalBytes / 1024).toFixed(1)}KB`);
if (pack.totalTris > MAX_TOTAL_TRIS) fail(`total tris ${pack.totalTris} exceeds ${MAX_TOTAL_TRIS}`);
if (pack.totalBytes > MAX_JS_BYTES) fail(`base64 payload ${pack.totalBytes} exceeds ${MAX_JS_BYTES} bytes`);

for (const mn of biomeMaterialNames()) {
  const s = biomeMaterialSpec(mn);
  for (const k of ["baseColor"]) {
    if (!Array.isArray(s[k]) || s[k].length !== 3 || !s[k].every(Number.isFinite)) fail(`material ${mn}: bad ${k}`);
    if (s[k].some((v) => v < 0 || v > 1)) fail(`material ${mn}: ${k} outside 0..1`);
  }
  if (!(s.metalness >= 0 && s.metalness <= 1)) fail(`material ${mn}: metalness out of range`);
  if (!(s.roughness >= 0 && s.roughness <= 1)) fail(`material ${mn}: roughness out of range`);
  if (s.emissive && (!Array.isArray(s.emissive) || s.emissive.length !== 3 || !s.emissive.every(Number.isFinite))) {
    fail(`material ${mn}: bad emissive`);
  }
}

// ------------------------------------------------------------------ per-model checks
info("");
info("MODEL               TRIS  VERTS  JS(KB) PARTS  BOUNDS min .. max (x, y, z, metres)                         VOL(sum)  MAT SLOTS (tris)");
info("------------------- ----- ------ ------- ----- ---------------------------------------------------------- --------  ----------------------------------------");

for (const name of names) {
  const infoM = biomeModelInfo(name);
  const data = getBiomeModelData(name);
  if (!infoM || !data) { fail(`${name}: biomeModelInfo/getBiomeModelData returned null`); continue; }

  // manifest / bounds
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(infoM.bounds.min[i]) || !Number.isFinite(infoM.bounds.max[i])) fail(`${name}: non-finite bounds`);
    if (!(infoM.bounds.max[i] > infoM.bounds.min[i])) fail(`${name}: empty bounds on axis ${i}`);
  }
  const [lo, hi] = EXPECT[name] || [0, 1e9];
  if (infoM.tris < lo || infoM.tris > hi) fail(`${name}: tris ${infoM.tris} outside budget ${lo}-${hi}`);

  let sumTris = 0, sumVerts = 0, sumBytes = 0, sumVol = 0;
  let minPos = [Infinity, Infinity, Infinity], maxPos = [-Infinity, -Infinity, -Infinity];
  let closedComps = 0, openEdges = 0, negComps = 0, degenerate = 0, badAgree = 0, badNormalLen = 0, badIndex = 0;
  const slots = [];

  for (const part of data.parts) {
    const { positions: P, normals: N, colors: C, indices: I, tris, verts } = part;
    sumTris += tris; sumVerts += verts;
    slots.push(`${part.material} ${tris}`);
    badAgree = 0; badNormalLen = 0; badIndex = 0;
    if (P.length !== verts * 3) fail(`${name}/${part.name}: positions length mismatch`);
    if (N.length !== verts * 3) fail(`${name}/${part.name}: normals length mismatch`);
    if (!C) fail(`${name}/${part.name}: missing vertex colours`);
    else if (C.length !== verts * 3) fail(`${name}/${part.name}: colours length mismatch`);
    if (I.length !== tris * 3) fail(`${name}/${part.name}: indices length mismatch`);
    if (!part.materialSpec) fail(`${name}/${part.name}: no materialSpec`);
    if (!biomeMaterialSpec(part.material)) fail(`${name}/${part.name}: material "${part.material}" not in MATERIAL_SPECS`);

    for (let i = 0; i < verts; i++) {
      for (let k = 0; k < 3; k++) {
        const p = P[i * 3 + k];
        if (!Number.isFinite(p)) fail(`${name}/${part.name}: non-finite position at v${i}`);
        minPos[k] = Math.min(minPos[k], p);
        maxPos[k] = Math.max(maxPos[k], p);
        if (!Number.isFinite(N[i * 3 + k])) fail(`${name}/${part.name}: non-finite normal at v${i}`);
        if (C && (!Number.isFinite(C[i * 3 + k]) || C[i * 3 + k] < 0 || C[i * 3 + k] > 1)) {
          fail(`${name}/${part.name}: colour out of range at v${i}`);
        }
      }
      const nl = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      if (Math.abs(nl - 1) > 0.035) badNormalLen++;
    }
    if (badNormalLen) fail(`${name}/${part.name}: ${badNormalLen} normals are not unit length`);

    // per-triangle checks: range, degenerate, winding agreement, signed volume
    let vol6 = 0;
    const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0];
    // weld vertices by decoded position (identical quantized coordinates decode identically)
    const weld = new Map();
    const wid = new Int32Array(verts);
    for (let i = 0; i < verts; i++) {
      const key = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`;
      let w = weld.get(key);
      if (w === undefined) { w = weld.size; weld.set(key, w); }
      wid[i] = w;
    }
    const triW = new Int32Array(tris * 3);
    const triV = new Float64Array(tris);
    for (let t = 0; t < tris; t++) {
      const i0 = I[t * 3], i1 = I[t * 3 + 1], i2 = I[t * 3 + 2];
      if (i0 >= verts || i1 >= verts || i2 >= verts) { badIndex++; continue; }
      triW[t * 3] = wid[i0]; triW[t * 3 + 1] = wid[i1]; triW[t * 3 + 2] = wid[i2];
      for (let k = 0; k < 3; k++) {
        v0[k] = P[i0 * 3 + k]; v1[k] = P[i1 * 3 + k]; v2[k] = P[i2 * 3 + k];
      }
      const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
      const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const area2 = Math.hypot(nx, ny, nz);
      if (area2 < 1e-9) { degenerate++; continue; }
      const gnx = nx / area2, gny = ny / area2, gnz = nz / area2;
      const d0 = gnx * N[i0 * 3] + gny * N[i0 * 3 + 1] + gnz * N[i0 * 3 + 2];
      const d1 = gnx * N[i1 * 3] + gny * N[i1 * 3 + 1] + gnz * N[i1 * 3 + 2];
      const d2 = gnx * N[i2 * 3] + gny * N[i2 * 3 + 1] + gnz * N[i2 * 3 + 2];
      if (d0 < 0 && d1 < 0 && d2 < 0) badAgree++;
      const tv = v0[0] * (v1[1] * v2[2] - v1[2] * v2[1])
               - v0[1] * (v1[0] * v2[2] - v1[2] * v2[0])
               + v0[2] * (v1[0] * v2[1] - v1[1] * v2[0]);
      vol6 += tv;
      triV[t] = tv;
    }
    if (badIndex) fail(`${name}/${part.name}: ${badIndex} indices out of range`);
    if (badAgree) fail(`${name}/${part.name}: ${badAgree} triangles wound opposite to vertex normals`);

    // closedness + per-connected-component positive signed volume via welded topology
    const nw = weld.size;
    const parent = new Int32Array(nw);
    for (let i = 0; i < nw; i++) parent[i] = i;
    const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
    const edges = new Map();
    const bump = (a, b) => {
      if (a === b) { degenerate++; return; }
      const k = a < b ? a + ":" + b : b + ":" + a;
      edges.set(k, (edges.get(k) || 0) + 1);
    };
    for (let t = 0; t < tris; t++) {
      const a = triW[t * 3], b = triW[t * 3 + 1], c = triW[t * 3 + 2];
      if (a === b || b === c || a === c) continue;
      union(a, b); union(b, c);
      bump(a, b); bump(b, c); bump(c, a);
    }
    let partOpen = 0;
    for (const count of edges.values()) if (count % 2 !== 0) partOpen++;
    openEdges += partOpen;
    if (partOpen) fail(`${name}/${part.name}: ${partOpen} open boundary edges (not watertight)`);
    const compVol = new Map();
    const seenRoots = new Set();
    for (let t = 0; t < tris; t++) {
      const a = triW[t * 3];
      if (a === undefined) continue;
      const r = find(a);
      seenRoots.add(r);
      compVol.set(r, (compVol.get(r) || 0) + triV[t]);
    }
    const vol = vol6 / 6;
    sumVol += vol;
    let partNeg = 0;
    for (const r of seenRoots) {
      const cv = compVol.get(r) / 6;
      if (cv <= 0) { partNeg++; fail(`${name}/${part.name}: closed component has non-positive volume ${cv.toFixed(4)} (inside-out winding)`); }
    }
    negComps += partNeg;
    closedComps += seenRoots.size - partNeg;
  }

  if (degenerate) fail(`${name}: ${degenerate} degenerate triangles`);
  if (sumTris !== infoM.tris) fail(`${name}: tris mismatch manifest ${infoM.tris} vs decoded ${sumTris}`);
  if (sumVerts !== infoM.verts) fail(`${name}: verts mismatch manifest ${infoM.verts} vs decoded ${sumVerts}`);
  for (let k = 0; k < 3; k++) {
    if (Math.abs(minPos[k] - infoM.bounds.min[k]) > 2e-3) fail(`${name}: bounds.min[${k}] mismatch ${infoM.bounds.min[k]} vs decoded ${minPos[k]}`);
    if (Math.abs(maxPos[k] - infoM.bounds.max[k]) > 2e-3) fail(`${name}: bounds.max[${k}] mismatch ${infoM.bounds.max[k]} vs decoded ${maxPos[k]}`);
  }
  for (const p of infoM.parts) sumBytes += p.bytes;
  if (sumBytes !== infoM.bytes) fail(`${name}: bytes mismatch manifest ${infoM.bytes} vs parts ${sumBytes}`);

  const mn = infoM.bounds.min, mx = infoM.bounds.max;
  info(`${name.padEnd(19)} ${String(infoM.tris).padStart(5)} ${String(infoM.verts).padStart(6)} ${(infoM.bytes / 1024).toFixed(1).padStart(7)} ${String(infoM.parts.length).padStart(5)}  ` +
       `${mn.map((v) => fmt(v, 2)).join(",")} .. ${mx.map((v) => fmt(v, 2)).join(",")}`.padEnd(58) +
       ` ${sumVol.toFixed(0).padStart(7)}  openEdges=${openEdges} closedSolids=${closedComps}  ${slots.join(", ")}`);

  // ---- API: createBiomeGeometry ------------------------------------------------
  const geo = createBiomeGeometry(name);
  if (geo.parts.length !== infoM.parts.length) fail(`${name}: createBiomeGeometry parts mismatch`);
  let geoTris = 0;
  for (const part of geo.parts) {
    const g = part.geometry;
    for (const attr of ["position", "normal", "color"]) {
      if (!g.getAttribute(attr)) fail(`${name}/${part.name}: geometry missing "${attr}" attribute`);
    }
    if (!g.getIndex()) fail(`${name}/${part.name}: geometry missing index`);
    geoTris += g.index.count / 3;
    if (!g.boundingBox || !Number.isFinite(g.boundingBox.min.x) || !Number.isFinite(g.boundingBox.max.z)) {
      fail(`${name}/${part.name}: geometry bounding box not finite`);
    }
    if (!g.boundingSphere || !Number.isFinite(g.boundingSphere.radius)) fail(`${name}/${part.name}: geometry bounding sphere invalid`);
  }
  if (geoTris !== infoM.tris) fail(`${name}: geometry tris ${geoTris} != ${infoM.tris}`);
  disposeBiomeGeometry(geo);

  // ---- API: createBiomeObject + shared materials ---------------------------------
  const shared = {};
  const obj = createBiomeObject(name, { materials: shared });
  if (obj.children.length !== infoM.parts.length) fail(`${name}: createBiomeObject children mismatch`);
  let objTris = 0;
  for (const child of obj.children) {
    if (!child.isMesh) { fail(`${name}: non-mesh child`); continue; }
    if (!child.material.isMeshStandardMaterial) fail(`${name}: material is not MeshStandardMaterial`);
    if (child.material.vertexColors !== true) fail(`${name}: material.vertexColors not enabled`);
    if (child.material.name !== child.userData.slot) fail(`${name}: material name/slot mismatch`);
    objTris += child.geometry.index.count / 3;
  }
  if (objTris !== infoM.tris) fail(`${name}: object tris ${objTris} != ${infoM.tris}`);

  // ---- API: caller-owned shared material map + tint override ---------------------
  const mats = {};
  for (const p of infoM.parts) mats[p.material] = createBiomeMaterial(p.material, { tint: 0xffcc88 });
  const sharedObj = createBiomeObject(name, { materials: mats });
  for (const child of sharedObj.children) {
    if (child.material !== mats[child.userData.slot]) fail(`${name}: shared material not reused for slot ${child.userData.slot}`);
  }
  for (const k of Object.keys(mats)) mats[k].dispose();
  disposeBiomeObject(obj);
  disposeBiomeObject(sharedObj);

  // ---- source GLB presence -------------------------------------------------------
  const glbPath = path.join(MODELS_DIR, "src", name + ".glb");
  if (!fs.existsSync(glbPath)) fail(`${name}: missing exported source GLB ${path.relative(REPO_ROOT, glbPath)}`);
}

// biome material factory override check
{
  const m = createBiomeMaterial("neonPink", { tint: 0x88ff88, emissiveIntensity: 0.5, roughness: 0.9 });
  if (!m.isMeshStandardMaterial || m.vertexColors !== true || Math.abs(m.roughness - 0.9) > 1e-6 || Math.abs(m.emissiveIntensity - 0.5) > 1e-6) {
    fail("createBiomeMaterial overrides not applied");
  }
  m.dispose();
}

// ------------------------------------------------------------------ summary
info("");
const totalJs = fs.readdirSync(path.join(MODELS_DIR, "models"))
  .filter((f) => f.endsWith(".js"))
  .reduce((a, f) => a + fs.statSync(path.join(MODELS_DIR, "models", f)).size, 0);
info(`on-disk JS model modules: ${(totalJs / 1024).toFixed(1)}KB across ${pack.models.length} files ` +
     `(manifest total base64 payload ${(pack.totalBytes / 1024).toFixed(1)}KB)`);
if (errors.length) {
  info(`RESULT: FAIL (${errors.length} error${errors.length === 1 ? "" : "s"})`);
  for (const e of errors) info("  - " + e);
} else {
  info(`RESULT: PASS — ${names.length} biome models, ${pack.totalTris} tris, ${pack.totalVerts} verts, ` +
       `${(pack.totalBytes / 1024).toFixed(1)}KB base64 payload, all parts closed with positive volume, 0 degenerate tris`);
}

const args = process.argv.slice(2);
let outPath = path.join(REPO_ROOT, "qa-shots", "blender", "biome", "verify-report.txt");
const oi = args.indexOf("--out");
if (oi >= 0 && args[oi + 1]) outPath = args[oi + 1];
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log(`\n[verify] report written to ${path.relative(REPO_ROOT, outPath)}`);
process.exit(errors.length ? 1 : 0);
