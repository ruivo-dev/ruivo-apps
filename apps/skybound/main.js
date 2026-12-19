// SB-001 owns this file: renderer, spring chase camera, HUD/menus, run loop, input.
// Contract: docs/skybound-design.md — hero/world/fx/meta APIs used exactly as frozen there.
import * as THREE from "./three.module.min.js";
import { Hero } from "./hero.js";
import { World } from "./world.js";
import { FX, Sound } from "./fx.js";
import { loadMeta, saveMeta, addScore, dailySeed, UPGRADES, multipliers, nextCost, buyUpgrade, normalizeMeta } from "./meta.js";
import { SKYBOUND_VERSION } from "./version.js";

const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d9);
scene.fog = new THREE.Fog(0x87b5d9, 80, 320);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x334155, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(40, 80, 30);
scene.add(sun);

const hero = new Hero(scene);
const world = new World(scene);
const fx = new FX(scene, camera);
const sound = new Sound();
const meta = normalizeMeta(loadMeta());
sound.setMuted(meta.muted);

const $ = (id) => document.getElementById(id);
const els = {
  score: $("score"), combo: $("combo"), comboWrap: $("combo-wrap"), comboFill: $("combo-fill"),
  timer: $("timer"), dash: $("dash-fill"), dashWrap: $("dash-wrap"), shards: $("shards"), best: $("best"),
  overlay: $("overlay"), overlayTitle: $("overlay-title"), overlayText: $("overlay-text"),
  playBtn: $("play-btn"), toMenuBtn: $("to-menu-btn"), muteBtn: $("mute-btn"), pauseBtn: $("pause-btn"),
  pauseOverlay: $("pause-overlay"), resumeBtn: $("resume-btn"),
  pauseRestartBtn: $("pause-restart-btn"), pauseMenuBtn: $("pause-menu-btn"),
  runStats: $("run-stats"), shop: $("shop"), shopRow: $("shop-row"), shopShards: $("shop-shards"), versionNote: $("version-note"),
  pops: $("pops"), stick: $("stick"), stickKnob: $("stick-knob"),
  dashBtn: $("dash-btn"), brakeBtn: $("brake-btn"),
};

/* ---------------- Upgrades (meta: multipliers / nextCost / buyUpgrade) ---------------- */
const magnetLevel = () => Number(meta.levels.magnet) || 0;
// Base pull radius (world units) that meta's magnet multiplier scales; level 0 = neutral ×1.
const MAGNET_BASE_RADIUS = 4;
let magnetRadius = MAGNET_BASE_RADIUS;
function applyUpgrades() {
  const m = multipliers(meta); // { thrust, dashCd, magnetRadius(multiplier) }
  // SB-002 hero divides dash cooldown by upgrades.dash, so invert meta's dashCd
  // cooldown-multiplier (<1 = faster recharge) into that divisor.
  const dashDivisor = m.dashCd > 0 ? 1 / m.dashCd : 1;
  hero.upgrades = { ...(hero.upgrades || {}), thrust: m.thrust, dash: dashDivisor, dashCd: m.dashCd };
  magnetRadius = MAGNET_BASE_RADIUS * m.magnetRadius;
}
function upgradeMax(u) {
  if (Array.isArray(u.costs) && u.costs.length) return u.costs.length;
  return 5;
}
function renderShop() {
  els.shopShards.textContent = meta.shards;
  els.shopRow.replaceChildren();
  for (const u of UPGRADES || []) {
    const level = Number(meta.levels[u.id]) || 0;
    const max = upgradeMax(u);
    const cost = nextCost(u, meta); // null = maxed
    const card = document.createElement("div");
    card.className = "shop-card";
    const name = document.createElement("h3"); name.textContent = u.name || u.id;
    const desc = document.createElement("div"); desc.className = "desc"; desc.textContent = u.desc || "";
    const pips = document.createElement("div"); pips.className = "pips";
    pips.textContent = "●".repeat(Math.min(level, max)) + "○".repeat(Math.max(0, max - level));
    const lvl = document.createElement("div"); lvl.className = "lvl"; lvl.textContent = `Level ${level}/${max}`;
    const buy = document.createElement("button"); buy.className = "buy-btn";
    if (cost === null) { buy.textContent = "MAXED"; buy.disabled = true; }
    else {
      buy.textContent = `◆ ${cost}`;
      buy.disabled = meta.shards < cost;
      buy.setAttribute("aria-label", `Buy ${u.name || u.id} for ${cost} shards`);
      buy.addEventListener("click", () => purchaseUpgrade(u.id));
    }
    card.append(name, desc, pips, lvl, buy);
    els.shopRow.append(card);
  }
}
function purchaseUpgrade(id) {
  if (!buyUpgrade(meta, id)) return; // meta.buyUpgrade deducts + levels, does not persist
  saveMeta(meta); // caller persists (persists after purchase)
  applyUpgrades();
  renderShop();
  sfx("ui");
}
applyUpgrades();
renderShop();
if (els.versionNote) els.versionNote.textContent = `v${SKYBOUND_VERSION}`;

