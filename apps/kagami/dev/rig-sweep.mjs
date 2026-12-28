// KAGAMI 9.0 rig v2 headless sweep: every actor × clip × 8 dirs × variants,
// blank-frame detection, exception/console-error capture, cache + bench check.
// usage: node apps/kagami/dev/rig-sweep.mjs [baseUrl]
import { chromium } from '/Users/ruivo/Projects/lumen-harness/node_modules/playwright-core/index.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8791';
const browser = await chromium.launch({
  executablePath: '/Users/ruivo/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
});
const page = await browser.newPage({ viewport: { width: 700, height: 420 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.goto(base + '/apps/kagami/dev/rig-lab.html?shot=roster', { waitUntil: 'load' });
await page.waitForTimeout(120);
const res = await page.evaluate(async () => {
  const rig = await import('/apps/kagami/js/rig.js?v=' + Date.now());
  const { drawActor, rigCacheInfo, RIG_KINDS } = rig;
  const cv = document.createElement('canvas'); cv.width = 460; cv.height = 340;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];
  const YOKAI = ['rise', 'chase', 'windup', 'strike', 'recover', 'stun', 'dead'];
  const BOSS = ['intro', 'idle', 'tell', 'strike', 'recover', 'phaseShift', 'break', 'dead', 'tell_1', 'tell_2', 'tell_3', 'tell_4', 'strike_1', 'strike_2', 'strike_3', 'strike_4'];
  const clipsOf = k => k === 'hina' ? rig.RIG_CLIPS.hina : k === 'thief' ? rig.RIG_CLIPS.thief : k === 'kasa' ? rig.RIG_CLIPS.kasa : (k === 'bell_widow' || k === 'ink_crane') ? BOSS : YOKAI;
  const LOOPS = new Set(['idle', 'run', 'charge', 'chase', 'counter', 'shield', 'guard']);
  let draws = 0, blank = 0, softBlank = 0, exceptions = 0;
  const exList = [], blankList = [];
  const check = (kind, clip, over) => {
    const pose = Object.assign({ clip, t: 0.1, dur: 0.4, dirX: 1, dirY: 0, form: 0, weapon: 0, elite: false, enraged: false, phase: 0, moveId: 0, stateT: 0.15, stateDur: 0.5, hitFlash: 0, alpha: 1, scale: 1, time: 0.5, seed: 1, _lab: false }, over);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    try { drawActor(ctx, kind, 230, 250, pose); } catch (e) { exceptions++; if (exList.length < 8) exList.push(kind + ':' + clip + ' ' + e.message); return; }
    draws++;
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0, c1 = -1, c2 = -1, mult = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 24) { n++; const c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; if (c1 < 0) c1 = c; else if (c2 < 0 && c !== c1) c2 = c; else if (c2 >= 0 && c !== c1 && c !== c2) mult = 1; }
    }
    if (n < 60 || mult === 0) { blank++; if (blankList.length < 8) blankList.push(kind + ':' + clip + ' n=' + n + ' t=' + pose.t + ' dir=' + pose.dirX + ',' + pose.dirY); }
    if (n < 160) softBlank++;
  };
  for (const kind of RIG_KINDS) {
    const clips = clipsOf(kind);
    const isHuman = kind === 'hina' || kind === 'thief', isBoss = kind === 'bell_widow' || kind === 'ink_crane';
    for (const clip of clips) {
      const isLoop = LOOPS.has(clip);
      const times = isLoop ? [0.05, 0.3, 0.55, 0.85] : clip === 'dead' ? [0.0, 0.2, 0.4, 0.6, 0.82] : [0.0, 0.25, 0.5, 0.75, 0.999];
      const clipDur = clip === 'dead' ? 1.0 : (clip === 'break' ? 1.5 : (clip === 'phaseShift' ? 1.2 : 0.5));
      const weapons = kind === 'hina' ? [0, 1, 2] : [0];
      const forms = isHuman ? [0, 1] : [0];
      for (const w of weapons) for (const form of forms) for (const dir of DIRS) for (const t of times) {
        const base = { weapon: w, form, dirX: dir[0], dirY: dir[1], stateT: t * clipDur, stateDur: clipDur };
        check(kind, clip, base);
        if (isHuman) check(kind, clip, Object.assign({}, base, { elite: (t === 0.5), hitFlash: 0.4 }));
        if (kind === 'thief' || kind === 'bell_widow' || kind === 'ink_crane') {
          check(kind, clip, Object.assign({}, base, { phase: 1, enraged: true, moveId: 2, elite: false }));
        }
        if (!isHuman && !isBoss) check(kind, clip, Object.assign({}, base, { elite: true }));
        if (!isHuman && kind !== 'bell_widow' && kind !== 'ink_crane' && kind === 'kasa' && t === 0.3) check(kind, clip, Object.assign({}, base, { elite: true, dirX: 0, dirY: -1 }));
      }
    }
    // hitFlash recoil / scale / alpha smoke on idle
    for (const hf of [0, 0.35, 0.65, 1]) check(kind, clips.includes('idle') ? 'idle' : 'chase', { hitFlash: hf, dirX: 1, dirY: 0, t: 0.2 });
    check(kind, clips.includes('idle') ? 'idle' : 'chase', { scale: 1.15, alpha: 0.5, dirX: -0.6, dirY: 0.5, t: 0.25 });
  }
  const cache = rigCacheInfo();
  return { draws, exceptions, exList, blank, blankList, softBlank, kinds: RIG_KINDS.length, cache };
});
// official bench shot
const bp = await browser.newPage({ viewport: { width: 1300, height: 780 }, deviceScaleFactor: 1 });
const benchLogs = [], benchErrors = [];
bp.on('console', m => { if (m.text().startsWith('BENCH')) benchLogs.push(m.text()); if (m.type() === 'error') benchErrors.push(m.text()); });
bp.on('pageerror', e => benchErrors.push(e.message));
await bp.goto(base + '/apps/kagami/dev/rig-lab.html?shot=bench', { waitUntil: 'load' });
await bp.waitForFunction(() => document.title === 'bench-done', null, { timeout: 60000 });
await bp.waitForTimeout(150);
const bench = await bp.evaluate(() => window.__bench);
await page.close(); await bp.close(); await browser.close();
const out = { sweep: res, bench, benchErrors, consoleErrors: errors };
console.log(JSON.stringify(out, null, 1));
const ok = res.exceptions === 0 && res.blank === 0 && errors.length === 0 && benchErrors.length === 0 && bench && bench.cachedMsPerFrame < 1.0 && bench.cache.size <= bench.cache.max;
console.log(ok ? 'SWEEP PASS' : 'SWEEP FAIL');
process.exit(ok ? 0 : 1);
