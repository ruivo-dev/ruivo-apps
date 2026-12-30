// Daily and weekly challenges: one mountain, fixed seed and a rotating
// modifier per period, shared by everyone (all deterministic from the date,
// so no server is needed).
import { MAPS } from "./maps.js";

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ISO-ish week key (YYYY-Www), using the Thursday of the week as anchor.
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function hashStr(s) {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Rotating rules modifiers. Every one is small, legible and applied live.
export const MODIFIERS = [
  { id: "clear", name: "Clear skies", short: "×0.6 wind", desc: "Gentle crosswinds (×0.6).", wind: 0.6 },
  { id: "gale", name: "Gale warning", short: "×1.6 wind", desc: "Strong crosswinds (×1.6) — hold your line.", wind: 1.6 },
  { id: "tailwind", name: "Tailwind", short: "+3.2 tailwind", desc: "A steady tailwind pushes your speed.", tailwind: 3.2 },
  { id: "redalert", name: "Red alert", short: "risky gates ×2", desc: "Risky red gates pay double.", riskyMult: 2 },
];

export function modifierFor(key) {
  return MODIFIERS[hashStr(`mod-${key}`) % MODIFIERS.length];
}

export function dailyEntry(dateKey = todayKey()) {
  const h = hashStr(`summit-rush-${dateKey}`);
  const map = MAPS[h % MAPS.length];
  const seed = 1000 + (h % 90000);
  return { kind: "daily", date: dateKey, map, seed, modifier: modifierFor(dateKey) };
}

export function weeklyEntry(d = new Date()) {
  const key = weekKey(d);
  const h = hashStr(`summit-rush-week-${key}`);
  const map = MAPS[h % MAPS.length];
  const seed = 2000 + (h % 80000);
  return { kind: "weekly", date: key, key, map, seed, modifier: modifierFor(key) };
}
