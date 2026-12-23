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
const { chromium } = require('/Users/ruivo/Projects/lumen-harness/node_modules/playwright-core');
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

const browser = await chromium.launch({
  executablePath: `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + ((e && e.message) || String(e))));

const results = [];
const assert = (name, cond, detail = '') => { results.push({ name, ok: Boolean(cond), detail: detail || '' }); };
const E = (fn, arg) => page.evaluate(fn, arg);
const shot = async (name) => {
  const file = path.join(SHOTS, `kagami4-${name}.png`);
  await page.screenshot({ path: file });
  return file;
};
const boot = async () => {
  await page.goto(`http://127.0.0.1:${PORT}/index.html?step`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step, null, { timeout: 15000 });
};

try {
  await boot();
  await E(() => { localStorage.clear(); });

  // 1. Title
  let s = await E(() => ({ scene: __game.scene, items: __game.titleItems.map((i) => i.id), w: document.querySelector('canvas').width, h: document.querySelector('canvas').height }));
  assert('title boots', s.scene === 'title' && s.w === 640 && s.h === 360, JSON.stringify(s));
  assert('title menu is New Game + Settings', s.items.join(',') === 'new,settings', s.items.join(','));
  await shot('title');

  // 2. New game -> cold open (7 lines? content: 4 lines) via real input
  await E(() => {
    const g = __game.game;
    __game.press('confirm'); __step(2);
    // Finish typing the first line so the capture reads clearly.
    __step(38);
  });
  s = await E(() => ({ scene: __game.scene, dlg: __game.game.dialogue && __game.game.dialogue.id, lines: __game.game.dialogue && __game.game.dialogue.lines.length }));
  assert('new game opens cold_open', s.scene === 'dialogue' && s.dlg === 'cold_open' && s.lines === 4, JSON.stringify(s));
  await shot('cold-open');
  s = await E(() => {
    const g = __game.game;
    let guard = 0;
    while (g.scene === 'dialogue' && guard++ < 30) { __game.press('confirm'); __step(4); }
    __step(80);
    return {
      scene: g.scene, stage: g.stageIndex, kind: g.kind, room: g.roomId,
      enemies: g.enemies.filter((e) => !e.dead).length,
      p: g.player && { hp: g.player.hp, x: Math.round(g.player.x), y: Math.round(g.player.y) },
    };
  });
  assert('cold open advances into first arena', s.scene === 'play' && s.stage === 0 && s.kind === 'arena' && s.enemies >= 4, JSON.stringify(s));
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
    p.bloom = 100; __game.press('bloom'); __step(2); out.bloom = { t: +p.bloomT.toFixed(2), b: p.bloom }; __step(24);
    // Parry a live Ink Rat attack: press guard late in its wind-up.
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

  // 4. Arena clear -> draft -> pick -> boss stage
  s = await E(() => {
    const g = __game.game;
    __game.startStage(0); __step(3);
    for (let i = 0; i < 700 && g.scene === 'play'; i++) {
      for (const e of g.enemies) if (!e.dead) __game.debug.damageEnemy(e, 99, { heavy: true, poise: 0, dirX: 1 });
      __step(1);
    }
    return { scene: g.scene, draft: g.draft && g.draft.choices.map((c) => c.id), stage: g.stageIndex };
  });
  assert('clearing the arena opens a 3-card skill draft', s.scene === 'draft' && s.draft && s.draft.length === 3, JSON.stringify(s));
  await shot('draft');
  s = await E(() => {
    const g = __game.game;
    const picked = g.draft.choices[0].id;
    __game.press('skill1'); __step(3);
    return { picked, scene: g.scene, stage: g.stageIndex, kind: g.kind, boss: g.boss && g.boss.bossId, skills: [...g.progress.skills], lv: { ...g.progress.lv } };
  });
  assert('picking a card starts the Bell Widow boss', s.scene === 'play' && s.stage === 1 && s.kind === 'boss' && s.boss === 'bell_widow' && (s.skills.includes(s.picked) || s.lv[s.picked] > 0), JSON.stringify(s));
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
    for (let i = 0; i < 320 && g.scene === 'play'; i++) __step(1);
    return { mid, after, dead: b.dead, scene: g.scene, draft: g.draft && g.draft.choices.map((c) => c.id) };
  });
  assert('boss enters a telegraphed phase 2 transition', s.mid.state === 'transition' && s.after.phase === 1 && s.after.state === 'idle', JSON.stringify({ mid: s.mid, after: s.after }));
  assert('boss defeat returns to a reward draft', s.dead && s.scene === 'draft' && s.draft && s.draft.length === 3, JSON.stringify({ dead: s.dead, scene: s.scene, draft: s.draft }));
  s = await E(() => {
    const g = __game.game; __game.press('skill1'); __step(3);
    return { scene: g.scene, stage: g.stageIndex, kind: g.kind, region: g.region.id, skills: [...g.progress.skills], lv: { ...g.progress.lv } };
  });
  assert('draft advances to the Bamboo Sea arena', s.scene === 'play' && s.stage === 2 && s.kind === 'arena' && s.region === 'bamboo' && (s.skills.length > 0 || Object.keys(s.lv).length > 0), JSON.stringify(s));

  // 6. Death -> dead overlay -> retry keeps skills and refills petals
  s = await E(() => {
    const g = __game.game;
    __step(60);
    const before = { stage: g.progress.stage, skills: [...g.progress.skills], lv: { ...g.progress.lv }, hp: g.player.hp };
    g.player.hp = 1;
    const e = __game.debug.spawnEnemy('oni', Math.max(90, Math.min(540, g.player.x - 80)), g.player.y); e.rise = 0; e.state = 'chase'; e.cd = 0.01;
    let guard = 0;
    while (!g.player.dead && guard++ < 700) __step(1);
    for (let i = 0; i < 90 && g.overlay !== 'dead'; i++) __step(1);
    const overlay = g.overlay;
    __game.press('confirm'); __step(4);
    return { before, overlay, after: { scene: g.scene, overlay: g.overlay, hp: g.player && g.player.hp, stage: g.stageIndex, skills: [...g.progress.skills], lv: { ...g.progress.lv } } };
  });
  assert('death shows the retry card', s.overlay === 'dead', JSON.stringify({ overlay: s.overlay }));
  assert('retry restarts the same fight with skills kept and full petals', s.after.scene === 'play' && s.after.overlay === null && s.after.hp === 8 && s.after.stage === s.before.stage && JSON.stringify(s.after.skills) === JSON.stringify(s.before.skills), JSON.stringify(s));

  // 7. Reload -> Continue resumes the saved stage with build intact
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__step, null, { timeout: 15000 });
  s = await E(() => {
    const g = __game.game; const items = g.titleItems.map((i) => i.id);
    __game.press('confirm'); __step(3);
    return { items, scene: g.scene, stage: g.stageIndex, skillCount: g.progress.skills.length, lvCount: Object.keys(g.progress.lv).length, savedStage: g.save && g.save.stage };
  });
  assert('reload offers Continue and resumes the saved stage', s.items[0] === 'continue' && s.scene === 'play' && s.stage === 2 && s.skillCount + s.lvCount > 0, JSON.stringify(s));
  await E(() => { __step(50); });

  // 8. Dialogue budget: exactly two conversation trees
  const dlg = await E(async () => { const m = await import('./js/content.js?qa=1'); return { keys: Object.keys(m.DIALOGUE), regions: m.REGIONS.length, skills: Object.keys(m.SKILLS).length, bosses: Object.keys(m.BOSSES).length }; });
  assert('story budget is exactly two conversations', dlg.keys.length === 2 && dlg.keys.includes('cold_open') && dlg.keys.includes('thief'), JSON.stringify(dlg.keys));
  assert('content scope: 3 regions, 3 bosses, 12 skills', dlg.regions === 3 && dlg.bosses === 3 && dlg.skills === 12, JSON.stringify(dlg));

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
  assert('final boss defeat reaches the ending', s.scene === 'ending' && s.save === null, JSON.stringify(s));
  await shot('ending');
  s = await E(() => {
    const g = __game.game; __step(60);
    __game.press('confirm'); __step(3);
    return { scene: g.scene, items: g.titleItems.map((i) => i.id), save: Boolean(g.save) };
  });
  assert('ending returns to a clean title', s.scene === 'title' && s.items.join(',') === 'new,settings' && !s.save, JSON.stringify(s));

  // 10. Review shots for the remaining regions and bosses (direct stage setup)
  await E(() => { __game.newGame(); __game.game.finishDialogue(); });
  await E(() => { __game.startStage(2); __step(75); }); await shot('arena-bamboo');
  await E(() => { __game.startStage(3); __step(70); }); await shot('boss-ink-crane');
  await E(() => { __game.startStage(4); __step(75); }); await shot('arena-sanctum');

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
