#!/usr/bin/env node
// verify_wingsuit.mjs — Node-side contract check for the Blood Summit Rush WINGSUIT
// detail-kit asset pack.
//
// Run:  node tools/blender/verify_wingsuit.mjs [--out qa-shots/blender/wingsuit/verify-report.txt]
//
// Imports the generated wingsuit runtime modules (no Blender, no DOM), decodes
// every chunk, validates counts/bounds/normals/colours/indices/winding,
// requires every welded connected component to be watertight with positive
// signed volume, zero degenerate triangles, finite bounds, exercises both
// base64 decoder paths, builds THREE.BufferGeometries and THREE.Groups through
// the public wingsuit API, and writes the report to qa-shots/blender/wingsuit/.
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const MODELS_DIR = path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models");
const WINGSUIT_DIR = path.join(MODELS_DIR, "wingsuit");
const indexMod = await import(path.join(WINGSUIT_DIR, "index.js"));
const matsMod = await import(path.join(WINGSUIT_DIR, "materials.js"));
const pilotMatsMod = await import(path.join(MODELS_DIR, "pilot", "materials.js"));
const baseMatsMod = await import(path.join(MODELS_DIR, "materials.js"));
const codec = await import(path.join(MODELS_DIR, "codec.js"));

const {
  listWingsuitModels, hasWingsuitModel, wingsuitMaterialNames, wingsuitMaterialSpec, wingsuitModelInfo, wingsuitPackInfo,
  getWingsuitModelData, createWingsuitMaterial, createWingsuitGeometry, createWingsuitObject,
  disposeWingsuitObject, disposeWingsuitGeometry, WINGSUIT_LIVERY_SLOTS,
} = indexMod;

const EXPECT = {
  body_core: [900, 1800],
  body_neck: [250, 500],
  body_upper_arm: [350, 800],
  body_forearm: [220, 550],
  body_thigh: [350, 800],
  body_shin: [220, 550],
  wing_kestrel: [550, 1250],
  wing_swift: [550, 1250],
  wing_albatross: [550, 1250],
  wing_harrier: [550, 1250],
  wing_merlin: [550, 1250],
  wing_condor: [550, 1250],
  wing_kite: [550, 1250],
  wing_raven: [550, 1250],
};
const NEW_SLOTS = ["wingsuitSuit", "wingsuitDark", "wingsuitAccent", "wingsuitMembrane", "wingsuitSeam", "wingsuitTrim", "wingsuitGlow"];
const MAX_TOTAL_TRIS = 12000;
const MAX_JS_BYTES = 320 * 1024;

const errors = [];
const lines = [];
const fail = (msg) => { errors.push(msg); lines.push("  FAIL " + msg); };
const info = (msg) => lines.push(msg);
const fmt = (x, d = 3) => (Math.abs(x) < 1e-9 ? 0 : x).toFixed(d);

// ------------------------------------------------------------------ API surface
for (const fn of ["listWingsuitModels", "wingsuitModelInfo", "createWingsuitGeometry", "createWingsuitObject",
  "createWingsuitMaterial", "disposeWingsuitObject"]) {
  if (typeof indexMod[fn] !== "function") fail(`wingsuit/index.js missing required export ${fn}()`);
}
if (!WINGSUIT_LIVERY_SLOTS || WINGSUIT_LIVERY_SLOTS.suit !== "wingsuitSuit"
  || WINGSUIT_LIVERY_SLOTS.dark !== "wingsuitDark" || WINGSUIT_LIVERY_SLOTS.accent !== "wingsuitAccent"
  || WINGSUIT_LIVERY_SLOTS.membrane !== "wingsuitMembrane" || WINGSUIT_LIVERY_SLOTS.seam !== "wingsuitSeam"
  || WINGSUIT_LIVERY_SLOTS.trim !== "wingsuitTrim") {
  fail("WINGSUIT_LIVERY_SLOTS mapping missing or wrong");
}
if (typeof codec.decodeBase64 !== "function") fail("shared ../codec.js decodeBase64 missing");

// ------------------------------------------------------------------ codec fallback test
{
  const sample = Buffer.from("BSR-wingsuit-codec-portability").toString("base64");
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
  for (const k of Object.keys(pilotMatsMod.MATERIAL_SPECS)) {
    if (!matsMod.MATERIAL_SPECS[k]) fail(`wingsuit materials missing pilot/base slot "${k}"`);
    else if (matsMod.MATERIAL_SPECS[k] !== pilotMatsMod.MATERIAL_SPECS[k]) fail(`pilot/base slot "${k}" was altered/duplicated`);
  }
  for (const k of NEW_SLOTS) {
    if (!matsMod.WINGSUIT_MATERIAL_SPECS[k]) fail(`missing wingsuit material slot "${k}"`);
    if (!matsMod.MATERIAL_SPECS[k]) fail(`merged MATERIAL_SPECS missing "${k}"`);
  }
  info(`materials: ${Object.keys(baseMatsMod.MATERIAL_SPECS).length} base slots reused from ../materials.js + ` +
       `${Object.keys(matsMod.WINGSUIT_MATERIAL_SPECS).length} wingsuit slots (${NEW_SLOTS.join(", ")})`);
}

