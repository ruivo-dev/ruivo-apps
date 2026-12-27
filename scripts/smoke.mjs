#!/usr/bin/env node
/**
 * scripts/smoke.mjs - headless smoke test for Lumen Drift.
 *
 * Usage
 * -----
 *   bash scripts/build.sh
 *   node scripts/smoke.mjs [repo] [--shot path/to/screenshot.png]
 *
 * `repo` defaults to the current directory. The script serves `dist/` on a
 * random localhost port, drives the app with Playwright, and writes a
 * screenshot (default: <tmp>/lumen-smoke.png).
 *
 * Requirements
 * ------------
 * - `playwright-core` must be resolvable (install it locally or point
 *   NODE_PATH at an existing node_modules).
 * - A Chromium build. CHROME_PATH wins; otherwise the Playwright browser
 *   cache under $HOME is searched for chrome-headless-shell.
 *
 * Determinism
 * -----------
 * The intro fly-by keeps drifting, so comparing live ecosystem counts at two
 * "idle" moments (the old 1.5s vs 1.2s check) flakes. Instead this script
 * rebuilds the ecosystem from the seeded cells at a FIXED ship pose and a
 * fixed simulation time, then compares the full stats snapshot across two
 * fresh loads. Same seed + same pose + same time => identical layout.
 */

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// Resolve playwright-core through Node's normal CJS lookup (honours NODE_PATH
// and a local node_modules) instead of a hard-coded install location.
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  console.error("playwright-core not found. Install it locally or set NODE_PATH to a node_modules containing it.");
  process.exit(1);
}

const args = process.argv.slice(2);
let repoArg = ".";
let shotPath = path.join(os.tmpdir(), "lumen-smoke.png");
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--shot") {
    shotPath = path.resolve(args[++i]);
  } else {
    repoArg = args[i];
  }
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

// Find a Chromium executable without hard-coding one machine's path.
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
  // Prefer the headless shell, newest build first.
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

function newPage() {
  return browser.newPage({ viewport: { width: 1280, height: 800 } });
}

function watchErrors(page, errors) {
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("console: " + m.text());
  });
  page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url() + " " + (r.failure()?.errorText || "")));
}

// Rebuild the ecosystem at a fixed pose/time and return its layout stats.
// This is the deterministic part: it does not depend on how long the intro
// has been drifting or on the frame rate when we happen to sample.
async function deterministicSnapshot(page) {
  return page.evaluate(() => {
    const dbg = window.__lumenDebug;
    const eco = dbg && dbg.ecosystem;
    if (!eco) return null;
    const pose = { x: dbg.world.canyonCenter(0), y: 5, z: 0 };
    // Exercised play may have degraded the adaptive scaler (LD-042), which
    // shrinks stream caps; restore full quality so every load snapshots
    // with identical caps.
    if (dbg.resetScaler) dbg.resetScaler();
    eco.reset();
    eco.update(0, 0, pose.x, pose.y, pose.z, 0, 0, false);
    return { pose, stats: eco.stats() };
  });
}

function stableStringify(value) {
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

const errors = [];

// ---- Load 1: exercise the game, take the screenshot, then snapshot. ----
const page = await newPage();
watchErrors(page, errors);
await page.goto(`http://127.0.0.1:${port}/lumen-drift/?debug=1&api=off`, { waitUntil: "networkidle" });
await page.waitForFunction(() => !!window.__lumenDebug?.ecosystem, null, { timeout: 180000 });

await page.click("#start-btn");
await page.waitForTimeout(800);
await page.keyboard.down("ArrowRight");
await page.waitForTimeout(800);
await page.keyboard.up("ArrowRight");
await page.keyboard.down("ArrowUp");
await page.waitForTimeout(1200);
await page.keyboard.up("ArrowUp");
await page.waitForTimeout(2500);
const score = await page.locator("#score").textContent();

// LD-057: hangar save-data controls (export backup, two-step cloud delete).
await page.click("#hangar-btn");
await page.waitForSelector("#hangar.is-open", { timeout: 30000 });
// LD-069: Account & save is collapsed by default in the field locker.
const openAccountDrawer = async () => {
  const details = page.locator("#hangar-account-details");
  if ((await details.count()) && !(await details.evaluate((el) => el.open))) {
    await details.locator("summary").click();
  }
};
await openAccountDrawer();
const cloudLabels = await page.locator("#hangar-cloud-actions button").allTextContents();
if (cloudLabels.length !== 2 || cloudLabels[0] !== "Export save" || cloudLabels[1] !== "Delete cloud save") {
  errors.push("cloud-controls: unexpected buttons " + JSON.stringify(cloudLabels));
} else {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    page.locator("#hangar-cloud-actions button").nth(0).click(),
  ]);
  if (!/^lumen-drift-save-[A-Za-z0-9_-]*\.json$/.test(download.suggestedFilename())) {
    errors.push("cloud-controls: unexpected backup filename " + download.suggestedFilename());
  }
  const deleteBtn = page.locator("#hangar-cloud-actions button").nth(1);
  await deleteBtn.click();
  if ((await deleteBtn.textContent()) !== "Confirm delete?") {
    errors.push("cloud-controls: delete did not arm");
  }
  await deleteBtn.click();
  try {
    await page.waitForFunction(
      () => /Offline\. Cloud copy unchanged\./.test(document.getElementById("hangar-cloud-status")?.textContent || ""),
      null,
      { timeout: 10000 },
    );
  } catch (err) {
    errors.push("cloud-controls: offline delete status missing");
  }
  await page.click(".hangar-close");
  await page.waitForSelector("#hangar:not(.is-open)", { timeout: 10000 });
}

