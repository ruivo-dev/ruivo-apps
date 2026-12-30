// KAGAMI 9.0 QA: deterministic headless run of the Blood-core game.
// Usage: node scripts/kagami-qa.mjs   (PLAYWRIGHT_CORE optional)
// Serves apps/kagami, drives window.__step through a full run, checks
// contracts and saves review screenshots to qa-shots/kagami-9.0-*.png.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_CORE, 'playwright-core',
    path.join(process.env.HOME || '', 'Projects/lumen-harness/node_modules/playwright-core'),
  ].filter(Boolean);
  for (const c of candidates) { try { return require(c); } catch { /* next */ } }
  throw new Error('playwright-core not found; set PLAYWRIGHT_CORE');
}
const { chromium } = loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'kagami');
const SHOTS = path.join(ROOT, 'qa-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PORT = 8932;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };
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

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const home = process.env.HOME || '';
  for (const c of [
    path.join(home, 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
    path.join(home, '.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux-arm64/chrome-headless-shell'),
  ]) if (fs.existsSync(c)) return c;
  return undefined;
}
const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
const warnings = [];
const hookLogs = (p, tag) => {
  p.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ' console: ' + m.text()); else if (m.type() === 'warning') warnings.push(tag + ' warn: ' + m.text()); });
  p.on('pageerror', (e) => errors.push(tag + ' pageerror: ' + ((e && e.message) || e)));
};
hookLogs(page, 'main');

const results = [];
function ok(name, cond, extra = '') {
  results.push({ name, ok: Boolean(cond) });
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
  return Boolean(cond);
}
async function shot(name) {
  const p = path.join(SHOTS, `kagami-9.0-${name}.png`);
  await page.locator('#view').screenshot({ path: p });
  return p;
}
const shots = [];
const snap = (fn) => page.evaluate(fn);

// In-page QA toolkit (deterministic stepping, helpers).
async function installQa() {
  await page.evaluate(() => {
    const qa = {
      tap(a, n = 1) { window.__game.press(a); return window.__step(n); },
      step(n = 1) { return window.__step(n); },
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
      waitScenes(condStr, max = 400) {
        const cond = new Function('s', 'return ' + condStr + ';');
        return qa.until(cond, max);
      },
    };
    window.__qa = qa;
    window.__ERR = [];
    window.addEventListener('error', (e) => window.__ERR.push(String(e.message || e)));
  });
}
async function bootPage(p, query = '?step') {
  await p.goto(`http://127.0.0.1:${PORT}/index.html${query}`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__KAGAMI_READY || window.__KAGAMI_FAILED, null, { timeout: 25000 }).catch(() => {});
}

