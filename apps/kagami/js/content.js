// KAGAMI 9.0 display content: regions, names, boons, bosses, dialogue.
// Rule numbers live in the Blood core; this file is names, copy and art cues.

export const REGIONS = [
  {
    id: 'shrine', act: 'ACT I', name: 'VERMILION SHRINE',
    sub: 'The bells have not stopped ringing.',
    bg: 'shrine', bgBoss: 'shrineBoss', music: 'shrine', ambient: 0, arenaTitle: 'COURT OF BELLS',
    arenaTitles: ['COURT OF BELLS', 'PILGRIM\'S COURT', 'BELL PROCESSION'],
  },
  {
    id: 'bamboo', act: 'ACT II', name: 'BAMBOO SEA OF CLOUDS',
    sub: 'Something with ink on its wings is painting the sky.',
    bg: 'bamboo', bgBoss: 'bambooBoss', music: 'bamboo', ambient: 1, arenaTitle: 'SWAYING GROVE',
    arenaTitles: ['SWAYING GROVE', 'WHISPERING CANES', 'CLOUD STAIR'],
  },
  {
    id: 'sanctum', act: 'ACT III', name: 'MOONMIRROR SANCTUM',
    sub: 'The last door has your face.',
    bg: 'sanctum', bgBoss: 'sanctumBoss', music: 'sanctum', ambient: 2, arenaTitle: 'FOLDED HALL',
    arenaTitles: ['FOLDED HALL', 'MIRROR CLOISTER', 'THRONE OF GLASS'],
  },
];

export const ENEMY_NAMES = ['KAMAITACHI', 'LANTERN IMP', 'UMBRELLA YOKAI', 'KITSUNE', 'ONI BRUTE', 'BAKENEKO', 'TENGU GALE'];

export const BOSSES = [
  {
    id: 'bell_widow', name: 'THE BELL WIDOW', sub: 'KEEPER OF THE HOLLOW TOLL', music: 'boss',
    moves: ['BELL SWING', 'HOLLOW TOLL', 'RINGING CHARGE', 'BELL BARRAGE', 'DOUBLE TOLL', 'TWIN SWING', 'REQUIEM'],
  },
  {
    id: 'ink_crane', name: 'THE INK TENGU', sub: 'A STROKE THAT NEVER LANDED', music: 'boss',
    moves: ['DIVING STROKE', 'WING WAVES', 'FEATHER RAIN', 'INK SWEEP', 'STORM WINGS', 'CROSSING STORM'],
  },
  {
    id: 'mirror_thief', name: 'THE MIRROR THIEF', sub: 'SHE LEARNED THIS FROM YOU', music: 'boss',
    moves: ['SHADE DASH', 'TWIN CUT', 'MIRROR RING', 'MIRROR STANCE', 'BLINK CROSS', 'MIRROR RAIN', 'THOUSAND CUTS'],
  },
];

