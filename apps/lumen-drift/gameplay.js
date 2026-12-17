/**
 * gameplay.js — guided landmark trail, discovery and season bloom (WS-7).
 *
 * Owns the LD-003 / LD-011 loop:
 *   - a 3D beacon sparkle on every landmark peak in range (one Points draw);
 *   - proximity discovery of landmarks (and structures), persisted for the
 *     whole session in a Set (streaming in/out never forgets a discovery);
 *   - a small HUD toast + a discovery event queue the app drains to trigger
 *     the season bloom (palette / flora accent) and a particle burst;
 *   - `has(id)` for minimap.js fog of war (undiscovered landmarks/structures
 *     stay hidden until found).
 *
 * No backend, no storage: discovery lives for the page session only.
 * Placement/phase jitter is deterministic from world.js hashes (no Math.random).
 *
 * Usage
 * -----
 *   import { createGameplay } from "./gameplay.js";
 *
 *   const gameplay = createGameplay(THREE, {
 *     world,
 *     colors: { accent, secondary, orb },       // live THREE.Color refs
 *     getStructures: () => structures.structures,
 *   });
 *   scene.add(gameplay.group);
 *   ...
 *   gameplay.update(dt, time, shipX, shipY, shipZ, started);
 *   const found = gameplay.drainEvents();      // [{ kind, id, name, x, y, z, bloom }]
 *   if (found.length) { /* bloom + burst *\/ }
 *
 * Returns { group, update, setPixelRatio, has, drainEvents, reset, stats }.
 */
import { createWorld } from "./world.js";

const TAU = Math.PI * 2;

const BEACON_RANGE = 420;      // landmark sparkles stream within this |z| window
const WAYPOINT_RANGE = 200;    // next-waypoint window (matches minimap.js)
const MAX_SPARKS = 24;
const REBUILD_STEP = 18;       // re-query landmarks after this much movement
const REVEAL_PAD = 40;         // landmark reveal radius = radius + pad
const MIN_REVEAL = 58;
const STRUCTURE_REVEAL = 48;
const TOAST_MS = 4600;

const LANDMARK_NAMES = ["Spire", "Massif", "Mesa"];

function nowMs() {
  return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
}

function landmarkName(lm) {
  if (lm.kind === 0 || lm.kind === 1 || lm.kind === 2) return LANDMARK_NAMES[lm.kind];
  if (lm.kindName === "spire") return "Spire";
  if (lm.kindName === "massif") return "Massif";
  if (lm.kindName === "mesa") return "Mesa";
  return "Landmark";
}

