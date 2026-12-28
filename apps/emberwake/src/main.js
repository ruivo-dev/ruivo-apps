// EMBERWAKE host: loads the Blood-compiled WebAssembly core, translates
// mouse/keyboard/touch intent into world-space input, renders the snapshot
// through Three.js + a HDR post chain, and turns contact events into sound,
// particles, floating damage numbers and HUD state.
import * as THREE from 'three';
import { Arena, CAM_YAW, BOUND } from './arena.js';
import { PlayerRig, EnemyRig, TelegraphPool } from './actors.js';
import { FX } from './fx.js';
import { EmberAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const params = new URLSearchParams(location.search);
const QA_MODE = params.has('qa');
const STEP = 1 / 60;
const STATE_FLOATS = 768, OUT_FLOATS = 1024;
const IN_ATTACK = 1, IN_DASH = 2, IN_FIRE = 4, IN_BOLT = 8, IN_FROST = 16;
const WAVE_TITLES = ['THE FIRST VOW', 'ASHEN HUNT', 'THE RECKONING'];
const WAVE_ROMAN = ['I', 'II', 'III'];
const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = reducedMotionQuery.matches;
reducedMotionQuery.addEventListener?.('change', (e) => { reducedMotion = e.matches; });

// ---------------------------------------------------------------- wasm core
const core = { e: null, outF32: null, stateF32: null, statePtr: 0, outPtr: 0, bytes: 0 };
async function loadCore() {
  const res = await fetch('game.wasm');
  if (!res.ok) throw new Error(`game.wasm: HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  core.bytes = bytes.byteLength;
  const { instance, module } = await WebAssembly.instantiate(bytes, {});
  const imports = WebAssembly.Module.imports(module);
  if (imports.length) throw new Error('Unexpected WASM imports: ' + imports.map((i) => i.module + '.' + i.name).join(', '));
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  core.e = e;
  core.statePtr = e.blood_alloc(STATE_FLOATS * 4, 16) >>> 0;
  core.outPtr = e.blood_alloc(OUT_FLOATS * 4, 16) >>> 0;
  if (!core.statePtr || !core.outPtr) throw new Error('Blood allocator returned null');
  core.outF32 = new Float32Array(e.memory.buffer, core.outPtr, OUT_FLOATS);
  core.stateF32 = new Float32Array(e.memory.buffer, core.statePtr, STATE_FLOATS);
  e.to_menu(core.statePtr, STATE_FLOATS);
  e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
}

// ---------------------------------------------------------------- snapshot parsing
const snap = {
  mode: 0, time: 0, wave: 1, waveState: 0, waveT: 0, alive: 0, left: 0, kills: 0, score: 0, combo: 0, comboT: 0,
  hp: 0, maxHp: 120, dashCharges: 2, dashRech: 0, hitstop: 0, shake: 0, flash: 0, evCount: 0, waves: 3,
  castKind: 0, act: 0, actT: 0, comboIndex: 0, endT: 0, bestCombo: 0, dmgTaken: 0, mult: 1, safe: false, waveTotal: 5, spawnLeft: 0,
  player: { x: 0, z: 0, faceX: 0, faceZ: -1, act: 0, actT: 0, combo: 0, comboGrace: 0, swingX: 0, swingZ: -1, hurtT: 0, cdFire: 0, cdFrost: 0, cdBolt: 0, castKind: 0, castId: 0 },
  enemies: Array.from({ length: 16 }, () => ({ x: 0, z: 0, hp: 0, maxHp: 0, kind: 0, state: 0, aiState: 0, aiT: 0, yawX: 1, yawZ: 0, flash: 0, chill: 0, freeze: 0, burn: 0 })),
  projs: Array.from({ length: 16 }, () => ({ state: 0, kind: 0, x: 0, z: 0, vx: 0, vz: 0 })),
  eprojs: Array.from({ length: 12 }, () => ({ state: 0, x: 0, z: 0, vx: 0, vz: 0, kind: 0 })),
  chains: Array.from({ length: 4 }, () => ({ active: 0, age: 0, life: 0, count: 0, castId: 0, restrikeT: 0, restruck: 0, baseDmg: 0, ox: 0, oz: 0, nodes: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]] })),
  pickups: Array.from({ length: 8 }, () => ({ active: 0, x: 0, z: 0 })),
  events: [],
};
function parseSnapshot() {
  const o = core.outF32, s = snap;
  s.mode = o[0] | 0; s.time = o[1]; s.wave = o[2] | 0; s.waveState = o[3] | 0; s.waveT = o[4];
  s.alive = o[5] | 0; s.left = o[6] | 0; s.kills = o[7] | 0; s.score = o[8]; s.combo = o[9] | 0; s.comboT = o[10];
  s.hp = o[11]; s.maxHp = o[12]; s.dashCharges = o[13] | 0; s.dashRech = o[14]; s.hitstop = o[15]; s.shake = o[16]; s.flash = o[17];
  s.evCount = Math.min(48, o[18] | 0); s.waves = o[20] | 0; s.castKind = o[21] | 0; s.endT = o[25]; s.bestCombo = o[26] | 0; s.dmgTaken = o[27];
  s.mult = o[28]; s.safe = o[29] > 0.5; s.waveTotal = o[30] | 0; s.spawnLeft = o[31] | 0;
  const p = s.player;
  p.x = o[32]; p.z = o[33]; p.faceX = o[34]; p.faceZ = o[35]; p.act = o[36] | 0; p.actT = o[37]; p.combo = o[38] | 0; p.comboGrace = o[39];
  p.swingX = o[40]; p.swingZ = o[41]; p.hurtT = o[42]; p.cdFire = o[43]; p.cdFrost = o[44]; p.cdBolt = o[45]; p.castKind = o[46] | 0; p.castId = o[47] | 0;
  s.act = p.act; s.comboIndex = p.combo;
  for (let i = 0; i < 16; i++) {
    const b = 48 + i * 14, e = s.enemies[i];
    e.x = o[b]; e.z = o[b + 1]; e.hp = o[b + 2]; e.maxHp = o[b + 3]; e.kind = o[b + 4] | 0; e.state = o[b + 5] | 0; e.aiState = o[b + 6] | 0; e.aiT = o[b + 7];
    e.yawX = o[b + 8]; e.yawZ = o[b + 9]; e.flash = o[b + 10]; e.chill = o[b + 11]; e.freeze = o[b + 12]; e.burn = o[b + 13];
  }
  for (let i = 0; i < 16; i++) { const b = 272 + i * 6, p2 = s.projs[i]; p2.state = o[b]; p2.kind = o[b + 1] | 0; p2.x = o[b + 2]; p2.z = o[b + 3]; p2.vx = o[b + 4]; p2.vz = o[b + 5]; }
  for (let i = 0; i < 12; i++) { const b = 368 + i * 6, p2 = s.eprojs[i]; p2.state = o[b]; p2.x = o[b + 1]; p2.z = o[b + 2]; p2.vx = o[b + 3]; p2.vz = o[b + 4]; p2.kind = o[b + 5] | 0; }
  for (let i = 0; i < 4; i++) {
    const b = 440 + i * 20, c = s.chains[i];
    c.active = o[b]; c.age = o[b + 1]; c.life = o[b + 2]; c.count = o[b + 3] | 0; c.castId = o[b + 4] | 0; c.restrikeT = o[b + 5]; c.restruck = o[b + 6] | 0; c.baseDmg = o[b + 7]; c.ox = o[b + 8]; c.oz = o[b + 9];
    for (let k = 0; k < 5; k++) { c.nodes[k][0] = o[b + 10 + k]; c.nodes[k][1] = o[b + 15 + k]; }
  }
  for (let i = 0; i < 8; i++) { const b = 520 + i * 3, p2 = s.pickups[i]; p2.active = o[b]; p2.x = o[b + 1]; p2.z = o[b + 2]; }
  s.events.length = 0;
  for (let i = 0; i < s.evCount; i++) {
    const b = 576 + i * 8; if (b + 8 > OUT_FLOATS) break;
    s.events.push({ type: o[b] | 0, x: o[b + 1], z: o[b + 2], nx: o[b + 3], nz: o[b + 4], a: o[b + 5], b: o[b + 6], c: o[b + 7] });
  }
  return s;
}

// ---------------------------------------------------------------- boot
const stage = $('stage'), overlay = $('overlay'), octx = overlay.getContext('2d');
let arena, fx, playerRig, enemyRigs = [], telegraphs, audio;
let ready = false;
let envTime = 0;

async function boot() {
  try {
    await loadCore();
    arena = new Arena(stage);
    fx = new FX(arena.scene, arena.camera);
    playerRig = new PlayerRig(arena.scene);
    for (let i = 0; i < 16; i++) enemyRigs.push(new EnemyRig(arena.scene, i));
    telegraphs = new TelegraphPool(arena.scene);
    audio = new EmberAudio();
    core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
    parseSnapshot();
    resize();
    arena.warmup();
    window.addEventListener('resize', resize);
    bindUi();
    $('tech-size').textContent = `${(core.bytes / 1024).toFixed(1)} KB WASM`;
    refreshMenuStats();
    if (QA_MODE) { document.body.classList.add('qa'); }
    startMenuPresentation();
    if (!QA_MODE) requestAnimationFrame(frame);
    ready = true;
    $('boot').classList.add('done');
    // initial render (also warms shaders)
    present(STEP, STEP, true);
    if (QA_MODE) renderNow();
  } catch (err) {
    console.error(err);
    const b = $('boot'); b.classList.add('error');
    $('boot-sub').textContent = 'The Blood core could not wake: ' + (err && err.message ? err.message : String(err)) + '. WebGL2 and WebAssembly are required.';
  }
}

// ---------------------------------------------------------------- state and UI flow
let uiState = 'menu'; // menu | play | pause | end
let paused = false, runOver = false, endShown = false;
let hitstop = 0, slowmoTimer = 0, slowmoScale = 1;
let acc = 0, lastNow = 0, runStartedAt = 0;
// Live FPS meter shown in the HUD's top-right telemetry stack.
let fpsWindowTime = 0, fpsWindowFrames = 0, fpsValue = 0;
function resetFpsMeter() { fpsWindowTime = 0; fpsWindowFrames = 0; fpsValue = 0; updateFpsBadge(); }
function updateFpsBadge() {
  const el = $('fps'), wrap = $('perf-stat'); if (!el || !wrap) return;
  const shown = fpsValue > 0;
  el.textContent = shown ? String(Math.round(fpsValue)) : '—';
  wrap.classList.toggle('idle', !shown);
  wrap.classList.toggle('warn', shown && fpsValue < 56);
  wrap.classList.toggle('bad', shown && fpsValue < 40);
}
// Adaptive resolution: render fewer pixels until frames fit inside the refresh budget again.
const perf = { baseDpr: 1, scale: 1, minScale: 0.62, upStreak: 0, downStreak: 0, lastChange: 0, lastDrop: 0, lowFx: false, auto: true, graceUntil: 0 };
function adaptResolution(fps) {
  if (!perf.auto || QA_MODE || uiState !== 'play' || paused || runOver) return;
  const now = performance.now();
  if (now < perf.graceUntil) return;          // startup and fresh-resolution settling
  if (now - perf.lastChange < 900) return;
  if (fps < 57.0) {
    perf.upStreak = 0; perf.downStreak++;
    if (perf.downStreak >= 2) {                // sustained drop, not a single noisy window
      perf.downStreak = 0;
      if (perf.scale > perf.minScale + 0.001) {
        perf.scale = Math.max(perf.minScale, perf.scale * 0.86);
        perf.lastChange = now; perf.lastDrop = now;
        applyResolution();
      } else if (fps < 42 && !perf.lowFx) {     // last resort: keep the frame, drop the bloom pass
        perf.lowFx = true; arena.bloom.enabled = false; perf.lastChange = now;
      }
    }
  } else if (fps > 59.2) {
    perf.downStreak = 0; perf.upStreak++;
    if (perf.upStreak >= 14 && perf.scale < 1 && !perf.lowFx && now - perf.lastDrop > 9000) {
      perf.scale = Math.min(1, perf.scale * 1.035 + 0.01);
      perf.upStreak = 0; perf.lastChange = now; perf.graceUntil = now + 1400;
      applyResolution();
    }
  } else {
    perf.upStreak = 0; perf.downStreak = Math.max(0, perf.downStreak - 1);
  }
}
function tickFps(rawDt) {
  if (rawDt > 1.0) { fpsWindowTime = 0; fpsWindowFrames = 0; return; } // tab was suspended; don't poison the average
  fpsWindowTime += rawDt; fpsWindowFrames++;
  if (fpsWindowTime >= 0.35) {
    const measured = fpsWindowFrames / fpsWindowTime;
    fpsValue = fpsValue > 0 ? fpsValue * 0.35 + measured * 0.65 : measured;
    fpsWindowTime = 0; fpsWindowFrames = 0; updateFpsBadge();
    adaptResolution(fpsValue);
  }
}
let feedback = { shake: 0, flash: 0, flashR: 1, flashG: 0.6, flashB: 0.3, hurt: 0, dashKick: 0, aberr: 0 };
let prevEnemyState = new Int8Array(16).fill(-1);
const floaters = [];
let bannerTimeout = 0;
let introGrace = 0;
const best = loadBest();
function loadBest() { try { const raw = JSON.parse(localStorage.getItem('emberwake-best-v1') || 'null'); if (raw && typeof raw === 'object') return { score: Math.max(0, Number(raw.score) || 0), clears: Math.max(0, Number(raw.clears) || 0) }; } catch (e) { /* ignore */ } return { score: 0, clears: 0 }; }
function saveBest() { try { localStorage.setItem('emberwake-best-v1', JSON.stringify(best)); } catch (e) { /* ignore */ } }
function refreshMenuStats() { $('menu-best').textContent = Math.round(best.score).toLocaleString('en-US'); $('menu-clears').textContent = `${best.clears}×`; }

function startMenuPresentation() {
  uiState = 'menu'; paused = false; runOver = false; endShown = false; hitstop = 0; slowmoTimer = 0;
  $('menu').classList.remove('hidden-menu'); $('hud').classList.add('is-hidden'); $('pause').classList.add('is-hidden'); $('end').classList.add('is-hidden');
  $('banner').classList.remove('show', 'clear'); clearTimeout(bannerTimeout);
  fx.clear(); telegraphs.hideAll(); floaters.length = 0;
  for (const rig of enemyRigs) rig.reset();
  playerRig.reset(0, 0);
  document.body.classList.remove('in-run');
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, overlay.width, overlay.height);
  arena.resetCamera();
  arena.setGrade({ flash: 0, hurt: 0, low: 0, aberration: 0.0014 });
  refreshMenuStats();
}

function startRun() {
  if (!ready) return;
  audio?.init();
  core.e.reset(core.statePtr, STATE_FLOATS);
  core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
  parseSnapshot();
  uiState = 'play'; paused = false; runOver = false; endShown = false; acc = 0; lastNow = performance.now(); runStartedAt = performance.now();
  hitstop = 0; slowmoTimer = 0; slowmoScale = 1; introGrace = 0.18;
  feedback = { shake: 0, flash: 0, flashR: 1, flashG: 0.6, flashB: 0.3, hurt: 0, dashKick: 0, aberr: 0 };
  floaters.length = 0; prevEnemyState.fill(-1);
  fx.clear(); telegraphs.hideAll(); for (const rig of enemyRigs) rig.reset(); playerRig.reset(snap.player.x, snap.player.z);
  $('menu').classList.add('hidden-menu'); $('end').classList.add('is-hidden'); $('pause').classList.add('is-hidden'); $('hud').classList.remove('is-hidden');
  $('combo').classList.remove('show', 'pop'); $('banner').classList.remove('show', 'clear'); clearTimeout(bannerTimeout);
  $('btn-sound-pause').textContent = audio && audio.muted ? 'SOUND: OFF' : 'SOUND: ON';
  keys.clear(); taps.clear(); mouseDown = false; mouseTapPending = false; touch.attack = false; touch.dash = false; touch.cast = 0; touch.stickX = 0; touch.stickY = 0;
  resetAbilityFlashes(); updateHud(true);
  arena.resetCamera(); arena.cam.focus.set(snap.player.x, 0.4, snap.player.z); arena.cam.look.set(snap.player.x, 0.55, snap.player.z);
  document.body.classList.add('in-run');
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  audio?.play('ui');
  lastNow = performance.now(); resetFpsMeter();
  perf.graceUntil = performance.now() + 2500; perf.downStreak = 0; perf.upStreak = 0;
}

function quitToMenu() {
  core.e.to_menu(core.statePtr, STATE_FLOATS);
  core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
  parseSnapshot();
  audio?.setDucked(false);
  startMenuPresentation();
  lastNow = performance.now();
}

function setPaused(v) {
  if (uiState !== 'play' && uiState !== 'pause') return;
  if (v && uiState === 'play' && !runOver) {
    paused = true; uiState = 'pause'; $('pause').classList.remove('is-hidden'); audio?.setDucked(true);
    keys.clear(); taps.clear(); mouseDown = false; mouseTapPending = false; touch.attack = false; touch.dash = false; touch.cast = 0; touch.stickX = 0; touch.stickY = 0;
    $('btn-resume').focus({ preventScroll: true });
  } else if (!v && uiState === 'pause') {
    paused = false; uiState = 'play'; $('pause').classList.add('is-hidden'); audio?.setDucked(false);
    lastNow = performance.now(); acc = 0;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  }
}
function togglePause() { if (uiState === 'play' && !runOver) setPaused(true); else if (uiState === 'pause') setPaused(false); }

function setMuted(m) {
  bestMuted = !!m;
  audio?.init(); audio?.setMuted(bestMuted);
  $('btn-sound').setAttribute('aria-pressed', String(!bestMuted));
  $('btn-sound').textContent = bestMuted ? '♪̶' : '♪';
  $('btn-sound-pause').textContent = bestMuted ? 'SOUND: OFF' : 'SOUND: ON';
  $('btn-sound-pause').setAttribute('aria-pressed', String(!bestMuted));
}
let bestMuted = false;

function showEnd() {
  if (endShown) return;
  endShown = true; uiState = 'end';
  const win = snap.mode === 2;
  const score = Math.round(snap.score);
  const newBest = score > best.score;
  if (newBest) best.score = score;
  if (win) best.clears += 1;
  saveBest();
  const panel = $('end').querySelector('.end-panel');
  panel.classList.toggle('win', win); panel.classList.toggle('lose', !win);
  $('end-kicker').textContent = win ? 'THE VOW IS KEPT' : 'THE EMBERS FADE';
  $('end-title').textContent = win ? 'EMBERWAKE' : 'FALLEN IN THE COURT';
  $('end-flavor').textContent = win
    ? 'The court falls silent. Three oaths broken, one blade still burning. The dark remembers your name.'
    : `The Vowless close over you on wave ${WAVE_ROMAN[clamp(snap.wave - 1, 0, 2)]}. The fire is not out yet — rise, and take the court again.`;
  $('end-score').textContent = score.toLocaleString('en-US');
  $('end-best').classList.toggle('is-hidden', !newBest);
  $('end-kills').textContent = String(snap.kills);
  $('end-time').textContent = fmtTime(snap.time);
  $('end-combo').textContent = `${snap.bestCombo} HIT${snap.bestCombo === 1 ? '' : 'S'}`;
  $('end-wave').textContent = `${clamp(snap.wave, 1, 3)} / 3`;
  $('end-damage').textContent = String(Math.round(snap.dmgTaken));
  $('end-record').textContent = Math.round(best.score).toLocaleString('en-US');
  $('end').classList.remove('is-hidden');
  $('btn-again').focus({ preventScroll: true });
  refreshMenuStats();
}

// ---------------------------------------------------------------- input
const keys = new Set();
const taps = new Map();
let mouseDown = false;
let mouseTapPending = false;
function queueTap(code) { taps.set(code, performance.now()); }
function consumeTap(code, windowMs = 450) { const t = taps.get(code); if (t !== undefined && performance.now() - t <= windowMs) { taps.delete(code); return true; } return false; }
const mouse = { x: window.innerWidth * 0.62, y: window.innerHeight * 0.34 };
const touch = { active: false, stickId: null, stickX: 0, stickY: 0, attack: false, dash: false, cast: 0, dashId: null, attackId: null, castId: null };
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimHit = new THREE.Vector3();

function isTypingTarget(t) { return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'); }
function abortToMenuOrPause(e) {
  if (e.code === 'Escape') {
    if (uiState === 'play') { e.preventDefault(); setPaused(true); return true; }
    if (uiState === 'pause') { e.preventDefault(); setPaused(false); return true; }
    return true;
  }
  if (e.code === 'KeyP' && (uiState === 'play' || uiState === 'pause')) { e.preventDefault(); togglePause(); return true; }
  if (e.code === 'KeyM') { setMuted(!bestMuted); return true; }
  return false;
}
window.addEventListener('keydown', (e) => {
  if (isTypingTarget(e.target)) return;
  audio?.init();
  if (abortToMenuOrPause(e)) return;
  if (uiState === 'menu') {
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); startRun(); }
    return;
  }
  if (uiState === 'end') {
    if (e.code === 'KeyR' || e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); startRun(); }
    return;
  }
  if (uiState === 'pause') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (['Space', 'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyE', 'KeyR', 'KeyJ', 'KeyZ'].includes(e.code)) queueTap(e.code);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); });
window.addEventListener('blur', () => { keys.clear(); mouseDown = false; touch.attack = false; touch.dash = false; touch.cast = 0; touch.stickX = 0; touch.stickY = 0; });

stage.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  mouse.x = e.clientX; mouse.y = e.clientY;
});
stage.addEventListener('pointerdown', (e) => {
  audio?.init();
  if (uiState !== 'play' || paused) return;
  if (e.pointerType === 'touch') return;
  if (e.button === 0) { mouseDown = true; mouseTapPending = true; mouse.x = e.clientX; mouse.y = e.clientY; }
  else if (e.button === 2) { keys.add('KeyQ'); queueTap('KeyQ'); } // right click = Ember Lance
});
window.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch' && e.button === 0) mouseDown = false; if (e.button === 2) keys.delete('KeyQ'); });
window.addEventListener('pointercancel', () => { mouseDown = false; keys.delete('KeyQ'); });

function setupTouch() {
  const coarse = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches;
  if (!coarse) return;
  document.body.classList.add('touch');
  touch.active = true;
  $('touch-ui').setAttribute('aria-hidden', 'false');
  const zone = $('stick-zone'), knob = $('stick-knob');
  const setKnob = () => { knob.style.transform = `translate(${touch.stickX * 36}px, ${-touch.stickY * 36}px)`; };
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault(); audio?.init(); touch.stickId = e.pointerId; zone.setPointerCapture?.(e.pointerId); updateStick(e);
  });
  const updateStick = (e) => {
    if (touch.stickId !== e.pointerId) return;
    const r = zone.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.42), dy = (e.clientY - (r.top + r.height / 2)) / (r.height * 0.42);
    const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    touch.stickX = dx; touch.stickY = -dy; setKnob();
  };
  zone.addEventListener('pointermove', updateStick);
  const endStick = (e) => { if (touch.stickId === e.pointerId) { touch.stickId = null; touch.stickX = 0; touch.stickY = 0; setKnob(); } };
  zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick);
  document.querySelectorAll('[data-touch]').forEach((btn) => {
    const act = btn.dataset.touch;
    const down = (e) => { e.preventDefault(); audio?.init(); btn.classList.add('down'); btn.setPointerCapture?.(e.pointerId); setTouchAction(act, true); };
    const up = (e) => { e.preventDefault(); btn.classList.remove('down'); setTouchAction(act, false); };
    btn.addEventListener('pointerdown', down); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
  });
}
function setTouchAction(act, on) {
  if (on) queueTap('touch:' + act);
  if (act === 'attack') touch.attack = on; else if (act === 'dash') touch.dash = on; else if (act === 'fire') touch.cast = on ? 1 : 0; else if (act === 'bolt') touch.cast = on ? 2 : 0; else if (act === 'frost') touch.cast = on ? 3 : 0;
}
// The mobile buttons should start a run when the menu is open? They sit under the menu; leave menu taps to the big button.

function nearestEnemyDir() {
  const p = snap.player; let bestD = 1e9, dx = 0, dz = 0;
  for (let i = 0; i < 16; i++) { const e = snap.enemies[i]; if (e.state !== 2) continue; const ex = e.x - p.x, ez = e.z - p.z, d = ex * ex + ez * ez; if (d < bestD) { bestD = d; dx = ex; dz = ez; } }
  const l = Math.hypot(dx, dz); if (l < 0.01) return [p.faceX, p.faceZ];
  return [dx / l, dz / l];
}
function mouseAimDir() {
  const r = stage.getBoundingClientRect();
  const nx = ((mouse.x - r.left) / r.width) * 2 - 1, ny = -(((mouse.y - r.top) / r.height) * 2 - 1);
  raycaster.setFromCamera({ x: nx, y: ny }, arena.camera);
  if (raycaster.ray.intersectPlane(groundPlane, aimHit)) {
    const dx = aimHit.x - snap.player.x, dz = aimHit.z - snap.player.z, l = Math.hypot(dx, dz);
    if (l > 0.05) return [dx / l, dz / l];
  }
  return [snap.player.faceX, snap.player.faceZ];
}
function cameraBasis() { const s = Math.sin(CAM_YAW), c = Math.cos(CAM_YAW); return { rx: c, rz: -s, ux: -s, uz: -c }; }
function readInput() {
  const b = cameraBasis();
  let sx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  let sy = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  if (touch.active) { sx += touch.stickX; sy += touch.stickY; }
  let mx = sx * b.rx + sy * b.ux, mz = sx * b.rz + sy * b.uz;
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  let bits = 0;
  const atkTap = mouseTapPending || consumeTap('KeyJ') || consumeTap('KeyZ') || consumeTap('touch:attack'); mouseTapPending = false;
  if (mouseDown || keys.has('KeyJ') || keys.has('KeyZ') || touch.attack || atkTap) bits |= IN_ATTACK;
  if (keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.dash || consumeTap('Space') || consumeTap('ShiftLeft') || consumeTap('ShiftRight') || consumeTap('touch:dash')) bits |= IN_DASH;
  if (keys.has('KeyQ') || touch.cast === 1 || consumeTap('KeyQ') || consumeTap('touch:fire')) bits |= IN_FIRE;
  if (keys.has('KeyE') || touch.cast === 2 || consumeTap('KeyE') || consumeTap('touch:bolt')) bits |= IN_BOLT;
  if (keys.has('KeyR') || touch.cast === 3 || consumeTap('KeyR') || consumeTap('touch:frost')) bits |= IN_FROST;
  let aim = touch.active ? nearestEnemyDir() : mouseAimDir();
  return { bits, mx, mz, ax: aim[0], az: aim[1] };
}

// ---------------------------------------------------------------- simulation stepping
function coreStep(dt, inp) {
  const e = core.e;
  e.tick(core.statePtr, STATE_FLOATS, inp.bits, inp.mx, inp.mz, inp.ax, inp.az, dt, core.outPtr, OUT_FLOATS);
  const s = parseSnapshot();
  // enemy spawn transitions (state 1 -> 2) make a visible/audible entrance
  for (let i = 0; i < 16; i++) {
    const st = s.enemies[i].state;
    if (st === 2 && prevEnemyState[i] === 1) { fx.spawnBurst(s.enemies[i].x, s.enemies[i].z, s.enemies[i].kind, i); audio?.play('spawn'); }
    prevEnemyState[i] = st;
  }
  handleEvents(s);
  return s;
}
function decayFeedback(dt) {
  feedback.shake *= Math.exp(-6.5 * dt); if (feedback.shake < 0.004) feedback.shake = 0;
  feedback.flash *= Math.exp(-9.5 * dt); feedback.hurt *= Math.exp(-4.2 * dt);
  feedback.dashKick *= Math.exp(-7.0 * dt);
  if (hitstop > 0) hitstop = Math.max(0, hitstop - dt);
  if (slowmoTimer > 0) slowmoTimer = Math.max(0, slowmoTimer - dt);
}
function updateFloaters(dt) {
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.life -= dt; if (f.life <= 0) { floaters.splice(i, 1); continue; }
    f.y += f.vy * dt; f.x += f.vx * dt; f.vy *= Math.exp(-1.8 * dt);
  }
}

function addFloater(x, y, z, text, color, opt = {}) {
  if (floaters.length > 48) floaters.shift();
  floaters.push({ x: x + (opt.jitter ?? 0.18) * (Math.random() - 0.5), y, z: z + (opt.jitter ?? 0.18) * (Math.random() - 0.5), vx: opt.vx ?? (Math.random() - 0.5) * 0.5, vy: opt.vy ?? 2.3, life: opt.life ?? 0.85, max: opt.life ?? 0.85, text, color, size: opt.size ?? 20, weight: opt.weight ?? 700, pop: 0.24 });
}
const enemyHeight = (kind) => kind === 2 ? 3.5 : kind === 1 ? 2.8 : 2.5;

function comboPop() {
  const el = $('combo'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
function flashGrade(r, g, b, amount) { feedback.flash = Math.max(feedback.flash, amount); feedback.flashR = r; feedback.flashG = g; feedback.flashB = b; }
function addShake(v) { feedback.shake = Math.min(1.6, Math.max(feedback.shake, reducedMotion ? v * 0.3 : v)); }

const STYLE_COLORS = ['#fff2dc', '#fff2dc', '#ffd27a', '#ffb05e', '#ffb05e', '#b9f1ff', '#d3dcff', '#ff9b5c', '#d3dcff'];
function handleEvents(s) {
  for (const ev of s.events) {
    switch (ev.type) {
      case 1: { // EV_HIT
        const style = Math.round(ev.b), heavy = style === 2, idx = Math.round(ev.c), e = s.enemies[clamp(idx, 0, 15)];
        const h = enemyHeight(e.kind) + 0.45;
        addFloater(ev.x, h, ev.z, String(Math.round(ev.a)), STYLE_COLORS[clamp(style, 0, 8)], { size: style === 2 || style === 3 ? 27 : style === 7 ? 16 : style === 4 ? 18 : 21, weight: style === 2 || style === 3 ? 800 : 700, life: style === 7 ? 0.62 : 0.85, vy: style === 7 ? 1.7 : 2.3, jitter: 0.35 });
        comboPop();
        if (style <= 2) { fx.slashHit(ev.x, ev.z, ev.nx, ev.nz, style, heavy); audio?.play(heavy ? 'heavyhit' : 'hit'); addShake(heavy ? 0.52 : 0.22); if (heavy) flashGrade(1, 0.62, 0.3, 0.09); }
        else if (style === 3 || style === 4) { fx.slashHit(ev.x, ev.z, ev.nx, ev.nz, 1, false); addShake(0.2); }
        else if (style === 5) { addShake(0.16); }
        else if (style === 7) { if (Math.random() < 0.6) fx.slashHit(ev.x, ev.z, ev.nx, ev.nz, 0, false); audio?.play('burn'); }
        break;
      }
      case 2: { // EV_DEATH
        const kind = Math.round(ev.a), h = enemyHeight(kind) + 0.95;
        fx.enemyDeath(ev.x, ev.z, kind); audio?.play('die');
        addFloater(ev.x, h, ev.z, `+${Math.round(ev.b)}`, '#ffd77a', { size: kind === 2 ? 25 : 19, life: 1.0, vy: 1.8, weight: 700 });
        addShake(kind === 2 ? 0.65 : 0.28);
        break;
      }
      case 3: { // EV_HURT
        feedback.hurt = 0.55; addShake(0.82); flashGrade(1, 0.22, 0.16, 0.04);
        fx.hurt(ev.x, ev.z); audio?.play('hurt');
        addFloater(s.player.x, 2.25, s.player.z, `-${Math.round(ev.a)}`, '#ff6b5f', { size: 28, weight: 800, life: 0.95, vy: 2.6, jitter: 0.05 });
        break;
      }
      case 4: { // EV_FIRE_HIT
        const direct = ev.c > 0.5;
        fx.fireImpact(ev.x, ev.z, ev.nx, ev.nz, direct); audio?.play('fireHit');
        flashGrade(1.0, 0.42, 0.14, direct ? 0.17 : 0.11); addShake(direct ? 0.6 : 0.38);
        break;
      }
      case 5: { // EV_FROST_HIT
        const direct = ev.c > 0.5;
        fx.frostImpact(ev.x, ev.z, ev.nx, ev.nz, direct); audio?.play('frostHit');
        flashGrade(0.45, 0.72, 1.0, 0.14); addShake(0.3);
        break;
      }
      case 6: { // EV_BOLT_NODE
        const hop = Math.round(ev.b);
        fx.boltAnchor(ev.x, ev.z, hop, ev.a); audio?.play('boltHop', { hop }); addShake(0.22 + hop * 0.035); flashGrade(0.5, 0.62, 1.0, 0.08);
        break;
      }
      case 7: { // EV_BOLT_RESTRIKE
        fx.boltRestrike(ev.x, ev.z); audio?.play('boltRestrike'); addShake(0.22); flashGrade(0.55, 0.65, 1.0, 0.07);
        break;
      }
      case 8: { // EV_WAVE_START
        const w = clamp(Math.round(ev.a), 1, 3);
        showBanner(`WAVE ${WAVE_ROMAN[w - 1]}`, WAVE_TITLES[w - 1], false); audio?.play('wave');
        break;
      }
      case 9: { // EV_WAVE_CLEAR
        const w = clamp(Math.round(ev.a), 1, 3);
        showBanner(`WAVE ${WAVE_ROMAN[w - 1]} BROKEN`, w < 3 ? 'THE EMBERS ANSWER' : 'THE COURT FALLS SILENT', true); audio?.play('clear');
        fx.heal(s.player.x, s.player.z, 8); addFloater(s.player.x, 2.35, s.player.z, '+8', '#a6f4b4', { size: 20, life: 0.9, vy: 1.8, jitter: 0.02 });
        break;
      }
      case 10: { // EV_PICKUP
        fx.pickup(ev.x, ev.z); audio?.play('pickup');
        addFloater(ev.x, 1.15, ev.z, `+${Math.round(ev.a)}`, '#a6f4b4', { size: 18, life: 0.8, vy: 1.6 });
        break;
      }
      case 12: { // EV_DASH
        audio?.play('dash'); fx.dashBurst(ev.x, ev.z); feedback.dashKick = 1.0; addShake(0.12);
        break;
      }
      case 13: { // EV_SWING
        const c = Math.round(ev.a); audio?.play(c === 2 ? 'cleave' : c === 1 ? 'slash2' : 'slash1');
        break;
      }
      case 14: { // EV_CAST
        const kind = Math.round(ev.a);
        fx.castFlash(kind, ev.x, ev.z, ev.nx, ev.nz); playerRig.onCast(kind);
        audio?.play(kind === 1 ? 'fireCast' : kind === 2 ? 'boltCast' : 'frostCast');
        break;
      }
      case 15: { // EV_ESTRIKE
        const kind = Math.round(ev.a), hit = ev.b > 0.5;
        if (kind === 0) { audio?.play('strike'); if (hit) fx.enemyStrike(ev.x, ev.z, 0, true); }
        else if (kind === 1) { audio?.play('orbCast'); }
        else { fx.enemyStrike(ev.x, ev.z, 2, hit); audio?.play('slam'); addShake(hit ? 0.95 : 0.55); flashGrade(1.0, 0.35, 0.16, hit ? 0.16 : 0.07); }
        break;
      }
      case 16: { // EV_EWINDUP
        audio?.play(Math.round(ev.a) === 2 ? 'windupBig' : 'windup');
        break;
      }
      case 17: { // EV_PLAYER_DIED
        slowmoTimer = 1.8; slowmoScale = 0.26; addShake(1.2); audio?.play('defeat'); runOver = true;
        break;
      }
      case 18: { // EV_VICTORY
        slowmoTimer = 1.7; slowmoScale = 0.3; audio?.play('victory'); flashGrade(1.0, 0.78, 0.42, 0.3); runOver = true;
        break;
      }
      case 20: { fx.orbBreak(ev.x, ev.z); audio?.play('orbBreak'); break; }
      default: break;
    }
  }
}
function showBanner(kicker, title, clear) {
  const el = $('banner'); $('banner-kicker').textContent = kicker; $('banner-title').textContent = title;
  el.classList.toggle('clear', !!clear); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(bannerTimeout); bannerTimeout = setTimeout(() => el.classList.remove('show'), clear ? 2100 : 2600);
}

// ---------------------------------------------------------------- HUD
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function fmtTime(t) { const s = Math.max(0, Math.floor(t)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
const abilityEls = {};
const abilityWasCooling = {};
const ABILITY_MAX = { fire: 2.0, bolt: 4.2, frost: 1.35, dash: 0.7 };
function resetAbilityFlashes() { for (const k of Object.keys(abilityEls)) { abilityEls[k].classList.remove('cooling', 'ready-flash'); abilityWasCooling[k] = false; } }
function updateHud(force = false) {
  const s = snap;
  if (force) { for (const k of Object.keys(hudCache)) delete hudCache[k]; }
  setText('wave-label', `WAVE ${clamp(s.wave, 1, 3)} / ${s.waves || 3}`);
  const pips = $('wave-pips').children; for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < s.wave);
  setText('score', Math.round(s.score).toLocaleString('en-US'));
  setText('kills', String(s.kills)); setText('time', fmtTime(s.time));
  const hpK = clamp(s.hp / Math.max(1, s.maxHp), 0, 1);
  $('hp-fill').style.width = `${hpK * 100}%`; $('hp-lag').style.width = `${hpK * 100}%`;
  $('hp-text').textContent = `${Math.ceil(Math.max(0, s.hp))} / ${Math.round(s.maxHp)}`;
  $('hp-fill').parentElement.classList.toggle('low', hpK <= 0.3);
  // dash pips (two)
  const dp = $('dash-pips').children;
  for (let i = 0; i < dp.length; i++) {
    const on = i < s.dashCharges; dp[i].classList.toggle('on', on);
    dp[i].classList.toggle('part', !on && i === s.dashCharges && s.dashCharges < 2);
    dp[i].style.setProperty('--fill', `${clamp(1 - s.dashRech / ABILITY_MAX.dash, 0, 1) * 100}%`);
  }
  // combo
  const comboEl = $('combo'); const showCombo = s.combo >= 2 && s.comboT > 0 && uiState !== 'menu';
  comboEl.classList.toggle('show', showCombo);
  if (showCombo) { setText('combo-mult', `×${(1 + Math.min(20, s.combo) * 0.1).toFixed(1)}`); setText('combo-count', `${s.combo} HIT${s.combo === 1 ? '' : 'S'}`); $('combo-fill').style.transform = `scaleX(${clamp(s.comboT / 3, 0, 1)})`; }
  // ability cooldowns
  const p = s.player;
  const cds = { fire: p.cdFire, bolt: p.cdBolt, frost: p.cdFrost, dash: s.dashCharges < 2 ? s.dashRech : 0 };
  for (const [k, v] of Object.entries(cds)) {
    const el = abilityEls[k]; if (!el) continue; const max = ABILITY_MAX[k]; const cooling = v > 0.02;
    el.classList.toggle('cooling', cooling);
    el.style.setProperty('--cd', String(clamp(v / max, 0, 1)));
    const mask = el.querySelector('.ab-cd'); if (mask) mask.style.transform = `scaleY(${clamp(v / max, 0, 1)})`;
    const txt = el.querySelector('.ab-cdtext'); if (txt) txt.textContent = cooling ? (v >= 1 ? v.toFixed(1) : v.toFixed(1)) : '';
    if (abilityWasCooling[k] && !cooling) { el.classList.remove('ready-flash'); void el.offsetWidth; el.classList.add('ready-flash'); if (k === 'dash') audio?.play('dashReady'); }
    abilityWasCooling[k] = cooling;
  }
}

// ---------------------------------------------------------------- camera / presentation
const screenV = new THREE.Vector3();
const flashTint = new THREE.Color();
function projectToScreen(x, y, z) {
  screenV.set(x, y, z).project(arena.camera);
  return { x: (screenV.x * 0.5 + 0.5) * window.innerWidth, y: (-screenV.y * 0.5 + 0.5) * window.innerHeight, vis: screenV.z > -1 && screenV.z < 1 };
}

function present(dt, dtVisual, render = true) {
  const s = snap;
  envTime += dt;
  const modeName = uiState === 'menu' ? 'menu' : 'play';
  // actors
  playerRig.update(dtVisual, envTime, s, modeName);
  for (let i = 0; i < 16; i++) enemyRigs[i].update(dtVisual, envTime, s.enemies[i], s.player.x, s.player.z);
  telegraphs.update(s, envTime);
  // environment
  arena.update(dt, envTime);
  updateFloaters(dt * (hitstop > 0 ? 0.2 : 1));
  // camera
  const aimX = s.mode === 1 ? s.player.faceX : 0, aimZ = s.mode === 1 ? s.player.faceZ : 0;
  if (uiState === 'menu') arena.updateCamera(dt, 0, 0, 0, 0, 'menu', 0, 0, { reduced: reducedMotion });
  else arena.updateCamera(dt, s.player.x, s.player.z, aimX, aimZ, 'play', feedback.shake, feedback.dashKick, { reduced: reducedMotion });
  // hero fill light follows the player so the silhouette stays readable
  arena.heroLight.position.set(s.player.x + 0.6, 3.4, s.player.z + 1.5);
  arena.heroLight.intensity = uiState === 'menu' ? 4 : 5;
  // effects
  fx.setPixelHeight(arena.renderer.domElement.height);
  fx.update(dtVisual, envTime, s, uiState === 'menu' ? 'menu' : 'play');
  // grade
  const low = clamp((0.34 - s.hp / Math.max(1, s.maxHp)) / 0.34, 0, 1) * (uiState === 'menu' ? 0 : 1);
  flashTint.setRGB(feedback.flashR, feedback.flashG, feedback.flashB);
  arena.setGrade({
    flash: reducedMotion ? feedback.flash * 0.45 : feedback.flash, flashColor: flashTint,
    hurt: feedback.hurt, low, aberration: 0.0014 + (s.player.act === 3 ? 0.003 : 0) + (reducedMotion ? 0 : feedback.aberr * 0.003),
    blur: reducedMotion ? 0 : clamp(feedback.dashKick * 0.09 + (s.player.act === 3 ? 0.025 : 0), 0, 0.14), time: envTime,
  });
  if (render) {
    arena.render();
    if (uiState !== 'menu') drawOverlay();
  }
  if (uiState !== 'menu') updateHud();
  checkRunEnd();
}

function checkRunEnd() {
  if (uiState !== 'play' || endShown) return;
  if (snap.mode === 2 || snap.mode === 3) {
    runOver = true;
    const delay = snap.mode === 2 ? 1.55 : 1.2;
    if (snap.endT >= delay) showEnd();
  }
}

function drawOverlay() {
  const w = window.innerWidth, h = window.innerHeight, dpr = overlay._dpr || 1;
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.clearRect(0, 0, w, h);
  if (uiState === 'menu') return;
  const s = snap;
  // pickups: glowing ember seeds drawn in screen space
  const t = envTime;
  for (let i = 0; i < 8; i++) {
    const p = s.pickups[i]; if (p.active < 0.5) continue;
    const pr = projectToScreen(p.x, 0.55 + 0.12 * Math.sin(t * 3 + i), p.z); if (!pr.vis) continue;
    const pulse = 0.82 + 0.18 * Math.sin(t * 5 + i * 1.7);
    const g = octx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, 22 * pulse);
    g.addColorStop(0, 'rgba(255, 226, 158, 0.9)'); g.addColorStop(0.3, 'rgba(255, 150, 74, 0.55)'); g.addColorStop(1, 'rgba(255, 100, 40, 0)');
    octx.fillStyle = g; octx.beginPath(); octx.ellipse(pr.x, pr.y, 22 * pulse, 13 * pulse, 0, 0, Math.PI * 2); octx.fill();
    octx.fillStyle = '#fff2cf'; octx.beginPath(); octx.arc(pr.x, pr.y, 2.8, 0, Math.PI * 2); octx.fill();
  }
  // enemy health bars
  for (let i = 0; i < 16; i++) {
    const e = s.enemies[i]; if (e.state !== 2) continue;
    const yOff = e.kind === 2 ? 3.6 : e.kind === 1 ? 2.95 : 2.62;
    const pr = projectToScreen(e.x, yOff, e.z); if (!pr.vis) continue;
    const bw = e.kind === 2 ? 88 : e.kind === 1 ? 54 : 58, bh = e.kind === 2 ? 7 : 5;
    const k = clamp(e.hp / Math.max(1, e.maxHp), 0, 1);
    octx.fillStyle = 'rgba(6, 4, 9, 0.72)'; octx.fillRect(pr.x - bw / 2 - 1, pr.y - bh - 1, bw + 2, bh + 2);
    octx.strokeStyle = 'rgba(255, 236, 210, 0.24)'; octx.lineWidth = 1; octx.strokeRect(pr.x - bw / 2 - 0.5, pr.y - bh - 0.5, bw + 1, bh + 1);
    const grad = octx.createLinearGradient(pr.x - bw / 2, 0, pr.x + bw / 2, 0);
    if (e.freeze > 0.02) { grad.addColorStop(0, '#4ba8ff'); grad.addColorStop(1, '#d7f6ff'); }
    else if (e.chill > 0.02) { grad.addColorStop(0, '#4e86b8'); grad.addColorStop(1, '#a6e4ff'); }
    else if (e.kind === 1) { grad.addColorStop(0, '#8a3fe0'); grad.addColorStop(1, '#e18aff'); }
    else { grad.addColorStop(0, '#c22a2a'); grad.addColorStop(1, '#ff9954'); }
    octx.fillStyle = grad; octx.fillRect(pr.x - bw / 2, pr.y - bh, bw * k, bh);
    octx.fillStyle = 'rgba(255,255,255,0.28)'; octx.fillRect(pr.x - bw / 2, pr.y - bh, bw * k, 1.5);
    // status glyphs
    let sx = pr.x - bw / 2 + 2;
    octx.font = '700 11px ui-monospace, Menlo, monospace'; octx.textAlign = 'left'; octx.textBaseline = 'middle';
    if (e.burn > 0.02) { octx.fillStyle = '#ffad5c'; octx.fillText('✦', sx, pr.y - bh - 9); sx += 12; }
    if (e.freeze > 0.02) { octx.fillStyle = '#bdefff'; octx.fillText('❄', sx, pr.y - bh - 9); }
    else if (e.chill > 0.02) { octx.fillStyle = '#9ad8f5'; octx.fillText('❅', sx, pr.y - bh - 9); }
  }
  // floating combat text
  octx.textAlign = 'center'; octx.textBaseline = 'middle';
  for (const f of floaters) {
    const pr = projectToScreen(f.x, f.y, f.z); if (!pr.vis) continue;
    const k = clamp(f.life / f.max, 0, 1);
    const age = f.max - f.life; const pop = clamp(age / f.pop, 0, 1);
    const scale = 0.65 + 0.55 * pop + 0.1 * (1 - k);
    const alpha = k < 0.25 ? k / 0.25 : 1;
    octx.save(); octx.globalAlpha = alpha; octx.translate(pr.x, pr.y); octx.scale(scale, scale);
    octx.font = `${f.weight} ${f.size}px "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`;
    octx.lineWidth = 4; octx.strokeStyle = 'rgba(8, 5, 9, 0.88)'; octx.strokeText(f.text, 0, 0);
    octx.fillStyle = f.color; octx.fillText(f.text, 0, 0);
    octx.restore();
  }
  // subtle aiming reticle (mouse only)
  if (!touch.active && uiState === 'play' && !endShown) {
    const x = mouse.x, y = mouse.y;
    octx.save(); octx.translate(x, y); octx.strokeStyle = 'rgba(255, 226, 170, 0.55)'; octx.fillStyle = 'rgba(255, 236, 196, 0.8)'; octx.lineWidth = 1.2;
    octx.beginPath(); octx.arc(0, 0, 9, 0, Math.PI * 2); octx.stroke();
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; octx.beginPath(); octx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12); octx.lineTo(Math.cos(a) * 17, Math.sin(a) * 17); octx.stroke(); }
    octx.beginPath(); octx.arc(0, 0, 1.5, 0, Math.PI * 2); octx.fill(); octx.restore();
  }
  // low-health edge shimmer (cheap screen-space, pairs with shader vignette)
  if (uiState === 'play' && s.hp / Math.max(1, s.maxHp) < 0.3 && s.hp > 0) {
    const k = 0.5 + 0.5 * Math.sin(t * 6.0);
    const g = octx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.66);
    g.addColorStop(0, 'rgba(190, 20, 30, 0)'); g.addColorStop(1, `rgba(190, 20, 30, ${0.16 + k * 0.12})`);
    octx.fillStyle = g; octx.fillRect(0, 0, w, h);
  }
}

