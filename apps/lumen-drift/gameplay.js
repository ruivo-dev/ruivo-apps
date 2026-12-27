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
const COMBO_WINDOW = 9.0;      // seconds to chain another light before the streak drops
const SEASON_STEP = 5;         // delivered lights per season bloom
const MAP_REVEAL_RADIUS = 150; // landmarks revealed around a shrine on delivery
const MAX_LIT = 16;            // lit-shrine markers kept in the buffer

// LD-031 bloom run: chapters of three ACTIVE beacon shrines along the route,
// pressured by a storm. LD-041: a first flight gets a calm grace window (first
// delivery or 45 s), and the opening storm cycle is softer.
const CHAPTER_SHRINES = 3;     // active beacon shrines per chapter
const CHAPTER_SCAN_Z = 40;     // ignore beacons behind spawn when ordering chapters
const ACTIVE_STREAM_RADIUS = 225; // beyond this a beacon is not streamed yet (no phantom targets)
const DELIVER_RADIUS = 17;     // lights only leave the hull this close (horizontal) to the shrine
const DELIVER_PENDING_RADIUS = 90; // forget a queued shrine once this far away
const SHELTER_RADIUS = 26;     // near a beacon shrine, the carry is sheltered
const BEAM_HEIGHT = 46;
export const STORM_GRACE = 45; // seconds of calm before a gust, unless a delivery lands first
export const STORM_PERIOD = 22; // seconds per storm cycle after the first
export const STORM_WARN = 6;   // warning seconds before the gust
export const STORM_GUST = 1.2; // gust window seconds
export const STORM_FIRST_PERIOD = 26; // softer opening cycle: longer calm
export const STORM_FIRST_WARN = 7;    // ...and a longer warning before it
export const STORM_FIRST_DIVISOR = 4; // first gust scatters a quarter, not half
const CHAPTER_PAYOUT = 12;     // lights paid into the journey per bloomed chapter
const QUEST_TICK = 0.25;       // HUD refresh cadence

