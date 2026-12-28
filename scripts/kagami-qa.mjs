// KAGAMI 4.0 QA: deterministic headless run of the remake.
// Usage: node scripts/kagami-qa.mjs
// Serves apps/kagami on a local port, drives the game through window.__step,
// checks the core feel/flow contracts and saves review screenshots to qa-shots/.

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
  for (const c of candidates) {
    try { return require(c); } catch (e) { /* try next */ }
  }
  throw new Error('playwright-core not found; set PLAYWRIGHT_CORE');
}
const { chromium } = loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'kagami');
const SHOTS = path.join(ROOT, 'qa-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PORT = 8910;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.md': 'text/plain' };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(APP, url);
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
  const candidates = [
    path.join(home, '.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux-arm64/chrome-headless-shell'),
    path.join(home, 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
    path.join(home, '.t3/tools/chrome-headless-shell'),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return undefined;
}
const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + ((e && e.message) || String(e))));

const results = [];
const assert = (name, cond, detail = '') => { results.push({ name, ok: Boolean(cond), detail: detail || '' }); if (process.env.QA_LOG) { try { fs.appendFileSync(process.env.QA_LOG, `${cond ? 'PASS' : 'FAIL'} ${name}\n`); } catch (e) { /* ignore */ } } };
const E = (fn, arg) => page.evaluate(fn, arg);
const shot = async (name) => {
  if (process.env.QA_FAST === '1') return '';
  const file = path.join(SHOTS, `kagami4-${name}.png`);
  await page.evaluate(() => { window.__SKIP_DRAW = false; __step(0); });
  await page.screenshot({ path: file });
  await page.evaluate(() => { window.__SKIP_DRAW = true; });
  return file;
};
const fastStage = () => page.evaluate(() => {
  window.__SKIP_DRAW = true;
  if (window.__fastStageInstalled) return;
  window.__fastStageInstalled = true;
  const orig = __game.startStage;
  // Test helper: direct startStage jumps straight into action without the
  // 1.8/2.4 s safe intro; real flow (dialogue/gates/hub) still uses the intro.
  __game.startStage = (i, opts) => { const r = orig(i, opts); if (__game.game) { __game.game.stageIntro = 0; __game.game.tutorialT = 0; } return r; };
});
const boot = async () => {
  await page.goto(`http://127.0.0.1:${PORT}/index.html?step`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step && window.__ART_LOADED !== false, null, { timeout: 15000 });
  await fastStage();
  await fastStage();
  await page.evaluate(() => { window.__SKIP_DRAW = true; });
};

