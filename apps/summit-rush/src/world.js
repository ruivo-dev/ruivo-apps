// Procedural alpine valley: heightfield terrain, instanced flora and rock,
// natural arches, mountain-hole tunnels, waterfalls, thermals, rope bridges,
// ring gates, birds, balloons, flags and drifting cloud shreds. Pure math +
// three.js; the one external asset is the CC0 scanned rock pair in assets/tex.
import * as THREE from "../vendor/three.module.js";
import { makeRockTexture, makeSnowTexture, normalFromTexture, photoTextureSource, rockPhoto } from "./textures.js";
import { mapBySeed } from "./maps.js";

export const COURSE = {
  startZ: 60,
  finishZ: -8600,
  terrainFromZ: 420,
  terrainToZ: -9300,
  halfWidth: 1900,
};

// Base terrain palette. Each mountain can override any of these colors from
// maps.js to give the valley its own light (world-owned shading, fog stays in
// sky.js).
const DEFAULT_PALETTE = {
  snow: 0xf4f8ff,
  rock: 0x6d6357,
  darkRock: 0x4b443c,
  grass: 0x5c7040,
  forest: 0x3c5030,
  scree: 0x8a8172,
  ice: 0xcfe9f4,
};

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

// ------------------------------------------------------- height field

// Per-map valley shape. Set from maps.js `course` before a World builds so
// every mountain has its own bends and relief instead of one corridor in
// seven colours.
const DEFAULT_COURSE = { bend: 1, twist: 1, width: 1, ridge: 1, spur: 1, phase: 0 };
let courseProfile = { ...DEFAULT_COURSE };
export function setCourseProfile(map) {
  courseProfile = { ...DEFAULT_COURSE, ...(map?.course || {}) };
}

export function centerX(z) {
  const P = courseProfile;
  return (
    Math.sin(z * 0.00062 * P.twist + P.phase) * 260 * P.bend +
    Math.sin(z * 0.00021 * P.twist + 1.7 + P.phase * 0.5) * 180 * P.bend
  );
}

function baseHeight(z) {
  const t = THREE.MathUtils.clamp(-z / 9000, 0, 1);
  // Summit plateau high, runout valley low.
  return 1520 - 1700 * (t * (2 - t));
}

export function heightAt(x, z) {
  const P = courseProfile;
  const cx = centerX(z);
  const d = Math.abs(x - cx);
  const base = baseHeight(z);
  const width = P.width;
  const wall = Math.pow(Math.min(d / (900 * width), 1.8), 1.6) * 560;
  const shoulder = Math.max(0, d - 620 * width) * 0.5;
  const corridor = THREE.MathUtils.clamp(d / (420 * width), 0, 1);
  const ridge = (fbm(x * 0.0011 + 11.3 + P.phase * 3.1, z * 0.0011 + 4.7 + P.phase * 1.7) - 0.5) * 520 * corridor * P.ridge;
  const detail = (fbm(x * 0.006 + 3.1, z * 0.006 + 9.2, 3) - 0.5) * 46;
  const carve = Math.exp(-(d * d) / (2 * (380 * width) * (380 * width))) * 190;

  // Layered spurs: buttresses that jut from the walls into the valley at an
  // irregular rhythm, plus a higher back-ridge layer behind them. This is
  // what gives the massif depth instead of one smooth V.
  const wallT = THREE.MathUtils.clamp((d - 250 * width) / (620 * width), 0, 1);
  const spurWave = Math.sin(z * 0.0042 * P.twist + Math.sin(z * 0.0013) * 2.1 + P.phase);
  const spur = Math.pow(Math.max(0, spurWave), 2.4) * wallT * 260 * P.spur;
  const backWave = Math.pow(Math.max(0, Math.sin(z * 0.0017 * P.twist + 1.3 + P.phase)), 2) * THREE.MathUtils.smoothstep(d, 800, 1600);
  const backRidge = backWave * 420 * P.ridge;

  return base + wall + shoulder + ridge + detail + spur + backRidge - carve;
}

export function slopeAt(x, z) {
  const e = 6;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}

// ------------------------------------------------------------- rng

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
const _one = new THREE.Vector3(1, 1, 1);
const _ringRel = new THREE.Vector3();
const _rotorZ = new THREE.Vector3(0, 0, 1);
const _rotorHubQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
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
let _snowTex = null;
function rockTexture() {
  if (!_rockTex) {
    const p = rockPhoto();
    _rockTex = p?.map ? photoTextureSource(p.map) : makeRockTexture();
  }
  return _rockTex;
}
function snowTexture() {
  return (_snowTex ??= makeSnowTexture());
}
// Surface relief for the stone: the scan's real normal map once it has
// loaded, otherwise derived from the procedural texture.
let _rockNormal = null;
function rockNormalTexture() {
  if (!_rockNormal) {
    const p = rockPhoto();
    _rockNormal = p?.normal ? photoTextureSource(p.normal, { srgb: false }) : normalFromTexture(rockTexture(), 2.2);
  }
  return _rockNormal;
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

// Terrain material: a MeshStandardMaterial patched with triplanar scanned
// rock / snow detail on the vertex-coloured heightfield.
//
// Performance: this shader covers most of the screen, so it is kept lean.
// Flat ground (most of the valley) samples one top-down projection per
// texture, coherent branches skip whichever material the slope doesn't use,
// and the surface relief comes from screen-space derivatives of that same
// sample instead of extra fbm noise. The old multi-scale version fetched 12
// textures and evaluated ~15 noise octaves per pixel.
function makeTerrainMaterial() {
  // Standard PBR keeps the graded valley look; the cost is kept down by
  // the lean detail path below.
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRock = { value: rockTexture() };
    shader.uniforms.uSnow = { value: snowTexture() };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWorldPos;
varying vec3 vWorldNormal;`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
uniform sampler2D uRock;
uniform sampler2D uSnow;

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
// Two-octave smooth noise for colour banding (cheap fbm stand-in).
float tfbm(vec2 p) {
  return tnoise(p) * 0.64 + tnoise(p * 2.03 + 17.1) * 0.36;
}
// Value noise with its analytic gradient: one evaluation gives height and
// both partial derivatives, so terrain relief costs two noise lookups
// instead of nine (the old 3-point x 3-octave finite differences).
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

// Triplanar detail, but flat ground needs only the top-down projection:
// one fetch instead of three (steep walls still blend all three).
vec3 triDetail(sampler2D tex, vec3 p, vec3 n, float scale) {
  vec3 an = abs(n);
  if (an.y > 0.72) return texture2D(tex, p.xz * scale).rgb;
  vec3 blend = pow(an, vec3(4.0));
  blend /= max(1e-4, blend.x + blend.y + blend.z);
  vec3 x = texture2D(tex, p.zy * scale).rgb;
  vec3 y = texture2D(tex, p.xz * scale).rgb;
  vec3 z = texture2D(tex, p.xy * scale).rgb;
  return x * blend.x + y * blend.y + z * blend.z;
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec3 wp = vWorldPos;
  vec3 wn = normalize(vWorldNormal);
  float dist = length(wp - cameraPosition);
  float fade = 1.0 - smoothstep(1500.0, 5600.0, dist);
  if (fade > 0.002) {
    float big = tfbm(wp.xz * 0.006 + wp.y * 0.004);
    float grain = tfbm(wp.xz * 0.06 + wp.y * 0.045);
    float faceUp = clamp(wn.y, 0.0, 1.0);
    float strata = sin(wp.y * 0.22 + big * 6.0) * 0.5 + 0.5;
    float rockAmt = smoothstep(0.35, 0.9, 1.0 - faceUp + grain * 0.25);
    vec3 rockTint = vec3(0.80 + big * 0.35) * mix(vec3(1.0), vec3(0.94, 0.90, 0.84), strata * 0.6);
    vec3 snowTint = vec3(0.96, 0.98, 1.0) * (0.9 + grain * 0.16);
    vec3 tint = mix(snowTint, rockTint, rockAmt);
    // One projection per material (flat ground: one fetch each); coherent
    // branches skip the material this slope does not use.
    vec3 detail;
    if (rockAmt < 0.04) {
      detail = triDetail(uSnow, wp, wn, 0.14) * 1.05;
    } else {
      // Rock gets two scales: fine fracture up close (0.16) and broad
      // tonal patches (0.045) so the big faces read as stone, not paint.
      vec3 rockTex = (triDetail(uRock, wp, wn, 0.16) * 0.62 + triDetail(uRock, wp, wn, 0.045) * 0.38) * 2.05;
      if (rockAmt > 0.96) {
        detail = rockTex;
      } else {
        vec3 snowTex = triDetail(uSnow, wp, wn, 0.14) * 1.05;
        detail = mix(snowTex, rockTex, rockAmt);
      }
    }
    tint *= detail;
    diffuseColor.rgb *= clamp(mix(vec3(1.0), tint, fade), vec3(0.18), vec3(1.65));
  }
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{
  vec3 wp = vWorldPos;
  vec3 wn = normalize(vWorldNormal);
  float fade = 1.0 - smoothstep(500.0, 1800.0, length(wp - cameraPosition));
  if (fade > 0.002) {
    vec2 np = wp.xz * 0.09 + wp.y * 0.06;
    vec3 g1 = tnoiseGrad(np);
    vec3 g2 = tnoiseGrad(np * 2.03 + 17.1);
    vec3 g3 = tnoiseGrad(np * 4.12 + 9.7);
    vec2 grad = g1.yz * 0.5 + g2.yz * 0.25 * 2.03 + g3.yz * 0.125 * 4.12;
    vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), wn) + vec3(0.0001));
    vec3 bt = cross(wn, t);
    vec3 wn2 = normalize(wn + (t * grad.x + bt * grad.y) * 0.25 * fade);
    vec3 nView = normalize((viewMatrix * vec4(wn2, 0.0)).xyz);
    normal = normalize(mix(normal, nView, fade * 0.8));
  }
}`,
      );
  };
  mat.customProgramCacheKey = () => "terrain-detail-v3";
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

