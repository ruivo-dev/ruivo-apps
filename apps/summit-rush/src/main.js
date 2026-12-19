// Summit Rush - entry point and game loop.
import * as THREE from "../vendor/three.module.js";
import { World, COURSE } from "./world.js";
import { Player, Input } from "./player.js";
import { ChaseCamera } from "./camera.js";
import { createSky } from "./sky.js";
import { SpeedLines } from "./particles.js";
import { Hud } from "./hud.js";
import { Sound } from "./audio.js";

const BEST_KEY = "summit-rush-best";

const canvas = document.getElementById("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 7000);
createSky(scene);

const world = new World(scene);
const input = new Input();
input.attachTouch(canvas);
const player = new Player(world, input);
const chase = new ChaseCamera(camera);
const speedLines = new SpeedLines(scene);
const hud = new Hud();
const sound = new Sound();

let state = "menu"; // menu | flying | over
let distance = 0;
let rings = 0;
let score = 0;
let topSpeed = 0;

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(Math.round(v))); } catch { /* ignore */ }
}

function startRun() {
  player.reset();
  distance = 0;
  rings = 0;
  score = 0;
  topSpeed = 0;
  chase.snap(player);
  hud.showStart(false);
  hud.hideOver();
  hud.setPlaying(true);
  sound.ensure();
  state = "flying";
}

function crashTitle(kind) {
  if (kind === "tree") return "Hugged a pine. Tightly.";
  if (kind === "rock") return "Rock: 1, wingsuit: 0.";
  if (kind === "arch") return "Clipped the arch.";
  return "Splatted on the ridge.";
}

function endRun(finished) {
  state = "over";
  hud.setPlaying(false);
  const best = Math.max(readBest(), score);
  writeBest(best);
  hud.showOver({
    eyebrow: finished ? "Run complete" : "Run over",
    title: finished ? "Valley runout. Butter." : crashTitle(player.crashedInto),
    distance,
    topSpeed,
    rings,
    score,
    best,
  });
  if (finished) sound.finish();
  else sound.crash();
}

document.getElementById("btn-start").addEventListener("click", startRun);
document.getElementById("btn-again").addEventListener("click", startRun);
const soundBtn = document.getElementById("btn-sound");
soundBtn.addEventListener("click", () => {
  const on = sound.toggle();
  soundBtn.textContent = on ? "Sound: on" : "Sound: off";
  soundBtn.setAttribute("aria-pressed", String(on));
});
addEventListener("keydown", (e) => {
  if (state === "over" && (e.code === "Enter" || e.code === "Space" || e.code === "KeyR")) startRun();
});

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  input.update();

  if (state === "flying") {
    player.update(dt);

    const ring = world.checkRing(player.pos);
    if (ring) {
      rings++;
      hud.flashRing("RING +250");
      sound.ring();
    }

    distance = Math.max(distance, COURSE.startZ - player.pos.z);
    topSpeed = Math.max(topSpeed, player.speed * 3.6);
    score = Math.round(distance) + rings * 250 + player.nearMisses * 10;
    hud.update({ speedKmh: player.speed * 3.6, altitude: player.altitude, score, distance });
    sound.setSpeed(player.speed);
    speedLines.update(player, dt);
    chase.update(player, dt);

    if (!player.alive) endRun(false);
    else if (player.finished) endRun(true);
  } else if (state === "menu") {
    const t = now * 0.00018;
    camera.up.set(0, 1, 0);
    camera.position.set(
      player.pos.x + Math.sin(t) * 46,
      player.pos.y + 10,
      player.pos.z + Math.cos(t) * 46,
    );
    camera.lookAt(player.pos.x, player.pos.y - 6, player.pos.z - 60);
  } else {
    chase.update(player, dt);
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(frame);

// Debug handle for tooling and tests (harmless in production).
window.__summitRush = { player, world, startRun, get state() { return state; } };
