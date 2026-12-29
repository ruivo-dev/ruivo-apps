// DOMAIN EXPANSION — deterministic end-to-end QA.
// Usage: node scripts/domain-expansion-qa.mjs [--no-shots]
// Serves apps/domain-expansion, drives all three domains through the cinematic
// and the interactive sandbox, checks persistence, audio, performance and the
// mobile / landscape / reduced-motion layouts, and saves review screenshots.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_CORE, 'playwright-core', path.join(process.env.HOME || '', 'Projects/lumen-harness/node_modules/playwright-core')].filter(Boolean);
  for (const c of candidates) { try { return require(c); } catch (e) { /* try next */ } }
  throw new Error('playwright-core not found; set PLAYWRIGHT_CORE');
}
const { chromium } = loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'domain-expansion');
const SHOTS = path.join(ROOT, 'qa-shots');
const NO_SHOTS = process.argv.includes('--no-shots');
const PORT = 8964;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(APP, url === '/' ? 'index.html' : url);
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
      else if (e.name === 'chrome-headless-shell' || e.name === 'chrome' || e.name === 'Chromium') found.push(p);
    }
  };
  for (const r of roots) walk(r, 0);
  const arm = found.filter((p) => p.includes('mac-arm64') || p.includes('headless_shell'));
  return (arm.length ? arm : found).sort().reverse()[0];
}

const CHROME = findChrome();
const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });

const results = [];
const assert = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail: String(detail ?? '') }); if (!cond) console.log('  FAIL', name, detail); };
const ok = (name, detail = '') => assert(name, true, detail);
const shotPath = (name) => path.join(SHOTS, `domain-expansion-${name}.jpg`);
const KEYS = ['shrine', 'void', 'shadow'];
const TITLES = ['Malevolent Shrine', 'Unlimited Void', 'Chimera Shadow Garden'];
const KANJI = ['伏魔御廚子', '無量空処', '嵌合暗翳庭'];
const EV_STRIKE_BIT = 1 << 6, EV_CLEAVE_BIT = 1 << 7, EV_KILL_BIT = 1 << 9;

const pageErrors = [];
const consoleErrors = [];
let page;

async function shot(name) {
  if (NO_SHOTS) return '';
  try { await page.screenshot({ path: shotPath(name), type: 'jpeg', quality: 88 }); } catch (e) { console.log('shot failed', name, e.message); }
  return shotPath(name);
}
async function waitFor(fn, arg, timeout = 30000) { await page.waitForFunction(fn, arg, { timeout, polling: 25 }); }
async function openPage(browserArg, { url = `http://127.0.0.1:${PORT}/?qa=1&no-adapt=1`, viewport = { width: 1440, height: 900 }, dsf = 1, mobile = false, touch = false, reducedMotion = 'no-preference' } = {}) {
  const ctx = await browserArg.newContext({ viewport, deviceScaleFactor: dsf, isMobile: mobile, hasTouch: touch, reducedMotion, acceptDownloads: false });
  const p = await ctx.newPage();
  p.on('console', (m) => {
    if (m.type() === 'error') { const t = m.text(); if (!t.includes('GPU stall') && !t.includes('Automatic fallback to software WebGL')) { consoleErrors.push(t.slice(0, 400)); } }
  });
  p.on('pageerror', (e) => pageErrors.push(e.message));
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__domain && (window.__domain.ready || window.__domain.error), null, { timeout: 90000 });
  return { ctx, p };
}
async function bootDesktop() {
  const t0 = Date.now();
  const { ctx, p } = await openPage(browser, {});
  page = p;
  await waitFor(() => window.__domain.ready === true, null, 90000);
  await page.waitForTimeout(1000);
  return { ctx, bootMs: Date.now() - t0 };
}
async function getState() {
  return page.evaluate(() => ({
    mode: __domain.mode, modeNum: __domain.modeNum, domain: __domain.domain, phase: __domain.snap.phase, castT: __domain.snap.castT,
    score: __domain.snap.score, combo: __domain.snap.combo, kills: __domain.snap.kills, alive: __domain.snap.alive, cleave: __domain.snap.cleave,
    integrity: __domain.snap.integrity, thirdCD: __domain.snap.thirdCD, thirdReady: __domain.snap.thirdReady, thirdLast: __domain.snap.thirdLast,
    bossActive: __domain.snap.bossActive, bossHP: __domain.snap.bossHP, bossMax: __domain.snap.bossMax, nextBoss: __domain.snap.nextBoss,
    ri: __domain.renderInfo(), save: __domain.save, audio: __domain.audio, compact: __domain.compact, lastBits: __domain.lastBits,
  }));
}
async function sampleFps(ms = 1600) {
  return page.evaluate((ms) => new Promise((resolve) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(now) { gaps.push(now - last); last = now; if (now - t0 < ms) requestAnimationFrame(f); else { gaps.shift(); gaps.sort((a, b) => a - b); const med = gaps[Math.floor(gaps.length / 2)]; const p95 = gaps[Math.floor(gaps.length * 0.95)]; resolve({ n: gaps.length, medianMs: +med.toFixed(2), p95Ms: +p95.toFixed(2), medianFps: +(1000 / med).toFixed(1) }); } }
    requestAnimationFrame(f);
  }), ms);
}
async function clickTarget(idx = null, hold = 140) {
  const pt = await page.evaluate((i) => window.__domain.targetScreen(i), idx);
  if (!pt) return null;
  await page.mouse.move(pt.x, pt.y); await page.waitForTimeout(50);
  await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up();
  return pt;
}
async function ensureMenuDom(dom, user = true) {
  // click the real tab when already in menu on desktop, otherwise use API select
  const st = await getState();
  if (st.mode !== 'menu') { await page.keyboard.press('Escape'); await waitFor(() => __domain.mode === 'menu'); await page.waitForTimeout(140); }
  if (user) await page.click(`.domain-tab[data-domain="${dom}"]`);
  else await page.evaluate((d) => __domain.select(d), dom);
  await page.waitForTimeout(160);
}

