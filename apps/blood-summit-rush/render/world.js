// Blood Summit Rush render-layer world.
//
// Adapted from Summit Rush's procedural world: the terrain heightfield,
// triplanar scanned-rock/snow material, conifer/bare tree kit, rock & cliff
// formations, arches, spires, mountain tunnels, waterfalls, decorative
// updrafts, rope bridges, city river/roads/lamps/towers, seven landmark
// builders and ambient life are kept. Every difference serves the Blood port:
//
//   * ALL terrain queries (heightAt / centerX / slopeAt) route to the Blood
//     core's world_height / center_x for the active map id. Nothing here
//     mirrors or invents terrain math.
//   * Rings, obstacles (pillars / rotors / ice spires / city towers), hazard
//     zones, secrets and the landmark anchor are built and synced from the
//     Blood 768-float world_data / snapshot packet. No RNG ring/rotor/secret
//     generation, no collider list, no physics or ring-pass authority.
//   * Decorative props avoid the Blood flight corridor instead of pretending
//     to collide.
import * as THREE from "../vendor/three.module.js";
import {
  makeRockTexture, makeSnowTexture, normalFromTexture, photoTextureSource, rockPhoto,
  snowPhoto, icePhoto, loadSnowPhoto, loadIcePhoto,
} from "./textures.js";
import {
  createCC0Geometry, createCC0Material, cc0ModelInfo,
} from "./assets/models/cc0/index.js";
import { TERRAIN_CFG, TERRAIN_DEFAULTS } from "./maps.js";
import {
  makeFanDiscMaterial, makePylonGeometry,
  makeAvalancheFenceGeometry, makeCairnGeometry,
  makeWakeTexture,
  makeHoloMaterial, makeHoloBeamMaterial,
  makeSnowDevilGeometry, makeSnowDevilMaterial, makeShardGeometry, makeSeracGeometry, makeIceArchGeometry,
  makeRibcageGeometry, makeSpindriftMaterial,
} from "./world-fx.js";
import { createBlenderKit } from "./assets/kit.js";
import { createBiomeSignature } from "./biome.js";

export const COURSE = {
  startZ: 60,
  finishZ: -8600,
  terrainFromZ: 520,
  get terrainToZ() {
    return this.finishZ - 2400;
  },
  halfWidth: 1900,
};

// Base terrain palette. Each mountain overrides any of these colours through
// render/maps.js to give the valley its own light.
const DEFAULT_PALETTE = {
  snow: 0xf4f8ff,
  rock: 0x6d6357,
  darkRock: 0x4b443c,
  grass: 0x5c7040,
  forest: 0x3c5030,
  scree: 0x8a8172,
  ice: 0xcfe9f4,
};

// ---------------------------------------------------- Blood terrain provider
// The scene binds the active map's world_height / center_x here before a
// World or Sky is built. All module-level heightAt / centerX calls (terrain,
// trees, sky glitter, blob shadows, avalanche puffs) read this provider.
let terrainProvider = {
  mapId: -1,
  heightAt: () => 0,
  centerX: () => 0,
};

export function setTerrainProvider(provider) {
  terrainProvider = {
    mapId: provider?.mapId ?? -1,
    heightAt: typeof provider?.heightAt === "function" ? provider.heightAt : () => 0,
    centerX: typeof provider?.centerX === "function" ? provider.centerX : () => 0,
  };
}

export function activeMapId() {
  return terrainProvider.mapId;
}

export function centerX(z) {
  return terrainProvider.centerX(z);
}

export function heightAt(x, z) {
  return terrainProvider.heightAt(x, z);
}

export function slopeAt(x, z) {
  const e = 6;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}

// ---------------------------------------------------------------- noise

function hash2(ix, iz) {
  let h = ix * 374761393 + iz * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 100000) / 100000;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// Value noise in [0, 1].
function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function fbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += vnoise(x, z) * amp;
    norm += amp;
    x = x * 2.03 + 17.1;
    z = z * 2.03 + 9.7;
    amp *= 0.5;
  }
  return sum / norm; // [0, 1]
}

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------- shared scratch objects
// Everything the per-frame animation touches is preallocated here.

const DEBRIS_MAX = 16;
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _e1 = new THREE.Euler();
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q2 = new THREE.Quaternion();
const _v3 = new THREE.Vector3();
// Local beacon anchors on the Blender airship (nose, top, tail, gondola cabin;
// metres, nose −Z, origin at the envelope centre) — reused every frame.
const _AIRSHIP_LIGHTS = [[0, 0.5, -20.2], [0, 6.5, 0], [0, 0.9, 20.3], [0, -5.15, -2.4]];
const _AIRSHIP_SCALE = 1.0; // model is ~41.4 m long
// Two z-axis fan meshes face +Z (the chase camera) via a baked X rotation.
const _FAN_FACE_FLIP = Math.PI;
const _one = new THREE.Vector3(1, 1, 1);
const _ringRel = new THREE.Vector3();
const _rotorZ = new THREE.Vector3(0, 0, 1);
const _yAxis = new THREE.Vector3(0, 1, 0);

let cloudTexCache = null;

// Soft blotchy sprite for cloud shreds (procedural, deterministic).
function cloudTexture() {
  if (cloudTexCache) return cloudTexCache;
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < 9; i++) {
    const x = size * 0.5 + Math.sin(i * 2.1) * size * 0.2;
    const y = size * 0.5 + Math.cos(i * 1.7) * size * 0.12;
    const r = size * (0.16 + (i % 3) * 0.055);
    const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, "rgba(255,255,255,0.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  cloudTexCache = new THREE.CanvasTexture(canvas);
  cloudTexCache.colorSpace = THREE.SRGBColorSpace;
  return cloudTexCache;
}

// ------------------------------------------------------------ world

// Merge transformed geometries into one vertex-colored geometry so a whole
// tree (trunk + canopy layers) renders as a single instanced draw call.
// Detail textures are baked once and shared across every mountain rebuild.
let _rockTex = null;
let _rockNormal = null;
let _snowTex = null;
let _snowNormal = null;
let _iceTex = null;
let _iceNormal = null;
// Shared uniform flags so the terrain shader can switch between the CC0
// scanned maps and the procedural fallback without rebuilding the material.
const SNOW_NORMAL_ON = { value: 0 };
const ICE_MAP_ON = { value: 0 };

