#!/usr/bin/env node
// verify_models.mjs — Node-side contract check for the BSR Blender asset pack.
//
// Run:  node tools/blender/verify_models.mjs [--out qa-shots/blender/verify-report.txt]
//
// Imports the generated runtime modules (no Blender, no DOM), decodes every
// chunk, validates counts/bounds/normals/colours/indices/winding, exercises both
// base64 decoder paths, builds THREE.BufferGeometries and THREE.Groups through
// the public API, prints a table and writes the same summary to a report file.
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const MODELS_DIR = path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models");
const indexMod = await import(path.join(MODELS_DIR, "index.js"));
const codec = await import(path.join(MODELS_DIR, "codec.js"));

const {
  modelNames, hasModel, materialNames, materialSpec, modelInfo, modelPackInfo,
  getModelData, createModelMaterial, createModelGeometry, createModelObject, disposeModelObject,
} = indexMod;

const EXPECT = {
  fan_blade: [500, 1200], fan_shroud: [800, 1600], fan_hub: [500, 1000], airship: [1800, 3500],
  gondola: [500, 1000], city_car: [400, 900], river_boat: [500, 1100], ice_crystal: [400, 900],
  icicle_pillar: [400, 1000],
};
const MAX_JS_BYTES = 350 * 1024;

const errors = [];
const lines = [];
const fail = (msg) => { errors.push(msg); lines.push("  FAIL " + msg); };
const info = (msg) => lines.push(msg);
const fmt = (x, d = 3) => (Math.abs(x) < 1e-9 ? 0 : x).toFixed(d);

// ------------------------------------------------------------------ codec fallback test
{
  const sample = Buffer.from("BSR-codec-portability").toString("base64");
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
  else info(`codec base64 fallback: atob and Buffer paths agree (${a.length} bytes)`);
}

// ------------------------------------------------------------------ pack-level checks
const names = modelNames();
info(`pack: ${names.length} models, ${materialNames().length} material slots`);
for (const n of Object.keys(EXPECT)) {
  if (!hasModel(n)) fail(`missing model "${n}"`);
  else if (!names.includes(n)) fail(`modelNames() missing "${n}"`);
}

const pack = modelPackInfo();
info(`pack totals: tris=${pack.totalTris} verts=${pack.totalVerts} base64=${(pack.totalBytes / 1024).toFixed(1)}KB`);
if (pack.totalBytes > MAX_JS_BYTES) fail(`base64 payload ${pack.totalBytes} exceeds ${MAX_JS_BYTES} bytes`);
for (const mn of materialNames()) {
  const s = materialSpec(mn);
  for (const k of ["baseColor"]) {
    if (!Array.isArray(s[k]) || s[k].length !== 3 || !s[k].every(Number.isFinite)) fail(`material ${mn}: bad ${k}`);
  }
  if (!(s.metalness >= 0 && s.metalness <= 1)) fail(`material ${mn}: metalness out of range`);
  if (!(s.roughness >= 0 && s.roughness <= 1)) fail(`material ${mn}: roughness out of range`);
  if (s.emissive && (!Array.isArray(s.emissive) || s.emissive.length !== 3)) fail(`material ${mn}: bad emissive`);
}

// ------------------------------------------------------------------ per-model checks
info("");
info("MODEL           TRIS  VERTS  SIZES(KB) PARTS  BOUNDS min .. max (x, y, z)                         vol+/- (open)  notes");
info("--------------- ----- ------ --------- ----- ------------------------------------------------------------------ -------------  -----");

