// KAGAMI content: 3 regions x (arena + boss), enemy data, skills, dialogue.
// Gameplay code reads this; nothing here draws or simulates.

export const REGIONS = [
  {
    id: 'shrine',
    act: 'ACT I',
    name: 'VERMILION SHRINE',
    sub: 'The bells have not stopped ringing.',
    bg: 'shrine',
    bgBoss: 'shrineBoss',
    ambient: 'petals',
    music: 'shrine',
    arenaTitle: 'COURT OF BELLS',
    waves: [
      [
        { k: 'chochin', x: 140, y: 126 },
        { k: 'sumi', x: 187, y: 276 },
        { k: 'sumi', x: 486, y: 291 },
        { k: 'chochin', x: 500, y: 124 },
        { k: 'chochin', x: 316, y: 111 },
        { k: 'nekomata', x: 470, y: 300 },
      ],
      [
        { k: 'kasa', x: 96, y: 237, elite: true },
        { k: 'chochin', x: 557, y: 165 },
        { k: 'chochin', x: 447, y: 109 },
        { k: 'sumi', x: 208, y: 111 },
        { k: 'sumi', x: 544, y: 310 },
        { k: 'sumi', x: 355, y: 310 },
        { k: 'tengu', x: 430, y: 126 },
      ],
      [
        { k: 'oni', x: 320, y: 180 },
        { k: 'koi', x: 170, y: 140 },
        { k: 'koi', x: 470, y: 140 },
        { k: 'kasa', x: 130, y: 272, elite: true },
        { k: 'nekomata', x: 250, y: 292 },
        { k: 'nekomata', x: 430, y: 292 },
        { k: 'chochin', x: 545, y: 250 },
        { k: 'sumi', x: 85, y: 165 },
      ],
    ],
    boss: 'bell_widow',
    hpMul: 1,
  },
  {
    id: 'bamboo',
    act: 'ACT II',
    name: 'BAMBOO SEA OF CLOUDS',
    sub: 'Something with ink on its wings is painting the sky.',
    bg: 'bamboo',
    bgBoss: 'bambooBoss',
    ambient: 'leaves',
    music: 'bamboo',
    arenaTitle: 'SWAYING GROVE',
    waves: [
      [
        { k: 'koi', x: 297, y: 109 },
        { k: 'koi', x: 189, y: 142 },
        { k: 'kasa', x: 92, y: 229 },
        { k: 'kasa', x: 553, y: 196 },
        { k: 'sumi', x: 169, y: 310 },
        { k: 'sumi', x: 494, y: 310 },
        { k: 'tengu', x: 420, y: 120 },
      ],
      [
        { k: 'sumi', x: 154, y: 301 },
        { k: 'sumi', x: 492, y: 310 },
        { k: 'sumi', x: 566, y: 215 },
        { k: 'koi', x: 331, y: 109 },
        { k: 'chochin', x: 75, y: 131, elite: true },
        { k: 'oni', x: 520, y: 266 },
        { k: 'nekomata', x: 455, y: 300 },
      ],
      [
        { k: 'oni', x: 330, y: 176, elite: true },
        { k: 'tengu', x: 160, y: 130 },
        { k: 'tengu', x: 500, y: 130 },
        { k: 'koi', x: 120, y: 270 },
        { k: 'koi', x: 540, y: 270 },
        { k: 'nekomata', x: 240, y: 296 },
        { k: 'nekomata', x: 420, y: 296 },
        { k: 'kasa', x: 320, y: 112 },
      ],
    ],
    boss: 'ink_crane',
    hpMul: 1.12,
  },
  {
    id: 'sanctum',
    act: 'ACT III',
    name: 'MOONMIRROR SANCTUM',
    sub: 'The last door has your face.',
    bg: 'sanctum',
    bgBoss: 'sanctumBoss',
    ambient: 'motes',
    music: 'sanctum',
    arenaTitle: 'FOLDED HALL',
    waves: [
      [
        { k: 'koi', x: 164, y: 136 },
        { k: 'koi', x: 483, y: 122, elite: true },
        { k: 'kasa', x: 124, y: 248 },
        { k: 'oni', x: 522, y: 252 },
        { k: 'sumi', x: 234, y: 305 },
        { k: 'sumi', x: 418, y: 305 },
        { k: 'nekomata', x: 430, y: 250 },
      ],
      [
        { k: 'oni', x: 120, y: 262, elite: true },
        { k: 'chochin', x: 327, y: 117 },
        { k: 'chochin', x: 518, y: 176 },
        { k: 'kasa', x: 231, y: 190 },
        { k: 'koi', x: 401, y: 131 },
        { k: 'tengu', x: 260, y: 150 },
      ],
      [
        { k: 'oni', x: 180, y: 220 },
        { k: 'oni', x: 460, y: 220, elite: true },
        { k: 'koi', x: 320, y: 130, elite: true },
        { k: 'koi', x: 130, y: 300 },
        { k: 'koi', x: 510, y: 300 },
        { k: 'nekomata', x: 250, y: 300 },
        { k: 'nekomata', x: 390, y: 300 },
        { k: 'tengu', x: 320, y: 190 },
      ],
    ],
    boss: 'mirror_thief',
    hpMul: 1.25,
  },
];