// Boons ordered by numeric id (0..31) — ids MUST match the Blood core.
export const SKILLS = [
  { id: 0, key: 'petal-storm', name: 'PETAL STORM', kind: 'active', tag: 'PETAL', color: '#f5b0c3', owner: 'KIKU', rarity: 'common', cd: 6, desc: 'A nova of petals around you. Breaks poise.' },
  { id: 1, key: 'chain-draw', name: 'CHAIN DRAW', kind: 'active', tag: 'INK', color: '#7ba3bf', owner: 'MIRROR', rarity: 'rare', cd: 7, desc: 'Hook a line of foes and reel them to you.' },
  { id: 2, key: 'mirror-image', name: 'MIRROR IMAGE', kind: 'active', tag: 'MIRROR', color: '#e9f5fc', owner: 'MIRROR', rarity: 'rare', cd: 5, desc: 'A shade dashes through foes and cuts twice.' },
  { id: 3, key: 'glass-bell', name: 'GLASS BELL', kind: 'active', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'common', cd: 8, desc: 'A ringing bell stuns everything nearby.' },
  { id: 4, key: 'foxfire-step', name: 'FOXFIRE STEP', kind: 'active', tag: 'JADE', color: '#7fe0b8', owner: 'KIKU', rarity: 'common', cd: 7, desc: 'Your dash leaves a foxfire pool for 3s.' },
  { id: 5, key: 'ink-tide', name: 'INK TIDE', kind: 'active', tag: 'INK', color: '#7ba3bf', owner: 'MIRROR', rarity: 'common', cd: 6, desc: 'A wave of ink cuts ahead and slows.' },
  { id: 6, key: 'plum-rain', name: 'PLUM RAIN', kind: 'active', tag: 'PETAL', color: '#f5b0c3', owner: 'KIKU', rarity: 'rare', cd: 8, desc: 'Blossoms rain onto the nearest foes.' },
  { id: 7, key: 'sakura-guard', name: 'SAKURA GUARD', kind: 'active', tag: 'PETAL', color: '#f5b0c3', owner: 'KIKU', rarity: 'common', cd: 9, desc: 'Petal shield 4s; absorbs 2 hits (+1 per rank).' },
  { id: 8, key: 'fox-swap', name: 'FOX SWAP', kind: 'active', tag: 'JADE', color: '#7fe0b8', owner: 'KIKU', rarity: 'rare', cd: 5, desc: 'Blink through foes with a burning foxfire wake.' },
  { id: 9, key: 'lotus-bloom', name: 'LOTUS BLOOM', kind: 'active', tag: 'PETAL', color: '#f5b0c3', owner: 'WIDOW', rarity: 'rare', cd: 7, desc: 'Plant a lotus seal that bursts after a beat.' },
  { id: 10, key: 'blade-flurry', name: 'BLADE FLURRY', kind: 'active', tag: 'MIRROR', color: '#b4d3e6', owner: 'MIRROR', rarity: 'common', cd: 6, desc: 'Loose a fan of three mirror blades ahead.' },
  { id: 11, key: 'thunder-seal', name: 'THUNDER SEAL', kind: 'active', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'rare', cd: 8, desc: 'Seal the nearest foes and detonate them.' },
  { id: 12, key: 'star-needle', name: 'STAR NEEDLE', kind: 'active', tag: 'MIRROR', color: '#b4d3e6', owner: 'MIRROR', rarity: 'rare', cd: 5, desc: 'Loose three piercing star needles.' },
  { id: 13, key: 'cinder-fan', name: 'CINDER FAN', kind: 'active', tag: 'JADE', color: '#ff8f66', owner: 'KIKU', rarity: 'rare', cd: 6, desc: 'A fan of foxfire bolts that slow foes.' },
  { id: 14, key: 'mirror-bulwark', name: 'MIRROR BULWARK', kind: 'active', tag: 'MIRROR', color: '#e9f5fc', owner: 'MIRROR', rarity: 'epic', cd: 8, desc: 'A mirror ward blocks a hit and blasts foes back.' },
  { id: 15, key: 'twin-fang', name: 'TWIN FANG', kind: 'passive', tag: 'PETAL', color: '#ffe3ea', owner: 'KIKU', rarity: 'common', desc: 'Light finisher adds a blade wave; +5 dmg per rank.' },
  { id: 16, key: 'mirror-heart', name: 'MIRROR HEART', kind: 'passive', tag: 'MIRROR', color: '#b4d3e6', owner: 'MIRROR', rarity: 'rare', desc: 'Parry heals 1 petal; rank adds Bloom.' },
  { id: 17, key: 'long-reach', name: 'LONG REACH', kind: 'passive', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'common', desc: 'Melee reach +22% per rank.' },
  { id: 18, key: 'wind-step', name: 'WIND STEP', kind: 'passive', tag: 'JADE', color: '#7fe0b8', owner: 'KIKU', rarity: 'common', desc: 'Extra dash charge; recharge -12%/rank.' },
  { id: 19, key: 'fox-vigor', name: 'FOX VIGOR', kind: 'passive', tag: 'JADE', color: '#7fe0b8', owner: 'KIKU', rarity: 'common', desc: '+1 max petal per rank.' },
  { id: 20, key: 'moon-siphon', name: 'MOON SIPHON', kind: 'passive', tag: 'MIRROR', color: '#b4d3e6', owner: 'MIRROR', rarity: 'rare', desc: 'Moon +15% per rank; Moonrise +0.5s.' },
  { id: 21, key: 'quick-draw', name: 'QUICK DRAW', kind: 'passive', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'common', desc: 'Parry window +0.02s per rank.' },
  { id: 22, key: 'cleave-mastery', name: 'CLEAVE MASTERY', kind: 'passive', tag: 'PETAL', color: '#f5b0c3', owner: 'WIDOW', rarity: 'common', desc: 'Cleave damage +15% per rank.' },
  { id: 23, key: 'thorn-retaliate', name: 'THORN PETALS', kind: 'passive', tag: 'PETAL', color: '#ffe3ea', owner: 'KIKU', rarity: 'common', desc: 'Parry petal burst grows per rank.' },
  { id: 24, key: 'keen-edge', name: 'KEEN EDGE', kind: 'passive', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'common', desc: 'All attacks deal +8% damage per rank.' },
  { id: 25, key: 'flow-state', name: 'FLOW STATE', kind: 'passive', tag: 'MIRROR', color: '#b4d3e6', owner: 'MIRROR', rarity: 'rare', desc: 'Art cooldowns -8% per rank.' },
  { id: 26, key: 'moon-vow', name: 'MOON VOW', kind: 'passive', tag: 'MIRROR', color: '#ffe9a8', owner: 'MIRROR', rarity: 'epic', desc: 'Moonrise also restores 1 petal.' },
  { id: 27, key: 'dash-fang', name: 'DASH FANG', kind: 'passive', tag: 'JADE', color: '#7fe0b8', owner: 'KIKU', rarity: 'common', desc: 'Dash attack deals +25% per rank.' },
  { id: 28, key: 'parry-tempo', name: 'PARRY TEMPO', kind: 'passive', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'rare', desc: 'Parry shaves 1s off every art cooldown.' },
  { id: 29, key: 'tempest-bloom', name: 'TEMPEST BLOOM', kind: 'passive', tag: 'PETAL', color: '#ffe3ea', owner: 'KIKU', rarity: 'duo', desc: 'DUO: Petal Storm heals 1 petal.', duo: [0, 19] },
  { id: 30, key: 'mirror-barrage', name: 'MIRROR BARRAGE', kind: 'passive', tag: 'MIRROR', color: '#e9f5fc', owner: 'MIRROR', rarity: 'duo', desc: 'DUO: every art casts a bonus blade.', duo: [2, 10] },
  { id: 31, key: 'storm-seal', name: 'STORM SEAL', kind: 'passive', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'duo', desc: 'DUO: Thunder Seal detonates twice.', duo: [11, 9] },
  // ── Patron verb boons (32..40): each patron rewrites Attack / Dash / Cast ──
  { id: 32, key: 'petal-edge', name: 'PETAL EDGE', kind: 'passive', verb: 'ATTACK', tag: 'PETAL', color: '#f5b0c3', owner: 'KIKU', rarity: 'common', desc: 'LIGHT ATTACKS LOOSE A PETAL BLADE · 7 DMG' },
  { id: 33, key: 'petal-step', name: 'PETAL STEP', kind: 'passive', verb: 'DASH', tag: 'PETAL', color: '#f5b0c3', owner: 'KIKU', rarity: 'rare', desc: 'DASH ENDS IN A PETAL BURST · 12 DMG AOE' },
  { id: 34, key: 'petal-cast', name: 'PETAL CAST', kind: 'passive', verb: 'CAST', tag: 'PETAL', color: '#f5b0c3', owner: 'KIKU', rarity: 'rare', desc: 'CAST LOOSES 3 PETAL BLADES · 9 DMG EACH' },
  { id: 35, key: 'mirror-edge', name: 'MIRROR EDGE', kind: 'passive', verb: 'ATTACK', tag: 'MIRROR', color: '#b4d3e6', owner: 'MIRROR', rarity: 'common', desc: 'HEAVY & CLEAVE FIRE A PIERCING MIRROR WAVE' },
  { id: 36, key: 'mirror-step', name: 'MIRROR STEP', kind: 'passive', verb: 'DASH', tag: 'MIRROR', color: '#b4d3e6', owner: 'MIRROR', rarity: 'rare', desc: 'DASH ATTACKS FIRE A MIRROR WAVE · 14 DMG' },
  { id: 37, key: 'twin-cast', name: 'TWIN CAST', kind: 'passive', verb: 'CAST', tag: 'MIRROR', color: '#b4d3e6', owner: 'MIRROR', rarity: 'rare', desc: 'CAST LOOSES 2 PIERCING MIRROR BLADES · 15 DMG' },
  { id: 38, key: 'bell-edge', name: 'BELL EDGE', kind: 'passive', verb: 'ATTACK', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'common', desc: 'LIGHT FINISHER TOLLS A BELL AOE · 14 DMG' },
  { id: 39, key: 'bell-step', name: 'BELL STEP', kind: 'passive', verb: 'DASH', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'rare', desc: 'DASH ENDS IN A BELL TOLL THAT STAGGERS FOES' },
  { id: 40, key: 'bell-cast', name: 'BELL CAST', kind: 'passive', verb: 'CAST', tag: 'BELL', color: '#f6c453', owner: 'WIDOW', rarity: 'rare', desc: 'CAST BECOMES A HEAVY BELL WAVE · 26 DMG' },
  // ── Round 15 Magick / Omega boons (41..43) ──
  { id: 41, key: 'deep-well', name: 'DEEP WELL', kind: 'passive', tag: 'JADE', color: '#6fd0ff', owner: 'MIRROR', rarity: 'rare', desc: 'MAGICK MAX +18 AND REGEN +1.5/S PER RANK.' },
  { id: 42, key: 'omega-edge', name: 'OMEGA EDGE', kind: 'passive', tag: 'BELL', color: '#6fd0ff', owner: 'WIDOW', rarity: 'rare', desc: 'OMEGA CLEAVE +35% DMG AND COSTS 4 LESS MAGICK PER RANK.' },
  { id: 43, key: 'rite-return', name: 'RITE OF RETURN', kind: 'passive', tag: 'PETAL', color: '#6fd0ff', owner: 'KIKU', rarity: 'rare', desc: 'KILLS RESTORE +5 MAGICK AND PARRIES +4 PER RANK.' },
  { id: 44, key: 'omega-ward', name: 'OMEGA WARD', kind: 'passive', tag: 'WARD', color: '#6fd0ff', owner: 'WIDOW', rarity: 'rare', desc: 'OMEGA CLEAVE GRANTS A 1-HIT WARD · 2.5S (+0.8S/RANK).' },
  { id: 45, key: 'tempo-step', name: 'TEMPO STEP', kind: 'passive', verb: 'DASH', tag: 'STEP', color: '#6fd0ff', owner: 'KIKU', rarity: 'rare', desc: 'DASH-STRIKE HITS SHAVE 0.8S (+0.4S/RANK) OFF ARTS AND RESTORE 2 MAGICK.' },
  { id: 46, key: 'flip-burst', name: 'FLIP BURST', kind: 'passive', verb: 'FORM', tag: 'FORM', color: '#6fd0ff', owner: 'MIRROR', rarity: 'rare', desc: 'FORM FLIP RELEASES A PETAL NOVA · 14 DMG (+6/RANK) · +8 BLOOM.' },
  { id: 47, key: 'parry-aegis', name: 'PARRY AEGIS', kind: 'passive', verb: 'PARRY', tag: 'WARD', color: '#6fd0ff', owner: 'MIRROR', rarity: 'rare', desc: 'PARRY GRANTS A 1-HIT WARD FOR 2.5S · RANK 2 ADDS +0.3S RIPOSTE.' },
];

