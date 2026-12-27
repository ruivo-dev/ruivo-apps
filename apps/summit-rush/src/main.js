// Summit Rush - entry point and game loop.
import * as THREE from "../vendor/three.module.js";
import { World, COURSE, centerX, heightAt, applyRockPhoto } from "./world.js";
import { loadRockPhoto, rockPhoto } from "./textures.js";
import { Player, Input } from "./player.js";
import { ChaseCamera } from "./camera.js";
import { createSky } from "./sky.js";
import { SpeedLines } from "./particles.js";
import { Hud } from "./hud.js";
import { Sound } from "./audio.js";
import { CHARACTERS, characterById, liveryColors, PERKS, unlockLabel } from "./characters.js";
import { MAPS, mapById, mapProgressSummary } from "./maps.js";
import { missionsFor, completedMissionIds } from "./missions.js";
import {
  loadProfile,
  saveProfile,
  grantRun,
  isCharacterUnlocked,
  isMapUnlocked,
  xpForLevel,
  medalFor,
  medalTargets,
  starsFor,
  totalStars,
} from "./profile.js";
import { createFlyerModel, updateFlyerModel, disposeFlyerModel } from "./models.js";
import { renderFlyerPortraits } from "./portraits.js";
import { Snowfall, PowderSpray } from "./particles.js";
import { EffectComposer } from "../vendor/postprocessing/EffectComposer.js";
import { RenderPass } from "../vendor/postprocessing/RenderPass.js";
import { ShaderPass } from "../vendor/postprocessing/ShaderPass.js";
import { BloomPass } from "./bloom.js";
import { createSpeedBlurPass, setSpeed as setFxSpeed, speedToAmount } from "./postfx.js";
import { GhostRecorder, GhostPlayer, loadGhost, saveGhost } from "./ghost.js";
import { RaceField } from "./rival.js";
import { dailyEntry, weeklyEntry, todayKey } from "./daily.js";
import { Avalanche } from "./avalanche.js";
import { AdaptiveResolution } from "./quality.js";
import { FlyerCrowd } from "./npcs.js";
import { StyleRank } from "./style.js";
import { Director } from "./director.js";
import { BlobShadow } from "./blob.js";

const canvas = document.getElementById("game");
const bootEl = document.getElementById("boot");
function showBootError(message) {
  if (!bootEl) return;
  bootEl.classList.remove("hidden");
  bootEl.classList.add("boot-error");
  const sub = bootEl.querySelector(".boot-sub");
  if (sub) sub.textContent = message;
}
// antialias: false on purpose: the composer renders to its own targets (the
// default-framebuffer MSAA never applied to the 3D scene) and the final pass
// is a full-screen quad, so MSAA only added a resolve on every frame.
let renderer;
try {
  if (!window.WebGL2RenderingContext) throw new Error("WebGL 2 is not available");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
} catch (err) {
  showBootError("Summit Rush needs WebGL 2. Enable hardware acceleration or open it in a current browser, then reload.");
  throw err;
}
canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  showBootError("The graphics context was lost. Reload the page to keep flying.");
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 7000);
let sky = createSky(scene);
let skyHour = null;

// Final pass: bloom add + ACES tone map + sRGB + CAS sharpen + vignette,
// chromatic split and grain - all in one full-screen pass reading the linear
// HDR scene. Previously OutputPass, bloom composite and grade were three
// separate full-res passes; folding them here saves ~2-3 ms per frame at 1.5x.
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    tBloom: { value: null },
    uBloomStrength: { value: 0 },
    uExposure: { value: renderer.toneMappingExposure },
    uTime: { value: 0 },
    uTexel: { value: new THREE.Vector2(1 / innerWidth, 1 / innerHeight) },
    uSharpen: { value: 0.75 },
    uVignette: { value: 0.55 },
    uGrain: { value: 0.045 },
    uAberration: { value: 0.0006 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBloom;
    uniform float uBloomStrength;
    uniform float uExposure;
    uniform float uTime;
    uniform vec2 uTexel;
    uniform float uSharpen;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uAberration;
    varying vec2 vUv;

    float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }

    // Same ACES filmic curve and sRGB transfer the renderer used to apply
    // through OutputPass.
    vec3 aces(vec3 color) {
      const mat3 ACESInputMat = mat3(
        vec3(0.59719, 0.07600, 0.02840),
        vec3(0.35458, 0.90834, 0.13383),
        vec3(0.04823, 0.01566, 0.83777)
      );
      const mat3 ACESOutputMat = mat3(
        vec3( 1.60475, -0.10208, -0.00327),
        vec3(-0.53108,  1.10813, -0.07276),
        vec3(-0.07367, -0.00605,  1.07602)
      );
      color *= uExposure / 0.6;
      color = ACESInputMat * color;
      vec3 a = color * (color + 0.0245786) - 0.000090537;
      vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
      color = a / b;
      color = ACESOutputMat * color;
      return clamp(color, 0.0, 1.0);
    }
    vec3 oetf(vec3 v) {
      return mix(pow(v, vec3(0.41666)) * 1.055 - vec3(0.055), v * 12.92, vec3(lessThanEqual(v, vec3(0.0031308))));
    }
    vec3 display(vec3 linearColor) {
      return oetf(aces(linearColor));
    }
    // Contrast-adaptive sharpening: never overshoots the local min/max, so it
    // crisps edges without ringing halos.
    vec3 cas(vec3 c, vec3 n, vec3 s, vec3 e, vec3 w) {
      vec3 mn = min(min(min(n, s), min(e, w)), c);
      vec3 mx = max(max(max(n, s), max(e, w)), c);
      vec3 blur = (n + s + e + w) * 0.25;
      return clamp(c + (c - blur) * uSharpen, mn, mx);
    }

    void main() {
      vec2 uv = vUv;
      vec2 dir = uv - 0.5;
      float r2 = dot(dir, dir);
      vec2 off = dir * uAberration * (0.3 + r2 * 2.0);

      // Edge chromatic split on the linear scene, then add the bloom at the
      // centre in linear HDR before tone mapping.
      vec3 lin = vec3(
        texture2D(tDiffuse, uv + off).r,
        texture2D(tDiffuse, uv).g,
        texture2D(tDiffuse, uv - off).b
      );
      vec3 bloom = texture2D(tBloom, uv).rgb * uBloomStrength;
      vec3 col = display(lin + bloom);

      // CAS from the tonemapped neighbours. Bloom is low-frequency so it
      // cancels out of the sharpening high-pass; skipping it in the four
      // extra taps saves four texture fetches.
      vec3 n = display(texture2D(tDiffuse, uv + vec2(0.0, uTexel.y)).rgb);
      vec3 s = display(texture2D(tDiffuse, uv - vec2(0.0, uTexel.y)).rgb);
      vec3 e = display(texture2D(tDiffuse, uv + vec2(uTexel.x, 0.0)).rgb);
      vec3 w = display(texture2D(tDiffuse, uv - vec2(uTexel.x, 0.0)).rgb);
      col = cas(col, n, s, e, w);

      float vig = smoothstep(0.85, 0.25, r2 * 1.4);
      col *= mix(1.0, vig, uVignette);
      float g = rand(uv * 1000.0 + fract(uTime) * 100.0) - 0.5;
      col += g * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// Post chain: scene (linear HDR) -> bloom source (quarter-res) -> optional
// speed streak -> final grade to screen.
const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
composer.addPass(new RenderPass(scene, camera));
const bloom = new BloomPass(new THREE.Vector2(innerWidth, innerHeight), { strength: 0.5, threshold: 0.9, spread: 1.15 });
composer.addPass(bloom);
const speedBlurPass = new ShaderPass(createSpeedBlurPass({ strength: 0.4 }));
composer.addPass(speedBlurPass);
const gradePass = new ShaderPass(GradeShader);
composer.addPass(gradePass);
composer.setSize(innerWidth, innerHeight);

// Quality tier: phones and weak machines skip bloom and heavy post.
const lowPower =
  (matchMedia("(pointer: coarse)").matches && innerWidth < 900) ||
  (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
if (lowPower) {
  bloom.enabled = false;
  // Match the renderer's pixel ratio: at 1x on a 2-3x phone screen the whole
  // image was upscaled and read as blurry. Bloom - the expensive pass - is
  // already off here, so the remaining chain is just the scene + grade.
  composer.setPixelRatio(Math.min(devicePixelRatio, 2));
  speedBlurPass.enabled = false;
}

// Adaptive resolution: start at the sharpest ratio this device can show and
// step down only if frames actually miss the budget (then back up when they
// recover). Trades post pixels, never gameplay.
// Ceiling is full native DPR (capped at 2): with the cheap post chain and
// lean terrain shader, Retina displays can climb from 1.5x toward 2x when
// frames are healthy. The initial ratio is a sane 1.5x (or native on
// low-power devices) so the first frames stay smooth while shaders warm up.
const maxRatio = Math.min(devicePixelRatio, 2);
const resSteps = [...new Set([60, 75, 90, 100, 125, 150, 200].map((v) => v / 100).concat(maxRatio))]
  .filter((r) => r <= maxRatio + 1e-3)
  .sort((a, b) => a - b);
const startRatio = lowPower ? maxRatio : Math.min(devicePixelRatio, 1.5);
let startIndex = resSteps.length - 1;
for (let i = 0; i < resSteps.length; i++) {
  if (resSteps[i] <= startRatio + 1e-3) startIndex = i;
}
// The canvas never needs more pixels than the post chain renders: the final
// pass is a blit of the composer target. Keeping both at the same ratio avoids
// shading millions of wasted pixels on big retina windows.
function applyResolution(ratio) {
  composer.setPixelRatio(ratio);
  renderer.setPixelRatio(Math.min(devicePixelRatio, ratio));
  renderer.setSize(innerWidth, innerHeight);
  gradePass.uniforms.uTexel.value.set(1 / (innerWidth * ratio), 1 / (innerHeight * ratio));
}
const adaptive = new AdaptiveResolution({
  steps: resSteps,
  startIndex,
  onChange: applyResolution,
});
applyResolution(adaptive.ratio);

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
input.attachButtons();
const player = new Player(null, input);
const chase = new ChaseCamera(camera);
const speedLines = new SpeedLines(scene);
const snowfall = new Snowfall(scene);
const powder = new PowderSpray(scene);
const hud = new Hud({
  onPause: () => sound.pause(),
  onResume: () => sound.resume(),
  onRestart: () => startRun(),
  onQuit: () => quitToMenu(),
});
const sound = new Sound();

// Hybrid laptops reveal the touch action buttons on the first touch; coarse
// pointers (phones / tablets) get them from the start.
document.body.classList.toggle("touch-ui", matchMedia("(pointer: coarse)").matches);
addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch" || document.body.classList.contains("touch-ui")) return;
  document.body.classList.add("touch-ui");
  if (hud.playing && !hud.paused) document.getElementById("touch-actions")?.classList.remove("hidden");
}, { capture: true, passive: true });

