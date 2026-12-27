#!/usr/bin/env node
/**
 * scripts/test-gameplay-fixes.mjs — regression checks for the gameplay /
 * flight / loop workstream (Judge 2 P0/P1, Judge 3 audio, Judge 4 onboarding).
 *
 *   node scripts/test-gameplay-fixes.mjs
 *
 * Part 1 (pure, always runs): orb corridor containment and chain coverage,
 * straight-cruise pickup math, chapter grouping from ACTIVE beacons, gameplay
 * delivery radius / payout / gust event integration, zero-baseline wind lift,
 * look-settings parsing and onboarding card pips.
 *
 * Part 2 (browser, runs when dist/ is built and playwright-core resolves):
 * zero-input drift, level cruise, hover glide, soft corridor wall, 5 s idle
 * opening run at 60 fps and 0.05 s steps, 60 s straight cruise orb audit,
 * chapter payout through the real page, storm warn/gust/clear weather drive
 * and adaptive audio layers.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";

import * as THREE from "../apps/lumen-drift/three.module.min.js";
import { createWorld } from "../apps/lumen-drift/world.js";
import {
  ORB_COUNT, ORB_STEP, ORB_PICKUP, ORB_OPENING_PICKUP, ORB_OPENING_TIME,
  chainPoint, openingTrailPoint, withinCorridor, magnetRadius, countAhead,
} from "../apps/lumen-drift/collection.js";
import { buildChapterGroups, createGameplay, STORM_GRACE } from "../apps/lumen-drift/gameplay.js";
import { createWind, updraftAt } from "../apps/lumen-drift/wind.js";
import { parseLookSettings, SETTINGS_KEY } from "../apps/lumen-drift/controls.js";
import { STAGE, createOnboardingState, goalFor, pipsFor } from "../apps/lumen-drift/onboarding.js";
import { REGION_SCORES } from "../apps/lumen-drift/audio.js";

const report = { pure: {}, browser: null };
const world = createWorld();
const CEILING = 34;

// ===========================================================================
// 1. Orb chain containment + altitude band
// ===========================================================================
{
  let checked = 0;
  for (let k = 0; k <= 36; k++) {
    const origin = -9 - k * 97.3;
    for (const lane of [world.canyonCenter(0), -25, 25, 0]) {
      for (let i = 0; i < ORB_COUNT; i++) {
        const p = chainPoint(world, origin, i, lane, CEILING);
        assert.ok(withinCorridor(world, p.x, p.y, p.z, CEILING), `chain orb inside corridor at z=${p.z.toFixed(1)}`);
        const off = Math.abs(p.x - world.canyonCenter(p.z));
        const half = world.corridorHalf(p.z);
        assert.ok(off <= half - 1.5 + 1e-6, `lateral inside corridor-1.5: off=${off.toFixed(2)} half=${half.toFixed(2)}`);
        const ground = world.terrainHeight(p.x, p.z);
        assert.ok(p.y >= ground + 2.5 - 1e-6, "altitude above terrain+2.5");
        assert.ok(p.y <= Math.min(ground + 8, CEILING - 2.5) + 1e-6, "altitude below band / ceiling");
        checked++;
      }
    }
  }
  // A fresh chain keeps >= 6 lights inside 80 u ahead of the ship.
  const fresh = [];
  for (let i = 0; i < ORB_COUNT; i++) fresh.push(chainPoint(world, -9, i, world.canyonCenter(0), CEILING));
  assert.ok(countAhead(fresh, 0, 80) >= 6, `fresh chain has >=6 ahead within 80u (got ${countAhead(fresh, 0, 80)})`);
  // Opening trail is reachable at any spawn altitude (5, ground+5.2, 7.5).
  for (const alt of [5.0, Math.max(5.0, world.terrainHeight(world.canyonCenter(0), 0) + 5.2), 7.5]) {
    for (let i = 0; i < 3; i++) {
      const p = openingTrailPoint(world, { x: world.canyonCenter(0), y: alt, z: 0 }, i, CEILING);
      assert.ok(withinCorridor(world, p.x, p.y, p.z, CEILING), "opening trail inside corridor");
      assert.ok(Math.abs(p.y - alt) <= 0.5, "opening trail sits at ship altitude");
    }
  }
  assert.equal(magnetRadius(0, 0), ORB_OPENING_PICKUP);
  assert.equal(magnetRadius(ORB_OPENING_TIME - 0.1, 2), ORB_OPENING_PICKUP);
  assert.equal(magnetRadius(ORB_OPENING_TIME + 0.1, 0), ORB_PICKUP);
  assert.equal(magnetRadius(5, 3), ORB_PICKUP);
  report.pure.orbs = { checked, freshAhead80: countAhead(fresh, 0, 80) };
}

// ===========================================================================
// 2. Straight 60 s normal-throttle cruise picks up >= 8 lights
// ===========================================================================
{
  const shipX = world.canyonCenter(0);
  const shipY = Math.max(5.0, world.terrainHeight(shipX, 0) + 5.2);
  const orbs = [];
  for (let i = 0; i < ORB_COUNT; i++) {
    const o = chainPoint(world, -9, i, shipX, CEILING);
    if (i < 3) Object.assign(o, openingTrailPoint(world, { x: shipX, y: shipY, z: 0 }, i, CEILING));
    orbs.push({ ...o });
  }
  let next = ORB_COUNT;
  let z = 0, v = 6, collected = 0, minAhead = 99;
  const dt = 1 / 60;
  for (let t = 0; t < 60; t += dt) {
    v += (15 - 0.6 * v) * dt;
    if (v > 23) v = 23;
    z -= v * dt;
    const magnet = t < ORB_OPENING_TIME && collected < 3 ? ORB_OPENING_PICKUP : ORB_PICKUP;
    for (let j = 0; j < orbs.length; j++) {
      const o = orbs[j];
      if (o.z - z > 55) { orbs[j] = chainPoint(world, -9, next++, shipX, CEILING); continue; }
      const dx = o.x - shipX, dy = o.y - shipY, dz = o.z - z;
      if (dx * dx + dy * dy + dz * dz < magnet * magnet) {
        collected++;
        orbs[j] = chainPoint(world, -9, next++, shipX, CEILING);
      }
      assert.ok(withinCorridor(world, orbs[j].x, orbs[j].y, orbs[j].z, CEILING), "recycled orb stays reachable");
    }
    minAhead = Math.min(minAhead, countAhead(orbs, z, 80));
  }
  assert.ok(collected >= 8, `straight cruise collects >= 8 lights (got ${collected})`);
  assert.ok(minAhead >= 6, `>= 6 lights within 80u ahead throughout (min ${minAhead})`);
  report.pure.straightCruise = { collected, minAhead };
}

// ===========================================================================
// 3. Wind: zero baseline lift, updraft columns only
// ===========================================================================
{
  const wind = createWind(THREE, { world });
  const s0 = wind.sample(world.canyonCenter(0), 6, 0, 0, -1);
  assert.equal(s0.lift, 0, "baseline river lift at spawn is zero");
  // Find a real updraft column and verify lift exists only inside it.
  let column = null;
  for (let j = -8; j <= 2 && !column; j++) {
    const cz = j * 190 - 38 + (world.hash01(j, 1, 621) - 0.5) * 54;
    const cx = world.canyonCenter(cz) + (world.hash01(j, 2, 621) * 2 - 1) * 2.0;
    const gy = world.terrainHeight(cx, cz);
    if (updraftAt(world, cx, gy + 5, cz) > 2) column = { cx, cz, gy };
  }
  assert.ok(column, "an updraft column exists");
  const sIn = wind.sample(column.cx, column.gy + 5, column.cz, 0, -1);
  const columnLift = sIn.lift;
  assert.ok(columnLift > 2, "lift exists inside an updraft column");
  const sOut = wind.sample(column.cx + 30, column.gy + 5, column.cz, 0, -1);
  assert.equal(sOut.lift, 0, "no lift well outside the column");
  // Sample a grid of river-centre points at cruising altitude: only a tiny
  // fraction may sit inside a narrow column, the baseline is 0.
  let nonzero = 0, total = 0;
  for (let z = -40; z > -1200; z -= 7) {
    for (let dx = -6; dx <= 6; dx += 3) {
      const x = world.canyonCenter(z) + dx;
      if (updraftAt(world, x, 8, z) > 0) nonzero++;
      total++;
    }
  }
  assert.ok(nonzero / total < 0.12, `updrafts are sparse (${nonzero}/${total} samples)`);
  report.pure.wind = { baselineLift: 0, columnLift: +columnLift.toFixed(2), updraftCoverage: +(nonzero / total).toFixed(3) };
}

// ===========================================================================
// 4. Chapters derive from ACTIVE beacons (sorted by z, groups of 3)
// ===========================================================================
{
  const sparse = buildChapterGroups([
    { id: "beacon:0", z: 100 }, { id: "beacon:-2", z: -368 }, { id: "beacon:-3", z: -625 },
    { id: "beacon:-4", z: -866 }, { id: "beacon:-6", z: -1350 }, { id: "beacon:-8", z: -1830 },
  ]);
  assert.equal(sparse.length, 2);
  assert.deepEqual(sparse[0].ids, ["beacon:-2", "beacon:-3", "beacon:-4"]);
  assert.deepEqual(sparse[1].ids, ["beacon:-6", "beacon:-8"]);
  assert.ok(!sparse.some((g) => g.ids.includes("beacon:0")), "beacon behind spawn is ignored");

  const full = [];
  for (let i = -1; i >= -12; i--) full.push({ id: "beacon:" + i, z: 120 + i * 245 });
  const groups = buildChapterGroups(full);
  assert.equal(groups.length, 4);
  for (const g of groups) assert.equal(g.ids.length, 3);
  assert.deepEqual(groups[0].ids, ["beacon:-1", "beacon:-2", "beacon:-3"]);
  assert.deepEqual(groups[1].ids, ["beacon:-4", "beacon:-5", "beacon:-6"]);
  report.pure.chapters = { sparse: sparse.map((g) => g.ids), full: groups.map((g) => g.ids) };
}

// ===========================================================================
// 5. Gameplay integration: physical delivery, payout once, gust events
// ===========================================================================
{
  const bz = (i) => -368 + (i + 2) * 245;
  const beacon = (i) => ({
    id: "beacon:" + i, type: "beacon", name: "Beacon Shrine", active: true,
    x: world.canyonCenter(bz(i)) + (world.corridorHalf(bz(i)) + 9) * (i % 2 === 0 ? 1 : -1),
    y: 15, z: bz(i),
  });
  const ids = [-2, -3, -4, -6, -8, -9, -10];
  const beacons = ids.map(beacon);
  let ship = { x: world.canyonCenter(-368), y: 9, z: -368 };
  let t = 0;
  const active = () => beacons.filter((b) => Math.hypot(b.x - ship.x, b.z - ship.z) <= 235);
  const api = {
    drainEvents: () => [],
    nearest: (x, z, type) => {
      let best = null, bd = Infinity;
      for (const b of active()) {
        if (type && b.type !== type) continue;
        const d = Math.hypot(b.x - x, b.z - z);
        if (d < bd) { bd = d; best = b; }
      }
      return best ? { structure: best, distance: bd } : null;
    },
  };
  const gp = createGameplay(THREE, { world, getStructures: active, getStructuresApi: () => api });
  gp.reset();
  const step = (dt = 0.25) => { t += dt; gp.update(dt, t, ship.x, ship.y, ship.z, true); return gp.drainEvents(); };
  // Register the streamed window around the first shrine.
  step(0.25);
  const first = beacons[0];

  // (a) 30 u away with lights: no delivery (old 42 u drive-by is gone).
  ship.x = first.x - 30; ship.z = first.z;
  gp.addLight(0, 0, 0); gp.addLight(0, 0, 0);
  let evs = step(0.25);
  assert.equal(evs.filter((e) => e.kind === "delivery").length, 0, "no delivery at 30 u");
  assert.equal(gp.stats().carried, 2);
  // (b) Inside 16 u: delivers.
  ship.x = first.x - 16 * 0.8; ship.z = first.z + 16 * 0.6;
  evs = step(0.25);
  const deliveries = evs.filter((e) => e.kind === "delivery");
  assert.equal(deliveries.length, 1, "delivery fires inside 17 u");
  assert.equal(deliveries[0].lights, 2);
  assert.ok(deliveries[0].x === first.x && deliveries[0].z === first.z);
  assert.equal(gp.stats().quest.progress, 1, "chapter progress 1/3");

  // (c) Light the rest of chapter 0 (-3, -4): points 2/3 then payout once.
  const payouts = [];
  for (let k = 1; k <= 2; k++) {
    const b = beacons[k];
    ship.x = b.x - 10; ship.z = b.z;
    step(0.25);
    gp.addLight(0, 0, 0); gp.addLight(0, 0, 0); gp.addLight(0, 0, 0);
    evs = step(0.25);
    assert.equal(evs.filter((e) => e.kind === "delivery").length, 1, "delivery at shrine " + b.id);
    payouts.push(...evs.filter((e) => e.kind === "payout"));
    if (k === 1) assert.equal(gp.stats().quest.progress, 2, "chapter progress 2/3 (never resets)");
  }
  assert.equal(payouts.length, 1, "chapter pays out exactly once when 3/3");
  assert.equal(payouts[0].lights, 12);
  assert.equal(payouts[0].chapter, 0);
  assert.equal(payouts[0].chapterKey, "beacon:-2|beacon:-3|beacon:-4");
  assert.equal(gp.stats().quest.progress, 3);
  assert.equal(gp.stats().quest.awarded, true);
  // Extra updates never double-pay.
  for (let i = 0; i < 8; i++) payouts.push(...step(0.25).filter((e) => e.kind === "payout"));
  assert.equal(payouts.length, 1, "no duplicate payout");

  // (d) Second active group (-6, -8, -9) also reaches 3/3 and pays +12.
  for (let k = 3; k <= 5; k++) {
    const b = beacons[k];
    ship.x = b.x - 10; ship.z = b.z;
    step(0.25);
    gp.addLight(0, 0, 0);
    evs = step(0.25);
    payouts.push(...evs.filter((e) => e.kind === "payout"));
  }
  assert.equal(payouts.length, 2, "second active group pays too");
  assert.equal(payouts[1].chapter, 1);
  assert.equal(gp.stats().quest.bloomed, 2);
  assert.equal(gp.stats().quest.payout, 24);
  report.pure.gameplay = {
    deliveryLights: deliveries[0].lights,
    payouts: payouts.map((p) => ({ chapter: p.chapter, key: p.chapterKey, lights: p.lights })),
  };

  // (e) Combo window is 9 s and x3 is reachable.
  const gp2 = createGameplay(THREE, { world, getStructures: () => [], getStructuresApi: () => null });
  gp2.reset();
  for (let i = 0; i < 7; i++) gp2.addLight(0, 0, 0);
  assert.equal(gp2.stats().comboMult, 3, "7 chained lights reach x3");
  let tt = 0;
  for (let i = 0; i < 32; i++) { tt += 0.25; gp2.update(0.25, tt, 0, 6, 0, true); }
  assert.equal(gp2.stats().combo, 7, "streak survives 8 s (9 s window)");
  for (let i = 0; i < 6; i++) { tt += 0.25; gp2.update(0.25, tt, 0, 6, 0, true); }
  assert.equal(gp2.stats().combo, 0, "streak decays after 9 s");

  // (f) Storm warning -> gust -> clear events with zero carry.
  const gp3 = createGameplay(THREE, { world, getStructures: () => [], getStructuresApi: () => null });
  gp3.reset();
  const all = [];
  let t3 = 0;
  for (let i = 0; i < 360; i++) { t3 += 0.25; gp3.update(0.25, t3, 0, 6, 0, true); all.push(...gp3.drainEvents()); }
  const kinds = all.map((e) => e.kind);
  assert.ok(kinds.includes("storm-warn"), "storm-warn event emitted");
  assert.ok(kinds.includes("gust"), "gust event emitted even with zero carry");
  assert.ok(kinds.includes("storm-clear"), "storm-clear event emitted");
  assert.equal(STORM_GRACE, 45);
  report.pure.stormEvents = { warn: kinds.filter((k) => k === "storm-warn").length, gust: kinds.filter((k) => k === "gust").length, clear: kinds.filter((k) => k === "storm-clear").length };
}

// ===========================================================================
// 6. Controls look settings + onboarding pips
// ===========================================================================
{
  assert.equal(SETTINGS_KEY, "lumen-drift:settings:v1");
  const a = parseLookSettings({ sensitivity: 1.6, invertY: true });
  assert.equal(a.sensitivity, 1.6);
  assert.equal(a.invertY, true);
  const b = parseLookSettings(JSON.stringify({ look: { sensitivity: 0.5, invertY: false } }));
  assert.equal(b.sensitivity, 0.5);
  assert.equal(b.invertY, false);
  assert.equal(parseLookSettings("not json").sensitivity, 1);
  assert.equal(parseLookSettings({ sensitivity: 99 }).sensitivity, 3);
  assert.equal(parseLookSettings({ sensitivity: -1 }).sensitivity, 1);

  assert.equal(pipsFor(STAGE.collect, 0), "\u25c7\u25c7");
  assert.equal(pipsFor(STAGE.collect, 1), "\u25c6\u25c7");
  assert.equal(pipsFor(STAGE.shrine, 2), "\u25c6\u25c6");
  assert.equal(goalFor(STAGE.collect, { hint: "H", carried: 1 }).pips, "\u25c6\u25c7");
  const sm = createOnboardingState({ storage: null });
  sm.begin();
  assert.equal(sm.begin(), true);
  sm.update({ dt: 0.1, carried: 0, beaconDistance: 100 });
  assert.equal(sm.snapshot().stage, STAGE.collect);
  sm.update({ dt: 0.1, carried: 2, beaconDistance: 100 });
  assert.equal(sm.snapshot().stage, STAGE.shrine);
  assert.equal(REGION_SCORES.length, 4, "four region score profiles");
  report.pure.controls = { settings: a, pips: pipsFor(STAGE.collect, 1) };
}

console.log("pure checks passed");

// ===========================================================================
// Part 2 — browser checks (optional prerequisites)
// ===========================================================================
const repo = path.resolve(".");
const root = path.join(repo, "dist");
let chromium = null;
try {
  const require = createRequire(import.meta.url);
  ({ chromium } = require("playwright-core"));
} catch (err) { /* handled below */ }

