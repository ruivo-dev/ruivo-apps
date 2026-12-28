// Blood Summit Rush — Three.js render layer.
//
// Contract:
//   export async function createBloodRenderer(canvas, bloodApi) -> R
//   bloodApi: { exports, worldHeight(mapId,x,z), centerX(mapId,z) } or the raw
//             Blood wasm exports object.
//
//   R.setMap(mapId, worldDataF32)  rebuild terrain/scenery/landmarks from the
//                                  Blood world_height/center_x + 768 layout.
//   R.update(snapshotF32, viewState, dt, now)  sync every Blood entity and
//                                  render one frame (camera + post chain).
//   R.resize(w, h)
//   R.renderInfo() -> { calls, tris }
//   R.dispose()
//   R.setAudioCue?(cue, data)      optional visual burst hook.
//
// The Blood core is the only simulation/world-math authority. This layer
// owns visuals, camera, post-processing and adaptive resolution only.
import * as THREE from "../vendor/three.module.js";
import { mapVisual } from "./maps.js";
import { createSky } from "./sky.js";
import { loadRockPhoto } from "./textures.js";
import { World, setTerrainProvider, heightAt, applyRockPhoto } from "./world.js";
import { SpeedLines, Snowfall, PowderSpray } from "./particles.js";
import { createFlyerModel, updateFlyerModel, disposeFlyerModel } from "./models.js";
import { BlobShadow } from "./blob.js";
import { Avalanche } from "./avalanche.js";
import { GhostVisual } from "./ghost.js";
import { RivalPack } from "./rivals.js";
import { resolvePlayerPalette, paletteKey } from "./colors.js";
import { EffectComposer } from "../vendor/postprocessing/EffectComposer.js";
import { RenderPass } from "../vendor/postprocessing/RenderPass.js";
import { ShaderPass } from "../vendor/postprocessing/ShaderPass.js";
import { BloomPass } from "./bloom.js";
import { createSpeedBlurPass, setSpeed as setFxSpeed, speedToAmount } from "./postfx.js";
import { AdaptiveResolution } from "./quality.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG2RAD = Math.PI / 180;

// Final pass: bloom add + ACES tone map + sRGB + CAS sharpen + vignette +
// chromatic split + grain (+ avalanche powder whiteout). One full-screen pass
// reading the linear HDR scene.
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    tBloom: { value: null },
    uBloomStrength: { value: 0 },
    uExposure: { value: 1.07 },
    uTime: { value: 0 },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uSharpen: { value: 0.72 },
    uVignette: { value: 0.46 },
    uGrain: { value: 0.038 },
    uAberration: { value: 0.00055 },
    uWhiteout: { value: 0 },
    uFlash: { value: 0 },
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
    uniform float uWhiteout;
    uniform float uFlash;
    varying vec2 vUv;

    float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }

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

      vec3 lin = vec3(
        texture2D(tDiffuse, uv + off).r,
        texture2D(tDiffuse, uv).g,
        texture2D(tDiffuse, uv - off).b
      );
      vec3 bloom = texture2D(tBloom, uv).rgb * uBloomStrength;
      vec3 col = display(lin + bloom + uFlash * vec3(0.10, 0.12, 0.14));

      vec3 n = display(texture2D(tDiffuse, uv + vec2(0.0, uTexel.y)).rgb);
      vec3 s = display(texture2D(tDiffuse, uv - vec2(0.0, uTexel.y)).rgb);
      vec3 e = display(texture2D(tDiffuse, uv + vec2(uTexel.x, 0.0)).rgb);
      vec3 w = display(texture2D(tDiffuse, uv - vec2(uTexel.x, 0.0)).rgb);
      col = cas(col, n, s, e, w);

      float vig = smoothstep(0.85, 0.25, r2 * 1.4);
      col *= mix(1.0, vig, uVignette);
      float g = rand(uv * 1000.0 + fract(uTime) * 100.0) - 0.5;
      col += g * uGrain;

      // Avalanche powder whiteout eats the frame edges as the wall closes in.
      float edge = smoothstep(0.08, 0.62, r2);
      col = mix(col, vec3(0.92, 0.96, 1.0), clamp(uWhiteout * (0.18 + edge * 0.82), 0.0, 0.92));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

function normalizeMode(v) {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  if (typeof v === "string") {
    const s = v.toLowerCase();
    if (s === "menu" || s === "idle" || s === "title") return 0;
    if (s === "descent" || s === "run") return 1;
    if (s === "survival") return 2;
    if (s === "race") return 3;
    if (s === "zen") return 4;
    if (s === "crash") return 5;
    if (s === "finish" || s === "finished") return 6;
    const n = Number(s);
    if (Number.isFinite(n)) return Math.round(n);
  }
  return 0;
}

