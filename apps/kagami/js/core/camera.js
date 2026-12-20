// Follow camera for the isometric view.
//
// Works in projected view pixels, not tile space, so the look-ahead and fight
// framing are measured in what the player actually sees. Everything is integer
// snapped at the point it reaches the renderer (whole art pixels); the internal
// value stays fractional so slow pans are smooth.
//
//   look-ahead       leads the direction of travel
//   fight framing    pulls toward the midpoint of player and nearest threat
//   exponential ease never a bare lerp factor (frame-rate independence)
//   shake            render-only randomness, snapped to whole pixels
//   sway             two slow sines, the hand-held feel of a still shot

import { VIEW_W, VIEW_H } from './constants.js';
import { clamp, damp, lerp } from './math.js';

export function createCamera({ viewW = VIEW_W, viewH = VIEW_H } = {}) {
  const cam = { x: 0, y: 0, shake: 0, sway: true };
  const bounds = { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 };
  const offset = { x: 0, y: 0 };

  function clampX(v) {
    const lo = bounds.minX + viewW / 2, hi = bounds.maxX - viewW / 2;
    return lo > hi ? (bounds.minX + bounds.maxX) / 2 : clamp(v, lo, hi);
  }
  function clampY(v) {
    const lo = bounds.minY + viewH / 2, hi = bounds.maxY - viewH / 2;
    return lo > hi ? (bounds.minY + bounds.maxY) / 2 : clamp(v, lo, hi);
  }

  const api = {
    cam,
    bounds,
    offset,
    viewW,
    viewH,

    setBounds(minX, minY, maxX, maxY) {
      bounds.minX = minX; bounds.minY = minY; bounds.maxX = maxX; bounds.maxY = maxY;
      return api;
    },

    // Snap instead of easing: room loads must not slide the camera across the map.
    jump(px, py) {
      cam.x = clampX(px);
      cam.y = clampY(py);
      return api;
    },

    // px/py: the focus point in projected view pixels (pre-camera).
    // vx/vy: its velocity in view px/s. threatX/Y: optional fight target.
    update(dt, px, py, vx = 0, vy = 0, threatX = null, threatY = null) {
      // Lead the direction of travel so the player sees where they are going.
      let tx = px + clamp(vx * 0.38, -64, 64);
      let ty = py + clamp(vy * 0.34, -48, 48);
      if (threatX !== null) {
        const dx = threatX - px, dy = threatY - py;
        if (dx * dx + dy * dy < 260 * 260) {
          tx = lerp(tx, (px + threatX) / 2, 0.45);
          ty = lerp(ty, (py + threatY) / 2, 0.45);
        }
      }
      const k = damp(5, dt);
      cam.x = clampX(cam.x + (tx - cam.x) * k);
      cam.y = clampY(cam.y + (ty - cam.y) * k);
      cam.shake *= Math.exp(-9 * dt);
      if (cam.shake < 0.05) cam.shake = 0;
      return api;
    },

    addShake(n) {
      cam.shake = Math.max(cam.shake, n);
      return api;
    },

    // The integer-snapped render offset for this frame (top-left of the view).
    offsetFor(time, out = offset) {
      let sx = 0, sy = 0;
      if (cam.shake > 0.3) {
        sx = Math.round((Math.random() * 2 - 1) * cam.shake);
        sy = Math.round((Math.random() * 2 - 1) * cam.shake * 0.6);
      }
      let wx = 0, wy = 0;
      if (cam.sway) {
        wx = Math.sin(time * 0.43) * 3 + Math.sin(time * 0.19 + 1) * 2;
        wy = Math.sin(time * 0.31 + 2) * 1.5;
      }
      out.x = Math.round(clampX(cam.x) - viewW / 2 + wx) + sx;
      out.y = Math.round(clampY(cam.y) - viewH / 2 + wy) + sy;
      return out;
    },
  };
  return api;
}
