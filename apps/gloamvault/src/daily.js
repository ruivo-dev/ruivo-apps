// Daily Vault: a date-derived seed everyone shares for the day, the records
// kept per day in the save, and the text summary used by the share button.
//
// The seed is a pure function of the UTC date, so two players in different
// time zones still descend into the same vault on the same day. Free descent
// never touches any of this; it keeps its own random seed.

import { loadSave, writeSave } from "./save.js";

const KEEP_DAYS = 60;
const SEED_SALT = "gloamvault";

export function dateKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function humanDate(key = dateKey()) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

// FNV-1a, 32-bit: stable across engines and platforms, no Math.random.
export function hashSeed(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function dailySeed(key = dateKey()) {
  return hashSeed(`${SEED_SALT}:${key}`);
}

// Each floor gets its own deterministic seed derived from the run's base seed.
export function floorSeed(seed, floor) {
  return hashSeed(`${seed >>> 0}:${floor}`);
}

export function seedLabel(seed) {
  return (seed >>> 0).toString(16).toUpperCase().padStart(8, "0");
}

export function randomSeed() {
  return (Math.random() * 0x100000000) >>> 0;
}

export function todayDaily(now = new Date()) {
  const key = dateKey(now);
  const seed = dailySeed(key);
  return {
    key,
    seed,
    label: seedLabel(seed),
    date: humanDate(key),
    record: loadSave().daily?.[key] ?? null,
  };
}

// Records a finished Daily Vault run: the day is marked played and only a
// better result replaces the stored best.
export function recordDaily(key, result) {
  const save = loadSave();
  const prev = save.daily?.[key] ?? {};
  const floor = result.floor ?? 0;
  const kills = result.kills ?? 0;
  const isBest =
    !(prev.runs > 0) ||
    floor > (prev.bestFloor ?? 0) ||
    (floor === (prev.bestFloor ?? 0) && kills > (prev.bestKills ?? 0));
  const entry = {
    runs: (prev.runs ?? 0) + 1,
    bestFloor: Math.max(prev.bestFloor ?? 0, floor),
    bestKills: Math.max(prev.bestKills ?? 0, kills),
    bestGloam: Math.max(prev.bestGloam ?? 0, result.gloam ?? 0),
    bestTime: isBest ? (result.duration ?? 0) : (prev.bestTime ?? 0),
    bestClass: isBest ? (result.classId ?? null) : (prev.bestClass ?? null),
    at: Date.now(),
  };
  const days = { ...save.daily, [key]: entry };
  const kept = {};
  for (const k of Object.keys(days).sort().slice(-KEEP_DAYS)) kept[k] = days[k];
  writeSave({ daily: kept });
  return entry;
}

// Days with at least one finished run.
export function dailyPlayedDays() {
  return Object.values(loadSave().daily ?? {}).filter((d) => (d?.runs ?? 0) > 0)
    .length;
}

const clock = (seconds = 0) => {
  const m = Math.floor(seconds / 60);
  const s = String(Math.round(seconds) % 60).padStart(2, "0");
  return `${m}:${s}`;
};

// The emoji summary the share button copies.
export function shareText(run) {
  const head = run.daily
    ? `Gloamvault · Daily Vault ${humanDate(run.daily)}`
    : "Gloamvault · Free descent";
  const ended =
    run.reason === "death"
      ? `fell on floor ${run.floor}`
      : run.reason === "abandon"
        ? `left on floor ${run.floor}`
        : `escaped floor ${run.floor}`;
  return [
    head,
    `${run.glyph ?? "◆"} ${run.className ?? "Wanderer"} · ${ended}`,
    `☠ ${run.kills ?? 0} kills · ⏱ ${clock(run.duration ?? 0)}`,
    `Seed ${seedLabel(run.seed ?? 0)} · apps.ruivo.dev/gloamvault`,
  ].join("\n");
}
