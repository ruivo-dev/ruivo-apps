#!/usr/bin/env node
// verify_cc0.mjs — Node-side contract + QA check for the CC0-normalised prop pack.
//
// Run:  node tools/blender/verify_cc0.mjs [--out qa-shots/blender/cc0/verify-report.txt]
//
// Imports the generated runtime modules (no Blender, no DOM), decodes every
// chunk, validates counts/bounds/pivot/normals/colours/indices/winding and
// degenerate triangles, checks closed-part positive volume where applicable,
// exercises both base64 decoder paths, builds THREE geometries/objects/materials
// through the public API, validates the 512px CC0 surface textures and writes a
// summary report.
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const CC0_DIR = path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "cc0");
const TEX_DIR = path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "tex", "cc0");
const QA_DIR = path.join(REPO_ROOT, "qa-shots", "blender", "cc0");
const indexMod = await import(path.join(CC0_DIR, "index.js"));
const codec = await import(path.join(REPO_ROOT, "apps", "blood-summit-rush", "render", "assets", "models", "codec.js"));

const {
  listCC0Models, hasCC0Model, cc0MaterialNames, cc0MaterialSpec, cc0ModelInfo, cc0PackInfo,
  getCC0ModelData, createCC0Material, createCC0Geometry, createCC0Object, disposeCC0Object,
  disposeCC0Geometry,
} = indexMod;

const EXPECT = {
  rock_07: [700, 1200], rock_09: [700, 1200], rock_face_01: [700, 1200], rock_face_02: [700, 1200],
  moon_rock_02: [400, 700], moon_rock_04: [400, 700], tree_stump_01: [600, 1100],
  dry_branches_medium_01: [600, 1100], street_lamp_01: [600, 1000], stone_fire_pit: [400, 700],
};
const MODEL_ORDER = [
  "rock_07", "rock_09", "rock_face_01", "rock_face_02", "moon_rock_02",
  "moon_rock_04", "tree_stump_01", "dry_branches_medium_01", "street_lamp_01", "stone_fire_pit",
];
const REQUIRED_SLOTS = ["stone", "rock", "dark", "snowRoof", "timber", "metal", "lantern", "warning", "bark"];
const MAX_TOTAL_TRIS = 9000;
const MAX_BASE64 = 300 * 1024;
const EMBED = -0.1;
const TEX_FILES = ["snow_diff.jpg", "snow_nor.jpg", "ice_diff.jpg", "ice_nor.jpg"];
const MAX_TEX_BYTES = 310 * 1024;

const errors = [];
const lines = [];
const fail = (msg) => { errors.push(msg); lines.push("  FAIL " + msg); };
const info = (msg) => lines.push(msg);
const fmt = (x, d = 3) => (Math.abs(x) < 1e-9 ? 0 : x).toFixed(d);

