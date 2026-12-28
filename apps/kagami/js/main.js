// KAGAMI entry: one canvas, one fixed-step loop, one input system.
// ?step boots paused for deterministic captures (window.__game / __step).

import {
  W, H, createInput, createLoop, Audio, loadSettings, writeSettings,
} from './core.js';
import { createGame } from './game.js';
import { drawFrame, refreshArtCaches } from './render.js';
import { resetSprites } from './sprites.js';
import { registerGeneratedBackground } from './art.js';
import { registerHeroPose, registerThiefPose } from './hina.js';
import { registerYokaiPose } from './enemies-art.js';
import { registerBossPose } from './boss-art.js';

const params = new URLSearchParams(location.search);

// Generated key art (FLUX.1-schnell, pixelised to the 640x360 palette).
// Any missing file simply falls back to the procedural Pen backdrop.
const GENERATED_ART = {
  title: './assets/bg-title.png',
  shrine: './assets/bg-shrine.png',
  shrineBoss: './assets/bg-shrine-boss.png',
  bamboo: './assets/bg-bamboo.png',
  bambooBoss: './assets/bg-bamboo-boss.png',
  sanctum: './assets/bg-sanctum.png',
  sanctumBoss: './assets/bg-sanctum-boss.png',
};
const HERO_ART = {
  base: './assets/hero-base.png',
  run: './assets/hero-run.png',
  runB: './assets/hero-run-b.png',
  windup: './assets/hero-windup.png',
  slash: './assets/hero-slash.png',
  rise: './assets/hero-rise.png',
  cast: './assets/hero-cast.png',
  guard: './assets/hero-guard.png',
  dash: './assets/hero-dash.png',
  hurt: './assets/hero-hurt.png',
  cleave: './assets/hero-cleave.png',
  slam: './assets/hero-slam.png',
  sweep: './assets/hero-sweep.png',
  lunge: './assets/hero-lunge.png',
  followSlam: './assets/hero-follow-slam.png',
  followCleave: './assets/hero-follow-cleave.png',
  followSweep: './assets/hero-follow-sweep.png',
  followLunge: './assets/hero-follow-lunge.png',
};
const YOKAI_ART = {
  chochin: { idle: './assets/mon-chochin-idle.png', strike: './assets/mon-chochin-strike.png' },
  kasa: { idle: './assets/mon-kasa-idle.png', strike: './assets/mon-kasa-strike.png' },
  sumi: { idle: './assets/mon-sumi-idle.png', strike: './assets/mon-sumi-strike.png' },
  koi: { idle: './assets/mon-koi-idle.png', strike: './assets/mon-koi-strike.png' },
  oni: { idle: './assets/mon-oni-idle.png', strike: './assets/mon-oni-strike.png' },
};
const BOSS_ART = {
  bell_widow: { idle: './assets/boss-widow-idle.png', strike: './assets/boss-widow-strike.png', slam: './assets/boss-widow-slam.png' },
  ink_crane: { fly: './assets/boss-crane-fly.png', dive: './assets/boss-crane-dive.png' },
};
const THIEF_ART = {
  base: './assets/thief-base.png',
  slash: './assets/thief-slash.png',
  cast: './assets/thief-cast.png',
  dash: './assets/thief-dash.png',
};
const ART_VERSION = '77';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
    const t = setTimeout(() => finish(null), 18000);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = `${src}?v=${ART_VERSION}`;
  });
}