export const TOTAL_STAGES = REGIONS.length * 2;

export function stageInfo(index) {
  const r = Math.min(REGIONS.length - 1, Math.max(0, Math.floor(index / 2)));
  const kind = index % 2 === 0 ? 'arena' : 'boss';
  return { index, region: REGIONS[r], regionIndex: r, kind, title: kind === 'arena' ? REGIONS[r].arenaTitle : null };
}

// ---------------------------------------------------------------------------
// Enemies. Every attack is telegraphed: wind-up pose + light + ground marker
// + tell sound, then a committed strike and a punishable recovery.
// ---------------------------------------------------------------------------

export const ENEMIES = {
  sumi: {
    name: 'Ink Rat', spr: 'sumi', hp: 20, r: 11, speed: 142, poise: 2, shadow: 12,
    melee: true, weight: 0.7,
    atk: { type: 'melee', windup: 0.4, strike: 0.12, recover: 0.44, range: 70, arc: 0.9, dmg: 1, kb: 150, lunge: 90, cd: [0.7, 1.2] },
  },
  chochin: {
    name: 'Lantern Imp', spr: 'chochin', open: 'chochin_open', hp: 18, r: 12, speed: 72, poise: 1, shadow: 12,
    ranged: true, weight: 0.9, standoff: [110, 220],
    atk: { type: 'proj', windup: 0.62, strike: 0.12, recover: 0.55, count: 1, spread: 0, proj: { kind: 'ember', speed: 205, r: 8, dmg: 1 }, cd: [1.4, 2.0] },
  },
  kasa: {
    name: 'Umbrella Yokai', spr: 'kasa', open: 'kasa_open', hp: 46, r: 15, speed: 74, poise: 3, shadow: 16,
    melee: true, weight: 1.3, shield: true,
    atk: { type: 'charge', windup: 0.64, strike: 0.2, recover: 0.68, range: 156, width: 36, dmg: 1, kb: 190, cd: [1.2, 1.7] },
  },
  koi: {
    name: 'Koi Spirit', spr: 'koi', hp: 26, r: 12, speed: 66, poise: 2, shadow: 12,
    ranged: true, weight: 0.9, fly: 10, standoff: [130, 236],
    atk: { type: 'proj', windup: 0.66, strike: 0.12, recover: 0.55, count: 3, spread: 0.3, proj: { kind: 'ink', speed: 180, r: 7, dmg: 1 }, cd: [1.6, 2.2] },
  },
  oni: {
    name: 'Oni Brute', spr: 'oni', hp: 118, r: 20, speed: 52, poise: 5, shadow: 24,
    melee: true, weight: 2.2, heavy: true,
    atk: { type: 'slam', windup: 0.84, strike: 0.14, recover: 0.92, radius: 64, dmg: 2, kb: 260, cd: [1.5, 2.0] },
  },
  nekomata: {
    name: 'Nekomata', spr: 'nekomata', hp: 34, r: 12, speed: 152, poise: 2, shadow: 13,
    melee: true, weight: 0.8,
    atk: { type: 'melee', windup: 0.34, strike: 0.1, recover: 0.36, range: 78, arc: 0.95, dmg: 1, kb: 150, lunge: 150, cd: [0.65, 1.05] },
  },
  tengu: {
    name: 'Tengu Gale', spr: 'tengu', open: 'tengu_open', hp: 52, r: 13, speed: 88, poise: 2, shadow: 14,
    ranged: true, weight: 1.0, standoff: [140, 250],
    atk: { type: 'proj', windup: 0.68, strike: 0.12, recover: 0.52, count: 3, spread: 0.34, proj: { kind: 'ink', speed: 220, r: 8, dmg: 1 }, cd: [1.7, 2.3] },
  },
};

