// Flyer roster. Stats are multipliers applied by the Player:
//   speed - dive acceleration and top speed
//   glide - how well the suit keeps energy (higher = less drag)
//   turn  - bank-to-turn authority
//
// Balance bounds: every multiplier stays within 0.86 - 1.18 so no flyer can
// break the flight model, and every non-default flyer trades at least one
// axis below 1.0 (a weakness) for its strengths. The default flyer (index 0)
// is always unlocked.
//
// Unlock descriptors (additive, evaluated by profile.js - rules stay there):
//   { type: "level", level: n, label }                    - reach a profile level
//   { type: "run", stat: "rings" | "distance" | "score" |
//          "topSpeed" | "finished", atLeast: n, label }   - do it in a single run
// `unlockLevel` is kept as the legacy level shortcut (profile.js reads it);
// `unlock` is the richer path, and a character unlocks when ANY of its paths
// is satisfied. UI should prefer `unlock.label` when present (see
// unlockLabel below) and fall back to `reach level ${unlockLevel}`.
// Liveries repaint a flyer; each unlocks at a total-star count (profile.js
// sums stars across mountains). `colors` overrides the flyer's base palette.
const SHARED_LIVERIES = [
  { id: "flock", name: "Flock", unlockStars: 0, colors: {} },
  { id: "gilded", name: "Gilded", unlockStars: 6, colors: { suit: 0xf5c04a, accent: 0x3a2b12, helmet: 0xffe9b0, membrane: 0xffd98a } },
  { id: "aurora", name: "Aurora", unlockStars: 14, colors: { suit: 0x5ee0d0, accent: 0x101c2c, helmet: 0xd8fff6, membrane: 0x9af0e4 } },
];

export const CHARACTERS = [
  {
    id: "kestrel",
    name: "Kestrel",
    role: "All-rounder",
    tagline: "Balanced all-rounder. The summit standard.",
    stats: { speed: 1, glide: 1, turn: 1 },
    colors: { suit: 0xff8a3d, accent: 0x1b2430, helmet: 0xf4e9d8, membrane: 0xffb37a },
    liveries: SHARED_LIVERIES,
    unlockLevel: 0,
    unlock: { type: "level", level: 0, label: "Ready from the start" },
  },
  {
    id: "swift",
    name: "Swift",
    role: "Diver",
    tagline: "Dive like a stone. Turning is for other birds.",
    stats: { speed: 1.12, glide: 0.94, turn: 0.88 },
    colors: { suit: 0x3d7bff, accent: 0x0d1524, helmet: 0xdce9ff, membrane: 0x7aa8ff },
    liveries: SHARED_LIVERIES,
    unlockLevel: 2,
    unlock: { type: "level", level: 2, label: "Reach level 2" },
  },
  {
    id: "albatross",
    name: "Albatross",
    role: "Glider",
    tagline: "Stretch the glide. Float forever.",
    stats: { speed: 0.92, glide: 1.14, turn: 0.95 },
    colors: { suit: 0xe8e4d8, accent: 0x5a5648, helmet: 0xffffff, membrane: 0xf5f0e0 },
    liveries: SHARED_LIVERIES,
    unlockLevel: 3,
    unlock: { type: "level", level: 3, label: "Reach level 3" },
  },
  {
    id: "harrier",
    name: "Harrier",
    role: "Carver",
    tagline: "Knife-edge turns, zero patience.",
    stats: { speed: 0.98, glide: 0.96, turn: 1.16 },
    colors: { suit: 0x8a4bff, accent: 0x170f26, helmet: 0xe6d8ff, membrane: 0xb98aff },
    liveries: SHARED_LIVERIES,
    unlockLevel: 4,
    unlock: { type: "level", level: 4, label: "Reach level 4" },
  },
  {
    id: "merlin",
    name: "Merlin",
    role: "Sprinter",
    tagline: "Fast and twitchy. Bleeds lift for every burst.",
    stats: { speed: 1.08, glide: 0.92, turn: 1.06 },
    colors: { suit: 0xa63a3a, accent: 0x2a1414, helmet: 0xf2ddd0, membrane: 0xd97070 },
    liveries: SHARED_LIVERIES,
    unlockLevel: 5,
    unlock: { type: "level", level: 5, label: "Reach level 5" },
  },
  {
    id: "condor",
    name: "Condor",
    role: "Soarer",
    tagline: "The longest glide in the roster. Bring patience.",
    stats: { speed: 0.9, glide: 1.18, turn: 0.92 },
    colors: { suit: 0x3a3630, accent: 0xd9c9a8, helmet: 0xe8dcc4, membrane: 0x8a7c63 },
    liveries: SHARED_LIVERIES,
    unlockLevel: 6,
    unlock: { type: "level", level: 6, label: "Reach level 6" },
  },
  {
    id: "kite",
    name: "Kite",
    role: "Cruiser",
    tagline: "Efficient cruiser. Turns like a barn door.",
    stats: { speed: 1.02, glide: 1.06, turn: 0.9 },
    colors: { suit: 0x1f8a7a, accent: 0x0d2622, helmet: 0xeaf1e6, membrane: 0x5fd0bc },
    liveries: SHARED_LIVERIES,
    unlockLevel: 7,
    unlock: { type: "level", level: 7, label: "Reach level 7" },
  },
  {
    id: "raven",
    name: "Raven",
    role: "Striker",
    tagline: "Aggressive lines, greedy turns, thin lift.",
    stats: { speed: 1.05, glide: 0.97, turn: 1.1 },
    colors: { suit: 0x2a2438, accent: 0xc03a8a, helmet: 0xb9aed0, membrane: 0x7a55a6 },
    liveries: SHARED_LIVERIES,
    // Two paths: level 9, or the skill route (5 rings in one run).
    unlockLevel: 9,
    unlock: { type: "run", stat: "rings", atLeast: 5, label: "Finish a run with 5 rings" },
  },
];

export function characterById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

// Human-readable lock hint for UI code (the rules themselves live in profile.js).
export function unlockLabel(character) {
  if (!character) return "";
  if (character.unlock?.label) return character.unlock.label;
  if (character.unlockLevel > 0) return `Reach level ${character.unlockLevel}`;
  return "Ready from the start";
}

// Effective palette for a flyer wearing one of its liveries.
export function liveryColors(character, liveryId) {
  const livery = character.liveries?.find((l) => l.id === liveryId) || character.liveries?.[0];
  return { ...character.colors, ...(livery?.colors || {}) };
}

export function liveryById(character, liveryId) {
  return character.liveries?.find((l) => l.id === liveryId) || character.liveries?.[0] || null;
}
