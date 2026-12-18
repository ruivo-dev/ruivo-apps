#!/usr/bin/env node
/**
 * scripts/measure-mobile.mjs — live 390x844 mobile measurement pass (LD-042).
 *
 * Usage
 * -----
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/measure-mobile.mjs [repo] [--seconds 10]
 *
 * Serves dist/ on a random localhost port, drives Chromium with a 390x844
 * phone profile (dpr 3, mobile + touch, mid-range CPU throttle) and loads the
 * game once per tier with `?stats=1&quality=low|mid|high`. After a warm-up it
 * samples the DOM performance overlay for ~10 s per tier and prints a table.
 *
 * Caveat: on the Raspberry Pi build machine WebGL runs on SwiftShader
 * (software rasterizer), so absolute fps is much lower than a real phone.
 * Use the relative differences between tiers for tuning.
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
let repoArg = ".";
let seconds = 10;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--seconds") seconds = Math.max(1, Number(args[++i]) || 10);
  else repoArg = args[i];
}

const repo = path.resolve(repoArg);
const root = path.join(repo, "dist");
if (!fs.existsSync(path.join(root, "lumen-drift", "index.html"))) {
  console.error(`No built app at ${root}/lumen-drift - run scripts/build.sh first.`);
  process.exit(1);
}

const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let file = path.resolve(root, "." + urlPath);
  if (urlPath.endsWith("/")) file = path.join(file, "index.html");
  if ((file !== root && !file.startsWith(root + path.sep)) || !fs.existsSync(file)) {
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
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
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

// Mid-range phone profile: iPhone-class viewport/dpr, mobile + touch, and a
// 4x CPU slowdown to approximate a mid-range ARM phone instead of a desktop.
const DEVICE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 " +
    "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
};
const CPU_THROTTLE = 4;
const WARMUP_MS = 2500;

function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function sampleTier(tier) {
  const context = await browser.newContext({ ...DEVICE });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("console: " + m.text());
  });

  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_THROTTLE });

  const url = `http://127.0.0.1:${port}/lumen-drift/?stats=1&quality=${tier}&api=off`;
  await page.goto(url, { waitUntil: "networkidle", timeout: 180000 });
  await page.waitForSelector(".perf-stats .perf-row", { timeout: 180000 });
  await page.waitForTimeout(WARMUP_MS);

  const samples = await page.evaluate(async (durationMs) => {
    const out = [];
    const read = () => {
      const el = document.querySelector(".perf-stats");
      if (!el) return null;
      const rec = { tier: el.dataset.tier || "" };
      for (const row of el.querySelectorAll(".perf-row")) {
        const key = row.querySelector(".perf-key")?.textContent || "";
        const val = row.querySelector(".perf-value")?.textContent || "";
        rec[key] = val;
      }
      return rec;
    };
    const start = performance.now();
    let last = "";
    while (performance.now() - start < durationMs) {
      const rec = read();
      if (rec) {
        const sig = JSON.stringify(rec);
        if (sig !== last) {
          out.push(rec);
          last = sig;
        }
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    return out;
  }, seconds * 1000);

  const meta = await page.evaluate(() => {
    const canvas = document.getElementById("scene");
    return {
      quality: document.body.dataset.quality || "",
      canvasW: canvas ? canvas.width : 0,
      canvasH: canvas ? canvas.height : 0,
      cssW: window.innerWidth,
      cssH: window.innerHeight,
    };
  });

  await context.close();

  const rows = samples.filter((s) => s["frame ms"] && s["frame ms"] !== "—");
  const num = (s, k) => {
    const m = String(s[k] || "").match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : NaN;
  };
  const tris = (s) => {
    const m = String(s["triangles"] || "").match(/-?\d+(\.\d+)?/);
    if (!m) return NaN;
    return Number(m[0]) * (String(s["triangles"]).includes("k") ? 1000 : 1);
  };
  return {
    tier,
    meta,
    errors,
    samples: rows.length,
    fps: median(rows.map((s) => num(s, "fps"))),
    frameMs: median(rows.map((s) => num(s, "frame ms"))),
    calls: median(rows.map((s) => num(s, "draw calls"))),
    triangles: median(rows.map((s) => tris(s))),
    particles: median(rows.map((s) => num(s, "particles"))),
    pixelRatio: median(rows.map((s) => num(s, "pixel ratio"))),
    minCalls: Math.min(...rows.map((s) => num(s, "draw calls"))),
    maxCalls: Math.max(...rows.map((s) => num(s, "draw calls"))),
  };
}

const results = [];
for (const tier of ["low", "mid", "high"]) {
  const r = await sampleTier(tier);
  results.push(r);
  console.error(
    `[measure-mobile] ${tier}: ${r.samples} samples, fps ${r.fps}, calls ${r.calls}, errors ${r.errors.length}`
  );
}

await browser.close();
server.close();

const table = results.map((r) => ({
  tier: r.tier,
  "meta tier": r.meta.quality,
  fps: Number(r.fps.toFixed(1)),
  "frame ms": Number(r.frameMs.toFixed(1)),
  "draw calls": r.calls,
  "calls min-max": `${r.minCalls}-${r.maxCalls}`,
  triangles: Math.round(r.triangles),
  particles: Math.round(r.particles),
  "pixel ratio": Number(r.pixelRatio.toFixed(2)),
  canvas: `${r.meta.canvasW}x${r.meta.canvasH}`,
  samples: r.samples,
}));
console.log("390x844 device emulation (dpr 3, mobile+touch, CPU throttle " + CPU_THROTTLE + "x, " + seconds + "s per tier):");
console.table(table);

const errs = results.flatMap((r) => r.errors);
if (errs.length) {
  console.error("Page errors:", errs);
  process.exit(1);
}
if (results.some((r) => !r.samples)) {
  console.error("No overlay samples captured for one or more tiers.");
  process.exit(1);
}
