#!/usr/bin/env node
/**
 * scripts/test-props.mjs — static + deterministic checks for the v0.42.0 props
 * workstream (scout ship, volumetric beacon beam, structures detail, landmarks).
 *
 * Usage: node scripts/test-props.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createWorld, landmarks, LANDMARK_KINDS, riverDistance, terrainHeight } from "../apps/lumen-drift/world.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const app = read("apps/lumen-drift/app.js");
const structures = read("apps/lumen-drift/structures.js");
const lmsrc = read("apps/lumen-drift/landmarks.js");

// ---------- Ship ----------
assert.ok(/function wingPointAt\(/.test(app), "lofted wing sampler present");
assert.ok(/function buildLoftedWing\(/.test(app), "lofted wing builder present");
assert.ok(/function buildBladeGeo\(/.test(app), "blade-feather winglet builder present");
assert.ok(/function buildCanopyGeo\(/.test(app), "teardrop canopy geometry present");
assert.ok(/shipGlassMat\s*=\s*new THREE\.ShaderMaterial/.test(app), "pilot-visible glass material present");
assert.ok(/driveHousing: latheZ\(/.test(app) && /bellHousing: latheZ\(/.test(app), "central drive + outboard bells");
assert.ok(/centralDrive/.test(app) && /addOutboardBell\(/.test(app), "1 recessed central drive + 2 outboard bells");
assert.ok(/wingletSmall/.test(app) && !/winglet: \(\(\) => \{\s*const s = new THREE\.Shape/.test(app), "flat triangle winglet removed");
assert.ok(/flap: buildLoftedWing\(flapPointAt\)/.test(app), "separate trailing-edge flap");
assert.ok(/curTrim/.test(app) && /curPilot/.test(app), "extra merged palette roles for trim/pilot");
assert.ok(/scoutNode\.scale\.setScalar\(1\.06\)/.test(app), "ship scale preserved");
// Glow core sizes vs ship width: no emissive disc > 8% of ship width.
{
  const bulb = /engineCoreBig:\s*new THREE\.SphereGeometry\(([\d.]+)/.exec(app);
  const core = /engineCore:\s*new THREE\.SphereGeometry\(([\d.]+)/.exec(app);
  assert.ok(bulb && core, "engine core geometries present");
  const shipWidth = 2 * 1.88 * 1.06 * 0.86; // wing span * scoutNode * ship scale
  const central = (2 * parseFloat(bulb[1]) * 1.06) / shipWidth;
  const outboard = (2 * parseFloat(core[1]) * 1.06) / shipWidth;
  assert.ok(central <= 0.08, `central glow disc ${(central * 100).toFixed(1)}% <= 8% of ship width`);
  assert.ok(outboard <= 0.08, `outboard glow disc ${(outboard * 100).toFixed(1)}% <= 8% of ship width`);
  assert.ok(central > outboard * 1.2, "central drive glow larger than outboard thruster cores");
}
assert.ok(/uTrim: \{ value: curTrim \}/.test(app) && /uPilot: \{ value: curPilot \}/.test(app), "merged shader carries trim/pilot roles");

// ---------- Beacon beam ----------
assert.ok(/structures-beacon-beam/.test(structures), "dedicated instanced sky beam mesh");
assert.ok(/Volumetric sky beam/.test(structures) && /pow\(abs\(dot\(normalize\(vNormalV\), normalize\(vViewDir\)\)\)/.test(structures), "beam has view-dependent edge falloff");
assert.ok(/uTime/.test(structures) && /streak/.test(structures), "beam flow noise present");
assert.ok(!/CylinderGeometry\(0\.1, 0\.34, 24\.0/.test(structures), "old hard rectangular-style beam cylinder removed");
assert.ok(/beamMesh\.count = beaconSlot/.test(structures), "beam instanced per active beacon");
// Beam geometry must have its height baked in (uniform instance scale keeps normals right).
assert.ok(/CylinderGeometry\(4\.4, 0\.5, BEAM_HEIGHT/.test(structures), "beam height baked into geometry");
assert.ok(/_ms\.set\(bs, bs, bs\)/.test(structures), "beam instance uses uniform scale");

// ---------- Structures secondary detail ----------
for (const marker of [
  "Brass-rimmed round door", "Woven thatch roof strips", "Deck plank courses",
  "Segmented rib collars", "Keystone crest", "Twelve additional meridian ribs",
  "Oculus crown", "Telescope tube", "Tilted standing stones ring", "Moss cushions / vine patches",
  "Four arched slit windows", "Hanging cloth banners", "Ladder/steps up the back",
]) {
  assert.ok(structures.includes(marker), "structures detail present: " + marker);
}
// Public API preserved.
for (const api of ["update", "reset", "structures", "stats", "isExcluded", "nearest", "ahead", "floorAt", "drainEvents"]) {
  assert.ok(new RegExp("\\b" + api + "\\b").test(structures.slice(structures.lastIndexOf("return {"))), "structures API: " + api);
}

// ---------- Landmarks ----------
assert.ok(/export function createLandmarks/.test(lmsrc), "landmarks module exports factory");
assert.ok(/function buildSpire\(/.test(lmsrc) && /function buildMassif\(/.test(lmsrc) && /function buildMesa\(/.test(lmsrc), "3 landmark archetypes implemented");
assert.ok(/function addColumn\(/.test(lmsrc) && /function addShrub\(/.test(lmsrc) && /function addLedge\(/.test(lmsrc), "region accents + ledge shrubs");
assert.ok(/inkTh/.test(lmsrc) && /pushInkTri|Inverted hull/.test(lmsrc), "ink contour hull present");
assert.ok(/regionIndexAt/.test(lmsrc), "region rock language keyed to world regions");
assert.ok(/createLandmarks\(THREE, \{ world \}\)/.test(app) && /landmarks\.update\(dt, time, shipX, shipY, shipZ\)/.test(app), "landmarks wired from app.js");
assert.ok(/landmarks, gameplay, wind/.test(app), "landmarks exposed on debug hook");

// Deterministic world landmarks: three archetypes cycle, anchors deterministic,
// never inside the river lane, apexes sit on terrain height.
{
  const w = createWorld();
  const lms = landmarks(0, 600);
  assert.ok(lms.length >= 6, "landmarks span the valley");
  const kinds = new Set(lms.map((l) => l.kindName));
  for (const k of LANDMARK_KINDS) assert.ok(kinds.has(k), "landmark kind present near spawn: " + k);
  const again = landmarks(0, 600);
  assert.deepEqual(lms, again, "landmark anchors deterministic");
  for (const lp of lms) {
    assert.ok(riverDistance(lp.x, lp.z) > 8, `landmark ${lp.id} sits off the river lane`);
    const ax = terrainHeight(lp.x, lp.z);
    assert.ok(Number.isFinite(ax) && ax > 10, `landmark ${lp.id} apex finite (${ax})`);
    assert.ok(lp.radius > 5 && lp.height > 10, `landmark ${lp.id} sensible dims`);
  }
  const mid = landmarks(0, 2000).find((l) => l.id === 0);
  assert.equal(mid.kindName, "spire");
  assert.equal(landmarks(0, 2000).find((l) => l.id === 1).kindName, "massif");
  assert.equal(landmarks(0, 2000).find((l) => l.id === 2).kindName, "mesa");
}

console.log("test-props: all checks passed");