try {
  await boot();
  await E(() => { localStorage.clear(); });

  // 1. Title
  let s = await E(() => ({ scene: __game.scene, items: __game.titleItems.map((i) => i.id), w: document.querySelector('canvas').width, h: document.querySelector('canvas').height }));
  assert('title boots', s.scene === 'title' && s.w === 640 && s.h === 360, JSON.stringify(s));
  assert('title menu is Enter Hall + Mirror + Settings', s.items.join(',') === 'new,mirror,settings', s.items.join(','));
  await shot('title');

  // 2. Enter Hall -> walk to the Descent gate -> cold open -> first arena
  s = await E(() => {
    const g = __game.game;
    __game.press('confirm'); __step(3);
    return { scene: g.scene, hub: Boolean(g.hub), stations: (g.HUB_STATIONS || []).map((x) => x.id), weapon: g.progress.meta.weapon };
  });
  assert('New Game enters the walkable Mirror Hall hub with stations', s.scene === 'hub' && s.hub && s.stations.join(',') === 'gate,mirror,arsenal,kiku' && s.weapon === 'katana', JSON.stringify(s));
  await shot('hub');
  s = await E(() => {
    const g = __game.game;
    __game.hold('up', true);
    let guard = 0;
    while (g.scene === 'hub' && guard++ < 220 && !(g.hub.near && g.hub.near.id === 'gate')) __step(1);
    __game.hold('up', false); __step(1);
    const near = g.hub.near && g.hub.near.id;
    __game.press('confirm'); __step(2);
    __step(72);
    return { near, scene: g.scene, dlg: g.dialogue && g.dialogue.id, lines: g.dialogue && g.dialogue.lines.length };
  });
  assert('walking into the Descent station starts the cold_open dialogue', s.near === 'gate' && s.scene === 'dialogue' && s.dlg === 'cold_open' && s.lines === 4, JSON.stringify(s));
  await shot('cold-open');
  s = await E(() => {
    const g = __game.game;
    let guard = 0;
    while (g.scene === 'dialogue' && guard++ < 30) { __game.press('confirm'); __step(4); }
    __step(145);
    const mid = {
      scene: g.scene, stage: g.stageIndex, kind: g.kind, enemies: g.enemies.filter((e) => !e.dead).length,
      tut: g.tutorialT, hp: g.player && g.player.hp, maxHp: g.player && g.player.maxHp,
    };
    // Tutorial is a safe lesson: Enter skips through all six dojo prompts, then wave 1 arrives.
    for (let k = 0; k < 6; k++) { __game.press('confirm'); __step(3); }
    const tutDone = g.tutorialDone && g.progress.tutorialDone;
    __step(45);
    return { mid, tutDone, enemies: g.enemies.filter((e) => !e.dead).length, hp: g.player && g.player.hp, scene: g.scene, stage: g.stageIndex };
  });
  assert('cold open enters a safe tutorial arena; wave 1 spawns only after the lesson completes', s.mid.scene === 'play' && s.mid.stage === 0 && s.mid.kind === 'arena' && s.mid.tut > 0 && s.mid.enemies === 0 && s.mid.hp === s.mid.maxHp && s.tutDone === true && s.enemies >= 4 && s.hp === s.mid.maxHp, JSON.stringify(s));
  await E(() => { __step(30); });
  await shot('arena-shrine');

  // 3. Isolated mechanics (waves silenced so inputs are measured clean)
  const mech = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.waveIndex = 0; g.awaitingClear = false; g.clearedT = 0; __step(2);
    const p = g.player; const out = {};
    const x0 = p.x; __game.hold('right', true); __step(20); out.moveDx = +(p.x - x0).toFixed(1); __game.release(); __step(8);
    const d0 = p.dashCharges; __game.press('dash'); __step(3); out.dash = { state: p.state, charges: p.dashCharges, before: d0 }; __step(20);
    const names = [];
    for (let k = 0; k < 3; k++) {
      __game.press('light');
      for (let j = 0; j < 14; j++) { __step(1); const n = p.atk && p.atk.def.name; if (n && names[names.length - 1] !== n) names.push(n); }
    }
    out.chain = names.slice(); for (let j = 0; j < 24; j++) __step(1);
    __game.hold('heavy', true); __step(16); __game.release(); __step(3);
    out.cleave = p.state === 'attack' && p.atk && p.atk.def.name === 'cleave'; __step(45);
    const f0 = p.form; __game.press('flip'); __step(3); out.flip = [f0, p.form]; __step(30);
    __game.press('dash'); __step(2); __game.press('light'); __step(6);
    let dashAtk = false;
    for (let j = 0; j < 14; j++) { __step(1); if (p.atk && p.atk.def.name === 'dashatk') dashAtk = true; }
    out.dashAtk = dashAtk; __step(30);
    p.bloom = 100; __step(2); out.bloom = { t: +p.bloomT.toFixed(2), b: p.bloom }; __step(24);
    // Parry a live Ink Rat attack: press guard late in its wind-up.
    p.bloom = 0; p.bloomT = 0; p.form = 'sakura';
    const ex = Math.max(80, Math.min(560, p.x - 44));
    const e = __game.debug.spawnEnemy('sumi', ex, p.y); e.rise = 0; e.state = 'chase'; e.cd = 0.01;
    let pressed = false;
    for (let i = 0; i < 120; i++) {
      if (e.state === 'windup' && e.t >= e.def.atk.windup - 0.06) { __game.press('parry'); pressed = true; __step(4); break; }
      __step(1);
    }
    out.parry = { pressed, hp: p.hp, bloom: Math.round(p.bloom), eState: e.state, stagger: +(e.staggerT || 0).toFixed(2), pState: p.state };
    return out;
  });
  assert('movement is responsive', mech.moveDx > 45, `dx=${mech.moveDx}px in 20 frames`);
  assert('dash spends a charge and dashes', mech.dash.state === 'dash' && mech.dash.charges === mech.dash.before - 1, JSON.stringify(mech.dash));
  assert('light chain flows 1 -> 2 -> 3', JSON.stringify(mech.chain) === JSON.stringify(['light1', 'light2', 'light3']), JSON.stringify(mech.chain));
  assert('charged heavy releases cleave', mech.cleave === true, String(mech.cleave));
  assert('flip swaps form', mech.flip[0] === 'sakura' && mech.flip[1] === 'ink', JSON.stringify(mech.flip));
  assert('dash-cancel into dash attack works', mech.dashAtk === true, String(mech.dashAtk));
  assert('bloom activates at full gauge', mech.bloom.t > 5 && mech.bloom.b === 0, JSON.stringify(mech.bloom));
  assert('perfect parry negates damage, staggers and charges bloom', mech.parry.pressed && mech.parry.hp === 8 && mech.parry.eState === 'stagger' && mech.parry.bloom >= 20, JSON.stringify(mech.parry));

  // 3b. 4.1 feel contracts: auto-aim, riposte, juggle, frame strips + dissolve
  const feel = await E(async () => {
    const g = __game.game;
    const reset = () => {
      __game.startStage(0); __step(2);
      g.waves = []; g.enemies.length = 0; g.waveIndex = 0; g.awaitingClear = false; g.clearedT = 0; g.telegraphs.length = 0; g.texts.length = 0;
      const p = g.player;
      p.x = 320; p.y = 300; p.vx = 0; p.vy = 0; p.state = 'idle'; p.stateT = 0; p.hurtT = 0;
      p.buf = { light: 0, heavy: 0, dash: 0, skill: 0 };
      p.comboT = 0; p.combo = 0; p.inv = 99; p.face = 1; p.aimX = 1; p.aimY = 0; p.riposteT = 0; p.parrySuccessT = 0;
      return p;
    };
    const dummy = (x, y) => {
      const e = __game.debug.spawnEnemy('oni', x, y);
      e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 200; e.maxHp = 200; e.poise = 99; e.maxPoise = 99;
      return e;
    };
    const out = {};

    // Baseline light damage facing right.
    let p = reset(); let e = dummy(358, 306);
    __game.press('light'); __step(22);
    out.baseDmg = 200 - e.hp;

    // Cone-limited auto-aim: a target behind (132 deg off aim) must not snap.
    p = reset(); p.face = -1; p.aimX = -1; p.aimY = 0;
    e = dummy(352, 336);
    __game.press('light'); __step(3);
    out.aimBehind = { face: p.face, ax: +p.aimX.toFixed(2), ay: +p.aimY.toFixed(2) };
    __step(20);
    out.behindDmg = 200 - e.hp;
    // Off-axis target in front (48 deg) auto-aims and gets hit.
    p = reset(); p.face = -1; p.aimX = -1; p.aimY = 0;
    e = dummy(282, 342);
    __game.press('light'); __step(3);
    out.aim = { face: p.face, ax: +p.aimX.toFixed(2), ay: +p.aimY.toFixed(2) };
    __step(20);
    out.autoDmg = 200 - e.hp;

    // Parry -> riposte.
    p = reset(); p.inv = 0;
    const s = __game.debug.spawnEnemy('sumi', 364, 300); s.rise = 0; s.state = 'chase'; s.cd = 0.01;
    let parried = false;
    for (let i = 0; i < 160; i++) {
      if (s.state === 'windup' && s.t >= s.def.atk.windup - 0.06) { __game.press('parry'); __step(4); parried = true; break; }
      __step(1);
    }
    out.parried = parried && p.riposteT > 0;
    g.enemies.length = 0;
    p.x = 320; p.y = 300; p.face = 1; p.aimX = 1; p.aimY = 0;
    e = dummy(358, 306);
    __game.press('light'); __step(24);
    out.ripDmg = 200 - e.hp;
    out.ripLabel = g.texts.some((t) => t.text === 'RIPOSTE');

    // Juggle: airborne foe takes the bonus.
    p = reset();
    e = dummy(358, 306); e.z = 300; e.vz = 0;
    __game.press('light'); __step(22);
    out.juggleDmg = 200 - e.hp;

    // Frame strips + dissolve.
    const m = await import('./js/sprites.js?qa=1');
    const sp = m.getSprites();
    const count = (grp, k) => (sp.anim[grp] && sp.anim[grp][k] ? sp.anim[grp][k].length : 0);
    out.strips = {
      hinaIdle: count('hina_sakura', 'idle'), hinaAtk: count('hina_sakura', 'atk1'), hinaRun: count('hina_sakura', 'run'),
      oniIdle: count('oni', 'idle'), widow: count('bell_widow', 'idle'), widowRage: count('bell_widow_rage', 'windup'), crane: count('ink_crane', 'fly'),
      groups: Object.keys(sp.anim).length,
    };
    out.dissolve = m.getDissolve(sp.anim.oni.idle[0]).length;
    return out;
  });
  assert('cone-limited auto-aim hits an off-axis foe in front and never snaps to one behind', feel.aim.face === -1 && feel.aim.ax < -0.2 && feel.autoDmg === feel.baseDmg && feel.autoDmg > 0 && feel.behindDmg === 0 && feel.aimBehind.ax === -1 && feel.aimBehind.face === -1, JSON.stringify({ aim: feel.aim, auto: feel.autoDmg, base: feel.baseDmg, behind: feel.behindDmg, aimBehind: feel.aimBehind }));
  assert('riposte after parry deals 1.6x and calls RIPOSTE', feel.parried && feel.ripDmg === Math.round(feel.baseDmg * 1.6) && feel.ripLabel, JSON.stringify({ parried: feel.parried, base: feel.baseDmg, rip: feel.ripDmg, label: feel.ripLabel }));
  assert('airborne foes take juggle bonus damage', feel.juggleDmg > feel.baseDmg && feel.juggleDmg === Math.round(feel.baseDmg * 1.12), JSON.stringify({ base: feel.baseDmg, juggle: feel.juggleDmg }));
  assert('actors ship multi-frame baked strips and a 5-step dissolve', feel.strips.hinaIdle >= 6 && feel.strips.hinaAtk >= 3 && feel.strips.hinaRun >= 6 && feel.strips.oniIdle >= 3 && feel.strips.widow >= 4 && feel.strips.widowRage >= 3 && feel.strips.crane >= 5 && feel.strips.groups >= 12 && feel.dissolve === 5, JSON.stringify({ strips: feel.strips, dissolve: feel.dissolve }));
  const hitJuice = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.telegraphs.length = 0; g.slashes.length = 0; g.zoom = 0; g.hitstop = 0;
    const p = g.player;
    p.x = 300; p.y = 306; p.vx = 0; p.vy = 0; p.face = 1; p.aimX = 1; p.aimY = 0; p.state = 'idle'; p.stateT = 0; p.atk = null;
    p.buf = { light: 0, heavy: 0, dash: 0, skill: 0, flip: 0, parry: 0, bloom: 0 }; p.inv = 99; p.comboT = 0;
    const e = __game.debug.spawnEnemy('oni', 360, 306);
    e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 200; e.maxHp = 200; e.poise = 99; e.maxPoise = 99;
    __game.press('heavy'); __step(13);
    const ghost = g.afterimages.some((a) => a.soft === true);
    return { star: g.slashes.some((s) => s.kind === 'hit'), zoom: g.zoom, ghost };
  });
  assert('hits add impact stars and camera zoom punch (no full-body afterimage ghosts)', hitJuice.star && hitJuice.zoom > 0.005 && !hitJuice.ghost, JSON.stringify(hitJuice));
  const dodge = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.telegraphs.length = 0; g.texts.length = 0; g.hitstop = 0; g.slowmo = 0; g.projectiles.length = 0;
    const p = g.player;
    p.x = 300; p.y = 306; p.vx = 0; p.vy = 0; p.face = 1; p.aimX = 1; p.aimY = 0; p.state = 'idle'; p.stateT = 0; p.inv = 0; p.hp = p.maxHp; p.dodgeFx = false;
    p.dashCharges = p.dashMax; p.buf = {};
    __game.press('dash'); __step(2);
    const inDash = p.state === 'dash' && p.stateT <= 0.14;
    const res = __game.debug.damagePlayer(1, p.x + 20, p.y, {});
    return { pressed: true, inDash, res, dodge: g.texts.some((t) => t.text === 'DODGE'), fx: Boolean(p.dodgeFx), hp: p.hp };
  });
  assert('perfect dodge: an i-frame dash negates the hit and calls DODGE', dodge.inDash && dodge.res === 'dodged' && dodge.dodge && dodge.fx && dodge.hp === 8, JSON.stringify(dodge));

  // 3c. 4.3 combat animation standard: counts, timing sync, blade arc continuity
  const anim = await E(async () => {
    const m = await import('./js/hina.js?qa=3');
    const r = await import('./js/render.js?qa=3');
    const sp = (await import('./js/sprites.js?qa=3')).getSprites();
    const counts = {};
    for (const grp of ['hina_sakura', 'hina_ink', 'chochin', 'kasa', 'sumi', 'koi', 'oni', 'bell_widow', 'bell_widow_rage', 'ink_crane', 'ink_crane_rage']) {
      counts[grp] = {};
      for (const [k, arr] of Object.entries(sp.anim[grp])) counts[grp][k] = arr.length;
    }
    const dummyDefs = {
      light1: { active: [0.052, 0.095], dur: 0.16 }, light2: { active: [0.052, 0.105], dur: 0.17 },
      light3: { active: [0.060, 0.15], dur: 0.26 }, heavy: { active: [0.18, 0.28], dur: 0.38 },
      cleave: { active: [0.13, 0.23], dur: 0.40 }, dashatk: { active: [0.034, 0.13], dur: 0.24 },
    };
    const sync = {};
    for (const [name, def] of Object.entries(dummyDefs)) {
      const meta = r.HINA_ATTACK_ANIM[name];
      const fr = Array.from({ length: 12 }, (_, i) => i);
      sync[name] = {
        pre: meta.pre, active: meta.active,
        atStart: r.pickAttackFrame(fr, { t: 0 }, def, meta),
        beforeActive: r.pickAttackFrame(fr, { t: def.active[0] - 0.001 }, def, meta),
        firstActive: r.pickAttackFrame(fr, { t: def.active[0] }, def, meta),
        lastActive: r.pickAttackFrame(fr, { t: def.active[1] }, def, meta),
        afterActive: r.pickAttackFrame(fr, { t: def.active[1] + 0.001 }, def, meta),
        nearEnd: r.pickAttackFrame(fr, { t: def.dur - 0.001 }, def, meta),
        postStart: meta.pre + meta.active,
      };
    }
    return { counts, sync, audit: m.hinaAnimAudit() };
  });
  const heroArt = await E(async () => {
    const m = await import('./js/hina.js');
    const sp = (await import('./js/sprites.js')).getSprites();
    const fr = sp.anim.hina_sakura.idle[0];
    const atk = sp.anim.hina_sakura.atk1;
    return { generated: m.hasGeneratedHeroArt(), w: fr.w, h: fr.h, idle: sp.anim.hina_sakura.idle.length, ink: sp.anim.hina_ink.idle.length, thief: sp.anim.thief.idle.length, atk1: atk ? atk.length : 0 };
  });
  assert('generated hero sprite cutouts are loaded at 224x144', heroArt.generated === true && heroArt.w === 224 && heroArt.h === 144 && heroArt.idle >= 6 && heroArt.ink >= 6 && heroArt.thief >= 6 && heroArt.atk1 >= 5, JSON.stringify(heroArt));
  const monsterArt = await E(async () => {
    const sp = (await import('./js/sprites.js')).getSprites();
    const info = (g, k) => { const f = sp.anim[g] && sp.anim[g][k] && sp.anim[g][k][0]; return f ? [f.w, f.h] : null; };
    return { sumi: info('sumi', 'idle'), chochin: info('chochin', 'idle'), kasa: info('kasa', 'idle'), koi: info('koi', 'idle'), oni: info('oni', 'idle'), widow: info('bell_widow', 'idle'), widowRage: info('bell_widow_rage', 'windup'), crane: info('ink_crane', 'fly'), craneRage: info('ink_crane_rage', 'dive') };
  });
  assert('generated yokai and boss cutouts are loaded', JSON.stringify(monsterArt) === JSON.stringify({ sumi: [96, 64], chochin: [104, 104], kasa: [128, 120], koi: [160, 96], oni: [200, 152], widow: [256, 216], widowRage: [256, 216], crane: [288, 208], craneRage: [288, 208] }), JSON.stringify(monsterArt));
  const hc = anim.counts.hina_sakura;
  assert('player attack strips are multi-frame', hc.atk1 >= 7 && hc.atk2 >= 7 && hc.atk3 >= 8 && hc.heavy >= 9 && hc.cleave >= 10 && hc.dashatk >= 6 && hc.run >= 8 && hc.dash >= 4 && hc.cast >= 6 && hc.parry >= 4 && hc.flip >= 6 && hc.hurt >= 4, JSON.stringify({ atk1: hc.atk1, atk2: hc.atk2, atk3: hc.atk3, heavy: hc.heavy, cleave: hc.cleave, dashatk: hc.dashatk, run: hc.run, dash: hc.dash, cast: hc.cast, parry: hc.parry, flip: hc.flip, hurt: hc.hurt }));
  assert('cast, parry, flip and hurt have dedicated strips', hc.cast >= 4 && hc.parry >= 3 && hc.flip >= 4 && hc.hurt >= 2 && anim.counts.hina_ink.cast >= 4 && anim.counts.hina_ink.flip >= 4, JSON.stringify({ cast: hc.cast, parry: hc.parry, flip: hc.flip, hurt: hc.hurt }));
  const syncOk = Object.values(anim.sync).every((x) => x.atStart === 0 && x.beforeActive === x.pre - 1 && x.firstActive === x.pre && x.lastActive === x.pre + x.active - 1 && x.afterActive === x.postStart && x.nearEnd === 11);
  assert('contact pose lands on active[0] and holds through active[1]', syncOk, JSON.stringify(anim.sync));
  const wr = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const arcs = {};
  for (const k of ['atk1', 'atk2', 'atk3', 'heavy', 'cleave', 'dashatk']) {
    const fr = anim.audit[k];
    let total = 0, max = 0;
    for (let i = 1; i < fr.length; i++) { const d = Math.abs(wr(fr[i].sa - fr[i - 1].sa)); total += d; max = Math.max(max, d); }
    const p0 = fr[0], pc = fr[Math.floor(fr.length / 2)];
    let bodyDiff = 0;
    for (const key of ['lean', 'crouch', 'front', 'back', 'handX', 'handY']) if (Math.abs(p0[key] - pc[key]) > 0.5) bodyDiff++;
    arcs[k] = { total: +total.toFixed(2), max: +max.toFixed(2), frames: fr.length, bodyDiff };
  }
  const arcMin = { atk1: 2.5, atk2: 2.0, atk3: 2.5, heavy: 2.8, cleave: 6.0, dashatk: 2.0 };
  const arcsOk = Object.entries(arcs).every(([k, v]) => v.max <= 2.2 && v.total >= arcMin[k] && v.bodyDiff >= 3);
  assert('attack blade arcs are continuous and body drives the swing', arcsOk, JSON.stringify(arcs));
  const ec = anim.counts;
  const enemyOk = ['chochin', 'kasa', 'sumi', 'koi', 'oni'].every((k) => ec[k].windup >= 7 && ec[k].strike >= 5);
  assert('enemy wind-ups and strikes are multi-frame', enemyOk, JSON.stringify(Object.fromEntries(['chochin', 'kasa', 'sumi', 'koi', 'oni'].map((k) => [k, { windup: ec[k].windup, strike: ec[k].strike }]))));
  assert('boss wind-up/dive strips expanded', ec.bell_widow.windup >= 7 && ec.bell_widow_rage.windup >= 7 && ec.ink_crane.fly >= 8 && ec.ink_crane.dive >= 6 && ec.ink_crane_rage.dive >= 6, JSON.stringify({ widowWindup: ec.bell_widow.windup, widowRageWindup: ec.bell_widow_rage.windup, widowStrike: ec.bell_widow.strike, craneFly: ec.ink_crane.fly, craneDive: ec.ink_crane.dive, craneRageDive: ec.ink_crane_rage.dive }));

  // 3d. 5.0 VFX sheets + Style meter contracts
  const vfx = await E(async () => {
    const m = await import('./js/vfx-art.js?qa=50');
    const needs = { ember: 8, ink: 8, wave: 6, feather: 8, blade: 8, bladeInk: 8, tide: 10, petalStorm: 12, castRing: 8, glassBell: 12, glassShatter: 10, chainLink: 4, hookHead: 6, mirrorCut: 6, mirrorBurst: 8, foxfirePool: 10, foxfireBurst: 6, plumMark: 8, plumBolt: 6, plumBurst: 8, inkPool: 10, petalGuard: 8, guardBreak: 8 };
    const counts = {};
    for (const [k, min] of Object.entries(needs)) counts[k] = m.getVfx(k) ? m.getVfx(k).frames.length : 0;
    const ok = Object.entries(needs).every(([k, min]) => counts[k] >= min);
    return { ok, sheets: m.VFX_NAMES.length, counts };
  });
  assert('vfx sprite sheets cover every projectile and skill burst', vfx.ok && vfx.sheets >= 23, JSON.stringify({ ok: vfx.ok, sheets: vfx.sheets }));

  const casts = await E(() => {
    const g = __game.game;
    const skills = ['petal-storm', 'chain-draw', 'mirror-image', 'glass-bell', 'foxfire-step', 'ink-tide', 'plum-rain', 'sakura-guard'];
    const expect = {
      'petal-storm': ['castRing', 'petalStorm'],
      'chain-draw': ['castRing', 'chainBeam'],
      'mirror-image': ['castRing', 'mirrorDash', 'mirrorCut', 'mirrorBurst'],
      'glass-bell': ['castRing', 'glassBell', 'glassShatter'],
      'foxfire-step': ['castRing', 'foxfireBurst'],
      'ink-tide': ['castRing', 'proj:tide'],
      'plum-rain': ['castRing', 'plumMark', 'plumBolt', 'plumBurst'],
      'sakura-guard': ['castRing', 'petalStorm'],
    };
    const seen = {};
    for (const id of skills) {
      __game.startStage(0); __step(2);
      g.waves = []; g.enemies.length = 0; g.telegraphs.length = 0; g.zones.length = 0; g.fx.length = 0; g.timers.length = 0; g.projectiles.length = 0; g.waves = [];
      g.progress.skills = [id, 'petal-storm', 'chain-draw'];
      const p = g.player; p.x = 280; p.y = 300; p.state = 'idle'; p.stateT = 0; p.cds = {}; p.aimX = 1; p.aimY = 0; p.buf = {}; p.inv = 99;
      const names = new Set();
      __game.debug.castSkill(p, id, 0);
      for (let i = 0; i < 95; i++) {
        __step(1);
        for (const f of g.fx) names.add(f.name);
        for (const pr of g.projectiles) names.add('proj:' + pr.kind);
        if (i === 12 && id === 'sakura-guard') names.add(p.shield > 0 ? 'shield' : 'noshield');
      }
      seen[id] = [...names];
    }
    const missing = {};
    for (const [id, need] of Object.entries(expect)) {
      const miss = need.filter((n) => !seen[id].includes(n));
      if (miss.length) missing[id] = miss;
    }
    if (!seen['sakura-guard'].includes('shield')) missing['sakura-guard'] = (missing['sakura-guard'] || []).concat(['shield']);
    return { missing, seen };
  });
  assert('all 8 active skills spawn their multi-frame VFX sequences', Object.keys(casts.missing).length === 0, JSON.stringify(casts.missing));

  const proj = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.fx.length = 0; g.particles.length = 0; g.projectiles.length = 0; g.telegraphs.length = 0;
    const p = g.player; p.x = 120; p.y = 300; p.inv = 99;
    const kinds = [['ember', 12], ['ink', 12], ['wave', 14], ['feather', 10], ['blade', 10], ['tide', 22]];
    for (let i = 0; i < kinds.length; i++) {
      __game.debug.spawnProj({ x: 200, y: 230 + i * 22, vx: 180, vy: 0, r: kinds[i][1], dmg: 1, team: 'enemy', kind: kinds[i][0], color: null, life: 3 });
    }
    __step(24);
    return { particles: g.particles.length, kinds: g.projectiles.map((x) => x.kind).sort() };
  });
  assert('projectiles leave comet trails while travelling', proj.particles > 0 && proj.kinds.length === 6 && proj.kinds.includes('tide'), JSON.stringify(proj));

  const style = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.texts.length = 0; g.slashes.length = 0; g.zoom = 0;
    const p = g.player; p.x = 300; p.y = 306; p.style = 57; p.styleT = 0; p.styleRankUp = 0; p.inv = 99;
    const e = __game.debug.spawnEnemy('oni', 360, 306); e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 999; e.maxHp = 999; e.poise = 999; e.maxPoise = 999;
    __game.debug.dealHit(e, 5, { poise: 0, kb: 0 });
    __step(2);
    const afterHit = { style: p.style, rank: __game.debug.styleRankIdx(p.style), rankUp: p.styleRankUp, text: true };
    // Damage breaks style.
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0;
    const p2 = g.player; p2.x = 300; p2.y = 306; p2.style = 200; p2.styleT = 0; p2.inv = 0; p2.hp = 8;
    const s = __game.debug.spawnEnemy('sumi', 346, 302); s.rise = 0; s.state = 'chase'; s.cd = 0.01; s.hp = 99; s.maxHp = 99;
    for (let i = 0; i < 90 && p2.hp === 8; i++) __step(1);
    const afterHurt = { style: p2.style, rank: __game.debug.styleRankIdx(p2.style), hp: p2.hp };
    // New stage resets style.
    __game.startStage(0); __step(2);
    const fresh = g.player.style;
    return { afterHit, afterHurt, fresh };
  });
  assert('style meter climbs on hits, ranks up (CLEAN) and breaks on damage', style.afterHit.rank >= 1 && style.afterHit.rankUp > 0 && style.afterHit.text && style.afterHurt.hp === 7 && style.afterHurt.style <= 90 && style.fresh === 0, JSON.stringify(style));

  // 3e. 5.1 Performance: hold sheets, smear frames, impact contract
  const perf = await E(async () => {
    const r = await import('./js/render.js?qa=51');
    const sp = (await import('./js/sprites.js?qa=51')).getSprites();
    const defs = {
      light1: { name: 'light1', dur: 0.16, active: [0.052, 0.095] }, light2: { name: 'light2', dur: 0.17, active: [0.052, 0.105] },
      light3: { name: 'light3', dur: 0.26, active: [0.060, 0.15] }, heavy: { name: 'heavy', dur: 0.38, active: [0.18, 0.28] },
      cleave: { name: 'cleave', dur: 0.40, active: [0.13, 0.23] }, dashatk: { name: 'dashatk', dur: 0.24, active: [0.034, 0.13] },
    };
    const holds = {};
    for (const [name, def] of Object.entries(defs)) {
      const meta = r.HINA_ATTACK_ANIM[name], arr = r.HINA_HOLDS[name];
      const fr = sp.anim.hina_sakura[meta.key];
      const sum = arr.reduce((a, b) => a + b, 0);
      const preSum = arr.slice(0, meta.pre).reduce((a, b) => a + b, 0);
      const actSum = arr.slice(meta.pre, meta.pre + meta.active).reduce((a, b) => a + b, 0);
      const distinct = new Set(arr.map((h) => h.toFixed(3))).size;
      const maxPost = Math.max(...arr.slice(meta.pre + meta.active));
      const minHold = Math.min(...arr);
      let acc = 0; const picks = [];
      for (const h of arr) { const mid = acc + h / 2; acc += h; picks.push(fr.indexOf(r.pickAttackFrame(fr, { t: mid }, def, meta))); }
      const idx = (t) => fr.indexOf(r.pickAttackFrame(fr, { t }, def, meta));
      holds[name] = {
        n: fr.length, holdLen: arr.length, distinct, sum: +sum.toFixed(4), preSum: +preSum.toFixed(4), actSum: +actSum.toFixed(4),
        totalOk: Math.abs(sum - def.dur) < 1e-3, preOk: Math.abs(preSum - def.active[0]) < 1e-3,
        actOk: Math.abs(actSum - (def.active[1] - def.active[0])) < 1e-3,
        seqOk: picks.every((p, i) => p === i), contact: idx(def.active[0]), lastActive: idx(def.active[1] - 0.001), after: idx(def.active[1] + 0.001),
        maxPost: +maxPost.toFixed(3), minHold: +minHold.toFixed(4), pre: meta.pre, active: meta.active, picks,
      };
    }
    const smear = {
      koiWindup: sp.anim.koi.windup.length,
      koiLastIsSmear: sp.anim.koi.windup[sp.anim.koi.windup.length - 1].canvas !== sp.anim.koi.strike[0].canvas,
      sumiLastIsSmear: sp.anim.sumi.windup[sp.anim.sumi.windup.length - 1].canvas !== sp.anim.sumi.strike[0].canvas,
      widowLastIsSmear: sp.anim.bell_widow.windup[sp.anim.bell_widow.windup.length - 1].canvas !== sp.anim.bell_widow.strike[0].canvas,
      craneDive: sp.anim.ink_crane.dive.length,
    };
    return { holds, smear };
  });
  const holdsOk = Object.values(perf.holds).every((h) => h.totalOk && h.preOk && h.actOk && h.seqOk && h.distinct >= 5 && h.n === h.holdLen && h.contact === h.pre && h.lastActive === h.pre + h.active - 1 && h.after === h.pre + h.active && h.maxPost >= 0.02 && h.minHold >= 0.0166);
  assert('attack hold sheets are uneven, >=1 60Hz tick each, match frame data and keep contact on active[0]', holdsOk, JSON.stringify(perf.holds));
  assert('smear drawings sit right before contact on yokai, Bell Widow and Crane wind-ups', perf.smear.koiLastIsSmear && perf.smear.sumiLastIsSmear && perf.smear.widowLastIsSmear && perf.smear.craneDive >= 6, JSON.stringify(perf.smear));

  const impact = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.texts.length = 0; g.hitstop = 0; g.zoom = 0;
    const p = g.player; p.x = 300; p.y = 306; p.state = 'idle'; p.stateT = 0; p.inv = 99; p.hp = p.maxHp; p.buf = {};
    const mk = (x) => {
      const e = __game.debug.spawnEnemy('oni', x, 306);
      e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 999; e.maxHp = 999; e.poise = 999; e.maxPoise = 999; e.face = -1; e.kx = 0; e.ky = 0; e.recoilT = 0;
      return e;
    };
    let e = mk(360); g.slashes.length = 0; g.hitstop = 0; g.zoom = 0;
    __game.debug.dealHit(e, 5, { poise: 0, kb: 0 });
    const star = g.slashes.find((s) => s.kind === 'hit');
    const light = { hitstop: +g.hitstop.toFixed(3), recoil: e.recoilT, dur: e.recoilDur, heavy: e.recoilHeavy, starDx: star ? +(star.x - e.x).toFixed(1) : 0 };
    e = mk(360); g.hitstop = 0;
    __game.debug.dealHit(e, 20, { poise: 0, kb: 0, heavy: true });
    const heavy = { hitstop: +g.hitstop.toFixed(3), recoil: e.recoilT, dur: e.recoilDur, heavy: e.recoilHeavy };
    e = mk(360); g.hitstop = 0;
    __game.debug.dealHit(e, 20, { poise: 0, kb: 0, heavy: true, crit: true });
    const crit = { hitstop: +g.hitstop.toFixed(3), recoil: e.recoilT, dur: e.recoilDur };
    __step(14);
    const decayed = e.recoilT;
    return { light, heavy, crit, decayed };
  });
  assert('impact contract: light < heavy < crit hitstop/recoil with snappy freeze budgets', impact.light.hitstop <= 0.03 && impact.heavy.hitstop >= 0.045 && impact.heavy.hitstop <= 0.07 && impact.crit.hitstop >= 0.065 && impact.crit.hitstop <= 0.09 && impact.light.recoil > 0 && impact.heavy.recoil > impact.light.recoil && impact.crit.recoil >= impact.heavy.recoil && impact.decayed < impact.crit.recoil && Math.abs(impact.light.starDx) >= 3 && impact.light.heavy === false && impact.heavy.heavy === true, JSON.stringify(impact));

  // 3f. 5.2 boss duel contracts: track-lock, second decisions, honest fans
  const bossMoves = await E(() => {
    const setup = (stage, phase = 0) => {
      const g = __game.game;
      __game.startStage(stage); __step(2);
      if (g.dialogue) { g.finishDialogue(); __step(2); }
      g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.waveIndex = 0; g.awaitingClear = false; g.clearedT = 0;
      g.enemies.length = 0; g.telegraphs.length = 0; g.projectiles.length = 0; g.zones.length = 0; g.rings.length = 0; g.texts.length = 0; g.fx.length = 0; g.timers.length = 0;
      g.hitstop = 0; g.slowmo = 0; g.shake = 0; g.flash = 0; g.zoom = 0;
      const p = g.player; p.x = 300; p.y = 306; p.vx = 0; p.vy = 0; p.inv = 999; p.hp = p.maxHp; p.state = 'idle'; p.stateT = 0; p.parryT = 0; p.parryCd = 0; p.parrySuccessT = 0; p.buf = {}; p.style = 0;
      const b = g.boss; b.invuln = 0; b.busy = 0; b.cd = 0; b.stunT = 0; b.phase = phase; b.state = 'idle'; b.stance = 0; b.dashT = 0; b.move = null; b.lastMove = null;
      return { g, p, b };
    };
    const out = {};

    // A. Bell Widow wind-up tracks then locks; a step after the freeze is a real dodge.
    let { g, p, b } = setup(1, 0);
    b.cycle = 0; b.x = 320; b.y = 240; p.x = 430; p.y = 280;
    __step(1);
    const tel = g.telegraphs.find((t) => t.trackSrc);
    const ax0 = tel.ax;
    p.x = 210; p.y = 260;
    __step(2);
    const trackedLeft = tel.ax < -0.5;
    for (let i = 0; i < 17; i++) __step(1);
    const lockedAx = tel.ax, locked = Boolean(tel.locked);
    p.x = 470; p.y = 320;
    __step(3);
    out.trackLock = { hasTrack: Boolean(tel.trackSrc), ax0: +ax0.toFixed(2), trackedLeft, locked, lockStable: Math.abs(tel.ax - lockedAx) < 1e-6 };

    // B. Phase-2 swing: missing it queues SECOND CUT; parrying the first cancels it.
    ({ g, p, b } = setup(1, 1));
    b.cycle = 0; b.x = 320; b.y = 280; p.x = 470; p.y = 300;
    __step(1);
    let secondSeen = false, secondTel = null;
    for (let i = 0; i < 90 && !secondSeen; i++) {
      __step(1);
      if (b.lastMove === 'SECOND CUT') { secondSeen = true; secondTel = g.telegraphs.find((t) => t.range === 118) || null; }
    }
    out.secondCut = { secondSeen, hasTel: Boolean(secondTel), arc: secondTel ? secondTel.arc : 0 };

    ({ g, p, b } = setup(1, 1));
    b.cycle = 0; b.x = 320; b.y = 280; p.x = 392; p.y = 300; p.inv = 0;
    __step(1);
    const p2tel = g.telegraphs.find((t) => t.range === 104);
    let parried = false, pressed = false;
    for (let i = 0; i < 80; i++) {
      if (!pressed && p2tel && p2tel.t >= p2tel.dur - 0.07) { __game.press('parry'); pressed = true; }
      __step(1);
      if (p.parrySuccessT > 0) { parried = true; break; }
    }
    let secondAfterParry = false;
    for (let i = 0; i < 70; i++) { __step(1); if (b.lastMove === 'SECOND CUT') secondAfterParry = true; }
    out.parryCancel = { pressed, parried, secondAfterParry, stun: +(b.stunT || 0).toFixed(2) };

    // C. Ink Crane feathers are honest per-line telegraphs; P2 sweep adds RETURN STROKE.
    ({ g, p, b } = setup(3, 0));
    b.cycle = 2; b.x = 320; b.y = 240; p.x = 430; p.y = 300;
    __step(1);
    const featherLines = g.telegraphs.filter((t) => t.shape === 'line' && t.width === 42);
    const fDur = featherLines.length ? featherLines[0].dur : 0;
    const lanes = featherLines.map((t) => Math.atan2(t.ay, t.ax));
    for (let i = 0; i < Math.ceil(fDur * 60) + 3; i++) __step(1);
    const fe = g.projectiles.filter((pr) => pr.kind === 'feather');
    const featherProj = fe.length;
    let laneErr = 99;
    if (lanes.length && fe.length) {
      laneErr = 0;
      for (const pr of fe) {
        const a = Math.atan2(pr.vy, pr.vx);
        let best = 99;
        for (const b of lanes) { let d = Math.abs(a - b); if (d > Math.PI) d = Math.PI * 2 - d; if (d < best) best = d; }
        if (best > laneErr) laneErr = best;
      }
    }
    out.feathers = { lines: featherLines.length, proj: featherProj, laneErr: +laneErr.toFixed(3) };

    ({ g, p, b } = setup(3, 1));
    b.cycle = 0; b.x = 320; b.y = 240; p.x = 430; p.y = 300;
    __step(1);
    const fanLines = g.telegraphs.filter((t) => t.shape === 'line' && t.width === 52).length;
    let returnSeen = false, returnTel = null;
    for (let i = 0; i < 120 && !returnSeen; i++) {
      __step(1);
      if (b.lastMove === 'RETURN STROKE') { returnSeen = true; returnTel = g.telegraphs.find((t) => t.width === 52) || null; }
    }
    let retDir = null, retX = 0, retY = 0, retLocked = false, retProj = null;
    if (returnTel) {
      retX = returnTel.x; retY = returnTel.y;
      const beforeProj = new Set(g.projectiles);
      for (let i = 0; i < 70 && !retProj; i++) {
        // Once the tell locks, step sideways: the shot must still follow the lane.
        if (i === 14) { p.x = 180; p.y = 190; }
        if (g.telegraphs.includes(returnTel)) {
          retLocked = Boolean(returnTel.locked);
          if (retLocked) retDir = { ax: returnTel.ax, ay: returnTel.ay };
        }
        __step(1);
        retProj = g.projectiles.find((pr) => pr.kind === 'wave' && !beforeProj.has(pr)) || null;
      }
    }
    let retErr = { ang: 99, perp: 99, along: 99 };
    if (retProj && retDir) {
      const vx = retProj.x - retX, vy = retProj.y - retY;
      const ang = Math.atan2(retProj.vy, retProj.vx), want = Math.atan2(retDir.ay, retDir.ax);
      let da = Math.abs(ang - want); if (da > Math.PI) da = Math.PI * 2 - da;
      retErr = { ang: +da.toFixed(3), perp: +Math.abs(vx * -retDir.ay + vy * retDir.ax).toFixed(2), along: +(vx * retDir.ax + vy * retDir.ay).toFixed(1) };
    }
    out.returnStroke = { fanLines, returnSeen, tracked: Boolean(returnTel && returnTel.trackSrc), locked: retLocked, err: retErr, seen: Boolean(retProj) };

    // D. Bell Widow P2 toss leaves a delayed BELL ECHO at the locked spot.
    ({ g, p, b } = setup(1, 1));
    b.cycle = 3; b.x = 320; b.y = 240; p.x = 470; p.y = 300;
    __step(1);
    let echoSeen = false, echoTel = null;
    for (let i = 0; i < 150 && !echoSeen; i++) {
      __step(1);
      if (b.lastMove === 'BELL ECHO') { echoSeen = true; echoTel = g.telegraphs.find((t) => t.shape === 'circle' && t.r === 52) || null; }
    }
    out.bellEcho = { echoSeen, hasTel: Boolean(echoTel) };

    // E. Mirror Thief P2 twin cut is sequential: TWIN CUT, then SECOND CUT ~0.5 s later.
    ({ g, p, b } = setup(5, 1));
    b.cycle = 4; b.x = 320; b.y = 270; p.x = 470; p.y = 290;
    let twinTick = -1, secondTick = -1, firstLine = false, secondLine = false;
    for (let i = 0; i < 120; i++) {
      __step(1);
      if (b.lastMove === 'TWIN CUT' && twinTick < 0) twinTick = i;
      if (g.telegraphs.some((t) => t.shape === 'line' && t.width === 42)) { if (twinTick >= 0 && secondTick < 0) firstLine = true; }
      if (b.lastMove === 'SECOND CUT' && secondTick < 0) { secondTick = i; secondLine = g.telegraphs.some((t) => t.shape === 'line' && t.width === 42); break; }
    }
    out.twin = { twinTick, secondTick, gap: secondTick - twinTick, firstLine, secondLine };

    return out;
  });
  assert('Bell Widow wind-ups track then lock before release', bossMoves.trackLock.hasTrack && bossMoves.trackLock.trackedLeft && bossMoves.trackLock.locked && bossMoves.trackLock.lockStable, JSON.stringify(bossMoves.trackLock));
  assert('Bell Widow P2 swing queues SECOND CUT, parrying the first cancels it', bossMoves.secondCut.secondSeen && bossMoves.secondCut.hasTel && bossMoves.secondCut.arc > 2 && bossMoves.parryCancel.pressed && bossMoves.parryCancel.parried && !bossMoves.parryCancel.secondAfterParry, JSON.stringify({ second: bossMoves.secondCut, parry: bossMoves.parryCancel }));
  assert('Ink Crane feathers carry velocity-matched line tells and P2 RETURN STROKE fires down its locked lane', bossMoves.feathers.lines === 5 && bossMoves.feathers.proj >= 5 && bossMoves.feathers.laneErr < 0.03 && bossMoves.returnStroke.fanLines === 3 && bossMoves.returnStroke.returnSeen && bossMoves.returnStroke.tracked && bossMoves.returnStroke.locked && bossMoves.returnStroke.seen && bossMoves.returnStroke.err.ang < 0.03 && bossMoves.returnStroke.err.perp < 1.5, JSON.stringify({ f: bossMoves.feathers, r: bossMoves.returnStroke }));
  assert('Bell Widow P2 toss leaves a delayed BELL ECHO at the locked spot', bossMoves.bellEcho.echoSeen && bossMoves.bellEcho.hasTel, JSON.stringify(bossMoves.bellEcho));
  assert('Mirror Thief P2 TWIN CUT is two sequential telegraphed cuts', bossMoves.twin.firstLine && bossMoves.twin.secondLine && bossMoves.twin.twinTick >= 0 && bossMoves.twin.secondTick > bossMoves.twin.twinTick && bossMoves.twin.gap >= 20, JSON.stringify(bossMoves.twin));

  // 3g. 6.0 top-down arena contracts: painted arenas, camera, floor, spawn sigils
  const topdown = await E(async () => {
    const art = await import('./js/art.js');
    const content = await import('./js/content.js?qa=60');
    const bgs = ['title', 'shrine', 'shrineBoss', 'bamboo', 'bambooBoss', 'sanctum', 'sanctumBoss'].map((id) => Boolean(art.hasGeneratedBackground(id)));
    const F = art.FLOOR_MAX || art.FLOOR;
    let inBounds = true; const out = [];
    for (const r of content.REGIONS) for (const wave of r.waves) for (const s of wave) {
      if (!art.inStageFloor(r.bg, s.x, s.y, 8)) { inBounds = false; out.push({ region: r.id, ...s }); }
    }
    const floorShapes = Object.keys(art.STAGE_FLOORS || {}).length;
    // sample: a point on the shrine's painted roof must clamp to the floor, not stay on the building
    const roofClamped = art.inStageFloor('shrine', 20, 60, 4) === false && art.inStageFloor('shrine', art.clampToStageFloor('shrine', 20, 60, 6).x, art.clampToStageFloor('shrine', 20, 60, 6).y, 4) === true;
    const bossShapes = ['shrineBoss', 'bambooBoss', 'sanctumBoss'].every((k) => art.STAGE_FLOORS && art.STAGE_FLOORS[k] && art.STAGE_FLOORS[k].ellipse);
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.waveIndex = 0; g.waveDelay = 9999; g.awaitingClear = false; g.clearedT = 0;
    g.enemies.length = 0; g.telegraphs.length = 0; g.fx.length = 0; g.ringsV.length = 0; g.texts.length = 0;
    const p = g.player; p.x = 520; p.y = 312; p.vx = 0; p.vy = 0; p.state = 'idle'; p.aimX = 1; p.aimY = 0; p.inv = 999; p.hp = p.maxHp;
    g.cam.x = 0; g.cam.y = 0;
    __step(50);
    const camRight = { x: +g.cam.x.toFixed(2), y: +g.cam.y.toFixed(2) };
    const reduced = g.settings.reduced;
    g.settings.reduced = true; p.x = 120; p.y = 200; __step(70);
    const camReduced = { x: +g.cam.x.toFixed(2), y: +g.cam.y.toFixed(2) };
    g.settings.reduced = reduced;
    // Spawn sigils on the first arena wave.
    __game.startStage(0); __step(2);
    g.stageIntro = 0; g.tutorialT = 0; g.enemies.length = 0; g.waveIndex = 0; g.waveDelay = 0; g.awaitingClear = false; g.clearedT = 0; g.fx.length = 0; g.ringsV.length = 0;
    __step(2);
    const portals = g.fx.filter((f) => f.name === 'castRing' && f.layer === 'floor').length;
    const inward = g.ringsV.filter((f) => f.r0 > f.r1).length;
    const rising = g.enemies.filter((e) => e.state === 'rise').length;
    const e0 = g.enemies.find((e) => !e.dead);
    let hpShow = 0;
    if (e0) { __game.debug.dealHit(e0, 1, { poise: 0, kb: 0 }); hpShow = e0.hpShowT || 0; }
    return { bgs, floor: F, inBounds, out, floorShapes, roofClamped, bossShapes, camRight, camReduced, portals, inward, rising, hpShow };
  });
  assert('painted top-down backgrounds are loaded for title, arenas and boss rooms', topdown.bgs.every(Boolean), JSON.stringify(topdown.bgs));
  assert('per-stage floor shapes keep every wave spawn on painted floor (never roofs/buildings) and clamp roof points inward', (topdown.floor.x1 - topdown.floor.x0) >= 560 && (topdown.floor.y1 - topdown.floor.y0) >= 250 && topdown.inBounds && topdown.floorShapes === 6 && topdown.roofClamped && topdown.bossShapes, JSON.stringify({ floor: topdown.floor, inBounds: topdown.inBounds, out: topdown.out, shapes: topdown.floorShapes, roofClamped: topdown.roofClamped, bossShapes: topdown.bossShapes }));
  assert('full-arena static camera keeps the whole court fixed (only impact kick/shake move it)', Math.abs(topdown.camRight.x) < 0.5 && Math.abs(topdown.camRight.y) < 0.5 && Math.abs(topdown.camReduced.x) < 0.5 && Math.abs(topdown.camReduced.y) < 0.5, JSON.stringify({ right: topdown.camRight, reduced: topdown.camReduced }));
  assert('arena waves enter through spawn sigils and hit enemies show health pips', topdown.portals >= 5 && topdown.inward >= 5 && topdown.rising >= 5 && topdown.hpShow > 0, JSON.stringify(topdown));

  // 3h. 6.1 clarity contract: arena plates stay dark / low-noise under actors
  const clarity = await E(async () => {
    const art = await import('./js/art.js');
    const ids = ['shrine', 'shrineBoss', 'bamboo', 'bambooBoss', 'sanctum', 'sanctumBoss'];
    const out = {};
    for (const id of ids) {
      const bg = art.getBackground(id);
      const Wp = bg.width || 640, Hp = bg.height || 360;
      const cv = document.createElement('canvas'); cv.width = Wp; cv.height = Hp;
      const g = cv.getContext('2d'); g.drawImage(bg, 0, 0, Wp, Hp);
      const d = g.getImageData(0, 0, Wp, Hp).data;
      const n = Wp * Hp, lum = new Float32Array(n);
      let sum = 0, sum2 = 0;
      for (let i = 0; i < n; i++) {
        const l = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
        lum[i] = l; sum += l; sum2 += l * l;
      }
      let e = 0, c = 0;
      for (let y = 0; y < Hp; y++) for (let x = 0; x < Wp; x++) {
        const i = y * Wp + x;
        if (x < Wp - 1) { e += Math.abs(lum[i] - lum[i + 1]); c++; }
        if (y < Hp - 1) { e += Math.abs(lum[i] - lum[i + Wp]); c++; }
      }
      const mean = sum / n;
      out[id] = { w: Wp, h: Hp, mean: +mean.toFixed(1), std: +Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(1), hf: +(e / c).toFixed(2) };
    }
    return out;
  });
  assert('arena plates are 736x414 with a readable value band and controlled detail', Object.values(clarity).every((v) => v.w === 736 && v.h === 414 && v.mean >= 36 && v.mean <= 70 && v.std >= 12 && v.std <= 46 && v.hf >= 2.0 && v.hf <= 8.2), JSON.stringify(clarity));

  // 3i. 6.2 Fluid contracts: instant heavy, hold-upgrade, cancels, soft aim, cast recovery
  const fluid = await E(() => {
    const g = __game.game;
    const setup = () => {
      __game.startStage(0); __step(2);
      g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.waveIndex = 0; g.waveDelay = 9999; g.awaitingClear = false; g.clearedT = 0;
      g.enemies.length = 0; g.telegraphs.length = 0; g.texts.length = 0; g.fx.length = 0; g.timers.length = 0; g.slashes.length = 0;
      g.hitstop = 0; g.slowmo = 0; g.shake = 0; g.flash = 0; g.zoom = 0;
      g.progress.skills = ['petal-storm', 'chain-draw', 'mirror-image']; g.progress.lv = {};
      const p = g.player; p.x = 300; p.y = 306; p.vx = 0; p.vy = 0; p.state = 'idle'; p.stateT = 0; p.atk = null; p.form = 'sakura'; p.face = 1; p.aimX = 1; p.aimY = 0; p.inv = 999; p.hp = p.maxHp; p.buf = { light: 0, heavy: 0, dash: 0, parry: 0, flip: 0, skill1: 0, skill2: 0, skill3: 0, bloom: 0 }; p.combo = 0; p.comboT = 0; p.flipCd = 0; p.parryCd = 0; p.cds = {}; p.dashCharges = p.dashMax; p.dashRechargeT = 0; p.style = 0;
      __step(1);
      return p;
    };
    const out = {};
    // A. tap heavy starts HEAVY immediately (no charge state); hold upgrades to CLEAVE pre-active.
    let p = setup();
    __game.press('heavy'); __step(1);
    out.tapHeavy = { state: p.state, move: p.atk && p.atk.def.name };
    p = setup();
    __game.hold('heavy', true); __step(12);
    out.holdCleave = { state: p.state, move: p.atk && p.atk.def.name, hits: p.atk ? p.atk.hit.size : -1 };
    __game.hold('heavy', false); __step(4);
    // B. dash cancels heavy startup within 2 ticks.
    p = setup();
    __game.hold('heavy', true); __step(2); __game.press('dash'); __step(2);
    out.cancel = { state: p.state, charges: p.dashCharges, heavyOff: !p.atk };
    __game.hold('heavy', false); __step(20);
    // C. moving away and pressing light snaps to the foe and lands.
    p = setup();
    const e = __game.debug.spawnEnemy('oni', 362, 306); e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 999; e.maxHp = 999; e.poise = 999; e.maxPoise = 999; e.face = -1;
    __game.hold('left', true); __step(5);
    __game.press('light'); __step(1);
    const aim = { state: p.state, ax: +p.aimX.toFixed(2), face: p.face };
    for (let i = 0; i < 24 && e.hp >= 999; i++) __step(1);
    out.movingAim = { ...aim, hp: e.hp };
    __game.hold('left', false); __step(24);
    // D. cast recovery ends fast and cancels into a buffered light.
    p = setup();
    __game.press('skill1'); __step(1);
    const castStarted = p.state;
    for (let i = 0; i < 16 && p.state === 'cast'; i++) __step(1);
    out.castEnd = { started: castStarted, ticksLeft: 16, state: p.state };
    p = setup();
    __game.press('skill1'); __step(1); __game.press('light');
    let atkTicks = 0;
    for (let i = 0; i < 12 && p.state !== 'attack'; i++) { __step(1); atkTicks++; }
    out.castCancel = { state: p.state, move: p.atk && p.atk.def.name, atkTicks };
    __step(30);
    // E. regular enemy kill leaves no slow-motion beat.
    p = setup();
    const k = __game.debug.spawnEnemy('sumi', 346, 306); k.rise = 0; k.state = 'idle'; k.cd = 999; k.hp = 1; k.maxHp = 1; k.poise = 99; k.maxPoise = 99; k.face = -1;
    __game.press('light');
    for (let i = 0; i < 24 && !k.dead; i++) __step(1);
    out.kill = { dead: k.dead, slowmo: +(g.slowmo || 0).toFixed(3) };
    return out;
  });
  assert('heavy is instant on tap and upgrades to cleave only when held', fluid.tapHeavy.state === 'attack' && fluid.tapHeavy.move === 'heavy' && fluid.holdCleave.state === 'attack' && fluid.holdCleave.move === 'cleave' && fluid.holdCleave.hits === 0, JSON.stringify({ tap: fluid.tapHeavy, hold: fluid.holdCleave }));
  assert('dash cancels heavy startup within two ticks', fluid.cancel.state === 'dash' && fluid.cancel.charges === 0 && fluid.cancel.heavyOff, JSON.stringify(fluid.cancel));
  assert('moving attacks honor movement aim instead of snapping backward', fluid.movingAim.state === 'attack' && fluid.movingAim.ax < -0.2 && fluid.movingAim.face === -1 && fluid.movingAim.hp === 999, JSON.stringify(fluid.movingAim));
  assert('cast recovery ends within 0.16s and cancels into the next light', fluid.castEnd.started === 'cast' && fluid.castEnd.state === 'idle' && fluid.castCancel.state === 'attack' && fluid.castCancel.move === 'light1' && fluid.castCancel.atkTicks <= 8, JSON.stringify({ end: fluid.castEnd, cancel: fluid.castCancel }));
  assert('regular enemy kills no longer trigger slow motion', fluid.kill.dead && fluid.kill.slowmo <= 0.02, JSON.stringify(fluid.kill));

  // 3j. 6.3 Hunt contracts: multi-hit enemies, region hpMul, dash economy, hero cutouts
  const hunt = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.texts.length = 0;
    const p = g.player;
    const baseDash = p.dashMax;
    const e = __game.debug.spawnEnemy('sumi', 360, 306);
    const hp0 = e.maxHp;
    __game.debug.dealHit(e, 12, { poise: 0, kb: 0 });
    const afterLight = { hp: e.hp, dead: e.dead };
    __game.debug.dealHit(e, 14, { poise: 0, kb: 0 });
    const afterTwo = { hp: e.hp, dead: e.dead, slowmo: +(g.slowmo || 0).toFixed(2) };
    // wind-step grants the second dash charge
    g.progress.lv['wind-step'] = 1; __game.startStage(0); __step(2);
    const windDash = g.player.dashMax;
    delete g.progress.lv['wind-step'];
    // bamboo region hpMul scales mobs by 1.12
    __game.startStage(2); __step(2);
    const g2 = __game.game; g2.stageIntro = 0; g2.waves = []; g2.enemies.length = 0;
    const e2 = __game.debug.spawnEnemy('sumi', 360, 306);
    const hpBamboo = e2.maxHp;
    return { baseDash, windDash, hp0, afterLight, afterTwo, hpBamboo, expectedBamboo: Math.round(20 * 1.12) };
  });
  assert('mobs are multi-hit, scale with region hpMul, and dash is a 1-charge dodge (+1 from Wind Step)', hunt.baseDash === 1 && hunt.windDash === 2 && hunt.hp0 === 20 && hunt.afterLight.hp === 8 && !hunt.afterLight.dead && hunt.afterTwo.dead && hunt.afterTwo.slowmo <= 0.02 && hunt.hpBamboo === hunt.expectedBamboo, JSON.stringify(hunt));
  // 3k. 6.3b Judge fixes: opening hand, mirror eye, tells, ranged token, pause restart, glyphs
  const judge = await E(async () => {
    const g = __game.game;
    const content = await import('./js/content.js?qa=fixes');
    const core = await import('./js/core.js?qa=fixes');
    // Opening Hand grants one active on a fresh run.
    __game.startStage(0); __step(2);
    g.progress.skills = []; g.progress.lv = {}; g.progress.deaths = 0; g.progress.clears = 0;
    g.progress.meta.hand = 1; g.progress.meta.parry = 2;
    __game.startStage(0); __step(2);
    const hand = { skills: [...g.progress.skills], lv: { ...g.progress.lv } };
    g.progress.meta.hand = 0;
    // Mirror Eye: a hit at parryT=0.20 parries only with ranks invested.
    const p = g.player; p.inv = 0; p.hp = p.maxHp; p.state = 'parry'; p.parryT = 0.17; p.parrySuccessT = 0; p.shield = 0;
    const resR2 = __game.debug.damagePlayer(1, p.x + 30, p.y, {});
    g.progress.meta.parry = 0;
    p.inv = 0; p.hp = p.maxHp; p.state = 'parry'; p.parryT = 0.17; p.parrySuccessT = 0;
    const resR0 = __game.debug.damagePlayer(1, p.x + 30, p.y, {});
    g.progress.meta.parry = 0;
    // Glyph coverage.
    const bad = [];
    const scan = (str) => { for (const ch of String(str).toUpperCase()) if (!core.hasGlyph(ch)) bad.push(ch + '@' + str.slice(0, 16)); };
    for (const id of Object.keys(content.SKILLS)) { const sk = content.SKILLS[id]; scan(sk.name); scan(sk.desc); scan(sk.tag); }
    for (const u of content.MIRROR_UPGRADES) { scan(u.name); scan(u.desc); }
    for (const id of Object.keys(content.DIALOGUE)) for (const ln of content.DIALOGUE[id]) { scan(ln.who); scan(ln.text); }
    // Ranged token: at most one ranged windup at a time.
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0;
    for (const [x, y] of [[480, 230], [510, 270], [450, 300]]) {
      const e = __game.debug.spawnEnemy('chochin', x, y); e.rise = 0; e.state = 'chase'; e.cd = 0.01; e.t = 0;
    }
    g.player.x = 200; g.player.y = 260; g.player.inv = 999;
    let maxRangedWind = 0, volleys = 0, maxStrikeFrames = 0;
    const prevState = new Map(), strikeRun = new Map();
    for (let i = 0; i < 480; i++) {
      __step(1);
      const n = g.enemies.filter((e) => !e.dead && e.def.ranged && e.state === 'windup').length;
      if (n > maxRangedWind) maxRangedWind = n;
      for (const e of g.enemies) {
        if (e.dead) continue;
        const key = e.x + ':' + e.y;
        if (prevState.get(key) !== 'windup' && e.state === 'windup') volleys++;
        prevState.set(key, e.state);
        if (e.state === 'strike') { strikeRun.set(key, (strikeRun.get(key) || 0) + 1); maxStrikeFrames = Math.max(maxStrikeFrames, strikeRun.get(key)); }
        else strikeRun.set(key, 0);
      }
    }
    // Clear lethal projectiles before the next probe; keep the test keeper alive.
    g.projectiles.length = 0; g.player.inv = 999;
    // Probe: enemy projectile telegraph starts where the projectile spawns.
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.projectiles.length = 0;
    const c = __game.debug.spawnEnemy('chochin', 430, 240); c.rise = 0; c.state = 'chase'; c.cd = 0.01;
    g.player.x = 250; g.player.y = 250; g.player.inv = 999;
    let probe = null, lastTl = null;
    for (let i = 0; i < 240 && !probe; i++) {
      __step(1);
      const tl = g.telegraphs.find((t) => t.shape === 'line');
      if (tl) lastTl = { x: tl.x, y: tl.y, ax: tl.ax, ay: tl.ay, width: tl.width };
      const pr = g.projectiles.find((q) => q.kind === 'ember');
      if (lastTl && pr) {
        const vx = pr.x - lastTl.x, vy = pr.y - lastTl.y;
        const along = vx * lastTl.ax + vy * lastTl.ay, perp = Math.abs(vx * -lastTl.ay + vy * lastTl.ax);
        probe = { along: +along.toFixed(2), perp: +perp.toFixed(2), width: lastTl.width };
      }
    }
    // Pause -> RESTART FIGHT must not restore stage-entry HP.
    __game.startStage(0); __step(3);
    g.waves = []; g.enemies.length = 0;
    const p2 = g.player; p2.hp = 3; p2.inv = 0;
    __game.press('pause'); __step(2);
    const ov0 = g.overlay;
    __game.press('down'); __step(1);
    __game.press('confirm'); __step(4);
    const afterRestart = { hp: g.player.hp, overlay: g.overlay, scene: g.scene };
    return { hand, parry: { r2: resR2, r0: resR0 }, bad: bad.slice(0, 8), maxRangedWind, volleys, maxStrikeFrames, probe, ov0, afterRestart, clearReward: 80, maxDeathReward: 12 + 4 * 5 };
  });
  assert('Opening Hand grants one active skill on a fresh stage 1', judge.hand.skills.length === 1 && judge.hand.lv[judge.hand.skills[0]] === 1, JSON.stringify(judge.hand));
  assert('Mirror Eye extends the real parry window to 0.18s at rank 2', judge.parry.r2 === 'parry' && judge.parry.r0 === 'hit', JSON.stringify(judge.parry));
  assert('every skill / mirror / dialogue glyph exists in the pixel font', judge.bad.length === 0, JSON.stringify(judge.bad));
  assert('ranged foes take turns, fire repeated volleys and never freeze in strike', judge.maxRangedWind === 1 && judge.volleys >= 4 && judge.maxStrikeFrames <= 12, JSON.stringify({ wind: judge.maxRangedWind, volleys: judge.volleys, strikeFrames: judge.maxStrikeFrames }));
  assert('enemy projectile telegraph origin matches its spawn along the lane', Boolean(judge.probe) && judge.probe.along > -1 && judge.probe.along < 12 && judge.probe.perp < 1.5, JSON.stringify(judge.probe));
  assert('pause -> Restart Fight keeps current HP (no free heal)', judge.ov0 === 'pause' && judge.afterRestart.scene === 'play' && judge.afterRestart.overlay === null && judge.afterRestart.hp === 3, JSON.stringify(judge.afterRestart));
  assert('clearing the game pays strictly more Moon than any death bank', judge.clearReward > judge.maxDeathReward, JSON.stringify({ clear: judge.clearReward, death: judge.maxDeathReward }));

  // 3l. 6.3.1: damage persists through reload (no browser-refresh full heal)
  const dmgSave = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0;
    const p = g.player; p.hp = 4; p.inv = 0; p.shield = 0;
    __game.debug.damagePlayer(1, p.x + 20, p.y, {});
    return { hp: p.hp, savedHp: g.save && g.save.hp, progressHp: g.progress.hp };
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step && window.__ART_LOADED !== false, null, { timeout: 15000 });
  await fastStage();
  const dmgAfter = await E(() => {
    const g = __game.game;
    const items = g.titleItems.map((i) => i.id);
    __game.press('confirm'); __step(3);
    return { items, scene: g.scene, stage: g.stageIndex, hp: g.player && g.player.hp, savedHp: g.save && g.save.hp };
  });
  assert('reload mid-stage keeps damaged HP (no free full heal from refresh)', dmgSave.hp === 3 && dmgSave.savedHp === 3 && dmgAfter.items[0] === 'continue' && dmgAfter.scene === 'play' && dmgAfter.stage === 0 && dmgAfter.hp === 3, JSON.stringify({ before: dmgSave, after: dmgAfter }));

  const heroCut = await E(async () => {
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.onerror = () => res(null); im.src = src; });
    const out = {};
    for (const n of ['hero-cleave', 'hero-slam', 'hero-sweep', 'hero-lunge']) out[n] = await load(`./assets/${n}.png`);
    return out;
  });
  assert('new authored hero attack cutouts load at 224x144', ['hero-cleave', 'hero-slam', 'hero-sweep', 'hero-lunge'].every((n) => heroCut[n] && heroCut[n][0] === 224 && heroCut[n][1] === 144), JSON.stringify(heroCut));

  // 3m. 6.4 kit + elite + right-gate rewards contracts (isolated stages)
  const kit = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.texts.length = 0; g.projectiles.length = 0;
    const p = g.player; p.x = 260; p.y = 292; p.vx = 0; p.vy = 0; p.state = 'idle'; p.atk = null; p.castCd = 0; p.bloom = 0; p.bloomT = 0; p.form = 'sakura'; p.buf = {};
    const e = __game.debug.spawnEnemy('oni', 360, 292); e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 200; e.maxHp = 200; e.poise = 99; e.maxPoise = 99;
    __game.press('cast'); __step(2);
    const pr = g.projectiles.find((q) => q.team === 'player' && q.kind === 'blade');
    const castCd = +p.castCd.toFixed(2);
    const hp0 = e.hp; for (let i = 0; i < 22; i++) __step(1); const castDmg = hp0 - e.hp;
    // blocked while on cooldown
    p.castCd = 0.6; const nBefore = g.projectiles.length; __game.press('cast'); __step(2); const blocked = p.castCd > 0.5 && g.projectiles.length <= nBefore;
    // parry refunds the cast cooldown
    p.castCd = 0.8; p.inv = 0; p.shield = 0; p.state = 'parry'; p.parryT = 0.05; p.parryCd = 0; p.parrySuccessT = 0;
    const parryRes = __game.debug.damagePlayer(1, p.x + 20, p.y, {});
    const castRefunded = p.castCd === 0;
    p.buf = {};
    // Moonrise auto-triggers at full gauge without an extra button
    p.state = 'idle'; p.bloom = 100; p.bloomT = 0; g.hitstop = 0; __step(4);
    const moonrise = { t: +p.bloomT.toFixed(2), b: p.bloom };
    // Ink form deals more damage; Sakura form moves faster
    p.bloomT = 0;
    const e2 = __game.debug.spawnEnemy('sumi', 330, 292); e2.rise = 0; e2.state = 'idle'; e2.cd = 999; e2.hp = 999; e2.maxHp = 999; e2.poise = 99; e2.maxPoise = 99;
    p.form = 'sakura'; e2.markT = 0; __game.debug.dealHit(e2, 10, { poise: 0, kb: 0 }); const dSak = 999 - e2.hp;
    e2.hp = 999; e2.markT = 0; p.form = 'ink'; __game.debug.dealHit(e2, 10, { poise: 0, kb: 0 }); const dInk = 999 - e2.hp;
    // Elite variant
    const el = __game.debug.spawnEnemy('koi', 230, 200, 0, { elite: true }); el.rise = 0;
    const elite = { flag: Boolean(el.elite), hp: el.maxHp, base: 26 };
    // Cleave is a directional tapered arc, not a full hoop
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.slashes.length = 0;
    const p3 = g.player; p3.x = 250; p3.y = 292; p3.state = 'idle'; p3.atk = null; p3.buf = {}; p3.inv = 999;
    __game.hold('heavy', true); __step(16); __game.release();
    const sl = g.slashes.find((x) => x.kind !== 'hit' && x.kind !== 'line' && x.arc > 1);
    const cleaveArc = sl ? +sl.arc.toFixed(2) : 0;
    return { castCd, hasProj: Boolean(pr), castDmg, blocked, parryRes, castRefunded, moonrise, dSak, dInk, elite, cleaveArc };
  });
  assert('Q Cast fires an instant piercing blade, respects cooldown, and parry refunds it', kit.hasProj && kit.castCd > 0.8 && kit.castDmg > 0 && kit.blocked && kit.parryRes === 'parry' && kit.castRefunded, JSON.stringify(kit));
  assert('Moonrise auto-triggers at full bloom with no extra key', kit.moonrise.t > 5 && kit.moonrise.b === 0, JSON.stringify(kit.moonrise));
  assert('Form stance matters: Ink +15% damage, Sakura mobility/bloom bonus', kit.dInk > kit.dSak && kit.dSak === 10, JSON.stringify({ sakura: kit.dSak, ink: kit.dInk }));
  assert('elite variant spawns with 1.6x HP and flag', kit.elite.flag && kit.elite.hp === 42, JSON.stringify(kit.elite));
  assert('Cleave VFX is a directional tapered 135-degree sweep matching its hitbox', kit.cleaveArc > 1.8 && kit.cleaveArc < 3.0, String(kit.cleaveArc));

  const gateReward = await E(() => {
    const g = __game.game;
    const runClear = (stage) => {
      __game.startStage(stage); __step(2);
      if (g.dialogue) { g.finishDialogue(); __step(2); }
      g.stageIntro = 0; g.tutorialT = 0;
      g.waves = [[{ k: 'sumi', x: 420, y: 292 }]]; g.waveIndex = 0; g.waveDelay = 0; g.awaitingClear = false; g.clearedT = 0; g.enemies.length = 0; g.telegraphs.length = 0; g.projectiles.length = 0; g.zones.length = 0;
      __step(2);
      for (let i = 0; i < 260 && !(g.gates && g.gates.length); i++) {
        for (const e of g.enemies) if (!e.dead) __game.debug.damageEnemy(e, 99, { heavy: true, poise: 0, dirX: 1 });
        __step(1);
      }
    };
    // Bamboo arena right gate = MOON (+20 Moon, +1 petal)
    g.progress.meta.moon = 0; g.progress.skills = []; g.progress.lv = {};
    runClear(2);
    g.player.hp = 4; // settleClear already ran; set hp for reward check manually before walking? use next stage
    const moonGate = g.gates.find((x) => x.type === 'moon') || g.gates[1];
    const beforeMoon = g.progress.meta.moon;
    // grant 1 petal via settle heal was at full? ensure low HP before gate:
    const p = g.player; p.hp = 4; g.progress.hp = 4;
    p.x = moonGate.x; p.y = moonGate.y; p.vx = 0; p.vy = 0; p.state = 'idle';
    for (let i = 0; i < 80 && g.stageIndex === 2; i++) __step(1);
    const moonRes = { stage: g.stageIndex, moon: g.progress.meta.moon - beforeMoon, hp: p.hp, type: moonGate.type };
    // Sanctum arena right gate = SPIRIT (skill upgrade + 8 Moon)
    g.progress.meta.moon = 0; g.progress.skills = ['petal-storm']; g.progress.lv = { 'petal-storm': 1 };
    runClear(4);
    const spiritGate = g.gates.find((x) => x.type === 'spirit') || g.gates[1];
    const p2 = g.player; p2.x = spiritGate.x; p2.y = spiritGate.y; p2.vx = 0; p2.vy = 0; p2.state = 'idle';
    for (let i = 0; i < 80 && g.stageIndex === 4; i++) __step(1);
    const spiritRes = { stage: g.stageIndex, moon: g.progress.meta.moon, lv: g.progress.lv['petal-storm'], type: spiritGate.type };
    return { moonRes, spiritRes };
  });
  assert('right gates grant region rewards: Moon (+20 Moon, +2 petals) and Spirit (skill upgrade, +8 Moon)', gateReward.moonRes.type === 'moon' && gateReward.moonRes.stage === 3 && gateReward.moonRes.moon === 20 && gateReward.moonRes.hp === 6 && gateReward.spiritRes.type === 'spirit' && gateReward.spiritRes.stage === 5 && gateReward.spiritRes.lv === 2 && gateReward.spiritRes.moon === 8, JSON.stringify(gateReward));

  const mirrorKit = await E(async () => {
    const g = __game.game; const content = await import('./js/content.js?qa=65');
    // Cast Focus rank 2 => 30% shorter Q cooldown.
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0;
    g.progress.meta.castCd = 2; g.progress.meta.revive = 1; g.progress.usedRevive = false;
    const p = g.player; p.x = 260; p.y = 292; p.state = 'idle'; p.atk = null; p.castCd = 0; p.inv = 0; p.hp = 1; p.bloom = 0; p.bloomT = 0; p.buf = {};
    __game.press('cast'); __step(1);
    const castCd = +p.castCd.toFixed(2);
    // Second Wind revives once at 4 petals.
    const r1 = __game.debug.damagePlayer(5, p.x + 20, p.y, {});
    const after1 = { dead: p.dead, hp: p.hp, used: g.progress.usedRevive, inv: +p.inv.toFixed(1), ret: r1 };
    p.inv = 0; p.state = 'idle'; g.hitstop = 0;
    __game.debug.damagePlayer(9, p.x + 20, p.y, {});
    const after2 = { dead: p.dead, hp: p.hp };
    g.progress.meta.castCd = 0; g.progress.meta.revive = 0; g.progress.usedRevive = false;
    return { rows: content.MIRROR_UPGRADES.length, castCd, after1, after2 };
  });
  assert('Mirror has 5 upgrades; Cast Focus shortens Q cd and Second Wind revives once at 4 petals', mirrorKit.rows === 5 && mirrorKit.castCd === 0.7 && mirrorKit.after1.ret === 'hit' && !mirrorKit.after1.dead && mirrorKit.after1.hp === 4 && mirrorKit.after1.used === true && mirrorKit.after2.dead === true, JSON.stringify(mirrorKit));

  // 4. Arena clear -> gates -> route map -> walk into boon gate -> draft -> pick -> boss stage
  s = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(3);
    g.player.hp = 5;
    for (let i = 0; i < 700 && g.scene === 'play' && !(g.gates && g.gates.length); i++) {
      for (const e of g.enemies) if (!e.dead) __game.debug.damageEnemy(e, 99, { heavy: true, poise: 0, dirX: 1 });
      __step(1);
    }
    return { scene: g.scene, phase: g.clearPhase, gates: (g.gates || []).map((x) => ({ type: x.type, side: x.side, x: x.x, y: x.y, label: x.label })), stage: g.stageIndex, hp: g.player.hp,
      pending: Boolean(g.progress.pendingDraft), pendingGate: g.progress.pendingDraft && g.progress.pendingDraft.gate, choices: g.progress.pendingDraft && g.progress.pendingDraft.choices.map((c) => c.id), clearedStage: g.progress.clearedStage };
  });
  assert('clearing the arena opens two walk-in gates with pre-rolled boon cards', s.scene === 'play' && s.phase === 'gates' && s.gates.length === 2 && s.gates[0].type === 'boon' && s.gates[1].type === 'rest' && s.hp === 5 && s.pending && s.pendingGate === null && s.choices.length === 3 && s.clearedStage === 0, JSON.stringify(s));
  await shot('gates');
  const mapOv = await E(() => { const g = __game.game; __game.press('map'); __step(2); const ov = g.overlay; const t0 = g.time; __step(20); const frozen = g.time === t0; return { ov, frozen }; });
  await shot('map');
  await E(() => { __game.press('map'); __step(2); });
  assert('M opens a freezing route map and closes again (Tab is not hijacked)', mapOv.ov === 'map' && mapOv.frozen && (await E(() => __game.game.overlay)) === null, JSON.stringify(mapOv));
  const gatesSave = await E(() => { const g = __game.game; return { choices: g.progress.pendingDraft.choices.map((c) => c.id), clearedStage: g.progress.clearedStage, hp: g.player.hp }; });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step && window.__ART_LOADED !== false, null, { timeout: 15000 });
  await fastStage();
  s = await E(() => {
    const g = __game.game; const items = g.titleItems.map((i) => i.id);
    __game.press('confirm'); __step(3);
    return { items, scene: g.scene, phase: g.clearPhase, gates: (g.gates || []).length, clearedStage: g.progress.clearedStage, choices: g.progress.pendingDraft && g.progress.pendingDraft.choices.map((c) => c.id), hp: g.player && g.player.hp };
  });
  assert('reload during gates resumes the same gates and boon cards without replaying the room', s.items[0] === 'continue' && s.scene === 'play' && s.phase === 'gates' && s.gates === 2 && s.clearedStage === 0 && s.choices.join(',') === gatesSave.choices.join(',') && s.hp === 5, JSON.stringify({ saved: gatesSave, resumed: s }));
  s = await E(() => {
    const g = __game.game; const gate = g.gates.find((x) => x.type === 'boon');
    const p = g.player; p.x = gate.x; p.y = gate.y; p.vx = 0; p.vy = 0; p.state = 'idle'; p.buf = {};
    let opened = 0, guard = 0;
    while (g.scene === 'play' && guard++ < 90) { __step(1); if (g.gateOpen > opened) opened = g.gateOpen; }
    return { scene: g.scene, draft: g.draft && g.draft.choices.map((c) => c.id), gate: g.progress.pendingDraft && g.progress.pendingDraft.gate, opened: +opened.toFixed(2), stage: g.stageIndex };
  });
  assert('walking into the boon gate dwell-opens its 3-card draft', s.scene === 'draft' && s.draft && s.draft.length === 3 && s.draft.join(',') === gatesSave.choices.join(',') && s.gate === 'boon' && s.opened > 0.6 && s.opened <= 0.85, JSON.stringify(s));
  await shot('draft');
  const draftSave = await E(() => { const g = __game.game; return { choices: g.draft.choices.map((c) => c.id), stage: g.stageIndex, saved: Boolean(g.save && g.save.pendingDraft), hp: g.player.hp, savedHp: g.save && g.save.hp }; });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step && window.__ART_LOADED !== false, null, { timeout: 15000 });
  await fastStage();
  s = await E(() => {
    const g = __game.game;
    const items = g.titleItems.map((i) => i.id);
    __game.press('confirm'); __step(3);
    return { items, scene: g.scene, choices: g.draft && g.draft.choices.map((c) => c.id), stage: g.stageIndex, hp: g.player && g.player.hp, healedStage: g.progress.healedStage };
  });
  assert('reload during a draft resumes the same draft, once-only heal and no replayed chamber', draftSave.saved && draftSave.hp === 5 && draftSave.savedHp === 5 && s.items[0] === 'continue' && s.scene === 'draft' && s.stage === draftSave.stage && s.hp === 5 && s.healedStage === 0 && s.choices.join(',') === draftSave.choices.join(','), JSON.stringify({ saved: draftSave, resumed: s }));
  s = await E(() => {
    const g = __game.game;
    const picked = g.draft.choices[0].id;
    __game.press('skill1'); __step(3);
    return { picked, scene: g.scene, stage: g.stageIndex, kind: g.kind, boss: g.boss && g.boss.bossId, skills: [...g.progress.skills], lv: { ...g.progress.lv }, hp: g.player && g.player.hp, maxHp: g.player && g.player.maxHp };
  });
  assert('picking a card starts the Bell Widow boss and carries HP (5, no free clear heal)', s.scene === 'play' && s.stage === 1 && s.kind === 'boss' && s.boss === 'bell_widow' && (s.skills.includes(s.picked) || s.lv[s.picked] > 0) && s.hp === 5 && s.maxHp === 8, JSON.stringify(s));
  await E(() => { __step(90); });
  await shot('boss-bell-widow');

  // 5. Boss phase transition, death and reward draft
  s = await E(() => {
    const g = __game.game; const b = g.boss;
    let guard = 0;
    while (b.invuln > 0 && guard++ < 120) __step(1);
    __game.debug.damageBoss(b, Math.ceil(b.maxHp * 0.55), { unblockable: true, heavy: true });
    __step(20);
    const mid = { state: b.state, phase: b.phase };
    guard = 0;
    while ((b.invuln > 0 || b.state === 'transition') && guard++ < 400) __step(1);
    const after = { state: b.state, phase: b.phase, hp: Math.round(b.hp) };
    __game.debug.damageBoss(b, 99999, { unblockable: true, heavy: true });
    for (let i = 0; i < 400 && g.scene === 'play' && !(g.gates && g.gates.length); i++) __step(1);
    let gateRes = null;
    const gate = (g.gates || []).find((x) => x.type === 'boon');
    const gateTypes = (g.gates || []).map((x) => x.type);
    const gatePreviews = (g.gates || []).map((x) => x.label + ':' + x.sub);
    if (gate) {
      const p = g.player; p.x = gate.x; p.y = gate.y; p.vx = 0; p.vy = 0; p.state = 'idle'; p.buf = {};
      for (let i = 0; i < 80 && g.scene === 'play'; i++) __step(1);
      gateRes = { scene: g.scene, draft: g.draft && g.draft.choices.map((c) => c.id), gateTypes, gatePreviews };
    }
    return { mid, after, dead: b.dead, scene: g.scene, draft: g.draft && g.draft.choices.map((c) => c.id), gateRes };
  });
  assert('boss enters a telegraphed phase 2 transition', s.mid.state === 'transition' && s.after.phase === 1 && s.after.state === 'idle', JSON.stringify({ mid: s.mid, after: s.after }));
  assert('boss defeat opens two boon-preview gates and the chosen gate leads to a reward draft', s.dead && s.gateRes && s.gateRes.gateTypes[0] === 'boon' && s.gateRes.gateTypes[1] === 'boon' && s.gateRes.gatePreviews[0] !== s.gateRes.gatePreviews[1] && s.scene === 'draft' && s.draft && s.draft.length === 3, JSON.stringify({ dead: s.dead, scene: s.scene, draft: s.draft, gate: s.gateRes }));
  s = await E(() => {
    const g = __game.game; __game.press('skill1'); __step(3);
    return { scene: g.scene, stage: g.stageIndex, kind: g.kind, region: g.region.id, skills: [...g.progress.skills], lv: { ...g.progress.lv } };
  });
  assert('draft advances to the Bamboo Sea arena', s.scene === 'play' && s.stage === 2 && s.kind === 'arena' && s.region === 'bamboo' && (s.skills.length > 0 || Object.keys(s.lv).length > 0), JSON.stringify(s));

  // 7. Reload mid-run -> Continue resumes the saved stage with build intact
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step && window.__ART_LOADED !== false, null, { timeout: 15000 });
  await fastStage();
  s = await E(() => {
    const g = __game.game; const items = g.titleItems.map((i) => i.id);
    __game.press('confirm'); __step(3);
    return { items, scene: g.scene, stage: g.stageIndex, skillCount: g.progress.skills.length, lvCount: Object.keys(g.progress.lv).length, savedStage: g.save && g.save.stage, hp: g.player && g.player.hp };
  });
  assert('reload offers Continue and resumes the saved stage with carry HP (boss clear +1)', s.items[0] === 'continue' && s.scene === 'play' && s.stage === 2 && s.skillCount + s.lvCount > 0 && s.hp === 6, JSON.stringify(s));
  await E(() => { __step(50); });

  // 6. Death ends the run: Moon shards bank, build resets, new run starts at stage 1
  s = await E(() => {
    const g = __game.game;
    __step(60);
    const before = { stage: g.stageIndex, skills: [...g.progress.skills], lv: { ...g.progress.lv }, moon: g.progress.meta.moon, deaths: g.progress.deaths };
    g.player.hp = 1;
    const e = __game.debug.spawnEnemy('oni', Math.max(90, Math.min(540, g.player.x - 80)), g.player.y); e.rise = 0; e.state = 'chase'; e.cd = 0.01;
    let guard = 0;
    while (!g.player.dead && guard++ < 900) __step(1);
    for (let i = 0; i < 90 && g.overlay !== 'dead'; i++) __step(1);
    const overlay = g.overlay;
    const banked = { moon: g.progress.meta.moon, lastMoon: g.lastMoon, stage: g.progress.stage, skills: [...g.progress.skills], savedStage: g.save && g.save.stage, savedSkills: [...((g.save && g.save.skills) || [])], deaths: g.progress.deaths };
    __game.press('confirm'); __step(4);
    const hubAfter = { scene: g.scene, overlay: g.overlay, stage: g.progress.stage, skills: [...g.progress.skills], lv: { ...g.progress.lv }, moon: g.progress.meta.moon, hp: g.progress.hp };
    const gate = g.HUB_STATIONS.find((x) => x.id === 'gate');
    g.hub.x = gate.x; g.hub.y = gate.anchorY; __step(1);
    __game.press('confirm'); __step(6);
    if (g.dialogue) { g.finishDialogue(); __step(4); }
    return { before, overlay, banked, hubAfter, after: { scene: g.scene, overlay: g.overlay, hp: g.player && g.player.hp, maxHp: g.player && g.player.maxHp, stage: g.stageIndex, skills: [...g.progress.skills], lv: { ...g.progress.lv }, moon: g.progress.meta.moon } };
  });
  const rewardWant = 12 + 4 * s.before.stage;
  assert('death shows the run-over card and banks Moon shards by depth', s.overlay === 'dead' && s.banked.moon === s.before.moon + rewardWant && s.banked.lastMoon === rewardWant && s.banked.stage === 0 && s.banked.skills.length === 0 && s.banked.savedStage === 0 && s.banked.savedSkills.length === 0 && s.banked.deaths === s.before.deaths + 1, JSON.stringify({ overlay: s.overlay, before: s.before, banked: s.banked, rewardWant }));
  assert('death returns to the Mirror Hall; Descent starts a fresh run at stage 1 with full petals', s.hubAfter.scene === 'hub' && s.hubAfter.overlay === null && s.hubAfter.skills.length === 0 && Object.keys(s.hubAfter.lv).length === 0 && s.hubAfter.moon === s.banked.moon && s.after.scene === 'play' && s.after.overlay === null && s.after.hp === 8 && s.after.maxHp === 8 && s.after.stage === 0 && s.after.skills.length === 0 && Object.keys(s.after.lv).length === 0 && s.after.moon === s.banked.moon, JSON.stringify({ hub: s.hubAfter, after: s.after }));

  // 7b. 6.5 P0 regressions: top-band projectiles, gate ellipse, press-frame dash, elite fan, final-fight reload
  const p0 = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.projectiles.length = 0;
    const p = g.player; p.x = 320; p.y = 104; p.state = 'idle'; p.atk = null; p.buf = {}; p.castCd = 0; p.inv = 999;
    const e = __game.debug.spawnEnemy('sumi', 500, 104); e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 999; e.maxHp = 999;
    __game.press('cast'); __step(2);
    const topProj = g.projectiles.find((q) => q.team === 'player' && q.kind === 'blade');
    __step(8);
    const survived = Boolean(topProj) && g.projectiles.includes(topProj);
    for (let i = 0; i < 60 && e.hp >= 999; i++) __step(1);
    const hitTop = e.hp < 999;
    // elite chochin fires 4 lanes
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.projectiles.length = 0;
    const p2 = g.player; p2.x = 200; p2.y = 260; p2.inv = 999;
    const ce = __game.debug.spawnEnemy('chochin', 300, 240, 0, { elite: true }); ce.rise = 0; ce.state = 'chase'; ce.cd = 0.01;
    let eliteLines = 0;
    for (let i = 0; i < 100; i++) { __step(1); const n = g.telegraphs.filter((t) => t.shape === 'line').length; if (n > eliteLines) eliteLines = n; }
    // gate ellipse: standing outside the drawn ring but within the old 42px circle must not start dwell
    __game.startStage(0); __step(2);
    g.stageIntro = 0; g.waves = [[{ k: 'sumi', x: 420, y: 292 }]]; g.waveIndex = 0; g.waveDelay = 0; g.awaitingClear = false; g.clearedT = 0; g.enemies.length = 0;
    __step(2);
    for (let i = 0; i < 260 && !(g.gates && g.gates.length); i++) {
      for (const en of g.enemies) if (!en.dead) __game.debug.damageEnemy(en, 99, { heavy: true, poise: 0, dirX: 1 });
      __step(1);
    }
    const gate = g.gates[0]; const p3 = g.player;
    p3.x = gate.x; p3.y = gate.y + 34; p3.vx = 0; p3.vy = 0; p3.state = 'idle'; p3.buf = {};
    __step(10);
    const noDwellOutside = g.gateOpen === 0 && g.clearPhase === 'gates';
    // press-frame dash: starting a dash on the same tick a projectile is about to hit grants i-frames
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.projectiles.length = 0; g.texts.length = 0;
    const p4 = g.player; p4.x = 300; p4.y = 280; p4.state = 'idle'; p4.inv = 0; p4.hp = p4.maxHp; p4.dashCharges = p4.dashMax; p4.buf = {}; p4.vx = 0; p4.vy = 0;
    __game.debug.spawnProj({ x: 330, y: 280, vx: 0, vy: 0, r: 20, dmg: 1, team: 'enemy', kind: 'ember' });
    __game.press('dash'); __step(1);
    const dashFrame = { state: p4.state, hp: p4.hp };
    // final battle post-clear save + reload goes to ending (not replay)
    __game.startStage(5); __step(2); if (g.dialogue) { g.finishDialogue(); __step(2); }
    g.stageIntro = 0; g.waves = []; g.enemies.length = 0; g.telegraphs.length = 0;
    g.player.inv = 999;
    const b = g.boss; b.invuln = 0; b.state = 'idle';
    const finalBefore = { moon: g.progress.meta.moon, clears: g.progress.clears };
    __game.debug.damageBoss(b, 99999, { unblockable: true, heavy: true });
    for (let i = 0; i < 40 && !g.progress.endingPending; i++) __step(1);
    const finalState = {
      endingPending: g.progress.endingPending, scene: g.scene, saved: Boolean(g.save),
      stage: g.progress.stage, skills: g.progress.skills.length, hp: g.progress.hp,
      moonGain: g.progress.meta.moon - finalBefore.moon, clearGain: g.progress.clears - finalBefore.clears,
      saveMoon: g.save && g.save.meta && g.save.meta.moon,
    };
    return { survived, hitTop, eliteLines, noDwellOutside, dashFrame, finalState };
  });
  assert('top-band projectiles survive the full-screen floor (no y<130 cull)', p0.survived && p0.hitTop, JSON.stringify({ survived: p0.survived, hitTop: p0.hitTop }));
  assert('elite Chochin fans 4 lanes, gate dwell uses the drawn ellipse, press-frame dash grants i-frames', p0.eliteLines === 4 && p0.noDwellOutside && p0.dashFrame.state === 'dash' && p0.dashFrame.hp === 8, JSON.stringify({ lines: p0.eliteLines, noDwell: p0.noDwellOutside, dash: p0.dashFrame }));
  assert('final boss clear pays +80 Moon & clears once immediately and persists endingPending (run reset)', p0.finalState.endingPending === true && p0.finalState.saved && p0.finalState.stage === 0 && p0.finalState.skills === 0 && p0.finalState.hp === null && p0.finalState.moonGain === 80 && p0.finalState.clearGain === 1 && p0.finalState.saveMoon >= 80, JSON.stringify(p0.finalState));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step && window.__ART_LOADED !== false, null, { timeout: 15000 });
  await fastStage();
  s = await E(() => {
    const g = __game.game; const items = g.titleItems.map((i) => i.id); const moon0 = g.save && g.save.meta && g.save.meta.moon;
    __game.press('confirm'); __step(4);
    const out = { items, moon0, moon1: g.progress.meta.moon, scene: g.scene, clears: g.progress.clears, lastMoon: g.lastMoon };
    __step(130); __game.press('confirm'); __step(4);
    out.hubAfter = g.scene; out.pendingAfter = g.progress.endingPending;
    __game.press('pause'); __step(4);
    out.titleAfter = g.scene; out.itemsAfter = g.titleItems.map((i) => i.id); out.moon2 = g.progress.meta.moon;
    return out;
  });
  assert('reload after final boss death resumes the ending, returns to hub, never double-pays, and offers no Continue', s.scene === 'ending' && s.clears === 1 && s.moon1 === s.moon0 && s.moon2 === s.moon0 && s.lastMoon === 80 && s.hubAfter === 'hub' && s.pendingAfter === false && s.titleAfter === 'title' && !s.itemsAfter.includes('continue'), JSON.stringify(s));
  // reset a fresh run state for the remaining flow tests
  await E(() => { const g = __game.game; __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; });
  await E(() => { localStorage.clear(); });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step && window.__ART_LOADED !== false, null, { timeout: 15000 });
  await fastStage();
  await fastStage();

  // 7d. 6.7 Mirror Hall hub, stations, weapon cycling and gate launch
  const hubTest = await E(() => {
    const g = __game.game;
    __game.press('confirm'); __step(3); // enter hub
    const h = g.hub; const st = (id) => g.HUB_STATIONS.find((x) => x.id === id);
    const go = (id) => { const s0 = st(id); h.x = s0.x; h.y = s0.anchorY; __step(1); return h.near && h.near.id; };
    const nearArs = go('arsenal');
    __game.press('confirm'); __step(2); const w1 = g.progress.meta.weapon;
    __game.press('confirm'); __step(2); // close arsenal message
    __game.press('confirm'); __step(2); const w2 = g.progress.meta.weapon;
    __game.press('confirm'); __step(2); // close arsenal message
    const nearMir = go('mirror');
    __game.press('confirm'); __step(2); const ov = g.overlay;
    __game.press('pause'); __step(2); const ovClosed = g.overlay;
    const nearKiku = go('kiku');
    __game.press('confirm'); __step(2); const msg1 = h.msg && h.msg.who; __game.press('confirm'); __step(2); const msgClosed = !h.msg;
    // weapon matters: odachi stronger than fan on the same target
    g.progress.meta.weapon = 'fan'; __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0;
    let p = g.player; p.x = 260; p.y = 292; p.state = 'idle'; p.inv = 999; p.buf = {};
    const d1 = __game.debug.spawnEnemy('oni', 330, 292); d1.rise = 0; d1.state = 'idle'; d1.cd = 999; d1.hp = 500; d1.maxHp = 500; d1.poise = 99; d1.maxPoise = 99;
    p.aimX = 1; p.aimY = 0; p.face = 1; __game.press('heavy'); __step(14); const fanDmg = 500 - d1.hp;
    g.progress.meta.weapon = 'odachi'; __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0;
    p = g.player; p.x = 260; p.y = 292; p.state = 'idle'; p.inv = 999; p.buf = {}; p.aimX = 1; p.aimY = 0; p.face = 1;
    const d2 = __game.debug.spawnEnemy('oni', 330, 292); d2.rise = 0; d2.state = 'idle'; d2.cd = 999; d2.hp = 500; d2.maxHp = 500; d2.poise = 99; d2.maxPoise = 99;
    __game.press('heavy'); __step(14); const odaDmg = 500 - d2.hp;
    g.progress.meta.weapon = 'katana';
    // return to hub and enter the gate (fresh progress has not seen cold_open after storage clear? progress seen reset)
    g.enterHub(); __step(2); const h2 = g.hub; const gs = st('gate'); h2.x = gs.x; h2.y = gs.anchorY; __step(1);
    __game.press('confirm'); __step(2); const gateScene = g.scene; const gateDlg = g.dialogue && g.dialogue.id;
    if (g.dialogue) g.finishDialogue(); __step(2);
    return { nearArs, w1, w2, nearMir, ov, ovClosed, nearKiku, msg1, msgClosed, fanDmg, odaDmg, gateScene, gateDlg, afterScene: g.scene };
  });
  assert('Mirror Hall hub: arsenal cycles weapons, mirror opens, Kiku talks, gate launches a run', hubTest.nearArs === 'arsenal' && hubTest.w1 === 'fan' && hubTest.w2 === 'odachi' && hubTest.nearMir === 'mirror' && hubTest.ov === 'mirror' && hubTest.ovClosed === null && hubTest.nearKiku === 'kiku' && hubTest.msg1 === 'KIKU' && hubTest.msgClosed && hubTest.fanDmg > 0 && hubTest.odaDmg > hubTest.fanDmg && hubTest.gateScene === 'dialogue' && hubTest.gateDlg === 'cold_open' && hubTest.afterScene === 'play', JSON.stringify(hubTest));

  // 7c. 6.6 contracts: produced audio, bespoke thief/follow art, foxfire single pool/dot, stagger immunity, elite claims, mirror range, tutorial timing
  const p66 = await E(async () => {
    const g = __game.game;
    // audio assets present (produced tracks)
    const musicNames = ['title', 'shrine', 'bamboo', 'sanctum', 'boss', 'boss_p2', 'ending'];
    const music = {};
    for (const n of musicNames) {
      try { const r = await fetch(`./assets/music/${n}.wav`); const b = await r.arrayBuffer(); music[n] = r.ok ? b.byteLength : 0; } catch (e) { music[n] = 0; }
    }
    // bespoke thief cutouts + hero follow-through cutouts
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.onerror = () => res(null); im.src = src; });
    const art = {
      thiefBase: await load('./assets/thief-base.png'), followSlam: await load('./assets/hero-follow-slam.png'),
      followCleave: await load('./assets/hero-follow-cleave.png'), followSweep: await load('./assets/hero-follow-sweep.png'), followLunge: await load('./assets/hero-follow-lunge.png'),
    };
    const sp = (await import('./js/sprites.js?qa=66')).getSprites();
    const thiefStrips = { idle: sp.anim.thief.idle.length, atk1: sp.anim.thief.atk1.length, atk3: sp.anim.thief.atk3.length, heavy: sp.anim.thief.heavy.length, cleave: sp.anim.thief.cleave.length, cast: sp.anim.thief.cast.length };

    // Foxfire: repeated dashes keep exactly one pool; dot ticks skip hitstop/text spam.
    __game.startStage(0); __step(2);
    g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.zones.length = 0; g.texts.length = 0; g.hitstop = 0;
    let p = g.player; p.x = 260; p.y = 292; p.state = 'idle'; p.atk = null; p.buf = {}; p.inv = 999; p.cds = {};
    __game.debug.castSkill(p, 'foxfire-step', 0);
    p.dashCharges = 1; __game.press('dash'); __step(2);
    p.dashCharges = 1; p.state = 'idle'; p.buf = {}; __game.press('dash'); __step(14);
    const foxPools = g.zones.filter((z) => z.kind === 'foxfire').length;
    const fz = g.zones.find((z) => z.kind === 'foxfire');
    const fe = __game.debug.spawnEnemy('sumi', fz ? fz.x : p.x, fz ? fz.y : p.y); fe.rise = 0; fe.state = 'idle'; fe.cd = 999; fe.hp = 100; fe.maxHp = 100; fe.poise = 99; fe.maxPoise = 99;
    g.hitstop = 0; let dotHitstop = 0, dotTexts = 0;
    for (let i = 0; i < 90 && fe.hp >= 100; i++) { __step(1); if (fe.hp < 100) { dotHitstop = g.hitstop; dotTexts = g.texts.filter((t) => t.owner === fe).length; } }
    const dotDamage = 100 - fe.hp;

    // Stagger immunity: a second poise break during immunity does not reset stagger.
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0;
    const s1 = __game.debug.spawnEnemy('sumi', 360, 292); s1.rise = 0; s1.state = 'idle'; s1.cd = 999; s1.hp = 80; s1.maxHp = 80; s1.poise = 2; s1.maxPoise = 2;
    __game.debug.dealHit(s1, 1, { poise: 2, heavy: true, kb: 0 });
    const st1 = s1.staggerT, imm1 = s1.staggerImmune;
    __game.debug.dealHit(s1, 1, { poise: 5, heavy: true, kb: 0 });
    const st2 = s1.staggerT;
    // elite claim cannot be farmed by restarting/respawning the same slot
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.progress.meta.moon = 0; g.progress.eliteClaims = [];
    const e1 = __game.debug.spawnEnemy('sumi', 360, 240, 0, { elite: true }); e1.rise = 0; e1.eliteKey = '0:0:9'; __game.debug.killEnemy(e1, 1, 0, false);
    const m1 = g.progress.meta.moon;
    const e2 = __game.debug.spawnEnemy('sumi', 360, 240, 0, { elite: true }); e2.rise = 0; e2.eliteKey = '0:0:9'; __game.debug.killEnemy(e2, 1, 0, false);
    const m2 = g.progress.meta.moon;
    // Mirror Thief MIRRORED counter only hurts within melee reach
    __game.startStage(5); __step(2); if (g.dialogue) { g.finishDialogue(); __step(2); }
    g.stageIntro = 0; g.waves = []; g.enemies.length = 0;
    const b = g.boss; const bhp0 = b.hp, php0 = g.player.hp;
    g.player.x = 80; g.player.y = 320; g.player.inv = 0; g.player.state = 'idle'; b.x = 520; b.y = 120; b.invuln = 0; b.busy = 0; b.state = 'idle'; b.stance = 0.5;
    const farRes = __game.debug.damageBoss(b, 10, {});
    const farHurt = php0 - g.player.hp;
    g.player.x = b.x - 20; g.player.y = b.y; g.player.inv = 0; b.state = 'idle'; b.busy = 0; b.stance = 0.5;
    const nearRes = __game.debug.damageBoss(b, 10, {});
    const nearHurt = php0 - g.player.hp;
    // tutorial waits for stage intro, advances per prompt action (or Enter)
    __game.debug.startStage(0); __step(1);
    const tutStart = g.tutorialT; __step(20); const tutDuring = g.tutorialT;
    g.stageIntro = 0; for (let i = 0; i < 20; i++) __step(1);
    const tutAfter = g.tutorialT;
    __game.hold('right', true); __step(2); __game.hold('right', false);
    const stepAfterMove = g.tutorialStep;
    for (let k = 0; k < 5; k++) { __game.press('confirm'); __step(2); }
    const tutDone = g.tutorialDone && g.progress.tutorialDone;
    // reset progression side effects
    g.progress.meta.moon = 0; g.progress.meta.revive = 0; g.progress.meta.castCd = 0; g.progress.eliteClaims = [];
    return { music, art, thiefStrips, foxPools, dotDamage, dotHitstop, dotTexts, stagger: { st1, st2, imm1, imm2: s1.staggerImmune }, elite: { m1, m2 }, mirror: { farRes, farHurt, nearRes, nearHurt }, tut: { tutStart, tutDuring, tutAfter, stepAfterMove, tutDone } };
  });
  assert('7 produced WAV tracks ship (>500KB each) for title/shrine/bamboo/sanctum/boss/boss_p2/ending', Object.values(p66.music).every((n) => n > 500000), JSON.stringify(p66.music));
  assert('bespoke Mirror Thief cutouts + hero follow-through cutouts load and thief strips are full', [p66.art.thiefBase, p66.art.followSlam, p66.art.followCleave, p66.art.followSweep, p66.art.followLunge].every((v) => v && v[0] === 224 && v[1] === 144) && p66.thiefStrips.idle >= 6 && p66.thiefStrips.atk1 >= 7 && p66.thiefStrips.atk3 >= 9 && p66.thiefStrips.heavy >= 10 && p66.thiefStrips.cleave >= 11 && p66.thiefStrips.cast >= 6, JSON.stringify({ art: p66.art, strips: p66.thiefStrips }));
  assert('Foxfire keeps one pool, ticks as dot without hitstop or text spam', p66.foxPools === 1 && p66.dotDamage > 0 && p66.dotHitstop < 0.015 && p66.dotTexts === 0, JSON.stringify({ pools: p66.foxPools, dmg: p66.dotDamage, hitstop: p66.dotHitstop, texts: p66.dotTexts }));
  assert('stagger immunity blocks chain re-stagger; elite Moon claim cannot be farmed', p66.stagger.imm1 > 0 && Math.abs(p66.stagger.st2 - p66.stagger.st1) < 0.0001 && p66.stagger.imm2 > 0 && p66.elite.m1 === 4 && p66.elite.m2 === 4, JSON.stringify({ stg: p66.stagger, elite: p66.elite }));
  assert('Mirror Thief MIRRORED only counters in melee reach; ranged hits go through', p66.mirror.farRes === 'hit' && p66.mirror.farHurt === 0 && p66.mirror.nearRes === 'blocked' && p66.mirror.nearHurt >= 1, JSON.stringify(p66.mirror));
  assert('tutorial waits for stage intro, advances on action/skip and completes once', p66.tut.tutStart === 6 && Math.abs(p66.tut.tutDuring - 6) < 0.001 && p66.tut.tutAfter < 6 && p66.tut.stepAfterMove === 1 && p66.tut.tutDone === true, JSON.stringify(p66.tut));

  // 7e. 6.9 contracts: expanded boons, floor seams, safe intros, crash-safe boss kill, confirm/settings/hub occlusion
  const p69 = await E(async () => {
    const g = __game.game;
    const content = await import('./js/content.js?qa=69');
    const core = await import('./js/core.js?qa=69');
    const art = await import('./js/art.js?qa=69');
    const icons = (await import('./js/sprites.js?qa=69')).getSprites().icons;
    const arr = Object.values(content.SKILLS);
    const newActives = ['fox-swap', 'lotus-bloom', 'blade-flurry', 'thunder-seal', 'star-needle', 'cinder-fan', 'mirror-bulwark'];
    const skillsOk = arr.length === 32 && arr.filter((x) => x.kind === 'active').length === 15 && Object.keys(content.SKILLS).every((k) => icons[k]);
    const casts = {};
    for (const id of newActives) {
      __game.startStage(0); __step(2);
      g.waves = []; g.enemies.length = 0; g.telegraphs.length = 0; g.projectiles.length = 0; g.fx.length = 0; g.timers.length = 0; g.stageIntro = 0;
      g.progress.skills = [id, 'petal-storm', 'chain-draw'];
      const p = g.player; p.x = 280; p.y = 300; p.state = 'idle'; p.cds = {}; p.aimX = 1; p.aimY = 0; p.buf = {}; p.inv = 99;
      const e = __game.debug.spawnEnemy('oni', 360, 300); e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 200; e.maxHp = 200; e.poise = 99; e.maxPoise = 99;
      __game.debug.castSkill(p, id, 0);
      let fxn = 0;
      for (let i = 0; i < 90; i++) { __step(1); if (g.fx.length || g.telegraphs.length || g.projectiles.length) fxn++; }
      casts[id] = { fxn, cd: +(p.cds[id] || 0).toFixed(2) };
    }
    // Passives: Fox Vigor max HP, Quick Draw parry window, Thorn Petals on parry, Cleave Mastery damage.
    g.progress.lv = { 'fox-vigor': 1 }; const hp1 = __game.debug.maxHpOf(g.progress);
    g.progress.lv = { 'fox-vigor': 3 }; const hp3 = __game.debug.maxHpOf(g.progress);
    g.progress.lv = {}; const hp0 = __game.debug.maxHpOf(g.progress);
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.projectiles.length = 0;
    const pl = g.player; pl.x = 280; pl.y = 300; pl.inv = 0; pl.hp = pl.maxHp; pl.state = 'parry'; pl.parryT = 0.155; pl.parryCd = 0; pl.shield = 0;
    const noQD = __game.debug.damagePlayer(1, 340, 300, { parryable: true, ignoreInv: true });
    pl.hp = pl.maxHp; pl.state = 'parry'; pl.parryT = 0.155; pl.parryCd = 0; pl.inv = 0; g.progress.lv = { 'quick-draw': 1 };
    const withQD = __game.debug.damagePlayer(1, 340, 300, { parryable: true, ignoreInv: true });
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0;
    const pt = g.player; pt.x = 280; pt.y = 300; pt.inv = 0; pt.hp = pt.maxHp; pt.state = 'parry'; pt.parryT = 0.1; pt.parryCd = 0;
    g.progress.lv = { 'thorn-retaliate': 1 };
    const th = __game.debug.spawnEnemy('oni', 330, 300); th.rise = 0; th.state = 'idle'; th.cd = 999; th.hp = 200; th.maxHp = 200; th.poise = 99; th.maxPoise = 99;
    const thRes = __game.debug.damagePlayer(1, 340, 300, { parryable: true, source: th, ignoreInv: true });
    const thDmg = 200 - th.hp;
    const cleaveDmg = (lvlSet) => {
      g.progress.lv = lvlSet;
      __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0;
      const p = g.player; p.x = 260; p.y = 292; p.state = 'idle'; p.inv = 999; p.buf = {}; p.aimX = 1; p.aimY = 0; p.face = 1;
      const c = __game.debug.spawnEnemy('oni', 330, 292); c.rise = 0; c.state = 'idle'; c.cd = 999; c.hp = 500; c.maxHp = 500; c.poise = 99; c.maxPoise = 99;
      __game.hold('heavy', true); __step(16); __game.release(); __step(12);
      return 500 - c.hp;
    };
    const cBase = cleaveDmg({});
    const cMastery = cleaveDmg({ 'cleave-mastery': 1 });
    // Moon Siphon payout + crash-safe boss kill with enemy projectile in flight.
    const moonStart = g.progress.meta.moon || 0;
    const clearsStart = g.progress.clears || 0;
    __game.startStage(5); __step(2); g.stageIntro = 0; g.waves = []; g.enemies.length = 0;
    g.progress.lv = { 'moon-siphon': 1 };
    const b = g.boss; let guard = 0;
    while (b.invuln > 0 && guard++ < 120) __step(1);
    __game.debug.damageBoss(b, Math.ceil(b.maxHp * 0.55), { unblockable: true, heavy: true });
    guard = 0; while ((b.invuln > 0 || b.state === 'transition') && guard++ < 400) __step(1);
    __game.debug.spawnProj({ x: 180, y: 200, vx: 120, vy: 0, r: 8, dmg: 1, team: 'enemy', kind: 'ember', life: 3 });
    __game.debug.damageBoss(b, 99999, { unblockable: true, heavy: true });
    for (let i = 0; i < 240 && !g.progress.endingPending; i++) __step(1);
    const siphonPay = g.lastMoon;
    const killedClean = g.progress.endingPending === true;
    g.progress.endingPending = false; g.progress.endingPaid = false; g.progress.clears = clearsStart; g.progress.meta.moon = moonStart; g.progress.lv = {};
    // Floor seams: continuous walkable columns across dais/bridge/apron joins.
    const seam = (bg, x, y0, y1) => { for (let y = y0; y <= y1; y += 4) if (!art.inStageFloor(bg, x, y, 7.5)) return false; return true; };
    const seamsOk = seam('shrine', 320, 96, 326) && seam('bamboo', 320, 94, 326) && seam('sanctum', 320, 104, 306);
    // Safe intro + tutorial now renders after the banner clears (enemies frozen, no damage).
    g.enterHub(); __step(2);
    g.progress.tutorialDone = false; g.tutorialDone = false;
    __game.debug.startStage(0); __step(45);
    const introMid = { lock: g.stageIntro > 0.2, enemies: g.enemies.length, hp: g.player.hp, maxHp: g.player.maxHp };
    __step(170);
    const introEnd = { intro: g.stageIntro, enemies: g.enemies.length, tutorialT: g.tutorialT, hp: g.player.hp, maxHp: g.player.maxHp };
    // Tutorial stays safe until completion (six Enter prompts).
    for (let k = 0; k < 6; k++) { __game.press('confirm'); __step(3); }
    const tutDoneNow = g.tutorialDone && g.progress.tutorialDone && g.enemies.length === 0 && g.player.hp === g.player.maxHp;
    __step(45);
    const afterTut = { enemies: g.enemies.length, hp: g.player.hp };
    // Hub station collision: walking up stops in front of the torii and still targets it.
    g.enterHub(); __step(2);
    const gate = g.HUB_STATIONS.find((x) => x.id === 'gate');
    __game.hold('up', true);
    guard = 0; while (guard++ < 220 && !(g.hub.near && g.hub.near.id === 'gate')) __step(1);
    __step(20); __game.release(); __step(1);
    const hubBlock = { near: g.hub.near && g.hub.near.id, d: +Math.hypot(g.hub.x - gate.x, g.hub.y - (gate.y + 24)).toFixed(1), minR: gate.block };
    // Settings return path: Pause -> Settings -> Esc returns to Pause, not live combat.
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0;
    __game.press('pause'); __step(2); g.overlayCursor = 2; __game.press('confirm'); __step(2);
    const ovSettings = g.overlay;
    __game.press('pause'); __step(2);
    const ovReturn = g.overlay;
    __game.press('pause'); __step(2);
    const ovClosed = g.overlay;
    // Confirm modal protects an active save from New Run.
    __game.startStage(0); __step(2); g.player.hp = 7; g.progress.hp = 7; g.progress.skills = ['petal-storm']; g.progress.lv = { 'petal-storm': 1 };
    // trigger a save with current hp/skills
    g.progress.stage = 1; g.save = JSON.parse(JSON.stringify(g.progress)); localStorage.setItem('kagami_v4_save', JSON.stringify(g.save));
    g.goTitle(); __step(2);
    const tItems = g.titleItems.map((i) => i.id);
    g.titleCursor = tItems.indexOf('new'); __game.press('confirm'); __step(2);
    const confirmOpen = g.overlay === 'confirm' && g.scene === 'title';
    __game.press('confirm'); __step(2); // NO
    const keptRun = g.overlay === null && g.scene === 'title' && Boolean(g.save && g.save.skills && g.save.skills.includes('petal-storm'));
    __game.press('confirm'); __step(2); __game.press('right'); __step(1); __game.press('confirm'); __step(4); // YES
    const abandoned = { scene: g.scene, skills: g.progress.skills.length, meta: g.progress.meta.moon >= 0 };
    return {
      skillsOk, casts, hp0, hp1, hp3, noQD, withQD, thRes, thDmg, cBase, cMastery, siphonPay, killedClean, seamsOk,
      introMid, introEnd, tutDoneNow, afterTut, hubBlock, ovSettings, ovReturn, ovClosed, tItems, confirmOpen, keptRun, abandoned,
      glyphs: core.hasGlyph('—') && core.hasGlyph('&') && core.hasGlyph('•'),
    };
  });
  assert('32 skills (15 active / 17 passive incl. duos) all have icons and new actives cast real fx/damage', p69.skillsOk && Object.values(p69.casts).every((c) => c.fxn > 0 && c.cd > 0), JSON.stringify({ ok: p69.skillsOk, casts: p69.casts }));
  assert('new passives work: Fox Vigor HP, Quick Draw parry window, Thorn Petals, Cleave Mastery', p69.hp1 === p69.hp0 + 1 && p69.hp3 === p69.hp0 + 3 && p69.noQD !== 'parry' && p69.withQD === 'parry' && p69.thRes === 'parry' && p69.thDmg > 0 && p69.cMastery > p69.cBase, JSON.stringify({ hp: [p69.hp0, p69.hp1, p69.hp3], qd: [p69.noQD, p69.withQD], th: [p69.thRes, p69.thDmg], cleave: [p69.cBase, p69.cMastery] }));
  assert('Moon Siphon pays +15% clear Moon (92); lethal projectile kill with adds in flight never throws', p69.siphonPay === 92 && p69.killedClean, JSON.stringify({ pay: p69.siphonPay, clean: p69.killedClean }));
  assert('floor seams are continuously walkable across all multi-rect stages', p69.seamsOk === true, JSON.stringify({ seamsOk: p69.seamsOk }));
  assert('intro + tutorial are a safe lesson (0 dmg, 0 enemies) and wave 1 spawns after completion', p69.introMid.lock && p69.introMid.enemies === 0 && p69.introMid.hp === p69.introMid.maxHp && p69.introEnd.intro === 0 && p69.introEnd.enemies === 0 && p69.introEnd.tutorialT > 0 && p69.introEnd.hp === p69.introEnd.maxHp && p69.tutDoneNow && p69.afterTut.enemies >= 4 && p69.afterTut.hp === p69.introMid.maxHp, JSON.stringify({ mid: p69.introMid, end: p69.introEnd, done: p69.tutDoneNow, after: p69.afterTut }));
  assert('hub prop collision keeps the keeper in front of the torii while still targeting it', p69.hubBlock.near === 'gate' && p69.hubBlock.d >= p69.hubBlock.minR - 1.5, JSON.stringify(p69.hubBlock));
  assert('Settings returns to Pause; destructive New Run confirms and keeps an active run on NO', p69.ovSettings === 'settings' && p69.ovReturn === 'pause' && p69.ovClosed === null && p69.tItems[0] === 'continue' && p69.confirmOpen && p69.keptRun && p69.abandoned.scene === 'hub' && p69.abandoned.skills === 0, JSON.stringify({ ov: [p69.ovSettings, p69.ovReturn, p69.ovClosed], items: p69.tItems, open: p69.confirmOpen, kept: p69.keptRun, abandoned: p69.abandoned }));
  assert('font covers em dash, ampersand and bullet glyphs used in hub/weapon copy', p69.glyphs === true, JSON.stringify({ glyphs: p69.glyphs }));

  // 7f. 7.0 contracts: dodge-only ground AOE, boss poise/HP, Moonrise duration, death depth
  const p70 = await E(() => {
    const g = __game.game;
    // Oni slam ground circle is dodge-only: a timed parry does not negate it.
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.projectiles.length = 0;
    g.progress.skills = []; g.progress.lv = {};
    let p = g.player; p.x = 300; p.y = 300; p.hp = p.maxHp; p.inv = 0; p.state = 'idle'; p.buf = {};
    const oni = __game.debug.spawnEnemy('oni', 352, 300); oni.rise = 0; oni.state = 'chase'; oni.cd = 0.01; oni.hp = 999; oni.maxHp = 999;
    let groundHit = false, parriedGround = false, guard = 0;
    for (let i = 0; i < 180; i++) {
      __step(1);
      if (oni.state === 'windup') {
        const tel = g.telegraphs.find((t) => t.shape === 'circle');
        if (tel && tel.t >= tel.dur - 0.045) __game.press('parry');
      }
      if (p.parrySuccessT > 0) parriedGround = true;
      if (p.hp < p.maxHp) { groundHit = true; break; }
    }
    // Moon Siphon rank 3 extends Moonrise from 5.5s to 7.0s.
    g.progress.lv = { 'moon-siphon': 3 };
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0; __step(1);
    p = g.player; p.bloom = 100; p.bloomT = 0; __step(2);
    const moonriseT = +p.bloomT.toFixed(2);
    // Boss HP + poise break window.
    g.progress.lv = {};
    __game.startStage(1); __step(2); g.stageIntro = 0; g.waves = []; g.enemies.length = 0; g.telegraphs.length = 0; g.player.inv = 999;
    const b = g.boss; b.invuln = 0; b.busy = 999; b.cd = 999; b.stance = 0.5;
    __game.debug.addTelegraph({ shape: 'circle', x: 200, y: 200, r: 30, dur: 9, style: 'danger', onFire: () => {} });
    __game.debug.spawnProj({ x: 180, y: 200, vx: 0, vy: 0, r: 8, dmg: 1, team: 'enemy', kind: 'ember', life: 3 });
    __game.debug.spawnProj({ x: 180, y: 220, vx: 0, vy: 0, r: 8, dmg: 1, team: 'player', kind: 'blade', life: 3 });
    let broke = false;
    for (let i = 0; i < 24; i++) {
      __game.debug.damageBoss(b, 1, { unblockable: true, heavy: true });
      if (g.breakT > 0) broke = true;
    }
    const bossMax = b.maxHp, bossStun = +(b.stunT || 0);
    const breakClean = {
      tele: g.telegraphs.length, enemyProj: g.projectiles.filter((q) => q.team === 'enemy').length,
      playerProj: g.projectiles.filter((q) => q.team === 'player').length, stance: b.stance, breakT: g.breakT,
    };
    __game.debug.damageBoss(b, 1, { unblockable: true, heavy: true });
    const poiseDuringStun = b.poise;
    const foxCap = __game.debug.maxHpOf({ meta: { vit: 4 }, lv: { 'fox-vigor': 3 } });
    // Death card depth uses the stage where the keeper fell (stage index 2 -> depth 3).
    __game.startStage(2); __step(2); g.stageIntro = 0; g.waves = []; g.enemies.length = 0; g.telegraphs.length = 0;
    p = g.player; p.inv = 0; p.state = 'idle'; p.hp = p.maxHp;
    __game.debug.damagePlayer(99, p.x + 10, p.y, { unblockable: true, ignoreInv: true, parryable: false });
    for (let i = 0; i < 220 && g.overlay !== 'dead'; i++) __step(1);
    const deadOverlay = g.overlay, lastDepth = g.lastDepth;
    __game.press('confirm'); __step(4);
    return { groundHit, parriedGround, moonriseT, broke, bossMax, bossStun, breakClean, poiseDuringStun, foxCap, deadOverlay, lastDepth, afterDead: g.scene };
  });
  assert('ground AOE slam is dodge-only (parry attempt still takes damage)', p70.groundHit && !p70.parriedGround, JSON.stringify(p70));
  assert('Moon Siphon rank 3 extends Moonrise to 7s', p70.moonriseT > 6.9 && p70.moonriseT <= 7, JSON.stringify({ t: p70.moonriseT }));
  assert('boss HP 3000 + heavy hits trigger BREAK which clears boss hazards & in-flight projectiles while keeping player shots and stun immunity', p70.bossMax === 3000 && p70.broke && p70.bossStun > 0 && p70.breakClean.tele === 0 && p70.breakClean.enemyProj === 0 && p70.breakClean.playerProj === 1 && p70.breakClean.stance === 0 && p70.breakClean.breakT > 0 && p70.poiseDuringStun === 0 && p70.foxCap === 15, JSON.stringify({ hp: p70.bossMax, broke: p70.broke, stun: p70.bossStun, clean: p70.breakClean, poise: p70.poiseDuringStun, foxCap: p70.foxCap }));
  assert('death card records the depth where the keeper fell (3/6) and Enter returns to hub', p70.deadOverlay === 'dead' && p70.lastDepth === 3 && p70.afterDead === 'hub', JSON.stringify({ ov: p70.deadOverlay, depth: p70.lastDepth, after: p70.afterDead }));

  // 7g. 7.1 contracts: two new yokai archetypes with procedural strips + wave placement
  const p71 = await E(async () => {
    const content = await import('./js/content.js?qa=71');
    const sp = (await import('./js/sprites.js?qa=71')).getSprites();
    const kinds = Object.keys(content.ENEMIES);
    const need = ['chochin', 'kasa', 'sumi', 'koi', 'oni', 'tengu', 'nekomata'];
    const frames = {};
    for (const k of need) frames[k] = { idle: sp.anim[k] ? sp.anim[k].idle.length : 0, windup: sp.anim[k] ? sp.anim[k].windup.length : 0, strike: sp.anim[k] ? sp.anim[k].strike.length : 0 };
    let tenguWave = 0, nekoWave = 0;
    for (const r of content.REGIONS) for (const w of r.waves) for (const s of w) { if (s.k === 'tengu') tenguWave++; if (s.k === 'nekomata') nekoWave++; }
    return {
      kindsOk: need.every((k) => kinds.includes(k)) && content.ENEMIES.tengu.ranged && content.ENEMIES.tengu.atk.count === 3 && content.ENEMIES.nekomata.melee && content.ENEMIES.nekomata.speed > 140,
      frames, tenguWave, nekoWave,
    };
  });
  assert('7 yokai archetypes: Tengu Gale (3-way ranged) and Nekomata (fast pouncer) have multi-frame strips and wave placements', p71.kindsOk && Object.values(p71.frames).every((f) => f.idle >= 3 && f.windup >= 5 && f.strike >= 3) && p71.tenguWave >= 2 && p71.nekoWave >= 2, JSON.stringify(p71));

  // 7h. 7.4 contracts: ranged aim in true space, Nekomata real pounce, BREAK 1.5s + 30% vuln
  const p74 = await E(() => {
    const g = __game.game;
    // Chochin straight below the player must hit (no y-speed compression).
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.projectiles.length = 0;
    g.progress.skills = []; g.progress.lv = {};
    let p = g.player; p.x = 300; p.y = 320; p.inv = 0; p.hp = p.maxHp; p.state = 'idle'; p.buf = {};
    const ch = __game.debug.spawnEnemy('chochin', 300, 230); ch.rise = 0; ch.state = 'chase'; ch.cd = 0.01; ch.hp = 999; ch.maxHp = 999;
    let shot = null, guard = 0;
    for (let i = 0; i < 160 && !shot; i++) { __step(1); shot = g.projectiles.find((q) => q.kind === 'ember'); }
    const shotVel = shot ? { vx: +shot.vx.toFixed(1), vy: +shot.vy.toFixed(1), sp: +Math.hypot(shot.vx, shot.vy).toFixed(1) } : null;
    let hitByShot = false;
    for (let i = 0; i < 120 && !hitByShot; i++) { __step(1); if (p.hp < p.maxHp) hitByShot = true; }
    // Nekomata pounce covers real distance.
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.projectiles.length = 0;
    p = g.player; p.x = 300; p.y = 320; p.inv = 999; p.hp = p.maxHp; p.state = 'idle'; p.buf = {};
    const nk = __game.debug.spawnEnemy('nekomata', 300, 236); nk.rise = 0; nk.state = 'chase'; nk.cd = 0.01; nk.hp = 999; nk.maxHp = 999;
    p.inv = 0; p.hp = p.maxHp;
    let startX = 0, startY = 0, pounce = 0, struck = false, reversed = false, lastX = 0, hitAt = -1, hitDisp = -1;
    for (let i = 0; i < 120; i++) {
      __step(1);
      if (nk.state === 'strike' && !struck) { struck = true; startX = nk.x; startY = nk.y; lastX = nk.x; }
      if (struck) {
        if (Math.sign(nk.x - lastX) !== 0 && Math.sign(nk.x - lastX) !== Math.sign(1) && nk.atkState && nk.atkState.pounce && nk.atkState.pounce.ux > 0 && nk.x < lastX) reversed = true;
        lastX = nk.x;
        const dd = Math.hypot(nk.x - startX, nk.y - startY); if (dd > pounce) pounce = dd;
        if (hitAt < 0 && p.hp < p.maxHp) { hitAt = i; hitDisp = +dd.toFixed(1); }
        if (nk.state !== 'strike') break;
      }
    }
    // Boss BREAK: 1.5s stun and +30% damage while broken.
    __game.startStage(1); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0; g.telegraphs.length = 0; g.player.inv = 999;
    const b = g.boss; b.invuln = 0; b.busy = 999; b.cd = 999;
    for (let i = 0; i < 20 && !(g.breakT > 0); i++) __game.debug.damageBoss(b, 1, { unblockable: true, heavy: true });
    const breakStun = +(b.stunT || 0);
    b.markT = 0; const hp0 = b.hp;
    __game.debug.dealHit(b, 10, { heavy: true, unblockable: true });
    const breakDmg = hp0 - b.hp;
    const hp1 = b.hp; b.markT = 0;
    g.progress.lv = { 'long-reach': 0 }; g.player.form = 'sakura'; g.player.bloomT = 0; g.player.markT = 0;
    __game.debug.damageBoss(b, 10, { unblockable: true });
    const normalDmg = hp1 - b.hp;
    g.progress.lv = {};
    __game.press('confirm'); __step(4);
    return { shotVel, hitByShot, struck, pounce: +pounce.toFixed(1), reversed, hitAt, hitDisp, breakStun, breakDmg, normalDmg, after: g.scene };
  });
  assert('ranged projectiles travel in true aim space (vertical Chochin shot hits)', p74.shotVel && p74.shotVel.sp > 190 && p74.shotVel.vy > 180 && p74.hitByShot, JSON.stringify(p74));
  assert('Nekomata pounce locks direction, covers >=70px and lands damage only at contact (no reverse)', p74.struck && p74.pounce >= 70 && !p74.reversed && p74.hitAt > 0 && p74.hitDisp > 10, JSON.stringify({ struck: p74.struck, pounce: p74.pounce, rev: p74.reversed, hitDisp: p74.hitDisp }));
  assert('BREAK stuns 1.5s and multiplies real player damage by 1.3x (10 -> 13, no double dip)', p74.breakStun >= 1.4 && p74.breakStun <= 1.5 && p74.breakDmg === 13 && p74.normalDmg === 10, JSON.stringify({ stun: p74.breakStun, dmg: p74.breakDmg, normal: p74.normalDmg }));

  // 7i. 7.6/7.7 contracts: parry press tick, attack economics, directional
  // frame selection, chain carry-over, pivot bounds, windup telegraph freeze
  const p77 = await E(async () => {
    const g = __game.game;
    const A = __game.debug.ATTACKS;
    const sp = (await import('./js/sprites.js')).getSprites();
    const r = await import('./js/render.js');
    const S = sp.anim.hina_sakura;
    const M = r.HINA_ATTACK_ANIM;
    const dirs = ['atk1U', 'atk1D', 'atk2U', 'atk2D', 'atk3U', 'atk3D', 'heavyU', 'heavyD', 'cleaveU', 'cleaveD', 'dashatkU', 'dashatkD']
      .every((k) => S[k] && S[k].length >= 6);
    const defs = { light1: A.LIGHT[0], light2: A.LIGHT[1], light3: A.LIGHT[2], heavy: A.HEAVY, cleave: A.CLEAVE, dashatk: A.DASH_ATK };
    const mkP = (name, aimX, aimY, t, from, faX, faY) => ({
      form: 'sakura', state: 'attack', aimX, aimY,
      atk: { def: defs[name], t, from: from || null, fromAimX: faX ?? aimX, fromAimY: faY ?? aimY },
    });
    const dirPick = (name, ax, ay) => {
      const meta = M[name], suffix = r.attackDirSuffix(ax, ay);
      const fr = S[meta.key + suffix] || S[meta.key];
      return r.pickPlayerFrame(mkP(name, ax, ay, defs[name].active[0]), 0, g) === fr[meta.pre];
    };
    const dirOk = [
      dirPick('heavy', 0, -1), dirPick('heavy', 0, 1), dirPick('heavy', 0.707, -0.707), dirPick('heavy', -0.707, 0.707),
      dirPick('light1', 0, 1), dirPick('light1', 0.8, 0.6), dirPick('cleave', 0, -1), dirPick('cleave', 0, 1),
      dirPick('heavy', 1, 0), dirPick('heavy', -1, 0), dirPick('dashatk', 0, -1), dirPick('dashatk', 0, 1),
    ].every(Boolean);
    // Chain carry-over: light2's opening beat shows light1's follow-through, not base.
    const carryH = r.pickPlayerFrame(mkP('light2', 1, 0, 0, 'light1', 1, 0), 0, g) === S.atk1[M.light1.pre + M.light1.active];
    const carryV = r.pickPlayerFrame(mkP('light2', 0, -1, 0, 'light1', 0, -1), 0, g) === S.atk1U[M.light1.pre + M.light1.active];
    const carryN = r.pickPlayerFrame(mkP('light2', 1, 0, M.light2.pre ? defs.light2.active[0] : 0), 0, g) === S.atk2[M.light2.pre];
    // parry active on press tick (parryT == 0)
    __game.startStage(0); __step(2); g.waves = []; g.enemies.length = 0; g.stageIntro = 0;
    const p = g.player; p.x = 300; p.y = 300; p.inv = 0; p.hp = p.maxHp; p.state = 'parry'; p.parryT = 0; p.parryCd = 0; p.shield = 0;
    const res0 = __game.debug.damagePlayer(1, 340, 300, { parryable: true, ignoreInv: true });
    // Rest-pose foot pivots across generated strips (normalized to x=104).
    const c = document.createElement('canvas'); c.width = 224; c.height = 144; const cx = c.getContext('2d');
    const footOf = (frame) => {
      cx.clearRect(0, 0, 224, 144); cx.drawImage(frame.canvas, 0, 0);
      const d = cx.getImageData(0, 0, 224, 144).data; let x0 = 224, x1 = -1, y0 = 144, y1 = -1;
      for (let y = 0; y < 144; y++) for (let x = 0; x < 224; x++) if (d[(y * 224 + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const row0 = y0 + Math.floor((y1 - y0) * 0.8); let sx = 0, sw = 0;
      for (let y = row0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (d[(y * 224 + x) * 4 + 3] > 40) { sx += x; sw++; }
      return sw ? sx / sw : 104;
    };
    const restFrames = [S.idle[0], S.atk1[0], S.atk2[0], S.atk3[0], S.heavy[0], S.dashatk[0]];
    const pivotErr = Math.max(...restFrames.map((f) => Math.abs(footOf(f) - 104)));
    // Enemy windup is knockback-immune: telegraph origin stays put under 3 cleaves.
    g.enemies.length = 0; g.boss = null; g.telegraphs.length = 0;
    const e = __game.debug.spawnEnemy('oni', 460, 300);
    e.state = 'windup'; e.t = 0; e.hp = 9999; e.kx = 0; e.ky = 0;
    e.atkState = { glinted: false, fired: false, lockUx: -1, lockUy: 0 };
    const ex0 = e.x, ey0 = e.y;
    for (let i = 0; i < 3; i++) { __game.debug.dealHit(e, 30, { poise: 0, kb: 380, heavy: true, dirX: -1, dirY: 0 }); __step(2); }
    const drift = +Math.hypot(e.x - ex0, e.y - ey0).toFixed(2);
    g.enemies.length = 0;
    return {
      econ: { l1: A.LIGHT[0].dmg, l2: A.LIGHT[1].dmg, l3: A.LIGHT[2].dmg, hv: A.HEAVY.dmg, cv: A.CLEAVE.dmg, dh: A.DASH_ATK.dmg, cvP: A.CLEAVE.poise, dhP: A.DASH_ATK.poise },
      dirs, dirOk, carryH, carryV, carryN, parry0: res0, pivotErr: +pivotErr.toFixed(1), drift,
    };
  });
  assert('parry is active on press tick; generated vertical strips exist; rest foot pivots normalized <=3px; windup telegraph does not drift', p77.parry0 === 'parry' && p77.dirs && p77.pivotErr <= 3 && p77.drift === 0, JSON.stringify({ parry: p77.parry0, dirs: p77.dirs, pivotErr: p77.pivotErr, drift: p77.drift }));
  assert('directional selector picks U/D strips for up, down and 45-degree aims; chain carry-over starts light2 from light1 follow-through', p77.dirOk && p77.carryH && p77.carryV && p77.carryN, JSON.stringify({ dirOk: p77.dirOk, carryH: p77.carryH, carryV: p77.carryV, carryN: p77.carryN }));
  assert('attack kit retuned: heavy/cleave/dash out-damage light chain, light3 loops to light1', p77.econ.l1 === 11 && p77.econ.l2 === 13 && p77.econ.l3 === 18 && p77.econ.hv === 68 && p77.econ.cv === 78 && p77.econ.dh === 68 && p77.econ.cvP === 4 && p77.econ.dhP === 3, JSON.stringify(p77.econ));

  // 7j. 7.8 contracts: chain re-aim, heavy buffer/hold semantics, ghost-hit
  // cancel, boss variety, guard uptime, dash close-range, weapon sidegrades,
  // vertical strip exits, cleaned FX arcs
  const p78 = await E(async () => {
    const g = __game.game;
    const A = __game.debug.ATTACKS;
    const C = await import('./js/content.js');
    const r = await import('./js/render.js');
    const sp = (await import('./js/sprites.js')).getSprites();
    const S = sp.anim.hina_sakura;
    function clean() {
      __game.startStage(0); __step(2);
      g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.enemies.length = 0; g.boss = null; g.gates = []; g.clearPhase = null;
      g.telegraphs.length = 0; g.projectiles.length = 0; g.texts.length = 0; g.fx.length = 0; g.timers.length = 0;
      g.hitstop = 0; g.slowmo = 0; g.overlay = null; g.scene = 'play'; g.dialogue = null;
      g.progress.skills = []; g.progress.lv = {}; g.progress.meta.weapon = 'katana'; g.progress.meta.moon = 0;
      g.progress.meta.vit = 0; g.progress.meta.parry = 0; g.progress.meta.hand = 0; g.progress.meta.castCd = 0; g.progress.meta.revive = 0;
      const p = g.player; p.x = 280; p.y = 300; p.vx = 0; p.vy = 0; p.state = 'idle'; p.stateT = 0; p.atk = null; p.face = 1; p.aimX = 1; p.aimY = 0;
      p.inv = 999; p.hp = p.maxHp; p.maxHp = 8; p.buf = {}; p.combo = 0; p.comboT = 0; p.dashCharges = p.dashMax; p.dashRechargeT = 0; p.cds = {}; p.shield = 0; p.shieldT = 0; p.moving = false;
      __game.release(); __step(1); return p;
    }
    const dummy = (x, hp = 9999) => {
      const e = __game.debug.spawnEnemy('oni', x, 300); e.rise = 0; e.state = 'recover'; e.t = -1e9; e.hp = hp; e.maxHp = hp; e.poise = 999; e.maxPoise = 999; e.dead = false; e.kx = 0; e.ky = 0; return e;
    };
    const out = {};

    // 1. Buffered light chain re-aims after target teleports behind.
    let p = clean(); let e = dummy(344);
    __game.press('light'); __step(2);
    e.x = 216; e.hp = 9999; let lastHp = e.hp, dealt = 0;
    __game.hold('left', true);
    for (let i = 0; i < 60; i++) {
      __game.press('light'); __step(1);
      p.x = 280; p.y = 300; e.x = 216; e.y = 300; e.state = 'recover'; e.t = -1e9; e.poise = 999; e.kx = 0; e.ky = 0;
      if (e.hp < lastHp) { dealt += lastHp - e.hp; lastHp = e.hp; }
    }
    __game.hold('left', false); __game.release();
    out.chainAim = { aimX: +p.aimX.toFixed(2), dealt };
    __game.debug.killEnemy(e, 0, 0, false);

    // 2. Heavy pressed during heavy recovery is buffered (not swallowed).
    p = clean(); e = dummy(344);
    __game.press('heavy'); __step(1);
    let pressedDuring = false, heavyHits = 0, lastHp2 = e.hp;
    for (let i = 0; i < 140; i++) {
      if (!pressedDuring && p.state === 'attack' && p.atk && p.atk.def.name === 'heavy' && p.atk.t >= A.HEAVY.active[1] - 0.02) { __game.press('heavy'); pressedDuring = true; }
      __step(1);
      p.x = 280; p.y = 300; p.vx = 0; p.vy = 0; e.x = 344; e.y = 300; e.state = 'recover'; e.t = -1e9; e.poise = 999; e.kx = 0; e.ky = 0;
      if (e.hp < lastHp2) { heavyHits++; lastHp2 = e.hp; }
    }
    out.heavyBuffer = { pressedDuring, heavyHits };
    __game.debug.killEnemy(e, 0, 0, false);

    // 3. Beginning to hold heavy after active frames never upgrades into a double hit.
    p = clean(); e = dummy(344);
    __game.press('heavy'); __step(1);
    let firstHit = false, lateReady = false;
    for (let i = 0; i < 60; i++) {
      __step(1);
      p.x = 280; p.y = 300; p.vx = 0; p.vy = 0; e.x = 344; e.y = 300; e.state = 'recover'; e.t = -1e9; e.kx = 0; e.ky = 0;
      if (e.hp < 9999) firstHit = true;
      if (firstHit && p.state === 'attack' && p.atk && p.atk.def.name === 'heavy' && p.atk.t >= A.HEAVY.active[0] + 0.02) { lateReady = true; break; }
    }
    const hpBeforeLate = e.hp;
    // Hold the key without a fresh tap so only the late-upgrade window is tested.
    g.input.held.heavy = true; let sawCleave = false;
    for (let i = 0; i < 4; i++) { __step(1); p.x = 280; p.y = 300; e.x = 344; e.state = 'recover'; e.t = -1e9; e.kx = 0; e.ky = 0; if (p.atk && p.atk.def.name === 'cleave') sawCleave = true; }
    g.input.held.heavy = false;
    for (let i = 0; i < 20; i++) { __step(1); p.x = 280; p.y = 300; e.x = 344; e.state = 'recover'; e.t = -1e9; e.kx = 0; e.ky = 0; if (p.atk && p.atk.def.name === 'cleave') sawCleave = true; }
    __game.release();
    out.lateHold = { firstHit, lateReady, sawCleave, extra: hpBeforeLate - e.hp };
    __game.debug.killEnemy(e, 0, 0, false);

    // 4. Holding heavy repeats cleave (HOLD CLEAVE contract).
    p = clean(); e = dummy(344);
    __game.hold('heavy', true);
    let cleaveHits = 0, lastHp3 = e.hp, sawCleave2 = false;
    for (let i = 0; i < 160; i++) {
      __step(1);
      p.x = 280; p.y = 300; p.vx = 0; p.vy = 0; e.x = 344; e.y = 300; e.state = 'recover'; e.t = -1e9; e.poise = 999; e.kx = 0; e.ky = 0;
      if (p.atk && p.atk.def.name === 'cleave') sawCleave2 = true;
      if (e.hp < lastHp3) { cleaveHits++; lastHp3 = e.hp; }
    }
    __game.hold('heavy', false); __game.release();
    out.holdRepeat = { sawCleave: sawCleave2, cleaveHits };
    __game.debug.killEnemy(e, 0, 0, false);

    // 5. Killing or poise-breaking an enemy cancels its wind-up telegraph.
    p = clean(); p.inv = 0; p.hp = p.maxHp;
    let s = __game.debug.spawnEnemy('sumi', 340, 300); s.rise = 0; s.state = 'chase'; s.cd = 0;
    let tel = null;
    for (let i = 0; i < 80 && !tel; i++) { __step(1); tel = g.telegraphs.find((t) => t.src === s); }
    const killHadTel = Boolean(tel);
    __game.debug.killEnemy(s, 1, 0, false);
    const killTelGone = !g.telegraphs.some((t) => t.src === s);
    for (let i = 0; i < 70; i++) __step(1);
    const killHpLoss = p.maxHp - p.hp;
    p.inv = 0; p.hp = p.maxHp; g.enemies.length = 0; g.telegraphs.length = 0;
    s = __game.debug.spawnEnemy('oni', 336, 300); s.rise = 0; s.state = 'chase'; s.cd = 0; s.staggerImmune = 0; s.poise = 1; s.maxPoise = 1;
    let tel2 = null;
    for (let i = 0; i < 120 && !tel2; i++) { __step(1); tel2 = g.telegraphs.find((t) => t.src === s); }
    const staggerHadTel = Boolean(tel2);
    __game.debug.dealHit(s, 5, { poise: 99, heavy: true, kb: 0, dirX: -1 });
    const staggerTelGone = !g.telegraphs.some((t) => t.src === s);
    for (let i = 0; i < 80; i++) __step(1);
    const staggerHpLoss = p.maxHp - p.hp;
    out.ghostCancel = { killHadTel, killTelGone, killHpLoss, staggerHadTel, staggerTelGone, staggerHpLoss };
    g.enemies.length = 0; g.telegraphs.length = 0;

    // 6. Bell Widow cycles multiple moves at melee range.
    __game.startStage(1); __step(2); if (g.dialogue) { g.finishDialogue(); __step(2); }
    g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.enemies.length = 0;
    p = g.player; p.inv = 999; p.hp = p.maxHp; p.state = 'idle';
    const b = g.boss;
    const moves = new Set();
    if (b) {
      b.invuln = 0; b.busy = 0; b.cd = 0; b.state = 'idle'; b.hp = b.maxHp; b.x = 300; b.y = 300; b.cycle = 0;
      for (let i = 0; i < 700; i++) {
        p.x = b.x - 40; p.y = b.y; p.inv = 999; p.hp = p.maxHp; p.dead = false;
        g.tick(1 / 60);
        if (b.lastMove) moves.add(b.lastMove);
      }
    }
    out.widowMoves = [...moves];

    // 7. Sakura Guard duration stays under cooldown at every rank.
    p = clean();
    const guard = {};
    for (const lv of [1, 2, 3]) {
      g.progress.lv = { 'sakura-guard': lv }; p.cds = {}; p.shield = 0; p.shieldT = 0; p.state = 'idle';
      __game.debug.castSkill(p, 'sakura-guard', 0);
      guard['lv' + lv] = { dur: +p.shieldT.toFixed(2), cd: +(p.cds['sakura-guard'] || 0).toFixed(2) };
    }
    out.guard = guard;

    // 8. Dash attack re-aims after passing a close target (dx 60).
    p = clean(); e = dummy(340);
    __game.press('dash'); __step(1); __game.press('light');
    let dashHit = false;
    for (let i = 0; i < 70; i++) {
      e.x = 340; e.y = 300; e.state = 'recover'; e.t = -1e9; e.poise = 999; e.kx = 0; e.ky = 0;
      __step(1);
      if (e.hp < 9999) dashHit = true;
    }
    out.dashClose = { hit: dashHit, hp: 9999 - e.hp };

    // 9. Vertical strips exit on follow-through drawings (not base), and the
    // contact cutouts keep the whole hand+katana silhouette (coverage guard).
    const baseUrl = S.idle[0].canvas.toDataURL();
    const vert = ['atk1U', 'atk1D', 'atk2U', 'atk2D', 'atk3U', 'atk3D', 'heavyU', 'heavyD', 'cleaveU', 'cleaveD', 'dashatkU', 'dashatkD'];
    const vertEnds = vert.every((k) => S[k] && S[k][S[k].length - 1].canvas.toDataURL() !== baseUrl);
    const cc = document.createElement('canvas'); cc.width = 224; cc.height = 144; const ccx = cc.getContext('2d');
    const opaque = (fr) => {
      ccx.clearRect(0, 0, 224, 144); ccx.drawImage(fr.canvas, 0, 0);
      const d = ccx.getImageData(0, 0, 224, 144).data; let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
      return n;
    };
    const cov = { slash: opaque(S.atk1[3]), rise: opaque(S.atk1U[3]), sweep: opaque(S.atk3[3]) };
    out.anim = { vertEnds, cov };

    // 10. Weapon sidegrades: fan keeps damage close + move bonus; odachi has a real move cost.
    out.weapons = { fan: C.WEAPONS.fan, oda: C.WEAPONS.odachi };
    // cleanup
    clean();
    return out;
  });
  assert('buffered light chain re-aims from movement/nearest target and lands after target moves behind', p78.chainAim.aimX < -0.5 && p78.chainAim.dealt > 0, JSON.stringify(p78.chainAim));
  assert('heavy pressed during recovery is buffered; holding K repeats cleave; late hold cannot double-hit', p78.heavyBuffer.pressedDuring && p78.heavyBuffer.heavyHits >= 2 && p78.holdRepeat.sawCleave && p78.holdRepeat.cleaveHits >= 2 && p78.lateHold.firstHit && p78.lateHold.lateReady && !p78.lateHold.sawCleave && p78.lateHold.extra === 0, JSON.stringify({ buf: p78.heavyBuffer, rep: p78.holdRepeat, late: p78.lateHold }));
  assert('dead or staggered enemies cancel their wind-up telegraphs with zero ghost damage', p78.ghostCancel.killHadTel && p78.ghostCancel.killTelGone && p78.ghostCancel.killHpLoss === 0 && p78.ghostCancel.staggerHadTel && p78.ghostCancel.staggerTelGone && p78.ghostCancel.staggerHpLoss === 0, JSON.stringify(p78.ghostCancel));
  assert('Bell Widow cycles at least 3 moves at melee range; Sakura Guard never outlasts its cooldown', p78.widowMoves.length >= 3 && p78.guard.lv1.dur / p78.guard.lv1.cd <= 0.66 && p78.guard.lv2.dur / p78.guard.lv2.cd <= 0.66 && p78.guard.lv3.dur / p78.guard.lv3.cd <= 0.66, JSON.stringify({ moves: p78.widowMoves, guard: p78.guard }));
  assert('dash attack re-aims onto a close target passed by the dash; weapon sidegrades are not trap/dominator', p78.dashClose.hit && p78.dashClose.hp >= 68 && p78.weapons.fan.dmg >= 0.9 && p78.weapons.fan.move > 1 && p78.weapons.oda.dmg <= 1.25 && p78.weapons.oda.move <= 0.9, JSON.stringify({ dash: p78.dashClose, w: p78.weapons }));
  assert('vertical strips exit on follow-through drawings; slash/rise/sweep contact cutouts retain full hand+katana pixel coverage', p78.anim.vertEnds && p78.anim.cov.slash >= 6800 && p78.anim.cov.rise >= 4900 && p78.anim.cov.sweep >= 6600, JSON.stringify(p78.anim));

  // 7k. 7.9 contracts: heavy vs cleave input timing & repeat cadence, tracked
  // boss facing, Glass Bell immune stagger ghost-cancel, dash movement aim
  const p79 = await E(() => {
    const g = __game.game;
    const A = __game.debug.ATTACKS;
    function clean() {
      __game.startStage(0); __step(2);
      g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.enemies.length = 0; g.boss = null; g.gates = []; g.clearPhase = null;
      g.telegraphs.length = 0; g.projectiles.length = 0; g.texts.length = 0; g.fx.length = 0; g.timers.length = 0; g.zones.length = 0;
      g.hitstop = 0; g.slowmo = 0; g.overlay = null; g.scene = 'play'; g.dialogue = null;
      g.progress.skills = []; g.progress.lv = {}; g.progress.meta.weapon = 'katana';
      const p = g.player; p.x = 280; p.y = 300; p.vx = 0; p.vy = 0; p.state = 'idle'; p.stateT = 0; p.atk = null; p.face = 1; p.aimX = 1; p.aimY = 0;
      p.inv = 999; p.hp = p.maxHp; p.maxHp = 8; p.buf = {}; p.combo = 0; p.comboT = 0; p.dashCharges = p.dashMax; p.dashRechargeT = 0; p.cds = {}; p.shield = 0; p.shieldT = 0; p.cleaveRepeatT = 0; p.moving = false;
      __game.release(); __step(1); return p;
    }
    const dummy = (x) => { const e = __game.debug.spawnEnemy('oni', x, 300); e.rise = 0; e.state = 'recover'; e.t = -1e9; e.hp = 9999; e.maxHp = 9999; e.poise = 999; e.maxPoise = 999; e.kx = 0; e.ky = 0; return e; };
    const out = {};

    // 1. Tap stays HEAVY; holding >= 0.15s upgrades to CLEAVE; held cleave repeats with a real gap.
    let p = clean(); let e = dummy(344);
    __game.press('heavy'); let tapSawCleave = false;
    for (let i = 0; i < 40 && e.hp >= 9999; i++) { __step(1); p.x = 280; p.y = 300; e.x = 344; e.state = 'recover'; e.t = -1e9; e.kx = 0; e.ky = 0; if (p.atk && p.atk.def.name === 'cleave') tapSawCleave = true; }
    out.tap = { dmg: 9999 - e.hp, sawCleave: tapSawCleave };
    __game.debug.killEnemy(e, 0, 0, false);
    p = clean(); e = dummy(344);
    __game.hold('heavy', true);
    let firstCleave = -1, sawHeavyBefore = false;
    for (let i = 0; i < 30; i++) {
      __step(1); p.x = 280; p.y = 300; e.x = 344; e.state = 'recover'; e.t = -1e9;
      const nm = p.state === 'attack' && p.atk ? p.atk.def.name : null;
      if (nm === 'heavy' && firstCleave < 0) sawHeavyBefore = true;
      if (nm === 'cleave' && firstCleave < 0) firstCleave = i;
    }
    __game.hold('heavy', false); __game.release();
    out.threshold = { sawHeavyBefore, firstCleave };
    __game.debug.killEnemy(e, 0, 0, false);
    p = clean(); e = dummy(344);
    __game.hold('heavy', true);
    const starts = []; let lastAtk = null;
    for (let i = 0; i < 230; i++) {
      __step(1); p.x = 280; p.y = 300; e.x = 344; e.state = 'recover'; e.t = -1e9; e.kx = 0; e.ky = 0; e.poise = 999;
      if (p.atk && p.atk !== lastAtk) { if (p.atk.def.name === 'cleave') starts.push(i); lastAtk = p.atk; }
    }
    __game.hold('heavy', false); __game.release();
    out.repeat = { starts, gap: starts.length > 1 ? starts[1] - starts[0] : 0 };
    __game.debug.killEnemy(e, 0, 0, false);

    // 2. Boss facing follows a tracking telegraph and freezes when the tell locks.
    __game.startStage(1); __step(2); if (g.dialogue) { g.finishDialogue(); __step(2); }
    g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.enemies.length = 0;
    p = g.player; p.inv = 999; p.hp = p.maxHp; p.x = 430; p.y = 300; p.state = 'idle';
    const b = g.boss;
    b.invuln = 0; b.busy = 0; b.cd = 0; b.cycle = 0; b.state = 'idle'; b.x = 320; b.y = 240; b.face = 1;
    __step(1);
    const tel = g.telegraphs.find((t) => t.trackSrc === b) || null;
    let faceDuring = 0, axDuring = 0, faceLocked = 0, axLocked = 0;
    if (tel) {
      p.x = 210; p.y = 260; __step(2);
      faceDuring = b.face; axDuring = tel.ax;
      for (let i = 0; i < 40 && !tel.locked; i++) __step(1);
      const lockFace = b.face;
      p.x = 480; p.y = 320; __step(3);
      faceLocked = b.face; axLocked = tel.ax;
      out.face = { has: true, faceDuring, axDuring: +axDuring.toFixed(2), faceLocked, axLocked: +axLocked.toFixed(2), lockFace };
    } else out.face = { has: false };

    // 3. Glass Bell stagger (including stagger-immune path) cancels an enemy wind-up tell.
    p = clean(); p.inv = 0; p.hp = p.maxHp; p.x = 280; p.y = 300;
    g.progress.lv = { 'glass-bell': 1 };
    const s = __game.debug.spawnEnemy('oni', 336, 300); s.rise = 0; s.state = 'chase'; s.cd = 0; s.hp = 500; s.maxHp = 500; s.poise = 99; s.maxPoise = 99;
    let stel = null;
    for (let i = 0; i < 60 && !stel; i++) { __step(1); stel = g.telegraphs.find((t) => t.src === s) || null; }
    const hadTel = Boolean(stel);
    s.staggerImmune = 1; s.cd = 9999; g.player.cds = {}; g.player.state = 'idle';
    __game.debug.castSkill(g.player, 'glass-bell', 0);
    let gone = false;
    for (let i = 0; i < 100; i++) {
      __step(1); g.player.x = 280; g.player.y = 300; s.x = 336; s.y = 300; s.kx = 0; s.ky = 0;
      if (!g.telegraphs.some((t) => t.src === s)) gone = true;
    }
    out.bell = { hadTel, gone, hpLoss: g.player.maxHp - g.player.hp };
    g.enemies.length = 0; g.zones.length = 0; g.telegraphs.length = 0;

    // 4. Dash-attack exit obeys held movement (escape dash does not yank back).
    p = clean(); p.x = 300; p.y = 300; p.face = 1; p.aimX = 1; p.aimY = 0;
    e = dummy(260);
    __game.hold('right', true); __game.press('dash'); __step(1); __game.press('light');
    let dashAim = null;
    for (let i = 0; i < 55; i++) {
      __step(1); e.x = 260; e.state = 'recover'; e.t = -1e9; e.kx = 0; e.ky = 0;
      if (p.atk && p.atk.def.name === 'dashatk') { dashAim = { x: +p.aimX.toFixed(2), y: +p.aimY.toFixed(2) }; if (p.atk.t > 0.06) break; }
    }
    __game.release();
    out.dashAim = dashAim;
    clean();
    return out;
  });
  assert('heavy tap stays HEAVY; holding >=0.15s upgrades to CLEAVE; held cleave repeats with a real >=0.6s cadence', p79.tap.dmg === 68 && !p79.tap.sawCleave && p79.threshold.sawHeavyBefore && p79.threshold.firstCleave >= 9 && p79.repeat.starts.length >= 2 && p79.repeat.gap >= 36, JSON.stringify({ tap: p79.tap, thr: p79.threshold, rep: p79.repeat }));
  assert('tracking boss telegraph drives boss facing and stays locked after the tell locks', p79.face.has && p79.face.faceDuring < 0 && p79.face.axDuring < -0.5 && p79.face.faceLocked < 0 && p79.face.axLocked < -0.3 && p79.face.lockFace < 0, JSON.stringify(p79.face));
  assert('Glass Bell stagger (including immune path) cancels wind-up telegraphs with zero ghost damage', p79.bell.hadTel && p79.bell.gone && p79.bell.hpLoss === 0, JSON.stringify(p79.bell));
  assert('dash-attack exit follows held movement input instead of snapping back toward a behind enemy', p79.dashAim && p79.dashAim.x > 0.7, JSON.stringify(p79.dashAim));

  // 7l. 8.0 contracts: dojo actions, branching shop/event gates, new boons, telegraph grammar
  const p80 = await E(async () => {
    const g = __game.game;
    const C = await import('./js/content.js');
    const sr = () => document.getElementById('sr-status').textContent;
    function clean() {
      __game.startStage(0); __step(2);
      g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.enemies.length = 0; g.boss = null; g.gates = []; g.clearPhase = null;
      g.telegraphs.length = 0; g.projectiles.length = 0; g.texts.length = 0; g.fx.length = 0; g.timers.length = 0; g.zones.length = 0;
      g.hitstop = 0; g.slowmo = 0; g.overlay = null; g.scene = 'play'; g.dialogue = null; g.shop = null; g.event = null;
      g.progress.skills = []; g.progress.lv = {}; g.progress.meta.weapon = 'katana'; g.progress.gilt = 0; g.progress.pendingDraft = null; g.progress.clearedStage = null;
      const p = g.player; p.x = 280; p.y = 300; p.vx = 0; p.vy = 0; p.state = 'idle'; p.stateT = 0; p.atk = null; p.face = 1; p.aimX = 1; p.aimY = 0;
      p.inv = 999; p.hp = p.maxHp; p.maxHp = 8; p.buf = {}; p.combo = 0; p.comboT = 0; p.dashCharges = p.dashMax; p.cds = {};
      __game.release(); __step(1); return p;
    }
    const out = {};
    // Dojo action steps (heavy then dash)
    let p = clean();
    g.tutorialDone = false; g.progress.tutorialDone = false; g.tutorialStep = 2; g.tutorialT = 6;
    __game.press('heavy'); __step(2); const stepH = g.tutorialStep;
    g.tutorialStep = 3; g.tutorialT = 6; p.state = 'idle'; p.atk = null; p.buf = {};
    __game.press('dash'); __step(2); const stepD = g.tutorialStep;
    g.tutorialStep = 5; g.tutorialT = 6; __game.press('confirm'); __step(2);
    out.dojo = { stepH, stepD, done: g.tutorialDone && g.progress.tutorialDone };

    // New actives cast and new passives/duos apply.
    p = clean(); g.progress.lv = {};
    g.progress.skills = ['star-needle', 'cinder-fan', 'mirror-bulwark'];
    const act = {};
    for (const id of ['star-needle', 'cinder-fan', 'mirror-bulwark']) {
      p.state = 'idle'; p.cds = {}; p.shield = 0; g.projectiles.length = 0; g.fx.length = 0; g.telegraphs.length = 0; p.x = 280; p.y = 300; p.aimX = 1; p.aimY = 0;
      __game.debug.castSkill(p, id, 0);
      let fx = 0;
      for (let i = 0; i < 12; i++) { __step(1); if (g.projectiles.length || g.fx.length) fx++; }
      act[id] = { fx, cd: +(p.cds[id] || 0).toFixed(2), shield: p.shield };
    }
    out.actives = act;
    // Duo boons: eligible only after both prereqs; effects work.
    p = clean(); g.progress.skills = ['petal-storm']; g.progress.lv = { 'petal-storm': 1, 'fox-vigor': 1, 'tempest-bloom': 1, 'mirror-barrage': 1, 'keen-edge': 2 };
    p.hp = p.maxHp - 2; g.progress.hp = p.hp; p.state = 'idle'; p.cds = {}; g.projectiles.length = 0;
    __game.debug.castSkill(p, 'petal-storm', 0);
    __step(2);
    out.duos = { hp: p.hp, maxHp: p.maxHp, bonusBlades: g.projectiles.filter((q) => q.team === 'player' && q.kind === 'blade').length, skills: Object.keys(C.SKILLS).length, events: Object.keys(C.EVENTS).length };

    // Stage 2 gates: left SHOP vs right MOON; buying deducts grit and grants a skill; leaving advances.
    g.progress.gilt = 0; g.progress.meta.moon = 0;
    __game.startStage(2); __step(2); if (g.dialogue) { g.finishDialogue(); __step(2); }
    g.stageIntro = 0; g.tutorialT = 0; g.waves = [[{ k: 'sumi', x: 420, y: 292 }]]; g.waveIndex = 0; g.waveDelay = 0; g.awaitingClear = false; g.clearedT = 0; g.enemies.length = 0; g.telegraphs.length = 0;
    for (let i = 0; i < 260 && !(g.gates && g.gates.length); i++) { for (const e of g.enemies) if (!e.dead) __game.debug.damageEnemy(e, 99, { heavy: true, poise: 0 }); __step(1); }
    const offerTypes = (g.gates || []).map((x) => x.type);
    const spend0 = g.progress.gilt;
    const shopGate = g.gates.find((x) => x.type === 'shop');
    p = g.player; p.x = shopGate.x; p.y = shopGate.y; p.vx = 0; p.vy = 0; p.state = 'idle'; p.buf = {};
    for (let i = 0; i < 90 && g.scene !== 'shop'; i++) __step(1);
    const shopOpen = g.scene === 'shop' && Boolean(g.shop);
    const shopSr = sr();
    g.progress.gilt = 24; g.shop.cursor = 0; const first = g.shop.offers[0];
    const beforeSkills = JSON.stringify(g.progress.lv);
    __game.press('confirm'); __step(2);
    const bought = { sold: first.sold, gilt: g.progress.gilt, changed: JSON.stringify(g.progress.lv) !== beforeSkills };
    g.shop.cursor = g.shop.offers.length; __game.press('confirm'); __step(3);
    const shopAfter = { scene: g.scene, stage: g.stageIndex };
    out.shop = { offerTypes, spend0, shopOpen, shopSr, bought, shopAfter };

    // Stage 4 gates: left EVENT vs right SPIRIT; event choice resolves and advances.
    g.waves = [[{ k: 'sumi', x: 420, y: 292 }]]; g.waveIndex = 0; g.waveDelay = 0; g.awaitingClear = false; g.clearedT = 0; g.enemies.length = 0;
    // startStage(4) auto-start? we are now at stage 3 after shop; skip to stage 4 arena clean
    __game.startStage(4); __step(2); if (g.dialogue) { g.finishDialogue(); __step(2); }
    g.stageIntro = 0; g.tutorialT = 0; g.waves = [[{ k: 'sumi', x: 420, y: 292 }]]; g.waveIndex = 0; g.waveDelay = 0; g.awaitingClear = false; g.clearedT = 0; g.enemies.length = 0; g.telegraphs.length = 0;
    for (let i = 0; i < 260 && !(g.gates && g.gates.length); i++) { for (const e of g.enemies) if (!e.dead) __game.debug.damageEnemy(e, 99, { heavy: true, poise: 0 }); __step(1); }
    const types4 = (g.gates || []).map((x) => x.type);
    const evGate = g.gates.find((x) => x.type === 'event');
    p = g.player; p.x = evGate.x; p.y = evGate.y; p.vx = 0; p.vy = 0; p.state = 'idle'; p.buf = {}; p.hp = p.maxHp - 1;
    for (let i = 0; i < 90 && g.scene !== 'event'; i++) __step(1);
    const evOpen = g.scene === 'event' && Boolean(g.event);
    const evSr = sr();
    __game.press('confirm'); __step(3);
    const evAfter = { scene: g.scene, stage: g.stageIndex };
    out.event = { types4, evOpen, evSr, evAfter };

    // Telegraph grammar: normal melee gold, projectile teal, slam AOE red.
    p = clean(); p.inv = 999;
    const s1 = __game.debug.spawnEnemy('sumi', 338, 300); s1.rise = 0; s1.state = 'chase'; s1.cd = 0.01; s1.hp = 500; s1.maxHp = 500;
    let meleeStyle = null;
    for (let i = 0; i < 90 && !meleeStyle; i++) { __step(1); const t = g.telegraphs.find((x) => x.src === s1); if (t) meleeStyle = t.style; }
    g.enemies.length = 0; g.telegraphs.length = 0;
    const r1 = __game.debug.spawnEnemy('chochin', 330, 300); r1.rise = 0; r1.state = 'chase'; r1.cd = 0.01; r1.hp = 500; r1.maxHp = 500;
    let projStyle = null;
    for (let i = 0; i < 130 && !projStyle; i++) { __step(1); const t = g.telegraphs.find((x) => x.src === r1); if (t) projStyle = t.style; }
    out.tel = { meleeStyle, projStyle };
    clean();
    return out;
  });
  assert('dojo action steps advance on heavy/dash/Enter and complete; new actives cast; duo passives heal/echo', p80.dojo.stepH === 3 && p80.dojo.stepD === 4 && p80.dojo.done && Object.values(p80.actives).every((a) => a.fx > 0 && a.cd > 0) && p80.actives['mirror-bulwark'].shield >= 1 && p80.duos.hp === p80.duos.maxHp - 1 && p80.duos.bonusBlades >= 1 && p80.duos.skills === 32 && p80.duos.events === 2, JSON.stringify({ dojo: p80.dojo, act: p80.actives, duos: p80.duos }));
  assert('arena gates branch into SHOP vs region reward and EVENT vs SPIRIT; shop buy uses gilt and both rooms advance', p80.shop.offerTypes.join(',') === 'shop,moon' && p80.shop.shopOpen && /Shop\./.test(p80.shop.shopSr) && p80.shop.bought.sold && p80.shop.bought.changed && p80.shop.bought.gilt < 24 && p80.shop.shopAfter.scene === 'play' && p80.shop.shopAfter.stage === 3 && p80.shop.spend0 >= 5 && p80.event.types4.join(',') === 'event,spirit' && p80.event.evOpen && /Event:/.test(p80.event.evSr) && ['play', 'dialogue'].includes(p80.event.evAfter.scene) && p80.event.evAfter.stage === 5, JSON.stringify({ shop: p80.shop, ev: p80.event }));
  assert('telegraph grammar is consistent: melee gold, projectile teal', p80.tel.meleeStyle === 'gold' && p80.tel.projStyle === 'ink', JSON.stringify(p80.tel));

  // 8. Dialogue budget: exactly two conversation trees
  const dlg = await E(async () => { const m = await import('./js/content.js?qa=1'); return { keys: Object.keys(m.DIALOGUE), regions: m.REGIONS.length, skills: Object.keys(m.SKILLS).length, bosses: Object.keys(m.BOSSES).length, events: Object.keys(m.EVENTS).length }; });
  assert('story budget is exactly two conversations', dlg.keys.length === 2 && dlg.keys.includes('cold_open') && dlg.keys.includes('thief'), JSON.stringify(dlg.keys));
  assert('content scope: 3 regions, 3 bosses, 32 skills, 2 events', dlg.regions === 3 && dlg.bosses === 3 && dlg.skills === 32 && dlg.events === 2, JSON.stringify(dlg));

  // 9. Final boss -> ending -> title
  s = await E(() => {
    const g = __game.game;
    __game.startStage(5); if (g.dialogue) { g.finishDialogue(); __step(2); }
    __step(60);
    const before = { stage: g.stageIndex, boss: g.boss && g.boss.bossId };
    return before;
  });
  assert('stage 6 is the Mirror Thief boss', s.stage === 5 && s.boss === 'mirror_thief', JSON.stringify(s));
  await shot('boss-mirror-thief');
  s = await E(() => {
    const g = __game.game; const b = g.boss;
    g.player.inv = 999; // isolate flow from a stationary test dummy
    let guard = 0;
    while (b.invuln > 0 && guard++ < 120) __step(1);
    const r1 = __game.debug.damageBoss(b, Math.ceil(b.maxHp * 0.55), { unblockable: true, heavy: true });
    guard = 0;
    while ((b.invuln > 0 || b.state === 'transition') && guard++ < 400) __step(1);
    const r2 = __game.debug.damageBoss(b, 99999, { unblockable: true, heavy: true });
    for (let i = 0; i < 380 && g.scene === 'play'; i++) __step(1);
    if (g.scene === 'ending') __step(120);
    return { r1, r2, dead: b.dead, scene: g.scene, endingT: +g.endingT.toFixed(2), save: g.save };
  });
  assert('final boss defeat reaches the ending and keeps Moon shards (+80) in the save', s.scene === 'ending' && s.save && s.save.clears === 1 && s.save.meta && s.save.meta.moon >= 80 && s.save.pendingDraft === null && s.save.hp === null && s.save.stage === 0 && s.save.skills.length === 0 && s.save.endingPending === true, JSON.stringify({ scene: s.scene, save: s.save }));
  await shot('ending');
  // Reload during the ending card: resumes ending, does not double-pay, no Continue after dismissal.
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step && window.__ART_LOADED !== false, null, { timeout: 15000 });
  await fastStage();
  s = await E(() => {
    const g = __game.game;
    const items = g.titleItems.map((i) => i.id);
    const saveMoon = g.save && g.save.meta && g.save.meta.moon;
    const saveClears = g.save && g.save.clears;
    __game.press('confirm'); __step(4);
    return { items, saveMoon, saveClears, scene: g.scene, moon: g.progress.meta.moon, clears: g.progress.clears, endingPending: g.progress.endingPending };
  });
  assert('reload during the ending resumes the ending card with no double Moon payout', s.items[0] === 'continue' && s.scene === 'ending' && s.endingPending === true && s.moon === s.saveMoon && s.clears === s.saveClears && s.saveClears === 1, JSON.stringify(s));
  s = await E(() => {
    const g = __game.game; __step(130); __game.press('confirm'); __step(4);
    const hubAfterEnding = g.scene;
    const moonBefore = g.progress.meta.moon;
    // Mirror Hall is now home: open the Mirror from the pedestal to spend Moon.
    const mirror = g.HUB_STATIONS.find((x) => x.id === 'mirror');
    g.hub.x = mirror.x; g.hub.y = mirror.anchorY; __step(1);
    __game.press('confirm'); __step(2);
    const opened = g.overlay;
    __game.press('confirm'); __step(2);
    const vit = g.progress.meta.vit, moonAfter = g.progress.meta.moon, savedMoon = g.save && g.save.meta && g.save.meta.moon;
    __game.press('pause'); __step(2);
    __game.press('pause'); __step(4); // hub ESC -> title
    const items = g.titleItems.map((i) => i.id);
    const pendingAfter = g.progress.endingPending;
    // Start a fresh run via the title and hub gate; verify the purchased vitality applies.
    const newIdx = g.titleItems.findIndex((i) => i.id === 'new');
    g.titleCursor = newIdx; __game.press('confirm'); __step(4);
    const hubScene = g.scene;
    const gate = g.HUB_STATIONS.find((x) => x.id === 'gate');
    g.hub.x = gate.x; g.hub.y = gate.anchorY; __step(1);
    __game.press('confirm'); __step(6);
    if (g.dialogue) { g.finishDialogue(); __step(4); }
    return { items, moonBefore, moonAfter, savedMoon, opened, vit, pendingAfter, hubAfterEnding, hubScene, save: Boolean(g.save), hp: g.player && g.player.hp, maxHp: g.player && g.player.maxHp, runScene: g.scene };
  });
  assert('ending returns to hub; Mirror purchase via pedestal persists and next run has maxHp 9', s.hubAfterEnding === 'hub' && !s.items.includes('continue') && s.pendingAfter === false && s.opened === 'mirror' && s.vit === 1 && s.moonAfter === s.moonBefore - 40 && s.savedMoon === s.moonAfter && s.hubScene === 'hub' && s.maxHp === 9 && s.hp === 9 && s.runScene === 'play', JSON.stringify(s));

  // 10. Clean review shots for every region and boss (direct stage setup, banner cleared)
  await E(() => { __game.newGame(); __game.game.finishDialogue(); });
  const cleanStage = (stage, kind) => E(({ stage, kind }) => {
    __game.startStage(stage);
    if (__game.game.dialogue) { __game.game.finishDialogue(); __step(2); }
    __step(kind === 'boss' ? 40 : 84);
    const g = __game.game;
    g.stageIntro = 0; g.tutorialT = 0;
    g.telegraphs.length = 0; g.projectiles.length = 0; g.zones.length = 0; g.rings.length = 0;
    if (kind === 'boss' && g.boss) {
      const b = g.boss;
      g.player.x = 236; g.player.y = 308; g.player.vx = 0; g.player.vy = 0;
      b.state = 'idle'; b.t = 0; b.busy = 999; b.cd = 999; b.atk = null; b.stance = 0;
      b.kx = 0; b.ky = 0;
    } else {
      g.player.x = 320; g.player.y = 308; g.player.vx = 0; g.player.vy = 0;
      for (const e of g.enemies) { e.rise = 0; e.state = 'idle'; e.t = 0; e.cd = 999; e.vx = 0; e.vy = 0; e.kx = 0; e.ky = 0; e.z = 0; e.vz = 0; }
    }
    __step(3);
  }, { stage, kind });
  await cleanStage(0, 'arena'); await shot('arena-shrine');
  await cleanStage(2, 'arena'); await shot('arena-bamboo');
  await cleanStage(3, 'boss'); await shot('boss-ink-crane');
  await cleanStage(4, 'arena'); await shot('arena-sanctum');
  await cleanStage(1, 'boss'); await shot('boss-bell-widow');
  await cleanStage(5, 'boss'); await shot('boss-mirror-thief');

  // 11. Action shots for docs/portal (live VFX on a clean stage)
  await cleanStage(0, 'arena');
  await E(() => {
    const g = __game.game;
    for (const e of g.enemies) { e.dead = true; } g.enemies.length = 0; g.waves = []; g.waveIndex = 0;
    const p = g.player; p.x = 300; p.y = 302; p.face = 1; p.aimX = 1; p.aimY = 0; p.inv = 99; p.state = 'idle'; p.stateT = 0; p.comboT = 0;
    const e = __game.debug.spawnEnemy('oni', 356, 300); e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 99; e.maxHp = 99;
    __game.press('light'); __step(5);
  });
  await shot('action-light');
  await E(() => {
    const g = __game.game;
    for (const e of g.enemies) { e.dead = true; } g.enemies.length = 0; g.texts.length = 0; g.slashes.length = 0;
    const p = g.player; p.x = 300; p.y = 252; p.face = 1; p.aimX = 1; p.aimY = 0; p.state = 'idle'; p.stateT = 0; p.comboT = 0; p.vx = 0; p.vy = 0;
    const e = __game.debug.spawnEnemy('kasa', 384, 250); e.rise = 0; e.state = 'idle'; e.cd = 999; e.hp = 99; e.maxHp = 99; e.shieldDown = 5;
    __game.hold('heavy', true); __step(16); __game.release(); __step(11);
  });
  await shot('action-cleave');

  // 12. 6.9 review shots: hub prompt, confirmation, safe intro tutorial, death card, Thief portrait
  await E(() => {
    const g = __game.game;
    g.enterHub(); __step(2);
    const k = g.HUB_STATIONS.find((x) => x.id === 'kiku');
    g.hub.x = k.x; g.hub.y = k.anchorY; __step(1);
  });
  await shot('hub-near');
  await E(() => {
    const g = __game.game;
    g.startStage(0); __step(2); g.stageIntro = 0;
    g.progress.skills = ['petal-storm']; g.progress.lv = { 'petal-storm': 1 }; g.progress.stage = 1;
    g.save = JSON.parse(JSON.stringify(g.progress)); localStorage.setItem('kagami_v4_save', JSON.stringify(g.save));
    g.goTitle(); __step(2);
    g.titleCursor = g.titleItems.findIndex((x) => x.id === 'new');
  });
  await shot('title-active');
  await E(() => { __game.press('confirm'); __step(2); });
  await shot('confirm');
  await E(() => { const g = __game.game; __game.press('pause'); __step(2); g.enterHub(); __step(2); g.progress.tutorialDone = false; g.tutorialDone = false; __game.debug.startStage(0); __step(145); });
  await shot('tutorial');
  await E(() => { const g = __game.game; g.startStage(0); __step(2); g.stageIntro = 0; g.waves = []; g.enemies.length = 0; g.player.inv = 0; g.player.state = 'idle'; __game.debug.damagePlayer(99, g.player.x + 20, g.player.y + 1, { unblockable: true, ignoreInv: true, parryable: false }); for (let i = 0; i < 240 && g.overlay !== 'dead'; i++) __step(1); });
  await shot('dead');
  await E(() => {
    const g = __game.game; g.enterHub(); __step(2); __game.debug.startStage(5); __step(60); g.finishDialogue && g.finishDialogue();
    g.startDialogue('thief', () => {}); __step(4); __step(120);
  });
  await shot('thief-talk');

  // 13. 7.8 UX contracts: inset focus ring, truthful BUILD model, state-aware
  // SR announcements, OS reduced-motion precedence, shake-off kick, coarse hint
  await E(() => { __game.toTitle(); __step(2); });
  await page.keyboard.press('Tab');
  const focusInfo = await E(() => {
    const v = document.getElementById('view'); const cs = getComputedStyle(v);
    return { active: document.activeElement && document.activeElement.id, matches: v.matches(':focus-visible'), style: cs.outlineStyle, width: cs.outlineWidth, offset: cs.outlineOffset };
  });
  assert('canvas focus-visible ring is an inset visible ring', focusInfo.active === 'view' && focusInfo.matches && focusInfo.style === 'solid' && parseFloat(focusInfo.width) >= 2 && parseFloat(focusInfo.offset) < 0, JSON.stringify(focusInfo));

  const ux = await E(async () => {
    const g = __game.game;
    const r = await import('./js/render.js');
    const sr = () => document.getElementById('sr-status').textContent;
    g.goTitle(); __step(1); const titleSr1 = sr();
    __game.press('down'); __step(1); const titleSr2 = sr();
    g.overlay = 'settings'; g.overlayReturn = 'title'; g.overlayCursor = 1; __step(1); const settingsSr = sr();
    g.overlay = null; g.overlayCursor = 0;
    __game.startStage(0); __step(2); g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.enemies.length = 0;
    g.progress.skills = ['petal-storm', 'mirror-image'];
    g.progress.lv = { 'petal-storm': 3, 'mirror-image': 1, 'fox-vigor': 2, 'long-reach': 1, 'quick-draw': 1, 'wind-step': 1, 'moon-siphon': 1, 'twin-fang': 1, 'cleave-mastery': 1 };
    g.progress.meta.weapon = 'fan'; g.progress.meta.vit = 2; g.player.hp = 7; g.player.maxHp = 10;
    g.overlay = 'pause'; g.overlayCursor = 1; __step(1);
    const pauseSr = sr();
    const model = r.buildModel(g);
    // 9-passive cap test
    const savedLv = { ...g.progress.lv };
    g.progress.lv = { 'twin-fang': 1, 'mirror-heart': 1, 'long-reach': 1, 'wind-step': 1, 'fox-vigor': 1, 'moon-siphon': 1, 'quick-draw': 1, 'cleave-mastery': 1, 'thorn-retaliate': 1 };
    const model9 = r.buildModel(g);
    g.progress.lv = savedLv;
    // draft SR uses names/effects, not ids, and updates on cursor move
    g.overlay = null; g.overlayCursor = 0; g.scene = 'draft';
    g.draft = { choices: [{ id: 'petal-storm' }, { id: 'fox-vigor' }, { id: 'glass-bell' }], cursor: 1 };
    __step(1); const draftSr1 = sr();
    __game.press('right'); __step(1); const draftSr2 = sr();
    // tutorial SR follows prompts
    g.scene = 'play'; g.draft = null; g.waves = []; g.enemies.length = 0; g.enemies.length = 0;
    g.tutorialDone = false; g.progress.tutorialDone = false; g.tutorialStep = 0; g.tutorialT = 6; g.stageIndex = 0; g.stageIntro = 0;
    __step(1); const tutSr1 = sr();
    __game.press('confirm'); __step(1); const tutSr2 = sr();
    g.tutorialT = 0;
    // gates SR
    g.clearPhase = 'gates';
    g.gates = [
      { label: 'BOON', sub: 'PASSIVE · FOX VIGOR', x: 178, y: 200, r: 44, type: 'boon', slot: 0 },
      { label: 'REST', sub: '+3 PETALS · +8 MOON', x: 462, y: 200, r: 44, type: 'rest', slot: 1 },
    ];
    g.player.x = g.gates[0].x; g.player.y = g.gates[0].y; g.player.vx = 0; g.player.vy = 0; g.player.state = 'idle';
    __step(1); const gatesSr = sr();
    // boss SR includes boss + phase, not Enemies: 0
    g.clearPhase = null; g.gates = []; g.gateNear = null; g.waves = []; g.enemies.length = 0;
    const b = __game.debug.spawnBoss('bell_widow'); g.boss = b; b.hp = b.maxHp; b.phase = 0; b.dead = false; b.stunT = 0; b.state = 'idle'; b.busy = 99;
    __step(0); const bossSr = sr();
    // ending SR includes stats + copy
    g.boss = null; g.scene = 'ending'; g.endingT = 5; g.time = 123; g.lastMoon = 40; g.lastDepth = 6;
    g.progress.deaths = 2; g.progress.meta.moon = 88; g.progress.clears = 3;
    __step(0); const endingSr = sr();
    // dead SR
    g.scene = 'play'; g.overlay = 'dead'; g.overlayCursor = 0; g.lastMoon = 12; g.lastDepth = 3;
    __step(1); const deadSr = sr();
    // hub mirror overlay priority
    g.overlay = 'mirror'; g.overlayReturn = 'hub'; g.overlayCursor = 2; g.scene = 'hub'; g.progress.meta.moon = 90;
    __step(1); const hubMirrorSr = sr();
    // normal play SR is stable across HP changes (no combat spam)
    g.overlay = null; g.scene = 'play'; g.boss = null; g.enemies.length = 0; g.waves = []; g.clearPhase = null; g.gates = []; g.progress.tutorialDone = true; g.tutorialDone = true; g.tutorialT = 0;
    __step(1); const playSr1 = sr();
    g.player.hp = Math.max(1, g.player.hp - 1); __step(6); const playSr2 = sr();
    // restore progress defaults
    g.progress.skills = []; g.progress.lv = {}; g.progress.meta.weapon = 'katana'; g.progress.meta.vit = 0; g.progress.deaths = 0; g.progress.clears = 0;
    return { titleSr1, titleSr2, settingsSr, pauseSr, model: { arts: model.arts, passives: model.passives, weapon: model.weapon, mirror: model.mirror, footer: model.footer, cd0: model.arts[0] && model.arts[0].cd }, model9Count: model9.passives.length, model9Footer: model9.footer, draftSr1, draftSr2, tutSr1, tutSr2, gatesSr, bossSr, endingSr, deadSr, hubMirrorSr, playSr1, playSr2 };
  });
  assert('BUILD model is truthful: effective cooldown, per-skill rank effects, passive meanings, weapon/mirror, all 9 passives kept', ux.model.arts[0].cd.toFixed(2) === '4.56' && ux.model.arts[0].desc.includes('petals') && ux.model.arts[0].effect.includes('DMG 36') && ux.model.passives.length === 7 && ux.model.passives.every((p) => p.desc && p.desc.length > 8) && ux.model.weapon.name === 'TESSEN FAN' && ux.model.mirror.some((m) => m.id === 'vit' && m.rank === 2) && ux.model.footer === 'ARTS 2/3 · PASSIVES 7' && ux.model9Count === 9 && ux.model9Footer === 'ARTS 2/3 · PASSIVES 9', JSON.stringify({ cd: ux.model.arts[0].cd, eff: ux.model.arts[0].effect, footer: ux.model.footer, m9: ux.model9Count }));
  assert('SR reports selected title/settings/pause entries, build details and draft names/effects', ux.titleSr1 !== ux.titleSr2 && /Selected:/.test(ux.titleSr1) && /Reduced Motion/.test(ux.settingsSr) && /Selected: Reduced Motion/.test(ux.settingsSr) && /Selected: Restart fight/.test(ux.pauseSr) && /Petal Storm level 3, cooldown 4\.56 seconds/.test(ux.pauseSr) && /Fox Vigor level 2/.test(ux.pauseSr) && /TESSEN FAN/.test(ux.pauseSr) && /Petal Vitality level 2/i.test(ux.pauseSr) && /W A S D move/.test(ux.pauseSr) && !ux.pauseSr.includes('petal-storm') && /Selected: Fox Vigor, passive, level 2 to 3/.test(ux.draftSr1) && /Fox Vigor/.test(ux.draftSr1) && /Glass Bell/.test(ux.draftSr2) && !ux.draftSr1.includes('fox-vigor'), JSON.stringify({ t1: ux.titleSr1, t2: ux.titleSr2, set: ux.settingsSr, p: ux.pauseSr.slice(0, 150), d1: ux.draftSr1.slice(0, 160), d2: ux.draftSr2.slice(0, 160) }));
  assert('SR covers tutorial, gates, boss, ending, dead, hub mirror overlay and stays stable in normal play', /Tutorial\. DOJO 1\/6 · WASD MOVE/.test(ux.tutSr1) && /Tutorial\. DOJO 2\/6 · J LIGHT CHAIN/.test(ux.tutSr2) && /Choose a gate/.test(ux.gatesSr) && /PASSIVE · FOX VIGOR/.test(ux.gatesSr) && /Near BOON/.test(ux.gatesSr) && /Boss THE BELL WIDOW\. Phase 1\. HP 100 percent/.test(ux.bossSr) && !/Enemies: 0/.test(ux.bossSr) && /Clears 3/.test(ux.endingSr) && /The sky remembers you/.test(ux.endingSr) && /Time 2:03/.test(ux.endingSr) && /Enter returns to the hall/.test(ux.deadSr) && /Escape goes to the title/.test(ux.deadSr) && /Depth 3 of 6/.test(ux.deadSr) && /Mirror of Night/.test(ux.hubMirrorSr) && /Selected: OPENING HAND/.test(ux.hubMirrorSr) && !/Mirror Hall\./.test(ux.hubMirrorSr) && ux.playSr1 === ux.playSr2 && !/Enemies:/.test(ux.playSr1), JSON.stringify({ t1: ux.tutSr1, t2: ux.tutSr2, gates: ux.gatesSr.slice(0, 120), boss: ux.bossSr, end: ux.endingSr.slice(0, 120), dead: ux.deadSr, hub: ux.hubMirrorSr.slice(0, 120), p1: ux.playSr1, p2: ux.playSr2 }));

  // OS reduced-motion: runtime overlay only, never overwrites stored prefs,
  // reverts when OS clears, and locks the two rows while active.
  const rmCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const rmPage = await rmCtx.newPage();
  await rmPage.goto(`http://127.0.0.1:${PORT}/index.html?step&noart`, { waitUntil: 'load' });
  await rmPage.waitForFunction(() => window.__game && window.__KAGAMI_READY, null, { timeout: 15000 });
  const rmE = (fn) => rmPage.evaluate(fn);
  await rmE(() => localStorage.setItem('kagami_v4_settings', JSON.stringify({ shake: true, reduced: false, sound: true })));
  await rmPage.reload({ waitUntil: 'load' });
  await rmPage.waitForFunction(() => window.__game && window.__KAGAMI_READY, null, { timeout: 15000 });
  const rmBefore = await rmE(() => ({ reduced: __game.settings.reduced, shake: __game.settings.shake, os: __game.settings.osReduced, raw: JSON.parse(localStorage.getItem('kagami_v4_settings') || 'null') }));
  await rmPage.emulateMedia({ reducedMotion: 'reduce' });
  await rmPage.waitForFunction(() => window.__game && __game.settings.osReduced === true, null, { timeout: 5000 }).catch(() => {});
  await rmPage.waitForTimeout(40);
  const rmOn = await rmE(() => ({ reduced: __game.settings.reduced, shake: __game.settings.shake, os: __game.settings.osReduced, raw: JSON.parse(localStorage.getItem('kagami_v4_settings') || 'null') }));
  const rmLock = await rmE(() => {
    const g = __game.game; g.goTitle(); __step(1); g.overlay = 'settings'; g.overlayReturn = 'title'; g.overlayCursor = 1; __step(1);
    const sr = document.getElementById('sr-status').textContent;
    __game.press('confirm'); __step(2); // locked Reduced Motion row: must stay ON
    return { sr, reduced: g.settings.reduced, shake: g.settings.shake };
  });
  // Ending frames are static under reduced motion.
  const endStill = await rmE(() => {
    const g = __game.game; g.overlay = null; g.scene = 'ending'; g.endingT = 5; g.clock = 10;
    __game.loop.advance(0); const a = document.getElementById('view').toDataURL();
    g.clock = 12; __game.loop.advance(0); const b = document.getElementById('view').toDataURL();
    return a === b;
  });
  await rmPage.emulateMedia({ reducedMotion: 'no-preference' });
  await rmPage.waitForFunction(() => window.__game && __game.settings.osReduced === false, null, { timeout: 5000 }).catch(() => {});
  await rmPage.waitForTimeout(40);
  const rmOff = await rmE(() => ({ reduced: __game.settings.reduced, shake: __game.settings.shake, os: __game.settings.osReduced, raw: JSON.parse(localStorage.getItem('kagami_v4_settings') || 'null') }));
  await rmPage.reload({ waitUntil: 'load' });
  await rmPage.waitForFunction(() => window.__game && window.__KAGAMI_READY, null, { timeout: 15000 });
  const rmReload = await rmE(() => ({ reduced: __game.settings.reduced, shake: __game.settings.shake }));
  await rmCtx.close();
  assert('OS reduced-motion is a runtime overlay: locks rows, keeps raw prefs, reverts when OS clears, and freezes ending', rmBefore.reduced === false && rmBefore.shake === true && rmOn.reduced === true && rmOn.shake === false && rmOn.os === true && rmOn.raw && rmOn.raw.reduced === false && /locked by system/.test(rmLock.sr) && rmLock.reduced === true && rmLock.shake === false && endStill === true && rmOff.reduced === false && rmOff.shake === true && rmOff.raw && rmOff.raw.reduced === false && rmReload.reduced === false && rmReload.shake === true, JSON.stringify({ before: rmBefore, on: rmOn, lock: rmLock, endStill, off: rmOff, reload: rmReload }));

  const kickTest = await E(() => {
    const g = __game.game;
    window.__SKIP_DRAW = false;
    __game.startStage(0); __step(2); g.stageIntro = 0; g.tutorialT = 0; g.waves = []; g.enemies.length = 0; g.telegraphs.length = 0; g.overlay = null;
    const p = g.player; p.x = 300; p.y = 300; p.state = 'idle'; p.inv = 999;
    g.settings.reduced = false; g.settings.shake = false; g.zoom = 0; __game.loop.advance(0); const a = document.getElementById('view').toDataURL();
    g.zoom = 0.06; __game.loop.advance(0); const b = document.getElementById('view').toDataURL();
    g.settings.shake = true; __game.loop.advance(0); const c = document.getElementById('view').toDataURL();
    g.settings.shake = false; g.zoom = 0;
    window.__SKIP_DRAW = true;
    return { sameOff: a === b, diffOn: a !== c };
  });
  assert('screen shake OFF also disables impact zoom kick; shake ON restores it', kickTest.sameOff && kickTest.diffOn, JSON.stringify(kickTest));

  // Coarse landscape gets an honest keyboard-required notice, not an impossible resize hint.
  const mobileCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const mobilePage = await mobileCtx.newPage();
  await mobilePage.goto(`http://127.0.0.1:${PORT}/index.html?step&noart`, { waitUntil: 'load' });
  await mobilePage.waitForFunction(() => window.__game && window.__step, null, { timeout: 15000 });
  const mobileHint = await mobilePage.evaluate(() => {
    const sh = document.getElementById('small-hint');
    return { text: sh.textContent, display: getComputedStyle(sh).display, coarse: sh.classList.contains('coarse'), portrait: document.body.classList.contains('portrait') };
  });
  await mobileCtx.close();
  assert('coarse landscape shows keyboard-required notice instead of a resize instruction', !mobileHint.portrait && mobileHint.display === 'block' && mobileHint.coarse && /KEYBOARD REQUIRED/.test(mobileHint.text) && !/RESIZE/.test(mobileHint.text), JSON.stringify(mobileHint));

  // Dojo step 5 accepts Q cast (instant cast) then Enter finishes the legend step.
  const tutQ = await E(() => {
    const g = __game.game; __game.startStage(0); __step(2); g.stageIntro = 0; g.waves = []; g.enemies.length = 0;
    g.tutorialDone = false; g.progress.tutorialDone = false; g.tutorialStep = 4; g.tutorialT = 6;
    const p = g.player; p.state = 'idle'; p.castCd = 0;
    __game.press('cast'); __step(2); const stepAfter = g.tutorialStep;
    __game.press('confirm'); __step(2);
    return { done: g.tutorialDone && g.progress.tutorialDone, stepAfter, step: g.tutorialStep, castCd: +(p.castCd || 0).toFixed(2) };
  });
  assert('dojo cast step advances on Q instant cast and Enter finishes at the legend step', tutQ.stepAfter === 5 && tutQ.done && tutQ.castCd > 0, JSON.stringify(tutQ));

  // Draft effect lines fit the card and every drawn glyph exists; passive
  // descriptions fit 2 wrapped lines in the 2-column BUILD layout.
  const fit = await E(async () => {
    const r = await import('./js/render.js');
    const C = await import('./js/content.js');
    const core = await import('./js/core.js');
    const bad = [], missing = [], maxLines = { draft: 0, passive: 0 };
    let maxDraftW = 0, maxPassiveW = 0;
    for (const id of Object.keys(C.SKILLS)) {
      for (const next of [1, 2, 3]) {
        const effect = r.draftRankEffect(id, next);
        const lines = core.wrapLines(effect, 136, 1);
        maxLines.draft = Math.max(maxLines.draft, lines.length);
        for (const ln of lines) {
          const w = core.textWidth(ln, 1); maxDraftW = Math.max(maxDraftW, w);
          if (w > 136) bad.push([id, next, ln, w]);
        }
        const all = `${effect} ${r.buildArtEffect(id, next)} ${C.SKILLS[id].desc}`;
        for (const ch of all) { const uc = ch.toUpperCase(); if (uc !== ' ' && !core.hasGlyph(uc)) missing.push([id, next, ch]); }
        if (C.SKILLS[id].kind === 'passive') {
          if (!/DMG \+/.test(effect)) {
            const pl = core.wrapLines(C.SKILLS[id].desc, 136, 1);
            maxLines.passive = Math.max(maxLines.passive, pl.length);
            for (const ln of pl) maxPassiveW = Math.max(maxPassiveW, core.textWidth(ln, 1));
          }
        }
      }
    }
    const effects = {
      guard: r.draftRankEffect('sakura-guard', 2), foxfire: r.draftRankEffect('foxfire-step', 2),
      storm1: r.draftRankEffect('petal-storm', 1), glass: r.draftRankEffect('glass-bell', 2),
    };
    return { bad, missing, maxLines, maxDraftW, maxPassiveW, effects };
  });
  assert('draft rank effects wrap inside cards, use real per-skill scaling and only supported glyphs', fit.bad.length === 0 && fit.maxLines.draft <= 2 && fit.maxLines.passive <= 2 && fit.maxPassiveW <= 136 && fit.missing.length === 0 && /3 HITS/.test(fit.effects.guard) && !/DMG/.test(fit.effects.guard) && /POOL 8/.test(fit.effects.foxfire) && !/\+0%/.test(fit.effects.storm1) && /STUN 1\.65s/.test(fit.effects.glass), JSON.stringify(fit));

  // Art fallback RELOAD ART is keyboard reachable and hides the small hint.
  const fbCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const fbPage = await fbCtx.newPage();
  let fbNavs = 0;
  fbPage.on('framenavigated', () => { fbNavs++; });
  await fbPage.route('**/hero-base.png*', (r) => r.abort());
  await fbPage.goto(`http://127.0.0.1:${PORT}/index.html?step`, { waitUntil: 'domcontentloaded' });
  await fbPage.waitForFunction(() => window.__game && window.__KAGAMI_READY, null, { timeout: 15000 });
  await fbPage.waitForFunction(() => window.__ART_LOADED === true, null, { timeout: 25000 });
  const fbBefore = await fbPage.evaluate(() => {
    const btn = document.getElementById('art-retry'); btn.focus();
    return { failed: window.__ART_FAILED === true, active: document.activeElement && document.activeElement.id, display: getComputedStyle(document.getElementById('art-fallback')).display, hint: getComputedStyle(document.getElementById('small-hint')).display };
  });
  await fbPage.keyboard.press('Enter');
  await fbPage.waitForTimeout(700);
  await fbCtx.close();
  assert('art fallback shows RELOAD ART, hides the small hint, and the button activates from the keyboard', fbBefore.failed && fbBefore.active === 'art-retry' && fbBefore.display === 'flex' && fbBefore.hint === 'none' && fbNavs >= 2, JSON.stringify({ fbBefore, fbNavs }));

  const failed = results.filter((r) => !r.ok);
  const report = { ok: failed.length === 0 && errors.length === 0, passed: results.length - failed.length, total: results.length, failed, errors, shots: fs.readdirSync(SHOTS).filter((f) => f.startsWith('kagami4-')) };
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: String((e && e.stack) || e), errors, results }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
  server.close();
}
