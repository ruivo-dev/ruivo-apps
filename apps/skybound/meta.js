// SB-005 owns this file. Contract: docs/skybound-design.md
// PLACEHOLDER — SB-005 replaces with real persistence + upgrade defs.
export const UPGRADES = [
  { id: "thrust", name: "Turbo Cape", desc: "+thrust", costs: [50, 120, 250] },
  { id: "dash", name: "Blink Dash", desc: "faster dash recharge", costs: [60, 140, 280] },
  { id: "magnet", name: "Orb Magnet", desc: "pull pickups in", costs: [40, 100, 200] },
];
const KEY = "skybound-meta-v1";
export function loadMeta() {
  try { const m = JSON.parse(localStorage.getItem(KEY)); if (m) return m; } catch {}
  return { shards: 0, levels: { thrust: 0, dash: 0, magnet: 0 }, best: 0, scores: [], muted: false };
}
export function saveMeta(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch {} }
export function addScore(m, score) { m.scores.push(score); m.scores.sort((a, b) => b - a); m.scores = m.scores.slice(0, 5); return m.scores.indexOf(score); }
export function dailySeed() { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
export function mulberry32(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
