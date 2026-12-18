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
 * And the LD-031 bloom-run loop:
 *   - a chapter is three consecutive beacon shrines (~720 units of valley);
 *   - lighting a shrine fills a chapter pip; three pips pay out a bloom
 *     (+12 lights, a season bloom, a burst) and the HUD rolls on;
 *   - a storm cycle gusts every 22 s: half the carried light scatters unless
 *     the ship is sheltered at a shrine, so greed (combo) has a price;
 *   - this module owns the quest HUD (objective, pips, storm meter, payout)
 *     and the storm veil.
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

// LD-031 bloom run: chapters of three beacon shrines, pressured by a storm.
// LD-041: a first flight gets a calm grace window (first delivery or 45 s),
// and the opening storm cycle is softer (longer calm, gentler gust loss).
const CHAPTER_SHRINES = 3;     // beacon shrines per chapter
export const STORM_GRACE = 45; // seconds of calm before a gust, unless a delivery lands first
export const STORM_PERIOD = 22; // seconds per storm cycle after the first
export const STORM_WARN = 6;   // warning seconds before the gust
export const STORM_GUST = 1.2; // gust window seconds
export const STORM_FIRST_PERIOD = 26; // softer opening cycle: longer calm
export const STORM_FIRST_WARN = 7;    // ...and a longer warning before it
export const STORM_FIRST_DIVISOR = 4; // first gust scatters a quarter, not half
const SHELTER_RADIUS = 26;     // near a beacon shrine, the carry is sheltered
const CHAPTER_PAYOUT = 12;     // lights paid into the journey per bloomed chapter
const QUEST_TICK = 0.25;       // HUD refresh cadence

// Pure storm schedule (exported for scripts/test-onboarding.mjs). `clock` is
// active storm time since the grace window ended; cycle 0 is the soft opener.
export function stormPhaseAt(clock) {
  const c = Math.max(0, Number(clock) || 0);
  let cycle = 0;
  let t = c;
  let period = STORM_FIRST_PERIOD;
  if (c >= period) {
    const rest = c - period;
    cycle = 1 + Math.floor(rest / STORM_PERIOD);
    t = rest - (cycle - 1) * STORM_PERIOD;
    period = STORM_PERIOD;
  }
  const first = cycle === 0;
  const warnLen = first ? STORM_FIRST_WARN : STORM_WARN;
  const gustAt = period - STORM_GUST;
  if (t >= gustAt) {
    return { phase: "gust", toGust: 0, cycle, first, period };
  }
  return {
    phase: t >= gustAt - warnLen ? "warn" : "calm",
    toGust: gustAt - t,
    cycle,
    first,
    period,
  };
}

