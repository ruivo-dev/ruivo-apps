// Node checks for the free-exploration layer (LD-049): pure logic, no browser.
//   node scripts/test-explore.mjs
import assert from "node:assert/strict";
import { createTerrain2, FLIGHT_CEILING, WORLD_RADIUS, WATER_LEVEL } from "../experiments/explore/terrain-mini.js";
import { createPlacements } from "../experiments/explore/placements-mini.js";
import {
  ATLAS_TYPES,
  BLOOM_CHAPTER_PAYOUT,
  DISCOVERY_PAYOUTS,
  EXPLORE_STORAGE_KEY,
  buildAtlas,
  createExploration,
} from "../apps/lumen-drift/explore2.js";

function fakeStorage(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    keys: () => Array.from(map.keys()),
  };
}

const terrain = createTerrain2();
const placements = createPlacements(terrain);

function fresh(storage) {
  return createExploration({ world: terrain, placements, storage: storage || fakeStorage() });
}

// ---------- Terrain contract (same as terrain2) ----------
assert.ok(terrain.WORLD_RADIUS >= 1150, "world radius");
assert.ok(terrain.FLIGHT_CEILING >= 280, "flight ceiling");
assert.ok(terrain.heightAt(terrain.summit.x, terrain.summit.z) >= 150, "summit is high");
const terrainB = createTerrain2();
assert.equal(terrain.heightAt(120, -80), terrainB.heightAt(120, -80), "terrain deterministic from seed");

// ---------- Placements ----------
assert.ok(placements.shrines.length >= 4, "shrines placed");
const summitShrine = placements.shrines.find((s) => s.kind === "summit-shrine");
assert.ok(summitShrine && summitShrine.vertical, "summit shrine is a vertical secret");
const skyDock = placements.shrines.find((s) => s.kind === "sky-dock");
assert.ok(skyDock && skyDock.vertical, "sky-harbour dock is a vertical secret");
assert.ok(skyDock.y >= 190, "sky dock sits at high-sky altitude");
assert.ok(skyDock.y - terrain.heightAt(skyDock.x, skyDock.z) > 100, "sky dock is well above the ground");
assert.ok(placements.flyingHouses.length === 1, "one flying house mooring");
assert.ok(placements.hamlets[0].plots.length >= 3, "hamlet has terraced plots");
assert.ok(placements.routes.length >= 1, "at least one optional suggested route");
const firstShrine = placements.shrines.find((s) => s.spawnShrine);
const spawnDist = Math.hypot(firstShrine.x - placements.spawn.x, firstShrine.z - placements.spawn.z);
assert.ok(spawnDist > 40 && spawnDist < 180, `first shrine is a short hop from spawn (${spawnDist.toFixed(0)}u)`);

// ---------- Atlas shape & determinism ----------
const atlasA = buildAtlas(terrain, placements, terrain.seed);
const atlasB = buildAtlas(terrain, placements, terrain.seed);
assert.deepEqual(
  atlasA.entries.map((e) => [e.id, e.name, e.placeholder]),
  atlasB.entries.map((e) => [e.id, e.name, e.placeholder]),
  "atlas deterministic from seed"
);
for (const type of ATLAS_TYPES) {
  assert.ok(atlasA.entries.some((e) => e.type === type), `atlas has ${type} entries`);
}
const names = new Set();
for (const e of atlasA.entries) {
  assert.ok(e.name && e.placeholder && e.lore, `entry ${e.id} has name/placeholder/lore`);
  assert.notEqual(e.name, e.placeholder, `entry ${e.id} starts unknown then renames`);
  assert.ok(e.payout.light > 0 && e.payout.xp > 0, `entry ${e.id} pays out`);
  assert.ok(!names.has(e.name), `name ${e.name} is unique`);
  names.add(e.name);
}
assert.ok(atlasA.entries.filter((e) => e.type === "region").length === 4, "four regions in atlas");
assert.ok(atlasA.entries.some((e) => e.type === "vista" && e.moment === "vista"), "vista moment entries");
assert.ok(atlasA.entries.some((e) => e.vertical && e.type === "hidden"), "vertical hidden sky dock");
assert.ok(atlasA.entries.some((e) => e.vertical && e.type === "shrine"), "vertical summit shrine");