function computeBaseDpr(w, h) {
  const native = window.devicePixelRatio || 1;
  const coarse = matchMedia('(pointer: coarse)').matches || document.body.classList.contains('touch');
  const cap = coarse ? 1.25 : 1.5;
  const budget = coarse ? 1_200_000 : 2_400_000; // pixels in the 3D drawing buffer
  return Math.max(0.55, Math.min(native, cap, Math.sqrt(budget / Math.max(1, w * h))));
}
function applyResolution() {
  if (!arena) return;
  const w = Math.max(320, window.innerWidth), h = Math.max(240, window.innerHeight);
  const dpr = Math.max(0.5, perf.baseDpr * perf.scale);
  arena.resize(w, h, dpr);
  // Crisp 2D overlay (health bars, damage text) stays at near-native resolution.
  const odpr = Math.min(window.devicePixelRatio || 1, 2);
  const ow = Math.round(w * odpr), oh = Math.round(h * odpr);
  if (overlay.width !== ow || overlay.height !== oh) { overlay.width = ow; overlay.height = oh; }
  overlay._dpr = odpr; overlay.style.width = w + 'px'; overlay.style.height = h + 'px';
  fx.setPixelHeight(Math.floor(h * dpr));
}
function resize() {
  if (!arena) return;
  perf.baseDpr = computeBaseDpr(Math.max(320, window.innerWidth), Math.max(240, window.innerHeight));
  applyResolution();
}