let flowError = null;
try {
  await bootPage(page);
  await installQa();

  // ---------------------------------------------------------------- boot / title
  const boot = await snap(() => ({ ready: Boolean(window.__KAGAMI_READY), failed: Boolean(window.__KAGAMI_FAILED), version: window.__CORE_VERSION, bytes: window.__CORE_BYTES, artApplied: window.__ART_APPLIED, scene: window.__game && window.__game.scene, sr: document.getElementById('sr-status').textContent, items: window.__game && window.__game.host.titleItems.map((i) => i.id) }));
  ok('boots without failure', boot.ready && !boot.failed, JSON.stringify(boot.failed));
  ok('Blood core version 900', boot.version === 900 && boot.bytes > 10000, `bytes=${boot.bytes}`);
  ok('painted plates applied', boot.artApplied === true);
  ok('title is first scene', boot.scene === 'title' && boot.items.includes('new'));
  ok('title SR menu text', /title menu/i.test(boot.sr) && /NEW RUN/i.test(boot.sr), boot.sr.slice(0, 70));
  shots.push(await shot('title'));

  // settings: reduce motion toggle + persist
  await page.evaluate(() => { window.__qa.tap('up', 2); });
  const tsel = await snap(() => window.__game.host.titleItems[window.__game.host.titleCursor].id);
  ok('title cursor moves to SETTINGS', tsel === 'settings', String(tsel));
  await snap(() => window.__qa.tap('confirm', 2));
  const setOpened = await snap(() => window.__game.overlay === 'settings');
  ok('settings opens from title', setOpened);
  await shot('settings');
  await page.evaluate(() => { window.__qa.tap('down'); window.__qa.tap('confirm'); });
  let st = await snap(() => ({ reduced: window.__game.settings.reduced, shake: window.__game.settings.shake }));
  ok('reduced motion forces shake off', st.reduced === true && st.shake === false, JSON.stringify(st));
  await page.evaluate(() => { window.__qa.tap('confirm'); });
  st = await snap(() => ({ reduced: window.__game.settings.reduced, shake: window.__game.settings.shake, overlay: window.__game.overlay }));
  ok('reduced motion toggles back', st.reduced === false && st.overlay === 'settings', JSON.stringify(st));
  await page.evaluate(() => { window.__qa.tap('pause', 2); });
  ok('settings closes back to title', await snap(() => window.__game.scene === 'title' && !window.__game.overlay));

  // mirror from title (cursor is on SETTINGS -> up once = MIRROR)
  await page.evaluate(() => { window.__qa.tap('up'); window.__qa.tap('confirm', 2); });
  const mirrorOpen = await snap(() => window.__game.overlay === 'mirror');
  ok('mirror opens from title', mirrorOpen);
  await page.evaluate(() => { window.__qa.tap('pause', 2); });
  ok('mirror closes', await snap(() => window.__game.scene === 'title' && !window.__game.overlay));

  // ---------------------------------------------------------------- start a fresh run
  await page.evaluate(() => { const h = window.__game.host; h.titleCursor = 0; window.__step(1); window.__game.press('confirm'); window.__step(2); });
  const hubScene = await snap(() => window.__game.scene);
  ok('title NEW RUN opens the Mirror Hall hub', hubScene === 'hub', String(hubScene));
  await page.evaluate(() => { const h = window.__game.host; h.hub.x = 404; h.hub.y = 194; window.__step(2); window.__qa.tap('confirm', 2); });
  const dia = await snap(() => window.__game.host.dialogue && window.__game.host.dialogue.id);
  ok('hub descent opens cold-open dialogue', dia === 'cold_open', String(dia));
  await shot('dialogue');
  for (let i = 0; i < 4; i++) {
    const still = await snap(() => Boolean(window.__game.host.dialogue));
    if (!still) break;
    await snap(() => window.__qa.tap('confirm', 2));
  }
  const dojo = await snap(() => window.__game.overlay);
  ok('dojo tutorial follows dialogue', dojo === 'dojo', String(dojo));
  await shot('dojo');
  for (let i = 0; i < 5; i++) {
    const ov = await snap(() => window.__game.overlay);
    if (ov !== 'dojo') break;
    await snap(() => window.__qa.tap('confirm', 2));
  }
  await page.evaluate(() => window.__step(70));
  let s = await snap(() => window.__snap());
  ok('run starts at stage 0 arena with wave', s.scene === 'run' && s.runScene === 1 && s.stage === 0 && s.enemies >= 5, `scene=${s.scene} runScene=${s.runScene} stage=${s.stage} enemies=${s.enemies}`);
  ok('player HP 8 of 8', s.player.hp === 8 && s.player.maxHp === 8, `${s.player.hp}/${s.player.maxHp}`);
  shots.push(await shot('arena-spawn'));

  // Round 11: enemies chase with true velocity + facing, per-kind tell/strike
  // voices fire, and the Moonrise event bit (2^30) survives the header split.
  const hunt = await page.evaluate(() => {
    const g = window.__game;
    let sawTell = false, sawSwing = false, moon = false;
    g.debug.setBloom();
    for (let i = 0; i < 260; i++) {
      const s = window.__step(1);
      const ls = (g.audio && g.audio.lastSfx) || '';
      if (/^etell_[0-6]$/.test(ls)) sawTell = true;
      if (/^eswing_[0-6]$/.test(ls)) sawSwing = true;
      if ((s.events & 1073741824) !== 0) moon = true;
      if (i % 30 === 29) g.debug.setHp(8);
      if (sawTell && sawSwing && moon && i > 50) break;
    }
    // Round 17: sample a few more frames for a chasing yokai facing the Keeper
    // (the added arena ground bursts / token changes can catch the first
    // break mid-windup, when velocity is intentionally frozen).
    let facing = false;
    for (let j = 0; j < 180 && !facing; j++) {
      window.__step(1);
      const p = g.snap.player;
      const e = (g.snap.enemies || []).find((x) => Math.hypot(x.vx, x.vy) > 5 && Math.abs(x.x - p.x) > 10 && Math.sign(x.face) === -Math.sign(x.x - p.x));
      if (e) facing = true;
      if (j % 30 === 29) g.debug.setHp(8);
    }
    const p = g.snap.player;
    return { sawTell, sawSwing, moon, facing, hp: p.hp };
  });
  ok('yokai enemies chase with true velocity and face the keeper', hunt.facing, JSON.stringify(hunt));
  ok('yokai wind-up plays a per-kind tell voice', hunt.sawTell, JSON.stringify(hunt));
  ok('yokai strike plays a per-kind swing voice', hunt.sawSwing, JSON.stringify(hunt));
  ok('Moonrise event bit survives snapshot split (header 41)', hunt.moon, JSON.stringify(hunt));
  shots.push(await shot('enemy-facing'));
  await page.evaluate(() => window.__step(7));
  shots.push(await shot('telegraph-matches'));

  // ---------------------------------------------------------------- movement
  const x0 = s.player.x;
  await page.evaluate(() => { window.__game.hold('right', true); window.__step(24); window.__game.hold('right', false); });
  s = await snap(() => window.__snap());
  ok('player moves right', s.player.x > x0 + 20, `x ${x0} -> ${s.player.x}`);
  await page.evaluate(() => window.__step(10));

  // ---------------------------------------------------------------- light chain vs nearest enemy
  const fight = await page.evaluate(() => {
    const g = window.__game; const e = g.snap.enemies[0];
    if (!e) return { ok: false, why: 'no enemy' };
    g.debug.coreDebug(11, e.x - 44, e.y); g.debug.coreDebug(9, 0, 0);
    const kinds = new Set(); let acc = 0; let hit = 0;
    const startHp = e.hp;
    // face right, then 3 light presses over the chain
    g.hold('right', true); let r = window.__step(1); g.hold('right', false);
    for (let i = 0; i < 60; i++) {
      const press = (i === 2 || i === 15 || i === 30) ? 16 : 0;
      g.press('light');
      // __step(1) consumes taps; clear pressed between presses by not pressing on other ticks
      if (i !== 2 && i !== 15 && i !== 30) g.input.consume('light');
      r = window.__step(1); acc |= (r.events || 0);
      if (r.player) kinds.add(r.player.state === 1 ? r.player.atkKind : 0);
      if (acc & 1) hit++;
    }
    const snapNow = window.__snap();
    const alive = g.snap.enemies.find((x) => x.idx === e.idx);
    return { ok: true, kinds: [...kinds], acc, hit, startHp, endHp: alive ? alive.hp : 0, killed: !alive, hpPlayer: snapNow.player.hp };
  });
  ok('light chain attacks register hits', fight.ok && (fight.acc & 1) !== 0 && (fight.killed || fight.endHp < fight.startHp), JSON.stringify(fight));
  ok('light chain switches drawings 1→2→3', fight.kinds.includes(1) && fight.kinds.includes(2) && fight.kinds.includes(3), `kinds=${fight.kinds}`);
  shots.push(await shot('action-light'));
  // VFX readability gate: near-white share of the frame during the nova cast
  await page.evaluate(() => { const g = window.__game; g.release(); g.debug.beginRun(); for (let i = 0; i < 62; i++) window.__step(1); g.debug.coreDebug(11, 320, 282); g.debug.coreDebug(9, 0, 0); g.core.setSlot(0, 0, 1); window.__step(2); g.press('skill1'); for (let i = 0; i < 12; i++) window.__step(1); });
  const novaWhite = await page.evaluate(() => { const c = document.getElementById('view'); const d = c.getContext('2d').getImageData(0, 0, 640, 360).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) n++; return n / (640 * 360); });
  ok('Petal Storm keeps near-white pixels under 2% of the frame', novaWhite < 0.02, `${(novaWhite * 100).toFixed(2)}%`);

  // ---------------------------------------------------------------- heavy + cleave
  const cleave = await page.evaluate(() => {
    const g = window.__game; const kinds = new Set(); let evs = 0;
    // deterministic setup: clear the wave, stand in a quiet corner, wait for idle
    g.debug.coreDebug(1, 0, 0); g.debug.coreDebug(11, 64, 326); g.debug.coreDebug(9, 0, 0);
    for (let i = 0; i < 60; i++) { window.__step(1); if (g.snap.player.state === 0) break; }
    g.debug.coreDebug(11, 64, 326);
    g.hold('heavy', true);
    for (let i = 0; i < 34; i++) {
      const r = window.__step(1); evs |= (r.events || 0);
      if (r.player && r.player.state === 1) kinds.add(r.player.atkKind);
    }
    g.hold('heavy', false);
    // run until the held cleave fully ends (real hitstop stretches wall ticks)
    for (let i = 0; i < 120; i++) { const r = window.__step(1); evs |= (r.events || 0); if (r.player && r.player.state === 1) kinds.add(r.player.atkKind); if (r.player && r.player.state === 0 && i > 12) break; }
    g.release(); for (let i = 0; i < 4; i++) window.__step(1);
    // tap heavy (no hold) -> heavy only
    const kinds2 = new Set(); let evs2 = 0;
    g.debug.coreDebug(9, 0, 0); g.press('heavy');
    for (let i = 0; i < 30; i++) { const r = window.__step(1); evs2 |= (r.events || 0); if (r.player && r.player.state === 1) kinds2.add(r.player.atkKind); }
    for (let i = 0; i < 20; i++) window.__step(1);
    return { kinds: [...kinds], evs, kinds2: [...kinds2], evs2 };
  });
  ok('holding K upgrades heavy to cleave', cleave.kinds.includes(4) && cleave.kinds.includes(5), JSON.stringify(cleave));
  ok('cleave swing event fires', (cleave.evs & 64) !== 0 || (cleave.evs & 128) !== 0);
  ok('tapping K is a heavy (not cleave)', cleave.kinds2.includes(4) && !cleave.kinds2.includes(5), `kinds=${cleave.kinds2}`);
  // cleave screenshot mid swing: fresh run, wave 0 spawned, keeper centre arena
  await page.evaluate(() => { const g = window.__game; g.release(); g.debug.beginRun(); for (let i = 0; i < 62; i++) window.__step(1); g.debug.coreDebug(11, 320, 282); g.debug.coreDebug(9, 0, 0); g.hold('heavy', true); for (let i = 0; i < 15; i++) window.__step(1); });
  shots.push(await shot('action-cleave'));
  await page.evaluate(() => { const g = window.__game; g.hold('heavy', false); for (let i = 0; i < 30; i++) window.__step(1); });

  // ---------------------------------------------------------------- dash / dash attack / parry / cast / form
  // Each kit check runs in its own fresh run before wave 0 can spawn (0.55 s),
  // so live enemies can never interrupt the presses.
  const kit = await page.evaluate(() => {
    const g = window.__game; const out = {};
    const fresh = () => { g.release(); g.debug.beginRun(); window.__step(2); g.debug.coreDebug(9, 0, 0); g.debug.coreDebug(11, 320, 270); };
    // dash + dash attack
    fresh();
    const c0 = g.snap.player.dashCharges;
    g.press('dash'); window.__step(2);
    out.dashState = g.snap.player.state === 2 ? 2 : -1; out.charges = [c0, g.snap.player.dashCharges];
    let sawDashAtk = false;
    g.press('light');
    for (let i = 0; i < 18; i++) { const r = window.__step(1); if (r.player && r.player.state === 1 && r.player.atkKind === 6) sawDashAtk = true; }
    out.dashAtk = sawDashAtk;
    // parry
    fresh();
    g.press('parry'); window.__step(1);
    out.parryState = g.snap.player.state === 3 ? 3 : -1;
    // cast
    fresh();
    const pj0 = window.__snap().projectiles;
    g.press('cast'); window.__step(2);
    out.castCd = g.snap.player.castCd; out.projDelta = window.__snap().projectiles - pj0;
    // form
    fresh();
    const f0 = g.snap.player.form; g.press('flip'); window.__step(2); out.form = [f0, g.snap.player.form];
    return out;
  });
  ok('dash consumes a charge and enters dash state', kit.dashState === 2 && kit.charges[1] === kit.charges[0] - 1, JSON.stringify(kit.charges));
  ok('dash attack triggers during dash', kit.dashAtk === true);
  ok('parry enters parry state', kit.parryState === 3);
  ok('basic cast fires and starts cooldown', kit.castCd > 0.5 && kit.projDelta >= 1, `cd=${kit.castCd} projDelta=${kit.projDelta}`);
  ok('form swap toggles', kit.form[0] !== kit.form[1], `${kit.form}`);

  // ---------------------------------------------------------------- boon grant + skill cast + LOOK
  const skill = await page.evaluate(() => {
    const g = window.__game;
    g.release(); g.debug.beginRun(); window.__step(2);
    g.debug.coreDebug(5, 0, 1); g.debug.coreDebug(9, 0, 0);
    for (let i = 0; i < 3; i++) window.__step(1);
    const slots = [...g.snap.player.skillId]; const lvs = [...g.snap.player.skillLv];
    g.press('skill1'); let evs = 0; let cd = 0;
    for (let i = 0; i < 12; i++) { const r = window.__step(1); evs |= (r.events || 0); if (r.player) cd = r.player.skillCd[0]; }
    return { slots, lvs, evs, cd };
  });
  ok('granted art takes slot 1 and casts', skill.slots[0] === 0 && skill.lvs[0] >= 1 && (skill.evs & 1024) !== 0 && skill.cd > 0.5, JSON.stringify(skill));
  shots.push(await shot('action-skill-nova'));
  // try every active art once for crashes & cooldowns
  const allSkills = await page.evaluate(() => {
    const g = window.__game; const fails = [];
    // each art is tested in its own fresh run before wave 0 can spawn (0.55 s)
    for (let id = 0; id < 15; id++) {
      g.debug.beginRun(); window.__step(2);
      g.core.setSlot(0, id, 1); window.__step(1);
      if (g.snap.player.skillId[0] !== id) { fails.push(id); continue; }
      g.debug.coreDebug(9, 0, 0);
      g.press('skill1');
      let evs = 0; for (let i = 0; i < 16; i++) evs |= (window.__step(1).events || 0);
      if (!(evs & 1024)) fails.push(id);
    }
    g.debug.beginRun(); for (let i = 0; i < 35; i++) window.__step(1);
    return fails;
  });
  ok('all 15 active arts cast without error', allSkills.length === 0, `fails=${allSkills}`);

  // ---------------------------------------------------------------- clear arena → gates → draft → boss
  // Round 11 last-kill beat: clear all three waves with real kills so the
  // final kill fires hitstop + slow-mo + the CLEAR callout.
  await page.evaluate(() => {
    const g = window.__game;
    g.debug.beginRun();
    for (let wv = 0; wv < 3; wv++) {
      for (let i = 0; i < 150; i++) { window.__step(1); if (g.snap.enemies.length > 0) break; }
      g.debug.coreDebug(1, 0, 0);
      for (let i = 0; i < 12; i++) window.__step(1);
    }
    for (let i = 0; i < 6; i++) window.__step(1);
    g.debug.coreDebug(11, 320, 470); // clear of the centre gate ring (gates now at y=320)
  });
  shots.push(await shot('room-clear'));
  const gates = await page.evaluate(() => {
    const g = window.__game; g.debug.coreDebug(9, 0, 0);
    const s = window.__qa.clearRoom();
    for (let i = 0; i < 12; i++) window.__step(1);
    const pos = { x: g.snap.player.x, y: g.snap.player.y };
    const cam = { x: g.host.camCx == null ? 320 : g.host.camCx, y: g.host.camCy == null ? 320 : g.host.camCy, z: g.host.camZoom || 1 };
    const gatesScreen = g.snap.choices.gates.map((gt) => ({
      type: gt.type, x: Math.round(320 + (gt.x - cam.x) * cam.z), y: Math.round(180 + (gt.y - cam.y) * cam.z),
      labelY: Math.round(180 + (gt.y - 82 - cam.y) * cam.z),
    }));
    // step clear of the three gate rings (centre gate sits near mid-floor)
    g.debug.coreDebug(11, 320, 470);
    return { runScene: s.runScene, gateCount: s.gateCount, gates: s.gates, gatesScreen, gilt: s.gilt, hp: s.player.hp, stage: s.stage, pos };
  });
  const clearOfRings = gates.gates.every((gt) => Math.hypot(gates.pos.x - gt.x, gates.pos.y - gt.y) > 44);
  ok('opening gates places the keeper outside every gate ring', clearOfRings, JSON.stringify(gates.pos));
  ok('arena clear opens 3 gates (boon + rest + spirit)', gates.runScene === 3 && gates.gateCount === 3 && gates.gates.length === 3 && gates.gates[0].type === 0 && gates.gates[1].type === 1 && gates.gates[2].type === 5, JSON.stringify(gates));
  ok('all gate rings + labels are inside the viewport on gates entry', gates.gatesScreen.every((gt) => gt.x >= 24 && gt.x <= 616 && gt.y >= 60 && gt.y <= 300 && gt.labelY >= 40), JSON.stringify(gates.gatesScreen));
  ok('BOON gate is centre-stage (first draft on walking forward)', gates.gates[0].type === 0 && Math.abs(gates.gates[0].x - 320) < 2, JSON.stringify(gates.gates));
  await page.evaluate(() => window.__step(90)); // let clear-reward FX settle
  shots.push(await shot('gates'));
  const draftOpen = await page.evaluate(() => {
    const g = window.__game; const gt = g.snap.choices.gates;
    g.debug.coreDebug(11, gt[0].x, gt[0].y); // walk into boon ring -> dwell
    const r = window.__qa.until((s) => s.runScene === 4, 90);
    return { ok: r.ok, s: r.s, choiceCount: r.s.draft ? r.s.draft.choices.length : 0 };
  });
  ok('standing in BOON ring opens a 3-card draft', draftOpen.ok && draftOpen.choiceCount === 3, `steps=${draftOpen.s && draftOpen.s.runScene}`);
  shots.push(await shot('draft'));
  const toStage1 = await page.evaluate(() => {
    const g = window.__game; window.__qa.tap('right', 1); window.__qa.tap('confirm', 2);
    for (let i = 0; i < 60; i++) window.__step(1);
    return window.__snap();
  });
  ok('draft pick advances to stage 1 arena', toStage1.runScene === 1 && toStage1.stage === 1, `scene=${toStage1.runScene} stage=${toStage1.stage}`);
  const toBoss = await page.evaluate(() => {
    const g = window.__game; g.debug.forceStage(2);
    for (let i = 0; i < 80; i++) window.__step(1);
    // wait for a telegraphed boss move at ~40% of its tell for the screenshot
    for (let i = 0; i < 420; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.state === 1 && g.snap.boss.stateT > 0.28) break; }
    return window.__snap();
  });
  ok('stage 2 is the Bell Widow boss', toBoss.runScene === 2 && toBoss.stage === 2 && toBoss.boss && toBoss.boss.hp === 3000, JSON.stringify(toBoss.boss));
  await shot('boss-widow');
  const bossFrame = await page.evaluate(() => {
    const g = window.__game; let off = 0, n = 0, minZ = 9;
    for (let i = 0; i < 30; i++) window.__step(1);
    for (let i = 0; i < 90; i++) {
      window.__step(1);
      const b = g.snap.boss; if (!b || !b.present) continue;
      n++;
      const z = g.host.camZoom || 1; minZ = Math.min(minZ, z);
      const camX = g.host.camCx == null ? 320 : g.host.camCx, camY = g.host.camCy == null ? 320 : g.host.camCy;
      const sx = 320 + (b.x - camX) * z, sy = 180 + (b.y - camY) * z;
      if (sx < 20 || sx > 620 || sy < 36 || sy > 324) off++;
    }
    return { off, n, minZ: Math.round(minZ * 100) / 100 };
  });
  ok('boss stays framed on screen during the fight', bossFrame.n > 0 && bossFrame.off <= Math.ceil(bossFrame.n * 0.03), JSON.stringify(bossFrame));
  const bossPhase = await page.evaluate(() => {
    const g = window.__game;
    g.debug.coreDebug(3, 2300, 0);
    const r = window.__qa.until((s) => s.boss && s.boss.phase === 1, 240);
    for (let i = 0; i < 40; i++) window.__step(1);
    return { ok: r.ok, boss: window.__snap().boss, events: r.s.events };
  });
  ok('boss phase shifts at 50% HP', bossPhase.ok && bossPhase.boss.phase === 1, JSON.stringify(bossPhase.boss));
  shots.push(await shot('boss-widow-phase2'));
  const bossSlain = await page.evaluate(() => {
    const g = window.__game;
    g.debug.coreDebug(3, 9999, 0);
    let saw = false;
    for (let i = 0; i < 120; i++) {
      window.__step(1);
      const b = g.snap.boss;
      if (b && b.present && (b.state | 0) === 6 && (b.stateT || 0) > 0.35) { saw = true; break; }
    }
    return saw;
  });
  ok('boss death animation state reached (slain beat)', bossSlain);
  await shot('boss-slain');
  const bossClear = await page.evaluate(() => {
    const g = window.__game;
    const r = window.__qa.until((s) => s.runScene === 3, 400);
    return r.s;
  });
  ok('boss death opens gates', bossClear.runScene === 3 && bossClear.gateCount === 2, JSON.stringify({ scene: bossClear.runScene, gates: bossClear.gates }));
  ok('boss gates are active/passive boons', bossClear.gates[0].type === 0 && bossClear.gates[1].type === 6, JSON.stringify(bossClear.gates));
  const toStage2 = await page.evaluate(() => {
    const g = window.__game; g.action(5, 1);
    for (let i = 0; i < 5; i++) window.__step(1);
    const pref = g.snap.choices.draftPref; const dc = g.snap.choices.draftCount;
    g.action(1, 0);
    for (let i = 0; i < 5; i++) window.__step(1);
    const mid = window.__snap();
    const pref2 = g.snap.choices.draftPref; const dc2 = g.snap.choices.draftCount;
    g.action(1, 0);
    for (let i = 0; i < 8; i++) window.__step(1);
    return { pref, dc, mid, pref2, dc2, s: window.__snap() };
  });
  ok('passive gate biases the draft', toStage2.pref === 1 && toStage2.dc === 3, `pref=${toStage2.pref}`);
  ok('boss clear chains a second draft from the opposite pool', toStage2.mid.runScene === 4 && toStage2.pref2 === 0 && toStage2.dc2 === 3, `mid=${toStage2.mid.runScene} pref2=${toStage2.pref2}`);
  ok('run advances to stage 3 arena after both drafts', toStage2.s.runScene === 1 && toStage2.s.stage === 3, `stage=${toStage2.s.stage}`);

  // ---------------------------------------------------------------- save & continue
  await page.evaluate(() => window.__step(6));
  const savedSlots = await page.evaluate(() => (window.__game.host.runSave && window.__game.host.runSave.slots || []).map((s) => (s ? s.id : -1)));
  await bootPage(page, '?step');
  await installQa();
  const titleAfter = await snap(() => ({ items: window.__game.host.titleItems.map((i) => i.id), scene: window.__game.scene }));
  ok('reload shows CONTINUE on title', titleAfter.items.includes('continue') && titleAfter.scene === 'title', JSON.stringify(titleAfter.items));
  await shot('title-continue');
  const cont = await page.evaluate(() => { window.__qa.tap('confirm', 2); for (let i = 0; i < 20; i++) window.__step(1); return window.__snap(); });
  ok('CONTINUE resumes saved stage & build', cont.scene === 'run' && cont.stage === 3 && savedSlots.length === 3 && cont.player.skillId.every((id, i) => id === savedSlots[i]) && savedSlots.some((id) => id >= 0), `stage=${cont.stage} slots=${cont.player.skillId} saved=${savedSlots}`);

  // ---------------------------------------------------------------- shop
  const shop = await page.evaluate(() => {
    const g = window.__game; g.debug.forceStage(4); for (let i = 0; i < 24; i++) window.__step(1);
    g.debug.grantSkill(0, 1); g.debug.grantSkill(15, 1);
    g.debug.setGilt(20); g.debug.coreDebug(9, 0, 0);
    const s = window.__qa.clearRoom();
    return { runScene: s.runScene, gates: s.gates.map((x) => x.type), gilt: s.gilt, stage: s.stage };
  });
  ok('stage 4 gates are BOON + SHOP + SPIRIT', shop.runScene === 3 && shop.stage === 4 && shop.gates.length === 3 && shop.gates[0] === 6 && shop.gates[1] === 2 && shop.gates[2] === 5, JSON.stringify(shop));
  await page.evaluate(() => { window.__game.debug.coreDebug(11, window.__game.snap.choices.gates[1].x, window.__game.snap.choices.gates[1].y); window.__qa.until((s) => s.runScene === 5, 90); });
  const shopState = await snap(() => ({ rs: window.__game.snap.header.runScene, offers: window.__game.snap.choices.shop, gilt: window.__game.snap.header.gilt }));
  ok('SHOP scene opens with offers (rank-up, mystery boon, tonic)', shopState.rs === 5 && shopState.offers.length === 3 && shopState.offers.some((o) => o.type === 2 && o.cost === 14) && shopState.offers.some((o) => o.type === 1), JSON.stringify(shopState.offers));
  const shopRows = await page.evaluate(() => window.__shopRowsOf(window.__game.snap.choices).map((r) => ({ type: r.type, cost: r.cost || 0 })));
  ok('shop rows: Mystery Boon is its own row and exactly one LEAVE row is last', shopRows.length === 4 && shopRows.some((r) => r.type === 2 && r.cost === 14) && shopRows.filter((r) => r.type === 9).length === 1 && shopRows[shopRows.length - 1].type === 9, JSON.stringify(shopRows));
  shots.push(await shot('shop'));
  const bought = await page.evaluate(() => {
    const g = window.__game; const before = g.snap.header.gilt; window.__qa.tap('confirm', 2);
    const after = window.__snap().gilt; const sold = g.snap.choices.shop[0].sold;
    window.__qa.tap('pause', 2); for (let i = 0; i < 6; i++) window.__step(1);
    return { before, after, sold, s: window.__snap() };
  });
  ok('shop purchase deducts gilt and can leave', bought.after < bought.before && bought.sold && bought.s.runScene === 2 && bought.s.stage === 5, JSON.stringify({ before: bought.before, after: bought.after, stage: bought.s.stage }));

  // ---------------------------------------------------------------- event + thief dialogue + ending
  await page.evaluate(() => { window.__game.debug.forceStage(6); for (let i = 0; i < 30; i++) window.__step(1); });
  const ev = await page.evaluate(() => {
    const g = window.__game; const s = window.__qa.clearRoom();
    return { rs: s.runScene, gates: s.gates.map((x) => x.type), stage: s.stage };
  });
  ok('stage 6 gates are BOON + EVENT + REST', ev.rs === 3 && ev.stage === 6 && ev.gates.length === 3 && ev.gates[0] === 0 && ev.gates[1] === 4 && ev.gates[2] === 1, JSON.stringify(ev));
  await page.evaluate(() => { window.__game.debug.coreDebug(11, window.__game.snap.choices.gates[1].x, window.__game.snap.choices.gates[1].y); window.__qa.until((s) => s.runScene === 6, 90); });
  const evState = await snap(() => ({ rs: window.__game.snap.header.runScene, id: window.__game.snap.choices.eventId, n: window.__game.snap.choices.eventOptCount }));
  ok('EVENT scene opens', evState.rs === 6 && evState.n === 2, JSON.stringify(evState));
  shots.push(await shot('event'));
  const evStage = await page.evaluate(() => {
    const g = window.__game; window.__qa.tap('confirm', 3);
    for (let i = 0; i < 12; i++) window.__step(1);
    return { dia: g.host.dialogue && g.host.dialogue.id, scene: g.host.scene, stage: window.__snap().stage };
  });
  ok('event resolves into stage 7 arena', evStage.stage === 7 && !evStage.dia, JSON.stringify(evStage));
  await page.evaluate(() => { window.__game.debug.forceStage(8); for (let i = 0; i < 18; i++) window.__step(1); });
  const thief = await page.evaluate(() => {
    const g = window.__game;
    return { dia: g.host.dialogue && g.host.dialogue.id, scene: g.host.scene, stage: window.__snap().stage };
  });
  ok('stage 8 final boss opens thief dialogue', thief.stage === 8 && thief.dia === 'thief', JSON.stringify(thief));
  shots.push(await shot('dialogue-thief'));
  const preEnd = await page.evaluate(() => {
    const g = window.__game;
    for (let i = 0; i < 4; i++) window.__qa.tap('confirm', 2);
    for (let i = 0; i < 120; i++) window.__step(1);
    const s0 = window.__snap();
    g.debug.coreDebug(3, 99999, 0);
    const r = window.__qa.until((s) => s.scene === 'ending', 500);
    return { diaDone: !g.host.dialogue, bossPresent: Boolean(s0.boss), ending: r.ok, info: g.host.endingInfo, scene: g.host.scene, hasSave: Boolean(g.host.runSave), clears: g.meta.clears };
  });
  ok('thief dialogue ends and the final boss can be beaten', preEnd.diaDone && preEnd.bossPresent && preEnd.ending, JSON.stringify({ dia: preEnd.diaDone, boss: preEnd.bossPresent, ending: preEnd.ending }));
  ok('ending pays Moon and clears the run save', preEnd.info && preEnd.info.moon > 0 && preEnd.hasSave === false && preEnd.clears >= 1, JSON.stringify(preEnd.info));
  await page.evaluate(() => window.__step(30));
  shots.push(await shot('ending'));
  await page.evaluate(() => window.__qa.tap('confirm', 3));
  const hub = await snap(() => ({ scene: window.__game.scene, meta: { ...window.__game.meta }, hub: { x: window.__game.host.hub.x, y: window.__game.host.hub.y } }));
  ok('ending returns to the Mirror Hall', hub.scene === 'hub', hub.scene);
  ok('Moon banked in meta', hub.meta.moon >= preEnd.info.moon, `${hub.meta.moon}`);
  shots.push(await shot('hub'));

  // hub stations: arsenal, mirror, kiku message, descent
  const hubTest = await page.evaluate(() => {
    const g = window.__game, h = g.host; const out = {};
    const w0 = g.meta.weapon;
    h.hub.x = 238; h.hub.y = 204; window.__step(2); window.__qa.tap('confirm', 2);
    out.weapon = [w0, g.meta.weapon];
    h.hub.x = 126; h.hub.y = 214; window.__step(2); window.__qa.tap('confirm', 2);
    out.mirror = g.host.overlay; window.__qa.tap('pause', 2);
    h.hub.x = 518; h.hub.y = 216; window.__step(2); window.__qa.tap('confirm', 2);
    out.kiku = Boolean(h.hub.msg); window.__qa.tap('confirm', 2);
    return out;
  });
  ok('hub arsenal cycles the blade', hubTest.weapon[0] !== hubTest.weapon[1], JSON.stringify(hubTest.weapon));
  ok('hub mirror station opens the Mirror', hubTest.mirror === 'mirror');
  ok('hub Kiku talks', hubTest.kiku === true);

  // moonfall station (locked before the first clear; toggled with Enter once unlocked)
  const mf = await page.evaluate(() => {
    const g = window.__game, h = g.host;
    h.hub.x = 320; h.hub.y = 236; window.__step(2);
    const near = h.hub.near && h.hub.near.id;
    g.meta.pact = 0; g.meta.moonfall = false;
    const t = [];
    t.push(g.meta.pact | 0);
    for (let i = 0; i < 4; i++) { window.__qa.tap('confirm', 2); t.push(g.meta.pact | 0); }
    return { near, t };
  });
  ok('Moonfall station cycles three pact tiers after the first clear', mf.near === 'moonfall' && mf.t.join(',') === '0,1,2,3,0', JSON.stringify(mf));

  // mirror purchase + vit raises max HP on the next run
  const mir = await page.evaluate(() => {
    const g = window.__game, h = g.host;
    h.hub.x = 126; h.hub.y = 214; window.__step(2); window.__qa.tap('confirm', 2);
    const m0 = g.meta.moon, v0 = g.meta.vit, overlay = g.host.overlay;
    window.__qa.tap('confirm', 2);
    const res = { overlay, m0, m1: g.meta.moon, v0, v1: g.meta.vit };
    window.__qa.tap('pause', 2);
    return res;
  });
  ok('mirror purchase deducts Moon and raises rank', mir.overlay === 'mirror' && mir.v1 === mir.v0 + 1 && mir.m1 === mir.m0 - 40, JSON.stringify(mir));

  // ---------------------------------------------------------------- fresh hub run: pause/build, restart, map, death
  const runFlow = await page.evaluate(() => {
    const g = window.__game, h = g.host;
    h.hub.x = 404; h.hub.y = 194; window.__step(2); window.__qa.tap('confirm', 2);
    for (let i = 0; i < 70; i++) window.__step(1);
    return { scene: g.scene, s: window.__snap() };
  });
  ok('hub descent starts a new run (dojo skipped)', runFlow.scene === 'run' && runFlow.s.runScene === 1 && runFlow.s.enemies >= 5, `${runFlow.scene}`);
  ok('Mirror vit rank raises starting HP to 9', runFlow.s && runFlow.s.player.maxHp === 9, `maxHp=${runFlow.s && runFlow.s.player.maxHp}`);
  await page.evaluate(() => { const g = window.__game; g.debug.grantSkill(0, 2); g.debug.grantSkill(24, 1); for (let i = 0; i < 6; i++) window.__step(1); });
  const pause = await page.evaluate(() => { window.__qa.tap('pause', 2); return { overlay: window.__game.overlay, sr: document.getElementById('sr-status').textContent }; });
  ok('ESC opens pause overlay', pause.overlay === 'pause');
  ok('pause SR exposes BUILD details', /Paused/i.test(pause.sr) && /Petal Storm level 2/i.test(pause.sr) && /Keen Edge level 1/i.test(pause.sr), pause.sr.slice(0, 90));
  shots.push(await shot('pause-build'));
  // restart fight keeps the build and restarts the same stage
  const restart = await page.evaluate(() => {
    const g = window.__game;
    window.__qa.tap('down', 1); window.__qa.tap('confirm', 2);
    for (let i = 0; i < 45; i++) window.__step(1);
    const s = window.__snap();
    return { scene: g.scene, overlay: g.host.overlay, stage: s.stage, maxHp: s.player.maxHp, slots: s.player.skillId, slotLv: s.player.skillLv, lv: s.lv, enemies: s.enemies };
  });
  ok('pause Restart Fight restarts the stage with the build intact', restart.scene === 'run' && restart.overlay === null && restart.stage === 0 && restart.slots[0] === 0 && restart.slotLv[0] === 2 && restart.lv[24] === 1 && restart.enemies >= 5, JSON.stringify(restart));
  await page.evaluate(() => { window.__qa.tap('map', 2); });
  ok('M opens route map', await snap(() => window.__game.overlay === 'map'));
  shots.push(await shot('map'));
  await page.evaluate(() => { window.__qa.tap('pause', 2); });

  const dead = await page.evaluate(() => {
    const g = window.__game; const m0 = g.meta.moon, d0 = g.meta.deaths;
    const r = window.__qa.until((s) => s.runScene === 7, 5000);
    const di = g.host.deadInfo;
    return { ok: r.ok, steps: r.steps, di, m0, d0, moon: g.meta.moon, deaths: g.meta.deaths };
  });
  ok('standing still in a wave can kill the keeper (death path)', dead.ok && dead.di && dead.di.pay > 0, JSON.stringify({ steps: dead.steps, pay: dead.di && dead.di.pay }));
  // Round 13 instant retry: banking is deferred until the player leaves, so
  // at the death card Moon is un-banked but the death already counted.
  ok('death counts but defers Moon banking (retry forfeits pay)', dead.moon === dead.m0 && dead.deaths === dead.d0 + 1, `${dead.m0}->${dead.moon} deaths ${dead.d0}->${dead.deaths}`);
  await page.evaluate(() => window.__step(20));
  shots.push(await shot('dead'));
  await page.evaluate(() => window.__qa.tap('confirm', 2));
  const retried = await snap(() => { const s = window.__snap(); return { scene: window.__game.scene, hp: s.player.hp, maxHp: s.player.maxHp, runScene: s.runScene }; });
  ok('death overlay Enter instantly retries the chamber at full HP', retried.scene === 'run' && retried.hp === retried.maxHp && retried.runScene === 1, JSON.stringify(retried));
  // Die again on purpose, then Esc banks the pay and returns to the hall.
  await page.evaluate(() => { const g = window.__game; g.debug.setHp(0); window.__qa.until((s) => s.runScene === 7, 400); });
  const moonBeforeEsc = await snap(() => window.__game.meta.moon);
  await page.evaluate(() => window.__qa.tap('pause', 2));
  const banked = await snap(() => ({ scene: window.__game.scene, moon: window.__game.meta.moon }));
  ok('death overlay Esc banks Moon and returns to hall', banked.scene === 'hub' && banked.moon > moonBeforeEsc, `${moonBeforeEsc}->${banked.moon} scene=${banked.scene}`);

  // abandon run: pause -> ABANDON RUN -> confirm overlay -> CONFIRM -> title, no run save
  const abandon = await page.evaluate(() => {
    const g = window.__game, h = g.host;
    h.hub.x = 404; h.hub.y = 194; window.__step(2); window.__qa.tap('confirm', 2);
    for (let i = 0; i < 45; i++) window.__step(1);
    window.__qa.tap('pause', 2);
    for (let i = 0; i < 3; i++) window.__qa.tap('down', 1);
    window.__qa.tap('confirm', 2);
    const overlay = h.overlay;
    window.__qa.tap('right', 1); window.__qa.tap('confirm', 2);
    return { overlay, scene: g.scene, save: Boolean(g.host.runSave), title: g.host.titleItems.map((i) => i.id) };
  });
  ok('abandon run asks for confirm and clears the save', abandon.overlay === 'confirm' && abandon.scene === 'title' && abandon.save === false && !abandon.title.includes('continue'), JSON.stringify(abandon));

  // extra boss captures for review: Ink Crane (stage 5) and Mirror Thief (stage 8)
  const crane = await page.evaluate(() => {
    const g = window.__game;
    g.debug.forceStage(5);
    for (let i = 0; i < 150; i++) window.__step(1);
    const s0 = window.__snap();
    for (let i = 0; i < 460; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.state === 1 && g.snap.boss.stateT > 0.3) break; }
    return { stage: s0.stage, id: s0.boss && s0.boss.id, tell: g.snap.boss && g.snap.boss.state };
  });
  ok('forceStage(5) starts the Ink Crane', crane.stage === 5 && crane.id === 'ink_crane', JSON.stringify(crane));
  shots.push(await shot('boss-crane'));
  const thiefShot = await page.evaluate(() => {
    const g = window.__game;
    g.debug.forceStage(8);
    for (let i = 0; i < 30; i++) window.__step(1);
    for (let k = 0; k < 4 && g.host.dialogue; k++) { window.__qa.tap('confirm', 2); }
    for (let i = 0; i < 160; i++) window.__step(1);
    for (let i = 0; i < 460; i++) { window.__step(1); if (g.snap.boss && g.snap.boss.state === 1 && g.snap.boss.stateT > 0.2) break; }
    const sum = window.__snap();
    return { stage: sum.stage, id: sum.boss && sum.boss.id, state: g.snap.boss && g.snap.boss.state };
  });
  ok('forceStage(8) starts the Mirror Thief', thiefShot.stage === 8 && thiefShot.id === 'mirror_thief', JSON.stringify(thiefShot));
  shots.push(await shot('boss-thief'));

  // ---------------------------------------------------------------- noart + responsive + focus
  const p2 = await context.newPage();
  hookLogs(p2, 'noart');
  await bootPage(p2, '?step&noart');
  const noart = await p2.evaluate(() => ({ ready: Boolean(window.__KAGAMI_READY), art: window.__ART_APPLIED, scene: window.__game && window.__game.scene }));
  ok('?noart boots cleanly with procedural plates', noart.ready && noart.art === false && noart.scene === 'title', JSON.stringify(noart));
  await p2.screenshot({ path: path.join(SHOTS, 'kagami-9.0-noart.png') });
  await p2.close();

  await page.setViewportSize({ width: 1024, height: 576 });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  const vp1 = await snap(() => ({ w: document.getElementById('view').style.width, h: document.getElementById('view').style.height, hint: getComputedStyle(document.getElementById('small-hint')).display }));
  ok('1024x576 fills without letterbox', vp1.w === '1024px' && vp1.h === '576px' && vp1.hint === 'none', JSON.stringify(vp1));
  await page.setViewportSize({ width: 600, height: 400 });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  const vp2 = await snap(() => ({ hint: getComputedStyle(document.getElementById('small-hint')).display, text: document.getElementById('small-hint').textContent }));
  ok('small window shows resize hint', vp2.hint === 'block' && /SMALL WINDOW/.test(vp2.text), JSON.stringify(vp2));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));

  // focus ring visible? (focus-visible outline on canvas)
  await page.evaluate(() => { window.__game.debug.goTitle(); window.__step(1); });
  await page.locator('#view').focus();
  const focus = await snap(() => { const c = document.getElementById('view'); const cs = getComputedStyle(c); return { outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, offset: cs.outlineOffset }; });
  ok('canvas focus style is inset (not clipped)', /solid 3px/.test(focus.outline) && focus.offset === '-5px', JSON.stringify(focus));
} catch (e) {
  flowError = e;
  console.error('QA FLOW ERROR:', e && e.stack || e);
}

// close everything
await browser.close();
server.close();
console.log(`\nQA summary: ${results.filter((r) => r.ok).length}/${results.length} passed; errors=${errors.length}; warnings=${warnings.length}`);
if (errors.length) console.log('ERRORS:\n' + errors.slice(0, 20).join('\n'));
if (warnings.length) console.log('WARNINGS:\n' + warnings.slice(0, 10).join('\n'));
console.log('shots:', shots.map((s) => path.basename(s)).join(', '));
const report = { results, errors, warnings, shots: shots.map((s) => path.basename(s)), flowError: flowError ? String(flowError) : null };
fs.writeFileSync(path.join(SHOTS, 'kagami-9.0-qa-report.json'), JSON.stringify(report, null, 2));
process.exitCode = (results.some((r) => !r.ok) || errors.length || flowError) ? 1 : 0;