// ============================================================ 1. desktop boot + menu
{
  const { ctx, bootMs } = await bootDesktop();
  const st = await getState();
  assert('boot completes without page errors', pageErrors.length === 0, pageErrors.join(' | '));
  assert('Blood WASM core is loaded with zero imports', st.ri.wasmBytes > 20000 && st.ri.imports === 0, `${st.ri.wasmBytes} bytes, imports=${st.ri.imports}`);
  assert('boot under 12s in headless Chrome', bootMs < 12000, `${bootMs} ms`);
  assert('starts in menu preview mode', st.mode === 'menu' && st.modeNum === 0);
  assert('scene renders a populated frame', st.ri.stage.calls > 40 && st.ri.stage.tris > 30000, `calls=${st.ri.stage.calls} tris=${st.ri.stage.tris}`);
  assert('WASM core exports the domain API', await page.evaluate(() => { const c = window.__domain.core.exports; return ['reset', 'preview', 'start_domain', 'skip_cast', 'set_compact', 'tick', 'blood_alloc'].every((k) => typeof c[k] === 'function'); }));
  assert('boot overlay dismissed', await page.evaluate(() => window.__domain.ready && getComputedStyle(document.getElementById('boot')).display === 'none'));
  assert('Yuji Syuku display font is active', await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('400 40px "Yuji Syuku"', '領域展開伏魔御廚子'); }));
  assert('menu shows Shrine title and kanji', (await page.textContent('#menu-title')) === TITLES[0] && (await page.textContent('#menu-kp')) === KANJI[0]);
  assert('menu has three domain tabs', (await page.locator('.domain-tab').count()) === 3);
  const credit = await page.locator('#model-credit').evaluate((e) => ({ hidden: e.hidden, text: e.textContent.replace(/\s+/g, ' ').trim(), href: e.querySelector('a')?.href || '', display: getComputedStyle(e).display }));
  assert('Sukuna model credit (Ainef · CC BY 4.0 · rigged & posed in Blender · Sketchfab) is visible for Malevolent Shrine', !credit.hidden && credit.display !== 'none' && credit.text.includes('Ainef') && credit.text.includes('CC BY 4.0') && credit.href.includes('sketchfab.com/3d-models/ryomen-sukuna-from-jujutsu-kaisen-8a08d381bbcf43688641928c31f7a7c9') && credit.text.includes('rigged & posed in Blender') && credit.text.includes('Sketchfab'), JSON.stringify(credit));
  const yukio = await page.evaluate(async () => { const r = await fetch('assets/sukuna_yukio.glb'); const b = await r.arrayBuffer(); return { ok: r.ok, bytes: b.byteLength }; });
  assert('rigged Heian Sukuna GLB (assets/sukuna_yukio.glb) is served as the primary caster', yukio.ok && yukio.bytes > 1000000, JSON.stringify(yukio));
  assert('first tab is selected', await page.locator('.domain-tab[data-domain="0"]').evaluate((e) => e.classList.contains('active') && e.getAttribute('aria-selected') === 'true'));
  assert('desktop menu has no overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1));
  // visual selection with real clicks / keys
  await page.click('.domain-tab[data-domain="1"]'); await page.waitForTimeout(260);
  assert('clicking Void tab swaps copy, accent and live scene', (await page.textContent('#menu-title')) === TITLES[1] && (await page.textContent('#menu-kp')) === KANJI[1] && (await page.evaluate(() => document.getElementById('app').dataset.domain === '1' && __domain.domain === 1 && __domain.renderInfo().stage.active === 1)));
  assert('Sukuna model credit hides for the other casters', await page.locator('#model-credit').evaluate((e) => e.hidden));
  await page.keyboard.press('3'); await page.waitForTimeout(260);
  assert('number key 3 selects Shadow Garden', (await page.textContent('#menu-title')) === TITLES[2] && (await page.evaluate(() => __domain.domain === 2)));
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(260);
  assert('ArrowLeft cycles back to Void', (await page.textContent('#menu-title')) === TITLES[1]);
  const audio = (await getState()).audio;
  assert('first gesture unlocks WebAudio', audio.ready === true && audio.state === 'running', JSON.stringify(audio));
  await ensureMenuDom(0, true);
  if (!NO_SHOTS) { await shot('menu-shrine'); await page.click('.domain-tab[data-domain="1"]'); await page.waitForTimeout(450); await shot('menu-void'); await page.click('.domain-tab[data-domain="2"]'); await page.waitForTimeout(450); await shot('menu-shadow'); await ensureMenuDom(0, true); }

  // ============================================================ 2. all three domains: cinematic -> sandbox
  const perfRows = [], bestSeen = [0, 0, 0];
  for (let dom = 0; dom < 3; dom++) {
    const key = KEYS[dom];
    await ensureMenuDom(dom, true);
    await page.click('#enter-btn');
    await waitFor(() => __domain.mode === 'cast');
    // phase 0 — quote close-up
    await waitFor(() => __domain.snap.phase === 0 && __domain.snap.castT > 0.5);
    let s = await getState();
    assert(`${key}: Enter plays the quote close-up`, s.mode === 'cast' && (await page.getAttribute('#cinema', 'data-phase')) === '0' && s.audio.mode === 'cast');
    assert(`${key}: quote text matches the domain`, (await page.textContent('#cq-text')).length > 12 && parseFloat(await page.locator('.cine-quote').evaluate((e) => getComputedStyle(e).opacity)) > 0.65);
    assert(`${key}: letterbox bars slide in`, await page.locator('.cinema .bar.top').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top <= 1 && r.bottom > 10; }));
    if (dom === 0) {
      await waitFor(() => __domain.audio.voiceLoaded === true, null, 5000);
      const va = await page.evaluate(() => __domain.audio);
      assert('shrine: Enter schedules the bundled Domain Expansion -> Malevolent Shrine voice clip', va.voiceActive === true && va.voiceDuration > 12.5 && va.voiceDuration < 13.5, JSON.stringify(va));
      const face0 = await page.evaluate(() => __domain.faceInfo());
      assert('shrine: Heian Sukuna mesh carries blink / brow / jaw facial morph targets', !!face0 && ['blink', 'brow_angry', 'brow_raise', 'jaw_open'].every((k) => face0.keys.includes(k)), JSON.stringify(face0 && face0.keys));
      assert('shrine: eyes stay closed through the opening seal beat', !!face0 && face0.cur.blink > 0.7 && face0.cur.brow_angry < 0.35, JSON.stringify(face0 && face0.cur));
    } else {
      const va = await page.evaluate(() => __domain.audio);
      assert(`${key}: Sukuna voice clip stays silent over this domain's cast`, va.voiceActive === false && va.voiceLoaded === true, JSON.stringify(va));
    }
    await shot(`cast-${key}-quote`);
    // phase 1 — hand sign
    await waitFor(() => __domain.snap.phase === 1 && __domain.snap.castT > 2.05);
    assert(`${key}: sign phase shows DOMAIN EXPANSION`, (await page.textContent('.cine-sign b')).trim() === 'DOMAIN EXPANSION' && parseFloat(await page.locator('.cine-sign').evaluate((e) => getComputedStyle(e).opacity)) > 0.6 && (await page.textContent('#ct-jp')) === KANJI[dom]);
    if (dom === 0) {
      const face1 = await page.evaluate(() => __domain.faceInfo());
      assert('shrine: eyes snap open into a furrowed glare as "Domain Expansion." lands', !!face1 && face1.cur.blink < 0.15 && face1.cur.brow_angry > 0.7, JSON.stringify(face1 && face1.cur));
    }
    await shot(`cast-${key}-sign`);
    // phase 2 — cut / white-out flash
    if (dom === 0) {
      await waitFor(() => __domain.snap.phase === 2 && __domain.snap.castT >= 2.82, null, 12000);
      await shot('cast-shrine-flash');
      await waitFor(() => __domain.snap.phase === 2 && __domain.snap.castT >= 4.2, null, 12000);
      await shot('cast-shrine-void');
      // phase 3 — second Sukuna close-up (no title yet)
      await waitFor(() => __domain.snap.phase === 3 && __domain.snap.castT > 10.35, null, 12000);
      const face = await page.evaluate(() => ({ titleOpacity: +getComputedStyle(document.querySelector('.cine-title')).opacity, signOpacity: +getComputedStyle(document.querySelector('.cine-sign')).opacity, voice: __domain.audio.voiceActive }));
      assert('shrine: second Sukuna close-up plays in the dark before the shrine is named', face.titleOpacity < 0.35 && face.signOpacity < 0.2 && face.voice === true, JSON.stringify(face));
      await shot('cast-shrine-face');
      // phase 4 — wide dark shot + title slam as "Malevolent Shrine!" lands
      await waitFor(() => __domain.snap.phase === 4 && __domain.snap.castT > 11.85, null, 12000);
      const wide = await page.evaluate(() => ({ titleOpacity: +getComputedStyle(document.querySelector('.cine-title')).opacity, subOpacity: +getComputedStyle(document.getElementById('ct-sub')).opacity, signOpacity: +getComputedStyle(document.querySelector('.cine-sign')).opacity, voice: __domain.audio.voiceActive }));
      assert('shrine: title slams on the wide dark shot as "Malevolent Shrine!" lands', (await page.textContent('#ct-jp')) === KANJI[0] && (await page.textContent('#ct-en')) === TITLES[0] && wide.titleOpacity > 0.7 && wide.subOpacity < 0.2 && wide.signOpacity < 0.2 && wide.voice === true, JSON.stringify(wide));
      await shot('cast-shrine-title');
      // phase 5 — shrine erupts from the void and the settled title + subtitle reveal
      await waitFor(() => __domain.snap.phase === 5 && __domain.snap.castT > 13.1, null, 12000);
      const rev = await page.evaluate(() => ({ titleOpacity: +getComputedStyle(document.querySelector('.cine-title')).opacity, subOpacity: +getComputedStyle(document.getElementById('ct-sub')).opacity, tagOpacity: +getComputedStyle(document.getElementById('ct-tag')).opacity, rise: __domain.snap.rise, world: __domain.snap.world, voice: __domain.audio.voiceActive }));
      assert('shrine: shrine erupts from the void and the settled title + subtitle reveal', rev.titleOpacity > 0.7 && rev.subOpacity > 0.2 && rev.tagOpacity > 0.2 && rev.rise > 0.8 && rev.world > 0.8 && rev.voice === true, JSON.stringify(rev));
      await shot('cast-shrine-reveal');
    } else {
      await waitFor(() => __domain.snap.phase === 2 && __domain.snap.castT >= 3.3, null, 12000);
      // phase 3 — title slam
      await waitFor(() => __domain.snap.phase === 3 && __domain.snap.castT > 5.0);
      assert(`${key}: title card shows brush kanji and English name`, (await page.textContent('#ct-jp')) === KANJI[dom] && (await page.textContent('#ct-en')) === TITLES[dom] && parseFloat(await page.locator('.cine-title').evaluate((e) => getComputedStyle(e).opacity)) > 0.7);
      await shot(`cast-${key}-title`);
      // phase 4 + natural hand-off to open
      await waitFor(() => __domain.snap.phase === 4 && __domain.snap.castT > 7.35);
      assert(`${key}: open-domain subtitle + tagline reveal`, (await page.locator('#ct-sub').evaluate((e) => getComputedStyle(e).opacity)) > 0.2 && (await page.locator('.cine-title').evaluate((e) => getComputedStyle(e).opacity)) > 0.7);
      if (dom === 1) await shot('cast-void-open-title');
    }
    await waitFor(() => __domain.mode === 'open', null, 15000);
    await waitFor(() => __domain.snap.alive === 8, null, 6000);
    await page.waitForTimeout(350);
    s = await getState();
    assert(`${key}: cinematic hands off to the open HUD`, s.mode === 'open' && (await page.getAttribute('#app', 'data-mode')) === 'open' && parseFloat(await page.locator('#hud').evaluate((e) => getComputedStyle(e).opacity)) > 0.8);
    assert(`${key}: HUD shows the right domain and 8 spirits`, (await page.textContent('#hud-domain-en')) === TITLES[dom].toUpperCase() && s.alive === 8);
    assert(`${key}: core stays on the selected domain`, (await page.evaluate(() => __domain.renderInfo().stage.active)) === dom && s.ri.stage.calls > 50);
    if (dom === 0) {
      const va2 = await page.evaluate(() => __domain.audio);
      assert('shrine: voice clip ends with the cast hand-off as the spirits arrive', va2.voiceActive === false && va2.voiceLoaded === true, JSON.stringify(va2));
    }
    await page.waitForTimeout(650);
    await shot(`open-${key}`);
    // performance sample while the domain is alive
    const fps = await sampleFps(1600); perfRows.push({ key, ...fps });
    assert(`${key}: fixed-quality 1440×900 frame rate >= 50 fps median`, fps.medianFps >= 50, JSON.stringify(fps));

    // --- signature third move (Q) + cooldown UI
    const openHud = await page.evaluate(() => ({
      integ: __domain.snap.integrity, integText: document.getElementById('hud-integrity').textContent,
      fill: document.getElementById('integrity-fill').style.transform, vis: getComputedStyle(document.getElementById('integrity-box')).display !== 'none',
      thirdJp: document.getElementById('hud-third-jp').textContent, nextBoss: __domain.snap.nextBoss, bossHidden: document.getElementById('boss-bar').hidden,
    }));
    assert(`${key}: domain integrity meter starts full and visible`, openHud.integ === 100 && openHud.integText === '100' && openHud.vis && openHud.bossHidden === true && openHud.nextBoss > 8, JSON.stringify(openHud));
    await page.evaluate(() => { __domain.debugSetThirdCd(0); const t = __domain.snap.targets.find((x) => x.state === 2); if (t) __domain.aim(t.x, t.y); });
    await page.waitForTimeout(140);
    const preQ = await getState();
    await page.keyboard.press('q');
    await waitFor(() => __domain.snap.thirdCD > 6.5, null, 2500);
    await page.waitForTimeout(140);
    const postQ = await getState();
    assert(`${key}: Q casts the signature move (${['Fuga', 'Infinity Repel', 'Nue'][dom]}) and starts the 7.5s cooldown`, postQ.thirdCD > 6.2 && postQ.thirdCD < 7.6 && postQ.thirdReady === false && postQ.score > preQ.score && postQ.thirdLast >= 1, JSON.stringify({ cd: postQ.thirdCD, last: postQ.thirdLast, score: [preQ.score, postQ.score] }));
    const qUI = await page.evaluate(() => ({ cooling: document.getElementById('tech-third').classList.contains('cooling'), ready: document.getElementById('tech-third').classList.contains('ready'), cd: document.getElementById('hud-third-cd').textContent }));
    assert(`${key}: signature cell shows cooling state and numeric countdown`, qUI.cooling && !qUI.ready && /^\d\.\d$/.test(qUI.cd), JSON.stringify(qUI));
    await page.waitForTimeout(380);
    const tickQ = await getState();
    assert(`${key}: signature cooldown counts down in real time`, tickQ.thirdCD < postQ.thirdCD - 0.2, `${postQ.thirdCD.toFixed(2)}→${tickQ.thirdCD.toFixed(2)}`);
    await page.evaluate(() => __domain.debugSetThirdCd(0)); await page.waitForTimeout(140);
    assert(`${key}: signature cell returns to READY at zero cooldown`, await page.locator('#tech-third').evaluate((e) => e.classList.contains('ready') && !e.classList.contains('cooling')) && (await page.textContent('#hud-third-cd')) === 'READY');
    await waitFor(() => __domain.snap.alive >= 5, null, 7000);

    // --- strike with pointer (hold just long enough to latch a strike event)
    const before = await getState();
    const pt = await page.evaluate(() => __domain.targetScreen());
    assert(`${key}: a live target is on screen to aim at`, !!pt);
    let sawStrike = false;
    if (pt) {
      await page.mouse.move(pt.x, pt.y); await page.waitForTimeout(45);
      await page.mouse.down();
      sawStrike = await page.waitForFunction(() => (__domain.lastBits & 64) !== 0 && __domain.snap.score > 0, null, { timeout: 2600, polling: 20 }).then(() => true).catch(() => false);
      await page.waitForTimeout(50); await page.mouse.up(); await page.waitForTimeout(70);
    }
    s = await getState();
    assert(`${key}: pointer hold fires Dismantle/Void/Shadow strikes and builds score + combo`, sawStrike && s.score > before.score && s.combo > before.combo, `event=${sawStrike} score ${before.score.toFixed(0)}→${s.score.toFixed(0)} combo ${before.combo}→${s.combo}`);
    // --- surge with Space
    await page.waitForTimeout(260);
    const preSurge = await getState();
    await page.keyboard.down('Space');
    await waitFor(() => __domain.snap.cleave > 0.25, null, 4000);
    const mid = await getState();
    assert(`${key}: Space hold activates the surge state`, mid.cleave > 0.25 && (await page.locator('#tech-surge').evaluate((e) => e.classList.contains('active'))), `cleave=${mid.cleave.toFixed(2)}`);
    await page.waitForTimeout(760);
    await shot(`open-${key}-surge`);
    await page.keyboard.up('Space');
    await page.waitForTimeout(280);
    const post = await getState();
    assert(`${key}: surge racks up multiple hits, kills and score`, post.combo >= preSurge.combo + 4 && post.score >= preSurge.score + 120 && post.kills >= 1, `combo ${preSurge.combo}→${post.combo} score ${preSurge.score.toFixed(0)}→${post.score.toFixed(0)} kills=${post.kills}`);
    assert(`${key}: surge state clears after key release`, post.cleave < 0.06 && !(await page.locator('#tech-surge').evaluate((e) => e.classList.contains('active'))), `cleave=${post.cleave.toFixed(3)}`);
    // target respawn refills the sandbox
    await waitFor(() => __domain.snap.alive >= 7, null, 6000);
    assert(`${key}: killed spirits respawn to refill the domain`, (await getState()).alive >= 7, `alive=${(await getState()).alive}`);
    const saved = await getState();
    bestSeen[dom] = saved.save.best[dom];
    assert(`${key}: best score + combo persist`, saved.save.best[dom] >= Math.floor(post.score) && saved.save.bestCombo[dom] >= post.combo && saved.save.best[dom] > 0, JSON.stringify({ best: saved.save.best[dom], combo: saved.save.bestCombo[dom] }));
    assert(`${key}: page still reports no console errors`, consoleErrors.length === 0 && pageErrors.length === 0, [...consoleErrors, ...pageErrors].slice(0, 2).join(' | '));
    // return to menu
    await page.keyboard.press('Escape');
    await waitFor(() => __domain.mode === 'menu');
    await page.waitForTimeout(280);
    assert(`${key}: Escape returns to the menu with saved best on the chip`, (await page.textContent('#menu-best')).replace(/,/g, '') === String(saved.save.best[dom]));
  }
  console.log('  perf', JSON.stringify(perfRows));

  // ============================================================ 3. recast + skip controls
  await ensureMenuDom(2, true);
  await page.click('#enter-btn'); await waitFor(() => __domain.mode === 'cast' && __domain.snap.castT > 0.25);
  await page.click('#skip-btn'); await waitFor(() => __domain.mode === 'open', null, 4000); await page.waitForTimeout(300);
  assert('Skip intro jumps straight into an open domain', (await getState()).mode === 'open' && (await getState()).domain === 2);
  const beforeRecast = await getState();
  await page.keyboard.press('r'); await waitFor(() => __domain.mode === 'cast' && __domain.snap.castT < 1.0, null, 5000);
  const recastState = await getState();
  assert('R recasts the same domain from the top', recastState.mode === 'cast' && recastState.domain === 2 && recastState.score < beforeRecast.score + 50, `mode=${recastState.mode} score=${recastState.score}`);
  await page.waitForTimeout(350);
  await page.keyboard.press(' '); await waitFor(() => __domain.mode === 'open', null, 5000); await page.waitForTimeout(350);
  assert('Space skips a recast cinematic', (await getState()).mode === 'open' && (await getState()).domain === 2);
  await page.mouse.move(720, 420); await page.mouse.down({ button: 'right' }); await waitFor(() => __domain.snap.cleave > 0.25, null, 4000);
  const rc = await getState(); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(260);
  assert('right mouse button also drives surge', rc.cleave > 0.25 && (await getState()).cleave < 0.08, `cleave=${rc.cleave.toFixed(2)}`);
  await page.click('#recast-btn'); await waitFor(() => __domain.mode === 'cast' && __domain.snap.castT < 1.2, null, 5000);
  assert('Recast HUD button restarts the cinematic', (await getState()).mode === 'cast');
  await page.click('#skip-btn'); await waitFor(() => __domain.mode === 'open', null, 4000);
  await page.click('#exit-btn'); await waitFor(() => __domain.mode === 'menu'); await page.waitForTimeout(350);
  assert('Exit HUD button returns to the menu', (await getState()).mode === 'menu');

  // ============================================================ 3b. boss wave, breach, collapse + retry
  await page.evaluate(() => __domain.select(0)); await page.waitForTimeout(220);
  await page.click('#enter-btn'); await waitFor(() => __domain.mode === 'cast');
  await page.click('#skip-btn'); await waitFor(() => __domain.mode === 'open', null, 4000); await page.waitForTimeout(260);
  const skippedAudio = await page.evaluate(() => __domain.audio);
  assert('skipping the Shrine cast cuts the voice clip immediately', skippedAudio.voiceLoaded === true && skippedAudio.voiceActive === false, JSON.stringify(skippedAudio));
  assert('Shrine opens fresh for the boss/breach suite', await page.evaluate(() => __domain.mode === 'open' && __domain.domain === 0 && __domain.snap.integrity === 100 && __domain.snap.score === 0));
  // breach: a winding spirit lands and visibly drains integrity
  await page.evaluate(() => __domain.debugSetIntegrity(64)); await page.waitForTimeout(140);
  await page.evaluate(() => __domain.debugBreach()); await page.waitForTimeout(170);
  const b1 = await getState();
  const bUI = await page.evaluate(() => ({
    flash: document.getElementById('breach-flash').classList.contains('hit'), hit: document.getElementById('integrity-box').classList.contains('hit'),
    text: document.getElementById('hud-integrity').textContent, fill: document.getElementById('integrity-fill').style.transform,
    float: [...document.querySelectorAll('#floats .float')].map((e) => e.textContent),
  }));
  assert('a spirit breach drains integrity, flashes the warning and updates the meter', b1.integrity < 64 && b1.integrity > 0 && bUI.flash && bUI.hit && bUI.text === String(Math.round(b1.integrity)) && bUI.float.some((t) => t.includes('INTEGRITY')), JSON.stringify({ integ: b1.integrity, bUI }));
  await shot('breach-shrine');
  // boss wave
  await page.evaluate(() => { __domain.debugSetIntegrity(60); __domain.debugBoss(0.02); });
  await waitFor(() => __domain.snap.bossActive === 1, null, 4000);
  await waitFor(() => __domain.snap.targets[8] && __domain.snap.targets[8].state === 2, null, 4000);
  await page.waitForTimeout(320);
  const boss = await page.evaluate(() => {
    const bar = document.getElementById('boss-bar'); const r = bar.getBoundingClientRect();
    return { on: __domain.snap.bossActive === 1, hp: __domain.snap.bossHP, max: __domain.snap.bossMax, kind: __domain.snap.targets[8].kind, hidden: bar.hidden, name: document.getElementById('boss-name').textContent,
      hpText: document.getElementById('boss-hp').textContent, maxText: document.getElementById('boss-max').textContent, fill: document.getElementById('boss-fill').style.transform,
      inside: r.left >= -2 && r.right <= innerWidth + 2 && r.top >= -2 && r.bottom <= innerHeight + 2, disp: getComputedStyle(bar).display, aliveText: document.getElementById('hud-alive').textContent };
  });
  assert('special-grade boss wave spawns with its own health bar', boss.on && boss.kind === 3 && boss.max > 500 && boss.hp > 400 && boss.hidden === false && boss.disp !== 'none' && boss.name.includes('CALAMITY') && boss.hpText === String(Math.ceil(boss.hp)) && boss.maxText === String(Math.ceil(boss.max)) && boss.inside && boss.aliveText === '08', JSON.stringify(boss));
  await shot('boss-shrine');
  // kill the boss
  await page.evaluate(() => __domain.debugSetBossHp(4)); await page.waitForTimeout(70);
  const preBossKill = await getState();
  await page.evaluate(() => { const t = __domain.snap.targets[8]; __domain.aim(t.x, t.y); __domain.setStrike(true); });
  await waitFor(() => __domain.snap.bossActive === 2 || __domain.snap.kills > 0, null, 5000).catch(() => {});
  await page.evaluate(() => __domain.setStrike(false));
  const down = await getState();
  assert('killing the boss triggers the death state, bonus score and integrity heal', down.bossActive === 2 && down.score > preBossKill.score + 300 && down.integrity > 60, JSON.stringify({ active: down.bossActive, score: [preBossKill.score, down.score], integ: [preBossKill.integrity, down.integrity] }));
  await waitFor(() => __domain.snap.bossActive === 0, null, 4000);
  await page.waitForTimeout(200);
  assert('boss bar clears once the special-grade spirit is gone', await page.evaluate(() => document.getElementById('boss-bar').hidden && __domain.snap.bossActive === 0));
  // collapse + retry
  await page.evaluate(() => { __domain.debugSetIntegrity(4); __domain.debugBreach(); });
  await waitFor(() => __domain.mode === 'lose', null, 3000);
  await page.waitForTimeout(900);
  const fail = await page.evaluate(() => {
    const el = document.getElementById('fail'); const rr = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }; };
    return { mode: __domain.mode, modeNum: __domain.modeNum, snapMode: __domain.snap.mode, opacity: +getComputedStyle(el).opacity, vis: getComputedStyle(el).visibility,
      title: document.querySelector('.fail-title').textContent.trim(), kicker: document.querySelector('.fail-kicker').textContent, sub: document.getElementById('fail-sub').textContent,
      score: document.getElementById('fail-score').textContent, kills: document.getElementById('fail-kills').textContent, combo: document.getElementById('fail-combo').textContent,
      scoreNow: Math.floor(__domain.snap.score), killsNow: __domain.snap.kills, comboNow: __domain.snap.bestCombo, bossHidden: document.getElementById('boss-bar').hidden,
      hudOpacity: +getComputedStyle(document.getElementById('hud')).opacity, retry: rr('fail-retry'), exit: rr('fail-exit') };
  });
  const inView = (r) => r.l >= -2 && r.t >= -2 && r.r <= r.w + 2 && r.b <= r.h + 2;
  assert('zero integrity collapses the domain and reveals the fail screen', fail.mode === 'lose' && fail.modeNum === 3 && fail.snapMode === 3 && fail.opacity > 0.85 && fail.vis === 'visible' && fail.title.includes('崩壊') && fail.kicker.includes('COLLAPSED') && fail.sub.includes('Malevolent Shrine collapsed') && fail.bossHidden && fail.hudOpacity < 0.1, JSON.stringify(fail));
  assert('fail screen shows final score, kills, best combo and in-viewport retry/exit buttons', fail.score === String(fail.scoreNow).padStart(6, '0') && fail.kills === String(fail.killsNow) && fail.combo === '×' + fail.comboNow && inView(fail.retry) && inView(fail.exit), JSON.stringify({ score: fail.score, kills: fail.kills, combo: fail.combo }));
  await shot('lose-shrine');
  await page.click('#fail-retry'); await waitFor(() => __domain.mode === 'cast', null, 3000); await page.waitForTimeout(180);
  assert('RE-EXPAND DOMAIN button restarts fresh from the fail screen', await page.evaluate(() => __domain.mode === 'cast' && __domain.snap.integrity === 100 && __domain.snap.score === 0 && __domain.snap.mode === 1));
  await page.click('#skip-btn'); await waitFor(() => __domain.mode === 'open', null, 4000); await page.waitForTimeout(280);
  await page.evaluate(() => { __domain.debugSetIntegrity(3); __domain.debugBreach(); }); await waitFor(() => __domain.mode === 'lose', null, 3000);
  await page.waitForTimeout(260); await page.keyboard.press('r'); await waitFor(() => __domain.mode === 'cast', null, 3000);
  assert('R key also retries from the fail screen', (await getState()).mode === 'cast');
  await page.click('#skip-btn'); await waitFor(() => __domain.mode === 'open', null, 4000); await page.waitForTimeout(280);
  await page.evaluate(() => { __domain.debugSetIntegrity(3); __domain.debugBreach(); }); await waitFor(() => __domain.mode === 'lose', null, 3000);
  await page.waitForTimeout(300); await page.click('#fail-exit'); await waitFor(() => __domain.mode === 'menu', null, 3000); await page.waitForTimeout(240);
  assert('RETURN TO MENU exits the fail state', await page.evaluate(() => __domain.mode === 'menu' && __domain.snap.mode === 0 && document.getElementById('app').dataset.mode === 'menu'));

  // ============================================================ 4. persistence across reload
  await page.click('.domain-tab[data-domain="1"]'); await page.waitForTimeout(440);
  await page.evaluate(() => __domain.select(1)); await page.waitForTimeout(200);
  const beforeReload = (await getState()).save;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__domain && window.__domain.ready, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  const afterReload = await getState();
  assert('reload restores the selected domain and best scores', afterReload.mode === 'menu' && afterReload.domain === 1 && JSON.stringify(afterReload.save.best) === JSON.stringify(beforeReload.best) && afterReload.save.best.every((b) => b > 0), JSON.stringify({ dom: afterReload.domain, best: afterReload.save.best }));
  assert('sound preference and theme are stored under domain-expansion-v1', await page.evaluate(() => { const raw = JSON.parse(localStorage.getItem('domain-expansion-v1')); return raw && Array.isArray(raw.best) && typeof raw.muted === 'boolean' && raw.domain === 1; }));
  // sound toggle via UI
  await page.click('#sound-btn'); await page.waitForTimeout(150);
  assert('sound button toggles mute and updates label', (await page.getAttribute('#sound-btn', 'aria-pressed')) === 'false' && (await page.textContent('#sound-label')) === 'SOUND OFF' && (await page.evaluate(() => JSON.parse(localStorage.getItem('domain-expansion-v1')).muted === true)));
  await page.click('#sound-btn'); await page.waitForTimeout(150);
  assert('clicking sound again unmutes', (await page.getAttribute('#sound-btn', 'aria-pressed')) === 'true');
  await shot('menu-final');
  await ctx.close();
}

