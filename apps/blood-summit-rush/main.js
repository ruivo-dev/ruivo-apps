// BLOOD // SUMMIT RUSH — v2 host.
// All gameplay lives in game.wasm (src/main.blood): flight model, terrain,
// rings, obstacles, hazards, rivals, avalanche, scoring, race and sector logic.
// This file owns only UI metadata, input capture, persistence, audio, HUD
// projection and the frame contract with the Three.js render layer in
// render/scene.js (createBloodRenderer / setMap / update / renderInfo).

import { createBloodRenderer } from "./render/scene.js";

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

// Host-side flyer roster metadata (cosmetic only: the Blood core owns flight
// physics, scoring and rivals). Colours match the Three.js flyer models.
const CHARACTERS = [
  { id: "kestrel", name: "Kestrel", role: "All-rounder", perk: "flow", tagline: "Balanced all-rounder. The summit standard.", colors: { suit: 0xff8a3d, accent: 0x1b2430, helmet: 0xf4e9d8, membrane: 0xffb37a } },
  { id: "swift", name: "Swift", role: "Diver", perk: "boost", tagline: "Dive like a stone. Turning is for other birds.", colors: { suit: 0x3d7bff, accent: 0x0d1524, helmet: 0xdce9ff, membrane: 0x7aa8ff } },
  { id: "albatross", name: "Albatross", role: "Glider", perk: "skim", tagline: "Stretch the glide. Float forever.", colors: { suit: 0xe8e4d8, accent: 0x5a5648, helmet: 0xffffff, membrane: 0xf5f0e0 } },
  { id: "harrier", name: "Harrier", role: "Carver", perk: "trick", tagline: "Knife-edge turns, zero patience.", colors: { suit: 0x8a4bff, accent: 0x170f26, helmet: 0xe6d8ff, membrane: 0xb98aff } },
  { id: "merlin", name: "Merlin", role: "Sprinter", perk: "surge", tagline: "Fast and twitchy. Bleeds lift for every burst.", colors: { suit: 0xa63a3a, accent: 0x2a1414, helmet: 0xf2ddd0, membrane: 0xd97070 } },
  { id: "condor", name: "Condor", role: "Soarer", perk: "drag", tagline: "The longest glide in the roster. Bring patience.", colors: { suit: 0x3a3630, accent: 0xd9c9a8, helmet: 0xe8dcc4, membrane: 0x8a7c63 } },
  { id: "kite", name: "Kite", role: "Cruiser", perk: "wind", tagline: "Efficient cruiser. Turns like a barn door.", colors: { suit: 0x1f8a7a, accent: 0x0d2622, helmet: 0xeaf1e6, membrane: 0x5fd0bc } },
  { id: "raven", name: "Raven", role: "Striker", perk: "points", tagline: "Aggressive lines, greedy turns, thin lift.", colors: { suit: 0x2a2438, accent: 0xc03a8a, helmet: 0xb9aed0, membrane: 0x7a55a6 } },
];
const LIVERIES = [
  { id: "flock", name: "Flock", colors: {} },
  { id: "gilded", name: "Gilded", colors: { suit: 0xf5c04a, accent: 0x3a2b12, helmet: 0xffe9b0, membrane: 0xffd98a } },
  { id: "aurora", name: "Aurora", colors: { suit: 0x5ee0d0, accent: 0x101c2c, helmet: 0xd8fff6, membrane: 0x9af0e4 } },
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
    settings: { ...SETTINGS_DEFAULTS }, selectedMap: 0, mode: 1, selectedCharacter: "kestrel", selectedLivery: "flock", muted: false,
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
      s.selectedCharacter = CHARACTERS.some((c) => c.id === raw.selectedCharacter) ? raw.selectedCharacter : "kestrel";
      s.selectedLivery = LIVERIES.some((l) => l.id === raw.selectedLivery) ? raw.selectedLivery : "flock";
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

// ============================================================================ map cache / world data
const mapCache = new Map();
let currentMapId = -1;
let world = null; // { info, data: Float32Array(768), meta }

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
  // Copy out of the shared scratch buffer: tick() reuses outPtr every frame.
  const data = new Float32Array(OUT_FLOATS);
  data.set(getOut());
  const info = parseWorldInfo(data, mapId);
  const w = { info, data, meta: MAPS[mapId] };
  mapCache.set(mapId, w);
  return w;
}
function activateMap(mapId) {
  const w = ensureMap(mapId);
  world = w;
  currentMapId = mapId;
  syncRendererMap();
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
function audioLaunch() { noiseBurst(0.75, 340, 0.13, 1.1, 2200); tone(170, 0.5, "triangle", 0.07, 430); tone(340, 0.42, "sine", 0.04, 300, 0.05); }
function audioOutro() { noiseBurst(0.9, 900, 0.07, 0.8, 140); tone(196, 0.7, "sine", 0.045, -60); }
function audioRiser() { noiseBurst(0.6, 300, 0.2, 0.9, 2900); tone(210, 0.55, "triangle", 0.08, 520); tone(315, 0.55, "sine", 0.05, 780, 0.05); }
function audioCrash() { noiseBurst(0.95, 170, 0.55, 0.5, 55); tone(72, 0.65, "sawtooth", 0.24, -42); tone(110, 0.35, "square", 0.08, -70, 0.03); }
function audioFinish() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.55, "triangle", 0.09, 0, i * 0.085)); noiseBurst(0.8, 2400, 0.06, 0.8); }
function audioSecret() { [880, 1109, 1319, 1760].forEach((f, i) => tone(f, 0.32, "sine", 0.075, 0, i * 0.055)); }
function audioAvalanche() { noiseBurst(1.1, 130, 0.4, 0.6, 60); tone(62, 0.9, "sawtooth", 0.16, -14); }
function audioSector(good) { tone(good ? 880 : 330, 0.16, "triangle", 0.075); tone(good ? 1320 : 247, 0.2, "triangle", 0.06, 0, 0.08); }

