// Captures real in-game frame strips of Hina's attack kit into a contact sheet.
// Usage: node scripts/kagami-anim-sheet.mjs  -> qa-shots/kagami-9.0-animation-sheet.png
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
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'kagami');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(APP, url === '/' ? 'index.html' : url);
  if (!file.startsWith(APP)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
const PORT = 8933;
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
function findChrome() {
  const home = process.env.HOME || '';
  for (const c of [process.env.CHROME_PATH, path.join(home, 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell')].filter(Boolean)) if (fs.existsSync(c)) return c;
  return undefined;
}
const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${PORT}/index.html?step`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__KAGAMI_READY || window.__KAGAMI_FAILED, null, { timeout: 25000 });
await page.evaluate(() => {
  const g = window.__game;
  g.meta.seen.cold_open = true; g.meta.tutorialSeen = true;
  g.host.cleanShot = true;
});

const result = await page.evaluate(() => {
  const g = window.__game;
  const view = document.getElementById('view');
  const COLS = 6, CW = 320, CH = 180;
  const rowsSpec = [];
  const DIRS = [['RIGHT', 1, 0], ['DOWN', 0, 1], ['LEFT', -1, 0], ['UP', 0, -1]];

  // Pre-build grid after we know row count.
  const captures = []; // {label, row, frames: [dataURL?]}

  function resetPlayer(dirX, dirY) {
    g.release();
    // fresh run: wave spawns at 0.55 s, rises for 0.42 s; wait for rise FX to clear,
    // then teleport to the corner furthest from all enemies.
    g.debug.beginRun();
    for (let i = 0; i < 72; i++) window.__step(1);
    const es = g.snap.enemies || [];
    let best = [320, 270], bestD = -1;
    for (const [cx, cy] of [[80, 320], [560, 320], [80, 170], [560, 170]]) {
      let md = 1e9;
      for (const e of es) md = Math.min(md, Math.hypot(e.x - cx, e.y - cy));
      if (md > bestD) { bestD = md; best = [cx, cy]; }
    }
    g.debug.coreDebug(11, best[0], best[1]);
    g.debug.coreDebug(9, 0, 0);
    // face direction by moving 1 tick
    const am = dirX > 0 ? 'right' : dirX < 0 ? 'left' : dirY > 0 ? 'down' : 'up';
    g.hold(am, true); window.__step(1); g.hold(am, false);
    g.debug.coreDebug(11, best[0], best[1]);
    window.__step(1);
  }
  function grab(row, label) {
    const p = g.snap.player;
    const sw = 213, sh = 120;
    const sx = Math.max(0, Math.min(640 - sw, Math.round(p.x - sw / 2)));
    const sy = Math.max(0, Math.min(360 - sh, Math.round(p.y - sh * 0.62)));
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const cx = c.getContext('2d'); cx.imageSmoothingEnabled = false;
    cx.drawImage(view, sx, sy, sw, sh, 0, 0, 320, 180);
    captures.push({ row, label, url: c.toDataURL('image/png') });
  }

  // --- Light chain: 4 dirs, frames at ticks 0,3,...,33 (12 frames = 2 rows each)
  for (const [name, dx, dy] of DIRS) {
    resetPlayer(dx, dy);
    for (let t = 0; t <= 33; t++) {
      if (t === 0 || t === 11 || t === 23) g.press('light');
      window.__step(1);
      if (t % 3 === 0) grab(0, `${name} LIGHT CHAIN t=${t} kind=${g.snap.player.atkKind} state=${g.snap.player.state}`);
    }
    // record rows: 2 rows per dir of 6 frames
  }
  function clipOne(name, dx, dy, setup, ticks, every, labelEvery = 1) {
    resetPlayer(dx, dy);
    setup();
    for (let t = 0; t < ticks; t++) {
      window.__step(1);
      if (t % every === 0) grab(1, `${name} t=${t} kind=${g.snap.player.atkKind} state=${g.snap.player.state}`);
    }
  }
  clipOne('HEAVY', 1, 0, () => { g.press('heavy'); }, 24, 3);
  clipOne('CLEAVE', 1, 0, () => { g.hold('heavy', true); }, 30, 3);
  clipOne('DASH ATK', 1, 0, () => { g.press('dash'); for (let i = 0; i < 3; i++) window.__step(1); g.press('light'); }, 18, 2);
  clipOne('PARRY', 1, 0, () => { g.press('parry'); }, 18, 3);
  clipOne('CAST', 1, 0, () => { g.press('cast'); }, 10, 2);
  clipOne('UP HEAVY', 0, -1, () => { g.press('heavy'); }, 24, 3);
  clipOne('DOWN CLEAVE', 0, 1, () => { g.hold('heavy', true); }, 30, 3);
  clipOne('RUN', 1, 0, () => { g.hold('right', true); }, 18, 3);
  return { captures, COLS, CW, CH };
});

// Compose the sheet inside a fresh page using the captured PNGs.
const page2 = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const sheetDataUrl = await page2.evaluate(async ({ captures, COLS, CW, CH }) => {
  const imgs = await Promise.all(captures.map((c) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = c.url; })));
  const dirRows = 8; // 4 dirs * 2 rows
  const extra = captures.filter((c) => c.row !== 0);
  const extraRows = Math.ceil(extra.length / COLS);
  const rows = dirRows + extraRows;
  const grid = document.createElement('canvas');
  grid.width = COLS * CW; grid.height = rows * CH;
  const ctx = grid.getContext('2d'); ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#070a14'; ctx.fillRect(0, 0, grid.width, grid.height);
  let gi = 0;
  for (let i = 0; i < captures.length; i++) {
    const c = captures[i], im = imgs[i];
    const col = gi % COLS, row = Math.floor(gi / COLS);
    const x = col * CW, y = row * CH;
    if (im) ctx.drawImage(im, 0, 0, 320, 180, x, y, CW, CH);
    ctx.fillStyle = 'rgba(4,6,14,0.72)'; ctx.fillRect(x, y, CW, 13);
    ctx.fillStyle = '#ffe9a8'; ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(c.label, x + 4, y + 10);
    gi++;
  }
  return grid.toDataURL('image/png');
}, result);

const out = path.join(ROOT, 'qa-shots', 'kagami-9.0-animation-sheet.png');
fs.writeFileSync(out, Buffer.from(sheetDataUrl.split(',')[1], 'base64'));
console.log('wrote', out, 'frames', result.captures.length, 'errors', errors.length);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));
await browser.close(); server.close();
