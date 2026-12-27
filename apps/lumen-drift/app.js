import * as THREE from "./three.module.min.js";
import { createEcosystem } from "./ecosystem.js";
import { createWorld, REGION_GLSL, REGION_TINTS } from "./world.js";
import { createMinimap } from "./minimap.js";
import { createPhotoMode } from "./photo.js";
import { createStructures } from "./structures.js";
import { createLandmarks } from "./landmarks.js";
import { createGameplay } from "./gameplay.js";
import { createWind } from "./wind.js";
import { createFauna } from "./fauna.js";
import { createShips } from "./ships.js";
import { createControls } from "./controls.js";
import {
  QUALITY_PRESETS,
  qualityFromSearch,
  detectEnvironment,
  detectQualityTier,
  createStatsOverlay,
} from "./performance.js";
import { createOnboarding } from "./onboarding.js";
import { createMetaProgression } from "./meta.js";
import { createOnline, ghostPose, ghostReplay } from "./online.js";
import { createPost } from "./post.js";
import { createWeather } from "./weather.js";
import { createAudioDirector } from "./audio.js";
import {
  ORB_COUNT as COLLECTION_ORB_COUNT,
  ORB_PICKUP,
  chainPoint,
  openingTrailPoint,
  magnetRadius,
  withinCorridor,
} from "./collection.js";
import { VERSION, LATEST_CHANGES } from "./version.js";
import { PALETTE_STEP, SEASON_PALETTES, createPaletteState, createAtmosphere } from "./art-palette.js";
import { createSkyShader } from "./sky-shader.js";
import { TERRAIN_FRAG } from "./terrain-shader.js";

