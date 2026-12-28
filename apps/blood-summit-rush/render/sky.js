// Alpine / city / glacier atmosphere for the Blood render layer.
//
// Per-map key art is merged from THEME_SKY (theme defaults) with the active
// map's `sky` override block in render/maps.js. Everything is procedural:
// the dome shader paints the gradient, visible sun disc/glow, layered far
// ridge silhouettes and a perspective cloud deck (FBM with sun rim / warm
// underlighting / silver lining). Fog is exponential (FogExp2) tinted per map
// for in-valley aerial perspective; built-in materials pick it up unchanged.
//
// No texture files: everything is painted to a canvas at boot or shaded.
import * as THREE from "../vendor/three.module.js";
import { mapVisual } from "./maps.js";

// Anchor palette kept for anything that imported the old constants.
export const HORIZON = new THREE.Color(0xdfe9f5);
export const ZENITH = new THREE.Color(0x2c6ad4);
export const SUN_DIR = new THREE.Vector3(-0.35, 0.55, 0.75).normalize();
export const DEFAULT_HOUR = 16.4;

// Theme base config; each map in maps.js overrides most of these.
export const THEME_SKY = {
  alpine: {
    dir: [-0.34, 0.21, -0.92],
    horizon: 0xffa763,
    zenith: 0x173a78,
    mid: 0x5f74ad,
    sun: 0xffd6a0,
    fog: 0x8a93b8,
    fogDensity: 0.00022,
    hemiSky: 0x9db8ea,
    hemiGround: 0x4d463c,
    hemiIntensity: 0.7,
    sunIntensity: 3.0,
    fill: 0xa9c6ff,
    fillIntensity: 0.35,
    rimColor: 0xa9c8ff,
    rimIntensity: 0.44,
    cloud: 0xffd9ae,
    cloudShade: 0x4b568c,
    cloudCoverage: 0.5,
    cloudDetail: 0.72,
    cloudOpacity: 0.92,
    cloudAlt: 0.24,
    cloudScale: 2.4,
    cloudSpeed: 0.011,
    haze: 0xffb57c,
    hazeOpacity: 0.28,
    ridgeA: 0x8f86ac,
    ridgeB: 0x565a86,
    glitter: 0xfff3e2,
    exposure: 1.02,
    bloom: 0.48,
    bloomThreshold: 0.96,
    vignette: 0.4,
    grain: 0.034,
    aberr: 0.0005,
    puffOpacity: 0.34,
    shaftOpacity: 0.09,
    snowfall: 0.42,
    playerKey: 1.25,
    dust: [1.0, 0.82, 0.62],
    stars: 0.0,
    neon: 0.0,
  },
  city: {
    // Glassfall dusk: magenta-violet smog under an indigo skyline.
    dir: [0.36, 0.15, -0.92],
    horizon: 0xff6f92,
    zenith: 0x130f36,
    mid: 0x5a2a7a,
    sun: 0xffa6bc,
    fog: 0x5b3a7c,
    fogDensity: 0.00028,
    hemiSky: 0x7d6ad2,
    hemiGround: 0x261d3a,
    hemiIntensity: 0.82,
    sunIntensity: 2.25,
    fill: 0xd0a8ff,
    fillIntensity: 0.46,
    rimColor: 0x8fa4ff,
    rimIntensity: 0.4,
    cloud: 0xf2a2da,
    cloudShade: 0x38296a,
    cloudCoverage: 0.56,
    cloudDetail: 0.82,
    cloudOpacity: 0.92,
    cloudAlt: 0.22,
    cloudScale: 2.3,
    cloudSpeed: 0.014,
    haze: 0xff8ea8,
    hazeOpacity: 0.3,
    ridgeA: 0x6d4c8e,
    ridgeB: 0x3b2c63,
    glitter: 0xffe1f2,
    exposure: 1.05,
    bloom: 0.6,
    bloomThreshold: 0.9,
    vignette: 0.5,
    grain: 0.04,
    aberr: 0.00065,
    puffOpacity: 0.36,
    shaftOpacity: 0.075,
    snowfall: 0.25,
    playerKey: 1.36,
    dust: [1.0, 0.72, 0.88],
    stars: 0.35,
    neon: 1.0,
  },
  glacier: {
    // Deep blue polar: cobalt zenith, pale low sun, cold bright horizon.
    dir: [-0.5, 0.18, -0.85],
    horizon: 0xc2e8ff,
    zenith: 0x08265f,
    mid: 0x2c6eae,
    sun: 0xfff3d8,
    fog: 0x6b9ed2,
    fogDensity: 0.00023,
    hemiSky: 0x9bd0ff,
    hemiGround: 0x203a58,
    hemiIntensity: 0.7,
    sunIntensity: 3.2,
    fill: 0x8fd0ff,
    fillIntensity: 0.42,
    rimColor: 0x9fdcff,
    rimIntensity: 0.48,
    cloud: 0xf3fcff,
    cloudShade: 0x3d6fa8,
    cloudCoverage: 0.46,
    cloudDetail: 0.74,
    cloudOpacity: 0.9,
    cloudAlt: 0.24,
    cloudScale: 2.6,
    cloudSpeed: 0.012,
    haze: 0xc9ebff,
    hazeOpacity: 0.24,
    ridgeA: 0x86b2d4,
    ridgeB: 0x456f9c,
    glitter: 0xffffff,
    exposure: 0.99,
    bloom: 0.52,
    bloomThreshold: 0.95,
    vignette: 0.42,
    grain: 0.03,
    aberr: 0.00045,
    puffOpacity: 0.36,
    shaftOpacity: 0.09,
    snowfall: 0.45,
    playerKey: 1.14,
    dust: [0.84, 0.95, 1.0],
    stars: 0.28,
    neon: 0.0,
  },
};

