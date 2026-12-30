// Alpine atmosphere: gradient sky dome, golden-hour palette, layered cloud
// planes, billboard puffs, snow glitter, a distant haze band and a procedural
// sun flare. No texture files - everything is painted on a canvas at boot or
// computed in a shader.
import * as THREE from "../vendor/three.module.js";
import { COURSE, centerX, heightAt } from "./world.js";

// Anchor palette (bright alpine day). `skyPalette(hour)` warms these toward
// dusk; the constants stay exported for anything that imported them.
export const HORIZON = new THREE.Color(0xdfe9f5);
export const ZENITH = new THREE.Color(0x2c6ad4);
export const SUN_DIR = new THREE.Vector3(-0.35, 0.55, 0.75).normalize();

// Fixed, flattering time of day by default (late golden hour).
export const DEFAULT_HOUR = 16.4;

const DUSK_HORIZON = new THREE.Color(0xffb877);
const DUSK_ZENITH = new THREE.Color(0x27509f);
const DUSK_SUN = new THREE.Color(0xff8a3c);
const DAY_SUN = new THREE.Color(0xfff2d0);
const WARM_WHITE = new THREE.Color(0xffffff);
const GROUND_WARM = new THREE.Color(0x6a4a34);

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sun position for a 0-24 clock hour. The daylight arc runs 6h -> 18h;
// outside that range it is clamped to the horizon.
export function skyPalette(hour = DEFAULT_HOUR) {
  const dayT = THREE.MathUtils.clamp((hour - 6) / 12, 0, 1);
  const arc = Math.sin(dayT * Math.PI); // 0 at sunrise/sunset, 1 at noon
  const warmth = 1 - arc; // 1 at the horizon, 0 at noon

  const azimuth = 2.35 - dayT * 2.9;
  const altitude = arc * 1.02; // radians
  const dir = new THREE.Vector3(
    Math.sin(azimuth) * Math.cos(altitude),
    Math.sin(altitude),
    Math.cos(azimuth) * Math.cos(altitude),
  ).normalize();

  const horizon = HORIZON.clone().lerp(DUSK_HORIZON, warmth * 0.85);
  const zenith = ZENITH.clone().lerp(DUSK_ZENITH, warmth * 0.55);
  const sunColor = DAY_SUN.clone().lerp(DUSK_SUN, warmth * 0.95);

  return {
    hour,
    dir,
    arc,
    warmth,
    horizon,
    zenith,
    sunColor,
    // Distance haze cools toward sky blue (as in real aerial perspective)
    // instead of washing the whole valley in the warm horizon colour.
    fog: horizon.clone().lerp(new THREE.Color(0x9fb6d8), 0.5),
    hemiSky: zenith.clone().lerp(horizon, 0.45),
    hemiGround: GROUND_WARM.clone(),
    hemiIntensity: 0.5 + warmth * 0.12,
    sunIntensity: 2.3 + arc * 0.9,
    fillColor: new THREE.Color(0xffc9a8),
  };
}

// ------------------------------------------------------------ textures

function canvasTexture(size, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  paint(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft cloud puff: a cluster of radial blobs.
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

// ------------------------------------------------------------ parts

function createDome(p) {
  const geo = new THREE.SphereGeometry(5600, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uHorizon: { value: p.horizon.clone() },
      uZenith: { value: p.zenith.clone() },
      uSunDir: { value: p.dir.clone() },
      uSunColor: { value: p.sunColor.clone() },
      uWarmth: { value: p.warmth },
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
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uWarmth;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
        // haze hugging the horizon line
        float band = exp(-abs(dir.y) * 14.0);
        col = mix(col, uHorizon * 1.05, band * 0.5);
        // sun glow, tighter and brighter near the disc
        float s = max(dot(dir, uSunDir), 0.0);
        col += uSunColor * (pow(s, 350.0) * 1.4 + pow(s, 18.0) * 0.28 + pow(s, 3.0) * 0.06)
             * (0.8 + uWarmth * 0.4);
        // pink counter-glow opposite the sun at dusk
        float opp = max(dot(dir, -uSunDir), 0.0);
        col += vec3(0.35, 0.12, 0.16) * pow(opp, 4.0) * uWarmth * 0.35
             * smoothstep(-0.1, 0.25, dir.y);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  // Draw after the opaque terrain: depth testing then rejects every sky
  // pixel the mountain already covers instead of shading the full screen.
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
    n = smoothstep(0.38, 0.78, n);
    // soften the plane edges so the layer melts into the sky
    float edge = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x))
               * smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.8, 1.0, vUv.y));
    vec3 col = mix(uShade, uColor, n);
    gl_FragColor = vec4(col, n * edge * uOpacity);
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
      uColor: { value: p.sunColor.clone().lerp(WARM_WHITE, 0.5) },
      uShade: { value: p.zenith.clone().lerp(p.horizon, 0.55) },
    },
    vertexShader: CLOUD_VERT,
    fragmentShader: CLOUD_FRAG,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, y, -3200);
  mesh.frustumCulled = false;
  return mesh;
}

