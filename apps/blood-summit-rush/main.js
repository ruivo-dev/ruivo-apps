// BLOOD // SUMMIT RUSH — v2 host/renderer.
// All gameplay lives in game.wasm (src/main.blood): flight model, terrain,
// rings, obstacles, hazards, rivals, avalanche, scoring, race and sector logic.
// This file owns only UI metadata, input capture, persistence, audio, projection
// and a dependency-free WebGL2 renderer (procedural terrain, instanced pines,
// theme-driven sky, batched landmark/obstacle geometry and one dynamic FX batch).

// ============================================================================ utils
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const fmt1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toFixed(1);
const fmtTime = (sec) => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const signed = (v, digits = 2) => `${v <= 0 ? "−" : "+"}${Math.abs(v).toFixed(digits)}`;
const ordinal = (n) => {
  const v = Math.round(Number(n) || 0);
  const s = ["th", "st", "nd", "rd"], m = v % 100;
  return `${v}${s[(m - 20) % 10] || s[m] || s[0]}`;
};
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(a, b) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const col4 = (c, a) => [c[0], c[1], c[2], a];

// ============================================================================ host metadata (UI only)
// Course geometry, rings, obstacles, hazards, secrets, landmark transforms and
// physics are ALL read from Blood (world_data / out). Only labels, colours and
// presentation copy live here.
const MAPS = [
  {
    id: 0, name: "The Peak", tagline: "First light on the summit run.", hazard: "Warm thermals",
    landmark: "Mirror Tarn", landmarkKind: "tarn", difficulty: 1, theme: "alpine", themeId: 0,
    accent: "#ffb15c", finishZ: -8600, len: 8600, hazardLabel: "Thermals",
  },
  {
    id: 1, name: "Needle Ridge", tagline: "A narrower valley and a shorter fuse.", hazard: "Ridge shear",
    landmark: "The Needle Gate", landmarkKind: "arch", difficulty: 2, theme: "alpine", themeId: 0,
    accent: "#8fd3ff", finishZ: -7900, len: 7900, hazardLabel: "Shear",
  },
  {
    id: 2, name: "Hollow Giant", tagline: "Deep stone, hungrier trees.", hazard: "Cold sinks",
    landmark: "The Hanging Giant", landmarkKind: "glacierTongue", difficulty: 3, theme: "alpine", themeId: 0,
    accent: "#a6d39a", finishZ: -7200, len: 7200, hazardLabel: "Cold sinks",
  },
  {
    id: 3, name: "Redhorn", tagline: "Iron stone, thin air, no favours.", hazard: "Rockfall lanes",
    landmark: "The Red Obelisk", landmarkKind: "monolith", difficulty: 4, theme: "alpine", themeId: 0,
    accent: "#ff7a59", finishZ: -6600, len: 6600, hazardLabel: "Rockfall",
  },
  {
    id: 4, name: "Gale Pass", tagline: "The mountain throws the punch.", hazard: "Gust corridors",
    landmark: "The Weeping Wall", landmarkKind: "iceCascade", difficulty: 5, theme: "alpine", themeId: 0,
    accent: "#9fe8ff", finishZ: -6000, len: 6000, hazardLabel: "Gusts",
  },
  {
    id: 5, name: "Glassfall", tagline: "Downtown at dusk. Mind the towers.", hazard: "Canyon gusts + tower draft",
    landmark: "The Glass Crown", landmarkKind: "glassCrown", difficulty: 2, theme: "city", themeId: 1,
    accent: "#ff7ad9", finishZ: -6800, len: 6800, hazardLabel: "Draft + gusts",
  },
  {
    id: 6, name: "Glacier Bores", tagline: "Inside the blue. Frozen falls and glass teeth.", hazard: "Breakaway icefalls",
    landmark: "The Blue Bore", landmarkKind: "iceBore", difficulty: 3, theme: "glacier", themeId: 2,
    accent: "#78efff", finishZ: -7800, len: 7800, hazardLabel: "Icefalls",
  },
];

const MODES = {
  1: { id: 1, label: "Descent", launch: "LAUNCH", glyph: "↟", desc: "Full descent: rings, tricks, avalanche set piece and a personal-best ghost split. Finish the line for a medal." },
  2: { id: 2, label: "Survival", launch: "SURVIVE", glyph: "≋", desc: "The avalanche is already on your tail. Stay fast, ride the edge and survive as far as you can." },
  3: { id: 3, label: "Race", launch: "RACE", glyph: "⚑", desc: "Six racers on the grid. Beat the pack to the valley floor for the podium, live standings and sector splits." },
  4: { id: 4, label: "Zen", launch: "CRUISE", glyph: "◎", desc: "Practice mode: no crashes, no avalanche, no records or rewards. Just the mountain." },
};
const MODE_LABEL = { 0: "MENU", 1: "DESCENT", 2: "SURVIVAL", 3: "RACE", 4: "ZEN", 5: "CRASH", 6: "FINISH" };

const RIVALS = [
  { name: "KESTREL", color: [1.0, 0.72, 0.36] },
  { name: "MISTRAL", color: [0.45, 0.86, 1.0] },
  { name: "ONYX", color: [0.82, 0.7, 1.0] },
  { name: "HALO", color: [0.55, 1.0, 0.78] },
  { name: "RIVET", color: [1.0, 0.46, 0.62] },
];

const COL = {
  normal: [1.0, 0.62, 0.26], risky: [1.0, 0.24, 0.2], boost: [0.24, 0.86, 1.0], landmark: [1.0, 0.36, 0.92],
  rotor: [1.0, 0.24, 0.56], thermal: [1.0, 0.55, 0.22], sink: [0.35, 0.75, 1.0],
  shear: [1.0, 0.66, 0.32], gust: [0.78, 0.93, 1.0], canyon: [1.0, 0.46, 0.86], rockfall: [1.0, 0.55, 0.3], icefall: [0.55, 0.9, 1.0],
  ice: [0.55, 0.88, 1.0], white: [1.0, 0.97, 0.92], amber: [1.0, 0.75, 0.4], orange: [1.0, 0.45, 0.18],
  cyan: [0.35, 0.86, 1.0], mint: [0.45, 1.0, 0.78], magenta: [1.0, 0.35, 0.85], red: [1.0, 0.2, 0.18], gold: [1.0, 0.82, 0.45],
};

// ============================================================================ WASM core
const STATE_FLOATS = 192;
const OUT_FLOATS = 768;
// Non-overlapping Blood v2 snapshot / world layout (header 0..63 + entities).
const OUT_RINGS = 64, OUT_OBS = 256, OUT_RIVALS = 576, OUT_HAZARDS = 616, OUT_SECRETS = 676, OUT_LANDMARK = 692;
const core = { exports: null, memory: null, statePtr: 0, outPtr: 0, outF32: null, ready: false, bytes: 0, abi: "slice-v2" };
let simUsEma = 18;

function getOut() {
  if (!core.outF32 || core.outF32.buffer !== core.memory.buffer) {
    core.outF32 = new Float32Array(core.memory.buffer, core.outPtr, OUT_FLOATS);
  }
  return core.outF32;
}
function wasmReset(mapId, mode, seed, targetTime, windMod, tailwind, riskyMult) {
  const e = core.exports;
  const len = BigInt(STATE_FLOATS);
  if (e.reset.length >= 10) e.reset(core.statePtr, STATE_FLOATS, len, mapId >>> 0, mode >>> 0, seed >>> 0, +targetTime, +windMod, +tailwind, +riskyMult);
  else if (e.reset.length >= 9) e.reset(core.statePtr, STATE_FLOATS, mapId >>> 0, mode >>> 0, seed >>> 0, +targetTime, +windMod, +tailwind, +riskyMult);
  else e.reset(core.statePtr, STATE_FLOATS);
}
function wasmToMenu(mapId, t) {
  const e = core.exports;
  if (e.to_menu.length >= 5) e.to_menu(core.statePtr, STATE_FLOATS, BigInt(STATE_FLOATS), mapId >>> 0, +t);
  else if (e.to_menu.length >= 4) e.to_menu(core.statePtr, STATE_FLOATS, mapId >>> 0, +t);
  else e.to_menu(core.statePtr, STATE_FLOATS);
}
function wasmTick(input, ax, ay, dt) {
  const e = core.exports;
  const len = BigInt(STATE_FLOATS);
  let bits;
  if (e.tick.length >= 10) bits = e.tick(core.statePtr, STATE_FLOATS, len, input >>> 0, +ax, +ay, +dt, core.outPtr, OUT_FLOATS, BigInt(OUT_FLOATS));
  else bits = e.tick(core.statePtr, STATE_FLOATS, input >>> 0, +ax, +ay, +dt, core.outPtr, OUT_FLOATS);
  return bits >>> 0;
}
function wasmWorldData(mapId) {
  const e = core.exports;
  const n = e.world_data.length >= 4
    ? e.world_data(mapId >>> 0, core.outPtr, OUT_FLOATS, BigInt(OUT_FLOATS))
    : e.world_data(mapId >>> 0, core.outPtr, OUT_FLOATS);
  return n >>> 0;
}
const wasmHeight = (mapId, x, z) => core.exports.world_height(mapId, x, z);
const wasmCenter = (mapId, z) => core.exports.center_x(mapId, z);

async function loadCore() {
  setBoot(12, "Fetching game.wasm…");
  const resp = await fetch("game.wasm", { cache: "no-store" });
  if (!resp.ok) throw new Error(`game.wasm HTTP ${resp.status}`);
  const bytes = await resp.arrayBuffer();
  core.bytes = bytes.byteLength;
  setBoot(24, `Instantiating ${Math.max(1, Math.round(bytes.byteLength / 1024))} KB Blood core…`);
  const { instance, module } = await WebAssembly.instantiate(bytes, {});
  const imports = WebAssembly.Module.imports(module);
  if (imports.length) throw new Error("Unexpected wasm imports: " + imports.map((i) => i.module + "." + i.name).join(", "));
  const e = instance.exports;
  const required = ["reset", "to_menu", "tick", "world_data", "world_height", "center_x", "blood_alloc", "memory"];
  const missing = required.filter((k) => !(k in e));
  if (missing.length) throw new Error("game.wasm is missing Blood v2 exports: " + missing.join(", "));
  e.__wasm_call_ctors?.();
  core.exports = e;
  core.memory = e.memory;
  core.statePtr = e.blood_alloc(STATE_FLOATS * 4, 16) >>> 0;
  core.outPtr = e.blood_alloc(OUT_FLOATS * 4, 16) >>> 0;
  if (!core.statePtr || !core.outPtr) throw new Error("Blood allocator failed");
  core.outF32 = new Float32Array(e.memory.buffer, core.outPtr, OUT_FLOATS);
  core.ready = true;
  setBoot(36, `Blood core ready · exports: /*${e.tick.length > 8 ? "v2" : "v1"}*/`);
}

function readOut() {
  const o = getOut();
  return {
    mode: Math.round(o[0]), x: o[1], y: o[2], z: o[3], yaw: o[4], pitch: o[5], roll: o[6], speed: o[7],
    alt: o[8], surge: o[9], surgeT: o[10], score: o[11], dist: o[12], rings: Math.round(o[13]),
    chain: Math.round(o[14]), ringLine: Math.round(o[15]), time: o[16], boostT: o[17],
    trickType: Math.round(o[18]), trickAngle: o[19], recover: o[20], prox: o[21], eventValue: o[22],
    crashKind: Math.round(o[23]), trickActive: o[24] > 0.5, trickTime: o[25], trickDir: o[26],
    trickChain: Math.round(o[27]), trickFlash: o[28], ringNext: Math.round(o[29]),
    riskyCount: Math.round(o[30]), landmarkCount: Math.round(o[31]), avGap: o[32], avActive: o[33] > 0.5,
    avRide: o[34], avJustStarted: o[35] > 0.5, avSpeed: o[36], racePos: Math.round(o[37]),
    raceTotal: Math.round(o[38]) || 6, raceTarget: o[39], racePassed: Math.round(o[40]),
    sectorNext: Math.round(o[41]), lastSectorTime: o[42], lastSectorSplit: o[43],
    lowLineTime: o[44], rideTime: o[45], lowTricks: Math.round(o[46]), bestTrick: o[47],
    secrets: Math.round(o[48]), ghostTarget: o[49], mapId: Math.round(o[50]), modWind: o[51],
    tailwind: o[52], riskyMult: o[53], ghostDelta: o[54], eventBits: Math.round(o[55]),
    outran: o[56] > 0.5, sectorTimes: [o[57], o[58], o[59]], sectorSplits: [o[60], o[61], o[62]],
    finishTime: o[63],
  };
}

// ============================================================================ persistence / challenges
const SAVE_KEY = "blood-summit-rush-v2";
const SETTINGS_DEFAULTS = { sens: 1, invertPitch: false, fov: 0, dist: 1, shake: 1, volume: 0.8, reducedMotion: null };
const PREFERS_REDUCE = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

function emptyMapRec() {
  return { score: 0, dist: 0, runs: 0, rings: 0, finished: false, ghostTime: 0, bestTrick: 0, secrets: 0, landmarks: 0, raceRuns: 0, raceWins: 0, bestPlace: 0, medal: "" };
}
function defaultSave() {
  return {
    version: 2, best: { score: 0, dist: 0, runs: 0, rings: 0 }, maps: {},
    settings: { ...SETTINGS_DEFAULTS }, selectedMap: 0, mode: 1, muted: false,
    daily: { date: null, best: 0, history: [] }, weekly: { date: null, best: 0, history: [] },
  };
}
function sanitizeSettings(raw) {
  const out = { ...SETTINGS_DEFAULTS };
  if (!raw || typeof raw !== "object") return out;
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  out.sens = clamp(num(raw.sens, 1), 0.5, 1.6);
  out.invertPitch = !!raw.invertPitch;
  out.fov = clamp(num(raw.fov, 0), -8, 10);
  out.dist = clamp(num(raw.dist, 1), 0.75, 1.4);
  out.shake = clamp(num(raw.shake, 1), 0, 1.5);
  out.volume = clamp(num(raw.volume, 0.8), 0, 1);
  out.reducedMotion = raw.reducedMotion == null ? null : !!raw.reducedMotion;
  return out;
}
function loadSave() {
  const base = defaultSave();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (raw && typeof raw === "object") {
      const s = { ...base, ...raw };
      s.best = { ...base.best, ...(raw.best && typeof raw.best === "object" ? raw.best : {}) };
      for (const k of ["score", "dist", "runs", "rings"]) s.best[k] = Math.max(0, Number(s.best[k]) || 0);
      s.maps = {};
      if (raw.maps && typeof raw.maps === "object") {
        for (const k of Object.keys(raw.maps)) {
          const id = Number(k);
          if (!(id >= 0 && id < MAPS.length) || !raw.maps[k] || typeof raw.maps[k] !== "object") continue;
          const rec = { ...emptyMapRec(), ...raw.maps[k] };
          for (const f of ["score", "dist", "runs", "rings", "ghostTime", "bestTrick", "secrets", "landmarks", "raceRuns", "raceWins", "bestPlace"]) rec[f] = Math.max(0, Number(rec[f]) || 0);
          rec.finished = !!rec.finished;
          rec.medal = ["gold", "silver", "bronze"].includes(rec.medal) ? rec.medal : "";
          rec.ghostTime = rec.ghostTime > 0 ? rec.ghostTime : 0;
          s.maps[id] = rec;
        }
      }
      s.settings = sanitizeSettings(raw.settings);
      s.selectedMap = clamp(Math.round(Number(raw.selectedMap) || 0), 0, MAPS.length - 1);
      s.mode = clamp(Math.round(Number(raw.mode) || 1), 1, 4);
      s.muted = !!raw.muted;
      for (const key of ["daily", "weekly"]) {
        const c = raw[key] && typeof raw[key] === "object" ? raw[key] : {};
        s[key] = { date: typeof c.date === "string" ? c.date : null, best: Math.max(0, Number(c.best) || 0), history: Array.isArray(c.history) ? c.history.filter((h) => h && typeof h.date === "string").slice(-14) : [] };
      }
      return s;
    }
    // one-time migration of the v1 single-course best.
    const old = JSON.parse(localStorage.getItem("blood-summit-rush-best") || "null");
    if (old && typeof old === "object") {
      const score = Math.max(0, Number(old.score) || 0), dist = Math.max(0, Number(old.dist) || 0), runs = Math.max(0, Number(old.runs) || 0);
      base.best = { score, dist, runs, rings: Math.max(0, Number(old.rings) || 0) };
      if (runs) base.maps[0] = { ...emptyMapRec(), score, dist, runs, rings: base.best.rings };
    }
  } catch { /* corrupt or unavailable storage: play with in-memory defaults */ }
  return base;
}
let save = loadSave();
let settings = save.settings;
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* storage unavailable */ } }
function getMapRec(id) { return save.maps[id] || emptyMapRec(); }
const MEDAL_RANK = { "": 0, bronze: 1, silver: 2, gold: 3 };
function bestMedal(a, b) { return MEDAL_RANK[b] > MEDAL_RANK[a] ? b : a; }
function isReducedMotion() { return settings.reducedMotion == null ? PREFERS_REDUCE : !!settings.reducedMotion; }

// Deterministic daily / weekly challenges: one mountain, fixed seed and a
// rotating modifier per date period. The three modifier values go straight
// into Blood's reset(..., wind_mod, tailwind, risky_mult).
const MODIFIERS = [
  { id: "clear", name: "Clear skies", short: "×0.6 wind", desc: "Gentle crosswinds (×0.6).", windMod: 0.6, tailwind: 0, riskyMult: 1 },
  { id: "gale", name: "Gale warning", short: "×1.6 wind", desc: "Strong crosswinds (×1.6) — hold your line.", windMod: 1.6, tailwind: 0, riskyMult: 1 },
  { id: "tailwind", name: "Tailwind", short: "+3.2 tailwind", desc: "A steady tailwind pushes your speed.", windMod: 1, tailwind: 3.2, riskyMult: 1 },
  { id: "redalert", name: "Red alert", short: "risky gates ×2", desc: "Risky red gates pay double.", windMod: 1, tailwind: 0, riskyMult: 2 },
];
function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
function modifierFor(key) { return MODIFIERS[hashStr(`mod-${key}`) % MODIFIERS.length]; }
function dailyEntry(dateKey = todayKey()) {
  const h = hashStr(`summit-rush-${dateKey}`);
  return { kind: "daily", date: dateKey, mapId: h % MAPS.length, seed: 1000 + (h % 90000), modifier: modifierFor(dateKey) };
}
function weeklyEntry(d = new Date()) {
  const key = weekKey(d);
  const h = hashStr(`summit-rush-week-${key}`);
  return { kind: "weekly", date: key, key, mapId: h % MAPS.length, seed: 2000 + (h % 80000), modifier: modifierFor(key) };
}
function medalTargets(map) {
  const len = Math.max(1200, 260 - map.finishZ);
  const ringMax = Math.round(len / 330) * 250;
  return {
    bronze: Math.round(len * 0.35 + ringMax * 0.25),
    silver: Math.round(len * 0.6 + ringMax * 0.5),
    gold: Math.round(len * 0.85 + ringMax * 0.8),
  };
}
function medalFor(map, score) {
  const t = medalTargets(map);
  if (score >= t.gold) return "gold";
  if (score >= t.silver) return "silver";
  if (score >= t.bronze) return "bronze";
  return null;
}

// ============================================================================ WebGL2 setup
let gl = null;
let G = null;
const NOISE_GLSL = `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}`;
const THEME_GLSL = `
float nightAmt(float p) { return smoothstep(0.06, 0.68, p); }
vec3 zenithCol(int th, float n) {
  if (th == 1) return mix(vec3(0.10, 0.075, 0.25), vec3(0.012, 0.014, 0.065), n);
  if (th == 2) return mix(vec3(0.035, 0.15, 0.33), vec3(0.005, 0.02, 0.085), n);
  return mix(vec3(0.04, 0.065, 0.20), vec3(0.008, 0.014, 0.055), n);
}
vec3 horizonCol(int th, float n) {
  if (th == 1) return mix(vec3(1.0, 0.40, 0.22), vec3(0.20, 0.09, 0.28), n);
  if (th == 2) return mix(vec3(0.42, 0.72, 0.92), vec3(0.06, 0.19, 0.40), n);
  return mix(vec3(0.90, 0.34, 0.16), vec3(0.10, 0.20, 0.40), n);
}
vec3 midCol(int th, float n) {
  if (th == 1) return mix(vec3(0.40, 0.16, 0.36), vec3(0.06, 0.055, 0.17), n);
  if (th == 2) return mix(vec3(0.12, 0.36, 0.58), vec3(0.025, 0.085, 0.22), n);
  return mix(vec3(0.36, 0.16, 0.28), vec3(0.04, 0.065, 0.17), n);
}
vec3 sunCol(int th, float n) {
  if (th == 1) return mix(vec3(1.25, 0.48, 0.26), vec3(0.55, 0.38, 0.88), n);
  if (th == 2) return mix(vec3(0.86, 0.97, 1.15), vec3(0.36, 0.62, 1.1), n);
  return mix(vec3(1.22, 0.80, 0.54), vec3(0.4, 0.56, 1.0), n);
}
vec3 sunDirection(int th) {
  if (th == 1) return normalize(vec3(0.42, 0.13, -0.90));
  if (th == 2) return normalize(vec3(-0.52, 0.20, -0.83));
  return normalize(vec3(-0.40, 0.17, -0.90));
}
vec3 fogCol(int th, float n) {
  if (th == 1) return mix(vec3(0.32, 0.18, 0.28), vec3(0.06, 0.04, 0.14), n);
  if (th == 2) return mix(vec3(0.20, 0.40, 0.58), vec3(0.035, 0.10, 0.25), n);
  return mix(vec3(0.36, 0.26, 0.28), vec3(0.05, 0.085, 0.18), n);
}
vec3 ambCol(int th, float n) {
  if (th == 1) return mix(vec3(0.095, 0.07, 0.13), vec3(0.04, 0.05, 0.12), n);
  if (th == 2) return mix(vec3(0.085, 0.14, 0.21), vec3(0.035, 0.07, 0.16), n);
  return mix(vec3(0.10, 0.13, 0.24), vec3(0.04, 0.065, 0.15), n);
}
vec3 snowCol(int th, float n) {
  if (th == 1) return mix(vec3(0.70, 0.72, 0.86), vec3(0.42, 0.52, 0.84), n);
  if (th == 2) return mix(vec3(0.85, 0.96, 1.0), vec3(0.54, 0.76, 0.98), n);
  return mix(vec3(0.96, 0.92, 0.88), vec3(0.64, 0.76, 0.98), n);
}`;