export const BOSSES = {
  bell_widow: {
    name: 'THE BELL WIDOW', sub: 'KEEPER OF THE HOLLOW TOLL',
    spr: 'bell_widow', rage: 'bell_widow_rage', hp: 3000, r: 23, shadow: 30, fly: 0, scale: 1,
  },
  ink_crane: {
    name: 'THE INK CRANE', sub: 'A STROKE THAT NEVER LANDED',
    spr: 'ink_crane', rage: 'ink_crane_rage', hp: 4000, r: 23, shadow: 34, fly: 16, scale: 1,
  },
  mirror_thief: {
    name: 'THE MIRROR THIEF', sub: 'SHE LEARNED THIS FROM YOU',
    spr: 'thief_idle', rage: 'thief_idle', atkSpr: 'thief_attack', hp: 5000, r: 18, shadow: 22, fly: 0, scale: 1,
  },
};

// Weapon loadouts: three stat/moveset sidegrades cycled at the Mirror Hall rack.
export const WEAPONS = {
  katana: { name: 'KATANA', dmg: 1, reach: 1, kb: 1, lunge: 1, move: 1, desc: 'BALANCED BLADE' },
  fan: { name: 'TESSEN FAN', dmg: 0.94, reach: 0.98, kb: 0.9, lunge: 0.9, move: 1.12, desc: 'QUICK · DANCING LIGHTS SLOW · COMBO RESETS DASH' },
  odachi: { name: 'ODACHI', dmg: 1.2, reach: 1.08, kb: 1.1, lunge: 0.78, move: 0.88, desc: 'LONG REACH · +20% DMG · HEAVY BREAKS GUARD' },
};

// ---------------------------------------------------------------------------
// Skills: 12 actives (1/2/3 loadout, first three actives fill the slots) and
// 9 passives. Duplicates level a skill up to 3.
// ---------------------------------------------------------------------------

