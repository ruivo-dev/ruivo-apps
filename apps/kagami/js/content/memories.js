// Memories: the buildcraft layer (KG-040).
//
// A memory is a permanent boon drafted 1 of 3 at a checkpoint. They are never
// lost: not on death, not on a boss reset. Each carries one tag; three of a tag
// unlocks that tag's capstone. The effects are data, read by combat/memories.js
// and applied to the real player stats by the integration.
//
// No run, no reroll currency, no reset: re-speccing at the hub is the only way
// a memory leaves a build, and it costs petals.

export const MEMORY_TAGS = {
  petal: { id: 'petal', name: 'Petal', col: '#f4a7b9', mark: 'petal' },
  ink: { id: 'ink', name: 'Ink', col: '#8fa3c8', mark: 'chain' },
  mirror: { id: 'mirror', name: 'Mirror', col: '#c9d8ee', mark: 'mirror' },
  bell: { id: 'bell', name: 'Bell', col: '#f2c14e', mark: 'bell' },
};

export const MEMORY_TAG_ORDER = ['petal', 'ink', 'mirror', 'bell'];

export const MEMORY_CAPSTONES = {
  petal: {
    id: 'petal', tag: 'petal', name: 'Petal Storm',
    text: 'Kills burst into a storm of homing petals that cut everything near.',
    effect: { killPetals: 4 },
  },
  ink: {
    id: 'ink', tag: 'ink', name: 'Ink Tide',
    text: 'Every Ink Chain hit leaves a pool that slows whatever crosses it.',
    effect: { inkPool: 1 },
  },
  mirror: {
    id: 'mirror', tag: 'mirror', name: 'Mirror Heart',
    text: 'Flips refund a quarter of their Luster; a perfect parry heals 1.',
    effect: { flipRefund: 0.25, parryHeal: 1 },
  },
  bell: {
    id: 'bell', tag: 'bell', name: 'Bell Toll',
    text: 'A perfect parry rings a bell that stuns everything around you.',
    effect: { parryRing: { stun: 0.55, radius: 58 } },
  },
};

