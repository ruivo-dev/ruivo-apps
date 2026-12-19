// Node checks for terrain2.js (LD-046/LD-051): pure math, no browser.
//   node scripts/test-terrain2.mjs
import assert from "node:assert/strict";
import {
  createTerrain2, heightAt, normalAt, slopeAt, waterDistanceAt, regionAt,
  isBuildable, riverCenterX, tributaryCenterZ, FLIGHT_CEILING, TODAY_CRUISE_CEILING, WATER_LEVEL,
  altitudeBandAt, valleyDistanceAt, valleyHalfWidthAt, valleyFactorAt, inValley,
  isSkyAnchor, SKY_ANCHOR_MIN_Y, HARBOUR_CLEARANCE,
} from "../apps/lumen-drift/terrain2.js";
import { REGION_IDS } from "../apps/lumen-drift/world.js";

const t = createTerrain2();
const t2 = createTerrain2();
const tOther = createTerrain2({ seed: 424242 });
const PTS = [[0, 0], [120, -80], [-400, 300], [499, 334], [-840, 239], [37, -453]];

// Determinism: same seed => identical heights everywhere sampled; other seed differs somewhere.
for (const [x, z] of PTS) {
  assert.equal(t.heightAt(x, z), t2.heightAt(x, z), `deterministic at ${x},${z}`);
  assert.equal(heightAt(x, z), t.heightAt(x, z), "top-level default matches createTerrain2()");
}
assert.ok(PTS.some(([x, z]) => Math.abs(t.heightAt(x, z) - tOther.heightAt(x, z)) > 0.5),
  "different seed changes the terrain");

// Summit: guaranteed hero peak clears today's scale with room to spare.
assert.ok(t.heightAt(t.summit.x, t.summit.z) >= 150,
  `summit ${t.heightAt(t.summit.x, t.summit.z).toFixed(1)} >= 150`);
assert.ok(FLIGHT_CEILING >= 4 * TODAY_CRUISE_CEILING, "ceiling >= 4x today (90u)");
assert.ok(FLIGHT_CEILING > t.heightAt(t.summit.x, t.summit.z), "summit reachable below ceiling");
let scanMax = -Infinity;
for (let x = -1100; x <= 1100; x += 25)
  for (let z = -1100; z <= 1100; z += 25) scanMax = Math.max(scanMax, t.heightAt(x, z));
assert.ok(scanMax >= 150, `scanned max relief ${scanMax.toFixed(1)} >= 150`);

// Normal consistency with independent finite differences of heightAt.
for (const [x, z] of PTS) {
  const n = normalAt(x, z);
  assert.ok(Math.abs(Math.hypot(n.x, n.y, n.z) - 1) < 1e-6, "unit normal");
  const e = 0.75;
  const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  const len = Math.hypot(gx, 1, gz);
  assert.ok(Math.abs(n.x - -gx / len) < 0.08 && Math.abs(n.z - -gz / len) < 0.08,
    `normal matches finite diff at ${x},${z}`);
  assert.ok(Math.abs(slopeAt(x, z) - Math.hypot(gx, gz)) < 0.12, "slope matches gradient magnitude");
}

// Water: river centre is in the water; distance grows away from it; lake centre submerged.
for (const z of [-600, -120, 240, 900]) {
  const cx = riverCenterX(z);
  assert.equal(waterDistanceAt(cx, z), 0, `river centre z=${z}`);
  assert.ok(heightAt(cx, z) < WATER_LEVEL, "river bed below water level");
  assert.ok(waterDistanceAt(cx + 60, z) > 20, "distance grows away from river");
}
for (const L of t.lakes) {
  assert.equal(t.waterDistanceAt(L.x, L.z), 0, "lake centre in water");
  assert.ok(t.heightAt(L.x, L.z) < WATER_LEVEL, "lake bed submerged");
}

// isBuildable: rejects submerged river/lake points and steep summit slopes.
assert.equal(isBuildable(riverCenterX(0), 0), false, "river not buildable");
assert.equal(isBuildable(t.lakes[0].x, t.lakes[0].z), false, "lake not buildable");
let steep = null;
outer: for (let dx = -260; dx <= 260; dx += 8)
  for (let dz = -260; dz <= 260; dz += 8) {
    const x = t.summit.x + dx, z = t.summit.z + dz;
    if (t.slopeAt(x, z) > 0.85) { steep = [x, z]; break outer; }
  }