function compileShader(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    throw new Error("shader compile failed: " + log + "\n" + src.split("\n").map((l, i) => `${i + 1}: ${l}`).join("\n"));
  }
  return sh;
}
function buildProgram(vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("program link failed: " + gl.getProgramInfoLog(p));
  const loc = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, "");
    loc[name] = gl.getUniformLocation(p, info.name);
  }
  return { p, loc };
}

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID & 1) * 4 - 1), float((gl_VertexID & 2) * 2 - 1));
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform mat3 uCam;
uniform float uTanHalf, uAspect, uTime, uProg, uAurora;
uniform int uTheme;
${NOISE_GLSL}
${THEME_GLSL}
void main() {
  vec2 uv = vUv * 2.0 - 1.0; uv.x *= uAspect;
  vec3 rd = normalize(uCam * vec3(uv.x * uTanHalf, uv.y * uTanHalf, 1.0));
  float h = rd.y;
  float n = nightAmt(uProg);
  int th = uTheme;
  vec3 zen = zenithCol(th, n), hor = horizonCol(th, n), mid = midCol(th, n), sunC = sunCol(th, n);
  vec3 sd = sunDirection(th);
  float hh = max(h, 0.0);
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.18, hh));
  col = mix(col, zen, smoothstep(0.10, 0.72, hh));
  col = mix(col, mix(hor * 0.55, fogCol(th, n), 0.5), smoothstep(0.0, -0.25, h));
  col += hor * 0.22 * exp(-abs(h) * 16.0);

  // stars
  float starMask = smoothstep(0.0, 0.24, h) * (0.35 + 0.85 * n);
  if (n > 0.02 && h > 0.0) {
    vec2 sp = rd.xz / (rd.y + 0.35) * 90.0 + vec2(17.0, 5.0);
    vec2 cell = floor(sp); vec2 fp = fract(sp) - 0.5;
    float rnd = hash21(cell);
    vec2 off = (vec2(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5) * 0.62;
    float d = length(fp - off);
    float star = smoothstep(0.11, 0.0, d) * step(0.78, rnd);
    float tw = 0.55 + 0.45 * sin(uTime * (1.4 + rnd * 2.5) + rnd * 40.0);
    col += mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.86, 0.72), fract(rnd * 7.0)) * star * tw * (1.0 + n * 0.8) * starMask;
  }
  // milky band
  if (n > 0.05 && h > 0.03) {
    float band = exp(-pow((dot(normalize(rd.xz), vec2(0.52, 0.85)) + rd.y * 0.4 - 0.22) * 3.4, 2.0));
    col += vec3(0.12, 0.16, 0.30) * band * (0.25 + 0.5 * fbm(rd.xz * 5.0)) * n * 0.55;
  }
  // aurora curtains
  float aMask = smoothstep(0.03, 0.25, h) * (1.0 - smoothstep(0.62, 0.95, h));
  float aStr = n * uAurora;
  if (aStr > 0.01) {
    float wob = sin(rd.x * 5.2 + rd.z * 3.4 + uTime * 0.11) * 1.7 + sin(rd.x * 11.0 - rd.z * 5.0 + uTime * 0.17) * 0.6;
    float ribbon = sin(rd.x * 6.5 + wob + rd.z * 4.5 + uTime * 0.24) * 0.5 + 0.5;
    float curtain = pow(ribbon, 4.0);
    float rays = 0.55 + 0.45 * sin(rd.y * 34.0 + rd.x * 14.0 + uTime * 0.7);
    vec3 ac = mix(vec3(0.15, 1.05, 0.62), vec3(0.34, 0.5, 1.15), sin(rd.x * 3.0 + rd.z * 2.2 + uTime * 0.15) * 0.5 + 0.5);
    if (th == 1) ac = mix(vec3(1.0, 0.32, 0.82), vec3(0.32, 0.55, 1.15), ribbon);
    col += ac * curtain * rays * aMask * aStr * 1.15;
    float rib2 = pow(sin(rd.x * 3.6 - rd.z * 5.2 + wob * 0.7 + uTime * 0.2) * 0.5 + 0.5, 7.0);
    col += mix(vec3(0.2, 0.9, 0.85), vec3(0.45, 0.35, 1.0), 0.5) * rib2 * aMask * aStr * 0.7;
  }
  // sun / moon
  float sdv = max(dot(rd, sd), 0.0);
  float sunVis = 1.0 - n * 0.55;
  col += sunC * pow(sdv, 6.0) * 0.26 * sunVis;
  col += sunC * pow(sdv, 48.0) * 0.55 * sunVis;
  float disc = smoothstep(0.9990, 0.99955, sdv);
  col += mix(sunC * 2.2, vec3(0.85, 0.92, 1.0) * 1.8, n * 0.55) * disc * sunVis;
  // clouds
  if (h > 0.012) {
    vec2 cp = rd.xz / (h + 0.2) * (0.92 + 0.25 * float(th == 0)) + vec2(uTime * 0.006, uTime * 0.0023);
    float f = fbm(cp * 1.25 + vec2(2.3, 7.1));
    float f2 = fbm(cp * 3.4 + vec2(7.0, 1.0));
    float cl = smoothstep(0.52, 0.80, f + (f2 - 0.5) * 0.42);
    cl *= smoothstep(0.02, 0.16, h) * (1.0 - smoothstep(0.58, 0.98, h) * 0.62);
    vec3 ccol = mix(hor * 1.05 + vec3(0.10, 0.04, 0.02), mid * 0.7, clamp(f, 0.0, 1.0));
    ccol = mix(ccol, vec3(0.12, 0.15, 0.26), n * 0.75);
    ccol += sunC * pow(sdv, 4.0) * 0.28 * sunVis;
    if (th == 1) ccol += vec3(0.9, 0.3, 0.65) * 0.22 * (1.0 - smoothstep(0.05, 0.35, h));
    col = mix(col, ccol, cl * 0.62);
  }
  // city horizon neon haze
  if (th == 1) {
    float low = exp(-max(h, 0.0) * 8.0);
    col += vec3(1.0, 0.42, 0.28) * low * 0.10 * (1.0 - n * 0.5) + vec3(0.85, 0.25, 0.85) * low * 0.12 * n;
  }
  outColor = vec4(max(col, 0.0), 1.0);
}`;

const TERRAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uViewProj;
out vec3 vWorld; out vec3 vNormal;
void main() { vWorld = aPos; vNormal = aNormal; gl_Position = uViewProj * vec4(aPos, 1.0); }`;
const TERRAIN_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal;
out vec4 outColor;
uniform vec3 uCamPos;
uniform float uTime, uProg, uAurora;
uniform int uTheme;
${NOISE_GLSL}
${THEME_GLSL}
void main() {
  int th = uTheme; float n = nightAmt(uProg);
  vec3 N = normalize(vNormal); if (!gl_FrontFacing) N = -N;
  vec3 L = sunDirection(th); vec3 sunC = sunCol(th, n); vec3 amb = ambCol(th, n);
  float rel = vWorld.y - (1500.0 + vWorld.z * 0.088);
  float fine = fbm(vWorld.xz * 0.032) * 0.55 + fbm(vWorld.xz * 0.11 + vec2(3.1, 7.7)) * 0.25;
  float fine2 = fbm(vWorld.xz * 0.17 + vec2(9.0, 4.0)) * 0.5 + 0.5;
  float strata = sin(vWorld.y * 0.1 + sin(vWorld.x * 0.017 + vWorld.z * 0.011) * 2.3);
  float n1 = 0.5 + 0.5 * sin(vWorld.x * 0.06 + sin(vWorld.z * 0.045) * 2.1) * sin(vWorld.z * 0.055 + vWorld.y * 0.03);
  vec3 albedo; float snow = 0.0;
  if (th == 0) {
    float snowLine = mix(66.0, 18.0, smoothstep(0.1, 0.85, uProg));
    float hgt = smoothstep(snowLine * 0.12, snowLine * 1.18, rel + (fine - 0.38) * 52.0 + (fine2 - 0.5) * 22.0 + N.y * 12.0);
    float cliffBig = fbm(vWorld.xz * 0.017 + vec2(3.1, 1.7));
    float cliffMid = fbm(vWorld.xz * 0.052 + vec2(9.4, 4.2) + vWorld.y * 0.004);
    float cliffs = smoothstep(0.46, 0.62, cliffBig * 0.62 + cliffMid * 0.42 + (1.0 - hgt) * 0.22 - 0.04);
    snow = clamp(hgt * (1.0 - cliffs * 0.76) * (0.9 + 0.1 * fine2) + smoothstep(0.76, 0.95, N.y) * 0.3, 0.0, 1.0);
    vec3 rockA = mix(vec3(0.022, 0.03, 0.058), vec3(0.014, 0.028, 0.062), n);
    vec3 rockB = mix(vec3(0.27, 0.14, 0.095), vec3(0.10, 0.15, 0.28), n);
    float band = clamp(0.10 + 0.22 * strata + 0.46 * fine + 0.36 * (fine2 - 0.5) + 0.25 * (cliffMid - 0.5), 0.0, 1.0);
    vec3 rock = mix(rockA, rockB, band) * (0.66 + 0.38 * cliffMid + 0.14 * strata);
    albedo = mix(rock, snowCol(th, n), snow);
    float pine = (1.0 - smoothstep(0.0, 68.0, rel)) * (0.4 + 0.6 * n1) * (1.0 - snow * 0.6);
    albedo = mix(albedo, mix(vec3(0.022, 0.055, 0.04), vec3(0.03, 0.06, 0.09), n), pine * 0.7);
  } else if (th == 1) {
    float snowH = smoothstep(22.0, 70.0, rel * 0.55 + (fine - 0.4) * 70.0 + (fine2 - 0.5) * 30.0 + N.y * 30.0);
    float roofs = smoothstep(0.55, 0.78, N.y + (fine2 - 0.5) * 0.3);
    snow = clamp(snowH * 0.55 + roofs * 0.48 + smoothstep(0.82, 0.97, N.y) * 0.3, 0.0, 1.0);
    vec3 asphalt = mix(vec3(0.055, 0.06, 0.08), vec3(0.03, 0.035, 0.06), n);
    vec3 conc = mix(vec3(0.16, 0.15, 0.18), vec3(0.07, 0.075, 0.12), n);
    float blocks = smoothstep(0.2, 0.8, vnoise(vWorld.xz * 0.09 + vec2(1.3, 4.2)));
    vec3 base = mix(asphalt, conc, blocks * 0.75);
    vec2 g = abs(fract(vWorld.xz / 34.0) - 0.5);
    float road = smoothstep(0.46, 0.5, max(g.x, g.y)) * (1.0 - smoothstep(10.0, 60.0, rel));
    float lane = (smoothstep(0.025, 0.0, abs(g.x - 0.5)) + smoothstep(0.025, 0.0, abs(g.y - 0.5))) * (1.0 - smoothstep(4.0, 42.0, rel));
    base = mix(base, vec3(0.025, 0.03, 0.045), road * 0.6);
    base += vec3(1.0, 0.55, 0.25) * lane * 0.22 * (1.0 - n * 0.2) + vec3(0.95, 0.3, 0.85) * lane * 0.18 * n;
    albedo = mix(base, snowCol(th, n) * vec3(0.85, 0.9, 1.0), snow * 0.58);
  } else {
    snow = clamp(smoothstep(14.0, 95.0, rel * 0.45 + (fine - 0.35) * 90.0 + (fine2 - 0.5) * 42.0 + N.y * 38.0) + 0.35 * smoothstep(0.78, 0.96, N.y), 0.0, 1.0);
    vec3 iceA = mix(vec3(0.035, 0.16, 0.28), vec3(0.02, 0.07, 0.18), n);
    vec3 iceB = mix(vec3(0.42, 0.72, 0.9), vec3(0.16, 0.4, 0.7), n);
    float crev = pow(abs(sin(vWorld.x * 0.03 + vWorld.z * 0.022 + sin(vWorld.z * 0.011) * 2.2 + strata * 0.6)), 3.0);
    float band = clamp(0.18 + 0.24 * strata + 0.42 * fine + 0.34 * (fine2 - 0.5), 0.0, 1.0);
    vec3 base = mix(iceA, iceB, band) * (0.72 + 0.3 * fine2);
    base = mix(base, iceA * 0.55, crev * 0.35);
    albedo = mix(base, snowCol(th, n), snow * 0.86);
  }
  float ndl = max(dot(N, L), 0.0); float wrap = dot(N, L) * 0.5 + 0.5;
  vec3 col = albedo * (sunC * (ndl * 0.95 + wrap * wrap * 0.10) * 1.02 + amb * (0.58 + 0.42 * max(N.y, 0.0)));
  vec3 V = normalize(uCamPos - vWorld);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += mix(vec3(0.16, 0.19, 0.36), vec3(0.07, 0.16, 0.34), n) * fres * (0.2 + snow * 0.38);
  vec3 H = normalize(V + L); col += sunC * pow(max(dot(N, H), 0.0), 70.0) * snow * 0.55;
  float wash = n * uAurora * (0.5 + 0.5 * sin(vWorld.x * 0.02 + vWorld.z * 0.013 + uTime * 0.2));
  col += mix(vec3(0.05, 0.22, 0.2), vec3(0.12, 0.08, 0.26), th == 1 ? 1.0 : 0.4) * wash * snow * 0.16;
  float dist = length(uCamPos - vWorld);
  float fog = clamp(1.0 - exp(-dist * 0.00017), 0.0, 0.82);
  fog = max(fog, smoothstep(3200.0, 9000.0, dist) * 0.82);
  col = mix(col, mix(horizonCol(th, n), fogCol(th, n), 0.55), fog);
  outColor = vec4(col, 1.0);
}`;

const TREE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aInstA;
layout(location=3) in vec4 aInstB;
uniform mat4 uViewProj;
uniform float uTime;
out vec3 vWorld; out vec3 vNormal; out float vY; out float vTint; out float vVar;
void main() {
  float h = aInstA.w; float r = aInstB.x; float ph = aInstB.z;
  vec3 p = aPos * vec3(r, h, r);
  float sway = sin(uTime * 1.25 + ph + aInstA.x * 0.02) * 0.05 * aPos.y * h;
  p.x += sway; p.z += cos(uTime * 1.05 + ph) * 0.035 * aPos.y * h;
  vec3 world = aInstA.xyz + p;
  vWorld = world; vNormal = aNormal; vY = aPos.y; vTint = aInstB.y; vVar = aInstB.w;
  gl_Position = uViewProj * vec4(world, 1.0);
}`;
const TREE_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in float vY; in float vTint; in float vVar;
out vec4 outColor;
uniform vec3 uCamPos;
uniform float uTime, uProg, uAurora;
uniform int uTheme;
${THEME_GLSL}
void main() {
  int th = uTheme; float n = nightAmt(uProg);
  vec3 N = normalize(vNormal); if (!gl_FrontFacing) N = -N;
  vec3 L = sunDirection(th); vec3 sc = sunCol(th, n); vec3 amb = ambCol(th, n);
  vec3 pine = th == 1 ? mix(vec3(0.03, 0.06, 0.065), vec3(0.05, 0.075, 0.1), vTint)
            : th == 2 ? mix(vec3(0.04, 0.13, 0.16), vec3(0.12, 0.28, 0.34), vTint)
            : mix(vec3(0.018, 0.055, 0.04), vec3(0.04, 0.09, 0.065), vTint);
  float snowLine = th == 2 ? 0.42 : 0.62;
  float cap = smoothstep(snowLine, 0.98, vY + vTint * 0.1);
  vec3 albedo = mix(pine, snowCol(th, n), cap * (th == 1 ? 0.35 : 0.72));
  if (th == 1) albedo = mix(albedo, vec3(1.0, 0.6, 0.3), smoothstep(0.86, 0.96, vVar) * 0.35);
  float ndl = max(dot(N, L), 0.0); float wrap = dot(N, L) * 0.5 + 0.5;
  vec3 col = albedo * (sc * (ndl * 0.72 + wrap * 0.2) + amb * 1.1);
  float dist = length(uCamPos - vWorld);
  float fog = clamp(1.0 - exp(-dist * 0.00025), 0.0, 0.86);
  col = mix(col, mix(horizonCol(th, n), fogCol(th, n), 0.55), fog);
  outColor = vec4(col, 1.0);
}`;

const PROP_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in vec2 aExtra;
uniform mat4 uViewProj;
out vec3 vWorld; out vec3 vNormal; out vec4 vColor; out vec2 vExtra;
void main() { vWorld = aPos; vNormal = aNormal; vColor = aColor; vExtra = aExtra; gl_Position = uViewProj * vec4(aPos, 1.0); }`;
const PROP_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in vec4 vColor; in vec2 vExtra;
out vec4 outColor;
uniform vec3 uCamPos;
uniform float uTime, uProg, uAurora;
uniform int uTheme;
${NOISE_GLSL}
${THEME_GLSL}
void main() {
  int th = uTheme; float n = nightAmt(uProg);
  vec3 N = normalize(vNormal); if (!gl_FrontFacing) N = -N;
  vec3 L = sunDirection(th); vec3 amb = ambCol(th, n); vec3 V = normalize(uCamPos - vWorld);
  vec3 base = vColor.rgb; float mat = vColor.a;
  float pulse = 0.5 + 0.5 * sin(uTime * 2.2 + vExtra.y * 6.0);
  float ndl = max(dot(N, L), 0.0); float wrap = dot(N, L) * 0.5 + 0.5;
  vec3 col;
  if (mat > 2.5) {
    // city tower facades: lit window grid + dark cladding
    vec3 facade = base;
    vec3 an = abs(N);
    vec2 fc = vec2(vWorld.x, vWorld.z);
    if (an.x > an.z) fc = vec2(vWorld.z, vWorld.y); else if (an.z >= an.x) fc = vec2(vWorld.x, vWorld.y);
    vec3 wc = vec3(0.0);
    if (an.y < 0.6) {
      vec2 cell = vec2(floor(fc.x / 4.6), floor(fc.y / 5.2));
      vec2 f = fract(vec2(fc.x / 4.6, fc.y / 5.2));
      float h = hash21(cell + vec2(vExtra.y * 17.0, 3.7));
      float win = smoothstep(0.12, 0.22, f.x) * smoothstep(0.88, 0.78, f.x) * smoothstep(0.2, 0.3, f.y) * smoothstep(0.84, 0.74, f.y);
      float on = step(0.46, h);
      float flick = 0.75 + 0.25 * sin(uTime * (0.6 + h * 2.0) + h * 31.0);
      vec3 warm = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.84, 0.6), h);
      vec3 cool = mix(vec3(0.25, 0.72, 1.0), vec3(1.0, 0.32, 0.82), fract(h * 13.0));
      wc = (h > 0.78 ? cool : warm) * win * on * flick;
      facade *= 0.82 + 0.18 * step(0.08, f.y);
    }
    col = facade * (amb * 1.3 + sunCol(th, n) * (ndl * 0.55 + 0.2)) + wc * (1.45 + 1.1 * (1.0 - n * 0.55));
  } else if (mat > 3.5) {
    // tarn water: ripples, sky reflection and sun glitter
    vec3 wn = normalize(vec3(sin(vWorld.x * 0.09 + uTime * 0.8 + vWorld.z * 0.05) * 0.18, 1.0, cos(vWorld.z * 0.11 - uTime * 0.6 + vWorld.x * 0.04) * 0.18));
    float fres = pow(1.0 - max(dot(wn, V), 0.0), 2.5);
    float ripple = 0.5 + 0.5 * sin(vWorld.x * 0.22 + vWorld.z * 0.17 + uTime * 1.4 + sin(vWorld.z * 0.06 + uTime * 0.3) * 2.0);
    vec3 skyMix = mix(zenithCol(th, n) * 0.9, horizonCol(th, n) * 1.1, 0.55);
    col = base * (amb * 1.2 + sunCol(th, n) * 0.2);
    col = mix(col, skyMix, clamp(fres * 0.85 + 0.15, 0.0, 1.0));
    col += base * vExtra.x * (0.45 + 0.4 * ripple);
    col += sunCol(th, n) * pow(max(dot(reflect(-L, wn), V), 0.0), 60.0) * 0.9;
  } else if (mat > 1.5) {
    // ice / glass: fresnel, inner glow, sharp sun glint
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.2);
    float spec = pow(max(dot(reflect(-L, N), V), 0.0), 40.0);
    col = base * (amb * 1.6 + sunCol(th, n) * (ndl * 0.6 + wrap * 0.25));
    col += base * vExtra.x * (0.35 + pulse * 0.35);
    col += mix(base, vec3(1.0), 0.55) * fres * 1.15;
    col += sunCol(th, n) * spec * 0.55;
  } else if (mat > 0.5) {
    // emissive strips and beacons
    col = base * (0.82 + vExtra.x * (0.85 + 0.35 * pulse));
    col += base * pow(1.0 - max(dot(N, V), 0.0), 1.5) * vExtra.x * 0.6;
  } else {
    // solid rock, concrete, metal
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col = base * (amb * (1.2 + 0.5 * max(N.y, 0.0)) + sunCol(th, n) * (ndl * 0.95 + wrap * 0.16));
    col += mix(base * 0.5, horizonCol(th, n) * 0.5, 0.55) * rim * 0.55;
    col += sunCol(th, n) * pow(max(dot(reflect(-L, N), V), 0.0), 24.0) * 0.18;
  }
  float dist = length(uCamPos - vWorld);
  float fog = clamp(1.0 - exp(-dist * 0.00021), 0.0, 0.88);
  col = mix(col, mix(horizonCol(th, n), fogCol(th, n), 0.55), fog);
  outColor = vec4(col, 1.0);
}`;

const FX_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aClip;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aColor;
layout(location=3) in vec2 aMeta;
out vec2 vUv; out vec4 vColor; out vec2 vMeta;
void main() { vUv = aUv; vColor = aColor; vMeta = aMeta; gl_Position = vec4(aClip, 0.0, 1.0); }`;
const FX_FS = `#version 300 es
precision highp float;
in vec2 vUv; in vec4 vColor; in vec2 vMeta;
out vec4 outColor;
uniform float uTime;
${NOISE_GLSL}
float hash11(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
void main() {
  float style = vMeta.x; float param = vMeta.y;
  float a = 0.0; vec3 col = vColor.rgb;
  if (style < 0.5) {
    // 0 ring gate
    float r = length(vUv); float targetR = 0.62; float d = abs(r - targetR);
    float core = smoothstep(0.05, 0.008, d);
    float inner = smoothstep(0.4, 0.0, abs(r - targetR * 0.86)) * 0.26;
    float glow = exp(-d * 8.0) * 0.3 + smoothstep(0.2, 0.0, d) * 0.13;
    float ang = atan(vUv.y, vUv.x);
    float ticks = smoothstep(0.55, 0.95, sin(ang * 12.0 + param * 2.2 + uTime * 0.9));
    float pulse = 0.85 + 0.15 * sin(uTime * 4.0 + param * 3.0);
    a = core * 1.18 + inner * 0.55 + glow + ticks * smoothstep(0.05, 0.24, d) * smoothstep(0.3, 0.12, d) * 0.34 * pulse;
    col = mix(col, vec3(1.0, 0.95, 0.85), smoothstep(0.03, 0.0, d) * 0.52);
  } else if (style < 1.5) {
    // 1 soft glow
    float r = length(vUv);
    a = exp(-r * r * 4.5) * (0.75 + 0.25 * (1.0 - min(r, 1.0))) + smoothstep(0.32, 0.0, r) * 0.38;
    a *= param > 0.0 ? param : 1.0;
  } else if (style < 2.5) {
    // 2 ribbon trail
    float across = 1.0 - abs(vUv.x);
    a = pow(max(across, 0.0), 2.2) * mix(0.28, 1.0, vUv.y);
    col = mix(col, vec3(1.0), pow(max(across, 0.0), 6.0) * 0.65);
  } else if (style < 3.5) {
    // 3 wingsuit silhouette (param 0..1 tuck narrows the wings)
    float nx = abs(vUv.x) * mix(1.0, 1.42, param);
    float y = vUv.y;
    float width = max(0.0, (0.88 - y)) * 0.62;
    float outer = smoothstep(0.045, 0.0, nx - width) * smoothstep(-0.62, -0.58, y) * smoothstep(0.9, 0.86, y);
    float notch = step(y, -0.1) * step(nx, (-0.1 - y) * 1.32);
    float wing = outer * (1.0 - notch);
    float outline = smoothstep(0.07, 0.0, abs(nx - width)) * wing;
    float glow = exp(-max(nx - width, 0.0) * 4.6 - max(-0.58 - y, 0.0) * 5.0) * 0.42;
    float stripe = smoothstep(0.16, 0.03, nx) * smoothstep(-0.45, -0.05, y) * smoothstep(0.82, 0.5, y);
    float core = exp(-pow(nx * 3.4, 2.0) - pow((y + 0.12) * 2.2, 2.0)) * 1.25;
    a = wing * 0.78 + outline * 0.95 + stripe * 0.65 + core * 0.72 + glow * 0.6;
    col = mix(col, vec3(1.0, 0.9, 0.78), clamp(wing * 0.36 + outline * 0.7 + stripe * 0.55 + core * 0.6, 0.0, 1.0));
  } else if (style < 4.5) {
    // 4 energy shaft (uv.x -1..1, uv.y 0 base -> 1 top)
    float core = pow(max(1.0 - abs(vUv.x), 0.0), 3.0);
    float edge = smoothstep(0.25, 0.0, abs(abs(vUv.x) - 0.82));
    float bands = 0.55 + 0.45 * sin(vUv.y * 38.0 - uTime * 6.5 + param * 4.0);
    float cap = smoothstep(1.0, 0.86, vUv.y) * smoothstep(0.0, 0.03, vUv.y + 0.015);
    a = (core * 1.4 + edge * 0.6) * bands * (0.35 + 0.65 * cap);
    col = mix(col, vec3(1.0, 0.9, 0.75), core * 0.5);
  } else if (style < 5.5) {
    // 5 rotor blade / beam
    float core = pow(max(1.0 - abs(vUv.x), 0.0), 2.2);
    a = core * (0.55 + 0.45 * sin(vUv.y * 16.0 - uTime * 8.0 + param * 5.0));
    a += pow(max(1.0 - abs(vUv.x), 0.0), 6.0) * 0.8;
    col = mix(col, vec3(1.0, 0.95, 0.85), pow(max(1.0 - abs(vUv.x), 0.0), 6.0) * 0.6);
  } else if (style < 6.5) {
    // 6 spark / snow mote
    float r = length(vUv);
    a = exp(-r * r * 8.0) * 0.62 + exp(-r * r * 42.0) * 0.3;
  } else if (style < 7.5) {
    // 7 wind streak (uv.x across, uv.y along)
    float across = 1.0 - abs(vUv.x);
    float along = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
    float flow = 0.55 + 0.45 * sin(vUv.y * 18.0 - uTime * 9.0 + param * 6.0);
    a = pow(max(across, 0.0), 2.8) * along * (0.45 + 0.55 * flow);
    col = mix(col, vec3(1.0), pow(max(across, 0.0), 8.0) * 0.6);
  } else if (style < 8.5) {
    // 8 thermal column (uv 0..1, y bottom -> top; param +1 heat, -1 sink)
    float side = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
    float fade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
    float dir = param >= 0.0 ? 1.0 : -1.0;
    float lanes = 7.0; float x = vUv.x * lanes; float lane = floor(x); float lx = fract(x);
    float speed = 0.35 + hash11(lane + param * 3.0) * 0.45;
    float yy = fract(vUv.y * 3.0 - uTime * speed * dir + hash11(lane + 4.0));
    float dash = exp(-pow((yy - 0.5) * 6.0, 2.0));
    float center = exp(-pow((lx - 0.5) * 4.0, 2.0));
    float glow = exp(-pow((vUv.x - 0.5) * 5.0, 2.0)) * 0.16;
    a = side * fade * (center * dash * 1.35 + glow);
    col = mix(col, vec3(1.0), center * dash * 0.45);
  } else if (style < 9.5) {
    // 9 avalanche powder wall (uv 0..1)
    float side = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float n1 = fbm(vec2(vUv.x * 5.0 + uTime * 0.25, vUv.y * 3.0 + uTime * 0.32));
    float n2 = fbm(vec2(vUv.x * 11.0 - uTime * 0.4, vUv.y * 7.0 - uTime * 0.25) + n1 * 1.5);
    float cloud = smoothstep(0.25, 0.78, n1 * 0.65 + n2 * 0.45);
    float shape = side * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.03, 0.55, vUv.y + (n1 - 0.5) * 0.5);
    float baseGlow = exp(-vUv.y * 5.0) * 0.5;
    a = (cloud * shape * 0.95 + baseGlow * side * 0.35) * param;
    col = mix(col, vec3(1.0), cloud * 0.55);
  } else if (style < 10.5) {
    // 10 secret diamond
    float diamond = abs(vUv.x) + abs(vUv.y);
    float core = smoothstep(0.72, 0.18, diamond);
    float edge = smoothstep(0.06, 0.0, abs(diamond - 0.62));
    float sp = pow(max(1.0 - abs(vUv.x) * 8.0, 0.0), 2.0) * pow(max(1.0 - abs(vUv.y), 0.0), 2.0);
    a = core * 0.55 + edge * 1.2 + exp(-diamond * diamond * 5.0) * 0.35 + sp * 0.6;
    col = mix(col, vec3(1.0), clamp(edge * 0.7 + sp * 0.8, 0.0, 1.0));
  } else if (style < 11.5) {
    // 11 wind-gate curtain (uv 0..1, param = direction sign): horizontal lanes racing across the corridor
    float side = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float vert = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
    float lanes = 8.0; float yy = vUv.y * lanes; float lane = floor(yy); float ly = fract(yy);
    float dir = param >= 0.0 ? 1.0 : -1.0;
    float speed = 0.28 + hash11(lane + 2.0) * 0.25;
    float travel = fract(vUv.x * 1.25 - uTime * speed * dir + hash11(lane + 9.0));
    float streak = exp(-pow((ly - 0.5) * 4.6, 2.0)) * smoothstep(0.0, 0.18, travel) * smoothstep(1.0, 0.62, travel);
    float wave = 0.055 + 0.055 * sin(vUv.y * 22.0 + uTime * 2.0 + vUv.x * 6.0);
    a = side * vert * (streak * 0.85 + wave);
    col = mix(col, vec3(1.0), streak * 0.42);
  } else {
    // 12 avalanche powder whiteout spilling over the chase camera (uv 0..1, param = proximity)
    float n1 = fbm(vec2(vUv.x * 4.0 + uTime * 0.22, vUv.y * 3.0 - uTime * 0.36));
    float n2 = fbm(vec2(vUv.x * 10.0 - uTime * 0.5, vUv.y * 8.0 + uTime * 0.28) + n1 * 1.8);
    float cloud = smoothstep(0.28, 0.82, n1 * 0.62 + n2 * 0.48);
    float topEdge = smoothstep(0.22, 1.0, vUv.y);
    float sideEdge = smoothstep(0.44, 0.0, vUv.x) + smoothstep(0.56, 1.0, vUv.x);
    float shape = clamp(topEdge * 1.12 + sideEdge * 0.58, 0.0, 1.0);
    float front = smoothstep(0.0, 1.0, param * 1.85 - (1.0 - shape) - (1.0 - cloud) * 0.55);
    a = front * (0.3 + 0.7 * cloud) * smoothstep(0.0, 0.22, param);
    a += smoothstep(0.12, 0.0, abs(front - 0.62)) * (0.35 + 0.65 * cloud) * 0.38 * smoothstep(0.0, 0.18, param);
    col = mix(col, vec3(1.0), cloud * 0.6);
  }
  if (a < 0.003) discard;
  outColor = vec4(col * vColor.a * a, 1.0);
}`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThreshold;
vec3 sampleScene(vec2 uv) {
  vec3 c = texture(uTex, uv).rgb * 0.4;
  c += texture(uTex, uv + vec2(uTexel.x, 0.0)).rgb * 0.15 + texture(uTex, uv - vec2(uTexel.x, 0.0)).rgb * 0.15;
  c += texture(uTex, uv + vec2(0.0, uTexel.y)).rgb * 0.15 + texture(uTex, uv - vec2(0.0, uTexel.y)).rgb * 0.15;
  return c;
}
void main() {
  vec3 c = sampleScene(vUv);
  float l = max(max(c.r, c.g), c.b);
  float k = max(l - uThreshold, 0.0) / max(l, 0.0001);
  outColor = vec4(c * k * 0.38, 1.0);
}`;
const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uTex; uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += (texture(uTex, vUv + uDir * 1.3846).rgb + texture(uTex, vUv - uDir * 1.3846).rgb) * 0.316216;
  c += (texture(uTex, vUv + uDir * 3.2308).rgb + texture(uTex, vUv - uDir * 3.2308).rgb) * 0.070270;
  outColor = vec4(c, 1.0);
}`;
const FINAL_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uScene; uniform sampler2D uBloom;
uniform vec2 uRes; uniform vec3 uLineColor;
uniform float uTime, uSpeedT, uFlash, uGlitch, uCrash, uCalm;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 uv = vUv; vec2 p = uv - 0.5;
  vec2 pa = vec2(p.x * uRes.x / uRes.y, p.y);
  float r = length(pa);
  float motion = 1.0 - uCalm * 0.85;
  float gl = uGlitch * motion;
  float slice = step(0.82, hash(vec2(floor(uv.y * 38.0), floor(uTime * 18.0)))) * gl * 0.06;
  uv.x += (hash(vec2(floor(uv.y * 38.0), 7.0)) - 0.5) * gl * 0.035 + slice;
  vec2 ca = (p * (0.0009 + uSpeedT * 0.0034 + gl * 0.012)) * motion;
  vec3 col;
  col.r = texture(uScene, uv + ca).r; col.g = texture(uScene, uv).g; col.b = texture(uScene, uv - ca).b;
  // radial speed smear
  float blurAmt = (uSpeedT * uSpeedT * 0.05 + gl * 0.025) * motion;
  if (blurAmt > 0.001) {
    vec3 acc = col; float wsum = 1.0;
    for (int i = 1; i <= 6; i++) {
      float k = float(i) / 6.0;
      vec2 su = uv - p * blurAmt * k;
      float w = 1.0 - k * 0.55;
      acc += texture(uScene, su).rgb * w; wsum += w;
    }
    col = acc / wsum;
  }
  // HDR bloom
  vec3 bloom = texture(uBloom, uv).rgb;
  bloom += texture(uBloom, uv + vec2(0.004, 0.0)).rgb * 0.35 + texture(uBloom, uv - vec2(0.004, 0.0)).rgb * 0.35;
  bloom += texture(uBloom, uv + vec2(0.0, 0.006)).rgb * 0.25 + texture(uBloom, uv - vec2(0.0, 0.006)).rgb * 0.25;
  col += bloom * (0.88 + uSpeedT * 0.52 + gl * 0.7);
  // speed lines
  if (uSpeedT > 0.32) {
    float ang = atan(pa.y, pa.x);
    float band = sin(ang * 64.0 + sin(ang * 9.0 + uTime * 0.6) * 2.2);
    float fine = pow(max(band, 0.0), 22.0);
    float mask = smoothstep(0.18, 0.7, r) * (1.0 - smoothstep(0.92, 1.35, r));
    float streak = fine * mask * smoothstep(0.32, 1.0, uSpeedT) * (0.32 * motion);
    col += uLineColor * streak;
    float band2 = sin(ang * 127.0 + uTime * 3.1);
    col += vec3(1.0) * pow(max(band2, 0.0), 34.0) * mask * smoothstep(0.5, 1.0, uSpeedT) * (0.16 * motion);
  }
  col += vec3(1.0, 0.64, 0.36) * uFlash * (0.5 + bloom * 0.7);
  col += vec3(0.85, 0.1, 0.08) * uCrash * (0.35 + r * 0.75);
  col *= 0.92;
  col = aces(col);
  col = pow(col, vec3(0.96, 0.985, 1.02));
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(lum), col, 1.14);
  col += vec3(0.018, 0.006, -0.012) * (1.0 - lum);
  float vig = 1.0 - smoothstep(0.42, 1.24, r) * (0.62 - uSpeedT * 0.12);
  col *= vig;
  float grain = (hash(uv * uRes + fract(uTime) * 73.0) - 0.5) * (0.022 + uSpeedT * 0.018) * max(motion, 0.25);
  col += grain;
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  outColor = vec4(col, 1.0);
}`;

const FX_MAX_VERTS = 18000;
const FX_STRIDE = 10;
const QUALITY_STEPS = [0.5, 0.62, 0.74, 0.86, 1.0, 1.15];

function initGL() {
  const canvas = $("gl");
  gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
  if (!gl) {
    $("boot").innerHTML = '<span class="boot-title">NO WEBGL2</span><span class="boot-sub">Blood Summit Rush needs a WebGL2-capable browser.</span>';
    throw new Error("WebGL2 unavailable");
  }
  const hasFloat = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  gl.getExtension("OES_texture_float_linear");
  G = {
    canvas, gl, hasFloat, emptyVAO: gl.createVertexArray(),
    programs: {
      sky: buildProgram(FULLSCREEN_VS, SKY_FS), terrain: buildProgram(TERRAIN_VS, TERRAIN_FS),
      tree: buildProgram(TREE_VS, TREE_FS), prop: buildProgram(PROP_VS, PROP_FS), fx: buildProgram(FX_VS, FX_FS),
      bright: buildProgram(FULLSCREEN_VS, BRIGHT_FS), blur: buildProgram(FULLSCREEN_VS, BLUR_FS), final: buildProgram(FULLSCREEN_VS, FINAL_FS),
    },
    terrainVAO: gl.createVertexArray(), terrainVBO: gl.createBuffer(), terrainIBO: gl.createBuffer(), terrainCount: 0,
    treeVAO: gl.createVertexArray(), treeGeoBuf: gl.createBuffer(), treeInstBuf: gl.createBuffer(), treeGeoCount: 0, treeCount: 0,
    propVAO: gl.createVertexArray(), propVBO: gl.createBuffer(), propCount: 0,
    fxVAO: gl.createVertexArray(), fxVBO: gl.createBuffer(), fxData: new Float32Array(FX_MAX_VERTS * FX_STRIDE), fxCount: 0,
    RT: { w: 1, h: 1, scene: null, bloomA: null, bloomB: null },
    cssW: 1, cssH: 1, canvasW: 1, canvasH: 1, dprCap: 1.5, qualityIndex: 3, holdUntil: 0, bw: 1, bh: 1,
  };
  // terrain VAO layout: pos3 + normal3
  gl.bindVertexArray(G.terrainVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.terrainVBO); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.terrainIBO);
  // tree VAO: geo pos3 + normal3, instance A vec4, B vec4
  gl.bindVertexArray(G.treeVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.treeGeoBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.treeInstBuf); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(3, 1);
  // prop VAO: pos3, normal3, color4, extra2 = 12 floats
  gl.bindVertexArray(G.propVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.propVBO);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 48, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 48, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 48, 40);
  // FX VAO: clip2, uv2, color4, meta2 = 10 floats
  gl.bindVertexArray(G.fxVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.fxVBO); gl.bufferData(gl.ARRAY_BUFFER, G.fxData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, FX_STRIDE * 4, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, FX_STRIDE * 4, 8);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, FX_STRIDE * 4, 16);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, FX_STRIDE * 4, 32);
  gl.bindVertexArray(null);
  window.addEventListener("resize", resizeTargets);
  resizeTargets();
}

function makeTex(w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const internal = G.hasFloat ? gl.RGBA16F : gl.RGBA8;
  const type = G.hasFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}
function makeFBO(w, h, withDepth) {
  const tex = makeTex(w, h);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb = null;
  if (withDepth) {
    rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, rb };
}
function disposeRT(rt) {
  if (!rt) return;
  for (const k of ["scene", "bloomA", "bloomB"]) {
    const t = rt[k];
    if (t && t.fbo) { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); if (t.rb) gl.deleteRenderbuffer(t.rb); }
  }
}
function resizeTargets() {
  if (!G) return;
  G.cssW = Math.max(320, window.innerWidth);
  G.cssH = Math.max(240, window.innerHeight);
  G.dprCap = Math.min(window.devicePixelRatio || 1, 1.5);
  G.canvasW = Math.floor(G.cssW * G.dprCap);
  G.canvasH = Math.floor(G.cssH * G.dprCap);
  if (G.canvas.width !== G.canvasW || G.canvas.height !== G.canvasH) { G.canvas.width = G.canvasW; G.canvas.height = G.canvasH; }
  const scale = QUALITY_STEPS[G.qualityIndex] * Math.min(G.dprCap, 1.5);
  const rw = Math.max(2, Math.floor(G.cssW * scale));
  const rh = Math.max(2, Math.floor(G.cssH * scale));
  if (G.RT.w === rw && G.RT.h === rh && G.RT.scene) { updateResLabels(); return; }
  disposeRT(G.RT);
  const bw = Math.max(2, Math.floor(rw / 4)), bh = Math.max(2, Math.floor(rh / 4));
  G.bw = bw; G.bh = bh;
  G.RT = { w: rw, h: rh, bloomA: makeFBO(bw, bh, false), bloomB: makeFBO(bw, bh, false) };
  G.RT.scene = makeFBO(rw, rh, true);
  G.holdUntil = performance.now() + 1100;
  updateResLabels();
}
function updateResLabels() {
  if (!G) return;
  const label = `${G.RT.w}×${G.RT.h} · ${(G.RT.w / G.cssW).toFixed(2)}×`;
  const a = $("boot-res"); if (a && a.textContent !== label) a.textContent = label;
}

// ============================================================================ geometry helpers
class MeshBatch {
  constructor(cap = 90000) { this.cap = cap; this.arr = new Float32Array(cap * 12); this.n = 0; }
  vert(x, y, z, nx, ny, nz, c, mat, emis, phase) {
    if (this.n >= this.cap) return;
    const o = this.n * 12, a = this.arr;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = nx; a[o + 4] = ny; a[o + 5] = nz;
    a[o + 6] = c[0]; a[o + 7] = c[1]; a[o + 8] = c[2]; a[o + 9] = mat; a[o + 10] = emis; a[o + 11] = phase;
    this.n++;
  }
  tri(a, b, c, col, mat = 0, emis = 0, phase = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.vert(a[0], a[1], a[2], nx, ny, nz, col, mat, emis, phase);
    this.vert(b[0], b[1], b[2], nx, ny, nz, col, mat, emis, phase);
    this.vert(c[0], c[1], c[2], nx, ny, nz, col, mat, emis, phase);
  }
  quad(a, b, c, d, col, mat = 0, emis = 0, phase = 0) { this.tri(a, b, c, col, mat, emis, phase); this.tri(a, c, d, col, mat, emis, phase); }
  quadCol(a, b, c, d, ca, cb, cc, cd, mat = 0, emis = 0, phase = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.vert(a[0], a[1], a[2], nx, ny, nz, ca, mat, emis, phase);
    this.vert(b[0], b[1], b[2], nx, ny, nz, cb, mat, emis, phase);
    this.vert(c[0], c[1], c[2], nx, ny, nz, cc, mat, emis, phase);
    this.vert(a[0], a[1], a[2], nx, ny, nz, ca, mat, emis, phase);
    this.vert(c[0], c[1], c[2], nx, ny, nz, cc, mat, emis, phase);
    this.vert(d[0], d[1], d[2], nx, ny, nz, cd, mat, emis, phase);
  }
  box(cx, cy, cz, sx, sy, sz, col, mat = 0, emis = 0, phase = 0, yaw = 0, topCol = null) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (x, y, z) => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
    const p000 = P(-hx, -hy, -hz), p100 = P(hx, -hy, -hz), p010 = P(-hx, hy, -hz), p110 = P(hx, hy, -hz);
    const p001 = P(-hx, -hy, hz), p101 = P(hx, -hy, hz), p011 = P(-hx, hy, hz), p111 = P(hx, hy, hz);
    const tc = topCol || col;
    this.quad(p001, p101, p111, p011, col, mat, emis, phase); // +z
    this.quad(p100, p000, p010, p110, col, mat, emis, phase); // -z
    this.quad(p101, p100, p110, p111, col, mat, emis, phase); // +x
    this.quad(p000, p001, p011, p010, col, mat, emis, phase); // -x
    this.quad(p011, p111, p110, p010, tc, mat, emis, phase);  // +y
    this.quad(p000, p100, p101, p001, col, mat, emis, phase); // -y
  }
  column(x, y, z, r0, r1, h, sides, col, mat = 0, emis = 0, phase = 0, opts = {}) {
    const segs = Math.max(1, opts.segments || 1), jitter = opts.jitter || 0, rot = opts.rot || 0;
    const topCol = opts.topCol || col, cap = opts.cap !== false;
    const ring = (t, l) => {
      const rr = lerp(r0, r1, t) * (l > 0 && l < segs ? 1 + Math.sin((l * 7.3 + phase) * 3.1) * jitter : 1);
      const rotl = rot + l * 0.37;
      const ox = l > 0 && l < segs ? Math.sin(phase * 3.0 + l * 5.1) * r0 * jitter * 0.35 : 0;
      const oz = l > 0 && l < segs ? Math.cos(phase * 2.3 + l * 3.7) * r0 * jitter * 0.35 : 0;
      const pts = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * TAU + rotl;
        pts.push([x + ox + Math.cos(a) * rr, y + h * t, z + oz + Math.sin(a) * rr]);
      }
      return pts;
    };
    let prev = ring(0, 0);
    for (let l = 1; l <= segs; l++) {
      const t = l / segs; const cur = ring(t, l);
      const c0 = col, c1 = mix3(col, topCol, t);
      for (let k = 0; k < sides; k++) {
        const k2 = (k + 1) % sides;
        this.quadCol(prev[k], prev[k2], cur[k2], cur[k], c0, c0, c1, c1, mat, emis, phase);
      }
      prev = cur;
    }
    if (cap) {
      const center = [x, y + h, z]; const tc = topCol;
      for (let k = 0; k < sides; k++) this.tri(center, prev[k], prev[(k + 1) % sides], tc, mat, emis, phase);
    }
  }
  coneDown(x, topY, z, r, h, sides, col, mat = 0, emis = 0, phase = 0) {
    const apex = [x, topY - h, z];
    const pts = [];
    for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU; pts.push([x + Math.cos(a) * r, topY, z + Math.sin(a) * r]); }
    for (let k = 0; k < sides; k++) this.tri(pts[k], pts[(k + 1) % sides], apex, col, mat, emis, phase);
  }
  octa(cx, cy, cz, rx, ry, rz, col, mat = 0, emis = 0, phase = 0, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const T = [cx, cy + ry, cz], B = [cx, cy - ry, cz];
    const E = [];
    for (let k = 0; k < 4; k++) { const a = k * Math.PI * 0.5 + Math.PI * 0.25; const lx = Math.cos(a) * rx, lz = Math.sin(a) * rz; E.push([cx + lx * c - lz * s, cy, cz + lx * s + lz * c]); }
    for (let k = 0; k < 4; k++) {
      const a = E[k], b = E[(k + 1) % 4];
      this.tri(T, a, b, col, mat, emis, phase);
      this.tri(B, b, a, col, mat, emis, phase);
    }
  }
  torus(cx, cy, cz, R, r, major, minor, col, mat = 0, emis = 0, phase = 0) {
    // ring around the z axis, lying in the XY plane (the flight plane)
    const P = (i, j) => {
      const u = (i / major) * TAU, v = (j / minor) * TAU;
      const rr = R + Math.cos(v) * r;
      return [cx + Math.cos(u) * rr, cy + Math.sin(u) * rr, cz + Math.sin(v) * r];
    };
    for (let i = 0; i < major; i++) {
      for (let j = 0; j < minor; j++) {
        const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
        this.quad(a, b, c, d, col, mat, emis, phase);
      }
    }
  }
  toFloat32() { return this.arr.slice(0, this.n * 12); }
}

function buildTreeGeometry() {
  // Three stacked cones with flat normals: unit radius around the trunk, y 0..1.
  const arr = [];
  const tiers = [
    { y0: 0.00, y1: 0.55, r: 1.0 },
    { y0: 0.30, y1: 0.80, r: 0.74 },
    { y0: 0.58, y1: 1.00, r: 0.46 },
  ];
  const sides = 6;
  const addTri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    arr.push(a[0], a[1], a[2], nx, ny, nz, b[0], b[1], b[2], nx, ny, nz, c[0], c[1], c[2], nx, ny, nz);
  };
  for (const t of tiers) {
    const tip = [0, t.y1, 0];
    for (let k = 0; k < sides; k++) {
      const a0 = (k / sides) * TAU, a1 = ((k + 1) / sides) * TAU;
      const p0 = [Math.cos(a0) * t.r, t.y0, Math.sin(a0) * t.r];
      const p1 = [Math.cos(a1) * t.r, t.y0, Math.sin(a1) * t.r];
      addTri(p0, tip, p1);
    }
  }
  return new Float32Array(arr);
}

function sampleHeightSlope(mapId, x, z) {
  const y = wasmHeight(mapId, x, z), e = 6;
  const sx = (wasmHeight(mapId, x + e, z) - wasmHeight(mapId, x - e, z)) / (2 * e);
  const sz = (wasmHeight(mapId, x, z + e) - wasmHeight(mapId, x, z - e)) / (2 * e);
  return { y, sx, sz };
}

function buildTerrainData(info) {
  const nx = 96, nz = 300, x0 = 340, z1 = info.finishZ - 520, half = 1420 + info.width * 270;
  const cols = nx + 1, rows = nz + 1, map = info.id;
  const verts = new Float32Array(cols * rows * 6);
  let o = 0;
  const axis = new Float32Array(cols);
  for (let ix = 0; ix <= nx; ix++) { const u = (ix / nx) * 2 - 1; axis[ix] = Math.sign(u) * Math.pow(Math.abs(u), 1.26) * half; }
  for (let iz = 0; iz <= nz; iz++) {
    const z = lerp(x0, z1, iz / nz), c = wasmCenter(map, z);
    for (let ix = 0; ix <= nx; ix++) {
      const x = c + axis[ix];
      const s = sampleHeightSlope(map, x, z);
      let nxv = -s.sx, nyv = 1, nzv = -s.sz; const l = Math.hypot(nxv, nyv, nzv) || 1;
      verts[o++] = x; verts[o++] = s.y; verts[o++] = z; verts[o++] = nxv / l; verts[o++] = nyv / l; verts[o++] = nzv / l;
    }
  }
  const idx = new Uint32Array(nx * nz * 6); let ii = 0;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * cols + ix, b = a + 1, c = a + cols, d = c + 1;
      idx[ii++] = a; idx[ii++] = b; idx[ii++] = c; idx[ii++] = b; idx[ii++] = d; idx[ii++] = c;
    }
  }
  return { verts, idx, count: idx.length };
}

function buildTreeData(info) {
  const map = info.id, theme = info.theme, rnd = mulberry32((info.seed * 7919 + map * 101 + 17) >>> 0);
  const target = theme === 1 ? 320 : theme === 2 ? 1350 : 2350;
  const list = [];
  let guard = 0;
  const zEnd = info.finishZ + 60;
  const targetFloats = target * 8;
  while (list.length < targetFloats && guard < target * 40) {
    guard++;
    const z = lerp(300, zEnd, rnd());
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 34 + Math.pow(rnd(), 1.2) * (theme === 1 ? 380 : 1250);
    const c = wasmCenter(map, z), x = c + side * off;
    const y = wasmHeight(map, x, z), cy = wasmHeight(map, c, z), rel = y - cy;
    const maxRel = theme === 1 ? 58 : theme === 2 ? 140 : 195;
    if (rel > maxRel || rel < -6) continue;
    const e = 7;
    const slope = Math.abs(wasmHeight(map, x + e, z) - wasmHeight(map, x - e, z)) / (2 * e) + Math.abs(wasmHeight(map, x, z + e) - wasmHeight(map, x, z - e)) / (2 * e);
    if (slope > (theme === 2 ? 0.95 : 0.82)) continue;
    const h = theme === 1 ? 7 + rnd() * 7 : 9 + rnd() * 21 * (1 + off / 1100);
    const r = h * (0.2 + rnd() * 0.085);
    list.push(x, y - 1.6, z, h, r, rnd(), rnd() * TAU, rnd());
  }
  return { inst: new Float32Array(list), count: Math.floor(list.length / 8) };
}

function buildPropsData(info) {
  const map = info.id, theme = info.theme, d = info.data;
  const B = new MeshBatch(110000);
  const wh = (x, z) => wasmHeight(map, x, z);
  const rnd = mulberry32((info.seed * 4099 + 97) >>> 0);
  const rock = theme === 2 ? [0.22, 0.4, 0.5] : [0.16, 0.145, 0.145];
  const rockDark = theme === 2 ? [0.08, 0.19, 0.28] : [0.075, 0.08, 0.11];
  const iceA = [0.48, 0.82, 0.97], iceB = [0.22, 0.55, 0.82], iceC = [0.78, 0.95, 1.0];

  // ---- obstacles (kind 0 pillar, 1 rotor hub, 2 ice spire, 3 city tower)
  for (let i = 0; i < 40; i++) {
    const off = OUT_OBS + i * 8;
    const ox = d[off], oy = d[off + 1], oz = d[off + 2], r = d[off + 3], top = d[off + 4], phase = d[off + 5], spin = d[off + 6], kind = Math.round(d[off + 7]);
    if (oz > 360 || oz < info.finishZ - 420) continue;
    if (kind === 0) {
      const baseY = oy - 5, h = top + 5, warning = theme === 2 ? COL.ice : [1.0, 0.36, 0.2];
      const rc = theme === 2 ? iceB : mix3(rockDark, rock, 0.45 + 0.25 * Math.sin(i * 1.7));
      B.column(ox, baseY, oz, r * 1.06, r * 0.36, h, 7, rc, theme === 2 ? 2 : 0, theme === 2 ? 0.22 : 0, phase, { segments: 6, jitter: 0.16, topCol: mix3(rc, rock, 0.5), rot: phase });
      // satellite rock/crystal shards
      for (let k = 0; k < 3; k++) {
        const a = phase * 1.9 + k * 2.2;
        const dd = r * (0.85 + 0.25 * k), yy = baseY + h * (0.15 + 0.16 * k);
        B.octa(ox + Math.cos(a) * dd, yy, oz + Math.sin(a) * dd, r * (0.34 - k * 0.05), h * (0.16 + 0.04 * k), r * (0.34 - k * 0.05), mix3(rc, rock, 0.4), theme === 2 ? 2 : 0, theme === 2 ? 0.2 : 0, phase + k, a);
      }
      // warning band + beacon crystal
      const bandY = baseY + h - Math.max(16, r * 0.7);
      B.column(ox, bandY, oz, r * 0.5, r * 0.44, 3.2, 7, warning, 1, 1.25, phase, { cap: false, rot: phase });
      B.octa(ox, baseY + h + r * 0.45, oz, r * 0.42, r * 0.95, r * 0.42, warning, 1, 1.05, phase + 1.2, phase);
    } else if (kind === 1) {
      B.octa(ox, oy, oz, r * 0.26, r * 0.26, r * 0.26, [1.0, 0.5, 0.7], 1, 1.25, phase, phase);
      B.octa(ox, oy, oz, r * 0.1, r * 0.1, r * 0.1, [1.0, 0.92, 0.96], 1, 2.0, phase, phase);
    } else if (kind === 2) {
      const baseY = oy - 4, h = top + 4, colTop = mix3(iceA, iceC, 0.5);
      B.column(ox, baseY, oz, r * 1.04, r * 0.16, h, 6, iceB, 2, 0.35, phase, { segments: 5, jitter: 0.2, topCol: colTop, rot: phase });
      for (let k = 0; k < 3; k++) {
        const a = phase * 2.1 + k * 2.0, dd = r * (1.0 + k * 0.2), yy = baseY + h * (0.1 + 0.15 * k);
        B.octa(ox + Math.cos(a) * dd, yy, oz + Math.sin(a) * dd, r * 0.36, h * (0.18 + 0.05 * k), r * 0.36, mix3(iceA, iceB, k * 0.35), 2, 0.35, phase + k * 1.3, a);
      }
      B.octa(ox, baseY + h + r * 0.3, oz, r * 0.3, r * 0.7, r * 0.3, iceC, 2, 0.7, phase + 2.0, phase);
    } else if (kind === 3) {
      const sink = 70, baseY = oy - sink, h = top + sink, w = r * 1.75;
      const facades = [[0.07, 0.085, 0.14], [0.085, 0.07, 0.13], [0.055, 0.095, 0.12]];
      const fc = facades[i % 3];
      B.box(ox, baseY + h * 0.5, oz, w, h, w, fc, 3, 1.0, phase, 0, mix3(fc, [0.12, 0.13, 0.18], 0.4));
      // setback crown
      const h2 = h * 0.2, w2 = w * 0.64;
      B.box(ox, baseY + h + h2 * 0.5, oz, w2, h2, w2, fc, 3, 1.0, phase + 2, 0, [0.1, 0.11, 0.16]);
      B.box(ox, baseY + h + h2 + 1.6, oz, w2 * 0.86, 1.2, w2 * 0.86, [0.2, 0.22, 0.3], 0, 0, phase);
      // antenna + beacon
      const ah = 16 + (i % 4) * 5;
      B.column(ox, baseY + h + h2 + 1, oz, 0.7, 0.25, ah, 5, [0.16, 0.17, 0.23], 0, 0, phase, { cap: false });
      const beaconCol = i % 2 ? [1.0, 0.3, 0.35] : [0.3, 0.88, 1.0];
      B.octa(ox, baseY + h + h2 + 1 + ah, oz, 1.6, 2.4, 1.6, beaconCol, 1, 1.8, phase);
      // vertical neon fin on one face
      const neon = i % 3 === 0 ? [1.0, 0.35, 0.84] : i % 3 === 1 ? [0.25, 0.86, 1.0] : [1.0, 0.62, 0.3];
      B.box(ox + (i % 2 ? 1 : -1) * (w * 0.5 + 0.5), baseY + h * 0.62, oz, 1.2, h * 0.48, 2.2, neon, 1, 1.25, phase);
    }
  }

  // ---- finish gate
  {
    const fz = info.finishZ, fc = wasmCenter(map, fz), fg = wh(fc, fz), topY = fg + 252;
    for (const s of [-1, 1]) {
      const lx = fc + s * 108, ly = wh(lx, fz);
      B.box(lx, (ly + topY) * 0.5, fz, 11, topY - ly + 6, 11, [0.1, 0.13, 0.2], 0, 0, 0.2, 0, [0.2, 0.25, 0.35]);
      B.box(lx - s * 4.2, (ly + topY) * 0.5, fz, 2.6, topY - ly, 12.5, [0.3, 0.88, 1.0], 1, 1.15, 0.4);
      B.box(lx, topY + 8, fz, 14, 3, 14, [1.0, 0.74, 0.38], 1, 1.3, 0.6);
    }
    B.box(fc, topY, fz, 238, 14, 13, [0.11, 0.14, 0.21], 0, 0, 0.2, 0, [0.24, 0.3, 0.42]);
    B.box(fc, topY - 8.2, fz - 2, 196, 2.4, 3, [1.0, 0.7, 0.34], 1, 1.3, 0.5);
    B.box(fc, topY - 2, fz - 7, 196, 2.0, 2, [0.3, 0.88, 1.0], 1, 1.2, 0.8);
    B.octa(fc, topY + 22, fz, 6, 13, 6, [1.0, 0.82, 0.46], 1, 1.8, 0.3);
  }

  // ---- landmark per kind (0 tarn, 1 arch, 2 hanging glacier, 3 monolith, 4 cascade, 5 glass crown, 6 ice bore)
  const lx = d[OUT_LANDMARK], ly = d[OUT_LANDMARK + 1], lz = d[OUT_LANDMARK + 2];
  const gx = d[OUT_LANDMARK + 3], gy = d[OUT_LANDMARK + 4], gz = d[OUT_LANDMARK + 5], lr = d[OUT_LANDMARK + 6];
  const kind = Math.round(d[OUT_LANDMARK + 7]);
  if (kind === 0) {
    // Mirror Tarn: reflective tarn disc ringed by standing stones.
    const gy0 = wh(lx, lz), wy = Math.max(ly - 1.5, gy0 + 3.5);
    B.column(lx, wy, lz, 158, 158, 2.4, 18, [0.16, 0.46, 0.6], 4, 0.35, 0.3, { cap: true });
    B.column(lx, wy - 2.5, lz, 170, 170, 2.6, 18, [0.08, 0.1, 0.13], 0, 0, 0.3, { cap: true });
    const rng = mulberry32(117);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU + 0.25, rr = 150 + rng() * 34;
      const sx = lx + Math.cos(a) * rr, sz = lz + Math.sin(a) * rr, sg = wh(sx, sz), sh = 18 + rng() * 24;
      B.column(sx, sg - 3, sz, 5.5 + rng() * 4.5, 1.8 + rng() * 2.2, sh + 3, 5, mix3(rockDark, rock, 0.35 + rng() * 0.3), 0, 0, rng() * TAU, { segments: 3, jitter: 0.18, cap: true });
      B.octa(sx, sg + sh + 3, sz, 2.4, 5.4, 2.4, k % 3 === 0 ? [1.0, 0.78, 0.42] : [0.42, 0.9, 1.0], 1, 1.25, rng() * TAU);
    }
    B.octa(gx, gy + 34, gz, 3.2, 7, 3.2, [1.0, 0.42, 0.92], 1, 1.7, 0.2);
  } else if (kind === 1) {
    // Needle Gate: two giant tapering pillars + a stone ring around the gate.
    for (const s of [-1, 1]) {
      const cx0 = gx + s * (lr + 24), g0 = wh(cx0, gz) - 4, top0 = gy + lr + 58;
      B.column(cx0, g0, gz, 16, 10, top0 - g0, 6, mix3(rockDark, rock, 0.52), 0, 0, s * 0.7, { segments: 6, jitter: 0.1, topCol: mix3(rock, [0.32, 0.36, 0.46], 0.5), rot: 0.3 });
      B.octa(cx0, top0 + 8, gz, 9, 22, 9, [0.32, 0.8, 1.0], 2, 0.55, s);
      B.box(cx0, gy + 4, gz - 12, 8, 32, 2.2, [1.0, 0.76, 0.4], 1, 1.1, 0.2 + s);
    }
    B.torus(gx, gy, gz, lr + 13, 6.2, 24, 7, mix3(rock, [0.2, 0.34, 0.46], 0.55), 0, 0, 0.4);
    B.torus(gx, gy, gz, lr + 6.4, 1.1, 24, 5, [0.42, 0.9, 1.0], 1, 1.15, 0.9);
    // huge upper shards at the anchor point above the arch
    B.octa(lx, ly, lz, 12, 44, 12, [0.34, 0.82, 1.0], 2, 0.55, 0.3);
    B.octa(lx + 18, ly - 30, lz, 7, 22, 7, [0.8, 0.94, 1.0], 2, 0.5, 0.9, 0.4);
    B.octa(lx - 18, ly - 26, lz, 7, 26, 7, [0.34, 0.82, 1.0], 2, 0.5, 1.5, -0.4);
  } else if (kind === 2) {
    // Hanging Glacier: a shelf spilling from the flank toward the valley gate.
    const side = Math.sign(lx - gx) || 1;
    B.octa(lx, ly + 34, lz, 185, 100, 145, iceB, 2, 0.3, 0.2);
    B.octa(lx - side * 40, ly + 72, lz, 120, 62, 110, iceA, 2, 0.38, 0.8);
    const steps = 6;
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const cx0 = lerp(lx, gx + side * 8, t * 0.86);
      const cy0 = lerp(ly + 56, gy + 52, Math.pow(t, 0.85));
      const rx = lerp(92, 44, t), ry = lerp(62, 34, t), rz = lerp(104, 50, t);
      B.octa(cx0, cy0, lz + Math.sin(k * 1.7) * 14, rx, ry, rz, mix3(iceB, iceC, 0.25 + 0.55 * t), 2, 0.3, k * 1.3, (k % 2 ? 0.35 : -0.35));
      // icicles under each chunk
      for (let j = 0; j < 3; j++) {
        const ix = cx0 + (j - 1) * rx * 0.5, iz = lz + (j % 2 ? 1 : -1) * rz * 0.33;
        B.coneDown(ix, cy0 - ry * 0.55, iz, rx * 0.16, ry * (0.9 + j * 0.35), 5, mix3(iceA, iceC, 0.6), 2, 0.42, k + j * 0.7);
      }
    }
    for (let j = 0; j < 6; j++) {
      const ix = lx + (j - 2.5) * 38, iy = ly + 22, iz = lz + (j % 2 ? 40 : -38);
      B.coneDown(ix, iy, iz, 15 + (j % 3) * 5, 70 + (j % 4) * 26, 5, mix3(iceA, iceC, 0.45), 2, 0.35, j * 1.1);
    }
  } else if (kind === 3) {
    // Red Obelisk: a colossal jagged monolith with glowing seams and floating shards.
    const g0 = wh(lx, lz) - 6, topY = ly + 225, h = topY - g0;
    B.column(lx, g0, lz, 46, 15, h, 5, mix3(rockDark, [0.22, 0.07, 0.05], 0.7), 0, 0, 3.3, { segments: 7, jitter: 0.2, topCol: [0.38, 0.1, 0.07], rot: 0.4 });
    B.column(lx + 12, g0, lz + 8, 26, 4, h * 0.72, 5, [0.18, 0.055, 0.04], 0, 0, 1.1, { segments: 4, jitter: 0.18, cap: false, rot: 1.2 });
    for (let k = 0; k < 6; k++) {
      const a = k * 2.4 + 0.6, yy = g0 + h * (0.28 + k * 0.1), rr = 26 - k * 2.2;
      B.octa(lx + Math.cos(a) * rr, yy, lz + Math.sin(a) * rr, 5.2, 14 + k * 1.5, 5.2, k % 2 ? [1.0, 0.38, 0.2] : [1.0, 0.6, 0.28], 1, 1.35, k * 1.2, a);
    }
    B.octa(lx, topY + 34, lz, 12, 58, 12, [1.0, 0.34, 0.22], 2, 0.8, 0.8, 0.3);
    B.octa(lx + 24, topY + 4, lz + 12, 6, 24, 6, [0.95, 0.3, 0.24], 2, 0.7, 1.9, -0.4);
    B.octa(lx - 26, topY - 16, lz - 10, 5, 18, 5, [1.0, 0.55, 0.3], 2, 0.7, 2.6, 0.5);
    // shards near the gate
    for (let k = 0; k < 3; k++) B.octa(gx + (k - 1) * 46, gy + 46 + k * 18, gz + 8, 5, 16, 5, [1.0, 0.4, 0.24], 2, 0.75, k * 1.4, k * 0.5);
  } else if (kind === 4) {
    // Weeping Wall: frozen cascades beside the gate.
    const side = Math.sign(lx - gx) || 1, wallX = lx + side * 46, baseZ = gz;
    for (let k = 0; k < 8; k++) {
      const zz = baseZ + (k - 3.5) * 22, g0 = wh(wallX, zz) - 4;
      const hh = 150 + Math.sin(k * 1.3 + 0.4) * 36 + (k % 3) * 14;
      B.box(wallX + side * (k % 2 ? 4 : -2), g0 + hh * 0.5, zz, 20, hh, 24, mix3(iceB, iceA, 0.35 + (k % 3) * 0.2), 2, 0.42, k * 0.9, 0, mix3(iceA, iceC, 0.55));
      B.box(wallX - side * 9, g0 + hh * 0.62, zz, 3.2, hh * 0.62, 9, mix3([0.55, 0.92, 1.0], [0.9, 1.0, 1.0], 0.5), 1, 0.9, k * 0.7);
      B.coneDown(wallX - side * 9, g0 + hh * 0.34, zz, 6.5, 24 + k * 3, 5, mix3(iceA, iceC, 0.6), 2, 0.5, k);
      B.octa(wallX, g0 + hh + 12, zz, 11, 26, 11, iceC, 2, 0.5, k * 1.4, 0.3 + k * 0.2);
    }
    B.box(wallX + side * 6, wh(wallX, baseZ) + 108, baseZ, 28, 220, 196, [0.2, 0.5, 0.72], 2, 0.24, 0.5, 0, [0.46, 0.78, 0.94]);
    // small frozen pool below
    B.column(lx - side * 26, wh(lx - side * 26, baseZ) + 1.5, baseZ, 36, 36, 1.4, 12, [0.3, 0.66, 0.84], 4, 0.35, 0.4);
  } else if (kind === 5) {
    // Glass Crown: a floating crown of glass shards and neon rings around the gate.
    const crownCols = [[1.0, 0.36, 0.86], [0.42, 0.72, 1.0], [0.72, 0.44, 1.0], [1.0, 0.56, 0.82]];
    B.torus(gx, gy, gz, lr + 16, 4.4, 30, 7, [0.95, 0.4, 0.9], 2, 0.62, 0.5);
    B.torus(gx, gy, gz, lr + 6.2, 1.2, 30, 5, [0.4, 0.9, 1.0], 1, 1.2, 0.8);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU + 0.12, rr = lr + 26 + (k % 3) * 8;
      const cc = crownCols[k % crownCols.length];
      const px = gx + Math.cos(a) * rr, py = gy + Math.sin(a) * rr;
      const tall = 20 + (k % 4) * 8;
      B.octa(px, py, gz, 10 + (k % 3) * 2, tall, 11, cc, 2, 0.72, k * 0.9, a);
      const rr2 = rr + 18;
      B.octa(gx + Math.cos(a + 0.08) * rr2, gy + Math.sin(a + 0.08) * rr2, gz, 4.2, 7.5, 4.2, k % 2 ? [1.0, 0.82, 0.46] : [0.45, 0.95, 1.0], 1, 1.5, k * 1.1, a);
    }
    // hanging crystal stems below the crown
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * 1.25 + k * 0.42, rr = lr + 18;
      B.coneDown(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr, gz, 6.5, 34 + k * 6, 5, [0.8, 0.5, 1.0], 2, 0.5, k * 0.8);
    }
  } else {
    // Blue Bore: a colossal faceted ice ring with an inner neon halo and jagged wreath.
    B.torus(gx, gy, gz, lr + 15, 10.5, 32, 10, mix3(iceB, iceA, 0.55), 2, 0.5, 0.4);
    B.torus(gx, gy, gz, lr + 5.4, 1.7, 32, 5, [0.45, 0.92, 1.0], 1, 1.35, 0.8);
    B.torus(gx, gy, gz, lr + 26, 1.1, 32, 5, [0.8, 0.96, 1.0], 1, 1.0, 1.4);
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * TAU, rr = lr + 29 + (k % 3) * 7;
      const px = gx + Math.cos(a) * rr, py = gy + Math.sin(a) * rr;
      B.octa(px, py, gz + Math.sin(k * 2.1) * 4, 9 + (k % 3) * 3, 15 + (k % 4) * 6, 10, k % 3 === 0 ? iceC : k % 3 === 1 ? iceA : iceB, 2, 0.45 + (k % 3) * 0.12, k * 1.1, a + Math.PI * 0.25);
    }
    for (let k = 0; k < 6; k++) {
      const a = Math.PI * 1.1 + k * 0.37, rr = lr + 15;
      B.coneDown(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr, gz, 6, 28 + (k % 3) * 12, 5, iceC, 2, 0.5, k * 0.9);
    }
    for (let k = 0; k < 4; k++) {
      const a = 0.4 + k * 1.2, rr = lr + 34;
      B.octa(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr, gz, 5, 18, 5, [0.4, 0.9, 1.0], 1, 1.25, k * 1.3, a);
    }
  }
  return { verts: B.toFloat32(), count: B.n };
}

// ============================================================================ map cache / uploads
const mapCache = new Map();
let currentMapId = -1;
let world = null; // { data, info, terrain, trees, props, meta }

function parseWorldInfo(d, mapId) {
  return {
    id: Math.round(d[0]), difficulty: d[1], theme: Math.round(d[2]), hazardKind: Math.round(d[3]),
    landmarkKind: Math.round(d[4]), seed: d[5], finishZ: d[6], bend: d[7], twist: d[8], width: d[9],
    ridge: d[10], spur: d[11], phase: d[12], wind: d[13], turnMod: d[14], dragMod: d[15], draft: d[16],
    ringSpacing: d[17], hazardCount: Math.round(d[18]), hazardStrength: d[19], landmarkRingIndex: Math.round(d[20]),
    lift: d[21], ringCap: Math.round(d[22]), obsCap: Math.round(d[23]), data: d, meta: MAPS[mapId],
  };
}
function ensureMap(mapId) {
  if (mapCache.has(mapId)) return mapCache.get(mapId);
  const n = wasmWorldData(mapId);
  if (!n) throw new Error(`world_data failed for map ${mapId}`);
  const data = new Float32Array(getOut().subarray(0, 700));
  const info = parseWorldInfo(data, mapId);
  const w = { info, data, meta: MAPS[mapId], terrain: buildTerrainData(info), trees: buildTreeData(info), props: buildPropsData(info) };
  mapCache.set(mapId, w);
  return w;
}
function uploadMap(w) {
  const { terrain, trees, props } = w;
  gl.bindVertexArray(G.terrainVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.terrainVBO); gl.bufferData(gl.ARRAY_BUFFER, terrain.verts, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.terrainIBO); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, terrain.idx, gl.STATIC_DRAW);
  G.terrainCount = terrain.count;
  gl.bindVertexArray(G.treeVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.treeInstBuf); gl.bufferData(gl.ARRAY_BUFFER, trees.inst, gl.STATIC_DRAW);
  G.treeCount = trees.count;
  gl.bindVertexArray(G.propVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.propVBO); gl.bufferData(gl.ARRAY_BUFFER, props.verts, gl.STATIC_DRAW);
  G.propCount = props.count;
  gl.bindVertexArray(null);
}
function activateMap(mapId) {
  const w = ensureMap(mapId);
  uploadMap(w);
  world = w;
  currentMapId = mapId;
}

// ============================================================================ audio
const sound = {
  ctx: null, master: null, noiseBuf: null, windLow: null, windLowGain: null, windHi: null, windHiGain: null,
  rumble: null, rumbleGain: null, muted: !!save.muted,
};
function ensureAudio() {
  if (sound.ctx) { if (sound.ctx.state === "suspended" && !paused) sound.ctx.resume().catch(() => {}); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    const ctx = new Ctx();
    sound.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = sound.muted ? 0 : settings.volume * 0.8;
    master.connect(ctx.destination);
    sound.master = master;
    const len = Math.floor(ctx.sampleRate * 2.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = last * 0.72 + (Math.random() * 2 - 1) * 0.28; d[i] = last; }
    sound.noiseBuf = buf;
    const mkNoise = (type, freq, q, gain) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(f).connect(g).connect(master); src.start();
      return { f, g };
    };
    const low = mkNoise("lowpass", 240, 0.7, 0);
    sound.windLow = low.f; sound.windLowGain = low.g;
    const hi = mkNoise("bandpass", 900, 0.8, 0);
    sound.windHi = hi.f; sound.windHiGain = hi.g;
    const rb = mkNoise("lowpass", 95, 0.9, 0);
    sound.rumble = rb.f; sound.rumbleGain = rb.g;
    audioSetMenu();
  } catch { /* audio unavailable: game keeps running silently */ }
}
function audioSetMenu() {
  if (!sound.ctx) return;
  const t = sound.ctx.currentTime;
  sound.windLowGain?.gain.setTargetAtTime(0.045, t, 0.3);
  sound.windHiGain?.gain.setTargetAtTime(0.006, t, 0.3);
  sound.windLow?.frequency.setTargetAtTime(180, t, 0.3);
  sound.windHi?.frequency.setTargetAtTime(520, t, 0.3);
  sound.rumbleGain?.gain.setTargetAtTime(0, t, 0.2);
}
function audioUpdate(s) {
  if (!sound.ctx) return;
  const t = sound.ctx.currentTime;
  const active = inRun && !menuOpen && s.mode >= 1 && s.mode <= 4 && !summaryOpen;
  const sp = clamp((s.speed - 20) / 110, 0, 1.15);
  const g = active ? sp : 0.06;
  sound.windLowGain?.gain.setTargetAtTime(0.05 + g * 0.34, t, 0.12);
  sound.windHiGain?.gain.setTargetAtTime(0.004 + g * g * 0.23, t, 0.12);
  sound.windLow?.frequency.setTargetAtTime(170 + sp * 540, t, 0.15);
  sound.windHi?.frequency.setTargetAtTime(480 + sp * 1700, t, 0.15);
  const av = active && s.avActive && !s.outran && (s.mode === 1 || s.mode === 2);
  const danger = av ? clamp(1 - Math.max(0, s.avGap) / 150, 0, 1) : 0;
  sound.rumbleGain?.gain.setTargetAtTime(av ? 0.1 + danger * 0.42 : 0, t, av ? 0.25 : 0.5);
  sound.rumble?.frequency.setTargetAtTime(80 + danger * 70, t, 0.3);
}
function audioSuspend() { try { sound.ctx?.suspend(); } catch { /* ignore */ } }
function audioResume() { try { if (sound.ctx) sound.ctx.resume(); } catch { /* ignore */ } }
function applyVolume() { if (sound.master && sound.ctx) sound.master.gain.setTargetAtTime(sound.muted ? 0 : settings.volume * 0.8, sound.ctx.currentTime, 0.04); }
function setMuted(muted) {
  sound.muted = !!muted; save.muted = sound.muted; persist(); applyVolume();
  for (const id of ["btn-sound", "btn-hud-mute"]) {
    const b = $(id); if (!b) continue;
    b.setAttribute("aria-pressed", String(!sound.muted));
    b.classList.toggle("off", sound.muted);
    b.textContent = sound.muted ? "×" : "♪";
  }
}
function tone(freq, dur, type = "sine", gain = 0.1, slide = 0, delay = 0) {
  if (!sound.ctx || sound.muted || !sound.noiseBuf) return;
  try {
    const ctx = sound.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(sound.master); o.start(t); o.stop(t + dur + 0.04);
  } catch { /* ignore */ }
}
function noiseBurst(dur, freq, gain, q = 0.8, slideTo = null, delay = 0) {
  if (!sound.ctx || sound.muted || !sound.noiseBuf) return;
  try {
    const ctx = sound.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = sound.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(sound.master);
    src.start(t, Math.random() * 1.4); src.stop(t + dur + 0.04);
  } catch { /* ignore */ }
}
function audioChime(freq, dur = 0.1, gain = 0.1) { tone(freq, 0.16 + dur, "sine", gain); tone(freq * 1.5, 0.12 + dur * 0.5, "triangle", gain * 0.42, 0, 0.012); }
function audioLandmark() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, "triangle", 0.085, 0, i * 0.055)); noiseBurst(0.45, 2600, 0.06, 1.2); }
function audioBoost() { tone(420, 0.28, "sawtooth", 0.055, 620); noiseBurst(0.3, 700, 0.13, 1.2, 2400); }
function audioWhoosh() { noiseBurst(0.3, 520, 0.16, 1.2, 180); tone(190, 0.22, "sawtooth", 0.032, -80); }
function audioRiser() { noiseBurst(0.6, 300, 0.2, 0.9, 2900); tone(210, 0.55, "triangle", 0.08, 520); tone(315, 0.55, "sine", 0.05, 780, 0.05); }
function audioCrash() { noiseBurst(0.95, 170, 0.55, 0.5, 55); tone(72, 0.65, "sawtooth", 0.24, -42); tone(110, 0.35, "square", 0.08, -70, 0.03); }
function audioFinish() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.55, "triangle", 0.09, 0, i * 0.085)); noiseBurst(0.8, 2400, 0.06, 0.8); }
function audioSecret() { [880, 1109, 1319, 1760].forEach((f, i) => tone(f, 0.32, "sine", 0.075, 0, i * 0.055)); }
function audioAvalanche() { noiseBurst(1.1, 130, 0.4, 0.6, 60); tone(62, 0.9, "sawtooth", 0.16, -14); }
function audioSector(good) { tone(good ? 880 : 330, 0.16, "triangle", 0.075); tone(good ? 1320 : 247, 0.2, "triangle", 0.06, 0, 0.08); }

// ============================================================================ input
const keys = new Set();
let pulseBits = 0;
let touchTuck = false, touchFlare = false;
const pointer = { active: false, id: null, type: "mouse", startX: 0, startY: 0, lastX: 0, lastY: 0, dx: 0, dy: 0 };
const pad = { tuck: false, flare: false, ax: 0, ay: 0, prev: [], connected: false };
const COARSE = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
if (COARSE) document.body.classList.add("touch");

function resetPointer() {
  pointer.active = false; pointer.id = null; pointer.dx = 0; pointer.dy = 0;
  $("joystick")?.classList.add("hidden");
}
const isFormEl = (el) => el && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA");
const isButtonEl = (el) => el && el.tagName === "BUTTON";

window.addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    if (settingsOpen) { e.preventDefault(); closeSettings(); return; }
    if (summaryOpen) { e.preventDefault(); quitToMenu(); return; }
    if (paused) { e.preventDefault(); togglePause(); return; }
    if (inRun && !menuOpen) { e.preventDefault(); togglePause(); return; }
    return;
  }
  if (e.code === "KeyP" && !e.repeat && inRun && !menuOpen && !summaryOpen && !settingsOpen) { e.preventDefault(); togglePause(); return; }
  if (e.code === "KeyR" && !e.repeat && (summaryOpen || (paused && !settingsOpen))) { e.preventDefault(); restartRun(); return; }
  if (e.code === "KeyF" && !e.repeat && summaryOpen) { e.preventDefault(); restartRun(); return; }
  if (summaryOpen) {
    if ((e.code === "Enter" || e.code === "Space") && !isButtonEl(document.activeElement)) { e.preventDefault(); restartRun(); }
    return;
  }
  if (menuOpen) {
    if ((e.code === "Enter" || e.code === "NumpadEnter") && !isButtonEl(document.activeElement) && !isFormEl(document.activeElement)) { e.preventDefault(); startRun({ challenge: selectedChallengeForMenu || null }); }
    return;
  }
  if (paused || settingsOpen || !inRun) return;
  if (isFormEl(e.target)) return;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === "KeyQ") pulseBits |= 4;
  else if (e.code === "KeyE") pulseBits |= 8;
  else if (e.code === "KeyZ") pulseBits |= 16;
  else if (e.code === "KeyC") pulseBits |= 32;
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  keys.clear(); pointer.active = false; pointer.id = null; pointer.dx = pointer.dy = 0;
  touchTuck = false; touchFlare = false;
  $("joystick")?.classList.add("hidden");
});

function bindPointer() {
  const c = G.canvas;
  c.addEventListener("pointerdown", (e) => {
    if (!inRun || paused || summaryOpen || menuOpen || settingsOpen) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.pointerType === "touch") document.body.classList.add("touch");
    pointer.active = true; pointer.id = e.pointerId; pointer.type = e.pointerType || "mouse";
    pointer.startX = pointer.lastX = e.clientX; pointer.startY = pointer.lastY = e.clientY; pointer.dx = 0; pointer.dy = 0;
    try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const joy = $("joystick");
    if (joy) { joy.style.left = `${e.clientX}px`; joy.style.top = `${e.clientY}px`; joy.classList.remove("hidden"); $("joystick-knob").style.transform = "translate(0px,0px)"; }
  });
  c.addEventListener("pointermove", (e) => {
    if (!pointer.active || e.pointerId !== pointer.id) return;
    pointer.lastX = e.clientX; pointer.lastY = e.clientY;
    const scale = e.pointerType === "touch" ? 62 : 96;
    pointer.dx = clamp((e.clientX - pointer.startX) / scale, -1, 1);
    pointer.dy = clamp((pointer.startY - e.clientY) / scale, -1, 1);
    const knob = $("joystick-knob");
    if (knob) knob.style.transform = `translate(${(pointer.dx * 24).toFixed(1)}px, ${(-pointer.dy * 24).toFixed(1)}px)`;
  });
  const end = (e) => {
    if (!pointer.active || (e.pointerId !== undefined && e.pointerId !== pointer.id)) return;
    resetPointer();
  };
  c.addEventListener("pointerup", end);
  c.addEventListener("pointercancel", end);
  c.addEventListener("lostpointercapture", end);
  c.addEventListener("contextmenu", (e) => e.preventDefault());
}
function bindHold(id, set) {
  const el = $(id); if (!el) return;
  const down = (e) => { e.preventDefault(); el.classList.add("is-down"); set(true); try { el.setPointerCapture?.(e.pointerId); } catch { /* ignore */ } };
  const up = (e) => { e.preventDefault(); el.classList.remove("is-down"); set(false); };
  el.addEventListener("pointerdown", down); el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up); el.addEventListener("lostpointercapture", up);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
function bindPulse(id, bit) {
  const el = $(id); if (!el) return;
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault(); el.classList.add("is-down"); pulseBits |= bit;
    setTimeout(() => el.classList.remove("is-down"), 130);
  });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
function initTouchButtons() {
  bindHold("t-tuck", (v) => { touchTuck = v; });
  bindHold("t-flare", (v) => { touchFlare = v; });
  bindPulse("t-roll-l", 4); bindPulse("t-roll-r", 8); bindPulse("t-flip-u", 16); bindPulse("t-flip-d", 32);
}

function activeOverlay() {
  if (settingsOpen) return $("settings");
  if (summaryOpen) return $("over");
  if (paused) return $("pause");
  if (menuOpen) return $("menu");
  return null;
}
function moveFocus(dx, dy) {
  const root = activeOverlay(); if (!root) return;
  const list = [...root.querySelectorAll("button:not([disabled]), input:not([disabled])")].filter((el) => el.offsetParent !== null);
  if (!list.length) return;
  let idx = list.indexOf(document.activeElement);
  if (idx < 0) { list[0].focus({ preventScroll: true }); return; }
  const dir = (dy > 0 || dx > 0) ? 1 : -1;
  idx = (idx + dir + list.length) % list.length;
  list[idx].focus({ preventScroll: true });
}
function pollGamepad() {
  let gp = null;
  try { gp = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected) || null; } catch { /* ignore */ }
  pad.connected = !!gp;
  if (!gp) { pad.tuck = false; pad.flare = false; pad.ax = 0; pad.ay = 0; pad.prev = []; return; }
  const held = (i) => !!gp.buttons?.[i] && (gp.buttons[i].pressed || (gp.buttons[i].value ?? 0) > 0.5);
  const edge = (i) => held(i) && !pad.prev[i];
  const lx = gp.axes?.[0] || 0, ly = gp.axes?.[1] || 0;
  let ax = Math.abs(lx) > 0.16 ? lx : 0, ay = Math.abs(ly) > 0.16 ? -ly : 0;
  if (held(14)) ax = -1; else if (held(15)) ax = 1;
  if (held(12)) ay = 1; else if (held(13)) ay = -1;

  if (menuOpen || summaryOpen || paused || settingsOpen) {
    pad.tuck = false; pad.flare = false; pad.ax = 0; pad.ay = 0;
    if (edge(9)) {
      if (settingsOpen) closeSettings();
      else if (summaryOpen) restartRun();
      else if (paused) togglePause();
      else if (menuOpen) startRun({ challenge: selectedChallengeForMenu || null });
    }
    if (edge(1)) {
      if (settingsOpen) closeSettings();
      else if (paused) togglePause();
      else if (summaryOpen) quitToMenu();
    }
    if (edge(14)) moveFocus(-1, 0); else if (edge(15)) moveFocus(1, 0);
    else if (edge(12)) moveFocus(0, -1); else if (edge(13)) moveFocus(0, 1);
    if (edge(0)) {
      const a = document.activeElement;
      if (a && a !== document.body && (isButtonEl(a) || isFormEl(a))) a.click();
      else if (menuOpen) startRun({ challenge: selectedChallengeForMenu || null });
    }
  } else if (inRun) {
    pad.tuck = held(0); pad.flare = held(1); pad.ax = ax; pad.ay = ay;
    if (edge(4)) pulseBits |= 4; if (edge(5)) pulseBits |= 8;
    if (edge(2)) pulseBits |= 16; if (edge(3)) pulseBits |= 32;
    if (edge(9)) togglePause();
  } else { pad.tuck = false; pad.flare = false; pad.ax = 0; pad.ay = 0; }
  pad.prev = (gp.buttons || []).map((b) => !!b && (b.pressed || (b.value ?? 0) > 0.5));
}

function readFlightInput() {
  let input = 0, ax = 0, ay = 0;
  if (keys.has("Space") || touchTuck || pad.tuck) input |= 1;
  if (keys.has("ShiftLeft") || keys.has("ShiftRight") || touchFlare || pad.flare) input |= 2;
  input |= pulseBits; pulseBits = 0;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) ax -= 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) ax += 1;
  if (keys.has("ArrowUp") || keys.has("KeyW")) ay += 1;
  if (keys.has("ArrowDown") || keys.has("KeyS")) ay -= 1;
  if (pointer.active) { ax += pointer.dx; ay += pointer.dy; }
  ax += pad.ax; ay += pad.ay;
  ax *= settings.sens; ay *= settings.sens;
  if (settings.invertPitch) ay = -ay;
  return { input, ax: clamp(ax, -1, 1), ay: clamp(ay, -1, 1) };
}

// ============================================================================ run / flow state
let menuOpen = true, paused = false, summaryOpen = false, settingsOpen = false, settingsFromPause = false;
let inRun = false, runState = 0, pendingSummary = null, currentRun = null, stateObj = null;
let selectedChallengeForMenu = null;
let worldTime = 0, lastFrame = performance.now();
let flash = 0, glitch = 0, crashAmt = 0, shake = 0, topSpeed = 0;
let hintUntil = 0, sectorChipUntil = 0, lastTelemetryAt = 0;
let fpsCount = 0, fpsAcc = 0, fpsAt = 0, fpsShown = 60, frameMsEma = 16.7, bootHidden = false;
let settingsReturnFocus = null;

const trail = [], particles = [], rivalTrails = [[], [], [], [], []];
const rivalTagEls = [];
const lineDotEls = [];
let cam = null;
const motes = [];
for (let i = 0; i < 110; i++) {
  motes.push({
    ox: (Math.sin(i * 12.9898) * 43758.5453) % 1, oy: (Math.sin(i * 78.233) * 12543.123) % 1,
    oz: (Math.sin(i * 39.425) * 18372.11) % 1, s: 0.5 + ((i * 7) % 10) / 10, ph: i * 1.7,
  });
}

function readRivals() {
  const o = getOut(), out = [];
  for (let i = 0; i < 5; i++) {
    const off = OUT_RIVALS + i * 8;
    out.push({ x: o[off], y: o[off + 1], z: o[off + 2], base: o[off + 3], cur: o[off + 4], rubber: o[off + 5], finishedAt: o[off + 6], phase: o[off + 7] });
  }
  return out;
}

function spawnBurst(x, y, z, color, n, power) {
  for (let i = 0; i < n; i++) {
    if (particles.length > 260) particles.shift();
    const a = Math.random() * TAU, b = (Math.random() - 0.5) * Math.PI, sp = (0.5 + Math.random()) * 16 * power;
    particles.push({
      x, y, z, vx: Math.cos(a) * Math.cos(b) * sp, vy: Math.sin(b) * sp + 2, vz: Math.sin(a) * Math.cos(b) * sp,
      life: 0, max: 0.55 + Math.random() * 0.75, size: (0.45 + Math.random() * 1.15) * power, color: [...color],
    });
  }
}
function updateParticles(dt) {
  if (dt <= 0) return;
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life += dt;
    if (p.life >= p.max) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vx *= 1 - 1.9 * dt; p.vy -= 7.5 * dt; p.vz *= 1 - 1.9 * dt;
  }
}
function sampleTrail(s, allow) {
  if (!allow) return;
  const last = trail[trail.length - 1];
  if (!last || Math.hypot(s.x - last[0], s.y - last[1], s.z - last[2]) > 1.3) {
    trail.push([s.x, s.y, s.z]); if (trail.length > 46) trail.shift();
  }
}
function sampleRivalTrails() {
  const o = getOut();
  for (let i = 0; i < 5; i++) {
    const tr = rivalTrails[i], off = OUT_RIVALS + i * 8;
    const rx = o[off], ry = o[off + 1], rz = o[off + 2], last = tr[tr.length - 1];
    if (!last || Math.hypot(rx - last[0], ry - last[1], rz - last[2]) > 2.2) { tr.push([rx, ry, rz]); if (tr.length > 20) tr.shift(); }
  }
}

// ============================================================================ HUD / menu helpers
const textCache = new Map(), styleCache = new Map(), classCache = new Map();
function setTxt(id, text) { if (textCache.get(id) !== text) { textCache.set(id, text); const el = $(id); if (el) el.textContent = text; } }
function setWidth(id, pct) { const key = id + ":w"; const v = `${pct.toFixed(1)}%`; if (styleCache.get(key) !== v) { styleCache.set(key, v); const el = $(id); if (el) el.style.width = v; } }
function toggleClass(el, cls, on) {
  if (!el) return; const key = (el.id || el.className) + ":" + cls; const val = !!on;
  if (classCache.get(key) !== val) { classCache.set(key, val); el.classList.toggle(cls, val); }
}
function setStyleVar(el, name, val) { if (el) el.style.setProperty(name, val); }

function showFlash(text, tone = "") {
  if (!text) return;
  const el = $("flash"); if (!el) return;
  el.textContent = text; el.dataset.tone = tone;
  el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
}
function clearFlash() {
  const el = $("flash"); if (!el) return;
  el.classList.remove("show"); el.textContent = "";
}
function showHint(text, ms = 3600) {
  const el = $("hint"); if (!el) return;
  el.textContent = text; el.classList.remove("hidden");
  hintUntil = performance.now() + ms;
}

function crashTitle(kind) {
  if (kind === 1) return "Pillar problem";
  if (kind === 2) return "Chopped by a rotor";
  if (kind === 3) return "Skewered on ice";
  if (kind === 4) return "Tower: 1, wingsuit: 0";
  if (kind === 5) return "Buried by the avalanche";
  return "Kissed the mountain";
}
function setupRivalTags() {
  const root = $("rival-tags"); if (!root) return;
  for (let i = 0; i < 5; i++) {
    const el = document.createElement("span");
    el.className = "rival-tag"; el.textContent = RIVALS[i].name;
    const c = RIVALS[i].color; el.style.color = `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
    el.style.transform = "translate(-9999px,-9999px)"; el.style.opacity = "0";
    root.appendChild(el); rivalTagEls.push({ el, lastX: -9999, lastY: -9999, lastO: -1 });
  }
}
function setupLineDots() {
  const root = $("line-dots"); if (!root) return;
  root.innerHTML = ""; for (let i = 0; i < 5; i++) { lineDotEls.push(document.createElement("i")); root.appendChild(lineDotEls[i]); }
}

