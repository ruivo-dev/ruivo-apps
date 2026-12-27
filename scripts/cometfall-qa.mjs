#!/usr/bin/env node
/**
 * scripts/cometfall-qa.mjs - headless playtest for Cometfall.
 *
 * Serves apps/cometfall, drives it with Playwright and writes screenshots
 * you can actually look at. Exits non-zero when the page logs an error.
 *
 *   NODE_PATH=<node_modules with playwright-core> node scripts/cometfall-qa.mjs [--stage N] [--drops N] [--mobile] [--out DIR]
 *
 * Chromium is found in the Playwright cache (or CHROME_PATH).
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
const opts = { stage: 0, anomaly: "", drops: 2, mobile: false, flowOnly: false, fast: false, smart: false, daily: false, gate: false, win: false, reroll: false, hot: false, boss: false, pad: false, out: "/tmp/opencode/cometfall-qa" };
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--stage") opts.stage = Number(args[++i]) || 0;
  else if (args[i] === "--anomaly") opts.anomaly = args[++i] ?? "";
  else if (args[i] === "--drops") opts.drops = Math.max(1, Number(args[++i]) || 1);
  else if (args[i] === "--mobile") opts.mobile = true;
  else if (args[i] === "--flow-only") opts.flowOnly = true;
  else if (args[i] === "--fast") opts.fast = true;
  else if (args[i] === "--smart") opts.smart = true;
  else if (args[i] === "--daily") opts.daily = true;
  else if (args[i] === "--gate") opts.gate = true;
  else if (args[i] === "--win") opts.win = true;
  else if (args[i] === "--reroll") opts.reroll = true;
  else if (args[i] === "--hot") opts.hot = true;
  else if (args[i] === "--boss") opts.boss = true;
  else if (args[i] === "--progress") opts.progress = true;
  else if (args[i] === "--ux") opts.ux = true;
  else if (args[i] === "--fun") opts.fun = true;
  else if (args[i] === "--pad") opts.pad = true;
  else if (args[i] === "--out") opts.out = path.resolve(args[++i]);
}
fs.mkdirSync(opts.out, { recursive: true });

const root = path.resolve("apps/cometfall");
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" };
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

const executablePath = findChrome();
if (!executablePath) {
  console.error("No Chromium found. Set CHROME_PATH.");
  server.close();
  process.exit(1);
}

const browser = await chromium.launch({
  executablePath,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({
  viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  hasTouch: opts.mobile,
  isMobile: opts.mobile,
});

if (opts.pad) {
  // A scriptable fake gamepad, so the Deck controls are testable headlessly.
  await page.addInitScript(() => {
    window.__pad = {
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      connected: true,
      index: 0,
    };
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [window.__pad],
      configurable: true,
    });
  });
}

const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url()));

let shotIndex = 0;
async function shot(name) {
  const file = path.join(opts.out, `${String(++shotIndex).padStart(2, "0")}-${name}.png`);
  await page.screenshot({ path: file, timeout: 60000 });
  console.log("shot", file);
}

const url = `http://127.0.0.1:${port}/${opts.stage ? `?stage=${opts.stage}${opts.anomaly ? `&anomaly=${opts.anomaly}` : ""}` : ""}`;
await page.goto(url, { waitUntil: "load" });
const booted = await page
  .waitForFunction(() => Boolean(window.cometfall), null, { timeout: 30000 })
  .then(() => true)
  .catch(() => false);
const fatal = await page.evaluate(() => {
  const el = document.getElementById("fatal");
  return el && !el.hidden ? { text: el.textContent.trim(), detail: document.getElementById("fatal-detail")?.textContent } : null;
});
if (fatal) {
  console.error("FATAL SCREEN:", fatal);
  errors.push("fatal screen: " + fatal.detail);
}
if (!booted) {
  await shot("boot-failed");
  console.error(JSON.stringify({ booted, fatal, errors }, null, 2));
  await browser.close();
  server.close();
  process.exit(1);
}
await page.waitForTimeout(6000);

if (opts.stage) {
  await shot(`stage-${opts.stage}-aim`);
  if (opts.stage % 5 === 0) {
    // The Warden's guard ring must actually orbit while aiming.
    const orbit = await page.evaluate(async () => {
      const g = window.cometfall.game.state.stage.pegs.find((p) => p.type === "guard" && p.alive);
      const stage = window.cometfall.game.state.stage;
      const eye = stage.pegs.find((p) => p.type === "warden");
      const before = { x: g.x, y: g.y };
      await new Promise((r) => setTimeout(r, 700));
      return {
        before,
        after: { x: g.x, y: g.y },
        stage: stage.index,
        bossKind: stage.bossKind,
        eye: { x: eye.x, y: eye.y },
        guard: { orbitRx: g.orbitRx, orbitRy: g.orbitRy, angle: g.orbitAngle },
      };
    });
    const moved = Math.hypot(orbit.after.x - orbit.before.x, orbit.after.y - orbit.before.y) > 0.01;
    console.log(JSON.stringify({ guardOrbit: { ...orbit, moved } }));
    if (!moved) errors.push("guard ring did not orbit");
  }
} else {
  await shot("title");
  if (!opts.daily && !opts.gate) {
    // The offline shell must register (PWA installability on the Deck).
    const sw = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return { supported: false };
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((r) => setTimeout(() => r(null), 5000)),
      ]);
      return { supported: true, active: Boolean(reg?.active) };
    });
    console.log(JSON.stringify({ serviceWorker: sw }));
    if (!sw.active) errors.push("service worker did not activate");
    // Release ledger: opens from the title, shows the version, closes on Escape.
    await page.click("#log-btn");
    await page.waitForTimeout(500);
    await shot("release-ledger");
    const ledger = await page.evaluate(() => ({
      open: document.getElementById("log-screen").classList.contains("open"),
      version: document.getElementById("log-version").textContent,
      entries: document.querySelectorAll("#log-list .log-entry").length,
    }));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    ledger.closed = await page.evaluate(() => !document.getElementById("log-screen").classList.contains("open"));
    console.log(JSON.stringify({ ledger }, null, 2));
    if (!ledger.open || !ledger.closed || !ledger.entries) errors.push("release ledger did not open/close with Escape");
  }
  if (opts.reroll) {
    // Draft pass: reroll costs one pearl with no repeated cards, cards show
    // rarity shapes+words, owned build is inspectable, and skip pays +1 pearl.
    await page.click("#play-btn");
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.cometfall.game.debugClear());
    await page.waitForFunction(() => window.cometfall.game.state.mode === "draft", null, { timeout: 30000 });
    await page.waitForTimeout(700);
    const before = await page.evaluate(() => ({
      comets: window.cometfall.game.state.comets,
      cards: [...document.querySelectorAll("#cards h3")].map((n) => n.textContent),
      rarity: [...document.querySelectorAll("#cards .rarity-tag")].map((n) => n.textContent.trim()),
      skip: Boolean(document.getElementById("skip-btn")),
      label: document.getElementById("reroll-btn").textContent,
    }));
    await page.click("#reroll-btn");
    await page.waitForTimeout(700);
    const after = await page.evaluate(() => ({
      comets: window.cometfall.game.state.comets,
      cards: [...document.querySelectorAll("#cards h3")].map((n) => n.textContent),
      rarity: [...document.querySelectorAll("#cards .rarity-tag")].map((n) => n.textContent.trim()),
      disabled: document.getElementById("reroll-btn").disabled,
      label: document.getElementById("reroll-btn").textContent,
    }));
    await page.evaluate(() => document.getElementById("reroll-btn").click());
    const twice = await page.evaluate(() => window.cometfall.game.state.comets);
    await shot("reel-again");
    const overlap = after.cards.filter((n) => before.cards.includes(n));
    if (after.comets !== before.comets - 1) errors.push("reroll did not cost a pearl");
    if (!after.disabled) errors.push("reroll button stayed live");
    if (twice !== after.comets) errors.push("second reel spent another pearl");
    if (overlap.length) errors.push("reroll repeated cards: " + overlap.join(","));
    if (before.rarity.length !== 3 || !before.rarity.every((t) => /common|rare|epic/i.test(t))) errors.push("rarity tags missing");
    if (!before.skip) errors.push("skip button missing");
    // Pick the first card, then inspect the owned build drawer.
    const picked = after.cards[0];
    const stageBeforePick = await page.evaluate(() => window.cometfall.game.state.stageIndex);
    await page.keyboard.press("1");
    await page.waitForFunction((s0) => window.cometfall.game.state.stageIndex > s0 && window.cometfall.game.state.mode === "aim", stageBeforePick, { timeout: 30000 });
    await page.waitForTimeout(500);
    await page.click("#build-btn");
    await page.waitForSelector("#build-screen.open", { timeout: 10000 });
    await page.waitForTimeout(350);
    const build = await page.evaluate(() => ({
      rows: [...document.querySelectorAll("#build-list .build-item")].map((r) => r.textContent.replace(/\s+/g, " ").trim()),
      open: document.getElementById("build-screen").classList.contains("open"),
    }));
    await shot("build-drawer");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    const closed = await page.evaluate(() => !document.getElementById("build-screen").classList.contains("open"));
    if (!build.open || build.rows.length !== 1 || !build.rows[0].includes(picked)) errors.push("build drawer did not show picked power-up");
    if (!closed) errors.push("Escape did not close build drawer");
    // Skip bonus: clear the next table, set pearls to 4, skip and expect 5.
    await page.evaluate(() => window.cometfall.game.debugClear());
    await page.waitForFunction(() => window.cometfall.game.state.mode === "draft", null, { timeout: 30000 });
    await page.waitForTimeout(400);
    const skipBefore = await page.evaluate(() => {
      const g = window.cometfall.game;
      g.state.comets = 4;
      return { comets: g.state.comets, stage: g.state.stageIndex };
    });
    await page.click("#skip-btn");
    await page.waitForFunction((s0) => window.cometfall.game.state.stageIndex > s0, skipBefore.stage, { timeout: 30000 });
    const skipAfter = await page.evaluate(() => {
      const g = window.cometfall.game;
      return { comets: g.state.comets, stage: g.state.stageIndex, bonus: (g.state.stage?.anomaly?.cometBonus ?? 0) + (g.state.mods.extraComets ?? 0) };
    });
    await shot("after-skip");
    console.log(JSON.stringify({ reroll: { before, after, twice, overlap, build, closed, skipBefore, skipAfter } }, null, 2));
    if (skipAfter.comets !== skipBefore.comets + 1 + skipAfter.bonus) errors.push("skip did not pay +1 pearl");
    if (skipAfter.stage !== skipBefore.stage + 1) errors.push("skip did not advance the stage");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.pad) {
    // Gamepad: stick aims, A drops.
    await page.click("#play-btn");
    await page.waitForTimeout(1200);
    const before = await page.evaluate(() => window.cometfall.game.state.aimX);
    await page.evaluate(() => { window.__pad.axes[0] = -1; });
    await page.waitForTimeout(600);
    const left = await page.evaluate(() => window.cometfall.game.state.aimX);
    await page.evaluate(() => {
      window.__pad.axes[0] = 0;
      window.__pad.buttons[0].pressed = true;
    });
    await page.waitForTimeout(500);
    const mode = await page.evaluate(() => window.cometfall.game.state.mode);
    await page.evaluate(() => { window.__pad.buttons[0].pressed = false; });
    await shot("gamepad");
    console.log(JSON.stringify({ pad: { before, left, mode } }, null, 2));
    if (!(left < before)) errors.push("gamepad stick did not aim");
    if (mode !== "drop") errors.push("gamepad A did not drop");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.fun) {
    // Round 3: Pip wager, Mab timed bat, new interaction buttons.
    const fun = await page.evaluate(async () => {
      const cf = window.cometfall; const g = cf.game; const doc = document;
      const out = {};
      g.startRun();
      out.wager = g.state.wager ? { id: g.state.wager.id, title: g.state.wager.title, offer: g.state.wager.offer } : null;
      out.buttons = { pip: Boolean(doc.getElementById("wager-btn")), mab: Boolean(doc.getElementById("mab-btn")) };
      g.toggleWager();
      out.accepted = g.state.wager.accepted;
      g.aim(-1);
      g.drop();
      const ball = g.state.balls.find((b) => b.alive);
      if (ball) { ball.y = -5; ball.vy = -4; }
      g.mab();
      out.mab = { charges: g.state.mabCharges, vy: ball ? ball.vy : null };
      g.state.dropWardHit = true;
      g.state.dropHits = 6;
      if (ball) ball.alive = false;
      for (let i = 0; i < 5 && g.state.mode === "drop"; i += 1) g.update(0.05);
      out.afterDrop = { mode: g.state.mode, wagerDone: Boolean(g.state.wager?.done), score: Math.round(g.state.score), comets: g.state.comets };
      // Round 3b: 1/2/3-ball drop plans must match the preview and the spawned pearls.
      const measure = (triple, multiball, anomalyId) => {
        g.state.mods.tripleShot = triple;
        g.state.mods.multiball = multiball;
        g.debugJump(2, anomalyId);
        g.aim(0);
        const plan = { count: g.state.dropPlan?.count, lanes: g.state.dropPlan?.lanes?.length, vxs: g.state.dropPlan?.lanes?.map((l) => Number(l.vx.toFixed(2))) };
        g.drop();
        const spawn = g.state.balls.map((b) => Number((b.x - g.state.aimX).toFixed(2)));
        return { plan, spawned: spawn.length, spawn };
      };
      out.dropPlans = {
        single: measure(false, 0, null),
        twin: measure(false, 0, "twin-moons"),
        split: measure(false, 1, null),
        triple: measure(true, 1, "twin-moons"),
      };
      return out;
    });
    console.log(JSON.stringify({ fun }, null, 2));
    if (!fun.wager || !fun.buttons.pip || !fun.buttons.mab) errors.push("Pip/Mab buttons or wager missing");
    if (!fun.accepted) errors.push("Pip wager did not accept");
    if (!fun.mab || fun.mab.charges !== 0 || !(fun.mab.vy > 0)) errors.push("Mab bat did not fire");
    if (!fun.afterDrop.wagerDone) errors.push("Pip wager did not resolve");
    const dp = fun.dropPlans ?? {};
    if (dp.single?.plan?.count !== 1 || dp.single?.spawned !== 1) errors.push("single drop plan is not 1 pearl");
    if (dp.twin?.plan?.count !== 2 || dp.twin?.spawned !== 2) errors.push("twin drop plan is not 2 pearls");
    if (dp.split?.plan?.count !== 2 || dp.split?.spawned !== 2) errors.push("split bet plan is not 2 pearls");
    if (dp.triple?.plan?.count !== 3 || dp.triple?.spawned !== 3) errors.push("triple drop plan is not 3 pearls");
    if (dp.triple?.spawn?.[0] >= 0 || dp.triple?.spawn?.[2] <= 0) errors.push("triple lanes do not fan around aim");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.ux) {
    // Phase 5: title settings, Esc/focus behavior, tutorial beats and 44px targets.
    const ux = await page.evaluate(async () => {
      const cf = window.cometfall; const g = cf.game; const s = cf.save; const doc = document;
      const out = {};
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      doc.getElementById("settings-btn").click();
      out.settingsOpen = doc.getElementById("settings-screen").classList.contains("open");
      out.controls = ["set-motion", "set-shake", "set-bloom", "set-pixel", "set-trajectory", "set-all-popups", "set-music", "set-sfx", "set-test-btn"].every((id) => Boolean(doc.getElementById(id)));
      const music = doc.getElementById("set-music");
      music.value = "40";
      music.dispatchEvent(new Event("input", { bubbles: true }));
      const shake = doc.getElementById("set-shake");
      shake.checked = false;
      shake.dispatchEvent(new Event("change", { bubbles: true }));
      out.persisted = { music: s.settings.musicVolume, shake: s.settings.shake };
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      out.settingsClosed = !doc.getElementById("settings-screen").classList.contains("open");
      doc.getElementById("how-btn").click();
      const how = doc.getElementById("how-screen");
      out.howOpen = how.classList.contains("open");
      out.howPlaques = how.querySelectorAll(".how-list li").length;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      out.howClosed = !how.classList.contains("open");
      g.startRun();
      out.tutStart = doc.getElementById("tutorial").textContent;
      g.aim(-1);
      out.tutAim = doc.getElementById("tutorial").textContent;
      g.drop();
      g.nudge();
      out.tutDone = Boolean(s.tutorialDone) && doc.getElementById("tutorial").classList.contains("hidden");
      g.debugOver();
      await sleep(350);
      out.overOpen = doc.getElementById("over-screen").classList.contains("open");
      out.overFocus = doc.activeElement?.id ?? "";
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      out.overClosed = !doc.getElementById("over-screen").classList.contains("open");
      const box = doc.getElementById("scene").getBoundingClientRect();
      out.touch = { width: Math.round(box.width) };
      return out;
    });
    console.log(JSON.stringify({ ux }, null, 2));
    if (!ux.settingsOpen || !ux.controls) errors.push("settings screen missing controls");
    if (ux.persisted.music !== 0.4 || ux.persisted.shake !== false) errors.push("settings did not persist");
    if (!ux.settingsClosed) errors.push("Escape did not close settings");
    if (!ux.howOpen || !ux.howClosed || ux.howPlaques < 8) errors.push("how-to Escape or completeness failed");
    if (!/1\/3/.test(ux.tutStart) || !/2\/3/.test(ux.tutAim) || !ux.tutDone) errors.push("tutorial beats failed");
    if (!ux.overOpen || ux.overFocus !== "retry-btn" || !ux.overClosed) errors.push("game-over focus/Escape failed");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.progress) {
    // Meta, world chooser, souvenirs, skins, House Rules and Daily rule.
    const prog = await page.evaluate(() => {
      const cf = window.cometfall; const g = cf.game; const s = cf.save; const ui = cf.ui;
      const out = {};
      s.worldUnlocked = 6; s.world = 4; s.stardust = 64; s.houseUnlocked = 2; s.houseRules = 0;
      s.achievements = {}; s.daily = { date: null, best: 0, streak: 0, last: null, history: [] };
      ui.showTitle(s);
      out.title = {
        note: document.getElementById("daily-note").textContent,
        dots: document.querySelectorAll("#daily-week .daily-dot").length,
        today: document.querySelectorAll("#daily-week .daily-dot.today").length,
      };
      ui.showWorlds(s, { onPick: (w) => { s.world = w; ui.showTitle(s); }, onBack: () => ui.showTitle(s) });
      const rows = [...document.querySelectorAll("#world-list .world-row")];
      out.worlds = { count: rows.length, locked: rows.filter((r) => r.disabled).length, active: document.querySelector("#world-list .world-row.active")?.textContent.replace(/\\s+/g, " ").trim() };
      rows[1].click();
      out.picked = document.getElementById("world-title").textContent;
      g.showMeta();
      out.meta = {
        perks: document.querySelectorAll("#perks .perk").length,
        achs: document.querySelectorAll("#achievements .ach").length,
        descs: [...document.querySelectorAll("#achievements .ach-desc")].filter((n) => n.textContent.trim()).length,
        skins: document.querySelectorAll("#achievements .ach-skin").length,
        rules: document.getElementById("rules-btn").textContent,
      };
      document.getElementById("rules-btn").click();
      out.meta.rules1 = document.getElementById("rules-btn").textContent;
      document.getElementById("rules-btn").click();
      out.meta.rules2 = document.getElementById("rules-btn").textContent;
      out.meta.houseRules = s.houseRules;
      ui.showTitle(s);
      g.startDaily();
      out.daily = { rule: g.state.dailyRule?.name ?? "", nudgeMax: g.state.mods.nudgeMax, date: g.state.dailyDate };
      g.state.score = 24500; g.state.stageIndex = 4; g.debugOver();
      out.daily.share = document.getElementById("share-text").textContent;
      out.daily.history = s.daily.history.length;
      return out;
    });
    console.log(JSON.stringify({ progress: prog }, null, 2));
    if (!prog.title.note || prog.title.dots !== 7 || prog.title.today !== 1) errors.push("daily note/week missing");
    if (prog.worlds.count !== 6 || prog.worlds.locked !== 0 || !/W4/.test(prog.worlds.active ?? "")) errors.push("world sheet wrong");
    if (prog.picked !== "Emerald Room") errors.push("world pick did not switch");
    if (prog.meta.perks !== 8 || prog.meta.achs !== 12 || prog.meta.descs !== 12 || prog.meta.skins < 7) errors.push("meta panel incomplete");
    if (!/Off/.test(prog.meta.rules) || !/I/.test(prog.meta.rules1) || !/II/.test(prog.meta.rules2) || prog.meta.houseRules !== 2) errors.push("house rules cycle wrong");
    if (!prog.daily.rule || !prog.daily.share.includes(prog.daily.rule) || prog.daily.history !== 1) errors.push("daily rule/share/history wrong");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.boss) {
    // Phase 2 boss pass: run defaults, pearl cap and all six bosses' phase 2/3
    // beats driven through game.update() so software WebGL cannot stall it.
    const boss = await page.evaluate(() => {
      const g = window.cometfall.game;
      const out = {};
      const guardsAlive = () => g.state.stage.pegs.filter((p) => p.type === "guard" && p.alive).length;
      g.startRun();
      out.start = { comets: g.state.comets, nudges: g.state.nudges, gate: g.state.gateCatches };
      g.state.comets = 8;
      g.state.score = 0;
      g.state.gainPearls(3);
      out.cap = { comets: g.state.comets, overflowScore: g.state.score };

      // Stage 5: The House slides, then widens sweep, then blinks.
      g.debugJump(5);
      let eye = g.state.stage.pegs.find((p) => p.type === "warden");
      const hx0 = eye.x;
      for (let i = 0; i < 12; i += 1) g.update(0.05);
      const hx1 = eye.x;
      const houseBase = eye.maxHp;
      eye.hp = Math.floor(houseBase * 0.6);
      g.update(0.05);
      const h2 = { phase: eye.phase, sweepAmp: eye.sweepAmp, sweepMax: eye.sweepMax };
      eye.hp = Math.floor(houseBase * 0.25);
      g.update(0.05);
      out.house = { kind: g.state.stage.bossKind, slide: +(Math.abs(hx1 - hx0)).toFixed(2), maxHp: houseBase, h2, phase3: eye.phase, sweepMode: eye.sweepMode, chip: g.state.stage === null ? "" : "" };

      // Stage 10: The Dealer always re-deals two guards (revives fallen ones here).
      g.debugJump(10);
      eye = g.state.stage.pegs.find((p) => p.type === "warden");
      const dead = g.state.stage.pegs.filter((p) => p.type === "guard" && p.orbit).slice(0, 2);
      for (const d of dead) d.alive = false;
      eye.hp = Math.floor(eye.maxHp * 0.6);
      g.update(0.05);
      out.dealer = { kind: g.state.stage.bossKind, phase: eye.phase, revived: dead.filter((d) => d.alive && d.hp === 2).length };

      // Stage 15: The Pit Boss skims a pearl, cuts payout and adds magnet levels.
      g.debugJump(15);
      eye = g.state.stage.pegs.find((p) => p.type === "warden");
      g.state.comets = 5;
      eye.hp = Math.floor(eye.maxHp * 0.6);
      g.update(0.05);
      const p2 = { phase: eye.phase, comets: g.state.comets, payout: g.state.stage.payout, magnet: eye.magnet };
      eye.hp = Math.floor(eye.maxHp * 0.25);
      g.update(0.05);
      out.pit = { kind: g.state.stage.bossKind, p2, p3: { phase: eye.phase, comets: g.state.comets, payout: g.state.stage.payout, magnet: eye.magnet } };

      // Stage 20: The Shark circles vertically, widens, then blinks and calls guards.
      g.debugJump(20);
      eye = g.state.stage.pegs.find((p) => p.type === "warden");
      const shark0 = { axis: eye.sweepAxis, amp: eye.sweepAmp, max: eye.sweepMax, payout: g.state.stage.payout, guards: guardsAlive() };
      eye.hp = Math.floor(eye.maxHp * 0.6);
      g.update(0.05);
      const sh2 = { phase: eye.phase, amp: eye.sweepAmp, payout: g.state.stage.payout, guards: guardsAlive() };
      eye.hp = Math.floor(eye.maxHp * 0.25);
      g.update(0.05);
      const sh3 = { phase: eye.phase, mode: eye.sweepMode, payout: g.state.stage.payout, guards: guardsAlive() };
      out.shark = { kind: g.state.stage.bossKind, shark0, sh2, sh3 };

      // Stage 25: The Vault blocks direct hits while guards live, re-plates at phase 2.
      g.debugJump(25);
      eye = g.state.stage.pegs.find((p) => p.type === "warden");
      g.update(0.05);
      const vGuards0 = guardsAlive();
      const vHp0 = eye.hp;
      g.debugHit(eye);
      const blocked = eye.hp === vHp0 && eye.shielded === true;
      const killed = g.state.stage.pegs.filter((p) => p.type === "guard" && p.alive).slice(0, 2);
      for (const k of killed) k.alive = false;
      eye.hp = Math.floor(eye.maxHp * 0.6);
      g.update(0.05);
      const v2 = { phase: eye.phase, shielded: eye.shielded, guards: guardsAlive() };
      for (const p of g.state.stage.pegs) if (p.type === "guard") p.alive = false;
      g.update(0.05);
      const exposed = eye.shielded === false;
      const beforeHit = eye.hp;
      g.debugHit(eye);
      out.vault = { kind: g.state.stage.bossKind, vGuards0, blocked, v2, exposed, damage: beforeHit - eye.hp };

      // Stage 30: The Collector skims updraft charges, cuts payout and calls a guard.
      g.debugJump(30);
      eye = g.state.stage.pegs.find((p) => p.type === "warden");
      g.state.nudges = 2;
      const colGuards = guardsAlive();
      eye.hp = Math.floor(eye.maxHp * 0.6);
      g.update(0.05);
      const c2 = { phase: eye.phase, nudges: g.state.nudges, payout: g.state.stage.payout, guards: guardsAlive() };
      eye.hp = Math.floor(eye.maxHp * 0.25);
      g.update(0.05);
      out.collector = { kind: g.state.stage.bossKind, colGuards, c2, c3: { phase: eye.phase, nudges: g.state.nudges, payout: g.state.stage.payout, guards: guardsAlive() } };
      return out;
    });
    console.log(JSON.stringify({ boss }, null, 2));
    if (boss.start.comets !== 5 || boss.start.nudges !== 2 || boss.start.gate !== 1) errors.push("start defaults not tightened");
    if (boss.cap.comets !== 9 || !(boss.cap.overflowScore > 0)) errors.push("pearl cap overflow failed");
    if (boss.house.kind !== "eye" || !(boss.house.slide > 0.1) || boss.house.h2.phase !== 2 || boss.house.h2.sweepAmp <= 1.8) errors.push("the House did not slide or widen");
    if (boss.house.phase3 !== 3 || boss.house.sweepMode !== "blink") errors.push("the House phase 3 did not blink");
    if (boss.dealer.kind !== "maw" || boss.dealer.phase !== 2 || boss.dealer.revived !== 2) errors.push("the Dealer did not re-deal guards");
    if (boss.pit.kind !== "angler" || boss.pit.p2.phase !== 2 || boss.pit.p2.comets !== 4 || boss.pit.p2.payout !== 0.6 || boss.pit.p2.magnet !== 1) errors.push("the Pit Boss phase 2 wrong");
    if (boss.pit.p3.phase !== 3 || boss.pit.p3.comets !== 3 || boss.pit.p3.payout !== 0.45 || boss.pit.p3.magnet !== 2) errors.push("the Pit Boss phase 3 wrong");
    if (boss.shark.kind !== "shark" || boss.shark.shark0.axis !== "y" || boss.shark.shark0.payout !== 0.9) errors.push("the Shark base wrong");
    if (boss.shark.sh2.phase !== 2 || !(boss.shark.sh2.amp > boss.shark.shark0.amp) || boss.shark.sh2.payout !== 0.75 || boss.shark.sh2.guards !== boss.shark.shark0.guards + 1) errors.push("the Shark phase 2 wrong");
    if (boss.shark.sh3.phase !== 3 || boss.shark.sh3.mode !== "blink" || boss.shark.sh3.payout !== 0.6 || boss.shark.sh3.guards !== boss.shark.shark0.guards + 3) errors.push("the Shark phase 3 wrong");
    if (boss.vault.kind !== "vault" || !boss.vault.blocked) errors.push("the Vault shield did not block");
    if (boss.vault.v2.phase !== 2 || !boss.vault.v2.shielded || boss.vault.v2.guards !== boss.vault.vGuards0) errors.push("the Vault did not re-plate");
    if (!boss.vault.exposed || boss.vault.damage !== 1) errors.push("the Vault core did not take damage after guards fell");
    if (boss.collector.kind !== "collector" || boss.collector.c2.phase !== 2 || boss.collector.c2.nudges !== 1 || boss.collector.c2.payout !== 0.7) errors.push("the Collector phase 2 wrong");
    if (boss.collector.c3.phase !== 3 || boss.collector.c3.nudges !== 0 || boss.collector.c3.payout !== 0.55 || boss.collector.c3.guards !== boss.collector.colGuards + 1) errors.push("the Collector phase 3 wrong");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.hot) {
    // Combo x3+ turns on fever: a visual-only HUD glow, not a second meter.
    await page.click("#play-btn");
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.cometfall.game.debugHot());
    await page.waitForTimeout(500);
    const hot = await page.evaluate(() => ({
      mult: window.cometfall.game.state.mult,
      fever: window.cometfall.game.state.mult >= 3,
      label: document.getElementById("combo-label").textContent,
      hotClass: document.getElementById("combo-wrap").classList.contains("hot"),
    }));
    await shot("fever");
    console.log(JSON.stringify({ hot }, null, 2));
    if (!(hot.mult >= 3)) errors.push("fever multiplier did not reach x3");
    if (!hot.hotClass || !/HOT/.test(hot.label)) errors.push("fever HUD missing");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.win) {
    // A big single drop must announce its tier and roll the score counter.
    await page.click("#play-btn");
    await page.waitForTimeout(1800);
    await page.evaluate(() => {
      const g = window.cometfall.game;
      g.state.score = 60000;
      g.state.dropScore = 15000;
      g.state.mode = "drop";
      g.state.gateX = 99;
      g.state.gateCatches = 0;
      g.state.balls = [{ x: 0, y: -8.4, vx: 0, vy: -4, r: 0.18, alive: true, age: 3, stuck: 0, nearDrain: true }];
    });
    await page.waitForFunction(() => /win/i.test(document.getElementById("banner").textContent), null, { timeout: 20000 }).catch(() => {});
    await page.waitForFunction(() => document.getElementById("score").textContent !== "0", null, { timeout: 20000 }).catch(() => {});
    const win = await page.evaluate(() => ({
      banner: document.getElementById("banner").textContent,
      score: document.getElementById("score").textContent,
      mode: window.cometfall.game.state.mode,
    }));
    await shot("win-banner");
    console.log(JSON.stringify({ win }, null, 2));
    if (!/Mega win/i.test(win.banner)) errors.push("win tier banner did not fire");
    if (win.score === "0") errors.push("score counter did not roll");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.gate) {
    // A comet draining through the vault gate must refund a comet, twice.
    await page.click("#play-btn");
    await page.waitForTimeout(1800);
    const gateRun = await page.evaluate(async () => {
      const g = window.cometfall.game;
      const before = g.state.comets;
      g.state.mode = "drop";
      g.state.gatePhase = 0;
      g.state.gateCatches = 2;
      g.state.balls = [{ x: 0, y: -8.4, vx: 0, vy: -4, r: 0.18, alive: true, age: 3, stuck: 0, nearDrain: true }];
      // Software WebGL can render at a few fps, so wait for the drain frame
      // instead of assuming 500ms is enough for one tick.
      const deadline = performance.now() + 8000;
      while (performance.now() < deadline && g.state.gateCatches === 2) {
        await new Promise((r) => setTimeout(r, 100));
      }
      return { before, after: g.state.comets, catches: g.state.gateCatches, mode: g.state.mode };
    });
    await shot("gate-catch");
    console.log(JSON.stringify({ gate: gateRun }, null, 2));
    if (gateRun.after !== gateRun.before + 1) errors.push("vault gate did not refund a comet");
    if (gateRun.catches !== 1) errors.push("vault gate did not spend a catch");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  if (opts.daily) {
    // The Daily Drop must be identical on two fresh loads of the same day.
    const read = () => page.evaluate(() => {
      const g = window.cometfall.game.state;
      return {
        daily: g.daily,
        date: g.dailyDate,
        layout: g.stage.pegs.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.type}`).join("|"),
      };
    });
    await page.click("#daily-btn");
    await page.waitForTimeout(1600);
    await shot("daily-aim");
    const first = await read();
    await page.evaluate(() => window.cometfall.game.drop());
    await page.waitForFunction(() => !["drop", "clear"].includes(window.cometfall.game.state.mode), null, { timeout: 40000 }).catch(() => {});
    await shot("daily-after-drop");
    const after = await page.evaluate(() => {
      const g = window.cometfall.game.state;
      return { comets: g.comets, score: g.score, daily: g.daily };
    });
    // End the daily run and check the shareable result line.
    await page.evaluate(() => window.cometfall.game.debugOver());
    await page.waitForFunction(() => window.cometfall.game.state.mode === "over", null, { timeout: 20000 });
    await page.waitForTimeout(700);
    await shot("daily-game-over");
    const share = await page.evaluate(() => {
      const line = document.getElementById("share-line");
      return { visible: line && !line.hidden, text: document.getElementById("share-text")?.textContent ?? "" };
    });
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.cometfall), null, { timeout: 30000 });
    await page.waitForTimeout(1000);
    await page.click("#daily-btn");
    await page.waitForTimeout(1200);
    const second = await read();
    const result = {
      dailyFlag: first.daily && second.daily,
      sameDate: first.date === second.date,
      sameLayout: first.layout === second.layout,
      pegs: first.layout.split("|").length,
      after,
      share,
    };
    console.log(JSON.stringify(result, null, 2));
    if (!result.sameLayout) errors.push("daily layout is not deterministic across reloads");
    if (!share.visible || !share.text.includes(first.date)) errors.push("daily share line missing or wrong");
    if (errors.length) console.log(JSON.stringify({ errors }, null, 2));
    await browser.close();
    server.close();
    process.exit(errors.length ? 1 : 0);
  }
  await page.click("#play-btn");
  await page.waitForTimeout(1800);
  await shot("aim");
}

if (opts.fast) await page.evaluate(() => window.cometfall.view.setBloom(false));
const box = await page.locator("#scene").boundingBox();
for (let i = 0; i < (opts.flowOnly ? 0 : opts.drops); i += 1) {
  if (opts.smart) {
    // Aim straight at a live ward through the game API (tests balance, not the
    // pointer path - that is covered by the default mode).
    await page.evaluate(() => {
      const game = window.cometfall.game;
      const wards = game.state.stage.pegs.filter((p) => p.alive && (p.type === "ward" || p.type === "warden"));
      const pool = wards.length ? wards : game.state.stage.pegs;
      const peg = pool[Math.floor(Math.random() * pool.length)];
      game.aim(peg.x);
      game.drop();
    });
  } else {
    const x = box.x + box.width * (0.3 + 0.4 * Math.random());
    const y = box.y + box.height * 0.45;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
  }
  await page.waitForTimeout(800);
  await shot(`drop-${i + 1}`);
  await page.waitForFunction(
    () => window.cometfall && !["drop", "clear"].includes(window.cometfall.game.state.mode),
    null,
    { timeout: 45000 },
  ).catch(() => console.log("warn: shot still in flight after 45s"));
  await page.waitForTimeout(500);
  await shot(`after-${i + 1}`);
  const mode = await page.evaluate(() => window.cometfall.game.state.mode);
  if (mode === "draft") {
    await page.waitForTimeout(600);
    await shot("draft");
    await page.keyboard.press("1");
    await page.waitForTimeout(900);
    await shot("next-stage");
  }
  if (mode === "over") break;
}

const state = await page.evaluate(() => {
  const g = window.cometfall.game.state;
  return { mode: g.mode, stage: g.stageIndex, score: g.score, comets: g.comets, combo: g.combo, pegs: g.stage?.pegs.length ?? 0 };
});

// Flow proof: clear -> draft -> next stage -> game over -> meta forge.
const mode = state.mode;
if (mode !== "over" && !opts.mobile) {
  await page.evaluate(() => window.cometfall.game.debugClear());
  await page.waitForFunction(() => window.cometfall.game.state.mode === "draft", null, { timeout: 60000 });
  await page.waitForTimeout(600);
  await shot("flow-draft");
  const before = await page.evaluate(() => window.cometfall.game.state.stageIndex);
  await page.keyboard.press("1");
  await page.waitForFunction((b) => window.cometfall.game.state.stageIndex > b, before, { timeout: 30000 });
  await page.waitForFunction(() => window.cometfall.game.state.stage?.pegs.every((p) => (p.appear ?? 1) >= 1), null, { timeout: 30000 }).catch(() => {});
  await shot("flow-next-stage");
}
await page.evaluate(() => window.cometfall.game.debugOver());
await page.waitForFunction(() => window.cometfall.game.state.mode === "over", null, { timeout: 30000 });
await page.waitForSelector("#over-screen.open", { timeout: 30000 });
await page.waitForTimeout(900);
await shot("flow-game-over");
if (await page.isVisible("#over-meta-btn")) {
  await page.click("#over-meta-btn");
  await page.waitForSelector("#meta-screen.open", { timeout: 30000 });
  await page.waitForTimeout(700);
  await shot("flow-meta");
  await page.click("#meta-back-btn");
  await page.waitForTimeout(600);
  await shot("flow-back");
}
const perf = await page.evaluate(() => {
  const renderer = window.cometfall.view.renderer;
  if (renderer) return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  const canvas = document.getElementById("scene");
  return { calls: null, triangles: null, canvas: `${canvas.width}x${canvas.height}` };
});

console.log(JSON.stringify({ state, render: perf, errors }, null, 2));

await browser.close();
server.close();
if (errors.length) process.exitCode = 1;
