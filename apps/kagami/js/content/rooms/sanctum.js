// Region 4: Moonmirror Sanctum (WS-4, KG-020 support).
// The short final stretch: a folding-screen maze, the mirror corridor and the
// Paper Moon's arena, whose floor unfolds with each boss phase.
import { makeRoom } from '../schema.js';

const rooms = [
  makeRoom({
    id: 'sanctum_steps', name: 'Sanctum Steps', region: 'sanctum', kind: 'dungeon',
    size: [24, 18], ground: '.',
    features: [
      { rect: [9, 4, 6, 10], ground: ',' },
      { rect: [2, 2, 20, 1], ground: '=', layer: 'reflection' },
      { rect: [2, 2, 20, 1], ground: ' ', layer: 'living' },
      { rect: [4, 12, 3, 3], ground: ',' }, { rect: [17, 12, 3, 3], ground: ',' },
    ],
    props: [
      { kind: 'moon', at: [12, 3] }, { kind: 'mirror', at: [6, 8] }, { kind: 'mirror', at: [17, 8] },
      { kind: 'lantern', at: [8, 13] }, { kind: 'lantern', at: [15, 13] }, { kind: 'statue', at: [12, 12] },
    ],
    exits: { south: { to: 'mirror_thief_arena', at: [12, 17] }, north: { to: 'folded_hall', at: [12, 0] } },
    checkpoint: { id: 'sanctum', at: [12, 15], layer: 'living' },
    encounters: [
      { id: 'sanctum_arrival', trigger: 'enter', spawns: [], dialogue: 'sanctum_arrival', reward: {} },
    ],
    music: 'sanctum', ambient: ['glass-dust', 'motes'],
    notes: 'The last quiet room. The moon is close and wrong: it hangs below the ceiling.',
  }),

  makeRoom({
    id: 'folded_hall', name: 'Folded Hall', region: 'sanctum', kind: 'dungeon',
    size: [24, 20], ground: '.',
    features: [
      { rect: [4, 3, 1, 14], wall: 'screen' }, { rect: [9, 3, 1, 9], wall: 'screen' },
      { rect: [14, 8, 1, 9], wall: 'screen' }, { rect: [19, 3, 1, 14], wall: 'screen' },
      { rect: [5, 6, 4, 1], wall: 'screen' }, { rect: [15, 13, 4, 1], wall: 'screen' },
      { rect: [10, 14, 4, 3], ground: ',' },
      { rect: [20, 3, 3, 1], wall: 'mirror' }, { rect: [20, 5, 3, 1], wall: 'mirror' },
      { rect: [20, 3, 1, 3], wall: 'mirror' }, { rect: [22, 3, 1, 3], wall: 'mirror' },
      { rect: [21, 4, 1, 1], ground: 's' },
    ],
    props: [
      { kind: 'folding-screen', at: [4, 8] }, { kind: 'folding-screen', at: [9, 7] }, { kind: 'folding-screen', at: [14, 12] },
      { kind: 'folding-screen', at: [19, 8] }, { kind: 'lantern', at: [12, 4] }, { kind: 'mirror', at: [12, 10] },
    ],
    exits: { south: { to: 'sanctum_steps', at: [12, 19] }, east: { to: 'mirror_corridor', at: [23, 10] } },
    encounters: [
      {
        id: 'folded_hall_moths', trigger: 'enter', lock: true,
        spawns: [{ type: 'mirrorMoth', at: [7, 8] }, { type: 'mirrorMoth', at: [16, 12] }, { type: 'paperWisp', at: [12, 16] }],
        reward: { petals: 24 },
      },
    ],
    secrets: [
      { id: 'sanctum_secret_fold', at: [21, 4], layer: 'reflection', requires: 'fold through the screen seam', reward: 'sanctum_secret_fold' },
    ],
    music: 'sanctum', ambient: ['glass-dust', 'paper-rustle'],
    notes: 'Screens make a maze that only reads from above. Secret is a folded page behind a mirror seam.',
  }),

  makeRoom({
    id: 'mirror_corridor', name: 'Mirror Corridor', region: 'sanctum', kind: 'dungeon',
    size: [20, 18], ground: '.',
    features: [
      { rect: [5, 2, 10, 1], wall: 'mirror' }, { rect: [5, 15, 10, 1], wall: 'mirror' },
      { rect: [2, 6, 1, 6], wall: 'mirror' }, { rect: [17, 6, 1, 6], wall: 'mirror' },
      { rect: [6, 5, 8, 8], ground: ',' },
      { rect: [9, 5, 2, 8], ground: '=', layer: 'reflection' },
      { rect: [9, 5, 2, 8], ground: ' ', layer: 'living' },
    ],
    props: [
      { kind: 'mirror', at: [6, 8] }, { kind: 'mirror', at: [13, 8] }, { kind: 'moon', at: [10, 12] },
      { kind: 'lantern', at: [4, 4] }, { kind: 'lantern', at: [15, 4] },
    ],
    exits: { west: { to: 'folded_hall', at: [0, 9] }, north: { to: 'paper_moon_arena', at: [10, 0] } },
    encounters: [
      {
        id: 'corridor_moths', trigger: 'enter', lock: true,
        spawns: [{ type: 'mirrorMoth', at: [7, 7] }, { type: 'mirrorMoth', at: [12, 10], layer: 'reflection' }],
        reward: { petals: 26 },
      },
      { id: 'corridor_story', trigger: 'zone', at: [10, 12], spawns: [], dialogue: 'moon_reveal', reward: {} },
    ],
    music: 'sanctum', ambient: ['glass-dust', 'foxfire'],
    notes: 'The moon reveal lives here: mirror walls, a chasm in the living world, a walkway in the reflection.',
  }),

  makeRoom({
    id: 'paper_moon_arena', name: 'Paper Moon Arena', region: 'sanctum', kind: 'boss',
    size: [26, 22], ground: '.',
    features: [
      { rect: [4, 3, 18, 16], ground: ',' },
      { rect: [1, 1, 2, 2], wall: 'screen' }, { rect: [23, 1, 2, 2], wall: 'screen' },
      { rect: [1, 19, 2, 2], wall: 'screen' }, { rect: [23, 19, 2, 2], wall: 'screen' },
      { rect: [11, 9, 4, 4], ground: '=' },
      { rect: [1, 10, 3, 2], ground: ' ', layer: 'living' }, { rect: [22, 10, 3, 2], ground: ' ', layer: 'living' },
      { rect: [1, 10, 3, 2], ground: '=', layer: 'reflection' }, { rect: [22, 10, 3, 2], ground: '=', layer: 'reflection' },
    ],
    props: [
      { kind: 'folding-screen', at: [12, 2] }, { kind: 'folding-screen', at: [6, 5] }, { kind: 'folding-screen', at: [18, 5] },
      { kind: 'folding-screen', at: [6, 17] }, { kind: 'folding-screen', at: [18, 17] },
      { kind: 'moon', at: [13, 7] }, { kind: 'lantern', at: [8, 10] }, { kind: 'lantern', at: [17, 10] },
    ],
    exits: {
      south: { to: 'mirror_corridor', at: [13, 21], gate: 'boss' },
      north: { to: 'moon_choice_chamber', at: [13, 0], requires: 'defeat:paper_moon' },
    },
    checkpoint: { id: 'paper_moon', at: [13, 19], layer: 'living' },
    boss: 'paper_moon',
    encounters: [
      { id: 'paper_moon_fight', trigger: 'enter', lock: true, boss: 'paper_moon', spawns: [], reward: { petals: 300 } },
    ],
    music: 'boss_moon', ambient: ['paper-rustle', 'glass-dust'],
    notes: 'The folding-screen arena. Panels unfold per phase, changing the walkable floor.',
  }),

  makeRoom({
    id: 'moon_choice_chamber', name: 'Moon Choice Chamber', region: 'sanctum', kind: 'story',
    size: [18, 14], ground: '.',
    features: [
      { rect: [5, 2, 8, 8], ground: ',' },
      { rect: [2, 6, 1, 4], wall: 'wall' }, { rect: [15, 6, 1, 4], wall: 'wall' },
    ],
    props: [
      { kind: 'moon', at: [9, 4] }, { kind: 'mirror', at: [5, 6] }, { kind: 'altar', at: [12, 6] },
      { kind: 'lantern', at: [3, 10] }, { kind: 'lantern', at: [14, 10] },
    ],
    exits: { south: { to: 'paper_moon_arena', at: [9, 13] } },
    checkpoint: { id: 'choice', at: [9, 11], layer: 'living' },
    encounters: [
      { id: 'final_choice', trigger: 'enter', spawns: [], dialogue: 'final_choice', reward: {} },
    ],
    music: 'moon_choice', ambient: ['motes'],
    notes: 'No combat. Two interactables: the mirror and the altar. The ending changes the hub sky.',
  }),
];

export const SANCTUM_REGION = {
  id: 'sanctum',
  name: 'Moonmirror Sanctum',
  order: 4,
  start: 'sanctum_steps',
  hub: 'shrine_hub',
  external: ['mirror_thief_arena', 'shrine_hub'],
  expectRooms: [4, 6],
  requirePath: ['paper_moon_arena', 'moon_choice_chamber'],
  boss: 'paper_moon',
  rooms,
};

export const SANCTUM_ROOMS = Object.fromEntries(rooms.map((r) => [r.id, r]));