function raceGapInfo(s) {
  const o = getOut(); let ahead = null, behind = null;
  for (let i = 0; i < 5; i++) {
    const off = OUT_RIVALS + i * 8, rz = o[off + 2], cur = o[off + 4] || 60;
    const dz = s.z - rz; // positive => rival is further down-course (ahead)
    if (dz > 0) { if (!ahead || dz < ahead.dz) ahead = { dz, cur, name: RIVALS[i].name }; }
    else { if (!behind || -dz < -behind.dz) behind = { dz, cur, name: RIVALS[i].name }; }
  }
  if (s.racePos <= 1) {
    if (behind && s.mode !== 6) return { text: `LEAD +${Math.max(0, -behind.dz / Math.max(22, (s.speed + behind.cur) * 0.5)).toFixed(1)}s`, ahead: true };
    return { text: "LEADING THE PACK", ahead: true };
  }
  if (ahead) return { text: `+${(Math.max(0, ahead.dz) / Math.max(22, (s.speed + ahead.cur) * 0.5)).toFixed(1)}s TO ${ahead.name}`, ahead: false };
  return { text: `P${s.racePos} OF ${s.raceTotal || 6}`, ahead: false };
}

function updateRivalTags(s) {
  const o = getOut();
  for (let i = 0; i < 5; i++) {
    const r = rivalTagEls[i]; if (!r) continue;
    let show = s.mode === 3 && !summaryOpen && inRun && cam;
    let sx = 0, sy = 0, op = 0;
    if (show) {
      const off = OUT_RIVALS + i * 8, p = project(o[off], o[off + 1] + 7.5, o[off + 2]);
      if (p && p.z > 5 && p.z < 900 && p.x > -70 && p.x < G.cssW + 70 && p.y > 20 && p.y < G.cssH - 20) {
        sx = p.x; sy = p.y - Math.min(30, Math.max(12, 3.6 * p.scale)); op = o[off + 2] < s.z ? 0.95 : 0.42; show = true;
      } else show = false;
    }
    if (!show) {
      if (r.lastO !== 0) { r.el.style.opacity = "0"; r.lastO = 0; r.el.style.transform = "translate(-9999px,-9999px)"; r.lastX = -9999; }
      continue;
    }
    if (Math.abs(sx - r.lastX) > 0.25 || Math.abs(sy - r.lastY) > 0.25) {
      r.el.style.transform = `translate(${(sx - G.cssW * 0.5).toFixed(1)}px, ${(sy - G.cssH * 0.5).toFixed(1)}px) translate(-50%,-100%)`;
      // translate() percentages refer to the tag itself; position relative to viewport centre because #rival-tags is fixed inset 0.
      r.el.style.left = "50%"; r.el.style.top = "50%";
      r.lastX = sx; r.lastY = sy;
    }
    if (Math.abs(op - r.lastO) > 0.02) { r.el.style.opacity = String(op); r.lastO = op; }
  }
}