/* ---------------- State ---------------- */
let state = "menu"; // menu | playing | paused | over
let score = 0, combo = 1, comboT = 0, timeLeft = 90;
const stats = { rings: 0, smashes: 0, rescues: 0, nearMiss: 0 };
let shake = 0, fovKick = 0, bank = 0, mxSmooth = 0;
let elapsed = 0, lastNearMiss = -1;

function setState(s) {
  state = s;
  document.body.dataset.state = s;
}
function sfx(name, arg) { try { sound[name]?.(arg); } catch {} }

function resetRun() {
  world.reset(dailySeed());
  // Pooled world items persist across runs; clear our per-run score flags.
  for (const list of [world.rings, world.smashables, world.drones]) for (const it of list || []) delete it._scored;
  hero.reset(new THREE.Vector3(0, 14, 10));
  score = 0; combo = 1; comboT = 0; timeLeft = 90;
  stats.rings = stats.smashes = stats.rescues = stats.nearMiss = 0;
  shake = 0; fovKick = 0; bank = 0; mxSmooth = 0;
  snapCamera();
}
function clearTransientInput() {
  keys.clear();
  dashQueued = false;
  touch.active = false; touch.id = null; touch.mx = 0; touch.my = 0; touch.thrust = false; touch.brake = false;
  els.stick.classList.remove("on");
  els.dashBtn.classList.remove("pressed");
  els.brakeBtn.classList.remove("pressed");
}
function startRun() {
  sfx("resume"); sound.resume();
  clearTransientInput();
  resetRun();
  setState("playing");
  els.overlay.classList.add("hidden");
  els.pauseOverlay.classList.add("hidden");
  els.playBtn.blur?.();
  popup("GO!", null, "great");
}
function endRun() {
  if (state !== "playing") return;
  clearTransientInput();
  const gained = Math.floor(score / 25);
  meta.shards += gained;
  meta.best = Math.max(meta.best, score);
  try { addScore(meta, score, new Date().toISOString().slice(0, 10)); } catch { addScore(meta, score); }
  saveMeta(meta);
  setState("over");
  els.overlayTitle.textContent = "TIME UP!";
  els.overlayText.innerHTML = `Score <b>${score}</b> · Best <b>${meta.best}</b><br>+${gained} shards banked. One more run?`;
  els.runStats.hidden = false;
  els.runStats.innerHTML =
    `Rings <b>${stats.rings}</b> · Smashes <b>${stats.smashes}</b> · Rescues <b>${stats.rescues}</b> · Near misses <b>${stats.nearMiss}</b>`;
  els.shop.hidden = false;
  els.playBtn.textContent = "Fly again";
  els.toMenuBtn.hidden = false;
  els.overlay.classList.remove("hidden");
  renderShop();
  sfx("gameOver");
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
  clock.getDelta(); // discard paused wall-time so the run doesn't jump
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
  els.overlayText.innerHTML = "Thread the rings. Smash the billboards.<br>90 seconds. How high can your combo go?";
  els.runStats.hidden = true;
  els.shop.hidden = false;
  els.playBtn.textContent = "Take off";
  els.toMenuBtn.hidden = true;
  els.overlay.classList.remove("hidden");
  renderShop();
}

