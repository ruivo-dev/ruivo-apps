// DOMAIN EXPANSION host: loads the Blood-compiled WebAssembly core, turns
// pointer / keyboard intent into aim + input bits, renders the snapshot via
// DomainStage, and layers the editorial UI, HUD, floaters and synth audio.
import { DomainStage } from './scene.js';
import { DomainAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const params = new URLSearchParams(location.search);
const QA = params.has('qa');
const ADAPT = !params.has('no-adapt');
const MOBILE = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && innerWidth < 900);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const STEP = 1 / 60;

const STATE_FLOATS = 1024, OUT_FLOATS = 1024, OUT_EVENTS = 64, OUT_TARGETS = 256, OUT_SLASHES = 448, OUT_PULSES = 736;
const H = {
  MODE: 0, DOMAIN: 1, CAST_T: 2, TIME: 3, ENERGY: 4, PHASE: 5, RISE: 6, WORLD: 7, BLOOM: 8, WAVE_R: 9, WAVE_A: 10, FLASH: 11, SHAKE: 12,
  CASTER_X: 13, CASTER_Y: 14, CASTER_Z: 15, CASTER_YAW: 16, CASTER_GLOW: 17, CAM_X: 18, CAM_Y: 19, CAM_Z: 20, LOOK_X: 21, LOOK_Y: 22, LOOK_Z: 23, FOV: 24, ROLL: 25,
  SCORE: 26, COMBO: 27, COMBO_T: 28, KILLS: 29, CLEAVE: 30, OPEN_T: 31, SUB: 32, PROGRESS: 33, SLASH_N: 34, ALIVE: 35, EV_N: 36, AIM_X: 37, AIM_Y: 38, AIM_Z: 39,
  STRIKE_CD: 40, STRUCK: 41, TARGET_SEQ: 42, BEST_COMBO: 43, DOMAIN_R: 44, COMBO_MULT: 45, OPEN_PULSE: 46, CAST_FLAGS: 47, OPACITY: 48, PULSE_N: 49,
  INTEGRITY: 50, THIRD_CD: 51, THIRD_READY: 52, BOSS_ACTIVE: 53, BOSS_HP: 54, BOSS_MAX: 55, NEXT_BOSS: 56, BREACH_T: 57, LOSE_T: 58, THIRD_LAST: 59,
};
const EV = { START: 1, SIGN: 2, FLASH: 3, BLOOM: 4, FULL: 5, READY: 6, STRIKE: 7, CLEAVE: 8, HIT: 9, KILL: 10, RESPAWN: 11, AMBIENT: 12, BREACH: 13, LOSE: 14, THIRD: 15, BOSS_SPAWN: 16, BOSS_DOWN: 17 };
const IN_STRIKE = 1, IN_CLEAVE = 2, IN_THIRD = 4;
const CAST_END = 9.6;

const DOMAINS = [
  {
    key: 'shrine', name: 'Malevolent Shrine', jp: '伏魔御廚子', romaji: 'Fukuma Mizushi', user: 'Ryomen Sukuna', userJp: '両面宿儺', role: 'KING OF CURSES',
    quote: '"You should be proud. You\'re about to witness something rare."', tagline: 'A barrierless domain. No walls. No mercy. Only the shrine and its endless slashes.',
    sub: 'OPEN DOMAIN · 200 METERS', strikeJp: '解', strikeEn: 'Dismantle', surgeJp: '捌', surgeEn: 'Cleave', input: 'CLICK / TAP', surgeInput: 'HOLD SPACE / RIGHT CLICK',
    castQuote: 'You should be proud. You\'re about to witness something rare.', castTag: 'Special Grade Cursed Spirit · Shibuya',
    thirdJp: '竈', thirdEn: 'Fuga', thirdShort: 'FUGA', thirdInput: 'Q · FURNACE ARROW · 7.5S', bossName: '特級呪霊 · CALAMITY', failSub: 'Malevolent Shrine collapsed. The curses remain.',
    track: 'VIOLET NOISE',
  },
  {
    key: 'void', name: 'Unlimited Void', jp: '無量空処', romaji: 'Muryōkūsho', user: 'Satoru Gojo', userJp: '五条悟', role: 'THE HONORED ONE',
    quote: '"Throughout Heaven and Earth, I alone am the honored one."', tagline: 'Infinite space. Infinite information. The mind receives everything and can act on nothing.',
    sub: 'CLOSED BARRIER · INFINITE INFORMATION', strikeJp: '空', strikeEn: 'Void Collapse', surgeJp: '無', surgeEn: 'Infinite Info', input: 'CLICK / TAP', surgeInput: 'HOLD SPACE / RIGHT CLICK',
    castQuote: 'Throughout Heaven and Earth, I alone am the honored one.', castTag: 'Special Grade Sorcerer · Jujutsu High',
    thirdJp: '斥', thirdEn: 'Infinity Repel', thirdShort: 'REPEL', thirdInput: 'Q · INFINITY REPEL · 7.5S', bossName: '特級呪霊 · NULL WALKER', failSub: 'Unlimited Void collapsed. The mind slips back into the dark.',
  },
  {
    key: 'shadow', name: 'Chimera Shadow Garden', jp: '嵌合暗翳庭', romaji: 'Kangō An\'eitei', user: 'Megumi Fushiguro', userJp: '伏黒恵', role: 'TEN SHADOWS TECHNIQUE',
    quote: '"Domain Expansion: Chimera Shadow Garden."', tagline: 'A sea of living shadow floods the field. Every shadow is a door — and something is waiting behind it.',
    sub: 'INCOMPLETE BARRIER · SHADOW SEA', strikeJp: '影', strikeEn: 'Shadow Hand', surgeJp: '嵌', surgeEn: 'Chimera Tide', input: 'CLICK / TAP', surgeInput: 'HOLD SPACE / RIGHT CLICK',
    castQuote: 'Domain Expansion: Chimera Shadow Garden.', castTag: 'Ten Shadows Technique · First-Year Sorcerer',
    thirdJp: '鵺', thirdEn: 'Nue', thirdShort: 'NUE', thirdInput: 'Q · NUE LIGHTNING · 7.5S', bossName: '特級呪霊 · DEEP MAW', failSub: 'Chimera Shadow Garden collapsed. The shadows close over you.',
  },
];
const DEFAULT_AIM_Y = [3.6, 4.3, 2.6];

const app = $('app');
const stage = new DomainStage($('stage'), { preserve: QA });
const audio = new DomainAudio();
audio.preloadVoice();