async function loadGeneratedArt() {
  // All-or-nothing pack: never mix generated sprites with the Pen fallback
  // (a partial timeout used to show AI hero + procedural enemies). If any
  // required image fails, return false and keep the coherent Pen set.
  const want = [];
  const jobs = [];
  const add = (kind, id, src, role) => {
    const idx = want.length;
    want.push({ kind, id, role, src, ok: false });
    jobs.push(loadImage(src).then((img) => { want[idx].img = img; want[idx].ok = Boolean(img); }));
  };
  for (const [id, src] of Object.entries(GENERATED_ART)) add('bg', id, src);
  for (const [name, src] of Object.entries(HERO_ART)) add('hero', name, src);
  for (const [name, src] of Object.entries(THIEF_ART)) add('thief', name, src);
  for (const [kind, roles] of Object.entries(YOKAI_ART)) for (const [role, src] of Object.entries(roles)) add('yokai', kind, src, role);
  for (const [group, roles] of Object.entries(BOSS_ART)) for (const [role, src] of Object.entries(roles)) add('boss', group, src, role);
  await Promise.all(jobs);
  // One retry for transient failures before giving up on the pack.
  let missing = want.filter((w) => !w.ok);
  if (missing.length) {
    await new Promise((r) => setTimeout(r, 500));
    await Promise.all(missing.map(async (w) => {
      const img = await loadImage(w.src);
      if (img) { w.img = img; w.ok = true; }
    }));
    missing = want.filter((w) => !w.ok);
  }
  if (missing.length) return false;
  for (const w of want) {
    if (w.kind === 'bg') registerGeneratedBackground(w.id, w.img);
    else if (w.kind === 'hero') registerHeroPose(w.id, w.img);
    else if (w.kind === 'thief') registerThiefPose(w.id, w.img);
    else if (w.kind === 'yokai') registerYokaiPose(w.id, w.role, w.img);
    else if (w.kind === 'boss') registerBossPose(w.id, w.role, w.img);
  }
  return true;
}
// Start with procedural pixel art immediately (no top-level await, no network
// dependency); generated images stream in and swap on menu/hub screens. If
// the pack lands mid-run, keep the current coherent pack until the next
// menu/hub so a fight never hot-swaps art styles.
let game = null;
let pendingArtApply = false;
let artApplied = false;
window.__ART_LOADED = params.has('noart');
window.__ART_PENDING = false;
function safeToSwapArt() {
  return !game || game.scene === 'title' || game.scene === 'hub' || game.scene === 'ending';
}
function tryApplyLoadedArt() {
  if (!pendingArtApply || !safeToSwapArt()) return;
  pendingArtApply = false;
  window.__ART_PENDING = false;
  try { resetSprites(); refreshArtCaches(); artApplied = true; window.__ART_APPLIED = true; } catch (e) { /* keep procedural art */ }
}
if (!params.has('noart')) {
  loadGeneratedArt().then((ok) => {
    if (ok) {
      pendingArtApply = true;
      window.__ART_PENDING = true;
      tryApplyLoadedArt();
    }
    window.__ART_LOADED = true;
  }).catch(() => { window.__ART_LOADED = true; });
}

const canvas = document.getElementById('view');
const ctx = canvas && canvas.getContext('2d');
if (!ctx) throw new Error('Canvas 2D is not available in this browser');
ctx.imageSmoothingEnabled = false;

const input = createInput({ target: window }).attach();
const audio = new Audio();
const settings = loadSettings();
if (settings.reduced) settings.shake = false;
audio.enabled = settings.sound !== false;

function onSettingsChange(s) {
  settings.shake = Boolean(s.shake);
  settings.reduced = Boolean(s.reduced);
  settings.sound = Boolean(s.sound);
  if (settings.reduced) settings.shake = false;
  audio.setEnabled(settings.sound);
  writeSettings(settings);
}

game = createGame({ input, audio, settings, onSettingsChange });
tryApplyLoadedArt();

function fitCanvas() {
  // Fill the viewport while preserving 16:9: no crop on narrow windows, no
  // letterbox bars on 1600x900 / 1024x576. Pixel edges stay hard via CSS
  // image-rendering: pixelated.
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
    if (portrait && !coarse) { sh.textContent = 'ROTATE WINDOW TO LANDSCAPE FOR READABLE TEXT'; sh.style.display = 'block'; }
    else if (portrait) sh.style.display = 'none';
    else { sh.textContent = 'SMALL WINDOW · RESIZE TO 960×540+ FOR READABLE TEXT'; sh.style.display = (vw < 960 || vh < 540) ? 'block' : 'none'; }
  }
}
window.addEventListener('resize', fitCanvas);
window.addEventListener('orientationchange', fitCanvas);
fitCanvas();

function unlock() { audio.ensure(); }
input.firstInput(unlock);
window.addEventListener('pointerdown', unlock);