export const SKILLS = {
  'petal-storm': {
    id: 'petal-storm', name: 'Petal Storm', kind: 'active', tag: 'PETAL', color: '#f5b0c3', icon: 'petal-storm', cd: 6,
    desc: 'A nova of petals around you. Breaks poise.', fx: 'nova',
  },
  'chain-draw': {
    id: 'chain-draw', name: 'Chain Draw', kind: 'active', tag: 'INK', color: '#7ba3bf', icon: 'chain-draw', cd: 7,
    desc: 'Hook a line of foes and reel them to you.', fx: 'chain',
  },
  'mirror-image': {
    id: 'mirror-image', name: 'Mirror Image', kind: 'active', tag: 'MIRROR', color: '#e9f5fc', icon: 'mirror-image', cd: 5,
    desc: 'A shade dashes through foes and cuts twice.', fx: 'mirror',
  },
  'glass-bell': {
    id: 'glass-bell', name: 'Glass Bell', kind: 'active', tag: 'BELL', color: '#f6c453', icon: 'glass-bell', cd: 8,
    desc: 'A ringing bell stuns everything nearby.', fx: 'bell',
  },
  'foxfire-step': {
    id: 'foxfire-step', name: 'Foxfire Step', kind: 'active', tag: 'JADE', color: '#7fe0b8', icon: 'foxfire-step', cd: 7,
    desc: 'Dash leaves a foxfire pool for 3s.', fx: 'foxfire',
  },
  'ink-tide': {
    id: 'ink-tide', name: 'Ink Tide', kind: 'active', tag: 'INK', color: '#7ba3bf', icon: 'ink-tide', cd: 6,
    desc: 'A wave of ink cuts ahead and slows.', fx: 'tide',
  },
  'plum-rain': {
    id: 'plum-rain', name: 'Plum Rain', kind: 'active', tag: 'PETAL', color: '#f5b0c3', icon: 'plum-rain', cd: 8,
    desc: 'Blossoms rain onto the nearest foes.', fx: 'rain',
  },
  'sakura-guard': {
    id: 'sakura-guard', name: 'Sakura Guard', kind: 'active', tag: 'PETAL', color: '#f5b0c3', icon: 'sakura-guard', cd: 9,
    desc: 'Petal shield 4s, 2 hits; +1 hit per rank.', fx: 'guard',
  },
  'twin-fang': {
    id: 'twin-fang', name: 'Twin Fang', kind: 'passive', tag: 'PETAL', color: '#ffe3ea', icon: 'twin-fang',
    desc: 'Finisher adds a blade wave; +5 dmg per rank.', fx: 'twin',
  },
  'mirror-heart': {
    id: 'mirror-heart', name: 'Mirror Heart', kind: 'passive', tag: 'MIRROR', color: '#b4d3e6', icon: 'mirror-heart',
    desc: 'Parry heals 1 petal; rank adds Bloom.', fx: 'heart',
  },
  'long-reach': {
    id: 'long-reach', name: 'Long Reach', kind: 'passive', tag: 'BELL', color: '#f6c453', icon: 'long-reach',
    desc: 'Melee reach +22% per rank.', fx: 'reach',
  },
  'wind-step': {
    id: 'wind-step', name: 'Wind Step', kind: 'passive', tag: 'JADE', color: '#7fe0b8', icon: 'wind-step',
    desc: 'Extra dash charge; recharge -12%/rank.', fx: 'wind',
  },
  'fox-swap': {
    id: 'fox-swap', name: 'Fox Swap', kind: 'active', tag: 'JADE', color: '#7fe0b8', icon: 'fox-swap', cd: 5,
    desc: 'Blink through foes with a burning foxfire wake.', fx: 'swap',
  },
  'lotus-bloom': {
    id: 'lotus-bloom', name: 'Lotus Bloom', kind: 'active', tag: 'PETAL', color: '#f5b0c3', icon: 'lotus-bloom', cd: 7,
    desc: 'Plant a lotus seal that bursts after a beat.', fx: 'lotus',
  },
  'blade-flurry': {
    id: 'blade-flurry', name: 'Blade Flurry', kind: 'active', tag: 'MIRROR', color: '#b4d3e6', icon: 'blade-flurry', cd: 6,
    desc: 'Loose a fan of three mirror blades ahead.', fx: 'flurry',
  },
  'thunder-seal': {
    id: 'thunder-seal', name: 'Thunder Seal', kind: 'active', tag: 'BELL', color: '#f6c453', icon: 'thunder-seal', cd: 8,
    desc: 'Seal the nearest foes and detonate them.', fx: 'seal',
  },
  'fox-vigor': {
    id: 'fox-vigor', name: 'Fox Vigor', kind: 'passive', tag: 'JADE', color: '#7fe0b8', icon: 'fox-vigor',
    desc: '+1 max petal per rank.', fx: 'vigor',
  },
  'moon-siphon': {
    id: 'moon-siphon', name: 'Moon Siphon', kind: 'passive', tag: 'MIRROR', color: '#b4d3e6', icon: 'moon-siphon',
    desc: 'Moon +15% per rank; Moonrise +0.5s.', fx: 'siphon',
  },
  'quick-draw': {
    id: 'quick-draw', name: 'Quick Draw', kind: 'passive', tag: 'BELL', color: '#f6c453', icon: 'quick-draw',
    desc: 'Parry window +0.02s per rank.', fx: 'quick',
  },
  'cleave-mastery': {
    id: 'cleave-mastery', name: 'Cleave Mastery', kind: 'passive', tag: 'PETAL', color: '#f5b0c3', icon: 'cleave-mastery',
    desc: 'Cleave damage +15% per rank.', fx: 'cleave',
  },
  'thorn-retaliate': {
    id: 'thorn-retaliate', name: 'Thorn Petals', kind: 'passive', tag: 'PETAL', color: '#ffe3ea', icon: 'thorn-retaliate',
    desc: 'Parry petal burst grows per rank.', fx: 'thorn',
  },
  'star-needle': {
    id: 'star-needle', name: 'Star Needle', kind: 'active', tag: 'MIRROR', color: '#b4d3e6', icon: 'star-needle', cd: 5,
    desc: 'Loose three piercing star needles.', fx: 'needle',
  },
  'cinder-fan': {
    id: 'cinder-fan', name: 'Cinder Fan', kind: 'active', tag: 'JADE', color: '#ff8f66', icon: 'cinder-fan', cd: 6,
    desc: 'A fan of foxfire bolts that slow foes.', fx: 'cinder',
  },
  'mirror-bulwark': {
    id: 'mirror-bulwark', name: 'Mirror Bulwark', kind: 'active', tag: 'MIRROR', color: '#e9f5fc', icon: 'mirror-bulwark', cd: 8,
    desc: 'A mirror ward blocks hits and blasts foes back.', fx: 'bulwark',
  },
  'keen-edge': {
    id: 'keen-edge', name: 'Keen Edge', kind: 'passive', tag: 'BELL', color: '#f6c453', icon: 'keen-edge',
    desc: 'All attacks deal +8% damage per rank.', fx: 'keen',
  },
  'flow-state': {
    id: 'flow-state', name: 'Flow State', kind: 'passive', tag: 'MIRROR', color: '#b4d3e6', icon: 'flow-state',
    desc: 'Art cooldowns -8% per rank.', fx: 'flow',
  },
  'moon-vow': {
    id: 'moon-vow', name: 'Moon Vow', kind: 'passive', tag: 'MIRROR', color: '#ffe9a8', icon: 'moon-vow',
    desc: 'Moonrise also restores 1 petal.', fx: 'vow',
  },
  'dash-fang': {
    id: 'dash-fang', name: 'Dash Fang', kind: 'passive', tag: 'JADE', color: '#7fe0b8', icon: 'dash-fang',
    desc: 'Dash attack deals +25% per rank.', fx: 'dashfang',
  },
  'parry-tempo': {
    id: 'parry-tempo', name: 'Parry Tempo', kind: 'passive', tag: 'BELL', color: '#f6c453', icon: 'parry-tempo',
    desc: 'Parry shaves 1s off every art cooldown.', fx: 'tempo',
  },
  'tempest-bloom': {
    id: 'tempest-bloom', name: 'Tempest Bloom', kind: 'passive', tag: 'PETAL', color: '#ffe3ea', icon: 'tempest-bloom',
    desc: 'DUO: Petal Storm heals 1 petal.', fx: 'tempest', duo: ['petal-storm', 'fox-vigor'],
  },
  'mirror-barrage': {
    id: 'mirror-barrage', name: 'Mirror Barrage', kind: 'passive', tag: 'MIRROR', color: '#e9f5fc', icon: 'mirror-barrage',
    desc: 'DUO: every art casts a bonus blade.', fx: 'barrage', duo: ['mirror-image', 'blade-flurry'],
  },
  'storm-seal': {
    id: 'storm-seal', name: 'Storm Seal', kind: 'passive', tag: 'BELL', color: '#f6c453', icon: 'storm-seal',
    desc: 'DUO: Thunder Seal detonates twice.', fx: 'stormseal', duo: ['thunder-seal', 'lotus-bloom'],
  },
};

