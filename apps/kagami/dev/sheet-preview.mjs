// Dev preview: fast captures of sprite-sheet actors in title / hub / arena / bosses.
// usage: node apps/kagami/dev/sheet-preview.mjs [outDir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  for (const c of [process.env.PLAYWRIGHT_CORE, 'playwright-core', path.join(process.env.HOME || '', 'Projects/lumen-harness/node_modules/playwright-core')].filter(Boolean)) {
    try { return require(c); } catch { /* next */ }
  }
  throw new Error('playwright-core not found');
}
const { chromium } = loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const APP = path.join(ROOT, 'apps', 'kagami');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'qa-shots', 'sheet-preview'));
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8934;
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
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e && e.message || e)));

const shot = async (name) => { await page.locator('#view').screenshot({ path: path.join(OUT, name + '.png') }); console.log('shot', name); };

try {
  await page.goto(`http://127.0.0.1:${PORT}/index.html?step`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__KAGAMI_READY || window.__KAGAMI_FAILED, null, { timeout: 30000 });
  await page.waitForFunction(() => window.__SPRITES_READY === true, null, { timeout: 12000 }).catch(() => console.log('WARN sprites not ready'));
  await page.evaluate(() => window.__step(1));
  const info = await page.evaluate(() => ({ scene: window.__game.scene, spritesReady: Boolean(window.__SPRITES_READY) }));
  console.log('info', JSON.stringify(info));
  await shot('01-title');

  // install minimal qa helpers
  await page.evaluate(() => {
    const qa = {
      tap(a, n = 1) { window.__game.press(a); return window.__step(n); },
      clearHeld() { window.__game.release(); },
      until(cond, max = 800) { for (let i = 0; i < max; i++) { const s = window.__step(1); if (cond(s, i)) return { ok: true, steps: i + 1, s }; } return { ok: false, steps: max, s: window.__snap() }; },
      clearRoom(maxIter = 40) {
        window.__game.release(); window.__step(40); window.__game.debug.coreDebug(1, 0, 0);
        for (let i = 0; i < maxIter; i++) {
          const r = qa.until((s) => s.runScene === 3 || s.runScene === 7 || s.runScene === 8 || s.scene === 'ending', 90);
          if (r.ok) return r.s;
          window.__game.debug.coreDebug(1, 0, 0);
        }
        return window.__snap();
      },
    };
    window.__qa = qa;
  });
  // start fresh run
  await page.evaluate(() => { const h = window.__game.host; h.titleCursor = 0; window.__step(1); window.__game.press('confirm'); window.__step(2); });
  for (let i = 0; i < 4; i++) await page.evaluate(() => window.__qa.tap('confirm', 2));
  for (let i = 0; i < 6; i++) await page.evaluate(() => window.__qa.tap('confirm', 2));
  await page.evaluate(() => window.__step(70));
  await shot('02-arena-spawn');
  // let wave approach a bit and attack
  await page.evaluate(() => window.__step(40));
  await shot('03-arena-wave');
  // action shot: teleport player next to an enemy and light attack
  await page.evaluate(() => {
    const g = window.__game; const e = g.snap.enemies[0];
    if (e) { g.debug.coreDebug(11, e.x - 40, e.y); g.hold('right', true); window.__step(1); g.hold('right', false); g.press('light'); window.__step(6); }
  });
  await shot('04-action-light');
  await page.evaluate(() => { const g = window.__game; g.release(); for (let i = 0; i < 20; i++) window.__step(1); });
  // FX test shots (fresh run, before wave spawns)
  const fxShot = async (name, fn) => {
    await page.evaluate(fn);
    const dbg = await page.evaluate(() => (window.__game.vfx._fx || []).map((f) => [f.kind, +(f.age || 0).toFixed(2), f.dur, +(f.a || 0).toFixed(1), +(f.c || 0).toFixed(0)]));
    console.log('fx', name, JSON.stringify(dbg));
    await shot(name);
  };
  await fxShot('04a-fx-light', () => {
    const g = window.__game; g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 300, 260);
    g.hold('right', true); window.__step(2); g.hold('right', false);
    g.press('light'); window.__step(7);
  });
  await fxShot('04b-fx-heavy', () => {
    const g = window.__game; g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 300, 260);
    g.hold('right', true); window.__step(2); g.hold('right', false);
    g.press('heavy'); window.__step(12);
  });
  await fxShot('04c-fx-cleave', () => {
    const g = window.__game; g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 300, 260);
    g.hold('right', true); window.__step(2); g.hold('right', false);
    g.hold('heavy', true); window.__step(16);
  });
  await fxShot('04d-fx-cast', () => {
    const g = window.__game; g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 300, 260);
    g.hold('right', true); window.__step(2); g.hold('right', false); g.release();
    g.press('cast'); window.__step(4);
  });
  await fxShot('04e-fx-dash', () => {
    const g = window.__game; g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 300, 260);
    g.hold('right', true); window.__step(2); g.press('dash'); window.__step(4);
  });
  await fxShot('04f-fx-parry', () => {
    const g = window.__game; g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 300, 260);
    g.press('parry'); window.__step(5);
  });
  await fxShot('04g-fx-petalstorm', () => {
    const g = window.__game; g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 300, 260);
    g.core.setSlot(0, 0, 1); window.__step(1); g.press('skill1'); window.__step(14);
  });
  await fxShot('04h-fx-thunder', () => {
    const g = window.__game; g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 300, 260);
    g.core.setSlot(0, 11, 1); window.__step(1); g.press('skill1'); window.__step(46);
  });
  await page.evaluate(() => { const g = window.__game; g.release(); for (let i = 0; i < 30; i++) window.__step(1); });

  // hub
  await page.evaluate(() => { const g = window.__game; g.host.scene = 'hub'; g.host.hub.x = 320; g.host.hub.y = 300; window.__step(2); });
  await shot('05-hub');

  // bosses (stage 1 widow, 3 crane, 5 thief) + phase 2
  const bossShot = async (stage, tag, dialogue = 0) => {
    await page.evaluate(({ stage, dialogue }) => {
      const g = window.__game;
      g.debug.forceStage(stage);
      for (let i = 0; i < 30; i++) window.__step(1);
      for (let k = 0; k < dialogue && g.host.dialogue; k++) window.__qa.tap('confirm', 2);
    }, { stage, dialogue });
    // boss intro card (roomT ~ 0.45)
    await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 60; i++) { const s = window.__step(1); if (g.snap.header && g.snap.boss && g.snap.boss.present && g.snap.header.roomT > 0.42) break; } });
    await shot(tag + '-intro');
    await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 500; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.state === 1 && g.snap.boss.stateT > 0.25) break; } });
    await shot(tag);
  };
  await bossShot(1, '06-boss-widow');
  await page.evaluate(() => { const g = window.__game; g.debug.damageBoss(2300, 0); for (let i = 0; i < 60; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.phase === 1) break; } for (let i = 0; i < 500; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.state === 1 && g.snap.boss.stateT > 0.25) break; } });
  await shot('06b-boss-widow-p2');
  await bossShot(3, '07-boss-crane');
  await page.evaluate(() => { const g = window.__game; g.debug.damageBoss(2800, 0); for (let i = 0; i < 60; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.phase === 1) break; } for (let i = 0; i < 500; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.state === 1 && g.snap.boss.stateT > 0.25) break; } });
  await shot('07b-boss-crane-p2');
  await bossShot(5, '08-boss-thief', 4);
  await page.evaluate(() => { const g = window.__game; g.debug.damageBoss(3600, 0); for (let i = 0; i < 120; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.phase === 1) break; } for (let i = 0; i < 500; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.state === 1 && g.snap.boss.stateT > 0.25) break; } });
  await shot('08b-boss-thief-p2');

  // form 1 + parry/cast/dash snapshots in arena
  await page.evaluate(() => {
    const g = window.__game;
    g.debug.beginRun(); for (let i = 0; i < 40; i++) window.__step(1);
    g.debug.coreDebug(11, 320, 280); g.debug.coreDebug(9, 0, 0);
    g.press('flip'); window.__step(3);
  });
  await shot('09-ink-form');

  if (errors.length) console.log('ERRORS', errors.slice(0, 8));
  else console.log('no console errors');
} finally {
  await browser.close();
  server.close();
}
