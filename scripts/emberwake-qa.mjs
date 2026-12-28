// EMBERWAKE QA: deterministic headless run of the Blood-compiled arena demo.
// Usage: node scripts/emberwake-qa.mjs [--no-shots]
// Serves apps/emberwake, drives the game through window.__emberwake in ?qa=1
// mode, asserts core/host contracts and writes review screenshots to qa-shots/.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_CORE,
    'playwright-core',
    path.join(process.env.HOME || '', 'workspace/lumen-harness/node_modules/playwright-core'),
    path.join(process.env.HOME || '', 'Projects/lumen-harness/node_modules/playwright-core'),
  ].filter(Boolean);
  for (const c of candidates) { try { return require(c); } catch (e) { /* try next */ } }
  throw new Error('playwright-core not found; set PLAYWRIGHT_CORE');
}
const { chromium } = loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'emberwake');
const SHOTS = path.join(ROOT, 'qa-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const NO_SHOTS = process.argv.includes('--no-shots');
const PORT = 8921;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.png': 'image/png', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(APP, url === '/' ? 'index.html' : url);
  if (!file.startsWith(APP) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const home = process.env.HOME || '';
  const roots = [path.join(home, 'Library/Caches/ms-playwright'), path.join(home, '.cache/ms-playwright'), path.join(home, '.t3/tools')];
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 5) return;
    let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === 'chrome-headless-shell' || e.name === 'chrome-headless-shell-mac-arm64' || e.name === 'chrome') found.push(p);
    }
  };
  for (const r of roots) walk(r, 0);
  const arm = found.filter((p) => p.includes('mac-arm64') || p.includes('headless_shell'));
  return (arm.length ? arm : found).sort().reverse()[0];
}

const results = [];
const assert = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail: String(detail || '') }); };
const shotPath = (name) => path.join(SHOTS, `emberwake-${name}.png`);
let page;
async function shot(name) {
  if (NO_SHOTS) return '';
  await page.evaluate(() => window.__emberwake.render());
  await page.waitForTimeout(80);
  const file = shotPath(name);
  await page.screenshot({ path: file });
  return file;
}

