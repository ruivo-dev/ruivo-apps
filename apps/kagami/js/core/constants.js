// KAGAMI engine constants.
// One place for the numbers every module agrees on: resolution, tile metrics, step.
//
// Palette note: this is a subset of the master palette in docs/kagami/art-direction.md §2.
// WS-3 owns the canonical palette (js/art/palette.js); the engine only needs enough
// colours for placeholder art, backdrops and the HUD until that lands.

export const VIEW_W = 480;          // internal render target, art pixels
export const VIEW_H = 270;
export const TILE_W = 32;            // 2:1 isometric tile footprint
export const TILE_H = 16;
export const WALL_STEP = 8;          // wall height unit, art pixels
export const STEP = 1 / 60;          // fixed logic step

export const SAVE_PREFIX = 'kagami';
export const SAVE_VERSION = 1;

// The ten combat verbs of the architecture contract. Movement is a held axis, not an action.
export const ACTIONS = ['light', 'heavy', 'dash', 'parry', 'cast1', 'cast2', 'cast3', 'flip', 'ultimate', 'pause'];
export const MOVE_ACTIONS = ['up', 'down', 'left', 'right'];
export const ALL_ACTIONS = [...MOVE_ACTIONS, ...ACTIONS];

export const PAL = Object.freeze({
  ink0: '#0b0a12', ink1: '#1b1526', ink2: '#2b1f3d',
  plum0: '#3d2a55', plum1: '#5a3f77',
  verm0: '#7a1f2b', verm1: '#b8332f', verm2: '#e8503a', verm3: '#ff8a5c',
  sakura0: '#c96f8a', sakura1: '#f4a7b9', sakura2: '#ffd3dd',
  moon0: '#4a5670', moon1: '#8fa3c8', moon2: '#c9d8ee', moon3: '#f2f7ff',
  gold0: '#6b4a1f', gold1: '#a8752e', gold2: '#f2c14e', gold3: '#ffe6a1',
  jade0: '#24564d', jade1: '#3f8f7a', jade2: '#7fd6b2', jade3: '#c5ffe3',
  indigo0: '#141d3d', indigo1: '#1d2a5a', indigo2: '#33478f',
  skin0: '#a8654e', skin1: '#d99a76', skin2: '#f0c6a8',
  water0: '#2a4f6e', water1: '#4f8fb0',
});