export function createGameplay(THREE, deps = {}) {
  const world = deps.world || createWorld();
  const colors = deps.colors || {};
  const accent = colors.accent || new THREE.Color(0xa6ecd4);
  const orb = colors.orb || new THREE.Color(0xfff0c0);
  const getStructures = typeof deps.getStructures === "function" ? deps.getStructures : () => [];

  const group = new THREE.Group();
  group.name = "gameplay";

  // ---------- Discovery registry (session lifetime) ----------
  const discovered = new Set();
  const events = [];
  let discoveredLandmarks = 0;
  let discoveredStructures = 0;

  // ---------- Beacon sparkles: one Points draw for every landmark in range ----------
  const sparkGeo = new THREE.BufferGeometry();
  const sparkPos = new Float32Array(MAX_SPARKS * 3);
  const sparkPhase = new Float32Array(MAX_SPARKS);
  const sparkState = new Float32Array(MAX_SPARKS); // 0 guide, 1 next waypoint, 2 discovered
  for (let i = 0; i < MAX_SPARKS; i++) sparkPos[i * 3 + 1] = -999;
  const sparkPosAttr = new THREE.BufferAttribute(sparkPos, 3);
  sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
  const sparkPhaseAttr = new THREE.BufferAttribute(sparkPhase, 1);
  const sparkStateAttr = new THREE.BufferAttribute(sparkState, 1);
  sparkStateAttr.setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute("position", sparkPosAttr);
  sparkGeo.setAttribute("aPhase", sparkPhaseAttr);
  sparkGeo.setAttribute("aState", sparkStateAttr);
  sparkGeo.setDrawRange(0, 0);

  const sparkMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
      uAccent: { value: accent },
      uOrb: { value: orb },
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aState;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vFade;
      varying float vState;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        float pulse = 0.7 + 0.3 * sin(uTime * 1.7 + aPhase);
        float base = aState > 1.5 ? 8.0 : (aState > 0.5 ? 17.0 : 13.0);
        gl_PointSize = clamp(base * uPixelRatio * (150.0 / dist) * pulse, 2.0 * uPixelRatio, 56.0 * uPixelRatio);
        vFade = (1.0 - smoothstep(300.0, 430.0, dist)) * (aState > 1.5 ? 0.5 : 1.0) * pulse;
        vState = aState;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uAccent;
      uniform vec3 uOrb;
      varying float vFade;
      varying float vState;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        vec2 au = abs(uv);
        float d = length(uv) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.6);
        float core = smoothstep(0.3, 0.0, d);
        float flare = max(0.0, 1.0 - min(au.x, au.y) * 9.0) * max(0.0, 1.0 - max(au.x, au.y) * 1.8);
        vec3 guideCol = mix(uOrb, uAccent, 0.4) * (halo * 0.85 + core * 1.5) + uAccent * flare * 0.7;
        vec3 seenCol = mix(uAccent, vec3(0.78, 0.74, 0.6), 0.55) * (halo * 0.7 + core * 0.9);
        vec3 col = vState > 1.5 ? seenCol : guideCol;
        float a = (halo * 0.8 + core + flare * 0.45) * vFade;
        gl_FragColor = vec4(col, min(1.0, a));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  sparkPoints.name = "landmark-beacons";
  group.add(sparkPoints);

  // ---------- HUD toast (module-owned, like the minimap HUD) ----------
  let toastEl = null;
  let toastNameEl = null;
  let toastNoteEl = null;
  let toastAt = -1;
  if (typeof document !== "undefined" && document.body) {
    toastEl = document.createElement("div");
    toastEl.id = "discovery-toast";
    toastEl.className = "discovery-toast";
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");
    toastNameEl = document.createElement("span");
    toastNameEl.className = "discovery-name";
    toastNoteEl = document.createElement("span");
    toastNoteEl.className = "discovery-note";
    toastEl.appendChild(toastNameEl);
    toastEl.appendChild(toastNoteEl);
    document.body.appendChild(toastEl);
  }

  function showToast(name, note) {
    if (!toastEl) return;
    toastNameEl.textContent = name;
    toastNoteEl.textContent = note ? " \u00b7 " + note : "";
    toastEl.classList.add("is-show");
    toastAt = nowMs();
  }

  // ---------- Streaming window state ----------
  let windowLms = [];
  const slotById = new Map();
  let sparkCount = 0;
  let nextId = null;
  let lastX = 1e9;
  let lastZ = 1e9;

  function pickNext(sx, sz) {
    for (let i = 0; i < sparkCount; i++) {
      if (sparkState[i] === 1) sparkState[i] = 0;
    }
    nextId = null;
    const lms = world.landmarks(sz, WAYPOINT_RANGE);
    let bestZ = -Infinity;
    let fallback = null;
    let fallbackAbs = Infinity;
    for (let i = 0; i < lms.length; i++) {
      const lm = lms[i];
      if (!lm || discovered.has(lm.id)) continue;
      // Same rule as minimap.js: next landmark ahead along -Z, else nearest.
      if (lm.z <= sz + 12 && lm.z > bestZ) {
        bestZ = lm.z;
        nextId = lm.id;
      }
      const ad = Math.abs(lm.z - sz);
      if (ad < fallbackAbs) {
        fallbackAbs = ad;
        fallback = lm;
      }
    }
    if (nextId === null && fallback) nextId = fallback.id;
    if (nextId !== null) {
      const slot = slotById.get(nextId);
      if (slot !== undefined) sparkState[slot] = 1;
    }
    sparkStateAttr.needsUpdate = true;
  }

  function rebuildWindow(sx, sz) {
    const lms = world.landmarks(sz, BEACON_RANGE);
    windowLms = lms;
    slotById.clear();
    sparkCount = Math.min(lms.length, MAX_SPARKS);
    for (let i = 0; i < sparkCount; i++) {
      const lm = lms[i];
      sparkPos[i * 3] = lm.x;
      sparkPos[i * 3 + 1] = world.terrainHeight(lm.x, lm.z) + 1.6;
      sparkPos[i * 3 + 2] = lm.z;
      sparkPhase[i] = world.hash01(lm.id, 7, 0) * TAU;
      sparkState[i] = discovered.has(lm.id) ? 2 : 0;
      slotById.set(lm.id, i);
    }
    sparkGeo.setDrawRange(0, sparkCount);
    sparkPosAttr.needsUpdate = true;
    sparkPhaseAttr.needsUpdate = true;
    pickNext(sx, sz);
  }

  // ---------- Discovery ----------
  function discoverLandmark(lm, sx, sz) {
    discovered.add(lm.id);
    discoveredLandmarks++;
    const slot = slotById.get(lm.id);
    let y = lm.height;
    if (slot !== undefined) {
      y = sparkPos[slot * 3 + 1];
      sparkState[slot] = 2;
      sparkStateAttr.needsUpdate = true;
    }
    pickNext(sx, sz);
    events.push({
      kind: "landmark",
      id: lm.id,
      name: landmarkName(lm),
      x: lm.x,
      y: y + 1.0,
      z: lm.z,
      bloom: true,
    });
    showToast(landmarkName(lm) + " discovered", "season bloom");
  }

  function discoverStructure(s) {
    discovered.add(s.id);
    discoveredStructures++;
    events.push({
      kind: "structure",
      id: s.id,
      name: s.name || "Structure",
      x: s.x,
      y: (typeof s.y === "number" ? s.y : 0) + 4.0,
      z: s.z,
      bloom: false,
    });
    showToast(s.name || "Structure", "map revealed");
  }

  function checkDiscovery(sx, sz, started) {
    if (!started) return;
    for (let i = 0; i < windowLms.length; i++) {
      const lm = windowLms[i];
      if (!lm || discovered.has(lm.id)) continue;
      const dx = lm.x - sx;
      const dz = lm.z - sz;
      const reveal = Math.max(MIN_REVEAL, (Number(lm.radius) || 14) + REVEAL_PAD);
      if (dx * dx + dz * dz <= reveal * reveal) discoverLandmark(lm, sx, sz);
    }

    const structs = getStructures() || [];
    for (let i = 0; i < structs.length; i++) {
      const s = structs[i];
      if (!s || s.active === false || discovered.has(s.id)) continue;
      const dx = s.x - sx;
      const dz = s.z - sz;
      if (dx * dx + dz * dz <= STRUCTURE_REVEAL * STRUCTURE_REVEAL) discoverStructure(s);
    }
  }

  // ---------- Public update ----------
  function update(dt, time, shipX, shipY, shipZ, started) {
    const sx = typeof shipX === "number" ? shipX : world.canyonCenter(0);
    const sz = typeof shipZ === "number" ? shipZ : 0;
    const t = typeof time === "number" ? time : 0;

    if (Math.abs(sx - lastX) > REBUILD_STEP || Math.abs(sz - lastZ) > REBUILD_STEP) {
      rebuildWindow(sx, sz);
      lastX = sx;
      lastZ = sz;
    }

    sparkMat.uniforms.uTime.value = t;
    checkDiscovery(sx, sz, started);

    if (toastAt >= 0 && nowMs() - toastAt > TOAST_MS) {
      toastAt = -1;
      if (toastEl) toastEl.classList.remove("is-show");
    }
  }

  function setPixelRatio(v) {
    const n = Number(v);
    if (isFinite(n) && n > 0) sparkMat.uniforms.uPixelRatio.value = Math.min(n, 2.5);
  }

  function has(id) {
    return discovered.has(id);
  }

  function drainEvents() {
    return events.splice(0, events.length);
  }

  // Re-arms streaming/toast state; the discovery set persists for the session.
  function reset() {
    lastX = 1e9;
    lastZ = 1e9;
    toastAt = -1;
    if (toastEl) toastEl.classList.remove("is-show");
  }

  function stats() {
    return {
      discovered: discovered.size,
      landmarks: discoveredLandmarks,
      structures: discoveredStructures,
      sparks: sparkCount,
      nextId,
      accent: accent && typeof accent.getHexString === "function" ? accent.getHexString() : null,
    };
  }

  // Prime the opening view before the first render.
  rebuildWindow(world.canyonCenter(0), 0);

  return { group, update, setPixelRatio, has, drainEvents, reset, stats };
}

export default createGameplay;
