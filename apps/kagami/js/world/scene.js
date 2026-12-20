// Draws a room into the IsoRenderer: backdrop, ground, walls and props, all
// depth-sorted by the renderer. Placeholder art comes from world/mock-art.js;
// WS-3 swaps the tilesets and prop sprites without touching this file.

import { LIVING_TILES, REFLECTION_TILES, makePropArt, makePlayerSprites, drawBackdrop } from './mock-art.js';
import { VIEW_W, VIEW_H } from '../core/constants.js';

export function createSceneArt() {
  return { props: makePropArt(), player: makePlayerSprites() };
}

export function tilesetFor(layer) {
  return layer === 'reflection' ? REFLECTION_TILES : LIVING_TILES;
}

const HALF_W = 16;
const HALF_H = 8;

// View culling: keep the queued draw count near what is actually on screen.
// Works on the pre-shake camera offset, which is what the renderer holds.
function inView(r, wx, wy, wz = 0, margin = 32) {
  const x = (wx - wy) * HALF_W - r.camera.x;
  const y = (wx + wy) * HALF_H - wz * 8 - r.camera.y;
  return x > -margin - HALF_W && x < VIEW_W + margin + HALF_W && y > -margin - HALF_H && y < VIEW_H + margin + HALF_H;
}

export function drawProp(r, layer, art, p, time) {
  const set = art.props[layer] || art.props.living;
  const sprite = set[p.type];
  if (!sprite) return;
  const wx = p.at[0] + 0.5;
  const wy = p.at[1] + 0.5;
  if (!inView(r, wx, wy, 0, 64)) return;
  r.drawSprite(sprite, wx, wy, 0);
  if (p.light) {
    // world projected coords, pre-camera: lightAdd applies the camera itself
    const px = (wx - wy) * HALF_W;
    const py = (wx + wy) * HALF_H - 12;
    const flick = 0.85 + 0.1 * Math.sin(time * 9 + p.at[0]) + 0.06 * Math.sin(time * 23 + p.at[1] * 0.3);
    r.lightAdd(px, py, p.light.radius * flick, p.light.color, p.light.strength * flick);
    r.glowDot(px, py, p.light.radius * 0.5, p.light.color, 0.45);
  }
}

export function drawRoom(r, room, layer, art, time) {
  drawBackdrop(r, layer, time);
  const tileset = tilesetFor(layer);
  const L = room.layer(layer);

  for (let ty = 0; ty < room.h; ty++) {
    for (let tx = 0; tx < room.w; tx++) {
      if (!inView(r, tx + 0.5, ty + 0.5, 0, 24)) continue;
      const i = ty * room.w + tx;
      r.drawTile(tileset, tx, ty, 0, L.ground[i]);
    }
  }
  for (let ty = 0; ty < room.h; ty++) {
    for (let tx = 0; tx < room.w; tx++) {
      const i = ty * room.w + tx;
      const ch = L.walls[i];
      if (ch === 46) continue;
      if (!inView(r, tx + 0.5, ty + 0.5, 1, 24)) continue;
      r.drawTile(tileset, tx, ty, 1, ch);
    }
  }
  for (const p of L.props) drawProp(r, layer, art, p, time);
  for (const cp of room.checkpoints) {
    drawProp(r, layer, art, {
      type: 'checkpoint',
      at: cp.at,
      light: { radius: 40, color: layer === 'reflection' ? '#7fd6b2' : '#ffd890', strength: 0.45 },
    }, time);
  }
}
