// Per-mountain missions: three goals per map that give a run a purpose.
//
// Targets scale with the map's difficulty, and the three missions for a map are
// picked deterministically from the catalog so every mountain feels different
// without hand-writing 15 goals. Completion lives in the profile.
import { MAPS } from "./maps.js";

const TEMPLATES = [
  { id: "rings", title: (n) => `Thread ${n} rings`, metric: "rings", base: 8, perDiff: 2, xp: 120 },
  { id: "risky", title: (n) => `Take ${n} risky rings`, metric: "riskyRings", base: 2, perDiff: 1, xp: 150 },
  { id: "tricks", title: (n) => `Land ${n} tricks`, metric: "tricks", base: 2, perDiff: 1, xp: 150 },
  { id: "line", title: (n) => `Clear ${n} ring line${n > 1 ? "s" : ""}`, metric: "lines", base: 1, perDiff: 0, xp: 180 },
  { id: "ride", title: (n) => `Ride the avalanche for ${n}s`, metric: "rideTime", base: 4, perDiff: 2, xp: 180 },
  { id: "outrun", title: () => "Outrun the avalanche", metric: "avalancheOutran", base: 1, perDiff: 0, xp: 200 },
  { id: "low", title: (n) => `Fly the low line for ${n}s`, metric: "lowLineTime", base: 5, perDiff: 2, xp: 150 },
  { id: "speed", title: (n) => `Hit ${n} km/h`, metric: "topSpeed", base: 150, perDiff: 12, xp: 120 },
  { id: "landmark", title: () => "Thread the landmark gate", metric: "landmarks", base: 1, perDiff: 0, xp: 220 },
];

// The three goals for a mountain, with targets for its difficulty.
export function missionsFor(map) {
  const i = Math.max(0, MAPS.findIndex((m) => m.id === map?.id));
  const diff = Math.max(1, map?.difficulty || 1);
  // Third goal is always the mountain's own landmark gate.
  const landmarkIdx = TEMPLATES.findIndex((t) => t.id === "landmark");
  return [i, i + 3, landmarkIdx].map((k) => {
    const t = TEMPLATES[k % TEMPLATES.length];
    const target = Math.max(1, Math.round(t.base + t.perDiff * (diff - 1)));
    const title = t.id === "landmark"
      ? `Thread ${map?.landmark?.name ?? "the landmark"}`
      : t.title(target);
    return {
      id: `${map.id}:${t.id}`,
      templateId: t.id,
      metric: t.metric,
      target,
      xp: t.xp,
      title,
    };
  });
}

// Template ids already completed for a map, from the profile.
export function completedMissionIds(profile, mapId) {
  return new Set(profile?.missions?.[mapId] || []);
}

// 0..1 progress for one mission against a run's stats.
export function missionProgress(mission, stats) {
  const v = Math.max(0, Number(stats?.[mission.metric]) || 0);
  return Math.min(1, v / mission.target);
}