// ---------- Fresh state: unknown, no forced route, no motion ----------
const ex = fresh();
assert.equal(ex.completion().found, 0);
assert.equal(ex.completion().percent, 0);
assert.equal(ex.routeInfo(0, 0, 0), null, "no route is active by default");
assert.equal(ex.stats().route, null);
assert.equal(ex.bloomState().enabled, false, "optional Bloom Run is off by default");
assert.equal(ex.isExplored(placements.spawn.x, placements.spawn.z), false);

// update(..., started=false) does not discover or move anything.
ex.update(0.5, placements.spawn.x, placements.spawn.y, placements.spawn.z, false);
assert.equal(ex.completion().found, 0, "not started: no discovery");
assert.equal(ex.drainEvents().length, 0);

// There is no auto-forward motion in the exploration layer: standing still
// changes nothing but time.
ex.update(0.5, placements.spawn.x, placements.spawn.y, placements.spawn.z, true);
const afterStand = ex.stats();
assert.equal(afterStand.position.x, placements.spawn.x);
assert.equal(afterStand.position.z, placements.spawn.z);
assert.ok(ex.isExplored(placements.spawn.x, placements.spawn.z), "explored cells reveal around the ship");
assert.ok(!ex.isExplored(placements.spawn.x + 700, placements.spawn.z + 700), "far cells stay unknown");

// Spawn region auto-discovers and renames.
const spawnRegion = terrain.regionAt(placements.spawn.x, placements.spawn.z);
const spawnRegionEntry = ex.entries().find((e) => e.type === "region" && e.regionIndex === spawnRegion.index);
assert.equal(spawnRegionEntry.discovered, true);
assert.equal(spawnRegionEntry.displayName, spawnRegionEntry.name);
assert.ok(ex.stats().currencies.light >= DISCOVERY_PAYOUTS.region.light);

// ---------- Discovering a shrine renames the atlas entry and pays once ----------
const ex2 = fresh();
const lantern = ex2.entry(firstShrine.id);
assert.equal(lantern.discovered, false);
assert.equal(lantern.displayName, lantern.placeholder);
const beforeLight = ex2.stats().currencies.light;
ex2.update(0.1, firstShrine.x, firstShrine.y + 3, firstShrine.z, true);
const ev = ex2.drainEvents();
const disc = ev.find((e) => e.kind === "discovery" && e.id === firstShrine.id);
assert.ok(disc, "shrine discovery event emitted");
assert.equal(disc.name, firstShrine.name);
assert.equal(disc.placeholder, lantern.placeholder);
assert.equal(disc.renamed, undefined); // rename is implied by name !== placeholder
assert.ok(disc.name !== disc.placeholder);
const after = ex2.entry(firstShrine.id);
assert.equal(after.discovered, true);
assert.equal(after.displayName, firstShrine.name);
// Spawn region may have paid in the same tick; the shrine payout is additive.
const gained = ex2.stats().currencies.light - beforeLight;
assert.ok(gained >= DISCOVERY_PAYOUTS.shrine.light, "shrine payout added");
const lightAfterFirst = ex2.stats().currencies.light;
const loreAfterFirst = ex2.stats().currencies.lore;
ex2.update(0.1, firstShrine.x, firstShrine.y + 3, firstShrine.z, true);
assert.equal(ex2.stats().currencies.light, lightAfterFirst, "no double payout");
assert.equal(ex2.stats().currencies.lore, loreAfterFirst, "no double lore");

// ---------- Vista discovery emits a vista moment ----------
const ex3 = fresh();
const vista = ex3.entries().find((e) => e.type === "vista" && e.moment === "vista");
ex3.update(0.1, vista.x, vista.y, vista.z, true);
const vistaEvents = ex3.drainEvents();
assert.ok(vistaEvents.some((e) => e.kind === "discovery" && e.id === vista.id && e.moment === "vista"));
const moment = vistaEvents.find((e) => e.kind === "moment" && e.id === vista.id);
assert.ok(moment && moment.moment === "vista", "vista moment event emitted");
assert.equal(moment.name, vista.name);
assert.ok(ex3.entry(vista.id).displayName === vista.name);