// ============================================================================ input
const keys = new Set();
const tapAt = { left: -Infinity, right: -Infinity, up: -Infinity, down: -Infinity };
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
  dismissHint();
  // Double-tap a steering key for a trick (like the original Summit Rush):
  // left/right barrel roll, up/down back/front flip.
  const tapNow = performance.now() / 1000;
  const doubleTap = (side, bit) => {
    if (tapNow - tapAt[side] < 0.35) { pulseBits |= bit; tapAt[side] = -Infinity; }
    else tapAt[side] = tapNow;
  };
  if (e.code === "KeyQ") pulseBits |= 4;
  else if (e.code === "KeyE") pulseBits |= 8;
  else if (e.code === "KeyZ") pulseBits |= 16;
  else if (e.code === "KeyC") pulseBits |= 32;
  else if (e.code === "ArrowLeft" || e.code === "KeyA") doubleTap("left", 4);
  else if (e.code === "ArrowRight" || e.code === "KeyD") doubleTap("right", 8);
  else if (e.code === "ArrowUp" || e.code === "KeyW") doubleTap("up", 32);
  else if (e.code === "ArrowDown" || e.code === "KeyS") doubleTap("down", 16);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  keys.clear(); pointer.active = false; pointer.id = null; pointer.dx = pointer.dy = 0;
  touchTuck = false; touchFlare = false;
  for (const k of Object.keys(tapAt)) tapAt[k] = -Infinity;
  $("joystick")?.classList.add("hidden");
});

function bindPointer() {
  const c = G.canvas;
  c.addEventListener("pointerdown", (e) => {
    if (!inRun || paused || summaryOpen || menuOpen || settingsOpen) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.pointerType === "touch") document.body.classList.add("touch");
    dismissHint();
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
  const down = (e) => { e.preventDefault(); dismissHint(); el.classList.add("is-down"); set(true); try { el.setPointerCapture?.(e.pointerId); } catch { /* ignore */ } };
  const up = (e) => { e.preventDefault(); el.classList.remove("is-down"); set(false); };
  el.addEventListener("pointerdown", down); el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up); el.addEventListener("lostpointercapture", up);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
function bindPulse(id, bit) {
  const el = $(id); if (!el) return;
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault(); dismissHint(); el.classList.add("is-down"); pulseBits |= bit;
    setTimeout(() => el.classList.remove("is-down"), 130);
  });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