// ---------------------------------------------------------------- QA-driven stepping (also used by rAF)
function qaInput(inp = {}) {
  let bits = 0;
  if (inp.attack) bits |= IN_ATTACK; if (inp.dash) bits |= IN_DASH; if (inp.fire) bits |= IN_FIRE; if (inp.bolt) bits |= IN_BOLT; if (inp.frost) bits |= IN_FROST;
  let ax = inp.ax, az = inp.az;
  if (ax === undefined || az === undefined) {
    if (inp.autoAim !== false) { const a = nearestEnemyDir(); ax = a[0]; az = a[1]; } else { ax = snap.player.faceX; az = snap.player.faceZ; }
  }
  return { bits, mx: inp.mx || 0, mz: inp.mz || 0, ax, az };
}
function qaStep(n, inp = {}) {
  const dt = 1 / 60;
  for (let k = 0; k < n; k++) {
    if (uiState === 'menu') break;
    if (uiState !== 'play' && uiState !== 'end') break;
    if (!runOver && uiState === 'play') {
      const i = qaInput(inp);
      coreStep(dt, i);
      applyCoreFeedback();
    } else if (runOver && uiState === 'play') {
      core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, dt, core.outPtr, OUT_FLOATS);
      parseSnapshot();
    }
    decayFeedback(dt);
    present(dt, dt, false);
  }
  return { mode: snap.mode, wave: snap.wave, hp: snap.hp, kills: snap.kills, alive: snap.alive, left: snap.left, score: snap.score, over: runOver, endShown, uiState, enemies: snap.enemies.filter((e) => e.state === 2 || e.state === 1).map((e) => ({ x: e.x, z: e.z, hp: e.hp, kind: e.kind, state: e.state, aiState: e.aiState, aiT: e.aiT, freeze: e.freeze, chill: e.chill })), p: { x: snap.player.x, z: snap.player.z, hp: snap.hp, cdFire: snap.player.cdFire, cdFrost: snap.player.cdFrost, cdBolt: snap.player.cdBolt, dash: snap.dashCharges } };
}
function applyCoreFeedback() {
  if (snap.hitstop > 0) hitstop = Math.max(hitstop, snap.hitstop);
  if (snap.shake > 0) addShake(snap.shake);
  if (snap.flash > 0) flashGrade(1, 0.5, 0.28, snap.flash * 0.18);
}
function renderNow() { arena.render(); drawOverlay(); }

