// VESPER — app shell: loads the Blood/Wasm world, maps input, builds light sprites,
// and keeps the editorial HUD in step with the simulation.

import { createRenderer } from './render.js';
import { createAudio } from './audio.js';

const PHASE = { ATTRACT: 0, PLAYING: 1, LEG_CLEAR: 2, VICTORY: 3, DEFEAT: 4 };
const LEG_NAMES = ['Blue hour', 'Last light', 'First light'];
const LEG_ROMAN = ['I', 'II', 'III'];
const MODE_KEYS = { campaign: 0, endless: 1, daily: 2 };
const MODE_CYCLE = ['campaign', 'daily', 'endless'];
const FLARE_COOLDOWN = 5.0;
const FLARE_RADIUS = 313.0;
const PERFECT_RADIUS = 197.0;
const MAX_BIRDS = 8000;
const MAX_HAWKS = 8;
const MAX_MOTES = 16;
const WORLD_H = 1200;
const WORLD_MIN_ASPECT = 0.36;
const WORLD_MAX_ASPECT = 3.2;
const CLOUDHERD_PEAK = 3200;
const MAX_SPRITES = 1600;
const SPRITE_STRIDE = 14;
const STATS_COUNT = 36;
const FX = {
  EMBER: 1, EATEN: 2, FLARE: 3, STUN: 4, LEG_CLEAR: 5, DEFEAT: 6, VICTORY: 7, DIVE: 8, LEG_START: 9,
  BOSS: 10, PERFECT: 11, SHAPE: 12, COMET: 13, ROOST_OPEN: 14, BOSS_DOWN: 15, BANK: 16,
  SECOND_WIND: 17, RAIDER_STEAL: 18, RAIDER_DROP: 19,
  BLOOM: 20, RISE_READY: 21, ARC: 22, BOSS_ENRAGE: 23, BOSS_SIEGE: 24,
};
const FOLD_FLAG = 8;

const PLUMAGES = {
  ember: { name: 'Ember', unlock: 'Default plumage', swatch: '#ffb45a', warm: [1.0, 0.60, 0.26], hot: [1.0, 0.87, 0.60], coral: [1.0, 0.34, 0.20] },
  rose: { name: 'Rose', unlock: 'Reach dawn once', swatch: '#ff8fa3', warm: [1.0, 0.55, 0.48], hot: [1.0, 0.86, 0.80], coral: [0.96, 0.30, 0.44] },
  tide: { name: 'Tide', unlock: 'Grow the flock to 3,200', swatch: '#69e0d0', warm: [0.42, 0.84, 0.86], hot: [0.88, 0.98, 0.96], coral: [0.30, 0.60, 0.92] },
  dawn: { name: 'Dawn', unlock: 'Keep flying for 4 legs in Long Dusk', swatch: '#ffe6a0', warm: [1.0, 0.78, 0.46], hot: [1.0, 0.97, 0.84], coral: [1.0, 0.52, 0.34] },
};
const PLUMAGE_ORDER = ['ember', 'rose', 'tide', 'dawn'];
function hawkSpecies(i) { return i === 1 || i === 5 ? 'kestrel' : i === 2 ? 'merlin' : i === 3 ? 'warden' : i >= 6 ? 'raider' : 'goshawk'; }

const BLESSINGS = [
  { id: 0, name: 'Ribbon Cutter', text: 'While Folded, close diving hawks pull up. Costs breath; refills faster.' },
  { id: 1, name: 'Ember Lure', text: 'Embers drift to you; Bloom pulls harder but pauses breath regen.' },
  { id: 2, name: 'Roost Call', text: 'Roost needs 35% (70% early); lure narrows but pulls stronger.' },
  { id: 3, name: "Warden's Bane", text: 'A perfect Flare drives off the Warden at once; bonus grows by 50%.' },
  { id: 4, name: 'Rise Heart', text: 'Murmuration lasts longer and gathers wider, but returns slower.' },
  { id: 5, name: 'Glass Wing', text: 'Flare radius +18%, but Flare cools down 0.8s longer.' },
  { id: 6, name: 'Comet Chaser', text: 'Comets appear twice as often, pay 1.5×, and add chain time.' },
  { id: 7, name: 'Gale Reader', text: 'Wind pushes the star and flock 45% less.' },
  { id: 8, name: 'Tide Weaver', text: 'Rise holds 10s and each held ember adds +1.5s.' },
  { id: 9, name: "Magpie's Friend", text: 'Recovered steals pay triple cache; scares pay more.' },
  { id: 10, name: 'Emberbound', text: 'Each ember adds +6 birds, but ember score halves.' },
  { id: 11, name: 'Storm Rider', text: 'Folding inside a gale lane drains breath 40% slower.' },
];
const DAILY_MODIFIERS = [
  { id: 0, name: 'Gale Surge', blurb: 'Wider, stronger gales; folding inside a lane refills breath faster.' },
  { id: 1, name: 'Magpie Raid', blurb: 'Raiders hunt your embers from the first leg.' },
  { id: 2, name: 'Merlin Skies', blurb: 'Extra quick merlins; perfect windows wider and merlins 20% faster.' },
  { id: 3, name: 'Ember Rush', blurb: 'Chain window shrinks to 3.2s; embers bloom faster with +20% birds.' },
];
function dailyModifierFor(seed) { return (seed >>> 0) % DAILY_MODIFIERS.length; }

const params = new URLSearchParams(location.search);
const queryNumber = (key, fallback) => {
  const raw = params.get(key);
  if (raw === null) return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? v : fallback;
};
const $ = (id) => document.getElementById(id);
const el = {
  app: $('app'),
  stage: $('stage'),
  canvas: $('gl'),
  floaters: $('floaters'),
  boot: $('boot-screen'),
  bootMsg: $('boot-msg'),
  bootRetry: $('boot-retry'),
  title: $('title-screen'),
  clear: $('clear-screen'),
  clearBlessings: $('clear-blessings'),
  blessingOptions: $('blessing-options'),
  clearBlessingHint: $('clear-blessing-hint'),
  draft: $('draft-screen'),
  draftOptions: $('draft-options'),
  draftHint: $('draft-hint'),
  draftEyebrow: $('draft-eyebrow'),
  btnDraftSkip: $('btn-draft-skip'),
  clearActiveBlessings: $('clear-active-blessings'),
  pauseBlessings: $('pause-blessings'),
  victory: $('victory-screen'),
  defeat: $('defeat-screen'),
  pause: $('pause-screen'),
  share: $('share-screen'),
  hud: $('hud'),
  legLabel: $('leg-label'),
  duskFill: $('dusk-fill'),
  duskMarker: $('dusk-marker'),
  duskGoalHold: $('dusk-goal-hold'),
  duskGoalEarly: $('dusk-goal-early'),
  duskBar: $('dusk-bar'),
  roostGoal: $('roost-goal'),
  timeLeft: $('time-left'),
  score: $('score'),
  bestHud: $('best-hud'),
  flockPanel: document.querySelector('.flock-panel'),
  flockCount: $('flock-count'),
  comboBox: $('combo-box'),
  comboValue: $('combo-value'),
  comboLabel: document.querySelector('.combo-label'),
  comboFill: $('combo-fill'),
  flareBtn: $('flare-btn'),
  flareRing: $('flare-ring'),
  flareLabel: $('flare-label'),
  foldBtn: $('fold-btn'),
  foldRing: $('fold-ring'),
  foldLabel: $('fold-label'),
  foldKey: $('fold-key'),
  muteBtn: $('mute-btn'),
  pauseBtn: $('pause-btn'),
  fsBtn: $('fs-btn'),
  hint: $('hint'),
  hawkAlert: $('hawk-alert'),
  hawkAlertText: $('hawk-alert-text'),
  bossMeter: $('boss-meter'),
  bossPips: $('boss-pips'),
  bossLabel: $('boss-label'),
  hitFlash: $('hit-flash'),
  flareFlash: $('flare-flash'),
  srLive: $('sr-live'),
  titleBest: $('title-best'),
  titleBestWrap: $('title-best-wrap'),
  titleBestLabel: $('title-best-label'),
  titleModeNote: $('title-mode-note'),
  modeTabs: [...document.querySelectorAll('.mode-tab')],
  modeDailyDate: $('mode-daily-date'),
  modeEndlessBest: $('mode-endless-best'),
  plumageButtons: [...document.querySelectorAll('.plumage-btn')],
  plumageStatus: $('plumage-status'),
  btnStart: $('btn-start'),
  btnStartLabel: $('btn-start-label'),
  clearEyebrow: $('clear-eyebrow'),
  clearTitle: $('clear-title'),
  clearNote: $('clear-note'),
  clearBirds: $('clear-birds'),
  clearBonus: $('clear-bonus'),
  clearScore: $('clear-score'),
  btnContinue: $('btn-continue'),
  btnContinueLabel: $('btn-continue-label'),
  victoryEyebrow: $('victory-eyebrow'),
  victoryTitle: $('victory-title'),
  victoryNote: $('victory-note'),
  victoryNewBest: $('victory-newbest'),
  victoryNext: $('victory-next'),
  victoryScore: $('victory-score'),
  victoryBest: $('victory-best'),
  victoryPeak: $('victory-peak'),
  victoryEmbers: $('victory-embers'),
  victoryLost: $('victory-lost'),
  victoryFlares: $('victory-flares'),
  victoryPerfects: $('victory-perfects'),
  victoryMedals: $('victory-medals'),
  victoryMedalNote: $('victory-medal-note'),
  victoryUnlocks: $('victory-unlocks'),
  btnAgain: $('btn-again'),
  btnVictoryEndless: $('btn-victory-endless'),
  btnVictoryTitle: $('btn-victory-title'),
  btnShareVictory: $('btn-share-victory'),
  defeatEyebrow: $('defeat-eyebrow'),
  defeatSep: $('defeat-sep'),
  defeatLeg: $('defeat-leg'),
  defeatScoreLabel: $('defeat-score-label'),
  defeatBestLabel: $('defeat-best-label'),
  defeatEmbersLabel: $('defeat-embers-label'),
  defeatTitle: $('defeat-title'),
  defeatNote: $('defeat-note'),
  defeatStats: $('defeat-stats'),
  defeatScore: $('defeat-score'),
  defeatBest: $('defeat-best'),
  defeatEmbers: $('defeat-embers'),
  defeatLegs: $('defeat-legs'),
  defeatMedals: $('defeat-medals'),
  defeatMedalNote: $('defeat-medal-note'),
  defeatUnlocks: $('defeat-unlocks'),
  defeatNext: $('defeat-next'),
  btnRetry: $('btn-retry'),
  btnDefeatTitle: $('btn-defeat-title'),
  btnShareDefeat: $('btn-share-defeat'),
  btnResume: $('btn-resume'),
  btnRestart: $('btn-restart'),
  btnQuit: $('btn-quit'),
  optSoften: $('opt-soften'),
  optContrast: $('opt-contrast'),
  optCalm: $('opt-calm'),
  shareCanvas: $('share-canvas'),
  btnShareDownload: $('btn-share-download'),
  btnShareCopy: $('btn-share-copy'),
  btnShareClose: $('btn-share-close'),
  shareStatus: $('share-status'),
};

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const coarsePointerQuery = window.matchMedia('(hover: none), (pointer: coarse)');

const S = {
  mode: 'loading',
  pausedFrom: null,
  worldW: 1920,
  worldH: 1200,
  cssW: 1,
  cssH: 1,
  quality: 1.0,
  fixedQuality: params.get('quality') === 'high' || params.get('quality') === 'low',
  clock: 0,
  visualTime: 0,
  lastFrame: 0,
  raf: 0,
  reduced: reducedMotionQuery.matches || params.get('reduced') === '1',
  coarse: coarsePointerQuery.matches,
  aimX: 800,
  aimY: 420,
  aimActive: false,
  aimSource: 'none',
  keys: new Set(),
  flareQueued: false,
  foldTouch: false,
  mouseFold: false,
  gamepadFold: false,
  stats: new Float32Array(STATS_COUNT),
  lastStats: '',
  best: 0,
  dailyBest: 0,
  dailyBestDate: '',
  dailyDate: '',
  dailySeed: 0,
  endlessBest: { legs: 0, score: 0 },
  unlocked: new Set(['ember']),
  newUnlocks: [],
  plumage: 'ember',
  runCounter: 0,
  runMode: 'campaign',
  selectedMode: 'campaign',
  currentRunSeed: 0,
  newBest: false,
  storedBestBefore: 0,
  score: 0,
  leg: 1,
  lastLegLabel: '',
  lastTimeText: '',
  lastScoreText: '',
  lastFlockText: '',
  lastFlareText: '',
  lastFlareReady: -1,
  lastFlareDeg: -1,
  lastFoldLabel: '',
  lastFoldDeg: -1,
  lastFoldState: '',
  lastBossText: '',
  hintUntil: 0,
  hintText: '',
  hitFlash: 0,
  flareFlash: 0,
  wispGlow: 0,
  flareBoost: 0,
  duskVisual: 0.14,
  dawnVisual: 0,
  roostVisual: 0,
  rainVisual: 0,
  lightning: 0,
  lastLightningBeat: -1,
  slowmo: 0,
  blockedRoostWarned: false,
  slowWindows: 0,
  fastWindows: 0,
  perfAccum: 0,
  perfSq: 0,
  perfWork: 0,
  perfFrames: 0,
  lastDiveHint: -100,
  lastBossHint: -100,
  lastAimHintDone: false,
  lowWarned: false,
  pausedRendered: false,
  seed: null,
  sim: null,
  renderer: null,
  audio: null,
  touch: null,
  hidden: false,
  soften: false,
  contrast: false,
  calm: false,
  gamepadPrev: {},
  gamepadSeen: false,
  lastSummary: null,
  shareOpen: false,
  shareReturnFocus: null,
  tutorialFlags: {},
  audioFrame: 0,
  dailyModifier: 0,
  blessings: [],
  pendingBlessings: [],
  selectedBlessing: -1,
  lastRoostNeed: 0,
};

// ── Visual effects generated on the JS side (purely decorative) ───────────────────────────────

const VFX = {
  particles: [],
  rings: [],
  wispTrail: [],
  hawkTrails: [[], [], [], [], [], [], [], []],
  ambient: [],
  lastTrailAt: 0,
  lastWindAt: 0,
  lastBankAt: 0,
};

const COLORS = {
  gold: [1.0, 0.78, 0.42],
  cream: [1.0, 0.93, 0.78],
  coral: [1.0, 0.48, 0.36],
  crimson: [1.0, 0.28, 0.24],
  violet: [0.66, 0.55, 0.95],
  teal: [0.52, 0.86, 0.82],
  ember: [1.0, 0.62, 0.25],
  storm: [0.62, 0.74, 1.0],
};

function plumageNow() { return PLUMAGES[S.plumage] || PLUMAGES.ember; }

// Small deterministic hash helpers (daily seed, share card, lightning).
function fnv1a(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
function utcDateStr() { return new Date().toISOString().slice(0, 10); }
function prettyDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
function mix32(a, b) {
  let h = (a ^ Math.imul(b >>> 0, 0x9e3779b9)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0 || 1;
}

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const easeOutQuad = (x) => 1 - (1 - clamp(x, 0, 1)) * (1 - clamp(x, 0, 1));

function initAmbient() {
  VFX.ambient.length = 0;
  const n = S.reduced ? 14 : 28;
  for (let i = 0; i < n; i++) {
    VFX.ambient.push({
      x: Math.random() * S.worldW,
      y: Math.random() * S.worldH,
      z: rnd(0.35, 1.0),
      phase: rnd(0, Math.PI * 2),
      drift: rnd(4, 14),
      warm: Math.random() < 0.7,
    });
  }
}

function spawnParticle(p) {
  if (VFX.particles.length > 520) VFX.particles.splice(0, VFX.particles.length - 500);
  VFX.particles.push({
    x: p.x, y: p.y,
    vx: p.vx || 0, vy: p.vy || 0,
    life: p.life, maxLife: p.life,
    size: p.size,
    color: p.color || COLORS.gold,
    alpha: p.alpha ?? 0.9,
    kind: p.kind ?? 4,
    rot: p.rot || 0,
    rotV: p.rotV || 0,
    stretch: p.stretch || 1,
    drag: p.drag ?? 1.8,
    gravity: p.gravity ?? 0,
  });
}

function burstEmber(x, y, combo) {
  const n = 12 + Math.min(10, combo * 2);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(45, 190) * (0.75 + combo * 0.035);
    spawnParticle({
      x: x + rnd(-5, 5), y: y + rnd(-5, 5),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 25,
      life: rnd(0.38, 0.88) * (0.9 + combo * 0.02),
      size: rnd(3.5, 8.5), kind: Math.random() < 0.45 ? 5 : 4,
      color: pick([COLORS.gold, COLORS.cream, COLORS.ember]),
      alpha: rnd(0.65, 1.0), drag: 2.2, gravity: -24,
    });
  }
  VFX.rings.push({ x, y, r0: 16, r1: 74 + combo * 4, age: 0, dur: 0.42, color: COLORS.gold, alpha: 0.7, width: 1.0 });
}

function burstEaten(x, y) {
  for (let i = 0; i < 11; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(40, 175);
    spawnParticle({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 12,
      life: rnd(0.32, 0.72), size: rnd(3.5, 8),
      kind: 4, color: pick([COLORS.crimson, COLORS.coral, [0.6, 0.25, 0.32]]),
      alpha: rnd(0.55, 0.95), drag: 2.4, gravity: 20,
      rot: a, rotV: rnd(-4, 4), stretch: rnd(1.3, 2.2),
    });
  }
  VFX.rings.push({ x, y, r0: 8, r1: 44, age: 0, dur: 0.35, color: COLORS.crimson, alpha: 0.5, width: 0.8 });
}

function burstStun(x, y) {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(50, 200);
    spawnParticle({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: rnd(0.45, 0.95), size: rnd(4, 9), kind: 5,
      color: pick([COLORS.cream, COLORS.gold, COLORS.violet]), alpha: 0.95,
      drag: 2.2, gravity: -8,
    });
  }
}

function burstClear(x, y) {
  const cols = [COLORS.gold, COLORS.cream, COLORS.coral, COLORS.teal];
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(70, 360);
    spawnParticle({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      life: rnd(0.7, 1.6), size: rnd(4, 11), kind: Math.random() < 0.5 ? 5 : 4,
      color: pick(cols), alpha: rnd(0.6, 1), drag: 1.35, gravity: -16,
      rot: a, rotV: rnd(-3, 3), stretch: rnd(1.0, 1.8),
    });
  }
  VFX.rings.push({ x, y, r0: 40, r1: 560, age: 0, dur: 1.3, color: COLORS.cream, alpha: 0.7, width: 1.2 });
  VFX.rings.push({ x, y, r0: 20, r1: 360, age: 0, dur: 0.95, color: COLORS.gold, alpha: 0.55, width: 1.0 });
  VFX.rings.push({ x, y, r0: 10, r1: 230, age: 0, dur: 0.7, color: COLORS.coral, alpha: 0.45, width: 1.0 });
  VFX.flareFlash = Math.max(VFX.flareFlash, 0.85);
  VFX.flareBoost = Math.max(VFX.flareBoost, 1.6);
}

function burstComet(x, y, combo) {
  const pl = plumageNow();
  const cols = [COLORS.gold, COLORS.cream, COLORS.ember, pl.warm];
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(70, 310) * (0.85 + combo * 0.03);
    spawnParticle({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
      life: rnd(0.55, 1.25), size: rnd(4, 11), kind: Math.random() < 0.5 ? 5 : 4,
      color: pick(cols), alpha: rnd(0.7, 1), drag: 1.9, gravity: -20,
      rot: a, rotV: rnd(-3.5, 3.5), stretch: rnd(1.1, 2.2),
    });
  }
  VFX.rings.push({ x, y, r0: 20, r1: 134 + combo * 5, age: 0, dur: 0.55, color: COLORS.gold, alpha: 0.8, width: 1.2 });
  VFX.rings.push({ x, y, r0: 10, r1: 78, age: 0, dur: 0.38, color: COLORS.cream, alpha: 0.65, width: 1.0 });
  VFX.flareBoost = Math.max(VFX.flareBoost, 0.8);
  VFX.flareFlash = Math.max(VFX.flareFlash, 0.3);
}

function burstPerfect(x, y) {
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(90, 340);
    spawnParticle({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: rnd(0.45, 0.95), size: rnd(4, 10), kind: 5,
      color: pick([COLORS.cream, COLORS.gold, [1.0, 0.86, 0.55]]), alpha: 1, drag: 2.4, gravity: -12,
    });
  }
  VFX.rings.push({ x, y, r0: 14, r1: 110, age: 0, dur: 0.42, color: COLORS.cream, alpha: 0.95, width: 1.3 });
  VFX.flareFlash = Math.max(VFX.flareFlash, 0.35);
}