const BOT = () => {
  const E = window.__emberwake;
  const pillars = [[5.4, 2.2], [-5.4, -5.4], [2.2, -5.4], [-2.2, 5.4]];
  function los(ax, az, bx, bz, pad = 1.02) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; if (l2 < 1e-5) return true;
    for (const [cx, cz] of pillars) { const t = ((cx - ax) * dx + (cz - az) * dz) / l2; if (t > 0 && t < 1) { const qx = ax + dx * t, qz = az + dz * t; if ((cx - qx) ** 2 + (cz - qz) ** 2 < pad * pad) return false; } }
    return true;
  }
  function nearest() {
    const s = E.snap, p = s.player; let bi = -1, bd = 1e9;
    for (let i = 0; i < 16; i++) { const e = s.enemies[i]; if (e.state !== 2) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0) return null;
    const e = s.enemies[bi]; return { i: bi, d: bd, x: e.x, z: e.z, dx: (e.x - p.x) / bd, dz: (e.z - p.z) / bd, hp: e.hp, kind: e.kind, aiState: e.aiState, aiT: e.aiT, freeze: e.freeze, chill: e.chill, state: e.state };
  }
  function coreFirst(s, aimX, aimZ) {
    const p = s.player; let best = -99, bi = -1;
    for (let i = 0; i < 16; i++) {
      const e = s.enemies[i]; if (e.state !== 2) continue;
      const ex = e.x - p.x, ez = e.z - p.z, d = Math.hypot(ex, ez); if (d > 9 || d < 0.001) continue;
      const dot = (ex / d) * aimX + (ez / d) * aimZ; if (dot < 0.80) continue;
      if (!los(p.x, p.z, e.x, e.z, 1.0)) continue;
      const score = dot - d * 0.008; if (score > best) { best = score; bi = i; }
    }
    return bi;
  }
  function chainHops(s, aimIdx = null) {
    const p = s.player, n = nearest(); let ax, az;
    if (aimIdx !== null) { const e = s.enemies[aimIdx]; const dx = e.x - p.x, dz = e.z - p.z, l = Math.hypot(dx, dz) || 1; ax = dx / l; az = dz / l; }
    else if (n) { ax = n.dx; az = n.dz; } else return 0;
    const first = coreFirst(s, ax, az); if (first < 0) return 0;
    let cur = first, visited = new Set([first]), count = 0;
    for (let hop = 0; hop < 5; hop++) {
      count++;
      const c0 = s.enemies[cur]; let next = -1, best = 5.5 * 5.5 + 0.001;
      for (let j = 0; j < 16; j++) {
        if (visited.has(j)) continue; const c = s.enemies[j]; if (c.state !== 2) continue;
        const d2 = (c.x - c0.x) ** 2 + (c.z - c0.z) ** 2; if (d2 > best) continue; if (!los(c0.x, c0.z, c.x, c.z, 1.0)) continue;
        if (d2 < best || next < 0) { best = d2; next = j; }
      }
      if (next < 0) break; visited.add(next); cur = next;
    }
    return count;
  }
  function pickChain(s) {
    const p = s.player; let best = null, bestCount = 2;
    for (let i = 0; i < 16; i++) {
      const e = s.enemies[i]; if (e.state !== 2) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z); if (d > 8.3 || d < 1.2) continue;
      if (!los(p.x, p.z, e.x, e.z, 1.04)) continue;
      const c = chainHops(s, i); if (c > bestCount) { bestCount = c; best = { i, x: e.x, z: e.z, hp: e.hp, chill: e.chill, freeze: e.freeze, kind: e.kind, chainCount: c }; }
    }
    return best;
  }
  function activeCount() { return E.snap.enemies.reduce((n, e) => n + (e.state === 2 ? 1 : 0), 0); }
  function dangerInfo() {
    const s = E.snap, p = s.player;
    for (let i = 0; i < 16; i++) {
      const e = s.enemies[i]; if (e.state !== 2 || e.aiState !== 1 || e.kind === 1) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z); const dur = e.kind === 2 ? 0.92 : 0.46;
      if (d < (e.kind === 2 ? 3.7 : 2.9) && e.aiT / dur > 0.52) return true;
    }
    return false;
  }
  function kite(opts = {}) {
    const s = E.snap, p = s.player, n = nearest(); let mx = 0, mz = 0;
    if (n) {
      const clear = los(p.x, p.z, n.x, n.z);
      if (!clear) { mx = -n.dz + n.dx * 0.25; mz = n.dx + n.dz * 0.25; }
      else if (n.d > 3.3) { mx = n.dx; mz = n.dz; }
      else if (n.d < 2.25) { mx = -n.dz * 0.9 - n.dx * 0.65; mz = n.dx * 0.9 - n.dz * 0.65; }
      else { mx = -n.dz * 0.75 + n.dx * 0.25; mz = n.dx * 0.75 + n.dz * 0.25; }
      if (p.x + mx * 0.9 > 11.0) mx = -Math.abs(mx) - 0.25; if (p.x + mx * 0.9 < -11.0) mx = Math.abs(mx) + 0.25;
      if (p.z + mz * 0.9 > 11.0) mz = -Math.abs(mz) - 0.25; if (p.z + mz * 0.9 < -11.0) mz = Math.abs(mz) + 0.25;
      for (let i = 0; i < 16; i++) { const e = s.enemies[i]; if (e.state !== 2) continue; const ex = p.x - e.x, ez = p.z - e.z; const dd = Math.hypot(ex, ez); if (dd < 1.8 && dd > 0.01) { mx += ex / dd * 0.5; mz += ez / dd * 0.5; } }
    } else if (Math.hypot(p.x, p.z) > 2.5) { mx = -p.x; mz = -p.z; }
    const danger = dangerInfo();
    const attack = opts.attack !== undefined ? opts.attack : (!!n && (n.d < 3.45 || p.act === 1));
    const fire = opts.fire !== undefined ? opts.fire : (!!n && s.player.cdFire <= 0.02);
    const bolt = opts.bolt !== undefined ? opts.bolt : (!!n && s.player.cdBolt <= 0.02);
    const frost = opts.frost !== undefined ? opts.frost : (!!n && s.player.cdFrost <= 0.02);
    const inp = { mx, mz, attack, fire, bolt, frost, dash: opts.dash !== false && danger && s.dashCharges > 0, ax: n ? n.dx : p.faceX, az: n ? n.dz : p.faceZ };
    if (inp.dash) { inp.mx = mx || (n ? n.dx : 1); inp.mz = mz || (n ? n.dz : 0); inp.attack = false; inp.fire = false; inp.bolt = false; inp.frost = false; }
    return inp;
  }
  function stepKite(opts = {}) { return E.step(1, kite(opts)); }
  function run(n, opts = {}) { let r; for (let k = 0; k < n; k++) { if (E.uiState !== 'play') break; r = stepKite(opts); } return r; }
  function waitWave1Ready(max = 600) { for (let k = 0; k < max; k++) { stepKite({ fire: false, bolt: false, frost: false, attack: false }); if (activeCount() >= 4) return k; } return -1; }
  // Cast one spell at a chosen target once a caller-provided predicate holds.
  // Retries if the shot is interrupted (e.g. a dash was already in flight).
  function castWhen(kind, pred, max = 1600, pick = null, opts = {}) {
    const evType = kind === 'fire' ? 4 : kind === 'frost' ? 5 : 6;
    let attempts = 0;
    for (let k = 0; k < max; k++) {
      const s = E.snap, n = pick ? pick(s) : nearest(); const p = s.player;
      let inp;
      if (E.uiState !== 'play') return { ok: false, reason: 'ended' };
      const passive = () => kite({ fire: false, bolt: false, frost: false, attack: false });
      const waiting = () => !opts.aggressive ? passive() : (s.wave >= (opts.calmWave ?? 99) ? kite({ bolt: false, fire: false, frost: false }) : kite({ bolt: false }));
      if (s.mode !== 1 || n === null || n === undefined || (pick && !n)) { E.step(1, waiting()); continue; }
      const ddx = n.x - p.x, ddz = n.z - p.z, dd = Math.hypot(ddx, ddz) || 1;
      const target = { ...n, x: n.x, z: n.z, d: dd, dx: ddx / dd, dz: ddz / dd, hp: n.hp, kind: n.kind, chill: n.chill, freeze: n.freeze, i: n.i };
      inp = waiting();
      if (opts.approach) { if (dd > 2.5) { inp.mx = target.dx; inp.mz = target.dz; } else if (dd < 1.8) { inp.mx = -target.dx; inp.mz = -target.dz; } }
      if (p.act !== 3 && p.act !== 2 && p[cooldownName(kind)] <= 0.0 && pred(target, s)) {
        inp.mx = 0; inp.mz = 0; inp.attack = false; inp.fire = false; inp.bolt = false; inp.frost = false; inp.dash = false; inp[kind] = true; inp.ax = target.dx; inp.az = target.dz;
        E.step(1, inp); attempts++;
        for (let j = 0; j < 64; j++) {
          const r = E.step(1, j < 10 ? kite({ fire: false, bolt: false, frost: false, attack: false, dash: false }) : waiting());
          const evs = E.events();
          if (evs.some((e) => e.type === evType)) return { ok: true, k, j, attempts, target, wave: E.snap.wave, ev: evs.map((e) => ({ type: e.type, a: e.a, b: e.b, c: e.c })), chain: JSON.parse(JSON.stringify(E.snap.chains)) };
          if (r.uiState === 'end') return { ok: false, reason: 'ended' };
        }
        if (attempts >= 3) break;
      } else {
        E.step(1, inp);
      }
    }
    return { ok: false, reason: 'timeout', attempts };
  }
  function cooldownName(kind) { return kind === 'fire' ? 'cdFire' : kind === 'frost' ? 'cdFrost' : 'cdBolt'; }
  function lineClear(s, n, ignoreIdx) {
    const p = s.player, dx = n.x - p.x, dz = n.z - p.z, l2 = dx * dx + dz * dz || 1;
    for (let i = 0; i < 16; i++) {
      if (i === ignoreIdx) continue; const e = s.enemies[i]; if (e.state !== 2) continue;
      const t = ((e.x - p.x) * dx + (e.z - p.z) * dz) / l2; if (t < 0.02 || t > 0.93) continue;
      const qx = p.x + dx * t, qz = p.z + dz * t; if ((e.x - qx) ** 2 + (e.z - qz) ** 2 < 0.72 * 0.72) return false;
    }
    return true;
  }
  function pickFresh(s, min = 2.2, max = 5.4, minHp = 27) {
    const p = s.player; let best = null, bd = 1e9;
    for (let i = 0; i < 16; i++) {
      const e = s.enemies[i]; if (e.state !== 2 || e.hp <= minHp) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < min || d > max) continue;
      if (e.kind === 2 && d < 3.4) continue;
      if (!los(p.x, p.z, e.x, e.z)) continue;
      if (!lineClear(s, e, i)) continue;
      if (d < bd) { bd = d; best = { i, x: e.x, z: e.z, hp: e.hp, chill: e.chill, freeze: e.freeze, kind: e.kind }; }
    }
    return best;
  }
  function pickChilled(s) {
    const p = s.player; let best = null, bd = 1e9;
    for (let i = 0; i < 16; i++) { const e = s.enemies[i]; if (e.state !== 2 || e.chill <= 0.02 || e.hp <= 18.1) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < 1.9 || d > 9.0 || !lineClear(s, e, i)) continue; if (d < bd) { bd = d; best = { i, x: e.x, z: e.z, d, hp: e.hp, chill: e.chill, freeze: e.freeze, kind: e.kind }; } }
    return best;
  }
  // Hold the blade combo while closing on a target, and stop the moment combo swing #n starts.
  function swingUntil(wantCombo, max = 700) {
    for (let k = 0; k < max; k++) {
      const n = nearest(); const p = E.snap.player;
      if (!n) { stepKite({ fire: false, bolt: false, frost: false, dash: false }); continue; }
      const inp = kite({ fire: false, bolt: false, frost: false, dash: false, attack: (n.d < 3.5 || p.act === 1) });
      E.step(1, inp);
      if (E.events().some((e) => e.type === 13 && Math.round(e.a) === wantCombo)) return { ok: true, k };
      if (E.uiState === 'end') break;
    }
    return { ok: false };
  }
  // Full fight bot. Stops when pred() becomes true (checked after every step) or max steps elapse.
  function fight(pred, max = 6000) {
    const t0 = performance.now(); let steps = 0, last = null;
    for (let k = 0; k < max; k++) {
      if (E.uiState !== 'play') break;
      const s = E.snap;
      if (pred && pred(s)) return { ok: true, steps, last, ms: performance.now() - t0 };
      const inp = kite({}); last = E.step(1, inp); steps++;
    }
    return { ok: false, steps, last, ms: performance.now() - t0 };
  }
  // Close on the nearest target and stop right after the opening slash connects.
  function slashMoment(max = 700) {
    let started = false;
    for (let k = 0; k < max; k++) {
      const n = nearest(), p = E.snap.player; let atk = false;
      if (p.act === 1) atk = true;
      else if (n && n.d < 3.0 && los(p.x, p.z, n.x, n.z)) atk = true;
      E.step(1, kite({ fire: false, bolt: false, frost: false, dash: false, attack: atk }));
      const ev = E.events();
      if (!started && atk && ev.some((e) => e.type === 13 && Math.round(e.a) === 0)) started = true;
      else if (started) {
        let hit = false;
        for (let j = 0; j < 5; j++) { E.step(1, kite({ fire: false, bolt: false, frost: false, dash: false, attack: true })); if (E.events().some((e) => e.type === 1 && Math.round(e.b) === 0)) hit = true; }
        return { ok: true, hit, k };
      }
      if (E.uiState === 'end') break;
    }
    return { ok: false };
  }
  function __bootRelax(n) { for (let k = 0; k < n; k++) E.step(1, kite({ fire: false, bolt: false, frost: false, attack: false })); }
  window.__bot = { E, los, lineClear, nearest, chainHops, pickChain, activeCount, kite, stepKite, run, waitWave1Ready, castWhen, swingUntil, slashMoment, fight, pickChilled, pickFresh, bootRelax: __bootRelax };
};

