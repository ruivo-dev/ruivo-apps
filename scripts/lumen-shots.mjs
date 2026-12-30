#!/usr/bin/env node
/**
 * scripts/lumen-shots.mjs - deterministic screenshot sweep for Lumen Drift.
 *
 * Usage:
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/lumen-shots.mjs [outDir]
 *
 * Requires playwright-core and a Chromium build (same resolution rules as
 * scripts/smoke.mjs). Captures desktop intro / flight / landmark / storm /
 * night / photo-mode / hangar and a mobile viewport.
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const repo = path.resolve(process.argv[2] && !process.argv[2].startsWith("-") ? "." : ".");
const outDir = path.resolve(process.argv[2] && !process.argv[2].startsWith("-") ? process.argv[2] : "docs/judging/lumen-drift/after");
const root = path.join(repo, "dist");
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

async function launchBrowser() {
  return chromium.launch({
    executablePath: findChrome(),
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
  });
}

async function openPage(browser, viewport, query = "debug=1&api=off&cycle=off&weather=clear") {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await page.goto(`http://127.0.0.1:${port}/lumen-drift/?${query}`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__lumenDebug?.ecosystem, null, { timeout: 180000 });
  await page.evaluate(() => localStorage.removeItem("lumen-drift:onboarding:v1"));
  await page.waitForFunction(() => !document.documentElement.classList.contains("is-loading"), null, { timeout: 30000 }).catch(() => {});
  return { page, errors };
}

async function settle(page, seconds = 1.5) {
  await page.evaluate((s) => {
    const d = window.__lumenDebug;
    d.paused = true;
    d.advance(s, 0.05);
    d.render();
  }, seconds);
  await page.waitForTimeout(250);
}

async function shot(page, name) {
  const file = path.join(outDir, name + ".png");
  await page.screenshot({ path: file });
  console.log("shot", path.relative(repo, file));
}

const errors = [];
{
  const browser = await launchBrowser();
  const { page, errors: e } = await openPage(browser, { width: 1440, height: 900 });
  errors.push(...e);
  await page.evaluate(() => window.__lumenDebug.advance(2, 0.05));
  await page.waitForTimeout(400);
  await shot(page, "01-intro-desktop");
  await page.click("#start-btn");
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const d = window.__lumenDebug; d.paused = true; d.advance(1.2, 0.05); d.render(); });
  await page.waitForTimeout(300);
  await shot(page, "02-flight-desktop");

  // Landmark / valley composition down the river.
  const poses = [
    ["03-landmark-arch", 0, -128, 0, 9.2],
    ["04-landmark-spire", 1, -330, 0.08, 10.5],
    ["05-deep-valley", 0, -560, -0.06, 8.6],
  ];
  for (const [name, region, z, heading, alt] of poses) {
    await page.evaluate(({ z, heading, alt }) => {
      const d = window.__lumenDebug;
      const x = d.world.canyonCenter(z) + 2.0;
      d.teleport(x, z, heading, alt);
      d.advance(2.4, 0.05);
      d.render();
    }, { z, heading, alt });
    await page.waitForTimeout(350);
    await shot(page, name);
  }

  // Storm / dusk / night states at the same pose.
  await page.evaluate(() => {
    const d = window.__lumenDebug;
    const z = -128; const x = d.world.canyonCenter(z) + 2.0;
    d.teleport(x, z, 0, 9.2);
    d.setWeather("storm");
    d.advance(2.4, 0.05);
    d.render();
  });
  await page.waitForTimeout(300);
  await shot(page, "06-storm");

  await page.evaluate(() => {
    const d = window.__lumenDebug;
    d.setWeather("clear");
    d.setDayPhase(0.72);
    d.advance(1.2, 0.05);
    d.render();
  });
  await page.waitForTimeout(300);
  await shot(page, "07-night");

  await page.evaluate(() => {
    const d = window.__lumenDebug;
    d.setDayPhase(0.3);
    d.advance(1.2, 0.05);
    d.render();
  });
  await page.keyboard.press("KeyP");
  await page.waitForTimeout(350);
  await shot(page, "08-photo-mode");
  await page.keyboard.press("KeyP");
  await page.waitForTimeout(200);
  await page.keyboard.press("KeyI");
  await page.waitForTimeout(500);
  await shot(page, "09-hangar");
  await page.keyboard.press("Escape");
  await page.close();
  await browser.close();
}
{
  const browser = await launchBrowser();
  const { page, errors: e } = await openPage(browser, { width: 390, height: 844 });
  errors.push(...e);
  await page.evaluate(() => window.__lumenDebug.advance(2, 0.05));
  await page.waitForTimeout(350);
  await shot(page, "10-intro-mobile");
  await page.click("#start-btn");
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const d = window.__lumenDebug; d.paused = true; d.advance(1.6, 0.05); d.render(); });
  await page.waitForTimeout(300);
  await shot(page, "11-flight-mobile");
  await page.close();
  await browser.close();
}
server.close();
console.log("errors", JSON.stringify(errors));
if (errors.length) process.exitCode = 1;