if (!chromium || !fs.existsSync(path.join(root, "lumen-drift", "index.html"))) {
  console.log("browser checks skipped (need scripts/build.sh dist/ and playwright-core on NODE_PATH)");
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const home = process.env.HOME || "/root";
  const roots = [path.join(home, "Library", "Caches", "ms-playwright"), path.join(home, ".cache", "ms-playwright")];
  const found = [];
  function walk(dir, depth) {
    if (depth > 4) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === "chrome-headless-shell" || e.name === "chrome") found.push(p);
    }
  }
  for (const r of roots) walk(r, 0);
  found.sort().reverse();
  return found.find((p) => p.includes("headless")) || found[0];
}

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let file = path.resolve(root, "." + urlPath);
  if (urlPath.endsWith("/")) file = path.join(file, "index.html");
  if ((file !== root && !file.startsWith(root + path.sep)) || !fs.existsSync(file)) {
    res.writeHead(404); res.end("not found"); return;
  }
  res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});
const pageErrors = [];
async function freshPage(query) {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.on("pageerror", (e) => pageErrors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") pageErrors.push("console: " + m.text()); });
  await page.addInitScript(() => { try { localStorage.clear(); } catch (err) { /* ignore */ } });
  await page.goto(`http://127.0.0.1:${port}/lumen-drift/?${query}`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__lumenDebug?.ecosystem, null, { timeout: 240000 });
  return page;
}
const results = {};
const fail = [];

// ---------- B1: idle drift, level cruise, FOV, hover, soft corridor wall ----------
{
  const page = await freshPage("debug=1&api=off&cycle=off&weather=clear");
  await page.click("#start-btn");
  const r = await page.evaluate(() => {
    const d = window.__lumenDebug; d.paused = true;
    const fire = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    const out = {};
    // zero-input drift at spawn
    const y0 = d.getState().shipY;
    d.advance(10, 0.05);
    out.driftSpawn = Math.abs(d.getState().shipY - y0);
    // zero-input drift from y=12
    d.teleport(d.world.canyonCenter(-80), -80, 0, 12);
    const y1 = d.getState().shipY;
    d.advance(10, 0.05);
    out.drift12 = Math.abs(d.getState().shipY - y1);

    // W-only level cruise: y stays within +-0.5, speed builds to cap
    d.teleport(d.world.canyonCenter(-60), -60, 0, 12);
    const yc = d.getState().shipY;
    fire("keydown", "w");
    const ys = [];
    for (let i = 0; i < 60; i++) { d.advance(0.1, 0.05); ys.push(d.getState().shipY); }
    out.cruiseRange = Math.max(...ys.map((y) => Math.abs(y - yc)));
    out.cruiseY0 = yc;
    // constant boost: FOV constant across valley positions
    fire("keydown", "shift");
    d.advance(4, 0.05);
    const sA = d.getState();
    d.teleport(d.world.canyonCenter(-420) + 5, -420, 0, 12);
    fire("keydown", "w"); fire("keydown", "shift");
    d.advance(4, 0.05);
    const sB = d.getState();
    out.fovBoostA = sA.fov; out.fovBoostB = sB.fov; out.fovDelta = Math.abs(sA.fov - sB.fov);
    out.speedBoost = sB.speed;
    fire("keyup", "w"); fire("keyup", "shift");

    // Hover: stops idle drift but still glides with W
    d.teleport(d.world.canyonCenter(-100), -100, 0, 12);
    d.advance(1.0, 0.05);
    fire("keydown", "w"); fire("keydown", "h");
    d.advance(2.5, 0.05);
    const hGlide = d.getState();
    out.hoverGlideSpeed = hGlide.speed;
    out.hoverGlideAlt = Math.abs(hGlide.shipY - 12);
    fire("keyup", "w");
    d.advance(1.5, 0.05);
    out.hoverStopSpeed = d.getState().speed;
    fire("keyup", "h");

    // Soft corridor wall: strafing into the wall does not force-yaw the ship
    d.teleport(d.world.canyonCenter(-200), -200, 0, 12);
    const yaw0 = d.getState().yaw;
    fire("keydown", "d");
    d.advance(2.5, 0.05);
    const wall = d.getState();
    out.wallYawDrift = Math.abs(wall.yaw - yaw0);
    out.wallPush = wall.corridorPush;
    fire("keyup", "d");
    d.advance(0.5, 0.05);
    return out;
  });
  results.flight = r;
  if (r.driftSpawn > 0.3) fail.push(`zero-input drift at spawn ${r.driftSpawn.toFixed(3)}u > 0.3`);
  if (r.drift12 > 0.3) fail.push(`zero-input drift at y=12 ${r.drift12.toFixed(3)}u > 0.3`);
  if (r.cruiseRange > 0.5) fail.push(`level cruise y drifted ${r.cruiseRange.toFixed(2)}u > 0.5`);
  if (r.fovDelta > 1.5) fail.push(`FOV at constant boost moved ${r.fovDelta.toFixed(2)}deg > 1.5`);
  if (!(r.hoverGlideSpeed > 2)) fail.push(`hover killed forward glide (speed ${r.hoverGlideSpeed.toFixed(2)})`);
  if (r.hoverGlideAlt > 1.5) fail.push(`hover glide changed altitude by ${r.hoverGlideAlt.toFixed(2)}`);
  if (r.hoverStopSpeed > 0.8) fail.push(`hover did not stop drift (speed ${r.hoverStopSpeed.toFixed(2)})`);
  if (r.wallYawDrift > 0.05) fail.push(`corridor strafe auto-yawed the ship by ${r.wallYawDrift.toFixed(2)}rad`);
  // Pointer lock must never throw from L / double-click (capture is optional).
  await page.evaluate(() => { window.__lumenDebug.paused = false; });
  await page.mouse.dblclick(420, 260).catch(() => {});
  await page.keyboard.press("KeyL").catch(() => {});
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(150);
  results.pointerLock = await page.evaluate(() => ({
    locked: !!document.pointerLockElement,
    lockedFlag: !!window.__lumenDebug.controls.state.pointerLocked,
  }));
  await page.close();
}

// ---------- B2: 5 s idle then W-only opening run (60 fps and 0.05 s steps) ----------
async function openingRun(dt) {
  const page = await freshPage("debug=1&api=off&cycle=off&weather=clear");
  await page.click("#start-btn");
  const r = await page.evaluate(async ({ dt }) => {
    const d = window.__lumenDebug; d.paused = true;
    const fire = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
    d.advance(5, 0.05);
    const yBefore = d.getState().shipY;
    const firstTarget = d.gameplay.nextBeacon(d.getState().shipX, d.getState().shipZ);
    const firstDist = firstTarget ? firstTarget.distance : Infinity;
    const held = {};
    const setKey = (k, on) => {
      if (on && !held[k]) { held[k] = true; fire("keydown", k); }
      else if (!on && held[k]) { held[k] = false; fire("keyup", k); }
    };
    let simT = 0, threeAt = null, deliveredAt = null, emptyShrineFlip = false, maxSim = 40;
    let wOnlyScoreAt4 = null;
    setKey("w", true);
    while (simT < maxSim) {
      const snap = d.onboarding.stats();
      const st = d.getState();
      let target = null;
      if (snap.stage === "collect") {
        let bd = Infinity;
        for (const o of d.orbs) {
          if (o.z >= st.shipZ - 2) continue;
          const dist = Math.hypot(o.x - st.shipX, o.z - st.shipZ);
          if (dist < bd) { bd = dist; target = o; }
        }
      } else {
        target = d.gameplay.nextBeacon(st.shipX, st.shipZ);
      }
      let err = 0;
      if (target) {
        const desired = Math.atan2(-(target.x - st.shipX), -(target.z - st.shipZ));
        err = wrap(desired - st.yaw);
      }
      // W-only during the collect stage (steering keys only once guiding to the shrine)
      const steer = snap.stage !== "collect";
      setKey("arrowleft", steer && err > 0.035);
      setKey("arrowright", steer && err < -0.035);
      d.advance(dt, dt);
      simT += dt;
      const sc = +document.getElementById("score").textContent;
      if (threeAt === null && sc >= 3) threeAt = simT;
      if (wOnlyScoreAt4 === null && simT >= 4) wOnlyScoreAt4 = sc;
      const snap2 = d.onboarding.stats();
      if (snap2.stage === "shrine" && d.gameplay.stats().carried === 0) emptyShrineFlip = true;
      if (deliveredAt === null && d.gameplay.stats().litShrines > 0) { deliveredAt = simT; break; }
    }
    for (const k of Object.keys(held)) if (held[k]) setKey(k, false);
    return {
      dt, yBefore, firstDist, threeAt, deliveredAt, wOnlyScoreAt4, emptyShrineFlip,
      carried: d.gameplay.stats().carried, lit: d.gameplay.stats().litShrines,
      toast: document.getElementById("discovery-toast")?.textContent || "",
    };
  }, { dt });
  await page.close();
  return r;
}
{
  const run60 = await openingRun(1 / 60);
  const run15 = await openingRun(0.05);
  results.opening = { fps60: run60, step05: run15 };
  for (const [name, r] of [["60fps", run60], ["0.05s", run15]]) {
    if (r.threeAt === null || r.threeAt > 5.0) fail.push(`${name}: 5s-idle opening collected 3 lights at ${r.threeAt}s (>5s)`);
    if (r.emptyShrineFlip) fail.push(`${name}: onboarding flipped to shrine with zero carried`);
    if (r.deliveredAt === null) fail.push(`${name}: first active shrine was never lit`);
    else {
      const limit = r.firstDist <= 210 ? 15.2 : 32;
      if (r.deliveredAt > limit) fail.push(`${name}: first shrine lit at ${r.deliveredAt.toFixed(1)}s (limit ${limit}s, first target ${r.firstDist.toFixed(0)}u)`);
    }
  }
}

// ---------- B3: 60 s straight W cruise orb audit ----------
{
  const page = await freshPage("debug=1&api=off&cycle=off&weather=clear");
  await page.click("#start-btn");
  const r = await page.evaluate(() => {
    const d = window.__lumenDebug; d.paused = true;
    const fire = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    d.advance(0.2, 0.05);
    const y0 = d.getState().shipY;
    fire("keydown", "w");
    let violations = 0, minAhead = 99, samples = 0, minCorridor = 16;
    // LD-069: measure level trim on open-air samples only. The eco-assets
    // structures (beacon crowns, pavilion pods) intentionally carry the ship
    // over their roofs when it flies straight at them; those collisions are a
    // transient overpass, not an altitude-hold failure.
    const ys = [];
    for (let i = 0; i < 360; i++) {
      d.advance(1 / 6, 1 / 60);
      const a = d.orbAudit();
      const s = d.getState();
      violations += a.count - a.inCorridor;
      minCorridor = Math.min(minCorridor, a.inCorridor);
      minAhead = Math.min(minAhead, a.ahead80);
      samples++;
      if (i % 6 === 5) {
        const onStructure = Number.isFinite(d.structures.floorAt(s.shipX, s.shipY, s.shipZ));
        if (!onStructure) ys.push(s.shipY);
      }
    }
    fire("keyup", "w");
    const st = d.getState();
    const devs = ys.map((y) => Math.abs(y - y0));
    return {
      score: +document.getElementById("score").textContent,
      violations, minCorridor, minAhead, samples, y0,
      clearSamples: devs.length,
      yRange: Math.max(...devs),
      levelFrac: +(devs.filter((dv) => dv <= 0.5).length / Math.max(1, devs.length)).toFixed(3),
      finalDev: devs.length ? devs[devs.length - 1] : 0,
      z: st.shipZ,
    };
  });
  results.straight = r;
  if (r.violations > 0 || r.minCorridor < 16) fail.push(`orb audit: ${r.violations} violations, min in corridor ${r.minCorridor}/16`);
  if (r.minAhead < 6) fail.push(`orb audit: only ${r.minAhead} orbs ahead within 80u`);
  if (r.score < 8) fail.push(`straight 60s cruise collected only ${r.score} lights (<8)`);
  // B1 owns the clean level-hold assertions (no obstacles in that lane).
  // This 60 s run crosses roofs by design, so its trim metrics are reported
  // for context but not used as a gate.
  await page.close();
}

// ---------- B4 + B5: chapter payout through the real page, storm drive, audio ----------
{
  const page = await freshPage("debug=1&api=off&cycle=off");
  await page.click("#start-btn");
  const chapter = await page.evaluate(() => {
    const d = window.__lumenDebug; d.paused = true;
    const counter = () => d.meta.state.snapshot().counters.chapters;
    const lumen = () => d.meta.state.snapshot().lumen;
    const before = { chapters: counter(), lumen: lumen() };
    const steps = [];
    for (let k = 0; k < 3; k++) {
      let t = d.gameplay.nextBeacon(d.getState().shipX, d.getState().shipZ);
      d.teleport(t.x, t.z + 8, 0, 10);
      d.advance(0.4, 0.05);
      t = d.gameplay.nextBeacon(d.getState().shipX, d.getState().shipZ);
      for (let i = 0; i < 3; i++) d.gameplay.addLight(d.getState().shipX, d.getState().shipY, d.getState().shipZ);
      d.advance(0.3, 0.05);
      const q = d.gameplay.stats().quest;
      steps.push({ id: t && t.id, progress: q.progress, complete: q.complete, awarded: q.awarded, chapters: counter(), lumen: lumen() });
    }
    d.advance(4, 0.05);
    const after = { chapters: counter(), lumen: lumen(), quest: d.gameplay.stats().quest };
    // Next chapter begins immediately: approach the next target beacon.
    const nxt = d.gameplay.nextBeacon(d.getState().shipX, d.getState().shipZ);
    let nextChapter = null;
    if (nxt) {
      d.teleport(nxt.x, nxt.z + 8, 0, 10);
      d.advance(0.5, 0.05);
      nextChapter = { id: nxt.id, quest: d.gameplay.stats().quest };
    }
    return { before, steps, after, nextChapter };
  });
  results.chapter = chapter;
  if (chapter.after.chapters !== chapter.before.chapters + 1) fail.push(`chapter payout: chapters ${chapter.before.chapters} -> ${chapter.after.chapters} (expected +1)`);
  if (chapter.after.quest.bloomed !== 1 || chapter.after.quest.payout !== 12) fail.push(`chapter payout: bloomed=${chapter.after.quest.bloomed} payout=${chapter.after.quest.payout}`);
  if (chapter.after.lumen < chapter.before.lumen + 12) fail.push("chapter payout: lumen did not grow by at least +12");
  if (!chapter.nextChapter || chapter.nextChapter.quest.chapter < 1) fail.push("next chapter did not begin after payout");

  // Storm: grace expires -> warn drives weather rain -> gust drives storm and
  // scatters carried lights -> clear restores weather. Audio running + layers.
  const storm = await page.evaluate(async () => {
    const d = window.__lumenDebug;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const mix = () => {
      const a = d.getAudio();
      return a.layers ? { running: a.layers.running, layers: a.layers.layers } : null;
    };
    // Carry 7 lights into the first gust window.
    for (let i = 0; i < 7; i++) d.gameplay.addLight(d.getState().shipX, d.getState().shipY, d.getState().shipZ);
    d.teleport(d.world.canyonCenter(-40), -40, 0, 14);
    let t = 0, warn = null, gust = null, clear = null, sawWarnEvent = false;
    for (let i = 0; i < 420 && !(warn && gust && clear); i++) {
      d.advance(0.25, 0.05);
      t += 0.25;
      const q = d.gameplay.stats().quest;
      const w = d.livingWorld().weather;
      if (!warn && q.storm === "warn") {
        warn = { t, weather: w, rain: d.livingWorld().rain };
        await sleep(800); // let the WebAudio targets settle in real time
        warn.mix = mix();
      }
      if (!gust && q.storm === "gust") {
        gust = {
          t, weather: d.livingWorld().weather, rain: d.livingWorld().rain,
          carried: d.gameplay.stats().carried,
          toast: document.getElementById("discovery-toast")?.textContent || "",
        };
        await sleep(800);
        gust.mix = mix();
      }
      if (warn && gust && !clear && q.storm === "calm") {
        clear = { t, weather: d.livingWorld().weather, rain: d.livingWorld().rain };
        await sleep(700);
        clear.mix = mix();
      }
      if (!sawWarnEvent && w === "rain") sawWarnEvent = true;
    }
    return { warn, gust, clear, sawWarnEvent };
  });
  results.storm = storm;
  if (!storm.warn) fail.push("storm never reached warning phase");
  else if (storm.warn.weather !== "rain") fail.push(`storm warn did not drive weather to rain (got ${storm.warn.weather})`);
  if (!storm.gust) fail.push("storm never gusted");
  else {
    if (storm.gust.weather !== "storm") fail.push(`gust did not drive weather to storm (got ${storm.gust.weather})`);
    if (!/scattered/.test(storm.gust.toast)) fail.push(`gust toast missing scattered count (got "${storm.gust.toast}")`);
    if (!(storm.gust.carried < 7)) fail.push(`gust did not scatter carried lights (carried ${storm.gust.carried})`);
    const lg = storm.gust.mix && storm.gust.mix.layers;
    if (!lg || !(lg.rain > 0.03) || !(lg.patter > 0.01)) fail.push(`rain hiss layer missing during storm gust (${JSON.stringify(lg)})`);
    if (!lg || !(lg.rumble > 0.05)) fail.push(`storm rumble layer missing during gust (${JSON.stringify(lg)})`);
  }
  const lw = storm.warn && storm.warn.mix && storm.warn.mix.layers;
  if (!lw || !(lw.rain > 0.03)) fail.push("rain hiss layer missing during storm warning");
  if (!storm.clear) fail.push("storm never cleared");
  else if (storm.clear.weather !== "clear") fail.push(`storm clear did not restore weather (got ${storm.clear.weather})`);

  const audio = await page.evaluate(() => {
    const d = window.__lumenDebug;
    const a = d.getAudio();
    const btn = document.getElementById("sound-btn");
    btn.click();
    const mutedState = d.getAudio().muted;
    btn.click();
    return { first: a, mutedState, unmuted: d.getAudio().muted };
  });
  results.audio = audio;
  if (audio.mutedState !== true || audio.unmuted !== false) fail.push("sound button did not toggle muted flag");
  if (!audio.first.gains) fail.push("audio graph was not created");
  if (!audio.first.layers || audio.first.layers.running !== true) fail.push("audio context not running after start");
  if (audio.first.layers && audio.first.layers.layers) {
    const L = audio.first.layers.layers;
    if (!(L.wind > 0 && L.pad > 0 && L.engine > 0)) fail.push("ambience beds/engine missing from audio mix");
  }
  await page.close();
}

if (pageErrors.length) fail.push("page errors: " + pageErrors.slice(0, 5).join(" | "));
report.browser = results;
report.failures = fail;
report.pageErrors = pageErrors;
console.log(JSON.stringify(report, null, 2));
await browser.close();
server.close();
if (fail.length) {
  console.error("GAMEPLAY-FIXES CHECKS FAILED:\n- " + fail.join("\n- "));
  process.exit(1);
}
console.log("gameplay fixes checks passed");
