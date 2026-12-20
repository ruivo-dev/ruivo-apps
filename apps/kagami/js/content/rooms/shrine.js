// Region 1: Vermilion Shrine (WS-4, KG-016).
// Ten rooms from the hub back to the hub: teaches move, light, parry, flip in
// that order, then opens into a mini-boss, two secrets and the Bell Widow.
import { makeRoom } from '../schema.js';

const rooms = [
  makeRoom({
    id: 'shrine_gate', name: 'Shrine Gate', region: 'shrine', kind: 'dungeon',
    size: [24, 16], ground: '.',
    features: [
      { rect: [10, 2, 4, 12], ground: ',' },
      { rect: [4, 4, 2, 1], ground: ',' },
      { rect: [18, 4, 2, 1], ground: ',' },
    ],
    props: [
      { kind: 'torii', at: [12, 4] }, { kind: 'lantern', at: [10, 8] }, { kind: 'lantern', at: [14, 8] },
      { kind: 'sakura', at: [5, 5] }, { kind: 'sakura', at: [19, 5] }, { kind: 'signpost', at: [12, 12] },
    ],
    exits: { south: { to: 'shrine_hub', at: [12, 15] }, north: { to: 'torii_path', at: [12, 0] } },
    checkpoint: { id: 'gate', at: [12, 13], layer: 'living' },
    tutorial: 'move',
    encounters: [
      { id: 'gate_arrival', trigger: 'enter', spawns: [], dialogue: 'prologue_missing_moon', reward: {} },
      // The first fight is in the first room after the intro: two lanterns
      // that were already waiting. No lock, so the road stays open.
      {
        id: 'gate_shadows', trigger: 'enter',
        spawns: [{ type: 'chochin', at: [7, 6] }, { type: 'chochin', at: [17, 7] }],
        reward: { petals: 8 },
      },
    ],
    music: 'shrine_calm', ambient: ['petals'],
    notes: 'No enemies. The first screen must show the path, the shrine behind and the moon above.',
  }),

  makeRoom({
    id: 'torii_path', name: 'Torii Path', region: 'shrine', kind: 'dungeon',
    size: [26, 16], ground: '.',
    features: [{ rect: [11, 1, 4, 14], ground: ',' }],
    props: [
      { kind: 'torii', at: [13, 3] }, { kind: 'torii', at: [13, 7] }, { kind: 'torii', at: [13, 11] },
      { kind: 'lantern', at: [6, 8] }, { kind: 'lantern', at: [20, 8] }, { kind: 'grass', at: [4, 3] }, { kind: 'grass', at: [22, 12] },
    ],
    exits: { south: { to: 'shrine_gate', at: [13, 15] }, east: { to: 'bell_pavilion', at: [25, 8] } },
    tutorial: 'light',
    encounters: [
      {
        id: 'torii_first_light', trigger: 'enter', lock: true, tutorial: 'light',
        spawns: [{ type: 'chochin', at: [8, 5] }, { type: 'chochin', at: [17, 10] }],
        reward: { petals: 12 },
      },
    ],
    music: 'shrine_path', ambient: ['petals', 'motes'],
  }),

  makeRoom({
    id: 'bell_pavilion', name: 'Bell Pavilion', region: 'shrine', kind: 'dungeon',
    size: [24, 18], ground: '.',
    features: [
      { rect: [10, 6, 4, 4], ground: ',' },
      { rect: [7, 5, 2, 2], wall: 'wall' }, { rect: [15, 5, 2, 2], wall: 'wall' },
      { rect: [7, 11, 2, 2], wall: 'wall' }, { rect: [15, 11, 2, 2], wall: 'wall' },
    ],
    props: [
      { kind: 'bell', at: [12, 7] }, { kind: 'lantern-post', at: [4, 6] }, { kind: 'lantern-post', at: [19, 6] },
      { kind: 'sakura', at: [3, 13] }, { kind: 'sakura', at: [20, 13] },
    ],
    exits: { west: { to: 'torii_path', at: [0, 14] }, north: { to: 'mirror_hall', at: [12, 0] } },
    checkpoint: { id: 'bell', at: [12, 14], layer: 'living' },
    tutorial: 'parry',
    encounters: [
      {
        id: 'bell_first_parry', trigger: 'enter', lock: true, tutorial: 'parry',
        spawns: [{ type: 'kasa', at: [12, 9] }, { type: 'chochin', at: [6, 8] }, { type: 'chochin', at: [18, 12] }],
        reward: { petals: 16 },
      },
    ],
    music: 'shrine_bell', ambient: ['bell-dust', 'petals'],
    notes: 'The bell is the metronome: its ring is the parry tell before every Kasa swing.',
  }),

  makeRoom({
    id: 'mirror_hall', name: 'Mirror Hall', region: 'shrine', kind: 'mirror-puzzle',
    size: [22, 18], ground: '.',
    features: [
      // A chasm in the living world, a bridge in the reflection.
      { rect: [10, 3, 2, 12], ground: ' ', layer: 'living' },
      { rect: [10, 3, 2, 12], ground: '=', layer: 'reflection' },
      { rect: [2, 2, 3, 1], ground: ',' }, { rect: [17, 2, 3, 1], ground: ',' },
    ],
    props: [
      { kind: 'mirror', at: [16, 8] }, { kind: 'empty-pedestal', at: [5, 8] },
      { kind: 'lantern', at: [8, 4] }, { kind: 'lantern', at: [13, 13] },
      { kind: 'moon', at: [11, 14] },
    ],
    exits: { south: { to: 'bell_pavilion', at: [11, 17] }, east: { to: 'sakura_gallery', at: [21, 9] } },
    tutorial: 'flip',
    encounters: [
      {
        id: 'mirror_first_flip', trigger: 'enter', lock: false, tutorial: 'flip',
        spawns: [{ type: 'chochin', at: [15, 6], layer: 'reflection' }, { type: 'kasa', at: [6, 13] }],
        reward: { petals: 14 },
      },
    ],
    music: 'mirror_hall', ambient: ['foxfire', 'motes'],
    notes: 'The only route east is through the chasm: flip to cross, flip back to fight.',
  }),

  makeRoom({
    id: 'sakura_gallery', name: 'Sakura Gallery', region: 'shrine', kind: 'dungeon',
    size: [26, 18], ground: '.',
    features: [
      { rect: [2, 2, 5, 1], wall: 'mirror' }, { rect: [2, 5, 5, 1], wall: 'mirror' },
      { rect: [2, 2, 1, 4], wall: 'mirror' }, { rect: [6, 2, 1, 4], wall: 'mirror' },
      { rect: [3, 3, 3, 2], ground: 's' },
      { rect: [11, 5, 2, 8], wall: 'wall' }, { rect: [17, 7, 2, 8], wall: 'wall' },
      { rect: [12, 12, 4, 1], ground: ',' },
    ],
    props: [
      { kind: 'sakura', at: [8, 4] }, { kind: 'sakura', at: [21, 4] }, { kind: 'sakura', at: [8, 13] },
      { kind: 'sakura', at: [21, 13] }, { kind: 'lantern', at: [14, 9] }, { kind: 'statue', at: [4, 11] },
    ],
    exits: { west: { to: 'mirror_hall', at: [0, 9] }, north: { to: 'lantern_well', at: [13, 0] } },
    encounters: [
      {
        id: 'gallery_ambush', trigger: 'enter', lock: true,
        spawns: [{ type: 'kasa', at: [8, 6] }, { type: 'chochin', at: [18, 5] }, { type: 'chochin', at: [20, 11] }],
        reward: { petals: 20 },
      },
    ],
    secrets: [
      { id: 'shrine_secret_gallery', at: [4, 4], layer: 'reflection', requires: 'walk through the mirror wall', reward: 'shrine_secret_gallery' },
    ],
    music: 'sakura_gallery', ambient: ['petals', 'motes'],
  }),

  makeRoom({
    id: 'lantern_well', name: 'Lantern Well', region: 'shrine', kind: 'mini-boss',
    size: [22, 20], ground: '.',
    features: [
      { rect: [8, 5, 6, 6], ground: '~' },
      { rect: [10, 7, 2, 2], ground: '.' },
      { rect: [4, 3, 1, 14], ground: ',' }, { rect: [17, 3, 1, 14], ground: ',' },
    ],
    props: [
      { kind: 'well', at: [11, 8] }, { kind: 'lantern', at: [5, 6] }, { kind: 'lantern', at: [16, 6] },
      { kind: 'lantern', at: [5, 14] }, { kind: 'lantern', at: [16, 14] }, { kind: 'sakura', at: [3, 17] }, { kind: 'sakura', at: [18, 17] },
    ],
    exits: { south: { to: 'sakura_gallery', at: [11, 19] }, north: { to: 'well_shrine', at: [11, 0] } },
    miniBoss: 'lantern_warden',
    encounters: [
      {
        id: 'lantern_warden_fight', trigger: 'enter', lock: true, miniBoss: 'lantern_warden',
        spawns: [{ type: 'kasa', at: [11, 12], elite: true }, { type: 'chochin', at: [6, 10] }, { type: 'chochin', at: [16, 10] }],
        reward: { petals: 80 },
      },
    ],
    music: 'lantern_well', ambient: ['lantern-drift', 'foxfire'],
    notes: 'The Warden is an elite Kasa duelling inside the well ring. The ring is the arena edge.',
  }),

  makeRoom({
    id: 'well_shrine', name: 'Well Shrine', region: 'shrine', kind: 'checkpoint',
    size: [20, 16], ground: '.',
    features: [{ rect: [8, 4, 4, 6], ground: ',' }, { rect: [2, 7, 16, 2], ground: ',' }],
    props: [
      { kind: 'shrine', at: [10, 6] }, { kind: 'lantern', at: [7, 4] }, { kind: 'lantern', at: [13, 4] },
      { kind: 'statue', at: [4, 11] }, { kind: 'statue', at: [16, 11] },
    ],
    exits: { south: { to: 'lantern_well', at: [10, 15] }, west: { to: 'shrine_hub', at: [0, 8] }, north: { to: 'bell_understage', at: [10, 0] } },
    checkpoint: { id: 'well', at: [10, 13], layer: 'living' },
    story: 'story_shard_in_bell',
    encounters: [
      { id: 'well_story', trigger: 'enter', spawns: [], dialogue: 'story_shard_in_bell', reward: {} },
    ],
    music: 'shrine_calm', ambient: ['petals'],
    notes: 'Shortcut shrine: west returns to the hub, so a death here is a short walk, never a lost run.',
  }),

  makeRoom({
    id: 'bell_understage', name: 'Bell Understage', region: 'shrine', kind: 'secret',
    size: [24, 18], ground: '.',
    features: [
      { rect: [19, 13, 3, 1], wall: 'wall' }, { rect: [19, 15, 3, 1], wall: 'wall' },
      { rect: [22, 14, 1, 1], wall: 'wall' }, { rect: [18, 14, 1, 1], wall: 'breakable' },
      { rect: [19, 14, 3, 1], ground: 's' },
      { rect: [4, 4, 6, 1], wall: 'wall' }, { rect: [4, 10, 6, 1], wall: 'wall' },
      { rect: [4, 4, 1, 7], wall: 'wall' }, { rect: [9, 4, 1, 7], wall: 'wall' },
    ],
    props: [
      { kind: 'bell', at: [15, 8] }, { kind: 'bell', at: [7, 7] }, { kind: 'lantern', at: [3, 14] },
      { kind: 'ward-paper', at: [12, 4] }, { kind: 'ward-paper', at: [12, 13] },
    ],
    exits: { south: { to: 'well_shrine', at: [12, 17] }, east: { to: 'bell_widow_approach', at: [23, 9] } },
    encounters: [
      {
        id: 'understage_ring', trigger: 'enter', lock: true,
        // The bell reliquary (the walled box at 4..9 x 4..10) is sealed in both
        // layers; the oni must spawn on the open floor or the exit can never unlock.
        spawns: [{ type: 'bellOni', at: [8, 12] }, { type: 'kasa', at: [15, 11] }, { type: 'chochin', at: [5, 13] }],
        reward: { petals: 24 },
      },
    ],
    secrets: [
      { id: 'shrine_secret_understage', at: [20, 14], layer: 'living', requires: 'break the cracked bell wall', reward: 'shrine_secret_understage' },
    ],
    music: 'understage', ambient: ['bell-dust', 'motes'],
  }),

  makeRoom({
    id: 'bell_widow_approach', name: 'Widow Approach', region: 'shrine', kind: 'boss-approach',
    size: [20, 14], ground: '.',
    features: [
      { rect: [9, 2, 2, 11], ground: ',' },
      { rect: [1, 3, 2, 1], wall: 'wall' }, { rect: [17, 3, 2, 1], wall: 'wall' },
      { rect: [1, 10, 2, 1], wall: 'wall' }, { rect: [17, 10, 2, 1], wall: 'wall' },
    ],
    props: [
      { kind: 'bell', at: [5, 6] }, { kind: 'bell', at: [14, 6] }, { kind: 'lantern', at: [10, 4] },
      { kind: 'ward-paper', at: [10, 9] }, { kind: 'statue', at: [5, 11] }, { kind: 'statue', at: [14, 11] },
    ],
    exits: { west: { to: 'bell_understage', at: [0, 7] }, north: { to: 'bell_widow_arena', at: [10, 0] } },
    checkpoint: { id: 'widow_gate', at: [10, 12], layer: 'living' },
    encounters: [
      { id: 'widow_dialogue', trigger: 'enter', spawns: [], dialogue: 'bell_widow_gate', reward: {} },
    ],
    music: 'boss_approach', ambient: ['bell-dust'],
    notes: 'No enemies. The corridor is a held breath: bells, a checkpoint, a door you can see through.',
  }),

  makeRoom({
    id: 'bell_widow_arena', name: 'Bell Widow Arena', region: 'shrine', kind: 'boss',
    size: [24, 18], ground: '.',
    features: [
      { rect: [10, 5, 4, 4], ground: ',' },
      { rect: [2, 2, 2, 2], wall: 'wall' }, { rect: [20, 2, 2, 2], wall: 'wall' },
      { rect: [2, 14, 2, 2], wall: 'wall' }, { rect: [20, 14, 2, 2], wall: 'wall' },
      { rect: [7, 12, 3, 1], wall: 'wall' }, { rect: [14, 12, 3, 1], wall: 'wall' },
    ],
    props: [
      { kind: 'bell', at: [12, 7] }, { kind: 'lantern', at: [7, 4] }, { kind: 'lantern', at: [16, 4] },
      { kind: 'statue', at: [5, 8] }, { kind: 'statue', at: [18, 8] }, { kind: 'moon', at: [12, 2] },
    ],
    exits: { south: { to: 'bell_widow_approach', at: [12, 17], gate: 'boss' }, north: { to: 'bamboo_landing', at: [12, 0], requires: 'defeat:bell_widow' } },
    checkpoint: { id: 'widow_arena', at: [12, 15], layer: 'living' },
    boss: 'bell_widow',
    encounters: [
      { id: 'bell_widow_fight', trigger: 'enter', lock: true, boss: 'bell_widow', spawns: [], reward: { petals: 150 } },
    ],
    music: 'boss_bell', ambient: ['bell-dust', 'petals'],
    notes: 'Wide arena with four corner pillars and a central dais. The bell is both tell and hazard.',
  }),
];

export const SHRINE_REGION = {
  id: 'shrine',
  name: 'Vermilion Shrine',
  order: 1,
  start: 'shrine_gate',
  hub: 'shrine_hub',
  external: ['shrine_hub', 'bamboo_landing'],
  expectRooms: [8, 10],
  requirePath: ['bell_widow_arena'],
  boss: 'bell_widow',
  rooms,
};

export const SHRINE_ROOMS = Object.fromEntries(rooms.map((r) => [r.id, r]));
