// Region 4: Moonmirror Sanctum (WS-4, KG-020 support; rebuilt as a 3.0
// arena gauntlet). Five fights over two painted sets: the Screens (folding
// screen maze) and the Seam (a chasm only the reflection bridges). The Paper
// Moon closes the gauntlet.
import { makeRoom } from '../schema.js';

const screens = {
  size: [24, 20],
  ground: '.',
  features: [
    { rect: [4, 3, 1, 14], wall: 'screen' },
    { rect: [9, 3, 1, 9], wall: 'screen' },
    { rect: [14, 8, 1, 9], wall: 'screen' },
    { rect: [19, 3, 1, 14], wall: 'screen' },
    { rect: [5, 6, 4, 1], wall: 'screen' },
    { rect: [15, 13, 4, 1], wall: 'screen' },
    { rect: [10, 14, 4, 3], ground: ',' },
  ],
  props: [
    { kind: 'folding-screen', at: [4, 8] },
    { kind: 'folding-screen', at: [9, 7] },
    { kind: 'folding-screen', at: [14, 12] },
    { kind: 'folding-screen', at: [19, 8] },
    { kind: 'lantern', at: [12, 4] },
    { kind: 'mirror', at: [12, 10] },
  ],
};

const seam = {
  size: [20, 18],
  ground: '.',
  features: [
    { rect: [5, 2, 10, 1], wall: 'mirror' },
    { rect: [5, 15, 10, 1], wall: 'mirror' },
    { rect: [2, 6, 1, 6], wall: 'mirror' },
    { rect: [17, 6, 1, 6], wall: 'mirror' },
    { rect: [6, 5, 8, 8], ground: ',' },
    { rect: [8, 5, 2, 8], ground: '=', layer: 'reflection' },
    { rect: [8, 5, 2, 8], ground: ' ', layer: 'living' },
  ],
  props: [
    { kind: 'mirror', at: [6, 8] },
    { kind: 'mirror', at: [13, 8] },
    { kind: 'moon', at: [10, 12] },
    { kind: 'lantern', at: [4, 4] },
    { kind: 'lantern', at: [15, 4] },
  ],
};

function fight(spec) {
  return makeRoom({
    region: 'sanctum',
    music: 'sanctum',
    ambient: ['glass-dust', 'motes'],
    ...spec,
  });
}

const rooms = [
  fight({
    ...screens,
    id: 'sanctum_screens_1', name: 'Folded Hall', kind: 'arena',
    checkpoint: { id: 'sanctum_screens_1', at: [12, 18], layer: 'living' },
    exits: { north: { to: 'sanctum_seam_2', at: [12, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'mirrorMoth' }, { type: 'mirrorMoth' }, { type: 'paperWisp' }, { type: 'paperWisp' }] },
        { spawns: [{ type: 'inkBlot' }, { type: 'mirrorMoth' }, { type: 'mirrorMoth' }, { type: 'paperWisp' }] },
      ],
      reward: { petals: 30 },
    }],
    notes: 'Screens set. The maze reads from above; fights happen in its lanes.',
  }),

  fight({
    ...seam,
    id: 'sanctum_seam_2', name: 'Mirror Corridor', kind: 'arena',
    checkpoint: { id: 'sanctum_seam_2', at: [10, 16], layer: 'living' },
    exits: { north: { to: 'sanctum_screens_3', at: [10, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'mirrorMoth' }, { type: 'mirrorMoth' }, { type: 'mirrorMoth' }, { type: 'inkBlot' }] },
        { spawns: [{ type: 'paperWisp' }, { type: 'paperWisp' }, { type: 'mirrorMoth' }, { type: 'mirrorMoth' }, { type: 'inkBlot' }] },
      ],
      reward: { petals: 34 },
    }],
    notes: 'Seam set. Living is a chasm; the reflection is a walkway.',
  }),

  fight({
    ...screens,
    id: 'sanctum_screens_3', name: 'Sanctum Steps', kind: 'arena',
    checkpoint: { id: 'sanctum_screens_3', at: [12, 18], layer: 'living' },
    exits: { north: { to: 'sanctum_elite', at: [12, 0] } },
    encounters: [{
      id: 'fight', trigger: 'enter', lock: true,
      waves: [
        { spawns: [{ type: 'mirrorMoth' }, { type: 'mirrorMoth' }, { type: 'inkBlot' }, { type: 'inkBlot' }, { type: 'paperWisp' }] },
        { spawns: [{ type: 'paperWisp' }, { type: 'paperWisp' }, { type: 'mirrorMoth' }, { type: 'mirrorMoth' }, { type: 'inkBlot' }] },
      ],
      reward: { petals: 38 },
    }],
    notes: 'Screens set, densest mix before the elite gate.',
  }),

  fight({
    ...seam,
    id: 'sanctum_elite', name: 'Glass Seam', kind: 'mini-boss',
    checkpoint: { id: 'sanctum_elite', at: [10, 16], layer: 'living' },
    exits: { north: { to: 'sanctum_paper_moon', at: [10, 0] } },
    encounters: [{
      id: 'elite', trigger: 'enter', lock: true, elite: true,
      waves: [
        { spawns: [{ type: 'mirrorMoth', elite: true }, { type: 'paperWisp' }, { type: 'paperWisp' }, { type: 'inkBlot' }] },
        { spawns: [{ type: 'mirrorMoth', elite: true }, { type: 'inkBlot' }, { type: 'inkBlot' }, { type: 'paperWisp' }, { type: 'paperWisp' }] },
      ],
      reward: { petals: 80 },
    }],
    notes: 'Seam set. Elite-with-adds arena: the mini-boss of the sanctum.',
  }),

  fight({
    ...screens,
    id: 'sanctum_paper_moon', name: 'Paper Moon', kind: 'boss',
    props: [
      { kind: 'folding-screen', at: [12, 2] },
      { kind: 'folding-screen', at: [6, 5] },
      { kind: 'folding-screen', at: [18, 5] },
      { kind: 'folding-screen', at: [6, 17] },
      { kind: 'folding-screen', at: [18, 17] },
      { kind: 'moon', at: [13, 7] },
      { kind: 'lantern', at: [8, 10] },
      { kind: 'lantern', at: [17, 10] },
    ],
    checkpoint: { id: 'sanctum_paper_moon', at: [12, 18], layer: 'living' },
    exits: { north: { to: 'sanctum_screens_1', at: [12, 0] } },
    boss: 'paper_moon',
    music: 'boss_moon',
    ambient: ['paper-rustle', 'glass-dust'],
    encounters: [{
      id: 'paper_moon', trigger: 'enter', lock: true, boss: 'paper_moon',
      spawns: [], reward: { petals: 200 },
    }],
    notes: 'Screens set. Panels unfold per phase; the moon core never leaves frame.',
  }),
];

export const SANCTUM_REGION = {
  id: 'sanctum',
  name: 'Moonmirror Sanctum',
  order: 4,
  start: 'sanctum_screens_1',
  hub: 'shrine_hub',
  expectRooms: [5, 5],
  requirePath: ['sanctum_paper_moon'],
  boss: 'paper_moon',
  rooms,
};

export const SANCTUM_ROOMS = Object.fromEntries(rooms.map((r) => [r.id, r]));
