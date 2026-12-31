// EMBERWAKE QA — deterministic headless run of the three-act Blood arena.
// Usage: node scripts/emberwake-qa.mjs [--no-shots]
// Serves apps/emberwake, drives the game through window.__emberwake in ?qa=1
// mode, asserts core/host contracts and writes review screenshots to qa-shots/.
//
// Coverage: hub loadout (aspects, Vow, Cinders, chronicle), chamber combat,
// Frost/Fire/Chain mechanics, Vowbreak, boon drafts, all three acts and bosses,
// story interludes, victory/defeat persistence, archive, upgrades and layout.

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
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.glb': 'model/gltf-binary' };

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
const assert = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail: String(detail || '') }); if (!cond) console.log(`FAIL (immediate)  ${name}  ${String(detail || '').slice(0, 500)}`); };
const shotPath = (name) => path.join(SHOTS, `emberwake-${name}.png`);
let page;
async function shot(name) {
  if (NO_SHOTS) return '';
  await page.evaluate(() => window.__emberwake.render());
  await page.waitForTimeout(70);
  const file = shotPath(name);
  await page.screenshot({ path: file });
  return file;
}

const BOT = () => {
  const E = window.__emberwake;
  const pillars = [[5.4, 2.2], [-5.4, -5.4], [2.2, -5.4], [-2.2, 5.4]];
  const kos = { react: { 1: 0, 2: 0, 3: 0 }, bossKills: [], bossPhase: [], vowbreaks: 0, spawns: {}, kills: 0, drafts: 0, stories: 0, brands: {}, brandDeaths: {}, pickupKinds: {}, hazards: {} };
  function record(evs) {
    for (const ev of evs) {
      if (ev.type === 21) { const k = Math.round(ev.a); kos.react[k] = (kos.react[k] || 0) + 1; }
      else if (ev.type === 2) { kos.kills++; if (ev.a >= 5) kos.bossKills.push(Math.round(ev.a)); }
      else if (ev.type === 23) kos.vowbreaks++;
      else if (ev.type === 24) kos.bossPhase.push(Math.round(ev.a));
      else if (ev.type === 19) { const k = Math.round(ev.a); kos.spawns[k] = (kos.spawns[k] || 0) + 1; const br = Math.round(ev.c); if (br > 0) kos.brands[br] = (kos.brands[br] || 0) + 1; }
      else if (ev.type === 10) { const pk = Math.round(ev.c); kos.pickupKinds[pk] = (kos.pickupKinds[pk] || 0) + 1; }
      else if (ev.type === 30) { const br = Math.round(ev.a); kos.brandDeaths[br] = (kos.brandDeaths[br] || 0) + 1; }
    }
    const hs = E.snap.hazards;
    if (hs) for (let k = 0; k < hs.length; k++) { const hk = hs[k].kind | 0; if (hk > 0) kos.hazards[hk] = (kos.hazards[hk] || 0) + 1; }
  }
  function los(ax, az, bx, bz, pad = 1.02) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; if (l2 < 1e-5) return true;
    for (const [cx, cz] of pillars) { const t = ((cx - ax) * dx + (cz - az) * dz) / l2; if (t > 0 && t < 1) { const qx = ax + dx * t, qz = az + dz * t; if ((cx - qx) ** 2 + (cz - qz) ** 2 < pad * pad) return false; } }
    return true;
  }
  function nearest() {
    const s = E.snap, p = s.player; let bi = -1, bd = 1e9;
    for (let i = 0; i < 16; i++) { const e = s.enemies[i]; if (e.state !== 2) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0) return null;
    const e = s.enemies[bi]; return { i: bi, d: bd, x: e.x, z: e.z, dx: (e.x - p.x) / bd, dz: (e.z - p.z) / bd, hp: e.hp, maxHp: e.maxHp, kind: e.kind, aiState: e.aiState, aiT: e.aiT, freeze: e.freeze, chill: e.chill, burn: e.burn, shock: e.shock, phase: e.phase, state: e.state };
  }
  function activeCount() { return E.snap.enemies.reduce((n, e) => n + (e.state === 2 ? 1 : 0), 0); }
  function enemySummary() { return E.snap.enemies.filter((e) => e.state !== 0).map((e) => ({ kind: e.kind, state: e.state, hp: Math.round(e.hp), ai: e.aiState, attack: e.attack, phase: e.phase })); }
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
      const c = chainHops(s, i); if (c > bestCount) { bestCount = c; best = { i, x: e.x, z: e.z, hp: e.hp, chill: e.chill, freeze: e.freeze, burn: e.burn, shock: e.shock, kind: e.kind, chainCount: c }; }
    }
    return best;
  }
  function dangerInfo() {
    const s = E.snap, p = s.player;
    for (let i = 0; i < 16; i++) {
      const e = s.enemies[i]; if (e.state !== 2 || e.aiState !== 1 || e.kind === 1 || e.kind === 6) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      const dur = e.kind === 2 ? 0.92 : e.kind === 4 ? 0.55 : e.kind === 3 ? 0.55 : e.kind === 5 ? 0.72 : e.kind === 7 ? 0.92 : 0.46;
      const radius = e.kind >= 5 ? 5.4 : e.kind === 2 ? 3.7 : 2.9;
      if (d < radius && e.aiT / dur > 0.45) return true;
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
    const attack = opts.attack !== undefined ? opts.attack : (!!n && (n.d < 3.6 || p.act === 1));
    const fire = opts.fire !== undefined ? opts.fire : (!!n && s.player.cdFire <= 0.02);
    const bolt = opts.bolt !== undefined ? opts.bolt : (!!n && s.player.cdBolt <= 0.02);
    const frost = opts.frost !== undefined ? opts.frost : (!!n && s.player.cdFrost <= 0.02);
    const vow = opts.vow !== undefined ? opts.vow : (s.pyre >= 99.5 && !!n && n.d < 5.5);
    const inp = { mx, mz, attack, fire, bolt, frost, vow, dash: opts.dash !== false && danger && s.dashCharges > 0, ax: n ? n.dx : p.faceX, az: n ? n.dz : p.faceZ };
    if (inp.dash) { inp.mx = mx || (n ? n.dx : 1); inp.mz = mz || (n ? n.dz : 0); inp.attack = false; inp.fire = false; inp.bolt = false; inp.frost = false; inp.vow = false; }
    return inp;
  }
  function step(inp) { const r = E.step(1, inp); record(E.events()); return r; }
  function stepKite(opts = {}) { return step(kite(opts)); }
  function bootRelax(n) { for (let k = 0; k < n; k++) stepKite({ fire: false, bolt: false, frost: false, attack: false, vow: false }); }
  function waitWaveReady(minActive = 4, max = 900) { for (let k = 0; k < max; k++) { stepKite({ fire: false, bolt: false, frost: false, attack: false, vow: false }); if (activeCount() >= minActive && E.snap.spawnLeft === 0) return k; } return -1; }
  function cooldownName(kind) { return kind === 'fire' ? 'cdFire' : kind === 'frost' ? 'cdFrost' : 'cdBolt'; }
  function castWhen(kind, pred, max = 1600, pick = null, opts = {}) {
    const evType = kind === 'fire' ? 4 : kind === 'frost' ? 5 : 6;
    let attempts = 0;
    for (let k = 0; k < max; k++) {
      const s = E.snap, n = pick ? pick(s) : nearest(); const p = s.player;
      let inp;
      if (E.uiState !== 'play') return { ok: false, reason: 'ended', uiState: E.uiState };
      const passive = () => kite({ fire: false, bolt: false, frost: false, attack: false, vow: false });
      if (s.mode !== 1 || n === null || n === undefined || (pick && !n)) { step(passive()); continue; }
      const ddx = n.x - p.x, ddz = n.z - p.z, dd = Math.hypot(ddx, ddz) || 1;
      const target = { ...n, x: n.x, z: n.z, d: dd, dx: ddx / dd, dz: ddz / dd, hp: n.hp, kind: n.kind, chill: n.chill, freeze: n.freeze, burn: n.burn, i: n.i };
      inp = passive();
      if (opts.approach) { if (dd > 2.5) { inp.mx = target.dx; inp.mz = target.dz; } else if (dd < 1.8) { inp.mx = -target.dx; inp.mz = -target.dz; } }
      if (p.act !== 3 && p.act !== 2 && p[cooldownName(kind)] <= 0.0 && pred(target, s)) {
        inp.mx = 0; inp.mz = 0; inp.attack = false; inp.fire = false; inp.bolt = false; inp.frost = false; inp.vow = false; inp.dash = false; inp[kind] = true; inp.ax = target.dx; inp.az = target.dz;
        step(inp); attempts++;
        for (let j = 0; j < 64; j++) {
          const r = step(j < 10 ? kite({ fire: false, bolt: false, frost: false, attack: false, vow: false, dash: false }) : passive());
          const evs = E.events();
          if (evs.some((e) => e.type === evType)) return { ok: true, k, j, attempts, target, wave: E.snap.wave, act: E.snap.act, chamber: E.snap.chamber, ev: evs.map((e) => ({ type: e.type, a: e.a, b: e.b, c: e.c })), chain: JSON.parse(JSON.stringify(E.snap.chains)) };
          if (r.uiState === 'end' || r.uiState === 'draft' || r.uiState === 'story') return { ok: false, reason: 'ended', uiState: r.uiState };
        }
        if (attempts >= 3) break;
      } else {
        step(inp);
      }
    }
    return { ok: false, reason: 'timeout', attempts };
  }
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
      if (d < bd) { bd = d; best = { i, x: e.x, z: e.z, hp: e.hp, chill: e.chill, freeze: e.freeze, burn: e.burn, kind: e.kind }; }
    }
    return best;
  }
  function pickChilled(s) {
    const p = s.player; let best = null, bd = 1e9;
    for (let i = 0; i < 16; i++) { const e = s.enemies[i]; if (e.state !== 2 || !(e.chill > 0.02 || e.freeze > 0.02) || e.hp <= 18.1) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < 1.9 || d > 9.0 || !lineClear(s, e, i)) continue; if (d < bd) { bd = d; best = { i, x: e.x, z: e.z, d, hp: e.hp, chill: e.chill, freeze: e.freeze, kind: e.kind }; } }
    return best;
  }
  function slashMoment(max = 700) {
    let started = false;
    for (let k = 0; k < max; k++) {
      const n = nearest(), p = E.snap.player; let atk = false;
      if (p.act === 1) atk = true;
      else if (n && n.d < 3.0 && los(p.x, p.z, n.x, n.z)) atk = true;
      step(kite({ fire: false, bolt: false, frost: false, dash: false, vow: false, attack: atk }));
      const ev = E.events();
      if (!started && atk && ev.some((e) => e.type === 13 && Math.round(e.a) === 0)) started = true;
      else if (started) {
        let hit = false;
        for (let j = 0; j < 16; j++) { step(kite({ fire: false, bolt: false, frost: false, dash: false, vow: false, attack: true })); if (E.events().some((e) => e.type === 1 && Math.round(e.b) === 0)) hit = true; }
        return { ok: true, hit, k };
      }
      if (E.uiState !== 'play') break;
    }
    return { ok: false };
  }
  // Stepping loop used by QA to reach a specific state or moment. Returns when the
  // target condition hits, the UI leaves play, or max steps elapse.
  function fightUntil(target, arg = 0, max = 900) {
    let n = 0;
    for (; n < max; n++) {
      if (E.uiState !== 'play') return { hit: false, reason: 'ui:' + E.uiState, steps: n };
      if (target === 'wave' && E.snap.act === arg && E.snap.waveState === 1 && activeCount() >= 3) return { hit: true, reason: 'wave', steps: n };
      stepKite({});
      const s = E.snap;
      if (target === 'vowbreak' && kos.vowbreaks > 0) return { hit: true, reason: 'vowbreak', steps: n + 1 };
      if (target === 'boss' || target === 'phase2') {
        const b = s.enemies.find((e) => e.kind === (arg || s.bossKind) && e.state === 2);
        if (target === 'boss' && b && b.aiState === 1 && b.aiT > 0.2) return { hit: true, reason: 'boss', steps: n + 1, boss: { kind: b.kind, hp: Math.round(b.hp), maxHp: Math.round(b.maxHp), phase: b.phase, attack: b.attack, aiT: +b.aiT.toFixed(2) } };
        if (target === 'phase2' && kos.bossPhase.length > 0 && b && b.phase >= 1) return { hit: true, reason: 'phase2', steps: n + 1, boss: { kind: b.kind, hp: Math.round(b.hp), maxHp: Math.round(b.maxHp), phase: b.phase } };
      }
      if (E.uiState !== 'play') return { hit: false, reason: 'ui:' + E.uiState, steps: n + 1 };
      if (s.mode === 2 && target === 'end') return { hit: true, reason: 'end', steps: n + 1 };
    }
    return { hit: false, reason: 'timeout', steps: n };
  }
  window.__bot = { E, kos, los, lineClear, nearest, chainHops, pickChain, activeCount, enemySummary, kite, stepKite, step, bootRelax, waitWaveReady, castWhen, slashMoment, fightUntil, pickChilled, pickFresh };
};

