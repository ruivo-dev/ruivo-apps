#!/usr/bin/env node
// verify_pilot.mjs — Node-side contract check for the Blood Summit Rush PILOT
// detail-kit asset pack.
//
// Run:  node tools/blender/verify_pilot.mjs [--out qa-shots/blender/pilot/verify-report.txt]
//
// Imports the generated pilot runtime modules (no Blender, no DOM), decodes
// every chunk, validates counts/bounds/normals/colours/indices/winding,
// requires every welded connected component to be watertight with positive
// signed volume, zero degenerate triangles, finite bounds, exercises both
// base64 decoder paths, builds THREE.BufferGeometries and THREE.Groups through
// the public pilot API, and writes the report to qa-shots/blender/pilot/.
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const MODELS_DIR = path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models");
const PILOT_DIR = path.join(MODELS_DIR, "pilot");
const indexMod = await import(path.join(PILOT_DIR, "index.js"));
const matsMod = await import(path.join(PILOT_DIR, "materials.js"));
const baseMatsMod = await import(path.join(MODELS_DIR, "materials.js"));
const codec = await import(path.join(MODELS_DIR, "codec.js"));

const {
  listPilotModels, hasPilotModel, pilotMaterialNames, pilotMaterialSpec, pilotModelInfo, pilotPackInfo,
  getPilotModelData, createPilotMaterial, createPilotGeometry, createPilotObject,
  disposePilotObject, disposePilotGeometry, PILOT_LIVERY_SLOTS,
} = indexMod;

const EXPECT = {
  helmet_detail: [1500, 2200],
  visor_detail: [300, 700],
  pack_detail: [900, 1500],
  harness_detail: [500, 900],
  boot_detail: [300, 600],
  glove_detail: [250, 500],
};
const NEW_SLOTS = ["pilotShell", "pilotSuit", "pilotAccent", "visorGlass", "rubberGrip", "webbing", "alloy"];
const MAX_TOTAL_TRIS = 6000;
const MAX_JS_BYTES = 200 * 1024;

const errors = [];
const lines = [];
const fail = (msg) => { errors.push(msg); lines.push("  FAIL " + msg); };
const info = (msg) => lines.push(msg);
const fmt = (x, d = 3) => (Math.abs(x) < 1e-9 ? 0 : x).toFixed(d);

// ------------------------------------------------------------------ API surface
for (const fn of ["listPilotModels", "pilotModelInfo", "createPilotGeometry", "createPilotObject",
  "createPilotMaterial", "disposePilotObject"]) {
  if (typeof indexMod[fn] !== "function") fail(`pilot/index.js missing required export ${fn}()`);
}
if (!PILOT_LIVERY_SLOTS || PILOT_LIVERY_SLOTS.helmet !== "pilotShell"
  || PILOT_LIVERY_SLOTS.suit !== "pilotSuit" || PILOT_LIVERY_SLOTS.accent !== "pilotAccent") {
  fail("PILOT_LIVERY_SLOTS mapping missing or wrong");
}
if (typeof codec.decodeBase64 !== "function") fail("shared ../codec.js decodeBase64 missing");

// ------------------------------------------------------------------ codec fallback test
{
  const sample = Buffer.from("BSR-pilot-codec-portability").toString("base64");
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
    if (!matsMod.MATERIAL_SPECS[k]) fail(`pilot materials missing base slot "${k}"`);
    else if (matsMod.MATERIAL_SPECS[k] !== baseMatsMod.MATERIAL_SPECS[k]) fail(`base slot "${k}" was altered/duplicated`);
  }
  for (const k of NEW_SLOTS) {
    if (!matsMod.PILOT_MATERIAL_SPECS[k]) fail(`missing pilot material slot "${k}"`);
    if (!matsMod.MATERIAL_SPECS[k]) fail(`merged MATERIAL_SPECS missing "${k}"`);
  }
  info(`materials: ${Object.keys(baseMatsMod.MATERIAL_SPECS).length} base slots reused from ../materials.js + ` +
       `${Object.keys(matsMod.PILOT_MATERIAL_SPECS).length} pilot slots (${NEW_SLOTS.join(", ")})`);
}

// ------------------------------------------------------------------ pack-level checks
const names = listPilotModels();
info(`pack: ${names.length} pilot models, ${pilotMaterialNames().length} available material slots`);
for (const n of Object.keys(EXPECT)) {
  if (!hasPilotModel(n)) fail(`missing pilot model "${n}"`);
  else if (!names.includes(n)) fail(`listPilotModels() missing "${n}"`);
}
if (names.length !== Object.keys(EXPECT).length) fail(`expected ${Object.keys(EXPECT).length} models, got ${names.length}`);

const pack = pilotPackInfo();
info(`pack totals: tris=${pack.totalTris} verts=${pack.totalVerts} base64=${(pack.totalBytes / 1024).toFixed(1)}KB`);
if (pack.totalTris > MAX_TOTAL_TRIS) fail(`total tris ${pack.totalTris} exceeds ${MAX_TOTAL_TRIS}`);
if (pack.totalBytes > MAX_JS_BYTES) fail(`base64 payload ${pack.totalBytes} exceeds ${MAX_JS_BYTES} bytes`);

