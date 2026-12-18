// Placement grammar checks for structures v2 (LD-048).
//   node scripts/test-placement2.mjs
// Pure logic: no browser, no network, deterministic.
import assert from "node:assert/strict";
import { createWorld, rngFor } from "../apps/lumen-drift/world.js";
import {
  TIERS, HAMLET_SPACING, HAMLET_PATH_OFFSET, asPlacementWorld, normalizeTier,
  evaluatePlot, findPlot, findHamlet, spacingBetween,
  vistaScore, contourAt, riverBendAt, collisionBounds, pointHitsPlot,
  planGroundSettlement,
} from "../apps/lumen-drift/placement2.js";

let checks = 0;
function ok(cond, msg) { checks++; assert.ok(cond, msg); }
function eq(a, b, msg) { checks++; assert.equal(a, b, msg); }
function near(a, b, eps, msg) { checks++; assert.ok(Math.abs(a - b) <= eps, msg + ` (${a} vs ${b})`); }

// ---------------------------------------------------------------------------
// Synthetic placement world: flat gentle hill, river along x = 0, uphill +z.
// Controllable overrides let each reject criterion fire in isolation.
// ---------------------------------------------------------------------------
function makeSynth(over = {}) {
  const raw = {
    seed: 1234,
    height: over.height || ((x, z) => 12 + 0.06 * z),
    slope: over.slope || (() => 0.06),
    river: over.river || ((x, z) => Math.abs(x)),
    canyon: over.canyon || (() => 0),
    corridor: over.corridor || (() => 8),
    region: over.region || (() => ({ id: "moss" })),
    peak: over.peak || (() => 0),
    rng: over.rng || null,
  };
  return {
    seed: raw.seed,
    terrainHeight: (x, z) => raw.height(x, z),
    terrainSlope: (x, z) => raw.slope(x, z),
    riverDistance: (x, z) => raw.river(x, z),
    canyonCenter: (z) => raw.canyon(z),
    corridorHalf: (z) => raw.corridor(z),
    regionInfoAt: (z) => raw.region(z),
    peakHeight: (x, z) => raw.peak(x, z),
    canPlaceGround: () => true,
    rngFor: (cx, cz, salt) => raw.rng ? raw.rng(cx, cz, salt) : rngFor(cx, cz, salt, raw.seed),
  };
}

// Base accepted midi plot: x=15, axis=15 >= 8-2.5, river=15 >= 6, h=18, flat.
const synth = makeSynth();
const base = evaluatePlot(15, 100, "midi", { world: synth });
ok(base.ok, "grassy gentle valley shoulder accepts a midi house: " + base.reasons.join(","));
ok(base.tier === "midi" && base.kind === "house", "midi tier/kind");
ok(base.padHeight >= 17.5 && base.padHeight <= 18.5, "padHeight is the footprint mean");
ok(base.padRadius === TIERS.midi.padRadius && base.skirtDepth > 0, "pad + skirt descriptor");

// Adapter: canonical regionInfoAt(x,z) works on both classic world and synth.
eq(asPlacementWorld(synth).kind, "world", "classic adapter kind");
eq(asPlacementWorld(createWorld()).kind, "world", "createWorld adapter kind");
ok(asPlacementWorld(synth) === asPlacementWorld(synth), "adapter cached per source");

// --- slope / drop ---
const steep = evaluatePlot(15, 100, "midi", { world: makeSynth({ slope: () => 0.8 }) });
ok(!steep.ok && steep.reasons.includes("slope-too-steep"), "slope > maxSlope rejected");
const dropW = makeSynth({ height: (x, z) => 18 + 0.40 * x, slope: () => 0.10 });
const dropP = evaluatePlot(15, 100, "midi", { world: dropW });
ok(dropP.drop > TIERS.midi.maxDrop, "synthetic footprint drop > 3.2u (" + dropP.drop.toFixed(2) + ")");
ok(dropP.effectiveSlope <= TIERS.midi.maxSlope, "effective slope still under maxSlope");
ok(!dropP.ok && dropP.reasons.includes("drop-too-large") && !dropP.reasons.includes("slope-too-steep"),
  "drop-too-large fires without slope-too-steep: " + dropP.reasons.join(","));
const effSteep = makeSynth({ height: (x, z) => 18 + 0.5 * x, slope: () => 0.05 });
const effP = evaluatePlot(15, 100, "midi", { world: effSteep });
ok(!effP.ok && effP.reasons.includes("slope-too-steep"), "effective slope from footprint drop rejected");

