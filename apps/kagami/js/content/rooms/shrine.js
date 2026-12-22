// Region 1: Vermilion Shrine (WS-4, KG-016; rebuilt as a 3.0 arena gauntlet).
//
// Five fights over two painted sets: the Court (open pillar court) and the
// Hall (a chasm only the reflection bridges). No corridors, no secrets and no
// story gates: every room is a sealed arena with 2 waves and a checkpoint.
// The Bell Widow closes the region.
import { makeRoom } from '../schema.js';

// --- Shared layouts (the "arena set" reused with different wave mixes) ------

const court = {
  size: [24, 18],
  ground: '.',
  features: [
    { rect: [8, 5, 8, 8], ground: ',' },
    { rect: [4, 3, 2, 2], wall: 'wall' },
    { rect: [18, 3, 2, 2], wall: 'wall' },
    { rect: [4, 13, 2, 2], wall: 'wall' },
    { rect: [18, 13, 2, 2], wall: 'wall' },
  ],
  props: [
    { kind: 'torii', at: [12, 2] },
    { kind: 'lantern', at: [7, 7] },
    { kind: 'lantern', at: [16, 10] },
    { kind: 'sakura', at: [3, 9] },
    { kind: 'sakura', at: [20, 8] },
  ],
};

const hall = {
  size: [22, 18],
  ground: '.',
  features: [
    { rect: [6, 3, 2, 12], ground: ' ', layer: 'living' },
    { rect: [6, 3, 2, 12], ground: '=', layer: 'reflection' },
    { rect: [2, 2, 3, 1], ground: ',' },
    { rect: [17, 2, 3, 1], ground: ',' },
    { rect: [2, 15, 3, 1], ground: ',' },
    { rect: [17, 15, 3, 1], ground: ',' },
  ],
  props: [
    { kind: 'mirror', at: [17, 8] },
    { kind: 'lantern', at: [5, 4] },
    { kind: 'lantern', at: [15, 13] },
    { kind: 'moon', at: [11, 16] },
  ],
};

function fight(spec) {
  return makeRoom({
    region: 'shrine',
    music: 'shrine_path',
    ambient: ['petals', 'motes'],
    ...spec,
  });
}

// --- The five fights --------------------------------------------------------

const rooms = [
  fight({
    ...court,
    id: 'shrine_court_1', name: 'Vermilion Court', kind: 'arena',
    checkpoint: { id: 'shrine_court_1', at: [12, 15], layer: 'living' },
    exits: { north: { to: 'shrine_hall_2', at: [12, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'chochin' }, { type: 'chochin' }, { type: 'chochin' }, { type: 'kasa' }] },
        { spawns: [{ type: 'chochin' }, { type: 'chochin' }, { type: 'kasa' }, { type: 'kasa' }] },
      ],
      reward: { petals: 22 },
    }],
    notes: 'Court set. Wave 1 is a lantern ring; wave 2 adds the first bell.',
  }),

  fight({
    ...hall,
    id: 'shrine_hall_2', name: 'Mirror Hall', kind: 'arena',
    checkpoint: { id: 'shrine_hall_2', at: [11, 15], layer: 'living' },
    exits: { north: { to: 'shrine_court_3', at: [11, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'kasa' }, { type: 'chochin' }, { type: 'chochin' }, { type: 'chochin', layer: 'reflection' }] },
        { spawns: [{ type: 'kasa' }, { type: 'bellOni' }, { type: 'chochin' }, { type: 'chochin' }, { type: 'kasa', layer: 'reflection' }] },
      ],
      reward: { petals: 26 },
    }],
    notes: 'Hall set. The chasm splits the court; flip to cross while fighting.',
  }),

  fight({
    ...court,
    id: 'shrine_court_3', name: 'Sakura Court', kind: 'arena',
    checkpoint: { id: 'shrine_court_3', at: [12, 15], layer: 'living' },
    exits: { north: { to: 'shrine_warden', at: [12, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'kasa' }, { type: 'bellOni' }, { type: 'chochin' }, { type: 'chochin' }, { type: 'kasa' }] },
        { spawns: [{ type: 'chochin' }, { type: 'chochin' }, { type: 'kasa', elite: true }, { type: 'bellOni' }, { type: 'kasa' }] },
      ],
      reward: { petals: 30 },
    }],
    notes: 'Court set, denser mix. The last wave carries the region elite.',
  }),

  fight({
    ...hall,
    id: 'shrine_warden', name: 'Lantern Well', kind: 'mini-boss',
    checkpoint: { id: 'shrine_warden', at: [11, 15], layer: 'living' },
    exits: { north: { to: 'shrine_bell_widow', at: [11, 0] } },
    miniBoss: 'lantern_warden',
    encounters: [{
      id: 'warden', trigger: 'enter', lock: true, miniBoss: 'lantern_warden',
      spawns: [],
      reward: { petals: 60 },
    }],
    notes: 'Hall set. The Warden duels across the chasm edge.',
  }),

  fight({
    ...court,
    id: 'shrine_bell_widow', name: 'Bell Dais', kind: 'boss',
    props: [
      { kind: 'bell', at: [12, 6] },
      { kind: 'moon', at: [12, 2] },
      { kind: 'lantern', at: [7, 3] },
      { kind: 'lantern', at: [16, 3] },
      { kind: 'statue', at: [5, 9] },
      { kind: 'statue', at: [18, 9] },
    ],
    checkpoint: { id: 'shrine_bell_widow', at: [12, 15], layer: 'living' },
    exits: { north: { to: 'shrine_court_1', at: [12, 0] } },
    boss: 'bell_widow',
    music: 'boss_bell',
    ambient: ['bell-dust', 'petals'],
    encounters: [{
      id: 'bell_widow', trigger: 'enter', lock: true, boss: 'bell_widow',
      spawns: [], reward: { petals: 120 },
    }],
    notes: 'Court set, dressed for the Widow. The bell is both tell and hazard.',
  }),
];

export const SHRINE_REGION = {
  id: 'shrine',
  name: 'Vermilion Shrine',
  order: 1,
  start: 'shrine_court_1',
  hub: 'shrine_hub',
  expectRooms: [5, 5],
  requirePath: ['shrine_bell_widow'],
  boss: 'bell_widow',
  rooms,
};

export const SHRINE_ROOMS = Object.fromEntries(rooms.map((r) => [r.id, r]));
