// KAGAMI talisman unlocks (WS-4).
// Three casts, one per paper/ink/bell identity. Each is unlocked from a
// mini-boss and stays unlocked forever (continuous progression, no resets).

export const TALISMANS = [
  {
    id: 'blossom',
    name: 'Blossom',
    seal: 'paper',
    colour: 'sakura',
    unlockedBy: 'lantern_warden',
    cost: 15,
    casts: 3,
    fear: ['chochin', 'craneFledgling', 'mirrorMoth'],
    effect: { kind: 'aoe-petal', radius: 44, dmg: 8, hits: 3, status: 'petal-cut' },
    text: 'A fan of paper petals. Cuts spirit-type enemies and shreds paper wards.',
    flavor: 'The shrine keeper\'s first lesson: fold the paper until it becomes a blade.',
  },
  {
    id: 'chain',
    name: 'Chain',
    seal: 'ink',
    colour: 'indigo',
    unlockedBy: 'koi_ascendant',
    cost: 20,
    casts: 2,
    fear: ['kasa', 'koiSpirit', 'wardKeeper'],
    effect: { kind: 'hook-pull', range: 90, dmg: 6, breaks: 'shield', pull: true },
    text: 'Hooks an enemy and pulls it to you, breaking shields. Can cross gaps in the reflection.',
    flavor: 'Ink remembers the shape of a chain even when the chain is gone.',
  },
  {
    id: 'ward',
    name: 'Ward',
    seal: 'bell',
    colour: 'gold',
    unlockedBy: 'blot_self',
    cost: 18,
    casts: 2,
    fear: ['bellOni', 'sumiNezumi', 'inkBlot'],
    effect: { kind: 'ring', radius: 40, duration: 2.5, stun: true },
    text: 'A ring of bell sound. Stuns anything that crosses it and opens sealed paper wards.',
    flavor: 'A bell does not chase the spirit. It simply makes a place the spirit cannot leave.',
  },
];

export const TALISMAN_IDS = TALISMANS.map((t) => t.id);

export const TALISMAN_BY_ID = Object.fromEntries(TALISMANS.map((t) => [t.id, t]));
