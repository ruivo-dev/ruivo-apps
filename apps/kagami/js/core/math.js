// Small, allocation-free math helpers shared by every KAGAMI module.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sign = (v) => (v < 0 ? -1 : v > 0 ? 1 : 0);

// Frame-rate independent easing factor. Never use a bare lerp factor for camera
// or velocity easing: it changes with the display rate.
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

// Snap to a grid. The renderer snaps to whole art pixels; nothing is ever drawn between them.
export const snap = (v, grid = 1) => Math.round(v / grid) * grid;

// Move a value toward a target by at most `delta`.
export const approach = (v, target, delta) => {
  if (v < target) return Math.min(v + delta, target);
  if (v > target) return Math.max(v - delta, target);
  return v;
};

// Deterministic 2D hash in [0,1), for decoration that must be stable without RNG state.
export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
