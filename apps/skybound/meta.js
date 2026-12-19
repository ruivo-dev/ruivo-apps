// SB-005 owns this file. Contract: docs/skybound-design.md
// Pure persistence logic: versioned localStorage schema, shard bank,
// thrust/dash/magnet upgrades, top-5 scores, daily seed. No DOM, no three.
// SB-026 adds the player-settings schema (v2) and the colorblind-safe ring
// palettes. SB-044 adds v3: assist joins SETTINGS, gear picks, run contracts,
// run count and best-run splits. Still pure data/logic: no DOM, no three.

export const SCHEMA_VERSION = 3;
// Storage key stays v1 on purpose: the version lives inside the payload, so
// existing v1 saves are read and migrated in place instead of being orphaned.
export const META_KEY = "skybound-meta-v1";
// SB-020: game modes. Classic = the original 90s run; Storm Rush = 60s in the
// storm quarter with lightning hazards. Bests are tracked per mode.
export const MODE_IDS = ["classic", "storm"];
// SB-017: pre-schema home of the SB-012 first-run feather-hint seen-flag.
// loadMeta() migrates it into meta.hints.featherSeen and removes the key.
export const LEGACY_FEATHER_HINT_KEY = "skybound-feather-hint-seen-v1";
// SB-044: pre-v3 home of the assist level (SB-042 wrote it here). loadMeta()
// migrates it into meta.settings.assist and removes the key.
export const LEGACY_ASSIST_KEY = "skybound-assist-v1";

// 3 levels each; costs[level] is the price to go from `level` to `level + 1`.
export const UPGRADES = [
  { id: "thrust", name: "Turbo Cape", desc: "+thrust", baseCost: 50, costs: [50, 120, 250] },
  { id: "dash", name: "Blink Dash", desc: "faster dash recharge", baseCost: 60, costs: [60, 140, 280] },
  { id: "magnet", name: "Orb Magnet", desc: "pull pickups in", baseCost: 40, costs: [40, 100, 200] },
];

const UPGRADE_IDS = UPGRADES.map((u) => u.id);

// SB-044: gear picks are run modifiers, not stats. Three are offered on the
// results screen; the picked one is equipped for the next run.
export const GEAR = Object.freeze([
  { id: "headStart", name: "Head Start", desc: "Begin the run at LINK 3" },
  { id: "slipstream", name: "Slipstream", desc: "Threading a ring refunds your dash" },
  { id: "afterglow", name: "Afterglow", desc: "Near-misses feed FLOW twice as hard" },
  { id: "lodestone", name: "Lodestone", desc: "Magnet pull even at level 0" },
  { id: "longFuse", name: "Long Fuse", desc: "OVERDRIVE lasts 2 s longer" },
  { id: "stormChaser", name: "Storm Chaser", desc: "Storm near-misses pay double" },
]);
export const GEAR_IDS = Object.freeze(GEAR.map((g) => g.id));

// SB-044: one player-chosen objective per run (replaces the rotating 20 s
// missions). Completion pays shards + one gear charge.
export const CONTRACTS = Object.freeze([
  { id: "rings10", short: "10 RINGS · NO WALL", label: "Thread 10 rings without a wall hit", target: 10, reward: 25 },
  { id: "near5", short: "5 NEAR-MISSES", label: "5 near-misses in a row", target: 5, reward: 25 },
  { id: "flow2", short: "2 OVERDRIVES", label: "Fill FLOW to 100 twice", target: 2, reward: 25 },
  { id: "rescue2", short: "2 RESCUES", label: "Rescue 2 drones", target: 2, reward: 25 },
]);
export const CONTRACT_IDS = Object.freeze(CONTRACTS.map((c) => c.id));

// SB-026: player settings. This descriptor is the single source of truth for
// defaults, limits and enum values, so the settings UI (SB-027) and the
// normalize/get/set helpers below can never drift apart.
export const SETTINGS = Object.freeze({
  sensitivity: Object.freeze({ type: "number", def: 1.0, min: 0.4, max: 2.5, step: 0.05, label: "Look sensitivity" }),
  invertY: Object.freeze({ type: "boolean", def: false, label: "Invert Y" }),
  reducedMotion: Object.freeze({ type: "boolean", def: false, label: "Reduced motion" }),
  colorblind: Object.freeze({ type: "enum", def: "off", values: Object.freeze(["off", "deuteranopia", "protanopia", "tritanopia"]), label: "Colorblind mode" }),
  fov: Object.freeze({ type: "number", def: 62, min: 50, max: 80, step: 1, label: "Field of view" }),
  highContrast: Object.freeze({ type: "boolean", def: false, label: "High contrast" }),
  // SB-044 (follow-up from SB-042): the assist level now lives in the schema.
  assist: Object.freeze({ type: "enum", def: "LIGHT", values: Object.freeze(["OFF", "LIGHT", "STRONG"]), label: "Assist" }),
});
export const SETTING_KEYS = Object.freeze(Object.keys(SETTINGS));

