// HOSHI HOP: GLOOMFALL (Nightfall) browser QA.
// Usage: node scripts/test-hoshi-hop.mjs [--quick] [--no-shots]
// Serves apps/hoshi-hop and drives the real page with Playwright: load, keyboard smoke,
// idle loss + retry, full autopilot win on seed 101 with level-up drafts, 720-agent stress FPS.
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
const ROOT = process.env.HOSHI_ROOT ? path.resolve(process.env.HOSHI_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'hoshi-hop');
const SHOTS = process.env.HOSHI_SHOTS ? path.resolve(process.env.HOSHI_SHOTS) : path.join(ROOT, 'qa-shots');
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
  const gm = window.__gloomfall;
  return {
    mode: s[0] | 0, t: s[1], wave: (s[2] | 0) + 1, waveIdx: s[2] | 0, active: s[3] > 0.5,
    hp: s[11] | 0, hpMax: s[12] | 0, alive: s[9] | 0, peak: s[10] | 0, budget: s[7] | 0,
    score: Math.round(s[14]), kills: s[21] | 0, stomps: s[22] | 0, casts: s[23] | 0, combo: s[15] | 0, best: s[17] | 0,
    xp: s[18] | 0, xpNext: s[19] | 0, level: s[20] | 0,
    pickups: s[62] | 0,
    lvs: [s[45] | 0, s[46] | 0, s[47] | 0, s[48] | 0, s[49] | 0, s[50] | 0, s[51] | 0, s[52] | 0],
    cds: [s[53], s[54], s[55]],
    offers: [s[59] | 0, s[60] | 0, s[61] | 0],
    x: s[36], y: s[37], vy: s[39], grounded: s[40] > 0.5,
    seed: gm.seed, fin: gm.finishVisible, draft: gm.draftOpen,
  };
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