// ------------------------------------------------------------------ pack-level checks
const names = listWingsuitModels();
info(`pack: ${names.length} wingsuit models, ${wingsuitMaterialNames().length} available material slots`);
for (const n of Object.keys(EXPECT)) {
  if (!hasWingsuitModel(n)) fail(`missing wingsuit model "${n}"`);
  else if (!names.includes(n)) fail(`listWingsuitModels() missing "${n}"`);
}
if (names.length !== Object.keys(EXPECT).length) fail(`expected ${Object.keys(EXPECT).length} models, got ${names.length}`);

const pack = wingsuitPackInfo();
info(`pack totals: tris=${pack.totalTris} verts=${pack.totalVerts} base64=${(pack.totalBytes / 1024).toFixed(1)}KB`);
if (pack.totalTris > MAX_TOTAL_TRIS) fail(`total tris ${pack.totalTris} exceeds ${MAX_TOTAL_TRIS}`);
if (pack.totalBytes > MAX_JS_BYTES) fail(`base64 payload ${pack.totalBytes} exceeds ${MAX_JS_BYTES} bytes`);

for (const mn of wingsuitMaterialNames()) {
  const s = wingsuitMaterialSpec(mn);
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
  const infoM = wingsuitModelInfo(name);
  const data = getWingsuitModelData(name);
  if (!infoM || !data) { fail(`${name}: wingsuitModelInfo/getWingsuitModelData returned null`); continue; }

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
    if (!wingsuitMaterialSpec(part.material)) fail(`${name}/${part.name}: material "${part.material}" not in MATERIAL_SPECS`);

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

  // ---- API: createWingsuitGeometry ------------------------------------------------
  const geo = createWingsuitGeometry(name);
  if (geo.parts.length !== infoM.parts.length) fail(`${name}: createWingsuitGeometry parts mismatch`);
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
  disposeWingsuitGeometry(geo);

  // ---- API: createWingsuitObject + shared materials ---------------------------------
  const shared = {};
  const obj = createWingsuitObject(name, { materials: shared });
  if (obj.children.length !== infoM.parts.length) fail(`${name}: createWingsuitObject children mismatch`);
  let objTris = 0;
  for (const child of obj.children) {
    if (!child.isMesh) { fail(`${name}: non-mesh child`); continue; }
    if (!child.material.isMeshStandardMaterial) fail(`${name}: material is not MeshStandardMaterial`);
    if (child.material.vertexColors !== true) fail(`${name}: material.vertexColors not enabled`);
    if (child.material.name !== child.userData.slot) fail(`${name}: material name/slot mismatch`);
    objTris += child.geometry.index.count / 3;
  }
  if (objTris !== infoM.tris) fail(`${name}: object tris ${objTris} != ${infoM.tris}`);
  disposeWingsuitObject(obj);

  // ---- API: caller-owned shared material map + tint override -----------------------
  const mats = {};
  for (const p of infoM.parts) mats[p.material] = createWingsuitMaterial(p.material, { tint: 0xff8844 });
  const sharedObj = createWingsuitObject(name, { materials: mats });
  for (const child of sharedObj.children) {
    if (child.material !== mats[child.userData.slot]) fail(`${name}: shared material not reused for slot ${child.userData.slot}`);
  }
  for (const k of Object.keys(mats)) mats[k].dispose();
  disposeWingsuitObject(sharedObj);

  // ---- source GLB presence --------------------------------------------------------
  const glbPath = path.join(WINGSUIT_DIR, "src", name + ".glb");
  if (!fs.existsSync(glbPath)) fail(`${name}: missing exported source GLB ${path.relative(REPO_ROOT, glbPath)}`);
}

