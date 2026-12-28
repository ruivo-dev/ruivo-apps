// Alpine / city / glacier atmosphere for the Blood render layer.
//
// Adapted from Summit Rush's sky.js (gradient dome, cloud layers, billboard
// puffs, snow glitter, sun flare, haze band) and extended with the three Blood
// theme palettes (alpine sunset, Glassfall dusk, Glacier blue), a soft sun
// shaft layer and the exact sun directions used by the Blood host's lighting
// so terrain, models and sky agree on where the light comes from.
//
// No texture files: everything is painted to a canvas at boot or shaded.
import * as THREE from "../vendor/three.module.js";

// Anchor palette kept for anything that imported the old constants.
export const HORIZON = new THREE.Color(0xdfe9f5);
export const ZENITH = new THREE.Color(0x2c6ad4);
export const SUN_DIR = new THREE.Vector3(-0.35, 0.55, 0.75).normalize();
export const DEFAULT_HOUR = 16.4;

// Directional light directions (down-valley is -Z) matching the Blood host's
// theme lighting. Sun sits low in front of the run so the terrain gets long
// backlit relief and the sky carries a visible sun.
export const THEME_SKY = {
  alpine: {
    // Alpine sunset: warm low sun, cool blue skylight, readable snow.
    dir: [-0.40, 0.17, -0.90],
    horizon: 0xee8a54,
    zenith: 0x18366f,
    mid: 0x5a5f92,
    sun: 0xffc48c,
    fog: 0x7b708c,
    hemiSky: 0x8aa4dc,
    hemiGround: 0x48443c,
    hemiIntensity: 0.8,
    sunIntensity: 2.25,
    fill: 0xa6c6ff,
    fillIntensity: 0.42,
    cloud: 0xffc89a,
    cloudShade: 0x565886,
    haze: 0xffb07c,
    glitter: 0xfff3e2,
    exposure: 1.02,
    bloom: 0.5,
    bloomThreshold: 0.95,
    vignette: 0.42,
    grain: 0.034,
    aberr: 0.0005,
    fogNear: 1000,
    fogFar: 6400,
    puffOpacity: 0.26,
    shaftOpacity: 0.075,
    snowfall: 0.42,
    playerKey: 1.25,
    dust: [1.0, 0.82, 0.62],
  },
  city: {
    // Glassfall dusk: magenta-orange horizon under a violet skyline.
    dir: [0.42, 0.13, -0.90],
    horizon: 0xff6c40,
    zenith: 0x171337,
    mid: 0x5c2a5e,
    sun: 0xff9c6a,
    fog: 0x4b3153,
    hemiSky: 0x6f5cae,
    hemiGround: 0x241c34,
    hemiIntensity: 0.74,
    sunIntensity: 2.05,
    fill: 0xc9a8ff,
    fillIntensity: 0.46,
    cloud: 0xe08ccc,
    cloudShade: 0x332b5a,
    haze: 0xff7d90,
    glitter: 0xffe1f2,
    exposure: 1.02,
    bloom: 0.58,
    bloomThreshold: 0.92,
    vignette: 0.54,
    grain: 0.04,
    aberr: 0.0007,
    fogNear: 820,
    fogFar: 5600,
    puffOpacity: 0.24,
    shaftOpacity: 0.07,
    snowfall: 0.25,
    playerKey: 1.35,
    dust: [1.0, 0.72, 0.54],
  },
  glacier: {
    // Glacier blue: crisp polar light, cold bright horizon.
    dir: [-0.52, 0.20, -0.83],
    horizon: 0xa8d9f5,
    zenith: 0x0d3b76,
    mid: 0x3d78a8,
    sun: 0xf2f9ff,
    fog: 0x6f9ec6,
    hemiSky: 0xa2d7f6,
    hemiGround: 0x2f4c62,
    hemiIntensity: 0.8,
    sunIntensity: 2.45,
    fill: 0xa8e4ff,
    fillIntensity: 0.36,
    cloud: 0xf2fbff,
    cloudShade: 0x3c6e9e,
    haze: 0xc2e6ff,
    glitter: 0xffffff,
    exposure: 1.0,
    bloom: 0.46,
    bloomThreshold: 0.97,
    vignette: 0.4,
    grain: 0.032,
    aberr: 0.00045,
    fogNear: 1000,
    fogFar: 6500,
    puffOpacity: 0.26,
    shaftOpacity: 0.06,
    snowfall: 0.45,
    playerKey: 1.15,
    dust: [0.84, 0.95, 1.0],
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

function puffTexture() {
  return canvasTexture(128, (ctx, size) => {
    const rand = mulberry32(11);
    for (let i = 0; i < 16; i++) {
      const x = size * (0.24 + rand() * 0.52);
      const y = size * (0.3 + rand() * 0.38);
      const r = size * (0.17 + rand() * 0.23);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,246,236,0.5)");
      g.addColorStop(0.5, "rgba(255,240,228,0.22)");
      g.addColorStop(1, "rgba(255,236,222,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// Sun glow: hot core fading through warm orange into nothing.
function flareTexture() {
  return canvasTexture(256, (ctx, size) => {
    const c = size / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, "rgba(255,252,240,1)");
    g.addColorStop(0.06, "rgba(255,242,210,0.95)");
    g.addColorStop(0.18, "rgba(255,214,160,0.45)");
    g.addColorStop(0.42, "rgba(255,178,110,0.16)");
    g.addColorStop(1, "rgba(255,150,80,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });
}

// Long soft light shaft: a fan of additive streaks for the sun-shaft layer.
function shaftTexture() {
  return canvasTexture(256, (ctx, size) => {
    const rand = mulberry32(29);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 7; i++) {
      const x = size * (0.42 + rand() * 0.16);
      const w = size * (0.03 + rand() * 0.05);
      const lean = (rand() - 0.5) * size * 0.5;
      const g = ctx.createLinearGradient(x, 0, x + lean, size);
      g.addColorStop(0, "rgba(255,255,255,0.34)");
      g.addColorStop(0.55, "rgba(255,255,255,0.12)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + w, 0);
      ctx.lineTo(x + lean + w * 2.6, size);
      ctx.lineTo(x + lean - w * 2.2, size);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function createDome(p) {
  const geo = new THREE.SphereGeometry(6800, 40, 24);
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
      uWarmth: { value: p.warmth },
      uCity: { value: p.theme === "city" ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uWarmth;
      uniform float uCity;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        // Three-stop gradient: horizon -> mid -> zenith.
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.32, h));
        col = mix(col, uZenith, smoothstep(0.22, 0.92, h));
        // Haze hugging the horizon line.
        float band = exp(-abs(dir.y) * 13.0);
        col = mix(col, uHorizon * 1.08, band * 0.5);
        // Sun glow: tight core plus broad atmospheric scatter.
        float s = max(dot(dir, uSunDir), 0.0);
        col += uSunColor * (pow(s, 420.0) * 1.6 + pow(s, 22.0) * 0.3 + pow(s, 3.0) * 0.07)
             * (0.8 + uWarmth * 0.4);
        // Pink counter-glow opposite the sun at dusk.
        float opp = max(dot(dir, -uSunDir), 0.0);
        col += vec3(0.4, 0.16, 0.22) * pow(opp, 4.0) * uWarmth * 0.32
             * smoothstep(-0.1, 0.25, dir.y);
        // City horizon neon wash.
        if (uCity > 0.5) {
          float low = exp(-max(dir.y, 0.0) * 8.0);
          col += vec3(1.0, 0.42, 0.28) * low * 0.09;
          col += vec3(0.85, 0.25, 0.85) * low * 0.07 * smoothstep(-0.2, 0.5, dir.x);
        }
        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  dome.renderOrder = 10;
  return dome;
}

const CLOUD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CLOUD_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uSeed;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform vec3 uShade;
  uniform vec3 uGlow;
  uniform float uCity;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.03 + 17.1;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vUv * vec2(6.0, 4.0) + uSeed
           + vec2(uTime * uSpeed, uTime * uSpeed * 0.35);
    float n = fbm(p);
    float n2 = fbm(p * 2.4 + vec2(4.3, 8.1));
    float cloud = smoothstep(0.38, 0.78, n + (n2 - 0.5) * 0.28);
    // Soften the plane edges so the layer melts into the sky.
    float edge = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x))
               * smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.8, 1.0, vUv.y));
    vec3 col = mix(uShade, uColor, cloud);
    // Underside / rim warm catch-light toward the low sun.
    col += uGlow * (1.0 - smoothstep(0.0, 0.45, vUv.y)) * 0.35 * cloud;
    if (uCity > 0.5) {
      col += vec3(0.9, 0.3, 0.65) * 0.16 * (1.0 - smoothstep(0.1, 0.55, vUv.y)) * cloud;
    }
    gl_FragColor = vec4(col, cloud * edge * uOpacity);
  }
`;

function createCloudLayer(p, { y, size, opacity, seed, speed }) {
  const geo = new THREE.PlaneGeometry(size, size);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uSeed: { value: seed },
      uOpacity: { value: opacity },
      uColor: { value: p.cloudColor.clone() },
      uShade: { value: p.cloudShade.clone() },
      uGlow: { value: p.sunColor.clone() },
      uCity: { value: p.theme === "city" ? 1 : 0 },
    },
    vertexShader: CLOUD_VERT,
    fragmentShader: CLOUD_FRAG,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, y, -3600);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

function createPuffField(p, terrain, seed) {
  const group = new THREE.Group();
  const mat = new THREE.SpriteMaterial({
    map: puffTexture(),
    color: p.cloudColor,
    transparent: true,
    opacity: p.puffOpacity,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const rand = mulberry32(31 + seed);
  const zStart = 260;
  const zEnd = terrain.finishZ - 2500;
  for (let i = 0; i < 12; i++) {
    const sprite = new THREE.Sprite(mat);
    const z = zStart - rand() * (zStart - zEnd);
    const side = rand() < 0.5 ? -1 : 1;
    const base = terrain.centerX ? terrain.centerX(z) : 0;
    sprite.position.set(
      base + side * (520 + rand() * 1300),
      1220 + rand() * 620,
      z,
    );
    const s = 280 + rand() * 580;
    sprite.scale.set(s, s * (0.3 + rand() * 0.18), 1);
    group.add(sprite);
  }
  return group;
}

function createSnowGlitter(p, terrain, seed) {
  const count = 1200;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const rand = mulberry32(19 + seed);
  let i = 0;
  let guard = 0;
  const zTop = 360;
  const zBot = terrain.finishZ - 600;
  while (i < count && guard < count * 24) {
    guard++;
    const z = zTop - rand() * (zTop - zBot);
    const x = terrain.centerX(z) + (rand() * 2 - 1) * 950;
    const h = terrain.heightAt(x, z);
    if (h < 1010) continue; // only sparkle on the snowy upper slopes
    positions[i * 3] = x;
    positions[i * 3 + 1] = h + 6 + rand() * 150;
    positions[i * 3 + 2] = z;
    phases[i] = rand() * Math.PI * 2;
    sizes[i] = 1.2 + rand() * 2.8;
    i++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: p.glitterColor.clone() },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      varying float vTwinkle;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float tw = 0.5 + 0.5 * sin(uTime * 2.2 + aPhase);
        vTwinkle = 0.35 + tw * 0.65;
        gl_PointSize = min(aSize * (420.0 / max(-mv.z, 1.0)) * vTwinkle, 9.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vTwinkle;
        gl_FragColor = vec4(uColor, a * 0.85);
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
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const coreMat = new THREE.SpriteMaterial({
    map: tex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.copy(p.dir).multiplyScalar(5200);
  halo.scale.setScalar(3000);
  const core = new THREE.Sprite(coreMat);
  core.position.copy(halo.position);
  core.scale.setScalar(760);
  group.add(halo, core);
  return { group, halo, core };
}

// Volumetric-ish sun shafts: a few large soft additive fans stacked around the
// sun direction; they bob and breathe with the sky update.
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
  const specs = [
    { scale: 2600, offset: 0.0, rot: 0.0 },
    { scale: 3900, offset: 0.35, rot: 0.42 },
    { scale: 4700, offset: -0.3, rot: -0.34 },
  ];
  const sprites = [];
  for (const spec of specs) {
    const sp = new THREE.Sprite(mat);
    sp.position.copy(p.dir).multiplyScalar(4600 - spec.offset * 300);
    sp.scale.setScalar(spec.scale);
    sp.material.rotation = spec.rot;
    sp.renderOrder = 3;
    group.add(sp);
    sprites.push(sp);
  }
  return { group, mat, sprites };
}

function createHazeBand(p) {
  const geo = new THREE.CylinderGeometry(6400, 6400, 1700, 56, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
    uniforms: {
      uColor: { value: p.hazeColor.clone() },
      uOpacity: { value: 0.2 },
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
        float band = smoothstep(0.0, 0.42, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        gl_FragColor = vec4(uColor, band * uOpacity);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 620;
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
 * @param {{heightAt:Function, centerX:Function, finishZ:number, seed:number}} [options.terrain]
 * @param {number} [options.seed]
 */
export function createSky(scene, options = {}) {
  const theme = options.theme === "city" || options.theme === "glacier" ? options.theme : "alpine";
  const cfg = THEME_SKY[theme];
  const seed = Number.isFinite(options.seed) ? options.seed : 7;
  const terrain = options.terrain || null;
  const p = {
    theme,
    dir: new THREE.Vector3(cfg.dir[0], cfg.dir[1], cfg.dir[2]).normalize(),
    horizon: new THREE.Color(cfg.horizon),
    zenith: new THREE.Color(cfg.zenith),
    mid: new THREE.Color(cfg.mid),
    sunColor: new THREE.Color(cfg.sun),
    fog: new THREE.Color(cfg.fog),
    hemiSky: new THREE.Color(cfg.hemiSky),
    hemiGround: new THREE.Color(cfg.hemiGround),
    hemiIntensity: cfg.hemiIntensity,
    sunIntensity: cfg.sunIntensity,
    fillColor: new THREE.Color(cfg.fill),
    fillIntensity: cfg.fillIntensity,
    cloudColor: new THREE.Color(cfg.cloud),
    cloudShade: new THREE.Color(cfg.cloudShade),
    hazeColor: new THREE.Color(cfg.haze),
    glitterColor: new THREE.Color(cfg.glitter),
    puffOpacity: cfg.puffOpacity,
    shaftOpacity: cfg.shaftOpacity,
    snowfall: cfg.snowfall,
    warmth: theme === "glacier" ? 0.25 : theme === "city" ? 0.95 : 0.85,
  };

  const dome = createDome(p);
  scene.add(dome);

  scene.fog = new THREE.Fog(p.fog, cfg.fogNear, cfg.fogFar);

  const hemi = new THREE.HemisphereLight(p.hemiSky, p.hemiGround, p.hemiIntensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(p.sunColor, p.sunIntensity);
  sun.position.copy(p.dir).multiplyScalar(1000);
  scene.add(sun);

  const fill = new THREE.DirectionalLight(p.fillColor, p.fillIntensity);
  fill.position.set(-p.dir.x * 500, 280, -p.dir.z * 400);
  scene.add(fill);

  // Cool rim from the opposite side keeps models readable against the sunset.
  const rim = new THREE.DirectionalLight(theme === "city" ? 0x8aa0ff : 0x9fc6ff, theme === "alpine" ? 0.42 : 0.34);
  rim.position.set(p.dir.x * -700, 520, p.dir.z * -700 + 300);
  scene.add(rim);

  const cloudHigh = createCloudLayer(p, { y: 1280, size: 10400, opacity: 0.46, seed: 3.7, speed: 0.004 });
  const cloudLow = createCloudLayer(p, { y: 900, size: 13400, opacity: 0.32, seed: 9.2, speed: 0.006 });
  scene.add(cloudHigh, cloudLow);

  const puffs = terrain ? createPuffField(p, terrain, seed) : new THREE.Group();
  scene.add(puffs);

  const glitter = terrain ? createSnowGlitter(p, terrain, seed) : new THREE.Group();
  scene.add(glitter);

  const flare = createSunFlare(p);
  scene.add(flare.group);

  const shafts = createSunShafts(p);
  scene.add(shafts.group);

  const haze = createHazeBand(p);
  scene.add(haze);

  let elapsed = 0;
  const clouds = [cloudHigh, cloudLow];

  // Sky elements that model infinite-distance features follow the camera so
  // the sun stays on the sun direction and the haze/dome never slide past the
  // horizon as the pilot descends the long valley.
  const _camPos = new THREE.Vector3();
  const shaftBase = shafts.sprites.map((sp) => sp.position.clone());
  const haloBase = flare.halo.position.clone();
  const coreBase = flare.core.position.clone();
  function follow(camera) {
    _camPos.copy(camera.position);
    dome.position.copy(_camPos);
    flare.halo.position.copy(_camPos).add(haloBase);
    flare.core.position.copy(_camPos).add(coreBase);
    for (let i = 0; i < shafts.sprites.length; i++) {
      shafts.sprites[i].position.copy(_camPos).add(shaftBase[i]);
    }
    haze.position.set(_camPos.x, _camPos.y + 40, _camPos.z);
  }

  return {
    theme,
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
      if (camera) follow(camera);
      for (const cloud of clouds) {
        cloud.material.uniforms.uTime.value = elapsed;
        cloud.position.x = _camPos.x;
        cloud.position.z = _camPos.z - 3600;
      }
      if (glitter.material?.uniforms?.uTime) glitter.material.uniforms.uTime.value = elapsed;
      const pulse = 0.86 + Math.sin(elapsed * 0.35) * 0.14;
      shafts.mat.opacity = cfg.shaftOpacity * pulse;
      for (let i = 0; i < shafts.sprites.length; i++) {
        shafts.sprites[i].material.rotation = [0, 0.42, -0.34][i] + Math.sin(elapsed * 0.08 + i * 1.7) * 0.08;
      }
      flare.halo.scale.setScalar(3000 + Math.sin(elapsed * 0.5) * 90);
    },
    dispose() {
      const objs = [dome, hemi, sun, fill, rim, cloudHigh, cloudLow, puffs, glitter, flare.group, shafts.group, haze];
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