// SB-026: base ring palette in world ring order (core cyan/pink, sunset
// amber/rose, storm violet/indigo). Plain hex strings so any consumer can do
// new THREE.Color(hex) or use it as a CSS value.
export const RING_COLORS = Object.freeze([
  "#22d3ee", "#f472b6", "#ffb020", "#ff6b4a", "#a78bfa", "#818cf8",
]);

// Colorblind-safe variants, same length/order contract as RING_COLORS. Chosen
// to stay pairwise distinct after simulating each deficiency (Machado 2009,
// severity 1.0): the base palette collapses violet/indigo under protanopia and
// red/green pairs elsewhere, so each mode gets its own re-map.
export const RING_PALETTES = Object.freeze({
  off: RING_COLORS,
  deuteranopia: Object.freeze(["#22d3ee", "#7cfc9a", "#f0e442", "#d55e00", "#009e73", "#0072b2"]),
  protanopia: Object.freeze(["#22d3ee", "#7cfc9a", "#facc15", "#d55e00", "#818cf8", "#f43f5e"]),
  tritanopia: Object.freeze(["#00e5ff", "#0072b2", "#f0e442", "#d55e00", "#cc79a7", "#b388ff"]),
});

const BOOL_TRUE = new Set([true, 1, "1", "true", "on", "yes"]);
const BOOL_FALSE = new Set([false, 0, "0", "false", "off", "no"]);

// Validates/clamps one setting value. Unknown keys -> undefined. Invalid or
// missing values fall back to the descriptor default; numeric strings from
// hand-edited saves are accepted, out-of-range numbers are clamped.
export function normalizeSetting(key, value) {
  const spec = SETTINGS[key];
  if (!spec) return undefined;
  if (spec.type === "boolean") {
    const v = typeof value === "string" ? value.trim().toLowerCase() : value;
    if (BOOL_TRUE.has(v)) return true;
    if (BOOL_FALSE.has(v)) return false;
    return spec.def;
  }
  if (spec.type === "number") {
    if (value === null || value === undefined || value === "") return spec.def;
    const n = Number(value);
    if (Number.isNaN(n)) return spec.def;
    return Math.min(spec.max, Math.max(spec.min, n));
  }
  const id = typeof value === "string" ? value.trim() : "";
  // Case-insensitive match so "LIGHT" and "light" both land on the enum value.
  const match = spec.values.find((v) => v.toLowerCase() === id.toLowerCase());
  return match || spec.def;
}

export function defaultSettings() {
  const out = {};
  for (const key of SETTING_KEYS) out[key] = SETTINGS[key].def;
  return out;
}

// Reads one setting off a meta object (partial/corrupt shapes safe).
export function getSetting(meta, key) {
  if (!SETTINGS[key]) return undefined;
  const raw = meta && meta.settings && typeof meta.settings === "object" ? meta.settings[key] : undefined;
  return normalizeSetting(key, raw);
}

// Mutates meta.settings[key] with the normalized value and returns it.
// Unknown key or non-object meta -> undefined, no mutation.
export function setSetting(meta, key, value) {
  if (!meta || typeof meta !== "object" || !SETTINGS[key]) return undefined;
  const v = normalizeSetting(key, value);
  if (!meta.settings || typeof meta.settings !== "object") meta.settings = defaultSettings();
  meta.settings[key] = v;
  return v;
}

// Ring colors for a colorblind mode; unknown modes fall back to the base
// palette. Returns a fresh array so callers may mutate/sort it freely.
export function paletteFor(colorblind) {
  const id = normalizeSetting("colorblind", colorblind);
  return (RING_PALETTES[id] || RING_PALETTES.off).slice();
}