function normalizeTrickType(v) {
  if (typeof v === "string") {
    const s = v.toLowerCase();
    if (s.includes("flip")) return 2;
    if (s.includes("roll")) return 1;
  }
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function normalizeBloodApi(bloodApi) {
  if (!bloodApi) throw new Error("createBloodRenderer: bloodApi is required");
  const exports = bloodApi.exports && typeof bloodApi.exports === "object" ? bloodApi.exports : bloodApi;
  const worldHeight =
    typeof bloodApi.worldHeight === "function"
      ? (mapId, x, z) => bloodApi.worldHeight(mapId, x, z)
      : typeof exports.world_height === "function"
        ? (mapId, x, z) => exports.world_height(mapId >>> 0, +x, +z)
        : null;
  const centerXfn =
    typeof bloodApi.centerX === "function"
      ? (mapId, z) => bloodApi.centerX(mapId, z)
      : typeof exports.center_x === "function"
        ? (mapId, z) => exports.center_x(mapId >>> 0, +z)
        : null;
  if (!worldHeight || !centerXfn) {
    throw new Error("createBloodRenderer: bloodApi needs worldHeight/centerX (or exports.world_height/center_x)");
  }
  return { exports, worldHeight, centerX: centerXfn };
}

function readWorldPacket(exports, mapId) {
  if (!exports || typeof exports.world_data !== "function") return null;
  try {
    if (typeof exports.blood_alloc === "function" && exports.memory) {
      const ptr = exports.blood_alloc(768 * 4, 16) >>> 0;
      if (!ptr) return null;
      if (exports.world_data.length >= 4) exports.world_data(mapId >>> 0, ptr, 768, 768n);
      else exports.world_data(mapId >>> 0, ptr, 768);
      const out = new Float32Array(exports.memory.buffer, ptr, 768);
      return Float32Array.from(out);
    }
    // Last-resort: no allocator export; reuse a scratch buffer if the caller
    // hung one off exports.
    if (typeof exports.world_data === "function" && typeof exports.blood_alloc !== "function") return null;
  } catch {
    return null;
  }
  return null;
}

function arrayLike700(v) {
  return v && typeof v.length === "number" && v.length >= 700;
}

export async function createBloodRenderer(canvas, bloodApi) {
  if (!canvas) throw new Error("createBloodRenderer: canvas is required");
  const api = normalizeBloodApi(bloodApi);

  // Scanned CC0 rock detail loads before the first terrain is built so the
  // very first frame already has real fracture/normal detail (falls back to
  // procedural textures if the files are unavailable).
  try {
    const photo = await loadRockPhoto();
    if (photo) applyRockPhoto(photo);
  } catch {
    /* procedural rock textures remain */
  }

  let renderer;
  if (!window.WebGL2RenderingContext) throw new Error("Blood renderer needs WebGL 2");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  let cssW = Math.max(1, canvas.clientWidth || canvas.width || 1280);
  let cssH = Math.max(1, canvas.clientHeight || canvas.height || 720);
  // Device class: phones/tablets (coarse pointer, compact viewport) or
  // low-core machines get a 1.5x pixel-ratio ceiling and start one quality
  // step below their ceiling so the adaptive ladder holds 60 fps.
  const coarsePointer = !!(typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);
  const touchPoints = typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0;
  const compactViewport = Math.min(cssW, cssH) < 700 && Math.max(cssW, cssH) < 1000;
  const mobileLike = coarsePointer || (touchPoints > 0 && compactViewport);
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 0 : 0;
  const lowPower = mobileLike || (cores > 0 && cores <= 4);
  const dprCap = mobileLike || lowPower ? 1.5 : 2;
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(dpr);
  renderer.setSize(cssW, cssH, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.07;
  renderer.autoClear = true;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, cssW / cssH, 0.5, 9000);
  // Camera-side key light so the player/rival suits stay readable against
  // the low sunset sun (which otherwise backlights them into silhouette).
  const playerFill = new THREE.DirectionalLight(0xe6eeff, 1.25);
  playerFill.target.position.set(0, 0, 0);
  scene.add(playerFill);
  scene.add(playerFill.target);

  // Post chain: scene (linear HDR) -> bloom source (quarter-res) -> optional
  // speed streak -> final grade to screen.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new BloomPass(new THREE.Vector2(cssW, cssH), { strength: 0.52, threshold: 0.92, spread: 1.15 });
  composer.addPass(bloom);
  const speedBlurPass = new ShaderPass(createSpeedBlurPass({ strength: 0.4 }));
  composer.addPass(speedBlurPass);
  const gradePass = new ShaderPass(GradeShader);
  composer.addPass(gradePass);
  composer.setSize(cssW, cssH);

  if (lowPower) {
    bloom.enabled = false;
    speedBlurPass.enabled = false;
  }

  // Adaptive resolution: trades post pixels, never gameplay.
  const maxRatio = Math.min(dpr, dprCap);
  const resSteps = [...new Set([0.6, 0.75, 0.85, 0.95, 1.05, 1.15, 1.25, 1.35, 1.5, 1.75, 2.0].concat(maxRatio))]
    .filter((r) => r <= maxRatio + 1e-3)
    .sort((a, b) => a - b);
  // Mobile / low-power starts at ~85% of its ceiling (e.g. 1.5 DPR cap ->
  // 1.25 start) and climbs only when the frame budget is comfortably met.
  const startRatio = mobileLike || (lowPower && maxRatio > 1) ? maxRatio * 0.85 : Math.min(dpr, 1.5);
  let startIndex = resSteps.length - 1;
  for (let i = 0; i < resSteps.length; i++) {
    if (resSteps[i] <= startRatio + 1e-3) startIndex = i;
  }
  function applyResolution(ratio) {
    composer.setPixelRatio(ratio);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ratio));
    renderer.setSize(cssW, cssH, false);
    gradePass.uniforms.uTexel.value.set(1 / Math.max(1, cssW * ratio), 1 / Math.max(1, cssH * ratio));
  }
  const adaptive = new AdaptiveResolution({
    steps: resSteps,
    startIndex,
    onChange: applyResolution,
    dropFps: 55,
    raiseFps: 58,
    window: 24,
    dropCooldown: 1000,
    raiseCooldown: 7000,
    trimSlow: 2,
  });

  // Persistent scene-level systems (lifetime of the renderer).
  const speedLines = new SpeedLines(scene);
  const snowfall = new Snowfall(scene);
  const powder = new PowderSpray(scene);
  const playerShadow = new BlobShadow(scene);
  const avalanche = new Avalanche(scene);
  const ghost = new GhostVisual(scene);
  const rivals = new RivalPack(scene);

  let world = null;
  let sky = null;
  let mapMeta = null;
  let currentMapId = -1;
  let worldData = null;
  let playerModel = null;
  let playerKey = "";
  let playerCharacter = null;
  let rivalsKey = "";
  let lastInfo = { calls: 0, tris: 0 };
  let raceActive = false;
  let menuObstaclesHidden = false;
  let prevRunTime = -1;
  let prevEventBits = 0;
  let cueFlash = 0;
  let whiteout = 0;
  let disposed = false;

  // Reusable per-frame scratch (no allocations in update()).
  const fakePlayer = {
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    forward: new THREE.Vector3(0, 0, -1),
    speed: 0,
    roll: 0,
    pitch: 0,
    stall: 0,
    tuck: false,
    flare: false,
    trickActive: false,
    altitude: 0,
    alive: true,
    reduceMotion: false,
  };
  const _euler = new THREE.Euler(0, 0, 0, "YXZ");
  const _q = new THREE.Quaternion();
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _r2 = new THREE.Vector3();
  const _u2 = new THREE.Vector3();
  const _camPos = new THREE.Vector3();
  const _camTarget = new THREE.Vector3();
  const _upTarget = new THREE.Vector3();
  const _ringCenter = new THREE.Vector3();
  const _ringNormal = new THREE.Vector3(0, 0, 1);
  const _WORLD_UP = new THREE.Vector3(0, 1, 0);
  const _desiredPos = new THREE.Vector3();
  const _lookAt = new THREE.Vector3();
  const _upAt = new THREE.Vector3();
  const _camOffset = new THREE.Vector3();
  const _proj = new THREE.Vector3();

  // Persistent chase-camera state: smooth follow with translation carry,
  // look-ahead, dolly compensation, ring/near-miss pulses and cinematic
  // launch / crash / finish moves.
  const camState = {
    pos: new THREE.Vector3(),
    look: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0),
    fov: 59,
    lastPos: new THREE.Vector3(),
    hasLast: false,
    prevMode: -1,
    prevMapId: -1,
    prevRunTime: -1,
    launchT: 0,
    fovPunch: 0,
    cueShake: 0,
    outroTime: 0,
    outroKind: 0,
    outroYaw: 0,
    outroR: 12,
    outroH: 4,
  };

  function ensurePlayerModel(characterId, livery) {
    const resolved = resolvePlayerPalette(characterId, livery);
    const key = resolved.character.id + "|" + paletteKey(resolved.palette);
    if (playerModel && key === playerKey) return resolved;
    if (playerModel) {
      scene.remove(playerModel);
      disposeFlyerModel(playerModel);
      playerModel = null;
    }
    const c = resolved.colors;
    playerModel = createFlyerModel(resolved.character, {
      suit: c.suit,
      accent: c.accent,
      helmet: c.helmet,
      membrane: c.membrane,
    });
    playerModel.visible = true;
    scene.add(playerModel);
    playerKey = key;
    playerCharacter = resolved.character;
    ghost.setCharacter(resolved.character);
    return resolved;
  }

  function setMap(mapId, worldDataF32) {
    if (disposed) return false;
    menuObstaclesHidden = false;
    let data = arrayLike700(worldDataF32) ? Float32Array.from(worldDataF32.subarray ? worldDataF32.subarray(0, 768) : worldDataF32.slice(0, 768)) : null;
    let id = mapId;
    if (!data) {
      id = Number.isFinite(Number(mapId)) ? Math.round(Number(mapId)) : 0;
      data = readWorldPacket(api.exports, id);
    }
    if (!data) throw new Error(`Blood renderer setMap(${mapId}): no world_data packet supplied or readable from exports`);
    id = Number.isFinite(Number(id)) ? Math.round(Number(id)) : Math.round(data[0]);
    if (id < 0 || id > 6) id = Math.round(data[0]);

    const visual = mapVisual(id);
    const themeId = Math.round(data[2]);
    const theme = themeId === 1 ? "city" : themeId === 2 ? "glacier" : "alpine";

    if (world) {
      world.dispose();
      world = null;
    }
    if (sky) {
      sky.dispose();
      sky = null;
    }
    rivals.hide();
    rivals.reset();

    // Bind the Blood terrain provider for this map (all sky/world/blob/snow
    // heightAt + centerX calls route through it).
    const terrain = {
      mapId: id,
      theme,
      seed: Math.round(data[5]),
      finishZ: data[6],
      heightAt: (x, z) => api.worldHeight(id, x, z),
      centerX: (z) => api.centerX(id, z),
    };
    setTerrainProvider(terrain);

    sky = createSky(scene, { theme, terrain, seed: Math.round(data[5]) });
    world = new World(scene, { data, visual, sky: { palette: sky.palette } });

    const tone = sky.tone;
    bloom.strength = tone.bloom;
    bloom.threshold = tone.bloomThreshold;
    renderer.toneMappingExposure = tone.exposure;
    gradePass.uniforms.uExposure.value = tone.exposure;
    gradePass.uniforms.uVignette.value = tone.vignette;
    gradePass.uniforms.uGrain.value = tone.grain;
    gradePass.uniforms.uAberration.value = tone.aberr;
    const snowColor = theme === "city" ? 0xffe4d4 : theme === "glacier" ? 0xeaf7ff : 0xffffff;
    snowfall.mat.color.setHex(snowColor);

    mapMeta = visual;
    currentMapId = id;
    worldData = data;
    rivalsKey = "";
    raceActive = false;
    prevRunTime = -1;
    prevEventBits = 0;
    whiteout = 0;
    camState.hasLast = false;
    camState.prevMapId = -1;
    camState.prevMode = -1;
    camState.prevRunTime = -1;
    camState.launchT = 0;
    camState.fovPunch = 0;
    camState.cueShake = 0;
    camState.outroKind = 0;
    camState.outroTime = 0;
    avalanche.update({ active: false, gap: 150, playerZ: 0, ride: 0, time: 0 });
    adaptive.hold(1600, typeof performance !== "undefined" ? performance.now() : 0);
    if (!playerModel) ensurePlayerModel("kestrel", null);
    return true;
  }

  function resize(w, h) {
    cssW = Math.max(1, Math.round(w || canvas.clientWidth || 1280));
    cssH = Math.max(1, Math.round(h || canvas.clientHeight || 720));
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
    composer.setSize(cssW, cssH);
    applyResolution(adaptive.ratio);
  }

  function triggerCue(cue, data) {
    const name = String(cue || "").toLowerCase();
    if (name === "ring" || name === "landmark") {
      if (data?.center) _ringCenter.set(data.center.x, data.center.y, data.center.z);
      else _ringCenter.copy(fakePlayer.pos);
      speedLines.burst(fakePlayer, "ring", { center: _ringCenter, normal: _ringNormal });
      cueFlash = Math.max(cueFlash, name === "landmark" ? 1.0 : 0.55);
    } else if (name === "near" || name === "nearmiss" || name === "near_miss") {
      speedLines.burst(fakePlayer, "nearMiss");
      cueFlash = Math.max(cueFlash, 0.35);
      camState.fovPunch = Math.min(15, camState.fovPunch + 5.2);
      camState.cueShake = Math.max(camState.cueShake, 0.42);
    } else if (name === "crash") {
      speedLines.burst(fakePlayer, "crash");
      cueFlash = Math.max(cueFlash, 1.2);
      camState.fovPunch = Math.min(16, camState.fovPunch + 8);
      camState.cueShake = Math.max(camState.cueShake, 1.6);
    } else if (name === "boost" || name === "surge" || name === "secret") {
      cueFlash = Math.max(cueFlash, name === "secret" ? 0.7 : 0.5);
      camState.fovPunch = Math.min(13, camState.fovPunch + 2.4);
      camState.cueShake = Math.max(camState.cueShake, 0.16);
    }
  }

  function updateCamera(v, mode, reduce, nowMs, dt, trickActive, snap) {
    const dtC = clamp(dt || 0, 0, 0.05);
    const x = fakePlayer.pos.x, y = fakePlayer.pos.y, z = fakePlayer.pos.z;
    const yaw = Number.isFinite(v.yaw) ? v.yaw : 0;
    const pitch = Number.isFinite(v.pitch) ? v.pitch : 0;
    const roll = Number.isFinite(v.roll) ? v.roll : 0;
    const speed = fakePlayer.speed;
    const speedT = clamp((speed - 25) / 85, 0, 1);
    const cp = Math.cos(pitch);
    const fx = Math.sin(yaw) * cp;
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * cp;
    _fwd.set(fx, fy, fz);
    let rx = -fz, rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const ry = 0;
    let ux = ry * fz - rz * fy;
    let uy = rz * fx - rx * fz;
    let uz = rx * fy - ry * fx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    _right.set(rx, ry, rz);
    _up.set(ux, uy, uz);

    const calm = reduce ? 0.16 : 1;
    const surgeT = Number(v.surgeT) || 0;
    const surge = clamp(Number(v.surge) || 0, 0, 1);
    const boostT = Number(v.boostT) || 0;
    const recover = Number(v.recover) || 0;
    const prox = clamp(Number(v.prox) || 1, 1, 3);
    const fovUser = clamp(Number(v.fov) || 0, -10, 10) * (reduce ? 0.5 : 1);
    const distUser = clamp(Number.isFinite(Number(v.dist)) ? Number(v.dist) : 1, 0.75, 1.4);
    const shakeUser = clamp(Number.isFinite(Number(v.shake)) ? Number(v.shake) : 1, 0, 1.5);
    const aspect = cssW / Math.max(1, cssH);
    // Portrait phones keep the flyer readable: a gentler dolly than the old
    // 1.8x (which pushed the pilot into the middle distance and left half the
    // frame as empty snow), plus a lower camera and slightly raised aim so the
    // horizon and next ring sit near the upper-middle of the frame.
    const portraitK = clamp((0.95 - aspect) / 0.5, 0, 1);
    const aspectDolly = clamp(Math.sqrt(1.55 / Math.max(0.35, aspect)), 1, 1.42);
    const tSec = nowMs * 0.001;
    const CAM_BASE = 59;
    const runTime = snap && Number.isFinite(snap[16]) ? snap[16] : 0;

    // ---- mode / run transitions -------------------------------------------
    if (currentMapId !== camState.prevMapId) {
      camState.prevMapId = currentMapId;
      camState.hasLast = false;
      camState.prevMode = -1;
      camState.prevRunTime = -1;
      camState.launchT = 0;
      camState.fovPunch = 0;
      camState.cueShake = 0;
      camState.outroKind = 0;
      camState.outroTime = 0;
    }
    const prevMode = camState.prevMode;
    const wasIdle = prevMode <= 0;
    const active = mode >= 1 && mode <= 4;
    if (active && (prevMode < 0 || wasIdle || prevMode === 5 || prevMode === 6 || runTime < camState.prevRunTime - 0.05)) {
      if (prevMode === 5 || prevMode === 6) camState.hasLast = false; // restart: snap cleanly onto the chase
      camState.launchT = wasIdle || prevMode < 0 ? 1 : 0;
      camState.outroKind = 0;
      camState.outroTime = 0;
      camState.fovPunch = Math.max(camState.fovPunch, 2.0);
    }
    if (mode === 5 && prevMode !== 5) {
      camState.outroKind = 1; camState.outroTime = 0;
      if (!camState.hasLast || camState.pos.distanceTo(fakePlayer.pos) > 55) camState.pos.set(x - fx * 12.5, y + 4.2, z - fz * 12.5);
      _camOffset.copy(camState.pos).sub(fakePlayer.pos);
      camState.outroYaw = Math.atan2(_camOffset.x, -_camOffset.z);
      camState.outroR = Math.hypot(_camOffset.x, _camOffset.z);
      camState.outroH = _camOffset.y;
    } else if (mode === 6 && prevMode !== 6) {
      camState.outroKind = 2; camState.outroTime = 0;
      if (!camState.hasLast || camState.pos.distanceTo(fakePlayer.pos) > 55) camState.pos.set(x - fx * 12.5, y + 4.2, z - fz * 12.5);
      _camOffset.copy(camState.pos).sub(fakePlayer.pos);
      camState.outroYaw = Math.atan2(_camOffset.x, -_camOffset.z);
      camState.outroR = Math.hypot(_camOffset.x, _camOffset.z);
      camState.outroH = _camOffset.y;
    }

    // exponential decays
    camState.fovPunch = Math.max(0, camState.fovPunch - dtC * 15);
    camState.cueShake = Math.max(0, camState.cueShake - dtC * 4.2);

    if (mode === 0) {
      // Cinematic hero shot: close 3/4 rear view of the pilot drifting down
      // the valley, with a slow orbit so the flyer model stays the subject.
      const orbit = Math.sin(tSec * 0.17) * (reduce ? 0.25 : 0.6);
      const bob = Math.sin(tSec * 0.23) * 1.0;
      const heroAspect = 1 + (aspectDolly - 1) * 0.78;
      const heroHeightScale = heroAspect * (1 - portraitK * 0.22);
      const dist = (13.6 + bob) * distUser * heroAspect;
      const height = (5.4 + Math.sin(tSec * 0.19) * 0.4) * heroHeightScale;
      const side = (4.2 + orbit * 2.4) * (1 - portraitK * 0.3);
      _desiredPos.set(x - fx * dist + rx * side + ux * height, y - fy * dist + ry * side + uy * height, z - fz * dist + rz * side + uz * height);
      const g = heightAt(_desiredPos.x, _desiredPos.z) + 3.4;
      if (_desiredPos.y < g) _desiredPos.y = g;
      _lookAt.set(x + fx * 23 + rx * -0.6, y + fy * 23 + 0.8 + portraitK * 1.1, z + fz * 23);
      const fovTarget = 56 + fovUser + Math.sin(tSec * 0.11) * 2;
      if (!camState.hasLast) {
        camState.pos.copy(_desiredPos); camState.look.copy(_lookAt); camState.up.set(0, 1, 0); camState.fov = fovTarget;
        camState.hasLast = true;
      } else if (dtC > 0) {
        camState.pos.lerp(_desiredPos, 1 - Math.exp(-2.6 * dtC));
        camState.look.lerp(_lookAt, 1 - Math.exp(-3.4 * dtC));
        camState.up.lerp(_WORLD_UP, 1 - Math.exp(-4 * dtC)).normalize();
        camState.fov += (fovTarget - camState.fov) * (1 - Math.exp(-2.4 * dtC));
      }
      camState.lastPos.set(x, y, z);
    } else if (mode === 5 || mode === 6) {
      // Cinematic outro: pull back, crane up and orbit the frozen pilot.
      camState.outroTime += dtC;
      const ot = camState.outroTime;
      const isCrash = mode === 5;
      const dir = isCrash ? 1 : -1;
      const orbitRate = (isCrash ? 0.34 : 0.27) * (reduce ? 0.25 : 1);
      const settle = 1 - Math.exp(-ot * 2.1);
      const targetR = (isCrash ? 15.2 : 16.5) * Math.sqrt(aspectDolly) * distUser;
      const targetH = (isCrash ? 5.4 : 7.0) * Math.sqrt(aspectDolly) + Math.sin(ot * 0.9) * 0.25;
      const R = camState.outroR + (targetR - camState.outroR) * settle + ot * 0.2;
      const H = camState.outroH + (targetH - camState.outroH) * settle;
      const ang = camState.outroYaw + orbitRate * ot * dir;
      _desiredPos.set(x + Math.sin(ang) * R, y + H, z - Math.cos(ang) * R);
      const gy = heightAt(_desiredPos.x, _desiredPos.z) + 2.6;
      if (_desiredPos.y < gy) _desiredPos.y = gy;
      const imp = camState.cueShake * 0.5 * calm * shakeUser;
      if (imp > 0.001) {
        _desiredPos.x += Math.sin(nowMs * 0.071) * imp * 0.45;
        _desiredPos.y += Math.cos(nowMs * 0.083 + 1.1) * imp * 0.35;
        _desiredPos.z += Math.sin(nowMs * 0.067 + 2.3) * imp * 0.45;
      }
      _lookAt.set(x + fx * (isCrash ? 0 : 3.5) * settle, y + (isCrash ? 1.1 : 1.5), z + fz * (isCrash ? 0 : 3.5) * settle);
      _upAt.set(0, 1, 0);
      const fovTarget = (isCrash ? 55 : 57) + fovUser * 0.6 - Math.min(6, ot * 2.2) * calm;
      if (!camState.hasLast) {
        camState.pos.copy(_desiredPos); camState.look.copy(_lookAt); camState.up.set(0, 1, 0); camState.fov = fovTarget;
        camState.hasLast = true;
      } else if (dtC > 0) {
        camState.pos.lerp(_desiredPos, 1 - Math.exp(-4.5 * dtC));
        camState.look.lerp(_lookAt, 1 - Math.exp(-4.2 * dtC));
        camState.up.lerp(_upAt, 1 - Math.exp(-4 * dtC)).normalize();
        camState.fov += (fovTarget - camState.fov) * (1 - Math.exp(-1.8 * dtC));
      }
      const g = heightAt(camState.pos.x, camState.pos.z) + 2.4;
      if (camState.pos.y < g) {
        const k = dtC > 0 ? 1 - Math.exp(-12 * dtC) : 1;
        camState.pos.y += (g - camState.pos.y) * k;
      }
      camState.lastPos.set(x, y, z);
    } else {
      // ---- active chase camera --------------------------------------------
      const bank = roll * (reduce ? 0.1 : 0.34);
      const cb = Math.cos(bank), sb = Math.sin(bank);
      _r2.set(rx * cb + ux * sb, ry * cb + uy * sb, rz * cb + uz * sb);
      _u2.set(ux * cb - rx * sb, uy * cb - ry * sb, uz * cb - rz * sb);

      const surgeTNow = surgeT > 0 ? 1 : 0;
      let fovTarget = CAM_BASE + fovUser + speedT * 18 + surgeTNow * 5.5 + surge * 1.6 + (boostT > 0 ? 2.4 : 0) + (trickActive ? 2 : 0) + camState.fovPunch;
      if (reduce) fovTarget = 57 + (fovTarget - CAM_BASE) * 0.5;
      fovTarget = clamp(fovTarget, 44, 103);
      const tanHalfDeg = (deg) => Math.tan(deg * DEG2RAD * 0.5);
      // Dolly compensation keeps the flyer's apparent size steady while the
      // wider speed FOV stretches the scenery around it.
      const dolly = clamp(tanHalfDeg(CAM_BASE + fovUser * 0.6) / Math.max(0.05, tanHalfDeg(fovTarget)), 0.6, 1.2);

      const launch = camState.launchT;
      const launchDur = mode === 3 ? 1.25 : 1.35;
      if (camState.launchT > 0 && dtC > 0) camState.launchT = Math.max(0, camState.launchT - dtC / launchDur);
      const launchEase = launch * launch * (3 - 2 * launch);
      // Race starts rise higher/further for the first ~1.25 s so the pack and
      // any start-line props never fill the camera while the field fans out.
      const raceIntro = mode === 3 ? 1 : 0;
      const heightScale = aspectDolly * (1 - portraitK * 0.45);
      const dist = ((8.9 + speedT * 3.0) * (reduce ? 1.08 : 1) * distUser * aspectDolly) * dolly + launchEase * (8.5 + raceIntro * 4.0) * aspectDolly;
      const height = (2.75 + speedT * 0.45) * heightScale + launchEase * (5.2 + raceIntro * 3.6) * aspectDolly;

      const impulse = clamp(Number(v.shakeAmt) || 0, 0, 2.5) * 0.62;
      const baseShake = speedT * 0.06 + surgeTNow * 0.16 + (boostT > 0 ? 0.12 : 0) + (prox - 1) * 0.05 + recover * 0.2;
      const jolt = (baseShake * 0.55 + impulse * 0.55 + camState.cueShake * 0.55) * calm * shakeUser;
      const j1 = (Math.sin(nowMs * 0.043) * 0.6 + Math.sin(nowMs * 0.071 + 1.3) * 0.4) * jolt;
      const j2 = (Math.cos(nowMs * 0.037) * 0.6 + Math.sin(nowMs * 0.061 + 0.7) * 0.4) * jolt;
      const drift = reduce ? 0 : speedT * speedT * 0.16;
      const d1 = drift * (Math.sin(tSec * 1.7) * 0.6 + Math.sin(tSec * 3.1 + 2) * 0.4);
      const d2 = drift * (Math.sin(tSec * 2.3 + 1.1) * 0.6 + Math.sin(tSec * 4.7) * 0.4);

      const sideShift = 0.65 * (1 - portraitK * 0.32);
      _desiredPos.set(
        x - fx * dist + _u2.x * height + _r2.x * (sideShift + j1 + d1),
        y - fy * dist + _u2.y * height + _r2.y * (sideShift + j2) + d2 * 0.6,
        z - fz * dist + _u2.z * height + _r2.z * (sideShift + j1 * 0.6 + d1),
      );
      _desiredPos.y -= launchEase * 1.5;
      const g = heightAt(_desiredPos.x, _desiredPos.z) + 3.2;
      if (_desiredPos.y < g) _desiredPos.y = g;

      const lookAhead = 17 + speedT * 12 + surgeTNow * 3.5 + (trickActive ? 1.5 : 0);
      // Camera aims strictly along the flight path — never locks onto rings.
      _camTarget.set(x + fx * lookAhead, y + fy * lookAhead + 1.15 + portraitK * 0.35 + launchEase * 1.2, z + fz * lookAhead);
      const rollMix = reduce ? 0.12 : 0.58;
      _upTarget.set(_u2.x * rollMix, 1 - rollMix + _u2.y * rollMix, _u2.z * rollMix).normalize();

      let snapNow = !camState.hasLast;
      if (!snapNow) {
        const moved = Math.hypot(x - camState.lastPos.x, y - camState.lastPos.y, z - camState.lastPos.z);
        if (moved > 75) snapNow = true; // teleport / debug jump
      }
      if (snapNow) {
        camState.pos.copy(_desiredPos);
        camState.look.copy(_camTarget);
        camState.up.copy(_upTarget);
        camState.fov = fovTarget;
        camState.hasLast = true;
      } else if (dtC > 0) {
        // Carry the player's own translation so speed never drags the camera
        // far behind the flyer; only the offset and rotation are eased.
        _camPos.copy(camState.pos);
        _camPos.x += x - camState.lastPos.x;
        _camPos.y += y - camState.lastPos.y;
        _camPos.z += z - camState.lastPos.z;
        const followRate = 7.6 - speedT * 2.2 - (launchEase > 0.01 ? 1.5 : 0);
        _camPos.lerp(_desiredPos, 1 - Math.exp(-followRate * dtC));
        // Smooth terrain push-up instead of a hard snap when a wall rises
        // under the camera (the desired point is already floor-clamped).
        const cg = heightAt(_camPos.x, _camPos.z) + 3.2;
        if (_camPos.y < cg) {
          const k = 1 - Math.exp(-16 * dtC);
          _camPos.y += (cg - _camPos.y) * k;
        }
        camState.pos.copy(_camPos);
        camState.look.lerp(_camTarget, 1 - Math.exp(-8.5 * dtC));
        camState.up.lerp(_upTarget, 1 - Math.exp(-5.5 * dtC)).normalize();
        camState.fov += (fovTarget - camState.fov) * (1 - Math.exp(-6.2 * dtC));
      }
      camState.lastPos.set(x, y, z);
    }

    camState.prevMode = mode;
    camState.prevRunTime = runTime;

    camera.position.copy(camState.pos);
    camera.up.copy(camState.up);
    camera.lookAt(camState.look);
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }

  // Project a Blood world point through the live smoothed camera into CSS px.
  function projectPoint(px, py, pz) {
    _proj.set(px, py, pz).applyMatrix4(camera.matrixWorldInverse);
    const zc = -_proj.z;
    if (zc < 0.85) return null;
    const tanHalf = Math.tan(camera.fov * DEG2RAD * 0.5);
    const inv = 1 / (zc * tanHalf);
    return {
      x: (_proj.x * inv / camera.aspect * 0.5 + 0.5) * cssW,
      y: (0.5 - _proj.y * inv * 0.5) * cssH,
      z: zc,
      scale: cssH / (2 * zc * tanHalf),
    };
  }

  function update(snapshotF32, viewState = {}, dt = 0.016, now) {
    if (disposed || !world) return;
    const snap = snapshotF32;
    if (!snap || snap.length < 700) return;
    const v = viewState || {};
    const nowMs = Number.isFinite(now) ? now : typeof performance !== "undefined" ? performance.now() : 0;
    const nowSec = nowMs / 1000;
    const step = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);

    adaptive.sample(Math.max(0.001, step) * 1000, typeof performance !== "undefined" ? performance.now() : nowMs);

    // ---- authoritative state (viewState preferred, snapshot fallback) -----
    const snapMode = Math.round(snap[0]);
    const mode = v.mode != null ? normalizeMode(v.mode) : snapMode;
    const x = Number.isFinite(v.x) ? v.x : snap[1];
    const y = Number.isFinite(v.y) ? v.y : snap[2];
    const z = Number.isFinite(v.z) ? v.z : snap[3];
    const yaw = Number.isFinite(v.yaw) ? v.yaw : snap[4];
    const pitch = Number.isFinite(v.pitch) ? v.pitch : snap[5];
    const roll = Number.isFinite(v.roll) ? v.roll : snap[6];
    const speed = Number.isFinite(v.speed) ? v.speed : snap[7];
    const alt = Number.isFinite(v.alt) ? v.alt : Number.isFinite(snap[8]) ? snap[8] : y - heightAt(x, z);
    const surgeT = Number.isFinite(v.surgeT) ? v.surgeT : snap[10] || 0;
    const recover = Number.isFinite(v.recover) ? v.recover : snap[20] || 0;
    const prox = Number.isFinite(v.prox) ? v.prox : snap[21] || 1;
    const reduce = !!v.reduceMotion;
    const runTime = Number.isFinite(snap[16]) ? snap[16] : 0;

    // ---- event-driven VFX (new bits from Blood's last tick) ----------------
    const evBits = Math.round(snap[55] || 0);
    if (runTime !== prevRunTime) {
      if (evBits && evBits !== prevEventBits) {
        if (evBits & 64) triggerCue("crash");
        else if (evBits & 2048) triggerCue("nearMiss");
        if (evBits & (1 | 8)) {
          const nextIdx = clamp(Math.round(snap[29] || 0) - 1, 0, 31);
          const o = 64 + nextIdx * 6;
          triggerCue(evBits & 8 ? "landmark" : "ring", { center: { x: snap[o], y: snap[o + 1], z: snap[o + 2] } });
        }
        if (evBits & 32768) triggerCue("secret");
        else if (evBits & (128 | 4)) triggerCue("boost");
        if (evBits & 32) {
          cueFlash = Math.max(cueFlash, 0.4);
          camState.fovPunch = Math.min(13, camState.fovPunch + 1.6);
          camState.cueShake = Math.max(camState.cueShake, 0.16);
        }
      } else if (evBits && prevRunTime < 0) {
        if (evBits & 64) triggerCue("crash");
      }
      prevRunTime = runTime;
      prevEventBits = evBits;
    }

    // ---- player model ------------------------------------------------------
    ensurePlayerModel(v.characterId ?? "kestrel", v.livery);
    const trickTypeRaw = Number.isFinite(snap[18]) && Math.round(snap[18]) !== 0 ? Math.round(snap[18]) : normalizeTrickType(v.trickType);
    const trickType = trickTypeRaw || normalizeTrickType(v.trickType);
    const trickActive = (snap[24] > 0.5) || !!v.trickActive;
    const snapAngle = Number(snap[19]);
    const trickAngle = trickActive ? (Number.isFinite(snapAngle) && Math.abs(snapAngle) > 1e-4 ? snapAngle : Number(v.trickAngle) || 0) : 0;
    const trickDir = Number.isFinite(snap[26]) && snap[26] !== 0 ? snap[26] : Number(v.trickDir) || 1;
    const flipAngle = trickType === 2 ? trickAngle * (trickDir < 0 ? 1 : 1) : 0;
    const rollSpin = trickType === 1 ? trickAngle : 0;
    const stall = clamp((26 - speed) / 16, 0, 1);
    const stallAmt = reduce ? stall * 0.18 : stall;
    const shakePitch = Math.sin(nowMs * 0.027) * stallAmt * 0.035;
    const shakeRoll = Math.sin(nowMs * 0.033 + 1.7) * stallAmt * 0.05;

    // Blood forward maps to a Three rotation with Y = -yaw and roll sign
    // flipped (Blood roll positive turns right = right wing down).
    _euler.set(pitch + flipAngle + shakePitch, -yaw, -roll + rollSpin + shakeRoll, "YXZ");
    _q.setFromEuler(_euler);
    const cp = Math.cos(pitch);
    fakePlayer.pos.set(x, y, z);
    fakePlayer.quat.copy(_q);
    fakePlayer.forward.set(Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    fakePlayer.speed = speed;
    fakePlayer.roll = -roll;
    fakePlayer.pitch = pitch;
    fakePlayer.stall = stall;
    fakePlayer.tuck = v.tuck != null ? !!v.tuck : speed > 80 || surgeT > 0;
    fakePlayer.flare = v.flare != null ? !!v.flare : recover > 0.2;
    fakePlayer.trickActive = trickActive;
    fakePlayer.altitude = alt;
    fakePlayer.alive = mode !== 5;
    fakePlayer.reduceMotion = reduce;

    playerModel.position.set(x, y, z);
    playerModel.quaternion.copy(_q);
    updateFlyerModel(playerModel, step, fakePlayer, nowSec);
    playerShadow.update(x, z, Math.max(0, alt), 11);
    playerShadow.mesh.visible = mode !== 5 || alt > 1;

    // ---- camera + sky ------------------------------------------------------
    updateCamera(v, mode, reduce, nowMs, step, trickActive, snap);
    if (sky) {
      // Key light rides just behind/above the chase camera so suits and
      // nearby terrain facets read clearly without flattening the sunset.
      playerFill.position.set(
        camera.position.x + (x - camera.position.x) * 0.15,
        camera.position.y + 18,
        camera.position.z + (z - camera.position.z) * 0.15,
      );
      playerFill.target.position.set(x + fakePlayer.forward.x * 6, y + 1, z + fakePlayer.forward.z * 6);
      playerFill.target.updateMatrixWorld();
      playerFill.intensity = (sky.tone?.playerKey ?? 1.2) * (1 + (surgeT > 0 ? 0.12 : 0) + (Number(v.surge) || 0) * 0.06);
      playerFill.color.setHex(sky.theme === "city" ? 0xffe4ee : sky.theme === "glacier" ? 0xeaf6ff : 0xe8f0ff);
    }
    if (sky) sky.update(step, camera);

    // ---- world animation + exact Blood entity sync -------------------------
    const hideObs = mode === 0;
    if (hideObs !== menuObstaclesHidden) {
      menuObstaclesHidden = hideObs;
      world.setObstaclesVisible(!hideObs);
    }
    world.update(step, nowMs, fakePlayer.pos);
    const drawH = cssH * renderer.getPixelRatio();
    const uScale = drawH / (2 * Math.tan(camera.fov * DEG2RAD * 0.5));
    world.syncBlood(snap, runTime, nowSec, uScale);

    // ---- rivals ------------------------------------------------------------
    const rivalsList = Array.isArray(v.rivals) ? v.rivals : null;
    const rKey = rivalsList
      ? rivalsList
          .slice(0, 5)
          .map((r) => `${r?.name || ""}:${String(r?.suit)}:${String(r?.accent)}:${String(r?.helmet)}:${String(r?.membrane)}`)
          .join(";")
      : "default";
    if (rKey !== rivalsKey) {
      rivalsKey = rKey;
      rivals.setRivals(rivalsList);
    }
    if (mode === 3) raceActive = true;
    else if (mode >= 0 && mode <= 4) raceActive = false;
    rivals.update(snap, step, nowSec, fakePlayer.pos, world.finishZ, raceActive, camera.position);

    // ---- ghost -------------------------------------------------------------
    ghost.update(!!v.ghostVisible, v.ghostPose, step, nowSec);

    // ---- avalanche visual --------------------------------------------------
    const avActive = snap[33] > 0.5 && mode !== 3 && mode !== 0 && mode !== 4 && mode !== 6;
    const gap = Number.isFinite(v.avalancheGap) ? v.avalancheGap : snap[32];
    const ride = Number.isFinite(v.avalancheRide) ? v.avalancheRide : snap[34];
    avalanche.update({ active: avActive, gap: Number.isFinite(gap) ? gap : 150, playerZ: z, ride: Number.isFinite(ride) ? ride : 0, time: world.time });
    const whiteoutTarget = avActive ? clamp(Math.max(Number.isFinite(ride) ? ride : 0, 1 - Math.max(0, gap) / 48) * 0.85, 0, 0.8) : 0;
    whiteout += (whiteoutTarget * (reduce ? 0.35 : 1) - whiteout) * Math.min(1, step * 4);

    // ---- particles / atmosphere -------------------------------------------
    speedLines.update(fakePlayer, step);
    const snowfallBase = mapMeta?.climate?.snowfall ?? 0.4;
    snowfall.update(camera, step, snowfallBase + (surgeT > 0 ? 0.18 : 0), mapMeta?.wind ?? 1);
    powder.update(fakePlayer, step);

    // ---- post-processing ---------------------------------------------------
    const tone = sky.tone;
    cueFlash = Math.max(0, cueFlash - step * 2.6);
    bloom.enabled = !lowPower;
    const surgeNow = clamp(Number(v.surge) || 0, 0, 1);
    const boostTNow = Number(v.boostT) || 0;
    bloom.strength = tone.bloom * (1 + (surgeT > 0 ? 0.22 : 0) + surgeNow * 0.1 + (boostTNow > 0 ? 0.08 : 0) + (mode === 3 ? 0.05 : 0));
    bloom.threshold = tone.bloomThreshold;
    gradePass.uniforms.tBloom.value = bloom.texture;
    gradePass.uniforms.uBloomStrength.value = bloom.enabled ? bloom.strength : 0;
    gradePass.uniforms.uExposure.value = tone.exposure;
    gradePass.uniforms.uVignette.value = tone.vignette * (1 + stall * 0.12 + (mode === 5 ? 0.25 : 0));
    gradePass.uniforms.uGrain.value = tone.grain;
    gradePass.uniforms.uAberration.value = tone.aberr * (1 + (surgeT > 0 ? 1.6 : 0) + surgeNow * 0.6 + (boostTNow > 0 ? 0.8 : 0) + (mode === 5 ? 2 : 0));
    gradePass.uniforms.uTime.value = nowSec;
    gradePass.uniforms.uWhiteout.value = whiteout;
    gradePass.uniforms.uFlash.value = cueFlash;
    const fxT = mode >= 1 && mode <= 4 ? speedToAmount(speed) : 0;
    const fxOn = fxT > 0.5 && !lowPower && !reduce && mode !== 5;
    speedBlurPass.enabled = fxOn;
    setFxSpeed(speedBlurPass, fxT * 0.58 + (surgeT > 0 ? 0.12 : 0) + surgeNow * 0.06 + (boostTNow > 0 ? 0.1 : 0));
    gradePass.uniforms.uSharpen.value = reduce ? 0.55 : 0.72;

    renderer.info.reset();
    composer.render();
    lastInfo.calls = renderer.info.render.calls;
    lastInfo.tris = renderer.info.render.triangles;
  }

  function renderInfo() {
    return { calls: lastInfo.calls, tris: lastInfo.tris };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try {
      if (world) world.dispose();
      if (sky) sky.dispose();
      rivals.dispose();
      speedLines.dispose?.();
      ghost.dispose();
      avalanche.dispose();
      if (playerModel) {
        scene.remove(playerModel);
        disposeFlyerModel(playerModel);
        playerModel = null;
      }
      // Dispose remaining scene objects (speed lines, snow, powder, shadows).
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          m.map?.dispose?.();
          m.dispose?.();
        }
      });
      composer.dispose?.();
      bloom.dispose?.();
      renderer.dispose();
    } catch {
      /* best-effort teardown */
    }
  }

  // Initial size + resolution.
  resize(cssW, cssH);

  return {
    setMap,
    update,
    resize,
    renderInfo,
    dispose,
    setAudioCue: triggerCue,
    projectPoint,
    // Optional inspection handles (non-contract, handy for probes/tests).
    get scene() { return scene; },
    get camera() { return camera; },
    get renderer() { return renderer; },
    get adaptive() { return adaptive; },
    get mapId() { return currentMapId; },
    get worldData() { return worldData; },
    get world() { return world; },
    get sky() { return sky; },
  };
}

export default createBloodRenderer;
