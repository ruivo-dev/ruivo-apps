// Region 2: Bamboo Sea of Clouds (WS-4, KG-017; rebuilt as a 3.0 arena gauntlet).
//
// Five fights over two painted sets: the Grove (wind lanes split the court)
// and the Air Pool (a water ring around a dry island; the reflection is the
// bridge). The Ink Crane closes the region.
import { makeRoom } from '../schema.js';

const grove = {
  size: [24, 20],
  ground: '.',
  features: [
    { rect: [4, 4, 2, 12], ground: ',' },
    { rect: [18, 4, 2, 12], ground: ',' },
    { rect: [6, 6, 3, 7], ground: 'w' },
    { rect: [15, 6, 3, 7], ground: 'w' },
    { rect: [10, 8, 4, 4], ground: ',' },
  ],
  props: [
    { kind: 'bamboo', at: [3, 3] },
    { kind: 'bamboo', at: [20, 3] },
    { kind: 'bamboo', at: [3, 16] },
    { kind: 'bamboo', at: [20, 16] },
    { kind: 'lantern', at: [11, 4] },
    { kind: 'lantern', at: [12, 15] },
  ],
};

const pool = {
  size: [22, 22],
  ground: '.',
  features: [
    { rect: [6, 6, 10, 10], ground: '~' },
    { rect: [8, 8, 6, 6], ground: '.' },
    { rect: [2, 2, 2, 2], ground: ',' },
    { rect: [18, 18, 2, 2], ground: ',' },
  ],
  props: [
    { kind: 'koi', at: [7, 7] },
    { kind: 'koi', at: [14, 14] },
    { kind: 'koi', at: [12, 7] },
    { kind: 'bamboo', at: [3, 4] },
    { kind: 'bamboo', at: [18, 4] },
    { kind: 'lantern', at: [11, 3] },
  ],
};

function fight(spec) {
  return makeRoom({
    region: 'bamboo',
    music: 'bamboo_wind',
    ambient: ['wind-leaves', 'motes'],
    ...spec,
  });
}

const rooms = [
  fight({
    ...grove,
    id: 'bamboo_grove_1', name: 'Swaying Grove', kind: 'arena',
    checkpoint: { id: 'bamboo_grove_1', at: [12, 17], layer: 'living' },
    exits: { north: { to: 'bamboo_pool_2', at: [12, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'koiSpirit' }, { type: 'koiSpirit' }, { type: 'craneFledgling' }, { type: 'craneFledgling' }] },
        { spawns: [{ type: 'paperWisp' }, { type: 'koiSpirit' }, { type: 'koiSpirit' }, { type: 'craneFledgling' }, { type: 'craneFledgling' }] },
      ],
      reward: { petals: 24 },
    }],
    notes: 'Grove set. Two wind lanes; standing in one while fighting is the lesson.',
  }),

  fight({
    ...pool,
    id: 'bamboo_pool_2', name: 'Koi Air Pool', kind: 'arena',
    checkpoint: { id: 'bamboo_pool_2', at: [11, 19], layer: 'living' },
    exits: { north: { to: 'bamboo_grove_3', at: [11, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'paperWisp' }, { type: 'paperWisp' }, { type: 'koiSpirit' }, { type: 'koiSpirit' }] },
        { spawns: [{ type: 'craneFledgling' }, { type: 'craneFledgling' }, { type: 'koiSpirit' }, { type: 'paperWisp' }, { type: 'paperWisp' }] },
      ],
      reward: { petals: 28 },
    }],
    notes: 'Pool set. The water ring is solid in the living world; the reflection crosses it.',
  }),

  fight({
    ...grove,
    id: 'bamboo_grove_3', name: 'Reed Channel', kind: 'arena',
    checkpoint: { id: 'bamboo_grove_3', at: [12, 17], layer: 'living' },
    exits: { north: { to: 'bamboo_ascendant', at: [12, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'craneFledgling' }, { type: 'craneFledgling' }, { type: 'craneFledgling' }, { type: 'koiSpirit' }, { type: 'paperWisp' }] },
        { spawns: [{ type: 'paperWisp' }, { type: 'paperWisp' }, { type: 'koiSpirit' }, { type: 'koiSpirit' }, { type: 'craneFledgling', elite: true }] },
      ],
      reward: { petals: 32 },
    }],
    notes: 'Grove set, wind-heavy. The elite crane owns the final wave.',
  }),

  fight({
    ...pool,
    id: 'bamboo_ascendant', name: 'Crane Perch', kind: 'mini-boss',
    checkpoint: { id: 'bamboo_ascendant', at: [11, 19], layer: 'living' },
    exits: { north: { to: 'bamboo_ink_crane', at: [11, 0] } },
    miniBoss: 'koi_ascendant',
    encounters: [{
      id: 'ascendant', trigger: 'enter', lock: true, miniBoss: 'koi_ascendant',
      spawns: [], reward: { petals: 60 },
    }],
    notes: 'Pool set. The Koi Ascendant rides the updraft between the perches.',
  }),

  fight({
    ...grove,
    id: 'bamboo_ink_crane', name: 'Ink Sky', kind: 'boss',
    props: [
      { kind: 'scroll', at: [8, 3] },
      { kind: 'scroll', at: [17, 3] },
      { kind: 'inkpot', at: [4, 9] },
      { kind: 'inkpot', at: [21, 9] },
      { kind: 'lantern', at: [13, 3] },
      { kind: 'moon', at: [13, 1] },
    ],
    checkpoint: { id: 'bamboo_ink_crane', at: [12, 17], layer: 'living' },
    exits: { north: { to: 'bamboo_grove_1', at: [12, 0] } },
    boss: 'ink_crane',
    music: 'boss_crane',
    ambient: ['feathers', 'motes'],
    encounters: [{
      id: 'ink_crane', trigger: 'enter', lock: true, boss: 'ink_crane',
      spawns: [], reward: { petals: 140 },
    }],
    notes: 'Grove set, dressed as a scroll. The Ink Crane paints the arena as it fights.',
  }),
];

export const BAMBOO_REGION = {
  id: 'bamboo',
  name: 'Bamboo Sea of Clouds',
  order: 2,
  start: 'bamboo_grove_1',
  hub: 'shrine_hub',
  expectRooms: [5, 5],
  requirePath: ['bamboo_ink_crane'],
  boss: 'ink_crane',
  rooms,
};

export const BAMBOO_ROOMS = Object.fromEntries(rooms.map((r) => [r.id, r]));
