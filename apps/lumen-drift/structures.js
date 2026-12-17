/**
 * structures.js — procedural buildings, ruins and beacons for Lumen Drift (WS-4).
 *
 * ES module; Three.js is passed in by the caller (`createStructures(THREE, deps)`),
 * world math comes from world.js. Placement is fully deterministic from the
 * world seed: no Math.random() anywhere in this file.
 *
 * Public API
 * ----------
 *   import { createStructures } from "./structures.js";
 *
 *   const structures = createStructures(THREE, {
 *     world: world,                 // createWorld() instance
 *     colors: { accent, secondary, orb, deep, horizon }, // live THREE.Color instances
 *     onPing: (event) => {},        // optional WS-7 stub: called once when a
 *                                   // structure first comes within PING_RADIUS
 *   });
 *   scene.add(structures.group);
 *   // every frame, next to ecosystem.update():
 *   structures.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
 *
 * Returns { group, update, reset, structures, stats, isExcluded, nearest, floorAt, drainEvents }.
 *
 * What it builds
 * --------------
 * Four procedural gouache/ink-shell structure types, each a merged opaque mesh
 * (+ ink contour shell) and a merged additive glow mesh, drawn with InstancedMesh:
 *   - beacon:   tall lantern shrine with a pulsing light + faint sky beam;
 *   - pavilion: stilt watch-hut on the riverbank with glowing windows and a dock;
 *   - bridge:   stone aqueduct spanning the river (flight lane passes under);
 *   - ruins:    broken stone ring / observatory on a landmark shoulder.
 *
 * Placement rules
 * ---------------
 * Every anchor comes from a seeded per-stream RNG (`world.rngFor(index, 0, salt)`):
 *   - never inside the flight lane: non-bridge anchors sit at |dx| >= corridorHalf+2
 *     (the app keeps the ship at |dx| <= corridorHalf+1), bridge piers sit at
 *     |dx| = 14 with the deck 8.4 units above the highest bank (fly under or over);
 *   - never over the river except bridges;
 *   - foundations use the highest terrain sample of the footprint as base and
 *     carry a deep skirt that sinks into the downhill side;
 *   - the whole system streams around the ship (ACTIVE_RADIUS) with hysteresis,
 *     reusing the same deterministic anchors every time you come back.
 *
 * Distance fog
 * ------------
 * Every structure material fades into the same warm horizon haze as the
 * terrain, flora and fauna (LD-024), so structures dissolve smoothly instead
 * of popping in crisp at the streaming radius. The range lives in shared
 * uniforms, so the draw-call count is unchanged.
 *
 * Ship avoidance
 * --------------
 * `floorAt(x, y, z)` returns the lowest safe flight height near a structure
 * (LD-002). app.js lifts the ship over towers, pavilion roofs and bridge
 * decks with it; the bridge arches stay open so you can fly underneath.
 *
 * `structures` is a live array of { id, type, name, x, y, z, active } descriptors
 * for the active set; minimap.js already accepts it via getStructures().
 */
import { createWorld, smoothstep } from "./world.js";

const TAU = Math.PI * 2;

// Spacing/offset/jitter per stream. Offsets are tuned so the opening stretch
// has something to discover without a structure parking on the spawn.
const STREAM_DEFS = {
  beacon: { spacing: 240, offset: 120, jitter: 60, salt: 401 },
  pavilion: { spacing: 300, offset: 60, jitter: 50, salt: 402 },
  bridge: { spacing: 360, offset: 200, jitter: 60, salt: 403 },
  ruins: { spacing: 360, offset: 270, jitter: 24, salt: 404 },
};
const STREAM_ORDER = ["beacon", "pavilion", "bridge", "ruins"];

const TYPE_META = {
  beacon: { name: "Beacon Shrine", radius: 4.5, cap: 4 },
  pavilion: { name: "Stilt Pavilion", radius: 9.5, cap: 3 },
  bridge: { name: "River Span", radius: 16.0, cap: 3 },
  ruins: { name: "Ruined Observatory", radius: 7.0, cap: 3 },
};

const ACTIVE_RADIUS = 235;      // structures stream in/out around the ship
const MOVE_STEP = 6;           // rebuild the active set after this much movement
const PING_RADIUS = 42;        // WS-7 stub: proximity event radius
const MAX_BEACON_POINTS = 8;
const SPAWN_CLEAR = 55;        // keep the opening frame free of structures

// ---------------------------------------------------------------------------
// Pure, deterministic anchor math (also exported for Node smoke checks).
// ---------------------------------------------------------------------------

function flatSpot(world, x0, z0, radius, rng, guard) {
  let bx = x0;
  let bz = z0;
  let best = Infinity;
  const centerH = world.terrainHeight(x0, z0);
  for (let i = 0; i < 9; i++) {
    const ang = rng() * TAU;
    const d = i === 0 ? 0 : rng() * radius;
    const x = x0 + Math.cos(ang) * d;
    const z = z0 + Math.sin(ang) * d;
    if (guard && !guard(x, z)) continue;
    const slope = world.terrainSlope(x, z);
    const h = world.terrainHeight(x, z);
    const score = slope + Math.abs(h - centerH) * 0.015;
    if (score < best) {
      best = score;
      bx = x;
      bz = z;
    }
  }
  return { x: bx, z: bz, slope: best === Infinity ? 99 : best };
}

function groundMax(world, x, z, radius, samples = 8) {
  let max = world.terrainHeight(x, z);
  for (let i = 0; i < samples; i++) {
    const ang = (i / samples) * TAU;
    const h = world.terrainHeight(x + Math.cos(ang) * radius, z + Math.sin(ang) * radius);
    if (h > max) max = h;
  }
  return max;
}

function nearSpawn(world, x, z) {
  const dx = x - world.canyonCenter(0);
  const dz = z;
  return dx * dx + dz * dz < SPAWN_CLEAR * SPAWN_CLEAR;
}