function updateHud(s, now) {
  setTxt("h-speed", String(Math.round(s.speed * 3.6)));
  setWidth("speed-fill", clamp((s.speed * 3.6) / 520 * 100, 0, 100));
  setTxt("h-alt", String(Math.max(0, Math.round(s.alt))));
  setTxt("h-score", fmt(s.score));
  setTxt("h-dist", fmt(s.dist));
  setTxt("h-rings", String(s.rings));
  setTxt("h-time", fmt1(s.time));
  // surge
  const surgePct = clamp(s.surge, 0, 1);
  setWidth("surge-fill", surgePct * 100);
  const surgeWrap = document.querySelector(".surge-wrap");
  toggleClass(surgeWrap, "active", s.surgeT > 0);
  setTxt("surge-label", s.surgeT > 0 ? "FLOW SURGE ACTIVE" : s.boostT > 0.05 ? "BOOST GATE" : "FLOW SURGE");
  setTxt("surge-pct", s.surgeT > 0 ? "SURGE" : `${Math.round(surgePct * 100)}%`);
  // recovery / stamina
  const rec = clamp(s.recover, 0, 1);
  setWidth("recover-fill", (1 - rec) * 100);
  setTxt("recover-text", rec > 0.04 ? "RECOVERING" : "READY");
  toggleClass(document.querySelector(".recover-box"), "is-recover", rec > 0.04);
  // low line + chain + ring line
  const low = s.prox > 1.45;
  toggleClass($("low-tag"), "hidden", !low);
  if (low) setTxt("prox-mult", `×${s.prox.toFixed(1)}`);
  const comboOn = s.chain >= 2;
  toggleClass($("combo"), "hidden", !comboOn);
  if (comboOn) setTxt("combo-num", `×${Math.min(s.chain, 8)}`);
  const lineOn = Math.min(5, s.ringLine);
  for (let i = 0; i < lineDotEls.length; i++) toggleClass(lineDotEls[i], "on", i < lineOn);
  // finish cue
  const finishZ = world ? world.info.finishZ : MAPS[currentMapId]?.finishZ || -8600;
  const rem = s.z - finishZ, showFinish = s.mode >= 1 && s.mode <= 4 && rem > -8 && rem < 650;
  toggleClass($("finish-cue"), "hidden", !showFinish);
  if (showFinish) {
    setTxt("finish-cue", rem < 160 ? `FINISH ${Math.max(0, Math.round(rem))} m` : `FINISH AHEAD · ${Math.round(rem)} m`);
    toggleClass($("finish-cue"), "near", rem < 160);
  }
  // ghost delta
  const ghostOn = s.ghostTarget > 0 && s.mode !== 3 && !!currentRun && !currentRun.challenge;
  toggleClass($("ghost-chip"), "hidden", !ghostOn);
  if (ghostOn) {
    const d = s.ghostDelta;
    setTxt("ghost-delta", `${d <= 0 ? "−" : "+"}${Math.abs(d).toFixed(1)}s`);
    toggleClass($("ghost-chip"), "ahead", d < -0.05);
    toggleClass($("ghost-chip"), "behind", d > 0.05);
  }
  // race strip
  const raceOn = s.mode === 3 || (!!currentRun && currentRun.mode === 3 && (s.mode === 5 || s.mode === 6));
  toggleClass($("race-strip"), "hidden", !raceOn);
  if (raceOn) {
    setTxt("race-pos", `P${s.racePos || 6}/${s.raceTotal || 6}`);
    const gi = raceGapInfo(s);
    setTxt("race-gap", gi.text);
    toggleClass($("race-strip"), "leading", (s.racePos || 6) <= 1);
    toggleClass($("race-gap"), "ahead", gi.ahead);
    toggleClass($("race-gap"), "behind", !gi.ahead);
  }
  // avalanche meter
  const avOn = s.mode >= 1 && s.mode <= 4 && s.avActive && !s.outran && (s.mode === 1 || s.mode === 2);
  toggleClass($("avalanche-wrap"), "hidden", !avOn);
  if (avOn) {
    const gap = Math.max(0, s.avGap);
    const riding = s.avRide > 0.22 || (s.avGap > 0 && s.avGap < 90 && s.rideTime > 0.4 && s.avSpeed < s.speed + 2);
    setTxt("avalanche-gap", `${Math.round(gap)} m`);
    setTxt("avalanche-label", riding ? "AVALANCHE · RIDING THE EDGE" : "AVALANCHE");
    setWidth("avalanche-fill", clamp(1 - gap / 170, 0, 1) * 100);
    toggleClass($("avalanche-wrap"), "danger", gap < 55);
    toggleClass($("avalanche-wrap"), "riding", riding && gap >= 55);
  }
  if (sectorChipUntil && now > sectorChipUntil) { toggleClass($("sector-chip"), "hidden", true); sectorChipUntil = 0; }
  if (hintUntil && now > hintUntil) { toggleClass($("hint"), "hidden", true); hintUntil = 0; }
  updateRivalTags(s);
  if (now - lastTelemetryAt > 220) {
    lastTelemetryAt = now;
    const simTxt = `SIM ${Math.max(0, Math.round(simUsEma))} µs`;
    setTxt("tel-sim", simTxt); setTxt("boot-sim", `${Math.max(0, Math.round(simUsEma))} µs/tick`);
    setTxt("tel-fps", `${fpsShown} FPS`);
    setTxt("tel-res", `RES ${(G.RT.w / G.cssW).toFixed(2)}×`);
  }
}