(async () => {
  "use strict";

  // We write raw palette colors straight to custom shaders, so keep the
  // pipeline in simple sRGB-ish values instead of linear color management.
  THREE.ColorManagement.enabled = false;

  // ---------- DOM ----------
  const canvas = document.getElementById("scene");
  const intro = document.getElementById("intro");
  const startBtn = document.getElementById("start-btn");
  const scoreChip = document.getElementById("score-chip");
  const scoreEl = document.getElementById("score");
  const visitorChip = document.getElementById("visitor-chip");
  const visitorEl = document.getElementById("visitors");
  const soundBtn = document.getElementById("sound-btn");
  const audioBtn = document.getElementById("audio-btn");
  const audioPanel = document.getElementById("audio-panel");
  const tip = document.getElementById("tip");
  // LD-008 online layer: the daily world line and the small intro board.
  const dailyLine = document.getElementById("daily-line");
  const dailyDateEl = document.getElementById("daily-date");
  const dailySeedEl = document.getElementById("daily-seed");
  const boardListEl = document.getElementById("daily-board-list");
  const boardNoteEl = document.getElementById("daily-board-note");
  const boardNameEl = document.getElementById("daily-name");
  const boardShareEl = document.getElementById("daily-share");

  // Intro-screen version + what's-new line (see version.js / CHANGELOG.md).
  const versionEl = document.getElementById("version-label");
  if (versionEl) versionEl.textContent = `v${VERSION}`;
  const whatsnewEl = document.getElementById("whatsnew");
  if (whatsnewEl && LATEST_CHANGES.length) {
    whatsnewEl.textContent = `New in v${VERSION}: ${LATEST_CHANGES.join(" · ")}`;
    whatsnewEl.hidden = false;
  }

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  const rand = (a, b) => a + Math.random() * (b - a);
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const fract = (x) => x - Math.floor(x);

  // ---------- Quality tier (LD-033) ----------
  // Device detection picks low/mid/high; ?quality=low|mid|high overrides it.
  // "high" is the desktop baseline and renders exactly as before.
  const qualityParam = new URLSearchParams(window.location.search);
  // LD-069: the pause/settings menu persists a quality choice; ?quality= still
  // wins so QA links and the screenshot harness stay deterministic.
  const savedSettingsBoot = window.__lumenSettings ? window.__lumenSettings.get() : null;
  const qualityOverride = qualityFromSearch(window.location.search)
    || (savedSettingsBoot && savedSettingsBoot.quality && savedSettingsBoot.quality !== "auto"
      ? savedSettingsBoot.quality : null);
  const qualityTier = qualityOverride || detectQualityTier(detectEnvironment());
  const QUALITY = QUALITY_PRESETS[qualityTier];
  document.body.dataset.quality = qualityTier;

  // ---------- Flight model (LD-028) ----------
  // Free flight with momentum: throttle, reverse, strafe, vertical thrust,
  // brake and hover. One block for thrust, damping, limits and attitude.
  const FLIGHT = {
    // Translation (units/s of acceleration, speeds in units/s)
    thrust: 15,            // forward acceleration at full throttle
    reverseThrust: 8.5,    // weaker reverse acceleration
    strafeThrust: 8,       // lateral acceleration
    verticalThrust: 11,    // climb / dive acceleration
    boostMul: 1.9,         // thrust + speed-cap multiplier while boosting
    maxSpeed: 23,          // soft horizontal speed cap
    maxBoostSpeed: 35,     // cap while boosting
    maxClimb: 13,
    maxDive: 17,
    drag: 0.6,             // baseline damping (1/s): low = long momentum
    brakeDrag: 3.4,        // extra damping while braking
    hoverDrag: 5.5,        // drift-stop damping while hovering (no move input)
    hoverGlideDrag: 1.7,   // lighter damping so W/S/strafe still glide under hover
    hoverDrive: 0.78,      // thrust authority kept while hovering
    hoverLift: 10,         // how firmly hover pins vertical speed
    // Level-flight trim / altitude hold: with no vertical input the ship
    // damps vertical speed and gently returns to its trimmed altitude.
    altSpring: 2.4,        // restoring acceleration per unit of altitude error
    altDamp: 3.4,          // vertical damping while auto-trimming
    trimRate: 3.2,         // how fast trim re-centres on the ship's height
    carrySlow: 0.012,      // top-speed reduction per carried light (cap ~14%)
    carrySlowMax: 12,
    carryTurn: 0.01,       // turn-rate reduction per carried light (cap ~10%)
    throttleDamp: 9,       // input smoothing
    strafeDamp: 9,
    liftDamp: 8,
    // Aiming
    pitchMin: -0.85,       // radians, nose down clamp
    pitchMax: 0.8,         // radians, nose up clamp
    // Attitude (visual only)
    bankMax: 0.55,
    bankStrafe: 0.5,
    bankYaw: 0.06,
    bankDamp: 5,
    noseLift: 0.14,        // extra visual pitch from climb rate
    // Terrain safety
    hullClearance: 1.95,
    ceiling: 34,           // raised from 22.5 so arches/spires read with verticality
    cushionDist: 6.5,
    cushionDamp: 10,
    // Intro fly-by autopilot
    idleSpeed: 9,
    // Soft corridor wall
    wallPush: 16,          // inward acceleration past the corridor edge
    wallDamp: 5,           // outward velocity bleed (gentle slide, never a freeze)
    wallYaw: 0.9,          // gentle valley alignment only when not strafing
  };

  const CAMERA = {
    backBase: 9.6,         // chase distance behind the ship
    backSpeedComp: 6.5,    // lag compensation per unit of speed
    height: 2.4,           // above the ship
    heightPitch: 1.6,      // camera drops as the nose pitches up
    heightDamp: 6.5,
    followDamp: 5.0,
    lookAhead: 13.0,       // forward look-ahead at rest
    lookAheadSpeed: 3.0,   // extra look-ahead per unit of speed
    lookPitch: 0.55,       // how much aim pitch the look target follows
    lookDamp: 6.0,
    rollStrafe: 0.05,      // camera roll from strafing
    rollDamp: 3.2,
    idleSway: 0.004,       // constant gentle sway
    shake: 0.55,           // collect-pulse shake multiplier
    fovBase: 72,           // landscape field of view
    fovMobile: 86,         // portrait field of view
    fovBoost: 9,           // extra FOV at full speed / boost
    fovDamp: 4.5,
    fovIntro: 58,          // establishing vista (title backdrop)
    fovIntroMobile: 74,
    introBlendSeconds: 1.15, // glide from the vista into the chase camera
    fovSpeedStart: 14,     // speed where the FOV starts opening
    structureLift: 0.8,    // camera rise when an overhead deck is near
  };

  // ---------- Gouache Drift palette + unified atmosphere (art-palette.js) ----------
  // Seasons drift every PALETTE_STEP lights. `palette.cur` holds the live
  // colours shared with flora / fauna / structures / ships; `palette.base`
  // holds the unlit season colours that the atmosphere re-lights each frame.
  const palette = createPaletteState(THREE);
  const atmo = createAtmosphere(THREE);
  const curAccent = palette.cur.accent;
  const curSecondary = palette.cur.secondary;
  const curDeep = palette.cur.deep;
  const curHorizon = palette.cur.horizon;
  const curOrb = palette.cur.orb;
  const curRock = palette.cur.rock;
  const curMoss = palette.cur.moss;

  // Living world (LD-068): season -> day phase -> weather -> one lighting
  // state that drives the sky, terrain, ship, fog and post grade together.
  const CYCLE_SECONDS = 600;
  const dayParam = new URLSearchParams(window.location.search);
  const cycleOff = dayParam.get("cycle") === "off";
  const pinnedDay = dayParam.has("day") ? Number(dayParam.get("day")) : null;
  let dayPhase = Number.isFinite(pinnedDay) ? ((pinnedDay % 1) + 1) % 1 : 0.3;
  let nightAmount = 0;
  let dayClock = 0;
  function updateLivingWorld(dt) {
    if (!cycleOff && dt > 0) dayPhase = (dayPhase + dt / CYCLE_SECONDS) % 1;
    dayClock += Math.max(0, dt || 0);
    // Phase 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight.
    const storm = weather ? Math.max(0, Math.min(1, weather.gloom)) : 0;
    const rain = weather ? Math.max(0, Math.min(1, weather.rain)) : 0;
    const flash = weather ? Math.max(0, Math.min(1, weather.flash)) : 0;
    atmo.update(palette.base, dayPhase, storm, flash, rain);
    nightAmount = atmo.night;

    // Shared live colours written every frame: every module that keeps a
    // reference to these (flora, fauna, structures, ships, glow sprites)
    // follows the time of day and weather automatically.
    curAccent.copy(atmo.out.accent);
    curSecondary.copy(atmo.out.secondary);
    curOrb.copy(atmo.out.orb);
    curDeep.copy(atmo.out.deep);
    curHorizon.copy(atmo.out.horizon);
    curRock.copy(atmo.rock);
    curMoss.copy(atmo.moss);

    // --- sky ---
    skyUniforms.uNight.value = atmo.night;
    skyUniforms.uDay.value = atmo.day;
    skyUniforms.uTwilight.value = atmo.twilight;
    skyUniforms.uStorm.value = storm;
    skyUniforms.uFlash.value = flash;
    skyUniforms.uSkyTop.value.copy(atmo.skyTop);
    skyUniforms.uSkyMid.value.copy(atmo.skyMid);
    skyUniforms.uSkyHorizon.value.copy(atmo.skyHorizon);
    skyUniforms.uCloudLit.value.copy(atmo.cloudLit);
    skyUniforms.uCloudShade.value.copy(atmo.cloudShade);
    skyUniforms.uSunDisc.value.copy(atmo.sunDisc);
    skyUniforms.uMoonDisc.value.copy(atmo.moonDisc);
    skyUniforms.uSunDir.value.copy(atmo.sunDir);
    if (weather && weather.flashDir) skyUniforms.uFlashDir.value.copy(weather.flashDir);

    // --- terrain ---
    terrainUniforms.uSunDir.value.copy(atmo.keyDir);
    terrainUniforms.uSunColor.value.copy(atmo.keyColor);
    terrainUniforms.uAmbient.value.copy(atmo.ambient);
    terrainUniforms.uNight.value = atmo.night;
    terrainUniforms.uStorm.value = storm;
    terrainUniforms.uWet.value = atmo.wet;
    terrainUniforms.uFlash.value = flash;
    terrainUniforms.uWater.value.copy(atmo.water);
    terrainUniforms.uWaterDeep.value.copy(atmo.waterDeep);
    terrainUniforms.uInk.value.copy(atmo.ink);
    terrainUniforms.uFogColor.value.copy(atmo.fogColor);
    terrainUniforms.uFogMid.value.copy(atmo.fogMid);

    // --- ship / props ---
    shipDim.value.copy(atmo.dim);
    shipRim.value.copy(atmo.rim);
    shipRimAmt.value = atmo.rimAmt;

    // --- post grade ---
    if (post) {
      const pu = post.uniforms;
      pu.uExposure.value = atmo.exposure * (1 + flash * 0.07);
      pu.uSaturation.value = atmo.saturation;
      pu.uBloom.value = atmo.bloom;
      pu.uVignette.value = atmo.vignette;
      pu.uInk.value = atmo.inkStrength;
    }
  }

  function setTargetPalette(index) {
    palette.setTarget(index);
  }

  function snapPalette(index) {
    palette.snap(index);
  }

  // Fixed gouache ship palette (raw sRGB values written straight to shaders).
  const curInk = new THREE.Color(0x3d2a26);
  const curHull = new THREE.Color(0xefdcbb);
  const curHullDark = new THREE.Color(0x6f9182);
  const curWing = new THREE.Color(0xecc08d);
  const curGlass = new THREE.Color(0xb8ecdf);
  // Fixed brass/patina trim + pilot-dark role for the v0.42.0 ship detailing.
  const curTrim = new THREE.Color(0xb8904f);
  const curPilot = new THREE.Color(0x1f2f33);

  // ---------- Renderer ----------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: "high-performance",
    });
  } catch (err) {
    const title = document.getElementById("intro-title");
    if (title) title.textContent = "WebGL needed";
    const fine = document.querySelector(".fine");
    if (fine) fine.textContent = "This experiment needs a browser with WebGL enabled.";
    return;
  }

  renderer.setClearColor(0x0c2024, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 820);
  // Optional desktop post chain (filmic grade + emissive bloom + paper grain).
  // The game keeps its linear-output convention, so the composite adds no
  // colour-space conversion; ?post=off restores the direct path.
  const postWanted = qualityParam.get("post") === "on"
    || (qualityParam.get("post") !== "off" && qualityTier === "high");
  const post = postWanted ? createPost({ THREE, renderer, scene, camera }) : null;
  function renderFrame() {
    if (post) post.render();
    else renderer.render(scene, camera);
  }

  let pixelRatio = Math.min(window.devicePixelRatio || 1, QUALITY.pixelRatioCap);
  const uPixelRatio = { value: pixelRatio };

  // ---------- Sky: hand-painted living sky (sky-shader.js) ----------
  const skyShader = createSkyShader({ detail: qualityTier === "low" ? "low" : "high" });
  const skyUniforms = {
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uNight: { value: 0 },
    uDay: { value: 1 },
    uTwilight: { value: 0 },
    uStorm: { value: 0 },
    uFlash: { value: 0 },
    uAccent: { value: curAccent },
    uSecondary: { value: curSecondary },
    uDeep: { value: curDeep },
    uHorizon: { value: curHorizon },
    uOrb: { value: curOrb },
    uSkyTop: { value: atmo.skyTop },
    uSkyMid: { value: atmo.skyMid },
    uSkyHorizon: { value: atmo.skyHorizon },
    uCloudLit: { value: atmo.cloudLit },
    uCloudShade: { value: atmo.cloudShade },
    uSunDisc: { value: atmo.sunDisc },
    uMoonDisc: { value: atmo.moonDisc },
    uSunDir: { value: atmo.sunDir },
    uMoonDir: { value: atmo.moonDir },
    uMoon2Dir: { value: atmo.moon2Dir },
    uPlanetDir: { value: atmo.planetDir },
    uFlashDir: { value: new THREE.Vector3(-0.4, 0.26, -0.88).normalize() },
  };

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 40, 20),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: skyShader.vertexShader,
      fragmentShader: skyShader.fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
    })
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // ---------- Canyon terrain ----------
  // Region tint is evaluated per vertex (cheap) from the shared world.js
  // constants, then interpolated across the terrain.
  const REGION_TINT_GLSL = `
    vec3 regionTint(vec4 w) {
      return vec3(${REGION_TINTS[0].join(", ")}) * w.x
           + vec3(${REGION_TINTS[1].join(", ")}) * w.y
           + vec3(${REGION_TINTS[2].join(", ")}) * w.z
           + vec3(${REGION_TINTS[3].join(", ")}) * w.w;
    }
  `;

  const terrainVert = `
    uniform vec2 uCenter;
    uniform float uTime;
    uniform float uRegionPhase;
    varying vec3 vNormal;
    varying vec3 vPos;
    varying float vH;
    varying float vDepth;
    varying float vCenter;
    varying float vPeak;
    varying vec3 vRegionTint;
    varying vec4 vRegionW;

    ${REGION_GLSL}
    ${REGION_TINT_GLSL}

    float canyonCenter(float z) {
      return sin(z * 0.015) * 5.0 + sin(z * 0.033 + 1.0) * 2.2;
    }

    // Valley floor half-width: narrows to 7, opens into broad glades up to ~12.
    float corridorHalf(float z) {
      float a = 0.5 + 0.5 * sin(z * 0.021 + 0.4);
      float b = 0.5 + 0.5 * sin(z * 0.0093 + 2.0);
      return 7.0 + 3.4 * a * a * (3.0 - 2.0 * a) + 1.4 * b;
    }

    // Periodic forking zones where the river splits around a raised median.
    float forkZone(float z) {
      return smoothstep(0.58, 0.86, 0.5 + 0.5 * sin(z * 0.017 + 1.2));
    }

    // Deterministic per-landmark parameter in [0,1). Small arguments keep
    // CPU (JS double) and GPU (float32) results in sync.
    float landRand(float i, float salt) {
      float a = i * 1.6180339 + salt * 2.399963 + sin(i * 0.731 + salt * 1.37);
      return 0.5 + 0.5 * sin(a);
    }

    // One landmark massif every 180 units along the valley, alternating sides
    // and set beyond the corridor edge so it never blocks the river lane.
    float landmarkStop(float x, float z, float i) {
      float lz = i * 180.0 + 90.0;
      float c = canyonCenter(lz);
      float hw = corridorHalf(lz);
      float r1 = landRand(i, 1.0);
      float r2 = landRand(i, 2.0);
      float r4 = landRand(i, 4.0);
      float kind = mod(mod(i, 3.0) + 3.0, 3.0);
      float radius = kind < 0.5 ? (11.0 + r1 * 7.0) : (kind < 1.5 ? (22.0 + r1 * 14.0) : (19.0 + r1 * 13.0));
      float height = kind < 0.5 ? (42.0 + r2 * 26.0) : (kind < 1.5 ? (30.0 + r2 * 22.0) : (24.0 + r2 * 18.0));
      float side = mod(i, 2.0) < 0.5 ? 1.0 : -1.0;
      float lx = c + side * (hw + radius + 4.0 + r4 * 10.0);
      float dx = x - lx;
      float dz = z - lz;
      float t = max(0.0, 1.0 - sqrt(dx * dx + dz * dz) / radius);
      if (t <= 0.0) return 0.0;
      if (kind >= 1.5) return height * smoothstep(0.0, 0.62, t);
      float env = t * t * (3.0 - 2.0 * t);
      float shape = kind < 0.5 ? 1.55 : 1.15;
      return height * pow(env, shape);
    }

    float peaksAt(float x, float z) {
      float ci = floor((z - 90.0) / 180.0 + 0.5);
      float h = 0.0;
      for (int k = -1; k <= 1; k++) {
        h += landmarkStop(x, z, ci + float(k));
      }
      return h;
    }

    float terrainHeight(vec2 q) {
      float x = q.x;
      float z = q.y;
      float dx = abs(x - canyonCenter(z));
      float hw = corridorHalf(z);
      float t = max(0.0, (dx - hw) / 8.0);
      float tLump = clamp(t, 0.0, 1.4);
      float lumps = sin(z * 0.16 + x * 0.24 + 0.6) * 1.1 * tLump
                  + sin(z * 0.071 - x * 0.33 + 2.1) * 1.6 * tLump;
      float raw = t * sqrt(t) * (11.0 + 2.4 * sin(z * 0.07 + x * 0.11) + 1.3 * sin(z * 0.031 - 0.7) + lumps);
      float ridge = 16.0 * (1.0 - exp(-raw / 16.0));
      // High rim mountains: rise over the first ~90 units outside the valley
      // and vary along the ridge so the horizon has real peaks and saddles.
      float macroT = clamp((dx - hw) / 90.0, 0.0, 1.0);
      macroT = macroT * macroT * (3.0 - 2.0 * macroT);
      float ridgeVar = 0.74
                     + 0.15 * sin(z * 0.021 + x * 0.017 + 1.7)
                     + 0.11 * sin(z * 0.047 - x * 0.031 + 0.6)
                     + 0.07 * sin(z * 0.09 + x * 0.07);
      ridge += 62.0 * macroT * ridgeVar;
      float floorMask = 1.0 - smoothstep(hw - 0.8, hw + 2.4, dx);
      float dune = sin(z * 0.23 + x * 0.42) * 0.16 + sin(z * 0.11 - x * 0.65) * 0.11;
      float breathe = sin(z * 0.42 + x * 0.28 + uTime * 1.1) * 0.05;
      float fork = forkZone(z);
      float mx = dx / 2.7;
      float m2 = mx * mx;
      float median = 1.5 * fork * exp(-m2 * m2) * floorMask;
      float fx = (dx - 4.4) / 1.35;
      float forkChannels = -0.3 * fork * exp(-fx * fx);
      float riverBed = -0.42 * exp(-dx * dx * 0.3) * (1.0 - fork * 0.92);
      return ridge + (dune + breathe) * floorMask + riverBed + median + forkChannels + peaksAt(x, z);
    }

    void main() {
      vec2 q = position.xz + uCenter;
      float h = terrainHeight(q);
      float e = 0.35;
      float hx = terrainHeight(q + vec2(e, 0.0));
      float hz = terrainHeight(q + vec2(0.0, e));
      vNormal = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
      vH = h;
      vCenter = canyonCenter(q.y);
      vPeak = peaksAt(q.x, q.y);
      vec4 rw = regionWeights(q.y, uRegionPhase);
      vRegionW = rw;
      vRegionTint = regionTint(rw);
      vPos = vec3(q.x, h, q.y);
      vec4 mv = modelViewMatrix * vec4(vPos, 1.0);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }
  `;

  const terrainFrag = TERRAIN_FRAG;

  const terrainUniforms = {
    uCenter: { value: new THREE.Vector2(0, 0) },
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uAccent: { value: curAccent },
    uSecondary: { value: curSecondary },
    uDeep: { value: curDeep },
    uHorizon: { value: curHorizon },
    uOrb: { value: curOrb },
    uRock: { value: curRock },
    uMoss: { value: curMoss },
    uRipple: { value: new THREE.Vector2(0, 0) },
    uRippleAge: { value: 9 },
    uRegionPhase: { value: 0 },
    uGateA: { value: new THREE.Vector4(1e9, 1e9, 1e9, 1e9) },
    uGateB: { value: new THREE.Vector2(1e9, 1e9) },
    // Unified atmosphere state (art-palette.js): key light, sky fill, wetness,
    // night/storm weights, fog bands and the ink colour for contours.
    uSunDir: { value: atmo.keyDir },
    uSunColor: { value: atmo.keyColor },
    uAmbient: { value: atmo.ambient },
    uNight: { value: 0 },
    uStorm: { value: 0 },
    uWet: { value: 0 },
    uFlash: { value: 0 },
    uWater: { value: atmo.water },
    uWaterDeep: { value: atmo.waterDeep },
    uInk: { value: atmo.ink },
    uFogColor: { value: atmo.fogColor },
    uFogMid: { value: atmo.fogMid },
    uFogNear: { value: 58 },
    uFogFar: { value: 214 },
  };

  // 450 units of terrain around the ship (fog is fully opaque at 205), at a
  // 3-unit vertex grid on desktop: double the old visible area for +16k
  // triangles. Mobile tiers trade grid resolution for fill rate (LD-033).
  const TERRAIN_TILE = 450;
  const TERRAIN_SEGS = QUALITY.terrainSegments;
  const TERRAIN_GRID = TERRAIN_TILE / TERRAIN_SEGS;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_TILE, TERRAIN_TILE, TERRAIN_SEGS, TERRAIN_SEGS);
  terrainGeo.rotateX(-Math.PI / 2);

  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.ShaderMaterial({
      uniforms: terrainUniforms,
      vertexShader: terrainVert,
      fragmentShader: terrainFrag,
      side: THREE.FrontSide,
    })
  );
  terrain.frustumCulled = false;
  scene.add(terrain);

  // ---------- Online layer (LD-008) ----------
  // The API is optional: every call returns a result object and falls back to
  // the local game. The daily seed is cached per UTC day, so later boots of
  // the same day never touch the network; only the first load of a day waits
  // briefly (1.5 s cap) before falling back to the local seed.
  let storage = null;
  try { storage = window.localStorage; } catch (err) { storage = null; }
  const online = createOnline({
    storage,
    search: window.location.search,
    fetch: typeof window.fetch === "function" ? window.fetch.bind(window) : null,
    isOnline: () => navigator.onLine !== false,
  });
  const dayInfo = await online.resolveDaySeed({ timeoutMs: 1500 });
  if (dailyLine) {
    dailyLine.hidden = false;
    if (dailyDateEl) dailyDateEl.textContent = online.dayLabel();
    if (dailySeedEl) dailySeedEl.textContent = online.seedHex();
    dailyLine.title = dayInfo.source === "fallback" ? "Offline: local world seed" : "Shared daily world";
  }

  // Shared world queries. Keep the GLSL terrainHeight() above numerically
  // identical to world.js terrainHeight().
  const world = createWorld({ seed: dayInfo.seed });
  const canyonCenter = world.canyonCenter;
  const corridorHalf = world.corridorHalf;
  const terrainHeightJS = world.terrainHeight;
  terrainUniforms.uRegionPhase.value = world.regionPhase;

  // Weather layer (rain streaks, curtains, splashes, sheet lightning) needs the
  // terrain height to place ground splashes; it shares camera + palette state.
  const weather = createWeather({ THREE, scene, camera, quality: qualityTier, params: qualityParam, terrainHeight: terrainHeightJS });

  // ---------- Establishing intro camera (title backdrop) ----------
  // While the title card is up, the camera is a composed establishing vista
  // rather than a wing close-up: it idles above the right bank looking down
  // the first bend, with the river catching light through the middle distance
  // and the ridge / beacon side kept on the right two-thirds so the left third
  // of the frame stays calm for the title. A slow push-in dolly keeps it
  // alive; startDrift() glides from the last intro pose into the chase camera.
  const introCam = {
    pos: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: CAMERA.fovIntro,
    exit: 0,
    fromPos: new THREE.Vector3(),
    fromLook: new THREE.Vector3(),
    fromFov: CAMERA.fovIntro,
  };
  const _introPos = new THREE.Vector3();
  const _introLook = new THREE.Vector3();
  const _blendLook = new THREE.Vector3();
  const _blendPos = new THREE.Vector3();
  let introOverride = null;                              // debug-only camera override (?debug=1)
  const _ovPos = new THREE.Vector3();
  const _ovLook = new THREE.Vector3();
  function introPose(t, outPos, outLook) {
    if (introOverride) {
      outPos.copy(_ovPos);
      outLook.copy(_ovLook);
      return;
    }
    // High on the right bank above the first bend, looking down-valley: the
    // river S-curve leads under the root arch toward the beacon / far bend,
    // foreground flora and the ochre ridge hold the right two-thirds while the
    // left third stays a darker, quieter mass for the title card.
    const drift = 0.5 - 0.5 * Math.cos(t * 0.11);       // gentle push-in dolly (~57 s loop)
    const cz = 10.5 - 11.0 * drift;
    const cx = canyonCenter(cz) + 2.6 + Math.sin(t * 0.07) * 0.6;
    const cy = 14.6 - 0.8 * drift + Math.sin(t * 0.09 + 0.4) * 0.3;
    outPos.set(cx, cy, cz);
    // Aim left of the river so the arch / bend / beacon focal sits right of
    // centre and the left third of the frame stays a dark, quiet cliff mass.
    const lz = -92.0;
    const lx = canyonCenter(lz) - 6.0 + Math.sin(t * 0.06) * 0.8;
    const ly = 4.7 + Math.cos(t * 0.08) * 0.3;
    outLook.set(lx, ly, lz);
  }

  // LD-029: region gate seams around the ship. Boundaries are static in world
  // space, so a few refreshes per second are enough; the shader draws them as
  // thin cross-valley light lines you actually pass through.
  const regionGateA = terrainUniforms.uGateA.value;
  const regionGateB = terrainUniforms.uGateB.value;
  let regionGateTimer = 0;
  function updateRegionGates(z) {
    const list = world.regionBoundaries(z, 430);
    regionGateA.set(
      list[0] ? list[0].z : 1e9, list[1] ? list[1].z : 1e9,
      list[2] ? list[2].z : 1e9, list[3] ? list[3].z : 1e9
    );
    regionGateB.set(list[4] ? list[4].z : 1e9, list[5] ? list[5].z : 1e9);
  }
  updateRegionGates(0);

  // ---------- Boost speed lines (LD-018) ----------
  // Camera-space streaks that fade in only while a river current boosts the
  // ship, so cruise stays calm and boost reads as a clear change of pace.
  // Seeded from world.js so the pattern is deterministic.
  const SPEED_LINES = 24;
  const speedLineGeo = new THREE.BufferGeometry();
  const speedLinePositions = new Float32Array(SPEED_LINES * 6);
  const speedLinePosAttr = new THREE.BufferAttribute(speedLinePositions, 3);
  speedLinePosAttr.setUsage(THREE.DynamicDrawUsage);
  speedLineGeo.setAttribute("position", speedLinePosAttr);
  const speedLineMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });
  const speedLines = new THREE.LineSegments(speedLineGeo, speedLineMat);
  speedLines.frustumCulled = false;
  speedLines.renderOrder = 20;
  speedLines.visible = false;
  const speedLineSeeds = [];
  {
    const srng = world.rngFor(7, 11, 601);
    for (let i = 0; i < SPEED_LINES; i++) {
      const ang = srng() * Math.PI * 2;
      const radius = 1.15 + srng() * 2.6;
      speedLineSeeds.push({
        x: Math.cos(ang) * radius,
        y: Math.sin(ang) * radius,
        z: -2.5 - srng() * 12,
        len: 1.2 + srng() * 2.6,
      });
    }
  }
  camera.add(speedLines);
  scene.add(camera);

  let boostAmount = 0;

  function updateSpeedLines(boost, speedNow, dt) {
    // boostAmount now tracks actual speed (0 at rest, ~0.37 at normal top
    // speed, ~1 at full boost); only show streaks past the cruise band.
    const fx = clamp((boost - 0.42) / 0.58, 0, 1);
    const reduced = document.body.classList.contains("reduce-motion");
    speedLineMat.opacity = fx * 0.32 * (reduced ? 0.3 : 1);
    speedLines.visible = fx > 0.02;
    if (!speedLines.visible) return;
    speedLineMat.color.copy(curAccent).lerp(curOrb, 0.35);
    const travel = (4 + speedNow) * dt * (1.4 + fx);
    for (let i = 0; i < SPEED_LINES; i++) {
      const s = speedLineSeeds[i];
      s.z += travel;
      if (s.z > -1.4) s.z = -14.4;
      const o = i * 6;
      speedLinePositions[o] = s.x;
      speedLinePositions[o + 1] = s.y;
      speedLinePositions[o + 2] = s.z;
      speedLinePositions[o + 3] = s.x;
      speedLinePositions[o + 4] = s.y;
      speedLinePositions[o + 5] = s.z - s.len * (0.55 + boost);
    }
    speedLinePosAttr.needsUpdate = true;
  }

  // ---------- Ship ----------
  function makeGlowTexture() {
    const size = 128;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.22, "rgba(255,255,255,0.55)");
    g.addColorStop(0.55, "rgba(255,255,255,0.13)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  const glowTexture = makeGlowTexture();

  // ---------- Structures, ruins and beacons (WS-4) ----------
  const structures = createStructures(THREE, {
    world,
    colors: {
      accent: curAccent,
      secondary: curSecondary,
      orb: curOrb,
      deep: curDeep,
      horizon: curHorizon,
    },
  });
  scene.add(structures.group);

  // ---------- Authored landmark crag overlays (v0.42.0) ----------
  // Faceted rock meshes placed over the nearest heightfield peak apexes
  // (spire / massif / mesa archetypes, region-coloured). One merged draw.
  const landmarks = createLandmarks(THREE, { world });
  scene.add(landmarks.group);

  // ---------- Guided landmark trail + discovery (WS-7 / LD-003, LD-011) ----------
  const gameplay = createGameplay(THREE, {
    world,
    colors: { accent: curAccent, secondary: curSecondary, orb: curOrb },
    getStructures: () => structures.structures,
    getStructuresApi: () => structures,
  });
  scene.add(gameplay.group);

  // ---------- River wind currents + updrafts (WS-7 / LD-004) ----------
  const wind = createWind(THREE, {
    world,
    colors: { accent: curAccent, secondary: curSecondary, orb: curOrb },
  });
  scene.add(wind.group);

  // ---------- Alien ecosystem (procedural flora, arches, vines, sky jellies, spores) ----------
  const ecosystem = createEcosystem(THREE, {
    world,
    canyonCenter,
    corridorHalf,
    terrainHeight: terrainHeightJS,
    glowTexture,
    exclude: (x, z) => structures.isExcluded(x, z, 2.0),
    colors: {
      accent: curAccent,
      secondary: curSecondary,
      orb: curOrb,
      deep: curDeep,
      horizon: curHorizon,
    },
    rand,
    quality: {
      radiusScale: QUALITY.ecoRadiusScale,
      capScale: QUALITY.ecoCapScale,
      fogScale: QUALITY.fogScale,
    },
  });
  scene.add(ecosystem.group);

  // ---------- Fauna + river traffic (WS-6) ----------
  // Both modules are deterministic per-sector systems from world.js. They only
  // need the shared world queries, the glow sprite and the live palette refs.
  const fauna = createFauna(THREE, {
    world,
    terrainHeight: terrainHeightJS,
    glowTexture,
    colors: {
      accent: curAccent,
      secondary: curSecondary,
      orb: curOrb,
      deep: curDeep,
      horizon: curHorizon,
    },
    quality: {
      radiusScale: QUALITY.faunaRadiusScale,
      capScale: QUALITY.faunaCapScale,
      fogScale: QUALITY.fogScale,
    },
  });
  scene.add(fauna.group);

  const ships = createShips(THREE, {
    world,
    terrainHeight: terrainHeightJS,
    glowTexture,
    colors: {
      accent: curAccent,
      secondary: curSecondary,
      orb: curOrb,
      deep: curDeep,
      horizon: curHorizon,
    },
    onPass: (headOn) => {
      if (started) playVisitorPass(headOn);
    },
  });
  scene.add(ships.group);

  // ---------- Minimap + compass guidance HUD (WS-5) ----------
  // Read-only view of the game state; orbs/visitors are resolved lazily so the
  // HUD can be created here alongside the other systems. mapBlips is filled
  // once visitors exist (see bottom of the file) and is then stable: both the
  // visitors and the traffic blips are mutated in place every frame.
  let mapBlips = null;
  const minimap = createMinimap({
    world,
    getOrbs: () => orbs,
    getVisitors: () => mapBlips || [],
    getStructures: () => structures.structures,
    isDiscovered: (id) => gameplay.has(id),
    throttleMs: Math.round(1000 / QUALITY.minimapHz),
  });

  // ---------- Photo mode / postcard export (LD-006) ----------
  // P (or the camera button) hides the HUD and freezes the valley; Enter or
  // "Save PNG" downloads the clean canvas as a PNG. No backend involved.
  const photo = createPhotoMode({
    canvas,
    camera,
    getTarget: () => ship.position,
    isStarted: () => started,
    render: () => renderFrame(),
    onToggle: (active) => {
      if (active) controls.toggleLegend(false);
      if (!audio) return;
      if (active) audio.ctx.suspend().catch(() => {});
      else if (started) audio.ctx.resume().catch(() => {});
    },
  });

  // Development hook for smoke tests (?debug=1). Inert in normal play.
  if (qualityParam.has("debug")) {
    window.__lumenDebug = {
      world, ecosystem, minimap, structures, landmarks, gameplay, wind, fauna, ships, photo, camera, renderer,
      terrainUniforms, online,
      setDayPhase: (value) => { dayPhase = ((Number(value) % 1) + 1) % 1; updateLivingWorld(0); },
      livingWorld: () => ({ dayPhase, night: nightAmount, cycle: !cycleOff, ...weather.stats() }),
      weather,
      setWeather: (value) => weather.setWeather(value),
      paused: false,
      // Deterministic stepping for slow software-rendered harnesses: runs the
      // same simulation as animate() without drawing, `seconds` at a time.
      advance: (seconds, step) => {
        const h = Math.min(0.05, Math.max(0.001, Number(step) || 0.05));
        const total = Math.max(0, Number(seconds) || 0);
        const n = Math.max(1, Math.ceil(total / h));
        for (let i = 0; i < n; i++) simulate(h);
        return { steps: n, dt: h };
      },
      // Draw the current simulated frame without resuming the rAF loop.
      render: () => renderFrame(),
      // Restore full quality (LD-042): exercised play may have spent degrade
      // steps, which shrink stream caps; deterministic snapshots need the
      // same caps a fresh load starts with.
      resetScaler: () => {
        runtimeStep = 0;
        qualityScale = 1;
        perfStableWindows = 0;
        perfFrames = 0;
        applyRuntimeQuality();
        applySize();
      },
      get controls() { return controls; },
      get onboarding() { return onboarding; },
      get orbs() { return orbs; },
      getState: () => ({
        speed, scroll, shipX, shipY, shipZ, yaw, pitch,
        seed: world.seed,
        vx: velX, vy: velY, vz: velZ,
        throttle: throttleAxis, strafe: strafeAxis, lift: liftAxis,
        trimY, fov: camera.fov, corridorPush, gustShake,
        carried: gameplay.stats().carried,
        chapter: gameplay.stats().quest.chapter,
        boost: wind.sample(shipX, shipY, shipZ, -Math.sin(yaw), -Math.cos(yaw)).boost,
        boostAmount,
      }),
      getAudio: () => ({
        muted,
        mix: { ...mix },
        gains: audio ? {
          master: audio.master.gain.value,
          ambience: audio.ambience.gain.value,
          effects: audio.effects.gain.value,
        } : null,
        layers: audio && typeof audio.stats === "function" ? audio.stats() : null,
      }),
      // Orb reachability audit for scripts/test-gameplay-fixes.mjs.
      orbAudit: () => {
        let inCorridor = 0;
        let ahead80 = 0;
        const list = [];
        for (let i = 0; i < orbs.length; i++) {
          const o = orbs[i];
          const ok = withinCorridor(world, o.x, o.y, o.z, FLIGHT.ceiling);
          if (ok) inCorridor += 1;
          const ahead = shipZ - o.z;
          if (ahead > 0 && ahead <= 80) ahead80 += 1;
          list.push({ x: o.x, y: o.y, z: o.z, index: o.index, inCorridor: ok, ahead });
        }
        return { count: orbs.length, inCorridor, ahead80, list };
      },
      flight: () => ({ ...FLIGHT }),
      cameraRig: () => ({ ...CAMERA }),
      // Test-only teleport used by the screenshot/placement harnesses: place
      // the ship (and snap the chase camera) at a world point. No effect on
      // normal play because the hook only exists with ?debug=1.
      // Debug-only: pin the establishing intro camera for composition tests.
      setIntroCam: (px, py, pz, lx, ly, lz, fov) => {
        if (px === undefined || px === null) { introOverride = null; return null; }
        introOverride = true;
        _ovPos.set(px, py, pz);
        _ovLook.set(lx, ly, lz);
        introCam.pos.copy(_ovPos);
        introCam.look.copy(_ovLook);
        if (typeof fov === "number") introCam.fov = fov;
        return { pos: _ovPos.toArray(), look: _ovLook.toArray(), fov: introCam.fov };
      },
      teleport: (x, z, heading, altitude) => {
        shipX = Number(x) || 0;
        shipZ = Number(z) || 0;
        if (typeof heading === "number") yaw = heading;
        yawRate = 0;
        pitch = 0;
        velX = 0;
        velY = 0;
        velZ = 0;
        throttleAxis = 0;
        strafeAxis = 0;
        liftAxis = 0;
        shipY = Math.max(terrainHeightJS(shipX, shipZ) + 5.2, 5.0);
        if (typeof altitude === "number" && isFinite(altitude)) {
          shipY = Math.min(FLIGHT.ceiling, Math.max(terrainHeightJS(shipX, shipZ) + 2.2, altitude));
        }
        trimY = shipY;
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        camX = shipX - fx * CAMERA.backBase;
        camZ = shipZ - fz * CAMERA.backBase;
        camY = shipY + CAMERA.height;
        lookX = shipX + fx * CAMERA.lookAhead;
        lookZ = shipZ + fz * CAMERA.lookAhead;
        lookY = shipY + 0.2;
        updateRegionGates(shipZ);
        if (structures && typeof structures.reset === "function") structures.reset();
        return { x: shipX, y: shipY, z: shipZ, yaw };
      },
    };
  }

  // Opt-in performance overlay (?stats=1): fps / frame ms, draw calls,
  // triangles, active particles and pixel ratio. Returns null when disabled,
  // so normal play pays nothing.
  const stats = createStatsOverlay({
    enabled: qualityParam.has("stats"),
    tier: qualityTier,
  });

  // Paint a soft two-tone gradient into vertex colors for a hand-shaded look.
  function applyGradientY(geo, topHex, bottomHex, yMin, yMax) {
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const top = new THREE.Color(topHex);
    const bot = new THREE.Color(bottomHex);
    for (let i = 0; i < pos.count; i++) {
      const t = clamp((pos.getY(i) - yMin) / (yMax - yMin), 0, 1);
      colors[i * 3] = bot.r + (top.r - bot.r) * t;
      colors[i * 3 + 1] = bot.g + (top.g - bot.g) * t;
      colors[i * 3 + 2] = bot.b + (top.b - bot.b) * t;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  function applyWingGradient(geo, rootHex, tipHex, x0, x1) {
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const root = new THREE.Color(rootHex);
    const tip = new THREE.Color(tipHex);
    for (let i = 0; i < pos.count; i++) {
      const t = clamp((pos.getX(i) - x0) / (x1 - x0), 0, 1);
      colors[i * 3] = root.r + (tip.r - root.r) * t;
      colors[i * 3 + 1] = root.g + (tip.g - root.g) * t;
      colors[i * 3 + 2] = root.b + (tip.b - root.b) * t;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  // Shared organic leaf-wing shape (used by the skiff and sky mantas).
  function makeLeafWingGeo(scale, sweep, lift) {
    const s = new THREE.Shape();
    s.moveTo(0.26 * scale, -0.42 * sweep);
    s.bezierCurveTo(1.05 * scale, -0.74 * sweep, 1.95 * scale, -0.46 * sweep, 2.32 * scale, 0.3 * sweep);
    s.bezierCurveTo(1.85 * scale, 0.2 * sweep, 1.25 * scale, 0.52 * sweep, 0.98 * scale, 0.88 * sweep);
    s.bezierCurveTo(0.72 * scale, 0.7 * sweep, 0.46 * scale, 0.4 * sweep, 0.26 * scale, 0.24 * sweep);
    s.closePath();
    const g = new THREE.ShapeGeometry(s, 12);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setY(i, (x - 0.26 * scale) * lift);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }

  // ---------- Gouache look: soft toon shading + thin tinted contours ----------
  const GOUACHE_VERT = `
    uniform vec3 uGradDir;
    uniform float uGradMin;
    uniform float uGradMax;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying float vGrad;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vec4 mv = viewMatrix * worldPos;
      vNormalV = normalize(normalMatrix * normal);
      vViewDir = normalize(-mv.xyz);
      vGrad = clamp((dot(position, uGradDir) - uGradMin) / max(uGradMax - uGradMin, 0.0001), 0.0, 1.0);
      gl_Position = projectionMatrix * mv;
    }
  `;

  const GOUACHE_SUN = { value: new THREE.Vector3(-0.38, 0.82, 0.42).normalize() };
  const SUN_WORLD = new THREE.Vector3(-0.38, 0.82, 0.42).normalize();
  const _invCamQ = new THREE.Quaternion();
  const _sunView = new THREE.Vector3();

  const GOUACHE_FRAG = `
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    uniform vec3 uShade;
    uniform vec3 uSun;
    uniform vec3 uRimCol;
    uniform float uRimAmt;
    uniform vec3 uDim;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying float vGrad;
    void main() {
      vec3 n = normalize(vNormalV);
      vec3 v = normalize(vViewDir);
      vec3 base = mix(uColorA, uColorB, vGrad) * uDim;
      float ndl = dot(n, normalize(uSun));
      float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.4);
      float lit = smoothstep(-0.28, 0.46, ndl);
      vec3 col = mix(base * uShade, base, lit);
      col = mix(col, base * 1.12 + vec3(0.03) * uDim, smoothstep(0.45, 0.90, ndl) * 0.5);
      col += uRimCol * rim * uRimAmt;
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const CONTOUR_VERT = `
    uniform float uThick;
    void main() {
      vec3 p = position + normalize(normal) * uThick;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }
  `;

  const CONTOUR_FRAG = `
    uniform vec3 uInk;
    void main() {
      gl_FragColor = vec4(uInk, 1.0);
    }
  `;

  const SHADE_TINT = new THREE.Color(0.70, 0.66, 0.68);
  const RIM_TINT = new THREE.Color(0xfff1d6);
  // Unified day / night / storm re-light for every gouache-painted prop.
  // Written by updateLivingWorld() from the atmosphere state.
  const shipDim = { value: new THREE.Color(1, 1, 1) };
  const shipRim = { value: RIM_TINT };
  const shipRimAmt = { value: 0.075 };

  function gouacheMaterial(spec) {
    function col(v) {
      if (v && v.isColor) return v;
      return new THREE.Color(v === undefined ? 0xffffff : v);
    }
    return new THREE.ShaderMaterial({
      uniforms: {
        uColorA: { value: col(spec.a) },
        uColorB: { value: col(spec.b) },
        uShade: { value: SHADE_TINT },
        uSun: GOUACHE_SUN,
        uRimCol: shipRim,
        uRimAmt: shipRimAmt,
        uDim: shipDim,
        uGradDir: { value: spec.dir ? spec.dir.clone() : new THREE.Vector3(0, 1, 0) },
        uGradMin: { value: spec.min !== undefined ? spec.min : 0.0 },
        uGradMax: { value: spec.max !== undefined ? spec.max : 1.0 },
      },
      vertexShader: GOUACHE_VERT,
      fragmentShader: GOUACHE_FRAG,
      side: spec.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  }

  // Averaged, weld-by-position normals so contour shells stay connected
  // around hard edges on extruded fins, wings and boxy parts.
  const contourSmoothCache = new WeakMap();
  function smoothNormalGeometry(geometry) {
    let cached = contourSmoothCache.get(geometry);
    if (cached) return cached;
    const g = geometry.clone();
    const pos = g.attributes.position;
    const index = g.index;
    const acc = {};
    function keyOf(i) {
      return Math.round(pos.getX(i) * 1000) + "," + Math.round(pos.getY(i) * 1000) + "," + Math.round(pos.getZ(i) * 1000);
    }
    function addTri(a, b, c) {
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const keys = [keyOf(a), keyOf(b), keyOf(c)];
      for (let k = 0; k < 3; k++) {
        const entry = acc[keys[k]] || (acc[keys[k]] = [0, 0, 0]);
        entry[0] += nx; entry[1] += ny; entry[2] += nz;
      }
    }
    if (index) {
      for (let i = 0; i < index.count; i += 3) addTri(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    } else {
      for (let i = 0; i < pos.count; i += 3) addTri(i, i + 1, i + 2);
    }
    const normals = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const entry = acc[keyOf(i)] || [0, 1, 0];
      const len = Math.sqrt(entry[0] * entry[0] + entry[1] * entry[1] + entry[2] * entry[2]) || 1;
      normals[i * 3] = entry[0] / len;
      normals[i * 3 + 1] = entry[1] / len;
      normals[i * 3 + 2] = entry[2] / len;
    }
    g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    contourSmoothCache.set(geometry, g);
    return g;
  }

  let contourThinMat = null;
  function contourMaterial(scale) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uInk: { value: curInk },
        uThick: { value: 0.021 * scale },
      },
      vertexShader: CONTOUR_VERT,
      fragmentShader: CONTOUR_FRAG,
      side: THREE.BackSide,
    });
  }
  function addContour(mesh, inkScale) {
    if (!inkScale) return mesh;
    if (inkScale === 1) {
      if (!contourThinMat) contourThinMat = contourMaterial(1);
      mesh.add(new THREE.Mesh(smoothNormalGeometry(mesh.geometry), contourThinMat));
    } else {
      mesh.add(new THREE.Mesh(smoothNormalGeometry(mesh.geometry), contourMaterial(inkScale)));
    }
    return mesh;
  }
  function toonShipMesh(geometry, spec, inkScale) {
    const mesh = new THREE.Mesh(geometry, gouacheMaterial(spec));
    return addContour(mesh, inkScale === undefined ? 1 : inkScale);
  }

  // ---------- Ship geometry (Kite-class scout, nose toward -Z) ----------
  const xAxis = new THREE.Vector3(1, 0, 0);
  const negXAxis = new THREE.Vector3(-1, 0, 0);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);

  function latheZ(pts, segs) {
    const vecs = pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    const g = new THREE.LatheGeometry(vecs, segs);
    g.rotateX(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  }
  function uprightPanel(shape, depth, zShift) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -depth / 2);
    g.rotateY(Math.PI / 2);
    if (zShift) g.translate(0, 0, zShift);
    g.computeVertexNormals();
    return g;
  }
  function tubeFromPoints(points, radius, material, segments, closed) {
    const vecs = points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
    const curve = new THREE.CatmullRomCurve3(vecs, !!closed);
    return new THREE.Mesh(new THREE.TubeGeometry(curve, segments || 14, radius, 5, !!closed), material);
  }
  function mirrorGeometryX(geometry) {
    const g = geometry.clone();
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setX(i, -pos.getX(i));
    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t;
      }
      g.index.needsUpdate = true;
    } else {
      for (const name in g.attributes) {
        const attr = g.attributes[name];
        const size = attr.itemSize;
        const arr = attr.array;
        for (let i = 0; i < attr.count; i += 3) {
          const a = (i + 1) * size, b = (i + 2) * size;
          for (let k = 0; k < size; k++) {
            const tmp = arr[a + k]; arr[a + k] = arr[b + k]; arr[b + k] = tmp;
          }
        }
        attr.needsUpdate = true;
      }
    }
    g.computeVertexNormals();
    return g;
  }

  const TAU = Math.PI * 2;
  // v0.42.0 ship geometry: a lofted, cambered gull wing with real airfoil
  // thickness and taper, separate trailing-edge flaps, blade-feather winglets,
  // a lofted teardrop canopy, and distinct recessed engine bells.
  function wingChordAt(s) {
    const zLE = -0.78 + Math.pow(s, 1.22) * 0.86;
    const zTE = 0.82 - Math.pow(s, 1.06) * 0.30;
    return {
      zLE: zLE, zTE: zTE, chord: zTE - zLE,
      // 4° dihedral plus a gentle gull bend near the tip.
      y0: s * 0.132 + Math.max(0, s - 0.72) * 0.17,
    };
  }
  function wingPointAt(s, u, side, lift) {
    const w = wingChordAt(s);
    const camber = w.chord * 0.085 * Math.sin(Math.PI * Math.pow(u, 0.85)) * (1 - 0.32 * u);
    const base = w.chord * 0.115 * Math.pow(1 - s, 0.82) + 0.032;
    const th = base * Math.pow(Math.sin(Math.PI * Math.pow(Math.max(0, Math.min(1, u)), 0.9)), 0.78);
    const y = w.y0 + camber + (side > 0 ? th : side < 0 ? -th * 0.56 : 0) + (lift || 0);
    return [0.12 + s * 1.76, y, w.zLE + u * w.chord];
  }
  function flapChordAt(s) {
    return 0.055 + 0.185 * (1 - s * 0.68);
  }
  function flapPointAt(s, u, side, lift) {
    const w = wingChordAt(s);
    const ch = flapChordAt(s);
    const th = (0.03 * (1 - s * 0.55) + 0.008) * Math.pow(Math.sin(Math.PI * Math.max(0, Math.min(1, u))), 0.8);
    return [
      0.12 + s * 1.76,
      w.y0 - 0.018 - 0.055 * u + (side > 0 ? th : side < 0 ? -th * 0.55 : 0) + (lift || 0),
      w.zTE + 0.014 + u * ch,
    ];
  }
  const WING_LOOP = [[0, 0], [0.1, 1], [0.28, 1], [0.5, 1], [0.74, 1], [0.93, 1], [1, 0], [0.74, -1], [0.46, -1], [0.2, -1]];
  function buildLoftedWing(pointFn) {
    const spans = [0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.86, 0.94, 1.0];
    const L = WING_LOOP.length;
    const ring = [];
    for (let i = 0; i < spans.length; i++) {
      const pts = [];
      for (let k = 0; k < L; k++) pts.push(pointFn(spans[i], WING_LOOP[k][0], WING_LOOP[k][1], 0));
      ring.push(pts);
    }
    const pos = [];
    function tri(a, b, c) { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
    for (let i = 0; i < spans.length - 1; i++) {
      for (let k = 0; k < L; k++) {
        const k2 = (k + 1) % L;
        const a = ring[i][k], b = ring[i][k2], c = ring[i + 1][k], d = ring[i + 1][k2];
        tri(a, b, c);
        tri(b, d, c);
      }
    }
    // Tip cap (fan), winding auto-fixed to face +X.
    const tip = ring[spans.length - 1];
    const cx = tip.reduce((s, p) => s + p[0], 0) / L;
    const cy = tip.reduce((s, p) => s + p[1], 0) / L;
    const cz = tip.reduce((s, p) => s + p[2], 0) / L;
    for (let k = 0; k < L; k++) {
      const p = tip[k], q = tip[(k + 1) % L];
      const ux = p[0] - cx, uy = p[1] - cy, uz = p[2] - cz;
      const vx = q[0] - cx, vy = q[1] - cy, vz = q[2] - cz;
      const nx = uy * vz - uz * vy;
      if (nx >= 0) tri([cx, cy, cz], p, q);
      else tri([cx, cy, cz], q, p);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  // Swept blade-feather winglet (airfoil section in X, span +Y, chord Z).
  function buildBladeGeo(len, chordBase, sweep, thick) {
    const loops = [[0, 0], [0.2, -1], [0.5, -1], [0.8, -1], [1, 0], [0.8, 1], [0.5, 1], [0.2, 1]];
    const L = loops.length;
    const rings = [];
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const zLE = -chordBase * 0.42 + sweep * t * t;
      const ch = chordBase * (1 - 0.72 * Math.pow(t, 1.25));
      const th = thick * (1 - 0.7 * t);
      const ring = [];
      for (let k = 0; k < L; k++) {
        const u = loops[k][0], side = loops[k][1];
        const x = side * th * Math.pow(Math.sin(Math.PI * Math.max(0, Math.min(1, u))), 0.75) * (1 - 0.25 * Math.sin(Math.PI * u));
        ring.push([x, t * len, zLE + u * ch]);
      }
      rings.push(ring);
    }
    const pos = [];
    function tri(a, b, c) { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
    for (let i = 0; i < steps - 1; i++) {
      for (let k = 0; k < L; k++) {
        const k2 = (k + 1) % L;
        const a = rings[i][k], b = rings[i][k2], c = rings[i + 1][k], d = rings[i + 1][k2];
        tri(a, b, c);
        tri(b, d, c);
      }
    }
    // Tip cap facing +Y.
    const tip = rings[steps - 1];
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < L; k++) { cx += tip[k][0]; cy += tip[k][1]; cz += tip[k][2]; }
    cx /= L; cy /= L; cz /= L;
    for (let k = 0; k < L; k++) {
      const p = tip[k], q = tip[(k + 1) % L];
      const ux = p[0] - cx, uy = p[1] - cy, uz = p[2] - cz;
      const vx = q[0] - cx, vy = q[1] - cy, vz = q[2] - cz;
      const ny = uz * vx - ux * vz;
      if (ny >= 0) tri([cx, cy, cz], p, q);
      else tri([cx, cy, cz], q, p);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  // Teardrop glass canopy loft: 7 lengthwise stations, 6-segment half ring.
  function canopyPoint(t, a, lift) {
    const shape = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.72);
    const w = 0.292 * shape + 0.004;
    const h = 0.215 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.74) + 0.004;
    return [Math.cos(a) * (w + (lift || 0)), 0.268 + Math.sin(a) * (h + (lift || 0)), -1.0 + t * 0.98];
  }
  function buildCanopyGeo() {
    const stations = 8, arc = 6;
    const pos = [];
    function pt(t, j) {
      const a = (j / arc) * Math.PI;
      return canopyPoint(t, a, 0);
    }
    for (let i = 0; i < stations - 1; i++) {
      const t0 = i / (stations - 1), t1 = (i + 1) / (stations - 1);
      for (let j = 0; j < arc; j++) {
        const a = pt(t0, j), b = pt(t0, j + 1), c = pt(t1, j), d = pt(t1, j + 1);
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        pos.push(b[0], b[1], b[2], d[0], d[1], d[2], c[0], c[1], c[2]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  function buildPetalRing(innerR, outerR, len, segs) {
    // Radial intake petals / cooling gills: thin wedge fins around a circle.
    const pos = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = -sa, nz = ca; // tangent
      const w0 = 0.018, w1 = 0.045;
      const b0 = [ca * innerR - nx * w0, -sa * w0, sa * innerR - nz * w0];
      const b1 = [ca * innerR + nx * w0, sa * w0, sa * innerR + nz * w0];
      const t0 = [ca * outerR - nx * w1, -len, sa * outerR - nz * w1];
      const t1 = [ca * outerR + nx * w1, -len, sa * outerR + nz * w1];
      // base y adjusted by caller via position; build local with y span [-len, 0]
      const quad = [
        [b0[0], 0, b0[2]], [b1[0], 0, b1[2]], [t1[0], -len * 0.3, t1[2]],
        [b0[0], 0, b0[2]], [t1[0], -len * 0.3, t1[2]], [t0[0], -len * 0.3, t0[2]],
      ];
      for (const p of quad) pos.push(p[0], p[1], p[2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  const shipGeos = {
    hull: latheZ([
      [0.0, -1.62], [0.06, -1.52], [0.14, -1.32], [0.25, -1.02],
      [0.355, -0.62], [0.425, -0.22], [0.46, 0.08], [0.462, 0.4],
      [0.42, 0.7], [0.32, 0.96], [0.18, 1.1], [0.0, 1.16],
    ], 24),
    nose: latheZ([
      [0.0, -1.66], [0.08, -1.53], [0.175, -1.28], [0.205, -1.16], [0.0, -1.16],
    ], 24),
    wing: buildLoftedWing(wingPointAt),
    flap: buildLoftedWing(flapPointAt),
    winglet: buildBladeGeo(0.76, 0.3, 0.2, 0.034),
    wingletSmall: buildBladeGeo(0.48, 0.22, 0.15, 0.028),
    fin: (() => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(0.72, 0);
      s.quadraticCurveTo(0.58, 0.36, 0.42, 0.66);
      s.lineTo(0.3, 0.62);
      s.quadraticCurveTo(0.26, 0.34, 0.12, 0.1);
      s.closePath();
      return uprightPanel(s, 0.06, 0.95);
    })(),
    dome: new THREE.SphereGeometry(0.25, 16, 12),
    canopy: buildCanopyGeo(),
    bead: new THREE.SphereGeometry(0.05, 8, 6),
    nacelle: latheZ([
      [0.0, -0.5], [0.09, -0.48], [0.165, -0.4], [0.19, -0.26],
      [0.2, -0.08], [0.2, 0.18], [0.19, 0.34], [0.17, 0.42], [0.0, 0.44],
    ], 18),
    // Central drive bell: flared outer lip folding back into a deep throat.
    driveHousing: latheZ([
      [0.22, 0.0], [0.285, 0.02], [0.31, 0.1], [0.3, 0.2],
      [0.268, 0.25], [0.24, 0.262], [0.215, 0.225], [0.19, 0.16],
      [0.16, 0.12], [0.12, 0.1], [0.0, 0.1],
    ], 22),
    // Outboard thruster bell (smaller, shorter, sharper flare).
    bellHousing: latheZ([
      [0.1, 0.0], [0.135, 0.02], [0.17, 0.07], [0.198, 0.15],
      [0.208, 0.2], [0.19, 0.212], [0.16, 0.175], [0.13, 0.115],
      [0.095, 0.08], [0.0, 0.08],
    ], 16),
    nozzle: latheZ([
      [0.095, 0.0], [0.115, 0.05], [0.15, 0.12], [0.2, 0.22], [0.225, 0.3], [0.2, 0.305],
    ], 14),
    engineCore: new THREE.SphereGeometry(0.056, 12, 8),
    engineCoreBig: new THREE.SphereGeometry(0.07, 14, 10),
    engineRing: new THREE.TorusGeometry(0.185, 0.03, 6, 22),
    intakePetal: buildPetalRing(0.13, 0.21, 0.12, 6),
  };

  // ---------- Player ship: Kite-class scout ----------
  const ship = new THREE.Group();
  ship.rotation.order = "YXZ";
  ship.scale.setScalar(0.86);
  scene.add(ship);

  // ---------- Ghost ship replay (LD-037, v2 of the LD-008 marker) ----------
  // A fetched ghost is replayed as a translucent Kite-class scout with the
  // equipped skin silhouette, banking, pitch and a short engine trail, looping
  // its recorded run. The ship is one merged geometry (1 draw call) + one
  // trail Line (1 draw call) = 2 draw calls. If its frames are missing or
  // malformed the older arrow + glow marker stays as the fallback.
  const ghostMarkerMat = new THREE.MeshBasicMaterial({
    color: curAccent,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ghostMarkerGlowMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: curAccent,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ghostMarker = new THREE.Group();
  {
    const hull = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.6, 5), ghostMarkerMat);
    hull.rotation.x = -Math.PI / 2;
    hull.position.z = -0.3;
    ghostMarker.add(hull);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.03, 5, 22), ghostMarkerMat);
    ring.rotation.x = Math.PI / 2;
    ghostMarker.add(ring);
    const glow = new THREE.Sprite(ghostMarkerGlowMat);
    glow.scale.set(1.5, 1.5, 1);
    ghostMarker.add(glow);
  }
  ghostMarker.visible = false;
  scene.add(ghostMarker);

  // Merge the scout's parts into one position+color buffer (MeshBasicMaterial
  // needs no normals/UVs) so the whole silhouette costs a single draw call.
  function ghostMergeParts(parts) {
    const positions = [];
    const ranges = [];
    let vertexCount = 0;
    const matrix = new THREE.Matrix4();
    const posVec = new THREE.Vector3();
    const scaleVec = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    for (const part of parts) {
      const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
      euler.set(part.rx || 0, part.ry || 0, part.rz || 0);
      quat.setFromEuler(euler);
      posVec.set(part.x || 0, part.y || 0, part.z || 0);
      scaleVec.set(part.sx === undefined ? 1 : part.sx, part.sy === undefined ? 1 : part.sy, part.sz === undefined ? 1 : part.sz);
      matrix.compose(posVec, quat, scaleVec);
      g.applyMatrix4(matrix);
      const attr = g.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        positions.push(attr.getX(i), attr.getY(i), attr.getZ(i));
      }
      ranges.push({ key: part.color, start: vertexCount, count: attr.count });
      vertexCount += attr.count;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));
    geo.computeBoundingSphere();
    return { geo, ranges };
  }

  const ghostWingR = shipGeos.wing;
  const ghostWingL = mirrorGeometryX(shipGeos.wing);
  const ghostParts = [
    { geo: shipGeos.hull, sy: 0.78, color: "hull" },
    { geo: shipGeos.nose, sy: 0.78, color: "wing" },
    { geo: shipGeos.dome, x: 0, y: 0.29, z: -0.5, sx: 1, sy: 0.62, sz: 1.85, color: "glass" },
    { geo: ghostWingR, z: 0.04, color: "wing" },
    { geo: ghostWingL, z: 0.04, color: "wing" },
    { geo: shipGeos.winglet, x: 1.74, z: 0.42, rz: -0.24, color: "wing" },
    { geo: shipGeos.winglet, x: -1.74, z: 0.42, rz: 0.24, color: "wing" },
    { geo: shipGeos.fin, y: 0.22, color: "hullDark" },
    { geo: shipGeos.nacelle, x: 0.5, y: 0.165, z: 0.84, color: "hull" },
    { geo: shipGeos.nacelle, x: -0.5, y: 0.165, z: 0.84, color: "hull" },
    { geo: new THREE.BoxGeometry(0.22, 0.09, 0.42), x: 0.34, y: 0.14, z: 0.92, color: "hullDark" },
    { geo: new THREE.BoxGeometry(0.22, 0.09, 0.42), x: -0.34, y: 0.14, z: 0.92, color: "hullDark" },
    { geo: shipGeos.nozzle, x: 0, y: 0.02, z: 1.06, sx: 0.88, sy: 0.88, sz: 0.88, color: "hullDark" },
    { geo: shipGeos.nozzle, x: 0.5, y: 0.165, z: 1.2, color: "hullDark" },
    { geo: shipGeos.nozzle, x: -0.5, y: 0.165, z: 1.2, color: "hullDark" },
  ];
  const ghostMerged = ghostMergeParts(ghostParts);
  ghostWingL.dispose();
  // A replayed ghost is a soft, painted after-image: normal alpha blending
  // (not additive) so it never reads as a giant white silhouette or blooms.
  const ghostShipMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ghostShip = new THREE.Group();
  ghostShip.rotation.order = "YXZ";
  ghostShip.scale.setScalar(0.86 * 1.06);
  ghostShip.add(new THREE.Mesh(ghostMerged.geo, ghostShipMat));
  ghostShip.visible = false;
  scene.add(ghostShip);

  function paintGhostColors() {
    const attr = ghostMerged.geo.getAttribute("color");
    for (const range of ghostMerged.ranges) {
      const c = range.key === "hull" ? curHull
        : range.key === "hullDark" ? curHullDark
          : range.key === "wing" ? curWing : curGlass;
      for (let i = range.start; i < range.start + range.count; i++) {
        attr.setXYZ(i, c.r, c.g, c.b);
      }
    }
    attr.needsUpdate = true;
  }
  paintGhostColors();

  const GHOST_TRAIL_POINTS = 20;
  const ghostTrailPositions = new Float32Array(GHOST_TRAIL_POINTS * 3);
  const ghostTrailColors = new Float32Array(GHOST_TRAIL_POINTS * 3);
  for (let i = 0; i < GHOST_TRAIL_POINTS; i++) {
    const f = Math.pow(i / (GHOST_TRAIL_POINTS - 1), 1.6) * 0.9 + 0.06;
    ghostTrailColors[i * 3] = f;
    ghostTrailColors[i * 3 + 1] = f;
    ghostTrailColors[i * 3 + 2] = f;
  }
  const ghostTrailGeo = new THREE.BufferGeometry();
  const ghostTrailPosAttr = new THREE.BufferAttribute(ghostTrailPositions, 3);
  ghostTrailPosAttr.setUsage(THREE.DynamicDrawUsage);
  ghostTrailGeo.setAttribute("position", ghostTrailPosAttr);
  ghostTrailGeo.setAttribute("color", new THREE.BufferAttribute(ghostTrailColors, 3));
  const ghostTrailMat = new THREE.LineBasicMaterial({
    color: curAccent,
    transparent: true,
    opacity: 0.8,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ghostTrail = new THREE.Line(ghostTrailGeo, ghostTrailMat);
  ghostTrail.frustumCulled = false;
  ghostTrail.visible = false;
  scene.add(ghostTrail);
  const ghostTrailPts = [];

  function syncGhostTrail() {
    for (let i = 0; i < GHOST_TRAIL_POINTS; i++) {
      const p = ghostTrailPts[i] || ghostTrailPts[ghostTrailPts.length - 1];
      ghostTrailPositions[i * 3] = p[0];
      ghostTrailPositions[i * 3 + 1] = p[1];
      ghostTrailPositions[i * 3 + 2] = p[2];
    }
    ghostTrailPosAttr.needsUpdate = true;
  }

  function resetGhostTrail(x, y, z) {
    ghostTrailPts.length = 0;
    for (let i = 0; i < GHOST_TRAIL_POINTS; i++) ghostTrailPts.push([x, y, z]);
    syncGhostTrail();
  }

  function pushGhostTrail(x, y, z) {
    ghostTrailPts.push([x, y, z]);
    while (ghostTrailPts.length > GHOST_TRAIL_POINTS) ghostTrailPts.shift();
    syncGhostTrail();
  }

  // Called from applyMetaLoadout so the replay wears the equipped skin/trail.
  function refreshGhostSkin() {
    paintGhostColors();
    const tint = equippedTrailHex == null ? curAccent : trailTint.setHex(equippedTrailHex);
    ghostTrailMat.color.copy(tint);
  }

  const GHOST_FADE_IN = 0.45;
  const GHOST_FADE_OUT = 0.9;
  let ghostForce = undefined; // debug override: undefined = follow online ghost
  const ghostState = {
    data: undefined,
    plan: null,
    t: 0,
    fadeIn: 1,
    fadeOut: 1,
    ending: false,
    loops: 0,
    trailInit: false,
    markerClock: 0,
    pose: null,
  };

  function hideGhostVisuals() {
    ghostShip.visible = false;
    ghostTrail.visible = false;
    ghostMarker.visible = false;
  }

  function updateGhost(dt) {
    const source = ghostForce !== undefined ? ghostForce : (online.ghost || online.ghostFallback);
    if (source !== ghostState.data) {
      ghostState.data = source;
      ghostState.plan = ghostReplay(source);
      ghostState.t = 0;
      ghostState.fadeIn = 1;
      ghostState.fadeOut = 1;
      ghostState.ending = false;
      ghostState.trailInit = false;
      ghostState.pose = null;
    }
    const plan = ghostState.plan;
    if (!plan || plan.mode === "none") {
      hideGhostVisuals();
      return;
    }

    if (plan.mode === "marker") {
      // Fallback: the legacy arrow + glow marker. It follows whatever frames
      // are usable, or idles in the start lane when none can be read.
      ghostShip.visible = false;
      ghostTrail.visible = false;
      ghostState.markerClock += dt;
      let pose = null;
      if (Array.isArray(source && source.frames) && source.frames.length >= 2) {
        ghostState.t += dt;
        if (ghostState.t >= plan.duration && plan.duration > 0) ghostState.t = 0;
        pose = ghostPose(source, ghostState.t);
      }
      if (!pose) {
        const bob = Math.sin(ghostState.markerClock * 1.25) * 0.25;
        pose = { x: canyonCenter(-24), y: 6.2 + bob, z: -24, yaw: 0.15 };
      }
      ghostMarker.visible = true;
      ghostMarker.position.set(pose.x, pose.y, pose.z);
      ghostMarker.rotation.y = pose.yaw;
      ghostMarkerMat.opacity = 0.26;
      ghostMarkerGlowMat.opacity = 0.22;
      ghostMarkerMat.color.copy(curAccent);
      ghostMarkerGlowMat.color.copy(curAccent);
      ghostState.pose = pose;
      return;
    }

    // Ship replay: play the run once, fade out briefly, then loop from t=0.
    if (!ghostState.ending) {
      ghostState.t += dt;
      if (ghostState.t >= plan.duration) {
        ghostState.t = plan.duration;
        ghostState.ending = true;
      }
    } else {
      ghostState.fadeOut -= dt / GHOST_FADE_OUT;
      if (ghostState.fadeOut <= 0) {
        ghostState.t = 0;
        ghostState.fadeOut = 1;
        ghostState.fadeIn = 0;
        ghostState.ending = false;
        ghostState.trailInit = false;
        ghostState.loops += 1;
      }
    }
    ghostState.fadeIn = Math.min(1, ghostState.fadeIn + dt / GHOST_FADE_IN);
    const pose = ghostPose(source, ghostState.t);
    if (!pose) {
      hideGhostVisuals();
      ghostState.pose = null;
      return;
    }
    const alpha = ghostState.fadeIn * Math.max(0, ghostState.fadeOut);
    ghostMarker.visible = false;
    ghostShip.visible = alpha > 0.005;
    ghostTrail.visible = alpha > 0.005;
    ghostState.pose = pose;
    if (!ghostShip.visible) return;
    ghostShip.position.set(pose.x, pose.y, pose.z);
    ghostShip.rotation.set(pose.pitch, pose.yaw, pose.bank);
    ghostShipMat.opacity = 0.4 * alpha;
    ghostTrailMat.opacity = 0.5 * alpha;
    if (!ghostState.trailInit) {
      resetGhostTrail(pose.x, pose.y, pose.z);
      ghostState.trailInit = true;
    } else {
      const tail = ghostTrailPts[ghostTrailPts.length - 1];
      if (Math.hypot(pose.x - tail[0], pose.y - tail[1], pose.z - tail[2]) > 0.04) {
        pushGhostTrail(pose.x, pose.y, pose.z);
      } else {
        ghostTrailPts[ghostTrailPts.length - 1] = [pose.x, pose.y, pose.z];
        syncGhostTrail();
      }
    }
  }

  if (window.__lumenDebug) {
    window.__lumenDebug.forceGhost = (raw) => {
      if (raw === undefined) ghostForce = undefined;
      else ghostForce = raw;
      ghostState.data = undefined;
      ghostState.pose = null;
      return raw;
    };
    window.__lumenDebug.getGhost = () => ({
      mode: ghostState.plan ? ghostState.plan.mode : "none",
      reason: ghostState.plan ? ghostState.plan.reason : null,
      visible: ghostShip.visible || ghostTrail.visible || ghostMarker.visible,
      shipVisible: ghostShip.visible,
      markerVisible: ghostMarker.visible,
      trailVisible: ghostTrail.visible,
      loops: ghostState.loops,
      t: ghostState.t,
      pose: ghostState.pose ? { ...ghostState.pose } : null,
      drawCalls: (ghostShip.visible ? 1 : 0) + (ghostTrail.visible ? 1 : 0),
      markerDrawCalls: ghostMarker.visible ? 3 : 0,
    });
  }

  const shipSeamMat = new THREE.MeshBasicMaterial({ color: curInk });
  const shipGlintMat = new THREE.MeshBasicMaterial({ color: 0xfff8e8 });
  const shipIntakeMat = new THREE.MeshBasicMaterial({ color: curDeep });
  const shipAmberMat = new THREE.MeshBasicMaterial({ color: 0xffc46a });
  const engineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const engineRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const edgeGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  // Translucent painted glass for the teardrop canopy so the pilot silhouette
  // and seat read through it. Rendered as its own material (not merged).
  const shipGlassMat = new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: curDeep },
      uColorB: { value: curGlass },
      uDim: shipDim,
      uSun: GOUACHE_SUN,
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vLocal;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * worldPos;
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        vLocal = position;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uDim;
      uniform vec3 uSun;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vLocal;
      void main() {
        vec3 n = normalize(vNormalV);
        vec3 v = normalize(vViewDir);
        float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.0);
        float grad = clamp((vLocal.y - 0.27) / 0.24, 0.0, 1.0);
        vec3 base = mix(uColorA, uColorB, grad) * uDim;
        float lit = smoothstep(-0.2, 0.6, dot(n, normalize(uSun)));
        vec3 col = base * (0.62 + 0.5 * lit) + vec3(0.86, 1.0, 0.96) * fres * 0.28;
        // painted diagonal highlight band
        float band = smoothstep(0.045, 0.0, abs((vLocal.z + 0.6) * 0.75 + (vLocal.y - 0.38) * 0.9 + 0.035));
        col += vec3(0.95, 1.0, 0.95) * band * 0.22;
        float a = clamp(0.34 + 0.44 * fres + 0.14 * grad + band * 0.2, 0.0, 0.92);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shipGlowMats = [];
  function shipGlowSprite(pos, size, opacity, phase) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffffff,
      transparent: true,
      opacity: opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(pos[0], pos[1], pos[2]);
    sprite.scale.set(size, size, 1);
    shipGlowMats.push({ mat: mat, base: opacity, phase: phase || 0 });
    return sprite;
  }
  // Small gouache tube helper for raised spars / joinery.
  function gouacheTube(parent, pts, radius, a, b, dir, min, max, segs, ink) {
    const vecs = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
    const curve = new THREE.CatmullRomCurve3(vecs, false);
    const geo = new THREE.TubeGeometry(curve, segs || 12, radius, 5, false);
    const mesh = toonShipMesh(geo, { a: a, b: b, dir: dir, min: min, max: max }, ink || 0);
    parent.add(mesh);
    return mesh;
  }

  const scoutNode = new THREE.Group();
  ship.add(scoutNode);
  scoutNode.scale.setScalar(1.06);

  const scoutHullGroup = new THREE.Group();
  scoutHullGroup.scale.set(1.0, 0.78, 1.0);
  scoutNode.add(scoutHullGroup);
  scoutHullGroup.add(toonShipMesh(shipGeos.hull, { a: curHull, b: curHullDark, dir: zAxis, min: -0.22, max: 0.22 }, 1.25));
  scoutHullGroup.add(toonShipMesh(shipGeos.nose, { a: curWing, b: curWing, min: 0, max: 1 }, 1.3));

  // Panel seams / riveted frame rings around the fuselage.
  const shipSeamRings = [
    [0.205, -1.16, 0.024], [0.302, -0.86, 0.022], [0.415, -0.4, 0.02],
    [0.474, 0.04, 0.022], [0.452, 0.52, 0.02], [0.36, 0.9, 0.022],
  ];
  for (const s of shipSeamRings) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(s[0], s[2], 6, 40), shipSeamMat);
    ring.position.z = s[1];
    scoutHullGroup.add(ring);
  }
  // Brass nose-cap clamp ring + probe tip.
  const noseClamp = toonShipMesh(new THREE.TorusGeometry(0.212, 0.024, 6, 26), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0.6);
  noseClamp.position.z = -1.155;
  scoutHullGroup.add(noseClamp);
  const noseProbe = toonShipMesh(new THREE.CylinderGeometry(0.018, 0.04, 0.3, 7).rotateX(Math.PI / 2), { a: curTrim, b: curHullDark, dir: zAxis, min: -1.9, max: -1.6 }, 0.5);
  noseProbe.position.set(0, -0.02, -1.76);
  scoutHullGroup.add(noseProbe);

  // Belly keel plate: a bolted armoured strip following the hull underside.
  const keelPts = [
    [-1.06, -0.2], [-0.74, -0.34], [-0.34, -0.4], [0.06, -0.445], [0.46, -0.43], [0.84, -0.345],
  ];
  for (let i = 0; i < keelPts.length - 1; i++) {
    const a = keelPts[i], b = keelPts[i + 1];
    const dz = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dz, dy);
    const plate = toonShipMesh(new THREE.BoxGeometry(0.25 - i * 0.012, 0.055, len * 1.03), {
      a: curHullDark, b: curHullDark, min: 0, max: 1,
    }, 0.7);
    plate.position.set(0, (a[1] + b[1]) * 0.5 - 0.012, (a[0] + b[0]) * 0.5);
    plate.rotation.x = -Math.atan2(dy, dz);
    scoutHullGroup.add(plate);
    // brass fasteners along the keel plate edge
    for (const sx of [-0.09, 0.09]) {
      const riv = new THREE.Mesh(shipGeos.bead, shipSeamMat);
      riv.position.set(sx, (a[1] + b[1]) * 0.5 - 0.048, (a[0] + b[0]) * 0.5);
      riv.scale.setScalar(0.22);
      scoutHullGroup.add(riv);
    }
  }
  // Dorsal spine plate + exposed rib ladders behind the canopy.
  const spinePts = [
    [-0.06, 0.452], [0.22, 0.462], [0.5, 0.446], [0.78, 0.38], [1.0, 0.26],
  ];
  for (let i = 0; i < spinePts.length - 1; i++) {
    const a = spinePts[i], b = spinePts[i + 1];
    const dz = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dz, dy);
    const plate = toonShipMesh(new THREE.BoxGeometry(0.17 - i * 0.022, 0.05, len * 1.04), {
      a: curHullDark, b: curWing, dir: zAxis, min: -0.1, max: 1.05,
    }, 0.65);
    plate.position.set(0, (a[1] + b[1]) * 0.5 + 0.008, (a[0] + b[0]) * 0.5);
    plate.rotation.x = -Math.atan2(dy, dz);
    scoutHullGroup.add(plate);
  }
  for (const zz of [-0.08, 0.12, 0.32, 0.52, 0.72]) {
    const t = Math.max(0, Math.min(1, (zz + 0.06) / 1.06));
    const ry = 0.46 - t * 0.08;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.018, 5, 14, Math.PI), shipSeamMat);
    rib.position.set(0, ry - 0.13, zz);
    rib.scale.set(0.85, 0.52, 1);
    scoutHullGroup.add(rib);
  }
  // Side equipment pods (asymmetric details: two per side, different lengths).
  for (const sgn of [1, -1]) {
    const pod = toonShipMesh(latheZ([
      [0.0, -0.24], [0.065, -0.2], [0.092, -0.11], [0.098, 0.02], [0.086, 0.14], [0.062, 0.2], [0.0, 0.23],
    ], 12), { a: curHullDark, b: curWing, dir: zAxis, min: -0.24, max: 0.23 }, 0.7);
    pod.position.set(sgn * 0.418, 0.06, sgn > 0 ? -0.34 : -0.28);
    pod.rotation.y = sgn * 0.08;
    scoutHullGroup.add(pod);
    const band = toonShipMesh(new THREE.TorusGeometry(0.102, 0.02, 5, 18), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0.5);
    band.position.copy(pod.position).z += 0.04;
    scoutHullGroup.add(band);
    const vent = toonShipMesh(latheZ([
      [0.0, -0.13], [0.05, -0.1], [0.072, -0.03], [0.07, 0.06], [0.045, 0.12], [0.0, 0.14],
    ], 10), { a: curWing, b: curHullDark, dir: zAxis, min: -0.13, max: 0.14 }, 0.6);
    vent.position.set(sgn * 0.452, 0.02, sgn > 0 ? 0.06 : 0.12);
    scoutHullGroup.add(vent);
  }
  // Landing skids under the hull (two sprung rails + struts).
  for (const sgn of [1, -1]) {
    gouacheTube(scoutHullGroup, [
      [sgn * 0.3, -0.5, -0.26], [sgn * 0.33, -0.56, 0.1], [sgn * 0.32, -0.55, 0.55],
    ], 0.032, curHullDark, curHullDark, xAxis, 0, 1, 10, 0.5);
    for (const zz of [-0.1, 0.3]) {
      scoutHullGroup.add(toonShipMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 5).rotateX(0.4), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0));
    }
  }

  // ---------- Canopy: teardrop glass, frame ribs, pilot + seat, lantern glint ----------
  const shipCanopy = new THREE.Mesh(shipGeos.canopy, shipGlassMat);
  shipCanopy.renderOrder = 2;
  scoutNode.add(shipCanopy);
  addContour(shipCanopy, 0.55);
  // Frame hoops across the canopy (3) + spine rail + A-pillars.
  for (const tt of [0.2, 0.5, 0.82]) {
    const pts = [];
    for (let i = 0; i <= 8; i++) pts.push(canopyPoint(tt, (i / 8) * Math.PI, 0.012));
    scoutNode.add(tubeFromPoints(pts, tt === 0.5 ? 0.019 : 0.015, shipSeamMat, 16, false));
  }
  {
    const topPts = [];
    for (let i = 0; i <= 8; i++) { const t = 0.02 + (i / 8) * 0.94; topPts.push(canopyPoint(t, Math.PI / 2, 0.016)); }
    scoutNode.add(tubeFromPoints(topPts, 0.019, shipSeamMat, 16, false));
    for (const aa of [0.0, Math.PI]) {
      const sill = [];
      for (let i = 0; i <= 6; i++) sill.push(canopyPoint(0.04 + (i / 6) * 0.92, aa, 0.008));
      scoutNode.add(tubeFromPoints(sill, 0.022, shipSeamMat, 14, false));
    }
    for (const aa of [0.34, Math.PI - 0.34]) {
      const pil = [];
      for (let i = 0; i <= 6; i++) pil.push(canopyPoint(0.06 + (i / 6) * 0.88, aa, 0.012));
      scoutNode.add(tubeFromPoints(pil, 0.014, shipSeamMat, 14, false));
    }
  }
  // Cockpit interior: dark pilot bust + seat + headrest visible through glass.
  {
    const pilotSpec = { a: curPilot, b: curPilot, min: 0, max: 1 };
    const seatBack = toonShipMesh(new THREE.BoxGeometry(0.22, 0.25, 0.075), pilotSpec, 0.5);
    seatBack.position.set(0, 0.355, -0.23);
    seatBack.rotation.x = -0.16;
    scoutNode.add(seatBack);
    const torso = toonShipMesh(new THREE.SphereGeometry(0.1, 10, 8), { a: curDeep, b: curPilot, dir: yAxis, min: 0.26, max: 0.4 }, 0.55);
    torso.position.set(0, 0.33, -0.33);
    torso.scale.set(1.1, 1.15, 0.72);
    scoutNode.add(torso);
    const head = toonShipMesh(new THREE.SphereGeometry(0.074, 10, 8), pilotSpec, 0.55);
    head.position.set(0.01, 0.405, -0.39);
    head.scale.set(0.95, 1.02, 1.05);
    scoutNode.add(head);
    const helmet = toonShipMesh(new THREE.SphereGeometry(0.084, 10, 8), { a: curTrim, b: curHullDark, dir: yAxis, min: 0.39, max: 0.48 }, 0.5);
    helmet.position.set(0.01, 0.418, -0.385);
    helmet.scale.set(1.0, 0.78, 1.05);
    scoutNode.add(helmet);
    const consoleBox = toonShipMesh(new THREE.BoxGeometry(0.24, 0.05, 0.12), { a: curPilot, b: curHullDark, min: 0, max: 1 }, 0.4);
    consoleBox.position.set(0, 0.3, -0.6);
    consoleBox.rotation.x = 0.32;
    scoutNode.add(consoleBox);
    // harness straps over the pilot shoulders
    scoutNode.add(tubeFromPoints([[-0.07, 0.43, -0.31], [-0.04, 0.36, -0.34], [0, 0.31, -0.36]], 0.011, shipAmberMat, 8, false));
    scoutNode.add(tubeFromPoints([[0.075, 0.43, -0.31], [0.045, 0.36, -0.34], [0.01, 0.31, -0.36]], 0.011, shipAmberMat, 8, false));
    // tiny warm cabin lantern on the dash
    const dashLamp = new THREE.Mesh(shipGeos.bead, shipAmberMat);
    dashLamp.position.set(0.075, 0.325, -0.585);
    dashLamp.scale.setScalar(0.55);
    scoutNode.add(dashLamp);
    scoutNode.add(shipGlowSprite([0.075, 0.33, -0.585], 0.2, 0.26, 0.8));
  }
  // Painted specular glints on the glass.
  const shipGlintA = new THREE.Mesh(shipGeos.bead, shipGlintMat);
  shipGlintA.position.set(-0.13, 0.405, -0.56);
  shipGlintA.scale.set(0.78, 0.34, 1.55);
  shipGlintA.rotation.z = 0.5;
  shipCanopy.add(shipGlintA);
  const shipGlintB = new THREE.Mesh(shipGeos.bead, shipGlintMat);
  shipGlintB.position.set(0.115, 0.4, -0.66);
  shipGlintB.scale.set(0.5, 0.3, 0.75);
  shipGlintB.rotation.z = 0.5;
  shipCanopy.add(shipGlintB);

  // ---------- Wings: lofted gull wings, separate flaps, rib lines, feathers ----------
  const shipWingGeoL = mirrorGeometryX(shipGeos.wing);
  const shipFlapGeoL = mirrorGeometryX(shipGeos.flap);
  const wingR = new THREE.Group();
  const wingL = new THREE.Group();
  wingR.position.set(0, 0.0, 0.04);
  wingL.position.set(0, 0.0, 0.04);
  scoutNode.add(wingR, wingL);
  const shipWingMeshR = toonShipMesh(shipGeos.wing, { a: curHull, b: curWing, dir: xAxis, min: 0.12, max: 1.88 }, 1.15);
  const shipWingMeshL = toonShipMesh(shipWingGeoL, { a: curHull, b: curWing, dir: negXAxis, min: 0.12, max: 1.88 }, 1.15);
  wingR.add(shipWingMeshR);
  wingL.add(shipWingMeshL);
  const shipFlapR = toonShipMesh(shipGeos.flap, { a: curHullDark, b: curWing, dir: xAxis, min: 0.12, max: 1.88 }, 0.95);
  const shipFlapL = toonShipMesh(shipFlapGeoL, { a: curHullDark, b: curWing, dir: negXAxis, min: 0.12, max: 1.88 }, 0.95);
  wingR.add(shipFlapR);
  wingL.add(shipFlapL);

  function addShipWingDetail(mesh, mirrored) {
    const sign = mirrored ? -1 : 1;
    // Spanwise ribs / panel seams running root→tip at 4 chord stations.
    for (const u of [0.16, 0.36, 0.58, 0.8]) {
      const pts = [];
      for (let i = 0; i <= 7; i++) {
        const p = wingPointAt(0.05 + (i / 7) * 0.91, u, 1, 0.008);
        pts.push([p[0] * sign, p[1], p[2]]);
      }
      mesh.add(tubeFromPoints(pts, u === 0.16 || u === 0.58 ? 0.016 : 0.011, shipSeamMat, 16, false));
    }
    // Chordwise wing ribs at two span stations.
    for (const s of [0.36, 0.68]) {
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const p = wingPointAt(s, 0.05 + (i / 6) * 0.9, 1, 0.007);
        pts.push([p[0] * sign, p[1], p[2]]);
      }
      mesh.add(tubeFromPoints(pts, 0.013, shipSeamMat, 14, false));
    }
    // Painted leading-edge spar (lighter cream, catches rim light).
    {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const p = wingPointAt(0.02 + (i / 8) * 0.95, 0.035, 1, 0.004);
        pts.push([p[0] * sign, p[1], p[2]]);
      }
      gouacheTube(mesh, pts, 0.03, curWing, curHull, xAxis, 0.12 * sign, 1.88 * sign, 16, 0);
      const le = [];
      for (let i = 0; i <= 8; i++) {
        const p = wingPointAt(0.03 + (i / 8) * 0.94, 0.008, 0, 0.002);
        le.push([p[0] * sign, p[1] - 0.005, p[2]]);
      }
      mesh.add(tubeFromPoints(le, 0.011, shipSeamMat, 16, false));
    }
    // Flap hinge seam + two brass hinge tabs on the trailing edge.
    {
      const hinge = [];
      for (let i = 0; i <= 7; i++) {
        const w = wingChordAt(0.05 + (i / 7) * 0.9);
        hinge.push([(0.12 + (0.05 + (i / 7) * 0.9) * 1.76) * sign, w.y0 - 0.018, w.zTE + 0.012]);
      }
      mesh.add(tubeFromPoints(hinge, 0.012, shipSeamMat, 16, false));
      for (const s of [0.42, 0.76]) {
        const w = wingChordAt(s);
        const tab = toonShipMesh(new THREE.BoxGeometry(0.1, 0.045, 0.07), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0);
        tab.position.set((0.12 + s * 1.76) * sign, w.y0 - 0.03, w.zTE + 0.015);
        mesh.add(tab);
      }
    }
    // Subtle warm additive slipstream line along the flap edge.
    {
      const glowPts = [];
      for (let i = 0; i <= 6; i++) {
        const s = 0.1 + (i / 6) * 0.82;
        const p = flapPointAt(s, 1, 0, 0.004);
        glowPts.push([p[0] * sign, p[1], p[2]]);
      }
      mesh.add(tubeFromPoints(glowPts, 0.013, edgeGlowMat, 14, false));
    }
    // Painted registration roundel + wing stripe panel.
    {
      const p = wingPointAt(0.48, 0.52, 1, 0.004);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.098, 18), shipGlintMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(p[0] * sign, p[1] + 0.003, p[2]);
      mesh.add(disc);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.017, 6, 22), shipSeamMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p[0] * sign, p[1] + 0.006, p[2]);
      mesh.add(ring);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.042, 14), shipSeamMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(p[0] * sign, p[1] + 0.009, p[2]);
      mesh.add(dot);
      // warm ochre stripe band near the root
      const pA = wingPointAt(0.2, 0.3, 1, 0.005), pB = wingPointAt(0.2, 0.62, 1, 0.005);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.075, Math.abs(pB[2] - pA[2])), new THREE.MeshBasicMaterial({ color: 0xb85a3e }));
      stripe.material.color.copy(curWing).multiplyScalar(0.72);
      stripe.rotation.x = -Math.PI / 2;
      stripe.rotation.y = sign * 0.12;
      stripe.position.set(pA[0] * sign, (pA[1] + pB[1]) * 0.5 + 0.005, (pA[2] + pB[2]) * 0.5);
      mesh.add(stripe);
    }
    // Rivet rows along root chord.
    for (const u of [0.14, 0.32, 0.52, 0.72, 0.9]) {
      const p = wingPointAt(0.1, u, 1, 0.004);
      const riv = new THREE.Mesh(shipGeos.bead, shipSeamMat);
      riv.position.set(p[0] * sign, p[1] + 0.004, p[2]);
      riv.scale.setScalar(0.24);
      mesh.add(riv);
    }
  }
  addShipWingDetail(shipWingMeshR, false);
  addShipWingDetail(shipWingMeshL, true);

  // Swept blade-feather winglets: three blades per side fanned fore/aft.
  for (const sgn of [1, -1]) {
    const main = toonShipMesh(shipGeos.winglet, { a: curWing, b: curHull, dir: yAxis, min: 0, max: 0.76 }, 1.0);
    main.position.set(sgn * 1.78, 0.132, 0.44);
    main.rotation.set(0.2, 0, -sgn * 0.26);
    scoutNode.add(main);
    const front = toonShipMesh(shipGeos.wingletSmall, { a: curHull, b: curWing, dir: yAxis, min: 0, max: 0.48 }, 0.85);
    front.position.set(sgn * 1.72, 0.12, 0.24);
    front.rotation.set(0.08, 0.1 * sgn, -sgn * 0.36);
    scoutNode.add(front);
    const back = toonShipMesh(shipGeos.wingletSmall, { a: curHullDark, b: curWing, dir: yAxis, min: 0, max: 0.48 }, 0.85);
    back.position.set(sgn * 1.7, 0.115, 0.6);
    back.rotation.set(0.34, -0.12 * sgn, -sgn * 0.18);
    scoutNode.add(back);
    const collar = toonShipMesh(new THREE.SphereGeometry(0.06, 8, 6), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0.4);
    collar.position.set(sgn * 1.78, 0.132, 0.44);
    scoutNode.add(collar);
  }

  // Dorsal fin + beacon
  const shipFin = toonShipMesh(shipGeos.fin, { a: curHullDark, b: curWing, dir: yAxis, min: 0, max: 0.66 }, 1.0);
  shipFin.position.set(0, 0.22, 0);
  scoutNode.add(shipFin);
  const finBead = new THREE.Mesh(shipGeos.bead, shipGlintMat);
  finBead.position.set(0, 0.87, 0.62);
  finBead.scale.setScalar(0.8);
  scoutNode.add(finBead);
  scoutNode.add(shipGlowSprite([0, 0.88, 0.62], 0.36, 0.36, 0.4));

  // ---------- Engines: one large recessed ringed drive + two small bells ----------
  const centralDrive = new THREE.Group();
  centralDrive.position.set(0, 0.02, 0.94);
  centralDrive.scale.setScalar(0.94);
  scoutNode.add(centralDrive);
  centralDrive.add(toonShipMesh(shipGeos.driveHousing, { a: curHullDark, b: curTrim, dir: zAxis, min: 0, max: 0.26, doubleSide: true }, 0.9));
  // dark recessed throat + small glow core deep inside
  const throatC = new THREE.Mesh(new THREE.CircleGeometry(0.165, 20), shipIntakeMat);
  throatC.position.z = 0.112;
  centralDrive.add(throatC);
  const coreC = new THREE.Mesh(shipGeos.engineCoreBig, engineMat);
  coreC.position.set(0, 0, 0.146);
  coreC.scale.set(1, 1, 0.7);
  centralDrive.add(coreC);
  const coreRingC = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.02, 6, 20), engineRingMat);
  coreRingC.position.z = 0.152;
  centralDrive.add(coreRingC);
  // brass clamp ring on the outer lip + inner patina ring
  const clampA = toonShipMesh(new THREE.TorusGeometry(0.292, 0.03, 6, 26), { a: curHullDark, b: curTrim, dir: zAxis, min: -0.1, max: 0.16 }, 0.7);
  clampA.position.z = 0.085;
  centralDrive.add(clampA);
  const clampB = toonShipMesh(new THREE.TorusGeometry(0.218, 0.024, 6, 22), { a: curTrim, b: curHullDark, dir: zAxis, min: 0.16, max: 0.24 }, 0.55);
  clampB.position.z = 0.222;
  centralDrive.add(clampB);
  // three radial stator vanes inside the bell
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    const vane = toonShipMesh(new THREE.BoxGeometry(0.03, 0.15, 0.06), { a: curPilot, b: curHullDark, min: 0, max: 1 }, 0.3);
    vane.position.set(0, 0, 0.215);
    vane.rotation.z = a;
    vane.translateY(0.116);
    centralDrive.add(vane);
  }
  centralDrive.add(shipGlowSprite([0, 0, 0.28], 0.38, 0.2, 1.3));

  function addOutboardBell(parent, phase) {
    const grp = new THREE.Group();
    grp.position.set(0, 0, 0.36);
    grp.scale.setScalar(0.93);
    parent.add(grp);
    grp.add(toonShipMesh(shipGeos.bellHousing, { a: curHullDark, b: curTrim, dir: zAxis, min: 0, max: 0.212, doubleSide: true }, 0.75));
    const throat = new THREE.Mesh(new THREE.CircleGeometry(0.1, 18), shipIntakeMat);
    throat.position.z = 0.102;
    grp.add(throat);
    const core = new THREE.Mesh(shipGeos.engineCore, engineMat);
    core.position.z = 0.124;
    core.scale.set(1, 1, 0.7);
    grp.add(core);
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.016, 5, 18), engineRingMat);
    coreRing.position.z = 0.128;
    grp.add(coreRing);
    // brass clamp ring + petal prongs around the flared lip
    const clamp = toonShipMesh(new THREE.TorusGeometry(0.198, 0.024, 6, 22), { a: curHullDark, b: curTrim, dir: zAxis, min: -0.1, max: 0.12 }, 0.6);
    clamp.position.z = 0.075;
    grp.add(clamp);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const prong = toonShipMesh(new THREE.ConeGeometry(0.05, 0.2, 4).rotateX(Math.PI / 2), { a: curTrim, b: curHullDark, dir: zAxis, min: 0.1, max: 0.3 }, 0.5);
      prong.position.set(Math.cos(a) * 0.185, Math.sin(a) * 0.185, 0.225);
      prong.scale.set(0.55, 0.55, 1);
      grp.add(prong);
    }
    grp.add(shipGlowSprite([0, 0, 0.24], 0.25, 0.16, phase || 0));
    return grp;
  }

  // Twin engine nacelles: flared intake cowl with petals + gill slots + pylons.
  for (const sgn of [1, -1]) {
    const nac = new THREE.Group();
    nac.position.set(sgn * 0.52, 0.175, 0.82);
    nac.add(toonShipMesh(shipGeos.nacelle, { a: curHull, b: curHullDark, dir: zAxis, min: -0.5, max: 0.42 }, 0.95));
    const intakeDisc = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), shipIntakeMat);
    intakeDisc.position.z = -0.445;
    intakeDisc.rotation.y = Math.PI;
    nac.add(intakeDisc);
    // intake cowl ring + 4 intake petals
    const intakeRing = toonShipMesh(new THREE.TorusGeometry(0.19, 0.04, 6, 24), { a: curWing, b: curHull, dir: zAxis, min: -0.5, max: -0.3 }, 0.8);
    intakeRing.position.z = -0.43;
    nac.add(intakeRing);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const petal = toonShipMesh(new THREE.ConeGeometry(0.055, 0.2, 4).rotateX(-Math.PI / 2), { a: curTrim, b: curWing, dir: zAxis, min: -0.6, max: -0.4 }, 0.45);
      petal.position.set(Math.cos(a) * 0.155, Math.sin(a) * 0.155, -0.52);
      petal.scale.set(0.85, 0.4, 1);
      nac.add(petal);
    }
    // cooling gills: three dark slotted fins along the cowl sides
    for (let i = 0; i < 3; i++) {
      const gill = toonShipMesh(new THREE.BoxGeometry(0.075, 0.022, 0.15), { a: curPilot, b: curHullDark, min: 0, max: 1 }, 0.35);
      gill.position.set(sgn * 0.175, 0.05 - i * 0.055, -0.2 + i * 0.045);
      gill.rotation.z = -sgn * 0.35;
      nac.add(gill);
    }
    // brass band + patina seam ring
    const band = toonShipMesh(new THREE.TorusGeometry(0.202, 0.028, 6, 24), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0.6);
    band.position.z = -0.08;
    nac.add(band);
    const seamRing = new THREE.Mesh(new THREE.TorusGeometry(0.203, 0.018, 6, 26), shipSeamMat);
    seamRing.position.z = 0.16;
    nac.add(seamRing);
    addOutboardBell(nac, sgn * 0.6);
    scoutNode.add(nac);
    // twin mounting pylon struts (upper + lower) with brass clamps
    for (const yy of [0.11, 0.2]) {
      const pylon = toonShipMesh(new THREE.BoxGeometry(0.24, 0.045, 0.4), { a: curHullDark, b: curHullDark, min: 0, max: 1 }, 0.6);
      pylon.position.set(sgn * 0.335, yy + 0.01, 0.9);
      pylon.rotation.z = -sgn * (yy < 0.15 ? 0.2 : -0.16);
      scoutNode.add(pylon);
    }
    const pylonClamp = toonShipMesh(new THREE.TorusGeometry(0.07, 0.022, 5, 14), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0);
    pylonClamp.position.set(sgn * 0.36, 0.155, 0.94);
    pylonClamp.rotation.y = Math.PI / 2;
    pylonClamp.scale.set(1.7, 1, 1.2);
    scoutNode.add(pylonClamp);
  }

  // Antenna whip + mast base + cabin lights
  gouacheTube(scoutNode, [
    [0.2, 0.16, -0.82], [0.26, 0.4, -0.98], [0.32, 0.66, -1.12], [0.36, 0.82, -1.2],
  ], 0.018, curHullDark, curHullDark, yAxis, 0, 1, 14, 0.5);
  const whipBase = toonShipMesh(new THREE.CylinderGeometry(0.045, 0.06, 0.09, 7), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0.4);
  whipBase.position.set(0.2, 0.17, -0.82);
  whipBase.rotation.z = 0.3;
  scoutNode.add(whipBase);
  const whipBead = new THREE.Mesh(shipGeos.bead, shipGlintMat);
  whipBead.position.set(0.36, 0.82, -1.2);
  whipBead.scale.setScalar(0.7);
  scoutNode.add(whipBead);
  scoutNode.add(shipGlowSprite([0.36, 0.82, -1.2], 0.3, 0.28, 1.1));

  const shipLampPositions = [[-0.455, 0.07, -0.5], [-0.39, 0.07, -0.78], [0.455, 0.07, -0.5], [0.39, 0.07, -0.78]];
  for (const p of shipLampPositions) {
    const lamp = new THREE.Mesh(shipGeos.bead, shipGlintMat);
    lamp.position.set(p[0], p[1], p[2]);
    lamp.scale.setScalar(0.46);
    scoutNode.add(lamp);
    scoutNode.add(shipGlowSprite(p, 0.18, 0.18, p[2] * 3));
  }

  // ---------- Scavenger skiff kit: cargo, tarp, lantern, pennant ----------
  {
    // Longitudinal hull panel seams + rivet rows.
    for (const sgn of [1, -1]) {
      scoutNode.add(tubeFromPoints([
        [sgn * 0.1, 0.17, -1.06], [sgn * 0.3, 0.16, -0.52], [sgn * 0.4, 0.145, 0.02],
        [sgn * 0.35, 0.15, 0.6], [sgn * 0.2, 0.16, 1.0],
      ], 0.012, shipSeamMat, 18, false));
      for (const rv of [[0.17, -0.86], [0.33, -0.32], [0.385, 0.26], [0.26, 0.8]]) {
        const rivet = new THREE.Mesh(shipGeos.bead, shipSeamMat);
        rivet.position.set(sgn * (rv[0] + 0.045), 0.135 + (0.05 - Math.abs(rv[0] - 0.29) * 0.1), rv[1]);
        rivet.scale.setScalar(0.3);
        scoutNode.add(rivet);
      }
    }
    // Raised dorsal turtle-deck behind the canopy with cross ribs + fasteners.
    gouacheTube(scoutNode, [
      [0, 0.385, -0.08], [0, 0.4, 0.2], [0, 0.37, 0.5], [0, 0.3, 0.84],
    ], 0.032, curHullDark, curHullDark, yAxis, 0, 1, 14, 0.6);
    for (const zz of [0.06, 0.26, 0.46, 0.66]) {
      scoutNode.add(tubeFromPoints([
        [-0.14, 0.352, zz], [0, 0.4, zz - 0.02], [0.14, 0.352, zz],
      ], 0.015, shipSeamMat, 8, false));
    }
    const hatch = toonShipMesh(new THREE.CylinderGeometry(0.115, 0.115, 0.03, 14), { a: curWing, b: curHullDark, min: 0, max: 1 }, 0.4);
    hatch.position.set(0, 0.448, 0.34);
    scoutNode.add(hatch);
    const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.016, 5, 18), shipSeamMat);
    hatchRing.position.set(0, 0.46, 0.34);
    hatchRing.rotation.x = Math.PI / 2;
    scoutNode.add(hatchRing);

    // Right wing root: strapped ochre cargo crate with plank lines, corner
    // brackets, rope lashing and tiedown ropes.
    const cargo = new THREE.Group();
    cargo.position.set(0.76, 0.225, 0.16);
    cargo.rotation.set(0.04, 0.2, 0.1);
    cargo.add(toonShipMesh(new THREE.BoxGeometry(0.32, 0.21, 0.44), { a: curWing, b: curHullDark, dir: xAxis, min: 0.5, max: 0.95 }, 0.9));
    // lid + horizontal/vertical plank grooves
    cargo.add(toonShipMesh(new THREE.BoxGeometry(0.34, 0.035, 0.46), { a: curHull, b: curWing, min: 0, max: 1 }, 0.6)).position.y = 0.105;
    for (const sz of [-0.16, -0.05, 0.06, 0.17]) {
      const groove = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.012, 0.012), shipSeamMat);
      groove.position.set(0, 0.125, sz);
      cargo.add(groove);
    }
    for (const sx of [-0.13, 0.13]) for (const sz of [-0.18, 0.18]) {
      const bracket = toonShipMesh(new THREE.BoxGeometry(0.055, 0.16, 0.055), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0.5);
      bracket.position.set(sx, 0.015, sz);
      cargo.add(bracket);
    }
    for (const sz of [-0.11, 0.11]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.238, 0.022, 5, 4), shipSeamMat);
      strap.rotation.y = Math.PI / 2;
      strap.scale.set(1.0, 1.13, 1.0);
      strap.position.set(0, 0.0, sz);
      cargo.add(strap);
    }
    const cargoRope = tubeFromPoints([
      [0.05, 0.125, -0.18], [0.14, 0.02, -0.3], [0.22, -0.07, -0.34],
    ], 0.015, shipSeamMat, 8, false);
    cargo.add(cargoRope);
    scoutNode.add(cargo);

    // Left wing root: rolled tarp with end caps, three rope bands, tiedown
    // and a small lantern hanging beside it.
    const roll = new THREE.Group();
    roll.position.set(-0.75, 0.215, 0.2);
    roll.rotation.set(0.0, -0.08, 0.05);
    const rollGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.58, 12, 1);
    rollGeo.rotateX(Math.PI / 2);
    roll.add(toonShipMesh(rollGeo, { a: curHullDark, b: curWing, dir: zAxis, min: -0.29, max: 0.29 }, 0.8));
    for (const sz of [-0.29, 0.29]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(0.062, 10), shipSeamMat);
      cap.position.z = sz + (sz > 0 ? 0.004 : -0.004);
      if (sz < 0) cap.rotation.y = Math.PI;
      roll.add(cap);
      const spiral = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 4, 10), shipSeamMat);
      spiral.position.z = sz + (sz > 0 ? 0.007 : -0.007);
      roll.add(spiral);
    }
    for (const sz of [-0.17, 0.0, 0.17]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.016, 5, 14), shipSeamMat);
      band.position.z = sz;
      roll.add(band);
    }
    roll.add(tubeFromPoints([[0.0, 0.08, -0.2], [0.08, -0.05, -0.29], [0.12, -0.11, -0.32]], 0.013, shipSeamMat, 8, false));
    scoutNode.add(roll);
    // small brass lantern tucked beside the tarp with a warm glow
    gouacheTube(scoutNode, [
      [-0.64, 0.19, 0.02], [-0.66, 0.3, -0.04], [-0.68, 0.36, -0.06],
    ], 0.014, curTrim, curTrim, yAxis, 0, 1, 8, 0.3);
    const lanternBody = toonShipMesh(new THREE.CylinderGeometry(0.055, 0.07, 0.13, 6), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0.5);
    lanternBody.position.set(-0.68, 0.31, -0.06);
    scoutNode.add(lanternBody);
    const lanternCore = new THREE.Mesh(shipGeos.bead, shipAmberMat);
    lanternCore.position.set(-0.68, 0.31, -0.06);
    lanternCore.scale.setScalar(0.85);
    scoutNode.add(lanternCore);
    scoutNode.add(shipGlowSprite([-0.68, 0.31, -0.06], 0.3, 0.32, 2.4));

    // Hanging wind-charm / lantern under the left wing.
    scoutNode.add(tubeFromPoints([
      [-1.22, -0.005, -0.1], [-1.24, -0.16, -0.11], [-1.22, -0.3, -0.1],
    ], 0.012, shipSeamMat, 8, false));
    const charm = toonShipMesh(new THREE.SphereGeometry(0.065, 8, 6), { a: curWing, b: curWing, dir: yAxis, min: -0.06, max: 0.06 }, 0.5);
    charm.position.set(-1.22, -0.35, -0.1);
    charm.scale.set(1.0, 1.25, 1.0);
    scoutNode.add(charm);
    const charmTail = toonShipMesh(new THREE.ConeGeometry(0.035, 0.16, 5), { a: curTrim, b: curTrim, min: 0, max: 1 }, 0.4);
    charmTail.position.set(-1.22, -0.47, -0.1);
    charmTail.rotation.x = Math.PI;
    scoutNode.add(charmTail);
    scoutNode.add(shipGlowSprite([-1.22, -0.35, -0.1], 0.26, 0.26, 2.1));

    // Tattered swallow-tail pennant on a short stub mast (wave-bent cloth).
    scoutNode.add(tubeFromPoints([
      [-0.62, 0.16, 0.78], [-0.66, 0.34, 0.86], [-0.69, 0.5, 0.93],
    ], 0.016, shipSeamMat, 8, false));
    const pennantShape = new THREE.Shape();
    pennantShape.moveTo(0, 0);
    pennantShape.lineTo(-0.2, 0.09);
    pennantShape.lineTo(-0.38, 0.05);
    pennantShape.lineTo(-0.28, 0.0);
    pennantShape.lineTo(-0.4, -0.055);
    pennantShape.lineTo(-0.19, -0.08);
    pennantShape.closePath();
    const pennantGeo = new THREE.ShapeGeometry(pennantShape, 6);
    {
      const pp = pennantGeo.getAttribute("position");
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i);
        pp.setZ(i, Math.sin(x * 16 + 1) * 0.055 * Math.min(1, -x / 0.16));
      }
      pp.needsUpdate = true;
      pennantGeo.computeVertexNormals();
    }
    const pennant = toonShipMesh(pennantGeo, { a: curWing, b: curHullDark, dir: negXAxis, min: 0, max: 0.38, doubleSide: true }, 0.55);
    pennant.position.set(-0.67, 0.48, 0.93);
    scoutNode.add(pennant);
    // second small coral tatter behind it
    const tatterShape = new THREE.Shape();
    tatterShape.moveTo(0, 0);
    tatterShape.lineTo(-0.2, 0.055);
    tatterShape.lineTo(-0.13, 0);
    tatterShape.lineTo(-0.22, -0.05);
    tatterShape.closePath();
    const tatter = toonShipMesh(new THREE.ShapeGeometry(tatterShape), { a: curHullDark, b: curWing, dir: negXAxis, min: 0, max: 0.22, doubleSide: true }, 0.45);
    tatter.position.set(-0.65, 0.38, 0.88);
    scoutNode.add(tatter);
  }

  // ---------- LD-040: merge the player ship's static detail meshes ----------
  // Every part of the scout is static in scoutNode space (only the glow
  // sprites animate, via their own materials, so those stay as sprites).
  // Bake each part's transform, gouache gradient and contour thickness into
  // merged geometries grouped by material. This collapses ~80 draw calls
  // into ~18 without changing the silhouette or shading.
  const GOUACHE_MERGED_VERT = `
    attribute vec3 aGradSel;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying vec3 vGradSel;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vec4 mv = viewMatrix * worldPos;
      vNormalV = normalize(normalMatrix * normal);
      vViewDir = normalize(-mv.xyz);
      vGradSel = aGradSel;
      gl_Position = projectionMatrix * mv;
    }
  `;
  const GOUACHE_MERGED_FRAG = `
    uniform vec3 uShade;
    uniform vec3 uSun;
    uniform vec3 uRimCol;
    uniform float uRimAmt;
    uniform vec3 uDim;
    uniform vec3 uHull;
    uniform vec3 uHullDark;
    uniform vec3 uWing;
    uniform vec3 uGlass;
    uniform vec3 uDeep;
    uniform vec3 uTrim;
    uniform vec3 uPilot;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying vec3 vGradSel;
    vec3 paletteColor(float i) {
      if (i < 0.5) return uHull;
      if (i < 1.5) return uHullDark;
      if (i < 2.5) return uWing;
      if (i < 3.5) return uGlass;
      if (i < 4.5) return uTrim;
      if (i < 5.5) return uPilot;
      return uDeep;
    }
    void main() {
      vec3 n = normalize(vNormalV);
      vec3 v = normalize(vViewDir);
      vec3 base = mix(paletteColor(vGradSel.x), paletteColor(vGradSel.y), vGradSel.z);
      // weathered paint: low-frequency mottling keyed to the palette role so
      // hull cream carries ochre patina and trim carries cool drift marks
      float pat = sin(vGradSel.z * 21.0 + vGradSel.x * 5.0) * sin(vGradSel.z * 13.0 - vGradSel.x * 3.7 + 1.3);
      base *= 0.94 + 0.09 * pat;
      base *= uDim;
      float ndl = dot(n, normalize(uSun));
      float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.4);
      float lit = smoothstep(-0.28, 0.46, ndl);
      vec3 col = mix(base * uShade, base, lit);
      col = mix(col, base * 1.12 + vec3(0.03) * uDim, smoothstep(0.45, 0.90, ndl) * 0.5);
      col += uRimCol * rim * uRimAmt;
      gl_FragColor = vec4(col, 1.0);
    }
  `;
  const CONTOUR_MERGED_VERT = `
    void main() {
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  function mergedGouacheMaterial(side) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uShade: { value: SHADE_TINT },
        uSun: GOUACHE_SUN,
        uRimCol: shipRim,
        uRimAmt: shipRimAmt,
        uDim: shipDim,
        uHull: { value: curHull },
        uHullDark: { value: curHullDark },
        uWing: { value: curWing },
        uGlass: { value: curGlass },
        uDeep: { value: curDeep },
        uTrim: { value: curTrim },
        uPilot: { value: curPilot },
      },
      vertexShader: GOUACHE_MERGED_VERT,
      fragmentShader: GOUACHE_MERGED_FRAG,
      side: side,
    });
  }
  const mergedContourMat = new THREE.ShaderMaterial({
    uniforms: { uInk: { value: curInk } },
    vertexShader: CONTOUR_MERGED_VERT,
    fragmentShader: CONTOUR_FRAG,
    side: THREE.BackSide,
  });

  function mergeGeoList(list, needNormal, extraAttr) {
    let total = 0;
    const prepared = [];
    for (let i = 0; i < list.length; i++) {
      const g = list[i].index ? list[i].toNonIndexed() : list[i];
      const count = g.attributes.position.count;
      prepared.push({ g, count });
      total += count;
    }
    const pos = new Float32Array(total * 3);
    const nor = needNormal ? new Float32Array(total * 3) : null;
    const extra = extraAttr ? new Float32Array(total * 3) : null;
    let off = 0;
    for (let i = 0; i < prepared.length; i++) {
      const g = prepared[i].g;
      const count = prepared[i].count;
      pos.set(g.attributes.position.array, off * 3);
      if (needNormal) nor.set(g.attributes.normal.array, off * 3);
      if (extra) extra.set(g.attributes[extraAttr].array, off * 3);
      off += count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    if (needNormal) out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    if (extra) out.setAttribute(extraAttr, new THREE.BufferAttribute(extra, 3));
    out.computeBoundingSphere();
    return out;
  }

  function mergePlayerShipGeometry(root) {
    const gouacheRoles = new Map([
      [curHull, 0], [curHullDark, 1], [curWing, 2], [curGlass, 3], [curTrim, 4], [curPilot, 5], [curDeep, 6],
    ]);
    root.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const gouacheFront = [];
    const gouacheDouble = [];
    const contours = [];
    const basicGroups = new Map();
    const remove = [];
    const local = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();

    root.traverse((obj) => {
      if (!obj.isMesh) return;
      const mat = obj.material;
      if (!mat) return;
      local.multiplyMatrices(invRoot, obj.matrixWorld);
      if (mat.isShaderMaterial && mat.uniforms && mat.uniforms.uGradDir) {
        // Gouache fill: store each vertex's palette roles + gradient factor so
        // live skin/palette color updates still apply, then transform into
        // scoutNode space.
        const g0 = obj.geometry;
        const pos = g0.getAttribute("position");
        const sel = new Float32Array(pos.count * 3);
        const roleA = gouacheRoles.get(mat.uniforms.uColorA.value) || 0;
        const roleB = gouacheRoles.get(mat.uniforms.uColorB.value) || 0;
        const dir = mat.uniforms.uGradDir.value;
        const min = mat.uniforms.uGradMin.value;
        const max = mat.uniforms.uGradMax.value;
        const span = Math.max(max - min, 0.0001);
        for (let i = 0; i < pos.count; i++) {
          const dot = pos.getX(i) * dir.x + pos.getY(i) * dir.y + pos.getZ(i) * dir.z;
          sel[i * 3] = roleA;
          sel[i * 3 + 1] = roleB;
          sel[i * 3 + 2] = clamp((dot - min) / span, 0, 1);
        }
        const g = g0.clone();
        g.setAttribute("aGradSel", new THREE.BufferAttribute(sel, 3));
        g.applyMatrix4(local);
        (mat.side === THREE.DoubleSide ? gouacheDouble : gouacheFront).push(g);
        remove.push(obj);
      } else if (mat.isShaderMaterial && mat.uniforms && mat.uniforms.uThick) {
        // Ink contour shell: bake `position + normal * thickness` in its own
        // local space, then transform into scoutNode space.
        const g0 = obj.geometry;
        const pos = g0.getAttribute("position");
        const normal = g0.getAttribute("normal");
        const thick = mat.uniforms.uThick.value;
        const outPos = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          n.fromBufferAttribute(normal, i);
          if (n.lengthSq() > 0) n.normalize();
          v.fromBufferAttribute(pos, i).addScaledVector(n, thick).applyMatrix4(local);
          outPos[i * 3] = v.x;
          outPos[i * 3 + 1] = v.y;
          outPos[i * 3 + 2] = v.z;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(outPos, 3));
        if (g0.index) g.setIndex(g0.index.clone());
        contours.push(g);
        remove.push(obj);
      } else if (mat.isMeshBasicMaterial) {
        let list = basicGroups.get(mat);
        if (!list) {
          list = [];
          basicGroups.set(mat, list);
        }
        const g = obj.geometry.clone();
        g.applyMatrix4(local);
        list.push(g);
        remove.push(obj);
      }
    });

    for (let i = 0; i < remove.length; i++) {
      const obj = remove[i];
      if (obj.parent) obj.parent.remove(obj);
    }

    function addMerged(list, material, needNormal, extraAttr) {
      if (!list.length) return;
      const mesh = new THREE.Mesh(mergeGeoList(list, needNormal, extraAttr), material);
      mesh.frustumCulled = false;
      root.add(mesh);
    }
    addMerged(gouacheFront, mergedGouacheMaterial(THREE.FrontSide), true, "aGradSel");
    addMerged(gouacheDouble, mergedGouacheMaterial(THREE.DoubleSide), true, "aGradSel");
    addMerged(contours, mergedContourMat, false, null);
    basicGroups.forEach((list, material) => {
      addMerged(list, material, false, null);
    });
  }
  mergePlayerShipGeometry(scoutNode);

  function refreshShipMaterials() {
    shipSeamMat.color.copy(curInk);
    shipIntakeMat.color.copy(curDeep);
    // HDR emitter values: only true emitters cross the bloom threshold (~1.18)
    engineMat.color.copy(curOrb).multiplyScalar(1.95);
    engineRingMat.color.copy(curAccent).multiplyScalar(1.55);
    edgeGlowMat.color.copy(curAccent).multiplyScalar(1.15);
  }


  // ---------- Glowing river lights (reachable chain, collection.js) ----------
  const ORB_COUNT = COLLECTION_ORB_COUNT;
  const orbGeo = new THREE.BufferGeometry();
  const orbPositions = new Float32Array(ORB_COUNT * 3);
  const orbSizes = new Float32Array(ORB_COUNT);
  const orbBaseSizes = new Float32Array(ORB_COUNT);
  for (let i = 0; i < ORB_COUNT; i++) {
    orbPositions[i * 3 + 1] = -999;
    orbBaseSizes[i] = rand(0.64, 0.98);
    orbSizes[i] = orbBaseSizes[i];
  }
  const orbAttrPos = new THREE.BufferAttribute(orbPositions, 3);
  orbAttrPos.setUsage(THREE.DynamicDrawUsage);
  orbGeo.setAttribute("position", orbAttrPos);
  orbGeo.setAttribute("aSize", new THREE.BufferAttribute(orbSizes, 1));

  const orbUniforms = {
    uColor: { value: curOrb },
    uPixelRatio,
    uPulse: { value: 0 },
  };

  const orbMat = new THREE.ShaderMaterial({
    uniforms: orbUniforms,
    vertexShader: `
      attribute float aSize;
      uniform float uPixelRatio;
      uniform float uPulse;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        gl_PointSize = aSize * uPixelRatio * (1.0 + uPulse * 0.14) * (150.0 / dist);
        gl_PointSize = min(gl_PointSize, 54.0 * uPixelRatio);
        vFade = 1.0 - smoothstep(108.0, 134.0, dist);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vFade;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.8);
        float core = smoothstep(0.30, 0.0, d);
        float ring = smoothstep(0.62, 0.52, d) * smoothstep(0.34, 0.44, d);
        float a = (halo * 0.62 + core + ring * 0.28) * vFade;
        vec3 col = uColor * (halo * 0.62 + core * 1.12 + ring * 0.5);
        // warm core, cool cyan halo: reads as living light, not a white ball
        col = mix(col, col * vec3(0.82, 1.0, 1.06), halo * 0.6);
        gl_FragColor = vec4(col, min(a, 1.0));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const orbPoints = new THREE.Points(orbGeo, orbMat);
  orbPoints.frustumCulled = false;
  scene.add(orbPoints);

  const orbs = Array.from({ length: ORB_COUNT }, () => ({
    x: 0, y: 4, z: 0, phase: 0, index: -1,
  }));

  // The light chain is an infinite deterministic stream along the river:
  // every orb is a chain index, and collecting/passing the head recycles it
  // to the tail (orbNextIndex++). The active window therefore always spans
  // ~176 u ahead of the ship with 7+ lights inside 80 u. Every point comes
  // from collection.js chainPoint(), which clamps x inside the corridor and
  // y inside the terrain+2.5..8 band — 100% of lights are reachable.
  let orbOriginZ = 0;
  let orbLaneX = 0;
  let orbNextIndex = 0;
  let orbChainLive = false;
  const orbScratch = { x: 0, y: 0, z: 0 };

  function assignChainOrb(orb, index) {
    chainPoint(world, orbOriginZ, index, orbLaneX, FLIGHT.ceiling, orbScratch);
    orb.x = orbScratch.x;
    orb.y = orbScratch.y;
    orb.z = orbScratch.z;
    orb.index = index;
    orb.phase = (index * 1.6180339) % (Math.PI * 2);
  }

  function reanchorChain(sx, sy, sz, opening) {
    shipX = Number.isFinite(sx) ? sx : shipX;
    shipY = Number.isFinite(sy) ? sy : shipY;
    shipZ = Number.isFinite(sz) ? sz : shipZ;
    orbOriginZ = shipZ - (opening ? 9 : 12);
    orbLaneX = shipX;
    orbNextIndex = ORB_COUNT;
    orbChainLive = true;
    for (let i = 0; i < ORB_COUNT; i++) assignChainOrb(orbs[i], i);
    // First flight (LD-034 / Judge 4 P0-5): the opening three lights sit at
    // the ship's CURRENT altitude (so even a 5 s idle start collects them).
    if (opening) {
      for (let i = 0; i < 3; i++) {
        openingTrailPoint(world, { x: shipX, y: shipY, z: shipZ }, i, FLIGHT.ceiling, orbScratch);
        const o = orbs[i];
        o.x = orbScratch.x;
        o.y = orbScratch.y;
        o.z = orbScratch.z;
        o.index = i;
        o.phase = i * 2.1;
      }
    }
  }

  function initOrbs() {
    reanchorChain(shipX, shipY, shipZ, onboarding.isFirstRun());
  }

  function recycleOrb(orb) {
    // Continue the chain at its tail so the active window stays contiguous.
    assignChainOrb(orb, orbNextIndex++);
  }

  // ---------- Scattered lights (gust recovery, Judge 2 P1-1) ----------
  // A gust throws the lost carry ahead of the ship as drifting motes that can
  // be picked up again within their lifetime. One extra Points draw, only
  // visible while motes are live.
  const SCATTER_COUNT = 8;
  const scatterPositions = new Float32Array(SCATTER_COUNT * 3);
  for (let i = 0; i < SCATTER_COUNT; i++) scatterPositions[i * 3 + 1] = -999;
  const scatterGeo = new THREE.BufferGeometry();
  const scatterAttr = new THREE.BufferAttribute(scatterPositions, 3);
  scatterAttr.setUsage(THREE.DynamicDrawUsage);
  scatterGeo.setAttribute("position", scatterAttr);
  const scatterMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: curSecondary }, uPixelRatio },
    vertexShader: `
      uniform float uPixelRatio;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        gl_PointSize = clamp(uPixelRatio * 150.0 / dist * 1.25, 2.0 * uPixelRatio, 40.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.4);
        float core = smoothstep(0.34, 0.0, d);
        float ring = smoothstep(0.66, 0.5, d) * smoothstep(0.3, 0.42, d);
        gl_FragColor = vec4(uColor * (halo + core * 1.2 + ring * 0.6), min(1.0, halo * 0.8 + core + ring * 0.3));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const scatterPoints = new THREE.Points(scatterGeo, scatterMat);
  scatterPoints.frustumCulled = false;
  scatterPoints.name = "scattered-lights";
  scatterPoints.visible = false;
  scene.add(scatterPoints);
  const scattered = Array.from({ length: SCATTER_COUNT }, () => ({
    active: false, x: 0, y: 0, z: 0, age: 0, life: 0, phase: 0,
  }));
  let scatteredLive = 0;

  function clearScatteredLights() {
    for (let i = 0; i < SCATTER_COUNT; i++) {
      scattered[i].active = false;
      scatterPositions[i * 3 + 1] = -999;
    }
    scatteredLive = 0;
    scatterAttr.needsUpdate = true;
    scatterPoints.visible = false;
  }

  function spawnScatteredLights(count, sx, sy, sz) {
    const n = Math.max(0, Math.min(SCATTER_COUNT, Math.round(count)));
    if (n <= 0) return;
    for (let i = 0; i < n; i++) {
      let slot = null;
      for (let k = 0; k < SCATTER_COUNT; k++) {
        if (!scattered[k].active) { slot = scattered[k]; break; }
      }
      if (!slot) break;
      const z = sz - 14 - i * 8 - (i % 2) * 3;
      const center = canyonCenter(z);
      const limit = Math.max(0.4, corridorHalf(z) - 1.8);
      const side = i % 2 === 0 ? -1 : 1;
      const off = side * Math.min(limit, 1.4 + (i >> 1) * 1.5);
      const x = center + off;
      const ground = terrainHeightJS(x, z);
      slot.active = true;
      slot.x = x;
      slot.z = z;
      slot.y = clamp(sy + (i % 2 === 0 ? -1.2 : 1.4), ground + 2.6, Math.min(ground + 7.5, FLIGHT.ceiling - 2.5));
      slot.age = 0;
      slot.life = 22;
      slot.phase = i * 1.3;
    }
  }

  function updateScatteredLights(dt) {
    let live = 0;
    for (let i = 0; i < SCATTER_COUNT; i++) {
      const s = scattered[i];
      if (!s.active) {
        scatterPositions[i * 3 + 1] = -999;
        continue;
      }
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        scatterPositions[i * 3 + 1] = -999;
        continue;
      }
      const bob = Math.sin(time * 2.4 + s.phase) * 0.28;
      const px = s.x, py = s.y + bob, pz = s.z;
      if (started) {
        const dx = px - shipX, dy = py - shipY, dz = pz - shipZ;
        if (dx * dx + dy * dy + dz * dz < 3.4 * 3.4) {
          s.active = false;
          scatterPositions[i * 3 + 1] = -999;
          score += 1;
          scoreEl.textContent = String(score);
          scoreChip.classList.remove("pop");
          void scoreChip.offsetWidth;
          scoreChip.classList.add("pop");
          pulse = Math.max(pulse, 0.7);
          spawnBurst(px, py, pz);
          const info = gameplay.addLight(px, py, pz);
          playChime(info);
          applySeasonPalette();
          continue;
        }
      }
      live += 1;
      scatterPositions[i * 3] = px;
      scatterPositions[i * 3 + 1] = py;
      scatterPositions[i * 3 + 2] = pz;
    }
    scatteredLive = live;
    scatterPoints.visible = live > 0;
    scatterAttr.needsUpdate = true;
  }

  // ---------- Orbiting fireflies (collected lights) ----------
  const MAX_FIREFLIES = 16;
  const fireflyGeo = new THREE.BufferGeometry();
  const fireflyPositions = new Float32Array(MAX_FIREFLIES * 3);
  const fireflySizes = new Float32Array(MAX_FIREFLIES);
  for (let i = 0; i < MAX_FIREFLIES; i++) {
    fireflyPositions[i * 3 + 1] = -999;
    fireflySizes[i] = rand(0.22, 0.34);
  }
  const fireflyPosAttr = new THREE.BufferAttribute(fireflyPositions, 3);
  fireflyPosAttr.setUsage(THREE.DynamicDrawUsage);
  fireflyGeo.setAttribute("position", fireflyPosAttr);
  fireflyGeo.setAttribute("aSize", new THREE.BufferAttribute(fireflySizes, 1));

  const fireflyMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: curOrb },
      uPixelRatio,
      uPulse: { value: 0 },
    },
    vertexShader: `
      attribute float aSize;
      uniform float uPixelRatio;
      uniform float uPulse;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        gl_PointSize = aSize * uPixelRatio * (1.0 + uPulse * 0.16) * (150.0 / dist);
        gl_PointSize = min(gl_PointSize, 28.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.6);
        float core = smoothstep(0.36, 0.0, d);
        vec3 col = uColor * (halo * 0.58 + core * 1.08);
        col = mix(col, col * vec3(0.82, 1.0, 1.06), halo * 0.6);
        gl_FragColor = vec4(col, min(halo * 0.66 + core, 1.0));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const fireflyPoints = new THREE.Points(fireflyGeo, fireflyMat);
  fireflyPoints.frustumCulled = false;
  scene.add(fireflyPoints);

  function clearFireflies() {
    fireflyPositions.fill(-999);
    fireflyPosAttr.needsUpdate = true;
  }

  function updateFireflies() {
    // Carry halo: only lights CURRENTLY aboard orbit the hull (they stream
    // away at delivery and thin out when a gust scatters the carry).
    const active = Math.min(carriedHalo, MAX_FIREFLIES);
    const bob = Math.sin(time * 2.6) * 0.045;
    for (let i = 0; i < MAX_FIREFLIES; i++) {
      if (i < active) {
        const phase = time * (0.85 + (i % 4) * 0.09) + i * 2.399963;
        const radius = 1.15 + (i % 3) * 0.34;
        const lx = Math.cos(phase) * radius;
        const lz = 0.35 + Math.sin(phase) * radius * 0.62;
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        fireflyPositions[i * 3] = shipX + cy * lx + sy * lz;
        fireflyPositions[i * 3 + 1] = shipY + bob + Math.sin(phase * 1.7 + i * 0.6) * 0.32 + ((i % 2) ? 0.18 : -0.14);
        fireflyPositions[i * 3 + 2] = shipZ - sy * lx + cy * lz;
      } else {
        fireflyPositions[i * 3 + 1] = -999;
      }
    }
    fireflyPosAttr.needsUpdate = true;
  }

  // ---------- Sky creatures (visitor sightings) ----------
  const visitorGeo = {
    mantaBody: (() => {
      const g = new THREE.SphereGeometry(0.5, 14, 10);
      g.scale(0.62, 0.3, 1.75);
      applyGradientY(g, 0xf3e3c2, 0x1f5558, -0.15, 0.15);
      return g;
    })(),
    mantaWing: (() => {
      const g = makeLeafWingGeo(0.95, 1.05, 0.08);
      applyWingGradient(g, 0xf4d9a8, 0x3f8f86, 0.247, 2.204);
      return g;
    })(),
    mantaTail: (() => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 1.15),
        new THREE.Vector3(0.12, 0.08, 1.8),
        new THREE.Vector3(-0.08, 0.16, 2.5),
        new THREE.Vector3(0.06, 0.05, 3.2),
      ]);
      return new THREE.TubeGeometry(curve, 14, 0.035, 5, false);
    })(),
    jellyBell: (() => {
      const g = new THREE.SphereGeometry(0.62, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
      g.scale(1, 0.82, 1);
      applyGradientY(g, 0xffe8d2, 0xcf6f8a, -0.13, 0.51);
      return g;
    })(),
    jellyTentacle: new THREE.CylinderGeometry(0.018, 0.004, 1.35, 5, 1, true),
    podBody: (() => {
      const pts = [
        new THREE.Vector2(0.0, -0.95),
        new THREE.Vector2(0.16, -0.86),
        new THREE.Vector2(0.32, -0.55),
        new THREE.Vector2(0.4, -0.05),
        new THREE.Vector2(0.34, 0.42),
        new THREE.Vector2(0.16, 0.8),
        new THREE.Vector2(0.0, 0.9),
      ];
      const g = new THREE.LatheGeometry(pts, 18);
      g.rotateX(-Math.PI / 2);
      applyGradientY(g, 0xf0d9b5, 0x8f4638, -0.4, 0.4);
      return g;
    })(),
    podFin: (() => {
      const g = makeLeafWingGeo(0.58, 0.9, 0.07);
      applyWingGradient(g, 0xffe2b0, 0xb8553e, 0.151, 1.346);
      return g;
    })(),
  };

  function buildVisitorCreature(kind, color) {
    const group = new THREE.Group();
    const glowMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glow = new THREE.Sprite(glowMat);
    group.add(glow);

    // Palette-reactive bioluminescent parts
    const tintMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const bodyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const membraneMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    let wingL = null;
    let wingR = null;
    const tentacles = [];

    if (kind === 0) {
      // Sky manta — broad leaf-winged glider
      glow.scale.set(3.2, 2.6, 1);
      glow.position.set(0, 0.05, 0.25);
      group.add(new THREE.Mesh(visitorGeo.mantaBody, bodyMat));
      wingR = new THREE.Group();
      const membraneR = new THREE.Mesh(visitorGeo.mantaWing, membraneMat);
      const glowR = new THREE.Mesh(visitorGeo.mantaWing, tintMat);
      glowR.position.set(0, 0.02, 0);
      glowR.scale.set(0.92, 1, 0.92);
      wingR.add(membraneR, glowR);
      wingR.position.set(0.22, 0.02, 0.1);
      wingR.scale.set(0.82, 1, 0.82);
      wingL = new THREE.Group();
      const membraneL = new THREE.Mesh(visitorGeo.mantaWing, membraneMat);
      membraneL.scale.x = -1;
      const glowL = new THREE.Mesh(visitorGeo.mantaWing, tintMat);
      glowL.position.set(0, 0.02, 0);
      glowL.scale.set(-0.94, 1, 0.94);
      wingL.add(membraneL, glowL);
      wingL.position.set(-0.22, 0.02, 0.1);
      wingL.scale.set(0.82, 1, 0.82);
      group.add(wingR, wingL);
      const tail = new THREE.Mesh(visitorGeo.mantaTail, tintMat);
      tail.scale.set(1, 1, 0.85);
      group.add(tail);
    } else if (kind === 1) {
      // Drifting balloon-jelly
      glow.scale.set(2.7, 2.7, 1);
      glow.position.set(0, 0.1, 0);
      const bell = new THREE.Mesh(
        visitorGeo.jellyBell,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.86,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      group.add(bell);
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 8),
        new THREE.MeshBasicMaterial({
          color: 0xfff3d6,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      core.position.y = 0.16;
      core.scale.y = 0.8;
      group.add(core);
      for (let t = 0; t < 5; t++) {
        const a = (t / 5) * Math.PI * 2 + 0.4;
        const ten = new THREE.Mesh(visitorGeo.jellyTentacle, tintMat);
        ten.position.set(Math.cos(a) * 0.26, -0.62, Math.sin(a) * 0.26);
        ten.userData.phase = a;
        group.add(ten);
        tentacles.push(ten);
      }
    } else {
      // Scavenger pod skiff — another wanderer's seed-pod craft
      glow.scale.set(2.8, 2.8, 1);
      glow.position.set(0, 0.05, 0.5);
      const body = new THREE.Mesh(visitorGeo.podBody, bodyMat);
      body.scale.set(1.05, 0.68, 1.0);
      group.add(body);
      wingR = new THREE.Group();
      const finR = new THREE.Mesh(visitorGeo.podFin, membraneMat);
      const finGlowR = new THREE.Mesh(visitorGeo.podFin, tintMat);
      finGlowR.position.y = 0.02;
      finGlowR.scale.set(0.9, 1, 0.9);
      wingR.add(finR, finGlowR);
      wingR.position.set(0.24, 0, 0.1);
      wingL = new THREE.Group();
      const finL = new THREE.Mesh(visitorGeo.podFin, membraneMat);
      finL.scale.x = -1;
      const finGlowL = new THREE.Mesh(visitorGeo.podFin, tintMat);
      finGlowL.position.y = 0.02;
      finGlowL.scale.set(-0.9, 1, 0.9);
      wingL.add(finL, finGlowL);
      wingL.position.set(-0.24, 0, 0.1);
      group.add(wingR, wingL);
      const engine = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 7), tintMat);
      engine.position.set(0, 0, 0.82);
      group.add(engine);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 5, 16), tintMat);
      ring.position.z = 0.72;
      group.add(ring);
    }
    return { group, glowMat, tintMats: [tintMat], wingL, wingR, tentacles };
  }

  // Fewer sky creatures on small screens: each visitor is 7-8 draw calls.
  const VISITOR_COUNT = QUALITY.visitorCount;
  const VISITOR_ROLES = ["accent", "secondary", "orb", "accent", "secondary", "orb"];
  const visitors = [];

  function roleColor(role) {
    if (role === "accent") return curAccent;
    if (role === "secondary") return curSecondary;
    return curOrb;
  }

  for (let i = 0; i < VISITOR_COUNT; i++) {
    const kind = i % 3;
    const role = VISITOR_ROLES[i];
    const built = buildVisitorCreature(kind, roleColor(role));
    built.group.visible = false;
    scene.add(built.group);
    visitors.push({
      kind,
      role,
      group: built.group,
      glowMat: built.glowMat,
      tintMats: built.tintMats,
      wingL: built.wingL,
      wingR: built.wingR,
      tentacles: built.tentacles,
      scale: kind === 1 ? rand(0.72, 0.98) : kind === 2 ? rand(0.66, 0.84) : rand(0.8, 1.08),
      active: false,
      timer: 0,
      wx: 0,
      wz: 0,
      dirX: 0,
      dirZ: -1,
      baseY: 4,
      weaveAmp: 1,
      weaveFreq: 0.5,
      phase: 0,
      headOn: false,
      forwardSpeed: 15,
      bank: 0,
      trailAccum: 0,
      pinged: false,
    });
  }

  function visitorFade(dist) {
    return 1 - smoothstep(90, 125, dist);
  }

  function spawnVisitor(v, near) {
    v.active = true;
    const ang = yaw + rand(-0.62, 0.62);
    const dist = near ? rand(42, 112) : rand(110, 205);
    v.wx = shipX - Math.sin(ang) * dist;
    v.wz = shipZ - Math.cos(ang) * dist;
    v.baseY = Math.max(3.6, terrainHeightJS(v.wx, v.wz) + rand(2.8, 8.5));
    v.weaveAmp = rand(0.3, 0.85);
    v.weaveFreq = rand(0.35, 0.75);
    v.phase = Math.random() * Math.PI * 2;
    v.headOn = Math.random() < 0.22;
    let dirAng;
    if (v.headOn) {
      dirAng = ang + Math.PI + rand(-0.22, 0.22);
      v.forwardSpeed = rand(8, 16);
    } else {
      dirAng = ang + rand(-0.5, 0.5);
      v.forwardSpeed = Math.random() < 0.62 ? rand(8, 22) : rand(33, 42);
    }
    v.dirX = -Math.sin(dirAng);
    v.dirZ = -Math.cos(dirAng);
    v.bank = 0;
    v.trailAccum = Math.random();
    v.pinged = false;
    v.timer = 0;

    const sideX = -v.dirZ, sideZ = v.dirX;
    const weave = Math.sin(time * v.weaveFreq + v.phase) * v.weaveAmp;
    v.group.position.set(v.wx + sideX * weave, v.baseY, v.wz + sideZ * weave);
    v.group.rotation.set(0, Math.atan2(-v.dirX, -v.dirZ), 0);
    const fade = visitorFade(dist);
    v.group.scale.setScalar(v.scale * fade);
    v.group.visible = fade > 0.02;
    const col = roleColor(v.role);
    v.glowMat.color.copy(col);
    for (let k = 0; k < v.tintMats.length; k++) v.tintMats[k].color.copy(col);
  }

  function updateVisitors(dt) {
    const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);
    for (let i = 0; i < VISITOR_COUNT; i++) {
      const v = visitors[i];
      if (!v.active) {
        v.timer -= dt;
        if (v.timer <= 0) spawnVisitor(v, false);
        continue;
      }

      v.wx += v.dirX * v.forwardSpeed * dt;
      v.wz += v.dirZ * v.forwardSpeed * dt;
      const dxs = v.wx - shipX, dzs = v.wz - shipZ;
      const dist2 = dxs * dxs + dzs * dzs;
      const behind = dxs * Math.sin(yaw) + dzs * Math.cos(yaw);
      if (behind > 30 || dist2 > 200 * 200) {
        v.active = false;
        v.group.visible = false;
        v.timer = rand(5, 13);
        continue;
      }
      const fade = visitorFade(Math.sqrt(dist2));
      v.group.visible = fade > 0.02;

      const sideX = -v.dirZ, sideZ = v.dirX;
      const weave = Math.sin(time * v.weaveFreq + v.phase) * v.weaveAmp;
      const x = v.wx + sideX * weave;
      const z = v.wz + sideZ * weave;
      const y = v.baseY + Math.sin(time * 0.85 + v.phase * 1.3) * 0.55;
      const drift = Math.cos(time * v.weaveFreq + v.phase) * v.weaveAmp * v.weaveFreq;
      const targetBank = clamp(-drift * 1.4, -0.45, 0.45);
      v.bank = damp(v.bank, targetBank, 3, dt);
      const visYaw = Math.atan2(-v.dirX, -v.dirZ);

      v.group.position.set(x, y, z);
      v.group.rotation.set(
        Math.sin(time * 0.7 + v.phase) * 0.06,
        visYaw + Math.sin(time * v.weaveFreq + v.phase) * 0.12,
        v.bank
      );
      const col = roleColor(v.role);
      v.glowMat.color.copy(col);
      for (let k = 0; k < v.tintMats.length; k++) v.tintMats[k].color.copy(col);

      // Organic motion: wings flutter, jellies breathe and trail their tendrils
      if (v.wingR && v.wingL) {
        const flap = Math.sin(time * (v.kind === 0 ? 2.3 : 3.0) + v.phase * 2.0);
        const amp = v.kind === 0 ? 0.18 : 0.12;
        const base = v.kind === 0 ? 0.06 : 0.05;
        v.wingR.rotation.z = base + flap * amp;
        v.wingL.rotation.z = -base - flap * amp;
      }
      if (v.kind === 1) {
        const beat = Math.sin(time * 1.8 + v.phase);
        v.group.scale.set(
          v.scale * fade * (1 + beat * 0.05),
          v.scale * fade * (1 - beat * 0.065),
          v.scale * fade * (1 + beat * 0.05)
        );
        for (let k = 0; k < v.tentacles.length; k++) {
          const ten = v.tentacles[k];
          ten.rotation.x = Math.sin(time * 1.5 + v.phase + ten.userData.phase) * 0.2;
          ten.rotation.z = Math.cos(time * 1.2 + v.phase + ten.userData.phase) * 0.16;
        }
      } else {
        v.group.scale.setScalar(v.scale * fade);
      }

      if (dxs * dxs + dzs * dzs < 170 * 170) {
        v.trailAccum += dt * (v.headOn ? 14 : 20) * effectScale();
        while (v.trailAccum >= 1) {
          v.trailAccum -= 1;
          emitParticle(
            x + rand(-0.18, 0.18),
            y + rand(-0.1, 0.1),
            z + rand(-0.18, 0.18),
            v.dirX * v.forwardSpeed * 0.22 + rand(-0.5, 0.5),
            rand(-0.2, 0.2),
            v.dirZ * v.forwardSpeed * 0.22 + rand(-0.5, 0.5),
            rand(0.35, 0.7),
            rand(0.07, 0.14),
            col.r * 0.7 + 0.3,
            col.g * 0.8 + 0.2,
            col.b * 0.8 + 0.2,
            1.5,
            0
          );
        }
      }

      if (!v.pinged) {
        const ddx = x - shipX, ddz = z - shipZ;
        if (ddx * ddx + ddz * ddz < 36 && Math.abs(y - shipY) < 5) {
          v.pinged = true;
          if (started) {
            for (let k = 0; k < 8; k++) {
              emitParticle(
                x + rand(-0.5, 0.5), y + rand(-0.4, 0.4), z + rand(-0.4, 0.4),
                rand(-1.6, 1.6), rand(-1.0, 1.0), rand(-1.6, 1.6),
                rand(0.35, 0.7), rand(0.08, 0.16),
                col.r * 0.8 + 0.2, col.g * 0.8 + 0.2, col.b * 0.8 + 0.2,
                1.8, 0
              );
            }
            playVisitorPass(v.headOn);
          }
        }
      }
    }
  }

  function initVisitors() {
    for (let i = 0; i < VISITOR_COUNT; i++) {
      const v = visitors[i];
      v.active = false;
      v.group.visible = false;
      if (i < 2) {
        spawnVisitor(v, true);
      } else {
        v.timer = rand(0.5, 5) + i * 1.1;
      }
    }
  }

  // ---------- Particles (trail + collect bursts) ----------
  // LD-019: a smaller pool and sparser trail so the ship reads as one clean
  // ribbon instead of a cloud of competing dots.
  const MAX_PARTICLES = 300;
  const particles = new Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles[i] = {
      life: 0, maxLife: 1, x: 0, y: -999, z: 0,
      vx: 0, vy: 0, vz: 0, size: 0,
      r: 0, g: 0, b: 0, drag: 1.4, gravity: 0,
    };
  }
  let particleCursor = 0;

  const pPositions = new Float32Array(MAX_PARTICLES * 3);
  const pColors = new Float32Array(MAX_PARTICLES * 3);
  const pSizes = new Float32Array(MAX_PARTICLES);
  const pLifes = new Float32Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) pPositions[i * 3 + 1] = -999;

  const particleGeo = new THREE.BufferGeometry();
  const pPosAttr = new THREE.BufferAttribute(pPositions, 3);
  const pColAttr = new THREE.BufferAttribute(pColors, 3);
  const pSizeAttr = new THREE.BufferAttribute(pSizes, 1);
  const pLifeAttr = new THREE.BufferAttribute(pLifes, 1);
  pPosAttr.setUsage(THREE.DynamicDrawUsage);
  pColAttr.setUsage(THREE.DynamicDrawUsage);
  pSizeAttr.setUsage(THREE.DynamicDrawUsage);
  pLifeAttr.setUsage(THREE.DynamicDrawUsage);
  particleGeo.setAttribute("position", pPosAttr);
  particleGeo.setAttribute("aColor", pColAttr);
  particleGeo.setAttribute("aSize", pSizeAttr);
  particleGeo.setAttribute("aLife", pLifeAttr);

  const particleMat = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio },
    vertexShader: `
      attribute float aSize;
      attribute float aLife;
      attribute vec3 aColor;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vLife;
      void main() {
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        // Fade with distance so far trail points dissolve instead of merging
        // into one bright smear (LD-019).
        vLife = aLife * (1.0 - smoothstep(52.0, 122.0, dist));
        gl_PointSize = aSize * uPixelRatio * (200.0 / dist) * (0.45 + 0.55 * aLife);
        gl_PointSize = min(gl_PointSize, 34.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.6);
        float core = smoothstep(0.34, 0.0, d);
        float a = (halo * 0.62 + core * 0.9) * vLife;
        gl_FragColor = vec4(vColor * (halo * 0.55 + core * 1.05), min(a, 1.0));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  scene.add(particlePoints);

  function emitParticle(x, y, z, vx, vy, vz, life, size, r, g, b, drag, gravity) {
    const p = particles[particleCursor];
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    p.life = p.maxLife = life;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.size = size;
    p.r = r; p.g = g; p.b = b;
    p.drag = drag; p.gravity = gravity;
  }

  function clearParticles() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      particles[i].life = 0;
      pPositions[i * 3 + 1] = -999;
      pLifes[i] = 0;
      pSizes[i] = 0;
    }
    pPosAttr.needsUpdate = true;
    pSizeAttr.needsUpdate = true;
    pLifeAttr.needsUpdate = true;
  }

  // ---------- Audio: adaptive procedural director (audio.js) ----------
  // One WebAudio graph, no assets: layered wind/river/rain/storm beds, an
  // evolving region score (pad chords, sparse pentatonic plucks, sub pulse),
  // speed-tied engine hum, collect/deliver/payout/gust cues and soft UI
  // clicks. Mute persists across reloads. Master / ambience / effects remain
  // the three mix buses (LD-025) and the mix persists in localStorage.
  const MUTE_KEY = "lumen-drift:muted";
  const MIX_KEY = "lumen-drift:audio-mix:v1";
  let audio = null;
  let muted = false;
  try { muted = window.localStorage.getItem(MUTE_KEY) === "1"; } catch (err) { /* private mode */ }

  const mix = { master: 1, ambience: 1, effects: 1 };
  try {
    const saved = JSON.parse(window.localStorage.getItem(MIX_KEY) || "null");
    if (saved && typeof saved === "object") {
      for (const name of Object.keys(mix)) {
        const v = Number(saved[name]);
        if (Number.isFinite(v)) mix[name] = clamp(v, 0, 1);
      }
    }
  } catch (err) { /* private mode or bad JSON: keep the defaults */ }

  function saveMix() {
    try { window.localStorage.setItem(MIX_KEY, JSON.stringify(mix)); } catch (err) { /* private mode */ }
  }

  function syncSoundButton() {
    if (!soundBtn) return;
    soundBtn.setAttribute("aria-pressed", String(muted));
    soundBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
  }
  syncSoundButton();

  // Push the saved mix into the live graph (master keeps headroom and mutes
  // to zero; ambience/effects scale their buses).
  function applyMix(smooth) {
    if (!audio) return;
    audio.setMix(muted, mix, !!smooth);
  }

  // ---------- Audio mix panel (LD-025) ----------
  const mixInputs = {};
  const mixOutputs = {};
  for (const name of Object.keys(mix)) {
    mixInputs[name] = document.getElementById("audio-" + name);
    mixOutputs[name] = document.getElementById("audio-" + name + "-out");
  }

  function syncMixUI() {
    for (const name of Object.keys(mix)) {
      const pct = Math.round(mix[name] * 100);
      if (mixInputs[name]) mixInputs[name].value = String(pct);
      if (mixOutputs[name]) mixOutputs[name].textContent = pct + "%";
    }
  }

  function audioPanelOpen() {
    return !!audioPanel && audioPanel.classList.contains("is-open");
  }

  function setAudioPanel(open) {
    if (!audioBtn || !audioPanel) return;
    audioPanel.classList.toggle("is-open", open);
    audioPanel.setAttribute("aria-hidden", String(!open));
    audioBtn.setAttribute("aria-expanded", String(open));
    audioBtn.classList.toggle("is-on", open);
  }

  syncMixUI();
  if (audioBtn && audioPanel) {
    audioBtn.addEventListener("click", () => setAudioPanel(!audioPanelOpen()));
    for (const name of Object.keys(mix)) {
      const input = mixInputs[name];
      if (!input) continue;
      input.addEventListener("input", () => {
        mix[name] = clamp(Number(input.value) / 100, 0, 1);
        if (mixOutputs[name]) mixOutputs[name].textContent = Math.round(mix[name] * 100) + "%";
        applyMix(true);
        saveMix();
      });
    }
    document.addEventListener("pointerdown", (e) => {
      if (!audioPanelOpen()) return;
      if (audioPanel.contains(e.target) || audioBtn.contains(e.target) || (soundBtn && soundBtn.contains(e.target))) return;
      setAudioPanel(false);
    });
  }

  function initAudio() {
    if (audio) return audio;
    try {
      audio = createAudioDirector({ window, world });
      if (!audio) return null;
      applyMix(false);
      return audio;
    } catch (err) {
      audio = null;
      return null;
    }
  }

  // Collect pluck: rises with the combo streak; info comes from addLight().
  function playChime(info) {
    if (!audio) return;
    const combo = info && info.combo ? info.combo : 1;
    const mult = info && info.mult ? info.mult : 1;
    audio.collect(combo, mult);
  }

  function playDeliveryChime(ev) {
    if (audio) audio.delivery(ev);
  }

  function playPayoutChime(ev) {
    if (audio) audio.payout(ev);
  }

  function playGong(proximity) {
    if (audio) audio.gong(proximity);
  }

  function playVisitorPass(headOn) {
    visitorCount += 1;
    visitorEl.textContent = String(visitorCount);
    visitorChip.classList.add("has");
    visitorChip.classList.remove("pop");
    void visitorChip.offsetWidth;
    visitorChip.classList.add("pop");
    if (audio) audio.visitorPass(headOn);
  }

  let nextGongAt = 0;
  let chapterForAudio = 0;

  // Kept as a named no-op so older call sites stay intact: note scheduling
  // is owned by audio.update().
  function scheduleAudio() {}

  // Throttled proximity ambience (landmark gong) + per-frame audio director
  // update (beds, engine, score).
  function updateAudio(dt) {
    if (!audio || audio.ctx.state !== "running") return;
    const now = audio.ctx.currentTime;
    if (!muted && started && now >= nextGongAt) {
      const lms = world.landmarks(shipZ, 90);
      let bestD2 = Infinity;
      for (let i = 0; i < lms.length; i++) {
        const dx = lms[i].x - shipX;
        const dz = lms[i].z - shipZ;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) bestD2 = d2;
      }
      const near = Math.sqrt(bestD2);
      if (near < 70) {
        playGong(1 - near / 70);
        nextGongAt = now + 8.5;
      } else {
        nextGongAt = now + 1.5;
      }
    }
    audio.update(dt || 0, {
      started,
      muted,
      shipX, shipY, shipZ,
      speed: speed || 0,
      boost: boostAmount || 0,
      chapter: chapterForAudio,
      night: nightAmount,
      weather: weather.stats(),
    });
  }

  soundBtn.addEventListener("click", () => {
    muted = !muted;
    syncSoundButton();
    try { window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch (err) { /* private mode */ }
    applyMix(true);
  });

  // ---------- State ----------
  let started = false;
  let score = 0;
  let bloomCount = 0;
  let visitorCount = 0;
  let scroll = 0;
  let speed = FLIGHT.idleSpeed;
  let time = 0;
  let pulse = 0;
  let trailAccum = 0;
  let tipTimer = null;

  let shipX = canyonCenter(0);
  let shipY = 5.0;
  let shipZ = 0;
  let yaw = 0;
  let yawRate = 0;
  let pitch = 0;
  let velX = 0;
  let velY = 0;
  let velZ = 0;
  let throttleAxis = 0;
  let strafeAxis = 0;
  let liftAxis = 0;
  let bank = 0;
  // Level-flight trim: altitude the ship holds with no vertical input.
  let trimY = 5.0;
  // Soft corridor wall feedback (0..1) used for bank + camera nudge.
  let corridorPush = 0;
  let corridorSide = 0;
  let lastCorridorHintAt = -1e9;
  // Number of carried lights shown as the orbiting hull halo (previous tick).
  let carriedHalo = 0;
  // Storm gust camera shove + weather driving (only when not URL-pinned).
  let gustShake = 0;
  let gustShakeAt = -1e9;
  const weatherPinned = qualityParam.has("weather");
  let camX = shipX;
  let camY = shipY + 1.5;
  let camZ = 9.2;
  let lookX = shipX;
  let lookY = shipY + 0.2;
  let lookZ = -18;
  let camRoll = 0;

  // Unified input (keyboard / mouse / touch / gamepad) lives in controls.js.
  // app.js only ever reads its per-frame state contract.
  const controls = createControls({ canvas });

  // ---------- Meta progression: hangar, unlocks and loadout (LD-035) ----------
  // Cosmetic only: skins repaint the scout, trails tint the engine ribbon.
  // Flight, carry and storm rules never read this state (see meta.js).
  let equippedTrailHex = null;
  const trailTint = new THREE.Color();

  // LD-068 field notes: discovering a landmark or structure leaves a line of
  // lore in the save (paid once). The toast is delayed so it does not stomp
  // the discovery message that just fired.
  const FIELD_NOTES = [
    "The valley remembers every light you carry.",
    "Moss grows where the river once turned.",
    "The shrines are older than the season they wear.",
    "A warm wind means the storm is circling back.",
    "Somewhere under the ridge, a bell is still ringing.",
    "The flying houses tie themselves to the tallest stones.",
    "Pilots say the sky beyond the summit is quiet.",
    "Every postcard is a place that missed you.",
  ];
  function fieldNoteFor(id) {
    const text = String(id || "");
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
    return FIELD_NOTES[h % FIELD_NOTES.length];
  }
  const meta = createMetaProgression({
    onLoadout: () => {
      applyMetaLoadout();
      applyUpgrades();
      online.markSaveDirty();
    },
    onOpen: () => {
      if (photo.active) photo.setActive(false);
      if (controls.legendOpen) controls.toggleLegend(false);
      resetCloudDeleteConfirm();
      refreshAccountPanel().catch(() => {});
    },
  });
  function applyMetaLoadout() {
    const skin = meta.equipped("skin");
    if (skin && skin.colors) {
      curInk.setHex(skin.colors.ink);
      curHull.setHex(skin.colors.hull);
      curHullDark.setHex(skin.colors.hullDark);
      curWing.setHex(skin.colors.wing);
      curGlass.setHex(skin.colors.glass);
    }
    const trail = meta.equipped("trail");
    equippedTrailHex = trail && typeof trail.hex === "number" ? trail.hex : null;
    refreshGhostSkin();
  }
  applyMetaLoadout();

  // LD-068 gameplay upgrades: keep the stock flight numbers, then apply the
  // capped multipliers bought in the hangar. Re-applied on every loadout
  // change so a purchase lands immediately.
  const FLIGHT_STOCK = { ...FLIGHT };
  let upgradeTurn = 1;
  function applyUpgrades() {
    const up = meta.state.upgradeStats();
    FLIGHT.thrust = FLIGHT_STOCK.thrust * up.thrust;
    FLIGHT.reverseThrust = FLIGHT_STOCK.reverseThrust * up.thrust;
    FLIGHT.strafeThrust = FLIGHT_STOCK.strafeThrust * up.thrust;
    FLIGHT.maxSpeed = FLIGHT_STOCK.maxSpeed * up.speed;
    FLIGHT.maxBoostSpeed = FLIGHT_STOCK.maxBoostSpeed * up.speed;
    FLIGHT.verticalThrust = FLIGHT_STOCK.verticalThrust * up.lift;
    upgradeTurn = up.turn;
  }
  applyUpgrades();

  if (window.__lumenDebug) window.__lumenDebug.meta = meta;

  // ---------- Cloud save + daily board (LD-008) ----------
  // The local meta blob stays the source of truth; the cloud copy is pulled
  // once on boot (only when it is missing locally or newer) and pushed on a
  // throttle. Every branch is best-effort and silent.
  online.attachMeta({
    exportSave: () => meta.state.exportSave(),
    importSave: (blob) => meta.state.importSave(blob),
    snapshot: () => meta.state.snapshot(),
  });
  // LD-069: a brand-new local profile has no cloud copy yet (profile ids are
  // generated per browser), so skip the boot GET that only produced a noisy
  // 404 on first load. Returning profiles still pull/merge as before; the
  // first save is created by the normal PUT throttle.
  const bootSnap = meta.state.snapshot();
  if (bootSnap && ((bootSnap.lumen || 0) > 0 || (bootSnap.earned || 0) > 0)) {
    online.pullSave().then((res) => {
      if (res && res.imported) {
        applyMetaLoadout();
        meta.render();
      }
    }).catch(() => {});
  }

  // LD-057: hangar save-data controls. Export downloads the local blob (with
  // its recovery key) as JSON; delete removes only the cloud copy and keeps
  // local progress, clearing the stored token/revision so nothing stale is
  // reused. Two-step confirm avoids a blocking dialog.
  const cloudActionsEl = document.getElementById("hangar-cloud-actions");
  const cloudStatusEl = document.getElementById("hangar-cloud-status");
  let cloudDeleteBtn = null;
  let cloudDeleteArmed = false;

  function setCloudStatus(text) {
    if (cloudStatusEl) cloudStatusEl.textContent = text;
  }

  function resetCloudDeleteConfirm() {
    cloudDeleteArmed = false;
    if (!cloudDeleteBtn) return;
    cloudDeleteBtn.textContent = "Delete cloud save";
    cloudDeleteBtn.classList.remove("is-armed");
    cloudDeleteBtn.setAttribute("aria-label", "Delete cloud save copy (local save stays)");
  }

  if (cloudActionsEl) {
    const exportBtn = document.createElement("button");
    exportBtn.type = "button";
    exportBtn.className = "hangar-cloud-btn";
    exportBtn.textContent = "Export save";
    exportBtn.setAttribute("aria-label", "Download a JSON backup of the local save");
    exportBtn.addEventListener("click", () => {
      const blob = online.backupSave();
      if (!blob) {
        setCloudStatus("Local save unavailable.");
        return;
      }
      try {
        const json = JSON.stringify(blob, null, 2);
        const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        const link = document.createElement("a");
        const id = String(blob.profileId || "local").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "local";
        link.href = url;
        link.download = "lumen-drift-save-" + id + ".json";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setCloudStatus("Backup downloaded. It includes your cloud recovery key; keep it private.");
      } catch (err) {
        setCloudStatus("Export unavailable on this browser.");
      }
    });

    cloudDeleteBtn = document.createElement("button");
    cloudDeleteBtn.type = "button";
    cloudDeleteBtn.className = "hangar-cloud-btn is-danger";
    resetCloudDeleteConfirm();
    cloudDeleteBtn.addEventListener("click", async () => {
      if (cloudDeleteBtn.disabled) return;
      if (!cloudDeleteArmed) {
        cloudDeleteArmed = true;
        cloudDeleteBtn.textContent = "Confirm delete?";
        cloudDeleteBtn.classList.add("is-armed");
        cloudDeleteBtn.setAttribute("aria-label", "Press again to delete the cloud save copy");
        setCloudStatus("Press again to delete the cloud copy. Local save stays on this device.");
        return;
      }
      resetCloudDeleteConfirm();
      cloudDeleteBtn.disabled = true;
      setCloudStatus("Deleting cloud copy...");
      let res = null;
      try {
        res = await online.deleteCloudSave();
      } catch (err) {
        res = { ok: false, deleted: false, reason: "offline" };
      }
      cloudDeleteBtn.disabled = false;
      if (res && res.ok) {
        setCloudStatus(res.deleted
          ? "Cloud copy deleted. Local save kept."
          : "No cloud copy found. Local save kept.");
        meta.showToast("Save data", res.deleted ? "Cloud copy deleted" : "No cloud copy found");
      } else if (res && (res.reason === "offline" || res.reason === "timeout")) {
        setCloudStatus("Offline. Cloud copy unchanged.");
      } else if (res && res.unauthorized) {
        setCloudStatus("Cloud delete unauthorized. Local save kept.");
      } else {
        setCloudStatus("Cloud delete failed. Local save kept.");
      }
    });

    cloudActionsEl.append(exportBtn, cloudDeleteBtn);
  }

  // LD-058: optional account sign-in and cross-device restore. The panel is
  // separate from #hangar-cloud-actions so the local/cloud-token controls are
  // untouched for signed-out players. Every action degrades to a quiet note
  // when offline; the local save always keeps playing.
  const accountBodyEl = document.getElementById("hangar-account-body");
  const accountStatusEl = document.getElementById("hangar-account-status");
  let accountFormMode = "";
  let accountBusy = false;
  let accountRevokeArmed = false;

  function setAccountStatus(text) {
    if (accountStatusEl) accountStatusEl.textContent = text;
  }

  function shortProfile(id) {
    const value = String(id || "");
    if (value.length <= 14) return value || "local";
    return value.slice(0, 6) + "\u2026" + value.slice(-4);
  }

  function accountNote(text) {
    const note = document.createElement("p");
    note.className = "hangar-account-note";
    note.textContent = text;
    return note;
  }

  function accountBtn(label, kind) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hangar-cloud-btn" + (kind ? " " + kind : "");
    btn.textContent = label;
    return btn;
  }

  function accountReason(res) {
    const reason = res && res.reason;
    if (reason === "offline" || reason === "timeout") return "Offline. Account actions need a connection.";
    if (reason === "invalid-credentials") return "Invalid username or password.";
    if (reason === "username-taken") return "That username is already taken.";
    if (reason === "rejected") return "Check the username (3-32 chars) and password (8+ chars).";
    if (reason === "account-expired") return "Session expired. Sign in again.";
    if (reason === "other-account") return "This cloud save belongs to another account.";
    if (reason === "missing-save") return "That cloud save no longer exists.";
    return "Account action failed. Local save is unchanged.";
  }

  function renderAccount() {
    if (!accountBodyEl) return;
    const state = online.accountState();
    accountBodyEl.textContent = "";
    const row = document.createElement("div");
    row.className = "hangar-cloud-actions";
    if (state.signedIn) {
      const who = document.createElement("span");
      who.className = "hangar-account-who";
      who.textContent = state.username;
      row.append(who);
      const out = accountBtn("Sign out");
      out.addEventListener("click", () => runAccount(async () => online.logoutAccount(), "Signed out on this device."));
      const revoke = accountBtn(accountRevokeArmed ? "Confirm revoke?" : "Revoke all", accountRevokeArmed ? "is-armed" : "is-danger");
      revoke.addEventListener("click", () => {
        if (!accountRevokeArmed) {
          accountRevokeArmed = true;
          setAccountStatus("Press again to sign out every device for this account.");
          renderAccount();
          return;
        }
        accountRevokeArmed = false;
        runAccount(async () => online.revokeAccountSessions(), "All account sessions revoked.");
      });
      row.append(out, revoke);
      accountBodyEl.append(row);
      if (state.saves.length === 0) {
        accountBodyEl.append(accountNote("No cloud saves on this account yet."));
      } else {
        const list = document.createElement("ul");
        list.className = "hangar-account-saves";
        for (const item of state.saves) {
          const li = document.createElement("li");
          const label = document.createElement("span");
          const isCurrent = item.profileId === state.profileId;
          label.className = "hangar-account-save" + (isCurrent ? " is-current" : "");
          label.textContent = shortProfile(item.profileId) + (isCurrent ? " \u00b7 this device" : "");
          li.append(label);
          if (!isCurrent) {
            const restore = accountBtn("Restore");
            restore.addEventListener("click", () => {
              runAccount(async () => online.restoreAccountSave(item.profileId), "Cloud save restored and merged.");
            });
            li.append(restore);
          }
          list.append(li);
        }
        accountBodyEl.append(list);
      }
    } else {
      if (state.expired) accountBodyEl.append(accountNote("Session expired. Sign in again."));
      const sign = accountBtn("Sign in");
      sign.addEventListener("click", () => { accountFormMode = "login"; renderAccount(); });
      const create = accountBtn("Create account");
      create.addEventListener("click", () => { accountFormMode = "register"; renderAccount(); });
      row.append(sign, create);
      accountBodyEl.append(row);
    }
    if (accountFormMode && !state.signedIn) {
      const form = document.createElement("form");
      form.className = "hangar-account-form";
      const user = document.createElement("input");
      user.type = "text";
      user.name = "username";
      user.placeholder = "Username";
      user.autocomplete = "username";
      user.maxLength = 32;
      const pass = document.createElement("input");
      pass.type = "password";
      pass.name = "password";
      pass.placeholder = "Password";
      pass.autocomplete = accountFormMode === "register" ? "new-password" : "current-password";
      const submit = accountBtn(accountFormMode === "register" ? "Create" : "Sign in");
      submit.type = "submit";
      const cancel = accountBtn("Cancel");
      cancel.addEventListener("click", () => { accountFormMode = ""; renderAccount(); });
      form.append(user, pass, submit, cancel);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const username = user.value.trim();
        const password = pass.value;
        if (!username || !password) {
          setAccountStatus("Enter a username and password.");
          return;
        }
        if (accountFormMode === "register") {
          runAccount(async () => online.registerAccount(username, password), "Account created.");
        } else {
          runAccount(async () => online.loginAccount(username, password), "Signed in.");
        }
      });
      accountBodyEl.append(form);
      if (typeof user.focus === "function") user.focus();
    }
  }

  async function runAccount(action, successNote) {
    if (accountBusy) return;
    accountBusy = true;
    setAccountStatus("Working...");
    let res = null;
    try {
      res = await action();
    } catch (err) {
      res = { ok: false, reason: "error" };
    }
    accountBusy = false;
    if (res && res.ok) {
      accountFormMode = "";
      applyMetaLoadout();
      meta.render();
      const merge = res.merge || res;
      let note = successNote;
      if (merge && merge.merged) note += " Local and cloud progress were merged.";
      if (merge && merge.pushStatus === 409) note += " Cloud copy was stale; retry in a moment.";
      setAccountStatus(note);
    } else {
      setAccountStatus(accountReason(res));
    }
    renderAccount();
  }

  async function refreshAccountPanel() {
    renderAccount();
    if (!online.accountState().signedIn) return;
    await online.refreshAccountSaves();
    renderAccount();
  }

  if (accountBodyEl) {
    renderAccount();
  }

  let boardSubmitError = "";
  let lastBoardResult = null;

  // LD-060: quiet report control. Sends only the entry kind and id; the note
  // line carries the outcome and play never blocks on it.
  function makeReportButton(kind, id, label) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "daily-board-report";
    btn.textContent = "\u2691";
    btn.title = "Report this " + kind;
    btn.setAttribute("aria-label", "Report " + (label || kind));
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      let out = null;
      try {
        out = await online.reportEntry({ kind, id });
      } catch (err) {
        out = { ok: false, reason: "error" };
      }
      if (out && out.ok) {
        btn.textContent = "\u2713";
        if (boardNoteEl) boardNoteEl.textContent = "Report sent. Thanks.";
      } else {
        btn.disabled = false;
        if (boardNoteEl) {
          boardNoteEl.textContent = out && out.reason === "offline"
            ? "Offline. Report not sent."
            : "Report failed.";
        }
      }
    });
    return btn;
  }

  function renderBoard(result) {
    if (result && result.ok && Array.isArray(result.entries)) lastBoardResult = result;
    const entries = result && result.ok && Array.isArray(result.entries) ? result.entries : [];
    const selfName = online.pilotName.toLowerCase();
    if (boardListEl) {
      boardListEl.textContent = "";
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const row = document.createElement("li");
        row.className = "daily-board-entry";
        if (selfName && entry.name.toLowerCase() === selfName) row.classList.add("is-pilot");
        const rank = document.createElement("span");
        rank.className = "daily-board-rank";
        rank.textContent = "#" + (Number.isFinite(entry.rank) ? entry.rank : i + 1);
        const pilot = document.createElement("span");
        pilot.className = "daily-board-pilot";
        pilot.textContent = entry.name;
        pilot.title = entry.name;
        const points = document.createElement("span");
        points.className = "daily-board-score";
        points.textContent = String(entry.best !== undefined ? entry.best : entry.score);
        points.title = "best score";
        row.append(rank, pilot, points);
        if (Number.isSafeInteger(entry.id) && entry.id > 0) {
          row.append(makeReportButton("leaderboard", entry.id, entry.name));
        }
        boardListEl.appendChild(row);
      }
      if (!entries.length) {
        const empty = document.createElement("li");
        empty.className = "daily-board-empty";
        empty.textContent = result && result.ok
          ? "No pilots yet today"
          : (result && result.message ? result.message : "Board unavailable");
        boardListEl.appendChild(empty);
      }
      const ghost = online.ghost;
      if (ghost && Number.isSafeInteger(ghost.id) && ghost.id > 0) {
        const ghostRow = document.createElement("li");
        ghostRow.className = "daily-board-ghost";
        const ghostLabel = document.createElement("span");
        ghostLabel.textContent = "Ghost \u00b7 " + (ghost.name || "Wanderer");
        ghostRow.append(ghostLabel, makeReportButton("ghost", ghost.id, ghost.name));
        boardListEl.appendChild(ghostRow);
      }
    }
    if (boardNoteEl) {
      const last = online.lastRun;
      const name = online.pilotName;
      const mine = name ? entries.find((e) => e.name.toLowerCase() === name.toLowerCase()) : null;
      if (boardSubmitError) {
        boardNoteEl.textContent = boardSubmitError;
        boardNoteEl.classList.add("is-error");
      } else {
        boardNoteEl.classList.remove("is-error");
        if (mine) {
          boardNoteEl.textContent = "Rank #" + mine.rank + " · best " + (mine.best !== undefined ? mine.best : mine.score) + " ✦";
        } else if (last && last.score > 0) {
          boardNoteEl.textContent = "Last run " + last.score + " ✦" + (last.submitted ? " · shared" : "");
        } else if (!result || !result.ok) {
          boardNoteEl.textContent = result && result.message ? result.message : "Offline";
        } else {
          boardNoteEl.textContent = "";
        }
      }
    }
  }

  async function refreshBoard() {
    boardSubmitError = "";
    const result = await online.fetchLeaderboard({ limit: 5 });
    renderBoard(result);
    return result;
  }

  if (boardNameEl) {
    boardNameEl.value = online.pilotName;
    boardNameEl.addEventListener("input", () => online.setPilotName(boardNameEl.value));
    boardNameEl.addEventListener("change", () => {
      boardNameEl.value = online.setPilotName(boardNameEl.value);
    });
  }
  if (boardShareEl) {
    boardShareEl.addEventListener("click", async () => {
      const name = online.setPilotName(boardNameEl ? boardNameEl.value : "");
      if (!name) {
        boardSubmitError = "Add a name to share";
        renderBoard(lastBoardResult || { ok: false, entries: [] });
        return;
      }
      boardSubmitError = "";
      const last = online.lastRun;
      if (last && last.score > 0) {
        const res = await online.submitScore({ score: last.score, name, seed: last.seed });
        if (res && !res.ok) {
          boardSubmitError = res.message || "Score not recorded";
          renderBoard(lastBoardResult || { ok: false, entries: [] });
          return;
        }
      }
      await refreshBoard();
    });
  }
  refreshBoard().catch(() => {});
  online.fetchGhost().catch(() => {});

  // First-flight onboarding (LD-034): one goal at a time for new players,
  // with a hint that follows the device actually in use. Returning players
  // (stored flag or an existing journey) never see it.
  const onboarding = createOnboarding({
    getInput: () => controls.state,
    getPlayer: () => ({ x: shipX, y: shipY, z: shipZ, yaw }),
    // One source of truth for the guided shrine: gameplay's ACTIVE beacon
    // list (plus anchors beyond the stream radius). Never a culled phantom,
    // and the same helper feeds the light HUD hint and the in-world beam.
    getBeacon: () => gameplay.nextBeacon(shipX, shipZ),
    getOrbs: () => orbs,
    getCarried: () => gameplay.stats().carried,
    hasProgress: () => {
      const s = gameplay.stats();
      return s.litShrines > 0 || s.delivered > 0;
    },
  });

  // Pre-start: Enter / Space dismisses the intro (same as the button).
  window.addEventListener("keydown", (e) => {
    if (started || e.metaKey || e.ctrlKey || e.altKey) return;
    // The hangar owns the keyboard while it is open (Enter activates items).
    if (meta.isOpen) return;
    const k = e.key.toLowerCase();
    const t = e.target;
    const typing = t && ((t.tagName === "INPUT" && t.type !== "range") ||
      t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    if (!typing && !e.repeat) {
      if (k === "o") {
        e.preventDefault();
        setAudioPanel(!audioPanelOpen());
        return;
      }
      if (k === "escape" && audioPanelOpen()) {
        e.preventDefault();
        setAudioPanel(false);
        return;
      }
    }
    if (k === "enter" || k === " ") {
      e.preventDefault();
      startDrift();
    }
  });

  // ---------- World helpers ----------
  function shortestAngle(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  // Soft valley-wall boundary (Judge 2 P0/P1). The old version snapped x to
  // the limit, zeroed outward velocity and force-yawed the ship up to 57°
  // while a strafe key was held. Now the wall cushions: outward speed bleeds
  // over ~0.2 s, an inward push eases the ship back, strafing still slides
  // along the valley, and auto-alignment only nudges (never fights strafe).
  // `corridorPush` drives bank + camera feedback and a quiet one-off hint.
  function keepInValley(dt) {
    const limit = corridorHalf(shipZ) + 1.0;
    const center = canyonCenter(shipZ);
    const off = shipX - center;
    const absOff = Math.abs(off);
    if (absOff <= limit) {
      corridorPush = Math.max(0, corridorPush - dt * 2.5);
      return;
    }
    const side = off > 0 ? 1 : -1;
    const over = absOff - limit;
    // Ease the ship back inside instead of teleport-clamping it.
    shipX -= side * Math.min(over, (over * 6 + 2.5) * dt);
    velX -= side * FLIGHT.wallPush * Math.min(1, over * 0.5 + 0.15) * dt;
    // Bleed outward velocity quickly (not instantly): strafe slides on the
    // wall but cannot push through it.
    const outward = velX * side;
    if (outward > 0) velX -= side * outward * Math.min(1, FLIGHT.wallDamp * dt);
    corridorPush = Math.min(1, Math.max(corridorPush, over * 0.5 + 0.25));
    corridorSide = side;
    // Gentle valley alignment only when the pilot is not holding a strafe.
    if (Math.abs(strafeAxis) < 0.12 && corridorPush > 0.3) {
      const dc = canyonCenter(shipZ + 0.5) - canyonCenter(shipZ - 0.5);
      const yawDown = Math.atan(dc);
      const yawUp = yawDown + Math.PI;
      const target = Math.abs(shortestAngle(yaw, yawDown)) < Math.abs(shortestAngle(yaw, yawUp))
        ? yawDown : yawUp;
      const diff = shortestAngle(yaw, target);
      yaw += diff * Math.min(1, dt * FLIGHT.wallYaw);
      yawRate *= Math.max(0, 1 - dt * 2.0);
    }
    // Quiet one-off hint, but never in the opening seconds: the first toast a
    // new pilot sees must be a reward, not a correction.
    const runT = gameplay.stats().quest ? gameplay.stats().quest.runTime : 0;
    if (started && runT >= 8 && over > 0.45 && typeof meta !== "undefined" && meta && typeof meta.showToast === "function") {
      const ms = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
      if (ms - lastCorridorHintAt > 9000) {
        lastCorridorHintAt = ms;
        meta.showToast("Canyon wall", "ease back toward the river");
      }
    }
  }

  // Local ship-space (x right, z behind) -> world coordinates.
  function toWorldX(lx, lz) {
    return shipX + Math.cos(yaw) * lx + Math.sin(yaw) * lz;
  }
  function toWorldZ(lx, lz) {
    return shipZ - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
  }

  function emitTrail() {
    const bob = Math.sin(time * 2.6) * 0.045;
    // The equipped trail tints the ribbon; the default ("Season Ribbon")
    // keeps following the live season accent.
    const tint = equippedTrailHex == null ? curAccent : trailTint.setHex(equippedTrailHex);
    const r = tint.r * 0.85 + 0.05;
    const g = tint.g * 0.9 + 0.04;
    const b = tint.b * 0.9 + 0.05;
    const lx = rand(-0.18, 0.18);
    const lz = 0.85 + rand(0, 0.2);
    emitParticle(
      toWorldX(lx, lz),
      shipY + bob + rand(-0.1, 0.08),
      toWorldZ(lx, lz),
      velX * 0.5 + rand(-0.4, 0.4),
      velY * 0.3 + rand(-0.35, 0.25),
      velZ * 0.5 + rand(-0.4, 0.4),
      rand(0.4, 0.85),
      rand(0.065, 0.13),
      r, g, b, 1.4, 0
    );
  }

  function spawnBurst(x, y, z) {
    // Small, coloured, short-lived: a puff of fireflies, never a white flood.
    const count = Math.max(7, Math.round(15 * effectScale()));
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const sp = rand(1.4, 4.6);
      const bvx = Math.sin(phi) * Math.cos(theta) * sp;
      const bvy = Math.cos(phi) * sp * 0.85;
      const bvz = Math.sin(phi) * Math.sin(theta) * sp * 0.55 - 1.0;
      const mix = Math.random();
      let r, g, b;
      if (mix < 0.5) {
        r = curAccent.r; g = curAccent.g; b = curAccent.b;
      } else if (mix < 0.82) {
        r = curSecondary.r; g = curSecondary.g; b = curSecondary.b;
      } else {
        r = curOrb.r; g = curOrb.g; b = curOrb.b;
      }
      emitParticle(x, y, z, bvx, bvy, bvz, rand(0.38, 0.78), rand(0.08, 0.17), r, g, b, 2.2, 0.4);
    }
  }

  // Storm gust scatter: a visible horizontal fan of sparks (and a few motes
  // thrown ahead) around the hull when the gust lands.
  function spawnGustScatter(x, y, z) {
    const count = Math.max(10, Math.round(26 * effectScale()));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(4.5, 11.0);
      const vx = Math.cos(a) * sp * 0.75 + velX * 0.45;
      const vz = Math.sin(a) * sp * 0.75 + velZ * 0.45;
      const vy = rand(-2.2, 2.6);
      const warm = Math.random() < 0.5;
      emitParticle(
        x + Math.cos(a) * 1.1, y + rand(-0.6, 0.6), z + Math.sin(a) * 1.1,
        vx, vy, vz,
        rand(0.5, 1.05), rand(0.16, 0.3),
        warm ? curOrb.r : curAccent.r, warm ? curOrb.g : curAccent.g, warm ? curOrb.b : curAccent.b,
        2.0, 0.5
      );
    }
  }

  // Shared palette driver: light-collect milestones and landmark discoveries
  // both push the valley into a new season (palette + flora accent live refs).
  function applySeasonPalette() {
    setTargetPalette((Math.floor(score / PALETTE_STEP) + bloomCount) % SEASON_PALETTES.length);
  }

  function collectOrb(orb) {
    score += 1;
    scoreEl.textContent = String(score);
    scoreChip.classList.remove("pop");
    void scoreChip.offsetWidth;
    scoreChip.classList.add("pop");
    pulse = 1;
    spawnBurst(orb.x, orb.y, orb.z);
    terrainUniforms.uRipple.value.set(orb.x, orb.z);
    terrainUniforms.uRippleAge.value = 0;
    const info = gameplay.addLight(orb.x, orb.y, orb.z);
    playChime(info);
    applySeasonPalette();
    recycleOrb(orb);
  }

  function updateOrbs() {
    orbLaneX = shipX;
    // Re-anchor if the ship jumped/teleported past the whole chain window or
    // reversed far behind its origin.
    if (!orbChainLive || shipZ < orbOriginZ - ORB_COUNT * 11 - 60 || shipZ > orbOriginZ + 90) {
      reanchorChain(shipX, shipY, shipZ, false);
    }
    let magnet = ORB_PICKUP;
    if (started) {
      const gp = gameplay.stats();
      magnet = magnetRadius(gp.quest.runTime, score);
    }
    // Guarantee >= 6 lights inside 80 u ahead at all times.
    let aheadNear = 0;
    for (let i = 0; i < ORB_COUNT; i++) {
      const o = orbs[i];
      const ahead = shipZ - o.z;
      if (ahead > 0 && ahead <= 80) aheadNear++;
    }
    if (aheadNear < 6) {
      reanchorChain(shipX, shipY, shipZ, false);
      magnet = started ? magnetRadius(gameplay.stats().quest.runTime, score) : ORB_PICKUP;
    }
    const m2 = magnet * magnet;
    for (let i = 0; i < ORB_COUNT; i++) {
      const o = orbs[i];
      // Passed/behind lights (and lights left far off-axis) recycle to the
      // tail of the chain ahead.
      if (o.z - shipZ > 55 || shipZ - o.z > 200 || Math.abs(o.x - shipX) > 100) {
        recycleOrb(o);
        continue;
      }
      if (started) {
        const dx = o.x - shipX, dz = o.z - shipZ;
        const oy = o.y + Math.sin(time * 2 + o.phase) * 0.22;
        const dy = oy - shipY;
        if (dx * dx + dy * dy + dz * dz < m2) {
          collectOrb(o);
        }
      }
    }
    for (let i = 0; i < ORB_COUNT; i++) {
      const o = orbs[i];
      orbPositions[i * 3] = o.x;
      orbPositions[i * 3 + 1] = o.y + Math.sin(time * 2 + o.phase) * 0.22;
      orbPositions[i * 3 + 2] = o.z;
    }
    orbAttrPos.needsUpdate = true;
  }

  function updateParticles(dt) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.life = 0;
        pPositions[i * 3 + 1] = -999;
        pLifes[i] = 0;
        pSizes[i] = 0;
        continue;
      }
      const dragF = Math.exp(-p.drag * dt);
      p.vx *= dragF;
      p.vy *= dragF;
      p.vz *= dragF;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const f = p.life / p.maxLife;
      pPositions[i * 3] = p.x;
      pPositions[i * 3 + 1] = p.y;
      pPositions[i * 3 + 2] = p.z;
      pColors[i * 3] = p.r;
      pColors[i * 3 + 1] = p.g;
      pColors[i * 3 + 2] = p.b;
      pSizes[i] = p.size;
      pLifes[i] = f;
    }
    pPosAttr.needsUpdate = true;
    pColAttr.needsUpdate = true;
    pSizeAttr.needsUpdate = true;
    pLifeAttr.needsUpdate = true;
  }

  // Everything currently animating in a point cloud, for the stats overlay.
  function activeParticleCount() {
    let live = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) if (particles[i].life > 0) live++;
    const eco = ecosystem.stats();
    const fau = fauna.stats();
    const wnd = wind.stats();
    return live + eco.glows + eco.spores + fau.sparks + (wnd.motes || 0);
  }

  // ---------- Sizing, adaptive quality & loop ----------
  // Cap rendered pixels (not just DPR) so large desktop monitors don't drown
  // the GPU, and let the adaptive scaler drop below 1.0 on any device.
  // LD-033: the tier sets the DPR cap and the floor; three runtime steps can
  // trim stream caps, fog and particles further before resolution bottoms out.
  const PIXEL_BUDGET = 8500000;
  const MIN_QUALITY = QUALITY.minQualityScale;
  // LD-042: added a fourth runtime step (0.46) after the 390x844 pass showed
  // even tier-floor resolution still over budget on overloaded devices.
  const RUNTIME_STEPS = [1, 0.8, 0.62, 0.46];
  let runtimeStep = 0;
  let qualityScale = 1;

  function effectScale() {
    return QUALITY.effectScale * RUNTIME_STEPS[runtimeStep] * (0.5 + 0.5 * qualityScale);
  }

  // Push the current tier + runtime step into the streaming modules. Each
  // call is idempotent: unchanged scales do not restream or rebuild.
  function applyRuntimeQuality() {
    const k = RUNTIME_STEPS[runtimeStep];
    ecosystem.setQuality({
      radiusScale: QUALITY.ecoRadiusScale * k,
      capScale: QUALITY.ecoCapScale * k,
      fogScale: QUALITY.fogScale * k,
    });
    fauna.setQuality({
      radiusScale: QUALITY.faunaRadiusScale * k,
      capScale: QUALITY.faunaCapScale * k,
      fogScale: QUALITY.fogScale * k,
    });
  }

  function basePixelRatio(w, h) {
    const dprCap = Math.min(window.devicePixelRatio || 1, QUALITY.pixelRatioCap);
    const budgetRatio = Math.sqrt(PIXEL_BUDGET / (w * h));
    return Math.min(dprCap, Math.max(0.8, budgetRatio));
  }

  function applySize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    pixelRatio = Math.max(0.35, basePixelRatio(w, h) * qualityScale);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    if (post) post.resize();
    uPixelRatio.value = pixelRatio;
    ecosystem.setPixelRatio(pixelRatio);
    fauna.setPixelRatio(pixelRatio);
    ships.setPixelRatio(pixelRatio);
    gameplay.setPixelRatio(pixelRatio);
    wind.setPixelRatio(pixelRatio);
    if (weather && weather.setPixelRatio) weather.setPixelRatio(pixelRatio);
    minimap.resize();
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.8 ? CAMERA.fovMobile : CAMERA.fovBase;
    camera.updateProjectionMatrix();
  }

  function startDrift(options) {
    if (started) return;
    started = true;
    document.body.classList.add("playing");
    intro.classList.add("is-hidden");
    // Hand the camera over from the establishing vista: remember where it was
    // and glide into the chase rig over CAMERA.introBlendSeconds.
    if (!(options && options.skipBlend) && introCam.exit <= 0) {
      introCam.fromPos.copy(introCam.pos);
      introCam.fromLook.copy(introCam.look);
      introCam.fromFov = introCam.fov;
      introCam.exit = 1;
    }

    score = 0;
    scoreEl.textContent = "0";
    scroll = 0;
    shipX = canyonCenter(0);
    shipZ = 0;
    shipY = Math.max(5.0, terrainHeightJS(shipX, 0) + 5.2);
    yaw = 0;
    yawRate = 0;
    pitch = 0;
    // A gentle opening glide so the valley is alive on the first frame; the
    // player can brake or hover immediately.
    velX = 0;
    velY = 0;
    velZ = -6;
    speed = 6;
    throttleAxis = 0;
    strafeAxis = 0;
    liftAxis = 0;
    bank = 0;
    trimY = shipY;
    corridorPush = 0;
    corridorSide = 0;
    gustShake = 0;
    chapterForAudio = 0;
    carriedHalo = 0;
    camX = shipX;
    camY = shipY + CAMERA.height;
    camZ = shipZ + CAMERA.backBase;
    lookX = shipX;
    lookY = shipY + 0.2;
    lookZ = shipZ - CAMERA.lookAhead;
    camRoll = 0;
    setTargetPalette(0);
    snapPalette(0);
    pulse = 0.8;
    trailAccum = 0;
    controls.reset();

    initOrbs();
    clearScatteredLights();
    clearParticles();
    clearFireflies();
    initVisitors();
    visitorCount = 0;
    visitorEl.textContent = "0";
    visitorChip.classList.remove("has", "pop");
    terrainUniforms.uRipple.value.set(shipX, shipZ);
    terrainUniforms.uRippleAge.value = 0.25;
    ecosystem.reset();
    fauna.reset();
    ships.reset();
    structures.reset();
    landmarks.reset();
    gameplay.reset();
    wind.reset();
    meta.close();
    meta.beginRun();
    // LD-008: start a fresh ghost recording for this run.
    online.beginRun();

    audio = initAudio();
    if (audio) {
      try { if (audio.ctx.state === "suspended") audio.ctx.resume().catch(() => {}); } catch (err) { /* ignore */ }
      applyMix(false);
    }
    nextGongAt = audio ? audio.ctx.currentTime + 2.5 : 0;
    // Seed the audio director's weather/region state immediately so the
    // opening frames already have the right beds.
    updateAudio(0);

    // First-run onboarding owns the first minute's prompts; the one-line tip
    // would just duplicate them. Returning players keep the usual tip.
    const onboardingActive = onboarding.begin();
    clearTimeout(tipTimer);
    if (onboardingActive) {
      tip.classList.add("is-hidden");
    } else {
      tip.classList.remove("is-hidden");
      tipTimer = setTimeout(() => tip.classList.add("is-hidden"), 5000);
    }
  }

  let perfLast = 0;
  let perfHaveLast = false;
  let perfWindowStart = 0;
  let perfFrames = 0;
  let perfStableWindows = 0;
  // LD-069: shader compilation and the first painted frame can hitch for
  // 300-450 ms on fast hardware. That is a startup cost, not sustained
  // slowness, so the adaptive scaler ignores the first 1.8 s instead of
  // leaving the whole title/onboarding at 62-67% resolution.
  let perfWarmupStart = 0;

  function degradePerformance(avgMs) {
    if (qualityScale > MIN_QUALITY + 0.001) {
      // Scale resolution roughly to the square root of the overshoot.
      const factor = clamp(Math.sqrt(16.5 / avgMs), 0.62, 0.9);
      qualityScale = Math.max(MIN_QUALITY, qualityScale * factor);
      applySize();
    } else if (runtimeStep < RUNTIME_STEPS.length - 1) {
      // Resolution is at the tier floor: trim stream caps, fog and
      // particle budgets instead (LD-033 auto-degrade).
      runtimeStep += 1;
      applyRuntimeQuality();
    }
    perfStableWindows = 0;
  }

  // One simulation step (no rendering). animate() calls this every frame;
  // ?debug=1 exposes advance() to step the game deterministically on slow
  // software-rendered harnesses (scripts/first-minute.mjs).
  function simulate(dt) {
    time += dt;
    weather.update(dt, time);

    const input = controls.sample(dt);
    onboarding.update(dt, input, started);

    if (started) {
      // Carry mass (Judge 2 P1-1): more lights aboard = slightly lower top
      // speed and heavier handling, so greed is felt before the storm hits.
      const carriedNow = gameplay.stats().carried;
      const carryMass = Math.min(carriedNow, FLIGHT.carrySlowMax);
      const carrySlow = 1 - carryMass * FLIGHT.carrySlow;
      const carryTurn = upgradeTurn * (1 - carryMass * FLIGHT.carryTurn);

      // Aim first: `look` is a per-frame angular delta in radians.
      const yawStep = -input.look.x * carryTurn;
      yaw += yawStep;
      pitch = clamp(pitch + input.look.y * carryTurn, FLIGHT.pitchMin, FLIGHT.pitchMax);
      yawRate = damp(yawRate, dt > 0 ? yawStep / dt : 0, 10, dt);

      // Smooth translation intent so taps ease in and out.
      throttleAxis = damp(throttleAxis, input.move.y, FLIGHT.throttleDamp, dt);
      strafeAxis = damp(strafeAxis, input.move.x, FLIGHT.strafeDamp, dt);
      liftAxis = damp(liftAxis, input.vertical, FLIGHT.liftDamp, dt);

      const cp = Math.cos(pitch);
      const fwdX = -Math.sin(yaw) * cp;
      const fwdY = Math.sin(pitch);
      const fwdZ = -Math.cos(yaw) * cp;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      // River current: a directional TAILWIND only. Wind never drives FOV,
      // and its baseline lift is zero; only discrete updraft columns lift,
      // gated by forward motion so a parked ship stays parked.
      const current = wind.sample(shipX, shipY, shipZ, fwdX, fwdZ);
      const hSpeed0 = Math.hypot(velX, velZ);
      const updraftGate = (hSpeed0 > 4.5 || Math.abs(input.move.y) > 0.1) ? 1 : 0;
      const updraft = current.lift * updraftGate;

      // Hover is a LEVEL-HOLD + DRIFT-STOP, not a drive kill: altitude is
      // pinned, idle drift bleeds away fast, and W/S/strafe still glide at
      // reduced authority so the pilot can reposition while holding height.
      const hovering = input.hover;
      const moveMag = Math.min(1, Math.hypot(input.move.x, input.move.y));
      const drive = hovering ? FLIGHT.hoverDrive : 1;
      const thrustAmount = (throttleAxis >= 0 ? FLIGHT.thrust : FLIGHT.reverseThrust) * throttleAxis * drive * carrySlow;
      const thrustScale = (input.boost ? FLIGHT.boostMul : 1) * (1 + current.boost);
      velX += (fwdX * thrustAmount * thrustScale + rightX * strafeAxis * FLIGHT.strafeThrust * drive) * dt;
      velY += (fwdY * thrustAmount * thrustScale) * dt;
      velZ += (fwdZ * thrustAmount * thrustScale + rightZ * strafeAxis * FLIGHT.strafeThrust * drive) * dt;
      if (updraft > 0) velY += updraft * dt;

      // Level-flight trim / altitude hold (Judge 2 P0): Space/C move the trim
      // with the ship; with no vertical input a gentle spring returns the
      // ship to its trimmed altitude while vertical speed is damped. Level
      // cruise holds within ±0.5 u and zero-input drift is ~0.
      const manualLift = Math.abs(input.vertical) > 0.05 || Math.abs(liftAxis) > 0.08;
      if (manualLift) {
        velY += liftAxis * FLIGHT.verticalThrust * dt;
        trimY = damp(trimY, shipY, FLIGHT.trimRate, dt);
      } else {
        const err = trimY - shipY;
        velY += err * FLIGHT.altSpring * dt;
        velY = damp(velY, 0, FLIGHT.altDamp, dt);
      }
      if (hovering) {
        const glide = moveMag > 0.08;
        const hf = Math.exp(-(glide ? FLIGHT.hoverGlideDrag : FLIGHT.hoverDrag) * dt);
        velX *= hf;
        velZ *= hf;
        // Pin altitude firmly toward the trimmed height (Space/C still wins).
        if (!manualLift) {
          velY = damp(velY, clamp((trimY - shipY) * 2.2, -6, 6), FLIGHT.hoverLift, dt);
          trimY = damp(trimY, shipY, 1.2, dt);
        }
      }
      // Brake: strong damping, still steerable.
      if (input.brake) {
        const bf = Math.exp(-FLIGHT.brakeDrag * dt);
        velX *= bf;
        velY *= bf;
        velZ *= bf;
      }
      // Baseline drag: momentum without ice.
      const dragF = Math.exp(-FLIGHT.drag * dt);
      velX *= dragF;
      velY *= dragF;
      velZ *= dragF;

      // Soft speed caps (carry mass trims both caps).
      const speedCap = (input.boost ? FLIGHT.maxBoostSpeed : FLIGHT.maxSpeed) * carrySlow;
      const hSpeed = Math.hypot(velX, velZ);
      if (hSpeed > speedCap) {
        const k = speedCap / hSpeed;
        velX *= k;
        velZ *= k;
      }
      velY = clamp(velY, -FLIGHT.maxDive, FLIGHT.maxClimb);

      shipX += velX * dt;
      shipY += velY * dt;
      shipZ += velZ * dt;
      speed = Math.hypot(velX, velY, velZ);
      scroll += speed * dt;

      // FOV/boost FX follow ACTUAL SPEED (+ a small boost-cap nudge), never
      // the wind sample, so the camera can't change FOV without a speed change.
      const speedNorm = clamp((speed - CAMERA.fovSpeedStart) / Math.max(1, FLIGHT.maxBoostSpeed - CAMERA.fovSpeedStart), 0, 1);
      const boostTarget = clamp(speedNorm * 0.86 + (input.boost && speed > FLIGHT.maxSpeed * 0.55 ? 0.14 : 0), 0, 1);
      boostAmount = damp(boostAmount, boostTarget, CAMERA.fovDamp, dt);
      // LD-035: distance milestones feed the meta wallet (persisted odometer).
      meta.addDistance(speed * dt);
      online.markSaveDirty();
      // LD-008: sample this run's path for the ghost ship replay.
      online.recordGhost(dt, shipX, shipY, shipZ, yaw);

      // Soft terrain cushion: look ahead along the direction of travel so
      // ridge faces and the middle peaks lift the ship smoothly.
      const minY = terrainHeightJS(shipX, shipZ) + FLIGHT.hullClearance;
      const hLen = Math.hypot(velX, velZ);
      const aheadX = hLen > 0.6 ? velX / hLen : fwdX;
      const aheadZ = hLen > 0.6 ? velZ / hLen : fwdZ;
      const aheadY = Math.max(minY, terrainHeightJS(shipX + aheadX * FLIGHT.cushionDist, shipZ + aheadZ * FLIGHT.cushionDist) + FLIGHT.hullClearance);
      if (shipY < minY) {
        shipY = minY;
        velY = Math.max(0, velY);
        // Terrain cushion moves the trim target so altitude hold never fights
        // the ground (only a real cushion lift raises trim — an updraft or a
        // pitched climb must NOT ratchet the trimmed altitude).
        trimY = Math.max(trimY, shipY);
      } else if (shipY < aheadY) {
        // Transient look-ahead cushion: lifts the ship over a ridge ahead but
        // does NOT ratchet the trim target (otherwise a wall-heavy straight
        // line would permanently raise the cruise altitude).
        shipY = damp(shipY, aheadY, FLIGHT.cushionDamp, dt);
        velY = Math.max(velY, 0);
      }
      if (shipY < minY) shipY = minY;
      if (shipY > FLIGHT.ceiling) {
        shipY = FLIGHT.ceiling;
        velY = Math.min(0, velY);
      }
      trimY = clamp(trimY, minY, FLIGHT.ceiling);
    } else {
      // Intro establishing shot: the scout drifts down the river ahead of the
      // composed vista camera, so the valley reads alive without a wing
      // filling the frame. The loop resets far ahead where the ship is tiny.
      const loop = ((time * 0.045) % 1 + 1) % 1;
      const sz = -26 - loop * 56;
      const wave = (s) => canyonCenter(s) + 1.3 + Math.sin(s * 5.2) * 1.9 + Math.sin(s * 2.1 + 0.5) * 0.9;
      const sx = wave(loop);
      const ahead = 0.06;
      const ax = wave((loop + ahead) % 1);
      const az = sz - ahead * 56;
      const ground = terrainHeightJS(sx, sz);
      shipX = sx;
      shipZ = sz;
      shipY = Math.max(ground + 3.4, 4.4) + Math.sin(loop * Math.PI * 4.0) * 0.8;
      yaw = Math.atan2(-(ax - sx), -(az - sz));
      if (az < sz) yaw = Math.atan2(-(ax - sx), -(az - sz));
      yawRate = Math.sin(time * 0.23) * 0.12;
      velX = -Math.sin(yaw) * 11;
      velZ = -Math.cos(yaw) * 11;
      velY = 0;
      speed = 11;
      boostAmount = damp(boostAmount, 0, CAMERA.fovDamp, dt);
      pitch = damp(pitch, -0.02, 2, dt);
      bank = damp(bank, Math.sin(loop * Math.PI * 4.0 + 0.5) * 0.24, 2.2, dt);
    }

    keepInValley(dt);

    palette.step(dt);
    updateLivingWorld(dt);

    pulse = Math.max(0, pulse - dt * 1.7);
    skyUniforms.uTime.value = time;
    skyUniforms.uPulse.value = pulse;
    terrainUniforms.uCenter.value.set(
      Math.round(shipX / TERRAIN_GRID) * TERRAIN_GRID,
      Math.round(shipZ / TERRAIN_GRID) * TERRAIN_GRID
    );
    terrainUniforms.uTime.value = time;
    terrainUniforms.uPulse.value = pulse;
    terrainUniforms.uRippleAge.value = Math.min(terrainUniforms.uRippleAge.value + dt, 9);
    regionGateTimer -= dt;
    if (regionGateTimer <= 0) {
      regionGateTimer = 0.4;
      updateRegionGates(shipZ);
      // LD-035: flying into a region collects its postcard (once).
      if (started) {
        meta.visitRegion(world.regionInfoAt(shipZ).id);
        online.markSaveDirty();
      }
    }
    orbUniforms.uPulse.value = pulse;
    fireflyMat.uniforms.uPulse.value = pulse;
    fireflyMat.uniforms.uColor.value = curOrb;

    updateOrbs();
    updateScatteredLights(dt);
    updateVisitors(dt);
    updateFireflies();
    ships.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
    fauna.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
    ecosystem.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
    structures.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
    landmarks.update(dt, time, shipX, shipY, shipZ);
    // LD-002: structures are solid. Lift the ship over a tower, pavilion roof
    // or bridge deck it would otherwise clip; the bridge arches stay open so
    // you can still fly underneath.
    const structureFloor = structures.floorAt(shipX, shipY, shipZ);
    if (structureFloor > shipY) {
      shipY = Math.min(structureFloor, FLIGHT.ceiling);
      velY = Math.max(velY, 0);
    }
    wind.update(dt, time, shipX, shipY, shipZ, started);
    gameplay.update(dt, time, shipX, shipY, shipZ, started);
    const gpStats = gameplay.stats();
    chapterForAudio = gpStats.quest.chapter;
    carriedHalo = gpStats.carried;
    const found = gameplay.drainEvents();
    let blooms = 0;
    for (let i = 0; i < found.length; i++) {
      const ev = found[i];
      onboarding.onGameplayEvent(ev);
      // LD-035: deliveries, chapters and discoveries feed the meta wallet.
      meta.awardEvent(ev);
      online.markSaveDirty();
      if (ev.bloom) blooms++;
      if (ev.kind === "delivery") {
        playDeliveryChime(ev);
        spawnBurst(ev.x, ev.y, ev.z);
      } else if (ev.kind === "payout") {
        // LD-031: a bloomed chapter pays lights into the score chip, pulses
        // the palette and announces the next chapter immediately.
        score += ev.lights || 0;
        scoreEl.textContent = String(score);
        scoreChip.classList.remove("pop");
        void scoreChip.offsetWidth;
        scoreChip.classList.add("pop");
        playPayoutChime(ev);
        pulse = 1;
        gustShake = Math.max(gustShake, 0.35);
        spawnBurst(ev.x, ev.y, ev.z);
      } else if (ev.kind === "gust") {
        // Storm gust feel: darken the weather (unless URL-pinned), shove the
        // camera, scatter sparks and drop recoverable motes ahead.
        if (!weatherPinned) weather.setWeather("storm");
        gustShake = 1;
        gustShakeAt = time;
        spawnGustScatter(shipX, shipY, shipZ);
        if (ev.lost > 0) spawnScatteredLights(ev.lost, shipX, shipY, shipZ);
        if (audio) audio.gust(ev);
      } else if (ev.kind === "storm-warn") {
        if (!weatherPinned) weather.setWeather("rain");
        if (audio) audio.gustWarn(ev);
      } else if (ev.kind === "storm-clear") {
        if (!weatherPinned) weather.setWeather("clear");
        if (audio) audio.stormClear();
        gustShake = 0;
      } else if (ev.kind === "bloom") {
        spawnBurst(ev.x, ev.y, ev.z);
      }
      if ((ev.kind === "landmark" || ev.kind === "structure") && ev.id) {
        const note = meta.collectFragment("note:" + ev.id);
        if (note) {
          const line = fieldNoteFor(ev.id);
          setTimeout(() => meta.showToast("Field note \u00b7 +" + note.lumen, line), 1400);
        }
        spawnBurst(ev.x, ev.y, ev.z);
      }
    }
    if (blooms) {
      bloomCount += blooms;
      applySeasonPalette();
      pulse = 1;
    }
    minimap.update(shipX, shipY, shipZ, yaw, started);

    const bob = Math.sin(time * 2.6) * 0.045;
    // Strafe bank + gentle wall-push bank feedback (replaces the old
    // uncommanded auto-yaw at the corridor edge).
    const bankTarget = clamp(
      -strafeAxis * FLIGHT.bankStrafe + yawRate * FLIGHT.bankYaw - corridorSide * corridorPush * 0.22,
      -FLIGHT.bankMax, FLIGHT.bankMax
    );
    bank = damp(bank, bankTarget, FLIGHT.bankDamp, dt);
    const visualPitch = clamp(pitch + clamp(velY / FLIGHT.maxClimb, -1, 1) * FLIGHT.noseLift, -1.1, 1.1);
    ship.position.set(shipX, shipY + bob, shipZ);
    ship.rotation.set(visualPitch, yaw, bank);
    refreshShipMaterials();
    for (const gm of shipGlowMats) {
      gm.mat.opacity = Math.max(0, Math.min(0.6, gm.base * (0.9 + 0.1 * Math.sin(time * 3.2 + gm.phase) + pulse * 0.18)));
    }

    const camFwdX = -Math.sin(yaw), camFwdZ = -Math.cos(yaw);
    // Feed forward the speed lag so the chase camera holds its intended
    // distance at any speed and during long turns.
    const camBack = CAMERA.backBase - Math.min(speed, 26) / CAMERA.backSpeedComp;
    camX = damp(camX, shipX - camFwdX * camBack, CAMERA.followDamp, dt);
    camZ = damp(camZ, shipZ - camFwdZ * camBack, CAMERA.followDamp, dt);
    camY = damp(camY, shipY + CAMERA.height - Math.sin(pitch) * CAMERA.heightPitch, CAMERA.heightDamp, dt);
    // Overhead structures: if the chase camera would sit under a printed deck
    // or bridge span, rise gently over it instead of letting the slab fill
    // the frame.
    const camClear = structures.floorAt(camX, camY + 0.4, camZ);
    if (Number.isFinite(camClear) && camClear > camY && camClear < shipY + 14) {
      camY = damp(camY, Math.min(camClear + CAMERA.structureLift, FLIGHT.ceiling + 2), 7.5, dt);
    }
    const camFloor = terrainHeightJS(camX, camZ) + 1.45;
    if (camY < camFloor) camY = camFloor;
    // At rest (or reversing) pull the look target back toward the ship so it
    // stays framed; at speed the camera looks further out ahead.
    const fwdSpeed = velX * camFwdX + velZ * camFwdZ;
    const lookScale = clamp(0.4 + fwdSpeed / 20, 0.2, 1);
    const lookAhead = (CAMERA.lookAhead + Math.min(speed, 26) / CAMERA.lookAheadSpeed) * lookScale;
    lookX = damp(lookX, shipX + camFwdX * lookAhead, CAMERA.lookDamp, dt);
    lookZ = damp(lookZ, shipZ + camFwdZ * lookAhead, CAMERA.lookDamp, dt);
    lookY = damp(lookY, shipY + 0.2 + Math.sin(pitch) * lookAhead * CAMERA.lookPitch, CAMERA.lookDamp, dt);
    camRoll = damp(camRoll, -strafeAxis * CAMERA.rollStrafe + corridorSide * corridorPush * 0.03, CAMERA.rollDamp, dt);
    camera.position.set(camX, camY, camZ);
    gustShake = Math.max(0, gustShake - dt * 1.25);
    corridorPush = Math.max(0, corridorPush - dt * 1.4);
    const reducedMotion = document.body.classList.contains("reduce-motion");
    const shakeSetting = clamp(Number(document.body.dataset.shake) / 100, 0, 1);
    const motionAmp = reducedMotion ? 0 : shakeSetting;
    const shake = pulse * pulse * (started ? 1 : 0.35) * CAMERA.shake * motionAmp;
    const gustAmp = (gustShake * gustShake * 0.2 + corridorPush * 0.03) * motionAmp;
    if (shake > 0.001 || gustAmp > 0.001) {
      camera.position.x += Math.sin(time * 57) * 0.05 * shake + Math.sin(time * 71) * gustAmp;
      camera.position.y += Math.cos(time * 47) * 0.04 * shake + Math.cos(time * 63) * gustAmp * 0.8;
      camera.position.z += Math.sin(time * 59) * gustAmp * 0.5;
    }
    const gustLook = gustShake > 0.001 ? gustShake * motionAmp * 0.35 : 0;
    camera.lookAt(lookX + Math.sin(time * 53) * gustLook, lookY + Math.cos(time * 47) * gustLook * 0.6, lookZ);
    camera.rotateZ(camRoll + (reducedMotion ? 0 : Math.sin(time * 0.35) * CAMERA.idleSway) + Math.sin(time * 67) * gustShake * 0.012 * motionAmp);

    // Speed-driven FOV (Judge 2 P0): boostAmount now follows actual speed +
    // boost only (never the wind sample), so a constant boost keeps a
    // constant field of view across the valley. Reduced motion softens the kick.
    const baseFov = camera.aspect < 0.8 ? CAMERA.fovMobile : CAMERA.fovBase;
    let targetFov = baseFov + boostAmount * CAMERA.fovBoost * (reducedMotion ? 0.25 : 1);

    if (!started) {
      // Curated establishing vista + gentle cinematic dolly behind the title.
      introPose(time, _introPos, _introLook);
      camera.position.copy(_introPos);
      camera.lookAt(_introLook);
      camera.rotateZ(reducedMotion ? 0 : Math.sin(time * 0.13) * 0.012);
      targetFov = camera.aspect < 0.8 ? CAMERA.fovIntroMobile : CAMERA.fovIntro;
      introCam.pos.copy(_introPos);
      introCam.look.copy(_introLook);
      introCam.fov = targetFov;
    } else if (introCam.exit > 0) {
      // Clean glide from the vista into the chase camera when the run starts.
      introCam.exit = Math.max(0, introCam.exit - dt / CAMERA.introBlendSeconds);
      const k = 1 - introCam.exit;
      const e = k * k * (3 - 2 * k);
      _blendPos.copy(camera.position);
      camera.position.lerpVectors(introCam.fromPos, _blendPos, e);
      _blendLook.lerpVectors(introCam.fromLook, _blendLook.set(lookX, lookY, lookZ), e);
      camera.lookAt(_blendLook);
      camera.rotateZ(camRoll * e);
      targetFov = introCam.fromFov + (targetFov - introCam.fromFov) * e;
    }
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    updateSpeedLines(boostAmount, speed, dt);
    sky.position.copy(camera.position);

    // Keep the painted key light anchored to the world as the camera turns.
    // The atmosphere drives its direction (sun by day, moon by night, blended
    // at dusk/dawn), so terrain, ship, flora, fauna and structures share it.
    _invCamQ.copy(camera.quaternion).invert();
    _sunView.copy(atmo.keyDir).applyQuaternion(_invCamQ);
    GOUACHE_SUN.value.copy(_sunView);
    ecosystem.setSunView(_sunView);
    fauna.setSunView(_sunView);
    ships.setSunView(_sunView);
    if (post) post.uniforms.uBoost.value = started ? boostAmount : 0;

    trailAccum += dt * (started ? 42 : 24) * effectScale();
    while (trailAccum >= 1) {
      trailAccum -= 1;
      emitTrail();
    }
    updateParticles(dt);
    scheduleAudio();
    updateAudio(dt);
    online.update(dt);
    if (started) updateGhost(dt);
    meta.update(dt);
  }

  let firstFramePainted = false;
  function animate(now) {
    requestAnimationFrame(animate);
    if (window.__lumenDebug && window.__lumenDebug.paused) return;
    const ts = typeof now === "number" ? now : performance.now();
    const rawDt = perfHaveLast ? Math.max(0, (ts - perfLast) / 1000) : 0;
    perfLast = ts;
    perfHaveLast = true;
    const dt = Math.min(rawDt, 0.05);

    // Photo mode freezes the valley (no updates, no time advance) but keeps
    // rendering so the hidden HUD stays hidden and captures stay fresh.
    // Drag orbits the ship and scroll/pinch zooms (LD-020, photo.js).
    if (photo.active) {
      speedLines.visible = false;
      if (wind.group) wind.group.visible = false;
      photo.applyOrbit();
      renderFrame();
      return;
    }
    // LD-069: pause/settings sheet freezes the simulation and audio; keep
    // presenting the frozen frame underneath the translucent sheet.
    if (document.body.classList.contains("pause-open")) {
      speedLines.visible = false;
      renderFrame();
      return;
    }

    // Adaptive resolution: sample ~0.8s windows of real wall-clock time.
    if (!perfWarmupStart) perfWarmupStart = ts;
    if (ts - perfWarmupStart < 1800) {
      // Startup compile/first-render hitch: let the frame settle at full res
      // and begin sampling only once the scene is warm.
      perfWindowStart = ts;
      perfFrames = 0;
      perfStableWindows = 0;
    } else if (rawDt >= 2.0) {
      // Tab was hidden or the machine hitched hard — restart the sample.
      perfWindowStart = ts;
      perfFrames = 0;
    } else if (rawDt >= 0.5) {
      // LD-042: sustained sub-2fps frames used to reset the window forever,
      // leaving the scaler stuck at full quality. Spend one degrade step for a
      // single severe overrun instead (tabs hidden for >=2s still reset).
      degradePerformance(rawDt * 1000);
      perfWindowStart = ts;
      perfFrames = 0;
    } else if (rawDt > 0) {
      if (perfFrames === 0) perfWindowStart = ts - rawDt * 1000;
      perfFrames += 1;
      const elapsed = ts - perfWindowStart;
      if (elapsed >= 800) {
        const avgMs = elapsed / perfFrames;
        if (avgMs > 20) {
          degradePerformance(avgMs);
        } else if (avgMs < 17.2) {
          perfStableWindows += 1;
          if (perfStableWindows >= 4) {
            if (runtimeStep > 0) {
              runtimeStep -= 1;
              applyRuntimeQuality();
            } else if (qualityScale < 1) {
              qualityScale = Math.min(1, qualityScale + 0.12);
              applySize();
            }
            perfStableWindows = 0;
          }
        } else {
          perfStableWindows = 0;
        }
        perfWindowStart = ts;
        perfFrames = 0;
      }
    }

    simulate(dt);
    renderFrame();
    if (!firstFramePainted) {
      firstFramePainted = true;
      if (window.__lumenShell && typeof window.__lumenShell.hideVeil === "function") {
        window.__lumenShell.hideVeil();
      }
    }

    if (stats) {
      stats.update(ts, () => ({
        calls: post ? post.lastStats.calls : renderer.info.render.calls,
        triangles: post ? post.lastStats.triangles : renderer.info.render.triangles,
        particles: activeParticleCount(),
        pixelRatio,
      }));
    }
  }

  function onResize() {
    applySize();
  }

  initOrbs();
  initVisitors();
  mapBlips = visitors.concat(ships.blips());
  applySize();
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", () => setTimeout(applySize, 150));
  document.addEventListener("visibilitychange", () => {
    // Returning from a background tab produces a huge rawDt; restart the
    // scaler sample so a tab switch never reads as a slow frame/degrade.
    perfHaveLast = false;
    perfWindowStart = 0;
    perfFrames = 0;
    perfStableWindows = 0;
    if (!audio) return;
    if (document.hidden) {
      audio.ctx.suspend().catch(() => {});
    } else if (started) {
      audio.ctx.resume().catch(() => {});
    }
  });

  // LD-008: finish the run when the page goes away. Keepalive lets the score
  // and ghost leave as the document unloads; everything is best-effort and
  // the local save is already written. A hidden tab flushes too, and coming
  // back resumes recording so the next flush posts the longer path.
  window.addEventListener("pagehide", () => {
    online.flushRun({ score, keepalive: true }).catch(() => {});
  });
  // Back/forward cache restore: keep recording the same run.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && started) online.resumeRun();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) online.flushSave({ keepalive: true }).catch(() => {});
  });
  // LD-069: pause/settings sheet actions (pause.js dispatches lumen:action).
  // Restart wipes this run's score/streak but keeps the journey save; quit
  // returns to the title vista; replay re-arms first-flight onboarding.
  function hideOnboardingCard() {
    const card = document.getElementById("onboarding-hud");
    if (card) card.classList.remove("is-show");
  }
  function restartRun() {
    if (photo.active) photo.setActive(false);
    controls.toggleLegend(false);
    setAudioPanel(false);
    meta.close();
    hideOnboardingCard();
    started = false;
    introCam.exit = 0;
    document.body.classList.remove("photo", "is-onboarding", "hangar-open", "onboarding-intro");
    startDrift({ skipBlend: true });
  }
  function quitToTitle() {
    if (photo.active) photo.setActive(false);
    controls.toggleLegend(false);
    setAudioPanel(false);
    meta.close();
    hideOnboardingCard();
    started = false;
    introCam.exit = 0;
    clearTimeout(tipTimer);
    tip.classList.add("is-hidden");
    document.body.classList.remove("playing", "photo", "is-onboarding", "hangar-open", "onboarding-intro");
    intro.classList.remove("is-hidden");
    score = 0;
    scoreEl.textContent = "0";
    visitorCount = 0;
    visitorEl.textContent = "0";
    visitorChip.classList.remove("has", "pop");
    visitorChip.style.removeProperty("--visitor-pulse");
    if (audio) {
      try { audio.ctx.suspend().catch(() => {}); } catch (err) { /* ignore */ }
    }
  }
  window.addEventListener("lumen:action", (e) => {
    const action = e.detail && e.detail.action;
    if (action === "restart") {
      e.preventDefault();
      restartRun();
    } else if (action === "quit") {
      e.preventDefault();
      quitToTitle();
    } else if (action === "replay") {
      e.preventDefault();
      quitToTitle();
      onboarding.replay();
    }
  });
  window.addEventListener("lumen:pause", (e) => {
    if (!audio) return;
    try {
      if (e.detail && e.detail.open) audio.ctx.suspend().catch(() => {});
      else if (started && !photo.active) audio.ctx.resume().catch(() => {});
    } catch (err) { /* ignore */ }
  });

  startBtn.addEventListener("click", startDrift);
  // LD-069: compile scene shaders before the first visible frame; the loading
  // veil stays up until that frame has actually painted.
  try {
    if (typeof renderer.compileAsync === "function") await renderer.compileAsync(scene, camera);
    else if (typeof renderer.compile === "function") renderer.compile(scene, camera);
  } catch (err) { /* best-effort: first render still compiles normally */ }
  animate();
})();