// ---------------------------------------------------------------- real-time loop
function frame(now) {
  requestAnimationFrame(frame);
  if (!ready) return;
  const rawDt = (now - lastNow) / 1000; lastNow = now;
  tickFps(rawDt);
  const dtReal = clamp(rawDt, 0.001, 0.05);
  if (uiState === 'menu') {
    decayFeedback(dtReal); slowmoTimer = 0;
    present(dtReal, dtReal, true);
    return;
  }
  if (uiState === 'pause') { return; }
  // playing or end overlay: simulate unless paused/ended
  let dtVisual = dtReal;
  if (uiState === 'play' && !runOver) {
    if (introGrace > 0) introGrace -= dtReal;
    if (hitstop > 0) {
      dtVisual = dtReal * 0.12;
    } else {
      const scale = slowmoTimer > 0 ? slowmoScale : 1;
      acc += dtReal * scale;
      let steps = 0;
      while (acc >= STEP && steps < 4) {
        const inp = introGrace > 0 ? { bits: 0, mx: 0, mz: 0, ax: snap.player.faceX, az: snap.player.faceZ } : readInput();
        coreStep(STEP, inp);
        acc -= STEP; steps++;
        if (snap.hitstop > 0) { hitstop = Math.max(hitstop, snap.hitstop); acc = 0; break; }
        if (snap.mode !== 1) { runOver = true; break; }
      }
      if (acc > STEP * 4) acc = 0;
      const coreShake = snap.shake; if (coreShake > 0 && steps > 0) addShake(coreShake);
      if (snap.flash > 0 && steps > 0) flashGrade(1, 0.5, 0.28, snap.flash * 0.18);
      dtVisual = dtReal * (slowmoTimer > 0 ? Math.max(0.5, slowmoScale * 1.8) : 1);
    }
  } else if (runOver && uiState === 'play') {
    core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, dtReal, core.outPtr, OUT_FLOATS);
    parseSnapshot();
    dtVisual = dtReal * (slowmoTimer > 0 ? slowmoScale * 1.6 : 0.55);
  }
  decayFeedback(dtReal);
  present(dtReal, dtVisual, true);
}

