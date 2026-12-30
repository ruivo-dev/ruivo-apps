// Record a real-time gameplay demo video (WebM via Playwright) of KAGAMI 9.0.
// Round 14/15: the run is played by the shared legal-input bot
// (apps/kagami/dev/demo-bot.js) from title -> Mirror Hall -> Descent ->
// cold open -> dojo -> full six-stage run -> ending, with NO debug cheats:
// no setHp, no killAll, no damageBoss. Same seed as demo-sim.mjs.
// Usage: node apps/kagami/dev/demo-video.mjs [outDir]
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
const OUT = path.resolve(process.argv[2] || '/tmp/opencode/kagami-video');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8941;
const SEED = +(process.env.DEMO_SEED || 424242);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(APP, url === '/' ? 'index.html' : url);
  if (!file.startsWith(APP)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME || '', 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined, headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`http://127.0.0.1:${PORT}/index.html?step&seed=${SEED}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__KAGAMI_READY || window.__KAGAMI_FAILED, null, { timeout: 30000 });
await page.waitForFunction(() => window.__SPRITES_READY === true, null, { timeout: 8000 }).catch(() => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mark = (s) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s] ${s}`);
const T0 = Date.now();
const ev = (fn, arg) => page.evaluate(fn, arg);
const tap = (a, wait = 120) => ev((k) => window.__game.press(k), a).then(() => sleep(wait));
const shot = (name) => page.screenshot({ path: path.join(OUT, `frame-${name}.png`) }).catch((e) => console.log('shot failed', name, e.message));
const state = () => ev(() => {
  const g = window.__game; const s = g.snap; if (!s || !s.header) {
    return { scene: g.scene, overlay: g.overlay, dia: g.host.dialogue ? g.host.dialogue.id : null, rs: -1 };
  }
  const h = s.header, p = s.player, b = s.boss;
  return {
    scene: g.scene, overlay: g.overlay, dia: g.host.dialogue ? g.host.dialogue.id : null,
    rs: h.runScene, stage: h.stage, roomT: h.roomT, wave: h.wave, kills: h.kills,
    hp: Math.round(p.hp * 10) / 10, maxHp: p.maxHp, px: Math.round(p.x), py: Math.round(p.y),
    atkKind: p.atkKind, cleave: p.atkKind === 5,
    boss: b.present ? { hp: Math.round(b.hp), maxHp: b.maxHp, phase: b.phase, state: b.state } : null,
    gates: s.choices.gates.map((x) => ({ type: x.type, x: x.x, y: x.y })),
    draft: h.runScene === 4 ? { choices: s.choices.draft, cursor: g.host.draftCursor } : null,
    dead: h.runScene === 7,
  };
});

// Install the shared bot + a deterministic frame driver (one __step per rAF,
// bot ticks every 3rd combat frame, gates are walked with held arrow keys).
await ev(demoBotMain);
await ev(() => {
  const g = window.__game;
  window.__botPolicy = 'adaptive';
  window.__bot.on = true;
  const drive = window.__drive = { on: true, simMs: 0, frames: 0 };
  window.__botClock = () => drive.simMs;
  const stepOnce = () => { drive.simMs += 1000 / 60; drive.frames += 1; window.__step(1); };
  const loop = () => {
    if (!drive.on) return;
    requestAnimationFrame(loop);
    if (drive.paused) return;
    if (g.host.dialogue || g.overlay === 'dojo') { stepOnce(); return; }
    const s = g.snap;
    if (!s || !s.header) { stepOnce(); return; }
    const rs = s.header.runScene;
    if (rs === 1 || rs === 2) {
      if (drive.frames % 3 === 0) { try { window.__botTick(); } catch (e) { /* keep alive */ } }
      stepOnce();
    } else if (rs === 3) {
      const gates = s.choices.gates;
      if (gates.length) {
        const want = gates.find((x) => x.type === 0) || gates.find((x) => x.type === 6) || gates[0];
        const p = s.player; const dx = want.x - p.x, dy = want.y - p.y, d = Math.hypot(dx, dy);
        if (d < 18) { g.hold('left', false); g.hold('right', false); g.hold('up', false); g.hold('down', false); }
        else { g.hold('right', dx > 4); g.hold('left', dx < -4); g.hold('down', dy > 4); g.hold('up', dy < -4); }
      }
      stepOnce();
    } else {
      stepOnce();
    }
  };
  requestAnimationFrame(loop);
});

// ---------- 1. title ----------
mark('title');
await sleep(2400);
await shot('title');
await tap('confirm', 250);
await sleep(750);

// ---------- 2. Mirror Hall: walk to DESERT... Descent ----------
mark('hub');
await shot('hub');
await ev(() => { window.__game.hold('right', true); window.__game.hold('up', true); });
for (let i = 0; i < 30; i++) {
  await sleep(60);
  const near = await ev(() => { const h = window.__game.host.hub; return h && h.near ? h.near.id : null; });
  if (near === 'descent') break;
}
await ev(() => { window.__game.release(); });
await sleep(120);
await shot('hub-descent');
await tap('confirm', 250);
await sleep(200);