els.playBtn.addEventListener("click", () => { sfx("ui"); startRun(); });
els.toMenuBtn.addEventListener("click", () => { sfx("ui"); goMenu(); });
els.resumeBtn.addEventListener("click", () => { sfx("ui"); resumeGame(); });
els.pauseRestartBtn.addEventListener("click", () => { sfx("ui"); startRun(); });
els.pauseMenuBtn.addEventListener("click", () => { sfx("ui"); goMenu(); });
els.pauseBtn.addEventListener("click", () => { sfx("ui"); togglePause(); els.pauseBtn.blur?.(); });
function toggleMute() {
  meta.muted = !meta.muted;
  sound.setMuted(meta.muted);
  saveMeta(meta);
  els.muteBtn.textContent = meta.muted ? "🔇" : "🔊";
}
els.muteBtn.addEventListener("click", () => { toggleMute(); els.muteBtn.blur?.(); });
els.muteBtn.textContent = meta.muted ? "🔇" : "🔊";

/* ---------------- Scoring / combo / popups ---------------- */
const _proj = new THREE.Vector3();
function popup(text, pos, cls = "good") {
  if (!els.pops) return;
  while (els.pops.children.length >= 14) els.pops.firstChild.remove();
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
function bumpCombo() {
  combo = Math.min(9, combo + 1);
  comboT = 3.5;
  els.combo.textContent = combo > 1 ? `×${combo} COMBO` : "";
  els.combo.classList.remove("pop-anim");
  void els.combo.offsetWidth; // restart CSS pop animation
  els.combo.classList.add("pop-anim");
}
function addShake(a) { shake = Math.min(1, shake + a); }
function addHit(base, pos, colorHex, label, kind, n = 24, speed = 8, skipBurst = false) {
  const pts = base * combo;
  score += pts;
  if (kind) stats[kind] = (stats[kind] || 0) + 1;
  if (pos) {
    if (!skipBurst) { try { fx.burst(pos, colorHex, n, speed); } catch {} }
    popup(`${label} +${pts}`, pos, pts >= 300 ? "great" : "good");
  }
  bumpCombo();
  return pts;
}
function itemPos(item) { return item?.pos || item?.mesh?.position || item?.position || null; }
function syncItem(item) {
  const p = itemPos(item);
  if (p && item.mesh && item.mesh.position !== p) item.mesh.position.copy(p);
  return p;
}

// SB-003 world pre-sets taken=true / state="rescued" before firing these, and
// world.update also runs in menu/over — so guard on our own _scored flag + state.
world.onRing = (ring) => {
  if (!ring || ring._scored || state !== "playing") return;
  ring._scored = true; ring.taken = true;
  if (ring.mesh) ring.mesh.visible = false;
  addHit(100, itemPos(ring), 0x22d3ee, "RING", "rings", 26, 9);
  sfx("pickup", combo);
};
world.onSmash = (item) => {
  if (!item || item._scored || state !== "playing") return;
  item.taken = true; item._scored = true;
  const pos = itemPos(item);
  const useSmashFx = typeof fx.smashFX === "function"; // SB-004: burst+debris+shockwave+kick in one call
  addHit(150, pos, 0xffb020, "SMASH", "smashes", 40, 12, useSmashFx);
  if (useSmashFx) { try { fx.smashFX(pos, 0xffb020); } catch {} }
  else { try { fx.shockwave?.(pos, 0xffb020); } catch {} try { fx.kick?.(0.35); } catch {} }
  addShake(0.35);
  sfx("smash");
};
world.onRescue = (d) => {
  if (!d || d._scored || state !== "playing") return;
  d.taken = true; d._scored = true;
  try { d.state = "rescued"; } catch {}
  const pos = itemPos(d);
  addHit(300, pos, 0x7cfc9a, "RESCUED", "rescues", 30, 8);
  try { fx.shockwave?.(pos, 0x7cfc9a); } catch {}
  sfx("rescue");
};

hero.onEvent = (kind, data) => {
  if (kind === "dash") {
    fovKick = 8;
    addShake(0.12);
    if (typeof fx.dashKick === "function") { try { fx.dashKick(); } catch {} }
    else { try { fx.kick?.(0.15); } catch {} }
    sfx("dash");
  } else if (kind === "wallHit") {
    if (combo > 1) popup("WALL HIT · COMBO LOST", hero.position, "bad");
    combo = 1; comboT = 0;
    addShake(0.55);
    try { fx.kick?.(0.5); } catch {}
    sfx("smash");
  } else if (kind === "nearMiss") {
    if (elapsed - lastNearMiss < 0.3) return; // throttle sfx/popup spam, scoring follows hero's edge events
    lastNearMiss = elapsed;
    const pos = data?.pos || itemPos(data) || hero.position;
    addHit(50, pos, 0xffffff, "NEAR MISS", "nearMiss", 10, 6);
    if (typeof sound.nearMiss === "function") sfx("nearMiss"); else sfx("pickup", combo);
  }
};

/* ---------------- Input: keyboard + touch stick + gamepad ---------------- */
const keys = new Set();
let dashQueued = false;
const touch = { active: false, id: null, ox: 0, oy: 0, mx: 0, my: 0, thrust: false, brake: false };
const STICK_R = 52;

addEventListener("keydown", (e) => {
  const code = e.code;
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code) && state === "playing") e.preventDefault();
  if (code === "Space" || code === "ShiftLeft" || code === "ShiftRight" || code === "KeyJ") {
    if (!e.repeat && state === "playing") dashQueued = true;
  }
  if (!e.repeat && (code === "KeyP" || code === "Escape")) { togglePause(); return; }
  if (!e.repeat && code === "KeyM") toggleMute();
  if (!e.repeat && code === "Enter" && (state === "menu" || state === "over")) { startRun(); return; }
  keys.add(code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { clearTransientInput(); if (state === "playing") pauseGame(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { clearTransientInput(); if (state === "playing") pauseGame(); }
});

// Floating joystick: any pointer press on the left ~55% of the canvas while playing steers.
canvas.addEventListener("pointerdown", (e) => {
  sound.resume();
  if (state !== "playing" || touch.active) return;
  if (e.clientX > innerWidth * 0.55) return; // right thumb owns dash/brake buttons
  touch.active = true; touch.id = e.pointerId;
  touch.ox = e.clientX; touch.oy = e.clientY;
  touch.mx = 0; touch.my = 0; touch.thrust = false;
  if (e.pointerType === "touch" || e.pointerType === "pen") document.body.classList.add("touch");
  els.stick.classList.add("on");
  els.stick.style.transform = `translate(${touch.ox - 57}px, ${touch.oy - 57}px)`;
  els.stickKnob.style.transform = "translate(-50%,-50%)";
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener("pointermove", (e) => {
  if (!touch.active || e.pointerId !== touch.id) return;
  let dx = e.clientX - touch.ox, dy = e.clientY - touch.oy;
  const len = Math.hypot(dx, dy);
  if (len > STICK_R) { dx = dx / len * STICK_R; dy = dy / len * STICK_R; }
  touch.mx = dx / STICK_R;
  touch.my = -dy / STICK_R;
  touch.thrust = len / STICK_R > 0.25;
  els.stickKnob.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px)`;
});
function endStick(e) {
  if (e.pointerId !== touch.id) return;
  touch.active = false; touch.id = null; touch.mx = 0; touch.my = 0; touch.thrust = false;
  els.stick.classList.remove("on");
}
canvas.addEventListener("pointerup", endStick);
canvas.addEventListener("pointercancel", endStick);

function bindHoldButton(el, onDown, onUp) {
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

// Gamepad: axes steer, RT (btn7) thrusts, A (btn0) dashes, B/LT brakes, Start (btn9) pauses.
const padPrev = [];
function pollGamepadEdges() {
  let pad = null;
  try { for (const p of navigator.getGamepads?.() || []) if (p && p.connected) { pad = p; break; } } catch {}
  if (!pad) return null;
  const pressed = (i) => !!(pad.buttons[i]?.pressed || pad.buttons[i]?.value > 0.3);
  const edge = (i) => { const on = pressed(i); const was = !!padPrev[i]; padPrev[i] = on; return on && !was; };
  if (edge(9) || edge(8)) togglePause();
  if ((edge(0) || edge(3)) && state === "playing") dashQueued = true;
  return pad;
}
function padAxis(pad, i) {
  const v = pad?.axes?.[i] || 0;
  return Math.abs(v) < 0.15 ? 0 : v;
}
function readInput() {
  const pad = pollGamepadEdges();
  const kbMx = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
  const kbMy = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  const padMx = padAxis(pad, 0), padMy = -padAxis(pad, 1);
  let mx, my;
  if (touch.active) { mx = touch.mx; my = touch.my; }
  else { mx = THREE.MathUtils.clamp(kbMx + padMx, -1, 1); my = THREE.MathUtils.clamp(kbMy + padMy, -1, 1); }
  return {
    mx, my,
    thrust: !!(keys.has("KeyW") || keys.has("ArrowUp") || touch.thrust || (pad?.buttons[7]?.value > 0.25)),
    dash: dashQueued,
    brake: !!(keys.has("KeyS") || keys.has("ArrowDown") || touch.brake || pad?.buttons[1]?.pressed || (pad?.buttons[6]?.value > 0.25)),
  };
}

/* ---------------- Camera: spring chase + banking + FOV kick ---------------- */
const camPos = new THREE.Vector3(0, 18, 22);
const camVel = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _look = new THREE.Vector3();
const _normal = new THREE.Vector3();
function snapCamera() {
  camPos.set(hero.position.x, hero.position.y + 4.5, hero.position.z + 11);
  camVel.set(0, 0, 0);
  camera.position.copy(camPos);
}
function updateCamera(dt) {
  const speed = hero.velocity.length();
  const speedN = Math.min(1, speed / 50);
  const dist = 10.5 + speedN * 3.5;
  const height = 4.2 + speedN * 1.3;
  // Anchor behind (+Z, course runs toward -Z) and above hero, lagging sideways velocity.
  _desired.set(
    hero.position.x - hero.velocity.x * 0.06,
    Math.max(2, hero.position.y + height),
    hero.position.z + dist,
  );
  // Spring-damper (semi-implicit): slight underdamping gives the chase its springy lag.
  const k = 18, damping = 7;
  camVel.x += ((_desired.x - camPos.x) * k - camVel.x * damping) * dt;
  camVel.y += ((_desired.y - camPos.y) * k - camVel.y * damping) * dt;
  camVel.z += ((_desired.z - camPos.z) * k - camVel.z * damping) * dt;
  camPos.addScaledVector(camVel, dt);
  if (camPos.y < 1.3) camPos.y = 1.3;
  try { world.collideSphere(camPos, 1.0, _normal); } catch {}
  if (camPos.y < 1.3) camPos.y = 1.3;

  camera.position.copy(camPos);
  if (shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.9;
    camera.position.y += (Math.random() - 0.5) * shake * 0.9;
  }
  // Look ahead of velocity, biased down-course.
  _look.set(
    hero.position.x + hero.velocity.x * 0.35,
    hero.position.y + hero.velocity.y * 0.35 + 1.1,
    hero.position.z + hero.velocity.z * 0.35 - 5,
  );
  camera.lookAt(_look);
  // Banking: roll into lateral input/velocity, smoothed.
  mxSmooth += (readMx - mxSmooth) * (1 - Math.exp(-8 * dt));
  const bankTarget = THREE.MathUtils.clamp(-mxSmooth * 0.26 - hero.velocity.x * 0.004, -0.38, 0.38);
  bank += (bankTarget - bank) * (1 - Math.exp(-6 * dt));
  camera.rotateZ(bank);

  fovKick *= Math.exp(-3 * dt);
  const targetFov = 62 + speedN * 13 + fovKick;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
    camera.updateProjectionMatrix();
  }
  shake *= Math.exp(-5 * dt);
}
let readMx = 0;

/* ---------------- HUD ---------------- */
const hudCache = {};
function setText(el, key, val) { if (hudCache[key] !== val) { hudCache[key] = val; el.textContent = val; } }
function updateHUD() {
  setText(els.score, "score", score);
  setText(els.timer, "timer", `${Math.ceil(timeLeft)}s`);
  els.timer.classList.toggle("danger", state === "playing" && timeLeft <= 10);
  setText(els.shards, "shards", meta.shards + Math.floor(score / 25));
  setText(els.best, "best", Math.max(meta.best, score));
  const ready = (hero.dashReady01 ?? 1) >= 1;
  if (hudCache.dashReady !== ready) { hudCache.dashReady = ready; els.dashWrap.classList.toggle("ready", ready); }
  els.dash.style.transform = `scaleX(${THREE.MathUtils.clamp(hero.dashReady01 ?? 1, 0, 1)})`;
  const comboActive = combo > 1 && comboT > 0;
  els.comboWrap.classList.toggle("active", comboActive);
  if (comboActive) els.comboFill.style.transform = `scaleX(${THREE.MathUtils.clamp(comboT / 3.5, 0, 1)})`;
  else if (combo <= 1) els.combo.textContent = "";
}

/* ---------------- Run loop ---------------- */
const clock = new THREE.Clock();
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
addEventListener("orientationchange", resize);
resize();

const PICKUP_R = 2.8;
function checkPickups(dt) {
  for (const r of world.rings || []) {
    if (r.taken) continue;
    const p = syncItem(r);
    if (!p) continue;
    const d = p.distanceTo(hero.position);
    if (d < PICKUP_R) { world.onRing(r); continue; }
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

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  pollGamepadEdges(); // Start-button pause edges work in menus too; axes are read in readInput.
  if (state === "playing") {
    elapsed += dt;
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; endRun(); }
    if (comboT > 0) { comboT -= dt; if (comboT <= 0) { combo = 1; els.combo.textContent = ""; } }
    const input = readInput();
    readMx = input.mx;
    hero.update(dt, input, world);
    dashQueued = false;
    world.update(dt, t, hero.position);
    const speedN = Math.min(1, hero.velocity.length() / 50); // SB-004 speed lines / wind audio (guarded: absent on stub fx)
    try { fx.setSpeed01?.(speedN); } catch {}
    try { sound.setWind?.(speedN); } catch {}
    fx.update(dt);
    checkPickups(dt);
    hero.position.x = THREE.MathUtils.clamp(hero.position.x, -world.bounds.x, world.bounds.x);
    hero.position.z = THREE.MathUtils.clamp(hero.position.z, -world.bounds.z - 40, world.bounds.z);
    hero.position.y = THREE.MathUtils.clamp(hero.position.y, 1, world.bounds.top);
    updateCamera(dt);
  } else if (state === "paused") {
    // Frozen frame: render only (no world/hero/fx updates, camera held).
  } else {
    world.update(dt, t, hero.position);
    fx.update(dt);
    if (state === "menu") { readMx = 0; updateCamera(dt); }
    else updateCamera(dt); // over: let the spring settle behind the panel
  }
  updateHUD();
  renderer.render(scene, camera);
}

resetRun();
setState("menu");
frame();