// ---------- Summit secret requires the right altitude band ----------
const ex4 = fresh();
const summitEntry = ex4.entries().find((e) => e.type === "shrine" && e.vertical);
assert.ok(summitEntry && summitEntry.moment === "summit");
const summitGroundY = terrain.heightAt(summitEntry.x, summitEntry.z);
ex4.update(0.1, summitEntry.x, WATER_LEVEL + 1, summitEntry.z, true);
// Ground below the summit does not reach the shrine's vertical tolerance if
// there is any drop; force the check with a clearly low altitude too.
ex4.update(0.1, summitEntry.x, summitEntry.y - 120, summitEntry.z, true);
assert.equal(ex4.has(summitEntry.id), false, "summit shrine needs altitude");
ex4.update(0.1, summitEntry.x, summitEntry.y, summitEntry.z, true);
assert.equal(ex4.has(summitEntry.id), true, "summit shrine discovered at altitude");
assert.ok(summitEntry.y >= summitGroundY - 1, "summit shrine sits on the summit");
assert.ok(ex4.drainEvents().some((e) => e.kind === "moment" && e.moment === "summit"), "summit moment");

// ---------- Sky-harbour dock: vertical secret, not reachable from the ground ----------
const ex5 = fresh();
const dockEntry = ex5.entries().find((e) => e.vertical && e.type === "hidden" && e.tags.includes("dock"));
assert.ok(dockEntry, "sky dock entry exists");
const dockGround = terrain.heightAt(dockEntry.x, dockEntry.z);
ex5.update(0.1, dockEntry.x, dockGround + 2, dockEntry.z, true);
assert.equal(ex5.has(dockEntry.id), false, "sky dock is not discovered from the ground");
ex5.update(0.1, dockEntry.x, dockEntry.y, dockEntry.z, true);
assert.equal(ex5.has(dockEntry.id), true, "sky dock discovered at its altitude");
assert.ok(dockEntry.y > dockGround + 100, "dock is genuinely vertical");
assert.ok(ex5.entry(dockEntry.id).displayName === dockEntry.name, "dock renames once found");
const dockDisc = ex5.drainEvents().find((e) => e.kind === "discovery" && e.id === dockEntry.id);
assert.ok(dockDisc && dockDisc.payout.light === DISCOVERY_PAYOUTS.vertical.light);

// ---------- Optional delivery route: never auto-charted; pays on arrival ----------
const ex6 = fresh();
const lanternId = firstShrine.id;
const riverside = placements.shrines.find((s) => s.id !== lanternId && s.kind === "beacon");
// Routes cannot be charted to undiscovered shrines yet.
assert.equal(ex6.setRoute(lanternId, riverside.id).ok, false, "needs discovered hubs");
assert.equal(ex6.routeInfo(0, 0, 0), null, "suggested route never auto-activates");
// Discover both hubs.
ex6.update(0.1, firstShrine.x, firstShrine.y + 2, firstShrine.z, true);
ex6.update(0.1, riverside.x, riverside.y + 2, riverside.z, true);
ex6.drainEvents();
const suggestions = ex6.suggestedRoutes();
assert.ok(suggestions.length >= 1, "suggested routes listed");
assert.ok(suggestions.some((r) => r.from === lanternId && r.to === riverside.id && r.available && !r.active));
assert.equal(ex6.routeInfo(0, 0, 0), null, "suggestions wait for a player pick");
const chart = ex6.setRoute(lanternId, riverside.id);
assert.equal(chart.ok, true);
assert.ok(ex6.routeInfo(firstShrine.x, firstShrine.y, firstShrine.z).distance > 0);
const lightBeforeRoute = ex6.stats().currencies.light;
const routePayout = ex6.routeInfo(0, 0, 0).payout;
ex6.update(0.1, riverside.x, riverside.y + 2, riverside.z, true);
const routeEvents = ex6.drainEvents();
const delivered = routeEvents.find((e) => e.kind === "route-delivered" && e.to === riverside.id);
assert.ok(delivered, "route delivery event");
assert.equal(delivered.name, riverside.name);
assert.ok(ex6.stats().route === null, "route completes");
assert.equal(ex6.stats().currencies.light - lightBeforeRoute, routePayout.light, "route pays distance bonus");
// Clearing a charted route pays nothing.
assert.equal(ex6.setRoute(lanternId, riverside.id).ok, true);
assert.equal(ex6.clearRoute(), true);
assert.equal(ex6.stats().route, null);
const lightAfterClear = ex6.stats().currencies.light;
ex6.update(0.1, riverside.x, riverside.y + 2, riverside.z, true);
assert.equal(ex6.stats().currencies.light, lightAfterClear, "cancelled route pays nothing");

