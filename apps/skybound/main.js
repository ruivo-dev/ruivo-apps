// SKYBOUND · SB-054 arcade strip: ONE mode, ONE goal, THREE HUD elements.
// Owned by SB-054 (main flow). Contract: docs/skybound-design.md.
//
// The run: 90 seconds through the daily-seeded comic city. Thread rings,
// smash billboards, rescue drones, skim pursuers, and take the Storm Warden
// down when its arena opens at the boss gate. Menu = cover + TAKE OFF.
// HUD = score, timer, boss HP. Results = score, best, AGAIN + MENU.
//
// Kept from the full game: flight (hero.js), rings, smashables, drones,
// pursuers, hazards, the boss fight, the daily leaderboard + ghost, settings,
// photo-free pause. Cut on purpose: mode selector, run contracts, gear picks,
// upgrade shop/shards UI, quest chain/citizen wiring, ground verbs, photo
// mode, flow/overdrive meters. world.js is trimmed separately (SB-055), so
// every cross-file read stays defensive (`world.citizens || []`,
// `typeof world.setQuestTarget === "function"`).
//
// Input contract (frozen by SB-042/§2.2 of the R2 spec): main emits exactly
// { ix, iy, boost, brake, dash } and hero.js consumes nothing else.
import * as THREE from "./three.module.min.js";
import { Hero } from "./hero.js";
import { World } from "./world.js";
import { FX, Sound } from "./fx.js";
import { loadMeta, saveMeta, addScore, dailySeed, multipliers, SETTINGS, SETTING_KEYS, getSetting, setSetting, paletteFor, normalizeMeta } from "./meta.js";
import { SKYBOUND_VERSION } from "./version.js";
import { createSkyboundOnline } from "./net.js";
import { createPost, defaultGrade } from "./post.js";

/* ---------------- Control tuning (SB-042 spec v4) ---------------- */
const BRAKE_ASSIST = 6;

const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

// SB-009 pixel-ratio tiers: coarse/narrow screens cap at 1.5, desktop at 2.
function pixelRatioCap() {
  const coarse = matchMedia("(pointer:coarse)").matches;
  return coarse || innerWidth <= 820 ? 1.5 : 2;
}
// SB-012 dynamic resolution on the mobile cap only (1.5 -> 1.25 -> 1.0).
const DYN_TIERS = [1.5, 1.25, 1.0];
const DYN_WINDOW_S = 2;
const DYN_SLOW_MS = 22;
const DYN_FAST_MS = 16.5;
let dynTier = 0;
let dynWinT = 0, dynWinDt = 0, dynWinN = 0, dynTime = 0, dynLastStepAt = -Infinity;
let dynForcedMs = null;
function applyPixelRatio() {
  const cap = pixelRatioCap();
  const tierCap = cap <= 1.5 ? DYN_TIERS[dynTier] : cap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, cap, tierCap));
}
function dynResObserve(frameMs) {
  const step = Math.min(Math.max(0, frameMs) / 1000, 0.1);
  dynTime += step; dynWinT += step; dynWinDt += step; dynWinN++;
  if (dynWinT < DYN_WINDOW_S) return;
  const avgMs = (dynWinDt / Math.max(1, dynWinN)) * 1000;
  let moved = false;
  if (pixelRatioCap() <= 1.5 && dynTime - dynLastStepAt >= DYN_WINDOW_S) {
    if (avgMs > DYN_SLOW_MS && dynTier < DYN_TIERS.length - 1) { dynTier++; moved = true; }
    else if (avgMs < DYN_FAST_MS && dynTier > 0) { dynTier--; moved = true; }
  }
  if (moved) {
    dynLastStepAt = dynTime;
    applyPixelRatio();
    renderer.setSize(innerWidth, innerHeight, false);
  }
  dynWinT = 0; dynWinDt = 0; dynWinN = 0;
  syncPostQuality();
}
applyPixelRatio();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d9);
scene.fog = new THREE.Fog(0x87b5d9, 80, 320);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x334155, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(40, 80, 30);
sun.castShadow = true;
{
  const coarse = (() => { try { return matchMedia("(pointer:coarse)").matches; } catch { return false; } })();
  const size = coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  const sc = sun.shadow.camera;
  sc.near = 1; sc.far = 260;
  sc.left = -58; sc.right = 58; sc.top = 58; sc.bottom = -58;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = coarse ? 3 : 5;
}
scene.add(sun);
scene.add(sun.target);
const SUN_OFFSET = new THREE.Vector3(42, 88, 34);
function updateShadowCam() {
  const x = Math.round(hero.position.x * 2) / 2, y = Math.round(hero.position.y * 2) / 2, z = Math.round(hero.position.z * 2) / 2;
  sun.position.set(x + SUN_OFFSET.x, y + SUN_OFFSET.y, z + SUN_OFFSET.z);
  sun.target.position.set(x, y, z);
  sun.target.updateMatrixWorld();
}

const hero = new Hero(scene);
const world = new World(scene);
const fx = new FX(scene, camera);

/* ---------------- Post composer + quality tier (SB-032/033) ---------------- */
function lowQualityTier() {
  try { return matchMedia("(pointer:coarse)").matches || innerWidth <= 820; } catch { return innerWidth <= 820; }
}
const qualityTier = lowQualityTier() ? "low" : "high";
let post = null, postFailed = false, postRenders = 0;
try {
  post = createPost(renderer, scene, camera, { quality: qualityTier });
  post.resize(innerWidth, innerHeight);
} catch (err) {
  post = null; postFailed = true;
  console.warn("[skybound] post-processing unavailable; rendering direct.", err);
}
try { fx.setQuality(qualityTier); } catch {}

const POST_QUALITY_HYSTERESIS = 3;
let postQualityTier = qualityTier;
let postQualityChangedAt = 0;
function desiredPostQuality() {
  if (!post) return null;
  if (pixelRatioCap() > 1.5) return postQualityTier;
  return DYN_TIERS[dynTier] <= 1.25 ? "low" : "high";
}
function syncPostQuality(force = false) {
  if (!post) return false;
  const want = desiredPostQuality();
  if (!want || want === postQualityTier) return false;
  if (!force && dynTime - postQualityChangedAt < POST_QUALITY_HYSTERESIS) return false;
  try { post.setQuality(want); } catch { return false; }
  try { fx.setQuality(want); } catch {}
  postQualityTier = want;
  postQualityChangedAt = dynTime;
  return true;
}

const sound = new Sound();
const meta = normalizeMeta(loadMeta());
sound.setMuted(meta.muted);

/* ---------------- Arcade run constants ---------------- */
const RUN_SECONDS = 90;
const HUD_KEYS = ["score", "timer"];
// One scoring ladder, one combo: every pickup raises the chain ×1 -> ×3 and
// the window is generous enough that a clean line holds it.
const SCORE = { ring: 100, smash: 150, rescue: 300, nearMiss: 50, bossStrike: 250, bossDodge: 150, bossWin: 2000 };
const COMBO = { WINDOW: 2.5, MAX: 3 };

/* ---------------- Upgrades from the saved meta (shop UI is gone, levels stay) ---------------- */
const magnetLevel = () => Number(meta.levels.magnet) || 0;
const MAGNET_BASE_RADIUS = 4;
let magnetRadius = MAGNET_BASE_RADIUS;
function applyUpgrades() {
  const m = multipliers(meta);
  const dashDivisor = m.dashCd > 0 ? 1 / m.dashCd : 1;
  hero.upgrades = { ...(hero.upgrades || {}), thrust: m.thrust, dash: dashDivisor, dashCd: m.dashCd };
  magnetRadius = magnetLevel() > 0 ? MAGNET_BASE_RADIUS * m.magnetRadius : 0;
}

/* ---------------- Online client + ghost marker (daily board, SB-015) ---------------- */
let online = null;
try {
  let storage = null;
  try { storage = globalThis.localStorage; } catch {}
  online = createSkyboundOnline({
    storage,
    search: typeof location !== "undefined" ? location.search : "",
  });
} catch { online = null; }

const ghostGroup = new THREE.Group();
{
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.32, depthWrite: false });
  const capsuleGeo = new THREE.CapsuleGeometry(0.42, 1.15, 4, 12);
  capsuleGeo.rotateX(Math.PI / 2);
  const capsule = new THREE.Mesh(capsuleGeo, ghostMat);
  capsule.renderOrder = 5;
  ghostGroup.add(capsule);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.05, 8, 32), ghostMat);
  halo.renderOrder = 5;
  ghostGroup.add(halo);
  ghostGroup.visible = false;
  scene.add(ghostGroup);
}
let lastGhostPose = null, ghostLabel = "";

/* ---------------- DOM ---------------- */
const $ = (id) => document.getElementById(id);
const els = {
  score: $("score"), timer: $("timer"),
  overlay: $("overlay"), overlayTitle: $("overlay-title"), overlayText: $("overlay-text"),
  playBtn: $("play-btn"), toMenuBtn: $("to-menu-btn"),
  pauseOverlay: $("pause-overlay"), resumeBtn: $("resume-btn"),
  pauseRestartBtn: $("pause-restart-btn"), pauseMenuBtn: $("pause-menu-btn"),
  versionNote: $("version-note"),
  onlinePanel: $("online-panel"), board: $("leaderboard"), boardStatus: $("board-status"),
  boardSeed: $("board-seed"), yourRank: $("your-rank"), pilotName: $("pilot-name"),
  saveNameBtn: $("save-name-btn"), nameStatus: $("name-status"),
  pops: $("pops"), stick: $("stick"), stickKnob: $("stick-knob"),
  dashBtn: $("dash-btn"), brakeBtn: $("brake-btn"), boostBtn: $("boost-btn"),
  pauseFab: $("pause-fab"),
  results: $("results"), resScore: $("res-score"), resBest: $("res-best"),
  pursuerWarning: $("pursuer-warning"),
  settingsOverlay: $("settings-overlay"), settingsFields: $("settings-fields"),
  settingsBtn: $("settings-btn"), pauseSettingsBtn: $("pause-settings-btn"), settingsCloseBtn: $("settings-close-btn"),
  bossHud: $("boss-hud"), bossBar: $("boss-bar"), bossFill: $("boss-fill"),
  bossPhase: $("boss-phase"), bossPips: $("boss-pips"),
  bossWarning: $("boss-warning"), bossWarningFill: $("boss-warning-fill"), bossWarningCount: $("boss-warning-count"),
  bossBanner: $("boss-banner"), bossVictory: $("boss-victory"),
  strikeBtn: $("strike-btn"),
};

/* ---------------- State ---------------- */
let state = "menu"; // menu | playing | paused | over
let score = 0, timeLeft = RUN_SECONDS, elapsed = 0;
const stats = { rings: 0, smashes: 0, rescues: 0, nearMiss: 0, dodges: 0, bossHits: 0 };
let combo = 1, comboT = 0;
let shake = 0, fovKick = 0, bank = 0;
let lastNearMiss = -1;
let qaClockRate = 1;
const steer = { mx: 0, my: 0, mz: 0 };
const _proj = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _qaDir = new THREE.Vector3();

function setState(s) {
  state = s;
  document.body.dataset.state = s;
}
function sfx(name, arg) { try { sound[name]?.(arg); } catch {} }
function trySound(name, ...args) {
  const fn = sound?.[name];
  if (typeof fn !== "function") return false;
  try { fn.apply(sound, args); return true; } catch { return false; }
}

/* ---------------- Combo (×2/×3 cap) ---------------- */
function comboMult() { return combo; }
function noteCombo() {
  combo = Math.min(COMBO.MAX, combo + 1);
  comboT = COMBO.WINDOW;
}
function resetCombo() { combo = 1; comboT = 0; }
function updateCombo(dt) {
  if (comboT <= 0) return;
  comboT = Math.max(0, comboT - dt);
  if (comboT <= 0) combo = 1;
}

/* ---------------- Score + popups ---------------- */
function popup(text, pos, cls = "good") {
  if (!els.pops) return;
  while (els.pops.children.length >= 8) els.pops.firstChild.remove();
  const el = document.createElement("div");
  el.className = `pop ${cls}`;
  el.textContent = text;
  let x = innerWidth / 2, y = innerHeight * 0.35;
  if (pos) {
    _proj.copy(pos).project(camera);
    if (_proj.z < 1) { x = (_proj.x * 0.5 + 0.5) * innerWidth; y = (-_proj.y * 0.5 + 0.5) * innerHeight; }
  }
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  els.pops.append(el);
  setTimeout(() => el.remove(), 1000);
}
function scoreHit(base, pos, colorHex, label, n = 24, speed = 8, useCombo = true) {
  const mult = useCombo ? comboMult() : 1;
  const pts = Math.round(base * mult);
  score += pts;
  if (pos) {
    try { fx.burst(pos, colorHex, n, speed); } catch {}
    popup(`${label}${mult > 1 ? ` ×${mult}` : ""} +${pts}`, pos, pts >= 300 ? "great" : "good");
  }
  return pts;
}
function addShake(a) { shake = Math.min(CAM_SHAKE_MAX, shake + a); }
function itemPos(item) { return item?.pos || item?.mesh?.position || item?.position || null; }
function syncItem(item) {
  const p = itemPos(item);
  if (p && item.mesh && item.mesh.position !== p) item.mesh.position.copy(p);
  return p;
}

/* ---------------- World event bridges ---------------- */
world.onRing = (ring) => {
  if (!ring || ring._scored || state !== "playing") return;
  ring._scored = true; ring.taken = true;
  const pos = itemPos(ring);
  const ringHex = (() => { try { return ring.mesh?.material?.color?.getHex?.() ?? 0x22d3ee; } catch { return 0x22d3ee; } })();
  if (ring.mesh) ring.mesh.visible = false;
  ringImpact();
  stats.rings++;
  scoreHit(SCORE.ring, pos, ringHex, "RING", 26, 9);
  noteCombo();
  tryFx("ringShatter", pos, ringHex);
  sfx("pickup", combo);
};
world.onSmash = (item) => {
  if (!item || item._scored || state !== "playing") return;
  item.taken = true; item._scored = true;
  const pos = itemPos(item);
  const useSmashFx = typeof fx.smashFX === "function";
  stats.smashes++;
  scoreHit(SCORE.smash, pos, 0xffb020, "SMASH", 40, 12);
  noteCombo();
  if (useSmashFx) { try { fx.smashFX(pos, 0xffb020); } catch {} }
  else { try { fx.shockwave?.(pos, 0xffb020); } catch {} try { fx.kick?.(0.35); } catch {} }
  addShake(0.2);
  sfx("smash");
};
world.onRescue = (d) => {
  if (!d || d._scored || state !== "playing") return;
  d.taken = true; d._scored = true;
  try { d.state = "rescued"; } catch {}
  const pos = itemPos(d);
  stats.rescues++;
  scoreHit(SCORE.rescue, pos, 0x7cfc9a, "RESCUED", 30, 8);
  noteCombo();
  try { fx.shockwave?.(pos, 0x7cfc9a); } catch {}
  sfx("rescue");
};

