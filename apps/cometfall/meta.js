/**
 * meta.js - persistence and between-run progression.
 *
 * Everything lives in one versioned localStorage key. Loading is defensive:
 * a corrupt or partial save falls back to defaults field by field, so a bad
 * write can never brick the game.
 */

import { SKINS, ACHIEVEMENTS } from "./unlocks.js";
import { WORLDS, worldByNumber } from "./worlds.js";

const KEY = "cometfall.save.v1";

export const PERKS = [
  {
    id: "core",
    icon: "☄",
    name: "Front Money",
    desc: "Start every run with +1 extra pearl per level (capped at 9).",
    summary: (level) => `+${level} pearl${level === 1 ? "" : "s"} at run start`,
    max: 5,
    cost: (level) => 6 + level * 5,
  },
  {
    id: "tilt",
    icon: "⟿",
    name: "Steady Hand",
    desc: "+1 updraft charge each stage per level.",
    summary: (level) => `+${level} updraft${level === 1 ? "" : "s"} each stage`,
    max: 4,
    cost: (level) => 5 + level * 4,
  },
  {
    id: "lens",
    icon: "◈",
    name: "Sharp Eye",
    desc: "+6% score from every peg per level.",
    summary: (level) => `+${level * 6}% peg score`,
    max: 8,
    cost: (level) => 4 + level * 3,
  },
  {
    id: "twin",
    icon: "⚭",
    name: "Twin Pearl",
    desc: "+8% chance a drop splits into two pearls per level.",
    summary: (level) => `${level * 8}% split chance`,
    max: 5,
    cost: (level) => 9 + level * 6,
  },
  {
    id: "gate",
    icon: "▣",
    name: "House Credit",
    desc: "+1 gate refund each table per level.",
    summary: (level) => `+${level} gate refund${level === 1 ? "" : "s"} each table`,
    max: 3,
    cost: (level) => 12 + level * 8,
  },
  {
    id: "boost",
    icon: "★",
    name: "High Limit",
    desc: "+8% jackpot charge per level.",
    summary: (level) => `+${level * 8}% jackpot charge`,
    max: 4,
    cost: (level) => 10 + level * 8,
  },
  {
    id: "broker",
    icon: "◈",
    name: "House Cut",
    desc: "+8% chips banked per level.",
    summary: (level) => `+${level * 8}% chips banked`,
    max: 3,
    cost: (level) => 18 + level * 10,
  },
  {
    id: "spark",
    icon: "✹",
    name: "Short Fuse",
    desc: "Fever starts one multiplier step earlier per level.",
    summary: (level) => `Fever at ×${3 - 0.5 * level}`,
    max: 2,
    cost: (level) => 25 + level * 15,
  },
];

export const DAILY_RULES = [
  { id: "hot", name: "Hot Table", desc: "Jackpot charges 50% faster" },
  { id: "pockets", name: "Deep Pockets", desc: "Start with 7 pearls" },
  { id: "triple", name: "Triple Threat", desc: "Slot triples pay 5×" },
  { id: "dice", name: "Loaded Dice", desc: "+1 updraft each table" },
  { id: "fuse", name: "Short Fuse", desc: "Fever starts at ×2.5" },
];

/** Same Daily rule for everyone on a given YYYY-MM-DD key. */
export function dailyRuleFor(dateKey) {
  let h = 2166136261;
  const text = `daily-rule:${dateKey ?? ""}`;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return DAILY_RULES[(h >>> 0) % DAILY_RULES.length];
}

/** Total Chip Cage cost for all perks (used by balance/QA checks). */
export const PERK_TOTAL_COST = PERKS.reduce((sum, perk) => sum + Array.from({ length: perk.max }, (_, i) => perk.cost(i)).reduce((a, b) => a + b, 0), 0);

