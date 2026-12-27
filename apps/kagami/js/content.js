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
        { k: 'chochin', x: 108, y: 217 },
        { k: 'sumi', x: 204, y: 288 },
        { k: 'sumi', x: 465, y: 296 },
        { k: 'chochin', x: 538, y: 209 },
        { k: 'chochin', x: 316, y: 195 },
      ],
      [
        { k: 'kasa', x: 124, y: 266 },
        { k: 'chochin', x: 528, y: 225 },
        { k: 'chochin', x: 432, y: 190 },
        { k: 'sumi', x: 222, y: 195 },
        { k: 'sumi', x: 516, y: 312 },
        { k: 'sumi', x: 351, y: 318 },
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
        { k: 'koi', x: 300, y: 193 },
        { k: 'koi', x: 206, y: 212 },
        { k: 'kasa', x: 120, y: 261 },
        { k: 'kasa', x: 524, y: 242 },
        { k: 'sumi', x: 187, y: 307 },
        { k: 'sumi', x: 473, y: 310 },
      ],
      [
        { k: 'sumi', x: 175, y: 302 },
        { k: 'sumi', x: 471, y: 310 },
        { k: 'sumi', x: 548, y: 253 },
        { k: 'koi', x: 330, y: 193 },
        { k: 'chochin', x: 106, y: 206 },
        { k: 'oni', x: 495, y: 282 },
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
        { k: 'koi', x: 183, y: 209 },
        { k: 'koi', x: 463, y: 201 },
        { k: 'kasa', x: 134, y: 272 },
        { k: 'kasa', x: 518, y: 269 },
        { k: 'sumi', x: 245, y: 304 },
        { k: 'sumi', x: 406, y: 304 },
      ],
      [
        { k: 'oni', x: 497, y: 274 },
        { k: 'oni', x: 145, y: 280 },
        { k: 'chochin', x: 326, y: 198 },
        { k: 'chochin', x: 548, y: 225 },
        { k: 'kasa', x: 242, y: 239 },
        { k: 'koi', x: 391, y: 206 },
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
    name: 'Ink Rat', spr: 'sumi', hp: 2, r: 14, speed: 124, poise: 1, shadow: 15,
    melee: true, weight: 0.7,
    atk: { type: 'melee', windup: 0.4, strike: 0.12, recover: 0.44, range: 70, arc: 0.9, dmg: 1, kb: 150, lunge: 90, cd: [0.7, 1.2] },
  },
  chochin: {
    name: 'Lantern Imp', spr: 'chochin', open: 'chochin_open', hp: 2, r: 15, speed: 62, poise: 1, shadow: 14,
    ranged: true, weight: 0.9, standoff: [110, 220],
    atk: { type: 'proj', windup: 0.62, recover: 0.55, count: 1, spread: 0, proj: { kind: 'ember', speed: 205, r: 8, dmg: 1 }, cd: [1.4, 2.0] },
  },
  kasa: {
    name: 'Umbrella Yokai', spr: 'kasa', open: 'kasa_open', hp: 4, r: 18, speed: 64, poise: 2, shadow: 20,
    melee: true, weight: 1.3, shield: true,
    atk: { type: 'charge', windup: 0.64, strike: 0.2, recover: 0.68, range: 156, width: 36, dmg: 1, kb: 190, cd: [1.2, 1.7] },
  },
  koi: {
    name: 'Koi Spirit', spr: 'koi', hp: 3, r: 15, speed: 56, poise: 1, shadow: 14,
    ranged: true, weight: 0.9, fly: 10, standoff: [130, 236],
    atk: { type: 'proj', windup: 0.66, recover: 0.55, count: 3, spread: 0.3, proj: { kind: 'ink', speed: 180, r: 7, dmg: 1 }, cd: [1.6, 2.2] },
  },
  oni: {
    name: 'Oni Brute', spr: 'oni', hp: 8, r: 26, speed: 44, poise: 3, shadow: 30,
    melee: true, weight: 2.2, heavy: true,
    atk: { type: 'slam', windup: 0.84, strike: 0.14, recover: 0.92, radius: 64, dmg: 2, kb: 260, cd: [1.5, 2.0] },
  },
};

export const BOSSES = {
  bell_widow: {
    name: 'THE BELL WIDOW', sub: 'KEEPER OF THE HOLLOW TOLL',
    spr: 'bell_widow', rage: 'bell_widow_rage', hp: 540, r: 28, shadow: 36, fly: 0, scale: 1,
  },
  ink_crane: {
    name: 'THE INK CRANE', sub: 'A STROKE THAT NEVER LANDED',
    spr: 'ink_crane', rage: 'ink_crane_rage', hp: 640, r: 28, shadow: 42, fly: 16, scale: 1,
  },
  mirror_thief: {
    name: 'THE MIRROR THIEF', sub: 'SHE LEARNED THIS FROM YOU',
    spr: 'thief_idle', rage: 'thief_idle', atkSpr: 'thief_attack', hp: 780, r: 22, shadow: 26, fly: 0, scale: 1.12,
  },
};

// ---------------------------------------------------------------------------
// Skills: 8 actives (1/2/3 loadout, first three actives fill the slots) and
// 4 passives. Duplicates level a skill up to 3.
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
    desc: 'Your dashes leave a burning trail for 4 s.', fx: 'foxfire',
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
    desc: 'A petal shield absorbs the next two hits.', fx: 'guard',
  },
  'twin-fang': {
    id: 'twin-fang', name: 'Twin Fang', kind: 'passive', tag: 'PETAL', color: '#ffe3ea', icon: 'twin-fang',
    desc: 'The finisher looses an extra blade wave.', fx: 'twin',
  },
  'mirror-heart': {
    id: 'mirror-heart', name: 'Mirror Heart', kind: 'passive', tag: 'MIRROR', color: '#b4d3e6', icon: 'mirror-heart',
    desc: 'A perfect parry restores one petal.', fx: 'heart',
  },
  'long-reach': {
    id: 'long-reach', name: 'Long Reach', kind: 'passive', tag: 'BELL', color: '#f6c453', icon: 'long-reach',
    desc: 'All melee attacks reach 22% further.', fx: 'reach',
  },
  'wind-step': {
    id: 'wind-step', name: 'Wind Step', kind: 'passive', tag: 'JADE', color: '#7fe0b8', icon: 'wind-step',
    desc: 'One extra dash charge; faster recharge.', fx: 'wind',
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
