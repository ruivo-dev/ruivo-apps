/**
 * meta.js - persistence and between-run progression.
 *
 * Everything lives in one versioned localStorage key. Loading is defensive:
 * a corrupt or partial save falls back to defaults field by field, so a bad
 * write can never brick the game.
 */

import { SKINS, ACHIEVEMENTS } from "./unlocks.js";

const KEY = "cometfall.save.v1";

export const PERKS = [
  {
    id: "core",
    icon: "☄",
    name: "Deep Current",
    desc: "+1 pearl at the start of every run.",
    max: 3,
    cost: (level) => 6 + level * 5,
  },
  {
    id: "tilt",
    icon: "⟿",
    name: "Steady Hand",
    desc: "+1 updraft charge each stage.",
    max: 3,
    cost: (level) => 5 + level * 4,
  },
  {
    id: "lens",
    icon: "◈",
    name: "Keen Lens",
    desc: "+6% score from every peg.",
    max: 5,
    cost: (level) => 4 + level * 3,
  },
  {
    id: "twin",
    icon: "⚭",
    name: "Split Pearl",
    desc: "+8% chance a drop splits into two pearls.",
    max: 3,
    cost: (level) => 9 + level * 6,
  },
];

const DEFAULTS = {
  bestScore: 0,
  bestStage: 0,
  bestCombo: 1,
  stardust: 0,
  runs: 0,
  perks: { core: 0, tilt: 0, lens: 0, twin: 0 },
  settings: { muted: false, reduceMotion: false, bloom: true, pixel: true },
  daily: { date: null, best: 0, streak: 0, last: null },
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
  for (const perk of PERKS) {
    const level = Math.floor(num(raw.perks?.[perk.id], 0));
    save.perks[perk.id] = Math.max(0, Math.min(perk.max, level));
  }
  save.settings.muted = Boolean(raw.settings?.muted);
  save.settings.reduceMotion = Boolean(raw.settings?.reduceMotion);
  save.settings.bloom = raw.settings?.bloom !== false;
  save.settings.pixel = raw.settings?.pixel !== false;
  if (typeof raw.daily?.date === "string") save.daily.date = raw.daily.date;
  if (typeof raw.daily?.last === "string") save.daily.last = raw.daily.last;
  save.daily.best = Math.max(0, num(raw.daily?.best, 0));
  save.daily.streak = Math.max(0, Math.floor(num(raw.daily?.streak, 0)));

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

/** Stardust for a run: depth pays, score pays a little. */
export function runDust({ score, stage }) {
  return Math.floor(score / 700) + Math.max(0, stage - 1) * 2;
}

export const SAVE_KEY = KEY;
