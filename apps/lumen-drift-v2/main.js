/**
 * Lumen Drift — Open World v2 vertical slice (LD-052) on Three.js r187.
 *
 * One playable valley assembled from the merged wave-1 modules:
 *   terrain2.js    chunked streaming heightfield, valley carving, 280u ceiling
 *   placement2.js  grammar-placed hamlet (6 houses), vista shrine, mega
 *                  mooring + flying house (24u spire, tethers, slow drift)
 *   flora v2       LD-047 LOD-ring flora (procedural + CC0 library assets)
 *   explore2.js    31-entry atlas, discoveries, optional suggested routes
 *   flight v2      free flight with thermals + altitude camera/fog
 *
 * Free exploration only — no corridor, no forced objective. One gentle
 * first-discovery goal appears as a light in the sky; after that it is up to
 * the player (the atlas lists optional routes).
 *
 * URL params: ?quality=low|mid|high  ?paused=1  ?fresh=1
 * Debug hook: window.__lumenV2 (setView, teleport, settle, step, renderOnce,
 * getStats, explore, targets, atlasEntries).
 */
import * as THREE from "../lumen-drift/three.module.min.js";
import { createControls } from "../lumen-drift/controls.js";
import { mulberry32 } from "../lumen-drift/world.js";
import {
  createTerrain2, WATER_LEVEL, FLIGHT_CEILING, TILE_SIZE, WORLD_RADIUS, altitudeBandAt,
} from "../lumen-drift/terrain2.js";
import { findHamlet, findPlot, TIERS } from "../lumen-drift/placement2.js";
import { createExploration, EXPLORE_CELL } from "../lumen-drift/explore2.js";
import {
  MeshBuilder, PALETTE, GLOW, buildHouse, buildShrine, buildMooringSpire,
  buildFlyingHouse, buildShip, SHIP_SCALE, MOORING_ANCHORS, FLYING_ATTACH_POINTS,
} from "./models.js";
import { createFloraPrototype } from "./flora-prototype.js";
import { createTerrainAdapter } from "./terrain-adapter.js";
import { createWonder } from "./wonder.js";
import { createRiverWater } from "./water.js";
import { createPost } from "./post.js";
import { REGION_HEX } from "../lumen-drift/world.js";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

const params = new URLSearchParams(location.search);
const PROFILES = {
  low: { radius: 440, segs: [16, 8, 4], pixelRatio: 1, shadow: 1024 },
  mid: { radius: 560, segs: [24, 12, 6], pixelRatio: 1.5, shadow: 1024 },
  high: { radius: 650, segs: [28, 14, 7], pixelRatio: 2, shadow: 2048 },
  ultra: { radius: 820, segs: [36, 18, 9], pixelRatio: 2, shadow: 2048 },
};
// Default to the desktop profile on a wide viewport; phones and the
// deterministic headless gate stay on mid unless asked otherwise.
const profileName = PROFILES[params.get("quality")]
  ? params.get("quality")
  : (typeof innerWidth === "number" && innerWidth >= 900 ? "high" : "mid");
const P = PROFILES[profileName];

const SCALE = {
  ceiling: FLIGHT_CEILING,
  fogNearValley: 130, fogNearSky: 380,
  fogFarSky: 1120,
  cameraFarValley: 3000, cameraFarSky: 5200,
  chaseValley: 8.5, chaseSky: 16, chaseSpeed: 4,
  streamGrow: 0.35,
};

// ---------------------------------------------------------------------------
// Renderer / scene / sky / camera
// ---------------------------------------------------------------------------
const canvas = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, P.pixelRatio));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// The sun and the structures are near-static: refresh the shadow map only
// when the viewer has moved or the sun has turned, never every frame.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;

// Adaptive resolution: hold a frame-time budget by scaling the backing store,
// not by dropping content. 1 = the profile's pixel ratio, 0.6 = floor.
const MAX_DPR = Math.min(devicePixelRatio || 1, P.pixelRatio);
let renderScale = 1;
function applyRenderScale() {
  renderer.setPixelRatio(Math.max(0.6, MAX_DPR * renderScale));
  renderer.setSize(innerWidth, innerHeight, false);
}
let perfAcc = 0;
let perfFrames = 0;
function adaptQuality(dt) {
  perfAcc += dt;
  perfFrames++;
  if (perfAcc < 2) return;
  const avg = perfAcc / perfFrames;
  perfAcc = 0;
  perfFrames = 0;
  const next = avg > 0.028 ? renderScale - 0.1 : avg < 0.016 ? renderScale + 0.05 : renderScale;
  const clamped = Math.max(0.6, Math.min(1, next));
  if (Math.abs(clamped - renderScale) > 0.001) {
    renderScale = clamped;
    applyRenderScale();
  }
}

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc9d7dc, SCALE.fogNearValley, P.radius * 1.18);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, SCALE.cameraFarValley);

const controls = createControls({ canvas });
document.body.classList.add("playing");

// Desktop post chain (bloom + grade + vignette). Off on the mid/low gate
// profile and with ?post=off; forced on with ?post=on.
const postEnabled = params.get("post") === "on"
  || (params.get("post") !== "off" && (profileName === "high" || profileName === "ultra"));
const post = postEnabled ? createPost({ THREE, renderer, scene, camera }) : null;
function renderFrame() {
  if (post) post.render();
  else renderer.render(scene, camera);
}

const hemi = new THREE.HemisphereLight(0xd8ecff, 0x4a6b4f, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 2.0);
sun.position.set(-0.45, 0.8, 0.35).multiplyScalar(600);
sun.castShadow = true;
sun.shadow.mapSize.set(P.shadow, P.shadow);
sun.shadow.camera.left = -85;
sun.shadow.camera.right = 85;
sun.shadow.camera.top = 85;
sun.shadow.camera.bottom = -85;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 500;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.6;
scene.add(sun);
scene.add(sun.target);

// ---------------------------------------------------------------------------
// Terrain + grammar placements (placement2 on the terrain2 query contract)
// ---------------------------------------------------------------------------
const terrain = createTerrain2();

// Stage: the moss-band stretch of the river valley (z ~ 220): one hamlet, one
// vista shrine downstream, one mega mooring spire upstream on the shoulder.
const STAGE_Z = 220;
const placed = [];
const hamlet = findHamlet(terrain.riverCenterX(STAGE_Z) + 14, STAGE_Z, {
  world: terrain, count: 6, hamletId: "hamlet:ld052",
});
for (let i = 0; i < hamlet.plots.length; i++) {
  const p = hamlet.plots[i];
  placed.push({ id: "hamlet:" + i, tier: "midi", x: p.x, z: p.z, hamletId: hamlet.hamletId });
}
const mooring = findPlot(terrain.riverCenterX(STAGE_Z - 130) - 32, STAGE_Z - 130, "mega", {
  world: terrain, placed, explicitMooring: true, attempts: 160, searchRadius: 80, seedIndex: 2,
});
if (mooring) placed.push({ id: "mooring", tier: "mega", x: mooring.x, z: mooring.z });
const shrine = findPlot(terrain.riverCenterX(STAGE_Z + 90) + 26, STAGE_Z + 90, "mini", {
  world: terrain, placed, attempts: 140, searchRadius: 60, seedIndex: 1,
});
if (!hamlet.center || !mooring || !shrine) {
  throw new Error("lumen-drift-v2: grammar placement failed (hamlet/shrine/mooring)");
}
const plots = hamlet.plots.concat([mooring, shrine]);

// Pad flattening blended into the terrain (same rule as the LD-048 prototype).
const PAD_BLEND = 2.2;
function groundAt(x, z) {
  let h = terrain.heightAt(x, z);
  for (let i = 0; i < plots.length; i++) {
    const p = plots[i];
    const r = p.padRadius;
    const dx = x - p.x, dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    const outer = r + PAD_BLEND;
    if (d2 >= outer * outer) continue;
    const d = Math.sqrt(d2);
    const w = d <= r ? 1 : 1 - smoothstep(r, outer, d);
    h += (p.padHeight - h) * w;
  }
  return h;
}

