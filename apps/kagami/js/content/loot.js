// KAGAMI loot tables and the shrine economy (WS-4).
// Continuous progression: petals and every item are permanent. Nothing in
// this file describes a run, a reset or a roguelite meta-currency.

export const PICKUP_KINDS = {
  petals: { id: 'petals', name: 'Petals', stack: true, text: 'Soft currency. Spent at the shrine; never lost.' },
  'moon-shard': { id: 'moon-shard', name: 'Moon Shard', stack: true, kind: 'shard', text: 'Sockets into a charm.' },
  charm: { id: 'charm', name: 'Charm', stack: false, text: 'A passive kept in one of three slots.' },
  talisman: { id: 'talisman', name: 'Talisman', stack: false, text: 'A cast. Unlocked from a mini-boss.' },
  key: { id: 'key', name: 'Key Item', stack: false, text: 'Opens something specific. Kept forever.' },
  memory: { id: 'memory', name: 'Boss Memory', stack: false, text: 'A portrait for the gallery behind the shrine.' },
  upgrade: { id: 'upgrade', name: 'Shrine Upgrade', stack: true, text: 'A permanent increase bought with petals.' },
};

// Story keys are never consumed by a death or a checkpoint.
export const KEY_ITEMS = {
  'bell-fragment': { name: 'Bell Fragment', text: 'A piece of the Bell Widow\'s bronze. It is warm.' },
  'brush-key': { name: 'Brush Key', text: 'A calligraphy brush with a key cut into the handle.' },
  'mirror-key': { name: 'Mirror Key', text: 'It opens the door that is already open in the reflection.' },
  'moon-paper': { name: 'Folded Moon', text: 'One sheet of the moon. It weighs nothing and everything.' },
  'thief-mask': { name: 'Cracked Mask', text: 'Hina\'s face, cracked down the middle. It fits.' },
};

export const PETAL_SOURCES = {
  'enemy:chochin': 6,
  'enemy:kasa': 9,
  'enemy:bellOni': 10,
  'enemy:koiSpirit': 8,
  'enemy:craneFledgling': 8,
  'enemy:paperWisp': 5,
  'enemy:sumiNezumi': 7,
  'enemy:inkBlot': 11,
  'enemy:wardKeeper': 9,
  'enemy:mirrorMoth': 9,
  'room-clear': 12,
  'secret': 40,
  'mini-boss': 80,
  'boss': 150,
};

// Every sink is a shrine upgrade. Costs are per level, in petals.
export const SHRINE_SINKS = [
  {
    id: 'max-hp', name: 'Paper Lantern of Life', maxLevel: 5, costs: [40, 70, 110, 160, 220],
    effect: { maxHp: 10 }, text: '+10 max HP per level.',
  },
  {
    id: 'luster-cap', name: 'Mirror Basin', maxLevel: 5, costs: [40, 70, 110, 160, 220],
    effect: { lusterMax: 10 }, text: '+10 max Luster per level.',
  },
  {
    id: 'charm-slot', name: 'Charm Rack', maxLevel: 2, costs: [150, 260],
    effect: { charmSlots: 1 }, text: '+1 charm slot (three total).',
  },
  {
    id: 'talisman-slot', name: 'Talisman Sleeve', maxLevel: 2, costs: [120, 200],
    effect: { talismanSlots: 1 }, text: '+1 equipped talisman.',
  },
  {
    id: 'charm-forge', name: 'Charm Forge', maxLevel: 1, costs: [100],
    effect: { charmForge: true }, text: 'Unlocks shard socketing at the forge.',
  },
  {
    id: 'boss-gallery', name: 'Boss Memory Gallery', maxLevel: 1, costs: [60],
    effect: { bossGallery: true }, text: 'Unlocks the gallery behind the shrine.',
  },
];

export const SINK_BY_ID = Object.fromEntries(SHRINE_SINKS.map((s) => [s.id, s]));

// Petals are never taxed, dropped or reset. Death is a checkpoint walk back.
export const PETAL_POLICY = {
  lostOnDeath: 0,
  droppedOnDeath: false,
  resetOnCheckpoint: false,
  note: 'Death keeps every petal, item, charm, shard, talisman and story flag.',
};

export const BOSS_DROPS = {
  bell_widow: { petals: 150, charm: 'bell-echo', shard: 'bell', memory: 'bell_widow', key: 'bell-fragment' },
  ink_crane: { petals: 180, charm: 'foxfire-wick', shard: 'wind', memory: 'ink_crane', key: 'brush-key' },
  mirror_thief: { petals: 220, charm: 'mirror-bloom', shard: 'moon', memory: 'mirror_thief', key: 'thief-mask' },
  paper_moon: { petals: 300, charm: 'paper-skin', shard: 'moon', memory: 'paper_moon', key: 'moon-paper' },
};

export const MINI_BOSS_DROPS = {
  lantern_warden: { petals: 80, charm: 'sakura-pact', talisman: 'blossom', shard: 'sakura' },
  koi_ascendant: { petals: 80, charm: 'crescent-edge', talisman: 'chain', shard: 'wind' },
  blot_self: { petals: 80, talisman: 'ward', shard: 'ink' },
};

// Secret ids are declared by room data; this table is the single source of
// what each one gives and lets the validator cross-check both sides.
export const SECRET_REWARDS = {
  shrine_secret_gallery: { shard: 'moon', petals: 40, text: 'A moon shard behind a wall that only exists in the reflection.' },
  shrine_secret_understage: { shard: 'bell', petals: 60, text: 'A bell shard under the pavilion, where the Widow cannot hear it.' },
  bamboo_secret_isle: { charm: 'koi-drift', shard: 'wind', text: 'A reflection-only island. Kiku says it was always there.' },
  ink_secret_outline: { charm: 'ink-feather', shard: 'ink', text: 'A room that was never finished, and the feather that finished it.' },
  sanctum_secret_fold: { shard: 'moon', petals: 80, text: 'A folded page in the sanctum with a moon inside.' },
};

// Enemies drop shards rarely; the roll is seeded by the encounter id.
export const SHARD_DROP_ROLL = {
  chanceFromDef: true,
  pityAfterClears: 12,
  note: 'A shard is guaranteed after 12 clears without one, so a dry run cannot stall progression.',
};

export function petalValue(source, regionMul = 1, petalGain = 0) {
  const base = PETAL_SOURCES[source] ?? 0;
  return Math.round(base * regionMul * (1 + petalGain));
}