// --- water distance + river bend ---
const wet = evaluatePlot(15, 100, "midi", { world: makeSynth({ river: () => 3 }) });
ok(!wet.ok && wet.reasons.includes("water-too-close"), "river distance < minRiver rejected");
const bent = evaluatePlot(15, 100, "midi", {
  world: makeSynth({ river: () => 7, canyon: (z) => 0.1 * z * z }),
});
ok(bent.bendExtra > 1, "curved valley produces bend extra (" + bent.bendExtra.toFixed(2) + ")");
ok(!bent.ok && bent.reasons.includes("river-bend-too-close") && !bent.reasons.includes("water-too-close"),
  "bend clearance independent of base water clearance: " + bent.reasons.join(","));
ok(riverBendAt(0, makeSynth({ canyon: () => 3 })) === 0, "straight river has zero bend extra");
ok(riverBendAt(6, makeSynth({ canyon: (z) => 0.1 * z * z })) > 0, "curved river has positive bend extra");

// --- sightlines / shoulder band ---
const blocked = evaluatePlot(15, 100, "midi", { world: makeSynth({ corridor: () => 30 }) });
ok(!blocked.ok && blocked.reasons.includes("sightline-blocked"), "inside corridor + min offset rejected");
const far = evaluatePlot(70, 100, "midi", { world: makeSynth() });
ok(!far.ok && far.reasons.includes("off-shoulder"), "beyond shoulder max offset rejected");
const miniAxis = evaluatePlot(10, 100, "mini", {
  world: makeSynth({ height: () => 25 }),
});
ok(!miniAxis.ok && miniAxis.reasons.includes("sightline-blocked"), "shrine cannot sit on the valley axis");

// --- altitude band + peaks ---
const tooHigh = evaluatePlot(15, 100, "midi", { world: makeSynth({ height: () => 50 }) });
ok(!tooHigh.ok && tooHigh.reasons.includes("height-out-of-band"), "house above height band rejected");
const tooLowMini = evaluatePlot(33, 100, "mini", { world: makeSynth({ height: () => 2 }) });
ok(!tooLowMini.ok && tooLowMini.reasons.includes("height-out-of-band"), "shrine below height band rejected");
const peak = evaluatePlot(15, 100, "midi", { world: makeSynth({ peak: () => 20 }) });
ok(!peak.ok && peak.reasons.includes("on-peak"), "house on a landmark peak rejected");

// --- vista-only shrines / beacons ---
const miniFlat = evaluatePlot(33, 100, "mini", {
  world: makeSynth({ height: () => 25 }),
});
ok(miniFlat.ok, "elevated shoulder accepts a vista shrine: " + miniFlat.reasons.join(","));
ok(miniFlat.vistaScore >= TIERS.mini.vistaMin, "accepted shrine clears vistaMin");
const miniLowVista = evaluatePlot(15, 100, "mini", {
  world: makeSynth({ corridor: () => 8 }),
});
ok(!miniLowVista.ok && miniLowVista.reasons.includes("vista-too-low"),
  "shrine on valley floor rejected for vista: " + miniLowVista.reasons.join(","));
const miniValleyOverrideWorld = makeSynth({ height: () => 25, corridor: () => 30, canyon: () => 0 });
// axis=15, hw=30 -> sightline blocked (not a vista spot)
ok(evaluatePlot(15, 100, "mini", { world: miniValleyOverrideWorld }).reasons.includes("sightline-blocked"),
  "low shoulder point fails sightline");
ok(!findPlot(15, 100, "mini", { world: makeSynth(), attempts: 30, searchRadius: 10 }),
  "findPlot mini finds no vista on a flat plain");
const foundMini = findPlot(33, 100, "mini", { world: synth, attempts: 20, searchRadius: 6 });
ok(foundMini && foundMini.ok && foundMini.vistaScore >= TIERS.mini.vistaMin,
  "findPlot mini returns a vista plot with vista >= min");