// material factory override checks
{
  const m = createWingsuitMaterial("wingsuitAccent", { tint: 0x88ff88, roughness: 0.9, metalness: 0.1 });
  if (!m.isMeshStandardMaterial || m.vertexColors !== true || Math.abs(m.roughness - 0.9) > 1e-6
    || Math.abs(m.metalness - 0.1) > 1e-6) {
    fail("createWingsuitMaterial overrides not applied");
  }
  const base = wingsuitMaterialSpec("wingsuitAccent").baseColor;
  if (Math.abs(m.color.r - base[0]) < 1e-4) fail("createWingsuitMaterial tint override not applied");
  m.dispose();

  const mem = createWingsuitMaterial("wingsuitMembrane", { tint: 0xff8844 });
  if (!mem.isMeshStandardMaterial || mem.side !== 2) fail("wingsuitMembrane should be DoubleSide");
  mem.dispose();

  // mirrorX geometry correctness on a right-authored wing
  const right = createWingsuitGeometry("wing_kestrel");
  const left = createWingsuitGeometry("wing_kestrel", { mirrorX: true });
  if (right.parts.length !== left.parts.length) fail("mirrorX parts mismatch");
  for (let i = 0; i < right.parts.length; i++) {
    const rp = right.parts[i], lp = left.parts[i];
    if (rp.tris !== lp.tris || rp.verts !== lp.verts) fail(`mirrorX tris/verts mismatch on ${rp.material}`);
    const a = rp.geometry.getAttribute("position").array, b = lp.geometry.getAttribute("position").array;
    let maxErr = 0;
    for (let k = 0; k < a.length; k += 3) maxErr = Math.max(maxErr, Math.abs(a[k] + b[k]), Math.abs(a[k+1] - b[k+1]), Math.abs(a[k+2] - b[k+2]));
    if (maxErr > 1e-6) fail(`mirrorX position mismatch on ${rp.material}: ${maxErr}`);
    const ri = rp.geometry.getIndex().array, li = lp.geometry.getIndex().array;
    for (let k = 0; k < ri.length; k += 3) {
      if (ri[k] !== li[k] || ri[k+1] !== li[k+2] || ri[k+2] !== li[k+1]) { fail(`mirrorX winding not flipped on ${rp.material}`); break; }
    }
  }
  disposeWingsuitGeometry(right);
  disposeWingsuitGeometry(left);

  const t = createWingsuitMaterial("wingsuitSuit", { tint: 0xff0000 });
  const sb = wingsuitMaterialSpec("wingsuitSuit").baseColor;
  if (Math.abs(t.color.g - sb[1] * 0) > 1e-6 || Math.abs(t.color.r - sb[0]) > 1e-5) fail("livery tint multiply mismatch");
  t.dispose();
}

// ------------------------------------------------------------------ summary + on-disk sizes
info("");
const modelFiles = fs.readdirSync(path.join(WINGSUIT_DIR, "models")).filter((f) => f.endsWith(".js"));
const totalJs = modelFiles.reduce((a, f) => a + fs.statSync(path.join(WINGSUIT_DIR, "models", f)).size, 0);
const idxBytes = fs.statSync(path.join(WINGSUIT_DIR, "index.js")).size;
const matsBytes = fs.statSync(path.join(WINGSUIT_DIR, "materials.js")).size;
const jsAll = totalJs + idxBytes + matsBytes;
info(`on-disk JS: models ${(totalJs / 1024).toFixed(1)}KB (${modelFiles.length} files) + index.js ${(idxBytes / 1024).toFixed(1)}KB ` +
     `+ materials.js ${(matsBytes / 1024).toFixed(1)}KB = ${(jsAll / 1024).toFixed(1)}KB ` +
     `(manifest base64 payload ${(pack.totalBytes / 1024).toFixed(1)}KB)`);
if (totalJs > MAX_JS_BYTES) fail(`on-disk model JS modules ${totalJs} exceed ${MAX_JS_BYTES} bytes`);
if (jsAll > MAX_JS_BYTES) fail(`on-disk wingsuit JS total ${jsAll} exceeds ${MAX_JS_BYTES} bytes`);

const glbDir = path.join(WINGSUIT_DIR, "src");
for (const n of Object.keys(EXPECT)) {
  if (!fs.existsSync(path.join(glbDir, n + ".glb"))) fail(`missing source GLB ${n}.glb`);
}

if (errors.length) {
  info(`RESULT: FAIL (${errors.length} error${errors.length === 1 ? "" : "s"})`);
  for (const e of errors) info("  - " + e);
} else {
  info(`RESULT: PASS — ${names.length} wingsuit parts, ${pack.totalTris} tris, ${pack.totalVerts} verts, ` +
       `${(pack.totalBytes / 1024).toFixed(1)}KB base64 payload, all parts watertight with positive signed volume, ` +
       `0 degenerate tris, all 14 GLB sources present`);
}

const args = process.argv.slice(2);
let outPath = path.join(REPO_ROOT, "qa-shots", "blender", "wingsuit", "verify-report.txt");
const oi = args.indexOf("--out");
if (oi >= 0 && args[oi + 1]) outPath = args[oi + 1];
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log(`\n[verify] report written to ${path.relative(REPO_ROOT, outPath)}`);
process.exit(errors.length ? 1 : 0);