// ------------------------------------------------------------------ codec fallback test
{
  const sample = Buffer.from("BSR-cc0-codec-portability").toString("base64");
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
const names = listCC0Models();
info(`pack: ${names.length} models, ${cc0MaterialNames().length} material slots`);
if (names.length !== MODEL_ORDER.length) fail(`expected ${MODEL_ORDER.length} models, got ${names.length}`);
for (const n of MODEL_ORDER) {
  if (!hasCC0Model(n)) fail(`missing model "${n}"`);
  else if (!names.includes(n)) fail(`listCC0Models() missing "${n}"`);
}
for (const s of REQUIRED_SLOTS) {
  if (!cc0MaterialNames().includes(s)) fail(`missing material slot "${s}"`);
}
for (const mn of cc0MaterialNames()) {
  const s = cc0MaterialSpec(mn);
  if (!s) { fail(`material ${mn}: null spec`); continue; }
  if (!Array.isArray(s.baseColor) || s.baseColor.length !== 3 || !s.baseColor.every(Number.isFinite)) fail(`material ${mn}: bad baseColor`);
  if (!(s.metalness >= 0 && s.metalness <= 1)) fail(`material ${mn}: metalness out of range`);
  if (!(s.roughness >= 0 && s.roughness <= 1)) fail(`material ${mn}: roughness out of range`);
  if (s.emissive && (!Array.isArray(s.emissive) || s.emissive.length !== 3)) fail(`material ${mn}: bad emissive`);
}

const pack = cc0PackInfo();
info(`pack totals: tris=${pack.totalTris} verts=${pack.totalVerts} base64=${(pack.totalBytes / 1024).toFixed(1)}KB`);
if (pack.totalTris > MAX_TOTAL_TRIS) fail(`total tris ${pack.totalTris} exceeds cap ${MAX_TOTAL_TRIS}`);
if (pack.totalBytes > MAX_BASE64) fail(`base64 payload ${pack.totalBytes} exceeds ${MAX_BASE64} bytes`);

// ------------------------------------------------------------------ per-model checks
info("");
info("MODEL                     TRIS VERTS  JS(KB) SLOTS                    BOUNDS min .. max (x,y,z)                        parts closed/open degen");
info("------------------------- ----- ----- ------- ------------------------ ------------------------------------------------ ------------ -----");

for (const name of MODEL_ORDER) {
  if (!hasCC0Model(name)) continue;
  const infoM = cc0ModelInfo(name);
  const data = getCC0ModelData(name);
  if (!infoM || !data) { fail(`${name}: modelInfo/getModelData returned null`); continue; }

  // manifest / pivot / bounds
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(infoM.bounds.min[i]) || !Number.isFinite(infoM.bounds.max[i])) fail(`${name}: non-finite bounds`);
    if (!(infoM.bounds.max[i] > infoM.bounds.min[i])) fail(`${name}: empty bounds axis ${i}`);
  }
  if (Math.abs(infoM.bounds.min[1] - EMBED) > 2e-3) fail(`${name}: min.y ${infoM.bounds.min[1]} != embed ${EMBED}`);
  if (Math.abs(infoM.bounds.min[0] + infoM.bounds.max[0]) > 3e-3) fail(`${name}: X not centred (${infoM.bounds.min[0]}..${infoM.bounds.max[0]})`);
  if (Math.abs(infoM.bounds.min[2] + infoM.bounds.max[2]) > 3e-3) fail(`${name}: Z not centred (${infoM.bounds.min[2]}..${infoM.bounds.max[2]})`);
  const [lo, hi] = EXPECT[name] || [0, 1e9];
  if (infoM.tris < lo || infoM.tris > hi) fail(`${name}: tris ${infoM.tris} outside budget ${lo}-${hi}`);
  let sizeSum = 0;
  for (let k = 0; k < 3; k++) {
    if (!Number.isFinite(infoM.size[k])) fail(`${name}: non-finite size[${k}]`);
  }

  let sumTris = 0, sumVerts = 0, sumBytes = 0, degenerate = 0, closedPos = 0, closedNonPos = 0, openParts = 0;
  let badAgree = 0, badNormals = 0, badIndex = 0;
  let minPos = [Infinity, Infinity, Infinity], maxPos = [-Infinity, -Infinity, -Infinity];
  const slotSummary = [];

  for (const part of data.parts) {
    const { positions: P, normals: N, colors: C, indices: I, tris, verts } = part;
    sumTris += tris; sumVerts += verts;
    slotSummary.push(`${part.material}:${tris}`);
    if (P.length !== verts * 3) fail(`${name}/${part.name}: positions length mismatch`);
    if (N.length !== verts * 3) fail(`${name}/${part.name}: normals length mismatch`);
    if (!C) fail(`${name}/${part.name}: missing vertex colours`);
    else if (C.length !== verts * 3) fail(`${name}/${part.name}: colours length mismatch`);
    if (I.length !== tris * 3) fail(`${name}/${part.name}: indices length mismatch`);
    if (!part.materialSpec) fail(`${name}/${part.name}: no materialSpec`);
    if (!cc0MaterialSpec(part.material)) fail(`${name}/${part.name}: material "${part.material}" not in slot table`);

    const cmin = [Infinity, Infinity, Infinity], cmax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < verts; i++) {
      for (let k = 0; k < 3; k++) {
        const p = P[i * 3 + k];
        if (!Number.isFinite(p)) fail(`${name}/${part.name}: non-finite position at v${i}`);
        minPos[k] = Math.min(minPos[k], p);
        maxPos[k] = Math.max(maxPos[k], p);
        if (!Number.isFinite(N[i * 3 + k])) fail(`${name}/${part.name}: non-finite normal at v${i}`);
        if (C) {
          const c = C[i * 3 + k];
          if (!Number.isFinite(c) || c < 0 || c > 1) fail(`${name}/${part.name}: colour out of range at v${i}`);
          cmin[k] = Math.min(cmin[k], c); cmax[k] = Math.max(cmax[k], c);
        }
      }
      const nl = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      if (Math.abs(nl - 1) > 0.035) badNormals++;
    }
    if (badNormals) fail(`${name}/${part.name}: ${badNormals} normals are not unit length`);
    if (C) {
      // baked colours must actually vary (not a flat white or flat black fill)
      const spread = Math.max(...cmax.map((v, k) => v - cmin[k]));
      if (spread < 0.04) fail(`${name}/${part.name}: vertex colours look flat (spread ${spread.toFixed(3)})`);
    }

    // per-triangle checks + welded topology for closed/open classification
    const weld = new Map();
    const wid = (i) => {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
      let id = weld.get(key);
      if (id === undefined) { id = weld.size; weld.set(key, id); }
      return id;
    };
    const edges = new Map();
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
      const d0 = gnx * N[i0 * 3] + gny * N[i0 * 3 + 1] + gnz * N[i0 * 3 + 2];
      const d1 = gnx * N[i1 * 3] + gny * N[i1 * 3 + 1] + gnz * N[i1 * 3 + 2];
      const d2 = gnx * N[i2 * 3] + gny * N[i2 * 3 + 1] + gnz * N[i2 * 3 + 2];
      if (d0 < 0 && d1 < 0 && d2 < 0) badAgree++;
      vol6 += v0[0] * (v1[1] * v2[2] - v1[2] * v2[1])
            - v0[1] * (v1[0] * v2[2] - v1[2] * v2[0])
            + v0[2] * (v1[0] * v2[1] - v1[1] * v2[0]);
      const a = wid(i0), b = wid(i1), c = wid(i2);
      for (const [u, w] of [[a, b], [b, c], [c, a]]) {
        const key = u < w ? `${u}_${w}` : `${w}_${u}`;
        edges.set(key, (edges.get(key) || 0) + 1);
      }
    }
    if (badIndex) fail(`${name}/${part.name}: ${badIndex} indices out of range`);
    if (badAgree) fail(`${name}/${part.name}: ${badAgree} triangles wound opposite to vertex normals`);
    const boundaryEdges = [...edges.values()].filter((c) => c === 1).length;
    const vol = vol6 / 6;
    if (boundaryEdges === 0) {
      // closed solid: signed volume must be positive (outward winding)
      if (vol > 1e-6) closedPos++;
      else { closedNonPos++; fail(`${name}/${part.name}: closed part has non-positive volume ${vol.toFixed(4)}`); }
    } else {
      openParts++;
    }
    if (C) {
      // keep summary compact: record colour range across parts
    }
  }

  if (sumTris !== infoM.tris) fail(`${name}: tris mismatch manifest ${infoM.tris} vs decoded ${sumTris}`);
  if (sumVerts !== infoM.verts) fail(`${name}: verts mismatch manifest ${infoM.verts} vs decoded ${sumVerts}`);

  // model-level welded topology: closed solids must carry positive volume
  // (open scan shells are allowed and reported as open)
  let modelClosed = true, modelVol = 0;
  {
    const weld = new Map();
    const edges = new Map();
    const wid = (P, i) => {
      const key = `${Math.round(P[i * 3] * 100)},${Math.round(P[i * 3 + 1] * 100)},${Math.round(P[i * 3 + 2] * 100)}`;
      let id = weld.get(key);
      if (id === undefined) { id = weld.size; weld.set(key, id); }
      return id;
    };
    const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0];
    for (const part of data.parts) {
      const { positions: P, indices: I, tris } = part;
      for (let t = 0; t < tris; t++) {
        const i0 = I[t * 3], i1 = I[t * 3 + 1], i2 = I[t * 3 + 2];
        for (let k = 0; k < 3; k++) {
          v0[k] = P[i0 * 3 + k]; v1[k] = P[i1 * 3 + k]; v2[k] = P[i2 * 3 + k];
        }
        const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
        const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
        if (Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) < 1e-9) continue;
        modelVol += (v0[0] * (v1[1] * v2[2] - v1[2] * v2[1])
                   - v0[1] * (v1[0] * v2[2] - v1[2] * v2[0])
                   + v0[2] * (v1[0] * v2[1] - v1[1] * v2[0])) / 6;
        const a = wid(P, i0), b = wid(P, i1), c = wid(P, i2);
        for (const [u, w] of [[a, b], [b, c], [c, a]]) {
          const key = u < w ? `${u}_${w}` : `${w}_${u}`;
          edges.set(key, (edges.get(key) || 0) + 1);
        }
      }
    }
    const boundary = [...edges.values()].filter((c) => c === 1).length;
    modelClosed = boundary === 0;
    if (modelClosed && modelVol <= 1e-6) fail(`${name}: closed model has non-positive volume ${modelVol.toFixed(4)}`);
  }
  for (let k = 0; k < 3; k++) {
    if (Math.abs(minPos[k] - infoM.bounds.min[k]) > 2e-3) fail(`${name}: bounds.min[${k}] mismatch manifest`);
    if (Math.abs(maxPos[k] - infoM.bounds.max[k]) > 2e-3) fail(`${name}: bounds.max[${k}] mismatch manifest`);
  }
  for (const p of infoM.parts) sumBytes += p.bytes;
  if (sumBytes !== infoM.bytes) fail(`${name}: bytes mismatch manifest ${infoM.bytes} vs parts ${sumBytes}`);
  if (degenerate > 0) fail(`${name}: ${degenerate} degenerate triangles`);

  const mn = infoM.bounds.min, mx = infoM.bounds.max;
  const modelTag = modelClosed ? `closed vol=${modelVol.toFixed(2)}` : `open vol=${modelVol.toFixed(2)}`;
  info(
    `${name.padEnd(25)} ${String(infoM.tris).padStart(5)} ${String(infoM.verts).padStart(5)} ${(infoM.bytes / 1024).toFixed(1).padStart(7)} ` +
    `${slotSummary.join(",").padEnd(28)} ${mn.map((v) => fmt(v, 2)).join(",")} .. ${mx.map((v) => fmt(v, 2)).join(",")}`.padEnd(120) +
    `  ${modelTag.padEnd(18)} parts ${closedPos}+/${openParts}open degen=${degenerate}`
  );
  if (sumTris < lo || sumTris > hi) fail(`${name}: decoded tris ${sumTris} outside budget`);

  // ---- API: createCC0Geometry ------------------------------------------------
  const geo = createCC0Geometry(name);
  if (geo.parts.length !== infoM.parts.length) fail(`${name}: createCC0Geometry parts mismatch`);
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
    if (!g.boundingSphere || !Number.isFinite(g.boundingSphere.radius)) {
      fail(`${name}/${part.name}: geometry bounding sphere invalid`);
    }
  }
  if (geoTris !== infoM.tris) fail(`${name}: geometry tris ${geoTris} != ${infoM.tris}`);
  disposeCC0Geometry(geo);

  // ---- API: createCC0Object + shared materials -------------------------------
  const shared = {};
  for (const p of infoM.parts) shared[p.material] = createCC0Material(p.material, { tint: 0xffffff });
  const sharedObj = createCC0Object(name, { materials: shared });
  if (sharedObj.children.length !== infoM.parts.length) fail(`${name}: createCC0Object children mismatch`);
  let objTris = 0;
  for (const child of sharedObj.children) {
    if (!child.isMesh) { fail(`${name}: non-mesh child`); continue; }
    if (child.material !== shared[child.userData.slot]) fail(`${name}: shared material not reused for ${child.userData.slot}`);
    if (child.material.name !== child.userData.slot) fail(`${name}: material name/slot mismatch`);
    if (child.material.vertexColors !== true) fail(`${name}: material.vertexColors not enabled`);
    objTris += child.geometry.index.count / 3;
  }
  if (objTris !== infoM.tris) fail(`${name}: object tris ${objTris} != ${infoM.tris}`);
  disposeCC0Object(sharedObj);
  for (const k of Object.keys(shared)) shared[k].dispose();

  // generated materials disposed by disposeCC0Object (no shared map)
  const autoObj = createCC0Object(name);
  if (Object.keys(autoObj.userData.materials).length !== infoM.parts.length) fail(`${name}: auto materials count mismatch`);
  if (autoObj.userData.pivot !== infoM.pivot) fail(`${name}: pivot metadata not copied to object`);
  disposeCC0Object(autoObj);
}