hero.onEvent = (kind, data) => {
  if (state !== "playing") return;
  if (kind === "dash") {
    fovKick = CAM_FOV_DASH;
    dashKick = 1;
    addShake(0.05);
    if (typeof fx.dashAfterimages === "function") {
      tryFx("dashAfterimages", hero.position, hero.velocity);
      try { fx.kick?.(0.15); } catch {}
    } else if (typeof fx.dashKick === "function") { try { fx.dashKick(); } catch {} }
    else { try { fx.kick?.(0.15); } catch {} }
    sfx("dash");
  } else if (kind === "wallHit") {
    resetCombo();
    addShake(0.5);
    try { fx.kick?.(0.5); } catch {}
    sfx("smash");
  } else if (kind === "nearMiss") {
    if (elapsed - lastNearMiss < 0.3) return;
    lastNearMiss = elapsed;
    const pos = data?.pos || itemPos(data) || hero.position;
    scoreHit(SCORE.nearMiss, pos, 0xffffff, "NEAR MISS", 10, 6);
    stats.nearMiss++;
    if (typeof sound.nearMiss === "function") sfx("nearMiss"); else sfx("pickup", combo);
  }
};

// SB-027 wiring: every optional FX call is guarded so a trimmed fx.js no-ops.
const wireCounts = { lightningFlash: 0, rainSplash: 0, ringShatter: 0, dashAfterimages: 0, comboBurst: 0 };
function tryFx(name, ...args) {
  const fn = fx?.[name];
  if (typeof fn !== "function") return false;
  try { fn.apply(fx, args); } catch { return false; }
  wireCounts[name] = (wireCounts[name] || 0) + 1;
  return true;
}

/* ---------------- Input (SB-042 contract v4) ---------------- */
const CONTROL_V4 = Object.freeze({
  INPUT_RAMP: 0.09,
  STICK_DEADZONE_PAD: 0.12,
  STICK_DEADZONE_TOUCH: 0.10,
  STICK_SATURATION: 0.95,
  STICK_CURVE_EXP: 1.35,
  TOUCH_STICK_R: 56,
  MOUSE_CAM_SENS: 0.0025,
  CAM_RECENTER_RATE: 1.5,
  YAW_ARC_MAX: THREE.MathUtils.degToRad(50),
  PITCH_ARC_MAX: THREE.MathUtils.degToRad(35),
});
const keys = new Set();
let dashQueued = false;
const touch = { active: false, id: null, ox: 0, oy: 0, mx: 0, my: 0, brake: false, boost: false };
const TOUCH_STICK_R = CONTROL_V4.TOUCH_STICK_R;

const KEYMAP = Object.freeze({
  KeyW: "pitchUp", ArrowUp: "pitchUp",
  KeyS: "pitchDown", ArrowDown: "pitchDown",
  KeyA: "yawLeft", ArrowLeft: "yawLeft",
  KeyD: "yawRight", ArrowRight: "yawRight",
  ShiftLeft: "boost", ShiftRight: "boost",
  ControlLeft: "brake", ControlRight: "brake",
  Space: "dash",
});
const PADMAP = Object.freeze({
  steerX: "left stick X", steerY: "left stick Y",
  boost: "RT", brake: "LT", dash: "A / X", strike: "B", pause: "Start",
  cameraX: "right stick X", cameraY: "right stick Y",
});

let camDragId = null, camDragX = 0, camDragY = 0, camStickHeld = false;
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "mouse" || state !== "playing") return;
  camDragId = e.pointerId; camDragX = e.clientX; camDragY = e.clientY;
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId !== camDragId) return;
  const dx = e.clientX - camDragX, dy = e.clientY - camDragY;
  camDragX = e.clientX; camDragY = e.clientY;
  camYawOffset -= dx * CONTROL_V4.MOUSE_CAM_SENS;
  camPitchOffset = THREE.MathUtils.clamp(camPitchOffset - dy * CONTROL_V4.MOUSE_CAM_SENS, -0.6, 0.6);
});
function endCamDrag(e) { if (e.pointerId === camDragId) camDragId = null; }
canvas.addEventListener("pointerup", endCamDrag);
canvas.addEventListener("pointercancel", endCamDrag);