export function defaultMeta() {
  return {
    version: SCHEMA_VERSION,
    shards: 0,
    levels: { thrust: 0, dash: 0, magnet: 0 },
    best: 0, // legacy aggregate, kept in sync (= max of bests) for old readers
    bests: { classic: 0, storm: 0 }, // SB-020: per-mode personal bests
    scores: [], // top 5: [{ score, date }] newest schema; plain numbers migrate in
    muted: false,
    hints: { featherSeen: false }, // SB-017: SB-012 first-run hint flag (was its own localStorage key)
    settings: defaultSettings(), // SB-026: sensitivity/invertY/reducedMotion/colorblind/fov/highContrast (+ SB-044 assist)
    // ---- SB-044 fun-loop v2 (all migration-safe: old saves default these) ----
    runs: 0,                 // finished runs; the results headline reads RUN n
    gear: [],                // gear ids ever picked
    gearEquipped: null,      // gear active on the next run
    gearCharge: 0,           // contract completions; one pays for a gear reroll
    contract: "rings10",     // player-chosen run contract id
    splits: null,            // best run's split times: { score, rings: { 8, 18, 28 } }
  };
}

// localStorage may be absent (Node) or throw on access (Safari private mode).
function storage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function clampCount(v, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.floor(n), max);
}

function levelOf(meta, id) {
  const up = UPGRADES.find((u) => u.id === id);
  const raw = meta && meta.levels ? meta.levels[id] : 0;
  return up ? clampCount(raw, up.costs.length) : 0;
}

function normalizeScores(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const e of raw) {
    if (typeof e === "number") { // pre-SB-005 stub stored bare numbers
      if (Number.isFinite(e) && e >= 0) out.push({ score: Math.floor(e), date: "" });
    } else if (e && typeof e === "object" && Number.isFinite(Number(e.score)) && Number(e.score) >= 0) {
      out.push({ score: Math.floor(Number(e.score)), date: typeof e.date === "string" ? e.date : "" });
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, 5);
}

// SB-044: best-run splits (seconds at ring 8/18/28). Unknown/malformed
// entries are dropped, so an old or hand-edited save simply has no ghost.
function normalizeSplits(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rings = {};
  for (const n of [8, 18, 28]) {
    const v = Number(raw.rings?.[n]);
    if (Number.isFinite(v) && v >= 0) rings[n] = Math.round(v * 100) / 100;
  }
  if (!Object.keys(rings).length) return null;
  return { score: clampCount(raw.score), rings };
}

// Migration-safe sanitizer: any stored/partial/corrupt shape becomes a valid
// current-schema meta. Unknown versions are sanitized best-effort, never dropped.
export function normalizeMeta(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaultMeta();
  const scores = normalizeScores(raw.scores);
  const m = defaultMeta();
  m.shards = clampCount(raw.shards);
  for (const id of UPGRADE_IDS) m.levels[id] = levelOf(raw, id);
  // SB-020 per-mode bests. Migration: the old single numeric `best` was earned
  // in Classic (the only mode), so it seeds bests.classic only when the save
  // has no `bests` object yet. Once `bests` exists, the aggregate `best` is
  // derived from it (a stale aggregate must not inflate Classic).
  const rawBests = raw.bests && typeof raw.bests === "object" && !Array.isArray(raw.bests) ? raw.bests : null;
  const legacyBest = clampCount(raw.best);
  m.bests.classic = Math.max(clampCount(rawBests?.classic), rawBests ? 0 : legacyBest);
  m.bests.storm = clampCount(rawBests?.storm);
  m.best = Math.max(legacyBest, m.bests.classic, m.bests.storm, scores.length ? scores[0].score : 0);
  m.scores = scores;
  m.muted = raw.muted === true;
  // SB-017: hint flags survive normalize; accept the nested schema shape plus
  // flat legacy spellings so any partial/hand-edited save still sanitizes.
  const rawHints = raw.hints && typeof raw.hints === "object" ? raw.hints : {};
  m.hints.featherSeen = rawHints.featherSeen === true || raw.featherSeen === true || raw.featherHintSeen === true;
  // SB-026: settings schema (v2). v1 saves have no `settings` at all, so every
  // field normalizes independently: missing/partial/corrupt objects fill from
  // descriptor defaults, valid values survive, out-of-range values clamp.
  const rawSettings = raw.settings && typeof raw.settings === "object" && !Array.isArray(raw.settings) ? raw.settings : {};
  for (const key of SETTING_KEYS) m.settings[key] = normalizeSetting(key, rawSettings[key]);
  // SB-044: gear/contracts/runs/splits. Every field is independent, so a v1 or
  // v2 save keeps shards/levels/bests/settings/hints and just gains defaults.
  m.runs = clampCount(raw.runs);
  const rawGear = Array.isArray(raw.gear) ? raw.gear : [];
  m.gear = [...new Set(rawGear.filter((id) => GEAR_IDS.includes(id)))];
  m.gearEquipped = GEAR_IDS.includes(raw.gearEquipped) ? raw.gearEquipped : null;
  m.gearCharge = clampCount(raw.gearCharge);
  m.contract = CONTRACT_IDS.includes(raw.contract) ? raw.contract : CONTRACTS[0].id;
  m.splits = normalizeSplits(raw.splits);
  return m;
}