// --- region rules (wetland house below 0.8u floods) ---
const wetlandLow = evaluatePlot(15, 100, "midi", {
  world: makeSynth({ height: () => 0.4, river: () => 8, region: () => ({ id: "wetland" }) }),
});
ok(!wetlandLow.ok && wetlandLow.reasons.includes("region-wetland-flood"), "wetland low house rejected");
const wetlandDry = evaluatePlot(15, 100, "midi", {
  world: makeSynth({ height: () => 2.0, river: () => 8, region: () => ({ id: "wetland" }) }),
});
ok(wetlandDry.ok, "dry wetland bench accepts a house: " + wetlandDry.reasons.join(","));

// --- spacing rules ---
eq(spacingBetween("mega", "midi"), 85, "mega-midi spacing table");
eq(spacingBetween("midi", "mini"), 30, "midi-mini spacing table");
eq(spacingBetween("mini", "mini"), 65, "mini-mini spacing table");
eq(spacingBetween("mega", "mega"), 340, "mega-mega spacing table");
eq(spacingBetween("midi", "midi", false), 42, "different hamlets midi-midi spacing");
eq(spacingBetween("midi", "midi", true), HAMLET_SPACING, "same hamlet midi-midi spacing");
eq(spacingBetween("house", "shrine"), 30, "tier aliases normalise");
eq(normalizeTier("flying-house"), "mega", "flying-house alias -> mega");
const close = evaluatePlot(15, 100, "midi", {
  world: synth, placed: [{ x: 15 + 41, z: 100, tier: "midi", id: "far" }],
});
ok(!close.ok && close.reasons.includes("too-close:midi:far"), "spacing violation named with id");
const exact = evaluatePlot(15, 100, "midi", {
  world: synth, placed: [{ x: 15 + 42, z: 100, tier: "midi", id: "edge" }],
});
ok(exact.ok, "exact spacing boundary accepted: " + exact.reasons.join(","));
const hamletClose = evaluatePlot(15, 100, "midi", {
  world: synth, placed: [{ x: 15, z: 100 + HAMLET_SPACING - 1, tier: "midi", hamletId: "h1" }], hamletId: "h1",
});
ok(!hamletClose.ok && hamletClose.reasons.some((r) => r.startsWith("too-close:midi")),
  "same-hamlet spacing uses HAMLET_SPACING");

// --- mega mooring plots are explicit only ---
const megaImplicit = evaluatePlot(33, 100, "mega", {
  world: makeSynth({ height: () => 55, river: () => 20 }),
});
ok(!megaImplicit.ok && megaImplicit.reasons.includes("mega-requires-explicit-mooring"),
  "mega rejected unless explicitMooring: " + megaImplicit.reasons.join(","));
eq(findPlot(33, 100, "mega", { world: makeSynth({ height: () => 55, river: () => 20 }), attempts: 40 }), null,
  "findPlot mega returns null without explicitMooring");
const megaOk = evaluatePlot(33, 100, "mega", {
  world: makeSynth({ height: () => 55, river: () => 20 }), explicitMooring: true,
});
ok(megaOk.ok && megaOk.kind === "flying", "explicit mooring plot accepted: " + megaOk.reasons.join(","));
const megaFound = findPlot(33, 100, "mega", {
  world: makeSynth({ height: () => 55, river: () => 20 }), attempts: 30, searchRadius: 8, explicitMooring: true,
});
ok(megaFound && megaFound.ok && !megaFound.reasons.includes("mega-requires-explicit-mooring"),
  "findPlot mega works with explicitMooring");

// --- non-finite input ---
ok(!evaluatePlot(NaN, 0, "midi", { world: synth }).ok, "non-finite rejected");
ok(evaluatePlot(15, 100, "midi", { world: synth }).reasons.length === 0, "accepted plot has no reasons");

// --- helpers: contour / vista ---
const cont = contourAt(15, 100, synth);
near(cont.contour.x * cont.gradient.x + cont.contour.z * cont.gradient.z, 0, 1e-9, "contour perpendicular to gradient");
ok(cont.downhill.x * cont.gradient.x + cont.downhill.z * cont.gradient.z < 0, "downhill opposite gradient");
near(Math.hypot(cont.contour.x, cont.contour.z), 1, 1e-9, "contour unit vector");
near(vistaScore(4, 100, makeSynth({ corridor: () => 8 })), vistaScore(4, 100, makeSynth({ corridor: () => 8 })), 1e-12, "vista deterministic");
ok(vistaScore(33, 100, makeSynth({ height: () => 25 })) > vistaScore(4, 100, synth), "shoulder vista > valley floor");