let world = null;
let builtMapId = null;

// Show gamepad teaching copy whenever a controller is connected.
function detectGamepad() {
  let connected = false;
  try {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    connected = [...pads].some((p) => p && p.connected);
  } catch {}
  document.body.classList.toggle("pad-ui", connected);
}
addEventListener("gamepadconnected", () => detectGamepad());
addEventListener("gamepaddisconnected", () => detectGamepad());
detectGamepad();

function ensureWorld(map, seedOverride = null, keyOverride = null) {
  const key = keyOverride ?? map.id;
  if (world && builtMapId === key) return;
  // Sky first: the terrain bakes its shadows against this hour's sun.
  applyMapSky(map);
  if (world) world.dispose();
  world = new World(scene, seedOverride ?? map.seed, { map, sunDir: sky.palette?.dir });
  world.finishZ = map.finishZ;
  builtMapId = key;
  player.world = world;
  player.reset();
  // Give the GPU time to compile shaders and upload buffers before judging
  // frame times; launch hitches must not cost a sharpness step.
  adaptive.hold(1400);
}

let flyer = null;
function setFlyer(character) {
  if (flyer) {
    scene.remove(flyer);
    disposeFlyerModel(flyer);
  }
  flyer = createFlyerModel(character, liveryColors(character, profile.selectedLivery?.[character.id]));
  scene.add(flyer);
}

function renderPickers() {
  const portraits = flyerPortraits;
  const stars = totalStars(profile);
  hud.renderPickers({
    characters: CHARACTERS.map((c) => {
      const selectedLivery = profile.selectedLivery?.[c.id] || c.liveries?.[0]?.id;
      return {
        id: c.id,
        name: c.name,
        sub: c.tagline,
        portrait: portraits[c.id],
        locked: !isCharacterUnlocked(profile, c.id),
        unlockHint: unlockLabel(c),
        perk: c.perk ? PERKS[c.perk] : null,
        liveries: (c.liveries || []).map((l) => ({
          id: l.id,
          name: l.name,
          color: "#" + liveryColors(c, l.id).suit.toString(16).padStart(6, "0"),
          selected: l.id === selectedLivery,
          locked: stars < l.unlockStars,
          unlockHint: `${l.unlockStars} stars`,
        })),
      };
    }),
    maps: MAPS.map((m) => {
      const p = mapProgressSummary(m, profile);
      const bits = [];
      if (m.hazardKit?.name) bits.push(m.hazardKit.name);
      const foundSecrets = (profile.secrets?.[m.id] || []).length;
      if (foundSecrets) bits.push(`Secrets ${foundSecrets}/4`);
      const doneMissions = completedMissionIds(profile, m.id).size;
      if (doneMissions) bits.push(`Missions ${doneMissions}/3`);
      const raceRec = profile.race?.[m.id];
      if (raceRec?.wins) bits.push(`Race ${raceRec.wins}W`);
      if (raceRec?.bestPlace) bits.push(`Best P${raceRec.bestPlace}`);
      if (profile.landmarks?.[m.id]) bits.push("Landmark ✓");
      const starsArr = starsFor(m, profile.bestByMap?.[m.id] || {});
      const feats = [
        starsArr.every(Boolean),
        doneMissions >= 3,
        foundSecrets >= 4,
        (raceRec?.wins || 0) > 0,
        !!profile.landmarks?.[m.id],
      ].filter(Boolean).length;
      bits.push(feats >= 5 ? "Mastered" : `Mastery ${feats}/5`);
      return {
        id: m.id,
        name: m.name,
        sub: p.bestScore > 0 ? `best ${p.bestScore.toLocaleString("en-US")}` : m.tagline,
        stars: starsFor(m, profile.bestByMap?.[m.id] || {}),
        locked: !isMapUnlocked(profile, m.id),
        unlockHint: `reach level ${m.unlockLevel}`,
        completion: bits.join(" · "),
      };
    }),
    selectedCharacter: profile.selectedCharacter,
    selectedMap: profile.selectedMap,
    secrets: {
      found: (profile.secrets?.[profile.selectedMap] || []).length,
      total: world?.secrets.length || 4,
    },
    missions: missionsFor(mapById(profile.selectedMap)).map((m) => ({
      id: m.id,
      title: m.title,
      xp: m.xp,
      done: completedMissionIds(profile, profile.selectedMap).has(m.templateId),
    })),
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
    onLivery: (liveryId) => {
      const c = characterById(profile.selectedCharacter);
      profile.selectedLivery = { ...(profile.selectedLivery || {}), [c.id]: liveryId };
      saveProfile(profile);
      setFlyer(c);
      const shot = renderFlyerPortraits([c], 320, (ch) => liveryColors(ch, profile.selectedLivery?.[ch.id]));
      if (shot[c.id]) flyerPortraits[c.id] = shot[c.id];
      renderPickers();
    },
  });
  hud.setMenuLevel(profile, stars);
}

// Boot the first mountain and flyer behind the menu.
ensureWorld(currentMap);

// Real scanned rock detail loads in the background and swaps into every
// material that shares the stone texture (nothing blocks the first frame).
let rockPhotoReady = false;
loadRockPhoto().then((photo) => {
  if (photo && applyRockPhoto(photo)) rockPhotoReady = true;
});
setFlyer(characterById(profile.selectedCharacter));
const flyerShadow = new BlobShadow(scene);
const crowd = new FlyerCrowd(scene, lowPower ? 3 : 5, {
  lowPower,
  onEvent: (type) => {
    if (type === "you-passed") {
      hud.announce("YOU PASSED A RIVAL");
      player.chargeSurge(0.1);
      addStyle("rival", 40);
    } else if (type === "rival-passed") {
      hud.announce("RIVAL PASSED YOU");
      addStyle("rival", 15);
    }
  },
});
crowd.reset(player);
const weatherEl = document.getElementById("weather");
const fpsEl = document.getElementById("fps");
const flyerPortraits = renderFlyerPortraits(CHARACTERS, 320, (c) => liveryColors(c, profile.selectedLivery?.[c.id]));
renderPickers();

let state = "menu"; // menu | flying | over
let mode = profile.mode || "descent"; // descent | survival | zen
let distance = 0;
let rings = 0;
let score = 0;
let topSpeed = 0;
let outro = null; // { kind: "crash" | "finish", t } - hit-stop / runout before the summary
let activeDaily = null;
let runMode = "descent"; // mode for the current run (daily always runs standard rules)
let sameTrickRepeats = 0;
let ghostRecorder = null;
let ghostPlayer = null;
let runTime = 0; // seconds of live flight this run
let liveGhostGap = null; // runTime minus the best ghost's time here (- = ahead)
let prevGhostSamples = [];
let prevGhostFinishTime = null;
let finishTime = null;
let finalGhostGap = null;
// Race mode: a pack of named rivals on scheduled lines down the valley.
// Podium places pay score and XP (1st / 2nd / 3rd).
const RACE_REWARDS = [
  { score: 750, xp: 250 },
  { score: 350, xp: 120 },
  { score: 150, xp: 60 },
];
// Sector splits at 25 / 50 / 75 % of the course, against the leader's pace
// (race mode) or your personal-best ghost finish time.
const SECTOR_FRACS = [0.25, 0.5, 0.75];
let raceField = null;
let liveRace = null; // { pos, total, kind, name, gap } or null
let rivalOutcome = null; // final classification once the run ends
let sectorTimes = [];
let sectorSplits = [];
let nextSector = 0;
let sectorTargetTime = null;
let lastLandmark = null;
let landmarkBonus = 0;
let landmarksPassed = 0;
let landmarkAt = 0;
let lowTricks = 0;
let avalanche = null;
let chain = 0; // consecutive rings / near misses
let chainAt = 0;
let ringPoints = 0;
let lastNearMisses = 0;
let stylePoints = 0;
let lastTrick = false;
let trickChain = 0;
let lastTrickAt = 0;
let activeTrickName = "Trick";
let proxMult = 1;
let ridePoints = 0;
let ringLine = 0; // consecutive rings hit in the current line
let expectedRing = 0; // index of the next ring the line needs
let linesCleared = 0;
let longestChain = 1;
let rideTime = 0;
let bestTrick = { name: "", pts: 0 };
let lastTrickEndAt = 0;
let lastTrickName = "";
let landing = null;
let secretXp = 0;
let activeMissions = [];
let riskyRings = 0;
let tricksLanded = 0;
let avalancheOutran = 0;
let lowLineTime = 0;
let kickerCooldown = 0;
const LINE_LEN = 5;
const style = new StyleRank();
let styleSustain = 0;
let director = null;
const CHAIN_WINDOW = 5000; // ms to keep a chain alive
const CHAIN_MAX = 8;

// Seconds into the ghost's run when it was at course position z. Ghost
// samples are [t, x, y, z, qx, qy, qz, qw] at 10 Hz; z falls along the
// course, so scan for the bracket and interpolate. Null if the ghost never
// reached that far (its run ended behind there).
function ghostTimeAtZ(samples, z) {
  if (!samples?.length) return null;
  if (z >= samples[0][3]) return 0;
  for (let i = 1; i < samples.length; i++) {
    const b = samples[i];
    if (b[3] <= z) {
      const a = samples[i - 1];
      const span = a[3] - b[3];
      const k = span > 0.01 ? (a[3] - z) / span : 0;
      return a[0] + (b[0] - a[0]) * k;
    }
  }
  return null;
}

