// Core constants.
// The simulation runs in "world units" = art pixels on a 640x360 grid,
// scaled x3 to a 1920x1080 presentation. One unit is one art pixel.

export const WW = 640;
export const WH = 360;
export const PX = 3;
export const SW = WW * PX;
export const SH = WH * PX;

export const STEP = 1 / 60;

// Arena margin, in world units.
export const WALL = 22;
export const PLAY = { x: WALL, y: WALL, w: WW - WALL * 2, h: WH - WALL * 2 };

export const DEPTHS = [
  'The Ember Gate',
  'Cinder Halls',
  'The Drowned Vault',
  'Stonewake',
  'Gale Spire',
  'Stormheart',
  'The Hollow Throne',
];

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