addEventListener("keydown", (e) => {
  if (settingsOpen) { if (!e.repeat && e.code === "Escape") closeSettings(); return; }
  if (e.target?.closest?.("input, textarea, select")) return;
  const code = e.code;
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code) && state === "playing") e.preventDefault();
  if (code === "Space") {
    if (!e.repeat && state === "playing") dashQueued = true;
  }
  if (code === "KeyJ") {
    if (!e.repeat && state === "playing") strikeQueued = true;
  }
  if (!e.repeat && (code === "KeyP" || code === "Escape")) { togglePause(); return; }
  if (!e.repeat && code === "KeyM") toggleMute();
  if (!e.repeat && (code === "Enter" || code === "Space") && (state === "menu" || state === "over")) { e.preventDefault(); startRun(); return; }
  keys.add(code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { clearTransientInput(); if (state === "playing") pauseGame(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { clearTransientInput(); if (state === "playing") pauseGame(); }
});

// Floating touch stick: press anywhere on the left 60% of the canvas.
canvas.addEventListener("pointerdown", (e) => {
  sound.resume();
  if (state !== "playing" || touch.active) return;
  if (e.pointerType === "mouse") return;
  if (e.clientX > innerWidth * 0.6) return;
  touch.active = true; touch.id = e.pointerId;
  touch.ox = e.clientX; touch.oy = e.clientY;
  touch.mx = 0; touch.my = 0;
  if (e.pointerType === "touch" || e.pointerType === "pen") document.body.classList.add("touch");
  els.stick?.classList.add("on");
  if (els.stick) els.stick.style.transform = `translate(${touch.ox - TOUCH_STICK_R}px, ${touch.oy - TOUCH_STICK_R}px)`;
  if (els.stickKnob) els.stickKnob.style.transform = "translate(-50%,-50%)";
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener("pointermove", (e) => {
  if (!touch.active || e.pointerId !== touch.id) return;
  let dx = e.clientX - touch.ox, dy = e.clientY - touch.oy;
  const len = Math.hypot(dx, dy);
  if (len > TOUCH_STICK_R) { dx = dx / len * TOUCH_STICK_R; dy = dy / len * TOUCH_STICK_R; }
  touch.mx = dx / TOUCH_STICK_R;
  touch.my = -dy / TOUCH_STICK_R;
  if (els.stickKnob) els.stickKnob.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px)`;
});
function endStick(e) {
  if (e.pointerId !== touch.id) return;
  touch.active = false; touch.id = null; touch.mx = 0; touch.my = 0;
  els.stick?.classList.remove("on");
}
canvas.addEventListener("pointerup", endStick);
canvas.addEventListener("pointercancel", endStick);

function bindHoldButton(el, onDown, onUp) {
  if (!el) return;
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation();
    document.body.classList.add("touch");
    sound.resume();
    el.classList.add("pressed");
    onDown();
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) {
    el.addEventListener(ev, (e) => { e.stopPropagation(); el.classList.remove("pressed"); onUp?.(); });
  }
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
bindHoldButton(els.dashBtn, () => { if (state === "playing") dashQueued = true; });
bindHoldButton(els.brakeBtn, () => { touch.brake = true; }, () => { touch.brake = false; });
bindHoldButton(els.boostBtn, () => { touch.boost = true; }, () => { touch.boost = false; });
bindHoldButton(els.strikeBtn, () => { if (state === "playing") strikeQueued = true; });

const padPrev = [];
function pollGamepadEdges() {
  let pad = null;
  try { for (const p of navigator.getGamepads?.() || []) if (p && p.connected) { pad = p; break; } } catch {}
  if (!pad) return null;
  const pressed = (i) => !!(pad.buttons[i]?.pressed || pad.buttons[i]?.value > 0.3);
  const edge = (i) => { const on = pressed(i); const was = !!padPrev[i]; padPrev[i] = on; return on && !was; };
  if (edge(9) || edge(8)) togglePause();
  if ((edge(0) || edge(3)) && state === "playing") dashQueued = true;
  if (edge(2) && state === "playing") strikeQueued = true;
  return pad;
}
const PAD_DEADZONE = 0.12;
function padRaw(pad, i) {
  const v = pad?.axes?.[i];
  return Number.isFinite(v) ? THREE.MathUtils.clamp(v, -1, 1) : 0;
}
function padAxis(pad, i) {
  const v = pad?.axes?.[i] || 0;
  const a = Math.abs(v);
  if (a <= PAD_DEADZONE) return 0;
  return Math.sign(v) * Math.min(1, (a - PAD_DEADZONE) / (1 - PAD_DEADZONE));
}
const _stick = { x: 0, y: 0, mag: 0 };
function shapeStick(x, y, deadzone) {
  const mag = Math.hypot(x, y);
  if (!(mag > deadzone)) { _stick.x = 0; _stick.y = 0; _stick.mag = 0; return _stick; }
  const span = Math.max(1e-6, CONTROL_V4.STICK_SATURATION - deadzone);
  const n = Math.min(1, (mag - deadzone) / span);
  const curved = Math.pow(n, CONTROL_V4.STICK_CURVE_EXP);
  _stick.x = (x / mag) * curved;
  _stick.y = (y / mag) * curved;
  _stick.mag = curved;
  return _stick;
}
const _input = { ix: 0, iy: 0, boost: false, brake: false, dash: false };
let ixSm = 0, iySm = 0, lastSteerSource = "keys";
function rampTo(cur, target, step) { return cur + Math.max(-step, Math.min(step, target - cur)); }
function readInput(dt = 0) {
  const pad = pollGamepadEdges();
  const d = Math.max(0, dt);
  const held = (...codes) => codes.some((c) => keys.has(c));

  let rawX = 0, rawY = 0;
  if (touch.active) {
    const s = shapeStick(touch.mx, touch.my, CONTROL_V4.STICK_DEADZONE_TOUCH);
    rawX = s.x; rawY = s.y; lastSteerSource = "touch";
  } else {
    const px = padRaw(pad, 0), py = -padRaw(pad, 1);
    if (Math.hypot(px, py) > 0) {
      const s = shapeStick(px, py, CONTROL_V4.STICK_DEADZONE_PAD);
      rawX = s.x; rawY = s.y; lastSteerSource = "gamepad";
    } else {
      rawX = (held("KeyD", "ArrowRight") ? 1 : 0) - (held("KeyA", "ArrowLeft") ? 1 : 0);
      rawY = (held("KeyW", "ArrowUp") ? 1 : 0) - (held("KeyS", "ArrowDown") ? 1 : 0);
      lastSteerSource = "keys";
    }
  }
  rawX = THREE.MathUtils.clamp(rawX * applied.sensitivity, -1, 1);
  rawY = THREE.MathUtils.clamp((applied.invertY ? -rawY : rawY) * applied.sensitivity, -1, 1);

  const fun = applyFunnelToIntent(rawX, rawY);
  let ixT = fun.ix, iyT = fun.iy;

  const lowAlt = state === "playing" && hero.position.y < GROUND_ASSIST_Y;
  if (lowAlt) {
    const low01 = 1 - THREE.MathUtils.clamp(hero.position.y / GROUND_ASSIST_Y, 0, 1);
    iyT = THREE.MathUtils.clamp(iyT + (GROUND_PITCH_UP * d * low01) / CONTROL_V4.PITCH_ARC_MAX, -1, 1);
  }

  const step = d / CONTROL_V4.INPUT_RAMP;
  ixSm = rampTo(ixSm, ixT, step);
  iySm = rampTo(iySm, iyT, step);

  const rx = padRaw(pad, 2), ry = padRaw(pad, 3);
  camStickHeld = Math.abs(rx) > 0 || Math.abs(ry) > 0;
  if (camStickHeld) {
    camYawOffset -= rx * 2.2 * d;
    camPitchOffset = THREE.MathUtils.clamp(camPitchOffset - ry * 1.6 * d, -0.6, 0.6);
  }

  const padBoost = (pad?.buttons[7]?.value || 0) > 0.25;
  const padBrake = (pad?.buttons[6]?.value || 0) > 0.25 || !!pad?.buttons[6]?.pressed;
  const boost = held("ShiftLeft", "ShiftRight") || padBoost || touch.boost;
  const touchHardTurn = touch.active && Math.hypot(touch.mx, touch.my) > 0.85;
  const brake = held("ControlLeft", "ControlRight") || padBrake || touch.brake || (touchHardTurn && !boost);

  _input.ix = ixSm; _input.iy = iySm;
  _input.boost = boost; _input.brake = brake; _input.dash = dashQueued;
  steer.mx = ixSm; steer.my = iySm; steer.mz = 1;
  return _input;
}

/* ---------------- Assist, funnel, pity ramp, swept ring capture ---------------- */
const ASSIST_LEVELS = ["OFF", "LIGHT", "STRONG"];
const ASSIST_RANK = { OFF: 0, LIGHT: 1, STRONG: 2 };
const ASSIST_CAPTURE_R = { OFF: 3.0, LIGHT: 3.4, STRONG: 3.8 };
const ASSIST_FUNNEL = { OFF: 0, LIGHT: 0.25, STRONG: 0.45 };
const FUNNEL_RANGE = 14;
const FUNNEL_CONE = THREE.MathUtils.degToRad(28);
const FUNNEL_AWAY = THREE.MathUtils.degToRad(60);
const PITY_MISSES = 3;
const PITY_RINGS = 3;
const MISS_JUDGE_R = 10;
const RING_PLANE_TOL = 1.5;
const RING_FALLBACK_R = 3.4;
const GROUND_ASSIST_Y = 5;
const GROUND_PITCH_UP = 1.5;

let assistBase = "LIGHT";
let assistPityRings = 0;
let assistMissStreak = 0;
function readAssistSetting() {
  try { return getSetting(meta, "assist") || "LIGHT"; } catch { return "LIGHT"; }
}
function assistEffective() {
  const rank = ASSIST_RANK[assistBase] ?? 1;
  return ASSIST_LEVELS[Math.min(2, rank + (assistPityRings > 0 ? 1 : 0))];
}
function captureRadius() { return ASSIST_CAPTURE_R[assistEffective()] ?? 3.4; }
function setAssist(level, persist = true) {
  if (!ASSIST_LEVELS.includes(level)) return false;
  assistBase = level;
  assistPityRings = 0; assistMissStreak = 0;
  if (persist) { setSetting(meta, "assist", level); saveMeta(meta); }
  return true;
}
function noteRingMiss() {
  resetCombo();
  if (assistPityRings > 0) { assistPityRings--; return; }
  assistMissStreak++;
  if (assistMissStreak >= PITY_MISSES) { assistPityRings = PITY_RINGS; assistMissStreak = 0; }
}
function noteRingHit() {
  assistMissStreak = 0;
  if (assistPityRings > 0) assistPityRings--;
}

const _heroFlat = new THREE.Vector3();
const _heroUp = new THREE.Vector3();
const _intentDir = new THREE.Vector3();
const _ringDir = new THREE.Vector3();
const _bentDir = new THREE.Vector3();
const _intentResult = { ix: 0, iy: 0 };
function heroBasis() {
  _heroFlat.set(hero.forward.x, 0, hero.forward.z);
  if (_heroFlat.lengthSq() < 1e-6) _heroFlat.set(0, 0, -1);
  _heroFlat.normalize();
  _heroUp.crossVectors(hero._right, hero.forward).normalize();
}
function intentToDir(ix, iy, out) {
  out.copy(hero.forward);
  out.applyAxisAngle(_heroUp, -ix * CONTROL_V4.YAW_ARC_MAX);
  out.applyAxisAngle(hero._right, iy * CONTROL_V4.PITCH_ARC_MAX);
  return out.normalize();
}
function dirToIntent(dir, out) {
  const x = dir.dot(hero._right);
  const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
  out.ix = THREE.MathUtils.clamp(Math.atan2(x, dir.dot(_heroFlat)) / CONTROL_V4.YAW_ARC_MAX, -1, 1);
  out.iy = THREE.MathUtils.clamp(pitch / CONTROL_V4.PITCH_ARC_MAX, -1, 1);
  return out;
}
function nearestRing() {
  let best = null, bestD = Infinity;
  for (const r of world.rings || []) {
    if (!r || r.taken) continue;
    const p = itemPos(r);
    if (!p) continue;
    const d = p.distanceTo(hero.position);
    if (d < bestD) { bestD = d; best = r; }
  }
  return best ? { ring: best, pos: itemPos(best), dist: bestD } : null;
}
function applyFunnelToIntent(ix, iy) {
  _intentResult.ix = ix; _intentResult.iy = iy;
  const strength = ASSIST_FUNNEL[assistEffective()] || 0;
  if (strength <= 0 || state !== "playing") return _intentResult;
  const near = nearestRing();
  if (!near || !near.pos || near.dist > FUNNEL_RANGE) return _intentResult;
  heroBasis();
  _ringDir.copy(near.pos).sub(hero.position).normalize();
  const headingAngle = hero.forward.angleTo(_ringDir);
  if (headingAngle > FUNNEL_CONE) return _intentResult;
  intentToDir(ix, iy, _intentDir);
  if (_intentDir.angleTo(_ringDir) > FUNNEL_AWAY) return _intentResult;
  const alignment = Math.max(0, Math.cos(headingAngle));
  const w = strength * (1 - near.dist / FUNNEL_RANGE) * alignment;
  if (w <= 1e-4) return _intentResult;
  _bentDir.copy(_intentDir).lerp(_ringDir, Math.min(1, w)).normalize();
  return dirToIntent(_bentDir, _intentResult);
}

const _prevHeroPos = new THREE.Vector3();
const _heroPosNow = new THREE.Vector3();
const _ringNormal = new THREE.Vector3();
const _ringSeg = new THREE.Vector3();
const _ringCross = new THREE.Vector3();
function ringRadiusOf(r) {
  return Number.isFinite(r?.radius) && r.radius > 0 ? r.radius : RING_FALLBACK_R;
}
function sweptRingCross(r, p0, p1, captureR) {
  const C = itemPos(r);
  if (!C) return { hit: false, r: Infinity, crossed: false };
  if (r.mesh) r.mesh.getWorldDirection(_ringNormal);
  else _ringNormal.set(0, 0, 1);
  const d0 = _ringSeg.copy(p0).sub(C).dot(_ringNormal);
  const d1 = _ringSeg.copy(p1).sub(C).dot(_ringNormal);
  let t = -1;
  if ((d0 <= 0 && d1 >= 0) || (d0 >= 0 && d1 <= 0)) {
    if (d0 !== d1) t = d0 / (d0 - d1);
    else t = 1;
  } else if (Math.abs(d1) < RING_PLANE_TOL && Math.abs(d1) < Math.abs(d0) - 1e-6) {
    t = 1;
  }
  if (t < 0) return { hit: false, r: Infinity, crossed: false };
  _ringCross.copy(p0).lerp(p1, THREE.MathUtils.clamp(t, 0, 1));
  const rAt = _ringCross.distanceTo(C);
  return { hit: rAt <= captureR, r: rAt, crossed: true };
}
function captureRing(r) {
  r.taken = true;
  r._pityCounted = true;
  if (r.mesh) r.mesh.visible = false;
  noteRingHit();
  world.onRing(r);
  const idx = Number.isFinite(r.courseIndex) ? r.courseIndex : -1;
  if (idx >= 0) for (const o of world.rings || []) {
    if (!o || o === r || o.taken || o._pityCounted) continue;
    if (Number.isFinite(o.courseIndex) && o.courseIndex < idx) { o._pityCounted = true; noteRingMiss(); }
  }
}
function resetRingJudge() {
  assistPityRings = 0; assistMissStreak = 0;
  for (const r of world.rings || []) { if (r) r._pityCounted = false; }
  _prevHeroPos.copy(hero.position);
}
function updateRingCapture() {
  if (state !== "playing") { _prevHeroPos.copy(hero.position); return; }
  _heroPosNow.copy(hero.position);
  const capR = captureRadius();
  for (const r of world.rings || []) {
    if (!r || r.taken) continue;
    const res = sweptRingCross(r, _prevHeroPos, _heroPosNow, capR);
    if (!res.crossed) continue;
    if (res.hit) captureRing(r);
    else if (!r._pityCounted && res.r <= MISS_JUDGE_R) { r._pityCounted = true; noteRingMiss(); }
  }
  _prevHeroPos.copy(_heroPosNow);
}

/* ---------------- Camera v4 (§2.6): horizon-locked, path-framed chase ---------------- */
const camPos = new THREE.Vector3(0, 18, 22);
const camVel = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _look = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camPathFwd = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camProbe = new THREE.Vector3();
const _camAnchor = new THREE.Vector3();
const _camNormal = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _camRingDir = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const CAM_DIST = 9.5, CAM_DIST_SPEED = 2.5;
const CAM_HEIGHT = 3.2, CAM_HEIGHT_SPEED = 0.8;
const CAM_SPRING_K = 26, CAM_DAMP = 11;
const CAM_RADIUS = 0.9;
const CAM_MIN_DIST = 2.6;
const CAM_STEPS = 9;
const CAM_LOOKAHEAD = 6.0;
const CAM_RING_LOOK = 3.0;
const CAM_PATH_BLEND = 0.35;
const CAM_PATH_CLAMP = THREE.MathUtils.degToRad(35);
const CAM_PATH_RESPONSE = 7;
const CAM_FOV_BASE = 58, CAM_FOV_SPEED = 8, CAM_FOV_DASH = 4;
const CAM_FOV_MIN = 50, CAM_FOV_MAX = 78;
const CAM_SHAKE_MAX = 0.35;
const CAM_SPEED_REF = 60;
let camYawOffset = 0, camPitchOffset = 0;
let camPathDelta = 0;
let camPush = 0, fovImpact = 0;
let camPullIns = 0, camSafetyPushes = 0;
let qaCamAudit = false, qaCamTowerHits = 0, qaCamFrames = 0, qaCamMaxPush = 0;

function snapCamera() {
  _camFwd.set(hero.forward.x, 0, hero.forward.z);
  if (_camFwd.lengthSq() < 1e-6) _camFwd.set(0, 0, -1);
  _camFwd.normalize();
  camPos.copy(hero.position).addScaledVector(_camFwd, -CAM_DIST);
  camPos.y = hero.position.y + CAM_HEIGHT;
  camVel.set(0, 0, 0);
  camera.position.copy(camPos);
  camPathDelta = 0;
  camPush = 0; fovImpact = 0;
}
function cameraCollision(anchor, target) {
  _camDir.copy(target).sub(anchor);
  const dist = _camDir.length();
  if (dist < 1e-4) return;
  _camDir.divideScalar(dist);
  let blockedAt = dist;
  for (let i = 1; i <= CAM_STEPS; i++) {
    const f = (i / CAM_STEPS) * dist;
    _camProbe.copy(anchor).addScaledVector(_camDir, f);
    if (world.collideSphere(_camProbe, CAM_RADIUS, _camNormal) && Math.abs(_camNormal.y) < 0.7) {
      blockedAt = f; break;
    }
  }
  if (blockedAt < dist) {
    camPullIns++;
    target.copy(anchor).addScaledVector(_camDir, Math.max(CAM_MIN_DIST, blockedAt - 1.0));
  }
}
function updateCamera(dt) {
  const speed = hero.velocity.length();
  const speedN = Math.min(1, speed / CAM_SPEED_REF);
  _camFwd.set(hero.forward.x, 0, hero.forward.z);
  if (_camFwd.lengthSq() < 1e-6) _camFwd.set(0, 0, -1);
  _camFwd.normalize();

  const next = nearestRing();
  let targetDelta = 0;
  if (next && next.pos) {
    _camRingDir.copy(next.pos).sub(hero.position);
    _camRingDir.y = 0;
    if (_camRingDir.lengthSq() > 1e-6) {
      _camRingDir.normalize();
      const crossY = _camFwd.z * _camRingDir.x - _camFwd.x * _camRingDir.z;
      const delta = Math.atan2(crossY, _camFwd.dot(_camRingDir));
      targetDelta = THREE.MathUtils.clamp(delta, -CAM_PATH_CLAMP, CAM_PATH_CLAMP) * CAM_PATH_BLEND;
    }
  }
  camPathDelta += (targetDelta - camPathDelta) * (1 - Math.exp(-CAM_PATH_RESPONSE * dt));
  const pc = Math.cos(camPathDelta), ps = Math.sin(camPathDelta);
  _camPathFwd.set(_camFwd.x * pc + _camFwd.z * ps, 0, -_camFwd.x * ps + _camFwd.z * pc).normalize();

  if (camDragId === null && !camStickHeld) {
    const recenter = 1 - Math.exp(-CONTROL_V4.CAM_RECENTER_RATE * dt);
    camYawOffset += (0 - camYawOffset) * recenter;
    camPitchOffset += (0 - camPitchOffset) * recenter;
  }

  camPush *= Math.exp(-12 * dt);
  if (applied.reducedMotion) camPush = 0;
  const dist = CAM_DIST + CAM_DIST_SPEED * speedN - camPush;
  const height = CAM_HEIGHT + CAM_HEIGHT_SPEED * speedN;
  _camOffset.copy(_camPathFwd).multiplyScalar(-dist);
  _camOffset.y = height;
  if (camYawOffset) _camOffset.applyAxisAngle(WORLD_UP, camYawOffset);
  if (camPitchOffset) {
    _camRight.crossVectors(_camPathFwd, WORLD_UP);
    _camOffset.applyAxisAngle(_camRight, camPitchOffset);
  }
  _desired.copy(hero.position).add(_camOffset);
  _desired.y = Math.max(2.4, _desired.y);
  _desired.addScaledVector(hero.velocity, CAM_DAMP / CAM_SPRING_K);
  camVel.x += ((_desired.x - camPos.x) * CAM_SPRING_K - camVel.x * CAM_DAMP) * dt;
  camVel.y += ((_desired.y - camPos.y) * CAM_SPRING_K - camVel.y * CAM_DAMP) * dt;
  camVel.z += ((_desired.z - camPos.z) * CAM_SPRING_K - camVel.z * CAM_DAMP) * dt;
  camPos.addScaledVector(camVel, dt);
  if (camPos.y < 1.6) camPos.y = 1.6;
  _camAnchor.copy(hero.position); _camAnchor.y += 1.4;
  cameraCollision(_camAnchor, camPos);
  _camProbe.copy(camPos);
  if (world.collideSphere(_camProbe, 0.5, _camNormal)) {
    if (Math.abs(_camNormal.y) < 0.7) {
      if (_camProbe.distanceToSquared(camPos) > 1e-6) camSafetyPushes++;
      camPos.copy(_camProbe);
    } else if (_camProbe.y > camPos.y) camPos.y = _camProbe.y;
  }
  if (qaCamAudit) {
    qaCamFrames++;
    _camProbe.copy(camPos);
    if (world.collideSphere(_camProbe, 0.3, _camNormal) && Math.abs(_camNormal.y) < 0.7) {
      qaCamTowerHits++;
      qaCamMaxPush = Math.max(qaCamMaxPush, _camProbe.distanceTo(camPos));
    }
  }

  camera.position.copy(camPos);
  const shakeNow = applied.reducedMotion ? 0 : shake;
  if (shakeNow > 0.01) {
    camera.position.x += (Math.random() - 0.5) * shakeNow * 0.6;
    camera.position.y += (Math.random() - 0.5) * shakeNow * 0.6;
  }
  _look.copy(hero.position).addScaledVector(hero.forward, CAM_LOOKAHEAD);
  if (next && next.pos) {
    _camRingDir.copy(next.pos).sub(hero.position).normalize();
    _look.addScaledVector(_camRingDir, CAM_RING_LOOK);
  }
  _look.y += 1.1;
  camera.lookAt(_look);

  bank = 0;

  const steering = Math.abs(_input.ix) + Math.abs(_input.iy) > 0.02;
  const drift = (applied.reducedMotion || steering || speedN > 0.05) ? 0 : 0.008;
  if (drift > 0.001) {
    const tt = performance.now() * 0.001;
    camera.rotateX(Math.sin(tt * 7.3) * Math.sin(tt * 3.1) * drift);
    camera.rotateY(Math.sin(tt * 5.7 + 1.3) * Math.sin(tt * 2.9) * drift * 0.8);
  }

  fovKick = THREE.MathUtils.clamp(fovKick, -6, 10) * Math.exp(-3 * dt);
  const impact = applied.reducedMotion ? 0 : fovImpact; fovImpact = 0;
  const fovBase = THREE.MathUtils.clamp(CAM_FOV_BASE + (applied.fov - 62), 50, 70);
  const fovExtra = applied.reducedMotion ? 0 : speedN * CAM_FOV_SPEED + fovKick + impact;
  const targetFov = THREE.MathUtils.clamp(fovBase + fovExtra, CAM_FOV_MIN, CAM_FOV_MAX);
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
    camera.updateProjectionMatrix();
  }
  shake *= Math.exp(-8 * dt);
}
function ringImpact() { fovImpact = -2; camPush = 2; }

/* ---------------- Pacing: one pressure at a time, boss gate at 55 s ---------------- */
const PACING_BEATS = [
  { id: "stormFront", at: 20 },
  { id: "pair", at: 35 },
  { id: "bossGate", at: 55 },
];
const pacing = { stormFront: false, pair: false, bossGate: false };
const pacingLog = [];
let pacingCursor = 0, pacingFirstSmashLogged = false, pacingFirstPursuerLogged = false;

function logPacingEvent(beat) {
  pacingLog.push({ t: Math.round(elapsed * 100) / 100, beat });
  if (pacingLog.length > 32) pacingLog.shift();
}
function resetPacing() {
  pacing.stormFront = false; pacing.pair = false; pacing.bossGate = false;
  pacingCursor = 0;
  pacingLog.length = 0;
  pacingFirstSmashLogged = false; pacingFirstPursuerLogged = false;
  try { world.setPacing?.(pacing); } catch {}
  logPacingEvent("runStart");
}
function applyPacing() {
  while (pacingCursor < PACING_BEATS.length && elapsed >= PACING_BEATS[pacingCursor].at) {
    const beat = PACING_BEATS[pacingCursor++];
    if (pacing[beat.id]) continue;
    pacing[beat.id] = true;
    try { world.setPacing?.({ [beat.id]: true }); } catch {}
    logPacingEvent(beat.id);
    if (beat.id === "bossGate") showBossBanner("THE WARDEN AWAKENS");
  }
}
function notePacingProgress() {
  if (!pacingFirstSmashLogged && world?._firstSmash) {
    pacingFirstSmashLogged = true;
    logPacingEvent("firstSmash");
  }
  if (!pacingFirstPursuerLogged && (world?.pursuers || []).length > 0) {
    pacingFirstPursuerLogged = true;
    logPacingEvent("firstPursuer");
  }
}

/* ---------------- Lightning hazards (storm/boss arena) ---------------- */
const STORM_HIT_PENALTY = 50;
const STORM_NEAR_BONUS = 100;
const STORM_HIT_RADIUS = 5;
const seenHazardIds = new Set();
const _hazPoint = new THREE.Vector3();
const _hazP = { x: 0, y: 0, z: 0 };
let stormHits = 0, stormNears = 0, stormFlashes = 0, stormBlocked = 0, stormBlockedUnarmed = 0, stormBlockedOffscreen = 0;
let lastHazard = null, lastFlashAt = -1, lastFlashIntensity = 0;
const hazardHitKeys = new Set();
const hazardNearKeys = new Set();
const hazardBlockedKeys = new Set();

function hazardXYZ(h, out) {
  const p = h?.pos || h?.position;
  if (!p) return false;
  if (Array.isArray(p)) {
    const x = +p[0];
    if (!Number.isFinite(x)) return false;
    out.x = x; out.y = Number.isFinite(+p[1]) ? +p[1] : 0; out.z = Number.isFinite(+p[2]) ? +p[2] : 0;
    return true;
  }
  if (typeof p.x === "number") {
    out.x = p.x; out.y = Number.isFinite(p.y) ? p.y : 0; out.z = Number.isFinite(p.z) ? p.z : 0;
    return true;
  }
  return false;
}
function hazardKey(h, p) {
  return `${Number.isFinite(h?.id) ? h.id : "?"}@${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`;
}
const _threatProj = new THREE.Vector3();
function threatOnScreen(pos, margin = 0.2) {
  if (!pos) return false;
  _threatProj.copy(pos).project(camera);
  return _threatProj.z > -1 && _threatProj.z < 1 &&
    Math.abs(_threatProj.x) <= 1 + margin && Math.abs(_threatProj.y) <= 1 + margin;
}
function stormFlash(intensity = 1) {
  stormFlashes++;
  lastFlashAt = elapsed; lastFlashIntensity = intensity;
  tryFx("lightningFlash", intensity);
}
function onHazardHit(p) {
  stormHits++;
  lastHazard = { kind: "hit", x: p.x, y: p.y, z: p.z, at: elapsed };
  _hazPoint.set(p.x, p.y, p.z);
  score = Math.max(0, score - STORM_HIT_PENALTY);
  resetCombo();
  _normal.set(hero.position.x - p.x, hero.position.y - p.y + 0.75, hero.position.z - p.z);
  if (_normal.lengthSq() < 1e-4) _normal.set(0, 1, 0);
  _normal.normalize();
  hero.velocity.addScaledVector(_normal, 17);
  hero.velocity.y += 4;
  addShake(0.6);
  try { fx.shockwave?.(_hazPoint, 0xcfe8ff); } catch {}
  try { fx.kick?.(0.7); } catch {}
  try { fx.burst?.(_hazPoint, 0xe0eaff, 26, 13); } catch {}
  stormFlash(1.4);
  popup(`STRUCK −${STORM_HIT_PENALTY}`, _hazPoint, "bad");
  if (typeof sound?.thunder === "function") sfx("thunder"); else sfx("smash");
}
function onHazardNear(p) {
  stormNears++;
  lastHazard = { kind: "near", x: p.x, y: p.y, z: p.z, at: elapsed };
  score += STORM_NEAR_BONUS;
  addShake(0.12);
  _hazPoint.set(p.x, p.y, p.z);
  try { fx.shockwave?.(_hazPoint, 0xfff2a8); } catch {}
  try { fx.kick?.(0.15); } catch {}
  popup(`NEAR BOLT +${STORM_NEAR_BONUS}`, _hazPoint, "great");
  if (typeof sound?.nearMiss === "function") sfx("nearMiss"); else sfx("pickup", combo);
}
function updateHazards() {
  if (!bossEngaged || state !== "playing") return;
  const hazards = world?.hazards || [];
  for (const h of hazards) {
    if (!h) continue;
    if (Number.isFinite(h.ttl) && h.ttl <= 0) continue;
    if (!hazardXYZ(h, _hazP)) continue;
    const p = _hazP;
    const strikeKey = hazardKey(h, p);
    if (!seenHazardIds.has(strikeKey)) {
      seenHazardIds.add(strikeKey);
      const strikeDist = Math.hypot(hero.position.x - p.x, hero.position.y - p.y, hero.position.z - p.z);
      stormFlash(THREE.MathUtils.clamp(1.3 - strikeDist / 90, 0.35, 1.3));
    }
    const radius = Number.isFinite(h.radius) && h.radius > 0 ? h.radius : STORM_HIT_RADIUS;
    const dist = Math.hypot(hero.position.x - p.x, hero.position.y - p.y, hero.position.z - p.z);
    if (dist <= radius) {
      if (hazardHitKeys.has(strikeKey)) continue;
      if (h.armed === false || !threatOnScreen(p)) {
        if (!hazardBlockedKeys.has(strikeKey)) {
          hazardBlockedKeys.add(strikeKey); stormBlocked++;
          if (h.armed === false) stormBlockedUnarmed++; else stormBlockedOffscreen++;
        }
        continue;
      }
      hazardHitKeys.add(strikeKey);
      onHazardHit(p);
    } else if (dist < radius * 2) {
      if (hazardNearKeys.has(strikeKey) || h.armed === false || !threatOnScreen(p)) continue;
      hazardNearKeys.add(strikeKey);
      onHazardNear(p);
    }
  }
}

/* ---------------- Pursuit drones ---------------- */
const PURSUER_WARN_DIST = 13;
const PURSUER_HIT_PAD = 0.6;
const PURSUER_DODGE_DIST = 2.5;
const PURSUER_DODGE_SPEED = 20;
const PURSUER_HIT_PENALTY = 50;
const PURSUER_TELEGRAPH_GRACE = 0.35;
let pursuerWarns = 0, pursuerHits = 0, pursuerDodges = 0, pursuerBlocked = 0, pursuerBlockedGrace = 0, pursuerBlockedOffscreen = 0;
let pursuerHitCd = 0, pursuerWarnCd = 0, pursuerWarnTimer = 0;
let pursuerLastHit = null;
const pursuerWarnedAt = new Map();
const pursuerDodgeIds = new Set();
const pursuerSeenAt = new Map();
const pursuerBlockedIds = new Set();
const _pur = new THREE.Vector3();

function onPursuerWarning() {
  pursuerWarns++;
  if (els.pursuerWarning) {
    els.pursuerWarning.classList.remove("on");
    void els.pursuerWarning.offsetWidth;
    els.pursuerWarning.classList.add("on");
    clearTimeout(pursuerWarnTimer);
    pursuerWarnTimer = setTimeout(() => els.pursuerWarning?.classList.remove("on"), 520);
  }
  if (typeof sound?.nearMiss === "function") sfx("nearMiss"); else sfx("ui");
}
function onPursuerHit(rec) {
  pursuerHits++;
  score = Math.max(0, score - PURSUER_HIT_PENALTY);
  resetCombo();
  _pur.copy(hero.position).sub(rec.pos);
  if (_pur.lengthSq() < 1e-4) _pur.set(0, 1, 0);
  _pur.normalize();
  hero.velocity.addScaledVector(_pur, 17);
  hero.velocity.y += 4;
  addShake(0.6);
  try { fx.kick?.(0.6); } catch {}
  try { fx.burst?.(rec.pos, 0xff8f8f, 22, 10); } catch {}
  popup(`DRONE HIT −${PURSUER_HIT_PENALTY}`, rec.pos, "bad");
  sfx("smash");
}
function onPursuerDodge(rec) {
  pursuerDodges++;
  stats.dodges++;
  scoreHit(100, rec.pos, 0xa5f3fc, "DODGE", 14, 8, false);
  sfx("nearMiss");
}
function updatePursuers(dt) {
  if (state !== "playing") return;
  if (pursuerHitCd > 0) pursuerHitCd = Math.max(0, pursuerHitCd - dt);
  if (pursuerWarnCd > 0) pursuerWarnCd = Math.max(0, pursuerWarnCd - dt);
  const list = world?.pursuers || [];
  const speed = hero.velocity.length();
  for (const rec of list) {
    if (!rec || !rec.pos) continue;
    const radius = Number.isFinite(rec.radius) && rec.radius > 0 ? rec.radius : 0.95;
    const dist = rec.pos.distanceTo(hero.position);
    const id = rec.id;
    if (dist < PURSUER_WARN_DIST) {
      if (!pursuerSeenAt.has(id)) pursuerSeenAt.set(id, elapsed);
      if (pursuerWarnCd <= 0) {
        const last = pursuerWarnedAt.get(id);
        if (last === undefined || elapsed - last >= 3) {
          pursuerWarnedAt.set(id, elapsed);
          pursuerWarnCd = 1.1;
          onPursuerWarning();
        }
      }
    }
    if (dist <= radius + PURSUER_HIT_PAD) {
      const seenAt = pursuerSeenAt.get(id);
      const age = seenAt === undefined ? 0 : elapsed - seenAt;
      if (age < PURSUER_TELEGRAPH_GRACE || !threatOnScreen(rec.pos)) {
        if (!pursuerBlockedIds.has(id)) {
          pursuerBlockedIds.add(id); pursuerBlocked++;
          if (age < PURSUER_TELEGRAPH_GRACE) pursuerBlockedGrace++; else pursuerBlockedOffscreen++;
        }
        continue;
      }
      if (pursuerHitCd <= 0) {
        onPursuerHit(rec);
        pursuerHitCd = 1.2;
        pursuerLastHit = { at: elapsed, age: Math.round(age * 100) / 100, dist: Math.round(dist * 100) / 100, onscreen: true };
      }
      continue;
    }
    if (dist < PURSUER_DODGE_DIST && speed > PURSUER_DODGE_SPEED && !pursuerDodgeIds.has(id)) {
      pursuerDodgeIds.add(id);
      onPursuerDodge(rec);
    }
  }
}

// Rain splashes while flying the east storm band.
const RAIN_SPLASH_GAP = 0.12;
const _rainP = new THREE.Vector3();
let rainSplashAcc = 0;
function updateRainSplashes(dt) {
  if (state !== "playing" || hero.position.x < 74) { rainSplashAcc = 0; return; }
  rainSplashAcc += dt;
  if (rainSplashAcc < RAIN_SPLASH_GAP) return;
  rainSplashAcc = 0;
  _rainP.set(hero.position.x + (Math.random() - 0.5) * 14, 0.2, hero.position.z + (Math.random() - 0.5) * 14);
  tryFx("rainSplash", _rainP, 4);
}

const _idleInput = { ix: 0, iy: 0, boost: false, brake: false, dash: false };

/* ---------------- Storm Warden boss fight ---------------- */
const BOSS_STRIKE_PAD = 2.5;
const BOSS_HIT_PUNCH = 0.035;
const BOSS_HIT_DIVE = 0.06;
const BOSS_HIT_IFRAMES = 0.25;
const BOSS_SLAM_IFRAMES = 1.0;
const BOSS_SLAM_PENALTY = 150;
const BOSS_BANNER_MS = 1700;
const BOSS_VICTORY_MS = 3400;
const STRIKE_CYCLE = ["punch", "kick", "dive"];

let strikeQueued = false, strikeCycle = 0, strikeKind = null, strikeHitDone = true;
let bossEngaged = false, bossDefeated = false;
let bossHits = 0, bossSlamsInside = 0, bossSlamsOutside = 0, bossPhaseEvents = 0, bossSlamBlocked = 0;
let heroInvulnT = 0, phaseGradeKick = 0, lastBossIntensity = 0;
let bossFill01 = -1, bossPipsShown = 0, bossWarningOn = false;
let bossBannerTimer = 0, bossVictoryTimer = 0;
const bossWiring = {
  strikes: 0, hits: 0, charge: 0, slamFx: 0, phaseShift: 0, defeat: 0,
  thunder: 0, hitTick: 0, intensityOn: 0, intensityOff: 0, lightning: 0,
};
const _bossContact = new THREE.Vector3();
const _bossDelta = new THREE.Vector3();

function bossApi() { return world && world.boss ? world.boss : null; }
function bossDistance() {
  const b = bossApi();
  return b ? hero.position.distanceTo(b.pos) : Infinity;
}
function setBossIntensity(v) {
  const level = v > 0 ? 1 : 0;
  if (level === lastBossIntensity) return;
  lastBossIntensity = level;
  if (trySound("setBossIntensity", level)) bossWiring[level ? "intensityOn" : "intensityOff"]++;
}
function bossEngage(eng) {
  if (bossEngaged === eng) return;
  bossEngaged = eng;
  els.bossHud?.toggleAttribute("hidden", !eng);
  if (!eng) {
    els.bossWarning?.classList.remove("on");
    bossWarningOn = false;
    setBossIntensity(0);
    bossFill01 = -1; bossPipsShown = 0;
    return;
  }
  bossFill01 = -1; bossPipsShown = 0;
  setBossIntensity(1);
  logPacingEvent("bossEngage");
  if (trySound("thunderSting")) bossWiring.thunder++;
  const b = bossApi();
  if (b) { try { fx.bossCharge?.(b.pos, 0.7); bossWiring.charge++; } catch {} }
}
function doStrike(kind) {
  if (typeof hero?.playStrike !== "function") return false;
  const k = STRIKE_CYCLE.includes(kind) ? kind : STRIKE_CYCLE[strikeCycle % STRIKE_CYCLE.length];
  if (!hero.playStrike(k)) return false;
  strikeCycle = (STRIKE_CYCLE.indexOf(k) + 1) % STRIKE_CYCLE.length;
  strikeKind = k;
  strikeHitDone = false;
  bossWiring.strikes++;
  return true;
}
function bossContactPoint(out) {
  const b = bossApi();
  if (!b) return out.copy(hero.position);
  _bossDelta.copy(hero.position).sub(b.pos);
  const d = _bossDelta.length() || 1;
  return out.copy(b.pos).addScaledVector(_bossDelta, Math.min(1, (b.radius || 8) / d));
}
function checkBossStrike() {
  if (!bossEngaged || bossDefeated || strikeHitDone || !hero.strikeContact) return;
  const b = bossApi();
  if (!b) return;
  if (bossDistance() > (b.radius || 8) + BOSS_STRIKE_PAD) return;
  strikeHitDone = true;
  const dmg = strikeKind === "dive" ? BOSS_HIT_DIVE : BOSS_HIT_PUNCH;
  b.hp01 = Math.max(0, (Number.isFinite(b.hp01) ? b.hp01 : 1) - dmg);
  bossHits++;
  stats.bossHits++;
  bossWiring.hits++;
  heroInvulnT = Math.max(heroInvulnT, BOSS_HIT_IFRAMES);
  if (trySound("bossHitTick", Math.min(16, bossHits))) bossWiring.hitTick++;
  bossContactPoint(_bossContact);
  try { fx.bossCharge?.(b.pos, 0.95); bossWiring.charge++; } catch {}
  try { fx.burst?.(_bossContact, 0xbfe6ff, 20, 12); } catch {}
  try { fx.kick?.(0.2); } catch {}
  try { hero.hitstop?.(60); } catch {}
  scoreHit(SCORE.bossStrike, _bossContact, 0xbfe6ff, "STRIKE", 18, 10, false);
  if (b.hp01 <= 0) winBoss();
}
function onBossSlam(rec) {
  if (!bossEngaged || bossDefeated || !rec || !rec.pos || state !== "playing") return;
  const radius = Number.isFinite(rec.radius) && rec.radius > 0 ? rec.radius : 8;
  const dist = Math.hypot(hero.position.x - rec.pos.x, hero.position.z - rec.pos.z);
  if (!threatOnScreen(rec.pos)) { bossSlamBlocked++; return; }
  try { fx.bossSlam?.(rec.pos, radius); bossWiring.slamFx++; } catch {}
  if (dist <= radius) {
    if (heroInvulnT > 0) return;
    bossSlamsInside++;
    score = Math.max(0, score - BOSS_SLAM_PENALTY);
    resetCombo();
    _bossDelta.set(hero.position.x - rec.pos.x, 0.7, hero.position.z - rec.pos.z);
    if (_bossDelta.lengthSq() < 1e-4) _bossDelta.set(0, 1, 0);
    _bossDelta.normalize();
    hero.velocity.addScaledVector(_bossDelta, 15);
    hero.velocity.y += 3;
    heroInvulnT = BOSS_SLAM_IFRAMES;
    addShake(0.8);
    try { fx.kick?.(0.7); } catch {}
    if (tryFx("lightningFlash", 1.2)) bossWiring.lightning++;
    try { hero.hitstop?.(80); } catch {}
    popup(`SLAM −${BOSS_SLAM_PENALTY}`, rec.pos, "bad");
    if (trySound("thunderSting")) bossWiring.thunder++;
    else sfx("smash");
  } else {
    bossSlamsOutside++;
    scoreHit(SCORE.bossDodge, rec.pos, 0xa5f3fc, "DODGE", 14, 8, false);
    sfx("nearMiss");
  }
}
function showBossBanner(text) {
  if (!els.bossBanner) return;
  els.bossBanner.textContent = text;
  els.bossBanner.hidden = false;
  els.bossBanner.classList.remove("on");
  void els.bossBanner.offsetWidth;
  els.bossBanner.classList.add("on");
  clearTimeout(bossBannerTimer);
  bossBannerTimer = setTimeout(() => {
    els.bossBanner?.classList.remove("on");
    if (els.bossBanner) els.bossBanner.hidden = true;
  }, BOSS_BANNER_MS);
}
function onBossPhase(data) {
  const b = data || bossApi();
  if (!b || bossDefeated || state !== "playing") return;
  bossPhaseEvents++;
  const phase = Math.max(1, Math.min(3, b.phase | 0));
  const onGrade = (k) => {
    const kk = THREE.MathUtils.clamp(Number(k) || 0, 0, 1.5) * (applied.reducedMotion ? 0.3 : 1);
    phaseGradeKick = Math.max(phaseGradeKick, kk);
  };
  try { fx.bossPhaseShift?.(b.pos, phase, onGrade); bossWiring.phaseShift++; } catch {}
  if (trySound("thunderSting")) bossWiring.thunder++;
  try { fx.bossCharge?.(b.pos, 1); bossWiring.charge++; } catch {}
  addShake(0.3);
  showBossBanner(`PHASE ${phase}`);
}
function showBossVictory() {
  if (!els.bossVictory) return;
  els.bossVictory.hidden = false;
  els.bossVictory.classList.remove("on");
  void els.bossVictory.offsetWidth;
  els.bossVictory.classList.add("on");
  clearTimeout(bossVictoryTimer);
  bossVictoryTimer = setTimeout(() => {
    els.bossVictory?.classList.remove("on");
    if (els.bossVictory) els.bossVictory.hidden = true;
    try { if (hero._victoryOn) hero._victoryOn = false; } catch {}
  }, BOSS_VICTORY_MS);
}
function winBoss() {
  if (bossDefeated) return;
  bossDefeated = true;
  logPacingEvent("bossWin");
  const b = bossApi();
  if (b) {
    b.hp01 = 0;
    b.phase = 3;
    b.active = false;
    try { fx.bossDefeat?.(b.pos); bossWiring.defeat++; } catch {}
  }
  bossEngage(false);
  setBossIntensity(0);
  score += SCORE.bossWin;
  try { hero.playVictory?.(); } catch {}
  sfx("pickup", 9);
  if (trySound("thunderSting")) bossWiring.thunder++;
  showBossVictory();
}
function updateBossTelegraphHud() {
  if (!els.bossWarning) return;
  const b = bossApi();
  const list = bossEngaged && b ? b.telegraphs : null;
  const n = list ? list.length : 0;
  const on = n > 0;
  if (on !== bossWarningOn) { bossWarningOn = on; els.bossWarning.classList.toggle("on", on); }
  if (!on) { els.bossWarning.style.setProperty("--danger", "0"); return; }
  let minTtl = Infinity;
  for (const rec of list) { const ttl = Math.max(0, rec?.ttl || 0); if (ttl < minTtl) minTtl = ttl; }
  const danger = THREE.MathUtils.clamp(1 - minTtl / 1.4, 0, 1);
  els.bossWarning.style.setProperty("--danger", danger.toFixed(2));
  if (els.bossWarningFill) els.bossWarningFill.style.transform = `scaleX(${danger.toFixed(2)})`;
  if (els.bossWarningCount) {
    const txt = n > 1 ? `${n} SLAMS` : "SLAM";
    if (els.bossWarningCount.textContent !== txt) els.bossWarningCount.textContent = txt;
  }
}
function updateBoss(dt) {
  const b = bossApi();
  if (!b) return;
  if (bossDefeated) b.active = false;
  if (heroInvulnT > 0) heroInvulnT = Math.max(0, heroInvulnT - dt);
  const gateOpen = !!(world?.pacing && world.pacing.bossGate);
  const engaged = !bossDefeated && (!!b.active || (gateOpen && bossDistance() < 90));
  bossEngage(engaged);
  if (!bossDefeated && Number.isFinite(b.hp01) && b.hp01 <= 0) { winBoss(); return; }
  checkBossStrike();
  updateBossTelegraphHud();
}
function updateBossHud() {
  if (!els.bossHud || !bossEngaged) return;
  const b = bossApi();
  if (!b) return;
  const hp = THREE.MathUtils.clamp(Number.isFinite(b.hp01) ? b.hp01 : 1, 0, 1);
  const fill = Math.round(hp * 200) / 200;
  if (fill !== bossFill01) {
    bossFill01 = fill;
    if (els.bossFill) els.bossFill.style.transform = `scaleX(${fill})`;
    els.bossBar?.setAttribute("aria-valuenow", String(Math.round(fill * 100)));
  }
  const phase = Math.max(1, Math.min(3, b.phase | 0));
  if (phase !== bossPipsShown) {
    bossPipsShown = phase;
    if (els.bossPhase) els.bossPhase.textContent = `PHASE ${phase}`;
    const pips = els.bossPips?.children;
    if (pips) for (let i = 0; i < pips.length; i++) pips[i].classList.toggle("on", i < phase);
  }
}
function disarmBoss() {
  bossEngage(false);
  els.bossWarning?.classList.remove("on");
  bossWarningOn = false;
}
function resetBossFight() {
  disarmBoss();
  bossDefeated = false;
  bossHits = 0; bossSlamsInside = 0; bossSlamsOutside = 0; bossPhaseEvents = 0; bossSlamBlocked = 0;
  heroInvulnT = 0; phaseGradeKick = 0;
  strikeQueued = false; strikeCycle = 0; strikeKind = null; strikeHitDone = true;
  bossFill01 = -1; bossPipsShown = 0;
  clearTimeout(bossBannerTimer); clearTimeout(bossVictoryTimer);
  els.bossBanner?.classList.remove("on"); if (els.bossBanner) els.bossBanner.hidden = true;
  els.bossVictory?.classList.remove("on"); if (els.bossVictory) els.bossVictory.hidden = true;
  els.bossHud?.setAttribute("hidden", "");
  if (els.bossWarning) els.bossWarning.style.setProperty("--danger", "0");
  for (const k of Object.keys(bossWiring)) bossWiring[k] = 0;
  lastBossIntensity = 0;
  trySound("setBossIntensity", 0);
}
function onBossEvent(kind, data) {
  if (kind === "slam") onBossSlam(data);
  else if (kind === "phase") onBossPhase(data);
}

/* ---------------- Settings ---------------- */
const applied = { sensitivity: 1, invertY: false, reducedMotion: false, colorblind: "off", fov: 62, highContrast: false, assist: "LIGHT" };
let baseFov = 62;
let lastPaletteMode = null;
const settingsInputs = {};
let settingsOpen = false;
const osPrefersReducedMotion = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } })();
const HUD_ACCENT_VARS = ["--sb-accent", "--sb-accent-2", "--sb-accent-3", "--sb-accent-gold"];
const HUD_ACCENT_DEFAULTS = ["#a5d8ff", "#22d3ee", "#a5f3fc", "#ffd84d"];

function applyColorblind(cbMode) {
  if (cbMode === lastPaletteMode) return;
  lastPaletteMode = cbMode;
  let pal = null;
  try { pal = paletteFor(cbMode); } catch { pal = null; }
  if (!pal || !pal.length) return;
  try {
    let core = 0, district = 0, storm = 0;
    for (const r of world.rings || []) {
      const mat = r?.mesh?.material;
      if (!mat || !mat.color) continue;
      let slot;
      if (r.storm) slot = 4 + (storm++ % 2);
      else if (r.district) slot = 2 + (district++ % 2);
      else slot = core++ % 2;
      const hex = pal[slot % pal.length];
      mat.color.set(hex);
      if (mat.emissive) mat.emissive.set(hex).multiplyScalar(0.55);
    }
  } catch {}
  try {
    const root = document.documentElement.style;
    const vals = cbMode === "off" ? HUD_ACCENT_DEFAULTS : [pal[0], pal[1], pal[2], pal[2]];
    HUD_ACCENT_VARS.forEach((v, i) => root.setProperty(v, vals[i] || HUD_ACCENT_DEFAULTS[i]));
    document.body.dataset.colorblind = cbMode;
  } catch {}
}
function applySettings(keys = null) {
  const changed = (k) => !keys || keys.includes(k);
  if (changed("sensitivity")) applied.sensitivity = getSetting(meta, "sensitivity");
  if (changed("invertY")) applied.invertY = getSetting(meta, "invertY");
  if (changed("assist")) {
    applied.assist = getSetting(meta, "assist");
    assistBase = ASSIST_LEVELS.includes(applied.assist) ? applied.assist : "LIGHT";
    assistPityRings = 0; assistMissStreak = 0;
  }
  if (changed("reducedMotion")) {
    const on = getSetting(meta, "reducedMotion") || osPrefersReducedMotion;
    applied.reducedMotion = on;
    try { document.body.classList.toggle("reduce-motion", on); } catch {}
    try { fx.reducedMotion = on; } catch {}
    try { post?.setReducedMotion(on); } catch {}
  }
  if (changed("fov")) {
    applied.fov = getSetting(meta, "fov");
    baseFov = applied.fov;
    if (state !== "playing") { camera.fov = baseFov; camera.updateProjectionMatrix(); }
  }
  if (changed("highContrast")) {
    applied.highContrast = getSetting(meta, "highContrast");
    try { document.body.classList.toggle("high-contrast", applied.highContrast); } catch {}
  }
  if (changed("colorblind")) {
    applied.colorblind = getSetting(meta, "colorblind");
    applyColorblind(applied.colorblind);
  }
  if (changed("muted")) setMuted(meta.muted, false);
}
function fmtSetting(key, v) {
  const spec = SETTINGS[key];
  if (!spec) return String(v);
  if (spec.type === "number") return Number.isInteger(spec.step) ? String(Math.round(v)) : Number(v).toFixed(2);
  return String(v);
}
function updateSetting(key, value) {
  const v = setSetting(meta, key, value);
  saveMeta(meta);
  applySettings([key]);
  return v;
}
function buildSettingsUI() {
  const box = els.settingsFields;
  if (!box) return;
  box.replaceChildren();
  for (const key of SETTING_KEYS) {
    const spec = SETTINGS[key];
    if (!spec) continue;
    const row = document.createElement("div");
    row.className = `settings-row settings-${spec.type}`;
    const label = document.createElement("label");
    label.textContent = spec.label;
    label.htmlFor = `set-${key}`;
    if (spec.type === "number") {
      const input = document.createElement("input");
      input.type = "range"; input.id = `set-${key}`;
      input.min = spec.min; input.max = spec.max; input.step = spec.step;
      const out = document.createElement("output");
      input.addEventListener("input", () => {
        out.textContent = fmtSetting(key, Number(input.value));
        updateSetting(key, Number(input.value));
      });
      settingsInputs[key] = input;
      row.append(label, out, input);
    } else if (spec.type === "boolean") {
      const input = document.createElement("input");
      input.type = "checkbox"; input.id = `set-${key}`;
      input.addEventListener("change", () => updateSetting(key, input.checked));
      settingsInputs[key] = input;
      label.prepend(input);
      row.append(label);
    } else {
      const sel = document.createElement("select");
      sel.id = `set-${key}`;
      for (const v of spec.values || []) {
        const o = document.createElement("option");
        o.value = v; o.textContent = v;
        sel.append(o);
      }
      sel.addEventListener("change", () => updateSetting(key, sel.value));
      settingsInputs[key] = sel;
      row.append(label, sel);
    }
    box.append(row);
  }
  const mrow = document.createElement("div");
  mrow.className = "settings-row settings-boolean";
  const ml = document.createElement("label");
  ml.htmlFor = "set-muted";
  const mi = document.createElement("input");
  mi.type = "checkbox"; mi.id = "set-muted";
  mi.addEventListener("change", () => { sound.resume(); setMuted(mi.checked); });
  settingsInputs.muted = mi;
  ml.append(mi, document.createTextNode("Mute sound"));
  mrow.append(ml);
  box.append(mrow);
}
function syncSettingsUI() {
  for (const key of SETTING_KEYS) {
    const input = settingsInputs[key];
    if (!input) continue;
    const v = getSetting(meta, key);
    if (input.type === "checkbox") input.checked = !!v;
    else input.value = String(v);
    const out = input.closest(".settings-row")?.querySelector("output");
    if (out) out.textContent = fmtSetting(key, v);
  }
  if (settingsInputs.muted) settingsInputs.muted.checked = !!meta.muted;
}
function openSettings() {
  syncSettingsUI();
  settingsOpen = true;
  els.settingsOverlay?.classList.remove("hidden");
  sfx("ui");
}
function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false;
  els.settingsOverlay?.classList.add("hidden");
  sfx("ui");
}
els.settingsBtn?.addEventListener("click", () => { openSettings(); els.settingsBtn.blur?.(); });
els.pauseSettingsBtn?.addEventListener("click", () => { openSettings(); els.pauseSettingsBtn.blur?.(); });
els.settingsCloseBtn?.addEventListener("click", () => { closeSettings(); els.settingsCloseBtn.blur?.(); });

/* ---------------- Atmosphere / storm / grade ---------------- */
let fogNearLive = 80, fogFarLive = 320;
let stormLevel = 0, lastStormSet = -1;
let dashKick = 0, warmGrade = 0;
const _liftBase = new THREE.Color(0.55, 0.72, 1.0).multiplyScalar(typeof defaultGrade.lift === "number" ? defaultGrade.lift : 0.006);
const _liftWarm = new THREE.Color(0.95, 0.62, 0.28).multiplyScalar((typeof defaultGrade.lift === "number" ? defaultGrade.lift : 0.006) + 0.003);
const _liftNow = new THREE.Color();
const _postGrade = { exposure: defaultGrade.exposure, aberration: defaultGrade.aberration, saturation: defaultGrade.saturation, lift: _liftNow };
let lastGradeE = -1, lastGradeA = -1, lastGradeS = -1;

function updateAtmosphere(dt) {
  const atm = world?.atmosphere;
  if (!atm) return;
  const k = 1 - Math.exp(-2.4 * Math.max(0, dt));
  if (atm.fogColor && scene.fog?.color) scene.fog.color.lerp(atm.fogColor, k);
  if (atm.sunColor) sun.color.lerp(atm.sunColor, k);
  if (scene.fog) {
    const dens = Number.isFinite(atm.fogDensity) ? atm.fogDensity : 0.45;
    const nearT = Number.isFinite(atm.fogNear) ? atm.fogNear : 80;
    const farT = (Number.isFinite(atm.fogFar) ? atm.fogFar : 320) * (1 - (dens - 0.45) * 0.5);
    fogNearLive += (nearT - fogNearLive) * k;
    fogFarLive += (Math.max(fogNearLive + 20, farT) - fogFarLive) * k;
    scene.fog.near = fogNearLive;
    scene.fog.far = fogFarLive;
  }
}
function updateStorm(dt) {
  const inBand = hero.position.x > 74;
  const target = pacing.stormFront || inBand ? 1 : 0;
  stormLevel += (target - stormLevel) * (1 - Math.exp(-1.6 * Math.max(0, dt)));
  if (Math.abs(stormLevel - lastStormSet) > 0.001) {
    lastStormSet = stormLevel;
    try { fx.setStorm?.(stormLevel); } catch {}
  }
}
function updateGrade(dt) {
  phaseGradeKick = Math.max(0, phaseGradeKick - dt * 1.7);
  if (!post) return;
  dashKick = Math.max(0, dashKick - dt * 2.6);
  const hot = combo >= 3 && state === "playing";
  warmGrade += ((hot ? 1 : 0) - warmGrade) * (1 - Math.exp(-2.0 * Math.max(0, dt)));
  const kick = applied.reducedMotion ? 0 : dashKick * dashKick;
  _postGrade.exposure = defaultGrade.exposure + kick * 0.35 + phaseGradeKick * 0.18;
  _postGrade.aberration = defaultGrade.aberration + kick * 0.0045 + phaseGradeKick * 0.012;
  _postGrade.saturation = defaultGrade.saturation + warmGrade * 0.05;
  _liftNow.copy(_liftBase).lerp(_liftWarm, warmGrade);
  if (Math.abs(_postGrade.exposure - lastGradeE) < 0.0015 &&
      Math.abs(_postGrade.aberration - lastGradeA) < 0.00015 &&
      Math.abs(_postGrade.saturation - lastGradeS) < 0.0015) return;
  lastGradeE = _postGrade.exposure; lastGradeA = _postGrade.aberration; lastGradeS = _postGrade.saturation;
  try { post.setGrade(_postGrade); } catch {}
}

/* ---------------- Comic post preset ---------------- */
let comicOn = false;
function applyComic(preset) {
  if (typeof post?.setComic !== "function") return false;
  try { post.setComic(preset || null); comicOn = !!preset; return true; } catch { return false; }
}

/* ---------------- HUD: exactly score, timer, boss HP ---------------- */
const hudCache = {};
function setText(el, key, val) { if (!el) return; if (hudCache[key] !== val) { hudCache[key] = val; el.textContent = val; } }
function updateHUD() {
  setText(els.score, "score", score);
  setText(els.timer, "timer", `${Math.ceil(timeLeft)}s`);
  const danger = state === "playing" && timeLeft <= 10;
  if (hudCache.danger !== danger) { hudCache.danger = danger; els.timer?.classList.toggle("danger", danger); }
  updateBossHud();
}

/* ---------------- Online: daily board + ghost ---------------- */
let lastRunScore = 0, lastRunSeconds = 0, lastFlush = null;
let boardEntries = [], boardLoading = false;

function onlineSeed() {
  try { return online ? online.getSeed() : dailySeed(); } catch { return dailySeed(); }
}
function syncPilotNameInput() {
  if (els.pilotName) els.pilotName.value = online?.pilotName || "";
}
function hideGhostMarker() {
  ghostGroup.visible = false;
  lastGhostPose = null;
}
function updateGhostMarker(tSec) {
  if (!online || state !== "playing") { hideGhostMarker(); return; }
  let pose = null;
  try { pose = online.ghostAt(tSec); } catch { pose = null; }
  lastGhostPose = pose;
  if (!pose || pose.done) { hideGhostMarker(); return; }
  ghostGroup.position.set(pose.x, pose.y, pose.z);
  ghostGroup.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
  ghostGroup.visible = true;
}
async function refreshGhost() {
  if (!online) return null;
  try {
    const ghost = await online.fetchGhost();
    ghostLabel = ghost?.name || "";
    return ghost;
  } catch { ghostLabel = ""; return null; }
}
function renderLeaderboard(res, runScore) {
  const entries = Array.isArray(res?.entries) ? res.entries : [];
  boardEntries = entries;
  if (els.boardSeed) els.boardSeed.textContent = `seed ${res?.seed ?? onlineSeed()}`;
  if (els.board) {
    els.board.replaceChildren();
    const me = (online?.pilotName || "").toLowerCase();
    for (const e of entries.slice(0, 5)) {
      const li = document.createElement("li");
      if (me && e.name.toLowerCase() === me) li.className = "you";
      const rank = document.createElement("span"); rank.className = "b-rank"; rank.textContent = `#${e.rank}`;
      const nm = document.createElement("span"); nm.className = "b-name"; nm.textContent = e.name;
      const sc = document.createElement("span"); sc.className = "b-score"; sc.textContent = e.score.toLocaleString();
      li.append(rank, nm, sc);
      els.board.append(li);
    }
  }
  if (els.boardStatus) {
    if (!res?.ok) els.boardStatus.textContent = "Board unavailable right now - your run still counts locally.";
    else if (entries.length === 0) els.boardStatus.textContent = "No scores yet today - be the first!";
    else els.boardStatus.textContent = "";
  }
  if (els.yourRank) {
    const me = (online?.pilotName || "").toLowerCase();
    if (!me) {
      els.yourRank.hidden = false;
      els.yourRank.textContent = "Add a pilot name to claim your rank.";
    } else if (res?.ok) {
      const mine = entries.find((e) => e.name.toLowerCase() === me);
      if (mine) {
        els.yourRank.hidden = false;
        els.yourRank.textContent = `Your rank: #${mine.rank} · ${mine.score.toLocaleString()} pts`;
      } else if (entries.length >= 100) {
        els.yourRank.hidden = false;
        els.yourRank.textContent = "Your rank: outside today's top 100";
      } else {
        const above = entries.filter((e) => e.score > runScore).length;
        els.yourRank.hidden = false;
        els.yourRank.textContent = `Your rank: #${above + 1} · ${runScore.toLocaleString()} pts`;
      }
    } else {
      els.yourRank.hidden = true;
    }
  }
}
async function refreshLeaderboard(runScore = lastRunScore) {
  if (!online) {
    renderLeaderboard({ ok: false, entries: [], seed: onlineSeed() }, runScore);
    return null;
  }
  if (els.boardStatus) els.boardStatus.textContent = "Loading today's board…";
  boardLoading = true;
  let res = null;
  try { res = await online.fetchLeaderboard({ limit: 100 }); } catch { res = null; }
  boardLoading = false;
  renderLeaderboard(res, runScore);
  return res;
}
async function settleOnlineRun(runScore, runSeconds) {
  if (!online) return;
  try { lastFlush = await online.flushRun({ score: runScore, seconds: runSeconds }); }
  catch { lastFlush = null; }
  await refreshLeaderboard(runScore);
}
async function savePilotNameAndSubmit() {
  if (!online) {
    if (els.nameStatus) els.nameStatus.textContent = "Online unavailable - scores stay on this device.";
    return;
  }
  const cleaned = online.setPilotName(els.pilotName?.value || "");
  if (els.pilotName) els.pilotName.value = cleaned;
  if (!cleaned) {
    if (els.nameStatus) els.nameStatus.textContent = "Add a name to share your score.";
    return;
  }
  if (els.nameStatus) els.nameStatus.textContent = `Flying as ${cleaned}.`;
  if (state !== "over") return;
  try {
    const res = await online.submitRun({ score: lastRunScore, seconds: lastRunSeconds });
    if (res?.ok && els.nameStatus) {
      els.nameStatus.textContent = res.skipped ? `Saved as ${cleaned} - best already recorded.` : `Score posted as ${cleaned}!`;
    } else if (res && !res.ok && res.reason !== "offline" && els.nameStatus) {
      els.nameStatus.textContent = res.message || "Score not recorded.";
    }
  } catch {}
  await refreshLeaderboard(lastRunScore);
}
els.saveNameBtn?.addEventListener("click", () => { savePilotNameAndSubmit(); els.saveNameBtn.blur?.(); });
els.pilotName?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); savePilotNameAndSubmit(); els.pilotName.blur?.(); }
});
syncPilotNameInput();