function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(size, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  paint(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Sun glow: hot core fading through warm into nothing.
function flareTexture() {
  return canvasTexture(256, (ctx, size) => {
    const c = size / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, "rgba(255,252,240,1)");
    g.addColorStop(0.055, "rgba(255,244,214,0.96)");
    g.addColorStop(0.14, "rgba(255,216,164,0.5)");
    g.addColorStop(0.36, "rgba(255,180,112,0.17)");
    g.addColorStop(1, "rgba(255,150,80,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });
}

// Long soft crepuscular fan: one additive sprite gives shafts in 1 draw call.
function shaftTexture() {
  return canvasTexture(256, (ctx, size) => {
    const rand = mulberry32(29);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 11; i++) {
      const x = size * (0.36 + rand() * 0.28);
      const w = size * (0.012 + rand() * 0.03);
      const lean = (rand() - 0.5) * size * 0.9;
      const g = ctx.createLinearGradient(x, size * 0.1, x + lean, size);
      g.addColorStop(0, "rgba(255,255,255,0.36)");
      g.addColorStop(0.55, "rgba(255,255,255,0.12)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, size * 0.12);
      ctx.lineTo(x + w, size * 0.12);
      ctx.lineTo(x + lean + w * 3.4, size);
      ctx.lineTo(x + lean - w * 3.0, size);
      ctx.closePath();
      ctx.fill();
    }
  });
}

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DOME_FRAG = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uHaze;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShade;
  uniform vec3 uCloudGlow;
  uniform vec3 uRidgeA;
  uniform vec3 uRidgeB;
  uniform float uWarmth;
  uniform float uCity;
  uniform float uNeon;
  uniform float uHazeOpacity;
  uniform float uCloudCoverage;
  uniform float uCloudDetail;
  uniform float uCloudOpacity;
  uniform float uCloudAlt;
  uniform float uCloudScale;
  uniform float uCloudSpeed;
  uniform float uTime;
  uniform float uRidgeSeed;
  uniform float uStars;
  varying vec3 vDir;

  float dhash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float dnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(dhash(i), dhash(i + vec2(1.0, 0.0)), u.x),
      mix(dhash(i + vec2(0.0, 1.0)), dhash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float dfbm4(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * dnoise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      a *= 0.5;
    }
    return v;
  }
  float dfbm3(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * dnoise(p);
      p = p * 2.07 + vec2(11.3, 5.7);
      a *= 0.5;
    }
    return v;
  }
  float ridgeProfile(float az, float seed) {
    float a = 1.0 - abs(sin(az * 2.0 + seed));
    float b = 1.0 - abs(sin(az * 5.0 + seed * 1.7 + 1.2));
    float c = 1.0 - abs(sin(az * 11.0 + seed * 0.6 + 2.3));
    return a * 0.56 + b * 0.29 + c * 0.15;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, 0.0, 1.0);
    float sunDot = max(dot(dir, uSunDir), 0.0);

    // Three-stop sky gradient with horizon haze band.
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.3, h));
    col = mix(col, uZenith, smoothstep(0.2, 0.92, h));
    float band = exp(-abs(dir.y) * 11.0);
    col = mix(col, uHaze, band * uHazeOpacity);

    // Broad sun scatter + visible sun disc.
    col += uSunColor * pow(sunDot, 3.0) * 0.1 * (0.7 + uWarmth * 0.5);
    col += uSunColor * pow(sunDot, 22.0) * 0.36;
    col += uSunColor * pow(sunDot, 180.0) * 0.55;
    float disc = smoothstep(0.99955, 0.9998, dot(dir, uSunDir));
    col += uSunColor * disc * 4.5;

    // Dusk counter-glow opposite the sun.
    float opp = max(dot(dir, -uSunDir), 0.0);
    col += vec3(0.45, 0.18, 0.26) * pow(opp, 4.0) * uWarmth * 0.3 * smoothstep(-0.1, 0.25, dir.y);

    // Night/blue-hour stars high in the dome (Glassfall, Glacier).
    if (uStars > 0.001 && dir.y > 0.18) {
      vec2 sp = dir.xz / (dir.y + 0.35) * 46.0;
      float st = dhash(floor(sp));
      float tw = 0.55 + 0.45 * sin(uTime * 1.7 + st * 40.0);
      float star = smoothstep(0.994, 1.0, st) * tw * smoothstep(0.18, 0.5, dir.y);
      col += vec3(0.85, 0.9, 1.0) * star * uStars * 1.4;
    }

    // City horizon neon wash.
    if (uCity > 0.5) {
      float low = exp(-max(dir.y, 0.0) * 7.0);
      col += vec3(1.0, 0.38, 0.5) * low * 0.08 * (0.6 + uNeon * 0.5);
      col += vec3(0.78, 0.28, 0.95) * low * 0.1 * uNeon * smoothstep(-0.3, 0.5, dir.x);
      // thin violet smog bands catching the city glow
      float smog = dfbm3(vec2(dir.x * 3.2, dir.y * 16.0 + uTime * 0.01));
      col += vec3(0.85, 0.35, 0.75) * smoothstep(0.5, 0.9, smog) * low * 0.06 * uNeon;
    }

    float az = atan(dir.x, -dir.z);
    // --- far ridge silhouette (behind the cloud deck) ----------------------
    float hFar = 0.018 + 0.085 * ridgeProfile(az, uRidgeSeed * 1.31 + 0.6);
    if (dir.y < hFar) {
      float rim = smoothstep(hFar - 0.022, hFar, dir.y);
      vec3 rc = mix(uRidgeA, uRidgeA * 1.18 + uSunColor * 0.1, rim * 0.65);
      col = mix(col, rc, 0.9);
    }

    // --- perspective cloud deck at ridge height ----------------------------
    if (dir.y > 0.005) {
      float dy = max(dir.y, 0.0);
      vec2 cuv = dir.xz / (dy + uCloudAlt) * uCloudScale;
      vec2 wind = vec2(uTime * uCloudSpeed, uTime * uCloudSpeed * 0.42);
      float n = dfbm4(cuv + wind);
      float n2 = dfbm3(cuv * 2.35 + vec2(3.7, 9.1) - wind * 0.45);
      float raw = n * 0.78 + n2 * 0.22;
      float thresh = 0.78 - uCloudCoverage * 0.55;
      float soft = 0.2 + 0.06 * (1.0 - uCloudDetail);
      float dens = smoothstep(thresh, thresh + soft, raw);
      float fade = smoothstep(0.008, 0.12, dy);
      vec2 sunOff = normalize(uSunDir.xz + vec2(1e-4)) * 0.2 * uCloudScale;
      float nS = dfbm3(cuv + sunOff + wind);
      float lit = clamp((raw - nS) * 2.4 + 0.5, 0.0, 1.0);
      vec3 ccol = mix(uCloudShade, uCloudLit, lit);
      float low = 1.0 - smoothstep(0.05, 0.32, dy);
      float toward = pow(max(dot(dir, uSunDir), 0.0), 3.0);
      ccol += uCloudGlow * low * 0.26 * (0.35 + toward);
      ccol += uCloudGlow * pow(max(dot(dir, uSunDir), 0.0), 9.0) * 0.45;
      float edge = smoothstep(thresh, thresh + 0.07, raw) * (1.0 - smoothstep(thresh + 0.07, thresh + soft + 0.05, raw));
      ccol += uCloudGlow * edge * (0.16 + pow(max(dot(dir, uSunDir), 0.0), 3.0) * 0.55);
      col = mix(col, ccol, clamp(dens * fade * uCloudOpacity, 0.0, 1.0));
      // sun disc/halo blooms through thin cloud edges
      col += uSunColor * disc * (1.0 - dens * uCloudOpacity) * 2.2;
      col += uSunColor * pow(sunDot, 22.0) * (1.0 - dens * 0.75) * 0.3;
    }

    // --- near ridge silhouette (in front of cloud bases) -------------------
    float hNear = 0.006 + 0.05 * ridgeProfile(az, uRidgeSeed * 2.17 + 3.4);
    if (dir.y < hNear) {
      float rim = smoothstep(hNear - 0.014, hNear, dir.y);
      vec3 rc = mix(uRidgeB, uRidgeB * 1.25 + uSunColor * 0.06, rim * 0.5);
      col = mix(col, rc, 0.94);
    }

    // Below the horizon: muted far-valley haze toward the near-ridge tone
    // (never a saturated sky-colour slab when looking past the terrain edge).
    if (dir.y < 0.0) {
      vec3 below = mix(uHaze, uRidgeB, 0.62) * 0.74;
      col = mix(below, col, smoothstep(-0.32, 0.0, dir.y));
    }
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

function createDome(p) {
  const geo = new THREE.SphereGeometry(6800, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uHorizon: { value: p.horizon.clone() },
      uZenith: { value: p.zenith.clone() },
      uMid: { value: p.mid.clone() },
      uSunDir: { value: p.dir.clone() },
      uSunColor: { value: p.sunColor.clone() },
      uHaze: { value: p.hazeColor.clone() },
      uCloudLit: { value: p.cloudColor.clone() },
      uCloudShade: { value: p.cloudShade.clone() },
      uCloudGlow: { value: p.cloudGlow.clone() },
      uRidgeA: { value: p.ridgeA.clone() },
      uRidgeB: { value: p.ridgeB.clone() },
      uWarmth: { value: p.warmth },
      uCity: { value: p.theme === "city" ? 1 : 0 },
      uNeon: { value: p.neon },
      uHazeOpacity: { value: p.hazeOpacity },
      uCloudCoverage: { value: p.cloudCoverage },
      uCloudDetail: { value: p.cloudDetail },
      uCloudOpacity: { value: p.cloudOpacity },
      uCloudAlt: { value: p.cloudAlt },
      uCloudScale: { value: p.cloudScale },
      uCloudSpeed: { value: p.cloudSpeed },
      uTime: { value: 0 },
      uRidgeSeed: { value: (p.seed % 97) * 0.137 + 1.1 },
      uStars: { value: p.stars },
    },
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  dome.renderOrder = 10;
  return dome;
}

// One Points draw call for soft mist / cloud wisps hugging the ridge flanks.
function createPuffField(p, terrain, seed) {
  const count = 20;
  const rand = mulberry32(31 + seed);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count);
  const zStart = 240;
  const zEnd = terrain.finishZ - 1200;
  for (let i = 0; i < count; i++) {
    const z = zStart - (i / (count - 1)) * (zStart - zEnd) + (rand() - 0.5) * 260;
    const side = i % 2 === 0 ? -1 : 1;
    const cx = terrain.centerX ? terrain.centerX(z) : 0;
    const off = 300 + rand() * 520;
    const x = cx + side * off;
    const h = terrain.heightAt ? terrain.heightAt(x, z) : 1200;
    positions[i * 3] = x;
    positions[i * 3 + 1] = h + 28 + rand() * 90;
    positions[i * 3 + 2] = z;
    sizes[i] = 150 + rand() * 240;
    seeds[i] = rand() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: p.cloudColor.clone() },
      uOpacity: { value: p.puffOpacity },
      uScale: { value: 700 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aSeed;
      uniform float uTime;
      uniform float uScale;
      varying float vFade;
      void main() {
        vec3 pos = position;
        pos.x += sin(uTime * 0.06 + aSeed) * 28.0;
        pos.z += cos(uTime * 0.05 + aSeed * 1.3) * 18.0;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        float d = max(-mv.z, 1.0);
        gl_PointSize = clamp(aSize * uScale / d, 0.0, 620.0);
        vFade = smoothstep(120.0, 420.0, d) * (1.0 - smoothstep(3200.0, 5200.0, d));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying float vFade;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q);
        float a = smoothstep(0.5, 0.06, d);
        a *= a;
        // slightly lumpy wisp texture so puffs do not read as discs
        float l = 0.78 + 0.22 * sin(q.x * 14.0 + uTime * 0.2) * sin(q.y * 11.0 - uTime * 0.13);
        gl_FragColor = vec4(uColor, a * l * uOpacity * vFade);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

function createSnowGlitter(p, terrain, seed) {
  const count = 1100;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const rand = mulberry32(19 + seed);
  let i = 0;
  let guard = 0;
  const zTop = 340;
  const zBot = terrain.finishZ - 500;
  while (i < count && guard < count * 24) {
    guard++;
    const z = zTop - rand() * (zTop - zBot);
    const x = terrain.centerX(z) + (rand() * 2 - 1) * 900;
    const h = terrain.heightAt(x, z);
    if (h < 720) continue; // sparkle on snowy slopes / high valley
    positions[i * 3] = x;
    positions[i * 3 + 1] = h + 4 + rand() * 130;
    positions[i * 3 + 2] = z;
    phases[i] = rand() * Math.PI * 2;
    sizes[i] = 0.9 + rand() * 2.2;
    i++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, i * 3), 3));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phases.subarray(0, i), 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes.subarray(0, i), 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: p.glitterColor.clone() },
      uScale: { value: 420 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uScale;
      varying float vTwinkle;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float tw = 0.5 + 0.5 * sin(uTime * 2.4 + aPhase);
        vTwinkle = 0.25 + tw * 0.75;
        gl_PointSize = min(aSize * (uScale / max(-mv.z, 1.0)) * vTwinkle, 8.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vTwinkle;
        gl_FragColor = vec4(uColor, a * 0.8);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

function createSunFlare(p) {
  const group = new THREE.Group();
  const tex = flareTexture();
  const haloMat = new THREE.SpriteMaterial({
    map: tex,
    color: p.sunColor,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.copy(p.dir).multiplyScalar(5200);
  halo.scale.setScalar(1750);
  halo.renderOrder = 5;
  group.add(halo);
  return { group, halo, core: halo };
}

// Volumetric-ish sun shafts as ONE additive sprite (1 draw call).
function createSunShafts(p) {
  const group = new THREE.Group();
  const tex = shaftTexture();
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color: p.sunColor,
    transparent: true,
    opacity: p.shaftOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const sp = new THREE.Sprite(mat);
  sp.position.copy(p.dir).multiplyScalar(4700);
  sp.scale.set(3600, 3200, 1);
  sp.material.rotation = 0.12;
  sp.renderOrder = 4;
  group.add(sp);
  return { group, mat, sprites: [sp] };
}

function createHazeBand(p) {
  const geo = new THREE.CylinderGeometry(6400, 6400, 1500, 48, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
    uniforms: {
      uColor: { value: p.hazeColor.clone() },
      uOpacity: { value: p.hazeOpacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float band = smoothstep(0.0, 0.45, vUv.y) * (1.0 - smoothstep(0.5, 1.0, vUv.y));
        gl_FragColor = vec4(uColor, band * uOpacity);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 700;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Build the theme sky, lights and atmosphere.
 *
 * @param {THREE.Scene} scene
 * @param {object} [options]
 * @param {"alpine"|"city"|"glacier"} [options.theme]
 * @param {{mapId?:number, heightAt:Function, centerX:Function, finishZ:number, seed:number}} [options.terrain]
 * @param {number} [options.seed]
 * @param {number} [options.mapId]
 */
export function createSky(scene, options = {}) {
  const theme = options.theme === "city" || options.theme === "glacier" ? options.theme : "alpine";
  const seed = Number.isFinite(options.seed) ? options.seed : 7;
  const terrain = options.terrain || null;
  const mapId = Number.isFinite(options.mapId) ? options.mapId : terrain?.mapId;
  const visual = Number.isFinite(mapId) ? mapVisual(mapId) : null;
  const cfg = { ...THEME_SKY[theme], ...(visual?.sky || {}) };
  const p = {
    theme,
    mapId: Number.isFinite(mapId) ? mapId : -1,
    seed,
    dir: new THREE.Vector3(cfg.dir[0], cfg.dir[1], cfg.dir[2]).normalize(),
    horizon: new THREE.Color(cfg.horizon),
    zenith: new THREE.Color(cfg.zenith),
    mid: new THREE.Color(cfg.mid),
    sunColor: new THREE.Color(cfg.sun),
    fog: new THREE.Color(cfg.fog),
    fogDensity: cfg.fogDensity ?? 0.00022,
    hemiSky: new THREE.Color(cfg.hemiSky),
    hemiGround: new THREE.Color(cfg.hemiGround),
    hemiIntensity: cfg.hemiIntensity,
    sunIntensity: cfg.sunIntensity,
    fillColor: new THREE.Color(cfg.fill),
    fillIntensity: cfg.fillIntensity,
    rimColor: new THREE.Color(cfg.rimColor ?? 0x9fc6ff),
    rimIntensity: cfg.rimIntensity ?? 0.4,
    cloudColor: new THREE.Color(cfg.cloud),
    cloudShade: new THREE.Color(cfg.cloudShade),
    cloudGlow: new THREE.Color(cfg.sun),
    hazeColor: new THREE.Color(cfg.haze),
    hazeOpacity: cfg.hazeOpacity ?? 0.28,
    ridgeA: new THREE.Color(cfg.ridgeA),
    ridgeB: new THREE.Color(cfg.ridgeB),
    glitterColor: new THREE.Color(cfg.glitter),
    cloudCoverage: cfg.cloudCoverage,
    cloudDetail: cfg.cloudDetail,
    cloudOpacity: cfg.cloudOpacity,
    cloudAlt: cfg.cloudAlt,
    cloudScale: cfg.cloudScale,
    cloudSpeed: cfg.cloudSpeed,
    puffOpacity: cfg.puffOpacity,
    shaftOpacity: cfg.shaftOpacity,
    snowfall: cfg.snowfall,
    stars: cfg.stars ?? 0,
    neon: cfg.neon ?? 0,
    warmth: theme === "glacier" ? 0.3 : theme === "city" ? 0.95 : 0.85,
  };

  const dome = createDome(p);
  scene.add(dome);

  // Height-aware-feeling exponential fog; every built-in material picks it up.
  scene.fog = new THREE.FogExp2(p.fog.getHex(), p.fogDensity);

  const hemi = new THREE.HemisphereLight(p.hemiSky, p.hemiGround, p.hemiIntensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(p.sunColor, p.sunIntensity);
  sun.position.copy(p.dir).multiplyScalar(1000);
  scene.add(sun);

  const fill = new THREE.DirectionalLight(p.fillColor, p.fillIntensity);
  fill.position.set(-p.dir.x * 500, 280, -p.dir.z * 400);
  scene.add(fill);

  // Cool rim from the opposite side keeps models readable against the key light.
  const rim = new THREE.DirectionalLight(p.rimColor, p.rimIntensity);
  rim.position.set(-p.dir.x * 700, 520, -p.dir.z * 700 + 300);
  scene.add(rim);

  const puffs = terrain ? createPuffField(p, terrain, seed) : new THREE.Points();
  scene.add(puffs);

  const glitter = terrain ? createSnowGlitter(p, terrain, seed) : new THREE.Points();
  scene.add(glitter);

  const flare = createSunFlare(p);
  scene.add(flare.group);

  const shafts = createSunShafts(p);
  scene.add(shafts.group);

  const haze = createHazeBand(p);
  scene.add(haze);

  let elapsed = 0;
  const clouds = [];

  // Sky elements that model infinite-distance features follow the camera so
  // the sun stays on the sun direction and the haze/dome never slide past the
  // horizon as the pilot descends the long valley.
  const _camPos = new THREE.Vector3();
  const haloBase = flare.halo.position.clone();
  const shaftBase = shafts.sprites[0].position.clone();
  const _size = new THREE.Vector2();
  function follow(camera) {
    _camPos.copy(camera.position);
    dome.position.copy(_camPos);
    flare.halo.position.copy(_camPos).add(haloBase);
    shafts.sprites[0].position.copy(_camPos).add(shaftBase);
    haze.position.set(_camPos.x, _camPos.y + 80, _camPos.z);
  }

  return {
    theme,
    mapId: p.mapId,
    dome,
    sun,
    hemi,
    fill,
    rim,
    clouds,
    puffs,
    glitter,
    flare: flare.group,
    shafts: shafts.group,
    haze,
    palette: p,
    tone: cfg,
    follow,
    update(dt = 0.016, camera = null) {
      elapsed += Math.min(Math.max(dt, 0), 1) * (dt > 0.1 ? 0.1 / dt : 1);
      if (camera) {
        follow(camera);
        // Approximate world-metres -> pixels for point sprites at current FOV.
        if (typeof window !== "undefined") {
          _size.set(window.innerWidth || 1280, window.innerHeight || 720);
          const proj = camera.projectionMatrix?.elements?.[5] ?? 1.7;
          const scale = Math.max(240, _size.y * 0.5 * proj);
          if (puffs.material?.uniforms?.uScale) puffs.material.uniforms.uScale.value = scale;
          if (glitter.material?.uniforms?.uScale) glitter.material.uniforms.uScale.value = scale * 0.72;
        }
      }
      dome.material.uniforms.uTime.value = elapsed;
      if (puffs.material?.uniforms?.uTime) puffs.material.uniforms.uTime.value = elapsed;
      if (glitter.material?.uniforms?.uTime) glitter.material.uniforms.uTime.value = elapsed;
      const pulse = 0.86 + Math.sin(elapsed * 0.35) * 0.14;
      shafts.mat.opacity = cfg.shaftOpacity * pulse;
      shafts.sprites[0].material.rotation = 0.12 + Math.sin(elapsed * 0.08) * 0.08;
      flare.halo.scale.setScalar(1750 + Math.sin(elapsed * 0.5) * 60);
    },
    dispose() {
      const objs = [dome, hemi, sun, fill, rim, puffs, glitter, flare.group, shafts.group, haze];
      for (const obj of objs) {
        scene.remove(obj);
        obj.traverse?.((o) => {
          o.geometry?.dispose();
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          for (const m of mats) {
            m.map?.dispose?.();
            m.dispose?.();
          }
        });
      }
      scene.fog = null;
    },
  };
}