// Patron owner, rarity and duo metadata (drives card framing and draft pools).
export const SKILL_META = {
  'petal-storm': ['KIKU', 'common'], 'chain-draw': ['MIRROR', 'rare'], 'mirror-image': ['MIRROR', 'rare'],
  'glass-bell': ['WIDOW', 'common'], 'foxfire-step': ['KIKU', 'common'], 'ink-tide': ['MIRROR', 'common'],
  'plum-rain': ['KIKU', 'rare'], 'sakura-guard': ['KIKU', 'common'], 'twin-fang': ['KIKU', 'common'],
  'mirror-heart': ['MIRROR', 'rare'], 'long-reach': ['WIDOW', 'common'], 'wind-step': ['KIKU', 'common'],
  'fox-swap': ['KIKU', 'rare'], 'lotus-bloom': ['WIDOW', 'rare'], 'blade-flurry': ['MIRROR', 'common'],
  'thunder-seal': ['WIDOW', 'rare'], 'fox-vigor': ['KIKU', 'common'], 'moon-siphon': ['MIRROR', 'rare'],
  'quick-draw': ['WIDOW', 'common'], 'cleave-mastery': ['WIDOW', 'common'], 'thorn-retaliate': ['KIKU', 'common'],
  'star-needle': ['MIRROR', 'rare'], 'cinder-fan': ['KIKU', 'rare'], 'mirror-bulwark': ['MIRROR', 'epic'],
  'keen-edge': ['WIDOW', 'common'], 'flow-state': ['MIRROR', 'rare'], 'moon-vow': ['MIRROR', 'epic'],
  'dash-fang': ['KIKU', 'common'], 'parry-tempo': ['WIDOW', 'rare'],
  'tempest-bloom': ['KIKU', 'duo'], 'mirror-barrage': ['MIRROR', 'duo'], 'storm-seal': ['WIDOW', 'duo'],
};