// Living world: sky, day cycle, weather and wildlife (wonder.js).
const wonder = createWonder({
  THREE, scene, camera, sun, hemi, groundAt, params, quality: profileName,
  seed: terrain.seed, anchor: hamlet.center,
});

// ---------------------------------------------------------------------------
// Chunked terrain streaming (from experiments/world2, pads included)
// ---------------------------------------------------------------------------
const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
// Multi-scale surface detail in the fragment shader (no extra draw calls):
// world-space grain and patches break the flat vertex colour, steep faces
// cool toward rock, and a damp band just above the waterline darkens the
// bank. Adapted from the landscape-texturing skill notes.
terrainMat.onBeforeCompile = (shader) => {
  shader.uniforms.uWaterLevel = { value: WATER_LEVEL };
  shader.uniforms.uDetail = { value: wonder.noiseTexture };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNormal;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  vWNormal = normalize(mat3(modelMatrix) * normal);');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vWPos;
      varying vec3 vWNormal;
      uniform float uWaterLevel;
      uniform sampler2D uDetail;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float thSlope = 1.0 - clamp(vWNormal.y, 0.0, 1.0);
      // Two taps into the baked tileable field (G = fine, R = broad) instead
      // of per-pixel fbm: foot-scale grain plus a slow hue patch.
      float thGrain = texture2D(uDetail, vWPos.xz * 0.06).g;
      float thPatch = texture2D(uDetail, vWPos.xz * 0.008).r;
      diffuseColor.rgb *= 0.78 + 0.42 * thGrain;
      diffuseColor.rgb *= mix(vec3(0.8, 0.9, 0.86), vec3(1.08, 1.02, 0.94), thPatch);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.82, 0.8, 0.78), smoothstep(0.35, 0.75, thSlope));
      float thWet = 1.0 - smoothstep(0.2, 2.6, vWPos.y - uWaterLevel);
      diffuseColor.rgb *= 1.0 - thWet * 0.28;`)
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      // Relief from the same baked field: perturb the world normal with the
      // local gradient of the fine channel, then return to view space. This is
      // what stops the slopes reading as smooth plastic.
      vec2 thUv = vWPos.xz * 0.06;
      float thE = 0.35;
      float thH0 = texture2D(uDetail, thUv).g;
      float thHx = texture2D(uDetail, thUv + vec2(thE * 0.06, 0.0)).g;
      float thHz = texture2D(uDetail, thUv + vec2(0.0, thE * 0.06)).g;
      vec3 thWN = normalize(vWNormal + vec3(thH0 - thHx, 0.0, thH0 - thHz) * 2.2);
      normal = normalize((viewMatrix * vec4(thWN, 0.0)).xyz);
`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.45, thWet);`);
};
const tiles = new Map();
const buildQueue = [];

const C = (hex) => new THREE.Color(hex);
const COL = {
  sand: C(0xc9b78a), bed: C(0x8a7a5c), grass: C(0x5d8a4a), dry: C(0x9aa05e),
  rock: C(0x80776c), scree: C(0x9a938a), snow: C(0xf4f7fa), forest: C(0x3d6b3a),
};
const REGION_COLORS = REGION_HEX.map((hex) => new THREE.Color(hex));
const REGION_GROUND = [0x497a3f, 0x8b86b8, 0xb07a44, 0x4c8f86].map((hex) => new THREE.Color(hex));
const tmpCol = new THREE.Color();
function vertexColor(x, z, h, slope, out) {
  const region = terrain.regionAt(x, z);
  let snowMask = 0;
  if (h < WATER_LEVEL + 0.4) tmpCol.copy(COL.bed);
  else if (h < WATER_LEVEL + 1.6) tmpCol.copy(COL.sand);
  else {
    const w = region.weights;
    let gr = 0, gg = 0, gb = 0, pr = 0, pg = 0, pb = 0;
    for (let i = 0; i < 4; i++) {
      const gc = REGION_GROUND[i], pc = REGION_COLORS[i], wi = w[i];
      gr += gc.r * wi; gg += gc.g * wi; gb += gc.b * wi;
      pr += pc.r * wi; pg += pc.g * wi; pb += pc.b * wi;
    }
    const kr = Math.min(1, Math.max(0, (h - 76) / 74));
    tmpCol.setRGB(gr, gg, gb);
    tmpCol.lerp(COL.forest, 0.18 * Math.max(0, 1 - Math.abs(h - 22) / 22));
    tmpCol.lerp(COL.dry, Math.min(0.35, Math.max(0, (12 - h) / 24) * 0.35));
    tmpCol.lerp(COL.rock, kr);
    if (slope > 0.45) tmpCol.lerp(COL.rock, Math.min(1, (slope - 0.45) * 1.1));
    if (slope > 1.0) tmpCol.lerp(COL.scree, Math.min(0.7, (slope - 1.0) * 0.8));
    if (h > 148 && slope < 0.9) {
      snowMask = Math.min(1, (h - 148) / 32);
      tmpCol.lerp(COL.snow, snowMask);
    }
    const regionMix = 0.3 * (1 - snowMask * 0.85) * (1 - Math.min(0.5, Math.max(0, slope - 0.8) * 0.35));
    tmpCol.r += (pr - tmpCol.r) * regionMix;
    tmpCol.g += (pg - tmpCol.g) * regionMix;
    tmpCol.b += (pb - tmpCol.b) * regionMix;
  }
  const t = region.tint;
  out[0] = tmpCol.r * t[0]; out[1] = tmpCol.g * t[1]; out[2] = tmpCol.b * t[2];
}

// Slice streaming tile: 2x the terrain2 base tile (192u) so the far field is
// ~1/4 the draw calls of the LD-046 preview; near tiles are still 8u quads.
const STILE = TILE_SIZE * 2;
function buildTile(cx, cz, segs) {
  const x0 = cx * STILE, z0 = cz * STILE;
  const step = STILE / segs;
  const n = segs + 1;
  const positions = new Float32Array(n * n * 3);
  const colors = new Float32Array(n * n * 3);
  const heights = new Float32Array(n * n);
  const rgb = [0, 0, 0];
  let p = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const h = groundAt(x, z);
      heights[p] = h;
      positions[p * 3] = x; positions[p * 3 + 1] = h; positions[p * 3 + 2] = z;
      p++;
    }
  }
  p = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const il = i > 0 ? i - 1 : i, ir = i < n - 1 ? i + 1 : i;
      const ju = j > 0 ? j - 1 : j, jd = j < n - 1 ? j + 1 : j;
      const gx = (heights[j * n + ir] - heights[j * n + il]) / Math.max(step, (ir - il) * step);
      const gz = (heights[jd * n + i] - heights[ju * n + i]) / Math.max(step, (jd - ju) * step);
      vertexColor(x, z, heights[p], Math.hypot(gx, gz), rgb);
      colors[p * 3] = rgb[0]; colors[p * 3 + 1] = rgb[1]; colors[p * 3 + 2] = rgb[2];
      p++;
    }
  }
  const idx = new Uint32Array(segs * segs * 6);
  let q = 0;
  for (let j = 0; j < segs; j++) for (let i = 0; i < segs; i++) {
    const a = j * n + i, b = a + 1, c2 = a + n, d = c2 + 1;
    idx[q++] = a; idx[q++] = c2; idx[q++] = b;
    idx[q++] = b; idx[q++] = c2; idx[q++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.name = "tile";
  scene.add(mesh);
  return mesh;
}

function lodSegs(dist) {
  const edge = dist - STILE / 2;
  return edge <= 150 ? P.segs[0] : edge <= 330 ? P.segs[1] : P.segs[2];
}
let streamTimer = 0;
function streamRadius() {
  return P.radius * (1 + SCALE.streamGrow * state.altitudeSmooth);
}
function streamUpdate(force) {
  const px = state.pos.x, pz = state.pos.z;
  const radius = streamRadius();
  const want = new Set();
  const range = Math.ceil(radius / STILE);
  const ccx = Math.floor(px / STILE), ccz = Math.floor(pz / STILE);
  const needed = [];
  for (let cz = ccz - range; cz <= ccz + range; cz++) {
    for (let cx = ccx - range; cx <= ccx + range; cx++) {
      const tcx = cx * STILE + STILE / 2, tcz = cz * STILE + STILE / 2;
      const dist = Math.hypot(tcx - px, tcz - pz);
      if (dist > radius) continue;
      const key = cx + "," + cz;
      want.add(key);
      if (!tiles.has(key)) needed.push({ cx, cz, dist, key });
    }
  }
  for (const [key, mesh] of tiles) {
    if (!want.has(key)) {
      scene.remove(mesh); mesh.geometry.dispose(); tiles.delete(key);
    }
  }
  needed.sort((a, b) => a.dist - b.dist);
  buildQueue.length = 0;
  for (const nd of needed) buildQueue.push(nd);
  if (force) drainQueue(Infinity);
}
function drainQueue(budget) {
  let built = 0;
  while (buildQueue.length && built < budget) {
    const nd = buildQueue.shift();
    if (tiles.has(nd.key)) continue;
    tiles.set(nd.key, buildTile(nd.cx, nd.cz, lodSegs(nd.dist)));
    built++;
  }
  return built;
}
const settled = () => buildQueue.length === 0;

const river = createRiverWater({ THREE, radius: P.radius, level: WATER_LEVEL, wonder });
const water = river.mesh;
scene.add(water);

// ---------------------------------------------------------------------------
// Structures: pads, hamlet street + houses, shrine, mooring spire, flying house
// ---------------------------------------------------------------------------
const yAxis = new THREE.Vector3(0, 1, 0);
const opaqueMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const glowMat = new THREE.MeshBasicMaterial({
  vertexColors: true, transparent: true, opacity: 0.9,
  blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
});
const opaqueBuilder = new MeshBuilder(THREE);
const glowBuilder = new MeshBuilder(THREE);

function poseMatrix(x, y, z, yaw = 0, scale = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(yAxis, yaw);
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(scale, scale, scale));
  return m;
}
function addPad(p, surfaceHex, rimHex) {
  const r = p.padRadius;
  let minH = Infinity;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    minH = Math.min(minH, terrain.heightAt(p.x + Math.cos(a) * (r + 0.7), p.z + Math.sin(a) * (r + 0.7)));
  }
  const bottom = Math.min(minH - 1.4, p.padHeight - Math.max(2.2, p.skirtDepth + 1.0));
  const h = p.padHeight - bottom;
  opaqueBuilder.withBase(poseMatrix(p.x, 0, p.z), () => {
    opaqueBuilder.cyl(r, r, 0.14, 26, surfaceHex, { y: p.padHeight - 0.03 });
    opaqueBuilder.torus(r + 0.05, 0.2, 6, 26, rimHex, { y: p.padHeight + 0.02, rx: Math.PI / 2 });
    opaqueBuilder.cyl(r + 0.28, r + 1.15, h, 22, PALETTE.earthDark, { y: p.padHeight - h / 2 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.4;
      opaqueBuilder.box(0.92, 0.5, 0.56, i % 2 ? PALETTE.stone : PALETTE.stoneDark, {
        x: Math.cos(a) * (r + 0.12), y: p.padHeight - 0.12, z: Math.sin(a) * (r + 0.12), ry: -a,
      });
    }
    opaqueBuilder.box(1.8, 0.06, 1.1, PALETTE.stoneWarm, { x: r * 0.45, y: p.padHeight + 0.05, z: r * 0.42, ry: 0.5 });
    opaqueBuilder.box(1.1, 0.06, 0.8, PALETTE.moss, { x: -r * 0.35, y: p.padHeight + 0.05, z: -r * 0.5, ry: -0.3 });
  });
}
for (const p of hamlet.plots) addPad(p, PALETTE.earthLight, PALETTE.stoneWarm);
addPad(shrine, PALETTE.earth, PALETTE.stoneLight);
addPad(mooring, PALETTE.stoneWarm, PALETTE.stoneLight);

for (const p of hamlet.plots) {
  opaqueBuilder.withBase(poseMatrix(p.x, p.padHeight, p.z, p.yaw), () => {
    buildHouse(opaqueBuilder, glowBuilder, { skirtDepth: p.skirtDepth + 0.5 });
  });
}
opaqueBuilder.withBase(poseMatrix(shrine.x, shrine.padHeight, shrine.z, shrine.yaw), () => {
  buildShrine(opaqueBuilder, glowBuilder, { skirtDepth: shrine.skirtDepth + 0.5 });
});
opaqueBuilder.withBase(poseMatrix(mooring.x, mooring.padHeight, mooring.z, mooring.yaw), () => {
  buildMooringSpire(opaqueBuilder, glowBuilder, { skirtDepth: mooring.skirtDepth + 0.5 });
});

// Hamlet street + door spurs, following the pad-blended ground.
{
  const pathPos = [], pathCol = [], pathNor = [];
  const colPath = new THREE.Color(PALETTE.earth);
  const colSpur = new THREE.Color(PALETTE.earthLight);
  function pushPathQuad(a, b, dirx, dirz, hw, color) {
    const px = -dirz, pz = dirx;
    const ya = groundAt(a.x, a.z) + 0.1, yb = groundAt(b.x, b.z) + 0.1;
    const aL = [a.x + px * hw, ya, a.z + pz * hw];
    const aR = [a.x - px * hw, ya, a.z - pz * hw];
    const bL = [b.x + px * hw, yb, b.z + pz * hw];
    const bR = [b.x - px * hw, yb, b.z - pz * hw];
    for (const v of [aL, bL, aR, aR, bL, bR]) {
      pathPos.push(v[0], v[1], v[2]);
      pathNor.push(0, 1, 0);
      pathCol.push(color.r, color.g, color.b);
    }
  }
  function addPathStrip(a, b, width, color) {
    let dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    dx /= len; dz /= len;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    pushPathQuad(a, mid, dx, dz, width / 2, color);
    pushPathQuad(mid, b, dx, dz, width / 2, color);
  }
  for (let i = 0; i < hamlet.pathPoints.length - 1; i++) {
    addPathStrip(hamlet.pathPoints[i], hamlet.pathPoints[i + 1], 1.9, colPath);
  }
  for (const p of hamlet.plots) {
    const yawDir = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) };
    const doorFront = { x: p.x + yawDir.x * 2.85, z: p.z + yawDir.z * 2.85 };
    addPathStrip(doorFront, p.doorTo, 1.2, colSpur);
  }
  const pathGeo = new THREE.BufferGeometry();
  pathGeo.setAttribute("position", new THREE.Float32BufferAttribute(pathPos, 3));
  pathGeo.setAttribute("normal", new THREE.Float32BufferAttribute(pathNor, 3));
  pathGeo.setAttribute("color", new THREE.Float32BufferAttribute(pathCol, 3));
  const pathMesh = new THREE.Mesh(
    pathGeo,
    new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  pathMesh.name = "paths";
  scene.add(pathMesh);
}

const staticMesh = new THREE.Mesh(opaqueBuilder.merge(), opaqueMat);
staticMesh.name = "static-structures";
staticMesh.castShadow = true;
staticMesh.receiveShadow = true;
scene.add(staticMesh);
const staticGlow = new THREE.Mesh(glowBuilder.merge(), glowMat);
staticGlow.name = "static-glow";
scene.add(staticGlow);

// Flying sky-house on the mega mooring plot (LD-048): slow anchored drift.
const flyMeta = TIERS.mega.flying;
const flyBase = {
  x: mooring.x,
  y: mooring.padHeight + flyMeta.altitudeAbovePad,
  z: mooring.z,
};
const flight = { x: flyBase.x, y: flyBase.y, z: flyBase.z, yaw: mooring.yaw, bob: 0 };
const spireAnchors = MOORING_ANCHORS.map((a) => {
  const cs = Math.cos(mooring.yaw), sn = Math.sin(mooring.yaw);
  return {
    x: mooring.x + a.x * cs + a.z * sn,
    y: mooring.padHeight + a.y,
    z: mooring.z - a.x * sn + a.z * cs,
  };
});
const flyingGroup = new THREE.Group();
flyingGroup.name = "flying-house";
{
  const fb = new MeshBuilder(THREE), gb = new MeshBuilder(THREE);
  buildFlyingHouse(fb, gb);
  flyingGroup.add(new THREE.Mesh(fb.merge(), opaqueMat));
  flyingGroup.add(new THREE.Mesh(gb.merge(), glowMat));
  const skyPoint = new THREE.PointLight(0xffd79a, 24, 90, 2);
  skyPoint.position.set(0, -9, 0);
  flyingGroup.add(skyPoint);
  scene.add(flyingGroup);
}
const tetherMat = new THREE.MeshLambertMaterial({ color: 0x4a332b });
const tetherGeo = new THREE.CylinderGeometry(0.13, 0.13, 1, 5);
const tetherMeshes = [];
for (let i = 0; i < 3; i++) {
  const m = new THREE.Mesh(tetherGeo, tetherMat);
  m.name = "tether-" + i;
  m.frustumCulled = false;
  scene.add(m);
  tetherMeshes.push(m);
}
const _tA = new THREE.Vector3(), _tB = new THREE.Vector3(), _tMid = new THREE.Vector3(), _tDir = new THREE.Vector3();
function updateTethers(yaw, px, py, pz) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  for (let i = 0; i < 3; i++) {
    const l = FLYING_ATTACH_POINTS[i];
    _tB.set(px + l.x * cs + l.z * sn, py + l.y, pz - l.x * sn + l.z * cs);
    _tA.copy(spireAnchors[i]);
    _tMid.addVectors(_tA, _tB).multiplyScalar(0.5);
    _tDir.subVectors(_tB, _tA);
    const len = _tDir.length() || 1;
    const mesh = tetherMeshes[i];
    mesh.position.copy(_tMid);
    mesh.quaternion.setFromUnitVectors(yAxis, _tDir.normalize());
    mesh.scale.set(1, len, 1);
  }
}
function applySkyHousePose(t) {
  const bob = Math.sin(t * 0.22) * 1.7;
  const driftX = Math.sin(t * 0.11 + 0.6) * 1.1;
  const driftZ = Math.cos(t * 0.09) * 0.9;
  const yaw = mooring.yaw + Math.sin(t * 0.07) * 0.035;
  const x = flyBase.x + driftX, y = flyBase.y + bob, z = flyBase.z + driftZ;
  flyingGroup.position.set(x, y, z);
  flyingGroup.rotation.y = yaw;
  flight.x = x; flight.y = y; flight.z = z; flight.yaw = yaw; flight.bob = bob;
  updateTethers(yaw, x, y, z);
}
applySkyHousePose(0);

// ---------------------------------------------------------------------------
// Player ship (models.js buildShip, +Z nose, free-flight rig)
// ---------------------------------------------------------------------------
const ship = new THREE.Group();
ship.name = "player-ship";
ship.scale.setScalar(SHIP_SCALE);
{
  const sb = new MeshBuilder(THREE), gb = new MeshBuilder(THREE);
  buildShip(sb, gb);
  const sm = new THREE.Mesh(sb.merge(), opaqueMat);
  sm.name = "player-ship-opaque";
  if (profileName === "high" || profileName === "ultra") sm.castShadow = true;
  const sg = new THREE.Mesh(gb.merge(), glowMat);
  sg.name = "player-ship-glow";
  ship.add(sm, sg);
}
scene.add(ship);

// Cheap contact shadows: one InstancedMesh of soft blobs under the hamlet
// houses, shrine, mooring, flying house and the ship. One draw call total,
// no shadow-map pass, and it grounds every structure at every view.
const shadowMesh = (() => {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const ctx = cv.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, "rgba(0,0,0,0.6)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.28)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const spots = hamlet.plots.map((p) => ({ x: p.x, y: p.padHeight + 0.06, z: p.z, s: 7.5 }));
  spots.push({ x: shrine.x, y: shrine.padHeight + 0.06, z: shrine.z, s: 5.5 });
  spots.push({ x: mooring.x, y: mooring.padHeight + 0.06, z: mooring.z, s: 12 });
  spots.push({ x: flyBase.x, y: mooring.padHeight + 0.06, z: flyBase.z, s: 10 });
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5 }),
    spots.length + 1,
  );
  const m = new THREE.Matrix4();
  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i];
    m.makeScale(sp.s, 1, sp.s);
    m.setPosition(sp.x, sp.y, sp.z);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = 2;
  scene.add(mesh);
  return mesh;
})();
const shipShadowIndex = shadowMesh.count - 1;

function updateShipShadow() {
  const gy = groundAt(state.pos.x, state.pos.z);
  const agl = state.pos.y - gy;
  const fade = 1 - smoothstep(18, 45, agl);
  const scale = (1 + Math.min(agl, 30) * 0.05) * 9 * fade;
  const m = new THREE.Matrix4().makeScale(scale, 1, scale);
  m.setPosition(state.pos.x, gy + 0.08, state.pos.z);
  shadowMesh.setMatrixAt(shipShadowIndex, m);
  shadowMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Thermals: translucent column + spiralling particles
// ---------------------------------------------------------------------------
const thermalFx = [];
{
  const fxRng = mulberry32((terrain.seed ^ 0x5eed_7e11) >>> 0);
  for (const th of terrain.thermals) {
    const hgt = th.topY - th.baseY;
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(th.radius, th.radius * 0.82, hgt, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffb45c, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }),
    );
    col.position.set(th.x, th.baseY + hgt / 2, th.z);
    scene.add(col);
    const N = 240;
    const pos = new Float32Array(N * 3);
    const seeds = [];
    for (let i = 0; i < N; i++) {
      seeds.push({ f: fxRng(), a: fxRng() * Math.PI * 2, r: 0.25 + fxRng() * 0.7, sp: 0.75 + fxRng() * 0.5 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe0a3, size: 1.6, transparent: true, opacity: 0.82, depthWrite: false }));
    pts.frustumCulled = false;
    scene.add(pts);
    thermalFx.push({ th, geo, pos, seeds });
  }
}
function updateThermalParticles(tSec) {
  for (const fx of thermalFx) {
    const { th, pos, seeds } = fx;
    const hgt = th.topY - th.baseY;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const f = (s.f + tSec * 0.055 * s.sp) % 1;
      const a = s.a + f * 9.0 + tSec * 0.35;
      const r = th.radius * s.r * (0.55 + 0.45 * f);
      pos[i * 3] = th.x + Math.cos(a) * r;
      pos[i * 3 + 1] = th.baseY + 3 + f * (hgt - 6);
      pos[i * 3 + 2] = th.z + Math.sin(a) * r;
    }
    fx.geo.attributes.position.needsUpdate = true;
  }
}
updateThermalParticles(0);

// ---------------------------------------------------------------------------
// Explore2: atlas of the open valley + free-roam discovery loop
// ---------------------------------------------------------------------------
const skyDockY = mooring.padHeight + flyMeta.altitudeAbovePad;
const placements = {
  spawn: { x: 0, z: 0, y: 0, yaw: 0 },
  hamlets: [{
    id: hamlet.hamletId,
    name: "Mosslight Hamlet",
    x: hamlet.center.x, y: hamlet.center.padHeight, z: hamlet.center.z,
    radius: 46,
  }],
  shrines: [
    {
      id: "shrine-valley",
      name: "Lantern Shrine",
      kind: "beacon",
      x: shrine.x, y: shrine.padHeight, z: shrine.z,
      radius: 40, routeHub: true, spawnShrine: true,
    },
  ],
  skyDock: {
    id: "sky-harbour-dock",
    name: "Sky-Harbour Dock",
    kind: "dock",
    x: mooring.x, y: skyDockY, z: mooring.z,
    groundY: mooring.padHeight,
    radius: 34, routeHub: true, vertical: true, secret: true,
  },
  routes: [
    {
      id: "route-lantern-sky",
      from: "shrine-valley", to: "sky-harbour-dock",
      name: "Lantern → Sky-Harbour",
      note: "Optional run: from the valley shrine up to the moored flying house.",
    },
  ],
};
const explore = createExploration({ world: terrain, placements, seed: terrain.seed });
if (params.get("fresh") === "1") explore.reset();

// Gentle first-discovery beacon at the spawn shrine (world-space light).
const beacon = new THREE.Group();
beacon.name = "first-light-beacon";
{
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 1.6, 52, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd68a, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  beam.position.set(shrine.x, shrine.padHeight + 26, shrine.z);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe7b0, transparent: true, opacity: 0.9, depthWrite: false, fog: false }),
  );
  glow.position.set(shrine.x, shrine.padHeight + 4.6, shrine.z);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(5.5, 6.3, 28),
    new THREE.MeshBasicMaterial({ color: 0xffd68a, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, fog: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(shrine.x, shrine.padHeight + 0.55, shrine.z);
  beacon.add(beam, glow, ring);
  beacon.userData = { beam, glow, ring };
  scene.add(beacon);
}
function beaconVisible() {
  const e = explore.entry("shrine-valley");
  return e && !e.discovered;
}

// ---------------------------------------------------------------------------
// Flight v2: free flight, 280u ceiling, thermals, altitude camera/fog
// ---------------------------------------------------------------------------
const spawnX = hamlet.center.x + 10;
const spawnZ = hamlet.center.z - 46;
const spawnY = groundAt(spawnX, spawnZ) + 15;
const state = {
  pos: new THREE.Vector3(spawnX, spawnY, spawnZ), vel: new THREE.Vector3(),
  yaw: Math.atan2(shrine.x - spawnX, shrine.z - spawnZ), pitch: 0.05, bank: 0,
  altitudeSmooth: 0, chaseDist: SCALE.chaseValley, lift: 0,
};
let paused = params.get("paused") === "1";

const altTarget = () => clamp((state.pos.y - 20) / (SCALE.ceiling - 20), 0, 1);

function applyAltitudeScale(dt, snap) {
  const t = altTarget();
  if (snap) state.altitudeSmooth = t;
  else state.altitudeSmooth += (t - state.altitudeSmooth) * (1 - Math.exp(-1.6 * dt));
  const a = state.altitudeSmooth;
  scene.fog.near = THREE.MathUtils.lerp(SCALE.fogNearValley, SCALE.fogNearSky, a);
  scene.fog.far = THREE.MathUtils.lerp(P.radius * 1.18, SCALE.fogFarSky, a);
  camera.far = THREE.MathUtils.lerp(SCALE.cameraFarValley, SCALE.cameraFarSky, a);
  camera.updateProjectionMatrix();
  const speedFactor = clamp(state.vel.length() / 58, 0, 1);
  const wantChase = THREE.MathUtils.lerp(SCALE.chaseValley, SCALE.chaseSky, a) + speedFactor * SCALE.chaseSpeed;
  if (snap) state.chaseDist = wantChase;
  else state.chaseDist += (wantChase - state.chaseDist) * (1 - Math.exp(-2.2 * dt));
  const waterHalf = water.geometry.parameters.width * 0.5;
  const neededHalf = streamRadius() * 1.15;
  if (waterHalf < neededHalf) {
    const size = neededHalf * 2;
    water.geometry.dispose();
    water.geometry = new THREE.PlaneGeometry(size, size);
  }
  return a;
}

const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _desired = new THREE.Vector3();
const _camPos = new THREE.Vector3(), _look = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _euler = new THREE.Euler(0, 0, 0, "YXZ");

function placeRig(snap, dt) {
  const cp = Math.cos(state.pitch);
  _fwd.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), Math.cos(state.yaw) * cp);
  ship.position.copy(state.pos);
  _euler.set(-state.pitch, state.yaw, state.bank, "YXZ");
  ship.quaternion.setFromEuler(_euler);

  applyAltitudeScale(dt, snap);
  _camPos.copy(state.pos).addScaledVector(_fwd, -state.chaseDist);
  _camPos.y += state.chaseDist * 0.34;
  const camFloor = groundAt(_camPos.x, _camPos.z) + 1.6;
  if (_camPos.y < camFloor) _camPos.y = camFloor;
  camera.position.copy(_camPos);
  _look.copy(state.pos).addScaledVector(_fwd, 9);
  camera.lookAt(_look);
  water.position.x = Math.round(state.pos.x / 48) * 48;
  water.position.z = Math.round(state.pos.z / 48) * 48;
}

function aimAt(target) {
  const d = new THREE.Vector3().subVectors(target, state.pos).normalize();
  state.yaw = Math.atan2(d.x, d.z);
  state.pitch = Math.asin(clamp(d.y, -1, 1));
}

function stepFlight(dt) {
  const input = controls.sample(dt);
  const fwdIn = input.move.y;
  const strafeIn = input.move.x;
  const vertIn = input.vertical;
  const boost = input.boost;
  const brake = input.brake;
  const hover = input.hover;

  state.yaw -= input.look.x;
  state.pitch = clamp(state.pitch + input.look.y, -1.25, 1.25);

  const cp = Math.cos(state.pitch);
  _fwd.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), Math.cos(state.yaw) * cp);
  _right.crossVectors(_fwd, _up).normalize();

  const speed = boost ? 58 : 27;
  const vSpeed = boost ? 30 : 19;
  _desired.set(0, 0, 0)
    .addScaledVector(_fwd, fwdIn * speed)
    .addScaledVector(_right, strafeIn * speed * 0.72);
  _desired.y += vertIn * vSpeed;
  const rate = brake ? 6.0 : 2.3;
  state.vel.lerp(_desired, 1 - Math.exp(-rate * dt));
  if (hover) {
    const hf = Math.exp(-5.5 * dt);
    state.vel.x *= hf; state.vel.z *= hf;
    state.vel.y *= Math.exp(-10 * dt);
  }

  state.lift = terrain.thermalLiftAt(state.pos.x, state.pos.z, state.pos.y);
  if (state.lift > 0) {
    state.vel.y += state.lift * dt;
    state.vel.y = Math.min(state.vel.y, 24);
  }
  // Weather wind is a gentle force, strongest in a storm; it never overrides
  // control, it just asks the pilot to lean into it.
  state.vel.x += wonder.gust.x * dt;
  state.vel.z += wonder.gust.z * dt;
  state.pos.addScaledVector(state.vel, dt);
  if (state.pos.y > SCALE.ceiling) { state.pos.y = SCALE.ceiling; state.vel.y = Math.min(state.vel.y, 0); }
  const floorY = groundAt(state.pos.x, state.pos.z) + 2.3;
  if (state.pos.y < floorY) { state.pos.y = floorY; state.vel.y = Math.max(state.vel.y, 0); }

  // Soft world rim: drift back toward the massif instead of an invisible wall.
  const rim = Math.hypot(state.pos.x, state.pos.z);
  if (rim > WORLD_RADIUS - 40) {
    const k = (rim - (WORLD_RADIUS - 40)) * 0.02;
    state.vel.x -= (state.pos.x / rim) * k * dt * 60;
    state.vel.z -= (state.pos.z / rim) * k * dt * 60;
  }

  const bankTarget = -strafeIn * 0.5 + clamp(input.look.x * 6, -0.4, 0.4);
  state.bank += (bankTarget - state.bank) * (1 - Math.exp(-5 * dt));
  placeRig(false, dt);
}

// ---------------------------------------------------------------------------
// Flora v2 (LD-047): LOD-ring flora on the terrain2 contract
// ---------------------------------------------------------------------------
// Ground queries come from terrain2 (the real open-world terrain). The
// prototype's survey-scale region bands (0.018 freq over the 256u survey) keep
// the LD-047 species mix intact, so regionAt/regionWeightsAt/hash/rng come
// from the prototype's own adapter for the flora placement loop only.
const floraRegions = createTerrainAdapter({ seed: terrain.seed });
// terrain2's river/tributary banks are carved much steeper than the LD-047
// survey meadow, so the prototype's 0.5-0.55 slope gate rejected ~97% of
// groundcover candidates. Compress the reported slope for the flora survey
// only (positions stay on the real terrain2 surface via heightAt): 0.45
// restores the full LD-047 quota (grass 1573, fernPatch 197) on the banks.
// The LD-047 survey is a +-128u plot anchored at its local origin. Shift its
// ground queries to the stage centre (flora.group is placed there too) so the
// survey covers the hamlet, shrine and mooring instead of the world origin.
const FLORA_CX = hamlet.center.x;
const FLORA_CZ = hamlet.center.z;
const FLORA_SLOPE_SCALE = 0.45;
const FLORA_PAD_MARGIN = 4.0; // > PAD_BLEND 2.2 + max footprint radius 1.6, so pads and blend stay clear
function inFloraPad(wx, wz) {
  for (let i = 0; i < plots.length; i++) {
    const p = plots[i];
    const dx = wx - p.x, dz = wz - p.z;
    const r = p.padRadius + FLORA_PAD_MARGIN;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}
const floraSlopeAt = (x, z) => terrain.slopeAt(x + FLORA_CX, z + FLORA_CZ) * FLORA_SLOPE_SCALE;
function floraIsBuildable(x, z, opts = {}) {
  const maxSlope = opts.maxSlope === undefined ? 0.5 : opts.maxSlope;
  const waterMargin = opts.waterMargin === undefined ? 3 : opts.waterMargin;
  const minAboveWater = opts.minAboveWater === undefined ? 0.8 : opts.minAboveWater;
  const wx = x + FLORA_CX, wz = z + FLORA_CZ;
  if (inFloraPad(wx, wz)) return false;
  const h = groundAt(wx, wz);
  if (h > (opts.maxHeight === undefined ? Infinity : opts.maxHeight)) return false;
  if (opts.allowWater !== true) {
    if (h < WATER_LEVEL + minAboveWater) return false;
    if (terrain.waterDistanceAt(wx, wz) < waterMargin) return false;
  }
  if (floraSlopeAt(x, z) > maxSlope) return false;
  return true;
}
const floraTerrain = {
  seed: terrain.seed,
  WATER_LEVEL,
  contract: ["heightAt", "slopeAt", "waterDistanceAt", "isBuildable", "regionAt", "regionWeightsAt"],
  // LD-053: pads are excluded from placement (4.0u margin beyond the pad
  // radius, covering the 2.2u blend plus the 1.6u max footprint), so groundAt
  // equals raw terrain2 for every flora instance and the streamed tiles, seats
  // and audit all agree.
  heightAt: (x, z) => groundAt(x + FLORA_CX, z + FLORA_CZ),
  slopeAt: floraSlopeAt,
  waterDistanceAt: (x, z) => terrain.waterDistanceAt(x + FLORA_CX, z + FLORA_CZ),
  isBuildable: floraIsBuildable,
  regionAt: (x, z) => floraRegions.regionAt(x, z),
  regionWeightsAt: (x, z, out) => floraRegions.regionWeightsAt(x, z, out),
  hash01: (ix, iz, salt) => floraRegions.hash01(ix, iz, salt),
  rng: (seed) => floraRegions.rng(seed),
};
const flora = await createFloraPrototype(THREE, {
  pixelRatio: renderer.getPixelRatio(),
  terrain: floraTerrain,
});
// The streamed terrain2 tiles (with flattened pads) are the visible ground;
// the prototype's own diorama terrain/water meshes sit hidden underneath.
for (const name of ["terrain", "water"]) {
  const m = flora.group.getObjectByName(name);
  if (m) m.visible = false;
}
flora.group.name = "flora-v2";
flora.group.position.set(FLORA_CX, 0, FLORA_CZ);
scene.add(flora.group);

// rebuildRings() works in survey-local camera coordinates.
const _floraCam = new THREE.Vector3();
function updateFloraRings() {
  _floraCam.set(camera.position.x - FLORA_CX, camera.position.y, camera.position.z - FLORA_CZ);
  flora.rebuildRings(_floraCam);
}

// ---------------------------------------------------------------------------
// HUD + 2D atlas minimap (explore2 atlas, no z-bucket map)
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const hudBand = $("band"), hudAlt = $("alt"), hudAgl = $("agl"), hudRegion = $("region"),
  hudSpeed = $("speed"), hudLift = $("lift"), statsEl = $("stats"), goalEl = $("goal"),
  toastEl = $("toast"), mapLabel = $("mapLabel"), atlasEl = $("atlas"),
  atlasListEl = $("atlasList"), atlasCompletionEl = $("atlasCompletion");
const mapCanvas = $("minimap");
const mapCtx = mapCanvas.getContext("2d");
const MAP_PX = mapCanvas.width; // 336 backing pixels
const MAP_RADIUS = WORLD_RADIUS; // full atlas extent in world units

// Static atlas backdrop: region tints + water, sampled once.
const mapBg = document.createElement("canvas");
mapBg.width = MAP_PX; mapBg.height = MAP_PX;
{
  const g = mapBg.getContext("2d");
  const N = 56;
  const cell = MAP_PX / N;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N * 2 - 1) * MAP_RADIUS;
      const z = ((j + 0.5) / N * 2 - 1) * MAP_RADIUS;
      const h = terrain.heightAt(x, z);
      if (h < WATER_LEVEL) { g.fillStyle = "rgba(48, 98, 118, 0.92)"; }
      else {
        const r = terrain.regionAt(x, z);
        const shade = 0.5 + Math.min(1, h / 220) * 0.4;
        const rr = Math.round(clamp(r.tint[0] * shade, 0, 1) * 190);
        const gg = Math.round(clamp(r.tint[1] * shade, 0, 1) * 190);
        const bb = Math.round(clamp(r.tint[2] * shade, 0, 1) * 190);
        g.fillStyle = `rgb(${rr},${gg},${bb})`;
      }
      g.fillRect(i * cell, j * cell, cell + 1, cell + 1);
    }
  }
  // circle mask to the world rim
  g.globalCompositeOperation = "destination-in";
  g.beginPath();
  g.arc(MAP_PX / 2, MAP_PX / 2, MAP_PX / 2, 0, TAU);
  g.fill();
  g.globalCompositeOperation = "source-over";
}

const mapX = (x) => (x / MAP_RADIUS * 0.5 + 0.5) * MAP_PX;
const mapY = (z) => (z / MAP_RADIUS * 0.5 + 0.5) * MAP_PX;

function atlasEntries() { return explore.entries(); }

let firstDiscovery = explore.entry("shrine-valley") ? explore.entry("shrine-valley").discovered : false;
let goalText = "", goalSub = "";
let showAtlas = false;

function setGoal(main, sub) {
  if (main === goalText && sub === goalSub) return;
  goalText = main; goalSub = sub || "";
  goalEl.innerHTML = main + (sub ? `<small>${sub}</small>` : "");
}

function describeGoal(px, py, pz) {
  const st = explore.stats();
  const shrineE = explore.entry("shrine-valley");
  if (shrineE && !shrineE.discovered) {
    const d = Math.hypot(shrineE.x - px, shrineE.z - pz);
    setGoal("Follow the light to the Lantern Shrine", `${Math.round(d)}u away · a lantern in the valley, or just fly`);
    return;
  }
  const found = st.completion.found, total = st.completion.total;
  if (found <= 1) {
    setGoal("The valley is yours to roam", "No route is set — press M to browse the atlas or climb a thermal");
  } else {
    setGoal(`Atlas ${st.completion.percent}% charted`, "Free flight — open the atlas (M) for optional routes");
  }
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove("show"), 2800);
}

function drawMinimap(tSec, px, pz) {
  mapCtx.clearRect(0, 0, MAP_PX, MAP_PX);
  mapCtx.drawImage(mapBg, 0, 0);

  // Thermal columns (faint amber rings).
  mapCtx.lineWidth = 1.5;
  for (const th of terrain.thermals) {
    const mx = mapX(th.x), my = mapY(th.z);
    const rr = Math.max(3, th.radius / MAP_RADIUS * (MAP_PX / 2));
    mapCtx.strokeStyle = "rgba(255, 190, 110, 0.55)";
    mapCtx.beginPath(); mapCtx.arc(mx, my, rr, 0, TAU); mapCtx.stroke();
  }

  // Atlas entries from explore2.
  const entries = explore.entries();
  for (const e of entries) {
    if (e.type === "region") continue;
    if (!e.discovered && e.secret) continue;
    const mx = mapX(e.x), my = mapY(e.z);
    if (e.discovered) {
      mapCtx.fillStyle = e.type === "shrine" || e.type === "hidden" ? "#ffd98c" : "#f6f1df";
      mapCtx.strokeStyle = "rgba(20, 30, 34, 0.85)";
      mapCtx.lineWidth = 2;
      mapCtx.beginPath(); mapCtx.arc(mx, my, 4.5, 0, TAU); mapCtx.fill(); mapCtx.stroke();
    } else {
      mapCtx.strokeStyle = "rgba(255, 240, 210, 0.38)";
      mapCtx.lineWidth = 1.5;
      mapCtx.beginPath(); mapCtx.arc(mx, my, 3.5, 0, TAU); mapCtx.stroke();
    }
  }

  // First-light target ring (pulsing).
  if (beaconVisible()) {
    const e = explore.entry("shrine-valley");
    if (e) {
      const mx = mapX(e.x), my = mapY(e.z);
      const pulse = 7 + 3 * Math.sin(tSec * 3.2);
      mapCtx.strokeStyle = "rgba(255, 214, 138, 0.9)";
      mapCtx.lineWidth = 2;
      mapCtx.beginPath(); mapCtx.arc(mx, my, pulse, 0, TAU); mapCtx.stroke();
    }
  }

  // Player arrow.
  const mx = mapX(px), my = mapY(pz);
  mapCtx.save();
  mapCtx.translate(mx, my);
  mapCtx.rotate(-state.yaw);
  mapCtx.fillStyle = "#8ff0ff";
  mapCtx.strokeStyle = "rgba(10, 24, 30, 0.9)";
  mapCtx.lineWidth = 2;
  mapCtx.beginPath();
  mapCtx.moveTo(0, 9); mapCtx.lineTo(-5.5, -5); mapCtx.lineTo(0, -2); mapCtx.lineTo(5.5, -5);
  mapCtx.closePath(); mapCtx.fill(); mapCtx.stroke();
  mapCtx.restore();
}

function renderAtlasOverlay() {
  const st = explore.stats();
  atlasCompletionEl.textContent =
    `${st.completion.found} / ${st.completion.total} entries charted · ${st.completion.percent}% · you choose where to go — nothing is forced`;
  const rows = [];
  for (const e of explore.entries()) {
    const label = e.discovered ? e.name : e.placeholder;
    const cls = e.discovered ? "" : " undisc";
    rows.push(
      `<div class="atlasRow"><span class="${cls.trim()}"><span class="tag">${e.type}</span>${label}</span>` +
      `<span>${e.discovered ? "✓" : "·"}</span></div>`,
    );
  }
  atlasListEl.innerHTML = rows.join("");
}

function toggleAtlas(open) {
  showAtlas = open === undefined ? !showAtlas : !!open;
  if (showAtlas) renderAtlasOverlay();
  atlasEl.classList.toggle("open", showAtlas);
}

addEventListener("keydown", (e) => {
  if (e.code === "KeyM") toggleAtlas();
  if (e.code === "Escape") toggleAtlas(false);
  if (e.code === "Digit1") setView("valley");
  if (e.code === "Digit2") setView("hamlet");
  if (e.code === "Digit3") setView("shrine");
  if (e.code === "Digit4") setView("skyhouse");
  if (e.code === "Digit5") setView("summit");
  if (e.code === "Digit6") setView("mooring");
});

let hudTimer = 0;
let metrics = { fps: 0, frames: 0, acc: 0 };
function updateHud(dt, force) {
  hudTimer -= dt;
  if (!force && hudTimer > 0) return;
  hudTimer = 0.18;
  const pos = state.pos;
  const h = groundAt(pos.x, pos.z);
  const band = altitudeBandAt(pos.y);
  const region = terrain.regionAt(pos.x, pos.z);
  hudBand.textContent = band.label;
  hudAlt.textContent = pos.y.toFixed(0);
  hudAgl.textContent = Math.max(0, pos.y - h).toFixed(0);
  hudRegion.textContent = region.name;
  hudSpeed.textContent = state.vel.length().toFixed(0);
  hudLift.textContent = state.lift > 0.5 ? `▲ THERMAL LIFT +${state.lift.toFixed(0)}` : "";
  const info = post ? post.lastStats : renderer.info.render;
  statsEl.innerHTML =
    `slice ${profileName} · tiles ${tiles.size} · calls ${info.calls} · tris ${(info.triangles / 1000).toFixed(1)}k` +
    ` · flora ${flora.stats().totalInstances} · ${metrics.fps.toFixed(0)} fps`;
  const st = explore.stats();
  mapLabel.innerHTML = `atlas ${st.completion.found}/${st.completion.total} · seed ${explore.seed} · <b>M</b>`;
  describeGoal(pos.x, pos.y, pos.z);
}

// ---------------------------------------------------------------------------
// Views / debug
// ---------------------------------------------------------------------------
function teleport(x, y, z, yaw, pitch) {
  state.pos.set(x, y, z);
  state.vel.set(0, 0, 0);
  if (yaw !== undefined) state.yaw = yaw;
  if (pitch !== undefined) state.pitch = pitch;
  state.lift = 0; state.bank = 0;
  ship.position.copy(state.pos);
  placeRig(true, 0);
  streamUpdate(true);
}

function setView(name) {
  const s = terrain.summit;
  if (name === "hamlet") {
    const c = hamlet.center;
    const dist = 38;
    const ang = c.yaw + Math.PI;
    teleport(c.x + Math.sin(ang) * dist, c.padHeight + 14, c.z + Math.cos(ang) * dist);
    aimAt(new THREE.Vector3(c.x, c.padHeight + 3, c.z));
  } else if (name === "shrine") {
    teleport(shrine.x - 26, shrine.padHeight + 13, shrine.z - 26);
    aimAt(new THREE.Vector3(shrine.x, shrine.padHeight + 2, shrine.z));
  } else if (name === "skyhouse") {
    teleport(mooring.x + 92, flyBase.y + 14, mooring.z + 104);
    aimAt(new THREE.Vector3(mooring.x, flyBase.y - 6, mooring.z));
  } else if (name === "mooring") {
    teleport(mooring.x + 34, mooring.padHeight + 26, mooring.z + 30);
    aimAt(new THREE.Vector3(mooring.x, mooring.padHeight + 34, mooring.z));
  } else if (name === "summit") {
    const summitY = terrain.heightAt(s.x, s.z);
    teleport(s.x - 60, Math.min(SCALE.ceiling - 6, summitY + 26), s.z - 430);
    aimAt(new THREE.Vector3(s.x, summitY * 0.92, s.z));
  } else if (name === "thermal") {
    const th = terrain.thermals[1] || terrain.thermals[0];
    teleport(th.x + 120, th.baseY + 42, th.z + 70);
    aimAt(new THREE.Vector3(th.x, th.baseY + 48, th.z));
  } else { // valley (default spawn)
    teleport(spawnX, spawnY, spawnZ, Math.atan2(shrine.x - spawnX, shrine.z - spawnZ), 0.05);
  }
  state.altitudeSmooth = altTarget();
  state.chaseDist = THREE.MathUtils.lerp(SCALE.chaseValley, SCALE.chaseSky, state.altitudeSmooth);
  placeRig(true, 0);
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
setView(params.get("view") || "valley");

function processEvents() {
  const evts = explore.drainEvents();
  for (const ev of evts) {
    if (ev.kind === "discovery") {
      const p = ev.payout || {};
      showToast(`Discovered: ${ev.name}  +${p.light || 0}✦ +${p.xp || 0}▲ · atlas ${ev.completion}%`);
      if (ev.id === "shrine-valley") firstDiscovery = true;
      renderAtlasOverlay();
    } else if (ev.kind === "route-delivered") {
      showToast(`Route complete → ${ev.name || "landmark"} · +${(ev.payout && ev.payout.light) || 0}✦`);
    } else if (ev.kind === "route-charted") {
      showToast(`Route charted: ${ev.toName} — optional, fly when you like`);
    }
  }
}

let shadowTick = 0;
const lastShadowAt = new THREE.Vector3(Infinity, 0, 0);
function refreshShadowMap(dt) {
  shadowTick += dt;
  if (shadowTick < 0.5) return;
  shadowTick = 0;
  if (camera.position.distanceToSquared(lastShadowAt) > 4) {
    lastShadowAt.copy(camera.position);
    renderer.shadowMap.needsUpdate = true;
  }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (paused) { renderFrame(); return; }
  adaptQuality(dt);
  refreshShadowMap(dt);
  const tSec = clock.elapsedTime;
  metrics.frames++; metrics.acc += dt;
  if (metrics.acc >= 0.5) { metrics.fps = metrics.frames / metrics.acc; metrics.frames = 0; metrics.acc = 0; }

  stepFlight(dt);
  streamTimer -= dt;
  if (streamTimer <= 0) { streamTimer = 0.22; streamUpdate(false); }
  drainQueue(6);

  applySkyHousePose(tSec);
  updateThermalParticles(tSec);
  wonder.update(tSec, dt);
  river.update(tSec, scene.fog);
  updateShipShadow();
  updateFloraRings();
  flora.updateTime(tSec);
  flora.setFog(scene.fog.color, scene.fog.near, scene.fog.far);

  // First-light beacon pulse + hide once the shrine is discovered.
  beacon.visible = !!beaconVisible();
  if (beacon.visible) {
    const p = 0.55 + 0.45 * Math.sin(tSec * 3.2);
    beacon.userData.beam.material.opacity = 0.22 + 0.16 * p;
    beacon.userData.glow.scale.setScalar(0.9 + 0.2 * p);
  }

  explore.update(dt, state.pos.x, state.pos.y, state.pos.z, true);
  processEvents();
  drawMinimap(tSec, state.pos.x, state.pos.z);
  renderFrame();
  updateHud(dt);
}
requestAnimationFrame(frame);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  if (post) post.resize();
});

function renderOnce() {
  renderer.shadowMap.needsUpdate = true;
  applySkyHousePose(clock.elapsedTime);
  updateThermalParticles(clock.elapsedTime);
  placeRig(false, 0);
  wonder.update(clock.elapsedTime, 0);
  river.update(clock.elapsedTime, scene.fog);
  updateShipShadow();
  updateFloraRings();
  flora.updateTime(clock.elapsedTime);
  flora.setFog(scene.fog.color, scene.fog.near, scene.fog.far);
  explore.update(0.02, state.pos.x, state.pos.y, state.pos.z, true);
  processEvents();
  drawMinimap(clock.elapsedTime, state.pos.x, state.pos.z);
  renderFrame();
  updateHud(0, true);
}

window.__lumenV2 = {
  ready: true,
  terrain, explore, placements, flora, profile: profileName,
  floraOrigin: { x: FLORA_CX, z: FLORA_CZ },
  padPlots: plots.map((p) => ({ x: p.x, z: p.z, padRadius: p.padRadius })),
  targets: {
    spawn: { x: spawnX, y: spawnY, z: spawnZ },
    hamlet: { x: hamlet.center.x, y: hamlet.center.padHeight, z: hamlet.center.z, plots: hamlet.plots.length },
    shrine: { x: shrine.x, y: shrine.padHeight, z: shrine.z },
    mooring: { x: mooring.x, y: mooring.padHeight, z: mooring.z },
    skyHouse: { x: flyBase.x, y: flyBase.y, z: flyBase.z },
    summit: { x: terrain.summit.x, y: terrain.heightAt(terrain.summit.x, terrain.summit.z), z: terrain.summit.z },
  },
  atlasEntries,
  setView, teleport, renderOnce,
  wonder,
  setWeather(name) { return wonder.setWeather(name); },
  setDayPhase(value) { wonder.setDayPhase(value); },
  streamUpdate, settle() { drainQueue(Infinity); },
  setPaused(v) { paused = !!v; },
  step(dt = 0.05, count = 1) { for (let i = 0; i < count; i++) stepFlight(dt); },
  toggleAtlas, renderAtlas: renderAtlasOverlay,
  getStats() {
    const info = post ? post.lastStats : renderer.info.render;
    const fs = flora.stats();
    const st = explore.stats();
    const band = altitudeBandAt(state.pos.y);
    return {
      calls: info.calls, triangles: info.triangles, tiles: tiles.size, renderScale,
      post: !!post, profile: profileName,
      queued: buildQueue.length, settled: settled(),
      altitude: state.pos.y, agl: state.pos.y - groundAt(state.pos.x, state.pos.z),
      band: band.id, bandLabel: band.label,
      region: terrain.regionAt(state.pos.x, state.pos.z).id,
      fogNear: scene.fog.near, fogFar: scene.fog.far, cameraFar: camera.far,
      chaseDist: state.chaseDist, lift: state.lift, ceiling: SCALE.ceiling,
      speed: state.vel.length(),
      pos: { x: state.pos.x, y: state.pos.y, z: state.pos.z },
      yaw: state.yaw, pitch: state.pitch,
      flora: {
        totalInstances: fs.totalInstances, rings: fs.rings,
        libraryAssets: fs.libraryAssets.length, textures: fs.textures,
        species: Object.keys(fs.species).length,
        grounding: fs.grounding,
      },
      structures: {
        hamletPlots: hamlet.plots.length, pathPoints: hamlet.pathPoints.length,
        skyHouse: { x: flight.x, y: flight.y, z: flight.z },
      },
      explore: {
        completion: st.completion, discovered: explore.entries().filter((e) => e.discovered).length,
        region: st.region, currencies: st.currencies, route: st.route,
      },
      wonder: wonder.stats(),
      water: { shader: river.material.type, shadow: true },
      firstDiscovery, fps: metrics.fps,
      calls_budget_ok: info.calls < 120,
    };
  },
  atlasSummary() {
    return explore.entries().map((e) => ({
      id: e.id, type: e.type, discovered: e.discovered, secret: !!e.secret,
      x: e.x, y: e.y, z: e.z, name: e.name, placeholder: e.placeholder,
    }));
  },
};