export const RARITY_COL = { common: '#9db4cc', rare: '#5fa8ff', epic: '#c98bff', duo: '#ffd45e' };
export const OWNER_COL = { KIKU: '#7fe0b8', MIRROR: '#b4d3e6', WIDOW: '#f6c453' };

export const WEAPONS = [
  { id: 0, key: 'katana', name: 'KATANA', sub: 'THE KEEPER\'S BLADE', desc: 'BALANCED · 1.0× DMG · 1.0× REACH', detail: 'Steady damage, reach and poise. No weaknesses.' },
  { id: 1, key: 'fan', name: 'TESSEN FAN', sub: 'DANCING LIGHTS', desc: 'SWIFT · CHILL HITS · OMEGA 360 PETAL SPIN', detail: 'Move +12%, light hits chill non-bosses, light finisher restores a dash charge, Omega cleave spins a full 360 sweep.' },
  { id: 2, key: 'odachi', name: 'ODACHI', sub: 'MOON CLEAVER', desc: 'HEAVY · +20% DMG · OMEGA FIRES A CRESCENT WAVE', detail: 'Longer reach and harder hits, +50% heavy/cleave poise, each Omega cleave launches a piercing crescent wave.' },
];

export const MIRROR_UPGRADES = [
  { id: 'vit', name: 'PETAL VITALITY', desc: '+1 MAX PETAL PER RANK', max: 4, costs: [40, 80, 120, 160] },
  { id: 'parry', name: 'MIRROR EYE', desc: '+0.02s PARRY WINDOW PER RANK', max: 2, costs: [50, 90] },
  { id: 'hand', name: 'OPENING HAND', desc: 'START EACH RUN WITH A RANDOM ART', max: 1, costs: [90] },
  { id: 'castCd', name: 'CAST FOCUS', desc: '-15% CAST COOLDOWN PER RANK', max: 2, costs: [60, 100] },
  { id: 'revive', name: 'SECOND WIND', desc: 'ONCE PER RUN, RISE WITH 4 PETALS', max: 1, costs: [120] },
  // Round 19 horizontal unlocks: keepsakes (equipped at RELICS) and weapon aspects
  { id: 'relicFox', name: 'KEEPSAKE · FOX CHARM', desc: 'EQUIP AT RELICS · BEGIN RUNS WITH PETAL STORM', max: 1, costs: [70] },
  { id: 'relicLens', name: 'KEEPSAKE · MIRROR LENS', desc: 'EQUIP AT RELICS · BEGIN RUNS WITH MIRROR IMAGE', max: 1, costs: [80] },
  { id: 'relicBell', name: 'KEEPSAKE · BELL TOKEN', desc: 'EQUIP AT RELICS · BEGIN RUNS WITH GLASS BELL', max: 1, costs: [90] },
  { id: 'aspectKatana', name: 'ASPECT · SAKURA OATH', desc: 'KATANA · LIGHT FINISHER FIRES A PETAL BLADE WAVE', max: 1, costs: [100] },
  { id: 'aspectFan', name: 'ASPECT · TEMPEST VOW', desc: 'TESSEN · OMEGA COSTS 3 LESS · CHILL HITS +0.4S', max: 1, costs: [100] },
  { id: 'aspectOdachi', name: 'ASPECT · ONI VOW', desc: 'ODACHI · HEAVY/CLEAVE POISE +25% · WAVE +25% DMG', max: 1, costs: [100] },
];