// ============================================================================ events
function handleEvents(ev, s, now) {
  if (!ev) return;
  const pts = Math.round(s.eventValue || 0);
  if (ev & 1) { showFlash(`RING +${fmt(pts)}`, "gold"); spawnBurst(s.x, s.y, s.z, COL.amber, 12, 0.9); audioChime(660 + Math.min(4, s.chain) * 30, 0.07, 0.085); }
  if (ev & 2) { showFlash(`RED GATE +${fmt(pts)}`, "danger"); spawnBurst(s.x, s.y, s.z, COL.red, 20, 1.1); audioChime(505, 0.1, 0.1); audioChime(760, 0.08, 0.05); }
  if (ev & 4) { showFlash(`BOOST GATE +${fmt(pts)}`, "cyan"); spawnBurst(s.x, s.y, s.z, COL.cyan, 22, 1.1); audioBoost(); }
  if (ev & 8) { showFlash(`LANDMARK +${fmt(pts)}`, "gold"); spawnBurst(s.x, s.y, s.z, COL.magenta, 34, 1.55); audioLandmark(); }
  if (ev & 16) { showFlash(`LINE CLEAR +${fmt(pts)}`, "gold"); spawnBurst(s.x, s.y, s.z, COL.amber, 28, 1.35); audioChime(880, 0.14, 0.1); audioChime(1108, 0.12, 0.06, 0, 0.06); }
  if (ev & 32) {
    const low = !!(ev & 512), combo = !!(ev & 1024);
    const val = s.bestTrick > 0 ? s.bestTrick : pts;
    showFlash(low ? `LOW TRICK +${fmt(val)}` : combo ? `COMBO ×2 +${fmt(val)}` : `TRICK +${fmt(val)}`, low ? "mint" : "cyan");
    spawnBurst(s.x, s.y, s.z, low ? COL.mint : COL.cyan, 17, 0.95); audioWhoosh();
  }
  if (ev & 2048) { showFlash(`NEAR MISS +${fmt(pts)}`, "cyan"); audioChime(990, 0.05, 0.055); }
  if (ev & 32768) { showFlash("SECRET FOUND +250", "mint"); spawnBurst(s.x, s.y, s.z, COL.mint, 24, 1.15); audioSecret(); }
  if (ev & 128) { flash = Math.max(flash, 0.42); shake = Math.max(shake, 0.6); spawnBurst(s.x, s.y, s.z, COL.orange, 28, 1.25); audioRiser(); showFlash("FLOW SURGE", "gold"); }
  if (ev & 4096) { flash = Math.max(flash, 0.26); shake = Math.max(shake, 1.1); showFlash("AVALANCHE!", "danger"); audioAvalanche(); }
  if (ev & 8192) { showFlash("OUTRAN THE AVALANCHE +500", "mint"); spawnBurst(s.x, s.y, s.z, COL.ice, 30, 1.3); audioSecret(); }
  if (ev & 65536) { showFlash(`POSITION P${s.racePos}`, "gold"); spawnBurst(s.x, s.y, s.z, COL.gold, 18, 1.0); audioChime(740, 0.09, 0.09); }
  if (ev & 16384) {
    const n = Math.min(3, s.sectorNext || 1);
    const hasTarget = (s.raceTarget > 0) || (s.ghostTarget > 0);
    let text = `SECTOR ${n} ${fmt1(s.lastSectorTime)}s`, tone = "", good = true;
    if (hasTarget) { const d = s.lastSectorSplit; text = `SECTOR ${n} ${signed(d)}s`; tone = d > 0 ? "plus" : "minus"; good = d <= 0; }
    const el = $("sector-chip"); if (el) { el.textContent = text; el.className = `sector-chip ${tone}`; }
    sectorChipUntil = now + 2800;
    audioSector(good);
  }
  if (ev & 256) {
    flash = Math.max(flash, 0.4); shake = Math.max(shake, 0.5);
    spawnBurst(s.x, s.y, s.z, COL.gold, 50, 1.9); audioFinish();
    showFlash(s.mode === 6 && currentRun?.mode === 3 && s.racePos === 1 ? "RACE WON" : "FINISH", "gold");
  }
  if (ev & 64) {
    crashAmt = 1; glitch = 1; flash = Math.max(flash, 0.72); shake = Math.max(shake, 1.6);
    spawnBurst(s.x, s.y, s.z, COL.orange, 58, 1.9); audioCrash();
    showFlash(crashTitle(s.crashKind).toUpperCase(), "danger");
  }
}
// ============================================================================ summary / start / quit / pause
function updateMapCardBest() {
  for (const ref of mapCardRefs) {
    const rec = getMapRec(ref.id);
    const text = rec.runs > 0 ? `BEST ${fmt(rec.score)} · ${fmt(rec.dist)} m` : `NO RUNS YET · ${fmt(260 - MAPS[ref.id].finishZ)} m`;
    if (ref.bestEl.textContent !== text) ref.bestEl.textContent = text;
  }
}
function refreshBestUI() {
  setTxt("best-score", fmt(save.best.score));
  setTxt("best-dist", `${fmt(save.best.dist)} m`);
  setTxt("best-runs", String(save.best.runs));
  updateMapCardBest();
}
function showSummary(s, finished) {
  if (summaryOpen) return;
  summaryOpen = true; paused = false; pendingSummary = null;
  const run = currentRun || { mapId: currentMapId, mode: 1, seed: 0, targetTime: 0, challenge: null };
  const map = MAPS[run.mapId];
  const score = Math.round(s.score || 0), dist = Math.round(s.dist || Math.max(0, -s.z));
  const time = finished ? (s.finishTime > 0 ? s.finishTime : s.time) : s.time;
  const isDaily = !!run.challenge, recordable = run.mode !== 4;
  const prevRec = getMapRec(map.id), prevBestScore = prevRec.score || 0;
  let newBest = false, dailyBest = 0, extraBest = prevBestScore;
  if (recordable) {
    save.best.runs += 1; save.best.dist = Math.max(save.best.dist, dist); save.best.rings = Math.max(save.best.rings, s.rings);
    if (isDaily) {
      const key = run.challenge.kind === "weekly" ? "weekly" : "daily";
      const c = save[key], same = c.date === run.challenge.date;
      const prev = same ? c.best || 0 : 0;
      dailyBest = Math.max(prev, score);
      const hist = Array.isArray(c.history) ? c.history.slice() : [];
      const item = { date: run.challenge.date, best: dailyBest, modifier: run.challenge.modifier.id, mapId: map.id };
      const idx = hist.findIndex((h) => h && h.date === run.challenge.date);
      if (idx >= 0) hist[idx] = item; else hist.push(item);
      save[key] = { date: run.challenge.date, best: dailyBest, history: hist.slice(key === "daily" ? -14 : -8) };
      newBest = score > prev && score > 0; extraBest = dailyBest;
    } else {
      newBest = score > prevBestScore && score > 0;
      save.best.score = Math.max(save.best.score, score);
      const rec = { ...emptyMapRec(), ...prevRec };
      rec.score = Math.max(rec.score, score); rec.dist = Math.max(rec.dist, dist); rec.rings = Math.max(rec.rings, s.rings);
      rec.runs = (rec.runs || 0) + 1; rec.bestTrick = Math.max(rec.bestTrick, s.bestTrick || 0);
      rec.secrets = Math.max(rec.secrets, s.secrets || 0); rec.landmarks = Math.max(rec.landmarks, s.landmarkCount || 0);
      if (finished) rec.finished = true;
      if (finished && run.mode === 1) rec.ghostTime = rec.ghostTime > 0 ? Math.min(rec.ghostTime, time) : time;
      if (run.mode === 3) {
        rec.raceRuns = (rec.raceRuns || 0) + 1;
        if (finished) {
          rec.raceWins = (rec.raceWins || 0) + (s.racePos === 1 ? 1 : 0);
          rec.bestPlace = rec.bestPlace ? Math.min(rec.bestPlace, s.racePos) : s.racePos;
        }
      }
      const target = medalTargets(map);
      const earned = finished ? medalFor(map, score) : null;
      rec.medal = bestMedal(rec.medal || "", earned || "");
      save.maps[map.id] = rec;
      extraBest = Math.max(prevBestScore, score);
      // recompute new best against the previous record before overwriting extraBest
      newBest = score > prevBestScore && score > 0;
    }
    persist();
  }
  // medal copy
  const targets = medalTargets(map);
  const earned = recordable && finished ? medalFor(map, score) : null;
  let medalClass = "none", medalLabel = "NO MEDAL", medalSub = "FINISH TO EARN ONE";
  if (!recordable) { medalClass = "none"; medalLabel = "PRACTICE RUN"; medalSub = "NO RECORDS · NO REWARDS"; }
  else if (!finished) { medalClass = "none"; medalLabel = run.mode === 3 ? "DNF" : "NO MEDAL"; medalSub = run.mode === 3 ? "DID NOT FINISH" : "FINISH TO EARN ONE"; }
  else if (earned) {
    medalClass = earned; medalLabel = `${earned.toUpperCase()} MEDAL`; medalSub = isDaily ? `${run.challenge.kind.toUpperCase()} CHALLENGE` : "CLEAN RUN";
  } else {
    medalClass = "none"; medalLabel = "FINISHED";
    const nextName = score < targets.bronze ? "bronze" : score < targets.silver ? "silver" : "gold";
    const nextAt = targets[nextName];
    medalSub = `NEXT ${nextName.toUpperCase()} AT ${fmt(nextAt)}`;
  }
  $("over-eyebrow").textContent = isDaily ? `${run.challenge.kind.toUpperCase()} CHALLENGE · ${run.challenge.date}` : finished ? "RUN COMPLETE" : "RUN OVER";
  const title = !finished ? crashTitle(s.crashKind)
    : run.mode === 2 ? "Outran the wall" : run.mode === 3 ? (s.racePos === 1 ? "Race won" : "Race complete")
    : run.mode === 4 ? "Zen runout" : "Valley runout";
  $("over-title").textContent = title;
  let note = "";
  if (finished) {
    if (run.mode === 3) note = `${ordinal(s.racePos)} of ${s.raceTotal || 6} · ${map.name} · ${fmtTime(time)}`;
    else if (run.mode === 2) note = `Survived ${map.name} to the line · ${fmtTime(time)}`;
    else if (run.mode === 4) note = `Practice run over ${map.name} · no crash, no records`;
    else note = `Cleared ${map.name} · ${fmtTime(time)}`;
    if (isDaily) note += ` · ${run.challenge.modifier.name} (${run.challenge.modifier.short})`;
  } else {
    note = `${fmt(dist)} m down ${map.name} · ${crashTitle(s.crashKind).toLowerCase()}.${run.mode === 3 ? " Race DNF." : ""}`;
  }
  $("over-note").textContent = note;
  const medalEl = $("over-medal"); medalEl.className = `medal ${medalClass}`;
  $("over-medal-label").textContent = medalLabel; $("over-medal-sub").textContent = medalSub;
  const nb = $("over-newbest"); nb.classList.toggle("hidden", !newBest);
  nb.textContent = isDaily ? "NEW CHALLENGE BEST" : "NEW PERSONAL BEST";
  $("over-score").textContent = fmt(score);
  $("over-best").textContent = isDaily ? `CHALLENGE BEST ${fmt(extraBest)}` : recordable ? (newBest ? `NEW BEST · ${fmt(score)}` : `BEST ${fmt(extraBest)}`) : `BEST ${fmt(prevBestScore)}`;
  $("over-dist").textContent = `${fmt(dist)} m`;
  $("over-top").textContent = `${Math.round(topSpeed)} km/h`;
  $("over-rings").textContent = String(s.rings);
  $("over-time").textContent = `${fmt1(time)} s`;
  $("over-trick").textContent = fmt(s.bestTrick || 0);
  $("over-landmarks").textContent = String(s.landmarkCount || 0);

  // highlights
  const hl = [];
  if (run.mode === 3) hl.push(finished ? `<b>${ordinal(s.racePos)}</b> of ${s.raceTotal || 6}${s.racePos === 1 ? " · race win" : ""}` : "<b>DNF</b> · race over");
  if (!isDaily && run.mode === 1 && run.targetTime > 0) {
    const prior = prevRec.ghostTime > 0 ? prevRec.ghostTime : run.targetTime;
    const d = time - prior;
    hl.push(finished ? (d <= -0.05 ? `Ghost beaten by <b>${Math.abs(d).toFixed(2)}s</b>` : d >= 0.05 ? `Ghost ahead by ${d.toFixed(2)}s` : "Ghost matched") : "Ghost still running");
  }
  if (finished) {
    const sectorBits = [];
    const hasTarget = s.ghostTarget > 0 || (run.mode === 3 && s.raceTarget > 0);
    for (let i = 0; i < 3; i++) {
      if (s.sectorTimes[i] > 0) sectorBits.push(hasTarget && s.sectorSplits[i] >= -0.99 ? `S${i + 1} ${signed(s.sectorSplits[i], 1)}s` : `S${i + 1} ${fmt1(s.sectorTimes[i])}s`);
    }
    if (sectorBits.length) hl.push(`Sectors <b>${sectorBits.join(" / ")}</b>`);
    if (s.outran) hl.push("Avalanche outrun <b>+500</b>");
    else if (run.mode === 2) hl.push("Survived to the line");
  }
  if (s.rideTime > 0.5) hl.push(`Avalanche ride <b>${fmt1(s.rideTime)}s</b>`);
  if (s.landmarkCount > 0) hl.push(`Landmark gate <b>×${s.landmarkCount}</b>`);
  if (s.secrets > 0) hl.push(`Secrets <b>${s.secrets}/4</b>`);
  if (s.lowTricks > 0) hl.push(`Low tricks <b>×${s.lowTricks}</b> +50%`);
  if (s.bestTrick > 0) hl.push(`Best trick <b>${fmt(s.bestTrick)}</b>`);
  if (s.ringLine > 0 && !finished) hl.push(`Ring line <b>${s.ringLine}/5</b>`);
  if (isDaily) hl.push(`${run.challenge.modifier.name} <b>${run.challenge.modifier.short}</b>`);
  if (run.mode === 4) hl.push("Zen practice — records untouched");
  if (!hl.length) hl.push(`${fmt(dist)} m flown`);
  $("over-highlights").innerHTML = hl.map((t) => `<li>${t}</li>`).join("");

  inRun = false; paused = false;
  $("hud").classList.add("hidden"); $("pause").classList.add("hidden"); $("settings").classList.add("hidden");
  clearFlash(); toggleClass($("sector-chip"), "hidden", true); sectorChipUntil = 0;
  $("over").classList.remove("hidden");
  resetPointer(); keys.clear(); touchTuck = false; touchFlare = false;
  updateMapCardBest(); refreshBestUI(); updateMapDetailUI(); renderChallengeChips();
  setTimeout(() => $("btn-again")?.focus({ preventScroll: true }), 50);
  lastFrame = performance.now();
}