function initTouchButtons() {
  bindHold("t-tuck", (v) => { touchTuck = v; });
  bindHold("t-flare", (v) => { touchFlare = v; });
  bindPulse("t-roll-l", 4); bindPulse("t-roll-r", 8); bindPulse("t-flip-u", 32); bindPulse("t-flip-d", 16);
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
    if (Math.abs(ax) > 0.2 || Math.abs(ay) > 0.2 || pad.tuck || pad.flare || edge(4) || edge(5) || edge(2) || edge(3)) dismissHint();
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
let worldTime = 0, lastFrame = performance.now(), frameEvents = 0;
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
  el.textContent = text; toggleClass(el, "hidden", false);
  hintUntil = performance.now() + ms;
}
// Onboarding hint is transient: first flight input or first ring dismisses it
// so it never sits on the ring line or touch deck for a whole run.
function dismissHint() {
  if (!hintUntil) return;
  hintUntil = 0;
  toggleClass($("hint"), "hidden", true);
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
  // Exactly one DOM label per rival: clear any prior nodes so repeated setup
  // (hot reload / re-init) can never double-print names.
  root.replaceChildren(); rivalTagEls.length = 0;
  for (let i = 0; i < 5; i++) {
    const el = document.createElement("span");
    el.className = "rival-tag"; el.dataset.rival = RIVALS[i].name; el.textContent = RIVALS[i].name;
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
      if (p && p.z > 5 && p.z < 900 && p.x > -120 && p.x < G.cssW + 120 && p.y > -80 && p.y < G.cssH + 130) {
        // Keep labels on-screen when the rival is at the frame edge, but keep
        // them clear of the header (and the portrait touch deck below).
        const narrow = G.cssW <= 620;
        const shortLand = G.cssH <= 500;
        const padX = 30, topPad = narrow ? 128 : 62, botPad = narrow ? 96 : shortLand ? 56 : 78;
        sx = clamp(p.x, padX, Math.max(padX, G.cssW - padX));
        sy = clamp(p.y - Math.min(30, Math.max(12, 3.6 * p.scale)), topPad, Math.max(topPad, G.cssH - botPad));
        op = o[off + 2] < s.z ? 0.95 : 0.42; show = true;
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
  document.body.classList.toggle("is-surging", s.surgeT > 0 && inRun && !summaryOpen);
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
    setTxt("tel-res", `RES ${(G.canvasW / Math.max(1, G.cssW)).toFixed(2)}×`);
  }
}

// ============================================================================ events
function handleEvents(ev, s, now) {
  if (!ev) return;
  const pts = Math.round(s.eventValue || 0);
  if (ev & (1 | 2 | 8)) dismissHint();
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
  $("hud").classList.add("hidden"); $("hud").classList.remove("hud-out"); $("pause").classList.add("hidden"); $("settings").classList.add("hidden");
  document.body.classList.remove("is-surging");
  clearFlash(); toggleClass($("sector-chip"), "hidden", true); sectorChipUntil = 0;
  audioOutro();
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
  $("hud").classList.remove("hidden", "hud-out");
  document.body.classList.remove("is-surging");
  for (const k of Object.keys(tapAt)) tapAt[k] = -Infinity;
  toggleClass($("sector-chip"), "hidden", true); sectorChipUntil = 0;
  toggleClass($("hint"), "hidden", true); hintUntil = 0;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();

  // run local FX state
  topSpeed = 0; flash = 0; glitch = 0; crashAmt = 0; shake = 0; stateObj = null; runState = 0;
  clearFlash();
  trail.length = 0; particles.length = 0; for (const tr of rivalTrails) tr.length = 0;
  resetPointer(); keys.clear(); touchTuck = false; touchFlare = false; pulseBits = 0;
  for (const k of Object.keys(tapAt)) tapAt[k] = -Infinity;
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
  G.launchAt = performance.now();
  audioLaunch();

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
  $("hud").classList.remove("hud-out"); document.body.classList.remove("is-surging");
  for (const k of Object.keys(tapAt)) tapAt[k] = -Infinity;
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
  if (R && typeof R.projectPoint === "function") return R.projectPoint(x, y, z);
  const c = cam; if (!c) return null;
  const dx = x - c.pos[0], dy = y - c.pos[1], dz = z - c.pos[2];
  const zc = dx * c.fwd[0] + dy * c.fwd[1] + dz * c.fwd[2];
  if (zc < 0.85) return null;
  const xc = dx * c.right[0] + dy * c.right[1] + dz * c.right[2];
  const yc = dx * c.up[0] + dy * c.up[1] + dz * c.up[2];
  const inv = 1 / (zc * c.tanHalf);
  return { x: (xc * inv / c.aspect * 0.5 + 0.5) * G.cssW, y: (0.5 - yc * inv * 0.5) * G.cssH, z: zc, scale: G.cssH / (2 * zc * c.tanHalf) };
}

// ============================================================================ Three.js render layer
// All 3D rendering lives behind createBloodRenderer(canvas, { exports,
// worldHeight, centerX }) in render/scene.js. The host owns the frame contract:
// setMap(mapId, worldDataF32) on map changes, update(outF32, viewState, dt, now)
// each frame. Every entity visual is driven from the Blood snapshot, so the
// picture cannot drift from the simulation.

let R = null;
let renderBackend = "none";
let lastRenderError = null;
let RINFO = {};
let G = { canvas: null, cssW: 1, cssH: 1, canvasW: 1, canvasH: 1, qualityIndex: 0, holdUntil: 0, RT: { w: 1, h: 1 }, fxCount: 0, terrainCount: 0, treeCount: 0, propCount: 0 };

async function initRenderer() {
  const canvas = $("gl");
  G = { canvas, cssW: Math.max(1, window.innerWidth), cssH: Math.max(1, window.innerHeight), canvasW: canvas.width || 1, canvasH: canvas.height || 1, qualityIndex: 0, holdUntil: 0, RT: { w: canvas.width || 1, h: canvas.height || 1 }, fxCount: 0, terrainCount: 0, treeCount: 0, propCount: 0 };
  R = await createBloodRenderer(canvas, {
    exports: core.exports,
    worldHeight: (mapId, x, z) => core.exports.world_height(mapId, x, z),
    centerX: (mapId, z) => core.exports.center_x(mapId, z),
  });
  if (!R || typeof R.update !== "function" || typeof R.setMap !== "function") {
    throw new Error("createBloodRenderer returned an invalid renderer handle");
  }
  renderBackend = R.backend || "three";
  window.addEventListener("resize", resizeHost);
  resizeHost();
}

function resizeHost() {
  if (!G || !G.canvas) return;
  G.cssW = Math.max(1, window.innerWidth);
  G.cssH = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (R && typeof R.resize === "function") {
    try { R.resize(G.cssW, G.cssH, dpr); } catch (err) { lastRenderError = String(err?.message || err); }
  }
  G.canvasW = G.canvas.width || G.cssW;
  G.canvasH = G.canvas.height || G.cssH;
  if (G.RT.w <= 1 && G.RT.h <= 1) { G.RT.w = G.canvasW; G.RT.h = G.canvasH; }
  updateResLabels();
}

function updateResLabels() {
  if (!G) return;
  const label = `${G.RT.w}×${G.RT.h} · ${(G.canvasW / Math.max(1, G.cssW)).toFixed(2)}×`;
  const a = $("boot-res"); if (a && a.textContent !== label) a.textContent = label;
}

function syncRendererMap() {
  if (!R || !world) return;
  if (typeof R.setMap !== "function") return;
  try {
    const ret = R.setMap(currentMapId, world.data);
    if (ret && typeof ret.catch === "function") ret.catch((err) => { lastRenderError = String(err?.message || err); });
  } catch (err) { lastRenderError = String(err?.message || err); console.warn("renderer setMap failed:", lastRenderError); }
}

function hexCss(hex) { return "#" + ((hex >>> 0) & 0xffffff).toString(16).padStart(6, "0"); }
function mixHex(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}
function resolveCharacter(id) { return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0]; }
function resolveLivery(id) { return LIVERIES.find((l) => l.id === id) || LIVERIES[0]; }
function playerLook() {
  const character = resolveCharacter(save.selectedCharacter);
  const livery = resolveLivery(save.selectedLivery);
  const colors = { ...character.colors, ...livery.colors };
  return {
    character, livery, colors,
    css: { suit: hexCss(colors.suit), accent: hexCss(colors.accent), helmet: hexCss(colors.helmet), membrane: hexCss(colors.membrane) },
  };
}

