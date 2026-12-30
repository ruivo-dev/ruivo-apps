// Offline balance simulator: drives the real game with the shared legal-input
// bot (apps/kagami/dev/demo-bot.js) on the deterministic ?step harness.
// No debug hooks, no cheats. Used for balance tuning and demo verification.
//
// Usage: node apps/kagami/dev/demo-sim.mjs [--seed=424242] [--weapon=0]
//          [--policy=adaptive|basic] [--pick=0|1|2|rand] [--max-min=12] [--verbose]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { demoBotMain } from './demo-bot.js';

const require = createRequire(import.meta.url);
const { chromium } = (() => {
  for (const c of [process.env.PLAYWRIGHT_CORE, 'playwright-core', path.join(process.env.HOME || '', 'Projects/lumen-harness/node_modules/playwright-core')].filter(Boolean)) {
    try { return require(c); } catch { /* next */ }
  }
  throw new Error('playwright-core not found');
})();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const APP = path.join(ROOT, 'apps', 'kagami');
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
}));
const SEED = +(args.seed || 424242);
const WEAPON = +(args.weapon || 0);
const POLICY = String(args.policy || 'adaptive');
const PICK = String(args.pick || '0');
const MAX_MIN = +(args['max-min'] || 12);
const VERBOSE = Boolean(args.verbose);
const PORT = 8963;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(APP, url === '/' ? 'index.html' : url);
  if (!file.startsWith(APP)) { res.writeHead(403); res.end(); return; }
  if (!fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME || '', 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined, headless: true, args: ['--no-sandbox', '--mute-audio'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`http://127.0.0.1:${PORT}/index.html?step&seed=${SEED}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__KAGAMI_READY || window.__KAGAMI_FAILED, null, { timeout: 30000 });
await page.evaluate(demoBotMain);
const result = await page.evaluate(({ opts }) => {
  const g = window.__game;
  window.__SKIP_DRAW = true;
  window.__botPolicy = opts.policy;
  let simMs = 0;
  window.__botClock = () => simMs;
  const ms = g.meta; if (opts.weapon) { ms.weapon = opts.weapon | 0; }
  g.host.meta.weapon = opts.weapon | 0;
  const press = (k) => g.press(k);
  const step = (n = 1) => { for (let i = 0; i < n; i++) window.__step(1); };
  let frames = 0;
  const log = [];
  const events = [];
  const maxFrames = Math.round(opts.maxMin * 60 * 60);
  // title -> hub
  press('confirm'); step(3);
  // hub: walk to descent
  let guard = 0;
  while (g.scene === 'hub' && guard++ < 480) {
    g.hold('right', true); g.hold('up', true); step(1);
    if (g.host.hub.near && g.host.hub.near.id === 'descent') break;
  }
  g.release(); step(1); press('confirm'); step(3);
  window.__botStart();
  let lastDia = null, lastOverlay = null;
  let lastStageKey = '', lastRs = -1, stageStartFrame = 0, draftN = 0, deathN = 0, retryUsed = 0;
  let pickTarget = 0;
  const stats = { hitsTaken: 0, dmgToBoss: 0, lastHp: 8 };
  let prevHp = 8;
  let done = false, outcome = 'timeout';
  while (frames < maxFrames && !done) {
    // dialogue / dojo / overlays need confirm
    if (g.host.dialogue) {
      if (lastDia !== g.host.dialogue.id) { lastDia = g.host.dialogue.id; events.push(`dia:${lastDia}@${(frames / 60).toFixed(1)}s`); }
      press('confirm'); step(3); frames += 3; simMs += 50; continue;
    }
    if (g.overlay === 'dojo') { press('confirm'); step(3); frames += 3; simMs += 50; lastOverlay = 'dojo'; continue; }
    if (g.scene === 'ending') { outcome = 'clear'; done = true; break; }
    const s = g.snap;
    if (!s || !s.header) { step(1); frames++; simMs += 16.7; continue; }
    const h = s.header;
    if (h.runScene === 7) {
      outcome = 'death'; deathN++;
      events.push(`DEATH stage${h.stage} wave${h.wave} @${(frames / 60).toFixed(1)}s`);
      break;
    }
    if (h.runScene === 3) {
      // gates: walk into the chosen ring (BOON first if present, else first)
      const gates = s.choices.gates;
      if (!gates.length) { step(1); frames++; simMs += 16.7; continue; }
      const want = gates.find((x) => x.type === 0) || gates.find((x) => x.type === 6) || gates[0];
      const p = s.player;
      const dx = want.x - p.x, dy = want.y - p.y, d = Math.hypot(dx, dy);
      if (d < 18) { g.hold('left', false); g.hold('right', false); g.hold('up', false); g.hold('down', false); }
      else {
        g.hold('right', dx > 4); g.hold('left', dx < -4);
        g.hold('down', dy > 4); g.hold('up', dy < -4);
      }
      step(1); frames++; simMs += 16.7; continue;
    }
    if (h.runScene === 4) {
      // draft: wait a moment, optionally cycle, confirm
      draftN++;
      const c = s.choices.draft;
      let target = opts.pick === 'rand' ? (draftN * 7 + (opts.seed | 0)) % Math.max(1, c.length) : Math.max(0, Math.min(c.length - 1, +opts.pick || 0));
      for (let i = 0; i < target; i++) { press('right'); step(2); }
      step(8);
      if (draftN === 1 || opts.verbose) events.push(`draft#${draftN} stage${h.stage}: ${c.map((x) => x.id).join(',')} -> pick ${target} (${c[target] && c[target].id})`);
      press('confirm'); step(4); frames += 6; simMs += 100;
      continue;
    }
    if (h.runScene === 5) { step(2); press('back'); step(4); frames += 6; simMs += 100; continue; }
    if (h.runScene === 6) {
      if (opts.verbose) events.push(`event#${s.choices.eventId} stage${h.stage}`);
      step(6); press('confirm'); step(4); frames += 10; simMs += 166; continue;
    }
    if (h.runScene === 1 || h.runScene === 2) {
      const key = `${h.stage}:${h.runScene === 2 ? 'boss' : 'arena'}`;
      if (key !== lastStageKey) {
        if (lastStageKey) {
          const b = s.boss;
          events.push(`  ${lastStageKey} done in ${((frames - stageStartFrame) / 60).toFixed(1)}s hp=${Math.round(lastHp * 10) / 10}/${s.player.maxHp} kills=${h.kills}`);
        }
        lastStageKey = key; stageStartFrame = frames;
        events.push(`stage ${h.stage} ${h.runScene === 2 ? 'BOSS' : 'arena'} start @${(frames / 60).toFixed(1)}s hp=${s.player.hp}/${s.player.maxHp} lv=${Array.from(s.choices.lv).map((v, i) => v ? `${i}:${v}` : '').filter(Boolean).join(' ') || '-'}`);
      }
      lastHp = s.player.hp;
      if (frames % 3 === 0) window.__botTick();
      const hpNow = s.player.hp;
      if (hpNow < prevHp - 0.01) {
        stats.hitsTaken++;
        if (opts.verbose) events.push(`    HIT @${(frames / 60).toFixed(2)}s hp=${hpNow} p=(${Math.round(s.player.x)},${Math.round(s.player.y)}) dash=${s.player.dashCharges} boss=${s.boss && s.boss.present ? `${s.boss.moveId}/${s.boss.state}@(${Math.round(s.boss.x)},${Math.round(s.boss.y)})` : '-'} tel=${(s.telegraphs || []).map((t) => `${t.shape}:${t.style}:${t.kind}:${((t.dur - t.t) * 1000).toFixed(0)}ms`).join('|')}`);
      }
      prevHp = hpNow;
      step(1); frames++; simMs += 16.7;
      continue;
    }
    step(1); frames++; simMs += 16.7;
  }
  window.__botStop();
  const s = g.snap;
  return {
    outcome, frames, gameSec: Math.round(frames / 60 * 10) / 10, realTime: Math.round(s.header.runTime * 10) / 10,
    stage: s.header.stage, kills: s.header.kills, gilt: s.header.gilt, moonBonus: s.header.moonBonus,
    hp: s.player.hp, maxHp: s.player.maxHp, bossHp: s.boss && s.boss.present ? Math.round(s.boss.hp) : 0, weapon: s.player.weapon, drafts: draftN,
    hitsTaken: stats.hitsTaken, lv: Array.from(s.choices.lv).map((v, i) => v ? `${i}:${v}` : '').filter(Boolean).join(' '),
    events, errors: [],
  };
}, { opts: { weapon: WEAPON, policy: POLICY, pick: PICK, maxMin: MAX_MIN, verbose: VERBOSE, seed: SEED } });
console.log(JSON.stringify(result, null, 1));
await browser.close();
server.close();
