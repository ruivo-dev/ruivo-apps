/**
 * structures.js — procedural buildings, ruins and beacons for Lumen Drift
 * (judge overhaul: organic-ancient architecture, grounded rock aprons,
 * ribbed detail, patina, reachable beacons).
 *
 * ES module; Three.js is passed in by the caller (`createStructures(THREE, deps)`),
 * world math comes from world.js. Placement is fully deterministic from the
 * world seed: no Math.random() anywhere in this file.
 *
 * Public API
 * ----------
 *   import { createStructures } from "./structures.js";
 *   const structures = createStructures(THREE, {
 *     world: world,
 *     colors: { accent, secondary, orb, deep, horizon },
 *     onPing: (event) => {},
 *   });
 *   scene.add(structures.group);
 *   structures.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
 *   // -> { group, update, reset, structures, stats, isExcluded, nearest,
 *   //      ahead, floorAt, drainEvents }
 *
 * Four procedural structure families, each drawn as one instanced opaque mesh
 * (painted body + reversed-winding ink contour shell, one draw call) plus one
 * instanced additive glow mesh:
 *   - beacon:   ribbed lantern-tree / monolith shrine with a petal crown, warm
 *               slit windows and a long narrow sky beam. Sits INSIDE the
 *               flyable corridor on the river bank (never in the water or deep
 *               in the wall) and is protected from de-overlap eviction so every
 *               deterministic beacon index stays alive for chapters/onboarding.
 *   - pavilion: cluster of ribbed pod huts with parasol roofs hung on three
 *               branching stilt-root trunks, a plank deck and a curling root
 *               dock reaching toward the river; rock piles root every trunk.
 *   - bridge:   slender twin-rib arch span whose deck rides high above the
 *               flight lane (fly under between the ribs or over the parapet);
 *               big tapered piers root into rock aprons on both banks.
 *   - ruins:    leaning broken ribcage, cracked shell wall, broken arch,
 *               fluted columns, fallen drum and a hovering astrolabe lens.
 */
import { createWorld, smoothstep } from "./world.js";

const TAU = Math.PI * 2;

// Spacing/offset/jitter per stream. Offsets are tuned so the opening stretch
// has something to discover without a structure parking on the spawn.
const STREAM_DEFS = {
  beacon: { spacing: 245, offset: 120, jitter: 55, salt: 401 },
  pavilion: { spacing: 300, offset: 62, jitter: 45, salt: 402 },
  bridge: { spacing: 365, offset: 200, jitter: 55, salt: 403 },
  ruins: { spacing: 360, offset: 90, jitter: 24, salt: 404 },
};
const STREAM_ORDER = ["beacon", "pavilion", "bridge", "ruins"];

// radius: painted footprint used by the ecosystem exclusion mask and spacing.
// maxDrop: the tallest height range a foundation may span.
// maxY: keep anchors inside the ship's flyable band (ceiling is 22.5).
const TYPE_META = {
  beacon: { name: "Beacon Shrine", radius: 5.6, cap: 4, maxDrop: 6.2, maxY: 18, sink: 0.2, scale: [1.02, 1.22] },
  pavilion: { name: "Stilt Pavilion", radius: 10.5, cap: 3, maxDrop: 8.5, maxY: 17, sink: 0.15, scale: [1.0, 1.22] },
  bridge: { name: "River Span", radius: 17.0, cap: 3, maxDrop: 7.0, maxY: 22, sink: 0.0, scale: [1.0, 1.12] },
  ruins: { name: "Ruined Observatory", radius: 8.5, cap: 3, maxDrop: 9.5, maxY: 18, sink: 0.2, scale: [1.0, 1.2] },
};

const ACTIVE_RADIUS = 235;      // structures stream in/out around the ship
const MOVE_STEP = 6;           // rebuild the active set after this much movement
const PING_RADIUS = 42;        // WS-7 stub: proximity event radius
const MAX_BEACON_POINTS = 8;
const SPAWN_CLEAR = 55;        // keep the opening frame free of structures

// ---------------------------------------------------------------------------
// Pure, deterministic anchor math (also exported for Node smoke checks).
// ---------------------------------------------------------------------------

function footprintAt(world, x, z, radius, samples = 8) {
  const h0 = world.terrainHeight(x, z);
  let min = h0;
  let max = h0;
  let sum = h0;
  let slope = world.terrainSlope(x, z);
  for (let i = 0; i < samples; i++) {
    const ang = (i / samples) * TAU;
    const px = x + Math.cos(ang) * radius;
    const pz = z + Math.sin(ang) * radius;
    const h = world.terrainHeight(px, pz);
    if (h < min) min = h;
    if (h > max) max = h;
    sum += h;
    const sl = world.terrainSlope(px, pz);
    if (sl > slope) slope = sl;
  }
  return { min, max, mean: sum / (samples + 1), slope };
}

// Pick the flattest, most level spot inside a search disc around (x0, z0).
function findSpot(world, x0, z0, searchRadius, footRadius, rng, guard, maxDrop, maxY) {
  let best = null;
  let bestScore = Infinity;
  const centerH = world.terrainHeight(x0, z0);
  for (let i = 0; i < 24; i++) {
    const ang = rng() * TAU;
    const d = i === 0 ? 0 : rng() * searchRadius;
    const x = x0 + Math.cos(ang) * d;
    const z = z0 + Math.sin(ang) * d;
    if (guard && !guard(x, z)) continue;
    const fp = footprintAt(world, x, z, footRadius);
    const drop = fp.max - fp.min;
    if (maxDrop !== undefined && drop > maxDrop) continue;
    if (maxY !== undefined && fp.max > maxY) continue;
    const score = fp.slope * 9 + drop * 1.6 + Math.abs(fp.mean - centerH) * 0.012 + Math.abs(d) * 0.01;
    if (score < bestScore) {
      bestScore = score;
      best = { x, z, min: fp.min, max: fp.max, mean: fp.mean, slope: fp.slope, drop };
    }
  }
  return best;
}

// Beacon shrines live on the river bank INSIDE the flyable corridor: land
// (outside the river margin), inside |dx| <= corridorHalf - 0.6, near the wall
// foot so they read as landmarks without ever sitting deep inside the wall or
// blocking the middle of the lane. Deterministic search along z escapes fork
// zones where the banks split into channels.
function findBeaconSpot(world, zTarget, side) {
  let best = null;
  let bestScore = Infinity;
  const zOffs = [0, 8, -8, 16, -16, 24, -24, 36, -36, 50, -50, 66, -66];
  for (let zi = 0; zi < zOffs.length; zi++) {
    const z = zTarget + zOffs[zi];
    const c = world.canyonCenter(z);
    const hw = world.corridorHalf(z);
    const fork = world.forkZone ? world.forkZone(z) : 0;
    // Outer bank foot: land just outside the river edge, inside the corridor.
    const offs = [hw - 0.9, hw - 1.8, hw - 2.8, Math.min(hw - 0.9, 6.6), Math.min(hw - 1.2, 5.4)];
    for (let oi = 0; oi < offs.length; oi++) {
      const off = Math.max(4.9, Math.min(hw - 0.6, offs[oi]));
      const x = c + side * off;
      const rd = world.riverDistance(x, z);
      if (rd < 4.55 && oi < offs.length - 1) continue;
      const fp = footprintAt(world, x, z, 3.3, 6);
      const drop = fp.max - fp.min;
      if (fp.max > 18) continue;
      // Prefer level bank plots, close to the target z, outside the water and
      // on non-fork stretches (clean bank silhouette).
      const score = fp.slope * 8 + drop * 1.1 + Math.abs(zOffs[zi]) * 0.045 +
        Math.max(0, 4.8 - rd) * 9 + fork * 6.0 + Math.abs(drop - 1.6) * 0.25;
      if (score < bestScore) {
        bestScore = score;
        best = { x, z, min: fp.min, max: fp.max, mean: fp.mean, slope: fp.slope, drop };
      }
    }
    if (best && Math.abs(zOffs[zi]) === 0 && bestScore < 3.2) break;
  }
  return best;
}

function towardRiver(world, x, z) {
  const c = world.canyonCenter(z);
  const dc = (world.canyonCenter(z + 1) - world.canyonCenter(z - 1)) * 0.5;
  const side = x >= c ? 1 : -1;
  const inv = 1 / Math.sqrt(1 + dc * dc);
  return { x: -side * inv, z: side * dc * inv };
}

function yawToward(dir, axis) {
  if (axis === "+z") return Math.atan2(dir.x, dir.z);
  if (axis === "-x") return Math.atan2(dir.z, -dir.x);
  return Math.atan2(-dir.z, dir.x);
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
  const meta = TYPE_META[stream];
  const scale = meta.scale[0] + rng() * (meta.scale[1] - meta.scale[0]);

  if (stream === "beacon") {
    const side = rng() < 0.5 ? -1 : 1;
    const spot = findBeaconSpot(world, z, side);
    if (!spot || nearSpawn(world, spot.x, spot.z)) return null;
    const dir = towardRiver(world, spot.x, spot.z);
    return {
      id: "beacon:" + index, stream, index, type: "beacon", name: meta.name,
      x: spot.x, y: spot.max - meta.sink, z: spot.z,
      rotY: yawToward(dir, "+z") + (rng() - 0.5) * 0.24,
      scale, drop: spot.drop,
    };
  }

  if (stream === "pavilion") {
    const side = rng() < 0.5 ? -1 : 1;
    const hw = world.corridorHalf(z);
    const x0 = world.canyonCenter(z) + side * (hw + 4.2 + rng() * 2.2);
    const spot = findSpot(world, x0, z, 10, 4.2, rng, (x, zz) =>
      world.riverDistance(x, zz) > 5.0 &&
      Math.abs(x - world.canyonCenter(zz)) >= world.corridorHalf(zz) + 3.0,
      meta.maxDrop, meta.maxY);
    if (!spot || nearSpawn(world, spot.x, spot.z)) return null;
    const dir = towardRiver(world, spot.x, spot.z);
    return {
      id: "pavilion:" + index, stream, index, type: "pavilion", name: meta.name,
      x: spot.x, y: spot.max - meta.sink, z: spot.z,
      rotY: yawToward(dir, "-x") + (rng() - 0.5) * 0.12,
      scale, drop: spot.drop,
    };
  }

  if (stream === "bridge") {
    let bestZ = z;
    let bestScore = Infinity;
    for (let j = -5; j <= 5; j++) {
      const zc = z + j * 12;
      const hw = world.corridorHalf(zc);
      const fork = world.forkZone(zc);
      const bankL = world.terrainHeight(world.canyonCenter(zc) - 14, zc);
      const bankR = world.terrainHeight(world.canyonCenter(zc) + 14, zc);
      const bankDiff = Math.abs(bankL - bankR);
      const score = hw - fork * 2.4 + bankDiff * 0.35;
      if (score < bestScore) {
        bestScore = score;
        bestZ = zc;
      }
    }
    const x = world.canyonCenter(bestZ);
    const dc = (world.canyonCenter(bestZ + 1) - world.canyonCenter(bestZ - 1)) * 0.5;
    const bankH = Math.max(
      world.terrainHeight(x - 14, bestZ),
      world.terrainHeight(x + 14, bestZ),
      world.terrainHeight(x - 13, bestZ),
      world.terrainHeight(x + 13, bestZ)
    );
    if (nearSpawn(world, x, bestZ)) return null;
    return {
      id: "bridge:" + index, stream, index, type: "bridge", name: meta.name,
      x, y: bankH + 0.2, z: bestZ,
      rotY: Math.atan(dc), scale, drop: 0,
    };
  }

  // Ruins sit at every second landmark's valley-facing foot (midway between
  // the bridge stream ticks, so a span rarely crowds them out).
  const lmIndex = 2 * index;
  const lmZ = lmIndex * 180 + 90;
  const found = world.landmarks(lmZ, 34);
  let lm = null;
  for (let i = 0; i < found.length; i++) {
    if (!lm || Math.abs(found[i].z - lmZ) < Math.abs(lm.z - lmZ)) lm = found[i];
  }
  if (!lm) return null;
  const lmSide = lm.x > world.canyonCenter(lmZ) ? 1 : -1;
  let spot = null;
  for (let attempt = 0; attempt < 4 && !spot; attempt++) {
    const x0 = world.canyonCenter(lmZ) + lmSide * (world.corridorHalf(lmZ) + 3.5 + attempt * 2 + rng() * 5);
    const z0 = lmZ + (rng() - 0.5) * 30;
    spot = findSpot(world, x0, z0, 10 + attempt * 5, 4.0, rng, (x, zz) =>
      Math.abs(x - world.canyonCenter(zz)) > world.corridorHalf(zz) + 2.0 &&
      world.riverDistance(x, zz) > 4.8 &&
      world.terrainHeight(x, zz) <= 8.5 + attempt * 2.5,
      meta.maxDrop + attempt * 1.5, Math.min(meta.maxY, 12 + attempt * 3));
  }
  if (!spot || nearSpawn(world, spot.x, spot.z)) return null;
  const dir = towardRiver(world, spot.x, spot.z);
  return {
    id: "ruins:" + index, stream, index, type: "ruins", name: meta.name,
    x: spot.x, y: spot.max - meta.sink, z: spot.z,
    rotY: yawToward(dir, "+x") + (rng() - 0.5) * 0.4,
    scale, drop: spot.drop,
  };
}

// All anchors from every stream inside |z - centerZ| <= radius, sorted by z/id.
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
const SHIP_RADIUS = 1.2;
const SHIP_HALF_H = 0.7;

const STRUCTURE_SOLIDS = {
  beacon: [
    { x: 0, z: 0, r: 1.9, y0: -2.0, top: 13.4 },     // tower, lantern, crown
  ],
  pavilion: [
    { x: 0, z: -0.2, r: 3.7, y0: -5.0, top: 7.7 },   // stilt roots, deck, pods, roofs
    { x: -5.6, z: 0.1, r: 3.3, y0: 1.5, top: 3.5 },  // root dock and its lantern posts
  ],
  ruins: [
    { x: 0, z: 0, r: 5.4, y0: -4.0, top: 4.8 },      // mound, shell wall, ribcage
  ],
};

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
  const outer = solid + Math.max(1.0, v.r * 0.6);
  if (d >= outer) return -Infinity;
  const ramp = 1 - smoothstep(solid, outer, d);
  return a.y + p.sc * (ly + (v.top - ly) * ramp);
}

// Bridge deck height (local y) above the flight lane: cambered walkway.
function bridgeDeckAt(px) {
  const t = Math.max(-1, Math.min(1, px / 15));
  return 10.9 + 0.7 * Math.cos(t * Math.PI * 0.5);
}