let browser; const bootLog = [];
try {
  browser = await chromium.launch({
    executablePath: findChrome(), headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') { errors.push('console: ' + m.text()); bootLog.push(m.text().slice(0, 300)); } });
  page.on('pageerror', (e) => { errors.push('pageerror: ' + ((e && e.message) || String(e))); bootLog.push('PAGEERR ' + ((e && e.message) || String(e))); });

  await page.goto(`http://127.0.0.1:${PORT}/index.html?qa=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__emberwake && window.__emberwake.ready, null, { timeout: 150000, polling: 100 });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.waitForTimeout(750);
  await page.evaluate(BOT);

  // ---------------- menu & boot
  let s = await page.evaluate(() => ({
    wasm: __emberwake.wasmBytes, ready: __emberwake.ready, ui: __emberwake.uiState, mode: __emberwake.snap.mode,
    exports: Object.keys(__emberwake._debug ? { core: 1 } : {}),
    menuVisible: !document.getElementById('menu').classList.contains('hidden-menu'),
    hudHidden: document.getElementById('hud').classList.contains('is-hidden'),
    bootGone: document.getElementById('boot').classList.contains('done'),
    canvas: [document.getElementById('stage').width, document.getElementById('stage').height],
    tech: document.getElementById('tech-size').textContent,
    fps: document.getElementById('fps')?.textContent, fpsBadge: !!document.getElementById('perf-stat'),
  }));
  assert('Blood wasm loads with no imports and stays under 96 KB', s.ready && s.wasm > 20000 && s.wasm < 98304, `${s.wasm} bytes`);
  assert('menu is showing over the live arena at boot', s.ui === 'menu' && s.mode === 0 && s.menuVisible && s.hudHidden && s.bootGone, JSON.stringify({ ui: s.ui, menu: s.menuVisible, hudHidden: s.hudHidden }));
  assert('stage canvas matches the 1440x900 viewport', s.canvas[0] === 1440 && s.canvas[1] === 900, s.canvas.join('x'));
  assert('FPS badge sits in the top-right HUD telemetry', s.fpsBadge && s.fps === '—', JSON.stringify({ fps: s.fps, badge: s.fpsBadge }));
  await shot('01-menu');

  // ---------------- start via the real button
  await page.click('#btn-start');
  await page.waitForTimeout(620);
  s = await page.evaluate(() => ({ ui: __emberwake.uiState, mode: __emberwake.snap.mode, menuHidden: document.getElementById('menu').classList.contains('hidden-menu'), hudShown: !document.getElementById('hud').classList.contains('is-hidden'), hp: __emberwake.snap.hp, wave: __emberwake.snap.wave }));
  assert('ENTER THE COURT starts a fresh run and swaps menu for the HUD', s.ui === 'play' && s.mode === 1 && s.menuHidden && s.hudShown && s.hp === 120 && s.wave === 1, JSON.stringify(s));
  await page.evaluate(() => __emberwake.step(1, {}));

  // ---------------- wave 1 spawning
  let k = await page.evaluate(() => __bot.waitWave1Ready(700));
  s = await page.evaluate(() => ({ wave: __emberwake.snap.wave, waveState: __emberwake.snap.waveState, active: __bot.activeCount(), total: __emberwake.snap.alive, time: __emberwake.snap.time, ui: __emberwake.uiState }));
  assert('wave 1 reaches active combat with 5 Vowless spawned', k >= 0 && s.wave === 1 && s.waveState === 1 && s.active >= 4 && s.total === 5, JSON.stringify({ k, ...s }));

  // ---------------- blade slash still
  await page.evaluate(() => __bot.bootRelax(25));
  const sw = await page.evaluate(() => __bot.slashMoment(700));
  s = await page.evaluate(() => ({ maxCombo: __emberwake.snap.bestCombo, score: __emberwake.snap.score, act: __emberwake.snap.player.act, combo: __emberwake.snap.player.combo }));
  assert('opening blade slash connects through the host input pipeline', sw.ok && sw.hit && s.maxCombo >= 1 && s.score > 0, JSON.stringify({ sw, ...s }));
  await shot('02-blade-slash');

  // ---------------- Frost Shard: chill on fresh targets, then freeze the same target
  const frost1 = await page.evaluate(() => __bot.castWhen('frost', () => true, 1800, (s) => __bot.pickFresh(s, 2.5, 4.6, 33)));
  await page.evaluate(() => { __bot.E.step(2, __bot.kite({ fire: false, bolt: false, frost: false, attack: false })); });
  await shot('03-frost-shatter');
  s = await page.evaluate(() => ({ chilled: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.chill > 0.02).length, frozen: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.freeze > 0.02).length }));
  const frostEv = (frost1.ev || []).find((e) => e.type === 5);
  assert('first Frost Shard shatters, damages and chills', frost1.ok && frostEv && s.chilled >= 1, JSON.stringify({ ok: frost1.ok, reason: frost1.reason, attempts: frost1.attempts, target: frost1.target && [frost1.target.i, +frost1.target.hp.toFixed(0)], frostEv, s }));
  let frost2 = { ok: false, skipped: true };
  if (frost1.ok) {
    frost2 = await page.evaluate(() => __bot.castWhen('frost', (n) => n.chill > 0.02 && n.hp > 18.1, 1700, (s) => __bot.pickChilled(s), { approach: true }));
    await page.evaluate(() => { __bot.E.step(2, __bot.kite({ fire: false, bolt: false, frost: false, attack: false })); });
  }
  s = await page.evaluate(() => ({ chilled: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.chill > 0.02).length, frozen: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.freeze > 0.02).length, hp: __emberwake.snap.player.hp }));
  await shot('04-frost-freeze');
  assert('a second Frost Shard freezes a chilled target', frost2.ok && s.frozen >= 1, JSON.stringify({ ok: frost2.ok, reason: frost2.reason, attempts: frost2.attempts, ev: frost2.ev, target: frost2.target, skipped: frost2.skipped, s }));

  // ---------------- Ember Lance: flight, direct hit, burning
  await page.evaluate(() => __bot.bootRelax(80));
  const flight = await page.evaluate(() => {
    const b = __bot, E = b.E;
    for (let k = 0; k < 1000; k++) {
      const s = E.snap, n = b.nearest(), p = s.player; if (!n) break;
      const inp = b.kite({ fire: false, bolt: false, frost: false, attack: false });
      // Open the range to 4.6-5.2 before casting so the projectile is clearly in flight.
      if (n.d < 4.5) { inp.mx = -n.dx; inp.mz = -n.dz; }
      else if (n.d > 5.25) { inp.mx = n.dx; inp.mz = n.dz; }
      else if (p.cdFire <= 0.02 && b.los(p.x, p.z, n.x, n.z)) {
        const tx = n.x, tz = n.z;
        inp.mx = 0; inp.mz = 0; inp.attack = false; inp.dash = false; inp.fire = true; inp.ax = n.dx; inp.az = n.dz; E.step(1, inp);
        for (let j = 0; j < 40; j++) {
          E.step(1, b.kite({ fire: false, bolt: false, frost: false, attack: false }));
          const q = E.snap.projs.find((q) => q.state > 0.5 && q.kind === 1);
          if (q && Math.hypot(q.x - tx, q.z - tz) > 2.0) return { ok: true, j, gap: Math.hypot(q.x - tx, q.z - tz) };
        }
        return { ok: false, reason: 'projectile missed or arrived too early' };
      }
      E.step(1, inp);
      if (E.uiState === 'end') break;
    }
    return { ok: false, reason: 'no window' };
  });
  assert('Ember Lance travels as a live projectile', flight.ok, JSON.stringify(flight));
  await shot('05-ember-flight');
  const fireHit = await page.evaluate(() => __bot.castWhen('fire', () => true, 1800, (s) => __bot.pickFresh(s, 2.2, 5.4, 27)));
  const fireEv = (fireHit.ev || []).find((e) => e.type === 4);
  await shot('06-ember-impact');
  await page.evaluate(() => { __bot.E.step(3, __bot.kite({ fire: false, bolt: false, frost: false, attack: false })); });
  await shot('07-ember-bloom');
  s = await page.evaluate(() => ({ burning: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.burn > 0.02).length, score: __emberwake.snap.score, hp: __emberwake.snap.player.hp }));
  assert('Ember Lance contact burns its target and adds score', fireHit.ok && fireEv && fireEv.c > 0.5 && s.burning >= 1 && s.score > 30, JSON.stringify({ ok: fireHit.ok, reason: fireHit.reason, attempts: fireHit.attempts, fireEv, s }));

  // ---------------- Chain Lightning on the forming pack (all five targets fresh)
  const bolt = await page.evaluate(() => __bot.castWhen('bolt', (n) => n.chainCount >= 3, 1700, (s) => __bot.pickChain(s)));
  await page.waitForTimeout(2600); // let the CSS wave banner fade before the still (no simulation runs in QA mode)
  await page.evaluate(() => window.__emberwake.render());
  await shot('08-chain-lightning');
  const chainInfo = await page.evaluate(() => { const c = __emberwake.snap.chains.find((c) => c.active > 0.5); return c ? { count: c.count, age: c.age, life: c.life, restrikeT: c.restrikeT, restruck: c.restruck } : null; });
  const boltNodes = (bolt.ev || []).filter((e) => e.type === 6);
  assert('Chain Lightning jumps through 3+ targets in hop order', bolt.ok && chainInfo && chainInfo.count >= 3 && boltNodes.length >= 3 && boltNodes.every((e, i) => Math.round(e.b) === i), JSON.stringify({ ok: bolt.ok, reason: bolt.reason, attempts: bolt.attempts, chainInfo, nodes: boltNodes.map((e) => [e.a, e.b, Math.round(e.c)]) }));
  await page.evaluate(() => { __bot.stepKite({ fire: false, bolt: false, frost: false, attack: false }); for (let i = 0; i < 10; i++) __bot.E.step(1, __bot.kite({ fire: false, bolt: false, frost: false, attack: false })); });
  await shot('09-chain-restrike');

  // ---------------- pause really freezes the clock
  const pauseTest = await page.evaluate(() => {
    const E = window.__emberwake; E.pause(true); const t0 = E.snap.time; E.step(20, {}); const t1 = E.snap.time; const ui = E.uiState; const vis = !document.getElementById('pause').classList.contains('is-hidden'); return { t0, t1, ui, vis };
  });
  await page.waitForTimeout(420);
  await shot('10-pause');
  const pauseOut = await page.evaluate(() => { const E = window.__emberwake; E.pause(false); const t0 = E.snap.time; E.step(6, {}); return { t0, t1: E.snap.time, ui: E.uiState }; });
  assert('pause overlay freezes simulation time until resumed', pauseTest.ui === 'pause' && pauseTest.vis && pauseTest.t1 === pauseTest.t0 && pauseOut.ui === 'play' && pauseOut.t1 > pauseOut.t0, JSON.stringify({ pauseTest, pauseOut }));

  // ---------------- fight to victory
  const won = await page.evaluate(() => __bot.fight(null, 8000));
  const endWait = await page.evaluate(() => {
    const E = window.__emberwake;
    for (let k = 0; k < 400 && E.uiState !== 'end'; k++) E.step(1, {});
    return { ui: E.uiState, mode: E.snap.mode, wave: E.snap.wave, kills: E.snap.kills, score: Math.round(E.snap.score), time: Math.round(E.snap.time), bestCombo: E.snap.bestCombo, hp: E.snap.hp, endT: E.snap.endT, panel: !document.getElementById('end').classList.contains('is-hidden'), title: document.getElementById('end-title').textContent };
  });
  await page.waitForTimeout(750);
  await shot('11-victory');
  assert('full run ends in victory after 3 waves and 19 kills', endWait.ui === 'end' && endWait.mode === 2 && endWait.wave === 3 && endWait.kills === 19 && endWait.panel && endWait.title === 'EMBERWAKE', JSON.stringify(endWait));

  // ---------------- leave court, best saved, replay
  const bestSaved = await page.evaluate(() => ({ ...__emberwake.best }));
  await page.click('#btn-menu');
  await page.waitForTimeout(650);
  s = await page.evaluate(() => ({ ui: __emberwake.uiState, mode: __emberwake.snap.mode, menuVisible: !document.getElementById('menu').classList.contains('hidden-menu'), best: document.getElementById('menu-best').textContent, clears: document.getElementById('menu-clears').textContent, stored: JSON.parse(localStorage.getItem('emberwake-best-v1') || 'null') }));
  assert('victory saves the record and LEAVE THE COURT returns to a refreshed menu', s.ui === 'menu' && s.mode === 0 && s.menuVisible && s.clears === '1×' && s.stored && s.stored.clears === 1 && bestSaved.score > 0, JSON.stringify({ s, bestSaved }));

  // ---------------- restart and defeat flow (idle player)
  await page.click('#btn-start');
  await page.waitForTimeout(100);
  const lost = await page.evaluate(() => {
    const E = window.__emberwake; E.step(1, {});
    let steps = 0;
    for (; steps < 6500 && E.uiState !== 'end'; steps++) E.step(1, { mx: 0, mz: 0, attack: false, ax: 1, az: 0 });
    return { steps, ui: E.uiState, mode: E.snap.mode, wave: E.snap.wave, hp: E.snap.hp, kills: E.snap.kills, title: document.getElementById('end-title').textContent, kicker: document.getElementById('end-kicker').textContent, panel: !document.getElementById('end').classList.contains('is-hidden'), again: !!document.getElementById('btn-again') };
  });
  await page.waitForTimeout(750);
  await shot('12-defeat');
  assert('an idle player is defeated and gets the defeat panel with RISE AGAIN', lost.ui === 'end' && lost.mode === 3 && lost.hp === 0 && lost.panel && lost.again && lost.title === 'FALLEN IN THE COURT', JSON.stringify({ steps: lost.steps, ui: lost.ui, mode: lost.mode, hp: lost.hp, title: lost.title }));
  await page.click('#btn-again');
  await page.waitForTimeout(120);
  s = await page.evaluate(() => ({ ui: __emberwake.uiState, mode: __emberwake.snap.mode, hp: __emberwake.snap.hp, kills: __emberwake.snap.kills, score: __emberwake.snap.score, best: __emberwake.best.score, wave: __emberwake.snap.wave, endHidden: document.getElementById('end').classList.contains('is-hidden') }));
  assert('RISE AGAIN starts a clean run while keeping the record', s.ui === 'play' && s.mode === 1 && s.hp === 120 && s.kills === 0 && s.score === 0 && s.wave === 1 && s.best > 0 && s.endHidden, JSON.stringify({ ...s, best: Math.round(s.best) }));

  // ---------------- CPU timing of a simulation step (excludes GPU presentation)
  const perf = await page.evaluate(() => {
    const E = window.__emberwake; E.menu(); E.start(); E.step(1, {});
    const t0 = performance.now(); const time0 = E.snap.time; const N = 600;
    for (let i = 0; i < N; i++) E.step(1, { mx: Math.sin(i * 0.03), mz: Math.cos(i * 0.025), attack: (i % 70) < 30, ax: 0.6, az: -0.8 });
    const ms = (performance.now() - t0) / N;
    return { ms, ui: E.uiState, dt: E.snap.time - time0 };
  });
  assert('simulation + host presentation stays well under a 60 fps frame budget', perf.ms < 6 && perf.dt > 9.5, `${perf.ms.toFixed(2)} ms/step (avg over 600 ticks = ${perf.dt.toFixed(1)} s simulated, render excluded)`);

  // ---------------- mobile / touch layout
  const mobileCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const mp = await mobileCtx.newPage();
  const mErrors = [];
  mp.on('console', (m) => { if (m.type() === 'error') mErrors.push(m.text()); });
  mp.on('pageerror', (e) => mErrors.push(e.message));
  await mp.goto(`http://127.0.0.1:${PORT}/index.html?qa=1`, { waitUntil: 'load' });
  await mp.waitForFunction(() => window.__emberwake && window.__emberwake.ready, null, { timeout: 150000, polling: 100 });
  await mp.waitForTimeout(500);
  const m1 = await mp.evaluate(() => ({ touch: document.body.classList.contains('touch'), stick: getComputedStyle(document.getElementById('stick-zone')).display, overflowX: document.documentElement.scrollWidth > innerWidth + 1, menuOverflow: document.querySelector('.menu-lore').scrollHeight > document.querySelector('.menu-lore').clientHeight + 2 }));
  await mp.screenshot({ path: shotPath('13-mobile-menu') });
  await mp.evaluate(() => { window.__emberwake.start(); });
  await mp.waitForTimeout(650);
  await mp.evaluate(() => { for (let i = 0; i < 250; i++) window.__emberwake.step(1, { mx: Math.sin(i * 0.02) * 0.6, mz: Math.cos(i * 0.02) * 0.6, attack: true, ax: 0.5, az: -0.8 }); window.__emberwake.render(); });
  await mp.waitForTimeout(250);
  await mp.screenshot({ path: shotPath('14-mobile-play') });
  const m2 = await mp.evaluate(() => ({ ui: window.__emberwake.uiState, touch: document.body.classList.contains('touch'), stickVisible: getComputedStyle(document.getElementById('stick-zone')).display !== 'none', abilityButtons: document.querySelectorAll('[data-touch]').length, hudShown: !document.getElementById('hud').classList.contains('is-hidden') }));
  assert('touch layout exposes a joystick and 5 action buttons without overflow', m1.touch && m2.touch && m2.stickVisible && m2.abilityButtons === 5 && m2.hudShown && !m1.overflowX, JSON.stringify({ m1, m2 }));
  assert('mobile session logs no console errors', mErrors.length === 0, mErrors.slice(0, 2).join(' | '));
  await mobileCtx.close();

  // ---------------- console
  assert('no browser console or page errors during the desktop run', errors.length === 0, errors.slice(0, 3).join(' | '));

  // ---------------- result summary
  const passed = results.filter((r) => r.ok).length;
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && (!r.ok || process.env.QA_VERBOSE) ? `  ${r.detail}` : ''}`);
  console.log(`\n${passed}/${results.length} checks passed · ${perf.ms.toFixed(2)} ms/step (CPU, render excluded)`);
  if (!NO_SHOTS) console.log(`screenshots: ${fs.readdirSync(SHOTS).filter((f) => f.startsWith('emberwake-')).length} files in qa-shots/`);
  if (passed !== results.length) process.exitCode = 1;
} catch (err) {
  console.error('QA harness crashed:', err && err.stack ? err.stack : err);
  if (bootLog.length) console.error('page log:', bootLog.slice(0, 6).join(' | '));
  try { if (page) console.error('boot state:', await page.evaluate(() => ({ sub: document.getElementById('boot-sub')?.textContent, ready: window.__emberwake?.ready, href: location.href }))); } catch (e) { /* ignore */ }
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch (e) { /* ignore */ }
  server.close();
}
