// KAGAMI 9.0 entry: boots the Blood core (kagami.wasm), loads the painted
// plates, wires input/audio/settings and runs the fixed-step loop.
// ?step boots paused for deterministic captures (window.__step / window.__game).
// ?noart skips the painted plate pack and uses procedural backdrops.

import { W, H, createInput, createLoop, Audio } from './core.js';
import { loadCore } from './bridge.js';
import { createHost, SETTINGS_KEY } from './host.js';
import { drawFrame, shopRowsOf } from './render.js';
import { createVfx } from './vfx.js';
import { loadArt } from './art/backdrops.js';
import { preloadSprites } from './sheetrig.js';
import { preloadFx, createSheetFx } from './art/sheetfx.js';
import { preloadUi } from './art/sengoku-ui.js';
import { preloadRdflow } from './art/rdflow-art.js';

const params = new URLSearchParams(location.search);
// Deterministic test mode: ?step fixes the run seed (override with &seed=N).
window.__FIXED_SEED = params.has('step') ? (Number(params.get('seed')) || 424242) : 0;

function showBootError(msg) {
  window.__KAGAMI_FAILED = true;
  const box = document.getElementById('boot-status');
  if (!box) return;
  box.classList.add('fail');
  box.style.display = 'flex';
  const title = document.getElementById('boot-title');
  const detail = document.getElementById('boot-detail');
  if (title) title.textContent = 'KAGAMI COULD NOT START';
  if (detail) detail.textContent = msg || 'Reload the page. If it persists, clear the site cache.';
}

function loadRawSettings() {
  const s = { shake: true, reduced: false, sound: true, volume: 0.8 };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        s.shake = d.shake !== false;
        s.reduced = Boolean(d.reduced);
        s.sound = d.sound !== false;
        s.volume = Math.max(0, Math.min(1, Number.isFinite(Number(d.volume)) ? Number(d.volume) : 0.8));
      }
    }
  } catch { /* private mode */ }
  return s;
}
function writeRawSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

