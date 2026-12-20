// KAGAMI enemy definitions (WS-4).
// Pure data. combat/enemy.js consumes these; nothing here imports combat code.
// Frame windows are in 60 Hz frames (startup / active / recovery), matching
// combat/player.js FRAME_DATA in the architecture contract.

// Roles are encounter vocabulary, not stats: one of each role per arena is
// usually enough, and every role must demand a different player answer.
export const ENEMY_ROLES = ['skirmisher', 'bruiser', 'ranged', 'flyer', 'zoner', 'controller', 'trickster'];

export const TELEGRAPH_LANGUAGE = {
  glint: 'a 2-frame moon-silver glint at 60% of the wind-up',
  bell: 'a bronze ring pulse on the beat before the strike',
  ink: 'a wet ink bloom that spreads from the striking edge',
  petals: 'a sakura petal burst that marks the dash line',
};

export const ENEMY_DEFS = {
  chochin: {
    id: 'chochin', name: 'Paper Lantern', region: 'shrine', role: 'skirmisher',
    hp: 18, posture: 20, speed: 1.1, radius: 6,
    layers: { living: 'solid', reflection: 'vulnerable' },
    fear: 'blossom',
    moves: [
      { id: 'lantern-lunge', name: 'Lantern Lunge', kind: 'melee', startup: 18, active: 5, recovery: 14, dmg: 6, posture: 4, range: 22, telegraph: 'glint' },
      { id: 'ember-spit', name: 'Ember Spit', kind: 'projectile', startup: 24, active: 2, recovery: 18, dmg: 4, posture: 2, range: 90, telegraph: 'petals', projectile: 'ember' },
    ],
    drops: { petals: 6, shardChance: 0.02 },
    flavor: 'A festival lantern that outlived its festival. It still tries to be cheerful.',
    telegraphs: ['glint', 'petals'],
  },
  kasa: {
    id: 'kasa', name: 'Umbrella Yokai', region: 'shrine', role: 'bruiser',
    hp: 26, posture: 32, speed: 0.8, radius: 8,
    layers: { living: 'solid', reflection: 'solid' },
    fear: 'chain',
    moves: [
      { id: 'umbrella-bash', name: 'Umbrella Bash', kind: 'melee', startup: 26, active: 6, recovery: 20, dmg: 9, posture: 8, range: 26, telegraph: 'glint' },
      { id: 'spin-guard', name: 'Spin Guard', kind: 'stance', startup: 10, active: 30, recovery: 12, dmg: 0, posture: 0, range: 18, telegraph: 'bell', armored: true },
      { id: 'feather-fan', name: 'Feather Fan', kind: 'projectile', startup: 22, active: 4, recovery: 16, dmg: 3, posture: 1, range: 70, telegraph: 'petals', projectile: 'feather' },
    ],
    drops: { petals: 9, shardChance: 0.03 },
    flavor: 'One eye under the paper, one leg in the rain. It has decided you are the rain.',
    telegraphs: ['glint', 'bell', 'petals'],
  },
  bellOni: {
    id: 'bellOni', name: 'Bell Oni', region: 'shrine', role: 'controller',
    hp: 30, posture: 36, speed: 0.9, radius: 9,
    layers: { living: 'solid', reflection: 'solid' },
    fear: 'ward',
    moves: [
      { id: 'toll-slam', name: 'Toll Slam', kind: 'aoe', startup: 30, active: 6, recovery: 22, dmg: 10, posture: 10, range: 30, telegraph: 'bell' },
      { id: 'ring-stun', name: 'Ring Stun', kind: 'aoe', startup: 20, active: 10, recovery: 24, dmg: 0, posture: 0, range: 48, telegraph: 'bell', status: 'stun' },
    ],
    drops: { petals: 10, shardChance: 0.04 },
    flavor: 'A temple bell grew arms. It rings for funerals it has not had yet.',
    telegraphs: ['bell'],
  },
  koiSpirit: {
    id: 'koiSpirit', name: 'Sky Koi', region: 'bamboo', role: 'flyer',
    hp: 22, posture: 18, speed: 1.4, radius: 7,
    layers: { living: 'solid', reflection: 'vulnerable' },
    fear: 'chain',
    moves: [
      { id: 'circle-glide', name: 'Circle Glide', kind: 'dash', startup: 14, active: 10, recovery: 12, dmg: 5, posture: 3, range: 40, telegraph: 'petals' },
      { id: 'leap-splash', name: 'Leap Splash', kind: 'aoe', startup: 22, active: 4, recovery: 18, dmg: 7, posture: 4, range: 26, telegraph: 'glint' },
    ],
    drops: { petals: 8, shardChance: 0.03 },
    flavor: 'A koi swimming through air as if it were the easiest thing in the world.',
    telegraphs: ['petals', 'glint'],
  },
  craneFledgling: {
    id: 'craneFledgling', name: 'Crane Fledgling', region: 'bamboo', role: 'flyer',
    hp: 20, posture: 16, speed: 1.5, radius: 7,
    layers: { living: 'solid', reflection: 'solid' },
    fear: 'blossom',
    moves: [
      { id: 'beak-dive', name: 'Beak Dive', kind: 'dash', startup: 20, active: 5, recovery: 16, dmg: 6, posture: 3, range: 52, telegraph: 'glint' },
      { id: 'wing-buffet', name: 'Wing Buffet', kind: 'aoe', startup: 16, active: 6, recovery: 14, dmg: 4, posture: 5, range: 24, telegraph: 'petals', knockback: 24 },
    ],
    drops: { petals: 8, shardChance: 0.03 },
    flavor: 'A brush stroke that learned to be a bird. It is still deciding which one.',
    telegraphs: ['glint', 'petals'],
  },
  paperWisp: {
    id: 'paperWisp', name: 'Paper Wisp', region: 'inkwell', role: 'ranged',
    hp: 10, posture: 8, speed: 1.2, radius: 5,
    layers: { living: 'solid', reflection: 'solid' },
    fear: 'blossom',
    moves: [
      { id: 'ward-shot', name: 'Ward Shot', kind: 'projectile', startup: 16, active: 2, recovery: 14, dmg: 3, posture: 1, range: 100, telegraph: 'ink', projectile: 'ward' },
      { id: 'fold-away', name: 'Fold Away', kind: 'dash', startup: 6, active: 4, recovery: 10, dmg: 0, posture: 0, range: 30, telegraph: 'ink' },
    ],
    drops: { petals: 5, shardChance: 0.02 },
    flavor: 'A stray talisman with opinions. It folds itself into a crane when it is nervous.',
    telegraphs: ['ink'],
  },
  sumiNezumi: {
    id: 'sumiNezumi', name: 'Ink Mouse', region: 'inkwell', role: 'skirmisher',
    hp: 14, posture: 12, speed: 1.9, radius: 5,
    layers: { living: 'solid', reflection: 'solid' },
    fear: 'ward',
    moves: [
      { id: 'nibble-dash', name: 'Nibble Dash', kind: 'dash', startup: 12, active: 6, recovery: 10, dmg: 3, posture: 2, range: 34, telegraph: 'ink' },
      { id: 'ink-trail', name: 'Ink Trail', kind: 'hazard', startup: 8, active: 20, recovery: 8, dmg: 2, posture: 1, range: 16, telegraph: 'ink', hazard: 'ink-slow' },
    ],
    drops: { petals: 7, shardChance: 0.02 },
    flavor: 'A brush tip that escaped its master and grew four small, hungry feet.',
    telegraphs: ['ink'],
  },
  inkBlot: {
    id: 'inkBlot', name: 'Ink Blot', region: 'inkwell', role: 'bruiser',
    hp: 34, posture: 40, speed: 0.6, radius: 10,
    layers: { living: 'solid', reflection: 'vulnerable' },
    fear: 'ward',
    moves: [
      { id: 'ink-grasp', name: 'Ink Grasp', kind: 'melee', startup: 30, active: 8, recovery: 24, dmg: 9, posture: 8, range: 30, telegraph: 'ink' },
      { id: 'blot-splash', name: 'Blot Splash', kind: 'aoe', startup: 24, active: 6, recovery: 20, dmg: 7, posture: 4, range: 36, telegraph: 'ink', hazard: 'ink-burn' },
    ],
    drops: { petals: 11, shardChance: 0.05 },
    flavor: 'An accident someone kept signing. It has been wet for a hundred years.',
    telegraphs: ['ink'],
  },
  wardKeeper: {
    id: 'wardKeeper', name: 'Ward Keeper', region: 'inkwell', role: 'zoner',
    hp: 28, posture: 30, speed: 0.7, radius: 8,
    layers: { living: 'solid', reflection: 'solid' },
    fear: 'chain',
    moves: [
      { id: 'ward-bind', name: 'Ward Bind', kind: 'hazard', startup: 26, active: 8, recovery: 18, dmg: 0, posture: 0, range: 40, telegraph: 'ink', status: 'root' },
      { id: 'paper-cut', name: 'Paper Cut', kind: 'melee', startup: 18, active: 4, recovery: 12, dmg: 5, posture: 4, range: 24, telegraph: 'glint' },
    ],
    drops: { petals: 9, shardChance: 0.04 },
    flavor: 'A stack of seals that decided it was the temple. It only wants the paperwork done.',
    telegraphs: ['ink', 'glint'],
  },
  mirrorMoth: {
    id: 'mirrorMoth', name: 'Mirror Moth', region: 'sanctum', role: 'trickster',
    hp: 16, posture: 14, speed: 1.3, radius: 6,
    layers: { living: 'vulnerable', reflection: 'solid' },
    fear: 'blossom',
    moves: [
      { id: 'mirror-dust', name: 'Mirror Dust', kind: 'projectile', startup: 18, active: 3, recovery: 14, dmg: 3, posture: 1, range: 80, telegraph: 'glint', projectile: 'shard' },
      { id: 'glass-pass', name: 'Glass Pass', kind: 'dash', startup: 10, active: 6, recovery: 12, dmg: 4, posture: 2, range: 36, telegraph: 'petals' },
    ],
    drops: { petals: 9, shardChance: 0.06 },
    flavor: 'Wings of windowpane. It only exists on the side of the glass you are not on.',
    telegraphs: ['glint', 'petals'],
  },
};

export const ENEMY_TYPES = Object.keys(ENEMY_DEFS);

export const ELITE_MOD = {
  hp: 1.6,
  posture: 1.3,
  dmg: 1.25,
  petals: 2.5,
  speed: 1.05,
  tint: 'vermilion',
  banner: 'a vermilion seal under the name',
};

// The one role each region leans on, for the content lab's curve table.
export const REGION_ENEMY_POOL = {
  shrine: ['chochin', 'kasa', 'bellOni'],
  bamboo: ['koiSpirit', 'craneFledgling', 'paperWisp'],
  inkwell: ['sumiNezumi', 'inkBlot', 'wardKeeper', 'paperWisp'],
  sanctum: ['mirrorMoth', 'paperWisp'],
};