// ---------------------------------------------------------------- save data
const SAVE_KEY = 'domain-expansion-v1';
const state = { domain: 0, muted: false, best: [0, 0, 0], bestCombo: [0, 0, 0] };
(function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      state.domain = clamp(+raw.domain | 0, 0, 2);
      state.muted = !!raw.muted;
      if (Array.isArray(raw.best)) state.best = [0, 1, 2].map((i) => Math.max(0, Math.floor(+raw.best[i] || 0)));
      if (Array.isArray(raw.bestCombo)) state.bestCombo = [0, 1, 2].map((i) => Math.max(0, Math.floor(+raw.bestCombo[i] || 0)));
    }
  } catch (e) { /* ignore */ }
})();
let saveDirty = false, lastSave = 0;
function saveState(force = false) {
  if (!force && (!saveDirty || performance.now() - lastSave < 900)) return;
  saveDirty = false; lastSave = performance.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ domain: state.domain, muted: state.muted, best: state.best, bestCombo: state.bestCombo })); } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------- WASM core
const core = { e: null, statePtr: 0, outPtr: 0, state: null, out: null, bytes: 0, imports: 0 };
async function loadCore() {
  const res = await fetch('game.wasm', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`game.wasm: HTTP ${res.status}`);
  const bytes = await res.arrayBuffer(); core.bytes = bytes.byteLength;
  const { instance, module } = await WebAssembly.instantiate(bytes, {});
  const imports = WebAssembly.Module.imports(module); core.imports = imports.length;
  if (imports.length) throw new Error('Unexpected WASM imports: ' + imports.map((i) => i.module + '.' + i.name).join(', '));
  const e = instance.exports; e.__wasm_call_ctors?.();
  for (const sym of ['blood_alloc', 'reset', 'preview', 'start_domain', 'skip_cast', 'set_compact', 'tick', 'memory']) if (!(sym in e)) throw new Error('Missing WASM export: ' + sym);
  core.e = e;
  core.statePtr = e.blood_alloc(STATE_FLOATS * 4, 16) >>> 0;
  core.outPtr = e.blood_alloc(OUT_FLOATS * 4, 16) >>> 0;
  if (!core.statePtr || !core.outPtr) throw new Error('Blood allocator returned null');
  core.state = new Float32Array(e.memory.buffer, core.statePtr, STATE_FLOATS);
  core.out = new Float32Array(e.memory.buffer, core.outPtr, OUT_FLOATS);
  e.preview(core.statePtr, STATE_FLOATS, state.domain, 1);
  syncCompact(true);
  e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
}

// Portrait / narrow screens ask the Blood core to pull casts, targets and FOV inward.
function compactFlag() { return (innerWidth / Math.max(1, innerHeight)) < 0.8 ? 1 : 0; }
function syncCompact(force = false) {
  if (!core.e) return;
  const c = compactFlag();
  if (force || core.compact !== c) { core.e.set_compact(core.statePtr, STATE_FLOATS, c); core.compact = c; }
}

// ---------------------------------------------------------------- snapshot parsing
const snap = { targets: [], slashes: [], pulses: [] };
function parseSnapshot(out, evOut) {
  const s = snap;
  s.mode = out[H.MODE] | 0; s.domain = out[H.DOMAIN] | 0;
  s.castT = out[H.CAST_T]; s.time = out[H.TIME]; s.energy = out[H.ENERGY]; s.phase = out[H.PHASE] | 0; s.rise = out[H.RISE]; s.world = out[H.WORLD]; s.bloom = out[H.BLOOM];
  s.waveR = out[H.WAVE_R]; s.waveA = out[H.WAVE_A]; s.flash = out[H.FLASH]; s.shake = out[H.SHAKE];
  s.casterX = out[H.CASTER_X]; s.casterY = out[H.CASTER_Y]; s.casterZ = out[H.CASTER_Z]; s.casterYaw = out[H.CASTER_YAW]; s.casterGlow = out[H.CASTER_GLOW];
  s.camX = out[H.CAM_X]; s.camY = out[H.CAM_Y]; s.camZ = out[H.CAM_Z]; s.lookX = out[H.LOOK_X]; s.lookY = out[H.LOOK_Y]; s.lookZ = out[H.LOOK_Z]; s.fov = out[H.FOV]; s.roll = out[H.ROLL];
  s.score = out[H.SCORE]; s.combo = out[H.COMBO] | 0; s.comboT = out[H.COMBO_T]; s.kills = out[H.KILLS] | 0; s.cleave = out[H.CLEAVE]; s.openT = out[H.OPEN_T];
  s.progress = out[H.PROGRESS]; s.alive = out[H.ALIVE] | 0; s.aimX = out[H.AIM_X]; s.aimY = out[H.AIM_Y]; s.aimZ = out[H.AIM_Z];
  s.strikeCD = out[H.STRIKE_CD]; s.bestCombo = out[H.BEST_COMBO] | 0; s.comboMult = out[H.COMBO_MULT]; s.castFlags = out[H.CAST_FLAGS] | 0;
  s.integrity = out[H.INTEGRITY]; s.thirdCD = out[H.THIRD_CD]; s.thirdReady = out[H.THIRD_READY] > 0.5; s.bossActive = out[H.BOSS_ACTIVE] | 0;
  s.bossHP = out[H.BOSS_HP]; s.bossMax = out[H.BOSS_MAX]; s.nextBoss = out[H.NEXT_BOSS]; s.breachT = out[H.BREACH_T]; s.loseT = out[H.LOSE_T]; s.thirdLast = out[H.THIRD_LAST];
  const tn = 10;
  for (let i = 0; i < tn; i++) {
    const b = OUT_TARGETS + i * 16; const st = out[b] | 0; let t = s.targets[i];
    if (!t) t = s.targets[i] = {};
    t.state = st;
    if (st === 0) continue;
    t.x = out[b + 1]; t.y = out[b + 2]; t.z = out[b + 3]; t.hp = out[b + 4]; t.maxHp = out[b + 5]; t.r = out[b + 6]; t.kind = out[b + 7] | 0; t.age = out[b + 8]; t.hitT = out[b + 9];
    t.seed = out[b + 10]; t.bob = out[b + 11]; t.spd = out[b + 12]; t.spawnT = out[b + 13]; t.variant = out[b + 14] | 0; t.atk = out[b + 15];
  }
  // slashes
  const sn = out[H.SLASH_N] | 0; s.slashes.length = 0;
  for (let i = 0; i < sn; i++) {
    const b = OUT_SLASHES + i * 12;
    s.slashes.push({ x: out[b], y: out[b + 1], z: out[b + 2], yaw: out[b + 3], tilt: out[b + 4], len: out[b + 5], width: out[b + 6], age: out[b + 7], life: out[b + 8], style: out[b + 9] | 0, variant: out[b + 10] | 0 });
  }
  // pulses
  const pn = out[H.PULSE_N] | 0; s.pulses.length = 0;
  for (let i = 0; i < pn; i++) {
    const b = OUT_PULSES + i * 8;
    s.pulses.push({ x: out[b], y: out[b + 1], z: out[b + 2], r: out[b + 3], age: out[b + 4], life: out[b + 5], kind: out[b + 6] | 0 });
  }
  // events (consumed by audio/UI only)
  const en = out[H.EV_N] | 0; if (evOut) {
    evOut.length = 0;
    for (let i = 0; i < en; i++) {
      const b = OUT_EVENTS + i * 8;
      evOut.push({ type: out[b] | 0, x: out[b + 1], y: out[b + 2], z: out[b + 3], a: out[b + 4], b: out[b + 5], c: out[b + 6], d: out[b + 7] });
    }
  }
  return s;
}