// LD-058: the account panel stays local-first when signed out and offline.
if ((await page.locator("#hangar.is-open").count()) === 0) {
  await page.click("#hangar-btn");
  await page.waitForSelector("#hangar.is-open", { timeout: 30000 });
}
await openAccountDrawer();
const accountButtons = await page.locator("#hangar-account-body button").allTextContents();
if (!accountButtons.includes("Sign in") || !accountButtons.includes("Create account")) {
  errors.push("account-ui: unexpected buttons " + JSON.stringify(accountButtons));
} else {
  await page.locator("#hangar-account-body button", { hasText: "Sign in" }).first().click();
  const accountForm = page.locator("#hangar-account-form, .hangar-account-form");
  if ((await accountForm.count()) !== 1) {
    errors.push("account-ui: sign-in form missing");
  } else {
    await accountForm.locator('input[name="username"]').fill("smoke_pilot");
    await accountForm.locator('input[name="password"]').fill("smoke-password");
    await accountForm.locator('button[type="submit"]').click();
    try {
      await page.waitForFunction(
        () => /Offline\. Account actions need a connection\./.test(
          document.getElementById("hangar-account-status")?.textContent || "",
        ),
        null,
        { timeout: 10000 },
      );
    } catch (err) {
      errors.push("account-ui: offline sign-in status missing");
    }
    await page.locator("#hangar-account-body button", { hasText: "Cancel" }).first().click();
  }
  // LD-068: the Upgrades tab lists the three gameplay tracks.
  await page.locator(".hangar-tab", { hasText: "Upgrades" }).first().click();
  const upgradeCards = await page.locator('.hangar-grid[data-tab="upgrade"] .hangar-item').count();
  if (upgradeCards !== 3) errors.push("upgrade-tab: expected 3 tracks, got " + upgradeCards);
  await page.click(".hangar-close");
  await page.waitForSelector("#hangar:not(.is-open)", { timeout: 10000 });
}

fs.mkdirSync(path.dirname(shotPath), { recursive: true });
await page.screenshot({ path: shotPath, timeout: 180000 });

const snapshots = [await deterministicSnapshot(page)];

// ---- Loads 2 and 3: fresh reloads, snapshot only. ----
for (let i = 0; i < 2; i++) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__lumenDebug?.ecosystem, null, { timeout: 180000 });
  snapshots.push(await deterministicSnapshot(page));
}

await browser.close();
server.close();

const summary = { score, shot: shotPath, snapshots, errors };
console.log(JSON.stringify(summary, null, 2));

if (errors.length) process.exit(1);
if (snapshots.some((s) => !s || !s.stats || !s.stats.cells)) {
  console.error("Missing ecosystem snapshot (?debug=1 hook did not expose stats)");
  process.exit(1);
}

const baseline = stableStringify(snapshots[0]);
for (let i = 1; i < snapshots.length; i++) {
  if (stableStringify(snapshots[i]) !== baseline) {
    console.error(`Deterministic layout mismatch between load 1 and load ${i + 1}`);
    console.error("load 1:", baseline);
    console.error(`load ${i + 1}:`, stableStringify(snapshots[i]));
    process.exit(1);
  }
}