export const EVENTS = [
  {
    id: 0, key: 'mirror_bargain', title: 'THE MIRROR BARGAIN', speaker: 'A VOICE IN THE GLASS',
    text: 'A reflection offers power for a piece of your name.',
    options: [
      { label: 'ACCEPT · POWER FOR A PETAL', desc: 'UPGRADE A RANDOM ART OR PASSIVE · LOSE 1 PETAL' },
      { label: 'REFUSE · KEEP YOUR NAME', desc: '+12 GILT' },
    ],
  },
  {
    id: 1, key: 'lantern_fox', title: 'THE LANTERN FOX', speaker: 'A WHITE FOX',
    text: 'A white fox guards a cracked lantern on the stair.',
    options: [
      { label: 'PRAY · MEND THE LANTERN', desc: 'HEAL TO FULL · +8 GILT' },
      { label: 'TAKE · CLAIM ITS CHARM', desc: 'GAIN A RANDOM PASSIVE BOON' },
    ],
  },
  {
    id: 2, key: 'moon_forge', title: 'THE MOON FORGE', speaker: 'A HAMMER IN THE DARK',
    text: 'A forge that burns moonlight offers one tempering.',
    options: [
      { label: 'TEMPER · ONE RANK', desc: 'UPGRADE A RANDOM OWNED BOON BY ONE RANK' },
      { label: 'QUENCH · TAKE THE GILT', desc: '+16 GILT' },
    ],
  },
  {
    id: 3, key: 'blood_forge', art: 'event_moon_forge', title: 'THE BLOOD FORGE', speaker: 'A RED-HOT ANVIL',
    text: 'It thirsts. Two petals for two tempers, and it will not ask twice.',
    options: [
      { label: 'PAY IN BLOOD · TWO RANKS', desc: 'UPGRADE 2 RANDOM OWNED BOONS · LOSE 2 PETALS' },
      { label: 'BANK THE COALS · STEP AWAY', desc: 'HEAL 2 PETALS · +8 GILT' },
    ],
  },
  {
    id: 4, key: 'lantern_riddle', art: 'event_lantern_fox', title: 'THE LANTERN RIDDLE', speaker: 'A PAIR OF GOLDEN EYES',
    text: 'A fox blocks the stair with a riddle and a lantern that knows your name.',
    options: [
      { label: 'ANSWER · THE MOON KNOWS', desc: 'HEAL 1 PETAL · +15 MOON' },
      { label: 'WALK PAST · PAY THE TOLL', desc: '+12 GILT' },
    ],
  },
  {
    id: 5, key: 'the_tailor', art: 'event_mirror_bargain', title: 'THE THREAD TAILOR', speaker: 'A NEEDLE IN THE GLASS',
    text: 'A tailor offers to sew a memory into your sleeves — for a price.',
    options: [
      { label: 'MEND · STRENGTHEN A MEMORY', desc: 'HEAL 2 PETALS · UPGRADE A RANDOM PASSIVE OR VERB' },
      { label: 'TRADE · A NEW PATTERN', desc: 'GAIN A RANDOM PASSIVE OR VERB BOON · LOSE 2 PETALS' },
    ],
  },
];