// ---------------------------------------------------------------- UI refs
const el = {
  boot: $('boot'), bootBar: $('boot-bar'), bootStatus: $('boot-status'), bootErr: $('boot-error'), bootPct: $('boot-pct'),
  menu: $('menu'), cinema: $('cinema'), hud: $('hud'), reticle: $('reticle'),
  menuKp: $('menu-kp'), menuTitle: $('menu-title'), menuRomaji: $('menu-romaji'), menuTagline: $('menu-tagline'), menuUserJp: $('menu-user-jp'), menuUser: $('menu-user'), menuRole: $('menu-role'),
  menuBest: $('menu-best'), menuBestSub: $('menu-best-sub'), modelCredit: $('model-credit'), enter: $('enter-btn'), tabs: [...document.querySelectorAll('.domain-tab')],
  cqSpeaker: $('cq-speaker'), cqText: $('cq-text'), ctUserJp: $('ct-user-jp'), ctRole: $('ct-role'), ctJp: $('ct-jp'), ctEn: $('ct-en'), ctSub: $('ct-sub'), ctTag: $('ct-tag'), cineBar: $('cine-bar'), skip: $('skip-btn'),
  hudDomainJp: $('hud-domain-jp'), hudDomainEn: $('hud-domain-en'), hudUser: $('hud-user'), score: $('hud-score'), combo: $('hud-combo'), mult: $('hud-mult'), alive: $('hud-alive'), comboBox: $('combo-box'), comboFill: $('combo-fill'),
  strikeJp: $('hud-strike-jp'), strikeEn: $('hud-strike-en'), surgeJp: $('hud-surge-jp'), surgeEn: $('hud-surge-en'), strikeInput: $('hud-strike-input'), surgeInput: $('hud-surge-input'),
  techPrimary: $('tech-primary'), techSurge: $('tech-surge'), pressureFill: $('pressure-fill'), surgeBtn: $('touch-surge'), touchControls: $('touch-controls'), hint: $('hud-hint'),
  techThird: $('tech-third'), thirdJp: $('hud-third-jp'), thirdEn: $('hud-third-en'), thirdInput: $('hud-third-input'), thirdCd: $('hud-third-cd'),
  touchThird: $('touch-third'), touchThirdJp: $('touch-third-jp'), touchThirdEn: $('touch-third-en'),
  integrityBox: $('integrity-box'), integrityFill: $('integrity-fill'), hudIntegrity: $('hud-integrity'), breachFlash: $('breach-flash'),
  bossBar: $('boss-bar'), bossName: $('boss-name'), bossFill: $('boss-fill'), bossHp: $('boss-hp'), bossMax: $('boss-max'),
  failSub: $('fail-sub'), failScore: $('fail-score'), failKills: $('fail-kills'), failCombo: $('fail-combo'), failRetry: $('fail-retry'), failExit: $('fail-exit'),
  recast: $('recast-btn'), exit: $('exit-btn'), sound: $('sound-btn'), soundLabel: $('sound-label'), fps: $('fps'), perf: $('perf'), quality: $('quality-label'),
  floats: $('floats'),
};

let uiMode = 'loading'; let uiModeNum = -1; let prevModeForFx = 'loading';
let aim = { x: 0, y: 3.6 };
let pointer = { x: -1, y: -1, inside: false, moved: false };
let strikeHeld = false, surgeHeld = false, surgeBtnHeld = false, tapStrike = false, tapThird = false;
let comboBestSeen = 0; let currentBest = 0;

function fillDomainCopy() {
  el.cqSpeaker.textContent = DOMAINS[state.domain].userJp + ' · ' + DOMAINS[state.domain].user.toUpperCase();
  // menu copy
  const d = DOMAINS[state.domain];
  el.menuKp.textContent = d.jp; el.menuTitle.textContent = d.name; el.menuRomaji.textContent = d.romaji;
  el.menuTagline.textContent = d.tagline; el.menuUserJp.textContent = d.userJp; el.menuUser.textContent = d.user.toUpperCase(); el.menuRole.textContent = d.role;
  el.menuBest.textContent = state.best[state.domain].toLocaleString('en-US');
  el.menuBestSub.textContent = state.bestCombo[state.domain] > 0 ? `BEST COMBO ×${state.bestCombo[state.domain]}` : 'NO RUN YET';
  app.dataset.domain = String(state.domain);
  if (el.modelCredit) el.modelCredit.hidden = state.domain !== 0;
  document.documentElement.style.setProperty('--accent', ['#ff4a2c', '#72e8ff', '#63ece4'][state.domain]);
  document.documentElement.style.setProperty('--accent-2', ['#ffb15a', '#9b82ff', '#8f7cff'][state.domain]);
  for (const tab of el.tabs) { const on = +tab.dataset.domain === state.domain; tab.classList.toggle('active', on); tab.setAttribute('aria-selected', on ? 'true' : 'false'); tab.tabIndex = on ? 0 : -1; }
  // cinema copy
  const c = DOMAINS[state.domain];
  el.cqText.textContent = c.castQuote;
  el.ctUserJp.textContent = c.userJp; el.ctRole.textContent = c.role; el.ctJp.textContent = c.jp; el.ctEn.textContent = c.name; el.ctSub.textContent = c.sub; el.ctTag.textContent = c.castTag;
  el.hudDomainJp.textContent = c.jp; el.hudDomainEn.textContent = c.name.toUpperCase(); el.hudUser.textContent = c.user.toUpperCase() + ' · ' + c.role;
  el.strikeJp.textContent = c.strikeJp; el.strikeEn.textContent = c.strikeEn; el.surgeJp.textContent = c.surgeJp; el.surgeEn.textContent = c.surgeEn;
  el.thirdJp.textContent = c.thirdJp; el.thirdEn.textContent = c.thirdEn.toUpperCase();
  el.touchThirdJp.textContent = c.thirdJp; el.touchThirdEn.textContent = c.thirdShort;
  el.bossName.textContent = c.bossName;
  const touchUI = MOBILE || matchMedia('(pointer: coarse)').matches;
  el.strikeInput.textContent = touchUI ? 'TAP / HOLD SCENE' : c.input; el.surgeInput.textContent = touchUI ? 'HOLD SURGE BUTTON' : c.surgeInput;
  el.thirdInput.textContent = touchUI ? 'SIGNATURE · 7.5S' : c.thirdInput;
  el.hint.textContent = touchUI ? 'DRAG TO AIM · HOLD TO STRIKE · SURGE / SIG BUTTONS' : 'AIM WITH POINTER · Q SIGNATURE MOVE · THE SURE-HIT NEVER STOPS';
}