export class World {
  constructor(scene, seed = 7, options = {}) {
    // Legacy form `new World(scene, seed)` keeps working: the catalog entry
    // for that seed supplies the mountain's difficulty, palette, landmark,
    // wind and finish line. Callers can override anything explicitly:
    //   new World(scene, seed, { difficulty, finishZ, palette, landmark, wind })
    // Passing the options object as the second argument is also accepted.
    if (seed && typeof seed === "object") {
      options = seed;
      seed = 7;
    }
    const map = options.map || mapBySeed(seed);
    this.scene = scene;
    this.map = map;
    this.mapId = map?.id || null;
    setCourseProfile(map);
    this.theme = options.theme ?? map?.theme ?? "alpine";
    this.seed = seed;
    this.difficulty = THREE.MathUtils.clamp(
      Math.round(options.difficulty ?? map?.difficulty ?? 1),
      1,
      5,
    );
    // 0 at the easiest tier, 1 at the hardest - builders scale off this.
    this.hazard = (this.difficulty - 1) / 4;
    // Wind strength multiplier: ambience here, exposed for player.js later.
    this.wind = options.wind ?? map?.wind ?? 1;
    this.palette = {
      ...DEFAULT_PALETTE,
      ...(map?.palette || {}),
      ...(options.palette || {}),
    };
    const climate = options.climate ?? map?.climate ?? {};
    this.climate = climate;
    this.snowline = climate.snowline ?? 1120;
    this.treeline = climate.treeline ?? 980;
    this.snowfall = climate.snowfall ?? 0.4;
    this.landmarkConfig = options.landmark ?? map?.landmark ?? null;
    this.hazardKit = options.hazardKit ?? map?.hazardKit ?? null;
    this.updraftLift = this.hazardKit?.lift ?? 26;
    // Used to bake cast shadows + warm/cool grading into the terrain colors.
    this.sunDir = (options.sunDir ?? new THREE.Vector3(-0.35, 0.55, 0.75)).clone().normalize();
    this.rand = mulberry32(seed);
    this.colliders = []; // { x, z, r, kind }
    this.colliderBuckets = new Map(); // z bucket -> colliders
    this.rings = [];
    this.finishZ = options.finishZ ?? map?.finishZ ?? COURSE.finishZ;
    this.courseLength = Math.max(1200, COURSE.startZ - this.finishZ);
    // Ring corridor width narrows with difficulty.
    this.corridorScale = 1.15 - this.hazard * 0.3;

    // Every world object lives under one group so a map switch can dispose it.
    this.root = new THREE.Group();
    this.root.name = "world";
    scene.add(this.root);

    // Landmarks, hazards and life (all deterministic for a fixed seed).
    this.spires = [];
    this.cliffs = [];
    this._contactShadows = [];
    this.landmarks = [];
    this.secrets = [];
    this.rotors = [];
    this.shearZones = [];
    this.downdrafts = [];
    this.rockfalls = [];
    this.tunnels = [];
    this.waterfalls = [];
    this.updrafts = [];
    this.bridges = [];
    this.birdFlocks = [];
    this.balloons = [];
    this.flags = [];
    this.windsocks = [];
    this.clouds = [];
    this.plumes = [];
    this.debris = [];
    this._debrisIndex = 0;

    // Animation state.
    this.time = 0;
    this.dt = 0;
    this._lastTick = performance.now();
    this.playerPos = new THREE.Vector3(0, 0, 1e9);
    this._prevZ = Infinity;
    this._plumeIndex = 0;
    this._plumeCooldown = 0;

    this.#buildTerrain();
    if (this.theme === "city") {
      // A downtown canyon: towers instead of the alpine kit. Everything else
      // (rings, birds, balloons, flags, clouds, plumes, shadows) is shared.
      this.#buildCity();
      this.#buildLandmarks();
    } else if (this.theme === "glacier") {
      // The same valley, refrozen: forests and falls stay, glass teeth grow.
      this.#buildTrees();
      this.#buildRocks();
      this.#buildWaterfalls();
      this.#buildUpdrafts();
      this.#buildIceShards();
      this.#buildLandmarks();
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
      this.#buildLandmarks();
    }
    this.#buildHazardKit();
    this.#buildRotors();
    this.#buildRings();
    this.#buildSecrets();
    this.#buildBirds();
    this.#buildBalloons();
    this.#buildFlags();
    this.#buildWindsocks();
    this.#buildClouds();
    this.#buildPlumes();
    this.#buildDebris();
    this.#buildContactShadows();

    // Prime the animated instances once so nothing flashes at the origin on
    // the first rendered frame. The terrain is always on screen
    // (frustumCulled = false), so its onBeforeRender hook is our animation
    // tick, no main.js wiring needed.
    this.#animate();
    this.terrain.onBeforeRender = () => this.#animate();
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
    this.colliders = [];
    this.colliderBuckets.clear();
    this._ringBatch = null;
    this._rotorArms = null;
    this._rotorHubs = null;
    this._shearMesh = null;
    this._downdraftMat = null;
    this._rockfallMesh = null;
    this.shearZones = [];
    this.downdrafts = [];
    this.rockfalls = [];
    this.rings = [];
    this.landmarks = [];
    this.cliffs = [];
    this._contactShadows = [];
    this._shadowT = [];
  }