export const MEMORIES = [
  // --- Petal ---------------------------------------------------------------
  {
    id: 'foxfire-edge', name: 'Foxfire Edge', tag: 'petal', effect: { dashBurn: 4 },
    text: 'Dashes leave a burning afterimage.',
    flavor: 'Kiku says it is not her fire. It follows her anyway.',
  },
  {
    id: 'paper-storm', name: 'Paper Storm', tag: 'petal', effect: { thirdSeal: 1 },
    text: 'The third blade hit throws a ring of talismans.',
    flavor: 'Fold the paper until it becomes a blade. Then keep folding.',
  },
  {
    id: 'petal-dance', name: 'Petal Dance', tag: 'petal', effect: { killPetals: 3 },
    text: 'Kills release homing petals.',
    flavor: 'The shrine remembers every flower it has ever swept.',
  },
  {
    id: 'sakura-draw', name: 'Sakura Draw', tag: 'petal', effect: { sakuraDmg: 0.12 },
    text: '+12% Sakura Blade damage.',
    flavor: 'A single breath before the cut. The blade does the rest.',
  },
  {
    id: 'falling-blossom', name: 'Falling Blossom', tag: 'petal', effect: { hp: 6 },
    text: '+6 max HP.',
    flavor: 'One more petal on the branch. One more hit you can take.',
  },
  {
    id: 'crimson-verse', name: 'Crimson Verse', tag: 'petal', effect: { dmg: 0.1, executeHeal: 1 },
    text: '+10% damage; executions heal 1 more.',
    flavor: 'Written in vermilion, read only once.',
  },

  // --- Ink -----------------------------------------------------------------
  {
    id: 'crescent-draw', name: 'Crescent Draw', tag: 'ink', effect: { markBonus: 0.15 },
    text: 'Marked foes take +15% more from the other form.',
    flavor: 'The chain remembers the shape of the moon.',
  },
  {
    id: 'ink-tide', name: 'Ink Tide', tag: 'ink', effect: { inkPool: 1 },
    text: 'Ink Chain hits leave a pool that slows.',
    flavor: 'It has been wet for a hundred years. It is still spreading.',
  },
  {
    id: 'brushstroke', name: 'Brushstroke', tag: 'ink', effect: { inkDmg: 0.12 },
    text: '+12% Ink Chain damage.',
    flavor: 'One stroke. Then another. That is the whole secret.',
  },
  {
    id: 'wet-paper', name: 'Wet Paper', tag: 'ink', effect: { lusterGain: 0.15 },
    text: '+15% Luster from hits and parries.',
    flavor: 'Luster is ink you can still see in the dark.',
  },
  {
    id: 'black-current', name: 'Black Current', tag: 'ink', effect: { dashIframe: 1 },
    text: '+1 dash i-frame.',
    flavor: 'The current does not carry you. It carries the idea of you.',
  },
  {
    id: 'deep-well', name: 'Deep Well', tag: 'ink', effect: { lusterMax: 10 },
    text: '+10 max Luster.',
    flavor: 'The well in the courtyard has no bottom. The mirror does.',
  },

  // --- Mirror --------------------------------------------------------------
  {
    id: 'mirror-heart', name: 'Mirror Heart', tag: 'mirror', effect: { parryHeal: 1 },
    text: 'Perfect parries heal 1.',
    flavor: 'It beats once for you, once for the other one.',
  },
  {
    id: 'second-moon', name: 'Second Moon', tag: 'mirror', effect: { bloomLength: 6 },
    text: 'Bloom lasts 50% longer.',
    flavor: 'There is always another moon. That is the problem.',
  },
  {
    id: 'glass-step', name: 'Glass Step', tag: 'mirror', effect: { parryWindow: 2 },
    text: '+2 frames of parry window.',
    flavor: 'Walk on the reflection. Do not look down.',
  },
  {
    id: 'twin-strike', name: 'Twin Strike', tag: 'mirror', effect: { mirrorWindow: 8 },
    text: 'The mirror-cancel window lasts 8 frames longer.',
    flavor: 'Two hands, one blade, in two rooms at once.',
  },
  {
    id: 'silver-thread', name: 'Silver Thread', tag: 'mirror', effect: { dmg: 0.08 },
    text: '+8% damage.',
    flavor: 'It remembers being part of a mirror. It is trying to be one again.',
  },
  {
    id: 'cracked-face', name: 'Cracked Face', tag: 'mirror', effect: { rankKeep: 0.3 },
    text: 'Rank decays 30% slower.',
    flavor: 'The crack is where the light gets in. Or out.',
  },

  // --- Bell ----------------------------------------------------------------
  {
    id: 'bell-toll', name: 'Bell Toll', tag: 'bell', effect: { parryRing: { stun: 0.4, radius: 46 } },
    text: 'Perfect parries stun nearby foes.',
    flavor: 'Every funeral but its own.',
  },
  {
    id: 'temple-echo', name: 'Temple Echo', tag: 'bell', effect: { parryRing: { stun: 0.55, radius: 62 } },
    text: 'A wider, longer parry ring.',
    flavor: 'The echo arrives after you have already forgiven it.',
  },
  {
    id: 'mourning-bronze', name: 'Mourning Bronze', tag: 'bell', effect: { hp: 12 },
    text: '+12 max HP.',
    flavor: 'Bronze does not age. It accumulates.',
  },
  {
    id: 'bronze-skin', name: 'Bronze Skin', tag: 'bell', effect: { flipCost: 2 },
    text: 'Flips cost 2 less Luster.',
    flavor: 'The bell never flips. It rings from where it hangs.',
  },
  {
    id: 'ringing-step', name: 'Ringing Step', tag: 'bell', effect: { atkSpeed: 0.1 },
    text: '+10% attack speed.',
    flavor: 'Every step is a small bell. The floor is listening.',
  },
  {
    id: 'widows-patience', name: 'Widow\'s Patience', tag: 'bell', effect: { rankKeep: 0.25 },
    text: 'Rank decays 25% slower.',
    flavor: 'She waited a hundred years. You can wait one more swing.',
  },
];

export const MEMORY_BY_ID = Object.fromEntries(MEMORIES.map((m) => [m.id, m]));

export const MEMORY_IDS = MEMORIES.map((m) => m.id);

export const MEMORIES_BY_TAG = MEMORY_TAG_ORDER.reduce((acc, tag) => {
  acc[tag] = MEMORIES.filter((m) => m.tag === tag);
  return acc;
}, {});

export const CAPSTONE_AT = 3;
