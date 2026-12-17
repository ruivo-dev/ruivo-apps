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
 * And the LD-005 light-delivery loop:
 *   - collected lights are carried (`addLight`) with a combo/streak timer;
 *   - flying near a Beacon Shrine (structures.js ping events + nearest())
 *     delivers the carried lights, lights the shrine and reveals the map
 *     around it;
 *   - every 5 delivered lights advances the season: palette (via the app's
 *     bloom events) plus a new particle glyph in this module's shaders.
 *
 * No backend. Discoveries, lit shrines and the season are persisted in
 * localStorage (LD-023) so the journey survives reloads; resetProgress()
 * clears them. Placement/phase jitter is deterministic from world.js hashes
 * (no Math.random).
 *
 * Usage
 * -----
 *   import { createGameplay } from "./gameplay.js";
 *
 *   const gameplay = createGameplay(THREE, {
 *     world,
 *     colors: { accent, secondary, orb },       // live THREE.Color refs
 *     getStructures: () => structures.structures,
 *     getStructuresApi: () => structures,       // optional: nearest/drainEvents
 *   });
 *   scene.add(gameplay.group);
 *   ...
 *   gameplay.addLight(x, y, z);                 // from the orb collect handler
 *   gameplay.update(dt, time, shipX, shipY, shipZ, started);
 *   const found = gameplay.drainEvents();      // [{ kind, id, name, x, y, z, bloom }]
 *   if (found.length) { /* bloom + burst *\/ }
 *
 * Returns { group, update, setPixelRatio, has, drainEvents, addLight, reset, stats }.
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

// LD-005 light deliveries.
const COMBO_WINDOW = 5.5;      // seconds to chain another light before the streak drops
const SEASON_STEP = 5;         // delivered lights per season bloom
const MAP_REVEAL_RADIUS = 150; // landmarks revealed around a shrine on delivery
const MAX_LIT = 16;            // lit-shrine markers kept in the buffer

const LANDMARK_NAMES = ["Spire", "Massif", "Mesa"];

// Persistent journey (LD-023). One small JSON blob; every read/write is
// best-effort so private mode or blocked storage just stays session-only.
const STORAGE_KEY = "lumen-drift:progress:v1";

function storageRead() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    return null;
  }
}

function storageWrite(value) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (value == null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, value);
  } catch (err) {
    // Private mode / blocked storage: progress stays session-only.
  }
}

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
  const getStructuresApi = typeof deps.getStructuresApi === "function" ? deps.getStructuresApi : () => null;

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
      uSeason: { value: 0 },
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
      uniform float uSeason;
      varying float vFade;
      varying float vState;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        vec2 au = abs(uv);
        float d = length(uv) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.6);
        float core = smoothstep(0.3, 0.0, d);
        float flare = max(0.0, 1.0 - min(au.x, au.y) * 9.0) * max(0.0, 1.0 - max(au.x, au.y) * 1.8);
        // Season glyph: the bloom rotates the spark from star to petal to
        // spore to ring, so each season reads differently in the sky.
        float petal = smoothstep(0.46, 0.0, length(vec2(uv.x * 2.0, uv.y * 0.85)) * 1.7);
        float spore = smoothstep(0.36, 0.0, d) * 0.75 + halo * 0.45;
        float ring = smoothstep(0.07, 0.0, abs(d - 0.55)) * 0.9;
        float star = core + flare * 0.45;
        float glyph = mix(star, petal, step(0.5, uSeason));
        glyph = mix(glyph, spore, step(1.5, uSeason));
        glyph = mix(glyph, ring, step(2.5, uSeason));
        vec3 guideCol = mix(uOrb, uAccent, 0.4) * (halo * 0.85 + glyph * 1.5) + uAccent * flare * 0.7 * (1.0 - step(0.5, uSeason));
        vec3 seenCol = mix(uAccent, vec3(0.78, 0.74, 0.6), 0.55) * (halo * 0.7 + glyph * 0.9);
        vec3 col = vState > 1.5 ? seenCol : guideCol;
        float a = (halo * 0.8 + glyph + flare * 0.45) * vFade;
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

  // ---------- Lit shrine markers (one Points draw for delivered shrines) ----------
  const litGeo = new THREE.BufferGeometry();
  const litPositions = new Float32Array(MAX_LIT * 3);
  const litPhases = new Float32Array(MAX_LIT);
  for (let i = 0; i < MAX_LIT; i++) litPositions[i * 3 + 1] = -999;
  const litPosAttr = new THREE.BufferAttribute(litPositions, 3);
  litPosAttr.setUsage(THREE.DynamicDrawUsage);
  const litPhaseAttr = new THREE.BufferAttribute(litPhases, 1);
  litPhaseAttr.setUsage(THREE.DynamicDrawUsage);
  litGeo.setAttribute("position", litPosAttr);
  litGeo.setAttribute("aPhase", litPhaseAttr);
  litGeo.setDrawRange(0, 0);

  const litMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
      uAccent: { value: accent },
      uOrb: { value: orb },
    },
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        float pulse = 0.7 + 0.3 * sin(uTime * 2.4 + aPhase);
        gl_PointSize = clamp(20.0 * uPixelRatio * (150.0 / dist) * pulse, 2.0 * uPixelRatio, 64.0 * uPixelRatio);
        vFade = (1.0 - smoothstep(240.0, 320.0, dist)) * pulse;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uAccent;
      uniform vec3 uOrb;
      varying float vFade;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.2);
        float ring = smoothstep(0.09, 0.0, abs(d - 0.5));
        float core = smoothstep(0.22, 0.0, d);
        vec3 col = mix(uOrb, uAccent, 0.35) * (halo * 0.6 + core * 1.2) + uAccent * ring * 0.8;
        gl_FragColor = vec4(col, (halo * 0.55 + core + ring * 0.5) * vFade);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const litPoints = new THREE.Points(litGeo, litMat);
  litPoints.frustumCulled = false;
  litPoints.name = "lit-shrines";
  group.add(litPoints);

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

  // ---------- Light carry HUD (LD-005) ----------
  let lightHudEl = null;
  let lightCountEl = null;
  let lightComboEl = null;
  let lightSeasonEl = null;
  let lightHintEl = null;
  if (typeof document !== "undefined" && document.body) {
    lightHudEl = document.createElement("div");
    lightHudEl.id = "light-hud";
    lightHudEl.className = "light-hud";
    lightHudEl.setAttribute("role", "status");
    lightHudEl.setAttribute("aria-live", "polite");
    lightCountEl = document.createElement("span");
    lightCountEl.className = "light-carry";
    lightComboEl = document.createElement("span");
    lightComboEl.className = "light-combo";
    lightSeasonEl = document.createElement("span");
    lightSeasonEl.className = "light-season";
    lightHintEl = document.createElement("span");
    lightHintEl.className = "light-hint";
    lightHudEl.appendChild(lightCountEl);
    lightHudEl.appendChild(lightComboEl);
    lightHudEl.appendChild(lightSeasonEl);
    lightHudEl.appendChild(lightHintEl);
    document.body.appendChild(lightHudEl);
  }

  // ---------- Light delivery state (LD-005) ----------
  const litShrines = new Map(); // shrine id -> { x, y, z, lights }
  let carried = 0;
  let combo = 0;
  let comboTimer = 0;
  let delivered = 0;
  let seasonProgress = 0;
  let seasonIndex = 0;
  let seasons = 0;
  let hintTimer = 0;
  let hintText = "";
  let lastDeliveryAt = -1e9;

  function comboMult() {
    return 1 + Math.min(Math.floor(Math.max(0, combo - 1) / 3), 3);
  }

  function seasonDots() {
    let s = "";
    for (let i = 0; i < SEASON_STEP; i++) s += i < seasonProgress ? "\u25c6" : "\u25c7";
    return s;
  }

  function updateLightHud() {
    if (!lightHudEl) return;
    const show = carried > 0 || combo > 1;
    lightHudEl.classList.toggle("is-show", show);
    if (!show) {
      // Idle: no carried lights and no streak, so keep the HUD out of the way.
      if (lightHintEl) lightHintEl.textContent = "";
      return;
    }
    lightCountEl.textContent = "\u2726 " + carried;
    lightComboEl.textContent = combo > 1 ? "\u00d7" + comboMult() + " \u00b7 " + combo : "";
    lightSeasonEl.textContent = seasonDots();
    lightHintEl.textContent = hintText;
    lightHudEl.setAttribute(
      "aria-label",
      carried + " lights carried" + (combo > 1 ? ", streak " + combo : "") +
      ", season " + seasonProgress + " of " + SEASON_STEP
    );
  }

  function setHint(text) {
    if (text === hintText) return;
    hintText = text;
    if (lightHintEl) lightHintEl.textContent = carried > 0 ? text : "";
  }

  // Called by the app whenever a drifting light is collected.
  function addLight(x, y, z) {
    carried += 1;
    combo = comboTimer > 0 ? combo + 1 : 1;
    comboTimer = COMBO_WINDOW;
    if (combo === 4 || combo === 7 || combo === 10) {
      showToast("Streak \u00d7" + comboMult(), combo + " lights chained");
    }
    updateLightHud();
  }

  function markSlotSeen(id) {
    const slot = slotById.get(id);
    if (slot === undefined) return;
    sparkState[slot] = 2;
    sparkStateAttr.needsUpdate = true;
  }

  // Delivery reveals the shrine itself plus nearby landmarks on the minimap
  // (minimap.js hides anything gameplay.has() has not seen yet).
  function revealAround(shrine) {
    let revealed = 0;
    if (!discovered.has(shrine.id)) {
      discovered.add(shrine.id);
      revealed++;
    }
    const lms = world.landmarks(shrine.z, MAP_REVEAL_RADIUS);
    for (let i = 0; i < lms.length; i++) {
      const lm = lms[i];
      if (!lm || discovered.has(lm.id)) continue;
      discovered.add(lm.id);
      discoveredLandmarks++;
      markSlotSeen(lm.id);
      revealed++;
    }
    return revealed;
  }

  function rebuildLit() {
    let n = 0;
    litShrines.forEach((s) => {
      if (n >= MAX_LIT) return;
      litPositions[n * 3] = s.x;
      litPositions[n * 3 + 1] = (typeof s.y === "number" ? s.y : 0) + 9.4;
      litPositions[n * 3 + 2] = s.z;
      litPhases[n] = world.hash01(n, 13, 0) * TAU;
      n++;
    });
    litGeo.setDrawRange(0, n);
    litPosAttr.needsUpdate = true;
    litPhaseAttr.needsUpdate = true;
  }

  // ---------- Persistent journey (LD-023) ----------
  function loadProgress() {
    const raw = storageRead();
    if (!raw) return false;
    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return false;
      if (Array.isArray(data.discovered)) {
        for (let i = 0; i < data.discovered.length; i++) {
          const id = data.discovered[i];
          if (typeof id === "string" || typeof id === "number") discovered.add(id);
        }
      }
      if (Array.isArray(data.shrines)) {
        for (let i = 0; i < data.shrines.length; i++) {
          const s = data.shrines[i];
          if (!s || s.id == null) continue;
          litShrines.set(s.id, {
            x: Number(s.x) || 0,
            y: Number(s.y) || 0,
            z: Number(s.z) || 0,
            lights: Number(s.lights) || 0,
          });
        }
      }
      delivered = Math.max(0, Number(data.delivered) || 0);
      seasonIndex = Math.max(0, Number(data.season) || 0);
      seasonProgress = Math.max(0, Number(data.seasonProgress) || 0);
      discovered.forEach((id) => {
        if (typeof id === "number") discoveredLandmarks++;
        else discoveredStructures++;
      });
      return discovered.size > 0 || litShrines.size > 0 || delivered > 0;
    } catch (err) {
      return false;
    }
  }

  function saveProgress() {
    const shrines = [];
    litShrines.forEach((s, id) => {
      shrines.push({ id, x: s.x, y: s.y, z: s.z, lights: s.lights });
    });
    storageWrite(JSON.stringify({
      v: 1,
      discovered: Array.from(discovered),
      shrines,
      delivered,
      season: seasonIndex,
      seasonProgress,
    }));
    updateProgressNote();
  }

  function resetProgress() {
    discovered.clear();
    litShrines.clear();
    discoveredLandmarks = 0;
    discoveredStructures = 0;
    delivered = 0;
    seasonProgress = 0;
    seasonIndex = 0;
    seasons = 0;
    sparkMat.uniforms.uSeason.value = 0;
    storageWrite(null);
    rebuildLit();
    updateLightHud();
    updateProgressNote();
  }

  // Reset control for the saved journey, appended to the intro card and only
  // shown when there is something to restore.
  let progressNoteEl = null;
  let progressResetBtn = null;

  function buildProgressNote() {
    if (typeof document === "undefined" || !document.body || progressNoteEl) return;
    const panel = document.querySelector("#intro .panel");
    if (!panel) return;
    progressNoteEl = document.createElement("p");
    progressNoteEl.className = "fine progress-note";
    progressResetBtn = document.createElement("button");
    progressResetBtn.type = "button";
    progressResetBtn.className = "progress-reset";
    progressResetBtn.addEventListener("click", () => {
      if (typeof window !== "undefined" && typeof window.confirm === "function") {
        if (!window.confirm("Reset lit shrines and discoveries?")) return;
      }
      resetProgress();
    });
    progressNoteEl.appendChild(document.createTextNode("Journey restored \u00b7 "));
    progressNoteEl.appendChild(progressResetBtn);
    panel.appendChild(progressNoteEl);
  }

  function updateProgressNote() {
    if (!progressNoteEl) return;
    const has = discovered.size > 0 || litShrines.size > 0;
    progressNoteEl.hidden = !has;
    if (has && progressResetBtn) {
      progressResetBtn.textContent = litShrines.size === 1
        ? "Reset journey (1 shrine lit)"
        : litShrines.size > 1
          ? "Reset journey (" + litShrines.size + " shrines lit)"
          : "Reset journey";
    }
  }

  function deliverShrine(shrine) {
    const mult = comboMult();
    const gained = carried * mult;
    carried = 0;
    combo = 0;
    comboTimer = 0;
    delivered += gained;
    seasonProgress += gained;
    lastDeliveryAt = nowMs();
    litShrines.set(shrine.id, {
      x: shrine.x,
      y: typeof shrine.y === "number" ? shrine.y : 0,
      z: shrine.z,
      lights: gained,
    });
    const revealed = revealAround(shrine);
    let blooms = 0;
    while (seasonProgress >= SEASON_STEP) {
      seasonProgress -= SEASON_STEP;
      seasonIndex += 1;
      seasons += 1;
      blooms += 1;
    }
    sparkMat.uniforms.uSeason.value = seasonIndex % 4;
    rebuildLit();
    events.push({
      kind: "delivery",
      id: shrine.id,
      name: shrine.name || "Beacon Shrine",
      x: shrine.x,
      y: (typeof shrine.y === "number" ? shrine.y : 0) + 7.5,
      z: shrine.z,
      lights: gained,
      combo: mult,
      revealed,
      bloom: false,
    });
    for (let b = 0; b < blooms; b++) {
      events.push({
        kind: "bloom",
        season: seasonIndex - blooms + 1 + b,
        x: shrine.x,
        y: (typeof shrine.y === "number" ? shrine.y : 0) + 9.0,
        z: shrine.z,
        bloom: true,
      });
    }
    const notes = "+" + gained + " lights" + (mult > 1 ? " \u00d7" + mult : "") +
      (revealed ? " \u00b7 map revealed" : "") + (blooms ? " \u00b7 season bloom" : "");
    showToast((shrine.name || "Beacon Shrine") + " lit", notes);
    updateLightHud();
    saveProgress();
  }

  // structures.js pings once when a shrine first comes in range; that ping is
  // what turns a carried-light flyby into a delivery.
  function onShrinePing(p) {
    if (!p || p.type !== "beacon") return;
    if (carried > 0) {
      deliverShrine(p);
    } else if (nowMs() - lastDeliveryAt > 4000) {
      showToast(p.name || "Beacon Shrine", "bring lights here");
    }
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
    saveProgress();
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
    saveProgress();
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
    litMat.uniforms.uTime.value = t;
    checkDiscovery(sx, sz, started);

    // Combo window: the streak drops if no new light arrives in time.
    if (comboTimer > 0) {
      comboTimer = Math.max(0, comboTimer - dt);
      if (comboTimer === 0 && combo > 0) {
        combo = 0;
        updateLightHud();
      }
    }

    // Shrine ping events from structures.js drive the delivery loop.
    const api = getStructuresApi();
    if (api && started) {
      if (typeof api.drainEvents === "function") {
        const pings = api.drainEvents();
        for (let i = 0; i < pings.length; i++) onShrinePing(pings[i]);
      }
    }
    hintTimer -= dt;
    if (hintTimer <= 0) {
      hintTimer = 0.3;
      if (carried > 0 && api && typeof api.nearest === "function") {
        const near = api.nearest(sx, sz, "beacon");
        setHint(near ? "shrine " + Math.round(near.distance) : "seek a beacon shrine");
      } else {
        setHint("");
      }
      if (carried > 0 || combo > 1) updateLightHud();
    }

    if (toastAt >= 0 && nowMs() - toastAt > TOAST_MS) {
      toastAt = -1;
      if (toastEl) toastEl.classList.remove("is-show");
    }
  }

  function setPixelRatio(v) {
    const n = Number(v);
    if (isFinite(n) && n > 0) {
      sparkMat.uniforms.uPixelRatio.value = Math.min(n, 2.5);
      litMat.uniforms.uPixelRatio.value = Math.min(n, 2.5);
    }
  }

  function has(id) {
    return discovered.has(id);
  }

  function drainEvents() {
    return events.splice(0, events.length);
  }

  // Re-arms streaming/toast state for a fresh run. Persistent progress
  // (discoveries, lit shrines, season) deliberately survives; use
  // resetProgress() to wipe the saved journey.
  function reset() {
    lastX = 1e9;
    lastZ = 1e9;
    toastAt = -1;
    if (toastEl) toastEl.classList.remove("is-show");
    carried = 0;
    combo = 0;
    comboTimer = 0;
    hintText = "";
    hintTimer = 0;
    lastDeliveryAt = -1e9;
    updateLightHud();
  }

  function stats() {
    return {
      discovered: discovered.size,
      landmarks: discoveredLandmarks,
      structures: discoveredStructures,
      sparks: sparkCount,
      nextId,
      carried,
      combo,
      comboMult: comboMult(),
      delivered,
      season: seasonIndex,
      seasonProgress,
      seasons,
      litShrines: litShrines.size,
      persisted: storageRead() !== null,
      drawCalls: 2,
      accent: accent && typeof accent.getHexString === "function" ? accent.getHexString() : null,
    };
  }

  // Restore the saved journey before the first streaming window is built so
  // discovered landmarks start in their "seen" state.
  if (loadProgress()) {
    sparkMat.uniforms.uSeason.value = seasonIndex % 4;
    rebuildLit();
  }
  buildProgressNote();
  updateProgressNote();

  // Prime the opening view before the first render.
  rebuildWindow(world.canyonCenter(0), 0);

  return { group, update, setPixelRatio, has, drainEvents, addLight, reset, resetProgress, stats };
}

export default createGameplay;