const DEFAULTS = {
  bestScore: 0,
  bestStage: 0,
  bestCombo: 1,
  stardust: 0,
  runs: 0,
  world: 1,
  worldUnlocked: 1,
  houseRules: 0,
  houseUnlocked: 0,
  perks: { core: 0, tilt: 0, lens: 0, twin: 0, gate: 0, boost: 0, broker: 0, spark: 0 },
  settings: { muted: false, reduceMotion: false, bloom: true, pixel: true, shake: true, musicVolume: 0.7, sfxVolume: 0.8, allPopups: false, trajectory: false },
  tutorialDone: false,
  daily: { date: null, best: 0, streak: 0, last: null, history: [] },
  skins: { unlocked: ["ember"], selected: "ember" },
  achievements: {},
};

function num(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function sanitize(raw) {
  const save = structuredClone(DEFAULTS);
  if (!raw || typeof raw !== "object") return save;
  save.bestScore = Math.max(0, num(raw.bestScore, 0));
  save.bestStage = Math.max(0, num(raw.bestStage, 0));
  save.bestCombo = Math.max(1, num(raw.bestCombo, 1));
  save.stardust = Math.max(0, num(raw.stardust, 0));
  save.runs = Math.max(0, num(raw.runs, 0));
  // Worlds: worldUnlocked is the furthest area earned; world is the selected
  // starting area and can never point past what is unlocked.
  save.worldUnlocked = Math.max(1, Math.min(WORLDS.length, Math.floor(num(raw.worldUnlocked, 1))));
  save.world = Math.max(1, Math.min(save.worldUnlocked, Math.floor(num(raw.world, 1))));
  save.houseUnlocked = Math.max(0, Math.min(3, Math.floor(num(raw.houseUnlocked, 0))));
  save.houseRules = Math.max(0, Math.min(save.houseUnlocked, Math.floor(num(raw.houseRules, 0))));
  for (const perk of PERKS) {
    const level = Math.floor(num(raw.perks?.[perk.id], 0));
    save.perks[perk.id] = Math.max(0, Math.min(perk.max, level));
  }
  save.settings.muted = Boolean(raw.settings?.muted);
  save.settings.reduceMotion = Boolean(raw.settings?.reduceMotion);
  save.settings.bloom = raw.settings?.bloom !== false;
  save.settings.pixel = raw.settings?.pixel !== false;
  save.settings.shake = raw.settings?.shake !== false;
  save.settings.allPopups = Boolean(raw.settings?.allPopups);
  save.settings.trajectory = Boolean(raw.settings?.trajectory);
  save.settings.musicVolume = Math.max(0, Math.min(1, num(raw.settings?.musicVolume, 0.7)));
  save.settings.sfxVolume = Math.max(0, Math.min(1, num(raw.settings?.sfxVolume, 0.8)));
  save.tutorialDone = Boolean(raw.tutorialDone);
  if (typeof raw.daily?.date === "string") save.daily.date = raw.daily.date;
  if (typeof raw.daily?.last === "string") save.daily.last = raw.daily.last;
  save.daily.best = Math.max(0, num(raw.daily?.best, 0));
  save.daily.streak = Math.max(0, Math.floor(num(raw.daily?.streak, 0)));
  if (Array.isArray(raw.daily?.history)) {
    save.daily.history = raw.daily.history
      .filter((e) => e && typeof e.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
      .map((e) => ({ date: e.date, score: Math.max(0, num(e.score, 0)) }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);
  }

  // Souvenirs: only known ids survive, Ember is always available and the
  // selected skin must be one that is actually unlocked.
  const knownSkins = SKINS.map((s) => s.id);
  save.skins.unlocked = ["ember"];
  if (Array.isArray(raw.skins?.unlocked)) {
    for (const id of raw.skins.unlocked) if (knownSkins.includes(id) && !save.skins.unlocked.includes(id)) save.skins.unlocked.push(id);
  }
  if (typeof raw.skins?.selected === "string" && save.skins.unlocked.includes(raw.skins.selected)) {
    save.skins.selected = raw.skins.selected;
  }
  for (const achievement of ACHIEVEMENTS) {
    if (raw.achievements?.[achievement.id]) save.achievements[achievement.id] = true;
  }
  return save;
}

export function freshSave() {
  return structuredClone(DEFAULTS);
}

export function loadSave(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    const text = store?.getItem(KEY);
    return sanitize(text ? JSON.parse(text) : null);
  } catch {
    return freshSave();
  }
}

export function persist(save, storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    store?.setItem(KEY, JSON.stringify(save));
  } catch {
    /* private mode or quota: the run still works, it just won't persist */
  }
}

export function perkLevel(save, id) {
  return save.perks?.[id] ?? 0;
}

export function perkCost(save, id) {
  const perk = PERKS.find((p) => p.id === id);
  if (!perk) return Infinity;
  const level = perkLevel(save, id);
  return level >= perk.max ? Infinity : perk.cost(level);
}

/** Spend stardust on one perk level. Returns true when bought. */
export function buyPerk(save, id) {
  const cost = perkCost(save, id);
  if (!Number.isFinite(cost) || save.stardust < cost) return false;
  save.stardust -= cost;
  save.perks[id] = perkLevel(save, id) + 1;
  return true;
}

/**
 * Fold a finished run into the save: bests, run count and stardust.
 * Returns the stardust earned by this run.
 */
export function bankRun(save, run) {
  const dust = Math.max(0, Math.round(run.dust ?? 0));
  save.stardust += dust;
  save.runs += 1;
  const record = run.score > save.bestScore;
  save.bestScore = Math.max(save.bestScore, Math.round(run.score ?? 0));
  save.bestStage = Math.max(save.bestStage, Math.round(run.stage ?? 0));
  save.bestCombo = Math.max(save.bestCombo, run.bestCombo ?? 1);
  if (run.daily) {
    const score = Math.round(run.score ?? 0);
    const key = run.dailyDate ?? todayKey();
    if (save.daily.date !== key) {
      save.daily.streak = save.daily.last === dayBefore(key) ? save.daily.streak + 1 : 1;
      save.daily.last = key;
      save.daily.date = key;
      save.daily.best = score;
    } else {
      save.daily.best = Math.max(save.daily.best, score);
    }
    const history = Array.isArray(save.daily.history) ? save.daily.history : [];
    const existing = history.find((e) => e.date === key);
    if (existing) existing.score = Math.max(existing.score, score);
    else history.push({ date: key, score });
    save.daily.history = history.sort((a, b) => a.date.localeCompare(b.date)).slice(-7);
  }
  return { dust, record };
}

/** The local calendar day before a YYYY-MM-DD key. */
function dayBefore(key) {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(year, month - 1, day - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Local calendar day key, shared by the Daily Drop and the title screen. */
export function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Chips for a run: depth pays, score pays a little, capped per run. */
export function runDust({ score, stage }) {
  const depth = Math.max(0, stage - 1) * 2;
  const bonus = Math.floor(Math.sqrt(Math.max(0, score)) / 120);
  return Math.min(45, 6 + depth + bonus);
}

/** Record a cleared world boss, unlocking and selecting the next area. */
export function unlockWorld(save, clearedWorld) {
  const next = Math.min(WORLDS.length, Math.max(1, Math.round(Number(clearedWorld)) || 1) + 1);
  if (next <= save.worldUnlocked) return null;
  save.worldUnlocked = next;
  save.world = next;
  return worldByNumber(next);
}

/** Pick a starting area; only unlocked areas can be selected. */
export function selectWorld(save, world) {
  const max = save.worldUnlocked ?? 1;
  save.world = Math.max(1, Math.min(max, Math.round(Number(world)) || 1));
  return save.world;
}

/** Cycle through unlocked areas (used by the title-screen world button). */
export function cycleWorld(save) {
  const max = save.worldUnlocked ?? 1;
  save.world = ((save.world ?? 1) % max) + 1;
  return save.world;
}

export const SAVE_KEY = KEY;
