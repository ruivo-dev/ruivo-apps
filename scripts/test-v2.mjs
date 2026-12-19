#!/usr/bin/env node
/**
 * scripts/test-v2.mjs — headless boot + playability gate for the open-world v2
 * vertical slice (LD-052) at apps/lumen-drift-v2/.
 *
 * Usage:
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/test-v2.mjs [repo] [--shots]
 *
 * Serves dist/, boots /lumen-drift-v2/, checks zero console errors, drives the
 * public debug hook (window.__lumenV2) through every view, asserts budget +
 * grounding invariants, exercises flight/thermals/ceiling + the explore2
 * discovery loop, and (with --shots) writes docs/art/openworld/v2slice-*.png.
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  console.error("playwright-core not found. Set NODE_PATH to a node_modules containing it.");
  process.exit(1);
}

const args = process.argv.slice(2);
let repoArg = ".";
let shots = false;
for (const a of args) {
  if (a === "--shots") shots = true;
  else repoArg = a;
}
const repo = path.resolve(repoArg);
const root = path.join(repo, "dist");
if (!fs.existsSync(path.join(root, "lumen-drift-v2", "index.html"))) {
  console.error(`No built v2 slice at ${root}/lumen-drift-v2 - run scripts/build.sh first.`);
  process.exit(1);
}

const mime = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
  ".json": "application/json",
};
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

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const home = process.env.HOME || os.homedir();
  const roots = [
    path.join(home, "Library", "Caches", "ms-playwright"),
    path.join(home, ".cache", "ms-playwright"),
  ];
  const found = [];
  function walk(dir, depth) {
    if (depth > 4) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p, depth + 1);
      else if (entry.name === "chrome-headless-shell" || entry.name === "chrome") found.push(p);
    }
  }
  for (const r of roots) walk(r, 0);
  found.sort().reverse();
  return found.find((p) => p.includes("headless")) || found[0];
}
const executablePath = findChrome();
if (!executablePath) {
  console.error("No Chromium found. Set CHROME_PATH to a chrome-headless-shell binary.");
  server.close();
  process.exit(1);
}
const browser = await chromium.launch({
  executablePath,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
});

const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url() + " " + (r.failure()?.errorText || "")));

await page.goto(`http://127.0.0.1:${port}/lumen-drift-v2/?fresh=1&quality=mid`, { waitUntil: "load" });
await page.waitForFunction(() => window.__lumenV2 && window.__lumenV2.ready === true, null, { timeout: 240000 });

const shotDir = path.join(repo, "docs", "art", "openworld");
if (shots) fs.mkdirSync(shotDir, { recursive: true });

// Freeze the live loop; drive views deterministically through the debug hook.
await page.evaluate(() => { window.__lumenV2.setPaused(true); });
const summary = { views: {}, checks: {} };

const views = ["valley", "hamlet", "shrine", "skyhouse", "mooring", "summit", "thermal"];
for (const v of views) {
  const data = await page.evaluate((view) => {
    const dbg = window.__lumenV2;
    dbg.setView(view);
    dbg.settle();
    dbg.setPaused(true);
    dbg.renderOnce();
    return dbg.getStats();
  }, v);
  summary.views[v] = data;
  assert.ok(data.tiles > 0, `${v}: terrain tiles streamed (${data.tiles})`);
  assert.equal(data.queued, 0, `${v}: stream queue settled`);
  assert.ok(data.calls > 0 && data.calls <= 70, `${v}: draw calls within slice budget <=70 (${data.calls})`);
  assert.ok(data.triangles > 1000 && data.triangles <= 250000, `${v}: triangles within design budget <=250k (${data.triangles})`);
  assert.ok(data.flora.totalInstances >= 1200 || v === "summit", `${v}: flora instances (${data.flora.totalInstances})`);
  assert.equal(data.flora.libraryAssets, 3, "three CC0 library assets loaded");
  assert.ok(data.wonder && data.wonder.birds > 0, `${v}: living-world birds present`);
  assert.equal(data.wonder.weather, "clear", `${v}: weather starts clear`);
  if (shots) {
    await page.screenshot({ timeout: 180000, path: path.join(shotDir, `v2slice-${v}.png`) });
  }
}

// Invariants from the design/build contract.
// Living world (wonder.js): storm brings rain + wind, night brings stars +
// fireflies, and neither pushes the slice over its draw-call budget.
const storm = await page.evaluate(() => {
  const dbg = window.__lumenV2;
  dbg.setView("summit");
  dbg.settle();
  dbg.setDayPhase(0.2);
  dbg.setWeather("storm");
  dbg.setPaused(true);
  dbg.renderOnce();
  return dbg.getStats();
});
assert.equal(storm.wonder.weather, "storm", "storm pinned");
assert.ok(storm.wonder.rainDrops > 0, `storm rain visible (${storm.wonder.rainDrops})`);
assert.ok(storm.wonder.wind > 0.5, `storm wind (${storm.wonder.wind})`);
assert.ok(storm.calls <= 70, `storm draw calls within budget (${storm.calls})`);
const night = await page.evaluate(() => {
  const dbg = window.__lumenV2;
  dbg.setWeather("clear");
  dbg.setDayPhase(0.72);
  dbg.setView("hamlet");
  dbg.settle();
  dbg.setPaused(true);
  dbg.renderOnce();
  return dbg.getStats();
});
assert.equal(night.wonder.day, 0, "midnight is night");
assert.ok(night.wonder.stars > 0.3, `stars fade in at night (${night.wonder.stars})`);
assert.ok(night.wonder.fireflies > 0, `fireflies at night (${night.wonder.fireflies})`);
assert.ok(night.calls <= 70, `night draw calls within budget (${night.calls})`);
await page.evaluate(() => { window.__lumenV2.setDayPhase(0.22); });
summary.wonder = { storm: storm.wonder, night: night.wonder };

const base = summary.views.valley;
assert.equal(base.ceiling, 280, "flight ceiling 280u");
assert.equal(base.structures.hamletPlots, 6, "hamlet has 6 grammar-placed houses");
assert.equal(base.structures.pathPoints >= 10, true, "hamlet street points present");
assert.ok(base.flora.rings.near.total + base.flora.rings.mid.total + base.flora.rings.far.total >= 1200, "flora LOD rings populated");
assert.ok(base.flora.rings.near.meshes + base.flora.rings.mid.meshes <= 14, `flora draw calls within LD-047 budget (${base.flora.rings.near.meshes + base.flora.rings.mid.meshes})`);

// LD-053: independent grounding audit over terrain2 + pad-blend clearance.
const groundAudit = base.flora.grounding;
assert.ok(groundAudit && groundAudit.checked >= 1200, `flora grounding audit checked ${groundAudit && groundAudit.checked} instances`);
assert.ok(groundAudit.maxFloat <= 0.05, `no floating flora props (max float ${groundAudit.maxFloat}u)`);
assert.ok(groundAudit.maxEmbedBeyondSink <= 0.05, `no buried flora props beyond sink (max ${groundAudit.maxEmbedBeyondSink}u)`);
summary.grounding = groundAudit;
const padAudit = await page.evaluate(() => {
  const dbg = window.__lumenV2;
  const inst = dbg.flora.instances();
  const ox = dbg.floraOrigin.x, oz = dbg.floraOrigin.z;
  let insidePadBlend = 0, minPadGap = Infinity, padMismatch = 0, maxPadMismatch = 0, rawDiff = 0;
  for (const it of inst) {
    const wx = it.x + ox, wz = it.z + oz;
    const fr = it.footRadius;
    for (const p of dbg.padPlots) {
      // Footprint must clear the pad's 2.2u blend ring entirely.
      const gap = Math.hypot(wx - p.x, wz - p.z) - fr - (p.padRadius + 2.2);
      if (gap < minPadGap) minPadGap = gap;
      if (gap < 0) insidePadBlend++;
    }
    const raw = dbg.terrain.heightAt(wx, wz);
    const diff = Math.abs(raw - it.terrainY);
    if (diff > 1e-6) { padMismatch++; if (diff > maxPadMismatch) maxPadMismatch = diff; }
    rawDiff += Math.abs(raw - it.minGround);
  }
  return { instances: inst.length, insidePadBlend, minPadGap, padMismatch, maxPadMismatch };
});
assert.equal(padAudit.insidePadBlend, 0, `flora footprints clear every pad blend ring (min gap ${padAudit.minPadGap.toFixed(2)}u)`);
assert.equal(padAudit.padMismatch, 0, `flora terrainY matches raw terrain2 heightAt (mismatches ${padAudit.padMismatch}, max ${padAudit.maxPadMismatch})`);
summary.padAudit = padAudit;

// Structures grounded on the pads: sky-house hovers above the mooring spire.
await page.evaluate(() => {
  const dbg = window.__lumenV2;
  const m = dbg.targets.mooring, s = dbg.targets.skyHouse;
  window.__groundAudit = {
    moorPad: m.y, skyY: s.y,
    houseAbovePad: s.y - m.y,
    // Shrine and hamlet pads must match the blended terrain at their centres.
    shrinePad: dbg.targets.shrine.y,
    hamletPad: dbg.targets.hamlet.y,
  };
});
const audit = await page.evaluate(() => window.__groundAudit);
assert.ok(audit.houseAbovePad >= 50 && audit.houseAbovePad <= 56, `flying house altitude above pad ~52u (${audit.houseAbovePad.toFixed(1)})`);

// Flight: thermals lift, ceiling holds.
await page.evaluate(() => {
  const dbg = window.__lumenV2;
  const th = dbg.terrain.thermals[1] || dbg.terrain.thermals[0];
  dbg.teleport(th.x, th.baseY + 24, th.z, 0, 0);
  dbg.setPaused(false);
});
const lifted = await page.evaluate(async () => {
  const dbg = window.__lumenV2;
  const th = dbg.terrain.thermals[1] || dbg.terrain.thermals[0];
  dbg.setPaused(true);
  const y0 = dbg.getStats().pos.y;
  dbg.step(0.05, 60);
  return { lift: dbg.getStats().lift, y0, y1: dbg.getStats().pos.y };
});
assert.ok(lifted.lift > 2, `thermal lift felt (${lifted.lift.toFixed(1)} u/s^2)`);
assert.ok(lifted.y1 > lifted.y0, `thermal carried the ship upward (${lifted.y0.toFixed(1)} -> ${lifted.y1.toFixed(1)})`);
const ceiling = await page.evaluate(() => {
  const dbg = window.__lumenV2;
  dbg.teleport(0, 276, -44, 0, 0.3);
  dbg.step(0.05, 40);
  return dbg.getStats().ceiling;
});
assert.equal(ceiling, 280, "ceiling clamp holds");

// Explore loop: free flight discovers atlas entries; first-discovery goal resolves.
// (The shrine view above already flew to the Lantern Shrine, so the still-hidden
// Sky-Harbour Dock is the fresh discovery here.)
const exploreResult = await page.evaluate(() => {
  const dbg = window.__lumenV2;
  dbg.setPaused(true);
  const before = dbg.getStats().explore;
  const s = dbg.targets.skyHouse;
  dbg.teleport(s.x + 2, s.y, s.z + 2);
  dbg.renderOnce();
  const after = dbg.getStats();
  return {
    before, after,
    dock: dbg.explore.entry("sky-harbour-dock"),
    shrineEntry: dbg.explore.entry("shrine-valley"),
    entries: dbg.atlasEntries().length,
  };
});
assert.ok(exploreResult.entries >= 20, `atlas populated (${exploreResult.entries} entries)`);
assert.equal(exploreResult.shrineEntry.discovered, true, "Lantern Shrine discovered on approach");
assert.equal(exploreResult.dock.discovered, true, "Sky-Harbour Dock discovered at altitude");
assert.equal(exploreResult.after.firstDiscovery, true, "first-discovery goal resolved");
assert.ok(exploreResult.after.explore.completion.found > exploreResult.before.completion.found, "completion grew");

// Atlas overlay screenshot + minimap non-blank check.
const mapPixels = await page.evaluate(() => {
  const c = document.getElementById("minimap");
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let nonZero = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) nonZero++;
  return nonZero;
});
assert.ok(mapPixels > 5000, `2D atlas minimap painted (${mapPixels} pixels)`);
await page.evaluate(() => {
  window.__lumenV2.setView("valley"); window.__lumenV2.settle(); window.__lumenV2.renderOnce();
  window.__lumenV2.toggleAtlas(true);
});
if (shots) await page.screenshot({ timeout: 180000, path: path.join(shotDir, "v2slice-atlas.png") });
const atlasRows = await page.locator("#atlasList .atlasRow").count();
assert.ok(atlasRows >= 20, `atlas overlay lists entries (${atlasRows})`);
await page.evaluate(() => { window.__lumenV2.toggleAtlas(false); });

// Mobile 390x844 measurement (viewport only; raster is software in headless).
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
const mobileErrors = [];
mobile.on("pageerror", (e) => mobileErrors.push("pageerror: " + e.message));
mobile.on("console", (m) => { if (m.type() === "error") mobileErrors.push("console: " + m.text()); });
await mobile.goto(`http://127.0.0.1:${port}/lumen-drift-v2/?fresh=1&quality=mid`, { waitUntil: "load" });
await mobile.waitForFunction(() => window.__lumenV2 && window.__lumenV2.ready === true, null, { timeout: 240000 });
const mobileStats = await mobile.evaluate(() => {
  const dbg = window.__lumenV2;
  dbg.setPaused(true);
  const out = {};
  for (const v of ["valley", "hamlet", "skyhouse"]) {
    dbg.setView(v); dbg.settle(); dbg.renderOnce();
    const s = dbg.getStats();
    out[v] = { calls: s.calls, triangles: s.triangles, tiles: s.tiles, flora: s.flora.totalInstances };
  }
  return out;
});
if (shots) await mobile.screenshot({ timeout: 180000, path: path.join(shotDir, "v2slice-mobile-valley.png") });
errors.push(...mobileErrors);

summary.mobile = mobileStats;
summary.errors = errors;
summary.lifted = lifted;
summary.explore = { found: exploreResult.after.explore.completion.found, total: exploreResult.after.explore.completion.total, atlasRows, mapPixels };
console.log(JSON.stringify(summary, null, 2));

assert.equal(errors.length, 0, "zero console/page/request errors: " + errors.join(" | "));

await browser.close();
server.close();
console.log(`test-v2.mjs passed (views ${views.length}, atlas ${exploreResult.entries} entries, zero errors)`);
