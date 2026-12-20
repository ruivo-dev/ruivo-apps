/**
 * constants.js - shared board geometry.
 *
 * The board is a vertical plane: x is width, y is height, z is only visual
 * depth. Physics runs in 2D on that plane, which keeps collisions exact and
 * cheap while the renderer still sells a 3D object.
 */

export const BOARD = {
  minX: -4.9,
  maxX: 4.9,
  minY: -7.4,
  maxY: 7.4,
  drainY: -7.9,
  spawnY: 6.95,
};

export const BALL_R = 0.18;
export const GRAVITY = -17.5;

export const PEG_COLORS = {
  peg: 0x7d8ce8,
  ward: 0xc084fc,
  warden: 0xe879f9,
  guard: 0x7f8cff,
  crystal: 0x6fe7ff,
  bomb: 0xff7a59,
  prism: 0xffe066,
  heart: 0xff8fb1,
};
