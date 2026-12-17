// Node smoke checks for the shared world module (pure math, no browser).
//   node scripts/test-world.mjs
import assert from "node:assert/strict";
import {
  createWorld,
  DEFAULT_SEED,
  canyonCenter,
  terrainHeight,
  terrainNormal,
  terrainSlope,
  riverDistance,
  inRiver,
  biomeAt,
  canPlaceGround,
} from "../apps/lumen-drift/world.js";

const world = createWorld();

assert.ok(Number.isFinite(terrainHeight(0, 0)));
assert.ok(Number.isFinite(terrainHeight(4, 80)));
assert.ok(Math.abs(terrainHeight(0, 0) - world.terrainHeight(0, 0)) < 1e-9);

const n = terrainNormal(2.5, 12.5);
assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y) && Number.isFinite(n.z));
assert.ok(Math.abs(Math.hypot(n.x, n.y, n.z) - 1) < 1e-6);

for (let z = -300; z <= 300; z += 37) {
  const cx = canyonCenter(z);
  const fork = world.forkZone(z);
  assert.ok(riverDistance(cx, z) <= 4.4 * fork + 1.5, `river distance at centre z=${z}`);
  if (fork < 0.25) {
    assert.ok(riverDistance(cx, z) < 1.5, `river at centre z=${z}`);
    assert.ok(inRiver(cx, z, 0), `inRiver at centre z=${z}`);
    assert.equal(biomeAt(cx, z), "river");
    assert.equal(canPlaceGround(cx, z), false);
  }
  assert.ok(Number.isFinite(terrainSlope(cx, z)));
}

// Seeded cell hashes/rngs are deterministic and independent between cells.
assert.equal(world.hash01(3, -7, 5), world.hash01(3, -7, 5));
assert.notEqual(world.hash01(3, -7, 5), world.hash01(4, -7, 5));
const r1 = world.rngFor(10, 20, 1);
const r2 = world.rngFor(10, 20, 1);
assert.equal(r1(), r2());
assert.notEqual(createWorld({ seed: 1 }).hash01(2, 3), createWorld({ seed: 2 }).hash01(2, 3));
assert.equal(world.seed, DEFAULT_SEED);

// Landmarks contract is always an array of objects.
assert.ok(Array.isArray(world.landmarks(0)));
for (const lm of world.landmarks(0)) {
  assert.ok(Number.isFinite(lm.x) && Number.isFinite(lm.z));
}

console.log("world.js checks passed");