// ------------------------------------------------------------------ material factory check
{
  const m = createCC0Material("lantern", { tint: 0xffddaa, emissive: 0xffaa44, emissiveIntensity: 0.5, roughness: 0.9, metalness: 0.1 });
  if (!m.isMeshStandardMaterial || m.vertexColors !== true || Math.abs(m.roughness - 0.9) > 1e-6 ||
      Math.abs(m.metalness - 0.1) > 1e-6 || Math.abs(m.emissiveIntensity - 0.5) > 1e-6) {
    fail("createCC0Material overrides not applied");
  }
  m.dispose();
  const rockM = createCC0Material("rock", { vertexColors: false });
  if (rockM.vertexColors !== false) fail("createCC0Material vertexColors=false not applied");
  rockM.dispose();
  let threw = false;
  try { createCC0Material("not_a_slot"); } catch { threw = true; }
  if (!threw) fail("createCC0Material did not throw for unknown slot");
}

// ------------------------------------------------------------------ CC0 surface textures
info("");
info("TEXTURES (512x512 CC0)");
let texTotal = 0;
function jpegSize(buf) {
  // scan JPEG markers for SOF0/SOF2 (0xFFC0/0xFFC2): height at +5, width at +7
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let o = 2;
  while (o + 9 < buf.length) {
    if (buf[o] !== 0xff) { o++; continue; }
    const marker = buf[o + 1];
    if (marker === 0xd8 || marker === 0xd9) { o += 2; continue; }
    const len = buf.readUInt16BE(o + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: buf.readUInt16BE(o + 5), width: buf.readUInt16BE(o + 7) };
    }
    o += 2 + len;
  }
  return null;
}
for (const f of TEX_FILES) {
  const p = path.join(TEX_DIR, f);
  if (!fs.existsSync(p)) { fail(`missing texture ${f}`); continue; }
  const buf = fs.readFileSync(p);
  texTotal += buf.length;
  const dim = jpegSize(buf);
  if (!dim) fail(`${f}: not a valid JPEG`);
  else if (dim.width !== 512 || dim.height !== 512) fail(`${f}: ${dim.width}x${dim.height} != 512x512`);
  info(`  ${f.padEnd(14)} ${buf.length} bytes  ${dim ? dim.width + "x" + dim.height : "?"} JPEG`);
}
if (!fs.existsSync(path.join(TEX_DIR, "README.md"))) fail("missing tex/cc0/README.md");
if (texTotal > MAX_TEX_BYTES) fail(`texture total ${texTotal} bytes exceeds ${MAX_TEX_BYTES}`);
info(`  total ${texTotal} bytes (${(texTotal / 1024).toFixed(1)} KB) / budget ${(MAX_TEX_BYTES / 1024).toFixed(0)} KB`);

