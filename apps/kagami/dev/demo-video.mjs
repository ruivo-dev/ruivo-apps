// Record a real-time gameplay demo video (WebM via Playwright) of KAGAMI 9.0.
// Usage: node apps/kagami/dev/demo-video.mjs [outDir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm', '.wav': 'audio/wav' };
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
const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined, headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`http://127.0.0.1:${PORT}/index.html?step&seed=424242`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__KAGAMI_READY || window.__KAGAMI_FAILED, null, { timeout: 30000 });
await page.waitForFunction(() => window.__SPRITES_READY === true, null, { timeout: 8000 }).catch(() => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mark = (s) => console.log(`[${((Date.now() - T0) / 1000).toFixed(2)}s] ${s}`);
const T0 = Date.now();
const ev = (fn, arg) => page.evaluate(fn, arg);
const tap = (a, wait = 90) => ev((k) => window.__game.press(k), a).then(() => sleep(wait));

// start real-time driver: one game tick + render per animation frame
await ev(() => {
  window.__driveOn = true;
  const loop = () => { if (!window.__driveOn) return; try { window.__step(1); } catch (e) { /* ignore */ } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});

// ---------- 1. title (0-3.2s) ----------
mark('title');
await sleep(2700);
await page.screenshot({ path: path.join(OUT, 'frame-title.png') });
await tap('confirm', 120);
await sleep(450);

// ---------- 2. cold-open dialogue: Kiku + Hina portraits ----------
mark('dialogue');
const dia = await ev(() => Boolean(window.__game.host.dialogue));
if (dia) {
  await sleep(1150); await tap('confirm', 120);
  await sleep(850); await tap('confirm', 120);
  await sleep(900); await tap('confirm', 120);
  await sleep(750); await tap('confirm', 120);
  await sleep(220);
}
// dojo pages: dismiss quickly (still shows a flash of the panel)
for (let i = 0; i < 8; i++) {
  const ov = await ev(() => window.__game.overlay);
  if (ov !== 'dojo') break;
  await sleep(140); await tap('confirm', 80);
}
await sleep(250);

// ---------- 3. arena combat (bot fights for real inputs) ----------
mark('arena combat');
await ev(() => { try { window.__game.debug.grantSkill(0, 1); window.__game.debug.setHp(8); } catch (e) {} });
// combat bot: walks toward nearest target, taps light, keeps the keeper alive via hp refresh
await ev(() => {
  const held = { left: false, right: false, up: false, down: false };
  const setDir = (g, k, v) => { if (held[k] !== v) { held[k] = v; g.hold(k, v); } };
  window.__bot = { on: true, lastLight: 0, heavyUntil: 0, lastCast: 0, lastDash: 0, dashAt: 0 };
  window.__botTimer = setInterval(() => {
    const g = window.__game; const b = window.__bot;
    if (!b || !b.on || !g || !g.snap) return;
    const rs = g.snap.header ? g.snap.header.runScene : 0;
    if (rs !== 1 && rs !== 2) { for (const k of Object.keys(held)) setDir(g, k, false); return; }
    const p = g.snap.player; if (!p) return;
    g.debug.setHp(8);
    let tx = null, ty = null, bd = 1e9;
    for (const e of g.snap.enemies || []) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; tx = e.x; ty = e.y; } }
    const bo = g.snap.boss;
    if (tx == null && bo && bo.present) { tx = bo.x; ty = bo.y; bd = Math.hypot(tx - p.x, ty - p.y); }
    const now = performance.now();
    if (tx != null) {
      const dx = tx - p.x, dy = ty - p.y;
      const um = Math.hypot(dx, dy) || 1;
      const near = bd < 54;
      setDir(g, 'right', !near && dx > 16);
      setDir(g, 'left', !near && dx < -16);
      setDir(g, 'down', !near && dy > 16);
      setDir(g, 'up', !near && dy < -16);
      if (now > b.heavyUntil) {
        // Hades cadence: light chain at swing rhythm, periodic dash through
        // the target into a dash-strike, cast on cooldown.
        if (now - b.lastLight > 250) { g.press('light'); b.lastLight = now; }
      }
      if (bd < 125 && bd > 34 && now - b.lastDash > 1250) {
        g.press('dash'); b.lastDash = now; b.dashAt = now;
      } else if (b.dashAt && now - b.dashAt > 75) {
        g.press('light'); b.lastLight = now; b.dashAt = 0;
      }
      if (bd < 115 && now - b.lastCast > 1400) { g.press('cast'); b.lastCast = now; }
    } else {
      for (const k of Object.keys(held)) setDir(g, k, false);
    }
  }, 55);
});
const combat = async () => {
  await sleep(1500);
  await tap('cast', 100);
  await sleep(700);
  await tap('skill1', 100);              // Petal Storm nova
  await sleep(1100);
  await page.screenshot({ path: path.join(OUT, 'frame-combat.png') });
  // Hades II movement: dash -> keep holding to Sprint across the arena.
  await ev(() => { window.__game.hold('right', true); window.__game.hold('dash', true); window.__game.press('dash'); });
  await sleep(540);
  await ev(() => { window.__game.hold('right', false); window.__game.hold('dash', false); });
  await sleep(480);
  // heavy -> cleave hold
  await ev(() => { window.__game.hold('heavy', true); window.__bot.heavyUntil = performance.now() + 900; });
  await sleep(650);
  await page.screenshot({ path: path.join(OUT, 'frame-cleave.png') });
  await sleep(260);
  await ev(() => { window.__game.hold('heavy', false); });
  await sleep(300);
};
await combat();
await sleep(900);
// finish the remaining waves quickly so gates open (keep bot fighting until clear)
for (let i = 0; i < 30; i++) {
  const s = await ev(() => ({ rs: window.__game.snap.header.runScene, stage: window.__game.snap.header.stage }));
  if (s.rs === 3) break;
  await ev(() => window.__game.debug.killAll());
  await sleep(240);
}
await ev(() => { const b = window.__bot; if (b) b.on = false; ['left','right','up','down','heavy'].forEach(k => { try { window.__game.hold(k, false); } catch (e) {} try { window.__game.release(); } catch (e) {} }); });
mark('gates');
await sleep(900);
await page.screenshot({ path: path.join(OUT, 'frame-gates.png') });