for (const name of names) {
  const infoM = modelInfo(name);
  const data = getModelData(name);
  if (!infoM || !data) { fail(`${name}: modelInfo/getModelData returned null`); continue; }

  // manifest / bounds
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(infoM.bounds.min[i]) || !Number.isFinite(infoM.bounds.max[i])) fail(`${name}: non-finite bounds`);
    if (!(infoM.bounds.max[i] > infoM.bounds.min[i])) fail(`${name}: empty bounds on axis ${i}`);
  }
  const [lo, hi] = EXPECT[name] || [0, 1e9];
  if (infoM.tris < lo || infoM.tris > hi) fail(`${name}: tris ${infoM.tris} outside budget ${lo}-${hi}`);

  let sumTris = 0, sumVerts = 0, sumBytes = 0;
  let minPos = [Infinity, Infinity, Infinity], maxPos = [-Infinity, -Infinity, -Infinity];
  let closedPos = 0, closedNeg = 0, openParts = 0, degenerate = 0, badAgree = 0, badNormalLen = 0, badIndex = 0;
  let worstDisagree = 1;

  for (const part of data.parts) {
    const { positions: P, normals: N, colors: C, indices: I, tris, verts } = part;
    sumTris += tris; sumVerts += verts;
    if (P.length !== verts * 3) fail(`${name}/${part.name}: positions length mismatch`);
    if (N.length !== verts * 3) fail(`${name}/${part.name}: normals length mismatch`);
    if (!C) fail(`${name}/${part.name}: missing vertex colours`);
    else if (C.length !== verts * 3) fail(`${name}/${part.name}: colours length mismatch`);
    if (I.length !== tris * 3) fail(`${name}/${part.name}: indices length mismatch`);
    if (!part.materialSpec) fail(`${name}/${part.name}: no materialSpec`);
    if (!materialSpec(part.material)) fail(`${name}/${part.name}: material "${part.material}" not in MATERIAL_SPECS`);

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

    // per-triangle: index range, degenerate count, winding agreement, signed volume
    let vol6 = 0;
    const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0];
    for (let t = 0; t < tris; t++) {
      const i0 = I[t * 3], i1 = I[t * 3 + 1], i2 = I[t * 3 + 2];
      if (i0 >= verts || i1 >= verts || i2 >= verts) { badIndex++; continue; }
      for (let k = 0; k < 3; k++) {
        v0[k] = P[i0 * 3 + k]; v1[k] = P[i1 * 3 + k]; v2[k] = P[i2 * 3 + k];
      }
      const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
      const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const area2 = Math.hypot(nx, ny, nz);
      if (area2 < 1e-9) { degenerate++; continue; }
      const gnx = nx / area2, gny = ny / area2, gnz = nz / area2;
      // A triangle counts as flipped only when ALL corner normals oppose its
      // winding normal (smooth shading across acute trailing edges legitimately
      // blends normals past 90 degrees on one or two corners).
      const d0 = gnx * N[i0 * 3] + gny * N[i0 * 3 + 1] + gnz * N[i0 * 3 + 2];
      const d1 = gnx * N[i1 * 3] + gny * N[i1 * 3 + 1] + gnz * N[i1 * 3 + 2];
      const d2 = gnx * N[i2 * 3] + gny * N[i2 * 3 + 1] + gnz * N[i2 * 3 + 2];
      const dot = (d0 + d1 + d2) / 3;
      if (d0 < 0 && d1 < 0 && d2 < 0) badAgree++;
      worstDisagree = Math.min(worstDisagree, dot);
      vol6 += v0[0] * (v1[1] * v2[2] - v1[2] * v2[1])
            - v0[1] * (v1[0] * v2[2] - v1[2] * v2[0])
            + v0[2] * (v1[0] * v2[1] - v1[1] * v2[0]);
    }
    if (badIndex) fail(`${name}/${part.name}: ${badIndex} indices out of range`);
    if (badAgree) fail(`${name}/${part.name}: ${badAgree} triangles wound opposite to vertex normals (min dot ${worstDisagree.toFixed(3)})`);
    const vol = vol6 / 6;
    // classify: closed solids carry a meaningful signed volume; thin sheets / bands are ~0
    let pmin = [Infinity, Infinity, Infinity], pmax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < verts; i++) for (let k = 0; k < 3; k++) {
      pmin[k] = Math.min(pmin[k], P[i * 3 + k]); pmax[k] = Math.max(pmax[k], P[i * 3 + k]);
    }
    const pvol = Math.max(1e-9, (pmax[0] - pmin[0]) * (pmax[1] - pmin[1]) * (pmax[2] - pmin[2]));
    if (Math.abs(vol) < 0.004 * pvol) { openParts++; }
    else if (vol > 0) closedPos++;
    else { closedNeg++; fail(`${name}/${part.name}: negative signed volume ${vol.toFixed(4)} (inside-out winding)`); }
  }

  if (sumTris !== infoM.tris) fail(`${name}: tris mismatch manifest ${infoM.tris} vs decoded ${sumTris}`);
  if (sumVerts !== infoM.verts) fail(`${name}: verts mismatch manifest ${infoM.verts} vs decoded ${sumVerts}`);
  for (let k = 0; k < 3; k++) {
    if (Math.abs(minPos[k] - infoM.bounds.min[k]) > 2e-3) fail(`${name}: bounds.min[${k}] mismatch ${infoM.bounds.min[k]} vs decoded ${minPos[k]}`);
    if (Math.abs(maxPos[k] - infoM.bounds.max[k]) > 2e-3) fail(`${name}: bounds.max[${k}] mismatch ${infoM.bounds.max[k]} vs decoded ${maxPos[k]}`);
  }
  for (const p of infoM.parts) sumBytes += p.bytes;
  if (sumBytes !== infoM.bytes) fail(`${name}: bytes mismatch manifest ${infoM.bytes} vs parts ${sumBytes}`);

  const mn = infoM.bounds.min, mx = infoM.bounds.max;
  info(`${name.padEnd(15)} ${String(infoM.tris).padStart(5)} ${String(infoM.verts).padStart(6)} ${(infoM.bytes / 1024).toFixed(1).padStart(9)} ${String(infoM.parts.length).padStart(5)}  ` +
       `${mn.map((v) => fmt(v, 2)).join(",")} .. ${mx.map((v) => fmt(v, 2)).join(",")}`.padEnd(82) +
       ` ${String(closedPos).padStart(2)}+/${closedNeg}+ (${openParts})  degen=${degenerate}`);

  // ---- API: createModelGeometry ------------------------------------------------
  const geo = createModelGeometry(name);
  if (geo.parts.length !== infoM.parts.length) fail(`${name}: createModelGeometry parts mismatch`);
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

  // ---- API: createModelObject + shared materials ---------------------------------
  const shared = {};
  const obj = createModelObject(name, { materials: shared });
  if (obj.children.length !== infoM.parts.length) fail(`${name}: createModelObject children mismatch`);
  let objTris = 0;
  for (const child of obj.children) {
    if (!child.isMesh) { fail(`${name}: non-mesh child`); continue; }
    if (!child.material.isMeshStandardMaterial) fail(`${name}: material is not MeshStandardMaterial`);
    if (child.material.vertexColors !== true) fail(`${name}: material.vertexColors not enabled`);
    if (child.material.name !== child.userData.slot) fail(`${name}: material name/slot mismatch`);
    objTris += child.geometry.index.count / 3;
  }
  if (objTris !== infoM.tris) fail(`${name}: object tris ${objTris} != ${infoM.tris}`);

  // ---- API: caller-owned shared material map + tint override -----------------------
  const mats = {};
  for (const p of infoM.parts) mats[p.material] = createModelMaterial(p.material, { tint: 0xff8844 });
  const sharedObj = createModelObject(name, { materials: mats });
  for (const child of sharedObj.children) {
    if (child.material !== mats[child.userData.slot]) fail(`${name}: shared material not reused for slot ${child.userData.slot}`);
  }
  for (const k of Object.keys(mats)) mats[k].dispose();
  disposeModelObject(obj);
  disposeModelObject(sharedObj);
}