/* ---------------- Run lifecycle ---------------- */
function resetRun() {
  world.reset(dailySeed());
  for (const list of [world.rings, world.smashables, world.drones]) for (const it of list || []) delete it._scored;
  hero.reset(new THREE.Vector3(0, 14, 10));
  resetBossFight();
  score = 0; timeLeft = RUN_SECONDS;
  stats.rings = stats.smashes = stats.rescues = stats.nearMiss = stats.dodges = stats.bossHits = 0;
  resetCombo();
  shake = 0; fovKick = 0; bank = 0;
  camYawOffset = 0; camPitchOffset = 0; camPathDelta = 0; camPush = 0; fovImpact = 0;
  elapsed = 0; lastNearMiss = -1;
  qaClockRate = 1;
  resetPacing();
  applyUpgrades();
  stormHits = 0; stormNears = 0; stormFlashes = 0; stormBlocked = 0; stormBlockedUnarmed = 0; stormBlockedOffscreen = 0; lastHazard = null;
  hazardHitKeys.clear(); hazardNearKeys.clear(); hazardBlockedKeys.clear();
  pursuerWarns = 0; pursuerHits = 0; pursuerDodges = 0; pursuerBlocked = 0; pursuerBlockedGrace = 0; pursuerBlockedOffscreen = 0;
  pursuerHitCd = 0; pursuerWarnCd = 0; rainSplashAcc = 0;
  pursuerLastHit = null;
  pursuerWarnedAt.clear(); pursuerDodgeIds.clear(); pursuerSeenAt.clear(); pursuerBlockedIds.clear(); seenHazardIds.clear();
  lastFlashAt = -1; lastFlashIntensity = 0;
  clearTimeout(pursuerWarnTimer);
  els.pursuerWarning?.classList.remove("on");
  resetRingJudge();
  aimAtFirstRing();
  snapCamera();
}
// Arcade onboarding: start the run pointed at ring 1 so the first reward lands
// well inside 3 seconds even with no input (auto-cruise flies the line).
function aimAtFirstRing() {
  const r = world.rings?.[0];
  const p = itemPos(r);
  if (!p) return;
  _qaDir.copy(p).sub(hero.position);
  if (_qaDir.lengthSq() < 1e-4) return;
  _qaDir.normalize();
  hero.forward.copy(_qaDir);
  hero._yaw = Math.atan2(-_qaDir.x, -_qaDir.z);
  hero._pitch = Math.asin(THREE.MathUtils.clamp(_qaDir.y, -1, 1));
  hero._yawRate = 0;
  _prevHeroPos.copy(hero.position);
}
function clearTransientInput() {
  keys.clear();
  steer.mx = 0; steer.my = 0; steer.mz = 0;
  ixSm = 0; iySm = 0;
  dashQueued = false;
  strikeQueued = false;
  camYawOffset = 0; camPitchOffset = 0; camDragId = null; camStickHeld = false;
  touch.active = false; touch.id = null; touch.mx = 0; touch.my = 0; touch.brake = false; touch.boost = false;
  els.stick?.classList.remove("on");
  els.dashBtn?.classList.remove("pressed");
  els.brakeBtn?.classList.remove("pressed");
  els.boostBtn?.classList.remove("pressed");
  els.strikeBtn?.classList.remove("pressed");
}
function startRun() {
  if (settingsOpen) closeSettings();
  sfx("resume"); sound.resume();
  clearTransientInput();
  resetRun();
  try { online?.beginRun(); } catch {}
  hideGhostMarker();
  void refreshGhost();
  if (els.onlinePanel) els.onlinePanel.hidden = true;
  setState("playing");
  els.overlay.classList.add("hidden");
  els.pauseOverlay.classList.add("hidden");
  els.playBtn.blur?.();
  popup("GO!", null, "great");
}
function endRun() {
  if (state !== "playing") return;
  lastRunScore = score; lastRunSeconds = elapsed;
  logPacingEvent("runEnd");
  clearTransientInput();
  trySound("setFlowTier", 0);
  disarmBoss();
  const prevBest = Number(meta.best) || 0;
  try { addScore(meta, score, new Date().toISOString().slice(0, 10)); } catch { addScore(meta, score); }
  if (score > prevBest) meta.best = score;
  saveMeta(meta);
  try { hero.playVictory?.(); } catch {}
  clearTimeout(pursuerWarnTimer);
  els.pursuerWarning?.classList.remove("on");
  setState("over");
  els.overlayTitle.textContent = "TIME UP";
  els.overlayText.textContent = "";
  if (els.results) els.results.hidden = false;
  els.playBtn.textContent = "AGAIN";
  els.toMenuBtn.hidden = false;
  hideGhostMarker();
  if (els.onlinePanel) els.onlinePanel.hidden = true;
  syncPilotNameInput();
  if (els.board) els.board.replaceChildren();
  if (els.yourRank) els.yourRank.hidden = true;
  void settleOnlineRun(lastRunScore, lastRunSeconds);
  renderResults(prevBest);
  els.overlay.classList.remove("hidden");
  sfx("gameOver");
}
function renderResults(prevBest) {
  if (els.resScore) els.resScore.textContent = score.toLocaleString();
  if (els.resBest) {
    const newBest = score > prevBest;
    els.resBest.textContent = `BEST ${Math.max(prevBest, score).toLocaleString()}${newBest ? " · NEW" : ""}`;
    els.resBest.classList.toggle("new", newBest);
  }
}
function pauseGame() {
  if (state !== "playing") return;
  clearTransientInput();
  setState("paused");
  els.pauseOverlay.classList.remove("hidden");
  els.resumeBtn.blur?.();
}
function resumeGame() {
  if (state !== "paused") return;
  sound.resume();
  setState("playing");
  els.pauseOverlay.classList.add("hidden");
  clock.update();
}
function togglePause() {
  if (state === "playing") pauseGame();
  else if (state === "paused") resumeGame();
}
function goMenu() {
  clearTransientInput();
  resetRun();
  setState("menu");
  els.pauseOverlay.classList.add("hidden");
  els.overlayTitle.textContent = "Fly, hero.";
  els.overlayText.textContent = "Thread the rings. Smash the city. Take the Warden down.";
  if (els.results) els.results.hidden = true;
  if (els.onlinePanel) els.onlinePanel.hidden = false;
  hideGhostMarker();
  els.playBtn.textContent = "TAKE OFF";
  els.toMenuBtn.hidden = true;
  els.overlay.classList.remove("hidden");
  void refreshLeaderboard(lastRunScore);
}

