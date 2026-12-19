// SB-001 owns this file (orchestrator stub: playable shell, SB-001 polishes).
// Contract: docs/skybound-design.md
import * as THREE from "./three.module.min.js";
import { Hero } from "./hero.js";
import { World } from "./world.js";
import { FX, Sound } from "./fx.js";
import { loadMeta, saveMeta, addScore, dailySeed } from "./meta.js";

const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d9);
scene.fog = new THREE.Fog(0x87b5d9, 80, 320);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x334155, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(40, 80, 30); scene.add(sun);

const hero = new Hero(scene);
const world = new World(scene);
const fx = new FX(scene, camera);
const sound = new Sound();
const meta = loadMeta();
sound.setMuted(!!meta.muted);

const $ = (id) => document.getElementById(id);
const els = { score: $("score"), combo: $("combo"), timer: $("timer"), dash: $("dash-fill"), shards: $("shards"),
  overlay: $("overlay"), overlayTitle: $("overlay-title"), overlayText: $("overlay-text"), playBtn: $("play-btn"), muteBtn: $("mute-btn") };

let state = "menu", score = 0, combo = 1, comboT = 0, timeLeft = 90, runShards = 0;
const keys = {};
let dashQueued = false;
addEventListener("keydown", (e) => { keys[e.code] = true; if (e.code === "Space" || e.code === "ShiftLeft") dashQueued = true; if (e.code === "KeyP" || e.code === "Escape") togglePause(); });
addEventListener("keyup", (e) => { keys[e.code] = false; });
addEventListener("blur", () => { if (state === "playing") togglePause(true); });

function resetRun() {
  world.reset(dailySeed());
  hero.reset(new THREE.Vector3(0, 14, 10));
  score = 0; combo = 1; comboT = 0; timeLeft = 90; runShards = 0;
}
function startRun() { sound.resume(); resetRun(); state = "playing"; els.overlay.classList.add("hidden"); }
function endRun() {
  state = "over";
  const gained = Math.floor(score / 25);
  meta.shards += gained; meta.best = Math.max(meta.best, score); addScore(meta, score); saveMeta(meta);
  els.overlayTitle.textContent = "TIME UP!";
  els.overlayText.innerHTML = `Score <b>${score}</b> · Best <b>${meta.best}</b><br>+${gained} shards banked. One more run?`;
  els.playBtn.textContent = "Fly again";
  els.overlay.classList.remove("hidden");
  sound.gameOver();
}
function togglePause(force) {
  if (state === "playing" || force) { state = "paused"; els.overlayTitle.textContent = "PAUSED"; els.overlayText.textContent = "Press P or tap resume."; els.playBtn.textContent = "Resume"; els.overlay.classList.remove("hidden"); }
  else if (state === "paused") { state = "playing"; els.overlay.classList.add("hidden"); }
}
els.playBtn.addEventListener("click", () => { sound.ui(); if (state === "paused") togglePause(); else startRun(); });
els.muteBtn.addEventListener("click", () => { meta.muted = !meta.muted; sound.setMuted(meta.muted); saveMeta(meta); els.muteBtn.textContent = meta.muted ? "🔇" : "🔊"; });
els.muteBtn.textContent = meta.muted ? "🔇" : "🔊";

world.onRing = (ring) => { ring.taken = true; ring.mesh.visible = false; comboT = 3.5; combo = Math.min(9, combo + 0); score += 100 * combo; fx.burst(ring.pos, 0x22d3ee, 26, 9); sound.pickup(combo); bumpCombo(); };
world.onSmash = (item) => { comboT = 3.5; score += 150 * combo; fx.burst(item.pos, 0xffb020, 40, 12); fx.kick(0.35); sound.smash(); bumpCombo(); };
world.onRescue = (d) => { comboT = 3.5; score += 300 * combo; fx.burst(d.pos, 0x7CFC9A, 30, 8); sound.rescue(); bumpCombo(); };
function bumpCombo() { combo = Math.min(9, combo + 1); comboT = 3.5; }

hero.onEvent = (kind) => { if (kind === "dash") { sound.dash(); fx.kick(0.15); } if (kind === "wallHit") { combo = 1; fx.kick(0.5); sound.smash(); } };

function readInput() {
  return {
    mx: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0),
    my: (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0),
    thrust: !!keys.KeyW,
    dash: dashQueued,
    brake: !!keys.KeyS,
  };
}

// touch: left half = virtual stick (mx/my), right tap = dash
let touchStart = null;
canvas.addEventListener("touchstart", (e) => { const t = e.changedTouches[0]; touchStart = { x: t.clientX, y: t.clientY }; }, { passive: true });

const clock = new THREE.Clock();
const camPos = new THREE.Vector3(0, 18, 22), camTarget = new THREE.Vector3();
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener("resize", resize); resize();

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  if (state === "playing") {
    timeLeft -= dt; if (timeLeft <= 0) { timeLeft = 0; endRun(); }
    if (comboT > 0) { comboT -= dt; if (comboT <= 0) combo = 1; }
    const input = readInput();
    hero.update(dt, input, world); dashQueued = false;
    world.update(dt, t, hero.position); fx.update(dt);
    for (const r of world.rings) if (!r.taken && r.pos.distanceTo(hero.position) < 2.6) world.onRing(r);
    // soft bounds
    hero.position.x = THREE.MathUtils.clamp(hero.position.x, -world.bounds.x, world.bounds.x);
    hero.position.z = THREE.MathUtils.clamp(hero.position.z, -world.bounds.z - 40, world.bounds.z);
    hero.position.y = THREE.MathUtils.clamp(hero.position.y, 1, world.bounds.top);
  } else { world.update(dt, t, hero.position); fx.update(dt); }
  // chase camera: spring behind + above hero, look ahead of velocity
  camTarget.copy(hero.position).addScaledVector(hero.velocity, 0.35);
  const desired = new THREE.Vector3(hero.position.x * 0.92, hero.position.y + 4.5, hero.position.z + 11);
  camPos.lerp(desired, 1 - Math.exp(-4 * dt)); camera.position.copy(camPos);
  if (fx.shakeAmt > 0.01) camera.position.x += (Math.random() - 0.5) * fx.shakeAmt; 
  camera.lookAt(camTarget.x, camTarget.y + 1, camTarget.z - 6);
  const speedN = Math.min(1, hero.velocity.length() / 45);
  const fov = 62 + speedN * 14; if (Math.abs(camera.fov - fov) > 0.1) { camera.fov = fov; camera.updateProjectionMatrix(); }
  els.score.textContent = score;
  els.combo.textContent = combo > 1 ? `×${combo} COMBO` : "";
  els.timer.textContent = `${Math.ceil(timeLeft)}s`;
  els.shards.textContent = (meta.shards + Math.floor(score / 25));
  els.dash.style.width = `${Math.round((hero.dashReady01 || 1) * 100)}%`;
  renderer.render(scene, camera);
}
resetRun();
frame();