function burstShape(x, y, kind) {
  const pl = plumageNow();
  const cols = [pl.warm, pl.hot, COLORS.gold, COLORS.cream, pl.coral];
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(80, 420);
    spawnParticle({
      x: x + Math.cos(a) * rnd(20, 80), y: y + Math.sin(a) * rnd(20, 80),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
      life: rnd(0.7, 1.6), size: rnd(4, 11), kind: Math.random() < 0.5 ? 5 : 4,
      color: pick(cols), alpha: rnd(0.65, 1), drag: 1.35, gravity: -12,
      rot: a, rotV: rnd(-3, 3), stretch: rnd(1.1, 2.0),
    });
  }
  VFX.rings.push({ x, y, r0: 30, r1: 430, age: 0, dur: 1.15, color: COLORS.gold, alpha: 0.6, width: 1.3 });
  VFX.rings.push({ x, y, r0: 16, r1: 280, age: 0, dur: 0.85, color: pl.hot, alpha: 0.5, width: 1.0 });
  VFX.flareBoost = Math.max(VFX.flareBoost, 1.4);
}

function burstBossDown(x, y) {
  const cols = [COLORS.gold, COLORS.cream, COLORS.violet, [1.0, 0.72, 0.42]];
  for (let i = 0; i < 38; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(90, 460);
    spawnParticle({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: rnd(0.6, 1.5), size: rnd(4, 12), kind: Math.random() < 0.55 ? 5 : 4,
      color: pick(cols), alpha: rnd(0.7, 1), drag: 1.6, gravity: -10,
      rot: a, rotV: rnd(-4, 4), stretch: rnd(1.1, 2.0),
    });
  }
  VFX.rings.push({ x, y, r0: 20, r1: 330, age: 0, dur: 0.9, color: COLORS.cream, alpha: 0.85, width: 1.4 });
  VFX.rings.push({ x, y, r0: 10, r1: 220, age: 0, dur: 0.7, color: [0.82, 0.56, 1.0], alpha: 0.7, width: 1.2 });
  VFX.flareBoost = Math.max(VFX.flareBoost, 1.2);
  VFX.flareFlash = Math.max(VFX.flareFlash, 0.5);
}

function burstBossSpawn(x, y) {
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(40, 210);
    spawnParticle({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 30,
      life: rnd(0.5, 1.2), size: rnd(4, 10), kind: 5,
      color: pick([[0.72, 0.40, 1.0], COLORS.crimson, COLORS.violet]), alpha: 0.85, drag: 1.8, gravity: 30,
    });
  }
  VFX.rings.push({ x, y, r0: 10, r1: 190, age: 0, dur: 0.8, color: [0.74, 0.42, 1.0], alpha: 0.6, width: 1.2 });
}

function burstRoostOpen(x, y) {
  const cols = [COLORS.gold, COLORS.cream, COLORS.ember, COLORS.teal];
  for (let i = 0; i < 36; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(40, 280);
    spawnParticle({
      x: x + Math.cos(a) * 30, y: y + Math.sin(a) * 20,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
      life: rnd(0.7, 1.5), size: rnd(4, 10), kind: Math.random() < 0.5 ? 5 : 4,
      color: pick(cols), alpha: rnd(0.6, 1), drag: 1.5, gravity: -18,
      rot: a, rotV: rnd(-3, 3), stretch: rnd(1.1, 1.8),
    });
  }
  VFX.rings.push({ x, y, r0: 24, r1: 380, age: 0, dur: 1.2, color: COLORS.gold, alpha: 0.65, width: 1.3 });
  VFX.flareBoost = Math.max(VFX.flareBoost, 1.0);
}

function burstBank(x, y) {
  for (let i = 0; i < 7; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(18, 85);
    spawnParticle({
      x: x + rnd(-34, 34), y: y + rnd(-26, 26),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 16,
      life: rnd(0.45, 0.95), size: rnd(3, 7), kind: Math.random() < 0.5 ? 5 : 4,
      color: pick([COLORS.gold, COLORS.cream, COLORS.ember]), alpha: 0.85, drag: 1.8, gravity: -10,
    });
  }
}

function wispDust(dt) {
  if (S.mode !== 'playing' && S.mode !== 'title' && S.mode !== 'legClear') return;
  VFX.lastTrailAt += dt;
  const gap = S.mode === 'title' ? 0.05 : 0.032;
  while (VFX.lastTrailAt >= gap) {
    VFX.lastTrailAt -= gap;
    const a = Math.random() * Math.PI * 2;
    const r = rnd(6, 26);
    spawnParticle({
      x: S.stats.length ? simWispX() + Math.cos(a) * r : S.worldW / 2,
      y: simWispY() + Math.sin(a) * r,
      vx: rnd(-18, 18), vy: rnd(8, 44),
      life: rnd(0.5, 1.25), size: rnd(2.2, 5.5), kind: 4,
      color: pick([COLORS.gold, COLORS.cream, COLORS.ember]),
      alpha: rnd(0.35, 0.75), drag: 1.4, gravity: 22,
      rot: rnd(0, 6.28), rotV: rnd(-2, 2), stretch: rnd(1.0, 1.8),
    });
  }
}

// The guiding star's exact position is kept fresh from Blood's `vesper_read_focus` after
// every step, so light, dust and the background pool line up with the simulation.
function simWispX() { return S.sim ? S.sim.focus[0] : S.worldW * 0.5; }
function simWispY() { return S.sim ? S.sim.focus[1] : S.worldH * 0.48; }

// ── Floaters & announcements ──────────────────────────────────────────────────────────────────

const floaterPool = [];
function addFloater(worldX, worldY, text, variant = '') {
  const node = document.createElement('span');
  node.className = `floater ${variant}`.trim();
  node.innerHTML = text;
  node.style.left = `${clamp(worldX / S.worldW, 0.04, 0.96) * 100}%`;
  node.style.top = `${clamp(worldY / S.worldH, 0.06, 0.94) * 100}%`;
  el.floaters.appendChild(node);
  floaterPool.push(node);
  while (floaterPool.length > 12) {
    const old = floaterPool.shift();
    old.remove();
  }
  node.addEventListener('animationend', () => {
    const i = floaterPool.indexOf(node);
    if (i >= 0) floaterPool.splice(i, 1);
    node.remove();
  });
}

let srTimer = 0;
function announce(text) {
  if (!el.srLive) return;
  el.srLive.textContent = '';
  clearTimeout(srTimer);
  srTimer = setTimeout(() => { el.srLive.textContent = text; }, 30);
}

function fmt(n) {
  return Math.round(n).toLocaleString('en-US');
}

// ── Loading the Blood/WebAssembly world ───────────────────────────────────────────────────────

