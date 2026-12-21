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
  peg: 0xa8f7ff,
  ward: 0xff5f9e,
  warden: 0xff8cc2,
  guard: 0x8fbcff,
  crystal: 0xb8fcff,
  bomb: 0xff9060,
  prism: 0xfff08a,
  heart: 0xffa8c8,
  lucky: 0xffea70,
};