function restartRun() {
  if (!currentRun) return;
  const opts = { replay: true };
  startRun(opts);
}

function startRun(opts = {}) {
  if (!core.ready || !G) return;
  let challenge = Object.prototype.hasOwnProperty.call(opts, "challenge") ? opts.challenge : null;
  let mapId, mode, seed;
  if (opts.replay && currentRun) {
    challenge = currentRun.challenge; mapId = currentRun.mapId; mode = currentRun.mode; seed = currentRun.seed;
  } else if (challenge) {
    mapId = challenge.mapId; mode = 1; seed = challenge.seed >>> 0;
  } else {
    mapId = opts.mapId != null ? opts.mapId | 0 : save.selectedMap;
    mode = opts.mode != null ? opts.mode | 0 : save.mode;
    seed = ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  }
  mapId = clamp(mapId, 0, MAPS.length - 1); mode = clamp(mode, 1, 4);
  challenge = challenge || null;
  const map = MAPS[mapId];
  const mod = challenge?.modifier;
  const windMod = mod?.windMod ?? 1, tailwind = mod?.tailwind ?? 0, riskyMult = mod?.riskyMult ?? 1;
  const rec = getMapRec(mapId);
  const targetTime = (!challenge && mode === 1 && rec.ghostTime > 0) ? rec.ghostTime : 0;
  if (mapId !== currentMapId) activateMap(mapId);
  wasmReset(mapId, mode, seed, targetTime, windMod, tailwind, riskyMult);
  currentRun = { mapId, mode, challenge, seed, targetTime, windMod, tailwind, riskyMult, startedAt: performance.now() };
  selectedChallengeForMenu = null;

  // state / overlays
  menuOpen = false; paused = false; summaryOpen = false; settingsOpen = false; settingsFromPause = false; pendingSummary = null; inRun = true;
  $("menu").classList.add("hidden"); $("over").classList.add("hidden"); $("pause").classList.add("hidden"); $("settings").classList.add("hidden");
  $("hud").classList.remove("hidden");
  toggleClass($("sector-chip"), "hidden", true); sectorChipUntil = 0;
  toggleClass($("hint"), "hidden", true); hintUntil = 0;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();

  // run local FX state
  topSpeed = 0; flash = 0; glitch = 0; crashAmt = 0; shake = 0; stateObj = null; runState = 0;
  clearFlash();
  trail.length = 0; particles.length = 0; for (const tr of rivalTrails) tr.length = 0;
  resetPointer(); keys.clear(); touchTuck = false; touchFlare = false; pulseBits = 0;
  // reset HUD caches so each new run paints cleanly
  for (const k of ["h-speed", "h-alt", "h-score", "h-dist", "h-rings", "h-time", "recover-text", "surge-label", "surge-pct", "avalanche-label", "avalanche-gap", "ghost-delta", "race-pos", "race-gap"]) textCache.delete(k);
  classCache.clear();

  setTxt("hud-map", map.name.toUpperCase());
  setTxt("hud-mode", `${MODES[mode].label.toUpperCase()}${challenge ? " · " + challenge.kind.toUpperCase() : ""}`);
  for (let i = 0; i < rivalTagEls.length; i++) { rivalTagEls[i].lastO = -1; rivalTagEls[i].lastX = -9999; rivalTagEls[i].lastY = -9999; }

  // first tick so HUD / camera have fresh state before the first frame
  wasmTick(0, 0, 0, 0.016);
  stateObj = readOut(); runState = stateObj.mode;
  sampleTrail(stateObj, true);
  cam = buildCamera(stateObj, performance.now());
  ensureAudio(); audioResume(); applyVolume();

  const modTxt = mod ? ` · ${mod.name}: ${mod.desc}` : "";
  if (challenge) showHint(`${challenge.kind === "weekly" ? "Weekly" : "Daily"} challenge · ${map.name} · fixed seed ${challenge.seed}${modTxt}`, 6000);
  else if (mode === 1) showHint(`${map.name} · ${map.hazard} · thread rings, skim the deck, land tricks low`, 5000);
  else if (mode === 2) showHint("Survival · the avalanche starts on your tail — stay fast and ride the edge", 5000);
  else if (mode === 3) showHint("Race · six on the grid · beat the pack to the valley floor", 4600);
  else showHint("Zen · no crashes, no avalanche, no records — just fly", 4600);
  lastFrame = performance.now(); G.holdUntil = lastFrame + 1200;
}

function quitToMenu() {
  if (!core.ready || !G) return;
  if (settingsOpen) closeSettings();
  menuOpen = true; paused = false; summaryOpen = false; inRun = false; pendingSummary = null; currentRun = null; selectedChallengeForMenu = null;
  resetPointer(); keys.clear(); touchTuck = false; touchFlare = false;
  $("over").classList.add("hidden"); $("pause").classList.add("hidden"); $("settings").classList.add("hidden"); $("hud").classList.add("hidden");
  $("menu").classList.remove("hidden");
  clearFlash(); toggleClass($("sector-chip"), "hidden", true); sectorChipUntil = 0;
  const mapId = clamp(save.selectedMap, 0, MAPS.length - 1);
  if (mapId !== currentMapId) activateMap(mapId);
  wasmToMenu(mapId, worldTime);
  wasmTick(0, 0, 0, 0.016);
  stateObj = readOut(); runState = stateObj.mode;
  trail.length = 0; particles.length = 0; for (const tr of rivalTrails) tr.length = 0;
  flash = 0; glitch = 0; crashAmt = 0; shake = 0;
  refreshMenuUI();
  audioResume(); audioSetMenu();
  lastFrame = performance.now(); G.holdUntil = lastFrame + 900;
}

function togglePause() {
  if (!inRun || menuOpen || summaryOpen || settingsOpen) return;
  if (stateObj && stateObj.mode >= 5) return;
  paused = !paused;
  $("pause").classList.toggle("hidden", !paused);
  if (paused) {
    $("pause-meta").textContent = `${MAPS[currentRun.mapId].name} · ${MODES[currentRun.mode].label}${currentRun.challenge ? " · " + currentRun.challenge.kind.toUpperCase() : ""} · ${fmt(stateObj?.dist || 0)} m`;
    $("btn-pause-motion").textContent = `REDUCE MOTION: ${isReducedMotion() ? "ON" : "OFF"}`;
    $("btn-pause-motion").setAttribute("aria-pressed", String(isReducedMotion()));
    resetPointer(); keys.clear(); touchTuck = false; touchFlare = false;
    audioSuspend();
    setTimeout(() => $("btn-resume")?.focus({ preventScroll: true }), 30);
  } else {
    audioResume(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  }
  lastFrame = performance.now();
}

// settings sheet
function syncSettingsUI() {
  const s = settings;
  const setVal = (id, v) => { const el = $(id); if (el && el.value !== String(v)) el.value = String(v); };
  const setChk = (id, v) => { const el = $(id); if (el && el.checked !== !!v) el.checked = !!v; };
  setVal("set-sens", s.sens); setChk("set-invert", s.invertPitch); setVal("set-fov", s.fov); setVal("set-dist", s.dist); setVal("set-shake", s.shake); setVal("set-volume", s.volume); setChk("set-motion", isReducedMotion());
  $("set-sens-val").textContent = `${s.sens.toFixed(2)}×`;
  $("set-fov-val").textContent = `${s.fov > 0 ? "+" : ""}${Math.round(s.fov)}°`;
  $("set-dist-val").textContent = `${s.dist.toFixed(2)}×`;
  $("set-shake-val").textContent = `${Math.round(s.shake * 100)}%`;
  $("set-volume-val").textContent = `${Math.round(s.volume * 100)}%`;
  const pm = $("btn-pause-motion"); if (pm) { pm.textContent = `REDUCE MOTION: ${isReducedMotion() ? "ON" : "OFF"}`; pm.setAttribute("aria-pressed", String(isReducedMotion())); }
  document.body.classList.toggle("reduce-motion", isReducedMotion());
}
function applySettings() { applyVolume(); document.body.classList.toggle("reduce-motion", isReducedMotion()); }
function openSettings(fromPause) {
  if (settingsOpen) return;
  settingsReturnFocus = document.activeElement;
  settingsFromPause = !!fromPause;
  settingsOpen = true; syncSettingsUI();
  const pause = $("pause");
  if (pause && !pause.classList.contains("hidden")) { pause.setAttribute("aria-hidden", "true"); pause.removeAttribute("aria-modal"); }
  $("settings").classList.remove("hidden");
  setTimeout(() => $("set-sens")?.focus({ preventScroll: true }), 30);
}
function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false; $("settings").classList.add("hidden");
  const pause = $("pause");
  if (pause && !pause.classList.contains("hidden")) { pause.removeAttribute("aria-hidden"); pause.setAttribute("aria-modal", "true"); }
  if (settingsFromPause) setTimeout(() => $("btn-pause-settings")?.focus({ preventScroll: true }), 20);
  else if (settingsReturnFocus && settingsReturnFocus.isConnected) settingsReturnFocus.focus({ preventScroll: true });
  settingsReturnFocus = null; settingsFromPause = false;
}
function resetSettings() {
  settings = { ...SETTINGS_DEFAULTS }; save.settings = settings; persist(); applySettings(); syncSettingsUI();
}

