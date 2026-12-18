#!/usr/bin/env node
/**
 * run-bench.mjs - headless 390x844 benchmark for the open-world engine
 * prototypes. Requires playwright-core (set NODE_PATH to a node_modules that
 * has it, e.g. /home/ruivo/workspace/lumen-harness/node_modules).
 *
 *   NODE_PATH=... node experiments/engines/run-bench.mjs [--engines=three,babylon,playcanvas] [--runs=3]
 *
 * Software rendering (SwiftShader) on this machine is slow and its absolute
 * fps is not a phone number; compare engines relative to each other.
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

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, "../..");
const resultsDir = path.join(here, "results");
fs.mkdirSync(resultsDir, { recursive: true });

const args = process.argv.slice(2);
let runs = 3;
let engines = ["three", "babylon", "playcanvas"];
for (const arg of args) {
  if (arg.startsWith("--runs=")) runs = Math.max(1, Number(arg.slice(7)) || 1);
  if (arg.startsWith("--engines=")) engines = arg.slice(10).split(",").filter(Boolean);
}

const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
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
  res.writeHead(200, {
    "content-type": mime[path.extname(file)] || "application/octet-stream",
    "cache-control": "no-store",
  });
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

const LAUNCH = {
  executablePath,
  args: [
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--ignore-gpu-blocklist",
    "--disable-dev-shm-usage",
    "--disable-gpu-vsync",
    "--disable-frame-rate-limit",
  ],
};

const all = {};
for (const engine of engines) {
  const bundle = path.join(here, "vendor", `${engine}.bundle.js`);
  if (!fs.existsSync(bundle)) {
    console.error(`missing ${bundle} - run experiments/engines/build.sh first`);
    continue;
  }
  all[engine] = [];
}

async function runOnce(engine, run) {
  const errors = [];
  // A browser per run keeps one OOM-kill from taking down the whole suite on a
  // shared machine.
  const browser = await chromium.launch(LAUNCH);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push("console: " + m.text());
    });
    page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url()));

    const url = `http://127.0.0.1:${port}/experiments/engines/${engine}/index.html`;
    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => window.__bench && window.__bench.result, null, {
      timeout: 90000,
    });
    const result = await page.evaluate(() => window.__bench.result);
    if (errors.length) result.errors = errors;
    console.log(
      `${engine} run ${run}: ${result.fps} fps, ${result.calls} calls, ` +
        `${Math.round(result.tris / 1000)}k tris, setup ${result.setupMs}ms`,
    );
    return result;
  } catch (err) {
    console.error(`${engine} run ${run} failed: ${err.message}`);
    if (errors.length) console.error(errors.join("\n"));
    return { error: err.message, errors };
  } finally {
    try {
      await context.close();
    } catch {
      /* ignore */
    }
    try {
      await browser.close();
    } catch {
      /* browser already gone */
    }
  }
}

// Interleave engines so a noisy shared machine affects each engine equally.
for (let run = 1; run <= runs; run++) {
  for (const engine of Object.keys(all)) {
    let result = await runOnce(engine, run);
    if (result.error) {
      console.error(`${engine} run ${run} retrying once`);
      result = await runOnce(engine, run);
    }
    all[engine].push(result);
  }
}

server.close();

function median(values) {
  const xs = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!xs.length) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

const summary = {};
for (const [engine, engineRuns] of Object.entries(all)) {
  const ok = engineRuns.filter((r) => !r.error);
  if (!ok.length) {
    summary[engine] = { error: "all runs failed" };
    continue;
  }
  const pick = (field) => median(ok.map((r) => Number(r[field])));
  summary[engine] = {
    runs: ok.length,
    fps: pick("fps"),
    avgFrameMs: pick("avgFrameMs"),
    p95FrameMs: pick("p95FrameMs"),
    calls: pick("calls"),
    tris: pick("tris"),
    setupMs: pick("setupMs"),
    initialRingMs: pick("initialRingMs"),
    avgChunkBuildMs: pick("avgChunkBuildMs"),
    chunkBuilds: pick("chunkBuilds"),
    gpu: ok[0].gpu,
    viewport: ok[0].viewport,
    runsRaw: engineRuns,
  };
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outFile = path.join(resultsDir, `bench-${stamp}.json`);
fs.writeFileSync(outFile, JSON.stringify({ generatedAt: new Date().toISOString(), runs, summary, all }, null, 2));

console.log("\nmedian of " + runs + " runs (390x844, dpr1, SwiftShader)");
console.log("engine".padEnd(12), "fps".padStart(7), "p95 ms".padStart(8), "calls".padStart(7), "tris".padStart(9), "setup ms".padStart(9), "ring ms".padStart(8), "chunk ms".padStart(9));
for (const [engine, s] of Object.entries(summary)) {
  if (s.error) {
    console.log(engine.padEnd(12), s.error);
    continue;
  }
  console.log(
    engine.padEnd(12),
    String(s.fps).padStart(7),
    String(s.p95FrameMs).padStart(8),
    String(s.calls).padStart(7),
    String(s.tris).padStart(9),
    String(s.setupMs).padStart(9),
    String(s.initialRingMs).padStart(8),
    String(s.avgChunkBuildMs).padStart(9),
  );
}
console.log("\nwrote " + outFile);