// material factory override check
{
  const m = createModelMaterial("warning", { tint: 0x88ff88, emissiveIntensity: 0.5, roughness: 0.9 });
  if (!m.isMeshStandardMaterial || m.vertexColors !== true || Math.abs(m.roughness - 0.9) > 1e-6 || Math.abs(m.emissiveIntensity - 0.5) > 1e-6) {
    fail("createModelMaterial overrides not applied");
  }
  m.dispose();
}

// ------------------------------------------------------------------ summary
info("");
if (errors.length) {
  info(`RESULT: FAIL (${errors.length} error${errors.length === 1 ? "" : "s"})`);
  for (const e of errors) info("  - " + e);
} else {
  info(`RESULT: PASS — ${names.length} models, ${pack.totalTris} tris, ${pack.totalVerts} verts, ${(pack.totalBytes / 1024).toFixed(1)}KB base64 payload`);
}

const args = process.argv.slice(2);
let outPath = path.join(REPO_ROOT, "qa-shots", "blender", "verify-report.txt");
const oi = args.indexOf("--out");
if (oi >= 0 && args[oi + 1]) outPath = args[oi + 1];
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log(`\n[verify] report written to ${path.relative(REPO_ROOT, outPath)}`);
process.exit(errors.length ? 1 : 0);