// ============================================================================ menu rendering
const mapCardRefs = [];
let mapArtSeq = 0;
function mapArtSvg(map) {
  const id = `mg${map.id}_${mapArtSeq++}`;
  const rnd = mulberry32(map.id * 131 + 7);
  const a = map.accent;
  if (map.theme === "city") {
    let bs = "";
    let x = -8;
    for (let i = 0; i < 11; i++) {
      const w = 10 + rnd() * 15, h = 20 + rnd() * 34, y = 64 - h;
      bs += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="rgba(9,13,24,${(0.72 + rnd() * 0.2).toFixed(2)})"/>`;
      for (let k = 0; k < 4; k++) { if (rnd() > 0.35) bs += `<rect x="${(x + 2 + (k % 2) * (w * 0.42)).toFixed(1)}" y="${(y + 4 + Math.floor(k / 2) * (h * 0.34)).toFixed(1)}" width="2.2" height="2.4" fill="${rnd() > 0.5 ? a : "#ffe2a0"}" opacity="${(0.45 + rnd() * 0.5).toFixed(2)}"/>`; }
      x += w + 1.5;
    }
    return `<svg viewBox="0 0 160 64" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1238"/><stop offset="0.55" stop-color="#6b2c66"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><rect width="160" height="64" fill="url(#${id})"/><circle cx="${96 + map.id * 4}" cy="40" r="17" fill="${a}" opacity="0.32"/><rect y="38" width="160" height="26" fill="rgba(8,9,22,0.35)"/>${bs}<rect y="54" width="160" height="10" fill="rgba(5,7,14,0.8)"/><path d="M0 58 H160" stroke="${a}" stroke-width="1" opacity="0.6"/></svg>`;
  }
  if (map.theme === "glacier") {
    let shards = "";
    for (let i = 0; i < 9; i++) {
      const x = 8 + i * 18 + rnd() * 6, h = 22 + rnd() * 34, w = 9 + rnd() * 10;
      shards += `<polygon points="${x - w * 0.5},64 ${x + w * 0.1},${64 - h} ${x + w * 0.6},64" fill="${i % 2 ? "#bff4ff" : "#4fb7e8"}" opacity="${(0.35 + rnd() * 0.45).toFixed(2)}"/><polygon points="${x - w * 0.5},64 ${x + w * 0.1},${64 - h} ${x - w * 0.08},64" fill="#e8fbff" opacity="0.4"/>`;
    }
    return `<svg viewBox="0 0 160 64" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#051b3c"/><stop offset="0.58" stop-color="#13618f"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><rect width="160" height="64" fill="url(#${id})"/><path d="M-10 20 C30 2, 58 34, 94 14 S150 6, 176 24" fill="none" stroke="#7cffd4" stroke-width="3" opacity="0.4"/><path d="M-10 28 C34 10, 62 40, 100 20 S152 16, 176 30" fill="none" stroke="#8aa8ff" stroke-width="2" opacity="0.35"/>${shards}<rect y="54" width="160" height="10" fill="rgba(3,10,24,0.72)"/></svg>`;
  }
  // alpine
  const sunX = 100 + (map.id % 3) * 16 - (map.id === 3 ? 36 : 0);
  const back = `-10,64 18,${30 + (map.id % 2) * 5} 40,46 68,${18 + (map.id % 3) * 4} 92,44 118,${26 + (map.id % 2) * 5} 144,48 170,${28 + (map.id % 2) * 4} 170,64`;
  const front = `-10,64 28,50 54,${38 + (map.id % 3) * 3} 86,54 112,44 138,56 168,42 170,64`;
  const snow = `<polygon points="60,26 68,${18 + (map.id % 3) * 4} 77,30 71,28 67,34 64,29" fill="#f6efe7" opacity="0.72"/><polygon points="110,33 118,${26 + (map.id % 2) * 5} 127,34 121,33 118,38 114,34" fill="#f6efe7" opacity="0.62"/>`;
  const land = map.landmarkKind === "arch" ? `<path d="M126 62 Q136 34 147 62" fill="none" stroke="${a}" stroke-width="3" opacity="0.75"/><path d="M130 62 Q136 46 143 62" fill="none" stroke="#0a101b" stroke-width="2" opacity="0.8"/>`
    : map.landmarkKind === "monolith" ? `<polygon points="114,62 120,26 126,62" fill="#ff6b4a" opacity="0.8"/><polygon points="128,62 133,36 138,62" fill="#ff8b6a" opacity="0.55"/>`
    : map.landmarkKind === "tarn" ? `<ellipse cx="30" cy="57" rx="19" ry="4" fill="${a}" opacity="0.55"/>`
    : map.landmarkKind === "iceCascade" ? `<path d="M118 58 C124 46 132 50 138 42 C142 52 134 58 144 62" fill="none" stroke="${a}" stroke-width="3" opacity="0.7"/>`
    : map.landmarkKind === "glacierTongue" ? `<polygon points="102,42 126,30 140,50 116,58" fill="${a}" opacity="0.5"/>`
    : `<ellipse cx="38" cy="56" rx="16" ry="3.5" fill="${a}" opacity="0.5"/>`;
  return `<svg viewBox="0 0 160 64" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2850"/><stop offset="0.56" stop-color="#8b3c47"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><rect width="160" height="64" fill="url(#${id})"/><circle cx="${sunX}" cy="38" r="15" fill="${a}" opacity="0.55"/><polygon points="${back}" fill="#182036" opacity="0.88"/>${snow}<polygon points="${front}" fill="#0b1323" opacity="0.92"/>${land}<rect y="56" width="160" height="8" fill="rgba(5,8,15,0.55)"/></svg>`;
}
function buildMapCards() {
  const rail = $("map-rail"); if (!rail) return;
  rail.innerHTML = ""; mapCardRefs.length = 0;
  for (const map of MAPS) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "map-card"; btn.dataset.map = String(map.id);
    btn.style.setProperty("--mc", map.accent);
    btn.setAttribute("aria-pressed", "false");
    btn.title = `${map.name} — ${map.tagline} Hazard: ${map.hazard}. Landmark: ${map.landmark}.`;
    let pips = ""; for (let i = 0; i < 5; i++) pips += `<i class="${i < map.difficulty ? "on" : ""}"></i>`;
    btn.innerHTML = `<span class="map-art">${mapArtSvg(map)}<span class="map-num">0${map.id + 1}</span><span class="map-pips" aria-label="Difficulty ${map.difficulty} of 5">${pips}</span></span><span class="map-card-body"><span class="map-name">${map.name}</span><span class="map-tagline-sm">${map.tagline}</span><span class="map-hazard">${map.hazard}</span><span class="map-best"></span></span>`;
    btn.addEventListener("click", () => selectMap(map.id));
    rail.appendChild(btn);
    mapCardRefs.push({ id: map.id, el: btn, bestEl: btn.querySelector(".map-best") });
  }
}
function selectMap(mapId) {
  mapId = clamp(mapId | 0, 0, MAPS.length - 1);
  if (mapId === save.selectedMap && menuOpen) return;
  save.selectedMap = mapId; persist(); selectedChallengeForMenu = null;
  if (core.ready && G) {
    if (mapId !== currentMapId) activateMap(mapId);
    if (menuOpen) { wasmToMenu(mapId, worldTime); wasmTick(0, 0, 0, 0.016); stateObj = readOut(); runState = stateObj.mode; trail.length = 0; }
  }
  refreshMenuUI();
}
function setMode(mode) {
  if (typeof mode === "string") {
    const map = { descent: 1, survival: 2, race: 3, zen: 4 };
    mode = map[mode.trim().toLowerCase()] ?? Number(mode);
  }
  mode = clamp(mode | 0, 1, 4);
  save.mode = mode; persist(); refreshMenuUI();
}
function updateMapDetailUI() {
  const map = MAPS[clamp(save.selectedMap, 0, MAPS.length - 1)];
  $("map-tagline").textContent = map.tagline;
  $("map-hazard").textContent = `Hazard · ${map.hazard}`;
  $("map-landmark").textContent = `Landmark · ${map.landmark}`;
  const detail = document.querySelector(".map-detail"); if (detail) detail.style.setProperty("--mc", map.accent);
  const rec = getMapRec(map.id), len = 260 - map.finishZ;
  $("map-best-score").textContent = fmt(rec.score);
  const fill = clamp((rec.dist || 0) / len, 0, 1) * 100;
  $("map-best-fill").style.width = `${fill.toFixed(1)}%`;
  const bits = [];
  bits.push(rec.runs > 0 ? `Best ${fmt(rec.dist)} / ${fmt(len)} m` : `No runs yet · ${fmt(len)} m course`);
  if (rec.runs > 0) bits.push(`${rec.runs} run${rec.runs === 1 ? "" : "s"}`);
  if (rec.medal) bits.push(rec.medal.toUpperCase());
  if (rec.ghostTime > 0) bits.push(`ghost ${fmtTime(rec.ghostTime)}`);
  if (rec.bestPlace) bits.push(`race P${rec.bestPlace}`);
  $("map-record-note").textContent = bits.join(" · ");
  for (const ref of mapCardRefs) { const on = ref.id === map.id; ref.el.classList.toggle("is-on", on); ref.el.setAttribute("aria-pressed", String(on)); }
}
function updateModeUI() {
  const mode = clamp(save.mode, 1, 4), meta = MODES[mode], map = MAPS[clamp(save.selectedMap, 0, MAPS.length - 1)];
  for (const b of document.querySelectorAll(".mode-btn")) { const on = Number(b.dataset.mode) === mode; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
  $("mode-desc").textContent = meta.desc;
  $("launch-label").innerHTML = `${meta.launch} <i>${meta.glyph}</i>`;
  $("launch-kicker").textContent = `READY ON ${map.name.toUpperCase()}`;
  const rec = getMapRec(map.id);
  let info = `${map.name} · ${meta.label} · ${fmt(260 - map.finishZ)} m · difficulty ${"●".repeat(map.difficulty)}${"○".repeat(5 - map.difficulty)}`;
  if (mode === 1 && rec.ghostTime > 0) info += ` · ghost ${fmtTime(rec.ghostTime)} to beat`;
  else if (mode === 3) info += " · 6 racers";
  else if (mode === 4) info += " · no records";
  else if (mode === 2) info += " · wall starts at 150 m";
  $("launch-info").textContent = info;
}
function renderChallengeChips() {
  const d = dailyEntry(), w = weeklyEntry();
  const dMap = MAPS[d.mapId], wMap = MAPS[w.mapId];
  const dBest = save.daily.date === d.date ? save.daily.best || 0 : 0;
  const wBest = save.weekly.date === w.date ? save.weekly.best || 0 : 0;
  const db = $("btn-daily"), wb = $("btn-weekly");
  if (db) {
    db.innerHTML = `<b>DAILY</b> ${d.date.slice(5)} · ${dMap.name} · <em>${d.modifier.name} (${d.modifier.short})</em>${dBest ? ` · ${fmt(dBest)}` : ""}`;
    db.title = `Play Daily ${d.date} — ${dMap.name}, fixed seed ${d.seed}, ${d.modifier.name}: ${d.modifier.desc}`;
  }
  if (wb) {
    wb.innerHTML = `<b>WEEKLY</b> ${w.date.split("-")[1]} · ${wMap.name} · <em>${w.modifier.name} (${w.modifier.short})</em>${wBest ? ` · ${fmt(wBest)}` : ""}`;
    wb.title = `Play Weekly ${w.date} — ${wMap.name}, fixed seed ${w.seed}, ${w.modifier.name}: ${w.modifier.desc}`;
  }
}
function refreshMenuUI() {
  refreshBestUI(); updateMapDetailUI(); updateModeUI(); renderChallengeChips();
  const wasm = $("boot-wasm"); if (wasm && core.bytes) wasm.textContent = `Blood 0.0.25 · ${Math.max(1, Math.round(core.bytes / 1024))} KB`;
  const sim = $("boot-sim"); if (sim) sim.textContent = `${Math.max(0, Math.round(simUsEma))} µs/tick`;
}

// ============================================================================ camera / projection
function vecNorm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function lookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
  ]);
}
function mul4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function buildCamera(s, now) {
  const reduced = isReducedMotion(), calm = reduced ? 0.18 : 1;
  const idle = menuOpen || s.mode === 0;
  const speedT = clamp((s.speed - 25) / 85, 0, 1);
  const cp = Math.cos(s.pitch || 0);
  const fx = Math.sin(s.yaw || 0) * cp, fy = Math.sin(s.pitch || 0), fz = -Math.cos(s.yaw || 0) * cp;
  // player frame
  let rx = -fz, ry = 0, rz = fx; let rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  let ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; let ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  const bank = (s.roll || 0) * (reduced ? 0.1 : 0.34) + (idle ? Math.sin(now * 0.00024) * 0.06 * calm : 0);
  const cb = Math.cos(bank), sb = Math.sin(bank);
  const r2x = rx * cb + ux * sb, r2y = ry * cb + uy * sb, r2z = rz * cb + uz * sb;
  const u2x = ux * cb - rx * sb, u2y = uy * cb - ry * sb, u2z = uz * cb - rz * sb;
  const crash = s.mode === 5;
  const crashPull = crash ? clamp(((pendingSummary ? now - pendingSummary.start : 700) / 700), 0, 1) * 12 : 0;
  const dist = (idle ? 19.0 + Math.sin(now * 0.00025) * 2.4 : 10.8 + speedT * 4.6) * settings.dist + crashPull;
  const height = (idle ? 8.4 : 3.2 + speedT * 0.45) * Math.sqrt(settings.dist) + crashPull * 0.1;
  const sh = shake * 0.55 * calm * settings.shake;
  const n1 = Math.sin(now * 0.047) * sh, n2 = Math.cos(now * 0.039) * sh;
  const camPos = [
    s.x - fx * dist + u2x * height + r2x * (0.65 + n1),
    s.y - fy * dist + u2y * height + r2y * (0.65 + n2) + (idle ? 28 : 0),
    s.z - fz * dist + u2z * height + r2z * (0.65 + n1 * 0.6),
  ];
  // keep the chase camera above the Blood terrain
  if (core.ready) {
    const g = wasmHeight(currentMapId, camPos[0], camPos[2]) + 3.2;
    if (camPos[1] < g) camPos[1] = g;
  }
  const lookAhead = idle ? 46 : crash ? 4 : 20 + speedT * 15 + (s.surgeT > 0 ? 4 : 0);
  const target = [s.x + fx * lookAhead + (idle ? Math.sin(now * 0.00019) * 18 : 0), s.y + fy * lookAhead + (idle ? 52 : 1.15), s.z + fz * lookAhead];
  const fwd = vecNorm([target[0] - camPos[0], target[1] - camPos[1], target[2] - camPos[2]]);
  const rollMix = idle ? 0.22 * calm : reduced ? 0.12 : 0.58;
  let up = vecNorm([u2x * rollMix, 1 - rollMix + u2y * rollMix, u2z * rollMix]);
  const right = vecNorm([fwd[1] * up[2] - fwd[2] * up[1], fwd[2] * up[0] - fwd[0] * up[2], fwd[0] * up[1] - fwd[1] * up[0]]);
  const trueUp = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  let fovDeg = (idle ? 58 : 62 + speedT * 24 + (s.surgeT > 0 ? 7 : 0) + (s.trickActive ? 2 : 0)) + settings.fov;
  if (reduced) fovDeg = 58 + (fovDeg - 62) * 0.55;
  fovDeg = clamp(fovDeg, 42, 104);
  const fov = (fovDeg * Math.PI) / 180;
  const aspect = G.cssW / G.cssH;
  return { pos: camPos, fwd, right, up: trueUp, aspect, tanHalf: Math.tan(fov / 2), fov, speedT, roll: bank };
}
function project(x, y, z) {
  const c = cam; if (!c) return null;
  const dx = x - c.pos[0], dy = y - c.pos[1], dz = z - c.pos[2];
  const zc = dx * c.fwd[0] + dy * c.fwd[1] + dz * c.fwd[2];
  if (zc < 0.85) return null;
  const xc = dx * c.right[0] + dy * c.right[1] + dz * c.right[2];
  const yc = dx * c.up[0] + dy * c.up[1] + dz * c.up[2];
  const inv = 1 / (zc * c.tanHalf);
  return { x: (xc * inv / c.aspect * 0.5 + 0.5) * G.cssW, y: (0.5 - yc * inv * 0.5) * G.cssH, z: zc, scale: G.cssH / (2 * zc * c.tanHalf) };
}

// ============================================================================ dynamic FX batch
function fxReset() { G.fxCount = 0; }
function fxPush(px, py, u, v, col, style, param) {
  if (G.fxCount >= FX_MAX_VERTS) return;
  const o = G.fxCount * FX_STRIDE, a = G.fxData;
  a[o] = (px / G.cssW) * 2 - 1; a[o + 1] = 1 - (py / G.cssH) * 2;
  a[o + 2] = u; a[o + 3] = v;
  a[o + 4] = col[0]; a[o + 5] = col[1]; a[o + 6] = col[2]; a[o + 7] = col[3];
  a[o + 8] = style; a[o + 9] = param;
  G.fxCount++;
}
function fxQuadUV(p, uv, col, style, param) {
  for (const k of [0, 1, 2, 0, 2, 3]) fxPush(p[k][0], p[k][1], uv[k][0], uv[k][1], col, style, param);
}
function fxGlow(x, y, r, col, style = 1, param = 1) {
  fxQuadUV([[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]], [[-1, -1], [1, -1], [1, 1], [-1, 1]], col, style, param);
}
function fxRect(cx, cy, hw, hh, rot, col, style, param) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const ax = hw * c, ay = hw * s, bx = -hh * s, by = hh * c;
  fxQuadUV([
    [cx - ax - bx, cy - ay - by], [cx + ax - bx, cy + ay - by], [cx + ax + bx, cy + ay + by], [cx - ax + bx, cy - ay + by],
  ], [[-1, -1], [1, -1], [1, 1], [-1, 1]], col, style, param);
}
function fxRibbon(p0, p1, hw0, hw1, col0, col1, style, param) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
  const A = [p0[0] + nx * hw0, p0[1] + ny * hw0], B = [p0[0] - nx * hw0, p0[1] - ny * hw0];
  const C = [p1[0] - nx * hw1, p1[1] - ny * hw1], D = [p1[0] + nx * hw1, p1[1] + ny * hw1];
  fxPush(A[0], A[1], -1, 0, col0, style, param); fxPush(B[0], B[1], 1, 0, col0, style, param); fxPush(C[0], C[1], 1, 1, col1, style, param);
  fxPush(A[0], A[1], -1, 0, col0, style, param); fxPush(C[0], C[1], 1, 1, col1, style, param); fxPush(D[0], D[1], -1, 1, col1, style, param);
}

const HAZARD_STYLE = { 1: { c: "shear", label: "shear" }, 3: { c: "rockfall" }, 4: { c: "gust" }, 5: { c: "canyon" }, 6: { c: "icefall" } };

function buildFx(s, now, dt) {
  fxReset();
  const o = getOut();
  const c = cam;
  if (!c) return;
  const theme = world ? world.info.theme : 0;
  const hzKind = world ? world.info.hazardKind : 0;
  const mapId = currentMapId;

  // ---- avalanche wall + powder whiteout (drawn first, behind everything else in the additive batch)
  if (s.mode >= 1 && s.mode <= 4 && s.avActive && !s.avOutran && (s.mode === 1 || s.mode === 2)) {
    // Screen-space powder spilling in from the top and edges as the wall closes in.
    const prox = clamp(1 - Math.max(0, s.avGap) / 165, 0, 1);
    if (prox > 0.02) {
      fxQuadUV([[0, 0], [G.cssW, 0], [G.cssW, G.cssH], [0, G.cssH]], [[0, 0], [1, 0], [1, 1], [0, 1]], col4([0.78, 0.9, 1.0], 0.92), 12, prox);
    }
  }
  if (s.mode >= 1 && s.mode <= 4 && s.avActive && !s.avOutran && (s.mode === 1 || s.mode === 2) && s.avGap > -26 && s.avGap < 1100) {
    const frontZ = s.z + s.avGap;
    let rx = c.right[0], rz = c.right[2]; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    const drawWall = (zOff, wScale, hScale, alpha, density) => {
      const fz = frontZ + zOff, x0 = wasmCenter(mapId, fz), gnd = wasmHeight(mapId, x0, fz);
      const baseY = gnd - 28, topY = Math.max(gnd + 245 * hScale, s.y + 175);
      const hw = 380 * wScale;
      const P = (side, y) => [x0 + rx * hw * side, y, fz + rz * hw * side];
      const p0 = project(...P(-1, baseY)), p1 = project(...P(1, baseY)), p2 = project(...P(1, topY)), p3 = project(...P(-1, topY));
      if (!p0 || !p1 || !p2 || !p3) return;
      fxQuadUV([[p0.x, p0.y], [p1.x, p1.y], [p2.x, p2.y], [p3.x, p3.y]], [[0, 0], [1, 0], [1, 1], [0, 1]], col4([0.74, 0.86, 1.0], alpha), 9, density);
    };
    drawWall(0, 1.0, 1.0, 0.74, 0.86);
    drawWall(-16, 0.72, 0.86, 0.5, 0.82);
    drawWall(-30, 0.46, 0.68, 0.36, 0.78);
  }

  // ---- hazard zones
  for (let i = 0; i < 10; i++) {
    const off = OUT_HAZARDS + i * 6, hx = o[off], hy = o[off + 1], hz = o[off + 2], hr = o[off + 3], hw = o[off + 5];
    if (hz > s.z + 80 || hz < s.z - 1250) continue;
    if (hzKind === 0 || hzKind === 2) {
      const thermal = hzKind === 0, col = thermal ? COL.thermal : COL.sink, r = hr || 74;
      const base = project(hx, hy + 4, hz);
      if (base) fxGlow(base.x, base.y, Math.max(12, r * base.scale * 1.35), col4(col, 0.15), 1, 1.05);
      let rx = c.right[0], rz = c.right[2]; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const colQuad = (w, bot, top, alpha, param) => {
        const P = (side, y) => [hx + rx * w * side, y, hz + rz * w * side];
        const p0 = project(...P(-1, bot)), p1 = project(...P(1, bot)), p2 = project(...P(1, top)), p3 = project(...P(-1, top));
        if (!p0 || !p1 || !p2 || !p3) return;
        fxQuadUV([[p0.x, p0.y], [p1.x, p1.y], [p2.x, p2.y], [p3.x, p3.y]], [[0, 0], [1, 0], [1, 1], [0, 1]], col4(col, alpha), 8, param);
      };
      colQuad(r * 1.25, hy - 8, hy + 175, 0.5, thermal ? 1 : -1);
      colQuad(r * 0.62, hy - 4, hy + 140, 0.42, thermal ? 1 : -1);
      const capt = project(hx, hy + 176, hz);
      if (capt) fxGlow(capt.x, capt.y, Math.max(8, r * capt.scale * 0.32), col4(thermal ? [1, 0.8, 0.5] : [0.7, 0.9, 1], 0.32), 1, 1.1);
    } else {
      const style = HAZARD_STYLE[hzKind] || HAZARD_STYLE[1];
      const col = COL[style.c] || COL.shear;
      const dir = i % 2 === 0 ? 1 : -1, width = hw || 64;
      const centerP = project(hx, hy, hz);
      if (centerP) fxGlow(centerP.x, centerP.y, Math.max(20, 120 * centerP.scale), col4(col, 0.055), 1, 1.05);
      // translucent wind-gate curtain: makes the corridor zone readable from far away
      {
        let rx = c.right[0], rz = c.right[2]; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
        const gw = 155, gh = 66;
        const P = (side, yy) => [hx + rx * gw * side, hy + yy, hz + rz * gw * side];
        const q0 = project(...P(-1, -gh)), q1 = project(...P(1, -gh)), q2 = project(...P(1, gh)), q3 = project(...P(-1, gh));
        if (q0 && q1 && q2 && q3) {
          const gateFade = clamp(1 - (q0.z - 650) / 500, 0.15, 1);
          fxQuadUV([[q0.x, q0.y], [q1.x, q1.y], [q2.x, q2.y], [q3.x, q3.y]], [[0, 0], [1, 0], [1, 1], [0, 1]], col4(col, 0.42 * gateFade), 11, dir);
        }
      }
      for (let k = 0; k < 13; k++) {
        const h1 = hash2(i + 1.3, k + 3.1), h2 = hash2(i + 4.7, k + 7.3), h3 = hash2(i + 9.1, k + 1.7);
        const travel = 390;
        const raw = ((h1 + worldTime * 0.42 * (0.5 + h3 * 0.5)) % 1 + 1) % 1;
        const x0 = hx - travel * 0.5 + raw * travel;
        const len = 44 + h2 * 75;
        const x1 = x0 + dir * len;
        const y0 = hy - 62 + h2 * 150 + Math.sin(worldTime * 1.3 + k * 1.7 + i) * 6;
        const y1 = y0 + Math.sin(k * 1.9 + i * 0.7 + worldTime * 0.5) * 10;
        const z0 = hz + (h3 * 2 - 1) * width * 0.92;
        const z1 = z0 + (h1 - 0.5) * 14;
        const p0 = project(x0, y0, z0), p1 = project(x1, y1, z1);
        if (!p0 || !p1 || p0.z > 1050) continue;
        const fade = clamp(1 - (p0.z - 600) / 500, 0.15, 1);
        const alpha = (0.26 + h2 * 0.22) * fade * (0.72 + 0.28 * Math.sin(worldTime * 2.2 + k + i * 1.3));
        const w0 = clamp(p0.scale * 1.2, 1.0, 4.6), w1 = w0 * 0.35;
        fxRibbon([p0.x, p0.y], [p1.x, p1.y], w0, w1, col4(col, alpha), col4(col, alpha * 0.12), 7, h1 * 6.283 + k * 0.7);
      }
    }
  }

  // ---- finish gate glow + landmark gate beacon
  if (world) {
    const fz = world.info.finishZ, fcx = wasmCenter(mapId, fz), fgy = wasmHeight(mapId, fcx, fz);
    const fp = project(fcx, fgy + 120, fz);
    if (fp) fxGlow(fp.x, fp.y, clamp(150 * fp.scale, 26, 190), col4(COL.cyan, 0.085), 1, 1.1);
    const lmX = o[OUT_LANDMARK + 3], lmY = o[OUT_LANDMARK + 4], lmZ = o[OUT_LANDMARK + 5], lmK = Math.round(o[OUT_LANDMARK + 7]);
    const lp = project(lmX, lmY, lmZ);
    if (lp) {
      const lc = [COL.gold, [0.4, 0.86, 1], [0.5, 0.95, 1], [1.0, 0.36, 0.22], [0.5, 0.92, 1], [1.0, 0.42, 0.9], [0.44, 0.9, 1.0]][clamp(lmK, 0, 6)];
      const r = clamp(34 * lp.scale, 24, 190);
      fxGlow(lp.x, lp.y, r * 1.8, col4(lc, 0.085), 1, 1.1);
      fxGlow(lp.x, lp.y, r * 0.7, col4(mix3(lc, [1, 1, 1], 0.35), 0.16), 1, 1.0);
    }
  }

  // ---- rings / gates (32 slots, only those from ringNext onward and ahead)
  const ringNext = s.ringNext;
  for (let i = 0; i < 32; i++) {
    if (i < ringNext) continue;
    const off = OUT_RINGS + i * 6, rx = o[off], ry = o[off + 1], rz = o[off + 2], rr = o[off + 3], kind = Math.round(o[off + 4]);
    if (rz > s.z + 34) continue;
    const ahead = s.z - rz; if (ahead > 1800) continue;
    const p = project(rx, ry, rz); if (!p || p.z < 4) continue;
    const pr = rr * p.scale; if (pr < 0.7 || pr > G.cssH * 3.6) continue;
    const base = [COL.normal, COL.risky, COL.boost, COL.landmark][clamp(kind, 0, 3)];
    const isNext = i === ringNext;
    const pulse = isNext ? 1.0 + 0.28 * Math.sin(worldTime * 6.5) : 0.8;
    const fogFade = clamp(1 - (ahead - 900) / 1000, 0.12, 1);
    const inten = (kind === 3 ? 1.18 : 1.0) * pulse * fogFade;
    fxGlow(p.x, p.y, pr * 2.4, col4(base, 0.06 * inten), 1, 1.1);
    if (isNext) fxGlow(p.x, p.y, pr * 1.15, col4(base, 0.045 * inten), 1, 1.0);
    const half = pr / 0.62;
    fxRect(p.x, p.y, half, half, 0, col4(mix3(base, [1, 1, 1], 0.04), 0.86 * inten), 0, kind + worldTime * 0.5 + (isNext ? 1.7 : 0));
  }

  // ---- rotors (blades rotate exactly as Blood's collision test: phase + runTime * spin)
  for (let i = 0; i < 40; i++) {
    const off = OUT_OBS + i * 8, kind = Math.round(o[off + 7]);
    if (kind !== 1) continue;
    const oz = o[off + 2]; if (oz > s.z + 24 || oz < s.z - 1350) continue;
    const ox = o[off], oy = o[off + 1], rad = o[off + 3], phase = o[off + 5], spin = o[off + 6];
    const pc = project(ox, oy, oz); if (!pc || pc.z < 4) continue;
    const sr = rad * pc.scale; if (sr < 1 || sr > G.cssH * 3.0) continue;
    const fade = clamp(1 - (pc.z - 700) / 1000, 0.08, 1);
    fxGlow(pc.x, pc.y, sr * 1.7, col4(COL.rotor, 0.07 * fade), 1, 1.0);
    fxGlow(pc.x, pc.y, sr * 0.34, col4([1, 0.55, 0.75], 0.36 * fade), 1, 1.2);
    const a0 = phase + s.time * spin;
    for (let k = 0; k < 3; k++) {
      const ang = a0 + k * (TAU / 3);
      const pe = project(ox + Math.cos(ang) * rad, oy + Math.sin(ang) * rad, oz);
      if (!pe) continue;
      fxRibbon([pc.x, pc.y], [pe.x, pe.y], Math.max(1.3, sr * 0.055), Math.max(0.6, sr * 0.018), col4(COL.rotor, 0.5 * fade), col4([1, 0.55, 0.8], 0.1 * fade), 5, phase + k * 0.8);
    }
  }

  // ---- race rivals with contrails + wingsuit silhouettes
  if (s.mode === 3 || (s.mode === 5 && currentRun?.mode === 3)) {
    for (let i = 0; i < 5; i++) {
      const off = OUT_RIVALS + i * 8, rx = o[off], ry = o[off + 1], rz = o[off + 2];
      if (rz > s.z + 150 || rz < s.z - 1800) continue;
      const rc = RIVALS[i].color, tr = rivalTrails[i];
      if (tr.length > 1) {
        for (let k = 1; k < tr.length; k++) {
          const a = project(tr[k - 1][0], tr[k - 1][1], tr[k - 1][2]), b = project(tr[k][0], tr[k][1], tr[k][2]);
          if (!a || !b) continue;
          const t0 = k / tr.length, t1 = (k + 1) / tr.length;
          const w0 = clamp(a.scale * 0.55, 0.7, 3.4) * (0.5 + t0), w1 = clamp(b.scale * 0.55, 0.7, 3.4) * (0.5 + t1);
          fxRibbon([a.x, a.y], [b.x, b.y], w0, w1, col4(rc, 0.05 + t0 * 0.24), col4(rc, 0.05 + t1 * 0.24), 2, 0);
        }
      }
      const p = project(rx, ry, rz);
      if (!p || p.z < 4 || p.z > 1250) continue;
      const size = clamp(3.7 * p.scale, 4.5, 32);
      fxGlow(p.x, p.y, size * 2.3, col4(rc, 0.12), 1, 1.1);
      fxRect(p.x, p.y, size * 1.25, size * 1.02, 0, col4(rc, 0.88), 3, 0.15);
    }
  }

  // ---- secrets (uncollected)
  for (let i = 0; i < 4; i++) {
    const off = OUT_SECRETS + i * 4; if (o[off + 3] > 0.5) continue;
    const sz = o[off + 2]; if (sz > s.z + 70 || sz < s.z - 1200) continue;
    const p = project(o[off], o[off + 1], sz); if (!p || p.z < 3) continue;
    const pulse = 0.76 + 0.24 * Math.sin(worldTime * 3.2 + i * 1.7);
    const rad = clamp(4.4 * p.scale, 8, 34) * pulse;
    const sc = [0.62, 1.0, 0.92];
    fxGlow(p.x, p.y, rad * 2.9, col4(sc, 0.095 * pulse), 1, 1.0);
    fxRect(p.x, p.y, rad, rad * 1.12, worldTime * 0.5 + i, col4(sc, 0.95), 10, i * 0.7);
  }

  // ---- player ribbon trail
  if (trail.length > 1) {
    const proj = trail.map((q) => project(q[0], q[1], q[2]));
    const menuDim = menuOpen ? 0.38 : 1;
    for (let i = 1; i < trail.length; i++) {
      const a = proj[i - 1], b = proj[i]; if (!a || !b) continue;
      const nearFade = clamp((Math.min(a.z, b.z) - 7) / 16, 0, 1); if (nearFade <= 0) continue;
      if (Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y)) > Math.max(G.cssW, G.cssH) * 2.3) continue;
      const t0 = (i - 1) / (trail.length - 1), t1 = i / (trail.length - 1);
      const w0 = (0.4 + t0 * 1.15) * clamp(a.scale * 0.75, 1.5, 8.5) * nearFade;
      const w1 = (0.4 + t1 * 1.15) * clamp(b.scale * 0.75, 1.5, 8.5) * nearFade;
      const cA0 = mix3(COL.cyan, COL.orange, smoothstep(0.55, 1, t0)), cA1 = mix3(COL.cyan, COL.orange, smoothstep(0.55, 1, t1));
      const a0 = (0.24 + 0.3 * t0) * nearFade * menuDim, a1 = (0.24 + 0.3 * t1) * nearFade * menuDim;
      fxRibbon([a.x, a.y], [b.x, b.y], w0, w1, col4(cA0, a0), col4(cA1, a1), 2, 0);
    }
  }

  // ---- burst particles
  for (let i = 0; i < particles.length; i++) {
    const pt = particles[i], pr = project(pt.x, pt.y, pt.z); if (!pr) continue;
    const lf = 1 - pt.life / pt.max;
    const size = Math.max(2, pt.size * clamp(pr.scale * 1.2, 4, 26));
    fxGlow(pr.x, pr.y, size, col4(pt.color, lf * 0.95), 6, 1);
  }

  // ---- drifting snow / embers / ice motes around the camera
  const box = 150, boxY = 110;
  const same = s.mode === 0 || menuOpen;
  for (let i = 0; i < motes.length; i++) {
    const m = motes[i];
    let mx = ((m.ox * box * 2 + c.pos[0] * 0.15 + Math.sin(worldTime * 0.4 + i) * 4) % (box * 2) + box * 2) % (box * 2);
    let my = ((m.oy * boxY * 2 + c.pos[1] * 0.1 - worldTime * (1.4 + m.s * 2.2)) % (boxY * 2) + boxY * 2) % (boxY * 2);
    let mz = ((m.oz * box * 2 + c.pos[2] * 0.25) % (box * 2) + box * 2) % (box * 2);
    const wx = c.pos[0] - box + mx, wy = c.pos[1] - boxY + my, wz = c.pos[2] - box + mz;
    const pr = project(wx, wy, wz); if (!pr || pr.z < 11 || pr.z > 190) continue;
    const near = clamp((pr.z - 11) / 16, 0, 1);
    const sz = Math.min(3.1, Math.max(0.6, pr.scale * (0.011 + m.s * 0.012) * 2.0)) * (0.6 + 0.4 * near);
    let mc;
    if (theme === 1) mc = i % 4 === 0 ? [1.0, 0.62, 0.34] : i % 5 === 0 ? [1.0, 0.45, 0.86] : [0.85, 0.9, 1.0];
    else if (theme === 2) mc = i % 3 === 0 ? [0.6, 0.95, 1.0] : [0.85, 0.95, 1.0];
    else mc = i % 4 === 0 ? [1.0, 0.68, 0.38] : [1.0, 0.9, 0.82];
    fxGlow(pr.x, pr.y, sz, col4(mc, (theme === 1 && i % 4 !== 0 ? 0.16 : 0.24) * near * (same ? 0.8 : 1)), 6, 1);
  }

  // ---- player wingsuit
  const showPlayer = s.mode !== 5;
  if (showPlayer) {
    const pp = project(s.x, s.y, s.z);
    if (pp) {
      const size = G.cssH * (isReducedMotion() ? 0.048 : 0.056);
      const rollVis = (s.roll || 0) * 0.85 + (s.trickType === 1 ? s.trickAngle : 0);
      const flipSquash = s.trickType === 2 ? Math.max(0.26, Math.abs(Math.cos(s.trickAngle * 0.5))) : 1;
      const tuck = (keys.has("Space") || touchTuck || pad.tuck) ? 1 : 0;
      fxGlow(pp.x, pp.y, size * 1.7, [1.0, 0.42, 0.16, 0.075], 1, 1);
      fxGlow(pp.x, pp.y, size * 1.05, [0.45, 0.75, 1.0, 0.04], 1, 1);
      const hw = size * 1.34, hh = size * 1.04 * flipSquash;
      const cs = Math.cos(rollVis), sn = Math.sin(rollVis);
      const ax = hw * cs, ay = hw * sn, bx = -hh * sn, by = hh * cs;
      const pts = [[pp.x - ax - bx, pp.y - ay - by], [pp.x + ax - bx, pp.y + ay - by], [pp.x + ax + bx, pp.y + ay + by], [pp.x - ax + bx, pp.y - ay + by]];
      fxQuadUV(pts, [[-1, -1], [1, -1], [1, 1], [-1, 1]], [0.92, 0.58, 0.3, 0.66], 3, tuck);
    }
  }
}