els.playBtn.addEventListener("click", () => { sfx("ui"); startRun(); });
els.toMenuBtn.addEventListener("click", () => { sfx("ui"); goMenu(); });
els.resumeBtn.addEventListener("click", () => { sfx("ui"); resumeGame(); });
els.pauseRestartBtn.addEventListener("click", () => { sfx("ui"); startRun(); });
els.pauseMenuBtn.addEventListener("click", () => { sfx("ui"); goMenu(); });
els.pauseFab?.addEventListener("click", () => { sfx("ui"); togglePause(); els.pauseFab.blur?.(); });

function setMuted(muted, persist = true) {
  meta.muted = !!muted;
  try { sound.setMuted(meta.muted); } catch {}
  if (persist) saveMeta(meta);
  if (settingsInputs.muted) settingsInputs.muted.checked = meta.muted;
}
function toggleMute() {
  sound.resume();
  setMuted(!meta.muted);
}
for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => sound.resume(), { capture: true });

/* ---------------- Pickups: magnet pull (rings are captured by sweep) ---------------- */
const PICKUP_R = 2.8;
function checkPickups(dt) {
  for (const r of world.rings || []) {
    if (r.taken) continue;
    const p = syncItem(r);
    if (!p) continue;
    const d = p.distanceTo(hero.position);
    if (magnetRadius > 0 && d < magnetRadius && d > 0.01) {
      _normal.copy(hero.position).sub(p).normalize();
      p.addScaledVector(_normal, (10 + magnetLevel() * 4) * dt);
      syncItem(r);
    }
  }
  for (const d of world.drones || []) {
    const st = typeof d.state === "string" ? d.state.toLowerCase() : "";
    if (d.taken || /rescu|saved|done|complete/.test(st)) continue;
    const p = syncItem(d);
    if (!p) continue;
    const dist = p.distanceTo(hero.position);
    if (dist < PICKUP_R) { world.onRescue(d); continue; }
    if (magnetRadius > 0 && dist < magnetRadius && dist > 0.01) {
      _normal.copy(hero.position).sub(p).normalize();
      p.addScaledVector(_normal, (8 + magnetLevel() * 3) * dt);
      syncItem(d);
    }
  }
}

