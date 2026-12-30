#!/usr/bin/env node
/**
 * scripts/test-models.mjs — headless model / staging assertions for Lumen Drift
 * (v0.42.0 model overhaul: creature anatomy, scale staging, anchor persistence).
 *
 * Usage: node scripts/test-models.mjs [repo]
 * Pure Node (imports the app modules + three.module.min.js); no browser.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href);

const THREE = await load("apps/lumen-drift/three.module.min.js");
const { createWorld } = await load("apps/lumen-drift/world.js");
const { createFauna } = await load("apps/lumen-drift/fauna.js");

const failures = [];
let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) failures.push(msg);
}
function approx(a, b, eps) { return Math.abs(a - b) <= eps; }

const world = createWorld();
const sofa = createFauna(THREE, { world, colors: {} });
const src = fs.readFileSync(path.join(root, "apps/lumen-drift/fauna.js"), "utf8");

// ---------- 1. Triangle budgets ----------
function trisOf(geo) {
  return geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
}
const byName = new Map();
const meshes = sofa.group.children.filter((c) => c.isMesh);
for (const m of meshes) byName.set(m.name || m.geometry.uuid, { tris: trisOf(m.geometry), count: m.count });
ok(byName.size === 5, "expected 5 instanced fauna meshes, got " + byName.size);
const colossusMesh = sofa.group.getObjectByName("fauna:mossbacks");
const rayMesh = sofa.group.getObjectByName("fauna:sky-rays");
ok(!!colossusMesh && !!rayMesh, "named fauna meshes present");
const modelTris = {};
for (const m of meshes) {
  const t = trisOf(m.geometry);
  modelTris[t] = t;
}
// Match order of mesh creation: grazer, fish, bird, ray, colossus
const [gT, fT, bT, rT, cT] = meshes.map((m) => trisOf(m.geometry));
console.log(`tris: colossus=${cT} grazer=${gT} ray=${rT} fish=${fT} bird=${bT}`);
ok(cT >= 1400 && cT <= 1800, `colossus tris ${cT} outside 1400..1800`);
ok(gT >= 450 && gT <= 650, `grazer tris ${gT} outside 450..650`);
ok(rT >= 850 && rT <= 1200, `ray tris ${rT} outside 850..1200`);
ok(fT <= 180 && fT >= 60, `fish tris ${fT} outside 60..180`);
ok(bT <= 180 && bT >= 80, `bird tris ${bT} outside 80..180`);
for (const m of [colossusMesh, rayMesh]) {
  for (const attr of ["color", "aPart", "aFlex"]) ok(!!m.geometry.getAttribute(attr), `missing ${attr} on ${m.name}`);
}

// ---------- 2. Shrink/cull removed from updateColossus ----------
const updStart = src.indexOf("function updateColossus");
const updEnd = src.indexOf("function updateFireflies", updStart);
const updSrc = src.slice(updStart, updEnd);
ok(!/nearK/.test(src), "fauna.js still contains nearK shrink logic");
ok(!/0\.55\s*\+\s*0\.45/.test(updSrc), "updateColossus still contains shrink scale blend");
ok(/var s = g\.scale;/.test(updSrc), "updateColossus uses authored g.scale");
ok(!/smoothstep\(\s*18\s*,\s*36/.test(src), "near-distance cull smoothstep remains");
ok(/if \(a < 0\.025\) discard;/.test(src), "point fragment shader discards low-alpha points (black-square fix)");

// ---------- 3. Scale constancy + no cull across distances 5..120 ----------
const draft = new THREE.Object3D();
function colossusInstances() {
  const mesh = sofa.group.getObjectByName("fauna:mossbacks");
  const out = [];
  for (let i = 0; i < mesh.count; i++) {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(i, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const s = new THREE.Vector3().setFromMatrixScale(m);
    out.push({ x: p.x, y: p.y, z: p.z, sx: s.x, sy: s.y, sz: s.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w });
  }
  return out;
}

// Find an anchor to approach.
let shipZ = 0, shipX = world.canyonCenter(0);
sofa.update(0.016, 0, shipX, 6, shipZ, 0, 12, true);
let st = sofa.stats();
ok(st.colossus >= 1, "at least one colossus active near spawn, got " + st.colossus);
const anchor = st.colossusAnchors[0];
ok(anchor.scale >= 1.2 && anchor.scale <= 1.46, "colossus authored scale in 1.2..1.46, got " + anchor.scale);
const ax = anchor.x, az = anchor.z, aid = anchor.id;
const c = world.canyonCenter(az), hw = world.corridorHalf(az);
const frac = Math.abs(ax - c) / hw;
ok(frac >= 0.78 && frac <= 0.97, `colossus anchor corridor fraction ${frac.toFixed(3)} should be ~0.80..0.95`);
ok(world.biomeAt(ax, az) === "glade", "colossus anchor sits in a glade");
ok(world.canPlaceGround(ax, az, { riverMargin: 0.8, maxSlope: 0.4, valleyOnly: true }), "colossus anchor on placeable flatter ground");

// Walk the ship toward and past the anchor in 5u steps; sample the colossus
// rendered matrix at each distance (5..120u).
let t = 0;
let baseScale = null;
const dists = [];
for (let d = 120; d >= 0; d -= 5) {
  const sz = az + d;
  const sx = world.canyonCenter(sz);
  t += 0.5;
  sofa.update(0.05, t, sx, 7, sz, Math.PI, 12, true);
  sofa.update(0.05, t + 0.05, sx, 7, sz, Math.PI, 12, true);
  const inst = colossusInstances();
  const hit = inst.find((m) => Math.abs(m.x - ax) < 3 && Math.abs(m.z - az) < 3);
  ok(!!hit, `colossus missing at approach distance ${d}u`);
  if (hit) {
    if (baseScale === null) baseScale = hit.sx;
    ok(approx(hit.sx, baseScale, baseScale * 0.02) && approx(hit.sy, baseScale, baseScale * 0.02) && approx(hit.sz, baseScale, baseScale * 0.02),
      `colossus scale changed at ${d}u: ${hit.sx.toFixed(4)} vs ${baseScale.toFixed(4)}`);
    ok(approx(hit.sx, anchor.scale, 1e-4), `colossus scale ${hit.sx.toFixed(4)} != authored ${anchor.scale.toFixed(4)} at ${d}u`);
    dists.push([d, hit.sx]);
  }
  if (d <= 100 && d >= 10) {
    const stt = sofa.stats();
    ok(stt.colossusIds.includes(aid), `anchor ${aid} dropped from active set at ${d}u (active ${stt.colossusIds})`);
    const aNow = stt.colossusAnchors.find((a) => a.id === aid);
    ok(!!aNow && aNow.x === ax && aNow.z === az, `anchor ${aid} moved/re-rolled at ${d}u`);
  }
}

// ---------- 4. Persistent anchor window across sectors (±120u) ----------
const sofa2 = createFauna(THREE, { world, colors: {} });
let presentFrom = null, presentTo = null, dropped = false, moved = false;
let firstX = null, firstZ = null;
for (let off = -150; off <= 150; off += 6) {
  const sz = az + off;
  const sx = world.canyonCenter(sz);
  sofa2.update(0.05, off * 0.1, sx, 7, sz, 0, 12, true);
  const stt = sofa2.stats();
  const a = stt.colossusAnchors.find((q) => q.id === aid);
  if (a) {
    if (presentFrom === null) presentFrom = off;
    presentTo = off;
    if (firstX === null) { firstX = a.x; firstZ = a.z; }
    if (a.x !== firstX || a.z !== firstZ) moved = true;
  } else if (off >= -100 && off <= 100) {
    dropped = true;
  }
}
ok(!dropped, "anchor dropped while inside ±100u window");
ok(!moved, "anchor coordinates changed across the window (sector flip)");
ok(presentFrom !== null && presentFrom <= -118 && presentTo >= 118,
  `anchor active window should reach at least ±120u (got ${presentFrom}..${presentTo})`);
ok(aid === anchor.id, "anchor id stable");

// Determinism: fresh instance at same ship pose gives identical anchors.
const sofa3 = createFauna(THREE, { world, colors: {} });
sofa3.update(0.05, 0, world.canyonCenter(az - 80), 7, az - 80, 0, 12, true);
const a3 = sofa3.stats().colossusAnchors.find((q) => q.id === aid);
ok(!!a3 && a3.x === anchor.x && a3.z === anchor.z && a3.scale === anchor.scale, "sectorColossus deterministic across instances");

// ---------- 5. Rays: world-anchored, approachable, below the old 34-40u ceiling ----------
const sofa4 = createFauna(THREE, { world, colors: {} });
const rmesh = sofa4.group.getObjectByName("fauna:sky-rays");
let minRayDist = Infinity, minRayAlt = Infinity, maxRayAltLow = 0, raySamples = 0;
let simZ = -260, simT = 0;
const speed = 14;
for (let step = 0; step < 900; step++) {
  simT += 0.05;
  simZ += speed * 0.05;
  const sx = world.canyonCenter(simZ);
  sofa4.update(0.05, simT, sx, 8, simZ, 0, speed, true);
  for (let i = 0; i < rmesh.count; i++) {
    const m = new THREE.Matrix4();
    rmesh.getMatrixAt(i, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    const sxv = new THREE.Vector3().setFromMatrixScale(m);
    ok(approx(sxv.x, sxv.y, 1e-3) && approx(sxv.x, sxv.z, 1e-3), "ray scale non-uniform");
    const dx = p.x - sx, dz = p.z - simZ;
    const d = Math.sqrt(dx * dx + dz * dz + (p.y - 8) * (p.y - 8));
    if (d < minRayDist) minRayDist = d;
    const alt = p.y - world.terrainHeight(p.x, p.z);
    if (alt < minRayAlt) minRayAlt = alt;
    if (d < 45) { raySamples++; if (alt > maxRayAltLow) maxRayAltLow = alt; }
  }
}
console.log(`ray closest approach ${minRayDist.toFixed(1)}u, min alt ${minRayAlt.toFixed(1)}u, max alt when <45u: ${maxRayAltLow.toFixed(1)}u`);
ok(minRayDist <= 28, `a sky ray should come within ~12-28u of the ship (got ${minRayDist.toFixed(1)}u)`);
ok(minRayAlt >= 8 && minRayAlt <= 24, `ray altitude window should be approachable (12-24u), got min ${minRayAlt.toFixed(1)}u`);
ok(maxRayAltLow <= 33, `rays near the ship should stay below the old 34-40u ceiling (got ${maxRayAltLow.toFixed(1)}u)`);

// ---------- 6. Grazer staging: scale up, spacing >= 2.6u ----------
let minSpacing = Infinity, grazerMinScale = Infinity, grazerMaxScale = 0, herdSeen = 0;
for (let z = -900; z <= 900; z += 40) {
  const sx = world.canyonCenter(z) + 2;
  sofa4.update(0.05, 100 + z * 0.01, sx, 9, z, 0, 12, true);
  const stt = sofa4.stats();
  if (stt.grazerMinSpacing !== null) minSpacing = Math.min(minSpacing, stt.grazerMinSpacing);
  if (stt.grazers > 0) herdSeen++;
}
console.log(`grazer min spacing across sweep: ${minSpacing.toFixed(2)}u, herds seen: ${herdSeen}`);
ok(herdSeen > 5, "grazers present along the valley");
ok(minSpacing >= 2.599, `grazer spacing ${minSpacing.toFixed(2)}u < 2.6u`);
ok(/scale: \(0\.95 \+ rng\(\) \* 0\.5\) \* 1\.25/.test(src), "grazer size scaled up ~1.25x");

// ---------- 7. Draw call / public API preservation ----------
const apiKeys = Object.keys(sofa).sort().join(",");
ok(apiKeys === "group,reset,setPixelRatio,setQuality,setSunView,stats,update", "public API changed: " + apiKeys);
const stt = sofa.stats();
ok(stt.drawCalls === 6, "fauna drawCalls stays 6");
ok(sofa.group.children.length === 6, "fauna group keeps 5 instanced meshes + 1 points");

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) {
  console.error("FAILURES:");
  for (const f of failures.slice(0, 25)) console.error(" - " + f);
  process.exit(1);
}
console.log("models test OK");