// Deterministic anchor for one stream index. Returns null when the anchor is
// intentionally skipped (spawn clearing). Same inputs -> same output forever.
export function structureAnchor(world, stream, index) {
  const def = STREAM_DEFS[stream];
  if (!def) return null;
  const rng = world.rngFor(index, 0, def.salt);
  const z = def.offset + index * def.spacing + (rng() - 0.5) * def.jitter;

  if (stream === "beacon") {
    const side = rng() < 0.5 ? -1 : 1;
    const hw = world.corridorHalf(z);
    const x0 = world.canyonCenter(z) + side * (hw + 8 + rng() * 6);
    const spot = flatSpot(world, x0, z, 7, rng, (x, zz) =>
      world.riverDistance(x, zz) > 6 &&
      Math.abs(x - world.canyonCenter(zz)) >= world.corridorHalf(zz) + 5);
    if (nearSpawn(world, spot.x, spot.z)) return null;
    return {
      id: "beacon:" + index, stream, index, type: "beacon", name: TYPE_META.beacon.name,
      x: spot.x, y: groundMax(world, spot.x, spot.z, 3.2) - 0.25, z: spot.z,
      rotY: rng() * TAU, scale: 0.9 + rng() * 0.22,
    };
  }

  if (stream === "pavilion") {
    const side = rng() < 0.5 ? -1 : 1;
    const hw = world.corridorHalf(z);
    const x0 = world.canyonCenter(z) + side * (hw + 4.2 + rng() * 2.2);
    const spot = flatSpot(world, x0, z, 6, rng, (x, zz) =>
      world.riverDistance(x, zz) > 4.5 &&
      Math.abs(x - world.canyonCenter(zz)) >= world.corridorHalf(zz) + 2.2);
    if (nearSpawn(world, spot.x, spot.z)) return null;
    return {
      id: "pavilion:" + index, stream, index, type: "pavilion", name: TYPE_META.pavilion.name,
      x: spot.x, y: groundMax(world, spot.x, spot.z, 4.6) - 0.2, z: spot.z,
      rotY: side > 0 ? 0 : Math.PI, scale: 0.9 + rng() * 0.24,
    };
  }

  if (stream === "bridge") {
    // Prefer narrow stretches or fork zones so the span reads as a crossing.
    let bestZ = z;
    let bestScore = Infinity;
    for (let j = -4; j <= 4; j++) {
      const zc = z + j * 12;
      const hw = world.corridorHalf(zc);
      const fork = world.forkZone(zc);
      const bankDiff = Math.abs(
        world.terrainHeight(world.canyonCenter(zc) + 14, zc) -
        world.terrainHeight(world.canyonCenter(zc) - 14, zc)
      );
      const score = hw - fork * 2.4 + bankDiff * 0.3;
      if (score < bestScore) {
        bestScore = score;
        bestZ = zc;
      }
    }
    const x = world.canyonCenter(bestZ);
    const dc = (world.canyonCenter(bestZ + 1) - world.canyonCenter(bestZ - 1)) * 0.5;
    if (nearSpawn(world, x, bestZ)) return null;
    return {
      id: "bridge:" + index, stream, index, type: "bridge", name: TYPE_META.bridge.name,
      x, y: groundMax(world, x, bestZ, 14) - 0.3, z: bestZ,
      rotY: Math.atan(dc), scale: 0.92 + rng() * 0.18,
    };
  }

  // Ruins sit on the shoulder of every second landmark, half-way down the peak.
  const lmIndex = 1 + 2 * index;
  const lmZ = lmIndex * 180 + 90;
  const found = world.landmarks(lmZ, 30);
  let lm = null;
  for (let i = 0; i < found.length; i++) {
    if (!lm || Math.abs(found[i].z - lmZ) < Math.abs(lm.z - lmZ)) lm = found[i];
  }
  if (!lm) return null;
  const dir = lm.x > world.canyonCenter(lmZ) ? -1 : 1;
  const x0 = lm.x + dir * (Math.max(4, lm.radius * 0.6) + rng() * 3);
  const z0 = lmZ + (rng() - 0.5) * 16;
  const spot = flatSpot(world, x0, z0, 8, rng, (x, zz) =>
    Math.abs(x - world.canyonCenter(zz)) > world.corridorHalf(zz) + 3);
  if (nearSpawn(world, spot.x, spot.z)) return null;
  return {
    id: "ruins:" + index, stream, index, type: "ruins", name: TYPE_META.ruins.name,
    x: spot.x, y: groundMax(world, spot.x, spot.z, 5.0) - 0.3, z: spot.z,
    rotY: rng() * TAU, scale: 0.88 + rng() * 0.26,
  };
}