// --- hamlet clustering, paths, orientation, spacing ---
const hamletWorld = makeSynth({ corridor: () => 8, river: (x) => Math.abs(x) });
const hamlet = findHamlet(15, 100, { world: hamletWorld, count: 6, hamletId: "h-test" });
ok(hamlet.center && hamlet.plots.length >= 4, "synthetic hill grows a hamlet (>=4 houses): " + hamlet.plots.length);
eq(hamlet.plots[0].hamletId, "h-test", "plots tagged with hamletId");
ok(hamlet.pathPoints.length >= 3, "hamlet has path points");
ok(hamlet.pathDir && Math.abs(Math.hypot(hamlet.pathDir.x, hamlet.pathDir.z) - 1) < 1e-9, "pathDir unit");
// All plots satisfy intra-hamlet spacing and the grammar.
for (let i = 0; i < hamlet.plots.length; i++) {
  const p = hamlet.plots[i];
  ok(p.ok, `hamlet plot ${i} accepted`);
  ok(p.hamletId === "h-test", `hamlet plot ${i} id`);
  for (let j = i + 1; j < hamlet.plots.length; j++) {
    const q = hamlet.plots[j];
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    ok(d >= HAMLET_SPACING - 1e-9, `hamlet pair ${i}/${j} spacing ${d.toFixed(2)} >= ${HAMLET_SPACING}`);
  }
  // Every door faces its path point (local +Z = (sin yaw, cos yaw)).
  const dx = p.doorTo.x - p.x, dz = p.doorTo.z - p.z;
  const dl = Math.hypot(dx, dz) || 1;
  const dot = (Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz) / dl;
  ok(dot > 0.999, `house ${i} door faces path point (dot ${dot.toFixed(4)})`);
  // Long axis (local X) follows the contour / path direction.
  const lx = Math.cos(p.yaw), lz = -Math.sin(p.yaw);
  const along = Math.abs(lx * hamlet.pathDir.x + lz * hamlet.pathDir.z);
  ok(along > 0.995, `house ${i} long axis follows contour (${along.toFixed(4)})`);
  // Path point lies downhill of the house (between house and valley floor).
  const up = (p.doorTo.x - p.x) * 0 + (p.z - p.doorTo.z); // gradient is (0, +1): uphill = +z, so house z > path z
  ok(up > 0, `house ${i} sits uphill of its path point`);
}
// Path line itself is offset downhill of the row.
const centerPlot = hamlet.plots[0];
near(Math.hypot(hamlet.pathOrigin.x - centerPlot.x, hamlet.pathOrigin.z - centerPlot.z), HAMLET_PATH_OFFSET, 0.25,
  "path offset from centre plot is ~HAMLET_PATH_OFFSET");
// Hamlet respects external placed obstacles (midi spacing 42).
const blockedHamlet = findHamlet(15, 100, {
  world: hamletWorld, count: 3,
  placed: [{ x: 15, z: 100, tier: "midi", id: "blocker" }],
});
// A blocker at the exact centre is rejected; the search may find another plot inside radius 55
// but it must still respect the 42u spacing from the blocker.
ok(!blockedHamlet.center || Math.hypot(blockedHamlet.center.x - 15, blockedHamlet.center.z - 100) >= 42,
  "findHamlet respects external midi spacing");

