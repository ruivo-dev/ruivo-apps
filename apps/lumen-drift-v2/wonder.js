/**
 * wonder.js - the living-world layer for the open-world v2 slice (LD-061).
 *
 * Three cooperating systems, each procedural and each a fixed draw-call cost:
 *
 *   - Sky and light: one dome shader with a gradient, a sun disk + halo that
 *     share the directional light's direction, drifting FBM cloud banks,
 *     stars that fade in after dusk and a lightning flash term. A slow day
 *     cycle drives sky colours, sun/hemisphere intensity and fog colour.
 *   - Weather: a small state machine (clear -> breeze -> rain -> storm -> ...)
 *     blending cloud cover, wind and rain. Rain is one LineSegments pool
 *     wrapped around the camera; wind feeds the flight model as a gust.
 *   - Wildlife: instanced birds circling the valley landmarks, wings folded
 *     in the vertex shader, plus fireflies at night. One draw call each.
 *
 * Everything is optional dressing: the slice still plays if this module is
 * removed. URL params: ?day=0..1 pins the day phase, ?cycle=off freezes it,
 * ?weather=clear|breeze|rain|storm pins the weather.
 */
import { mulberry32 } from "../lumen-drift/world.js";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

const DAY_SECONDS = 480;
const WEATHER_CYCLE = [
  { name: "clear", hold: 26, cloud: 0.26, wind: 0.05, rain: 0 },
  { name: "breeze", hold: 18, cloud: 0.44, wind: 0.35, rain: 0 },
  { name: "rain", hold: 22, cloud: 0.74, wind: 0.6, rain: 0.65 },
  { name: "storm", hold: 14, cloud: 0.96, wind: 1, rain: 1 },
  { name: "rain", hold: 14, cloud: 0.7, wind: 0.55, rain: 0.55 },
];

const DAY_SKY = {
  top: [0x2f / 255, 0x6f / 255, 0xbe / 255],
  mid: [0x86 / 255, 0xb8 / 255, 0xe0 / 255],
  bot: [0xd8 / 255, 0xe6 / 255, 0xdc / 255],
};
const NIGHT_SKY = {
  top: [0x04 / 255, 0x07 / 255, 0x16 / 255],
  mid: [0x0a / 255, 0x12 / 255, 0x2c / 255],
  bot: [0x15 / 255, 0x20 / 255, 0x38 / 255],
};
const DUSK_SKY = [0xf2 / 255, 0x9a / 255, 0x5a / 255];
const DAY_SUN = [0xff / 255, 0xf2 / 255, 0xd8 / 255];
const DUSK_SUN = [0xff / 255, 0xb0 / 255, 0x70 / 255];

