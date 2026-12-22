// Region 3: Inkwell Depths (WS-4, KG-017; rebuilt as a 3.0 arena gauntlet).
//
// Five fights over two painted sets: the Gallery (brush pillars and paper
// wards) and the Well (a ring of ink around a dry island). The Mirror Thief
// closes the region, and the Thief conversation plays before her.
import { makeRoom } from '../schema.js';

const gallery = {
  size: [26, 18],
  ground: '.',
  features: [
    { rect: [4, 2, 1, 14], wall: 'wall' },
    { rect: [12, 2, 1, 14], wall: 'wall' },
    { rect: [20, 2, 1, 14], wall: 'wall' },
    { rect: [5, 5, 6, 2], ground: ',' },
    { rect: [13, 10, 6, 2], ground: ',' },
    { rect: [6, 11, 5, 2], ground: 'p' },
    { rect: [14, 5, 5, 2], ground: 'p' },
  ],
  props: [
    { kind: 'scroll', at: [7, 3] },
    { kind: 'scroll', at: [15, 3] },
    { kind: 'scroll', at: [23, 3] },
    { kind: 'inkpot', at: [8, 8] },
    { kind: 'inkpot', at: [17, 8] },
    { kind: 'lantern', at: [2, 8] },
  ],
};

const well = {
  size: [24, 20],
  ground: '.',
  features: [
    { rect: [7, 6, 10, 8], ground: 'i' },
    { rect: [11, 9, 2, 2], ground: '.' },
    { rect: [3, 3, 3, 3], ground: ',' },
    { rect: [18, 14, 3, 3], ground: ',' },
    { rect: [9, 15, 6, 1], ground: 'i' },
  ],
  props: [
    { kind: 'well', at: [11, 9] },
    { kind: 'inkpot', at: [8, 14] },
    { kind: 'inkpot', at: [15, 7] },
    { kind: 'scroll', at: [3, 15] },
    { kind: 'lantern', at: [20, 4] },
  ],
};

function fight(spec) {
  return makeRoom({
    region: 'inkwell',
    music: 'ink_depths',
    ambient: ['ink-drip', 'motes'],
    ...spec,
  });
}

const rooms = [
  fight({
    ...gallery,
    id: 'ink_gallery_1', name: 'Brush Gallery', kind: 'arena',
    checkpoint: { id: 'ink_gallery_1', at: [13, 16], layer: 'living' },
    exits: { north: { to: 'ink_well_2', at: [13, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'sumiNezumi' }, { type: 'sumiNezumi' }, { type: 'paperWisp' }, { type: 'paperWisp' }] },
        { spawns: [{ type: 'wardKeeper' }, { type: 'sumiNezumi' }, { type: 'sumiNezumi' }, { type: 'inkBlot' }] },
      ],
      reward: { petals: 26 },
    }],
    notes: 'Gallery set. Three pillars make lanes; paper wards seal the living world.',
  }),

  fight({
    ...well,
    id: 'ink_well_2', name: 'Sumi Well', kind: 'arena',
    checkpoint: { id: 'ink_well_2', at: [12, 18], layer: 'living' },
    exits: { north: { to: 'ink_gallery_3', at: [12, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'inkBlot' }, { type: 'inkBlot' }, { type: 'sumiNezumi' }, { type: 'sumiNezumi' }] },
        { spawns: [{ type: 'paperWisp' }, { type: 'paperWisp' }, { type: 'wardKeeper' }, { type: 'inkBlot' }] },
      ],
      reward: { petals: 30 },
    }],
    notes: 'Well set. Crossing the ink costs HP living and speed in the reflection.',
  }),

  fight({
    ...gallery,
    id: 'ink_gallery_3', name: 'Paper Ward Hall', kind: 'arena',
    checkpoint: { id: 'ink_gallery_3', at: [13, 16], layer: 'living' },
    exits: { north: { to: 'ink_blot_self', at: [13, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'paperWisp' }, { type: 'paperWisp' }, { type: 'paperWisp' }, { type: 'sumiNezumi' }] },
        { spawns: [{ type: 'wardKeeper' }, { type: 'wardKeeper' }, { type: 'inkBlot' }, { type: 'sumiNezumi', elite: true }] },
      ],
      reward: { petals: 34 },
    }],
    notes: 'Gallery set, ward-heavy. Two keepers must be broken, not outrun.',
  }),

  fight({
    ...well,
    id: 'ink_blot_self', name: 'Ink Mirror', kind: 'mini-boss',
    checkpoint: { id: 'ink_blot_self', at: [12, 18], layer: 'living' },
    exits: { north: { to: 'ink_mirror_thief', at: [12, 0] } },
    miniBoss: 'blot_self',
    encounters: [{
      id: 'blot_self', trigger: 'enter', lock: true, miniBoss: 'blot_self',
      spawns: [], reward: { petals: 60 },
    }],
    notes: 'Well set. The Blot Self is an elite Ink Blot around a black pool.',
  }),

  fight({
    ...well,
    id: 'ink_mirror_thief', name: 'Mirror Seal', kind: 'boss',
    props: [
      { kind: 'mirror', at: [12, 6] },
      { kind: 'mirror', at: [6, 10] },
      { kind: 'mirror', at: [17, 10] },
      { kind: 'moon', at: [12, 3] },
      { kind: 'lantern', at: [4, 6] },
      { kind: 'lantern', at: [19, 6] },
    ],
    checkpoint: { id: 'ink_mirror_thief', at: [12, 18], layer: 'living' },
    exits: { north: { to: 'ink_gallery_1', at: [12, 0] } },
    boss: 'mirror_thief',
    music: 'boss_thief',
    ambient: ['foxfire', 'glass-dust'],
    encounters: [{
      id: 'mirror_thief', trigger: 'enter', lock: true, boss: 'mirror_thief',
      spawns: [], reward: { petals: 160 },
    }],
    notes: 'Well set, dressed in mirrors. The Thief conversation plays on entry.',
  }),
];

export const INKWELL_REGION = {
  id: 'inkwell',
  name: 'Inkwell Depths',
  order: 3,
  start: 'ink_gallery_1',
  hub: 'shrine_hub',
  expectRooms: [5, 5],
  requirePath: ['ink_mirror_thief'],
  boss: 'mirror_thief',
  rooms,
};

export const INKWELL_ROOMS = Object.fromEntries(rooms.map((r) => [r.id, r]));