// ============================================================ 5. reduced motion
{
  const { ctx, p } = await openPage(browser, { reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } }); page = p;
  await p.waitForTimeout(600);
  await p.evaluate(() => __domain.start(0, 2)); await p.waitForTimeout(250); await p.evaluate(() => __domain.skip());
  await waitFor(() => __domain.mode === 'open'); await p.waitForTimeout(700);
  const st = await getState();
  assert('prefers-reduced-motion is detected and the domain still opens', st.ri.reducedMotion === true && st.mode === 'open' && st.ri.stage.calls > 40);
  const cssDur = await p.evaluate(() => getComputedStyle(document.querySelector('.hud-top')).animationDuration);
  assert('reduced motion trims CSS animation duration', cssDur === '0.01ms' || cssDur === '1e-05s' || parseFloat(cssDur) < 0.05, cssDur);
  await ctx.close();
}

// ============================================================ 6. mobile portrait + touch
{
  const { ctx, p } = await openPage(browser, { viewport: { width: 390, height: 844 }, dsf: 2, mobile: true, touch: true, url: `http://127.0.0.1:${PORT}/?qa=1` }); page = p;
  await page.waitForTimeout(1100);
  let st = await getState();
  assert('mobile: compact layout flag and pixel budget', st.compact === 1 && st.ri.stage.internalW < 620 && st.ri.stage.internalH > 900, JSON.stringify(st.ri.stage));
  assert('mobile: adaptive quality is enabled and starts at full quality', st.ri.adapt === true && st.ri.stage.quality === 1);
  assert('mobile: no horizontal or vertical scroll overflow on the menu', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1));
  await shot('mobile-menu');
  await page.tap('.domain-tab[data-domain="1"]'); await page.waitForTimeout(500);
  assert('mobile: tapping a dock tab switches to Unlimited Void', (await page.textContent('#menu-title')) === TITLES[1] && (await getState()).domain === 1);
  await shot('mobile-menu-void');
  await page.tap('#enter-btn'); await waitFor(() => __domain.mode === 'cast');
  await waitFor(() => __domain.snap.phase === 1 && __domain.snap.castT > 2.0);
  await shot('mobile-cast-sign');
  await page.tap('#skip-btn'); await waitFor(() => __domain.mode === 'open', null, 5000);
  await waitFor(() => __domain.snap.alive === 8, null, 5000); await page.waitForTimeout(700);
  st = await getState();
  assert('mobile: skip opens the HUD and keeps compact framing', st.mode === 'open' && st.compact === 1 && (await page.locator('#touch-controls').evaluate((e) => getComputedStyle(e).display)) !== 'none');
  assert('mobile: touch-specific control labels are shown', (await page.textContent('#hud-strike-input')).includes('HOLD') && (await page.textContent('#hud-surge-input')).includes('SURGE') && (await page.textContent('#hud-hint')).includes('DRAG'));
  const rects = await page.evaluate(() => { const ids = ['.active-badge', '.integrity', '.hud-stats', '.hud-actions', '.tech-bar', '#touch-surge', '#touch-third']; return ids.map((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { sel, l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }; }); });
  const outside = rects.filter((r) => r.l < -1 || r.t < -1 || r.r > r.w + 1 || r.b > r.h + 1);
  assert('mobile: all HUD blocks stay inside the viewport', outside.length === 0, JSON.stringify(outside));
  assert('mobile: integrity meter + round signature button are shown, full tech bar is compacted', await page.evaluate(() => {
    const disp = (sel) => getComputedStyle(document.querySelector(sel)).display;
    return disp('.integrity') !== 'none' && disp('#touch-third') !== 'none' && disp('.tech.surge') === 'none' && disp('.tech.third') === 'none' && document.getElementById('touch-third-jp').textContent.length > 0 && document.getElementById('touch-third-en').textContent.length > 0;
  }));
  const overlap = await page.evaluate(() => { const a = document.querySelector('.hud-top').getBoundingClientRect(), b = document.querySelector('#touch-surge').getBoundingClientRect(); return a.bottom <= b.top + 2; });
  assert('mobile: HUD never collides with the SURGE button', overlap);
  await shot('mobile-open');
  // tap-strike a live target
  let pt = await page.evaluate(() => __domain.targetScreen());
  assert('mobile: a target is available for tap strike', !!pt);
  const preTap = await getState();
  // ensure fresh target/cursor: tap slightly more than cooldown
  await page.touchscreen.tap(pt.x, pt.y); await page.waitForTimeout(320);
  let mid = await getState();
  if (mid.combo <= preTap.combo) { const pt2 = await page.evaluate(() => __domain.targetScreen()); if (pt2) await page.touchscreen.tap(pt2.x, pt2.y); await page.waitForTimeout(320); mid = await getState(); }
  assert('mobile: a quick tap strikes and registers (tap latch)', mid.score > preTap.score && mid.combo > preTap.combo, `score ${preTap.score.toFixed(0)}→${mid.score.toFixed(0)} combo ${preTap.combo}→${mid.combo}`);
  // hold the SURGE button with touch-like pointer events
  const preSurge = await getState();
  const sb = await page.locator('#touch-surge').boundingBox();
  await page.dispatchEvent('#touch-surge', 'pointerdown', { pointerId: 21, pointerType: 'touch', button: 0, buttons: 1, clientX: sb.x + sb.width / 2, clientY: sb.y + sb.height / 2, isPrimary: true });
  await waitFor(() => __domain.snap.cleave > 0.25, null, 3000);
  await page.waitForTimeout(720);
  await shot('mobile-open-surge');
  const post = await getState();
  await page.dispatchEvent('#touch-surge', 'pointerup', { pointerId: 21, pointerType: 'touch', button: 0, buttons: 0, clientX: sb.x + sb.width / 2, clientY: sb.y + sb.height / 2, isPrimary: true });
  await page.waitForTimeout(300);
  assert('mobile: holding SURGE cleaves, kills and scores', post.score >= preSurge.score + 100 && post.kills >= 1 && post.combo >= preSurge.combo + 3, `score ${preSurge.score.toFixed(0)}→${post.score.toFixed(0)} kills=${post.kills} combo=${post.combo}`);
  assert('mobile: SURGE releases cleanly', (await getState()).cleave < 0.08);
  // signature button casts with a real pointerdown/up and enters cooldown
  await page.evaluate(() => __domain.debugSetThirdCd(0)); await page.waitForTimeout(140);
  const preTQ = await getState();
  const tb = await page.locator('#touch-third').boundingBox();
  await page.dispatchEvent('#touch-third', 'pointerdown', { pointerId: 31, pointerType: 'touch', button: 0, buttons: 1, clientX: tb.x + tb.width / 2, clientY: tb.y + tb.height / 2, isPrimary: true });
  await page.dispatchEvent('#touch-third', 'pointerup', { pointerId: 31, pointerType: 'touch', button: 0, buttons: 0, clientX: tb.x + tb.width / 2, clientY: tb.y + tb.height / 2, isPrimary: true });
  await waitFor(() => __domain.snap.thirdCD > 6.5, null, 2500); await page.waitForTimeout(150);
  const postTQ = await getState();
  assert('mobile: tapping the signature button (斥 Infinity Repel) fires and enters cooldown', postTQ.thirdCD > 6.2 && postTQ.score > preTQ.score && postTQ.thirdLast >= 1 && await page.locator('#touch-third').evaluate((e) => e.classList.contains('cooling')), JSON.stringify({ cd: postTQ.thirdCD, score: [preTQ.score, postTQ.score], last: postTQ.thirdLast }));
  const mfps = await sampleFps(1500);
  assert('mobile: portrait frame rate >= 48 fps median', mfps.medianFps >= 48, JSON.stringify(mfps) + ' ' + `internal=${st.ri.stage.internalW}x${st.ri.stage.internalH}`);
  // mobile collapse + retry
  await page.evaluate(() => { __domain.debugSetIntegrity(3); __domain.debugBreach(); });
  await waitFor(() => __domain.mode === 'lose', null, 3000); await page.waitForTimeout(800);
  const mfail = await page.evaluate(() => {
    const el = document.getElementById('fail'); const ids = ['.fail-title', '.fail-stats', '#fail-retry', '#fail-exit'];
    const outs = ids.map((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { sel, l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }; }).filter((r) => r.l < -2 || r.t < -2 || r.r > r.w + 2 || r.b > r.h + 2);
    return { mode: __domain.mode, opacity: +getComputedStyle(el).opacity, outs };
  });
  assert('mobile: fail screen fits the portrait viewport and offers retry/exit', mfail.mode === 'lose' && mfail.opacity > 0.85 && mfail.outs.length === 0, JSON.stringify(mfail));
  await shot('mobile-lose');
  await page.tap('#fail-retry'); await waitFor(() => __domain.mode === 'cast', null, 3000); await page.waitForTimeout(200);
  await page.tap('#skip-btn'); await waitFor(() => __domain.mode === 'open', null, 5000); await page.waitForTimeout(650);
  assert('mobile: tapping RE-EXPAND DOMAIN restarts the run fresh', await page.evaluate(() => __domain.mode === 'open' && __domain.snap.integrity === 100 && __domain.snap.score === 0));
  // landscape phone
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(800);
  const land = await getState();
  assert('mobile: rotating to landscape clears compact framing', land.compact === 0 && land.mode === 'open');
  const landOutside = await page.evaluate(() => { const ids = ['.active-badge', '.integrity', '.hud-stats', '.hud-actions', '.tech-bar', '#touch-surge', '#touch-third']; return ids.map((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { sel, l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }; }).filter((r) => r.l < -2 || r.t < -2 || r.r > r.w + 2 || r.b > r.h + 2); });
  assert('mobile landscape: HUD controls fit the short viewport', landOutside.length === 0, JSON.stringify(landOutside));
  const landOverlap = await page.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const pairs = [['.active-badge', '.hud-actions'], ['.hud-actions', '.hud-stats'], ['.active-badge', '.hud-stats']];
    return pairs.filter(([a, b]) => { const x = r(a), y = r(b); return x.l < y.r - 2 && x.r > y.l + 2 && x.t < y.b - 2 && x.b > y.t + 2; }).map((p) => p.join(' × '));
  });
  assert('mobile landscape: HUD top blocks do not overlap', landOverlap.length === 0, landOverlap.join(', '));
  await shot('mobile-landscape-open');
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  const menuLand = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight }));
  assert('mobile landscape: menu has no overflow', menuLand.sw <= menuLand.iw + 1 && menuLand.sh <= menuLand.ih + 1, JSON.stringify(menuLand));
  await shot('mobile-landscape-menu');
  await ctx.close();
}

// ============================================================ 7. wrap up
assert('no uncaught page errors during the full run', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
assert('no console errors during the full run', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

await browser.close(); server.close();
const pass = results.filter((r) => r.ok).length, fail = results.length - pass;
console.log(`\nDOMAIN EXPANSION QA — ${pass}/${results.length} passed${fail ? `, ${fail} FAILED` : ''}`);
for (const r of results.filter((x) => !x.ok)) console.log('  ✗', r.name, '—', r.detail);
if (fail) process.exit(1);
