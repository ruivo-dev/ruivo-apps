// Demo rooms for the engine shell and the engine lab.
//
// WS-4 owns real content (js/content/). These are hand-authored mock rooms that
// exercise every engine feature standalone: two layers per room, per-layer walls,
// exits, spawns, checkpoints, music hooks, ambient modes and a mirror puzzle.
// Every row must be exactly `size[0]` characters: validateRoom() enforces it.

import { ROOM_SCHEMA } from './room.js';

// ---------------------------------------------------------------------------
// The shrine courtyard: the shell's playable scene.
// 22 x 22, path from the south gate to the shrine, pond crossed by the path.
// ---------------------------------------------------------------------------

const COURTYARD_W = 22;
const COURTYARD_H = 22;

const courtyardLiving = {
  ground: [
    '......................',
    '......................',
    '..........pp..........',
    '..........pp..........',
    '..........pp..........',
    '..,,......pp......,,..',
    '..,,......pp......,,..',
    '..........pp..........',
    '..........pp..........',
    '.....~~~~~~~~~~~~.....',
    '.....~~~~~~~~~~~~.....',
    '..........pp..........',
    '..........pp..........',
    '..,,......pp......,,..',
    '..,,......pp......,,..',
    '..........pp..........',
    '..........pp..........',
    '..........pp..........',
    '..........pp..........',
    '......................',
    '......................',
    '......................',
  ],
  walls: [
    '######################',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '#....................#',
    '######################',
  ],
  props: [
    { type: 'shrine', at: [11, 1] },
    { type: 'torii', at: [11, 8] },
    { type: 'lantern', at: [8, 7], light: { radius: 64, color: '#ff8a5c', strength: 0.55 } },
    { type: 'lantern', at: [14, 7], light: { radius: 64, color: '#ff8a5c', strength: 0.55 } },
    { type: 'lantern', at: [8, 13], light: { radius: 64, color: '#ff8a5c', strength: 0.55 } },
    { type: 'lantern', at: [14, 13], light: { radius: 64, color: '#ff8a5c', strength: 0.55 } },
    { type: 'sakura', at: [4, 5] },
    { type: 'sakura', at: [18, 5] },
    { type: 'sakura', at: [4, 15] },
    { type: 'sakura', at: [18, 15] },
  ],
};

const courtyardReflection = {
  ground: [
    '......................',
    '......................',
    '..........pp..........',
    '..........pp..........',
    '..........pp..........',
    '..ff......pp......ff..',
    '..ff......pp......ff..',
    '..........pp..........',
    '..........pp..........',
    '.....fffff==fffff.....',
    '.....fffff==fffff.....',
    '..........pp..........',
    '..........pp..........',
    '..ff......pp......ff..',
    '..ff......pp......ff..',
    '..........pp..........',
    '..........pp..........',
    '..........pp..........',
    '..........pp..........',
    '......................',
    '......................',
    '......................',
  ],
  walls: courtyardLiving.walls.map((row, y) => {
    // hedges remember themselves differently: a wall appears east of the gate
    if (y === 17) return row.slice(0, 15) + '#' + row.slice(16);
    return row;
  }),
  props: [
    { type: 'shrine', at: [11, 1] },
    { type: 'torii', at: [11, 8] },
    { type: 'lantern', at: [8, 7], light: { radius: 60, color: '#7fd6b2', strength: 0.5 } },
    { type: 'lantern', at: [14, 7], light: { radius: 60, color: '#7fd6b2', strength: 0.5 } },
    { type: 'lantern', at: [8, 13], light: { radius: 60, color: '#7fd6b2', strength: 0.5 } },
    { type: 'lantern', at: [14, 13], light: { radius: 60, color: '#7fd6b2', strength: 0.5 } },
    { type: 'sakura', at: [4, 5] },
    { type: 'sakura', at: [18, 5] },
    { type: 'sakura', at: [4, 15] },
    { type: 'sakura', at: [18, 15] },
  ],
};

export const shrineCourtyard = {
  ...ROOM_SCHEMA,
  id: 'shrine_courtyard',
  name: 'Moonmirror Courtyard',
  size: [COURTYARD_W, COURTYARD_H],
  layers: { living: courtyardLiving, reflection: courtyardReflection },
  spawns: [{ type: 'player', at: [11, 15], layer: 'living' }],
  exits: {
    north: { to: 'shrine_hall', at: [11, 3], w: 2, h: 1, arrive: [7, 9] },
  },
  checkpoints: [{ id: 'gate', name: 'Torii Gate', at: [11, 17] }],
  music: 'shrine',
  ambient: ['petals'],
};

// ---------------------------------------------------------------------------
// Shrine hall: the room the courtyard's north exit leads to.
// ---------------------------------------------------------------------------