function buildViewState(s, now, dt, events) {
  const look = playerLook();
  const reduced = isReducedMotion();
  const map = MAPS[currentMapId] || MAPS[0];
  const o = getOut();
  const rivals = RIVALS.map((r, i) => {
    const rr = r.color;
    const hex = (Math.round(clamp(rr[0], 0, 1) * 255) << 16) | (Math.round(clamp(rr[1], 0, 1) * 255) << 8) | Math.round(clamp(rr[2], 0, 1) * 255);
    const off = OUT_RIVALS + i * 8;
    return {
      index: i, id: r.name.toLowerCase(), name: r.name,
      color: rr, colors: rr, colorCss: `rgb(${Math.round(rr[0] * 255)},${Math.round(rr[1] * 255)},${Math.round(rr[2] * 255)})`,
      hex, suit: hex, accent: mixHex(0x101722, hex, 0.28), helmet: mixHex(0xf4e9d8, hex, 0.42), membrane: hex,
      palette: { suit: hex, accent: mixHex(0x101722, hex, 0.28), helmet: mixHex(0xf4e9d8, hex, 0.42), membrane: hex },
      x: o[off], y: o[off + 1], z: o[off + 2], baseSpeed: o[off + 3], currentSpeed: o[off + 4],
      rubber: o[off + 5], finishedAt: o[off + 6], phase: o[off + 7],
    };
  });
  const character = {
    ...look.character, livery: look.livery.id, liveryId: look.livery.id, liveryName: look.livery.name,
    colors: look.colors, css: look.css,
  };
  const viewSettings = {
    sens: settings.sens, sensitivity: settings.sens, invertPitch: settings.invertPitch,
    fov: settings.fov, dist: settings.dist, cameraDist: settings.dist, shake: settings.shake,
    volume: settings.volume, reducedMotion: reduced, reduceMotion: reduced,
  };
  const heldTuck = keys.has("Space") || touchTuck || pad.tuck;
  const heldFlare = keys.has("ShiftLeft") || keys.has("ShiftRight") || touchFlare || pad.flare;
  return {
    mapId: currentMapId, map, info: world?.info || null, theme: map.themeId, mapName: map.name,
    mode: s.mode, runMode: currentRun ? currentRun.mode : 0, inRun, menu: menuOpen, paused, summaryOpen, settingsOpen,
    idle: menuOpen || s.mode === 0,
    // Blood snapshot fields (mirrored so the renderer has one authoritative view)
    x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, speed: s.speed, alt: s.alt,
    surgeT: s.surgeT, recover: s.recover, prox: s.prox,
    trickType: s.trickType, trickActive: s.trickActive, trickAngle: s.trickAngle, trickDir: s.trickDir,
    tuck: heldTuck, flare: heldFlare,
    avalancheGap: s.avGap, avalancheRide: s.avRide,
    ghostVisible: false, ghostPose: null,
    character, characterId: look.character.id, selectedCharacter: look.character.id,
    livery: look.livery.id, liveryId: look.livery.id, selectedLivery: look.livery.id,
    colors: look.colors, playerColors: look.colors, playerCss: look.css,
    rivals,
    settings: viewSettings,
    ...viewSettings,
    calm: reduced ? 0.3 : 1,
    flash: clamp(flash, 0, 1.5), glitch: clamp(glitch, 0, 1), crash: clamp(crashAmt, 0, 1), crashAmt: clamp(crashAmt, 0, 1),
    shakeAmt: shake * (reduced ? 0.25 : 1),
    speedT: cam ? cam.speedT : clamp((s.speed - 25) / 85, 0, 1),
    topSpeed,
    time: worldTime, now, dt,
    events: events | 0, eventBits: events | 0, eventValue: s.eventValue || 0,
  };
}