// 1 -> 1st, 2 -> 2nd, 3 -> 3rd, 11 -> 11th ...
function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

// Two tricks landed back to back get a combo name and a bonus.
const COMBO_NAMES = {
  "Barrel roll|Backflip": "Corkscrew",
  "Barrel roll|Frontflip": "Misty",
  "Backflip|Barrel roll": "Rodeo",
  "Frontflip|Barrel roll": "Bio",
};
function comboTitle(prev, next) {
  if (!prev) return next;
  if (prev === next) return `Double ${next.toLowerCase()}`;
  return COMBO_NAMES[`${prev}|${next}`] || `${prev} + ${next}`;
}

// How you cross the finish line: low, level, flared and fast lands clean.
function gradeLanding(p) {
  let n = 0;
  if (p.altitude < 60) n += 2;
  else if (p.altitude < 140) n += 1;
  if (Math.abs(p.roll) < 0.3) n += 1;
  if (p.input?.flare) n += 2;
  else if (p.pitch > 0.15) n += 1;
  if (p.speed > 35) n += 1;
  if (n >= 5) return { id: "butter", label: "Butter landing", bonus: 400 };
  if (n >= 4) return { id: "clean", label: "Clean landing", bonus: 250 };
  if (n >= 2) return { id: "rough", label: "Rough landing", bonus: 100 };
  return { id: "splat", label: "Splat landing", bonus: 0 };
}

function chainMultiplier() {
  return Math.max(1, Math.min(chain, CHAIN_MAX));
}

// Style events feed the rank meter; a rank-up announces and tops up flow.
function addStyle(type, amount) {
  const res = style.add(type, amount);
  if (res.rankedUp) {
    hud.announce(`STYLE ${res.rank.id}`);
    player.chargeSurge(0.2);
  }
}

// Mid-run mission check: completing one flashes and tops up the flow meter.
const missionStats = { rings: 0, riskyRings: 0, tricks: 0, lines: 0, rideTime: 0, avalancheOutran: 0, lowLineTime: 0, topSpeed: 0 };
function checkMissions() {
  if (runMode === "zen" || activeDaily) return;
  Object.assign(missionStats, {
    rings,
    riskyRings,
    tricks: tricksLanded,
    lines: linesCleared,
    landmarks: landmarksPassed,
    rideTime,
    avalancheOutran,
    lowLineTime,
    topSpeed,
  });
  for (const m of activeMissions) {
    if (m.completed) continue;
    if ((missionStats[m.metric] || 0) < m.target) continue;
    m.completed = true;
    m.newly = true;
    const withLandmark = lastLandmark && m.metric === "landmarks";
    hud.flashRing(withLandmark ? `MISSION ${m.title} · ${lastLandmark.toUpperCase()} +500` : `MISSION ${m.title}`);
    player.chargeSurge(0.2);
  }
}

function startRun(daily = null) {
  activeDaily = daily;
  runMode = daily ? "descent" : mode;
  const map = daily ? daily.map : mapById(profile.selectedMap);
  currentMap = map;
  if (daily) ensureWorld(map, daily.seed, `${daily.kind === "weekly" ? "weekly" : "daily"}:${daily.date}`);
  else ensureWorld(map);
  player.applyCharacter(characterById(profile.selectedCharacter));
  player.wind = map.wind ?? 0;
  player.mapMod = map.mods || {};
  player.zen = runMode === "zen";
  player.reset();
  // Challenge modifiers apply on top of the map's normal flight feel.
  player.tailwind = activeDaily?.modifier?.tailwind || 0;
  setFlyer(characterById(profile.selectedCharacter));
  distance = 0;
  rings = 0;
  score = 0;
  topSpeed = 0;
  outro = null;
  chain = 0;
  chainAt = 0;
  ringPoints = 0;
  lastNearMisses = 0;
  stylePoints = 0;
  lastTrick = false;
  trickChain = 0;
  lastTrickAt = -Infinity;
  proxMult = 1;
  ridePoints = 0;
  ringLine = 0;
  expectedRing = 0;
  linesCleared = 0;
  longestChain = 1;
  rideTime = 0;
  bestTrick = { name: "", pts: 0 };
  lastTrickEndAt = -Infinity;
  lastTrickName = "";
  landing = null;
  runTime = 0;
  liveGhostGap = null;
  finishTime = null;
  finalGhostGap = null;
  prevGhostSamples = [];
  prevGhostFinishTime = null;
  liveRace = null;
  rivalOutcome = null;
  sectorTimes = [];
  sectorSplits = [];
  nextSector = 0;
  sectorTargetTime = null;
  lastLandmark = null;
  landmarkBonus = 0;
  landmarksPassed = 0;
  landmarkAt = 0;
  lowTricks = 0;
  sameTrickRepeats = 0;
  secretXp = 0;
  riskyRings = 0;
  tricksLanded = 0;
  avalancheOutran = 0;
  lowLineTime = 0;
  kickerCooldown = 0;
  style.reset();
  styleSustain = 0;
  director = new Director({
    crowd,
    hasSnow: (currentMap.climate?.snowfall ?? 0) > 0.05,
    onCue: (cue) => hud.announce(cue),
  });
  // Three goals for this mountain; ones already earned stay checked.
  const doneMissions = completedMissionIds(profile, currentMap.id);
  activeMissions = missionsFor(currentMap).map((m) => ({ ...m, completed: doneMissions.has(m.templateId) }));
  crowd.reset(player);

  // Personal-best ghost (skipped on daily runs: different seed each day).
  // Its finish time is the split to beat; the HUD shows the live delta.
  const prevGhost = daily ? null : loadGhost(map.id);
  prevGhostSamples = prevGhost?.samples || [];
  prevGhostFinishTime = prevGhostSamples.length > 1 ? ghostTimeAtZ(prevGhostSamples, map.finishZ) : null;
  ghostPlayer?.dispose();
  ghostPlayer = new GhostPlayer(
    scene,
    characterById(profile.selectedCharacter),
    prevGhost,
  );
  ghostRecorder = new GhostRecorder();

  // Avalanche set piece: one chase stretch per mountain.
  avalanche?.dispose();
  avalanche = runMode === "zen" ? null : new Avalanche(scene, world, {
    speed: (runMode === "survival" ? 52 : 48) + (currentMap.difficulty || 1) * 2,
  });
  if (avalanche) avalanche.baseSpeed = avalanche.speed;
  if (avalanche && runMode === "survival") {
    // No breathing room: the wall is already rolling at the start.
    avalanche.active = true;
    avalanche.justStarted = true;
    avalanche.frontZ = player.pos.z + 150;
    avalanche.gap = 150;
    avalanche._prevGap = 150;
    avalanche.group.visible = true;
  }

  // Secrets are per-map collectibles; daily runs use another layout so they
  // are hidden there.
  const foundSecrets = new Set(profile.secrets?.[currentMap.id] || []);
  for (const sec of world.secrets) {
    sec.found = !activeDaily && foundSecrets.has(sec.id);
    sec.group.visible = !activeDaily && !sec.found;
  }

  // Race mode: put a whole pack on the grid, otherwise make sure no
  // leftover racer is still on the course from an earlier race.
  if (runMode === "race") {
    raceField ??= new RaceField(scene);
    raceField.start(map, profile.selectedCharacter, lowPower ? 4 : 5, world);
  } else {
    raceField?.stop();
  }

  adaptive.hold(600);
  chase.snap(player);
  hud.showStart(false);
  hud.hideOver();
  hud.setPlaying(true);
  // Drop focus from the hidden poster so keyboard flight input is live.
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  if (runMode === "race" && raceField?.active) {
    const target = raceField.pacesetterTime || 0;
    sectorTargetTime = null;
    hud.flashRing(`RACE · ${raceField.total} RACERS${target ? ` · PACE ${fmtTime(target)}` : ""}`);
  } else if (prevGhostFinishTime != null) {
    sectorTargetTime = prevGhostFinishTime;
  }
  const firstRun = !profile.settings?.tutorialSeen;
  if (firstRun) {
    hud.showTutorial();
    profile.settings = { ...(profile.settings || {}), tutorialSeen: true };
    saveProfile(profile);
  } else {
    hud.hideTutorial();
  }
  if (daily) {
    const mod = daily.modifier;
    const kind = daily.kind === "weekly" ? "weekly" : "daily";
    hud.showHint(`challenge:${kind}:${daily.date}`, `${kind === "weekly" ? "Weekly" : "Daily"} challenge · fixed seed${mod ? ` · ${mod.name}: ${mod.desc}` : ""}`, 5600);
  } else if (runMode === "survival" && !firstRun) {
    hud.flashRing("SURVIVAL · OUTRUN THE AVALANCHE");
  } else if (!firstRun && currentMap.hazardKit?.name && runMode !== "race") {
    hud.showHint(`map-kit:${currentMap.id}`, `${currentMap.name} · ${currentMap.hazardKit.name}`, 3600);
  }
  if (!firstRun && document.body.classList.contains("touch-ui")) {
    if (runMode !== "race" && !daily) hud.showHint("touch-controls", "Drag to steer · hold Tuck / Flare · tap Roll / Flip twice for the other way", 5200);
  }
  sound.ensure();
  state = "flying";
}

function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Leave the run and return to the start screen without a page reload.
function quitToMenu() {
  if (state !== "flying" && state !== "over") return;
  outro = null;
  activeDaily = null;
  hud.setPlaying(false);
  avalanche?.dispose();
  avalanche = null;
  raceField?.stop();
  liveRace = null;
  ghostRecorder = null;
  ghostPlayer?.dispose();
  ghostPlayer = null;
  state = "menu";
  player.reset();
  player.world = world;
  chase.snap(player);
  hud.showStart(true);
  hud.hideOver();
  renderPickers();
  sound.setSpeed(0);
  sound.resume?.();
}