function applyModeVisuals(mode) {
  app.dataset.mode = mode;
  if (mode === 'menu') { fillDomainCopy(); }
  if (mode === 'cast') {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    fillDomainCopy(); el.cinema.dataset.phase = '0'; el.cineBar.style.transform = 'scaleX(0)'; el.cinema.classList.remove('settled', 'flashout');
    // force reflow so re-entering cast restarts CSS transitions/animations
    void el.cinema.offsetWidth;
  }
  if (mode === 'open') {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    comboBestSeen = 0; currentBest = state.best[state.domain]; el.hud.classList.remove('enter'); void el.hud.offsetWidth; el.hud.classList.add('enter');
  }
  if (mode === 'lose') {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    el.bossBar.hidden = true;
  }
}

function setMode(mode, opts = {}) {
  const prev = uiMode; uiMode = mode; uiModeNum = mode === 'menu' ? 0 : mode === 'cast' ? 1 : mode === 'open' ? 2 : mode === 'lose' ? 3 : -1;
  if (opts.audio !== false) audio.setMode(mode, uiMode === 'menu' || uiMode === 'loading' ? state.domain : snap.domain);
  applyModeVisuals(mode);
  prevModeForFx = prev;
}

// ---------------------------------------------------------------- domain flows
function selectDomain(d, user = true) {
  d = clamp(d | 0, 0, 2); if (d === state.domain && uiMode === 'menu') { if (user) { audio.uiTick(); } return; }
  state.domain = d; saveDirty = true; saveState(true);
  stage.setDomain(d);
  core.e.preview(core.statePtr, STATE_FLOATS, d, 1); syncCompact(true);
  aim = { x: 0, y: DEFAULT_AIM_Y[d] };
  fillDomainCopy();
  audio.setMode('menu', d);
  if (user) { audio.unlock(); audio.select(d); }
}

function enterDomain(dom = state.domain, seed = 0) {
  audio.unlock();
  const d = clamp(dom | 0, 0, 2); state.domain = d;
  stage.setDomain(d);
  core.e.start_domain(core.statePtr, STATE_FLOATS, state.domain, seed >>> 0); syncCompact(true);
  aim = { x: 0, y: DEFAULT_AIM_Y[state.domain] };
  pointer.moved = false;
  strikeHeld = false; surgeHeld = false; surgeBtnHeld = false; tapStrike = false; tapThird = false;
  el.bossBar.hidden = true; el.integrityBox.classList.remove('low', 'critical', 'hit'); el.breachFlash.classList.remove('hit');
  lastHud = {};
  setMode('cast');
  audio.uiConfirm();
  // Malevolent Shrine: layer the bundled "Domain Expansion -> Malevolent Shrine" voice clip over the cast
  audio.playDomainLine(state.domain, 1.20);
}

function skipCast() {
  if (uiMode !== 'cast') return;
  audio.stopVoice(0.12);
  core.e.skip_cast(core.statePtr, STATE_FLOATS); syncCompact(true);
  audio.uiTick();
}

function exitToMenu() {
  if (uiMode === 'menu') return;
  saveState(true);
  audio.stopVoice(0.12);
  strikeHeld = false; surgeHeld = false; surgeBtnHeld = false; tapStrike = false; tapThird = false;
  el.bossBar.hidden = true;
  core.e.preview(core.statePtr, STATE_FLOATS, state.domain, 1); syncCompact(true);
  aim = { x: 0, y: DEFAULT_AIM_Y[state.domain] };
  setMode('menu');
  audio.uiTick();
}

function recast() {
  if (uiMode === 'open' || uiMode === 'cast' || uiMode === 'lose') { saveState(true); enterDomain(state.domain, ((performance.now() * 1000) ^ (Math.random() * 0xffffffff)) >>> 0 || 7); }
}

// sync UI when Blood transitions on its own (cast -> open)
function applySnapshotMode(s) {
  const mode = s.mode === 2 ? 'open' : s.mode === 1 ? 'cast' : s.mode === 3 ? 'lose' : 'menu';
  if (mode === uiMode) return;
  const prev = uiMode;
  if (mode === 'open') {
    setMode('open', { audio: false }); prevModeForFx = prev;
    audio.unlock(); audio.setMode('open', state.domain); audio.domainReady(s.domain);
    pointer.inside = false; pointer.moved = false;
    aim = { x: 0, y: DEFAULT_AIM_Y[state.domain] };
    strikeHeld = false; surgeHeld = false; surgeBtnHeld = false; tapStrike = false; tapThird = false;
  } else if (mode === 'lose') {
    setMode('lose', { audio: false }); prevModeForFx = prev;
    audio.unlock(); audio.setMode('lose', state.domain);
    pointer.inside = false; pointer.moved = false; strikeHeld = false; surgeHeld = false; surgeBtnHeld = false; tapStrike = false; tapThird = false;
    el.failSub.textContent = DOMAINS[state.domain].failSub;
    el.failScore.textContent = Math.floor(s.score).toString().padStart(6, '0');
    el.failKills.textContent = String(s.kills);
    el.failCombo.textContent = '×' + s.bestCombo;
    el.reticle.classList.remove('on'); el.breachFlash.classList.remove('hit');
    saveState(true);
  } else if (mode === 'menu') { setMode('menu', { audio: false }); }
  else if (mode === 'cast') { setMode('cast', { audio: false }); }
}