// --- collision bounds ---
const houseBounds = collisionBounds(base);
eq(houseBounds.length, 1, "house has one OBB");
eq(houseBounds[0].kind, "obb", "house bounds is OBB");
ok(pointHitsPlot(base, base.x, base.padHeight + 3, base.z, 0), "house centre point hits");
ok(!pointHitsPlot(base, base.x + 20, base.padHeight + 3, base.z, 0), "far point misses house");
ok(pointHitsPlot(base, base.x, base.padHeight + 3, base.z, 1.2), "ship radius margin hits house");
const shrineBounds = collisionBounds(miniFlat);
eq(shrineBounds[0].kind, "cylinder", "shrine bounds is cylinder");
ok(pointHitsPlot(miniFlat, miniFlat.x, miniFlat.padHeight + 2, miniFlat.z, 0), "shrine cylinder hit");
ok(!pointHitsPlot(miniFlat, miniFlat.x + 5, miniFlat.padHeight + 2, miniFlat.z, 0), "shrine miss");
const megaBounds = collisionBounds(megaOk);
eq(megaBounds.length, 3, "mega bounds: flying OBB + spire + footing");
const flyY = megaOk.padHeight + TIERS.mega.flying.altitudeAbovePad;
ok(pointHitsPlot(megaOk, megaOk.x, flyY, megaOk.z, 0), "flying house OBB hit at sky altitude");
ok(!pointHitsPlot(megaOk, megaOk.x + 20, flyY, megaOk.z, 0), "flying house miss beside it");
ok(pointHitsPlot(megaOk, megaOk.x, megaOk.padHeight + 10, megaOk.z, 0), "mooring spire cylinder hit");
ok(pointHitsPlot(megaOk, megaOk.x, megaOk.padHeight + 10, megaOk.z, 0, { bobOffset: 0 }) !== null, "spire hit");
ok(!pointHitsPlot(megaOk, megaOk.x + 12, megaOk.padHeight + 10, megaOk.z, 0), "miss beside spire");
ok(pointHitsPlot(megaOk, megaOk.x + 1, flyY + 2, megaOk.z, 0, { bobOffset: 2 }) !== null, "bobbed OBB tracks");
ok(pointHitsPlot(megaOk, megaOk.x + 2, flyY, megaOk.z, 0, { driftX: 2 }) !== null, "drifting OBB tracks");

// --- ground planner never schedules mega; spacing holds ---
const plan = planGroundSettlement({
  world: hamletWorld, zStart: 100, zEnd: 220, hamletEvery: 120,
  shrineEvery: 60, count: 4, minHamlet: 2, shrineAttempts: 30, shrineSearchRadius: 20,
});
eq(plan.megaScheduled, 0, "planner schedules zero mega plots");
ok(plan.placed.every((p) => p.tier !== "mega"), "no mega in ground plan");
for (let i = 0; i < plan.placed.length; i++) {
  for (let j = i + 1; j < plan.placed.length; j++) {
    const a = plan.placed[i], b = plan.placed[j];
    const sameHamlet = a.hamletId !== undefined && a.hamletId === b.hamletId;
    const need = spacingBetween(a.tier, b.tier, sameHamlet);
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    ok(d >= need - 1e-6, `planner spacing ${a.tier}/${b.tier} ${d.toFixed(1)} >= ${need}`);
  }
}
for (const s of plan.shrines) ok(s.ok && s.tier === "mini" && s.vistaScore >= TIERS.mini.vistaMin, "planned shrine is vista-only");

// ---------------------------------------------------------------------------
// terrain2 adapter: terrain2-shaped object works through asPlacementWorld()
// ---------------------------------------------------------------------------
function makeTerrain2Fake(over = {}) {
  const heightAt = over.heightAt || ((x, z) => 12 + 0.06 * z);
  const slopeAt = over.slopeAt || (() => 0.06);
  const waterDistanceAt = over.waterDistanceAt || ((x, z) => Math.abs(x) - 3.2);
  const riverCenterX = over.riverCenterX || (() => 0);
  const regionAt = over.regionAt || ((x, z) => ({ id: "moss", index: 0, weights: [1, 0, 0, 0] }));
  const heroPeaks = over.heroPeaks || [];
  const fake = {
    seed: 4321,
    heightAt, slopeAt, waterDistanceAt, regionAt, riverCenterX, heroPeaks,
    normalAt: (x, z) => ({ x: 0, y: 1, z: 0 }),
    isBuildable: (x, z, opts = {}) => {
      const h = heightAt(x, z);
      if (h < (opts.minHeight === undefined ? -Infinity : opts.minHeight)) return false;
      if (h > (opts.maxHeight === undefined ? Infinity : opts.maxHeight)) return false;
      if (!opts.allowWater && waterDistanceAt(x, z) < (opts.waterMargin === undefined ? 3 : opts.waterMargin)) return false;
      return slopeAt(x, z) <= (opts.maxSlope === undefined ? 0.5 : opts.maxSlope);
    },
  };
  return fake;
}
const t2 = asPlacementWorld(makeTerrain2Fake());
eq(t2.kind, "terrain2", "terrain2 adapter kind");
ok(typeof t2.isBuildable === "function" && typeof t2.normalAt === "function", "adapter exposes terrain2 gates");
const t2Plot = evaluatePlot(15, 100, "midi", { world: makeTerrain2Fake() });
ok(t2Plot.ok, "terrain2-shaped world accepts a midi house via adapter: " + t2Plot.reasons.join(","));
near(t2Plot.riverDistance, 15 - 3.2, 1e-9, "waterDistanceAt mapped to riverDistance");
near(t2Plot.axisDistance, 15, 0.01, "riverCenterX mapped to valley axis");
const t2Cliff = evaluatePlot(15, 100, "midi", {
  world: makeTerrain2Fake({ slopeAt: () => 0.9 }),
});
ok(!t2Cliff.ok && t2Cliff.reasons.includes("slope-too-steep"), "terrain2 steep slope rejected");
const t2Peak = evaluatePlot(15, 100, "midi", {
  world: makeTerrain2Fake({ heroPeaks: [{ x: 15, z: 100, radius: 40, height: 100 }] }),
});
ok(!t2Peak.ok && t2Peak.reasons.includes("on-peak"), "terrain2 heroPeaks mapped to peakHeight: " + t2Peak.reasons.join(","));
const t2Region = evaluatePlot(15, 100, "midi", {
  world: makeTerrain2Fake({ heightAt: () => 0.5, waterDistanceAt: () => 20, regionAt: () => ({ id: "wetland" }) }),
});
ok(!t2Region.ok && t2Region.reasons.includes("region-wetland-flood"), "terrain2 regionAt id rules apply");
ok(evaluatePlot(15, 100, "midi", { world: makeTerrain2Fake() }).ok, "terrain2 accepted plot is isBuildable-compatible");
ok(makeTerrain2Fake().isBuildable(15, 100, { maxSlope: TIERS.midi.maxSlope, waterMargin: TIERS.midi.minRiver }) === true,
  "terrain2 isBuildable true at accepted plot with tier gates");