// Suggested route helper follows the same gate.
const ex6b = fresh();
assert.equal(ex6b.chartSuggestedRoute(suggestions[0].id).ok, false, "suggested route also needs discovery");

// ---------- Annotations / waypoints ----------
const a = ex6.addAnnotation({ x: 10, z: -20, y: 15, name: "Picnic rock", note: "good light" });
assert.ok(a && a.id === "waypoint:1");
assert.equal(a.name, "Picnic rock");
assert.equal(a.y, 15);
const auto = ex6.addAnnotation({ x: 30, z: -40 });
assert.equal(auto.name, "Waypoint 2");
assert.equal(ex6.annotations().length, 2);
assert.equal(ex6.renameAnnotation(a.id, "Sunset rock"), true);
assert.equal(ex6.annotations().find((w) => w.id === a.id).name, "Sunset rock");
assert.equal(ex6.removeAnnotation(a.id), true);
assert.equal(ex6.annotations().length, 1);
assert.equal(ex6.addAnnotation({}), null, "invalid annotation rejected");

// ---------- Postcards ----------
const pc = ex6.addPostcard({ image: "data:image/jpeg;base64,AAAA", caption: "golden hour", x: 10, y: 20, z: -30 });
assert.ok(pc && pc.id === "postcard:1");
assert.ok(pc.title.startsWith("Postcard"));
assert.equal(ex6.postcards().length, 1);
for (let i = 0; i < 9; i++) ex6.addPostcard({ image: "x", caption: "c" + i });
assert.equal(ex6.postcards().length, 8, "postcard gallery bounded");
assert.equal(ex6.removePostcard(ex6.postcards()[0].id), true);
assert.equal(ex6.postcards().length, 7);

// ---------- Persistence (best effort, no double pay, reset) ----------
const store = fakeStorage();
const ex7 = fresh(store);
ex7.update(0.1, firstShrine.x, firstShrine.y + 2, firstShrine.z, true);
ex7.addAnnotation({ x: 5, z: -5, name: "Saved mark" });
ex7.addPostcard({ image: "data:image/jpeg;base64,BBBB", caption: "saved shot" });
const lightBeforeReload = ex7.stats().currencies.light;
const percentBeforeReload = ex7.completion().percent;
assert.ok(store.getItem(EXPLORE_STORAGE_KEY), "progress written");
const ex7b = fresh(store);
assert.equal(ex7b.restored, true, "progress restored");
assert.equal(ex7b.has(firstShrine.id), true);
assert.equal(ex7b.entry(firstShrine.id).displayName, firstShrine.name);
assert.equal(ex7b.stats().currencies.light, lightBeforeReload);
assert.equal(ex7b.completion().percent, percentBeforeReload);
assert.equal(ex7b.annotations()[0].name, "Saved mark");
assert.equal(ex7b.postcards()[0].caption, "saved shot");
assert.equal(ex7b.isExplored(firstShrine.x, firstShrine.z), true);
ex7b.update(0.1, firstShrine.x, firstShrine.y + 2, firstShrine.z, true);
assert.equal(ex7b.stats().currencies.light, lightBeforeReload, "reload cannot re-pay discoveries");
// A blocked/private storage does not throw.
const blocked = {
  getItem() { throw new Error("blocked"); },
  setItem() { throw new Error("blocked"); },
  removeItem() { throw new Error("blocked"); },
};
const exBlocked = fresh(blocked);
exBlocked.update(0.1, firstShrine.x, firstShrine.y + 2, firstShrine.z, true);
assert.equal(exBlocked.has(firstShrine.id), true, "session works without storage");
ex7b.reset();
assert.equal(ex7b.completion().found, 0);
assert.equal(ex7b.stats().currencies.light, 0);
assert.equal(ex7b.annotations().length, 0);
assert.equal(ex7b.postcards().length, 0);
assert.equal(store.getItem(EXPLORE_STORAGE_KEY), null, "reset clears storage");

