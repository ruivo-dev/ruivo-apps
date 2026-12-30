// Alpine / city / glacier atmosphere for the Blood render layer.
//
// Per-map key art is merged from THEME_SKY (theme defaults) with the active
// map's `sky` override block in render/maps.js. Everything is procedural:
// the dome shader paints the gradient, visible sun disc/glow, layered far
// ridge silhouettes and a perspective cloud deck (FBM with sun rim / warm
// underlighting / silver lining). Per-map `effect` fields switch on extra
// atmosphere: animated aurora curtains, sweeping searchlights and skyline
// lights, storm cloud streaks with gentle sheet lightning, drifting dust /
// mist veils, cirrus streaks, sun halos/shimmers, god rays and floating
// sparkles. All feature layers sit low near the horizon so they read inside
// the valley sky slot, follow the camera like the dome, and share the same
// lightweight noise helpers with no extra full-screen passes.
// Fog is exponential (FogExp2) tinted per map for in-valley aerial
// perspective; built-in materials pick it up unchanged.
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
    effect: "godrays",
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
    effect: "city",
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
    effect: "aurora",
  },
};

// Extra per-map atmosphere controls layered on top of the palette. Maps in
// render/maps.js set these inside their `sky` block; anything omitted falls
// back here. Colours stay as hex here and become THREE.Color in buildFx().
const FX_DEFAULTS = {
  effect: "",
  cirrus: 0,
  cirrusColor: 0xffffff,
  cirrusSpeed: 0.05,
  cirrusThresh: 0.5,
  halo: 0,
  haloColor: 0xffffff,
  sparkle: 0,
  sparkleColor: 0xffffff,
  godRays: 0,
  shaftScale: 1,
  shaftDrop: 80,
  dust: 0,
  dustColor: 0xffb26a,
  dustOpacity: 0.42,
  mist: 0,
  mistColor: 0xd6e89a,
  mistOpacity: 0.42,
  sunPatches: 0,
  sunShimmer: 0,
  storm: 0,
  stormStreaks: 0.85,
  lightning: 0.55,
  cityWarm: 0xff9c5c,
  cityGlow: 1,
  beamOpacity: 0,
  beamColor: 0xa6ecff,
  beamColorB: 0xff7ad0,
  skylineLights: 0,
  aurora: 0,
  auroraLow: 0x3ad88f,
  auroraMid: 0x53e6b4,
  auroraHigh: 0x9a6bff,
  auroraTeal: 0x3fd2ff,
  polarGlow: 0,
};

function buildFx(cfg, theme) {
  const fx = { ...FX_DEFAULTS };
  for (const key of Object.keys(FX_DEFAULTS)) {
    if (cfg[key] !== undefined) fx[key] = cfg[key];
  }
  if (!fx.effect) fx.effect = theme === "city" ? "city" : theme === "glacier" ? "aurora" : "godrays";
  // Preset switches: the `effect` name enables its signature layer unless the
  // map supplied explicit numeric strengths.
  if (fx.effect === "dust" && !(cfg.dust > 0)) fx.dust = 1;
  if (fx.effect === "mist" && !(cfg.mist > 0)) fx.mist = 1;
  if (fx.effect === "storm" && !(cfg.storm > 0)) fx.storm = 1;
  if (fx.effect === "aurora" && !(cfg.aurora > 0)) fx.aurora = 1;
  if (fx.effect === "godrays" && !(cfg.godRays > 0)) fx.godRays = 1;
  if (fx.effect === "city") {
    if (!(cfg.skylineLights > 0)) fx.skylineLights = 0.85;
    if (!(cfg.beamOpacity > 0)) fx.beamOpacity = 0.4;
  }
  if (fx.effect === "cirrus" && !(cfg.cirrus > 0)) fx.cirrus = 0.9;
  for (const key of ["cirrusColor", "haloColor", "sparkleColor", "dustColor", "mistColor", "cityWarm", "beamColor", "beamColorB", "auroraLow", "auroraMid", "auroraHigh", "auroraTeal"]) {
    fx[key] = new THREE.Color(fx[key]);
  }
  return fx;
}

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