// ---------------------------------------------------------------- cinema UI
let lastPhase = -1; let lastSubPhase = -1;
function updateCinema(s) {
  const ph = s.phase;
  if (ph !== lastPhase) {
    lastPhase = ph; el.cinema.dataset.phase = String(ph);
    if (ph === 1) { /* sign appears */ }
    if (ph === 2) { el.cinema.classList.add('flashout'); }
    if (ph >= 3) { el.cinema.classList.remove('flashout'); }
    if (ph >= 4) { el.cinema.classList.add('settled'); }
  }
  el.cineBar.style.transform = `scaleX(${clamp(s.progress, 0, 1).toFixed(4)})`;
}

// ---------------------------------------------------------------- HUD
let lastHud = {};
function setText(node, text, key) { if (lastHud[key] !== text) { lastHud[key] = text; node.textContent = text; } }
function updateHUD(s) {
  const d = s.domain;
  setText(el.score, Math.floor(s.score).toString().padStart(6, '0'), 'score');
  setText(el.combo, String(s.combo), 'combo');
  setText(el.mult, s.comboMult.toFixed(2), 'mult');
  setText(el.alive, String(Math.min(8, s.alive)).padStart(2, '0'), 'alive');
  const hot = s.combo >= 5; if (lastHud.hot !== hot) { lastHud.hot = hot; el.comboBox.classList.toggle('hot', hot); } else if (lastHud.hot === undefined) { el.comboBox.classList.toggle('hot', hot); lastHud.hot = hot; }
  const cf = clamp(s.comboT / 2.7, 0, 1); el.comboFill.style.transform = `scaleX(${cf.toFixed(3)})`;
  const surging = s.cleave > 0.12; if (lastHud.surging !== surging) { lastHud.surging = surging; el.techSurge.classList.toggle('active', surging); }
  const primed = s.strikeCD < 0.1; if (lastHud.primed !== primed) { lastHud.primed = primed; el.techPrimary.classList.toggle('ready', primed); }
  el.pressureFill.style.transform = `scaleX(${clamp(Math.max(s.cleave, 1 - s.strikeCD * (s.cleave > 0.1 ? 0 : 1)), 0, 1).toFixed(3)})`;
  // domain integrity
  const integ = clamp(s.integrity, 0, 100);
  setText(el.hudIntegrity, String(Math.round(integ)), 'integ');
  const iw = (integ / 100).toFixed(3);
  if (lastHud.iw !== iw) { lastHud.iw = iw; el.integrityFill.style.transform = `scaleX(${iw})`; }
  const low = integ < 50, crit = integ < 22;
  if (lastHud.low !== low || lastHud.crit !== crit) { lastHud.low = low; lastHud.crit = crit; el.integrityBox.classList.toggle('low', low); el.integrityBox.classList.toggle('critical', crit); }
  // signature move cooldown
  const thirdReady = !!s.thirdReady;
  if (lastHud.thirdReady !== thirdReady) { lastHud.thirdReady = thirdReady; el.techThird.classList.toggle('ready', thirdReady); el.techThird.classList.toggle('cooling', !thirdReady); el.touchThird.classList.toggle('ready', thirdReady); el.touchThird.classList.toggle('cooling', !thirdReady); }
  setText(el.thirdCd, thirdReady ? 'READY' : Math.max(0, s.thirdCD).toFixed(1), 'thirdCd');
  // boss wave bar
  const bossOn = s.bossActive > 0;
  if (lastHud.bossOn !== bossOn) { lastHud.bossOn = bossOn; el.bossBar.hidden = !bossOn; }
  if (bossOn) {
    const bf = (clamp(s.bossHP / Math.max(1, s.bossMax), 0, 1)).toFixed(3);
    if (lastHud.bf !== bf) { lastHud.bf = bf; el.bossFill.style.transform = `scaleX(${bf})`; }
    setText(el.bossHp, String(Math.max(0, Math.ceil(s.bossHP))), 'bossHp');
    setText(el.bossMax, String(Math.max(0, Math.ceil(s.bossMax))), 'bossMax');
  }
}

// ---------------------------------------------------------------- floating callouts
const floatPool = [];
const _proj = { x: 0, y: 0, z: 0, vis: false };
function projectToScreen(x, y, z) {
  const cam = stage.camera; const v = _proj;
  // world -> clip manually via camera matrices (avoids importing THREE in host)
  const e = cam.matrixWorldInverse.elements; const p = cam.projectionMatrix.elements;
  // matrixWorldInverse is not updated until camera.updateMatrixWorld; force it
  cam.updateMatrixWorld();
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  const e2 = cam.matrixWorldInverse.elements;
  const vx = e2[0] * x + e2[4] * y + e2[8] * z + e2[12];
  const vy = e2[1] * x + e2[5] * y + e2[9] * z + e2[13];
  const vz = e2[2] * x + e2[6] * y + e2[10] * z + e2[14];
  const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15];
  if (cw <= 0.001) { v.vis = false; return v; }
  const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12];
  const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13];
  v.x = (cx / cw * 0.5 + 0.5) * innerWidth; v.y = (-cy / cw * 0.5 + 0.5) * innerHeight; v.vis = cw > 0; v.z = cw;
  return v;
}
function spawnFloat(x, y, z, text, cls) {
  if (uiMode !== 'open' || document.hidden) return;
  const pr = projectToScreen(x, y, z); if (!pr.vis) return;
  if (pr.x < -60 || pr.x > innerWidth + 60 || pr.y < -40 || pr.y > innerHeight + 40) return;
  let elx = floatPool.find((f) => !f.active);
  if (!elx) { if (floatPool.length >= 26) return; const div = document.createElement('div'); elx = { el: div, active: false }; floatPool.push(elx); el.floats.appendChild(div); }
  elx.active = true; elx.el.className = 'float ' + cls; elx.el.textContent = text; elx.el.style.left = `${pr.x.toFixed(1)}px`; elx.el.style.top = `${pr.y.toFixed(1)}px`;
  elx.life = 0; elx.maxLife = cls.includes('kill') ? 1.0 : 0.72; elx.vy = cls.includes('kill') ? -66 : -46; elx.vx = (Math.random() - 0.5) * 26; elx.drift = 0; elx.el.style.opacity = '1';
}
function updateFloats(dt) {
  for (const f of floatPool) {
    if (!f.active) continue;
    f.life += dt; const k = f.life / f.maxLife;
    if (k >= 1) { f.active = false; f.el.style.opacity = '0'; f.el.style.display = 'none'; continue; }
    f.el.style.display = 'inline-block'; f.drift += f.vx * dt; f.el.style.transform = `translate(-50%, -50%) translate(${f.drift.toFixed(1)}px, ${(f.vy * k * f.life * 0.9 - 18 * k).toFixed(1)}px) scale(${(0.7 + 0.5 * Math.sin(Math.min(1, k * 3) * 1.57) + (1 - k) * 0.15).toFixed(3)})`;
    f.el.style.opacity = String(clamp((1 - k) * 2.0, 0, 1));
  }
}