// ---------- Every entry is reachable; full completion = 100% ----------
const ex8 = fresh();
const allEntries = ex8.entries();
let expectedLight = 0, expectedLore = 0, expectedXp = 0;
for (const e of allEntries) {
  expectedLight += e.payout.light;
  expectedLore += e.payout.lore;
  expectedXp += e.payout.xp;
  if (e.type === "region") {
    // Find a land sample inside this region.
    let found = false;
    for (let x = -1000; x <= 1000 && !found; x += 100) {
      for (let z = -1000; z <= 1000 && !found; z += 100) {
        const r = terrain.regionAt(x, z);
        if (r.index === e.regionIndex && terrain.heightAt(x, z) > WATER_LEVEL + 2) {
          ex8.update(0.1, x, terrain.heightAt(x, z) + 5, z, true);
          found = true;
        }
      }
    }
    assert.ok(found, `found a sample point for region ${e.id}`);
  } else {
    ex8.update(0.1, e.x, e.y, e.z, true);
  }
}
const comp = ex8.completion();
assert.equal(comp.found, comp.total, `all entries discoverable (${comp.found}/${comp.total})`);
assert.equal(comp.percent, 100, "atlas reaches 100%");
for (const t of ATLAS_TYPES) assert.equal(comp.byType[t].found, comp.byType[t].total, `${t} complete`);
const cur = ex8.stats().currencies;
assert.equal(cur.light, expectedLight, "total light payout matches atlas");
assert.equal(cur.lore, expectedLore, "total lore payout matches atlas");
assert.equal(cur.xp, expectedXp, "total xp payout matches atlas");

// ---------- Onboarding: first discovery lands well inside a minute, no forced motion ----------
const ex9 = fresh();
const spawn = placements.spawn;
// Simulate the player simply holding forward toward the nearest unknown place
// at cruise speed (27 u/s). No auto-motion: each step is explicit input.
const nearestUnknown = ex9.entries()
  .filter((e) => e.type !== "region" && e.id !== firstShrine.id)
  .sort((a, b) => Math.hypot(a.x - spawn.x, a.z - spawn.z) - Math.hypot(b.x - spawn.x, b.z - spawn.z))[0];
const target = ex9.entry(firstShrine.id);
const targetDist = Math.hypot(target.x - spawn.x, target.z - spawn.z);
let px = spawn.x, pz = spawn.z, py = spawn.y;
let elapsed = 0;
let firstDiscoveryAt = null;
const dt = 0.1;
const speed = 27;
const allEvents = [];
while (elapsed < 60 && firstDiscoveryAt === null) {
  const dx = target.x - px, dz = target.z - pz;
  const d = Math.hypot(dx, dz);
  if (d > 0.001) {
    const stepLen = Math.min(d, speed * dt);
    px += (dx / d) * stepLen;
    pz += (dz / d) * stepLen;
  }
  py += ((target.y + 5) - py) * Math.min(1, dt * 1.5);
  ex9.update(dt, px, py, pz, true);
  elapsed += dt;
  for (const evt of ex9.drainEvents()) {
    allEvents.push(evt);
    if (evt.kind === "discovery" && evt.id === target.id) firstDiscoveryAt = elapsed;
  }
}
assert.ok(nearestUnknown, "another unknown place exists");
assert.ok(firstDiscoveryAt !== null, "first shrine discovered while flying toward it");
assert.ok(firstDiscoveryAt < 60, `first discovery in ${firstDiscoveryAt.toFixed(1)}s (< 60s)`);
assert.ok(firstDiscoveryAt < 15, `first discovery is an early win (${firstDiscoveryAt.toFixed(1)}s)`);
assert.ok(targetDist < 180, "goal is close enough for a first-minute win");
assert.ok(allEvents.some((e) => e.kind === "discovery"), "discovery event observed");