  // Textured stone for structures (shares the baked rock texture).
  #stoneMaterial(color = this.palette.rock, { flatShading = true } = {}) {
    const tex = rockTexture();
    tex.repeat.set(3, 3);
    return new THREE.MeshStandardMaterial({ map: tex, normalMap: rockNormalTexture(), normalScale: new THREE.Vector2(0.55, 0.55), color, roughness: 1, flatShading });
  }

  #addCollider(c) {
    this.colliders.push(c);
    const k = World.bucketKey(c.z);
    if (!this.colliderBuckets.has(k)) this.colliderBuckets.set(k, []);
    this.colliderBuckets.get(k).push(c);
    // Structures ground themselves with a contact shadow. Trees already have
    // their own instanced shadow layer, so they opt out here.
    if (c.kind !== "tree" && c.shadow !== false) {
      this.#addContactShadow(c.x, c.z, Math.max(8, (c.r || 12) * 1.35));
    }
  }

  // Queue a soft contact shadow / ambient-occlusion decal at (x, z).
  #addContactShadow(x, z, radius, y = heightAt(x, z)) {
    if (!(radius > 0)) return;
    this._contactShadows.push({ x, z, y, r: radius });
  }

  // Colliders near a z position (checks neighbouring buckets).
  // Colliders within `range` of a point - broader than the collision test,
  // for mechanics like downtown drafting.
  collidersAround(x, z, range = 130) {
    const out = [];
    const k = World.bucketKey(z);
    for (let i = k - 1; i <= k + 1; i++) {
      const list = this.colliderBuckets.get(i);
      if (!list) continue;
      for (const c of list) {
        if (Math.abs(c.z - z) < range && Math.hypot(c.x - x, c.z - z) < c.r + range) out.push(c);
      }
    }
    return out;
  }

  collidersNear(x, z) {
    const k = World.bucketKey(z);
    const out = [];
    for (let i = k - 1; i <= k + 1; i++) {
      const list = this.colliderBuckets.get(i);
      if (!list) continue;
      for (const c of list) {
        if (Math.abs(c.z - z) < 130 && Math.hypot(c.x - x, c.z - z) < c.r) out.push(c);
      }
    }
    return out;
  }

  groundAt(x, z) {
    return heightAt(x, z);
  }

  // ------------------------------------------------------- terrain

  #buildTerrain() {
    const width = COURSE.halfWidth * 2;
    const length = COURSE.terrainFromZ - COURSE.terrainToZ;
    // 190 x 540 keeps the baked shadows, AO and palette crisp while holding
    // the whole scene under ~500k triangles (terrain was 612k alone).
    const segX = 190;
    const segZ = 540;
    const geo = new THREE.PlaneGeometry(width, length, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    // Center of the plane sits at z = midway between the bounds.
    const midZ = (COURSE.terrainFromZ + COURSE.terrainToZ) / 2;
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const snow = new THREE.Color(this.palette.snow);
    const rock = new THREE.Color(this.palette.rock);
    const darkRock = new THREE.Color(this.palette.darkRock);
    const grass = new THREE.Color(this.palette.grass);
    const forest = new THREE.Color(this.palette.forest);
    const scree = new THREE.Color(this.palette.scree);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + midZ;
      const h = heightAt(x, z);
      pos.setY(i, h);
      const slope = slopeAt(x, z);
      const cx = centerX(z);
      const d = Math.abs(x - cx);

      // altitude + slope driven palette
      const snowline = this.snowline + (fbm(x * 0.01, z * 0.01, 2) - 0.5) * 160;
      if (h > snowline) {
        col.copy(snow);
        if (slope > 1.15) col.lerp(rock, 0.55);
      } else {
        const treeLine = this.treeline;
        if (h > treeLine) {
          col.copy(scree).lerp(rock, THREE.MathUtils.clamp(slope, 0, 1));
        } else if (slope > 1.05) {
          col.copy(rock).lerp(darkRock, Math.min(1, slope - 1));
        } else if (d > 260) {
          col.copy(forest).lerp(grass, fbm(x * 0.02, z * 0.02, 2));
        } else {
          col.copy(scree).lerp(rock, 0.4 + slope * 0.3);
        }
      }
      col.multiplyScalar(0.92 + fbm(x * 0.08, z * 0.08, 2) * 0.16);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    // Shared height grid for AO and baked sun shadows.
    const nx = segX + 1;
    const nz = segZ + 1;
    const heights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) heights[i] = pos.getY(i);

    // Curvature ambient occlusion: gullies and valley floors darken, ridge
    // lines catch light. No extra height samples.
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const i = iz * nx + ix;
        let sum = 0;
        let n = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dz) continue;
            const jz = iz + dz;
            const jx = ix + dx;
            if (jz < 0 || jz >= nz || jx < 0 || jx >= nx) continue;
            sum += heights[jz * nx + jx];
            n++;
          }
        }
        const ao = THREE.MathUtils.clamp(1 + (heights[i] - sum / Math.max(1, n)) * 0.01, 0.6, 1.12);
        colors[i * 3] *= ao;
        colors[i * 3 + 1] *= ao;
        colors[i * 3 + 2] *= ao;
      }
    }

    // Baked cast shadows + warm/cool grading: march toward the sun across the
    // height grid; anything taller than the ray puts this vertex in shade.
    {
      const sun = this.sunDir;
      const horiz = Math.hypot(sun.x, sun.z) || 1e-3;
      const dx = sun.x / horiz;
      const dz = sun.z / horiz;
      const rise = sun.y / horiz; // vertical metres per horizontal metre
      // world z -> grid row
      const zToRow = (z) => ((z - midZ) + length / 2) / (length / segZ);
      const xToCol = (x) => (x + width / 2) / (width / segX);
      const gridAt = (gx, gz) => {
        const ix = Math.floor(gx);
        const iz = Math.floor(gz);
        if (ix < 0 || iz < 0 || ix >= nx - 1 || iz >= nz - 1) return -1e9;
        const fx = gx - ix;
        const fz = gz - iz;
        const h00 = heights[iz * nx + ix];
        const h10 = heights[iz * nx + ix + 1];
        const h01 = heights[(iz + 1) * nx + ix];
        const h11 = heights[(iz + 1) * nx + ix + 1];
        return h00 + (h10 - h00) * fx + (h01 - h00) * fz + (h00 - h10 - h01 + h11) * fx * fz;
      };
      const shade = new THREE.Color(0x4a5f96);
      const warm = new THREE.Color(0xffd9a8);
      const nrm = geo.attributes.normal;
      const steps = [25, 55, 95, 150, 220, 320, 450, 620];
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i) + midZ;
        const y = heights[i];
        const gx = xToCol(x);
        const gz = zToRow(z);
        let occlusion = 0;
        for (const dstep of steps) {
          const ray = y + rise * dstep;
          const h = gridAt(gx + (dx * dstep) / (width / segX), gz + (dz * dstep) / (length / segZ));
          occlusion = Math.max(occlusion, THREE.MathUtils.smoothstep(h - ray, 0, 60));
          if (occlusion >= 1) break;
        }
        const lit = THREE.MathUtils.clamp(nrm.getX(i) * sun.x + nrm.getY(i) * sun.y + nrm.getZ(i) * sun.z, 0, 1);
        const o = i * 3;
        const col = new THREE.Color(colors[o], colors[o + 1], colors[o + 2]);
        col.lerp(shade, occlusion * 0.55);
        col.lerp(warm, (1 - occlusion) * lit * 0.22);
        col.multiplyScalar(1 - occlusion * 0.28);
        colors[o] = col.r;
        colors[o + 1] = col.g;
        colors[o + 2] = col.b;
      }
    }

    // Steep faces also catch less sky.
    {
      const nrm = geo.attributes.normal;
      for (let i = 0; i < nrm.count; i++) {
        const ao = 0.82 + 0.18 * Math.max(0, nrm.getY(i));
        colors[i * 3] *= ao;
        colors[i * 3 + 1] *= ao;
        colors[i * 3 + 2] *= ao;
      }
      geo.attributes.color.needsUpdate = true;
    }

    const mat = makeTerrainMaterial();
    this.terrain = new THREE.Mesh(geo, mat);
    // The height field is sampled at `z + midZ` (see above), so the mesh must
    // be drawn at that same offset. Without this every prop, collider and
    // altitude reading is ~4440 units out of sync with the visible ground.
    this.terrain.position.z = midZ;
    this.terrain.frustumCulled = false;
    this.root.add(this.terrain);
  }

  // --------------------------------------------------------- trees

  #buildTrees() {
    // A real forest: snow-capped conifers up high, wide pines, bare winter
    // trees and undergrowth lower down. Every species is ONE merged
    // vertex-colored geometry, so a whole forest costs four draw calls.
    const snowy = this.snowfall > 0.25;
    const trunk = 0x4a3524;
    const snow = 0xe8f0f8;

    const spruceGeo = mergeColored([
      { geo: new THREE.CylinderGeometry(0.35, 0.7, 6, 5), color: trunk, y: 3 },
      { geo: new THREE.ConeGeometry(3.4, 10, 6), color: 0x2b452c, y: 9 },
      { geo: new THREE.ConeGeometry(2.5, 8, 6), color: 0x32513a, y: 14.5 },
      { geo: new THREE.ConeGeometry(1.6, 6.5, 6), color: 0x3a5c44, y: 19.4 },
      ...(snowy ? [{ geo: new THREE.ConeGeometry(1.15, 5.2, 6), color: snow, y: 20.8 }] : []),
    ]);
    const pineGeo = mergeColored([
      { geo: new THREE.CylinderGeometry(0.3, 0.6, 9, 5), color: trunk, y: 4.5 },
      { geo: new THREE.ConeGeometry(4.4, 12, 7), color: 0x2f4a2a, y: 12.5 },
      { geo: new THREE.ConeGeometry(2.4, 7.5, 7), color: 0x365438, y: 19.5 },
      ...(snowy ? [{ geo: new THREE.ConeGeometry(1.7, 4.8, 7), color: snow, y: 21.4 }] : []),
    ]);
    const bareGeo = mergeColored([
      { geo: new THREE.CylinderGeometry(0.22, 0.5, 10, 5), color: 0x5a4530, y: 5 },
      { geo: new THREE.CylinderGeometry(0.09, 0.16, 5, 4).rotateZ(0.7).translate(1.1, 0, 0), color: 0x5a4530, y: 8.6 },
      { geo: new THREE.CylinderGeometry(0.08, 0.14, 4.5, 4).rotateZ(-0.8).translate(-1.0, 0, 0.2), color: 0x51402c, y: 9.6 },
      { geo: new THREE.CylinderGeometry(0.06, 0.12, 3.6, 4).rotateX(0.9).translate(0, 0, 0.9), color: 0x51402c, y: 10.2 },
    ]);
    const bushGeo = mergeColored([
      { geo: new THREE.IcosahedronGeometry(1.6, 0), color: 0x3c4c2a, y: 1.1 },
      { geo: new THREE.IcosahedronGeometry(1.1, 0).scale(1.1, 0.7, 1.1), color: 0x475a32, y: 1.0 },
    ]);

    const species = [
      { geo: spruceGeo, share: 0.34, min: 1.2, span: 1.7, maxSlope: 0.9, collider: 3.4, top: 21, hue: 0.31, sat: 0.28, light: 0.2 },
      { geo: pineGeo, share: 0.3, min: 1.1, span: 1.7, maxSlope: 0.85, collider: 3.8, top: 22, hue: 0.3, sat: 0.3, light: 0.19 },
      { geo: bareGeo, share: 0.12, min: 0.9, span: 1.5, maxSlope: 1.0, collider: 1.6, top: 12, hue: 0.08, sat: 0.18, light: 0.2 },
      { geo: bushGeo, share: 0.24, min: 1.0, span: 1.6, maxSlope: 1.15, collider: 0, top: 0, hue: 0.26, sat: 0.25, light: 0.2 },
    ];

    const total = 1500 + this.difficulty * 220;
    this._shadowT = [];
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
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      const treeLine = this.treeline + 30 + (fbm(x * 0.004, z * 0.004, 2) - 0.5) * 180;
      if (h > treeLine || h < -80 || slope > sp.maxSlope) continue;

      const s = sp.min + this.rand() * sp.span;
      p.set(x, h - 1, z);
      q.setFromAxisAngle(up, this.rand() * Math.PI * 2);
      scale.set(s, s * (0.85 + this.rand() * 0.4), s);
      m.compose(p, q, scale);
      mesh.setMatrixAt(placed, m);
      // Subtle brightness variation on top of the baked vertex colors.
      const v = 0.82 + this.rand() * 0.26;
      color.setRGB(v, v, v);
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

  // Blue glass teeth studding the slopes - the signature of the glacier.
  #buildIceShards() {
    const rand = mulberry32((this.seed ^ 0x2f6e1a3d) >>> 0);
    const spanZ = COURSE.terrainFromZ - COURSE.terrainToZ;
    const geo = new THREE.ConeGeometry(1, 3.2, 5);
    geo.translate(0, 1.6, 0);
    const mat = this.#iceMaterial({ roughness: 0.16, metalness: 0.08 });
    const count = 240 + this.difficulty * 40;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const spots = [];
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 20) {
      guard++;
      const z = COURSE.terrainFromZ - rand() * spanZ;
      const x = centerX(z) + (rand() * 2 - 1) * 900;
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      if (slope < 0.35 || h > 1600) continue;
      const size = 3 + rand() * 14;
      // Keep the shards from intersecting into one mass.
      let clash = false;
      for (const o of spots) {
        const dx = o.x - x;
        const dz = o.z - z;
        const min = (o.s + size) * 0.9;
        if (dx * dx + dz * dz < min * min) { clash = true; break; }
      }
      if (clash) continue;

      // Roughly upright, leaning with the slope.
      const e2 = 8;
      const hx = heightAt(x + e2, z) - heightAt(x - e2, z);
      const hz = heightAt(x, z + e2) - heightAt(x, z - e2);
      _v1.set(-hx * 0.35, 2 * e2, -hz * 0.35).normalize();
      q.setFromUnitVectors(UP_AXIS, _v1);
      p.set(x, h - 2, z);
      s.set(size * (0.5 + rand() * 0.5), size * (1.6 + rand() * 1.6), size * (0.5 + rand() * 0.5));
      m.compose(p, q, s);
      mesh.setMatrixAt(placed, m);
      if (size > 8) this.#addCollider({ x, z, r: size * 0.5, top: s.y, kind: "ice" });
      spots.push({ x, z, s: size });
      placed++;
    }
    mesh.count = placed;
    this.root.add(mesh);
  }

  // ---------------------------------------------------------- city

  // One instanced tower mesh: glass grid, lit windows, collider each.
  #buildCity() {
    const rand = mulberry32((this.seed ^ 0x51ed270b) >>> 0);
    const spanZ = COURSE.terrainFromZ - COURSE.terrainToZ;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0); // anchor at the base so height scales cleanly
    // Curtain wall drawn in metres, not UVs: the old window texture was
    // stretched over each whole tower (32 rows across 500 m read as rock
    // streaks). Floors, bays, mullions and lit panes now keep their real
    // width and height whatever the tower size, at any distance.
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.45,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vTowerPos;
varying vec3 vTowerNrm;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vec4 twPos = vec4(transformed, 1.0);
vec3 twNrm = objectNormal;
#ifdef USE_INSTANCING
  twPos = instanceMatrix * twPos;
  twNrm = mat3(instanceMatrix) * twNrm;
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
float cwhash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}`,
        )
        .replace(
          "#include <color_fragment>",
          `// Glass curtain wall laid out in metres: 3.8 m floors, 2.3 m bays,
          // dark mullions and spandrels, antisaliased by the pixel footprint.
          vec3 twN = normalize(vTowerNrm);
          float twFace = abs(twN.x) > abs(twN.z) ? 1.0 : 0.0;
          float twAlong = twFace > 0.5 ? vTowerPos.z : vTowerPos.x;
          vec2 twUv = vec2(twAlong / 2.3, vTowerPos.y / 3.8);
          vec2 twCell = vec2(floor(twUv.x), floor(twUv.y));
          vec2 twFrac = fract(twUv);
          vec2 twAA = fwidth(twUv) * 0.75;
          float twPane = smoothstep(0.07 - twAA.x, 0.07 + twAA.x, twFrac.x)
            * (1.0 - smoothstep(0.93 - twAA.x, 0.93 + twAA.x, twFrac.x))
            * smoothstep(0.14 - twAA.y, 0.14 + twAA.y, twFrac.y)
            * (1.0 - smoothstep(0.9 - twAA.y, 0.9 + twAA.y, twFrac.y));
          float twSeed = floor(vTowerPos.x * 0.004) * 7.0 + floor(vTowerPos.z * 0.004) * 13.0;
          float twRnd = cwhash(twCell + vec2(twSeed, twFace * 17.0 + twSeed * 0.3));
          // Pale sky glass catching warm sunset low down, cool blue higher.
          vec3 twGlass = mix(vec3(0.10, 0.15, 0.21), vec3(0.24, 0.36, 0.48), twRnd);
          float twUp = smoothstep(0.0, 0.9, clamp(vTowerPos.y * 0.0008, 0.0, 1.0));
          twGlass = mix(twGlass * vec3(1.35, 0.95, 0.7), twGlass * vec3(0.85, 1.02, 1.28), twUp);
          diffuseColor.rgb = mix(vec3(0.035, 0.04, 0.05), twGlass, twPane);
          float twLit = cwhash(twCell * 1.37 + vec2(twSeed + 9.0, 5.0));
          float twWarm = cwhash(twCell + vec2(41.0, twSeed));
          twEmit = twPane * step(0.78, twLit) * (0.45 + 0.4 * fract(twLit * 13.0));
          twEmitCol = mix(vec3(0.95, 0.7, 0.42), vec3(0.55, 0.72, 0.95), step(0.3, twWarm));
          // Distance antialiasing: once panes shrink toward a pixel the
          // checkerboard melts into average glass instead of moire.
          float twFar = smoothstep(0.1, 0.42, max(fwidth(twUv.x), fwidth(twUv.y)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.19, 0.26), twFar);
          twEmit *= (1.0 - twFar);`,
        )
        .replace(
          "vec3 totalEmissiveRadiance = emissive;",
          `vec3 totalEmissiveRadiance = emissive;
          float twEmit = 0.0;
          vec3 twEmitCol = vec3(0.0);`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += twEmitCol * twEmit * 1.25 * (1.0 - twFar);`,
        );
    };
    mat.customProgramCacheKey = () => "city-curtain-wall";
    const count = 80 + this.difficulty * 24;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 30) {
      guard++;
      const z = COURSE.terrainFromZ - rand() * spanZ;
      const side = rand() < 0.5 ? -1 : 1;
      // Flank the ring line so the flight corridor stays flyable.
      const line = this.#ringPathX(z);
      // Every sixth block is a street-level mid-rise close to the corridor,
      // so downtown has something to weave between and draft past.
      const nearLine = placed > 0 && placed % 6 === 0;
      const sideOffset = nearLine ? 34 + rand() * 62 : 135 + rand() * 600;
      const x = line + side * sideOffset;
      // Keep the valley-floor river/road corridor clear of tower footprints.
      if (Math.abs(x - this.#cityRiverX(z)) < 62) continue;
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      if (slope > 0.85 || h > 1750) continue;

      // The first tower is the hero supertall you launch beneath.
      const hero = placed === 0;
      const w = hero ? 110 : nearLine ? 14 + rand() * 16 : 30 + rand() * 50;
      const d = hero ? 110 : nearLine ? 14 + rand() * 16 : 30 + rand() * 50;
      // Megatowers: hundreds of metres of glass either side of the line, so
      // the run reads as a descent between skyscrapers rather than a street.
      const tall = hero ? 720 : nearLine ? 34 + rand() * 70 : 160 + rand() * 440 * (1 - Math.min(1, Math.abs(x - line) / 900));
      p.set(x, h - 18, z);
      q.setFromAxisAngle(UP_AXIS, rand() * Math.PI * 2);
      s.set(w, tall + 18, d);
      m.compose(p, q, s);
      mesh.setMatrixAt(placed, m);
      this.#addCollider({ x, z, r: Math.max(w, d) * 0.55, top: tall, kind: "tower" });
      placed++;
    }
    mesh.count = placed;
    this.root.add(mesh);
    this.cityTowers = mesh;

    // Rooftop masts on the tallest towers.
    const mastGeo = new THREE.CylinderGeometry(0.8, 1.6, 1, 5);
    mastGeo.translate(0, 0.5, 0);
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.8 });
    const masts = new THREE.InstancedMesh(mastGeo, mastMat, 26);
    masts.frustumCulled = false;
    let mi = 0;
    for (let i = 0; i < placed && mi < 26; i += 4) {
      mesh.getMatrixAt(i, m);
      m.decompose(p, q, s);
      const top = p.y + s.y;
      const mh = 18 + rand() * 34;
      const mp = new THREE.Vector3(p.x, top, p.z);
      const ms = new THREE.Vector3(1, mh, 1);
      const mq = new THREE.Quaternion();
      m.compose(mp, mq, ms);
      masts.setMatrixAt(mi++, m);
    }
    masts.count = mi;
    this.root.add(masts);

    // Skybridges: glass spans across the canyon at mixed heights, so the
    // line has to climb over some and dive under others.
    const spanGeo = new THREE.BoxGeometry(1, 1, 1);
    const spanMat = new THREE.MeshStandardMaterial({
      color: 0x64707e,
      emissive: 0x2a3a4a,
      emissiveIntensity: 0.5,
      roughness: 0.55,
      metalness: 0.35,
    });
    const spanCount = 6;
    const spans = new THREE.InstancedMesh(spanGeo, spanMat, spanCount);
    spans.frustumCulled = false;
    for (let i = 0; i < spanCount; i++) {
      const z = COURSE.startZ - (0.12 + (i + rand() * 0.7) / spanCount) * (COURSE.startZ - this.finishZ);
      const line = this.#ringPathX(z);
      const side = rand() < 0.5 ? -1 : 1;
      const x = line + side * (170 + rand() * 220);
      const floor = heightAt(x, z);
      const y = floor + 70 + rand() * 150;
      const len = 260 + rand() * 220;
      p.set(x, y, z);
      q.setFromAxisAngle(UP_AXIS, Math.PI / 2); // span runs across the valley
      s.set(18, 7, len);
      m.compose(p, q, s);
      spans.setMatrixAt(i, m);
      // Several colliders along the span approximate the long box.
      for (let k = -2; k <= 2; k++) {
        this.#addCollider({ x, z: z + k * (len / 5), r: 14, top: y - floor + 5, kind: "bridge" });
      }
    }
    this.root.add(spans);
    this.#buildCityGround();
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
      for (let z = COURSE.startZ + 120; z >= finishZ - 120; z -= step) {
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
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, 400);
    dashes.frustumCulled = false;
    let di = 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (const off of [-40, 40]) {
      for (let z = COURSE.startZ + 40; z >= finishZ - 40 && di < dashes.count; z -= 42) {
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
    const poles = new THREE.InstancedMesh(lampGeo, lampMat, 260);
    const heads = new THREE.InstancedMesh(headGeo, headMat, 260);
    poles.frustumCulled = false;
    heads.frustumCulled = false;
    let li = 0;
    for (const off of [-51, -29, 29, 51]) {
      for (let z = COURSE.startZ - 80; z >= finishZ + 40 && li < 260; z -= 110) {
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

  // Scatter one instanced rock shape along the slopes.
  #placeRocks(geo, count, { minS = 3, spanS = 14, slopeMin = 0.45, maxH = 1300, colliderMin = 8, stretch = [0.5, 1.1] } = {}) {
    const mat = new THREE.MeshStandardMaterial({ map: rockTexture(), normalMap: rockNormalTexture(), normalScale: new THREE.Vector2(0.8, 0.8), color: 0xffffff, roughness: 1, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const qy = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    const spots = []; // placed footprint, so boulders do not pile up

    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 20) {
      guard++;
      const z = COURSE.terrainFromZ - this.rand() * (COURSE.terrainFromZ - COURSE.terrainToZ);
      const x = centerX(z) + (this.rand() * 2 - 1) * 1200;
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      if (slope < slopeMin || h > maxH) continue;

      const s = minS + this.rand() * spanS;
      // Keep the flight line (the ring path) clear of mountain-sized boulders:
      // small stones are fine, big formations belong on the flanks.
      const line = Math.abs(x - this.#ringPathX(z));
      const sizeCap = 7 + THREE.MathUtils.smoothstep(line, 250, 650) * (minS + spanS - 7);
      const size = Math.min(s, sizeCap);
      // Reject anything that would intersect an already placed rock: piles of
      // intersecting boulders were the main "that formation looks wrong".
      let clash = false;
      for (const o of spots) {
        const dx = o.x - x;
        const dz = o.z - z;
        const min = (o.s + size) * 1.05;
        if (dx * dx + dz * dz < min * min) { clash = true; break; }
      }
      if (clash) continue;

      const sy = size * (stretch[0] + this.rand() * (stretch[1] - stretch[0]));
      // Seat on the slope: align to the terrain normal (half-blended toward
      // up) with a random yaw, then bury a fraction of the height.
      const e2 = 8;
      const hx = heightAt(x + e2, z) - heightAt(x - e2, z);
      const hz = heightAt(x, z + e2) - heightAt(x, z - e2);
      nrm.set(-hx, 2 * e2, -hz).normalize().lerp(up, 0.45).normalize();
      q.setFromUnitVectors(up, nrm);
      qy.setFromAxisAngle(up, this.rand() * Math.PI * 2);
      q.multiply(qy);

      p.set(x, h - sy * 0.38, z);
      scale.set(
        size * (0.7 + this.rand() * 0.6),
        sy,
        size * (0.7 + this.rand() * 0.6),
      );
      m.compose(p, q, scale);
      mesh.setMatrixAt(placed, m);
      // Keep the stone readable: dark albedo turns to black under the
      // bright snow, so stay in a warm mid-grey range with variation.
      color.setHSL(0.08 + this.rand() * 0.03, 0.1 + this.rand() * 0.08, 0.62 + this.rand() * 0.28);
      mesh.setColorAt(placed, color);
      this.#addContactShadow(x, z, size * 1.05, h);
      if (size > colliderMin) this.#addCollider({ x, z, r: size * 0.8, top: size * 1.4, kind: "rock" });
      spots.push({ x, z, s: size });
      placed++;
    }
    mesh.count = placed;
    this.root.add(mesh);
  }

  #buildRocks() {
    // Loose boulders everywhere, sharp shards on the flanks, and big cliff
    // outcrops where the walls get steep - a rock kit instead of one blob.
    const boulder = new THREE.IcosahedronGeometry(1, 0);
    const shard = new THREE.ConeGeometry(1, 3.4, 5);
    shard.translate(0, 1.4, 0);
    const slab = new THREE.BoxGeometry(1.2, 0.5, 1.8);

    this.#placeRocks(boulder, 400 + this.difficulty * 220, { minS: 3, spanS: 14 });
    this.#placeRocks(shard, 120 + this.difficulty * 50, { minS: 4, spanS: 12, slopeMin: 0.6, stretch: [0.9, 1.6] });
    this.#placeRocks(slab, 50 + this.difficulty * 25, { minS: 12, spanS: 18, slopeMin: 0.9, maxH: 1500, stretch: [0.8, 1.4] });
  }

  // -------------------------------------------- carved cliffs & hoodoos
  // Overhangs, ledges and hoodoos are separate instanced meshes, not edits to
  // the height field: the terrain keeps its cheap heightAt()/collision math
  // while the silhouette gets real relief. Own rng stream, so the rest of the
  // world layout for a seed is unchanged.

  #buildCliffs() {
    const rand = mulberry32((this.seed ^ 0x85ebca6b) >>> 0);
    const mat = new THREE.MeshStandardMaterial({
      map: rockTexture(),
      vertexColors: true,
      roughness: 1,
      flatShading: true,
    });
    const overhangGeo = makeOverhangGeometry();
    const ledgeGeo = makeLedgeGeometry();
    const hoodooGeo = makeHoodooGeometry();

    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const qy = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    const e = 10;
    const spanZ = COURSE.terrainFromZ - COURSE.terrainToZ;

    const sample = (x, z) => {
      const h = heightAt(x, z);
      const hx = heightAt(x + e, z) - heightAt(x - e, z);
      const hz = heightAt(x, z + e) - heightAt(x, z - e);
      nrm.set(-hx, 2 * e, -hz).normalize();
      return { x, z, h, slope: Math.hypot(hx, hz) / (2 * e), nx: nrm.x, ny: nrm.y, nz: nrm.z };
    };

    const build = (geo, list, upright, collider) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.frustumCulled = false;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        nrm.set(t.nx, t.ny, t.nz);
        // Hoodoos stay mostly vertical; slabs follow the wall.
        if (upright) nrm.lerp(up, 0.6).normalize();
        const lift = upright ? 0.2 : 0.5;
        p.set(t.x + nrm.x * lift, t.h - 0.5, t.z + nrm.z * lift);
        q.setFromUnitVectors(up, nrm);
        qy.setFromAxisAngle(up, t.yaw);
        q.multiply(qy);
        s.set(t.sx, t.sy, t.sz);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        color.setHSL(0.08 + rand() * 0.02, 0.06 + rand() * 0.05, 0.86 + rand() * 0.18);
        mesh.setColorAt(i, color);
        if (collider && t.sx > collider.min) {
          this.#addCollider({
            x: t.x,
            z: t.z,
            r: t.sx * collider.r,
            top: t.sy * collider.top,
            kind: collider.kind,
          });
        }
      }
      this.root.add(mesh);
      this.cliffs.push(mesh);
    };

    // Overhang slabs: fat caps leaning out of the steep walls.
    const overhangs = [];
    let guard = 0;
    while (overhangs.length < 90 + this.difficulty * 32 && guard < 5000) {
      guard++;
      const z = COURSE.terrainFromZ - rand() * spanZ;
      const side = rand() < 0.5 ? -1 : 1;
      const x = centerX(z) + side * (540 + rand() * 900);
      const t = sample(x, z);
      if (t.slope < 0.75 || t.h > 1780) continue;
      const sx = 9 + rand() * 17;
      overhangs.push({
        ...t,
        sx,
        sy: sx * (0.45 + rand() * 0.4),
        sz: sx * (0.75 + rand() * 0.5),
        yaw: rand() * Math.PI * 2,
      });
    }
    build(overhangGeo, overhangs, false, null);
    for (const t of overhangs) this.#addContactShadow(t.x, t.z, t.sx * 1.4, t.h);

    // Ledges: thin shelves stacked on the wall faces.
    const ledges = [];
    guard = 0;
    while (ledges.length < 120 + this.difficulty * 34 && guard < 5000) {
      guard++;
      const z = COURSE.terrainFromZ - rand() * spanZ;
      const side = rand() < 0.5 ? -1 : 1;
      const x = centerX(z) + side * (520 + rand() * 950);
      const t = sample(x, z);
      if (t.slope < 0.5 || t.h > 1820) continue;
      const sx = 10 + rand() * 22;
      ledges.push({
        ...t,
        sx,
        sy: sx * (0.3 + rand() * 0.6),
        sz: sx * (0.6 + rand() * 0.5),
        yaw: rand() * Math.PI * 2,
      });
    }
    build(ledgeGeo, ledges, false, null);
    for (const t of ledges) this.#addContactShadow(t.x, t.z, t.sx * 1.5, t.h);

    // Hoodoos: freestanding stacks on the shelves, the only cliff colliders.
    const hoodoos = [];
    guard = 0;
    while (hoodoos.length < 34 + this.difficulty * 12 && guard < 3000) {
      guard++;
      const z = COURSE.terrainFromZ - rand() * spanZ;
      const side = rand() < 0.5 ? -1 : 1;
      const x = centerX(z) + side * (560 + rand() * 820);
      const t = sample(x, z);
      if (t.slope < 0.2 || t.slope > 1.2 || t.h > 1760) continue;
      const sx = 5 + rand() * 9;
      hoodoos.push({
        ...t,
        sx,
        sy: sx * (1.1 + rand() * 1.1),
        sz: sx * (0.7 + rand() * 0.5),
        yaw: rand() * Math.PI * 2,
      });
    }
    build(hoodooGeo, hoodoos, true, { r: 1.05, top: 2.6, min: 7, kind: "hoodoo" });
  }

  // A colossal glass arch spanning the canyon: the city's signature gate.
  #landmarkGlassCrown(z, rand, cfg) {
    const cx = centerX(z);
    const floor = heightAt(cx, z);
    const R = 210;
    const glass = new THREE.MeshStandardMaterial({
      color: 0x1c2a3a,
      emissive: 0x0d2a44,
      emissiveIntensity: 0.5,
      roughness: 0.25,
      metalness: 0.6,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(R, 12, 8, 36, Math.PI), glass);
    arch.position.set(cx, floor + 14, z);
    this.root.add(arch);
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(R, 3.4, 6, 36, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.6 }),
    );
    trim.position.set(cx, floor + 14, z + 9);
    this.root.add(trim);
    // Glass fins rising from the arch crown.
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.3 + i * 0.1);
      const h = 46 + rand() * 36;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(10, h, 14), glass);
      fin.position.set(cx + Math.cos(a) * R, floor + 14 + Math.sin(a) * R + h * 0.45, z);
      this.root.add(fin);
    }
    // Legs are solid; the opening stays flyable.
    this.#addCollider({ x: cx - R, z, r: 34, top: R * 0.55, kind: "arch" });
    this.#addCollider({ x: cx + R, z, r: 34, top: R * 0.55, kind: "arch" });
    this.landmarks.push({
      kind: "glassCrown",
      name: cfg.name || "The Glass Crown",
      x: cx,
      y: floor + R,
      z,
      // Fly-through gate under the arch crown.
      gate: { x: cx, y: floor + 104, z, r: 18 },
    });
  }

  // A frozen bore ring: fly through the heart of the glacier blue.
  #landmarkIceBore(z, rand, cfg) {
    const cx = centerX(z);
    const floor = heightAt(cx, z);
    const y = floor + 118;
    const R = 88;
    const ice = new THREE.MeshStandardMaterial({
      color: 0xd6efff,
      emissive: 0x4a9ec4,
      emissiveIntensity: 0.28,
      roughness: 0.14,
      metalness: 0.1,
      flatShading: true,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 18, 7, 28), ice);
    ring.position.set(cx, y, z);
    this.root.add(ring);
    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(R - 6, 2.4, 6, 28),
      new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.position.set(cx, y, z - 22);
    this.root.add(glow);
    // Icicle fringe under the bore.
    const icicleMat = ice;
    for (let i = 0; i < 10; i++) {
      const t = (i + 0.5) / 10;
      const l = 14 + rand() * 30;
      const ic = new THREE.Mesh(new THREE.ConeGeometry(5 + rand() * 4, l, 5), icicleMat);
      ic.rotation.x = Math.PI;
      ic.position.set(cx + (t - 0.5) * R * 1.35, y - R * 0.94 - l * 0.3, z);
      this.root.add(ic);
    }
    this.landmarks.push({
      kind: "iceBore",
      name: cfg.name || "The Blue Bore",
      x: cx,
      y,
      z,
      // Fly-through gate centred on the bore opening.
      gate: { x: cx, y, z, r: 18 },
    });
  }

  // ------------------------------------------------ per-map hazard kits
  // Every mountain gets one native corridor hazard instead of only scaling
  // one shared kit: Peak warm thermals, Needle/Gale wind-shear corridors,
  // Hollow cold sinks, Redhorn rockfall lanes, Glacier breakaway icefall,
  // Glassfall canyon wakes + cranes (towers/draft built in #buildCity).

  #buildHazardKit() {
    const kit = this.hazardKit;
    if (!kit) return;
    const course = COURSE.startZ - this.finishZ;
    if (kit.shear) this.#buildShear(kit.shear, course);
    if (kit.downdrafts) this.#buildDowndrafts(kit.downdrafts, course);
    if (kit.rockfalls) this.#buildRockfalls(kit.rockfalls, course);
  }

  #buildShear(cfg, course) {
    const rand = mulberry32((this.seed ^ 0x5ea12345) >>> 0);
    const zones = Math.max(1, cfg.zones || 5);
    for (let i = 0; i < zones; i++) {
      const z = COURSE.startZ - (0.14 + (i + 0.5 + (rand() - 0.5) * 0.35) / zones * 0.72) * course;
      this.shearZones.push({
        z,
        dir: i % 2 === 0 ? 1 : -1,
        strength: cfg.strength ?? 24,
        width: cfg.width ?? 70,
        half: (cfg.width ?? 70) * 0.5,
      });
    }
    // Fine additive streak lines like fast air, not slabs: short tapered
    // dashes across the corridor (one LineSegments call for the whole kit).
    const mat = new THREE.LineBasicMaterial({
      color: 0xe2f0ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this._shearMat = mat;
    const pts = [];
    for (const zone of this.shearZones) {
      const floor = heightAt(centerX(zone.z), zone.z);
      for (let k = 0; k < 16; k++) {
        const x0 = centerX(zone.z) + (rand() * 2 - 1) * 210;
        const y0 = floor + 52 + rand() * 200;
        const z0 = zone.z + (rand() - 0.5) * zone.width * 0.8;
        const len = 14 + rand() * 24;
        pts.push(x0, y0, z0, x0 + zone.dir * len, y0 + (rand() - 0.5) * 6, z0 + (rand() - 0.5) * 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    this.root.add(lines);
    this._shearMesh = lines;
  }

  /** Lateral wind-shear vector at course position z, or null outside a zone. */
  shearAt(z) {
    for (const zone of this.shearZones) {
      const d = Math.abs(z - zone.z);
      if (d > zone.half) continue;
      const fall = Math.cos((d / zone.half) * Math.PI * 0.5);
      return { x: zone.dir * zone.strength * fall, strength: fall };
    }
    return null;
  }

  #buildDowndrafts(cfg, course) {
    const rand = mulberry32((this.seed ^ 0xd0ffa115) >>> 0);
    const zones = Math.max(1, cfg.zones || 5);
    const positions = [];
    const seeds = [];
    const heights = [];
    const radii = [];
    for (let i = 0; i < zones; i++) {
      const z = COURSE.startZ - (0.16 + (i + 0.5) / zones * 0.68) * course;
      const side = i % 2 === 0 ? -1 : 1;
      const x = centerX(z) + side * (80 + rand() * 130);
      const baseY = heightAt(x, z);
      const topY = baseY + 360;
      const radius = cfg.radius ?? 80;
      const strength = cfg.strength ?? 18;
      this.downdrafts.push({ x, z, baseY, topY, r: radius, strength });
      for (let k = 0; k < 34; k++) {
        positions.push(x, topY, z);
        seeds.push(rand());
        heights.push(topY - baseY);
        radii.push(radius);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
    geo.setAttribute("aHeight", new THREE.Float32BufferAttribute(heights, 1));
    geo.setAttribute("aRadius", new THREE.Float32BufferAttribute(radii, 1));
    const mat = new THREE.ShaderMaterial({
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
          float h = fract(aSeed * 5.0 - uTime * 0.17);
          float ang = aSeed * 6.2831 - h * 5.5;
          float rr = aRadius * (0.2 + (1.0 - h) * 0.75);
          vec3 p = position;
          p.x += cos(ang) * rr;
          p.z += sin(ang) * rr;
          p.y -= h * aHeight;
          vAlpha = sin(h * 3.14159);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (2.0 + aSeed * 4.0) * (120.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 d = vec2((gl_PointCoord.x - 0.5) * 2.4, gl_PointCoord.y - 0.5);
          float a = smoothstep(0.5, 0.08, length(d)) * vAlpha * 0.26;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.72, 0.86, 1.0, a);
        }
      `,
    });
    this._downdraftMat = mat;
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.root.add(pts);
  }

  /** Downward sink strength (m/s) at a point, 0 outside every cold sink. */
  downdraftAt(x, z, y) {
    let sink = 0;
    for (const d of this.downdrafts) {
      const dx = x - d.x;
      const dz = z - d.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > d.r * d.r || y < d.baseY - 40 || y > d.topY + 40) continue;
      sink = Math.max(sink, d.strength * (1 - Math.sqrt(d2) / d.r));
    }
    return sink;
  }

  #buildRockfalls(cfg, course) {
    const rand = mulberry32((this.seed ^ 0x70ccfa11) >>> 0);
    const count = Math.max(1, cfg.count || 5);
    const radius = cfg.radius ?? 10;
    const kind = cfg.kind || "rock";
    this.rockfallKind = kind;
    for (let i = 0; i < count; i++) {
      const z = COURSE.startZ - (0.14 + (i + 0.5) / count * 0.74) * course;
      const x = this.#ringPathX(z) + (rand() - 0.5) * 90;
      const floor = heightAt(x, z);
      this.rockfalls.push({
        x,
        z,
        baseY: floor + 8,
        topY: floor + 330 + rand() * 70,
        r: radius * (0.8 + rand() * 0.4),
        period: 4.2 + rand() * 2.4,
        phase: rand() * 6,
        kind,
      });
    }
    const mat = kind === "ice"
      ? new THREE.MeshStandardMaterial({
          color: 0xcfefff,
          emissive: 0x2f86b4,
          emissiveIntensity: 0.55,
          roughness: 0.16,
          metalness: 0.15,
          flatShading: true,
        })
      : this.#stoneMaterial(this.palette.rock);
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(mesh);
    this._rockfallMesh = mesh;
  }

  /** Current height of a falling boulder / serac at world time. */
  rockfallY(rf) {
    const p = ((this.time + rf.phase) % rf.period) / rf.period;
    if (p >= 0.55) return rf.baseY;
    const k = p / 0.55;
    return rf.topY + (rf.baseY - rf.topY) * k * k;
  }

  #animateRockfalls() {
    const mesh = this._rockfallMesh;
    if (!mesh || !this.rockfalls.length) return;
    for (let i = 0; i < this.rockfalls.length; i++) {
      const rf = this.rockfalls[i];
      const y = this.rockfallY(rf);
      const p = ((this.time + rf.phase) % rf.period) / rf.period;
      // Stretch with fall speed so it reads as motion, not a floating rock.
      const k = p < 0.55 ? p / 0.55 : 1;
      const sy = rf.r * (1 + 0.45 * k);
      const sx = rf.r * (1 - 0.1 * k);
      _q1.setFromEuler(_e1.set(this.time * 1.4 + rf.phase, this.time * 0.9 + rf.phase, 0));
      _v1.set(rf.x, y, rf.z);
      _v2.set(sx, sy, sx);
      _m1.compose(_v1, _q1, _v2);
      mesh.setMatrixAt(i, _m1);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------ rotating rock hazards

  // Spinning blade wheels that sweep across the corridor. They move, so they
  // cannot be static colliders - main.js checks the blades against the player
  // each frame and reads rotor.angle from here.
  #buildRotors() {
    const rand = mulberry32((this.seed ^ 0x3c9a17bf) >>> 0);
    const count = 5 + this.difficulty * 2;
    const armGeo = new THREE.BoxGeometry(1, 1, 1);
    armGeo.translate(0.5, 0, 0); // pivot at the hub
    const mat = this.#stoneMaterial(this.palette.rock);
    const hubGeo = new THREE.CylinderGeometry(9, 9, 16, 8);
    const course = COURSE.startZ - this.finishZ;

    // Every blade is one instance of a shared arm mesh + one hub instance:
    // 2 draw calls for the whole set instead of 4 per rotor.
    const arms = new THREE.InstancedMesh(armGeo, mat, count * 3);
    const hubs = new THREE.InstancedMesh(hubGeo, mat, count);
    arms.frustumCulled = false;
    hubs.frustumCulled = false;
    arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    hubs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(arms, hubs);
    this._rotorArms = arms;
    this._rotorHubs = hubs;

    for (let i = 0; i < count; i++) {
      const z = COURSE.startZ - (0.1 + (i + rand() * 0.7) / count) * course;
      // Three in four blades sit on the flight line; the rest flank the
      // corridor as silhouettes. On-line rotors are the corridor hazard.
      const onLine = i % 4 !== 3;
      const side = rand() < 0.5 ? -1 : 1;
      const floor = heightAt(centerX(z), z);
      const x = onLine
        ? this.#ringPathX(z) + (rand() - 0.5) * 110
        : centerX(z) + side * (260 + rand() * 160);
      const floorX = heightAt(x, z);
      const y = onLine ? floorX + 84 + rand() * 60 : floorX + 75 + rand() * 95;
      const r = onLine ? 62 + rand() * 26 : 80 + rand() * 30;
      const armScales = [];
      for (let k = 0; k < 3; k++) armScales.push(r * (0.85 + rand() * 0.15));
      this.rotors.push({
        x,
        y,
        z,
        r,
        armScales,
        angle: 0,
        spin: (rand() < 0.5 ? -1 : 1) * (0.45 + rand() * 0.45),
        phase: rand() * Math.PI * 2,
      });
    }
    this.#updateRotors();
  }

  // Write every blade and hub matrix for the current animation time.
  #updateRotors() {
    const arms = this._rotorArms;
    const hubs = this._rotorHubs;
    if (!arms || !hubs) return;
    for (let i = 0; i < this.rotors.length; i++) {
      const rt = this.rotors[i];
      rt.angle = this.time * rt.spin + rt.phase;
      for (let k = 0; k < 3; k++) {
        _q1.setFromAxisAngle(_rotorZ, rt.angle + (k / 3) * Math.PI * 2);
        _v1.set(rt.x, rt.y, rt.z);
        _v2.set(rt.armScales[k], 7.5, 7.5);
        _m1.compose(_v1, _q1, _v2);
        arms.setMatrixAt(i * 3 + k, _m1);
      }
      _v1.set(rt.x, rt.y, rt.z);
      _v2.set(1, 1, 1);
      _m1.compose(_v1, _rotorHubQ, _v2);
      hubs.setMatrixAt(i, _m1);
    }
    arms.instanceMatrix.needsUpdate = true;
    hubs.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------- secrets

  // Hidden shrines off the flight line: a crystal with a tall light beam so
  // it can be spotted from the corridor and deliberately chased.
  #buildSecrets() {
    const rand = mulberry32((this.seed ^ 0x7b1d3c5f) >>> 0);
    const count = 4;
    const crystalGeo = new THREE.OctahedronGeometry(1, 0);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x9fe8ff,
      emissive: 0x3fb7ff,
      emissiveIntensity: 1.8,
      roughness: 0.2,
      metalness: 0.3,
      flatShading: true,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x8fdcff,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const haloMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0x9fe8ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamGeo = new THREE.CylinderGeometry(1.4, 3.2, 280, 8, 1, true);

    const course = COURSE.startZ - this.finishZ;
    for (let i = 0; i < count; i++) {
      // Spread along the course, always off the main line.
      const z = COURSE.startZ - (0.14 + (i + rand() * 0.55) / count) * course;
      const side = rand() < 0.5 ? -1 : 1;
      const x = centerX(z) + side * (430 + rand() * 430);
      const floor = heightAt(x, z);
      const y = floor + 55 + rand() * 85;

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
      group.position.set(x, y, z);
      this.root.add(group);

      this.secrets.push({
        id: `${this.mapId || "map"}:${i}`,
        x,
        y,
        z,
        group,
        crystal,
        halo,
        phase: rand() * Math.PI * 2,
      });
    }
  }

  // -------------------------------------------------------- arches

  // z position at a fraction of the course (0 = start, 1 = finish line).
  #courseZ(f) {
    return COURSE.startZ - this.courseLength * f;
  }

  #buildArches() {
    const mat = this.#stoneMaterial(this.palette.rock);
    const darkMat = this.#stoneMaterial(this.palette.darkRock);
    // More arches as difficulty rises, spread evenly down the course.
    const count = 5 + Math.round(this.hazard * 4);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const z = this.#courseZ((i + 1) / (count + 1));
      const cx = centerX(z);
      const floor = heightAt(cx, z);
      const radius = 190 + this.rand() * 70;

      // A broken natural arch: a torus whose shell is chewed up by noise.
      const geo = new THREE.TorusGeometry(radius, 26, 8, 28, Math.PI);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        v.fromBufferAttribute(pos, k);
        const n = fbm(v.x * 0.012 + 5.2, v.y * 0.012 + 1.4, 3) - 0.5;
        const chip = fbm(v.x * 0.05 + 9.1, v.y * 0.05 + 3.3, 2) - 0.5;
        v.multiplyScalar(1 + n * 0.22 + chip * 0.06);
        pos.setXYZ(k, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();
      const arch = new THREE.Mesh(geo, mat);
      arch.position.set(cx, floor + 6, z);
      arch.rotation.y = (this.rand() - 0.5) * 0.3;
      this.root.add(arch);

      // Legs: stacked, tumbled boulders instead of a smooth pillar.
      for (const side of [-1, 1]) {
        let y = floor - 4;
        for (let k = 0; k < 4; k++) {
          const r = 34 * (1 - k * 0.16) * (0.85 + this.rand() * 0.4);
          const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), k % 2 ? darkMat : mat);
          rock.position.set(
            cx + side * radius + (this.rand() - 0.5) * 18,
            y + r * 0.7,
            z + (this.rand() - 0.5) * 16,
          );
          rock.rotation.set(this.rand() * Math.PI, this.rand() * Math.PI, this.rand() * Math.PI);
          this.root.add(rock);
          y += r * 1.05;
        }
        this.#addCollider({ x: cx + side * radius, z, r: 46, top: 230, kind: "arch" });
      }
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
    const innerMat = this.#stoneMaterial(new THREE.Color(this.palette.darkRock).multiplyScalar(1.6), { flatShading: false });
    innerMat.side = THREE.BackSide;
    const chunkGeo = new THREE.IcosahedronGeometry(1, 0);
    const chunkMat = new THREE.MeshStandardMaterial({
      color: this.palette.rock,
      roughness: 1,
      flatShading: true,
    });

    for (const z0 of zs) {
      const cx = centerX(z0);
      const floor = heightAt(cx, z0);
      const R = 52;
      const L = 150;
      const y0 = floor + 70;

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

      // Chunky rock mass wrapping the bore.
      const chunks = new THREE.InstancedMesh(chunkGeo, chunkMat, 44);
      chunks.frustumCulled = false;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const scale = new THREE.Vector3();
      const p = new THREE.Vector3();
      const color = new THREE.Color();
      let ci = 0;
      for (let slice = 0; slice < 4; slice++) {
        const zz = z0 - L / 2 + (slice / 3) * L;
        for (let a = 0; a < 11 && ci < 44; a++) {
          const ang = (a / 11) * Math.PI * 2 + slice * 0.35;
          const rr = R + 30 + this.rand() * 20;
          p.set(cx + Math.cos(ang) * rr, y0 + Math.sin(ang) * rr, zz + (this.rand() - 0.5) * 20);
          e.set(this.rand() * Math.PI, this.rand() * Math.PI, this.rand() * Math.PI);
          q.setFromEuler(e);
          const s = 12 + this.rand() * 18;
          scale.set(s, s * (0.7 + this.rand() * 0.6), s);
          m.compose(p, q, scale);
          chunks.setMatrixAt(ci, m);
          color.setHSL(0.09, 0.07, 0.3 + this.rand() * 0.12);
          chunks.setColorAt(ci, color);
          ci++;
        }
      }
      chunks.count = ci;
      this.root.add(chunks);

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

    for (let w = 0; w < 5; w++) {
      const z = this.#courseZ((w + 0.55) / 5.6) - this.rand() * 220;
      const cx = centerX(z);
      const side = w % 2 === 0 ? -1 : 1;
      const topX = cx + side * (860 + this.rand() * 160);
      const botX = cx + side * (400 + this.rand() * 140);
      const topZ = z + (this.rand() - 0.5) * 220;
      const botZ = z + (this.rand() - 0.5) * 220;
      const widthScale = 0.8 + this.rand() * 0.4;
      const steps = 12;

      // Ribbon draped on the valley wall from the high shoulder down to the
      // valley floor, widened toward the base.
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = topX + (botX - topX) * t;
        const zz = topZ + (botZ - topZ) * t;
        const y = heightAt(x, zz) + 2.5;
        const width = (16 + 26 * t) * widthScale;
        positions.push(x, y, zz - width / 2, x, y, zz + width / 2);
        uvs.push(0, 1 - t, 1, 1 - t);
        if (i < steps) {
          const a = vi + i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      vi += (steps + 1) * 2;

      const baseY = heightAt(botX, botZ);
      this.waterfalls.push({ x: botX, y: baseY, z: botZ });
      for (let i = 0; i < 26; i++) {
        const ang = this.rand() * Math.PI * 2;
        const r = this.rand() * 42;
        mistPos.push(botX + Math.cos(ang) * r, baseY + 1 + this.rand() * 12, botZ + Math.sin(ang) * r);
        mistSeed.push(this.rand());
        mistSize.push(3 + this.rand() * 7);
      }
    }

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
        uColor: { value: new THREE.Color(0xcfe6f5) },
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
          float edge = smoothstep(0.0, 0.18, x) * smoothstep(1.0, 0.82, x);
          float n = noise(vec2(x * 9.0, y * 3.0 + uTime * 1.7));
          n += 0.5 * noise(vec2(x * 23.0 + 3.0, y * 7.0 + uTime * 2.6));
          float streak = smoothstep(0.35, 1.1, n);
          float alpha = edge * (0.18 + streak * 0.55) * smoothstep(0.0, 0.12, y);
          vec3 col = mix(uColor * 0.75, vec3(1.0), streak * 0.8);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, this.waterfallMat);
    mesh.frustumCulled = false;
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
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float life = fract(aSeed + uTime * 0.16);
          p.y += life * 26.0;
          p.x += sin(aSeed * 20.0 + uTime * 0.5) * 6.0 * life;
          p.z += cos(aSeed * 17.0 + uTime * 0.4) * 6.0 * life;
          vAlpha = sin(life * 3.14159) * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * (1.0 + life * 2.0) * (160.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.1, length(d)) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.85, 0.92, 1.0, a);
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
    const count = this.hazardKit?.updrafts ?? 6;
    for (let i = 0; i < count; i++) {
      spots.push({ z: this.#courseZ((i + 0.5) / count), side: i % 2 === 0 ? -1 : 1 });
    }

    const positions = [];
    const seeds = [];
    const heights = [];
    const radii = [];

    for (const spot of spots) {
      const x = centerX(spot.z) + spot.side * (220 + this.rand() * 200);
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

  // Updraft factor (0..1) at a point - exposed for future flight-model use.
  updraftAt(x, z, y) {
    let lift = 0;
    for (const u of this.updrafts) {
      const dx = x - u.x;
      const dz = z - u.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > u.r * u.r || y < u.baseY || y > u.topY) continue;
      lift = Math.max(lift, 1 - Math.sqrt(d2) / u.r);
    }
    return lift;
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

  // ------------------------------------------------------ landmarks
  // One signature feature per mountain, configured in maps.js. Each builder
  // gets its own rng stream so the landmark sits in the same place no matter
  // how difficulty changes the hazard counts. Everything is added to
  // `this.root`, so World.dispose() tears it down with the rest.

  #iceMaterial(opts = {}) {
    return new THREE.MeshStandardMaterial({
      color: this.palette.ice,
      roughness: 0.18,
      metalness: 0.1,
      flatShading: true,
      ...opts,
    });
  }

  #buildLandmarks() {
    const cfg = this.landmarkConfig;
    if (!cfg) return;
    const rand = mulberry32((this.seed ^ 0x9e3779b9) >>> 0);
    const z = THREE.MathUtils.clamp(
      cfg.z ?? this.#courseZ(0.45),
      this.finishZ + 350,
      COURSE.startZ - 650,
    );
    const builders = {
      iceLake: this.#landmarkIceLake,
      colossalArch: this.#landmarkColossalArch,
      hangingGlacier: this.#landmarkHangingGlacier,
      monolith: this.#landmarkMonolith,
      iceCascade: this.#landmarkIceCascade,
      glassCrown: this.#landmarkGlassCrown,
      iceBore: this.#landmarkIceBore,
    };
    const build = builders[cfg.kind];
    if (build) build.call(this, z, rand, cfg);
  }

  // Frozen tarn on the valley floor, ringed with ice shards and a frozen spire.
  #landmarkIceLake(z, rand, cfg) {
    const cx = centerX(z);
    const level = heightAt(cx, z) + 6;
    const radius = 150 + rand() * 40;

    // Disc draped over the bowl: flat at the ice level, hugging the shore
    // where the walls rise through it (never floating above the ground).
    const geo = new THREE.CircleGeometry(radius, 64);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = z + pos.getZ(i);
      pos.setY(i, Math.max(level, heightAt(wx, wz) + 1.5));
    }
    geo.computeVertexNormals();
    const lake = new THREE.Mesh(
      geo,
      this.#iceMaterial({ roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.9 }),
    );
    lake.position.set(cx, 0, z);
    this.root.add(lake);

    // Cracked plates drawn on the ice.
    const crackPts = [];
    for (let i = 0; i < 18; i++) {
      const a0 = rand() * Math.PI * 2;
      const r0 = rand() * radius * 0.8;
      const a1 = a0 + (rand() - 0.5) * 1.4;
      const r1 = Math.min(radius * 0.96, r0 + 24 + rand() * 70);
      for (const [a, r] of [[a0, r0], [a1, r1]]) {
        const wx = cx + Math.cos(a) * r;
        const wz = z + Math.sin(a) * r;
        crackPts.push(new THREE.Vector3(wx, Math.max(level, heightAt(wx, wz) + 1.5) + 0.4, wz));
      }
    }
    const crackGeo = new THREE.BufferGeometry().setFromPoints(crackPts);
    this.root.add(new THREE.LineSegments(
      crackGeo,
      new THREE.LineBasicMaterial({ color: 0x6f93a6, transparent: true, opacity: 0.75 }),
    ));

    // Shore shards.
    const shardMat = this.#iceMaterial({ roughness: 0.25 });
    const shardGeo = new THREE.ConeGeometry(2.6, 16, 4);
    shardGeo.translate(0, 8, 0);
    const shards = new THREE.InstancedMesh(shardGeo, shardMat, 24);
    shards.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      const a = rand() * Math.PI * 2;
      const r = radius * (0.75 + rand() * 0.2);
      const wx = cx + Math.cos(a) * r;
      const wz = z + Math.sin(a) * r;
      p.set(wx, heightAt(wx, wz) - 1, wz);
      e.set((rand() - 0.5) * 0.7, rand() * Math.PI, (rand() - 0.5) * 0.7);
      q.setFromEuler(e);
      const sc = 0.7 + rand() * 1.6;
      s.set(sc, sc * (0.8 + rand()), sc);
      m.compose(p, q, s);
      shards.setMatrixAt(i, m);
    }
    this.root.add(shards);

    // Frozen spire marks the tarn from the ring path.
    const spireGeo = new THREE.ConeGeometry(7, 46, 5);
    spireGeo.translate(0, 23, 0);
    const spire = new THREE.Mesh(spireGeo, shardMat);
    spire.position.set(cx + 24, level, z - 18);
    spire.rotation.y = rand() * Math.PI;
    this.root.add(spire);

    this.landmarks.push({
      kind: cfg.kind,
      name: cfg.name,
      x: cx,
      y: level,
      z,
      // Skim the frozen tarn for the landmark gate.
      gate: { x: cx, y: level + 26, z, r: 18 },
    });
  }

  // Colossal gate arch over the valley, hung with icicles.
  #landmarkColossalArch(z, rand, cfg) {
    const cx = centerX(z);
    const floor = heightAt(cx, z);
    const radius = 380 + rand() * 90;
    const tube = 42 + rand() * 16;
    const mat = new THREE.MeshStandardMaterial({
      color: this.palette.rock,
      roughness: 1,
      flatShading: true,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 40, Math.PI), mat);
    arch.position.set(cx, floor + 20, z);
    arch.rotation.y = (rand() - 0.5) * 0.2;
    this.root.add(arch);

    for (const side of [-1, 1]) {
      const h = 300;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(tube * 0.85, tube * 1.4, h, 8), mat);
      leg.position.set(cx + side * radius, floor + h / 2 - 10, z);
      this.root.add(leg);
      this.#addCollider({ x: cx + side * radius, z, r: tube + 18, top: h + 40, kind: "arch" });
    }

    // Icicles hanging from the underside of the span.
    const iceMat = this.#iceMaterial({ roughness: 0.25 });
    const icicleGeo = new THREE.ConeGeometry(5, 34, 5);
    icicleGeo.translate(0, -17, 0);
    const icicles = new THREE.InstancedMesh(icicleGeo, iceMat, 18);
    icicles.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 18; i++) {
      const a = Math.PI * (0.12 + 0.76 * rand());
      p.set(
        cx + Math.cos(a) * radius,
        floor + 20 + Math.sin(a) * (radius - tube) - 4,
        z + (rand() - 0.5) * 40,
      );
      q.identity();
      const sc = 0.6 + rand() * 1.1;
      s.set(sc, sc * (0.7 + rand() * 0.8), sc);
      m.compose(p, q, s);
      icicles.setMatrixAt(i, m);
    }
    this.root.add(icicles);

    this.landmarks.push({
      kind: cfg.kind,
      name: cfg.name,
      x: cx,
      y: floor + radius,
      z,
      // Fly-through gate under the span.
      gate: { x: cx, y: floor + 110, z, r: 18 },
    });
  }

  // Glacier tongue hanging off the valley wall, seracs on its back.
  #landmarkHangingGlacier(z, rand, cfg) {
    const side = cfg.side ?? -1;
    const cx = centerX(z);
    const anchorX = cx + side * 640;
    const anchorY = heightAt(anchorX, z);
    const group = new THREE.Group();
    group.position.set(anchorX, anchorY + 150, z);
    const iceMat = this.#iceMaterial({ roughness: 0.32, metalness: 0.05 });
    const tongueLen = 320 + rand() * 80;

    const tongue = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), iceMat);
    tongue.scale.set(tongueLen * 0.5, 38, 78);
    tongue.position.set(-side * tongueLen * 0.45, 0, 0);
    group.add(tongue);

    const seracGeo = new THREE.ConeGeometry(12, 40, 5);
    seracGeo.translate(0, 20, 0);
    const seracs = new THREE.InstancedMesh(seracGeo, iceMat, 22);
    seracs.frustumCulled = false;

    const icicleGeo = new THREE.ConeGeometry(3.5, 26, 5);
    icicleGeo.translate(0, -13, 0);
    const icicles = new THREE.InstancedMesh(icicleGeo, iceMat, 16);
    icicles.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 22; i++) {
      const f = rand();
      p.set(-side * (40 + f * tongueLen * 0.8), 20 + rand() * 16, (rand() - 0.5) * 120);
      e.set((rand() - 0.5) * 0.5, rand() * Math.PI, (rand() - 0.5) * 0.5);
      q.setFromEuler(e);
      const sc = 0.7 + rand() * 1.3;
      s.set(sc, sc * (0.7 + rand() * 0.8), sc);
      m.compose(p, q, s);
      seracs.setMatrixAt(i, m);
    }
    for (let i = 0; i < 16; i++) {
      p.set(-side * (80 + rand() * tongueLen * 0.7), -2 - rand() * 8, (rand() - 0.5) * 130);
      e.set((rand() - 0.5) * 0.4, 0, (rand() - 0.5) * 0.4);
      q.setFromEuler(e);
      const sc = 0.7 + rand() * 1.2;
      s.set(sc, sc * (0.8 + rand()), sc);
      m.compose(p, q, s);
      icicles.setMatrixAt(i, m);
    }
    group.add(seracs, icicles);
    this.root.add(group);

    const tipX = anchorX - side * tongueLen * 0.7;
    const ground = heightAt(tipX, z);
    this.#addCollider({
      x: tipX,
      z,
      r: 90,
      top: Math.max(80, anchorY + 190 - ground),
      kind: "glacier",
    });
    const tipTop = Math.max(80, anchorY + 190 - ground);
    this.landmarks.push({
      kind: cfg.kind,
      name: cfg.name,
      x: tipX,
      y: anchorY + 170,
      z,
      // Gate skims the top of the hanging glacier tongue.
      gate: { x: tipX, y: ground + tipTop + 26, z, r: 18 },
    });
  }

  // Colossal standing stone with a glowing rune band.
  #landmarkMonolith(z, rand, cfg) {
    const side = cfg.side ?? 1;
    const cx = centerX(z);
    const x = cx + side * (260 + rand() * 80);
    const floor = heightAt(x, z);
    const h = 300 + rand() * 90;
    const mat = this.#stoneMaterial(new THREE.Color(this.palette.darkRock).multiplyScalar(2.1));
    const geo = new THREE.CylinderGeometry(14, 34, h, 6);
    geo.translate(0, h / 2, 0);
    const stone = new THREE.Mesh(geo, mat);
    stone.position.set(x, floor - 4, z);
    stone.rotation.y = rand() * Math.PI;
    this.root.add(stone);

    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xff7a45,
      emissive: 0xff3d1f,
      emissiveIntensity: 1.8,
      roughness: 0.5,
    });
    const band = new THREE.Mesh(new THREE.TorusGeometry(22, 1.8, 6, 24), bandMat);
    band.position.set(x, floor + h * 0.72, z);
    band.rotation.x = Math.PI / 2;
    this.root.add(band);

    // Shattered rubble at the base.
    const rubbleGeo = new THREE.IcosahedronGeometry(1, 0);
    const rubble = new THREE.InstancedMesh(rubbleGeo, mat, 14);
    rubble.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2;
      const r = 26 + rand() * 34;
      p.set(x + Math.cos(a) * r, floor + rand() * 4, z + Math.sin(a) * r);
      e.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
      q.setFromEuler(e);
      const sc = 4 + rand() * 10;
      s.set(sc, sc * (0.5 + rand() * 0.6), sc);
      m.compose(p, q, s);
      rubble.setMatrixAt(i, m);
    }
    this.root.add(rubble);

    this.#addCollider({ x, z, r: 30, top: h, kind: "spire" });
    this.landmarks.push({
      kind: cfg.kind,
      name: cfg.name,
      x,
      y: floor + h,
      z,
      // Gate passes the glowing rune band on the corridor side of the stone.
      gate: { x: x - side * 70, y: floor + h * 0.72, z, r: 18 },
    });
  }

  // Frozen cascade down the valley wall into a frozen pool.
  #landmarkIceCascade(z, rand, cfg) {
    const side = cfg.side ?? 1;
    const cx = centerX(z);
    const topX = cx + side * 760;
    const botX = cx + side * 280;
    const topZ = z - 70;
    const botZ = z + 70;
    const steps = 16;
    const positions = [];
    const indices = [];
    let vi = 0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = topX + (botX - topX) * t;
      const zz = topZ + (botZ - topZ) * t;
      const y = heightAt(x, zz) + 2.5 + (1 - t) * 8;
      const width = 20 + 48 * t;
      positions.push(x, y, zz - width / 2, x, y, zz + width / 2);
      if (i < steps) {
        const a = vi + i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = this.#iceMaterial({
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      roughness: 0.2,
    });
    this.root.add(new THREE.Mesh(geo, mat));

    // Frozen pool at the base.
    const baseY = heightAt(botX, botZ);
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(46 + rand() * 20, 32),
      this.#iceMaterial({ roughness: 0.1, metalness: 0.25 }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(botX, baseY + 1.2, botZ);
    this.root.add(pool);

    // Icicle fringe where the cascade meets the pool.
    const icicleGeo = new THREE.ConeGeometry(3, 22, 5);
    icicleGeo.translate(0, 11, 0);
    const icicles = new THREE.InstancedMesh(icicleGeo, mat, 12);
    icicles.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 12; i++) {
      const a = rand() * Math.PI * 2;
      const r = 20 + rand() * 34;
      p.set(botX + Math.cos(a) * r, baseY, botZ + Math.sin(a) * r);
      q.identity();
      const sc = 0.6 + rand() * 1.3;
      s.set(sc, sc * (0.7 + rand()), sc);
      m.compose(p, q, s);
      icicles.setMatrixAt(i, m);
    }
    this.root.add(icicles);

    this.landmarks.push({
      kind: cfg.kind,
      name: cfg.name,
      x: botX,
      y: baseY + 8,
      z: botZ,
      // Gate skims the frozen pool at the foot of the cascade.
      gate: { x: botX, y: baseY + 34, z: botZ, r: 20 },
    });
  }

  // --------------------------------------------------------- rings

  #ringPathX(z) {
    const c = this.corridorScale;
    return centerX(z) + Math.sin(z * 0.0021 + 0.4) * 240 * c + Math.sin(z * 0.0047 + 2.1) * 110 * c;
  }

  ringPathX(z) {
    return this.#ringPathX(z);
  }

  // True when a ring at (x, y, z) clears the terrain and every collider.
  #ringClear(x, y, z, radius) {
    if (Math.abs(x - centerX(z)) > COURSE.halfWidth - radius) return false;
    if (y - radius < heightAt(x, z) + 6) return false;
    for (const c of this.colliders) {
      if (Math.abs(c.z - z) > 140) continue;
      const h = heightAt(c.x, c.z) + (c.top ?? 20);
      if (y - radius > h) continue;
      if (Math.hypot(c.x - x, c.z - z) < c.r + radius + 6) return false;
    }
    return true;
  }

  #buildRings() {
    const t = this.hazard;
    const normalColor = 0xffb84d;
    const riskyColor = 0xff6b4d;
    const boostColor = 0x7fe6ff;
    // Soft halo so a gate reads as a light source from far away. One material
    // per colour, so the whole line doesn't inherit the last gate's tint.
    const haloBase = {
      map: glowTexture(),
      color: normalColor,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    };
    const haloMats = {
      normal: new THREE.SpriteMaterial(haloBase),
      risky: new THREE.SpriteMaterial({ ...haloBase, color: riskyColor }),
      boost: new THREE.SpriteMaterial({ ...haloBase, color: boostColor }),
    };

    // Tighter ring spacing and smaller gates as difficulty rises.
    const spacing = 340 - t * 60; // 340 at 1 .. 280 at 5
    const riskyEvery = Math.max(3, 5 - Math.round(t * 2)); // 5 .. 3
    const attempts = 10 + this.difficulty * 2;

    // Evenly distributed from just below the summit to just before the
    // finish, so every mountain ends its ring line near its finish line.
    const firstZ = -380;
    const lastZ = this.finishZ + 220;
    const count = Math.max(6, Math.round((firstZ - lastZ) / spacing));
    const step = (firstZ - lastZ) / count;

    let i = 0;
    for (let k = 0; k <= count; k++) {
      const z = firstZ - k * step;
      const cx = centerX(z);
      const floor = heightAt(cx, z);
      const risky = k % riskyEvery === riskyEvery - 2;
      const boost = !risky && k % 6 === 3;
      // First two gates are generous, then difficulty tightens them; risky
      // gates stay smaller and lower.
      const radius = (risky ? 12.5 : 14.5) - t * 1.6 + (k < 2 ? 2.2 : 0);
      let x = this.#ringPathX(z);
      const vertical = this.theme === "city" ? 135 : 60;
      let y = floor + (this.theme === "city" ? 125 : 100) + Math.sin(z * 0.0035 + 1.2) * vertical;
      if (risky) y = floor + 36 + this.rand() * 20;

      for (let attempt = 0; attempt < attempts && !this.#ringClear(x, y, z, radius); attempt++) {
        x = cx + (x - cx) * 0.7 + (this.rand() - 0.5) * 120 * (1.2 - t * 0.4);
        if (attempt > 4) y += 40;
      }
      if (!this.#ringClear(x, y, z, radius)) continue;

      const center = new THREE.Vector3(x, y, z);
      const halo = new THREE.Sprite(risky ? haloMats.risky : boost ? haloMats.boost : haloMats.normal);
      halo.position.copy(center);
      halo.scale.setScalar(radius * 4.7);
      this.root.add(halo);
      this.rings.push({
        halo,
        base: center.clone(),
        drift: null,
        center,
        normal: new THREE.Vector3(0, 0, 1),
        yaw: 0,
        radius,
        boost,
        passed: false,
        risky,
        points: risky ? 500 : 250,
        index: i,
      });
      i++;
    }

    // Line a ring up with each tunnel bore so the hole is a fly-through.
    for (const tun of this.tunnels) {
      let best = null;
      let bestD = 220;
      for (const ring of this.rings) {
        const d = Math.abs(ring.center.z - tun.z);
        if (d < bestD) {
          bestD = d;
          best = ring;
        }
      }
      if (!best) continue;
      best.center.set(tun.x, tun.y, tun.z);
      best.base.copy(best.center);
      const yaw = Math.atan2(centerX(tun.z - 40) - tun.x, -40);
      best.normal.set(Math.sin(yaw), 0, Math.cos(yaw));
      best.yaw = yaw;
      best.inTunnel = true;
    }

    // Landmarks are gameplay too: thread a gate straight through the Glass
    // Crown, the Blue Bore and the Needle Gate for a landmark pass bonus.
    for (const lm of this.landmarks) {
      if (!lm.gate) continue;
      let best = null;
      let bestD = 320;
      for (const ring of this.rings) {
        if (ring.inTunnel || ring.landmark) continue;
        const d = Math.abs(ring.center.z - lm.gate.z);
        if (d < bestD) {
          bestD = d;
          best = ring;
        }
      }
      if (!best) continue;
      best.center.set(lm.gate.x, lm.gate.y, lm.gate.z);
      best.base.copy(best.center);
      best.radius = Math.max(best.radius, lm.gate.r ?? 16);
      best.drift = null;
      // A landmark gate is its own neutral reward: it must never inherit
      // risky/boost colour or count toward risky-ring missions by accident.
      best.risky = false;
      best.boost = false;
      best.points = 250;
      best.landmark = { kind: lm.kind, name: lm.name };
    }

    // Drifting gates: pick from the normal gates that actually exist, so high
    // difficulty (where every third gate is risky) still gets moving rings.
    const driftPool = this.rings.filter((r) => !r.risky && !r.boost && !r.inTunnel && !r.landmark);
    for (let di = 1; di < driftPool.length; di += 3) {
      driftPool[di].drift = {
        amp: 22 + this.difficulty * 7,
        speed: 0.3 + this.rand() * 0.3,
        phase: this.rand() * Math.PI * 2,
      };
    }

    // All gates share one instanced torus mesh (1 draw call, per-instance
    // colour) and sync their halo sprites to the final gate positions.
    for (const ring of this.rings) ring.halo.position.copy(ring.center);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const batch = new THREE.InstancedMesh(
      new THREE.TorusGeometry(13, 0.9, 10, 48),
      ringMat,
      this.rings.length,
    );
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._ringBatch = batch;
    this.root.add(batch);
    const color = new THREE.Color();
    for (let ri = 0; ri < this.rings.length; ri++) {
      const ring = this.rings[ri];
      // Push ring colour into HDR so gate rims bloom like the old standard
      // material even with the shared instanced mesh.
      color.setHex(ring.risky ? riskyColor : ring.boost ? boostColor : normalColor).multiplyScalar(1.45);
      batch.setColorAt(ri, color);
      this.#syncRingMatrix(ri);
    }
    batch.instanceMatrix.needsUpdate = true;
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
  }

  // Compose one gate's instance matrix (position + radius scale, facing down
  // the valley).
  #syncRingMatrix(i) {
    const ring = this.rings[i];
    if (!ring || !this._ringBatch) return;
    const sc = ring.radius / 13;
    _v1.copy(ring.center);
    _v2.set(sc, sc, sc);
    _q1.setFromAxisAngle(_yAxis, ring.yaw || 0);
    _m1.compose(_v1, _q1, _v2);
    this._ringBatch.setMatrixAt(i, _m1);
  }

  // Returns a just-passed ring, if any. Also drives the player-coupled bits of
  // the world that main.js has no hook for: thermal lift, snow plumes and the
  // bird-scatter reference point.
  checkRing(pos) {
    this.playerPos.copy(pos);

    // A restart (player.reset) teleports back to the top of the course:
    // re-arm the rings and clear leftover snow so a new run starts clean.
    if (pos.z > COURSE.startZ - 100 && this._prevZ < COURSE.startZ - 300) {
      for (const ring of this.rings) ring.passed = false;
      for (const p of this.plumes) p.life = 0;
    }
    this._prevZ = pos.z;

    // Thermal lift (reward for routing through an updraft column).
    const lift = this.updraftAt(pos.x, pos.z, pos.y);
    if (lift > 0 && this.dt > 0) pos.y += this.updraftLift * lift * this.dt;

    // Snow kicked up when skimming the terrain.
    const ground = heightAt(pos.x, pos.z);
    const alt = pos.y - ground;
    if (alt < 15 && alt > 2.5 && this.time >= this._plumeCooldown) {
      this._plumeCooldown = this.time + 0.07;
      this.#spawnPlume(pos, ground);
    }

    for (const ring of this.rings) {
      if (ring.passed) continue;
      const dz = pos.z - ring.center.z;
      if (Math.abs(dz) > 10) continue;
      _ringRel.subVectors(pos, ring.center);
      const along = _ringRel.dot(ring.normal);
      if (Math.abs(along) > 8) continue;
      _ringRel.addScaledVector(ring.normal, -along);
      if (_ringRel.length() < ring.radius) {
        ring.passed = true;
        return ring;
      }
    }
    return null;
  }

  // --------------------------------------------------------- birds

  #buildBirds() {
    const flockCount = 9;
    const perFlock = 12;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0.9, -1.7, 0.45, -0.4, 0, 0, -0.7,
      0, 0, 0.9, 0, 0, -0.7, 1.7, 0.45, -0.4,
    ], 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: 0x2b2b30, side: THREE.DoubleSide });
    this.birdMesh = new THREE.InstancedMesh(geo, mat, flockCount * perFlock);
    this.birdMesh.frustumCulled = false;
    this.birdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let f = 0; f < flockCount; f++) {
      const z = this.#courseZ((f + 0.5) / flockCount) - this.rand() * 120;
      const cx = centerX(z);
      const x = cx + (this.rand() * 2 - 1) * 420;
      const y = heightAt(x, z) + 130 + this.rand() * 220;
      const flock = {
        x,
        y,
        z,
        phase: this.rand() * Math.PI * 2,
        radius: 26 + this.rand() * 46,
        speed: 0.06 + this.rand() * 0.06,
        birds: [],
      };
      for (let b = 0; b < perFlock; b++) {
        flock.birds.push({
          ox: (this.rand() - 0.5) * 34,
          oy: (this.rand() - 0.5) * 12,
          oz: (this.rand() - 0.5) * 34,
          phase: this.rand() * Math.PI * 2,
          flap: 7 + this.rand() * 5,
          yaw: this.rand() * Math.PI * 2,
          scale: 0.7 + this.rand() * 0.9,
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
    const count = 26;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: cloudTexture(),
      color: 0xe9f0f7,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.cloudMesh = new THREE.InstancedMesh(geo, mat, count);
    this.cloudMesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const z = -300 - this.rand() * 8200;
      const x = centerX(z) + (this.rand() * 2 - 1) * 700;
      const y = heightAt(x, z) + 30 + this.rand() * 90;
      this.clouds.push({
        x,
        y,
        z,
        sx: 80 + this.rand() * 160,
        sz: 40 + this.rand() * 80,
        phase: this.rand() * Math.PI * 2,
        speed: 0.05 + this.rand() * 0.05,
        rot: this.rand() * Math.PI,
      });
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

  // ------------------------------------------------------ animation
  // Runs from the terrain's onBeforeRender hook once per rendered frame.

  #tick() {
    const now = performance.now();
    const dt = Math.min((now - this._lastTick) / 1000, 0.05);
    this._lastTick = now;
    this.time += dt;
    this.dt = dt;
    return dt;
  }

  #animate() {
    const dt = this.#tick();
    const t = this.time;
    if (this._ringBatch) {
      const pulse = 0.96 + Math.sin(t * 2.4) * 0.1;
      this._ringBatch.material.color.setScalar(pulse);
    }
    if (this.waterfallMat) this.waterfallMat.uniforms.uTime.value = t;
    if (this.mistMat) this.mistMat.uniforms.uTime.value = t;
    if (this.updraftMat) this.updraftMat.uniforms.uTime.value = t;
    if (this._downdraftMat) this._downdraftMat.uniforms.uTime.value = t;
    if (this._shearMat) this._shearMat.opacity = 0.17 + Math.sin(t * 1.6) * 0.05;
    this.#animateRockfalls();
    if (this._swayShaders) for (const sh of this._swayShaders) sh.uniforms.uTime.value = t;
    this.#animateDebris(dt);
    this.#animateBirds();
    this.#animateFlags();
    this.#animateClouds();
    this.#animateBalloons();
    this.#animateWindsocks();
    this.#animatePlumes(dt);
    this.#updateRotors();
    let ringDirty = false;
    for (let ri = 0; ri < this.rings.length; ri++) {
      const ring = this.rings[ri];
      if (!ring.drift) continue;
      ring.center.x = ring.base.x + Math.sin(t * ring.drift.speed + ring.drift.phase) * ring.drift.amp;
      ring.halo.position.copy(ring.center);
      this.#syncRingMatrix(ri);
      ringDirty = true;
    }
    if (ringDirty && this._ringBatch) this._ringBatch.instanceMatrix.needsUpdate = true;
    for (const sec of this.secrets) {
      if (!sec.group.visible) continue;
      sec.crystal.rotation.y = t * 0.7 + sec.phase;
      sec.crystal.position.y = Math.sin(t * 1.3 + sec.phase) * 2.2;
    }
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