// ---------------------------------------------------------------- UI bindings
function bindUi() {
  setupTouch();
  document.querySelectorAll('.ability[data-act]').forEach((el) => { abilityEls[el.dataset.act] = el; });
  $('btn-start').addEventListener('click', () => startRun());
  $('btn-again').addEventListener('click', () => startRun());
  $('btn-menu').addEventListener('click', () => quitToMenu());
  $('btn-resume').addEventListener('click', () => setPaused(false));
  $('btn-restart').addEventListener('click', () => startRun());
  $('btn-quit-pause').addEventListener('click', () => quitToMenu());
  $('btn-sound').addEventListener('click', () => setMuted(!bestMuted));
  $('btn-sound-pause').addEventListener('click', () => setMuted(!bestMuted));
  $('btn-sound').setAttribute('aria-pressed', String(!bestMuted));
  // clicking the backdrop of pause/end should not accidentally dismiss
  document.querySelectorAll('#pause, #end').forEach((el) => el.addEventListener('pointerdown', (e) => e.stopPropagation()));
  // best score formatting on load
  refreshMenuStats();
  // audio unlock on any first gesture (menu ambience starts quietly)
  const unlock = () => { audio?.init(); };
  window.addEventListener('pointerdown', unlock, { once: true, passive: true });
  window.addEventListener('keydown', unlock, { once: true, passive: true });
}