async function loadSim() {
  const url = new URL('vesper.wasm?v=2.0.0', location.href).href;
  let instance;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Wasm request failed (${res.status})`);
    if (WebAssembly.instantiateStreaming) {
      try {
        const out = await WebAssembly.instantiateStreaming(res.clone(), {});
        instance = out.instance;
      } catch {
        const bytes = await res.arrayBuffer();
        instance = await WebAssembly.instantiate(bytes, {});
      }
    } else {
      const bytes = await res.arrayBuffer();
      instance = await WebAssembly.instantiate(bytes, {});
    }
  } catch (err) {
    throw new Error(`Could not load the Blood/Wasm world: ${err.message || err}`);
  }
  const e = instance.exports || instance;
  if (typeof e.__wasm_call_ctors === 'function') e.__wasm_call_ctors();
  const stateBytes = e.vesper_state_bytes() >>> 0;
  const statePtr = e.blood_alloc(stateBytes, 16) >>> 0;
  const fxFloats = 4 + 4 * 64;
  const fxPtr = e.blood_alloc(fxFloats * 4, 16) >>> 0;
  const statsPtr = e.blood_alloc(STATS_COUNT * 4, 16) >>> 0;
  const focusPtr = e.blood_alloc(8, 16) >>> 0;
  if (!statePtr || !fxPtr || !statsPtr || !focusPtr) throw new Error('The Wasm world could not allocate its memory.');
  const hawkOffset = e.vesper_hawk_offset() >>> 0;
  const moteOffset = e.vesper_mote_offset() >>> 0;
  const stateU8 = new Uint8Array(e.memory.buffer, statePtr, stateBytes);
  stateU8.fill(0);
  S.seed = makeAttractSeed();
  e.vesper_init(statePtr, S.seed, S.worldW, S.worldH);
  e.vesper_read_focus(statePtr, focusPtr, 2);

  const bridge = {
    e, stateBytes, statePtr, fxPtr, fxFloats, statsPtr, focusPtr, hawkOffset, moteOffset,
    focus: new Float32Array(e.memory.buffer, focusPtr, 2),
    birds: new Float32Array(e.memory.buffer, statePtr, MAX_BIRDS * 8),
    hawks: new Float32Array(e.memory.buffer, statePtr + hawkOffset, MAX_HAWKS * 8),
    motes: new Float32Array(e.memory.buffer, statePtr + moteOffset, MAX_MOTES * 8),
    blessingOption(idx) { return (e.vesper_blessing_option ? e.vesper_blessing_option(statePtr, idx >>> 0) : 0) >>> 0; },
    takeBlessing(idx) { return (e.vesper_take_blessing ? (e.vesper_take_blessing(statePtr, idx >>> 0) || 0) : 0) >>> 0; },
    blessings() { return (e.vesper_blessings ? (e.vesper_blessings(statePtr) || 0) : 0) >>> 0; },
    setModifier(m) { if (e.vesper_set_modifier) e.vesper_set_modifier(statePtr, m >>> 0); },
    modifier() { return (e.vesper_modifier ? (e.vesper_modifier(statePtr) || 0) : 0) >>> 0; },
    fx: new Float32Array(e.memory.buffer, fxPtr, fxFloats),
    stats: new Float32Array(e.memory.buffer, statsPtr, STATS_COUNT),
    refreshViews() {
      this.birds = new Float32Array(e.memory.buffer, statePtr, MAX_BIRDS * 8);
      this.hawks = new Float32Array(e.memory.buffer, statePtr + hawkOffset, MAX_HAWKS * 8);
      this.motes = new Float32Array(e.memory.buffer, statePtr + moteOffset, MAX_MOTES * 8);
      this.fx = new Float32Array(e.memory.buffer, fxPtr, fxFloats);
      this.stats = new Float32Array(e.memory.buffer, statsPtr, STATS_COUNT);
      this.focus = new Float32Array(e.memory.buffer, focusPtr, 2);
    },
    read() {
      e.vesper_read_stats(statePtr, statsPtr, STATS_COUNT);
      e.vesper_read_focus(statePtr, focusPtr, 2);
      S.stats.set(this.stats);
    },
    init(seed) {
      new Uint8Array(e.memory.buffer, statePtr, stateBytes).fill(0);
      e.vesper_init(statePtr, seed >>> 0, S.worldW, S.worldH);
      this.refreshViews();
      this.read();
    },
    seedRun(seed) {
      e.vesper_seed_run(statePtr, seed >>> 0);
    },
    start() {
      e.vesper_start(statePtr, fxPtr, fxFloats);
      this.read();
    },
    startMode(modeNum) {
      e.vesper_start_mode(statePtr, modeNum >>> 0, fxPtr, fxFloats);
      this.read();
    },
    next() {
      e.vesper_next(statePtr, fxPtr, fxFloats);
      this.read();
    },
    resize(w, h) {
      e.vesper_resize(statePtr, w, h);
      e.vesper_read_focus(statePtr, focusPtr, 2);
    },
    step(dt, ax, ay, flags) {
      const n = e.vesper_step(statePtr, dt, ax, ay, flags, fxPtr, fxFloats) >>> 0;
      this.read();
      return n;
    },
  };
  return bridge;
}

function makeAttractSeed() {
  const q = queryNumber('seed', -1);
  if (q >= 0) return (q >>> 0) || 1;
  const t = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  return t || 1;
}

function nextRunSeed(mode) {
  if (mode === 'daily') return S.dailySeed || 1;
  const q = queryNumber('seed', -1);
  S.runCounter += 1;
  if (q >= 0) return mix32((q >>> 0) || 1, S.runCounter * (mode === 'endless' ? 37 : 17));
  const t = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  return t || 1;
}

// ── Screen and overlay management ─────────────────────────────────────────────────────────────

const OVERLAYS = ['title', 'clear', 'victory', 'defeat', 'pause', 'share', 'draft'];
const overlayEls = { title: el.title, clear: el.clear, victory: el.victory, defeat: el.defeat, pause: el.pause, share: el.share, draft: el.draft };

function hideOverlays() {
  for (const key of OVERLAYS) overlayEls[key].hidden = true;
}

function showOverlay(key, focusTarget) {
  hideOverlays();
  overlayEls[key].hidden = false;
  // restart the entrance animation
  const node = overlayEls[key];
  node.style.animation = 'none';
  void node.offsetWidth;
  node.style.animation = '';
  if (focusTarget) {
    requestAnimationFrame(() => {
      try { focusTarget.focus({ preventScroll: true }); } catch { /* ignore */ }
    });
  }
}

function setMode(mode) {
  S.mode = mode;
  el.app.dataset.screen = mode;
  if (mode !== 'playing') {
    S.keys.clear();
    S.foldTouch = false;
    S.mouseFold = false;
    S.gamepadFold = false;
    if (el.hawkAlert) el.hawkAlert.classList.remove('show');
    window.clearTimeout(alertTimer);
  }
}

function showBootError(message) {
  setMode('error');
  if (el.bootMsg) el.bootMsg.textContent = message;
  if (el.bootRetry) el.bootRetry.hidden = false;
  if (el.boot) el.boot.hidden = false;
}

// ── Bests, unlocks and the title's mode / plumage controls ─────────────────────────────────────

function loadMemory() {
  try { S.best = Math.max(0, Number(localStorage.getItem('vesper.best.v1') || '0') || 0); } catch { S.best = 0; }
  try {
    const d = JSON.parse(localStorage.getItem('vesper.daily.v1') || '{}');
    if (d && d.date === S.dailyDate && Number.isFinite(Number(d.best))) S.dailyBest = Number(d.best);
    S.dailyBestDate = d && d.date === S.dailyDate ? S.dailyDate : '';
  } catch { S.dailyBest = 0; S.dailyBestDate = ''; }
  try {
    const e = JSON.parse(localStorage.getItem('vesper.endless.v1') || '{}');
    S.endlessBest = { legs: Math.max(0, e.legs | 0), score: Math.max(0, e.score | 0) };
  } catch { S.endlessBest = { legs: 0, score: 0 }; }
  try {
    const raw = localStorage.getItem('vesper.unlocked.v1') || '';
    S.unlocked = new Set(['ember']);
    for (const key of raw.split(',')) if (PLUMAGES[key]) S.unlocked.add(key);
  } catch { S.unlocked = new Set(['ember']); }
  let saved = 'ember';
  try { saved = localStorage.getItem('vesper.plumage.v1') || 'ember'; } catch { saved = 'ember'; }
  S.plumage = S.unlocked.has(saved) ? saved : 'ember';
}

function saveNumber(key, value) { try { localStorage.setItem(key, String(value)); } catch { /* private mode */ } }
function saveDailyBest() { try { localStorage.setItem('vesper.daily.v1', JSON.stringify({ date: S.dailyDate, best: S.dailyBest })); } catch { /* ignore */ } }
function saveEndlessBest() { try { localStorage.setItem('vesper.endless.v1', JSON.stringify(S.endlessBest)); } catch { /* ignore */ } }
function saveUnlocked() { try { localStorage.setItem('vesper.unlocked.v1', [...S.unlocked].join(',')); } catch { /* ignore */ } }

function grantUnlock(key) {
  if (!PLUMAGES[key] || S.unlocked.has(key)) return false;
  S.unlocked.add(key);
  S.newUnlocks.push(key);
  saveUnlocked();
  return true;
}

function modeBestLabel(mode) {
  if (mode === 'daily') return 'Best today';
  if (mode === 'endless') return 'Best run';
  return 'Best flight';
}

function dailyMod() {
  return DAILY_MODIFIERS[S.dailyModifier] || DAILY_MODIFIERS[0];
}
function hasBlessing(id) {
  return S.blessings.includes(id);
}
function roostNeeds() {
  const call = hasBlessing(2);
  return { need: call ? 35 : 45, early: call ? 70 : 80 };
}

function syncBlessingSummary() {
  const names = S.blessings.map((id) => BLESSINGS[id] && BLESSINGS[id].name).filter(Boolean);
  if (el.clearActiveBlessings) {
    el.clearActiveBlessings.hidden = names.length === 0;
    el.clearActiveBlessings.textContent = names.length ? `Blessings this flight: ${names.join(' · ')}` : '';
  }
  if (el.pauseBlessings) {
    el.pauseBlessings.hidden = names.length === 0;
    el.pauseBlessings.textContent = names.length ? `Blessings: ${names.join(' · ')}` : '';
  }
}

function clearPendingBlessings() {
  S.pendingBlessings = [];
  S.selectedBlessing = -1;
  if (el.blessingOptions) el.blessingOptions.innerHTML = '';
  if (el.clearBlessings) el.clearBlessings.hidden = true;
  if (el.draftOptions) el.draftOptions.innerHTML = '';
  syncBlessingSummary();
}

function applyBlessing(index) {
  if (!S.sim || !S.pendingBlessings.length) return false;
  const pick = index >= 0 && index < S.pendingBlessings.length ? S.pendingBlessings[index] : S.pendingBlessings[0];
  const code = S.sim.takeBlessing(pick.index);
  if (code > 0 && !S.blessings.includes(code - 1)) S.blessings.push(code - 1);
  clearPendingBlessings();
  return code > 0;
}

function readPendingBlessings() {
  const offers = [];
  if (S.sim) {
    for (let i = 0; i < 3; i++) {
      const code = S.sim.blessingOption(i);
      if (code > 0) {
        const b = BLESSINGS[code - 1];
        if (b) offers.push({ ...b, index: i });
      }
    }
  }
  S.pendingBlessings = offers;
  S.selectedBlessing = -1;
  return offers;
}

function renderBlessingCards(wrap, onPick) {
  if (!wrap) return;
  wrap.innerHTML = '';
  S.pendingBlessings.forEach((b, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'blessing-card';
    btn.dataset.blessing = String(b.id);
    btn.setAttribute('aria-pressed', 'false');
    btn.title = `${b.name} — ${b.text}`;
    btn.setAttribute('aria-label', `${b.name} blessing. ${b.text}`);
    btn.innerHTML = `<span class="blessing-name">${b.name}</span><span class="blessing-text">${b.text}</span>`;
    btn.addEventListener('click', () => onPick(i));
    wrap.appendChild(btn);
  });
}

function highlightBlessing(index) {
  S.selectedBlessing = index;
  [el.blessingOptions, el.draftOptions].forEach((wrap) => {
    if (!wrap) return;
    [...wrap.querySelectorAll('.blessing-card')].forEach((node, j) => {
      const on = j === index;
      node.classList.toggle('selected', on);
      node.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) { try { node.focus({ preventScroll: true }); } catch { /* ignore */ } }
    });
  });
}

function renderBlessingOptions() {
  const wrap = el.blessingOptions;
  if (!wrap) return;
  if (!S.pendingBlessings.length) {
    wrap.innerHTML = '';
    if (el.clearBlessings) el.clearBlessings.hidden = true;
    return;
  }
  if (el.clearBlessings) el.clearBlessings.hidden = false;
  if (el.clearBlessingHint) el.clearBlessingHint.textContent = 'Choose one to fly on — Continue skips the blessing.';
  renderBlessingCards(wrap, (i) => {
    if (S.mode !== 'legClear' || !S.pendingBlessings.length) return;
    highlightBlessing(i);
    if (S.audio) S.audio.uiTick(0);
    if (applyBlessing(i)) continueFlight();
  });
  syncBlessingSummary();
}

function renderDraftOptions() {
  if (!el.draftOptions) return;
  const dmod = dailyMod();
  if (el.draftEyebrow) {
    el.draftEyebrow.textContent = S.runMode === 'daily' ? `Daily Dusk · ${dmod.name} · choose a blessing` : 'Choose a blessing for this flight';
  }
  if (el.draftHint) el.draftHint.textContent = 'Pick one, or skip and fly plain. Keys 1–3 work too.';
  renderBlessingCards(el.draftOptions, (i) => {
    if (S.mode !== 'draft' || !S.pendingBlessings.length) return;
    highlightBlessing(i);
    if (S.audio) S.audio.uiTick(0);
    confirmDraft(i);
  });
}

function refreshTitleUi() {
  // mode tabs
  for (const tab of el.modeTabs) {
    const active = tab.dataset.mode === S.selectedMode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.tabIndex = active ? 0 : -1;
  }
  if (el.modeDailyDate) el.modeDailyDate.textContent = prettyDate(S.dailyDate);
  if (el.modeEndlessBest) el.modeEndlessBest.textContent = S.endlessBest.legs > 0 ? `${S.endlessBest.legs} legs` : 'No dawn';
  const dmod = dailyMod();
  const notes = {
    campaign: 'Three legs to dawn. Wind, goshawks, merlins and the Warden rise with the night; keep 200 starlings aloft.',
    daily: `Same dusk for everyone today (${prettyDate(S.dailyDate)}). Twist: ${dmod.name} — ${dmod.blurb} One shared seed, one best score.`,
    endless: 'No dawn, only the long dusk. Every third leg wakes the Warden; how many nights can you keep?',
  };
  if (el.titleModeNote) el.titleModeNote.textContent = notes[S.selectedMode] || notes.campaign;
  const labels = { campaign: 'Begin the flight', daily: 'Fly today’s dusk', endless: 'Enter the long dusk' };
  if (el.btnStartLabel) el.btnStartLabel.textContent = labels[S.selectedMode] || labels.campaign;
  else if (el.btnStart && el.btnStart.firstElementChild) el.btnStart.firstElementChild.textContent = labels[S.selectedMode] || labels.campaign;

  // best line depends on the selected mode
  let showBest = false;
  let bestText = '';
  if (S.selectedMode === 'campaign') {
    showBest = S.best > 0; bestText = fmt(S.best);
  } else if (S.selectedMode === 'daily') {
    showBest = S.dailyBest > 0; bestText = fmt(S.dailyBest);
  } else if (S.endlessBest.legs > 0) {
    showBest = true; bestText = `${S.endlessBest.legs} legs · ${fmt(S.endlessBest.score)}`;
  }
  if (el.titleBestWrap) el.titleBestWrap.hidden = !showBest;
  if (el.titleBestLabel) el.titleBestLabel.textContent = modeBestLabel(S.selectedMode);
  if (el.titleBest) el.titleBest.textContent = bestText;

  // plumage swatches
  for (const btn of el.plumageButtons) {
    const key = btn.dataset.plumage;
    const pl = PLUMAGES[key];
    if (!pl) continue;
    const unlocked = S.unlocked.has(key);
    const selected = S.plumage === key;
    btn.classList.toggle('selected', selected);
    btn.classList.toggle('locked', !unlocked);
    btn.disabled = false;
    btn.removeAttribute('disabled');
    btn.setAttribute('aria-disabled', unlocked ? 'false' : 'true');
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    btn.setAttribute('aria-label', `${pl.name} plumage${unlocked ? '' : ` — locked. ${pl.unlock}`}`);
    btn.title = unlocked ? `${pl.name} plumage` : `${pl.name} — ${pl.unlock}`;
    const dot = btn.querySelector('.plumage-dot');
    if (dot) dot.style.background = pl.swatch;
    const lock = btn.querySelector('.plumage-lock');
    if (lock) lock.hidden = unlocked;
  }
  if (el.plumageStatus) {
    const pl = plumageNow();
    el.plumageStatus.textContent = S.unlocked.size >= PLUMAGE_ORDER.length ? `Plumage · ${pl.name}` : `Plumage · ${pl.name} · ${S.unlocked.size}/4 unlocked`;
  }
}

function selectMode(mode) {
  if (!(mode in MODE_KEYS)) return;
  S.selectedMode = mode;
  refreshTitleUi();
  if (S.audio) S.audio.uiTick(0);
}

function selectPlumage(key) {
  const pl = PLUMAGES[key];
  if (!pl) return;
  if (!S.unlocked.has(key)) {
    if (el.plumageStatus) el.plumageStatus.textContent = `${pl.name} locked — ${pl.unlock}`;
    if (S.audio) S.audio.uiTick(0);
    return;
  }
  S.plumage = key;
  try { localStorage.setItem('vesper.plumage.v1', key); } catch { /* ignore */ }
  refreshTitleUi();
  if (S.audio) S.audio.uiTick(0);
}

function showTitle() {
  S.flareQueued = false;
  S.aimActive = false;
  S.aimSource = 'none';
  S.newBest = false;
  S.shareOpen = false;
  refreshTitleUi();
  setMode('title');
  showOverlay('title', null);
  resetRuntimeVisuals();
  if (S.audio) S.audio.setChord('title');
}

function resetRuntimeVisuals() {
  VFX.particles.length = 0;
  VFX.rings.length = 0;
  VFX.wispTrail.length = 0;
  for (const t of VFX.hawkTrails) t.length = 0;
  S.hitFlash = 0;
  S.flareFlash = 0;
  S.flareBoost = 0;
  S.hintUntil = 0;
  S.hintText = '';
  S.roostVisual = 0;
  S.rainVisual = 0;
  S.lightning = 0;
  S.slowmo = 0;
  S.lastLightningBeat = -1;
  if (el.hawkAlert) el.hawkAlert.classList.remove('show');
  if (el.hint) el.hint.classList.remove('show');
  if (el.bossMeter) el.bossMeter.classList.remove('show');
  clearFloaters();
}

function clearFloaters() {
  for (const node of floaterPool) node.remove();
  floaterPool.length = 0;
}

// ── Run lifecycle ─────────────────────────────────────────────────────────────────────────────

const MODE_INTRO = {
  campaign: 'Flight begins. Guide the flock through the blue hour.',
  daily: 'Daily Dusk begins. Same sky, same embers, one best score.',
  endless: 'The Long Dusk begins. There is no dawn out here — only the next leg.',
};

function beginFlight() {
  S.pausedRendered = false;
  setMode('playing');
  hideOverlays();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (S.audio) S.audio.start();
  const dmodStart = dailyMod();
  const firstBlessing = S.blessings.length ? BLESSINGS[S.blessings[S.blessings.length - 1]] : null;
  announce((MODE_INTRO[S.runMode] || MODE_INTRO.campaign) + (S.runMode === 'daily' ? ` Today’s twist: ${dmodStart.name}. ${dmodStart.blurb}` : '') + (firstBlessing ? ` Blessing: ${firstBlessing.name}.` : ''));
  syncHud(true);
  if (el.hint) {
    setHint(firstBlessing ? `${firstBlessing.name} — ${firstBlessing.text}` : (S.coarse ? 'Drag to guide the flock' : 'Move to guide the flock'), 5.5);
  }
  spawnRingAt(S.worldW * 0.5, S.worldH * 0.47, 20, 190, 0.8, COLORS.gold, 0.6);
}

function confirmDraft(index = -1) {
  if (S.mode !== 'draft') return;
  if (index >= 0) applyBlessing(index);
  else clearPendingBlessings();
  beginFlight();
}

function startRun(mode = S.selectedMode || 'campaign', opts = {}) {
  const sim = S.sim;
  if (!sim) return;
  if (!(mode in MODE_KEYS)) mode = 'campaign';
  S.runMode = mode;
  S.selectedMode = mode;
  S.blessings = [];
  S.pendingBlessings = [];
  S.selectedBlessing = -1;
  if (el.clearBlessings) el.clearBlessings.hidden = true;
  syncBlessingSummary();
  if (S.audio) {
    S.audio.ensure();
    S.audio.setPaused(false);
  }
  const seed = nextRunSeed(mode);
  S.currentRunSeed = seed;
  sim.setModifier(mode === 'daily' ? S.dailyModifier : 0);
  sim.seedRun(seed);
  if (mode === 'campaign') sim.start(); else sim.startMode(MODE_KEYS[mode]);
  S.stats.set(sim.stats);
  S.storedBestBefore = mode === 'campaign' ? S.best : mode === 'daily' ? (S.dailyBestDate === S.dailyDate ? S.dailyBest : 0) : S.endlessBest.score;
  S.newBest = false;
  S.newUnlocks = [];
  S.flareQueued = false;
  S.aimActive = false;
  S.aimSource = 'none';
  S.keys.clear();
  S.foldTouch = false;
  S.mouseFold = false;
  S.gamepadFold = false;
  S.aimX = S.worldW * 0.5;
  S.aimY = S.worldH * 0.47;
  S.hawkAlertShown = false;
  S.lastDiveHint = -100;
  S.lastBossHint = -100;
  S.lastAimHintDone = false;
  S.lowWarned = false;
  S.blockedRoostWarned = false;
  S.tutorialFlags = {};
  S.score = 0;
  S.leg = 1;
  S.lastStats = '';
  S.lastFlareReady = -1;
  S.lastFlareDeg = -1;
  S.lastFoldDeg = -1;
  S.lastFoldLabel = '';
  S.lastFoldState = '';
  S.lastBossText = '';
  S.lastSummary = null;
  resetRuntimeVisuals();
  readPendingBlessings();
  if (opts.draft && S.pendingBlessings.length) {
    setMode('draft');
    S.pausedRendered = false;
    renderDraftOptions();
    showOverlay('draft', el.btnDraftSkip);
    if (el.draftHint) el.draftHint.textContent = 'Pick one, or skip and fly plain. Keys 1–3 work too.';
    syncHud(true);
    announce('Choose a blessing for this flight, or skip it.');
    return;
  }
  clearPendingBlessings();
  beginFlight();
}

function chordForLeg(leg) {
  if (leg === 1) return 'leg1';
  if (leg === 2) return 'leg2';
  return 'leg3';
}

function continueFlight() {
  if (S.mode !== 'legClear' || !S.sim) return;
  const sim = S.sim;
  if (S.pendingBlessings && S.pendingBlessings.length) {
    // Continue is an explicit skip: cards only apply when chosen (click/tap, 1-3, or gamepad A).
    clearPendingBlessings();
  }
  sim.next();
  S.stats.set(sim.stats);
  if ((S.stats[0] | 0) !== PHASE.PLAYING) return;
  S.flareQueued = false;
  S.aimActive = false;
  S.aimSource = 'none';
  S.keys.clear();
  S.foldTouch = false;
  S.mouseFold = false;
  S.gamepadFold = false;
  S.aimX = S.worldW * 0.5;
  S.aimY = S.worldH * 0.47;
  S.lastBossText = '';
  S.lastStats = '';
  S.blockedRoostWarned = false;
  if ((S.stats[4] | 0) > 290) S.lowWarned = false;
  clearFloaters();
  VFX.wispTrail.length = 0;
  setMode('playing');
  hideOverlays();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const leg = S.stats[1] | 0;
  const mode = S.runMode;
  const chord = chordForLeg(((leg - 1) % 3) + 1);
  if (S.audio) {
    S.audio.setChord(chord);
    S.audio.uiTick(0);
    if (leg === 3 || (mode === 'endless' && leg % 3 === 0)) S.audio.horn();
  }
  const span = mode === 'endless' ? `Leg ${leg}` : `Leg ${leg} of 3`;
  announce(`${span}. ${LEG_NAMES[(leg - 1) % 3] || 'Long dusk'}.`);
  if (el.hint) {
    let hint;
    if (mode === 'campaign' || mode === 'daily') {
      if (leg === 2) hint = S.coarse ? 'Gale lanes are rising — hold Fold to slip through' : 'Gale lanes are rising — hold Shift to fold the flock';
      else if (leg === 3) hint = S.coarse ? 'A Warden hunts the first light — flare it twice' : 'A Warden hunts the first light — flare it twice';
      else hint = S.coarse ? 'Drag to guide · tap to flare' : 'Move to guide · Space to flare';
    } else {
      hint = S.coarse ? `Leg ${leg} — hold Fold, flare the hunters` : `Leg ${leg} — hold Shift to fold, Space to flare`;
    }
    setHint(hint, 5.2);
  }
  syncHud(true);
  spawnRingAt(S.worldW * 0.5, S.worldH * 0.47, 20, 190, 0.8, COLORS.gold, 0.55);
}

function flightGrade(summary) {
  let pts = 0;
  if (summary.victory) pts += 3;
  if (summary.peak >= CLOUDHERD_PEAK) pts += 2;
  if (summary.peak >= 5000) pts += 1;
  if (summary.embers >= 100) pts += 1;
  if (summary.perfects >= 6) pts += 1;
  if (summary.victory && summary.eaten <= 60) pts += 1;
  if (summary.mode === 'endless' && summary.leg >= 5) pts += 1;
  if (summary.mode === 'daily' && summary.victory) pts += 1;
  if (pts >= 8) return 'S';
  if (pts >= 6) return 'A';
  if (pts >= 4) return 'B';
  return 'C';
}

function nextTarget(summary) {
  const ids = new Set(summary.medals.map((m) => m.id));
  if (!ids.has('quick')) {
    const need = Math.max(1, 8 - summary.perfects);
    return `${need} more perfect flare${need === 1 ? '' : 's'} for Quick Hands`;
  }
  if (!ids.has('cloud')) return `Reach a ${fmt(CLOUDHERD_PEAK)} peak flock for Cloudherd`;
  if (!ids.has('keeper') && summary.victory) return 'Finish a dawn losing 35 or fewer starlings for Keeper of Wings';
  if (!ids.has('sky')) return `Grow the flock to ${fmt(5000)} in Long Dusk for Skybreaker`;
  if (summary.mode === 'campaign') return 'Try Daily Dusk’s twist or chase a Rank S flight';
  if (summary.mode === 'daily') return 'Come back tomorrow for a new Daily twist';
  return `Push Long Dusk to leg ${summary.leg + 3} for the next Warden`;
}

function computeMedals(summary) {
  const { mode, victory, peak, embers, spawned, eaten, perfects, leg } = summary;
  const list = [];
  if (victory) list.push({ id: 'dawn', name: 'Dawnbringer', detail: 'Reached the roost at dawn.' });
  if (peak >= CLOUDHERD_PEAK) list.push({ id: 'cloud', name: 'Cloudherd', detail: `Grew the flock to ${fmt(CLOUDHERD_PEAK)} starlings.` });
  if (peak >= 5000) list.push({ id: 'sky', name: 'Skybreaker', detail: 'Grew the flock to 5,000 starlings.' });
  if (embers >= 100) list.push({ id: 'chain', name: 'Chainkeeper', detail: 'Gathered 100 embers in one flight.' });
  if (spawned >= 12 && embers / spawned >= 0.92) list.push({ id: 'ember', name: 'Emberheart', detail: 'Caught at least 92% of the embers that appeared.' });
  if (perfects >= 8) list.push({ id: 'quick', name: 'Quick Hands', detail: 'Landed 8 perfect flares.' });
  if (victory && eaten <= 35) list.push({ id: 'keeper', name: 'Keeper of Wings', detail: 'Reached dawn losing 35 or fewer starlings.' });
  if (mode === 'endless' && leg >= 5) list.push({ id: 'long', name: 'Long Night', detail: 'Kept the flock alive for 5 legs of the Long Dusk.' });
  if (mode === 'daily' && victory) list.push({ id: 'daily', name: 'Daily Star', detail: 'Brought the flock home on today’s Daily Dusk.' });
  return list;
}

function buildSummary(victory) {
  const st = S.stats;
  const mode = S.runMode;
  const summary = {
    mode, victory,
    date: utcDateStr(),
    dailyDate: mode === 'daily' ? S.dailyDate : '',
    leg: st[1] | 0,
    score: st[3] | 0,
    flock: st[4] | 0,
    peak: st[5] | 0,
    embers: st[13] | 0,
    spawned: st[30] | 0,
    eaten: st[14] | 0,
    flares: st[15] | 0,
    perfects: st[25] | 0,
    roosted: st[27] | 0,
    defeatCause: st[31] | 0,
    seed: S.currentRunSeed,
    newBest: false,
    medals: [],
    newUnlocks: [],
  };
  summary.medals = computeMedals(summary);
  return summary;
}

function recordRunEnd(victory) {
  const mode = S.runMode;
  const st = S.stats;
  const score = st[3] | 0;
  const leg = st[1] | 0;
  const peak = st[5] | 0;
  S.newUnlocks = [];
  let newBest = false;
  if (mode === 'campaign') {
    newBest = score > S.best;
    if (newBest) { S.best = score; saveNumber('vesper.best.v1', S.best); }
  } else if (mode === 'daily') {
    const prior = S.dailyBestDate === S.dailyDate ? S.dailyBest : 0;
    newBest = score > prior;
    if (newBest) { S.dailyBest = score; S.dailyBestDate = S.dailyDate; saveDailyBest(); }
  } else {
    newBest = score > S.endlessBest.score;
    const oldScore = S.endlessBest.score;
    S.endlessBest.score = Math.max(oldScore, score);
    S.endlessBest.legs = Math.max(S.endlessBest.legs, leg);
    saveEndlessBest();
    newBest = score > oldScore;
  }
  if (victory) grantUnlock('rose');
  if (peak >= CLOUDHERD_PEAK) grantUnlock('tide');
  if (mode === 'endless' && leg >= 4) grantUnlock('dawn');
  S.newBest = newBest;
  const summary = buildSummary(victory);
  summary.newBest = newBest;
  summary.newUnlocks = [...S.newUnlocks];
  summary.best = mode === 'campaign' ? S.best : mode === 'daily' ? (S.dailyBestDate === S.dailyDate ? S.dailyBest : score) : S.endlessBest.score;
  S.lastSummary = summary;
  refreshTitleUi();
  return summary;
}

function renderMedals(container, medals, noteEl) {
  if (!container) return;
  container.innerHTML = '';
  if (noteEl) { noteEl.textContent = ''; noteEl.hidden = true; }
  for (const m of medals) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'medal';
    chip.title = `${m.name} — ${m.detail}`;
    chip.setAttribute('aria-label', `${m.name} medal. ${m.detail}`);
    chip.setAttribute('aria-pressed', 'false');
    chip.innerHTML = `<i aria-hidden="true">✦</i>${m.name}`;
    const reveal = () => {
      container.querySelectorAll('.medal').forEach((node) => node.setAttribute('aria-pressed', node === chip ? 'true' : 'false'));
      if (noteEl) {
        noteEl.hidden = false;
        noteEl.textContent = `${m.name} — ${m.detail}`;
      }
    };
    chip.addEventListener('click', reveal);
    chip.addEventListener('focus', reveal);
    container.appendChild(chip);
  }
  container.hidden = medals.length === 0;
}

function renderUnlocks(container, keys) {
  if (!container) return;
  if (!keys || !keys.length) { container.hidden = true; container.textContent = ''; return; }
  container.hidden = false;
  const names = keys.map((k) => PLUMAGES[k].name).join(' · ');
  container.innerHTML = `<span aria-hidden="true">✦</span> New plumage unlocked — ${names}`;
}

function enterClear() {
  const leg = S.stats[1] | 0;
  const bonus = S.stats[12] | 0;
  const mode = S.runMode;
  setMode('legClear');
  S.flareQueued = false;
  S.aimActive = false;
  if (mode === 'endless') {
    S.endlessBest.legs = Math.max(S.endlessBest.legs, leg);
    S.endlessBest.score = Math.max(S.endlessBest.score, S.stats[3] | 0);
    saveEndlessBest();
    let freshDawn = false;
    if (leg >= 4) freshDawn = grantUnlock('dawn');
    el.clearEyebrow.textContent = `Leg ${leg} · The night deepens`;
    const titles = ['The flock holds.', 'The night goes on.', 'Deeper into the dusk.'];
    el.clearTitle.textContent = titles[(leg - 1) % titles.length];
    el.clearNote.textContent = (leg % 3 === 2
      ? 'A Warden waits in the next stretch of sky. Two clean flares will drive it off — or fly around it.'
      : 'The Long Dusk has no dawn, only the next stretch of night. Gale lanes, kestrels and the Warden return in cycles.')
      + (freshDawn ? ' New plumage unlocked: Dawn.' : '');
    if (el.btnContinueLabel) el.btnContinueLabel.textContent = 'Fly deeper into the long dusk';
  } else {
    const nextLeg = leg + 1;
    const dmodClear = dailyMod();
    el.clearEyebrow.textContent = mode === 'daily' ? `${LEG_ROMAN[leg - 1]} of III · Daily Dusk · ${dmodClear.name}` : `${LEG_ROMAN[leg - 1]} of III · Roost reached`;
    el.clearTitle.textContent = leg === 1 ? 'The flock holds.' : 'They follow you still.';
    el.clearNote.textContent = leg === 1
      ? 'The first star is out. Gale lanes are rising, and the goshawks are learning your shape.'
      : 'The horizon is going gold. One more flight, and the night lets go.';
    if (el.btnContinueLabel) el.btnContinueLabel.textContent = nextLeg === 2
      ? 'Continue into the last light'
      : 'Continue into the first light';
  }
  readPendingBlessings();
  renderBlessingOptions();
  syncBlessingSummary();
  el.clearBirds.textContent = fmt(S.stats[4]);
  el.clearBonus.textContent = `+${fmt(bonus)}`;
  el.clearScore.textContent = fmt(S.stats[3]);
  showOverlay('clear', el.btnContinue);
  announce(`Leg ${leg} cleared. ${fmt(S.stats[4])} starlings kept. Bonus ${fmt(bonus)}. Score ${fmt(S.stats[3])}.`);
}

function enterVictory() {
  const summary = recordRunEnd(true);
  const st = S.stats;
  const mode = S.runMode;
  setMode('victory');
  S.flareQueued = false;
  S.aimActive = false;
  const dmodVic = dailyMod();
  const gradeV = flightGrade(summary);
  el.victoryEyebrow.textContent = (mode === 'daily' ? `Daily Dusk · ${dmodVic.name} · dawn · ${prettyDate(S.dailyDate)}` : 'Dawn · the roost is reached') + ` · Rank ${gradeV}`;
  el.victoryTitle.textContent = 'You brought them through.';
  el.victoryNote.textContent = 'The valley turns gold, the hunters peel away, and every starling you kept is home. The night can have what’s left of the sky.';
  el.victoryNewBest.hidden = !summary.newBest;
  el.victoryScore.textContent = fmt(st[3]);
  el.victoryBest.textContent = fmt(summary.best);
  el.victoryPeak.textContent = fmt(st[5]);
  el.victoryEmbers.textContent = fmt(st[13]);
  el.victoryLost.textContent = fmt(st[14]);
  el.victoryFlares.textContent = fmt(st[15]);
  if (el.victoryPerfects) el.victoryPerfects.textContent = fmt(st[25]);
  renderMedals(el.victoryMedals, summary.medals, el.victoryMedalNote);
  renderUnlocks(el.victoryUnlocks, summary.newUnlocks);
  if (el.victoryNext) {
    el.victoryNext.hidden = false;
    el.victoryNext.textContent = `Next target: ${nextTarget(summary)}`;
  }
  if (el.btnVictoryEndless) el.btnVictoryEndless.hidden = false;
  showOverlay('victory', el.btnAgain);
  announce(`Dawn. Rank ${gradeV}. Final score ${fmt(st[3])}. Peak flock ${fmt(st[5])}. ${summary.newBest ? 'A new best flight.' : ''}`);
}

function enterDefeat() {
  const summary = recordRunEnd(false);
  const st = S.stats;
  const mode = S.runMode;
  const leg = st[1] | 0;
  const roostFail = mode !== 'endless' && summary.defeatCause === 2;
  const gradeD = flightGrade(summary);
  setMode('defeat');
  S.flareQueued = false;
  S.aimActive = false;
  if (el.defeatStats) {
    el.defeatStats.classList.toggle('four', mode === 'endless');
    el.defeatStats.classList.toggle('three', mode !== 'endless');
  }
  if (mode === 'endless') {
    el.defeatEyebrow.textContent = `The Long Dusk · Leg ${leg} · Rank ${gradeD}`;
    if (el.defeatSep) el.defeatSep.hidden = true;
    if (el.defeatLeg) el.defeatLeg.hidden = true;
    if (el.defeatBestLabel) el.defeatBestLabel.textContent = 'Best run';
    el.defeatTitle.textContent = 'The long dusk goes on.';
    el.defeatNote.textContent = `No dawn tonight — but you kept ${leg} legs of sky alive. The hunters will be waiting when you return.`;
    el.defeatBest.textContent = fmt(S.endlessBest.score);
    if (el.defeatLegs) el.defeatLegs.textContent = `${S.endlessBest.legs} legs`;
    if (el.defeatLegsRow) el.defeatLegsRow.hidden = false;
  } else {
    const dmodDef = dailyMod();
    el.defeatEyebrow.textContent = (mode === 'daily' ? `Nightfall · Daily Dusk · ${dmodDef.name} · ${prettyDate(S.dailyDate)}` : 'Nightfall') + ` · Rank ${gradeD}`;
    if (el.defeatSep) el.defeatSep.hidden = false;
    if (el.defeatLeg) { el.defeatLeg.hidden = false; el.defeatLeg.textContent = `${LEG_ROMAN[leg - 1] || 'I'} · ${LEG_NAMES[(leg - 1) % 3] || 'Blue hour'}`; }
    if (el.defeatBestLabel) el.defeatBestLabel.textContent = 'Best flight';
    if (roostFail) {
      const rn = roostNeeds();
      el.defeatTitle.textContent = 'The branches stayed too empty.';
      el.defeatNote.textContent = `The last light went out before enough of the flock reached the roost. Dawn needs at least ${rn.need}% of the flock safe in the branches — ${rn.early}% brings it early. Without them, the night takes the rest.`;
    } else {
      el.defeatTitle.textContent = 'The sky went quiet.';
      el.defeatNote.textContent = 'A murmuration needs a few hundred wings to hold its shape. With the flock thinned below 200, the last stragglers scatter into the dark — but the ridge will be here when you come back.';
    }
    el.defeatBest.textContent = fmt(summary.best);
    if (el.defeatLegsRow) el.defeatLegsRow.hidden = true;
  }
  if (el.defeatScoreLabel) el.defeatScoreLabel.textContent = 'Flight score';
  if (el.defeatEmbersLabel) el.defeatEmbersLabel.textContent = 'Embers gathered';
  el.defeatScore.classList.add('gold');
  el.defeatEmbers.classList.remove('gold');
  el.defeatScore.textContent = fmt(st[3]);
  el.defeatEmbers.textContent = fmt(st[13]);
  if (roostFail) {
    const flock = summary.flock | 0;
    const roosted = summary.roosted | 0;
    const pct = flock > 0 ? Math.floor((roosted * 100) / flock) : 0;
    if (el.defeatScoreLabel) el.defeatScoreLabel.textContent = 'Starlings aloft';
    if (el.defeatBestLabel) el.defeatBestLabel.textContent = 'In the branches';
    if (el.defeatEmbersLabel) el.defeatEmbersLabel.textContent = 'Dawn needs';
    el.defeatScore.textContent = fmt(flock);
    const rn = roostNeeds();
    el.defeatBest.textContent = `${pct}%`;
    el.defeatEmbers.textContent = `${rn.need}%`;
    el.defeatScore.classList.remove('gold');
    el.defeatEmbers.classList.add('gold');
    const roostPct = flock > 0 ? Math.floor((roosted * 100) / flock) : 0;
    el.defeatNote.textContent = `The last light went out with ${fmt(roosted)} of ${fmt(flock)} starlings (${roostPct}%) safe in the roost. Dawn needs at least ${rn.need}% in the branches — ${rn.early}% brings it early. Without them, the night takes the rest.`;
  }
  renderMedals(el.defeatMedals, summary.medals, el.defeatMedalNote);
  renderUnlocks(el.defeatUnlocks, summary.newUnlocks);
  if (el.defeatNext) {
    el.defeatNext.hidden = false;
    el.defeatNext.textContent = `Next target: ${nextTarget(summary)}`;
  }
  showOverlay('defeat', el.btnRetry);
  announce(`${roostFail ? 'Nightfall. The roost was not filled.' : 'Nightfall.'} Score ${fmt(st[3])}.${summary.newBest ? ' A new best.' : ''}`);
}

function returnToTitle() {
  if (!S.sim) return;
  if (S.audio) {
    S.audio.setPaused(false);
    S.audio.setChord('title');
    S.audio.uiTick(0);
  }
  S.shareOpen = false;
  S.blessings = [];
  S.pendingBlessings = [];
  S.selectedBlessing = -1;
  syncBlessingSummary();
  S.sim.init(makeAttractSeed());
  S.stats.set(S.sim.stats);
  S.aimActive = false;
  S.selectedMode = S.runMode in MODE_KEYS ? S.runMode : 'campaign';
  showTitle();
}

function pauseGame(force = false) {
  if (S.mode !== 'playing') return;
  S.pausedFrom = 'playing';
  S.pausedRendered = false;
  setMode('paused');
  S.keys.clear();
  syncBlessingSummary();
  if (S.audio) S.audio.setPaused(true);
  showOverlay('pause', el.btnResume);
}

function resumeGame() {
  if (S.mode !== 'paused') return;
  S.pausedFrom = null;
  setMode('playing');
  hideOverlays();
  if (S.audio) S.audio.setPaused(false);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function togglePause() {
  if (S.mode === 'playing') pauseGame();
  else if (S.mode === 'paused') resumeGame();
}

function toggleMute() {
  S.muted = !S.muted;
  try { localStorage.setItem('vesper.muted.v1', S.muted ? '1' : '0'); } catch { /* ignore */ }
  if (S.audio) {
    S.audio.ensure();
    S.audio.setMuted(S.muted);
    if (!S.muted && S.mode === 'title') S.audio.setChord('title');
  }
  syncMuteButton();
}

function syncMuteButton() {
  if (!el.muteBtn) return;
  el.muteBtn.setAttribute('aria-pressed', S.muted ? 'true' : 'false');
  el.muteBtn.setAttribute('aria-label', S.muted ? 'Unmute sound' : 'Mute sound');
  el.muteBtn.title = S.muted ? 'Unmute sound' : 'Mute sound';
}

// ── Hint & alert banners ──────────────────────────────────────────────────────────────────────

function setHint(text, seconds) {
  if (!el.hint) return;
  S.hintText = text;
  S.hintUntil = S.clock + seconds;
  el.hint.textContent = text;
  el.hint.classList.add('show');
}

function hideHint() {
  if (!el.hint) return;
  S.hintUntil = 0;
  el.hint.classList.remove('show');
}

let alertTimer = 0;
function showHawkAlert(text = 'Goshawk diving — flare!', variant = '', ms = 1500) {
  if (!el.hawkAlert) return;
  if (el.hawkAlertText) el.hawkAlertText.textContent = text;
  el.hawkAlert.classList.toggle('warden', variant === 'warden');
  el.hawkAlert.classList.toggle('kestrel', variant === 'kestrel');
  el.hawkAlert.classList.add('show');
  window.clearTimeout(alertTimer);
  alertTimer = window.setTimeout(() => el.hawkAlert.classList.remove('show'), ms);
}

// ── Simulation events → particles, sound and UI ───────────────────────────────────────────────

function processEvents(count) {
  const fx = S.sim.fx;
  const audio = S.fastForwarding ? null : S.audio;
  const n = Math.min(count, Math.floor((fx.length - 4) / 4));
  const playing = S.mode === 'playing';
  for (let i = 0; i < n; i++) {
    const base = 4 + i * 4;
    const kind = fx[base];
    const x = fx[base + 1];
    const y = fx[base + 2];
    const data = fx[base + 3];
    switch (kind) {
      case FX.EMBER: {
        const combo = data | 0;
        if (playing && combo > 0) {
          const pts = 60 * combo;
          burstEmber(x, y, combo);
          if (audio) audio.chime(combo, S.stats[1] | 0);
          const label = combo >= 2 ? `+${pts} <i>×${combo}</i>` : `+${pts}`;
          addFloater(x, y - 14, label, combo >= 5 ? 'hot' : combo >= 2 ? 'warm' : '');
          if (combo >= 4) VFX.flareBoost = Math.max(VFX.flareBoost, 0.35);
          if (!S.tutorialFlags.ember && (S.runMode === 'campaign' || S.runMode === 'daily') && (S.stats[1] | 0) === 1) {
            S.tutorialFlags.ember = true;
            if (S.hintUntil < S.clock + 1.0) setHint(S.coarse ? 'Each ember adds 18 starlings — chain them for more' : 'Each ember adds 18 starlings — chain them for more', 4.0);
          }
        } else if (S.mode === 'title') {
          for (let k = 0; k < 4; k++) {
            const a = Math.random() * Math.PI * 2;
            spawnParticle({ x, y, vx: Math.cos(a) * rnd(20, 70), vy: Math.sin(a) * rnd(20, 70), life: rnd(0.4, 0.9), size: rnd(2.5, 5), kind: 5, color: COLORS.gold, alpha: 0.6, drag: 2, gravity: 10 });
          }
        }
        break;
      }
      case FX.COMET: {
        const combo = Math.max(1, data | 0);
        if (playing) {
          const pts = 90 * combo;
          burstComet(x, y, combo);
          if (audio) { audio.chime(combo, S.stats[1] | 0); audio.comet(); }
          addFloater(x, y - 16, `+${pts} <i>comet ×${combo}</i>`, 'hot');
          VFX.flareBoost = Math.max(VFX.flareBoost, 0.7);
          announce(`Comet caught. ${fmt(18)} starlings join the flock.`);
        }
        break;
      }
      case FX.EATEN: {
        burstEaten(x, y);
        S.hitFlash = Math.min(1, S.hitFlash + (playing ? (S.soften ? 0.18 : 0.42) : 0.08));
        if (audio && playing) audio.eaten();
        break;
      }
      case FX.FLARE: {
        S.flareBoost = 1;
        VFX.flareFlash = Math.max(VFX.flareFlash, S.soften ? 0.18 : 0.5);
        VFX.rings.push({ x, y, r0: 24, r1: FLARE_RADIUS + 34, age: 0, dur: 0.62, color: COLORS.gold, alpha: 0.95, width: 1.4 });
        VFX.rings.push({ x, y, r0: 12, r1: FLARE_RADIUS * 0.72, age: 0, dur: 0.48, color: COLORS.cream, alpha: 0.55, width: 1.0 });
        VFX.rings.push({ x, y, r0: 8, r1: FLARE_RADIUS + 62, age: 0, dur: 0.86, color: COLORS.coral, alpha: 0.35, width: 1.0 });
        for (let k = 0; k < 16; k++) {
          const a = Math.random() * Math.PI * 2;
          spawnParticle({ x, y, vx: Math.cos(a) * rnd(160, 330), vy: Math.sin(a) * rnd(160, 330), life: rnd(0.4, 0.7), size: rnd(4, 8), kind: 5, color: pick([COLORS.cream, COLORS.gold]), alpha: 0.95, drag: 2.6, gravity: 0 });
        }
        if (audio) audio.flare();
        break;
      }
      case FX.STUN: {
        burstStun(x, y);
        break;
      }
      case FX.LEG_CLEAR: {
        burstClear(x, y);
        if (audio) audio.legClear();
        break;
      }
      case FX.DEFEAT: {
        VFX.rings.push({ x, y, r0: 10, r1: 300, age: 0, dur: 1.4, color: COLORS.violet, alpha: 0.35, width: 1.0 });
        if (audio) audio.defeat();
        break;
      }
      case FX.VICTORY: {
        VFX.rings.push({ x, y, r0: 30, r1: 720, age: 0, dur: 1.9, color: COLORS.cream, alpha: 0.6, width: 1.4 });
        VFX.rings.push({ x, y, r0: 20, r1: 500, age: 0, dur: 1.5, color: COLORS.gold, alpha: 0.45, width: 1.2 });
        if (audio) audio.victory();
        break;
      }
      case FX.DIVE: {
        const species = data | 0;
        if (audio && playing) audio.dive();
        if (playing) {
          if (species === 4) showHawkAlert('Magpie raider — flare it to drop the cache!', 'raider', 1500);
          else if (species === 2) showHawkAlert('The Warden dives — flare!', 'warden', 1900);
          else if (species === 3) showHawkAlert('Merlin stoops — quick!', 'merlin', 1300);
          else if (species === 1) showHawkAlert('Kestrel stoops — flare!', 'kestrel', 1400);
          else if (species === 0) showHawkAlert('Goshawk diving — flare!', '', 1500);
          if (S.clock - S.lastDiveHint > 9) {
            S.lastDiveHint = S.clock;
            if (species === 0) {
              setHint(S.coarse ? 'Tap Flare just before it reaches you for a perfect flare' : 'Flare just before it reaches you for a perfect flare', 4.2);
            }
          }
        }
        break;
      }
      case FX.BOSS: {
        burstBossSpawn(x, y);
        if (audio) audio.boss();
        if (playing) {
          showHawkAlert('The Warden descends — drive it off with two flares!', 'warden', 2800);
          setHint(S.coarse ? 'The Warden is here — flare it twice to drive it off' : 'The Warden is here — flare it twice to drive it off', 5.5);
          announce('The Warden descends. Drive it off with two flares.');
        }
        break;
      }
      case FX.BOSS_DOWN: {
        burstBossDown(x, y);
        if (audio) audio.bossDown();
        if (playing) {
          const reward = fmt(Math.max(0, Math.round(data)));
          addFloater(x, y + 10, `WARDEN DRIVEN OFF <i>+${reward}</i>`, 'hot');
          setHint(S.coarse ? 'The Warden flees — the sky is yours' : 'The Warden flees — the sky is yours', 3.4);
          if (el.hawkAlert) el.hawkAlert.classList.remove('show');
          announce(`Warden driven off. Bonus ${reward}.`);
        }
        break;
      }
      case FX.PERFECT: {
        burstPerfect(x, y);
        if (audio) audio.perfect();
        if (playing) {
          S.slowmo = S.soften ? 0.1 : 0.26;
          addFloater(x, y - 16, 'PERFECT <i>+150</i>', 'hot');
          VFX.flareFlash = Math.max(VFX.flareFlash, S.soften ? 0.2 : 0.45);
        }
        break;
      }
      case FX.SHAPE: {
        const shapeKind = data >= 1.5 ? 2 : 1;
        burstShape(x, y, shapeKind);
        if (audio) audio.shape(shapeKind);
        if (playing) {
          addFloater(x, y - 90, shapeKind === 2 ? 'MURMURATION <i>tide</i>' : 'MURMURATION <i>bird</i>', 'hot');
          setHint(shapeKind === 2 ? 'The flock becomes a tide — the hunters hesitate' : 'The flock becomes a giant bird — the hunters hesitate', 3.6);
          announce('Murmuration! The flock shapes the sky and the hunters hesitate.');
        }
        break;
      }
      case FX.ROOST_OPEN: {
        burstRoostOpen(x, y);
        if (audio) audio.roostOpen();
        if (playing) {
          const rn = roostNeeds();
          setHint(S.coarse ? `Roost open — fill the branches to ${rn.need}% (${rn.early}% = early dawn)` : `Roost open — fill the branches to ${rn.need}% for dawn (${rn.early}% breaks it early)`, 5.5);
          announce(`The roost is open. Fill at least ${rn.need}% of the branches before the last light; ${rn.early}% brings dawn early.`);
        }
        break;
      }
      case FX.SECOND_WIND: {
        VFX.rings.push({ x, y, r0: 18, r1: 430, age: 0, dur: 1.1, color: COLORS.cream, alpha: 0.7, width: 1.2 });
        VFX.rings.push({ x, y, r0: 10, r1: 260, age: 0, dur: 0.9, color: COLORS.gold, alpha: 0.55, width: 1.0 });
        for (let k = 0; k < 18; k++) {
          const a = Math.random() * Math.PI * 2;
          spawnParticle({ x, y, vx: Math.cos(a) * rnd(120, 280), vy: Math.sin(a) * rnd(120, 280), life: rnd(0.5, 1.0), size: rnd(4, 8), kind: 5, color: pick([COLORS.cream, COLORS.gold]), alpha: 0.9, drag: 2.2, gravity: 0 });
        }
        if (audio && playing) audio.perfect();
        if (playing) {
          addFloater(x, y - 20, 'SECOND WIND <i>+220</i>', 'hot');
          setHint(S.coarse ? 'Second Wind — the flock rallies once' : 'Second Wind — the flock rallies once', 3.6);
          announce('Second Wind! The flock rallies.');
        }
        break;
      }
      case FX.RAIDER_STEAL: {
        VFX.rings.push({ x, y, r0: 8, r1: 90, age: 0, dur: 0.55, color: COLORS.teal, alpha: 0.45, width: 1.0 });
        if (playing) {
          addFloater(x, y - 12, 'EMBER STOLEN', '');
          if (!S.tutorialFlags.raider) {
            S.tutorialFlags.raider = true;
            setHint(S.coarse ? 'A magpie stole an ember — flare it to make it drop the cache' : 'A magpie stole an ember — flare it to make it drop the cache', 4.2);
          }
        }
        break;
      }
      case FX.RAIDER_DROP: {
        VFX.rings.push({ x, y, r0: 12, r1: 150, age: 0, dur: 0.7, color: COLORS.teal, alpha: 0.65, width: 1.2 });
        for (let k = 0; k < 12; k++) {
          const a = Math.random() * Math.PI * 2;
          spawnParticle({ x, y, vx: Math.cos(a) * rnd(80, 210), vy: Math.sin(a) * rnd(80, 210), life: rnd(0.35, 0.7), size: rnd(3, 6), kind: 5, color: pick([COLORS.teal, COLORS.cream, COLORS.gold]), alpha: 0.9, drag: 2.4, gravity: 10 });
        }
        if (audio && playing) audio.chime(3, S.stats[1] | 0);
        if (playing) {
          const reward = fmt(Math.max(0, Math.round(data)));
          addFloater(x, y - 12, `RECOVERED <i>+${reward}</i>`, 'hot');
        }
        break;
      }
      case FX.BLOOM: {
        VFX.rings.push({ x, y, r0: 26, r1: 330, age: 0, dur: 0.78, color: COLORS.teal, alpha: 0.62, width: 1.3 });
        VFX.rings.push({ x, y, r0: 14, r1: 190, age: 0, dur: 0.6, color: COLORS.cream, alpha: 0.45, width: 1.0 });
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2;
          spawnParticle({ x: x + Math.cos(a) * 42, y: y + Math.sin(a) * 34, vx: -Math.cos(a) * rnd(90, 190), vy: -Math.sin(a) * rnd(70, 150), life: rnd(0.35, 0.65), size: rnd(3, 6), kind: 5, color: pick([COLORS.teal, COLORS.cream, COLORS.gold]), alpha: 0.85, drag: 2.6, gravity: 0 });
        }
        if (audio && playing && audio.bloom) audio.bloom();
        if (playing) {
          addFloater(x, y - 12, 'BLOOM', 'warm');
          if (!S.tutorialFlags.bloom) S.tutorialFlags.bloom = true;
        }
        break;
      }
      case FX.RISE_READY: {
        VFX.rings.push({ x, y, r0: 18, r1: 190, age: 0, dur: 0.75, color: COLORS.gold, alpha: 0.5, width: 1.1 });
        if (audio && playing && audio.rise) audio.rise();
        if (playing) {
          addFloater(x, y - 28, 'RISE READY <i>Flare to spend · hold ×8 to farm</i>', 'hot');
          setHint(S.coarse ? 'Rise lit — tap Flare to shape the flock, or hold ×8 to farm' : 'Rise lit — Flare to shape the flock, or hold ×8 to farm', 3.4);
          announce('Rise is lit. Flare to shape the murmuration, or hold the chain to farm.');
        }
        break;
      }
      case FX.ARC: {
        VFX.rings.push({ x, y, r0: 12, r1: 170, age: 0, dur: 0.7, color: COLORS.gold, alpha: 0.55, width: 1.1 });
        if (audio && playing) audio.chime(4, S.stats[1] | 0);
        if (playing) addFloater(x, y - 16, 'CONSTELLATION <i>+150</i>', 'hot');
        break;
      }
      case FX.BOSS_ENRAGE: {
        VFX.rings.push({ x, y, r0: 20, r1: 190, age: 0, dur: 0.7, color: COLORS.violet, alpha: 0.6, width: 1.4 });
        VFX.rings.push({ x, y, r0: 10, r1: 100, age: 0, dur: 0.5, color: COLORS.coral, alpha: 0.5, width: 1.0 });
        if (audio && playing) audio.boss();
        if (playing) {
          addFloater(x, y - 20, 'WARDEN ENRAGED <i>one flare left</i>', 'hot');
          showHawkAlert('The Warden is enraged — one flare left!', 'warden', 1800);
          announce('The Warden is enraged. One more flare will drive it off.');
        }
        break;
      }
      case FX.BOSS_SIEGE: {
        const pulled = Math.max(0, Math.round(data));
        VFX.rings.push({ x, y, r0: 24, r1: 210, age: 0, dur: 0.8, color: COLORS.violet, alpha: 0.5, width: 1.2 });
        if (audio && playing) audio.eaten();
        if (playing) {
          if (pulled > 0) addFloater(x, y - 26, `ROOST RAIDED <i>-${pulled}</i>`, '');
          showHawkAlert('The Warden raids the roost — flare it!', 'warden', 1700);
          setHint(S.coarse ? 'Flare the Warden — it is pulling starlings from the branches' : 'Flare the Warden — it is pulling starlings from the branches', 3.2);
          announce(`The Warden steals ${pulled} birds from the roost. Flare it to drive it off.`);
        }
        break;
      }
      case FX.BANK: {
        const now = performance.now();
        if (now - VFX.lastBankAt > 85) {
          VFX.lastBankAt = now;
          burstBank(x, y);
          if (audio) audio.bank();
        }
        break;
      }
      case FX.LEG_START:
      default: break;
    }
  }
}

function spawnRingAt(x, y, r0, r1, dur, color, alpha) {
  VFX.rings.push({ x, y, r0, r1, age: 0, dur, color, alpha, width: 1.0 });
}

// ── Simulation step and phase transitions ──────────────────────────────────────────────────────

function foldingNow() {
  return !!(S.foldTouch || S.mouseFold || S.gamepadFold || S.forceFold || S.keys.has('ShiftLeft') || S.keys.has('ShiftRight'));
}

function simFlags() {
  let flags = 0;
  if (S.mode === 'playing') {
    if (S.aimActive) flags |= 1;
    if (S.flareQueued) flags |= 2;
    if (foldingNow()) flags |= FOLD_FLAG;
    S.flareQueued = false;
  }
  return flags;
}

function stepSimulation(dt) {
  const sim = S.sim;
  if (!sim) return;
  const flags = simFlags();
  const n = sim.step(dt, S.aimX, S.aimY, flags);
  S.stats.set(sim.stats);
  processEvents(n);
  afterSimUpdate();
}

function afterSimUpdate() {
  const phase = S.stats[0] | 0;
  const leg = S.stats[1] | 0;
  S.score = S.stats[3] | 0;
  S.leg = leg;
  if (S.mode === 'playing') {
    if (phase === PHASE.LEG_CLEAR) enterClear();
    else if (phase === PHASE.VICTORY) enterVictory();
    else if (phase === PHASE.DEFEAT) enterDefeat();
    else updateHints();
  }
}

function updateHints() {
  if (S.mode !== 'playing') return;
  const leg = S.stats[1] | 0;
  const elapsed = S.stats[9];
  const mode = S.runMode;
  const tutorialLeg = (mode === 'campaign' || mode === 'daily') && leg === 1;

  if (tutorialLeg) {
    if (!S.lastAimHintDone && elapsed > 8 && !S.aimActive) {
      S.lastAimHintDone = true;
      if (S.hintUntil < S.clock + 0.5) setHint(S.coarse ? 'Drag anywhere in the sky to guide them' : 'Move your cursor to guide them', 4.5);
    }
    if (!S.tutorialFlags.fold && elapsed > 13 && S.stats[8] < 0.9) {
      S.tutorialFlags.fold = true;
      if (S.hintUntil < S.clock + 0.2) setHint(S.coarse ? 'Hold Fold to gather the flock into a ribbon' : 'Hold Shift to fold the flock into a ribbon', 4.6);
    }
  }
  if (!S.lowWarned && (S.stats[4] | 0) <= 295 && S.roostOpen === 0) {
    S.lowWarned = true;
    setHint(S.coarse ? 'The flock is thinning — gather embers and flare the hunters' : 'The flock is thinning — gather embers and flare with Space', 5.5);
    announce('The flock is thinning. Gather embers and flare the goshawks.');
  }
  if (S.stats[20] > 0.5 && S.stats[24] > 0.995 && !S.blockedRoostWarned) {
    S.blockedRoostWarned = true;
  }
}

// ── Input ─────────────────────────────────────────────────────────────────────────────────────

function worldFromClient(clientX, clientY) {
  const rect = el.stage.getBoundingClientRect();
  if (!rect.width || !rect.height) return { x: S.aimX, y: S.aimY };
  return {
    x: clamp((clientX - rect.left) / rect.width, 0, 1) * S.worldW,
    y: clamp((clientY - rect.top) / rect.height, 0, 1) * S.worldH,
  };
}

function aimTo(clientX, clientY, source) {
  const p = worldFromClient(clientX, clientY);
  S.aimX = p.x;
  S.aimY = p.y;
  S.aimActive = true;
  S.aimSource = source;
}

function onPointerMove(e) {
  if (S.mode !== 'playing') return;
  if (e.pointerType === 'mouse') {
    aimTo(e.clientX, e.clientY, 'mouse');
  } else if (S.touch && S.touch.id === e.pointerId) {
    if (Math.hypot(e.clientX - S.touch.startX, e.clientY - S.touch.startY) > 7) S.touch.moved = true;
    aimTo(e.clientX, e.clientY, 'touch');
  }
}

function onPointerDown(e) {
  if (S.mode !== 'playing') return;
  const target = e.target;
  if (target && target.closest && target.closest('button, a, .sys, .fold-wrap')) return;
  if (e.pointerType === 'mouse') {
    if (e.button === 2) { S.mouseFold = true; return; }
    if (e.button !== 0) return;
    aimTo(e.clientX, e.clientY, 'mouse');
    S.flareQueued = true;
    return;
  }
  if (S.touch) return;
  S.touch = { id: e.pointerId, startX: e.clientX, startY: e.clientY, startAt: performance.now(), moved: false };
  aimTo(e.clientX, e.clientY, 'touch');
  try { el.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
}

function onPointerUp(e) {
  if (e.button === 2) {
    S.mouseFold = false;
    if (!S.touch) return;
  }
  if (!S.touch || S.touch.id !== e.pointerId) return;
  const t = S.touch;
  S.touch = null;
  try { el.canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  if (S.mode !== 'playing') return;
  const dist = Math.hypot(e.clientX - t.startX, e.clientY - t.startY);
  const held = performance.now() - t.startAt;
  if (!t.moved && dist < 9 && held < 320) {
    S.flareQueued = true;
  } else {
    // Keep the star where the finger left it, but stop steering so it rests there.
    S.aimActive = false;
    S.aimSource = 'none';
  }
}

const MOVE_KEYS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};

function visibleOverlayForFocus() {
  if (S.shareOpen) return el.share;
  const key = S.mode === 'paused' ? 'pause' : S.mode;
  return overlayEls[key] || null;
}

function trapFocus(e) {
  const root = visibleOverlayForFocus();
  if (!root || root.hidden) return false;
  const focusables = [...root.querySelectorAll('button:not([disabled]), [href], summary, input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((node) => node.offsetParent !== null || node === document.activeElement);
  if (!focusables.length) return false;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (!root.contains(active)) {
    e.preventDefault();
    first.focus({ preventScroll: true });
    return true;
  }
  if (e.shiftKey && active === first) { e.preventDefault(); last.focus({ preventScroll: true }); return true; }
  if (!e.shiftKey && active === last) { e.preventDefault(); first.focus({ preventScroll: true }); return true; }
  return false;
}

function onKeyDown(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.target;
  const onButton = target && target.closest && target.closest('button, a, input, select, textarea, summary');

  if (S.shareOpen) {
    if (e.code === 'Escape') { e.preventDefault(); closeShare(); return; }
    if (e.code === 'Tab') trapFocus(e);
    return;
  }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (S.mode === 'playing' || S.mode === 'paused') {
      e.preventDefault();
      togglePause();
    }
    return;
  }
  if (e.code === 'Tab' && (S.mode === 'paused' || S.mode === 'legClear' || S.mode === 'victory' || S.mode === 'defeat' || S.mode === 'draft')) {
    trapFocus(e);
    return;
  }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    if (S.mode === 'playing') S.keys.add(e.code);
    return;
  }
  if (MOVE_KEYS[e.code]) {
    if (S.mode === 'playing') {
      e.preventDefault();
      S.keys.add(e.code);
      if (S.aimSource !== 'key') {
        S.aimSource = 'key';
        S.aimActive = true;
        if (S.lastWispX !== undefined) {
          S.aimX = S.lastWispX;
          S.aimY = S.lastWispY;
        }
      }
    }
    return;
  }
  if ((S.mode === 'legClear' || S.mode === 'draft') && S.pendingBlessings && S.pendingBlessings.length && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
    const idx = Number(e.code.slice(-1)) - 1;
    if (idx < S.pendingBlessings.length) {
      e.preventDefault();
      if (S.mode === 'legClear') {
        if (applyBlessing(idx)) continueFlight();
      } else {
        confirmDraft(idx);
      }
    }
    return;
  }
  if (S.mode === 'draft' && (e.code === 'Enter' || e.code === 'Space') && !onButton) {
    e.preventDefault();
    confirmDraft(-1);
    return;
  }
  if (S.mode === 'playing') {
    if (e.code === 'Space' || e.code === 'KeyF') {
      if (e.repeat) return;
      e.preventDefault();
      S.flareQueued = true;
    }
    return;
  }
  if ((S.mode === 'title' || S.mode === 'legClear' || S.mode === 'victory' || S.mode === 'defeat') && (e.code === 'Enter' || e.code === 'Space') && !onButton) {
    e.preventDefault();
    primaryAction();
  }
  if (S.mode === 'paused' && (e.code === 'Enter' || e.code === 'Space') && !onButton) {
    e.preventDefault();
    resumeGame();
  }
}

function onKeyUp(e) {
  S.keys.delete(e.code);
}

function primaryAction() {
  if (S.mode === 'draft') { confirmDraft(-1); return; }
  if (S.mode === 'title') startRun(S.selectedMode, { draft: true });
  else if (S.mode === 'legClear') continueFlight();
  else if (S.mode === 'victory' || S.mode === 'defeat') startRun(S.runMode, { draft: true });
}

function updateAimFromKeys(dt) {
  if (S.mode !== 'playing' || S.keys.size === 0) return;
  let dx = 0, dy = 0;
  for (const code of S.keys) {
    const v = MOVE_KEYS[code];
    if (!v) continue;
    dx += v[0];
    dy += v[1];
  }
  if (!dx && !dy) return;
  const len = Math.hypot(dx, dy) || 1;
  const speed = S.worldH * 0.72;
  S.aimX = clamp(S.aimX + (dx / len) * speed * dt, 24, S.worldW - 24);
  S.aimY = clamp(S.aimY + (dy / len) * speed * dt, 42, S.worldH - 50);
  S.aimActive = true;
  S.aimSource = 'key';
}

function pollGamepad(dt) {
  if (!navigator.getGamepads) return;
  let pad = null;
  try {
    for (const gp of navigator.getGamepads()) { if (gp && gp.connected) { pad = gp; break; } }
  } catch { pad = null; }
  if (!pad) {
    S.gamepadFold = false;
    S.gamepadPrev = {};
    S.gamepadSeen = false;
    return;
  }
  S.gamepadSeen = true;
  const b = pad.buttons || [];
  const pressed = (i) => !!(b[i] && b[i].pressed);
  const value = (i) => (b[i] && Number.isFinite(b[i].value) ? b[i].value : 0);
  const edge = (key, now) => {
    const was = !!S.gamepadPrev[key];
    S.gamepadPrev[key] = now;
    return now && !was;
  };
  const ax = pad.axes && Number.isFinite(pad.axes[0]) ? pad.axes[0] : 0;
  const startNow = pressed(9);
  const pauseNow = pressed(8);
  const aNow = pressed(0);
  const bNow = pressed(1);
  const leftNow = pressed(14) || pressed(4) || ax < -0.6;
  const rightNow = pressed(15) || pressed(5) || ax > 0.6;
  const edgeStart = edge('start', startNow);
  const edgePause = edge('pause', pauseNow);
  const edgeA = edge('a', aNow);
  const edgeB = edge('b', bNow);
  const edgeLeft = edge('left', !!leftNow);
  const edgeRight = edge('right', !!rightNow);

  // Share sits over the result screen: B or Start closes it first.
  if (S.shareOpen) {
    S.gamepadFold = false;
    S.gamepadPrev.flare = pressed(0) || value(7) > 0.35;
    if (edgeB || edgeStart) closeShare();
    return;
  }

  if (S.mode === 'playing') {
    const ay = pad.axes && Number.isFinite(pad.axes[1]) ? pad.axes[1] : 0;
    let dx = 0, dy = 0;
    if (Math.abs(ax) > 0.22) dx += ax;
    if (Math.abs(ay) > 0.22) dy += ay;
    if (pressed(14)) dx -= 1;
    if (pressed(15)) dx += 1;
    if (pressed(12)) dy -= 1;
    if (pressed(13)) dy += 1;
    if (dx || dy) {
      const len = Math.hypot(dx, dy) || 1;
      const speed = S.worldH * 0.74;
      S.aimX = clamp(S.aimX + (dx / len) * speed * dt, 24, S.worldW - 24);
      S.aimY = clamp(S.aimY + (dy / len) * speed * dt, 42, S.worldH - 50);
      S.aimActive = true;
      S.aimSource = 'pad';
    }
    S.gamepadFold = pressed(4) || pressed(5) || value(6) > 0.25;
    const flareNow = pressed(0) || value(7) > 0.35;
    if (edge('flare', flareNow)) S.flareQueued = true;
    if (edgePause || edgeStart) pauseGame();
    return;
  }

  S.gamepadFold = false;
  // Keep track of a held button across a screen change so starting with A does not
  // immediately fire a flare on the first flight frame.
  S.gamepadPrev.flare = pressed(0) || value(7) > 0.35;

  if (S.mode === 'draft') {
    if (edgeLeft || edgeRight) {
      const n = S.pendingBlessings.length || 1;
      const idx = S.selectedBlessing < 0 ? (edgeRight ? 0 : n - 1) : (S.selectedBlessing + (edgeRight ? 1 : -1) + n) % n;
      highlightBlessing(idx);
      if (S.audio) S.audio.uiTick(0);
    }
    if (edgeA) {
      if (S.selectedBlessing < 0) highlightBlessing(0);
      else confirmDraft(S.selectedBlessing);
    } else if (edgeStart || edgeB) {
      confirmDraft(-1);
    }
    return;
  }
  if (S.mode === 'paused') {
    if (edgeA || edgeStart || edgePause) resumeGame();
    return;
  }
  if (S.mode === 'title') {
    if (edgeLeft || edgeRight) {
      const idx = Math.max(0, MODE_CYCLE.indexOf(S.selectedMode));
      const next = MODE_CYCLE[(idx + (edgeRight ? 1 : MODE_CYCLE.length - 1)) % MODE_CYCLE.length];
      selectMode(next);
    }
    if (edgeA || edgeStart) {
      if (S.audio) S.audio.ensure();
      startRun(S.selectedMode, { draft: true });
    }
    return;
  }
  if (S.mode === 'legClear') {
    if (S.pendingBlessings && S.pendingBlessings.length) {
      if (edgeLeft || edgeRight) {
        const n = S.pendingBlessings.length;
        let idx = S.selectedBlessing < 0 ? (edgeRight ? 0 : n - 1) : (S.selectedBlessing + (edgeRight ? 1 : -1) + n) % n;
        S.selectedBlessing = idx;
        const cards = el.blessingOptions ? [...el.blessingOptions.querySelectorAll('.blessing-card')] : [];
        cards.forEach((node, j) => {
          const on = j === idx;
          node.classList.toggle('selected', on);
          node.setAttribute('aria-pressed', on ? 'true' : 'false');
          if (on) { try { node.focus({ preventScroll: true }); } catch { /* ignore */ } }
        });
        if (S.audio) S.audio.uiTick(0);
      }
      if (edgeA) {
        if (S.selectedBlessing < 0) {
          S.selectedBlessing = 0;
          const first = el.blessingOptions && el.blessingOptions.querySelector('.blessing-card');
          if (first) { first.classList.add('selected'); first.setAttribute('aria-pressed', 'true'); }
        } else if (applyBlessing(S.selectedBlessing)) {
          continueFlight();
        }
      } else if (edgeStart) continueFlight();
      else if (edgeB) returnToTitle();
      return;
    }
    if (edgeA || edgeStart) continueFlight();
    else if (edgeB) returnToTitle();
    return;
  }
  if (S.mode === 'victory' || S.mode === 'defeat') {
    if (edgeA || edgeStart) primaryAction();
    else if (edgeB) returnToTitle();
  }
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      const root = document.documentElement;
      const req = root.requestFullscreen && root.requestFullscreen();
      if (req && req.catch) req.catch(() => {});
    } else if (document.exitFullscreen) {
      const exit = document.exitFullscreen();
      if (exit && exit.catch) exit.catch(() => {});
    }
  } catch { /* ignore */ }
}

function syncFullscreenButton() {
  if (!el.fsBtn) return;
  const on = !!document.fullscreenElement;
  el.fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  el.fsBtn.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen');
  el.fsBtn.title = on ? 'Exit fullscreen' : 'Fullscreen';
  el.fsBtn.classList.toggle('on', on);
}

// ── Share card ────────────────────────────────────────────────────────────────────────────────

function shareText(summary) {
  const dmodShare = dailyMod();
  const modeLabel = summary.mode === 'daily' ? `Daily Dusk ${prettyDate(summary.dailyDate)} · ${dmodShare.name}` : summary.mode === 'endless' ? `Long Dusk · leg ${summary.leg}` : summary.victory ? 'Blue Hour to Dawn' : 'A Dusk Flight';
  const medalStr = summary.medals.length ? ` · ${summary.medals.map((m) => m.name).join(', ')}` : '';
  const tail = summary.mode === 'daily' ? `?daily=${summary.dailyDate}` : '';
  return `Vesper · ${modeLabel} — ${fmt(summary.score)} points · ${fmt(summary.peak)} peak flock${medalStr}. Beat it: https://apps.ruivo.dev/vesper/${tail}`;
}

