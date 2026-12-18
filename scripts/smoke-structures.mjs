#!/usr/bin/env node
/**
 * scripts/smoke-structures.mjs — headless boot + screenshots for the LD-048
 * structures v2 prototype (experiments/structures/).
 *
 * Usage:
 *   NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules \
 *     node scripts/smoke-structures.mjs [--shots]
 *
 * Serves the repo root over a random localhost port, drives the standalone
 * prototype with Playwright, asserts placement / grounding / slow-motion /
 * collision / draw-call invariants and zero console errors, and with
 * `--shots` writes docs/art/openworld/structures-*.png.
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
const wantShots = args.includes("--shots");
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const shotDir = path.join(repo, "docs", "art", "openworld");

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let file = path.resolve(repo, "." + urlPath);
  if (urlPath.endsWith("/")) file = path.join(file, "index.html");
  if ((file !== repo && !file.startsWith(repo + path.sep)) || !fs.existsSync(file)) {
    res.writeHead(404);
    res.end("not found");
    return;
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
  console.error("No Chromium found. Set CHROME_PATH.");
  server.close();
  process.exit(1);
}

const errors = [];
let browser;
let exitCode = 0;
try {
  browser = await chromium.launch({
    executablePath,
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url() + " " + (r.failure()?.errorText || "")));

  await page.goto(`http://127.0.0.1:${port}/experiments/structures/?view=scale`, {
    waitUntil: "domcontentloaded", timeout: 300000,
  });
  await page.waitForFunction(() => window.__structures?.ready === true, null, { timeout: 400000 });

  // Boot invariants: placement, grounding, scale hierarchy, slow motion, collision.
  const boot = await page.evaluate(() => {
    const s = window.__structures;
    const t0 = s.setTime(0);
    const st0 = s.getState();
    const t3 = s.setTime(3.0);
    const st3 = s.getState();
    const probe = s.probeCollision();
    return { st0, st3, probe, calls0: t0.calls, calls3: t3.calls, tris3: t3.triangles };
  });

  const h = boot.st0.placement.hamlet;
  const m = boot.st0.placement.mooring;
  const sh = boot.st0.placement.shrine;
  const checks = [];
  const check = (cond, msg) => { checks.push({ ok: !!cond, msg }); if (!cond) console.error("FAIL:", msg); };

  check(h.count >= 4, `hamlet has >=4 houses (${h.count})`);
  check(h.pathLength >= 40, `hamlet path length >=40u (${h.pathLength.toFixed(1)})`);
  check(h.plots.every((p) => p.skirtDepth > 0 && p.padRadius > 0 && p.drop <= 3.2 + 1e-6),
    "every house plot has a pad + skirt and respects maxDrop");
  check(h.plots.every((p) => {
    const dx = p.doorTo.x - p.x, dz = p.doorTo.z - p.z;
    const dl = Math.hypot(dx, dz) || 1;
    return (Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz) / dl > 0.999;
  }), "every house door faces its path point");
  check(sh.vistaScore >= 0.62 && sh.skirtDepth > 0 && sh.padRadius > 0,
    `shrine is a vista plot with a grounded pad (vista ${sh.vistaScore})`);
  check(m.skirtDepth > 0 && m.altitudeAbovePad === 52 && m.vistaScore >= 0.60,
    "mooring is an elevated vista plot with pad/skirt and +52u sky altitude");
  check(boot.st0.flying.baseY === m.padHeight + 52, "flying house sits +52u above its mooring pad");
  check(boot.st3.flying.y - boot.st0.flying.y > 0.5 && boot.st3.flying.y - boot.st0.flying.y < 3,
    `slow vertical bob moves 0.5..3u in 3s (${(boot.st3.flying.y - boot.st0.flying.y).toFixed(2)}u)`);
  const drift = Math.hypot(boot.st3.flying.x - boot.st0.flying.x, boot.st3.flying.z - boot.st0.flying.z);
  check(drift > 0.05 && drift < 3, `slow horizontal drift in 3s (${drift.toFixed(2)}u)`);
  check(boot.st0.scale.flyingLength > boot.st0.scale.houseWidth * 5 &&
    boot.st0.scale.houseWidth > boot.st0.scale.shrineWidth &&
    boot.st0.scale.shrineWidth > boot.st0.scale.shipLength,
    "scale hierarchy: flying house >> house > shrine > ship");
  check(boot.probe.houseHit && boot.probe.houseMiss, "house collision bounds hit/miss");
  check(boot.probe.flyingHit && boot.probe.flyingMiss, "flying-house collision bounds hit/miss");
  check(boot.probe.spireHit && boot.probe.spireMiss, "mooring-spire collision bounds hit/miss");
  check(boot.probe.shipStartClear, "player ship starts clear of all collision bounds");
  check(boot.calls0 >= 5 && boot.calls0 < 60, `draw calls measured (${boot.calls0})`);

  // Ship movement is blocked by the nearest house (axis-slide collision works).
  const moveTest = await page.evaluate(() => {
    const s = window.__structures;
    const p = s.placement.hamlet.plots[0];
    const y = p.padHeight + 3;
    s.setShip(p.x + 12, y, p.z);
    const startClear = !s.collisionAt(p.x + 12, y, p.z, 1.2);
    for (let i = 0; i < 40; i++) s.moveShip(-0.5, 0, 0);
    const after = s.getState().ship;
    const inside = !!s.collisionAt(after.x, after.y, after.z, 1.2);
    const result = {
      startClear, inside, hit: after.hit,
      stopDx: after.x - p.x,
    };
    s.setShip(3.2, 8.0, 581);
    return result;
  });
  check(moveTest.startClear, "collision test start is clear");
  check(!moveTest.inside, "ship never ends inside a structure after move");
  check(moveTest.hit === "hamlet-house", `ship move blocked by hamlet-house (hit=${moveTest.hit})`);
  check(moveTest.stopDx > 2.5, `ship stopped outside the house OBB (dx=${moveTest.stopDx.toFixed(2)}u)`);

  // Render every view, measure draw calls, optionally screenshot.
  const shots = [
    ["scale", "structures-scale.png"],
    ["hamlet", "structures-hamlet.png"],
    ["grounding", "structures-grounding.png"],
    ["mooring", "structures-flying-house.png"],
    ["shrine", "structures-shrine.png"],
  ];
  if (wantShots) fs.mkdirSync(shotDir, { recursive: true });
  const viewStats = {};
  for (const [view, file] of shots) {
    const st = await page.evaluate((v) => {
      const s = window.__structures;
      s.setView(v);
      s.setTime(2.0);
      s.pause();
      return { state: s.getState(), stats: s.renderNow() };
    }, view);
    viewStats[view] = {
      calls: st.stats.calls,
      triangles: st.stats.triangles,
      view: st.state.view,
    };
    await page.waitForTimeout(180);
    if (wantShots) {
      await page.screenshot({ path: path.join(shotDir, file), timeout: 180000 });
    }
  }

  const summary = {
    checks: checks.length,
    failed: checks.filter((c) => !c.ok).length,
    boot: {
      hamletHouses: h.count,
      pathLength: +h.pathLength.toFixed(1),
      mooring: { x: m.x, z: m.z, padHeight: m.padHeight, vista: m.vistaScore },
      shrine: { x: sh.x, z: sh.z, padHeight: sh.padHeight, vista: sh.vistaScore },
      flyingBaseY: boot.st0.flying.baseY,
      bobDelta3s: +(boot.st3.flying.y - boot.st0.flying.y).toFixed(2),
      drift3s: +drift.toFixed(2),
      drawCalls: boot.calls0,
      triangles: boot.tris3,
    },
    moveTest,
    viewStats,
    screenshots: wantShots ? shots.map(([v, f]) => ({ view: v, file: path.join("docs/art/openworld", f) })) : [],
    errors,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (errors.length || checks.some((c) => !c.ok)) exitCode = 1;
} catch (err) {
  console.error(err);
  if (errors.length) console.error("collected page errors:", JSON.stringify(errors));
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
process.exit(exitCode);