/* ---------------- Render + run loop ---------------- */
const clock = new THREE.Timer();
let qaFrozen = false;
function resize() {
  const w = innerWidth, h = innerHeight;
  applyPixelRatio();
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  try { post?.resize(w, h); } catch {}
}
addEventListener("resize", resize);
addEventListener("orientationchange", resize);
try { visualViewport?.addEventListener("resize", resize); } catch {}
resize();

function renderFrame(dt = 0) {
  if (post) {
    try { post.render(dt); postRenders++; return; }
    catch (err) {
      postFailed = true;
      try { post.dispose(); } catch {}
      post = null;
      console.warn("[skybound] post render failed; rendering direct.", err);
    }
  }
  renderer.render(scene, camera);
}

function frame() {
  requestAnimationFrame(frame);
  clock.update();
  const rawDt = clock.getDelta();
  if (qaFrozen) { renderFrame(0); return; }
  const dt = Math.min(rawDt, 0.05);
  const t = clock.getElapsed();
  if (state === "playing") {
    dynResObserve(dynForcedMs ?? rawDt * 1000);
    elapsed += dt * qaClockRate;
    timeLeft -= dt * qaClockRate;
    applyPacing();
    if (timeLeft <= 0) { timeLeft = 0; endRun(); }
    updateCombo(dt);
    if (strikeQueued) { strikeQueued = false; doStrike(); }
    const input = readInput(dt);
    hero.update(dt, input, world);
    updateRingCapture();
    if (input.brake) hero.velocity.multiplyScalar(Math.exp(-BRAKE_ASSIST * dt));
    dashQueued = false;
    world.update(dt, t, hero.position);
    notePacingProgress();
    updateBoss(dt);
    updateHazards();
    updatePursuers(dt);
    updateRainSplashes(dt);
    const speedN = Math.min(1, hero.velocity.length() / 50);
    try { fx.setSpeed01?.(speedN); } catch {}
    try { sound.setWind?.(speedN); } catch {}
    fx.update(dt);
    checkPickups(dt);
    hero.position.x = THREE.MathUtils.clamp(hero.position.x, -world.bounds.x, world.bounds.x);
    hero.position.z = THREE.MathUtils.clamp(hero.position.z, -world.bounds.z - 40, world.bounds.z);
    hero.position.y = THREE.MathUtils.clamp(hero.position.y, 1, world.bounds.top);
    try { online?.recordGhostSample(dt, hero); } catch {}
    updateGhostMarker(elapsed);
    updateCamera(dt);
  } else if (state === "paused") {
    pollGamepadEdges();
  } else {
    pollGamepadEdges();
    world.update(dt, t, hero.position);
    if (state === "over") hero.update(dt, _idleInput, world);
    fx.update(dt);
    updateCamera(dt);
  }
  updateAtmosphere(dt);
  updateStorm(dt);
  updateGrade(dt);
  updateHUD();
  updateShadowCam();
  renderFrame(dt);
}

