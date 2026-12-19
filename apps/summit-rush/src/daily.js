// Daily challenge: one mountain + seed per calendar day, shared by everyone
// (the seed comes from the date, so no server is needed).
import { MAPS } from "./maps.js";

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hashStr(s) {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dailyEntry(dateKey = todayKey()) {
  const h = hashStr(`summit-rush-${dateKey}`);
  const map = MAPS[h % MAPS.length];
  const seed = 1000 + (h % 90000);
  return { date: dateKey, map, seed };
}
