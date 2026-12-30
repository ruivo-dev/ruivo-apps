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

export const BALL_R = 0.27;
export const PEARL_CAP = 9;
export const GRAVITY = -17.5;

export const PEG_COLORS = {
  peg: 0xf4e8cf,
  ward: 0xff5a5a,
  warden: 0xff6bb0,
  guard: 0x4aa8ff,
  crystal: 0x5ce1e6,
  bomb: 0xff8a3d,
  prism: 0xffd23f,
  heart: 0xff7ab0,
  lucky: 0x6bff9e,
};