/* ---------------- QA surface (window.__skybound) ---------------- */
try {
  window.__skybound = {
    hero, world, meta, fx, sound, startRun, endRun,
    onlineClient: online, ghostGroup,
    getOnline: () => ({
      pilotName: online?.pilotName || "", seed: onlineSeed(),
      frames: online?.frames.length || 0, runSeconds: online?.runSeconds || 0,
      ghostName: online?.ghost?.name || ghostLabel, ghostPose: lastGhostPose,
      ghostVisible: ghostGroup.visible, boardEntries, boardLoading, lastFlush,
    }),
    refreshLeaderboard: () => refreshLeaderboard(),
    renderer, camera,
    get post() { return post; },
    getPost: () => ({
      active: !!post, failed: postFailed, renders: postRenders,
      tier: postQualityTier, bootTier: qualityTier,
      quality: post?.quality || null, enabled: post ? !!post.enabled : false,
      pixelSize: post ? [post.pixelWidth, post.pixelHeight] : null,
      stats: (() => { try { return post?.getStats() || null; } catch { return null; } })(),
      qualitySync: { hysteresis: POST_QUALITY_HYSTERESIS, changedAt: postQualityChangedAt, dynTime, dynTier, desired: desiredPostQuality() },
      grade: post ? { ...post.grade } : null,
      reduced: !!(post && post._reduced), reducedMotion: applied.reducedMotion,
      dashKick, warm: warmGrade, storm: stormLevel,
      fog: scene.fog ? { color: scene.fog.color.getHexString(), near: scene.fog.near, far: scene.fog.far } : null,
      sun: sun.color.getHexString(),
      district: world?.atmosphere?.district || null,
    }),
    setPostQuality: (name) => {
      if (!post || !["high", "medium", "low"].includes(name)) return post?.quality || null;
      try { post.setQuality(name); } catch { return post?.quality || null; }
      postQualityTier = post.quality;
      postQualityChangedAt = dynTime;
      try { fx.setQuality(postQualityTier); } catch {}
      return postQualityTier;
    },
    getPostStats: () => { try { return post?.getStats() || null; } catch { return null; } },
    getInput: () => ({ ..._input }),
    getControls: () => ({
      spec: "v4", ...CONTROL_V4,
      keymap: { ...KEYMAP }, padmap: { ...PADMAP },
      assist: {
        base: assistBase, effective: assistEffective(),
        pityRings: assistPityRings, missStreak: assistMissStreak,
        captureR: captureRadius(), funnel: ASSIST_FUNNEL[assistEffective()] || 0,
        captureRByTier: { ...ASSIST_CAPTURE_R }, funnelByTier: { ...ASSIST_FUNNEL },
        pityMisses: PITY_MISSES, pityRings: PITY_RINGS, funnelRange: FUNNEL_RANGE,
        funnelConeDeg: THREE.MathUtils.radToDeg(FUNNEL_CONE),
      },
      capture: { planeTol: RING_PLANE_TOL, fallbackR: RING_FALLBACK_R, missJudgeR: MISS_JUDGE_R },
      brakeAssist: BRAKE_ASSIST, deadzone: PAD_DEADZONE,
    }),
    setAssist: (level) => setAssist(level),
    getAssist: () => ({
      base: assistBase, effective: assistEffective(),
      pityRings: assistPityRings, missStreak: assistMissStreak,
      captureR: captureRadius(), funnel: ASSIST_FUNNEL[assistEffective()] || 0,
    }),
    qa: {
      teleport: (pos, dir, speed = 0) => {
        if (Array.isArray(pos)) hero.position.set(pos[0], pos[1], pos[2]);
        else if (pos) hero.position.set(pos.x, pos.y, pos.z);
        _qaDir.set(0, 0, 0);
        if (Array.isArray(dir)) _qaDir.fromArray(dir);
        else if (dir) _qaDir.copy(dir);
        else _qaDir.copy(hero.forward);
        if (_qaDir.lengthSq() > 1e-8) {
          _qaDir.normalize();
          hero.forward.copy(_qaDir);
          hero._yaw = Math.atan2(-_qaDir.x, -_qaDir.z);
          hero._pitch = Math.asin(THREE.MathUtils.clamp(_qaDir.y, -1, 1));
          hero._yawRate = 0;
        }
        hero.velocity.copy(hero.forward).multiplyScalar(Number(speed) || 0);
        _prevHeroPos.copy(hero.position);
        snapCamera();
        return { pos: hero.position.toArray(), dir: hero.forward.toArray(), vel: hero.velocity.toArray() };
      },
      ringPose: (i) => {
        const r = world.rings?.[i];
        if (!r) return null;
        const p = itemPos(r);
        if (!p) return null;
        const n = r.mesh ? r.mesh.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3(0, 0, 1);
        const right = new THREE.Vector3().crossVectors(n, WORLD_UP);
        if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
        right.normalize();
        return { pos: p.toArray(), normal: n.toArray(), right: right.toArray(), taken: !!r.taken, courseIndex: r.courseIndex, radius: ringRadiusOf(r) };
      },
      resetRing: (i) => {
        const r = world.rings?.[i];
        if (!r) return false;
        r.taken = false; r._scored = false; r._pityCounted = false;
        if (r.mesh) r.mesh.visible = true;
        return true;
      },
      sweptProbe: (i, p0, p1, capR) => {
        const r = world.rings?.[i];
        if (!r) return null;
        const a = new THREE.Vector3().fromArray(p0), b = new THREE.Vector3().fromArray(p1);
        const res = sweptRingCross(r, a, b, Number.isFinite(capR) ? capR : captureRadius());
        return { hit: res.hit, r: res.r, crossed: res.crossed };
      },
      stickMath: (x, y, deadzone) => {
        const s = shapeStick(Number(x) || 0, Number(y) || 0, Number.isFinite(deadzone) ? deadzone : CONTROL_V4.STICK_DEADZONE_TOUCH);
        return { x: s.x, y: s.y, mag: s.mag };
      },
      cameraRoll: () => {
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        return { bank, rightY: right.y, fov: camera.fov };
      },
      // The HUD budget check: every visible HUD readout. Score, timer and the
      // boss HP panel are the only things allowed in flight.
      hudElements: () => {
        const list = [...document.querySelectorAll("#score, #timer, #boss-hud")];
        return list.filter((el) => !el.closest("[hidden]") && (el.checkVisibility
          ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
          : el.getClientRects().length > 0)).map((el) => el.id || el.className);
      },
      steerSource: () => lastSteerSource,
      setPacing: (p) => {
        const live = typeof world.setPacing === "function" ? world.setPacing(p) : { ...pacing };
        if (p && typeof p === "object") for (const k of ["stormFront", "pair", "bossGate"]) if (p[k] !== undefined) pacing[k] = !!p[k];
        return { ...live };
      },
      spawnPursuer: () => {
        try { world._firstSmash = true; world._pursuerTimer = 0; } catch { return false; }
        return true;
      },
      onscreen: (pos) => {
        if (!pos) return false;
        const v = Array.isArray(pos) ? new THREE.Vector3().fromArray(pos) : new THREE.Vector3(pos.x, pos.y, pos.z);
        return threatOnScreen(v);
      },
      setClockRate: (n) => {
        qaClockRate = Math.max(0.1, Math.min(60, Number(n) || 1));
        return qaClockRate;
      },
    },
    getFlight: () => ({
      forward: hero.forward.toArray(), position: hero.position.toArray(), velocity: hero.velocity.toArray(),
      speed: hero.velocity.length(), yaw: hero._yaw, pitch: hero._pitch, roll: hero._roll,
      yawRate: hero._yawRate, visPitch: hero._visPitch,
    }),
    getCameraAudit: () => ({
      pos: camera.position.toArray(), fov: camera.fov, baseFov, bank,
      chaseDist: camPos.distanceTo(hero.position),
      pullIns: camPullIns, safetyPushes: camSafetyPushes,
      audit: { on: qaCamAudit, frames: qaCamFrames, towerHits: qaCamTowerHits, maxPush: qaCamMaxPush },
    }),
    snapCamera,
    startCamAudit: () => {
      qaCamAudit = true; qaCamTowerHits = 0; qaCamFrames = 0; qaCamMaxPush = 0;
      camPullIns = 0; camSafetyPushes = 0;
    },
    stopCamAudit: () => {
      qaCamAudit = false;
      return { frames: qaCamFrames, towerHits: qaCamTowerHits, maxPush: qaCamMaxPush, pullIns: camPullIns, safetyPushes: camSafetyPushes };
    },
    getAim: () => ({
      locked: false, x: camYawOffset, y: camPitchOffset,
      yaw: camYawOffset, pitch: camPitchOffset, dragging: camDragId !== null,
      sens: (() => { try { return applied.sensitivity; } catch { return 1; } })(),
    }),
    getRendererInfo: () => ({
      toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure,
      colorSpace: renderer.outputColorSpace, shadows: renderer.shadowMap.enabled,
      shadowType: renderer.shadowMap.type, sunCast: sun.castShadow,
      shadowSize: sun.shadow.mapSize.toArray(),
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      pixelRatio: renderer.getPixelRatio(),
    }),
    setTimeLeft: (s) => { timeLeft = s; },
    setDynForcedMs: (ms) => { dynForcedMs = ms; },
    setFrozen: (v) => { qaFrozen = !!v; },
    getFrozen: () => qaFrozen,
    getPursuer: () => ({
      active: (() => { try { return (world.pursuers || []).length; } catch { return 0; } })(),
      warns: pursuerWarns, hits: pursuerHits, dodges: pursuerDodges,
      blocked: pursuerBlocked, blockedGrace: pursuerBlockedGrace, blockedOffscreen: pursuerBlockedOffscreen, lastHit: pursuerLastHit,
      hitCd: pursuerHitCd, warnCd: pursuerWarnCd,
      warnedIds: [...pursuerWarnedAt.keys()], dodgedIds: [...pursuerDodgeIds],
      warningOn: !!els.pursuerWarning?.classList.contains("on"),
    }),
    getSettings: () => ({
      settings: { ...(meta.settings || {}) },
      applied: { ...applied },
      muted: !!meta.muted,
      baseFov, cameraFov: camera.fov,
      highContrast: document.body.classList.contains("high-contrast"),
      reduceMotion: document.body.classList.contains("reduce-motion"),
      fxReducedMotion: !!fx.reducedMotion,
      colorblind: lastPaletteMode,
      ringColors: (() => { try { return (world.rings || []).map((r) => r?.mesh?.material?.color?.getHexString?.() || null); } catch { return []; } })(),
      panelOpen: settingsOpen,
    }),
    getWiring: () => ({ ...wireCounts }),
    getMusic: () => { try { return sound.getMusicState(); } catch { return null; } },
    getState: () => ({
      state, score, timeLeft, elapsed, stats: { ...stats },
      combo, comboT, best: Number(meta.best) || 0,
      // Defensive reads for the trimmed world (SB-055 may delete these APIs).
      worldApi: {
        citizens: (() => { const c = world.citizens; return Array.isArray(c) ? c.length : 0; })(),
        questTarget: typeof world.setQuestTarget,
      },
      results: { shown: !!els.results && !els.results.hidden, again: els.playBtn ? els.playBtn.textContent : "", boardHidden: !!els.onlinePanel?.hidden, menuHidden: els.toMenuBtn ? els.toMenuBtn.hidden : null },
      boss: { engaged: bossEngaged, defeated: bossDefeated, hits: bossHits },
      photo: { active: false },
      victory: (() => { try { return { on: !!hero._victoryOn, blend: hero._victory || 0 }; } catch { return { on: false, blend: 0 }; } })(),
      steer: { x: steer.mx, y: steer.my, z: steer.mz },
      dynRes: { tier: dynTier, tiers: [...DYN_TIERS], pixelRatio: renderer.getPixelRatio(), cap: pixelRatioCap() },
    }),
    getPacing: () => ({
      elapsed, clockRate: qaClockRate,
      schedule: PACING_BEATS.map((b) => ({ ...b })),
      beats: { ...pacing }, cursor: pacingCursor,
      log: pacingLog.map((e) => ({ ...e })),
      firstSmash: !!world?._firstSmash,
      pursuers: (world?.pursuers || []).length,
      gateVisible: !!(world?._gatewayMesh && world._gatewayMesh.visible),
      beaconVisible: !!(world?._beaconMesh && world._beaconMesh.visible),
      arena: world?.boss?.arena ? { ...world.boss.arena } : null,
      boss: { active: !!world?.boss?.active, engaged: bossEngaged, defeated: bossDefeated, hp01: world?.boss?.hp01, phase: world?.boss?.phase },
    }),
    getBoss: () => {
      const b = bossApi();
      return {
        present: !!b,
        active: !!(b && b.active), engaged: bossEngaged, defeated: bossDefeated,
        hp01: b ? b.hp01 : null, phase: b ? b.phase : null,
        pos: b ? b.pos.toArray() : null, dist: b ? bossDistance() : null,
        radius: b ? b.radius : null,
        telegraphs: b && b.telegraphs ? b.telegraphs.length : 0,
        hudShown: !!els.bossHud && !els.bossHud.hidden,
        hudFill: bossFill01, hudPhase: els.bossPhase ? els.bossPhase.textContent : "",
        phasePips: bossPipsShown,
        warningOn: bossWarningOn,
        warningDanger: els.bossWarning ? els.bossWarning.style.getPropertyValue("--danger") : null,
        bannerOn: !!els.bossBanner?.classList.contains("on"),
        bannerText: els.bossBanner ? els.bossBanner.textContent : "",
        victoryShown: !!els.bossVictory && !els.bossVictory.hidden,
        strikes: bossWiring.strikes, hits: bossHits, lastStrike: strikeKind,
        slamsInside: bossSlamsInside, slamsOutside: bossSlamsOutside,
        slamBlocked: bossSlamBlocked, gateOpen: !!(world?.pacing && world.pacing.bossGate),
        phaseEvents: bossPhaseEvents,
        invuln: heroInvulnT, phaseGradeKick,
        intensity: lastBossIntensity,
        score,
        wiring: { ...bossWiring },
      };
    },
    warpToBoss: (dist = 8) => {
      const b = bossApi();
      if (!b) return null;
      const d = Number.isFinite(dist) ? dist : 8;
      hero.position.copy(b.pos).addScaledVector(hero.forward, -d);
      hero.position.y = Math.min(world.bounds.top - 2, b.pos.y - 2);
      hero.velocity.set(0, 0, 0);
      snapCamera();
      return { hero: hero.position.toArray(), boss: b.pos.toArray() };
    },
    strikeBoss: (kind) => doStrike(kind),
    setBossHp: (v) => {
      const b = bossApi();
      if (!b) return null;
      b.hp01 = THREE.MathUtils.clamp(Number(v) || 0, 0, 1);
      if (b.hp01 <= 0) b.phase = 3;
      return b.hp01;
    },
    slamBoss: (atHero = true) => {
      const rec = { pos: new THREE.Vector3(), radius: 8, ttl: 0, kind: "ring" };
      rec.pos.copy(hero.position);
      if (!atHero) rec.pos.x += 30;
      rec.pos.y = 0.14;
      if (typeof world.onBossEvent === "function") world.onBossEvent("slam", rec);
      return { x: rec.pos.x, y: rec.pos.y, z: rec.pos.z, radius: rec.radius };
    },
    comboQa: (n) => {
      if (n === 0) { resetCombo(); return { combo, comboT }; }
      combo = THREE.MathUtils.clamp(Math.round(Number(n) || 1), 1, COMBO.MAX);
      comboT = combo > 1 ? COMBO.WINDOW : 0;
      return { combo, comboT };
    },
  };
} catch {}

if (world && typeof world === "object") world.onBossEvent = onBossEvent;
buildSettingsUI();
applySettings();
assistBase = readAssistSetting();
resetRun();
setState("menu");
if (els.onlinePanel) els.onlinePanel.hidden = false;
void refreshLeaderboard();
applyComic("ink");
frame();
