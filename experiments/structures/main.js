/**
 * Structures v2 prototype (LD-048) — standalone preview, not wired into the
 * shipping game. Uses placement2.js rules against the shipping world.js
 * terrain queries (the terrain2 adapter lives in placement2.js for LD-052).
 *
 * URL: ?view=scale|hamlet|grounding|mooring|shrine
 * Debug hook: window.__structures = {
 *   ready, setView(name), setTime(t), pause(), resume(), renderNow(),
 *   getState(), probeCollision(), collisionAt(x,y,z), setShip(x,y,z),
 *   VIEWS, world, renderer, scene, camera
 * }
 */
import * as THREE from "../../apps/lumen-drift/three.module.min.js";
import { createWorld } from "../../apps/lumen-drift/world.js";
import {
  findPlot, findHamlet, TIERS, SHIP_LENGTH, collisionBounds, pointHitsPlot,
} from "../../apps/lumen-drift/placement2.js";
import {
  MeshBuilder, PALETTE, GLOW, buildHouse, buildShrine, buildMooringSpire,
  buildFlyingHouse, buildShip, buildParasolTree, buildBoulder,
  SHIP_SCALE, MOORING_ANCHORS, FLYING_ATTACH_POINTS,
} from "./models.js";

const TAU = Math.PI * 2;
const params = new URLSearchParams(location.search);
const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------
// Renderer / scene / sky
// ---------------------------------------------------------------------------
const canvas = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.setClearColor(0xead0a4, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe9d0a4, 140, 560);
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 2000);

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(1400, 24, 12),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x4f8198) },
      uMid: { value: new THREE.Color(0xa8c5bc) },
      uBot: { value: new THREE.Color(0xf0d7aa) },
    },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot;
      void main() {
        float h = vDir.y;
        vec3 c = h > 0.08 ? mix(uMid, uTop, smoothstep(0.08, 0.65, h))
                          : mix(uBot, uMid, smoothstep(-0.14, 0.08, h));
        gl_FragColor = vec4(c, 1.0);
      }`,
  }),
);
sky.frustumCulled = false;
scene.add(sky);

scene.add(new THREE.HemisphereLight(0xeaf4e6, 0x655848, 1.15));
const sun = new THREE.DirectionalLight(0xfff0d2, 1.9);
sun.position.set(-0.38, 0.82, 0.42).multiplyScalar(200);
scene.add(sun);

// ---------------------------------------------------------------------------
// Placement via the LD-048 grammar (shipping world.js queries)
// ---------------------------------------------------------------------------
const world = createWorld();
const rulesPlaced = [];
const hamlet = findHamlet(world.canyonCenter(600) + world.corridorHalf(600) + 2, 600, {
  world, count: 6, hamletId: "hamlet:ld048",
});
if (!hamlet.center) throw new Error("prototype: hamlet placement returned no plots");
hamlet.plots.forEach((p, i) => rulesPlaced.push({
  id: "hamlet:" + i, tier: "midi", x: p.x, z: p.z, hamletId: hamlet.hamletId,
}));
const mooring = findPlot(
  world.canyonCenter(470) - (world.corridorHalf(470) + 32), 470, "mega",
  { world, placed: rulesPlaced, explicitMooring: true, attempts: 160, searchRadius: 80, seedIndex: 2 },
);
if (!mooring) throw new Error("prototype: explicit mooring plot not found");
rulesPlaced.push({ id: "mooring", tier: "mega", x: mooring.x, z: mooring.z });
const shrine = findPlot(
  world.canyonCenter(690) + (world.corridorHalf(690) + 26), 690, "mini",
  { world, placed: rulesPlaced, attempts: 140, searchRadius: 60, seedIndex: 1 },
);
if (!shrine) throw new Error("prototype: vista shrine plot not found");

const allPlots = hamlet.plots.concat([mooring, shrine]);
const PAD_BLEND = 2.2;
const pathPointList = hamlet.pathPoints;

function sceneHeight(x, z) {
  let h = world.terrainHeight(x, z);
  for (let i = 0; i < allPlots.length; i++) {
    const p = allPlots[i];
    const r = p.padRadius;
    const dx = x - p.x, dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    const outer = r + PAD_BLEND;
    if (d2 >= outer * outer) continue;
    const d = Math.sqrt(d2);
    const wgt = d <= r ? 1 : 1 - smoothstep(r, outer, d);
    h += (p.padHeight - h) * wgt;
  }
  return h;
}

// Scene bounds: room for camera in front plus background beyond the shrine.
let minPX = Infinity, maxPX = -Infinity, minPZ = Infinity, maxPZ = -Infinity;
function note(x, z) {
  if (x < minPX) minPX = x;
  if (x > maxPX) maxPX = x;
  if (z < minPZ) minPZ = z;
  if (z > maxPZ) maxPZ = z;
}
for (const p of allPlots) {
  note(p.x - p.padRadius, p.z - p.padRadius);
  note(p.x + p.padRadius, p.z + p.padRadius);
}
for (const pt of pathPointList) note(pt.x, pt.z);
const minX = Math.floor((minPX - 165) / 5) * 5;
const maxX = Math.ceil((maxPX + 165) / 5) * 5;
const minZ = Math.floor((minPZ - 180) / 5) * 5;
const maxZ = Math.ceil((maxPZ + 220) / 5) * 5;

// ---------------------------------------------------------------------------
// Terrain mesh (flattened pads blended into the valley)
// ---------------------------------------------------------------------------
const TS = 5;
const nx = Math.round((maxX - minX) / TS) + 1;
const nz = Math.round((maxZ - minZ) / TS) + 1;
const gridH = new Float32Array(nx * nz);
const tPos = new Float32Array(nx * nz * 3);
const tCol = new Float32Array(nx * nz * 3);
const cGrass = new THREE.Color(0x849c64);
const cGrassLight = new THREE.Color(0x9cab6f);
const cMoss = new THREE.Color(0x6d8556);
const cRock = new THREE.Color(0x9d8b78);
const cRockDark = new THREE.Color(0x6e6052);
const cSand = new THREE.Color(0xb79b72);
const cBed = new THREE.Color(0x4f7f76);
const cHigh = new THREE.Color(0xa38ca8);
for (let iz = 0; iz < nz; iz++) {
  for (let ix = 0; ix < nx; ix++) {
    const i = iz * nx + ix;
    const x = minX + ix * TS, z = minZ + iz * TS;
    const h = sceneHeight(x, z);
    gridH[i] = h;
    tPos[i * 3] = x; tPos[i * 3 + 1] = h; tPos[i * 3 + 2] = z;
  }
}
for (let iz = 0; iz < nz; iz++) {
  for (let ix = 0; ix < nx; ix++) {
    const i = iz * nx + ix;
    const x = minX + ix * TS, z = minZ + iz * TS;
    const h = gridH[i];
    const hx0 = gridH[iz * nx + Math.max(0, ix - 1)];
    const hx1 = gridH[iz * nx + Math.min(nx - 1, ix + 1)];
    const hz0 = gridH[Math.max(0, iz - 1) * nx + ix];
    const hz1 = gridH[Math.min(nz - 1, iz + 1) * nx + ix];
    const slope = Math.hypot((hx1 - hx0) / (2 * TS), (hz1 - hz0) / (2 * TS));
    const tint = world.regionTintAt(z);
    const r = 0.55 + 0.45 * tint[0], g = 0.55 + 0.45 * tint[1], b = 0.55 + 0.45 * tint[2];
    // Start with tinted grass, darken slightly in the valley floor.
    let cr = (h < 1.5 ? cMoss.r : cGrass.r) * r;
    let cg = (h < 1.5 ? cMoss.g : cGrass.g) * g;
    let cb = (h < 1.5 ? cMoss.b : cGrass.b) * b;
    // Higher slopes: rock, then high mauve/ochre below the summit band.
    const highMix = smoothstep(22, 42, h);
    if (highMix > 0) {
      cr = cr + (cRock.r - cr) * highMix;
      cg = cg + (cRock.g - cg) * highMix;
      cb = cb + (cRock.b - cb) * highMix;
    }
    const summitMix = smoothstep(45, 85, h);
    if (summitMix > 0) {
      cr = cr + (cHigh.r - cr) * summitMix;
      cg = cg + (cHigh.g - cg) * summitMix;
      cb = cb + (cHigh.b - cb) * summitMix;
    }
    const rockMix = smoothstep(0.55, 1.1, slope);
    if (rockMix > 0) {
      cr = cr + (cRockDark.r - cr) * rockMix;
      cg = cg + (cRockDark.g - cg) * rockMix;
      cb = cb + (cRockDark.b - cb) * rockMix;
    }
    const rd = world.riverDistance(x, z);
    const sandMix = smoothstep(6.0, 2.7, rd);
    if (sandMix > 0) {
      cr = cr + (cSand.r - cr) * sandMix;
      cg = cg + (cSand.g - cg) * sandMix;
      cb = cb + (cSand.b - cb) * sandMix;
    }
    const bedMix = smoothstep(2.6, 0.4, rd);
    if (bedMix > 0) {
      cr = cr + (cBed.r - cr) * bedMix;
      cg = cg + (cBed.g - cg) * bedMix;
      cb = cb + (cBed.b - cb) * bedMix;
    }
    const k = i * 3;
    tCol[k] = cr; tCol[k + 1] = cg; tCol[k + 2] = cb;
  }
}
const terrainIdx = [];
for (let iz = 0; iz < nz - 1; iz++) {
  for (let ix = 0; ix < nx - 1; ix++) {
    const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1;
    terrainIdx.push(a, c, b, b, c, d);
  }
}
const terrainGeo = new THREE.BufferGeometry();
terrainGeo.setAttribute("position", new THREE.BufferAttribute(tPos, 3));
terrainGeo.setAttribute("color", new THREE.BufferAttribute(tCol, 3));
terrainGeo.setIndex(terrainIdx);
terrainGeo.computeVertexNormals();
const terrainMesh = new THREE.Mesh(
  terrainGeo,
  new THREE.MeshLambertMaterial({ vertexColors: true }),
);
terrainMesh.name = "terrain";
scene.add(terrainMesh);

// ---------------------------------------------------------------------------
// River ribbons (main channel + forked channels follow world.forkZone)
// ---------------------------------------------------------------------------
const waterPos = [], waterCol = [], waterIdx = [];
const waterTint = new THREE.Color(0x5c9c93);
for (const sign of [-1, 1]) {
  const base = waterPos.length / 3;
  let rows = 0;
  for (let z = minZ; z <= maxZ + 0.01; z += 4) {
    const fork = world.forkZone(z);
    const sep = 4.4 * fork;
    const mix = smoothstep(0.02, 0.25, fork);
    const c = world.canyonCenter(z);
    const cx = c + sign * sep * mix;
    const dc = (world.canyonCenter(z + 1) - world.canyonCenter(z - 1)) * 0.5;
    const tl = Math.hypot(dc, 1);
    const nxx = -1 / tl, nzz = dc / tl;
    const halfW = 2.35 * (1 - 0.35 * mix);
    const y = -0.12;
    waterPos.push(cx + nxx * halfW, y, z + nzz * halfW, cx - nxx * halfW, y, z - nzz * halfW);
    const shade = 0.86 + 0.14 * Math.sin(z * 0.11 + sign);
    for (let k = 0; k < 2; k++) {
      waterCol.push(waterTint.r * shade, waterTint.g * shade, waterTint.b * shade);
    }
    if (rows > 0) {
      const a = base + (rows - 1) * 2;
      waterIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    rows++;
  }
}
const waterGeo = new THREE.BufferGeometry();
waterGeo.setAttribute("position", new THREE.Float32BufferAttribute(waterPos, 3));
waterGeo.setAttribute("color", new THREE.Float32BufferAttribute(waterCol, 3));
waterGeo.setIndex(waterIdx);
waterGeo.computeVertexNormals();
const waterMesh = new THREE.Mesh(
  waterGeo,
  new THREE.MeshLambertMaterial({
    vertexColors: true, transparent: true, opacity: 0.9,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }),
);
waterMesh.name = "river";
scene.add(waterMesh);

// ---------------------------------------------------------------------------
// Paths (hamlet street + door spurs), following the pad-blended ground
// ---------------------------------------------------------------------------
const pathPos = [], pathCol = [], pathNor = [];
const colPath = new THREE.Color(PALETTE.earth);
const colSpur = new THREE.Color(PALETTE.earthLight);
function pushPathQuad(a, b, dirx, dirz, hw, color, tint) {
  const px = -dirz, pz = dirx;
  const ya = sceneHeight(a.x, a.z) + 0.1, yb = sceneHeight(b.x, b.z) + 0.1;
  const aL = [a.x + px * hw, ya, a.z + pz * hw];
  const aR = [a.x - px * hw, ya, a.z - pz * hw];
  const bL = [b.x + px * hw, yb, b.z + pz * hw];
  const bR = [b.x - px * hw, yb, b.z - pz * hw];
  const r = color.r * tint[0], g = color.g * tint[1], bl = color.b * tint[2];
  for (const v of [aL, bL, aR, aR, bL, bR]) {
    pathPos.push(v[0], v[1], v[2]);
    pathNor.push(0, 1, 0);
    pathCol.push(r, g, bl);
  }
}
function addPathStrip(a, b, width, color) {
  let dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return;
  dx /= len; dz /= len;
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  const tint = [1, 1, 1];
  pushPathQuad(a, mid, dx, dz, width / 2, color, tint);
  pushPathQuad(mid, b, dx, dz, width / 2, color, tint);
}
for (let i = 0; i < pathPointList.length - 1; i++) {
  addPathStrip(pathPointList[i], pathPointList[i + 1], 1.9, colPath);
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

// ---------------------------------------------------------------------------
// Static ground structures: pads, skirts, hamlet houses, shrine, mooring spire
// ---------------------------------------------------------------------------
const opaqueBuilder = new MeshBuilder(THREE);
const glowBuilder = new MeshBuilder(THREE);
const yAxis = new THREE.Vector3(0, 1, 0);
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
    minH = Math.min(minH, world.terrainHeight(p.x + Math.cos(a) * (r + 0.7), p.z + Math.sin(a) * (r + 0.7)));
  }
  const bottom = Math.min(minH - 1.4, p.padHeight - Math.max(2.2, p.skirtDepth + 1.0));
  const h = p.padHeight - bottom;
  opaqueBuilder.withBase(poseMatrix(p.x, 0, p.z), () => {
    // Flattened pad disc (top 0.04u above the blended terrain sheet).
    opaqueBuilder.cyl(r, r, 0.14, 26, surfaceHex, { y: p.padHeight - 0.03 });
    // Rim stone + tapered retaining skirt into the slope.
    opaqueBuilder.torus(r + 0.05, 0.2, 6, 26, rimHex, { y: p.padHeight + 0.02, rx: Math.PI / 2 });
    opaqueBuilder.cyl(r + 0.28, r + 1.15, h, 22, PALETTE.earthDark, { y: p.padHeight - h / 2 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.4;
      opaqueBuilder.box(0.92, 0.5, 0.56, i % 2 ? PALETTE.stone : PALETTE.stoneDark, {
        x: Math.cos(a) * (r + 0.12), y: p.padHeight - 0.12, z: Math.sin(a) * (r + 0.12), ry: -a,
      });
    }
    // Pad ground cover: a couple of stone slabs / moss wedges.
    opaqueBuilder.box(1.8, 0.06, 1.1, PALETTE.stoneWarm, {
      x: r * 0.45, y: p.padHeight + 0.05, z: r * 0.42, ry: 0.5,
    });
    opaqueBuilder.box(1.1, 0.06, 0.8, PALETTE.moss, {
      x: -r * 0.35, y: p.padHeight + 0.05, z: -r * 0.5, ry: -0.3,
    });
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

// Secondary shrine-style beacons along the far shoulder for context? Keep
// scene focused: one hamlet, one vista shrine, one mooring, one ship.

// Player ship start pose (clear of all collision bounds).
const shipStart = { x: 3.2, y: 8.0, z: 581, yaw: -0.25 };
const shipState = { x: shipStart.x, y: shipStart.y, z: shipStart.z, yaw: shipStart.yaw, hit: null, hitAt: -99 };

// Deterministic trees + boulders for scale context (merged into static mesh).
const scatterRng = world.rngFor(11, 47, 407);
function clearOfStructures(x, z, margin) {
  for (const p of allPlots) {
    if (Math.hypot(x - p.x, z - p.z) < p.padRadius + margin) return false;
  }
  for (const pt of pathPointList) {
    if (Math.hypot(x - pt.x, z - pt.z) < 4.0 + margin * 0.5) return false;
  }
  if (Math.hypot(x - shipStart.x, z - shipStart.z) < 5.5) return false;
  return true;
}
let treeCount = 0;
for (let tries = 0; tries < 120 && treeCount < 12; tries++) {
  const x = minX + 18 + scatterRng() * (maxX - minX - 36);
  const z = minZ + 18 + scatterRng() * (maxZ - minZ - 36);
  if (world.riverDistance(x, z) < 5.0) continue;
  const h = world.terrainHeight(x, z);
  if (h > 46 || world.terrainSlope(x, z) > 0.95) continue;
  if (!clearOfStructures(x, z, 5.5)) continue;
  if (Math.abs(x - world.canyonCenter(z)) < 4) continue;
  const y = sceneHeight(x, z) - 0.15;
  const sc = 0.78 + scatterRng() * 0.48;
  opaqueBuilder.withBase(poseMatrix(x, y, z, scatterRng() * TAU, sc), () => {
    buildParasolTree(opaqueBuilder, { tone: scatterRng() });
  });
  treeCount++;
}
let rockCount = 0;
for (let tries = 0; tries < 120 && rockCount < 10; tries++) {
  const x = minX + 14 + scatterRng() * (maxX - minX - 28);
  const z = minZ + 14 + scatterRng() * (maxZ - minZ - 28);
  if (world.riverDistance(x, z) < 4.2) continue;
  const h = world.terrainHeight(x, z);
  if (h > 55) continue;
  if (!clearOfStructures(x, z, 2.2)) continue;
  const y = sceneHeight(x, z) - 0.2;
  const sc = 0.55 + scatterRng() * 0.9;
  opaqueBuilder.withBase(poseMatrix(x, y, z, scatterRng() * TAU, sc), () => {
    buildBoulder(opaqueBuilder, { size: 1, tone: scatterRng(), ry: scatterRng() * TAU });
  });
  rockCount++;
}

const opaqueMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const glowMat = new THREE.MeshBasicMaterial({
  vertexColors: true, transparent: true, opacity: 0.9,
  blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
});
const staticMesh = new THREE.Mesh(opaqueBuilder.merge(), opaqueMat);
staticMesh.name = "static-structures";
scene.add(staticMesh);
const staticGlow = new THREE.Mesh(glowBuilder.merge(), glowMat);
staticGlow.name = "static-glow";
scene.add(staticGlow);

// ---------------------------------------------------------------------------
// Flying sky-house (mega mooring plot) + tethers + slow bob/drift
// ---------------------------------------------------------------------------
const flyOpaqueBuilder = new MeshBuilder(THREE);
const flyGlowBuilder = new MeshBuilder(THREE);
buildFlyingHouse(flyOpaqueBuilder, flyGlowBuilder);
const flyingGroup = new THREE.Group();
flyingGroup.name = "flying-house";
const flyOpaque = new THREE.Mesh(flyOpaqueBuilder.merge(), opaqueMat);
flyOpaque.name = "flying-house-opaque";
const flyGlow = new THREE.Mesh(flyGlowBuilder.merge(), glowMat);
flyGlow.name = "flying-house-glow";
flyingGroup.add(flyOpaque, flyGlow);
const skyPoint = new THREE.PointLight(0xffd79a, 24, 90, 2);
skyPoint.position.set(0, -9, 0);
flyingGroup.add(skyPoint);
scene.add(flyingGroup);

const flyMeta = TIERS.mega.flying;
const flyBase = {
  x: mooring.x,
  y: mooring.padHeight + flyMeta.altitudeAbovePad,
  z: mooring.z,
};
const flight = {
  x: flyBase.x, y: flyBase.y, z: flyBase.z, yaw: mooring.yaw,
  bob: 0, driftX: 0, driftZ: 0, driftYaw: 0,
};
const spireAnchors = MOORING_ANCHORS.map((a) => {
  const cs = Math.cos(mooring.yaw), sn = Math.sin(mooring.yaw);
  return {
    x: mooring.x + a.x * cs + a.z * sn,
    y: mooring.padHeight + a.y,
    z: mooring.z - a.x * sn + a.z * cs,
  };
});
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
const _tetherA = new THREE.Vector3();
const _tetherB = new THREE.Vector3();
const _tetherMid = new THREE.Vector3();
const _tetherDir = new THREE.Vector3();
function updateTethers(yaw, px, py, pz) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  for (let i = 0; i < 3; i++) {
    const l = FLYING_ATTACH_POINTS[i];
    _tetherB.set(px + l.x * cs + l.z * sn, py + l.y, pz - l.x * sn + l.z * cs);
    _tetherA.set(spireAnchors[i].x, spireAnchors[i].y, spireAnchors[i].z);
    _tetherMid.addVectors(_tetherA, _tetherB).multiplyScalar(0.5);
    _tetherDir.subVectors(_tetherB, _tetherA);
    const len = _tetherDir.length() || 1;
    const mesh = tetherMeshes[i];
    mesh.position.copy(_tetherMid);
    mesh.quaternion.setFromUnitVectors(yAxis, _tetherDir.normalize());
    mesh.scale.set(1, len, 1);
  }
}
function applyFlightPose(t) {
  // Slow anchored motion: ~28s bob (-1.7..+1.7u), ~57s lateral drift (+-1.1u),
  // ~90s yaw sway. The mooring terraces hide the amplitude at distance.
  const bob = Math.sin(t * 0.22) * 1.7;
  const driftX = Math.sin(t * 0.11 + 0.6) * 1.1;
  const driftZ = Math.cos(t * 0.09) * 0.9;
  const driftYaw = Math.sin(t * 0.07) * 0.035;
  const yaw = mooring.yaw + driftYaw;
  const x = flyBase.x + driftX;
  const y = flyBase.y + bob;
  const z = flyBase.z + driftZ;
  flyingGroup.position.set(x, y, z);
  flyingGroup.rotation.y = yaw;
  flight.x = x; flight.y = y; flight.z = z; flight.yaw = yaw;
  flight.bob = bob; flight.driftX = driftX; flight.driftZ = driftZ; flight.driftYaw = driftYaw;
  updateTethers(yaw, x, y, z);
}

// ---------------------------------------------------------------------------
// Player ship
// ---------------------------------------------------------------------------
const shipOpaqueBuilder = new MeshBuilder(THREE);
const shipGlowBuilder = new MeshBuilder(THREE);
buildShip(shipOpaqueBuilder, shipGlowBuilder);
const shipGroup = new THREE.Group();
shipGroup.name = "player-ship";
shipGroup.scale.setScalar(SHIP_SCALE);
const shipOpaque = new THREE.Mesh(shipOpaqueBuilder.merge(), opaqueMat);
const shipGlow = new THREE.Mesh(shipGlowBuilder.merge(), glowMat);
shipOpaque.name = "player-ship-opaque";
shipGlow.name = "player-ship-glow";
shipGroup.add(shipOpaque, shipGlow);
scene.add(shipGroup);

// ---------------------------------------------------------------------------
// Collision (bounds from placement2.js; bob/drift tracked for the sky-house)
// ---------------------------------------------------------------------------
const SHIP_RADIUS = 1.2;
function collisionOptions(plot) {
  if (plot.tier !== "mega") return undefined;
  return {
    bobOffset: flight.bob,
    driftX: flight.driftX,
    driftZ: flight.driftZ,
    driftYaw: flight.driftYaw,
  };
}
function hitAt(x, y, z, margin = SHIP_RADIUS) {
  for (const p of allPlots) {
    const shape = pointHitsPlot(p, x, y, z, margin, collisionOptions(p));
    if (shape) return { plot: p, shape };
  }
  return null;
}
function setShip(x, y, z) {
  shipState.x = x; shipState.y = y; shipState.z = z;
  shipGroup.position.set(x, y, z);
}
function moveShip(dx, dy, dz) {
  const hit = hitAt(shipState.x + dx, shipState.y + dy, shipState.z + dz);
  if (!hit) {
    setShip(shipState.x + dx, shipState.y + dy, shipState.z + dz);
    if (dx || dz) shipState.yaw = Math.atan2(dx, dz);
    shipState.hit = null;
    return true;
  }
  const slides = [[dx, 0, 0], [0, 0, dz], [0, dy, 0]];
  for (const s of slides) {
    if (!s[0] && !s[1] && !s[2]) continue;
    if (!hitAt(shipState.x + s[0], shipState.y + s[1], shipState.z + s[2])) {
      setShip(shipState.x + s[0], shipState.y + s[1], shipState.z + s[2]);
      shipState.hit = hit.shape.label;
      shipState.hitAt = simTime;
      return true;
    }
  }
  shipState.hit = hit.shape.label;
  shipState.hitAt = simTime;
  return false;
}

// ---------------------------------------------------------------------------
// Camera views + orbit
// ---------------------------------------------------------------------------
const VIEWS = {
  scale:     { pos: [4, 52, 395], target: [0, 42, 590] },
  hamlet:    { pos: [0, 10, 548], target: [11.5, 2.2, 602] },
  grounding: { pos: [1.5, 5.2, 586], target: [11.2, 1.8, 600] },
  mooring:   { pos: [12, 86, 624], target: [-75.9, 82, 538] },
  shrine:    { pos: [98, 48, 656], target: [75.7, 42.5, 685] },
};
const cam = {
  target: new THREE.Vector3(),
  yaw: 0, pitch: 0, dist: 100,
};
let needsRender = true;
let viewName = params.get("view") && VIEWS[params.get("view")] ? params.get("view") : "scale";
function updateCameraFromOrbit() {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camera.position.set(
    cam.target.x + Math.sin(cam.yaw) * cp * cam.dist,
    cam.target.y + sp * cam.dist,
    cam.target.z + Math.cos(cam.yaw) * cp * cam.dist,
  );
  camera.lookAt(cam.target);
}
function setView(name) {
  const key = VIEWS[name] ? name : "scale";
  viewName = key;
  const v = VIEWS[key];
  cam.target.set(v.target[0], v.target[1], v.target[2]);
  const dx = v.pos[0] - v.target[0];
  const dy = v.pos[1] - v.target[1];
  const dz = v.pos[2] - v.target[2];
  cam.dist = Math.hypot(dx, dy, dz) || 10;
  cam.yaw = Math.atan2(dx, dz);
  cam.pitch = Math.asin(clamp(dy / cam.dist, -1, 1));
  updateCameraFromOrbit();
  needsRender = true;
}
setView(viewName);

// ---------------------------------------------------------------------------
// Input + animation
// ---------------------------------------------------------------------------
const keys = new Set();
let simTime = 0;
let manualTime = 0;
let paused = false;
let lastStats = { calls: 0, triangles: 0 };
let frames = 0;
let ready = false;

window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === "Digit1") setView("scale");
  else if (e.code === "Digit2") setView("hamlet");
  else if (e.code === "Digit3") setView("grounding");
  else if (e.code === "Digit4") setView("mooring");
  else if (e.code === "Digit5") setView("shrine");
  else if (e.code === "KeyR") { setShip(shipStart.x, shipStart.y, shipStart.z); shipState.yaw = shipStart.yaw; }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());

let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  drag = { x: e.clientX, y: e.clientY };
  if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
});
window.addEventListener("pointermove", (e) => {
  if (!drag) return;
  cam.yaw -= (e.clientX - drag.x) * 0.005;
  cam.pitch = clamp(cam.pitch + (e.clientY - drag.y) * 0.004, -1.35, 1.45);
  drag = { x: e.clientX, y: e.clientY };
  updateCameraFromOrbit();
});
window.addEventListener("pointerup", () => { drag = null; });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.001), 6, 520);
  updateCameraFromOrbit();
}, { passive: false });

function updateShipInput(dt) {
  let f = 0, r = 0, u = 0;
  if (keys.has("KeyW") || keys.has("ArrowUp")) f += 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) f -= 1;
  if (keys.has("KeyD") || keys.has("ArrowRight")) r += 1;
  if (keys.has("KeyA") || keys.has("ArrowLeft")) r -= 1;
  if (keys.has("Space")) u += 1;
  if (keys.has("KeyC") || keys.has("ControlLeft")) u -= 1;
  if (!f && !r && !u) return;
  const fwd = new THREE.Vector3(
    cam.target.x - camera.position.x, 0, cam.target.z - camera.position.z,
  );
  if (fwd.lengthSq() < 1e-5) fwd.set(0, 0, 1);
  fwd.normalize();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const boost = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 3.2 : 1;
  const speed = 13 * boost * dt;
  const dx = (fwd.x * f + right.x * r) * speed;
  const dz = (fwd.z * f + right.z * r) * speed;
  const dy = u * speed * 0.7;
  moveShip(dx, dy, dz);
}

const hudBody = document.getElementById("hud-body");
const statsEl = document.getElementById("stats");
let pathLength = 0;
for (let i = 0; i < pathPointList.length - 1; i++) {
  pathLength += Math.hypot(pathPointList[i + 1].x - pathPointList[i].x, pathPointList[i + 1].z - pathPointList[i].z);
}
let hudTick = 0;
function updateHud() {
  if (!hudBody || (hudTick++ % 4) !== 0) return;
  const hitLabel = shipState.hit && simTime - shipState.hitAt < 2.5 ? ` · BLOCKED: ${shipState.hit}` : "";
  hudBody.innerHTML =
    `<b>Hamlet</b> ${hamlet.plots.length} houses · path ${pathLength.toFixed(0)}u · pads ${TIERS.midi.padRadius}u flattened` +
    `<br><b>Mooring</b> (${mooring.x.toFixed(0)}, ${mooring.z.toFixed(0)}) · pad ${mooring.padHeight.toFixed(1)}u · ` +
    `sky-house +${flyMeta.altitudeAbovePad}u (y ${flyBase.y.toFixed(0)})` +
    `<br><b>Shrine</b> vista ${shrine.vistaScore.toFixed(2)} at (${shrine.x.toFixed(0)}, ${shrine.z.toFixed(0)}) · pad ${shrine.padHeight.toFixed(1)}u` +
    `<br><b>Sky-house</b> bob ${flight.bob.toFixed(2)}u · drift (${flight.driftX.toFixed(2)}, ${flight.driftZ.toFixed(2)})u` +
    `<br><b>Ship</b> (${shipState.x.toFixed(1)}, ${shipState.y.toFixed(1)}, ${shipState.z.toFixed(1)})${hitLabel}`;
  if (statsEl) {
    statsEl.innerHTML =
      `<b>${lastStats.calls}</b> draw calls · <b>${lastStats.triangles.toLocaleString()}</b> tris` +
      `<br>view: ${viewName} · t=${simTime.toFixed(1)}s${paused ? " (paused)" : ""}`;
  }
}

function renderNow() {
  applyFlightPose(simTime);
  shipGroup.position.set(shipState.x, shipState.y, shipState.z);
  shipGroup.rotation.y = shipState.yaw;
  updateCameraFromOrbit();
  glowMat.opacity = 0.9 + 0.06 * Math.sin(simTime * 1.25);
  renderer.render(scene, camera);
  lastStats = {
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  };
  hudTick = 0;
  updateHud();
  needsRender = false;
  if (!ready) {
    ready = true;
    if (window.__structures) window.__structures.ready = true;
  }
  return lastStats;
}

let lastFrame = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.06, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (!paused) {
    simTime += dt;
    updateShipInput(dt);
    needsRender = true;
  } else {
    simTime = manualTime;
    if (keys.size) {
      updateShipInput(dt);
      needsRender = true;
    }
  }
  // While paused (headless screenshots) only draw on demand: the software
  // renderer is expensive on the Pi and the pose is deterministic.
  if (needsRender) renderNow();
  frames++;
}
window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

// ---------------------------------------------------------------------------
// Debug / headless hooks
// ---------------------------------------------------------------------------
function stateSnapshot() {
  return {
    view: viewName,
    time: simTime,
    paused,
    placement: {
      hamlet: {
        id: hamlet.hamletId,
        count: hamlet.plots.length,
        pathLength,
        pathWidth: hamlet.pathWidth,
        plots: hamlet.plots.map((p) => ({
          x: +p.x.toFixed(3), z: +p.z.toFixed(3),
          padHeight: +p.padHeight.toFixed(3), padRadius: p.padRadius,
          skirtDepth: +p.skirtDepth.toFixed(3), yaw: +p.yaw.toFixed(4),
          drop: +p.drop.toFixed(3), riverDistance: +p.riverDistance.toFixed(2),
          doorTo: { x: +p.doorTo.x.toFixed(2), z: +p.doorTo.z.toFixed(2) },
        })),
      },
      mooring: {
        x: +mooring.x.toFixed(3), z: +mooring.z.toFixed(3),
        padHeight: +mooring.padHeight.toFixed(3), padRadius: mooring.padRadius,
        skirtDepth: +mooring.skirtDepth.toFixed(3), yaw: +mooring.yaw.toFixed(4),
        vistaScore: +mooring.vistaScore.toFixed(3), drop: +mooring.drop.toFixed(3),
        altitudeAbovePad: flyMeta.altitudeAbovePad,
      },
      shrine: {
        x: +shrine.x.toFixed(3), z: +shrine.z.toFixed(3),
        padHeight: +shrine.padHeight.toFixed(3), padRadius: shrine.padRadius,
        skirtDepth: +shrine.skirtDepth.toFixed(3), yaw: +shrine.yaw.toFixed(4),
        vistaScore: +shrine.vistaScore.toFixed(3), drop: +shrine.drop.toFixed(3),
      },
    },
    flying: {
      x: +flight.x.toFixed(3), y: +flight.y.toFixed(3), z: +flight.z.toFixed(3),
      yaw: +flight.yaw.toFixed(4),
      bob: +flight.bob.toFixed(3), driftX: +flight.driftX.toFixed(3),
      driftZ: +flight.driftZ.toFixed(3), driftYaw: +flight.driftYaw.toFixed(4),
      baseY: +flyBase.y.toFixed(3),
    },
    ship: {
      x: +shipState.x.toFixed(3), y: +shipState.y.toFixed(3), z: +shipState.z.toFixed(3),
      yaw: +shipState.yaw.toFixed(4), scale: SHIP_SCALE,
      length: SHIP_LENGTH, hit: shipState.hit,
    },
    scale: {
      flyingLength: TIERS.mega.flying.length,
      flyingEnvelopeLength: TIERS.mega.flying.envelopeLength,
      flyingEnvelopeDiameter: TIERS.mega.flying.envelopeDiameters,
      houseWidth: TIERS.midi.width,
      houseHeight: TIERS.midi.height,
      shrineWidth: TIERS.mini.width,
      shrineHeight: TIERS.mini.height,
      shipLength: SHIP_LENGTH,
    },
    drawCalls: lastStats.calls,
    triangles: lastStats.triangles,
    treeCount,
    rockCount,
    bounds: {
      minX, maxX, minZ, maxZ,
      terrainTris: terrainIdx.length / 3,
    },
  };
}
function probeCollision() {
  const hp = hamlet.plots[0];
  return {
    houseHit: !!hitAt(hp.x, hp.padHeight + 2.5, hp.z, 0),
    houseMiss: !hitAt(hp.x - 10, hp.padHeight + 2.5, hp.z, 0),
    flyingHit: !!hitAt(flight.x, flight.y, flight.z, 0),
    flyingMiss: !hitAt(flight.x + 18, flight.y, flight.z, 0),
    spireHit: !!hitAt(mooring.x, mooring.padHeight + 10, mooring.z, 0),
    spireMiss: !hitAt(mooring.x + 8, mooring.padHeight + 10, mooring.z, 0),
    shipStartClear: !hitAt(shipStart.x, shipStart.y, shipStart.z),
    shipRadius: SHIP_RADIUS,
    houseBounds: collisionBounds(hp),
    flyingBounds: collisionBounds(mooring, collisionOptions(mooring)),
  };
}

window.__structures = {
  ready: false,
  VIEWS,
  world,
  scene,
  camera,
  renderer,
  placement: { hamlet, mooring, shrine, plots: allPlots },
  setView,
  setTime(t) {
    paused = true;
    manualTime = t;
    simTime = t;
    applyFlightPose(t);
    return renderNow();
  },
  pause() { paused = true; manualTime = simTime; },
  resume() { paused = false; },
  renderNow,
  getState: stateSnapshot,
  probeCollision,
  collisionAt(x, y, z, margin) { return hitAt(x, y, z, margin); },
  setShip(x, y, z) { setShip(x, y, z); return stateSnapshot().ship; },
  moveShip,
};

requestAnimationFrame(frame);
renderNow();
