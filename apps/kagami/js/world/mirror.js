// The Mirror Flip: swap the world between Utsutsu (living) and Utsushimi
// (reflection).
//
// Hold the flip action for 120 ms. If there is Luster to pay, the layers swap,
// the screen splits into shards for 4 frames, the palette crossfades over 6,
// and a 120 ms slow-mo beat lands on the swap. The dash is untouched: flipping
// mid-dash carries the dash's momentum into the other layer.
//
// Collision swaps cleanly: the target layer is tested first; the player is
// nudged out of geometry if needed, and the flip is refused (Luster kept) if
// there is no room at all.
//
// Luster is passed in as a { value, max } object owned by the caller, so the
// combat layer can own the real resource.

import { VIEW_W, VIEW_H } from '../core/constants.js';
import { clamp } from '../core/math.js';
import { canStand, resolveOverlap } from './collision.js';

export const FLIP = Object.freeze({
  cost: 20,
  holdTime: 0.12,
  slowmo: 0.12,
  shardFrames: 4,
  paletteFrames: 6,
  iFrames: 0.1,
  shardCount: 14,
});

export const otherLayer = (layer) => (layer === 'living' ? 'reflection' : 'living');

export function createMirror({ flipCost = FLIP.cost, holdTime = FLIP.holdTime, shardFrames = FLIP.shardFrames, paletteFrames = FLIP.paletteFrames } = {}) {
  const m = {
    layer: 'living',
    flipCost, holdTime, shardFrames, paletteFrames,
    charging: false, charge: 0,
    flipping: false, frames: 0, cross: 0,
    from: 'living', to: 'reflection',
    lockUntilRelease: false,
    refused: 0,
    shards: [],
    flips: 0,
  };
  for (let i = 0; i < FLIP.shardCount; i++) {
    m.shards.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, t: 0, life: 0, size: 1, col: 0 });
  }
  // Contract-shaped conveniences (architecture §3 shows them as methods).
  m.canFlip = (luster) => canFlip(m, luster);
  m.requestFlip = () => requestFlip(m);
  return m;
}

export function canFlip(m, luster) {
  return !m.flipping && luster >= m.flipCost;
}

export function requestFlip(m) {
  if (m.flipping) return false;
  m.charging = true;
  m.charge = 0;
  return true;
}

// One fixed step of the flip. ctx: { holding, luster: {value,max}, room, player,
// addSlowmo, addShake, onFlip, rng }.
export function updateMirror(m, dt, ctx) {
  if (m.lockUntilRelease && !ctx.holding) m.lockUntilRelease = false;

  if (m.flipping) {
    m.frames++;
    m.cross = clamp(m.frames / m.paletteFrames, 0, 1);
    if (m.frames >= m.paletteFrames) {
      m.flipping = false;
      m.frames = 0;
      m.cross = 0;
      m.from = m.layer;
    }
  } else if (ctx.holding && !m.lockUntilRelease) {
    if (!m.charging) { m.charging = true; m.charge = 0; }
    m.charge = Math.min(m.holdTime, m.charge + dt);
    if (m.charge >= m.holdTime) {
      if (!canFlip(m, ctx.luster.value)) { m.charging = false; m.charge = 0; }
      else if (!commitFlip(m, ctx)) {
        // no room in the other layer: refuse, keep the Luster, require a re-press
        m.refused = 0.8;
        m.charging = false;
        m.charge = 0;
        m.lockUntilRelease = true;
        if (ctx.onRefused) ctx.onRefused();
      }
    }
  } else if (!ctx.holding) {
    m.charging = false;
    m.charge = 0;
  }

  m.refused = Math.max(0, m.refused - dt);

  for (let i = 0; i < m.shards.length; i++) {
    const s = m.shards[i];
    if (!s.active) continue;
    s.t += dt;
    if (s.t >= s.life) { s.active = false; continue; }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= 0.92;
    s.vy *= 0.92;
  }
}

function commitFlip(m, ctx) {
  const p = ctx.player;
  const next = otherLayer(m.layer);
  if (!canStand(ctx.room, next, p.x, p.y, p.r)) {
    const out = { x: p.x, y: p.y };
    if (!resolveOverlap(ctx.room, next, p, p.r, out)) return false;
    p.x = out.x;
    p.y = out.y;
  }
  ctx.luster.value = Math.max(0, ctx.luster.value - m.flipCost);
  m.from = m.layer;
  m.layer = next;
  m.to = next;
  m.flipping = true;
  m.frames = 0;
  m.cross = 0;
  m.charge = 0;
  m.charging = false;
  m.lockUntilRelease = true;
  m.flips++;
  p.invuln = Math.max(p.invuln, FLIP.iFrames);
  p.flips++;
  if (ctx.addSlowmo) ctx.addSlowmo(FLIP.slowmo);
  if (ctx.addShake) ctx.addShake(2);
  spawnShards(m, ctx);
  if (ctx.onFlip) ctx.onFlip(next);
  return true;
}

function spawnShards(m, ctx) {
  const p = ctx.player;
  const rng = ctx.rng;
  for (let i = 0; i < m.shards.length; i++) {
    const s = m.shards[i];
    const ang = (i / m.shards.length) * Math.PI * 2 + (rng ? rng.next() : 0) * 0.6;
    const sp = 0.8 + (rng ? rng.next() : 0.5) * 2.2;
    s.active = true;
    s.x = p.x;
    s.y = p.y;
    s.z = 1 + (rng ? rng.next() : 0.5) * 2;
    s.vx = Math.cos(ang) * sp;
    s.vy = Math.sin(ang) * sp;
    s.t = 0;
    s.life = 0.25 + (rng ? rng.next() : 0.5) * 0.3;
    s.size = i % 3 === 0 ? 2 : 1;
    s.col = i % 4;
  }
}