function rockTexture() {
  if (!_rockTex) {
    const p = rockPhoto();
    _rockTex = p?.map ? photoTextureSource(p.map) : makeRockTexture();
  }
  return _rockTex;
}
function snowTexture() {
  if (!_snowTex) {
    const p = snowPhoto();
    _snowTex = p?.map ? photoTextureSource(p.map, { repeat: 1 }) : makeSnowTexture();
  }
  return _snowTex;
}
// Surface relief for the stone: the scan's real normal map once it has
// loaded, otherwise derived from the procedural texture.
function rockNormalTexture() {
  if (!_rockNormal) {
    const p = rockPhoto();
    _rockNormal = p?.normal ? photoTextureSource(p.normal, { srgb: false }) : normalFromTexture(rockTexture(), 2.2);
  }
  return _rockNormal;
}
function snowNormalTexture() {
  if (!_snowNormal) {
    const p = snowPhoto();
    _snowNormal = p?.normal
      ? photoTextureSource(p.normal, { srgb: false, repeat: 1 })
      : normalFromTexture(snowTexture(), 1.8);
  }
  return _snowNormal;
}
function flatCanvas(r, g, b) {
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  const ctx = c.getContext("2d");
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, 2, 2);
  return c;
}
function iceTexture() {
  if (!_iceTex) {
    const p = icePhoto();
    if (p?.map) {
      _iceTex = photoTextureSource(p.map, { repeat: 1 });
    } else {
      _iceTex = new THREE.CanvasTexture(flatCanvas(150, 195, 225));
      _iceTex.wrapS = _iceTex.wrapT = THREE.RepeatWrapping;
      _iceTex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  return _iceTex;
}
function iceNormalTexture() {
  if (!_iceNormal) {
    const p = icePhoto();
    if (p?.normal) {
      _iceNormal = photoTextureSource(p.normal, { srgb: false, repeat: 1 });
    } else {
      _iceNormal = new THREE.CanvasTexture(flatCanvas(128, 128, 255));
      _iceNormal.wrapS = _iceNormal.wrapT = THREE.RepeatWrapping;
      _iceNormal.colorSpace = THREE.NoColorSpace;
    }
  }
  return _iceNormal;
}

// Swap the scanned snow pair into the live scene once it loads. Shared texture
// objects are mutated in place so every terrain material (uniforms + maps)
// sees the CC0 data without a rebuild; if the files are missing the procedural
// snow texture and analytic sastrugi normal stay active.
export function applySnowPhoto(p = snowPhoto()) {
  if (!p?.map || !p?.normal) return false;
  if (_snowTex) {
    _snowTex.image = p.map.image;
    _snowTex.anisotropy = 8;
    _snowTex.needsUpdate = true;
  } else {
    _snowTex = photoTextureSource(p.map, { repeat: 1 });
  }
  if (_snowNormal) {
    _snowNormal.image = p.normal.image;
    _snowNormal.anisotropy = 8;
    _snowNormal.needsUpdate = true;
  } else {
    _snowNormal = photoTextureSource(p.normal, { srgb: false, repeat: 1 });
  }
  SNOW_NORMAL_ON.value = 1;
  return true;
}

export function applyIcePhoto(p = icePhoto()) {
  if (!p?.map || !p?.normal) return false;
  if (_iceTex) {
    _iceTex.image = p.map.image;
    _iceTex.anisotropy = 8;
    _iceTex.needsUpdate = true;
  } else {
    _iceTex = photoTextureSource(p.map, { repeat: 1 });
  }
  if (_iceNormal) {
    _iceNormal.image = p.normal.image;
    _iceNormal.anisotropy = 8;
    _iceNormal.needsUpdate = true;
  } else {
    _iceNormal = photoTextureSource(p.normal, { srgb: false, repeat: 1 });
  }
  ICE_MAP_ON.value = 1;
  return true;
}

// Start the CC0 surface loads alongside the existing rock scan; tests / scene
// do not need to await these because apply*Photo swaps live references.
if (typeof window !== "undefined") {
  loadSnowPhoto().then((p) => { if (p) applySnowPhoto(p); });
  loadIcePhoto().then((p) => { if (p) applyIcePhoto(p); });
}

// Swap the scanned rock into the live scene once the background download
// finishes. Every material shares these two texture objects (including the
// terrain shader's uniforms), so replacing the image is enough - no world
// rebuild, no extra draw calls.
export function applyRockPhoto(p = rockPhoto()) {
  if (!p?.map || !p?.normal) return false;
  if (_rockTex) {
    _rockTex.image = p.map;
    _rockTex.needsUpdate = true;
  } else {
    _rockTex = photoTextureSource(p.map);
  }
  if (_rockNormal) {
    _rockNormal.image = p.normal;
    _rockNormal.needsUpdate = true;
  } else {
    _rockNormal = photoTextureSource(p.normal, { srgb: false });
  }
  return true;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

// Soft dark blob used to ground props on the terrain.
let _shadowTex = null;
function shadowTexture() {
  if (_shadowTex) return _shadowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(0.55, "rgba(0,0,0,0.3)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _shadowTex = new THREE.CanvasTexture(c);
  return _shadowTex;
}

// Soft radial glow for gate halos.
let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0.9)");
  g.addColorStop(0.25, "rgba(255,255,255,0.35)");
  g.addColorStop(0.6, "rgba(255,255,255,0.08)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}

// Terrain material: MeshStandardMaterial patched with a per-pixel snow/rock
// surface model. Rock vs snow is decided from world normal (slope), curvature
// (convex lips keep snow, concave gullies strip), wind-aspect drift noise,
// altitude snowiness and warped horizontal strata bands. Snow gets a single
// top-down detail tap plus procedural drift micro-normal and a subtle sun
// glint; rock gets two neutral detail taps + one normal-map tap on its
// projected face. Pure snow skips the rock branch entirely.
function makeTerrainMaterial(opts = {}) {
  const palette = opts.palette || {};
  const climate = opts.climate || {};
  const theme = opts.theme || "alpine";
  const themeId = theme === "city" ? 1 : theme === "glacier" ? 2 : 0;
  const sun = opts.sunDir || new THREE.Vector3(-0.4, 0.2, -0.9).normalize();
  const sunColor = opts.sunColor || new THREE.Color(0xffd9b0);
  const wind = climate.windDir || TERRAIN_DEFAULTS.windDir;
  const windV = new THREE.Vector2(wind[0], wind[1]);
  if (windV.lengthSq() < 1e-5) windV.set(1, 0.35);
  windV.normalize();
  const col = (hex, fallback) => new THREE.Color(hex ?? fallback);

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const uniforms = {
    uRock: { value: rockTexture() },
    uRockN: { value: rockNormalTexture() },
    uSnow: { value: snowTexture() },
    uSnowN: { value: snowNormalTexture() },
    uSnowNOn: SNOW_NORMAL_ON,
    uIce: { value: iceTexture() },
    uIceN: { value: iceNormalTexture() },
    uIceOn: ICE_MAP_ON,
    uSnowColor: { value: col(palette.snow, 0xf4f8ff) },
    uRockColor: { value: col(palette.rock, 0x6d6357) },
    uDarkRockColor: { value: col(palette.darkRock, 0x4b443c) },
    uScreeColor: { value: col(palette.scree, 0x8a8172) },
    uIceColor: { value: col(palette.ice, 0xcfe9f4) },
    uGroundA: { value: col(palette.ground, palette.scree ?? 0x8a8172) },
    uGroundB: { value: col(palette.scree, 0x8a8172) },
    uGroundC: { value: col(theme === "city" ? palette.darkRock : palette.grass, 0x5c7040) },
    uSnowline: { value: opts.snowline ?? 1000 },
    uTreeline: { value: opts.treeline ?? 1100 },
    uSnowFloor: { value: climate.snowFloor ?? TERRAIN_DEFAULTS.snowFloor },
    uRockLo: { value: climate.rockLo ?? TERRAIN_DEFAULTS.rockLo },
    uRockHi: { value: climate.rockHi ?? TERRAIN_DEFAULTS.rockHi },
    uStrataFreq: { value: climate.strataFreq ?? TERRAIN_DEFAULTS.strataFreq },
    uStrataStrength: { value: climate.strataStrength ?? TERRAIN_DEFAULTS.strataStrength },
    uGrassAmt: { value: climate.grassAmt ?? (themeId === 0 ? 0.7 : themeId === 1 ? 0.0 : 0.25) },
    uTheme: { value: themeId },
    uWindDir: { value: windV },
    uSunDir: { value: sun.clone().normalize() },
    uSunColor: { value: sunColor.clone() },
    uTime: { value: 0 },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    mat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aCurv;
attribute float aSnow;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vCurv;
varying float vSnow;`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vCurv = aCurv;
vSnow = aSnow;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vCurv;
varying float vSnow;
uniform sampler2D uRock;
uniform sampler2D uRockN;
uniform sampler2D uSnow;
uniform sampler2D uSnowN;
uniform float uSnowNOn;
uniform sampler2D uIce;
uniform sampler2D uIceN;
uniform float uIceOn;
uniform vec3 uSnowColor;
uniform vec3 uRockColor;
uniform vec3 uDarkRockColor;
uniform vec3 uScreeColor;
uniform vec3 uIceColor;
uniform vec3 uGroundA;
uniform vec3 uGroundB;
uniform vec3 uGroundC;
uniform vec3 uWindDir;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSnowline;
uniform float uTreeline;
uniform float uSnowFloor;
uniform float uRockLo;
uniform float uRockHi;
uniform float uStrataFreq;
uniform float uStrataStrength;
uniform float uGrassAmt;
uniform float uTheme;
uniform float uTime;

float thash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float tnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = thash(i);
  float b = thash(i + vec2(1.0, 0.0));
  float c = thash(i + vec2(0.0, 1.0));
  float d = thash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float tfbm(vec2 p) {
  return tnoise(p) * 0.64 + tnoise(p * 2.03 + 17.1) * 0.36;
}
vec3 tnoiseGrad(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = thash(i);
  float b = thash(i + vec2(1.0, 0.0));
  float c = thash(i + vec2(0.0, 1.0));
  float d = thash(i + vec2(1.0, 1.0));
  float k1 = b - a;
  float k2 = c - a;
  float k3 = a - b - c + d;
  float h = a + k1 * u.x + k2 * u.y + k3 * u.x * u.y;
  return vec3(h, (k1 + k3 * u.y) * du.x, (k2 + k3 * u.x) * du.y);
}
float gSnowAmt;
float gRockFace;
float gRockProj;
float gStrata;
float gIceAmt;
float gIceProj;
vec3 gRockN;
vec3 gIceN;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 tBake = diffuseColor.rgb;
{
  vec3 wp = vWorldPos;
  vec3 wn = normalize(vWorldNormal);
  float dist = length(wp - cameraPosition);
  float fade = 1.0 - smoothstep(2600.0, 6200.0, dist);
  gIceAmt = 0.0;
  gIceProj = 0.0;
  gIceN = vec3(0.0, 0.0, 1.0);
  if (fade > 0.002) {
    float noiseLo = tfbm(wp.xz * 0.006 + vec2(wp.y * 0.005, wp.y * 0.007) + vec2(1.3, 4.1));
    float noiseMid = tfbm(wp.xz * 0.022 + vec2(wp.y * 0.019, wp.y * 0.017) + vec2(7.3, 2.1));
    float noiseHi = tfbm(wp.xz * 0.11 + vec2(wp.y * 0.095, wp.y * 0.085) + vec2(1.7, 9.4));
    float slope = 1.0 - clamp(wn.y, 0.0, 1.0);
    vec2 wind = normalize(uWindDir.xy);
    float aspect = dot(normalize(vec2(wn.x, wn.z) + vec2(1e-4, 1e-4)), wind);
    float altSnow = clamp(vSnow, 0.0, 1.0);
    vec2 wuv = vec2(dot(wp.xz, wind), dot(wp.xz, vec2(-wind.y, wind.x)));
    float drift = tfbm(wuv * vec2(0.012, 0.036) + wp.y * 0.028 + vec2(2.3, 5.1));
    // Warped horizontal strata (only visibly drives rock faces).
    float strataWarp = tfbm(vec2((wp.x + wp.z) * 0.0045, wp.y * 0.012));
    float strata = 0.5 + 0.5 * sin(wp.y * uStrataFreq * 6.2831 + strataWarp * 7.5 + noiseMid * 2.6);
    // Slope exposure: convex lips keep snow, concave gullies strip it,
    // windward faces shed, leeward faces hold.
    float steep = slope - vCurv * 0.085 + (noiseMid - 0.5) * 0.12 - aspect * 0.05 * (1.0 - altSnow * 0.55);
    steep -= (altSnow - 0.5) * 0.24;
    // Stratified ledges catch a thin snow lip on otherwise steep faces.
    float ledge = smoothstep(0.72, 0.95, strata) * smoothstep(0.36, 0.82, slope) * (0.35 + 0.65 * noiseMid);
    steep -= ledge * 0.006 * uStrataStrength;
    float rockFace = smoothstep(uRockLo, uRockHi, steep + (drift - 0.5) * 0.07);
    // Low-altitude snow cover: up high all gentle ground is white; lower down
    // snow breaks into patches over ground/dust/rock.
    float patchN = tfbm(wp.xz * 0.013 + vec2(wp.y * 0.011, wp.y * 0.009) + vec2(3.1, 8.7));
    float lowT = clamp(1.0 - altSnow, 0.0, 1.0) * clamp(1.0 - uSnowFloor, 0.0, 1.0);
    float thr = 1.0 - 2.0 * uSnowFloor;
    float patchSnow = smoothstep(thr, thr + 0.42, patchN);
    float snowCover = mix(1.0, patchSnow, lowT);
    float snowAmt = (1.0 - rockFace) * snowCover;
    gSnowAmt = clamp(snowAmt, 0.0, 1.0);
    gRockFace = clamp(rockFace, 0.0, 1.0);
    gStrata = strata;
    gRockN = vec3(0.0, 0.0, 1.0);
    gRockProj = 0.0;

    // --- snow albedo: one top-down detail tap -----------------------------
    vec3 snowCol = uSnowColor;
    if (gSnowAmt > 0.002) {
      float sn = texture2D(uSnow, wp.xz * 0.085 + vec2(wp.y * 0.06, wp.y * 0.045)).r;
      snowCol *= 0.87 + sn * 0.22;
      snowCol *= 0.97 + drift * 0.08;
      if (uTheme > 1.5) {
        // polar blue-ice crevasse streaks through the snowfield
        float cnA = tfbm(wuv * vec2(0.014, 0.05) + vec2(3.1, 7.7));
        float vein = pow(1.0 - abs(cnA - 0.5) * 6.0, 3.0);
        float poolN = smoothstep(0.58, 0.85, tfbm(wp.xz * 0.011 + vec2(8.3, 1.9)));
        float iceMix = clamp(vein * 0.5 + poolN * 0.35, 0.0, 0.62);
        vec3 iceTarget = mix(uIceColor, uSnowColor, 0.25);
        if (uIceOn > 0.5) {
          // CC0 glacier ice (ambientCG Ice003): triplanar diffuse + normal.
          vec3 ian = abs(wn);
          vec2 iuv;
          float ipj;
          if (ian.y > ian.x && ian.y > ian.z) {
            iuv = wp.xz; ipj = 0.0;
          } else if (ian.x > ian.z) {
            iuv = vec2(wp.z, wp.y); ipj = 1.0;
          } else {
            iuv = vec2(wp.x, wp.y); ipj = 2.0;
          }
          vec3 iceS = texture2D(uIce, iuv * 0.042).rgb;
          vec3 iceN = texture2D(uIceN, iuv * 0.075 + vec2(0.13, 0.41)).xyz * 2.0 - 1.0;
          // White-balance the blue scan around its mean so the palette's ice
          // colour still owns the hue while fractures/facets add detail.
          vec3 iceDet = clamp(iceS * vec3(5.6, 2.55, 2.1), vec3(0.35), vec3(1.65));
          iceTarget = uIceColor * iceDet * 0.94;
          iceMix = clamp(iceMix * 1.25 + 0.07, 0.0, 0.82);
          gIceAmt = iceMix;
          gIceProj = ipj;
          gIceN = iceN;
        }
        snowCol = mix(snowCol, iceTarget, iceMix);
      }
    }

    // --- rock / exposed ground albedo -------------------------------------
    vec3 rockCol = uScreeColor * (0.72 + noiseHi * 0.32);
    if (gRockFace > 0.02) {
      vec3 an = abs(wn);
      vec2 ruv;
      if (an.y > an.x && an.y > an.z) {
        ruv = wp.xz;
        gRockProj = 0.0;
      } else if (an.x > an.z) {
        ruv = vec2(wp.z, wp.y);
        gRockProj = 1.0;
      } else {
        ruv = vec2(wp.x, wp.y);
        gRockProj = 2.0;
      }
      float r1 = texture2D(uRock, ruv * 0.032).r;
      float r2 = texture2D(uRock, ruv * 0.115 + vec2(0.37, 0.61)).r;
      float rdet = r1 * 0.55 + r2 * 0.45;
      vec3 rn = texture2D(uRockN, ruv * 0.055 + vec2(0.13, 0.27)).xyz * 2.0 - 1.0;
      gRockN = rn;
      float band = smoothstep(0.28, 0.8, strata);
      // Keep strata readable but low-contrast: strong zebra banding made
      // steep walls look like corduroy under the low sun.
      rockCol = mix(uDarkRockColor, uRockColor, 0.86 + band * 0.14);
      rockCol = mix(rockCol, uScreeColor, smoothstep(0.58, 0.9, strata) * 0.08 * (0.5 + 0.5 * uStrataStrength));
      rockCol *= 0.68 + rdet * 0.8;
      rockCol *= 0.98 + (1.0 - strata) * 0.04;
      if (uTheme > 1.5) {
        float crack = pow(1.0 - abs(tfbm(wp.xz * 0.011 + wp.y * 0.02) - 0.5) * 5.0, 3.0);
        float iceCrack = clamp(crack * 0.55 + 0.08, 0.0, 0.7);
        vec3 frostTarget = uIceColor;
        if (uIceOn > 0.5) {
          vec3 iceS = texture2D(uIce, ruv * 0.07 + vec2(0.21, 0.37)).rgb;
          frostTarget = uIceColor * clamp(iceS * vec3(5.6, 2.55, 2.1), vec3(0.35), vec3(1.65)) * 0.94;
          gIceN = texture2D(uIceN, ruv * 0.06 + vec2(0.29, 0.17)).xyz * 2.0 - 1.0;
          gIceProj = gRockProj;
          gIceAmt = max(gIceAmt, iceCrack * 0.6);
        }
        rockCol = mix(rockCol, frostTarget, iceCrack);
      }
      float layer = 0.5 + 0.5 * sin(wp.y * uStrataFreq * 6.2831 + strataWarp * 7.5 + noiseMid * 2.6 + 1.7);
      rockCol *= 0.99 + smoothstep(0.55, 0.85, layer) * 0.02;
    }
    vec3 groundCol = mix(uGroundA, uGroundB, smoothstep(0.25, 0.75, noiseMid));
    float grassMask = (1.0 - smoothstep(uTreeline - 180.0, uTreeline + 120.0, wp.y)) * uGrassAmt;
    groundCol = mix(groundCol, uGroundC, smoothstep(0.35, 0.72, noiseLo) * grassMask);
    groundCol *= 0.78 + noiseHi * 0.34;
    vec3 baseSurf = mix(groundCol, rockCol, smoothstep(0.22, 0.78, gRockFace));
    vec3 albedo = mix(baseSurf, snowCol, gSnowAmt);
    diffuseColor.rgb = albedo * clamp(tBake, vec3(0.25), vec3(1.35));
  } else {
    gSnowAmt = 0.0;
    gRockFace = 0.0;
    gIceAmt = 0.0;
    diffuseColor.rgb *= vec3(1.03, 1.05, 1.08);
  }
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = mix(mix(0.95, 0.6, gSnowAmt), 0.28, clamp(gIceAmt, 0.0, 1.0));`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{
  vec3 wp = vWorldPos;
  vec3 wn = normalize(vWorldNormal);
  float fade = 1.0 - smoothstep(600.0, 2100.0, length(wp - cameraPosition));
  if (fade > 0.002 && (gSnowAmt > 0.02 || gRockFace > 0.02)) {
    vec2 wind = normalize(uWindDir.xy);
    vec3 wn2 = wn;
    if (gSnowAmt > 0.02) {
      vec2 suv = vec2(dot(wp.xz, wind), dot(wp.xz, vec2(-wind.y, wind.x)));
      if (uSnowNOn > 0.5) {
        // CC0 snow grain / sastrugi normal, sampled in the wind-aligned frame.
        vec3 sn = texture2D(uSnowN, suv * 0.11).xyz * 2.0 - 1.0;
        wn2 += (vec3(wind.x, 0.0, wind.y) * sn.x + vec3(-wind.y, 0.0, wind.x) * sn.y) * 0.16 * gSnowAmt * fade;
      } else {
        // wind-drift sastrugi micro-normal (2 noise evals, analytic gradient)
        vec3 g1 = tnoiseGrad(suv * vec2(0.06, 0.19));
        vec3 g2 = tnoiseGrad(suv * vec2(0.15, 0.42) + vec2(5.3, 1.9));
        vec2 sg = g1.yz * 0.65 + g2.yz * 0.35 * 2.2;
        wn2 += (vec3(wind.x, 0.0, wind.y) * sg.x * 0.0015 + vec3(-wind.y, 0.0, wind.x) * sg.y * 0.002) * gSnowAmt * fade;
      }
    }
    if (gRockFace > 0.02) {
      vec3 rn = gRockN;
      float rs = 0.12 * gRockFace * (1.0 - gSnowAmt) * fade;
      if (gRockProj < 0.5) {
        wn2 += vec3(rn.x, 0.0, -rn.y) * rs;
      } else if (gRockProj < 1.5) {
        wn2 += vec3(0.0, rn.y, rn.x) * rs;
      } else {
        wn2 += vec3(rn.x, rn.y, 0.0) * rs;
      }
    }
    if (uIceOn > 0.5 && gIceAmt > 0.02) {
      vec3 inrm = gIceN;
      float is = 0.16 * gIceAmt * fade;
      if (gIceProj < 0.5) {
        wn2 += vec3(inrm.x, 0.0, -inrm.y) * is;
      } else if (gIceProj < 1.5) {
        wn2 += vec3(0.0, inrm.y, inrm.x) * is;
      } else {
        wn2 += vec3(inrm.x, inrm.y, 0.0) * is;
      }
    }
    vec3 nView = normalize((viewMatrix * vec4(normalize(wn2), 0.0)).xyz);
    normal = normalize(mix(normal, nView, fade * 0.85));
  }
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
  float gDist = length(vWorldPos - cameraPosition);
  if (gSnowAmt > 0.02 && gDist < 1500.0) {
    vec3 wn = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(uSunDir + V);
    float ndh = max(dot(wn, H), 0.0);
    float spec = pow(ndh, 36.0);
    vec2 cell = floor(vWorldPos.xz * 2.2 + vWorldPos.y * 1.7);
    float s1 = thash(cell);
    float s2 = thash(cell * 1.37 + vec2(31.7, 11.3));
    float tw = 0.45 + 0.55 * sin(uTime * 2.6 + s1 * 43.0 + s2 * 19.0);
    float sparkle = smoothstep(0.82, 0.995, s2 * 0.62 + s1 * 0.38) * tw;
    float nearFade = 1.0 - smoothstep(650.0, 1500.0, gDist);
    totalEmissiveRadiance += uSunColor * (spec * 0.16 + sparkle * (0.1 + spec * 0.9)) * gSnowAmt * nearFade;
  }
}`,
      );
  };
  mat.customProgramCacheKey = () => "terrain-surface-v6";
  mat.userData.terrainUniforms = uniforms;
  return mat;
}

function mergeColored(parts) {
  const positions = [];
  const normals = [];
  const colors = [];
  for (const part of parts) {
    const src = part.geo;
    const g = src.index ? src.toNonIndexed() : src;
    if (part.y) g.translate(0, part.y, 0);
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const c = new THREE.Color(part.color);
    for (let i = 0; i < p.length; i += 3) {
      positions.push(p[i], p[i + 1], p[i + 2]);
      normals.push(n[i], n[i + 1], n[i + 2]);
      colors.push(c.r, c.g, c.b);
    }
    if (g !== src) g.dispose();
    src.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

// Brighten palette colours used as vertex albedo on props: palette entries
// are tuned for the custom terrain/sky shaders, while vertex-lit PBR surfaces
// need a little more linear luminance to read as sunlit rock instead of soot.
function liftColor(c, k = 1.8) {
  const col = c && c.isColor ? c.clone() : new THREE.Color(c);
  col.r *= k; col.g *= k; col.b *= k;
  return col;
}

// ------------------------------------------------- carved cliff forms
// Rock forms that stand proud of the height field. Each is one merged,
// vertex-coloured geometry with a cheap baked AO gradient (dark bases and
// undersides, bright sky-facing tops), so instancing them stays cheap.

function bakeCliffAO(geo, baseColor = 0xc9c0b2) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const existing = geo.attributes.color;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(1e-3, maxY - minY);
  const base = new THREE.Color(baseColor);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - minY) / span;
    const ny = nrm ? nrm.getY(i) : 1;
    const upward = Math.max(0, ny);
    const downward = Math.max(0, -ny);
    // Height gradient + sky exposure + crevice/underside occlusion.
    let ao = 0.42 + 0.58 * THREE.MathUtils.smoothstep(t, 0, 0.8);
    ao *= 0.7 + 0.3 * upward;
    ao *= 1 - downward * 0.3;
    if (existing) {
      colors[i * 3] = existing.getX(i) * ao;
      colors[i * 3 + 1] = existing.getY(i) * ao;
      colors[i * 3 + 2] = existing.getZ(i) * ao;
    } else {
      colors[i * 3] = base.r * ao;
      colors[i * 3 + 1] = base.g * ao;
      colors[i * 3 + 2] = base.b * ao;
    }
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

// Mushroom-capped slab: narrow root, flared lip - reads as an overhang.
function makeOverhangGeometry() {
  const geo = new THREE.CylinderGeometry(1.35, 0.72, 1.5, 9, 4);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = (v.y + 0.75) / 1.5;
    const flare = 0.7 + t * 0.55;
    const n = fbm(v.x * 1.6 + 3.1, v.z * 1.9 + v.y * 1.3 + 7.4, 3) - 0.5;
    const wobble = 1 + n * 0.5;
    v.x *= flare * wobble;
    v.z *= flare * wobble;
    v.y += (fbm(v.x * 2.7 + 1.2, v.z * 2.7 + 5.6, 2) - 0.5) * 0.18;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return bakeCliffAO(geo);
}

// Thin shelf that juts from a wall face.
function makeLedgeGeometry() {
  const geo = new THREE.CylinderGeometry(1.2, 0.8, 0.34, 10, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm(v.x * 2.2 + 9.4, v.z * 2.6 + v.y * 1.7 + 4.8, 3) - 0.5;
    v.x *= 1 + n * 0.4;
    v.z *= 1 + n * 0.4;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return bakeCliffAO(geo, 0xd2cabc);
}

// Stacked stone column with a cap rock - a hoodoo.
function makeHoodooGeometry() {
  const geo = mergeColored([
    { geo: new THREE.CylinderGeometry(0.85, 1.25, 1.3, 7), color: 0x8e8477, y: 0.65 },
    { geo: new THREE.CylinderGeometry(0.6, 0.82, 1.5, 7), color: 0x9c9284, y: 1.85 },
    { geo: new THREE.CylinderGeometry(0.92, 0.66, 0.5, 8), color: 0xb0a695, y: 2.8 },
  ]);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm(v.x * 1.4 + 8.2, v.y * 2.1 + v.z * 1.1 + 2.7, 3) - 0.5;
    v.x *= 1 + n * 0.34;
    v.z *= 1 + n * 0.34;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return bakeCliffAO(geo);
}

// Layered strata outcrop: stacked hexagonal rock shelves with alternating
// palette colours and baked AO, so cliff bands read as stratified rock rather
// than smooth blobs. Instanced with a separate snow-cap mesh on top.
function makeStrataGeometry(palette) {
  const rock = liftColor(palette.rock, 2.2);
  const dark = liftColor(palette.darkRock, 2.8);
  const scree = liftColor(palette.scree || palette.grass || palette.rock, 1.65);
  const parts = [];
  const layers = [
    { y: 0.0, h: 0.34, rt: 0.98, rb: 1.1, c: dark.clone().lerp(rock, 0.25), rot: 0.0 },
    { y: 0.26, h: 0.3, rt: 0.82, rb: 1.02, c: rock.clone(), rot: 0.42 },
    { y: 0.5, h: 0.26, rt: 0.68, rb: 0.86, c: dark.clone().lerp(scree, 0.45), rot: 0.83 },
    { y: 0.7, h: 0.28, rt: 0.42, rb: 0.7, c: rock.clone().lerp(scree, 0.3), rot: 1.26 },
  ];
  for (const L of layers) {
    const g = new THREE.CylinderGeometry(L.rt, L.rb, L.h, 6, 1, true);
    g.rotateY(L.rot);
    parts.push({ geo: g, color: L.c.getHex(), y: L.y + L.h / 2 });
  }
  const geo = mergeColored(parts);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm(v.x * 1.9 + 4.3, v.z * 1.9 + v.y * 2.2 + 7.1, 3) - 0.5;
    const k = 1 + n * 0.22;
    pos.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  geo.computeVertexNormals();
  return bakeCliffAO(geo);
}

// Snow cap for the strata outcrops: a soft flattened snow dome that sits on
// the rock top with a small lip overhanging the upper shelf.
function makeSnowCapGeometry(snowHex) {
  const snow = new THREE.Color(snowHex || 0xf2f6fc);
  const parts = [
    { geo: new THREE.CylinderGeometry(0.56, 0.86, 0.14, 7, 1, false), color: snow.clone().multiplyScalar(0.94).getHex(), y: 0.05 },
    { geo: new THREE.ConeGeometry(0.5, 0.24, 7, 1, false), color: snow.getHex(), y: 0.22 },
  ];
  const geo = mergeColored(parts);
  geo.computeVertexNormals();
  return geo;
}

// Faceted 3D crystal prism (shaft + pointed tip) with a base→tip colour
// gradient. Built from open-ended cylinders/cones so the triangle count stays
// low; flatShading gives crisp crystal facets.
function makeCrystalGeometry(rad, h, sides, baseCol, midCol, tipCol, tipFrac = 0.36) {
  const shaftH = h * (1 - tipFrac);
  const shaft = new THREE.CylinderGeometry(rad * 0.78, rad, shaftH, sides, 1, true);
  shaft.translate(0, shaftH / 2, 0);
  const tip = new THREE.ConeGeometry(rad * 0.78, h * tipFrac, sides, 1, true);
  tip.translate(0, shaftH + (h * tipFrac) / 2, 0);
  const cBase = new THREE.Color(baseCol);
  const cMid = new THREE.Color(midCol);
  const cTip = new THREE.Color(tipCol);
  const positions = [];
  const colors = [];
  const push = (g) => {
    const gg = g.index ? g.toNonIndexed() : g;
    const p = gg.attributes.position.array;
    const c = new THREE.Color();
    for (let i = 0; i < p.length; i += 3) {
      positions.push(p[i], p[i + 1], p[i + 2]);
      const t = THREE.MathUtils.clamp(p[i + 1] / h, 0, 1);
      if (t < 0.55) c.copy(cBase).lerp(cMid, t / 0.55);
      else c.copy(cMid).lerp(cTip, (t - 0.55) / 0.45);
      colors.push(c.r, c.g, c.b);
    }
    if (gg !== g) gg.dispose();
    g.dispose();
  };
  push(shaft);
  push(tip);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// One natural ice-shard cluster: a main faceted prism plus leaning satellites.
// Unit height ≈ 7.6; base at y=0. Vertex-coloured for crisp blue crystal read.
function makeIceClusterGeometry(palette) {
  const ice = liftColor(palette.ice, 1.22);
  const rock = liftColor(palette.rock, 1.4);
  const white = new THREE.Color(palette.snow);
  const base = rock.clone().lerp(ice, 0.55);
  const mid = ice.clone();
  const tip = white.clone().lerp(ice, 0.25);
  const parts = [];
  const add = (geo, { x = 0, y = 0, z = 0, rx = 0, rz = 0, ry = 0 } = {}) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (geo.index) geo.dispose();
    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(mat);
    parts.push(g);
  };
  add(makeCrystalGeometry(1.0, 7.6, 6, base, mid, tip, 0.34));
  add(makeCrystalGeometry(0.56, 4.6, 5, base, mid, tip, 0.4), { x: 1.15, y: -0.1, z: 0.35, rz: -0.34, ry: 0.5 });
  add(makeCrystalGeometry(0.48, 3.8, 5, base, mid, tip, 0.42), { x: -1.05, y: -0.15, z: -0.45, rz: 0.38, rx: 0.12, ry: 1.1 });
  add(makeCrystalGeometry(0.34, 2.6, 5, base, mid, tip, 0.45), { x: 0.15, y: -0.2, z: 1.0, rx: 0.42, ry: 0.3 });
  let total = 0;
  for (const g of parts) total += g.attributes.position.count;
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  let o = 0;
  for (const g of parts) {
    positions.set(g.attributes.position.array, o);
    colors.set(g.attributes.color.array, o);
    o += g.attributes.position.array.length;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// Unit-height stratified rock pillar (height 1, base radius 1, top radius
// ~0.3) with baked palette strata colours, snow cap and AO. Used for every
// Blood pillar obstacle; instanced, one draw call.
function makePillarGeometry(palette = {}) {
  const rock = liftColor(palette.rock ?? 0x6d6357, 2.2);
  const dark = liftColor(palette.darkRock ?? 0x4b443c, 2.8);
  const scree = liftColor(palette.scree ?? 0x8a8172, 1.65);
  const snow = new THREE.Color(palette.snow ?? 0xf4f8ff);
  const parts = [
    { geo: new THREE.CylinderGeometry(0.86, 1.02, 0.3, 7, 1, true), color: dark.clone().lerp(rock, 0.35).getHex(), y: 0.15 },
    { geo: new THREE.CylinderGeometry(0.7, 0.88, 0.28, 7, 1, true), color: rock.clone().getHex(), y: 0.42 },
    { geo: new THREE.CylinderGeometry(0.52, 0.72, 0.24, 7, 1, true), color: dark.clone().lerp(scree, 0.4).getHex(), y: 0.66 },
    { geo: new THREE.CylinderGeometry(0.34, 0.54, 0.18, 7, 1, true), color: rock.clone().lerp(scree, 0.25).getHex(), y: 0.85 },
    { geo: new THREE.CylinderGeometry(0.3, 0.36, 0.04, 7, 1, false), color: snow.clone().multiplyScalar(0.94).getHex(), y: 0.955 },
    { geo: new THREE.ConeGeometry(0.3, 0.11, 7, 1, false), color: snow.getHex(), y: 1.0 },
  ];
  // rotate each shelf slightly for chipped strata edges
  for (let i = 0; i < parts.length; i++) parts[i].geo.rotateY(i * 0.37);
  const geo = mergeColored(parts);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const taper = 1 - Math.min(1, v.y) * 0.5;
    const n = fbm(v.x * 5.1 + 3.1, v.y * 4.4 + v.z * 5.3 + 8.4, 3) - 0.5;
    const n2 = fbm(v.z * 9.3 + 1.7, v.y * 6.9 + 2.2, 2) - 0.5;
    const wob = 1 + (n * 0.32 + n2 * 0.12) * taper;
    pos.setXYZ(i, v.x * wob, v.y, v.z * wob);
  }
  geo.computeVertexNormals();
  return geo;
}

// Glass curtain wall material drawn in metres (3.8 m floors, 2.3 m bays) for
// both Blood city towers and decorative Glassfall skyline blocks.
function makeCurtainWallMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.42,
    metalness: 0.38,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vTowerPos;
varying vec3 vTowerNrm;
varying float vTowerBaseY;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vec4 twPos = vec4(transformed, 1.0);
vec3 twNrm = objectNormal;
#ifdef USE_INSTANCING
  twPos = instanceMatrix * twPos;
  twNrm = mat3(instanceMatrix) * twNrm;
  vTowerBaseY = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).y;
#else
  vTowerBaseY = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y;
#endif
vTowerPos = (modelMatrix * twPos).xyz;
vTowerNrm = normalize(mat3(modelMatrix) * twNrm);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vTowerPos;
varying vec3 vTowerNrm;
varying float vTowerBaseY;
float cwhash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}`,
      )
      .replace(
        "vec3 totalEmissiveRadiance = emissive;",
        `vec3 totalEmissiveRadiance = emissive;
float twEmit = 0.0;
vec3 twEmitCol = vec3(0.0);`,
      )
      .replace(
        "#include <color_fragment>",
        `// Glass curtain wall in metres: 3.9 m floors, 2.4 m bays, spandrel bands,
// slim mullions and antialiased panes. Calmer lit-window mix than before:
// mostly warm offices, occasional cool/neon floors, fewer blinking panes.
vec3 twN = normalize(vTowerNrm);
float twFace = abs(twN.x) > abs(twN.z) ? 1.0 : 0.0;
float twAlong = twFace > 0.5 ? vTowerPos.z : vTowerPos.x;
vec2 twUv = vec2(twAlong / 2.4, vTowerPos.y / 3.9);
vec2 twCell = floor(twUv);
vec2 twFrac = fract(twUv);
vec2 twAA = fwidth(twUv) * 0.8;
float twPane = smoothstep(0.1 - twAA.x, 0.1 + twAA.x, twFrac.x)
  * (1.0 - smoothstep(0.9 - twAA.x, 0.9 + twAA.x, twFrac.x))
  * smoothstep(0.2 - twAA.y, 0.2 + twAA.y, twFrac.y)
  * (1.0 - smoothstep(0.86 - twAA.y, 0.86 + twAA.y, twFrac.y));
float twSeed = floor(vTowerPos.x * 0.0045) * 7.0 + floor(vTowerPos.z * 0.0045) * 13.0;
float twRnd = cwhash(twCell + vec2(twSeed, twFace * 17.0 + twSeed * 0.3));
vec2 twGrad = normalize(twN.xz + vec2(1e-4));
vec3 twGlass = mix(vec3(0.09, 0.13, 0.19), vec3(0.22, 0.32, 0.44), twRnd);
// sky gradient reflection: cooler/brighter up high, warmer near street level
float twUp = smoothstep(0.2, 0.95, clamp(vTowerPos.y * 0.0006, 0.0, 1.0));
twGlass = mix(twGlass * vec3(1.28, 0.92, 0.72), twGlass * vec3(0.86, 1.0, 1.26), twUp);
// spandrel / mullion frame
vec3 twFrame = vec3(0.045, 0.052, 0.065);
vec3 twFacade = mix(twFrame, twGlass, twPane);
// floor-level lit clusters: each floor mostly dark or mostly lit, with sparse panes
float twFloorLit = cwhash(vec2(floor(twUv.y) * 0.73 + twSeed, 3.0));
float twLitChance = 0.18 + step(0.72, twFloorLit) * 0.42;
float twLit = step(1.0 - twLitChance, cwhash(twCell * 1.37 + vec2(twSeed + 9.0, 5.0)));
float twWarm = cwhash(twCell + vec2(41.0, twSeed));
float twRoof = smoothstep(0.62, 0.88, abs(twN.y));
twEmit = twPane * (1.0 - twRoof) * twLit * (0.42 + 0.4 * fract(twLit * 13.0));
vec3 twWarmCol = vec3(1.0, 0.78, 0.52);
vec3 twCoolCol = mix(vec3(0.62, 0.82, 1.0), vec3(1.0, 0.52, 0.86), step(0.72, twWarm));
twEmitCol = mix(twWarmCol, twCoolCol, step(0.68, twWarm));
vec3 twRoofCol = vec3(0.5, 0.55, 0.64) * (0.86 + 0.2 * twRnd);
diffuseColor.rgb = mix(twFacade, twRoofCol, twRoof);
// Ground-contact grounding: darken the lowest floors (ambient occlusion +
// grime) and pack a snow drift skirt around the base so towers sit in the snow.
float twH = vTowerPos.y - vTowerBaseY;
float twBaseAO = smoothstep(0.0, 42.0, twH);
diffuseColor.rgb *= mix(0.5, 1.0, twBaseAO);
float twDrift = (1.0 - smoothstep(0.0, 8.5 + twRnd * 3.0, twH)) * (1.0 - twRoof);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.78, 0.9), twDrift * 0.72);
twEmit *= mix(0.35, 1.0, smoothstep(4.0, 30.0, twH));
// distant LOD: once panes are sub-pixel, melt into average glass + faint window glow
float twFar = smoothstep(0.16, 0.5, max(fwidth(twUv.x), fwidth(twUv.y)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.16, 0.23), twFar * (1.0 - twRoof) * 0.9);
twEmit *= (1.0 - twFar * 0.92);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += twEmitCol * twEmit * 1.15;`,
      );
  };
  mat.customProgramCacheKey = () => "blood-city-curtain-wall-v4";
  return mat;
}

// Ribbed natural rock/ice arch: swept semi-circular tube with fluted ribs,
// warped strata colour bands and snow packed on the sun-facing top surface.
function makeArchRibGeometry(radius, tube, palette, seed = 0) {
  const segT = 38;
  const segR = 10;
  const rock = liftColor(palette.rock ?? 0x6d6357, 2.2);
  const dark = liftColor(palette.darkRock ?? 0x4b443c, 2.8);
  const scree = liftColor(palette.scree ?? 0x8a8172, 1.65);
  const snow = new THREE.Color(palette.snow ?? 0xf4f8ff);
  const positions = [];
  const colors = [];
  const indices = [];
  const c = new THREE.Color();
  for (let i = 0; i <= segT; i++) {
    const t = i / segT;
    const theta = Math.PI * t;
    const ct = Math.cos(theta), st = Math.sin(theta);
    // ribs + noise vary the tube thickness along the span
    const rib = 1 + 0.16 * Math.sin(theta * 11 + seed) + 0.07 * Math.sin(theta * 25 + seed * 2.1)
      + (fbm(theta * 2.4 + seed, 1.7, 2) - 0.5) * 0.32;
    const tr = tube * rib * (0.9 + 0.22 * st);
    for (let j = 0; j <= segR; j++) {
      const phi = (j / segR) * Math.PI * 2;
      const cp = Math.cos(phi), sp = Math.sin(phi);
      const nx = ct * cp, ny = st * cp, nz = sp * 0.95;
      const x = (radius + tr * cp) * ct;
      const y = (radius + tr * cp) * st;
      const z = tr * sp * 1.15;
      positions.push(x, y, z);
      // horizontal strata bands warped with noise
      const wy = y + (fbm(theta * 3.1 + seed, 4.2, 2) - 0.5) * 16;
      const strata = 0.5 + 0.5 * Math.sin(wy * 0.16 + theta * 2.0 + seed);
      const band = Math.pow(strata, 1.6);
      c.copy(dark).lerp(rock, 0.3 + band * 0.7);
      c.lerp(scree, Math.max(0, strata - 0.62) * 1.8 * 0.35);
      if (ny > 0.34) {
        // snow cap on upward-facing surfaces, broken by ribs
        const sn = THREE.MathUtils.smoothstep(ny, 0.34, 0.72) * (0.7 + 0.3 * fbm(theta * 9 + seed, phi * 1.3, 2));
        c.lerp(snow, THREE.MathUtils.clamp(sn, 0, 0.95));
      }
      colors.push(c.r, c.g, c.b);
    }
  }
  const row = segR + 1;
  for (let i = 0; i < segT; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * row + j;
      const b = a + 1;
      const d = a + row;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ------------------------------------------------ CC0 scanned detail pack
// Per-map material overrides + placement tables for the normalised CC0
// scanned props (Poly Haven / ambientCG, see qa-shots/blender/cc0/REPORT.md).
// Every model is instanced per material slot; layouts use their own RNG stream
// so the rest of a seed's world is unchanged.
const CC0_MAP_STYLE = {
  0: {
    rock: { tint: 0xf2e8dc },
    rockFace: { tint: 0xf0e2d0 },
    stone: { tint: 0xe0d6c8 },
    bark: { tint: 0xdccab6 },
    snowRoof: { tint: 0xf6faff },
    metal: { tint: 0xe4d8c4 },
    dark: { tint: 0xd8ccba },
    lantern: { tint: 0xffd6a0, emissive: 0xffb347, emissiveIntensity: 1.35 },
    warning: { tint: 0xffc8a0, emissive: 0xffa040, emissiveIntensity: 0.5 },
  },
  1: {
    rock: { tint: 0xc3d0e0 },
    rockFace: { tint: 0xc3d0e0 },
    stone: { tint: 0xc3d0e0 },
    bark: { tint: 0xc6d0da },
    snowRoof: { tint: 0xe9f3ff },
    metal: { tint: 0xc8d8ea, roughness: 0.34, metalness: 0.6 },
    dark: { tint: 0xc8d4e0 },
    lantern: { tint: 0xcfe9ff, color: 0xbfe6ff, emissive: 0x7cc8ff, emissiveIntensity: 1.25 },
    warning: { tint: 0xcfeaff, emissive: 0x59b8ff, emissiveIntensity: 0.45 },
  },
  2: {
    rock: { tint: 0xe4e0d4 },
    rockFace: { tint: 0xe2ddcf },
    stone: { tint: 0xd8d2c4 },
    bark: { tint: 0xd4c8b2 },
    snowRoof: { tint: 0xf6faff },
    metal: { tint: 0xdcd0bc },
    dark: { tint: 0xd0c4b0 },
    lantern: { tint: 0xffe0b0, emissive: 0xffbf70, emissiveIntensity: 1.25 },
    warning: { tint: 0xffd0a0, emissive: 0xff9a50, emissiveIntensity: 0.5 },
  },
  3: {
    rock: { tint: 0xf2b08a },
    rockFace: { tint: 0xd98a66 },
    stone: { tint: 0xe0b098 },
    bark: { tint: 0xc8a48c },
    snowRoof: { tint: 0xfff0e4 },
    metal: { tint: 0xe0c8b4, roughness: 0.42, metalness: 0.55 },
    dark: { tint: 0xcdb4a0 },
    lantern: { tint: 0xffc6a0, emissive: 0xff6a2a, emissiveIntensity: 1.65 },
    warning: { tint: 0xffc6a0, emissive: 0xff5a26, emissiveIntensity: 0.62 },
  },
  4: {
    rock: { tint: 0xc8d4e2 },
    rockFace: { tint: 0xc8d4e2 },
    stone: { tint: 0xc8d4e2 },
    bark: { tint: 0xbcc8d2 },
    snowRoof: { tint: 0xf0f8ff },
    metal: { tint: 0xdcecfb, roughness: 0.3, metalness: 0.62 },
    dark: { tint: 0xc8d4e0 },
    lantern: { tint: 0xcfe9ff, color: 0xbfe6ff, emissive: 0x7cc8ff, emissiveIntensity: 1.25 },
    warning: { tint: 0xcfeaff, color: 0xa9dcff, emissive: 0x59b8ff, emissiveIntensity: 0.5 },
  },
  5: {
    rock: { tint: 0xd0c4ec },
    rockFace: { tint: 0xb8a8d8 },
    stone: { tint: 0xc0b0e0 },
    bark: { tint: 0xb0a4c4 },
    snowRoof: { tint: 0xece4fa },
    metal: { tint: 0xd6c4ee, roughness: 0.3, metalness: 0.66 },
    dark: { tint: 0xc4b8d8 },
    lantern: { tint: 0xffa8e8, emissive: 0xff4fd0, emissiveIntensity: 1.8 },
    warning: { tint: 0xffb0ec, emissive: 0xff4fd0, emissiveIntensity: 0.6 },
  },
  6: {
    rock: { tint: 0xb0cfe6 },
    rockFace: { tint: 0xb0cfe6 },
    stone: { tint: 0xb0cfe6 },
    bark: { tint: 0xa8c4d4 },
    snowRoof: { tint: 0xf2f9ff },
    metal: { tint: 0xcfe6f6, roughness: 0.32, metalness: 0.58 },
    dark: { tint: 0xbccfe0 },
    lantern: { tint: 0xcfe9ff, color: 0xbfe6ff, emissive: 0x7fe3ff, emissiveIntensity: 1.3 },
    warning: { tint: 0xcfeaff, emissive: 0x66d4ff, emissiveIntensity: 0.5 },
  },
};

const CC0_ROCK_FACES = {
  0: [[-300, 1, 150, 1.25, 0], [-760, -1, 190, 1.42, 1], [-1380, 1, 170, 1.16, 0], [-2150, -1, 230, 1.34, 1]],
  1: [[-260, 1, 112, 1.34, 0], [-820, -1, 150, 1.58, 1], [-1480, 1, 126, 1.26, 1], [-2500, -1, 168, 1.5, 0]],
  2: [[-1250, 1, 240, 1.5, 0], [-1750, -1, 290, 1.72, 1], [-2350, 1, 258, 1.44, 0], [-2700, -1, 320, 1.64, 1]],
  3: [[-300, 1, 150, 1.26, 1], [-900, -1, 190, 1.48, 0], [-1700, 1, 160, 1.2, 1], [-3000, -1, 230, 1.4, 0]],
  4: [[-280, 1, 150, 1.3, 0], [-760, -1, 200, 1.54, 1], [-1520, 1, 172, 1.2, 0], [-2450, -1, 250, 1.44, 1]],
  5: [[-360, 1, 280, 1.24, 0], [-920, -1, 330, 1.44, 1], [-1680, 1, 296, 1.16, 1], [-2700, -1, 360, 1.34, 0]],
  6: [[-300, 1, 170, 1.34, 0], [-850, -1, 210, 1.54, 1], [-1600, 1, 180, 1.26, 0], [-2750, -1, 240, 1.44, 1]],
};

const CC0_BOULDER_PLAN = {
  0: { rock_07: 12, rock_09: 10, moon_rock_02: 4, moon_rock_04: 4 },
  1: { rock_07: 10, rock_09: 8, moon_rock_02: 8, moon_rock_04: 8 },
  2: { rock_07: 12, rock_09: 8, moon_rock_02: 8, moon_rock_04: 8 },
  3: { rock_07: 12, rock_09: 8, moon_rock_02: 8, moon_rock_04: 8 },
  4: { rock_07: 10, rock_09: 8, moon_rock_02: 8, moon_rock_04: 8 },
  5: { rock_07: 8, rock_09: 6, moon_rock_02: 8, moon_rock_04: 8 },
  6: { rock_07: 10, rock_09: 8, moon_rock_02: 8, moon_rock_04: 8 },
};

const CC0_FOREST_PLAN = {
  0: { stumps: 2, branches: 4, cluster: true },
  1: { stumps: 2, branches: 4, cluster: false },
  2: { stumps: 3, branches: 5, cluster: true },
  3: { stumps: 2, branches: 4, cluster: false },
  4: { stumps: 2, branches: 4, cluster: false },
  5: { stumps: 2, branches: 4, cluster: false },
  6: { stumps: 2, branches: 4, cluster: false },
};

// Lamps and fire pits: lane props are positioned relative to centerX(z) at
// offset; Glassfall road lamps use { roadSide } relative to the riverside road.
const CC0_PROP_PLAN = {
  0: {
    lamps: [
      { z: -1460, off: -22, scale: 1.12 },
      { z: -1460, off: 22, scale: 1.12 },
      { z: -380, off: 21, scale: 1.08, yawOff: 0.3 },
      { z: -1000, off: -21, scale: 1.08, yawOff: -0.3 },
    ],
    firepits: [
      { z: -1360, off: 27, scale: 1.45 },
      { z: -660, off: -28, scale: 1.3 },
    ],
  },
  1: {
    lamps: [
      { z: -90, off: -22, scale: 1.12 },
      { z: -90, off: 22, scale: 1.12 },
    ],
    firepits: [{ z: -1390, off: 27, scale: 1.35 }],
  },
  2: {
    lamps: [
      { z: -1500, off: -22, scale: 1.1 },
      { z: -2220, off: 22, scale: 1.1 },
    ],
    firepits: [
      { z: -1480, off: 27, scale: 1.5 },
      { z: -2300, off: -27, scale: 1.4 },
    ],
  },
  3: {
    lamps: [
      { z: -1490, off: -22, scale: 1.12 },
      { z: -4740, off: 22, scale: 1.12 },
    ],
    firepits: [
      { z: -1500, off: 27, scale: 1.45 },
      { z: -4740, off: -27, scale: 1.4 },
    ],
  },
  4: {
    lamps: [
      { z: -360, off: -21, scale: 1.1 },
      { z: -360, off: 21, scale: 1.1 },
      { z: -1180, off: -21, scale: 1.1 },
      { z: -1180, off: 21, scale: 1.1 },
    ],
    firepits: [{ z: -2360, off: 28, scale: 1.35 }],
  },
  5: {
    lamps: [
      { z: -160, roadSide: -1, scale: 1.12 },
      { z: -480, roadSide: 1, scale: 1.12 },
      { z: -860, roadSide: -1, scale: 1.12 },
      { z: -1300, roadSide: 1, scale: 1.1 },
      { z: -1850, roadSide: -1, scale: 1.1 },
      { z: -2500, roadSide: 1, scale: 1.1 },
    ],
    firepits: [],
  },
  6: {
    lamps: [
      { z: -1340, off: -22, scale: 1.1 },
      { z: -3980, off: 22, scale: 1.1 },
    ],
    firepits: [
      { z: -1340, off: 27, scale: 1.4 },
      { z: -3980, off: -27, scale: 1.4 },
    ],
  },
};

const CC0_BOULDER_PARAMS = {
  rock_07: { minS: 1.6, spanS: 2.2, tilt: 0.45, sy: [0.82, 1.12], sxz: [0.85, 1.2], minSlope: 0.14, maxSlope: 1.05, embed: 0.15 },
  rock_09: { minS: 2.0, spanS: 2.6, tilt: 0.3, sy: [0.8, 1.1], sxz: [0.85, 1.2], minSlope: 0.16, maxSlope: 1.0, embed: 0.14 },
  moon_rock_02: { minS: 1.8, spanS: 2.4, tilt: 0.5, sy: [0.82, 1.12], sxz: [0.85, 1.2], minSlope: 0.14, maxSlope: 1.08, embed: 0.15 },
  moon_rock_04: { minS: 2.2, spanS: 2.8, tilt: 0.24, sy: [0.82, 1.12], sxz: [0.85, 1.2], minSlope: 0.14, maxSlope: 0.95, embed: 0.14 },
};

const CC0_CATEGORY = {
  rock_face_01: "rock-faces",
  rock_face_02: "rock-faces",
  rock_07: "rocks",
  rock_09: "rocks",
  moon_rock_02: "rocks",
  moon_rock_04: "rocks",
  tree_stump_01: "forest-detail",
  dry_branches_medium_01: "forest-detail",
  street_lamp_01: "props",
  stone_fire_pit: "props",
};

export class World {
  constructor(scene, options = {}) {
    const data = options.data;
    if (!data || data.length < 700) throw new Error("World requires the Blood world_data packet (768 floats)");
    const header = {
      id: Math.round(data[0]),
      difficulty: data[1],
      themeId: Math.round(data[2]),
      hazardKind: Math.round(data[3]),
      landmarkKind: Math.round(data[4]),
      seed: Math.round(data[5]),
      finishZ: data[6],
      bend: data[7], twist: data[8], width: data[9], ridge: data[10], spur: data[11], phase: data[12],
      wind: data[13],
      turnMod: data[14], dragMod: data[15], draft: data[16], ringSpacing: data[17],
      hazardCount: Math.round(data[18]), hazardStrength: data[19],
      landmarkRingIndex: Math.round(data[20]), lift: data[21],
      ringCap: Math.round(data[22]), obsCap: Math.round(data[23]),
    };
    const visual = options.visual || {};
    const mapId = header.id;
    this.scene = scene;
    this.map = visual;
    this.mapId = mapId;
    this.header = header;
    this.theme = header.themeId === 1 ? "city" : header.themeId === 2 ? "glacier" : "alpine";
    this.themeId = header.themeId;
    this.seed = header.seed;
    this.difficulty = THREE.MathUtils.clamp(Math.round(header.difficulty) || 1, 1, 5);
    // 0 at the easiest tier, 1 at the hardest - builders scale off this.
    this.hazard = (this.difficulty - 1) / 4;
    this.wind = Number.isFinite(header.wind) ? header.wind : 1;
    this.palette = { ...DEFAULT_PALETTE, ...(visual.palette || {}) };
    const climate = visual.climate || {};
    this.climate = { ...TERRAIN_DEFAULTS, ...climate };
    this.terrainCfg = { ...TERRAIN_CFG, ...(visual.terrain || {}) };
    this.skyPalette = options.sky?.palette || null;
    // Blender-authored hero-asset kit (geometries/materials owned per World).
    this.blender = createBlenderKit();
    this.snowline = climate.snowline ?? 1120;
    this.treeline = climate.treeline ?? 1100;
    this.snowfall = climate.snowfall ?? 0.4;
    this.ambientUpdrafts = visual.ambientUpdrafts ?? Math.max(2, Math.round(header.hazardCount * 0.75));
    this.updraftLift = header.lift ?? 26;
    this.sunDir = (options.sky?.palette?.dir ?? new THREE.Vector3(-0.4, 0.17, -0.9)).clone().normalize();
    this.rand = mulberry32((this.seed + mapId * 7919) >>> 0);
    // No collider authority: Blood owns collisions. Kept as empty arrays so
    // legacy helpers/dispose stay harmless.
    this.colliders = [];
    this.colliderBuckets = new Map();
    this.rings = [];
    this.finishZ = header.finishZ;
    COURSE.finishZ = this.finishZ;
    this.courseLength = Math.max(1200, COURSE.startZ - this.finishZ);
    this.corridorScale = 1.15 - this.hazard * 0.3;
    this._initialPacket = data.slice(0, 768);

    // ---- Blood entities (read-only copy of the packet) --------------------
    const blood = {
      rings: [],
      obstacles: [],
      hazards: [],
      secrets: [],
      landmark: {
        x: data[692], y: data[693], z: data[694],
        gx: data[695], gy: data[696], gz: data[697],
        r: data[698], kind: Math.round(data[699]),
      },
    };
    for (let i = 0; i < 32; i++) {
      const o = 64 + i * 6;
      blood.rings.push({ x: data[o], y: data[o + 1], z: data[o + 2], r: data[o + 3], kind: Math.round(data[o + 4]), yaw: data[o + 5] });
    }
    for (let i = 0; i < 40; i++) {
      const o = 256 + i * 8;
      blood.obstacles.push({
        x: data[o], y: data[o + 1], z: data[o + 2], r: data[o + 3],
        top: data[o + 4], phase: data[o + 5], spin: data[o + 6], kind: Math.round(data[o + 7]),
      });
    }
    for (let i = 0; i < 10; i++) {
      const o = 616 + i * 6;
      blood.hazards.push({ x: data[o], y: data[o + 1], z: data[o + 2], r: data[o + 3], strength: data[o + 4], width: data[o + 5] });
    }
    for (let i = 0; i < 4; i++) {
      const o = 676 + i * 4;
      blood.secrets.push({ x: data[o], y: data[o + 1], z: data[o + 2], found: data[o + 3] });
    }
    this.blood = blood;

    // Every world object lives under one group so a map switch can dispose it.
    this.root = new THREE.Group();
    this.root.name = "world";
    scene.add(this.root);

    // Decorative / ambience state (same shape as Summit Rush).
    this.spires = [];
    this.cliffs = [];
    this._contactShadows = [];
    this.landmarks = [];
    this.secrets = [];
    this.updrafts = [];
    this.bridges = [];
    this.tunnels = [];
    this.waterfalls = [];
    this.birdFlocks = [];
    this.balloons = [];
    this.flags = [];
    this.windsocks = [];
    this.clouds = [];
    this.plumes = [];
    this.debris = [];
    this._debrisIndex = 0;
    this.hazardZones = [];
    this._fallingChunks = [];
    this._beaconMats = [];
    this._obsParts = { pillars: [], rotors: [], spires: [], towers: [] };
    this._obsCache = null;
    // Environment v4 living-map systems (all instanced/merged).
    this.cityTowerSpots = [];
    this.iceClusters = null;
    this.airships = null;
    this.gondolas = null;
    this.traffic = null;
    this.barges = null;
    this.holo = null;
    this.skybridges = null;
    this.snowDevils = null;
    this.iceDrift = null;
    this.seracs = null;
    this.iceArches = null;
    this.ribcage = null;
    this.spindrift = null;
    this._wakeTex = null;
    this._biome = null;
    this._cc0 = null;

    // Animation state.
    this.time = 0;
    this.dt = 0;
    this.playerPos = new THREE.Vector3(0, 0, 1e9);
    this._prevZ = Infinity;
    this._plumeIndex = 0;
    this._plumeCooldown = 0;

    // Mirror Tarn basin: carved into the visual heightfield (and used by the
    // terrain mesh + landmark lake) so the tarn sits in a real recessed bowl.
    {
      const lmv = this.blood.landmark;
      if (lmv && lmv.kind === 0) {
        const baseH = heightAt(lmv.x, lmv.z);
        const radius = 132 + Math.abs(Math.sin(this.seed * 0.37 + 1.2)) * 26;
        const level = Math.min(lmv.y, baseH + 2.4);
        this._lake = {
          x: lmv.x,
          z: lmv.z,
          radius,
          level,
          floor: level - 8.5,
          baseH,
        };
      }
    }
    this.#buildTerrain();
    this.#buildSkyline();
    if (this.theme === "city") {
      this.#buildCity();
      this.#buildCityGround();
    } else if (this.theme === "glacier") {
      this.#buildTrees();
      this.#buildRocks();
      this.#buildWaterfalls();
      this.#buildUpdrafts();
      this.#buildIceShards();
      this.#buildCliffs();
    } else {
      this.#buildTrees();
      this.#buildRocks();
      this.#buildCliffs();
      this.#buildArches();
      this.#buildSpires();
      this.#buildTunnels();
      this.#buildWaterfalls();
      this.#buildUpdrafts();
      this.#buildBridges();
    }
    this.#buildCC0Detail();
    this.#buildHazardZones();
    this.#buildObstacles();
    this.#buildRings();
    this.#buildSecrets();
    this.#buildLandmarks();
    this.#buildBiomeSignature();
    this.#buildFinishGate();
    this.#buildBirds();
    this.#buildBalloons();
    this.#buildFlags();
    this.#buildWindsocks();
    this.#buildClouds();
    this.#buildPlumes();
    this.#buildDebris();
    this.#buildAirships();
    if (this.theme === "city") {
      this.#buildCityLife();
    } else if (this.theme === "glacier") {
      this.#buildGlacierLife();
      this.#buildSpindrift("glacier");
    } else {
      this.#buildAlpineLife();
      this.#buildSpindrift("alpine");
    }
    this.#buildContactShadows();

    // Prime animated systems once so nothing flashes at the origin.
    this.update(0, 0, null);
    this.syncBlood(this._initialPacket, 0, 0, options.fovScale ?? 300);
  }

  static bucketKey(z) {
    return Math.floor(z / 120);
  }

  // Tear the world down (used when switching mountains).
  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) m.dispose();
    });
    this.root.clear();
    this.blender?.dispose();
    this.blender = null;
    this._biome?.dispose();
    this._biome = null;
    if (this._cc0) {
      for (const mat of this._cc0.materials) {
        try { mat.dispose(); } catch {}
      }
      for (const geo of this._cc0.geometries) {
        try { geo.dispose(); } catch {}
      }
      this._cc0.pulses.length = 0;
      this._cc0.meshes.length = 0;
      this._cc0 = null;
    }
    this.colliders = [];
    this.colliderBuckets.clear();
    this._ringBatch = null;
    this._ringInner = null;
    this._ringOuter = null;
    this._halo = null;
    this._pillars = null;
    this._spires = null;
    this._towers = null;
    this._rotors = null;
    this._hazardPuffs = null;
    this._hazardLines = null;
    this._fallingMesh = null;
    this.hazardPuffMat = null;
    this.hazardStreakMat = null;
    this.rings = [];
    this.secrets = [];
    this.landmarks = [];
    this.cliffs = [];
    this._fallingChunks = [];
    this._contactShadows = [];
    this._shadowT = [];
    this._beaconMats = [];
    this._withdrawMats = [];
    this._withdrawSource = null;
    this._lake = null;
    this.iceClusters = null;
    this.airships = null;
    this.gondolas = null;
    this.traffic = null;
    this.barges = null;
    this.holo = null;
    this.skybridges = null;
    this.snowDevils = null;
    this.iceDrift = null;
    this.seracs = null;
    this.iceArches = null;
    this.ribcage = null;
    this.spindrift = null;
    this.cityTowerSpots = [];
    if (this._wakeTex) {
      this._wakeTex.dispose();
      this._wakeTex = null;
    }
  }
  // Textured stone for structures (shares the baked rock texture).
  #stoneMaterial(color = this.palette.rock, { flatShading = true } = {}) {
    const tex = rockTexture();
    tex.repeat.set(3, 3);
    return new THREE.MeshStandardMaterial({ map: tex, normalMap: rockNormalTexture(), normalScale: new THREE.Vector2(0.55, 0.55), color: new THREE.Color(color).multiplyScalar(1.55), roughness: 1, flatShading });
  }

  // Visual-only grounding: decorations ask for contact shadows, never
  // collision authority. Blood's world_data entities are the sole hazards.
  #addCollider(c) {
    if (!c || c.shadow === false) return;
    if (c.kind === "tree") return;
    this.#addContactShadow(c.x, c.z, Math.max(8, (c.r || 12) * 1.35));
  }

  // Queue a soft contact shadow / ambient-occlusion decal at (x, z).
  #addContactShadow(x, z, radius, y = heightAt(x, z)) {
    if (!(radius > 0)) return;
    this._contactShadows.push({ x, z, y, r: radius });
  }

  groundAt(x, z) {
    return heightAt(x, z);
  }

  // ------------------------------------------------------- terrain

  #buildTerrain() {
    const cfg = this.terrainCfg;
    const zTop = COURSE.terrainFromZ;
    const zBot = COURSE.terrainToZ;
    const length = zTop - zBot;
    const pal = this.palette;
    const climate = this.climate;

    // ---- non-uniform corridor-dense grid --------------------------------
    // Columns follow centerX(z) so even a wide Blood centreline swing keeps
    // the playable corridor at ~4-6 m cells; outer ridge cells coarsen out to
    // ~20-28 m. Rows stay ~14-16 m along z and the total stays in budget.
    const halfCorridor = cfg.corridorHalf;
    const nDense = Math.max(8, Math.round(halfCorridor / cfg.corridorStep));
    const stepIn = halfCorridor / nDense;
    const rowsGuess = THREE.MathUtils.clamp(Math.round(length / 15), 300, 760);
    const cellsTarget = Math.max(2 * nDense + 16, Math.floor(cfg.trisTarget / (2 * rowsGuess)));
    let nOuter = Math.max(8, Math.floor(cellsTarget / 2) - nDense);
    const cells = 2 * (nDense + nOuter);
    const rows = THREE.MathUtils.clamp(Math.round(cfg.trisTarget / (2 * cells)), 260, 900);
    const zStep = length / rows;

    // Positive offsets: dense linear cells then smoothly widening outer cells.
    const outerDist = Math.max(200, cfg.outerHalf - halfCorridor);
    const weights = [];
    let sumW = 0;
    for (let k = 0; k < nOuter; k++) {
      const t = (k + 0.5) / nOuter;
      const w = stepIn + (cfg.outerStep - stepIn) * Math.pow(t, 1.3);
      weights.push(w);
      sumW += w;
    }
    const posOffsets = [0];
    for (let k = 1; k <= nDense; k++) posOffsets.push((halfCorridor * k) / nDense);
    let acc = halfCorridor;
    for (let k = 0; k < nOuter; k++) {
      acc += (weights[k] / sumW) * outerDist;
      posOffsets.push(acc);
    }
    const nx = posOffsets.length * 2 - 1;
    const nz = rows + 1;
    const offsets = new Float32Array(nx);
    for (let j = 0; j < nx; j++) {
      const pi = Math.abs(j - (nx - 1) / 2);
      const v = posOffsets[pi];
      offsets[j] = j < (nx - 1) / 2 ? -v : v;
    }

    const zRows = new Float32Array(nz);
    const rowCx = new Float32Array(nz);
    let minCx = Infinity;
    let maxCx = -Infinity;
    for (let r = 0; r < nz; r++) {
      const z = zTop - (length * r) / rows;
      zRows[r] = z;
      const cx = centerX(z);
      rowCx[r] = cx;
      if (cx < minCx) minCx = cx;
      if (cx > maxCx) maxCx = cx;
    }

    const nVerts = nx * nz;
    const positions = new Float32Array(nVerts * 3);
    const heights = new Float32Array(nVerts);
    for (let r = 0; r < nz; r++) {
      const z = zRows[r];
      const cx = rowCx[r];
      for (let j = 0; j < nx; j++) {
        const x = cx + offsets[j];
        const h = this.#visualHeight(x, z);
        const i = r * nx + j;
        heights[i] = h;
        positions[i * 3] = x;
        positions[i * 3 + 1] = h;
        positions[i * 3 + 2] = z;
      }
    }

    // Indexed grid (upward-facing triangles).
    const indices = new Uint32Array(cells * rows * 6);
    let ii = 0;
    for (let r = 0; r < rows; r++) {
      const rowA = r * nx;
      const rowB = (r + 1) * nx;
      for (let j = 0; j < nx - 1; j++) {
        const a = rowA + j;
        const b = a + 1;
        const c = rowB + j;
        const d = c + 1;
        indices[ii++] = a; indices[ii++] = b; indices[ii++] = c;
        indices[ii++] = b; indices[ii++] = d; indices[ii++] = c;
      }
    }

    // Curvature + slope + altitude snowiness from the height grid.
    const curvArr = new Float32Array(nVerts);
    const snowArr = new Float32Array(nVerts);
    const slopeArr = new Float32Array(nVerts);
    const snowFadeLo = cfg.snowFadeLow;
    const snowFadeHi = cfg.snowFadeHigh;
    const snowline = this.snowline;
    const c0 = Math.floor((nx - 1) / 2);
    for (let r = 0; r < nz; r++) {
      const z = zRows[r];
      const cx = rowCx[r];
      const rPrev = Math.max(0, r - 1);
      const rNext = Math.min(nz - 1, r + 1);
      const dzSpan = Math.max(1e-3, zRows[rPrev] - zRows[rNext]);
      for (let j = 0; j < nx; j++) {
        const i = r * nx + j;
        const h = heights[i];
        const jL = Math.max(0, j - 1);
        const jR = Math.min(nx - 1, j + 1);
        const xL = rowCx[r] + offsets[jL];
        const xR = rowCx[r] + offsets[jR];
        const dxSpan = Math.max(1e-3, xR - xL);
        const hL = heights[r * nx + jL];
        const hR = heights[r * nx + jR];
        const hU = heights[rPrev * nx + j];
        const hD = heights[rNext * nx + j];
        const hx = (hR - hL) / dxSpan;
        const hz = ((hU - hD) / dzSpan) + (rowCx[rPrev] - rowCx[rNext]) * 0.0;
        const slope = Math.hypot(hx, hz);
        slopeArr[i] = slope;
        // second derivatives → convex positive (ridges/lips), concave negative
        const dxL = Math.max(1e-3, (cx + offsets[j]) - xL);
        const dxR = Math.max(1e-3, xR - (cx + offsets[j]));
        const d2x = ((hR - h) / dxR - (h - hL) / dxL) / ((dxL + dxR) * 0.5);
        const dzU = Math.max(1e-3, zRows[rPrev] - z);
        const dzD = Math.max(1e-3, z - zRows[rNext]);
        const d2z = ((h - hD) / dzD - (hU - h) / dzU) / ((dzU + dzD) * 0.5);
        curvArr[i] = THREE.MathUtils.clamp(-(d2x + d2z) * 4.2, -1.2, 1.2);
        const noise = (fbm((cx + offsets[j]) * 0.0035 + 2.1, z * 0.0035 + 7.3, 2) - 0.5) * 250;
        const t = THREE.MathUtils.clamp((h + noise - (snowline - snowFadeLo)) / (snowFadeLo + snowFadeHi), 0, 1);
        snowArr[i] = t * t * (3 - 2 * t);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aCurv", new THREE.BufferAttribute(curvArr, 1));
    geo.setAttribute("aSnow", new THREE.BufferAttribute(snowArr, 1));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();

    // ---- baked curvature AO + coarse-grid cast shadows --------------------
    const nrm = geo.attributes.normal;
    const colors = new Float32Array(nVerts * 3);

    const sun = this.sunDir;
    const horiz = Math.hypot(sun.x, sun.z) || 1e-3;
    const sdx = sun.x / horiz;
    const sdz = sun.z / horiz;
    const sRise = sun.y / horiz;

    // Coarse uniform shadow heightfield (rectilinear, bilinear sampling).
    const shadowCols = 132;
    const shadowRows = 230;
    const worldMinX = minCx - cfg.outerHalf;
    const worldMaxX = maxCx + cfg.outerHalf;
    const shadowW = worldMaxX - worldMinX;
    const shadowH = zTop - zBot;
    const sGrid = new Float32Array((shadowCols + 1) * (shadowRows + 1));
    for (let r = 0; r <= shadowRows; r++) {
      const z = zTop - (shadowH * r) / shadowRows;
      for (let c = 0; c <= shadowCols; c++) {
        const x = worldMinX + (shadowW * c) / shadowCols;
        sGrid[r * (shadowCols + 1) + c] = this.#visualHeight(x, z);
      }
    }
    const sCellW = shadowW / shadowCols;
    const sCellH = shadowH / shadowRows;
    const sGridAt = (x, z) => {
      const gx = (x - worldMinX) / sCellW;
      const gz = (zTop - z) / sCellH;
      if (gx < 0 || gz < 0 || gx >= shadowCols || gz >= shadowRows) return -1e9;
      const ix = Math.floor(gx);
      const iz = Math.floor(gz);
      const fx = gx - ix;
      const fz = gz - iz;
      const r0 = iz * (shadowCols + 1) + ix;
      const r1 = r0 + shadowCols + 1;
      const h00 = sGrid[r0];
      const h10 = sGrid[r0 + 1];
      const h01 = sGrid[r1];
      const h11 = sGrid[r1 + 1];
      return h00 + (h10 - h00) * fx + (h01 - h00) * fz + (h00 - h10 - h01 + h11) * fx * fz;
    };
    const steps = [26, 58, 100, 158, 232, 336, 470, 640];

    // Cool shadow tint derived from the map's sky hemisphere light; warm
    // highlight from the sun colour. Kept as multipliers on the shader albedo.
    const hemiC = this.skyPalette?.hemiSky?.isColor ? this.skyPalette.hemiSky : new THREE.Color(0x8aa4dc);
    const sunC = this.skyPalette?.sunColor?.isColor ? this.skyPalette.sunColor : new THREE.Color(0xffd9b0);
    let sr = hemiC.r, sg = hemiC.g, sb = hemiC.b;
    const sMean = (sr + sg + sb) / 3 || 1;
    const targetL = 0.52;
    sr = (sr / sMean) * targetL * 0.55 + 0.34;
    sg = (sg / sMean) * targetL * 0.55 + 0.36;
    sb = (sb / sMean) * targetL * 0.55 + 0.42;
    const wr = 0.5 + (sunC.r / Math.max(0.05, (sunC.r + sunC.g + sunC.b) / 3)) * 0.5;
    const wg = 0.5 + (sunC.g / Math.max(0.05, (sunC.r + sunC.g + sunC.b) / 3)) * 0.5;
    const wb = 0.5 + (sunC.b / Math.max(0.05, (sunC.r + sunC.g + sunC.b) / 3)) * 0.5;

    for (let r = 0; r < nz; r++) {
      const z = zRows[r];
      const cx = rowCx[r];
      for (let j = 0; j < nx; j++) {
        const i = r * nx + j;
        const x = cx + offsets[j];
        const y = heights[i];
        const curv = curvArr[i];
        const ax = nrm.getX(i), ay = nrm.getY(i), az = nrm.getZ(i);
        let occlusion = 0;
        for (let k = 0; k < steps.length; k++) {
          const dstep = steps[k];
          const hRay = sGridAt(x + sdx * dstep, z + sdz * dstep);
          const diff = hRay - (y + sRise * dstep);
          if (diff > 0) {
            const o = diff / 60;
            occlusion = Math.max(occlusion, o > 1 ? 1 : o);
            if (occlusion >= 1) break;
          }
        }
        const ao = THREE.MathUtils.clamp(1 + curv * 0.1, 0.8, 1.1);
        const lit = THREE.MathUtils.clamp(ax * sun.x + ay * sun.y + az * sun.z, 0, 1);
        const s = occlusion * 0.68;
        const warm = (1 - occlusion) * lit * 0.16;
        let cr = (1 - s * (1 - sr) + warm * (wr - 0.55)) * ao;
        let cg = (1 - s * (1 - sg) + warm * (wg - 0.55)) * ao;
        let cb = (1 - s * (1 - sb) + warm * (wb - 0.55)) * ao;
        const o3 = i * 3;
        colors[o3] = THREE.MathUtils.clamp(cr, 0.3, 1.25);
        colors[o3 + 1] = THREE.MathUtils.clamp(cg, 0.3, 1.25);
        colors[o3 + 2] = THREE.MathUtils.clamp(cb, 0.3, 1.25);
      }
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const mat = makeTerrainMaterial({
      palette: pal,
      climate,
      theme: this.theme,
      sunDir: sun,
      sunColor: sunC,
      snowline: this.snowline,
      treeline: this.treeline,
      mapId: this.mapId,
    });
    this.terrainMat = mat;
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.name = "terrain";
    this.terrain.frustumCulled = false;
    this.root.add(this.terrain);
    this._terrainStats = { verts: nVerts, tris: cells * rows * 2, cols: nx, rows };
  }
  // Distant range silhouettes beyond the finish runout so the horizon has
  // layered peaks (aerial-perspective tinted) instead of an empty drop-off.
  #buildSkyline() {
    // Layered distant mountain ranges beyond the finish runout: continuous
    // ridgelines with jagged multi-frequency peaks, snow caps and strong
    // aerial-perspective haze so the horizon has depth from 2+ km away.
    const palette = this.palette;
    const sky = this.skyPalette || {};
    const fogC = sky.fog?.isColor ? sky.fog : new THREE.Color(0x8a93b8);
    const sunC = sky.sunColor?.isColor ? sky.sunColor : new THREE.Color(0xffd6a0);
    const rockC = new THREE.Color(palette.rock);
    const snowC = new THREE.Color(palette.snow);
    const layers = [
      { z: this.finishZ - 5600, spread: 9800, baseH: 1800, amp: 1900, depth: 1500, haze: 0.68, seed: 11.3 },
      { z: this.finishZ - 3300, spread: 7600, baseH: 1050, amp: 1600, depth: 1150, haze: 0.42, seed: 29.7 },
    ];
    const baseY = heightAt(centerX(this.finishZ), this.finishZ) - 650;
    const ridgeFn = (fx, seed) => {
      const u = fx * 0.00105 + seed;
      const r1 = 1 - Math.abs(Math.sin(u * 1.55 + 0.3));
      const r2 = 1 - Math.abs(Math.sin(u * 4.1 + 1.2));
      const r3 = 1 - Math.abs(Math.sin(u * 9.3 + 2.5));
      const r4 = 1 - Math.abs(Math.sin(u * 19.0 + 0.8));
      return Math.pow(r1, 1.5) * 0.46 + Math.pow(r2, 1.6) * 0.3 + Math.pow(r3, 1.9) * 0.17 + Math.pow(r4, 2.2) * 0.07;
    };
    for (let li = 0; li < layers.length; li++) {
      const L = layers[li];
      const rand = mulberry32((this.seed ^ (0x5ca1e000 + Math.round(L.seed * 100))) >>> 0);
      const rockMix = rockC.clone().lerp(fogC, L.haze);
      const snowMix = snowC.clone().lerp(fogC, L.haze * 0.55).lerp(sunC, 0.1);
      const cols = 104;
      const rows = 5;
      const positions = [];
      const colors = [];
      const grid = [];
      const col = new THREE.Color();
      const snowLineT = 0.42 + rand() * 0.06;
      for (let i = 0; i <= cols; i++) {
        const fx = -L.spread + (2 * L.spread * i) / cols;
        const ridge = ridgeFn(fx, L.seed);
        // shallow centre saddle so the valley keeps an opening to the sky
        const centre = Math.exp(-Math.pow(fx / 2300, 2)) * 0.14;
        const crestY = baseY + (L.baseH + L.amp * ridge) * (1 - centre);
        const wobZ = Math.sin(i * 0.7 + L.seed) * 90 + (rand() - 0.5) * 140;
        const zc = L.z + wobZ;
        const rowPts = [
          { dz: L.depth * 0.95, t: 0, extra: 0 },
          { dz: L.depth * 0.36, t: 0.5, extra: 0 },
          { dz: 0, t: 1, extra: 0 },
          { dz: -L.depth * 0.45, t: 0.48, extra: 0 },
          { dz: -L.depth * 1.05, t: 0, extra: 0 },
        ];
        const verts = [];
        for (let r = 0; r < rows; r++) {
          const rp = rowPts[r];
          const y = r === 2 ? crestY : baseY + (crestY - baseY) * rp.t * (0.86 + 0.14 * Math.sin(i * 1.3 + r * 2.1 + L.seed));
          const x = fx + (r === 2 ? 0 : Math.sin(i * 1.9 + r * 1.3) * 90);
          const z = zc + rp.dz * (0.9 + 0.1 * Math.cos(i * 0.8 + r));
          verts.push([x, y, z]);
          const tFrac = (y - baseY) / Math.max(1, L.baseH + L.amp);
          const snowK = THREE.MathUtils.clamp((tFrac - snowLineT) / 0.28, 0, 1);
          col.copy(rockMix).lerp(snowMix, r === 2 ? Math.max(0.35, snowK) : snowK * 0.72);
          // warm low-sun kiss on some eastern faces
          const sunSide = Math.max(0, Math.sin(fx * 0.0018 + L.seed + r * 0.6)) * snowK;
          col.lerp(sunC, sunSide * 0.12);
          colors.push(col.r, col.g, col.b);
        }
        grid.push(verts);
      }
      for (let i = 0; i <= cols; i++) {
        for (let r = 0; r < rows; r++) {
          const v = grid[i][r];
          positions.push(v[0], v[1], v[2]);
        }
      }
      const indices = [];
      for (let i = 0; i < cols; i++) {
        for (let r = 0; r < rows - 1; r++) {
          const a = i * rows + r;
          const b = (i + 1) * rows + r;
          const c = a + 1;
          const d = b + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      merged.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      merged.setIndex(indices);
      merged.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = "skyline-range-" + li;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
  }

  // --------------------------------------------------------- trees

  #buildTrees() {
    // A real forest: snow-capped conifers up high, wide pines, bare winter
    // trees and undergrowth lower down. Every species is ONE merged
    // vertex-colored geometry (open-ended cones keep the triangle count low),
    // so a whole forest costs four draw calls.
    const snowy = this.snowfall > 0.2;
    const trunk = 0x4a3524;
    const snow = new THREE.Color(this.palette.snow).multiplyScalar(0.98).getHex();
    const forC = new THREE.Color(this.palette.forest);
    const grassC = new THREE.Color(this.palette.grass);
    const leafA = forC.clone().lerp(new THREE.Color(0x2b452c), 0.4).getHex();
    const leafB = forC.clone().lerp(grassC, 0.22).getHex();
    const leafC = forC.clone().lerp(grassC, 0.42).getHex();

    const spruceGeo = mergeColored([
      { geo: new THREE.CylinderGeometry(0.35, 0.7, 6, 5, 1, true), color: trunk, y: 3 },
      { geo: new THREE.ConeGeometry(3.3, 9.5, 6, 1, true), color: leafA, y: 8.6 },
      { geo: new THREE.ConeGeometry(2.55, 8, 6, 1, true), color: leafB, y: 13.8 },
      { geo: new THREE.ConeGeometry(1.75, 6.8, 6, 1, true), color: leafC, y: 18.6 },
      ...(snowy ? [{ geo: new THREE.ConeGeometry(1.05, 4.6, 6, 1, true), color: snow, y: 20.9 }] : []),
    ]);
    const pineGeo = mergeColored([
      { geo: new THREE.CylinderGeometry(0.3, 0.6, 9, 5, 1, true), color: trunk, y: 4.5 },
      { geo: new THREE.ConeGeometry(4.2, 11.5, 7, 1, true), color: leafA, y: 12.0 },
      { geo: new THREE.ConeGeometry(2.5, 7.5, 7, 1, true), color: leafC, y: 18.8 },
      ...(snowy ? [{ geo: new THREE.ConeGeometry(1.55, 4.4, 7, 1, true), color: snow, y: 21.2 }] : []),
    ]);
    const bareGeo = mergeColored([
      { geo: new THREE.CylinderGeometry(0.2, 0.48, 10, 4, 1, true), color: 0x5a4530, y: 5 },
      { geo: new THREE.CylinderGeometry(0.07, 0.15, 5, 4, 1, true).rotateZ(0.7).translate(1.0, 0, 0), color: 0x5a4530, y: 8.6 },
      { geo: new THREE.CylinderGeometry(0.06, 0.13, 4.5, 4, 1, true).rotateZ(-0.8).translate(-0.9, 0, 0.2), color: 0x51402c, y: 9.6 },
    ]);
    const bushGeo = mergeColored([
      { geo: new THREE.IcosahedronGeometry(1.55, 0).scale(1.15, 0.78, 1.15), color: leafC, y: 0.9 },
    ]);

    const density = this.climate.treeDensity ?? 1;
    const species = [
      { geo: spruceGeo, share: 0.34, min: 0.85, span: 1.1, maxSlope: 1.25, collider: 3.4, top: 21, hue: 0.31, sat: 0.28, light: 0.2 },
      { geo: pineGeo, share: 0.3, min: 0.8, span: 1.05, maxSlope: 1.2, collider: 3.8, top: 22, hue: 0.3, sat: 0.3, light: 0.19 },
      { geo: bareGeo, share: 0.1, min: 0.75, span: 0.95, maxSlope: 1.35, collider: 1.6, top: 12, hue: 0.08, sat: 0.18, light: 0.2 },
      { geo: bushGeo, share: 0.26, min: 0.85, span: 0.95, maxSlope: 1.45, collider: 0, top: 0, hue: 0.26, sat: 0.25, light: 0.2 },
    ];

    const total = Math.round((2300 + this.difficulty * 260) * density);
    this._shadowT = [];
    if (total <= 0) return;
    for (const sp of species) this.#plantSpecies(sp, Math.round(total * sp.share));
    this.#buildTreeShadows();
  }

  // Soft contact shadows under the forest so trees sit in the ground.
  #buildTreeShadows() {
    const list = this._shadowT || [];
    if (!list.length) return;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: shadowTexture(),
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    const e = 8;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const hx = heightAt(t.x + e, t.z) - heightAt(t.x - e, t.z);
      const hz = heightAt(t.x, t.z + e) - heightAt(t.x, t.z - e);
      nrm.set(-hx, 2 * e, -hz).normalize();
      p.set(t.x + nrm.x * 0.5, t.h + nrm.y * 0.5, t.z + nrm.z * 0.5);
      q.setFromUnitVectors(up, nrm);
      const r = 5.5 * t.s;
      sc.set(r, 1, r);
      m.compose(p, q, sc);
      mesh.setMatrixAt(i, m);
    }
    this.root.add(mesh);
  }

  // One instanced species, scattered along the valley.
  #plantSpecies(sp, count) {
    if (count <= 0) return;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
    // Wind sway: bend vertices toward the canopy, phased per instance so the
    // forest moves as a whole instead of in unison.
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float swayPhase = instanceMatrix[3].x * 0.07 + instanceMatrix[3].z * 0.05;
            float swayAmt = max(0.0, position.y) * 0.012;
            transformed.x += sin(uTime * 1.6 + swayPhase) * swayAmt;
            transformed.z += cos(uTime * 1.3 + swayPhase * 1.3) * swayAmt * 0.6;
          #endif`,
        );
      (this._swayShaders ??= []).push(shader);
    };
    const mesh = new THREE.InstancedMesh(sp.geo, mat, count);
    mesh.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);

    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 30) {
      guard++;
      const z = COURSE.terrainFromZ - this.rand() * (COURSE.terrainFromZ - COURSE.terrainToZ);
      const x = centerX(z) + (this.rand() * 2 - 1) * 1050;
      // Keep the Blood flight corridor (rings hug the centreline ±100 m) free
      // of decorative trunks the simulation does not collide with.
      if (Math.abs(x - centerX(z)) < 125) continue;
      if (this._lake) {
        const ldx = x - this._lake.x, ldz = z - this._lake.z;
        if (ldx * ldx + ldz * ldz < (this._lake.radius * 1.8) ** 2) continue;
      }
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      const maxAlt = this.climate.treeMaxAlt ?? 9999;
      const treeLine = Math.min(maxAlt, this.treeline + 50 + (fbm(x * 0.004, z * 0.004, 2) - 0.5) * 190);
      // sparse stragglers above the main tree line thin the forest naturally
      const stray = this.rand() < 0.12 ? 110 : 0;
      if (h > treeLine + stray || h < -80 || slope > sp.maxSlope) continue;

      const s = sp.min + this.rand() * sp.span;
      p.set(x, h - 1.2, z);
      q.setFromAxisAngle(up, this.rand() * Math.PI * 2);
      scale.set(s, s * (0.85 + this.rand() * 0.45), s);
      m.compose(p, q, scale);
      mesh.setMatrixAt(placed, m);
      // Subtle brightness + warm/cool variation on top of the baked colors.
      const v = 0.76 + this.rand() * 0.34;
      color.setRGB(v * (0.94 + this.rand() * 0.1), v, v * (0.9 + this.rand() * 0.16));
      mesh.setColorAt(placed, color);
      if (sp.collider) {
        this.#addCollider({ x, z, r: sp.collider * s, top: sp.top * s, kind: "tree" });
        this._shadowT?.push({ x, z, h, s });
      }
      placed++;
    }
    mesh.count = placed;
    this.root.add(mesh);
  }
  // -------------------------------------------------------- glacier

  // Blender-modelled blue ice crystal clusters along the slopes - the
  // signature of the glacier. Instanced per slot (ice + inner cyan glow),
  // base pivot, slope-leaning seat, yaw/scale jitter and per-instance hue.
  #buildIceShards() {
    const rand = mulberry32((this.seed ^ 0x2f6e1a3d) >>> 0);
    const spanZ = COURSE.terrainFromZ - COURSE.terrainToZ;
    // 690 tris per Blender cluster (vs ~72 procedural): use fewer, larger
    // clusters so the silhouette stays dense inside the triangle budget.
    const count = 60 + this.difficulty * 12;
    const parts = this.#modelInstances({
      model: "ice_crystal",
      base: "glacier-ice-clusters",
      count,
      variant: "cluster",
      nameOf: (slot) => (slot === "ice" ? "glacier-ice-clusters" : `glacier-ice-clusters:${slot}`),
      extra: (slot) => (slot === "cyan" ? { emissiveIntensity: 1.0 } : {}),
      frustumCulled: false,
      dynamic: false,
    });
    const mesh = parts.find((m) => m.userData.slot === "ice");
    const glow = parts.find((m) => m.userData.slot === "cyan");
    for (const m of parts) this.root.add(m);

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();
    const spots = [];
    let placed = 0;
    let guard = 0;
    const lm = this.blood.landmark;
    while (placed < count && guard < count * 28) {
      guard++;
      const z = COURSE.terrainFromZ - rand() * spanZ;
      const side = rand() < 0.5 ? -1 : 1;
      const off = 150 + rand() * 900;
      const x = centerX(z) + side * off;
      if (Math.abs(z - lm.z) < 190 && Math.abs(x - lm.x) < 190) continue;
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      if (slope < 0.09 || slope > 1.15 || h > 2050) continue;
      const size = 3.2 + rand() * 7.0 + (off > 520 ? rand() * 3.6 : 0);
      let clash = false;
      for (const o of spots) {
        const dx = o.x - x, dz = o.z - z;
        const min = (o.s + size) * 0.72;
        if (dx * dx + dz * dz < min * min) { clash = true; break; }
      }
      if (clash) continue;

      // Footprint-aware seat: sample a few surrounding terrain points and sink
      // the cluster below the lowest so no crystal base floats on the slope.
      const foot = size * 1.3;
      let minH = h;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.5;
        const hs = heightAt(x + Math.cos(a) * foot, z + Math.sin(a) * foot);
        if (hs < minH) minH = hs;
      }
      const e2 = 8;
      const hx = heightAt(x + e2, z) - heightAt(x - e2, z);
      const hz = heightAt(x, z + e2) - heightAt(x, z - e2);
      // Mostly upright, leaning with the slope and a little random lean.
      _v1.set(-hx * 0.28 + (rand() - 0.5) * 0.3, 2 * e2, -hz * 0.28 + (rand() - 0.5) * 0.3).normalize();
      q.setFromUnitVectors(UP_AXIS, _v1);
      const yawQ = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, rand() * Math.PI * 2);
      q.multiply(yawQ);
      p.set(x, minH - size * 0.22, z);
      s.set(size * (0.68 + rand() * 0.36), size * (0.8 + rand() * 0.42), size * (0.68 + rand() * 0.36));
      m.compose(p, q, s);
      mesh.setMatrixAt(placed, m);
      glow.setMatrixAt(placed, m);
      const v = 0.86 + rand() * 0.26;
      color.setRGB(v * 0.96, v * 0.99, v);
      mesh.setColorAt(placed, color);
      if (size > 6.5) this.#addContactShadow(x, z, size * 1.4, minH);
      spots.push({ x, z, s: size });
      placed++;
    }
    mesh.count = placed;
    glow.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    glow.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.iceClusters = mesh;
    this.iceClusterGlow = glow;
  }
  // ---------------------------------------------------------- city
  // Decorative Glassfall skyline: background megatowers flank the corridor
  // while the Blood city-tower obstacles (synced from world_data) own the
  // playable flight line. River, roads and lamps live in #buildCityGround.
  #buildCity() {
    const rand = mulberry32((this.seed ^ 0x51ed270b) >>> 0);
    const spanZ = COURSE.terrainFromZ - COURSE.terrainToZ;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = makeCurtainWallMaterial();
    const count = 90 + this.difficulty * 22;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.name = "city-skyline-towers";
    mesh.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 40) {
      guard++;
      const z = COURSE.terrainFromZ - rand() * spanZ;
      const side = rand() < 0.5 ? -1 : 1;
      // Stay outside the Blood corridor (rings stay within ~±100 m of the
      // centreline, Blood towers occupy ±62..214 m) and clear of the river.
      const off = 255 + rand() * 660;
      const x = centerX(z) + side * off;
      if (Math.abs(x - this.#cityRiverX(z)) < 70) continue;
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      if (slope > 0.72 || h > 1720) continue;

      const hero = placed === 0;
      const w = hero ? 96 : 24 + rand() * 46;
      const d = hero ? 96 : 24 + rand() * 46;
      // Megatowers rise hundreds of metres either side of the corridor.
      const tall = hero ? 620 : 120 + rand() * 380 * (1 - Math.min(1, off / 1000));
      // Footprint-aware grounding: base sits below the lowest terrain under the
      // whole tower footprint so sloped ground never leaves a floating tower.
      const foot = Math.max(w, d) * 0.62;
      let minFoot = h;
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI * 0.5 + 0.4;
        const hs = heightAt(x + Math.cos(a) * foot, z + Math.sin(a) * foot);
        if (hs < minFoot) minFoot = hs;
      }
      const topY = h + tall - 24;
      const baseY = Math.min(h, minFoot) - 30;
      const yaw = rand() * Math.PI * 2;
      p.set(x, baseY, z);
      q.setFromAxisAngle(UP_AXIS, yaw);
      s.set(w, topY - baseY, d);
      m.compose(p, q, s);
      mesh.setMatrixAt(placed, m);
      this.cityTowerSpots.push({
        x, z, baseY, topY, h: topY - baseY, w, d, side, yaw, hero,
        halfX: 0.5 * (Math.abs(Math.cos(yaw)) * w + Math.abs(Math.sin(yaw)) * d),
      });
      this.#addContactShadow(x, z, Math.max(w, d) * 0.95, Math.min(h, minFoot));
      placed++;
    }
    mesh.count = placed;
    this.root.add(mesh);
    this.cityTowers = mesh;

    // Rooftop masts on the taller background towers.
    const mastGeo = new THREE.CylinderGeometry(0.8, 1.6, 1, 5);
    mastGeo.translate(0, 0.5, 0);
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.7, metalness: 0.35 });
    const masts = new THREE.InstancedMesh(mastGeo, mastMat, 30);
    masts.frustumCulled = false;
    let mi = 0;
    for (let i = 0; i < placed && mi < 30; i += 3) {
      mesh.getMatrixAt(i, m);
      m.decompose(p, q, s);
      const top = p.y + s.y;
      const mh = 22 + rand() * 38;
      const mp = new THREE.Vector3(p.x, top, p.z);
      const ms = new THREE.Vector3(1, mh, 1);
      const mq = new THREE.Quaternion();
      m.compose(mp, mq, ms);
      masts.setMatrixAt(mi++, m);
    }
    masts.count = mi;
    this.root.add(masts);
  }

  // River + riverside roads curving down the valley floor under the towers.

  #cityRiverX(z) {
    return centerX(z) + Math.sin(z * 0.0017 + 1.1) * 34;
  }

  #buildCityGround() {
    const rand = mulberry32((this.seed ^ 0x0c17a11e) >>> 0);
    const finishZ = this.finishZ;
    const buildRibbon = (offset, width, yOff, mat, step = 48) => {
      const positions = [];
      const indices = [];
      let row = 0;
      for (let z = COURSE.startZ + 120; z >= finishZ - 1000; z -= step) {
        const cx = this.#cityRiverX(z) + offset;
        const lx = cx - width / 2;
        const rx = cx + width / 2;
        positions.push(lx, heightAt(lx, z) + yOff, z, rx, heightAt(rx, z) + yOff, z);
        if (row > 0) {
          const a = (row - 1) * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        row++;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.root.add(mesh);
    };
    const riverMat = new THREE.MeshStandardMaterial({
      color: 0x2f7ea3,
      emissive: 0x0d3957,
      emissiveIntensity: 1.15,
      roughness: 0.1,
      metalness: 0.82,
    });
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x343c48,
      roughness: 0.66,
      metalness: 0.26,
    });
    buildRibbon(0, 30, 1.1, riverMat);
    buildRibbon(-40, 18, 1.4, roadMat);
    buildRibbon(40, 18, 1.4, roadMat);
    // Bright river embankments make the water read from flight altitude.
    const kerbMat = new THREE.MeshStandardMaterial({
      color: 0xaab6c6,
      emissive: 0x1f2c3a,
      emissiveIntensity: 0.5,
      roughness: 0.78,
    });
    buildRibbon(-16.6, 2.8, 1.8, kerbMat);
    buildRibbon(16.6, 2.8, 1.8, kerbMat);

    // Lane dashes down both roads (one instanced mesh).
    const dashGeo = new THREE.BoxGeometry(1.1, 0.14, 8);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xffe4a6, toneMapped: false });
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, 520);
    dashes.frustumCulled = false;
    let di = 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (const off of [-40, 40]) {
      for (let z = COURSE.startZ + 40; z >= finishZ - 980 && di < dashes.count; z -= 42) {
        const x = this.#cityRiverX(z) + off;
        const dx = this.#cityRiverX(z - 8) - this.#cityRiverX(z + 8);
        const ang = Math.atan2(dx, -16);
        q.setFromAxisAngle(UP_AXIS, ang);
        p.set(x, heightAt(x, z) + 1.75, z);
        s.set(1, 1, 1);
        m.compose(p, q, s);
        dashes.setMatrixAt(di++, m);
      }
    }
    dashes.count = di;
    this.root.add(dashes);

    // Street lamps along the outer kerbs (poles + warm heads, 2 calls).
    const lampGeo = new THREE.CylinderGeometry(0.45, 0.75, 18, 5);
    lampGeo.translate(0, 9, 0);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x536070, roughness: 0.55, metalness: 0.45 });
    const headGeo = new THREE.SphereGeometry(1.9, 7, 5);
    const headMat = new THREE.MeshBasicMaterial({ color: 0xffd596, toneMapped: false });
    const poles = new THREE.InstancedMesh(lampGeo, lampMat, 320);
    const heads = new THREE.InstancedMesh(headGeo, headMat, 320);
    poles.frustumCulled = false;
    heads.frustumCulled = false;
    let li = 0;
    for (const off of [-51, -29, 29, 51]) {
      for (let z = COURSE.startZ - 80; z >= finishZ - 960 && li < 320; z -= 110) {
        const x = this.#cityRiverX(z) + off + (rand() - 0.5) * 4;
        const y = heightAt(x, z) + 1.2;
        q.identity();
        p.set(x, y, z);
        s.set(1, 1, 1);
        m.compose(p, q, s);
        poles.setMatrixAt(li, m);
        p.set(x, y + 18.4, z);
        s.set(1, 1, 1);
        m.compose(p, q, s);
        heads.setMatrixAt(li, m);
        li++;
      }
    }
    poles.count = li;
    heads.count = li;
    this.root.add(poles, heads);
    this.cityGround = { ribbons: 4, dashes: di, lamps: li };
  }
  // --------------------------------------------------------- rocks

  // Scatter one instanced rock shape along the slopes. Every rock is seated
  // against the LOWEST terrain point under its footprint and buried ~42% of
  // its height, so it never floats on steep or curved slopes.
  #placeRocks(geo, count, { minS = 3, spanS = 14, slopeMin = 0.45, maxH = 1900, colliderMin = 8, stretch = [0.5, 1.1] } = {}) {
    const rockTint = new THREE.Color(this.palette.scree).lerp(new THREE.Color(this.palette.rock), 0.4).multiplyScalar(2.05);
    const mat = new THREE.MeshStandardMaterial({ map: rockTexture(), normalMap: rockNormalTexture(), normalScale: new THREE.Vector2(0.7, 0.7), color: rockTint, roughness: 1, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    geo.computeBoundingBox();
    const bMinY = geo.boundingBox.min.y;
    const bMaxY = geo.boundingBox.max.y;
    const hSpan = Math.max(0.01, bMaxY - bMinY);

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const qy = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    const spots = [];

    let placed = 0;
    let guard = 0;
    const maxAlt = Math.min(maxH, this.climate.rockTop ?? 1900);
    while (placed < count && guard < count * 22) {
      guard++;
      const z = COURSE.terrainFromZ - this.rand() * (COURSE.terrainFromZ - COURSE.terrainToZ);
      const x = centerX(z) + (this.rand() * 2 - 1) * 1250;
      if (this._lake) {
        const ldx = x - this._lake.x, ldz = z - this._lake.z;
        if (ldx * ldx + ldz * ldz < (this._lake.radius * 1.7) ** 2) continue;
      }
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      if (slope < slopeMin || h > maxAlt) continue;

      const s = minS + this.rand() * spanS;
      // Keep the flight line (the ring path) clear of mountain-sized boulders:
      // small stones are fine, big formations belong on the flanks.
      const line = Math.abs(x - this.#ringPathX(z));
      const sizeCap = 6 + THREE.MathUtils.smoothstep(line, 230, 620) * (minS + spanS - 6);
      const size = Math.min(s, sizeCap);
      let clash = false;
      for (const o of spots) {
        const dx = o.x - x;
        const dz = o.z - z;
        const min = (o.s + size) * 0.95;
        if (dx * dx + dz * dz < min * min) { clash = true; break; }
      }
      if (clash) continue;

      const sy = size * (stretch[0] + this.rand() * (stretch[1] - stretch[0]));
      // Footprint-aware grounding: sample the terrain under the whole rock and
      // sink it far enough that the downhill edge is still buried.
      const foot = size * 0.78;
      let minH = h;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const hs = heightAt(x + Math.cos(a) * foot, z + Math.sin(a) * foot);
        if (hs < minH) minH = hs;
      }
      const e2 = 8;
      const hx = heightAt(x + e2, z) - heightAt(x - e2, z);
      const hz = heightAt(x, z + e2) - heightAt(x, z - e2);
      nrm.set(-hx, 2 * e2, -hz).normalize().lerp(up, 0.55).normalize();
      q.setFromUnitVectors(up, nrm);
      qy.setFromAxisAngle(up, this.rand() * Math.PI * 2);
      q.multiply(qy);

      const heightWorld = hSpan * sy;
      const centerY = minH - 0.42 * heightWorld - bMinY * sy;
      p.set(x, centerY, z);
      scale.set(
        size * (0.72 + this.rand() * 0.55),
        sy,
        size * (0.72 + this.rand() * 0.55),
      );
      m.compose(p, q, scale);
      mesh.setMatrixAt(placed, m);
      const v = 0.82 + this.rand() * 0.28;
      color.setRGB(v * (0.94 + this.rand() * 0.1), v, v * (0.9 + this.rand() * 0.16));
      mesh.setColorAt(placed, color);
      this.#addContactShadow(x, z, size * 1.0, Math.min(h, minH));
      if (size > colliderMin) this.#addCollider({ x, z, r: size * 0.8, top: size * 1.2, kind: "rock" });
      spots.push({ x, z, s: size });
      placed++;
    }
    mesh.count = placed;
    this.root.add(mesh);
  }

  // ------------------------------------------- CC0 scanned detail layer
  // Scanned rock faces, boulders/scree, forest-floor props and expedition
  // lamps/fire pits from the CC0 pack, all instanced per material slot and
  // seated against the terrain with a footprint-min test (never floating).
  #buildCC0Detail() {
    const mapId = CC0_MAP_STYLE[this.mapId] ? this.mapId : 0;
    const style = CC0_MAP_STYLE[mapId];
    const rand = mulberry32((this.seed ^ 0x0cc0d37a) >>> 0);
    const infoCache = new Map();
    const infoOf = (name) => {
      if (!infoCache.has(name)) infoCache.set(name, cc0ModelInfo(name));
      return infoCache.get(name);
    };
    const dimsOf = (name) => {
      const info = infoOf(name);
      if (!info) return { hx: 0.5, hz: 0.5, height: 1 };
      const { min, max } = info.bounds;
      return {
        hx: (max[0] - min[0]) * 0.5,
        hz: (max[2] - min[2]) * 0.5,
        height: max[1] - min[1],
        maxY: max[1],
      };
    };

    // ---- per-map groups + material map ----------------------------------
    const groups = {
      "rock-faces": new THREE.Group(),
      rocks: new THREE.Group(),
      "forest-detail": new THREE.Group(),
      props: new THREE.Group(),
    };
    for (const [key, group] of Object.entries(groups)) {
      group.name = `cc0-${
        key === "rock-faces" ? "rock-faces" : key === "forest-detail" ? "forest-detail" : key
      }`;
      group.userData.asset = "cc0";
      group.userData.category = key;
      this.root.add(group);
    }
    const materials = Object.create(null);
    const makeMat = (cacheKey, baseSlot) => {
      if (materials[cacheKey]) return materials[cacheKey];
      const raw = style[cacheKey] || style[baseSlot] || style.rock || {};
      const { color, ...overrides } = raw;
      const mat = createCC0Material(baseSlot, overrides);
      if (color !== undefined) mat.color.setHex(color);
      mat.name = `cc0:${mapId}:${cacheKey}`;
      materials[cacheKey] = mat;
      return mat;
    };
    const materialFor = (slot, model) => {
      // Rock faces get their own tinted slot when the map defines one so
      // cliff bands can sit deeper in the palette than loose boulders.
      const key = slot === "rock" && CC0_CATEGORY[model] === "rock-faces" && style.rockFace ? "rockFace" : slot;
      return makeMat(key, slot);
    };

    // ---- collections / shared scratch -----------------------------------
    const byModel = new Map();
    const spots = []; // { x, z, r } footprint reservations
    const geometries = new Set();
    const meshes = [];
    const pulses = [];
    const TANGENT = (z) => Math.atan2(centerX(z - 20) - centerX(z + 20), 40);
    const ringList = (this.blood.rings || []).filter(
      (r) => r && Number.isFinite(r.x) && Number.isFinite(r.z) && r.r > 0.01 && r.z >= this.finishZ - 8,
    );
    const obstacleList = (this.blood.obstacles || []).filter(
      (o) => o && Number.isFinite(o.x) && Number.isFinite(o.z) && (o.r > 0 || o.top > 0),
    );
    const lm = this.blood.landmark;
    const lake = this._lake;
    const rockTop = Math.min(this.climate.rockTop ?? 1900, 2000);
    const zoneMinZ = this.finishZ - 900;
    const zoneMaxZ = 420;
    const zoneSpan = zoneMaxZ - zoneMinZ;

    const addItem = (model, x, y, z, q, sx, sy, sz, bright = 1) => {
      const category = CC0_CATEGORY[model] || "props";
      if (!byModel.has(model)) byModel.set(model, { category, items: [] });
      byModel.get(model).items.push({
        p: new THREE.Vector3(x, y, z),
        q: q.clone(),
        s: new THREE.Vector3(sx, sy, sz),
        br: bright,
        wr: 0.96 + rand() * 0.08,
        cb: 0.95 + rand() * 0.1,
      });
    };
    const spotFree = (x, z, r) => {
      for (let i = 0; i < spots.length; i++) {
        const o = spots[i];
        const dx = o.x - x;
        const dz = o.z - z;
        const min = (o.r + r) * 0.82;
        if (dx * dx + dz * dz < min * min) return false;
      }
      return true;
    };
    const clearOfCorridor = (x, z, radius, minCenter = 22) => {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
      if (Math.abs(x - centerX(z)) < radius + minCenter) return false;
      if (lake) {
        const dx = x - lake.x, dz = z - lake.z;
        if (dx * dx + dz * dz < (lake.radius + radius + 6) ** 2) return false;
      }
      if (lm && (lm.r > 0 || lm.x !== 0 || lm.z !== 0)) {
        const dx = x - lm.x, dz = z - lm.z;
        const lr = Math.max(30, (lm.r || 0) + 8) + radius;
        if (dx * dx + dz * dz < lr * lr) return false;
      }
      for (let i = 0; i < ringList.length; i++) {
        const r = ringList[i];
        const dx = x - r.x, dz = z - r.z;
        const rr = (r.r || 13) + radius + 10;
        if (dx * dx + dz * dz < rr * rr) return false;
      }
      for (let i = 0; i < obstacleList.length; i++) {
        const o = obstacleList[i];
        const dx = x - o.x, dz = z - o.z;
        const rr = (o.r || 0) + radius + 8;
        if (dx * dx + dz * dz < rr * rr) return false;
      }
      return true;
    };

    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    const qTmp = new THREE.Quaternion();
    const qYaw = new THREE.Quaternion();
    const localToWorld = (x, z, yaw, lx, lz) => {
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      return [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    };
    const footMin = (x, z, yaw, hx, hz, scale, steps = 2) => {
      let lo = Infinity;
      for (let iz = -steps; iz <= steps; iz++) {
        for (let ix = -steps; ix <= steps; ix++) {
          const ax = (ix / steps) * 0.82 * hx * scale;
          const az = (iz / steps) * 0.82 * hz * scale;
          const [wx, wz] = localToWorld(x, z, yaw, ax, az);
          const h = heightAt(wx, wz);
          if (h < lo) lo = h;
        }
      }
      return lo;
    };
    const slopeQuat = (x, z, yaw, tiltLerp = 0.5) => {
      const e = 6;
      const hx = heightAt(x + e, z) - heightAt(x - e, z);
      const hz = heightAt(x, z + e) - heightAt(x, z - e);
      nrm.set(-hx, 2 * e, -hz).normalize();
      nrm.lerp(up, tiltLerp).normalize();
      qTmp.setFromUnitVectors(up, nrm);
      qYaw.setFromAxisAngle(up, yaw);
      qTmp.multiply(qYaw);
      return qTmp;
    };

    // ---- 1. scanned cliff bands pressed into steep valley walls ---------
    // The sheet relief rises at ~42.6° local slope; pitch it about local X to
    // match the terrain gradient along the uphill (+Z) so the single-sided
    // face lies against steep walls instead of burying its top or floating.
    const faceSpecs = CC0_ROCK_FACES[mapId] || CC0_ROCK_FACES[0];
    const X_AXIS = new THREE.Vector3(1, 0, 0);
    const SHEET_SLOPE = 0.92;
    const sheetPitch = new THREE.Quaternion();
    const tmpV = new THREE.Vector3();
    const faceGroundMin = (x, z, q, hx, hz, scale) => {
      let lo = Infinity;
      for (let iz = 0; iz <= 4; iz++) {
        for (let ix = -2; ix <= 2; ix++) {
          const lx = (ix / 2) * 0.96 * hx * scale;
          const lz = (-1 + (iz / 4) * 2) * 1.02 * hz * scale;
          tmpV.set(lx, 0, lz).applyQuaternion(q);
          const h = heightAt(x + tmpV.x, z + tmpV.z);
          if (h < lo) lo = h;
        }
      }
      return lo;
    };
    let facesPlaced = 0;
    for (const spec of faceSpecs) {
      const [zBase, sideBase, offBase, scale, modelIdx] = spec;
      const model = modelIdx === 0 ? "rock_face_01" : "rock_face_02";
      const dims = dimsOf(model);
      const footR = Math.max(dims.hx, dims.hz) * scale;
      let placed = null;
      const zShifts = [0, -24, 24, -52, 52];
      const offShifts = [0, -6, 6, -13, 13, -21, 21, -30, 30];
      const sides = [sideBase, -sideBase];
      for (const side of sides) {
        for (const zs of zShifts) {
          if (placed) break;
          const z = zBase + zs;
          for (const os of offShifts) {
            const off = offBase + os;
            if (off < 20) continue;
            const x = centerX(z) + side * off;
            const e = 7;
            const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
            const gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
            const slope = Math.hypot(gx, gz);
            if (slope < 0.22 || slope > 2.3) continue;
            // Detailed relief is local -Z: aim it at the corridor and slightly
            // upstream so the face reads from the chase camera; +Z beds into hill.
            const dirx = -side;
            const dirz = 0.18 + (rand() - 0.5) * 0.12;
            const dl = Math.hypot(dirx, dirz);
            const yaw = Math.atan2(-dirx / dl, -dirz / dl) + (rand() - 0.5) * 0.14;
            const upx = Math.sin(yaw), upz = Math.cos(yaw);
            const uphill = gx * upx + gz * upz; // terrain rise per metre along local +Z
            if (uphill < 0.22 || uphill > 2.4) continue;
            if (!clearOfCorridor(x, z, footR, 18)) continue;
            if (!spotFree(x, z, footR * 0.7)) continue;
            const pitch = THREE.MathUtils.clamp(
              -(Math.atan(uphill) - Math.atan(SHEET_SLOPE)),
              -0.56,
              0.3,
            );
            sheetPitch.setFromAxisAngle(X_AXIS, pitch);
            const q = new THREE.Quaternion().setFromAxisAngle(up, yaw).multiply(sheetPitch);
            const minH = faceGroundMin(x, z, q, dims.hx, dims.hz, scale);
            // Front-bottom local corner (local -Z) is the sheet's lowest edge;
            // anchor it just under the lowest ground across the rotated footprint.
            const bottomLocalY = -0.1 * Math.cos(pitch) + dims.hz * Math.sin(pitch);
            const baseY = minH - bottomLocalY * scale - 0.16 * scale;
            // Reject if the uphill ground still swallows most of the sheet top.
            tmpV.set(0, dims.maxY, dims.hz * 0.82).applyQuaternion(q);
            const backH = heightAt(x + tmpV.x, z + tmpV.z);
            const topWorldY = baseY + tmpV.y * scale;
            if (backH > topWorldY + 0.35 * scale) continue;
            addItem(model, x, baseY, z, q, scale, scale, scale, 0.95 + rand() * 0.1);
            spots.push({ x, z, r: footR });
            this.#addContactShadow(x, z, footR * 1.15, minH);
            placed = { x, z };
            facesPlaced++;
            break;
          }
        }
        if (placed) break;
      }
    }

    // ---- 2. lamps + fire pits at road / camp clearings ------------------
    const placeUpright = (model, x0, z0, opts = {}) => {
      const dims = dimsOf(model);
      const scale = opts.scale ?? 1.1;
      const footR = Math.max(dims.hx, dims.hz) * scale + 0.35;
      const cx = centerX(z0);
      const sideDir = Math.sign(x0 - cx) || 1;
      const yaw = (opts.yaw !== undefined ? opts.yaw : TANGENT(z0)) + (opts.yawOff || 0);
      for (let k = 0; k < 7; k++) {
        const x = x0 + sideDir * k * 3.2;
        if (!clearOfCorridor(x, z0, footR, opts.minCenter ?? 22)) continue;
        if (!spotFree(x, z0, footR * 1.2)) continue;
        const minH = footMin(x, z0, yaw, dims.hx, dims.hz, scale, 1);
        const y = minH - (opts.embed ?? 0.11) * scale;
        const q = new THREE.Quaternion().setFromAxisAngle(up, yaw);
        // Upright props keep their exact uniform scale; slight brightness variance.
        addItem(model, x, y, z0, q, scale, scale, scale, 0.97 + rand() * 0.06);
        spots.push({ x, z: z0, r: footR });
        this.#addContactShadow(x, z0, Math.max(1.4, footR * 1.9), minH);
        return { x, z: z0 };
      }
      return null;
    };

    const propPlan = CC0_PROP_PLAN[mapId] || CC0_PROP_PLAN[0];
    const placedFirepits = [];
    const propX = (lp, z) => {
      if (lp.roadSide !== undefined) {
        const riverX = this.#cityRiverX(z);
        const shift = riverX - centerX(z);
        // Prefer the outer riverside kerb so the lamp line stays outside the
        // ring corridor even when the river bends across the centreline.
        const outer = shift >= 0 ? 1 : -1;
        const side = lp.roadSide === outer ? lp.roadSide : outer;
        return riverX + side * 49.5;
      }
      return centerX(z) + (lp.off || 0);
    };
    const placePropRobust = (model, lp, opts) => {
      let p = placeUpright(model, propX(lp, lp.z), lp.z, opts);
      if (!p) {
        for (const dz of [26, -26, 52, -52, 84, -84]) {
          const z = lp.z + dz;
          p = placeUpright(model, propX(lp, z), z, opts);
          if (p) break;
        }
      }
      return p;
    };
    for (const fp of propPlan.firepits || []) {
      const p = placePropRobust("stone_fire_pit", fp, { scale: fp.scale || 1.4, yawOff: fp.yawOff || 0 });
      if (p) placedFirepits.push(p);
    }
    for (const lp of propPlan.lamps || []) {
      placePropRobust("street_lamp_01", lp, { scale: lp.scale || 1.1, yawOff: lp.yawOff || 0 });
    }

    // ---- 3. boulders / scree along flanks + forest floor ----------------
    const boulderPlan = CC0_BOULDER_PLAN[mapId] || CC0_BOULDER_PLAN[0];
    for (const [model, target] of Object.entries(boulderPlan)) {
      if (!target) continue;
      const params = CC0_BOULDER_PARAMS[model];
      const dims = dimsOf(model);
      let placed = 0;
      let guard = 0;
      const maxGuard = target * 90;
      while (placed < target && guard < maxGuard) {
        guard++;
        let z;
        if (rand() < 0.32) z = 160 - rand() * 1200;
        else z = zoneMaxZ - rand() * zoneSpan;
        const side = rand() < 0.5 ? -1 : 1;
        const off = 30 + rand() * 150;
        const x = centerX(z) + side * off;
        const h = heightAt(x, z);
        if (!(h < rockTop && h > -60)) continue;
        const slope = slopeAt(x, z);
        if (slope < params.minSlope || slope > params.maxSlope) continue;
        const scale = params.minS + rand() * params.spanS;
        const footR = Math.max(dims.hx, dims.hz) * scale * 1.08;
        if (!clearOfCorridor(x, z, footR, 24)) continue;
        if (!spotFree(x, z, footR * 0.9)) continue;
        const yaw = rand() * Math.PI * 2;
        const q = slopeQuat(x, z, yaw, params.tilt).clone();
        const minH = footMin(x, z, yaw, dims.hx, dims.hz, scale, 2);
        const y = minH - params.embed * scale;
        const sv = scale * (params.sy[0] + rand() * (params.sy[1] - params.sy[0]));
        const sh = scale * (params.sxz[0] + rand() * (params.sxz[1] - params.sxz[0]));
        addItem(model, x, y, z, q, sh, sv, sh, 0.88 + rand() * 0.22);
        spots.push({ x, z, r: footR * 0.9 });
        this.#addContactShadow(x, z, Math.max(2.4, footR * 1.25), minH);
        placed++;
      }
    }

    // ---- 4. stumps + fallen branches near the treeline / outer fringes --
    const forestPlan = CC0_FOREST_PLAN[mapId] || CC0_FOREST_PLAN[0];
    let stumpsLeft = forestPlan.stumps;
    let branchesLeft = forestPlan.branches;
    const placeForestPiece = (model, x, z, opts = {}) => {
      const dims = dimsOf(model);
      const scale = opts.scale ?? 1.1 + rand() * 0.7;
      const footR = Math.max(dims.hx, dims.hz) * scale * 1.05;
      if (!clearOfCorridor(x, z, footR, 24)) return null;
      if (!spotFree(x, z, footR * 0.95)) return null;
      const yaw = rand() * Math.PI * 2;
      // Gentle tilt so branch piles follow the ground instead of one end lifting.
      const q = opts.upright
        ? new THREE.Quaternion().setFromAxisAngle(up, yaw)
        : slopeQuat(x, z, yaw, 0.45).clone();
      const minH = footMin(x, z, yaw, dims.hx, dims.hz, scale, 2);
      const y = minH - (opts.embed ?? 0.14) * scale;
      addItem(model, x, y, z, q, scale, scale, scale, 0.9 + rand() * 0.16);
      spots.push({ x, z, r: footR * 0.95 });
      if (opts.shadow !== false) this.#addContactShadow(x, z, Math.max(1.6, footR * 1.35), minH);
      return { x, z };
    };
    if (forestPlan.cluster && placedFirepits.length) {
      const camp = placedFirepits[0];
      const tries = [
        ["tree_stump_01", 4.2, 1.4, { upright: true, scale: 1.35 }],
        ["dry_branches_medium_01", 1.8, 5.2, { scale: 1.35 }],
        ["dry_branches_medium_01", 6.4, -2.2, { scale: 1.2 }],
      ];
      for (const [model, dx, dz, opts] of tries) {
        const isStump = model === "tree_stump_01";
        if (isStump && stumpsLeft <= 0) continue;
        if (!isStump && branchesLeft <= 0) continue;
        const p = placeForestPiece(model, camp.x + dx, camp.z + dz, opts);
        if (p) {
          if (isStump) stumpsLeft--;
          else branchesLeft--;
        }
      }
    }
    const treeline = this.treeline;
    const scatterForest = (model, target, isStump) => {
      const dims = dimsOf(model);
      let placed = 0;
      let guard = 0;
      const maxGuard = Math.max(40, target * 160);
      while (placed < target && guard < maxGuard) {
        guard++;
        const z = zoneMaxZ - rand() * zoneSpan;
        const side = rand() < 0.5 ? -1 : 1;
        const off = mapId === 5 ? 130 + rand() * 130 : 128 + rand() * 330;
        const x = centerX(z) + side * off;
        const h = heightAt(x, z);
        // Forest-floor detail sits around the treeline band (or low outer
        // fringes on Glassfall, whose treeline is the valley floor).
        if (mapId === 5) {
          if (!(h > -80 && h < this.snowline - 60)) continue;
        } else {
          const strict = guard < maxGuard * 0.65;
          if (h < -80) continue;
          if (strict) {
            if (h < treeline - 480 || h > treeline + 70) continue;
          } else if (h > treeline + 90) continue;
        }
        const slope = slopeAt(x, z);
        if (slope < 0.04 || slope > 0.85) continue;
        const scale = isStump ? 1.05 + rand() * 0.75 : 1.05 + rand() * 0.7;
        const footR = Math.max(dims.hx, dims.hz) * scale * 1.05;
        if (!clearOfCorridor(x, z, footR, 24)) continue;
        if (!spotFree(x, z, footR * 0.95)) continue;
        if (placeForestPiece(model, x, z, { scale, upright: isStump, embed: isStump ? 0.12 : 0.17 })) placed++;
      }
    };
    if (stumpsLeft > 0) scatterForest("tree_stump_01", stumpsLeft, true);
    if (branchesLeft > 0) scatterForest("dry_branches_medium_01", branchesLeft, false);

    // ---- 5. build one InstancedMesh per (model, material slot) ----------
    const m4 = new THREE.Matrix4();
    const color = new THREE.Color();
    for (const [model, entry] of byModel) {
      const items = entry.items;
      if (!items.length) continue;
      const geo = createCC0Geometry(model);
      const group = groups[entry.category] || groups.props;
      for (const part of geo.parts) {
        geometries.add(part.geometry);
        const mat = materialFor(part.material, model);
        const mesh = new THREE.InstancedMesh(part.geometry, mat, items.length);
        mesh.name = `cc0-${entry.category}:${model}:${part.material}`;
        mesh.userData = {
          asset: "cc0",
          modelName: model,
          slot: part.material,
          category: entry.category,
          tris: part.tris,
        };
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          m4.compose(it.p, it.q, it.s);
          mesh.setMatrixAt(i, m4);
          color.setRGB(it.br * it.wr, it.br, it.br * it.cb);
          mesh.setColorAt(i, color);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        group.add(mesh);
        meshes.push(mesh);
      }
    }

    // ---- 6. emissive pulses for lantern + ember slots -------------------
    for (const slot of ["lantern", "warning"]) {
      const mat = materials[slot];
      if (!mat || !mat.emissive) continue;
      const isLantern = slot === "lantern";
      pulses.push({
        mat,
        base: mat.emissiveIntensity,
        amp: isLantern ? 0.35 : 0.2,
        speed: isLantern ? 1.8 : 2.4,
        phase: (isLantern ? 0.4 : 1.1) + mapId * 0.27,
      });
    }

    this._cc0 = {
      mapId,
      groups,
      materials: Object.values(materials),
      geometries: [...geometries],
      meshes,
      pulses,
      counts: { rockFaces: facesPlaced, models: byModel.size },
    };
  }

  #buildRocks() {
    // Loose boulders everywhere, faceted shards on the flanks, and a few flat
    // slabs where the walls get very steep - a rock kit instead of one blob.
    const boulder = new THREE.IcosahedronGeometry(1, 0);
    const shard = new THREE.ConeGeometry(1, 3.4, 5);
    shard.translate(0, 1.4, 0);
    const slab = new THREE.BoxGeometry(1.2, 0.5, 1.8);
    const rockTop = this.climate.rockTop ?? 1900;

    this.#placeRocks(boulder, 320 + this.difficulty * 150, { minS: 3, spanS: 12, slopeMin: 0.32, maxH: rockTop });
    this.#placeRocks(shard, 24 + this.difficulty * 12, { minS: 3.5, spanS: 7, slopeMin: 0.7, maxH: rockTop - 120, stretch: [0.8, 1.3] });
    this.#placeRocks(slab, 16 + this.difficulty * 8, { minS: 10, spanS: 14, slopeMin: 0.9, maxH: rockTop - 150, stretch: [0.7, 1.1] });
  }
  // -------------------------------------------- carved cliffs & hoodoos
  // Overhangs, ledges and hoodoos are separate instanced meshes, not edits to
  // the height field: the terrain keeps its cheap heightAt()/collision math
  // while the silhouette gets real relief. Own rng stream, so the rest of the
  // world layout for a seed is unchanged.

  #buildCliffs() {
    // Layered, snow-capped strata outcrops along the corridor flanks: these
    // give the valley walls real rock faces and silhouette breaks instead of
    // floating slabs. Hoodoos return as grounded stacks on gentler shelves.
    const rand = mulberry32((this.seed ^ 0x85ebca6b) >>> 0);
    const rockGeo = makeStrataGeometry(this.palette);
    const snowGeo = makeSnowCapGeometry(this.palette.snow);
    const rockTint = new THREE.Color(this.palette.scree || this.palette.rock).lerp(new THREE.Color(this.palette.rock), 0.35).multiplyScalar(1.7);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, color: 0xffffff });
    const snowMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      flatShading: true,
      color: 0xffffff,
    });

    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const qy = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const pSnow = new THREE.Vector3();
    const m = new THREE.Matrix4();
    const mSnow = new THREE.Matrix4();
    const color = new THREE.Color();
    const e = 9;
    const spanZ = COURSE.terrainFromZ - COURSE.terrainToZ;
    const rockTop = this.climate.rockTop ?? 1950;
    const lm = this.blood.landmark;
    const obs = this.blood.obstacles;
    const nearBlood = (x, z, r) => {
      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        if (!(o.r > 0 || o.top > 0)) continue;
        const dx = o.x - x, dz = o.z - z;
        if (dx * dx + dz * dz < r * r) return true;
      }
      return false;
    };

    const list = [];
    const maxCount = 185 + this.difficulty * 30;
    let guard = 0;
    while (list.length < maxCount && guard < maxCount * 26) {
      guard++;
      const z = COURSE.terrainFromZ - 40 - rand() * (spanZ - 80);
      if (Math.abs(z - lm.z) < 360) continue;
      const side = rand() < 0.5 ? -1 : 1;
      // 72% close to the corridor flanks, rest on mid walls for depth.
      const near = rand() < 0.72;
      const off = near ? 215 + rand() * 390 : 640 + rand() * 760;
      const x = centerX(z) + side * off;
      if (nearBlood(x, z, 80)) continue;
      if (this._lake) {
        const ldx = x - this._lake.x, ldz = z - this._lake.z;
        if (ldx * ldx + ldz * ldz < (this._lake.radius * 1.6) ** 2) continue;
      }
      const h = heightAt(x, z);
      if (h > rockTop) continue;
      const hx = heightAt(x + e, z) - heightAt(x - e, z);
      const hz = heightAt(x, z + e) - heightAt(x, z - e);
      const slope = Math.hypot(hx, hz) / (2 * e);
      if (slope < 0.26) continue;
      // Prefer steeper ground, reject very flat / extreme
      if (rand() > 0.25 + slope * 0.9) continue;

      const hero = near && rand() < 0.14;
      const sx = hero ? 17 + rand() * 9 : 8 + rand() * 11;
      const sz = sx * (0.58 + rand() * 0.34);
      const sy = (hero ? 34 + rand() * 22 : 16 + rand() * 24) * (0.8 + Math.min(0.5, slope * 0.4));
      // Ground under the whole footprint: base is sunk below the LOWEST point
      // so the downhill face still emerges from the slope, never floats.
      let minH = h;
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI * 0.5 + 0.4;
        const hs = heightAt(x + Math.cos(a) * sx * 0.8, z + Math.sin(a) * sz * 0.8);
        if (hs < minH) minH = hs;
      }
      const baseY = minH - sy * 0.3;
      // Face the valley (downhill side) with a slight random twist.
      const downX = -hx, downZ = -hz;
      const yaw = Math.atan2(downX, downZ) + (rand() - 0.5) * 0.5;
      nrm.set(-hx, 2 * e, -hz).normalize().lerp(up, 0.62).normalize();
      q.setFromUnitVectors(up, nrm);
      qy.setFromAxisAngle(up, yaw);
      q.multiply(qy);
      p.set(x, baseY, z);
      s.set(sx, sy, sz);
      m.compose(p, q, s);
      // Snow cap sits on the top shelf (lifted along the tilted up axis).
      const upV = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      pSnow.set(x + upV.x * sy * 0.985, baseY + upV.y * sy * 0.985, z + upV.z * sy * 0.985);
      mSnow.compose(pSnow, q, new THREE.Vector3(sx * 0.82, sy * 0.34, sz * 0.82));
      list.push({ m: m.clone(), mSnow: mSnow.clone(), scale: sx, x, z, minH, snow: 0.9 + rand() * 0.2, rockV: 0.86 + rand() * 0.24 });
    }

    if (list.length) {
      const rocks = new THREE.InstancedMesh(rockGeo, mat, list.length);
      const snows = new THREE.InstancedMesh(snowGeo, snowMat, list.length);
      rocks.frustumCulled = false;
      snows.frustumCulled = false;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        rocks.setMatrixAt(i, t.m);
        snows.setMatrixAt(i, t.mSnow);
        color.setRGB(t.rockV, t.rockV, t.rockV);
        rocks.setColorAt(i, color);
        color.setRGB(t.snow, t.snow, t.snow * 1.01);
        snows.setColorAt(i, color);
        if (t.scale > 13) this.#addContactShadow(t.x, t.z, t.scale * 1.15, t.minH);
      }
      this.root.add(rocks, snows);
      this.cliffs.push(rocks, snows);
    }

    // Grounded hoodoo stacks on gentler shelves (a few per map).
    const hoodooGeo = makeHoodooGeometry();
    const hoodooMat = new THREE.MeshStandardMaterial({ map: rockTexture(), normalMap: rockNormalTexture(), normalScale: new THREE.Vector2(0.5, 0.5), color: rockTint, roughness: 1, flatShading: true });
    const hoodooList = [];
    guard = 0;
    const hoodooCount = 14 + this.difficulty * 5;
    while (hoodooList.length < hoodooCount && guard < hoodooCount * 40) {
      guard++;
      const z = COURSE.terrainFromZ - rand() * spanZ;
      const side = rand() < 0.5 ? -1 : 1;
      const x = centerX(z) + side * (320 + rand() * 760);
      const h = heightAt(x, z);
      if (h > rockTop - 80) continue;
      const slope = slopeAt(x, z);
      if (slope < 0.14 || slope > 0.85) continue;
      const sx = 5 + rand() * 8;
      const sy = sx * (1.0 + rand() * 1.0);
      const sz = sx * (0.7 + rand() * 0.45);
      const foot = sx * 0.9;
      let minH = h;
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI * 0.5;
        const hs = heightAt(x + Math.cos(a) * foot, z + Math.sin(a) * foot);
        if (hs < minH) minH = hs;
      }
      hoodooList.push({ x, z, sx, sy, sz, baseY: minH - sy * 0.16, yaw: rand() * Math.PI * 2 });
    }
    if (hoodooList.length) {
      const mesh = new THREE.InstancedMesh(hoodooGeo, hoodooMat, hoodooList.length);
      mesh.frustumCulled = false;
      for (let i = 0; i < hoodooList.length; i++) {
        const t = hoodooList[i];
        p.set(t.x, t.baseY, t.z);
        q.setFromAxisAngle(up, t.yaw);
        s.set(t.sx, t.sy, t.sz);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        const v = 0.88 + rand() * 0.22;
        color.setRGB(v, v, v);
        mesh.setColorAt(i, color);
        this.#addContactShadow(t.x, t.z, t.sx * 1.2, t.baseY);
        if (t.sx > 7) this.#addCollider({ x: t.x, z: t.z, r: t.sx * 0.9, top: t.sy * 2.6, kind: "hoodoo" });
      }
      this.root.add(mesh);
      this.cliffs.push(mesh);
    }
  }
  // ======================================================================
  // Blood-driven entities: rings, obstacles, hazard zones, secrets, finish.
  // Coordinates come straight from the 768-float packet; renders only.
  // ======================================================================

  #courseZ(f) {
    return COURSE.startZ - this.courseLength * f;
  }

  #ringPathX(z) {
    return centerX(z);
  }

  ringPathX(z) {
    return this.#ringPathX(z);
  }

  // ---- rings -------------------------------------------------------------
  #buildRings() {
    const rings = this.blood.rings;
    const N = rings.length;
    const landmarkColor = this.theme === "city" ? 0xff4fda : this.theme === "glacier" ? 0x66e6ff : 0xffd15a;
    const colors = { 0: 0xff9a30, 1: 0xff3a2a, 2: 0x2fd6ff, 3: landmarkColor };
    this._ringKindColors = colors;
    this._ringActive = new Uint8Array(N);
    this._ringKey = new Int16Array(N).fill(-1);

    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const batch = new THREE.InstancedMesh(new THREE.TorusGeometry(13, 0.92, 10, 48), mat, N);
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._ringBatch = batch;
    this.root.add(batch);

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const inner = new THREE.InstancedMesh(new THREE.TorusGeometry(11.5, 0.28, 6, 40), innerMat, N);
    inner.frustumCulled = false;
    inner.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._ringInner = inner;
    this.root.add(inner);

    // Thin outer halo ring for a prettier, layered gate silhouette.
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.InstancedMesh(new THREE.TorusGeometry(15.0, 0.16, 4, 40), outerMat, N);
    outer.frustumCulled = false;
    outer.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._ringOuter = outer;
    this.root.add(outer);

    // Additive halo glow as one Points draw call.
    const haloGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(N * 3);
    const hColor = new Float32Array(N * 3);
    const hSize = new Float32Array(N);
    const hAlpha = new Float32Array(N);
    haloGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    haloGeo.setAttribute("aColor", new THREE.BufferAttribute(hColor, 3).setUsage(THREE.DynamicDrawUsage));
    haloGeo.setAttribute("aSize", new THREE.BufferAttribute(hSize, 1).setUsage(THREE.DynamicDrawUsage));
    haloGeo.setAttribute("aAlpha", new THREE.BufferAttribute(hAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    const haloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { uTime: { value: 0 }, uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uTime;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float pulse = 0.88 + 0.12 * sin(uTime * 2.6 + position.z * 0.012);
          gl_PointSize = clamp(aSize * uScale / max(-mv.z, 1.0) * pulse, 0.0, 520.0);
          vColor = aColor;
          vAlpha = aAlpha * pulse;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d);
          a = a * a * 0.55 + smoothstep(0.42, 0.0, d) * 0.45;
          gl_FragColor = vec4(vColor * 1.25, a * vAlpha);
        }
      `,
    });
    const halo = new THREE.Points(haloGeo, haloMat);
    halo.frustumCulled = false;
    halo.renderOrder = 4;
    this.root.add(halo);
    this._halo = {
      points: halo, geo: haloGeo, mat: haloMat,
      pos: positions, col: hColor, size: hSize, alpha: hAlpha,
      posAttr: haloGeo.attributes.position,
      colAttr: haloGeo.attributes.aColor,
      sizeAttr: haloGeo.attributes.aSize,
      alphaAttr: haloGeo.attributes.aAlpha,
    };
    const color = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const ring = rings[i];
      color.setHex(colors[ring.kind] ?? colors[0]).multiplyScalar(1.22);
      batch.setColorAt(i, color);
      inner.setColorAt(i, color);
      outer.setColorAt(i, color);
      _m1.makeScale(0, 0, 0);
      batch.setMatrixAt(i, _m1);
      inner.setMatrixAt(i, _m1);
      outer.setMatrixAt(i, _m1);
    }
    batch.instanceColor.needsUpdate = true;
    inner.instanceColor.needsUpdate = true;
    outer.instanceColor.needsUpdate = true;
    this._ringNext = 0;
  }

  #syncRings(snap, now) {
    const batch = this._ringBatch;
    const inner = this._ringInner;
    const outer = this._ringOuter;
    const halo = this._halo;
    if (!batch || !halo) return;
    const N = this.blood.rings.length;
    const next = Math.round(snap[29] || 0);
    const color = new THREE.Color();
    let dirtyMat = false;
    let dirtyCol = false;
    for (let i = 0; i < N; i++) {
      const o = 64 + i * 6;
      const x = snap[o], y = snap[o + 1], z = snap[o + 2], r = snap[o + 3];
      const kind = Math.round(snap[o + 4]);
      const isNext = snap[o + 5] > 0.5;
      const active = r > 0.01 && z >= this.finishZ - 8;
      const passed = i < next;
      const base = this._ringKindColors[kind] ?? this._ringKindColors[0];
      const key = (kind & 3) | (isNext ? 4 : 0) | (passed ? 8 : 0) | (active ? 16 : 0);
      this._ringActive[i] = active ? 1 : 0;
      if (active) {
        const sc = r / 13;
        _v1.set(x, y, z);
        _q1.setFromAxisAngle(_yAxis, this.blood.rings[i].yaw || 0);
        _v2.set(sc, sc, sc);
        _m1.compose(_v1, _q1, _v2);
        batch.setMatrixAt(i, _m1);
        _v2.set(sc * 0.97, sc * 0.97, sc * 0.97);
        _m1.compose(_v1, _q1, _v2);
        inner.setMatrixAt(i, _m1);
        if (outer) {
          _v2.set(sc, sc, sc);
          _m1.compose(_v1, _q1, _v2);
          outer.setMatrixAt(i, _m1);
        }
      } else {
        _m1.makeScale(0, 0, 0);
        batch.setMatrixAt(i, _m1);
        inner.setMatrixAt(i, _m1);
        if (outer) outer.setMatrixAt(i, _m1);
      }
      if (key !== this._ringKey[i]) {
        this._ringKey[i] = key;
        const bright = !active ? 0.0 : isNext ? 1.95 : passed ? 0.28 : 1.0;
        color.setHex(base).multiplyScalar(1.25 * Math.max(0.01, bright));
        batch.setColorAt(i, color);
        inner.setColorAt(i, color.setHex(base).multiplyScalar(1.55 * Math.max(0.01, bright)));
        if (outer) outer.setColorAt(i, color.setHex(base).multiplyScalar(1.15 * Math.max(0.01, bright)));
        dirtyCol = true;
      }
      halo.pos[i * 3] = x;
      halo.pos[i * 3 + 1] = y;
      halo.pos[i * 3 + 2] = z;
      color.setHex(base);
      halo.col[i * 3] = color.r;
      halo.col[i * 3 + 1] = color.g;
      halo.col[i * 3 + 2] = color.b;
      halo.size[i] = active ? r * 4.2 * (isNext ? 1.16 : 1.0) : 0;
      halo.alpha[i] = !active ? 0 : passed ? 0.05 : isNext ? 0.5 : 0.24;
    }
    batch.instanceMatrix.needsUpdate = true;
    inner.instanceMatrix.needsUpdate = true;
    if (outer) outer.instanceMatrix.needsUpdate = true;
    if (dirtyCol) {
      batch.instanceColor.needsUpdate = true;
      inner.instanceColor.needsUpdate = true;
      if (outer) outer.instanceColor.needsUpdate = true;
    }
    halo.posAttr.needsUpdate = true;
    halo.colAttr.needsUpdate = true;
    halo.sizeAttr.needsUpdate = true;
    halo.alphaAttr.needsUpdate = true;
    batch.material.color.setScalar(0.95 + Math.sin(now * 2.6) * 0.08);
    halo.mat.uniforms.uTime.value = now;
    this._ringNext = next;
  }

  // ---- obstacles (pillars / rotors / ice spires / city towers) -----------
  #buildObstacles() {
    const obs = this.blood.obstacles;
    const parts = this._obsParts;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (!(o.r > 0 || o.top > 0)) continue;
      if (o.z < this.finishZ - 40 || o.z > COURSE.startZ + 160) continue;
      if (o.kind === 0) parts.pillars.push(i);
      else if (o.kind === 1) parts.rotors.push(i);
      else if (o.kind === 2) parts.spires.push(i);
      else if (o.kind === 3) parts.towers.push(i);
    }
    const dynamic = { usage: THREE.DynamicDrawUsage };
    const warningColor = this.theme === "glacier" ? 0x8fe8ff : this.theme === "city" ? 0xff5cb0 : 0xff7a36;
    const warnMat = new THREE.MeshBasicMaterial({ color: warningColor, toneMapped: false });

    // Pillars: rock monoliths with a warning band and beacon crystal.
    this._pillars = null;
    if (parts.pillars.length) {
      const n = parts.pillars.length;
      const geo = makePillarGeometry(this.palette);
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0, flatShading: true });
      const body = new THREE.InstancedMesh(geo, mat, n);
      const bandGeo = new THREE.CylinderGeometry(1.0, 1.02, 1, 12, 1, true);
      const bands = new THREE.InstancedMesh(bandGeo, warnMat, n);
      const beacons = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), warnMat, n);
      for (const mesh of [body, bands, beacons]) {
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.root.add(mesh);
      }
      this._pillars = { body, bands, beacons, idx: parts.pillars };
    }

    // Ice spires: Blender icicle_pillar monoliths (rock column, snow cap,
    // icicles, warning band + beacon tip), instanced per material slot.
    this._spires = null;
    if (parts.spires.length) {
      const n = parts.spires.length;
      const meshes = this.#modelInstances({
        model: "icicle_pillar",
        base: "ice-spires",
        count: n,
        variant: "spire",
        nameOf: (slot) => (slot === "ice" ? "ice-spires" : `ice-spires:${slot}`),
        frustumCulled: false,
      });
      const rock = meshes.find((m) => m.userData.slot === "stone");
      const ice = meshes.find((m) => m.userData.slot === "ice");
      const beacon = meshes.find((m) => m.userData.slot === "warning");
      for (const mesh of meshes) this.root.add(mesh);
      this._spires = { rock, ice, beacon, body: ice, meshes, idx: parts.spires };
    }

    // City towers: curtain-wall glass boxes with crown, roof, antenna, neon.
    this._towers = null;
    if (parts.towers.length) {
      const n = parts.towers.length;
      const box = new THREE.BoxGeometry(1, 1, 1);
      box.translate(0, 0.5, 0);
      const wallMat = makeCurtainWallMaterial();
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x39424e, roughness: 0.55, metalness: 0.4 });
      const roofSnowMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.palette.snow).multiplyScalar(0.86), roughness: 0.84, metalness: 0.02 });
      const antennaGeo = new THREE.CylinderGeometry(0.8, 1.8, 1, 5);
      antennaGeo.translate(0, 0.5, 0);
      const tower = new THREE.InstancedMesh(box, wallMat, n);
      const crown = new THREE.InstancedMesh(box, wallMat, n);
      const roof = new THREE.InstancedMesh(box, roofSnowMat, n);
      const antenna = new THREE.InstancedMesh(antennaGeo, darkMat, n);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const beacon = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), beaconMat, n);
      const neon = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
      const neonCols = [0x7a2e68, 0x247a97, 0x8f5a2c];
      const beaconCols = [0xff4d5a, 0x4de0ff];
      const c = new THREE.Color();
      for (let k = 0; k < n; k++) {
        c.setHex(neonCols[k % 3]);
        neon.setColorAt(k, c);
        c.setHex(beaconCols[k % 2]);
        beacon.setColorAt(k, c);
      }
      for (const mesh of [tower, crown, roof, antenna, beacon, neon]) {
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.root.add(mesh);
      }
      this._towers = { tower, crown, roof, antenna, beacon, neon, idx: parts.towers };
    }

    // Rotors: Blender-modelled turbine fans (swept airfoil blades with warning
    // bands + ice caps, lathe shroud with struts/collar/light ring, spinner hub
    // with beacon) + the additive swept-arc danger disc. Rotor angle and live
    // drifting centre mirror the Blood collision test exactly. Rotors are
    // grouped into small z-buckets with individual culling spheres so far
    // groups are frustum-culled instead of drawing ~94k tris every frame.
    this._rotors = null;
    if (parts.rotors.length) {
      const n = parts.rotors.length;
      const fan = this.#fanTheme();
      const width = this.header.width || 1;
      const discMat = makeFanDiscMaterial(fan);
      const discGeo = new THREE.CircleGeometry(1.0, 40);
      const order = parts.rotors.slice().sort((a, b) => this.blood.obstacles[a].z - this.blood.obstacles[b].z);
      const BUCKET = 5;
      const buckets = [];
      const meshes = [];
      let primaryDisc = null;
      for (let start = 0, b = 0; start < n; start += BUCKET, b++) {
        const idx = order.slice(start, start + BUCKET);
        const m = idx.length;
        const tag = b === 0 ? "" : `-b${b}`;
        const bladeBase = `rotor-blades${tag}`;
        const shroudBase = `rotor-shrouds${tag}`;
        const hubBase = `rotor-hubs${tag}`;
        // Triangle budget: the small dark bolt/collar slots and the blade ice
        // cap (plus the thin shroud light ring) are omitted from the instanced
        // fan set (keeps the modelled silhouette, warning bands, struts, hub
        // boss and hub cyan beacon while holding the 20-rotor cost at
        // ~2.8k tris/rotor). See qa-shots/blender-v4 perf tables.
        const blades = this.#modelInstances({
          model: "fan_blade", base: bladeBase, count: m * 3, variant: "fan", slots: ["metal", "warning"],
          nameOf: (slot, i) => (i === 0 ? bladeBase : `${bladeBase}:${slot}`),
          frustumCulled: true,
        });
        const shrouds = this.#modelInstances({
          model: "fan_shroud", base: shroudBase, count: m, variant: "fan", slots: ["metal", "warning"],
          rotateX: _FAN_FACE_FLIP,
          nameOf: (slot, i) => (i === 0 ? shroudBase : `${shroudBase}:${slot}`),
          frustumCulled: true,
        });
        const hubs = this.#modelInstances({
          model: "fan_hub", base: hubBase, count: m, variant: "fan", slots: ["metal", "warning", "cyan"],
          rotateX: _FAN_FACE_FLIP,
          nameOf: (slot, i) => (i === 0 ? hubBase : `${hubBase}:${slot}`),
          frustumCulled: true,
        });
        const disc = new THREE.InstancedMesh(discGeo, discMat, m);
        disc.name = b === 0 ? "rotor-danger-discs" : `rotor-danger-discs-b${b}`;
        disc.userData = { asset: "shader", role: "rotor-danger-disc" };
        disc.renderOrder = 4;
        disc.frustumCulled = true;
        disc.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (!primaryDisc) primaryDisc = disc;
        // One padded bounding sphere for the bucket (covers live drift + r).
        let cx = 0, cy = 0, cz = 0, maxR = 0;
        for (const i of idx) {
          const o = this.blood.obstacles[i];
          cx += o.x; cy += o.y; cz += o.z;
        }
        cx /= m; cy /= m; cz /= m;
        for (const i of idx) {
          const o = this.blood.obstacles[i];
          const dx = o.x - cx + 22 * width, dy = o.y - cy + 13, dz = o.z - cz;
          maxR = Math.max(maxR, Math.hypot(dx, dy, dz) + o.r * 1.22);
        }
        const sphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), maxR + 28);
        for (const im of [...blades, ...shrouds, ...hubs, disc]) {
          im.boundingSphere = sphere;
          this.root.add(im);
          meshes.push(im);
        }
        buckets.push({ idx, blades, shrouds, hubs, disc, sphere });
      }
      this._rotors = { buckets, discMat, disc: primaryDisc, meshes, idx: order };
    }
    // Grounding contact shadows for the static Blood obstacles.
    for (const i of parts.pillars) {
      const o = obs[i];
      this.#addContactShadow(o.x, o.z, Math.max(10, o.r * 1.8));
    }
    for (const i of parts.spires) {
      const o = obs[i];
      this.#addContactShadow(o.x, o.z, Math.max(10, o.r * 1.6));
    }
    for (const i of parts.towers) {
      const o = obs[i];
      this.#addContactShadow(o.x, o.z, Math.max(40, o.r * 2.6));
    }
    this._obsCache = new Float32Array(this.blood.obstacles.length * 8).fill(NaN);
  }

  // Menu vista: hide the hazard obstacles so the hero flyer and scenery read
  // cleanly; the simulation is idle and nothing can be hit.
  setObstaclesVisible(visible) {
    const set = (o) => {
      if (!o) return;
      if (o.meshes) {
        for (const m of o.meshes) m.visible = visible;
      }
      for (const k of ["body", "bands", "beacons", "shards", "tower", "crown", "roof", "antenna", "beacon", "neon", "arms", "inner", "hubs", "shroud", "tips", "cores", "disc"]) {
        if (o[k]) o[k].visible = visible;
      }
    };
    set(this._pillars);
    set(this._spires);
    set(this._towers);
    set(this._rotors);
  }

  #syncStaticObstacles(snap) {
    const parts = this._obsParts;
    const color = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const e = new THREE.Euler();
    const sl = (i) => 256 + i * 8;

    // Pillars. Per-map silhouette tuning keeps the Blood obstacle centres,
    // radii and collision heights untouched while giving the static pillars
    // their own read: Needle Ridge is taller/slimmer, Redhorn is warmer, and
    // Gale Pass pillars lean away from the wind side with phase.
    const pl = this._pillars;
    if (pl) {
      const needleSlim = this.mapId === 1 ? 0.86 : 1;
      const needleTall = this.mapId === 1 ? 1.12 : 1;
      const galeLean = this.mapId === 4;
      const warmPillars = this.mapId === 3;
      for (let k = 0; k < pl.idx.length; k++) {
        const o = sl(pl.idx[k]);
        const x = snap[o], y = snap[o + 1], z = snap[o + 2], r = snap[o + 3], top = snap[o + 4], phase = snap[o + 5];
        const baseY = y - 5;
        const h = Math.max(8, top + 5) * needleTall;
        const lean = galeLean ? -phase * 0.55 : 0;
        const axisX = -Math.sin(lean) * Math.cos(phase);
        const axisY = Math.cos(lean);
        const axisZ = Math.sin(lean) * Math.sin(phase);
        e.set(0, phase, lean);
        _q1.setFromEuler(e);
        _v1.set(x, baseY, z);
        _v2.set(r * 1.06 * needleSlim, h, r * 1.06 * needleSlim);
        _m1.compose(_v1, _q1, _v2);
        pl.body.setMatrixAt(k, _m1);
        const bandOff = h * 0.64;
        _v1.set(x + axisX * bandOff, baseY + axisY * bandOff, z + axisZ * bandOff);
        _v2.set(r * 0.5 * needleSlim, Math.min(3.2, Math.max(1.6, h * 0.035)), r * 0.5 * needleSlim);
        _m1.compose(_v1, _q1, _v2);
        pl.bands.setMatrixAt(k, _m1);
        const beaconOff = h + r * 0.45;
        _v1.set(x + axisX * beaconOff, baseY + axisY * beaconOff, z + axisZ * beaconOff);
        _q1.setFromEuler(e.set(0.35, phase, 0.3 + lean));
        _v2.set(r * 0.4, r * 0.92, r * 0.4);
        _m1.compose(_v1, _q1, _v2);
        pl.beacons.setMatrixAt(k, _m1);
        const pv = 0.9 + 0.1 * Math.sin(pl.idx[k] * 1.7);
        if (warmPillars) color.setRGB(pv * 1.08, pv * 0.84, pv * 0.7);
        else if (this.mapId === 1) color.setRGB(pv * 0.94, pv * 0.98, pv * 1.04);
        else if (galeLean) color.setRGB(pv * 0.95, pv * 0.98, pv * 1.03);
        else color.setRGB(pv, pv, pv);
        pl.body.setColorAt(k, color);
      }
      pl.body.instanceMatrix.needsUpdate = true;
      pl.bands.instanceMatrix.needsUpdate = true;
      pl.beacons.instanceMatrix.needsUpdate = true;
      if (pl.body.instanceColor) pl.body.instanceColor.needsUpdate = true;
    }

    // Ice spires (Blender icicle_pillar)
    const sp = this._spires;
    if (sp) {
      for (let k = 0; k < sp.idx.length; k++) {
        const i = sp.idx[k];
        const o = sl(i);
        const x = snap[o], y = snap[o + 1], z = snap[o + 2], r = snap[o + 3], top = snap[o + 4], phase = snap[o + 5];
        const baseY = y - 4;
        const h = Math.max(10, top + 4);
        // icicle_pillar: 7.06 m tall, ~1.5 m base radius; scale to Blood r/h.
        e.set(0, phase, 0);
        _q1.setFromEuler(e);
        _v1.set(x, baseY, z);
        _v2.set(r * 0.72, h / 7.06, r * 0.72);
        _m1.compose(_v1, _q1, _v2);
        for (const m of sp.meshes) m.setMatrixAt(k, _m1);
        const sv = 0.9 + 0.1 * Math.sin(i * 2.1);
        color.setRGB(sv * 0.94, sv * 0.99, sv);
        sp.ice.setColorAt(k, color);
      }
      for (const m of sp.meshes) m.instanceMatrix.needsUpdate = true;
      if (sp.ice.instanceColor) sp.ice.instanceColor.needsUpdate = true;
    }

    // City towers
    const tw = this._towers;
    if (tw) {
      for (let k = 0; k < tw.idx.length; k++) {
        const i = tw.idx[k];
        const o = sl(i);
        const x = snap[o], y = snap[o + 1], z = snap[o + 2], r = snap[o + 3], top = snap[o + 4];
        const baseY = y - 70;
        const h = Math.max(60, top + 70);
        const w = r * 1.75;
        e.set(0, 0, 0);
        _q1.identity();
        _v1.set(x, baseY, z);
        _v2.set(w, h, w);
        _m1.compose(_v1, _q1, _v2);
        tw.tower.setMatrixAt(k, _m1);
        // Setback crown.
        const h2 = h * 0.2;
        const w2 = w * 0.64;
        _v1.set(x, baseY + h, z);
        _v2.set(w2, h2, w2);
        _m1.compose(_v1, _q1, _v2);
        tw.crown.setMatrixAt(k, _m1);
        // Roof slab.
        _v1.set(x, baseY + h + h2, z);
        _v2.set(w2 * 1.04, 3.2, w2 * 1.04);
        _m1.compose(_v1, _q1, _v2);
        tw.roof.setMatrixAt(k, _m1);
        // Antenna + beacon.
        const ah = 20 + (i % 4) * 7;
        _v1.set(x, baseY + h + h2 + 3, z);
        _v2.set(1.7, ah, 1.7);
        _m1.compose(_v1, _q1, _v2);
        tw.antenna.setMatrixAt(k, _m1);
        _v1.set(x, baseY + h + h2 + 3 + ah + 6, z);
        _v2.set(4.5, 7.5, 4.5);
        _m1.compose(_v1, _q1, _v2);
        tw.beacon.setMatrixAt(k, _m1);
        // Slim vertical neon accent strip on alternating faces.
        const sideX = i % 2 ? 1 : -1;
        _v1.set(x + sideX * (w * 0.5 + 0.2), baseY + h * 0.58, z);
        _v2.set(0.55, h * 0.3, 1.3);
        _m1.compose(_v1, _q1, _v2);
        tw.neon.setMatrixAt(k, _m1);
      }
      for (const mesh of [tw.tower, tw.crown, tw.roof, tw.antenna, tw.beacon, tw.neon]) {
        mesh.instanceMatrix.needsUpdate = true;
      }
      if (tw.beacon.instanceColor) tw.beacon.instanceColor.needsUpdate = true;
      if (tw.neon.instanceColor) tw.neon.instanceColor.needsUpdate = true;
    }
  }

  // Theme overrides for the shared Blender model material slots. `tint`
  // multiplies the palette base colour; `color` replaces it (accent slots such
  // as the red-orange warning paint are re-hued directly per theme).
  #modelTheme() {
    if (this.theme === "city") {
      return {
        metal: { tint: 0xb6c4d8, roughness: 0.32, metalness: 0.68 },
        dark: { tint: 0xc2ccda, roughness: 0.44, metalness: 0.6 },
        warning: { color: 0xff58b4, emissive: 0xff38a4, emissiveIntensity: 0.34 },
        cyan: { color: 0x93efff, emissive: 0x35dcff, emissiveIntensity: 1.05 },
        ice: { tint: 0xd8e8f8, roughness: 0.18, metalness: 0.12 },
        emissive: { emissiveIntensity: 1.12 },
        canvas: { tint: 0xb9a8e0, roughness: 0.5, metalness: 0.24 },
        lamp: { emissiveIntensity: 2.1 },
        tail: { emissiveIntensity: 1.6 },
      };
    }
    if (this.theme === "glacier") {
      return {
        metal: { tint: 0xe4f5ff, roughness: 0.26, metalness: 0.42, emissive: 0x0d3046, emissiveIntensity: 0.28 },
        dark: { tint: 0xcfe3f2, roughness: 0.46, metalness: 0.42 },
        warning: { color: 0x63e6ff, emissive: 0x35c9ff, emissiveIntensity: 0.5 },
        cyan: { color: 0xc2f5ff, emissive: 0x6fe6ff, emissiveIntensity: 1.15 },
        ice: { tint: 0xf0faff, roughness: 0.14, metalness: 0.06, emissive: 0x0f3d58, emissiveIntensity: 0.22 },
        emissive: { emissiveIntensity: 1.18 },
        canvas: { tint: 0xdff4ff, roughness: 0.64, metalness: 0.06, emissive: 0x0a2230, emissiveIntensity: 0.22 },
      };
    }
    return {
      metal: { tint: 0xfff2e0, roughness: 0.5, metalness: 0.35 },
      dark: { tint: 0xddd2c2, roughness: 0.55, metalness: 0.38 },
      warning: { emissiveIntensity: 0.26 },
      cyan: { color: 0xffcf8e, emissive: 0xffa64a, emissiveIntensity: 0.95 },
      ice: { tint: 0xf2f8ff, roughness: 0.2, metalness: 0.08 },
      emissive: { emissiveIntensity: 1.2 },
      canvas: { tint: 0xfff0d8, roughness: 0.7, metalness: 0.04 },
      enamel: { tint: 0xfff7ee },
    };
  }

  #slotMat(slot, variant = "", extra = {}) {
    const cfg = this.#modelTheme()[slot] || {};
    return this.blender.getMat(`${this.theme}:${slot}:${variant}`, slot, { ...cfg, ...extra });
  }

  // One InstancedMesh per material slot for a Blender model, themed material
  // factory + optional custom names. Fastest path for all instanced systems.
  #modelInstances({ model, base, count, variant = model, extra = null, nameOf = null, ...rest }) {
    return this.blender.slotInstances({
      model,
      base,
      count,
      material: (slot) => this.#slotMat(slot, variant, extra ? extra(slot) : {}),
      nameOf: nameOf || ((slot, i) => (i === 0 ? base : `${base}:${slot}`)),
      ...rest,
    });
  }

  // Theme kit for the engineered fan turbines (danger-disc shader palette).
  #fanTheme() {
    if (this.theme === "city") {
      return { metal: 0x8ea2ba, dark: 0x232c38, accent: 0xff58b4, accent2: 0x9feeff, roughness: 0.28, metalness: 0.74 };
    }
    if (this.theme === "glacier") {
      return { metal: 0x9ed2e8, dark: 0x223f59, accent: 0x8fe8ff, accent2: 0xc2f5ff, roughness: 0.2, metalness: 0.34, emissive: 0x1a5878, emissiveIntensity: 0.35 };
    }
    return { metal: 0xa89a84, dark: 0x2f2822, accent: 0xff7a36, accent2: 0xffcf8e, roughness: 0.52, metalness: 0.36 };
  }

  #syncRotors(snap, runTime) {
    const rt = this._rotors;
    if (!rt) return;
    const width = this.header.width || 1;
    for (let bi = 0; bi < rt.buckets.length; bi++) {
      const bk = rt.buckets[bi];
      for (let k = 0; k < bk.idx.length; k++) {
        const o = 256 + bk.idx[k] * 8;
        const ox = snap[o], oy = snap[o + 1], oz = snap[o + 2], r = snap[o + 3];
        const phase = snap[o + 5], spin = snap[o + 6];
        // Mirrors the Blood core's live drifting rotor center exactly.
        const x = ox + Math.sin(runTime * 0.52 + phase * 1.9) * 22 * width;
        const y = oy + Math.cos(runTime * 0.43 + phase * 1.3) * 13;
        const z = oz;
        const angle = phase + runTime * spin;
        // 3 Blender fan_blade instances per rotor (+X radial, uniform scale r).
        for (let a = 0; a < 3; a++) {
          _q1.setFromAxisAngle(_rotorZ, angle + a * 2.0943951023931953);
          _v1.set(x, y, z);
          _v2.set(r, r, r);
          _m1.compose(_v1, _q1, _v2);
          for (const im of bk.blades) im.setMatrixAt(k * 3 + a, _m1);
        }
        // fan_shroud: static orientation, scaled by r (geometry pre-flipped +Z).
        _q1.identity();
        _v1.set(x, y, z);
        _v2.set(r, r, r);
        _m1.compose(_v1, _q1, _v2);
        for (const im of bk.shrouds) im.setMatrixAt(k, _m1);
        // fan_hub: spinner + beacon spins with the blades (old 1.25x hub spin).
        _q1.setFromAxisAngle(_rotorZ, angle * 1.25);
        _m1.compose(_v1, _q1, _v2);
        for (const im of bk.hubs) im.setMatrixAt(k, _m1);
        // Additive swept-arc danger disc rotates with the blade root angle.
        _q1.setFromAxisAngle(_rotorZ, angle);
        _v1.set(x, y, z + r * 0.045);
        _v2.set(r * 1.04, r * 1.04, 1);
        _m1.compose(_v1, _q1, _v2);
        bk.disc.setMatrixAt(k, _m1);
      }
      for (const im of bk.blades) im.instanceMatrix.needsUpdate = true;
      for (const im of bk.shrouds) im.instanceMatrix.needsUpdate = true;
      for (const im of bk.hubs) im.instanceMatrix.needsUpdate = true;
      bk.disc.instanceMatrix.needsUpdate = true;
    }
  }

  // ---- hazard zones ------------------------------------------------------
  #buildHazardZones() {
    const kind = this.header.hazardKind;
    const zones = this.blood.hazards.filter((h) => h.z >= this.finishZ - 20 && h.z <= COURSE.terrainFromZ);
    this.hazardZones = zones;
    this._hazardKind = kind;
    this.hazardStreakMat = null;
    this.hazardPuffMat = null;
    this._fallingChunks = [];

    if (kind === 0 || kind === 2) {
      // Thermals rise (kind 0); cold sinks fall (kind 2).
      const rise = kind === 0;
      const positions = [];
      const seeds = [];
      const heights = [];
      const radii = [];
      const rand = mulberry32((this.seed ^ 0x4f1bbcdc) >>> 0);
      for (let zi = 0; zi < zones.length; zi++) {
        const h = zones[zi];
        const baseY = Math.max(h.y, heightAt(h.x, h.z));
        for (let k = 0; k < 44; k++) {
          positions.push(h.x, baseY, h.z);
          seeds.push(rand());
          heights.push(rise ? 300 : 360);
          radii.push(h.r || 74);
        }
      }
      if (!positions.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
      geo.setAttribute("aHeight", new THREE.Float32BufferAttribute(heights, 1));
      geo.setAttribute("aRadius", new THREE.Float32BufferAttribute(radii, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(rise ? 0xffb15c : 0x8fd0ff) } },
        vertexShader: /* glsl */ `
          attribute float aSeed;
          attribute float aHeight;
          attribute float aRadius;
          uniform float uTime;
          varying float vAlpha;
          void main() {
            float h = fract(aSeed * 5.0 ${rise ? "+" : "-"} uTime * 0.2);
            float ang = aSeed * 6.2831 ${rise ? "+" : "-"} h * 6.5;
            float rr = aRadius * (0.18 + ${rise ? "h" : "(1.0 - h)"} * 0.82);
            vec3 p = position;
            p.x += cos(ang) * rr;
            p.z += sin(ang) * rr;
            p.y += ${rise ? "h" : "(1.0 - h)"} * aHeight;
            vAlpha = sin(h * 3.14159);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp((4.0 + aSeed * 7.0) * (180.0 / max(1.0, -mv.z)), 0.0, 48.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            vec2 d = gl_PointCoord - 0.5;
            float a = smoothstep(0.5, 0.08, length(d)) * vAlpha * ${rise ? "0.34" : "0.26"};
            if (a < 0.01) discard;
            gl_FragColor = vec4(uColor, a);
          }
        `,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.root.add(pts);
      this.hazardPuffMat = mat;
      this._hazardPuffs = pts;
    } else {
      // Lateral corridors: shear (1), rockfall (3), gust (4), canyon (5),
      // icefall (6). Fine additive streak lines moving across the corridor.
      const streakCols = {
        1: 0xdcecff, 3: 0xffc27a, 4: 0xd8f0ff, 5: 0xff8fe0, 6: 0xb6ecff,
      };
      const col = streakCols[kind] ?? 0xdcecff;
      const pos = [];
      const seeds = [];
      const dirs = [];
      const lens = [];
      const ends = [];
      const rand = mulberry32((this.seed ^ 0x5ea12345) >>> 0);
      const perZone = 24;
      for (let zi = 0; zi < zones.length; zi++) {
        const h = zones[zi];
        const dir = zi % 2 === 0 ? 1 : -1; // matches Blood hazard dir parity
        const halfW = (h.width || 64) * 0.95;
        const spreadY = 150;
        for (let k = 0; k < perZone; k++) {
          const x0 = h.x + (rand() * 2 - 1) * 215;
          const y0 = h.y + (rand() * 2 - 1) * spreadY;
          const z0 = h.z + (rand() * 2 - 1) * halfW;
          const seed = rand();
          const len = 16 + rand() * 28;
          pos.push(x0, y0, z0, x0, y0, z0);
          seeds.push(seed, seed);
          dirs.push(dir, dir);
          lens.push(len, len);
          ends.push(0, 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
      geo.setAttribute("aDir", new THREE.Float32BufferAttribute(dirs, 1));
      geo.setAttribute("aLen", new THREE.Float32BufferAttribute(lens, 1));
      geo.setAttribute("aEnd", new THREE.Float32BufferAttribute(ends, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(col) } },
        vertexShader: /* glsl */ `
          attribute float aSeed;
          attribute float aDir;
          attribute float aLen;
          attribute float aEnd;
          uniform float uTime;
          varying float vAlpha;
          void main() {
            float ph = fract(aSeed + uTime * (0.22 + aSeed * 0.16));
            float travel = (ph - 0.5) * 170.0;
            vec3 p = position;
            p.x += aDir * (travel + aEnd * aLen);
            vAlpha = sin(ph * 3.14159);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            gl_FragColor = vec4(uColor, vAlpha * ${kind === 5 ? "0.42" : "0.34"});
          }
        `,
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.frustumCulled = false;
      this.root.add(lines);
      this.hazardStreakMat = mat;
      this._hazardStreakBase = new THREE.Color(col);
      this._hazardLines = lines;

      // Falling boulder / icefall lanes for Rockfall and Icefall maps.
      if (kind === 3 || kind === 6) {
        const ice = kind === 6;
        const per = 4;
        const total = zones.length * per;
        if (total) {
          const chunkGeo = new THREE.IcosahedronGeometry(1, 1);
          const chunkMat = ice
            ? this.#iceMaterial({ roughness: 0.16, metalness: 0.12, emissive: 0x2f86b4, emissiveIntensity: 0.45 })
            : this.#stoneMaterial(new THREE.Color(this.palette.darkRock).lerp(new THREE.Color(this.palette.rock), 0.65));
          const mesh = new THREE.InstancedMesh(chunkGeo, chunkMat, total);
          mesh.frustumCulled = false;
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          this.root.add(mesh);
          const cr = mulberry32((this.seed ^ 0x70ccfa11) >>> 0);
          for (let zi = 0; zi < zones.length; zi++) {
            for (let j = 0; j < per; j++) {
              this._fallingChunks.push({
                zone: zones[zi],
                zi, j,
                phase: cr() * 6.283,
                offX: (cr() * 2 - 1) * 70,
                offZ: (cr() * 2 - 1) * (zones[zi].width || 64) * 0.8,
                size: 5 + cr() * 6,
                spin: 0.6 + cr() * 1.6,
                period: 2.4 + cr() * 1.8,
              });
            }
          }
          this._fallingMesh = mesh;
        }
      }
    }
  }

  #animateHazards(t) {
    if (this.hazardPuffMat) this.hazardPuffMat.uniforms.uTime.value = t;
    if (this.hazardStreakMat) {
      this.hazardStreakMat.uniforms.uTime.value = t;
      if (this._hazardStreakBase) {
        this.hazardStreakMat.uniforms.uColor.value.copy(this._hazardStreakBase).multiplyScalar(0.92 + Math.sin(t * 1.8) * 0.08);
      }
    }
    const mesh = this._fallingMesh;
    if (mesh && this._fallingChunks.length) {
      for (let i = 0; i < this._fallingChunks.length; i++) {
        const c = this._fallingChunks[i];
        const u = (t * (1 / c.period) + c.phase * 0.159) % 1;
        const x = c.zone.x + c.offX + Math.sin(c.phase + t * 0.2) * 6;
        const z = c.zone.z + c.offZ;
        const ground = heightAt(x, z);
        const top = ground + 330;
        const fall = u * u;
        const y = top + (ground + c.size - top) * fall;
        _q1.setFromEuler(_e1.set(t * c.spin + c.phase, t * c.spin * 0.7 + c.phase * 2.0, 0));
        _v1.set(x, y, z);
        const stretch = 1 + fall * 0.8;
        _v2.set(c.size * (0.8 + 0.2 * u), c.size * stretch, c.size * (0.8 + 0.2 * u));
        _m1.compose(_v1, _q1, _v2);
        mesh.setMatrixAt(i, _m1);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---- secrets -----------------------------------------------------------
  #buildSecrets() {
    const crystalGeo = new THREE.OctahedronGeometry(1, 0);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x9fe8ff,
      emissive: 0x3fb7ff,
      emissiveIntensity: 1.9,
      roughness: 0.18,
      metalness: 0.3,
      flatShading: true,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x8fdcff,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const haloMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0x9fe8ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const beamGeo = new THREE.CylinderGeometry(1.4, 3.2, 280, 8, 1, true);
    const rand = mulberry32((this.seed ^ 0x7b1d3c5f) >>> 0);
    for (let i = 0; i < this.blood.secrets.length; i++) {
      const s = this.blood.secrets[i];
      const group = new THREE.Group();
      const crystal = new THREE.Mesh(crystalGeo, crystalMat);
      crystal.scale.set(3, 6.5, 3);
      group.add(crystal);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 130;
      group.add(beam);
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(46);
      group.add(halo);
      group.position.set(s.x, s.y, s.z);
      this.root.add(group);
      this.secrets.push({
        id: `${this.mapId}:${i}`,
        x: s.x, y: s.y, z: s.z,
        group, crystal, halo, beam,
        phase: rand() * Math.PI * 2,
        found: false,
      });
    }
  }

  #syncSecrets(snap) {
    for (let i = 0; i < this.secrets.length; i++) {
      const sec = this.secrets[i];
      const o = 676 + i * 4;
      const x = snap[o], y = snap[o + 1], z = snap[o + 2];
      const found = snap[o + 3] > 0.5;
      sec.x = x; sec.y = y; sec.z = z;
      sec.found = found;
      sec.group.position.set(x, y, z);
      sec.group.visible = !found;
    }
  }

  // ---- finish gate -------------------------------------------------------
  #buildFinishGate() {
    const z = this.finishZ;
    const cx = centerX(z);
    const floor = heightAt(cx, z);
    const topY = floor + 205;
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a3544, roughness: 0.46, metalness: 0.55 });
    const snowMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.palette.snow).multiplyScalar(0.92), roughness: 0.84, metalness: 0.02 });
    const neonA = new THREE.Color(this.theme === "city" ? 0xff5cd8 : this.theme === "glacier" ? 0x9fe8ff : 0xffc46a);
    const neonB = new THREE.Color(this.theme === "city" ? 0x7fe6ff : this.theme === "glacier" ? 0xffffff : 0x7fe6ff);
    const neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const group = new THREE.Group();
    group.name = "finish-gate";

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0);
    const darkBoxes = [];
    const snowBoxes = [];
    const neonBoxes = [];
    const addBox = (list, x, yBase, zz, w, h, d, col) => {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, yBase, zz),
        new THREE.Quaternion(),
        new THREE.Vector3(w, h, d),
      );
      list.push(col ? { m, col } : { m });
    };
    for (const side of [-1, 1]) {
      const lx = cx + side * 104;
      const ly = heightAt(lx, z);
      const baseY = ly - 18;
      const h = topY - baseY + 14;
      addBox(darkBoxes, lx, baseY, z, 22, 34, 22);
      addBox(darkBoxes, lx, baseY + 30, z, 12, h - 30, 12);
      addBox(darkBoxes, lx, topY, z, 22, 12, 22);
      addBox(snowBoxes, lx, topY + 12, z, 23, 3.2, 23);
      for (const dz of [-1, 1]) {
        addBox(neonBoxes, lx - side * 6.4, baseY + h * 0.46 - h * 0.31, z + dz * 6.4, 2.0, h * 0.62, 1.4, dz < 0 ? neonB : neonA);
      }
      for (const wx of [-1, 1]) {
        const fh = 46 + (wx === side ? 12 : 0);
        addBox(darkBoxes, lx + wx * 16, baseY + 4, z, 6, fh, 8);
        addBox(snowBoxes, lx + wx * 16, baseY + 4 + fh, z, 6.6, 2.4, 8.6);
      }
      addBox(neonBoxes, lx, topY + 15, z, 20, 4, 20, neonA);
    }
    addBox(darkBoxes, cx, topY - 1, z, 232, 14, 13);
    addBox(snowBoxes, cx, topY + 12.4, z, 232, 3.0, 14);
    addBox(neonBoxes, cx, topY - 2.9, z - 2, 190, 2.6, 3, neonA);
    addBox(neonBoxes, cx, topY + 4, z - 6.6, 190, 2.0, 2.4, neonB);

    const makeInst = (list, mat, name) => {
      const mesh = new THREE.InstancedMesh(boxGeo, mat, list.length);
      mesh.name = name;
      mesh.frustumCulled = false;
      for (let i = 0; i < list.length; i++) {
        mesh.setMatrixAt(i, list[i].m);
        if (list[i].col) mesh.setColorAt(i, list[i].col);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      group.add(mesh);
      return mesh;
    };
    makeInst(darkBoxes, darkMat, "finish-gate-frame");
    makeInst(snowBoxes, snowMat, "finish-gate-snow");
    makeInst(neonBoxes, neonMat, "finish-gate-neon");

    const curtainMat = new THREE.MeshBasicMaterial({
      color: this.theme === "city" ? 0xff7ad8 : this.theme === "glacier" ? 0x9fe8ff : 0xffd28a,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(188, 120), curtainMat);
    curtain.position.set(cx, topY - 68, z);
    group.add(curtain);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: neonA.getHex(), toneMapped: false }));
    gem.scale.set(6, 13, 6);
    gem.position.set(cx, topY + 26, z);
    group.add(gem);
    this.root.add(group);
    this.finishGate = { group, gem, x: cx, y: topY, z };
  }

  // ---- Blood landmark builders (all seven kinds) -------------------------
  #iceMaterial(opts = {}) {
    return new THREE.MeshStandardMaterial({
      color: this.palette.ice,
      roughness: 0.18,
      metalness: 0.1,
      flatShading: true,
      ...opts,
    });
  }

  // Tall additive horizon beacon (light shaft / spire) placed on a landmark so
  // every signature landmark can be read from 2+ km down the valley.
  #addBeacon(x, y, z, colorHex, height = 560, radius = 12) {
    const geo = new THREE.CylinderGeometry(0.7, radius, height, 12, 6, true);
    geo.translate(0, height / 2, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uTime: { value: 0 },
        uOpacity: { value: 0.52 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDist = length(mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vDist;
        void main() {
          float along = pow(1.0 - vUv.y, 1.85);
          float bands = 0.76 + 0.24 * sin(vUv.y * 26.0 - uTime * 2.2);
          float streak = 0.72 + 0.28 * sin(vUv.x * 37.4 + uTime * 0.7);
          float nearFade = mix(0.26, 1.0, smoothstep(160.0, 700.0, vDist));
          float a = (along * 0.48 + pow(1.0 - vUv.y, 5.0) * 0.42) * bands * streak * uOpacity * nearFade;
          gl_FragColor = vec4(uColor * (1.2 + along * 0.45), a);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    this.root.add(mesh);
    this._beaconMats.push(mat);
    return mesh;
  }

  #beaconColor() {
    if (this.theme === "city") return 0xff6ad0;
    if (this.theme === "glacier") return 0x86e6ff;
    return new THREE.Color(this.palette.snow).lerp(new THREE.Color(this.palette.ice), 0.35).getHex();
  }

  // Visual terrain height: identical to Blood heightAt except for the Mirror
  // Tarn basin carve (decorative landmark recess; collision still uses Blood).
  #visualHeight(x, z) {
    const h = heightAt(x, z);
    const lake = this._lake;
    if (!lake) return h;
    const dx = x - lake.x, dz = z - lake.z;
    const d2 = dx * dx + dz * dz;
    const rOuter = lake.radius * 1.32;
    if (d2 >= rOuter * rOuter) return h;
    const d = Math.sqrt(d2);
    const t = THREE.MathUtils.smoothstep(d, lake.radius * 0.48, rOuter);
    const floorH = Math.min(h, lake.floor);
    return floorH + (h - floorH) * t;
  }

  #buildLandmarks() {
    const lm = this.blood.landmark;
    const builders = {
      0: this.#landmarkIceLake,
      1: this.#landmarkColossalArch,
      2: this.#landmarkHangingGlacier,
      3: this.#landmarkMonolith,
      4: this.#landmarkIceCascade,
      5: this.#landmarkGlassCrown,
      6: this.#landmarkIceBore,
    };
    const build = builders[lm.kind];
    if (!build) return;
    const rand = mulberry32((this.seed ^ 0x9e3779b9) >>> 0);
    build.call(this, lm, rand, { name: this.map?.name || "landmark" });
  }

  // Blender biome signature set pieces: one unmistakable set-piece language per
  // mountain (map-specific hero gates, arches, spires, towers, wrecks), seated
  // on the terrain and kept clear of the Blood ring flight corridor. Decorative
  // only — collisions remain entirely with the Blood core obstacles.
  #buildBiomeSignature() {
    this._biome = createBiomeSignature({
      root: this.root,
      mapId: this.mapId,
      theme: this.theme,
      blood: this.blood,
      heightAt,
      centerX,
      finishZ: this.finishZ,
    });
  }

  // Mirror Tarn: a real recessed basin carved into the visual heightfield,
  // with a fresnel sky-reflecting ice surface, depth gradient, shoreline foam
  // and cracked-ice veins; crystal teethe ring the shore and a frozen spire +
  // horizon beacon mark it from far down the valley.
  #landmarkIceLake(lm, rand, cfg) {
    const lake = this._lake || {
      x: lm.x, z: lm.z, radius: 145,
      level: Math.max(lm.y, heightAt(lm.x, lm.z) + 2),
      floor: heightAt(lm.x, lm.z) - 4,
      baseH: heightAt(lm.x, lm.z),
    };
    const cx = lake.x;
    const z = lake.z;
    const level = lake.level;
    const radius = lake.radius;
    const sky = this.skyPalette || {};
    const R = radius * 1.45;
    const rings = 20;
    const segs = 64;
    const positions = [];
    const depths = [];
    const indices = [];
    // center vertex
    positions.push(cx, level, z);
    depths.push(level - this.#visualHeight(cx, z));
    for (let i = 1; i <= rings; i++) {
      const rr = R * Math.pow(i / rings, 0.92);
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const wx = cx + Math.cos(a) * rr;
        const wz = z + Math.sin(a) * rr;
        positions.push(wx, level, wz);
        depths.push(level - this.#visualHeight(wx, wz));
      }
    }
    for (let j = 0; j < segs; j++) indices.push(0, 1 + ((j + 1) % segs), 1 + j);
    for (let i = 1; i < rings; i++) {
      const r0 = 1 + (i - 1) * segs;
      const r1 = 1 + i * segs;
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        indices.push(r0 + j, r0 + j1, r1 + j);
        indices.push(r0 + j1, r1 + j1, r1 + j);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("aDepth", new THREE.Float32BufferAttribute(depths, 1));
    geo.setIndex(indices);

    const lakeMat = new THREE.ShaderMaterial({
      transparent: false,
      depthWrite: true,
      uniforms: {
        uTime: { value: 0 },
        uSkyTop: { value: (sky.zenith?.isColor ? sky.zenith : new THREE.Color(0x173a78)).clone() },
        uSkyHorizon: { value: (sky.horizon?.isColor ? sky.horizon : new THREE.Color(0xffa763)).clone() },
        uSunColor: { value: (sky.sunColor?.isColor ? sky.sunColor : new THREE.Color(0xffd6a0)).clone() },
        uSunDir: { value: this.sunDir.clone() },
        uIce: { value: new THREE.Color(this.palette.ice) },
        uDeep: { value: new THREE.Color(this.palette.darkRock).lerp(new THREE.Color(this.palette.rock), 0.3) },
        uSnow: { value: new THREE.Color(this.palette.snow) },
      },
      vertexShader: /* glsl */ `
        attribute float aDepth;
        varying vec3 vWorldPos;
        varying float vDepth;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vDepth = aDepth;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSkyTop;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform vec3 uIce;
        uniform vec3 uDeep;
        uniform vec3 uSnow;
        varying vec3 vWorldPos;
        varying float vDepth;
        float h21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fb(vec2 p) { return vn(p) * 0.65 + vn(p * 2.03 + 11.7) * 0.35; }
        void main() {
          if (vDepth < 0.06) discard;
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec2 p = vWorldPos.xz * 0.075;
          float t = uTime * 0.38;
          vec2 rip = vec2(
            vn(p * 2.2 + vec2(t, 0.0)) - 0.5 + (vn(p * 4.7 - vec2(0.0, t * 1.3)) - 0.5) * 0.5,
            vn(p * 2.0 + vec2(3.3, -t)) - 0.5 + (vn(p * 5.1 + vec2(t * 0.9, 8.1)) - 0.5) * 0.5
          );
          vec3 N = normalize(vec3(rip.x * 0.12, 1.0, rip.y * 0.12));
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fres = pow(1.0 - ndv, 4.0);
          float depthT = clamp(vDepth / 8.2, 0.0, 1.0);
          vec3 shallow = mix(uIce, vec3(1.0), 0.12);
          vec3 deep = mix(uIce * 0.45, uSkyTop * 0.9, 0.42) * 0.9;
          vec3 base = mix(shallow, deep, smoothstep(0.05, 0.85, depthT));
          // fresnel sky reflection: horizon warm only at grazing angles, zenith
          // blue across the top-down basin so the ice reads blue, not muddy.
          float upMix = clamp(0.62 + 0.34 * ndv, 0.0, 1.0);
          vec3 skyRef = mix(uSkyHorizon, uSkyTop, upMix);
          vec3 R = reflect(-V, N);
          float glint = pow(max(dot(R, uSunDir), 0.0), 56.0);
          vec3 col = mix(base, skyRef, clamp(0.18 + fres * 0.68, 0.0, 0.9));
          col += uSunColor * glint * 0.85;
          // frozen crack platelets (sparse)
          float cn = fb(vWorldPos.xz * 0.03 + 3.7);
          float crack = pow(1.0 - abs(cn - 0.5) * 9.0, 5.0);
          float cn2 = fb(vWorldPos.xz * 0.072 + 9.1);
          crack = max(crack, pow(1.0 - abs(cn2 - 0.5) * 11.0, 5.0) * 0.45);
          col = mix(col, uSnow * 0.95, clamp(crack * (0.24 - depthT * 0.15), 0.0, 0.3));
          // ice / snow foam band along the shoreline
          float foam = 1.0 - smoothstep(0.0, 0.95, vDepth);
          float foamN = smoothstep(0.42, 0.78, fb(vWorldPos.xz * 0.2 + vec2(uTime * 0.02, 0.0)));
          col = mix(col, mix(uSnow, vec3(1.0), 0.35), clamp(foam * (0.52 + 0.32 * foamN), 0.0, 0.9));
          // shallow rim tint
          col *= 0.94 + 0.06 * smoothstep(0.4, 2.4, vDepth);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const lakeMesh = new THREE.Mesh(geo, lakeMat);
    lakeMesh.name = "landmark-tarn-basin";
    lakeMesh.frustumCulled = false;
    this.root.add(lakeMesh);
    this.lakeMat = lakeMat;

    // Shore crystal teethe (clusters, 3D faceted prisms) seated on the carved rim.
    const clusterGeo = makeIceClusterGeometry(this.palette);
    const crystalMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.15, metalness: 0.08,
      emissive: 0x1d5c84, emissiveIntensity: 0.3, flatShading: true,
    });
    const shardCount = 34;
    const shards = new THREE.InstancedMesh(clusterGeo, crystalMat, shardCount);
    shards.name = "landmark-tarn-ice-shards";
    shards.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    const col = new THREE.Color();
    const shoreH = (wx, wz) => this.#visualHeight(wx, wz);
    let si = 0;
    for (let i = 0; i < shardCount; i++) {
      const a = (i / shardCount) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const rr = radius * (0.52 + rand() * 0.62);
      const wx = cx + Math.cos(a) * rr;
      const wz = z + Math.sin(a) * rr;
      let minH = shoreH(wx, wz);
      for (let k = 0; k < 3; k++) {
        const aa = k * 2.1;
        const hh = shoreH(wx + Math.cos(aa) * 5, wz + Math.sin(aa) * 5);
        if (hh < minH) minH = hh;
      }
      const size = 0.55 + rand() * 1.5;
      p.set(wx, Math.max(level - 0.6, minH) - size * 0.7, wz);
      e.set((rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.35);
      q.setFromEuler(e);
      sc.set(size * (0.7 + rand() * 0.4), size * (0.75 + rand() * 0.55), size * (0.7 + rand() * 0.4));
      m.compose(p, q, sc);
      shards.setMatrixAt(si, m);
      const v = 0.86 + rand() * 0.24;
      col.setRGB(v * 0.95, v * 0.99, v);
      shards.setColorAt(si, col);
      si++;
    }
    shards.count = si;
    this.root.add(shards);

    // Hero frozen spire near the shore + horizon beacon.
    const spire = new THREE.Mesh(clusterGeo, crystalMat);
    spire.name = "landmark-tarn-spire";
    spire.scale.set(7.2, 6.2, 7.2);
    const spA = rand() * Math.PI * 2;
    const spX = cx + Math.cos(spA) * radius * 0.26;
    const spZ = z + Math.sin(spA) * radius * 0.26;
    spire.position.set(spX, level - 2.0, spZ);
    spire.rotation.y = rand() * Math.PI;
    this.root.add(spire);
    this.#addBeacon(spX, level + 34, spZ, this.#beaconColor(), 620, 16);

    this.landmarks.push({
      kind: "iceLake",
      name: cfg.name,
      x: cx, y: level, z,
      gate: { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r },
    });
  }

  // Colossal gate arch over the valley, hung with icicles.
  #landmarkColossalArch(lm, rand, cfg) {
    const cx = lm.gx;
    const z = lm.gz;
    const floor = lm.gy - 125;
    const radius = Math.max(240, (lm.y - lm.gy) + 105); // 380 on Needle Ridge
    const tube = Math.max(34, radius * 0.115);
    const mat = this.#stoneMaterial(this.palette.rock, { flatShading: true });
    const archMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, flatShading: true });
    const arch = new THREE.Mesh(makeArchRibGeometry(radius, tube, this.palette, rand() * 6.28), archMat);
    arch.position.set(cx, floor + 20, z);
    arch.rotation.y = (rand() - 0.5) * 0.18;
    this.root.add(arch);

    // End legs reach down to the valley walls so the arch never floats.
    for (const side of [-1, 1]) {
      const lx = cx + side * radius;
      const baseY = Math.min(floor + 20, heightAt(lx, z)) - 24;
      const top = floor + 28;
      const h = Math.max(40, top - baseY);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(tube * 0.85, tube * 1.4, h, 9), mat);
      leg.position.set(lx, baseY + h / 2, z);
      this.root.add(leg);
      this.#addContactShadow(lx, z, tube * 2.4, baseY);
    }

    // Icicles hanging from the underside of the span.
    const iceMat = this.#iceMaterial({ roughness: 0.22, emissive: 0x1c4c66, emissiveIntensity: 0.25 });
    const icicleGeo = new THREE.ConeGeometry(5, 36, 5);
    icicleGeo.translate(0, -18, 0);
    const icicles = new THREE.InstancedMesh(icicleGeo, iceMat, 22);
    icicles.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 22; i++) {
      const a = Math.PI * (0.1 + 0.8 * rand());
      p.set(
        cx + Math.cos(a) * radius,
        floor + 20 + Math.sin(a) * (radius - tube) - 4,
        z + (rand() - 0.5) * 42,
      );
      q.identity();
      const sc = 0.6 + rand() * 1.15;
      s.set(sc, sc * (0.7 + rand() * 0.9), sc);
      m.compose(p, q, s);
      icicles.setMatrixAt(i, m);
    }
    this.root.add(icicles);
    // Hanging shard cluster at the crown (one instanced call).
    const crownShards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), iceMat, 3);
    crownShards.frustumCulled = false;
    for (let i = 0; i < 3; i++) {
      q.setFromAxisAngle(UP_AXIS, rand() * Math.PI);
      p.set(cx + (i - 1) * 22, floor + 20 + radius + 18 + rand() * 14, z);
      s.set(8, 26 + rand() * 14, 8);
      m.compose(p, q, s);
      crownShards.setMatrixAt(i, m);
    }
    this.root.add(crownShards);
    this.#addBeacon(cx, floor + 20 + radius + 16, z, this.#beaconColor(), 560, 18);

    this.landmarks.push({
      kind: "colossalArch",
      name: cfg.name,
      x: cx, y: floor + radius + 20, z,
      gate: { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r },
    });
  }

  // Glacier tongue hanging off the valley wall toward the gate.
  #landmarkHangingGlacier(lm, rand, cfg) {
    const dx = lm.gx - lm.x;
    const dz = lm.gz - lm.z;
    const horiz = Math.hypot(dx, dz) || 180;
    const dirx = dx / horiz;
    const dirz = dz / horiz;
    const len = Math.min(420, Math.max(220, horiz / 0.64));
    const group = new THREE.Group();
    group.position.set(lm.x, lm.y, lm.z);
    group.rotation.y = Math.atan2(-dirz, dirx); // local +X points toward the gate
    const iceMat = this.#iceMaterial({ roughness: 0.28, metalness: 0.06, emissive: 0x1a4660, emissiveIntensity: 0.28 });
    const iceLight = this.#iceMaterial({ color: 0xd9f0ff, roughness: 0.2, metalness: 0.08, emissive: 0x255c78, emissiveIntensity: 0.3 });

    const tongue = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), iceMat);
    tongue.scale.set(len * 0.38, 42, 84);
    tongue.position.set(len * 0.16, 12, 0);
    group.add(tongue);
    // Overlapping shelf blobs give the glacier depth and a jagged silhouette.
    for (let i = 0; i < 4; i++) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), i % 2 ? iceLight : iceMat);
      const t = 0.08 + i * 0.12;
      blob.scale.set(len * (0.15 - i * 0.015), 30 + rand() * 16, 58 - i * 6);
      blob.position.set(len * t, 26 + rand() * 12, (rand() - 0.5) * 44);
      blob.rotation.set(rand() * 0.2, rand() * 0.5, rand() * 0.2);
      group.add(blob);
    }

    const seracGeo = new THREE.ConeGeometry(12, 42, 5);
    seracGeo.translate(0, 21, 0);
    const seracs = new THREE.InstancedMesh(seracGeo, iceLight, 24);
    seracs.frustumCulled = false;
    const icicleGeo = new THREE.ConeGeometry(3.8, 28, 5);
    icicleGeo.translate(0, -14, 0);
    const icicles = new THREE.InstancedMesh(icicleGeo, iceMat, 18);
    icicles.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      const f = rand();
      p.set(len * (0.04 + f * 0.46), 36 + rand() * 22, (rand() - 0.5) * 124);
      e.set((rand() - 0.5) * 0.5, rand() * Math.PI, (rand() - 0.5) * 0.5);
      q.setFromEuler(e);
      const sc = 0.7 + rand() * 1.3;
      s.set(sc, sc * (0.7 + rand() * 0.8), sc);
      m.compose(p, q, s);
      seracs.setMatrixAt(i, m);
    }
    for (let i = 0; i < 18; i++) {
      p.set(len * (0.08 + rand() * 0.44), -4 - rand() * 10, (rand() - 0.5) * 126);
      e.set((rand() - 0.5) * 0.4, 0, (rand() - 0.5) * 0.4);
      q.setFromEuler(e);
      const sc = 0.7 + rand() * 1.2;
      s.set(sc, sc * (0.8 + rand()), sc);
      m.compose(p, q, s);
      icicles.setMatrixAt(i, m);
    }
    group.add(seracs, icicles);
    this.root.add(group);
    const tipX = lm.x + dirx * len * 0.54;
    const tipZ = lm.z + dirz * len * 0.54;
    const ground = heightAt(tipX, tipZ);
    this.#addContactShadow(tipX, tipZ, 110, ground);
    this.#addBeacon(lm.x, lm.y + 46, lm.z, this.#beaconColor(), 540, 18);

    this.landmarks.push({
      kind: "hangingGlacier",
      name: cfg.name,
      x: lm.x, y: lm.y, z: lm.z,
      gate: { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r },
    });
  }

  // Colossal standing stone with a glowing rune band.
  #landmarkMonolith(lm, rand, cfg) {
    const x = lm.x;
    const z = lm.z;
    const floor = heightAt(x, z);
    const h = Math.max(240, lm.y - floor);
    const cxLine = centerX(z);
    const side = Math.sign(x - cxLine) || 1;
    const mat = this.#stoneMaterial(new THREE.Color(this.palette.darkRock).multiplyScalar(2.1));
    const geo = new THREE.CylinderGeometry(15, 36, h, 6);
    geo.translate(0, h / 2, 0);
    // Chew the silhouette so it reads as a jagged monolith.
    {
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const n = fbm(v.y * 0.012 + 2.1, v.x * 0.03 + v.z * 0.03 + 7.4, 3) - 0.5;
        const k = 1 + n * 0.28;
        pos.setXYZ(i, v.x * k, v.y, v.z * k);
      }
      geo.computeVertexNormals();
    }
    const stone = new THREE.Mesh(geo, mat);
    stone.position.set(x, floor - 4, z);
    stone.rotation.y = rand() * Math.PI;
    this.root.add(stone);

    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xff7a45,
      emissive: 0xff3d1f,
      emissiveIntensity: 2.1,
      roughness: 0.45,
    });
    const band = new THREE.Mesh(new THREE.TorusGeometry(25, 2.1, 6, 28), bandMat);
    band.position.set(x, floor + h * 0.72, z);
    band.rotation.x = Math.PI / 2;
    this.root.add(band);
    // Snow/frost cap on the monolith crown.
    const capMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.palette.snow).multiplyScalar(0.95), roughness: 0.84, flatShading: true });
    const cap = new THREE.Mesh(new THREE.ConeGeometry(21, 22, 6), capMat);
    cap.position.set(x, floor + h + 5, z);
    cap.rotation.y = rand() * Math.PI;
    this.root.add(cap);
    // Glowing seams below the band (one instanced call).
    const seamGeo = new THREE.BoxGeometry(1.6, h * 0.34, 1.2);
    const seams = new THREE.InstancedMesh(seamGeo, bandMat, 3);
    seams.frustumCulled = false;
    const seamM = new THREE.Matrix4();
    const seamQ = new THREE.Quaternion();
    const seamE = new THREE.Euler();
    for (let i = 0; i < 3; i++) {
      const a = rand() * Math.PI * 2;
      seamE.set(0, -a, 0);
      seamQ.setFromEuler(seamE);
      seamM.compose(new THREE.Vector3(x + Math.cos(a) * 23, floor + h * 0.46, z + Math.sin(a) * 23), seamQ, new THREE.Vector3(1, 1, 1));
      seams.setMatrixAt(i, seamM);
    }
    this.root.add(seams);
    this.#addBeacon(x, floor + h + 34, z, 0xff8a4c, 600, 18);
    // Floating ember shards circling the band.
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff8a4c, toneMapped: false });
    const embers = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), emberMat, 8);
    embers.frustumCulled = false;
    const m = new THREE.Matrix4();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rand();
      const rr = 38 + rand() * 14;
      _v1.set(x + Math.cos(a) * rr, floor + h * (0.55 + rand() * 0.28), z + Math.sin(a) * rr);
      _q1.setFromEuler(_e1.set(0.3 * i, a, 0.2));
      _v2.set(1.6 + rand(), 4.5 + rand() * 4, 1.6 + rand());
      _m1.compose(_v1, _q1, _v2);
      embers.setMatrixAt(i, _m1);
    }
    this.root.add(embers);

    // Shattered rubble at the base.
    const rubbleGeo = new THREE.IcosahedronGeometry(1, 0);
    const rubble = new THREE.InstancedMesh(rubbleGeo, mat, 16);
    rubble.frustumCulled = false;
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const r = 28 + rand() * 38;
      p.set(x + Math.cos(a) * r, floor + rand() * 4, z + Math.sin(a) * r);
      e.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
      _q1.setFromEuler(e);
      const sc = 4 + rand() * 10;
      s.set(sc, sc * (0.5 + rand() * 0.6), sc);
      m.compose(p, _q1, s);
      rubble.setMatrixAt(i, m);
      color.setHSL(0.04, 0.35, 0.22 + rand() * 0.12);
      rubble.setColorAt(i, color);
    }
    this.root.add(rubble);
    this.#addContactShadow(x, z, 60, floor);
    const gate = { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r };

    this.landmarks.push({
      kind: "monolith",
      name: cfg.name,
      x, y: floor + h, z,
      side,
      gate,
    });
  }

  // Weeping Wall: frozen cascade down the valley wall into a frozen pool,
  // built from faceted crystal columns + icicles in a handful of instanced
  // draw calls, with a horizon beacon at the summit.
  #landmarkIceCascade(lm, rand, cfg) {
    const cxLine = centerX(lm.z);
    const side = Math.sign(lm.x - cxLine) || 1;
    const botX = lm.x;
    const botZ = lm.z;
    const topX = botX + side * 440;
    const topZ = botZ - 140;
    const steps = 18;
    const positions = [];
    const indices = [];
    const dx = botX - topX;
    const dz = botZ - topZ;
    const dlen = Math.hypot(dx, dz) || 1;
    const px = -dz / dlen;
    const pz = dx / dlen;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = topX + dx * t;
      const zz = topZ + dz * t;
      const y = heightAt(x, zz) + 2.4 + (1 - t) * 9 + Math.sin(t * Math.PI) * 6;
      const width = (18 + 46 * t) * (0.9 + 0.18 * Math.sin(t * 5.0 + 1.2));
      // three columns across so the belt follows the wall curvature
      for (let c = -1; c <= 1; c++) {
        const wx = x + px * (width * 0.5) * c;
        const wz = zz + pz * (width * 0.5) * c;
        const hy = Math.max(heightAt(x, zz), heightAt(wx, wz));
        positions.push(wx, hy + 2.2 + (1 - t) * 8 + Math.sin(t * Math.PI) * 5 + (c === 0 ? 1.2 : 0), wz);
      }
      if (i < steps) {
        const r0 = i * 3;
        const r1 = r0 + 3;
        indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
        indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.palette.ice).lerp(new THREE.Color(0xffffff), 0.25),
      roughness: 0.2,
      metalness: 0.08,
      emissive: 0x1d5a80,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const ribbon = new THREE.Mesh(geo, ribbonMat);
    ribbon.frustumCulled = false;
    this.root.add(ribbon);

    // Faceted frozen-fall columns along the wall (one instanced call).
    const ice = new THREE.Color(this.palette.ice);
    const rockC = new THREE.Color(this.palette.rock);
    const white = new THREE.Color(this.palette.snow);
    const baseC = rockC.clone().lerp(ice, 0.6);
    const colGeo = makeCrystalGeometry(1, 1, 6, baseC.getHex(), ice.clone().lerp(white, 0.3).getHex(), white.getHex(), 0.2);
    const crystalMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.18, metalness: 0.08,
      emissive: 0x1f5f88, emissiveIntensity: 0.32, flatShading: true,
    });
    const colCount = 11;
    const cols = new THREE.InstancedMesh(colGeo, crystalMat, colCount);
    cols.name = "landmark-cascade-columns";
    cols.frustumCulled = false;
    const strips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xa8e8ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), colCount);
    strips.frustumCulled = false;
    const icicles = new THREE.InstancedMesh(colGeo, crystalMat, colCount * 3);
    icicles.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const color = new THREE.Color();
    const wallX = botX + side * 74;
    for (let k = 0; k < colCount; k++) {
      const zz = botZ + (k - 5) * 24;
      const g0 = heightAt(wallX, zz) - 6;
      const hh = 126 + Math.sin(k * 1.3 + 0.4) * 34 + (k % 3) * 14;
      const wxx = 22 + (k % 2) * 7;
      const cxK = wallX + side * ((k % 2) * 8 - 2);
      // column: base at g0, height hh, width ~2*wxx
      p.set(cxK, g0, zz);
      e.set(0, k * 0.7 + 0.2, 0);
      q.setFromEuler(e);
      sc.set(wxx * 0.95, hh, wxx * 0.8);
      m.compose(p, q, sc);
      cols.setMatrixAt(k, m);
      const v = 0.88 + rand() * 0.22;
      color.setRGB(v * 0.92, v * 0.98, v);
      cols.setColorAt(k, color);
      // bright frozen runnel strip down the face
      p.set(cxK - side * (wxx * 0.82), g0 + hh * 0.56, zz);
      q.identity();
      sc.set(2.0, hh * 0.68, 5.2);
      m.compose(p, q, sc);
      strips.setMatrixAt(k, m);
      // 3 hanging icicle crystals under each column
      for (let j = 0; j < 3; j++) {
        const l = 20 + rand() * 26;
        p.set(cxK - side * (wxx * 0.35) + (j - 1) * 6, g0 + hh * 0.2, zz + (j - 1) * 7);
        e.set(Math.PI + (rand() - 0.5) * 0.25, rand() * Math.PI, (rand() - 0.5) * 0.2);
        q.setFromEuler(e);
        sc.set(5.5 + rand() * 2.5, l, 5.5 + rand() * 2.5);
        m.compose(p, q, sc);
        icicles.setMatrixAt(k * 3 + j, m);
      }
    }
    cols.instanceColor.needsUpdate = true;
    this.root.add(cols, strips, icicles);

    // Crown crystal cluster at the head of the wall.
    const crown = new THREE.Mesh(makeIceClusterGeometry(this.palette), crystalMat);
    crown.name = "landmark-cascade-crown";
    crown.scale.set(9, 8.5, 9);
    const headY = heightAt(wallX, botZ) + 128;
    crown.position.set(wallX + side * 18, headY, botZ);
    this.root.add(crown);

    // Frozen pool at the base (terrain-hugging ring, no flat hovering disc).
    const baseY = Math.max(lm.y - 8, heightAt(botX, botZ) + 1);
    const poolR = 46 + rand() * 16;
    const poolMat = this.#iceMaterial({ roughness: 0.08, metalness: 0.3, emissive: 0x123c54, emissiveIntensity: 0.3 });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(poolR, 36), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(botX, baseY + 1.0, botZ);
    this.root.add(pool);

    // Icicle fringe around the pool edge (instanced crystals).
    const fringe = new THREE.InstancedMesh(colGeo, crystalMat, 16);
    fringe.frustumCulled = false;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = poolR * (0.72 + rand() * 0.3);
      const wx = botX + Math.cos(a) * r;
      const wz = botZ + Math.sin(a) * r;
      const gy = this.#visualHeight(wx, wz);
      const scv = 0.5 + rand() * 0.9;
      p.set(wx, gy - 1.5, wz);
      e.set((rand() - 0.5) * 0.4, rand() * Math.PI, (rand() - 0.5) * 0.4);
      q.setFromEuler(e);
      sc.set(4.5 * scv, 14 * scv, 4.5 * scv);
      m.compose(p, q, sc);
      fringe.setMatrixAt(i, m);
    }
    this.root.add(fringe);
    this.#addContactShadow(botX, botZ, 46, baseY);
    this.#addBeacon(botX, headY + 26, botZ, this.#beaconColor(), 620, 18);

    this.landmarks.push({
      kind: "iceCascade",
      name: cfg.name,
      x: botX, y: baseY, z: botZ,
      side,
      gate: { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r },
    });
  }

  // Glass Crown: colossal illuminated arch spanning the canyon with glass
  // fins, piers seated into the ground, neon crown crystals and a beacon.
  #landmarkGlassCrown(lm, rand, cfg) {
    const cx = lm.x;
    const z = lm.z;
    const R = 200;
    const floor = Math.max(heightAt(cx, z) - 20, lm.y - R);
    const glass = new THREE.MeshStandardMaterial({
      color: 0x1d2c40,
      emissive: 0x1a4a78,
      emissiveIntensity: 0.85,
      roughness: 0.24,
      metalness: 0.62,
      flatShading: true,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(R, 12.5, 8, 44, Math.PI), glass);
    arch.position.set(cx, floor, z);
    this.root.add(arch);
    const trimMatA = new THREE.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const trimMatB = new THREE.MeshBasicMaterial({ color: 0xff6ad0, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const trimA = new THREE.Mesh(new THREE.TorusGeometry(R, 3.0, 6, 40, Math.PI), trimMatA);
    trimA.position.set(cx, floor, z + 9);
    const trimB = new THREE.Mesh(new THREE.TorusGeometry(R + 12, 2.2, 6, 40, Math.PI), trimMatB);
    trimB.position.set(cx, floor, z - 8);
    this.root.add(trimA, trimB);

    // Glass fins rising from the arch crown (one instanced call).
    const finCount = 7;
    const fins = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glass, finCount);
    fins.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    for (let i = 0; i < finCount; i++) {
      const a = Math.PI * (0.24 + i * 0.087);
      const h = 42 + rand() * 42;
      e.set(0, 0, -Math.cos(a) * 0.3);
      q.setFromEuler(e);
      p.set(cx + Math.cos(a) * R, floor + Math.sin(a) * R + h * 0.36, z);
      sc.set(9, h, 13);
      m.compose(p, q, sc);
      fins.setMatrixAt(i, m);
    }
    this.root.add(fins);

    // Glass piers at the arch feet, seated below ground (one instanced call).
    const pierGeo = new THREE.BoxGeometry(1, 1, 1);
    pierGeo.translate(0, 0.5, 0);
    const piers = new THREE.InstancedMesh(pierGeo, glass, 2);
    piers.frustumCulled = false;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      const lx = cx + side * R;
      const baseY = heightAt(lx, z) - 10;
      const top = floor + 38;
      const h = Math.max(16, top - baseY);
      q.identity();
      p.set(lx, baseY, z);
      sc.set(24, h, 28);
      m.compose(p, q, sc);
      piers.setMatrixAt(k, m);
      this.#addContactShadow(lx, z, 36, baseY);
    }
    this.root.add(piers);

    // Snow caps on the piers (winter city).
    const snowMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.palette.snow).multiplyScalar(0.9), roughness: 0.85, flatShading: true });
    const snowCaps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), snowMat, 2);
    snowCaps.frustumCulled = false;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      const lx = cx + side * R;
      const baseY = heightAt(lx, z) - 10;
      const top = floor + 38;
      const h = Math.max(16, top - baseY);
      q.identity();
      p.set(lx, baseY + h, z);
      sc.set(25, 3.2, 29);
      m.compose(p, q, sc);
      snowCaps.setMatrixAt(k, m);
    }
    this.root.add(snowCaps);

    // Neon crown crystals orbiting the Blood gate ring (one instanced call).
    const shardGeo = new THREE.OctahedronGeometry(1, 0);
    const neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const crystals = new THREE.InstancedMesh(shardGeo, neonMat, 14);
    crystals.frustumCulled = false;
    const cr = Math.max(34, lm.r + 26);
    const colA = new THREE.Color(0xff5cd8);
    const colB = new THREE.Color(0x59dcff);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.12;
      const rr = cr + (i % 3) * 7;
      e.set(0, 0, a + Math.PI / 2);
      q.setFromEuler(e);
      p.set(lm.gx + Math.cos(a) * rr, lm.gy + Math.sin(a) * rr, lm.gz);
      const sw = 3.2 + (i % 3) * 1.1;
      sc.set(sw, 8 + (i % 4) * 2.4, sw);
      m.compose(p, q, sc);
      crystals.setMatrixAt(i, m);
      crystals.setColorAt(i, i % 2 ? colB : colA);
    }
    crystals.instanceColor.needsUpdate = true;
    this.root.add(crystals);

    this.#addBeacon(cx, floor + R + 24, z, 0xff7ad8, 640, 20);

    this.landmarks.push({
      kind: "glassCrown",
      name: cfg.name,
      x: cx, y: floor + R, z,
      gate: { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r },
    });
  }

  // A frozen bore ring: fly through the heart of the glacier blue.
  #landmarkIceBore(lm, rand, cfg) {
    const cx = lm.x;
    const y = lm.y;
    const z = lm.z;
    const R = 88;
    const ice = new THREE.MeshStandardMaterial({
      color: 0xd6efff,
      emissive: 0x4a9ec4,
      emissiveIntensity: 0.38,
      roughness: 0.14,
      metalness: 0.1,
      flatShading: true,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 18, 8, 32), ice);
    ring.position.set(cx, y, z);
    this.root.add(ring);
    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(R - 6, 2.4, 6, 30),
      new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.position.set(cx, y, z - 22);
    this.root.add(glow);
    const glow2 = new THREE.Mesh(
      new THREE.TorusGeometry(R + 22, 1.6, 6, 30),
      new THREE.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow2.position.set(cx, y, z + 14);
    this.root.add(glow2);
    // Icicle fringe under the bore (one instanced call).
    const icGeo = new THREE.ConeGeometry(1, 1, 5);
    icGeo.rotateX(Math.PI);
    icGeo.translate(0, -0.5, 0);
    const icicles = new THREE.InstancedMesh(icGeo, ice, 12);
    icicles.frustumCulled = false;
    const icM = new THREE.Matrix4();
    const icQ = new THREE.Quaternion();
    const icS = new THREE.Vector3();
    const icP = new THREE.Vector3();
    for (let i = 0; i < 12; i++) {
      const t = (i + 0.5) / 12;
      const l = 16 + rand() * 34;
      const rad = 5 + rand() * 4;
      icP.set(cx + (t - 0.5) * R * 1.45, y - R * 0.95, z + (rand() - 0.5) * 14);
      icQ.identity();
      icS.set(rad, l, rad);
      icM.compose(icP, icQ, icS);
      icicles.setMatrixAt(i, icM);
    }
    this.root.add(icicles);
    // Jagged ice wreath around the bore.
    const shardMat = this.#iceMaterial({ color: 0xc2e8fb, roughness: 0.16, emissive: 0x2a6f95, emissiveIntensity: 0.34 });
    const shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), shardMat, 20);
    shards.frustumCulled = false;
    const m = new THREE.Matrix4();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + rand() * 0.2;
      const rr = R + 26 + (i % 3) * 8;
      _v1.set(cx + Math.cos(a) * rr, y + Math.sin(a) * rr, z + Math.sin(i * 2.1) * 6);
      _q1.setFromEuler(_e1.set(0.2, 0, a + Math.PI / 2 + (rand() - 0.5) * 0.4));
      const sc = 0.75 + rand() * 0.6;
      _v2.set(7 * sc, (13 + (i % 4) * 5) * sc, 8 * sc);
      _m1.compose(_v1, _q1, _v2);
      shards.setMatrixAt(i, _m1);
    }
    this.root.add(shards);
    const floor = heightAt(cx, z);
    this.#addContactShadow(cx, z, 100, floor);
    this.#addBeacon(cx, y + R + 10, z, 0x7fe6ff, 620, 18);

    this.landmarks.push({
      kind: "iceBore",
      name: cfg.name,
      x: cx, y, z,
      gate: { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r },
    });
  }

  // -------------------------------------------------------- arches

  #buildArches() {
    // Ribbed rock/ice arches with snow ledges & icicles. Each arch body is
    // one vertex-coloured mesh; stacked leg boulders, snow caps, ledges and
    // icicles are shared instanced meshes across the whole map (few calls).
    const count = 5 + Math.round(this.hazard * 4);
    const lm = this.blood.landmark;
    const specs = [];
    for (let i = 0; i < count; i++) {
      const z = this.#courseZ((i + 1) / (count + 1));
      if (Math.abs(z - lm.z) < 480) continue;
      const cx = centerX(z);
      const floor = heightAt(cx, z);
      const radius = 190 + this.rand() * 70;
      const tube = radius * (0.12 + this.rand() * 0.035);
      specs.push({ z, cx, floor, radius, tube, seed: this.rand() * 6.28, yaw: (this.rand() - 0.5) * 0.26 });
    }
    if (!specs.length) return;

    const archMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0, flatShading: true });
    const rockTint = new THREE.Color(this.palette.scree || this.palette.rock).lerp(new THREE.Color(this.palette.rock), 0.4).multiplyScalar(1.6);
    const legGeo = new THREE.IcosahedronGeometry(1, 1);
    const legMat = new THREE.MeshStandardMaterial({ map: rockTexture(), normalMap: rockNormalTexture(), normalScale: new THREE.Vector2(0.7, 0.7), color: rockTint, roughness: 1, flatShading: true });
    const snowMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.palette.snow).multiplyScalar(0.97), roughness: 0.86, metalness: 0.0, flatShading: true });
    const snowGeo = new THREE.IcosahedronGeometry(1, 1);
    const iceMat = this.#iceMaterial({ roughness: 0.2, metalness: 0.08, emissive: 0x1d5878, emissiveIntensity: 0.22 });
    const iceGeo = new THREE.ConeGeometry(1, 1, 5, 1, false);
    iceGeo.rotateX(Math.PI);
    iceGeo.translate(0, -0.5, 0);

    const legMats = [];
    const legCols = [];
    const snowMats = [];
    const iceMats = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const col = new THREE.Color();

    for (const sp of specs) {
      const geo = makeArchRibGeometry(sp.radius, sp.tube, this.palette, sp.seed);
      const arch = new THREE.Mesh(geo, archMat);
      arch.position.set(sp.cx, sp.floor + 6, sp.z);
      arch.rotation.y = sp.yaw;
      this.root.add(arch);

      // Snow ledges along the crown + snow caps on the shoulders.
      for (let k = 0; k < 11; k++) {
        const t = 0.1 + (k / 10) * 0.8;
        const th = Math.PI * t;
        const rr = sp.radius + sp.tube * 0.52;
        const sx = 18 + this.rand() * 16;
        pos.set(
          sp.cx + Math.cos(th) * rr,
          sp.floor + 6 + Math.sin(th) * rr + sp.tube * 0.16,
          sp.z + Math.sin(th + sp.seed) * sp.tube * 0.25,
        );
        e.set((this.rand() - 0.5) * 0.2, this.rand() * Math.PI, (this.rand() - 0.5) * 0.25);
        q.setFromEuler(e);
        sc.set(sx, 4 + this.rand() * 5.5, sx * (0.55 + this.rand() * 0.25));
        m.compose(pos, q, sc);
        snowMats.push(m.clone());
      }

      // Stacked leg boulders from the real terrain up into the arch feet.
      for (const side of [-1, 1]) {
        const lx = sp.cx + side * sp.radius;
        const ground = heightAt(lx, sp.z);
        const topY = sp.floor + 22;
        const baseY = Math.min(ground, topY) - 14;
        const span = Math.max(40, topY - baseY);
        const nRocks = 4;
        for (let k = 0; k < nRocks; k++) {
          const t = (k + 0.5) / nRocks;
          const r = (sp.tube * 1.45) * (1.08 - t * 0.28) * (0.88 + this.rand() * 0.3);
          pos.set(
            lx + (this.rand() - 0.5) * 22,
            baseY + span * (0.18 + t * 0.82),
            sp.z + (this.rand() - 0.5) * 22,
          );
          e.set(this.rand() * Math.PI, this.rand() * Math.PI, this.rand() * Math.PI);
          q.setFromEuler(e);
          sc.set(r * (0.95 + this.rand() * 0.3), r * (0.85 + this.rand() * 0.35), r * (0.95 + this.rand() * 0.3));
          m.compose(pos, q, sc);
          legMats.push(m.clone());
          const v = 0.84 + this.rand() * 0.3;
          col.setRGB(v, v, v);
          legCols.push(col.clone());
        }
        // snow cap on the arch foot / top boulder
        pos.set(lx + (this.rand() - 0.5) * 12, topY + sp.tube * 0.55, sp.z + (this.rand() - 0.5) * 10);
        e.set(0, this.rand() * Math.PI, (this.rand() - 0.5) * 0.2);
        q.setFromEuler(e);
        sc.set(sp.tube * 1.5, sp.tube * 0.38, sp.tube * 1.05);
        m.compose(pos, q, sc);
        snowMats.push(m.clone());
        this.#addCollider({ x: lx, z: sp.z, r: 46, top: 230, kind: "arch" });
      }

      // Icicles under the span (tilted to match the yaw).
      for (let k = 0; k < 15; k++) {
        const th = Math.PI * (0.14 + 0.72 * this.rand());
        const rr = sp.radius - sp.tube * (0.85 + this.rand() * 0.25);
        const len = 14 + this.rand() * 30;
        const rad = 2.4 + this.rand() * 3.2;
        pos.set(sp.cx + Math.cos(th) * rr, sp.floor + 6 + Math.sin(th) * rr - 2, sp.z + (this.rand() - 0.5) * sp.tube * 1.4);
        e.set(0, this.rand() * Math.PI, 0);
        q.setFromEuler(e);
        sc.set(rad, len, rad);
        m.compose(pos, q, sc);
        iceMats.push(m.clone());
      }
    }

    const legMesh = new THREE.InstancedMesh(legGeo, legMat, legMats.length);
    legMesh.frustumCulled = false;
    for (let i = 0; i < legMats.length; i++) {
      legMesh.setMatrixAt(i, legMats[i]);
      legMesh.setColorAt(i, legCols[i]);
    }
    this.root.add(legMesh);

    if (snowMats.length) {
      const snowMesh = new THREE.InstancedMesh(snowGeo, snowMat, snowMats.length);
      snowMesh.frustumCulled = false;
      for (let i = 0; i < snowMats.length; i++) snowMesh.setMatrixAt(i, snowMats[i]);
      this.root.add(snowMesh);
    }
    if (iceMats.length) {
      const iceMesh = new THREE.InstancedMesh(iceGeo, iceMat, iceMats.length);
      iceMesh.frustumCulled = false;
      for (let i = 0; i < iceMats.length; i++) iceMesh.setMatrixAt(i, iceMats[i]);
      this.root.add(iceMesh);
    }
  }
  // ------------------------------------------------- spires & needles

  #buildSpires() {
    // The main mid-air hazard: 34 needles at difficulty 1, 66 at 5.
    const count = 26 + this.difficulty * 8;
    const geo = new THREE.CylinderGeometry(1.4, 5.5, 60, 5);
    geo.translate(0, 30, 0);
    // Chew the needle up so it reads as rock, not a cylinder.
    {
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const n = fbm(v.x * 0.14 + 3.7, v.y * 0.09 + 8.1, 3) - 0.5;
        const taper = 1 - Math.min(1, v.y / 90) * 0.4;
        v.x *= 1 + n * 0.7 * taper;
        v.z *= 1 + n * 0.7 * taper;
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();
    }
    const mat = this.#stoneMaterial(0xb8ad9f);
    const spires = new THREE.InstancedMesh(geo, mat, count);
    spires.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const scale = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();

    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 50) {
      guard++;
      const z = this.#courseZ(0.06 + this.rand() * 0.9);
      const cx = centerX(z);
      const side = this.rand() < 0.5 ? -1 : 1;
      const x = cx + side * (150 + this.rand() * 560);
      const h = heightAt(x, z);
      if (h > 1200) continue;

      const s = 0.6 + this.rand() * 2.1;
      p.set(x, h - 2, z);
      e.set((this.rand() - 0.5) * 0.16, this.rand() * Math.PI * 2, (this.rand() - 0.5) * 0.16);
      q.setFromEuler(e);
      scale.set(s * (0.6 + this.rand() * 0.7), s, s * (0.6 + this.rand() * 0.7));
      m.compose(p, q, scale);
      spires.setMatrixAt(placed, m);
      color.setHSL(0.09, 0.08 + this.rand() * 0.06, 0.26 + this.rand() * 0.16);
      spires.setColorAt(placed, color);

      const r = 5.5 * scale.x * 0.85;
      const top = 60 * s;
      this.spires.push({ x, z, y: h, r, top });
      this.#addCollider({ x, z, r, top, kind: "spire" });
      placed++;
    }
    spires.count = placed;
    this.root.add(spires);
  }
  // ------------------------------------------ mountain-hole tunnels

  #buildTunnels() {
    const zs = [this.#courseZ(0.24), this.#courseZ(0.68)];
    if (this.difficulty >= 4) zs.push(this.#courseZ(0.46));
    const rimMat = this.#stoneMaterial(this.palette.rock);
    const innerMat = this.#stoneMaterial(new THREE.Color(this.palette.darkRock).multiplyScalar(1.35), { flatShading: false });
    innerMat.side = THREE.BackSide;
    const chunkGeo = new THREE.IcosahedronGeometry(1, 0);
    const chunkMat = new THREE.MeshStandardMaterial({
      color: liftColor(this.palette.scree || this.palette.rock, 1.55),
      roughness: 1,
      flatShading: true,
    });
    const snowChunkMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.palette.snow).multiplyScalar(0.95),
      roughness: 0.86,
      flatShading: true,
    });

    let tunnelIdx = 0;
    for (const z0 of zs) {
      const side = tunnelIdx++ % 2 === 0 ? -1 : 1;
      const cx = centerX(z0) + side * 330;
      const floor = heightAt(cx, z0);
      const R = 52;
      const L = 150;
      const y0 = floor + 62;

      // Bore interior, visible from inside only.
      const tubeGeo = new THREE.CylinderGeometry(R, R, L, 20, 1, true);
      tubeGeo.rotateX(Math.PI / 2);
      const tube = new THREE.Mesh(tubeGeo, innerMat);
      tube.position.set(cx, y0, z0);
      this.root.add(tube);

      // Rocky lips at both mouths.
      const rimGeo = new THREE.TorusGeometry(R + 4, 9, 8, 26);
      for (const dz of [-L / 2, L / 2]) {
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.set(cx, y0, z0 + dz);
        this.root.add(rim);
      }

      // Chunky rock mass wrapping the bore (smaller grounded boulders with
      // snow caps on the upper shoulders).
      const chunks = new THREE.InstancedMesh(chunkGeo, chunkMat, 38);
      chunks.frustumCulled = false;
      const snowChunks = new THREE.InstancedMesh(chunkGeo, snowChunkMat, 26);
      snowChunks.frustumCulled = false;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const scale = new THREE.Vector3();
      const p = new THREE.Vector3();
      const color = new THREE.Color();
      const snowList = [];
      let ci = 0;
      for (let slice = 0; slice < 4; slice++) {
        const zz = z0 - L / 2 + (slice / 3) * L;
        const countA = slice % 2 ? 9 : 10;
        for (let a = 0; a < countA && ci < 38; a++) {
          const ang = (a / countA) * Math.PI * 2 + slice * 0.35;
          const rr = R + 20 + this.rand() * 16;
          const bx = cx + Math.cos(ang) * rr;
          const by = y0 + Math.sin(ang) * rr;
          const bz = zz + (this.rand() - 0.5) * 18;
          p.set(bx, by, bz);
          e.set(this.rand() * Math.PI, this.rand() * Math.PI, this.rand() * Math.PI);
          q.setFromEuler(e);
          const s = 9 + this.rand() * 12;
          scale.set(s, s * (0.72 + this.rand() * 0.5), s);
          m.compose(p, q, scale);
          chunks.setMatrixAt(ci, m);
          const v = 0.82 + this.rand() * 0.3;
          color.setRGB(v, v, v);
          chunks.setColorAt(ci, color);
          if (Math.sin(ang) > 0.25 && snowList.length < 26) {
            // snow slab resting on the upper shoulder boulders
            const sm = new THREE.Matrix4();
            sm.compose(
              new THREE.Vector3(bx, by + s * 0.52, bz),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.rand() * Math.PI, (this.rand() - 0.5) * 0.2)),
              new THREE.Vector3(s * 0.72, s * 0.22, s * 0.62),
            );
            snowList.push(sm);
          }
          ci++;
        }
      }
      chunks.count = ci;
      for (let i = 0; i < snowList.length; i++) snowChunks.setMatrixAt(i, snowList[i]);
      snowChunks.count = snowList.length;
      this.root.add(chunks, snowChunks);

      // Solid flanks either side of the bore (vertical collider columns).
      // `top` is relative to the ground under each collider, and only covers
      // the rock mass around the bore so flying over the hole stays safe.
      for (const dz of [-62, 0, 62]) {
        for (const side of [-1, 1]) {
          const fx = cx + side * (R + 38);
          const fz = z0 + dz;
          const top = Math.max(60, y0 + R + 50 - heightAt(fx, fz));
          this.#addCollider({ x: fx, z: fz, r: 42, top, kind: "tunnel" });
        }
      }

      this.tunnels.push({ x: cx, y: y0, z: z0, radius: R, length: L, floor });
    }
  }
  // ----------------------------------------------------- waterfalls

  #buildWaterfalls() {
    const positions = [];
    const uvs = [];
    const indices = [];
    const mistPos = [];
    const mistSeed = [];
    const mistSize = [];
    let vi = 0;
    const fallCount = 5;
    const e = 10;
    const tint = new THREE.Color(this.palette.ice).lerp(new THREE.Color(0xffffff), 0.55);

    for (let w = 0; w < fallCount; w++) {
      const z0 = this.#courseZ((w + 0.55) / (fallCount + 0.6)) - this.rand() * 220;
      const cx0 = centerX(z0);
      const side = w % 2 === 0 ? -1 : 1;
      let x = cx0 + side * (780 + this.rand() * 240);
      let z = z0 + (this.rand() - 0.5) * 240;
      const path = [];
      const maxSteps = 15;
      for (let i = 0; i <= maxSteps; i++) {
        path.push({ x, z });
        const hx = heightAt(x + e, z) - heightAt(x - e, z);
        const hz = heightAt(x, z + e) - heightAt(x, z - e);
        const g = Math.hypot(hx, hz);
        const cx = centerX(z);
        // blend steepest descent with a gentle pull toward the valley floor
        let dx = g > 0.08 ? (-hx / g) * 0.75 + ((cx - x) / Math.max(1, Math.abs(cx - x))) * 0.25 : ((cx - x) / Math.max(1, Math.abs(cx - x)));
        let dz = g > 0.08 ? (-hz / g) * 0.75 : 0.1;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl; dz /= dl;
        const step = 32 + 18 * Math.min(1, g);
        x += dx * step;
        z += dz * step;
        if (Math.abs(x - cx) < 250) break;
      }
      const n = path.length;
      if (n < 5) continue;

      // Per-vertex world-space ribbon that hugs the terrain on every column.
      const fallVi = vi;
      for (let i = 0; i < n; i++) {
        const a = path[Math.max(0, i - 1)];
        const b = path[Math.min(n - 1, i + 1)];
        let tx = b.x - a.x, tz = b.z - a.z;
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        const px = -tz, pz = tx;
        const t = i / (n - 1);
        const half = (7 + 15 * t) * (0.85 + 0.15 * Math.sin(i * 1.7 + w));
        const baseY = heightAt(path[i].x, path[i].z);
        for (let c = 0; c < 3; c++) {
          const k = c - 1; // -1, 0, +1
          const vx = path[i].x + px * half * k;
          const vz = path[i].z + pz * half * k;
          // sample the wall height at every column so the sheet never bridges
          // across a gully or hovers off the face
          const hy = Math.max(baseY - 2, heightAt(vx, vz));
          positions.push(vx, hy + 1.1 + (c === 1 ? 0.8 : 0), vz);
          uvs.push(c * 0.5, t);
        }
        if (i < n - 1) {
          const r = fallVi + i * 3;
          const s2 = r + 3;
          indices.push(r, r + 1, s2, r + 1, s2 + 1, s2);
          indices.push(r + 1, r + 2, s2 + 1, r + 2, s2 + 2, s2 + 1);
        }
      }
      vi += n * 3;

      // Mist / spray where the fall meets the valley and along its lower run.
      const last = path[n - 1];
      const baseY = heightAt(last.x, last.z);
      this.waterfalls.push({ x: last.x, y: baseY, z: last.z });
      for (let i = 0; i < 26; i++) {
        const ang = this.rand() * Math.PI * 2;
        const r = this.rand() * 40;
        mistPos.push(last.x + Math.cos(ang) * r, baseY + 1 + this.rand() * 12, last.z + Math.sin(ang) * r);
        mistSeed.push(this.rand());
        mistSize.push(3 + this.rand() * 7);
      }
      for (let m = 0; m < 10; m++) {
        const k = Math.max(0, n - 1 - Math.floor(this.rand() * 4));
        const pt = path[k];
        mistPos.push(pt.x + (this.rand() - 0.5) * 16, heightAt(pt.x, pt.z) + 2 + this.rand() * 8, pt.z + (this.rand() - 0.5) * 16);
        mistSeed.push(this.rand());
        mistSize.push(2 + this.rand() * 4);
      }
    }

    if (!positions.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    this.waterfallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: tint },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        void main() {
          float x = vUv.x;
          float y = vUv.y;
          // ragged side edges + flowing streaks
          float ragged = (noise(vec2(y * 9.0 + uTime * 0.25, 3.1)) - 0.5) * 0.14;
          float edge = smoothstep(0.0, 0.26, x + ragged) * smoothstep(1.0, 0.74, x - ragged);
          float n = noise(vec2(x * 10.0, y * 6.0 - uTime * 1.8));
          n += 0.55 * noise(vec2(x * 24.0 + 3.0, y * 13.0 - uTime * 2.9));
          float streak = smoothstep(0.42, 1.12, n);
          // fade into mist at the base and out of the rock lip at the top
          float ends = smoothstep(0.0, 0.07, y) * (1.0 - smoothstep(0.84, 1.0, y));
          float veil = 0.16 + streak * 0.6;
          float alpha = edge * veil * ends;
          vec3 col = mix(uColor * 0.78, vec3(1.0), streak * 0.75);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, this.waterfallMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    this.root.add(mesh);

    // Rising mist puffs at the base of each fall.
    const mg = new THREE.BufferGeometry();
    mg.setAttribute("position", new THREE.Float32BufferAttribute(mistPos, 3));
    mg.setAttribute("aSeed", new THREE.Float32BufferAttribute(mistSeed, 1));
    mg.setAttribute("aSize", new THREE.Float32BufferAttribute(mistSize, 1));
    this.mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 }, uScale: { value: 500 } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float life = fract(aSeed + uTime * 0.16);
          p.y += life * 26.0;
          p.x += sin(aSeed * 20.0 + uTime * 0.5) * 6.0 * life;
          p.z += cos(aSeed * 17.0 + uTime * 0.4) * 6.0 * life;
          vAlpha = sin(life * 3.14159) * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(aSize * (1.0 + life * 1.6) * (uScale / max(1.0, -mv.z)), 0.0, 120.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.1, length(d)) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.86, 0.93, 1.0, a);
        }
      `,
    });
    const mist = new THREE.Points(mg, this.mistMat);
    mist.frustumCulled = false;
    this.root.add(mist);
  }
  // ------------------------------------------------------ updrafts

  #buildUpdrafts() {
    const spots = [];
    const count = this.ambientUpdrafts ?? 6;
    for (let i = 0; i < count; i++) {
      spots.push({ z: this.#courseZ((i + 0.5) / count), side: i % 2 === 0 ? -1 : 1 });
    }

    const positions = [];
    const seeds = [];
    const heights = [];
    const radii = [];

    for (const spot of spots) {
      const x = centerX(spot.z) + spot.side * (240 + this.rand() * 220);
      const baseY = heightAt(x, spot.z);
      const height = 420;
      const radius = 70;
      this.updrafts.push({ x, z: spot.z, baseY, topY: baseY + height, r: radius, strength: this.updraftLift });
      for (let i = 0; i < 44; i++) {
        positions.push(x, baseY, spot.z);
        seeds.push(this.rand());
        heights.push(height);
        radii.push(radius);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
    geo.setAttribute("aHeight", new THREE.Float32BufferAttribute(heights, 1));
    geo.setAttribute("aRadius", new THREE.Float32BufferAttribute(radii, 1));

    this.updraftMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aHeight;
        attribute float aRadius;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          float h = fract(aSeed * 5.0 + uTime * 0.2);
          float ang = aSeed * 6.2831 + h * 7.0;
          float rr = aRadius * (0.2 + h * 0.8);
          vec3 p = position;
          p.x += cos(ang) * rr;
          p.z += sin(ang) * rr;
          p.y += h * aHeight;
          vAlpha = sin(h * 3.14159);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (4.0 + aSeed * 6.0) * (170.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.1, length(d)) * vAlpha * 0.3;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.78, 0.87, 0.96, a);
        }
      `,
    });
    const wisps = new THREE.Points(geo, this.updraftMat);
    wisps.frustumCulled = false;
    this.root.add(wisps);
  }
  // -------------------------------------------------- rope bridges

  #buildBridges() {
    const defs = [
      { z: this.#courseZ(0.32), span: 640, sag: 95 },
      { z: this.#courseZ(0.74), span: 540, sag: 75 },
    ];
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x3a3128, roughness: 0.9 });
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 });

    for (const def of defs) {
      const cx = centerX(def.z);
      const x0 = cx - def.span;
      const x1 = cx + def.span;
      const y0 = heightAt(x0, def.z) + 26;
      const y1 = heightAt(x1, def.z) + 26;

      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t - Math.sin(Math.PI * t) * def.sag;
        pts.push(new THREE.Vector3(x, y, def.z + Math.sin(t * Math.PI * 2) * 6));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.9, 5, false), cableMat);
      this.root.add(cable);

      // Hand ropes either side.
      for (const side of [-1, 1]) {
        const ropePts = pts.map((p) => new THREE.Vector3(p.x, p.y + 3.2, p.z + side * 2.6));
        const ropeCurve = new THREE.CatmullRomCurve3(ropePts);
        const rope = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 36, 0.25, 4, false), cableMat);
        this.root.add(rope);
      }

      // Planked deck.
      const plankGeo = new THREE.BoxGeometry(1.8, 0.35, 5.2);
      const planks = new THREE.InstancedMesh(plankGeo, plankMat, 30);
      planks.frustumCulled = false;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const s = new THREE.Vector3(1, 1, 1);
      const p = new THREE.Vector3();
      const tan = new THREE.Vector3();
      for (let i = 0; i < 30; i++) {
        const t = (i + 0.5) / 30;
        curve.getPointAt(t, p);
        curve.getTangentAt(t, tan);
        e.set(0, Math.atan2(-tan.z, tan.x), 0);
        q.setFromEuler(e);
        m.compose(p, q, s);
        planks.setMatrixAt(i, m);
      }
      this.root.add(planks);

      // Anchor towers are the only collidable part.
      for (const x of [x0, x1]) {
        const ground = heightAt(x, def.z);
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 34, 6), towerMat);
        tower.position.set(x, ground + 17, def.z);
        this.root.add(tower);
        this.#addCollider({ x, z: def.z, r: 9, top: 36, kind: "bridge" });
      }
      this.bridges.push({ z: def.z, curve });
    }
  }
  // --------------------------------------------------------- birds

  #buildBirds() {
    // Small distant V silhouettes low over the valley forest: tiny dark
    // shapes near the treeline, never large opaque blobs in the sky slot.
    const flockCount = 4;
    const perFlock = 9;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0.35, -1.5, 0.28, -0.15, 0, 0, -0.34,
      0, 0, 0.35, 0, 0, -0.34, 1.5, 0.28, -0.15,
    ], 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: 0x5c6a7e, side: THREE.DoubleSide, transparent: true, opacity: 0.82 });
    this.birdMesh = new THREE.InstancedMesh(geo, mat, flockCount * perFlock);
    this.birdMesh.frustumCulled = false;
    this.birdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let f = 0; f < flockCount; f++) {
      const z = this.#courseZ((f + 0.5) / flockCount) - this.rand() * 200;
      const cx = centerX(z);
      let x = cx + (this.rand() * 2 - 1) * 300;
      let h = heightAt(x, z);
      let tries = 0;
      while (h > this.treeline + 90 && tries++ < 12) {
        x = cx + (this.rand() * 2 - 1) * 260;
        h = heightAt(x, z);
      }
      const flock = {
        x,
        y: h + 24 + this.rand() * 46,
        z,
        phase: this.rand() * Math.PI * 2,
        radius: 18 + this.rand() * 34,
        speed: 0.06 + this.rand() * 0.06,
        birds: [],
      };
      for (let b = 0; b < perFlock; b++) {
        flock.birds.push({
          ox: (this.rand() - 0.5) * 26,
          oy: (this.rand() - 0.5) * 7,
          oz: (this.rand() - 0.5) * 26,
          phase: this.rand() * Math.PI * 2,
          flap: 7 + this.rand() * 5,
          yaw: this.rand() * Math.PI * 2,
          scale: 0.065 + this.rand() * 0.075,
        });
      }
      this.birdFlocks.push(flock);
    }
    this.root.add(this.birdMesh);
  }

  // -------------------------------------------------------- balloons

  #buildBalloons() {
    const defs = [
      { f: 0.17, side: -1, hue: 0.02 },
      { f: 0.34, side: 1, hue: 0.55 },
      { f: 0.5, side: -1, hue: 0.85 },
      { f: 0.68, side: 1, hue: 0.12 },
      { f: 0.84, side: -1, hue: 0.32 },
    ].map((d) => ({ ...d, z: this.#courseZ(d.f) }));
    const basketMat = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 1 });
    const ropeMat = new THREE.LineBasicMaterial({ color: 0x33261a });

    for (const def of defs) {
      const x = centerX(def.z) + def.side * (380 + this.rand() * 260);
      const ground = heightAt(x, def.z);
      const y = ground + 260 + this.rand() * 180;

      const g = new THREE.Group();
      g.position.set(x, y, def.z);
      const envMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(def.hue, 0.65, 0.55),
        roughness: 0.85,
      });
      const env = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), envMat);
      env.scale.set(10, 12, 10);
      g.add(env);

      const skirt = new THREE.Mesh(new THREE.ConeGeometry(4.2, 5, 12, 1, true), envMat);
      skirt.position.y = -12;
      skirt.rotation.x = Math.PI;
      g.add(skirt);

      const basket = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 3), basketMat);
      basket.position.y = -19;
      g.add(basket);

      const ropePts = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          ropePts.push(new THREE.Vector3(sx * 1.3, -17.8, sz * 1.3));
          ropePts.push(new THREE.Vector3(0, -9, 0));
        }
      }
      const ropeGeo = new THREE.BufferGeometry().setFromPoints(ropePts);
      g.add(new THREE.LineSegments(ropeGeo, ropeMat));

      this.root.add(g);
      this.#addContactShadow(x, def.z, 18, ground);
      this.balloons.push({
        group: g,
        baseY: y,
        phase: this.rand() * Math.PI * 2,
        baseRotY: this.rand() * Math.PI * 2,
        kind: "balloon",
      });
    }

    // A couple of paragliders sharing the same gentle drift.
    for (const f of [0.44, 0.79]) {
      const z = this.#courseZ(f);
      const x = centerX(z) + (this.rand() * 2 - 1) * 320;
      const ground = heightAt(x, z);
      const y = ground + 210 + this.rand() * 140;
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const wingMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(this.rand(), 0.7, 0.58),
        roughness: 0.8,
        side: THREE.DoubleSide,
      });
      const wing = new THREE.Mesh(new THREE.TorusGeometry(11, 0.55, 6, 22, Math.PI), wingMat);
      wing.rotation.x = 0.22;
      g.add(wing);
      const pilot = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 1.2), basketMat);
      pilot.position.y = -7;
      g.add(pilot);
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-11, 0, 0), new THREE.Vector3(0, -6, 0),
        new THREE.Vector3(11, 0, 0), new THREE.Vector3(0, -6, 0),
      ]);
      g.add(new THREE.LineSegments(lineGeo, ropeMat));
      this.root.add(g);
      this.#addContactShadow(x, z, 14, ground);
      this.balloons.push({
        group: g,
        baseY: y,
        phase: this.rand() * Math.PI * 2,
        baseRotY: (this.rand() - 0.5) * 0.6,
        kind: "paraglider",
      });
    }
  }

  // ---------------------------------------------------------- flags

  #buildFlags() {
    const spots = [];
    for (let i = 0; i < 6; i++) {
      spots.push({ z: this.#courseZ((i + 0.5) / 6), side: i % 2 === 0 ? -1 : 1 });
    }
    const perLine = 9;
    const flagGeo = new THREE.PlaneGeometry(3.4, 2.3);
    flagGeo.translate(0, -1.15, 0); // hang from the top edge
    const flagMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 });
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, spots.length * perLine);
    flags.frustumCulled = false;

    const poleGeo = new THREE.CylinderGeometry(0.35, 0.5, 28, 5);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 1 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, spots.length * 2);
    poles.frustumCulled = false;

    const m = new THREE.Matrix4();
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    const color = new THREE.Color();
    const palette = [0xd94f3d, 0xe8b23a, 0x3f7fb8, 0x3f9d63, 0xe8e2d1];

    let fi = 0;
    let pi = 0;
    for (const spot of spots) {
      const x = centerX(spot.z) + spot.side * (430 + this.rand() * 240);
      const ground = heightAt(x, spot.z);
      const half = 20;
      for (const dz of [-half, half]) {
        p.set(x, ground + 14, spot.z + dz);
        _q1.identity();
        m.compose(p, _q1, s);
        poles.setMatrixAt(pi++, m);
        this.#addContactShadow(x, spot.z + dz, 9, ground);
      }
      for (let i = 0; i < perLine; i++) {
        const t = (i + 0.5) / perLine;
        const zz = spot.z - half + t * half * 2;
        const y = ground + 26 - Math.sin(Math.PI * t) * 4;
        this.flags.push({
          x,
          y,
          z: zz,
          phase: this.rand() * Math.PI * 2,
          speed: 1.4 + this.rand() * 1.2,
          baseYaw: (this.rand() - 0.5) * 0.4,
        });
        color.setHex(palette[i % palette.length]);
        flags.setColorAt(fi++, color);
      }
    }
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
    this.flagMesh = flags;
    this.root.add(flags, poles);
  }

  // ------------------------------------------------------- windsocks

  #buildWindsocks() {
    const spots = [];
    for (let i = 0; i < 5; i++) {
      spots.push({ z: this.#courseZ((i + 0.5) / 5), side: i % 2 === 0 ? 1 : -1 });
    }
    const poleGeo = new THREE.CylinderGeometry(0.4, 0.6, 18, 5);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a4a34, roughness: 1 });
    const sockMat = new THREE.MeshStandardMaterial({
      color: 0xe8622d,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xf0ede2,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });

    for (const spot of spots) {
      const x = centerX(spot.z) + spot.side * (420 + this.rand() * 220);
      const ground = heightAt(x, spot.z);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x, ground + 9, spot.z);
      this.root.add(pole);
      this.#addContactShadow(x, spot.z, 9, ground);

      const g = new THREE.Group();
      g.position.set(x, ground + 18, spot.z);
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.2, 8, 8, 1, true), sockMat);
      sock.rotation.z = -Math.PI / 2;
      sock.position.x = 4;
      g.add(sock);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.7, 2.6, 8, 1, true), stripeMat);
      stripe.rotation.z = -Math.PI / 2;
      stripe.position.x = 5.6;
      g.add(stripe);
      this.root.add(g);
      this.windsocks.push({
        group: g,
        phase: this.rand() * Math.PI * 2,
        baseYaw: this.rand() * Math.PI * 2,
      });
    }
  }

  // ------------------------------------------------ cloud shreds

  #buildClouds() {
    // Soft cloud shreds caught on the ridge flanks + a few high valley wisps.
    // One instanced draw call; tinted per map from the sky palette.
    const count = 34;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const cloudC = this.skyPalette?.cloudColor?.isColor
      ? this.skyPalette.cloudColor.clone().lerp(new THREE.Color(0xffffff), 0.25)
      : new THREE.Color(0xe9f0f7);
    const mat = new THREE.MeshBasicMaterial({
      map: cloudTexture(),
      color: cloudC,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.cloudMesh = new THREE.InstancedMesh(geo, mat, count);
    this.cloudMesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const high = i >= 26;
      const z = -260 - this.rand() * Math.max(1200, COURSE.startZ - this.finishZ - 1000);
      const cx = centerX(z);
      if (high) {
        const x = cx + (this.rand() * 2 - 1) * 420;
        const base = heightAt(cx, z);
        this.clouds.push({
          x, y: base + 330 + this.rand() * 340, z,
          sx: 200 + this.rand() * 220, sz: 75 + this.rand() * 80,
          phase: this.rand() * Math.PI * 2,
          speed: 0.05 + this.rand() * 0.05,
          rot: this.rand() * Math.PI,
        });
      } else {
        const side = this.rand() < 0.5 ? -1 : 1;
        const off = 220 + this.rand() * 520;
        const x = cx + side * off;
        const h = heightAt(x, z);
        this.clouds.push({
          x, y: h + 16 + this.rand() * 64, z,
          sx: 80 + this.rand() * 150, sz: 36 + this.rand() * 70,
          phase: this.rand() * Math.PI * 2,
          speed: 0.05 + this.rand() * 0.05,
          rot: this.rand() * Math.PI,
        });
      }
    }
    this.root.add(this.cloudMesh);
  }

  // ------------------------------------------------------ falling debris

  // Small rock chips that crumble off the walls near the player. A pooled
  // instanced mesh: one draw call, no allocations per spawn.
  #buildDebris() {
    const geo = new THREE.TetrahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ map: rockTexture(), color: 0x9a8f82, roughness: 1, flatShading: true });
    this.debrisMesh = new THREE.InstancedMesh(geo, mat, DEBRIS_MAX);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < DEBRIS_MAX; i++) {
      this.debrisMesh.setMatrixAt(i, zero);
      this.debris.push({ life: 0, maxLife: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, size: 1 });
    }
    this.root.add(this.debrisMesh);
  }

  #animateDebris(dt) {
    if (!this.debrisMesh || dt <= 0) return;
    const p = this.playerPos;
    // Crumble a chip off a nearby wall now and then.
    if (Math.random() < dt * 7) {
      const x = p.x + (Math.random() * 2 - 1) * 240;
      const z = p.z - Math.random() * 160;
      const h = heightAt(x, z);
      if (h > p.y + 12) {
        const d = this.debris[this._debrisIndex++ % this.debris.length];
        d.x = x;
        d.y = h - 2 - Math.random() * 12;
        d.z = z;
        d.vx = (Math.random() - 0.5) * 3;
        d.vy = -1 - Math.random() * 3;
        d.vz = -0.5;
        d.spin = Math.random() * 6;
        d.size = 0.5 + Math.random() * 1.5;
        d.maxLife = d.life = 2.5 + Math.random() * 2;
      }
    }
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (d.life > 0) {
        d.life -= dt;
        d.vy -= 14 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        const ground = heightAt(d.x, d.z);
        if (d.y < ground + 0.6) {
          d.y = ground + 0.6;
          d.vy *= -0.25;
          d.vx *= 0.55;
          d.vz *= 0.55;
        }
        d.spin += dt * 5;
        _e1.set(d.spin, d.spin * 0.6, 0);
        _q1.setFromEuler(_e1);
        _v1.set(d.x, d.y, d.z);
        _v2.setScalar(d.size * Math.min(1, d.life));
        _m1.compose(_v1, _q1, _v2);
      } else {
        _m1.makeScale(0, 0, 0);
      }
      this.debrisMesh.setMatrixAt(i, _m1);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------- snow plumes

  #buildPlumes() {
    const count = 90;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.plumeMesh = new THREE.InstancedMesh(geo, mat, count);
    this.plumeMesh.frustumCulled = false;
    this.plumeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < count; i++) {
      this.plumes.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1 });
      _m1.makeScale(0, 0, 0);
      this.plumeMesh.setMatrixAt(i, _m1);
    }
    this.root.add(this.plumeMesh);
  }

  #spawnPlume(pos, ground) {
    for (let n = 0; n < 4; n++) {
      const p = this.plumes[this._plumeIndex];
      this._plumeIndex = (this._plumeIndex + 1) % this.plumes.length;
      p.x = pos.x + (this.rand() - 0.5) * 16;
      p.z = pos.z + (this.rand() - 0.5) * 16 + 6;
      p.y = ground + 1.2;
      p.vx = (this.rand() - 0.5) * 7;
      p.vz = (this.rand() - 0.5) * 7;
      p.vy = 5 + this.rand() * 9;
      p.maxLife = 0.55 + this.rand() * 0.6;
      p.life = p.maxLife;
      p.size = 2.5 + this.rand() * 4.5;
    }
  }

  // ------------------------------------------------ contact shadows / AO
  // One instanced quad layer for the whole world: a tighter contact shadow
  // plus a wide, faint ambient skirt, both aligned to the slope normal so
  // they hug walls instead of floating. Two draw calls total.

  #buildContactShadows() {
    const list = this._contactShadows;
    if (!list.length) return;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const m = new THREE.Matrix4();
    const e = 8;

    const makeLayer = (opacity, spread) => {
      const mat = new THREE.MeshBasicMaterial({
        map: shadowTexture(),
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        toneMapped: false,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const hx = heightAt(t.x + e, t.z) - heightAt(t.x - e, t.z);
        const hz = heightAt(t.x, t.z + e) - heightAt(t.x, t.z - e);
        nrm.set(-hx, 2 * e, -hz).normalize();
        p.set(t.x + nrm.x * 0.6, t.y + nrm.y * 0.6, t.z + nrm.z * 0.6);
        q.setFromUnitVectors(up, nrm);
        const r = t.r * spread * 2;
        s.set(r, 1, r);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
      }
      this.root.add(mesh);
    };
    makeLayer(0.5, 1);
    makeLayer(0.2, 2.1);
  }
  // ============================================== environment v4 systems
  // Slow airships drifting high over the valley flanks (all maps). Uses the
  // Blender airship model (~41 m, nose −Z) instanced per material slot.
  #buildAirships() {
    const parts = this.#modelInstances({
      model: "airship",
      base: "airships",
      count: 2,
      variant: "airship",
      frustumCulled: false,
      dynamic: true,
    });
    const lights = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      8,
    );
    lights.name = "airship-lights";
    lights.userData = { asset: "lights", base: "airships" };
    lights.frustumCulled = false;
    lights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const lc = new THREE.Color();
    const lightCols = [0xff4a4a, 0xfff0c8, 0xff4a4a, 0xffd28a];
    for (let i = 0; i < 8; i++) {
      lc.setHex(lightCols[i % 4]);
      lights.setColorAt(i, lc);
    }
    if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
    for (const m of [...parts, lights]) this.root.add(m);
    const ships = [];
    const defs = [
      { f: 0.3, side: -1, off: 340, alt: 320, phase: 0.4, dir: 1 },
      { f: 0.7, side: 1, off: 390, alt: 350, phase: 2.3, dir: -1 },
    ];
    for (const d of defs) {
      const z0 = this.#courseZ(d.f);
      const x0 = centerX(z0) + d.side * (d.off + this.rand() * 80);
      const gy = Math.max(heightAt(x0, z0), heightAt(centerX(z0), z0));
      ships.push({
        x: x0, cx0: centerX(z0), y: gy + d.alt, z0, phase: d.phase, dir: d.dir,
        drift: 80 + this.rand() * 60, sway: 24 + this.rand() * 26,
      });
    }
    this.airships = { parts, mesh: parts[0], lights, ships, meshes: [...parts, lights] };
  }

  #animateAirships() {
    const a = this.airships;
    if (!a) return;
    const t = this.time;
    const S = _AIRSHIP_SCALE;
    let li = 0;
    for (let i = 0; i < a.ships.length; i++) {
      const s = a.ships[i];
      const w = t * 0.022 + s.phase;
      const z = s.z0 + Math.sin(w) * s.drift * s.dir;
      const x = centerX(z) + (s.x - s.cx0) + Math.sin(t * 0.03 + s.phase * 1.7) * s.sway;
      const y = s.y + Math.sin(t * 0.14 + s.phase) * 11 + Math.sin(t * 0.05 + s.phase * 0.6) * 7;
      // Nose −Z faces the path velocity (drift + cross-sway + corridor curve).
      const vz = Math.cos(w) * s.drift * s.dir * 0.022;
      const vx = Math.cos(t * 0.03 + s.phase * 1.7) * s.sway * 0.03 + (centerX(z + 0.5) - centerX(z - 0.5)) * vz;
      const yaw = Math.atan2(-vx, -vz);
      _e1.set(Math.sin(t * 0.12 + s.phase) * 0.012, yaw, Math.sin(t * 0.19 + s.phase) * 0.035);
      _q1.setFromEuler(_e1);
      _v1.set(x, y, z);
      _v2.set(S, S, S);
      _m1.compose(_v1, _q1, _v2);
      for (const im of a.parts) im.setMatrixAt(i, _m1);
      for (let j = 0; j < 4; j++) {
        const la = _AIRSHIP_LIGHTS[j];
        _v3.set(la[0] * S, la[1] * S, la[2] * S).applyQuaternion(_q1).add(_v1);
        const blink = j === 0 || j === 2 ? 0.35 + 0.95 * (0.5 + 0.5 * Math.sin(t * 2.8 + s.phase * 3 + j * 1.7)) : 0.85;
        const sz = (j === 1 ? 0.95 : 0.68) * blink;
        _q2.copy(_q1);
        _v2.set(sz, sz, sz);
        _m1.compose(_v3, _q2, _v2);
        a.lights.setMatrixAt(li++, _m1);
      }
    }
    for (const im of a.parts) im.instanceMatrix.needsUpdate = true;
    a.lights.instanceMatrix.needsUpdate = true;
  }

  // Ridge-hugging blowing-snow wisps (one additive Points call).
  #buildSpindrift(kind) {
    const rand = mulberry32((this.seed ^ (kind === "glacier" ? 0x51a7c3d1 : 0x2b91e7a5)) >>> 0);
    const positions = [];
    const seeds = [];
    const sizes = [];
    const wisps = kind === "glacier" ? 9 : 14;
    const per = 12;
    for (let w = 0; w < wisps; w++) {
      const z = this.#courseZ(0.05 + ((w + 0.5) / wisps) * 0.9) + (rand() - 0.5) * 90;
      const side = w % 2 ? 1 : -1;
      const off = kind === "glacier" ? 120 + rand() * 300 : 240 + rand() * 480;
      const x = centerX(z) + side * off;
      const y = heightAt(x, z) + 10 + rand() * 28;
      for (let k = 0; k < per; k++) {
        positions.push(x + (rand() - 0.5) * 96, y + (rand() - 0.5) * 16, z + (rand() - 0.5) * 130);
        seeds.push(rand());
        sizes.push(kind === "glacier" ? 12 + rand() * 20 : 10 + rand() * 18);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
    geo.setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
    const mat = makeSpindriftMaterial(kind === "glacier" ? 0xcfefff : 0xffffff);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.name = "world-spindrift";
    this.root.add(pts);
    this.spindrift = { points: pts, mat };
  }

  // Alpine life: two gondola lift lines, avalanche fences and cairns.
  #buildAlpineLife() {
    const rand = mulberry32((this.seed ^ 0x60d01a11) >>> 0);
    const theme = this.#fanTheme();
    const lineDefs = [
      { f0: 0.12, f1: 0.46, side: -1, off: 340 + rand() * 70, spans: 8, t0: 0.05, speed: 0.0034 },
      { f0: 0.55, f1: 0.9, side: 1, off: 360 + rand() * 80, spans: 9, t0: 0.55, speed: 0.003 },
    ];
    let pylonCount = 0;
    for (const d of lineDefs) pylonCount += d.spans + 1;
    const pylons = new THREE.InstancedMesh(
      makePylonGeometry(theme),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.5 }),
      pylonCount,
    );
    pylons.frustumCulled = false;
    let pCount = 0;
    const cableParts = [];
    const lines = [];
    for (const def of lineDefs) {
      const K = def.spans;
      const zA = COURSE.startZ - this.courseLength * def.f0;
      const zB = COURSE.startZ - this.courseLength * def.f1;
      const nodes = [];
      for (let j = 0; j <= K; j++) {
        const z = THREE.MathUtils.lerp(zA, zB, j / K);
        const x = centerX(z) + def.side * def.off + Math.sin(j * 1.1 + def.off) * 16;
        const ground = heightAt(x, z);
        nodes.push({ x, z, ground, top: ground + 46 + Math.sin(j * 0.8 + def.f0 * 9) * 6 });
      }
      // Keep spans well above relief between pylons.
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 0; j < K; j++) {
          const a = nodes[j], b = nodes[j + 1];
          let need = 0;
          for (let s = 1; s < 6; s++) {
            const tt = s / 6;
            const x = THREE.MathUtils.lerp(a.x, b.x, tt);
            const z = THREE.MathUtils.lerp(a.z, b.z, tt);
            need = Math.max(need, heightAt(x, z) + 44);
          }
          if (a.top < need) a.top = need;
          if (b.top < need) b.top = need;
        }
      }
      for (let j = 0; j <= K; j++) {
        const nd = nodes[j];
        const h = Math.max(28, nd.top - nd.ground);
        _q1.setFromAxisAngle(UP_AXIS, Math.sin(j * 0.7 + def.f0) * 0.12);
        _v1.set(nd.x, nd.ground - 1.5, nd.z);
        _v2.set(h * 0.34, h, h * 0.34);
        _m1.compose(_v1, _q1, _v2);
        pylons.setMatrixAt(pCount++, _m1);
      }
      // Two parallel haul cables over the cross-arm pulleys.
      for (const cx of [-1, 1]) {
        const pts = [];
        for (let j = 0; j < K; j++) {
          const a = nodes[j], b = nodes[j + 1];
          const spanLen = Math.hypot(b.x - a.x, b.z - a.z);
          const sag = 6 + spanLen * 0.022;
          for (let s = j === 0 ? 0 : 1; s <= 6; s++) {
            const tt = s / 6;
            pts.push(new THREE.Vector3(
              THREE.MathUtils.lerp(a.x, b.x, tt) + cx * 5.9,
              THREE.MathUtils.lerp(a.top, b.top, tt) + 1.2 - sag * Math.sin(Math.PI * tt),
              THREE.MathUtils.lerp(a.z, b.z, tt),
            ));
          }
        }
        const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.02);
        cableParts.push({ geo: new THREE.TubeGeometry(curve, 88, 0.3, 3, false), color: 0x262c34 });
      }
      lines.push({ K, nodes });
    }
    pylons.count = pCount;
    pylons.name = "gondola-pylons";
    this.root.add(pylons);
    const cables = new THREE.Mesh(
      mergeColored(cableParts),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.35 }),
    );
    cables.frustumCulled = false;
    cables.name = "gondola-cables";
    this.root.add(cables);

    // 10 slowly gliding Blender gondola cabins (5 per line), instanced per
    // material slot; the roof grip sits on the cable anchor and the cabin
    // hangs below with warm emissive windows.
    const cabinCount = 10;
    const names = {
      enamel: "gondola-cabins",
      emissive: "gondola-lights",
      metal: "gondola-cabins:metal",
      dark: "gondola-cabins:dark",
      warning: "gondola-cabins:warning",
    };
    const cabinParts = this.#modelInstances({
      model: "gondola",
      base: "gondola-cabins",
      count: cabinCount,
      variant: "gondola",
      nameOf: (slot) => names[slot] || `gondola-cabins:${slot}`,
      frustumCulled: false,
    });
    const cabins = cabinParts.find((m) => m.userData.slot === "enamel");
    const lights = cabinParts.find((m) => m.userData.slot === "emissive");
    for (const m of cabinParts) {
      this.root.add(m);
    }
    const cabinCols = [0xc93b34, 0xe0a832, 0x2f78b8, 0x3c9a6c];
    const c = new THREE.Color();
    const cabinList = [];
    const perLine = cabinCount / 2;
    for (let i = 0; i < cabinCount; i++) {
      const lineIdx = i % 2;
      const slot = Math.floor(i / 2);
      const def = lineDefs[lineIdx];
      c.setHex(cabinCols[i % 4]);
      cabins.setColorAt(i, c);
      cabinList.push({
        lineIdx,
        t0: (def.t0 + slot / perLine + rand() * 0.02) % 1,
        speed: def.speed * (0.86 + rand() * 0.28),
        scale: 1.62 + rand() * 0.16,
        phase: rand() * Math.PI * 2,
      });
    }
    if (cabins.instanceColor) cabins.instanceColor.needsUpdate = true;
    this.gondolas = { pylons, cables, cabins, lights, parts: cabinParts, lines, cabinList };

    // Avalanche fences on steep flank benches.
    const fenceCount = 30;
    const fences = new THREE.InstancedMesh(
      makeAvalancheFenceGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
      fenceCount,
    );
    fences.frustumCulled = false;
    let fi = 0;
    for (let s = 0; s < 6 && fi < fenceCount; s++) {
      const zBase = this.#courseZ(0.14 + s * 0.14);
      const side = s % 2 ? 1 : -1;
      let bx = 0, bz = zBase, ok = false;
      for (let tr = 0; tr < 16 && !ok; tr++) {
        const z = zBase + (rand() - 0.5) * 420;
        const x = centerX(z) + side * (240 + rand() * 300);
        const sl = slopeAt(x, z);
        const hh = heightAt(x, z);
        if (sl > 0.2 && sl < 1.15 && hh < this.treeline + 500) { bx = x; bz = z; ok = true; }
      }
      if (!ok) continue;
      for (let k = 0; k < 5 && fi < fenceCount; k++) {
        const z = bz + (k - 2) * 6.8;
        const x = bx + Math.sin(k * 0.9 + s) * 2.6;
        const y = heightAt(x, z) + 0.1;
        _e1.set((rand() - 0.5) * 0.1, (side > 0 ? -0.15 : 0.15) + (rand() - 0.5) * 0.25, (rand() - 0.5) * 0.08);
        _q1.setFromEuler(_e1);
        const sc = 1.65 + rand() * 0.55;
        _v1.set(x, y, z);
        _v2.set(sc, sc, sc);
        _m1.compose(_v1, _q1, _v2);
        fences.setMatrixAt(fi++, _m1);
      }
    }
    fences.count = fi;
    fences.name = "alpine-avalanche-fences";
    if (fi) this.root.add(fences);

    // Stone cairns marking viewpoints and ridgelines.
    const cairnCount = 16;
    const cairns = new THREE.InstancedMesh(
      makeCairnGeometry(this.palette),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }),
      cairnCount,
    );
    cairns.frustumCulled = false;
    let ci = 0, cg = 0;
    while (ci < cairnCount && cg++ < 240) {
      const z = this.#courseZ(0.06 + rand() * 0.9);
      const side = rand() < 0.5 ? -1 : 1;
      const x = centerX(z) + side * (150 + rand() * 520);
      const h = heightAt(x, z);
      if (h > this.treeline + 520) continue;
      if (slopeAt(x, z) > 0.9) continue;
      const sc = 1.2 + rand() * 1.9;
      _e1.set(0, rand() * Math.PI * 2, 0);
      _q1.setFromEuler(_e1);
      _v1.set(x, h - 0.35 * sc, z);
      _v2.set(sc, sc, sc);
      _m1.compose(_v1, _q1, _v2);
      cairns.setMatrixAt(ci++, _m1);
      this.#addContactShadow(x, z, 7 * sc, h);
    }
    cairns.count = ci;
    cairns.name = "alpine-cairns";
    if (ci) this.root.add(cairns);
  }

  #animateGondolas() {
    const g = this.gondolas;
    if (!g) return;
    const t = this.time;
    for (let i = 0; i < g.cabinList.length; i++) {
      const c = g.cabinList[i];
      const line = g.lines[c.lineIdx];
      let u = (c.t0 + t * c.speed) % 1;
      if (u < 0) u += 1;
      const K = line.K;
      const f = u * K;
      const j = Math.min(K - 1, Math.floor(f));
      const lt = f - j;
      const a = line.nodes[j], b = line.nodes[j + 1];
      const spanLen = Math.hypot(b.x - a.x, b.z - a.z);
      const sag = 6 + spanLen * 0.022;
      const cx = THREE.MathUtils.lerp(a.x, b.x, lt);
      const cz = THREE.MathUtils.lerp(a.z, b.z, lt);
      // Cable height at lt; the model pivot is the roof grip / cable clamp.
      const cy = THREE.MathUtils.lerp(a.top, b.top, lt) + 1.2 - sag * Math.sin(Math.PI * lt);
      const sc = c.scale;
      // Swing about the grip (no pivot offset needed).
      _e1.set(Math.sin(t * 0.7 + c.phase * 1.3) * 0.022, 0, Math.sin(t * 0.9 + c.phase) * 0.05);
      _q1.setFromEuler(_e1);
      _v1.set(cx, cy - 0.08, cz);
      _v2.set(sc, sc, sc);
      _m1.compose(_v1, _q1, _v2);
      for (const im of g.parts) im.setMatrixAt(i, _m1);
    }
    for (const im of g.parts) im.instanceMatrix.needsUpdate = true;
  }

  // Glassfall city life: traffic, barges, holo billboards, skybridges, neon.
  #buildCityLife() {
    const rand = mulberry32((this.seed ^ 0xc17e11fe) >>> 0);
    const spots = this.cityTowerSpots;
    const zTop = COURSE.startZ + 80;
    const zBot = this.finishZ - 950;
    const spanZ = zTop - zBot;
    const col = new THREE.Color();

    // ---- Traffic streams on both riverside roads (~60 vehicles).
    const lanes = [
      { road: -40, lane: -4.4, dz: -1 },
      { road: -40, lane: 4.4, dz: 1 },
      { road: 40, lane: -4.4, dz: 1 },
      { road: 40, lane: 4.4, dz: -1 },
    ];
    const vehCount = 60;
    const carNames = {
      enamel: "city-traffic",
      glass: "city-traffic:glass",
      rubber: "city-traffic:rubber",
      dark: "city-traffic:dark",
      metal: "city-traffic:metal",
      lamp: "city-traffic-lights",
      tail: "city-traffic-lights:tail",
    };
    const vehParts = this.#modelInstances({
      model: "city_car",
      base: "city-traffic",
      count: vehCount,
      variant: "car",
      nameOf: (slot) => carNames[slot] || `city-traffic:${slot}`,
      frustumCulled: false,
    });
    const vehMesh = vehParts.find((m) => m.userData.slot === "enamel");
    const vehLights = vehParts.find((m) => m.userData.slot === "lamp");
    for (const m of vehParts) this.root.add(m);
    const paint = [0xe8e8e8, 0xc93a34, 0x2f5f9e, 0x3b8f8a, 0xd8a932, 0x3a414c, 0x9aa6b4, 0x8a4bb0];
    const vehicles = [];
    for (let i = 0; i < vehCount; i++) {
      const lane = lanes[i % 4];
      const slot = Math.floor(i / 4);
      const truck = rand() < 0.24;
      const v = {
        road: lane.road, lane: lane.lane, dz: lane.dz,
        s0: ((slot + rand() * 0.7) / 15) * spanZ,
        speed: 19 + rand() * 15 - (truck ? 3 : 0),
        sx: truck ? 1.3 : 1.15 + rand() * 0.07,
        sy: truck ? 1.3 : 1.04 + rand() * 0.06,
        sz: truck ? 1.72 : 1.12 + rand() * 0.11,
      };
      vehicles.push(v);
      col.setHex(paint[Math.floor(rand() * paint.length)]);
      vehMesh.setColorAt(i, col);
    }
    if (vehMesh.instanceColor) vehMesh.instanceColor.needsUpdate = true;
    this.traffic = { parts: vehParts, mesh: vehMesh, lights: vehLights, vehicles, zTop, zBot, spanZ };

    // ---- River boats with wakes + lights (Blender river_boat model).
    const bargeCount = 8;
    const boatNames = {
      enamel: "city-barges",
      wood: "city-barges:wood",
      dark: "city-barges:dark",
      emissive: "city-barge-lights",
      warning: "city-barges:warning",
    };
    const boatParts = this.#modelInstances({
      model: "river_boat",
      base: "city-barges",
      count: bargeCount,
      variant: "boat",
      nameOf: (slot) => boatNames[slot] || `city-barges:${slot}`,
      frustumCulled: false,
    });
    const barges = boatParts.find((m) => m.userData.slot === "enamel");
    const bLights = boatParts.find((m) => m.userData.slot === "emissive");
    const bTop = zTop - 300, bBot = zBot + 700;
    const bSpan = bTop - bBot;
    const wakeTex = makeWakeTexture();
    this._wakeTex = wakeTex;
    const wakeGeo = new THREE.PlaneGeometry(1, 1);
    wakeGeo.rotateX(Math.PI / 2);
    const wakeMat = new THREE.MeshBasicMaterial({
      map: wakeTex, transparent: true, opacity: 0.85, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    });
    const wakes = new THREE.InstancedMesh(wakeGeo, wakeMat, bargeCount);
    wakes.name = "city-barge-wakes";
    wakes.userData = { asset: "fx", base: "city-barges" };
    for (const m of [...boatParts, wakes]) {
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(m);
    }
    wakes.renderOrder = 2;
    // Subtle per-boat hull livery variation (instanceColor on enamel only).
    const boatTints = [0xffffff, 0xfff1dc, 0xe4f0ff, 0xffe6dd, 0xf0fff2];
    const bargeList = [];
    for (let i = 0; i < bargeCount; i++) {
      col.setHex(boatTints[i % boatTints.length]);
      barges.setColorAt(i, col);
      bargeList.push({
        s0: ((i + 0.2 + rand() * 0.5) / bargeCount) * bSpan,
        speed: 5.5 + rand() * 3.2,
        lateral: (rand() - 0.5) * 13,
        len: 1.14 + rand() * 0.24,
        phase: rand() * Math.PI * 2,
      });
    }
    if (barges.instanceColor) barges.instanceColor.needsUpdate = true;
    this.barges = { parts: boatParts, mesh: barges, lights: bLights, wakes, list: bargeList, top: bTop, bot: bBot, span: bSpan };

    // ---- Holographic billboards + projector beams on tower clusters.
    const tall = spots.slice().sort((a, b) => b.h - a.h);
    const chosen = [];
    for (const s of tall) {
      if (s.h < 230 || s.halfX < 12) continue;
      let ok = true;
      for (const c of chosen) {
        if (Math.abs(c.z - s.z) < 150 && c.side === s.side) { ok = false; break; }
      }
      if (!ok) continue;
      chosen.push(s);
      if (chosen.length >= 18) break;
    }
    if (chosen.length) {
      const holoMat = makeHoloMaterial({ holoA: 0xff4fd0, holoB: 0x3fe2ff, holoC: 0xffe680 });
      const panels = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), holoMat, chosen.length);
      const frames = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.4, metalness: 0.62 }),
        chosen.length,
      );
      panels.name = "city-holo-panels";
      frames.name = "city-holo-frames";
      panels.frustumCulled = false;
      frames.frustumCulled = false;
      chosen.forEach((s, i) => {
        const ph = THREE.MathUtils.clamp(s.h * 0.34, 70, 190);
        const pw = ph * 0.44;
        const px = s.x - s.side * (s.halfX + 3.5);
        const py = s.baseY + s.h * 0.56;
        const pz = s.z;
        const yaw = -s.side * Math.PI / 2;
        _e1.set(0, yaw, 0);
        _q1.setFromEuler(_e1);
        _v1.set(px, py, pz);
        _v2.set(pw, ph, 1);
        _m1.compose(_v1, _q1, _v2);
        panels.setMatrixAt(i, _m1);
        _v1.set(px + s.side * 2.5, py, pz);
        _v2.set(2.2, ph * 1.04, pw * 1.04);
        _m1.compose(_v1, _q1, _v2);
        frames.setMatrixAt(i, _m1);
      });
      this.root.add(frames, panels);
      const beamGeo = new THREE.CylinderGeometry(0.22, 0.55, 1, 8, 1, true);
      beamGeo.translate(0, 0.5, 0);
      const beamMat = makeHoloBeamMaterial(0xff5fd0);
      const beamN = Math.min(10, chosen.length);
      const beams = new THREE.InstancedMesh(beamGeo, beamMat, beamN);
      beams.name = "city-holo-beams";
      beams.frustumCulled = false;
      for (let i = 0; i < beamN; i++) {
        const s = chosen[(i * 2) % chosen.length];
        const bh = 70 + (i % 4) * 26;
        const br = 12 + (i % 3) * 5;
        _q1.identity();
        _v1.set(s.x, s.topY - 2, s.z);
        _v2.set(br, bh, br);
        _m1.compose(_v1, _q1, _v2);
        beams.setMatrixAt(i, _m1);
      }
      this.root.add(beams);
      this.holo = { panels, frames, beams, mat: holoMat, beamMat, count: chosen.length };
    }

    // ---- Skybridges between neighbouring same-side skyline towers.
    const bridgeList = [];
    const cand = tall.filter((s) => s.h > 200 && s.side === 1).concat(tall.filter((s) => s.h > 200 && s.side === -1));
    const used = new Set();
    for (let i = 0; i < cand.length && bridgeList.length < 12; i++) {
      if (used.has(cand[i])) continue;
      const a = cand[i];
      let best = null, bestScore = 270;
      for (let j = 0; j < cand.length; j++) {
        const b = cand[j];
        if (b === a || used.has(b) || b.side !== a.side) continue;
        const dz = Math.abs(b.z - a.z);
        const dx = Math.abs(b.x - a.x);
        const d = Math.hypot(dx, dz);
        if (dz < 70 || d > 235 || d < 80) continue;
        if (Math.min(a.h, b.h) < 210) continue;
        const score = d + dz * 0.2;
        if (score < bestScore) { bestScore = score; best = b; }
      }
      if (!best) continue;
      const yLow = Math.max(a.baseY + a.h * 0.35, best.baseY + best.h * 0.35);
      const yHigh = Math.min(a.baseY + a.h * 0.82, best.baseY + best.h * 0.82);
      if (yLow > yHigh) continue;
      used.add(a);
      used.add(best);
      const dx = best.x - a.x, dz = best.z - a.z;
      const len = Math.hypot(dx, dz);
      bridgeList.push({ x: (a.x + best.x) * 0.5, y: (yLow + yHigh) * 0.5, z: (a.z + best.z) * 0.5, len: len * 0.9, yaw: Math.atan2(-dz, dx) });
    }
    if (bridgeList.length) {
      const bGeo = new THREE.BoxGeometry(1, 1, 1);
      const bridges = new THREE.InstancedMesh(
        bGeo,
        new THREE.MeshStandardMaterial({ color: 0x2b3442, roughness: 0.34, metalness: 0.58, emissive: 0x0a1622, emissiveIntensity: 0.35 }),
        bridgeList.length,
      );
      const strips = new THREE.InstancedMesh(bGeo, new THREE.MeshBasicMaterial({ color: 0x62e7ff, toneMapped: false }), bridgeList.length);
      bridges.name = "city-skybridges";
      strips.name = "city-skybridge-neon";
      bridges.frustumCulled = false;
      strips.frustumCulled = false;
      bridgeList.forEach((b, i) => {
        _e1.set(0, b.yaw, 0);
        _q1.setFromEuler(_e1);
        _v1.set(b.x, b.y, b.z);
        _v2.set(b.len, 7.2, 6.2);
        _m1.compose(_v1, _q1, _v2);
        bridges.setMatrixAt(i, _m1);
        _v1.set(b.x, b.y - 3.9, b.z);
        _v2.set(b.len * 0.98, 0.5, 6.6);
        _m1.compose(_v1, _q1, _v2);
        strips.setMatrixAt(i, _m1);
      });
      this.root.add(bridges, strips);
      this.skybridges = { bridges, strips, count: bridgeList.length };
    }

    // ---- Glowing rooftop crown rings on the tallest towers.
    const crownGeo = new THREE.TorusGeometry(1.0, 0.075, 3, 12);
    crownGeo.rotateX(Math.PI / 2);
    const crownCount = Math.min(16, tall.length);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), crownCount);
    crowns.name = "city-roof-halos";
    crowns.frustumCulled = false;
    const crownCols = [0xff5cb0, 0x5fe6ff, 0xffd166];
    for (let i = 0; i < crownCount; i++) {
      const s = tall[i];
      const r = Math.max(7, s.halfX * 0.55);
      _q1.identity();
      _v1.set(s.x, s.topY + 4.5, s.z);
      _v2.set(r, 1, r);
      _m1.compose(_v1, _q1, _v2);
      crowns.setMatrixAt(i, _m1);
      col.setHex(crownCols[i % 3]);
      crowns.setColorAt(i, col);
    }
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    this.root.add(crowns);
  }

  #animateTraffic() {
    const tr = this.traffic;
    if (!tr) return;
    const t = this.time;
    for (let i = 0; i < tr.vehicles.length; i++) {
      const v = tr.vehicles[i];
      let s = (v.s0 + t * v.speed) % tr.spanZ;
      if (s < 0) s += tr.spanZ;
      const z = v.dz < 0 ? tr.zTop - s : tr.zBot + s;
      const slope = (this.#cityRiverX(z + 12) - this.#cityRiverX(z - 12)) / 24;
      const x = this.#cityRiverX(z) + v.road + v.lane;
      // city_car nose is −Z: face the velocity vector (slope·dz, dz).
      _e1.set(0, Math.atan2(-slope * v.dz, -v.dz), 0);
      _q1.setFromEuler(_e1);
      _v1.set(x, heightAt(x, z) + 1.45, z);
      _v2.set(v.sx, v.sy, v.sz);
      _m1.compose(_v1, _q1, _v2);
      for (const im of tr.parts) im.setMatrixAt(i, _m1);
    }
    for (const im of tr.parts) im.instanceMatrix.needsUpdate = true;
  }

  #animateBarges() {
    const b = this.barges;
    if (!b) return;
    const t = this.time;
    for (let i = 0; i < b.list.length; i++) {
      const q = b.list[i];
      let s = (q.s0 + t * q.speed) % b.span;
      if (s < 0) s += b.span;
      const z = b.top - s;
      const slope = (this.#cityRiverX(z + 12) - this.#cityRiverX(z - 12)) / 24;
      const rx = this.#cityRiverX(z);
      const x = rx + q.lateral + Math.sin(t * 0.08 + q.phase) * 1.5;
      const y = heightAt(rx, z) + 1.03 + Math.sin(t * 0.9 + q.phase) * 0.06;
      // river_boat bow is −Z; yaw faces the down-river velocity (−slope, −1).
      const yaw = Math.atan2(slope, 1) + Math.sin(t * 0.06 + q.phase) * 0.015;
      const roll = Math.sin(t * 0.7 + q.phase) * 0.025;
      const pitch = Math.sin(t * 0.5 + q.phase * 1.4) * 0.012;
      _e1.set(pitch, yaw, roll);
      _q1.setFromEuler(_e1);
      _v1.set(x, y, z);
      _v2.set(q.len, q.len, q.len);
      _m1.compose(_v1, _q1, _v2);
      for (const im of b.parts) im.setMatrixAt(i, _m1);
      // Soft V-wake trails behind the transom (+Z local): yaw-only frame.
      _e1.set(0, yaw, 0);
      _q1.setFromEuler(_e1);
      const wl = 30 + q.len * 10;
      _v3.set(0, 0.32, 7.0 * q.len + wl * 0.5).applyQuaternion(_q1).add(_v1);
      _v2.set(12 * q.len, 1, wl);
      _m1.compose(_v3, _q1, _v2);
      b.wakes.setMatrixAt(i, _m1);
    }
    for (const im of b.parts) im.instanceMatrix.needsUpdate = true;
    b.wakes.instanceMatrix.needsUpdate = true;
  }

  // Glacier Bores life: snow devils, drifting shards, seracs, ice arches,
  // and a frozen leviathan ribcage.
  #buildGlacierLife() {
    const rand = mulberry32((this.seed ^ 0x61ac1e2f) >>> 0);
    const lm = this.blood.landmark;

    // Swirling snow devils (3 shader columns).
    const devMat = makeSnowDevilMaterial();
    const devDefs = [
      { f: 0.22, side: -1, off: 145, h: 245, r: 27 },
      { f: 0.5, side: 1, off: 170, h: 280, r: 32 },
      { f: 0.79, side: -1, off: 150, h: 260, r: 29 },
    ];
    const devils = new THREE.InstancedMesh(makeSnowDevilGeometry(), devMat, devDefs.length);
    devils.name = "glacier-snow-devils";
    devils.frustumCulled = false;
    devils.renderOrder = 3;
    devDefs.forEach((d, i) => {
      const z = this.#courseZ(d.f);
      const x = centerX(z) + d.side * d.off;
      const y = heightAt(x, z) - 6;
      _q1.identity();
      _v1.set(x, y, z);
      _v2.set(d.r, d.h, d.r);
      _m1.compose(_v1, _q1, _v2);
      devils.setMatrixAt(i, _m1);
    });
    this.root.add(devils);
    this.snowDevils = { mesh: devils, mat: devMat };

    // Drifting ice crystals / shards in the wind.
    const shardCount = 90;
    const shards = new THREE.InstancedMesh(
      makeShardGeometry(this.palette),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.14, emissive: 0x1f6d96, emissiveIntensity: 0.42, flatShading: true }),
      shardCount,
    );
    shards.name = "glacier-wind-shards";
    shards.frustumCulled = false;
    shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const shardList = [];
    let guard = 0;
    while (shardList.length < shardCount && guard++ < 400) {
      const z = this.#courseZ(0.04 + rand() * 0.92);
      const side = rand() < 0.5 ? -1 : 1;
      const x = centerX(z) + side * (105 + rand() * 360);
      const gy = heightAt(x, z);
      if (gy > 1900) continue;
      shardList.push({
        x, y: gy + 18 + rand() * 140, z, phase: rand() * Math.PI * 2, spin: 0.25 + rand() * 0.55,
        amp: 10 + rand() * 24, size: 1.2 + rand() * 2.4, rx: rand() * 0.6, rz: rand() * 0.6,
      });
    }
    shards.count = shardList.length;
    this.root.add(shards);
    this.iceDrift = { mesh: shards, list: shardList };

    // Tall serac clusters on the flanks.
    const seracCount = 26;
    const seracs = new THREE.InstancedMesh(
      makeSeracGeometry(this.palette),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.1, emissive: 0x1b5a80, emissiveIntensity: 0.3, flatShading: true }),
      seracCount,
    );
    seracs.name = "glacier-seracs";
    seracs.frustumCulled = false;
    const placedS = [];
    let sc = 0, sGuard = 0;
    while (sc < seracCount && sGuard++ < seracCount * 30) {
      const z = this.#courseZ(0.05 + rand() * 0.9);
      const side = rand() < 0.5 ? -1 : 1;
      const x = centerX(z) + side * (230 + rand() * 520);
      if (Math.abs(z - lm.z) < 170 && Math.abs(x - lm.x) < 170) continue;
      const h = heightAt(x, z);
      const sl = slopeAt(x, z);
      if (sl < 0.1 || sl > 1.1 || h > 2000) continue;
      let clash = false;
      for (const o of placedS) {
        const dx = o.x - x, dz = o.z - z;
        if (dx * dx + dz * dz < Math.pow((o.s + 6) * 1.5, 2)) { clash = true; break; }
      }
      if (clash) continue;
      const size = 3.0 + rand() * 4.2;
      const foot = size * 1.4;
      let minH = h;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        minH = Math.min(minH, heightAt(x + Math.cos(a) * foot, z + Math.sin(a) * foot));
      }
      _e1.set((rand() - 0.5) * 0.18, rand() * Math.PI * 2, (rand() - 0.5) * 0.18);
      _q1.setFromEuler(_e1);
      _v1.set(x, minH - size * 0.4, z);
      _v2.set(size, size * (0.86 + rand() * 0.35), size);
      _m1.compose(_v1, _q1, _v2);
      seracs.setMatrixAt(sc, _m1);
      placedS.push({ x, z, s: size });
      sc++;
    }
    seracs.count = sc;
    this.root.add(seracs);
    this.seracs = seracs;

    // Ice arches spanning the flanks.
    const archCount = 4;
    const arches = new THREE.InstancedMesh(
      makeIceArchGeometry(this.palette),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.12, emissive: 0x1d5f86, emissiveIntensity: 0.26, flatShading: true }),
      archCount,
    );
    arches.name = "glacier-ice-arches";
    arches.frustumCulled = false;
    const archDefs = [{ f: 0.2, side: -1 }, { f: 0.44, side: 1 }, { f: 0.68, side: -1 }, { f: 0.88, side: 1 }];
    archDefs.forEach((d, i) => {
      const z = this.#courseZ(d.f);
      const x = centerX(z) + d.side * (240 + rand() * 95);
      const span = 78 + rand() * 38;
      const sy = span * (0.66 + rand() * 0.16);
      const midH = heightAt(x, z);
      const baseY = Math.max(Math.min(heightAt(x + span, z), heightAt(x - span, z)) - 10, midH - sy * 0.3);
      _e1.set(0, (rand() - 0.5) * 0.5, 0);
      _q1.setFromEuler(_e1);
      _v1.set(x, baseY, z);
      _v2.set(span, sy, span * 0.85);
      _m1.compose(_v1, _q1, _v2);
      arches.setMatrixAt(i, _m1);
      this.#addContactShadow(x, z, span * 0.9, baseY);
    });
    this.root.add(arches);
    this.iceArches = arches;

    // Frozen leviathan ribcage on one flank.
    const rz = this.#courseZ(0.62);
    const rx = centerX(rz) + 340;
    const rg = Math.max(0, heightAt(rx, rz) - 4);
    const rib = new THREE.Mesh(
      makeRibcageGeometry(this.palette),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.04, flatShading: true }),
    );
    rib.position.set(rx, rg, rz);
    rib.rotation.y = 0.55;
    rib.scale.setScalar(1.7);
    rib.name = "glacier-ribcage";
    rib.frustumCulled = false;
    this.root.add(rib);
    this.ribcage = rib;
    this.#addContactShadow(rx, rz, 95, rg);
  }

  #animateGlacierLife() {
    const d = this.iceDrift;
    if (!d) return;
    const t = this.time;
    for (let i = 0; i < d.list.length; i++) {
      const s = d.list[i];
      _e1.set(t * s.spin * 0.5 + s.rx, t * s.spin + s.phase, t * s.spin * 0.35 + s.rz);
      _q1.setFromEuler(_e1);
      _v1.set(
        s.x + Math.sin(t * 0.22 + s.phase) * s.amp,
        s.y + Math.sin(t * 0.55 + s.phase * 1.7) * s.amp * 0.35,
        s.z + Math.cos(t * 0.18 + s.phase * 0.8) * s.amp * 0.9 + Math.sin(t * 0.07) * 14,
      );
      _v2.set(s.size, s.size, s.size);
      _m1.compose(_v1, _q1, _v2);
      d.mesh.setMatrixAt(i, _m1);
    }
    d.mesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------ animation
  // Driven explicitly from BloodRenderer.update() so the render layer owns
  // frame time and nothing animates from an onBeforeRender side effect.
  update(dt, now, playerPos) {
    const step = THREE.MathUtils.clamp(dt || 0, 0, 0.1);
    this.dt = step;
    this.time += step;
    const t = this.time;
    if (playerPos) this.playerPos.copy(playerPos);
    if (this.terrainMat?.userData?.terrainUniforms) this.terrainMat.userData.terrainUniforms.uTime.value = t;
    if (this.lakeMat) this.lakeMat.uniforms.uTime.value = t;
    if (this.waterfallMat) this.waterfallMat.uniforms.uTime.value = t;
    if (this.mistMat) this.mistMat.uniforms.uTime.value = t;
    if (this.updraftMat) this.updraftMat.uniforms.uTime.value = t;
    for (const m of this._beaconMats) m.uniforms.uTime.value = t;
    this.#animateHazards(t);
    if (this._swayShaders) for (const sh of this._swayShaders) sh.uniforms.uTime.value = t;
    this.#animateDebris(step);
    this.#animateBirds();
    this.#animateFlags();
    this.#animateClouds();
    this.#animateBalloons();
    this.#animateWindsocks();
    this.#animatePlumes(step);
    // Environment v4 living systems + shader clocks.
    if (this._rotors?.discMat) this._rotors.discMat.uniforms.uTime.value = t;
    if (this.holo) {
      this.holo.mat.uniforms.uTime.value = t;
      this.holo.beamMat.uniforms.uTime.value = t;
    }
    if (this.snowDevils?.mat) this.snowDevils.mat.uniforms.uTime.value = t;
    if (this.spindrift?.mat) this.spindrift.mat.uniforms.uTime.value = t;
    this.#animateAirships();
    this.#animateGondolas();
    this.#animateTraffic();
    this.#animateBarges();
    this.#animateGlacierLife();
    for (const sec of this.secrets) {
      if (!sec.group.visible) continue;
      sec.crystal.rotation.y = t * 0.7 + sec.phase;
      sec.crystal.position.y = Math.sin(t * 1.3 + sec.phase) * 2.2;
      sec.halo.scale.setScalar(44 + Math.sin(t * 2.1 + sec.phase) * 5);
    }
    if (this.finishGate?.gem) {
      this.finishGate.gem.rotation.y = t * 0.9;
      this.finishGate.gem.position.y = this.finishGate.y + 22 + Math.sin(t * 1.6) * 2.4;
    }
    if (this._biome) this._biome.update(t);
    if (this._cc0?.pulses?.length) {
      const pulses = this._cc0.pulses;
      for (let i = 0; i < pulses.length; i++) {
        const p = pulses[i];
        p.mat.emissiveIntensity = p.base + p.amp * (0.5 + 0.5 * Math.sin(t * p.speed + p.phase));
      }
    }
  }

  // Sync every Blood entity from the live snapshot. Called once per rendered
  // frame by BloodRenderer.update(); positions/radii/kinds are authoritative.
  syncBlood(snap, runTime, now, pixelsPerMetre = 300) {
    if (!snap || snap.length < 700) return;
    this.#syncRings(snap, now || 0);
    const halo = this._halo;
    if (halo) halo.mat.uniforms.uScale.value = pixelsPerMetre;
    this.#syncRotors(snap, runTime || 0);
    // Static obstacles: re-compose only when the snapshot's obstacle block
    // actually differs from what was drawn (positions are static in Blood,
    // but this keeps the contract exact if the packet changes).
    const obs = this.blood.obstacles;
    if (this._obsCache) {
      let changed = false;
      const cache = this._obsCache;
      for (let i = 0; i < obs.length && !changed; i++) {
        const o = 256 + i * 8;
        for (let f = 0; f < 8; f++) {
          if (cache[i * 8 + f] !== snap[o + f]) {
            changed = true;
            break;
          }
        }
      }
      if (changed) {
        for (let i = 0; i < obs.length; i++) {
          const o = 256 + i * 8;
          for (let f = 0; f < 8; f++) cache[i * 8 + f] = snap[o + f];
        }
        this.#syncStaticObstacles(snap);
      }
    } else {
      for (let i = 0; i < obs.length; i++) {
        const o = 256 + i * 8;
        for (let f = 0; f < 8; f++) this._obsCache[i * 8 + f] = snap[o + f];
      }
      this.#syncStaticObstacles(snap);
    }
    this.#syncSecrets(snap);
  }

  #animateBirds() {
    const t = this.time;
    const px = this.playerPos.x;
    const py = this.playerPos.y;
    const pz = this.playerPos.z;
    let i = 0;
    for (const flock of this.birdFlocks) {
      const fx = flock.x + Math.cos(t * flock.speed + flock.phase) * flock.radius;
      const fz = flock.z + Math.sin(t * flock.speed + flock.phase) * flock.radius * 0.7;
      for (const b of flock.birds) {
        let x = fx + b.ox + Math.sin(t * 0.5 + b.phase) * 5;
        let y = flock.y + b.oy + Math.sin(t * 0.8 + b.phase) * 2;
        let z = fz + b.oz + Math.cos(t * 0.4 + b.phase) * 5;
        const dx = x - px;
        const dy = y - py;
        const dz = z - pz;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 140 && d > 0.01) {
          const k = (1 - d / 140) * 55;
          x += (dx / d) * k;
          y += (dy / d) * k;
          z += (dz / d) * k;
        }
        _v1.set(x, y, z);
        _e1.set(0, b.yaw, Math.sin(t * b.flap + b.phase) * 0.6);
        _q1.setFromEuler(_e1);
        _v2.set(b.scale, b.scale, b.scale);
        _m1.compose(_v1, _q1, _v2);
        this.birdMesh.setMatrixAt(i++, _m1);
      }
    }
    this.birdMesh.instanceMatrix.needsUpdate = true;
  }

  #animateFlags() {
    const t = this.time;
    const w = this.wind;
    let i = 0;
    for (const f of this.flags) {
      _e1.set(
        Math.sin(t * f.speed * w + f.phase) * 0.25 * w,
        f.baseYaw + Math.sin(t * f.speed * 0.7 * w + f.phase) * 0.3 * w,
        0,
      );
      _q1.setFromEuler(_e1);
      _v1.set(f.x, f.y, f.z);
      _m1.compose(_v1, _q1, _one);
      this.flagMesh.setMatrixAt(i++, _m1);
    }
    this.flagMesh.instanceMatrix.needsUpdate = true;
  }

  #animateClouds() {
    const t = this.time;
    const w = this.wind;
    let i = 0;
    for (const c of this.clouds) {
      _v1.set(
        c.x + Math.sin(t * c.speed * w + c.phase) * 70,
        c.y,
        c.z + Math.cos(t * c.speed * 0.7 * w + c.phase) * 30,
      );
      _e1.set(0, c.rot + Math.sin(t * 0.02 + c.phase) * 0.05, 0);
      _q1.setFromEuler(_e1);
      _v2.set(c.sx, 1, c.sz);
      _m1.compose(_v1, _q1, _v2);
      this.cloudMesh.setMatrixAt(i++, _m1);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  #animateBalloons() {
    const t = this.time;
    for (const b of this.balloons) {
      b.group.position.y = b.baseY + Math.sin(t * 0.25 + b.phase) * 5;
      b.group.rotation.y = b.baseRotY + Math.sin(t * 0.08 + b.phase) * 0.18;
      b.group.rotation.z = Math.sin(t * 0.15 + b.phase) * 0.03;
    }
  }

  #animateWindsocks() {
    const t = this.time;
    const w = Math.min(1.7, this.wind);
    for (const sock of this.windsocks) {
      sock.group.rotation.y = sock.baseYaw + Math.sin(t * 0.4 * w + sock.phase) * 0.5 * w;
      sock.group.rotation.x = Math.sin(t * 0.9 * w + sock.phase) * 0.1 * w;
    }
  }

  #animatePlumes(dt) {
    let i = 0;
    for (const p of this.plumes) {
      if (p.life > 0) {
        p.life -= dt;
        const k = Math.max(0, p.life / p.maxLife);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 10 * dt;
        p.vx *= 0.96;
        p.vz *= 0.96;
        _v1.set(p.x, p.y, p.z);
        const s = p.size * (0.4 + (1 - k) * 1.2) * k;
        _v2.set(s, s * 0.7, s);
        _q1.identity();
        _m1.compose(_v1, _q1, _v2);
      } else {
        _m1.makeScale(0, 0, 0);
      }
      this.plumeMesh.setMatrixAt(i++, _m1);
    }
    this.plumeMesh.instanceMatrix.needsUpdate = true;
  }
}