// ---------- Optional Bloom Run mode (off by default, optional storm + chapters) ----------
const ex10 = fresh();
ex10.update(0.1, spawn.x, spawn.y, spawn.z, true);
ex10.drainEvents();
// 30 s idle with the mode off: zero storm events.
for (let i = 0; i < 300; i++) ex10.update(0.1, spawn.x, spawn.y, spawn.z, true);
let idleEvents = ex10.drainEvents();
assert.equal(idleEvents.filter((e) => e.kind === "gust-optional").length, 0, "no storm when optional mode is off");
assert.equal(ex10.bloomState().phase, "calm");
// Turn it on: storm cadence runs, ship still does not get pushed.
const bs = ex10.setBloomRun(true);
assert.equal(bs.enabled, true);
assert.ok(ex10.drainEvents().some((e) => e.kind === "bloom-mode" && e.enabled === true));
let gusts = 0;
for (let i = 0; i < 300; i++) {
  ex10.update(0.1, spawn.x, spawn.y, spawn.z, true);
  for (const evt of ex10.drainEvents()) if (evt.kind === "gust-optional") gusts++;
}
assert.ok(gusts >= 1, "storm gust cadence fires in optional mode");
const posAfterOptional = ex10.stats().position;
assert.equal(posAfterOptional.x, spawn.x, "optional mode never moves the ship");
assert.equal(posAfterOptional.z, spawn.z, "optional mode never moves the ship");
// Turning it off stops the storm again.
ex10.setBloomRun(false);
ex10.drainEvents();
for (let i = 0; i < 300; i++) ex10.update(0.1, spawn.x, spawn.y, spawn.z, true);
assert.equal(ex10.drainEvents().filter((e) => e.kind === "gust-optional").length, 0, "storm stops when disabled");

// Chapters: deliver to the three hubs of the first chapter while optional mode is on.
const ex11 = fresh();
const hubs = ex11.entries().filter((e) => e.routeHub);
assert.ok(hubs.length >= 3, "at least three route hubs");
const chapterHubs = hubs.slice(0, 3);
for (const h of hubs) ex11.update(0.1, h.x, h.y, h.z, true);
ex11.drainEvents();
ex11.setBloomRun(true);
const lightBeforeBloom = ex11.stats().currencies.light;
for (let i = 0; i < chapterHubs.length; i++) {
  const from = hubs[i === 0 ? 3 % hubs.length : 0];
  const to = chapterHubs[i];
  const fromEntry = ex11.entry(from.id);
  const charted = ex11.setRoute(from.id, to.id);
  assert.equal(charted.ok, true, `chapter route ${to.id} charted`);
  ex11.update(0.1, fromEntry.x, fromEntry.y, fromEntry.z, true);
  ex11.drainEvents();
  ex11.update(0.1, to.x, to.y, to.z, true);
  const evts = ex11.drainEvents();
  if (i < chapterHubs.length - 1) {
    assert.ok(evts.some((e) => e.kind === "route-delivered" && e.to === to.id));
    assert.ok(!evts.some((e) => e.kind === "bloom-payout"), "no payout before chapter completes");
  } else {
    const payout = evts.find((e) => e.kind === "bloom-payout");
    assert.ok(payout, "chapter bloom payoff emitted");
    assert.equal(payout.payout.light, BLOOM_CHAPTER_PAYOUT.light);
  }
}
assert.equal(ex11.bloomState().blooms, 1);
const lightDelta = ex11.stats().currencies.light - lightBeforeBloom;
assert.ok(lightDelta >= BLOOM_CHAPTER_PAYOUT.light, "chapter payout added to journey");

console.log("explore2 checks passed");
console.log(`  atlas entries: ${atlasA.entries.length} (${ATLAS_TYPES.map((t) => t + ":" + atlasA.entries.filter((e) => e.type === t).length).join(", ")})`);
console.log(`  spawn → first shrine: ${spawnDist.toFixed(0)}u, first discovery in ${firstDiscoveryAt.toFixed(1)}s`);
console.log(`  vertical secrets: ${atlasA.entries.filter((e) => e.vertical).length}`);