export const shrineHall = {
  id: 'shrine_hall',
  name: 'Mirror Hall',
  size: [16, 12],
  layers: {
    living: {
      ground: [
        '................',
        '................',
        '................',
        '................',
        '..,,,,....,,,,..',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
      walls: [
        '################',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '################',
      ],
      props: [
        { type: 'shrine', at: [8, 2] },
        { type: 'lantern', at: [4, 4], light: { radius: 56, color: '#ff8a5c', strength: 0.5 } },
        { type: 'lantern', at: [12, 4], light: { radius: 56, color: '#ff8a5c', strength: 0.5 } },
      ],
    },
    reflection: {
      ground: [
        '................',
        '................',
        '................',
        '................',
        '..ffff....ffff..',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
      walls: [
        '################',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '################',
      ],
      props: [
        { type: 'shrine', at: [8, 2] },
        { type: 'lantern', at: [4, 4], light: { radius: 52, color: '#7fd6b2', strength: 0.45 } },
        { type: 'lantern', at: [12, 4], light: { radius: 52, color: '#7fd6b2', strength: 0.45 } },
      ],
    },
  },
  spawns: [{ type: 'player', at: [7, 9], layer: 'living' }],
  exits: {
    south: { to: 'shrine_courtyard', at: [7, 10], w: 2, h: 1, arrive: [11, 19] },
  },
  checkpoints: [{ id: 'hall', name: 'Mirror Hall', at: [7, 6] }],
  music: 'hall',
  ambient: ['motes'],
};

// ---------------------------------------------------------------------------
// Engine lab rooms (standalone, mock data).
// ---------------------------------------------------------------------------

export const labHall = {
  id: 'lab_hall',
  name: 'Engine Lab · Hall',
  size: [16, 12],
  layers: {
    living: {
      ground: [
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
      walls: [
        '################',
        '#..............#',
        '#..............#',
        '#..##..........#',
        '#..##..........#',
        '#..............#',
        '#..............#',
        '#..........##..#',
        '#..........##..#',
        '#..............#',
        '#..............#',
        '################',
      ],
      props: [
        { type: 'lantern', at: [3, 3], light: { radius: 64, color: '#ff8a5c', strength: 0.6 } },
        { type: 'sakura', at: [12, 8] },
      ],
    },
    reflection: {
      ground: [
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
      walls: [
        '################',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#....##........#',
        '#....##........#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '################',
      ],
      props: [
        { type: 'lantern', at: [3, 3], light: { radius: 60, color: '#7fd6b2', strength: 0.55 } },
        { type: 'sakura', at: [12, 8] },
      ],
    },
  },
  spawns: [{ type: 'player', at: [3, 6], layer: 'living' }],
  exits: {
    east: { to: 'lab_garden', at: [14, 5], w: 1, h: 2, arrive: [2, 6] },
  },
  checkpoints: [{ id: 'lab1', name: 'Lab Hall', at: [3, 9] }],
  music: 'lab',
  ambient: ['petals'],
};

export const labGarden = {
  id: 'lab_garden',
  name: 'Engine Lab · Garden',
  size: [16, 12],
  layers: {
    living: {
      ground: [
        '................',
        '................',
        '....~~~~~~......',
        '....~~~~~~......',
        '....~~~~~~......',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
      walls: [
        '################',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '################',
      ],
      props: [
        { type: 'torii', at: [8, 3] },
        { type: 'lantern', at: [11, 6], light: { radius: 64, color: '#ff8a5c', strength: 0.6 } },
      ],
    },
    reflection: {
      ground: [
        '................',
        '................',
        '....ffffffffff..',
        '....ffffffffff..',
        '....ffffffffff..',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
      walls: [
        '################',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '#..............#',
        '################',
      ],
      props: [
        { type: 'torii', at: [8, 3] },
        { type: 'lantern', at: [11, 6], light: { radius: 60, color: '#7fd6b2', strength: 0.55 } },
      ],
    },
  },
  spawns: [{ type: 'player', at: [2, 6], layer: 'living' }],
  exits: {
    west: { to: 'lab_hall', at: [1, 5], w: 1, h: 2, arrive: [13, 6] },
  },
  checkpoints: [{ id: 'lab2', name: 'Lab Garden', at: [8, 9] }],
  music: 'garden',
  ambient: ['petals'],
};

// The Mirror Flip puzzle. A chasm splits the room; it is only crossable on the
// reflection's bridge. On the far side the gate is a wall in the reflection and
// open in the living world, so the player must flip back. Mid-dash flips keep the
// dash, which is what the lab's scripted check asserts.
export const mirrorPuzzle = {
  id: 'mirror_puzzle',
  name: 'Engine Lab · Mirror Puzzle',
  size: [14, 8],
  layers: {
    living: {
      ground: [
        '..............',
        '.....   ......',
        '.....   ......',
        '.....   ......',
        '.....   ......',
        '.....   ......',
        '.....   ......',
        '..............',
      ],
      walls: [
        '##############',
        '#............#',
        '#............#',
        '#............#',
        '#............#',
        '#............#',
        '#............#',
        '##############',
      ],
      props: [
        { type: 'lantern', at: [12, 2], light: { radius: 64, color: '#ff8a5c', strength: 0.6 } },
      ],
    },
    reflection: {
      ground: [
        '..............',
        '.....===......',
        '.....===......',
        '.....===......',
        '.....===......',
        '.....===......',
        '.....===......',
        '..............',
      ],
      walls: [
        '##############',
        '#.........#..#',
        '#.........#..#',
        '#.........#..#',
        '#.........#..#',
        '#.........#..#',
        '#.........#..#',
        '##############',
      ],
      props: [
        { type: 'lantern', at: [12, 2], light: { radius: 60, color: '#7fd6b2', strength: 0.55 } },
      ],
    },
  },
  spawns: [{ type: 'player', at: [2, 4], layer: 'living' }],
  exits: {
    east: { to: 'lab_hall', at: [12, 4], w: 1, h: 1, arrive: [2, 6] },
  },
  checkpoints: [{ id: 'puzzle', name: 'Puzzle Start', at: [2, 4] }],
  music: 'puzzle',
  ambient: ['motes'],
};

export const DEMO_ROOMS = {
  shrine_courtyard: shrineCourtyard,
  shrine_hall: shrineHall,
  lab_hall: labHall,
  lab_garden: labGarden,
  mirror_puzzle: mirrorPuzzle,
};