// Deterministic RNG generated for terrain2 from its seed.
const t2Hamlet = findHamlet(15, 100, { world: makeTerrain2Fake(), count: 4 });
const t2Hamlet2 = findHamlet(15, 100, { world: makeTerrain2Fake(), count: 4 });
ok(t2Hamlet.center && t2Hamlet.plots.length >= 2, "terrain2 hamlet grows");
eq(t2Hamlet.plots.length, t2Hamlet2.plots.length, "terrain2 hamlet deterministic");
near(t2Hamlet.center.x, t2Hamlet2.center.x, 1e-9, "terrain2 hamlet deterministic x");

// ---------------------------------------------------------------------------
// Real shipping world integration checks
// ---------------------------------------------------------------------------
const world = createWorld();
ok(evaluatePlot(15, 100, "midi", { world }).reasons.length > 0 ||
  evaluatePlot(15, 100, "midi", { world }).ok, "classic world evaluates real terrain");
const wMini = findPlot(world.canyonCenter(0) + world.corridorHalf(0) + 26, 0, "mini", { world });
ok(wMini && wMini.ok && wMini.vistaScore >= TIERS.mini.vistaMin,
  "real world findPlot mini returns vista plot");
ok(wMini.height >= TIERS.mini.heightBand[0] && wMini.height <= TIERS.mini.heightBand[1], "shrine in altitude band");
const wMegaNo = findPlot(world.canyonCenter(0) + world.corridorHalf(0) + 30, 0, "mega", { world, attempts: 30 });
eq(wMegaNo, null, "real world mega search returns null without explicitMooring");
const wMega = findPlot(world.canyonCenter(0) + world.corridorHalf(0) + 30, 0, "mega", {
  world, explicitMooring: true, attempts: 120, searchRadius: 80,
});
ok(wMega && wMega.ok && wMega.kind === "flying", "real world explicit mooring plot found");
ok(wMega.vistaScore >= TIERS.mega.vistaMin, "mooring plot clears prominence");
const wHamlet = findHamlet(world.canyonCenter(600) + world.corridorHalf(600) + 2, 600, {
  world, count: 6, hamletId: "world-h",
});
ok(wHamlet.plots.length >= 4, "real world hamlet at z~600 has houses: " + wHamlet.plots.length);
for (const p of wHamlet.plots) {
  ok(p.ok, "real hamlet plot accepted");
  ok(p.riverDistance >= TIERS.midi.minRiver, "hamlet clear of river");
  ok(Math.abs(p.padHeight - p.height) < 3, "pad height near terrain");
}
ok(wHamlet.pathPoints.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.z)), "path points finite");

console.log(`placement2.js checks passed (${checks} assertions)`);
