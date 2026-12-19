// SKYBOUND release version + changelog (mirrors lumen-drift/version.js pattern).
// Orchestrator bumps on merge/deploy: minor for features, patch for fixes.
export const SKYBOUND_VERSION = "0.5.0";
export const SKYBOUND_CHANGELOG = [
  { v: "0.5.0", date: "2026-12-19", notes: "Online live + sky: daily-seed leaderboard panel with rank + pilot name, ghost racer marker replaying the best run (SB-015), gradient sky dome with sun glow (SB-013). Backend per-game partition still pending on api service (client degrades gracefully)." },
  { v: "0.4.0", date: "2026-12-19", notes: "Feel + online client: keyboard 150ms axis ramp + first-run feather hint, dynamic resolution tier on mobile (SB-012); daily-seed leaderboard + 10Hz ghost client module merged (SB-014, wiring next); sky dome pass in flight (SB-013)." },
  { v: "0.3.1", date: "2026-12-19", notes: "Perf/feel QA fixes (SB-009): mobile pixel-ratio tier 1.5 (+37% fps SwiftShader, fill-bound), camera z feed-forward (hero 55px -> 126px at cruise on mobile), fx particle/wind hot-loop cuts, single gamepad poll, audio unlock on any gesture, Clock->Timer, blur/resize(LocalStorage-throw) sweep clean." },
  { v: "0.3.0", date: "2026-12-19", notes: "Wave 2: scoring ramp (combo curve to effective x11), anti-farm near-miss (pays, no chain raise), rotating 20s missions with shard bonuses, last-10s Frenzy x2 shards, gentle ring/drone difficulty climb, cape streaming fix, shop/menu layout fixes (desktop/mobile)." },
  { v: "0.2.0", date: "2026-12-19", notes: "First flight: vertical slice live. Spring-damper hero + verlet cape, instanced neon canyon city with seeded 16-ring course, smashable billboards, rescue drones, pooled FX + synth audio, meta upgrades/shop, touch + gamepad. Wave 2 next: gameplay tuning/missions (SB-006), cape polish (SB-010), shop-row fix (SB-011)." },
  { v: "0.2.0", date: "2026-12-19", notes: "First flight: vertical slice live. Spring-damper hero + verlet cape, instanced neon canyon city with seeded 16-ring course, smashable billboards, rescue drones, pooled FX + synth audio, meta upgrades/shop, touch + gamepad. Wave 2 next: gameplay tuning/missions (SB-006), cape polish (SB-010), shop-row fix (SB-011)." },
  { v: "0.1.0", date: "2026-12-19", notes: "Scaffold: playable stub shell (menu, 90s run, rings, shards). Wave-1 modules (hero/cape, city, FX/audio, meta) in development on SB-001..005." },
];
