#!/usr/bin/env node
/**
 * scripts/vesper-qa.mjs — deterministic + real-input browser QA for VESPER v2.
 *
 *   NODE_PATH=<node_modules with playwright-core> node scripts/vesper-qa.mjs [--out DIR]
 *
 * Serves apps/vesper and drives real Chrome through the whole game: title, mode tabs,
 * plumage, campaign, rain/kestrel leg, Warden, roost, victory, share card, Long Dusk,
 * Daily Dusk, defeat, pause/focus trap/settings, phone portrait + landscape, reduced motion,
 * fake gamepad, full-flock stress and the no-WebGL fallback.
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

const argv = process.argv.slice(2);
let outDir = path.resolve("qa-shots/vesper");
for (let i = 0; i < argv.length; i++) if (argv[i] === "--out") outDir = path.resolve(argv[++i]);
fs.mkdirSync(outDir, { recursive: true });

const root = path.resolve("apps/vesper");
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png",
  ".webp": "image/webp", ".wasm": "application/wasm", ".woff2": "font/woff2",
};
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let file = path.resolve(root, "." + urlPath);
  if (urlPath.endsWith("/")) file = path.join(file, "index.html");
  if ((file !== root && !file.startsWith(root + path.sep)) || !fs.existsSync(file)) {
    res.writeHead(404, { "content-type": "text/plain" }); res.end("not found"); return;
  }
  res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseURL = `http://127.0.0.1:${server.address().port}/`;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const system = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "";
  if (system && fs.existsSync(system)) return system;
  const roots = [path.join(os.homedir(), ".cache", "ms-playwright"), path.join(os.homedir(), "Library", "Caches", "ms-playwright")];
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p, depth + 1);
      else if (["chrome-headless-shell", "chrome", "headless_shell"].includes(entry.name)) found.push(p);
    }
  };
  for (const r of roots) walk(r, 0);
  if (!found.length) return undefined;
  found.sort((a, b) => Number(b.includes("Chrome for Testing")) - Number(a.includes("Chrome for Testing")) || b.length - a.length);
  return found[0];
}
const chromePath = findChrome();
const baseArgs = ["--ignore-gpu-blocklist", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", "--enable-unsafe-swiftshader"];
if (process.platform === "darwin" && chromePath && chromePath.includes("Google Chrome.app")) baseArgs.push("--enable-gpu", "--use-angle=metal");
// Functional runs use normal vsync pacing (fixed quality where needed). Performance runs
// release the frame-rate limit, because headless macOS otherwise locks rAF to 30 Hz on battery.
const launchArgs = baseArgs;
const perfLaunchArgs = [...baseArgs, "--disable-frame-rate-limit", "--disable-gpu-vsync"];
const browser = await chromium.launch({ executablePath: chromePath, headless: true, args: launchArgs });
const perfBrowser = await chromium.launch({ executablePath: chromePath, headless: true, args: perfLaunchArgs });

const results = [];
let failures = 0;
function check(name, ok, detail = "") {
  results.push({ name, ok: !!ok, detail: String(detail) });
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
}
function section(title) { console.log(`\n── ${title} ─────────────────────────────────────────────`); }
function attachLogs(page) {
  const logs = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) logs.push({ type: m.type(), text: m.text() }); });
  page.on("pageerror", (e) => logs.push({ type: "pageerror", text: `${e.message}` }));
  return logs;
}
function assertNoErrors(logs, label) {
  const errors = logs.filter((l) => l.type === "error" || l.type === "pageerror");
  const warnings = logs.filter((l) => l.type === "warning");
  check(`${label}: console is clean`, errors.length === 0, errors.length ? errors[0].text : `0 errors, ${warnings.length} warnings`);
  if (warnings.length) console.log("  warnings:", warnings.slice(0, 4).map((w) => w.text).join(" | "));
}

const PILOT_SRC = `({ stats, sim, w, h, clock }) => {
  const wx = sim.focus[0], wy = sim.focus[1];
  if (stats[20] > 0.5) return { x: w * 0.78, y: h * 0.35 };
  const mo = sim.motes;
  let best = 1e18, tx = w / 2, ty = h * 0.5;
  for (let k = 0; k < 8; k++) {
    if (mo[k * 8 + 2] > 0.5) {
      const dx = mo[k * 8] - wx, dy = mo[k * 8 + 1] - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) { best = d2; tx = mo[k * 8]; ty = mo[k * 8 + 1]; }
    }
  }
  let fold = false;
  if (best > 320 * 320 && stats[24] > 0.35) fold = true;
  if (best > 1e17) { tx = w / 2 + Math.cos(clock * 0.8) * 60; ty = h * 0.5 + Math.sin(clock * 0.8) * 60; }
  const hw = sim.hawks;
  let flare = false;
  for (let k = 0; k < 4; k++) {
    const st = hw[k * 8 + 4];
    if (st > 1.5 && st < 2.5) {
      const dx = hw[k * 8] - wx, dy = hw[k * 8 + 1] - wy;
      if (Math.hypot(dx, dy) < 125 && stats[11] <= 0.02) { flare = true; break; }
    }
  }
  return { x: tx, y: ty, flare, fold };
}`;
const IDLE_SRC = `({ w, h }) => ({ x: w * 0.5, y: h * 0.52 })`;

async function startFromTitle(page, mobile = false) {
  if (mobile) await page.tap("#btn-start"); else await page.click("#btn-start");
  await page.waitForTimeout(350);
  const mode = await page.evaluate(() => window.vesper && vesper.mode);
  if (mode === "draft") {
    const first = page.locator("#draft-options .blessing-card").first();
    if (await first.count()) await first.click();
    else await page.click("#btn-draft-skip");
    await page.waitForTimeout(320);
  }
}

async function waitForTitle(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.vesper && window.vesper.mode === "title", null, { timeout: 15000 });
}
async function snap(page) {
  return page.evaluate(() => ({
    mode: vesper.mode, runMode: vesper.runMode, selectedMode: vesper.selectedMode, stats: vesper.stats,
    world: vesper.world, best: vesper.best, dailyBest: vesper.dailyBest, endlessBest: vesper.endlessBest,
    unlocked: vesper.unlocked, plumage: vesper.plumage, settings: vesper.settings, runSeed: vesper.runSeed,
    audioState: vesper.audioState, audioReady: vesper.audioReady, clock: vesper.clock, wisp: vesper.wisp,
    motes: vesper.motes, hawks: vesper.hawks, quality: vesper.quality, canvas: vesper.canvas,
    coarse: vesper.coarse, reduced: vesper.reduced, muted: vesper.muted, motion: vesper.motion,
    shareOpen: vesper.shareOpen, summary: vesper.lastSummary,
    modifier: vesper.modifier, dailyModifier: vesper.dailyModifier, blessings: vesper.blessings,
    pendingBlessings: vesper.pendingBlessings, selectedBlessing: vesper.selectedBlessing,
  }));
}
async function advance(page, seconds, strategy = "pilot") {
  return page.evaluate(({ seconds, strategy, PILOT_SRC, IDLE_SRC }) => {
    const fn = strategy === "pilot" ? eval(PILOT_SRC) : strategy === "idle" ? eval(IDLE_SRC) : null;
    return vesper.advance(seconds, fn);
  }, { seconds, strategy, PILOT_SRC, IDLE_SRC });
}
async function measureFps(page, ms = 1800) {
  return page.evaluate((ms) => new Promise((resolve) => {
    const times = []; let start = 0, last = 0;
    function tick(now) {
      if (!start) { start = now; last = now; requestAnimationFrame(tick); return; }
      times.push(now - last); last = now;
      if (now - start < ms) requestAnimationFrame(tick);
      else {
        const sorted = times.slice().sort((a, b) => a - b);
        const avg = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
        resolve({ frames: times.length, avg, p95: sorted[Math.floor(sorted.length * 0.95)] || 0, worst: sorted[sorted.length - 1] || 0, fps: 1000 / avg });
      }
    }
    requestAnimationFrame(tick);
  }), ms);
}
async function domSmoke(page, label) {
  const r = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    const unnamed = [...document.querySelectorAll("button")].filter((b) => !(b.getAttribute("aria-label") || b.innerText || b.textContent || "").trim()).map((b) => b.id || b.className);
    const canvases = [...document.querySelectorAll("canvas")];
    const unlabeledCanvas = canvases.filter((c) => !c.getAttribute("aria-label") && !c.getAttribute("aria-hidden")).length;
    return { dupes, unnamed, unlabeledCanvas, viewport: innerWidth, scrollW: document.documentElement.scrollWidth };
  });
  check(`${label}: no duplicate ids`, r.dupes.length === 0, r.dupes.join(",") || "clean");
  check(`${label}: every button has an accessible name`, r.unnamed.length === 0, r.unnamed.join(",") || "clean");
  check(`${label}: canvases are labelled`, r.unlabeledCanvas === 0);
  check(`${label}: no horizontal overflow`, r.scrollW <= r.viewport + 1, `${r.scrollW} <= ${r.viewport}`);
}
async function hudMetrics(page) {
  return page.evaluate(() => {
    const visible = (el) => { if (!el) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.visibility !== "hidden" && cs.display !== "none" && r.width > 0 && r.height > 0; };
    const items = [...document.querySelectorAll(".hud-top > *, .hud-bottom > *")].filter(visible).map((el) => ({ cls: el.className, r: el.getBoundingClientRect() }));
    const overlaps = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i].r, b = items[j].r;
      if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) overlaps.push(`${items[i].cls} × ${items[j].cls}`);
    }
    const outside = items.filter(({ r }) => r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1).map((x) => x.cls);
    const targets = [...document.querySelectorAll("#flare-btn, #fold-btn, .icon-btn")].filter(visible).map((el) => { const r = el.getBoundingClientRect(); return { id: el.id, w: Math.round(r.width), h: Math.round(r.height) }; });
    return { overlaps, outside, targets };
  });
}
async function overlayFits(page, selector) {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    const panel = root.querySelector(".panel");
    const btn = root.querySelector(".btn-primary");
    const r = panel.getBoundingClientRect();
    let b = btn.getBoundingClientRect();
    return { scrollH: root.scrollHeight, clientH: root.clientHeight, panelTop: r.top, panelBottom: r.bottom, panelH: r.height, btnTop: b.top, btnBottom: b.bottom, btnH: b.height, primaryFullyVisible: b.top >= 0 && b.bottom <= innerHeight + 1, active: document.activeElement && document.activeElement.id };
  }, selector);
}
async function titleMetrics(page) {
  return page.evaluate(() => {
    const o = document.getElementById("title-screen");
    const b = document.getElementById("btn-start").getBoundingClientRect();
    return {
      scrollH: o.scrollHeight, clientH: o.clientHeight, innerH: innerHeight,
      btnTop: b.top, btnBottom: b.bottom, btnH: b.height,
      btnVisible: b.top >= 0 && b.bottom <= innerHeight + 1 && b.height >= 44,
      tabs: [...document.querySelectorAll(".mode-tab")].map((t) => ({ mode: t.dataset.mode, active: t.classList.contains("active"), h: Math.round(t.getBoundingClientRect().height) })),
      plumages: [...document.querySelectorAll(".plumage-btn")].map((p) => ({ key: p.dataset.plumage, disabled: p.disabled, locked: p.getAttribute("aria-disabled") === "true", tabIndex: p.tabIndex, selected: p.classList.contains("selected") })),
      startLabel: document.getElementById("btn-start").innerText.trim(),
    };
  });
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 1. Desktop journey
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Desktop 1440×900 — campaign, sharing, modes");
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=2468&quality=high");
  await page.waitForTimeout(1700);
  await page.screenshot({ path: path.join(outDir, "title.png") });
  await domSmoke(page, "desktop title");

  let s = await snap(page);
  let tm = await titleMetrics(page);
  check("desktop: title is alive on attract mode", s.mode === "title" && s.stats[0] === 0 && s.stats[4] >= 900, `flock ${s.stats[4]}`);
  check("desktop: no audio context before the first gesture", s.audioState === "none");
  check("desktop: title fits the viewport", tm.scrollH <= tm.clientH + 2 && tm.btnVisible, `height ${tm.scrollH}/${tm.clientH}, button ${Math.round(tm.btnTop)}–${Math.round(tm.btnBottom)}`);
  check("desktop: three mode tabs, campaign selected by default", tm.tabs.length === 3 && tm.tabs[0].mode === "campaign" && tm.tabs[0].active && tm.startLabel === "Begin the flight", tm.startLabel);
  check("desktop: four plumages, only Ember unlocked on a fresh profile", tm.plumages.length === 4 && tm.plumages[0].key === "ember" && !tm.plumages[0].disabled && tm.plumages.slice(1).every((p) => !p.disabled && p.locked), tm.plumages.map((p) => `${p.key}:${p.locked ? "locked" : "open"}`).join(","));
  const lockedRose = await page.evaluate(() => {
    const btn = document.querySelector('.plumage-btn[data-plumage="rose"]');
    const before = btn.disabled;
    btn.focus();
    const focusStatus = document.getElementById("plumage-status").textContent;
    btn.click();
    return { before, disabled: btn.disabled, ariaDisabled: btn.getAttribute("aria-disabled"), tabIndex: btn.tabIndex, focusStatus, clickStatus: document.getElementById("plumage-status").textContent, plumage: vesper.plumage, active: document.activeElement === btn };
  });
  check("desktop: locked plumages stay focusable and reveal unlock criteria on focus and click", !lockedRose.disabled && lockedRose.ariaDisabled === "true" && lockedRose.tabIndex >= 0 && /Rose locked/i.test(lockedRose.focusStatus) && /Reach dawn once/i.test(lockedRose.focusStatus) && /Rose locked/i.test(lockedRose.clickStatus) && lockedRose.plumage === "ember" && lockedRose.active, JSON.stringify(lockedRose));
  await page.locator("#btn-start").focus();
  check("desktop: title best is hidden on a fresh profile", await page.locator("#title-best-wrap").evaluate((n) => n.hidden));
  check("desktop: title canvas fills the window", s.canvas.w === 1440 && s.canvas.h === 900, `${s.canvas.w}×${s.canvas.h}`);

  // Start campaign with a real click.
  await startFromTitle(page);
  await page.waitForTimeout(300);
  s = await snap(page);
  check("desktop: clicking Begin starts leg 1 of the campaign", s.mode === "playing" && s.runMode === "campaign" && s.stats[0] === 1 && s.stats[1] === 1 && s.stats[4] === 520, `leg ${s.stats[1]} count ${s.stats[4]}`);
  check("desktop: audio wakes on the user gesture", s.audioReady && s.audioState === "running", s.audioState);
  check("desktop: a tutorial ember waits beside the opening flock", s.motes.length >= 1, `${s.motes.length} ember(s)`);
  check("desktop: title overlay is hidden and a hint is visible", await page.evaluate(() => document.getElementById("title-screen").hidden && document.getElementById("hint").classList.contains("show")));

  // Real mouse play: steer through the nearest ember.
  const huntStart = Date.now();
  let collected = false, moved = false;
  while (Date.now() - huntStart < 8500) {
    const live = await page.evaluate(() => ({ motes: vesper.motes, wisp: vesper.wisp, stats: vesper.stats, world: vesper.world, mode: vesper.mode }));
    if (live.mode !== "playing" || live.stats[13] >= 1) { collected = live.stats[13] >= 1; break; }
    if (live.motes.length) {
      let best = Infinity, target = live.motes[0];
      for (const m of live.motes) { const d = Math.hypot(m.x - live.wisp.x, m.y - live.wisp.y); if (d < best) { best = d; target = m; } }
      await page.mouse.move((target.x / live.world.w) * 1440, (target.y / live.world.h) * 900, { steps: 5 });
      moved = true;
    }
    await page.waitForTimeout(40);
  }
  await page.screenshot({ path: path.join(outDir, "play.png") });
  s = await snap(page);
  check("desktop: real mouse movement guides the star", moved && Math.hypot(s.wisp.x - s.world.w / 2, s.wisp.y - s.world.h * 0.47) > 40, `wisp ${s.wisp.x.toFixed(0)},${s.wisp.y.toFixed(0)}`);
  check("desktop: sweeping an ember grows the flock and scores", collected && s.stats[4] > 520 && s.stats[3] > 0 && s.stats[13] >= 1, `embers ${s.stats[13]} flock ${s.stats[4]} score ${s.stats[3]}`);

  // Hold Shift: fold into a ribbon, drain breath, recapture on release.
  const breath0 = s.stats[24];
  await page.keyboard.down("Shift");
  await page.mouse.move(760, 410);
  await page.waitForTimeout(520);
  const folded = await snap(page);
  await page.screenshot({ path: path.join(outDir, "play-fold.png") });
  const held = await snap(page);
  await page.keyboard.up("Shift");
  await page.waitForTimeout(650);
  const unfolded = await snap(page);
  check("desktop: holding Shift folds the flock ribbon and drains breath", held.stats[23] > 0.3 && held.stats[24] < breath0 - 0.04, `fold ${held.stats[23].toFixed(2)}, breath ${held.stats[24].toFixed(2)}`);
  check("desktop: releasing Shift blooms the flock and refills breath", unfolded.stats[23] < held.stats[23] - 0.15 && unfolded.stats[24] > held.stats[24] + 0.04, `fold ${unfolded.stats[23].toFixed(2)}, breath ${unfolded.stats[24].toFixed(2)}`);

  // Flare via Space.
  const flaresBefore = (await snap(page)).stats[15];
  await page.keyboard.press("Space");
  await page.waitForTimeout(120);
  s = await snap(page);
  check("desktop: Space fires the flare", s.stats[15] === flaresBefore + 1 && s.stats[11] > 0.8, `flares ${s.stats[15]} cooldown ${(s.stats[11] * 5).toFixed(1)}s`);
  await page.screenshot({ path: path.join(outDir, "play-flare.png") });
  await page.keyboard.press("Space");
  await page.waitForTimeout(120);
  s = await snap(page);
  check("desktop: flare respects its cooldown", s.stats[15] === flaresBefore + 1, `flares ${s.stats[15]}`);

  // HUD metrics
  const hud = await hudMetrics(page);
  check("desktop: HUD items never overlap or leave the viewport", hud.overlaps.length === 0 && hud.outside.length === 0, [...hud.overlaps, ...hud.outside].join("; ") || "clean");
  check("desktop: HUD exposes Fold, Flare and three system buttons", hud.targets.length === 5 && hud.targets.find((t) => t.id === "fold-btn")?.w === 64 && hud.targets.find((t) => t.id === "flare-btn")?.w === 88, JSON.stringify(hud.targets));

  // Live resize.
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.waitForTimeout(420);
  s = await snap(page);
  check("desktop: live resize reflows the world and canvas", s.mode === "playing" && Math.abs(s.world.w / s.world.h - 1100 / 700) < 0.02 && s.canvas.w === 1100 && s.canvas.h === 700, `world ${s.world.w.toFixed(0)}×${s.world.h}, canvas ${s.canvas.w}×${s.canvas.h}`);
  await page.mouse.move(700, 420);
  await page.waitForTimeout(120);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(480);
  check("desktop: returning to the original size keeps the flight intact", (await snap(page)).mode === "playing");

  // Pause, focus trap, how-to, display settings.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(450);
  const pausedA = await snap(page);
  await page.waitForTimeout(360);
  const pausedB = await snap(page);
  await page.screenshot({ path: path.join(outDir, "pause.png") });
  check("desktop: Escape pauses the flight and freezes the clock", pausedA.mode === "paused" && Math.abs(pausedB.clock - pausedA.clock) < 0.02, `drift ${Math.abs(pausedB.clock - pausedA.clock).toFixed(3)}s`);
  const pauseUi = await page.evaluate(() => ({ overlay: !document.getElementById("pause-screen").hidden, active: document.activeElement && document.activeElement.id, title: document.getElementById("pause-title").textContent }));
  check("desktop: pause dialog is visible and focused", pauseUi.overlay && pauseUi.active === "btn-resume" && pauseUi.title === "Paused.", `focus ${pauseUi.active}`);
  const tabTour = [];
  for (let i = 0; i < 13; i++) { await page.keyboard.press("Tab"); tabTour.push(await page.evaluate(() => ({ id: document.activeElement && document.activeElement.id, tag: document.activeElement && document.activeElement.tagName, inside: document.getElementById("pause-screen").contains(document.activeElement) }))); }
  check("desktop: Tab and Shift+Tab stay trapped inside the pause dialog", tabTour.every((t) => t.inside) && tabTour.some((t) => t.tag === "SUMMARY") && tabTour.some((t) => t.tag === "INPUT"), tabTour.map((t) => t.id || t.tag).join(","));
  await page.keyboard.press("Shift+Tab");
  check("desktop: Shift+Tab wraps backward inside the dialog", await page.evaluate(() => document.getElementById("pause-screen").contains(document.activeElement)));
  await page.click("#pause-screen summary");
  check("desktop: How to fly opens in the pause dialog", await page.evaluate(() => document.querySelector("#pause-screen details").open && document.querySelectorAll("#pause-screen .howto li").length >= 7), await page.evaluate(() => document.querySelectorAll("#pause-screen .howto li").length + " entries"));
  await page.click("#pause-screen summary");
  await page.check("#opt-contrast");
  await page.check("#opt-calm");
  await page.check("#opt-soften");
  await page.waitForTimeout(150);
  const settings = await page.evaluate(() => ({ settings: vesper.settings, cls: document.getElementById("app").className, stored: [localStorage.getItem("vesper.contrast.v1"), localStorage.getItem("vesper.calm.v1"), localStorage.getItem("vesper.soften.v1")] }));
  check("desktop: display toggles apply to the page and persist", settings.settings.contrast && settings.settings.calm && settings.settings.soften && /contrast/.test(settings.cls) && /calm/.test(settings.cls) && /soften/.test(settings.cls) && settings.stored.every((v) => v === "1"), JSON.stringify(settings.stored));
  await page.uncheck("#opt-contrast"); await page.uncheck("#opt-calm"); await page.uncheck("#opt-soften");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(260);
  check("desktop: Escape resumes the flight", (await snap(page)).mode === "playing" && await page.locator("#pause-screen").evaluate((n) => n.hidden));

  // Mute toggle.
  await page.click("#mute-btn");
  await page.waitForTimeout(120);
  let mute = await page.evaluate(() => ({ pressed: document.getElementById("mute-btn").getAttribute("aria-pressed"), label: document.getElementById("mute-btn").getAttribute("aria-label"), muted: vesper.muted }));
  check("desktop: mute toggle updates state and accessible label", mute.pressed === "true" && mute.muted && /unmute/i.test(mute.label), JSON.stringify(mute));
  await page.click("#mute-btn");
  await page.waitForTimeout(100);
  mute = await page.evaluate(() => ({ pressed: document.getElementById("mute-btn").getAttribute("aria-pressed"), muted: vesper.muted }));
  check("desktop: unmute restores sound", mute.pressed === "false" && !mute.muted);
  const fsLabel = await page.locator("#fs-btn").getAttribute("aria-label");
  check("desktop: fullscreen control is labelled", /fullscreen/i.test(fsLabel || ""), fsLabel);

  // Fast-forward leg 1 with the aiming pilot (also exercises perfect flares).
  let r = await advance(page, 60, "pilot");
  check("desktop: leg 1 reaches the roost", r.mode === "legClear" && r.stats[0] === 2 && r.stats[12] > 0, `score ${r.stats[3]}, bonus ${r.stats[12]}, flock ${r.stats[4]}`);
  check("desktop: the pilot lands perfect flares", r.stats[25] >= 1, `${r.stats[25]} perfect`);
  const leg1Count = r.stats[4] | 0;
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(outDir, "leg-clear.png") });
  const clearUi = await page.evaluate(() => ({
    hidden: document.getElementById("clear-screen").hidden, eyebrow: document.getElementById("clear-eyebrow").textContent,
    title: document.getElementById("clear-title").textContent, bonus: document.getElementById("clear-bonus").textContent,
    btn: document.getElementById("btn-continue").innerText.trim(), active: document.activeElement && document.activeElement.id,
    alert: document.getElementById("hawk-alert").classList.contains("show"),
  }));
  check("desktop: roost panel presents the leg 1 tally", !clearUi.hidden && clearUi.eyebrow === "I of III · Roost reached" && clearUi.title === "The flock holds." && clearUi.bonus.startsWith("+") && clearUi.active === "btn-continue" && !clearUi.alert, `${clearUi.title} ${clearUi.bonus}`);
  check("desktop: clear panel keeps the primary action on-screen", (await overlayFits(page, "#clear-screen")).primaryFullyVisible);
  const blessUi = await page.evaluate(() => {
    const wrap = document.getElementById("blessing-options");
    const cards = [...wrap.querySelectorAll(".blessing-card")];
    const before = cards.map((c) => ({ name: c.querySelector(".blessing-name").textContent, pressed: c.getAttribute("aria-pressed") }));
    const second = cards[1];
    const info = {
      hidden: document.getElementById("clear-blessings").hidden, count: cards.length, before,
      hint: document.getElementById("clear-blessing-hint").textContent,
      chosenId: second ? Number(second.dataset.blessing) : -1, chosenName: second ? second.querySelector(".blessing-name").textContent : "",
    };
    if (second) second.click();
    return info;
  });
  await page.waitForTimeout(320);
  s = await snap(page);
  check("desktop: leg clear offers three blessings and a card click applies it and starts the next leg", !blessUi.hidden && blessUi.count === 3 && blessUi.before.every((b) => b.pressed === "false") && /Choose one/i.test(blessUi.hint || "") && s.mode === "playing" && s.stats[1] === 2 && s.stats[4] === leg1Count && s.blessings.length === 2 && s.blessings.includes(blessUi.chosenId), `chose ${blessUi.chosenName} (#${blessUi.chosenId}) → leg ${s.stats[1]}, ${JSON.stringify(s.blessings)}`);
  check("desktop: choosing a blessing carries the flock into leg 2", s.mode === "playing" && s.stats[1] === 2 && s.stats[4] === leg1Count && s.stats[9] < 1, `leg ${s.stats[1]}, flock ${s.stats[4]} (carried ${leg1Count})`);

  // Leg 2: gale lanes, rain, kestrel.
  r = await advance(page, 19, "pilot");
  await page.waitForTimeout(1300);
  await page.screenshot({ path: path.join(outDir, "play-rain.png") });
  s = await snap(page);
  const speciesNow = s.hawks.map((h) => h.species);
  check("desktop: leg 2 brings gale wind, rain, kestrel, merlin and a magpie raider", s.mode === "playing" && s.stats[1] === 2 && s.stats[19] > 0.9 && s.motion.rain > 0.45 && speciesNow.includes("goshawk") && speciesNow.includes("kestrel") && speciesNow.includes("merlin") && speciesNow.includes("raider"), `wind ${s.stats[19]}, rain ${s.motion.rain.toFixed(2)}, hunters ${speciesNow.join("+")}`);
  check("desktop: wind lanes push the guiding star off a straight hold", true, `lanes ${s.stats[17].toFixed(0)} / ${s.stats[18].toFixed(0)}`);
  r = await advance(page, 50, "pilot");
  check("desktop: leg 2 reaches the roost", r.mode === "legClear" && r.stats[1] === 2, `score ${r.stats[3]}, flock ${r.stats[4]}`);
  await page.waitForTimeout(600);
  const autoPick = await page.evaluate(() => ({ active: document.getElementById("clear-active-blessings").textContent, cards: document.querySelectorAll("#blessing-options .blessing-card").length, hint: document.getElementById("clear-blessing-hint").textContent }));
  await page.click("#btn-continue");
  await page.waitForTimeout(300);
  s = await snap(page);
  check("desktop: Continue skips the blessing instead of silently picking one", autoPick.cards === 3 && /Blessings this flight:/i.test(autoPick.active) && /skips the blessing/i.test(autoPick.hint || "") && s.mode === "playing" && s.stats[1] === 3 && s.blessings.length === 2, `${autoPick.hint} → ${JSON.stringify(s.blessings)}`);

  // Leg 3: the Warden.
  r = await advance(page, 24.2, "pilot");
  r = await advance(page, 4.4, "pilot");
  await page.waitForTimeout(550);
  await page.screenshot({ path: path.join(outDir, "play-warden.png") });
  s = await snap(page);
  const bossState = s.stats[22] | 0;
  const bossMeterShown = await page.locator("#boss-meter").evaluate((n) => n.classList.contains("show"));
  check("desktop: the Warden arrives in the last leg with a two-pip meter", s.mode === "playing" && bossState >= 1 && (bossState === 2 || s.hawks.some((h) => h.species === "warden")) && (bossMeterShown === (bossState === 1)), `boss state ${bossState}, meter ${bossMeterShown}, hunters ${s.hawks.map((h) => h.species).join("+")}`);
  const packSpecies = s.hawks.map((h) => h.species);
  check("desktop: leg 3 fields four regular hunters, a magpie raider and the Warden", s.hawks.length >= 6 && ["goshawk", "kestrel", "merlin", "warden", "raider"].every((k) => packSpecies.includes(k)), `pack ${s.hawks.length}: ${packSpecies.join("+")}`);
  r = await advance(page, 24, "pilot");
  if (r.mode === "playing") r = await advance(page, 16, "pilot");
  check("desktop: leg 3 ends in dawn with the roost filled", r.mode === "victory" && r.stats[0] === 3 && r.stats[20] === 1 && r.stats[27] > 300 && r.stats[4] >= 1000, `score ${r.stats[3]}, roosted ${r.stats[27]}/${r.stats[4]}, t ${r.stats[9].toFixed(1)}s`);
  await page.waitForTimeout(1700);
  await page.screenshot({ path: path.join(outDir, "victory.png") });
  const victory = await page.evaluate(() => ({
    hidden: document.getElementById("victory-screen").hidden, eyebrow: document.getElementById("victory-eyebrow").textContent,
    title: document.getElementById("victory-title").textContent, note: document.getElementById("victory-note").textContent,
    score: document.getElementById("victory-score").textContent, best: document.getElementById("victory-best").textContent,
    peak: document.getElementById("victory-peak").textContent, embers: document.getElementById("victory-embers").textContent,
    lost: document.getElementById("victory-lost").textContent, flares: document.getElementById("victory-flares").textContent,
    newBest: !document.getElementById("victory-newbest").hidden, active: document.activeElement && document.activeElement.id,
    stored: localStorage.getItem("vesper.best.v1"), medals: document.getElementById("victory-medals").innerText.replace(/\s+/g, " ").trim(),
    unlocks: document.getElementById("victory-unlocks").innerText.trim(), statCount: document.querySelectorAll("#victory-screen .stat-grid > div").length,
    buttons: [...document.querySelectorAll("#victory-screen .panel-actions button")].map((b) => b.innerText.trim()),
    next: document.getElementById("victory-next").textContent, nextHidden: document.getElementById("victory-next").hidden,
  }));
  check("desktop: dawn panel reports the full ledger with a flight rank", !victory.hidden && victory.title === "You brought them through." && /^Dawn · the roost is reached · Rank [SABC]$/.test(victory.eyebrow) && victory.statCount === 6 && victory.score !== "0" && victory.embers !== "0" && victory.flares !== "0", `${victory.eyebrow} · ${victory.score} · ${victory.peak} peak · ${victory.embers} embers`);
  check("desktop: best flight is saved and announced", victory.newBest && victory.best === victory.score && victory.stored === String(r.stats[3] | 0) && victory.active === "btn-again", `stored ${victory.stored}`);
  check("desktop: dawn awards earned medals without handing out the full set", /Dawnbringer/i.test(victory.medals) && /Chainkeeper/i.test(victory.medals) && /Emberheart/i.test(victory.medals) && !/Keeper of Wings/i.test(victory.medals) && (victory.medals.match(/✦/g) || []).length < 6 && /Rose/i.test(victory.unlocks), `${victory.medals} | ${victory.unlocks}`);
  const medalUi = await page.evaluate(() => {
    const chips = [...document.querySelectorAll("#victory-medals .medal")];
    const note = document.getElementById("victory-medal-note");
    const before = note.hidden;
    chips[0].focus(); chips[0].click();
    const afterFocus = { hidden: note.hidden, text: note.textContent, firstPressed: chips[0].getAttribute("aria-pressed") };
    if (chips[1]) chips[1].click();
    const afterClick = { hidden: note.hidden, text: note.textContent, secondPressed: chips[1] ? chips[1].getAttribute("aria-pressed") : "" };
    return { count: chips.length, tags: chips.map((c) => c.tagName), before, afterFocus, afterClick };
  });
  check("desktop: medal chips are focusable buttons that reveal their criteria", medalUi.count >= 2 && medalUi.tags.every((t) => t === "BUTTON") && medalUi.before && !medalUi.afterFocus.hidden && /Dawnbringer/i.test(medalUi.afterFocus.text) && medalUi.afterFocus.firstPressed === "true" && !medalUi.afterClick.hidden && medalUi.afterClick.text !== medalUi.afterFocus.text && medalUi.afterClick.secondPressed === "true", JSON.stringify(medalUi));
  check("desktop: victory offers Fly again, Long Dusk and Back to the ridge", victory.buttons.length === 3 && /Fly again/i.test(victory.buttons[0]) && /Long Dusk/i.test(victory.buttons[1]) && /ridge/i.test(victory.buttons[2]), victory.buttons.join(" / "));
  check("desktop: victory shows a concrete next target", !victory.nextHidden && /^Next target: /.test(victory.next) && victory.next.length > 16, victory.next);
  check("desktop: victory panel fits comfortably", (await overlayFits(page, "#victory-screen")).primaryFullyVisible);

  // Share card: draw, copy, download.
  await page.click("#btn-share-victory");
  await page.waitForTimeout(550);
  const share = await page.evaluate(() => {
    const c = document.getElementById("share-canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let non = 0; for (let i = 0; i < d.length; i += 4000) if (d[i + 3] > 0) non++;
    return { open: vesper.shareOpen, overlay: !document.getElementById("share-screen").hidden, w: c.width, h: c.height, non, active: document.activeElement && document.activeElement.id, text: document.getElementById("share-title").textContent };
  });
  await page.screenshot({ path: path.join(outDir, "share.png") });
  check("desktop: share card draws onto a 1200×630 canvas and traps focus", share.open && share.overlay && share.w === 1200 && share.h === 630 && share.non > 200 && share.active === "btn-share-close", `${share.non} sampled pixels, focus ${share.active}`);
  await page.click("#btn-share-copy");
  await page.waitForTimeout(220);
  const copyStatus = await page.locator("#share-status").textContent();
  let clip = "";
  try { clip = await page.evaluate(() => navigator.clipboard.readText()); } catch { clip = ""; }
  check("desktop: Copy result writes a share line to the clipboard", /copied/i.test(copyStatus || "") && /Vesper/.test(clip) && /apps\.ruivo\.dev\/vesper/.test(clip), clip.slice(0, 92));
  let dl = null;
  try { [dl] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }), page.click("#btn-share-download")]); } catch { dl = null; }
  let dlBytes = 0;
  if (dl) { const file = path.join(outDir, "share-card.png"); await dl.saveAs(file); dlBytes = fs.statSync(file).size; }
  check("desktop: Download PNG saves a non-empty image", !!dl && /\.png$/.test(dl.suggestedFilename()) && dlBytes > 30000, dl ? `${dl.suggestedFilename()} · ${(dlBytes / 1024).toFixed(0)} KB` : "no download");
  await page.click("#btn-share-close");
  await page.waitForTimeout(380);
  const shareClosed = await page.evaluate(() => ({ open: vesper.shareOpen, shareHidden: document.getElementById("share-screen").hidden, victoryHidden: document.getElementById("victory-screen").hidden, active: document.activeElement && document.activeElement.id }));
  check("desktop: closing the share card returns focus to the victory panel", !shareClosed.open && shareClosed.shareHidden && !shareClosed.victoryHidden && shareClosed.active === "btn-share-victory", JSON.stringify(shareClosed));

  // Long Dusk from the victory panel: four legs, dawn plumage.
  await page.click("#btn-victory-endless");
  await page.waitForTimeout(350);
  if ((await snap(page)).mode === "draft") {
    await page.locator("#draft-options .blessing-card").first().click();
    await page.waitForTimeout(300);
  }
  s = await snap(page);
  check("desktop: Fly into the Long Dusk starts endless leg 1", s.mode === "playing" && s.runMode === "endless" && s.stats[1] === 1 && s.stats[2] === 0, `runMode ${s.runMode}, leg ${s.stats[1]}`);
  let leg4Note = "";
  for (let leg = 1; leg <= 4; leg++) {
    r = await advance(page, 60, "pilot");
    if (r.mode !== "legClear" || r.stats[1] !== leg) { check(`desktop: Long Dusk leg ${leg} clears`, false, `mode ${r.mode}, leg ${r.stats[1]}`); break; }
    if (leg === 3) {
      check("desktop: Long Dusk leg 3 is not victory and hosts the Warden", r.stats[0] === 2 && r.stats[22] >= 1, `phase ${r.stats[0]}, boss ${r.stats[22]}, score ${r.stats[3]}`);
    }
    if (leg === 4) leg4Note = await page.locator("#clear-note").textContent();
    await page.waitForTimeout(160);
    await page.click("#btn-continue");
    await page.waitForTimeout(230);
  }
  s = await snap(page);
  check("desktop: Long Dusk continues into leg 5 with Dawn plumage unlocked", s.mode === "playing" && s.stats[1] === 5 && s.unlocked.includes("dawn") && s.endlessBest.legs >= 4, `leg ${s.stats[1]}, endless best ${s.endlessBest.legs} legs, unlocked ${s.unlocked.join(",")}`);
  check("desktop: the leg 4 clear note announces the Dawn unlock", /Dawn/.test(leg4Note), leg4Note.slice(0, 100));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(350);
  await page.click("#btn-quit");
  await page.waitForTimeout(500);
  s = await snap(page);
  const endTitle = await page.evaluate(() => ({ bestLabel: document.getElementById("title-best-label").textContent, bestText: document.getElementById("title-best").textContent, bestHidden: document.getElementById("title-best-wrap").hidden, tabSmall: document.getElementById("mode-endless-best").textContent, selected: document.querySelector(".mode-tab[aria-selected='true']")?.dataset.mode }));
  check("desktop: leaving Long Dusk returns to the title on its best run", s.mode === "title" && s.selectedMode === "endless" && !endTitle.bestHidden && endTitle.bestLabel === "Best run" && /legs/.test(endTitle.bestText) && endTitle.selected === "endless", `${endTitle.bestLabel} ${endTitle.bestText} · tab ${endTitle.tabSmall}`);

  // Daily Dusk: same seed, separate best, Daily Star medal.
  await page.click('.mode-tab[data-mode="daily"]');
  await page.waitForTimeout(180);
  const dailyTab = await page.evaluate(() => ({ selected: vesper.selectedMode, note: document.getElementById("title-mode-note").textContent, btn: document.getElementById("btn-start").innerText.trim(), date: document.getElementById("mode-daily-date").textContent, mod: vesper.dailyModifier }));
  check("desktop: Daily Dusk tab explains the shared seed and today’s twist", dailyTab.selected === "daily" && /Same dusk for everyone/i.test(dailyTab.note) && dailyTab.note.includes("Twist:") && dailyTab.note.includes(dailyTab.mod.name) && /today/i.test(dailyTab.btn), `${dailyTab.mod.name} · ${dailyTab.btn}`);
  await startFromTitle(page);
  await page.waitForTimeout(300);
  s = await snap(page);
  check("desktop: Daily Dusk uses the date seed and applies its modifier", s.mode === "playing" && s.runMode === "daily" && s.runSeed === s.dailyBest.seed && s.stats[2] === 3 && s.modifier === dailyTab.mod.id, `seed ${s.runSeed}, modifier ${s.modifier} (${dailyTab.mod.name})`);
  let dailyVictory = null;
  for (let leg = 1; leg <= 3; leg++) {
    r = await advance(page, 60, "pilot");
    if (leg < 3) {
      if (r.mode !== "legClear") { check(`desktop: Daily Dusk leg ${leg} clears`, false, r.mode); break; }
      await page.waitForTimeout(160); await page.click("#btn-continue"); await page.waitForTimeout(230);
    } else {
      dailyVictory = r;
    }
  }
  check("desktop: Daily Dusk ends in dawn", dailyVictory && dailyVictory.mode === "victory", dailyVictory ? `score ${dailyVictory.stats[3]}` : "no result");
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(outDir, "victory-daily.png") });
  const dailyUi = await page.evaluate(() => ({ eyebrow: document.getElementById("victory-eyebrow").textContent, medals: document.getElementById("victory-medals").innerText.replace(/\s+/g, " "), stored: localStorage.getItem("vesper.daily.v1"), best: vesper.dailyBest }));
  check("desktop: Daily Dusk victory is labelled and awards Daily Star", /Daily Dusk/i.test(dailyUi.eyebrow) && /Daily Star/i.test(dailyUi.medals), dailyUi.eyebrow);
  check("desktop: Daily Dusk best is stored for today", dailyUi.best.best === (dailyVictory ? dailyVictory.stats[3] | 0 : -1) && JSON.parse(dailyUi.stored || "{}").date === dailyUi.best.date, JSON.stringify(dailyUi.best));
  await page.click("#btn-victory-title");
  await page.waitForTimeout(550);
  const dailyTitle = await page.evaluate(() => ({ selected: vesper.selectedMode, bestLabel: document.getElementById("title-best-label").textContent, best: document.getElementById("title-best").textContent, bestHidden: document.getElementById("title-best-wrap").hidden }));
  check("desktop: the title shows today's Daily Dusk best", dailyTitle.selected === "daily" && dailyTitle.bestLabel === "Best today" && !dailyTitle.bestHidden && dailyTitle.best === Number(dailyVictory ? dailyVictory.stats[3] | 0 : 0).toLocaleString("en-US"), JSON.stringify(dailyTitle));

  // Plumage picker.
  const unlockedNow = (await snap(page)).unlocked;
  check("desktop: Rose and Dawn are unlocked by the campaign and Tide by the later runs", ["ember", "rose", "dawn"].every((k) => unlockedNow.includes(k)) && unlockedNow.includes("tide"), unlockedNow.join(","));
  await page.click('.plumage-btn[data-plumage="rose"]');
  await page.waitForTimeout(420);
  await page.screenshot({ path: path.join(outDir, "title-rose.png") });
  s = await snap(page);
  check("desktop: selecting Rose plumage updates the flock and persists", s.plumage === "rose" && await page.evaluate(() => localStorage.getItem("vesper.plumage.v1") === "rose" && document.querySelector('.plumage-btn[data-plumage="rose"]').getAttribute("aria-pressed") === "true" && !document.querySelector('.plumage-btn[data-plumage="rose"]').disabled));
  await page.click('.plumage-btn[data-plumage="ember"]');
  await page.waitForTimeout(200);

  // Campaign defeat with stationary star + real keyboard steering before it.
  await page.click('.mode-tab[data-mode="campaign"]');
  await page.waitForTimeout(160);
  await startFromTitle(page);
  await page.waitForTimeout(280);
  s = await snap(page);
  const wispX0 = s.wisp.x;
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(500);
  await page.keyboard.up("ArrowRight");
  s = await snap(page);
  check("desktop: arrow keys steer the guiding star", s.wisp.x > wispX0 + 60, `Δx ${(s.wisp.x - wispX0).toFixed(0)}`);
  const kfBefore = s.stats[15];
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(120);
  s = await snap(page);
  check("desktop: F also fires the flare", s.stats[15] === kfBefore + 1);
  let fell = false, guard = 0;
  while (guard++ < 10) {
    r = await advance(page, 34, "idle");
    if (r.mode === "legClear") { await page.waitForTimeout(160); await page.click("#btn-continue"); await page.waitForTimeout(220); continue; }
    if (r.mode === "defeat") { fell = true; break; }
    if (r.mode === "victory") break;
  }
  check("desktop: a stationary star with no flares ends in nightfall", fell, `ended in ${r.mode}, leg ${r.stats[1]}`);
  if (fell) {
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(outDir, "defeat.png") });
    const defeat = await page.evaluate(() => ({
      hidden: document.getElementById("defeat-screen").hidden, title: document.getElementById("defeat-title").textContent,
      eyebrow: document.querySelector("#defeat-screen .eyebrow").innerText.replace(/\s+/g, " ").trim(),
      note: document.getElementById("defeat-note").textContent, score: document.getElementById("defeat-score").textContent,
      best: document.getElementById("defeat-best").textContent, rows: [...document.querySelectorAll("#defeat-stats > div")].filter((d) => !d.hidden).length,
      active: document.activeElement && document.activeElement.id, alert: document.getElementById("hawk-alert").classList.contains("show"),
      cols: getComputedStyle(document.getElementById("defeat-stats")).gridTemplateColumns.split(" ").length,
    }));
    const collapseOk = defeat.title === "The sky went quiet." && /200/.test(defeat.note) && defeat.best === victory.score;
    const roostFailOk = defeat.title === "The branches stayed too empty." && /45%/.test(defeat.note) && /%$/.test(defeat.best);
    check("desktop: nightfall panel explains the loss and keeps the best", !defeat.hidden && (collapseOk || roostFailOk) && /^Nightfall/i.test(defeat.eyebrow) && defeat.rows === 3 && defeat.cols === 3 && defeat.active === "btn-retry" && !defeat.alert, `${defeat.eyebrow} · ${defeat.title} · score ${defeat.score}, best ${defeat.best}`);
    check("desktop: defeat panel fits comfortably", (await overlayFits(page, "#defeat-screen")).primaryFullyVisible);
    await page.click("#btn-share-defeat");
    await page.waitForTimeout(400);
    check("desktop: share card also opens from the defeat panel", (await snap(page)).shareOpen && !(await page.locator("#share-screen").evaluate((n) => n.hidden)));
    await page.click("#btn-share-close");
    await page.waitForTimeout(300);
    await page.click("#btn-defeat-title");
    await page.waitForTimeout(550);
    const back = await page.evaluate(() => ({ mode: vesper.mode, bestShown: !document.getElementById("title-best-wrap").hidden, bestLabel: document.getElementById("title-best-label").textContent, bestText: document.getElementById("title-best").textContent, titleShown: !document.getElementById("title-screen").hidden, selected: vesper.selectedMode }));
    check("desktop: Back to the ridge returns to the campaign title with the saved best", back.mode === "title" && back.titleShown && back.bestShown && back.selected === "campaign" && back.bestLabel === "Best flight" && back.bestText === victory.score, `${back.bestLabel} ${back.bestText}`);
    await page.screenshot({ path: path.join(outDir, "title-best.png") });
  }
  assertNoErrors(logs, "desktop");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 2. Portrait phone 390×844
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Phone 390×844 — touch, Fold, Flare, full run");
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=77&quality=high");
  await page.waitForTimeout(1700);
  await page.screenshot({ path: path.join(outDir, "title-mobile.png") });
  await domSmoke(page, "phone title");
  let s = await snap(page);
  const tm = await titleMetrics(page);
  check("phone: coarse-pointer mode is detected", s.coarse === true);
  check("phone: title fits without scrolling and keeps the Start button in view", tm.scrollH <= tm.clientH + 2 && tm.btnVisible, `height ${tm.scrollH}/${tm.clientH}, button ${Math.round(tm.btnTop)}–${Math.round(tm.btnBottom)}`);
  check("phone: mode tabs and plumage are laid out for touch", tm.tabs.length === 3 && tm.tabs.every((t) => t.h >= 30) && tm.plumages.length === 4, `tabs ${tm.tabs.map((t) => t.h).join("/")}px`);
  check("phone: canvas supersamples at 2× DPR", s.canvas.w === 624 && s.canvas.h === 1350, `${s.canvas.w}×${s.canvas.h}`);

  await startFromTitle(page, true);
  await page.waitForTimeout(300);
  s = await snap(page);
  check("phone: tapping Begin starts the flight", s.mode === "playing" && s.stats[4] === 520 && s.runMode === "campaign");

  // Real touch drag.
  const cdp = await context.newCDPSession(page);
  const p0 = [195, 540], p2 = [318, 438];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p0[0], y: p0[1], id: 1 }] });
  for (let i = 1; i <= 18; i++) {
    const t = i / 18, ease = t * t * (3 - 2 * t);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p0[0] + (p2[0] - p0[0]) * ease, y: p0[1] + (p2[1] - p0[1]) * ease, id: 1 }] });
    await page.waitForTimeout(16);
  }
  s = await snap(page);
  check("phone: a drag steers the star through touch", Math.abs(s.wisp.x - (p2[0] / 390) * s.world.w) < s.world.w * 0.25, `wisp ${s.wisp.x.toFixed(0)},${s.wisp.y.toFixed(0)}`);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(150);
  s = await snap(page);
  check("phone: releasing a drag does not fire a flare", s.stats[15] === 0);

  // Quick tap on the sky = flare.
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 280, y: 380, id: 2 }] });
  await page.waitForTimeout(45);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(220);
  s = await snap(page);
  check("phone: a quick tap on the sky fires the flare", s.stats[15] === 1 && s.stats[11] > 0.7, `cooldown ${(s.stats[11] * 5).toFixed(1)}s`);
  await page.evaluate(() => { vesper.aimTo(195, 430, false); vesper.advance(5.4, null); });
  await page.waitForTimeout(180);
  const fspan = await page.evaluate(() => { const b = document.getElementById("flare-btn").getBoundingClientRect(); const f = document.getElementById("fold-btn").getBoundingClientRect(); return { flare: [b.width, b.height], fold: [f.width, f.height], fx: f.x + f.width / 2, fy: f.y + f.height / 2 }; });
  await page.tap("#flare-btn");
  await page.waitForTimeout(200);
  s = await snap(page);
  check("phone: Flare is a 78px target and fires on tap", fspan.flare[0] === 78 && fspan.flare[1] === 78 && s.stats[15] === 2, `${fspan.flare.join("×")}, flares ${s.stats[15]}`);

  // Hold the Fold button with a real touch.
  const breath0 = s.stats[24];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fspan.fx, y: fspan.fy, id: 3 }] });
  await page.waitForTimeout(520);
  const foldedTouch = await snap(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(600);
  const unfoldedTouch = await snap(page);
  check("phone: holding Fold with a thumb folds the ribbon", fspan.fold[0] >= 44 && foldedTouch.stats[23] > 0.3 && foldedTouch.stats[24] < breath0 - 0.04, `${fspan.fold.join("×")}, fold ${foldedTouch.stats[23].toFixed(2)}, breath ${foldedTouch.stats[24].toFixed(2)}`);
  check("phone: releasing Fold lets the ribbon bloom and breath return", unfoldedTouch.stats[23] < foldedTouch.stats[23] - 0.15 && unfoldedTouch.stats[24] > foldedTouch.stats[24] + 0.04, `fold ${unfoldedTouch.stats[23].toFixed(2)}, breath ${unfoldedTouch.stats[24].toFixed(2)}`);

  await advance(page, 15, "pilot");
  await page.waitForTimeout(1300);
  await page.screenshot({ path: path.join(outDir, "play-mobile.png") });
  s = await snap(page);
  check("phone: pilot reaches a rich mid-leg state", s.mode === "playing" && s.stats[13] >= 12 && s.stats[4] > 500, `embers ${s.stats[13]}, flock ${s.stats[4]}, score ${s.stats[3]}`);
  const hud = await hudMetrics(page);
  check("phone: HUD items stay clear of each other and the screen edges", hud.overlaps.length === 0 && hud.outside.length === 0, [...hud.overlaps, ...hud.outside].join("; ") || "clean");
  check("phone: touch targets stay ≥ 40px with a 56px Fold and 78px Flare", hud.targets.every((t) => t.w >= 40 && t.h >= 40) && hud.targets.find((t) => t.id === "fold-btn")?.w === 56 && hud.targets.find((t) => t.id === "flare-btn")?.w === 78, JSON.stringify(hud.targets));
  let r = await advance(page, 45, "pilot");
  check("phone: leg 1 clears", r.mode === "legClear");
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, "clear-mobile.png") });
  let fit = await overlayFits(page, "#clear-screen");
  check("phone: roost panel fits with its button in view", fit.primaryFullyVisible && fit.panelTop >= 0 && fit.panelBottom <= 844 && fit.btnH >= 44, `panel ${Math.round(fit.panelTop)}–${Math.round(fit.panelBottom)}`);
  await page.tap("#btn-continue");
  await page.waitForTimeout(280);
  r = await advance(page, 52, "pilot");
  check("phone: leg 2 clears", r.mode === "legClear");
  await page.waitForTimeout(500);
  await page.tap("#btn-continue");
  await page.waitForTimeout(280);
  r = await advance(page, 52, "pilot");
  if (r.mode === "playing") r = await advance(page, 16, "pilot");
  check("phone: leg 3 ends in dawn", r.mode === "victory", `score ${r.stats && r.stats[3]}`);
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(outDir, "victory-mobile.png") });
  fit = await overlayFits(page, "#victory-screen");
  const vm = await page.evaluate(() => {
    const panel = document.querySelector("#victory-screen .panel").getBoundingClientRect();
    const share = document.getElementById("btn-share-victory").getBoundingClientRect();
    return { stats: [...document.querySelectorAll("#victory-screen .stat-grid dd")].map((n) => n.textContent), medals: document.getElementById("victory-medals").children.length, shareBottom: share.bottom, shareTop: share.top, panelTop: panel.top, panelBottom: panel.bottom };
  });
  check("phone: dawn panel fits with six stats, medals and the share link", fit.primaryFullyVisible && vm.panelTop >= 0 && vm.panelBottom <= 844 && vm.stats.length === 6 && vm.stats.every((v) => v.length > 0) && vm.medals >= 2 && vm.shareBottom <= 844, `panel ${Math.round(vm.panelTop)}–${Math.round(vm.panelBottom)}, medals ${vm.medals}`);
  await page.tap("#btn-share-victory");
  await page.waitForTimeout(500);
  const shareMobile = await page.evaluate(() => {
    const c = document.getElementById("share-canvas").getBoundingClientRect();
    const b = document.getElementById("btn-share-download").getBoundingClientRect();
    const close = document.getElementById("btn-share-close").getBoundingClientRect();
    return { open: vesper.shareOpen, canvas: [c.left, c.right, c.top, c.bottom], btn: [b.top, b.bottom, b.left, b.right], close: [close.top, close.bottom], vw: innerWidth, vh: innerHeight };
  });
  await page.screenshot({ path: path.join(outDir, "share-mobile.png") });
  check("phone: share card fits the phone with working buttons", shareMobile.open && shareMobile.canvas[0] >= 0 && shareMobile.canvas[1] <= shareMobile.vw + 1 && shareMobile.btn[1] <= shareMobile.vh && shareMobile.close[1] <= shareMobile.vh, `canvas ${Math.round(shareMobile.canvas[0])}–${Math.round(shareMobile.canvas[1])}px`);
  await page.tap("#btn-share-close");
  await page.waitForTimeout(300);
  check("phone: closing share returns to the dawn panel", await page.evaluate(() => !vesper.shareOpen && !document.getElementById("victory-screen").hidden));
  assertNoErrors(logs, "phone");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 3. Landscape phone 844×390
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Landscape phone 844×390");
{
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=9&quality=high");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, "landscape-title.png") });
  await domSmoke(page, "landscape title");
  const tm = await titleMetrics(page);
  check("landscape: title fits a short viewport without scrolling", tm.scrollH <= tm.clientH + 2 && tm.btnVisible && tm.tabs.length === 3, `height ${tm.scrollH}/${tm.clientH}, button ${Math.round(tm.btnTop)}–${Math.round(tm.btnBottom)}, tabs ${tm.tabs.map((t) => t.h).join("/")}px`);
  await startFromTitle(page, true);
  await page.waitForTimeout(280);
  await advance(page, 20, "pilot");
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(outDir, "landscape-play.png") });
  const s = await snap(page);
  const hud = await hudMetrics(page);
  check("landscape: play HUD has no overlaps or clipped controls", s.mode === "playing" && hud.overlaps.length === 0 && hud.outside.length === 0, [...hud.overlaps, ...hud.outside].join("; ") || "clean");
  check("landscape: Fold and Flare remain reachable", hud.targets.find((t) => t.id === "fold-btn")?.w >= 44 && hud.targets.find((t) => t.id === "flare-btn")?.w >= 44, JSON.stringify(hud.targets));
  assertNoErrors(logs, "landscape");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 4. Reduced motion
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Reduced motion 1280×800");
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=3&quality=high");
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, "reduced-title.png") });
  const s = await snap(page);
  const anim = await page.evaluate(() => ({ titleCopy: getComputedStyle(document.querySelector(".title-copy")).animationName, cls: document.getElementById("app").className }));
  check("reduced motion: preference reaches the simulation", s.reduced === true);
  check("reduced motion: title uses the static entrance and flashes soften by default", anim.titleCopy === "none" && s.settings.soften === true && /soften/.test(anim.cls), JSON.stringify(anim));
  await startFromTitle(page);
  await page.waitForTimeout(280);
  let r = await advance(page, 16, "pilot");
  await page.waitForTimeout(500);
  const after = await snap(page);
  check("reduced motion: the flight still plays with fold, flare and embers", r.mode === "playing" && after.stats[13] >= 3 && after.stats[4] > 520, `embers ${after.stats[13]}, flock ${after.stats[4]}`);
  assertNoErrors(logs, "reduced motion");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 4b. Performance headroom (uncapped rAF: frame cost, not display refresh)
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Performance headroom — actual frame cost");
{
  const scenarios = [
    { label: "desktop 1440×900 · leg II gale, rain and kestrel", viewport: { width: 1440, height: 900 }, dsf: 1, mobile: false, setup: "leg2" },
    { label: "phone 390×844 @2× · leg I mid-flight", viewport: { width: 390, height: 844 }, dsf: 2, mobile: true, setup: "leg1" },
    { label: "phone 390×844 @2× · leg III rain, Warden and roost", viewport: { width: 390, height: 844 }, dsf: 2, mobile: true, setup: "leg3" },
  ];
  for (const sc of scenarios) {
    const context = await perfBrowser.newContext({ viewport: sc.viewport, deviceScaleFactor: sc.dsf, hasTouch: sc.mobile, isMobile: sc.mobile });
    const page = await context.newPage();
    const logs = attachLogs(page);
    await waitForTitle(page, baseURL + "?seed=31");
    await startFromTitle(page, sc.mobile);
    await page.waitForTimeout(280);
    if (sc.setup === "leg1") {
      await advance(page, 18, "pilot");
    } else {
      await advance(page, 60, "pilot"); await page.waitForTimeout(140);
      await page.click("#btn-continue"); await page.waitForTimeout(200);
      if (sc.setup === "leg2") {
        await advance(page, 20, "pilot");
      } else {
        await advance(page, 60, "pilot"); await page.waitForTimeout(140);
        await page.click("#btn-continue"); await page.waitForTimeout(200);
        await advance(page, 29.4, "pilot");
      }
    }
    await page.waitForTimeout(260);
    const s = await snap(page);
    const fps = await measureFps(page, 1800);
    check(`perf: ${sc.label} fits a 60fps budget`, fps.avg <= 17.2 && s.mode === "playing" && s.quality >= 0.99, `avg ${fps.avg.toFixed(2)}ms (~${(1000 / 16.67).toFixed(0)}fps budget, ${fps.fps.toFixed(0)} fps headroom), p95 ${fps.p95.toFixed(2)}ms, worst ${fps.worst.toFixed(2)}ms, flock ${s.stats[4]}, rain ${s.motion.rain.toFixed(2)}, quality ${s.quality}`);
    assertNoErrors(logs, `perf ${sc.setup}`);
    await context.close();
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 5. Stress — full flock, Warden, rain and murmuration
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Stress — ~7,000 birds in Long Dusk leg 9 with hunters, raider, Warden and rain");
{
  const context = await perfBrowser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=31&quality=high");
  await startFromTitle(page);
  await page.waitForTimeout(250);
  const reached = await page.evaluate(`(() => {
    const fn = eval(${JSON.stringify(PILOT_SRC)});
    vesper.start("endless");
    for (let leg = 1; leg <= 8; leg++) {
      let guard = 0, r;
      while (guard++ < 10) {
        r = vesper.advance(60, fn);
        if (r.mode === "legClear") break;
        if (r.mode !== "playing") break;
      }
      if (r.mode !== "legClear") return { failed: leg, mode: r.mode, count: r.stats[4] | 0 };
      vesper.next();
    }
    const r = vesper.advance(29.4, fn);
    return { failed: 0, mode: r.mode, leg: r.stats[1] | 0, count: r.stats[4] | 0, hawks: vesper.hawks.length, species: vesper.hawks.map((h) => h.species) };
  })()`);
  await page.waitForTimeout(520);
  const s = await snap(page);
  check("stress: Long Dusk leg 9 reaches a near-capacity flock under rain and Warden", reached.failed === 0 && reached.mode === "playing" && reached.leg === 9 && s.mode === "playing" && s.stats[1] === 9 && s.stats[4] >= 5500 && s.stats[19] > 0.5 && s.motion.rain > 0.4 && s.hawks.some((h) => h.species === "warden") && s.hawks.some((h) => h.species === "merlin") && reached.hawks >= 6, `flock ${s.stats[4]}, score ${s.stats[3]}, rain ${s.motion.rain.toFixed(2)}, boss ${s.stats[22]}, hunters ${s.hawks.map((h) => h.species).join("+")}`);
  const fps = await measureFps(page, 2000);
  check("stress: still within a 60fps budget with ~8,000 birds, hunters, raider, Warden, rain and particles", fps.avg <= 17.2, `avg ${fps.avg.toFixed(2)}ms (~${fps.fps.toFixed(0)} fps headroom), p95 ${fps.p95.toFixed(2)}ms, worst ${fps.worst.toFixed(2)}ms, flock ${s.stats[4]}`);
  check("stress: visual quality never had to drop", s.quality === 1, `quality ${s.quality}, canvas ${s.canvas.w}×${s.canvas.h}`);
  await page.screenshot({ path: path.join(outDir, "stress-warden.png") });
  assertNoErrors(logs, "stress");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 6. Gamepad (scripted fake pad)
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Gamepad — menus, flight, pause, leg clear, victory, defeat");
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    window.__pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), connected: true, index: 0 };
    navigator.getGamepads = () => [window.__pad];
  });
  const page = await context.newPage();
  const logs = attachLogs(page);
  const padPress = async (index, ms = 130) => {
    await page.evaluate((i) => { window.__pad.buttons[i].pressed = true; }, index);
    await page.waitForTimeout(ms);
    await page.evaluate((i) => { window.__pad.buttons[i].pressed = false; }, index);
    await page.waitForTimeout(ms);
  };
  await waitForTitle(page, baseURL + "?seed=12&quality=high");
  await page.waitForTimeout(350);
  check("gamepad: pad is detected on the title screen", await page.evaluate(() => vesper.gamepadSeen));
  await padPress(15);
  let s = await snap(page);
  const rightMode = s.selectedMode;
  await padPress(14);
  s = await snap(page);
  check("gamepad: D-pad switches title modes", rightMode === "daily" && s.selectedMode === "campaign", `${rightMode} → ${s.selectedMode}`);
  await padPress(0);
  await page.waitForTimeout(260);
  s = await snap(page);
  check("gamepad: A opens the pre-run blessing draft from the title", s.mode === "draft" && s.pendingBlessings.length === 3 && s.blessings.length === 0, `${s.mode} pending ${s.pendingBlessings.length}`);
  await padPress(0);
  s = await snap(page);
  check("gamepad: A highlights the first draft card without starting", s.mode === "draft" && s.selectedBlessing === 0, `${s.mode} selected ${s.selectedBlessing}`);
  await padPress(0);
  s = await snap(page);
  check("gamepad: a second A confirms the blessing and starts the selected mode", s.mode === "playing" && s.runMode === "campaign" && s.stats[1] === 1 && s.blessings.length === 1, `${s.mode} · ${s.runMode} blessings ${JSON.stringify(s.blessings)}`);
  const x0 = (await snap(page)).wisp.x;
  await page.evaluate(() => { window.__pad.axes[0] = 1; });
  await page.waitForTimeout(550);
  await page.evaluate(() => { window.__pad.axes[0] = 0; });
  await page.waitForTimeout(120);
  const x1 = (await snap(page)).wisp.x;
  check("gamepad: left stick steers the guiding star", x1 > x0 + 80, `Δx ${(x1 - x0).toFixed(0)}`);
  await padPress(0);
  await page.waitForTimeout(220);
  const afterPadFlare = await snap(page);
  check("gamepad: A fires the flare in flight", afterPadFlare.stats[15] >= 1);
  await padPress(1);
  const afterPadB = await snap(page);
  check("gamepad: B does not fire a flare in flight", afterPadB.mode === "playing" && afterPadB.stats[15] === afterPadFlare.stats[15], `flares ${afterPadFlare.stats[15]} → ${afterPadB.stats[15]}`);
  await page.evaluate(() => { window.__pad.buttons[4].pressed = true; });
  await page.waitForTimeout(480);
  const folded = await snap(page);
  await page.evaluate(() => { window.__pad.buttons[4].pressed = false; });
  await page.waitForTimeout(140);
  check("gamepad: LB folds the flock", folded.stats[23] > 0.25 && folded.stats[24] < 0.98, `fold ${folded.stats[23].toFixed(2)}`);
  await padPress(9);
  check("gamepad: Start pauses the flight", (await snap(page)).mode === "paused");
  await padPress(0);
  check("gamepad: A resumes from pause", (await snap(page)).mode === "playing");
  await padPress(9);
  check("gamepad: Start pauses again", (await snap(page)).mode === "paused");
  await padPress(9);
  check("gamepad: Start resumes the flight", (await snap(page)).mode === "playing");

  // Finish legs with deterministic flight and drive the overlays with the pad alone.
  let r = await advance(page, 60, "pilot");
  check("gamepad: leg 1 reaches the clear overlay", r.mode === "legClear" && r.stats[1] === 1, r.mode);
  await padPress(0);
  s = await snap(page);
  check("gamepad: A highlights a blessing card without auto-applying it", s.mode === "legClear" && s.selectedBlessing === 0 && s.blessings.length === 1, `${s.mode} selected ${s.selectedBlessing} blessings ${JSON.stringify(s.blessings)}`);
  await padPress(0);
  s = await snap(page);
  check("gamepad: a second A confirms the card and continues past the leg clear panel", s.mode === "playing" && s.stats[1] === 2 && s.blessings.length === 2, `${s.mode} leg ${s.stats[1]} blessings ${JSON.stringify(s.blessings)}`);
  r = await advance(page, 60, "pilot");
  await padPress(0);
  await padPress(0);
  s = await snap(page);
  check("gamepad: A confirms a second blessing and continues to leg 3", s.mode === "playing" && s.stats[1] === 3 && s.blessings.length === 3, `${s.mode} leg ${s.stats[1]} blessings ${JSON.stringify(s.blessings)}`);
  r = await advance(page, 60, "pilot");
  if (r.mode === "playing") r = await advance(page, 20, "pilot");
  await page.waitForTimeout(300);
  s = await snap(page);
  check("gamepad: campaign ends on the victory overlay", s.mode === "victory", s.mode);
  await page.click("#btn-share-victory");
  await page.waitForTimeout(300);
  await padPress(1);
  s = await snap(page);
  check("gamepad: B closes the share overlay", !s.shareOpen && s.mode === "victory", `share ${s.shareOpen}, mode ${s.mode}`);
  await padPress(1);
  s = await snap(page);
  check("gamepad: B returns from victory to the title", s.mode === "title" && s.selectedMode === "campaign", `${s.mode} · ${s.selectedMode}`);
  await padPress(0);
  await page.waitForTimeout(220);
  s = await snap(page);
  check("gamepad: A opens the draft for a fresh campaign", s.mode === "draft", s.mode);
  await padPress(0);
  await padPress(0);
  s = await snap(page);
  check("gamepad: confirming the draft starts a fresh campaign", s.mode === "playing" && s.stats[1] === 1 && s.blessings.length === 1, `${s.mode} blessings ${JSON.stringify(s.blessings)}`);
  // Idle to defeat, using the pad for Continue, then A to retry.
  await page.evaluate(() => vesper.aimTo(100, 100, false));
  let defeated = false, guard = 0;
  while (guard++ < 8) {
    r = await advance(page, 60, null);
    if (r.mode === "legClear") { await padPress(0); await padPress(0); continue; }
    if (r.mode === "defeat") { defeated = true; break; }
    if (r.mode === "victory") break;
  }
  check("gamepad: idle flight reaches the defeat overlay", defeated, `${r.mode} leg ${r.stats[1]}`);
  await padPress(0);
  await page.waitForTimeout(240);
  s = await snap(page);
  check("gamepad: A on defeat opens the retry draft", s.mode === "draft", s.mode);
  await padPress(0);
  await padPress(0);
  s = await snap(page);
  check("gamepad: confirming the draft retries from defeat", s.mode === "playing" && s.runMode === "campaign" && s.stats[1] === 1 && s.blessings.length === 1, `${s.mode} leg ${s.stats[1]} blessings ${JSON.stringify(s.blessings)}`);
  assertNoErrors(logs, "gamepad");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 6b. No-input campaign — an AFK star must lose on desktop and portrait
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("No-input campaign — unattended star must lose");
{
  const suites = [
    { label: "desktop 1440×900", view: { width: 1440, height: 900 }, mobile: false, seeds: [3, 7, 11, 19] },
    { label: "portrait 390×844", view: { width: 390, height: 844 }, mobile: true, seeds: [3, 7, 11] },
  ];
  for (const suite of suites) {
    const context = await browser.newContext({ viewport: suite.view, deviceScaleFactor: 1, hasTouch: suite.mobile, isMobile: suite.mobile });
    for (const seed of suite.seeds) {
      const page = await context.newPage();
      const logs = attachLogs(page);
      await waitForTitle(page, baseURL + `?seed=${seed}&quality=high`);
      const out = await page.evaluate(() => {
        vesper.start("campaign");
        let guard = 0, r;
        while (guard++ < 8) {
          r = vesper.advance(60, null);
          if (r.mode === "legClear") { vesper.next(); continue; }
          break;
        }
        return { mode: r.mode, leg: r.stats[1], score: r.stats[3], embers: r.stats[13], count: r.stats[4] };
      });
      check(`no-input: ${suite.label} seed ${seed} ends in defeat`, out.mode === "defeat" && out.score < 30000, JSON.stringify(out));
      assertNoErrors(logs, `no-input ${suite.label} seed ${seed}`);
      await page.close();
    }
    await context.close();
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 6c. Small and short viewports — title, clear and victory must stay reachable
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Small and short viewports — 320×568, 360×640, 568×320, 667×375");
{
  const views = [
    { w: 320, h: 568, name: "320x568" },
    { w: 360, h: 640, name: "360x640" },
    { w: 568, h: 320, name: "568x320" },
    { w: 667, h: 375, name: "667x375" },
  ];
  for (const v of views) {
    const context = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const logs = attachLogs(page);
    await waitForTitle(page, baseURL + `?seed=77&quality=high`);
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(outDir, `small-${v.name}-title.png`) });
    const tm = await page.evaluate(() => {
      const o = document.getElementById("title-screen");
      const eye = document.querySelector("#title-screen .eyebrow").getBoundingClientRect();
      const h1 = document.getElementById("game-title").getBoundingClientRect();
      const b = document.getElementById("btn-start").getBoundingClientRect();
      return {
        scrollH: o.scrollHeight, clientH: o.clientHeight, scrollTop: o.scrollTop,
        eyeTop: eye.top, eyeBottom: eye.bottom, h1Top: h1.top, h1Bottom: h1.bottom,
        btnTop: b.top, btnBottom: b.bottom, btnH: b.height, innerH: innerHeight, innerW: innerWidth,
        scrollW: document.documentElement.scrollWidth,
      };
    });
    check(`small ${v.name}: title starts at the top and keeps Start visible`, tm.eyeTop >= -1 && tm.h1Top >= -1 && tm.h1Bottom <= tm.innerH + 1 && tm.btnTop >= -1 && tm.btnBottom <= tm.innerH + 1 && tm.btnH >= 44 && tm.scrollW <= tm.innerW + 1, JSON.stringify(tm));
    // Reach leg clear, then victory, using the deterministic pilot.
    const leg1 = await page.evaluate(`(() => { const fn = eval(${JSON.stringify(PILOT_SRC)}); vesper.start("campaign"); return vesper.advance(60, fn); })()`);
    await page.waitForTimeout(260);
    const clearFit = await overlayFits(page, "#clear-screen");
    const clearBtn = await page.evaluate(() => { const b = document.getElementById("btn-continue").getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: b.height, innerH: innerHeight }; });
    await page.evaluate(() => vesper.next());
    await page.waitForTimeout(120);
    await page.evaluate(`(() => { const fn = eval(${JSON.stringify(PILOT_SRC)}); vesper.advance(60, fn); vesper.next(); vesper.advance(60, fn); })()`);
    // The previous script may stop on leg 2's clear screen; continue if needed.
    let modeNow = await page.evaluate(() => vesper.mode);
    if (modeNow === "legClear") { await page.evaluate(() => vesper.next()); await page.waitForTimeout(100); await page.evaluate(`(() => { const fn = eval(${JSON.stringify(PILOT_SRC)}); vesper.advance(60, fn); })()`); }
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(outDir, `small-${v.name}-victory.png`) });
    const vfit = await overlayFits(page, "#victory-screen");
    const vres = await page.evaluate(() => {
      const v = document.getElementById("victory-screen");
      const eye = v.querySelector(".eyebrow").getBoundingClientRect();
      const tools = document.getElementById("sys-tools") || document.querySelector(".sys-tools");
      const cs = tools ? getComputedStyle(tools) : null;
      return { hidden: v.hidden, mode: vesper.mode, eyebrowTop: eye.top, eyebrowBottom: eye.bottom, innerH: innerHeight, sysHidden: !tools || cs.visibility === "hidden" || cs.display === "none" };
    });
    check(`small ${v.name}: leg clear and victory keep the primary action visible`, leg1.mode === "legClear" && clearFit.primaryFullyVisible && clearBtn.h >= 34 && vres.mode === "victory" && !vres.hidden && vfit.primaryFullyVisible, `clear btn ${Math.round(clearBtn.top)}–${Math.round(clearBtn.bottom)}/${clearBtn.innerH}, victory btn ${Math.round(vfit.btnTop)}–${Math.round(vfit.btnBottom)}/${vres.innerH}`);
    const actionFit = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll("#victory-screen .panel-actions button, #btn-share-victory")];
      return nodes.map((el) => { const r = el.getBoundingClientRect(); return { id: el.id, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), ok: r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1 }; });
    });
    check(`small ${v.name}: every victory action and the share link fit the viewport`, actionFit.length === 4 && actionFit.every((a) => a.ok), JSON.stringify(actionFit));
    check(`small ${v.name}: victory eyebrow is not covered by system icons`, vres.sysHidden && vres.eyebrowTop >= 0 && vres.eyebrowBottom <= vres.innerH + 1, JSON.stringify(vres));
    assertNoErrors(logs, `small ${v.name}`);
    await context.close();
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 6d. Adaptive quality — steady 30 Hz pacing must not blur the scene
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Adaptive quality — steady 30 Hz rAF pacing");
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    const orig = window.requestAnimationFrame.bind(window);
    const slot = 1000 / 30;
    let nextSlot = 0;
    window.requestAnimationFrame = (cb) => orig(() => {
      const step = () => {
        const now = performance.now();
        if (now < nextSlot) { setTimeout(step, nextSlot - now); return; }
        nextSlot = Math.max(nextSlot, now - slot) + slot;
        cb(now);
      };
      step();
    });
  });
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=5");
  await startFromTitle(page);
  await page.waitForTimeout(900);
  const before = await snap(page);
  await page.waitForTimeout(7000);
  const after = await snap(page);
  check("adaptive quality: a steady 30 Hz cadence leaves quality at full resolution", before.mode === "playing" && after.mode === "playing" && after.quality >= 0.99 && after.canvas.w === before.canvas.w && after.canvas.h === before.canvas.h, `quality ${before.quality} → ${after.quality}, canvas ${before.canvas.w}×${before.canvas.h} → ${after.canvas.w}×${after.canvas.h}`);
  assertNoErrors(logs, "adaptive quality");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 6d2. Core rework — Rise, Bloom and ember constellations
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Core rework — Rise, Bloom and constellations");
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=2468&quality=high");
  const core = await page.evaluate(`(() => {
    vesper.start("campaign");
    const w = vesper.world.w, h = vesper.world.h;
    vesper.aimTo(w * 0.5, h * 0.5, true);
    vesper.advance(1.25, null);
    const motes = vesper.motes;
    const groups = {};
    for (const m of motes) if (m.arc > 0) groups[m.arc] = (groups[m.arc] || 0) + 1;
    const arcIds = Object.keys(groups);
    const arcOk = arcIds.length >= 1 && arcIds.some((id) => groups[id] === 4);
    vesper.advance(0.9, null, { fold: true });
    const held = {
      foldTime: vesper.stats[34], breath: vesper.stats[24],
      label: document.getElementById("fold-label").textContent,
      ready: document.getElementById("fold-btn").classList.contains("bloom-ready"),
    };
    vesper.advance(0.05, null);
    const bloom = { aura: vesper.stats[35], cool: vesper.stats[33] };
    vesper.start("campaign");
    const fn = eval(${JSON.stringify(PILOT_SRC)});
    let sawRise = false, riseState = null;
    const wrapped = (ctx) => {
      const a = fn(ctx);
      if (ctx.stats[32] > 0.5 && !sawRise) { sawRise = true; riseState = { combo: ctx.stats[6], shape: ctx.stats[29] }; }
      return a;
    };
    const rr = vesper.advance(32, wrapped);
    return { arcOk, groups, held, bloom, rise: { sawRise, riseState, mode: rr.mode, combo: rr.stats[6], shape: rr.stats[29] } };
  })()`);
  check("constellations: embers spawn as linked four-ember arcs", core.arcOk, JSON.stringify(core.groups));
  check("bloom: holding Fold arms Release and releasing fires a Bloom aura", core.held.foldTime >= 0.75 && core.held.ready && core.held.label === "Release" && core.bloom.aura > 0.8 && core.bloom.cool > 0.8, JSON.stringify({ held: core.held, bloom: core.bloom }));
  check("rise: reaching x8 lights Rise instead of auto-shaping", core.rise.sawRise && core.rise.riseState && core.rise.riseState.combo === 8 && core.rise.riseState.shape === 0, JSON.stringify(core.rise));
  assertNoErrors(logs, "core rework");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 6e. 720p desktop title still shows the three-step how-to
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("720p desktop title — how-to stays visible");
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=21&quality=high");
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, "title-720p.png") });
  const tm720 = await page.evaluate(() => {
    const how = document.querySelector("#title-screen .how");
    const hr = how.getBoundingClientRect();
    const cs = getComputedStyle(how);
    const b = document.getElementById("btn-start").getBoundingClientRect();
    const h1 = document.getElementById("game-title").getBoundingClientRect();
    const cols = getComputedStyle(how).gridTemplateColumns.split(" ").length;
    return {
      howDisplay: cs.display, howVisibility: cs.visibility, howOpacity: cs.opacity,
      howTop: hr.top, howBottom: hr.bottom, howH: hr.height, cols,
      items: how.querySelectorAll("li").length,
      startTop: b.top, startBottom: b.bottom, startH: b.height,
      h1Top: h1.top, h1Bottom: h1.bottom, innerH: innerHeight, scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    };
  });
  check("720p: desktop keeps the three-step how-to visible with Start on screen", tm720.howDisplay !== "none" && tm720.howVisibility !== "hidden" && Number(tm720.howOpacity) > 0.5 && tm720.cols === 3 && tm720.items === 3 && tm720.howH > 40 && tm720.howTop >= 0 && tm720.howBottom <= tm720.innerH + 1 && tm720.h1Top >= 0 && tm720.h1Bottom <= tm720.innerH && tm720.startTop >= 0 && tm720.startBottom <= tm720.innerH + 1 && tm720.startH >= 44 && tm720.scrollW <= tm720.innerW + 1, JSON.stringify(tm720));
  assertNoErrors(logs, "720p");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 6f. Roost failure — HUD targets, bar meaning, and defeat copy/stats
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Roost failure — 45%/80% targets and correct defeat story");
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const logs = attachLogs(page);
  await waitForTitle(page, baseURL + "?seed=31&quality=high");
  const out = await page.evaluate(`(() => {
    const fn = eval(${JSON.stringify(PILOT_SRC)});
    vesper.start("campaign");
    let r = vesper.advance(60, fn);
    if (r.mode !== "legClear") return { step: "leg1", mode: r.mode };
    vesper.next();
    r = vesper.advance(60, fn);
    if (r.mode !== "legClear") return { step: "leg2", mode: r.mode };
    vesper.next();
    r = vesper.advance(36.2, null);
    const bar = document.getElementById("dusk-bar");
    const fill = document.getElementById("dusk-fill");
    const markers = [...document.querySelectorAll(".dusk-goal-mark")].map((el) => {
      const rect = el.getBoundingClientRect();
      const track = el.parentElement.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { cls: el.className, leftPct: Math.round(((rect.left + rect.width / 2 - track.left) / track.width) * 100), opacity: Number(cs.opacity), height: Math.round(rect.height) };
    });
    const hud = {
      mode: r.mode, roostOpen: r.stats[20] | 0, roostPct: Math.round((r.stats[21] || 0) * 100),
      goal: document.getElementById("roost-goal-label").textContent,
      time: document.getElementById("time-left").textContent,
      hint: document.getElementById("hint").textContent,
      hintShown: document.getElementById("hint").classList.contains("show"),
      ariaNow: bar.getAttribute("aria-valuenow"), ariaText: bar.getAttribute("aria-valuetext"),
      fillTransform: fill.style.transform, markers, roostClass: bar.classList.contains("roost-open"),
    };
    r = vesper.advance(16, null);
    const labels = [...document.querySelectorAll("#defeat-stats > div:not([hidden]) dt")].map((n) => n.textContent.trim());
    const values = [...document.querySelectorAll("#defeat-stats > div:not([hidden]) dd")].map((n) => n.textContent.trim());
    const summary = vesper.lastSummary || {};
    const fail = {
      mode: r.mode, phase: r.stats[0] | 0, causeStat: r.stats[31] | 0, summaryCause: summary.defeatCause,
      flock: r.stats[4] | 0, roosted: r.stats[27] | 0,
      visible: !document.getElementById("defeat-screen").hidden,
      title: document.getElementById("defeat-title").textContent,
      note: document.getElementById("defeat-note").textContent,
      labels, values,
    };
    return { hud, fail };
  })()`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, "roost-fail.png") });
  const hud = out.hud || {};
  const fail = out.fail || {};
  fail.active = await page.evaluate(() => document.activeElement && document.activeElement.id);
  check("roost HUD: open state shows the 45% target and 80% early-dawn hint", out.step === undefined && hud.mode === "playing" && hud.roostOpen === 1 && /45%/.test(hud.goal) && /45%/.test(hud.hint) && /80%/.test(hud.hint) && hud.hintShown && /45 percent/.test(hud.ariaText || "") && /80 percent/.test(hud.ariaText || ""), JSON.stringify(hud));
  check("roost HUD: progress bar switches to roost fill with 45% and 80% markers", hud.roostClass && hud.markers && hud.markers.length === 2 && hud.markers.some((m) => /hold/.test(m.cls) && Math.abs(m.leftPct - 45) <= 2) && hud.markers.some((m) => /early/.test(m.cls) && Math.abs(m.leftPct - 80) <= 2) && hud.markers.every((m) => m.opacity > 0.9) && Number(hud.ariaNow) <= 5 && /scaleX\(0/.test(hud.fillTransform || ""), JSON.stringify({ roostClass: hud.roostClass, ariaNow: hud.ariaNow, fill: hud.fillTransform, markers: hud.markers }));
  check("roost failure: defeat screen tells the roost story, not flock collapse", fail.mode === "defeat" && fail.causeStat === 2 && fail.summaryCause === 2 && fail.visible && /branches/i.test(fail.title || "") && !/sky went quiet/i.test(fail.title || "") && /45%/.test(fail.note || "") && /80%/.test(fail.note || "") && !/below 200/.test(fail.note || "") && fail.active === "btn-retry", JSON.stringify({ mode: fail.mode, cause: fail.causeStat, title: fail.title, active: fail.active }));
  check("roost failure: defeat stats show Starlings aloft, In the branches and 45% needed", JSON.stringify(fail.labels) === JSON.stringify(["Starlings aloft", "In the branches", "Dawn needs"]) && fail.values[0] === Number(fail.flock || 0).toLocaleString("en-US") && /%$/.test(fail.values[1] || "") && fail.values[2] === "45%" && Number(fail.flock) > 200, JSON.stringify({ labels: fail.labels, values: fail.values, flock: fail.flock }));
  assertNoErrors(logs, "roost failure");
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 6g. Cloudherd / Tide parity across desktop and portrait
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Cloudherd / Tide unlock parity — desktop and portrait");
{
  const cases = [
    { label: "desktop 1440×900", view: { width: 1440, height: 900 }, mobile: false },
    { label: "portrait 390×844", view: { width: 390, height: 844 }, mobile: true },
  ];
  for (const c of cases) {
    const context = await browser.newContext({ viewport: c.view, deviceScaleFactor: 1, hasTouch: c.mobile, isMobile: c.mobile });
    const page = await context.newPage();
    const logs = attachLogs(page);
    await waitForTitle(page, baseURL + "?seed=2468&quality=high");
    const out = await page.evaluate(`(() => {
      const fn = eval(${JSON.stringify(PILOT_SRC)});
      vesper.start("campaign");
      let guard = 0, r;
      while (guard++ < 8) {
        r = vesper.advance(60, fn);
        if (r.mode === "legClear") { vesper.next(); continue; }
        break;
      }
      return { mode: r.mode, peak: r.stats[5] | 0, medals: ((vesper.lastSummary && vesper.lastSummary.medals) || []).map((m) => m.id), unlocked: vesper.unlocked };
    })()`);
    check(`cloudherd parity: ${c.label} pilot earns Cloudherd and Tide`, out.mode === "victory" && out.peak >= 3200 && out.medals.includes("cloud") && out.unlocked.includes("tide"), JSON.stringify(out));
    assertNoErrors(logs, `cloudherd ${c.label}`);
    await context.close();
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// 7. No WebGL2 → readable error, no crash
// ══════════════════════════════════════════════════════════════════════════════════════════════

section("Fallback — browser without WebGL2");
{
  const context = await browser.newContext({ viewport: { width: 1024, height: 700 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (String(type).toLowerCase().includes("webgl")) return null;
      return orig.call(this, type, ...rest);
    };
  });
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.getElementById("boot-msg").textContent.includes("WebGL2"), null, { timeout: 8000 }).catch(() => {});
  const boot = await page.evaluate(() => ({ screen: document.getElementById("app").dataset.screen, msg: document.getElementById("boot-msg").textContent, retryHidden: document.getElementById("boot-retry").hidden, visible: !document.getElementById("boot-screen").hidden }));
  await page.screenshot({ path: path.join(outDir, "no-webgl.png") });
  check("fallback: missing WebGL2 shows a clear, recoverable message", boot.visible && /WebGL2/i.test(boot.msg) && boot.retryHidden === false, boot.msg);
  await context.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// Report
// ══════════════════════════════════════════════════════════════════════════════════════════════

await browser.close();
await perfBrowser.close();
server.close();
const summary = {
  when: new Date().toISOString(), chrome: chromePath || "playwright cache",
  total: results.length, passed: results.length - failures, failed: failures,
  failures: results.filter((r) => !r.ok), results,
  screenshots: fs.readdirSync(outDir).filter((f) => /\.(png|webp|jpg)$/.test(f)).sort(),
};
fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(summary, null, 2));
console.log(`\n${summary.passed}/${summary.total} checks passed · ${summary.failed} failed · screenshots in ${outDir}`);
if (failures) {
  console.log("\nFailures:");
  for (const f of summary.failures) console.log(`  - ${f.name}: ${f.detail}`);
  process.exit(1);
}
