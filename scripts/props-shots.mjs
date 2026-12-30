#!/usr/bin/env node
/**
 * scripts/props-shots.mjs — close-up screenshot sweep for the v0.42.0 props
 * workstream (ship, beacon beam, structures, landmark crags).
 *
 * Usage:
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/props-shots.mjs [outDir]
 * Default outDir: docs/judging/lumen-drift/models/after-props
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const repo = path.resolve(".");
const outDir = path.resolve(process.argv[2] || "docs/judging/lumen-drift/models/after-props");
const root = path.join(repo, "dist");
if (!fs.existsSync(path.join(root, "lumen-drift", "index.html"))) {
  console.error("No built app at dist/lumen-drift - run bash scripts/build.sh first.");
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json" };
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

const ONLY = process.argv.find((a) => a.startsWith("--only="));
const only = ONLY ? ONLY.slice(7).split(",") : null;
const want = (name) => !only || only.some((k) => name.includes(k));

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
await page.goto(`http://127.0.0.1:${port}/lumen-drift/?debug=1&api=off&cycle=off&weather=clear`, { waitUntil: "networkidle" });
await page.waitForFunction(() => !!window.__lumenDebug?.ecosystem, null, { timeout: 180000 });
await page.evaluate(() => localStorage.removeItem("lumen-drift:onboarding:v1"));
await page.waitForFunction(() => !document.documentElement.classList.contains("is-loading"), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(500);

const hideCss = `body > *:not(#scene):not(script):not(style):not(#loading-veil) { visibility: hidden !important; }`;
let hudHidden = false;

async function shot(name) {
  const file = path.join(outDir, name + ".png");
  await page.screenshot({ path: file });
  console.log("shot", path.relative(repo, file));
}

await page.click("#start-btn").catch(() => {});
await page.waitForTimeout(1200);
await page.evaluate(() => { const d = window.__lumenDebug; d.paused = true; d.advance(1.2, 0.05); d.render(); });

// ---------- 1. Flight view (HUD visible) ----------
if (want("flight")) {
  await page.evaluate(() => {
    const d = window.__lumenDebug;
    const z = -128; const x = d.world.canyonCenter(z) + 2.0;
    d.teleport(x, z, 0, 9.2);
    d.paused = true; d.advance(2.0, 0.05); d.render();
  });
  await page.waitForTimeout(300);
  await shot("01-flight-view");
}

// ---------- 2. Photo-mode ship close-ups (min zoom 4.5) ----------
if (want("ship")) {
  await page.evaluate(() => {
    const d = window.__lumenDebug;
    const z = -80; const x = d.world.canyonCenter(z) + 1.0;
    d.teleport(x, z, 0, 11.5);
    d.paused = false;
    d.advance(0.2, 0.05);
  });
  await page.waitForTimeout(600);
  await page.keyboard.press("KeyP");
  await page.waitForTimeout(700);
  // tighter FOV for close-up inspection + zoom to minimum distance
  await page.evaluate(() => {
    const el = document.getElementById("photo-fov");
    if (el) { el.value = "40"; el.dispatchEvent(new Event("input", { bubbles: true })); }
  });
  await page.mouse.move(720, 450);
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, -700);
    await page.waitForTimeout(450);
  }
  await page.waitForTimeout(500);
  await shot("02-ship-rear-photo");
  const drag = async (dx, dy) => {
    await page.mouse.move(720, 450);
    await page.mouse.down();
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      await page.mouse.move(720 + (dx * (i + 1)) / steps, 450 + (dy * (i + 1)) / steps);
      await page.waitForTimeout(30);
    }
    await page.mouse.up();
    await page.waitForTimeout(500);
  };
  // quarter orbit → side view
  await drag(250, -10);
  await shot("03-ship-side-photo");
  // further orbit → 3/4 front
  await drag(190, -20);
  await shot("04-ship-front-quarter-photo");
  // orbit to other side + slight top-down
  await drag(250, 40);
  await shot("05-ship-side-b-photo");
  const info = await page.evaluate(() => {
    const d = window.__lumenDebug;
    d.renderer.info.autoReset = false;
    d.renderer.info.reset();
    d.render();
    const r = d.renderer.info.render;
    d.renderer.info.autoReset = true;
    return { calls: r.calls, triangles: r.triangles, orbit: d.photo.getOrbit() };
  });
  console.log("ship photo render info", JSON.stringify(info));
  await page.keyboard.press("KeyP");
  await page.waitForTimeout(300);
  await page.evaluate(() => { const d = window.__lumenDebug; d.paused = true; });
}

// ---------- 3. Structures close approachs (HUD hidden) ----------
if (!hudHidden) {
  await page.addStyleTag({ content: hideCss });
  hudHidden = true;
}
async function frameTarget(tx, ty, tz, dist, alt, side, name, waitSim, aimOff) {
  // Place the ship `dist` units from the target toward the river centre and
  // face the target so the chase camera frames it.
  const res = await page.evaluate(({ tx, ty, tz, dist, alt, side, aimOff, waitSim }) => {
    const d = window.__lumenDebug;
    const cx = d.world.canyonCenter(tz);
    const dir = Math.sign(cx - tx) || 1;
    let sx = tx + dir * dist * 0.82;
    let sz = tz + (side || 0) * dist;
    const cz = d.world.canyonCenter(sz);
    // keep inside the corridor lane
    const half = d.world.corridorHalf(sz) - 2.5;
    sx = Math.max(cz - half, Math.min(cz + half, sx));
    const yaw = Math.atan2(-(tx - sx), -(tz - sz)) + (aimOff || 0) * 0.22;
    const altitude = Math.max(d.world.terrainHeight(sx, sz) + 3.2, alt === undefined ? ty + 6.5 : alt);
    d.teleport(sx, sz, yaw, altitude);
    d.paused = true;
    d.advance(waitSim || 1.4, 0.05);
    d.render();
    return { sx, sz, altitude, yaw, dist: Math.hypot(tx - sx, tz - sz) };
  }, { tx, ty, tz, dist, alt, side: side || 0, aimOff, waitSim: waitSim || 1.4 });
  await page.waitForTimeout(350);
  await shot(name);
  return res;
}

if (want("struct")) {
  const list = await page.evaluate(() => {
    const d = window.__lumenDebug;
    d.teleport(d.world.canyonCenter(-180), -180, 0, 9);
    d.advance(0.5, 0.05);
    return d.structures.structures.map((s) => ({ type: s.type, x: s.x, y: s.y, z: s.z, rotY: s.rotY, name: s.name }));
  });
  const pick = (type, nearZ) => {
    const items = list.filter((s) => s.type === type);
    if (!items.length) return null;
    items.sort((a, b) => Math.abs(a.z - nearZ) - Math.abs(b.z - nearZ));
    return items[0];
  };
  const names = { beacon: ["06-beacon-close", "07-beacon-side"], pavilion: ["08-pavilion-close", "09-pavilion-side"], bridge: ["10-bridge-close", "11-bridge-side"], ruins: ["12-ruins-close", "13-ruins-side"] };
  for (const type of ["beacon", "pavilion", "bridge", "ruins"]) {
    const s = pick(type, -100);
    if (!s) { console.log("no active structure of type", type, list.map((x) => x.type)); continue; }
    const dist = type === "bridge" ? 27 : (type === "ruins" ? 22 : (type === "beacon" ? 19 : 18));
    const alt = type === "bridge" ? s.y + 6.5 : s.y + 2.0;
    const side = type === "ruins" ? 0.18 : -0.22;
    const r = await frameTarget(s.x, s.y, s.z, dist, alt, side, names[type][0], 1.6, 1.1);
    console.log(type, s.name, JSON.stringify(r));
    if (type === "beacon") {
      // beacon closer + straight on river side so the sky beam shows
      await frameTarget(s.x, s.y, s.z, 15, s.y + 2.5, -0.08, names[type][1], 1.2, 0.7);
    } else {
      await frameTarget(s.x, s.y, s.z, dist + 3, alt + 1.5, 0.22, names[type][1], 1.2, -1.0);
    }
  }
}

// ---------- 4. Landmark crags (near 30-70u + far) ----------
if (want("landmark")) {
  const lms = await page.evaluate(() => {
    const d = window.__lumenDebug;
    return d.landmarks.stats().landmarks;
  });
  console.log("active landmarks", JSON.stringify(lms.map((l) => ({ id: l.id, kind: l.kindName, z: l.z, region: l.region, tris: l.tris }))));
  const seen = new Set();
  let idx = 0;
  for (const l of lms) {
    if (seen.has(l.kind)) continue;
    seen.add(l.kind);
    idx++;
    // Stand in the corridor downstream of the peak and look up/left at it so
    // the whole crag sits above the ship in frame.
    const alt = Math.max(9, l.apexY - 8);
    const r = await frameTarget(l.x, l.apexY, l.z, 62, alt, 0.95, `14-landmark-${l.kindName}-near`, 1.6, 1.5);
    console.log("landmark near", l.kindName, l.id, "region", l.region, JSON.stringify(r));
    if (l.kind === 0) {
      await frameTarget(l.x, l.apexY, l.z, 150, alt + 6, 0.42, "15-landmark-spire-far", 1.2, 1.2);
    }
  }
}

// ---------- 5. Render budget snapshot ----------
const budget = await page.evaluate(() => {
  const d = window.__lumenDebug;
  const z = -128; const x = d.world.canyonCenter(z) + 2.0;
  d.teleport(x, z, 0, 9.2);
  d.paused = true; d.advance(2.0, 0.05); d.render();
  d.renderer.info.autoReset = false;
  d.renderer.info.reset();
  d.render();
  const info = d.renderer.info.render;
  d.renderer.info.autoReset = true;
  return {
    calls: info.calls, triangles: info.triangles,
    structures: d.structures.stats(), landmarks: d.landmarks.stats().tris,
  };
});
console.log("budget", JSON.stringify(budget));
console.log("errors", JSON.stringify(errors));
await browser.close();
server.close();
if (errors.length) process.exitCode = 1;