// ---------- 3. cold open + condensed dojo ----------
let diaShots = 0;
for (let i = 0; i < 12; i++) {
  const d = await ev(() => Boolean(window.__game.host.dialogue));
  if (!d) break;
  if (diaShots === 0) { await sleep(1300); await shot('dialogue'); }
  diaShots++;
  await tap('confirm', 520);
}
mark('dojo');
let dojoShot = false;
for (let i = 0; i < 10; i++) {
  const ov = await ev(() => window.__game.overlay);
  if (ov !== 'dojo') break;
  if (!dojoShot) { await sleep(500); await shot('dojo'); dojoShot = true; }
  await tap('confirm', 260);
}
await sleep(350);
const started = await state();
console.log('run started:', JSON.stringify({ rs: started.rs, stage: started.stage, hp: started.hp }));

// ---------- 4. full run (real play, no cheats) ----------
const flags = new Set();
let draftN = 0, gatesShotStage = -1, lastStage = -1;
let ending = false, dead = false;
const runT0 = Date.now();
while (!ending && !dead && Date.now() - runT0 < 8 * 60 * 1000) {
  const st = await state();
  if (st.scene === 'ending') { ending = true; break; }
  if (st.dia) {
    if (!flags.has('dia:' + st.dia)) {
      flags.add('dia:' + st.dia);
      await sleep(1000);
      await shot('dialogue-' + st.dia);
      await tap('confirm', 600);
    } else await tap('confirm', 500);
    continue;
  }
  if (st.overlay === 'dojo') { await tap('confirm', 250); continue; }
  if (st.rs === 7 || st.dead) { dead = true; mark('DEAD at stage ' + st.stage); await shot('dead'); break; }
  if (st.rs === 1 || st.rs === 2) {
    if (st.stage !== lastStage) { lastStage = st.stage; mark((st.rs === 2 ? 'boss' : 'arena') + ' stage ' + st.stage); }
    if (st.rs === 1 && st.stage === 0 && !flags.has('combat') && st.roomT > 5) {
      flags.add('combat'); await shot('combat'); mark('combat shot');
    }
    if (st.cleave && !flags.has('cleave')) { flags.add('cleave'); await shot('cleave'); }
    if (st.rs === 2 && st.boss && st.boss.state !== 4 && st.boss.state !== 6) {
      const key = 'bintro:' + st.stage;
      if (!flags.has(key) && st.roomT > 0.24 && st.roomT < 1.6) { flags.add(key); await shot('boss-intro-stage' + st.stage); mark('boss intro ' + st.stage); }
      const pk = 'bp2:' + st.stage;
      if (!flags.has(pk) && st.boss.phase === 1) { flags.add(pk); await sleep(450); await shot('boss-p2-stage' + st.stage); mark('boss p2 ' + st.stage); }
    }
    await sleep(90);
    continue;
  }
  if (st.rs === 3) {
    if (gatesShotStage !== st.stage) {
      gatesShotStage = st.stage;
      await sleep(520);
      await shot('gates-stage' + st.stage);
      mark('gates stage ' + st.stage);
      continue;
    }
    await sleep(120);
    continue;
  }
  if (st.rs === 4) {
    draftN++;
    if (!flags.has('draft' + draftN)) {
      flags.add('draft' + draftN);
      mark('draft #' + draftN + ' stage ' + st.stage + ' cards ' + (st.draft ? st.draft.choices.map((c) => c.id).join(',') : '-'));
      await sleep(950);
      await shot('draft-' + draftN);
      if (draftN === 1) {
        await tap('right', 90); await sleep(750); await shot('draft-1b');
        await tap('right', 90); await sleep(750); await shot('draft-1c');
        await tap('left', 60); await tap('left', 90); await sleep(250);
      }
      await tap('confirm', 220);
    }
    await sleep(140);
    continue;
  }
  if (st.rs === 5) { await sleep(600); await shot('shop'); await tap('pause', 250); await sleep(200); continue; }
  if (st.rs === 6) { await sleep(650); await shot('event'); await tap('confirm', 250); await sleep(200); continue; }
  await sleep(100);
}

// ---------- 5. ending ----------
if (ending) {
  mark('ending');
  await sleep(700);
  await shot('ending');
  await sleep(3600);
}
await ev(() => { window.__drive.on = false; window.__game.release(); });
const finalState = await ev(() => {
  const g = window.__game; const s = g.snap;
  return {
    outcome: g.scene === 'ending' ? 'clear' : (s && s.header && s.header.runScene === 7 ? 'death' : 'timeout'),
    scene: g.scene, stage: s && s.header ? s.header.stage : -1, kills: s && s.header ? s.header.kills : 0,
    gil: s && s.header ? s.header.gilt : 0, hp: s && s.player ? s.player.hp : 0,
    ending: g.host.endingInfo || null,
  };
});
console.log('FINAL', JSON.stringify(finalState));
await sleep(150);
const video = page.video();
await context.close();
await browser.close();
server.close();
const videoPath = await video.path();
console.log('VIDEO', videoPath);
console.log('TOTAL', ((Date.now() - T0) / 1000).toFixed(1));
