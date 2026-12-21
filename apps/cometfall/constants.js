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
  peg: 0x8ff3ff,
  ward: 0xff6fa8,
  warden: 0xff9ecf,
  guard: 0x7fb0ff,
  crystal: 0x9ffbff,
  bomb: 0xff8a5c,
  prism: 0xffe97a,
  heart: 0xff9fc0,
  lucky: 0xffe066,
};