function crashTitle(kind) {
  if (kind === "tree") return "Hugged a pine. Tightly.";
  if (kind === "rock") return "Rock: 1, wingsuit: 0.";
  if (kind === "arch") return "Clipped the arch.";
  if (kind === "tower") return "Tower: 1, wingsuit: 0.";
  if (kind === "rotor") return "Chopped by the mountain.";
  if (kind === "ice") return "Frozen solid by falling ice.";
  if (kind === "avalanche") return "Buried. The mountain wins.";
  return "Splatted on the ridge.";
}

function endRun(finished) {
  state = "over";
  const wasDaily = !!activeDaily;
  const dailyKind = activeDaily?.kind || "daily";
  const dailyDate = activeDaily?.date ?? null;
  const prevBestScore = profile.bestByMap?.[currentMap.id]?.score ?? 0;
  const prevDailyBest = wasDaily && dailyKind === "daily" && profile.daily?.date === dailyDate
    ? profile.daily.best || 0
    : wasDaily && dailyKind === "weekly" && profile.weekly?.date === dailyDate
      ? profile.weekly.best || 0
      : 0;
  // Race outcome: every rival runs on a fixed schedule, so your place is
  // just where your finish clock falls in the pack's finish times. Podium
  // places pay score and XP and go on the per-mountain record; a crash is
  // a DNF and counts as a loss.
  rivalOutcome = null;
  let raceReward = null;
  if (runMode === "race" && raceField?.active) {
    rivalOutcome = raceField.outcome(finished, finishTime);
    profile.race = profile.race || {};
    const rec = profile.race[currentMap.id] || { wins: 0, losses: 0, podiums: 0, bestPlace: 0, best: 0 };
    if (rivalOutcome?.dnf) {
      rec.losses = (rec.losses || 0) + 1;
    } else if (rivalOutcome) {
      rec.bestPlace = rec.bestPlace ? Math.min(rec.bestPlace, rivalOutcome.place) : rivalOutcome.place;
      if (rivalOutcome.place <= 3) rec.podiums = (rec.podiums || 0) + 1;
      if (rivalOutcome.won) {
        rec.wins = (rec.wins || 0) + 1;
        rec.best = Math.max(rec.best || 0, rivalOutcome.margin);
      } else {
        rec.losses = (rec.losses || 0) + 1;
      }
      raceReward = RACE_REWARDS[rivalOutcome.place - 1] || null;
    }
    profile.race[currentMap.id] = rec;
  }
  const rivalBonus = raceReward?.score ?? 0;
  raceField?.stop();
  liveRace = null;
  // Bank the finishing rank, the landing and any race win: mastery of the
  // whole run is worth points, and the score was last computed in the loop.
  score += style.index * 400 + (finished && landing ? landing.bonus : 0) + rivalBonus;
  // Survival keeps its own per-mountain distance/score record.
  let survivalRecord = false;
  let survivalBest = null;
  if (runMode === "survival" && !wasDaily) {
    profile.survival = profile.survival || {};
    const prev = profile.survival[currentMap.id] || { distance: 0, score: 0 };
    survivalRecord = Math.round(distance) > (prev.distance || 0) && distance > 0;
    profile.survival[currentMap.id] = {
      distance: Math.max(prev.distance || 0, Math.round(distance)),
      score: Math.max(prev.score || 0, Math.round(score)),
    };
    survivalBest = profile.survival[currentMap.id].distance;
    saveProfile(profile);
  }
  outro = null;
  hud.setPlaying(false);
  avalanche?.dispose();
  avalanche = null;

  // Daily runs keep their own history and never touch the map record book
  // or the personal-best ghost.
  if (!wasDaily && runMode !== "zen") saveGhost(currentMap.id, score, ghostRecorder?.samples || []);
  ghostRecorder = null;
  ghostPlayer?.dispose();
  ghostPlayer = null;

  if (wasDaily) {
    const nextBest = Math.max(prevDailyBest, score);
    const modId = activeDaily?.modifier?.id || null;
    if (dailyKind === "weekly") {
      const history = Array.isArray(profile.weekly?.history) ? profile.weekly.history.slice() : [];
      const existing = history.findIndex((h) => h.date === dailyDate);
      if (existing >= 0) history[existing] = { date: dailyDate, best: nextBest, modifier: modId };
      else history.push({ date: dailyDate, best: nextBest, modifier: modId });
      profile.weekly = { date: dailyDate, best: nextBest, modifier: modId, history: history.slice(-8) };
    } else {
      const history = Array.isArray(profile.daily?.history) ? profile.daily.history.slice() : [];
      const existing = history.findIndex((h) => h.date === dailyDate);
      if (existing >= 0) history[existing] = { date: dailyDate, best: nextBest, modifier: modId };
      else history.push({ date: dailyDate, best: nextBest, modifier: modId });
      profile.daily = { date: dailyDate, best: nextBest, modifier: modId, history: history.slice(-14) };
    }
    activeDaily = null;
    // Keep the poster chips and briefing/history line current after a run.
    renderDaily();
    renderWeekly();
  }

  const newMissions = runMode === "zen" || wasDaily ? [] : activeMissions.filter((m) => m.newly);
  const missionXp = newMissions.reduce((sum, m) => sum + m.xp, 0);
  const result = grantRun(profile, {
    mapId: currentMap.id,
    distance,
    rings,
    score,
    topSpeed,
    finished,
    missions: newMissions.map((m) => m.templateId),
    missionXp,
    secretXp: runMode === "zen" || wasDaily ? 0 : secretXp,
    raceXp: raceReward?.xp ?? 0,
    casual: runMode === "zen",
    daily: wasDaily,
  });
  profile = result.profile;
  saveProfile(profile);

  const best = profile.bestByMap?.[currentMap.id]?.score ?? score;
  const targets = medalTargets(currentMap);
  const casual = runMode === "zen";
  const recordable = !casual && !wasDaily;
  const medal = recordable && finished ? medalFor(currentMap, score) : null;
  let medalNext = 0;
  let medalNextLabel = "Bronze";
  if (recordable) {
    if (medal === "bronze") { medalNext = targets.silver; medalNextLabel = "Silver"; }
    else if (medal === "silver") { medalNext = targets.gold; medalNextLabel = "Gold"; }
    else if (!medal) { medalNext = targets.bronze; medalNextLabel = "Bronze"; }
  }
  const personal = finished && recordable && score > prevBestScore;
  hud.showOver({
    eyebrow: wasDaily ? `${dailyKind === "weekly" ? "Weekly" : "Daily"} · ${dailyDate}` : finished ? "Run complete" : "Run over",
    title: finished ? (landing?.label ?? "Valley runout") : crashTitle(player.crashedInto),
    distance,
    topSpeed,
    rings,
    score,
    best,
    mapId: currentMap.id,
    medal,
    medalNext,
    medalNextLabel,
    xp: result.xpGained,
    level: profile.level,
    levelUp: result.levelUps > 0,
    unlocks: result.unlocked.map((u) => u.name),
    finished,
    casual,
    recorded: recordable,
    modeLabel: MODE_LABELS[runMode] || "",
    dailyDate: wasDaily ? dailyDate : null,
    dailyBest: wasDaily ? (dailyKind === "weekly" ? profile.weekly?.best ?? score : profile.daily?.best ?? score) : score,
    challengeLabel: dailyKind === "weekly" ? "Weekly" : "Daily",
    personal,
    highlights: [
      ...newMissions.map((m) => `✓ ${m.title} +${m.xp} XP`),
      secretXp && !casual && !wasDaily ? `${secretXp / 250} secret${secretXp > 250 ? "s" : ""} +${secretXp} XP` : null,
      finished && landing ? `${landing.label} +${landing.bonus}` : null,
      finished && finalGhostGap != null
        ? finalGhostGap <= -0.05
          ? `Beat your ghost by ${(-finalGhostGap).toFixed(2)}s`
          : finalGhostGap >= 0.05
            ? `Ghost ahead by ${finalGhostGap.toFixed(2)}s`
            : "Matched your ghost"
        : null,
      finished && sectorSplits.some((v) => v != null)
        ? `Sectors ${sectorSplits.map((v) => (v == null ? "–" : `${v <= 0 ? "-" : "+"}${Math.abs(v).toFixed(1)}s`)).join(" / ")}`
        : finished && sectorTimes.length >= 3
          ? `Sectors ${sectorTimes.slice(0, 3).map((v) => `${v.toFixed(1)}s`).join(" / ")}`
          : null,
      lastLandmark ? `Landmark gate: ${lastLandmark} +500` : null,
      lowTricks ? `Low tricks ×${lowTricks} +50%` : null,
      rivalOutcome
        ? rivalOutcome.dnf
          ? `DNF · ${rivalOutcome.winnerName} took the win`
          : rivalOutcome.won
            ? `${ordinal(rivalOutcome.place)} of ${rivalOutcome.total} · Beat ${rivalOutcome.name} by ${rivalOutcome.margin.toFixed(1)}s +${rivalBonus}`
            : `${ordinal(rivalOutcome.place)} of ${rivalOutcome.total} · ${rivalOutcome.name} beat you by ${rivalOutcome.margin.toFixed(1)}s${rivalBonus ? ` +${rivalBonus}` : ""}`
        : null,
      style.index > 0 ? `style ${style.rank.id} +${style.index * 400}` : null,
      bestTrick.pts ? `${bestTrick.name} +${bestTrick.pts.toLocaleString("en-US")}` : null,
      longestChain >= 2 ? `chain ×${Math.min(longestChain, CHAIN_MAX)}` : null,
      linesCleared ? `${linesCleared} line${linesCleared === 1 ? "" : "s"} cleared` : null,
      rideTime > 0.5 ? `avalanche ride ${rideTime.toFixed(0)}s` : null,
      wasDaily ? `${dailyKind === "weekly" ? "Weekly" : "Daily"} best only — map records unchanged` : null,
      runMode === "survival"
        ? (survivalRecord ? `Survival record ${Math.round(distance)} m` : survivalBest ? `Survival best ${survivalBest} m` : "Survival run")
        : null,
    ].filter(Boolean),
  });
  if (finished) sound.finish();
  else sound.crash();
  renderPickers();
}

