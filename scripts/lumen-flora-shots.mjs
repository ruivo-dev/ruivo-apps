#!/usr/bin/env node
/**
 * scripts/lumen-flora-shots.mjs — close-up + region verification shots for the
 * v0.42 flora/model workstream (parasol tree, riff fan front/side, fiddlehead,
 * groundcover/rocks, region looks).
 *
 * Usage:
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/lumen-flora-shots.mjs [outDir]
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const outDir = path.resolve(process.argv[2] || "docs/judging/lumen-drift/models/after-flora");
const root = path.join(process.cwd(), "dist");
if (!fs.existsSync(path.join(root, "lumen-drift", "index.html"))) {
  console.error("No built app at dist/lumen-drift - run bash scripts/build.sh first.");
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json" };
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
await page.click("#start-btn").catch(() => {});
await page.waitForTimeout(900);
await page.evaluate(() => {
  const d = window.__lumenDebug;
  d.paused = true;
  d.advance(1.0, 0.05);
  // Flora inspection shots: hide fauna/structures/ship layers so megafauna and
  // buildings never sit between the lens and the plant under inspection.
  for (const k of ["fauna", "structures", "gameplay", "wind", "ships"]) {
    const g = d[k] && d[k].group;
    if (g) g.visible = false;
  }
  d.render();
});

// Install helpers into the page: find instance world positions from matrices.
await page.evaluate(() => {
  const d = window.__lumenDebug;
  window.__shot = {
    cam(px, py, pz, lx, ly, lz, fov) {
      const c = d.camera;
      c.position.set(px, py, pz);
      c.lookAt(lx, ly, lz);
      if (fov) { c.fov = fov; c.updateProjectionMatrix(); }
      c.updateMatrixWorld(true);
      d.render();
    },
    findInstance(name, nearZ) {
      let mesh = null;
      d.ecosystem.group.traverse((o) => { if (o.isInstancedMesh && (o.name === name || o.name === "flora:" + name)) mesh = o; });
      if (!mesh || !mesh.count) return null;
      const m = mesh.instanceMatrix.array;
      let best = null, bestD = 1e9;
      for (let i = 0; i < mesh.count; i++) {
        const x = m[i * 16 + 12], y = m[i * 16 + 13], z = m[i * 16 + 14];
        const rotY = Math.atan2(m[i * 16 + 8], m[i * 16 + 10]);
        const sc = Math.hypot(m[i * 16], m[i * 16 + 1], m[i * 16 + 2]);
        const dist = Math.abs(z - nearZ) + Math.abs(x - d.world.canyonCenter(z)) * 0.25;
        if (dist < bestD) { bestD = dist; best = { x, y, z, rotY, sc, i }; }
      }
      return best;
    },
  };
});

const restoreProps = () => page.evaluate(() => {
  const saved = window.__savedMats || [];
  for (const s of saved) s.mesh.instanceMatrix.array.set(s.arr);
  window.__savedMats = [];
});

const shot = async (name) => {
  await page.waitForTimeout(180);
  const file = path.join(outDir, name + ".png");
  await page.screenshot({ path: file });
  console.log("shot", path.relative(process.cwd(), file));
};

// Ensure props exist around the current ship position, then place camera on a
// found instance with a local-space offset, clamped above the terrain.
async function frameInstance(species, nearZ, offsetFn, lookHeight, fov) {
  await restoreProps();
  const info = await page.evaluate(({ species, nearZ }) => {
    const d = window.__lumenDebug;
    // Stream the cells around the requested z by moving the sim ship there.
    d.teleport(d.world.canyonCenter(nearZ), nearZ, 0, 14);
    d.advance(1.8, 0.05);
    return window.__shot.findInstance(species, nearZ);
  }, { species, nearZ });
  if (!info) { console.log("MISSING instance for", species, "at", nearZ); return false; }
  const off = offsetFn(info);
  const ok = await page.evaluate(({ info, off, lookHeight, fov, species }) => {
    const d = window.__lumenDebug;
    const cy = Math.cos(info.rotY), sy = Math.sin(info.rotY);
    // local +Z axis in world = (sin, 0, cos); local +X = (cos, 0, -sin)
    const wx = info.x + off.x * cy + off.z * sy;
    const wz = info.z - off.x * sy + off.z * cy;
    // Temporarily sink any nearby instances (except the target) so a
    // neighbouring tree/rock cannot block the inspection shot.
    const saved = [];
    d.ecosystem.group.traverse((o) => {
      if (!o.isInstancedMesh || !o.count) return;
      const isTarget = o.name === species || o.name === "flora:" + species;
      const arr = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) {
        const x = arr[i * 16 + 12], y = arr[i * 16 + 13], z = arr[i * 16 + 14];
        const dx = x - info.x, dz = z - info.z;
        const near = dx * dx + dz * dz < 20 * 20;
        const self = isTarget && i === info.i;
        if (self) continue;
        // Hide other props close to the target (or the camera) except the
        // subject mesh itself when the subject is small ground cover.
        const small = species === "flora:groundCover" || species === "eco:rocks" || species === "eco:tufts" || species === "flora:fiddleFerns";
        if (near && !(isTarget && small && Math.hypot(dx, dz) < 6)) {
          if (!saved.length || saved[saved.length - 1].mesh !== o) saved.push({ mesh: o, arr: arr.slice() });
          arr[i * 16 + 13] = y - 400;
        }
      }
      if (o.instanceMatrix) o.instanceMatrix.needsUpdate = true;
    });
    window.__savedMats = saved;
    const ground = d.world.terrainHeight(wx, wz);
    const wy = Math.max(info.y + off.y, ground + 1.1);
    const ly = Math.max(info.y + lookHeight, ground + 0.5);
    window.__shot.cam(wx, wy, wz, info.x, ly, info.z, fov || 42);
    window.__lastProp = info;
  }, { info, off, lookHeight, fov, species });
  return true;
}

const propInfo = async () => page.evaluate(() => window.__lastProp);

// ---------------- Hero flora close-ups near spawn (crystal / moss edge) ----------------
// Parasol tree: side, underside, chase-ish
// Pick a z where a parasolTree exists: scan a few z values.
async function findAndFrame(species, zs, offsetFn, lookHeight, fov) {
  for (const z of zs) {
    if (await frameInstance(species, z, offsetFn, lookHeight, fov)) return true;
  }
  console.log("no instance found for", species, "in z range", zs.join(","));
  return false;
}

const Z_SCAN = [70, 100, 130, 160, 190, 220, 250, 280, 40, -10, -40, -90, -140, -190, -240, -300, -360, -420, -500, -620, -700];
await findAndFrame("flora:parasolTree", Z_SCAN, () => ({ x: 7.5, y: 3.6, z: 8.5 }), 5.0, 46);
await shot("01-parasol-tree-side");
await findAndFrame("flora:parasolTree", Z_SCAN, () => ({ x: 3.4, y: 1.5, z: 4.6 }), 5.4, 58);
await shot("02-parasol-tree-underside");
await findAndFrame("flora:parasolTree", Z_SCAN, () => ({ x: 8.0, y: 7.4, z: 13.5 }), 4.6, 46);
await shot("03-parasol-tree-chase");

// Riff fan: front 3/4, front, side, chase
await findAndFrame("flora:riffFans", Z_SCAN, () => ({ x: 3.5, y: 4.2, z: 11.0 }), 4.1, 46);
await shot("04-riff-fan-front");
await findAndFrame("flora:riffFans", Z_SCAN, () => ({ x: 0.0, y: 4.2, z: 12.0 }), 4.2, 46);
await shot("05-riff-fan-front-ortho");
await findAndFrame("flora:riffFans", Z_SCAN, () => ({ x: 11.5, y: 4.2, z: 1.0 }), 4.2, 46);
await shot("06-riff-fan-side");
await findAndFrame("flora:riffFans", Z_SCAN, () => ({ x: 6.5, y: 5.6, z: 15.5 }), 4.0, 46);
await shot("07-riff-fan-chase");

// Fiddlehead fern close-up
await findAndFrame("flora:fiddleFerns", Z_SCAN, () => ({ x: 2.2, y: 1.3, z: 3.0 }), 0.95, 46);
await shot("08-fiddlehead-close");
await findAndFrame("flora:fiddleFerns", Z_SCAN, () => ({ x: 0.5, y: 1.15, z: 3.2 }), 0.95, 46);
await shot("09-fiddlehead-croziers");

// Groundcover + rocks close-up
await findAndFrame("eco:rocks", Z_SCAN, () => ({ x: 1.9, y: 1.2, z: 2.9 }), 0.25, 46);
await shot("10-rocks-close");
await findAndFrame("flora:groundCover", Z_SCAN, () => ({ x: 1.0, y: 0.72, z: 1.45 }), 0.16, 46);
await shot("11-groundcover-close");
await findAndFrame("flora:trees", Z_SCAN, () => ({ x: 5.0, y: 3.0, z: 5.5 }), 2.2, 46);
await shot("12-broadleaf-tree-close");

// Ground-level environment with all layers (rocks + groundcover + fiddleheads).
await page.evaluate(() => {
  const d = window.__lumenDebug;
  const z = 96;
  const x = d.world.canyonCenter(z) + 5;
  const gy = d.world.terrainHeight(x, z);
  window.__shot.cam(x + 2.2, gy + 1.5, z + 4.2, x, gy + 0.6, z, 52);
});
await shot("13-ground-ecology-wide");

// ---------------- Chase-distance + 4 region looks ----------------
const regions = [
  ["14-region-moss-chase", 150, 0, 9.0],
  ["15-region-crystal-chase", -60, 0, 9.2],
  ["16-region-autumn-chase", -400, 0.05, 9.0],
  ["17-region-wetland-chase", -680, 0, 8.6],
];
for (const [name, z, heading, alt] of regions) {
  await page.evaluate(({ z, heading, alt }) => {
    const d = window.__lumenDebug;
    const x = d.world.canyonCenter(z) + 2.0;
    d.teleport(x, z, heading, alt);
    d.advance(2.2, 0.05);
    d.render();
  }, { z, heading, alt });
  await page.waitForTimeout(300);
  await shot(name);
}

// Region hero-flora close-ups (riff fan / parasol / fiddle / groundcover per region)
for (const [tag, z] of [["moss", 150], ["crystal", -60], ["autumn", -400], ["wetland", -680]]) {
  await page.evaluate(({ z }) => {
    const d = window.__lumenDebug;
    d.teleport(d.world.canyonCenter(z), z, 0, 14);
    d.advance(1.8, 0.05);
  }, { z });
  const zs = [z, z - 12, z + 14, z - 26, z + 28, z - 40, z + 42];
  await findAndFrame("flora:riffFans", zs, () => ({ x: 3.5, y: 4.2, z: 11.0 }), 4.1, 46);
  await shot("18-region-" + tag + "-riff-fan");
  await findAndFrame("flora:parasolTree", zs, () => ({ x: 7.5, y: 3.6, z: 8.5 }), 5.0, 46);
  await shot("19-region-" + tag + "-parasol");
}

await restoreProps();
await page.close();
await browser.close();
server.close();
console.log("errors", JSON.stringify(errors));
if (errors.length) process.exitCode = 1;