// Shared hub station table (host hotspots + render props read the same coords).
export const HUB_STATIONS = [
  { id: 'mirror', x: 126, y: 214, label: 'MIRROR', sub: 'SPEND MOON' },
  { id: 'arsenal', x: 238, y: 204, label: 'ARSENAL', sub: '' },
  { id: 'relics', x: 150, y: 284, label: 'RELICS', sub: 'KEEPSAKES' },
  { id: 'descent', x: 404, y: 194, label: 'DESCENT', sub: '' },
  { id: 'kiku', x: 518, y: 216, label: 'KIKU', sub: 'TALK' },
  { id: 'moonfall', x: 320, y: 248, label: 'MOONFALL', sub: '' },
];

export const GATES = [
  { id: 0, label: 'BOON', sub: 'CHOOSE A MEMORY', color: '#ffe08a', glyph: 'art' },
  { id: 1, label: 'REST', sub: '+3 PETALS · +8 MOON', color: '#7fe0b8', glyph: 'heal' },
  { id: 2, label: 'SHOP', sub: 'SPEND GILT · BUY RELICS', color: '#f6c453', glyph: 'shop' },
  { id: 3, label: 'MOON', sub: '+20 MOON · +2 PETALS', color: '#ffe9a8', glyph: 'moon' },
  { id: 4, label: 'EVENT', sub: 'A VOICE AT THE GATE', color: '#7fe0b8', glyph: 'event' },
  { id: 5, label: 'SPIRIT', sub: 'A RANDOM BOON RISES · +8 MOON', color: '#b4d3e6', glyph: 'spirit' },
  { id: 6, label: 'BOON', sub: 'PASSIVE MEMORY', color: '#b4d3e6', glyph: 'art' },
];

