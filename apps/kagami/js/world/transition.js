// Room transitions: a pixel-dithered fade to ink, a swap at black, a fade back.
//
// Driven from the fixed step (never setTimeout), so a headless replay crosses a
// door exactly like a live session. The world keeps simulating under the fade,
// as it should: the swap is the only thing that waits for black.

import { PAL } from '../core/constants.js';

export function createTransition({ outDur = 0.35, holdDur = 0.06, inDur = 0.45, onBlack = null, onMusic = null } = {}) {
  return {
    phase: 'idle',   // idle | out | hold | in
    t: 0,
    outDur, holdDur, inDur,
    pending: null,
    onBlack,
    onMusic,
  };
}

export function startTransition(tr, pending) {
  if (tr.phase !== 'idle') return false;
  tr.pending = pending;
  tr.phase = 'out';
  tr.t = 0;
  if (pending && pending.music && tr.onMusic) tr.onMusic(pending.music);
  return true;
}

export function isTransitioning(tr) {
  return tr.phase !== 'idle';
}

// Returns true while a transition owns the screen.
export function updateTransition(tr, dt) {
  if (tr.phase === 'idle') return false;
  tr.t += dt;
  if (tr.phase === 'out' && tr.t >= tr.outDur) {
    tr.phase = 'hold';
    tr.t = 0;
    if (tr.onBlack) tr.onBlack(tr.pending);
  } else if (tr.phase === 'hold' && tr.t >= tr.holdDur) {
    tr.phase = 'in';
    tr.t = 0;
  } else if (tr.phase === 'in' && tr.t >= tr.inDur) {
    tr.phase = 'idle';
    tr.t = 0;
    tr.pending = null;
  }
  return true;
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function patternFor(r, level) {
  if (!r._fadePatterns) r._fadePatterns = [];
  if (r._fadePatterns[level]) return r._fadePatterns[level];
  const c = document.createElement('canvas');
  c.width = 4; c.height = 4;
  const g = c.getContext('2d');
  g.fillStyle = PAL.ink0;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (BAYER4[y * 4 + x] < level * 2) g.fillRect(x, y, 1, 1);
  r._fadePatterns[level] = c;
  return c;
}
// Draw on the display canvas after the composite: a fade owns the whole screen.
export function drawTransition(tr, r) {
  if (tr.phase === 'idle') return;
  let k = 1;
  if (tr.phase === 'out') k = tr.t / tr.outDur;
  else if (tr.phase === 'hold') k = 1;
  else k = 1 - tr.t / tr.inDur;
  k = Math.max(0, Math.min(1, k));
  const level = Math.round(k * 8);
  if (level <= 0) return;
  const v = r.viewCtx;
  if (level >= 8) {
    v.fillStyle = PAL.ink0;
    v.fillRect(0, 0, r.width, r.height);
    return;
  }
  const c = patternFor(r, level);
  let pat = r._fadePatternCache && r._fadePatternCache[level];
  if (!pat) {
    pat = v.createPattern(c, 'repeat');
    (r._fadePatternCache || (r._fadePatternCache = []))[level] = pat;
  }
  v.fillStyle = pat;
  v.fillRect(0, 0, r.width, r.height);
}
