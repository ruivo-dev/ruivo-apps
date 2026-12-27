#!/usr/bin/env node
/**
 * scripts/cometfall-runs.mjs - real-run balance bot for Abyssfall.
 *
 * Serves apps/cometfall, drives the live game logic through real drafts,
 * slots, bosses and physics (render/audio silenced for speed), and reports
 * run-length, score, dust and drop-score distributions.
 *
 *   node scripts/cometfall-runs.mjs [--trials 24] [--out /tmp/opencode/cometfall-runs.json]
 *
 * Requires playwright-core (npm i --no-save playwright-core) and a Chromium
 * in the Playwright cache (or CHROME_PATH).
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
  console.error("playwright-core not found. Install it with: npm i --no-save playwright-core");
  process.exit(1);
}

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : Number(args[i + 1]) || fallback;
};
const SCALE = Math.max(0.1, opt("trials", 12) / 12);
const OUT = path.resolve(args.includes("--out") ? args[args.indexOf("--out") + 1] : "/tmp/opencode/cometfall-runs.json");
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
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", (e) => console.log("PAGEERR", e.message));
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load", timeout: 90000 });
await page.waitForFunction(() => Boolean(window.cometfall), null, { timeout: 60000 });

const configs = [
  { name: "naive_first", skill: 0, pick: "first", trials: Math.max(2, Math.round(24 * SCALE)), startWorld: 1, noise: 0.35 },
  { name: "skilled_best", skill: 1, pick: "best", trials: Math.max(2, Math.round(24 * SCALE)), startWorld: 1, noise: 0.12 },
  { name: "skilled_best_w3", skill: 1, pick: "best", trials: Math.max(2, Math.round(12 * SCALE)), startWorld: 3, noise: 0.12 },
  { name: "skilled_best_w6", skill: 1, pick: "best", trials: Math.max(2, Math.round(12 * SCALE)), startWorld: 6, noise: 0.12 },
];

const results = [];
for (const cfg of configs) {
  const t0 = Date.now();
  const data = [];
  for (let trial = 0; trial < cfg.trials; trial += 1) {
    const one = await page.evaluate(async (cfg) => {
    const cf = window.cometfall;
    const g = cf.game;
    const s = cf.save;
    const noop = () => {};
    const origView = {};
    for (const k of Object.keys(cf.view)) {
      if (typeof cf.view[k] === "function") {
        origView[k] = cf.view[k];
        cf.view[k] = k === "project" ? () => ({ x: 0, y: 0 }) : noop;
      }
    }
    const origAudio = {};
    for (const k of Object.keys(cf.audio)) {
      if (typeof cf.audio[k] === "function") { origAudio[k] = cf.audio[k]; cf.audio[k] = noop; }
    }
    const origUi = {};
    for (const k of Object.keys(cf.ui)) {
      if (typeof cf.ui[k] === "function" && k !== "showDraft") { origUi[k] = cf.ui[k]; cf.ui[k] = noop; }
    }
    cf.ui.spinSlot = (slot, pay, onPaid, onDone) => { onPaid?.(); onDone?.(); };
    cf.ui.setHUD = noop;
    cf.ui.popup = noop;
    cf.ui.toast = noop;
    cf.ui.banner = noop;
    const priority = ["heal","comet","ward","triple","multiball","slots","blast","wardchain","secondwind","bombard","pairup","score","luck","jackpot","chain","magnet","radius","bounce","nudge","crit","echo","keep","prism","slow"];
    const names = {
      "House Heart":"heal","Double Down":"comet","Wardbreaker":"ward","Split Bet":"multiball","Triple Shot":"triple","Sharp Suit":"score",
      "Lucky Streak":"luck","Fat Stack":"jackpot","Chain Reaction":"chain","House Magnet":"magnet","Loaded Dice":"radius",
      "Rubber Check":"bounce","Quick Hands":"nudge","The Tell":"crit","Echo Chamber":"echo","Rain Check":"keep",
      "Long Odds":"prism","Slow Roll":"slow","Bombardier":"bombard","Second Wind":"secondwind","High Roller":"slots", "Updraft Blast":"blast","Ward Chain":"wardchain","Pair Up":"pairup",
    };
    const runs = [];
    for (let t = 0; t < cfg.trials; t += 1) {
      s.stardust = 0; s.runs = 0; s.perks = { core: 0, tilt: 0, lens: 0, twin: 0 };
      s.worldUnlocked = cfg.startWorld; s.world = cfg.startWorld;
      s.achievements = {}; s.skins = { unlocked: ["ember"], selected: "ember" };
      s.bestScore = 0; s.bestStage = 0;
      g.startRun();
      const stages = [];
      const drops = [];
      let curStage = null;
      let loopGuard = 0;
      while (g.state.mode !== "over" && loopGuard < 600) {
        loopGuard += 1;
        if (g.state.mode === "aim") {
          const st = g.state;
          const startStage = st.stageIndex;
          if (!curStage || curStage.stage !== startStage) {
            curStage = { stage: startStage, comets: st.comets, score: st.score, drops: 0, boss: Boolean(st.stage?.boss) };
          }
          const target = st.stage.pegs.find((p) => p.alive && (p.type === "ward" || p.type === "warden")) || st.stage.pegs.find((p) => p.alive);
          if (!target) { g.debugClear(); continue; }
          g.aim(target.x + (Math.random() * 2 - 1) * cfg.noise);
          const scoreBefore = st.score;
          g.drop();
          let steps = 0;
          while (g.state.mode === "drop" && steps < 1600) {
            steps += 1;
            const st2 = g.state;
            if (cfg.skill && st2.nudges > 0) {
              const live = st2.balls.find((b) => b.alive);
              if (live && live.y < -5.3) {
                const tgt = st2.stage.pegs.find((p) => p.alive && (p.type === "ward" || p.type === "warden"));
                if (tgt && (live.y < -6.3 || Math.abs(st2.gateX - live.x) > 1.2)) g.aim(tgt.x);
                g.nudge();
              }
            }
            g.update(0.05);
          }
          curStage.drops += 1;
          drops.push({ gain: Math.round(g.state.score - scoreBefore), stage: startStage });
          let dsteps = 0;
          while ((g.state.mode === "clear" || g.state.mode === "draft") && dsteps < 2000) {
            dsteps += 1;
            if (g.state.mode === "draft") {
              const cards = [...document.querySelectorAll("#cards .card")];
              if (!cards.length) break;
              let idx = 0;
              if (cfg.pick === "best") {
                let best = 999;
                cards.forEach((c, i) => {
                  const id = names[c.querySelector("h3")?.textContent] || "";
                  const rank = priority.indexOf(id);
                  if (rank >= 0 && rank < best) { best = rank; idx = i; }
                });
              }
              cards[idx].click();
              break;
            }
            g.update(0.05);
          }
          if (g.state.stageIndex > startStage) {
            curStage.cleared = true;
            curStage.dropsUsed = curStage.drops;
            curStage.scoreGain = Math.round(g.state.score - curStage.score);
            curStage.cometsAfter = g.state.comets;
            stages.push(curStage);
            curStage = null;
          }
        } else {
          g.update(0.05);
        }
      }
      const st = g.state;
      runs.push({ reached: st.stageIndex, cleared: st.mode === "over", score: Math.round(st.score), dust: st.lastOver?.dust ?? 0, comets: st.comets, stages, drops });
    }
    for (const k of Object.keys(origView)) cf.view[k] = origView[k];
    for (const k of Object.keys(origAudio)) cf.audio[k] = origAudio[k];
    for (const k of Object.keys(origUi)) cf.ui[k] = origUi[k];
      return runs;
    }, { ...cfg, trials: 1 });
    data.push(...one);
    console.log(`  ${cfg.name} ${trial + 1}/${cfg.trials} reached=${one[0]?.reached} score=${one[0]?.score} dust=${one[0]?.dust}`);
  }

  const reached = data.map((r) => r.reached).sort((a, b) => a - b);
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const dropPairs = data.flatMap((r) => r.drops);
  const dropScores = dropPairs.map((d) => d.gain).sort((a, b) => a - b);
  const median = (arr) => (arr.length ? arr[Math.floor(arr.length / 2)] : 0);
  const bossStages = data.flatMap((r) => r.stages).filter((x) => x.boss);
  const bossReached = data.reduce((n, r) => n + r.stages.filter((x) => x.boss).length, 0);
  const summary = {
    name: cfg.name,
    trials: cfg.trials,
    ms: Date.now() - t0,
    avgStage: +(sum(reached) / reached.length).toFixed(2),
    medianStage: median(reached),
    p90Stage: reached[Math.floor(reached.length * 0.9)] ?? reached[reached.length - 1],
    maxStage: Math.max(...reached),
    avgScore: Math.round(sum(data.map((r) => r.score)) / data.length),
    avgDust: +(sum(data.map((r) => r.dust)) / data.length).toFixed(1),
    avgCometsEnd: +(sum(data.map((r) => r.comets)) / data.length).toFixed(1),
    medianDropScore: median(dropScores),
    avgDropScore: Math.round(sum(dropScores) / Math.max(1, dropScores.length)),
    avgDropsPerStage: +(sum(data.flatMap((r) => r.stages).map((x) => x.dropsUsed)) / Math.max(1, data.flatMap((r) => r.stages).length)).toFixed(2),
    bossFights: bossReached,
    bossClears: bossStages.length,
  };
  const byBand = {};
  for (const d of dropPairs) {
    const band = d.stage <= 4 ? "1-4" : d.stage <= 9 ? "5-9" : d.stage <= 14 ? "10-14" : d.stage <= 19 ? "15-19" : d.stage <= 24 ? "20-24" : "25+";
    (byBand[band] ||= []).push(d.gain);
  }
  summary.dropBandMedian = Object.fromEntries(Object.entries(byBand).map(([k, v]) => [k, median(v.sort((a, b) => a - b))]));
  results.push({ ...summary, runs: data });
  console.log("DONE", cfg.name, JSON.stringify(summary));
}

fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log("wrote", OUT);
await browser.close();
server.close();