// Group ACTIVE beacons by z into chapters of three, in route order (the ship
// starts at z=0 and flies toward -Z). Beacons behind spawn (z > maxZ) are
// ignored so the shrine behind the start never hangs a chapter. Pure and
// exported for scripts/test-gameplay-fixes.mjs.
export function buildChapterGroups(beacons, maxZ = CHAPTER_SCAN_Z, per = CHAPTER_SHRINES, out = []) {
  out.length = 0;
  const size = Math.max(1, per | 0);
  const list = [];
  const src = beacons || [];
  for (let i = 0; i < src.length; i++) {
    const b = src[i];
    if (!b || b.id == null || !Number.isFinite(Number(b.z))) continue;
    if (Number(b.z) > maxZ) continue;
    list.push(b);
  }
  // Route order: closest to spawn first (descending z, since the route is -Z).
  list.sort((a, b) => (Number(b.z) - Number(a.z)) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  for (let i = 0; i < list.length; i += size) {
    const members = list.slice(i, i + size);
    out.push({
      key: members.map((b) => b.id).join("|"),
      index: out.length,
      ids: members.map((b) => b.id),
      beacons: members,
    });
  }
  return out;
}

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

  // ---------- Active beacon guide: in-world beam + delivery ring ----------
  // Two cheap additive draws (one shader mesh each) that mark the current
  // ACTIVE objective shrine: a soft vertical beam readable from ~150 u and a
  // ground ring at the physical delivery radius. Hidden when no target exists.
  const ringGeo = new THREE.RingGeometry(DELIVER_RADIUS - 1.7, DELIVER_RADIUS, 56);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const guideRing = new THREE.Mesh(ringGeo, ringMat);
  guideRing.name = "beacon-guide-ring";
  guideRing.frustumCulled = false;
  guideRing.visible = false;
  guideRing.renderOrder = 3;
  group.add(guideRing);

  const beamGeo = new THREE.CylinderGeometry(0.5, 1.4, BEAM_HEIGHT, 8, 1, true);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAccent: { value: accent },
      uOrb: { value: orb },
      uFade: { value: 0 },
    },
    vertexShader: `
      varying float vH;
      void main() {
        vH = uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uAccent;
      uniform vec3 uOrb;
      uniform float uFade;
      varying float vH;
      void main() {
        float core = smoothstep(0.0, 0.55, vH) * (1.0 - smoothstep(0.72, 1.0, vH));
        float bands = 0.72 + 0.28 * sin(vH * 26.0 - uTime * 2.2);
        float a = core * bands * uFade;
        vec3 col = mix(uOrb, uAccent, 0.45) * (0.65 + 0.5 * core);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const guideBeam = new THREE.Mesh(beamGeo, beamMat);
  guideBeam.name = "beacon-guide-beam";
  guideBeam.frustumCulled = false;
  guideBeam.visible = false;
  guideBeam.renderOrder = 3;
  group.add(guideBeam);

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

  // ---------- Active beacon registry (single source of truth) ----------
  // Every beacon that has actually been ACTIVE in structures.structures is
  // remembered here (id -> { id, name, x, y, z }). Chapters are derived from
  // this registry, never from a mathematical beacon index, so a shrine that a
  // de-overlap pass removed can never hang a chapter. The registry is only
  // used for ordering/completion; live targets always come from the current
  // active list (plus structures.ahead() for anchors beyond the stream radius).
  const beaconRegistry = new Map();
  const chapterScratch = [];
  let guideTarget = null;        // { id, x, y, z, ... } shown by beam + ring
  let guideTick = 0;
  let sheltered = false;
  let lastGustCycleSeen = -1;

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
  let pendingShrine = null; // pinged: deliver once lights are aboard AND close

  // ---------- Bloom-run state (LD-031) ----------
  const chapterAwarded = new Set(); // chapter keys paid out this session
  let currentChapter = 0;
  let currentChapterInfo = null;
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
  let lastShipX = world.canyonCenter(0);
  let lastShipY = 5;
  let lastShipZ = 0;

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

  // Called by the app whenever a drifting light is collected. Returns the
  // streak state so the app can pitch its chime and FX, and queues a
  // "collect" event for the audio director.
  function addLight(x, y, z) {
    carried += 1;
    combo = comboTimer > 0 ? combo + 1 : 1;
    comboTimer = COMBO_WINDOW;
    const info = { combo, mult: comboMult(), carried, comboWindow: COMBO_WINDOW };
    events.push({
      kind: "collect",
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
      z: Number.isFinite(z) ? z : 0,
      combo,
      mult: info.mult,
      carried,
      bloom: false,
    });
    if (combo === 4 || combo === 7 || combo === 10) {
      showToast("Streak \u00d7" + comboMult(), combo + " lights chained");
    }
    updateLightHud();
    return info;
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
    const carriedBefore = carried;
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
      carried: carriedBefore,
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
      syncBeacons();
      maybeChapterPayout(shrine);
    }
    guideTick = 0;
    refreshCurrentChapter(lastShipX, lastShipZ);
    updateQuestHud();
    updateStormHud();
  }

  // structures.js pings once when a shrine first comes in range. A ping only
  // QUEUES the shrine; lights actually leave the hull in update() when the
  // ship is physically inside DELIVER_RADIUS (no more 42 u drive-by).
  function onShrinePing(p) {
    if (!p || p.type !== "beacon" || p.id == null) return;
    if (litShrines.has(p.id)) return;
    const dx = (Number(p.x) || 0) - lastShipX;
    const dz = (Number(p.z) || 0) - lastShipZ;
    const d = Math.hypot(dx, dz);
    if (carried > 0 && d <= DELIVER_RADIUS) {
      pendingShrine = null;
      deliverShrine(p);
    } else {
      // Remember the shrine; deliver as soon as the ship is close with lights
      // aboard (or if the ping itself landed inside the delivery ring).
      pendingShrine = p;
      if (carried <= 0 && d <= DELIVER_RADIUS + 6 && nowMs() - lastDeliveryAt > 4000) {
        showToast(p.name || "Beacon Shrine", "bring lights here");
      }
    }
  }

  // ---------- Active beacons: registry, live targets, chapters ----------
  function syncBeacons() {
    const list = getStructures() || [];
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s || s.type !== "beacon" || s.id == null || s.active === false) continue;
      const prev = beaconRegistry.get(s.id);
      if (prev) {
        prev.x = s.x; prev.y = s.y; prev.z = s.z;
        if (s.name) prev.name = s.name;
      } else {
        beaconRegistry.set(s.id, {
          id: s.id,
          name: s.name || "Beacon Shrine",
          x: s.x,
          y: typeof s.y === "number" ? s.y : 0,
          z: s.z,
        });
      }
    }
  }

  // Active (live) beacon descriptors, sorted by route order (z descending).
  function activeBeacons() {
    const out = [];
    const list = getStructures() || [];
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s && s.type === "beacon" && s.id != null && s.active !== false) out.push(s);
    }
    out.sort((a, b) => (b.z - a.z) || (String(a.id) < String(b.id) ? -1 : 1));
    return out;
  }

  // The single objective target shared by onboarding, the light HUD and the
  // in-world beam: an ACTIVE, unlit beacon. Never a de-overlapped phantom:
  // a candidate is only taken from structures.ahead() while it is still
  // beyond the active streaming radius (where nothing could be evicted yet),
  // and dropped the moment it should have streamed in but did not.
  function nextBeacon(sx, sz) {
    const px = Number.isFinite(sx) ? sx : 0;
    const pz = Number.isFinite(sz) ? sz : 0;
    const live = activeBeacons();
    let ahead = null, aheadD = Infinity;
    let justBehind = null, justBehindD = Infinity;
    let any = null, anyD = Infinity;
    for (let i = 0; i < live.length; i++) {
      const b = live[i];
      if (litShrines.has(b.id)) continue;
      const d = Math.hypot(b.x - px, b.z - pz);
      if (b.z < pz - 6) {
        if (d < aheadD) { aheadD = d; ahead = b; }
      } else if (b.z - pz <= 45) {
        if (d < justBehindD) { justBehindD = d; justBehind = b; }
      }
      if (d < anyD) { anyD = d; any = b; }
    }
    if (ahead) {
      return { id: ahead.id, name: ahead.name || "Beacon Shrine", x: ahead.x, y: ahead.y, z: ahead.z, distance: aheadD, ahead: true, active: true };
    }
    if (justBehind) {
      return { id: justBehind.id, name: justBehind.name || "Beacon Shrine", x: justBehind.x, y: justBehind.y, z: justBehind.z, distance: justBehindD, ahead: false, active: true };
    }
    const api = getStructuresApi();
    if (api && typeof api.ahead === "function") {
      const a = api.ahead("beacon", px, pz, 20);
      if (a && a.id != null && !litShrines.has(a.id)) {
        const d = Math.hypot(a.x - px, a.z - pz);
        // Beyond the stream window the anchor is guaranteed real; inside it,
        // only trust what is actually active (seen above).
        if (d > ACTIVE_STREAM_RADIUS) {
          return { id: a.id, name: a.name || "Beacon Shrine", x: a.x, y: a.y, z: a.z, distance: d, ahead: true, active: false, speculative: true };
        }
      }
    }
    if (any) {
      return { id: any.id, name: any.name || "Beacon Shrine", x: any.x, y: any.y, z: any.z, distance: anyD, ahead: false, active: true };
    }
    return null;
  }

  // All known active beacons grouped into chapters of three (route order).
  function chapterGroups() {
    syncBeacons();
    return buildChapterGroups(Array.from(beaconRegistry.values()), CHAPTER_SCAN_Z, CHAPTER_SHRINES, chapterScratch).slice();
  }

  function groupOfBeacon(id, groups) {
    const list = groups || chapterGroups();
    for (let i = 0; i < list.length; i++) {
      if (list[i].ids.indexOf(id) !== -1) return list[i];
    }
    return null;
  }

  function groupProgress(group) {
    if (!group) return 0;
    let n = 0;
    for (let i = 0; i < group.ids.length; i++) if (litShrines.has(group.ids[i])) n++;
    return n;
  }

  // Which chapter the HUD is showing, plus its target and progress.
  function computeChapterState(sx, sz) {
    const groups = chapterGroups();
    if (!groups.length) {
      const target = nextBeacon(sx, sz);
      return { index: 0, key: null, group: null, progress: 0, total: CHAPTER_SHRINES, target, complete: false, awarded: false, groups: 0 };
    }
    const target = nextBeacon(sx, sz);
    let group = null;
    // A chapter that is partly lit stays in focus until it is finished.
    for (let i = 0; i < groups.length; i++) {
      const p = groupProgress(groups[i]);
      if (p > 0 && p < CHAPTER_SHRINES && !chapterAwarded.has(groups[i].key)) { group = groups[i]; break; }
    }
    if (!group && target) {
      const g = groupOfBeacon(target.id, groups);
      if (g && (!chapterAwarded.has(g.key) || groupProgress(g) < CHAPTER_SHRINES)) group = g;
    }
    if (!group) {
      for (let i = 0; i < groups.length; i++) {
        if (groupProgress(groups[i]) < CHAPTER_SHRINES || !chapterAwarded.has(groups[i].key)) { group = groups[i]; break; }
      }
    }
    if (!group) group = groups[groups.length - 1];
    const progress = Math.min(groupProgress(group), CHAPTER_SHRINES);
    return {
      index: group.index,
      key: group.key,
      group,
      progress,
      total: CHAPTER_SHRINES,
      target,
      complete: progress >= CHAPTER_SHRINES,
      awarded: chapterAwarded.has(group.key),
      groups: groups.length,
    };
  }

  function refreshCurrentChapter(sx, sz) {
    currentChapterInfo = computeChapterState(sx, sz);
    currentChapter = currentChapterInfo.index;
    return currentChapterInfo;
  }

  function isShelteredAt(sx, sz) {
    const live = activeBeacons();
    for (let i = 0; i < live.length; i++) {
      const dx = live[i].x - sx, dz = live[i].z - sz;
      if (dx * dx + dz * dz <= SHELTER_RADIUS * SHELTER_RADIUS) return true;
    }
    const api = getStructuresApi();
    if (api && typeof api.nearest === "function") {
      const near = api.nearest(sx, sz, "beacon");
      if (near && near.distance <= SHELTER_RADIUS) return true;
    }
    return false;
  }

  // Nearest unlit active shrine inside the physical delivery radius.
  function findDeliveryShrine(sx, sz) {
    let best = null;
    let bestD = DELIVER_RADIUS;
    const live = activeBeacons();
    for (let i = 0; i < live.length; i++) {
      const b = live[i];
      if (litShrines.has(b.id)) continue;
      const d = Math.hypot(b.x - sx, b.z - sz);
      if (d <= bestD) { bestD = d; best = b; }
    }
    if (!best && pendingShrine && !litShrines.has(pendingShrine.id)) {
      const d = Math.hypot((pendingShrine.x || 0) - sx, (pendingShrine.z || 0) - sz);
      if (d <= DELIVER_RADIUS) best = pendingShrine;
    }
    return best;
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
    const info = currentChapterInfo || refreshCurrentChapter(lastShipX, lastShipZ);
    const progress = Math.min(info ? info.progress : 0, CHAPTER_SHRINES);
    const done = progress >= CHAPTER_SHRINES;
    const awarded = !!(info && info.awarded);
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
        ? "Bloomed +" + CHAPTER_PAYOUT + " \u2726 \u00b7 next chapter ahead"
        : "Payout +" + CHAPTER_PAYOUT + " \u2726 \u00b7 season bloom";
    }
    questHudEl.classList.toggle("is-done", done);
  }

  function updateStormHud() {
    const s = stormPhase();
    if (questStormLabelEl) {
      let label;
      if (s.phase === "held") label = "Calm \u00b7 first flight";
      else if (s.phase === "gust") label = "Gust!";
      else if (s.phase === "warn") label = "Gust in " + Math.max(1, Math.ceil(s.toGust)) + "s";
      else label = "Calm \u00b7 gust in " + Math.ceil(s.toGust) + "s";
      if (sheltered && s.phase !== "held") label += " \u00b7 sheltered";
      questStormLabelEl.textContent = label;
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
      questHudEl.classList.toggle("is-sheltered", sheltered);
    }
    if (stormVeilEl) {
      const progress = currentChapterInfo ? currentChapterInfo.progress : 0;
      const gloom = 0.26 * (1 - progress / CHAPTER_SHRINES);
      stormVeilEl.style.setProperty("--gloom", gloom.toFixed(3));
      stormVeilEl.classList.toggle("is-warn", s.phase === "warn");
      stormVeilEl.classList.toggle("is-gust", s.phase === "gust");
    }
  }

  // The gust scatters the carry unless a shrine shelters the ship. LD-041:
  // the opening cycle only scatters a quarter (gustLoss handles the fraction).
  // Always emits a "gust" event (when not sheltered) so the app can drive the
  // weather, camera shove, scatter particles and audio even with zero carry.
  function applyGust(sx, sy, sz, first = false, cycle = 0) {
    const safe = isShelteredAt(sx, sz);
    let lost = 0;
    if (carried > 0) {
      if (safe) {
        showToast("Sheltered", "the shrine holds the gust");
      } else {
        lost = gustLoss(carried, first);
        carried = Math.max(0, carried - lost);
        combo = 0;
        comboTimer = 0;
        showToast("Storm gust", "-" + lost + " light" + (lost === 1 ? "" : "s") + " scattered");
        updateLightHud();
      }
    }
    if (!safe) {
      events.push({
        kind: "gust",
        lost,
        carried: carried + lost,
        cycle,
        first: !!first,
        x: sx, y: sy, z: sz,
        bloom: false,
      });
    }
    updateQuestHud();
    updateStormHud();
    return lost;
  }

  // A chapter pays out once per session when its third active shrine is lit.
  // The chapter is identified by its active beacon group, never by a raw
  // beacon index, so a missing/culled anchor can never stall progression.
  function maybeChapterPayout(shrine) {
    const groups = chapterGroups();
    const group = groupOfBeacon(shrine && shrine.id, groups);
    if (!group || group.ids.length < CHAPTER_SHRINES) return false;
    if (groupProgress(group) < CHAPTER_SHRINES) return false;
    if (chapterAwarded.has(group.key)) return false;
    chapterAwarded.add(group.key);
    questBloom += 1;
    questPayout += CHAPTER_PAYOUT;
    questFlash = 4.0;
    if (questHudEl) questHudEl.classList.add("is-bloom");
    events.push({
      kind: "payout",
      id: shrine.id,
      chapter: group.index,
      chapterKey: group.key,
      chapterCount: CHAPTER_SHRINES,
      name: "Chapter bloomed",
      lights: CHAPTER_PAYOUT,
      x: shrine.x,
      y: (typeof shrine.y === "number" ? shrine.y : 0) + 11,
      z: shrine.z,
      bloom: true,
    });
    showToast("Chapter bloomed", "+" + CHAPTER_PAYOUT + " lights \u00b7 next chapter ahead");
    refreshCurrentChapter(lastShipX, lastShipZ);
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

    lastShipX = sx;
    lastShipY = typeof shipY === "number" ? shipY : 5;
    lastShipZ = sz;
    syncBeacons();

    // Shrine ping events from structures.js queue the delivery loop.
    const api = getStructuresApi();
    if (api && started) {
      if (typeof api.drainEvents === "function") {
        const pings = api.drainEvents();
        for (let i = 0; i < pings.length; i++) onShrinePing(pings[i]);
      }
    }

    // Physical delivery: lights only leave the hull inside DELIVER_RADIUS of
    // an ACTIVE, unlit shrine. Flying past far away no longer triggers it.
    if (started && carried > 0) {
      const shrine = findDeliveryShrine(sx, sz);
      if (shrine) deliverShrine(shrine);
    }

    // Forget a queued shrine once it is lit or left far behind.
    if (pendingShrine) {
      if (litShrines.has(pendingShrine.id)) {
        pendingShrine = null;
      } else {
        const pd2 = Math.hypot((pendingShrine.x || 0) - sx, (pendingShrine.z || 0) - sz);
        if (pd2 > DELIVER_PENDING_RADIUS) pendingShrine = null;
      }
    }

    // LD-031 storm cycle: warning -> gust -> clear transitions also emit
    // events so the app can drive weather, audio, camera shove and FX.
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
        sheltered = isShelteredAt(sx, sz);
        applyGust(sx, shipY, sz, !!storm.first, storm.cycle);
      }
      if (storm.phase !== lastStormPhase) {
        const prev = lastStormPhase;
        lastStormPhase = storm.phase;
        if (storm.phase === "warn") {
          events.push({
            kind: "storm-warn",
            cycle: storm.cycle,
            first: !!storm.first,
            toGust: storm.toGust,
            x: sx, y: lastShipY, z: sz,
            bloom: false,
          });
        } else if (storm.phase === "calm" && prev === "gust") {
          events.push({
            kind: "storm-clear",
            cycle: storm.cycle,
            x: sx, y: lastShipY, z: sz,
            bloom: false,
          });
        }
        updateStormHud();
      }
      questTick -= dt;
      if (questTick <= 0) {
        questTick = QUEST_TICK;
        sheltered = isShelteredAt(sx, sz);
        refreshCurrentChapter(sx, sz);
        guideTarget = currentChapterInfo.target;
        if (!guideTarget && currentChapterInfo.group) {
          for (let i = 0; i < currentChapterInfo.group.ids.length; i++) {
            const id = currentChapterInfo.group.ids[i];
            if (litShrines.has(id)) continue;
            const b = beaconRegistry.get(id);
            if (b) { guideTarget = { ...b, distance: Math.hypot(b.x - sx, b.z - sz) }; break; }
          }
        }
        updateQuestHud();
        updateStormHud();
      }
      if (questFlash > 0) {
        questFlash = Math.max(0, questFlash - dt);
        if (questFlash === 0 && questHudEl) questHudEl.classList.remove("is-bloom");
      }
    }

    // In-world beacon guide: pulsing beam + delivery ring on the objective.
    beamMat.uniforms.uTime.value = t;
    if (guideTarget) {
      const gy = typeof guideTarget.y === "number" ? guideTarget.y : 0;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
      guideRing.position.set(guideTarget.x, gy + 0.55, guideTarget.z);
      guideRing.scale.setScalar(1 + 0.03 * Math.sin(t * 2.2));
      guideRing.visible = true;
      ringMat.opacity = 0.2 + 0.12 * pulse;
      guideBeam.position.set(guideTarget.x, gy + 8.5 + BEAM_HEIGHT * 0.5, guideTarget.z);
      guideBeam.visible = true;
      beamMat.uniforms.uFade.value = 0.42 + 0.2 * pulse;
    } else {
      guideRing.visible = false;
      guideBeam.visible = false;
    }

    hintTimer -= dt;
    if (hintTimer <= 0) {
      hintTimer = 0.3;
      if (carried > 0) {
        const tgt = nextBeacon(sx, sz);
        setHint(tgt ? "shrine " + Math.round(tgt.distance) : "seek a beacon shrine");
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
    sheltered = false;
    guideTarget = null;
    guideRing.visible = false;
    guideBeam.visible = false;
    lastShipX = world.canyonCenter(0);
    lastShipY = 5;
    lastShipZ = 0;
    refreshCurrentChapter(lastShipX, lastShipZ);
    if (questHudEl) questHudEl.classList.remove("is-bloom", "is-gust", "is-sheltered");
    updateLightHud();
    updateQuestHud();
    updateStormHud();
  }

  function stats() {
    const storm = stormPhase();
    const info = currentChapterInfo || refreshCurrentChapter(lastShipX, lastShipZ);
    const chapter = info ? info.index : 0;
    const target = info ? info.target : null;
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
      drawCalls: 4,
      accent: accent && typeof accent.getHexString === "function" ? accent.getHexString() : null,
      beacons: beaconRegistry.size,
      sheltered,
      guide: target ? { id: target.id, x: target.x, y: target.y, z: target.z, distance: Math.round(target.distance * 10) / 10, active: !!target.active } : null,
      quest: {
        chapter,
        chapterKey: info ? info.key : null,
        progress: info ? info.progress : 0,
        target: CHAPTER_SHRINES,
        complete: !!(info && info.complete),
        awarded: !!(info && info.awarded),
        groups: info && typeof info.groups === "number" ? info.groups : 0,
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
  refreshCurrentChapter(world.canyonCenter(0), 0);

  return {
    group, update, setPixelRatio, has, drainEvents, addLight, reset, resetProgress, stats,
    nextBeacon, activeBeacons, chapterGroups,
  };
}

export default createGameplay;