function readRendererInfo() {
  try { const ri = R && typeof R.renderInfo === "function" ? R.renderInfo() : null; return ri && typeof ri === "object" ? ri : null; } catch { return null; }
}

function render(now, dt, s, events = 0) {
  if (!R || !world) return;
  const out = getOut();
  const view = buildViewState(s, now, dt, events);
  try {
    const ret = R.update(out, view, dt, now);
    if (ret && typeof ret.catch === "function") ret.catch((err) => { lastRenderError = String(err?.message || err); });
  } catch (err) {
    lastRenderError = String(err?.message || err);
    if (!render._warned) { render._warned = true; console.warn("renderer update failed:", lastRenderError); }
  }
  const ri = readRendererInfo();
  if (ri) {
    RINFO = ri;
    if (Number.isFinite(ri.w) && ri.w > 1 && Number.isFinite(ri.h) && ri.h > 1) { G.RT.w = ri.w; G.RT.h = ri.h; }
  }
  const ratio = R && R.adaptive && Number.isFinite(R.adaptive.ratio) ? R.adaptive.ratio : null;
  if (ratio) { G.RT.w = Math.max(2, Math.round(G.cssW * ratio)); G.RT.h = Math.max(2, Math.round(G.cssH * ratio)); }
  G.canvasW = G.canvas?.width || G.cssW;
  G.canvasH = G.canvas?.height || G.cssH;
}