// ---------------------------------------------------------------- event handling
const evScratch = [];
function processEvents(s, events) {
  if (!events || !events.length) return;
  const dom = s.domain; const d = DOMAINS[dom];
  for (const e of events) {
    switch (e.type) {
      case EV.SIGN: audio.sign(dom); break;
      case EV.FLASH: audio.flash(dom); break;
      case EV.BLOOM: audio.bloom(dom); break;
      case EV.FULL: audio.full(dom); break;
      case EV.STRIKE: {
        const hit = e.a > 0.5; audio.strike(dom, hit);
        if (hit) spawnFloat(e.x, e.y + 0.35, e.z, d.strikeJp, 'glyph');
        break;
      }
      case EV.CLEAVE: audio.cleave(dom); break;
      case EV.HIT: {
        const strong = e.b < 0.5; audio.hit(dom, e.b, strong);
        if (strong) spawnFloat(e.x - 0.35 + (Math.random() - 0.5) * 0.4, e.y + 0.85, e.z + 0.2, Math.round(e.a).toString(), 'dmg');
        break;
      }
      case EV.KILL: {
        audio.kill(dom);
        const combo = e.b || 0; const gain = Math.round(150 * Math.min(3, 1 + combo * 0.05));
        spawnFloat(e.x, e.y + 0.55, e.z, `+${gain}`, 'kill');
        break;
      }
      case EV.RESPAWN: audio.respawn(dom); break;
      case EV.AMBIENT: audio.ambientHit(dom); break;
      case EV.BREACH: {
        audio.breach(dom);
        spawnFloat(e.x, e.y + 0.7, e.z, `-${Math.round(e.a)} INTEGRITY`, 'breach');
        el.integrityBox.classList.remove('hit'); void el.integrityBox.offsetWidth; el.integrityBox.classList.add('hit');
        el.breachFlash.classList.remove('hit'); void el.breachFlash.offsetWidth; el.breachFlash.classList.add('hit');
        break;
      }
      case EV.LOSE: audio.lose(dom); break;
      case EV.THIRD: {
        audio.third(dom);
        spawnFloat(e.x, e.y + 0.85, e.z, d.thirdJp, 'glyph third');
        el.techThird.classList.remove('fired'); void el.techThird.offsetWidth; el.techThird.classList.add('fired');
        el.touchThird.classList.remove('fired'); void el.touchThird.offsetWidth; el.touchThird.classList.add('fired');
        setTimeout(() => { el.touchThird.classList.remove('fired'); }, 380);
        break;
      }
      case EV.BOSS_SPAWN: {
        audio.bossSpawn(dom);
        spawnFloat(e.x, e.y + 1.6, e.z, '特級呪霊', 'glyph boss');
        break;
      }
      case EV.BOSS_DOWN: {
        audio.bossDown(dom);
        spawnFloat(e.x, e.y + 1.2, e.z, 'CALAMITY EXORCISED', 'kill boss');
        el.integrityBox.classList.remove('hit'); void el.integrityBox.offsetWidth; el.integrityBox.classList.add('hit');
        break;
      }
      default: break;
    }
  }
}

// ---------------------------------------------------------------- input
function updateAimFromPointer() {
  if (uiMode !== 'open') return;
  if (pointer.x < 0) return;
  const a = stage.aimFromPointer(pointer.x, pointer.y); aim.x = a.x; aim.y = a.y;
}

el.enter.addEventListener('click', () => { enterDomain(state.domain, 0); });
el.tabs.forEach((tab) => {
  tab.addEventListener('click', () => { if (uiMode !== 'menu') return; selectDomain(+tab.dataset.domain, true); el.enter.focus({ preventScroll: true }); });
  tab.addEventListener('keydown', (e) => {
    if (uiMode !== 'menu') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); const n = (+tab.dataset.domain + 1) % 3; selectDomain(n, true); el.enter.focus({ preventScroll: true }); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); const n = (+tab.dataset.domain + 2) % 3; selectDomain(n, true); el.enter.focus({ preventScroll: true }); }
  });
});
el.skip.addEventListener('click', () => skipCast());
el.recast.addEventListener('click', () => recast());
el.exit.addEventListener('click', () => exitToMenu());
el.failRetry.addEventListener('click', () => recast());
el.failExit.addEventListener('click', () => exitToMenu());
el.sound.addEventListener('click', () => toggleSound());

function setSoundVisual() {
  el.sound.classList.toggle('muted', state.muted); el.sound.setAttribute('aria-pressed', state.muted ? 'false' : 'true'); el.soundLabel.textContent = state.muted ? 'SOUND OFF' : 'SOUND ON';
}
function toggleSound() {
  state.muted = !state.muted; audio.unlock(); audio.setMuted(state.muted); setSoundVisual(); saveDirty = true; saveState(true);
  if (!state.muted) { audio.setMode(uiMode === 'loading' ? 'menu' : uiMode, state.domain); audio.uiTick(); }
}

window.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
  if (uiMode === 'open') {
    if (e.pointerType !== 'touch' || strikeHeld) { pointer.moved = true; updateAimFromPointer(); }
    if (e.pointerType !== 'touch') { el.reticle.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; el.reticle.classList.add('on'); }
  } else { el.reticle.classList.remove('on'); }
}, { passive: true });
document.addEventListener('pointerleave', () => { pointer.inside = false; el.reticle.classList.remove('on'); });

