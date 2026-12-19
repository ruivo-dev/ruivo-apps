// Summit Rush - entry point and game loop.
import * as THREE from "../vendor/three.module.js";
import { World, COURSE } from "./world.js";
import { Player, Input } from "./player.js";
import { ChaseCamera } from "./camera.js";
import { createSky } from "./sky.js";
import { SpeedLines } from "./particles.js";
import { Hud } from "./hud.js";
import { Sound } from "./audio.js";
import { CHARACTERS, characterById } from "./characters.js";
import { MAPS, mapById, mapProgressSummary } from "./maps.js";
import {
  loadProfile,
  saveProfile,
  grantRun,
  isCharacterUnlocked,
  isMapUnlocked,
  xpForLevel,
} from "./profile.js";
import { createFlyerModel, updateFlyerModel, disposeFlyerModel } from "./models.js";
import { renderFlyerPortraits } from "./portraits.js";
import { Snowfall, PowderSpray } from "./particles.js";

const canvas = document.getElementById("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 7000);
let sky = createSky(scene);
let skyHour = null;

// Each mountain gets its own time of day (maps.js climate.hour).
function applyMapSky(map) {
  const hour = map.climate?.hour;
  if (hour == null || hour === skyHour) return;
  sky.dispose();
  sky = createSky(scene, { hour });
  skyHour = hour;
}

let profile = loadProfile();
let currentMap = mapById(profile.selectedMap);

const input = new Input();
input.attachTouch(canvas);
const player = new Player(null, input);
const chase = new ChaseCamera(camera);
const speedLines = new SpeedLines(scene);
const snowfall = new Snowfall(scene);
const powder = new PowderSpray(scene);
const hud = new Hud();
const sound = new Sound();

let world = null;
let builtMapId = null;

function ensureWorld(map) {
  if (world && builtMapId === map.id) return;
  if (world) world.dispose();
  world = new World(scene, map.seed);
  world.finishZ = map.finishZ;
  builtMapId = map.id;
  player.world = world;
  player.reset();
  applyMapSky(map);
}

let flyer = null;
function setFlyer(character) {
  if (flyer) {
    scene.remove(flyer);
    disposeFlyerModel(flyer);
  }
  flyer = createFlyerModel(character);
  scene.add(flyer);
}

function renderPickers() {
  const portraits = flyerPortraits;
  hud.renderPickers({
    characters: CHARACTERS.map((c) => ({
      id: c.id,
      name: c.name,
      sub: c.tagline,
      portrait: portraits[c.id],
      locked: !isCharacterUnlocked(profile, c.id),
      unlockHint: `reach level ${c.unlockLevel}`,
    })),
    maps: MAPS.map((m) => {
      const p = mapProgressSummary(m, profile);
      return {
        id: m.id,
        name: m.name,
        sub: p.bestScore > 0 ? `best ${p.bestScore.toLocaleString("en-US")}` : m.tagline,
        locked: !isMapUnlocked(profile, m.id),
        unlockHint: `reach level ${m.unlockLevel}`,
      };
    }),
    selectedCharacter: profile.selectedCharacter,
    selectedMap: profile.selectedMap,
    onCharacter: (id) => {
      profile.selectedCharacter = id;
      saveProfile(profile);
      setFlyer(characterById(id));
      renderPickers();
    },
    onMap: (id) => {
      profile.selectedMap = id;
      saveProfile(profile);
      currentMap = mapById(id);
      ensureWorld(currentMap);
      renderPickers();
    },
  });
  hud.setMenuLevel(profile);
}

// Boot the first mountain and flyer behind the menu.
ensureWorld(currentMap);
setFlyer(characterById(profile.selectedCharacter));
const flyerPortraits = renderFlyerPortraits(CHARACTERS);
renderPickers();

let state = "menu"; // menu | flying | over
let distance = 0;
let rings = 0;
let score = 0;
let topSpeed = 0;

function startRun() {
  const map = mapById(profile.selectedMap);
  currentMap = map;
  ensureWorld(map);
  player.applyCharacter(characterById(profile.selectedCharacter));
  player.wind = map.wind ?? 0;
  player.reset();
  setFlyer(characterById(profile.selectedCharacter));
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

  const result = grantRun(profile, {
    mapId: currentMap.id,
    distance,
    rings,
    score,
    finished,
  });
  profile = result.profile;
  saveProfile(profile);

  const best = profile.bestByMap[currentMap.id]?.score ?? score;
  hud.showOver({
    eyebrow: finished ? "Run complete" : "Run over",
    title: finished ? "Valley runout. Butter." : crashTitle(player.crashedInto),
    distance,
    topSpeed,
    rings,
    score,
    best,
    xp: result.xpGained,
    level: profile.level,
    levelUp: result.levelUps > 0,
    unlocks: result.unlocked.map((u) => u.name),
  });
  if (finished) sound.finish();
  else sound.crash();
  renderPickers();
}

document.getElementById("btn-start").addEventListener("click", startRun);
document.getElementById("btn-again").addEventListener("click", startRun);
const soundBtn = document.getElementById("btn-sound");
soundBtn.addEventListener("click", () => {
  const on = sound.toggle();
  hud.setSoundState(on);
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
    hud.update({ speedKmh: player.speed * 3.6, altitude: player.altitude, score, distance, rings });
    sound.setSpeed(player.speed);
    speedLines.update(player, dt);
    chase.update(player, dt);

    if (!player.alive) endRun(false);
    else if (player.finished) endRun(true);
  } else if (state === "menu") {
    // Cinematic vista: high behind the summit, drifting gently, looking down
    // the valley the run will follow.
    const t = now * 0.00018;
    camera.up.set(0, 1, 0);
    camera.position.set(
      player.pos.x + Math.sin(t) * 18,
      player.pos.y + 60,
      player.pos.z + 130 + Math.cos(t) * 12,
    );
    camera.lookAt(player.pos.x, player.pos.y - 90, player.pos.z - 620);
  } else {
    chase.update(player, dt);
  }

  if (flyer) {
    flyer.position.copy(player.pos);
    flyer.quaternion.copy(player.quat);
    updateFlyerModel(flyer, dt, player, now * 0.001);
  }

  // Keep the sky dome centered on the viewer: the course runs far outside its
  // radius, and from outside the dome the sky would render black.
  if (sky?.dome) sky.dome.position.copy(camera.position);
  sky.update(dt);
  snowfall.update(camera, dt, currentMap.climate?.snowfall ?? 0.4, currentMap.wind ?? 1);
  powder.update(player, dt);

  renderer.render(scene, camera);
}

requestAnimationFrame(frame);

// Debug handle for tooling and tests (harmless in production).
window.__summitRush = {
  player,
  get world() { return world; },
  get profile() { return profile; },
  get map() { return currentMap; },
  startRun,
  get state() { return state; },
  xpForLevel,
};