// Short branching room events (scene='event').
export const EVENTS = {
  mirror_bargain: {
    title: 'THE MIRROR BARGAIN', speaker: 'A VOICE IN THE GLASS',
    text: 'A reflection offers power for a piece of your name.',
    options: [
      { label: 'ACCEPT · POWER FOR A PETAL', desc: 'Upgrade a skill rank · lose 1 petal' },
      { label: 'REFUSE · KEEP YOUR NAME', desc: '+12 gilt' },
    ],
  },
  lantern_fox: {
    title: 'THE LANTERN FOX', speaker: 'A WHITE FOX',
    text: 'A white fox guards a cracked lantern on the stair.',
    options: [
      { label: 'PRAY · MEND THE LANTERN', desc: 'Heal to full · +8 gilt' },
      { label: 'TAKE · CLAIM ITS CHARM', desc: 'Gain a random boon' },
    ],
  },
};

export const SKILL_IDS = Object.keys(SKILLS);

// ---------------------------------------------------------------------------
// Dialogue: exactly two short conversations in the whole game.
// ---------------------------------------------------------------------------

export const DIALOGUE = {
  cold_open: [
    { who: 'KIKU', mark: 'fox', text: "The moon's been stolen, keeper. Rude, honestly." },
    { who: 'HINA', mark: 'hina', text: 'Who steals a moon?' },
    { who: 'KIKU', mark: 'fox', text: "Something wearing your face. It went down through the shrine." },
    { who: 'HINA', mark: 'hina', text: "Then I'm going down too." },
  ],
  thief: [
    { who: 'MIRROR THIEF', mark: 'thief', text: 'You came down here wearing my face.' },
    { who: 'HINA', mark: 'hina', text: 'I came down wearing my own.' },
    { who: 'MIRROR THIEF', mark: 'thief', text: 'Then show me it was worth the climb.' },
  ],
};

export const ENDING = {
  title: 'THE MOON REMEMBERS',
  lines: ['THE MIRROR IS WHOLE.', 'THE SKY IS QUIET. FOR NOW.'],
};


// ---------------------------------------------------------------------------
// 5.0 Style meter: skill expression ranks (D -> S). Score climbs on hits,
// parries, perfect dodges and kills; decays when you idle, breaks on damage.
// ---------------------------------------------------------------------------
export const STYLE_RANKS = [
  { min: 0, name: 'D', word: 'DRAW', color: '#7ba3bf' },
  { min: 60, name: 'C', word: 'CLEAN', color: '#b4d3e6' },
  { min: 180, name: 'B', word: 'BRUTAL', color: '#7fe0b8' },
  { min: 360, name: 'A', word: 'ARTFUL', color: '#f6c453' },
  { min: 600, name: 'S', word: 'SAKURA', color: '#ffe3ea' },
];


// ---------------------------------------------------------------------------
// 6.3 Mirror of Night: meta upgrades bought with Moon between runs.
// ---------------------------------------------------------------------------
export const MIRROR_UPGRADES = [
  { id: 'vit', name: 'PETAL VITALITY', desc: '+1 max petal per rank', max: 4, costs: [40, 80, 120, 160] },
  { id: 'parry', name: 'MIRROR EYE', desc: '+0.02s parry window per rank', max: 2, costs: [50, 90] },
  { id: 'hand', name: 'OPENING HAND', desc: 'Start each run with a random active skill', max: 1, costs: [90] },
  { id: 'castCd', name: 'CAST FOCUS', desc: '-15% basic cast cooldown per rank', max: 2, costs: [60, 100] },
  { id: 'revive', name: 'SECOND WIND', desc: 'Once per run, rise again with 4 petals', max: 1, costs: [120] },
];