const canvas = $('stage');
canvas.addEventListener('pointerdown', (e) => {
  if (uiMode !== 'open') return;
  if (e.button !== 0 && e.button !== 2) return;
  e.preventDefault();
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
  updateAimFromPointer();
  if (e.button === 2) surgeHeld = true;
  else { strikeHeld = true; tapStrike = true; audio.unlock(); if (e.pointerType !== 'touch') { el.reticle.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; el.reticle.classList.add('on'); } }
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
});
window.addEventListener('pointerup', (e) => {
  if (e.button === 2) surgeHeld = false; else if (e.button === 0) strikeHeld = false;
  if (e.pointerType === 'touch') { /* keep auto-fire off */ }
});
window.addEventListener('pointercancel', () => { strikeHeld = false; surgeHeld = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { e.preventDefault(); }, { passive: false });

// touch surge button
el.surgeBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); surgeBtnHeld = true; el.surgeBtn.classList.add('held'); audio.unlock(); try { el.surgeBtn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } });
const endSurgeBtn = () => { surgeBtnHeld = false; el.surgeBtn.classList.remove('held'); };
el.surgeBtn.addEventListener('pointerup', endSurgeBtn); el.surgeBtn.addEventListener('pointercancel', endSurgeBtn); el.surgeBtn.addEventListener('lostpointercapture', endSurgeBtn);
el.touchThird.addEventListener('pointerdown', (e) => {
  e.preventDefault(); if (uiMode === 'open') { tapThird = true; audio.unlock(); }
});

window.addEventListener('keydown', (e) => {
  const k = e.key;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (k === 'm' || k === 'M') { toggleSound(); return; }
  if (uiMode === 'menu') {
    if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); selectDomain((state.domain + 1) % 3, true); }
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); selectDomain((state.domain + 2) % 3, true); }
    else if (k === '1' || k === '2' || k === '3') { e.preventDefault(); selectDomain(+k - 1, true); }
    else if (k === 'Enter' || k === ' ') { if (document.activeElement && document.activeElement.tagName === 'BUTTON') return; e.preventDefault(); enterDomain(state.domain, 0); }
  } else if (uiMode === 'cast') {
    if (k === ' ' || k === 'Enter') { e.preventDefault(); skipCast(); }
    else if (k === 'Escape') { e.preventDefault(); exitToMenu(); }
  } else if (uiMode === 'open') {
    if (k === ' ') { e.preventDefault(); if (!surgeHeld) { surgeHeld = true; audio.unlock(); } }
    else if (k === 'q' || k === 'Q') { e.preventDefault(); tapThird = true; audio.unlock(); }
    else if (k === 'r' || k === 'R') { e.preventDefault(); recast(); }
    else if (k === 'Escape') { e.preventDefault(); exitToMenu(); }
  } else if (uiMode === 'lose') {
    if (k === 'r' || k === 'R' || k === 'Enter' || k === ' ') { e.preventDefault(); recast(); }
    else if (k === 'Escape') { e.preventDefault(); exitToMenu(); }
  }
});
window.addEventListener('keyup', (e) => {
  if (e.key === ' ') { if (surgeHeld && uiMode === 'open') surgeHeld = false; }
  if (e.key === 'Shift') surgeHeld = false;
});
window.addEventListener('blur', () => { strikeHeld = false; surgeHeld = false; surgeBtnHeld = false; });
document.addEventListener('visibilitychange', () => { lastNow = 0; if (document.hidden) saveState(true); });
window.addEventListener('pagehide', () => saveState(true));
window.addEventListener('resize', () => { syncCompact(); });

// ---------------------------------------------------------------- boot + loop
let lastNow = 0; let frames = 0; let emaDt = 1 / 60; let lastPerf = 0; let lastAdapt = 0; let goodFrames = 0; let lastFpsPaint = 0; let shownFps = 60; let totalFrames = 0; let lowCount = 0;
const eventsBuf = [];

function updatePerf(rawDt, now) {
  if (rawDt <= 0 || rawDt > 0.25) return;
  emaDt = emaDt * 0.93 + rawDt * 0.07; frames++; totalFrames++;
  if (now - lastFpsPaint > 420) {
    lastFpsPaint = now; shownFps = Math.round(1 / Math.max(0.0001, emaDt));
    el.fps.textContent = String(shownFps); if (el.quality) el.quality.textContent = Math.round(stage.quality * 100) + '%';
    el.perf.dataset.level = shownFps >= 52 ? 'good' : shownFps >= 36 ? 'ok' : 'low';
    if (shownFps < 34) lowCount++; else lowCount = 0;
  }
  if (ADAPT && now - lastAdapt > 1800) {
    if (emaDt > 0.0235 && stage.quality > 0.56) { stage.setQuality(stage.quality - 0.09); lastAdapt = now; goodFrames = 0; }
    else if (emaDt < 0.0176) { goodFrames++; if (goodFrames > 260 && stage.quality < 0.995) { stage.setQuality(Math.min(1, stage.quality + 0.05)); goodFrames = 0; lastAdapt = now; } }
    else goodFrames = 0;
  }
}

function step(rawDt) {
  if (!core.e) return;
  const dt = clamp(rawDt, 0.0001, 0.05);
  let input = 0;
  if (uiMode === 'open') {
    if (strikeHeld || tapStrike) input |= IN_STRIKE;
    if (surgeHeld || surgeBtnHeld) input |= IN_CLEAVE;
    if (tapThird) input |= IN_THIRD;
    if (pointer.x >= 0 && uiMode === 'open' && pointer.moved) updateAimFromPointer();
  }
  const aimX = uiMode === 'open' ? aim.x : 0, aimY = uiMode === 'open' ? aim.y : DEFAULT_AIM_Y[state.domain];
  syncCompact();
  const bits = core.e.tick(core.statePtr, STATE_FLOATS, input, aimX, aimY, dt, core.outPtr, OUT_FLOATS);
  tapStrike = false; tapThird = false;
  const s = parseSnapshot(core.out, eventsBuf);
  if (reducedMotion) { s.shake *= 0.22; s.flash *= 0.3; }
  core.lastBits = bits;
  applySnapshotMode(s);
  stage.update(s, dt);
  if (uiMode === 'cast') updateCinema(s);
  if (uiMode === 'open') {
    updateHUD(s); updateFloats(dt);
    // best score / combo live
    if (s.score > state.best[s.domain]) { state.best[s.domain] = Math.floor(s.score); saveDirty = true; }
    if (s.bestCombo > state.bestCombo[s.domain]) { state.bestCombo[s.domain] = s.bestCombo; saveDirty = true; }
    saveState();
  } else { updateFloats(dt); }
  if (uiMode === 'open' || uiMode === 'cast' || uiMode === 'lose') processEvents(s, eventsBuf);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!core.e || !stage.ready) return;
  if (!lastNow) { lastNow = now; return; }
  const rawDt = Math.max(0.0001, Math.min(0.1, (now - lastNow) / 1000)); lastNow = now;
  if (document.hidden) return;
  step(rawDt);
  updatePerf(rawDt, now);
}

