// Mountain catalog. Each map is a level: its own seed (decoration layout),
// course length (finishZ) and difficulty tier.
export const MAPS = [
  {
    id: "peak",
    name: "The Peak",
    tagline: "First light on the summit run.",
    seed: 7,
    finishZ: -8600,
    difficulty: 1,
    unlockLevel: 0,
  },
  {
    id: "needle",
    name: "Needle Ridge",
    tagline: "A narrower valley and a shorter fuse.",
    seed: 23,
    finishZ: -7900,
    difficulty: 2,
    unlockLevel: 2,
  },
  {
    id: "hollow",
    name: "Hollow Giant",
    tagline: "Deep stone, hungrier trees.",
    seed: 51,
    finishZ: -7200,
    difficulty: 3,
    unlockLevel: 4,
  },
];

export function mapById(id) {
  return MAPS.find((m) => m.id === id) || MAPS[0];
}

// UI helper: best score / distance for a map from the saved profile.
export function mapProgressSummary(map, profile) {
  const best = profile?.bestByMap?.[map.id] || { score: 0, distance: 0 };
  return { bestScore: best.score, bestDistance: best.distance };
}