// ---------------------------------------------------------------- QA / debug API
function installDebug() {
  window.__emberwake = {
    get ready() { return ready; },
    get snap() { return snap; },
    get uiState() { return uiState; },
    get best() { return { ...best }; },
    get wasmBytes() { return core.bytes; },
    get state() { return core.stateF32 ? Array.from(core.stateF32) : null; },
    start() { startRun(); return { uiState, mode: snap.mode }; },
    menu() { quitToMenu(); return { uiState }; },
    pause(v) { if (v === undefined) togglePause(); else setPaused(!!v); return { paused, uiState }; },
    step(n = 1, inp = {}) { return qaStep(n, inp); },
    render() { renderNow(); return true; },
    nearest() { const p = snap.player; let bi = -1, bd = 1e9; for (let i = 0; i < 16; i++) { const e = snap.enemies[i]; if (e.state !== 2) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; bi = i; } } return { index: bi, dist: bd, x: bi >= 0 ? snap.enemies[bi].x : 0, z: bi >= 0 ? snap.enemies[bi].z : 0, hp: bi >= 0 ? snap.enemies[bi].hp : 0, kind: bi >= 0 ? snap.enemies[bi].kind : -1 }; },
    spawnSummary() { return snap.enemies.map((e, i) => ({ i, kind: e.kind, state: e.state, hp: e.hp, x: e.x, z: e.z, ai: e.aiState, aiT: e.aiT, freeze: e.freeze, chill: e.chill, burn: e.burn })).filter((e) => e.state !== 0); },
    events() { return snap.events.map((e) => ({ ...e })); },
    setMuted(m) { setMuted(!!m); return bestMuted; },
    _debug() { return { arena, fx, playerRig, enemyRigs, telegraphs, THREE, perf, applyResolution }; },
  };
}

// ---------------------------------------------------------------- go
boot().then(() => { if (core.e) { installDebug(); } });