// ============================================================================ renderer
function drawFullscreen() { gl.bindVertexArray(G.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); }

function render(now, dt, s) {
  if (!G || !world) return;
  const view = lookAt(cam.pos, [cam.pos[0] + cam.fwd[0], cam.pos[1] + cam.fwd[1], cam.pos[2] + cam.fwd[2]], cam.up);
  const projM = perspective(cam.fov, cam.aspect, 0.6, 14000);
  const vp = mul4(projM, view);
  const theme = world.info.theme;
  const prog = clamp((-s.z + 260) / (260 - world.info.finishZ), 0, 1);
  const aurora = theme === 2 ? 1.25 : theme === 1 ? 0.42 : 0.92;
  const lineColor = theme === 1 ? [0.9, 0.72, 1.0] : theme === 2 ? [0.72, 0.95, 1.0] : [1.0, 0.88, 0.72];
  const speedT = cam.speedT;
  buildFx(s, now, dt);

  // ---- scene pass
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.RT.scene.fbo);
  gl.viewport(0, 0, G.RT.w, G.RT.h);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.clearColor(0.01, 0.015, 0.03, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // sky
  const P = G.programs;
  gl.useProgram(P.sky.p);
  gl.uniformMatrix3fv(P.sky.loc.uCam, false, new Float32Array([cam.right[0], cam.right[1], cam.right[2], cam.up[0], cam.up[1], cam.up[2], cam.fwd[0], cam.fwd[1], cam.fwd[2]]));
  gl.uniform1f(P.sky.loc.uTanHalf, cam.tanHalf); gl.uniform1f(P.sky.loc.uAspect, cam.aspect);
  gl.uniform1f(P.sky.loc.uTime, worldTime); gl.uniform1f(P.sky.loc.uProg, prog); gl.uniform1f(P.sky.loc.uAurora, aurora);
  gl.uniform1i(P.sky.loc.uTheme, theme);
  drawFullscreen();

  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE);

  // terrain
  gl.useProgram(P.terrain.p);
  gl.uniformMatrix4fv(P.terrain.loc.uViewProj, false, vp);
  gl.uniform3fv(P.terrain.loc.uCamPos, cam.pos);
  gl.uniform1f(P.terrain.loc.uTime, worldTime); gl.uniform1f(P.terrain.loc.uProg, prog); gl.uniform1f(P.terrain.loc.uAurora, aurora);
  gl.uniform1i(P.terrain.loc.uTheme, theme);
  gl.bindVertexArray(G.terrainVAO);
  gl.drawElements(gl.TRIANGLES, G.terrainCount, gl.UNSIGNED_INT, 0);

  // instanced pines
  if (G.treeCount > 0) {
    gl.useProgram(P.tree.p);
    gl.uniformMatrix4fv(P.tree.loc.uViewProj, false, vp);
    gl.uniform3fv(P.tree.loc.uCamPos, cam.pos);
    gl.uniform1f(P.tree.loc.uTime, worldTime); gl.uniform1f(P.tree.loc.uProg, prog); gl.uniform1f(P.tree.loc.uAurora, aurora);
    gl.uniform1i(P.tree.loc.uTheme, theme);
    gl.bindVertexArray(G.treeVAO);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, G.treeGeoCount, G.treeCount);
  }

  // static world props (obstacles, finish gate, landmark)
  if (G.propCount > 0) {
    gl.useProgram(P.prop.p);
    gl.uniformMatrix4fv(P.prop.loc.uViewProj, false, vp);
    gl.uniform3fv(P.prop.loc.uCamPos, cam.pos);
    gl.uniform1f(P.prop.loc.uTime, worldTime); gl.uniform1f(P.prop.loc.uProg, prog); gl.uniform1f(P.prop.loc.uAurora, aurora);
    gl.uniform1i(P.prop.loc.uTheme, theme);
    gl.bindVertexArray(G.propVAO);
    gl.drawArrays(gl.TRIANGLES, 0, G.propCount);
  }

  // ---- additive dynamic FX batch
  gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(P.fx.p);
  gl.uniform1f(P.fx.loc.uTime, worldTime);
  gl.bindVertexArray(G.fxVAO); gl.bindBuffer(gl.ARRAY_BUFFER, G.fxVBO);
  if (G.fxCount > 0) gl.bufferSubData(gl.ARRAY_BUFFER, 0, G.fxData, 0, G.fxCount * FX_STRIDE);
  gl.drawArrays(gl.TRIANGLES, 0, G.fxCount);
  gl.disable(gl.BLEND);

  // ---- bloom bright pass
  gl.bindVertexArray(G.emptyVAO);
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.RT.bloomA.fbo);
  gl.viewport(0, 0, G.bw, G.bh);
  gl.useProgram(P.bright.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.RT.scene.tex);
  gl.uniform1i(P.bright.loc.uTex, 0); gl.uniform2f(P.bright.loc.uTexel, 1 / G.RT.w, 1 / G.RT.h); gl.uniform1f(P.bright.loc.uThreshold, 1.12);
  drawFullscreen();

  // ---- separable blur, two passes
  gl.useProgram(P.blur.p); gl.uniform1i(P.blur.loc.uTex, 0);
  for (let pass = 0; pass < 2; pass++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.RT.bloomB.fbo); gl.viewport(0, 0, G.bw, G.bh);
    gl.bindTexture(gl.TEXTURE_2D, G.RT.bloomA.tex); gl.uniform2f(P.blur.loc.uDir, (1.0 + pass * 0.85) / G.bw, 0);
    drawFullscreen();
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.RT.bloomA.fbo); gl.viewport(0, 0, G.bw, G.bh);
    gl.bindTexture(gl.TEXTURE_2D, G.RT.bloomB.tex); gl.uniform2f(P.blur.loc.uDir, 0, (1.0 + pass * 0.85) / G.bh);
    drawFullscreen();
  }

  // ---- composite to canvas
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, G.canvasW, G.canvasH);
  gl.useProgram(P.final.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.RT.scene.tex); gl.uniform1i(P.final.loc.uScene, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.RT.bloomA.tex); gl.uniform1i(P.final.loc.uBloom, 1);
  gl.uniform2f(P.final.loc.uRes, G.canvasW, G.canvasH);
  gl.uniform3fv(P.final.loc.uLineColor, lineColor);
  gl.uniform1f(P.final.loc.uTime, worldTime);
  gl.uniform1f(P.final.loc.uSpeedT, speedT);
  gl.uniform1f(P.final.loc.uFlash, clamp(flash, 0, 1.5));
  gl.uniform1f(P.final.loc.uGlitch, clamp(glitch, 0, 1));
  gl.uniform1f(P.final.loc.uCrash, clamp(crashAmt, 0, 1));
  gl.uniform1f(P.final.loc.uCalm, isReducedMotion() ? 0.15 : 1.0);
  drawFullscreen();
  gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null);
}

// ============================================================================ main loop
function processEvents(events, s, now) {
  topSpeed = Math.max(topSpeed, s.speed * 3.6);
  if (events) handleEvents(events, s, now);
  if (s.mode === 5 || s.mode === 6) {
    if (!pendingSummary) {
      pendingSummary = { at: now + (s.mode === 6 ? 650 : 900), start: now, finished: s.mode === 6 };
      if (s.mode === 6) topSpeed = Math.max(topSpeed, s.speed * 3.6);
    }
  }
}

function updateAdaptive(realDt, now) {
  frameMsEma = frameMsEma * 0.92 + realDt * 1000 * 0.08;
  fpsAcc += realDt; fpsCount++;
  if (now - fpsAt > 360) {
    fpsShown = Math.round(fpsCount / Math.max(fpsAcc, 0.001));
    fpsAt = now; fpsAcc = 0; fpsCount = 0;
    if (now > G.holdUntil && !document.hidden && !paused) {
      if (frameMsEma > 21 && G.qualityIndex > 0) { G.qualityIndex--; resizeTargets(); }
      else if (frameMsEma < 15.2 && G.qualityIndex < QUALITY_STEPS.length - 1) { G.qualityIndex++; resizeTargets(); }
    }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!core.ready || !G || !world) return;
  const realDt = Math.min(Math.max((now - lastFrame) / 1000, 0), 0.05);
  lastFrame = now;

  pollGamepad();

  // ---- tick the Blood core
  const menuTick = menuOpen && !paused && !summaryOpen;
  const runTick = inRun && !paused && !summaryOpen && !settingsOpen && !pendingSummary && !menuOpen;
  let events = 0, flight = { input: 0, ax: 0, ay: 0 };
  if (runTick) flight = readFlightInput();
  if (menuTick || runTick) {
    const t0 = performance.now();
    events = wasmTick(flight.input, flight.ax, flight.ay, realDt);
    const elapsed = performance.now() - t0;
    simUsEma = simUsEma * 0.9 + elapsed * 1000 * 0.1;
    stateObj = readOut(); runState = stateObj.mode;
    if (runTick) {
      topSpeed = Math.max(topSpeed, stateObj.speed * 3.6);
      if (events) handleEvents(events, stateObj, now);
      if (stateObj.mode === 3) sampleRivalTrails();
      if (stateObj.mode === 5 || stateObj.mode === 6) {
        if (!pendingSummary) pendingSummary = { at: now + (stateObj.mode === 6 ? 650 : 900), start: now, finished: stateObj.mode === 6 };
      } else sampleTrail(stateObj, true);
    } else if (menuTick) sampleTrail(stateObj, stateObj.mode === 0);
  }
  if (pendingSummary && now >= pendingSummary.at && !summaryOpen) {
    const ps = pendingSummary; pendingSummary = null;
    showSummary(stateObj, ps.finished);
  }

  // ---- time / FX decay
  const simDt = paused || summaryOpen || settingsOpen ? 0 : realDt;
  if (!paused && !summaryOpen) worldTime += realDt;
  updateParticles(simDt);
  if (!paused) {
    flash = Math.max(0, flash - realDt * 2.4);
    glitch = Math.max(0, glitch - realDt * 3.0);
    crashAmt = Math.max(0, crashAmt - realDt * 1.25);
    shake = Math.max(0, shake - realDt * 3.2);
    const sNow = stateObj;
    if (sNow && inRun && !summaryOpen && sNow.mode >= 1 && sNow.mode <= 4 && sNow.surgeT > 0) shake = Math.max(shake, 0.25);
  }

  const s = stateObj; if (!s) return;
  cam = buildCamera(s, now);

  // ---- HUD
  if (inRun && !menuOpen && !summaryOpen) updateHud(s, now);
  audioUpdate(s);

  // ---- adaptive resolution + render
  updateAdaptive(realDt, now);
  render(now, paused || summaryOpen ? 0 : realDt, s);

  if (!bootHidden) {
    bootHidden = true; setBoot(100, "Ready");
    setTimeout(() => $("boot")?.classList.add("hidden"), 220);
  }
  if (menuOpen) {
    // keep telemetry fresh on the menu footer
    if (now - lastTelemetryAt > 300) {
      lastTelemetryAt = now;
      const sim = $("boot-sim"); if (sim) sim.textContent = `${Math.max(0, Math.round(simUsEma))} µs/tick`;
      updateResLabels();
    }
  }
}

// ============================================================================ boot / wiring
function setBoot(pct, sub) {
  const f = $("boot-fill"); if (f) f.style.width = `${clamp(pct, 0, 100)}%`;
  if (sub) { const e = $("boot-sub"); if (e) e.textContent = sub; }
}

function wireUI() {
  // menu
  $("btn-start").addEventListener("click", () => { ensureAudio(); startRun({ challenge: selectedChallengeForMenu || null }); });
  $("btn-daily").addEventListener("click", () => { ensureAudio(); startRun({ challenge: dailyEntry() }); });
  $("btn-weekly").addEventListener("click", () => { ensureAudio(); startRun({ challenge: weeklyEntry() }); });
  $("btn-sound").addEventListener("click", () => { ensureAudio(); setMuted(!sound.muted); });
  $("btn-hud-mute").addEventListener("click", () => { ensureAudio(); setMuted(!sound.muted); });
  $("btn-settings-open").addEventListener("click", () => { ensureAudio(); openSettings(false); });
  for (const b of document.querySelectorAll(".mode-btn")) b.addEventListener("click", () => setMode(Number(b.dataset.mode)));
  // hud
  $("btn-pause").addEventListener("click", () => { if (!paused) togglePause(); });
  // summary
  $("btn-again").addEventListener("click", () => startRun({ replay: true }));
  $("btn-menu").addEventListener("click", () => quitToMenu());
  // pause
  $("btn-resume").addEventListener("click", () => togglePause());
  $("btn-restart").addEventListener("click", () => { if (paused) { paused = false; $("pause").classList.add("hidden"); } restartRun(); });
  $("btn-pause-settings").addEventListener("click", () => openSettings(true));
  $("btn-pause-motion").addEventListener("click", () => { settings.reducedMotion = !isReducedMotion(); save.settings = settings; persist(); applySettings(); syncSettingsUI(); });
  $("btn-quit").addEventListener("click", () => { paused = false; $("pause").classList.add("hidden"); quitToMenu(); });
  // settings
  $("btn-settings-open").setAttribute("aria-haspopup", "dialog");
  $("btn-settings-close").addEventListener("click", () => closeSettings());
  $("btn-settings-x").addEventListener("click", () => closeSettings());
  $("btn-settings-reset").addEventListener("click", () => resetSettings());
  $("settings").addEventListener("pointerdown", (e) => { if (e.target === $("settings")) closeSettings(); });
  $("over").addEventListener("pointerdown", (e) => { if (e.target === $("over")) quitToMenu(); });
  for (const input of document.querySelectorAll("#settings [data-set]")) {
    input.addEventListener("input", () => {
      const key = input.dataset.set;
      let val;
      if (key === "invertPitch") val = input.checked;
      else if (key === "reducedMotion") val = input.checked;
      else val = Number(input.value);
      const clean = sanitizeSettings({ ...settings, [key]: val });
      settings = clean; save.settings = settings; persist(); applySettings(); syncSettingsUI();
    });
  }
  document.addEventListener("pointerdown", () => { ensureAudio(); }, { once: true, passive: true });
}

function exposeQA() {
  window.__bloodSummit = {
    get core() { return { exports: core.exports, memory: core.memory, statePtr: core.statePtr, outPtr: core.outPtr, outF32: getOut(), bytes: core.bytes }; },
    get mode() { return runState; },
    get summaryOpen() { return summaryOpen; },
    get paused() { return paused; },
    get ready() { return core.ready; },
    get state() { return stateObj; },
    get mapId() { return currentMapId; },
    get mapName() { return world?.meta?.name || ""; },
    get info() { return world?.info || null; },
    get ui() { return { menuOpen, paused, summaryOpen, settingsOpen, inRun, pendingSummary: !!pendingSummary }; },
    get settings() { return { ...settings }; },
    get save() { return JSON.parse(JSON.stringify(save)); },
    get run() { return currentRun ? { ...currentRun } : null; },
    get wasmBytes() { return core.bytes; },
    get worldEntities() { return world ? Array.from(world.data) : []; },
    get rivals() { return core.ready ? readRivals() : []; },
    project(x, y, z) { return project(x, y, z); },
    get renderInfo() { return { w: G.RT.w, h: G.RT.h, canvasW: G.canvasW, canvasH: G.canvasH, cssW: G.cssW, cssH: G.cssH, quality: QUALITY_STEPS[G.qualityIndex], fps: fpsShown, simUs: simUsEma, fxVerts: G.fxCount, terrainTris: G.terrainCount / 3, treeCount: G.treeCount, propVerts: G.propCount }; },
    startRun, quitToMenu, togglePause, restartRun, selectMap, setMode, openSettings, closeSettings,
    debugSet(x, y, z, opts = {}) {
      if (!core.ready) return false;
      const st = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
      st[0] = x; st[1] = y; st[2] = z; st[7] = z + 1;
      if (Number.isFinite(opts.speed)) st[6] = opts.speed;
      if (Number.isFinite(opts.yaw)) st[3] = opts.yaw;
      if (Number.isFinite(opts.pitch)) st[4] = opts.pitch;
      if (Number.isFinite(opts.roll)) st[5] = opts.roll;
      if (Number.isFinite(opts.mode)) st[8] = opts.mode;
      return true;
    },
    startDaily() { ensureAudio(); startRun({ challenge: dailyEntry() }); },
    startWeekly() { ensureAudio(); startRun({ challenge: weeklyEntry() }); },
    // QA-only shortcuts: write positions directly into the Blood state block so a real tick
    // can exercise the crash / finish paths without waiting for a full 8 km descent.
    debugFinish() {
      if (!inRun || !core.ready || pendingSummary) return false;
      const mapId = currentRun.serviceMapId = currentRun.mapId; const e = core.exports;
      const z = world.info.finishZ + 14, x = e.center_x(mapId, z), y = e.world_height(mapId, x, z) + 125;
      const st = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
      st[0] = x; st[1] = y; st[2] = z; st[3] = 0; st[4] = -0.06; st[5] = 0; st[6] = 74; st[7] = z;
      if (st[8] < 1 || st[8] > 4) st[8] = 1;
      st[54] = z + 1200; st[56] = 0; st[57] = 1; // park the avalanche for the QA jump
      return true;
    },
    debugCrash() {
      if (!inRun || !core.ready || pendingSummary) return false;
      const mapId = currentRun.mapId, e = core.exports;
      const st = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
      const x = st[0], z = st[2], y = e.world_height(mapId, x, z) + 0.6;
      st[1] = y; st[4] = -0.2; st[54] = z + 1200; st[56] = 0;
      return true;
    },
    debugGap(gap = 70) {
      if (!inRun || !core.ready) return false;
      const st = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
      st[54] = st[2] + gap; st[56] = 1; st[57] = 0; st[59] = 1;
      return true;
    },
    debugJumpZ(z, alt = 140, speed = 64) {
      if (!inRun || !core.ready || pendingSummary) return false;
      const mapId = currentRun.mapId, e = core.exports;
      const x = e.center_x(mapId, z), y = e.world_height(mapId, x, z) + alt;
      const st = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
      st[0] = x; st[1] = y; st[2] = z; st[3] = 0; st[4] = -0.05; st[5] = 0; st[6] = speed; st[7] = z;
      if (st[8] < 1 || st[8] > 4) st[8] = 1;
      st[54] = z + 900; st[56] = 1; st[57] = 0;
      return true;
    },
    debugJumpAt(x, z, alt = 135, speed = 60) {
      if (!inRun || !core.ready || pendingSummary) return false;
      const mapId = currentRun.mapId, e = core.exports;
      const y = e.world_height(mapId, x, z) + alt;
      const st = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
      st[0] = x; st[1] = y; st[2] = z; st[3] = 0; st[4] = -0.05; st[5] = 0; st[6] = speed; st[7] = z;
      if (st[8] < 1 || st[8] > 4) st[8] = 1;
      st[54] = z + 900; st[56] = 1; st[57] = 0;
      return true;
    },
    debugNextRing() {
      if (!inRun || !core.ready || pendingSummary) return false;
      const o = getOut(), rn = Math.round(o[29]);
      if (rn >= 32) return false;
      const off = OUT_RINGS + rn * 6, rx = o[off], ry = o[off + 1], rz = o[off + 2];
      const st = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
      st[0] = rx; st[1] = ry; st[2] = rz + 2.5; st[3] = 0; st[4] = 0; st[5] = 0; st[6] = 64; st[7] = rz + 2.5;
      if (st[8] < 1 || st[8] > 4) st[8] = 1;
      st[54] = rz + 900; st[56] = 1; st[57] = 0;
      return true;
    },
  };
}

async function boot() {
  buildMapCards(); setupRivalTags(); setupLineDots(); wireUI(); initTouchButtons(); syncSettingsUI();
  try {
    await loadCore();
    setBoot(46, "Compiling WebGL2 shaders…");
    initGL(); bindPointer(); exposeQA();
    setBoot(60, "Sampling Blood terrain and placing pines…");
    await new Promise((r) => setTimeout(r, 16));
    save.selectedMap = clamp(save.selectedMap, 0, MAPS.length - 1);
    activateMap(save.selectedMap);
    setBoot(88, "Raising landmarks, rings and the valley sky…");
    await new Promise((r) => setTimeout(r, 16));
    wasmToMenu(save.selectedMap, 0);
    wasmTick(0, 0, 0, 0.016);
    stateObj = readOut(); runState = stateObj.mode;
    worldTime = 0;
    cam = buildCamera(stateObj, performance.now());
    setMuted(sound.muted);
    applySettings(); refreshMenuUI();
    // QA: allow ?map=5 or ?daily=1 for fast manual smoke tests
    const q = new URLSearchParams(location.search);
    if (q.has("map")) { const m = clamp(Number(q.get("map")) | 0, 0, 6); save.selectedMap = m; activateMap(m); wasmToMenu(m, 0); wasmTick(0, 0, 0, 0.016); stateObj = readOut(); refreshMenuUI(); }
    if (q.has("mode")) { save.mode = clamp(Number(q.get("mode")) | 0, 1, 4); refreshMenuUI(); }
    lastFrame = performance.now(); fpsAt = lastFrame;
    setBoot(100, "Ready");
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    const boot = $("boot");
    if (boot) boot.innerHTML = `<span class="boot-kicker">BOOT FAILED</span><span class="boot-title">THE MOUNTAIN REFUSED</span><span class="boot-sub">${String(err && err.message || err).slice(0, 420).replace(/</g, "&lt;")}</span>`;
  }
}

boot();