async function boot() {
  try {
    el.bootStatus.textContent = 'Reading the scrolls';
    const fontPromise = (document.fonts && document.fonts.load) ? Promise.all([
      document.fonts.load('400 120px "Yuji Syuku"', '領域展開伏魔御廚子無量空処嵌合暗翳庭両面宿儺五条悟伏黒恵解捌影'),
      document.fonts.load('400 48px "Bebas Neue"', 'DOMAIN EXPANSION'),
      document.fonts.load('italic 400 32px "Instrument Serif"', 'Malevolent Shrine'),
    ]).catch(() => {}) : Promise.resolve();
    await Promise.race([fontPromise, new Promise((r) => setTimeout(r, 1800))]);
    await loadCore();
    el.bootBar.style.transform = 'scaleX(0.12)'; el.bootPct.textContent = '12%';
    stage.setDomain(state.domain);
    await stage.init((p, label) => {
      el.bootBar.style.transform = `scaleX(${clamp(p, 0.12, 1).toFixed(3)})`; el.bootPct.textContent = `${Math.round(p * 100)}%`; el.bootStatus.textContent = label;
    });
    setSoundVisual();
    fillDomainCopy();
    // initial preview state for the chosen domain
    core.e.preview(core.statePtr, STATE_FLOATS, state.domain, 1); syncCompact(true);
    uiMode = 'menu'; uiModeNum = 0; applyModeVisuals('menu'); audio.mode = 'menu'; audio.domain = state.domain;
    // first frame + warm rAF
    step(1 / 60);
    el.boot.classList.add('done');
    setTimeout(() => { el.boot.style.display = 'none'; }, 900);
    lastNow = 0; requestAnimationFrame(frame);
    window.__domain.ready = true;
  } catch (err) {
    console.error(err);
    el.boot.classList.add('error');
    el.bootStatus.textContent = 'The domain failed to open';
    el.bootErr.style.display = 'block';
    el.bootErr.textContent = (err && err.message ? err.message : String(err)) + ' — WebGL2 and a modern browser are required.';
    window.__domain.error = String(err && err.stack || err);
  }
}

// ---------------------------------------------------------------- debug / QA API
window.__domain = {
  ready: false, error: null,
  get mode() { return uiMode; }, get modeNum() { return uiModeNum; }, get domain() { return state.domain; }, get snap() { return snap; },
  get core() { return { exports: core.e, statePtr: core.statePtr, outPtr: core.outPtr, stateFloats: STATE_FLOATS, outFloats: OUT_FLOATS }; },
  get rawOut() { return core.out; }, get rawState() { return core.state; },
  get events() { return eventsBuf.slice(); }, get lastBits() { return core.lastBits || 0; }, get audio() { return { ready: audio.ready, muted: audio.muted, state: audio.ctx ? audio.ctx.state : 'none', domain: audio.domain, mode: audio.mode, voiceLoaded: audio.voiceLoaded(), voiceActive: audio.isVoiceActive(), voiceDuration: +audio.voiceDuration.toFixed(2) }; },
  get save() { return JSON.parse(JSON.stringify(state)); }, get compact() { return compactFlag(); },
  start(dom = state.domain, seed = 0) { if (dom !== undefined) selectDomain(dom, false); enterDomain(state.domain, seed); },
  skip() { skipCast(); },
  exit() { exitToMenu(); },
  select(dom) { if (uiMode === 'menu') selectDomain(dom, true); },
  recast() { recast(); },
  aim(x, y) { aim.x = clamp(+x, -9.6, 9.6); aim.y = clamp(+y, 1.1, 7.3); pointer.x = -1; pointer.moved = false; },
  setStrike(on, x, y) { if (x !== undefined) { aim.x = clamp(+x, -9.6, 9.6); aim.y = clamp(+y, 1.1, 7.3); pointer.x = -1; pointer.moved = false; } strikeHeld = !!on; if (on) tapStrike = true; },
  setSurge(on) { surgeHeld = !!on; },
  targetScreen(i = null) {
    // project a live target's world position to client coords (needed by deterministic Playwright strikes)
    const idx = i === null ? snap.targets.findIndex((t) => t.state === 2) : i; const t = snap.targets[idx]; if (!t || t.state !== 2) return null;
    const pr = projectToScreen(t.x, t.y, t.z); return pr.vis ? { x: pr.x, y: pr.y, idx } : null;
  },
  renderInfo() { return { stage: stage.renderInfo(), fps: shownFps, emaMs: +(emaDt * 1000).toFixed(2), frames: totalFrames, wasmBytes: core.bytes, imports: core.imports, reducedMotion, adapt: ADAPT }; },
  faceInfo() { return stage.faceInfo(); },
  setQuality(q) { stage.setQuality(+q); },
  setMuted(m) { state.muted = !!m; audio.setMuted(state.muted); setSoundVisual(); },
  debugKillAll() {
    // test-only: drop every live target to one HP so a single sure-hit finishes it
    for (let i = 0; i < 10; i++) { const b = 64 + i * 14; if (core.state[b] === 2) core.state[b + 4] = 1; }
  },
  debugSetIntegrity(v) { core.state[32] = clamp(+v, 0, 100); },
  debugSetThirdCd(v) { core.state[33] = Math.max(0, +v); },
  debugBoss(delay = 0.02) { core.state[35] = 0; core.state[36] = Math.max(0, +delay); },
  debugSetBossHp(v) { core.state[64 + 8 * 14 + 4] = Math.max(0, +v); },
  debugBreach() {
    // test-only: force the next spirit lunge to land immediately by zeroing its timer (and weaken integrity if asked via arg)
    for (let i = 0; i < 9; i++) { const b = 64 + i * 14; if (core.state[b] === 2) { core.state[880 + i] = 0.01; break; } }
  },
  tapThird() { if (uiMode === 'open') tapThird = true; },
  _step(dt) { step(dt); },
};

boot();