export const DIALOGUE = {
  cold_open: [
    { who: 'KIKU', mark: 'fox', text: "The moon's been stolen, keeper. Something wearing your face carried it down through the shrine." },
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

export const STYLE_RANKS = [
  { min: 0, name: 'D', word: 'DRAW', color: '#7ba3bf' },
  { min: 60, name: 'C', word: 'CLEAN', color: '#b4d3e6' },
  { min: 180, name: 'B', word: 'BRUTAL', color: '#7fe0b8' },
  { min: 360, name: 'A', word: 'ARTFUL', color: '#f6c453' },
  { min: 600, name: 'S', word: 'SAKURA', color: '#ffe3ea' },
];

export const TEXT_WORDS = {
  1: 'PARRY', 2: 'BREAK', 3: 'DODGE!', 4: 'SHIELD', 5: 'COUNTER', 6: 'STUNNED',
  7: 'MOONRISE', 8: 'GUARD UP', 9: 'ART', 10: 'IMMUNE', 11: 'CLEAR',
};

export const TUTORIAL_TIPS = [
  ['MOVE & STRIKE', 'WASD MOVE · J LIGHT CHAIN · K HEAVY · KEEP HOLDING FOR THE OMEGA CLEAVE (15 MAGICK) · HOLD SPACE TO SPRINT'],
  ['DEFEND & CAST', 'SPACE DASH THROUGH HITS · L PARRY GOLD · Q CAST · F FORM (SAKURA/INK) · 1-3 ARTS · BLOOM FULL = MOONRISE'],
  ['READ THE FIGHT', 'GOLD = PARRY · TEAL = DODGE OR CUT · RED HATCH = DODGE ONLY · KILLS AND ROOM CLEARS REFILL MAGICK'],
];
