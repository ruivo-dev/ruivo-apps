// Mountain catalog. Each map is a level: its own seed (decoration layout),
// course length (finishZ), difficulty tier, wind flavor, terrain palette,
// climate and one signature landmark. Unlock rules live in profile.js - this
// file only describes mountains.
//
// Fields consumed by world.js / main.js / sky.js:
//   seed        deterministic layout seed
//   finishZ     finish line (negative z, downhill)
//   difficulty  1 (forgiving) .. 5 (hard)
//   wind        wind-strength multiplier (lateral gusts in the flight model)
//   palette     optional hex overrides blended into the terrain shading
//   climate     { snowline, treeline, hour, snowfall }
//                 snowline/treeline  world metre heights for the snow and tree bands
//                 hour               time of day for the sky (see sky.js)
//                 snowfall           0..1 flake density around the camera
//   theme       optional world theme: "city" | "glacier"
//   mods        optional flight physics overrides { turn, drag, draft }
//   course      per-map valley shape { bend, twist, width, ridge, spur, phase }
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
    climate: { snowline: 1120, treeline: 990, hour: 16.4, snowfall: 0.45 },
    // Per-mountain valley shape: bends, valley width, ridge and spur relief.
    course: { bend: 1, twist: 1, width: 1, ridge: 1, spur: 1, phase: 0 },
    landmark: { kind: "iceLake", name: "Mirror Tarn", z: -3200 },
    hazardKit: { name: "Warm thermals", updrafts: 8, lift: 32 },
  },
  {
    id: "needle",
    name: "Needle Ridge",
    tagline: "A narrower valley and a shorter fuse.",
    seed: 23,
    finishZ: -7900,
    difficulty: 2,
    unlockLevel: 1,
    wind: 1.05,
    palette: {
      snow: 0xeef4fd,
      rock: 0x565a5e,
      darkRock: 0x383b3e,
      grass: 0x55685a,
      forest: 0x2c4238,
      scree: 0x84888c,
    },
    climate: { snowline: 950, treeline: 860, hour: 9.2, snowfall: 0.3 },
    // Per-mountain valley shape: bends, valley width, ridge and spur relief.
    course: { bend: 0.75, twist: 1.35, width: 0.82, ridge: 1.16, spur: 1.22, phase: 0.9 },
    landmark: { kind: "colossalArch", name: "The Needle Gate", z: -4300 },
    hazardKit: { name: "Ridge shear", shear: { zones: 5, strength: 22, width: 70 } },
  },
  {
    id: "hollow",
    name: "Hollow Giant",
    tagline: "Deep stone, hungrier trees.",
    seed: 51,
    finishZ: -7200,
    difficulty: 3,
    unlockLevel: 3,
    wind: 1.25,
    palette: {
      snow: 0xe4ebe9,
      rock: 0x534d43,
      darkRock: 0x342f28,
      grass: 0x40542a,
      forest: 0x233420,
      scree: 0x6d6659,
    },
    climate: { snowline: 1320, treeline: 1140, hour: 13.5, snowfall: 0.15 },
    // Per-mountain valley shape: bends, valley width, ridge and spur relief.
    course: { bend: 1.15, twist: 0.72, width: 1.28, ridge: 1.25, spur: 0.75, phase: 2.1 },
    landmark: { kind: "hangingGlacier", name: "The Hanging Giant", z: -3700, side: -1 },
    hazardKit: { name: "Cold sinks", downdrafts: { zones: 5, strength: 20, radius: 80 } },
  },
  {
    id: "redhorn",
    name: "Redhorn",
    tagline: "Iron stone, thin air, no favours.",
    seed: 77,
    finishZ: -6600,
    difficulty: 4,
    unlockLevel: 5,
    wind: 1.5,
    palette: {
      snow: 0xf7efe4,
      rock: 0x8a4f36,
      darkRock: 0x5c3120,
      grass: 0x8a6b3a,
      forest: 0x4a3a24,
      scree: 0xb07a5c,
    },
    climate: { snowline: 1900, treeline: 560, hour: 17.7, snowfall: 0 },
    // Per-mountain valley shape: bends, valley width, ridge and spur relief.
    course: { bend: 1.05, twist: 1.62, width: 0.92, ridge: 1.1, spur: 1.15, phase: 3.4 },
    landmark: { kind: "monolith", name: "The Red Obelisk", z: -3400, side: 1 },
    hazardKit: { name: "Rockfall lanes", rockfalls: { count: 6, kind: "rock", radius: 10 } },
  },
  {
    id: "gale",
    name: "Gale Pass",
    tagline: "The mountain throws the punch.",
    seed: 99,
    finishZ: -6000,
    difficulty: 5,
    unlockLevel: 6,
    wind: 1.8,
    palette: {
      snow: 0xe6f0fb,
      rock: 0x4e565f,
      darkRock: 0x333940,
      grass: 0x44565a,
      forest: 0x2c3c44,
      scree: 0x6f7a82,
    },
    climate: { snowline: 780, treeline: 640, hour: 7.4, snowfall: 1 },
    // Per-mountain valley shape: bends, valley width, ridge and spur relief.
    course: { bend: 0.95, twist: 1.18, width: 1.02, ridge: 1.2, spur: 1.32, phase: 4.6 },
    landmark: { kind: "iceCascade", name: "The Weeping Wall", z: -3100, side: 1 },
    hazardKit: { name: "Gust corridors", shear: { zones: 8, strength: 38, width: 85 } },
  },
  {
    id: "glassfall",
    name: "Glassfall",
    tagline: "Downtown at dusk. Mind the towers.",
    seed: 21,
    finishZ: -6800,
    difficulty: 2,
    unlockLevel: 0, // always playable
    wind: 1.0,
    theme: "city",
    // Downtown slipstream between towers.
    mods: { draft: 1 },
    // Winter downtown: dark asphalt and concrete instead of alpine scree.
    palette: {
      rock: 0x49535f,
      darkRock: 0x2a313a,
      scree: 0x5c6774,
      grass: 0x44565a,
      forest: 0x2c3c44,
    },
    climate: { snowline: 900, treeline: 300, hour: 18.6, snowfall: 0.25 },
    // Per-mountain valley shape: bends, valley width, ridge and spur relief.
    course: { bend: 0.72, twist: 0.68, width: 0.9, ridge: 0.62, spur: 0.45, phase: 5.3 },
    landmark: { kind: "glassCrown", name: "The Glass Crown", z: -3300 },
    hazardKit: { name: "Canyon gusts", draft: 1, shear: { zones: 4, strength: 20, width: 64 } },
  },
  {
    id: "glacier",
    name: "Glacier Bores",
    tagline: "Inside the blue. Frozen falls and glass teeth.",
    seed: 33,
    finishZ: -7800,
    difficulty: 3,
    unlockLevel: 0, // always playable
    wind: 0.9,
    theme: "glacier",
    // Ice: keeps speed, gives up turn authority.
    mods: { turn: 0.78, drag: 0.93 },
    // Ice: pale blue stone, deep teal shadow, near-white screes.
    palette: {
      rock: 0x8fb4c8,
      darkRock: 0x4f738a,
      scree: 0xaecbd8,
      grass: 0x7c9c93,
      forest: 0x3f5f5a,
    },
    climate: { snowline: 500, treeline: 760, hour: 10.5, snowfall: 0.45 },
    // Per-mountain valley shape: bends, valley width, ridge and spur relief.
    course: { bend: 0.82, twist: 0.92, width: 1.16, ridge: 0.95, spur: 0.85, phase: 1.4 },
    landmark: { kind: "iceBore", name: "The Blue Bore", z: -3500 },
    hazardKit: { name: "Breakaway icefall", rockfalls: { count: 5, kind: "ice", radius: 9 } },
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
