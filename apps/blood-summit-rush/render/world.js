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
import { makeRockTexture, makeSnowTexture, normalFromTexture, photoTextureSource, rockPhoto } from "./textures.js";

export const COURSE = {
  startZ: 60,
  finishZ: -8600,
  terrainFromZ: 420,
  get terrainToZ() {
    return this.finishZ - 760;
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
    float rockAmt = smoothstep(0.44, 0.95, 1.0 - faceUp + grain * 0.16);
    // Vertex colour already carries the height/slope palette: dark albedo
    // means rock/strata, bright means snow. Use it so painted rock faces get
    // the scanned-rock triplanar detail and snow stays snow.
    float baseLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    float colRock = 1.0 - smoothstep(0.16, 0.55, baseLum);
    rockAmt = smoothstep(0.20, 0.74, max(rockAmt, colRock * 0.88));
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
    diffuseColor.rgb *= clamp(mix(vec3(1.0), tint, fade), vec3(0.32), vec3(1.55));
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
  mat.customProgramCacheKey = () => "terrain-detail-v4";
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

// Unit-height rock pillar (height 1, base radius 1, top radius 0.36) with
// baked crag noise, instanced for every Blood pillar / ice spire.
function makePillarGeometry() {
  const geo = new THREE.CylinderGeometry(0.36, 1.0, 1, 7, 6);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const taper = 1 - Math.min(1, v.y) * 0.55;
    const n = fbm(v.x * 5.3 + 3.1, v.y * 4.1 + v.z * 5.7 + 8.4, 3) - 0.5;
    const n2 = fbm(v.z * 9.1 + 1.7, v.y * 7.3 + 2.2, 2) - 0.5;
    const wob = 1 + (n * 0.34 + n2 * 0.12) * taper;
    v.x *= wob;
    v.z *= wob;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Tapered, swept rotor blade: x 0..1 (hub to tip), widest around the first
// third, thin trailing thickness, slight forward sweep so it reads as a
// spinning paddle instead of a flat plank.
function makeRotorBladeGeometry() {
  const geo = new THREE.BoxGeometry(1, 1, 1, 8, 1, 1);
  geo.translate(0.5, 0, 0);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const x = THREE.MathUtils.clamp(v.x, 0, 1);
    const profile = (0.42 + 1.32 * Math.sin(Math.min(1, x * 3.1) * Math.PI * 0.5)) * (1 - 0.62 * Math.pow(x, 2.6));
    v.y *= profile;
    v.z = v.z * (1 - 0.35 * x) + x * x * 0.34;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Glass curtain wall material drawn in metres (3.8 m floors, 2.3 m bays) for
// both Blood city towers and decorative Glassfall skyline blocks.
function makeCurtainWallMaterial() {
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
        "vec3 totalEmissiveRadiance = emissive;",
        `vec3 totalEmissiveRadiance = emissive;
float twEmit = 0.0;
vec3 twEmitCol = vec3(0.0);`,
      )
      .replace(
        "#include <color_fragment>",
        `// Glass curtain wall laid out in metres: 3.8 m floors, 2.3 m bays,
// dark mullions and spandrels, antialiased by the pixel footprint.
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
vec3 twGlass = mix(vec3(0.10, 0.15, 0.21), vec3(0.24, 0.36, 0.48), twRnd);
float twUp = smoothstep(0.0, 0.9, clamp(vTowerPos.y * 0.0008, 0.0, 1.0));
twGlass = mix(twGlass * vec3(1.35, 0.95, 0.7), twGlass * vec3(0.85, 1.02, 1.28), twUp);
// Rooftops read as snow-dusted concrete, not glazed panes.
float twRoof = smoothstep(0.65, 0.9, abs(twN.y));
diffuseColor.rgb = mix(mix(vec3(0.035, 0.04, 0.05), twGlass, twPane), vec3(0.52, 0.57, 0.66), twRoof);
float twLit = cwhash(twCell * 1.37 + vec2(twSeed + 9.0, 5.0));
float twWarm = cwhash(twCell + vec2(41.0, twSeed));
twEmit = twPane * (1.0 - twRoof) * step(0.74, twLit) * (0.5 + 0.45 * fract(twLit * 13.0));
twEmitCol = mix(vec3(0.95, 0.7, 0.42), mix(vec3(0.55, 0.72, 0.95), vec3(1.0, 0.4, 0.82), step(0.62, twWarm)), step(0.3, twWarm));
// Distance antialiasing: once panes shrink toward a pixel the checkerboard
// melts into average glass instead of moire.
float twFar = smoothstep(0.1, 0.42, max(fwidth(twUv.x), fwidth(twUv.y)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.19, 0.26), twFar * (1.0 - twRoof));
twEmit *= (1.0 - twFar);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += twEmitCol * twEmit * 1.5;`,
      );
  };
  mat.customProgramCacheKey = () => "blood-city-curtain-wall-v2";
  return mat;
}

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
    this.snowline = climate.snowline ?? 1120;
    this.treeline = climate.treeline ?? 980;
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
    this._obsParts = { pillars: [], rotors: [], spires: [], towers: [] };
    this._obsCache = null;

    // Animation state.
    this.time = 0;
    this.dt = 0;
    this.playerPos = new THREE.Vector3(0, 0, 1e9);
    this._prevZ = Infinity;
    this._plumeIndex = 0;
    this._plumeCooldown = 0;

    this.#buildTerrain();
    if (this.theme === "city") {
      this.#buildCity();
      this.#buildCityGround();
    } else if (this.theme === "glacier") {
      this.#buildTrees();
      this.#buildRocks();
      this.#buildWaterfalls();
      this.#buildUpdrafts();
      this.#buildIceShards();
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
    this.#buildHazardZones();
    this.#buildObstacles();
    this.#buildRings();
    this.#buildSecrets();
    this.#buildLandmarks();
    this.#buildFinishGate();
    this.#buildBirds();
    this.#buildBalloons();
    this.#buildFlags();
    this.#buildWindsocks();
    this.#buildClouds();
    this.#buildPlumes();
    this.#buildDebris();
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
    this.colliders = [];
    this.colliderBuckets.clear();
    this._ringBatch = null;
    this._ringInner = null;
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
  }
  // Textured stone for structures (shares the baked rock texture).
  #stoneMaterial(color = this.palette.rock, { flatShading = true } = {}) {
    const tex = rockTexture();
    tex.repeat.set(3, 3);
    return new THREE.MeshStandardMaterial({ map: tex, normalMap: rockNormalTexture(), normalScale: new THREE.Vector2(0.55, 0.55), color, roughness: 1, flatShading });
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
    const ice = new THREE.Color(this.palette.ice);
    const col = new THREE.Color();
    const theme = this.theme;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + midZ;
      const h = heightAt(x, z);
      pos.setY(i, h);
      const slope = slopeAt(x, z);
      const cx = centerX(z);
      const d = Math.abs(x - cx);

      // Altitude + slope + strata driven palette.
      const snowline = this.snowline + (fbm(x * 0.01, z * 0.01, 2) - 0.5) * 180;
      const strata = 0.5 + 0.5 * Math.sin(h * 0.045 + fbm(x * 0.004 + 2.1, z * 0.004 + 7.3, 2) * 6.2);
      const crag = fbm(x * 0.018 + 4.3, z * 0.018 + 1.7, 3);
      const steep = THREE.MathUtils.smoothstep(slope, 0.42, 1.2);
      if (h > snowline) {
        col.copy(snow);
        // Steep faces, wind-scoured strata bands and crags break the snow cap.
        const band = THREE.MathUtils.smoothstep(strata, 0.58, 0.86) * THREE.MathUtils.smoothstep(slope, 0.24, 0.78);
        const mixRock = THREE.MathUtils.clamp(steep * (0.5 + 0.32 * crag) + band * 0.32, 0, 0.92);
        col.lerp(rock, mixRock);
        col.lerp(darkRock, THREE.MathUtils.clamp(steep * 0.42 + (strata - 0.68) * 0.6, 0, 0.55));
        if (theme === "glacier") {
          const crack = Math.pow(1 - Math.abs(fbm(x * 0.014 + 3.1, z * 0.014 + 7.7, 3) - 0.5) * 5.5, 3);
          col.lerp(ice, THREE.MathUtils.clamp(crack * 0.65 + steep * 0.12, 0, 0.7));
        }
      } else if (h > this.treeline) {
        col.copy(scree).lerp(rock, THREE.MathUtils.clamp(0.25 + slope * 0.55, 0, 1));
        col.lerp(darkRock, THREE.MathUtils.clamp((slope - 0.75) * 0.7 + (strata - 0.5) * 0.4, 0, 0.75));
        col.lerp(ice, theme === "glacier" ? 0.16 + strata * 0.14 : 0.04);
      } else if (slope > 0.95) {
        col.copy(rock).lerp(darkRock, THREE.MathUtils.clamp(slope - 0.95 + (strata - 0.5) * 0.4, 0, 1));
      } else if (d > 260) {
        col.copy(forest).lerp(grass, fbm(x * 0.02, z * 0.02, 2));
        col.lerp(rock, THREE.MathUtils.clamp((slope - 0.52) * 0.9, 0, 0.5));
      } else {
        col.copy(scree).lerp(rock, 0.35 + THREE.MathUtils.clamp(slope * 0.32, 0, 0.5));
        col.lerp(grass, fbm(x * 0.015 + 1.2, z * 0.015 + 4.4, 2) * (theme === "city" ? 0.08 : 0.3));
      }
      if (theme === "city") {
        // Concrete/roof patchwork on the city floor.
        const block = fbm(x * 0.012 + 1.3, z * 0.012 + 4.2, 2);
        col.lerp(darkRock, THREE.MathUtils.clamp((block - 0.45) * 0.5, 0, 0.25));
      }
      col.multiplyScalar(0.88 + fbm(x * 0.08, z * 0.08, 2) * 0.2 + (crag - 0.5) * 0.12);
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

    const total = 2800 + this.difficulty * 420;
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
      // Keep the Blood flight corridor (rings hug the centreline ±100 m) free
      // of decorative trunks the simulation does not collide with.
      if (Math.abs(x - centerX(z)) < 125) continue;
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
      p.set(x, h - 24, z);
      q.setFromAxisAngle(UP_AXIS, rand() * Math.PI * 2);
      s.set(w, tall + 24, d);
      m.compose(p, q, s);
      mesh.setMatrixAt(placed, m);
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
      _m1.makeScale(0, 0, 0);
      batch.setMatrixAt(i, _m1);
      inner.setMatrixAt(i, _m1);
    }
    batch.instanceColor.needsUpdate = true;
    inner.instanceColor.needsUpdate = true;
    this._ringNext = 0;
  }

  #syncRings(snap, now) {
    const batch = this._ringBatch;
    const inner = this._ringInner;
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
      } else {
        _m1.makeScale(0, 0, 0);
        batch.setMatrixAt(i, _m1);
        inner.setMatrixAt(i, _m1);
      }
      if (key !== this._ringKey[i]) {
        this._ringKey[i] = key;
        const bright = !active ? 0.0 : isNext ? 1.95 : passed ? 0.28 : 1.0;
        color.setHex(base).multiplyScalar(1.25 * Math.max(0.01, bright));
        batch.setColorAt(i, color);
        inner.setColorAt(i, color.setHex(base).multiplyScalar(1.55 * Math.max(0.01, bright)));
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
    if (dirtyCol) {
      batch.instanceColor.needsUpdate = true;
      inner.instanceColor.needsUpdate = true;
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
      const geo = makePillarGeometry();
      const mat = this.theme === "glacier"
        ? new THREE.MeshStandardMaterial({ color: 0x9ec6dc, roughness: 0.24, metalness: 0.12, flatShading: true })
        : this.#stoneMaterial(this.theme === "city" ? 0x9aa0aa : 0xb5aa98);
      const body = new THREE.InstancedMesh(geo, mat, n);
      const bandGeo = new THREE.CylinderGeometry(1.0, 1.05, 1, 10, 1, true);
      const bands = new THREE.InstancedMesh(bandGeo, warnMat, n);
      const beacons = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), warnMat, n);
      for (const mesh of [body, bands, beacons]) {
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.root.add(mesh);
      }
      this._pillars = { body, bands, beacons, idx: parts.pillars };
    }

    // Ice spires: faceted blue spikes with satellite shards + beacons.
    this._spires = null;
    if (parts.spires.length) {
      const n = parts.spires.length;
      const iceMat = this.#iceMaterial({ roughness: 0.16, metalness: 0.12, emissive: 0x1d5f86, emissiveIntensity: 0.35 });
      const body = new THREE.InstancedMesh(makePillarGeometry(), iceMat, n);
      const shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), iceMat, n * 3);
      const beacons = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), warnMat, n);
      for (const mesh of [body, shards, beacons]) {
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.root.add(mesh);
      }
      this._spires = { body, shards, beacons, idx: parts.spires };
    }

    // City towers: curtain-wall glass boxes with crown, roof, antenna, neon.
    this._towers = null;
    if (parts.towers.length) {
      const n = parts.towers.length;
      const box = new THREE.BoxGeometry(1, 1, 1);
      box.translate(0, 0.5, 0);
      const wallMat = makeCurtainWallMaterial();
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x39424e, roughness: 0.55, metalness: 0.4 });
      const antennaGeo = new THREE.CylinderGeometry(0.8, 1.8, 1, 5);
      antennaGeo.translate(0, 0.5, 0);
      const tower = new THREE.InstancedMesh(box, wallMat, n);
      const crown = new THREE.InstancedMesh(box, wallMat, n);
      const roof = new THREE.InstancedMesh(box, darkMat, n);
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

    // Rotors: 3-blade spinning hazard at x/y in the XY plane (matching the
    // Blood collision test: angle = phase + run_time * spin, 3 arms).
    this._rotors = null;
    if (parts.rotors.length) {
      const n = parts.rotors.length;
      const armGeo = makeRotorBladeGeometry();
      const armMat = this.theme === "city"
        ? new THREE.MeshStandardMaterial({ color: 0x8a96a8, roughness: 0.32, metalness: 0.68 })
        : this.#stoneMaterial(this.theme === "glacier" ? 0xc9e8f8 : 0xc4b9a6);
      const hubGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
      const hubMat = new THREE.MeshStandardMaterial({ color: 0x566070, roughness: 0.34, metalness: 0.68 });
      const arms = new THREE.InstancedMesh(armGeo, armMat, n * 3);
      const hubs = new THREE.InstancedMesh(hubGeo, hubMat, n);
      const tipMat = new THREE.MeshBasicMaterial({ color: warningColor, toneMapped: false });
      const tips = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), tipMat, n * 3);
      const coreMat = new THREE.MeshBasicMaterial({ color: this.theme === "city" ? 0xff6ad0 : this.theme === "glacier" ? 0x8fe8ff : 0xff9a52, toneMapped: false });
      const cores = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), coreMat, n);
      for (const mesh of [arms, hubs, tips, cores]) {
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.root.add(mesh);
      }
      this._rotors = { arms, hubs, tips, cores, idx: parts.rotors };
    }
    this._obsCache = new Float32Array(this.blood.obstacles.length * 8).fill(NaN);
  }

  // Menu vista: hide the hazard obstacles so the hero flyer and scenery read
  // cleanly; the simulation is idle and nothing can be hit.
  setObstaclesVisible(visible) {
    const set = (o) => {
      if (!o) return;
      for (const k of ["body", "bands", "beacons", "shards", "tower", "crown", "roof", "antenna", "beacon", "neon", "arms", "hubs", "tips", "cores"]) {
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

    // Pillars
    const pl = this._pillars;
    if (pl) {
      for (let k = 0; k < pl.idx.length; k++) {
        const o = sl(pl.idx[k]);
        const x = snap[o], y = snap[o + 1], z = snap[o + 2], r = snap[o + 3], top = snap[o + 4], phase = snap[o + 5];
        const baseY = y - 5;
        const h = Math.max(8, top + 5);
        e.set(0, phase, 0);
        _q1.setFromEuler(e);
        _v1.set(x, baseY, z);
        _v2.set(r * 1.06, h, r * 1.06);
        _m1.compose(_v1, _q1, _v2);
        pl.body.setMatrixAt(k, _m1);
        const bandY = baseY + h - Math.max(16, r * 0.7);
        _q1.identity();
        _v1.set(x, bandY, z);
        _v2.set(r * 0.52, 3.4, r * 0.52);
        _m1.compose(_v1, _q1, _v2);
        pl.bands.setMatrixAt(k, _m1);
        _v1.set(x, baseY + h + r * 0.45, z);
        _q1.setFromEuler(e.set(0.35, phase, 0.3));
        _v2.set(r * 0.4, r * 0.92, r * 0.4);
        _m1.compose(_v1, _q1, _v2);
        pl.beacons.setMatrixAt(k, _m1);
        color.setHSL(0.08, 0.06, 0.66 + 0.12 * Math.sin(pl.idx[k] * 1.7));
        pl.body.setColorAt(k, color);
      }
      pl.body.instanceMatrix.needsUpdate = true;
      pl.bands.instanceMatrix.needsUpdate = true;
      pl.beacons.instanceMatrix.needsUpdate = true;
      if (pl.body.instanceColor) pl.body.instanceColor.needsUpdate = true;
    }

    // Ice spires
    const sp = this._spires;
    if (sp) {
      for (let k = 0; k < sp.idx.length; k++) {
        const i = sp.idx[k];
        const o = sl(i);
        const x = snap[o], y = snap[o + 1], z = snap[o + 2], r = snap[o + 3], top = snap[o + 4], phase = snap[o + 5];
        const baseY = y - 4;
        const h = Math.max(10, top + 4);
        e.set(0, phase, 0);
        _q1.setFromEuler(e);
        _v1.set(x, baseY, z);
        _v2.set(r * 1.04, h, r * 1.04);
        _m1.compose(_v1, _q1, _v2);
        sp.body.setMatrixAt(k, _m1);
        for (let s = 0; s < 3; s++) {
          const a = phase * 2.1 + s * 2.0;
          const dd = r * (1.0 + s * 0.2);
          _v1.set(x + Math.cos(a) * dd, baseY + h * (0.12 + 0.15 * s), z + Math.sin(a) * dd);
          _q1.setFromEuler(e.set(0.25 + s * 0.2, a, 0.18 * Math.sin(a)));
          _v2.set(r * 0.36, h * (0.17 + 0.05 * s), r * 0.36);
          _m1.compose(_v1, _q1, _v2);
          sp.shards.setMatrixAt(k * 3 + s, _m1);
        }
        e.set(0.2, phase + 2.0, 0.15);
        _q1.setFromEuler(e);
        _v1.set(x, baseY + h + r * 0.34, z);
        _v2.set(r * 0.3, r * 0.72, r * 0.3);
        _m1.compose(_v1, _q1, _v2);
        sp.beacons.setMatrixAt(k, _m1);
        color.setHSL(0.55, 0.35, 0.74 + 0.1 * Math.sin(i * 2.1));
        sp.body.setColorAt(k, color);
      }
      sp.body.instanceMatrix.needsUpdate = true;
      sp.shards.instanceMatrix.needsUpdate = true;
      sp.beacons.instanceMatrix.needsUpdate = true;
      if (sp.body.instanceColor) sp.body.instanceColor.needsUpdate = true;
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

  #syncRotors(snap, runTime) {
    const rt = this._rotors;
    if (!rt) return;
    for (let k = 0; k < rt.idx.length; k++) {
      const o = 256 + rt.idx[k] * 8;
      const x = snap[o], y = snap[o + 1], z = snap[o + 2], r = snap[o + 3];
      const phase = snap[o + 5], spin = snap[o + 6];
      const angle = phase + runTime * spin;
      const width = Math.max(7.5, r * 0.2);
      const thick = Math.max(2.8, r * 0.075);
      for (let a = 0; a < 3; a++) {
        const ang = angle + (a / 3) * Math.PI * 2;
        _q1.setFromAxisAngle(_rotorZ, ang);
        _v1.set(x, y, z);
        _v2.set(r, width, thick);
        _m1.compose(_v1, _q1, _v2);
        rt.arms.setMatrixAt(k * 3 + a, _m1);
        // Warning tip crystal at the blade end.
        _v1.set(x + Math.cos(ang) * r, y + Math.sin(ang) * r, z);
        _q1.identity();
        _v2.set(r * 0.075, r * 0.15, r * 0.075);
        _m1.compose(_v1, _q1, _v2);
        rt.tips.setMatrixAt(k * 3 + a, _m1);
      }
      _v1.set(x, y, z);
      _v2.set(r * 0.23, 18, r * 0.23);
      _m1.compose(_v1, _rotorHubQ, _v2);
      rt.hubs.setMatrixAt(k, _m1);
      _q1.identity();
      _v2.set(r * 0.12, r * 0.12, r * 0.12);
      _m1.compose(_v1, _q1, _v2);
      rt.cores.setMatrixAt(k, _m1);
    }
    rt.arms.instanceMatrix.needsUpdate = true;
    rt.hubs.instanceMatrix.needsUpdate = true;
    rt.tips.instanceMatrix.needsUpdate = true;
    rt.cores.instanceMatrix.needsUpdate = true;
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
            : this.#stoneMaterial(this.palette.darkRock);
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
    const topY = floor + 190;
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d2530, roughness: 0.5, metalness: 0.5 });
    const neonA = new THREE.MeshBasicMaterial({ color: 0xffc46a, toneMapped: false });
    const neonB = new THREE.MeshBasicMaterial({ color: 0x7fe6ff, toneMapped: false });
    const group = new THREE.Group();
    for (const side of [-1, 1]) {
      const lx = cx + side * 104;
      const ly = heightAt(lx, z);
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(10, topY - ly + 8, 10), darkMat);
      pylon.position.set(lx, (ly + topY) / 2 - 2, z);
      group.add(pylon);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, topY - ly - 6, 11), neonB);
      strip.position.set(lx - side * 4.6, (ly + topY) / 2, z);
      group.add(strip);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(16, 4, 16), neonA);
      cap.position.set(lx, topY + 8, z);
      group.add(cap);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(228, 13, 12), darkMat);
    beam.position.set(cx, topY, z);
    group.add(beam);
    const lineA = new THREE.Mesh(new THREE.BoxGeometry(188, 2.6, 3), neonA);
    lineA.position.set(cx, topY - 7.6, z - 2);
    group.add(lineA);
    const lineB = new THREE.Mesh(new THREE.BoxGeometry(188, 2.0, 2.4), neonB);
    lineB.position.set(cx, topY - 1.6, z - 6.6);
    group.add(lineB);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), neonA);
    gem.scale.set(6, 13, 6);
    gem.position.set(cx, topY + 22, z);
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

  // Frozen tarn on the valley floor, ringed with ice shards and a frozen spire.
  #landmarkIceLake(lm, rand, cfg) {
    const cx = lm.x;
    const z = lm.z;
    const level = Math.max(lm.y, heightAt(cx, z) + 4);
    const radius = 150 + rand() * 40;

    // Disc draped over the bowl: flat at the ice level, hugging the shore where
    // the walls rise through it.
    const geo = new THREE.CircleGeometry(radius, 64);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = z + pos.getZ(i);
      pos.setY(i, Math.max(level, heightAt(wx, wz) + 1.5));
    }
    geo.computeVertexNormals();
    const lakeMat = this.#iceMaterial({
      color: 0x9ed4ea,
      roughness: 0.08,
      metalness: 0.35,
      transparent: true,
      opacity: 0.92,
      emissive: 0x123a52,
      emissiveIntensity: 0.25,
    });
    const lake = new THREE.Mesh(geo, lakeMat);
    lake.position.set(cx, 0, z);
    this.root.add(lake);

    // Cracked plates drawn on the ice.
    const crackPts = [];
    for (let i = 0; i < 20; i++) {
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
    const shards = new THREE.InstancedMesh(shardGeo, shardMat, 26);
    shards.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2;
      const r = radius * (0.72 + rand() * 0.22);
      const wx = cx + Math.cos(a) * r;
      const wz = z + Math.sin(a) * r;
      p.set(wx, heightAt(wx, wz) - 1, wz);
      e.set((rand() - 0.5) * 0.6, rand() * Math.PI, (rand() - 0.5) * 0.6);
      q.setFromEuler(e);
      const sc = 0.7 + rand() * 1.7;
      s.set(sc, sc * (0.8 + rand()), sc);
      m.compose(p, q, s);
      shards.setMatrixAt(i, m);
    }
    this.root.add(shards);

    // Frozen spire marks the tarn from the ring path.
    const spireGeo = new THREE.ConeGeometry(7, 48, 5);
    spireGeo.translate(0, 24, 0);
    const spire = new THREE.Mesh(spireGeo, shardMat);
    spire.position.set(cx + 24, level - 1, z - 18);
    spire.rotation.y = rand() * Math.PI;
    this.root.add(spire);
    this.#addContactShadow(cx, z, radius * 0.9, level);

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
    const arch = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 9, 44, Math.PI), mat);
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
    // Hanging shard cluster at the crown.
    for (let i = 0; i < 3; i++) {
      const sh = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), iceMat);
      sh.scale.set(8, 26 + rand() * 14, 8);
      sh.position.set(cx + (i - 1) * 22, floor + 20 + radius + 18 + rand() * 14, z);
      sh.rotation.y = rand() * Math.PI;
      this.root.add(sh);
    }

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
    // Glowing seams below the band.
    for (let i = 0; i < 3; i++) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(1.6, h * 0.34, 1.2), bandMat);
      const a = rand() * Math.PI * 2;
      seam.position.set(x + Math.cos(a) * 23, floor + h * 0.46, z + Math.sin(a) * 23);
      seam.rotation.y = -a;
      this.root.add(seam);
    }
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

  // Frozen cascade down the valley wall into a frozen pool.
  #landmarkIceCascade(lm, rand, cfg) {
    const cxLine = centerX(lm.z);
    const side = Math.sign(lm.x - cxLine) || 1;
    const botX = lm.x;
    const botZ = lm.z;
    const topX = botX + side * 470;
    const topZ = botZ - 150;
    const steps = 16;
    const positions = [];
    const indices = [];
    let vi = 0;
    const dx = botX - topX;
    const dz = botZ - topZ;
    const dlen = Math.hypot(dx, dz) || 1;
    const px = -dz / dlen;
    const pz = dx / dlen;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = topX + dx * t;
      const zz = topZ + dz * t;
      const y = heightAt(x, zz) + 2.5 + (1 - t) * 9 + Math.sin(t * Math.PI) * 6;
      const width = 20 + 48 * t;
      positions.push(x + px * width / 2, y, zz + pz * width / 2, x - px * width / 2, y, zz - pz * width / 2);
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
      opacity: 0.88,
      side: THREE.DoubleSide,
      roughness: 0.18,
      emissive: 0x1f5f86,
      emissiveIntensity: 0.4,
    });
    this.root.add(new THREE.Mesh(geo, mat));

    // A sheer wall of frozen falls columns along the valley side: this is the
    // "Weeping Wall" read from the flight line, with stepped ice buttresses.
    const wallMat = this.#iceMaterial({
      color: 0xbfe6fa,
      roughness: 0.16,
      metalness: 0.1,
      emissive: 0x256a92,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.92,
    });
    const wallLight = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const wallX = botX + side * 74;
    for (let k = 0; k < 11; k++) {
      const zz = botZ + (k - 5) * 24;
      const g0 = heightAt(wallX, zz) - 8;
      const hh = 132 + Math.sin(k * 1.3 + 0.4) * 36 + (k % 3) * 16;
      const wxx = 24 + (k % 2) * 8;
      // Faceted frozen-fall column (hex prism tapering toward the top).
      const col = new THREE.Mesh(new THREE.CylinderGeometry(wxx * 0.28, wxx * 0.5, hh, 6, 2), wallMat);
      col.position.set(wallX + side * ((k % 2) * 8 - 2), g0 + hh * 0.5, zz);
      col.rotation.y = (k * 0.7 + 0.2);
      col.scale.z = 0.86;
      this.root.add(col);
      // Ice spire teeth on the summit of each column.
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(wxx * 0.34, 44 + (k % 3) * 14, 5), wallMat);
      tooth.position.set(wallX + side * ((k % 2) * 8 - 2), g0 + hh + 20, zz);
      tooth.rotation.y = k * 0.9;
      this.root.add(tooth);
      // Bright frozen runnel down the face.
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.6, hh * 0.68, 5.5), wallLight);
      strip.position.set(wallX - side * (wxx * 0.44 + 0.6), g0 + hh * 0.58, zz);
      this.root.add(strip);
      // Icicle teeth under each column.
      for (let j = 0; j < 3; j++) {
        const l = 20 + rand() * 26;
        const ic = new THREE.Mesh(new THREE.ConeGeometry(4.2, l, 5), wallMat);
        ic.rotation.x = Math.PI;
        ic.position.set(wallX - side * (wxx * 0.4 - 2) + (j - 1) * 5, g0 + hh * 0.26 - l * 0.4, zz + (j - 1) * 7);
        this.root.add(ic);
      }
    }
    const crownIce = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), wallMat);
    crownIce.scale.set(36, 78, 60);
    crownIce.position.set(wallX + side * 22, heightAt(wallX, botZ) + 150, botZ);
    this.root.add(crownIce);

    // Frozen pool at the base.
    const baseY = Math.max(lm.y - 8, heightAt(botX, botZ) + 1);
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(48 + rand() * 20, 40),
      this.#iceMaterial({ roughness: 0.08, metalness: 0.3, emissive: 0x123c54, emissiveIntensity: 0.3 }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(botX, baseY + 1.2, botZ);
    this.root.add(pool);

    // Icicle fringe where the cascade meets the pool.
    const icicleGeo = new THREE.ConeGeometry(3.2, 24, 5);
    icicleGeo.translate(0, 12, 0);
    const icicles = new THREE.InstancedMesh(icicleGeo, mat, 14);
    icicles.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2;
      const r = 22 + rand() * 36;
      p.set(botX + Math.cos(a) * r, baseY, botZ + Math.sin(a) * r);
      q.identity();
      const sc = 0.6 + rand() * 1.4;
      s.set(sc, sc * (0.7 + rand()), sc);
      m.compose(p, q, s);
      icicles.setMatrixAt(i, m);
    }
    this.root.add(icicles);
    this.#addContactShadow(botX, botZ, 46, baseY);

    this.landmarks.push({
      kind: "iceCascade",
      name: cfg.name,
      x: botX, y: baseY, z: botZ,
      side,
      gate: { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r },
    });
  }

  // Colossal glass arch spanning the canyon: the city's signature gate.
  #landmarkGlassCrown(lm, rand, cfg) {
    const cx = lm.x;
    const z = lm.z;
    const R = 210;
    const floor = Math.max(heightAt(cx, z), lm.y - R);
    const glass = new THREE.MeshStandardMaterial({
      color: 0x1c2a3a,
      emissive: 0x18406a,
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.65,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(R, 13, 10, 44, Math.PI), glass);
    arch.position.set(cx, floor, z);
    this.root.add(arch);
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(R, 3.4, 6, 40, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    trim.position.set(cx, floor, z + 9);
    this.root.add(trim);
    const trim2 = trim.clone();
    trim2.position.set(cx, floor, z - 9);
    trim2.material = new THREE.MeshBasicMaterial({ color: 0xff6ad0, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    this.root.add(trim2);

    // Glass fins rising from the arch crown.
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.24 + i * 0.087);
      const h = 44 + rand() * 42;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(9, h, 13), glass);
      fin.position.set(cx + Math.cos(a) * R, floor + Math.sin(a) * R + h * 0.4, z);
      fin.rotation.z = -Math.cos(a) * 0.3;
      this.root.add(fin);
    }
    // Glass piers at the arch feet.
    for (const side of [-1, 1]) {
      const lx = cx + side * R;
      const baseY = heightAt(lx, z) - 2;
      const top = floor + 32;
      const h = Math.max(20, top - baseY);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(22, h, 26), glass);
      pier.position.set(lx, baseY + h / 2, z);
      this.root.add(pier);
      this.#addContactShadow(lx, z, 34, baseY);
    }

    // Neon crown crystals orbiting the Blood gate ring.
    const shardGeo = new THREE.OctahedronGeometry(1, 0);
    const neonA = new THREE.MeshBasicMaterial({ color: 0xff5cd8, toneMapped: false });
    const neonB = new THREE.MeshBasicMaterial({ color: 0x59dcff, toneMapped: false });
    const cr = Math.max(34, lm.r + 26);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.12;
      const rr = cr + (i % 3) * 7;
      const m = new THREE.Mesh(shardGeo, i % 2 ? neonB : neonA);
      m.position.set(lm.gx + Math.cos(a) * rr, lm.gy + Math.sin(a) * rr, lm.gz);
      m.scale.set(3.4 + (i % 3) * 1.2, 8 + (i % 4) * 2.6, 3.4 + (i % 3) * 1.2);
      m.rotation.z = a + Math.PI / 2;
      this.root.add(m);
    }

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
    // Icicle fringe under the bore.
    for (let i = 0; i < 12; i++) {
      const t = (i + 0.5) / 12;
      const l = 16 + rand() * 34;
      const ic = new THREE.Mesh(new THREE.ConeGeometry(5 + rand() * 4, l, 5), ice);
      ic.rotation.x = Math.PI;
      ic.position.set(cx + (t - 0.5) * R * 1.45, y - R * 0.95 - l * 0.3, z + (rand() - 0.5) * 14);
      this.root.add(ic);
    }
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

    this.landmarks.push({
      kind: "iceBore",
      name: cfg.name,
      x: cx, y, z,
      gate: { x: lm.gx, y: lm.gy, z: lm.gz, r: lm.r },
    });
  }

  // -------------------------------------------------------- arches

  #buildArches() {
    const mat = this.#stoneMaterial(this.palette.rock);
    const darkMat = this.#stoneMaterial(this.palette.darkRock);
    // More arches as difficulty rises, spread evenly down the course.
    const count = 5 + Math.round(this.hazard * 4);
    const v = new THREE.Vector3();
    const lm = this.blood.landmark;
    for (let i = 0; i < count; i++) {
      const z = this.#courseZ((i + 1) / (count + 1));
      if (Math.abs(z - lm.z) < 480) continue;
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
    const flockCount = 9;
    const perFlock = 12;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0.9, -1.7, 0.45, -0.4, 0, 0, -0.7,
      0, 0, 0.9, 0, 0, -0.7, 1.7, 0.45, -0.4,
    ], 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: 0x445062, side: THREE.DoubleSide });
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
          scale: 0.42 + this.rand() * 0.55,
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
  // Driven explicitly from BloodRenderer.update() so the render layer owns
  // frame time and nothing animates from an onBeforeRender side effect.
  update(dt, now, playerPos) {
    const step = THREE.MathUtils.clamp(dt || 0, 0, 0.1);
    this.dt = step;
    this.time += step;
    const t = this.time;
    if (playerPos) this.playerPos.copy(playerPos);
    if (this.waterfallMat) this.waterfallMat.uniforms.uTime.value = t;
    if (this.mistMat) this.mistMat.uniforms.uTime.value = t;
    if (this.updraftMat) this.updraftMat.uniforms.uTime.value = t;
    this.#animateHazards(t);
    if (this._swayShaders) for (const sh of this._swayShaders) sh.uniforms.uTime.value = t;
    this.#animateDebris(step);
    this.#animateBirds();
    this.#animateFlags();
    this.#animateClouds();
    this.#animateBalloons();
    this.#animateWindsocks();
    this.#animatePlumes(step);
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