function fractf(x) { return x - Math.floor(x); }

function drawShareCard(summary) {
  const cv = el.shareCanvas;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = 1200, H = 630;
  cv.width = W; cv.height = H;
  ctx.clearRect(0, 0, W, H);
  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#070b1d');
  sky.addColorStop(0.48, '#2a2258');
  sky.addColorStop(0.78, '#a34667');
  sky.addColorStop(1, '#ff9a64');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // sun
  const sunX = 905, sunY = 382;
  const halo = ctx.createRadialGradient(sunX, sunY, 20, sunX, sunY, 340);
  halo.addColorStop(0, 'rgba(255, 214, 140, 0.72)');
  halo.addColorStop(0.35, 'rgba(255, 145, 90, 0.32)');
  halo.addColorStop(1, 'rgba(255, 120, 90, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffd98c';
  ctx.beginPath(); ctx.arc(sunX, sunY, 112, 0, Math.PI * 2); ctx.fill();
  const sunGrad = ctx.createRadialGradient(sunX - 24, sunY - 28, 8, sunX, sunY, 112);
  sunGrad.addColorStop(0, '#fff5d8');
  sunGrad.addColorStop(1, '#ffca78');
  ctx.fillStyle = sunGrad;
  ctx.beginPath(); ctx.arc(sunX, sunY, 110, 0, Math.PI * 2); ctx.fill();
  // stars
  let seed = (summary.seed || 1) >>> 0;
  const rand = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2545f491) + 0x9e3779b9) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 150; i++) {
    const sx = rand() * W, sy = rand() * 300, sr = 0.4 + rand() * 1.3;
    ctx.fillStyle = `rgba(255, 242, 214, ${0.2 + rand() * 0.55})`;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
  }
  // ridges
  const ridge = (base, amp, color, phase) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 12) {
      const y = base + Math.sin(x * 0.006 + phase) * amp + Math.sin(x * 0.017 + phase * 2.3) * amp * 0.45 + Math.sin(x * 0.045 + phase * 4.1) * amp * 0.15;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  };
  ridge(494, 22, 'rgba(96, 48, 78, 0.86)', 0.8);
  ridge(536, 34, 'rgba(44, 25, 58, 0.95)', 2.4);
  ridge(578, 30, 'rgba(10, 12, 32, 1)', 4.4);
  // giant murmuration bird built from tiny birds
  const cx = 900, cy = 304, span = 186;
  const palette = PLUMAGES[S.plumage] || PLUMAGES.ember;
  const gold = (a) => `rgba(255, ${Math.round(180 + 30 * rand())}, ${Math.round(96 + 40 * rand())}, ${a})`;
  for (let i = 0; i < 420; i++) {
    const sd = rand();
    let px, py;
    if (fractf(sd * 91.7 + 0.117) < 0.20) {
      const v = (fractf(sd * 283.3 + 0.31) - 0.5) * 1.36;
      const tap = Math.max(0, 1 - (v / 0.70) ** 2);
      const width = (0.024 + 0.150 * tap) * span;
      px = (fractf(sd * 331.7 + 0.63) - 0.5) * 2 * width;
      py = v * span * 1.02;
    } else {
      const side = fractf(sd * 211.1 + 0.51) < 0.5 ? -1 : 1;
      const sw = fractf(sd * 113.7 + 0.23);
      const tt = fractf(sd * 157.3 + 0.71);
      const x = side * (0.06 + 0.95 * sw) * span;
      const sweep = (0.09 + 0.30 * sw * sw + 0.05 * sw) * span;
      const chord = (0.31 * (1 - 0.72 * sw) + 0.045) * span;
      px = x; py = sweep + (tt - 0.5) * chord;
    }
    const x = cx + px + (rand() - 0.5) * 6;
    const y = cy + py + (rand() - 0.5) * 6;
    const size = 4.2 + rand() * 3.6;
    const a = 0.62 + rand() * 0.36;
    ctx.strokeStyle = i % 5 === 0 ? `rgba(255, 236, 200, ${a})` : gold(a);
    ctx.lineWidth = 1.7 + rand() * 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - size, y - size * 0.35); ctx.lineTo(x, y); ctx.lineTo(x + size, y - size * 0.42);
    ctx.stroke();
  }
  // left readability veil
  const veil = ctx.createLinearGradient(0, 0, 760, 0);
  veil.addColorStop(0, 'rgba(4, 6, 18, 0.92)');
  veil.addColorStop(0.7, 'rgba(4, 6, 18, 0.64)');
  veil.addColorStop(1, 'rgba(4, 6, 18, 0)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);
  // text
  const serif = '"Instrument Serif", Georgia, serif';
  const sans = '"Instrument Sans", system-ui, sans-serif';
  const mono = '"JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffc56a';
  ctx.font = `600 15px ${mono}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
  const eyebrow = summary.mode === 'daily' ? `DAILY DUSK · ${prettyDate(summary.dailyDate).toUpperCase()}` : summary.mode === 'endless' ? `THE LONG DUSK · LEG ${summary.leg}` : (summary.victory ? 'DAWN · THE ROOST IS REACHED' : 'NIGHTFALL · THE DUSK REMEMBERS');
  ctx.fillText(eyebrow, 64, 92);
  ctx.fillStyle = '#fff3d8';
  ctx.font = `400 82px ${serif}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '-3px';
  ctx.fillText('Vesper.', 58, 176);
  ctx.fillStyle = 'rgba(255, 243, 216, 0.82)';
  ctx.font = `500 16px ${sans}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1.4px';
  ctx.fillText(summary.victory ? 'A MURMURATION BROUGHT HOME' : summary.mode === 'endless' ? 'KEPT ALOFT IN THE LONG DUSK' : 'A FLIGHT INTO THE LAST LIGHT', 64, 210);
  // score
  ctx.fillStyle = '#ffc56a';
  ctx.font = `600 14px ${mono}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
  ctx.fillText('FLIGHT SCORE', 64, 268);
  ctx.fillStyle = '#fff3d8';
  ctx.font = `400 102px ${mono}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '-5px';
  ctx.fillText(fmt(summary.score), 58, 358);
  // stats row
  ctx.fillStyle = 'rgba(255, 243, 216, 0.86)';
  ctx.font = `500 17px ${mono}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0.2px';
  const statsLine = `${fmt(summary.peak)} peak flock  ·  ${fmt(summary.embers)} embers  ·  ${fmt(summary.perfects)} perfect flares`;
  ctx.fillText(statsLine, 64, 400);
  // medals
  if (summary.medals.length) {
    ctx.fillStyle = '#ffc56a';
    ctx.font = `600 14px ${mono}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.4px';
    ctx.fillText(summary.medals.slice(0, 4).map((m) => `✦ ${m.name.toUpperCase()}`).join('   '), 64, 442);
  }
  // footer
  ctx.strokeStyle = 'rgba(255, 243, 216, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(64, 548); ctx.lineTo(1136, 548); ctx.stroke();
  ctx.fillStyle = 'rgba(255, 243, 216, 0.86)';
  ctx.font = `600 17px ${mono}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0.3px';
  ctx.fillText('apps.ruivo.dev/vesper', 64, 586);
  ctx.fillStyle = 'rgba(255, 243, 216, 0.48)';
  ctx.font = `500 13px ${mono}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1.4px';
  ctx.fillText(`SEED ${String(summary.seed || 0).toUpperCase()}  ·  BLOOD → WEBASSEMBLY`, 64, 608);
  // small brand spark
  ctx.fillStyle = '#ffc56a';
  ctx.font = `400 32px ${sans}`;
  ctx.fillText('✦', 1094, 588);
}

function openShare(returnFocus) {
  if (!S.lastSummary) return;
  S.shareReturnFocus = returnFocus || null;
  S.shareOpen = true;
  if (el.shareStatus) el.shareStatus.textContent = '';
  drawShareCard(S.lastSummary);
  showOverlay('share', el.btnShareClose);
  announce('Share card ready. Download the image or copy the result.');
}

function closeShare() {
  if (!S.shareOpen) return;
  S.shareOpen = false;
  el.share.hidden = true;
  if (S.mode === 'victory') showOverlay('victory', S.shareReturnFocus || el.btnShareVictory);
  else if (S.mode === 'defeat') showOverlay('defeat', S.shareReturnFocus || el.btnShareDefeat);
  S.shareReturnFocus = null;
}

function copyShareResult() {
  if (!S.lastSummary) return;
  const text = shareText(S.lastSummary);
  const done = () => {
    if (el.shareStatus) el.shareStatus.textContent = 'Result copied to clipboard.';
    if (S.audio) S.audio.uiTick(0);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => { fallbackCopy(text); done(); });
  } else { fallbackCopy(text); done(); }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch { /* ignore */ }
  ta.remove();
}

function downloadShareCard() {
  if (!el.shareCanvas) return;
  const summary = S.lastSummary;
  const name = `vesper-${summary ? summary.mode : 'flight'}-${summary ? summary.score : 'card'}.png`;
  const clickBlob = (blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
    if (el.shareStatus) el.shareStatus.textContent = 'Share card downloaded.';
  };
  if (el.shareCanvas.toBlob) el.shareCanvas.toBlob(clickBlob, 'image/png');
  else {
    const a = document.createElement('a');
    a.href = el.shareCanvas.toDataURL('image/png'); a.download = name; a.click();
  }
}

// ── Display preferences ───────────────────────────────────────────────────────────────────────

function applySettings(save = false) {
  if (el.optSoften) el.optSoften.checked = S.soften;
  if (el.optContrast) el.optContrast.checked = S.contrast;
  if (el.optCalm) el.optCalm.checked = S.calm;
  el.app.classList.toggle('soften', S.soften);
  el.app.classList.toggle('contrast', S.contrast);
  el.app.classList.toggle('calm', S.calm);
  if (save) {
    try {
      localStorage.setItem('vesper.soften.v1', S.soften ? '1' : '0');
      localStorage.setItem('vesper.contrast.v1', S.contrast ? '1' : '0');
      localStorage.setItem('vesper.calm.v1', S.calm ? '1' : '0');
    } catch { /* ignore */ }
  }
}

function wireInput() {
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  el.stage.addEventListener('pointerdown', onPointerDown, { passive: true });
  el.stage.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => { S.keys.clear(); S.touch = null; S.mouseFold = false; S.foldTouch = false; S.gamepadFold = false; });
  document.addEventListener('fullscreenchange', syncFullscreenButton);
  document.addEventListener('visibilitychange', () => {
    S.hidden = document.hidden;
    if (document.hidden && S.mode === 'playing') pauseGame(true);
    if (S.audio && S.audio.ready) S.audio.setPaused(document.hidden || S.mode === 'paused');
    S.lastFrame = 0;
    S.pausedRendered = false;
  });

  // title controls
  el.btnStart.addEventListener('click', () => { if (S.audio) S.audio.ensure(); startRun(S.selectedMode, { draft: true }); });
  if (el.btnDraftSkip) el.btnDraftSkip.addEventListener('click', () => { if (S.mode === 'draft') confirmDraft(-1); });
  for (const tab of el.modeTabs) {
    tab.addEventListener('click', () => selectMode(tab.dataset.mode));
    tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const idx = el.modeTabs.indexOf(tab);
      const next = el.modeTabs[(idx + (e.key === 'ArrowRight' ? 1 : el.modeTabs.length - 1)) % el.modeTabs.length];
      selectMode(next.dataset.mode);
      next.focus({ preventScroll: true });
    });
  }
  for (const btn of el.plumageButtons) {
    btn.addEventListener('click', () => selectPlumage(btn.dataset.plumage));
    btn.addEventListener('focus', () => {
      const key = btn.dataset.plumage;
      const pl = PLUMAGES[key];
      if (S.mode === 'title' && pl && !S.unlocked.has(key) && el.plumageStatus) {
        el.plumageStatus.textContent = `${pl.name} locked — ${pl.unlock}`;
      }
    });
    btn.addEventListener('blur', () => { if (S.mode === 'title') refreshTitleUi(); });
  }

  // overlays
  el.btnContinue.addEventListener('click', () => continueFlight());
  el.btnAgain.addEventListener('click', () => startRun(S.runMode, { draft: true }));
  if (el.btnVictoryEndless) el.btnVictoryEndless.addEventListener('click', () => startRun('endless', { draft: true }));
  el.btnVictoryTitle.addEventListener('click', () => returnToTitle());
  el.btnRetry.addEventListener('click', () => startRun(S.runMode, { draft: true }));
  el.btnDefeatTitle.addEventListener('click', () => returnToTitle());
  if (el.btnShareVictory) el.btnShareVictory.addEventListener('click', () => openShare(el.btnShareVictory));
  if (el.btnShareDefeat) el.btnShareDefeat.addEventListener('click', () => openShare(el.btnShareDefeat));
  if (el.btnShareClose) el.btnShareClose.addEventListener('click', () => closeShare());
  if (el.btnShareCopy) el.btnShareCopy.addEventListener('click', () => copyShareResult());
  if (el.btnShareDownload) el.btnShareDownload.addEventListener('click', () => downloadShareCard());
  el.btnResume.addEventListener('click', () => resumeGame());
  el.btnRestart.addEventListener('click', () => {
    if (S.mode !== 'paused') return;
    S.pausedFrom = null;
    if (S.audio) S.audio.setPaused(false);
    startRun(S.runMode);
  });
  el.btnQuit.addEventListener('click', () => {
    if (S.audio) S.audio.setPaused(false);
    returnToTitle();
  });

  // in-flight controls
  el.flareBtn.addEventListener('click', (e) => {
    e.preventDefault();
    if (S.mode === 'playing') {
      S.flareQueued = true;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
  });
  if (el.foldBtn) {
    el.foldBtn.addEventListener('pointerdown', (e) => {
      if (S.mode !== 'playing') return;
      e.preventDefault();
      S.foldTouch = true;
      try { el.foldBtn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    const releaseFold = () => { S.foldTouch = false; };
    el.foldBtn.addEventListener('pointerup', releaseFold);
    el.foldBtn.addEventListener('pointercancel', releaseFold);
    el.foldBtn.addEventListener('lostpointercapture', releaseFold);
    el.foldBtn.addEventListener('click', (e) => e.preventDefault());
  }
  el.pauseBtn.addEventListener('click', () => { if (S.mode === 'playing') pauseGame(); });
  el.muteBtn.addEventListener('click', () => toggleMute());
  if (el.fsBtn) el.fsBtn.addEventListener('click', () => toggleFullscreen());
  if (el.optSoften) el.optSoften.addEventListener('change', () => { S.soften = el.optSoften.checked; applySettings(true); });
  if (el.optContrast) el.optContrast.addEventListener('change', () => { S.contrast = el.optContrast.checked; applySettings(true); });
  if (el.optCalm) el.optCalm.addEventListener('change', () => { S.calm = el.optCalm.checked; applySettings(true); });
  if (el.bootRetry) el.bootRetry.addEventListener('click', () => location.reload());
}

// ── HUD ───────────────────────────────────────────────────────────────────────────────────────

function setText(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

function syncHud(force = false) {
  const s = S.stats;
  const phase = s[0] | 0;
  const leg = Math.max(1, s[1] | 0);
  const mode = S.runMode;
  const duration = s[10] || 1;
  const progress = clamp(s[8], 0, 1);
  const timeLeft = Math.max(0, Math.ceil(duration - s[9]));
  const score = s[3] | 0;
  const count = s[4] | 0;
  const combo = s[6] | 0;
  const comboPct = clamp(s[7], 0, 1);
  const cooldown = clamp(s[11], 0, 1);
  const fold = clamp(s[23] || 0, 0, 1);
  const breath = s[24] === undefined ? 1 : clamp(s[24], 0, 1);
  const roostOpen = (s[20] | 0) === 1;
  const roostProg = clamp(s[21] || 0, 0, 1);
  const bossState = s[22] | 0;
  const bossHitsN = s[28] | 0;
  const windAmt = s[19] || 0;

  const key = `${phase}|${leg}|${s[3]}|${count}|${combo}|${s[11]}|${s[20]}|${s[22]}|${s[28]}`;
  const barProgress = roostOpen ? roostProg : progress;
  el.duskFill.style.transform = `scaleX(${barProgress.toFixed(4)})`;
  el.duskMarker.style.left = `${(barProgress * 100).toFixed(2)}%`;
  if (force || S.lastStats !== key) {
    S.lastStats = key;
    const legBase = ((leg - 1) % 3);
    const legText = mode === 'endless'
      ? `Leg ${leg} · Long dusk`
      : `${LEG_ROMAN[legBase]} · ${LEG_NAMES[legBase]}`;
    if (force || legText !== S.lastLegLabel) {
      S.lastLegLabel = legText;
      setText(el.legLabel, legText);
    }
    const scoreText = fmt(score);
    if (force || scoreText !== S.lastScoreText) {
      S.lastScoreText = scoreText;
      setText(el.score, scoreText);
    }
    let bestPrior = S.best;
    if (mode === 'daily') bestPrior = S.dailyBestDate === S.dailyDate ? S.dailyBest : 0;
    else if (mode === 'endless') bestPrior = S.endlessBest.score;
    setText(el.bestHud, fmt(Math.max(bestPrior, score)));
    const flockText = fmt(count);
    if (force || flockText !== S.lastFlockText) {
      if (S.lastFlockText && flockText !== S.lastFlockText) {
        el.flockCount.classList.remove('bump');
        void el.flockCount.offsetWidth;
        el.flockCount.classList.add('bump');
      }
      S.lastFlockText = flockText;
      setText(el.flockCount, flockText);
    }
  }

  // Roost countdown / progress
  const rn = roostNeeds();
  if (force || S.lastRoostNeed !== rn.need) {
    S.lastRoostNeed = rn.need;
    if (el.duskGoalHold) el.duskGoalHold.style.left = `${rn.need}%`;
    if (el.duskGoalEarly) el.duskGoalEarly.style.left = `${rn.early}%`;
  }
  if (el.roostGoalLabel) {
    const goal = roostOpen ? `Branches · pass ${rn.need}%` : 'Roost in';
    if (force || el.roostGoalLabel.textContent !== goal) el.roostGoalLabel.textContent = goal;
  }
  el.duskBar.classList.toggle('roost-open', roostOpen && phase === PHASE.PLAYING);
  const timeText = roostOpen ? `${Math.round(roostProg * 100)}%` : `${timeLeft}s`;
  if (force || timeText !== S.lastTimeText) {
    S.lastTimeText = timeText;
    setText(el.timeLeft, timeText);
    el.duskBar.setAttribute('aria-valuenow', String(Math.round(barProgress * 100)));
    el.duskBar.setAttribute('aria-valuetext', roostOpen
      ? `Roost open. ${Math.round(roostProg * 100)} percent of the flock safe in the branches. ${rn.need} percent needed for dawn; ${rn.early} percent brings dawn early.`
      : `${Math.round(progress * 100)} percent of this leg of dusk, ${timeLeft} seconds to the roost`);
  }

  if (el.flockPanel) el.flockPanel.classList.toggle('low', count <= 300 && S.mode === 'playing' && !roostOpen);
  const riseReady = (s[32] || 0) > 0.5;
  const comboHot = combo >= 4 || riseReady;
  const showCombo = combo > 1 && (comboPct > 0 || riseReady);
  el.comboBox.classList.toggle('show', showCombo);
  el.comboBox.classList.toggle('hot', comboHot);
  el.comboBox.classList.toggle('rise', riseReady);
  if (el.comboLabel) setText(el.comboLabel, riseReady ? 'Rise' : 'Chain');
  setText(el.comboValue, riseReady ? '×8 ▲' : `×${combo}`);
  el.comboFill.style.transform = `scaleX(${comboPct.toFixed(3)})`;
  if (el.foldBtn) {
    const foldReady = (s[34] || 0) >= 0.75 && breath >= 0.15;
    el.foldBtn.classList.toggle('bloom-ready', foldReady && S.mode === 'playing');
  }

  // Flare control
  const ready = cooldown <= 0.0001 || phase !== PHASE.PLAYING;
  if (force || ready !== (S.lastFlareReady === 1)) {
    S.lastFlareReady = ready ? 1 : 0;
    el.flareBtn.classList.toggle('ready', ready);
    el.flareBtn.setAttribute('aria-disabled', ready ? 'false' : 'true');
  }
  const deg = ready ? 360 : Math.round((1 - cooldown) * 180) * 2;
  if (force || deg !== S.lastFlareDeg) {
    S.lastFlareDeg = deg;
    el.flareRing.style.background = ready
      ? 'conic-gradient(var(--gold) 360deg, var(--gold) 0deg)'
      : `conic-gradient(var(--gold) ${deg}deg, rgba(255, 243, 214, 0.14) ${deg}deg)`;
  }
  const flareText = ready ? 'Flare' : `${Math.max(0, cooldown * FLARE_COOLDOWN).toFixed(1)}s`;
  if (force || flareText !== S.lastFlareText) {
    S.lastFlareText = flareText;
    setText(el.flareLabel, flareText);
    el.flareBtn.setAttribute('aria-label', ready ? 'Flare — startle nearby hunters' : `Flare recharging, ${flareText}`);
  }

  // Fold (ribbon) control
  if (el.foldBtn) {
    const folding = fold > 0.28 && phase === PHASE.PLAYING;
    const hasBreath = breath > 0.04;
    const fstate = `${folding ? 1 : 0}|${hasBreath ? 1 : 0}|${phase === PHASE.PLAYING ? 1 : 0}`;
    if (force || fstate !== S.lastFoldState) {
      S.lastFoldState = fstate;
      el.foldBtn.classList.toggle('active', folding);
      el.foldBtn.classList.toggle('empty', !hasBreath);
      el.foldBtn.classList.toggle('ready', hasBreath && phase === PHASE.PLAYING);
      el.foldBtn.setAttribute('aria-disabled', hasBreath ? 'false' : 'true');
      el.foldBtn.setAttribute('aria-label', folding ? 'Folding the flock — release to bloom' : `Hold to fold the flock into a ribbon. Breath ${Math.round(breath * 100)} percent.`);
    }
    const fdeg = Math.round(breath * 180) * 2;
    if (force || fdeg !== S.lastFoldDeg) {
      S.lastFoldDeg = fdeg;
      el.foldRing.style.background = hasBreath
        ? `conic-gradient(var(--teal, #6fd6c8) ${fdeg}deg, rgba(255, 243, 214, 0.14) ${fdeg}deg)`
        : 'conic-gradient(rgba(255, 243, 214, 0.14) 360deg, rgba(255, 243, 214, 0.14) 0deg)';
    }
    const bloomReady = (s[34] || 0) >= 0.75 && breath >= 0.15;
    const flabel = bloomReady ? 'Release' : folding ? 'Folding' : hasBreath ? 'Fold' : 'Breath';
    if (force || flabel !== S.lastFoldLabel) {
      S.lastFoldLabel = flabel;
      setText(el.foldLabel, flabel);
    }
    el.foldKey.textContent = S.coarse ? 'Hold' : 'Hold Shift';
  }

  // Warden meter
  if (el.bossMeter) {
    const showBoss = bossState === 1 && phase === PHASE.PLAYING;
    el.bossMeter.classList.toggle('show', showBoss);
    const bkey = `${showBoss ? 1 : 0}|${bossHitsN}`;
    if (showBoss && (force || bkey !== S.lastBossText)) {
      S.lastBossText = bkey;
      const bossNeed = 2;
      const left = Math.max(0, bossNeed - bossHitsN);
      if (el.bossLabel) el.bossLabel.textContent = hasBlessing(3) ? 'The Warden · perfect flare drives it off' : (left <= 1 ? 'The Warden · one flare to drive it off' : 'The Warden · two flares to drive it off');
      if (el.bossPips) {
        const pips = el.bossPips.querySelectorAll('i');
        pips.forEach((pip, i) => { pip.hidden = i >= bossNeed; pip.classList.toggle('spent', i < bossHitsN); });
      }
    }
  }
  el.app.classList.toggle('folding', fold > 0.28 && S.mode === 'playing');
}

// ── Visual update & sprite assembly ───────────────────────────────────────────────────────────

function updateVisuals(dt) {
  S.clock += dt;
  S.visualTime += dt;
  const dtC = Math.min(dt, 0.05);
  const s = S.stats;
  const phase = s[0] | 0;
  const leg = s[1] | 0;
  const playingLike = S.mode === 'playing' || S.mode === 'legClear' || S.mode === 'paused';
  const calmFactor = S.calm ? 0.35 : 1;

  // star glow eases back after a flare
  S.flareBoost = Math.max(0, S.flareBoost - dtC * 2.6);
  S.hitFlash = Math.max(0, S.hitFlash - dtC * 3.2);
  S.flareFlash = Math.max(0, S.flareFlash - dtC * 2.8);
  S.wispGlow = 0.55 + 0.2 * Math.sin(S.clock * 1.9) + S.flareBoost * 1.8;
  if (S.soften) {
    S.hitFlash = Math.min(S.hitFlash, 0.2);
    S.flareFlash = Math.min(S.flareFlash, 0.2);
  }
  if (el.hitFlash) el.hitFlash.style.opacity = S.hitFlash > 0.01 ? String(Math.min(0.75, S.hitFlash * 0.7)) : '0';
  if (el.flareFlash) el.flareFlash.style.opacity = S.flareFlash > 0.01 ? String(Math.min(0.55, S.flareFlash * 0.5)) : '0';

  // visual dusk/dawn
  let duskTarget = 0.14 + Math.sin(S.clock * 0.07) * 0.025;
  let dawnTarget = 0;
  let roostTarget = 0;
  if (playingLike && S.mode !== 'title') {
    if (S.runMode === 'endless') {
      duskTarget = clamp(0.16 + 0.56 * ((((leg - 1) % 3) + clamp(s[8], 0, 1)) / 3), 0, 0.9);
    } else {
      duskTarget = clamp(((leg - 1) + clamp(s[8], 0, 1)) / 3, 0, 1);
    }
    roostTarget = (s[20] | 0) === 1 && (S.runMode !== 'endless') ? 1 : 0;
  } else if (S.mode === 'victory') {
    duskTarget = 1;
    dawnTarget = 1;
    roostTarget = 1;
  } else if (S.mode === 'defeat') {
    duskTarget = S.runMode === 'endless' ? 0.85 : 0.96;
    dawnTarget = 0;
    roostTarget = 0;
  }
  const kD = 1 - Math.exp(-dtC * (S.mode === 'victory' ? 1.15 : 1.9));
  const kA = 1 - Math.exp(-dtC * (S.mode === 'victory' ? 0.95 : 2.2));
  const kR = 1 - Math.exp(-dtC * (roostTarget > S.roostVisual ? 1.4 : 2.2));
  if (S.mode !== 'paused') {
    S.duskVisual += (duskTarget - S.duskVisual) * kD;
    S.dawnVisual += (dawnTarget - S.dawnVisual) * kA;
    S.roostVisual += (roostTarget - S.roostVisual) * kR;
  }

  // weather: rain follows the gale, lightning cracks during storm legs
  const windAmt = playingLike && S.mode !== 'title' && S.runMode !== 'title' ? clamp(s[19] || 0, 0, 1.2) : 0;
  const rainTarget = playingLike && S.mode !== 'title' ? clamp((windAmt - 0.3) * 1.35, 0, 1) : 0;
  S.rainVisual += (rainTarget - S.rainVisual) * (1 - Math.exp(-dtC * 1.8));
  let storm = false;
  if (S.mode === 'playing' || S.mode === 'legClear') {
    storm = (S.runMode !== 'endless' && leg >= 3) || (S.runMode === 'endless' && leg % 3 === 0);
  }
  let lightning = 0;
  if (storm && S.mode !== 'paused') {
    const cycle = 7.4;
    const off = (S.currentRunSeed % 97) * 0.013;
    const lt = (S.clock + off) % cycle;
    const cycleIndex = Math.floor((S.clock + off) / cycle);
    if (lt < 0.62) {
      const q = lt / 0.62;
      lightning = Math.pow(Math.sin(q * Math.PI), 2.2) * (0.55 + 0.45 * Math.abs(Math.sin(lt * 43.0)));
      if (S.lastLightningBeat !== cycleIndex) {
        S.lastLightningBeat = cycleIndex;
        if (S.audio && S.audio.ready && !S.fastForwarding && S.mode === 'playing') S.audio.thunder(0.1);
      }
    }
  }
  S.lightning = lightning * (S.soften ? 0.28 : 1);

  // ambient dust
  for (const a of VFX.ambient) {
    a.y -= a.drift * a.z * dtC * calmFactor;
    a.x += Math.sin(S.clock * 0.5 + a.phase) * 6 * dtC * a.z * calmFactor;
    if (a.y < -20) { a.y = S.worldH + 20; a.x = Math.random() * S.worldW; }
    if (a.x < -20) a.x = S.worldW + 20;
    if (a.x > S.worldW + 20) a.x = -20;
  }

  if (S.mode === 'paused') return;

  // wind streaks in the two gale lanes (visual echo of the force in Blood)
  if (playingLike && windAmt > 0.08 && !(s[20] > 0.5)) {
    VFX.lastWindAt += dtC;
    const interval = 1 / (13 + windAmt * 18);
    while (VFX.lastWindAt >= interval && VFX.particles.length < 430) {
      VFX.lastWindAt -= interval;
      const lane1 = Math.random() < 0.5;
      const cy = (lane1 ? s[17] : s[18]) + rnd(-1, 1) * 72;
      const dir = lane1 ? 1 : -1;
      const speed = rnd(180, 360) * (0.6 + windAmt * 0.5);
      spawnParticle({
        x: dir > 0 ? rnd(-40, S.worldW * 0.3) : rnd(S.worldW * 0.7, S.worldW + 40),
        y: clamp(cy, 70, S.worldH - 60),
        vx: dir * speed, vy: rnd(-10, 10),
        life: rnd(1.1, 1.9), size: rnd(2.4, 4.8), kind: 4,
        color: Math.random() < 0.35 ? COLORS.cream : COLORS.storm,
        alpha: rnd(0.12, 0.26) * (S.calm ? 0.6 : 1), drag: 0, gravity: 0,
        rot: dir > 0 ? 0 : Math.PI, stretch: rnd(6, 11),
      });
    }
  }

  // wisp trail
  const wx = simWispX();
  const wy = simWispY();
  S.lastWispX = wx;
  S.lastWispY = wy;
  const last = VFX.wispTrail[VFX.wispTrail.length - 1];
  if (!last || Math.hypot(wx - last.x, wy - last.y) > 1.4) {
    VFX.wispTrail.push({ x: wx, y: wy, age: 0 });
    if (VFX.wispTrail.length > 24) VFX.wispTrail.shift();
  }
  for (let i = VFX.wispTrail.length - 1; i >= 0; i--) {
    const p = VFX.wispTrail[i];
    p.age += dtC;
    if (p.age > 0.55) VFX.wispTrail.splice(i, 1);
  }

  // hawk trails: red for goshawks, amber for kestrels, ice for merlins, violet for the Warden
  const hawks = S.sim ? S.sim.hawks : null;
  if (hawks) {
    for (let i = 0; i < MAX_HAWKS; i++) {
      const state = hawks[i * 8 + 4];
      const trail = VFX.hawkTrails[i];
      if (state > 0.5) {
        const spec = hawkSpecies(i);
        trail.push({ x: hawks[i * 8], y: hawks[i * 8 + 1], age: 0, state, idx: i });
        const cap = spec === 'warden' ? 18 : spec === 'merlin' || spec === 'raider' ? 8 : 12;
        if (trail.length > cap) trail.shift();
        const rate = spec === 'warden' ? 42 : spec === 'merlin' || spec === 'raider' ? 30 : 26;
        if (state === 2 && Math.random() < dtC * rate) {
          const col = spec === 'warden' ? [0.72, 0.40, 1.0] : spec === 'raider' ? [0.78, 0.93, 1.0] : spec === 'merlin' ? [0.52, 0.86, 1.0] : spec === 'kestrel' ? [1.0, 0.60, 0.28] : COLORS.crimson;
          spawnParticle({
            x: hawks[i * 8] + rnd(-7, 7), y: hawks[i * 8 + 1] + rnd(-7, 7),
            vx: -hawks[i * 8 + 2] * 0.12 + rnd(-20, 20), vy: -hawks[i * 8 + 3] * 0.12 + rnd(-20, 20),
            life: rnd(0.22, 0.5), size: rnd(3, 6), kind: 4, color: col, alpha: 0.7, drag: 2.4, gravity: 20,
            rot: rnd(0, 6.28), rotV: rnd(-3, 3), stretch: 1.6,
          });
        }
      }
      for (let k = trail.length - 1; k >= 0; k--) {
        trail[k].age += dtC;
        if (trail[k].age > 0.34) trail.splice(k, 1);
      }
    }
  }

  // particles (wind streaks use drag 0 and live the longest)
  for (let i = VFX.particles.length - 1; i >= 0; i--) {
    const p = VFX.particles[i];
    p.life -= dtC;
    if (p.life <= 0) { VFX.particles.splice(i, 1); continue; }
    const damp = Math.max(0, 1 - p.drag * dtC);
    p.vx *= damp;
    p.vy = p.vy * damp + p.gravity * dtC;
    p.x += p.vx * dtC;
    p.y += p.vy * dtC;
    p.rot += p.rotV * dtC;
  }
  // rings
  for (let i = VFX.rings.length - 1; i >= 0; i--) {
    const r = VFX.rings[i];
    r.age += dtC;
    if (r.age >= r.dur) VFX.rings.splice(i, 1);
  }
  // star dust shed while flying, plus a few sparks during a murmuration
  if (S.mode === 'playing' && S.stats.length) {
    wispDust(dtC);
    if ((S.stats[29] | 0) > 0 && Math.random() < dtC * 34 && VFX.particles.length < 430) {
      const a = Math.random() * Math.PI * 2;
      const r = rnd(60, Math.min(S.worldW, S.worldH) * 0.32);
      const pl = plumageNow();
      spawnParticle({
        x: wx + Math.cos(a) * r, y: wy + Math.sin(a) * r * 0.8,
        vx: rnd(-30, 30), vy: rnd(-50, -10),
        life: rnd(0.6, 1.3), size: rnd(3, 7), kind: Math.random() < 0.5 ? 5 : 4,
        color: pick([pl.hot, pl.warm, COLORS.cream]), alpha: 0.85, drag: 1.2, gravity: -8,
        rot: a, rotV: rnd(-2, 2), stretch: rnd(1.0, 1.8),
      });
    }
  }

  // continuous audio layers follow the live intensity (never while fast-forwarding)
  if (S.audio && S.audio.ready && !S.fastForwarding) {
    S.audioFrame++;
    if (S.audioFrame % 6 === 0) {
      const flockNorm = playingLike ? clamp((s[4] || 0) / MAX_BIRDS, 0, 1) : 0.2;
      S.audio.setIntensity({
        flock: flockNorm,
        fold: clamp(s[23] || 0, 0, 1),
        wind: playingLike ? clamp(windAmt, 0, 1.2) : 0.05,
        rain: clamp(S.rainVisual, 0, 1),
      });
    }
  }

  if (S.hintUntil > 0 && S.clock > S.hintUntil) hideHint();
}

let spriteScratch = new Float32Array(MAX_SPRITES * SPRITE_STRIDE);
let spriteCount = 0;

function pushSprite(x, y, r, g, b, a, size, kind, rot = 0, stretch = 1, phase = 0) {
  if (spriteCount >= MAX_SPRITES) return;
  const o = spriteCount * SPRITE_STRIDE;
  spriteScratch[o] = x;
  spriteScratch[o + 1] = y;
  spriteScratch[o + 2] = r;
  spriteScratch[o + 3] = g;
  spriteScratch[o + 4] = b;
  spriteScratch[o + 5] = a;
  spriteScratch[o + 6] = size;
  spriteScratch[o + 7] = kind;
  spriteScratch[o + 8] = rot;
  spriteScratch[o + 9] = stretch;
  spriteScratch[o + 10] = phase;
  spriteScratch[o + 11] = 0;
  spriteScratch[o + 12] = 0;
  spriteScratch[o + 13] = 0;
  spriteCount++;
}

function buildSprites() {
  const sim = S.sim;
  if (!sim) { spriteCount = 0; return; }
  spriteCount = 0;
  const t = S.clock;
  const wx = S.lastWispX ?? simWispX();
  const wy = S.lastWispY ?? simWispY();
  const pl = plumageNow();
  const fold = clamp(S.stats[23] || 0, 0, 1);
  const roostOpenVisual = S.roostVisual;

  // ambient dust (background and foreground flecks)
  for (const a of VFX.ambient) {
    const tw = 0.35 + 0.35 * Math.sin(t * (0.7 + a.z) * (S.calm ? 0.4 : 1) + a.phase);
    const col = a.warm ? COLORS.gold : COLORS.teal;
    pushSprite(a.x, a.y, col[0], col[1], col[2], (0.16 + 0.32 * tw) * a.z, 3.2 + a.z * 4.2, 5, a.phase, 1, a.phase);
  }

  // roost beacon: a soft living glow at the crown of the tree
  if (roostOpenVisual > 0.04 && (S.mode === 'playing' || S.mode === 'legClear' || S.mode === 'victory' || S.mode === 'paused')) {
    const rx = S.worldW * 0.78, ry = S.worldH * 0.35;
    const pulse = 0.86 + 0.14 * Math.sin(t * 2.2);
    pushSprite(rx, ry, 1.0, 0.66, 0.32, 0.20 * roostOpenVisual, 280 * roostOpenVisual * pulse, 0, 0, 1, 0);
    pushSprite(rx, ry, 1.0, 0.80, 0.50, 0.24 * roostOpenVisual, 120 * pulse, 0, 0, 1, 0);
    if ((S.stats[20] | 0) === 1) {
      const ringSize = (104 + 18 * Math.sin(t * 1.8)) / 0.80;
      pushSprite(rx, ry, 1.0, 0.76, 0.44, 0.28 * pulse, ringSize, 2, 0, 1, 0);
      for (let k = 0; k < 4; k++) {
        const a = t * 0.6 + k * Math.PI * 0.5;
        pushSprite(rx + Math.cos(a) * 92, ry + Math.sin(a) * 62, 1.0, 0.86, 0.58, 0.6, 6.5, 5, a, 1, k);
      }
    }
  }

  // embers and comets on the field
  const motes = sim.motes;
  for (let i = 0; i < MAX_MOTES; i++) {
    const o = i * 8;
    if (motes[o + 2] < 0.5) continue;
    const phase = motes[o + 3];
    const age = motes[o + 4];
    const sizeKind = motes[o + 5];
    const appear = clamp(age / 0.35, 0, 1);
    if (sizeKind > 1.5) {
      // comet: racing core, long warm tail
      const mx = motes[o], my = motes[o + 1];
      const vx = motes[o + 6] || 0, vy = motes[o + 7] || 0;
      const speed = Math.hypot(vx, vy) || 60;
      const dx = vx / speed, dy = vy / speed;
      const tailAng = Math.atan2(dy, dx);
      for (let k = 1; k <= 7; k++) {
        const back = k * 15;
        const wob = Math.sin(t * 6 + k * 0.9 + phase) * (2 + k * 0.9);
        pushSprite(mx - dx * back - dy * wob, my - dy * back + dx * wob,
          1.0, 0.64 - k * 0.035, 0.26, (0.34 - k * 0.036) * appear, 34 - k * 3.4, 0, tailAng, 2.2, phase);
      }
      pushSprite(mx, my, 1.0, 0.58, 0.24, 0.32 * appear, 80, 0, 0, 1, phase);
      const pulse = 0.9 + 0.12 * Math.sin(t * 4.0 + phase);
      pushSprite(mx, my, 1.0, 0.66, 0.28, 1.0, 39 * pulse, 1, phase + t * 0.8, 1, phase);
      pushSprite(mx, my, 1.0, 0.92, 0.72, 0.85 * appear, 13, 5, phase, 1, phase);
      continue;
    }
    const mx = motes[o] + Math.sin(t * 0.8 + phase) * 4.0;
    const my = motes[o + 1] + Math.sin(t * 1.7 + phase) * 3.6;
    const pulse = 0.85 + 0.15 * Math.sin(t * 2.6 + phase);
    const bob = 1 + 0.06 * Math.sin(t * 3.1 + phase);
    // a thin pillar of light makes every ember findable across the valley
    pushSprite(mx, my - 6, 1.0, 0.60, 0.24, 0.15 * appear, 20 * appear, 0, Math.PI / 2, 6.0, phase);
    pushSprite(mx, my, 1.0, 0.54, 0.22, 0.26 * appear, 58 * pulse, 0, 0, 1, phase);
    pushSprite(mx, my, 1.0, 0.64, 0.26, 1.0 * appear, 29 * pulse * bob, 1, phase * 0.7, 1, phase);
    for (let k = 0; k < 2; k++) {
      const a = t * 1.6 + phase + k * Math.PI;
      pushSprite(mx + Math.cos(a) * 19, my + Math.sin(a) * 12, 1.0, 0.9, 0.68, 0.55 * appear, 5.5, 5, a, 1, phase + k);
    }
  }

  // constellation arcs: a faint golden thread between linked embers
  const arcGroups = new Map();
  for (let i = 0; i < MAX_MOTES; i++) {
    const o = i * 8;
    if (motes[o + 2] < 0.5 || motes[o + 5] > 1.5) continue;
    const gid = Math.round(motes[o + 6] || 0);
    if (gid >= 1 && gid < 16) {
      const key = String(gid);
      if (!arcGroups.has(key)) arcGroups.set(key, []);
      arcGroups.get(key).push({ x: motes[o], y: motes[o + 1], ord: motes[o + 7] || 0 });
    }
  }
  for (const group of arcGroups.values()) {
    group.sort((a, b) => a.ord - b.ord);
    for (let i = 1; i < group.length; i++) {
      const a = group[i - 1], b = group[i];
      for (let q = 1; q <= 2; q++) {
        const k = q / 3;
        const px = a.x + (b.x - a.x) * k + Math.sin(t * 1.6 + i + q) * 3;
        const py = a.y + (b.y - a.y) * k + Math.cos(t * 1.4 + i + q) * 3;
        pushSprite(px, py, 1.0, 0.78, 0.42, 0.20, 7.5, 0, 0, 1, t);
      }
    }
  }

  // rings
  for (const ring of VFX.rings) {
    const q = clamp(ring.age / ring.dur, 0, 1);
    const eased = ring.r0 < ring.r1 ? easeOutCubic(q) : q;
    const radius = ring.r0 + (ring.r1 - ring.r0) * eased;
    const alpha = ring.alpha * Math.pow(1 - q, 1.35);
    const size = radius / 0.80;
    pushSprite(ring.x, ring.y, ring.color[0], ring.color[1], ring.color[2], alpha, size, 2, 0, 1, 0);
    if (ring.width > 1.1) {
      pushSprite(ring.x, ring.y, ring.color[0], ring.color[1], ring.color[2], alpha * 0.35, size * 0.94, 2, 0, 1, 0);
    }
  }

  // hawk trails: a wake behind each hunter
  for (let i = 0; i < MAX_HAWKS; i++) {
    const trail = VFX.hawkTrails[i];
    const spec = hawkSpecies(i);
    const col = spec === 'warden' ? [0.72, 0.38, 1.0] : spec === 'raider' ? [0.78, 0.93, 1.0] : spec === 'merlin' ? [0.50, 0.84, 1.0] : spec === 'kestrel' ? [1.0, 0.58, 0.26] : [1.0, 0.32, 0.24];
    const baseSize = spec === 'warden' ? 28 : spec === 'raider' ? 9 : spec === 'merlin' ? 10 : spec === 'kestrel' ? 12 : 16;
    for (let k = 0; k < trail.length; k++) {
      const p = trail[k];
      const q = clamp(p.age / 0.34, 0, 1);
      const alpha = (1 - q) * (p.state === 2 ? 0.30 : 0.18) * (spec === 'warden' ? 1.25 : 1);
      pushSprite(p.x, p.y, col[0], col[1], col[2], alpha, baseSize - q * baseSize * 0.55, 0, 0, 1, 0);
    }
  }

  // wisp trail (brighter and tinted by the plumage when the flock is folded)
  const trailCol = fold > 0.35 ? pl.hot : [1.0, 0.70, 0.36];
  for (let i = 0; i < VFX.wispTrail.length; i++) {
    const p = VFX.wispTrail[i];
    const q = clamp(p.age / 0.55, 0, 1);
    const recent = i / Math.max(1, VFX.wispTrail.length - 1);
    pushSprite(p.x, p.y, trailCol[0], trailCol[1], trailCol[2], (1 - q) * (0.06 + 0.12 * recent) * (1 + fold * 0.6), 12 + 22 * recent, 0, 0, 1, 0);
  }

  // feathers, sparks, wind streaks
  for (const p of VFX.particles) {
    const q = clamp(p.life / p.maxLife, 0, 1);
    const fade = p.kind === 4 ? Math.pow(q, p.drag === 0 ? 0.45 : 0.7) : Math.min(1, q * 1.6);
    const size = p.kind === 5 ? p.size * (0.55 + 0.45 * q) : p.size * (0.65 + 0.35 * q);
    pushSprite(p.x, p.y, p.color[0], p.color[1], p.color[2], p.alpha * fade, size, p.kind, p.rot, p.stretch, p.rot);
  }

  // guiding star
  const flarePulse = 1 + S.flareBoost * 0.45;
  if (fold > 0.25) {
    pushSprite(wx, wy, pl.hot[0], pl.hot[1], pl.hot[2], 0.34 * fold, 54 + 18 * Math.sin(t * 5.0), 2, 0, 1, 0);
  }
  pushSprite(wx, wy, 1.0, 0.60, 0.28, 0.19, (150 + 22 * Math.sin(t * 1.3)) * flarePulse, 0, 0, 1, 0);
  pushSprite(wx, wy, 1.0, 0.74, 0.42, 0.32, 86 * flarePulse, 0, 0, 1, 0);
  pushSprite(wx, wy, 1.0, 0.80, 0.50, 1.0, 80 * (1 + 0.06 * Math.sin(t * 2.2)) * (1 + S.flareBoost * 0.2), 3, t * 0.22 + S.flareBoost * 2.5, 1, t);
}

function sceneForRender() {
  const sim = S.sim;
  let birdCount = 0;
  if (sim) birdCount = clamp(S.stats[4] | 0, 0, MAX_BIRDS);
  return {
    time: S.clock,
    worldW: S.worldW,
    worldH: S.worldH,
    dusk: S.duskVisual,
    dawn: S.dawnVisual,
    quality: S.quality >= 0.8 ? 1 : 0,
    wispX: S.lastWispX ?? S.worldW * 0.5,
    wispY: S.lastWispY ?? S.worldH * 0.48,
    wispGlow: S.wispGlow,
    birds: sim ? sim.birds : null,
    birdCount,
    hawks: sim ? sim.hawks : null,
    hawkCount: 0,
    motes: sim ? sim.motes : null,
    sprites: spriteScratch,
    spriteCount,
    reduced: S.reduced || S.soften || S.calm,
    vignette: S.mode === 'title' ? 0.82 : 1.0,
    rain: clamp(S.rainVisual, 0, 1) * (S.calm ? 0.55 : 1),
    lightning: S.lightning,
    calm: S.calm,
    roost: { x: S.worldW * 0.78, open: S.roostVisual },
    plumage: plumageNow(),
  };
}

function renderFrame() {
  const scene = sceneForRender();
  if (S.sim && S.renderer) {
    scene.hawkCount = S.renderer.uploadHawks(S.sim.hawks, MAX_HAWKS, S.clock);
  }
  buildSprites();
  scene.spriteCount = spriteCount;
  S.renderer.render(scene);
}

// ── Resize & adaptive render quality ──────────────────────────────────────────────────────────

function measure(force = false) {
  const stage = el.stage;
  const cw = Math.max(1, stage.clientWidth || window.innerWidth);
  const ch = Math.max(1, stage.clientHeight || window.innerHeight);
  const aspect = clamp(cw / ch, WORLD_MIN_ASPECT, WORLD_MAX_ASPECT);
  const nw = WORLD_H * aspect;
  const nh = WORLD_H;
  const sizeChanged = Math.abs(cw - S.cssW) > 0.5 || Math.abs(ch - S.cssH) > 0.5;
  const worldChanged = force || Math.abs(nw - S.worldW) > 0.01 || Math.abs(nh - S.worldH) > 0.01;
  if (!sizeChanged && !worldChanged && !force) return;
  const oldW = S.worldW;
  const oldH = S.worldH;
  S.cssW = cw;
  S.cssH = ch;
  S.worldW = nw;
  S.worldH = nh;
  const baseDpr = Math.min(window.devicePixelRatio || 1, 1.6) * S.quality;
  let pw = Math.max(1, Math.round(cw * baseDpr));
  let ph = Math.max(1, Math.round(ch * baseDpr));
  const maxPixels = 3_200_000;
  if (pw * ph > maxPixels) {
    const k = Math.sqrt(maxPixels / (pw * ph));
    pw = Math.max(1, Math.round(pw * k));
    ph = Math.max(1, Math.round(ph * k));
  }
  if (S.renderer) S.renderer.setSize(pw, ph, nw, nh, baseDpr);
  S.pausedRendered = false;
  if (S.sim) {
    if (worldChanged) {
      const rx = nw / (oldW || nw);
      const ry = nh / (oldH || nh);
      S.sim.resize(nw, nh);
      S.aimX = clamp(S.aimX * rx, 24, nw - 24);
      S.aimY = clamp(S.aimY * ry, 42, nh - 50);
      initAmbient();
    }
  }
}

function dropQuality() {
  if (S.fixedQuality) return;
  const next = S.quality > 0.85 ? 0.8 : 0.72;
  if (next < S.quality - 0.01) {
    S.quality = next;
    measure(true);
  }
}

// ── Main loop ─────────────────────────────────────────────────────────────────────────────────

function frame(now) {
  S.raf = requestAnimationFrame(frame);
  if (!S.lastFrame) S.lastFrame = now;
  let dt = (now - S.lastFrame) / 1000;
  S.lastFrame = now;
  if (!(dt > 0)) dt = 0.016;
  const rawDt = dt;
  dt = clamp(dt, 0, 0.05);

  if (!S.sim) return;

  // Polled before the paused check so a gamepad Start button can resume a paused flight.
  pollGamepad(rawDt);

  if (S.mode === 'paused' || S.mode === 'draft') {
    // Draw one clean frame under the blur, then rest: a paused sky should not burn battery.
    if (!S.pausedRendered) {
      updateVisuals(0);
      renderFrame();
      S.pausedRendered = true;
    }
    S.perfAccum = 0; S.perfSq = 0; S.perfWork = 0; S.perfFrames = 0;
    return;
  }

  if (S.slowmo > 0) {
    S.slowmo = Math.max(0, S.slowmo - rawDt);
    dt *= 0.34;
  }

  const wasPlaying = S.mode === 'playing';
  const workStart = performance.now();
  updateAimFromKeys(dt);
  updateVisuals(dt);
  stepSimulation(dt);

  // If the simulation just ended a leg, the HUD still gets one last clean sync.
  syncHud(false);
  renderFrame();
  const workMs = performance.now() - workStart;

  // adaptive resolution: drop only for real work overload or erratic slow pacing.
  // A steady 30 Hz display / Low Power Mode cadence has low jitter and is left alone.
  if (wasPlaying && !S.fixedQuality) {
    S.perfAccum += rawDt;
    S.perfSq += rawDt * rawDt;
    S.perfWork += workMs;
    S.perfFrames++;
    if (S.perfFrames >= 75) {
      const n = S.perfFrames;
      const avg = S.perfAccum / n;
      const variance = Math.max(0, S.perfSq / n - avg * avg);
      const jitter = Math.sqrt(variance);
      const avgWork = S.perfWork / n;
      S.perfAccum = 0; S.perfSq = 0; S.perfWork = 0; S.perfFrames = 0;
      const overloaded = avg > 0.0215 && (jitter > 0.0045 || avgWork > 12.0);
      if (overloaded) S.slowWindows++; else S.slowWindows = 0;
      if (S.slowWindows >= 2) { S.slowWindows = 0; dropQuality(); }
    }
  }
}

// ── Boot ──────────────────────────────────────────────────────────────────────────────────────

async function boot() {
  el.defeatLegsRow = $('defeat-legs-row');
  el.roostGoalLabel = $('roost-goal-label');
  try { S.muted = localStorage.getItem('vesper.muted.v1') === '1'; } catch { S.muted = false; }
  if (params.get('mute') === '1') S.muted = true;
  if (params.get('quality') === 'low') S.quality = 0.75;

  S.dailyDate = params.get('daily') && params.get('daily') !== '1' ? params.get('daily') : utcDateStr();
  S.dailySeed = fnv1a('vesper-daily-' + S.dailyDate) || 1;
  S.dailyModifier = dailyModifierFor(S.dailySeed);
  loadMemory();

  const readBool = (key, fallback) => { try { const v = localStorage.getItem(key); return v === null ? fallback : v === '1'; } catch { return fallback; } };
  S.soften = params.get('soften') === '1' || reducedMotionQuery.matches || readBool('vesper.soften.v1', false);
  S.contrast = params.get('contrast') === '1' || readBool('vesper.contrast.v1', false);
  S.calm = params.get('calm') === '1' || readBool('vesper.calm.v1', false);
  S.selectedMode = params.get('daily') ? 'daily' : params.get('mode') === 'endless' ? 'endless' : 'campaign';
  applySettings(false);

  if (reducedMotionQuery.addEventListener) {
    reducedMotionQuery.addEventListener('change', (e) => {
      S.reduced = e.matches || params.get('reduced') === '1';
      if (e.matches) { S.soften = true; applySettings(false); }
    });
  }
  if (coarsePointerQuery.addEventListener) {
    coarsePointerQuery.addEventListener('change', (e) => { S.coarse = e.matches; S.lastFoldLabel = ''; });
  }
  syncMuteButton();
  syncFullscreenButton();
  el.app.dataset.screen = 'loading';
  if (el.title) el.title.hidden = true;
  if (el.boot) el.boot.hidden = false;

  // geometry first, so Wasm initializes at the right world size
  S.cssW = Math.max(1, el.stage.clientWidth || window.innerWidth);
  S.cssH = Math.max(1, el.stage.clientHeight || window.innerHeight);
  S.worldW = WORLD_H * clamp(S.cssW / S.cssH, WORLD_MIN_ASPECT, WORLD_MAX_ASPECT);
  S.worldH = WORLD_H;
  S.aimX = S.worldW * 0.5;
  S.aimY = S.worldH * 0.47;
  S.lastWispX = S.aimX;
  S.lastWispY = S.aimY;

  try {
    S.renderer = createRenderer(el.canvas);
  } catch (err) {
    showBootError(err && err.message ? err.message : 'VESPER needs WebGL2, which this browser did not provide.');
    return;
  }
  initAmbient();
  measure(true);

  try {
    S.sim = await loadSim();
  } catch (err) {
    showBootError(err && err.message ? err.message : 'The simulation failed to load.');
    return;
  }
  S.audio = createAudio();
  S.audio.setMuted(S.muted);
  S.sim.resize(S.worldW, S.worldH);
  wireInput();
  if (window.ResizeObserver) {
    new ResizeObserver(() => measure(false)).observe(el.stage);
  }
  window.addEventListener('resize', () => measure(false));
  window.addEventListener('orientationchange', () => setTimeout(() => measure(false), 120));
  measure(true);
  S.stats.set(S.sim.stats);
  S.clock = 0;
  S.lastFrame = 0;
  el.boot.hidden = true;
  showTitle();
  S.lastFrame = performance.now();
  S.raf = requestAnimationFrame(frame);
  installDebugApi();
}

// A small public handle for tests, the console and curious players.
function installDebugApi() {
  const api = {
    get mode() { return S.mode; },
    get runMode() { return S.runMode; },
    get selectedMode() { return S.selectedMode; },
    get stats() { return Array.from(S.stats); },
    get world() { return { w: S.worldW, h: S.worldH, cssW: S.cssW, cssH: S.cssH }; },
    get clock() { return S.clock; },
    get best() { return S.best; },
    get dailyBest() { return { date: S.dailyDate, best: S.dailyBestDate === S.dailyDate ? S.dailyBest : 0, seed: S.dailySeed }; },
    get endlessBest() { return { ...S.endlessBest }; },
    get unlocked() { return [...S.unlocked]; },
    get plumage() { return S.plumage; },
    get settings() { return { soften: S.soften, contrast: S.contrast, calm: S.calm, reduced: S.reduced, muted: S.muted }; },
    get runSeed() { return S.currentRunSeed; },
    get shareOpen() { return S.shareOpen; },
    get lastSummary() { return S.lastSummary; },
    get dailyModifier() { const m = dailyMod(); return { id: m.id, name: m.name, blurb: m.blurb }; },
    get modifier() { return S.runMode === 'daily' ? S.dailyModifier : 0; },
    get blessings() { return [...S.blessings]; },
    get pendingBlessings() { return S.pendingBlessings.map((b) => ({ id: b.id, name: b.name, index: b.index })); },
    get selectedBlessing() { return S.selectedBlessing; },
    confirmDraft: (idx = -1) => confirmDraft(idx),
    get riseReady() { return (S.stats[32] || 0) > 0.5; },
    get bloomAura() { return S.stats[35] || 0; },
    get quality() { return S.quality; },
    get gamepadSeen() { return S.gamepadSeen; },
    get wisp() { return { x: simWispX(), y: simWispY() }; },
    get motion() { return { wispX: S.lastWispX, wispY: S.lastWispY, sprites: spriteCount, particles: VFX.particles.length, seed: S.seed, roostVisual: S.roostVisual, rain: S.rainVisual, lightning: S.lightning }; },
    get motes() {
      const out = [];
      if (S.sim) {
        const m = S.sim.motes;
        for (let i = 0; i < MAX_MOTES; i++) {
          if (m[i * 8 + 2] > 0.5) { const sz = m[i * 8 + 5]; const vx = m[i * 8 + 6]; out.push({ x: m[i * 8], y: m[i * 8 + 1], age: m[i * 8 + 4], size: sz, comet: sz > 1.5, arc: sz > 1.5 ? 0 : Math.round(vx || 0), vx, vy: m[i * 8 + 7] }); }
        }
      }
      return out;
    },
    get hawks() {
      const out = [];
      if (S.sim) {
        const h = S.sim.hawks;
        for (let i = 0; i < MAX_HAWKS; i++) {
          if (h[i * 8 + 4] > 0.5) out.push({
            index: i, species: hawkSpecies(i),
            x: h[i * 8], y: h[i * 8 + 1], state: h[i * 8 + 4], timer: h[i * 8 + 5],
          });
        }
      }
      return out;
    },
    get audioReady() { return !!(S.audio && S.audio.ready); },
    get audioState() { return S.audio ? S.audio.state : 'none'; },
    get reduced() { return S.reduced; },
    get coarse() { return S.coarse; },
    get muted() { return S.muted; },
    get canvas() { return { w: el.canvas.width, h: el.canvas.height }; },
    start: (mode) => startRun(mode || S.selectedMode || 'campaign', { skipDraft: true }),
    next: () => continueFlight(),
    pause: () => pauseGame(),
    resume: () => resumeGame(),
    title: () => returnToTitle(),
    selectMode: (mode) => selectMode(mode),
    selectPlumage: (key) => selectPlumage(key),
    flare: () => { if (S.mode === 'playing') S.flareQueued = true; },
    holdFold: (on) => { S.forceFold = !!on; },
    aimTo: (x, y, active = true) => {
      S.aimX = clamp(x, 24, S.worldW - 24);
      S.aimY = clamp(y, 42, S.worldH - 50);
      S.aimActive = active;
      S.aimSource = active ? 'api' : 'none';
    },
    /** Fast-forward the deterministic simulation (no rendering) for QA and the curious. */
    advance(seconds, aimFn, opts = {}) {
      if (!S.sim) return { mode: S.mode, frames: 0 };
      const dt = 1 / 60;
      const frames = Math.max(0, Math.round(seconds * 60));
      let done = 0;
      S.fastForwarding = true;
      try {
        for (let i = 0; i < frames; i++) {
          if (S.mode !== 'playing' && !opts.continueScreens) break;
          if (S.mode === 'legClear' && opts.autoContinue) continueFlight();
          if ((S.mode === 'victory' || S.mode === 'defeat') && opts.autoContinue) break;
          let fold = !!opts.fold;
          if (typeof aimFn === 'function') {
            const aim = aimFn({ stats: Array.from(S.stats), clock: S.clock, w: S.worldW, h: S.worldH, sim: S.sim });
            if (aim && Number.isFinite(aim.x) && Number.isFinite(aim.y)) {
              S.aimX = clamp(aim.x, 24, S.worldW - 24);
              S.aimY = clamp(aim.y, 42, S.worldH - 50);
              S.aimActive = true;
              S.aimSource = 'api';
              if (aim.flare) S.flareQueued = true;
              if (aim.fold) fold = true;
            } else {
              S.aimActive = false;
            }
          }
          S.forceFold = fold;
          if (opts.flareEvery && i % Math.round(opts.flareEvery * 60) === 0) S.flareQueued = true;
          updateVisuals(dt);
          stepSimulation(dt);
          done++;
        }
      } finally {
        S.fastForwarding = false;
        S.forceFold = false;
      }
      syncHud(true);
      return { mode: S.mode, frames: done, stats: Array.from(S.stats) };
    },
  };
  window.vesper = api;
}

boot().catch((err) => {
  console.error(err);
  showBootError(err && err.message ? err.message : 'Something went wrong while waking the flock.');
});