// ---------- 4. boon draft: cycle patron art KIKU -> MIRROR -> WIDOW ----------
mark('draft');
await ev(() => { const g = window.__game; const gt = g.snap.choices.gates[0]; g.debug.coreDebug(11, gt.x, gt.y); });
for (let i = 0; i < 40; i++) { const rs = await ev(() => window.__game.snap.header.runScene); if (rs === 4) break; await sleep(60); }
await sleep(1300);
await page.screenshot({ path: path.join(OUT, 'frame-draft-kiku.png') });
await tap('right', 80); await sleep(1150);
await page.screenshot({ path: path.join(OUT, 'frame-draft-mirror.png') });
await tap('right', 80); await sleep(1300);
await page.screenshot({ path: path.join(OUT, 'frame-draft-widow.png') });
await tap('left', 60); await tap('left', 80); await sleep(350);
await tap('confirm', 100);
mark('boss widow');
await sleep(900);

// ---------- 5. Bell Widow intro + fight + phase 2 ----------
// wait for boss intro card moment
for (let i = 0; i < 60; i++) {
  const r = await ev(() => ({ rs: window.__game.snap.header.runScene, rt: window.__game.snap.header.roomT || 0, bp: window.__game.snap.boss && window.__game.snap.boss.present }));
  if (r.rs === 2 && r.bp && r.rt > 0.22) break;
  await sleep(50);
}
await sleep(420);
await page.screenshot({ path: path.join(OUT, 'frame-boss-intro.png') });
await sleep(450);
// resume bot for boss fight
await ev(() => { if (window.__bot) window.__bot.on = true; });
await sleep(1400);
await tap('cast', 80); await sleep(700);
await tap('skill1', 80); await sleep(1100);
await page.screenshot({ path: path.join(OUT, 'frame-boss-widow.png') });
await sleep(500);
// force phase 2 (wait for invulnerability to clear before the killing blow)
await ev(() => window.__game.debug.damageBoss(2300, 0));
await sleep(1700);
await page.screenshot({ path: path.join(OUT, 'frame-boss-widow-p2.png') });
await sleep(700);
for (let i = 0; i < 40; i++) { const r = await ev(() => ({ st: window.__game.snap.boss && window.__game.snap.boss.state, ph: window.__game.snap.boss && window.__game.snap.boss.phase })); if (r.ph === 1 && r.st !== 4 && r.st !== 6) break; await sleep(80); }
// kill widow -> gates (small debug ticks keep overkill damage numbers tiny)
await ev(() => { const g = window.__game; for (let i = 0; i < 3000; i++) { const b = g.snap.boss; if (!b || !b.present || b.hp <= 0 || g.snap.header.runScene === 3) break; g.debug.damageBoss(8); } });
for (let i = 0; i < 60; i++) { const r = await ev(() => ({ rs: window.__game.snap.header.runScene, hp: window.__game.snap.boss && window.__game.snap.boss.hp })); if (r.rs === 3 || (r.hp !== undefined && r.hp <= 0)) break; await sleep(80); }
await sleep(600);