// Crepuscular fan: rays start just above the sprite centre (the sun) and
// streak down into the valley sky slot, so one additive sprite gives readable
// god rays without a full-screen pass.
function shaftTexture() {
  return canvasTexture(256, (ctx, size) => {
    const rand = mulberry32(29);
    ctx.globalCompositeOperation = "lighter";
    const top = size * 0.40;
    for (let i = 0; i < 14; i++) {
      const x = size * (0.4 + rand() * 0.2);
      const w = size * (0.009 + rand() * 0.024);
      const lean = (rand() - 0.46) * size * 0.95;
      const g = ctx.createLinearGradient(x, top, x + lean, size);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.07, "rgba(255,255,255,0.58)");
      g.addColorStop(0.34, "rgba(255,255,255,0.36)");
      g.addColorStop(0.72, "rgba(255,255,255,0.1)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x + w, top);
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
  uniform vec3 uCirrusColor;
  uniform vec3 uFxColor;
  uniform vec3 uHaloColor;
  uniform vec3 uCityWarm;
  uniform vec3 uFlashDir;
  uniform float uCirrus;
  uniform float uCirrusSpeed;
  uniform float uCirrusThresh;
  uniform float uStorm;
  uniform float uStormStreaks;
  uniform float uFlash;
  uniform float uDust;
  uniform float uMist;
  uniform float uFxOpacity;
  uniform float uSunShimmer;
  uniform float uSunPatches;
  uniform float uHalo;
  uniform float uCityGlow;
  uniform float uPolarGlow;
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
  float dfbm2(vec2 p) {
    return 0.58 * dnoise(p) + 0.30 * dnoise(p * 2.03 + vec2(17.1, 9.2));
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

    // Sun halo / cold glare ring (Needle, Peak, Glacier, Redhorn).
    if (uHalo > 0.001) {
      float ring = exp(-pow((sunDot - 0.955) / 0.016, 2.0));
      float ringWide = exp(-pow((sunDot - 0.905) / 0.055, 2.0));
      col += uHaloColor * (ring * 0.42 + ringWide * 0.12 + pow(sunDot, 44.0) * 0.26) * uHalo;
    }
    // Low polar sun glow hugging the horizon (Glacier).
    if (uPolarGlow > 0.001) {
      float pband = exp(-max(dir.y, 0.0) * 10.0);
      vec2 ph = normalize(uSunDir.xz + vec2(1e-4));
      vec2 dh = normalize(dir.xz + vec2(1e-4));
      float pside = pow(max(dot(dh, ph), 0.0), 2.0);
      col += vec3(1.0, 0.72, 0.8) * pband * (0.22 + 0.78 * pside) * 0.30 * uPolarGlow;
    }
    // Heat shimmer wobble around the sun (Redhorn).
    if (uSunShimmer > 0.001) {
      float shim = sin(uTime * 2.2 + dir.x * 90.0 + sin(dir.y * 65.0 + uTime * 1.6) * 2.0);
      col += uSunColor * pow(sunDot, 10.0) * 0.16 * uSunShimmer * (0.6 + 0.4 * shim);
    }

    // Wind-swept high cirrus streaks kept low for the valley slot.
    if (uCirrus > 0.001) {
      vec2 cq = vec2(dir.x * 2.1 + uTime * uCirrusSpeed * 0.55, dir.y * 12.5 - uTime * uCirrusSpeed * 0.16);
      float c1 = dfbm2(cq);
      float c2 = dnoise(vec2(dir.x * 5.4 - uTime * uCirrusSpeed * 0.35 + 2.7, dir.y * 30.0 + 5.1));
      float cstreak = smoothstep(uCirrusThresh, uCirrusThresh + 0.34, c1 * 0.74 + c2 * 0.26);
      float cmask = smoothstep(0.012, 0.055, dir.y) * (1.0 - smoothstep(0.15, 0.4, dir.y));
      float clit = 0.55 + 0.75 * pow(sunDot, 2.0);
      col = mix(col, uCirrusColor, cstreak * cmask * uCirrus * 0.55);
      col += uCirrusColor * cstreak * cmask * clit * 0.18 * uCirrus;
    }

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
      float hz = exp(-max(dir.y, 0.0) * 12.0);
      float smog = dfbm3(vec2(dir.x * 3.2, dir.y * 16.0 + uTime * 0.01));
      // deeper violet-orange horizon: warm ember band under violet smog
      col = mix(col, uCityWarm, hz * 0.58 * uCityGlow * (0.65 + 0.35 * smog));
      col += vec3(1.0, 0.45, 0.22) * hz * 0.16 * uCityGlow;
      col += vec3(0.52, 0.24, 0.9) * smoothstep(0.015, 0.22, dir.y) * (1.0 - smoothstep(0.22, 0.5, dir.y)) * 0.16 * uCityGlow;
      col += vec3(1.0, 0.38, 0.5) * low * 0.08 * (0.6 + uNeon * 0.5);
      col += vec3(0.78, 0.28, 0.95) * low * 0.1 * uNeon * smoothstep(-0.3, 0.5, dir.x);
      col += vec3(0.85, 0.35, 0.75) * smoothstep(0.5, 0.9, smog) * low * 0.07 * uNeon;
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
      // wind-swept storm streaks + gentle sheet-lightning glow inside clouds
      if (uStorm > 0.001) {
        float st = dfbm2(vec2(dir.x * 1.45 + uTime * 0.11, dir.y * 24.0 + sin(dir.x * 2.0 + uTime * 0.18) * 0.6));
        float streak = smoothstep(0.5, 0.8, st) * dens * fade;
        col = mix(col, mix(uCloudShade, uCloudLit, 0.38) * 1.05, streak * 0.42 * uStormStreaks);
        float fl = uFlash * smoothstep(0.012, 0.11, dir.y);
        float fd = max(dot(dir, uFlashDir), 0.0);
        float glow = pow(fd, 28.0) * 1.4 + pow(fd, 5.0) * 0.28;
        col += vec3(0.74, 0.84, 1.0) * fl * glow * (0.35 + dens * 0.95 + 0.25 * streak);
      }
      // drifting smog / neon cloud undersides (Glassfall)
      if (uCity > 0.5) {
        float under = smoothstep(0.0, 0.12, dy) * (1.0 - smoothstep(0.14, 0.34, dy));
        float smogC = dfbm2(vec2(dir.x * 2.2 + uTime * 0.022, dir.y * 10.0 - uTime * 0.014));
        float m = smoothstep(0.36, 0.86, smogC) * under * dens * fade;
        col += vec3(1.0, 0.47, 0.46) * m * 0.78 * uCityGlow;
        col += vec3(0.72, 0.38, 1.0) * smoothstep(0.55, 0.9, smogC) * under * dens * fade * 0.4 * uNeon;
      }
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

    // --- drifting warm dust veils across the valley (Redhorn) --------------
    if (uDust > 0.001) {
      float dy = max(dir.y, 0.0);
      float dband = smoothstep(0.0, 0.045, dy) * (1.0 - smoothstep(0.115, 0.27, dy));
      float dn = dfbm2(vec2(dir.x * 3.1 + uTime * 0.075, dir.y * 11.0 - uTime * 0.022));
      float dn2 = dnoise(vec2(dir.x * 7.0 - uTime * 0.11 + 4.3, dir.y * 24.0 + 1.8));
      float veil = smoothstep(0.4, 0.82, dn * 0.78 + dn2 * 0.22) * dband;
      col = mix(col, uFxColor, veil * uFxOpacity * 0.62);
      col += uFxColor * veil * (0.16 + 0.5 * pow(sunDot, 2.0));
    }

    // --- green-gold mist bands / low cloud wisps between ridges (Hollow) ---
    if (uMist > 0.001) {
      float dy = max(dir.y, 0.0);
      float mband = smoothstep(0.0, 0.04, dy) * (1.0 - smoothstep(0.10, 0.24, dy));
      float mn = dfbm2(vec2(dir.x * 2.7 + uTime * 0.045, dir.y * 13.0 + uTime * 0.02));
      float mn2 = sin(dir.y * 46.0 - uTime * 0.12 + dir.x * 5.0) * 0.5 + 0.5;
      float mist = smoothstep(0.38, 0.8, mn * 0.8 + mn2 * 0.2) * mband;
      col = mix(col, uFxColor, mist * uFxOpacity * 0.55);
      col += uFxColor * mist * (0.18 + 0.45 * pow(sunDot, 2.0));
      float sunPatch = smoothstep(0.52, 0.86, dnoise(vec2(dir.x * 1.9 - uTime * 0.03, dir.y * 6.0 + 3.0)));
      col += uSunColor * sunPatch * mband * 0.12 * uSunPatches;
    }

    // --- city ember horizon wash over ridge bases / cloud undersides --------
    if (uCity > 0.5) {
      float chz = exp(-max(dir.y, 0.0) * 8.0) * smoothstep(-0.015, 0.02, dir.y);
      col = mix(col, uCityWarm, chz * 0.3 * uCityGlow);
      col += vec3(0.52, 0.22, 0.86) * smoothstep(0.055, 0.2, dir.y) * (1.0 - smoothstep(0.2, 0.48, dir.y)) * 0.15 * uCityGlow;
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

function createDome(p, fx) {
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
      uCirrusColor: { value: fx.cirrusColor.clone() },
      uFxColor: { value: (fx.dust > 0.001 ? fx.dustColor : fx.mistColor).clone() },
      uHaloColor: { value: fx.haloColor.clone() },
      uCityWarm: { value: fx.cityWarm.clone() },
      uFlashDir: { value: new THREE.Vector3(0.0, 0.22, -0.975).normalize() },
      uCirrus: { value: fx.cirrus },
      uCirrusSpeed: { value: fx.cirrusSpeed },
      uCirrusThresh: { value: fx.cirrusThresh },
      uStorm: { value: fx.storm },
      uStormStreaks: { value: fx.stormStreaks },
      uFlash: { value: 0 },
      uDust: { value: fx.dust },
      uMist: { value: fx.mist },
      uFxOpacity: { value: fx.dust > 0.001 ? fx.dustOpacity : fx.mistOpacity },
      uSunShimmer: { value: fx.sunShimmer },
      uSunPatches: { value: fx.sunPatches },
      uHalo: { value: fx.halo },
      uCityGlow: { value: fx.cityGlow },
      uPolarGlow: { value: fx.polarGlow },
    },
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.name = "sky-dome";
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

// Volumetric-ish sun shafts as ONE or TWO additive sprites (1–2 draw calls):
// the second crossed sprite gives the fan depth on golden-hour maps.
function createSunShafts(p, fx) {
  const group = new THREE.Group();
  const tex = shaftTexture();
  const scale = fx.shaftScale ?? 1;
  const shaftColor = fx.godRays > 0.05
    ? new THREE.Color(p.sunColor).lerp(new THREE.Color(0xff9a3e), 0.52)
    : p.sunColor;
  const makeSprite = (opacity, size, rot, drop, renderOrder) => {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: shaftColor,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(p.dir).multiplyScalar(4700);
    sp.position.y -= drop;
    sp.scale.set(size[0], size[1], 1);
    sp.material.rotation = rot;
    sp.renderOrder = renderOrder;
    group.add(sp);
    return sp;
  };
  const main = makeSprite(p.shaftOpacity, [3600 * scale, 3200 * scale], 0.12, fx.shaftDrop, 4);
  const sprites = [{ sp: main, baseOpacity: p.shaftOpacity, baseRot: 0.12, phase: 0.08, amp: 0.08 }];
  if (fx.godRays > 0.05) {
    const boost = Math.min(1.35, 0.85 + fx.godRays * 0.35);
    main.material.opacity = p.shaftOpacity * boost;
    sprites[0].baseOpacity = p.shaftOpacity * boost;
    const second = makeSprite(
      p.shaftOpacity * 0.62 * boost,
      [3000 * scale, 3500 * scale],
      -0.24,
      fx.shaftDrop * 0.72,
      4,
    );
    sprites.push({ sp: second, baseOpacity: p.shaftOpacity * 0.62 * boost, baseRot: -0.24, phase: 0.23, amp: 0.06 });
  }
  return { group, mat: main.material, sprites };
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

// --- Animated per-map atmosphere layers ------------------------------------
// All far layers sit at ~4–5 km radius inside the dome, low enough to read in
// the narrow valley sky slot, and are parented to a rig that follows the
// camera so they stay at apparent infinity. Each layer is one draw call.

function createAurora(fx) {
  const segs = 44;
  const R = 5000;
  const defs = [
    { az: -0.62, width: 1.34, low: 0.024, high: 0.185, seed: 0.31 },
    { az: 0.10, width: 1.58, low: 0.034, high: 0.34, seed: 0.72 },
    { az: 0.82, width: 1.28, low: 0.022, high: 0.16, seed: 0.53 },
  ];
  const pos = [];
  const aU = [];
  const aV = [];
  const aSeed = [];
  const idx = [];
  let vOff = 0;
  for (let c = 0; c < defs.length; c++) {
    const d = defs[c];
    const yLow = Math.sin(d.low) * R;
    const yHigh = Math.sin(d.high) * R;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const az = d.az + (u - 0.5) * d.width;
      const x = Math.sin(az) * R;
      const z = -Math.cos(az) * R;
      pos.push(x, yLow, z, x, yHigh, z);
      aU.push(u, u);
      aV.push(0, 1);
      aSeed.push(d.seed, d.seed);
      if (i < segs) {
        const a = vOff + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    vOff += (segs + 1) * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("aU", new THREE.BufferAttribute(new Float32Array(aU), 1));
  geo.setAttribute("aV", new THREE.BufferAttribute(new Float32Array(aV), 1));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(aSeed), 1));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: fx.aurora },
      uLow: { value: fx.auroraLow.clone() },
      uMid: { value: fx.auroraMid.clone() },
      uHigh: { value: fx.auroraHigh.clone() },
      uTeal: { value: fx.auroraTeal.clone() },
    },
    vertexShader: /* glsl */ `
      attribute float aU;
      attribute float aV;
      attribute float aSeed;
      uniform float uTime;
      varying float vU;
      varying float vV;
      varying float vSeed;
      void main() {
        vec3 p = position;
        float w = sin(uTime * 0.085 + aSeed * 6.283 + aU * 3.1) * 0.028 * (0.35 + 0.65 * aV)
                + sin(uTime * 0.05 + aSeed * 11.0 + aU * 6.3) * 0.012 * aV;
        float cs = cos(w), sn = sin(w);
        p.xz = vec2(p.x * cs - p.z * sn, p.x * sn + p.z * cs);
        p.y += (82.0 * sin(uTime * 0.15 + aU * 4.5 + aSeed * 5.0)
              + 36.0 * sin(uTime * 0.24 + aU * 9.0 + aSeed * 2.0)) * aV;
        vU = aU; vV = aV; vSeed = aSeed;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uLow;
      uniform vec3 uMid;
      uniform vec3 uHigh;
      uniform vec3 uTeal;
      varying float vU;
      varying float vV;
      varying float vSeed;
      void main() {
        float rayA = sin(vU * 25.0 + vSeed * 12.0 + sin(vU * 6.0 + uTime * 0.20) * 2.2);
        float rayB = sin(vU * 58.0 - uTime * 0.42 + vSeed * 21.0 + vV * 2.5);
        float rays = 0.52 + 0.3 * rayA + 0.18 * rayB;
        float rays01 = smoothstep(0.14, 0.88, rays);
        float fold = pow(max(sin(vU * 4.6 + uTime * 0.13 + vSeed * 7.0), 0.0), 2.4);
        vec3 col = mix(uLow, uMid, smoothstep(0.02, 0.5, vV));
        col = mix(col, uHigh, smoothstep(0.32, 0.86, vV) * (0.55 + 0.35 * sin(vU * 7.0 + vSeed * 9.0)));
        col = mix(col, uTeal, (0.5 + 0.5 * sin(vV * 9.0 - uTime * 0.33 + vU * 5.0 + vSeed * 8.0)) * 0.32);
        float edge = smoothstep(0.0, 0.12, vU) * (1.0 - smoothstep(0.86, 1.0, vU));
        float vert = smoothstep(0.0, 0.08, vV) * (1.0 - smoothstep(0.55, 1.0, vV));
        float hem = exp(-vV * 8.0);
        float curtain = edge * (vert * (0.2 + 0.8 * rays01) + hem * 0.32 * rays01);
        float alpha = clamp(curtain * (0.58 + 0.42 * fold) * uIntensity * 0.95, 0.0, 0.9);
        vec3 glow = col * (0.82 + 0.5 * hem + 0.42 * rays01);
        gl_FragColor = vec4(glow, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "sky-aurora";
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

function createSearchlights(fx) {
  const H = 2600;
  const RINGS = 6;
  const SIDES = 10;
  const defs = [
    { az: -0.44, dist: 4350, y: 115, tilt: 0.26, phase: 0.0, dir: 1.0, tint: fx.beamColor.clone() },
    { az: 0.02, dist: 4050, y: 100, tilt: -0.2, phase: 2.1, dir: -1.0, tint: fx.beamColorB.clone() },
    { az: 0.48, dist: 4450, y: 130, tilt: 0.22, phase: 4.2, dir: 1.0, tint: fx.beamColor.clone().lerp(new THREE.Color(0xffffff), 0.35) },
  ];
  const pos = [];
  const nrm = [];
  const base = [];
  const phase = [];
  const yaw = [];
  const tilt = [];
  const dir = [];
  const tint = [];
  const along = [];
  const idx = [];
  let vOff = 0;
  for (const d of defs) {
    const bx = Math.sin(d.az) * d.dist;
    const bz = -Math.cos(d.az) * d.dist;
    for (let r = 0; r <= RINGS; r++) {
      const t = r / RINGS;
      const y = H * t;
      const rad = 24 + 110 * Math.pow(t, 1.35);
      for (let s = 0; s <= SIDES; s++) {
        const a = (s / SIDES) * Math.PI * 2;
        const cx = Math.cos(a);
        const cz = Math.sin(a);
        pos.push(cx * rad, y, cz * rad);
        nrm.push(cx, 0.16, cz);
        base.push(bx, d.y, bz);
        phase.push(d.phase);
        yaw.push(d.az);
        tilt.push(d.tilt);
        dir.push(d.dir);
        tint.push(d.tint.r, d.tint.g, d.tint.b);
        along.push(t);
        if (r < RINGS && s < SIDES) {
          const a0 = vOff + r * (SIDES + 1) + s;
          const a1 = a0 + SIDES + 1;
          idx.push(a0, a1, a0 + 1, a1, a1 + 1, a0 + 1);
        }
      }
    }
    vOff += (RINGS + 1) * (SIDES + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nrm), 3));
  geo.setAttribute("aBase", new THREE.BufferAttribute(new Float32Array(base), 3));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(new Float32Array(phase), 1));
  geo.setAttribute("aYaw", new THREE.BufferAttribute(new Float32Array(yaw), 1));
  geo.setAttribute("aTilt", new THREE.BufferAttribute(new Float32Array(tilt), 1));
  geo.setAttribute("aDir", new THREE.BufferAttribute(new Float32Array(dir), 1));
  geo.setAttribute("aTint", new THREE.BufferAttribute(new Float32Array(tint), 3));
  geo.setAttribute("aAlong", new THREE.BufferAttribute(new Float32Array(along), 1));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: fx.beamOpacity },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aBase;
      attribute vec3 aTint;
      attribute float aPhase;
      attribute float aYaw;
      attribute float aTilt;
      attribute float aDir;
      attribute float aAlong;
      uniform float uTime;
      varying float vAlong;
      varying vec3 vTint;
      varying float vSoft;
      void main() {
        vec3 p = position;
        float tilt = aTilt + sin(uTime * 0.23 + aPhase) * 0.34 + sin(uTime * 0.11 + aPhase * 1.7) * 0.12;
        float yaw = aYaw + uTime * 0.10 * aDir + sin(uTime * 0.14 + aPhase * 2.0) * 0.20;
        float ct = cos(tilt), st = sin(tilt);
        vec3 q = vec3(p.x * ct + p.y * st, p.y * ct - p.x * st, p.z);
        vec3 nr = vec3(normal.x * ct + normal.y * st, normal.y * ct - normal.x * st, normal.z);
        float cy = cos(yaw), sy = sin(yaw);
        q = vec3(q.x * cy + q.z * sy, q.y, -q.x * sy + q.z * cy);
        nr = vec3(nr.x * cy + nr.z * sy, nr.y, -nr.x * sy + nr.z * cy);
        q += aBase;
        vec4 mv = modelViewMatrix * vec4(q, 1.0);
        vec3 nv = normalize(normalMatrix * nr);
        vSoft = pow(abs(dot(nv, normalize(-mv.xyz))), 1.4);
        vAlong = aAlong;
        vTint = aTint;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying float vAlong;
      varying vec3 vTint;
      varying float vSoft;
      void main() {
        float lenFade = smoothstep(0.0, 0.035, vAlong) * (1.0 - smoothstep(0.45, 1.0, vAlong));
        float dust = 0.74 + 0.26 * sin(vAlong * 17.0 - uTime * 1.3 + vTint.r * 6.0);
        float baseGlow = exp(-vAlong * 9.0) * 0.45;
        float a = lenFade * (0.22 + 0.78 * vSoft) * dust * uOpacity;
        a += baseGlow * uOpacity * 0.65;
        gl_FragColor = vec4(vTint * (0.88 + 0.5 * (1.0 - vAlong)), a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "sky-searchlights";
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

function createSkyLights(fx) {
  const count = 58;
  const rand = mulberry32(97);
  const palette = [
    new THREE.Color(0xffc27a),
    new THREE.Color(0xa6ecff),
    new THREE.Color(0xff7ad0),
    new THREE.Color(0xffe9c8),
    new THREE.Color(0xff6a5a),
  ];
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const speed = new Float32Array(count);
  const size = new Float32Array(count);
  const kind = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const isAircraft = i >= count - 8;
    const beacon = !isAircraft && i >= count - 22;
    const az = (rand() - 0.5) * 2.05;
    const dist = 3950 + rand() * 780;
    const y = isAircraft ? 480 + rand() * 520 : beacon ? 260 + rand() * 520 : 70 + rand() * 330;
    pos[i * 3] = Math.sin(az) * dist;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = -Math.cos(az) * dist;
    let c;
    if (isAircraft) c = rand() < 0.6 ? palette[4] : palette[3];
    else if (beacon) c = rand() < 0.5 ? palette[4] : palette[1];
    else c = palette[Math.floor(rand() * 3)];
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    phase[i] = rand() * Math.PI * 2;
    speed[i] = 0.25 + rand() * 0.85;
    size[i] = isAircraft ? 34 + rand() * 16 : beacon ? 22 + rand() * 12 : 13 + rand() * 13;
    kind[i] = isAircraft ? 1 : 0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  geo.setAttribute("aSpeed", new THREE.BufferAttribute(speed, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aKind", new THREE.BufferAttribute(kind, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 612 },
      uIntensity: { value: fx.skylineLights },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aSize;
      attribute float aKind;
      uniform float uTime;
      uniform float uScale;
      varying vec3 vColor;
      varying float vBlink;
      varying float vKind;
      void main() {
        vec3 p = position;
        p.x += aKind * (sin(uTime * 0.06 + aPhase) * 190.0);
        p.y += aKind * (sin(uTime * 0.045 + aPhase * 1.6) * 36.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float rate = 0.55 + aSpeed;
        float blink = 0.32 + 0.68 * pow(0.5 + 0.5 * sin(uTime * rate + aPhase * 4.0), 2.5);
        vBlink = blink;
        vColor = aColor;
        vKind = aKind;
        gl_PointSize = clamp(aSize * uScale / max(-mv.z, 1.0), 1.3, 7.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying vec3 vColor;
      varying float vBlink;
      varying float vKind;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q);
        float core = smoothstep(0.5, 0.03, d);
        float halo = smoothstep(0.5, 0.0, d) * 0.4;
        float cross = max(
          smoothstep(0.11, 0.0, abs(q.x)) * smoothstep(0.5, 0.08, abs(q.y)),
          smoothstep(0.11, 0.0, abs(q.y)) * smoothstep(0.5, 0.08, abs(q.x))
        );
        float a = (core * core + halo + (0.3 + 0.6 * vKind) * cross * 0.7) * vBlink * uIntensity;
        gl_FragColor = vec4(vColor * (0.85 + 0.4 * vBlink), a);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.name = "sky-lights";
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

function createAirSparkle(fx, seed) {
  const count = Math.round(320 + fx.sparkle * 190);
  const box = new THREE.Vector3(240, 110, 240);
  const rand = mulberry32(53 + seed);
  const pos = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rand() * box.x;
    pos[i * 3 + 1] = rand() * box.y;
    pos[i * 3 + 2] = rand() * box.z;
    phase[i] = rand() * Math.PI * 2;
    size[i] = 0.03 + rand() * 0.065;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 612 },
      uCamPos: { value: new THREE.Vector3() },
      uBox: { value: box },
      uColor: { value: fx.sparkleColor.clone() },
      uOpacity: { value: Math.min(0.95, 0.55 + fx.sparkle * 0.45) },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uScale;
      uniform vec3 uCamPos;
      uniform vec3 uBox;
      varying float vFade;
      varying float vTw;
      void main() {
        vec3 rel = mod(position - uCamPos + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 wp = uCamPos + rel;
        wp += vec3(
          sin(uTime * 0.21 + aPhase) * 0.9,
          sin(uTime * 0.27 + aPhase * 1.7) * 0.5,
          cos(uTime * 0.18 + aPhase * 1.3) * 0.9
        );
        vec4 mv = modelViewMatrix * vec4(wp, 1.0);
        float dist = max(-mv.z, 0.5);
        gl_PointSize = clamp(aSize * uScale / dist, 1.0, 6.5);
        float tw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 2.1 + aPhase * 6.0), 2.0);
        vTw = tw;
        vec3 edge = 1.0 - smoothstep(uBox * 0.32, uBox * 0.5, abs(rel));
        vFade = edge.x * edge.y * edge.z * smoothstep(1.2, 4.5, dist);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vFade;
      varying float vTw;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q);
        float core = smoothstep(0.5, 0.02, d);
        core *= core;
        float glint = max(
          smoothstep(0.10, 0.0, abs(q.x)) * smoothstep(0.5, 0.05, abs(q.y)),
          smoothstep(0.10, 0.0, abs(q.y)) * smoothstep(0.5, 0.05, abs(q.x))
        );
        float a = (core + glint * 0.25) * vFade * vTw * uOpacity;
        gl_FragColor = vec4(uColor * (0.8 + 0.4 * vTw), a);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.name = "sky-sparkle";
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

function createVeilRibbons(fx, kind) {
  const R = 4700;
  const segs = 36;
  const width = 2.6;
  const defs = kind === "dust"
    ? [
        { low: 0.008, high: 0.1, seed: 0.17 },
        { low: 0.022, high: 0.135, seed: 0.54 },
        { low: 0.038, high: 0.17, seed: 0.82 },
      ]
    : [
        { low: 0.012, high: 0.115, seed: 0.21 },
        { low: 0.026, high: 0.1, seed: 0.62 },
        { low: 0.04, high: 0.16, seed: 0.85 },
      ];
  const pos = [];
  const aU = [];
  const aV = [];
  const aSeed = [];
  const aBand = [];
  const idx = [];
  let vOff = 0;
  for (let c = 0; c < defs.length; c++) {
    const d = defs[c];
    const yLow = Math.sin(d.low) * R;
    const yHigh = Math.sin(d.high) * R;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const az = (u - 0.5) * width;
      const x = Math.sin(az) * R;
      const z = -Math.cos(az) * R;
      pos.push(x, yLow, z, x, yHigh, z);
      aU.push(u, u);
      aV.push(0, 1);
      aSeed.push(d.seed, d.seed);
      aBand.push(c, c);
      if (i < segs) {
        const a = vOff + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    vOff += (segs + 1) * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("aU", new THREE.BufferAttribute(new Float32Array(aU), 1));
  geo.setAttribute("aV", new THREE.BufferAttribute(new Float32Array(aV), 1));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(aSeed), 1));
  geo.setAttribute("aBand", new THREE.BufferAttribute(new Float32Array(aBand), 1));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: (kind === "dust" ? fx.dustColor : fx.mistColor).clone() },
      uOpacity: { value: kind === "dust" ? fx.dustOpacity * 1.05 : fx.mistOpacity },
      uSpeed: { value: kind === "dust" ? 0.11 : 0.075 },
    },
    vertexShader: /* glsl */ `
      attribute float aU;
      attribute float aV;
      attribute float aSeed;
      attribute float aBand;
      uniform float uTime;
      varying float vU;
      varying float vV;
      varying float vSeed;
      varying float vBand;
      void main() {
        vec3 p = position;
        float w = sin(uTime * 0.068 + aSeed * 6.283 + aU * 2.6) * 0.022 * (0.35 + 0.65 * aV);
        float cs = cos(w), sn = sin(w);
        p.xz = vec2(p.x * cs - p.z * sn, p.x * sn + p.z * cs);
        p.y += (sin(uTime * 0.10 + aU * 3.4 + aSeed * 4.0) * 26.0 + sin(uTime * 0.16 + aU * 6.5) * 12.0) * aV;
        vU = aU; vV = aV; vSeed = aSeed; vBand = aBand;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uSpeed;
      varying float vU;
      varying float vV;
      varying float vSeed;
      varying float vBand;
      void main() {
        float flow = uTime * uSpeed;
        float n1 = sin(vU * 9.0 - flow * 3.0 + vSeed * 6.3 + sin(vV * 4.0 + flow * 0.7) * 1.2);
        float n2 = sin(vU * 21.0 + flow * 4.4 + vSeed * 12.0 + vV * 3.0);
        float wisps = smoothstep(-0.15, 0.8, n1 * 0.62 + n2 * 0.38);
        float edge = smoothstep(0.0, 0.2, vU) * (1.0 - smoothstep(0.8, 1.0, vU));
        float vert = smoothstep(0.0, 0.3, vV) * (1.0 - smoothstep(0.5, 1.0, vV));
        float a = wisps * edge * vert * uOpacity * (0.75 + 0.25 * sin(vBand * 5.0 + flow));
        gl_FragColor = vec4(uColor * (0.72 + 0.45 * wisps), a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "sky-veil-" + kind;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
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

  const fx = buildFx(cfg, theme);
  const dome = createDome(p, fx);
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

  const shafts = createSunShafts(p, fx);
  scene.add(shafts.group);

  const haze = createHazeBand(p);
  scene.add(haze);

  // Per-map animated atmosphere layers (all far, camera-following).
  const rig = new THREE.Group();
  rig.name = "sky-rig";
  scene.add(rig);
  let aurora = null;
  let beams = null;
  let skyLights = null;
  let veil = null;
  let sparkle = null;
  if (fx.aurora > 0.001) {
    aurora = createAurora(fx);
    rig.add(aurora);
  }
  if (fx.beamOpacity > 0.001) {
    beams = createSearchlights(fx);
    rig.add(beams);
  }
  if (fx.skylineLights > 0.001) {
    skyLights = createSkyLights(fx);
    rig.add(skyLights);
  }
  if (fx.dust > 0.001 || fx.mist > 0.001) {
    veil = createVeilRibbons(fx, fx.dust > 0.001 ? "dust" : "mist");
    rig.add(veil);
  }
  if (fx.sparkle > 0.001) {
    sparkle = createAirSparkle(fx, seed);
    scene.add(sparkle);
  }

  let elapsed = 0;
  const clouds = [];

  // Gentle sheet-lightning scheduler for storm maps (soft, infrequent swells;
  // deliberately not a strobe so it stays calm under reduced-motion too).
  const stormRand = mulberry32(seed * 17 + 43);
  let stormTimer = 0;
  let stormNext = 2.2 + stormRand() * 2.6;
  let flashAge = -1;
  let flash = 0;
  const flashDir = new THREE.Vector3(0.0, 0.22, -0.975).normalize();

  // Sky elements that model infinite-distance features follow the camera so
  // the sun stays on the sun direction and the haze/dome never slide past the
  // horizon as the pilot descends the long valley.
  const _camPos = new THREE.Vector3();
  const haloBase = flare.halo.position.clone();
  const shaftBases = shafts.sprites.map((s) => s.sp.position.clone());
  const _size = new THREE.Vector2();
  function follow(camera) {
    _camPos.copy(camera.position);
    dome.position.copy(_camPos);
    rig.position.copy(_camPos);
    flare.halo.position.copy(_camPos).add(haloBase);
    for (let i = 0; i < shafts.sprites.length; i++) {
      shafts.sprites[i].sp.position.copy(_camPos).add(shaftBases[i]);
    }
    haze.position.set(_camPos.x, _camPos.y + 80, _camPos.z);
    if (sparkle) sparkle.material.uniforms.uCamPos.value.copy(_camPos);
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
    rig,
    fx,
    palette: p,
    tone: cfg,
    follow,
    update(dt = 0.016, camera = null) {
      const step = Math.min(Math.max(dt, 0), 1) * (dt > 0.1 ? 0.1 / dt : 1);
      elapsed += step;
      if (camera) {
        follow(camera);
        // Approximate world-metres -> pixels for point sprites at current FOV.
        if (typeof window !== "undefined") {
          _size.set(window.innerWidth || 1280, window.innerHeight || 720);
          const proj = camera.projectionMatrix?.elements?.[5] ?? 1.7;
          const scale = Math.max(240, _size.y * 0.5 * proj);
          if (puffs.material?.uniforms?.uScale) puffs.material.uniforms.uScale.value = scale;
          if (glitter.material?.uniforms?.uScale) glitter.material.uniforms.uScale.value = scale * 0.72;
          if (skyLights) skyLights.material.uniforms.uScale.value = scale;
          if (sparkle) sparkle.material.uniforms.uScale.value = scale;
        }
      }
      dome.material.uniforms.uTime.value = elapsed;
      if (puffs.material?.uniforms?.uTime) puffs.material.uniforms.uTime.value = elapsed;
      if (glitter.material?.uniforms?.uTime) glitter.material.uniforms.uTime.value = elapsed;
      if (aurora) aurora.material.uniforms.uTime.value = elapsed;
      if (beams) beams.material.uniforms.uTime.value = elapsed;
      if (skyLights) skyLights.material.uniforms.uTime.value = elapsed;
      if (veil) veil.material.uniforms.uTime.value = elapsed;
      if (sparkle) sparkle.material.uniforms.uTime.value = elapsed;

      if (fx.storm > 0.001) {
        stormTimer += step;
        if (flashAge < 0 && stormTimer >= stormNext) {
          stormTimer = 0;
          stormNext = 5.5 + stormRand() * 5.5;
          flashAge = 0;
          const az = (stormRand() - 0.5) * 1.5;
          const elev = 0.11 + stormRand() * 0.15;
          flashDir.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev)).normalize();
          if (dome.material.uniforms.uFlashDir) dome.material.uniforms.uFlashDir.value.copy(flashDir);
        }
        if (flashAge >= 0) {
          flashAge += step;
          const u = flashAge / 1.5;
          if (u >= 1) {
            flashAge = -1;
            flash = 0;
          } else {
            const env = Math.pow(Math.sin(Math.PI * Math.min(1, u)), 2);
            const bump = Math.exp(-Math.pow((u - 0.3) / 0.16, 2)) + 0.55 * Math.exp(-Math.pow((u - 0.58) / 0.11, 2));
            flash = Math.min(1, env * (0.5 + 0.65 * bump)) * fx.lightning;
          }
          dome.material.uniforms.uFlash.value = flash;
        }
      }

      const pulse = 0.86 + Math.sin(elapsed * 0.35) * 0.14;
      for (const s of shafts.sprites) {
        s.sp.material.opacity = s.baseOpacity * pulse;
        s.sp.material.rotation = s.baseRot + Math.sin(elapsed * s.phase) * s.amp;
      }
      if (shafts.mat) shafts.mat.opacity = shafts.sprites[0].baseOpacity * pulse;
      flare.halo.scale.setScalar(1750 + Math.sin(elapsed * 0.5) * 60);
    },
    dispose() {
      const objs = [dome, hemi, sun, fill, rim, puffs, glitter, flare.group, shafts.group, haze, rig, sparkle].filter(Boolean);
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
