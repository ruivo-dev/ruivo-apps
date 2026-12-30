// Browser benchmark: original JS modules vs the Blood/Wasm core, both in Chromium.
// Usage: PLAYWRIGHT_DIR=/path/to/playwright-install node bench-browser.mjs [trials] [drops] [reps]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR || here, "package.json"));
const { chromium } = require("playwright-core");
const trials = Number(process.argv[2] || 100);
const drops = Number(process.argv[3] || 6);
const reps = Number(process.argv[4] || 5);
const mime = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm",
};
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  if (u === "/") { res.writeHead(200, { "content-type": "text/html" }); res.end("<!doctype html><title>Abyssfall Blood bench</title>"); return; }
  const f = path.resolve(repo, "." + u);
  if (!(f === repo || f.startsWith(repo + path.sep)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    res.writeHead(404); res.end("not found"); return;
  }
  res.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const roots = [path.join(os.homedir(), ".cache", "ms-playwright"), path.join(os.homedir(), "Library", "Caches", "ms-playwright")];
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p, depth + 1);
      else if (entry.name === "chrome-headless-shell" || entry.name === "chrome") found.push(p);
    }
  };
  for (const r of roots) walk(r, 0);
  found.sort().reverse();
  return found.find((p) => p.includes("headless")) || found[0];
}

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });

const result = await page.evaluate(async ({ trials, drops, reps }) => {
  const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const bench = await import("/experiments/abyssfall-blood/bench.mjs");
  // Load and warm both sides before timing: browser JIT + Wasm instantiation.
  const tLoad = performance.now();
  const wasmBytes = await (await fetch("/experiments/abyssfall-blood/bench.wasm")).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const e = instance.exports;
  if (e.__wasm_call_ctors) e.__wasm_call_ctors();
  const coldLoadMs = performance.now() - tLoad;
  bench.benchWorkload(4, 2);
  e.bench_workload(4n, 2n);
  const jsTimes = [];
  const wasmTimes = [];
  let jsChecksum = "";
  let wasmChecksum = "";
  // Interleave the implementations so machine load drift affects both sides equally.
  for (let i = 0; i < reps; i += 1) {
    const tj0 = performance.now();
    const c = bench.benchWorkload(trials, drops);
    jsTimes.push(performance.now() - tj0);
    jsChecksum = c.toString();
    const tw0 = performance.now();
    const r = e.bench_workload(BigInt(trials), BigInt(drops));
    wasmTimes.push(performance.now() - tw0);
    wasmChecksum = BigInt.asUintN(64, r).toString();
  }
  return {
    js: { medianMs: med(jsTimes), runsMs: jsTimes, checksum: jsChecksum },
    wasm: { medianMs: med(wasmTimes), runsMs: wasmTimes, checksum: wasmChecksum, bytes: wasmBytes.byteLength, coldLoadMs },
  };
}, { trials, drops, reps });
await browser.close();
server.close();
console.log(JSON.stringify({
  trials, drops, reps,
  browser: "chromium",
  ...result,
  speedup: +(result.js.medianMs / result.wasm.medianMs).toFixed(2),
  errors,
}, null, 2));