const SKY_VERTEX = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = `
  varying vec3 vDir;
  uniform vec3 top;
  uniform vec3 mid;
  uniform vec3 bot;
  uniform vec3 sunDir;
  uniform vec3 sunColor;
  uniform float sunGlow;
  uniform float cloud;
  uniform float cloudTime;
  uniform float starStrength;
  uniform float flash;
  uniform sampler2D uCloudTex;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 c = h > 0.12
      ? mix(mid, top, smoothstep(0.12, 0.65, h))
      : mix(bot, mid, smoothstep(-0.08, 0.12, h));

    float sd = max(dot(d, sunDir), 0.0);
    float disk = smoothstep(0.9992, 0.99975, sd);
    float halo = pow(sd, 24.0) * 0.35 + pow(sd, 6.0) * 0.12;
    c += sunColor * (disk * 1.6 + halo) * sunGlow;

    if (starStrength > 0.001 && h > 0.02) {
      vec2 sp = d.xz / (d.y + 0.35) * 60.0;
      vec2 cell = floor(sp);
      float rnd = hash21(cell);
      float star = step(0.995, rnd) * smoothstep(0.5, 0.0, length(fract(sp) - 0.5));
      c += vec3(star) * starStrength
        * (0.6 + 0.4 * sin(cloudTime * 2.0 + rnd * 40.0))
        * smoothstep(0.02, 0.25, h);
    }

    if (h > 0.015) {
      vec2 cp = d.xz / (d.y + 0.12) * 0.9 + vec2(cloudTime * 0.006, cloudTime * 0.002);
      // Two taps into one baked tileable field (R = broad, G = fine).
      float n = texture2D(uCloudTex, cp * 0.035).r;
      float n2 = texture2D(uCloudTex, cp * 0.078 + 0.31).g;
      float cover = smoothstep(1.0 - cloud, 1.05 - cloud * 0.55, n * 0.75 + n2 * 0.35);
      cover *= smoothstep(0.015, 0.14, h);
      // Thick overcast is dark and flat; thin cloud edges stay bright. The
      // sun-facing rim catches the sun colour so the storm still has depth.
      float shade = mix(0.92, 0.38, cover) * mix(0.32, 1.0, smoothstep(-0.15, 0.5, sunDir.y));
      vec3 cloudCol = vec3(0.66, 0.72, 0.8) * shade;
      cloudCol += sunColor * pow(sd, 5.0) * 0.22 * (1.0 - cover * 0.5);
      c = mix(c, cloudCol, cover * 0.85);
    }

    c += vec3(flash);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function lerpColor(out, a, b, t) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

// One tileable noise field baked on a canvas: R = broad fbm, G = fine fbm,
// B = very broad mask. Sampled instead of doing the noise math per pixel.
function bakeCloudTexture(THREE, rng, size = 256) {
  function lattice(cells) {
    const grid = new Float32Array(cells * cells);
    for (let i = 0; i < grid.length; i++) grid[i] = rng();
    const at = (x, y) => grid[((y % cells) + cells) % cells * cells + (((x % cells) + cells) % cells)];
    return (gx, gy) => {
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      const fx = gx - x0, fy = gy - y0;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      const top = a + (b - a) * sx;
      const bot = c + (d - c) * sx;
      return top + (bot - top) * sy;
    };
  }
  const octaves = (base) => {
    const layers = [lattice(base), lattice(base * 2), lattice(base * 4)];
    return (x, y) => layers[0](x, y) * 0.55 + layers[1](x, y) * 0.3 + layers[2](x, y) * 0.15;
  };
  const broad = octaves(3);
  const fine = octaves(6);
  const mask = octaves(2);
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const ctx = cv.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 18, v = (y / size) * 18;
      const o = (y * size + x) * 4;
      img.data[o] = Math.round(broad(u, v) * 255);
      img.data[o + 1] = Math.round(fine(u, v) * 255);
      img.data[o + 2] = Math.round(mask(u * 0.5, v * 0.5) * 255);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export function createWonder(options = {}) {
  const THREE = options.THREE;
  if (!THREE) throw new Error("wonder: THREE namespace required");
  const scene = options.scene;
  const camera = options.camera;
  const sun = options.sun;
  const hemi = options.hemi;
  const groundAt = typeof options.groundAt === "function" ? options.groundAt : () => 0;
  const params = options.params || new URLSearchParams();
  const quality = options.quality || "mid";
  const rng = mulberry32(((options.seed || 1) ^ 0x77_0d3e) >>> 0);

  const counts = quality === "low"
    ? { rain: 260, birds: 16, fireflies: 60 }
    : quality === "high"
      ? { rain: 520, birds: 30, fireflies: 120 }
      : { rain: 420, birds: 24, fireflies: 90 };

  // ---------- Sky dome ----------
  const cloudTex = bakeCloudTexture(THREE, rng);
  const skyUniforms = {
    top: { value: new THREE.Color(DAY_SKY.top[0], DAY_SKY.top[1], DAY_SKY.top[2]) },
    mid: { value: new THREE.Color(DAY_SKY.mid[0], DAY_SKY.mid[1], DAY_SKY.mid[2]) },
    bot: { value: new THREE.Color(DAY_SKY.bot[0], DAY_SKY.bot[1], DAY_SKY.bot[2]) },
    sunDir: { value: new THREE.Vector3(-0.45, 0.8, 0.35).normalize() },
    sunColor: { value: new THREE.Color(1, 0.95, 0.85) },
    sunGlow: { value: 1 },
    cloud: { value: 0.3 },
    cloudTime: { value: 0 },
    starStrength: { value: 0 },
    flash: { value: 0 },
    uCloudTex: { value: cloudTex },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2600, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
    }),
  );
  sky.frustumCulled = false;
  scene.add(sky);

  // ---------- Day cycle ----------
  let dayPhase = 0.22;
  if (params.has("day")) {
    const pinned = Number(params.get("day"));
    if (Number.isFinite(pinned)) dayPhase = ((pinned % 1) + 1) % 1;
  }
  const cycleOn = params.get("cycle") !== "off";
  const sunDir = skyUniforms.sunDir.value;
  const dayColor = { top: [...DAY_SKY.top], mid: [...DAY_SKY.mid], bot: [...DAY_SKY.bot] };
  const skyTop = [0, 0, 0];
  const skyMid = [0, 0, 0];
  const skyBot = [0, 0, 0];
  let dayFactor = 1;
  let duskFactor = 0;
  let nightFactor = 0;

  // ---------- Weather ----------
  const pinnedWeather = params.get("weather");
  let weatherIndex = 0;
  let weatherHold = WEATHER_CYCLE[0].hold;
  let weatherName = WEATHER_CYCLE[0].name;
  const weatherNow = { cloud: 0.26, wind: 0.05, rain: 0 };
  let windAngle = rng() * TAU;
  const gust = { x: 0, y: 0, z: 0 };
  if (pinnedWeather) {
    const found = WEATHER_CYCLE.find((w) => w.name === pinnedWeather);
    if (found) {
      weatherName = found.name;
      weatherNow.cloud = found.cloud;
      weatherNow.wind = found.wind;
      weatherNow.rain = found.rain;
      weatherIndex = WEATHER_CYCLE.indexOf(found);
    }
  }

  // ---------- Rain (one LineSegments pool wrapped around the camera) ----------
  const rainPos = new Float32Array(counts.rain * 2 * 3);
  const rainDrops = [];
  for (let i = 0; i < counts.rain; i++) {
    rainDrops.push({
      x: (rng() - 0.5) * 120,
      y: rng() * 60,
      z: (rng() - 0.5) * 120,
      speed: 45 + rng() * 30,
    });
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xbcd6ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);

  // ---------- Birds (one InstancedMesh, wings folded in the shader) ----------
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, 0, -1.25, 0.16, 0.38, -0.34, 0, -0.26,
    0, 0, 0, 1.25, 0.16, 0.38, 0.34, 0, -0.26,
  ], 3));
  birdGeo.computeVertexNormals();
  const birdMat = new THREE.MeshBasicMaterial({
    color: 0x2b3340,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const birdUniform = { value: 0 };
  birdMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = birdUniform;
    shader.vertexShader = "uniform float uTime;\nattribute float aPhase;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n  transformed.y += abs(transformed.x) * sin(uTime * 7.0 + aPhase) * 0.55;",
    );
  };
  const birds = new THREE.InstancedMesh(birdGeo, birdMat, counts.birds);
  birds.frustumCulled = false;
  const birdPhase = new Float32Array(counts.birds);
  const birdPlan = [];
  {
    const anchorX = options.anchor ? options.anchor.x : 0;
    const anchorZ = options.anchor ? options.anchor.z : 0;
    const flocks = [
      { x: anchorX + 26, z: anchorZ - 22, y: 46, r: 30, speed: 0.16 },
      { x: anchorX - 34, z: anchorZ + 30, y: 64, r: 42, speed: -0.12 },
      { x: anchorX + 8, z: anchorZ + 54, y: 38, r: 24, speed: 0.2 },
    ];
    for (let i = 0; i < counts.birds; i++) {
      const flock = flocks[i % flocks.length];
      birdPhase[i] = rng() * TAU;
      birdPlan.push({
        flock,
        offset: (i / counts.birds) * TAU,
        wobble: rng() * TAU,
      });
    }
    birdGeo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(birdPhase, 1));
  }
  scene.add(birds);

  // ---------- Fireflies at night (one Points pool) ----------
  const fireflyPos = new Float32Array(counts.fireflies * 3);
  const fireflySeeds = [];
  for (let i = 0; i < counts.fireflies; i++) {
    fireflySeeds.push({
      x: (rng() - 0.5) * 90,
      z: (rng() - 0.5) * 90,
      y: 2 + rng() * 9,
      phase: rng() * TAU,
      speed: 0.3 + rng() * 0.5,
    });
  }
  const fireflyGeo = new THREE.BufferGeometry();
  fireflyGeo.setAttribute("position", new THREE.BufferAttribute(fireflyPos, 3));
  const fireflyMat = new THREE.PointsMaterial({
    color: 0xffd98a,
    size: 0.55,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
  fireflies.frustumCulled = false;
  fireflies.visible = false;
  scene.add(fireflies);

  // ---------- Lightning ----------
  let flash = 0;
  let strikeTimer = 4 + rng() * 4;

  // ---------- Per-frame update ----------
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler(0, 0, 0, "YXZ");
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  function updateWeather(dt) {
    if (!pinnedWeather) {
      weatherHold -= dt;
      if (weatherHold <= 0) {
        weatherIndex = (weatherIndex + 1) % WEATHER_CYCLE.length;
        weatherHold = WEATHER_CYCLE[weatherIndex].hold;
        weatherName = WEATHER_CYCLE[weatherIndex].name;
      }
    }
    const target = pinnedWeather
      ? weatherNow
      : WEATHER_CYCLE[weatherIndex];
    const k = 1 - Math.exp(-0.6 * dt);
    weatherNow.cloud += (target.cloud - weatherNow.cloud) * k;
    weatherNow.wind += (target.wind - weatherNow.wind) * k;
    weatherNow.rain += (target.rain - weatherNow.rain) * k;
    windAngle += dt * (0.05 + weatherNow.wind * 0.15);
    const strength = weatherNow.wind * 9;
    gust.x = Math.cos(windAngle) * strength;
    gust.z = Math.sin(windAngle) * strength;
    if (weatherNow.rain > 0.85) {
      strikeTimer -= dt;
      if (strikeTimer <= 0) {
        flash = 1;
        strikeTimer = 3.5 + rng() * 5;
      }
    }
    flash *= Math.exp(-5.5 * dt);
  }

  function updateSky(dt) {
    if (cycleOn && dt > 0) dayPhase = (dayPhase + dt / DAY_SECONDS) % 1;
    // Phase 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight.
    const angle = dayPhase * TAU;
    const elevation = Math.sin(angle);
    const azimuth = Math.cos(angle);
    sunDir.set(azimuth * 0.8, elevation, 0.42 + azimuth * 0.18).normalize();
    dayFactor = smoothstep(-0.08, 0.18, elevation);
    duskFactor = (1 - smoothstep(0.06, 0.45, Math.abs(elevation))) * dayFactor;
    nightFactor = 1 - dayFactor;

    lerpColor(skyTop, NIGHT_SKY.top, DAY_SKY.top, dayFactor);
    lerpColor(skyMid, NIGHT_SKY.mid, DAY_SKY.mid, dayFactor);
    lerpColor(skyBot, NIGHT_SKY.bot, DAY_SKY.bot, dayFactor);
    // Warm the horizon near sunrise/sunset, strongest toward the sun side.
    const warm = duskFactor * 0.55;
    skyBot[0] += (DUSK_SKY[0] - skyBot[0]) * warm;
    skyBot[1] += (DUSK_SKY[1] - skyBot[1]) * warm;
    skyBot[2] += (DUSK_SKY[2] - skyBot[2]) * warm;
    skyMid[0] += (DUSK_SKY[0] - skyMid[0]) * warm * 0.35;
    skyMid[1] += (DUSK_SKY[1] - skyMid[1]) * warm * 0.35;
    skyMid[2] += (DUSK_SKY[2] - skyMid[2]) * warm * 0.35;
    skyUniforms.top.value.setRGB(skyTop[0], skyTop[1], skyTop[2]);
    skyUniforms.mid.value.setRGB(skyMid[0], skyMid[1], skyMid[2]);
    skyUniforms.bot.value.setRGB(skyBot[0], skyBot[1], skyBot[2]);
    skyUniforms.sunColor.value.setRGB(
      DAY_SUN[0] + (DUSK_SUN[0] - DAY_SUN[0]) * duskFactor,
      DAY_SUN[1] + (DUSK_SUN[1] - DAY_SUN[1]) * duskFactor,
      DAY_SUN[2] + (DUSK_SUN[2] - DAY_SUN[2]) * duskFactor,
    );
    skyUniforms.sunGlow.value = 0.25 + dayFactor * 1.1;
    skyUniforms.starStrength.value = smoothstep(0.55, 1, nightFactor) * 0.9;
    skyUniforms.flash.value = flash * 0.55;

    if (sun) {
      // Anchor the light (and its shadow frustum) around the viewer so the
      // shadow map spends its texels where the player can see them.
      sun.position.copy(camera.position).addScaledVector(sunDir, 400);
      if (sun.target) {
        sun.target.position.copy(camera.position);
        sun.target.updateMatrixWorld();
      }
      sun.intensity = 0.08 + dayFactor * 1.52 + flash * 0.6;
      sun.color.setRGB(
        DAY_SUN[0] + (DUSK_SUN[0] - DAY_SUN[0]) * duskFactor,
        DAY_SUN[1] + (DUSK_SUN[1] - DAY_SUN[1]) * duskFactor,
        DAY_SUN[2] + (DUSK_SUN[2] - DAY_SUN[2]) * duskFactor,
      );
    }
    if (hemi) {
      hemi.intensity = 0.3 + dayFactor * 0.55 + flash * 0.5;
      hemi.color.setRGB(
        0.55 + dayFactor * 0.3,
        0.62 + dayFactor * 0.3,
        0.78 + dayFactor * 0.22,
      );
    }
    if (scene.fog) {
      // Fog tracks the horizon so distant ridges dissolve into the sky.
      scene.fog.color.setRGB(
        (skyBot[0] * 0.55 + skyMid[0] * 0.45) * 0.92,
        (skyBot[1] * 0.55 + skyMid[1] * 0.45) * 0.92,
        (skyBot[2] * 0.55 + skyMid[2] * 0.45) * 0.92,
      );
    }
  }

  function updateRain(dt) {
    const visible = weatherNow.rain > 0.02;
    rain.visible = visible;
    if (!visible) return;
    rainMat.opacity = 0.15 + 0.3 * weatherNow.rain;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const spanXZ = 120;
    const spanY = 60;
    const fall = 0.6 + 0.6 * weatherNow.rain;
    for (let i = 0; i < rainDrops.length; i++) {
      const drop = rainDrops[i];
      drop.y -= (drop.speed + 25) * dt * fall;
      drop.x += gust.x * dt * 0.45;
      drop.z += gust.z * dt * 0.45;
      const wx = (((drop.x - cx + spanXZ / 2) % spanXZ) + spanXZ) % spanXZ - spanXZ / 2 + cx;
      const wy = (((drop.y - cy + spanY / 2) % spanY) + spanY) % spanY - spanY / 2 + cy;
      const wz = (((drop.z - cz + spanXZ / 2) % spanXZ) + spanXZ) % spanXZ - spanXZ / 2 + cz;
      const o = i * 6;
      rainPos[o] = wx;
      rainPos[o + 1] = wy;
      rainPos[o + 2] = wz;
      rainPos[o + 3] = wx - gust.x * 0.035;
      rainPos[o + 4] = wy - 1.7;
      rainPos[o + 5] = wz - gust.z * 0.035;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  function updateBirds(tSec, dt) {
    birdUniform.value = tSec;
    for (let i = 0; i < birdPlan.length; i++) {
      const plan = birdPlan[i];
      const f = plan.flock;
      const angle = plan.offset + tSec * f.speed;
      _p.set(
        f.x + Math.cos(angle) * f.r,
        f.y + Math.sin(tSec * 0.7 + plan.wobble) * 3.5 + Math.sin(angle * 2 + plan.wobble) * 1.6,
        f.z + Math.sin(angle) * f.r,
      );
      const heading = angle + (f.speed > 0 ? Math.PI / 2 : -Math.PI / 2);
      _e.set(0, heading, Math.sin(tSec * 0.9 + plan.wobble) * 0.35, "YXZ");
      _q.setFromEuler(_e);
      _m.compose(_p, _q, _s);
      birds.setMatrixAt(i, _m);
    }
    birds.instanceMatrix.needsUpdate = true;
  }

  function updateFireflies(tSec) {
    const strength = smoothstep(0.45, 0.9, nightFactor);
    fireflies.visible = strength > 0.02;
    fireflyMat.opacity = strength * 0.8;
    if (!fireflies.visible) return;
    for (let i = 0; i < fireflySeeds.length; i++) {
      const s = fireflySeeds[i];
      const x = camera.position.x + s.x + Math.sin(tSec * s.speed + s.phase) * 4;
      const z = camera.position.z + s.z + Math.cos(tSec * s.speed * 0.8 + s.phase) * 4;
      fireflyPos[i * 3] = x;
      fireflyPos[i * 3 + 1] = groundAt(x, z) + s.y + Math.sin(tSec * 1.3 + s.phase) * 0.8;
      fireflyPos[i * 3 + 2] = z;
    }
    fireflyGeo.attributes.position.needsUpdate = true;
  }

  function update(tSec, dt) {
    const step = Math.max(0, Number(dt) || 0);
    updateWeather(step);
    updateSky(step);
    skyUniforms.cloud.value = clamp(weatherNow.cloud + Math.sin(tSec * 0.02) * 0.05, 0.05, 1);
    skyUniforms.cloudTime.value = tSec;
    sky.position.copy(camera.position);
    updateRain(step);
    updateBirds(tSec, step);
    updateFireflies(tSec);
  }

  // Snap helper for tests/demos: pin the weather and apply it immediately.
  function setWeather(name) {
    const found = WEATHER_CYCLE.find((w) => w.name === name);
    if (!found) return false;
    weatherName = found.name;
    weatherNow.cloud = found.cloud;
    weatherNow.wind = found.wind;
    weatherNow.rain = found.rain;
    if (name === "storm") flash = 0.25;
    return true;
  }

  function stats() {
    return {
      weather: weatherName,
      cloud: Math.round(weatherNow.cloud * 100) / 100,
      rain: Math.round(weatherNow.rain * 100) / 100,
      wind: Math.round(weatherNow.wind * 100) / 100,
      gust: { x: Math.round(gust.x * 10) / 10, z: Math.round(gust.z * 10) / 10 },
      dayPhase: Math.round(dayPhase * 1000) / 1000,
      day: Math.round(dayFactor * 100) / 100,
      stars: Math.round(skyUniforms.starStrength.value * 100) / 100,
      flash: Math.round(flash * 100) / 100,
      birds: counts.birds,
      rainDrops: rain.visible ? counts.rain : 0,
      fireflies: fireflies.visible ? counts.fireflies : 0,
    };
  }

  update(0, 0);

  return {
    sky,
    gust,
    setWeather,
    stats,
    update,
    get noiseTexture() { return cloudTex; },
    get rain() { return weatherNow.rain; },
    get wind() { return weatherNow.wind; },
    get skyUniforms() { return skyUniforms; },
    get dayPhase() { return dayPhase; },
    setDayPhase(value) {
      const n = Number(value);
      if (Number.isFinite(n)) dayPhase = ((n % 1) + 1) % 1;
    },
  };
}