document.getElementById("btn-start").addEventListener("click", () => startRun());
document.getElementById("btn-again").addEventListener("click", () => startRun());

// Mode picker: Descent (standard), Survival (avalanche from the first metre),
// Zen (no crashes, no avalanche).
const MODE_DESCRIPTIONS = {
  descent: "Full descent: avalanche set piece, missions, secrets and records.",
  survival: "The avalanche starts on your tail — stay fast and survive as far as you can.",
  race: "Six racers on the grid. Beat the pack to the bottom for podium rewards.",
  zen: "Practice mode: no crashes, no avalanche, no records or rewards.",
};
const MODE_LABELS = { descent: "Descent", survival: "Survival", race: "Race", zen: "Zen" };
const modeBtns = [...document.querySelectorAll(".mode-btn")];
function setMode(m) {
  mode = m;
  profile.mode = m;
  saveProfile(profile);
  for (const b of modeBtns) {
    const on = b.dataset.mode === m;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-pressed", String(on));
  }
  const desc = document.getElementById("mode-desc");
  if (desc) desc.textContent = MODE_DESCRIPTIONS[m] || "";
  const launch = document.getElementById("btn-start");
  if (launch) {
    launch.textContent = m === "survival" ? "Survive ↟" : m === "race" ? "Race ↟" : m === "zen" ? "Cruise ↟" : "Launch ↟";
  }
}
for (const b of modeBtns) b.addEventListener("click", () => setMode(b.dataset.mode));
setMode(mode);
const soundBtn = document.getElementById("btn-sound");
soundBtn.addEventListener("click", () => {
  const on = sound.toggle();
  hud.setSoundState(on);
});
addEventListener("keydown", (e) => {
  if (e.code === "KeyF" && !e.repeat) fpsEl?.classList.toggle("hidden");
  if (state === "over" && (e.code === "Enter" || e.code === "Space" || e.code === "KeyR")) {
    const el = document.activeElement;
    const onControl = el && el !== document.body && document.getElementById("over")?.contains(el) &&
      ["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA"].includes(el.tagName);
    if (onControl && (e.code === "Enter" || e.code === "Space")) return;
    startRun();
  }
  if (state === "over" && e.code === "Escape") quitToMenu();
});
document.getElementById("btn-menu")?.addEventListener("click", () => quitToMenu());

