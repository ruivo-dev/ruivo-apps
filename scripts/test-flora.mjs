#!/usr/bin/env node
/**
 * scripts/test-flora.mjs — headless validation for experiments/flora/ (LD-047).
 *
 * Usage:
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/test-flora.mjs [--shot <png>]
 *
 * Serves the repo root (the experiment imports ../../apps/lumen-drift/three.*
 * and ../../assets/library/* via relative URLs), boots the prototype with
 * Chromium/SwiftShader, checks zero console errors, verifies the species /
 * LOD-ring / density / wind / library expectations through the deterministic
 * window.__floraDebug hooks, and prints a metrics summary. Exits 1 on any
 * violation.
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  console.error("playwright-core not found. Set NODE_PATH to a node_modules containing it.");
  process.exit(1);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
let shotPath = null;
let silhouetteDir = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--shot") shotPath = path.resolve(args[++i]);
  if (args[i] === "--silhouettes") silhouetteDir = path.resolve(args[++i]);
}

const mime = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream", ".jpg": "image/jpeg", ".png": "image/png",
  ".svg": "image/svg+xml",
};
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let file = path.resolve(ROOT, "." + urlPath);
  if (urlPath.endsWith("/")) file = path.join(file, "index.html");
  if ((file !== ROOT && !file.startsWith(ROOT + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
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

const errors = [];
let browser;
try {
  const chrome = findChrome();
  if (!chrome) throw new Error("No Chromium found. Set CHROME_PATH.");
  for (let attempt = 0; attempt < 5 && !browser; attempt++) {
    try {
      browser = await chromium.launch({
        executablePath: chrome,
        args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
        timeout: 150000,
      });
    } catch (e) {
      if (attempt === 4) throw e;
      console.error(`chromium launch retry ${attempt + 1}: ${e.message.split("\n")[0]}`);
      await new Promise((r) => setTimeout(r, 15000));
    }
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url() + " " + (r.failure()?.errorText || "")));

  await page.goto(`http://127.0.0.1:${port}/experiments/flora/index.html`, { waitUntil: "load", timeout: 300000 });
  await page.waitForFunction(() => window.__floraDebug && window.__floraDebug.ready, null, { timeout: 420000 });

  const result = await page.evaluate(() => {
    const d = window.__floraDebug;
    d.pause(true);
    d.preset("wide");
    d.setTime(1.2);
    const s = d.renderAt(1.2);
    return { s, heroes: d.getHeroes().length };
  });
  const s = result.s;
  const report = [];

  // Species / groundcover expectations
  const heroIds = Object.entries(s.species).filter(([, v]) => v.tier === "hero").map(([k]) => k);
  const groundIds = Object.entries(s.species).filter(([, v]) => v.tier === "ground").map(([k]) => k);
  report.push(`hero species: ${heroIds.join(", ")} (${heroIds.length})`);
  report.push(`groundcover: ${groundIds.join(", ")} (${groundIds.length})`);
  if (heroIds.length < 3) errors.push("expected at least 3 hero species");
  if (groundIds.length < 2) errors.push("expected at least 2 groundcover systems");
  for (const [id, spec] of Object.entries(s.species)) {
    if (!(spec.total > 0)) errors.push(`${id}: no instances placed`);
    if (!(spec.perHa > 0)) errors.push(`${id}: density is not positive`);
    if (!spec.nearTrisPerInstance || spec.nearTrisPerInstance <= 0) errors.push(`${id}: near geometry missing`);
  }

  // Terrain query contract usage
  for (const q of ["heightAt", "slopeAt", "waterDistanceAt", "isBuildable", "regionAt"]) {
    if (!s.terrainContract.includes(q)) errors.push(`terrain contract missing ${q}`);
  }
  report.push(`terrain contract: ${s.terrainContract.join(", ")}`);

  // LOD rings
  for (const ring of ["near", "mid", "far"]) {
    if (!(s.rings[ring].total > 0)) errors.push(`LOD ring ${ring} is empty in the wide view`);
  }
  if (!(s.rings.near.meshes > 0)) errors.push("near ring has no hero meshes");
  if (!(s.rings.mid.meshes > 0)) errors.push("mid ring has no instanced cards");
  if (!(s.rings.far.points > 0)) errors.push("far ring has no point cloud");
  const floraDrawCalls = s.rings.near.meshes + s.rings.mid.meshes + (s.rings.far.points ? 1 : 0);
  report.push(`instances total: ${s.totalInstances}`);
  report.push(`rings: near ${s.rings.near.total} (${s.rings.near.meshes} meshes, ${s.rings.near.tris} tris) · mid ${s.rings.mid.total} (${s.rings.mid.meshes} draw calls, ${s.rings.mid.tris} tris) · far ${s.rings.far.total} (${s.rings.far.points} points)`);
  report.push(`flora draw calls: ${floraDrawCalls} · scene calls: ${s.render.calls} · scene tris: ${s.render.triangles} · points rendered: ${s.render.points}`);
  if (!(s.render.calls > 0 && s.render.triangles > 0)) errors.push("renderer.info shows empty frame");
  if (s.render.calls > floraDrawCalls + 4) errors.push(`unexpected extra draw calls: scene ${s.render.calls} vs flora ${floraDrawCalls}`);
  if (floraDrawCalls > 14) errors.push(`flora draw calls exceed LD-047 budget <=14 (${floraDrawCalls})`);
  if (s.render.triangles > 120000) errors.push(`flora scene triangles exceed mobile target <=120k (${s.render.triangles})`);

  // LD-053: grounding audit (no floating / over-buried props) over the terrain contract.
  if (!s.grounding || !(s.grounding.checked > 0)) {
    errors.push("grounding audit missing from stats");
  } else {
    const g = s.grounding;
    report.push(`grounding: ${g.checked} props, max float ${g.maxFloat}u, max embed beyond sink ${g.maxEmbedBeyondSink}u, max seat drop ${g.maxSeatDrop}u`);
    if (g.checked < s.totalInstances) errors.push(`grounding audit checked ${g.checked}/${s.totalInstances}`);
    if (g.maxFloat > 0.05) errors.push(`floating prop detected: max float ${g.maxFloat}u > 0.05u`);
    if (g.maxEmbedBeyondSink > 0.05) errors.push(`buried prop detected: ${g.maxEmbedBeyondSink}u below base+sink > 0.05u`);
  }

  // Library meshes present in the prototype
  const libIds = s.libraryAssets.map((a) => a.id);
  for (const need of ["kenney-pine-round-a", "polyhaven-fern-02", "polyhaven-rock-moss-01"]) {
    if (!libIds.includes(need)) errors.push(`library asset not used: ${need}`);
  }
  report.push(`library assets used: ${s.libraryAssets.map((a) => `${a.id} ${a.lod} (${a.tris} tris, ${a.role})`).join("; ")}`);

  // Wind sway: same paused camera, two different times must produce a different frame.
  const windA = await page.evaluate(() => {
    const d = window.__floraDebug;
    d.focusHero("parasolTree", 0, 24, 0.72, 0.22);
    const s = d.renderAt(0.0);
    return { wind: s.wind, frame: document.getElementById("scene").toDataURL("image/png") };
  });
  const wind = windA.wind;
  for (const [id, amplitudes] of Object.entries(wind.speciesSway)) {
    if (id === "mossRock") continue;
    if (!amplitudes.some((a) => a > 0)) errors.push(`${id}: wind sway amplitude is zero`);
  }
  const frameB = await page.evaluate(() => {
    window.__floraDebug.renderAt(1.65);
    return document.getElementById("scene").toDataURL("image/png");
  });
  const frameA = windA.frame;
  let diff = 0;
  const len = Math.min(frameA.length, frameB.length);
  for (let i = 0; i < len; i++) if (frameA[i] !== frameB[i]) diff++;
  report.push(`wind: time 0->1.65s frame diff ${diff} bytes (${diff > 0 ? "sway active" : "NO CHANGE"})`);
  if (frameA.length === frameB.length && diff === 0) errors.push("wind sway produced no frame change between t=0 and t=1.65");

  if (shotPath) {
    const dataUrl = await page.evaluate(() => {
      window.__floraDebug.preset("wide");
      window.__floraDebug.renderAt(1.4);
      return document.getElementById("scene").toDataURL("image/png");
    });
    fs.mkdirSync(path.dirname(shotPath), { recursive: true });
    fs.writeFileSync(shotPath, Buffer.from(dataUrl.split(",")[1], "base64"));
    report.push(`screenshot: ${shotPath}`);
  }

  // LD-053: hero silhouette distance pairs (50m = near ring, 150m = mid cards).
  if (silhouetteDir) {
    fs.mkdirSync(silhouetteDir, { recursive: true });
    for (const species of ["parasolTree", "mossPine", "fernCrown"]) {
      for (const dist of [50, 150]) {
        const dataUrl = await page.evaluate(({ species, dist }) => {
          const d = window.__floraDebug;
          d.pause(true);
          d.focusHero(species, 0, dist, 0.72, 0.16);
          d.renderAt(1.4);
          return document.getElementById("scene").toDataURL("image/png");
        }, { species, dist });
        const out = path.join(silhouetteDir, `flora-v3-${species}-${dist}m.png`);
        fs.writeFileSync(out, Buffer.from(dataUrl.split(",")[1], "base64"));
        report.push(`silhouette: ${out}`);
      }
    }
  }

  if (errors.length) {
    console.error(`test-flora: FAILED (${errors.length})`);
    for (const e of errors) console.error("  ✗ " + e);
    process.exitCode = 1;
  } else {
    console.log("test-flora: PASS");
    for (const r of report) console.log("  " + r);
    console.log("FLORA_TOTALS " + JSON.stringify({
      instances: s.totalInstances,
      species: Object.fromEntries(Object.entries(s.species).map(([k, v]) => [k, { total: v.total, perHa: v.perHa, nearTris: v.nearTrisPerInstance }])),
      rings: { near: s.rings.near.total, mid: s.rings.mid.total, far: s.rings.far.total, nearTris: s.rings.near.tris, midTris: s.rings.mid.tris },
      render: s.render,
      floraDrawCalls,
    }));
  }
} catch (e) {
  console.error("test-flora: ERROR " + e.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