function hostRenderInfo() {
  const ri = readRendererInfo() || RINFO || {};
  const calls = Number.isFinite(ri.calls) ? ri.calls : Number.isFinite(ri.drawCalls) ? ri.drawCalls : 0;
  const tris = Number.isFinite(ri.tris) ? ri.tris : Number.isFinite(ri.triangles) ? ri.triangles : 0;
  const ratio = R && R.adaptive && Number.isFinite(R.adaptive.ratio) ? R.adaptive.ratio : null;
  return {
    ...ri,
    backend: renderBackend,
    w: G.RT.w, h: G.RT.h, canvasW: G.canvasW, canvasH: G.canvasH, cssW: G.cssW, cssH: G.cssH,
    quality: ri.quality !== undefined ? ri.quality : ratio != null ? ratio : "auto",
    fps: fpsShown, simUs: simUsEma, simMs: simUsEma / 1000,
    calls, tris,
    renderError: lastRenderError,
  };
}

// ============================================================================ main loop
function processEvents(events, s, now) {
  topSpeed = Math.max(topSpeed, s.speed * 3.6);
  if (events) handleEvents(events, s, now);
  if (s.mode === 5 || s.mode === 6) {
    if (!pendingSummary) {
      pendingSummary = { at: now + (s.mode === 6 ? 1900 : 1450), start: now, finished: s.mode === 6 };
      $("hud")?.classList.add("hud-out");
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
  frameEvents = 0;
  if (runTick) flight = readFlightInput();
  if (menuTick || runTick) {
    const t0 = performance.now();
    events = wasmTick(flight.input, flight.ax, flight.ay, realDt);
    frameEvents = events;
    const elapsed = performance.now() - t0;
    simUsEma = simUsEma * 0.9 + elapsed * 1000 * 0.1;
    stateObj = readOut(); runState = stateObj.mode;
    if (runTick) {
      topSpeed = Math.max(topSpeed, stateObj.speed * 3.6);
      if (events) handleEvents(events, stateObj, now);
      if (stateObj.mode === 3) sampleRivalTrails();
      if (stateObj.mode === 5 || stateObj.mode === 6) {
        if (!pendingSummary) {
          pendingSummary = { at: now + (stateObj.mode === 6 ? 1900 : 1450), start: now, finished: stateObj.mode === 6 };
          $("hud")?.classList.add("hud-out");
        }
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
  render(now, paused || summaryOpen ? 0 : realDt, s, frameEvents);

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
    get look() { return playerLook(); },
    get run() { return currentRun ? { ...currentRun } : null; },
    get wasmBytes() { return core.bytes; },
    get worldEntities() { return world ? Array.from(world.data) : []; },
    get rivals() { return core.ready ? readRivals() : []; },
    project(x, y, z) { return project(x, y, z); },
    get renderInfo() { return hostRenderInfo(); },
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
    setBoot(46, "Loading the Three.js render layer…");
    await initRenderer(); bindPointer(); exposeQA();
    setBoot(60, "Streaming terrain, sky and flyers from Blood…");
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