// 1. Load + real keyboard smoke + Crescent cast.
{
  const page = await open(`${BASE}/?seed=101`);
  await page.waitForTimeout(250);
  check('page loads with no console/page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  const start = await sample(page);
  check('seed 101 starts at 7 lantern lights and level 1', start.seed === 101 && start.hp === 7 && start.hpMax === 7 && start.level === 1 && start.lvs[0] === 1, `hp=${start.hp}/${start.hpMax} lv=${start.level}`);
  check('seven lantern pips are rendered', (await page.locator('#pips .pip').count()) === 7);
  check('three skill chips render (Q unlocked, E/F locked)', (await page.locator('#skill-btn-0:not(.locked)').count()) === 1 && (await page.locator('#skill-btn-1.locked').count()) === 1 && (await page.locator('#skill-btn-2.locked').count()) === 1);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(380); await page.keyboard.up('KeyD');
  const moved = await sample(page);
  check('real KeyD input moves Hoshi right', moved.x > start.x + 2, `x ${start.x.toFixed(2)} → ${moved.x.toFixed(2)}`);
  await page.keyboard.down('Space'); await page.waitForTimeout(190);
  const air = await sample(page);
  await page.keyboard.up('Space');
  check('real Space input jumps', !air.grounded && air.vy > 2 && air.y > 0.8, `y=${air.y.toFixed(2)} vy=${air.vy.toFixed(2)}`);
  await page.waitForTimeout(350);
  await page.keyboard.press('KeyQ'); await page.waitForTimeout(140);
  const cast = await sample(page);
  check('real KeyQ casts Crescent Slash on cooldown', cast.casts === 1 && cast.cds[0] > 1.8, `casts=${cast.casts} cd=${cast.cds[0].toFixed(2)}`);
  await page.close();
}

// 2. Idle loss, overlay text, Same seed retry.
{
  const page = await open(`${BASE}/?seed=42`);
  const t0 = Date.now();
  let s = await sample(page);
  while (!s.fin && Date.now() - t0 < 40000) { await page.waitForTimeout(500); s = await sample(page); }
  await page.waitForTimeout(500);
  const ui = await page.evaluate(() => ({ cls: document.getElementById('clear').className, title: document.getElementById('clear-title').textContent }));
  check('idle run loses when lantern reaches zero', s.fin && s.mode === 2 && s.hp === 0, `t=${s.t.toFixed(1)}s hp=${s.hp}`);
  check('lose overlay shows the right title', ui.cls.includes('show') && ui.cls.includes('lose') && ui.title === 'The Lantern Went Out', ui.title);
  if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-lose.png') });
  await page.click('#retry'); await page.waitForTimeout(450);
  const r = await sample(page);
  const shown = await page.evaluate(() => document.getElementById('clear').classList.contains('show'));
  check('Same seed resets HP, score, wave, level and overlay', r.seed === 42 && r.mode === 0 && r.hp === 7 && r.score === 0 && r.waveIdx === 0 && r.level === 1 && !r.fin && !shown, `hp=${r.hp} mode=${r.mode}`);
  await page.close();
}

// 3. Autopilot playthrough on seed 101 with drafts and skills.
if (!QUICK) {
  const page = await open(`${BASE}/?seed=101`);
  await page.evaluate(() => {
    const gm = window.__gloomfall; const held = new Set();
    const set = (code, on) => { const has = held.has(code); if (on && !has) { held.add(code); window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); } else if (!on && has) { held.delete(code); window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true })); } };
    const tap = (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true })); };
    let jumpUntil = 0, castCooldown = 0;
    function tick(now) {
      requestAnimationFrame(tick);
      const s = gm.state; if (!s || gm.finishVisible) { for (const c of [...held]) set(c, false); return; }
      if (gm.draftOpen || (s[0] | 0) !== 0) { set('KeyA', false); set('KeyD', false); set('Space', false); return; }
      const px = s[36], py = s[37], vy = s[39], grounded = s[40] > 0.5, jumps = s[42] | 0, alive = s[9] | 0;
      let tx = 0, tw = 0, near = 0, nearLantern = 0, ahead = 0;
      const facing = s[41], cds = [s[53], s[54], s[55]], lvs = [s[45] | 0, s[46] | 0, s[47] | 0];
      for (let k = 0; k < alive; k++) {
        const b = 64 + k * 8; const x = s[b + 1], y = s[b + 2], m = s[b + 6] | 0;
        const urgent = m === 3 ? 40 : Math.exp(-Math.abs(x) * 1.4) * 3 + (Math.abs(x) < 2.0 ? 1 : 0);
        const d = Math.abs(x - px); const w = urgent / (1 + d * 0.35); tx += x * w; tw += w;
        if (d < 2.4) near++;
        if (Math.abs(x) < 1.8) nearLantern++;
      }
      let target = tw > 0 ? tx / tw : 0; target = Math.max(-3.0, Math.min(3.0, target));
      const dx = target - px; let move = Math.max(-1, Math.min(1, dx * 2.4)); if (Math.abs(dx) < 0.12) move = 0;
      const predFacing = Math.abs(move) > 0.25 ? Math.sign(move) : facing;
      for (let k = 0; k < alive; k++) {
        const b = 64 + k * 8; const ex = s[b + 1] - px, ey = (s[b + 2] - (py + 0.55));
        const d = ex * predFacing; if (d > -0.25 && d < 2.6 && ey > -1.0 && ey < 1.55) ahead++;
      }
      set('KeyD', move > 0.25); set('KeyA', move < -0.25);
      let jumpOn = now < jumpUntil;
      if (grounded && now >= jumpUntil && (near > 0 || Math.abs(dx) < 2.5)) { jumpUntil = now + 360; jumpOn = true; }
      else if (!grounded && jumps === 1 && vy < 1.2 && vy > -1 && near > 0 && Math.abs(dx) > 0.8 && now >= jumpUntil) { jumpUntil = now + 160; jumpOn = true; }
      set('Space', jumpOn);
      if (now >= castCooldown) {
        let did = false;
        if (cds[0] <= 0.01 && ahead > 0) { tap('KeyQ'); did = true; }
        else if (lvs[1] > 0 && cds[1] <= 0.01 && alive > 0) { tap('KeyE'); did = true; }
        else if (lvs[2] > 0 && cds[2] <= 0.01 && (near > 0 || nearLantern > 0)) { tap('KeyF'); did = true; }
        if (did) castCooldown = now + 70;
      }
    }
    requestAnimationFrame(tick);
  });
  const t0 = Date.now(); let s = await sample(page); let midShot = false, draftShot = false, draftPicks = 0;
  const rank = [1, 0, 2, 3, 4, 5, 6, 7];
  while (!s.fin && Date.now() - t0 < 135000) {
    await page.waitForTimeout(280); s = await sample(page);
    if (s.draft) {
      if (!draftShot && !NO_SHOTS) {
        await page.waitForTimeout(380);
        await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-draft.png') });
        draftShot = true;
      }
      let pick = 0, best = 99;
      for (let i = 0; i < 3; i++) { const r = rank.indexOf(s.offers[i]); if (r >= 0 && r < best) { best = r; pick = i; } }
      await page.keyboard.press(`Digit${pick + 1}`);
      draftPicks++;
      await page.waitForTimeout(80);
      continue;
    }
    if (!midShot && s.wave === 3 && s.alive > 25 && s.t > 55) {
      midShot = true;
      if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-gameplay.png') });
    }
  }
  if (!s.fin) { await page.waitForTimeout(1200); s = await sample(page); }
  await page.waitForTimeout(1100);
  const ui = await page.evaluate(() => ({ cls: document.getElementById('clear').className, title: document.getElementById('clear-title').textContent, score: document.getElementById('final-score').textContent, kills: document.getElementById('final-kills').textContent, level: document.getElementById('final-level').textContent, meta: document.getElementById('final-meta').textContent }));
  check('autopilot wins all three waves on seed 101', s.fin && s.mode === 1 && s.wave === 3, `t=${s.t.toFixed(1)}s hp=${s.hp}/${s.hpMax} lvl=${s.level} score=${s.score} kills=${s.kills}`);
  check('clear overlay reports win, level and seed', ui.cls.includes('show') && !ui.cls.includes('lose') && ui.title === 'Nightfall Survived!' && ui.meta.includes('Seed 000101') && ui.meta.includes('Wave 3'), `${ui.title} · lvl ${ui.level} · ${ui.meta}`);
  check('drafts were picked and skills stayed modest', draftPicks >= 8 && s.level >= 10 && s.casts >= 40 && s.lvs[0] <= 3 && s.lvs[1] <= 3 && s.lvs[2] <= 3, `drafts=${draftPicks} lvl=${s.level} casts=${s.casts} lvs=${s.lvs.join(',')}`);
  check('at least 600 Gloomlings were defeated', s.kills >= 600 && s.best >= 10, `kills=${s.kills} bestCombo=${s.best} peak=${s.peak} stomps=${s.stomps}`);
  if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-clear.png') });
  await page.keyboard.press('Enter'); await page.waitForTimeout(450);
  const rr = await sample(page);
  check('Enter on the clear overlay starts a fresh run', rr.mode === 0 && rr.score === 0 && rr.hp === 7 && rr.level === 1 && !rr.fin, `mode=${rr.mode}`);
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

// 5. Mobile portrait touch input + tappable skill chip.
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
  await page.waitForTimeout(550);
  await page.locator('#skill-btn-0').dispatchEvent('pointerdown', { pointerId: 23, pointerType: 'touch', isPrimary: true, bubbles: true });
  await page.waitForTimeout(150);
  const cast = await sample(page);
  check('tapping the Crescent chip casts the skill on touch', cast.casts >= 1 && cast.cds[0] > 1.8, `casts=${cast.casts} cd=${cast.cds[0].toFixed(2)}`);
  if (!NO_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hoshi-hop-mobile.png') });
  await page.close();
}

check('no console or page errors across all runs', errors.length === 0, errors.slice(0, 2).join(' | '));
await browser.close();
await new Promise((r) => server.close(r));
const failed = results.filter((r) => !r.ok);
console.log(`\nHOSHI HOP QA: ${results.length - failed.length}/${results.length} passed${failed.length ? ' — FAILED: ' + failed.map((f) => f.name).join('; ') : ''}`);
process.exit(failed.length ? 1 : 0);
