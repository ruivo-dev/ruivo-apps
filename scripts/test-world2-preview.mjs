#!/usr/bin/env node
/**
 * scripts/test-world2-preview.mjs - headless checks for experiments/world2/
 * (LD-046 terrain v2 / LD-051 flight & camera v2 prototype).
 *
 *   NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules \
 *     node scripts/test-world2-preview.mjs [--quality high|mid|low] [--shots docs/art/openworld]
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
let quality = "mid";
let shotsDir = path.join("docs", "art", "openworld");
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--quality") quality = args[++i];
  else if (args[i] === "--shots") shotsDir = args[++i];
}
const repo = path.resolve(".");
shotsDir = path.resolve(repo, shotsDir);
fs.mkdirSync(shotsDir, { recursive: true });

const mime = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json",
};
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let file = path.resolve(repo, "." + urlPath);
  if (urlPath.endsWith("/")) file = path.join(file, "index.html");
  if ((file !== repo && !file.startsWith(repo + path.sep)) || !fs.existsSync(file)) {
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
  const roots = [path.join(home, ".cache", "ms-playwright"), path.join(home, "Library", "Caches", "ms-playwright")];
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
  console.error("No Chromium found. Set CHROME_PATH.");
  server.close();
  process.exit(1);
}

const browser = await chromium.launch({
  executablePath,
  timeout: 300000,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(300000);
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url() + " " + (r.failure()?.errorText || "")));

const report = { quality, shots: {}, views: {}, thermals: [], climb: {}, controls: {}, regions: {} };
const assert = (cond, msg) => { if (!cond) throw new Error("FAIL: " + msg); };

try {
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/experiments/world2/?quality=${quality}&paused=1`, { waitUntil: "domcontentloaded", timeout: 300000 });
  await page.waitForFunction(() => window.__world2 && window.__world2.getStats().settled, null, { timeout: 300000 });
  report.bootMs = Date.now() - t0;
  await page.evaluate(() => window.__world2.setPaused(true));

  async function captureView(name) {
    const stats = await page.evaluate((v) => {
      const w = window.__world2;
      w.setPaused(true);
      w.setView(v);
      w.renderOnce();
      return w.getStats();
    }, name);
    report.views[name] = stats;
    const file = path.join(shotsDir, `world-${name}.png`);
    await page.screenshot({ path: file, timeout: 300000 });
    report.shots[name] = file;
    return stats;
  }

  const valley = await captureView("valley");
  const summit = await captureView("summit");
  const thermalView = await captureView("thermal");

  for (const [label, st] of Object.entries({ valley, summit, thermal: thermalView })) {
    assert(st.settled, `${label} tiles settled`);
    assert(st.altitude <= st.ceiling + 0.01, `${label} altitude within ceiling`);
    assert(Number.isFinite(st.calls) && Number.isFinite(st.triangles), `${label} render stats finite`);
    assert(st.calls > 0 && st.triangles > 0, `${label} drew geometry`);
  }
  assert(summit.altitude > 150, `summit view altitude ${summit.altitude.toFixed(1)} > 150`);
  assert(summit.band === "summit" || summit.band === "sky", `summit view band ${summit.band}`);
  assert(summit.fogFar > valley.fogFar, "fog far scales with altitude");
  assert(summit.fogNear > valley.fogNear, "fog near scales with altitude");
  assert(summit.cameraFar > valley.cameraFar, "camera far plane scales with altitude");
  assert(summit.chaseDist > valley.chaseDist, "chase distance scales with altitude");

  // Thermal lift: both columns lift the ship with no input.
  const thermalMeta = await page.evaluate(() => window.__world2.terrain.thermals.map((t) => ({
    id: t.id, name: t.name, x: t.x, z: t.z, baseY: t.baseY, topY: t.topY, radius: t.radius, strength: t.strength,
  })));
  for (let i = 0; i < thermalMeta.length; i++) {
    const res = await page.evaluate((idx) => {
      const w = window.__world2;
      w.setPaused(true);
      const th = w.terrain.thermals[idx];
      const y0 = th.baseY + 20;
      w.teleport(th.x, y0, th.z);
      w.step(0.05, 40);
      const st = w.getStats();
      return { y0, y1: st.pos.y, rise: st.pos.y - y0, lift: st.lift, stats: st };
    }, i);
    report.thermals.push({ ...thermalMeta[i], ...res });
    assert(res.lift > 5, `${thermalMeta[i].id} lift ${res.lift.toFixed(1)} > 5`);
    assert(res.rise > 5, `${thermalMeta[i].id} visibly raised ship ${res.rise.toFixed(1)}u in 2s`);
  }

  // Climb from the valley past today's ceiling up to the v2 ceiling.
  await page.evaluate(() => {
    const w = window.__world2;
    const z = -140, x = w.terrain.riverCenterX(z) + 58;
    w.teleport(x, w.terrain.heightAt(x, z) + 5, z);
    w.setPaused(true);
  });
  await page.keyboard.down(" ");
  const valleyClimb = await page.evaluate(() => {
    const w = window.__world2;
    w.step(0.05, 300);
    return w.getStats();
  });
  await page.keyboard.up(" ");
  report.climb.valley = valleyClimb;
  const summitData = await page.evaluate(() => {
    const w = window.__world2;
    const s = w.terrain.summit;
    return { x: s.x, z: s.z, height: w.terrain.heightAt(s.x, s.z) };
  });
  report.climb.summitHeight = summitData.height;
  assert(valleyClimb.altitude > 4 * 22.5, `climbed past 4x old ceiling (${valleyClimb.altitude.toFixed(1)}u)`);
  assert(valleyClimb.altitude >= valleyClimb.ceiling - 1, `reached v2 ceiling ${valleyClimb.ceiling}u`);
  assert(valleyClimb.altitude > summitData.height, "ceiling above summit");

  // Climb directly off the hero summit.
  await page.evaluate(() => {
    const w = window.__world2;
    const s = w.terrain.summit;
    w.teleport(s.x, w.terrain.heightAt(s.x, s.z) + 3, s.z);
    w.setPaused(true);
  });
  await page.keyboard.down(" ");
  const summitClimb = await page.evaluate(() => {
    const w = window.__world2;
    w.step(0.05, 160);
    return w.getStats();
  });
  await page.keyboard.up(" ");
  report.climb.summit = summitClimb;
  assert(summitClimb.altitude > summitData.height + 20, "climbed off the summit");
  assert(summitClimb.altitude >= summitClimb.ceiling - 1, "summit climb reaches ceiling");

  // Keyboard flight + look still work (controls.js desktop path).
  const kbMove = await page.evaluate(() => {
    const w = window.__world2;
    const z = -140, x = w.terrain.riverCenterX(z) + 58;
    w.teleport(x, w.terrain.heightAt(x, z) + 15, z);
    w.setPaused(true);
    return w.getStats();
  });
  await page.keyboard.down("w");
  await page.keyboard.down("ArrowLeft");
  const kbAfter = await page.evaluate(() => {
    const w = window.__world2;
    w.step(0.05, 40);
    return w.getStats();
  });
  await page.keyboard.up("w");
  await page.keyboard.up("ArrowLeft");
  const kbDist = Math.hypot(kbAfter.pos.x - kbMove.pos.x, kbAfter.pos.z - kbMove.pos.z);
  report.controls.keyboard = { dist: kbDist, yawDelta: kbAfter.yaw - kbMove.yaw, source: kbAfter.controlSource };
  assert(kbDist > 20, `keyboard W moved ship ${kbDist.toFixed(1)}u`);
  assert(Math.abs(kbAfter.yaw - kbMove.yaw) > 0.5, "arrow look turned ship");
  assert(kbAfter.controlSource === "keyboard", "keyboard source reported");

  // Touch UI exists and pointer buttons feed controls (touch path).
  const touch = await page.evaluate(() => {
    const w = window.__world2;
    const present = !!document.querySelector("#touch-controls");
    const buttons = document.querySelectorAll(".touch-btn").length;
    const stick = !!document.querySelector("#touch-stick");
    const boostBtn = document.querySelector('.touch-btn[data-action="boost"]');
    let boosted = false, source = null;
    if (boostBtn) {
      boostBtn.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 7, pointerType: "touch", bubbles: true, cancelable: true }));
      const s = w.controls.sample(0.016);
      boosted = s.boost;
      source = s.source;
      boostBtn.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, pointerType: "touch", bubbles: true, cancelable: true }));
    }
    return { present, buttons, stick, boosted, source };
  });
  report.controls.touch = touch;
  assert(touch.present && touch.stick && touch.buttons === 3, "touch UI built");
  assert(touch.boosted && touch.source === "touch", "touch boost button feeds controls");

  // Gamepad path via injected getGamepads stub (same mapping as shipping game).
  const gamepad = await page.evaluate(() => {
    const w = window.__world2;
    const fake = {
      connected: true, id: "stub-pad", index: 0, mapping: "standard",
      axes: [0, -1, 0.5, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    fake.buttons[7] = { pressed: true, value: 1 };
    fake.buttons[5] = { pressed: true, value: 1 };
    const orig = navigator.getGamepads;
    Object.defineProperty(navigator, "getGamepads", { value: () => [fake], configurable: true });
    const s = w.controls.sample(0.05);
    const out = {
      connected: s.gamepadConnected, moveY: s.move.y, strafe: s.move.x,
      lookX: s.look.x, vertical: s.vertical, boost: s.boost, source: s.source,
    };
    Object.defineProperty(navigator, "getGamepads", { value: orig, configurable: true });
    return out;
  });
  report.controls.gamepad = gamepad;
  assert(gamepad.connected && gamepad.moveY > 0.5, "gamepad left stick forward");
  assert(gamepad.boost && gamepad.vertical >= 1, "gamepad RT boost + RB climb");
  assert(gamepad.source === "gamepad", "gamepad source reported");

  // Regions: 4 named 2D regions with distinct transitions along a diagonal band.
  const regions = await page.evaluate(() => {
    const t = window.__world2.terrain;
    const ids = new Set(); const names = new Map(); let changes = 0, prev = null;
    const samples = [];
    for (let x = -1100; x <= 1100; x += 10) {
      const r = t.regionAt(x, 0);
      ids.add(r.id); names.set(r.id, r.name);
      if (prev && r.id !== prev) changes++;
      prev = r.id;
      if (samples.length < 5 && x % 400 === 0) samples.push({ x, id: r.id, name: r.name });
    }
    const sameZ = [t.regionAt(-700, 0).id, t.regionAt(700, 0).id];
    return { ids: [...ids], names: Object.fromEntries(names), changes, sameZ, samples };
  });
  report.regions = regions;
  assert(regions.ids.length === 4, `all 4 regions visited (${regions.ids.join(",")})`);
  assert(regions.changes >= 3, `region transitions ${regions.changes}`);
  assert(new Set(regions.sameZ).size >= 2, "regions vary across x at fixed z (2D, not corridor)");

  // Record thermal HUD / camera before-after numbers.
  report.beforeAfter = {
    ceilingToday: 22.5,
    ceilingV2: valleyClimb.ceiling,
    fogNearToday: 58,
    fogFarToday: 205,
    cameraFarToday: 820,
    chaseToday: 9.6,
    valley: { fogNear: valley.fogNear, fogFar: valley.fogFar, cameraFar: valley.cameraFar, chase: valley.chaseDist },
    summit: { fogNear: summit.fogNear, fogFar: summit.fogFar, cameraFar: summit.cameraFar, chase: summit.chaseDist },
  };

  assert(errors.length === 0, "zero console/page errors: " + errors.join(" | "));
  console.log("world2 preview checks passed");
  console.log(JSON.stringify(report, null, 2));
} catch (err) {
  console.error(err.message || err);
  console.error("errors:", errors);
  try { console.log(JSON.stringify(report, null, 2)); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  const closed = await Promise.race([
    browser.close().then(() => true).catch(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), 4000)),
  ]);
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
  if (!closed) {
    await new Promise((resolve) => process.stdout.write("", resolve));
    process.exit(process.exitCode || 0);
  }
}