// ---------- 6. Mirror Thief final boss: dialogue -> intro -> P1 -> fox P2 -> ending ----------
mark('final boss');
await ev(() => { const b = window.__bot; if (b) b.on = false; window.__game.release(); window.__game.debug.forceStage(5); });
await sleep(350);
// skip thief dialogue quickly (show first line briefly)
for (let i = 0; i < 6; i++) {
  const d = await ev(() => Boolean(window.__game.host.dialogue));
  if (!d) break;
  await sleep(i === 0 ? 750 : 130);
  await tap('confirm', 90);
}
await sleep(450);
for (let i = 0; i < 80; i++) {
  const r = await ev(() => ({ rs: window.__game.snap.header.runScene, rt: window.__game.snap.header.roomT || 0, bp: window.__game.snap.boss && window.__game.snap.boss.present }));
  if (r.rs === 2 && r.bp && r.rt > 0.25) break;
  await sleep(50);
}
await page.screenshot({ path: path.join(OUT, 'frame-final-intro.png') });
await sleep(700);
await ev(() => { if (window.__bot) window.__bot.on = true; });
await sleep(1600);
await page.screenshot({ path: path.join(OUT, 'frame-thief-p1.png') });
await sleep(700);
await ev(() => window.__game.debug.damageBoss(3600, 0));
for (let i = 0; i < 60; i++) { const r = await ev(() => ({ st: window.__game.snap.boss && window.__game.snap.boss.state, ph: window.__game.snap.boss && window.__game.snap.boss.phase })); if (r.ph === 1 && r.st !== 4) break; await sleep(80); }
await sleep(1100);
await page.screenshot({ path: path.join(OUT, 'frame-thief-p2.png') });
await sleep(900);
for (let i = 0; i < 40; i++) { const r = await ev(() => ({ st: window.__game.snap.boss && window.__game.snap.boss.state })); if (r.st !== 4 && r.st !== 6) break; await sleep(80); }
await ev(() => { const b = window.__bot; if (b) { b.on = false; } const g = window.__game; g.release(); for (let i = 0; i < 4000; i++) { const bo = g.snap.boss; if (!bo || !bo.present || bo.hp <= 0 || g.snap.header.runScene === 3) break; g.debug.damageBoss(8); } });
// wait for ending
for (let i = 0; i < 100; i++) { const sc = await ev(() => window.__game.host.scene); if (sc === 'ending') break; await sleep(80); }
mark('ending');
await sleep(700);
await page.screenshot({ path: path.join(OUT, 'frame-ending.png') });
await sleep(3200);
mark('done');
await ev(() => { window.__driveOn = false; });
await sleep(120);
const video = page.video();
await context.close();
await browser.close();
server.close();
const videoPath = await video.path();
console.log('VIDEO', videoPath);
console.log('TOTAL', ((Date.now() - T0) / 1000).toFixed(1));