for (const mn of pilotMaterialNames()) {
  const s = pilotMaterialSpec(mn);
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
info("MODEL           TRIS  VERTS  JS(KB) PARTS  BOUNDS min .. max (x, y, z, flyer-local units)               VOL(sum)  MAT SLOTS (tris)");
info("--------------- ----- ------ ------- ----- ------------------------------------------------------------------ --------  ----------------------------------------");

for (const name of names) {
  const infoM = pilotModelInfo(name);
  const data = getPilotModelData(name);
  if (!infoM || !data) { fail(`${name}: pilotModelInfo/getPilotModelData returned null`); continue; }

  // manifest / bounds
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(infoM.bounds.min[i]) || !Number.isFinite(infoM.bounds.max[i])) fail(`${name}: non-finite bounds`);
    if (!(infoM.bounds.max[i] > infoM.bounds.min[i])) fail(`${name}: empty bounds on axis ${i}`);
  }
  if (!infoM.pivot || !infoM.axes || !infoM.scale) fail(`${name}: missing pivot/axes/scale metadata`);
  const [lo, hi] = EXPECT[name] || [0, 1e9];
  if (infoM.tris < lo || infoM.tris > hi) fail(`${name}: tris ${infoM.tris} outside budget ${lo}-${hi}`);

  let sumTris = 0, sumVerts = 0, sumBytes = 0, sumVol = 0;
  let minPos = [Infinity, Infinity, Infinity], maxPos = [-Infinity, -Infinity, -Infinity];
  let closedComps = 0, openEdges = 0, degenerate = 0;
  const slots = [];

  for (const part of data.parts) {
    const { positions: P, normals: N, colors: C, indices: I, tris, verts } = part;
    sumTris += tris; sumVerts += verts;
    slots.push(`${part.material} ${tris}`);
    let badAgree = 0, badNormalLen = 0, badIndex = 0;
    if (P.length !== verts * 3) fail(`${name}/${part.name}: positions length mismatch`);
    if (N.length !== verts * 3) fail(`${name}/${part.name}: normals length mismatch`);
    if (!C) fail(`${name}/${part.name}: missing vertex colours`);
    else if (C.length !== verts * 3) fail(`${name}/${part.name}: colours length mismatch`);
    if (I.length !== tris * 3) fail(`${name}/${part.name}: indices length mismatch`);
    if (!part.materialSpec) fail(`${name}/${part.name}: no materialSpec`);
    if (!pilotMaterialSpec(part.material)) fail(`${name}/${part.name}: material "${part.material}" not in MATERIAL_SPECS`);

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

    let vol6 = 0;
    const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0];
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
    if (verts > 65535) fail(`${name}/${part.name}: vertex count ${verts} exceeds uint16 indices`);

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
      if (!(cv > 0)) { partNeg++; fail(`${name}/${part.name}: closed component has non-positive volume ${cv.toFixed(6)} (inside-out winding)`); }
    }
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
  if (infoM.parts.length < 3) fail(`${name}: only ${infoM.parts.length} material slots (expected >= 3)`);
  if (openEdges === 0 && degenerate === 0 && closedComps === 0) fail(`${name}: no closed solid components detected`);

  const mn = infoM.bounds.min, mx = infoM.bounds.max;
  info(`${name.padEnd(15)} ${String(infoM.tris).padStart(5)} ${String(infoM.verts).padStart(6)} ${(infoM.bytes / 1024).toFixed(1).padStart(7)} ${String(infoM.parts.length).padStart(5)}  ` +
       `${mn.map((v) => fmt(v, 3)).join(",")} .. ${mx.map((v) => fmt(v, 3)).join(",")}`.padEnd(72) +
       ` ${sumVol.toFixed(5).padStart(8)}  openEdges=${openEdges} closedSolids=${closedComps}  ${slots.join(", ")}`);

  // ---- API: createPilotGeometry ------------------------------------------------
  const geo = createPilotGeometry(name);
  if (geo.parts.length !== infoM.parts.length) fail(`${name}: createPilotGeometry parts mismatch`);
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
  disposePilotGeometry(geo);

  // ---- API: createPilotObject + shared materials ---------------------------------
  const shared = {};
  const obj = createPilotObject(name, { materials: shared });
  if (obj.children.length !== infoM.parts.length) fail(`${name}: createPilotObject children mismatch`);
  let objTris = 0;
  for (const child of obj.children) {
    if (!child.isMesh) { fail(`${name}: non-mesh child`); continue; }
    if (!child.material.isMeshStandardMaterial) fail(`${name}: material is not MeshStandardMaterial`);
    if (child.material.vertexColors !== true) fail(`${name}: material.vertexColors not enabled`);
    if (child.material.name !== child.userData.slot) fail(`${name}: material name/slot mismatch`);
    objTris += child.geometry.index.count / 3;
  }
  if (objTris !== infoM.tris) fail(`${name}: object tris ${objTris} != ${infoM.tris}`);
  disposePilotObject(obj);

  // ---- API: caller-owned shared material map + tint override -----------------------
  const mats = {};
  for (const p of infoM.parts) mats[p.material] = createPilotMaterial(p.material, { tint: 0xff8844 });
  const sharedObj = createPilotObject(name, { materials: mats });
  for (const child of sharedObj.children) {
    if (child.material !== mats[child.userData.slot]) fail(`${name}: shared material not reused for slot ${child.userData.slot}`);
  }
  for (const k of Object.keys(mats)) mats[k].dispose();
  disposePilotObject(sharedObj);

  // ---- source GLB presence --------------------------------------------------------
  const glbPath = path.join(PILOT_DIR, "src", name + ".glb");
  if (!fs.existsSync(glbPath)) fail(`${name}: missing exported source GLB ${path.relative(REPO_ROOT, glbPath)}`);
}