// The span is two slender rib arches at local z = +-1.35 carrying a deck well
// above the flight lane. Flying through the middle (|z| < 1.0) passes cleanly
// underneath; crossing a rib plane or rising to deck height lifts over it.
function bridgeFloor(a, x, y, z) {
  const p = localOf(a, x, z);
  if (Math.abs(p.z) > 2.3 || Math.abs(p.x) > 15.4) return -Infinity;
  const ly = (y - a.y) / p.sc;
  const deckTop = bridgeDeckAt(p.x) + 0.35;
  if (ly >= deckTop) return -Infinity;                    // above the parapet
  const under = bridgeDeckAt(p.x) - 0.85;
  // The whole span is open underneath: flying the lane below the ribs passes
  // cleanly instead of being teleported up to the deck when crossing a rib
  // plane. Only a hull already brushing the underside is carried over it.
  if (ly + SHIP_HALF_H < under) return -Infinity;
  if (Math.abs(p.x) > 13.0 || Math.abs(p.z) > 1.0) return a.y + p.sc * deckTop;
  return a.y + p.sc * deckTop;
}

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
  const fogNear = { value: 30 };
  const fogFar = { value: 108 };

  const STRUCT_VERT = `
    attribute vec3 color;
    attribute float aTint;
    attribute float aInk;
    uniform vec3 uSunWorld;
    varying vec3 vColor;
    varying float vTint;
    varying float vInk;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying vec3 vSunV;
    varying float vFogDepth;
    varying vec3 vWorld;
    void main() {
      vec4 localPos = vec4(position, 1.0);
      vec3 objNormal = normal;
      #ifdef USE_INSTANCING
        localPos = instanceMatrix * localPos;
        objNormal = mat3(instanceMatrix) * objNormal;
      #endif
      vec4 worldPos = modelMatrix * localPos;
      vWorld = worldPos.xyz;
      vec4 mv = viewMatrix * worldPos;
      vFogDepth = -mv.z;
      vNormalV = normalize(normalMatrix * objNormal);
      vViewDir = normalize(-mv.xyz);
      vSunV = normalize(mat3(viewMatrix) * uSunWorld);
      vColor = color;
      vTint = aTint;
      vInk = aInk;
      gl_Position = projectionMatrix * mv;
    }
  `;

  const STRUCT_FRAG = `
    uniform vec3 uAccent;
    uniform vec3 uSecondary;
    uniform vec3 uInk;
    uniform vec3 uHorizon;
    uniform vec3 uOrb;
    uniform vec3 uShade;
    uniform vec3 uRim;
    uniform vec3 uAmbient;
    uniform float uFogNear;
    uniform float uFogFar;
    varying vec3 vColor;
    varying float vTint;
    varying float vInk;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying vec3 vSunV;
    varying float vFogDepth;
    varying vec3 vWorld;
    void main() {
      float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
      vec3 haze = mix(uHorizon, uOrb, 0.28);
      if (vInk > 0.5) {
        gl_FragColor = vec4(mix(uInk, haze, fog), 1.0);
        return;
      }
      vec3 base = mix(vColor, uAccent, vTint * 0.22);
      base = mix(base, uSecondary, vTint * 0.12);
      // Weathering / patina streaks from world position.
      float streak = 0.93 + 0.07 * sin(vWorld.y * 2.6 + vWorld.x * 1.9 + vWorld.z * 1.4);
      base *= streak;
      vec3 n = normalize(vNormalV);
      float ndl = dot(n, normalize(vSunV));
      float b = ndl * 0.5 + 0.5;
      float t1 = smoothstep(0.32, 0.41, b);
      float t2 = smoothstep(0.52, 0.61, b);
      float t3 = smoothstep(0.74, 0.82, b);
      vec3 deepCol = base * uShade;
      vec3 midCol = base * 0.9;
      vec3 lightCol = base * 1.1 + vec3(0.03, 0.024, 0.012);
      vec3 brightCol = base * 1.2 + vec3(0.075, 0.06, 0.03);
      vec3 col = mix(deepCol, midCol, t1);
      col = mix(col, lightCol, t2);
      col = mix(col, brightCol, t3);
      // Warm sunlit rim on the upper silhouette.
      float face = clamp(dot(n, normalize(vViewDir)), 0.0, 1.0);
      float rim = pow(1.0 - face, 2.4);
      col = mix(col, uRim, rim * 0.26 * smoothstep(-0.2, 0.6, ndl + 0.2));
      col *= uAmbient;
      float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
      col *= 0.972 + grain * 0.056;
      col = mix(col, haze, fog);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const opaqueMat = new THREE.ShaderMaterial({
    uniforms: {
      uAccent: { value: accent },
      uSecondary: { value: secondary },
      uInk: { value: new THREE.Color(0x2a211c) },
      uHorizon: { value: horizon },
      uOrb: { value: orb },
      uShade: { value: new THREE.Vector3(0.44, 0.54, 0.56) },
      uRim: { value: new THREE.Color(0xffe8bc) },
      uAmbient: { value: new THREE.Vector3(1, 1, 1) },
      uSunWorld: { value: SUN_WORLD },
      uFogNear: fogNear,
      uFogFar: fogFar,
    },
    vertexShader: STRUCT_VERT,
    fragmentShader: STRUCT_FRAG,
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
      float win = 0.58 + 0.42 * sin(uTime * 1.15 + 1.7);
      float beacon = 0.5 + 0.5 * sin(uTime * 2.1);
      float p = mix(win, beacon, vPulse);
      float fade = 1.0 - smoothstep(uFogNear, uFogFar, vFogDepth);
      vec3 tint = mix(uOrb, uAccent, vAlt);
      vec3 col = tint * vColor * (0.34 + p * 0.72);
      gl_FragColor = vec4(col * fade, fade * (0.24 + p * 0.5));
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
        float pulse = 0.7 + 0.3 * sin(uTime * 2.0 + aPhase);
        gl_PointSize = clamp(6.0 * uPixelRatio * (140.0 / dist) * pulse, 2.0 * uPixelRatio, 22.0 * uPixelRatio);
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
        float halo = pow(max(0.0, 1.0 - d), 2.6);
        float core = smoothstep(0.28, 0.0, d);
        vec3 col = uOrb * (halo * 0.42 + core * 0.8);
        gl_FragColor = vec4(col * vFade, min(1.0, (halo * 0.55 + core * 0.8) * vFade));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beaconPoints = new THREE.Points(beaconGeo, beaconMat);
  beaconPoints.frustumCulled = false;
  group.add(beaconPoints);

  // ---------- Volumetric sky beam (v0.42.0) ----------
  // A soft additive cone shaft replacing the old hard translucent rectangle:
  // fresnel-like view falloff dissolves the silhouette edges, noise streaks
  // flow upward, a warm core column sits inside a cool halo, and the shaft
  // fades smoothly out toward the sky. One instanced draw for every beacon.
  const BEAM_BASE_Y = 13.3;
  const BEAM_HEIGHT = 96;
  const beamGeo = new THREE.CylinderGeometry(4.4, 0.5, BEAM_HEIGHT, 28, 20, true);
  beamGeo.translate(0, BEAM_HEIGHT * 0.5, 0);
  beamGeo.computeVertexNormals();
  const beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOrb: { value: orb },
      uAccent: { value: accent },
      uFogNear: fogNear,
      uFogFar: fogFar,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vFogDepth;
      void main() {
        #ifdef USE_INSTANCING
          vec4 lp = instanceMatrix * vec4(position, 1.0);
          vec3 ln = mat3(instanceMatrix) * normal;
        #else
          vec4 lp = vec4(position, 1.0);
          vec3 ln = normal;
        #endif
        vec4 worldPos = modelMatrix * lp;
        vec4 mv = viewMatrix * worldPos;
        vFogDepth = -mv.z;
        vNormalV = normalize(normalMatrix * ln);
        vViewDir = normalize(-mv.xyz);
        vUv = uv;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uOrb;
      uniform vec3 uAccent;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vFogDepth;
      void main() {
        float h = vUv.y;
        // Radial falloff across the cone: bright where the surface faces the
        // camera, fading to zero at the silhouette so no hard edge can show.
        float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.3);
        // Soft base fade, long upper fade into the sky.
        float vfade = smoothstep(0.0, 0.045, h) * (1.0 - smoothstep(0.42, 0.98, h));
        // Rising noise streaks: slow pulse plus two counter-flowing bands.
        float n1 = sin(vUv.x * 37.7 + h * 26.0 - uTime * 1.35);
        float n2 = sin(vUv.x * 19.1 - h * 13.0 + uTime * 0.7 + 1.7);
        float streak = 0.62 + 0.22 * n1 * n2 + 0.16 * sin(vUv.x * 53.0 + h * 41.0 - uTime * 2.1);
        float pulse = 0.86 + 0.14 * sin(uTime * 1.7 + h * 9.0);
        // Warm core column in the middle of the cone, cool accent halo.
        float core = pow(edge, 3.2) * (1.0 - smoothstep(0.0, 0.55, h));
        float halo = edge * (1.0 - edge * 0.35);
        float a = (halo * 0.42 + core * 0.5) * vfade * streak * pulse;
        vec3 col = mix(uAccent * 0.55, uOrb, 0.55 + 0.45 * core);
        col = mix(col, vec3(1.0, 0.95, 0.82), core * 0.45);
        // Distance fade so far beams stay gentle.
        a *= 1.0 - smoothstep(uFogNear + 30.0, uFogNear + 170.0, vFogDepth) * 0.6;
        gl_FragColor = vec4(col * a * 1.75, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, MAX_BEACON_POINTS);
  beamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beamMesh.frustumCulled = false;
  beamMesh.count = 0;
  beamMesh.name = "structures-beacon-beam";
  group.add(beamMesh);

  // ---------- Palette (earthy natural base; patina, moss, warm wood) ----------
  const C = {
    stoneDark: new THREE.Color(0x6b5a4c),
    stone: new THREE.Color(0xa8957c),
    stoneLight: new THREE.Color(0xd8c6a2),
    stoneWarm: new THREE.Color(0xbea179),
    plaster: new THREE.Color(0xe8d5ab),
    wood: new THREE.Color(0xa06e46),
    woodDark: new THREE.Color(0x644837),
    woodLight: new THREE.Color(0xcb9c69),
    roof: new THREE.Color(0xb85f3f),
    roofDark: new THREE.Color(0x7a4632),
    moss: new THREE.Color(0x6f8a4e),
    mossDark: new THREE.Color(0x3f5a3b),
    inkWood: new THREE.Color(0x30241e),
    brass: new THREE.Color(0xb8904f),
    patina: new THREE.Color(0x4f7f74),
    banner: new THREE.Color(0xb2573f),
    bone: new THREE.Color(0xd4c39c),
    boneDark: new THREE.Color(0x8a7a62),
    root: new THREE.Color(0x6a4a34),
    rootLight: new THREE.Color(0xa87c58),
    shell: new THREE.Color(0x9c8f84),
    shellDark: new THREE.Color(0x5e5750),
    glowWarm: new THREE.Color(1.0, 0.86, 0.62),
    glowCool: new THREE.Color(0.62, 0.95, 0.84),
  };

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _c = new THREE.Color();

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
  function sphere(list, r, o) { push(list, new THREE.SphereGeometry(r, 8, 6), o); }
  function torus(list, r, tube, o) { push(list, new THREE.TorusGeometry(r, tube, 6, 16), o); }

  // Paint vertex colours on a geometry (so merged entries can keep gradients,
  // moss caps, strata bands and warm undersides).
  function paintVerts(geo, fn) {
    const pos = geo.getAttribute("position");
    const arr = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      c.copy(geo.userData.baseColor || C.stone);
      fn(pos.getX(i), pos.getY(i), pos.getZ(i), c, i);
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  // Tapered swept tube helper (ribs, roots, branches, tendrils).
  function sweepGeo(pts, seg, radial, radiusFn) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const frames = curve.computeFrenetFrames(seg, false);
    const pos = [];
    const idx = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const p = curve.getPointAt(t);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const r = typeof radiusFn === "function" ? radiusFn(t) : radiusFn;
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * TAU;
        const ca = Math.cos(a) * r;
        const sa = Math.sin(a) * r;
        pos.push(p.x + N.x * ca + B.x * sa, p.y + N.y * ca + B.y * sa, p.z + N.z * ca + B.z * sa);
      }
    }
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < radial; j++) {
        const a0 = i * radial + j;
        const a1 = i * radial + ((j + 1) % radial);
        const b0 = a0 + radial;
        const b1 = a1 + radial;
        idx.push(a0, a1, b0, a1, b1, b0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Organic ribbed tube: swept curve painted with dark foot -> warm mid ->
  // lit top, plus moss on upward-facing stretches.
  function ribTube(list, pts, seg, radial, radiusFn, o) {
    const g = sweepGeo(pts, seg, radial, radiusFn);
    const base = o.color || C.root;
    const light = o.light || C.rootLight;
    const y0 = o.y0 === undefined ? -8 : o.y0;
    const y1 = o.y1 === undefined ? 4 : o.y1;
    g.userData.baseColor = base;
    paintVerts(g, (x, y, z, c) => {
      const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
      c.copy(base).lerp(light, 0.18 + t * 0.72);
      c.multiplyScalar(0.82 + 0.18 * Math.abs(Math.sin(y * 1.9 + x * 1.3 + z * 1.1)));
      if (o.moss && o.moss > 0) c.lerp(C.moss, o.moss * Math.max(0, 1 - t) * 0.5);
    });
    if (o.tint) g.userData.tint = o.tint;
    list.push({ geo: g, color: base, tint: o.tint || 0, pulse: 0, alt: 0 });
    return g;
  }

  // Irregular boulder pile: grounded rock apron pieces with mossy tops.
  function boulder(list, o) {
    const s = o.size || 0.7;
    const g = new THREE.DodecahedronGeometry(1, 0);
    const pos = g.getAttribute("position");
    const seed = o.seed || 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const j = 1 + 0.17 * Math.sin(x * 4.7 + z * 3.1 + seed) + 0.11 * Math.sin(y * 5.3 + x * 2.2 + seed * 2.0);
      pos.setXYZ(i, x * j * s * (o.sx || 1), y * j * s * (o.sy || 0.72), z * j * s * (o.sz || 1));
    }
    g.userData.baseColor = o.color || C.stone;
    paintVerts(g, (x, y, z, c) => {
      const t = Math.max(0, Math.min(1, (y + s * 0.6) / (s * 1.2)));
      c.copy(o.dark || C.stoneDark).lerp(o.color || C.stone, 0.2 + t * 0.8);
      c.lerp(o.light || C.stoneLight, Math.pow(t, 3) * 0.35);
      if (o.moss) c.lerp(C.moss, Math.max(0, (t - 0.45) / 0.55) * o.moss);
    });
    push(list, g, {
      x: o.x, y: o.y, z: o.z, rx: o.rx || 0, ry: o.ry || 0, rz: o.rz || (seed * 0.37) % 0.4,
    });
  }

  // Parasol roof shell with scalloped drooping rim, warm underside and ribs.
  function parasolRoof(op, gl, o) {
    const seg = o.seg || 12;
    const rings = o.rings || 4;
    const R = o.radius;
    const H = o.height;
    const lobes = o.lobes || 6;
    const droop = o.droop === undefined ? R * 0.3 : o.droop;
    const thick = o.thickness === undefined ? 0.16 : o.thickness;
    const seed = o.seed || 0;
    const pos = [];
    const col = [];
    const idx = [];
    function pt(t, a) {
      const lob = 1 + 0.13 * Math.cos(lobes * a + seed) * t * t;
      const rad = R * t * lob;
      const ld = 1 + 0.35 * Math.cos(lobes * a + seed + 0.4) * t * t;
      const y = H * (1 - t * t) - droop * t * t * t * ld + 0.1 * Math.cos(a + seed * 1.3) * t * t;
      return { x: Math.cos(a) * rad, y, z: Math.sin(a) * rad };
    }
    const c = new THREE.Color();
    const topCol = o.top || C.roof;
    const topDark = o.topDark || C.roofDark;
    const underWarm = o.under || C.wood;
    const underDark = C.inkWood;
    // top
    for (let r = 0; r < rings; r++) {
      const t = r / (rings - 1);
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * TAU;
        const p = pt(t, a);
        pos.push(p.x, o.y + p.y, p.z);
        c.copy(topDark).lerp(topCol, 0.2 + t * 0.8).lerp(C.stoneLight, Math.pow(t, 4) * 0.4);
        c.offsetHSL(0, 0.02, 0.03 * Math.sin(a * 5 + t * 5 + seed));
        col.push(c.r, c.g, c.b);
      }
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let s = 0; s < seg; s++) {
        const q0 = r * (seg + 1) + s, q1 = q0 + 1, q2 = q0 + seg + 1, q3 = q2 + 1;
        idx.push(q0, q1, q2, q1, q3, q2);
      }
    }
    // underside
    const topCount = rings * (seg + 1);
    for (let r = 0; r < rings; r++) {
      const tu = 1 - r / (rings - 1);
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * TAU;
        const p = pt(tu, a);
        const under = 0.05 + thick * Math.pow(tu, 1.4);
        pos.push(p.x * 0.98, o.y + p.y - under, p.z * 0.98);
        c.copy(underWarm).lerp(underDark, 0.25 + (1 - tu) * 0.6);
        c.multiplyScalar(0.86 + 0.14 * Math.cos(lobes * a + seed));
        col.push(c.r, c.g, c.b);
      }
    }
    const topRim = (rings - 1) * (seg + 1);
    for (let s = 0; s < seg; s++) {
      idx.push(topRim + s, topCount + s, topRim + s + 1, topRim + s + 1, topCount + s, topCount + s + 1);
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let s = 0; s < seg; s++) {
        const u0 = topCount + r * (seg + 1) + s, u1 = u0 + 1, u2 = u0 + seg + 1, u3 = u2 + 1;
        idx.push(u0, u2, u1, u1, u2, u3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (o.offsetX || o.offsetZ) g.translate(o.offsetX || 0, 0, o.offsetZ || 0);
    op.push({ geo: g, color: C.roof, tint: 0.25, pulse: 0, alt: 0 });
    // Finial
    cyl(op, 0.06, 0.12, 0.9, 5, { x: o.offsetX || 0, y: o.y + H + 0.32, z: o.offsetZ || 0, color: C.inkWood });
    sphere(op, 0.18, { x: o.offsetX || 0, y: o.y + H + 0.86, z: o.offsetZ || 0, color: C.brass, tint: 0.45 });
  }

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
      const vcol = g.attributes.color;
      for (let v = 0; v < item.count; v++) {
        const k = (off + v) * 3;
        if (vcol) {
          col[k] = vcol.array[v * 3];
          col[k + 1] = vcol.array[v * 3 + 1];
          col[k + 2] = vcol.array[v * 3 + 2];
        } else {
          col[k] = e.color.r;
          col[k + 1] = e.color.g;
          col[k + 2] = e.color.b;
        }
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

  const INK_THICK = 0.075;

  function addInkShell(geo, thick) {
    const count = geo.attributes.position.count;
    const pos = geo.attributes.position.array;
    const nor = geo.attributes.normal.array;
    const col = geo.attributes.color.array;
    const tint = geo.attributes.aTint.array;
    const pulse = geo.attributes.aPulse.array;
    const alt = geo.attributes.aAlt.array;
    const outPos = new Float32Array(count * 6);
    const outNor = new Float32Array(count * 6);
    const outCol = new Float32Array(count * 6);
    const outTint = new Float32Array(count * 2);
    const outPulse = new Float32Array(count * 2);
    const outAlt = new Float32Array(count * 2);
    const outInk = new Float32Array(count * 2);
    outPos.set(pos, 0);
    outNor.set(nor, 0);
    outCol.set(col, 0);
    outTint.set(tint, 0);
    outPulse.set(pulse, 0);
    outAlt.set(alt, 0);
    for (let t = 0; t < count; t += 3) {
      for (let k = 0; k < 3; k++) {
        const s = t + (2 - k);
        const d = count + t + k;
        const sx = s * 3;
        const dx = d * 3;
        let nx = nor[sx];
        let ny = nor[sx + 1];
        let nz = nor[sx + 2];
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        outPos[dx] = pos[sx] + nx * thick;
        outPos[dx + 1] = pos[sx + 1] + ny * thick;
        outPos[dx + 2] = pos[sx + 2] + nz * thick;
        outNor[dx] = nor[sx];
        outNor[dx + 1] = nor[sx + 1];
        outNor[dx + 2] = nor[sx + 2];
        outCol[dx] = col[sx];
        outCol[dx + 1] = col[sx + 1];
        outCol[dx + 2] = col[sx + 2];
        outTint[d] = tint[s];
        outPulse[d] = pulse[s];
        outAlt[d] = alt[s];
        outInk[d] = 1;
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(outPos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(outNor, 3));
    out.setAttribute("color", new THREE.BufferAttribute(outCol, 3));
    out.setAttribute("aTint", new THREE.BufferAttribute(outTint, 1));
    out.setAttribute("aPulse", new THREE.BufferAttribute(outPulse, 1));
    out.setAttribute("aAlt", new THREE.BufferAttribute(outAlt, 1));
    out.setAttribute("aInk", new THREE.BufferAttribute(outInk, 1));
    return out;
  }

  // A lathe body painted with horizontal bands + rib shading from angle.
  function latheBand(op, profile, seg, dark, mid, light, o) {
    const pts = profile.map((p) => new THREE.Vector2(p[0], p[1]));
    const g = new THREE.LatheGeometry(pts, seg);
    const y0 = profile[0][1], y1 = profile[profile.length - 1][1];
    g.userData.baseColor = mid;
    paintVerts(g, (x, y, z, c) => {
      const ang = Math.atan2(z, x);
      const t = Math.max(0, Math.min(1, (y - y0) / Math.max(0.001, y1 - y0)));
      c.copy(dark).lerp(mid, 0.15 + t * 0.8).lerp(light, Math.pow(t, 2.5) * 0.5);
      c.multiplyScalar(0.86 + 0.12 * Math.cos(ang * 5.0 + y * 0.5));
      if (o && o.band) c.multiplyScalar(1 - o.band * (0.5 + 0.5 * Math.sin(y * o.bandFreq + 0.6)));
    });
    // Position is applied by the caller (geometry.translate) so multi-part
    // structures can offset the lathe body without double transforms.
    push(op, g, { color: (o && o.color) || mid, tint: (o && o.tint) || 0 });
    return g;
  }

  // ---------- Structure builders (local space, y = 0 at foundation top) ----------

  function buildBeacon() {
    const op = [];
    const gl = [];

    // Grounded rock apron: a deep, strata-painted hillock with a mossy crown
    // plus boulders around the foot. Extends 8u down so the downhill side is
    // always buried in the slope.
    const apron = new THREE.CylinderGeometry(3.3, 5.4, 8.8, 11, 3, false);
    apron.translate(0, -4.2, 0);
    apron.userData.baseColor = C.stone;
    paintVerts(apron, (x, y, z, c) => {
      const ang = Math.atan2(z, x);
      const r = Math.sqrt(x * x + z * z);
      const j = 1 + 0.09 * Math.sin(ang * 4.0 + y * 1.4) + 0.06 * Math.cos(ang * 7.0 - y * 0.8);
      c.copy(C.stoneDark).lerp(C.stoneWarm, 0.25 + Math.max(0, (y + 1.5) / 2.6) * 0.7);
      // strata bands
      c.multiplyScalar(0.82 + 0.2 * Math.abs(Math.sin(y * 2.1 + ang)));
      // moss cap + lit top rim
      const topT = Math.max(0, Math.min(1, (y + 0.35) / 0.8));
      c.lerp(C.moss, topT * 0.72 * (0.55 + 0.45 * Math.cos(ang * 2.0 + 0.4)));
      c.lerp(C.stoneLight, Math.max(0, 1 - Math.abs(y + 0.25) * 2.4) * 0.25);
      if (r < 0.1) c.copy(C.stoneDark);
    });
    // displace apron radially for an eroded, non-cylindrical silhouette
    {
      const p = apron.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const j = 1 + 0.11 * Math.sin(Math.atan2(z, x) * 3 + y * 0.7) + 0.05 * Math.sin(y * 1.9);
        p.setXYZ(i, x * j, y, z * j);
      }
      apron.computeVertexNormals();
    }
    op.push({ geo: apron, color: C.stone, tint: 0, pulse: 0, alt: 0 });
    const apronRocks = [
      [3.1, 0.3, 0.5, 1.05, 1.1], [-2.9, 0.25, 1.3, 0.9, 1.7], [-2.6, 0.2, -2.1, 1.0, 2.3],
      [0.9, 0.2, -3.2, 0.86, 3.1], [2.4, -0.1, -2.5, 0.72, 4.2], [-3.8, -0.7, -0.6, 0.8, 5.0],
      [3.9, -0.8, 1.7, 0.78, 5.8], [1.0, 0.25, 3.2, 0.7, 6.4], [-1.4, 0.2, 3.0, 0.62, 7.1],
    ];
    for (let i = 0; i < apronRocks.length; i++) {
      const r = apronRocks[i];
      boulder(op, {
        x: r[0], y: r[1], z: r[2], size: r[3], seed: r[4],
        moss: 0.78, color: i % 2 ? C.stone : C.stoneWarm, dark: C.stoneDark, light: C.stoneLight,
        ry: r[4] * 1.3,
      });
    }

    // Stepped octagonal plinth (half-buried in the mossy crown).
    latheBand(op, [[2.75, -0.5], [2.6, 0.2], [2.42, 0.3], [2.42, 0.55], [2.2, 0.65], [2.2, 0.86], [1.95, 0.95]], 10,
      C.stoneDark, C.stone, C.stoneLight, { band: 0.1, bandFreq: 5.0 });

    // Flared cocoon/lantern tower body: swells at the belly, pinches at the
    // neck and flares into the lantern gallery.
    const towerProfile = [
      [1.85, 0.9], [1.52, 1.6], [1.24, 2.6], [1.08, 3.6],
      [1.2, 4.6], [1.1, 5.6], [0.94, 6.6], [0.86, 7.4],
      [1.02, 7.9], [0.74, 8.2], [0.86, 8.55], [0.98, 9.05], [1.02, 10.1], [0.86, 10.35],
    ];
    latheBand(op, towerProfile, 12, C.stoneWarm, C.stoneLight, new THREE.Color(0xf2e0b8), {
      band: 0.14, bandFreq: 2.3, tint: 0.04,
    });
    // Carved collar rings (patina bronze) around the tower.
    for (const ry of [2.35, 4.75, 6.85, 8.05]) {
      const rr = ry < 3 ? 1.32 : (ry < 5 ? 1.24 : (ry < 7 ? 1.0 : 1.06));
      push(op, new THREE.TorusGeometry(rr, 0.085, 5, 14), { x: 0, y: ry, z: 0, rx: Math.PI / 2, color: C.patina, tint: 0.25 });
    }

    // Eight vertical ribs climbing the tower (ribbed monolith detail).
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.22;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pts = [
        new THREE.Vector3(ca * 2.0, 0.95, sa * 2.0),
        new THREE.Vector3(ca * 1.62, 2.0, sa * 1.62),
        new THREE.Vector3(ca * 1.22, 3.6, sa * 1.22),
        new THREE.Vector3(ca * 1.3, 4.7, sa * 1.3),
        new THREE.Vector3(ca * 1.04, 6.7, sa * 1.04),
        new THREE.Vector3(ca * 1.08, 8.1, sa * 1.08),
        new THREE.Vector3(ca * 1.14, 9.6, sa * 1.14),
      ];
      ribTube(op, pts, 7, 4, (t) => 0.11 * (1 - t * 0.35), {
        color: C.woodDark, light: C.stoneLight, y0: 0.9, y1: 9.8, moss: i % 2 ? 0.5 : 0.2,
      });
    }

    // Four flared root buttresses gripping the plinth.
    const rootAngles = [0.55, 2.0, 3.55, 5.05];
    for (let i = 0; i < rootAngles.length; i++) {
      const a = rootAngles[i];
      const ca = Math.cos(a), sa = Math.sin(a);
      ribTube(op, [
        new THREE.Vector3(ca * 1.15, 2.5, sa * 1.15),
        new THREE.Vector3(ca * 1.85, 1.35, sa * 1.85),
        new THREE.Vector3(ca * 2.6, 0.45, sa * 2.6),
        new THREE.Vector3(ca * 3.35, -0.35, sa * 3.35),
      ], 5, 4, (t) => 0.3 * (1 - t) + 0.07, {
        color: C.root, light: C.rootLight, y0: -0.4, y1: 2.6, moss: 0.7,
      });
    }

    // Door arch (+z faces the river) with lintel and warm slit.
    push(op, new THREE.BoxGeometry(0.78, 1.5, 0.36), { x: 0, y: 1.72, z: 1.72, color: C.inkWood });
    push(op, new THREE.TorusGeometry(0.47, 0.11, 4, 9, Math.PI), { x: 0, y: 2.46, z: 1.76, color: C.stoneLight, ry: 0 });
    box(op, 1.25, 0.2, 0.42, { y: 2.98, z: 1.78, color: C.stoneWarm });
    for (let i = -1; i <= 1; i += 2) {
      box(op, 0.16, 1.9, 0.3, { x: i * 0.56, y: 1.85, z: 1.74, color: C.stone });
    }
    // Steps down to the bank.
    box(op, 1.5, 0.22, 0.7, { y: 0.98, z: 2.2, color: C.stoneLight });
    box(op, 1.8, 0.22, 0.7, { y: 0.72, z: 2.72, color: C.stone });
    box(op, 2.0, 0.24, 0.7, { y: 0.44, z: 3.22, color: C.stoneWarm });

    // Warm slit windows leaking light from the lantern gallery + mid tower.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const r = 1.0;
      push(gl, new THREE.PlaneGeometry(0.36, 0.94), {
        x: Math.cos(a) * (r + 0.08), y: 9.55, z: Math.sin(a) * (r + 0.08),
        ry: Math.atan2(Math.cos(a), Math.sin(a)),
        color: C.glowWarm, pulse: 1, alt: 0.12,
      });
    }
    for (let i = 0; i < 2; i++) {
      const a = i === 0 ? 2.2 : -0.9;
      push(gl, new THREE.PlaneGeometry(0.16, 0.7), {
        x: Math.cos(a + Math.PI / 2) * 1.28, y: 4.7, z: Math.sin(a + Math.PI / 2) * 1.28,
        ry: Math.atan2(Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2)),
        color: C.glowWarm, pulse: 1, alt: 0.1,
      });
    }

    // Lantern core inside the gallery (small, warm) + petal crown opening
    // around it. Six outer petals + four inner ones = a lantern-flower crown.
    sphere(gl, 0.5, { y: 10.72, color: new THREE.Color(1, 0.86, 0.6), pulse: 1, alt: 0.12 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.25;
      const ca = Math.cos(a), sa = Math.sin(a);
      ribTube(op, [
        new THREE.Vector3(ca * 0.86, 10.2, sa * 0.86),
        new THREE.Vector3(ca * 1.72, 11.0, sa * 1.72),
        new THREE.Vector3(ca * 2.35, 12.05, sa * 2.35),
        new THREE.Vector3(ca * 2.72, 13.25, sa * 2.72),
      ], 5, 4, (t) => 0.3 * (1 - t * 0.74) + 0.03, {
        color: C.roof, light: C.woodLight, y0: 10.2, y1: 13.4, tint: 0.32,
      });
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.85;
      const ca = Math.cos(a), sa = Math.sin(a);
      ribTube(op, [
        new THREE.Vector3(ca * 0.62, 10.45, sa * 0.62),
        new THREE.Vector3(ca * 1.12, 11.5, sa * 1.12),
        new THREE.Vector3(ca * 1.32, 12.65, sa * 1.32),
      ], 4, 4, (t) => 0.2 * (1 - t * 0.7) + 0.025, {
        color: C.patina, light: C.stoneLight, y0: 10.4, y1: 12.7, tint: 0.22,
      });
    }
    push(op, new THREE.TorusGeometry(1.04, 0.09, 5, 14), { x: 0, y: 10.3, z: 0, rx: Math.PI / 2, color: C.brass, tint: 0.35 });
    cyl(op, 0.05, 0.11, 1.05, 5, { y: 12.95, color: C.inkWood });
    sphere(op, 0.17, { y: 13.5, color: C.brass, tint: 0.45 });

    // Hanging bells on cords around the gallery rim (silhouette accent).
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.5;
      const bx = Math.cos(a) * 1.22, bz = Math.sin(a) * 1.22;
      cyl(op, 0.025, 0.025, 0.8, 3, { x: bx, y: 9.85, z: bz, color: C.inkWood });
      const bell = new THREE.ConeGeometry(0.15, 0.34, 6);
      push(op, bell, { x: bx, y: 9.36, z: bz, rx: Math.PI, color: C.roof, tint: 0.35 });
    }

    // (The sky beam is the dedicated volumetric InstancedMesh in the group,
    //  built once at module level; nothing rectangular is pushed here.)

    // ---- Secondary craft pass: brass collars, petal inner ridges, arched
    // window tracery, carved bands, hanging lanterns, cloth and moss. ----
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.25;
      const ca = Math.cos(a), sa = Math.sin(a);
      // brass collar around each petal root
      sphere(op, 0.19, { x: ca * 0.95, y: 10.26, z: sa * 0.95, color: C.brass, tint: 0.4 });
      push(op, new THREE.TorusGeometry(0.19, 0.045, 4, 10), {
        x: ca * 1.42, y: 10.82, z: sa * 1.42, rx: Math.PI / 2 - 0.5, ry: -a, color: C.brass, tint: 0.35,
      });
      // raised inner ridge along the petal back
      ribTube(op, [
        new THREE.Vector3(ca * 0.9, 10.24, sa * 0.9),
        new THREE.Vector3(ca * 1.72, 11.02, sa * 1.72),
        new THREE.Vector3(ca * 2.34, 12.06, sa * 2.34),
        new THREE.Vector3(ca * 2.7, 13.2, sa * 2.7),
      ], 5, 3, (t) => 0.07 * (1 - t * 0.6) + 0.015, {
        color: C.woodLight, light: C.bone, y0: 10.2, y1: 13.2, tint: 0.3,
      });
    }
    // Four arched slit windows with stone tracery frames + carved lintels.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const ca = Math.cos(a), sa = Math.sin(a);
      const wx = ca * 1.12, wz = sa * 1.12;
      const ry = Math.atan2(ca, sa);
      push(op, new THREE.TorusGeometry(0.3, 0.065, 4, 10, Math.PI), {
        x: wx, y: 10.02, z: wz, ry: ry, color: C.stoneLight, tint: 0.06,
      });
      box(op, 0.1, 0.94, 0.12, { x: ca * 1.19 + sa * 0.26, y: 9.55, z: sa * 1.19 - ca * 0.26, ry: ry, color: C.stoneWarm });
      box(op, 0.1, 0.94, 0.12, { x: ca * 1.19 - sa * 0.26, y: 9.55, z: sa * 1.19 + ca * 0.26, ry: ry, color: C.stoneWarm });
      box(op, 0.52, 0.12, 0.16, { x: wx, y: 9.0, z: wz, ry: ry, color: C.brass, tint: 0.3 });
    }
    // Mid-tower slit windows with carved stone surrounds on the river-facing arc.
    for (let i = 0; i < 4; i++) {
      const a = [0.35, 2.0, 3.7, 5.1][i];
      const ca = Math.cos(a), sa = Math.sin(a);
      const ry = Math.atan2(ca, sa);
      push(gl, new THREE.PlaneGeometry(0.24, 0.72), {
        x: ca * 1.12, y: 6.15 + (i % 2) * 1.15, z: sa * 1.12, ry: ry,
        color: C.glowWarm, pulse: 1, alt: 0.12,
      });
      push(op, new THREE.TorusGeometry(0.2, 0.05, 4, 8, Math.PI), {
        x: ca * 1.1, y: 6.52 + (i % 2) * 1.15, z: sa * 1.1, ry: ry, color: C.stoneLight,
      });
      box(op, 0.12, 1.0, 0.12, { x: ca * 1.14 + sa * 0.17, y: 6.15 + (i % 2) * 1.15, z: sa * 1.14 - ca * 0.17, ry: ry, color: C.stoneWarm });
      box(op, 0.12, 1.0, 0.12, { x: ca * 1.14 - sa * 0.17, y: 6.15 + (i % 2) * 1.15, z: sa * 1.14 + ca * 0.17, ry: ry, color: C.stoneWarm });
      box(op, 0.44, 0.14, 0.18, { x: ca * 1.12, y: 5.6 + (i % 2) * 1.15, z: sa * 1.12, ry: ry, color: C.stoneLight });
    }
    // Carved band glyphs around the belly + patina medallions.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.15;
      const ca = Math.cos(a), sa = Math.sin(a);
      box(op, 0.2, 0.3, 0.14, {
        x: ca * 1.42, y: 2.75 + (i % 2) * 0.22, z: sa * 1.42,
        ry: Math.atan2(ca, sa), color: i % 3 === 0 ? C.brass : C.stoneDark, tint: i % 3 === 0 ? 0.35 : 0.1,
      });
    }
    // Hanging rope lanterns from the crown petals (three warm lamps).
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.9;
      const ca = Math.cos(a), sa = Math.sin(a);
      const lx = ca * 2.62, lz = sa * 2.62, ly = 12.5 - i * 0.35;
      cyl(op, 0.024, 0.024, 2.1, 3, { x: lx, y: ly - 0.4, z: lz, color: C.inkWood });
      sphere(gl, 0.17, { x: lx, y: ly - 1.5, z: lz, color: C.glowWarm, pulse: 1, alt: 0.18 });
      push(op, new THREE.ConeGeometry(0.2, 0.24, 6), { x: lx, y: ly - 1.28, z: lz, color: C.brass, tint: 0.4 });
      sphere(op, 0.06, { x: lx, y: ly - 1.72, z: lz, color: C.brass, tint: 0.4 });
    }
    // Hanging cloth banners from the gallery rim (asymmetric, wind-tattered).
    for (let i = 0; i < 3; i++) {
      const a = i * 2.3 + 0.2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const bx = ca * 1.25, bz = sa * 1.25;
      const cloth = new THREE.PlaneGeometry(0.46, 1.5, 2, 4);
      const cp = cloth.getAttribute("position");
      for (let k = 0; k < cp.count; k++) {
        const y = cp.getY(k);
        const wave = Math.sin(y * 4.2 + i) * 0.09 * (0.5 - y / 1.5);
        cp.setZ(k, wave);
        cp.setX(k, cp.getX(k) * (1 - (0.5 - y / 1.5) * 0.35));
      }
      cloth.computeVertexNormals();
      push(op, cloth, {
        x: bx, y: 8.95 - i * 0.12, z: bz, ry: Math.atan2(ca, sa), color: i === 1 ? C.patina : C.banner, tint: 0.3,
      });
    }
    // Moss cushions on tower ledges and root feet.
    boulder(op, { x: 1.38, y: 4.82, z: 0.2, size: 0.36, seed: 8.1, sy: 0.35, moss: 1.0, color: C.moss, dark: C.mossDark, light: C.moss });
    boulder(op, { x: -0.9, y: 6.9, z: 0.62, size: 0.32, seed: 9.2, sy: 0.35, moss: 1.0, color: C.moss, dark: C.mossDark, light: C.moss });
    boulder(op, { x: 0.3, y: 2.42, z: -1.32, size: 0.34, seed: 10.4, sy: 0.35, moss: 1.0, color: C.moss, dark: C.mossDark, light: C.moss });
    // Ladder/steps up the back of the plinth + small rail posts.
    for (let k = 0; k < 4; k++) {
      box(op, 0.9, 0.14, 0.34, { y: 0.5 + k * 0.36, z: 2.55 - k * 0.3, color: k % 2 ? C.stone : C.stoneLight });
    }
    for (let k = 0; k < 2; k++) {
      const sx = k === 0 ? -0.52 : 0.52;
      ribTube(op, [
        new THREE.Vector3(sx, 0.6, 2.74), new THREE.Vector3(sx, 1.3, 2.42), new THREE.Vector3(sx, 2.0, 2.1),
      ], 4, 4, 0.055, { color: C.root, light: C.rootLight, y0: 0.6, y1: 2.0 });
    }

    // Moss drapes and hanging vines on the gallery + buttress.
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.6;
      ribTube(op, [
        new THREE.Vector3(Math.cos(a) * 1.1, 10.15, Math.sin(a) * 1.1),
        new THREE.Vector3(Math.cos(a + 0.12) * 1.16, 9.2, Math.sin(a + 0.12) * 1.16),
        new THREE.Vector3(Math.cos(a + 0.2) * 1.1, 8.2, Math.sin(a + 0.2) * 1.1),
      ], 4, 3, (t) => 0.07 * (1 - t * 0.6) + 0.02, {
        color: C.mossDark, light: C.moss, y0: 8.2, y1: 10.2,
      });
    }
    boulder(op, { x: 2.6, y: 0.58, z: 2.4, size: 0.5, seed: 1.3, moss: 0.9, color: C.stone, dark: C.stoneDark });
    boulder(op, { x: -2.4, y: 0.42, z: -2.5, size: 0.6, seed: 2.7, moss: 0.85, color: C.stoneWarm, dark: C.stoneDark });

    return { opaque: op, glow: gl, beacon: new THREE.Vector3(0, 9.5, 0) };
  }

  function buildPavilion() {
    const op = [];
    const gl = [];

    // Three branching stilt-root trunks: thick, curved and rooted deep below
    // the deck so they always meet the slope (anchor sits on the highest
    // sample of the footprint, downhill sides drop up to ~8u).
    const trunks = [
      { x: -2.3, z: 1.7, lean: 0.3, seed: 0.4 },
      { x: 2.5, z: 1.5, lean: -0.25, seed: 1.8 },
      { x: 0.3, z: -2.4, lean: -0.15, seed: 3.1 },
    ];
    for (let ti = 0; ti < trunks.length; ti++) {
      const T = trunks[ti];
      // main stem
      ribTube(op, [
        new THREE.Vector3(T.x * 1.5, -12.5, T.z * 1.5),
        new THREE.Vector3(T.x * 1.3, -5.2, T.z * 1.3),
        new THREE.Vector3(T.x * 1.12, -1.4, T.z * 1.12),
        new THREE.Vector3(T.x, 0.9, T.z),
        new THREE.Vector3(T.x + T.lean * 0.3, 2.35, T.z),
      ], 10, 6, (t) => 0.24 + 0.34 * Math.pow(1 - t, 1.6) + 0.38 * Math.pow(1 - t, 7), {
        color: C.root, light: C.rootLight, y0: -12.5, y1: 2.4, moss: 0.55,
      });
      // root flares around the trunk lower down
      for (let r = 0; r < 3; r++) {
        const a = (r / 3) * TAU + T.seed * 1.7;
        const ca = Math.cos(a), sa = Math.sin(a);
        ribTube(op, [
          new THREE.Vector3(T.x * 1.16, -1.2, T.z * 1.16),
          new THREE.Vector3(T.x * 1.16 + ca * 0.9, -2.4, T.z * 1.16 + sa * 0.9),
          new THREE.Vector3(T.x * 1.16 + ca * 1.7, -4.6, T.z * 1.16 + sa * 1.7),
        ], 4, 4, (t) => 0.3 * (1 - t) + 0.07, {
          color: C.root, light: C.rootLight, y0: -4.6, y1: -1.0, moss: 0.6,
        });
      }
      // boulders packed around the trunk where it breaks the slope (hugging the
      // trunk lower down so none hang in mid-air on the downhill side)
      const rockYs = [-1.6, -3.1];
      for (let k = 0; k < 2; k++) {
        const a = T.seed * 2.0 + k * 2.4;
        const rr = 0.78 + k * 0.15;
        boulder(op, {
          x: T.x * 1.2 + Math.cos(a) * rr,
          y: rockYs[k],
          z: T.z * 1.2 + Math.sin(a) * rr,
          size: 0.78 - k * 0.16, seed: T.seed * 3.0 + k * 1.7, moss: 0.7,
          color: k ? C.stoneWarm : C.stone, dark: C.stoneDark, light: C.stoneLight,
        });
      }
      // branching arms up to the deck corners
      for (let b = 0; b < 2; b++) {
        const ang = T.seed * 1.3 + b * 2.6 + 0.4;
        const ex = T.x + Math.cos(ang) * 1.35;
        const ez = T.z + Math.sin(ang) * 1.35;
        ribTube(op, [
          new THREE.Vector3(T.x, 1.2, T.z),
          new THREE.Vector3((T.x + ex) * 0.52, 1.95, (T.z + ez) * 0.52),
          new THREE.Vector3(ex, 2.5, ez),
        ], 4, 4, (t) => 0.2 * (1 - t) + 0.08, {
          color: C.root, light: C.rootLight, y0: 1.2, y1: 2.5,
        });
      }
    }

    // Deck: thick round woven platform with plank bands and a carved rim.
    latheBand(op, [[2.9, 2.24], [3.32, 2.34], [3.38, 2.62], [3.28, 2.86], [2.86, 2.94]], 12,
      C.woodDark, C.wood, C.woodLight, { band: 0.16, bandFreq: 9.0 });
    push(op, new THREE.TorusGeometry(3.34, 0.09, 5, 18), { y: 2.62, rx: Math.PI / 2, color: C.stoneLight, tint: 0.1 });

    // Main pod hut: ribbed ovoid shell with glowing slit windows.
    latheBand(op, [[1.35, 2.9], [2.0, 3.25], [2.3, 4.3], [2.2, 5.35], [1.62, 6.18], [0.66, 6.66], [0.0, 6.76]], 12,
      C.stoneWarm, C.plaster, new THREE.Color(0xf4e4bc), { band: 0.12, bandFreq: 2.8 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.3;
      const ca = Math.cos(a), sa = Math.sin(a);
      ribTube(op, [
        new THREE.Vector3(ca * 2.02, 3.1, sa * 2.02),
        new THREE.Vector3(ca * 2.36, 4.3, sa * 2.36),
        new THREE.Vector3(ca * 2.22, 5.42, sa * 2.22),
        new THREE.Vector3(ca * 1.4, 6.34, sa * 1.4),
        new THREE.Vector3(ca * 0.4, 6.78, sa * 0.4),
      ], 5, 4, (t) => 0.1 * (1 - t * 0.5) + 0.03, {
        color: C.woodLight, light: C.plaster, y0: 3.0, y1: 6.8, moss: i % 3 === 0 ? 0.35 : 0,
      });
    }
    // Door (+z) with arch + two warm windows and a river-side slit.
    box(op, 0.86, 1.55, 0.32, { y: 3.62, z: 1.86, color: C.inkWood });
    push(op, new THREE.TorusGeometry(0.47, 0.1, 4, 9, Math.PI), { x: 0, y: 4.36, z: 1.9, color: C.woodLight });
    for (let sx = -1; sx <= 1; sx += 2) {
      push(gl, new THREE.PlaneGeometry(0.42, 0.62), { x: sx * 0.86, y: 4.62, z: 1.93, color: C.glowWarm, pulse: 0, alt: 0.05 });
      box(op, 0.54, 0.1, 0.14, { x: sx * 0.86, y: 4.96, z: 1.9, color: C.woodDark });
      box(op, 0.54, 0.1, 0.14, { x: sx * 0.86, y: 4.28, z: 1.9, color: C.woodDark });
    }
    push(gl, new THREE.PlaneGeometry(0.34, 0.7), { x: -1.98, y: 4.4, z: 0.2, ry: -Math.PI / 2, color: C.glowWarm, pulse: 0, alt: 0.05 });

    // Main parasol roof (scalloped, warm underside, ribs) with mossy crown.
    parasolRoof(op, gl, {
      radius: 3.5, height: 1.4, y: 6.5, seg: 14, rings: 4, lobes: 6, seed: 0.7,
      top: C.roof, topDark: C.roofDark, under: C.woodLight, droop: 1.05,
    });

    // Second smaller pod hanging on the deck shoulder with its own parasol.
    const bx = 2.15, bz = -1.3;
    latheBand(op, [[0.9, 2.86], [1.3, 3.2], [1.48, 4.05], [1.32, 4.92], [0.62, 5.56], [0.0, 5.68]], 10,
      C.stoneWarm, C.plaster, new THREE.Color(0xf2e0b6), { band: 0.12, bandFreq: 3.2, x: bx, z: bz, ry: 0.6 });
    // shift the lathe body to (bx, bz) — latheBand pushed at origin, so rebuild:
    // (the push above was at origin; move its geometry)
    {
      const last = op[op.length - 1];
      last.geo.translate(bx, 0, bz);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.8;
      const ca = Math.cos(a), sa = Math.sin(a);
      ribTube(op, [
        new THREE.Vector3(bx + ca * 1.28, 3.05, bz + sa * 1.28),
        new THREE.Vector3(bx + ca * 1.38, 4.05, bz + sa * 1.38),
        new THREE.Vector3(bx + ca * 1.12, 4.95, bz + sa * 1.12),
        new THREE.Vector3(bx + ca * 0.5, 5.56, bz + sa * 0.5),
      ], 4, 4, (t) => 0.085 * (1 - t * 0.5) + 0.025, {
        color: C.root, light: C.stoneLight, y0: 3.0, y1: 5.6,
      });
    }
    push(gl, new THREE.PlaneGeometry(0.46, 0.36), { x: bx - 0.7, y: 4.2, z: bz + 1.06, ry: -0.5, color: C.glowWarm, pulse: 0, alt: 0.05 });
    parasolRoof(op, gl, {
      radius: 2.35, height: 1.05, y: 5.62, seg: 12, rings: 4, lobes: 5, seed: 2.4,
      top: C.roof, topDark: C.roofDark, under: C.woodLight, droop: 0.7,
      offsetX: bx, offsetZ: bz,
    });
    // glowing lantern hanging under the small roof
    sphere(gl, 0.17, { x: bx + 0.2, y: 5.12, z: bz + 1.25, color: C.glowWarm, pulse: 0, alt: 0.2 });

    // Curling root-tendril dock reaching toward the river (-X local).
    ribTube(op, [
      new THREE.Vector3(-3.0, 2.42, 0.05),
      new THREE.Vector3(-5.0, 2.18, 0.1),
      new THREE.Vector3(-7.2, 2.1, 0.16),
      new THREE.Vector3(-8.7, 2.32, 0.12),
      new THREE.Vector3(-9.25, 2.86, 0.05),
    ], 10, 6, (t) => 0.42 * (1 - t * 0.62) + 0.08, {
      color: C.root, light: C.rootLight, y0: 2.0, y1: 2.9, moss: 0.35,
    });
    // dock planks (slightly tilted slabs following the tendril)
    for (let i = 0; i < 7; i++) {
      const px = -3.75 - i * 0.8;
      const py = 2.5 - i * 0.035 + Math.sin(i * 0.6) * 0.05;
      box(op, 0.66, 0.16, 1.95, {
        x: px, y: py, z: 0.08, ry: (i % 2 ? 0.04 : -0.03), rz: -0.02,
        color: i % 2 ? C.wood : C.woodLight,
      });
    }
    // dock posts + rope rails + lantern at the tip
    for (let i = 0; i < 3; i++) {
      const px = -4.4 - i * 1.55;
      for (let sz = -1; sz <= 1; sz += 2) {
        cyl(op, 0.055, 0.075, 1.0, 5, { x: px, y: 2.98, z: 0.08 + sz * 0.78, color: C.woodDark });
      }
    }
    for (let sz = -1; sz <= 1; sz += 2) {
      ribTube(op, [
        new THREE.Vector3(-4.4, 3.4, 0.08 + sz * 0.78),
        new THREE.Vector3(-5.95, 3.28, 0.08 + sz * 0.78),
        new THREE.Vector3(-7.5, 3.38, 0.08 + sz * 0.78),
      ], 4, 3, 0.03, { color: C.woodDark, light: C.wood, y0: 3.2, y1: 3.5 });
    }
    cyl(op, 0.05, 0.075, 1.6, 5, { x: -8.35, y: 3.28, z: 0.08, color: C.woodDark });
    box(op, 0.42, 0.07, 0.07, { x: -8.18, y: 4.02, z: 0.08, color: C.woodDark });
    sphere(gl, 0.19, { x: -8.05, y: 3.8, z: 0.08, color: C.glowWarm, pulse: 0, alt: 0.22 });

    // Deck railing on the valley side (+z) between the pods.
    for (let i = 0; i < 4; i++) {
      const a = 0.55 + i * 0.42;
      box(op, 0.08, 0.82, 0.08, { x: Math.cos(a) * 3.1, y: 3.32, z: Math.sin(a) * 3.1, color: C.woodDark });
    }
    ribTube(op, [
      new THREE.Vector3(Math.cos(0.45) * 3.12, 3.7, Math.sin(0.45) * 3.12),
      new THREE.Vector3(Math.cos(1.05) * 3.16, 3.78, Math.sin(1.05) * 3.16),
      new THREE.Vector3(Math.cos(1.72) * 3.12, 3.68, Math.sin(1.72) * 3.12),
    ], 4, 3, 0.055, { color: C.woodDark, light: C.wood, y0: 3.5, y1: 3.9 });

    // Hanging vines from the eaves + moss clumps on the roof.
    for (let i = 0; i < 3; i++) {
      const a = 1.4 + i * 1.9;
      const r = 3.02;
      ribTube(op, [
        new THREE.Vector3(Math.cos(a) * r, 6.12, Math.sin(a) * r),
        new THREE.Vector3(Math.cos(a + 0.1) * (r + 0.06), 5.25, Math.sin(a + 0.1) * (r + 0.06)),
        new THREE.Vector3(Math.cos(a + 0.16) * r, 4.3, Math.sin(a + 0.16) * r),
      ], 4, 3, (t) => 0.06 * (1 - t * 0.5) + 0.02, {
        color: C.mossDark, light: C.moss, y0: 4.3, y1: 6.15,
      });
    }
    boulder(op, { x: 0.4, y: 6.62, z: 0.2, size: 0.5, seed: 4.2, moss: 1.0, sy: 0.4, color: C.moss, dark: C.mossDark, light: C.moss });
    boulder(op, { x: -1.1, y: 6.52, z: 0.6, size: 0.4, seed: 5.5, moss: 1.0, sy: 0.45, color: C.moss, dark: C.mossDark, light: C.moss });

    // ---- Secondary craft pass: layered pod construction ----
    // Brass-rimmed round door with planked leaf and a lintel ring.
    push(op, new THREE.TorusGeometry(0.5, 0.085, 5, 14), { y: 3.72, z: 2.12, color: C.brass, tint: 0.38 });
    push(op, new THREE.TorusGeometry(0.58, 0.06, 4, 14), { y: 3.72, z: 2.08, color: C.stoneLight, tint: 0.08 });
    for (let k = -2; k <= 2; k++) {
      box(op, 0.15, 0.9 - Math.abs(k) * 0.12, 0.1, { x: k * 0.15, y: 3.7, z: 2.16 - Math.abs(k) * 0.03, color: k % 2 ? C.wood : C.woodDark });
    }
    // Two glowing portholes with brass rims on the river faces.
    const portholes = [[-1.55, 4.72, 1.62, -0.75], [1.62, 5.1, 1.38, 0.85]];
    for (let i = 0; i < portholes.length; i++) {
      const p = portholes[i];
      push(gl, new THREE.CircleGeometry(0.26, 12), { x: p[0], y: p[1], z: p[2], ry: p[3], color: C.glowWarm, pulse: 0, alt: 0.06 });
      push(op, new THREE.TorusGeometry(0.3, 0.065, 5, 14), { x: p[0], y: p[1], z: p[2] + 0.02, ry: p[3], color: C.brass, tint: 0.38 });
      push(op, new THREE.TorusGeometry(0.36, 0.05, 4, 14), { x: p[0], y: p[1], z: p[2] - 0.03, ry: p[3], color: C.woodDark });
    }
    // Woven thatch roof strips over the main parasol (radial ribs + fringe).
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.12;
      const ca = Math.cos(a), sa = Math.sin(a);
      ribTube(op, [
        new THREE.Vector3(ca * 0.35, 7.94, sa * 0.35),
        new THREE.Vector3(ca * 1.7, 7.6, sa * 1.7),
        new THREE.Vector3(ca * 3.38, 6.3, sa * 3.38),
      ], 5, 3, (t) => 0.085 * (1 - t * 0.55), {
        color: i % 2 ? C.roofDark : C.woodDark, light: C.woodLight, y0: 6.3, y1: 7.95, tint: 0.15,
      });
    }
    push(op, new THREE.TorusGeometry(3.32, 0.13, 5, 22), { y: 6.28, rx: Math.PI / 2, color: C.woodLight, tint: 0.12 });
    // Deck plank courses laid over the deck platform (visible gaps + thickness).
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      box(op, 2.62, 0.09, 0.42, {
        x: ca * 1.74, y: 2.98, z: sa * 1.74, ry: -a + Math.PI / 2,
        color: i % 3 === 0 ? C.woodDark : (i % 3 === 1 ? C.wood : C.woodLight), tint: 0.05,
      });
    }
    // Ladder from the deck up to the pod door.
    for (let k = -1; k <= 1; k += 2) {
      ribTube(op, [
        new THREE.Vector3(0.55 + k * 0.24, 2.98, 2.28),
        new THREE.Vector3(0.55 + k * 0.24, 3.52, 2.02),
        new THREE.Vector3(0.55 + k * 0.24, 3.96, 1.86),
      ], 4, 4, 0.045, { color: C.woodDark, light: C.woodLight, y0: 2.9, y1: 4.0 });
    }
    for (let k = 0; k < 3; k++) {
      box(op, 0.54, 0.07, 0.1, { x: 0.55, y: 3.18 + k * 0.28, z: 2.17 - k * 0.13, color: C.woodLight });
    }
    // Hanging brass lantern on a cord under the main eaves.
    const lx = 1.35, lz = 2.75;
    cyl(op, 0.022, 0.022, 1.1, 3, { x: lx, y: 6.62, z: lz, color: C.inkWood });
    sphere(gl, 0.2, { x: lx, y: 5.98, z: lz, color: C.glowWarm, pulse: 0, alt: 0.2 });
    push(op, new THREE.ConeGeometry(0.22, 0.26, 6), { x: lx, y: 6.2, z: lz, color: C.brass, tint: 0.4 });
    cyl(op, 0.15, 0.18, 0.1, 6, { x: lx, y: 5.78, z: lz, color: C.brass, tint: 0.35 });
    // Rope wraps and vine curtains off the deck rim + rail rope on posts.
    for (let i = 0; i < 4; i++) {
      const a = 0.42 + i * 0.42;
      box(op, 0.1, 0.95, 0.1, { x: Math.cos(a) * 3.1, y: 3.36, z: Math.sin(a) * 3.1, color: C.woodDark });
      sphere(op, 0.085, { x: Math.cos(a) * 3.1, y: 3.86, z: Math.sin(a) * 3.1, color: C.brass, tint: 0.35 });
    }
    ribTube(op, [
      new THREE.Vector3(Math.cos(0.45) * 3.14, 3.42, Math.sin(0.45) * 3.14),
      new THREE.Vector3(Math.cos(1.05) * 3.18, 3.48, Math.sin(1.05) * 3.18),
      new THREE.Vector3(Math.cos(1.72) * 3.14, 3.4, Math.sin(1.72) * 3.14),
    ], 4, 3, 0.04, { color: C.woodLight, light: C.woodLight, y0: 3.3, y1: 3.6 });
    // Root collars / braces below the deck rim (joinery between trunks + deck).
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      ribTube(op, [
        new THREE.Vector3(Math.cos(a) * 2.2, 1.0, Math.sin(a) * 2.2),
        new THREE.Vector3(Math.cos(a + 0.1) * 2.9, 1.8, Math.sin(a + 0.1) * 2.9),
        new THREE.Vector3(Math.cos(a) * 3.2, 2.36, Math.sin(a) * 3.2),
      ], 4, 4, (t) => 0.16 * (1 - t * 0.4), { color: C.root, light: C.rootLight, y0: 1.0, y1: 2.4, moss: 0.3 });
    }
    // Moss cushions on the thatch.
    boulder(op, { x: 1.6, y: 7.36, z: -1.2, size: 0.42, seed: 12.1, sy: 0.4, moss: 1.0, color: C.moss, dark: C.mossDark, light: C.moss });
    boulder(op, { x: -1.9, y: 7.1, z: 1.0, size: 0.36, seed: 13.3, sy: 0.4, moss: 1.0, color: C.moss, dark: C.mossDark, light: C.moss });

    return { opaque: op, glow: gl, beacon: null };
  }

  function buildBridge() {
    const op = [];
    const gl = [];
    const HALF = 14.9;

    // Two slender ribbed arch ribs (local z = +-1.35) springing from the
    // piers to a crown under the deck. They carry the deck like a root frame.
    for (let side = -1; side <= 1; side += 2) {
      const zr = side * 1.35;
      const pts = [
        new THREE.Vector3(-HALF, -3.4, zr * 1.12),
        new THREE.Vector3(-HALF + 0.3, 1.6, zr),
        new THREE.Vector3(-11.2, 6.4, zr),
        new THREE.Vector3(-6.4, 9.9, zr * 0.96),
        new THREE.Vector3(0, 10.62, zr * 0.92),
        new THREE.Vector3(6.4, 9.9, zr * 0.96),
        new THREE.Vector3(11.2, 6.4, zr),
        new THREE.Vector3(HALF - 0.3, 1.6, zr),
        new THREE.Vector3(HALF, -3.4, zr * 1.12),
      ];
      ribTube(op, pts, 16, 6, (t) => 0.34 + 0.3 * Math.pow(Math.abs(t * 2 - 1), 1.7), {
        color: C.root, light: C.stoneLight, y0: -3.4, y1: 10.6, moss: 0.35, tint: 0.04,
      });
      // A secondary slimmer rib hugging the main one from outside (twin-rib).
      const pts2 = pts.map((p, i) => new THREE.Vector3(p.x, p.y * 0.86 + 1.0, p.z + side * 0.52));
      pts2[0].y = -3.0; pts2[pts2.length - 1].y = -3.0;
      ribTube(op, pts2, 12, 4, (t) => 0.2 + 0.16 * Math.pow(Math.abs(t * 2 - 1), 1.5), {
        color: C.root, light: C.woodLight, y0: -3.0, y1: 9.6,
      });
    }

    // Deck: cambered walkway slabs (not a solid wall), so the span reads light
    // and the view underneath stays open.
    const slabN = 10;
    for (let i = 0; i < slabN; i++) {
      const x0 = -15 + (i / slabN) * 30;
      const x1 = -15 + ((i + 1) / slabN) * 30;
      const xm = (x0 + x1) * 0.5;
      const y0 = bridgeDeckAt(x0), y1 = bridgeDeckAt(x1);
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      box(op, len + 0.14, 0.32, 3.5, {
        x: xm, y: (y0 + y1) * 0.5, z: 0, rz: ang,
        color: i % 2 ? C.stoneWarm : C.wood, tint: 0.04,
      });
      // Edge fascia beams along both sides.
      for (let sz = -1; sz <= 1; sz += 2) {
        box(op, len + 0.1, 0.42, 0.3, {
          x: xm, y: (y0 + y1) * 0.5 - 0.12, z: sz * 1.72, rz: ang, color: C.woodDark,
        });
      }
    }

    // Parapet posts + rope rail following the camber on both edges.
    for (let side = -1; side <= 1; side += 2) {
      const zr = side * 1.78;
      const railPts = [];
      for (let i = 0; i <= 12; i++) {
        const px = -15 + i * 2.5;
        const py = bridgeDeckAt(px);
        if (i % 2 === 0) {
          box(op, 0.16, 0.95, 0.16, { x: px, y: py + 0.66, z: zr, color: C.woodDark });
          cyl(op, 0.2, 0.16, 0.14, 5, { x: px, y: py + 1.18, z: zr, color: C.stoneLight });
        } else {
          box(op, 0.1, 0.56, 0.1, { x: px, y: py + 0.5, z: zr, color: C.wood });
        }
        railPts.push(new THREE.Vector3(px, py + 1.05, zr));
      }
      ribTube(op, railPts, 14, 4, 0.075, { color: C.woodDark, light: C.woodLight, y0: 10.6, y1: 11.8, tint: 0.0 });
    }

    // Crown lantern shrine at the centre of the deck (low-profile, 2.6u tall).
    const cy = bridgeDeckAt(0) + 0.16;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      cyl(op, 0.09, 0.12, 1.7, 5, { x: Math.cos(a) * 0.95, y: cy + 0.85, z: Math.sin(a) * 0.95, color: C.woodDark });
    }
    parasolRoof(op, gl, {
      radius: 1.75, height: 0.95, y: cy + 1.62, seg: 10, rings: 3, lobes: 5, seed: 1.3,
      top: C.roof, topDark: C.roofDark, under: C.woodLight, droop: 0.5,
    });
    latheBand(op, [[0.55, cy + 0.4], [0.72, cy + 0.8], [0.56, cy + 1.3], [0.28, cy + 1.55]], 8,
      C.woodDark, C.plaster, C.stoneLight, { band: 0.1, bandFreq: 3.0 });
    sphere(gl, 0.24, { y: cy + 1.08, color: C.glowWarm, pulse: 0, alt: 0.12 });
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.7;
      sphere(gl, 0.15, { x: Math.cos(a) * 1.45, y: cy + 1.42, z: Math.sin(a) * 1.45, color: C.glowWarm, pulse: 0, alt: 0.22 });
    }

    // Piers: tapered stone columns rooted into rock aprons + root buttresses.
    for (let side = -1; side <= 1; side += 2) {
      const px = side * (HALF - 0.2);
      // pier column down to y=-11 so it always reaches the bank
      latheBand(op, [[1.5, 1.25], [1.28, 1.55], [1.16, 2.2], [1.32, 2.7]], 8,
        C.stoneDark, C.stone, C.stoneLight, { band: 0.14, bandFreq: 3.0, x: px });
      // move the lathe to the pier x
      op[op.length - 1].geo.translate(px, 0, 0);
      const shaft = new THREE.CylinderGeometry(1.12, 1.62, 13.2, 8, 3);
      shaft.translate(px, -5.1, 0);
      shaft.userData.baseColor = C.stone;
      paintVerts(shaft, (x, y, z, c) => {
        const ang = Math.atan2(z, x - px);
        const t = Math.max(0, Math.min(1, (y + 11.5) / 12.8));
        c.copy(C.stoneDark).lerp(C.stoneWarm, 0.2 + t * 0.7);
        c.multiplyScalar(0.82 + 0.2 * Math.abs(Math.sin(y * 1.8 + ang * 1.5)));
        c.lerp(C.moss, Math.max(0, 1 - t * 3.0) * 0.5 * (0.5 + 0.5 * Math.cos(ang * 2 + 0.5)));
      });
      op.push({ geo: shaft, color: C.stone, tint: 0, pulse: 0, alt: 0 });
      // root buttresses gripping the bank
      for (let r = 0; r < 3; r++) {
        const a = r * 2.1 + (side > 0 ? 0.4 : 1.6);
        const ca = Math.cos(a), sa = Math.sin(a);
        ribTube(op, [
          new THREE.Vector3(px + ca * 1.1, 1.6, sa * 1.1),
          new THREE.Vector3(px + ca * 2.2, 0.2, sa * 2.2),
          new THREE.Vector3(px + ca * 3.3, -2.2, sa * 3.3),
        ], 5, 4, (t) => 0.42 * (1 - t) + 0.1, {
          color: C.root, light: C.rootLight, y0: -2.4, y1: 1.8, moss: 0.6,
        });
      }
      const baseRocks = [
        [1.4, 0.2, 1.3, 1.1], [-1.2, -0.1, -1.5, 1.2], [0.3, -0.5, 1.9, 0.9],
        [-0.4, -0.9, -2.0, 1.0], [2.4, -1.3, 0.4, 1.0], [-2.6, -1.5, 0.5, 1.05],
      ];
      for (let i = 0; i < baseRocks.length; i++) {
        const r = baseRocks[i];
        boulder(op, {
          x: px + r[0] * side, y: r[1] - 0.2, z: r[2], size: r[3] * 0.88, seed: 7 + i + side * 1.5,
          moss: 0.72, color: i % 2 ? C.stone : C.stoneWarm, dark: C.stoneDark, light: C.stoneLight,
        });
      }
    }

    // Hanging lanterns under the deck (small warm points) and vines near ends.
    for (let i = -1; i <= 1; i++) {
      const px = i * 5.4;
      const py = bridgeDeckAt(px) - 0.6;
      cyl(op, 0.025, 0.025, 0.55, 3, { x: px, y: py + 0.38, z: 0, color: C.inkWood });
      sphere(gl, 0.15, { x: px, y: py, z: 0, color: C.glowWarm, pulse: 0, alt: 0.28 });
    }
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 2; k++) {
        const px = side * (8.2 + k * 2.6);
        const py = bridgeDeckAt(px) - 0.25;
        ribTube(op, [
          new THREE.Vector3(px, py, 1.86),
          new THREE.Vector3(px + 0.15, py - 1.1, 1.98),
          new THREE.Vector3(px - 0.1, py - 2.2 - k * 0.6, 1.9),
        ], 4, 3, (t) => 0.07 * (1 - t * 0.5) + 0.02, {
          color: C.mossDark, light: C.moss, y0: py - 2.8, y1: py,
        });
      }
    }
    // Mossy deck patches / planter tufts.
    for (let i = 0; i < 4; i++) {
      const px = -10 + i * 6.6;
      const side = i % 2 ? 1 : -1;
      boulder(op, {
        x: px, y: bridgeDeckAt(px) + 0.34, z: side * 1.2, size: 0.36, seed: 9 + i, sy: 0.42,
        moss: 1.0, color: C.moss, dark: C.mossDark, light: C.moss,
      });
    }

    // ---- Secondary craft pass: arch voussoirs, deck joinery, rails & lamps ----
    // Segmented rib collars along each main rib (reads as fitted stone rings).
    for (let side = -1; side <= 1; side += 2) {
      const zr = side * 1.35;
      const pts = [
        new THREE.Vector3(-HALF, -3.4, zr * 1.12),
        new THREE.Vector3(-HALF + 0.3, 1.6, zr),
        new THREE.Vector3(-11.2, 6.4, zr),
        new THREE.Vector3(-6.4, 9.9, zr * 0.96),
        new THREE.Vector3(0, 10.62, zr * 0.92),
        new THREE.Vector3(6.4, 9.9, zr * 0.96),
        new THREE.Vector3(11.2, 6.4, zr),
        new THREE.Vector3(HALF - 0.3, 1.6, zr),
        new THREE.Vector3(HALF, -3.4, zr * 1.12),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      for (let k = 1; k <= 11; k++) {
        const t = k / 12;
        const p = curve.getPointAt(t);
        const tan = curve.getTangentAt(t);
        const rad = 0.36 + 0.28 * Math.pow(Math.abs(t * 2 - 1), 1.7);
        const rz = -Math.atan2(tan.x, tan.y);
        const rx = Math.atan2(tan.z, Math.hypot(tan.x, tan.y));
        // Collar ring (short thick drum aligned with the rib tangent).
        push(op, new THREE.CylinderGeometry(rad + 0.055, rad + 0.055, 0.34, 8, 1, true), {
          x: p.x, y: p.y, z: p.z, rz: rz, rx: rx,
          color: k % 3 === 0 ? C.stoneLight : C.stoneWarm, tint: k % 3 === 0 ? 0.12 : 0.03,
        });
        if (k % 3 === 1) {
          // Brass/patina clamp band at every third joint.
          push(op, new THREE.TorusGeometry(rad + 0.07, 0.07, 4, 10), {
            x: p.x, y: p.y, z: p.z, rx: Math.PI / 2, ry: Math.atan2(tan.x, tan.y),
            color: C.brass, tint: 0.35,
          });
        }
      }
    }
    // Keystone crest at the crown (both ribs) with a carved medallion.
    for (let side = -1; side <= 1; side += 2) {
      const kz = side * 1.25;
      const ky = bridgeDeckAt(0) - 0.95;
      push(op, new THREE.BoxGeometry(1.15, 1.25, 0.62), { y: ky, z: kz, rz: 0.02, color: C.stoneLight, tint: 0.08 });
      push(op, new THREE.CylinderGeometry(0.3, 0.3, 0.2, 8), { x: 0, y: ky + 0.05, z: kz + side * 0.3, rx: Math.PI / 2, color: C.brass, tint: 0.38 });
      push(op, new THREE.CylinderGeometry(0.15, 0.15, 0.24, 8), { x: 0, y: ky + 0.05, z: kz + side * 0.32, rx: Math.PI / 2, color: C.patina, tint: 0.3 });
    }
    // Deck plank courses: 3 longitudinal strips per slab bay with gaps + a
    // broken/missing plank on the lower quarter and repair patches.
    for (let i = 0; i < 22; i++) {
      const x0 = -15 + (i / 22) * 30;
      const x1 = -15 + ((i + 1) / 22) * 30;
      const xm = (x0 + x1) * 0.5;
      const y0 = bridgeDeckAt(x0), y1 = bridgeDeckAt(x1);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const broken = i === 5 || i === 16;
      for (let row = -1; row <= 1; row++) {
        if (broken && row === 1) continue; // missing plank: exposed gap
        box(op, x1 - x0 - 0.07, 0.11, 1.02, {
          x: xm + (broken && row === 0 ? 0.25 : 0), y: (y0 + y1) * 0.5 + 0.2, z: row * 1.1, rz: ang,
          color: row === 0 ? C.wood : (row < 0 ? C.woodLight : C.stoneWarm), tint: 0.04,
        });
      }
    }
    // Deck edge fascia trim + hanging rope/plank repair patches.
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 5; i++) {
        const px = -10 + i * 5;
        const py = bridgeDeckAt(px);
        box(op, 3.6, 0.16, 0.12, { x: px, y: py + 0.02, z: side * 1.78, color: C.stoneLight, tint: 0.1 });
      }
    }
    // Rail posts: caps, second lower rope, cross braces, small hanging pennants.
    for (let side = -1; side <= 1; side += 2) {
      const zr = side * 1.78;
      const lowPts = [];
      for (let i = 0; i <= 12; i++) {
        const px = -15 + i * 2.5;
        const py = bridgeDeckAt(px);
        lowPts.push(new THREE.Vector3(px, py + 0.62, zr));
        if (i % 2 === 0 && i > 0 && i < 12) {
          // diagonal brace from post back to deck
          ribTube(op, [
            new THREE.Vector3(px, py + 1.0, zr), new THREE.Vector3(px + 0.55, py + 0.26, zr - side * 0.28),
          ], 2, 4, 0.05, { color: C.woodDark, light: C.wood, y0: py, y1: py + 1.1 });
          if (i === 4 || i === 8) {
            // cloth pennant hanging off the rail
            const a = px;
            const cloth = new THREE.PlaneGeometry(0.55, 0.8, 2, 3);
            const cp = cloth.getAttribute("position");
            for (let k = 0; k < cp.count; k++) {
              cp.setZ(k, Math.sin(cp.getY(k) * 5.2 + i) * 0.07 * (0.4 - cp.getY(k) * 0.5));
              cp.setX(k, cp.getX(k) * (1 - (0.4 - cp.getY(k)) * 0.3));
            }
            cloth.computeVertexNormals();
            push(op, cloth, { x: a - 0.7, y: py + 0.7, z: zr + side * 0.04, ry: side > 0 ? 0 : Math.PI, color: side > 0 ? C.banner : C.patina, tint: 0.3 });
          }
        }
      }
      ribTube(op, lowPts, 12, 4, 0.05, { color: C.wood, light: C.woodLight, y0: 10.6, y1: 11.8, tint: 0.05 });
    }
    // Hanging lanterns under the crown + at both ends on rope cords.
    for (let k = 0; k < 5; k++) {
      const px = [-12.5, -6.2, 0, 6.2, 12.5][k];
      const zz = k % 2 ? 1.5 : -1.5;
      const py = bridgeDeckAt(px) - 0.62;
      if (k === 2) continue; // crown shrine already carries the centerpiece
      cyl(op, 0.028, 0.028, 0.55, 3, { x: px, y: py + 0.55, z: zz, color: C.inkWood });
      push(op, new THREE.ConeGeometry(0.19, 0.26, 6), { x: px, y: py + 0.2, z: zz, color: C.brass, tint: 0.35 });
      sphere(gl, 0.16, { x: px, y: py, z: zz, color: C.glowWarm, pulse: 0, alt: 0.2 });
    }
    // Moss curtains / vines along the ribs and under-deck.
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const px = -9 + i * 3.6;
      const py = bridgeDeckAt(px) - 0.35;
      ribTube(op, [
        new THREE.Vector3(px, py + 0.2, side * 1.86),
        new THREE.Vector3(px + 0.25, py - 1.3, side * 1.94),
        new THREE.Vector3(px - 0.15, py - 2.6 - (i % 3) * 0.5, side * 1.86),
      ], 5, 3, (t) => 0.075 * (1 - t * 0.5) + 0.025, {
        color: C.mossDark, light: C.moss, y0: py - 3.2, y1: py + 0.2,
      });
    }
    // End pier stepped blocks + moss band + small step stones.
    for (let side = -1; side <= 1; side += 2) {
      const px = side * (HALF - 0.2);
      box(op, 2.7, 0.5, 2.5, { x: px, y: -1.05, z: 0, color: C.stoneDark });
      box(op, 2.2, 0.42, 2.1, { x: px, y: -0.62, z: 0, color: C.stoneWarm });
      for (let s = -1; s <= 1; s += 2) {
        box(op, 0.62, 0.3, 1.5, { x: px + s * 2.05, y: -1.25, z: 0, color: C.stone });
        box(op, 0.62, 0.26, 1.5, { x: px + s * 2.45, y: -1.72, z: 0.1, color: C.stoneDark });
      }
    }

    return { opaque: op, glow: gl, beacon: null };
  }

  function buildRuins() {
    const op = [];
    const gl = [];

    // Grounded rock apron mound with strata + boulders around the foot.
    // Wide, deeply displaced craggy mound (replaces the old tall flat-sided
    // slab): layered strata terraces, a mossy top rim and scree on the flanks.
    const apron = new THREE.CylinderGeometry(5.6, 11.0, 13.5, 18, 6, false);
    apron.translate(0, -6.3, 0);
    apron.userData.baseColor = C.stone;
    paintVerts(apron, (x, y, z, c) => {
      const ang = Math.atan2(z, x);
      c.copy(C.stoneDark).lerp(C.stoneWarm, 0.15 + Math.max(0, Math.min(1, (y + 5.0) / 5.6)) * 0.7);
      c.multiplyScalar(0.78 + 0.26 * Math.abs(Math.sin(y * 1.75 + ang * 1.3 + Math.sin(ang * 3.0) * 0.7)));
      // sunlit strata highlights + green-brown patina near the top
      const bandHi = Math.max(0, Math.sin(y * 2.6 + ang * 2.0));
      c.lerp(C.stoneLight, bandHi * 0.22);
      const topT = Math.max(0, Math.min(1, (y + 0.6) / 1.2));
      c.lerp(C.moss, topT * 0.72 * (0.5 + 0.5 * Math.cos(ang * 2.4 + 0.7)));
      c.lerp(C.stoneLight, Math.max(0, 1 - Math.abs(y + 0.1) * 2.0) * 0.22);
    });
    {
      const p = apron.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const ang = Math.atan2(z, x);
        // stepped terraces: bulge outward at two heights for rock shelves
        const shelf = 1 + 0.16 * Math.exp(-Math.pow((y + 2.4) / 1.1, 2)) + 0.12 * Math.exp(-Math.pow((y + 5.6) / 1.4, 2));
        const j = shelf * (1 + 0.14 * Math.sin(ang * 3 + y * 0.5) + 0.09 * Math.cos(ang * 5 - y * 0.8) + 0.05 * Math.sin(ang * 8 + y * 1.3));
        p.setXYZ(i, x * j, y, z * j);
      }
      apron.computeVertexNormals();
    }
    op.push({ geo: apron, color: C.stone, tint: 0, pulse: 0, alt: 0 });
    const apronRocks = [
      [4.6, 0.15, 1.2, 1.15, 1.1], [-4.4, 0.1, 2.2, 1.05, 1.8], [-4.9, 0.0, -1.6, 1.1, 2.5],
      [1.8, -0.1, -4.8, 1.0, 3.3], [3.6, 0.2, 3.8, 0.9, 4.1], [-2.6, 0.05, -4.6, 0.92, 5.2],
      [5.4, -0.9, -0.4, 0.9, 6.0], [-5.4, -0.8, 0.6, 0.88, 6.8],
      [6.8, -1.9, 2.4, 1.15, 7.4], [-6.6, -2.0, -2.0, 1.2, 7.9], [5.8, -2.3, -3.6, 1.0, 8.3],
      [-3.4, -2.1, -6.4, 1.1, 8.8], [2.2, -1.8, 6.4, 1.05, 9.2], [-6.9, -1.4, 3.4, 0.95, 9.6],
      [8.2, -3.2, 0.2, 1.3, 10.1], [-7.8, -3.4, -1.2, 1.25, 10.5],
    ];
    for (let i = 0; i < apronRocks.length; i++) {
      const r = apronRocks[i];
      boulder(op, {
        x: r[0], y: r[1], z: r[2], size: r[3], seed: r[4], moss: 0.75,
        color: i % 2 ? C.stone : C.stoneWarm, dark: C.stoneDark, light: C.stoneLight,
      });
    }

    // Tilted flagstone platform (two weathered drum courses).
    latheBand(op, [[4.7, -0.9], [4.55, 0.1], [4.25, 0.3], [4.2, 0.55], [3.95, 0.68]], 12,
      C.stoneDark, C.stoneWarm, C.stoneLight, { band: 0.14, bandFreq: 4.2 });
    // Inlaid rune ring (dim teal, replaces the blown-out rune disc).
    push(gl, new THREE.RingGeometry(2.0, 2.16, 22), {
      y: 0.71, rx: -Math.PI / 2, color: new THREE.Color(0.42, 0.72, 0.62), pulse: 0.25, alt: 1.0,
    });

    // Broken ribbed shell wall: a cracked half-dome with raised ribs.
    const domeR = 3.0;
    const shell = new THREE.SphereGeometry(domeR, 11, 6, 0.25, Math.PI * 1.3, 0, Math.PI * 0.56);
    shell.scale(1, 1.14, 0.86);
    shell.userData.baseColor = C.shell;
    paintVerts(shell, (x, y, z, c) => {
      const ang = Math.atan2(z, x);
      const t = Math.max(0, Math.min(1, y / (domeR * 1.14)));
      c.copy(C.shellDark).lerp(C.shell, 0.2 + t * 0.8).lerp(C.stoneLight, Math.pow(t, 2.5) * 0.45);
      c.multiplyScalar(0.84 + 0.16 * Math.cos(ang * 9.0));
      c.lerp(C.moss, Math.max(0, t - 0.55) * 0.9);
    });
    push(op, shell, { x: -1.9, y: 0.86, z: -0.9, ry: 0.9, rz: 0.14, color: C.shell });
    // Six curved shell ribs following the dome edge.
    for (let i = 0; i < 6; i++) {
      const a = 0.55 + i * 0.56;
      const pts = [];
      for (let k = 0; k <= 5; k++) {
        const phi = (k / 5) * Math.PI * 0.55;
        const rr = Math.cos(phi) * domeR + 0.06;
        const y = Math.sin(phi) * domeR * 1.14 + 0.86;
        pts.push(new THREE.Vector3(-1.9 + Math.cos(a) * rr * Math.cos(0.9) + Math.sin(a) * rr * 0.86 * Math.sin(0.9), y, -0.9 - Math.cos(a) * rr * Math.sin(0.9) + Math.sin(a) * rr * 0.86 * Math.cos(0.9)));
      }
      ribTube(op, pts, 6, 4, (t) => 0.16 * (1 - t * 0.55) + 0.04, {
        color: C.stoneDark, light: C.stoneLight, y0: 0.9, y1: 4.4, moss: 0.45,
      });
    }

    // Leaning ribcage: five great curved ribs rising from a buried spine,
    // with some broken short, reading as an ancient leviathan frame.
    const cageX = 1.3, cageZ = 1.3, cageRot = -0.5;
    for (let i = 0; i < 5; i++) {
      const bx = cageX + (i - 2) * 0.86;
      const lean = 0.16 * (i - 1.5);
      const h = 4.6 - Math.abs(i - 2) * 0.5 + (i === 3 ? -1.4 : 0);
      const pts = [];
      const n = i === 3 ? 4 : 7;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const ang = Math.PI * (1 - t);
        const z = cageZ + Math.cos(ang) * 1.55;
        const y = 0.75 + Math.sin(ang) * h;
        const xOff = Math.sin(t * Math.PI) * 0.18 + lean * t;
        // rotate around Y for a natural diagonal lean
        const rx = (bx - cageX) * Math.cos(cageRot) - (z - cageZ) * Math.sin(cageRot) + cageX + xOff;
        const rz = (bx - cageX) * Math.sin(cageRot) + (z - cageZ) * Math.cos(cageRot) + cageZ;
        pts.push(new THREE.Vector3(rx, y, rz));
      }
      ribTube(op, pts, 7, 5, (t) => 0.19 * (1 - t * 0.55) + 0.045, {
        color: C.boneDark, light: C.bone, y0: 0.7, y1: 5.4, moss: 0.2, tint: 0.06,
      });
    }
    // Spine beam along the top of the cage (broken at one end).
    ribTube(op, [
      new THREE.Vector3(cageX - 2.2 * Math.cos(cageRot), 1.35, cageZ - 2.6 * Math.sin(cageRot) * -1 - 0.7),
      new THREE.Vector3(cageX, 2.1, cageZ + 0.2),
      new THREE.Vector3(cageX + 2.0 * Math.cos(cageRot), 1.55, cageZ + 1.5),
    ], 6, 5, (t) => 0.28 * (1 - t * 0.35), {
      color: C.boneDark, light: C.bone, y0: 1.0, y1: 2.4, moss: 0.3,
    });

    // Broken arch: two stubs and one half arch springing between them.
    const archX = -0.2, archZ = -1.6;
    latheBand(op, [[0.62, 0.68], [0.52, 0.9], [0.48, 2.7], [0.64, 2.9]], 8,
      C.stoneDark, C.stone, C.stoneLight, { band: 0.12, bandFreq: 3.4, x: archX - 1.9, z: archZ });
    op[op.length - 1].geo.translate(archX - 1.9, 0, archZ);
    latheBand(op, [[0.6, 0.68], [0.5, 0.9], [0.46, 1.9], [0.58, 2.1]], 8,
      C.stoneDark, C.stoneWarm, C.stoneLight, { band: 0.12, bandFreq: 3.4, x: archX + 1.9, z: archZ });
    op[op.length - 1].geo.translate(archX + 1.9, 0, archZ);
    {
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const ang = Math.PI * (1 - t * 0.68);
        pts.push(new THREE.Vector3(archX + Math.cos(ang) * 1.9, 2.75 + Math.sin(ang) * 1.85, archZ));
      }
      ribTube(op, pts, 7, 5, (t) => 0.32 * (1 - t * 0.3), {
        color: C.stoneDark, light: C.stoneLight, y0: 2.6, y1: 4.7, moss: 0.45,
      });
    }

    // Fluted standing columns, one leaning, one fallen drum.
    function column(px, pz, h, lean, seed) {
      const g = new THREE.CylinderGeometry(0.36, 0.44, h, 9, 2);
      g.translate(0, h * 0.5, 0);
      g.userData.baseColor = C.stone;
      paintVerts(g, (x, y, z, c) => {
        const ang = Math.atan2(z, x);
        const t = Math.max(0, Math.min(1, y / h));
        c.copy(C.stoneDark).lerp(C.stone, 0.25 + t * 0.7).lerp(C.stoneLight, Math.pow(t, 3) * 0.4);
        c.multiplyScalar(0.8 + 0.2 * Math.cos(ang * 9.0));
        c.lerp(C.moss, Math.max(0, 1 - t * 3.2) * 0.45);
      });
      push(op, g, { x: px, y: 0.68, z: pz, rz: lean, rx: lean * 0.3, color: C.stone });
      // base + capital
      box(op, 1.1, 0.26, 1.1, { x: px, y: 0.8, z: pz, color: C.stoneWarm });
      push(op, new THREE.BoxGeometry(1.15, 0.28, 1.15), {
        x: px + Math.sin(lean) * h * 0.9, y: 0.68 + Math.cos(lean) * h, z: pz + h * 0.2 * lean,
        rz: lean, color: C.stoneLight,
      });
      // carved glyph band
      push(op, new THREE.CylinderGeometry(0.42, 0.42, 0.34, 9), {
        x: px + Math.sin(lean) * h * 0.45, y: 0.68 + Math.cos(lean) * h * 0.5, z: pz,
        rz: lean, color: C.patina, tint: 0.2,
      });
    }
    column(-2.9, 1.5, 3.7, -0.1, 1.0);
    column(3.3, -2.1, 2.7, 0.24, 2.0);
    // Fallen column drum lying on the platform edge.
    push(op, new THREE.CylinderGeometry(0.38, 0.42, 2.4, 9), {
      x: 2.9, y: 1.0, z: 3.0, rz: Math.PI / 2, ry: 0.5, color: C.stoneWarm, tint: 0.05,
    });

    // Central pedestal + hovering astrolabe / lens rings (warm glow core).
    latheBand(op, [[0.95, 0.68], [0.82, 0.95], [0.62, 1.25], [0.72, 1.55], [0.52, 1.75]], 9,
      C.stoneDark, C.stone, C.stoneLight, { band: 0.1, bandFreq: 4.0, x: 0.35, z: 0.5 });
    op[op.length - 1].geo.translate(0.35, 0, 0.5);
    cyl(op, 0.06, 0.1, 2.1, 5, { x: 0.35, y: 2.7, z: 0.5, color: C.brass, tint: 0.3 });
    push(op, new THREE.TorusGeometry(0.95, 0.085, 6, 18), { x: 0.35, y: 4.05, z: 0.5, rx: 0.5, ry: 0.3, color: C.brass, tint: 0.35 });
    push(op, new THREE.TorusGeometry(0.72, 0.07, 6, 16), { x: 0.35, y: 4.05, z: 0.5, rx: 1.2, ry: -0.4, color: C.brass, tint: 0.35 });
    push(op, new THREE.TorusGeometry(0.5, 0.055, 5, 14), { x: 0.35, y: 4.05, z: 0.5, rx: 0.1, ry: 0.9, color: C.patina, tint: 0.25 });
    sphere(gl, 0.19, { x: 0.35, y: 4.05, z: 0.5, color: new THREE.Color(0.75, 1.0, 0.9), pulse: 0.55, alt: 1.0 });

    // Rubble blocks + mossy caps.
    const rubble = [
      [2.2, 0.95, -0.4, 0.7, 0.5, 0.6, 0.4], [-3.5, 0.86, -1.8, 0.8, 0.45, 0.65, -0.2],
      [-0.8, 0.88, 3.2, 0.6, 0.4, 0.55, 0.8], [3.8, 0.82, 1.3, 0.55, 0.36, 0.5, 0.1],
    ];
    for (let i = 0; i < rubble.length; i++) {
      const r = rubble[i];
      box(op, r[3], r[4], r[5], { x: r[0], y: r[1], z: r[2], ry: r[6], color: i % 2 ? C.stone : C.stoneWarm });
      if (i % 2 === 0) boulder(op, { x: r[0], y: r[1] + 0.24, z: r[2], size: 0.42, seed: 12 + i, moss: 0.95, sy: 0.4, color: C.moss, dark: C.mossDark, light: C.moss });
    }
    // Hanging moss/vine strands on the shell and ribcage.
    for (let i = 0; i < 3; i++) {
      const px = -2.9 + i * 1.0;
      ribTube(op, [
        new THREE.Vector3(px, 3.3 - i * 0.2, 0.4),
        new THREE.Vector3(px + 0.15, 2.5 - i * 0.2, 0.55),
        new THREE.Vector3(px - 0.05, 1.75 - i * 0.15, 0.5),
      ], 4, 3, (t) => 0.06 * (1 - t * 0.5) + 0.02, {
        color: C.mossDark, light: C.moss, y0: 1.6, y1: 3.4,
      });
    }

    // ---- Secondary craft pass: ribbed dome, patina bands, oculus, armillary ----
    // Twelve additional meridian ribs over the shell (24 total with the six
    // primary ribs' spacing), as flattened raised strips with patina tips.
    for (let i = 0; i < 12; i++) {
      const a = 0.55 + i * 0.28;
      const pts = [];
      for (let k = 0; k <= 5; k++) {
        const phi = (k / 5) * Math.PI * 0.56;
        const rr = Math.cos(phi) * domeR + 0.07;
        const y = Math.sin(phi) * domeR * 1.14 + 0.86;
        pts.push(new THREE.Vector3(-1.9 + Math.cos(a) * rr * Math.cos(0.9) + Math.sin(a) * rr * 0.86 * Math.sin(0.9), y, -0.9 - Math.cos(a) * rr * Math.sin(0.9) + Math.sin(a) * rr * 0.86 * Math.cos(0.9)));
      }
      ribTube(op, pts, 5, 4, (t) => 0.075 * (1 - t * 0.45) + 0.025, {
        color: i % 4 === 0 ? C.patina : C.stoneDark, light: C.stoneLight, y0: 0.9, y1: 4.6, moss: i % 3 === 0 ? 0.5 : 0.2, tint: i % 4 === 0 ? 0.25 : 0.02,
      });
    }
    // Horizontal copper-green patina belts across the dome shell.
    for (let ring = 0; ring < 2; ring++) {
      const phi = 0.42 + ring * 0.62;
      const rr = Math.cos(phi) * domeR + 0.09;
      const yy = Math.sin(phi) * domeR * 1.14 + 0.86;
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const a = 0.25 + (k / 12) * Math.PI * 1.3;
        pts.push(new THREE.Vector3(-1.9 + Math.cos(a) * rr * Math.cos(0.9) + Math.sin(a) * rr * 0.86 * Math.sin(0.9), yy - (ring ? 0.12 : 0), -0.9 - Math.cos(a) * rr * Math.sin(0.9) + Math.sin(a) * rr * 0.86 * Math.cos(0.9)));
      }
      ribTube(op, pts, 12, 4, 0.085, { color: C.patina, light: C.stoneLight, y0: yy - 0.2, y1: yy + 0.2, tint: 0.3 });
    }
    // Oculus crown at the top of the dome: brass ring + glowing teal lens.
    const ocX = -1.9, ocY = 0.86 + domeR * 1.08, ocZ = -0.9;
    push(op, new THREE.TorusGeometry(0.62, 0.11, 5, 16), { x: ocX, y: ocY, z: ocZ, rx: Math.PI / 2, ry: 0.3, color: C.brass, tint: 0.36 });
    push(op, new THREE.TorusGeometry(0.44, 0.06, 5, 14), { x: ocX, y: ocY + 0.06, z: ocZ, rx: Math.PI / 2, color: C.patina, tint: 0.3 });
    push(gl, new THREE.CircleGeometry(0.42, 16), { x: ocX, y: ocY + 0.02, z: ocZ, rx: -Math.PI / 2, color: new THREE.Color(0.62, 0.95, 0.86), pulse: 0.3, alt: 0.9 });
    // Brass armillary / telescope arm protruding from the broken dome edge.
    const teleBase = new THREE.Vector3(-0.15, 3.55, 0.35);
    push(op, new THREE.TorusGeometry(1.45, 0.11, 5, 22), { x: teleBase.x + 0.65, y: teleBase.y + 0.25, z: teleBase.z + 0.55, rx: 0.5, ry: 0.8, color: C.brass, tint: 0.36 });
    push(op, new THREE.TorusGeometry(1.18, 0.085, 5, 20), { x: teleBase.x + 0.65, y: teleBase.y + 0.25, z: teleBase.z + 0.55, rx: 1.15, ry: 0.45, color: C.brass, tint: 0.32 });
    push(op, new THREE.TorusGeometry(0.92, 0.07, 5, 18), { x: teleBase.x + 0.65, y: teleBase.y + 0.25, z: teleBase.z + 0.55, rx: 0.2, ry: 1.3, color: C.patina, tint: 0.3 });
    // Telescope tube aimed up/outward over the valley with a brass objective ring.
    const tube = new THREE.CylinderGeometry(0.16, 0.23, 3.1, 9);
    push(op, tube, { x: teleBase.x + 1.75, y: teleBase.y + 1.0, z: teleBase.z + 1.2, rz: -0.62, rx: 0.42, color: C.brass, tint: 0.32 });
    push(op, new THREE.TorusGeometry(0.24, 0.07, 5, 12), { x: teleBase.x + 2.62, y: teleBase.y + 2.06, z: teleBase.z + 1.8, ry: -0.42, rx: 1.0, color: C.patina, tint: 0.3 });
    sphere(gl, 0.14, { x: teleBase.x + 2.66, y: teleBase.y + 2.1, z: teleBase.z + 1.84, color: new THREE.Color(0.82, 0.98, 0.92), pulse: 0.25, alt: 0.9 });
    cyl(op, 0.09, 0.14, 1.25, 6, { x: teleBase.x + 0.3, y: teleBase.y - 0.35, z: teleBase.z + 0.45, rz: -0.4, rx: 0.3, color: C.inkWood });
    // Stepped plinth blocks around the platform rim (masonry seams + gaps).
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.15;
      const r = 4.34 + (i % 3) * 0.06;
      box(op, 1.15, 0.34, 0.62, {
        x: Math.cos(a) * r, y: 0.5 + (i % 2) * 0.05, z: Math.sin(a) * r, ry: -a + Math.PI / 2,
        color: i % 3 === 0 ? C.stoneLight : (i % 3 === 1 ? C.stoneWarm : C.stone), tint: 0.04,
      });
    }
    // Tilted standing stones ring (some broken short) + rope/vine wraps.
    const stones = [[-3.6, 2.6, 2.9, 0.7, 0.18], [3.9, 1.4, 3.5, 0.62, -0.14], [-2.2, 3.6, 2.1, 0.58, -0.22], [1.5, 3.9, 1.7, 0.52, 0.3], [-4.1, -0.6, 2.4, 0.6, 0.12]];
    for (let i = 0; i < stones.length; i++) {
      const s = stones[i];
      push(op, new THREE.BoxGeometry(s[3] * 1.1, s[2], s[3] * 0.62), {
        x: s[0], y: 0.7 + s[2] * 0.5, z: s[1], rz: s[4], ry: i * 0.8, color: i % 2 ? C.stone : C.stoneWarm,
      });
      push(op, new THREE.CylinderGeometry(s[3] * 0.42, s[3] * 0.48, 0.14, 7), {
        x: s[0] + Math.sin(s[4]) * s[2] * 0.5, y: 0.7 + s[2], z: s[1], rz: s[4], ry: i * 0.8, color: C.patina, tint: 0.25,
      });
      boulder(op, { x: s[0] + 0.3, y: 0.74, z: s[1] - 0.3, size: 0.38, seed: 20 + i, sy: 0.4, moss: 0.95, color: C.moss, dark: C.mossDark, light: C.moss });
    }
    // Moss cushions / vine patches draped over the dome shell.
    for (let i = 0; i < 4; i++) {
      const a = 0.8 + i * 1.15;
      const rr = 2.6;
      boulder(op, {
        x: -1.9 + Math.cos(a) * rr, y: 2.7 + (i % 2) * 0.75, z: -0.9 + Math.sin(a) * rr * 0.86,
        size: 0.62, seed: 30 + i, sy: 0.3, moss: 1.0, color: C.moss, dark: C.mossDark, light: C.moss,
      });
    }

    return { opaque: op, glow: gl, beacon: null };
  }

  const builders = { beacon: buildBeacon, pavilion: buildPavilion, bridge: buildBridge, ruins: buildRuins };

  // ---------- Instanced meshes per type ----------
  const typeMeshes = {};
  for (let s = 0; s < STREAM_ORDER.length; s++) {
    const type = STREAM_ORDER[s];
    const meta = TYPE_META[type];
    const built = builders[type]();
    const opaqueGeo = addInkShell(mergeGeoms(built.opaque), INK_THICK);
    const glowGeo = mergeGeoms(built.glow);

    const opaque = new THREE.InstancedMesh(opaqueGeo, opaqueMat, meta.cap);
    const glow = new THREE.InstancedMesh(glowGeo, glowMat, meta.cap);
    opaque.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    opaque.frustumCulled = false;
    glow.frustumCulled = false;
    opaque.count = 0;
    glow.count = 0;
    opaque.name = "structures-" + type + "-opaque";
    glow.name = "structures-" + type + "-glow";
    group.add(opaque, glow);
    typeMeshes[type] = {
      opaque, glow,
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

  function separation(a, b) {
    let sep = Math.max(22, (TYPE_META[a.type].radius + TYPE_META[b.type].radius) * 1.05);
    if (a.type === b.type) sep = Math.max(sep, 34);
    if (a.type === "bridge" || b.type === "bridge") sep = Math.max(sep, 46);
    return Math.min(sep, 52);
  }

  function collides(a, b) {
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    const sep = separation(a, b);
    return dx * dx + dz * dz < sep * sep;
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
    // Deterministic de-overlap. Beacons have the HIGHEST priority and are never
    // evicted: shrines are the gameplay spine (chapters use floor(index / 3)
    // and onboarding guides to the first one ahead of spawn), so when a bridge
    // or pavilion would crowd a shrine, the larger structure yields instead.
    const priority = { beacon: 0, bridge: 1, pavilion: 2, ruins: 3 };
    candidates.sort((a, b) =>
      (priority[a.type] - priority[b.type]) ||
      (a.z - b.z) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const kept = [];
    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i];
      if (a.type === "beacon") {
        for (let j = kept.length - 1; j >= 0; j--) {
          if (collides(a, kept[j])) kept.splice(j, 1);
        }
        kept.push(a);
        continue;
      }
      let ok = true;
      for (let j = 0; j < kept.length; j++) {
        if (collides(a, kept[j])) { ok = false; break; }
      }
      if (ok) kept.push(a);
    }
    // Back to z order so instance slots and the minimap list stay stable.
    kept.sort((a, b) => (a.z - b.z) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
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
      setInstance(tm.glow, slot, a);
      if (a.type === "beacon" && tm.beaconLocal && beaconSlot < MAX_BEACON_POINTS) {
        _bv.copy(tm.beaconLocal).applyMatrix4(m);
        beaconPositions[beaconSlot * 3] = _bv.x;
        beaconPositions[beaconSlot * 3 + 1] = _bv.y;
        beaconPositions[beaconSlot * 3 + 2] = _bv.z;
        beaconPhases[beaconSlot] = world.hash01(a.index, 11, 0) * TAU;
        // Volumetric sky beam instance: anchored at the beacon crown.
        _me.set(0, a.rotY || 0, 0);
        _mq.setFromEuler(_me);
        _mp.set(a.x, a.y + BEAM_BASE_Y * (a.scale || 1), a.z);
        const bs = a.scale || 1;
        _ms.set(bs, bs, bs);
        _mat.compose(_mp, _mq, _ms);
        beamMesh.setMatrixAt(beaconSlot, _mat);
        beaconSlot++;
      }
      tm.count++;
      counts[a.type]++;
    }
    for (let s = 0; s < STREAM_ORDER.length; s++) {
      const type = STREAM_ORDER[s];
      const tm = typeMeshes[type];
      tm.opaque.count = tm.count;
      tm.glow.count = tm.count;
      tm.opaque.instanceMatrix.needsUpdate = true;
      tm.glow.instanceMatrix.needsUpdate = true;
    }
    beaconGeo.setDrawRange(0, beaconSlot);
    beaconPosAttr.needsUpdate = true;
    beaconGeo.attributes.aPhase.needsUpdate = true;
    beamMesh.count = beaconSlot;
    beamMesh.instanceMatrix.needsUpdate = true;

    structures.length = 0;
    for (let i = 0; i < kept.length; i++) {
      const a = kept[i];
      structures.push({
        id: a.id, type: a.type, name: a.name,
        x: a.x, y: a.y, z: a.z, rotY: a.rotY, scale: a.scale, active: true,
      });
    }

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
    beamMat.uniforms.uTime.value = t;
    // Night / storm ambient from the live horizon colour (same rule as the
    // flora layer): daylight lands at 1, a dimmed night/storm cools and darkens
    // structures so they never stay day-lit against a dark sky.
    const hl = horizon.r * 0.32 + horizon.g * 0.56 + horizon.b * 0.12;
    const dayK = smoothstep(0.5, 0.92, hl / 0.78);
    opaqueMat.uniforms.uAmbient.value.set(0.46 + 0.54 * dayK, 0.56 + 0.44 * dayK, 0.78 + 0.22 * dayK);
    checkPings(sx, sz, started);
  }

  function reset() {
    lastX = 1e9;
    lastZ = 1e9;
    pinged.clear();
    events.length = 0;
    lastPing = null;
  }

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

  function ahead(stream, x, z, minAhead = 20) {
    const def = STREAM_DEFS[stream];
    if (!def) return null;
    const sx = Number.isFinite(x) ? x : world.canyonCenter(0);
    const sz = Number.isFinite(z) ? z : 0;
    const gap = Number.isFinite(minAhead) ? minAhead : 20;
    const kStart = Math.floor((sz - def.offset) / def.spacing) - 1;
    let best = null;
    let bestD2 = Infinity;
    for (let k = kStart; k <= kStart + 8; k++) {
      const a = cachedAnchor(stream, k);
      if (!a || a.z >= sz - gap) continue;
      const dx = a.x - sx;
      const dz = a.z - sz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = a; }
    }
    return best ? {
      id: best.id, type: best.type, name: best.name,
      x: best.x, y: best.y, z: best.z,
      distance: Math.sqrt(bestD2),
    } : null;
  }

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
      drawCalls: STREAM_ORDER.length * 2 + 1 + (beamMesh.count > 0 ? 1 : 0),
      beam: beamMesh.count,
      seed: world.seed,
    };
  }

  rebuild(world.canyonCenter(0), 0);

  return {
    group,
    update,
    reset,
    structures,
    stats,
    isExcluded,
    nearest,
    ahead,
    floorAt,
    drainEvents,
    get lastPing() { return lastPing; },
  };
}
