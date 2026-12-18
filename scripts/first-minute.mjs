#!/usr/bin/env node
/**
 * scripts/first-minute.mjs - scripted first-flight check (LD-041).
 *
 * Boots the built game (`dist/`), starts a first run, and drives the ship with
 * the same keyboard events a player sends, steering at each onboarding stage's
 * guided target: the nearest light while gathering, then the nearest beacon
 * shrine ahead. It simulates a full 60 s first flight and reports:
 *   - when the guided shrine was reached (delivery), or how far it got;
 *   - that the storm stayed held until the first delivery or 45 s;
 *   - the goal card's distance text + layout on desktop (1280x800) and touch
 *     (390x844, touch input source) widths.
 *
 * Software rendering (SwiftShader) on a CPU-only machine is far too slow to
 * run 60 s of wall-clock play, so the harness pauses requestAnimationFrame and
 * steps the game's own simulation through
 * `window.__lumenDebug.advance(seconds, dt)` (`?debug=1` only). That is the
 * same `simulate(dt)` function the live loop calls every frame, just without
 * the renderer draw. Hover + brake settle the ship before layout checks.
 *
 * Usage:
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/first-minute.mjs [repo] [--shot dir]
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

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
let shotDir = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--shot") shotDir = path.resolve(args[++i]);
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
  const home = process.env.HOME || "/root";
  const found = [];
  function walk(dir, depth) {
    if (depth > 4) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p, depth + 1);
      else if (entry.name === "chrome-headless-shell" || entry.name === "chrome") found.push(p);
    }
  }
  walk(path.join(home, ".cache", "ms-playwright"), 0);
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
const errors = [];
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url() + " " + (r.failure()?.errorText || "")));

const bootAt = Date.now();
// Reduced motion makes the goal-card entrance immediate (0.01ms in
// styles.css), so layout checks read the settled card deterministically
// without waiting on CSS transition frames in a paused software renderer.
await page.emulateMedia({ reducedMotion: "reduce" });
await page.goto(`http://127.0.0.1:${port}/lumen-drift/?debug=1&api=off`, { waitUntil: "networkidle" });
await page.waitForFunction(() => !!window.__lumenDebug?.ecosystem, null, { timeout: 240000 });
const bootMs = Date.now() - bootAt;

// Trigger the button's click listener directly: on a loaded software-rendered
// host Playwright's actionability wait can stall on the slow render loop.
await page.evaluate(() => document.getElementById("start-btn").click());
await page.evaluate(() => {
  const d = window.__lumenDebug;
  d.paused = true;
  if (d.onboarding.stats().stage !== "collect") throw new Error("onboarding did not start in collect stage");
});

// One in-page driver used for both halves of the run. Synthetic keyboard
// events go through the real controls.js listeners, like key presses.
async function drive({ maxT, stopOnShrine }) {
  return page.evaluate(({ maxT, stopOnShrine }) => {
    const d = window.__lumenDebug;
    const fire = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    const held = new Map();
    function setKey(key, on) {
      if (on && !held.get(key)) { held.set(key, true); fire("keydown", key); }
      else if (!on && held.get(key)) { held.set(key, false); fire("keyup", key); }
    }
    const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
    function targetFor(st, stage) {
      let best = null;
      let bestD = Infinity;
      if (stage === "collect") {
        const orbs = d.orbs;
        for (let i = 0; i < orbs.length; i++) {
          const o = orbs[i];
          if (o.z >= st.shipZ - 2) continue;
          const dist = Math.hypot(o.x - st.shipX, o.z - st.shipZ);
          if (dist < bestD) { bestD = dist; best = o; }
        }
      } else if (stage === "shrine") {
        const list = d.structures.structures;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (!s || s.type !== "beacon" || s.z >= st.shipZ - 20) continue;
          const dist = Math.hypot(s.x - st.shipX, s.z - st.shipZ);
          if (dist < bestD) { bestD = dist; best = s; }
        }
      }
      return best ? { x: best.x, z: best.z, distance: bestD } : null;
    }

    const baseT = d.gameplay.stats().quest.runTime;
    let simT = baseT;
    let deliveredAt = null;
    const deliveredBefore = d.gameplay.stats().delivered;
    let firstGustAt = null;
    let gustTicks = 0;
    const log = [];
    let lastLogT = baseT - 1;
    let stoppedAtShrine = false;

    while (simT < maxT - 1e-6) {
      const st = d.getState();
      const snap = d.onboarding.stats();
      if (stopOnShrine && snap.stage === "shrine") { stoppedAtShrine = true; break; }
      const target = targetFor(st, snap.stage);
      let err = 0;
      if (target) {
        const desired = Math.atan2(-(target.x - st.shipX), -(target.z - st.shipZ));
        err = wrap(desired - st.yaw);
      }
      setKey("w", true);
      setKey("arrowleft", err > 0.035);
      setKey("arrowright", err < -0.035);
      const step = Math.min(0.1, maxT - simT);
      d.advance(step, 0.05);
      simT = d.gameplay.stats().quest.runTime;
      const snap2 = d.onboarding.stats();
      const gp = d.gameplay.stats();
      const quest = gp.quest;
      if (deliveredAt === null && gp.delivered > deliveredBefore) deliveredAt = Math.round(simT * 100) / 100;
      if (quest.storm === "gust") {
        gustTicks++;
        if (firstGustAt === null) firstGustAt = Math.round(simT * 100) / 100;
      }
      if (simT - lastLogT >= 1 || snap2.stage !== snap.stage) {
        lastLogT = simT;
        const st2 = d.getState();
        const tgt2 = targetFor(st2, snap2.stage);
        log.push({
          t: Math.round(simT * 10) / 10,
          x: Math.round(st2.shipX),
          z: Math.round(st2.shipZ),
          stage: snap2.stage,
          carried: gp.carried,
          delivered: gp.delivered,
          storm: quest.storm,
          dist: tgt2 ? Math.round(tgt2.distance) : null,
          err: Math.round(err * 100) / 100,
        });
      }
    }
    for (const [k, on] of held) if (on) setKey(k, false);
    return {
      baseT: Math.round(baseT * 100) / 100,
      simT: Math.round(simT * 100) / 100,
      stoppedAtShrine,
      deliveredAt,
      deliveredLights: d.gameplay.stats().delivered,
      firstGustAt,
      gustTicks,
      log,
      final: {
        onboarding: d.onboarding.stats(),
        gameplay: d.gameplay.stats(),
        state: d.getState(),
      },
    };
  }, { maxT, stopOnShrine });
}

async function waitCardVisible() {
  await page.waitForFunction(() => {
    const el = document.getElementById("onboarding-hud");
    if (!el || !el.classList.contains("is-show")) return false;
    const cs = getComputedStyle(el);
    return cs.visibility === "visible" && parseFloat(cs.opacity) > 0.98;
  }, null, { timeout: 10000 });
}

async function measureCard(label, expectDist = true) {
  return page.evaluate(({ label, expectDist }) => {
    const d = window.__lumenDebug;
    const card = document.getElementById("onboarding-hud");
    const q = (sel) => card.querySelector(sel);
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return {
        left: +r.left.toFixed(1), right: +r.right.toFixed(1),
        top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1),
        width: +r.width.toFixed(1), height: +r.height.toFixed(1),
      };
    };
    const c = rect(card);
    const goalEl = q(".onboarding-goal");
    const subEl = q(".onboarding-sub");
    const distEl = q(".onboarding-dist");
    const goal = rect(goalEl);
    const sub = rect(subEl);
    const dist = rect(distEl);
    const cs = getComputedStyle(card);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const st = d.getState();
    // Same guided-shrine-ahead rule as app.js: active beacons first, then
    // the deterministic stream (the starter shrine is not streamed yet at z=-20).
    let beacon = null;
    let bestD = Infinity;
    for (const s of d.structures.structures) {
      if (!s || s.type !== "beacon" || s.z >= st.shipZ - 20) continue;
      const d2 = Math.hypot(s.x - st.shipX, s.z - st.shipZ);
      if (d2 < bestD) { bestD = d2; beacon = s; }
    }
    if (!beacon && typeof d.structures.ahead === "function") {
      const a = d.structures.ahead("beacon", st.shipX, st.shipZ);
      if (a) { beacon = a; bestD = a.distance; }
    }
    const expectedDist = expectDist && beacon ? Math.max(1, Math.round(bestD)) + " u" : "";
    return {
      label,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      show: card.classList.contains("is-show"),
      opacity: +cs.opacity,
      visible: cs.visibility,
      card: c,
      goal,
      sub,
      dist,
      texts: { goal: goalEl.textContent, sub: subEl.textContent, dist: distEl.textContent },
      expectedDist,
      checks: {
        withinViewport: c.left >= 0 && c.right <= window.innerWidth && c.top >= 0 && c.bottom <= window.innerHeight,
        noOverflow: card.scrollWidth <= card.clientWidth + 1,
        goalInside: goal.left >= c.left + padL - 0.6 && goal.right <= c.right - padR + 0.6,
        subInside: sub.left >= c.left + padL - 0.6 && sub.right <= c.right - padR + 0.6,
        distInside: expectDist
          ? dist.left >= c.left + padL - 0.6 && dist.right <= c.right - padR + 0.6
          : distEl.textContent === "",
        distAfterCopy: expectDist
          ? dist.left >= goal.right - 0.6 && dist.left >= sub.right - 0.6
          : true,
        subNotClipped: subEl.scrollWidth <= subEl.clientWidth + 1,
        distNotClipped: distEl.scrollWidth <= distEl.clientWidth + 1,
        distFormat: expectDist ? /^\d+ u$/.test(distEl.textContent) : distEl.textContent === "",
        distMatches: expectDist ? distEl.textContent === expectedDist : true,
      },
    };
  }, { label, expectDist });
}

const t0 = Date.now();
// Goal card layout at the opening collect stage, on desktop (keyboard hint)
// and phone with touch input selected (short thumb hint must fit).
const collectDesktop = await (async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(450);
  await page.evaluate(() => {
    const d = window.__lumenDebug;
    d.advance(0.2, 0.05);
    d.render();
  });
  await waitCardVisible();
  const m = await measureCard("collect-desktop", false);
  if (shotDir) {
    fs.mkdirSync(shotDir, { recursive: true });
    await page.screenshot({ path: path.join(shotDir, "first-minute-collect-desktop.png"), timeout: 180000 });
  }
  return m;
})();
const collectTouch = await (async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const d = window.__lumenDebug;
    const canvas = document.getElementById("scene");
    const p = (type) => new PointerEvent(type, {
      pointerId: 9, pointerType: "touch", isPrimary: true,
      clientX: 300, clientY: 420, bubbles: true, cancelable: true,
    });
    canvas.dispatchEvent(p("pointerdown"));
    canvas.dispatchEvent(p("pointerup"));
    d.advance(0.4, 0.05);
    d.render();
  });
  await waitCardVisible();
  const m = await measureCard("collect-touch", false);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, "first-minute-collect-touch.png"), timeout: 180000 });
  return m;
})();
await page.setViewportSize({ width: 640, height: 360 });
await page.waitForTimeout(100);

// Phase 1: fly until the goal card flips from lights to the shrine stage.
const phase1 = await drive({ maxT: 60, stopOnShrine: true });
let phase2 = null;
let layout = { collectDesktop, collectTouch, desktop: null, touch: null };
if (phase1.stoppedAtShrine) {
  // Settle with hover + brake, then measure the in-flight shrine goal card at
  // desktop width (keyboard hint) and phone width with touch input selected.
  await page.evaluate(() => {
    const d = window.__lumenDebug;
    const fire = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    fire("keydown", "h");
    fire("keydown", "x");
    d.advance(2.4, 0.05);
    fire("keyup", "h");
    fire("keyup", "x");
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(450);
  await page.evaluate(() => {
    const d = window.__lumenDebug;
    d.advance(0.2, 0.05);
    d.render();
  });
  await waitCardVisible();
  const desktop = await measureCard("desktop");
  if (shotDir) {
    fs.mkdirSync(shotDir, { recursive: true });
    await page.screenshot({ path: path.join(shotDir, "first-minute-desktop-shrine.png"), timeout: 180000 });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const d = window.__lumenDebug;
    const canvas = document.getElementById("scene");
    const p = (type) => new PointerEvent(type, {
      pointerId: 9, pointerType: "touch", isPrimary: true,
      clientX: 300, clientY: 420, bubbles: true, cancelable: true,
    });
    canvas.dispatchEvent(p("pointerdown"));
    canvas.dispatchEvent(p("pointerup"));
    d.advance(0.4, 0.05);
    d.render();
  });
  await waitCardVisible();
  const touch = await measureCard("touch");
  if (shotDir) await page.screenshot({ path: path.join(shotDir, "first-minute-touch-shrine.png"), timeout: 180000 });
  layout.desktop = desktop;
  layout.touch = touch;
  await page.setViewportSize({ width: 640, height: 360 });
  await page.waitForTimeout(100);
  // Phase 2: continue the same run to a full 60 s; keyboard steering switches
  // the input source back to keyboard on the first key down.
  phase2 = await drive({ maxT: 60, stopOnShrine: false });
}
await browser.close();
server.close();

const report = {
  bootMs,
  wallMs: Date.now() - t0,
  method: "deterministic debug advance: rAF paused, simulate(dt=0.05) stepped in 0.1 s slices, synthetic keyboard/touch events through real listeners; reduced-motion CSS for settled card layout",
  phase1: { stoppedAtShrine: phase1.stoppedAtShrine, simT: phase1.simT, log: phase1.log },
  phase2: phase2 ? {
    simT: phase2.simT,
    deliveredAt: phase2.deliveredAt,
    deliveredLights: phase2.deliveredLights,
    firstGustAt: phase2.firstGustAt,
    gustTicks: phase2.gustTicks,
    final: phase2.final,
    log: phase2.log,
  } : null,
  layout: {
    collectDesktop: { texts: collectDesktop.texts, expected: collectDesktop.expectedDist, card: collectDesktop.card, checks: collectDesktop.checks },
    collectTouch: { texts: collectTouch.texts, expected: collectTouch.expectedDist, card: collectTouch.card, checks: collectTouch.checks },
    desktop: layout.desktop ? { texts: layout.desktop.texts, expected: layout.desktop.expectedDist, card: layout.desktop.card, checks: layout.desktop.checks } : null,
    touch: layout.touch ? { texts: layout.touch.texts, expected: layout.touch.expectedDist, card: layout.touch.card, checks: layout.touch.checks } : null,
  },
  errors,
};
console.log(JSON.stringify(report, null, 2));

const fail = [];
if (errors.length) fail.push("page errors: " + errors.join("; "));
if (!phase1.stoppedAtShrine) fail.push("ship never reached the shrine goal stage");
if (!phase2) {
  fail.push("could not continue to a full 60 s");
} else {
  if (phase2.deliveredAt == null && phase2.deliveredLights <= 0) fail.push("guided shrine was not delivered within 60 s");
  if (phase2.simT < 59.95) fail.push(`run stopped at ${phase2.simT}s, short of 60s`);
  // Any storm leaving held before 45 s must be at/after the first delivery.
  const left = phase2.log.find((e) => e.storm !== "held");
  if (left && left.t < 45 && !(phase2.deliveredAt != null && left.t >= phase2.deliveredAt - 0.05)) {
    fail.push(`storm left held at ${left.t}s before delivery (${phase2.deliveredAt}) or 45s`);
  }
  if (phase2.firstGustAt != null) {
    const since = phase2.deliveredAt != null ? phase2.firstGustAt - phase2.deliveredAt : phase2.firstGustAt;
    if (phase2.deliveredAt != null && since < 24.5) {
      fail.push(`first gust came only ${since.toFixed(2)}s after delivery; soft cycle should hold >= 24.5s`);
    }
  }
}
if (layout) {
  for (const key of ["collectDesktop", "collectTouch", "desktop", "touch"]) {
    const m = layout[key];
    if (!m) {
      fail.push(`${key} layout was not measured`);
      continue;
    }
    for (const [name, ok] of Object.entries(m.checks)) {
      if (!ok) {
        fail.push(`${key} layout check failed: ${name} (${JSON.stringify({ card: m.card, goal: m.goal, sub: m.sub, dist: m.dist, texts: m.texts, expected: m.expectedDist })})`);
      }
    }
    if (!m.show || m.visible === "hidden" || m.opacity < 0.9) fail.push(`${key} card not visible (${m.show}, ${m.visible}, ${m.opacity})`);
    if (key === "collectTouch" && !m.texts.sub.includes("thumb")) fail.push(`touch collect card hint was not touch copy: ${m.texts.sub}`);
    if (key === "collectDesktop" && !m.texts.sub.includes("WASD")) fail.push(`desktop collect card hint was not keyboard copy: ${m.texts.sub}`);
    if ((key === "desktop" || key === "touch") && !m.texts.sub.includes("deliver")) fail.push(`${key} shrine card sub was not delivery copy: ${m.texts.sub}`);
  }
}
if (fail.length) {
  console.error("FIRST-MINUTE FAILED:\n- " + fail.join("\n- "));
  process.exit(1);
}