function createPuffField() {
  const group = new THREE.Group();
  const mat = new THREE.SpriteMaterial({
    map: puffTexture(),
    color: 0xfff4e8,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    fog: false,
  });
  const rand = mulberry32(31);
  for (let i = 0; i < 9; i++) {
    const sprite = new THREE.Sprite(mat);
    const z = 250 - rand() * 7800;
    const side = rand() < 0.5 ? -1 : 1;
    sprite.position.set(
      centerX(z) + side * (550 + rand() * 1250),
      1180 + rand() * 480,
      z,
    );
    const s = 260 + rand() * 540;
    sprite.scale.set(s, s * (0.3 + rand() * 0.18), 1);
    group.add(sprite);
  }
  return group;
}

function createSnowGlitter() {
  const count = 1400;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const rand = mulberry32(19);
  let i = 0;
  let guard = 0;
  while (i < count && guard < count * 20) {
    guard++;
    const z = COURSE.terrainFromZ - rand() * (COURSE.terrainFromZ - COURSE.terrainToZ);
    const x = centerX(z) + (rand() * 2 - 1) * 950;
    const h = heightAt(x, z);
    if (h < 620) continue; // only sparkle near the high peaks
    positions[i * 3] = x;
    positions[i * 3 + 1] = h + 8 + rand() * 140;
    positions[i * 3 + 2] = z;
    phases[i] = rand() * Math.PI * 2;
    sizes[i] = 1.2 + rand() * 2.6;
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
    uniforms: { uTime: { value: 0 } },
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
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vTwinkle;
        gl_FragColor = vec4(vec3(1.0, 0.98, 0.93), a * 0.85);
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
    color: 0xffd9b0,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const coreMat = new THREE.SpriteMaterial({
    map: tex,
    color: p.sunColor,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.copy(p.dir).multiplyScalar(4100);
  halo.scale.setScalar(2600);
  const core = new THREE.Sprite(coreMat);
  core.position.copy(halo.position);
  core.scale.setScalar(820);
  group.add(halo, core);
  return group;
}

function createHazeBand(p) {
  const geo = new THREE.CylinderGeometry(5200, 5200, 1500, 48, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
    uniforms: {
      uColor: { value: p.horizon.clone().lerp(DUSK_HORIZON, 0.15 + p.warmth * 0.45) },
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
        float band = smoothstep(0.0, 0.4, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        gl_FragColor = vec4(uColor, band * uOpacity);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 520;
  mesh.frustumCulled = false;
  return mesh;
}

// ------------------------------------------------------------ main

/**
 * Build the sky, lights and atmosphere for the scene.
 *
 * @param {THREE.Scene} scene
 * @param {{ hour?: number }} [options] - optional time of day, 0-24.
 *   Defaults to DEFAULT_HOUR (golden hour). `hour` is clamped to daylight.
 * @returns {object} handle with the created objects and
 *   `update(dt)`, which drifts the clouds and twinkles the snow glitter.
 *   The scene looks fine without calling update - it just stays still.
 */
export function createSky(scene, options = {}) {
  const hour = Number.isFinite(options.hour) ? options.hour : DEFAULT_HOUR;
  const p = skyPalette(hour);

  const dome = createDome(p);
  scene.add(dome);

  scene.fog = new THREE.Fog(p.fog, 800, 5600);

  const hemi = new THREE.HemisphereLight(p.hemiSky, p.hemiGround, p.hemiIntensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(p.sunColor, p.sunIntensity);
  sun.position.copy(p.dir).multiplyScalar(1000);
  scene.add(sun);

  const fill = new THREE.DirectionalLight(p.fillColor, 0.22);
  fill.position.set(-p.dir.x * 400, 260, -p.dir.z * 400);
  scene.add(fill);

  const cloudHigh = createCloudLayer(p, { y: 1080, size: 9000, opacity: 0.45, seed: 3.7, speed: 0.004 });
  const cloudLow = createCloudLayer(p, { y: 760, size: 12000, opacity: 0.3, seed: 9.2, speed: 0.006 });
  scene.add(cloudHigh, cloudLow);

  const puffs = createPuffField();
  scene.add(puffs);

  const glitter = createSnowGlitter();
  scene.add(glitter);

  const flare = createSunFlare(p);
  scene.add(flare);

  const haze = createHazeBand(p);
  scene.add(haze);

  let elapsed = 0;
  const clouds = [cloudHigh, cloudLow];

  return {
    dome,
    sun,
    hemi,
    fill,
    clouds,
    puffs,
    glitter,
    flare,
    haze,
    palette: p,
    // Optional per-frame driver: cloud drift + glitter twinkle.
    update(dt = 0.016) {
      elapsed += Math.min(dt, 0.1);
      for (const cloud of clouds) cloud.material.uniforms.uTime.value = elapsed;
      glitter.material.uniforms.uTime.value = elapsed;
    },
    // Tear the whole sky down so another time of day can replace it.
    dispose() {
      for (const obj of [dome, hemi, sun, fill, cloudHigh, cloudLow, puffs, glitter, flare, haze]) {
        scene.remove(obj);
        obj.traverse?.((o) => {
          o.geometry?.dispose();
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          for (const m of mats) m.dispose();
        });
      }
      scene.fog = null;
    },
  };
}
