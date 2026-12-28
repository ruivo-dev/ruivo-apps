// Visual-only mountain metadata for the Blood render layer.
//
// Nothing here is gameplay authority: course geometry, difficulty, finish line,
// rings, obstacles, hazards, secrets, rivals and landmarks all come from the
// Blood core's world_data packet. This file only supplies the art direction
// that the simulation does not carry: palettes, snow/tree bands and climate.
//
// Keyed by Blood map id (0..6). `theme` matches Blood header slot 2
// (0 alpine, 1 city, 2 glacier).
export const MAP_VISUALS = [
  {
    id: 0,
    name: "The Peak",
    theme: "alpine",
    themeId: 0,
    // Classic alpine sunset: snow, dark pines, grey scree.
    palette: {
      snow: 0xf6f1ea,
      rock: 0x6d6357,
      darkRock: 0x453d36,
      grass: 0x5c7040,
      forest: 0x3c5030,
      scree: 0x8a8172,
      ice: 0xcfe9f4,
    },
    climate: { snowline: 1200, treeline: 1060, snowfall: 0.42 },
    ambientUpdrafts: 8,
  },
  {
    id: 1,
    name: "Needle Ridge",
    theme: "alpine",
    themeId: 0,
    palette: {
      snow: 0xeef4fd,
      rock: 0x565a5e,
      darkRock: 0x34373b,
      grass: 0x55685a,
      forest: 0x2c4238,
      scree: 0x84888c,
      ice: 0xd6eef8,
    },
    climate: { snowline: 1150, treeline: 1020, snowfall: 0.32 },
    ambientUpdrafts: 6,
  },
  {
    id: 2,
    name: "Hollow Giant",
    theme: "alpine",
    themeId: 0,
    palette: {
      snow: 0xe6ebe8,
      rock: 0x534d43,
      darkRock: 0x2f2a24,
      grass: 0x40542a,
      forest: 0x233420,
      scree: 0x6d6659,
      ice: 0xd2e8e6,
    },
    climate: { snowline: 1420, treeline: 1320, snowfall: 0.16 },
    ambientUpdrafts: 5,
  },
  {
    id: 3,
    name: "Redhorn",
    theme: "alpine",
    themeId: 0,
    palette: {
      snow: 0xf7efe4,
      rock: 0x8a4f36,
      darkRock: 0x5c3120,
      grass: 0x8a6b3a,
      forest: 0x4a3a24,
      scree: 0xb07a5c,
      ice: 0xf0dccb,
    },
    climate: { snowline: 1680, treeline: 1180, snowfall: 0.0 },
    ambientUpdrafts: 4,
  },
  {
    id: 4,
    name: "Gale Pass",
    theme: "alpine",
    themeId: 0,
    palette: {
      snow: 0xe6f0fb,
      rock: 0x4e565f,
      darkRock: 0x30363d,
      grass: 0x44565a,
      forest: 0x2c3c44,
      scree: 0x6f7a82,
      ice: 0xcbe6f7,
    },
    climate: { snowline: 1140, treeline: 1060, snowfall: 1.0 },
    ambientUpdrafts: 3,
  },
  {
    id: 5,
    name: "Glassfall",
    theme: "city",
    themeId: 1,
    // Winter downtown at dusk: dark asphalt/concrete under blue snow.
    palette: {
      snow: 0xc9d6ec,
      rock: 0x4a5563,
      darkRock: 0x252c36,
      grass: 0x3a414d,
      forest: 0x2b303a,
      scree: 0x5c6774,
      ice: 0xb8d8f0,
    },
    climate: { snowline: 1190, treeline: 200, snowfall: 0.25 },
    ambientUpdrafts: 3,
  },
  {
    id: 6,
    name: "Glacier Bores",
    theme: "glacier",
    themeId: 2,
    // Frozen blue: pale blue stone, deep teal shadow, near-white scree.
    palette: {
      snow: 0xeaf7ff,
      rock: 0x7ea9c4,
      darkRock: 0x3d6080,
      grass: 0x6f97a0,
      forest: 0x355c62,
      scree: 0xaac9dc,
      ice: 0xc4e8fb,
    },
    climate: { snowline: 800, treeline: 870, snowfall: 0.45 },
    ambientUpdrafts: 4,
  },
];

export function mapVisual(mapId) {
  return MAP_VISUALS[mapId] || MAP_VISUALS[0];
}

export function themeName(themeId) {
  return themeId === 1 ? "city" : themeId === 2 ? "glacier" : "alpine";
}