// material factory override checks
{
  const m = createPilotMaterial("pilotAccent", { tint: 0x88ff88, roughness: 0.9, metalness: 0.1 });
  if (!m.isMeshStandardMaterial || m.vertexColors !== true || Math.abs(m.roughness - 0.9) > 1e-6
    || Math.abs(m.metalness - 0.1) > 1e-6) {
    fail("createPilotMaterial overrides not applied");
  }
  const base = pilotMaterialSpec("pilotAccent").baseColor;
  if (Math.abs(m.color.r - base[0]) < 1e-4) fail("createPilotMaterial tint override not applied");
  m.dispose();

  const v = createPilotMaterial("visorGlass", { roughness: 0.2, emissiveIntensity: 0.9, clearcoat: 0.8 });
  if (!v.isMeshStandardMaterial || !v.isMeshPhysicalMaterial) fail("visorGlass should build a MeshPhysicalMaterial");
  if (v.clearcoat !== 0.8) fail("visorGlass clearcoat override not applied");
  if (Math.abs(v.roughness - 0.2) > 1e-6 || Math.abs(v.emissiveIntensity - 0.9) > 1e-6) fail("visorGlass overrides not applied");
  if (v.name !== "visorGlass") fail("visorGlass material name not set");
  v.dispose();

  // tinted livery check: pilotShell * red tint must equal base * red in linear space
  const t = createPilotMaterial("pilotShell", { tint: 0xff0000 });
  const sb = pilotMaterialSpec("pilotShell").baseColor;
  if (Math.abs(t.color.g - sb[1] * 0) > 1e-6 || Math.abs(t.color.r - sb[0]) > 1e-5) fail("livery tint multiply mismatch");
  t.dispose();
}

// ------------------------------------------------------------------ summary + on-disk sizes
info("");
const modelFiles = fs.readdirSync(path.join(PILOT_DIR, "models")).filter((f) => f.endsWith(".js"));
const totalJs = modelFiles.reduce((a, f) => a + fs.statSync(path.join(PILOT_DIR, "models", f)).size, 0);
const idxBytes = fs.statSync(path.join(PILOT_DIR, "index.js")).size;
const matsBytes = fs.statSync(path.join(PILOT_DIR, "materials.js")).size;
const jsAll = totalJs + idxBytes + matsBytes;
info(`on-disk JS: models ${(totalJs / 1024).toFixed(1)}KB (${modelFiles.length} files) + index.js ${(idxBytes / 1024).toFixed(1)}KB ` +
     `+ materials.js ${(matsBytes / 1024).toFixed(1)}KB = ${(jsAll / 1024).toFixed(1)}KB ` +
     `(manifest base64 payload ${(pack.totalBytes / 1024).toFixed(1)}KB)`);
if (totalJs > MAX_JS_BYTES) fail(`on-disk model JS modules ${totalJs} exceed ${MAX_JS_BYTES} bytes`);
if (jsAll > MAX_JS_BYTES) fail(`on-disk pilot JS total ${jsAll} exceeds ${MAX_JS_BYTES} bytes`);

const glbDir = path.join(PILOT_DIR, "src");
for (const n of Object.keys(EXPECT)) {
  if (!fs.existsSync(path.join(glbDir, n + ".glb"))) fail(`missing source GLB ${n}.glb`);
}

if (errors.length) {
  info(`RESULT: FAIL (${errors.length} error${errors.length === 1 ? "" : "s"})`);
  for (const e of errors) info("  - " + e);
} else {
  info(`RESULT: PASS — ${names.length} pilot parts, ${pack.totalTris} tris, ${pack.totalVerts} verts, ` +
       `${(pack.totalBytes / 1024).toFixed(1)}KB base64 payload, all parts watertight with positive signed volume, ` +
       `0 degenerate tris, all 6 GLB sources present`);
}

const args = process.argv.slice(2);
let outPath = path.join(REPO_ROOT, "qa-shots", "blender", "pilot", "verify-report.txt");
const oi = args.indexOf("--out");
if (oi >= 0 && args[oi + 1]) outPath = args[oi + 1];
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log(`\n[verify] report written to ${path.relative(REPO_ROOT, outPath)}`);
process.exit(errors.length ? 1 : 0);