// Daily challenge: one mountain + seed per day, shared by everyone.
const dailyBtn = document.getElementById("btn-daily");
const weeklyBtn = document.getElementById("btn-weekly");
function renderDaily() {
  const d = dailyEntry();
  const best = profile.daily?.date === d.date ? profile.daily.best : 0;
  // Count a consecutive-day streak from stored daily history.
  const played = new Set((profile.daily?.history || []).map((h) => h?.date).filter(Boolean));
  if (best) played.add(d.date);
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 60; i++) {
    const key = todayKey(cursor);
    if (played.has(key)) {
      streak++;
    } else if (i > 0 || !played.has(todayKey(new Date(cursor.getTime() - 86400000)))) {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  const shortDate = d.date.slice(5);
  hud.setDaily(`Daily · ${shortDate} · ${d.map.name}${best ? ` · ${best.toLocaleString("en-US")}` : ""}`);
  if (dailyBtn) dailyBtn.title = `Daily ${d.date} · ${d.map.name} · ${d.modifier.name}: ${d.modifier.desc}${streak > 1 ? ` · ${streak}-day streak` : ""}`;
  renderChallengeBrief();
}
function renderWeekly() {
  const w = weeklyEntry();
  const best = profile.weekly?.date === w.date ? profile.weekly.best : 0;
  const el = document.getElementById("btn-weekly");
  if (!el) return;
  el.textContent = `Weekly · ${w.date.split("-")[1]} · ${w.map.name}${best ? ` · ${best.toLocaleString("en-US")}` : ""}`;
  el.title = `Weekly ${w.date} · ${w.map.name} · ${w.modifier.name}: ${w.modifier.desc}`;
  renderChallengeBrief();
}
function renderChallengeBrief() {
  const el = document.getElementById("challenge-brief");
  if (!el) return;
  const d = dailyEntry();
  const w = weeklyEntry();
  const dailyBest = profile.daily?.date === d.date ? profile.daily.best : 0;
  const weeklyBest = profile.weekly?.date === w.date ? profile.weekly.best : 0;
  const dHist = (profile.daily?.history || []).slice(-3).reverse()
    .map((h) => `${h.date.slice(5)} ${Number(h.best || 0).toLocaleString("en-US")}`).join(" · ");
  const wHist = (profile.weekly?.history || []).slice(-2).reverse()
    .map((h) => `${h.date} ${Number(h.best || 0).toLocaleString("en-US")}`).join(" · ");
  const parts = [
    `<b>Daily</b> ${d.date.slice(5)} · ${d.map.name} · ${d.modifier.name} (${d.modifier.short})${dailyBest ? ` · best ${dailyBest.toLocaleString("en-US")}` : ""}${dHist ? ` · recent ${dHist}` : ""}`,
    `<b>Weekly</b> ${w.date} · ${w.map.name} · ${w.modifier.name} (${w.modifier.short})${weeklyBest ? ` · best ${weeklyBest.toLocaleString("en-US")}` : ""}${wHist ? ` · recent ${wHist}` : ""}`,
  ];
  el.innerHTML = parts.map((t) => `<span>${t}</span>`).join("<br>");
}
dailyBtn?.addEventListener("click", () => startRun(dailyEntry()));
weeklyBtn?.addEventListener("click", () => startRun(weeklyEntry()));
renderDaily();
renderWeekly();

// Settings sheet: tuning persisted in profile.settings, applied live to the
// input, chase camera, audio and motion. With no explicit choice, reduced
// motion follows the operating system's preference.
const prefersReduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SETTINGS_DEFAULTS = { sens: 1, invertPitch: false, fov: 0, dist: 1, shake: 1, volume: 0.8 };
const numOr = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const clamp = THREE.MathUtils.clamp;
function settingsValue(key) {
  const raw = profile.settings?.[key];
  if (key === "invertPitch") return !!raw;
  const d = SETTINGS_DEFAULTS[key];
  const v = raw == null ? d : numOr(raw, d);
  if (key === "sens") return clamp(v, 0.5, 1.6);
  if (key === "fov") return clamp(v, -8, 10);
  if (key === "dist") return clamp(v, 0.75, 1.4);
  if (key === "shake") return clamp(v, 0, 1.5);
  if (key === "volume") return clamp(v, 0, 1);
  return v;
}
function syncSettingsUI() {
  const s = {
    sens: settingsValue("sens"),
    invertPitch: settingsValue("invertPitch"),
    fov: settingsValue("fov"),
    dist: settingsValue("dist"),
    shake: settingsValue("shake"),
    volume: settingsValue("volume"),
  };
  const set = (id, prop, val) => {
    const el = document.getElementById(id);
    if (el && el[prop] !== val) el[prop] = val;
  };
  set("set-sens", "value", String(s.sens));
  set("set-invert", "checked", s.invertPitch);
  set("set-fov", "value", String(s.fov));
  set("set-dist", "value", String(s.dist));
  set("set-shake", "value", String(s.shake));
  set("set-volume", "value", String(s.volume));
  set("set-motion", "checked", !!player.reduceMotion);
  const out = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  out("set-sens-val", `${s.sens.toFixed(2)}×`);
  out("set-fov-val", `${s.fov > 0 ? "+" : ""}${Math.round(s.fov)}°`);
  out("set-dist-val", `${s.dist.toFixed(2)}×`);
  out("set-shake-val", `${Math.round(s.shake * 100)}%`);
  out("set-volume-val", `${Math.round(s.volume * 100)}%`);
}
function applySettings() {
  const storedReduceMotion = profile.settings?.reducedMotion;
  player.reduceMotion = storedReduceMotion == null ? prefersReduceMotion : !!storedReduceMotion;
  input.sensitivity = settingsValue("sens");
  input.invertPitch = settingsValue("invertPitch");
  chase.fovOffset = settingsValue("fov");
  chase.distance = settingsValue("dist");
  chase.shakeScale = settingsValue("shake");
  sound.setVolume(settingsValue("volume"));
  hud.setMotionState(player.reduceMotion);
  syncSettingsUI();
}
function updateSetting(key, value) {
  profile.settings = { ...(profile.settings || {}), [key]: value };
  saveProfile(profile);
  applySettings();
}
applySettings();
const settingsOverlay = document.getElementById("settings");
let settingsReturnFocus = null;
function settingsOpen() {
  return !!settingsOverlay && !settingsOverlay.classList.contains("hidden");
}
function openSettings() {
  if (!settingsOverlay || settingsOpen()) return;
  settingsReturnFocus = document.activeElement;
  syncSettingsUI();
  // Only one modal announces itself at a time: hand aria-modal over from pause.
  const pause = document.getElementById("pause");
  if (pause && !pause.classList.contains("hidden")) {
    pause.removeAttribute("aria-modal");
    pause.setAttribute("aria-hidden", "true");
  }
  settingsOverlay.classList.remove("hidden");
  document.getElementById("set-sens")?.focus({ preventScroll: true });
}
function closeSettings() {
  if (!settingsOpen()) return;
  settingsOverlay.classList.add("hidden");
  const pause = document.getElementById("pause");
  if (pause && !pause.classList.contains("hidden")) {
    pause.removeAttribute("aria-hidden");
    pause.setAttribute("aria-modal", "true");
  }
  if (settingsReturnFocus?.isConnected) settingsReturnFocus.focus({ preventScroll: true });
  settingsReturnFocus = null;
}

// ------------------------------------------------ gamepad menu navigation
function padFocusables(container) {
  if (!container) return [];
  return [...container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((el) => el.offsetParent !== null);
}
function padMoveFocus(container, dx, dy) {
  const list = padFocusables(container);
  if (!list.length) return;
  const active = document.activeElement;
  if (!active || !list.includes(active)) {
    list[0].focus({ preventScroll: true });
    return;
  }
  // A focused range responds to left/right directly (like arrow keys).
  if (dx && active.tagName === "INPUT" && active.type === "range") {
    const step = Number(active.step) || 0.1;
    const min = Number(active.min);
    const max = Number(active.max);
    const next = clamp((Number(active.value) || 0) + dx * step, min, max);
    active.value = String(+next.toFixed(4));
    active.dispatchEvent(new Event("input", { bubbles: true }));
    active.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const ar = active.getBoundingClientRect();
  let best = null;
  let bestScore = Infinity;
  for (const el of list) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2 - (ar.left + ar.width / 2);
    const cy = r.top + r.height / 2 - (ar.top + ar.height / 2);
    const along = cx * dx + cy * dy;
    if (along <= 2) continue;
    const perp = Math.abs(cx * dy - cy * dx);
    const score = along + perp * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (!best) {
    // Wrap around to the furthest item in the opposite direction.
    let far = null;
    let farDot = -Infinity;
    for (const el of list) {
      if (el === active) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2 - (ar.left + ar.width / 2);
      const cy = r.top + r.height / 2 - (ar.top + ar.height / 2);
      const dot = -(cx * dx + cy * dy);
      if (dot > farDot) { farDot = dot; far = el; }
    }
    best = far;
  }
  best?.focus({ preventScroll: true });
}
function handlePadNav() {
  const nav = input.padNav;
  input.padNav = null;
  if (!nav) return;
  let container = null;
  if (settingsOpen()) container = document.querySelector("#settings .panel");
  else if (hud.isTutorialOpen()) container = document.getElementById("onboard");
  else if (state === "flying" && hud.paused) container = document.getElementById("pause");
  else if (state === "flying") return;
  else if (state === "over") container = document.querySelector("#over .panel");
  else if (state === "menu") container = document.querySelector(".poster");
  if (!container) return;
  if (nav.back) {
    if (settingsOpen()) { closeSettings(); return; }
    if (hud.isTutorialOpen()) { hud.hideTutorial(); return; }
    if (state === "flying" && hud.paused) { hud.resume(); return; }
    return;
  }
  if (nav.confirm) {
    const active = document.activeElement;
    if (active && container.contains(active)) {
      if (active.tagName === "INPUT" && (active.type === "range" || active.type === "checkbox")) {
        if (active.type === "checkbox") active.click();
        return;
      }
      active.click();
      return;
    }
    padFocusables(container)[0]?.focus({ preventScroll: true });
    return;
  }
  if (nav.x || nav.y) padMoveFocus(container, nav.x, nav.y);
}
document.getElementById("btn-settings")?.addEventListener("click", openSettings);
document.getElementById("btn-pause-settings")?.addEventListener("click", openSettings);
document.getElementById("btn-settings-close")?.addEventListener("click", closeSettings);
settingsOverlay?.addEventListener("click", (e) => {
  if (e.target === settingsOverlay) closeSettings();
});
addEventListener("keydown", (e) => {
  if (e.code === "Escape" && settingsOpen()) {
    e.preventDefault();
    closeSettings();
  }
});
document.getElementById("btn-settings-reset")?.addEventListener("click", () => {
  // Reset tuning only; keep tutorialSeen and any other bookkeeping flags.
  const keep = { ...(profile.settings || {}) };
  delete keep.sens; delete keep.invertPitch; delete keep.fov;
  delete keep.dist; delete keep.shake; delete keep.volume;
  keep.reducedMotion = prefersReduceMotion;
  profile.settings = keep;
  saveProfile(profile);
  applySettings();
});
for (const el of settingsOverlay?.querySelectorAll("[data-set]") || []) {
  const key = el.dataset.set;
  const read = () => {
    if (el.type === "checkbox") return el.checked;
    return numOr(el.value, SETTINGS_DEFAULTS[key] ?? 0);
  };
  el.addEventListener("input", () => updateSetting(key, read()));
  el.addEventListener("change", () => updateSetting(key, read()));
}
document.getElementById("btn-motion")?.addEventListener("click", () => {
  updateSetting("reducedMotion", !player.reduceMotion);
});

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  applyResolution(adaptive.ratio);
});

let last = performance.now();
let bootHidden = false;
let fpsAcc = 0;
let fpsFrames = 0;
let fpsAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = Math.max(0, (now - last) / 1000);
  const rawDt = Math.min(realDt, 0.05);
  last = now;
  input.update();

  // Gamepad Start closes the top modal or toggles pause in flight, and starts
  // a run from the menu/summary. Face buttons drive the menus (handlePadNav).
  if (input.padPause) {
    input.padPause = false;
    if (settingsOpen()) closeSettings();
    else if (hud.isTutorialOpen()) hud.hideTutorial();
    else if (state === "flying") {
      if (hud.paused) hud.resume();
      else hud.requestPause();
    } else if (state === "menu" || state === "over") {
      startRun();
    }
  }
  handlePadNav();

  // True pause: freeze the simulation, timers, rivals, ghost, avalanche,
  // weather, audio and adaptive sampling. The frozen frame stays on screen.
  if (state === "flying" && (hud.paused || hud.isTutorialOpen())) {
    gradePass.uniforms.uTime.value = now * 0.001;
    composer.render();
    return;
  }

  // Adaptive sampling uses the true frame time (not the 50 ms simulation
  // clamp) so single long hitches are visible to its trimmed window.
  adaptive.sample(realDt * 1000);
  // Live fps + the ratio the adaptive scaler is using.
  fpsAcc += rawDt;
  fpsFrames++;
  if (now - fpsAt > 250) {
    const fps = fpsFrames / Math.max(fpsAcc, 1e-3);
    if (fpsEl) fpsEl.textContent = `${Math.round(fps)} FPS · ${adaptive.ratio.toFixed(2)}x`;
    fpsAt = now;
    fpsAcc = 0;
    fpsFrames = 0;
  }

  // Outro timing: hit-stop + slow-mo after a crash, auto-flare after a finish.
  let timeScale = 1;
  if (outro) {
    outro.t += rawDt;
    if (outro.kind === "crash") timeScale = outro.t < 0.16 ? 0 : outro.t < 0.8 ? 0.35 : 1;
    if (outro.t > (outro.kind === "crash" ? 1.15 : 1.9)) {
      const kind = outro.kind;
      outro = null;
      endRun(kind === "finish");
    }
  }
  const dt = rawDt * timeScale;

  if (state === "flying") {
    const realInput = player.input;
    if (outro?.kind === "finish") {
      // Ride the runout: pull up and flare into the valley floor.
      player.input = { pitch: 1, roll: 0, tuck: false, flare: true, trick: 0 };
    }
    // The director's gust and squall ride on top of the map's own weather;
    // daily/weekly modifiers scale the crosswind.
    player.wind = ((currentMap.wind ?? 0) + (director?.gust || 0) + (director?.squall || 0) * 0.8) * (activeDaily?.modifier?.wind ?? 1);
    player.update(dt);
    if (outro?.kind === "finish") player.input = realInput;
    if (!outro) runTime += dt;

    // Signature mountain hazards (SR-75): wind-shear corridors, cold sinks
    // and falling rock/ice lanes, applied on top of the base flight model.
    if (player.alive && world) {
      const shear = world.shearAt?.(player.pos.z) || null;
      if (shear) {
        const k = (0.55 + player.speed / 120) * dt;
        player.pos.x += shear.x * k;
        hud.showHint("shear", "Wind shear — bank into the gust to hold your line");
      }
      const sink = world.downdraftAt?.(player.pos.x, player.pos.z, player.pos.y) || 0;
      if (sink > 0.05) {
        player.pos.y -= sink * dt;
        if (sink > 8) chase.shake = Math.max(chase.shake, 0.08);
        hud.showHint("downdraft", "Cold sink — climb through the edge or dive free");
      }
      if (world.rockfalls?.length) {
        for (const rf of world.rockfalls) {
          if (Math.abs(player.pos.z - rf.z) > rf.r + 18) continue;
          const ry = world.rockfallY(rf);
          const dx = player.pos.x - rf.x;
          const dy = player.pos.y - ry;
          const dz = player.pos.z - rf.z;
          const rr = rf.r * 0.85 + 5;
          if (dx * dx + dy * dy + dz * dz < rr * rr) {
            player.crashInto(rf.kind === "ice" ? "ice" : "rock");
            break;
          }
        }
      }
    }

    ghostRecorder?.update(player, dt);
    ghostPlayer?.update(dt);

    // Live split against the best ghost: how far ahead or behind its pace
    // you are at this exact point of the valley.
    if (player.alive && !player.finished && prevGhostSamples.length > 1) {
      // z falls along the course: clamp so the split freezes at the finish line.
      const zEval = Math.max(player.pos.z, currentMap.finishZ ?? COURSE.finishZ);
      const gt = ghostTimeAtZ(prevGhostSamples, zEval);
      liveGhostGap = gt == null ? null : runTime - gt;
    } else if (!player.alive) {
      liveGhostGap = null;
    }
    crowd.update(dt, player, now * 0.001);

    // Race mode: advance the pack and work out where the player runs in it.
    if (raceField?.active) {
      raceField.update(dt, player, now * 0.001);
      if (player.alive && !player.finished) {
        liveRace = raceField.status(player.pos.z, runTime);
      } else if (!player.alive) {
        liveRace = null;
      }
    }

    // Secret shrines: divert off the line and fly through the crystal.
    if (!activeDaily && runMode !== "zen" && player.alive) {
      for (const sec of world.secrets) {
        if (sec.found) continue;
        if (sec.group.position.distanceToSquared(player.pos) > 22 * 22) continue;
        sec.found = true;
        sec.group.visible = false;
        secretXp += 250;
        stylePoints += 250;
        player.chargeSurge(0.25);
        profile.secrets = profile.secrets || {};
        profile.secrets[currentMap.id] = [...new Set([...(profile.secrets[currentMap.id] || []), sec.id])];
        saveProfile(profile);
        hud.announce("SECRET FOUND +250");
        sound.ring();
        renderPickers();
      }
    }
    director?.update(dt, player);

    // Sector splits: 25 / 50 / 75 % of the course timed against the pace to
    // beat (race leader schedule or PB ghost). Crossings are always recorded.
    if (player.alive && !player.finished && nextSector < SECTOR_FRACS.length) {
      const total = COURSE.startZ - (currentMap.finishZ ?? COURSE.finishZ);
      while (nextSector < SECTOR_FRACS.length) {
        const frac = SECTOR_FRACS[nextSector];
        const threshold = COURSE.startZ - total * frac;
        if (player.pos.z > threshold) break;
        const t = runTime;
        // Race sectors compare against the live projected pace of the pack
        // (rubber-band included), Descent against the PB ghost.
        const paceTarget = runMode === "race" && raceField?.active
          ? raceField.targetTime()
          : sectorTargetTime;
        const delta = paceTarget != null ? t - paceTarget * frac : null;
        sectorTimes.push(+t.toFixed(2));
        sectorSplits.push(delta == null ? null : +delta.toFixed(2));
        if (delta != null) {
          hud.flashRing(`SECTOR ${nextSector + 1}/${SECTOR_FRACS.length} · ${delta <= 0 ? "-" : "+"}${Math.abs(delta).toFixed(1)}s`);
        }
        nextSector++;
      }
    }

    // Low-line risk: the closer to the slope, the bigger the score multiplier
    // (and the faster the flow meter charges).
    const proxT = THREE.MathUtils.clamp(1 - player.altitude / 120, 0, 1);
    proxMult = 1 + proxT * 2;
    if (proxT > 0.5) { lowLineTime += dt; styleSustain += dt * 10; }

    // Stage physics: downtown slipstream, strongest in the gaps between towers.
    let draft = 0;
    if (currentMap.mods?.draft) {
      for (const c of world.collidersAround(player.pos.x, player.pos.z, 90)) {
        if (c.kind !== "tower") continue;
        const d = Math.hypot(c.x - player.pos.x, c.z - player.pos.z) - c.r;
        if (d > 90 || player.pos.y > heightAt(c.x, c.z) + (c.top ?? 20)) continue;
        draft = Math.max(draft, 1 - Math.max(0, d) / 90);
      }
    }
    // Race mode: tuck in behind a rival to draft (+slipstream speed).
    let rivalDraft = 0;
    if (runMode === "race" && raceField?.active) {
      for (const r of raceField.racers) {
        const dz = player.pos.z - r.z; // positive while the player is behind
        if (dz > 4 && dz < 60) {
          const dx = Math.abs(player.pos.x - r.x);
          const dy = Math.abs(player.pos.y - r.y);
          if (dx < 26 && dy < 20) rivalDraft = Math.max(rivalDraft, (1 - dz / 60) * (player.tuck ? 1 : 0.55));
        }
      }
    }
    player.draft = Math.max(draft, rivalDraft);

    // Rotating rock blades sweep the corridor; they move, so they are checked
    // here against the player instead of being static colliders.
    if (player.alive && world.rotors.length) {
      for (const rotor of world.rotors) {
        if (Math.abs(player.pos.z - rotor.z) > 9) continue;
        const px = player.pos.x - rotor.x;
        const py = player.pos.y - rotor.y;
        if (px * px + py * py > rotor.r * rotor.r) continue;
        let hit = false;
        for (let k = 0; k < 3 && !hit; k++) {
          const a = rotor.angle + (k / 3) * Math.PI * 2;
          const bx = Math.cos(a) * rotor.r;
          const by = Math.sin(a) * rotor.r;
          const u = THREE.MathUtils.clamp((px * bx + py * by) / (rotor.r * rotor.r), 0, 1);
          const dx = px - bx * u;
          const dy = py - by * u;
          hit = dx * dx + dy * dy < 30;
        }
        if (hit) {
          player.crashInto("rotor");
          break;
        }
      }
    }
    if (proxT > 0 && player.alive) player.chargeSurge(dt * 0.12 * proxT);

    // Terrain as a toy: thermal columns lift you (world applies the lift) and
    // pay; ridge lips launch you when you cross them low and fast.
    const lift = world.updraftAt(player.pos.x, player.pos.z, player.pos.y);
    if (lift > 0 && player.alive) {
      player.chargeSurge(dt * 0.4 * lift);
      stylePoints += dt * 60 * lift;
      styleSustain += dt * 8 * lift;
      hud.showHint("thermal", "Thermal column - ride it up for height");
    }
    kickerCooldown = Math.max(0, kickerCooldown - dt);
    if (player.alive && kickerCooldown <= 0 && player.speed > 45 && player.altitude < 20) {
      const x = player.pos.x;
      const z = player.pos.z;
      const h0 = heightAt(x, z);
      // Convex break: the ground falls away faster ahead than behind.
      const slopeAhead = (h0 - heightAt(x, z - 22)) / 22;
      const slopeBehind = (heightAt(x, z + 22) - h0) / 22;
      if (slopeAhead > 0.35 && slopeAhead > slopeBehind + 0.15) {
        kickerCooldown = 2.5;
        player.applyKicker();
        player.chargeSurge(0.15);
        stylePoints += 150;
        hud.flashRing("KICKER! +150");
        hud.showHint("kicker", "Ridge lip - stay low to launch off it");
        sound.nearMiss();
      }
    }

    // Avalanche pressure: it chases from behind, rewards the outrun. In
    // Survival it accelerates steadily the longer you stay ahead.
    if (avalanche) {
      if (runMode === "survival" && !avalanche.done && avalanche.baseSpeed != null) {
        avalanche.speed = avalanche.baseSpeed + Math.min(26, runTime * 0.55);
      }
      avalanche.update(dt, player);
      if (avalanche.justStarted) {
        avalanche.justStarted = false;
        hud.flashRing("AVALANCHE!");
        hud.showHint("avalanche", "Avalanche behind you - keep your speed up!");
        chase.shake = Math.max(chase.shake, 0.7);
      }
      if (avalanche.caught && player.alive) {
        player.alive = false;
        player.crashedInto = "avalanche";
      }
      if (avalanche.outran && !avalanche._rewarded) {
        avalanche._rewarded = true;
        avalancheOutran = 1;
        stylePoints += 500;
        hud.flashRing("OUTRAN IT! +500");
      }
      // Riding the pressure wave: staying close to the wall pays.
      if (avalanche.ride > 0.05) {
        player.chargeSurge(dt * 0.5 * avalanche.ride);
        ridePoints += dt * 40 * avalanche.ride;
        rideTime += dt;
        styleSustain += dt * 18 * avalanche.ride;
      }
    }

    // Style: completed tricks pay points; chaining them multiplies.
    if (!lastTrick && player.trickActive) {
      activeTrickName = player.trickType === "flip"
        ? (player.trickDir > 0 ? "Backflip" : "Frontflip")
        : "Barrel roll";
    }
    if (lastTrick && !player.trickActive && player.alive) {
      // Use simulation flight time so chained combos stay reliable even when
      // a slow device drops frames.
      trickChain = runTime - lastTrickAt < 5 ? trickChain + 1 : 1;
      // 1.4 s combo window lets you chain deliberately instead of mashing.
      const combo = runTime - lastTrickEndAt < 1.4;
      lastTrickEndAt = runTime;
      lastTrickAt = runTime;
      const mult = Math.min(trickChain, 4);
      const name = combo ? comboTitle(lastTrickName, activeTrickName) : activeTrickName;
      // Variety pays, spam decays: alternating into a named combo keeps full
      // value; repeating the same trick halves each time in a row.
      sameTrickRepeats = combo && lastTrickName === activeTrickName ? sameTrickRepeats + 1 : 0;
      const variety = Math.pow(0.5, sameTrickRepeats);
      const comboMult = combo ? 2 : 1;
      // Risk pays properly: finishing a trick in the low band adds +50%, on
      // top of the proximity multiplier, and is called out in the flash.
      const lowTrick = player.altitude < 32;
      const riskMult = lowTrick ? 1.5 : 1;
      const pts = Math.round((120 + Math.round(player.speed * 2)) * mult * proxMult * comboMult * variety * riskMult);
      stylePoints += pts;
      if (lowTrick) lowTricks++;
      hud.flashRing(`${combo ? "COMBO " : ""}${lowTrick ? "LOW " : ""}${name}${mult > 1 ? ` ×${mult}` : ""} +${pts}`);
      if (pts > bestTrick.pts) bestTrick = { name: `${name}${mult > 1 ? ` ×${mult}` : ""}`, pts };
      lastTrickName = activeTrickName;
      tricksLanded++;
      player.chargeSurge(0.14 + (combo ? 0.1 : 0));
      addStyle("trick", combo ? 90 : 60);
    }
    lastTrick = player.trickActive;
    if (player.surgeFired) {
      player.surgeFired = false;
      // Do not stomp a landmark/mission callout fired a heartbeat earlier.
      if (performance.now() - landmarkAt > 1200) hud.flashRing("SURGE!");
      sound.ring();
    }

    const ring = world.checkRing(player.pos);
    if (ring) {
      const now = performance.now();
      chain = now - chainAt < CHAIN_WINDOW ? chain + 1 : 1;
      chainAt = now;
      rings++;
      if (ring.risky) riskyRings++;
      longestChain = Math.max(longestChain, chain);
      ringLine++;
      expectedRing = ring.index + 1;
      const riskyMod = ring.risky ? (activeDaily?.modifier?.riskyMult || 1) : 1;
      const bonus = Math.round(250 * chainMultiplier() * proxMult * player.mod.points * riskyMod);
      ringPoints += bonus;
      // Landmark gates: threading the Glass Crown / Blue Bore / Needle Gate
      // pays a 500-point pass bonus and tops up the surge meter.
      const lm = ring.landmark || null;
      if (lm) {
        lastLandmark = lm.name;
        landmarkBonus += 500;
        landmarksPassed++;
        landmarkAt = performance.now();
        stylePoints += 500;
        if (runMode !== "zen" && !activeDaily) {
          profile.landmarks = profile.landmarks || {};
          profile.landmarks[currentMap.id] = true;
          saveProfile(profile);
        }
        player.chargeSurge(0.25);
        addStyle("landmark", 120);
      }
      player.chargeSurge(ring.risky ? 0.16 : ring.boost ? 0.12 : 0.09);
      addStyle("ring", ring.risky ? 36 : ring.boost ? 34 : 26);
      if (ringLine >= LINE_LEN) {
        // A full line is a slalom clean: pay it like one.
        const lineBonus = Math.round(1000 * chainMultiplier() * proxMult);
        stylePoints += lineBonus;
        linesCleared++;
        ringLine = 0;
        player.chargeSurge(0.12);
        addStyle("line", 120);
        hud.flashRing(`LINE CLEAR +${lineBonus}${lm ? ` · ${lm.name.toUpperCase()} +500` : ""}`);
      } else if (lm) {
        if (ring.boost) player.applyBoost();
        hud.flashRing(`${lm.name.toUpperCase()} +500${ring.boost ? " · BOOST" : ""}`);
        hud.showHint("landmark-gate", `Landmark gate: fly through ${lm.name} for +500`);
      } else if (ring.boost) {
        player.applyBoost();
        hud.flashRing(`BOOST! ${ringLine}/${LINE_LEN} +${bonus}`);
        hud.showHint("boost", "Boost gates launch you skyward");
      } else {
        hud.flashRing(`RING ${ringLine}/${LINE_LEN} +${bonus}`);
      }
      hud.showHint("ring", "Chain rings within 5s to multiply them");
      sound.ring();
    } else if (performance.now() - chainAt > CHAIN_WINDOW && chain > 0) {
      chain = 0;
    }

    // A ring slipping behind you breaks the line.
    if (ringLine > 0) {
      const next = world.rings[expectedRing];
      if (next && !next.passed && player.pos.z < next.center.z - 30) {
        if (ringLine >= 2) hud.flashRing("LINE LOST");
        ringLine = 0;
      }
    }

    // Near misses keep the chain alive (and score a little).
    if (player.nearMisses > lastNearMisses) {
      lastNearMisses = player.nearMisses;
      chainAt = performance.now();
      chain = Math.max(1, chain);
      player.chargeSurge(0.05);
      addStyle("near", 30);
    }

    distance = Math.max(distance, COURSE.startZ - player.pos.z);
    topSpeed = Math.max(topSpeed, player.speed * 3.6);
    if (styleSustain >= 12) { addStyle("sustain", styleSustain); styleSustain = 0; }
    style.update(dt);
    score = Math.round(distance) + ringPoints + stylePoints + Math.round(ridePoints) + player.nearMisses * 10 + Math.round(player.skimDistance * 0.5);
    checkMissions();
    const finishZRun = currentMap.finishZ ?? COURSE.finishZ;
    const finishIn = player.pos.z - finishZRun;
    hud.update({
      speedKmh: player.speed * 3.6,
      altitude: player.altitude,
      prox: proxMult,
      rank: style.rank.id,
      rankPct: style.pct,
      score,
      distance,
      rings,
      ghostGap: liveGhostGap,
      race: runMode === "race" ? liveRace : null,
      skim: player.skim,
      surge: player.surge,
      surgeActive: player.surgeActive,
      combo: chain >= 2 ? chain : 0,
      finishIn,
      stall: player.stall,
      recovering: player.trickRecover > 0,
    });

    // Anticipation cues: teach a mechanic as its obstacle comes into view
    // rather than only after the player has already hit or used it.
    const nextRing = world.rings[expectedRing] || world.rings[Math.min(expectedRing, world.rings.length - 1)];
    if (nextRing && nextRing.center.z < player.pos.z && player.pos.z - nextRing.center.z < 320) {
      if (nextRing.landmark) hud.showHint(`landmark-ahead:${nextRing.landmark.kind}`, `Landmark gate ahead — thread ${nextRing.landmark.name} for +500`);
      else if (nextRing.risky) hud.showHint("risky", "Red gate ahead: risky and low — worth more");
      else if (nextRing.boost) hud.showHint("boost-gate", "Blue boost gate ahead — launches you skyward");
    }
    for (const rotor of world.rotors) {
      if (rotor.z < player.pos.z && player.pos.z - rotor.z < 240) {
        hud.showHint("rotor", "Spinning rock blades ahead — bank around them");
        break;
      }
    }
    if (finishIn > 0 && finishIn < 340) hud.showHint("finish", "Finish ahead — hold Shift to flare and land level");
    if (world.shearZones?.length) {
      for (const zone of world.shearZones) {
        if (zone.z < player.pos.z && player.pos.z - zone.z < 300) {
          hud.showHint("shear-ahead", "Wind-shear corridor ahead — bank into the gust");
          break;
        }
      }
    }
    if (world.downdrafts?.length) {
      for (const d of world.downdrafts) {
        if (d.z < player.pos.z && player.pos.z - d.z < 300) {
          hud.showHint("sink-ahead", "Cold sink ahead — keep height or fly around it");
          break;
        }
      }
    }
    if (world.rockfalls?.length) {
      for (const rf of world.rockfalls) {
        if (rf.z < player.pos.z && player.pos.z - rf.z < 280) {
          hud.showHint("rockfall-ahead", rf.kind === "ice" ? "Breakaway icefall ahead — time the gap" : "Rockfall lane ahead — time the gap");
          break;
        }
      }
    }

    // Contextual teaching: each hint fires once, when the player first does
    // the thing it explains.
    if (input.pitch < -0.5) hud.showHint("dive", "Hold ↓ to dive - trade height for speed");
    if (Math.abs(player.roll) > 0.5) hud.showHint("bank", "Bank to carve the valley");
    if (player.skim > 0.2) hud.showHint("skim", "Ground effect - skim low for speed");
    if (player.stall > 0.5) hud.showHint("stall", "Stalling - pull up or dive to regain speed");
    sound.setSpeed(player.speed);
    speedLines.update(player, dt);
    // Chase camera looks a little toward the next gate so bends read earlier.
    const nextGate = world.rings[expectedRing] || world.rings[Math.min(expectedRing, world.rings.length - 1)];
    if (nextGate && !nextGate.passed && nextGate.center.z < player.pos.z + 30) {
      chase.lookAhead.copy(nextGate.center);
      chase.hasLookAhead = true;
    } else {
      chase.hasLookAhead = false;
    }
    chase.update(player, dt);

    if (!player.alive && !outro) outro = { kind: "crash", t: 0 };
    else if (player.finished && !outro) {
      landing = gradeLanding(player);
      finishTime = runTime;
      if (prevGhostFinishTime != null) finalGhostGap = finishTime - prevGhostFinishTime;
      outro = { kind: "finish", t: 0 };
    }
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
    flyerShadow.update(player.pos.x, player.pos.z, player.altitude, 11);
  }

  // Keep the sky dome centered on the viewer: the course runs far outside its
  // radius, and from outside the dome the sky would render black.
  if (sky?.dome) sky.dome.position.copy(camera.position);
  sky.update(dt);
  snowfall.update(camera, dt, (currentMap.climate?.snowfall ?? 0.4) + (director?.squall || 0) * 0.5, currentMap.wind ?? 1);
  if (weatherEl) weatherEl.style.opacity = ((director?.squall || 0) * 0.55).toFixed(2);
  powder.update(player, dt);

  gradePass.uniforms.uTime.value = now * 0.001;
  gradePass.uniforms.tBloom.value = bloom.texture;
  gradePass.uniforms.uBloomStrength.value = bloom.enabled ? bloom.strength : 0;
  gradePass.uniforms.uExposure.value = renderer.toneMappingExposure;
  const fxT = state === "flying" ? speedToAmount(player.speed) : 0;
  // Only pay for the extra passes once you are actually moving fast.
  const fxOn = fxT > 0.52 && !lowPower;
  speedBlurPass.enabled = fxOn;
  setFxSpeed(speedBlurPass, fxT * 0.6);
  composer.render();
  if (!bootHidden) {
    bootHidden = true;
    bootEl?.classList.add("hidden");
  }
}