async function boot() {
  const canvas = document.getElementById('view');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  ctx.imageSmoothingEnabled = false;

  // --- effective settings (OS reduced-motion is a runtime overlay only) ---
  const rawSettings = loadRawSettings();
  const settings = { ...rawSettings };
  const audio = new Audio();
  const reducedMq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const osReduced = () => Boolean(reducedMq && reducedMq.matches);
  function syncEffective() {
    const os = osReduced();
    settings.reduced = Boolean(rawSettings.reduced || os);
    settings.shake = Boolean(rawSettings.shake) && !settings.reduced;
    settings.sound = Boolean(rawSettings.sound);
    settings.volume = Math.max(0, Math.min(1, Number(rawSettings.volume ?? 0.8)));
    settings.osReduced = os;
    settings.osLocked = os;
  }
  syncEffective();
  audio.setEnabled(settings.sound);
  audio.setVolume(settings.volume);
  function onSettingsChange(s) {
    const os = osReduced();
    if (!os) { rawSettings.shake = Boolean(s.shake); rawSettings.reduced = Boolean(s.reduced); }
    rawSettings.sound = Boolean(s.sound);
    if (Number.isFinite(Number(s.volume))) rawSettings.volume = Math.max(0, Math.min(1, Number(s.volume)));
    writeRawSettings(rawSettings);
    syncEffective();
    audio.setEnabled(settings.sound);
    audio.setVolume(settings.volume);
  }
  if (reducedMq) {
    const onChange = () => { syncEffective(); audio.setEnabled(settings.sound); audio.setVolume(settings.volume); };
    if (reducedMq.addEventListener) reducedMq.addEventListener('change', onChange);
    else if (reducedMq.addListener) reducedMq.addListener(onChange);
  }

  // --- canvas fit ---
  function fitCanvas() {
    const vw = (window.visualViewport && window.visualViewport.width) || window.innerWidth;
    const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
    const scale = Math.max(0.1, Math.min(vw / W, vh / H));
    canvas.style.width = `${Math.floor(W * scale)}px`;
    canvas.style.height = `${Math.floor(H * scale)}px`;
    const portrait = vh > vw;
    document.body.classList.toggle('portrait', portrait);
    const sh = document.getElementById('small-hint');
    if (sh) {
      const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (coarse) {
        sh.classList.add('coarse');
        if (portrait) sh.style.display = 'none';
        else { sh.textContent = 'KEYBOARD REQUIRED · TOUCH CONTROLS NOT AVAILABLE'; sh.style.display = 'block'; }
      } else {
        sh.classList.remove('coarse');
        if (portrait) { sh.textContent = 'ROTATE WINDOW TO LANDSCAPE FOR READABLE TEXT'; sh.style.display = 'block'; }
        else { sh.textContent = 'SMALL WINDOW · RESIZE TO 960×540+ FOR READABLE TEXT'; sh.style.display = (vw < 960 || vh < 540) ? 'block' : 'none'; }
      }
    }
  }
  window.addEventListener('resize', fitCanvas);
  window.addEventListener('orientationchange', fitCanvas);
  fitCanvas();

  // --- input + audio unlock ---
  const input = createInput({ target: window }).attach();
  const unlock = () => { audio.ensure(); };
  input.firstInput(unlock);
  window.addEventListener('pointerdown', unlock);

  // --- load Blood core + plates + VFX in parallel ---
  const artPromise = loadArt({ noart: params.has('noart') });
  const corePromise = loadCore({ url: './kagami.wasm?v=90' });
  const spritePromise = preloadSprites();
  const fxPromise = preloadFx();
  const uiPromise = preloadUi();
  const rdPromise = preloadRdflow();
  const [art, core] = await Promise.all([artPromise, corePromise, spritePromise, fxPromise, uiPromise, rdPromise]);
  window.__SPRITES_READY = true;
  if (!core || core.version !== 900) throw new Error(`kagami.wasm version mismatch (${core && core.version})`);
  window.__ART_LOADED = true;
  window.__ART_APPLIED = Boolean(art.ok);
  if (!params.has('noart') && !art.ok) {
    const el = document.getElementById('art-fallback');
    if (el) el.classList.add('show');
    const retry = document.getElementById('art-retry');
    if (retry) retry.addEventListener('click', () => location.reload());
  }

  const vfx = createVfx();
  vfx.packFx = createSheetFx();
  const host = createHost({ core, audio, input, settings, onSettingsChange });
  host.vfx = vfx;
  host.art = art;
  window.__CORE_BYTES = core.bytes;
  window.__CORE_VERSION = core.version;

  const srEl = document.getElementById('sr-status');

  function renderFrame() {
    host.prepareFrame(1 / 60);
    if (window.__SKIP_DRAW) return;
    drawFrame(ctx, host, 1 / 60);
    host.updateAria(srEl);
    audio.pump();
  }

  const loop = createLoop({
    tick(step) { host.tick(step); },
    render() { renderFrame(); },
  });

  if (params.has('step')) { loop.setManual(true); loop.advance(0); }
  else loop.start();

  // -------------------------------------------------------------------------
  // Test hooks
  // -------------------------------------------------------------------------
  function snapSummary() {
    const s = host.snap;
    if (!s) return null;
    const h = s.header, p = s.player, b = s.boss;
    return {
      scene: host.scene, overlay: host.overlay, runScene: h.runScene, stage: h.stage, region: h.region, kind: h.kind,
      wave: h.wave, waveCount: h.waveCount, aliveEnemies: h.aliveEnemies, gateCount: h.gateCount, gateNear: h.gateNear,
      gateDwell: +(+h.gateDwell).toFixed(2), events: h.events, runTime: +(+h.runTime).toFixed(2),
      player: {
        x: Math.round(p.x), y: Math.round(p.y), hp: p.hp, maxHp: p.maxHp, state: p.state, atkKind: p.atkKind,
        form: p.form, bloom: Math.round(p.bloom), bloomT: +(+p.bloomT).toFixed(2), dash: p.dashCharges, dashMax: p.dashMax,
        shield: p.shield, castCd: +(+p.castCd).toFixed(2), skillId: [...p.skillId], skillCd: p.skillCd.map((v) => +(+v).toFixed(2)), skillLv: [...p.skillLv],
      },
      boss: b.present ? { id: ['bell_widow', 'ink_crane', 'mirror_thief'][Math.min(2, Math.floor((h.stage || 0) / 2))], x: Math.round(b.x), y: Math.round(b.y), hp: Math.round(b.hp), maxHp: b.maxHp, phase: b.phase, state: b.state, moveId: b.moveId, poise: Math.round(b.poise) } : null,
      enemies: s.enemies.length, projectiles: s.projectiles.length, telegraphs: s.telegraphs.length, zones: s.zones.length, fx: s.fx.length,
      draft: h.runScene === 4 ? { choices: s.choices.draft.map((c) => c.id), cursor: host.draftCursor } : null,
      gates: s.choices.gates.map((g) => ({ type: g.type, x: g.x, y: g.y })),
      lv: s.choices.lv,
      moonBonus: h.moonBonus, gilt: h.gilt, kills: h.kills,
      dialogue: host.dialogue ? host.dialogue.id : null,
      deadInfo: host.deadInfo, endingInfo: host.endingInfo,
      meta: { ...host.meta }, hasRunSave: Boolean(host.runSave),
    };
  }

  window.__game = {
    host, core, vfx, input, audio, settings, loop,
    get scene() { return host.scene; },
    get overlay() { return host.overlay; },
    get snap() { return host.snap; },
    get player() { return host.snap && host.snap.player; },
    get boss() { return host.snap && host.snap.boss; },
    get meta() { return host.meta; },
    get run() { return host.run; },
    press: (action) => input.press(action),
    hold: (action, on = true) => input.hold(action, on),
    release: () => input.releaseAll(),
    debug: host.debug,
    action: (a, arg = 0) => core.action(a, arg),
    summary: snapSummary,
  };
  // Render once per simulated tick so VFX/hitstop/texts age exactly like the
  // 60 Hz live loop (a batch of ticks is no longer one stale render).
  window.__shopRowsOf = shopRowsOf;
  window.__step = (n = 1) => { loop.setManual(true); for (let i = 0; i < n; i++) loop.advance(1); return snapSummary(); };
  window.__snap = snapSummary;
  window.__KAGAMI_READY = true;
  const bootBox = document.getElementById('boot-status');
  if (bootBox) bootBox.style.display = 'none';
  host.updateAria(srEl);
}

boot().catch((err) => {
  console.error(err);
  showBootError((err && err.message) || String(err));
});
