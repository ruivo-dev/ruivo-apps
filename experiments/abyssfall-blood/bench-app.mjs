// Whole-app update microbenchmark: original cometfall vs the Blood port,
// with renderer/audio/DOM stubbed identically in both apps.
// Usage: PLAYWRIGHT_DIR=/path/to/playwright-install node bench-app.mjs [reps]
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
const reps = Number(process.argv[2] || 200);
const rounds = Math.max(1, Number(process.argv[3] || 5));
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
  const [, app, ...rest] = decodeURIComponent(req.url.split("?")[0]).split("/");
  const root = path.join(repo, "apps", app);
  let rel = rest.join("/");
  if (!rel) rel = "index.html";
  const f = path.join(root, rel);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("nf"); return; }
  res.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const roots = [path.join(os.homedir(), ".cache", "ms-playwright"), path.join(os.homedir(), "Library", "Caches", "ms-playwright")];
  const found = [];
  const walk = (d, depth) => {
    if (depth > 4) return;
    let es;
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === "chrome-headless-shell" || e.name === "chrome") found.push(p);
    }
  };
  for (const r of roots) walk(r, 0);
  found.sort().reverse();
  return found.find((p) => p.includes("headless")) || found[0];
}
const browser = await chromium.launch({ executablePath: findChrome(), args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function runApp(app) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/${app}/`, { waitUntil: "domcontentloaded" });
  for (let i = 0; i < 200; i += 1) {
    if (await page.evaluate(() => Boolean(window.cometfall)).catch(() => false)) break;
    await sleep(100);
  }
  const bootMs = Date.now() - t0;
  await sleep(300);
  const r = await page.evaluate((reps) => {
    const cf = window.cometfall;
    const g = cf.game, v = cf.view, ui = cf.ui, au = cf.audio;
    // Renderer, audio and DOM are intentionally identical between both apps.
    for (const k of Object.keys(v)) if (typeof v[k] === "function") v[k] = k === "project" ? () => ({ x: 0, y: 0 }) : () => {};
    for (const k of Object.keys(au)) if (typeof au[k] === "function") au[k] = () => {};
    for (const k of Object.keys(ui)) if (typeof ui[k] === "function") ui[k] = k === "isScreenOpen" ? () => false : () => {};
    ui.spinSlot = (slot, pay, onPaid, onDone) => { onPaid?.(); onDone?.(); };
    const runDrop = () => {
      g.startRun(); g.debugJump(1); g.aim(-1.2); g.drop();
      let steps = 0;
      while (g.state.mode === "drop" && steps < 500) { g.update(1 / 60); steps += 1; }
      return steps;
    };
    for (let i = 0; i < 24; i += 1) runDrop();
    const t0 = performance.now();
    let totalSteps = 0;
    for (let i = 0; i < reps; i += 1) totalSteps += runDrop();
    const ms = performance.now() - t0;
    return { ms, totalSteps, perDropMs: ms / reps, perStepUs: (ms / totalSteps) * 1000 };
  }, reps);
  await page.close();
  return { app, bootMs, ...r, errors };
}
// Interleave rounds so background CPU load hits both apps evenly, then take medians.
const origRuns = [];
const bloodRuns = [];
for (let round = 0; round < rounds; round += 1) {
  const first = round % 2 === 0 ? "cometfall" : "blood-abyssfall";
  const second = first === "cometfall" ? "blood-abyssfall" : "cometfall";
  for (const app of [first, second]) {
    const result = await runApp(app);
    (app === "cometfall" ? origRuns : bloodRuns).push(result);
  }
}
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const summarize = (app, runs) => {
  const errors = [...new Set(runs.flatMap((r) => r.errors))];
  return {
    app,
    runs: runs.length,
    medianMs: +median(runs.map((r) => r.ms)).toFixed(2),
    medianPerDropMs: +median(runs.map((r) => r.perDropMs)).toFixed(3),
    medianPerStepUs: +median(runs.map((r) => r.perStepUs)).toFixed(3),
    runsMs: runs.map((r) => +r.ms.toFixed(2)),
    totalSteps: runs[0].totalSteps,
    errors,
  };
};
const orig = summarize("cometfall", origRuns);
const blood = summarize("blood-abyssfall", bloodRuns);
console.log(JSON.stringify({
  reps,
  rounds,
  orig,
  blood,
  speedup: +(orig.medianPerStepUs / blood.medianPerStepUs).toFixed(2),
}, null, 2));
await browser.close();
server.close();
process.exit(0);