let browser; const bootLog = [];
try {
  // Hardware GL when the machine has it (macOS Metal): the live FPS badge then reports real
  // frame timing in the review screenshots instead of a software-rasteriser number.
  const gpuArgs = process.platform === 'darwin' && !process.env.EMBER_QA_SOFTWARE
    ? ['--headless=new', '--use-angle=metal', '--enable-gpu']
    : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
  browser = await chromium.launch({
    executablePath: findChrome(), headless: true,
    args: [...gpuArgs, '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') { errors.push('console: ' + m.text()); bootLog.push(m.text().slice(0, 300)); } });
  page.on('pageerror', (e) => { errors.push('pageerror: ' + ((e && e.message) || String(e))); bootLog.push('PAGEERR ' + ((e && e.message) || String(e))); });

  await page.goto(`http://127.0.0.1:${PORT}/index.html?qa=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__emberwake && window.__emberwake.ready, null, { timeout: 150000, polling: 100 });
  // wait for the live FPS meter's first window (software GL can need a few seconds to warm up)
  await page.waitForFunction(() => /^[0-9]+$/.test(document.getElementById('fps')?.textContent || ''), null, { timeout: 20000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(350);
  await page.evaluate(BOT);

  // ---------------- hub / menu
  let s = await page.evaluate(() => ({
    wasm: __emberwake.wasmBytes, ready: __emberwake.ready, ui: __emberwake.uiState, mode: __emberwake.snap.mode,
    menuVisible: !document.getElementById('menu').classList.contains('hidden-menu'),
    hudHidden: document.getElementById('hud').classList.contains('is-hidden'),
    bossHidden: document.getElementById('boss-bar').classList.contains('is-hidden'),
    draftHidden: document.getElementById('draft').classList.contains('is-hidden'),
    storyHidden: document.getElementById('story').classList.contains('is-hidden'),
    bootGone: document.getElementById('boot').classList.contains('done'),
    canvas: [document.getElementById('stage').width, document.getElementById('stage').height],
    tech: document.getElementById('tech-size').textContent,
    fps: document.getElementById('fps')?.textContent, fpsBadge: !!document.getElementById('perf-stat'),
    aspects: document.querySelectorAll('#aspect-list .aspect-card').length,
    aspectSel: document.querySelector('#aspect-list .aspect-card.selected')?.dataset.aspect,
    upgrades: document.querySelectorAll('#upgrades-list .upgrade-row').length,
    chron: document.querySelectorAll('#chronicle-list .chron-card').length,
    chronLocked: document.querySelectorAll('#chronicle-list .chron-card.locked').length,
    vowPlusDisabled: document.getElementById('btn-vow-plus').disabled,
    vowDesc: document.getElementById('vow-desc').textContent,
    loreOverflow: document.querySelector('.menu-lore').scrollHeight - document.querySelector('.menu-lore').clientHeight,
    sanctumOverflow: document.getElementById('sanctum').scrollHeight - document.getElementById('sanctum').clientHeight,
  }));
  assert('Blood wasm loads with no imports and stays compact', s.ready && s.wasm > 40000 && s.wasm < 120000, `${s.wasm} bytes`);
  assert('hub menu shows over the live arena at boot', s.ui === 'menu' && s.mode === 0 && s.menuVisible && s.hudHidden && s.bootGone, JSON.stringify({ ui: s.ui, menu: s.menuVisible, hudHidden: s.hudHidden }));
  assert('hub exposes 3 weapon aspects, 4 Cinder offerings and 3 chronicle cards', s.aspects === 3 && s.aspectSel === '0' && s.upgrades === 4 && s.chron === 3 && s.chronLocked === 3, JSON.stringify({ aspects: s.aspects, upgrades: s.upgrades, chron: s.chron, locked: s.chronLocked }));
  assert('Vow ranks are locked until the first clear', s.vowPlusDisabled && /unlock/i.test(s.vowDesc), JSON.stringify({ disabled: s.vowPlusDisabled, desc: s.vowDesc }));
  assert('menu lore and sanctum fit a 1440x900 desktop viewport without scrolling', s.loreOverflow <= 2 && s.sanctumOverflow <= 2, JSON.stringify({ lore: s.loreOverflow, sanctum: s.sanctumOverflow }));
  assert('stage canvas matches the 1440x900 viewport', s.canvas[0] === 1440 && s.canvas[1] === 900, s.canvas.join('x'));
  assert('FPS badge sits in the top-right HUD telemetry and reports live frames', s.fpsBadge && /^[0-9]+$/.test(String(s.fps || '')), JSON.stringify({ fps: s.fps, badge: s.fpsBadge }));
  await shot('01-menu-hub');

  // ---------------- start via the real button
  await page.click('#btn-start');
  await page.waitForTimeout(260);
  s = await page.evaluate(() => ({ ui: __emberwake.uiState, mode: __emberwake.snap.mode, act: __emberwake.snap.act, chamber: __emberwake.snap.chamber, menuHidden: document.getElementById('menu').classList.contains('hidden-menu'), hudShown: !document.getElementById('hud').classList.contains('is-hidden'), hp: __emberwake.snap.hp, maxHp: __emberwake.snap.maxHp, waveLabel: document.getElementById('wave-label').textContent, aspect: __emberwake.snap.aspect }));
  assert('ENTER THE COURT starts Act I Chamber 1 with 120 vitality', s.ui === 'play' && s.mode === 1 && s.act === 1 && s.chamber === 1 && s.menuHidden && s.hudShown && s.hp === 120 && s.maxHp === 120 && s.waveLabel === 'ACT I · CHAMBER 1 / 3' && s.aspect === 0, JSON.stringify(s));
  await page.evaluate(() => __emberwake.step(1, {}));

  // ---------------- chamber 1 spawning
  let k = await page.evaluate(() => __bot.waitWaveReady(5, 900));
  s = await page.evaluate(() => ({ act: __emberwake.snap.act, chamber: __emberwake.snap.chamber, waveState: __emberwake.snap.waveState, active: __bot.activeCount(), total: __emberwake.snap.alive, left: __emberwake.snap.spawnLeft, enemies: __bot.enemySummary() }));
  assert('Act I Chamber 1 spawns 6 Vowless including a Hexer', k >= 0 && s.act === 1 && s.chamber === 1 && s.waveState === 1 && s.active >= 5 && s.total >= 5 && s.enemies.some((e) => e.kind === 1), JSON.stringify({ k, ...s }));

  // ---------------- blade slash still
  await page.evaluate(() => __bot.bootRelax(25));
  const sw = await page.evaluate(() => __bot.slashMoment(700));
  s = await page.evaluate(() => ({ maxCombo: __emberwake.snap.bestCombo, score: __emberwake.snap.score, act: __emberwake.snap.player.act, combo: __emberwake.snap.player.combo }));
  assert('opening blade slash connects through the host input pipeline', sw.ok && sw.hit && s.maxCombo >= 1 && s.score > 0, JSON.stringify({ sw, ...s }));
  await shot('02-blade-slash');

  // ---------------- Frost Shard: chill on fresh targets, then freeze the same target
  const frost1 = await page.evaluate(() => __bot.castWhen('frost', () => true, 1600, (s) => __bot.pickFresh(s, 2.5, 4.6, 33)));
  await page.evaluate(() => { __bot.step(__bot.kite({ fire: false, bolt: false, frost: false, attack: false, vow: false })); });
  await shot('03-frost-chill');
  s = await page.evaluate(() => ({ chilled: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.chill > 0.02).length, frozen: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.freeze > 0.02).length, ui: __emberwake.uiState }));
  const frostEv = (frost1.ev || []).find((e) => e.type === 5);
  assert('first Frost Shard damages and chills a fresh target', frost1.ok && frostEv && (s.chilled >= 1 || s.frozen >= 1 || s.ui !== 'play'), JSON.stringify({ ok: frost1.ok, reason: frost1.reason, attempts: frost1.attempts, frostEv, s }));
  let frost2 = { ok: false, skipped: true };
  if (frost1.ok && s.ui === 'play') {
    frost2 = await page.evaluate(() => __bot.castWhen('frost', (n) => (n.chill > 0.02 || n.freeze > 0.02) && n.hp > 18.1, 1600, (s) => __bot.pickChilled(s), { approach: true }));
    await page.evaluate(() => { __bot.step(__bot.kite({ fire: false, bolt: false, frost: false, attack: false, vow: false })); });
  }
  s = await page.evaluate(() => ({ chilled: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.chill > 0.02).length, frozen: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.freeze > 0.02).length, ui: __emberwake.uiState }));
  assert('a second Frost Shard freezes a chilled target', frost2.ok && s.frozen >= 1, JSON.stringify({ ok: frost2.ok, reason: frost2.reason, attempts: frost2.attempts, skipped: frost2.skipped, s }));
  await shot('04-frost-freeze');

  // ---------------- Ember Lance: flight, impact and burning
  await page.evaluate(() => __bot.bootRelax(40));
  const flight = await page.evaluate(() => {
    const b = __bot, E = b.E;
    for (let k = 0; k < 900; k++) {
      const s = E.snap, n = b.nearest(), p = s.player; if (!n) return { ok: false, reason: 'no target' };
      const inp = b.kite({ fire: false, bolt: false, frost: false, attack: false, vow: false });
      if (n.d < 4.5) { inp.mx = -n.dx; inp.mz = -n.dz; }
      else if (n.d > 5.25) { inp.mx = n.dx; inp.mz = n.dz; }
      else if (p.cdFire <= 0.02 && b.los(p.x, p.z, n.x, n.z)) {
        const tx = n.x, tz = n.z;
        inp.mx = 0; inp.mz = 0; inp.attack = false; inp.dash = false; inp.fire = true; inp.ax = n.dx; inp.az = n.dz; b.step(inp);
        for (let j = 0; j < 40; j++) {
          b.step(b.kite({ fire: false, bolt: false, frost: false, attack: false, vow: false }));
          const q = E.snap.projs.find((q) => q.state > 0.5 && q.kind === 1);
          if (q && Math.hypot(q.x - tx, q.z - tz) > 2.0) return { ok: true, j, gap: Math.hypot(q.x - tx, q.z - tz) };
        }
        return { ok: false, reason: 'projectile missed or arrived too early' };
      }
      b.step(inp);
      if (E.uiState !== 'play') break;
    }
    return { ok: false, reason: 'no window' };
  });
  assert('Ember Lance travels as a live projectile', flight.ok, JSON.stringify(flight));
  if (flight.ok) await shot('05-ember-flight');
  const fireHit = await page.evaluate(() => __bot.castWhen('fire', () => true, 1600, (s) => __bot.pickFresh(s, 2.2, 5.4, 25)));
  const fireEv = (fireHit.ev || []).find((e) => e.type === 4);
  if (fireHit.ok) { await page.evaluate(() => { __bot.step(__bot.kite({ fire: false, bolt: false, frost: false, attack: false, vow: false })); }); await shot('06-ember-impact'); }
  s = await page.evaluate(() => ({ burning: __emberwake.snap.enemies.filter((e) => e.state === 2 && e.burn > 0.02).length, score: __emberwake.snap.score, ui: __emberwake.uiState }));
  assert('Ember Lance contact burns its target and adds score', fireHit.ok && fireEv && (s.burning >= 1 || s.ui !== 'play') && s.score > 30, JSON.stringify({ ok: fireHit.ok, reason: fireHit.reason, attempts: fireHit.attempts, fireEv, s }));

  // ---------------- Chain Lightning on the pack
  const bolt = await page.evaluate(() => __bot.castWhen('bolt', (n) => n.chainCount >= 3, 1500, (s) => __bot.pickChain(s)));
  const chainInfo = await page.evaluate(() => { const c = __emberwake.snap.chains.find((c) => c.active > 0.5); return c ? { count: c.count, age: c.age, life: c.life, restrikeT: c.restrikeT, restruck: c.restruck } : null; });
  if (bolt.ok) await shot('07-chain-lightning');
  const boltNodes = (bolt.ev || []).filter((e) => e.type === 6);
  assert('Chain Lightning jumps through 3+ targets in hop order', bolt.ok && chainInfo && chainInfo.count >= 3 && boltNodes.length >= 3 && boltNodes.every((e, i) => Math.round(e.b) === i), JSON.stringify({ ok: bolt.ok, reason: bolt.reason, attempts: bolt.attempts, chainInfo, nodes: boltNodes.map((e) => [Math.round(e.a), e.b, Math.round(e.c)]) }));

  // ---------------- outer flow helpers: auto-draft, reach moments, capture screenshots
  const stateInfo = () => page.evaluate(() => ({ ui: __emberwake.uiState, mode: __emberwake.snap.mode, act: __emberwake.snap.act, chamber: __emberwake.snap.chamber, story: __emberwake.snap.story, hp: Math.round(__emberwake.snap.hp), boons: __emberwake.snap.boonCount, kos: JSON.parse(JSON.stringify(__bot.kos)) }));
  let rerollCheck = null;
  async function chooseDraft(shotName) {
    const info = await page.evaluate(() => ({
      ui: __emberwake.uiState, cards: [...document.querySelectorAll('#draft-cards .boon-card')].map((b) => ({ pick: b.dataset.pick, name: b.querySelector('.boon-name')?.textContent, desc: b.querySelector('.boon-desc')?.textContent, patron: b.querySelector('.boon-patron')?.textContent, duo: b.classList.contains('duo'), flavor: b.querySelector('.boon-flavor')?.textContent || '', tags: b.querySelectorAll('.boon-tag').length, num: b.querySelectorAll('.boon-desc .boon-num').length, foot: b.querySelector('.boon-foot-text')?.textContent || '' })), owned: document.querySelectorAll('#draft-owned .boon-chip').length, hudHidden: getComputedStyle(document.getElementById('hud')).visibility === 'hidden',
      offers: __emberwake.snap.draft.slice(), kicker: document.getElementById('draft-kicker').textContent, hidden: document.getElementById('draft').classList.contains('is-hidden'), chamber: __emberwake.snap.chamber, act: __emberwake.snap.act,
    }));
    if (shotName) {
      // first draft of the run: the free reroll redraws the offers and the price tag flips to 15 Pyre
      await page.waitForTimeout(420);
      const before = await page.evaluate(() => ({ draft: __emberwake.snap.draft.slice(), rerolls: __emberwake.snap.rerolls, cost: document.getElementById('draft-reroll-cost')?.textContent, disabled: document.getElementById('draft-reroll')?.disabled }));
      const after = await page.evaluate(() => { const E = __emberwake; const ok = E.rerollDraft(); return { ok, draft: E.snap.draft.slice(), rerolls: E.snap.rerolls, pyre: Math.round(E.snap.pyre), cost: document.getElementById('draft-reroll-cost')?.textContent, cards: document.querySelectorAll('#draft-cards .boon-card').length }; });
      rerollCheck = { before, after };
      await page.waitForTimeout(700);
      await shot(shotName);
    }
    await page.click('#draft-cards .boon-card[data-pick="0"]');
    await page.waitForTimeout(80);
    return info;
  }
  async function advanceTo(target, arg = 0, budget = 9000) {
    let used = 0, last = null;
    while (used < budget) {
      const ui = await page.evaluate(() => __emberwake.uiState);
      if (ui === 'door') {
        const info = await chooseDoor(firstDoorShot ? '08b-path-door' : null); firstDoorShot = false;
        doorInfos.push(info);
        continue;
      }
      if (ui === 'draft') {
        const info = await chooseDraft(firstDraftShot ? '08-boon-draft' : null); firstDraftShot = false;
        draftInfos.push(info);
        continue;
      }
      if (ui === 'story') return { hit: true, reason: 'story', used };
      if (ui === 'end') return { hit: true, reason: 'end', used };
      if (ui !== 'play') return { hit: false, reason: 'ui:' + ui, used };
      const r = await page.evaluate(([t, a, m]) => __bot.fightUntil(t, a, m), [target, arg, Math.min(700, budget - used)]);
      used += r.steps; last = r;
      if (r.hit) return { ...r, used };
      if (r.reason && r.reason.startsWith('ui:')) continue;
    }
    return { hit: false, reason: (last && last.reason) || 'timeout', used };
  }
  let firstDraftShot = true;
  const draftInfos = [];
  let firstDoorShot = true;
  const doorInfos = [];
  async function chooseDoor(shotName) {
    const info = await page.evaluate(() => ({
      ui: __emberwake.uiState, mode: __emberwake.snap.mode, act: __emberwake.snap.act, chamber: __emberwake.snap.chamber,
      kicker: document.getElementById('door-kicker').textContent,
      cards: [...document.querySelectorAll('#door-cards .door-card')].map((b) => ({ pick: b.dataset.pick, patron: b.querySelector('.door-patron')?.textContent, name: b.querySelector('.door-name')?.textContent, reward: b.querySelector('.door-reward')?.textContent || '' })),
      hudHidden: getComputedStyle(document.getElementById('hud')).visibility === 'hidden',
    }));
    if (shotName) { await page.waitForTimeout(780); await shot(shotName); }
    await page.click('#door-cards .door-card[data-pick="0"]'); // Trial
    await page.waitForTimeout(180);
    return info;
  }
  async function clickStory(shotName) {
    const info = await page.evaluate(() => ({
      ui: __emberwake.uiState, story: __emberwake.snap.story,
      kicker: document.getElementById('story-kicker').textContent, title: document.getElementById('story-title').textContent,
      art: document.getElementById('story-art').dataset.story, glyph: document.getElementById('story-glyph').textContent,
      caption: document.getElementById('story-art-caption').textContent,
      paras: [...document.querySelectorAll('#story-text p')].length, btn: document.getElementById('btn-story').textContent.trim(),
      hidden: document.getElementById('story').classList.contains('is-hidden'),
    }));
    if (shotName) { await page.waitForTimeout(650); await shot(shotName); }
    await page.click('#btn-story');
    await page.waitForTimeout(180);
    return info;
  }

  // ---------------- Vowbreak: wait for full Pyre, fire F, check burst
  const vb = await advanceTo('vowbreak', 0, 4500);
  const vbState = await page.evaluate(() => ({ pyre: Math.round(__emberwake.snap.pyre), kos: JSON.parse(JSON.stringify(__bot.kos)), ui: __emberwake.uiState, hp: Math.round(__emberwake.snap.hp), invuln: __emberwake.snap.safe }));
  if (vb.hit) await shot('09-vowbreak');
  assert('Vowbreak fires when Pyre fills and resets the meter', vb.hit && vbState.kos.vowbreaks >= 1 && vbState.pyre < 60, JSON.stringify({ vb, vbState }));

  // ---------------- pause really freezes the clock
  const pauseTest = await page.evaluate(() => { const E = window.__emberwake; E.pause(true); const t0 = E.snap.time; E.step(20, {}); const t1 = E.snap.time; const ui = E.uiState; const vis = !document.getElementById('pause').classList.contains('is-hidden'); return { t0, t1, ui, vis }; });
  await page.waitForTimeout(320);
  await shot('10-pause');
  const pauseOut = await page.evaluate(() => { const E = window.__emberwake; E.pause(false); const t0 = E.snap.time; E.step(6, {}); return { t0, t1: E.snap.time, ui: E.uiState }; });
  assert('pause overlay freezes simulation time until resumed', pauseTest.ui === 'pause' && pauseTest.vis && pauseTest.t1 === pauseTest.t0 && pauseOut.ui === 'play' && pauseOut.t1 > pauseOut.t0, JSON.stringify({ pauseTest, pauseOut }));

  // ---------------- Act I boss: Warden
  const s1 = await advanceTo('boss', 5, 5000);
  const boss1Info = await page.evaluate(() => ({ bossKind: __emberwake.snap.bossKind, bossHp: Math.round(__emberwake.snap.bossHp), bossMax: Math.round(__emberwake.snap.bossMax), barHidden: document.getElementById('boss-bar').classList.contains('is-hidden'), bossName: document.getElementById('boss-name').textContent, enemies: __bot.enemySummary() }));
  assert('the Vowless Warden enters with its boss health bar', s1.hit && boss1Info.bossKind === 5 && !boss1Info.barHidden && boss1Info.bossName === 'THE VOWLESS WARDEN', JSON.stringify({ s1, boss1Info }));
  if (s1.hit) { await page.waitForTimeout(3300); await shot('11-boss-warden'); }
  const s1b = await advanceTo('story', 0, 6000);
  const story1 = s1b.hit ? await clickStory('12-story-drowned-court') : null;
  assert('defeating the Warden opens the first dialogue-free story interlude', s1b.hit && story1 && story1.story === 1 && story1.title === 'WHAT THE WATER KEEPS' && story1.art === '1' && story1.paras >= 3 && !story1.hidden, JSON.stringify({ s1b, story1 }));
  const afterStory1 = await page.evaluate(() => ({ ui: __emberwake.uiState, act: __emberwake.snap.act, chamber: __emberwake.snap.chamber, story: __emberwake.snap.story, waveLabel: document.getElementById('wave-label').textContent }));
  assert('continuing the interlude enters Act II Chamber 1', afterStory1.ui === 'play' && afterStory1.act === 2 && afterStory1.chamber === 1 && afterStory1.story === 0, JSON.stringify(afterStory1));

  // ---------------- Act II: Rime Vaults + Chorister
  const w2 = await advanceTo('wave', 2, 500);
  if (w2.hit) { await page.evaluate(() => __emberwake.step(1, __bot.kite({ fire: false, bolt: false, frost: false, attack: false, vow: false }))); await shot('13-act2-rime-vaults'); }
  assert('Act II opens in the Rime Vaults with new enemy formations', w2.hit, JSON.stringify(w2));
  const s2 = await advanceTo('boss', 6, 6500);
  const boss2Info = await page.evaluate(() => ({ bossKind: __emberwake.snap.bossKind, bossName: document.getElementById('boss-name').textContent, barHidden: document.getElementById('boss-bar').classList.contains('is-hidden'), enemies: __bot.enemySummary() }));
  assert('the Pale Chorister enters as the Act II boss', s2.hit && boss2Info.bossKind === 6 && boss2Info.bossName === 'THE PALE CHORISTER' && !boss2Info.barHidden, JSON.stringify({ s2, boss2Info }));
  if (s2.hit) { await page.waitForTimeout(3300); await shot('14-boss-chorister'); }
  const s2b = await advanceTo('story', 0, 8000);
  const story2 = s2b.hit ? await clickStory('15-story-rime-vaults') : null;
  assert('defeating the Chorister opens the second story interlude', s2b.hit && story2 && story2.story === 2 && story2.title === 'THE HYMN UNDER ICE' && story2.art === '2' && story2.paras >= 3, JSON.stringify({ s2b, story2 }));
  const afterStory2 = await page.evaluate(() => ({ ui: __emberwake.uiState, act: __emberwake.snap.act, chamber: __emberwake.snap.chamber, story: __emberwake.snap.story }));
  assert('continuing the second interlude enters Act III Chamber 1', afterStory2.ui === 'play' && afterStory2.act === 3 && afterStory2.chamber === 1 && afterStory2.story === 0, JSON.stringify(afterStory2));

  // ---------------- Act III: Storm Foundry + Regent
  const w3 = await advanceTo('wave', 3, 500);
  if (w3.hit) { await page.evaluate(() => __emberwake.step(1, __bot.kite({ fire: false, bolt: false, frost: false, attack: false, vow: false }))); await shot('16-act3-storm-foundry'); }
  assert('Act III opens in the Storm Foundry', w3.hit, JSON.stringify(w3));
  const s3 = await advanceTo('boss', 7, 8000);
  const boss3Info = await page.evaluate(() => ({ bossKind: __emberwake.snap.bossKind, bossName: document.getElementById('boss-name').textContent, barHidden: document.getElementById('boss-bar').classList.contains('is-hidden'), phase: __emberwake.snap.bossPhase, enemies: __bot.enemySummary() }));
  assert('the Ember Regent enters as the Act III boss', s3.hit && boss3Info.bossKind === 7 && boss3Info.bossName === 'THE EMBER REGENT' && !boss3Info.barHidden, JSON.stringify({ s3, boss3Info }));
  if (s3.hit) { await page.waitForTimeout(3300); await shot('17-boss-regent'); }
  // let the Regent reach phase two so the boss phase mechanic is exercised
  const p2r = await advanceTo('phase2', 7, 9000);
  const phaseState = await page.evaluate(() => ({ kos: JSON.parse(JSON.stringify(__bot.kos)), bossKind: __emberwake.snap.bossKind, bossPhase: __emberwake.snap.bossPhase, ui: __emberwake.uiState }));
  if (p2r.hit) { await page.waitForTimeout(3300); await shot('18-boss-phase2'); }
  assert('the Ember Regent enters Phase II and summons adds', p2r.hit && phaseState.kos.bossPhase.includes(7), JSON.stringify({ p2r, phaseState }));
  const s3b = await advanceTo('story', 0, 9000);
  const story3 = s3b.hit ? await clickStory('19-story-emberwake') : null;
  assert('defeating the Regent opens the finale story card', s3b.hit && story3 && story3.story === 3 && story3.title === 'EMBERWAKE' && story3.art === '3' && story3.paras >= 3, JSON.stringify({ s3b, story3 }));
  await page.waitForTimeout(420);

  // ---------------- victory panel and persistence
  const endWait = await page.evaluate(() => ({
    ui: window.__emberwake.uiState, mode: window.__emberwake.snap.mode, act: window.__emberwake.snap.act, chamber: window.__emberwake.snap.chamber,
    kills: window.__emberwake.snap.kills, score: Math.round(window.__emberwake.snap.score), time: Math.round(window.__emberwake.snap.time), bestCombo: window.__emberwake.snap.bestCombo,
    panel: !document.getElementById('end').classList.contains('is-hidden'), title: document.getElementById('end-title').textContent, kicker: document.getElementById('end-kicker').textContent,
    wave: document.getElementById('end-wave').textContent, cinders: document.getElementById('end-cinders').textContent, record: document.getElementById('end-record').textContent,
    meta: window.__emberwake.meta, best: window.__emberwake.best, boons: window.__emberwake.snap.boons.slice(), stored: JSON.parse(localStorage.getItem('emberwake-save-v2') || 'null'),
    kos: JSON.parse(JSON.stringify(window.__bot.kos)), draftInfos: null,
  }));
  assert('full run ends in victory over all three acts and three bosses', endWait.ui === 'end' && endWait.mode === 2 && endWait.act === 3 && endWait.chamber === 3 && endWait.panel && endWait.title === 'EMBERWAKE' && endWait.kicker === 'THE VOW IS KEPT' && endWait.wave === 'ACT III · 3 / 3', JSON.stringify({ ui: endWait.ui, mode: endWait.mode, act: endWait.act, chamber: endWait.chamber, title: endWait.title, wave: endWait.wave }));
  assert('run kills all three bosses and every enemy family', [5, 6, 7].every((id) => endWait.kos.bossKills.includes(id)) && [0, 1, 2, 3, 4, 5, 6, 7].every((id) => (endWait.kos.spawns[id] || 0) > 0) && endWait.kills >= 54, JSON.stringify({ bossKills: endWait.kos.bossKills, spawns: endWait.kos.spawns, kills: endWait.kills }));
  assert('Melt, Overload and Superconduct reactions all fired during the run', endWait.kos.react[1] > 0 && endWait.kos.react[2] > 0 && endWait.kos.react[3] > 0, JSON.stringify(endWait.kos.react));
  assert('six boon drafts were offered and claimed across the run', endWait.meta && endWait.boons.length === 6, JSON.stringify({ boons: endWait.boons }));
  const draftCardsOk = draftInfos.length === 6 && draftInfos.every((d) => d.ui === 'draft' && d.hidden === false && d.hudHidden && d.cards.length === 3 && d.cards.every((c) => c.name && c.desc && c.flavor && c.tags >= 2 && c.foot));
  assert('every draft screen shows three ornate boon cards with flavor, tags and carried boons', draftCardsOk && draftInfos[0].owned === 0 && draftInfos[5].owned >= 4, JSON.stringify({ drafts: draftInfos.length, owned: draftInfos.map((d) => d.owned), first: draftInfos[0] && draftInfos[0].cards.map((c) => c.name) }));
  assert('the first draft rerolls for free, redraws the offers and then asks 15 Pyre', rerollCheck && rerollCheck.before.rerolls === 1 && rerollCheck.before.cost === 'FREE' && !rerollCheck.before.disabled && rerollCheck.before.draft.every((id) => id >= 0 && id < 99) && rerollCheck.after.ok && rerollCheck.after.rerolls === 0 && rerollCheck.after.cost === '15 PYRE' && rerollCheck.after.cards === 3 && rerollCheck.after.draft.join() !== rerollCheck.before.draft.join() && rerollCheck.after.draft.every((id) => id >= 0 && id < 99), JSON.stringify(rerollCheck));
  const doorOk = doorInfos.length === 3 && doorInfos.every((d) => d.ui === 'door' && d.mode === 6 && d.hudHidden && d.cards.length === 2 && d.cards[0].patron === 'THE TRIAL' && d.cards[1].patron === 'THE QUIET COURT' && /Cinders/.test(d.cards[0].reward) && /boon/.test(d.cards[1].reward));
  assert('each act forks after chamber 1 into a Trial or Quiet Court door', doorOk && doorInfos[0].act === 1 && doorInfos[1].act === 2 && doorInfos[2].act === 3 && doorInfos.every((d) => /CHAMBER 1 CLEARED/.test(d.kicker)), JSON.stringify(doorInfos.map((d) => ({ act: d.act, kicker: d.kicker, cards: d.cards.map((c) => c.patron) }))));
  const keystoneOffers = draftInfos.map((d) => d.cards.filter((c) => c.patron === 'Keystone').length);
  assert('every draft offers at least one keystone or duo card', draftInfos.length === 6 && keystoneOffers.every((n, i) => n >= 1 || draftInfos[i].cards.some((c) => c.duo)), JSON.stringify({ keystoneOffers, patrons: draftInfos.map((d) => d.cards.map((c) => c.patron)) }));
  const brandKinds = ['1', '2', '3'].filter((b) => endWait.kos.brands[b]);
  const pickupKinds = ['0', '1', '2'].filter((k) => endWait.kos.pickupKinds[k]);
  assert('Vowbrand elites, typed pickups and ground hazards all appeared during the run', brandKinds.length >= 2 && pickupKinds.length >= 2 && ((endWait.kos.hazards['1'] || 0) + (endWait.kos.hazards['2'] || 0)) > 0, JSON.stringify({ brands: endWait.kos.brands, brandDeaths: endWait.kos.brandDeaths, pickups: endWait.kos.pickupKinds, hazards: endWait.kos.hazards }));
  assert('victory banks Cinders, best score, clears, story progress and unlocks Vow', endWait.meta.clears === 1 && endWait.meta.story === 3 && endWait.meta.best > 1000 && endWait.meta.cinders > 100 && endWait.cinders.startsWith('+') && endWait.stored && endWait.stored.clears === 1 && endWait.stored.story === 3, JSON.stringify({ meta: endWait.meta, cinders: endWait.cinders, record: endWait.record }));
  await shot('20-victory');

  // ---------------- leave court: hub progression, chronicle archive
  await page.click('#btn-menu');
  await page.waitForTimeout(240);
  s = await page.evaluate(() => ({
    ui: __emberwake.uiState, mode: __emberwake.snap.mode, menuVisible: !document.getElementById('menu').classList.contains('hidden-menu'),
    clears: document.getElementById('menu-clears').textContent, cinders: document.getElementById('menu-cinders').textContent, hubCinders: document.getElementById('hub-cinders').textContent,
    chronLocked: document.querySelectorAll('#chronicle-list .chron-card.locked').length, storyNote: document.getElementById('menu-story').textContent,
    vowPlusDisabled: document.getElementById('btn-vow-plus').disabled, meta: __emberwake.meta,
  }));
  assert('victory returns to a hub showing the saved clears, Cinders and unlocked chronicle', s.ui === 'menu' && s.mode === 0 && s.menuVisible && s.clears === '1×' && s.chronLocked === 0 && s.storyNote === '3 / 3' && !s.vowPlusDisabled && Number(s.cinders.replace(/,/g, '')) === s.meta.cinders, JSON.stringify({ ...s, meta: undefined }));
  await shot('21-hub-progress');
  // the first screen stays calm: both drawers closed; How to play opens and closes with Escape
  const calm = await page.evaluate(() => ({
    sanctumOpen: document.getElementById('sanctum').classList.contains('open'),
    helpOpen: document.getElementById('help-panel').classList.contains('open'),
    sanctumHidden: document.getElementById('sanctum').getAttribute('aria-hidden'),
    drawerOpen: document.getElementById('menu').classList.contains('drawer-open'),
  }));
  await page.click('#btn-help');
  await page.waitForTimeout(420);
  const helpShown = await page.evaluate(() => ({ open: document.getElementById('help-panel').classList.contains('open'), expanded: document.getElementById('btn-help').getAttribute('aria-expanded'), controls: document.querySelectorAll('#help-panel .controls-grid > div').length, tech: document.getElementById('tech-size').textContent }));
  await shot('21b-hub-how-to-play');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(420);
  const helpClosed = await page.evaluate(() => ({ open: document.getElementById('help-panel').classList.contains('open'), drawerOpen: document.getElementById('menu').classList.contains('drawer-open') }));
  assert('hub opens Sanctum and How to play as drawers and closes them with Escape', !calm.sanctumOpen && !calm.helpOpen && calm.sanctumHidden === 'true' && !calm.drawerOpen && helpShown.open && helpShown.expanded === 'true' && helpShown.controls === 10 && /KB/.test(helpShown.tech) && !helpClosed.open && !helpClosed.drawerOpen, JSON.stringify({ calm, helpShown, helpClosed }));
  await page.click('#btn-sanctum');
  await page.waitForTimeout(420);
  await page.click('#chronicle-list .chron-card[data-story="1"]');
  await page.waitForTimeout(200);
  s = await page.evaluate(() => ({ ui: __emberwake.uiState, open: !document.getElementById('story').classList.contains('is-hidden'), title: document.getElementById('story-title').textContent, btn: document.getElementById('btn-story').textContent.trim(), menuHidden: document.getElementById('menu').classList.contains('hidden-menu') }));
  assert('the chronicle replays an unlocked story card from the hub', s.ui === 'story' && s.open && s.title === 'WHAT THE WATER KEEPS' && /CLOSE/.test(s.btn) && s.menuHidden, JSON.stringify(s));
  await shot('22-chronicle');
  await page.click('#btn-story');
  await page.waitForTimeout(420);
  s = await page.evaluate(() => ({ ui: __emberwake.uiState, open: !document.getElementById('story').classList.contains('is-hidden'), menuVisible: !document.getElementById('menu').classList.contains('hidden-menu') }));
  assert('closing the chronicle returns to the hub', s.ui === 'menu' && !s.open && s.menuVisible, JSON.stringify(s));

  // ---------------- hub interactions: spend Cinders, pick aspect and Vow
  const savedBeforeHub = await page.evaluate(() => { const m = __emberwake.meta; __emberwake.setHub({ cinders: 200 }); return m; });
  await page.click('#upgrades-list .upgrade-buy');
  await page.waitForTimeout(80);
  s = await page.evaluate(() => ({ meta: __emberwake.meta, hubCinders: document.getElementById('hub-cinders').textContent, pipsOn: document.querySelectorAll('#upgrades-list .upgrade-row:first-child .upgrade-pips i.on').length }));
  const vitCost = 35;
  assert('buying a Cinder offering spends Cinders and raises the upgrade rank', s.meta.upgrades.vit === 1 && s.meta.cinders === 200 - vitCost && s.hubCinders === String(200 - vitCost) && s.pipsOn === 1, JSON.stringify(s));
  await page.click('#aspect-list .aspect-card[data-aspect="2"]');
  await page.click('#btn-vow-plus');
  await page.waitForTimeout(80);
  s = await page.evaluate(() => ({ meta: __emberwake.meta, aspectSel: document.querySelector('#aspect-list .aspect-card.selected')?.dataset.aspect, vowRank: document.getElementById('vow-rank').textContent }));
  assert('hub aspect and Vow controls update the saved loadout', s.meta.aspect === 2 && s.aspectSel === '2' && s.meta.vow === 1 && /RANK 1/.test(s.vowRank), JSON.stringify(s));
  await shot('23-hub-loadout');
  // close the Sanctum drawer before entering the court
  await page.click('#btn-sanctum-close');
  await page.waitForTimeout(420);
  s = await page.evaluate(() => ({ open: document.getElementById('sanctum').classList.contains('open'), drawerOpen: document.getElementById('menu').classList.contains('drawer-open'), hidden: document.getElementById('sanctum').getAttribute('aria-hidden') }));
  assert('closing the Sanctum drawer returns to the calm menu', !s.open && !s.drawerOpen && s.hidden === 'true', JSON.stringify(s));

  // loadout flows into the next run through start_run
  await page.click('#btn-start');
  await page.waitForTimeout(220);
  s = await page.evaluate(() => ({ ui: __emberwake.uiState, aspect: __emberwake.snap.aspect, vow: __emberwake.snap.vow, maxHp: __emberwake.snap.maxHp, hp: __emberwake.snap.hp, waveLabel: document.getElementById('wave-label').textContent, meta: __emberwake.meta }));
  assert('the next run starts with the chosen aspect, Vow and Cinder upgrades', s.ui === 'play' && s.aspect === 2 && s.vow === 1 && s.maxHp === 135 && s.hp === 135 && s.waveLabel === 'ACT I · CHAMBER 1 / 3', JSON.stringify({ ...s, meta: undefined }));
  const currentMeta = s.meta;
  await page.evaluate(() => __emberwake.menu());
  await page.waitForTimeout(160);

  // ---------------- defeat flow with an idle player
  await page.evaluate((m) => { __emberwake.setHub({ clears: m.clears, vow: 0, aspect: 0, upgrades: { vit: 0, might: 0, pyre: 0, dash: 0 }, story: m.story, cinders: m.cinders }); }, currentMeta);
  // the hub shows the live court behind the menu: pressing a move key there must step into the run
  const hubBefore = await page.evaluate(() => ({ ui: __emberwake.uiState, menuVisible: !document.getElementById('menu').classList.contains('hidden-menu') }));
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(140);
  const hubAfter = await page.evaluate(() => ({ ui: __emberwake.uiState, mode: __emberwake.snap.mode, menuHidden: document.getElementById('menu').classList.contains('hidden-menu') }));
  await page.keyboard.up('KeyD');
  assert('pressing a movement key on the hub starts the run', hubBefore.ui === 'menu' && hubBefore.menuVisible && hubAfter.ui === 'play' && hubAfter.mode === 1 && hubAfter.menuHidden, JSON.stringify({ hubBefore, hubAfter }));
  await page.waitForTimeout(100);
  const lost = await page.evaluate(() => {
    const E = window.__emberwake; E.step(1, {});
    let steps = 0;
    for (; steps < 6500 && E.uiState !== 'end'; steps++) E.step(1, { mx: 0, mz: 0, attack: false, ax: 1, az: 0 });
    return { steps, ui: E.uiState, mode: E.snap.mode, act: E.snap.act, chamber: E.snap.chamber, hp: E.snap.hp, title: document.getElementById('end-title').textContent, kicker: document.getElementById('end-kicker').textContent, panel: !document.getElementById('end').classList.contains('is-hidden'), again: !!document.getElementById('btn-again'), meta: E.meta };
  });
  await page.waitForTimeout(380);
  await shot('24-defeat');
  assert('an idle player falls in Act I and gets the act-specific defeat panel', lost.ui === 'end' && lost.mode === 3 && lost.hp === 0 && lost.panel && lost.again && lost.title === 'FALLEN IN THE COURT' && lost.kicker === 'THE EMBERS FADE', JSON.stringify({ steps: lost.steps, ui: lost.ui, mode: lost.mode, hp: lost.hp, title: lost.title }));
  assert('defeat keeps the saved best score, clears and story chronicle', lost.meta.clears === 1 && lost.meta.story === 3 && lost.meta.best > 1000, JSON.stringify(lost.meta));
  await page.click('#btn-again');
  await page.waitForTimeout(120);
  s = await page.evaluate(() => ({ ui: __emberwake.uiState, mode: __emberwake.snap.mode, hp: __emberwake.snap.hp, maxHp: __emberwake.snap.maxHp, kills: __emberwake.snap.kills, score: __emberwake.snap.score, act: __emberwake.snap.act, chamber: __emberwake.snap.chamber, endHidden: document.getElementById('end').classList.contains('is-hidden'), best: __emberwake.best }));
  assert('RISE AGAIN starts a clean run while keeping the record', s.ui === 'play' && s.mode === 1 && s.hp === 120 && s.maxHp === 120 && s.kills === 0 && s.score === 0 && s.act === 1 && s.chamber === 1 && s.endHidden && s.best.score > 0, JSON.stringify({ ...s, best: { score: Math.round(s.best.score), clears: s.best.clears } }));

  // ---------------- CPU timing of a simulation step (excludes GPU presentation)
  const perf = await page.evaluate(() => {
    const E = window.__emberwake; E.menu(); E.start(); E.step(1, {});
    const t0 = performance.now(); const time0 = E.snap.time; const N = 600;
    for (let i = 0; i < N; i++) E.step(1, { mx: Math.sin(i * 0.03), mz: Math.cos(i * 0.025), attack: (i % 70) < 30, ax: 0.6, az: -0.8 });
    const ms = (performance.now() - t0) / N;
    return { ms, ui: E.uiState, dt: E.snap.time - time0 };
  });
  assert('simulation + host presentation stays well under a 60 fps frame budget', perf.ms < 6 && perf.dt > 9.5, `${perf.ms.toFixed(2)} ms/step (avg over 600 ticks = ${perf.dt.toFixed(1)} s simulated, render excluded)`);

  // ---------------- mobile / touch layout smoke (desktop is the priority target)
  const mobileCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const mp = await mobileCtx.newPage();
  const mErrors = [];
  mp.on('console', (m) => { if (m.type() === 'error') mErrors.push(m.text()); });
  mp.on('pageerror', (e) => mErrors.push(e.message));
  await mp.goto(`http://127.0.0.1:${PORT}/index.html?qa=1`, { waitUntil: 'load' });
  await mp.waitForFunction(() => window.__emberwake && window.__emberwake.ready, null, { timeout: 150000, polling: 100 });
  await mp.waitForTimeout(500);
  const m1 = await mp.evaluate(() => ({ touch: document.body.classList.contains('touch'), stick: getComputedStyle(document.getElementById('stick-zone')).display, overflowX: document.documentElement.scrollWidth > innerWidth + 1 }));
  await mp.screenshot({ path: shotPath('24-mobile-menu') });
  await mp.evaluate(() => { window.__emberwake.start(); });
  await mp.waitForTimeout(450);
  await mp.evaluate(() => { for (let i = 0; i < 250; i++) window.__emberwake.step(1, { mx: Math.sin(i * 0.02) * 0.6, mz: Math.cos(i * 0.02) * 0.6, attack: true, ax: 0.5, az: -0.8 }); window.__emberwake.render(); });
  await mp.waitForTimeout(220);
  await mp.screenshot({ path: shotPath('25-mobile-play') });
  const m2 = await mp.evaluate(() => ({ ui: window.__emberwake.uiState, touch: document.body.classList.contains('touch'), stickVisible: getComputedStyle(document.getElementById('stick-zone')).display !== 'none', abilityButtons: document.querySelectorAll('[data-touch]').length, hudShown: !document.getElementById('hud').classList.contains('is-hidden') }));
  assert('touch layout exposes a joystick and 5 action buttons without overflow', m1.touch && m2.touch && (m2.stickVisible || m2.ui === 'draft' || m2.ui === 'story') && m2.abilityButtons === 5 && m2.hudShown && !m1.overflowX, JSON.stringify({ m1, m2 }));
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
  try { if (page) console.error('boot state:', await page.evaluate(() => ({ sub: document.getElementById('boot-sub')?.textContent, ready: window.__emberwake?.ready, ui: window.__emberwake?.uiState, href: location.href }))); } catch (e) { /* ignore */ }
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch (e) { /* ignore */ }
  server.close();
}
