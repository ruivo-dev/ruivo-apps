// Region 3: Inkwell Depths (WS-4, KG-017).
// Hazard language: ink water burns in the living world and slows in the
// reflection; paper wards seal the living world unless the Ward talisman is
// rung. Rooms are unfinished drawings that the reflection completes.
import { makeRoom } from '../schema.js';

const rooms = [
  makeRoom({
    id: 'ink_stair', name: 'Ink Stair', region: 'inkwell', kind: 'dungeon',
    size: [22, 18], ground: '.',
    features: [
      { rect: [8, 3, 6, 10], ground: ',' },
      { rect: [2, 2, 1, 14], ground: 'i' }, { rect: [19, 2, 1, 14], ground: 'i' },
      { rect: [4, 12, 3, 2], ground: 'i' }, { rect: [15, 4, 3, 2], ground: 'i' },
    ],
    props: [
      { kind: 'inkpot', at: [11, 4] }, { kind: 'scroll', at: [5, 5] }, { kind: 'scroll', at: [16, 12] },
      { kind: 'lantern', at: [10, 12] }, { kind: 'statue', at: [11, 14] },
    ],
    exits: { west: { to: 'ink_crane_arena', at: [0, 9] }, north: { to: 'brush_gallery', at: [11, 0] } },
    checkpoint: { id: 'ink_stair', at: [11, 15], layer: 'living' },
    encounters: [
      { id: 'ink_arrival', trigger: 'enter', spawns: [], dialogue: 'inkwell_arrival', reward: {} },
    ],
    music: 'ink_depths', ambient: ['ink-drip', 'motes'],
    notes: 'Arrival: ink channels on both flanks and a dry centre path. The first ink burn is optional.',
  }),

  makeRoom({
    id: 'brush_gallery', name: 'Brush Gallery', region: 'inkwell', kind: 'dungeon',
    size: [26, 18], ground: '.',
    features: [
      { rect: [4, 2, 1, 14], wall: 'wall' }, { rect: [12, 2, 1, 14], wall: 'wall' }, { rect: [20, 2, 1, 14], wall: 'wall' },
      { rect: [5, 5, 6, 2], ground: ',' }, { rect: [13, 10, 6, 2], ground: ',' },
      { rect: [6, 11, 5, 2], ground: 'p' }, { rect: [14, 5, 5, 2], ground: 'p' },
    ],
    props: [
      { kind: 'scroll', at: [7, 3] }, { kind: 'scroll', at: [15, 3] }, { kind: 'scroll', at: [23, 3] },
      { kind: 'inkpot', at: [8, 8] }, { kind: 'inkpot', at: [17, 8] }, { kind: 'lantern', at: [2, 8] },
    ],
    exits: { south: { to: 'ink_stair', at: [13, 17] }, east: { to: 'sumi_well', at: [25, 9] } },
    encounters: [
      {
        id: 'gallery_wards', trigger: 'enter', lock: true,
        spawns: [{ type: 'paperWisp', at: [8, 6] }, { type: 'paperWisp', at: [18, 11] }, { type: 'sumiNezumi', at: [16, 6] }],
        reward: { petals: 20 },
      },
    ],
    music: 'ink_gallery', ambient: ['ink-drip', 'paper-rustle'],
    notes: 'Three pillars make lanes. Paper-ward floor seals the living world; the reflection ignores them.',
  }),

  makeRoom({
    id: 'sumi_well', name: 'Sumi Well', region: 'inkwell', kind: 'dungeon',
    size: [24, 20], ground: '.',
    features: [
      { rect: [7, 6, 10, 8], ground: 'i' },
      { rect: [11, 9, 2, 2], ground: '.' },
      { rect: [3, 3, 3, 3], ground: ',' }, { rect: [18, 14, 3, 3], ground: ',' },
      { rect: [9, 15, 6, 1], ground: 'i' },
    ],
    props: [
      { kind: 'well', at: [11, 9] }, { kind: 'inkpot', at: [8, 14] }, { kind: 'inkpot', at: [15, 7] },
      { kind: 'scroll', at: [3, 15] }, { kind: 'lantern', at: [20, 4] },
    ],
    exits: { west: { to: 'brush_gallery', at: [0, 10] }, north: { to: 'unfinished_room', at: [12, 0] } },
    encounters: [
      {
        id: 'sumi_well_ambush', trigger: 'enter', lock: true,
        spawns: [{ type: 'inkBlot', at: [6, 12] }, { type: 'sumiNezumi', at: [17, 8] }, { type: 'sumiNezumi', at: [16, 14] }],
        reward: { petals: 22 },
      },
    ],
    music: 'ink_depths', ambient: ['ink-drip'],
    notes: 'A ring of ink around an island. Crossing it costs HP in the living world and speed in the reflection.',
  }),

  makeRoom({
    id: 'unfinished_room', name: 'Unfinished Room', region: 'inkwell', kind: 'mirror-puzzle',
    size: [22, 18], ground: '.',
    features: [
      { rect: [4, 4, 3, 10], ground: ' ', layer: 'living' },
      { rect: [4, 4, 3, 10], ground: '=', layer: 'reflection' },
      { rect: [16, 2, 5, 1], wall: 'mirror' }, { rect: [16, 6, 5, 1], wall: 'mirror' },
      { rect: [16, 2, 1, 5], wall: 'mirror' }, { rect: [20, 2, 1, 5], wall: 'mirror' },
      { rect: [17, 3, 3, 3], ground: 's' },
    ],
    props: [
      { kind: 'scroll', at: [8, 3] }, { kind: 'scroll', at: [12, 15] }, { kind: 'inkpot', at: [2, 8] },
      { kind: 'empty-pedestal', at: [11, 8] }, { kind: 'lantern', at: [18, 12] },
    ],
    exits: { south: { to: 'sumi_well', at: [11, 17] }, east: { to: 'paper_ward_hall', at: [21, 9] } },
    encounters: [
      {
        id: 'unfinished_keepers', trigger: 'enter', lock: false,
        spawns: [{ type: 'wardKeeper', at: [9, 6] }, { type: 'paperWisp', at: [13, 12], layer: 'reflection' }],
        reward: { petals: 18 },
      },
    ],
    secrets: [
      { id: 'ink_secret_outline', at: [18, 4], layer: 'reflection', requires: 'step through the sketch lines', reward: 'ink_secret_outline' },
    ],
    music: 'ink_gallery', ambient: ['motes', 'ink-drip'],
    notes: 'The living world is a sketch with holes; the reflection is the finished drawing and the secret.',
  }),

  makeRoom({
    id: 'paper_ward_hall', name: 'Paper Ward Hall', region: 'inkwell', kind: 'dungeon',
    size: [26, 18], ground: '.',
    features: [
      { rect: [8, 4, 1, 9], wall: 'ward' }, { rect: [16, 4, 1, 9], wall: 'ward' },
      { rect: [6, 6, 2, 3], ground: 'p' }, { rect: [17, 9, 2, 3], ground: 'p' },
      { rect: [11, 2, 4, 3], ground: ',' }, { rect: [11, 13, 4, 3], ground: ',' },
      { rect: [4, 2, 1, 14], ground: 'i' }, { rect: [21, 2, 1, 14], ground: 'i' },
    ],
    props: [
      { kind: 'ward-paper', at: [8, 8] }, { kind: 'ward-paper', at: [16, 8] }, { kind: 'ward-paper', at: [12, 4] },
      { kind: 'scroll', at: [3, 4] }, { kind: 'scroll', at: [22, 4] }, { kind: 'bell', at: [12, 14] },
    ],
    exits: { west: { to: 'unfinished_room', at: [0, 9] }, north: { to: 'drowning_stair', at: [13, 0] } },
    encounters: [
      {
        id: 'ward_hall_seal', trigger: 'enter', lock: true,
        spawns: [{ type: 'wardKeeper', at: [12, 7] }, { type: 'paperWisp', at: [6, 11] }, { type: 'paperWisp', at: [19, 5] }],
        reward: { petals: 24 },
      },
    ],
    music: 'ink_gallery', ambient: ['paper-rustle', 'ink-drip'],
    notes: 'Ward walls block the living world. Ring the Ward talisman or cross in the reflection.',
  }),

  makeRoom({
    id: 'drowning_stair', name: 'Drowning Stair', region: 'inkwell', kind: 'dungeon',
    size: [22, 18], ground: '.',
    features: [
      { rect: [3, 5, 16, 2], ground: 'i' }, { rect: [3, 11, 16, 2], ground: 'i' },
      { rect: [8, 5, 3, 2], ground: '.' }, { rect: [13, 11, 3, 2], ground: '.' },
      { rect: [2, 8, 3, 2], ground: ',' }, { rect: [17, 8, 3, 2], ground: ',' },
    ],
    props: [
      { kind: 'statue', at: [10, 8] }, { kind: 'lantern', at: [4, 3] }, { kind: 'lantern', at: [17, 3] },
      { kind: 'inkpot', at: [4, 15] }, { kind: 'scroll', at: [17, 15] },
    ],
    exits: { south: { to: 'paper_ward_hall', at: [11, 17] }, east: { to: 'ink_mirror', at: [21, 9] } },
    encounters: [
      {
        id: 'drowning_run', trigger: 'enter', lock: true,
        spawns: [{ type: 'sumiNezumi', at: [6, 9] }, { type: 'sumiNezumi', at: [15, 9] }, { type: 'inkBlot', at: [11, 13] }],
        reward: { petals: 22 },
      },
    ],
    music: 'ink_depths', ambient: ['ink-drip', 'motes'],
    notes: 'Ink channels with dry landings. The safe path is the one the brush left unfinished.',
  }),

  makeRoom({
    id: 'ink_mirror', name: 'Ink Mirror', region: 'inkwell', kind: 'mini-boss',
    size: [20, 18], ground: '.',
    features: [
      { rect: [7, 4, 6, 6], ground: 'i' },
      { rect: [9, 6, 2, 2], ground: '.' },
      { rect: [3, 3, 1, 10], wall: 'mirror' }, { rect: [16, 3, 1, 10], wall: 'mirror' },
      { rect: [5, 13, 10, 2], ground: ',' },
    ],
    props: [
      { kind: 'mirror', at: [10, 7] }, { kind: 'inkpot', at: [4, 12] }, { kind: 'inkpot', at: [15, 12] },
      { kind: 'lantern', at: [3, 6] }, { kind: 'lantern', at: [16, 6] },
    ],
    exits: { west: { to: 'drowning_stair', at: [0, 9] }, north: { to: 'deep_shrine', at: [10, 0] } },
    checkpoint: { id: 'ink_mirror', at: [10, 15], layer: 'living' },
    miniBoss: 'blot_self',
    encounters: [
      {
        id: 'blot_self_fight', trigger: 'enter', lock: true, miniBoss: 'blot_self',
        spawns: [{ type: 'inkBlot', at: [10, 9], elite: true }, { type: 'paperWisp', at: [5, 5] }, { type: 'paperWisp', at: [15, 5] }],
        reward: { petals: 80 },
      },
    ],
    music: 'ink_arena', ambient: ['ink-drip', 'motes'],
    notes: 'The Blot Self is an elite Ink Blot fought around a black pool that mirrors the arena.',
  }),

  makeRoom({
    id: 'deep_shrine', name: 'Deep Shrine', region: 'inkwell', kind: 'checkpoint',
    size: [20, 16], ground: '.',
    features: [{ rect: [7, 4, 6, 7], ground: ',' }, { rect: [2, 7, 16, 2], ground: ',' }],
    props: [
      { kind: 'shrine', at: [10, 6] }, { kind: 'lantern', at: [7, 4] }, { kind: 'lantern', at: [13, 4] },
      { kind: 'statue', at: [4, 11] }, { kind: 'statue', at: [16, 11] }, { kind: 'mirror', at: [10, 11] },
    ],
    exits: { south: { to: 'ink_mirror', at: [10, 15] }, west: { to: 'shrine_hub', at: [0, 8] }, north: { to: 'mirror_thief_approach', at: [10, 0] } },
    checkpoint: { id: 'deep', at: [10, 13], layer: 'living' },
    story: 'story_thief_first',
    encounters: [
      { id: 'deep_shrine_beat', trigger: 'enter', spawns: [], dialogue: 'story_thief_first', reward: {} },
    ],
    music: 'shrine_calm', ambient: ['motes'],
  }),

  makeRoom({
    id: 'mirror_thief_approach', name: 'Thief Approach', region: 'inkwell', kind: 'boss-approach',
    size: [20, 14], ground: '.',
    features: [
      { rect: [9, 2, 2, 11], ground: ',' },
      { rect: [2, 2, 3, 1], wall: 'mirror' }, { rect: [15, 2, 3, 1], wall: 'mirror' },
      { rect: [2, 11, 3, 1], wall: 'mirror' }, { rect: [15, 11, 3, 1], wall: 'mirror' },
      { rect: [6, 5, 8, 4], ground: ' ' },
      { rect: [6, 5, 8, 4], ground: '=', layer: 'reflection' },
    ],
    props: [
      { kind: 'moon', at: [10, 4] }, { kind: 'mirror', at: [4, 7] }, { kind: 'mirror', at: [16, 7] },
      { kind: 'ward-paper', at: [10, 9] }, { kind: 'lantern', at: [6, 12] }, { kind: 'lantern', at: [14, 12] },
    ],
    exits: { south: { to: 'deep_shrine', at: [10, 13] }, north: { to: 'mirror_thief_arena', at: [10, 0] } },
    checkpoint: { id: 'thief_gate', at: [10, 12], layer: 'living' },
    encounters: [
      { id: 'thief_dialogue', trigger: 'enter', spawns: [], dialogue: 'mirror_thief_gate', reward: {} },
    ],
    music: 'boss_approach', ambient: ['foxfire', 'motes'],
    notes: 'A hall of mirrors over a chasm only the reflection bridges. The Thief speaks before the fight.',
  }),

  makeRoom({
    id: 'mirror_thief_arena', name: 'Mirror Thief Arena', region: 'inkwell', kind: 'boss',
    size: [24, 20], ground: '.',
    features: [
      { rect: [5, 3, 14, 13], ground: ',' },
      { rect: [3, 3, 1, 13], wall: 'mirror' }, { rect: [20, 3, 1, 13], wall: 'mirror' },
      { rect: [10, 0, 4, 20], ground: '=', layer: 'reflection' },
      { rect: [10, 0, 4, 20], ground: ' ', layer: 'living' },
      { rect: [12, 0, 1, 1], ground: '.' }, { rect: [12, 19, 1, 1], ground: '.' },
      { rect: [2, 8, 2, 4], wall: 'wall' }, { rect: [20, 8, 2, 4], wall: 'wall' },
    ],
    props: [
      { kind: 'mirror', at: [12, 6] }, { kind: 'mirror', at: [6, 10] }, { kind: 'mirror', at: [17, 10] },
      { kind: 'moon', at: [12, 3] }, { kind: 'lantern', at: [4, 6] }, { kind: 'lantern', at: [19, 6] },
    ],
    exits: {
      south: { to: 'mirror_thief_approach', at: [12, 19], gate: 'boss' },
      north: { to: 'sanctum_steps', at: [12, 0], requires: 'defeat:mirror_thief' },
    },
    checkpoint: { id: 'thief_arena', at: [8, 16], layer: 'living' },
    boss: 'mirror_thief',
    encounters: [
      { id: 'mirror_thief_fight', trigger: 'enter', lock: true, boss: 'mirror_thief', spawns: [], reward: { petals: 220 } },
    ],
    music: 'boss_thief', ambient: ['foxfire', 'glass-dust'],
    notes: 'Symmetrical arena with a central seam: the living world has a chasm, the reflection a walkway.',
  }),
];

export const INKWELL_REGION = {
  id: 'inkwell',
  name: 'Inkwell Depths',
  order: 3,
  start: 'ink_stair',
  hub: 'shrine_hub',
  external: ['ink_crane_arena', 'shrine_hub', 'sanctum_steps'],
  expectRooms: [8, 10],
  requirePath: ['mirror_thief_arena'],
  boss: 'mirror_thief',
  rooms,
};

export const INKWELL_ROOMS = Object.fromEntries(rooms.map((r) => [r.id, r]));
