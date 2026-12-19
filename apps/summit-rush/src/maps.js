// Mountain catalog. Each map is a level: its own seed (decoration layout),
// course length (finishZ), difficulty tier, wind flavor, terrain palette and
// one signature landmark. Unlock rules live in profile.js - this file only
// describes mountains.
//
// Fields consumed by world.js:
//   seed        deterministic layout seed
//   finishZ     finish line (negative z, downhill)
//   difficulty  1 (forgiving) .. 5 (hard)
//   wind        wind-strength multiplier (ambience now, flight model later)
//   palette     optional hex overrides blended into the terrain shading
//   landmark    { kind, name, z, side? } built by world.js
export const MAPS = [
  {
    id: "peak",
    name: "The Peak",
    tagline: "First light on the summit run.",
    seed: 7,
    finishZ: -8600,
    difficulty: 1,
    unlockLevel: 0,
    wind: 0.8,
    // Classic alpine: snow, dark pines, grey scree (world defaults).
    palette: {},
    landmark: { kind: "iceLake", name: "Mirror Tarn", z: -3200 },
  },
  {
    id: "needle",
    name: "Needle Ridge",
    tagline: "A narrower valley and a shorter fuse.",
    seed: 23,
    finishZ: -7900,
    difficulty: 2,
    unlockLevel: 2,
    wind: 1.05,
    palette: {
      snow: 0xedf3fb,
      rock: 0x5f5c58,
      darkRock: 0x413e3a,
      grass: 0x4f6248,
      forest: 0x2f4436,
      scree: 0x7f7c74,
    },
    landmark: { kind: "colossalArch", name: "The Needle Gate", z: -4300 },
  },
  {
    id: "hollow",
    name: "Hollow Giant",
    tagline: "Deep stone, hungrier trees.",
    seed: 51,
    finishZ: -7200,
    difficulty: 3,
    unlockLevel: 4,
    wind: 1.25,
    palette: {
      snow: 0xe9eff3,
      rock: 0x5b5349,
      darkRock: 0x3c362f,
      grass: 0x47562f,
      forest: 0x2a3c25,
      scree: 0x776f63,
    },
    landmark: { kind: "hangingGlacier", name: "The Hanging Giant", z: -3700, side: -1 },
  },
  {
    id: "redhorn",
    name: "Redhorn",
    tagline: "Iron stone, thin air, no favours.",
    seed: 77,
    finishZ: -6600,
    difficulty: 4,
    unlockLevel: 6,
    wind: 1.5,
    palette: {
      snow: 0xf5efe6,
      rock: 0x7c5a48,
      darkRock: 0x54382c,
      grass: 0x6a5c38,
      forest: 0x3f3a26,
      scree: 0x8f7360,
    },
    landmark: { kind: "monolith", name: "The Red Obelisk", z: -3400, side: 1 },
  },
  {
    id: "gale",
    name: "Gale Pass",
    tagline: "The mountain throws the punch.",
    seed: 99,
    finishZ: -6000,
    difficulty: 5,
    unlockLevel: 8,
    wind: 1.8,
    palette: {
      snow: 0xe9f2fb,
      rock: 0x5c6168,
      darkRock: 0x3e4248,
      grass: 0x4c5c5e,
      forest: 0x35434a,
      scree: 0x777f84,
    },
    landmark: { kind: "iceCascade", name: "The Weeping Wall", z: -3100, side: 1 },
  },
];

export function mapById(id) {
  return MAPS.find((m) => m.id === id) || MAPS[0];
}

// The mountain a raw world seed belongs to. world.js uses this so the legacy
// `new World(scene, map.seed)` constructor still picks the right difficulty,
// palette, landmark and finish line without main.js passing options.
export function mapBySeed(seed) {
  return MAPS.find((m) => m.seed === seed) || null;
}

// UI helper: best score / distance for a map from the saved profile.
// `startZ` mirrors world.js COURSE.startZ (default 60) to turn the best
// distance into course progress.
export function mapProgressSummary(map, profile, startZ = 60) {
  const best = profile?.bestByMap?.[map.id] || { score: 0, distance: 0 };
  const bestScore = Math.round(best.score || 0);
  const bestDistance = Math.round(best.distance || 0);
  const courseLength = Math.max(1, startZ - map.finishZ);
  return {
    mapId: map.id,
    bestScore,
    bestDistance,
    hasRun: bestScore > 0 || bestDistance > 0,
    // 0..1 of the course covered by the best run.
    progress: Math.max(0, Math.min(1, bestDistance / courseLength)),
    difficulty: map.difficulty,
  };
}
