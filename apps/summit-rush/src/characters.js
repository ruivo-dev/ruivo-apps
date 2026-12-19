// Flyer roster. Stats are multipliers applied by the Player:
//   speed - dive acceleration and top speed
//   glide - how well the suit keeps energy (higher = less drag)
//   turn  - bank-to-turn authority
export const CHARACTERS = [
  {
    id: "kestrel",
    name: "Kestrel",
    tagline: "Balanced all-rounder. The summit standard.",
    stats: { speed: 1, glide: 1, turn: 1 },
    colors: { suit: 0xff8a3d, accent: 0x1b2430, helmet: 0xf4e9d8, membrane: 0xffb37a },
    unlockLevel: 0,
  },
  {
    id: "swift",
    name: "Swift",
    tagline: "Dive like a stone. Turning is for other birds.",
    stats: { speed: 1.12, glide: 0.94, turn: 0.88 },
    colors: { suit: 0x3d7bff, accent: 0x0d1524, helmet: 0xdce9ff, membrane: 0x7aa8ff },
    unlockLevel: 2,
  },
  {
    id: "albatross",
    name: "Albatross",
    tagline: "Stretch the glide. Float forever.",
    stats: { speed: 0.92, glide: 1.14, turn: 0.95 },
    colors: { suit: 0xe8e4d8, accent: 0x5a5648, helmet: 0xffffff, membrane: 0xf5f0e0 },
    unlockLevel: 3,
  },
  {
    id: "harrier",
    name: "Harrier",
    tagline: "Knife-edge turns, zero patience.",
    stats: { speed: 0.98, glide: 0.96, turn: 1.16 },
    colors: { suit: 0x8a4bff, accent: 0x170f26, helmet: 0xe6d8ff, membrane: 0xb98aff },
    unlockLevel: 4,
  },
];

export function characterById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}
