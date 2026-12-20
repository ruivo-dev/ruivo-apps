// Region 2: Bamboo Sea of Clouds (WS-4, KG-017).
// Hazard language: wind lanes push in the living world and lift in the
// reflection; void gaps become bridges when you flip. One Utsushimi-only
// secret (the drifting isle) and the Ink Crane at the top of the climb.
import { makeRoom } from '../schema.js';

const rooms = [
  makeRoom({
    id: 'bamboo_landing', name: 'Bamboo Landing', region: 'bamboo', kind: 'dungeon',
    size: [24, 18], ground: '.',
    features: [
      { rect: [9, 3, 6, 10], ground: ',' },
      { rect: [2, 2, 1, 14], wall: 'wall' }, { rect: [21, 2, 1, 14], wall: 'wall' },
      { rect: [17, 5, 3, 4], ground: 'w' },
    ],
    props: [
      { kind: 'bamboo', at: [4, 4] }, { kind: 'bamboo', at: [19, 12] }, { kind: 'signpost', at: [12, 12] },
      { kind: 'lantern', at: [6, 10] }, { kind: 'lantern', at: [17, 3] }, { kind: 'koi', at: [18, 7] },
    ],
    exits: { south: { to: 'bell_widow_arena', at: [12, 17] }, north: { to: 'cloud_bridge', at: [12, 0] } },
    checkpoint: { id: 'bamboo_landing', at: [12, 15], layer: 'living' },
    encounters: [
      { id: 'bamboo_arrival', trigger: 'enter', spawns: [], dialogue: 'bamboo_arrival', reward: {} },
    ],
    music: 'bamboo_wind', ambient: ['motes', 'wind-leaves'],
    notes: 'First wind screen: a visible lane and a koi riding it, no enemies until the player has watched one push.',
  }),

  makeRoom({
    id: 'cloud_bridge', name: 'Cloud Bridge', region: 'bamboo', kind: 'mirror-puzzle',
    size: [28, 18], ground: '.',
    features: [
      { rect: [8, 2, 2, 14], ground: ' ', layer: 'living' },
      { rect: [8, 2, 2, 14], ground: '=', layer: 'reflection' },
      { rect: [18, 2, 2, 14], ground: ' ', layer: 'living' },
      { rect: [18, 2, 2, 14], ground: '=', layer: 'reflection' },
      { rect: [11, 4, 5, 10], ground: 'w' },
      { rect: [3, 2, 4, 2], ground: ',' }, { rect: [22, 14, 4, 2], ground: ',' },
    ],
    props: [
      { kind: 'bridge-rope', at: [9, 4] }, { kind: 'bridge-rope', at: [19, 4] },
      { kind: 'bamboo', at: [4, 8] }, { kind: 'bamboo', at: [24, 8] }, { kind: 'koi', at: [13, 8] },
    ],
    exits: { south: { to: 'bamboo_landing', at: [14, 17] }, north: { to: 'swaying_grove', at: [14, 0] } },
    encounters: [
      {
        id: 'cloud_bridge_crossing', trigger: 'enter', lock: false,
        spawns: [{ type: 'paperWisp', at: [5, 4] }, { type: 'koiSpirit', at: [15, 12], layer: 'reflection' }],
        reward: { petals: 14 },
      },
    ],
    music: 'bamboo_wind', ambient: ['wind-leaves', 'cloud-sea'],
    notes: 'Two void bands. In the living world the wind lane is the only way across; the reflection has bridges.',
  }),

  makeRoom({
    id: 'swaying_grove', name: 'Swaying Grove', region: 'bamboo', kind: 'dungeon',
    size: [24, 20], ground: '.',
    features: [
      { rect: [4, 4, 2, 12], ground: ',' }, { rect: [18, 4, 2, 12], ground: ',' },
      { rect: [6, 6, 3, 7], ground: 'w' }, { rect: [15, 6, 3, 7], ground: 'w' },
      { rect: [10, 8, 4, 4], ground: ',' },
    ],
    props: [
      { kind: 'bamboo', at: [3, 3] }, { kind: 'bamboo', at: [20, 3] }, { kind: 'bamboo', at: [3, 16] },
      { kind: 'bamboo', at: [20, 16] }, { kind: 'lantern', at: [11, 4] }, { kind: 'lantern', at: [12, 15] },
    ],
    exits: { south: { to: 'cloud_bridge', at: [12, 19] }, east: { to: 'koi_air_pool', at: [23, 10] } },
    encounters: [
      {
        id: 'grove_ambush', trigger: 'enter', lock: true,
        spawns: [{ type: 'koiSpirit', at: [8, 7] }, { type: 'craneFledgling', at: [16, 12] }, { type: 'paperWisp', at: [12, 10] }],
        reward: { petals: 20 },
      },
    ],
    music: 'bamboo_grove', ambient: ['wind-leaves', 'motes'],
    notes: 'Two wind lanes split the arena. Standing in one while fighting is the lesson.',
  }),

  makeRoom({
    id: 'koi_air_pool', name: 'Koi Air Pool', region: 'bamboo', kind: 'dungeon',
    size: [22, 22], ground: '.',
    features: [
      { rect: [7, 7, 8, 8], ground: '~' },
      { rect: [9, 9, 4, 4], ground: 'w' },
      { rect: [2, 2, 2, 2], ground: ',' }, { rect: [18, 18, 2, 2], ground: ',' },
    ],
    props: [
      { kind: 'koi', at: [8, 8] }, { kind: 'koi', at: [13, 13] }, { kind: 'koi', at: [11, 7] },
      { kind: 'bamboo', at: [3, 4] }, { kind: 'bamboo', at: [18, 4] }, { kind: 'lantern', at: [11, 3] },
    ],
    exits: { west: { to: 'swaying_grove', at: [0, 11] }, north: { to: 'reed_channel', at: [11, 0] } },
    encounters: [
      {
        id: 'air_pool_koi', trigger: 'enter', lock: true,
        spawns: [{ type: 'koiSpirit', at: [6, 12] }, { type: 'koiSpirit', at: [15, 8], layer: 'reflection' }, { type: 'paperWisp', at: [12, 16] }],
        reward: { petals: 18 },
      },
    ],
    music: 'bamboo_pool', ambient: ['motes', 'cloud-sea'],
    notes: 'The pool is solid water in the living world and a stair in the reflection: the flip is the bridge.',
  }),

  makeRoom({
    id: 'reed_channel', name: 'Reed Channel', region: 'bamboo', kind: 'dungeon',
    size: [26, 16], ground: '.',
    features: [
      { rect: [1, 2, 24, 3], ground: ' ', layer: 'living' },
      { rect: [1, 2, 24, 3], ground: '=', layer: 'reflection' },
      { rect: [1, 11, 24, 3], ground: ' ', layer: 'living' },
      { rect: [1, 11, 24, 3], ground: '=', layer: 'reflection' },
      { rect: [4, 6, 18, 4], ground: 'w' },
      { rect: [9, 6, 2, 4], ground: ',' }, { rect: [16, 6, 2, 4], ground: ',' },
    ],
    props: [
      { kind: 'grass', at: [5, 5] }, { kind: 'grass', at: [20, 10] }, { kind: 'bamboo', at: [2, 8] },
      { kind: 'bamboo', at: [23, 8] }, { kind: 'koi', at: [12, 5] },
    ],
    exits: { south: { to: 'koi_air_pool', at: [11, 15] }, east: { to: 'drifting_isle', at: [25, 8] } },
    encounters: [
      {
        id: 'reed_run', trigger: 'enter', lock: true,
        spawns: [{ type: 'craneFledgling', at: [7, 8] }, { type: 'craneFledgling', at: [18, 8] }, { type: 'paperWisp', at: [13, 7] }],
        reward: { petals: 22 },
      },
    ],
    music: 'bamboo_wind', ambient: ['wind-leaves'],
    notes: 'A thin walkable band between two cloud voids. The wind lane runs along it, not across it.',
  }),

  makeRoom({
    id: 'drifting_isle', name: 'Drifting Isle', region: 'bamboo', kind: 'secret',
    size: [20, 16], ground: '.',
    features: [
      { rect: [5, 3, 10, 10], ground: ' ', layer: 'living' },
      { rect: [5, 3, 10, 10], ground: ',', layer: 'reflection' },
      { rect: [8, 6, 4, 4], ground: 's', layer: 'reflection' },
      { rect: [6, 4, 8, 1], ground: 'w', layer: 'reflection' },
    ],
    props: [
      { kind: 'koi', at: [7, 6] }, { kind: 'koi', at: [12, 9] }, { kind: 'bamboo', at: [3, 3] },
      { kind: 'bamboo', at: [16, 3] }, { kind: 'lantern', at: [10, 2] }, { kind: 'statue', at: [10, 13] },
    ],
    exits: { west: { to: 'reed_channel', at: [0, 8] }, north: { to: 'crane_perch', at: [10, 0] } },
    secrets: [
      { id: 'bamboo_secret_isle', at: [10, 8], layer: 'reflection', requires: 'the island only exists in Utsushimi', reward: 'bamboo_secret_isle' },
    ],
    encounters: [
      { id: 'drifting_isle_arrival', trigger: 'enter', spawns: [], dialogue: 'drifting_isle', reward: {} },
    ],
    music: 'bamboo_secret', ambient: ['cloud-sea', 'motes'],
    notes: 'In the living world this is empty sky. The reflection grows an island with a charm at its centre.',
  }),

  makeRoom({
    id: 'crane_perch', name: 'Crane Perch', region: 'bamboo', kind: 'mini-boss',
    size: [22, 18], ground: '.',
    features: [
      { rect: [8, 3, 6, 8], ground: ',' },
      { rect: [4, 4, 2, 2], wall: 'wall' }, { rect: [16, 4, 2, 2], wall: 'wall' },
      { rect: [4, 12, 2, 2], wall: 'wall' }, { rect: [16, 12, 2, 2], wall: 'wall' },
      { rect: [5, 6, 2, 5], ground: 'w' }, { rect: [15, 6, 2, 5], ground: 'w' },
    ],
    props: [
      { kind: 'statue', at: [11, 5] }, { kind: 'bamboo', at: [2, 8] }, { kind: 'bamboo', at: [19, 8] },
      { kind: 'lantern', at: [5, 9] }, { kind: 'lantern', at: [16, 9] },
    ],
    exits: { south: { to: 'drifting_isle', at: [11, 17] }, north: { to: 'cloudfall_shrine', at: [11, 0] } },
    checkpoint: { id: 'crane_perch', at: [11, 15], layer: 'living' },
    miniBoss: 'koi_ascendant',
    encounters: [
      {
        id: 'koi_ascendant_fight', trigger: 'enter', lock: true, miniBoss: 'koi_ascendant',
        spawns: [{ type: 'koiSpirit', at: [11, 8], elite: true }, { type: 'craneFledgling', at: [6, 6] }, { type: 'craneFledgling', at: [16, 10] }],
        reward: { petals: 80 },
      },
    ],
    music: 'bamboo_arena', ambient: ['cloud-sea', 'feathers'],
    notes: 'The Koi Ascendant is an elite Sky Koi that rides the updraft between the four perches.',
  }),

  makeRoom({
    id: 'cloudfall_shrine', name: 'Cloudfall Shrine', region: 'bamboo', kind: 'checkpoint',
    size: [20, 16], ground: '.',
    features: [{ rect: [7, 4, 6, 7], ground: ',' }, { rect: [2, 7, 16, 2], ground: ',' }],
    props: [
      { kind: 'shrine', at: [10, 6] }, { kind: 'lantern', at: [7, 4] }, { kind: 'lantern', at: [13, 4] },
      { kind: 'statue', at: [4, 11] }, { kind: 'statue', at: [16, 11] }, { kind: 'bridge-rope', at: [10, 11] },
    ],
    exits: { south: { to: 'crane_perch', at: [10, 15] }, west: { to: 'shrine_hub', at: [0, 8] }, north: { to: 'ink_crane_approach', at: [10, 0] } },
    checkpoint: { id: 'cloudfall', at: [10, 13], layer: 'living' },
    music: 'shrine_calm', ambient: ['petals', 'cloud-sea'],
  }),

  makeRoom({
    id: 'ink_crane_approach', name: 'Ink Crane Approach', region: 'bamboo', kind: 'boss-approach',
    size: [20, 14], ground: '.',
    features: [
      { rect: [9, 2, 2, 11], ground: ',' },
      { rect: [2, 3, 3, 1], wall: 'wall' }, { rect: [15, 3, 3, 1], wall: 'wall' },
      { rect: [2, 10, 3, 1], wall: 'wall' }, { rect: [15, 10, 3, 1], wall: 'wall' },
    ],
    props: [
      { kind: 'scroll', at: [5, 6] }, { kind: 'scroll', at: [14, 6] }, { kind: 'inkpot', at: [10, 5] },
      { kind: 'lantern', at: [6, 11] }, { kind: 'lantern', at: [13, 11] },
    ],
    exits: { south: { to: 'cloudfall_shrine', at: [10, 13] }, north: { to: 'ink_crane_arena', at: [10, 0] } },
    checkpoint: { id: 'crane_gate', at: [10, 12], layer: 'living' },
    encounters: [
      { id: 'crane_dialogue', trigger: 'enter', spawns: [], dialogue: 'ink_crane_gate', reward: {} },
    ],
    music: 'boss_approach', ambient: ['motes', 'feathers'],
  }),

  makeRoom({
    id: 'ink_crane_arena', name: 'Ink Crane Arena', region: 'bamboo', kind: 'boss',
    size: [26, 20], ground: '.',
    features: [
      { rect: [3, 3, 20, 14], ground: ',' },
      { rect: [0, 0, 26, 2], ground: ' ' }, { rect: [0, 18, 26, 2], ground: ' ' },
      { rect: [0, 0, 2, 20], ground: ' ' }, { rect: [24, 0, 2, 20], ground: ' ' },
      // The scroll border must not swallow its own doors: a one-tile landing
      // inside each exit so leaving the arena is possible at all.
      { rect: [24, 10, 2, 1], ground: '.' }, { rect: [13, 18, 1, 1], ground: '.' },
      { rect: [5, 5, 3, 1], wall: 'wall' }, { rect: [18, 5, 3, 1], wall: 'wall' },
      { rect: [5, 14, 3, 1], wall: 'wall' }, { rect: [18, 14, 3, 1], wall: 'wall' },
      { rect: [10, 8, 6, 4], ground: 'w' },
      { rect: [25, 10, 1, 1], ground: '.' }, { rect: [13, 19, 1, 1], ground: '.' },
    ],
    props: [
      { kind: 'scroll', at: [8, 3] }, { kind: 'scroll', at: [17, 3] }, { kind: 'inkpot', at: [4, 9] },
      { kind: 'inkpot', at: [21, 9] }, { kind: 'lantern', at: [13, 3] }, { kind: 'moon', at: [13, 1] },
    ],
    exits: {
      south: { to: 'ink_crane_approach', at: [13, 19], gate: 'boss' },
      east: { to: 'ink_stair', at: [25, 10], requires: 'defeat:ink_crane' },
    },
    checkpoint: { id: 'crane_arena', at: [13, 17], layer: 'living' },
    boss: 'ink_crane',
    encounters: [
      { id: 'ink_crane_fight', trigger: 'enter', lock: true, boss: 'ink_crane', spawns: [], reward: { petals: 180 } },
    ],
    music: 'boss_crane', ambient: ['feathers', 'motes'],
    notes: 'A painting for a floor: the arena reads as a scroll, with a wind wash at its centre.',
  }),
];

export const BAMBOO_REGION = {
  id: 'bamboo',
  name: 'Bamboo Sea of Clouds',
  order: 2,
  start: 'bamboo_landing',
  hub: 'shrine_hub',
  external: ['bell_widow_arena', 'shrine_hub', 'ink_stair'],
  expectRooms: [8, 10],
  requirePath: ['drifting_isle', 'ink_crane_arena'],
  boss: 'ink_crane',
  rooms,
};

export const BAMBOO_ROOMS = Object.fromEntries(rooms.map((r) => [r.id, r]));