assert.ok(steep, "found a steep slope near summit");
assert.equal(isBuildable(steep[0], steep[1]), false, "steep slope rejected");
assert.equal(isBuildable(steep[0], steep[1], { maxSlope: 99, allowWater: true }), true,
  "steep point passes when slope gate lifted (gate is what rejected it)");

// Regions: harmonised ids from world.js, weights normalised, tint present.
for (const [x, z] of PTS) {
  const r = regionAt(x, z);
  assert.ok(REGION_IDS.includes(r.id), `region id ${r.id} harmonised`);
  assert.ok(Math.abs(r.weights.reduce((a, b) => a + b, 0) - 1) < 1e-9, "weights sum to 1");
  assert.equal(r.tint.length, 3);
}

// Thermals (LD-051): two columns, lift inside, none far away / above top.
assert.ok(t.thermals.length >= 2);
for (const th of t.thermals) {
  assert.ok(t.thermalLiftAt(th.x, th.z, th.baseY + 20) > 5, `${th.name} lifts`);
  assert.equal(t.thermalLiftAt(th.x + 400, th.z, th.baseY + 20), 0, "no lift far away");
  assert.equal(t.thermalLiftAt(th.x, th.z, th.topY + 40), 0, "no lift above column top");
}
assert.equal(altitudeBandAt(10).id, "valley");
assert.equal(altitudeBandAt(160).id, "summit");

// Finiteness sweep over the nominal world.
for (let x = -1150; x <= 1150; x += 173)
  for (let z = -1150; z <= 1150; z += 173) {
    assert.ok(Number.isFinite(heightAt(x, z)));
    assert.ok(Number.isFinite(slopeAt(x, z)));
  }

// Valley carving (LD-054): 300-600u wide valley along the river axis.
for (let z = -800; z <= 800; z += 211) {
  const cx = riverCenterX(z);
  const hw = valleyHalfWidthAt(z);
  assert.ok(hw >= 150 && hw <= 300, `valley half-width in range at z=${z}: ${hw}`);
  assert.ok(valleyFactorAt(cx, z) < 0.05, `valley factor ~0 on axis at z=${z}`);
  assert.ok(inValley(cx, z), `river centre is in the valley at z=${z}`);
  // Rim check on whichever side is clear of the tributary valley (the factor
  // is the min of both valleys, so a point near the tributary axis is inside
  // that valley instead).
  const rimX = [cx + hw + 40, cx - hw - 40].find((x) => Math.abs(z - tributaryCenterZ(x)) > 320);
  if (rimX !== undefined) {
    assert.ok(valleyFactorAt(rimX, z) > 0.95, `valley factor ~1 past the rim at z=${z}`);
    assert.ok(!inValley(rimX, z), `outside valley past rim at z=${z}`);
  } // else: confluence zone, both valleys overlap legitimately
  assert.ok(valleyDistanceAt(cx, z) < 1, "valley distance 0 on the axis");
}

// Sky anchors (LD-054): altitude gate + harbour clearance + dry land below.
assert.ok(SKY_ANCHOR_MIN_Y >= 90 && HARBOUR_CLEARANCE > 0);
const skyPt = t.summit; // dry land, well above the water table
assert.equal(isSkyAnchor(skyPt.x, skyPt.z, 50), false, "below sky band rejected");
assert.equal(isSkyAnchor(skyPt.x, skyPt.z, FLIGHT_CEILING), false, "above ceiling gate rejected");
assert.equal(isSkyAnchor(skyPt.x, skyPt.z, 200), true, "sky band over dry land accepted");
const harbour = { x: skyPt.x, z: skyPt.z };
assert.equal(isSkyAnchor(skyPt.x, skyPt.z, 200, { harbours: [harbour] }), false, "inside harbour clearance rejected");
assert.equal(isSkyAnchor(skyPt.x + HARBOUR_CLEARANCE + 30, skyPt.z, 200, { harbours: [harbour] }), true, "outside clearance accepted");

console.log(`terrain2.js checks passed (summit ${t.heightAt(t.summit.x, t.summit.z).toFixed(1)}u, scan max ${scanMax.toFixed(1)}u, ceiling ${FLIGHT_CEILING}u)`);