// How many carried lights a gust scatters. The opening cycle is forgiving.
export function gustLoss(carried, first) {
  const n = Number(carried) || 0;
  if (n <= 0) return 0;
  const divisor = first ? STORM_FIRST_DIVISOR : 2;
  return Math.max(1, Math.ceil(n / divisor));
}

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

  // ---------- Bloom-run HUD + storm veil (LD-031) ----------
  let questHudEl = null;
  let questRegionEl = null;
  let questGoalEl = null;
  let questCountEl = null;
  let questPipsEl = null;
  let questBloomEl = null;
  let questStormLabelEl = null;
  let questStormFillEl = null;
  let questRewardEl = null;
  let stormVeilEl = null;
  if (typeof document !== "undefined" && document.body) {
    stormVeilEl = document.createElement("div");
    stormVeilEl.id = "storm-veil";
    stormVeilEl.className = "storm-veil";
    stormVeilEl.setAttribute("aria-hidden", "true");
    document.body.appendChild(stormVeilEl);

    questHudEl = document.createElement("aside");
    questHudEl.id = "quest-hud";
    questHudEl.className = "quest-hud";
    questHudEl.setAttribute("aria-label", "Chapter objective, storm and payout");

    const head = document.createElement("div");
    head.className = "quest-head";
    const kicker = document.createElement("span");
    kicker.className = "quest-kicker";
    kicker.textContent = "Bloom run";
    questBloomEl = document.createElement("span");
    questBloomEl.className = "quest-bloom";
    questBloomEl.textContent = "\u00d70";
    head.appendChild(kicker);
    head.appendChild(questBloomEl);
    questHudEl.appendChild(head);

    questRegionEl = document.createElement("div");
    questRegionEl.className = "quest-region";
    questHudEl.appendChild(questRegionEl);

    const objective = document.createElement("div");
    objective.className = "quest-objective";
    questGoalEl = document.createElement("span");
    questGoalEl.className = "quest-goal";
    questGoalEl.textContent = "Wake the shrines";
    questCountEl = document.createElement("span");
    questCountEl.className = "quest-count";
    questCountEl.textContent = "0/" + CHAPTER_SHRINES;
    objective.appendChild(questGoalEl);
    objective.appendChild(questCountEl);
    questHudEl.appendChild(objective);

    questPipsEl = document.createElement("div");
    questPipsEl.className = "quest-pips";
    questPipsEl.setAttribute("aria-hidden", "true");
    questHudEl.appendChild(questPipsEl);

    const storm = document.createElement("div");
    storm.className = "quest-storm";
    questStormLabelEl = document.createElement("span");
    questStormLabelEl.className = "quest-storm-label";
    questStormLabelEl.textContent = "Calm";
    const stormMeter = document.createElement("span");
    stormMeter.className = "quest-storm-meter";
    questStormFillEl = document.createElement("span");
    questStormFillEl.className = "quest-storm-fill";
    stormMeter.appendChild(questStormFillEl);
    storm.appendChild(questStormLabelEl);
    storm.appendChild(stormMeter);
    questHudEl.appendChild(storm);

    questRewardEl = document.createElement("div");
    questRewardEl.className = "quest-reward";
    questHudEl.appendChild(questRewardEl);

    document.body.appendChild(questHudEl);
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
  let pendingShrine = null; // pinged empty-handed: deliver once lights are aboard

  // ---------- Bloom-run state (LD-031) ----------
  const chapterAwarded = new Set(); // chapters paid out this session
  let currentChapter = null;
  let questBloom = 0;
  let questPayout = 0;
  let questFlash = 0;
  let stormClock = 0;
  let lastGustCycle = -1;
  let lastStormPhase = "held";
  let stormActive = false;       // grace: held until first delivery or STORM_GRACE
  let runTime = 0;               // seconds since this run started
  let runDelivered = false;      // has this run landed a delivery?
  let questTick = 0;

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
    chapterAwarded.clear();
    questBloom = 0;
    questPayout = 0;
    sparkMat.uniforms.uSeason.value = 0;
    storageWrite(null);
    rebuildLit();
    updateLightHud();
    updateProgressNote();
    updateQuestHud();
    updateStormHud();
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
    const fresh = !litShrines.has(shrine.id);
    carried = 0;
    combo = 0;
    comboTimer = 0;
    pendingShrine = null;
    // LD-041: the first delivery ends the calm grace window; the storm's
    // opening cycle starts counting from zero now.
    runDelivered = true;
    if (!stormActive) {
      stormActive = true;
      stormClock = 0;
      lastGustCycle = -1;
    }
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
    if (fresh) {
      const i = beaconIndexOf(shrine.id);
      if (i !== null) maybeChapterPayout(chapterOfBeacon(i), shrine);
    }
    updateQuestHud();
  }

  // structures.js pings once when a shrine first comes in range; that ping is
  // what turns a carried-light flyby into a delivery.
  function onShrinePing(p) {
    if (!p || p.type !== "beacon") return;
    if (carried > 0) {
      pendingShrine = null;
      deliverShrine(p);
    } else {
      // Arrived empty-handed: remember the shrine and deliver as soon as the
      // player gathers lights nearby (LD-034), instead of waiting for the
      // ping to re-arm after leaving the whole streaming radius.
      pendingShrine = p;
      if (nowMs() - lastDeliveryAt > 4000) {
        showToast(p.name || "Beacon Shrine", "bring lights here");
      }
    }
  }

  // ---------- Bloom run: chapters, storm pressure, payout (LD-031) ----------
  // Beacon ids look like "beacon:7"; three consecutive beacons are a chapter.
  function beaconIndexOf(id) {
    if (typeof id !== "string") return null;
    const m = /^beacon:(-?\d+)$/.exec(id);
    return m ? Number(m[1]) : null;
  }

  function chapterOfBeacon(index) {
    return Math.floor(index / CHAPTER_SHRINES);
  }

  // How many shrines of a chapter are lit (persisted journey included).
  function chapterProgress(chapter) {
    let n = 0;
    litShrines.forEach((s, id) => {
      const i = beaconIndexOf(id);
      if (i !== null && chapterOfBeacon(i) === chapter) n++;
    });
    return n;
  }

  // The chapter the ship is in: nearest active shrine when known, else a z
  // estimate from the beacon stream (spacing 240, offset 120).
  function chapterAt(sx, sz) {
    const api = getStructuresApi();
    if (api && typeof api.nearest === "function") {
      const near = api.nearest(sx, sz, "beacon");
      if (near && near.structure && near.distance <= 260) {
        const i = beaconIndexOf(near.structure.id);
        if (i !== null) return chapterOfBeacon(i);
      }
    }
    return chapterOfBeacon(Math.round((sz - 120) / 240));
  }

  function stormPhase() {
    if (!stormActive) {
      return {
        phase: "held",
        toGust: Math.max(0, STORM_GRACE - runTime),
        cycle: 0,
        first: true,
        period: STORM_FIRST_PERIOD,
      };
    }
    return stormPhaseAt(stormClock);
  }

  function updateQuestHud() {
    if (!questHudEl) return;
    const chapter = currentChapter === null ? 0 : currentChapter;
    const progress = Math.min(chapterProgress(chapter), CHAPTER_SHRINES);
    const done = progress >= CHAPTER_SHRINES;
    const awarded = chapterAwarded.has(chapter);
    if (questRegionEl) questRegionEl.textContent = world.regionNameAt(lastZ === 1e9 ? 0 : lastZ);
    if (questGoalEl) questGoalEl.textContent = done ? (awarded ? "Chapter bloomed" : "Chapter restored") : "Wake the shrines";
    if (questCountEl) questCountEl.textContent = progress + "/" + CHAPTER_SHRINES;
    if (questPipsEl) {
      let pips = "";
      for (let i = 0; i < CHAPTER_SHRINES; i++) pips += i < progress ? "\u25c6" : "\u25c7";
      questPipsEl.textContent = pips;
    }
    if (questBloomEl) questBloomEl.textContent = "\u00d7" + questBloom;
    if (questRewardEl) {
      questRewardEl.textContent = done
        ? "Bloomed +" + CHAPTER_PAYOUT + " \u2726 \u00b7 fly on"
        : "Payout +" + CHAPTER_PAYOUT + " \u2726 \u00b7 season bloom";
    }
    questHudEl.classList.toggle("is-done", done);
  }

  function updateStormHud() {
    const s = stormPhase();
    if (questStormLabelEl) {
      questStormLabelEl.textContent = s.phase === "held"
        ? "Calm \u00b7 first flight"
        : s.phase === "gust"
          ? "Gust!"
          : s.phase === "warn"
            ? "Gust in " + Math.max(1, Math.ceil(s.toGust)) + "s"
            : "Calm \u00b7 gust in " + Math.ceil(s.toGust) + "s";
    }
    if (questStormFillEl) {
      const pressure = s.phase === "held"
        ? 0
        : 1 - Math.min(1, s.toGust / (s.period - STORM_GUST));
      questStormFillEl.style.width = Math.round(pressure * 100) + "%";
    }
    if (questHudEl) {
      questHudEl.classList.toggle("is-warning", s.phase === "warn" || s.phase === "gust");
      questHudEl.classList.toggle("is-gust", s.phase === "gust");
    }
    if (stormVeilEl) {
      const progress = currentChapter === null ? 0 : Math.min(chapterProgress(currentChapter), CHAPTER_SHRINES);
      const gloom = 0.26 * (1 - progress / CHAPTER_SHRINES);
      stormVeilEl.style.setProperty("--gloom", gloom.toFixed(3));
      stormVeilEl.classList.toggle("is-warn", s.phase === "warn");
      stormVeilEl.classList.toggle("is-gust", s.phase === "gust");
    }
  }

  // The gust scatters the carry unless a shrine shelters the ship. LD-041:
  // the opening cycle only scatters a quarter (gustLoss handles the fraction).
  function applyGust(sx, sy, sz, first = false) {
    let sheltered = false;
    const api = getStructuresApi();
    if (api && typeof api.nearest === "function") {
      const near = api.nearest(sx, sz, "beacon");
      sheltered = !!near && near.distance <= SHELTER_RADIUS;
    }
    if (carried > 0) {
      if (sheltered) {
        showToast("Sheltered", "the shrine holds the gust");
      } else {
        const lost = gustLoss(carried, first);
        carried = Math.max(0, carried - lost);
        combo = 0;
        comboTimer = 0;
        showToast("Storm gust", "-" + lost + " light" + (lost === 1 ? "" : "s") + " scattered");
        events.push({ kind: "gust", lost, x: sx, y: sy, z: sz, bloom: false });
      }
      updateLightHud();
    }
    updateQuestHud();
    updateStormHud();
  }

  // A chapter pays out once per session, and only when its last shrine is
  // freshly lit (so a reload cannot re-pay a completed chapter).
  function maybeChapterPayout(chapter, shrine) {
    if (chapterProgress(chapter) < CHAPTER_SHRINES) return false;
    if (chapterAwarded.has(chapter)) return false;
    chapterAwarded.add(chapter);
    questBloom += 1;
    questPayout += CHAPTER_PAYOUT;
    questFlash = 4.0;
    if (questHudEl) questHudEl.classList.add("is-bloom");
    events.push({
      kind: "payout",
      id: shrine.id,
      chapter,
      name: "Chapter bloomed",
      lights: CHAPTER_PAYOUT,
      x: shrine.x,
      y: (typeof shrine.y === "number" ? shrine.y : 0) + 11,
      z: shrine.z,
      bloom: true,
    });
    showToast("Chapter bloomed", "+" + CHAPTER_PAYOUT + " lights \u00b7 season bloom");
    updateQuestHud();
    return true;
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

    // A shrine pinged empty-handed (LD-034): once lights are aboard again and
    // the ship is still close, deliver without leaving the streaming radius.
    if (pendingShrine) {
      const pdx = pendingShrine.x - sx;
      const pdz = pendingShrine.z - sz;
      const pd2 = pdx * pdx + pdz * pdz;
      if (carried > 0 && pd2 <= (SHELTER_RADIUS + 10) * (SHELTER_RADIUS + 10)) {
        const shrine = pendingShrine;
        deliverShrine(shrine);
      } else if (pd2 > 90 * 90) {
        pendingShrine = null;
      }
    }

    // LD-031 storm cycle: a gust scatters half the carry unless sheltered,
    // and the quest HUD refreshes on a slow tick (not every frame).
    if (started) {
      runTime += dt;
      if (!stormActive && (runDelivered || runTime >= STORM_GRACE)) {
        stormActive = true;
        stormClock = 0;
        lastGustCycle = -1;
      }
      if (stormActive) stormClock += dt;
      const storm = stormPhase();
      if (storm.phase === "gust" && storm.cycle !== lastGustCycle) {
        lastGustCycle = storm.cycle;
        applyGust(sx, shipY, sz, !!storm.first);
      }
      if (storm.phase !== lastStormPhase) {
        lastStormPhase = storm.phase;
        updateStormHud();
      }
      questTick -= dt;
      if (questTick <= 0) {
        questTick = QUEST_TICK;
        currentChapter = chapterAt(sx, sz);
        updateQuestHud();
        updateStormHud();
      }
      if (questFlash > 0) {
        questFlash = Math.max(0, questFlash - dt);
        if (questFlash === 0 && questHudEl) questHudEl.classList.remove("is-bloom");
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
    pendingShrine = null;
    stormClock = 0;
    stormActive = false;
    runTime = 0;
    runDelivered = false;
    lastGustCycle = -1;
    lastStormPhase = "held";
    questTick = 0;
    questFlash = 0;
    questBloom = 0;
    questPayout = 0;
    currentChapter = chapterAt(world.canyonCenter(0), 0);
    if (questHudEl) questHudEl.classList.remove("is-bloom", "is-gust");
    updateLightHud();
    updateQuestHud();
    updateStormHud();
  }

  function stats() {
    const storm = stormPhase();
    const chapter = currentChapter === null ? 0 : currentChapter;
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
      quest: {
        chapter,
        progress: Math.min(chapterProgress(chapter), CHAPTER_SHRINES),
        target: CHAPTER_SHRINES,
        bloomed: questBloom,
        payout: questPayout,
        storm: storm.phase,
        gustIn: Math.round(storm.toGust * 10) / 10,
        cycle: storm.cycle,
        firstCycle: storm.first,
        graceLeft: stormActive ? 0 : Math.max(0, Math.round((STORM_GRACE - runTime) * 10) / 10),
        runTime: Math.round(runTime * 100) / 100,
      },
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