let lastSr = '';
function updateSrStatus() {
  const el = document.getElementById('sr-status');
  if (!el) return;
  const g = game;
  let txt = '';
  if (g.scene === 'title') txt = g.overlay === 'mirror' ? 'Mirror of Night upgrade menu' : g.overlay === 'settings' ? 'Settings menu' : `Title menu. ${g.titleItems.map((i) => i.label).join(', ')}.`;
  else if (g.scene === 'hub') txt = `Mirror Hall hub. ${g.hub && g.hub.near ? g.hub.near.label + ' station. Press Enter.' : 'Walk to the Descent gate.'}`;
  else if (g.scene === 'dialogue' && g.dialogue) txt = `${g.dialogue.lines[g.dialogue.i].who}: ${g.dialogue.lines[g.dialogue.i].text}`;
  else if (g.scene === 'draft' && g.draft) txt = `Boon draft. ${g.draft.choices.map((c) => c.id).join(', ')}. Press 1, 2 or 3.`;
  else if (g.scene === 'ending') txt = 'Ending: The Moon Remembers. Press Enter to return to the Mirror Hall.';
  else if (g.overlay === 'pause') txt = `Paused. ${g.progress.skills.map((id) => id).join(', ') || 'No arts'}.`;
  else if (g.overlay === 'dead') txt = 'You died. Press Enter to return to the Mirror Hall.';
  else if (g.overlay === 'map') txt = 'Route map overlay. Press M or Escape to close.';
  else if (g.overlay === 'mirror') txt = 'Mirror of Night upgrade menu.';
  else if (g.scene === 'play') txt = `Stage ${g.stageIndex + 1} of 6. ${g.region ? g.region.name : ''}. Enemies: ${g.enemies.filter((e) => !e.dead).length}. HP ${g.player ? g.player.hp : 0} of ${g.player ? g.player.maxHp : 0}.`;
  if (txt !== lastSr) { lastSr = txt; el.textContent = txt; }
}
function renderFrame() {
  tryApplyLoadedArt();
  if (game.scene === 'title' && !game.overlay) audio.setTrack('title');
  drawFrame(ctx, game);
  updateSrStatus();
  audio.pump();
}
const loop = createLoop({
  tick(step) { game.tick(step); },
  render() { renderFrame(); },
});

if (params.has('step')) {
  loop.setManual(true);
  loop.advance(0);
} else {
  loop.start();
}

// ---------------------------------------------------------------------------
// Test hooks
// ---------------------------------------------------------------------------

function snapshot() {
  const g = game;
  const p = g.player;
  return {
    scene: g.scene,
    overlay: g.overlay,
    clock: +g.clock.toFixed(3),
    time: +g.time.toFixed(3),
    stage: g.stageIndex,
    region: g.region && g.region.id,
    kind: g.kind,
    room: g.bgId,
    player: p ? {
      x: Math.round(p.x), y: Math.round(p.y), hp: p.hp, maxHp: p.maxHp, state: p.state,
      form: p.form, bloom: Math.round(p.bloom), bloomT: +p.bloomT.toFixed(2), dash: p.dashCharges,
      skillLeft: [0, 1, 2].map((i) => { const id = g.progress.skills[i]; return id ? +((p.cds[id] || 0).toFixed(2)) : null; }),
    } : null,
    enemies: g.enemies.filter((e) => !e.dead).length,
    boss: g.boss ? { id: g.boss.bossId, hp: Math.round(g.boss.hp), maxHp: g.boss.maxHp, phase: g.boss.phase, state: g.boss.state } : null,
    draft: g.draft ? { kind: g.scene, choices: g.draft.choices.map((c) => c.id), cursor: g.draft.cursor } : null,
    dialogue: g.dialogue ? g.dialogue.id : null,
    skills: [...g.progress.skills],
    lv: { ...g.progress.lv },
    title: g.titleItems ? g.titleItems.map((i) => i.id) : [],
    clearPhase: g.clearPhase || null,
    gates: (g.gates || []).map((x) => ({ type: x.type, side: x.side, x: x.x, y: x.y, r: x.r })),
    clearedStage: g.progress.clearedStage ?? null,
    save: Boolean(g.save),
  };
}

window.__game = {
  game, input, loop, audio, settings,
  get scene() { return game.scene; },
  get overlay() { return game.overlay; },
  get player() { return game.player; },
  get boss() { return game.boss; },
  get roomId() { return game.bgId; },
  get stage() { return game.stageIndex; },
  get progress() { return game.progress; },
  get enemies() { return game.enemies; },
  get draft() { return game.draft; },
  get titleItems() { return game.titleItems; },
  press: (action) => input.press(action),
  hold: (action, on = true) => input.hold(action, on),
  release: () => input.releaseAll(),
  newGame: () => game.newGame(),
  continueGame: () => game.loadGame(),
  toTitle: () => game.goTitle(),
  startStage: (i, o) => game.startStage(i, o),
  retry: () => game.retryStage(),
  debug: game.debug,
};

window.__step = (n = 1) => {
  loop.setManual(true);
  loop.advance(n);
  return snapshot();
};
window.__snap = snapshot;
window.__KAGAMI_READY = true;
const bootBox = document.getElementById('boot-status');
if (bootBox) bootBox.style.display = 'none';