export function loadMeta() {
  const s = storage();
  if (!s) return defaultMeta();
  let meta, rawObj = null;
  try {
    const raw = s.getItem(META_KEY);
    rawObj = raw ? JSON.parse(raw) : null;
    meta = rawObj ? normalizeMeta(rawObj) : defaultMeta(); // corrupt JSON throws -> defaults below
  } catch { meta = defaultMeta(); }
  // SB-017 migration: the SB-012 feather hint kept its seen-flag in its own
  // localStorage key. Fold that into the schema once, persist, drop the old key.
  // Legacy values other than "1" (absent/garbage) mean "not seen" — no migration.
  try {
    if (!meta.hints.featherSeen && s.getItem(LEGACY_FEATHER_HINT_KEY) === "1") {
      meta.hints.featherSeen = true;
      saveMeta(meta);
      try { s.removeItem(LEGACY_FEATHER_HINT_KEY); } catch {}
    }
  } catch {}
  // SB-044 migration: assist moved from its own key (SB-042) into SETTINGS.
  // Only migrate when the save has no assist yet, so a schema value always wins.
  try {
    const legacyAssist = s.getItem(LEGACY_ASSIST_KEY);
    const alreadyInSchema = !!(rawObj && rawObj.settings && typeof rawObj.settings === "object" && "assist" in rawObj.settings);
    if (legacyAssist !== null && !alreadyInSchema) {
      meta.settings.assist = normalizeSetting("assist", legacyAssist);
      saveMeta(meta);
      try { s.removeItem(LEGACY_ASSIST_KEY); } catch {}
    }
  } catch {}
  return meta;
}

// Returns true if persisted. Caller owns save timing (buyUpgrade does not save).
export function saveMeta(m) {
  const s = storage();
  if (!s) return false;
  try { s.setItem(META_KEY, JSON.stringify(normalizeMeta(m))); return true; } catch { return false; }
}

function resolveUpgrade(u) {
  if (typeof u === "string") return UPGRADES.find((x) => x.id === u) || null;
  if (u && typeof u === "object") return UPGRADES.find((x) => x.id === u.id) || null;
  return null;
}

// Cost of the next level of upgrade `u` (object or id) given meta, or null if maxed/unknown.
export function nextCost(u, meta) {
  const up = resolveUpgrade(u);
  if (!up) return null;
  const lvl = levelOf(meta, up.id);
  return lvl < up.costs.length ? up.costs[lvl] : null;
}

// Deducts shards and raises the level in place. False: unknown/maxed/insufficient.
// Does not persist — call saveMeta(meta) after a successful purchase.
export function buyUpgrade(meta, id) {
  const up = resolveUpgrade(id);
  if (!up || !meta || typeof meta !== "object") return false;
  const cost = nextCost(up, meta);
  if (cost === null) return false;
  const shards = clampCount(meta.shards);
  if (shards < cost) return false;
  if (!meta.levels || typeof meta.levels !== "object") meta.levels = { thrust: 0, dash: 0, magnet: 0 };
  meta.shards = shards - cost;
  meta.levels[up.id] = levelOf(meta, up.id) + 1;
  return true;
}

// Level 0 is neutral (×1) for every effect. Per level:
//   thrust       ×(1 + 0.15·L)   → max ×1.45
//   dashCd       ×(1 − 0.16·L)   → max ×0.52 (of the base 2.2s cooldown)
//   magnetRadius ×(1 + 0.6·L)    → max ×2.8
export function multipliers(meta) {
  return {
    thrust: 1 + 0.15 * levelOf(meta, "thrust"),
    dashCd: Math.max(0.4, 1 - 0.16 * levelOf(meta, "dash")),
    magnetRadius: 1 + 0.6 * levelOf(meta, "magnet"),
  };
}