requestAnimationFrame(frame);

// Debug handle for tooling and tests (harmless in production).
window.__summitRush = {
  player,
  camera,
  chase,
  centerX,
  heightAt,
  quality: adaptive,
  crowd,
  characters: CHARACTERS,
  scene,
  hud,
  endRun,
  style,
  get director() { return director; },
  get prox() { return proxMult; },
  get lines() { return linesCleared; },
  get landing() { return landing; },
  get flyer() { return flyer; },
  get world() { return world; },
  get profile() { return profile; },
  get map() { return currentMap; },
  startRun,
  quitToMenu,
  get state() { return state; },
  get runMode() { return runMode; },
  get tricks() { return tricksLanded; },
  get trickChain() { return trickChain; },
  get distance() { return distance; },
  get bestTrick() { return bestTrick; },
  input,
  get rockPhotoReady() { return rockPhotoReady; },
  get rockPhotoTexture() { return rockPhoto(); },
  get outro() { return outro; },
  get ghost() { return ghostPlayer; },
  get runTime() { return runTime; },
  get finishTime() { return finishTime; },
  get ghostGap() { return liveGhostGap; },
  get finalGhostGap() { return finalGhostGap; },
  get rival() { return raceField?.leader ?? null; },
  get racers() { return raceField?.racers ?? []; },
  get raceField() { return raceField; },
  get raceStatus() { return liveRace; },
  get rivalGap() { return liveRace ? (liveRace.kind === "lead" ? liveRace.gap : -liveRace.gap) : null; },
  get rivalOutcome() { return rivalOutcome; },
  get settingsOpen() { return settingsOpen(); },
  openSettings,
  closeSettings,
  get sectorTimes() { return sectorTimes.slice(); },
  get sectorSplits() { return sectorSplits.slice(); },
  get landmarkPass() { return lastLandmark; },
  get landmarkBonus() { return landmarkBonus; },
  get lowTricks() { return lowTricks; },
  get renderer() { return renderer; },
  get sound() { return sound; },
  get avalanche() { return avalanche; },
  bloom,
  composer,
  speedBlurPass,
  xpForLevel,
};