// All anchors from every stream inside |z - centerZ| <= radius, sorted by z/id.
// Purely functional: useful for Node determinism checks and future map layers.
export function anchorsNear(world, centerZ, radius = ACTIVE_RADIUS) {
  const out = [];
  for (let s = 0; s < STREAM_ORDER.length; s++) {
    const stream = STREAM_ORDER[s];
    const def = STREAM_DEFS[stream];
    const kMin = Math.floor((centerZ - radius - def.offset) / def.spacing) - 1;
    const kMax = Math.ceil((centerZ + radius - def.offset) / def.spacing) + 1;
    for (let k = kMin; k <= kMax; k++) {
      const a = structureAnchor(world, stream, k);
      if (a && Math.abs(a.z - centerZ) <= radius) out.push(a);
    }
  }
  out.sort((a, b) => (a.z - b.z) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out;
}

// ---------------------------------------------------------------------------
// LD-002: ship-vs-structure avoidance
// ---------------------------------------------------------------------------
// Solid columns per structure type, in local space (y = 0 at the foundation
// top, before the anchor scale/rotation). `r` is the painted footprint and
// `top` the height the ship is lifted to; `y0` is the underside, so the open
// space under a dock deck stays flyable. A soft ring outside the footprint
// eases the lift in instead of snapping the ship up.
const SHIP_RADIUS = 1.2;   // half-width of the skiff, wings included
const SHIP_HALF_H = 0.7;   // half-height, used for passing under masonry

const STRUCTURE_SOLIDS = {
  beacon: [
    { x: 0, z: 0, r: 1.8, y0: -2.0, top: 12.6 },     // tower, lantern, roof
  ],
  pavilion: [
    { x: 0, z: 0, r: 3.6, y0: -5.0, top: 6.7 },      // stilts, hut, two-tier roof
    { x: -6.4, z: 0, r: 3.5, y0: 1.7, top: 3.6 },    // dock deck, rail and lanterns
  ],
  ruins: [
    { x: 0, z: 0, r: 5.5, y0: -4.0, top: 4.5 },      // platform, stones, dome
  ],
};

// World -> structure local: rotate by -rotY, then divide by the anchor scale.
// The result is a shared scratch record: callers use it immediately and never
// keep it, so the per-frame avoidance loop allocates nothing.
const _local = { x: 0, z: 0, sc: 1 };
function localOf(a, x, z) {
  const sc = a.scale || 1;
  const rot = a.rotY || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const dx = x - a.x;
  const dz = z - a.z;
  _local.x = (dx * cos - dz * sin) / sc;
  _local.z = (dx * sin + dz * cos) / sc;
  _local.sc = sc;
  return _local;
}

function columnFloor(a, v, x, y, z) {
  const p = localOf(a, x, z);
  const ly = (y - a.y) / p.sc;
  if (ly + SHIP_HALF_H < v.y0 || ly >= v.top) return -Infinity;
  const d = Math.hypot(p.x - v.x, p.z - v.z);
  const solid = v.r + SHIP_RADIUS;
  // Wider structures get a wider ease-in ring; small ones stay tight so a
  // near miss beside the lane never turns into an invisible elevator.
  const outer = solid + Math.max(1.0, v.r * 0.6);
  if (d >= outer) return -Infinity;
  const ramp = 1 - smoothstep(solid, outer, d);
  return a.y + p.sc * (ly + (v.top - ly) * ramp);
}

// A bridge is a wall with three arch openings: the ship may fly through an
// arch, but the piers, spandrels and the deck itself are solid.
function bridgeFloor(a, x, y, z) {
  const p = localOf(a, x, z);
  const ly = (y - a.y) / p.sc;
  const top = a.y + 9.7 * p.sc;
  // End piers.
  if (Math.abs(p.x) > 13.0 && Math.abs(p.x) < 15.6 && Math.abs(p.z) < 2.0) return top;
  if (Math.abs(p.z) > 2.4 || Math.abs(p.x) > 13.0) return -Infinity;
  if (ly >= 9.7) return -Infinity;                     // above the parapet
  if (ly + SHIP_HALF_H < -0.2) return -Infinity;       // below the arch sill
  const R = 30 / 6 - 0.55;
  const spring = 8.4 * 0.33;
  for (let i = -1; i <= 1; i++) {
    const dxa = Math.abs(p.x - i * 10);
    if (dxa > R) continue;
    const arc = spring + Math.sqrt(Math.max(0, R * R - dxa * dxa));
    if (ly - SHIP_HALF_H > -0.2 && ly + SHIP_HALF_H < arc) return -Infinity;
  }
  return top;
}

// Lowest safe flight height at (x, y, z) for one structure anchor, or
// -Infinity when the ship is clear. Used by the app's soft avoidance.
export function structureFloorAt(a, x, y, z) {
  if (!a) return -Infinity;
  if (a.type === "bridge") return bridgeFloor(a, x, y, z);
  const list = STRUCTURE_SOLIDS[a.type];
  if (!list) return -Infinity;
  let floor = -Infinity;
  for (let i = 0; i < list.length; i++) {
    const f = columnFloor(a, list[i], x, y, z);
    if (f > floor) floor = f;
  }
  return floor;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createStructures(THREE, deps) {
  "use strict";
  const cfg = deps || {};
  const world = cfg.world || createWorld();

  const colors = cfg.colors || {};
  const accent = colors.accent || new THREE.Color(0xa6ecd4);
  const secondary = colors.secondary || new THREE.Color(0xf0b7a2);
  const orb = colors.orb || new THREE.Color(0xfff0c0);
  const deep = colors.deep || new THREE.Color(0x35595b);
  const horizon = colors.horizon || new THREE.Color(0xe9c9a0);

  const group = new THREE.Group();
  group.name = "structures";

  const SUN_WORLD = new THREE.Vector3(-0.38, 0.82, 0.42).normalize();

  // ---------- Gouache / ink materials ----------

  // Shared distance fog (LD-024), same soft haze as flora/fauna so nothing
  // pops in crisp at the streaming radius. One uniform object per value is
  // reused by every structure material: no extra draw calls, no per-material
  // copies to keep in sync.
  const fogNear = { value: 30 };
  const fogFar = { value: 108 };

  const STRUCT_VERT = `
    attribute vec3 color;
    attribute float aTint;
    uniform vec3 uSunWorld;
    varying vec3 vColor;
    varying float vTint;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying vec3 vSunV;
    varying float vFogDepth;
    void main() {
      vec4 localPos = vec4(position, 1.0);
      vec3 objNormal = normal;
      #ifdef USE_INSTANCING
        localPos = instanceMatrix * localPos;
        objNormal = mat3(instanceMatrix) * objNormal;
      #endif
      vec4 worldPos = modelMatrix * localPos;
      vec4 mv = viewMatrix * worldPos;
      vFogDepth = -mv.z;
      vNormalV = normalize(normalMatrix * objNormal);
      vViewDir = normalize(-mv.xyz);
      vSunV = normalize(mat3(viewMatrix) * uSunWorld);
      vColor = color;
      vTint = aTint;
      gl_Position = projectionMatrix * mv;
    }
  `;

  const STRUCT_FRAG = `
    uniform vec3 uAccent;
    uniform vec3 uSecondary;
    uniform vec3 uHorizon;
    uniform vec3 uOrb;
    uniform vec3 uShade;
    uniform vec3 uRim;
    uniform float uFogNear;
    uniform float uFogFar;
    varying vec3 vColor;
    varying float vTint;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying vec3 vSunV;
    varying float vFogDepth;
    void main() {
      vec3 base = mix(vColor, uAccent, vTint * 0.34);
      base = mix(base, uSecondary, vTint * 0.14);
      vec3 n = normalize(vNormalV);
      vec3 v = normalize(vViewDir);
      float ndl = dot(n, normalize(vSunV));
      float lit = smoothstep(-0.34, 0.50, ndl);
      vec3 col = mix(base * uShade, base, lit);
      col = mix(col, base * 1.10 + vec3(0.035), smoothstep(0.42, 0.92, ndl) * 0.5);
      float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.2);
      col += uRim * rim * 0.10;
      // Warm horizon haze, matching the terrain/sky at distance.
      float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
      vec3 haze = mix(uHorizon, uOrb, 0.34);
      col = mix(col, haze, fog);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const opaqueMat = new THREE.ShaderMaterial({
    uniforms: {
      uAccent: { value: accent },
      uSecondary: { value: secondary },
      uHorizon: { value: horizon },
      uOrb: { value: orb },
      uShade: { value: new THREE.Color(0.72, 0.67, 0.64) },
      uRim: { value: new THREE.Color(0xfff1d6) },
      uSunWorld: { value: SUN_WORLD },
      uFogNear: fogNear,
      uFogFar: fogFar,
    },
    vertexShader: STRUCT_VERT,
    fragmentShader: STRUCT_FRAG,
  });

  const INK_VERT = `
    uniform float uThick;
    varying float vFogDepth;
    void main() {
      vec3 p = position + normalize(normal) * uThick;
      vec4 localPos = vec4(p, 1.0);
      #ifdef USE_INSTANCING
        localPos = instanceMatrix * localPos;
      #endif
      vec4 mv = viewMatrix * modelMatrix * localPos;
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }
  `;
  const INK_FRAG = `
    uniform vec3 uInk;
    uniform vec3 uHorizon;
    uniform vec3 uOrb;
    uniform float uFogNear;
    uniform float uFogFar;
    varying float vFogDepth;
    void main() {
      float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
      vec3 haze = mix(uHorizon, uOrb, 0.34);
      gl_FragColor = vec4(mix(uInk, haze, fog), 1.0);
    }
  `;
  const inkMat = new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: new THREE.Color(0x3a2b25) },
      uHorizon: { value: horizon },
      uOrb: { value: orb },
      uThick: { value: 0.08 },
      uFogNear: fogNear,
      uFogFar: fogFar,
    },
    vertexShader: INK_VERT,
    fragmentShader: INK_FRAG,
    side: THREE.BackSide,
  });

  const GLOW_VERT = `
    attribute vec3 color;
    attribute float aPulse;
    attribute float aAlt;
    varying vec3 vColor;
    varying float vPulse;
    varying float vAlt;
    varying float vFogDepth;
    void main() {
      vec4 localPos = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        localPos = instanceMatrix * localPos;
      #endif
      vec4 mv = viewMatrix * modelMatrix * localPos;
      vFogDepth = -mv.z;
      vColor = color;
      vPulse = aPulse;
      vAlt = aAlt;
      gl_Position = projectionMatrix * mv;
    }
  `;
  const GLOW_FRAG = `
    uniform float uTime;
    uniform vec3 uOrb;
    uniform vec3 uAccent;
    uniform float uFogNear;
    uniform float uFogFar;
    varying vec3 vColor;
    varying float vPulse;
    varying float vAlt;
    varying float vFogDepth;
    void main() {
      float win = 0.62 + 0.38 * sin(uTime * 1.15 + 1.7);
      float beacon = 0.55 + 0.45 * sin(uTime * 2.1);
      float p = mix(win, beacon, vPulse);
      float fade = 1.0 - smoothstep(uFogNear, uFogFar, vFogDepth);
      vec3 tint = mix(uOrb, uAccent, vAlt);
      vec3 col = tint * vColor * (0.55 + p * 1.5);
      gl_FragColor = vec4(col * fade, fade * (0.3 + p * 0.7));
    }
  `;
  const glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOrb: { value: orb },
      uAccent: { value: accent },
      uFogNear: fogNear,
      uFogFar: fogFar,
    },
    vertexShader: GLOW_VERT,
    fragmentShader: GLOW_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // ---------- Beacon light points (one draw call for every beacon) ----------
  const beaconGeo = new THREE.BufferGeometry();
  const beaconPositions = new Float32Array(MAX_BEACON_POINTS * 3);
  const beaconPhases = new Float32Array(MAX_BEACON_POINTS);
  for (let i = 0; i < MAX_BEACON_POINTS; i++) beaconPositions[i * 3 + 1] = -999;
  const beaconPosAttr = new THREE.BufferAttribute(beaconPositions, 3);
  beaconPosAttr.setUsage(THREE.DynamicDrawUsage);
  beaconGeo.setAttribute("position", beaconPosAttr);
  beaconGeo.setAttribute("aPhase", new THREE.BufferAttribute(beaconPhases, 1));
  beaconGeo.setDrawRange(0, 0);

  const beaconMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
      uOrb: { value: orb },
      uFogNear: fogNear,
      uFogFar: fogFar,
    },
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uFogNear;
      uniform float uFogFar;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        float pulse = 0.66 + 0.34 * sin(uTime * 2.0 + aPhase);
        gl_PointSize = clamp(10.0 * uPixelRatio * (150.0 / dist) * pulse, 2.5 * uPixelRatio, 64.0 * uPixelRatio);
        // The beacon spark reads a little further than the masonry, but is
        // still fully gone before the streaming radius (LD-024).
        vFade = (1.0 - smoothstep(uFogNear + 40.0, uFogFar + 70.0, dist)) * pulse;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uOrb;
      varying float vFade;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.4);
        float core = smoothstep(0.32, 0.0, d);
        vec3 col = uOrb * (halo * 0.9 + core * 1.7);
        gl_FragColor = vec4(col * vFade, min(1.0, (halo * 0.7 + core) * vFade));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beaconPoints = new THREE.Points(beaconGeo, beaconMat);
  beaconPoints.frustumCulled = false;
  group.add(beaconPoints);

  // ---------- Geometry helpers ----------
  const C = {
    stoneDark: new THREE.Color(0x6d5c4d),
    stone: new THREE.Color(0xa4907a),
    stoneLight: new THREE.Color(0xc9b89a),
    stoneWarm: new THREE.Color(0xb59a72),
    plaster: new THREE.Color(0xe0cfa8),
    wood: new THREE.Color(0x9a6a44),
    woodDark: new THREE.Color(0x5f4330),
    woodLight: new THREE.Color(0xbd8d5c),
    roof: new THREE.Color(0x8a4f3b),
    roofDark: new THREE.Color(0x5d3a30),
    moss: new THREE.Color(0x7f905a),
    inkWood: new THREE.Color(0x3a2c25),
    brass: new THREE.Color(0xbf9a5a),
    banner: new THREE.Color(0xb7593f),
  };

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  function xform(geo, o) {
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0);
    _q.setFromEuler(_e);
    _p.set(o.x || 0, o.y || 0, o.z || 0);
    _s.set(o.sx === undefined ? 1 : o.sx, o.sy === undefined ? 1 : o.sy, o.sz === undefined ? 1 : o.sz);
    _m.compose(_p, _q, _s);
    const g = geo.clone();
    g.applyMatrix4(_m);
    return g;
  }

  function push(list, geo, o) {
    list.push({
      geo: xform(geo, o),
      color: o.color || C.stone,
      tint: o.tint || 0,
      pulse: o.pulse || 0,
      alt: o.alt || 0,
    });
  }
  function box(list, w, h, d, o) { push(list, new THREE.BoxGeometry(w, h, d), o); }
  function cyl(list, rt, rb, h, seg, o) { push(list, new THREE.CylinderGeometry(rt, rb, h, seg), o); }
  function cone(list, r, h, seg, o) { push(list, new THREE.ConeGeometry(r, h, seg), o); }
  function sphere(list, r, o) { push(list, new THREE.SphereGeometry(r, 10, 8), o); }
  function torus(list, r, tube, o) { push(list, new THREE.TorusGeometry(r, tube, 6, 18), o); }
  function plane(list, w, h, o) { push(list, new THREE.PlaneGeometry(w, h), o); }
  function ring(list, inner, outer, seg, o) { push(list, new THREE.RingGeometry(inner, outer, seg), o); }

  function mergeGeoms(entries) {
    let total = 0;
    const list = [];
    for (let i = 0; i < entries.length; i++) {
      let g = entries[i].geo;
      if (g.index) g = g.toNonIndexed();
      if (!g.attributes.normal) g.computeVertexNormals();
      const count = g.attributes.position.count;
      list.push({ g, count, e: entries[i] });
      total += count;
    }
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const tint = new Float32Array(total);
    const pulse = new Float32Array(total);
    const alt = new Float32Array(total);
    let off = 0;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const g = item.g;
      const e = item.e;
      pos.set(g.attributes.position.array, off * 3);
      nor.set(g.attributes.normal.array, off * 3);
      for (let v = 0; v < item.count; v++) {
        const k = (off + v) * 3;
        col[k] = e.color.r;
        col[k + 1] = e.color.g;
        col[k + 2] = e.color.b;
        tint[off + v] = e.tint;
        pulse[off + v] = e.pulse;
        alt[off + v] = e.alt;
      }
      off += item.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    out.setAttribute("aTint", new THREE.BufferAttribute(tint, 1));
    out.setAttribute("aPulse", new THREE.BufferAttribute(pulse, 1));
    out.setAttribute("aAlt", new THREE.BufferAttribute(alt, 1));
    return out;
  }

  // ---------- Structure builders (local space, y = 0 at foundation top) ----------

  function buildBeacon() {
    const op = [];
    const gl = [];
    // Sunken foundation + stepped plinth.
    cyl(op, 3.0, 3.5, 3.2, 8, { y: -1.2, color: C.stoneDark });
    cyl(op, 3.0, 3.2, 0.35, 8, { y: 0.18, color: C.stone });
    cyl(op, 2.55, 2.75, 0.32, 8, { y: 0.5, color: C.stoneLight });
    cyl(op, 2.1, 2.3, 0.32, 8, { y: 0.82, color: C.stone });
    // Tapered tower with painted bands.
    cyl(op, 1.05, 1.55, 7.0, 8, { y: 4.6, color: C.stoneWarm, tint: 0.05 });
    cyl(op, 1.62, 1.62, 0.22, 8, { y: 2.4, color: C.stoneLight });
    cyl(op, 1.38, 1.38, 0.2, 8, { y: 4.6, color: C.stoneLight });
    cyl(op, 1.12, 1.12, 0.2, 8, { y: 6.8, color: C.stoneLight });
    // Door + lintel.
    box(op, 0.72, 1.5, 0.3, { y: 1.7, z: 1.36, color: C.inkWood });
    box(op, 0.95, 0.18, 0.36, { y: 2.5, z: 1.38, color: C.wood });
    // Gallery, lantern room and roof.
    cyl(op, 1.5, 1.25, 0.32, 8, { y: 8.25, color: C.woodDark });
    cyl(op, 0.92, 0.92, 1.4, 8, { y: 9.12, color: C.plaster, tint: 0.08 });
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + Math.PI / 4;
      box(op, 0.12, 1.5, 0.12, { x: Math.cos(a) * 0.94, y: 9.15, z: Math.sin(a) * 0.94, color: C.woodDark });
      plane(gl, 0.62, 0.78, {
        x: Math.cos(a) * 0.96, y: 9.2, z: Math.sin(a) * 0.96,
        ry: Math.atan2(Math.cos(a), Math.sin(a)),
        color: new THREE.Color(1.0, 0.94, 0.78), pulse: 1, alt: 0.1,
      });
      sphere(gl, 0.1, {
        x: Math.cos(a) * 1.42, y: 8.02, z: Math.sin(a) * 1.42,
        color: new THREE.Color(1, 0.9, 0.7), pulse: 0, alt: 0,
      });
    }
    cyl(op, 0.9, 1.1, 0.18, 8, { y: 9.9, color: C.roofDark });
    cone(op, 1.55, 1.35, 8, { y: 10.5, color: C.roof, tint: 0.5 });
    cyl(op, 0.04, 0.07, 2.0, 5, { y: 11.9, color: C.inkWood });
    sphere(op, 0.16, { y: 12.15, color: C.brass, tint: 0.4 });
    // Beacon core + sky beam (additive).
    sphere(gl, 0.32, { y: 9.55, color: new THREE.Color(1, 0.98, 0.86), pulse: 1, alt: 0.15 });
    cone(gl, 0.5, 12.0, 8, {
      y: 15.6, color: new THREE.Color(0.32, 0.44, 0.4), pulse: 1, alt: 0.45,
    });
    // Banners and weathered stones around the base.
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI + 0.6;
      box(op, 0.34, 1.25, 0.05, {
        x: Math.cos(a) * 1.35, y: 7.55, z: Math.sin(a) * 1.35,
        ry: -a + Math.PI / 2, color: C.banner, tint: 0.9,
      });
    }
    box(op, 0.9, 0.5, 0.6, { x: 2.15, y: 0.22, z: 0.8, ry: 0.4, color: C.moss, tint: 0.1 });
    box(op, 0.7, 0.4, 0.5, { x: -2.0, y: 0.18, z: -1.1, ry: -0.7, color: C.stoneLight });
    return { opaque: op, glow: gl, beacon: new THREE.Vector3(0, 9.55, 0) };
  }

  function buildPavilion() {
    const op = [];
    const gl = [];
    // Stilts down into the slope + cross braces.
    const stiltX = [-2.3, 0, 2.3];
    const stiltZ = [-1.9, 1.9];
    for (let i = 0; i < stiltX.length; i++) {
      for (let j = 0; j < stiltZ.length; j++) {
        cyl(op, 0.16, 0.2, 7.0, 6, { x: stiltX[i], y: -0.8, z: stiltZ[j], color: C.woodDark });
      }
    }
    box(op, 5.6, 0.22, 0.22, { y: 1.35, z: -1.9, color: C.woodDark });
    box(op, 5.6, 0.22, 0.22, { y: 1.35, z: 1.9, color: C.woodDark });
    box(op, 0.22, 0.22, 4.0, { x: -2.3, y: 0.45, color: C.woodDark });
    box(op, 0.22, 0.22, 4.0, { x: 2.3, y: 0.45, color: C.woodDark });
    // Deck + trim.
    box(op, 5.8, 0.3, 4.6, { y: 2.65, color: C.wood });
    box(op, 6.0, 0.15, 0.25, { y: 2.85, z: 2.35, color: C.woodLight });
    box(op, 6.0, 0.15, 0.25, { y: 2.85, z: -2.35, color: C.woodLight });
    // Dock toward the river (-X local).
    for (let i = 0; i < 8; i++) {
      box(op, 0.85, 0.16, 1.0, { x: -3.4 - i * 0.85, y: 2.35, color: i % 2 ? C.wood : C.woodLight });
    }
    for (let i = 0; i < 3; i++) {
      const dx = -4.6 - i * 1.7;
      cyl(op, 0.12, 0.15, 6.4, 6, { x: dx, y: -0.6, z: -0.8, color: C.woodDark });
      cyl(op, 0.12, 0.15, 6.4, 6, { x: dx, y: -0.6, z: 0.8, color: C.woodDark });
      box(op, 0.1, 0.8, 0.1, { x: dx, y: 2.9, z: -0.95, color: C.woodDark });
      box(op, 0.1, 0.8, 0.1, { x: dx, y: 2.9, z: 0.95, color: C.woodDark });
    }
    box(op, 6.4, 0.1, 0.1, { x: -5.6, y: 3.28, z: -0.95, color: C.woodDark });
    box(op, 6.4, 0.1, 0.1, { x: -5.6, y: 3.28, z: 0.95, color: C.woodDark });
    // Hut walls + corner posts.
    box(op, 3.2, 2.0, 2.8, { y: 3.85, color: C.plaster, tint: 0.06 });
    box(op, 1.55, 1.75, 0.14, { y: 3.72, z: 1.42, color: C.woodLight });
    box(op, 1.45, 1.65, 0.1, { y: 3.78, z: 1.5, color: C.woodDark });
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        box(op, 0.22, 2.2, 0.22, { x: sx * 1.55, y: 3.85, z: sz * 1.35, color: C.woodDark });
      }
    }
    // Glowing windows (front + river side).
    plane(gl, 0.7, 0.8, { x: -0.85, y: 3.95, z: 1.58, color: new THREE.Color(1, 0.9, 0.66), pulse: 0, alt: 0 });
    plane(gl, 0.7, 0.8, { x: 0.85, y: 3.95, z: 1.58, color: new THREE.Color(1, 0.9, 0.66), pulse: 0, alt: 0 });
    plane(gl, 0.62, 0.72, { x: -1.62, y: 3.95, z: 0.5, ry: -Math.PI / 2, color: new THREE.Color(1, 0.86, 0.6), pulse: 0, alt: 0 });
    // Two-tier roof.
    cone(op, 3.15, 0.95, 4, { y: 5.25, ry: Math.PI / 4, color: C.roof, tint: 0.45 });
    cone(op, 2.1, 1.0, 4, { y: 5.95, ry: Math.PI / 4, color: C.roofDark, tint: 0.25 });
    box(op, 0.35, 0.18, 0.18, { x: 2.65, y: 5.05, z: 2.65, ry: Math.PI / 4, color: C.roofDark });
    box(op, 0.35, 0.18, 0.18, { x: -2.65, y: 5.05, z: 2.65, ry: Math.PI / 4, color: C.roofDark });
    box(op, 0.35, 0.18, 0.18, { x: 2.65, y: 5.05, z: -2.65, ry: Math.PI / 4, color: C.roofDark });
    box(op, 0.35, 0.18, 0.18, { x: -2.65, y: 5.05, z: -2.65, ry: Math.PI / 4, color: C.roofDark });
    // Lantern pole.
    cyl(op, 0.06, 0.08, 3.2, 5, { x: 2.3, y: 4.2, z: 1.9, color: C.woodDark });
    box(op, 0.4, 0.08, 0.08, { x: 2.1, y: 5.75, z: 1.9, color: C.woodDark });
    sphere(gl, 0.2, { x: 1.95, y: 5.55, z: 1.9, color: new THREE.Color(1, 0.9, 0.7), pulse: 0, alt: 0.25 });
    // Deck railing.
    for (let i = 0; i < 5; i++) {
      box(op, 0.08, 0.75, 0.08, { x: -2.7 + i * 1.35, y: 3.3, z: 2.3, color: C.woodDark });
    }
    box(op, 5.7, 0.08, 0.08, { y: 3.65, z: 2.3, color: C.woodDark });
    return { opaque: op, glow: gl, beacon: null };
  }

  function buildBridge() {
    const op = [];
    const gl = [];
    const S = 30;
    const H = 8.4;
    // Spandrel wall with three arched openings, extruded across the river.
    const shape = new THREE.Shape();
    shape.moveTo(-S / 2, -0.6);
    shape.lineTo(S / 2, -0.6);
    shape.lineTo(S / 2, H);
    shape.lineTo(-S / 2, H);
    shape.closePath();
    const centers = [-S / 3, 0, S / 3];
    for (let i = 0; i < centers.length; i++) {
      const c = centers[i];
      const R = S / 6 - 0.55;
      const spring = H * 0.33;
      const hole = new THREE.Path();
      hole.moveTo(c - R, -0.2);
      hole.lineTo(c - R, spring);
      hole.absarc(c, spring, R, Math.PI, 0, true);
      hole.lineTo(c + R, -0.2);
      hole.closePath();
      shape.holes.push(hole);
    }
    const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: false, curveSegments: 10 });
    bodyGeo.translate(0, 0, -1.1);
    push(op, bodyGeo, { color: C.stoneWarm, tint: 0.06 });
    // Deck, parapets and end piers.
    box(op, S + 0.8, 0.45, 3.0, { y: H + 0.12, color: C.stoneLight });
    box(op, S + 0.8, 0.5, 0.26, { y: H + 0.55, z: 1.42, color: C.stone });
    box(op, S + 0.8, 0.5, 0.26, { y: H + 0.55, z: -1.42, color: C.stone });
    for (let s = -1; s <= 1; s += 2) {
      box(op, 1.6, H + 1.2, 2.8, { x: s * (S / 2 - 0.8), y: (H - 0.8) / 2, color: C.stoneDark });
      box(op, 2.2, 1.1, 3.4, { x: s * (S / 2 - 0.8), y: 0.2, color: C.stoneDark });
      box(op, 2.0, 0.3, 3.2, { x: s * (S / 2 - 0.8), y: H + 0.9, color: C.stoneLight });
      // Parapet lamps.
      cyl(op, 0.08, 0.1, 1.1, 5, { x: s * (S / 2 - 2.2), y: H + 1.0, z: 1.42, color: C.woodDark });
      sphere(gl, 0.2, { x: s * (S / 2 - 2.2), y: H + 1.65, z: 1.42, color: new THREE.Color(1, 0.9, 0.7), pulse: 0, alt: 0.2 });
    }
    // Keystones + hanging lanterns under the deck.
    for (let i = 0; i < centers.length; i++) {
      box(op, 0.5, 0.7, 2.3, { x: centers[i], y: H * 0.33 + (S / 6 - 0.55), color: C.stoneLight });
      sphere(gl, 0.16, { x: centers[i], y: H - 0.9, z: 0, color: new THREE.Color(1, 0.85, 0.62), pulse: 0, alt: 0.35 });
    }
    // A little moss / wear on the deck.
    box(op, 2.2, 0.08, 0.8, { x: 3.4, y: H + 0.38, z: 0.4, color: C.moss, tint: 0.12 });
    return { opaque: op, glow: gl, beacon: null };
  }

  function buildRuins() {
    const op = [];
    const gl = [];
    // Deep foundation skirt + tilted stone platform.
    cyl(op, 5.5, 6.1, 4.4, 10, { y: -1.6, color: C.stoneDark });
    cyl(op, 5.3, 5.6, 0.6, 10, { y: 0.9, color: C.stone });
    cyl(op, 4.5, 4.5, 0.18, 10, { y: 1.22, color: C.stoneLight });
    // Standing stones, some tall, one fallen.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.18;
      const r = 4.45;
      const h = i === 2 || i === 6 ? 0.55 : 1.5 + world.hash01(i, 3, 77) * 2.0;
      const tilt = i === 5 ? 1.45 : (world.hash01(i, 8, 78) - 0.5) * 0.22;
      box(op, 0.62, h, 0.4, {
        x: Math.cos(a) * r, y: 1.2 + h * 0.5, z: Math.sin(a) * r,
        ry: -a + Math.PI / 2, rz: tilt,
        color: i % 3 === 0 ? C.stone : (i % 3 === 1 ? C.stoneWarm : C.stoneLight),
      });
      if (i % 3 === 0 && h > 2.2) {
        box(op, 1.5, 0.3, 0.5, {
          x: Math.cos(a) * (r + 0.25), y: 1.2 + h + 0.12, z: Math.sin(a) * (r + 0.25),
          ry: -a, color: C.stone,
        });
      }
    }
    // Fallen slab + pedestal + broken telescope.
    box(op, 2.6, 0.35, 1.0, { x: 3.1, y: 1.38, z: -2.7, ry: 0.7, rz: 0.05, color: C.stoneWarm });
    cyl(op, 0.8, 1.05, 1.2, 8, { y: 1.9, color: C.stone });
    cyl(op, 0.26, 0.34, 3.0, 8, { x: 0.8, y: 2.9, z: 0.2, rz: -1.0, ry: 0.5, color: C.brass, tint: 0.25 });
    torus(op, 0.36, 0.09, { x: 2.05, y: 3.15, z: 0.35, ry: 0.5, rz: -1.0, color: C.woodDark });
    // Broken dome shell.
    push(op, new THREE.SphereGeometry(2.6, 10, 6, 0, Math.PI * 1.2, 0, Math.PI * 0.45), {
      x: -1.9, y: 1.2, z: -0.8, ry: 0.9, rz: 0.15, color: C.stoneLight, tint: 0.05,
    });
    // Moss patches.
    sphere(op, 0.8, { x: -3.4, y: 1.3, z: 1.8, sy: 0.22, color: C.moss, tint: 0.1 });
    sphere(op, 0.6, { x: 1.6, y: 1.3, z: 3.2, sy: 0.2, color: C.moss, tint: 0.1 });
    // Rune ring + floating shard (accent glow).
    ring(gl, 2.3, 3.4, 24, { y: 1.33, rx: -Math.PI / 2, color: new THREE.Color(0.55, 0.95, 0.8), pulse: 0.25, alt: 1.0 });
    sphere(gl, 0.17, { y: 3.45, color: new THREE.Color(0.8, 1.0, 0.9), pulse: 0.55, alt: 1.0 });
    return { opaque: op, glow: gl, beacon: null };
  }

  const builders = { beacon: buildBeacon, pavilion: buildPavilion, bridge: buildBridge, ruins: buildRuins };

  // ---------- Instanced meshes per type ----------
  const typeMeshes = {};
  for (let s = 0; s < STREAM_ORDER.length; s++) {
    const type = STREAM_ORDER[s];
    const meta = TYPE_META[type];
    const built = builders[type]();
    const opaqueGeo = mergeGeoms(built.opaque);
    const glowGeo = mergeGeoms(built.glow);

    const opaque = new THREE.InstancedMesh(opaqueGeo, opaqueMat, meta.cap);
    const ink = new THREE.InstancedMesh(opaqueGeo, inkMat, meta.cap);
    const glow = new THREE.InstancedMesh(glowGeo, glowMat, meta.cap);
    opaque.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    ink.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    opaque.frustumCulled = false;
    ink.frustumCulled = false;
    glow.frustumCulled = false;
    opaque.count = 0;
    ink.count = 0;
    glow.count = 0;
    opaque.name = "structures-" + type + "-opaque";
    ink.name = "structures-" + type + "-ink";
    glow.name = "structures-" + type + "-glow";
    group.add(opaque, ink, glow);
    typeMeshes[type] = {
      opaque, ink, glow,
      beaconLocal: built.beacon,
      count: 0,
    };
  }

  // ---------- Streaming state ----------
  let activeAnchors = [];
  const structures = [];
  let lastX = 1e9;
  let lastZ = 1e9;
  const anchorCache = new Map();
  const pinged = new Set();
  const events = [];
  let lastPing = null;

  function cachedAnchor(stream, k) {
    const key = stream + ":" + k;
    let a = anchorCache.get(key);
    if (a === undefined) {
      a = structureAnchor(world, stream, k);
      anchorCache.set(key, a);
      if (anchorCache.size > 6000) anchorCache.clear();
    }
    return a;
  }

  const _mat = new THREE.Matrix4();
  const _mq = new THREE.Quaternion();
  const _me = new THREE.Euler();
  const _mp = new THREE.Vector3();
  const _ms = new THREE.Vector3();
  const _bv = new THREE.Vector3();

  function setInstance(mesh, i, a) {
    _me.set(0, a.rotY || 0, 0);
    _mq.setFromEuler(_me);
    _mp.set(a.x, a.y, a.z);
    const sc = a.scale || 1;
    _ms.set(sc, sc, sc);
    _mat.compose(_mp, _mq, _ms);
    mesh.setMatrixAt(i, _mat);
    return _mat;
  }

  function rebuild(shipX, shipZ) {
    // Collect every stream anchor within the active radius.
    const candidates = [];
    for (let s = 0; s < STREAM_ORDER.length; s++) {
      const stream = STREAM_ORDER[s];
      const def = STREAM_DEFS[stream];
      const kMin = Math.floor((shipZ - ACTIVE_RADIUS - def.offset) / def.spacing) - 1;
      const kMax = Math.ceil((shipZ + ACTIVE_RADIUS - def.offset) / def.spacing) + 1;
      for (let k = kMin; k <= kMax; k++) {
        const a = cachedAnchor(stream, k);
        if (!a) continue;
        const dx = a.x - shipX;
        const dz = a.z - shipZ;
        if (dx * dx + dz * dz > ACTIVE_RADIUS * ACTIVE_RADIUS) continue;
        candidates.push(a);
      }
    }
    candidates.sort((a, b) => (a.z - b.z) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    // Deterministic de-overlap: earlier anchors win.
    const kept = [];
    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i];
      let ok = true;
      for (let j = 0; j < kept.length; j++) {
        const b = kept[j];
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const sep = Math.min(18, (TYPE_META[a.type].radius + TYPE_META[b.type].radius) * 0.6);
        if (dx * dx + dz * dz < sep * sep) { ok = false; break; }
      }
      if (ok) kept.push(a);
    }
    activeAnchors = kept;

    const counts = { beacon: 0, pavilion: 0, bridge: 0, ruins: 0 };
    for (let s = 0; s < STREAM_ORDER.length; s++) typeMeshes[STREAM_ORDER[s]].count = 0;
    let beaconSlot = 0;
    for (let i = 0; i < kept.length; i++) {
      const a = kept[i];
      const tm = typeMeshes[a.type];
      if (!tm || tm.count >= TYPE_META[a.type].cap) continue;
      const slot = tm.count;
      const m = setInstance(tm.opaque, slot, a);
      setInstance(tm.ink, slot, a);
      setInstance(tm.glow, slot, a);
      if (a.type === "beacon" && tm.beaconLocal && beaconSlot < MAX_BEACON_POINTS) {
        _bv.copy(tm.beaconLocal).applyMatrix4(m);
        beaconPositions[beaconSlot * 3] = _bv.x;
        beaconPositions[beaconSlot * 3 + 1] = _bv.y;
        beaconPositions[beaconSlot * 3 + 2] = _bv.z;
        beaconPhases[beaconSlot] = world.hash01(a.index, 11, 0) * TAU;
        beaconSlot++;
      }
      tm.count++;
      counts[a.type]++;
    }
    for (let s = 0; s < STREAM_ORDER.length; s++) {
      const type = STREAM_ORDER[s];
      const tm = typeMeshes[type];
      tm.opaque.count = tm.count;
      tm.ink.count = tm.count;
      tm.glow.count = tm.count;
      tm.opaque.instanceMatrix.needsUpdate = true;
      tm.ink.instanceMatrix.needsUpdate = true;
      tm.glow.instanceMatrix.needsUpdate = true;
    }
    beaconGeo.setDrawRange(0, beaconSlot);
    beaconPosAttr.needsUpdate = true;
    beaconGeo.attributes.aPhase.needsUpdate = true;

    // Live descriptor array for minimap / fauna. rotY/scale are also what the
    // ship avoidance needs, so it can work from this public list.
    structures.length = 0;
    for (let i = 0; i < kept.length; i++) {
      const a = kept[i];
      structures.push({
        id: a.id, type: a.type, name: a.name,
        x: a.x, y: a.y, z: a.z, rotY: a.rotY, scale: a.scale, active: true,
      });
    }

    // Re-arm ping bookkeeping for anchors that left the active set.
    const activeIds = new Set();
    for (let i = 0; i < activeAnchors.length; i++) activeIds.add(activeAnchors[i].id);
    pinged.forEach((id) => { if (!activeIds.has(id)) pinged.delete(id); });
  }

  function checkPings(shipX, shipZ, started) {
    if (started !== true) return;
    for (let i = 0; i < activeAnchors.length; i++) {
      const a = activeAnchors[i];
      const dx = a.x - shipX;
      const dz = a.z - shipZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < PING_RADIUS * PING_RADIUS && !pinged.has(a.id)) {
        pinged.add(a.id);
        lastPing = {
          id: a.id, type: a.type, name: a.name,
          x: a.x, y: a.y, z: a.z, distance: Math.sqrt(d2),
        };
        if (events.length < 8) events.push(lastPing);
        if (typeof cfg.onPing === "function") cfg.onPing(lastPing);
      }
    }
  }

  // ---------- Public update ----------
  function update(dt, time, shipX, shipY, shipZ, yaw, speed, started) {
    const sx = typeof shipX === "number" ? shipX : world.canyonCenter(0);
    const sz = typeof shipZ === "number" ? shipZ : 0;
    const t = typeof time === "number" ? time : 0;
    if (Math.abs(sx - lastX) > MOVE_STEP || Math.abs(sz - lastZ) > MOVE_STEP) {
      rebuild(sx, sz);
      lastX = sx;
      lastZ = sz;
    }
    glowMat.uniforms.uTime.value = t;
    beaconMat.uniforms.uTime.value = t;
    checkPings(sx, sz, started);
  }

  function reset() {
    lastX = 1e9;
    lastZ = 1e9;
    pinged.clear();
    events.length = 0;
    lastPing = null;
  }

  // Rule mask for ecosystem placement (called from ecosystem.js when wired):
  // rejects props inside a structure footprint + margin.
  function isExcluded(x, z, margin) {
    const m = typeof margin === "number" ? margin : 2.0;
    for (let s = 0; s < STREAM_ORDER.length; s++) {
      const stream = STREAM_ORDER[s];
      const def = STREAM_DEFS[stream];
      const base = Math.round((z - def.offset) / def.spacing);
      for (let k = base - 1; k <= base + 1; k++) {
        const a = cachedAnchor(stream, k);
        if (!a) continue;
        const dx = x - a.x;
        const dz = z - a.z;
        const r = TYPE_META[stream].radius + m;
        if (dx * dx + dz * dz < r * r) return true;
      }
    }
    return false;
  }

  function nearest(x, z, type) {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < activeAnchors.length; i++) {
      const a = activeAnchors[i];
      if (type && a.type !== type) continue;
      const dx = a.x - x;
      const dz = a.z - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = a; }
    }
    return best ? { structure: best, distance: Math.sqrt(bestD) } : null;
  }

  // Soft ship avoidance (LD-002): the lowest safe flight height around the
  // active structures. app.js lifts the ship to it, like the terrain cushion.
  function floorAt(x, y, z) {
    let floor = -Infinity;
    for (let i = 0; i < structures.length; i++) {
      const f = structureFloorAt(structures[i], x, y, z);
      if (f > floor) floor = f;
    }
    return floor;
  }

  function drainEvents() {
    return events.splice(0, events.length);
  }

  function stats() {
    const counts = { beacon: 0, pavilion: 0, bridge: 0, ruins: 0 };
    for (let i = 0; i < activeAnchors.length; i++) counts[activeAnchors[i].type]++;
    return {
      active: activeAnchors.length,
      counts,
      drawCalls: STREAM_ORDER.length * 3 + 1,
      seed: world.seed,
    };
  }

  // Prime the opening view before the first render.
  rebuild(world.canyonCenter(0), 0);

  return {
    group,
    update,
    reset,
    structures,
    stats,
    isExcluded,
    nearest,
    floorAt,
    drainEvents,
    get lastPing() { return lastPing; },
  };
}