// Precomputed screen-space shard cracks: fixed geometry, jittered per frame by
// the flip frame index so the split reads as four hand-drawn frames.
const CRACKS = (() => {
  let h = 0x9e3779b9;
  const rnd = () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
  const out = [];
  for (let i = 0; i < 6; i++) {
    const pts = [];
    let x = rnd() * VIEW_W;
    let y = rnd() * VIEW_H;
    const ang = rnd() * Math.PI * 2;
    pts.push([Math.round(x), Math.round(y)]);
    for (let s = 0; s < 5; s++) {
      const a = ang + (rnd() - 0.5) * 1.3;
      x += Math.cos(a) * (16 + rnd() * 36);
      y += Math.sin(a) * (12 + rnd() * 24);
      pts.push([Math.round(x), Math.round(y)]);
    }
    out.push(pts);
  }
  return out;
})();

const TINT_COLOR = '#33478f';
const TINT_LIVING = 0.05;
const TINT_REFLECTION = 0.22;
const TINT_OUT = { color: TINT_COLOR, alpha: 0 };

export function mirrorTint(m, out = TINT_OUT) {
  const fromA = m.from === 'reflection' ? TINT_REFLECTION : TINT_LIVING;
  const toA = m.to === 'reflection' ? TINT_REFLECTION : TINT_LIVING;
  out.color = TINT_COLOR;
  out.alpha = m.flipping ? fromA + (toA - fromA) * m.cross : (m.layer === 'reflection' ? TINT_REFLECTION : TINT_LIVING);
  return out;
}

// Draw shards, cracks and the hold gauge on the fx layer.
// `player` is optional (the gauge anchors to its feet).
export function drawMirror(m, r, player = null) {
  const t = mirrorTint(m);
  r.tintColor = t.color;
  r.tintAlpha = t.alpha;

  const c = r.fxCtx;

  // 4-frame shard split: bright cracks, jittered outward each frame.
  if (m.flipping && m.frames < m.shardFrames) {
    const k = m.frames;
    for (let i = 0; i < CRACKS.length; i++) {
      const pts = CRACKS[i];
      const jx = (i % 2 ? 1 : -1) * (k + 1);
      const jy = (i % 3 ? 1 : -1) * (k + 1);
      c.fillStyle = '#141d3d';
      for (let s = 0; s < pts.length - 1; s++) crackLine(c, pts[s], pts[s + 1], jx + 1, jy + 1, s < k + 2);
      c.fillStyle = k < 2 ? '#f2f7ff' : '#c9d8ee';
      for (let s = 0; s < pts.length - 1; s++) crackLine(c, pts[s], pts[s + 1], jx, jy, s < k + 2);
    }
    // the mirror's own edges flare on the split frame
    if (k === 0) {
      c.fillStyle = '#f2f7ff';
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const x = Math.round(VIEW_W / 2 + Math.cos(a) * 90);
        const y = Math.round(VIEW_H / 2 + Math.sin(a) * 52);
        c.fillRect(x, y, 2, 1);
      }
    }
  }

  // Expanding mirror fragments (pooled, world space).
  for (let i = 0; i < m.shards.length; i++) {
    const s = m.shards[i];
    if (!s.active) continue;
    const X = Math.round(r.sx(s.x, s.y));
    const Y = Math.round(r.sy(s.x, s.y, s.z * 0.25));
    const a = 1 - s.t / s.life;
    c.fillStyle = s.col === 0 ? '#f2f7ff' : s.col === 1 ? '#c9d8ee' : s.col === 2 ? '#8fa3c8' : '#ffe6a1';
    c.globalAlpha = clamp(a * 1.6, 0, 1);
    if (s.size === 2) {
      c.fillRect(X, Y, 2, 1);
      c.fillRect(X - 1, Y + 1, 1, 1);
    } else {
      c.fillRect(X, Y, 1, 1);
    }
    c.globalAlpha = 1;
  }

  // Hold gauge: a diamond around the feet that closes as the flip charges.
  if (m.charging && player) {
    const X = Math.round(r.sx(player.x, player.y));
    const Y = Math.round(r.sy(player.x, player.y, 0));
    const k = clamp(m.charge / m.holdTime, 0, 1);
    const rad = Math.round(10 + (1 - k) * 10);
    c.fillStyle = k >= 1 ? '#f2f7ff' : '#f2c14e';
    const pts = [[0, -rad / 2], [rad, 0], [0, rad / 2], [-rad, 0]];
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4];
      const n = Math.max(2, Math.round(rad * k));
      for (let s = 0; s <= n; s++) {
        const tt = s / n;
        c.fillRect(Math.round(X + a[0] + (b[0] - a[0]) * tt), Math.round(Y + a[1] + (b[1] - a[1]) * tt), 1, 1);
      }
    }
  }
}

function crackLine(c, a, b, jx, jy, on) {
  if (!on) return;
  const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    c.fillRect(Math.round(a[0] + (b[0] - a[0]) * t) + jx, Math.round(a[1] + (b[1] - a[1]) * t) + jy, 1, 1);
  }
}