function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Inserts {score, date} into the top 5 (desc). Returns rank 0..4, or -1 if the
// score is invalid or did not make the table. Also raises m.best.
export function addScore(m, score, dateStr) {
  if (!m || typeof m !== "object") return -1;
  const s = Number(score);
  if (!Number.isFinite(s) || s < 0) return -1;
  const entry = { score: Math.floor(s), date: typeof dateStr === "string" && dateStr ? dateStr : todayStr() };
  m.scores = normalizeScores(m.scores);
  m.scores.push(entry);
  m.scores.sort((a, b) => b.score - a.score);
  const rank = m.scores.indexOf(entry);
  m.scores = m.scores.slice(0, 5);
  m.best = Math.max(clampCount(m.best), entry.score);
  return rank < 5 ? rank : -1;
}

// SB-020: per-mode best reads/writes. modeBest tolerates pre-SB-020 shapes
// (no `bests` object): the legacy `best` counted as Classic, Storm starts 0.
export function modeBest(m, mode) {
  const id = MODE_IDS.includes(mode) ? mode : "classic";
  const bests = m && typeof m.bests === "object" && m.bests ? m.bests : null;
  if (bests) return clampCount(bests[id]);
  return id === "classic" ? clampCount(m?.best) : 0;
}

// Raises the best for `mode` (never lowers) and re-derives the legacy
// aggregate `best`. Does not persist — call saveMeta(meta) after.
export function setModeBest(m, mode, score) {
  if (!m || typeof m !== "object") return -1;
  const id = MODE_IDS.includes(mode) ? mode : "classic";
  if (!m.bests || typeof m.bests !== "object") m.bests = { classic: 0, storm: 0 };
  const s = clampCount(score);
  if (s > clampCount(m.bests[id])) m.bests[id] = s;
  m.best = Math.max(clampCount(m.bests.classic), clampCount(m.bests.storm), clampCount(m.best));
  return clampCount(m.bests[id]);
}

export function dailySeed(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

// SB-044: the next thing the shard bank is working toward. The closest upgrade
// wins (highest progress); when everything is maxed it falls back to the
// gear-charge cosmetic track so the bar always has an honest target.
const ROMAN = ["I", "II", "III", "IV", "V"];
export function nextUnlock(meta) {
  let best = null;
  for (const u of UPGRADES) {
    const cost = nextCost(u, meta);
    if (cost === null) continue;
    const shards = clampCount(meta?.shards);
    const pct = Math.min(100, Math.round((shards / cost) * 100));
    const item = {
      id: u.id, kind: "upgrade", name: `${u.name} ${ROMAN[Math.min(ROMAN.length - 1, levelOf(meta, u.id) + 1)]}`,
      cost, shards, pct,
    };
    if (!best || pct > best.pct) best = item;
  }
  if (best) return best;
  const charge = clampCount(meta?.gearCharge) % 3;
  return { id: "cosmetic", kind: "cosmetic", name: "Trail Sigil", cost: 3, shards: charge, pct: Math.round((charge / 3) * 100) };
}

export function mulberry32(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Self-test (Node, fake localStorage). Repo has no package.json type:module,
// so import a .mjs copy of this file (keep scratch inside the worktree):
//   mkdir -p .sb-scratch && cp apps/skybound/meta.js .sb-scratch/meta.mjs
//   node --input-type=module -e "
//     const s = new Map(); globalThis.localStorage = { getItem: k => s.get(k) ?? null, setItem: (k,v)=>s.set(k,v) };
//     const m = await import('./.sb-scratch/meta.mjs');
//     let meta = m.loadMeta(); meta.shards = 200;
//     console.log(m.buyUpgrade(meta,'thrust'), m.nextCost('thrust',meta), m.multipliers(meta));
//     console.log(m.addScore(meta, 1200, '2026-12-19'), m.addScore(meta, 300), meta.best);
//     console.log(m.setModeBest(meta,'storm',900), m.modeBest(meta,'storm'), meta.bests);
//     console.log(m.setSetting(meta,'sensitivity',99), m.getSetting(meta,'sensitivity'), m.paletteFor('deuteranopia'));
//     m.saveMeta(meta); console.log(JSON.stringify(m.loadMeta()) === JSON.stringify(m.normalizeMeta(meta)));
//   "
// (SB-020 migration check: seed localStorage with '{"best":1234}' before
// loadMeta() -> bests.classic === 1234, bests.storm === 0.)
