// HOSHI HOP: GLOOMFALL browser QA.
// Usage: node scripts/test-hoshi-hop.mjs [--quick] [--no-shots]
// Serves apps/hoshi-hop and drives the real page with Playwright: load, keyboard smoke,
// idle loss + retry, full autopilot win on seed 101, 720-agent stress FPS.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_CORE, 'playwright-core', path.join(process.env.HOME || '', 'Projects/lumen-harness/node_modules/playwright-core')].filter(Boolean);
  for (const c of candidates) { try { return require(c); } catch (e) { /* next */ } }
  throw new Error('playwright-core not found; set PLAYWRIGHT_CORE');
}
const { chromium } = loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'hoshi-hop');
const SHOTS = path.join(ROOT, 'qa-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const QUICK = process.argv.includes('--quick');
const NO_SHOTS = process.argv.includes('--no-shots');
const PORT = 8931;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.png': 'image/png', '.ttf': 'font/ttf', '.glb': 'model/gltf-binary', '.md': 'text/plain; charset=utf-8' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(APP, u === '/' ? 'index.html' : u);
  if (!file.startsWith(APP) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${PORT}`;

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const home = process.env.HOME || '';
  const roots = [path.join(home, 'Library/Caches/ms-playwright'), path.join(home, '.cache/ms-playwright')];
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 5) return;
    let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === 'Google Chrome for Testing' || e.name === 'chrome-headless-shell' || e.name === 'chrome') found.push(p);
    }
  };
  for (const r of roots) walk(r, 0);
  const arm = found.filter((p) => p.includes('mac-arm64'));
  return (arm.length ? arm : found).sort().reverse()[0];
}

const results = [];
const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail: String(detail || '') }); console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const sample = (page) => page.evaluate(() => {
  const s = window.__gloomfall.state;
  return { mode: s[0] | 0, t: s[1], wave: (s[2] | 0) + 1, waveIdx: s[2] | 0, active: s[3] > 0.5, hp: s[11] | 0, hpMax: s[12] | 0, alive: s[9] | 0, peak: s[10] | 0, budget: s[7] | 0, score: Math.round(s[14]), kills: s[19] | 0, combo: s[15] | 0, best: s[17] | 0, bloom: s[18], bursts: s[21] | 0, x: s[34], y: s[35], vy: s[37], grounded: s[38] > 0.5, seed: window.__gloomfall.seed, fin: window.__gloomfall.finishVisible };
});

const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
async function open(url, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('done'), null, { timeout: 45000 });
  return page;
}

// 1. Load + real keyboard smoke.
{
  const page = await open(`${BASE}/?seed=101`);
  await page.waitForTimeout(250);
  check('page loads with no console/page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  const start = await sample(page);
  check('seed 101 arena starts at 6 lantern lights', start.seed === 101 && start.hp === 6 && start.hpMax === 6, `hp=${start.hp}/${start.hpMax}`);
  check('six lantern pips are rendered', (await page.locator('#pips .pip').count()) === 6);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(380); await page.keyboard.up('KeyD');
  const moved = await sample(page);
  check('real KeyD input moves Hoshi right', moved.x > start.x + 2, `x ${start.x.toFixed(2)} → ${moved.x.toFixed(2)}`);
  await page.keyboard.down('Space'); await page.waitForTimeout(190);
  const air = await sample(page);
  await page.keyboard.up('Space');
  check('real Space input jumps', !air.grounded && air.vy > 2 && air.y > 0.8, `y=${air.y.toFixed(2)} vy=${air.vy.toFixed(2)}`);
  await page.close();
}

// 2. Idle loss, overlay text, Same seed retry.
{
  const page = await open(`${BASE}/?seed=42`);
  const t0 = Date.now();
  let s = await sample(page);
  while (!s.fin && Date.now() - t0 < 35000) { await page.waitForTimeout(500); s = await sample(page); }
  await page.waitForTimeout(500);
  const ui = await page.evaluate(() => ({ cls: document.getElementById('clear').className, title: document.getElementById('clear-title').textContent }));
  check('idle run loses when lantern reaches zero', s.fin && s.mode === 2 && s.hp === 0, `t=${s.t.toFixed(1)}s hp=${s.hp}`);
  check('lose overlay shows the right title', ui.cls.includes('show') && ui.cls.includes('lose') && ui.title === 'The Lantern Faded', ui.title);
  if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-lose.png') });
  await page.click('#retry'); await page.waitForTimeout(450);
  const r = await sample(page);
  const shown = await page.evaluate(() => document.getElementById('clear').classList.contains('show'));
  check('Same seed resets HP, score, wave and overlay', r.seed === 42 && r.mode === 0 && r.hp === 6 && r.score === 0 && r.waveIdx === 0 && !r.fin && !shown, `hp=${r.hp} mode=${r.mode}`);
  await page.close();
}

// 3. Autopilot playthrough on seed 101 with synthetic keyboard events.
if (!QUICK) {
  const page = await open(`${BASE}/?seed=101`);
  await page.evaluate(() => {
    const gm = window.__gloomfall; const held = new Set();
    const set = (code, on) => { const has = held.has(code); if (on && !has) { held.add(code); window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); } else if (!on && has) { held.delete(code); window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true })); } };
    let jumpUntil = 0, burstAt = 0, lastBurst = 0;
    function tick(now) {
      requestAnimationFrame(tick);
      const s = gm.state; if (!s || gm.finishVisible) { for (const c of [...held]) set(c, false); return; }
      const px = s[34], py = s[35], vy = s[37], grounded = s[38] > 0.5, jumps = s[40] | 0, bloom = s[18], alive = s[9] | 0;
      let tx = 0, tw = 0, near = 0, onMe = 0;
      for (let k = 0; k < alive; k++) { const b = 64 + k * 8; const x = s[b + 1], y = s[b + 2], m = s[b + 6] | 0; const threat = m === 3 ? 4.5 : Math.max(0, 1.2 - Math.abs(x) / 6) + (Math.abs(x) < 2.6 ? 0.8 : 0); const d = Math.abs(x - px); const w = (threat + 0.3) / (1 + d * 0.22); tx += x * w; tw += w; if (d < 2.5) { near++; if (y < py + 1.1 && y > py - 0.45) onMe++; } }
      const target = tw > 0 ? tx / tw : 0; const dx = target - px; let move = Math.max(-1, Math.min(1, dx * 2.4)); if (Math.abs(dx) < 0.12 && onMe === 0) move = 0;
      set('KeyD', move > 0.3); set('KeyA', move < -0.3);
      let jumpOn = now < jumpUntil;
      if (grounded && now >= jumpUntil && (near > 0 || Math.abs(dx) < 2.6) && (s[0] | 0) === 0) { if (now - jumpUntil > 60) { jumpUntil = now + 220; jumpOn = true; } }
      else if (!grounded && jumps === 1 && vy < 1 && vy > -1.2 && near > 0 && Math.abs(dx) > 0.7 && now >= jumpUntil) { jumpUntil = now + 130; jumpOn = true; }
      set('Space', jumpOn);
      if (bloom > 0.999 && near >= 5 && now - lastBurst > 350) { lastBurst = now; burstAt = now + 50; }
      const bo = now < burstAt; if (bo && !held.has('KeyE')) set('KeyE', true); if (!bo && held.has('KeyE')) set('KeyE', false);
    }
    requestAnimationFrame(tick);
  });
  const t0 = Date.now(); let s = await sample(page); let mid = false;
  while (!s.fin && Date.now() - t0 < 115000) {
    await page.waitForTimeout(700); s = await sample(page);
    if (!mid && s.wave === 3 && s.alive > 120) { mid = true; if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-gameplay.png') }); }
  }
  if (!s.fin) { await page.waitForTimeout(1200); s = await sample(page); }
  await page.waitForTimeout(1100);
  const ui = await page.evaluate(() => ({ cls: document.getElementById('clear').className, title: document.getElementById('clear-title').textContent, score: document.getElementById('final-score').textContent, kills: document.getElementById('final-kills').textContent, meta: document.getElementById('final-meta').textContent }));
  check('autopilot wins all three waves on seed 101', s.fin && s.mode === 1 && s.wave === 3, `t=${s.t.toFixed(1)}s hp=${s.hp}/${s.hpMax} score=${s.score} kills=${s.kills}`);
  check('clear overlay reports win, score, kills and seed', ui.cls.includes('show') && !ui.cls.includes('lose') && ui.title === 'Gloomfall Cleared!' && ui.meta.includes('Seed 000101') && ui.meta.includes('Wave 3'), `${ui.title} · ${ui.meta}`);
  check('at least 1,500 Gloomlings were defeated with a large peak swarm', s.kills >= 1500 && s.peak >= 150, `kills=${s.kills} peak=${s.peak} bestCombo=${s.best} bursts=${s.bursts}`);
  if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-clear.png') });
  await page.keyboard.press('Enter'); await page.waitForTimeout(450);
  const rr = await sample(page);
  check('Enter on the clear overlay starts a fresh run', rr.mode === 0 && rr.score === 0 && rr.hp === 6 && !rr.fin, `mode=${rr.mode}`);
  await page.close();
}

// 4. 720-agent stress wave + vsync frame pacing.
{
  const page = await open(`${BASE}/?stress=1&seed=777`);
  await page.waitForFunction(() => window.__gloomfall.state[9] >= 700, null, { timeout: 45000 });
  await page.waitForTimeout(500);
  if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-stress.png') });
  const perf = await page.evaluate(() => new Promise((resolve) => {
    const ds = []; let last = performance.now(); const t0 = last;
    function f(now) { ds.push(now - last); last = now; if (now - t0 < 3500) requestAnimationFrame(f); else { const sorted = [...ds].sort((a, b) => a - b); const avg = ds.reduce((a, b) => a + b, 0) / ds.length; const w = window.__gloomfall.world; const s = window.__gloomfall.state; resolve({ fps: +(1000 / avg).toFixed(1), p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2), over33: ds.filter((d) => d > 33).length, calls: w.renderer.info.render.calls, tris: w.renderer.info.render.triangles, alive: s[9] | 0, peak: s[10] | 0 }); } }
    requestAnimationFrame(f);
  }));
  check('stress wave reaches the 720 live Gloomling cap', perf.peak >= 720 && perf.alive >= 700, `alive=${perf.alive} peak=${perf.peak}`);
  check('stress wave holds 55+ fps with few long frames', perf.fps >= 55 && perf.over33 <= 2, `${perf.fps} fps, p95 ${perf.p95}ms, >33ms=${perf.over33}, calls=${perf.calls}, tris=${(perf.tris / 1e6).toFixed(2)}M`);
  await page.close();
}

// 5. Mobile portrait touch input.
{
  const page = await open(`${BASE}/?seed=202`, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await page.waitForTimeout(300);
  const vis = await page.evaluate(() => ({ touch: getComputedStyle(document.getElementById('touch')).display, hint: getComputedStyle(document.getElementById('hint')).display, rot: getComputedStyle(document.getElementById('rotate-hint')).display }));
  check('touch controls show and keyboard hint hides on phone', vis.touch === 'flex' && vis.hint === 'none');
  check('portrait phone shows the rotate hint', vis.rot !== 'none', vis.rot);
  const before = await sample(page);
  await page.locator('[data-act="right"]').dispatchEvent('pointerdown', { pointerId: 21, pointerType: 'touch', isPrimary: true, bubbles: true });
  await page.waitForTimeout(240);
  await page.locator('[data-act="jump"]').dispatchEvent('pointerdown', { pointerId: 22, pointerType: 'touch', isPrimary: true, bubbles: true });
  await page.waitForTimeout(150);
  const during = await sample(page);
  await page.locator('[data-act="jump"]').dispatchEvent('pointerup', { pointerId: 22, pointerType: 'touch', isPrimary: true, bubbles: true });
  await page.locator('[data-act="right"]').dispatchEvent('pointerup', { pointerId: 21, pointerType: 'touch', isPrimary: true, bubbles: true });
  check('touch right + jump moves and lifts Hoshi', during.x > before.x + 0.5 && !during.grounded && during.y > 0.5, `x ${before.x.toFixed(2)} → ${during.x.toFixed(2)}, y=${during.y.toFixed(2)}`);
  if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-mobile.png') });
  await page.close();
}

check('no console or page errors across all runs', errors.length === 0, errors.slice(0, 2).join(' | '));
await browser.close();
await new Promise((r) => server.close(r));
const failed = results.filter((r) => !r.ok);
console.log(`\nHOSHI HOP QA: ${results.length - failed.length}/${results.length} passed${failed.length ? ' — FAILED: ' + failed.map((f) => f.name).join('; ') : ''}`);
process.exit(failed.length ? 1 : 0);