// ------------------------------------------------------------------ preview / asset inventory
info("");
info("PREVIEWS");
for (const f of [
  ...MODEL_ORDER.map((n) => n + ".png"),
  "rock_face_01_angle.png", "rock_face_02_angle.png", "street_lamp_01_closeup.png",
  "stone_fire_pit_top.png", "lineup_all.png", "lineup_scale.png",
]) {
  const p = path.join(QA_DIR, f);
  if (!fs.existsSync(p)) fail(`missing preview ${f}`);
  else info(`  ${f.padEnd(30)} ${fs.statSync(p).size} bytes`);
}

info("");
if (errors.length) {
  info(`RESULT: FAIL (${errors.length} error${errors.length === 1 ? "" : "s"})`);
  for (const e of errors) info("  - " + e);
} else {
  info(`RESULT: PASS — ${names.length} models, ${pack.totalTris} tris, ${pack.totalVerts} verts, ${(pack.totalBytes / 1024).toFixed(1)}KB base64, textures ${(texTotal / 1024).toFixed(1)}KB`);
}

const args = process.argv.slice(2);
let outPath = path.join(QA_DIR, "verify-report.txt");
const oi = args.indexOf("--out");
if (oi >= 0 && args[oi + 1]) outPath = args[oi + 1];
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log(`\n[verify_cc0] report written to ${path.relative(REPO_ROOT, outPath)}`);
process.exit(errors.length ? 1 : 0);
