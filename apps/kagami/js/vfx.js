// KAGAMI 9.0 "Blood Moon" — VFX / particle / telegraph / zone / projectile renderer.
// Self-contained ES module: no imports, no external assets, no DOM assumptions at import
// time (offscreen buffers/sprites are created lazily on first draw; without a DOM the
// renderer falls back to plain ctx primitives).
//
// ---------------------------------------------------------------------------------------
// HOST API
//   import { createVfx } from './vfx.js';
//   const vfx = createVfx();
//   vfx.reset()                          clear particles, FX, zone emitters, RNG (deterministic)
//   vfx.update(dt)                       advance FX ages + particles; dt <= 0 is a no-op (hitstop)
//   vfx.setQuality(q)                    0 low (~45% particles, cap 1200), 1 normal (~72%, 2400), 2 high (100%, 4200)
//   vfx.burst(name, x, y, opts)          named host burst (names below)
//   vfx.spawnFx(fx)                      feed one snapshot FX slot {kind,x,y,ax,ay,t,dur,a,b,c,aux}; kinds 1..26
//   vfx.drawUnder(ctx, state)            floor layer (call BEFORE actors): floor cues, zones, ground FX,
//                                        additive ground glows, telegraphs, under-particles
//   vfx.drawOver(ctx, state)             after actors: projectile trails + sprites, FX, additive FX glows,
//                                        player cues (guard bubble, parry ring, form motes), over particles
//   vfx.ambient(ctx, regionId, time, dt) drifting petals / leaves / embers / motes + light shafts (optional)
//   vfx.stats()                          { particles, fx, clock, quality } for QA / debug
//
//   `state` (parsed snapshot) fields used (all optional / defensive):
//     time, telegraphs[{shape,x,y,ax,ay,a,b,style,t,dur,kind,locked,active}],
//     zones[{kind,x,y,r,t,dur,active}], projectiles[{team,kind,x,y,vx,vy,r,active,aux}],
//     player{x,y,form,shield,shieldT,parrySuccessT}, boss{x,y,r,phase,state,present,counterStance},
//     enemies[{x,y,r,elite,flags,spawnT}].  If `time` is missing the internal clock is used.
//
//   FX slots: `t` = age already elapsed when first seen (0 is normal); visual lifetime is
//   fx.dur when > 0 (clamped 0.14..4 s) else the per-kind default. Pass dt=0 to update() during
//   hitstop and the FX/particles freeze with the game. Duplicate fresh spawns at the same spot
//   within 50 ms are collapsed.
//
//   Burst names: 'hit', 'heavyHit', 'cleave', 'kill', 'parry', 'perfectDodge', 'playerHurt',
//   'heal', 'pickup', 'levelUp', 'enemyTell', 'bossTell', 'death', 'shieldBreak', 'formSwap',
//   'dash', 'cast', 'step', 'gateOpen'.
//   Burst opts: { dir (rad) | ax,ay, color (ramp id), kind (enemy kind 0..6 for kill/death),
//                 to (0 sakura / 1 ink for formSwap), size, amp, form (cast), noFx (particles only) }.
//
//   Rendering notes:
//   * Crisp scanline/raster pixel primitives (no anti-aliasing) for telegraphs, zones, FX and
//     projectiles; additive light uses pre-tinted radial glow sprites (no per-frame blur pass).
//   * Over-layer particles are plotted into two 640x360 Uint32 buffers (normal src-over +
//     additive) and composited with two drawImage calls — ~30x cheaper than per-particle canvas
//     calls in software canvas and fully pixel-crisp. Under-layer particles (floor rings/glows)
//     use direct ctx primitives.
//   * Particle art: 16 pre-rotated, hole-free pixel masks for petals / shards / leaves / feathers
//     (solid lens-shaped pixel petals for FX), colour-stepped ramps for erosion (never alpha fade).
//   * Projectiles: crisp 1px-outlined sprites rotated to velocity, stretched additive speed glow,
//     trailing particles by kind. `aux === 1` on kinds 0 (blade) and 7 (mirrorBlade) selects the
//     ink/violet form.
//   * Branch hook: state.player.shield > 0 draws the sakura petal guard bubble; form === 1 draws
//     violet ink motes; parrySuccessT draws a gold ring.
//
// Lab: dev/vfx-lab.html  (scenes: tour, fx, telegraphs, tgall, zones, projectiles, projall,
// bursts, hero, ambient, stress; window.__lab / __bench / __benchSync). QA: dev/vfx-qa.mjs.
// =====================================================================================
// palette (contract §7 + ramp steps for erosion)
// =====================================================================================
const TAU = Math.PI * 2;
const R = {
  petal:   ['#5e2246', '#a24a72', '#e88aa8', '#f5b0c3', '#ffe3ea', '#fff7f4'],
  verm:    ['#4d1018', '#8f1f2b', '#d63a3f', '#ff5a5f', '#ff9a6b', '#ffe7c4'],
  gold:    ['#4a2c10', '#9a641c', '#d99a2e', '#f6c453', '#ffe9a8', '#fffcf0'],
  jade:    ['#0c3338', '#17615c', '#2f9a82', '#4bbd8c', '#9cf0cc', '#f0fff8'],
  steel:   ['#101c30', '#1e3552', '#3a5f80', '#6992b0', '#b4d3e6', '#f2fbff'],
  ink:     ['#05070f', '#0b1020', '#131a2e', '#1c2748', '#2a3a66', '#3d5188'],
  paper:   ['#4a3f55', '#8f7f8f', '#cdbfb4', '#fff3e0', '#ffffff', '#ffffff'],
  violet:  ['#160f3d', '#2f1f8a', '#5a3fd6', '#7d5cff', '#b9a6ff', '#f2ecff'],
  crimson: ['#2a0611', '#5f0c20', '#9c1438', '#e02a55', '#ff6b8a', '#ffd2dc'],
  teal:    ['#06262f', '#0a3d4c', '#137a8e', '#22b8c8', '#6ff0f0', '#e8ffff'],
  foxfire: ['#3a1210', '#7e2218', '#c8401f', '#ff6a3d', '#ffb15c', '#fff2c8'],
  ice:     ['#13203f', '#27477e', '#4f86c6', '#8fc7f0', '#cfeaff', '#ffffff'],
};
// contract color ids 0..9 (+2 internal extras)
const RAMPS = [R.petal, R.verm, R.gold, R.jade, R.steel, R.ink, R.paper, R.violet, R.crimson, R.teal, R.foxfire, R.ice];
const INK0 = '#05070f';
const INK1 = '#0b1020';

function rampOf(c, fb) {
  c = c | 0;
  return (c >= 0 && c < RAMPS.length) ? RAMPS[c] : RAMPS[fb | 0];
}
function hexRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// =====================================================================================
// math / easing
// =====================================================================================
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => { t = 1 - t; return 1 - t * t * t; };
const easeOut2 = (t) => 1 - (1 - t) * (1 - t);
const easeIn = (t) => t * t;
const easeOutBack = (t) => { const c = 1.70158; const u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const smax = (a, b) => (a > b ? a : b);
// 1 during [a,b], 0 outside, smooth 0.06 edges
function win(k, a, b, e = 0.06) {
  if (k <= a || k >= b) return 0;
  return Math.min(1, (k - a) / e, (b - k) / e);
}
function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// deterministic hash for procedural flicker keyed by (i, t)
function hash1(n) {
  n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

// =====================================================================================
// crisp pixel raster primitives (all operate directly on a 2D context, no AA)
// =====================================================================================
const _xs = new Float64Array(128);

// scanline polygon fill. pts = flat [x0,y0,x1,y1,...]. Returns nothing.
function fillPolyPx(ctx, pts, color, alpha) {
  const n = pts.length >> 1;
  let minY = 1e9, maxY = -1e9;
  for (let i = 0; i < n; i++) { const y = pts[i * 2 + 1]; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  const y0 = Math.floor(minY), y1 = Math.ceil(maxY);
  const prevA = ctx.globalAlpha;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let y = y0; y < y1; y++) {
    const yc = y + 0.5; let m = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = pts[i * 2], yi = pts[i * 2 + 1], xj = pts[j * 2], yj = pts[j * 2 + 1];
      if ((yi <= yc && yj > yc) || (yj <= yc && yi > yc)) {
        if (m < 126) _xs[m++] = xi + (yc - yi) * (xj - xi) / (yj - yi);
      }
    }
    for (let a = 1; a < m; a++) { const v = _xs[a]; let b = a - 1; while (b >= 0 && _xs[b] > v) { _xs[b + 1] = _xs[b]; b--; } _xs[b + 1] = v; }
    for (let a = 0; a + 1 < m; a += 2) {
      const xa = Math.round(_xs[a]), xb = Math.round(_xs[a + 1]);
      if (xb > xa) ctx.fillRect(xa, y, xb - xa, 1);
    }
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
}

function discPx(ctx, cx, cy, rx, ry, color, alpha) {
  if (rx <= 0 || ry <= 0) return;
  const prevA = ctx.globalAlpha;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const y0 = Math.round(cy - ry), y1 = Math.round(cy + ry);
  for (let y = y0; y < y1; y++) {
    const dy = (y + 0.5 - cy) / ry;
    if (dy <= -1 || dy >= 1) continue;
    const hw = rx * Math.sqrt(1 - dy * dy);
    const xa = Math.round(cx - hw), xb = Math.round(cx + hw);
    if (xb > xa) ctx.fillRect(xa, y, xb - xa, 1);
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
}

// full ellipse ring by scanline (2*ry fillRects). th >= r -> disc.
function ringPx(ctx, cx, cy, r, th, color, alpha, squash = 1) {
  if (r <= 0 || th <= 0) return;
  if (th >= r) { discPx(ctx, cx, cy, r, r * squash, color, alpha); return; }
  const prevA = ctx.globalAlpha;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const ry = r * squash, ri = r - th;
  const y0 = Math.round(cy - ry), y1 = Math.round(cy + ry);
  for (let y = y0; y < y1; y++) {
    const dy = (y + 0.5 - cy) / squash;
    const ad = Math.abs(dy);
    if (ad >= r) continue;
    const xo = Math.sqrt(r * r - dy * dy);
    if (ad < ri) {
      const xi = Math.sqrt(ri * ri - dy * dy);
      const l0 = Math.round(cx - xo), l1 = Math.round(cx - xi);
      if (l1 > l0) ctx.fillRect(l0, y, l1 - l0, 1);
      const r0 = Math.round(cx + xi), r1 = Math.round(cx + xo);
      if (r1 > r0) ctx.fillRect(r0, y, r1 - r0, 1);
    } else {
      const l0 = Math.round(cx - xo), r1 = Math.round(cx + xo);
      if (r1 > l0) ctx.fillRect(l0, y, r1 - l0, 1);
    }
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
}

// angular stroke: crisp square stamps every ~1 px of arc.
// dash > 0: period in steps of ~1 px, 50% duty; phase in steps (may be fractional).
function arcPx(ctx, cx, cy, r, a0, a1, th, color, alpha, squash = 1, dash = 0, phase = 0, dot = 0) {
  if (r <= 0 || th <= 0) return;
  const prevA = ctx.globalAlpha, prevF = ctx.fillStyle;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const span = a1 - a0, abs = Math.abs(span), dir = span < 0 ? -1 : 1;
  const steps = Math.max(1, Math.ceil(abs * r / Math.max(0.8, th * 0.55)));
  const o = th >> 1;
  const per = dash * 2;
  for (let i = 0; i <= steps; i++) {
    if (per > 0) {
      const dd = (((i + phase) % per) + per) % per;
      if (dd >= dash) continue;
    }
    const a = a0 + dir * abs * (i / steps);
    const px = Math.round(cx + Math.cos(a) * r) - o;
    const py = Math.round(cy + Math.sin(a) * r * squash) - o;
    ctx.fillRect(px, py, th, th);
    if (dot) ctx.fillRect(Math.round(cx + Math.cos(a) * (r + dot)) - (th >> 2), Math.round(cy + Math.sin(a) * (r + dot) * squash) - (th >> 2), Math.max(1, th >> 1), Math.max(1, th >> 1));
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
  ctx.fillStyle = prevF;
}

// crisp thick line (square brush)
function linePx(ctx, x0, y0, x1, y1, th, color, alpha) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.max(Math.abs(dx), Math.abs(dy));
  if (len < 0.01) { if (th > 0) { ctx.fillStyle = color; if (alpha !== undefined) ctx.globalAlpha = alpha; ctx.fillRect(Math.round(x0) - (th >> 1), Math.round(y0) - (th >> 1), th, th); } return; }
  const prevA = ctx.globalAlpha;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const steps = Math.max(1, Math.ceil(len / Math.max(0.75, th * 0.6)));
  const o = th >> 1;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    ctx.fillRect(Math.round(x0 + dx * u) - o, Math.round(y0 + dy * u) - o, th, th);
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
}

// pixel diamond (scanline: 1,3,5..(2s+1)..5,3,1)
function diamondPx(ctx, cx, cy, s, color, alpha) {
  if (s < 0) return;
  cx = Math.round(cx); cy = Math.round(cy); s = Math.round(s);
  const prevA = ctx.globalAlpha;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let dy = -s; dy <= s; dy++) {
    const w = s - Math.abs(dy);
    ctx.fillRect(cx - w, cy + dy, w * 2 + 1, 1);
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
}

// pixel plus / 4-point sparkle arms
function star4Px(ctx, cx, cy, rx, ry, th, color, alpha) {
  cx = Math.round(cx); cy = Math.round(cy);
  const prevA = ctx.globalAlpha;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const h = Math.max(0, Math.round(th / 2));
  ctx.fillRect(cx - rx, cy - h, rx * 2 + 1, h * 2 + 1);
  ctx.fillRect(cx - h, cy - ry, h * 2 + 1, ry * 2 + 1);
  if (rx >= 6) {
    // diagonal glint pixels
    const d = Math.round(rx * 0.42);
    for (let i = 1; i <= d; i++) {
      const sz = i < d * 0.5 ? 2 : 1;
      ctx.fillRect(cx + i, cy + i, sz, sz); ctx.fillRect(cx - i - sz + 1, cy + i, sz, sz);
      ctx.fillRect(cx + i, cy - i - sz + 1, sz, sz); ctx.fillRect(cx - i - sz + 1, cy - i - sz + 1, sz, sz);
    }
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
}

// crescent slash raster: thick head / thin tail, brightness on the outer leading edge.
// bands: [[f0,f1,color,colorTail?],...] f measured 0 (outer edge) .. 1 (inner edge).
// opts: { squash, thickFn(u), keepFn(u) -> bool (erosion / slivers), seed }
function crescentPx(ctx, cx, cy, Rr, thick, a0, a1, bands, opts) {
  if (thick <= 0.3 || Rr <= 0) return;
  opts = opts || {};
  const squash = opts.squash || 1;
  const span = a1 - a0, dir = span < 0 ? -1 : 1, abs = Math.abs(span);
  // thick arcs rasterise with 2px radial blocks (half the calls, still reads as pixel art)
  const coarse = !opts.fine && thick > 7.5;
  const steps = Math.max(4, Math.ceil(abs * Rr / (coarse ? 0.62 : 0.42)));
  const thickFn = opts.thickFn || ((u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.75));
  const keepFn = opts.keepFn;
  const nb = bands.length;
  const prevA = ctx.globalAlpha, prevF = ctx.fillStyle;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    if (keepFn && !keepFn(u)) continue;
    const ta = thick * thickFn(u);
    if (ta < 0.5) continue;
    const a = a0 + dir * abs * u;
    const ca = Math.cos(a), sa = Math.sin(a) * squash;
    const vert = Math.abs(sa) > Math.abs(ca);
    for (let b = 0; b < nb; b++) {
      const bd = bands[b];
      const r0 = Rr - bd[0] * ta, r1 = Rr - Math.min(1, bd[1]) * ta;
      if (r0 - r1 < 0.4) continue;
      ctx.fillStyle = (bd[3] && u < bd[4]) ? bd[3] : bd[2];
      const al = bd[5];
      if (al !== undefined) ctx.globalAlpha = al;
      if (coarse) {
        for (let r = r0 - 0.5; r > r1 - 0.01; r -= 2) {
          const px = Math.round(cx + ca * r), py = Math.round(cy + sa * r);
          if (vert) ctx.fillRect(px, py - 1, 1, 2); else ctx.fillRect(px - 1, py, 2, 1);
        }
      } else {
        const n = Math.max(1, Math.round((r0 - r1) / 1));
        for (let j = 0; j <= n; j++) {
          const r = r0 - (r0 - r1) * (j / n);
          ctx.fillRect(Math.round(cx + ca * r), Math.round(cy + sa * r), 1, 1);
        }
      }
      if (al !== undefined) ctx.globalAlpha = prevA;
    }
  }
  ctx.fillStyle = prevF;
  ctx.globalAlpha = prevA;
}

// solid lens-shaped pixel petal (scanline raster, hole-free at any angle)
const _pp1 = [], _pp2 = [];
function pixelPetal(ctx, cx, cy, ang, len, w, ramp, alpha, bodyIdx, simple) {
  if (len < 2.2) return;
  const c = Math.cos(ang), s = Math.sin(ang), nx = -s, ny = c;
  const bi = bodyIdx === undefined ? 3 : bodyIdx;
  const N = 4;
  const prof = (u) => Math.pow(Math.sin(Math.PI * Math.pow(clamp(u * 0.84 + 0.08, 0, 1), 0.82)), 0.6);
  for (let pass = 0; pass < (simple ? 1 : 2); pass++) {
    const P = pass === 0 ? _pp1 : _pp2;
    P.length = 0;
    const L = pass === 0 ? len : len * 0.8, W = pass === 0 ? w : w * 0.42;
    const off = pass === 0 ? 0 : len * 0.03;
    for (let i = 0; i <= N; i++) { const u = i / N, hw = W * prof(u), d = (u - 0.5) * L + off; const v = pass === 0 ? 0 : -W * 0.34; P.push(cx + c * d + nx * (v + hw), cy + s * d + ny * (v + hw)); }
    for (let i = N; i >= 0; i--) { const u = i / N, hw = W * prof(u), d = (u - 0.5) * L + off; const v = pass === 0 ? 0 : -W * 0.34; P.push(cx + c * d + nx * (v - hw), cy + s * d + ny * (v - hw)); }
    fillPolyPx(ctx, P, ramp[clamp(bi + pass, 0, 5)], alpha);
  }
  if (simple) {
    // cheap lit-side glint instead of a second polygon
    const pf = ctx.fillStyle;
    ctx.fillStyle = ramp[clamp(bi + 1, 0, 5)];
    const pa = ctx.globalAlpha; if (alpha !== undefined) ctx.globalAlpha = alpha;
    for (let i = 0; i < 3; i++) {
      const u = 0.34 + i * 0.16, d = (u - 0.5) * len, v = -w * prof(u) * 0.42;
      ctx.fillRect(Math.round(cx + c * d + nx * v), Math.round(cy + s * d + ny * v), 2, 1);
    }
    ctx.fillStyle = pf; if (alpha !== undefined) ctx.globalAlpha = pa;
  }
}

// clipped hatch inside a clip path builder (uses canvas clip; caller wraps save/restore)
function hatchLines(ctx, x0, y0, x1, y1, spacing, th, color, alpha, dir = 1, shift = 0) {
  const prevA = ctx.globalAlpha, prevF = ctx.fillStyle;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const w = x1 - x0, h = y1 - y0;
  const span = w + h + spacing * 4;
  const off = ((shift % spacing) + spacing) % spacing;
  for (let d = -span + off; d < span; d += spacing) {
    linePx(ctx, x0 + d, y0, x0 + d + h * dir, y1, th, color);
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
  ctx.fillStyle = prevF;
}

// =====================================================================================
// pixel masks for stamped particles (sorted by colour index 0=shadow 1=body 2=highlight)
// =====================================================================================
// petal pointing +x (5 x 3 px, slightly curled tip)
const M_PETAL = new Int8Array([
  -2, 0, 0,  -1, 1, 0,
  -1, -1, 1,  -1, 0, 1,  0, 1, 1,  1, 1, 1,  2, 0, 1,
  0, -1, 2,  0, 0, 2,  1, -1, 2,  1, 0, 2,  2, -1, 2,
]);
// kite shard (4 x 3)
const M_SHARD = new Int8Array([
  -1, 0, 0,  0, 1, 0,
  -1, -1, 1,  -1, 0, 1,  0, -1, 1,  0, 0, 1,  1, 0, 1,  1, 1, 1,
  1, -1, 2,  2, 0, 2,
]);
// bamboo leaf pointing +x (9 x 3)
const M_LEAF = new Int8Array([
  -4, 0, 0,  -1, 1, 0,  2, 1, 0,
  -3, 0, 1,  -2, -1, 1,  -2, 0, 1,  -1, 0, 1,  0, -1, 1,  0, 1, 1,  1, 0, 1,  1, 1, 1,  3, -1, 1,  3, 0, 1,  4, 0, 1,
  -1, -1, 2,  0, 0, 2,  1, -1, 2,  2, -1, 2,  2, 0, 2,
]);
// feather pointing +x (8 x 4)
const M_FEATHER = new Int8Array([
  -3, 1, 0,  -1, 1, 0,  0, -1, 0,  1, 1, 0,
  -2, 0, 1,  -1, 0, 1,  -1, -1, 1,  0, 0, 1,  0, 1, 1,  1, 0, 1,  2, 1, 1,  2, 0, 1,  3, 0, 1,  3, -1, 1,  4, -1, 1,
  -2, -1, 2,  0, -1, 2,  1, -1, 2,  2, -1, 2,  3, -2, 2,  4, -2, 2,
]);
// plus sign (5 x 5)
const M_PLUS = new Int8Array([
  -1, 0, 1,  0, -1, 1,  0, 0, 1,  0, 1, 1,  1, 0, 1,
  -1, 0, 2,  0, -1, 2,  0, 0, 2,  0, 1, 2,  1, 0, 2,
]);

// stamp a mask with rotation. erode = remove cells with ci < erode (0 none, 1 drop shadow, 2 drop shadow+body, 3 gone)
function stampMask(ctx, mask, x, y, rot, ramp, step, alpha, scale, erode, flipX) {
  erode = erode || 0;
  const c = Math.cos(rot) * (flipX ? -1 : 1), s = Math.sin(rot);
  const prevA = ctx.globalAlpha, prevF = ctx.fillStyle;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  let lastCi = -1;
  for (let i = 0; i < mask.length; i += 3) {
    const ci = mask[i + 2];
    if (ci < erode) continue;
    if (ci !== lastCi) { ctx.fillStyle = ramp[clamp(step + ci, 0, 5)]; lastCi = ci; }
    const dx = mask[i] * scale, dy = mask[i + 1] * scale;
    ctx.fillRect(Math.round(x + dx * c - dy * s), Math.round(y + dx * s + dy * c), 1, 1);
  }
  ctx.globalAlpha = prevA; ctx.fillStyle = prevF;
}

// =====================================================================================
// lazy art caches: glow sprites + projectile sprites
// =====================================================================================
const _glows = [];
const _sprites = {};
let _artBuilt = false;
const hasDOM = typeof document !== 'undefined';

function getGlow(rampIdx) {
  rampIdx = rampIdx | 0;
  if (_glows[rampIdx]) return _glows[rampIdx];
  if (!hasDOM) return null;
  const ramp = rampOf(rampIdx, 6);
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const [r, gg, b] = hexRgb(ramp[4] || ramp[3]);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  // 9.0 readability: keep additive glows soft so actors never white out.
  grd.addColorStop(0, `rgba(${r},${gg},${b},0.46)`);
  grd.addColorStop(0.22, `rgba(${r},${gg},${b},0.26)`);
  grd.addColorStop(0.5, `rgba(${r},${gg},${b},0.11)`);
  grd.addColorStop(0.78, `rgba(${r},${gg},${b},0.03)`);
  grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  _glows[rampIdx] = c;
  return c;
}

// additive glow disc. Caller must have imageSmoothingEnabled = true on ctx.
function glowAt(ctx, x, y, radius, rampIdx, alpha, sx = 1, sy = 1, rot = 0) {
  if (radius <= 0 || alpha <= 0) return;
  const g = getGlow(rampIdx);
  if (!g) return;
  // 9.0 readability: cap radius + alpha so stacked overlays stay below whiteout.
  if (radius > 64) radius = 64;
  alpha = Math.min(0.5, alpha * 0.8);
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  if (sx === 1 && sy === 1 && rot === 0) {
    ctx.drawImage(g, x - radius, y - radius, radius * 2, radius * 2);
  } else {
    ctx.save();
    ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(sx, sy);
    ctx.drawImage(g, -radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  }
  ctx.globalAlpha = pa;
}

// --- offscreen sprite painter (crisp pixels, then 1px dark outline pass) ---
function outlineCanvas(g, w, h, col) {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = d[i * 4 + 3] >= 128 ? 1 : 0;
  const [r, gg, b] = hexRgb(col);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const idx = y * w + x;
    if (mask[idx]) continue;
    let hit = false;
    if (x > 0 && mask[idx - 1]) hit = true;
    else if (x < w - 1 && mask[idx + 1]) hit = true;
    else if (y > 0 && mask[idx - w]) hit = true;
    else if (y < h - 1 && mask[idx + w]) hit = true;
    if (hit) { d[idx * 4] = r; d[idx * 4 + 1] = gg; d[idx * 4 + 2] = b; d[idx * 4 + 3] = 255; }
  }
  g.putImageData(img, 0, 0);
}
function mkSprite(w, h, ax, ay, fn, outlineCol) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  fn(g);
  if (outlineCol !== null) outlineCanvas(g, w, h, outlineCol || INK0);
  return { c, ax, ay, w, h };
}

// =====================================================================================
// projectile sprites (built once, lazily). Every sprite points +x; 1px dark outline.
// =====================================================================================
function buildBlade(g, inkForm) {
  const rp = inkForm ? R.violet : R.petal;
  const cx = 15, cy = 15, Rr = 12.5, th = 8.5, half = 1.22;
  crescentPx(g, cx, cy, Rr, th, -half, half, [
    [0, 0.2, R.paper[4], R.paper[4]],
    [0.2, 0.5, rp[4]],
    [0.5, 0.82, rp[3]],
    [0.82, 1, rp[2]],
  ], { thickFn: (u) => Math.pow(Math.sin(Math.PI * u), 0.62) });
  // petal scallops on the outer rim (sakura) / sharp notches (ink)
  if (!inkForm) {
    for (const a of [-0.78, 0, 0.78]) {
      const px = cx + Math.cos(a) * (Rr + 0.6), py = cy + Math.sin(a) * (Rr + 0.6);
      discPx(g, px, py, 2.1, 2.1, rp[4]);
      g.fillStyle = R.paper[5]; g.fillRect(Math.round(px), Math.round(py), 1, 1);
    }
    // trailing petals
    stampMask(g, M_PETAL, 3, 8, Math.PI + 0.5, rp, 2, 1, 1, 0);
    stampMask(g, M_PETAL, 1, 21, Math.PI - 0.4, rp, 1, 1, 1, 0);
  } else {
    for (const a of [-0.8, 0.8]) {
      const px = cx + Math.cos(a) * Rr, py = cy + Math.sin(a) * Rr;
      diamondPx(g, px, py, 2, rp[3]);
      diamondPx(g, px, py, 1, rp[4]);
    }
    // ink wake droplets
    discPx(g, 4, 9, 1.8, 1.8, rp[2]); discPx(g, 3, 21, 2.1, 2.1, rp[1]); discPx(g, 7, 24, 1.3, 1.3, rp[3]);
    g.fillStyle = R.jade[4]; g.fillRect(22, 15, 1, 1);
  }
  // glint on the cutting edge
  g.fillStyle = R.paper[5]; g.fillRect(cx + Math.round(Math.cos(-0.25) * (Rr - 1)), cy + Math.round(Math.sin(-0.25) * (Rr - 1)), 1, 1);
}

function buildEmber(g, enemy) {
  const cOuter = enemy ? R.crimson[2] : R.verm[2];
  const cMid = enemy ? R.crimson[3] : R.verm[3];
  const cHot = enemy ? R.crimson[4] : R.gold[3];
  const cCore = enemy ? R.paper[4] : R.gold[4];
  g.fillStyle = cOuter; fillPolyPx(g, [2, 11, 8, 4, 15, 3, 23, 11, 15, 19, 8, 18], cOuter);
  fillPolyPx(g, [6, 11, 10, 6, 16, 5, 22, 11, 16, 17, 10, 16], cMid);
  fillPolyPx(g, [11, 11, 13, 8, 17, 7, 21, 11, 17, 15, 13, 14], cHot);
  discPx(g, 17, 11, 3.4, 3.4, cCore);
  discPx(g, 17.5, 8, 1.3, 1.3, R.foxfire[4]);
  g.fillStyle = R.paper[5]; g.fillRect(17, 10, 2, 2);
  g.fillStyle = cHot; g.fillRect(3, 6, 1, 1); g.fillRect(5, 16, 1, 1); g.fillStyle = cCore; g.fillRect(0, 11, 1, 1);
}

function buildInk(g) {
  discPx(g, 13, 13, 9.6, 9.6, R.ink[4]);
  discPx(g, 13, 13, 8.4, 8.4, R.ink[2]);
  arcPx(g, 13, 13, 6.8, -2.7, -1.55, 2, R.steel[3], 1);
  discPx(g, 13, 13, 3.8, 3.8, R.jade[3]);
  discPx(g, 13, 13, 2.4, 2.4, R.jade[4]);
  g.fillStyle = R.paper[5]; g.fillRect(13, 12, 1, 1);
  discPx(g, 4, 6, 1.7, 1.7, R.ink[3]); discPx(g, 21, 20, 1.9, 1.9, R.ink[3]); discPx(g, 19, 4, 1.3, 1.3, R.jade[2]);
  discPx(g, 5, 20, 1.1, 1.1, R.steel[2]);
}

function buildWave(g, enemy) {
  const cx = 14, cy = 18, Rr = 15.5, th = 11;
  if (enemy) {
    crescentPx(g, cx, cy, Rr, th, -1.25, 1.25, [
      [0, 0.16, R.jade[4]], [0.16, 0.36, R.ink[4]], [0.36, 0.72, R.ink[3]], [0.72, 1, R.ink[1]],
    ], { thickFn: (u) => Math.pow(Math.sin(Math.PI * u), 0.6) });
    for (const a of [-0.85, 0, 0.85]) {
      const px = cx + Math.cos(a) * (Rr - 1), py = cy + Math.sin(a) * (Rr - 1);
      discPx(g, px, py, 1.6, 1.6, R.jade[3]); g.fillStyle = R.jade[4]; g.fillRect(Math.round(px), Math.round(py), 1, 1);
    }
  } else {
    crescentPx(g, cx, cy, Rr, th, -1.25, 1.25, [
      [0, 0.16, R.paper[4]], [0.16, 0.36, R.teal[4]], [0.36, 0.72, R.teal[3]], [0.72, 1, R.jade[1]],
    ], { thickFn: (u) => Math.pow(Math.sin(Math.PI * u), 0.6) });
    for (const a of [-0.9, 0, 0.9]) {
      const px = cx + Math.cos(a) * (Rr + 0.3), py = cy + Math.sin(a) * (Rr + 0.3);
      discPx(g, px, py, 2.2, 2.2, R.paper[4]); g.fillStyle = R.teal[4]; g.fillRect(Math.round(px) + 1, Math.round(py) + 1, 1, 1);
    }
  }
  g.fillStyle = enemy ? R.steel[3] : R.paper[5];
  g.fillRect(26, 13, 1, 1); g.fillRect(27, 24, 1, 1);
}

function buildTide(g) {
  const cx = 21, cy = 26, Rr = 21, th = 16;
  crescentPx(g, cx, cy, Rr, th, -1.22, 1.22, [
    [0, 0.14, R.paper[4]], [0.14, 0.3, R.teal[4]], [0.3, 0.55, R.teal[3]], [0.55, 0.8, R.steel[2]], [0.8, 1, R.ink[2]],
  ], { thickFn: (u) => Math.pow(Math.sin(Math.PI * u), 0.5) * (0.75 + 0.25 * u) });
  // curling foam crest
  discPx(g, 38, 12, 4.6, 4.6, R.paper[3]); discPx(g, 40, 11, 4.2, 4.2, R.steel[4]);
  discPx(g, 42, 13, 2.8, 2.8, R.paper[4]); discPx(g, 33, 9, 3.2, 3.2, R.teal[4]);
  discPx(g, 44, 21, 2.2, 2.2, R.paper[4]); discPx(g, 44, 31, 2.0, 2.0, R.paper[4]);
  discPx(g, 46, 16, 1.3, 1.3, R.paper[5]); discPx(g, 47, 26, 1.4, 1.4, R.teal[4]);
  // spray
  g.fillStyle = R.teal[4]; g.fillRect(30, 5, 1, 1); g.fillRect(36, 4, 1, 1); g.fillStyle = R.paper[5]; g.fillRect(27, 6, 2, 1);
  g.fillStyle = R.ink[3]; g.fillRect(10, 13, 1, 1); g.fillRect(7, 37, 2, 1); g.fillStyle = R.teal[3]; g.fillRect(14, 39, 1, 1);
}

function buildNeedle(g) {
  fillPolyPx(g, [3, 7, 20, 4, 38, 7, 20, 10], R.gold[2]);
  fillPolyPx(g, [7, 7, 20, 5.4, 35, 7, 20, 8.6], R.gold[4]);
  g.fillStyle = R.paper[4]; g.fillRect(14, 7, 16, 1);
  star4Px(g, 23, 7, 7, 5, 2, R.gold[3]);
  star4Px(g, 23, 7, 5, 4, 2, R.gold[4]);
  g.fillStyle = R.paper[5]; g.fillRect(22, 6, 2, 2);
  linePx(g, 4, 7, 0, 4, 1, R.petal[3]); linePx(g, 4, 7, 0, 10, 1, R.petal[3]);
  g.fillStyle = R.petal[4]; g.fillRect(2, 3, 1, 1); g.fillRect(1, 11, 1, 1);
  g.fillStyle = R.gold[5]; g.fillRect(33, 7, 2, 1);
}

function buildCinder(g, enemy) {
  const a = enemy ? R.crimson[2] : R.foxfire[3];
  const b = enemy ? R.crimson[3] : R.gold[3];
  const c = enemy ? R.crimson[4] : R.foxfire[4];
  fillPolyPx(g, [1, 10, 7, 4, 15, 2, 22, 10, 15, 18, 7, 16], a);
  fillPolyPx(g, [6, 10, 10, 6, 16, 4, 21, 10, 16, 16, 10, 14], b);
  fillPolyPx(g, [11, 10, 14, 7, 18, 6, 21, 10, 18, 14, 14, 13], c);
  discPx(g, 17, 10, 3.2, 3.2, enemy ? R.paper[3] : R.gold[4]);
  g.fillStyle = R.paper[5]; g.fillRect(17, 9, 2, 2);
  g.fillStyle = a; g.fillRect(2, 5, 1, 1); g.fillRect(4, 15, 1, 1); g.fillStyle = c; g.fillRect(0, 8, 1, 1); g.fillRect(1, 13, 1, 1);
}

function buildMirror(g, violet) {
  const rp = violet ? R.violet : R.steel;
  fillPolyPx(g, [2, 13, 8, 9, 15, 4, 29, 13, 15, 22, 8, 17], rp[3]);
  fillPolyPx(g, [8, 13, 12, 10, 15, 7, 26, 13, 15, 19, 12, 16], rp[4]);
  fillPolyPx(g, [12, 13, 16, 10, 23, 13, 16, 16], R.paper[4]);
  g.fillStyle = rp[1]; g.fillRect(13, 13, 9, 1);
  linePx(g, 15, 4, 29, 13, 1, rp[4]);
  star4Px(g, 15, 13, 5, 4, 1, R.paper[5]);
  g.fillStyle = rp[2]; g.fillRect(4, 11, 1, 1); g.fillRect(5, 15, 1, 1);
  g.fillStyle = violet ? R.violet[4] : R.teal[4]; g.fillRect(22, 11, 1, 1); g.fillRect(20, 16, 1, 1);
}

function buildFeather(g) {
  fillPolyPx(g, [3, 13, 10, 7, 20, 5, 30, 8, 36, 11, 30, 14, 20, 19, 10, 19, 3, 14], R.paper[3]);
  fillPolyPx(g, [8, 11, 14, 8, 22, 6, 30, 8, 24, 11, 14, 12], R.paper[4]);
  fillPolyPx(g, [10, 16, 20, 17, 30, 13, 24, 15, 14, 16], R.paper[2]);
  linePx(g, 2, 13, 33, 11, 1, R.ink[3]);
  discPx(g, 34, 11, 3.4, 3.4, R.crimson[3]); discPx(g, 34, 11, 2, 2, R.crimson[4]);
  g.fillStyle = R.ink[3]; g.fillRect(13, 7, 2, 1); g.fillRect(19, 5, 2, 1); g.fillRect(18, 17, 2, 1);
  g.fillStyle = R.crimson[2]; g.fillRect(1, 14, 2, 1); g.fillRect(4, 15, 1, 1);
  g.fillStyle = R.paper[5]; g.fillRect(24, 8, 2, 1);
}

function buildLotusSeed(g, enemy) {
  const rp = enemy ? R.crimson : R.petal;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.35;
    discPx(g, 14 + Math.cos(a) * 6.2, 14 + Math.sin(a) * 6.2, 4.4, 4.4, i % 2 ? rp[3] : rp[2]);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - 0.2;
    discPx(g, 14 + Math.cos(a) * 3.6, 14 + Math.sin(a) * 3.6, 3.8, 3.8, rp[4]);
  }
  discPx(g, 14, 14, 4.2, 4.2, R.gold[3]); discPx(g, 14, 14, 2.6, 2.6, R.gold[4]);
  g.fillStyle = R.paper[5]; g.fillRect(13, 13, 2, 2);
  g.fillStyle = R.jade[3]; g.fillRect(5, 20, 1, 1); g.fillRect(22, 7, 1, 1);
}

function buildStar(g, enemy) {
  const rp = enemy ? R.crimson : R.gold;
  star4Px(g, 13, 13, 12, 12, 3, rp[2]);
  star4Px(g, 13, 13, 10, 10, 5, rp[3]);
  star4Px(g, 13, 13, 7, 7, 2, rp[4]);
  discPx(g, 13, 13, 3, 3, rp[5]);
  g.fillStyle = R.paper[5]; g.fillRect(12, 12, 2, 2);
  g.fillStyle = rp[3]; g.fillRect(5, 5, 1, 1); g.fillRect(20, 5, 1, 1); g.fillRect(5, 20, 1, 1); g.fillRect(20, 20, 1, 1);
}

function buildBossOrb(g) {
  ringPx(g, 20, 20, 15.5, 2.4, R.violet[2], 1);
  arcPx(g, 20, 20, 15.5, -2.9, -1.7, 2, R.violet[4], 1);
  discPx(g, 20, 20, 12, 12, R.violet[2]);
  discPx(g, 20, 20, 10.4, 10.4, R.violet[1]);
  arcPx(g, 20, 20, 9.4, -2.8, -1.7, 2, R.violet[4], 1);
  arcPx(g, 20, 20, 9.4, 0.3, 1.0, 1, R.violet[3], 1);
  discPx(g, 20, 20, 6.4, 6.4, R.crimson[2]);
  discPx(g, 20, 20, 4.6, 4.6, R.crimson[4]);
  g.fillStyle = INK0; g.fillRect(19, 12, 2, 16); g.fillRect(18, 15, 4, 10); g.fillRect(19, 13, 2, 14);
  g.fillStyle = R.paper[4]; g.fillRect(15, 15, 2, 2); g.fillRect(24, 15, 1, 1);
  for (const [dx, dy] of [[14, 14], [26, 14], [14, 26], [26, 26]]) {
    diamondPx(g, dx, dy, 1, R.violet[4]);
  }
}

function buildBellWave(g) {
  const era = (r, th, col, hi) => {
    arcPx(g, 3, 26, r, -0.98, 0.98, th, col, 1);
    if (hi) arcPx(g, 3, 26, r + 1, -0.72, 0.72, Math.max(1, th - 2), hi, 1);
  };
  era(22, 5, R.gold[2], R.gold[3]);
  era(16, 4, R.gold[3], R.gold[4]);
  era(10, 3, R.gold[4], R.gold[5]);
  era(5, 2, R.gold[5], null);
  // clapper glint
  discPx(g, 8, 26, 2.6, 2.6, R.gold[4]); g.fillStyle = R.paper[5]; g.fillRect(7, 25, 2, 2);
  // little bell note sparkles
  g.fillStyle = R.paper[4]; g.fillRect(29, 12, 2, 2); g.fillRect(24, 40, 1, 2); g.fillRect(30, 36, 1, 1);
  g.fillStyle = R.gold[4]; g.fillRect(31, 20, 1, 1); g.fillRect(20, 9, 1, 1);
}

function buildShade(g) {
  fillPolyPx(g, [1, 12, 6, 8, 15, 4, 30, 12, 15, 20, 6, 16], R.violet[1]);
  fillPolyPx(g, [6, 12, 12, 9, 18, 7, 27, 12, 18, 17, 12, 15], R.violet[2]);
  linePx(g, 15, 4, 30, 12, 2, R.violet[3]);
  linePx(g, 15, 20, 29, 13, 1, R.violet[2]);
  g.fillStyle = R.crimson[4]; g.fillRect(21, 9, 3, 2); g.fillRect(21, 14, 3, 2);
  g.fillStyle = R.paper[4]; g.fillRect(22, 9, 1, 1); g.fillRect(22, 14, 1, 1);
  g.fillStyle = R.violet[2]; g.fillRect(0, 10, 1, 4); g.fillRect(3, 5, 1, 1); g.fillRect(3, 19, 1, 1);
  g.fillStyle = R.crimson[3]; g.fillRect(2, 12, 2, 1);
}

function ensureArt() {
  if (_artBuilt || !hasDOM) return;
  _artBuilt = true;
  _sprites.blade = mkSprite(38, 30, 16, 15, (g) => buildBlade(g, false));
  _sprites.bladeInk = mkSprite(38, 30, 16, 15, (g) => buildBlade(g, true));
  _sprites.ember = mkSprite(28, 22, 13, 11, (g) => buildEmber(g, true));
  _sprites.emberP = mkSprite(28, 22, 13, 11, (g) => buildEmber(g, false));
  _sprites.ink = mkSprite(26, 26, 13, 13, buildInk);
  _sprites.wave = mkSprite(42, 36, 16, 18, (g) => buildWave(g, false));
  _sprites.waveEnemy = mkSprite(42, 36, 16, 18, (g) => buildWave(g, true));
  _sprites.tide = mkSprite(64, 50, 25, 26, buildTide);
  _sprites.needle = mkSprite(46, 16, 12, 8, buildNeedle);
  _sprites.cinder = mkSprite(28, 22, 13, 11, (g) => buildCinder(g, false));
  _sprites.cinderEnemy = mkSprite(28, 22, 13, 11, (g) => buildCinder(g, true));
  _sprites.mirrorBlade = mkSprite(40, 28, 15, 14, (g) => buildMirror(g, false));
  _sprites.mirrorInk = mkSprite(40, 28, 15, 14, (g) => buildMirror(g, true));
  _sprites.feather = mkSprite(42, 26, 16, 13, buildFeather);
  _sprites.lotusSeed = mkSprite(30, 30, 15, 15, (g) => buildLotusSeed(g, false));
  _sprites.lotusSeedEnemy = mkSprite(30, 30, 15, 15, (g) => buildLotusSeed(g, true));
  _sprites.star = mkSprite(28, 28, 14, 14, (g) => buildStar(g, false));
  _sprites.starEnemy = mkSprite(28, 28, 14, 14, (g) => buildStar(g, true));
  _sprites.bossOrb = mkSprite(42, 42, 21, 21, buildBossOrb);
  _sprites.bellWave = mkSprite(40, 54, 18, 27, buildBellWave);
  _sprites.shade = mkSprite(42, 26, 16, 13, buildShade);
}

// =====================================================================================
// TELEGRAPHS (contract §5/§7: gold = parry, teal = ink/dodge-or-deflect, red hatched = dodge-only AOE,
// petal = friendly mark, white/gold = special). Always drawn under actors in drawUnder().
// =====================================================================================
const TG = [
  { ramp: R.gold,    main: R.gold[3],    light: R.gold[4],    hot: R.gold[5],    deep: R.gold[2],    fill: R.gold[3],    glow: 2 },
  { ramp: R.teal,    main: R.teal[3],    light: R.teal[4],    hot: R.teal[5],    deep: R.teal[2],    fill: R.teal[3],    glow: 9 },
  { ramp: R.crimson, main: R.crimson[3], light: R.crimson[4], hot: R.crimson[5], deep: R.crimson[2], fill: R.crimson[3], glow: 8 },
  { ramp: R.petal,   main: R.petal[3],   light: R.petal[4],   hot: R.petal[5],   deep: R.petal[2],   fill: R.petal[3],   glow: 0 },
  { ramp: R.paper,   main: R.paper[3],   light: R.gold[4],    hot: R.paper[5],   deep: R.gold[3],    fill: R.gold[3],    glow: 6 },
];

function tgOrn(ctx, x, y, st, alpha, big) {
  const s = big ? 3 : 2;
  diamondPx(ctx, x, y, s + 1, INK0, 0.62 * alpha);
  diamondPx(ctx, x, y, s, st.main, alpha);
  diamondPx(ctx, x, y, 0, st.hot, alpha);
}

// parry glyph: gold diamond ring with an upright blade + notch (reads as "guard here")
function glyphParry(ctx, x, y, st, alpha, big) {
  x = Math.round(x); y = Math.round(y);
  const s = big ? 9 : 7;
  const pa = ctx.globalAlpha, pf = ctx.fillStyle;
  ctx.globalAlpha = alpha;
  diamondPx(ctx, x, y, s + 1, INK0, 0.6);
  diamondPx(ctx, x, y, s, st.main, 1);
  diamondPx(ctx, x, y, s - 2, st.deep, 1);
  diamondPx(ctx, x, y, s - 3, INK1, 0.92);
  // blade
  ctx.fillStyle = st.hot;
  ctx.fillRect(x - 1, y - s + 3, 2, s + 2);
  ctx.fillRect(x - 1, y - s + 2, 1, 1);
  ctx.fillStyle = R.paper[5];
  ctx.fillRect(x - 1, y - s + 4, 1, 2);
  ctx.fillStyle = st.light;
  ctx.fillRect(x - 3, y + 2, 6, 1);
  ctx.fillStyle = st.main;
  ctx.fillRect(x - 1, y + 3, 2, 1);
  // side notch sparks
  ctx.fillStyle = st.hot;
  ctx.fillRect(x - s + 1, y - 1, 1, 2); ctx.fillRect(x + s - 1, y - 1, 1, 2);
  ctx.globalAlpha = pa; ctx.fillStyle = pf;
}

const _tgA = { fillA: 0, sweepA: 0, edgeA: 0, th: 2, flick: 0, urgent: 0 };

function tgPrep(tg, k, time, out) {
  const urgent = k > 0.76 ? clamp((k - 0.76) / 0.14, 0, 1) : 0;
  const flick = urgent > 0 ? 0.5 + 0.5 * Math.sin(time * 36 + (tg.x + tg.y) * 0.07) : 0;
  out.urgent = urgent; out.flick = flick;
  out.fillA = 0.10 + 0.12 * k + 0.08 * urgent * flick;
  out.sweepA = 0.26 + 0.24 * k + 0.14 * urgent * flick;
  // teal ink lanes are the most numerous — keep them slightly lighter so three
  // overlapping lanes never bury Hina or the floor.
  if (tg.glow === 9) { out.fillA *= 0.46; out.sweepA *= 0.46; }
  out.edgeA = 0.72 + 0.26 * Math.min(1, urgent * flick + k * 0.2);
  if (tg.glow === 9) out.edgeA *= 0.86;
  out.th = (urgent > 0.4 && flick > 0.55) ? 3 : 2;
}

function hatchInDisc(ctx, x, y, r, spacing, th, col, alpha, dir, shift) {
  if (r < 5) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  hatchLines(ctx, x - r, y - r, x + r, y + r, spacing, th, col, alpha, dir, shift);
  ctx.restore();
}

function dodgeChevron(ctx, cx, cy, ux, uy, s, col, alpha, th) {
  // chevron pointing along (ux,uy)
  const nx = -uy, ny = ux;
  linePx(ctx, cx - ux * s * 0.9 + nx * s, cy - uy * s * 0.9 + ny * s, cx + ux * s * 0.2, cy + uy * s * 0.2, th, col, alpha);
  linePx(ctx, cx - ux * s * 0.9 - nx * s, cy - uy * s * 0.9 - ny * s, cx + ux * s * 0.2, cy + uy * s * 0.2, th, col, alpha);
  linePx(ctx, cx - ux * s * 0.2 + nx * s * 0.7, cy - uy * s * 0.2 + ny * s * 0.7, cx + ux * s * 0.9, cy + uy * s * 0.9, th, col, alpha);
  linePx(ctx, cx - ux * s * 0.2 - nx * s * 0.7, cy - uy * s * 0.2 - ny * s * 0.7, cx + ux * s * 0.9, cy + uy * s * 0.9, th, col, alpha);
}

function tgLine(ctx, tg, k, st, time) {
  let a = Math.max(10, +tg.a || 60);
  // a lane stub shorter than its own width reads as a floating plaque — draw
  // short lanes at least 150 px long and keep them lane-shaped
  if (a < 150) a = 150;
  let b = Math.max(4, +tg.b || 14);
  if (b > a * 0.28) b = Math.max(4, a * 0.28);
  let dx = +tg.ax || 1, dy = +tg.ay || 0; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const nx = -dy, ny = dx, x = +tg.x, y = +tg.y;
  const A = _tgA, fillA = A.fillA, edgeA = A.edgeA, urgent = A.urgent, flick = A.flick;
  const ex = x + dx * a, ey = y + dy * a;
  const c0x = x + nx * b, c0y = y + ny * b, c1x = ex + nx * b, c1y = ey + ny * b;
  const c2x = ex - nx * b, c2y = ey - ny * b, c3x = x - nx * b, c3y = y - ny * b;
  const bx = b + 2.5, x0 = x - dx * 1.5, y0 = y - dy * 1.5, x1 = ex + dx * 1.5, y1 = ey + dy * 1.5;
  fillPolyPx(ctx, [x0 + nx * bx, y0 + ny * bx, x1 + nx * bx, y1 + ny * bx, x1 - nx * bx, y1 - ny * bx, x0 - nx * bx, y0 - ny * bx], INK0, 0.42);
  fillPolyPx(ctx, [c0x, c0y, c1x, c1y, c2x, c2y, c3x, c3y], st.fill, fillA);
  const sl = a * k;
  if (sl > 1) {
    const sx = x + dx * sl, sy = y + dy * sl;
    fillPolyPx(ctx, [c0x, c0y, sx + nx * (b - 1), sy + ny * (b - 1), sx - nx * (b - 1), sy - ny * (b - 1), c3x, c3y], st.light, A.sweepA);
    linePx(ctx, sx + nx * b, sy + ny * b, sx - nx * b, sy - ny * b, 2, st.hot, 0.95);
    linePx(ctx, sx + dx * 2 + nx * b * 0.7, sy + dy * 2 + ny * b * 0.7, sx + dx * 2 - nx * b * 0.7, sy + dy * 2 - ny * b * 0.7, 1, st.light, 0.7);
  }
  if (tg.style === 1) {
    for (let r = 0; r < 3; r++) {
      const off = (r - 1) * b * 0.5, ph = time * 7 + r * 2.1 + x * 0.03;
      let px = x, py = y;
      for (let s = 1; s <= 10; s++) {
        const u = s / 10, w = Math.sin(u * 11 + ph) * Math.min(3, b * 0.22);
        const qx = x + dx * a * u + nx * (off + w), qy = y + dy * a * u + ny * (off + w);
        linePx(ctx, px, py, qx, qy, 1, r === 1 ? st.light : st.main, 0.6);
        px = qx; py = qy;
      }
    }
  } else if (tg.style === 2) {
    ctx.save();
    ctx.beginPath(); ctx.moveTo(c0x, c0y); ctx.lineTo(c1x, c1y); ctx.lineTo(c2x, c2y); ctx.lineTo(c3x, c3y); ctx.closePath(); ctx.clip();
    const sh = (time * 12) % 10;
    for (let d = -2 * b; d < a + 2 * b; d += 10) {
      const ox = x + dx * (d - sh), oy = y + dy * (d - sh);
      linePx(ctx, ox + nx * b * 1.3 + dx * b * 0.9, oy + ny * b * 1.3 + dy * b * 0.9, ox - nx * b * 1.3 - dx * b * 0.9, oy - ny * b * 1.3 - dy * b * 0.9, 2, st.light, 0.34);
    }
    ctx.restore();
    const cn = Math.max(1, Math.floor(a / 46));
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < cn; i++) {
        const u = (i + 0.5) / cn;
        const cx = x + dx * a * u + nx * side * (b + 9), cy = y + dy * a * u + ny * side * (b + 9);
        const pulse = 0.4 + 0.55 * (0.5 + 0.5 * Math.sin(time * 9 - i * 1.4));
        dodgeChevron(ctx, cx, cy, nx * side, ny * side, 4.5, st.hot, 0.9 * pulse, 2);
      }
    }
  } else if (tg.style === 0) {
    const step = 22; const n = Math.max(1, Math.floor(a / step));
    for (let i = 1; i <= n; i++) {
      const u = i / (n + 0.5);
      diamondPx(ctx, x + dx * a * u, y + dy * a * u, 1, st.light, 0.72);
    }
  } else if (tg.style === 3) {
    const n = Math.max(2, Math.floor(a / 30));
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      stampMask(ctx, M_PETAL, x + dx * a * u + nx * Math.sin(i * 2.3 + time) * b * 0.35, y + dy * a * u + ny * Math.sin(i * 2.3 + time) * b * 0.35, Math.atan2(dy, dx) + i * 1.3, st.ramp, 3, 0.85, 1.4, 0);
    }
  } else if (tg.style === 4) {
    linePx(ctx, x, y, x + dx * a, y + dy * a, 1, st.hot, 0.55);
  }
  // borders
  const th = A.th;
  linePx(ctx, c0x, c0y, c1x, c1y, th, st.main, edgeA);
  linePx(ctx, c3x, c3y, c2x, c2y, th, st.main, edgeA);
  linePx(ctx, c1x, c1y, c2x, c2y, th, st.main, edgeA);
  linePx(ctx, c0x, c0y, c1x, c1y, 1, st.hot, 0.5);
  linePx(ctx, c3x, c3y, c2x, c2y, 1, st.hot, 0.5);
  // arrow head at far end
  fillPolyPx(ctx, [c1x + nx * 6, c1y + ny * 6, ex + dx * 13, ey + dy * 13, c2x - nx * 6, c2y - ny * 6, ex + dx * 6, ey + dy * 6], INK0, 0.5);
  fillPolyPx(ctx, [c1x + nx * 3, c1y + ny * 3, ex + dx * 10, ey + dy * 10, c2x - nx * 3, c2y - ny * 3, ex + dx * 4, ey + dy * 4], st.main, 0.96);
  if (urgent > 0) fillPolyPx(ctx, [c1x + nx, c1y + ny, ex + dx * 8, ey + dy * 8, c2x - nx, c2y - ny, ex + dx * 3, ey + dy * 3], st.hot, 0.45 + 0.5 * flick);
  // corner ornaments
  tgOrn(ctx, c0x + nx * 4, c0y + ny * 4, st, edgeA, false);
  tgOrn(ctx, c3x - nx * 4, c3y - ny * 4, st, edgeA, false);
  tgOrn(ctx, c1x + nx * 4, c1y + ny * 4, st, edgeA, urgent > 0.5 && flick > 0.5);
  tgOrn(ctx, c2x - nx * 4, c2y - ny * 4, st, edgeA, urgent > 0.5 && flick > 0.5);
  if (tg.style === 0 || tg.style === 4) {
    const gu = 0.64;
    glyphParry(ctx, x + dx * a * gu, y + dy * a * gu, st, 0.95, true);
  }
}

function tgCircle(ctx, tg, k, st, time) {
  const r = Math.max(6, +tg.a || 30), x = +tg.x, y = +tg.y;
  const A = _tgA, fillA = A.fillA, edgeA = A.edgeA, urgent = A.urgent, flick = A.flick;
  const style = tg.style | 0;
  discPx(ctx, x, y, r + 2.5, r + 2.5, INK0, 0.40);
  discPx(ctx, x, y, r, r, st.fill, fillA);
  const rk = r * clamp(k, 0.03, 1);
  discPx(ctx, x, y, rk, rk, st.light, A.sweepA);
  if (style === 2) {
    hatchInDisc(ctx, x, y, r - 1, 9, 2, st.light, 0.30, 1, time * 12 % 9);
    // big X mark
    const d = r * 0.38, al = 0.32 + 0.2 * urgent * flick;
    linePx(ctx, x - d, y - d, x + d, y + d, 3, st.light, al);
    linePx(ctx, x + d, y - d, x - d, y + d, 3, st.light, al);
    // outward dodge chevrons at 4 cardinals with travelling pulse
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + TAU / 8;
      const pulse = 0.35 + 0.6 * (0.5 + 0.5 * Math.sin(time * 9 + i * 1.57));
      dodgeChevron(ctx, x + Math.cos(a) * (r + 11), y + Math.sin(a) * (r + 11), Math.cos(a), Math.sin(a), 5.5, st.hot, 0.92 * pulse, 2);
    }
  } else if (style === 1) {
    for (let j = 0; j < 3; j++) {
      const rr = r * (0.34 + j * 0.24);
      arcPx(ctx, x, y, rr, 0, TAU, 2, st.light, 0.5, 1, Math.round(rr * (0.35 + 0.08 * j)), time * 14 * (j % 2 ? -1 : 1));
      arcPx(ctx, x, y, rr + 2, 0, TAU, 1, st.main, 0.45, 1, Math.round(rr * (0.2 + 0.05 * j)), -time * 9 * (j % 2 ? -1 : 1));
    }
    for (let j = 0; j < 7; j++) {
      const a = time * 0.8 + j * TAU / 7, rr = r * (0.72 + 0.1 * Math.sin(time * 3 + j));
      diamondPx(ctx, x + Math.cos(a) * rr, y + Math.sin(a) * rr, 1, st.hot, 0.7);
    }
  } else if (style === 3) {
    // six-petal flower mark (round, benevolent)
    const rot = time * 0.35 + (tg.x + tg.y) * 0.01;
    for (let j = 0; j < 6; j++) {
      const a = j * TAU / 6 + rot;
      bloomPetal(ctx, x + Math.cos(a) * r * 0.12, y + Math.sin(a) * r * 0.12, a, r * 0.66, r * 0.22, st.ramp, 0.92);
    }
    discPx(ctx, x, y, r * 0.13, r * 0.13, st.hot, 0.9);
    arcPx(ctx, x, y, r * 0.8, -time * 0.5, -time * 0.5 + TAU * 0.72, 2, st.light, 0.6, 1, 0, 0);
  } else if (style === 0) {
    // cardinal blade-notches pointing inward (guard motif)
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4, c = Math.cos(a), s = Math.sin(a);
      const px = x + c * r, py = y + s * r;
      const nx = -s, ny = c;
      fillPolyPx(ctx, [px - nx * 5, py - ny * 5, px - c * 7, py - s * 7, px + nx * 5, py + ny * 5], st.main, 0.95);
      linePx(ctx, px - nx * 2, py - ny * 2, px - c * 6, py - s * 6, 1, st.hot, 0.8);
    }
  } else if (style === 4) {
    arcPx(ctx, x, y, r * 0.82, 0, TAU, 2, st.light, 0.6, 1, Math.round(r * 0.3), time * 16);
    arcPx(ctx, x, y, r * 0.6, 0, TAU, 1, st.hot, 0.6, 1, Math.round(r * 0.2), -time * 12);
  }
  // sweep front ring
  ringPx(ctx, x, y, rk, 2, st.hot, 0.92);
  // borders
  ringPx(ctx, x, y, r + 1, 2, INK0, 0.5);
  ringPx(ctx, x, y, r, A.th, st.main, edgeA);
  ringPx(ctx, x, y, r - 2.5, 1, st.hot, 0.55);
  // ornaments
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4 + TAU / 8;
    tgOrn(ctx, x + Math.cos(a) * (r + 8), y + Math.sin(a) * (r + 8), st, edgeA, false);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4;
    tgOrn(ctx, x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6), st, edgeA, urgent > 0.5 && flick > 0.5);
  }
  if (style === 0 || style === 4) glyphParry(ctx, x, y, st, 0.95, r >= 26);
}

function tgCone(ctx, tg, k, st, time) {
  const range = Math.max(12, +tg.a || 60), half = clamp(+tg.b || 0.6, 0.08, Math.PI);
  const x = +tg.x, y = +tg.y, aim = Math.atan2(+tg.ay || 0, +tg.ax || 1);
  const A = _tgA, fillA = A.fillA, edgeA = A.edgeA, urgent = A.urgent, flick = A.flick;
  const style = tg.style | 0;
  const steps = Math.max(6, Math.ceil(half * 2 * range / 7));
  const wedge = (rad, ha, out) => {
    out.length = 0; out.push(x, y);
    for (let i = 0; i <= steps; i++) { const a = aim - ha + (2 * ha) * (i / steps); out.push(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  };
  const P = _tgPts;
  wedge(range + 3, half + 0.03, P);
  fillPolyPx(ctx, P, INK0, 0.42);
  wedge(range, half, P);
  fillPolyPx(ctx, P, st.fill, fillA);
  const rk = range * clamp(k, 0.03, 1);
  wedge(rk, half, P);
  fillPolyPx(ctx, P, st.light, A.sweepA);
  if (style === 2) {
    ctx.save();
    ctx.beginPath(); ctx.moveTo(P[0], P[1]); for (let i = 2; i < P.length; i += 2) ctx.lineTo(P[i], P[i + 1]); ctx.closePath(); ctx.clip();
    const c = Math.cos(aim), s = Math.sin(aim), sh = (time * 12) % 10;
    for (let d = -range; d < range + 10; d += 10) {
      const ox = x + c * (d - sh), oy = y + s * (d - sh);
      linePx(ctx, ox + c * range * 0.5 - s * range, oy + s * range * 0.5 + c * range, ox - c * range * 0.5 + s * range, oy - s * range * 0.5 - c * range, 2, st.light, 0.32);
    }
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const a = aim + (i - 1) * half * 0.62, c = Math.cos(a), s = Math.sin(a);
      const pulse = 0.35 + 0.6 * (0.5 + 0.5 * Math.sin(time * 9 - i * 1.3));
      dodgeChevron(ctx, x + c * (range + 12), y + s * (range + 12), c, s, 5.5, st.hot, 0.92 * pulse, 2);
    }
  } else if (style === 1) {
    for (let j = 1; j <= 3; j++) {
      const rr = range * j / 4;
      arcPx(ctx, x, y, rr, aim - half + 0.04, aim + half - 0.04, 2, st.light, 0.55, 1, Math.round(rr * 0.4), time * 10 * (j % 2 ? 1 : -1));
    }
  } else if (style === 3) {
    for (let i = 0; i < 5; i++) {
      const a = aim + (i - 2) * half * 0.36, rr = range * (0.42 + 0.16 * (i % 2) + 0.06 * Math.sin(time * 2 + i));
      stampMask(ctx, M_PETAL, x + Math.cos(a) * rr, y + Math.sin(a) * rr, a + Math.PI / 2 + i, st.ramp, 3, 0.92, 2.2, 0);
    }
  } else if (style === 0) {
    // range ticks on the aim axis
    for (let i = 1; i <= 3; i++) {
      const px = x + Math.cos(aim) * range * i / 4, py = y + Math.sin(aim) * range * i / 4;
      const c = Math.cos(aim), s = Math.sin(aim);
      linePx(ctx, px - s * 4, py + c * 4, px + s * 4, py - c * 4, 1, st.light, 0.6);
    }
  }
  // sweep front arc
  arcPx(ctx, x, y, rk, aim - half, aim + half, 2, st.hot, 0.95);
  // borders
  const e0x = x + Math.cos(aim - half) * range, e0y = y + Math.sin(aim - half) * range;
  const e1x = x + Math.cos(aim + half) * range, e1y = y + Math.sin(aim + half) * range;
  linePx(ctx, x, y, e0x, e0y, A.th + 1, INK0, 0.45); linePx(ctx, x, y, e1x, e1y, A.th + 1, INK0, 0.45);
  arcPx(ctx, x, y, range + 1.2, aim - half, aim + half, A.th + 1, INK0, 0.42);
  linePx(ctx, x, y, e0x, e0y, A.th, st.main, edgeA);
  linePx(ctx, x, y, e1x, e1y, A.th, st.main, edgeA);
  arcPx(ctx, x, y, range, aim - half, aim + half, A.th, st.main, edgeA);
  arcPx(ctx, x, y, range - 3, aim - half * 0.86, aim + half * 0.86, 1, st.hot, 0.55);
  // ornaments at the arc ends + mid
  tgOrn(ctx, e0x, e0y, st, edgeA, urgent > 0.5 && flick > 0.5);
  tgOrn(ctx, e1x, e1y, st, edgeA, urgent > 0.5 && flick > 0.5);
  tgOrn(ctx, x + Math.cos(aim) * (range + 5), y + Math.sin(aim) * (range + 5), st, edgeA, false);
  if (style === 0 || style === 4) {
    const gr = range * 0.6;
    glyphParry(ctx, x + Math.cos(aim) * gr, y + Math.sin(aim) * gr, st, 0.95, range >= 46);
  }
}
const _tgPts = [];

function tgRing(ctx, tg, k, st, time) {
  const a = Math.max(8, +tg.a || 60);
  const b = clamp(+tg.b || 0, 0, a - 3);
  const x = +tg.x, y = +tg.y;
  const A = _tgA, fillA = A.fillA, edgeA = A.edgeA, urgent = A.urgent, flick = A.flick;
  const style = tg.style | 0;
  const band = a - b, mid = (a + b) / 2, hb = band / 2;
  // dark underlay
  ringPx(ctx, x, y, mid + 1, hb + 3, INK0, 0.38);
  // base band fill
  ringPx(ctx, x, y, mid, hb, st.fill, fillA);
  // ink ripple / hatch interiors within band
  if (style === 1) {
    for (let j = 0; j < 2; j++) {
      const rr = b + band * (0.35 + j * 0.34);
      arcPx(ctx, x, y, rr, 0, TAU, 2, st.light, 0.5, 1, Math.round(rr * 0.34), time * 13 * (j ? -1 : 1));
    }
  } else if (style === 2) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, a, 0, TAU); ctx.moveTo(x + b, y); ctx.arc(x, y, b, 0, TAU, true);
    ctx.clip('evenodd');
    hatchLines(ctx, x - a, y - a, x + a, y + a, 9, 2, st.light, 0.34, 1, time * 12 % 9);
    ctx.restore();
    // outward dodge chevrons, travelling wave around the rim
    for (let i = 0; i < 8; i++) {
      const ang = i * TAU / 8 + TAU / 16, c = Math.cos(ang), s = Math.sin(ang);
      const pulse = 0.3 + 0.65 * (0.5 + 0.5 * Math.sin(time * 9 - i * 0.9));
      dodgeChevron(ctx, x + c * (a + 11), y + s * (a + 11), c, s, 5.5, st.hot, 0.92 * pulse, 2);
    }
  } else if (style === 3) {
    const rot = time * 0.4;
    for (let i = 0; i < 8; i++) {
      const ang = i * TAU / 8 + rot, rr = b + band * 0.22;
      bloomPetal(ctx, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr, ang, band * 0.72, band * 0.2, st.ramp, 0.92);
    }
  } else if (style === 0) {
    // radial ticks within band
    for (let i = 0; i < 12; i++) {
      const ang = i * TAU / 12, c = Math.cos(ang), s = Math.sin(ang);
      linePx(ctx, x + c * (b + band * 0.25), y + s * (b + band * 0.25), x + c * (a - band * 0.25), y + s * (a - band * 0.25), 1, st.light, 0.55);
    }
  }
  // sweep fill from inner b outward to a
  const rk = b + band * clamp(k, 0, 1);
  if (rk - b > 1) ringPx(ctx, x, y, (b + rk) / 2, (rk - b) / 2, st.light, A.sweepA);
  // sweep front
  ringPx(ctx, x, y, rk, 2, st.hot, 0.95);
  // borders
  ringPx(ctx, x, y, a + 1, 2, INK0, 0.5);
  ringPx(ctx, x, y, a, A.th, st.main, edgeA);
  ringPx(ctx, x, y, a - 2.5, 1, st.hot, 0.55);
  arcPx(ctx, x, y, b, 0, TAU, 2, st.main, edgeA * 0.9, 1, Math.round(Math.max(6, b * 0.45)), time * 10);
  // ornaments
  for (let i = 0; i < 4; i++) {
    const ang = i * TAU / 4 + TAU / 8;
    tgOrn(ctx, x + Math.cos(ang) * (a + 8), y + Math.sin(ang) * (a + 8), st, edgeA, false);
  }
  for (let i = 0; i < 4; i++) {
    const ang = i * TAU / 4;
    tgOrn(ctx, x + Math.cos(ang) * (a + 6), y + Math.sin(ang) * (a + 6), st, edgeA, urgent > 0.5 && flick > 0.5);
  }
  if (style === 0 || style === 4) glyphParry(ctx, x, y, st, 0.95, a >= 50);
}

function tgColumn(ctx, tg, k, st, time) {
  const a = Math.max(8, +tg.a || 30), x = +tg.x, y = +tg.y;
  const A = _tgA, fillA = A.fillA, edgeA = A.edgeA, urgent = A.urgent, flick = A.flick;
  const style = tg.style | 0;
  // ground seal (reuse circle grammar)
  discPx(ctx, x, y, a + 2.5, a + 2.5, INK0, 0.40);
  discPx(ctx, x, y, a, a, st.fill, fillA);
  const rk = a * clamp(k, 0.03, 1);
  discPx(ctx, x, y, rk, rk, st.light, A.sweepA);
  if (style === 2) hatchInDisc(ctx, x, y, a - 1, 9, 2, st.light, 0.34, 1, time * 12 % 9);
  if (style === 1) {
    for (let j = 0; j < 2; j++) arcPx(ctx, x, y, a * (0.45 + j * 0.3), 0, TAU, 2, st.light, 0.5, 1, Math.round(a * 0.4), time * 12 * (j ? -1 : 1));
  }
  ringPx(ctx, x, y, rk, 2, st.hot, 0.92);
  ringPx(ctx, x, y, a + 1, 2, INK0, 0.5);
  ringPx(ctx, x, y, a, A.th, st.main, edgeA);
  ringPx(ctx, x, y, a - 2.5, 1, st.hot, 0.55);
  for (let i = 0; i < 4; i++) {
    const ang = i * TAU / 4 + TAU / 8;
    tgOrn(ctx, x + Math.cos(ang) * (a + 8), y + Math.sin(ang) * (a + 8), st, edgeA, false);
  }
  if (style === 0 || style === 4) glyphParry(ctx, x, y, st, 0.95, a >= 24);
  // sky beam rising from the ground seal up through the top of the screen
  const H = clamp(y + 10, 130, 270) * easeOut2(clamp(k * 1.15, 0, 1));
  if (H < 4) return;
  const wob = 1 + 0.05 * Math.sin(time * 18 + x * 0.1);
  const wOut = (a * (0.78 + 0.3 * k) + 5) * wob + 3 * urgent * flick;
  const segs = 7;
  const boost = 0.72 + 0.28 * k + 0.22 * urgent * flick;
  for (let j = 0; j < segs; j++) {
    const y1 = y - H * (j / segs), y0 = y - H * ((j + 1) / segs), yy = Math.round(y0), hh = Math.max(1, Math.round(y1 - y0));
    const fall = 1 - (j / segs) * 0.72;
    const wj = wOut;
    const al = boost * fall;
    ctx.fillStyle = st.main; ctx.globalAlpha = Math.min(1, al * 0.58); ctx.fillRect(Math.round(x - wj), yy, Math.round(wj * 2), hh + 1);
    ctx.fillStyle = st.light; ctx.globalAlpha = Math.min(1, al * 0.85); ctx.fillRect(Math.round(x - wj * 0.62), yy, Math.round(wj * 1.24), hh + 1);
    ctx.fillStyle = st.hot; ctx.globalAlpha = Math.min(1, al * 1.02); ctx.fillRect(Math.round(x - wj * 0.26), yy, Math.max(3, Math.round(wj * 0.52)), hh + 1);
    ctx.fillStyle = INK0; ctx.globalAlpha = 0.42; ctx.fillRect(Math.round(x - wj) - 2, yy, 2, hh + 1); ctx.fillRect(Math.round(x + wj), yy, 2, hh + 1);
  }
  ctx.globalAlpha = 1;
  // rising streaks
  ctx.fillStyle = st.hot;
  for (let i = 0; i < 6; i++) {
    const ph = ((time * 130 + i * 61.7) % H);
    const sx = x + (hash1(i * 13 + 5) * 2 - 1) * wOut * 0.6;
    const len = 12 + hash1(i * 7 + 1) * 16;
    ctx.globalAlpha = 0.7 * (1 - ph / H);
    ctx.fillRect(Math.round(sx), Math.round(y - ph - len), 2, Math.round(len));
  }
  // base swirl arcs
  ctx.globalAlpha = 1;
  arcPx(ctx, x, y, a + 4, time * 4, time * 4 + 1.2, 2, st.light, 0.8, 1, Math.round((a + 4) * 0.6), 0);
  arcPx(ctx, x, y, a + 4, time * 4 + Math.PI, time * 4 + Math.PI + 1.2, 2, st.light, 0.8, 1, Math.round((a + 4) * 0.6), 0);
  ctx.globalAlpha = 1;
}

function drawTelegraphs(ctx, state, time) {
  const list = state && state.telegraphs;
  if (!list || !list.length) return;
  for (let i = 0; i < list.length; i++) {
    const tg = list[i];
    if (!tg || tg.active === 0) continue;
    const st = TG[tg.style | 0] || TG[0];
    const dur = tg.dur > 0 ? tg.dur : 0.6;
    const k = clamp((tg.t || 0) / dur, 0, 1);
    tgPrep(tg, k, time, _tgA);
    const shape = tg.shape | 0;
    if (shape === 1) tgCircle(ctx, tg, k, st, time);
    else if (shape === 0) tgLine(ctx, tg, k, st, time);
    else if (shape === 2) tgCone(ctx, tg, k, st, time);
    else if (shape === 3) tgRing(ctx, tg, k, st, time);
    else if (shape === 4) tgColumn(ctx, tg, k, st, time);
    else tgCircle(ctx, tg, k, st, time);
  }
  ctx.globalAlpha = 1;
}

// =====================================================================================
// ZONES (kinds 0 ink pool, 1 fire, 2 foxfire, 3 lotus, 4 sanctum, 5 heal, 6 slow, 7 quake)
// =====================================================================================
const ZONE_SQ = 0.86; // decorative floor squash for pools/rings (hit regions stay true circles)

// bright-at-base pixel flame: 3 nested layers, sways and flickers. h = full height px, w = base half-width.
function flamePx(ctx, x, y, w, h, cols, time, seed, alpha) {
  if (h < 2 || w < 1) return;
  const prevA = ctx.globalAlpha;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  x = Math.round(x); y = Math.round(y);
  for (let l = 0; l < 3; l++) {
    const ws = l === 0 ? 1 : l === 1 ? 0.68 : 0.4;
    const hs = l === 0 ? 1 : l === 1 ? 0.82 : 0.6;
    ctx.fillStyle = cols[l];
    const hh = Math.max(2, Math.round(h * hs * (0.9 + 0.14 * Math.sin(time * 13 + seed * 2.7 + l * 1.3))));
    const ww = w * ws;
    for (let iy = 0; iy < hh; iy++) {
      const u = iy / hh;
      const prof = u < 0.28 ? 0.5 + 0.5 * (u / 0.28) : Math.pow(1 - (u - 0.28) / 0.72, 0.75);
      const sway = Math.sin(time * 7.5 + seed + u * 3.1 - l * 0.4) * ww * 0.55 * u * u + Math.sin(time * 15 + seed * 3 + u * 6) * ww * 0.14 * u;
      const half = Math.max(0.6, ww * prof * (1 + 0.1 * Math.sin(time * 19 + seed + u * 5)));
      const px = Math.round(x + sway - half);
      const wd = Math.max(1, Math.round(half * 2));
      ctx.fillRect(px, y - iy, wd, 1);
    }
  }
  // detached tip spark
  if (h > 14) {
    const ph = ((time * 2.2 + seed * 0.37) % 1);
    ctx.fillStyle = cols[2];
    ctx.fillRect(Math.round(x + Math.sin(time * 5 + seed) * w * 0.6), Math.round(y - h - ph * 10), 1, 1);
  }
  if (alpha !== undefined) ctx.globalAlpha = prevA;
}

// radial crack polyline points generated deterministically from seed
function crackLine(seed, r, x, y, n) {
  const rnd = makeRng(seed * 7919 + 17);
  const a0 = rnd() * TAU, pts = [x, y];
  let ang = a0, cx = x, cy = y;
  const len = r * (0.62 + rnd() * 0.38);
  for (let i = 1; i <= n; i++) {
    ang += (rnd() - 0.5) * 0.75;
    cx += Math.cos(ang) * len / n; cy += Math.sin(ang) * len / n;
    pts.push(cx, cy);
  }
  return { pts, rnd, a0, len };
}

function zoneInkPool(ctx, z, f, time) {
  const x = z.x, y = z.y, r = z.r, sq = ZONE_SQ;
  const p = 0.5 + 0.5 * Math.sin(time * 2.2 + x * 0.05);
  discPx(ctx, x, y, r * 1.02, r * 1.02 * sq, INK0, 0.55 * f);
  discPx(ctx, x, y, r * 0.95, r * 0.95 * sq, R.ink[1], 0.86 * f);
  discPx(ctx, x, y - 1, r * 0.8, r * 0.8 * sq, R.ink[2], 0.9 * f);
  discPx(ctx, x - r * 0.1, y - 2, r * 0.52, r * 0.5 * sq, R.steel[1], 0.55 * f);
  // glossy wave highlight
  arcPx(ctx, x, y, r * 0.62, -2.7, -1.75, 2, R.steel[3], 0.5 * f, sq);
  arcPx(ctx, x, y, r * 0.55, 0.4, 0.95, 2, R.steel[2], 0.5 * f, sq);
  // ripples expanding from center
  for (let i = 0; i < 2; i++) {
    const u = ((time * 0.45 + i * 0.5) % 1);
    const rr = r * (0.2 + u * 0.72);
    arcPx(ctx, x, y, rr, 0, TAU, 2, R.teal[3], (1 - u) * 0.55 * f, sq, Math.round(rr * 0.3), time * 6 + i * 9);
  }
  // rim + swirl
  arcPx(ctx, x, y, r * 0.96, 0, TAU, 2, R.teal[3], (0.45 + 0.25 * p) * f, sq, Math.round(r * 0.42), time * 10);
  arcPx(ctx, x, y, r * 0.9, 0, TAU, 1, R.jade[3], 0.5 * f, sq, Math.round(r * 0.25), -time * 7);
  // bubbles
  for (let i = 0; i < 4; i++) {
    const h = hash1(i * 31 + Math.round(x) * 3 + Math.round(y));
    const u = (time * (0.5 + h * 0.4) + h * 3) % 1;
    const bx = x + (hash1(i * 57 + 3) * 2 - 1) * r * 0.6, by = y + (hash1(i * 91 + 7) * 2 - 1) * r * 0.45 * sq;
    const rr = 1 + (1 - u) * 2.6;
    if (u < 0.82) {
      ringPx(ctx, bx, by - u * 5, rr, 1, R.teal[4], 0.75 * f, 1);
      discPx(ctx, bx, by - u * 5, 1, 1, R.teal[4], 0.9 * f);
    } else {
      const burst = (u - 0.82) / 0.18;
      gRingBurst(ctx, bx, by - 5, 2 + burst * 5, R.teal[4], (1 - burst) * 0.8 * f);
    }
  }
}
function gRingBurst(ctx, x, y, r, col, a) {
  arcPx(ctx, x, y, r, 0, TAU, 1, col, a, 1, 3, 0);
}

function zoneFire(ctx, z, f, time) {
  const x = z.x, y = z.y, r = z.r, sq = ZONE_SQ;
  discPx(ctx, x, y, r, r * sq, INK0, 0.55 * f);
  discPx(ctx, x, y, r * 0.9, r * 0.9 * sq, R.verm[0], 0.75 * f);
  discPx(ctx, x, y - 1, r * 0.68, r * 0.66 * sq, R.verm[1], 0.6 * f);
  // ember bed glow
  arcPx(ctx, x, y, r * 0.72, 0, TAU, 2, R.verm[3], 0.75 * f, sq, Math.round(r * 0.36), time * 12);
  arcPx(ctx, x, y, r * 0.86, 0, TAU, 1, R.foxfire[3], 0.7 * f, sq, Math.round(r * 0.24), -time * 9);
  // flames: ring + center
  const n = 7;
  const cols = [R.verm[2], R.foxfire[3], R.gold[4]];
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + time * 0.5 + Math.sin(time * 1.7 + i) * 0.2;
    const rr = r * 0.6;
    const fx = x + Math.cos(a) * rr, fy = y + Math.sin(a) * rr * sq + 4;
    const hh = (20 + 10 * hash1(i * 17 + Math.round(x)) + 5 * Math.sin(time * 9 + i * 1.9)) * clamp(f + 0.15, 0, 1);
    flamePx(ctx, fx, fy, 8.5, hh, cols, time, i * 1.71 + 0.3, f);
  }
  flamePx(ctx, x, y + 6, 13, (34 + 6 * Math.sin(time * 8)) * clamp(f + 0.1, 0, 1), cols, time, 9.2, f);
  // hot inner flame core
  flamePx(ctx, x, y + 5, 5, 16 + 3 * Math.sin(time * 11 + 1), [R.gold[4], R.gold[5], R.paper[5]], time, 3.3, f * 0.9);
}

function zoneFoxfire(ctx, z, f, time) {
  const x = z.x, y = z.y, r = z.r, sq = ZONE_SQ;
  discPx(ctx, x, y, r * 1.04, r * 1.04 * sq, R.jade[0], 0.62 * f);
  discPx(ctx, x, y, r * 0.92, r * 0.92 * sq, R.jade[1], 0.55 * f);
  discPx(ctx, x, y, r * 0.66, r * 0.66 * sq, R.teal[2], 0.42 * f);
  // rim rings
  arcPx(ctx, x, y, r * 0.97, 0, TAU, 2, R.jade[3], (0.72 + 0.2 * Math.sin(time * 4 + x)) * f, sq, Math.round(r * 0.3), time * 9);
  arcPx(ctx, x, y, r * 0.8, 0, TAU, 1, R.jade[4], 0.6 * f, sq, Math.round(r * 0.24), -time * 11);
  // rune ticks
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 - time * 0.5;
    diamondPx(ctx, x + Math.cos(a) * r * 0.88, y + Math.sin(a) * r * 0.88 * sq, 1, R.jade[4], 0.85 * f);
  }
  // teal foxfire tongues
  const cols = [R.teal[2], R.jade[3], R.jade[4]];
  const cols2 = [R.jade[1], R.teal[3], R.foxfire[4]];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + 0.4 + time * 0.35 + Math.sin(time * 1.6 + i * 2.1) * 0.16;
    const rr = r * 0.58;
    const fx = x + Math.cos(a) * rr, fy = y + Math.sin(a) * rr * sq + 4;
    const hh = (22 + 11 * hash1(i * 23 + Math.round(x)) + 6 * Math.sin(time * 8.5 + i * 2.3)) * clamp(f + 0.15, 0, 1);
    flamePx(ctx, fx, fy, 8.5, hh, i % 3 === 0 ? cols2 : cols, time, i * 1.93 + 0.7, f);
  }
  flamePx(ctx, x, y + 6, 13, (36 + 6 * Math.sin(time * 8.2 + 1)) * clamp(f + 0.1, 0, 1), cols, time, 6.4, f);
  flamePx(ctx, x, y + 5, 5.2, 18 + 3 * Math.sin(time * 12 + 0.6), [R.jade[4], R.foxfire[4], R.paper[5]], time, 2.2, f * 0.92);
}

function zoneLotus(ctx, z, f, time) {
  const x = z.x, y = z.y, r = z.r;
  const dur = Math.max(0.05, z.dur || 1), t = z.t || 0;
  const cd = clamp(t / dur, 0, 1);
  const urgent = cd > 0.72 ? clamp((cd - 0.72) / 0.2, 0, 1) : 0;
  const fl = urgent > 0 ? 0.5 + 0.5 * Math.sin(time * 32) : 0;
  discPx(ctx, x, y, r, r, INK0, 0.35 * f);
  discPx(ctx, x, y, r - 1, r - 1, R.petal[2], (0.2 + 0.12 * cd + 0.08 * urgent * fl) * f);
  // outer ring
  ringPx(ctx, x, y, r, 2, R.petal[3], (0.8 + 0.2 * urgent * fl) * f);
  ringPx(ctx, x, y, r - 2.5, 1, R.petal[4], 0.6 * f);
  // rotating petal rosette
  const rot = time * 0.55;
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + rot;
    const rr = r * 0.58;
    stampMask(ctx, M_PETAL, x + Math.cos(a) * rr, y + Math.sin(a) * rr, a + Math.PI / 2, R.petal, 3, (0.9 + 0.1 * urgent * fl) * f, 2.3 + 0.5 * cd, 0);
  }
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n - rot * 1.3 + 0.4;
    const rr = r * 0.36;
    stampMask(ctx, M_PETAL, x + Math.cos(a) * rr, y + Math.sin(a) * rr, a + Math.PI / 2, R.paper, 3, 0.88 * f, 1.8 + 0.4 * cd, 0);
  }
  // gold dashed rings counter-rotating
  arcPx(ctx, x, y, r * 0.84, 0, TAU, 2, R.gold[3], 0.7 * f, 1, Math.round(r * 0.26), -time * 12);
  arcPx(ctx, x, y, r * 0.34, 0, TAU, 2, R.gold[4], (0.8 + 0.2 * fl * urgent) * f, 1, Math.round(r * 0.14), time * 16);
  // closing countdown ring (inhales to centre)
  const rc = Math.max(1, r * (1 - cd));
  ringPx(ctx, x, y, rc, 2, R.gold[4], (0.85 + 0.15 * cd) * f);
  if (urgent > 0) {
    star4Px(ctx, x, y, 6 + 5 * fl, 6 + 5 * fl, 2, R.petal[5], (0.6 + 0.4 * fl) * f);
  }
  // studs
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + rot * 0.5;
    diamondPx(ctx, x + Math.cos(a) * (r + 5), y + Math.sin(a) * (r + 5), 1, i % 2 ? R.gold[4] : R.petal[4], 0.9 * f);
  }
}

function zoneSanctum(ctx, z, f, time) {
  const x = z.x, y = z.y, r = z.r, sq = 0.9;
  const p = 0.5 + 0.5 * Math.sin(time * 3 + x * 0.03);
  discPx(ctx, x, y, r, r * sq, INK0, 0.55 * f);
  discPx(ctx, x, y, r - 1, (r - 1) * sq, R.violet[0], 0.6 * f);
  discPx(ctx, x, y, r * 0.72, r * 0.72 * sq, R.crimson[0], 0.6 * f);
  ringPx(ctx, x, y, r, 2, R.crimson[3], (0.78 + 0.2 * p) * f, sq);
  ringPx(ctx, x, y, r * 0.86, 1, R.violet[3], 0.7 * f, sq);
  // rune ticks around rim
  const rot = time * 0.4;
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12 + rot, c = Math.cos(a), s = Math.sin(a) * sq;
    linePx(ctx, x + c * r * 0.9, y + s * r * 0.9, x + c * r * 0.97, y + s * r * 0.97, 2, i % 3 === 0 ? R.crimson[4] : R.violet[3], 0.9 * f);
  }
  // rotating sigil triangles
  const R1 = r * 0.7;
  for (let tri = 0; tri < 2; tri++) {
    const base = rot * (tri ? -1.6 : 1.2) + tri * Math.PI / 3;
    let px = x + Math.cos(base) * R1, py = y + Math.sin(base) * R1 * sq;
    for (let k = 1; k <= 3; k++) {
      const a = base + k * TAU / 3;
      const qx = x + Math.cos(a) * R1, qy = y + Math.sin(a) * R1 * sq;
      linePx(ctx, px, py, qx, qy, 2, tri ? R.violet[3] : R.crimson[3], 0.75 * f);
      px = qx; py = qy;
    }
  }
  // pulsing core eye
  const cr = r * (0.2 + 0.05 * p);
  discPx(ctx, x, y, cr, cr * sq, R.crimson[2], 0.7 * f);
  discPx(ctx, x, y, cr * 0.62, cr * 0.62 * sq, R.crimson[4], 0.9 * f);
  discPx(ctx, x, y, cr * 0.28, cr * 0.28 * sq, R.paper[5], 0.95 * f);
  // orbiting wisps
  for (let i = 0; i < 4; i++) {
    const a = rot * 2.4 + i * TAU / 4, rr = r * 0.52;
    diamondPx(ctx, x + Math.cos(a) * rr, y + Math.sin(a) * rr * sq, 1, i % 2 ? R.violet[4] : R.crimson[4], 0.85 * f);
  }
}

function zoneHeal(ctx, z, f, time) {
  const x = z.x, y = z.y, r = z.r;
  discPx(ctx, x, y, r, r, INK0, 0.3 * f);
  discPx(ctx, x, y, r - 1, r - 1, R.jade[2], 0.16 * f);
  discPx(ctx, x, y, r * 0.66, r * 0.66, R.jade[3], 0.13 * f);
  ringPx(ctx, x, y, r, 2, R.gold[3], 0.8 * f);
  ringPx(ctx, x, y, r - 2.5, 1, R.jade[4], 0.7 * f);
  // soft expanding ripples
  for (let i = 0; i < 2; i++) {
    const u = (time * 0.55 + i * 0.5) % 1;
    arcPx(ctx, x, y, r * (0.25 + u * 0.68), 0, TAU, 2, R.jade[4], (1 - u) * 0.65 * f, 1, Math.round(r * 0.2), 0);
  }
  arcPx(ctx, x, y, r * 0.8, 0, TAU, 2, R.gold[3], 0.6 * f, 1, Math.round(r * 0.24), time * 7);
  // floating plus marks
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3 + time * 0.8, rr = r * 0.42;
    const bob = Math.sin(time * 2.6 + i * 2) * 3;
    stampMask(ctx, M_PLUS, x + Math.cos(a) * rr, y + Math.sin(a) * rr + bob, 0, R.jade, 4, (0.75 + 0.25 * Math.sin(time * 4 + i)) * f, 1.4, 0);
  }
  // centre blossom
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + time * 0.35;
    stampMask(ctx, M_PETAL, x + Math.cos(a) * r * 0.22, y + Math.sin(a) * r * 0.22, a, R.petal, 3, 0.8 * f, 1.4, 0);
  }
  diamondPx(ctx, x, y, 2, R.gold[4], 0.95 * f);
  diamondPx(ctx, x, y, 1, R.paper[5], 0.95 * f);
}

function zoneSlow(ctx, z, f, time) {
  const x = z.x, y = z.y, r = z.r, sq = 0.88;
  const p = 0.5 + 0.5 * Math.sin(time * 2.4 + y * 0.04);
  discPx(ctx, x, y, r, r * sq, INK0, 0.42 * f);
  discPx(ctx, x, y, r - 1, (r - 1) * sq, R.ice[1], 0.5 * f);
  discPx(ctx, x, y, r * 0.66, r * 0.66 * sq, R.ice[2], 0.3 * f);
  ringPx(ctx, x, y, r, 2, R.ice[3], (0.72 + 0.2 * p) * f, sq);
  // counter-rotating dashed rings
  arcPx(ctx, x, y, r * 0.8, 0, TAU, 2, R.ice[4], 0.75 * f, sq, Math.round(r * 0.3), time * 8);
  arcPx(ctx, x, y, r * 0.58, 0, TAU, 2, R.teal[4], 0.65 * f, sq, Math.round(r * 0.2), -time * 10);
  // clock ticks around rim
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12 - time * 0.25, c = Math.cos(a), s = Math.sin(a) * sq;
    const long = i % 3 === 0;
    linePx(ctx, x + c * r * (long ? 0.84 : 0.9), y + s * r * (long ? 0.84 : 0.9), x + c * r * 0.97, y + s * r * 0.97, long ? 2 : 1, R.ice[4], 0.85 * f);
  }
  // inward drifting ice motes (procedural orbits)
  for (let i = 0; i < 7; i++) {
    const h = hash1(i * 37 + Math.round(x) * 5 + 11);
    const u = (time * (0.18 + h * 0.1) + h) % 1;
    const a = h * TAU + time * (0.35 + h * 0.3);
    const rr = r * (0.92 - u * 0.62);
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * sq;
    diamondPx(ctx, px, py, 1, i % 2 ? R.ice[4] : R.paper[4], (0.55 + 0.4 * Math.sin(u * Math.PI)) * f);
    ctx.fillStyle = R.paper[5]; ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
  }
  // centre seal
  ringPx(ctx, x, y, r * 0.2, 2, R.ice[4], 0.85 * f, 1);
  star4Px(ctx, x, y, 5, 5, 2, R.ice[5] || R.paper[5], 0.8 * f);
  star4Px(ctx, x, y, 3, 3, 2, R.paper[5], 0.9 * f);
}

function zoneQuake(ctx, z, f, time, idx) {
  const x = z.x, y = z.y, r = z.r;
  const dur = Math.max(0.05, z.dur || 1), t = z.t || 0;
  const grow = easeOut(clamp(t / 0.14, 0, 1));
  const pulse = 0.6 + 0.4 * Math.sin(time * 14 + idx);
  // scorched floor under cracks
  discPx(ctx, x, y, r * 0.82, r * 0.7, INK0, 0.42 * f);
  discPx(ctx, x, y, r * 0.5, r * 0.42, R.verm[0], 0.35 * f);
  const base = Math.round(x) * 131 + Math.round(y) * 17 + idx * 13;
  // main radial cracks
  for (let c = 0; c < 7; c++) {
    const { pts } = crackLine(base + c * 101, r, x, y, 5);
    const n = pts.length / 2;
    // dark fissure
    for (let i = 0; i + 1 < n; i++) {
      const u = i / (n - 1);
      if (u > grow) break;
      const u2 = Math.min(grow, (i + 1) / (n - 1));
      const x0 = pts[i * 2], y0 = pts[i * 2 + 1];
      const x1 = lerp(pts[i * 2], pts[(i + 1) * 2], (u2 - u) / (1 / (n - 1)));
      const y1 = lerp(pts[i * 2 + 1], pts[(i + 1) * 2 + 1], (u2 - u) / (1 / (n - 1)));
      linePx(ctx, x0, y0, x1, y1, 4, INK0, 0.95 * f);
      // hot core, eroding with width
      linePx(ctx, x0, y0, x1, y1, 2, c % 2 ? R.foxfire[3] : R.verm[3], (0.7 + 0.3 * pulse) * f);
      if (i % 2 === 0) linePx(ctx, x0, y0, x1, y1, 1, R.gold[4], (0.45 + 0.4 * pulse) * f);
      // side branch
      if (i === 1 || i === 3) {
        const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
        const sgn = (c + i) % 2 ? 1 : -1;
        const bx = x1 - dy / l * 9 * sgn + dx / l * 5, by = y1 + dx / l * 9 * sgn + dy / l * 5;
        linePx(ctx, x1, y1, bx, by, 2, INK0, 0.85 * f);
        linePx(ctx, x1, y1, bx, by, 1, R.foxfire[3], 0.6 * f);
      }
    }
    // glowing pit at centre
    if (c === 0) {
      discPx(ctx, x, y, 5 * grow, 5 * grow, INK0, 0.95 * f);
      discPx(ctx, x, y, 3 * grow, 3 * grow, R.foxfire[3], 0.85 * f);
      discPx(ctx, x, y, 1.4 * grow, 1.4 * grow, R.gold[4], 0.95 * f);
    }
  }
  // rim glow arcs
  arcPx(ctx, x, y, r * 0.94, 0, TAU, 2, R.verm[3], 0.55 * pulse * f, 1, Math.round(r * 0.32), time * 14);
  // jumping pebbles
  for (let i = 0; i < 6; i++) {
    const h = hash1(base + i * 7 + 3);
    const a = h * TAU, rr = r * (0.25 + h * 0.5);
    const ph = ((time * (1.6 + h) + h * 2) % 1);
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.8 - Math.sin(ph * Math.PI) * (8 + h * 8);
    if (grow > 0.5) {
      diamondPx(ctx, px, py, 1, i % 2 ? R.steel[2] : R.verm[2], (1 - ph * 0.5) * f);
      ctx.fillStyle = R.gold[4]; ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
    }
  }
}

const ZONE_DRAW = [zoneInkPool, zoneFire, zoneFoxfire, zoneLotus, zoneSanctum, zoneHeal, zoneSlow, zoneQuake];
const ZONE_RATE = [4, 10, 12, 7, 9, 9, 8, 9];

function zoneEmit(v, z, kind, dt, idx) {
  if (dt <= 0) return;
  const acc = (v._zAcc[idx] || 0) + ZONE_RATE[kind] * dt;
  let n = Math.floor(acc);
  v._zAcc[idx] = acc - n;
  if (n > 6) n = 6;
  const rnd = v.rnd, x = z.x, y = z.y, r = z.r;
  const dur = Math.max(0.05, z.dur || 1), te = (z.t || 0) + dt;
  const f = clamp(Math.min(te / 0.15, (dur - te) / 0.25), 0, 1);
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, rr = Math.sqrt(rnd()) * r * 0.78;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * ZONE_SQ;
    if (kind === 1) {
      if (rnd() < 0.8) pEmber(v, px, py, (rnd() - 0.5) * 24, -22 - rnd() * 36, 0.45 + rnd() * 0.5, rnd() < 0.3 ? 10 : 1, 1.1 + rnd() * 1.1);
      else pSmoke(v, px, py - 4, (rnd() - 0.5) * 10, -14 - rnd() * 10, 0.7 + rnd() * 0.4, 4 + rnd() * 3, 5, 1, -4, 0.9);
    } else if (kind === 2) {
      if (rnd() < 0.82) pEmber(v, px, py, (rnd() - 0.5) * 20, -26 - rnd() * 38, 0.5 + rnd() * 0.55, rnd() < 0.25 ? 10 : 3, 1.1 + rnd() * 1.0);
      else pStar(v, px, py, (rnd() - 0.5) * 12, -18 - rnd() * 18, 0.4 + rnd() * 0.3, rnd() < 0.5 ? 9 : 3, 2.6 + rnd() * 1.6, 2, 0.5);
    } else if (kind === 3) {
      pStar(v, px * 0.7 + x * 0.3, py * 0.7 + y * 0.3, (rnd() - 0.5) * 16, -20 - rnd() * 22, 0.45 + rnd() * 0.35, rnd() < 0.5 ? 0 : 2, 2.4 + rnd() * 1.8, 2, 0.8);
    } else if (kind === 4) {
      pEmber(v, px, py, (rnd() - 0.5) * 16, -18 - rnd() * 30, 0.5 + rnd() * 0.6, rnd() < 0.55 ? 8 : 7, 1.0 + rnd() * 1.1);
    } else if (kind === 5) {
      if (rnd() < 0.7) pPlus(v, x + (rnd() - 0.5) * r * 1.2, y + (rnd() - 0.5) * r * 0.6, (rnd() - 0.5) * 8, -18 - rnd() * 16, 0.6 + rnd() * 0.4, rnd() < 0.3 ? 2 : 3, 2.4 + rnd() * 1.2, 2, 0.4);
      else pStar(v, px, py, (rnd() - 0.5) * 10, -14 - rnd() * 14, 0.5 + rnd() * 0.3, 4, 2.4 + rnd() * 1.4, 2, 0.6);
    } else if (kind === 6) {
      pStar(v, px, py, -Math.sin(a) * 16 - Math.cos(a) * 8, Math.cos(a) * 16 - Math.sin(a) * 8, 0.6 + rnd() * 0.5, rnd() < 0.5 ? 11 : 6, 2.0 + rnd() * 1.2, 2, 0.6);
    } else if (kind === 7) {
      if (rnd() < 0.55) pSmoke(v, px, py, (rnd() - 0.5) * 22, -10 - rnd() * 16, 0.45 + rnd() * 0.35, 3.5 + rnd() * 3, rnd() < 0.5 ? 3 : 5, 1, -2, 1.6);
      else pShard(v, px, py, (rnd() - 0.5) * 80, -40 - rnd() * 60, 0.35 + rnd() * 0.3, rnd() < 0.5 ? 8 : 4, 1.2 + rnd() * 0.6, rnd() * TAU, 8, 1, 160);
    } else if (kind === 0) {
      if (rnd() < 0.6) pInk(v, px, py, (rnd() - 0.5) * 18, -16 - rnd() * 22, 0.5 + rnd() * 0.4, 1.4 + rnd() * 1.4, rnd() < 0.4 ? 9 : 5, 2, -30, 0.6);
      else pDot(v, px, py, (rnd() - 0.5) * 12, -10 - rnd() * 14, 0.4 + rnd() * 0.4, rnd() < 0.5 ? 9 : 4, 1.4 + rnd() * 1.2, 2, 0.6, -10);
    }
  }
  void f;
}

function drawZones(ctx, state, time, v, dtz) {
  const list = state && state.zones;
  if (!list || !list.length) {
    if (v) v._zActive = 0;
    return;
  }
  for (let i = 0; i < list.length; i++) {
    const z = list[i];
    if (!z || z.active === 0) continue;
    const kind = clamp(z.kind | 0, 0, 7);
    const dur = Math.max(0.05, +z.dur || 1), t = Math.max(0, +z.t || 0);
    if (t > dur + 0.05) continue;
    const f = clamp(Math.min((t + 0.02) / 0.12, (dur - t) / 0.22) + 0.0, 0, 1);
    if (f <= 0.01) continue;
    const r = Math.max(6, +z.r || 30);
    // occasional soft glow halo under the pool
    const zz = { x: +z.x, y: +z.y, r, t, dur, kind, team: z.team };
    ZONE_DRAW[kind](ctx, zz, f, time, i);
    if (v && i < 32 && dtz > 0) zoneEmit(v, zz, kind, dtz, i);
  }
}

// =====================================================================================
// PARTICLES — pooled typed arrays, swap-remove on death, zero per-frame allocation.
// layers: 0 under normal, 1 over normal, 2 over additive, 3 under additive
// =====================================================================================
const PK_DOT = 0, PK_SPARK = 1, PK_PETAL = 2, PK_EMBER = 3, PK_SMOKE = 4, PK_SHARD = 5, PK_RING = 6,
  PK_GLOW = 7, PK_LEAF = 8, PK_INK = 9, PK_STAR = 10, PK_FEATHER = 11, PK_PLUS = 12, PK_STREAK = 13;
const L_UNDER = 0, L_OVER = 1, L_ADD = 2, L_ADD_UNDER = 3;

function addP(v, kind, layer, col, x, y, vx, vy, life, size, size2, drag, grav, rot, vrot, da, da2) {
  const n = v._pn;
  if (n >= v._cap) return;
  const P = v._p;
  P.kind[n] = kind; P.layer[n] = layer; P.col[n] = col;
  P.x[n] = x; P.y[n] = y; P.vx[n] = vx; P.vy[n] = vy;
  P.life[n] = life; P.max[n] = life;
  P.size[n] = size; P.size2[n] = size2 === undefined ? size : size2;
  P.drag[n] = drag || 0; P.grav[n] = grav || 0;
  P.rot[n] = rot || 0; P.vrot[n] = vrot || 0;
  P.da[n] = da === undefined ? 0 : da; P.da2[n] = da2 === undefined ? 0 : da2;
  v._pn = n + 1;
}
function pDot(v, x, y, vx, vy, life, col, size, layer, drag, grav, size2) { addP(v, PK_DOT, layer, col, x, y, vx, vy, life, size, size2 === undefined ? Math.max(1, size * 0.5) : size2, drag, grav, 0, 0, 0, 0); }
function pSpark(v, x, y, vx, vy, life, col, size, len) { addP(v, PK_SPARK, L_ADD, col, x, y, vx, vy, life, size || 2, 0, 3.2, 0, 0, 0, len || 0.03, 0); }
function pEmber(v, x, y, vx, vy, life, col, size) { addP(v, PK_EMBER, L_ADD, col, x, y, vx, vy, life, size || 1.5, 0, 0.9, -14, v.rnd() * 6.28, 1, 0, 0); }
function pPetal(v, x, y, vx, vy, life, col, size, rot, vrot, layer, grav, drag) { addP(v, PK_PETAL, layer === undefined ? L_OVER : layer, col, x, y, vx, vy, life, size || 1, 0, drag === undefined ? 1.7 : drag, grav === undefined ? 46 : grav, rot || 0, vrot || 0, 0, 0); }
function pSmoke(v, x, y, vx, vy, life, size, endSize, col, layer, grav, drag) { addP(v, PK_SMOKE, layer === undefined ? L_OVER : layer, col, x, y, vx, vy, life, size, endSize === undefined ? size * 2 : endSize, drag === undefined ? 1.5 : drag, grav === undefined ? -6 : grav, 0, 0, 0, 0); }
function pShard(v, x, y, vx, vy, life, col, size, rot, vrot, layer, grav) { addP(v, PK_SHARD, layer === undefined ? L_OVER : layer, col, x, y, vx, vy, life, size || 1, 0, 1.2, grav === undefined ? 200 : grav, rot || 0, vrot || 0, 0, 0); }
function pRing(v, x, y, vx, vy, life, r0, r1, col, th, layer, squash, drag) { addP(v, PK_RING, layer === undefined ? L_UNDER : layer, col, x, y, vx, vy, life, r0, r1, drag === undefined ? 2.2 : drag, 0, 0, 0, th || 2, squash === undefined ? 1 : squash); }
function pGlow(v, x, y, vx, vy, life, r0, r1, col, layer, drag, alpha) { addP(v, PK_GLOW, layer === undefined ? L_ADD : layer, col, x, y, vx, vy, life, r0, r1, drag === undefined ? 2 : drag, 0, 0, 0, alpha === undefined ? 0.8 : alpha, 0); }
function pStar(v, x, y, vx, vy, life, col, size, layer, drag) { addP(v, PK_STAR, layer === undefined ? L_ADD : layer, col, x, y, vx, vy, life, size || 4, 0, drag === undefined ? 2 : drag, 0, 0, 0, 0, 0); }
function pLeaf(v, x, y, vx, vy, life, col, size, rot, vrot, layer, grav, drag) { addP(v, PK_LEAF, layer === undefined ? L_OVER : layer, col, x, y, vx, vy, life, size || 1, 0, drag === undefined ? 1.4 : drag, grav === undefined ? 34 : grav, rot || 0, vrot || 0, 0, 0); }
function pInk(v, x, y, vx, vy, life, size, col, layer, grav, drag) { addP(v, PK_INK, layer === undefined ? L_OVER : layer, col, x, y, vx, vy, life, size || 2, 0, drag === undefined ? 0.8 : drag, grav === undefined ? 180 : grav, 0, 0, 0, 0); }
function pFeather(v, x, y, vx, vy, life, rot, vrot, layer, size) { addP(v, PK_FEATHER, layer === undefined ? L_OVER : layer, 6, x, y, vx, vy, life, size || 1.3, 0, 1.6, 30, rot || 0, vrot || 0, 0, 0); }
function pPlus(v, x, y, vx, vy, life, col, size, layer, drag) { addP(v, PK_PLUS, layer === undefined ? L_ADD : layer, col, x, y, vx, vy, life, size || 3, 0, drag === undefined ? 1.2 : drag, 0, 0, 0, 0, 0); }
function pStreak(v, x, y, vx, vy, life, col, len, layer, th) { addP(v, PK_STREAK, layer === undefined ? L_ADD : layer, col, x, y, vx, vy, life, len || 18, 0, 1.5, 0, 0, 0, th || 2, 0); }
// small colour-step helper for masks
function maskStep(ramp, base, k) { return clamp(base - (k > 0.72 ? 1 : 0), 0, 5); }

function updateParticles(v, dt) {
  const P = v._p;
  let n = v._pn;
  for (let i = 0; i < n; i++) {
    let l = P.life[i] - dt;
    if (l <= 0) {
      n--;
      if (i !== n) {
        P.kind[i] = P.kind[n]; P.layer[i] = P.layer[n]; P.col[i] = P.col[n];
        P.x[i] = P.x[n]; P.y[i] = P.y[n]; P.vx[i] = P.vx[n]; P.vy[i] = P.vy[n];
        P.life[i] = P.life[n]; P.max[i] = P.max[n]; P.size[i] = P.size[n]; P.size2[i] = P.size2[n];
        P.drag[i] = P.drag[n]; P.grav[i] = P.grav[n]; P.rot[i] = P.rot[n]; P.vrot[i] = P.vrot[n];
        P.da[i] = P.da[n]; P.da2[i] = P.da2[n];
      }
      i--; continue;
    }
    P.life[i] = l;
    const d = P.drag[i];
    if (d > 0) { const f = 1 / (1 + d * dt); P.vx[i] *= f; P.vy[i] *= f; }
    const g = P.grav[i];
    if (g !== 0) P.vy[i] += g * dt;
    const x = P.x[i] + P.vx[i] * dt, y = P.y[i] + P.vy[i] * dt;
    if (x < -80 || x > 720 || y < -160 || y > 520) { P.life[i] = 0; i--; continue; }
    P.x[i] = x; P.y[i] = y;
    if (P.vrot[i] !== 0) P.rot[i] += P.vrot[i] * dt;
  }
  v._pn = n;
}

function drawOnePCtx(ctx, P, i, v) {
  const kind = P.kind[i], col = P.col[i], x = P.x[i], y = P.y[i];
  const life = P.life[i], max = P.max[i], k = 1 - life / max;
  const ramp = RAMPS[col < RAMPS.length ? col : 6];
  switch (kind) {
    case PK_DOT: {
      const s = Math.max(1, Math.round(lerp(P.size[i], P.size2[i], k)));
      const idx = clamp(5 - Math.floor(k * 5), 1, 5);
      ctx.fillStyle = ramp[idx];
      ctx.fillRect(Math.round(x - s * 0.5), Math.round(y - s * 0.5), s, s);
      break;
    }
    case PK_SPARK: {
      const vx = P.vx[i], vy = P.vy[i], lf = P.da[i] || 0.03;
      const tx = x - vx * lf, ty = y - vy * lf, th = P.size[i];
      const a = clamp((1 - k) * 1.5, 0, 1);
      const rim = ramp[clamp(3 - (k > 0.55 ? 1 : 0), 0, 5)];
      linePx(ctx, x, y, tx, ty, th, rim, a * 0.92);
      linePx(ctx, x, y, x - vx * lf * 0.55, y - vy * lf * 0.55, 1, ramp[k > 0.7 ? 4 : 5], a);
      break;
    }
    case PK_PETAL: {
      const rot = P.rot[i];
      if (k > 0.9) break;
      const er = k < 0.6 ? 0 : k < 0.84 ? 1 : 2;
      const st = k > 0.8 ? 2 : maskStep(ramp, 3, k);
      stampMask(ctx, M_PETAL, x + Math.sin(i * 1.7 + life * 3) * 1.2, y, rot, ramp, st, 1 - k * 0.35, P.size[i], er, 0);
      break;
    }
    case PK_EMBER: {
      const s = Math.max(1, Math.round(P.size[i]));
      const fl = 0.62 + 0.38 * Math.sin(life * 30 + P.rot[i]);
      const a = clamp((1 - k * k) * (0.55 + 0.45 * fl), 0, 1);
      if (s >= 1) {
        glowAt(ctx, x, y, s * 3.6 + 2, col, a * 0.5);
        ctx.globalAlpha = a;
        ctx.fillStyle = ramp[k > 0.6 ? 3 : 4];
        ctx.fillRect(Math.round(x - s * 0.5), Math.round(y - s * 0.5), s, s);
        ctx.fillStyle = ramp[5];
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case PK_SMOKE: {
      const g = easeOut2(Math.min(1, k * 1.5));
      let r = lerp(P.size[i], P.size2[i], g);
      if (k > 0.5) r *= 1 - ((k - 0.5) / 0.5) * 0.72;
      if (r < 0.8) break;
      const a = (1 - k) * (1 - k) * 0.62;
      const idx = k > 0.55 ? 2 : 3;
      discPx(ctx, x, y, r, r * 0.86, ramp[idx], a);
      discPx(ctx, x - r * 0.22, y - r * 0.22, r * 0.55, r * 0.46, ramp[Math.min(5, idx + 1)], a * 0.75);
      break;
    }
    case PK_SHARD: {
      if (k > 0.92) break;
      stampMask(ctx, M_SHARD, x, y, P.rot[i], ramp, k > 0.7 ? 2 : 3, 1 - k * 0.25, P.size[i], k > 0.5 ? 1 : 0, 0);
      break;
    }
    case PK_RING: {
      const r = lerp(P.size[i], P.size2[i], easeOut2(Math.min(1, k * 1.25)));
      if (r < 1) break;
      const th = Math.max(1, Math.round(P.da[i] * (1 - k * 0.55)));
      const sq = P.da2[i] || 1;
      const a = (1 - k * k) * 0.95;
      if (k < 0.42) {
        ringPx(ctx, x, y, r, th, ramp[3], a, sq);
        ringPx(ctx, x, y, r - th * 0.5, Math.max(1, th - 1), ramp[4], a * 0.8, sq);
      } else if (k < 0.8) {
        const per = Math.max(4, Math.round(lerp(r * 0.9, r * 0.28, (k - 0.42) / 0.38)));
        arcPx(ctx, x, y, r, 0, TAU, th, ramp[3], a, sq, per, k * 40);
        arcPx(ctx, x, y, r, 0, TAU, 1, ramp[4], a * 0.8, sq, per, k * 40);
      } else {
        const a2 = (1 - k) / 0.2;
        const n = 10;
        for (let j = 0; j < n; j++) {
          const an = j * TAU / n + 0.3;
          diamondPx(ctx, x + Math.cos(an) * r, y + Math.sin(an) * r * sq, 1, ramp[4], a2);
        }
      }
      break;
    }
    case PK_GLOW: {
      const r = lerp(P.size[i], P.size2[i], easeOut2(k));
      glowAt(ctx, x, y, r, col, P.da[i] * (1 - k) * (1 - k) + 0.0);
      break;
    }
    case PK_LEAF: {
      if (k > 0.9) break;
      const er = k < 0.6 ? 0 : k < 0.84 ? 1 : 2;
      stampMask(ctx, M_LEAF, x, y, P.rot[i], ramp, k > 0.78 ? 2 : 3, 1 - k * 0.3, P.size[i], er, 0);
      break;
    }
    case PK_INK: {
      const vx = P.vx[i], vy = P.vy[i];
      let r = P.size[i] * (1 - k * 0.3);
      if (k > 0.6) r *= 1 - ((k - 0.6) / 0.4) * 0.8;
      if (r < 0.5) break;
      discPx(ctx, x - vx * 0.012, y - vy * 0.012, r * 0.85, r * 0.85, ramp[1], 0.95);
      discPx(ctx, x, y, r, r, ramp[2], 1);
      if (r > 1.4) { ctx.fillStyle = ramp[4]; ctx.fillRect(Math.round(x - r * 0.35), Math.round(y - r * 0.4), 1, 1); }
      break;
    }
    case PK_STAR: {
      const arm = P.size[i] * Math.pow(Math.sin(Math.PI * clamp(k * 0.94 + 0.03, 0, 1)), 0.75);
      if (arm < 0.8) break;
      const th = arm > 5 ? 3 : arm > 2.5 ? 2 : 1;
      star4Px(ctx, x, y, arm, arm, th, ramp[4], 0.92);
      if (arm > 2.5) star4Px(ctx, x, y, Math.max(1, arm * 0.45), Math.max(1, arm * 0.45), 2, ramp[5], 0.95);
      break;
    }
    case PK_FEATHER: {
      if (k > 0.92) break;
      stampMask(ctx, M_FEATHER, x, y, P.rot[i], R.paper, k > 0.75 ? 2 : 3, 0.95, P.size[i], k > 0.6 ? 1 : 0, 0);
      break;
    }
    case PK_PLUS: {
      const a = clamp((1 - k * k) * 1.2, 0, 1);
      stampMask(ctx, M_PLUS, x, y, 0, ramp, k > 0.6 ? 3 : 4, a, P.size[i], 0, 0);
      break;
    }
    case PK_STREAK: {
      const vx = P.vx[i], vy = P.vy[i], sp = Math.hypot(vx, vy) || 1;
      const len = P.size[i] * (1 - k * 0.65);
      const dx = vx / sp, dy = vy / sp;
      const a = clamp((1 - k) * 1.25, 0, 1);
      linePx(ctx, x, y, x - dx * len, y - dy * len, P.da[i], ramp[k > 0.6 ? 3 : 4], a * 0.9);
      linePx(ctx, x, y, x - dx * len * 0.5, y - dy * len * 0.5, 1, ramp[5], a * 0.9);
      break;
    }
  }
}


// =====================================================================================
// PARTICLE PIXEL BLITTER — over-layer particles are plotted into two 640x360 Uint32 buffers
// (normal source-over + additive) and composited with two drawImage calls. In software
// canvas this is ~30x cheaper than per-particle canvas calls; pixels stay 100% crisp.
// =====================================================================================
const BW = 640, BH = 360;
const PAL32 = [];
for (let r = 0; r < RAMPS.length; r++) {
  const row = new Uint32Array(6);
  for (let s = 0; s < 6; s++) { const rgb = hexRgb(RAMPS[r][s]); row[s] = (0xff000000 | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0]) >>> 0; }
  PAL32.push(row);
}

// pre-rotated pixel masks (16 rotations x 2 scales), grouped by colour index.
// Shapes are sampled on the pixel grid in local petal space -> solid, hole-free at every angle.
function rasterLocal(sc, L, W, fn) {
  const rots = [];
  const lim = Math.ceil(Math.hypot(L, W)) + 1;
  for (let r = 0; r < 16; r++) {
    const a = r * TAU / 16, c = Math.cos(a), s = Math.sin(a);
    const groups = [[], [], [], []];
    for (let gy = -lim; gy <= lim; gy++) for (let gx = -lim; gx <= lim; gx++) {
      const ci = fn(gx * c + gy * s, -gx * s + gy * c);
      if (ci >= 0) groups[ci].push(gx, gy);
    }
    rots.push(groups.map((g) => Int8Array.from(g)));
  }
  return rots;
}
const ROTM = (() => {
  const out = { petal: [], shard: [], leaf: [], feather: [], plus: [] };
  for (const sc of [1, 1.5]) {
    // petal: rounded base, pointed curled tip
    out.petal.push(rasterLocal(sc, 3.05 * sc, 1.85 * sc, (u, v) => {
      const L = 3.05 * sc, W = 1.85 * sc, t = (u + L) / (2 * L);
      if (t < 0 || t > 1) return -1;
      const hw = W * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.58);
      if (hw < 0.5) return -1;
      const vv = v + 0.6 * sc * t * t;
      if (Math.abs(vv) > hw) return -1;
      const f = vv / hw;
      if (t < 0.16) return 0;
      if (f < -0.36) return 2;
      if (f > 0.42) return 0;
      if (t > 0.7 && f < 0.12) return 2;
      return 1;
    }));
    // shard: sharp kite
    out.shard.push(rasterLocal(sc, 3.4 * sc, 1.65 * sc, (u, v) => {
      const L = 3.4 * sc, W = 1.65 * sc, t = (u + L) / (2 * L);
      if (t < 0 || t > 1) return -1;
      const hw = W * (t < 0.62 ? t / 0.62 : (1 - t) / 0.38);
      if (hw < 0.5 || Math.abs(v) > hw) return -1;
      const f = v / hw;
      if (t > 0.6) return f < 0.35 ? 2 : 1;
      if (f < -0.2) return 2;
      if (f > 0.45) return 0;
      return 1;
    }));
    // bamboo leaf: long, pointed both ends
    out.leaf.push(rasterLocal(sc, 4.6 * sc, 1.45 * sc, (u, v) => {
      const L = 4.6 * sc, W = 1.45 * sc, t = (u + L) / (2 * L);
      if (t < 0.02 || t > 0.98) return -1;
      const hw = W * Math.pow(Math.sin(Math.PI * t), 0.62);
      if (hw < 0.45 || Math.abs(v) > hw) return -1;
      const f = v / hw;
      if (t > 0.82) return 2;
      if (Math.abs(f) < 0.16) return 0;
      if (f < -0.15) return 2;
      if (f > 0.52) return 0;
      return 1;
    }));
    // crane feather: curved vane with a dark spine
    out.feather.push(rasterLocal(sc, 4.3 * sc, 1.9 * sc, (u, v) => {
      const L = 4.3 * sc, W = 1.9 * sc, t = (u + L) / (2 * L);
      if (t < 0.03 || t > 0.97) return -1;
      const hw = W * Math.pow(Math.sin(Math.PI * t), 0.55) * (0.72 + 0.42 * t);
      if (hw < 0.5) return -1;
      const vc = 0.95 * sc * Math.sin(Math.PI * t) - 0.35 * sc * t;
      const vv = v - vc;
      if (Math.abs(vv) > hw) return -1;
      const f = vv / hw;
      if (Math.abs(vv) < 0.5) return 0;
      if (f < -0.25) return 1;
      if (f > 0.45) return 0;
      return 2;
    }));
    // plus: axis-aligned cell mask
    const rots = [];
    for (let r = 0; r < 16; r++) {
      const groups = [[], [], [], []];
      if (r === 0) {
        for (let i = 0; i < M_PLUS.length; i += 3) {
          const dx = Math.round(M_PLUS[i] * sc), dy = Math.round(M_PLUS[i + 1] * sc), ci = M_PLUS[i + 2];
          groups[ci].push(dx, dy);
        }
      }
      rots.push(groups.map((g) => Int8Array.from(g)));
    }
    out.plus.push(rots);
  }
  return out;
})();

function ensureBuf(v) {
  if (v._buf) return v._buf;
  if (!hasDOM) return null;
  try {
    const mk = () => { const c = document.createElement('canvas'); c.width = BW; c.height = BH; const g = c.getContext('2d'); const im = g.createImageData(BW, BH); return { c, g, im, b: new Uint32Array(im.data.buffer) }; };
    const n = mk(), a = mk();
    v._buf = { cvN: n.c, cn: n.g, in: n.im, bn: n.b, cvA: a.c, ca: a.g, ia: a.im, ba: a.b };
  } catch (e) { v._buf = null; }
  return v._buf;
}

function plotPxN(buf, x, y, c32) { if (x >= 0 && x < BW && y >= 0 && y < BH) buf[y * BW + x] = c32; }
function plotRect(buf, x, y, w, h, c32) {
  let x0 = x, y0 = y, x1 = x + w, y1 = y + h;
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > BW) x1 = BW; if (y1 > BH) y1 = BH;
  for (let yy = y0; yy < y1; yy++) { const row = yy * BW; for (let xx = x0; xx < x1; xx++) buf[row + xx] = c32; }
}
function plotRow(buf, xa, xb, y, c32) {
  if (y < 0 || y >= BH) return;
  if (xa < 0) xa = 0; if (xb > BW) xb = BW;
  const row = y * BW;
  for (let x = xa; x < xb; x++) buf[row + x] = c32;
}
function addRect(buf, x, y, w, h, r, g, b) {
  let x0 = x, y0 = y, x1 = x + w, y1 = y + h;
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > BW) x1 = BW; if (y1 > BH) y1 = BH;
  for (let yy = y0; yy < y1; yy++) {
    const row = yy * BW;
    for (let xx = x0; xx < x1; xx++) {
      const idx = row + xx, d = buf[idx];
      let rr = (d & 255) + r; if (rr > 255) rr = 255;
      let gg = ((d >>> 8) & 255) + g; if (gg > 255) gg = 255;
      let bb = ((d >>> 16) & 255) + b; if (bb > 255) bb = 255;
      buf[idx] = (0xff000000 | (bb << 16) | (gg << 8) | rr) >>> 0;
    }
  }
}
function addPxBuf(buf, x, y, r, g, b) {
  if (x < 0 || x >= BW || y < 0 || y >= BH) return;
  const idx = y * BW + x, d = buf[idx];
  let rr = (d & 255) + r; if (rr > 255) rr = 255;
  let gg = ((d >>> 8) & 255) + g; if (gg > 255) gg = 255;
  let bb = ((d >>> 16) & 255) + b; if (bb > 255) bb = 255;
  buf[idx] = (0xff000000 | (bb << 16) | (gg << 8) | rr) >>> 0;
}
function addDisc(buf, cx, cy, rx, ry, r, g, b) {
  if (rx <= 0 || ry <= 0) return;
  const y0 = Math.max(0, Math.round(cy - ry)), y1 = Math.min(BH - 1, Math.round(cy + ry));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry; if (dy <= -1 || dy >= 1) continue;
    const hw = rx * Math.sqrt(1 - dy * dy);
    let xa = Math.round(cx - hw), xb = Math.round(cx + hw); if (xa < 0) xa = 0; if (xb > BW) xb = BW;
    const row = y * BW;
    for (let x = xa; x < xb; x++) {
      const idx = row + x, d = buf[idx];
      let rr = (d & 255) + r; if (rr > 255) rr = 255;
      let gg = ((d >>> 8) & 255) + g; if (gg > 255) gg = 255;
      let bb = ((d >>> 16) & 255) + b; if (bb > 255) bb = 255;
      buf[idx] = (0xff000000 | (bb << 16) | (gg << 8) | rr) >>> 0;
    }
  }
}
const INV8 = new Uint32Array(256);
for (let i = 1; i < 256; i++) INV8[i] = (65536 / i) | 0;
// straight-alpha src-over with multiply-shift (no divisions)
function blendPx(buf, idx, sr, sg, sb, sa) {
  const d = buf[idx], da = d >>> 24;
  if (da === 0) { buf[idx] = ((sa << 24) | (sb << 16) | (sg << 8) | sr) >>> 0; return; }
  const k = (da * (255 - sa) * 0.00392156862745098) | 0;
  const oa = sa + k;
  if (oa <= 0) { buf[idx] = 0; return; }
  const inv = INV8[oa];
  const orr = ((sr * sa + (d & 255) * k) * inv) >>> 16;
  const og = ((sg * sa + ((d >>> 8) & 255) * k) * inv) >>> 16;
  const ob = ((sb * sa + ((d >>> 16) & 255) * k) * inv) >>> 16;
  buf[idx] = ((oa << 24) | (ob << 16) | (og << 8) | orr) >>> 0;
}
function blendDisc(buf, cx, cy, rx, ry, sr, sg, sb, a) {
  if (rx <= 0.5 || ry <= 0.5 || a <= 2) return;
  const y0 = Math.max(0, Math.round(cy - ry)), y1 = Math.min(BH - 1, Math.round(cy + ry));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry; if (dy <= -1 || dy >= 1) continue;
    const hw = rx * Math.sqrt(1 - dy * dy);
    let xa = Math.round(cx - hw), xb = Math.round(cx + hw); if (xa < 0) xa = 0; if (xb > BW) xb = BW;
    const row = y * BW;
    for (let x = xa; x < xb; x++) blendPx(buf, row + x, sr, sg, sb, a);
  }
}
function plotRotMask(buf, def, x, y, rot, ramp, step, scaleIdx, erode, add, alpha) {
  const groups = def[scaleIdx][((rot * 2.5464790894703255) | 0) & 15];
  const X = Math.round(x), Y = Math.round(y);
  for (let ci = erode; ci < 4; ci++) {
    const g = groups[ci], len = g.length; if (!len) continue;
    const c32 = ramp[clamp(step + ci, 0, 5)];
    let sr = c32 & 255, sg = (c32 >>> 8) & 255, sb = (c32 >>> 16) & 255, cN = c32;
    if (add) { if (alpha < 1) { sr = (sr * alpha) | 0; sg = (sg * alpha) | 0; sb = (sb * alpha) | 0; } }
    else if (alpha < 1) {
      sr = (sr * alpha) | 0; sg = (sg * alpha) | 0; sb = (sb * alpha) | 0; cN = ((alpha * 255 | 0) << 24 | (sb << 16) | (sg << 8) | sr) >>> 0;
      for (let j = 0; j < len; j += 2) { const px = X + g[j], py = Y + g[j + 1]; if (px >= 0 && px < BW && py >= 0 && py < BH) blendPx(buf, py * BW + px, sr, sg, sb, alpha * 255 | 0); }
      continue;
    }
    if (add) { for (let j = 0; j < len; j += 2) { const px = X + g[j], py = Y + g[j + 1]; if (px >= 0 && px < BW && py >= 0 && py < BH) { const idx = py * BW + px, d = buf[idx]; let rr = (d & 255) + sr; if (rr > 255) rr = 255; let gg = ((d >>> 8) & 255) + sg; if (gg > 255) gg = 255; let bb = ((d >>> 16) & 255) + sb; if (bb > 255) bb = 255; buf[idx] = (0xff000000 | (bb << 16) | (gg << 8) | rr) >>> 0; } } }
    else { for (let j = 0; j < len; j += 2) { const px = X + g[j], py = Y + g[j + 1]; if (px >= 0 && px < BW && py >= 0 && py < BH) buf[py * BW + px] = cN; } }
  }
}

// plot one over-layer particle into its buffer (PK_GLOW / PK_RING are drawn on ctx afterwards)
function plotOneP(v, i, bn, ba) {
  const P = v._p, kind = P.kind[i];
  if (kind === PK_GLOW || kind === PK_RING) return;
  const col = P.col[i] < PAL32.length ? P.col[i] : 6;
  const ramp = PAL32[col];
  const x = P.x[i], y = P.y[i], life = P.life[i], max = P.max[i], k = 1 - life / max;
  const add = P.layer[i] === L_ADD;
  const buf = add ? ba : bn;
  const X = Math.round(x), Y = Math.round(y);
  switch (kind) {
    case PK_DOT: {
      const s = Math.max(1, Math.round(lerp(P.size[i], P.size2[i], k)));
      const c32 = ramp[clamp(5 - Math.floor(k * 5), 1, 5)];
      if (add) addRect(buf, X - (s >> 1), Y - (s >> 1), s, s, c32 & 255, (c32 >>> 8) & 255, (c32 >>> 16) & 255);
      else plotRect(buf, X - (s >> 1), Y - (s >> 1), s, s, c32);
      break;
    }
    case PK_SPARK: {
      const vx = P.vx[i], vy = P.vy[i], lf = P.da[i] || 0.03, sp = Math.hypot(vx, vy) || 1;
      const len = Math.min(22, sp * lf + 3), dx = vx / sp, dy = vy / sp;
      const rim = ramp[clamp(3 - (k > 0.55 ? 1 : 0), 0, 5)], hot = ramp[5];
      const hr = hot & 255, hg = (hot >>> 8) & 255, hb = (hot >>> 16) & 255;
      const rr = rim & 255, rg = (rim >>> 8) & 255, rb = (rim >>> 16) & 255;
      const st = P.size[i] > 1.5 ? 2 : 1, o = st >> 1;
      const L1 = len * (1 - k * 0.45);
      addRect(buf, Math.round(x - dx * 0) - o, Math.round(y - dy * 0) - o, st + 1, st + 1, hr, hg, hb);
      for (let j = 1; j <= 3; j++) {
        const t = L1 * j / 3.4, px = Math.round(x - dx * t), py = Math.round(y - dy * t);
        if (j === 1) addRect(buf, px - o, py - o, st, st, (hr * 0.8) | 0, (hg * 0.8) | 0, (hb * 0.8) | 0);
        else addRect(buf, px - (o >> 1), py - (o >> 1), st > 1 ? 1 : 1, st > 1 ? 1 : 1, rr, rg, rb);
      }
      break;
    }
    case PK_EMBER: {
      const s = Math.max(1, Math.round(P.size[i]));
      const fl = 0.62 + 0.38 * Math.sin(life * 30 + P.rot[i]);
      const a = clamp((1 - k * k) * (0.55 + 0.45 * fl), 0, 1);
      if (a < 0.08) break;
      const core = ramp[k > 0.6 ? 3 : 4], hot = ramp[5];
      const cr = ((core & 255) * a) | 0, cg = (((core >>> 8) & 255) * a) | 0, cb = (((core >>> 16) & 255) * a) | 0;
      const o = s >> 1, d = o + 1;
      if (s >= 2) addRect(buf, X - o, Y - o, s, s, cr, cg, cb);
      else addRect(buf, X, Y, 1, 1, cr, cg, cb);
      const hr = (cr * 0.42) | 0, hg = (cg * 0.42) | 0, hb = (cb * 0.42) | 0;
      addPxBuf(buf, X - d, Y, hr, hg, hb); addPxBuf(buf, X + d, Y, hr, hg, hb); addPxBuf(buf, X, Y - d, hr, hg, hb); addPxBuf(buf, X, Y + d, hr, hg, hb);
      addRect(buf, X, Y, 1 + (s >= 3 ? 1 : 0), 1 + (s >= 3 ? 1 : 0), ((hot & 255) * a) | 0, (((hot >>> 8) & 255) * a) | 0, (((hot >>> 16) & 255) * a) | 0);
      break;
    }
    case PK_PETAL: {
      const sc = P.size[i] > 1.22 ? 1 : 0;
      const X2 = X + Math.round(Math.sin(i * 1.7 + life * 3) * 1.1);
      if (k < 0.45) plotRotMask(buf, ROTM.petal, X2, Y, P.rot[i], ramp, 3, sc, 0, add, 1);
      else if (k < 0.72) plotRotMask(buf, ROTM.petal, X2, Y, P.rot[i], ramp, 2, sc, 0, add, 1);
      else if (k < 0.87) plotRotMask(buf, ROTM.petal, X2, Y, P.rot[i], ramp, 3, sc, 1, add, 1);
      else plotRotMask(buf, ROTM.petal, X2, Y, P.rot[i], ramp, 4, sc, 2, add, 1);
      break;
    }
    case PK_SHARD: {
      if (k > 0.94) break;
      const sc = P.size[i] > 1.25 ? 1 : 0;
      if (k < 0.6) plotRotMask(buf, ROTM.shard, X, Y, P.rot[i], ramp, 3, sc, 0, add, 1);
      else plotRotMask(buf, ROTM.shard, X, Y, P.rot[i], ramp, 2, sc, 1, add, 1);
      break;
    }
    case PK_LEAF: {
      const sc = P.size[i] > 1.2 ? 1 : 0;
      if (k < 0.5) plotRotMask(buf, ROTM.leaf, X, Y, P.rot[i], ramp, 3, sc, 0, add, 1);
      else if (k < 0.78) plotRotMask(buf, ROTM.leaf, X, Y, P.rot[i], ramp, 2, sc, 0, add, 1);
      else if (k < 0.94) plotRotMask(buf, ROTM.leaf, X, Y, P.rot[i], ramp, 3, sc, 1, add, 1);
      break;
    }
    case PK_FEATHER: {
      const sc = P.size[i] > 1.25 ? 1 : 0;
      if (k < 0.55) plotRotMask(buf, ROTM.feather, X, Y, P.rot[i], ramp, 3, sc, 0, add, 1);
      else if (k < 0.85) plotRotMask(buf, ROTM.feather, X, Y, P.rot[i], ramp, 2, sc, 0, add, 1);
      else if (k < 0.97) plotRotMask(buf, ROTM.feather, X, Y, P.rot[i], ramp, 3, sc, 1, add, 1);
      break;
    }
    case PK_PLUS: {
      const sc = P.size[i] > 1.9 ? 1 : 0;
      const a = clamp((1 - k * k) * 1.2, 0, 1);
      if (a < 0.08) break;
      plotRotMask(buf, ROTM.plus, X, Y, 0, ramp, k > 0.6 ? 3 : 4, sc, 0, add, a);
      break;
    }
    case PK_STAR: {
      const arm = P.size[i] * Math.pow(Math.sin(Math.PI * clamp(k * 0.94 + 0.03, 0, 1)), 0.75);
      if (arm < 0.9) break;
      const a = Math.max(1, Math.round(arm));
      const c4 = ramp[k > 0.75 ? 3 : 4], c5 = ramp[5];
      const r4 = c4 & 255, g4 = (c4 >>> 8) & 255, b4 = (c4 >>> 16) & 255;
      const r5 = c5 & 255, g5 = (c5 >>> 8) & 255, b5 = (c5 >>> 16) & 255;
      const th = a >= 5 ? 2 : 1, o = th >> 1;
      addRect(buf, X - a, Y - o, a * 2 + 1, th, r4, g4, b4);
      addRect(buf, X - o, Y - a, th, a * 2 + 1, r4, g4, b4);
      if (a >= 5) {
        const ia = Math.max(1, Math.round(a * 0.46));
        addRect(buf, X - ia, Y, ia * 2 + 1, 1, r5, g5, b5);
        addRect(buf, X, Y - ia, 1, ia * 2 + 1, r5, g5, b5);
        addRect(buf, X - 1, Y - 1, 2, 2, 255, 250, 236);
      } else addRect(buf, X, Y, 1, 1, 255, 250, 236);
      break;
    }
    case PK_STREAK: {
      const vx = P.vx[i], vy = P.vy[i], sp = Math.hypot(vx, vy) || 1, dx = vx / sp, dy = vy / sp;
      const len = P.size[i] * (1 - k * 0.65);
      const rim = ramp[k > 0.6 ? 3 : 4], hot = ramp[5];
      const rr = rim & 255, rg = (rim >>> 8) & 255, rb = (rim >>> 16) & 255;
      const hr = hot & 255, hg = (hot >>> 8) & 255, hb = (hot >>> 16) & 255;
      const th = P.da[i] > 1.5 ? 2 : 1;
      const n = Math.max(2, Math.min(10, Math.round(len / 3)));
      for (let j = 0; j <= n; j++) {
        const t = (j / n) * len, px = Math.round(x - dx * t), py = Math.round(y - dy * t);
        if (j <= 1) addRect(buf, px - (th >> 1), py - (th >> 1), th, th, hr, hg, hb);
        else addRect(buf, px - (th >> 1), py - (th >> 1), th > 1 ? 1 : 1, th > 1 ? 1 : 1, (rr * (1 - j / n * 0.5)) | 0, (rg * (1 - j / n * 0.5)) | 0, (rb * (1 - j / n * 0.5)) | 0);
      }
      break;
    }
    case PK_INK: {
      const vx = P.vx[i], vy = P.vy[i];
      let r = P.size[i] * (1 - k * 0.3);
      if (k > 0.6) r *= 1 - ((k - 0.6) / 0.4) * 0.8;
      const R = Math.round(r); if (R < 1) break;
      const bx = Math.round(x - vx * 0.012), by = Math.round(y - vy * 0.012);
      if (R <= 1) { plotRect(buf, bx, by, 2, 2, ramp[2]); plotPxN(buf, bx, by, ramp[4]); break; }
      for (let dy = -R; dy <= R; dy++) { const hw = Math.round(Math.sqrt(R * R - dy * dy)); if (hw > 0) plotRow(buf, bx - hw + 1, bx + hw + 1, by + dy + 1, ramp[1]); }
      for (let dy = -R; dy <= R; dy++) { const hw = Math.round(Math.sqrt(R * R - dy * dy)); if (hw > 0) plotRow(buf, bx - hw, bx + hw, by + dy, ramp[2]); }
      plotPxN(buf, bx - (R >> 1), by - (R >> 1), ramp[4]);
      if (R >= 3) plotPxN(buf, bx - (R >> 1) + 1, by - (R >> 1), ramp[3]);
      break;
    }
    case PK_SMOKE: {
      const g = easeOut2(Math.min(1, k * 1.5));
      let r = lerp(P.size[i], P.size2[i], g);
      if (k > 0.5) r *= 1 - ((k - 0.5) / 0.5) * 0.72;
      if (r < 0.9) break;
      const a = (1 - k) * (1 - k);
      const idx = k > 0.55 ? 2 : 3;
      const c1 = ramp[idx], c2 = ramp[Math.min(5, idx + 1)];
      blendDisc(buf, x, y, r, r * 0.86, c1 & 255, (c1 >>> 8) & 255, (c1 >>> 16) & 255, (a * 0.62 * 255) | 0);
      blendDisc(buf, x - r * 0.22, y - r * 0.22, r * 0.55, r * 0.46, c2 & 255, (c2 >>> 8) & 255, (c2 >>> 16) & 255, (a * 0.45 * 255) | 0);
      break;
    }
  }
  void max;
}

function drawBufFull(ctx, cv) {
  const cw = ctx.canvas ? ctx.canvas.width : BW, ch = ctx.canvas ? ctx.canvas.height : BH;
  if (cw === BW && ch === BH) ctx.drawImage(cv, 0, 0);
  else ctx.drawImage(cv, 0, 0, cw, ch);
}

// under-layer particles (few: floor rings, ground glows) still use direct ctx primitives
function drawParticlesUnder(ctx, v) {
  const P = v._p, n = v._pn;
  if (n <= 0) return;
  let anyUnder = false, anyAdd = false;
  for (let i = 0; i < n; i++) { const ly = P.layer[i]; if (ly === L_UNDER) anyUnder = true; else if (ly === L_ADD_UNDER) anyAdd = true; }
  if (anyUnder) for (let i = 0; i < n; i++) if (P.layer[i] === L_UNDER) drawOnePCtx(ctx, P, i, v);
  if (anyAdd) {
    const pc = ctx.globalCompositeOperation, ps = ctx.imageSmoothingEnabled;
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < n; i++) if (P.layer[i] === L_ADD_UNDER) drawOnePCtx(ctx, P, i, v);
    ctx.globalCompositeOperation = pc; ctx.imageSmoothingEnabled = ps; ctx.globalAlpha = 1;
  }
}

// over-layer particles: plot into buffers, blit normal + additive, then ctx-draw glows/rings
function drawParticlesOver(ctx, v) {
  const P = v._p, n = v._pn;
  if (n <= 0) return;
  let anyN = false, anyA = false, anyCtx = false;
  for (let i = 0; i < n; i++) {
    const ly = P.layer[i];
    if (ly !== L_OVER && ly !== L_ADD) continue;
    const kd = P.kind[i];
    if (kd === PK_GLOW || kd === PK_RING) anyCtx = true;
    else if (ly === L_OVER) anyN = true; else anyA = true;
  }
  const B = ensureBuf(v);
  if (!B) {
    for (let i = 0; i < n; i++) if (P.layer[i] === L_OVER) drawOnePCtx(ctx, P, i, v);
    const pc = ctx.globalCompositeOperation, ps = ctx.imageSmoothingEnabled;
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < n; i++) if (P.layer[i] === L_ADD) drawOnePCtx(ctx, P, i, v);
    ctx.globalCompositeOperation = pc; ctx.imageSmoothingEnabled = ps; ctx.globalAlpha = 1;
    return;
  }
  if (anyN) B.bn.fill(0);
  if (anyA) B.ba.fill(0);
  for (let i = 0; i < n; i++) { const ly = P.layer[i]; if (ly === L_OVER || ly === L_ADD) plotOneP(v, i, B.bn, B.ba); }
  if (anyN) { B.cn.putImageData(B.in, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; drawBufFull(ctx, B.cvN); }
  if (anyA) { B.ca.putImageData(B.ia, 0, 0); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1; drawBufFull(ctx, B.cvA); }
  if (anyCtx) {
    const ps = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < n; i++) {
      const ly = P.layer[i];
      if (ly !== L_OVER && ly !== L_ADD) continue;
      const kd = P.kind[i];
      if (kd !== PK_GLOW && kd !== PK_RING) continue;
      ctx.globalCompositeOperation = ly === L_ADD ? 'lighter' : 'source-over';
      ctx.imageSmoothingEnabled = ly === L_ADD;
      drawOnePCtx(ctx, P, i, v);
    }
    ctx.imageSmoothingEnabled = ps;
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

// =====================================================================================
// PROJECTILES (kinds 0..13). Crisp outlined sprites rotated to velocity + additive trails.
// =====================================================================================
// baseR: nominal snapshot radius the art was drawn for; glow: ramp index used for light.
const PROJ_INFO = [
  { spr: 'blade',      baseR: 10, scale: 1.05, glow: 0,  spin: 0,   trail: 'petal',   rate: 22 },
  { spr: 'ember',      baseR: 8,  scale: 1.0,  glow: 10, spin: 0,   trail: 'ember',   rate: 34 },
  { spr: 'ink',        baseR: 8,  scale: 1.0,  glow: 3,  spin: 2.4, trail: 'ink',     rate: 16 },
  { spr: 'wave',       baseR: 11, scale: 1.12, glow: 9,  spin: 0,   trail: 'ink',     rate: 18 },
  { spr: 'tide',       baseR: 18, scale: 1.1,  glow: 9,  spin: 0,   trail: 'foam',    rate: 40 },
  { spr: 'needle',     baseR: 7,  scale: 1.08, glow: 2,  spin: 0,   trail: 'sparkle', rate: 18 },
  { spr: 'cinder',     baseR: 9,  scale: 1.0,  glow: 10, spin: 0,   trail: 'ember',   rate: 30 },
  { spr: 'mirrorBlade',baseR: 10, scale: 1.05, glow: 4,  spin: 0,   trail: 'glass',   rate: 20 },
  { spr: 'feather',    baseR: 9,  scale: 1.0,  glow: 6,  spin: 0,   trail: 'feather', rate: 14 },
  { spr: 'lotusSeed',  baseR: 9,  scale: 1.0,  glow: 0,  spin: 1.6, trail: 'petal',   rate: 16 },
  { spr: 'star',       baseR: 9,  scale: 1.0,  glow: 2,  spin: 9.5, trail: 'sparkle', rate: 16 },
  { spr: 'bossOrb',    baseR: 14, scale: 1.0,  glow: 8,  spin: 1.4, trail: 'void',    rate: 34 },
  { spr: 'bellWave',   baseR: 14, scale: 1.0,  glow: 2,  spin: 0,   trail: 'gold',    rate: 20 },
  { spr: 'shade',      baseR: 10, scale: 1.05, glow: 7,  spin: 0,   trail: 'ink',     rate: 20 },
];

function projVariant(p, info) {
  const k = p.kind | 0, team = p.team | 0, aux = p.aux;
  if (k === 0) return aux === 1 ? { spr: 'bladeInk', glow: 7 } : { spr: 'blade', glow: 0 };
  if (k === 3) return team === 1 ? { spr: 'waveEnemy', glow: 3 } : { spr: 'wave', glow: 9 };
  if (k === 6) return team === 1 ? { spr: 'cinderEnemy', glow: 8 } : { spr: 'cinder', glow: 10 };
  if (k === 7) return aux === 1 ? { spr: 'mirrorInk', glow: 7 } : { spr: 'mirrorBlade', glow: 4 };
  if (k === 9) return team === 1 ? { spr: 'lotusSeedEnemy', glow: 8 } : { spr: 'lotusSeed', glow: 0 };
  if (k === 10) return team === 1 ? { spr: 'starEnemy', glow: 8 } : { spr: 'star', glow: 2 };
  if (k === 13) return { spr: 'shade', glow: 7 };
  return { spr: info.spr, glow: info.glow };
}

function emitProjTrail(v, p, info, sprName, dt, i) {
  if (dt <= 0) return;
  const acc = (v._pAcc[i] || 0) + info.rate * v.qs * dt;
  let n = Math.floor(acc);
  v._pAcc[i] = acc - n;
  if (n <= 0) return;
  if (n > 3) n = 3;
  const rnd = v.rnd, x = p.x, y = p.y, vx = p.vx, vy = p.vy;
  const sp = Math.hypot(vx, vy) || 1, dx = vx / sp, dy = vy / sp;
  const tr = info.trail;
  for (let j = 0; j < n; j++) {
    const back = 6 + rnd() * 10;
    const px = x - dx * back + (rnd() - 0.5) * 5, py = y - dy * back + (rnd() - 0.5) * 5;
    if (tr === 'ember') {
      pEmber(v, px, py, -dx * 18 + (rnd() - 0.5) * 26, -dy * 18 + (rnd() - 0.5) * 26 - 8, 0.22 + rnd() * 0.28, sprName === 'ember' ? (rnd() < 0.3 ? 2 : 10) : 10, 1 + rnd() * 1.1);
    } else if (tr === 'petal') {
      const ink = sprName === 'bladeInk';
      pPetal(v, px, py, (rnd() - 0.5) * 22 - dx * 8, (rnd() - 0.5) * 22 - dy * 8 + 6, 0.28 + rnd() * 0.22, ink ? 7 : 0, 0.8 + rnd() * 0.35, rnd() * TAU, (rnd() - 0.5) * 9, L_OVER, 20, 2.2);
    } else if (tr === 'ink') {
      const inkc = (sprName === 'bladeInk' || sprName === 'shade' || sprName === 'mirrorInk') ? 7 : 9;
      if (rnd() < 0.5) pInk(v, px, py, -dx * 14 + (rnd() - 0.5) * 14, -dy * 14 + (rnd() - 0.5) * 14, 0.25 + rnd() * 0.2, 1.2 + rnd() * 1.2, inkc, L_OVER, 40, 1.2);
      else pEmber(v, px, py, (rnd() - 0.5) * 16, (rnd() - 0.5) * 16, 0.2 + rnd() * 0.2, inkc, 1.1 + rnd() * 0.7);
    } else if (tr === 'foam') {
      if (rnd() < 0.55) pInk(v, px, py - 4, -dx * 30 + (rnd() - 0.5) * 24, -dy * 30 + (rnd() - 0.5) * 24, 0.25 + rnd() * 0.25, 1.4 + rnd() * 1.6, rnd() < 0.4 ? 9 : 5, L_OVER, 60, 1.0);
      else pDot(v, px, py - 4, -dx * 40 + (rnd() - 0.5) * 30, -dy * 40 + (rnd() - 0.5) * 30, 0.2 + rnd() * 0.2, 6, 1.6 + rnd() * 1.4, L_OVER, 2, 30);
    } else if (tr === 'sparkle') {
      if (rnd() < 0.3) pStar(v, px, py, (rnd() - 0.5) * 16, (rnd() - 0.5) * 16, 0.22 + rnd() * 0.16, info.glow, 2.2 + rnd() * 1.6, L_ADD, 2);
      else pDot(v, px, py, (rnd() - 0.5) * 20, (rnd() - 0.5) * 20, 0.18 + rnd() * 0.2, info.glow, 1.6 + rnd() * 0.8, L_ADD, 2, 0);
    } else if (tr === 'glass') {
      if (rnd() < 0.6) pShard(v, px, py, -dx * 20 + (rnd() - 0.5) * 30, -dy * 20 + (rnd() - 0.5) * 30, 0.25 + rnd() * 0.2, info.glow === 7 ? 7 : 4, 0.8 + rnd() * 0.4, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 30);
      else pDot(v, px, py, (rnd() - 0.5) * 16, (rnd() - 0.5) * 16, 0.2 + rnd() * 0.2, 6, 1.6, L_ADD, 2, 0);
    } else if (tr === 'feather') {
      if (rnd() < 0.22) pFeather(v, px + (rnd() - 0.5) * 8, py + (rnd() - 0.5) * 8, -dx * 24 + (rnd() - 0.5) * 20, -dy * 24 + rnd() * 20 + 8, 0.45 + rnd() * 0.3, rnd() * TAU, (rnd() - 0.5) * 5, L_OVER, 0.75);
      else pInk(v, px, py, -dx * 16 + (rnd() - 0.5) * 18, -dy * 16 + (rnd() - 0.5) * 18, 0.3 + rnd() * 0.2, 1 + rnd() * 1.1, 5, L_OVER, 70, 1.0);
    } else if (tr === 'void') {
      if (rnd() < 0.6) pEmber(v, px, py, (rnd() - 0.5) * 30 - dx * 10, (rnd() - 0.5) * 30 - dy * 10, 0.3 + rnd() * 0.3, rnd() < 0.55 ? 8 : 7, 1.3 + rnd() * 1.3);
      else pDot(v, px, py, (rnd() - 0.5) * 20, (rnd() - 0.5) * 20, 0.3 + rnd() * 0.2, 7, 2, L_OVER, 1, 0);
    } else if (tr === 'gold') {
      if (rnd() < 0.35) pStar(v, px, py, (rnd() - 0.5) * 20, (rnd() - 0.5) * 20, 0.25 + rnd() * 0.2, 2, 2.6 + rnd() * 1.5, L_ADD, 2);
      else pDot(v, px, py, (rnd() - 0.5) * 24, (rnd() - 0.5) * 24 - 6, 0.25 + rnd() * 0.25, 2, 1.6 + rnd(), L_ADD, 1.5, 0);
    }
  }
}

function projTimeStep(v, state) {
  const st = state && typeof state.time === 'number' ? state.time : v.clock;
  let dt = st - v._lastPT;
  if (!(dt > 0) || dt > 0.06) dt = dt > 0 ? 0.05 : 0;
  v._lastPT = st;
  return dt;
}

// additive pass: outer aura + stretched speed glow. Assumes composite 'lighter' + smoothing ON.
function drawProjectileGlows(ctx, v, state, time, dt) {
  const list = state && state.projectiles;
  if (!list || !list.length) return;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || p.active === 0) continue;
    const k = clamp(p.kind | 0, 0, 13);
    const info = PROJ_INFO[k];
    const varnt = projVariant(p, info);
    const r = Math.max(3, +p.r || info.baseR);
    const vx = +p.vx || 0, vy = +p.vy || 0, sp = Math.hypot(vx, vy);
    const ang = sp > 1 ? Math.atan2(vy, vx) : 0;
    const dx = sp > 1 ? vx / sp : 1, dy = sp > 1 ? vy / sp : 0;
    const flick = 0.85 + 0.15 * Math.sin(time * 26 + i * 1.7);
    if (i < 64) emitProjTrail(v, p, info, varnt.spr, dt, i);
    if (k === 3 || k === 4 || k === 12) {
      // big wave bodies: stretched crescent glow trailing behind
      const Rg = r * (k === 4 ? 2.6 : 2.1);
      glowAt(ctx, p.x - dx * r * 1.4, p.y - dy * r * 1.4, Rg, varnt.glow, 0.5 * flick, 1.9, 0.85, ang);
      glowAt(ctx, p.x, p.y, r * 1.5, varnt.glow, 0.42 * flick);
    } else if (k === 11) {
      glowAt(ctx, p.x, p.y, r * 3.4 + 8, 8, 0.42 * flick);
      glowAt(ctx, p.x, p.y, r * 1.8, 7, 0.5);
      glowAt(ctx, p.x - dx * r * 1.2, p.y - dy * r * 1.2, r * 2.4, 7, 0.4, 1.7, 0.9, ang);
    } else {
      const back = Math.min(14, sp * 0.045);
      glowAt(ctx, p.x - dx * back, p.y - dy * back, r * 2.3 + 4, varnt.glow, 0.50 * flick, 1.75, 0.8, ang);
      glowAt(ctx, p.x, p.y, r * 1.35 + 2, varnt.glow, 0.45, 1, 1, 0);
    }
    if (k === 10) glowAt(ctx, p.x, p.y, r * 2.8, varnt.glow, 0.35 * (0.6 + 0.4 * Math.sin(time * 14 + i)));
  }
}

function drawProjectileSprites(ctx, v, state, time) {
  const list = state && state.projectiles;
  if (!list || !list.length) return;
  ensureArt();
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || p.active === 0) continue;
    const k = clamp(p.kind | 0, 0, 13);
    const info = PROJ_INFO[k];
    const varnt = projVariant(p, info);
    const spr = _sprites[varnt.spr];
    const r = Math.max(2, +p.r || info.baseR);
    const vx = +p.vx || 0, vy = +p.vy || 0, sp = Math.hypot(vx, vy);
    let ang = sp > 1 ? Math.atan2(vy, vx) : 0;
    if (k === 2 || k === 9 || k === 10 || k === 11) ang = time * info.spin + i * 1.3;
    else if (k === 8) ang += Math.sin(time * 9 + i * 2) * 0.25;
    else if (k === 12) ang += Math.sin(time * 16 + i) * 0.06;
    const sc = clamp(r / info.baseR, 0.8, 1.5) * info.scale;
    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(p.y));
    if (ang) ctx.rotate(ang);
    if (sc !== 1) ctx.scale(sc, sc);
    if (spr) {
      ctx.drawImage(spr.c, -spr.ax, -spr.ay);
    } else {
      // DOM-less fallback: flat coloured core
      const ramp = RAMPS[varnt.glow];
      ctx.fillStyle = ramp[2]; ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = ramp[4]; ctx.fillRect(-r * 0.5, -r * 0.5, r, r);
    }
    ctx.restore();
  }
}

// =====================================================================================
// CORE FX (contract §5 kinds 1..26) — each is a real designed effect aged by vfx's own clock.
// f.age runs 0..dur; k = age/dur; f.seed gives deterministic variation; f.c = colour id.
// =====================================================================================
const FX_DUR = [0, 0.32, 0.42, 0.28, 0.52, 0.42, 0.42, 0.84, 0.42, 0.56, 0.72, 1.0, 0.38, 0.62, 0.52, 0.74, 0.56, 0.88, 0.76, 0.62, 0.72, 0.54, 0.56, 0.62, 1.6, 1.32, 0.4, 0, 0, 0, 0, 0.5];
let _fxSeq = 1;

function drawStarFlash(ctx, x, y, armLen, ramp, alpha, th) {
  star4Px(ctx, x, y, armLen, armLen, th || 3, ramp[4], alpha);
  star4Px(ctx, x, y, armLen * 0.62, armLen * 0.62, 2, ramp[5], alpha);
  const cr = Math.max(1.2, armLen * 0.18);
  discPx(ctx, x, y, cr, cr, R.paper[5], alpha);
}

// radiating diamond-kite shards with gravity
function shardRing(ctx, cx, cy, kk, n, dist, ramp, sz, seed, grav, alpha, spin) {
  const e = easeOut2(Math.min(1, kk * 1.3));
  const prevA = ctx.globalAlpha;
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  for (let i = 0; i < n; i++) {
    const h = hash1(seed + i * 37);
    const a = (i + h * 0.7) * TAU / n;
    const d = dist * (0.5 + 0.5 * hash1(seed + i * 91)) * e;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d + (grav || 0) * kk * kk;
    const s = sz * (0.7 + 0.6 * hash1(seed + i * 53)) * (1 - kk * 0.78);
    if (s < 0.6) continue;
    const rot = (spin || 0) * kk * 4 + h * 6.28;
    const c = Math.cos(rot), sn = Math.sin(rot);
    const ix = Math.round(x), iy = Math.round(y);
    ctx.fillStyle = ramp[4]; ctx.fillRect(ix, iy, 1, 1);
    ctx.fillStyle = ramp[3];
    for (let j = 1; j <= s; j++) {
      ctx.fillRect(Math.round(x + c * j), Math.round(y + sn * j), 1, 1);
      ctx.fillRect(Math.round(x - c * j), Math.round(y - sn * j), 1, 1);
    }
    ctx.fillStyle = ramp[5];
    ctx.fillRect(ix, iy, 1, 1);
    ctx.fillStyle = ramp[2];
    for (let j = 1; j <= s * 0.7; j++) ctx.fillRect(Math.round(x - sn * j), Math.round(y + c * j), 1, 1);
  }
  ctx.globalAlpha = prevA;
}

// radial spark streaks flying out
function sparkStreaks(ctx, cx, cy, kk, n, r0, r1, ramp, seed, alpha) {
  const e = easeOut(kk);
  const a = (1 - kk) * (alpha === undefined ? 1 : alpha);
  if (a <= 0.02) return;
  for (let i = 0; i < n; i++) {
    const h = hash1(seed + i * 29);
    const ang = (i + h * 0.8) * TAU / n + h * 1.7;
    const d = lerp(r0, r1, e) * (0.7 + 0.3 * hash1(seed + i * 71));
    const len = (4 + 6 * h) * (1 - kk * 0.5);
    const c = Math.cos(ang), s = Math.sin(ang);
    linePx(ctx, cx + c * d, cy + s * d, cx + c * (d + len), cy + s * (d + len), 2, ramp[3], a * 0.9);
    linePx(ctx, cx + c * d, cy + s * d, cx + c * (d + len * 0.6), cy + s * (d + len * 0.6), 1, ramp[5], a);
  }
}

// procedural spinning petals flying outward (solid lens petals; shrink & step down the ramp to erode)
function petalFountain(ctx, cx, cy, kk, n, r0, r1, ramp, seed, size, grav, lift) {
  const e = easeOut2(Math.min(1.25, kk * 1.25));
  for (let i = 0; i < n; i++) {
    const h = hash1(seed + i * 43), h2 = hash1(seed + i * 87 + 3);
    const ang = (i + h * 0.85) * TAU / n + h * 0.9;
    const d = lerp(r0, r1, e) * (0.62 + 0.38 * h2);
    const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d + (grav || 0) * kk * kk - (lift || 0) * kk;
    const rot = h * TAU + kk * (4 + h * 7);
    const shrink = kk > 0.62 ? 1 - (kk - 0.62) / 0.38 * 0.72 : 1;
    if (shrink <= 0.12) continue;
    const len = 9.5 * size * (0.78 + 0.34 * h) * shrink;
    pixelPetal(ctx, x, y, rot, len, len * 0.33, ramp, 1, kk > 0.84 ? 2 : 3, len < 15);
  }
}

// big hand-shaped bloom petal (polygon raster)
function bloomPetal(ctx, cx, cy, ang, len, w, ramp, alpha) {
  if (len < 1.5) return;
  const c = Math.cos(ang), s = Math.sin(ang), nx = -s, ny = c;
  const poly = (L, W, arr) => {
    arr.length = 0; const N = 7;
    for (let i = 0; i <= N; i++) { const u = i / N; const hw = W * Math.pow(Math.sin(Math.PI * clamp(u * 0.94 + 0.03, 0, 1)), 0.72) * (0.5 + 0.5 * u); arr.push(cx + c * L * u + nx * hw, cy + s * L * u + ny * hw); }
    for (let i = N; i >= 0; i--) { const u = i / N; const hw = W * Math.pow(Math.sin(Math.PI * clamp(u * 0.94 + 0.03, 0, 1)), 0.72) * (0.5 + 0.5 * u); arr.push(cx + c * L * u - nx * hw, cy + s * L * u - ny * hw); }
    return arr;
  };
  const P = _fxPoly;
  fillPolyPx(ctx, poly(len + 3, w + 3, P), INK0, 0.5 * alpha);
  fillPolyPx(ctx, poly(len, w, P), ramp[3], alpha);
  fillPolyPx(ctx, poly(len * 0.86, w * 0.58, P), ramp[4], alpha);
}
const _fxPoly = [];

// 1 SLASH_ARC — Hades-style crescent: sweeps in 3 frames from hot head to tail,
// holds the contact key shape, then erodes into slivers. White-hot outer edge,
// saturated inner body, ink under-stroke, star glint on the leading head.
function fxSlashArc(ctx, f, k, time) {
  const aux = f.aux | 0;
  const weapon = (aux >> 2) & 3;
  const finisher = (aux & 2) !== 0;
  const heavy = (aux & 1) !== 0;
  const reverse = (aux & 8) !== 0;
  const dashStrike = (aux & 16) !== 0;
  let ramp = rampOf(f.c, 0);
  if (f.c === 0 || f.c === 4) {
    if (weapon === 1) ramp = R.ice;
    else if (weapon === 2) ramp = R.gold;
  }
  const range = f.a > 4 ? f.a : 64, arc = f.b > 0.1 ? f.b : 1.6;
  let dx = +f.ax || 0, dy = +f.ay || 0;
  if (!dx && !dy) dx = 1;
  const dir = Math.atan2(dy, dx);
  const x = f.x, y = f.y;
  const start = dir + (reverse ? 1 : -1) * arc * 0.5;
  const end = dir + (reverse ? -1 : 1) * arc * 0.5;
  const sweep = easeOut(clamp(k / 0.26, 0, 1));
  const lead = start + (end - start) * sweep;
  const erode = clamp((k - 0.4) / 0.56, 0, 1);
  const tail = start + (lead - start) * (1 - easeOut2(erode) * 0.94);
  const A0 = Math.min(tail, lead), A1 = Math.max(tail, lead);
  if (A1 - A0 < 0.03) return;
  const Rr = range * (0.88 + 0.12 * easeOut2(Math.min(1, k / 0.3)));
  const big = heavy || finisher || dashStrike;
  const thickMax = clamp(range * (dashStrike ? 0.19 : 0.165), 6, big ? 18 : 14) * (k < 0.5 ? 1 : Math.max(0.25, 1 - (k - 0.5) * 0.9));
  if (thickMax < 1) return;
  const ph = f.seed * 0.137;
  const keep = k < 0.62 ? null : (u) => ((((u * (5 + (f.seed % 3)) + ph) % 1) + 1) % 1) < 1 - (k - 0.62) / 0.38;
  const tf = (u) => {
    const h = reverse ? 1 - u : u;
    return Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.62) * (0.35 + 0.65 * h);
  };
  // ink under-stroke / contact shadow
  arcPx(ctx, x + 1, y + 2, Rr + 1.2, A0 - 0.035, A1 + 0.035, 5, INK0, 0.5 * (1 - k * 0.5));
  // main crescent: white-hot outer edge -> pale -> saturated -> rose inner tail
  crescentPx(ctx, x, y, Rr, thickMax, A0, A1, [
    [0, 0.24, ramp[5], ramp[4], 0.3],
    [0.24, 0.52, ramp[4], ramp[3], 0.4],
    [0.52, 0.8, ramp[3], ramp[2], 0.5],
    [0.8, 1, ramp[2], ramp[1], 0.58],
  ], { thickFn: tf, keepFn: keep });
  // sharp hot edge line + outer speed accent for the first frames
  if (k < 0.55) {
    const edgeA = 1 - k / 0.55;
    arcPx(ctx, x, y, Rr - thickMax * 0.14, A0 + 0.03, A1 - 0.03, Math.max(1, Math.round(thickMax * 0.16)), ramp[5], 0.75 * edgeA);
    arcPx(ctx, x, y, Rr + 4, A0 + 0.07, A1 - 0.07, 1, ramp[4], 0.5 * edgeA);
  }
  // finisher / dash-strike echo arc: reads as a crossed heavy cleave
  if ((finisher || dashStrike) && k < 0.62) {
    const eA = (1 - k / 0.62) * 0.72;
    const off = (reverse ? -1 : 1) * 0.36;
    const a0 = Math.min(start + off, end + off), a1 = Math.max(start + off, end + off);
    crescentPx(ctx, x, y, Rr * 0.9, thickMax * 0.6, a0, a1, [
      [0, 0.3, ramp[5], ramp[4], 0.34, eA],
      [0.3, 0.7, ramp[4], ramp[3], 0.46, eA],
      [0.7, 1, ramp[3], ramp[2], 0.55, eA],
    ], { thickFn: tf, keepFn: null });
  }
  // glint at the leading head for the first frames
  if (k < 0.34) {
    const hk = 1 - k / 0.34;
    const gx = x + Math.cos(lead) * Rr * 0.97, gy = y + Math.sin(lead) * Rr * 0.95;
    const s = (big ? 7.5 : 5.5) * hk + 2;
    star4Px(ctx, gx, gy, s, s, 2, ramp[5], 0.95);
  }
  // trailing speed slivers behind the blade
  if (k > 0.2 && k < 0.8) {
    const sk = (k - 0.2) / 0.6;
    for (let i = 0; i < 3; i++) {
      const u = clamp((reverse ? 0.78 : 0.22) * (1 - sk * 0.5) + (i - 1) * 0.16, 0.05, 0.95);
      const aa = start + (end - start) * u;
      const rr = Rr + 6 + i * 3 + sk * 9;
      const len = 0.07 + 0.05 * (1 - sk);
      arcPx(ctx, x, y, rr, aa - len, aa + len, 1, ramp[4], 0.55 * (1 - sk));
    }
  }
}

// 2 SLASH_RING — spinning ring blade with two crescent heads; erodes into dashes
function fxSlashRing(ctx, f, k, time) {
  const ramp = rampOf(f.c, 0);
  const r = f.a > 6 ? f.a : 72, x = f.x, y = f.y;
  const grow = easeOut2(Math.min(1, k / 0.36));
  const Rr = r * (0.66 + 0.34 * grow) + (k > 0.45 ? (k - 0.45) * 4 : 0);
  const thMax = r * 0.15;
  const thick = thMax * (k < 0.12 ? 0.4 + 0.6 * (k / 0.12) : 1 - Math.pow((k - 0.12) / 0.88, 1.35) * 0.9);
  if (thick < 0.8) return;
  const rot = f.seed * 0.37 + k * 1.5;
  const fade = k < 0.35 ? 1 : Math.max(0, 1 - (k - 0.35) / 0.6);
  // faint base hairline (the spinning crescent heads carry the read)
  if (k < 0.24) {
    const baseTh = Math.max(2, thick * 0.26);
    ringPx(ctx, x, y, Rr + 1, baseTh + 2, INK0, 0.32 * (1 - k / 0.24));
    ringPx(ctx, x, y, Rr, baseTh, ramp[3], 0.7 * (1 - k / 0.24));
    ringPx(ctx, x, y, Rr - 0.6, 1, ramp[5], 0.7 * (1 - k / 0.24));
  }
  // two crescent heads sweeping around the ring
  const keep = k < 0.45 ? null : (u) => ((((u * 5 + f.seed * 0.071) % 1) + 1) % 1) < fade * 0.9 + 0.1;
  const tf = (u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.62);
  for (let hI = 0; hI < 2; hI++) {
    const ha = rot + 0.5 + hI * Math.PI, span = 1.08;
    const a0 = ha - span / 2, a1 = ha + span / 2;
    arcPx(ctx, x + 1, y + 2, Rr + 1.5, a0 - 0.06, a1 + 0.06, 5, INK0, 0.5 * (0.35 + 0.65 * Math.min(1, fade * 2)));
    crescentPx(ctx, x, y, Rr, thick, a0, a1, [
      [0, 0.26, ramp[5], ramp[4], 0.28], [0.26, 0.56, ramp[4], ramp[3], 0.4], [0.56, 0.84, ramp[3], ramp[2], 0.46], [0.84, 1, ramp[2], ramp[1], 0.5],
    ], { thickFn: tf, keepFn: keep });
  }
  // dashed ring remnants while fading
  if (k >= 0.45) {
    const per = Math.max(4, Math.round(lerp(Rr * 1.2, Rr * 0.24, fade)));
    arcPx(ctx, x, y, Rr - thick * 0.32, 0, TAU, 2, ramp[3], 0.9 * fade, 1, per, k * 30);
    arcPx(ctx, x, y, Rr - thick * 0.32, 0, TAU, 1, ramp[5], 0.9 * fade, 1, per, k * 30);
  }
  if (k < 0.14) ringPx(ctx, x, y, Rr * 0.93, 3, ramp[5], 0.75 * (1 - k / 0.14));
  if (k < 0.4) {
    const ga = rot + 0.5, sx = 6.5 * (1 - k / 0.4) + 2;
    for (let j = 0; j < 2; j++) { const ang = ga + j * Math.PI; star4Px(ctx, x + Math.cos(ang) * Rr, y + Math.sin(ang) * Rr, sx, sx, 2, ramp[5], 0.95 * (1 - k / 0.5)); }
  }
  if (k < 0.5) arcPx(ctx, x, y, Rr + 6, rot + 0.2, rot + TAU * 0.8, 1, ramp[4], 0.4 * (1 - k / 0.5), 1, Math.round(Rr * 0.3), k * 20);
}

// 3 HIT_SPARK — Hades-style crisp hit: one contrast frame, a tight 4-ray
// star with a white-hot core in the element colour, plus a few tiny slivers.
function fxHitSpark(ctx, f, k, time) {
  const ramp = rampOf(f.c, 2);
  const s = f.a > 2 ? f.a : 14, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.09) {
    // contrast frame: dark ink impact shape one beat before the flash
    star4Px(ctx, x, y, s * 1.15, s * 1.15, 4, INK0, 0.72);
    discPx(ctx, x, y, s * 0.55, s * 0.55, INK0, 0.6);
    return;
  }
  const kk = (k - 0.09) / 0.91;
  const e2 = easeOut2(kk);
  const dax = +f.ax || 0, day = +f.ay || 0;
  const hasDir = Math.abs(dax) + Math.abs(day) > 0.01;
  const hdir = hasDir ? Math.atan2(day, dax) : seed * 1.3;
  // directional slash streak through the target (patch 040 style)
  if (hasDir && kk < 0.5) {
    const sA = 1 - kk / 0.5;
    const L1 = s * (0.7 + 1.35 * e2), L2 = L1 * 0.62;
    linePx(ctx, x - Math.cos(hdir) * L1, y - Math.sin(hdir) * L1, x + Math.cos(hdir) * L1, y + Math.sin(hdir) * L1, 2, ramp[4], 0.85 * sA);
    linePx(ctx, x - Math.cos(hdir) * L2, y - Math.sin(hdir) * L2, x + Math.cos(hdir) * L2, y + Math.sin(hdir) * L2, 1, ramp[5], 0.95 * sA);
  }
  // four directional spikes (white core, coloured shaft)
  if (kk < 0.6) {
    const aR = 1 - kk / 0.6;
    for (let i = 0; i < 4; i++) {
      const ang = (hasDir ? hdir : seed * 1.3) + i * TAU / 4 + (i % 2 ? 0.16 : -0.1);
      const r0 = s * (0.22 + 0.34 * e2), r1 = r0 + s * (i % 2 ? 0.68 : 1.0) * (0.5 + 0.5 * e2);
      const th = kk < 0.24 ? 3 : 2;
      linePx(ctx, x + Math.cos(ang) * r0, y + Math.sin(ang) * r0, x + Math.cos(ang) * r1, y + Math.sin(ang) * r1, th, ramp[3], aR);
      linePx(ctx, x + Math.cos(ang) * r0, y + Math.sin(ang) * r0, x + Math.cos(ang) * (r0 + (r1 - r0) * 0.62), y + Math.sin(ang) * (r0 + (r1 - r0) * 0.62), 1, ramp[5], aR);
    }
  }
  // main flash star (outer colour rim -> pale -> white core)
  if (kk < 0.46) {
    const fk = 1 - kk / 0.46;
    const arm = s * (0.85 + 0.45 * e2) * (0.6 + 0.4 * fk);
    const th = Math.max(2, Math.round(s * 0.22));
    star4Px(ctx, x, y, arm, arm, th, ramp[3], 0.95);
    star4Px(ctx, x, y, arm * 0.82, arm * 0.82, Math.max(2, th - 1), ramp[4], 0.95);
    star4Px(ctx, x, y, arm * 0.52, arm * 0.52, 2, ramp[5], 0.98);
    const cr = Math.max(1.3, s * 0.22 * fk + 1);
    discPx(ctx, x, y, cr, cr, '#ffffff', 0.95);
  }
  // handful of quick slivers flying outward
  if (kk < 0.5) {
    const aR = 1 - kk / 0.5;
    for (let i = 0; i < 3; i++) {
      const ang = seed * 2.1 + i * 2.094 + 0.6;
      const rr = s * (0.5 + 1.3 * e2);
      linePx(ctx, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr, x + Math.cos(ang) * (rr + s * 0.32), y + Math.sin(ang) * (rr + s * 0.32), 2, ramp[4], 0.85 * aR);
    }
  }
}

// 4 PARRY_FLASH — gold: contrast, star, rising rings, diamond shards, parry glyph
function fxParryFlash(ctx, f, k, time, ground) {
  const gold = R.gold, paper = R.paper;
  const s = f.a > 4 ? f.a : 20, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.08) {
    if (!ground) { star4Px(ctx, x, y, s * 1.8, s * 1.8, 5, INK0, 0.72); diamondPx(ctx, x, y, s * 0.75, INK0, 0.6); }
    return;
  }
  const kk = (k - 0.08) / 0.92;
  const e2 = easeOut2(kk);
  const fadeR = kk < 0.5 ? 1 : 1 - (kk - 0.5) / 0.5;
  if (ground) {
    const sq = 0.82;
    const rA = s * (0.5 + 2.6 * e2), rB = s * (0.3 + 1.7 * easeOut2(Math.max(0, kk - 0.12) / 0.88));
    if (fadeR > 0.02) {
      ringPx(ctx, x, y, rA + 1, 4, INK0, 0.35 * fadeR, sq);
      ringPx(ctx, x, y, rA, 3, gold[3], 0.95 * fadeR, sq);
      ringPx(ctx, x, y, rA - 1.5, 1, gold[5], 0.9 * fadeR, sq);
      arcPx(ctx, x, y, rB, 0, TAU, 2, gold[4], 0.9 * fadeR, sq, Math.max(4, Math.round(rB * 0.55)), kk * 40);
    }
    // gold studs on the ground ring
    if (fadeR > 0.05) {
      for (let i = 0; i < 8; i++) {
        const ang = i * TAU / 8 + seed;
        const rr = rA + (i % 2 ? 5 : 2);
        diamondPx(ctx, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * sq, i % 2 ? 2 : 1, gold[4], 0.9 * fadeR);
      }
    }
    return;
  }
  // over: expanding rings in the air plane
  const rA = s * (0.45 + 2.2 * e2), rB = s * (0.3 + 1.55 * easeOut2(Math.max(0, kk - 0.12) / 0.88));
  if (fadeR > 0.02) {
    ringPx(ctx, x, y, rA, 2.5, gold[3], 0.9 * fadeR);
    ringPx(ctx, x, y, rA - 1.5, 1, gold[5], 0.9 * fadeR);
    arcPx(ctx, x, y, rB, 0, TAU, 2, gold[4], 0.9 * fadeR, 1, Math.max(4, Math.round(rB * 0.55)), kk * 40);
  }
  if (kk < 0.55) {
    const fk = 1 - kk / 0.55;
    const arm = s * (1.3 + 1.05 * e2) * (0.6 + 0.4 * fk);
    star4Px(ctx, x, y, arm, arm, Math.max(3, Math.round(s * 0.36)), gold[4], 0.95);
    star4Px(ctx, x, y, arm * 0.7, arm * 0.7, Math.max(2, Math.round(s * 0.24)), paper[4], 0.95);
    for (let i = 0; i < 4; i++) {
      const ang = Math.PI / 4 + i * Math.PI / 2 + 0.3;
      const r1 = arm * (1.15 + 0.25 * (i % 2));
      linePx(ctx, x + Math.cos(ang) * arm * 0.35, y + Math.sin(ang) * arm * 0.35, x + Math.cos(ang) * r1, y + Math.sin(ang) * r1, 2, gold[4], 0.9 * fk);
      linePx(ctx, x + Math.cos(ang) * arm * 0.4, y + Math.sin(ang) * arm * 0.4, x + Math.cos(ang) * r1 * 0.85, y + Math.sin(ang) * r1 * 0.85, 1, paper[5], 0.9 * fk);
    }
    const cr = Math.max(1.5, s * 0.42 * fk + 1);
    discPx(ctx, x, y, cr, cr, paper[5], 0.95);
  }
  if (kk < 0.9) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const h = hash1(seed + i * 41);
      const ang = i * TAU / n + h * 0.4;
      const d = s * (0.5 + (1.7 + 0.9 * h) * e2);
      const px = x + Math.cos(ang) * d, py = y + Math.sin(ang) * d + s * 0.5 * kk * kk;
      const sz = (s * 0.17 + 1.2) * (1 - kk * 0.72);
      if (sz < 0.5) continue;
      diamondPx(ctx, px, py, Math.round(sz * 1.6), INK0, 0.5);
      diamondPx(ctx, px, py, Math.round(sz), i % 3 ? gold[3] : gold[4], 0.95);
      if (sz > 1.2) diamondPx(ctx, px, py, Math.round(sz * 0.4), paper[4], 0.95);
    }
  }
  if (kk < 0.72) glyphParry(ctx, x, y, TG[0], clamp((0.72 - kk) / 0.2, 0, 1) * clamp(kk / 0.08, 0, 1), kk < 0.35);
  if (kk < 0.6) sparkStreaks(ctx, x, y, kk, 10, s * 0.5, s * 3.2, gold, seed + 3, 1);
}

// 5 CAST_RING
function fxCastRingGround(ctx, f, k, time) {
  const ramp = rampOf(f.c, 7);
  const s = f.a > 3 ? f.a : 26, x = f.x, y = f.y, sq = 0.74;
  const grow = easeOut2(Math.min(1, k / 0.5));
  const fade = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
  if (fade <= 0.02) return;
  const rr = s * (0.3 + 0.75 * grow);
  ringPx(ctx, x, y, rr + 1.5, 4, INK0, 0.35 * fade, sq);
  ringPx(ctx, x, y, rr, 2.5, ramp[3], 0.92 * fade, sq);
  ringPx(ctx, x, y, rr - 1.5, 1, ramp[5], 0.9 * fade, sq);
  arcPx(ctx, x, y, s * (0.16 + 0.42 * grow), 0, TAU, 2, ramp[4], 0.85 * fade, sq, Math.max(4, Math.round(s * 0.36)), time * 14);
  const ro = s * (0.3 + 1.05 * grow);
  for (let i = 0; i < 4; i++) {
    const ang = i * TAU / 4 + Math.PI / 4;
    const px = x + Math.cos(ang) * ro, py = y + Math.sin(ang) * ro * sq;
    diamondPx(ctx, px, py, 3, INK0, 0.5 * fade); diamondPx(ctx, px, py, 2, ramp[3], 0.95 * fade);
    ctx.fillStyle = ramp[5]; ctx.globalAlpha = 0.95 * fade; ctx.fillRect(Math.round(px), Math.round(py), 1, 1); ctx.globalAlpha = 1;
  }
  for (let i = 0; i < 4; i++) {
    const ang = i * TAU / 4;
    diamondPx(ctx, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * sq, 1, ramp[4], 0.9 * fade);
  }
}
function fxCastRingOver(ctx, f, k, time) {
  const ramp = rampOf(f.c, 7);
  const s = f.a > 3 ? f.a : 26, x = f.x, y = f.y;
  const kk = clamp(k, 0, 1);
  if (kk < 0.4) {
    const fk = 1 - kk / 0.4;
    star4Px(ctx, x, y - 10, s * 0.55 * (0.6 + 0.4 * fk), s * 0.55 * (0.6 + 0.4 * fk), 2, ramp[4], 0.9 * fk);
    star4Px(ctx, x, y - 10, s * 0.34, s * 0.34, 2, ramp[5], 0.9 * fk);
  }
  // rising glints
  for (let i = 0; i < 5; i++) {
    const h = hash1(f.seed + i * 31);
    const ph = (kk * 1.25 + h) % 1;
    const ang = h * TAU + f.seed;
    const px = x + Math.cos(ang) * s * (0.4 + 0.75 * ph), py = y + Math.sin(ang) * s * (0.4 + 0.75 * ph) * 0.7 - ph * 28;
    const al = Math.sin(Math.PI * ph);
    if (al > 0.1) { if (i % 2) star4Px(ctx, px, py, 3.4 * al, 3.4 * al, 2, ramp[4], al); else diamondPx(ctx, px, py, 2, ramp[5], al * 0.9); }
  }
}

// 6 DASH_PUFF — speed lines, wind crescents, eroding dust puffs
function fxDashPuff(ctx, f, k, time) {
  let dx = +f.ax || 1, dy = +f.ay || 0; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const x = f.x, y = f.y, nx = -dy, ny = dx;
  const dir = Math.atan2(dy, dx);
  const e = easeOut2(Math.min(1, k * 1.15));
  // dust puffs (steel/ink ramp, crisp discs expanding & eaten away)
  if (k < 0.86) {
    const dust = R.steel;
    for (let i = 0; i < 5; i++) {
      const h = hash1(f.seed + i * 23);
      const back = 4 + i * 7 + h * 6;
      const px = x - dx * back * (0.3 + e) + nx * (h - 0.5) * 16, py = y - dy * back * (0.3 + e) + ny * (h - 0.5) * 16 + 6 + i * 1.5;
      const r = (4.5 + h * 4) * (0.5 + 0.8 * e) * (1 - Math.max(0, (k - 0.5) / 0.36) * 0.8);
      if (r < 1) continue;
      discPx(ctx, px, py, r, r * 0.8, i % 2 ? dust[2] : dust[3], (1 - k) * 0.55);
      discPx(ctx, px - r * 0.25, py - r * 0.25, r * 0.5, r * 0.4, dust[4], (1 - k) * 0.35);
    }
  }
  // wind crescents trailing behind
  if (k < 0.7) {
    const Rr0 = 16 + 26 * e, al = 1 - k / 0.7;
    const cx = x - dx * 6, cy = y - dy * 6;
    crescentPx(ctx, cx, cy, Rr0 + 1.5, 8, dir + Math.PI - 0.95, dir + Math.PI + 0.95, [[0, 1, INK0, INK0, 0, 0.35 * al]], { thickFn: (u) => Math.sin(Math.PI * u) });
    crescentPx(ctx, cx, cy, Rr0, 6 * al + 1, dir + Math.PI - 0.95, dir + Math.PI + 0.95, [[0, 0.35, R.paper[4], R.paper[3], 0.4], [0.35, 1, R.steel[4], R.steel[3], 0.4]], { thickFn: (u) => Math.pow(Math.sin(Math.PI * u), 0.8) });
  }
  // speed lines behind the point
  if (k < 0.75) {
    const al = 1 - k / 0.75;
    for (let i = 0; i < 5; i++) {
      const h = hash1(f.seed + i * 53);
      const off = (i - 2) * 5.5 + (h - 0.5) * 2;
      const d0 = 6 + 34 * e + h * 10, len = 14 + h * 14;
      const px = x - dx * d0 + nx * off, py = y - dy * d0 + ny * off;
      linePx(ctx, px, py, px - dx * len * al, py - dy * len * al, i % 2 ? 2 : 1, i % 2 ? R.steel[4] : R.paper[5], al * 0.85);
    }
  }
}

// 7 PETAL_NOVA (ground rings + over petal spiral)
function fxPetalNovaGround(ctx, f, k, time) {
  const a = f.a > 8 ? f.a : 104, x = f.x, y = f.y;
  const e = easeOut2(Math.min(1, k * 1.15));
  const fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
  if (fade <= 0.02) return;
  const sq = 0.82, Rr = a * (0.14 + 0.86 * e);
  ringPx(ctx, x, y, Rr + 2, 5, INK0, 0.3 * fade, sq);
  ringPx(ctx, x, y, Rr, 3.5, R.petal[3], 0.95 * fade, sq);
  ringPx(ctx, x, y, Rr - 1.5, 1.5, R.petal[5], 0.9 * fade, sq);
  ringPx(ctx, x, y, Rr * 0.78, 2, R.petal[4], 0.75 * fade, sq);
  // rotating spiral arcs on the floor
  for (let j = 0; j < 3; j++) {
    const a0 = f.seed * 0.7 + j * TAU / 3 + k * 3.2;
    arcPx(ctx, x, y, Rr * 0.9, a0, a0 + 1.15, 2, R.petal[4], 0.75 * fade, sq, 0);
    arcPx(ctx, x, y, Rr * 0.7, a0 + 0.3, a0 + 0.95, 2, R.gold[4], 0.6 * fade, sq, 0);
  }
  // centre glow pool
  if (k < 0.5) discPx(ctx, x, y, Rr * 0.42, Rr * 0.42 * sq, R.petal[4], 0.35 * (1 - k / 0.5), 1);
}
function fxPetalNovaOver(ctx, f, k, time) {
  const a = f.a > 8 ? f.a : 104, x = f.x, y = f.y, seed = f.seed;
  const e = easeOut(k), e2 = easeOut2(Math.min(1, k * 1.2));
  // centre flash (contrast -> white/pink star)
  if (k < 0.08) { star4Px(ctx, x, y, a * 0.42, a * 0.42, 7, INK0, 0.6); diamondPx(ctx, x, y, a * 0.16, INK0, 0.5); return; }
  if (k < 0.27) {
    const fk = 1 - (k - 0.08) / 0.19;
    const arm = a * (0.14 + 0.16 * e2) * (0.45 + 0.55 * fk) * 0.8;
    star4Px(ctx, x, y, arm, arm, Math.max(2, Math.round(a * 0.05)), R.petal[4], 0.85);
    star4Px(ctx, x, y, arm * 0.64, arm * 0.64, Math.max(2, Math.round(a * 0.035)), R.gold[4], 0.8);
    discPx(ctx, x, y, Math.max(1.5, a * 0.04 * fk + 1), Math.max(1.5, a * 0.04 * fk + 1), R.petal[5], 0.8);
  }
  // three spiral arms of petals rotating outward
  const arms = 3, per = 6;
  const rot = seed * 0.6 + k * 2.1;
  if (k < 0.9) {
    for (let j = 0; j < arms; j++) {
      for (let i = 0; i < per; i++) {
        const u = (i + 0.65) / per;
        const rad = a * (0.1 + 0.98 * e2) * u;
        if (rad < 27) continue; // keep Hina visible in the eye of the storm
        const ang = rot + j * TAU / arms + u * 1.9;
        const px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad;
        const shrink = k > 0.62 ? 1 - (k - 0.62) / 0.28 * 0.8 : 1;
        if (shrink <= 0.15) continue;
        const len = 15.5 * (0.78 + 0.45 * Math.sin(u * Math.PI)) * shrink * (0.72 + a / 260);
        pixelPetal(ctx, px, py, ang + Math.PI * 0.5 + u * 1.3, len, len * 0.34, i % 4 === 0 ? R.paper : R.petal, 1, k > 0.74 ? 2 : 3);
      }
    }
  }
  // crisp swirling crescent bands
  if (k < 0.66) {
    const Rr = a * (0.28 + 0.60 * e2), th = a * 0.095 * (1 - k * 0.9);
    const tf = (u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.62);
    for (let j = 0; j < 3; j++) {
      const b0 = rot - 0.3 + j * TAU / 3;
      crescentPx(ctx, x, y, Rr, th, b0, b0 + 1.3, [[0, 0.3, R.gold[4], R.gold[4], 0.42], [0.3, 0.7, R.petal[4], R.petal[3], 0.42], [0.7, 1, R.petal[3], R.petal[2], 0.46]], { thickFn: tf });
    }
  }
  // flying petals thrown beyond the ring
  if (k > 0.05 && k < 0.92) petalFountain(ctx, x, y, k * 0.92 + 0.08, 20, a * 0.2, a * 1.2, R.petal, seed + 5, 1.85, -26, 10);
  if (k < 0.5) sparkStreaks(ctx, x, y, k, 12, a * 0.2, a * 1.05, R.petal, seed + 11, 0.95);
}

// 8 CHAIN_BEAM (from x,y to ax,ay) — jade chain line with scrolling links and crescent hook
function fxChainBeam(ctx, f, k, time) {
  const x0 = f.x, y0 = f.y, x1 = f.ax, y1 = f.ay;
  let dx = x1 - x0, dy = y1 - y0; const L = Math.hypot(dx, dy);
  if (L < 4) return;
  dx /= L; dy /= L; const nx = -dy, ny = dx;
  const jade = R.jade, hot = R.paper;
  const ext = easeOut2(clamp(k / 0.24, 0, 1));
  const shrink = clamp((k - 0.62) / 0.38, 0, 1);
  const u1 = ext, u0 = Math.pow(shrink, 1.5) * 0.92;
  if (u1 - u0 < 0.02) return;
  const wig = Math.sin(k * 26 + f.seed) * 2.2 * (1 - k) * Math.min(1, k / 0.1);
  const segs = 14;
  // build polyline once per call (reused buffer)
  const pts = _chainPts; pts.length = 0;
  for (let i = 0; i <= segs; i++) {
    const u = lerp(u0, u1, i / segs);
    const w = Math.sin(Math.PI * u) * wig + Math.sin(u * 34 + time * 30) * 1.2;
    pts.push(x0 + dx * L * u + nx * w, y0 + dy * L * u + ny * w);
  }
  const erodeK = shrink;
  const drawRun = (th, col, alpha, skip) => {
    for (let i = 0; i + 1 < pts.length; i += 2) {
      if (skip && (((i / 2) + Math.floor(k * 30)) % skip === 0)) continue;
      linePx(ctx, pts[i], pts[i + 1], pts[i + 2], pts[i + 3], th, col, alpha);
    }
  };
  const gap = erodeK > 0.05 ? (erodeK > 0.6 ? 3 : 2) : 0;
  ctx.globalAlpha = 1;
  // dark under-stroke + coloured body + hot core
  if (gap) {
    for (let i = 0; i + 3 < pts.length; i += 2) {
      if (((i / 2) % gap) === 0) continue;
      linePx(ctx, pts[i] + 1, pts[i + 1] + 2, pts[i + 2] + 1, pts[i + 3] + 2, 11, INK0, 0.55);
      linePx(ctx, pts[i], pts[i + 1], pts[i + 2], pts[i + 3], 8, jade[2], 0.92);
      linePx(ctx, pts[i], pts[i + 1], pts[i + 2], pts[i + 3], 4.5, jade[4], 0.95);
      linePx(ctx, pts[i], pts[i + 1], pts[i + 2], pts[i + 3], 2, hot[5], 0.95);
    }
  } else {
    drawRun(11, INK0, 0.55, 0);
    drawRun(8, jade[2], 0.92, 0);
    drawRun(4.5, jade[4], 0.95, 0);
    drawRun(2, hot[5], 0.95, 0);
  }
  ctx.globalAlpha = 1;
  // chain links gliding along the beam
  if (!gap) {
    const count = Math.max(3, Math.floor(L * (u1 - u0) / 12));
    for (let i = 0; i < count; i++) {
      const u = u0 + ((i + 0.5 + ((time * 1.4) % 1)) / count) * (u1 - u0);
      if (u > u1) continue;
      const w = Math.sin(Math.PI * u) * wig + Math.sin(u * 34 + time * 30) * 1.2;
      const px = x0 + dx * L * u + nx * w, py = y0 + dy * L * u + ny * w;
      diamondPx(ctx, px, py, i % 2 ? 3 : 4, jade[0], 0.9);
      diamondPx(ctx, px, py, i % 2 ? 2 : 3, i % 2 ? jade[4] : hot[4], 0.95);
      if (i % 3 === 0) { ctx.fillStyle = hot[5]; ctx.fillRect(Math.round(px), Math.round(py), 1, 1); }
    }
  }
  // crescent hook head at the leading end
  if (ext > 0.6) {
    const hu = u1, hx = x0 + dx * L * hu, hy = y0 + dy * L * hu;
    const ha = Math.atan2(dy, dx), hs = clamp((k - 0.06) / 0.12, 0, 1) * (1 - Math.max(0, k - 0.74) / 0.26);
    if (hs > 0.05) {
      const Rr = 17 * hs + 4, hth = 8.5 * hs;
      const tf = (u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.7);
      crescentPx(ctx, hx, hy, Rr + 2, hth + 3, ha - 1.25, ha + 1.25, [[0, 1, INK0, INK0, 0, 0.5]], { thickFn: tf });
      crescentPx(ctx, hx - dx * 4, hy - dy * 4, Rr, hth, ha - 1.25, ha + 1.25, [[0, 0.22, hot[5], jade[4], 0.4], [0.22, 0.55, jade[4], jade[3], 0.45], [0.55, 1, jade[2], jade[1], 0.5]], { thickFn: tf });
      if (k < 0.4) star4Px(ctx, hx, hy, 6 * hs + 1, 6 * hs + 1, 2, hot[5], 0.95);
    }
  }
}

// 9 THUNDER — flickering jagged bolt from the sky + ground impact flash
const _chainPts = [];

function boltPath(seed, x0, y0, x1, y1, n, amp) {
  const rnd = makeRng(seed * 9173 + 7);
  const pts = [x0, y0];
  const dx = x1 - x0, dy = y1 - y0, nx = -dy, ny = dx, L = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < n; i++) {
    const u = i / n;
    const off = (rnd() - 0.5) * 2 * amp * (1 - Math.abs(u - 0.5) * 0.9);
    pts.push(x0 + dx * u + nx / L * off, y0 + dy * u + ny / L * off);
  }
  pts.push(x1, y1);
  return pts;
}
function strokePath(ctx, pts, th, col, alpha, step) {
  const n = pts.length / 2, st = step || 1;
  for (let i = 0; i + 2 < pts.length; i += 2 * st) {
    const j = Math.min(pts.length - 2, i + 2 * st);
    linePx(ctx, pts[i], pts[i + 1], pts[j], pts[j + 1], th, col, alpha);
  }
}
function fxThunderGround(ctx, f, k, time) {
  const a = f.a > 4 ? f.a : 30, x = f.x, y = f.y;
  const e = easeOut2(Math.min(1, k * 1.3));
  const fade = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
  if (fade <= 0.02) return;
  discPx(ctx, x, y, a * 0.55, a * 0.4, INK0, 0.55 * fade);
  discPx(ctx, x, y, a * 0.32, a * 0.22, R.teal[2], 0.5 * fade);
  const rr = a * (0.4 + 1.1 * e);
  ringPx(ctx, x, y, rr, 2.5 * fade + 0.5, R.jade[3], 0.85 * fade, 0.86);
  arcPx(ctx, x, y, rr * 0.72, 0, TAU, 2, R.teal[4], 0.8 * fade, 0.86, Math.max(4, Math.round(rr * 0.6)), k * 30);
  // radial scorch spikes
  for (let i = 0; i < 6; i++) {
    const h = hash1(f.seed + i * 29);
    const ang = i * TAU / 6 + h;
    const r0 = a * 0.4, r1 = r0 + a * (0.5 + 0.5 * h) * e;
    linePx(ctx, x + Math.cos(ang) * r0, y + Math.sin(ang) * r0 * 0.86, x + Math.cos(ang) * r1, y + Math.sin(ang) * r1 * 0.86, 2, INK0, 0.6 * fade);
    linePx(ctx, x + Math.cos(ang) * r0, y + Math.sin(ang) * r0 * 0.86, x + Math.cos(ang) * r1, y + Math.sin(ang) * r1 * 0.86, 1, R.teal[4], 0.85 * fade);
  }
}
function fxThunder(ctx, f, k, time) {
  const a = f.a > 4 ? f.a : 30, x = f.x, y = f.y, seed = f.seed;
  const teal = R.teal, jade = R.jade;
  if (k < 0.045) { diamondPx(ctx, x, y, Math.round(a * 0.45), INK0, 0.65); return; }
  // flicker schedule: three strikes
  const on = (k > 0.05 && k < 0.2) || (k > 0.26 && k < 0.36) || (k > 0.43 && k < 0.5);
  const y0 = -16, y1 = y;
  if (on) {
    const main = boltPath(seed, x + (hash1(seed + 3) - 0.5) * 30, y0, x, y1, 9, 18 + a * 0.25);
    // branches
    const rnd = makeRng(seed * 311 + 1);
    for (let b = 0; b < 2; b++) {
      const i0 = 2 * (2 + b * 2 + Math.floor(rnd() * 2));
      const sx = main[i0], sy = main[i0 + 1];
      const ex = sx + (rnd() < 0.5 ? -1 : 1) * (a * (0.8 + rnd() * 0.7)), ey = sy + 26 + rnd() * a;
      const br = boltPath(seed + b * 17 + 5, sx, sy, ex, ey, 4, 9);
      strokePath(ctx, br, 5, INK0, 0.45); strokePath(ctx, br, 3, teal[3], 0.9); strokePath(ctx, br, 1, jade[4], 0.95);
    }
    strokePath(ctx, main, 9, INK0, 0.5); strokePath(ctx, main, 6, teal[2], 0.92); strokePath(ctx, main, 3.5, teal[4], 0.96); strokePath(ctx, main, 1.5, R.paper[5], 1);
  }
  // impact flash
  if (k < 0.3) {
    const fk = 1 - k / 0.3;
    const arm = a * (0.6 + 0.85 * easeOut2(k / 0.3));
    star4Px(ctx, x, y, arm, arm * 0.7, Math.max(2, Math.round(a * 0.16)), teal[4], 0.95 * fk + 0.05);
    star4Px(ctx, x, y, arm * 0.62, arm * 0.62, Math.max(2, Math.round(a * 0.1)), R.paper[5], fk);
    for (let i = 0; i < 6; i++) {
      const ang = i * TAU / 6 + seed + 0.4, r1 = a * (0.9 + 0.6 * hash1(seed + i * 9));
      linePx(ctx, x + Math.cos(ang) * a * 0.3, y + Math.sin(ang) * a * 0.3 * 0.8, x + Math.cos(ang) * r1 * (0.6 + 0.4 * fk), y + Math.sin(ang) * r1 * 0.8 * (0.6 + 0.4 * fk), 2, teal[4], fk);
    }
  }
  if (k > 0.3 && k < 0.8) sparkStreaks(ctx, x, y - 4, (k - 0.3) / 0.5, 8, a * 0.3, a * 1.9, jade, seed + 21, 1);
}

// 10 LOTUS_BURST — blooming lotus petals (two rings) over a pink/gold seal
function fxLotusBurstGround(ctx, f, k, time) {
  const a = f.a > 8 ? f.a : 64, x = f.x, y = f.y;
  const e = easeOut2(Math.min(1, k * 1.2));
  const fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
  if (fade <= 0.02) return;
  const sq = 0.84, Rr = a * (0.2 + 0.8 * e);
  ringPx(ctx, x, y, Rr + 2, 5, INK0, 0.28 * fade, sq);
  ringPx(ctx, x, y, Rr, 3, R.gold[3], 0.95 * fade, sq);
  ringPx(ctx, x, y, Rr - 1.5, 1, R.petal[5], 0.9 * fade, sq);
  arcPx(ctx, x, y, a * 0.72, 0, TAU, 2, R.petal[3], 0.8 * fade, sq, Math.round(a * 0.36), k * 20);
  arcPx(ctx, x, y, a * 0.4, 0, TAU, 2, R.gold[4], 0.75 * fade, sq, Math.round(a * 0.2), -k * 26);
  for (let i = 0; i < 8; i++) {
    const ang = i * TAU / 8 + 0.2;
    stampMask(ctx, M_PETAL, x + Math.cos(ang) * Rr * 0.86, y + Math.sin(ang) * Rr * 0.86 * sq, ang + Math.PI / 2, R.petal, 3, 0.85 * fade, 1.5, 0);
  }
  discPx(ctx, x, y, a * 0.3 * (1 - k * 0.8), a * 0.3 * (1 - k * 0.8) * sq, R.gold[4], 0.4 * fade);
}
function fxLotusBurstOver(ctx, f, k, time) {
  const a = f.a > 8 ? f.a : 64, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.07) { diamondPx(ctx, x, y, Math.round(a * 0.18), INK0, 0.6); return; }
  const bloom = easeOutBack(clamp((k - 0.02) / 0.34, 0, 1));
  const wither = clamp((k - 0.58) / 0.42, 0, 1);
  const rot = seed * 0.5 + 0.2 + k * 0.45;
  // outer ring of 8 petals
  const outerLen = a * 0.98 * bloom * (1 - wither * 0.45);
  const outerW = outerLen * 0.42;
  for (let i = 0; i < 8; i++) {
    const ang = rot + i * TAU / 8;
    bloomPetal(ctx, x + Math.cos(ang) * a * 0.1, y + Math.sin(ang) * a * 0.1, ang, outerLen, outerW, wither > 0.5 ? [R.petal[0], R.petal[1], R.petal[2], R.petal[3], R.petal[4], R.petal[5]] : R.petal, 1 - wither * 0.75);
  }
  // inner ring of 8 lighter petals, blooming slightly later
  const bloom2 = easeOutBack(clamp((k - 0.1) / 0.34, 0, 1));
  const innerLen = a * 0.6 * bloom2 * (1 - wither * 0.5);
  for (let i = 0; i < 8; i++) {
    const ang = rot + (i + 0.5) * TAU / 8;
    bloomPetal(ctx, x, y, ang, innerLen, innerLen * 0.46, [R.paper[0], R.paper[1], R.paper[2], R.paper[3], R.paper[4], R.paper[5]], 1 - wither * 0.8);
  }
  // gold heart
  if (k < 0.7) {
    const hk = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.5;
    const rr = a * (0.12 + 0.12 * easeOut2(Math.min(1, k / 0.3)));
    discPx(ctx, x, y, rr, rr, R.gold[3], 0.95 * clamp(hk, 0, 1));
    discPx(ctx, x, y, rr * 0.62, rr * 0.62, R.gold[4], 0.95 * clamp(hk, 0, 1));
    discPx(ctx, x, y, rr * 0.3, rr * 0.3, R.paper[5], 0.95 * clamp(hk, 0, 1));
  }
  if (k < 0.34) {
    const fk = 1 - k / 0.34;
    star4Px(ctx, x, y, a * (0.5 + 0.35 * easeOut2(k / 0.34)) * (0.7 + 0.3 * fk), a * (0.5 + 0.35 * easeOut2(k / 0.34)) * (0.7 + 0.3 * fk), Math.max(2, Math.round(a * 0.05)), R.paper[4], fk);
    star4Px(ctx, x, y, a * 0.3, a * 0.3, 2, R.paper[5], fk);
  }
  if (k > 0.3 && k < 0.95) petalFountain(ctx, x, y, (k - 0.3) / 0.65, 10, a * 0.25, a * 0.95, R.petal, seed + 3, 1.5, -22, 12);
  if (k < 0.5) sparkStreaks(ctx, x, y, k * 2, 10, a * 0.3, a * 1.25, R.gold, seed + 19, 1);
}

// 11 HEAL — soft jade/gold spring, rising plus signs and sparkles
function fxHealGround(ctx, f, k, time) {
  const s = f.a > 3 ? f.a : 22, x = f.x, y = f.y, sq = 0.76;
  const fade = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
  if (fade <= 0.02) return;
  const rr = s * (0.6 + 0.7 * easeOut2(Math.min(1, k * 1.3)));
  ringPx(ctx, x, y, rr + 1.5, 4, INK0, 0.3 * fade, sq);
  ringPx(ctx, x, y, rr, 2.5, R.jade[3], 0.9 * fade, sq);
  ringPx(ctx, x, y, rr - 1.5, 1, R.gold[4], 0.9 * fade, sq);
  arcPx(ctx, x, y, rr * 0.7, time * 1.5, time * 1.5 + TAU * 0.72, 2, R.jade[4], 0.75 * fade, sq, 0);
  for (let i = 0; i < 4; i++) {
    const ang = i * TAU / 4 + time;
    diamondPx(ctx, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * sq, 1, R.gold[4], 0.9 * fade);
  }
}
function fxHealOver(ctx, f, k, time) {
  const s = f.a > 3 ? f.a : 22, x = f.x, y = f.y, seed = f.seed;
  // rising plus signs on 3 looped phases
  for (let i = 0; i < 5; i++) {
    const h = hash1(seed + i * 37);
    const ph = ((k * 1.25 + h) % 1);
    const ang = h * TAU + k * 1.5;
    const rad = s * (0.3 + 0.75 * ph);
    const px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad * 0.55 - ph * 46;
    const al = Math.sin(Math.PI * ph);
    if (al < 0.08) continue;
    if (i % 2) stampMask(ctx, M_PLUS, px, py, 0, R.jade, 4, al, 2.2 + h * 0.8, 0, 0);
    else star4Px(ctx, px, py, 4.2 * al + 1, 4.2 * al + 1, 2, R.gold[4], al);
  }
  // soft rising column strokes
  if (k > 0.08 && k < 0.8) {
    const al = Math.sin(Math.PI * (k - 0.08) / 0.72) * 0.4;
    for (let i = 0; i < 3; i++) {
      const ph = (k * 2.2 + i * 0.33) % 1;
      const px = x + (i - 1) * s * 0.5 + Math.sin(time * 3 + i) * 2, py = y - 8 - ph * 42;
      linePx(ctx, px, py, px + Math.sin(time * 4 + i) * 2, py - 12, 2, i === 1 ? R.gold[4] : R.jade[4], al * (1 - ph));
    }
  }
  if (k < 0.3) { const fk = 1 - k / 0.3; star4Px(ctx, x, y - 14, 6 + 8 * fk, 6 + 8 * fk, 2, R.paper[5], fk); }
}

// 12 BLINK — imploding ring, vertical slit, directional streak
function fxBlinkGround(ctx, f, k, time) {
  const x = f.x, y = f.y, sq = 0.76;
  const r = 30 * (1 - easeOut(Math.min(1, k / 0.6))) + 2, fade = 1 - k;
  if (fade <= 0.02) return;
  ringPx(ctx, x, y, r + 1.5, 3.5, INK0, 0.35 * fade, sq);
  ringPx(ctx, x, y, r, 2.5, R.violet[3], 0.95 * fade, sq);
  ringPx(ctx, x, y, r - 1.5, 1, R.paper[4], 0.9 * fade, sq);
  arcPx(ctx, x, y, r * 0.55, 0, TAU, 2, R.violet[4], 0.85 * fade, sq, 6, k * 30);
}
function fxBlinkOver(ctx, f, k, time) {
  const x = f.x, y = f.y, seed = f.seed, violet = R.violet;
  let dx = +f.ax || 0, dy = +f.ay || 0; if (!dx && !dy) dx = 1; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const nx = -dy, ny = dx;
  if (k < 0.07) { diamondPx(ctx, x, y - 14, 12, INK0, 0.6); return; }
  const kk = (k - 0.07) / 0.93;
  // vertical light slit
  const slitH = 46 * Math.sin(Math.PI * clamp(kk * 1.15, 0, 1));
  if (slitH > 2) {
    const al = 1 - kk * 0.4;
    linePx(ctx, x, y - 14 - slitH, x, y - 14 + slitH, 7, INK0, 0.35 * al);
    linePx(ctx, x, y - 14 - slitH, x, y - 14 + slitH, 4, violet[3], 0.9 * al);
    linePx(ctx, x, y - 14 - slitH * 0.9, x, y - 14 + slitH * 0.9, 2, R.paper[4], 0.95 * al);
    star4Px(ctx, x, y - 14, slitH * 0.34, slitH * 0.5, 2, violet[4], al);
    star4Px(ctx, x, y - 14, slitH * 0.2, slitH * 0.3, 2, R.paper[5], al);
  }
  // directional ribbon streaks
  const e = easeOut2(kk);
  if (kk < 0.8) {
    const al = 1 - kk / 0.8;
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * 5;
      const d = 6 + 34 * e + i * 4;
      const px = x + dx * d + nx * off, py = y - 10 + dy * d + ny * off;
      linePx(ctx, px, py, px + dx * 18, py + dy * 18, 2, i % 2 ? violet[4] : R.paper[4], al * 0.85);
    }
  }
  // little violet shards
  if (kk < 0.85) shardRing(ctx, x, y - 10, kk, 6, 34, violet, 2.4, seed, 10, 1, 0);
}

// 13 FOXFIRE_BURST — teal flames erupt around the seal
function fxFoxfireGround(ctx, f, k, time) {
  const a = f.a > 5 ? f.a : 34, x = f.x, y = f.y, sq = 0.82;
  const e = easeOut2(Math.min(1, k * 1.3)), fade = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
  if (fade <= 0.02) return;
  discPx(ctx, x, y, a * (0.5 + 0.5 * e), a * (0.5 + 0.5 * e) * sq, R.jade[1], 0.55 * fade);
  discPx(ctx, x, y, a * (0.3 + 0.3 * e), a * (0.3 + 0.3 * e) * sq, R.jade[3], 0.45 * fade);
  const rr = a * (0.4 + 0.75 * e);
  ringPx(ctx, x, y, rr + 1.5, 4, INK0, 0.3 * fade, sq);
  ringPx(ctx, x, y, rr, 2.5, R.jade[3], 0.95 * fade, sq);
  ringPx(ctx, x, y, rr - 1.5, 1, R.jade[5], 0.9 * fade, sq);
  arcPx(ctx, x, y, rr * 0.7, 0, TAU, 2, R.teal[4], 0.8 * fade, sq, Math.round(a * 0.5), time * 18);
  for (let i = 0; i < 6; i++) {
    const ang = i * TAU / 6 + time * 0.8;
    diamondPx(ctx, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * sq, 1, R.foxfire[4], 0.9 * fade);
  }
}
function fxFoxfireBurst(ctx, f, k, time) {
  const a = f.a > 5 ? f.a : 34, x = f.x, y = f.y, seed = f.seed;
  const cols = [R.teal[2], R.jade[3], R.jade[4]];
  const colsB = [R.jade[2], R.foxfire[3], R.foxfire[4]];
  const rise = Math.sin(Math.PI * clamp(k * 1.1, 0, 1)) ;
  const up = easeOut2(Math.min(1, k / 0.3));
  if (k < 0.07) { discPx(ctx, x, y - 6, a * 0.5, a * 0.4, INK0, 0.5); return; }
  // ring of flame tongues shooting upward
  for (let i = 0; i < 6; i++) {
    const h = hash1(seed + i * 19);
    const ang = i * TAU / 6 + seed * 0.3;
    const fx = x + Math.cos(ang) * a * 0.58, fy = y + Math.sin(ang) * a * 0.58 * 0.7 + 6;
    const hh = (28 + h * 22) * rise * up + 2;
    const yy = fy - (1 - up) * 8 - rise * 8;
    flamePx(ctx, fx, yy, 8, hh, i % 2 ? cols : cols, time, i * 1.37 + seed, clamp(1.3 - k * 0.7, 0, 1));
    if (i % 3 === 0) flamePx(ctx, fx, yy, 4, hh * 0.8, colsB, time, i * 2.1 + 1, clamp(1.2 - k * 0.7, 0, 1));
  }
  flamePx(ctx, x, y + 6 - rise * 10, 13, (48 + 10 * Math.sin(time * 10)) * rise + 2, cols, time, 4.2 + seed, clamp(1.3 - k * 0.7, 0, 1));
  flamePx(ctx, x, y + 5 - rise * 10, 5, 22 * rise + 1, [R.jade[4], R.foxfire[4], R.paper[5]], time, 1.7, clamp(1.2 - k * 0.7, 0, 1));
  if (k < 0.3) {
    const fk = 1 - k / 0.3;
    star4Px(ctx, x, y - 12, 10 + 10 * fk, 10 + 10 * fk, 2, R.jade[4], fk * 0.9);
    star4Px(ctx, x, y - 12, 6 + 6 * fk, 6 + 6 * fk, 2, R.paper[5], fk * 0.9);
  }
  // rising teal + peach embers
  for (let i = 0; i < 9; i++) {
    const h = hash1(seed + i * 41);
    const ph = clamp(k * 1.2 - h * 0.25, 0, 1);
    if (ph <= 0) continue;
    const ang = h * TAU + seed;
    const px = x + Math.cos(ang) * a * (0.2 + 0.7 * h) * (0.5 + 0.5 * ph) + Math.sin(time * 7 + i) * 3;
    const py = y + Math.sin(ang) * a * 0.5 * (0.5 + 0.5 * ph) - ph * (34 + h * 26);
    const al = (1 - ph * ph);
    diamondPx(ctx, px, py, 1, i % 3 === 0 ? R.foxfire[4] : R.jade[4], al);
    ctx.fillStyle = R.paper[5]; ctx.globalAlpha = al; ctx.fillRect(Math.round(px), Math.round(py), 1, 1); ctx.globalAlpha = 1;
  }
}

// 14 MIRROR_BURST — glassy crossed slash, star glint, shards
function fxMirrorBurstGround(ctx, f, k, time) {
  const a = f.a > 5 ? f.a : 34, x = f.x, y = f.y, sq = 0.84;
  const e = easeOut2(Math.min(1, k * 1.2)), fade = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
  if (fade <= 0.02) return;
  const r = a * (0.3 + 0.9 * e);
  ringPx(ctx, x, y, r + 2, 5, INK0, 0.3 * fade, sq);
  ringPx(ctx, x, y, r, 3, R.steel[3], 0.95 * fade, sq);
  ringPx(ctx, x, y, r - 1.5, 1, R.paper[5], 0.9 * fade, sq);
  arcPx(ctx, x, y, r * 0.7, 0, TAU, 2, R.teal[4], 0.8 * fade, sq, Math.round(a * 0.5), time * 22);
}
function fxMirrorBurst(ctx, f, k, time) {
  const a = f.a > 5 ? f.a : 34, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.07) { diamondPx(ctx, x, y, Math.round(a * 0.55), INK0, 0.62); star4Px(ctx, x, y, a * 0.9, a * 0.9, 3, INK0, 0.55); return; }
  const kk = (k - 0.07) / 0.93, e = easeOut2(kk);
  const green = kk < 0.5 ? 1 : Math.max(0, 1 - (kk - 0.5) / 0.5);
  for (let s = 0; s < 2; s++) {
    const base = seed * 0.5 + (s ? 1 : -1) * 0.78 + (s ? 1 : -1) * kk * 0.7;
    const Rr = a * (0.55 + 0.85 * e), th = a * 0.2 * (1 - kk * 0.8) + 1;
    const tf = (u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.7);
    const keep = kk < 0.5 ? null : (u) => (((u * 5 + seed * 0.13) % 1) + 1) % 1 < 1 - (kk - 0.5) / 0.5;
    crescentPx(ctx, x, y, Rr, th, base - 0.95, base + 0.95, [[0, 0.3, R.paper[5], R.steel[4], 0.5], [0.3, 0.7, R.steel[4], R.steel[3], 0.5], [0.7, 1, R.steel[3], R.teal[3], 0.5]], { thickFn: tf, keepFn: keep });
  }
  if (kk < 0.4) {
    const fk = 1 - kk / 0.4, arm = a * (0.55 + 0.75 * e) * (0.6 + 0.4 * fk);
    star4Px(ctx, x, y, arm, arm, 3, R.steel[4], 0.95);
    star4Px(ctx, x, y, arm * 0.66, arm * 0.66, 2, R.paper[5], 0.95);
    star4Px(ctx, x, y, arm * 0.95, arm * 0.38, 2, R.teal[4], 0.8 * fk);
    star4Px(ctx, x, y, arm * 0.38, arm * 0.95, 2, R.teal[4], 0.8 * fk);
    discPx(ctx, x, y, Math.max(1.5, a * 0.2 * fk), Math.max(1.5, a * 0.2 * fk), R.paper[5], 0.95);
  }
  ringPx(ctx, x, y, a * (0.3 + 0.9 * e), 2.5 * green + 0.5, R.steel[4], 0.85 * green);
  if (green > 0.02) arcPx(ctx, x, y, a * (0.5 + 1.3 * e), 0, TAU, 2, R.paper[4], 0.8 * green, 1, Math.max(4, Math.round(a * 0.8)), kk * 36);
  if (kk < 0.9) shardRing(ctx, x, y, kk, 10, a * 2.0, [R.steel[0], R.steel[1], R.steel[2], R.steel[3], R.paper[4], R.paper[5]], a * 0.16 + 1.6, seed, a * 1.4, 1, 0.4);
}

// 15 BOSS_SLAM — cracks, dust shock rings, rolling dust, rock shards, hot flash
function fxBossSlamGround(ctx, f, k, time) {
  const a = f.a > 10 ? f.a : 90, x = f.x, y = f.y, seed = f.seed;
  const grow = easeOut(clamp(k / 0.16, 0, 1));
  const fade = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
  if (fade <= 0.02) return;
  discPx(ctx, x, y, a * 0.62, a * 0.48, INK0, 0.45 * fade);
  discPx(ctx, x, y, a * 0.36, a * 0.28, R.verm[1], 0.45 * fade);
  for (let c = 0; c < 7; c++) {
    const { pts } = crackLine(seed * 13 + c * 101, a * 0.9, x, y, 5);
    const n = pts.length / 2;
    for (let i = 0; i + 1 < n; i++) {
      const u = i / (n - 1);
      if (u > grow) break;
      const u2 = Math.min(grow, (i + 1) / (n - 1));
      const x0 = pts[i * 2], y0 = pts[i * 2 + 1];
      const x1 = lerp(pts[i * 2], pts[(i + 1) * 2], (u2 - u) * (n - 1));
      const y1 = lerp(pts[i * 2 + 1], pts[(i + 1) * 2 + 1], (u2 - u) * (n - 1));
      linePx(ctx, x0 + 1, y0 + 2, x1 + 1, y1 + 2, 4, INK0, 0.6 * fade);
      linePx(ctx, x0, y0, x1, y1, 3, INK0, 0.92 * fade);
      linePx(ctx, x0, y0, x1, y1, 1, c % 2 ? R.foxfire[3] : R.verm[3], (0.65 + 0.3 * Math.sin(time * 18 + c)) * fade);
    }
  }
  const e = easeOut2(Math.min(1, k * 1.15));
  const r1 = a * (0.2 + 0.85 * e), r2 = a * (0.1 + 0.62 * easeOut2(Math.min(1, k * 1.3)));
  ringPx(ctx, x, y, r1 + 2, 7, INK0, 0.3 * fade, 0.82);
  ringPx(ctx, x, y, r1, 4 * (1 - k * 0.5), R.steel[3], 0.8 * fade, 0.82);
  ringPx(ctx, x, y, r1 - 1, 1.5, R.paper[3], 0.7 * fade, 0.82);
  arcPx(ctx, x, y, r2, 0, TAU, 3, R.verm[3], 0.85 * fade, 0.82, Math.max(4, Math.round(r2 * 0.7)), k * 26);
  arcPx(ctx, x, y, r2 * 0.94, 0, TAU, 1, R.gold[4], 0.8 * fade, 0.82, Math.max(4, Math.round(r2 * 0.5)), -k * 20);
}
function fxBossSlam(ctx, f, k, time) {
  const a = f.a > 10 ? f.a : 90, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.07) { star4Px(ctx, x, y, a * 0.55, a * 0.55, 8, INK0, 0.7); discPx(ctx, x, y, a * 0.3, a * 0.26, INK0, 0.6); return; }
  const kk = (k - 0.07) / 0.93, e = easeOut2(Math.min(1, kk * 1.2));
  if (kk < 0.36) {
    const fk = 1 - kk / 0.36, arm = a * (0.34 + 0.36 * e) * (0.6 + 0.4 * fk);
    star4Px(ctx, x, y, arm, arm * 0.9, Math.max(3, Math.round(a * 0.07)), R.verm[4], 0.95 * fk + 0.05);
    star4Px(ctx, x, y, arm * 0.7, arm * 0.62, Math.max(2, Math.round(a * 0.05)), R.gold[4], 0.95);
    star4Px(ctx, x, y, arm * 0.46, arm * 0.4, Math.max(2, Math.round(a * 0.035)), R.paper[5], 0.95);
    discPx(ctx, x, y, Math.max(2, a * 0.16 * fk + 2), Math.max(2, a * 0.16 * fk + 2), R.paper[5], 0.95);
  }
  if (kk < 0.85) {
    for (let i = 0; i < 10; i++) {
      const h = hash1(seed + i * 31), h2 = hash1(seed + i * 67 + 5);
      const ang = i * TAU / 10 + h * 0.5;
      const d = a * (0.25 + (0.5 + 0.35 * h2) * e);
      const px = x + Math.cos(ang) * d, py = y + Math.sin(ang) * d * 0.82 - (1 - h) * 6 * kk;
      const r = (7 + h2 * 8) * (0.4 + 0.75 * e) * (1 - Math.pow(kk, 2.2));
      if (r < 1.2) continue;
      const al = (1 - kk) * 0.55;
      discPx(ctx, px, py, r, r * 0.8, i % 2 ? R.steel[2] : R.steel[3], al);
      discPx(ctx, px - r * 0.25, py - r * 0.25, r * 0.5, r * 0.42, R.paper[2], al * 0.6);
    }
  }
  if (kk < 0.9) shardRing(ctx, x, y, kk, 12, a * 1.15, [R.ink[0], R.steel[1], R.steel[2], R.steel[3], R.paper[3], R.paper[4]], a * 0.075 + 1.8, seed, a * 2.2, 1, 0.3);
  if (kk < 0.7) sparkStreaks(ctx, x, y, kk, 12, a * 0.2, a * 1.2, R.foxfire, seed + 13, 1);
  if (kk < 0.6) petalFountain(ctx, x, y, kk, 6, a * 0.3, a * 0.9, R.steel, seed + 29, 1.3, 40, 0);
}

// 16 BOSS_DASH — lane streaks, rushing chevrons, leading crescent, dust
function fxBossDash(ctx, f, k, time) {
  const x0 = f.x, y0 = f.y, x1 = f.ax, y1 = f.ay;
  let dx = x1 - x0, dy = y1 - y0; const L = Math.hypot(dx, dy); if (L < 8) return;
  dx /= L; dy /= L; const nx = -dy, ny = dx, ang = Math.atan2(dy, dx), seed = f.seed;
  const w = f.a > 3 ? f.a : 16;
  const e = easeOut2(Math.min(1, k / 0.25));
  const u0 = Math.pow(clamp((k - 0.25) / 0.75, 0, 1), 1.4) * 0.9, u1 = e;
  if (u1 - u0 < 0.03) return;
  const ax = x0 + dx * L * u0, ay = y0 + dy * L * u0, bx = x0 + dx * L * u1, by = y0 + dy * L * u1;
  fillPolyPx(ctx, [ax + nx * w, ay + ny * w, bx + nx * w, by + ny * w, bx - nx * w, by - ny * w, ax - nx * w, ay - ny * w], INK0, 0.3);
  fillPolyPx(ctx, [ax + nx * w * 0.7, ay + ny * w * 0.7, bx + nx * w * 0.7, by + ny * w * 0.7, bx - nx * w * 0.7, by - ny * w * 0.7, ax - nx * w * 0.7, ay - ny * w * 0.7], R.violet[2], 0.3);
  for (let i = 0; i < 5; i++) {
    const h = hash1(seed + i * 23), off = (i - 2) * w * 0.42 + (h - 0.5) * 4;
    const s0 = lerp(u0, u1, (((i * 0.17 + 0.05) % 1) * 0.85)), s1 = Math.min(u1, s0 + 0.16 + h * 0.16);
    linePx(ctx, x0 + dx * L * s0 + nx * off, y0 + dy * L * s0 + ny * off, x0 + dx * L * s1 + nx * off, y0 + dy * L * s1 + ny * off, i % 2 ? 2 : 1, i % 2 ? R.violet[4] : R.paper[4], 0.85 * (1 - k * 0.4));
  }
  const n = 4;
  for (let i = 0; i < n; i++) {
    const uu = u0 + ((((i / n) + time * 2.2) % 1) * (u1 - u0));
    const cx = x0 + dx * L * uu, cy = y0 + dy * L * uu;
    const al = 0.85 * (1 - k * 0.5);
    dodgeChevron(ctx, cx, cy, dx, dy, w * 0.55, R.violet[4], al, 2);
    dodgeChevron(ctx, cx, cy, dx, dy, w * 0.3, R.paper[4], al, 1);
  }
  if (e > 0.5) {
    const Rr = w * 1.7, th = w * 0.7 * (1 - k * 0.55);
    const tf = (u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.7);
    crescentPx(ctx, bx, by, Rr + 2, th + 3, ang - 1.15, ang + 1.15, [[0, 1, INK0, INK0, 0, 0.5]], { thickFn: tf });
    crescentPx(ctx, bx, by, Rr, th, ang - 1.15, ang + 1.15, [[0, 0.22, R.paper[5], R.violet[4], 0.4], [0.22, 0.55, R.violet[4], R.violet[3], 0.45], [0.55, 1, R.violet[3], R.violet[1], 0.5]], { thickFn: tf });
  }
  if (k < 0.8) {
    for (let i = 0; i < 5; i++) {
      const h = hash1(seed + i * 41), uu = u0 + (i + 0.5) / 5 * (u1 - u0);
      const px = x0 + dx * L * uu + nx * w * (h - 0.5) * 1.4, py = y0 + dy * L * uu + ny * w * (h - 0.5) * 1.4 + 4;
      const r = (5 + h * 5) * (0.5 + 0.7 * e) * (1 - (k / 0.8) * 0.8);
      if (r > 1) { discPx(ctx, px, py, r, r * 0.8, R.steel[2], (1 - k) * 0.45); discPx(ctx, px - r * 0.2, py - r * 0.2, r * 0.5, r * 0.4, R.steel[4], (1 - k) * 0.3); }
    }
  }
}

// 17 BELL_TOLL — triple expanding gold ring + bell flash + sound arcs
function fxBellTollGround(ctx, f, k, time) {
  const a = f.a > 10 ? f.a : 120, x = f.x, y = f.y, sq = 0.86, gold = R.gold, paper = R.paper;
  for (let j = 0; j < 3; j++) {
    const kk = clamp((k - j * 0.12) / 0.8, 0, 1);
    if (kk <= 0 || kk >= 1) continue;
    const e = easeOut2(kk), r = a * (0.12 + 0.88 * e) * (1 - j * 0.07);
    const fade = Math.pow(1 - kk, 0.8);
    const th = Math.max(1, (4.5 - j) * (1 - kk * 0.5));
    if (kk < 0.5) {
      ringPx(ctx, x, y, r + 1.5, th + 3, INK0, 0.3 * fade, sq);
      ringPx(ctx, x, y, r, th, gold[2 + (j % 2)], 0.92 * fade, sq);
      ringPx(ctx, x, y, r - 0.5, Math.max(1, th - 1.6), j === 0 ? gold[4] : paper[4], 0.9 * fade, sq);
    } else {
      const kk2 = (kk - 0.5) / 0.5, per = Math.max(4, Math.round(lerp(r * 1.3, r * 0.26, kk2)));
      arcPx(ctx, x, y, r, 0, TAU, Math.max(1, Math.round(th)), gold[2 + (j % 2)], 0.9 * fade, sq, per, kk2 * 40 + j * 3);
      arcPx(ctx, x, y, r, 0, TAU, 1, paper[4], 0.85 * fade, sq, per, kk2 * 40 + j * 3);
    }
    if (j === 0 && kk < 0.45) for (let i = 0; i < 8; i++) { const ang = i * TAU / 8 + 0.2; diamondPx(ctx, x + Math.cos(ang) * r, y + Math.sin(ang) * r * sq, 1, gold[4], 0.85 * fade); }
  }
}
function fxBellTollOver(ctx, f, k, time) {
  const a = f.a > 10 ? f.a : 120, x = f.x, y = f.y, seed = f.seed, gold = R.gold;
  if (k < 0.06) { star4Px(ctx, x, y - 20, a * 0.3, a * 0.3, 5, INK0, 0.6); return; }
  const kk = (k - 0.06) / 0.94;
  if (kk < 0.42) {
    const fk = 1 - kk / 0.42, cy = y - 20, arm = (18 + 26 * easeOut2(kk / 0.42)) * (0.65 + 0.35 * fk);
    star4Px(ctx, x, cy, arm, arm, 4, gold[3], 0.95);
    star4Px(ctx, x, cy, arm * 0.72, arm * 0.72, 3, gold[4], 0.95);
    star4Px(ctx, x, cy, arm * 0.46, arm * 0.46, 2, R.paper[5], 0.95);
    discPx(ctx, x, cy, 3 + 5 * fk, 3 + 5 * fk, R.paper[5], 0.95);
    const bs = 0.7 + 0.3 * fk;
    discPx(ctx, x, cy + 8 * bs, 9 * bs, 8 * bs, gold[3], 0.92 * fk);
    discPx(ctx, x - 2 * bs, cy + 6 * bs, 4 * bs, 3 * bs, gold[4], 0.92 * fk);
    ctx.fillStyle = gold[4]; ctx.globalAlpha = 0.95 * fk; ctx.fillRect(Math.round(x - 10 * bs), Math.round(cy + 15 * bs), Math.round(20 * bs), 3); ctx.globalAlpha = 1;
    discPx(ctx, x, cy + 20 * bs, 2.6 * bs, 2.6 * bs, R.paper[5], 0.95 * fk);
  }
  for (let j = 0; j < 4; j++) {
    const kk2 = clamp((kk - j * 0.1) / 0.6, 0, 1);
    if (kk2 <= 0 || kk2 >= 1) continue;
    const r = 20 + a * 0.75 * easeOut2(kk2) * (0.7 + j * 0.1);
    const al = (1 - kk2) * 0.85;
    arcPx(ctx, x, y - 20, r, -1.05, -0.35, 2, gold[4], al, 1, 0, 0);
    arcPx(ctx, x, y - 20, r, Math.PI + 0.35, Math.PI + 1.05, 2, gold[4], al, 1, 0, 0);
  }
  for (let i = 0; i < 8; i++) {
    const h = hash1(seed + i * 37), ph = clamp(kk * 1.2 - h * 0.2, 0, 1);
    if (ph <= 0) continue;
    const ang = h * TAU + seed, d = a * 0.55 * (0.3 + 0.7 * h) * easeOut2(ph);
    const px = x + Math.cos(ang) * d, py = y + Math.sin(ang) * d * 0.6 - 26 + ph * 30 + h * 10;
    const al = Math.sin(Math.PI * ph);
    if (i % 2) star4Px(ctx, px, py, 3.4 * al + 0.4, 3.4 * al + 0.4, 2, gold[4], 0.9 * al); else diamondPx(ctx, px, py, 1, R.paper[4], 0.9 * al);
  }
}

// 18 FEATHER — fluttering crane feather + ink landing ripple
function fxFeatherGround(ctx, f, k, time) {
  const x = f.x, y = f.y, sq = 0.8;
  const e = easeOut2(Math.min(1, k * 1.4)), fade = 1 - k * k;
  if (fade <= 0.02) return;
  const r = 6 + 26 * e;
  ringPx(ctx, x, y, r, 2, R.paper[4], 0.8 * fade, sq);
  ringPx(ctx, x, y, r * 0.6, 1, R.steel[4], 0.7 * fade, sq);
  discPx(ctx, x, y, 6 + 4 * e, (6 + 4 * e) * sq, INK0, 0.35 * fade);
  arcPx(ctx, x, y, 10 + 10 * e, 0, TAU, 1, R.ink[4], 0.7 * fade, sq, 4, k * 22);
  if (k > 0.18) {
    for (let i = 0; i < 4; i++) {
      const h = hash1(f.seed + i * 31), ang = h * TAU;
      const rr = 12 + 20 * e * (0.5 + 0.5 * h);
      const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr * 0.6;
      discPx(ctx, px, py, 2.2, 1.7, R.ink[3], 0.85 * fade);
      ctx.fillStyle = R.steel[3]; ctx.globalAlpha = 0.8 * fade; ctx.fillRect(Math.round(px) - 1, Math.round(py) - 1, 1, 1); ctx.globalAlpha = 1;
    }
  }
}
function fxFeatherOver(ctx, f, k, time) {
  const x = f.x, y = f.y, seed = f.seed;
  if (k < 0.05) { diamondPx(ctx, x, y - 16, 9, INK0, 0.5); return; }
  const kk = (k - 0.05) / 0.95;
  const drop = 1 - easeOut2(Math.min(1, kk * 2.2));
  const fx = x + Math.sin(kk * 11 + seed) * 9 * drop, fy = y - 30 * drop;
  const rot = -0.5 + Math.sin(kk * 9 + seed) * 0.6 * drop + kk * 0.5;
  const er = kk < 0.6 ? 0 : kk < 0.82 ? 1 : 2;
  if (kk < 0.9) {
    stampMask(ctx, M_FEATHER, fx, fy, rot, R.paper, 3, 0.96, 2.3, er, 0);
    discPx(ctx, fx + Math.cos(rot) * 12, fy + Math.sin(rot) * 12, 2.4, 2.4, R.crimson[3], 0.95);
  }
  for (let i = 0; i < 2; i++) {
    const h = hash1(seed + i * 17), ph = clamp(kk * 1.3 - 0.1, 0, 1);
    stampMask(ctx, M_PETAL, x + (h - 0.5) * 30 * ph, y - 18 - ph * 14, h * 6 + kk * 5, R.paper, 3, (1 - ph) * 0.9, 1.3, ph > 0.7 ? 1 : 0, 0);
  }
  if (kk > 0.25 && kk < 0.6) {
    const fk = 1 - Math.abs(kk - 0.38) / 0.16;
    if (fk > 0) { star4Px(ctx, x, y - 2, 9 * fk + 2, 9 * fk + 2, 2, R.paper[5], fk); discPx(ctx, x, y - 2, 4 * fk + 1, 4 * fk + 1, R.paper[4], fk); }
  }
}

// 19 SKILL_FLARE — generic active-skill cast flash in its colour
function fxSkillFlareGround(ctx, f, k, time) {
  const ramp = rampOf(f.c, 7), a = f.a > 6 ? f.a : 40, x = f.x, y = f.y, sq = 0.8;
  const e = easeOut2(Math.min(1, k * 1.25)), fade = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
  if (fade <= 0.02) return;
  const r = a * (0.25 + 0.85 * e);
  ringPx(ctx, x, y, r + 2, 5, INK0, 0.32 * fade, sq);
  ringPx(ctx, x, y, r, 3, ramp[3], 0.95 * fade, sq);
  ringPx(ctx, x, y, r - 1.5, 1, ramp[5], 0.9 * fade, sq);
  arcPx(ctx, x, y, r * 0.74, 0, TAU, 2, ramp[4], 0.85 * fade, sq, Math.round(a * 0.36), time * 20);
  arcPx(ctx, x, y, r * 0.5, 0, TAU, 2, R.gold[4], 0.75 * fade, sq, Math.round(a * 0.24), -time * 24);
  for (let i = 0; i < 8; i++) {
    const ang = i * TAU / 8 + 0.2;
    const px = x + Math.cos(ang) * r * 1.08, py = y + Math.sin(ang) * r * 1.08 * sq;
    linePx(ctx, x + Math.cos(ang) * r * 0.86, y + Math.sin(ang) * r * 0.86 * sq, px, py, 2, ramp[4], 0.85 * fade);
    diamondPx(ctx, x + Math.cos(ang) * (r + 6), y + Math.sin(ang) * (r + 6) * sq, 1, ramp[5], 0.9 * fade);
  }
}
function fxSkillFlareOver(ctx, f, k, time) {
  const ramp = rampOf(f.c, 7), a = f.a > 6 ? f.a : 40, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.06) { diamondPx(ctx, x, y - 12, Math.round(a * 0.3), INK0, 0.55); return; }
  const kk = (k - 0.06) / 0.94, e = easeOut2(kk);
  if (kk < 0.42) {
    const fk = 1 - kk / 0.42, cy = y - 12, arm = a * (0.45 + 0.5 * e) * (0.6 + 0.4 * fk);
    star4Px(ctx, x, cy, arm, arm, 3, ramp[4], 0.95);
    star4Px(ctx, x, cy, arm * 0.66, arm * 0.66, 2, ramp[5], 0.95);
    star4Px(ctx, x, cy, arm * 1.05, arm * 0.45, 2, R.gold[4], 0.85 * fk);
    star4Px(ctx, x, cy, arm * 0.45, arm * 1.05, 2, R.gold[4], 0.85 * fk);
    discPx(ctx, x, cy, Math.max(1.5, 4 * fk + 1), Math.max(1.5, 4 * fk + 1), R.paper[5], 0.95);
  }
  if (kk < 0.62) {
    const Rr = a * (0.5 + 0.7 * e), rot = seed + kk * 4.2;
    crescentPx(ctx, x, y - 12, Rr, a * 0.12 * (1 - kk), rot, rot + 2.4, [[0, 0.35, ramp[5], ramp[4], 0.4], [0.35, 1, ramp[4], ramp[3], 0.45]], { thickFn: (u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.7) });
  }
  for (let i = 0; i < 7; i++) {
    const h = hash1(seed + i * 43), ph = (kk * 1.3 + h) % 1;
    const ang = h * TAU + kk * 1.5, rad = a * (0.3 + 0.85 * ph);
    const px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad * 0.7 - ph * 34;
    const al = Math.sin(Math.PI * ph);
    if (al < 0.08) continue;
    if (i % 2) star4Px(ctx, px, py, 4 * al + 0.5, 4 * al + 0.5, 2, i % 3 ? ramp[4] : R.gold[4], al); else diamondPx(ctx, px, py, 1, ramp[5], al);
  }
}

// 20 DEATH_POP — enemy kind c -> colour; ink blobs, talismans, smoke ring, soul wisp
const DEATH_COL = [4, 1, 7, 9, 8, 7, 3];
function fxDeathPopGround(ctx, f, k, time) {
  const x = f.x, y = f.y, ci = clamp(f.c | 0, 0, 6);
  const ramp = rampOf(DEATH_COL[ci], 4);
  const e = easeOut2(Math.min(1, k * 1.3)), fade = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
  if (fade <= 0.02) return;
  const sq = 0.8, r = 20 + 34 * e;
  discPx(ctx, x, y, 14 + 6 * e, (14 + 6 * e) * sq, ramp[1], 0.42 * fade);
  ringPx(ctx, x, y, r, 2.5, ramp[3], 0.85 * fade, sq);
  arcPx(ctx, x, y, r * 0.72, 0, TAU, 2, R.ink[3], 0.8 * fade, sq, 5, k * 30);
  for (let i = 0; i < 6; i++) {
    const ang = i * TAU / 6 + f.seed, d = (24 + 30 * e) * (0.5 + 0.5 * hash1(f.seed + i * 31));
    discPx(ctx, x + Math.cos(ang) * d, y + Math.sin(ang) * d * sq, 3.2, 2.4, R.ink[2], 0.75 * fade);
  }
}
function fxDeathPop(ctx, f, k, time) {
  const x = f.x, y = f.y, seed = f.seed, ci = clamp(f.c | 0, 0, 6);
  const ramp = rampOf(DEATH_COL[ci], 4);
  const a = f.a > 4 ? f.a : 16;
  if (k < 0.08) { star4Px(ctx, x, y - 12, a * 1.6, a * 1.6, 5, INK0, 0.7); discPx(ctx, x, y - 12, a, a, INK0, 0.6); return; }
  const kk = (k - 0.08) / 0.92, e = easeOut2(Math.min(1, kk * 1.2));
  if (kk < 0.34) {
    const fk = 1 - kk / 0.34, cy = y - 12, arm = a * (0.56 + 0.52 * e) * (0.6 + 0.4 * fk);
    star4Px(ctx, x, cy, arm, arm, Math.max(2, Math.round(a * 0.18)), ramp[4], 0.85);
    star4Px(ctx, x, cy, arm * 0.62, arm * 0.62, Math.max(2, Math.round(a * 0.12)), ramp[3], 0.85);
    discPx(ctx, x, cy, Math.max(2, a * 0.18 * fk + 1.2), Math.max(2, a * 0.18 * fk + 1.2), ramp[5], 0.8);
  }
  for (let i = 0; i < 6; i++) {
    const h = hash1(seed + i * 37), h2 = hash1(seed + i * 79 + 3);
    const ang = (i + h * 0.7) * TAU / 6;
    const d = a * (0.5 + 1.9 * e) * (0.6 + 0.4 * h2);
    const px = x + Math.cos(ang) * d, py = y - 12 + Math.sin(ang) * d * 0.85 + 26 * kk * kk;
    let r = a * 0.18 * (0.6 + 0.7 * h) * (1 - kk * 0.5);
    if (kk > 0.62) r *= 1 - (kk - 0.62) / 0.38 * 0.85;
    if (r < 0.6) continue;
    discPx(ctx, px, py, r, r * 0.86, ramp[2], 0.92);
    discPx(ctx, px - r * 0.2, py - r * 0.2, r * 0.55, r * 0.46, ramp[4], 0.92);
    if (r > 1.6) { ctx.fillStyle = R.paper[4]; ctx.fillRect(Math.round(px - r * 0.4), Math.round(py - r * 0.4), 1, 1); }
  }
  if (kk < 0.86) shardRing(ctx, x, y - 12, kk, 7, a * 2.4, ramp, a * 0.17 + 1.2, seed, a * 2.6, 1, 0.4);
  if (kk < 0.8) {
    for (let i = 0; i < 3; i++) {
      const h = hash1(seed + i * 53), ang = (i + 0.5) * TAU / 3 + h, d = a * (0.5 + 1.4 * e);
      const px = x + Math.cos(ang) * d, py = y - 12 + Math.sin(ang) * d * 0.8 - 8 * kk + 20 * kk * kk;
      const rot = kk * 9 * (i % 2 ? 1 : -1) + h;
      const c = Math.cos(rot), s = Math.sin(rot);
      ctx.fillStyle = i === 0 ? R.paper[3] : ramp[4];
      for (let j = -4; j <= 4; j++) ctx.fillRect(Math.round(px + c * j * 0.9), Math.round(py + s * j * 0.9), 2, 2);
      ctx.fillStyle = R.ink[3]; ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
    }
  }
  if (kk > 0.12 && kk < 0.95) {
    const w = (kk - 0.12) / 0.83, wy = y - 18 - w * 34, wx = x + Math.sin(w * 7 + seed) * 5;
    const al = Math.sin(Math.PI * w);
    discPx(ctx, wx, wy, 3.6 - w * 1.6, 4.6 - w * 1.8, ramp[4], al);
    discPx(ctx, wx, wy, 2 - w, 2.6 - w, R.paper[5], al);
    ctx.fillStyle = ramp[4]; ctx.globalAlpha = al * 0.8;
    ctx.fillRect(Math.round(wx - 2), Math.round(wy + 5), 1, 3); ctx.fillRect(Math.round(wx + 1), Math.round(wy + 4), 1, 2);
    ctx.globalAlpha = 1;
  }
  if (kk < 0.8) {
    for (let i = 0; i < 6; i++) {
      const h = hash1(seed + i * 61), ang = i * TAU / 6 + h * 0.5, d = a * (0.3 + 1.2 * e);
      const px = x + Math.cos(ang) * d, py = y - 6 + Math.sin(ang) * d * 0.75 - 6 * kk;
      const r = (4 + h * 4) * (0.5 + 0.7 * e) * (1 - kk * 0.75);
      if (r > 1) { discPx(ctx, px, py, r, r * 0.85, R.steel[2], (1 - kk) * 0.5); discPx(ctx, px - r * 0.2, py - r * 0.2, r * 0.5, r * 0.4, R.paper[2], (1 - kk) * 0.35); }
    }
  }
}

// 21 SHOCK_RING — ground shockwave ring eroding into dashes
function fxShockRingGround(ctx, f, k, time) {
  const ramp = rampOf(f.c, 2), a = f.a > 6 ? f.a : 60, x = f.x, y = f.y, sq = 0.86;
  const e = easeOut2(Math.min(1, k * 1.12));
  const r = a * (0.12 + 0.88 * e), fade = 1 - Math.pow(k, 2.2);
  if (fade <= 0.02) return;
  const th = Math.max(1, 5 * (1 - k * 0.6));
  ringPx(ctx, x, y, r + 1.5, th + 3, INK0, 0.3 * fade, sq);
  if (k < 0.45) {
    ringPx(ctx, x, y, r, th, ramp[3], 0.92 * fade, sq);
    ringPx(ctx, x, y, r - 0.6, Math.max(1, th - 1.6), ramp[4], 0.85 * fade, sq);
  } else {
    const kk2 = (k - 0.45) / 0.55, per = Math.max(4, Math.round(lerp(r * 1.2, r * 0.28, kk2)));
    arcPx(ctx, x, y, r, 0, TAU, Math.max(1, Math.round(th)), ramp[3], 0.92 * fade, sq, per, kk2 * 40);
    arcPx(ctx, x, y, r, 0, TAU, 1, ramp[4], 0.85 * fade, sq, per, kk2 * 40);
  }
  if (k < 0.3) ringPx(ctx, x, y, r * 0.9, 1, ramp[5], 0.8 * (1 - k / 0.3), sq);
  if (k > 0.2) arcPx(ctx, x, y, Math.max(4, r - 10 - 14 * k), 0, TAU, 2, ramp[4], 0.6 * fade, sq, Math.max(4, Math.round(r * 0.5)), k * 30);
  if (k < 0.7) for (let i = 0; i < 8; i++) { const ang = i * TAU / 8 + f.seed; diamondPx(ctx, x + Math.cos(ang) * r, y + Math.sin(ang) * r * sq, 1, ramp[5], 0.85 * fade); }
}

// 22 INK_SPLASH — dark glossy ink blobs + splash crown
function fxInkSplashGround(ctx, f, k, time) {
  const a = f.a > 5 ? f.a : 20, x = f.x, y = f.y, seed = f.seed, sq = 0.8;
  const e = easeOut2(Math.min(1, k * 1.4)), fade = 1 - k * k;
  if (fade <= 0.02) return;
  discPx(ctx, x, y, a * (0.5 + 0.75 * e), a * (0.5 + 0.75 * e) * sq, R.ink[1], 0.72 * fade);
  discPx(ctx, x - 1, y - 1, a * (0.3 + 0.42 * e), a * (0.3 + 0.42 * e) * sq, R.steel[1], 0.7 * fade);
  discPx(ctx, x - a * 0.18, y - a * 0.16 * sq, a * 0.2 * (0.5 + e), a * 0.16 * (0.5 + e) * sq, R.steel[3], 0.6 * fade);
  for (let i = 0; i < 7; i++) {
    const h = hash1(seed + i * 31), ang = i * TAU / 7 + h * 0.5, r1 = a * (0.8 + 0.9 * e) * (0.6 + 0.5 * h);
    discPx(ctx, x + Math.cos(ang) * r1, y + Math.sin(ang) * r1 * sq, 2.4 + h * 2.2, 1.8 + h * 1.6, R.ink[2], 0.85 * fade);
  }
  ringPx(ctx, x, y, a * (0.4 + 1.05 * e), 3, R.teal[4], 0.85 * fade, sq);
  ringPx(ctx, x, y, a * (0.4 + 1.05 * e), 1, R.paper[4], 0.7 * fade, sq);
  ctx.fillStyle = R.steel[3]; ctx.globalAlpha = 0.75 * fade; ctx.fillRect(Math.round(x - a * 0.3), Math.round(y - a * 0.3 * sq), 2, 1); ctx.globalAlpha = 1;
}
function fxInkSplash(ctx, f, k, time) {
  const a = f.a > 5 ? f.a : 20, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.06) { diamondPx(ctx, x, y - 8, Math.round(a * 0.5), INK0, 0.55); return; }
  const kk = (k - 0.06) / 0.94, e = easeOut2(Math.min(1, kk * 1.25));
  for (let i = 0; i < 10; i++) {
    const h = hash1(seed + i * 43), h2 = hash1(seed + i * 71 + 1);
    const ang = (i + h * 0.8) * TAU / 10;
    const d = a * (0.4 + 2.2 * e) * (0.55 + 0.45 * h2);
    const px = x + Math.cos(ang) * d, py = y - 8 + Math.sin(ang) * d * 0.9 - 26 * kk + 48 * kk * kk;
    let r = (2.8 + h * 3.6) * (1 - kk * 0.3);
    if (kk > 0.55) r *= 1 - (kk - 0.55) / 0.45 * 0.9;
    if (r < 0.5) continue;
    discPx(ctx, px - Math.cos(ang) * r * 0.5, py - Math.sin(ang) * r * 0.5, r * 0.8, r * 0.66, R.ink[4], 0.95);
    discPx(ctx, px, py, r, r * 0.86, R.ink[3], 0.98);
    discPx(ctx, px - r * 0.28, py - r * 0.28, r * 0.46, r * 0.4, R.steel[4], 0.98);
    if (r > 2.4) { ctx.fillStyle = R.paper[4]; ctx.fillRect(Math.round(px - r * 0.35), Math.round(py - r * 0.35), 1, 1); }
  }
  if (kk < 0.45) {
    const fk = 1 - kk / 0.45;
    for (let i = 0; i < 5; i++) {
      const ang = i * TAU / 5 + seed, r0 = a * (0.5 + 0.9 * e), r1 = r0 + a * 0.5 * fk;
      linePx(ctx, x + Math.cos(ang) * r0, y - 8 + Math.sin(ang) * r0 * 0.8, x + Math.cos(ang) * r1, y - 8 + Math.sin(ang) * r1 * 0.8, 2, R.ink[3], 0.9 * fk);
    }
  }
}

// 23 GOLD_RING — confirmation / gate / level-up ring
function fxGoldRingGround(ctx, f, k, time) {
  const ramp = rampOf(f.c, 2), a = f.a > 6 ? f.a : 40, x = f.x, y = f.y, sq = 0.82, seed = f.seed;
  const e = easeOut2(Math.min(1, k * 1.25)), fade = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
  if (fade <= 0.02) return;
  const r = a * (0.2 + 0.86 * e);
  ringPx(ctx, x, y, r + 2, 5, INK0, 0.32 * fade, sq);
  ringPx(ctx, x, y, r, 3, ramp[3], 0.95 * fade, sq);
  ringPx(ctx, x, y, r - 1.5, 1, ramp[5], 0.92 * fade, sq);
  arcPx(ctx, x, y, r * 0.72, 0, TAU, 2, ramp[4], 0.85 * fade, sq, Math.max(4, Math.round(a * 0.4)), time * 16);
  for (let i = 0; i < 8; i++) {
    const ang = i * TAU / 8 + seed;
    diamondPx(ctx, x + Math.cos(ang) * (r + 5), y + Math.sin(ang) * (r + 5) * sq, 2, INK0, 0.45 * fade);
    diamondPx(ctx, x + Math.cos(ang) * (r + 5), y + Math.sin(ang) * (r + 5) * sq, 1, ramp[4], 0.95 * fade);
  }
}
function fxGoldRingOver(ctx, f, k, time) {
  const ramp = rampOf(f.c, 2), a = f.a > 6 ? f.a : 40, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.06) return;
  const kk = (k - 0.06) / 0.94, e = easeOut2(kk);
  for (let i = 0; i < 6; i++) {
    const h = hash1(seed + i * 29), ph = (kk * 1.3 + h) % 1;
    const ang = h * TAU + seed, rad = a * (0.35 + 0.7 * e) * (0.5 + 0.5 * h);
    const px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad * 0.7 - ph * 30 - 4;
    const al = Math.sin(Math.PI * ph);
    if (al < 0.08) continue;
    star4Px(ctx, px, py, 3.6 * al + 0.5, 3.6 * al + 0.5, 2, ramp[4], al);
    if (i % 2 === 0) discPx(ctx, px, py, 1.2, 1.2, R.paper[5], al);
  }
  if (kk < 0.3) {
    const fk = 1 - kk / 0.3;
    star4Px(ctx, x, y - 10, 8 + 12 * e, 8 + 12 * e, 2, ramp[4], 0.9 * fk);
    star4Px(ctx, x, y - 10, 5 + 7 * e, 5 + 7 * e, 2, R.paper[5], 0.9 * fk);
  }
}

// 24 MOONRISE — moon seal, rising crescent moon, rotating rays, upward petal streams
function fxMoonriseGround(ctx, f, k, time) {
  const a = f.a > 20 ? f.a : 90, x = f.x, y = f.y, seed = f.seed;
  const fade = k < 0.72 ? 1 : 1 - (k - 0.72) / 0.28;
  if (fade <= 0.02) return;
  const grow = easeOut2(clamp(k / 0.32, 0, 1));
  const e2 = easeOut2(clamp((k - 0.1) / 0.6, 0, 1));
  const sq = 0.74, Rr = a * (0.3 + 0.75 * grow + 0.25 * e2);
  const gold = R.gold, petal = R.petal, paper = R.paper;
  discPx(ctx, x, y, Rr, Rr * sq, R.violet[0], 0.35 * fade);
  discPx(ctx, x, y, Rr * 0.8, Rr * 0.8 * sq, petal[2], 0.2 * fade);
  for (let j = 0; j < 3; j++) {
    const rr = Rr * (1 - j * 0.16), col = j === 0 ? gold[3] : j === 1 ? petal[3] : paper[4];
    ringPx(ctx, x, y, rr + 1.5, 5, INK0, 0.3 * fade, sq);
    ringPx(ctx, x, y, rr, j === 0 ? 3 : 2, col, 0.95 * fade, sq);
    ringPx(ctx, x, y, rr - 1.5, 1, j === 0 ? gold[5] : paper[5], 0.9 * fade, sq);
  }
  arcPx(ctx, x, y, Rr * 1.06, 0, TAU, 2, gold[4], 0.85 * fade, sq, Math.round(Rr * 0.35), time * 20);
  arcPx(ctx, x, y, Rr * 0.66, 0, TAU, 2, petal[4], 0.85 * fade, sq, Math.round(Rr * 0.26), -time * 24);
  for (let i = 0; i < 12; i++) {
    const ang = i * TAU / 12 + k * 0.6;
    const c = Math.cos(ang), s = Math.sin(ang) * sq;
    linePx(ctx, x + c * Rr * 0.86, y + s * Rr * 0.86, x + c * Rr * 0.96, y + s * Rr * 0.96, 2, i % 2 ? gold[4] : paper[4], 0.9 * fade);
    diamondPx(ctx, x + c * (Rr * 1.02 + 5), y + s * (Rr * 1.02 + 5), i % 3 === 0 ? 2 : 1, i % 2 ? gold[4] : petal[4], 0.9 * fade);
  }
  const mr = Rr * 0.3;
  if (mr > 2) {
    discPx(ctx, x, y, mr, mr * sq, gold[4], 0.92 * fade);
    discPx(ctx, x, y, mr * 0.7, mr * 0.7 * sq, gold[5], 0.9 * fade);
    discPx(ctx, x + mr * 0.42, y - mr * 0.16 * sq, mr * 0.82, mr * 0.82 * sq, R.violet[2], 0.92 * fade);
    ctx.fillStyle = paper[5]; ctx.globalAlpha = 0.9 * fade; ctx.fillRect(Math.round(x - mr * 0.5), Math.round(y - mr * 0.2), 2, 2); ctx.globalAlpha = 1;
  }
}
function fxMoonriseOver(ctx, f, k, time) {
  const a = f.a > 20 ? f.a : 90, x = f.x, y = f.y, seed = f.seed, gold = R.gold, petal = R.petal, paper = R.paper;
  if (k < 0.05) { star4Px(ctx, x, y - 16, a * 0.7, a * 0.7, 7, INK0, 0.65); return; }
  const kk = clamp(k / 0.95, 0, 1);
  const rise = easeOut(clamp((kk - 0.08) / 0.42, 0, 1));
  const fall = kk < 0.72 ? 1 : 1 - (kk - 0.72) / 0.28;
  if (fall <= 0.02) return;
  const mx = x, my = y - 26 - 34 * rise - 5 * Math.sin(kk * 3), mr = 24 + 11 * rise;
  if (kk < 0.82) {
    const rayK = clamp(kk / 0.3, 0, 1), rFade = kk < 0.5 ? 1 : 1 - (kk - 0.5) / 0.32;
    const rot = seed + kk * 0.9, n = 16;
    for (let i = 0; i < n; i++) {
      const ang = rot + i * TAU / n, long = i % 2 === 0;
      const r0 = mr + 6, r1 = r0 + (long ? a * 0.95 : a * 0.55) * easeOut(rayK) * (0.75 + 0.25 * Math.sin(time * 6 + i));
      const c = Math.cos(ang), s = Math.sin(ang), nx = -s, ny = c;
      const w0 = long ? 3.4 : 2.2, w1 = 0.6;
      const px1 = mx + c * r1, py1 = my + s * r1, px0 = mx + c * r0, py0 = my + s * r0;
      const al = (long ? 0.85 : 0.6) * rFade * fall;
      fillPolyPx(ctx, [px0 + nx * w0, py0 + ny * w0, px1 + nx * w1, py1 + ny * w1, px1 - nx * w1, py1 - ny * w1, px0 - nx * w0, py0 - ny * w0], long ? gold[4] : petal[4], al);
      linePx(ctx, px0, py0, px1, py1, 1, paper[5], al * 0.9);
    }
  }
  // faint full-moon halo ring
  if (kk < 0.75) {
    ringPx(ctx, mx, my, mr * 1.08 + 2, 2, gold[4], 0.5 * fall);
    arcPx(ctx, mx, my, mr * 1.08 + 5, 0, TAU, 2, paper[4], 0.65 * fall, 1, Math.round(mr * 0.4), kk * 30);
  }
  // crescent moon over a dark ink disc so the shape reads even against the glow
  const mr2 = mr * (0.62 + 0.38 * Math.min(1, fall * 1.2));
  const tf = (u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.62);
  if (kk > 0.12) discPx(ctx, mx, my, mr2 * 1.04, mr2 * 1.04, R.violet[0], 0.5 * fall * clamp((kk - 0.12) / 0.15, 0, 1));
  crescentPx(ctx, mx + 2, my + 2, mr2 * 1.06 + 2, mr2 * 0.78 + 3, -2.35, 2.35, [[0, 1, INK0, INK0, 0, 0.55 * fall]], { thickFn: tf });
  crescentPx(ctx, mx, my, mr2 * 1.06, mr2 * 0.78, -2.35, 2.35, [
    [0, 0.22, paper[5], paper[4], 0.4], [0.22, 0.55, paper[4], gold[4], 0.55], [0.55, 0.85, gold[4], gold[3], 0.65], [0.85, 1, gold[3], gold[2], 0.7],
  ], { thickFn: tf });
  // craters on the bright belly
  if (mr2 > 16) {
    discPx(ctx, mx - mr2 * 0.5, my - mr2 * 0.2, 2.6, 2.2, gold[3], 0.75 * fall);
    discPx(ctx, mx - mr2 * 0.62, my + mr2 * 0.28, 1.8, 1.6, gold[3], 0.7 * fall);
    discPx(ctx, mx - mr2 * 0.36, my + mr2 * 0.5, 1.4, 1.2, gold[3], 0.65 * fall);
  }
  // twin star glints at the crescent tips
  for (let s = -1; s <= 1; s += 2) {
    const ang = s * 2.35;
    const px = mx + Math.cos(ang) * mr2 * 1.04, py = my + Math.sin(ang) * mr2 * 1.04;
    const arm = (6 + 8 * Math.sin(Math.PI * clamp(kk * 1.1, 0, 1))) * fall;
    if (arm > 0.8) { star4Px(ctx, px, py, arm, arm, 2, paper[5], 0.95); star4Px(ctx, px, py, arm * 0.5, arm * 0.5, 2, gold[4], 0.95); }
  }
  // petals streaming upward in spiral columns
  for (let i = 0; i < 12; i++) {
    const h = hash1(seed + i * 37), ph = ((kk * 1.3 + h) % 1);
    const ang = h * TAU + kk * 3.0 + i;
    const rad = a * (0.35 + 0.75 * h) * (0.6 + 0.4 * ph);
    const px = x + Math.cos(ang) * rad, py = y - 8 - ph * 128;
    const al = Math.sin(Math.PI * ph) * fall;
    if (al < 0.1) continue;
    stampMask(ctx, M_PETAL, px, py, ang + Math.PI / 2 + kk * 4, i % 3 === 0 ? paper : petal, 3, al, 1.5 + h * 0.5, 0, 0);
  }
  // expanding wave rings
  if (kk < 0.62) {
    const r = 24 + a * 1.5 * easeOut2(kk / 0.62);
    ringPx(ctx, mx, my, r, 2, gold[4], 0.6 * (1 - kk / 0.62));
    arcPx(ctx, mx, my, r * 0.86, 0, TAU, 2, paper[4], 0.65 * (1 - kk / 0.62), 1, Math.round(r * 0.5), kk * 40);
  }
}

// 25 REVIVE — column of gold light, feathers/petals spiral, big star flash
function fxReviveGround(ctx, f, k, time) {
  const a = f.a > 5 ? f.a : 30, x = f.x, y = f.y, sq = 0.78;
  const fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
  if (fade <= 0.02) return;
  const e = easeOut2(Math.min(1, k * 1.2));
  const r = a * (0.4 + 1.6 * e);
  if (k < 0.45) {
    ringPx(ctx, x, y, r + 2, 5, INK0, 0.3 * fade, sq);
    ringPx(ctx, x, y, r, 3, R.gold[3], 0.95 * fade, sq);
    ringPx(ctx, x, y, r - 1.5, 1, R.paper[5], 0.92 * fade, sq);
  } else {
    const kk2 = (k - 0.45) / 0.55, per = Math.max(4, Math.round(lerp(r * 1.4, r * 0.3, kk2)));
    arcPx(ctx, x, y, r, 0, TAU, 3, R.gold[3], 0.9 * fade, sq, per, kk2 * 40);
    arcPx(ctx, x, y, r, 0, TAU, 1, R.paper[5], 0.9 * fade, sq, per, kk2 * 40);
  }
  arcPx(ctx, x, y, r * 0.72, 0, TAU, 2, R.petal[4], 0.85 * fade, sq, Math.round(a * 0.6), time * 22);
  for (let i = 0; i < 8; i++) {
    const ang = i * TAU / 8 + e * 0.8;
    const px = x + Math.cos(ang) * r * 0.86, py = y + Math.sin(ang) * r * 0.86 * sq;
    stampMask(ctx, M_PETAL, px, py, ang + Math.PI / 2, R.petal, 3, 0.85 * fade, 1.4, 0);
  }
}
function fxReviveOver(ctx, f, k, time) {
  const a = f.a > 5 ? f.a : 30, x = f.x, y = f.y, seed = f.seed, gold = R.gold, paper = R.paper, petal = R.petal;
  if (k < 0.06) { star4Px(ctx, x, y - 16, 22, 22, 5, INK0, 0.65); return; }
  const kk = (k - 0.06) / 0.94, e = easeOut2(Math.min(1, kk * 1.2));
  const colK = Math.sin(Math.PI * clamp(kk * 1.05, 0, 1));
  if (colK > 0.02) {
    const H = 190 * easeOut2(Math.min(1, kk / 0.35)) * (1 - Math.max(0, (kk - 0.6) / 0.4) * 0.7);
    const w = (10 + 14 * easeOut2(Math.min(1, kk / 0.25))) * (0.5 + 0.5 * colK);
    const segs = 5;
    for (let j = 0; j < segs; j++) {
      const y1 = y - 12 - H * (j / segs), y0 = y - 12 - H * ((j + 1) / segs), yy = Math.round(y0), hh = Math.max(1, Math.round(y1 - y0));
      const al = colK * (1 - j / segs * 0.82) * 0.9;
      const wj = w * (1 - (j / segs) * 0.3);
      ctx.fillStyle = INK0; ctx.globalAlpha = al * 0.35; ctx.fillRect(Math.round(x - wj) - 2, yy, 2, hh + 1); ctx.fillRect(Math.round(x + wj), yy, 2, hh + 1);
      ctx.fillStyle = gold[3]; ctx.globalAlpha = Math.min(1, al * 0.62); ctx.fillRect(Math.round(x - wj), yy, Math.round(wj * 2), hh + 1);
      ctx.fillStyle = gold[4]; ctx.globalAlpha = Math.min(1, al * 0.85); ctx.fillRect(Math.round(x - wj * 0.58), yy, Math.round(wj * 1.16), hh + 1);
      ctx.fillStyle = paper[5]; ctx.globalAlpha = Math.min(1, al * 1.05); ctx.fillRect(Math.round(x - wj * 0.22), yy, Math.max(2, Math.round(wj * 0.44)), hh + 1);
    }
    ctx.globalAlpha = 1;
  }
  if (kk < 0.45) {
    const fk = 1 - kk / 0.45, cy = y - 16, arm = (a * 0.9 + a * 1.5 * e) * (0.6 + 0.4 * fk);
    star4Px(ctx, x, cy, arm, arm, Math.max(3, Math.round(a * 0.14)), gold[4], 0.95);
    star4Px(ctx, x, cy, arm * 0.7, arm * 0.7, Math.max(2, Math.round(a * 0.1)), paper[4], 0.95);
    discPx(ctx, x, cy, Math.max(2, a * 0.3 * fk + 2), Math.max(2, a * 0.3 * fk + 2), paper[5], 0.95);
    for (let i = 0; i < 8; i++) {
      const ang = i * TAU / 8 + seed + kk * 0.8, r0 = arm * 0.5, r1 = arm * 1.25;
      linePx(ctx, x + Math.cos(ang) * r0, cy + Math.sin(ang) * r0, x + Math.cos(ang) * r1, cy + Math.sin(ang) * r1, 2, i % 2 ? gold[4] : paper[4], 0.9 * fk);
    }
  }
  for (let i = 0; i < 12; i++) {
    const h = hash1(seed + i * 37), ph = ((kk * 1.25 + h) % 1);
    const ang = h * TAU + kk * 3.2 + i;
    const rad = a * (0.5 + 1.2 * h) * (0.6 + 0.4 * ph);
    const px = x + Math.cos(ang) * rad, py = y - 6 - ph * 118;
    const al = Math.sin(Math.PI * ph);
    if (al < 0.1) continue;
    if (i % 3 === 0) stampMask(ctx, M_FEATHER, px, py, ang + kk * 4, R.paper, 3, al, 1.4, 0, 0);
    else stampMask(ctx, M_PETAL, px, py, ang + Math.PI / 2 + kk * 3, i % 2 ? petal : gold, 3, al, 1.5, 0, 0);
  }
  if (kk < 0.7) sparkStreaks(ctx, x, y - 10, kk * 0.8, 12, a * 0.5, a * 3.6, gold, seed + 17, 1);
}

// 26 COUNTER_FLASH — mirror thief's teal crossed blades
function fxCounterFlash(ctx, f, k, time) {
  const a = f.a > 4 ? f.a : 20, x = f.x, y = f.y, seed = f.seed;
  if (k < 0.07) { diamondPx(ctx, x, y - 12, Math.round(a * 0.8), INK0, 0.65); return; }
  const kk = (k - 0.07) / 0.93, e = easeOut2(kk);
  const cy = y - 12;
  if (kk < 0.72) {
    const al = kk < 0.45 ? 1 : 1 - (kk - 0.45) / 0.27;
    const Rr = a * (0.55 + 1.15 * e), th = a * 0.3 * (1 - kk * 0.6);
    const tf = (u) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.75);
    for (let s = 0; s < 2; s++) {
      const base = seed + (s ? 1 : -1) * 0.78 + (s ? 1 : -1) * kk * 0.5;
      const keep = kk < 0.4 ? null : (u) => (((u * 5 + s * 0.3 + seed * 0.11) % 1) + 1) % 1 < 1 - (kk - 0.4) / 0.6;
      arcPx(ctx, x + 1, cy + 2, Rr + 1.5, base - 0.9, base + 0.9, 5, INK0, 0.5 * al);
      crescentPx(ctx, x, cy, Rr, th, base - 0.85, base + 0.85, [[0, 0.3, R.paper[5], R.gold[5], 0.4], [0.3, 0.68, R.gold[4], R.gold[3], 0.45], [0.68, 1, R.gold[3], R.verm[4], 0.5]], { thickFn: tf, keepFn: keep });
    }
  }
  if (kk < 0.36) {
    const fk = 1 - kk / 0.36, arm = a * (0.8 + 1.0 * e) * (0.6 + 0.4 * fk);
    diamondPx(ctx, x, cy, Math.round(arm * 0.55), INK0, 0.45 * fk);
    star4Px(ctx, x, cy, arm, arm, Math.max(2, Math.round(a * 0.2)), R.gold[4], 0.95 * fk);
    star4Px(ctx, x, cy, arm * 0.64, arm * 0.64, 2, R.paper[5], 0.95 * fk);
    discPx(ctx, x, cy, Math.max(1.5, a * 0.28 * fk + 1), Math.max(1.5, a * 0.28 * fk + 1), R.paper[5], 0.95 * fk);
  }
  const r = a * (0.5 + 2.1 * e), fade = 1 - kk;
  if (fade > 0.03) {
    ringPx(ctx, x, cy, r, 2.5, R.gold[4], 0.85 * Math.min(1, fade * 2));
    arcPx(ctx, x, cy, r * 0.7, 0, TAU, 2, R.paper[4], 0.8 * Math.min(1, fade * 2), 1, Math.max(4, Math.round(r * 0.5)), kk * 30);
  }
}

// 31 (internal, burst 'perfectDodge') — cyan afterimage streaks + chevrons
function fxPerfectDodge(ctx, f, k, time) {
  const x = f.x, y = f.y, seed = f.seed;
  let dx = +f.ax || 1, dy = +f.ay || 0; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const nx = -dy, ny = dx;
  if (k < 0.08) { star4Px(ctx, x, y - 12, 20, 20, 4, INK0, 0.55); return; }
  const kk = (k - 0.08) / 0.92, e = easeOut2(kk), eo = easeOut(kk);
  const fade = 1 - kk * kk;
  for (let i = 0; i < 7; i++) {
    const h = hash1(seed + i * 29), off = (i - 3) * 4.2 + (h - 0.5) * 2;
    const d0 = 8 + 46 * eo + i * 2, len = 26 + h * 30;
    const al = fade * (0.55 + 0.4 * h);
    const px = x - dx * d0 + nx * off, py = y - 12 - dy * d0 + ny * off + (h - 0.5) * 6;
    linePx(ctx, px, py, px - dx * len, py - dy * len, i % 2 ? 2 : 1, i % 2 ? R.teal[4] : R.paper[5], al);
    if (i % 3 === 0) linePx(ctx, px, py, px - dx * len * 0.5, py - dy * len * 0.5, 3, R.teal[3], al * 0.6);
  }
  const r = 14 + 46 * e;
  if (kk < 0.8) {
    ringPx(ctx, x, y - 10, r, 2.5, R.teal[4], 0.85 * (1 - kk / 0.8));
    arcPx(ctx, x, y - 10, r * 0.72, 0, TAU, 2, R.paper[4], 0.8 * (1 - kk / 0.8), 1, Math.max(4, Math.round(r * 0.5)), kk * 36);
    const al = (1 - kk / 0.8) * 0.9;
    for (let j = 0; j < 2; j++) {
      const cxp = x - dx * (26 + j * 22 + 20 * e), cyp = y - 10 - dy * (26 + j * 22 + 20 * e);
      dodgeChevron(ctx, cxp, cyp, -dx, -dy, 9, R.teal[4], al, 2);
      dodgeChevron(ctx, cxp, cyp, -dx, -dy, 5.5, R.paper[5], al, 1);
    }
  }
  if (kk < 0.35) {
    const fk = 1 - kk / 0.35, arm = 16 + 26 * e;
    star4Px(ctx, x, y - 12, arm * fk + 3, arm * fk + 3, 3, R.teal[4], fk);
    star4Px(ctx, x, y - 12, (arm * fk + 3) * 0.65, (arm * fk + 3) * 0.65, 2, R.paper[5], fk);
  }
}

// ---- layer dispatchers -------------------------------------------------------------
function fxGround(ctx, f, k, time) {
  switch (f.kind) {
    case 4: fxParryFlash(ctx, f, k, time, true); break;
    case 5: fxCastRingGround(ctx, f, k, time); break;
    case 7: fxPetalNovaGround(ctx, f, k, time); break;
    case 9: fxThunderGround(ctx, f, k, time); break;
    case 10: fxLotusBurstGround(ctx, f, k, time); break;
    case 11: fxHealGround(ctx, f, k, time); break;
    case 12: fxBlinkGround(ctx, f, k, time); break;
    case 13: fxFoxfireGround(ctx, f, k, time); break;
    case 14: fxMirrorBurstGround(ctx, f, k, time); break;
    case 15: fxBossSlamGround(ctx, f, k, time); break;
    case 17: fxBellTollGround(ctx, f, k, time); break;
    case 18: fxFeatherGround(ctx, f, k, time); break;
    case 19: fxSkillFlareGround(ctx, f, k, time); break;
    case 20: fxDeathPopGround(ctx, f, k, time); break;
    case 21: fxShockRingGround(ctx, f, k, time); break;
    case 22: fxInkSplashGround(ctx, f, k, time); break;
    case 23: fxGoldRingGround(ctx, f, k, time); break;
    case 24: fxMoonriseGround(ctx, f, k, time); break;
    case 25: fxReviveGround(ctx, f, k, time); break;
  }
}
function fxOverNormal(ctx, f, k, time) {
  switch (f.kind) {
    case 1: fxSlashArc(ctx, f, k, time); break;
    case 2: fxSlashRing(ctx, f, k, time); break;
    case 3: fxHitSpark(ctx, f, k, time); break;
    case 4: fxParryFlash(ctx, f, k, time, false); break;
    case 5: fxCastRingOver(ctx, f, k, time); break;
    case 6: fxDashPuff(ctx, f, k, time); break;
    case 7: fxPetalNovaOver(ctx, f, k, time); break;
    case 8: fxChainBeam(ctx, f, k, time); break;
    case 9: fxThunder(ctx, f, k, time); break;
    case 10: fxLotusBurstOver(ctx, f, k, time); break;
    case 11: fxHealOver(ctx, f, k, time); break;
    case 12: fxBlinkOver(ctx, f, k, time); break;
    case 13: fxFoxfireBurst(ctx, f, k, time); break;
    case 14: fxMirrorBurst(ctx, f, k, time); break;
    case 15: fxBossSlam(ctx, f, k, time); break;
    case 16: fxBossDash(ctx, f, k, time); break;
    case 17: fxBellTollOver(ctx, f, k, time); break;
    case 18: fxFeatherOver(ctx, f, k, time); break;
    case 19: fxSkillFlareOver(ctx, f, k, time); break;
    case 20: fxDeathPop(ctx, f, k, time); break;
    case 22: fxInkSplash(ctx, f, k, time); break;
    case 23: fxGoldRingOver(ctx, f, k, time); break;
    case 24: fxMoonriseOver(ctx, f, k, time); break;
    case 25: fxReviveOver(ctx, f, k, time); break;
    case 26: fxCounterFlash(ctx, f, k, time); break;
    case 31: fxPerfectDodge(ctx, f, k, time); break;
  }
}
// additive light pass for FX (composite = lighter, smoothing on)
function fxAdd(ctx, f, k, time, ground) {
  const envelope = (k < 0.14 ? k / 0.14 : Math.pow(1 - k, 1.3)) * 0.7;
  if (envelope <= 0.02) return;
  const x = f.x, y = f.y, c = f.c | 0;
  switch (f.kind) {
    case 1: {
      const range = f.a > 4 ? f.a : 64, arc = f.b > 0.1 ? f.b : 1.6;
      const dir = Math.atan2(+f.ay || 0, +f.ax || 1);
      const span = arc * 0.5, Rr = range * 0.9;
      glowAt(ctx, x + Math.cos(dir - span * 0.5) * Rr * 0.75, y + Math.sin(dir - span * 0.5) * Rr * 0.75, range * 0.42, c >= 0 ? c : 0, 0.42 * envelope);
      glowAt(ctx, x + Math.cos(dir + span * 0.3) * Rr * 0.85, y + Math.sin(dir + span * 0.3) * Rr * 0.85, range * 0.34, c >= 0 ? c : 0, 0.36 * envelope);
      break;
    }
    case 2: {
      const r = (f.a > 6 ? f.a : 72) * 0.9;
      for (let i = 0; i < 4; i++) { const a = f.seed + i * Math.PI * 0.5; glowAt(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.62, c >= 0 ? c : 0, 0.32 * envelope); }
      glowAt(ctx, x, y, r * 0.9, c >= 0 ? c : 0, 0.25 * envelope);
      break;
    }
    case 3: { const s = f.a > 2 ? f.a : 14; glowAt(ctx, x, y, s * 1.3 + 3, c >= 0 ? c : 2, 0.3 * envelope); glowAt(ctx, x, y, s * 0.6, 6, 0.26 * envelope); break; }
    case 4: { const s = f.a > 4 ? f.a : 20; if (ground) { glowAt(ctx, x, y, s * 3.2, 2, 0.3 * envelope); } else { glowAt(ctx, x, y, s * 3.2 + 8, 2, 0.58 * envelope); glowAt(ctx, x, y, s * 1.2, 2, 0.38 * envelope); } break; }
    case 5: { const s = f.a > 3 ? f.a : 26; glowAt(ctx, x, y, s * 1.7 + 6, c >= 0 ? c : 7, 0.5 * envelope); break; }
    case 6: { let dx = +f.ax || 1, dy = +f.ay || 0; const l = Math.hypot(dx, dy) || 1; glowAt(ctx, x - dx / l * 12, y - dy / l * 12, 34, 4, 0.4 * envelope); break; }
    case 7: { const a = f.a > 8 ? f.a : 104; if (ground) { glowAt(ctx, x, y, a * 0.9, 0, 0.22 * envelope); } else { glowAt(ctx, x, y, a * 0.95 * (0.6 + 0.4 * k), 0, 0.34 * envelope); glowAt(ctx, x, y, a * 0.4, 0, 0.3 * envelope * (1 - k)); } break; }
    case 8: {
      const dx = f.ax - x, dy = f.ay - y, L = Math.hypot(dx, dy);
      if (L > 4) for (let i = 1; i <= 4; i++) { const u = i / 4; glowAt(ctx, x + dx * u, y + dy * u, i === 4 ? 34 : 24, 3, (i === 4 ? 0.6 : 0.4) * envelope); }
      break;
    }
    case 9: { const a = f.a > 4 ? f.a : 30; glowAt(ctx, x, y, a * 2.6 + 14, 9, 0.55 * envelope); glowAt(ctx, x, y - 40, a * 2.2, 9, 0.35 * envelope * (k < 0.5 ? 1 : 0.4)); glowAt(ctx, x, y, a * 1.1, 6, 0.45 * envelope); break; }
    case 10: { const a = f.a > 8 ? f.a : 64; if (ground) glowAt(ctx, x, y, a * 1.2, 0, 0.3 * envelope); else { glowAt(ctx, x, y, a * 1.2, 0, 0.5 * envelope); glowAt(ctx, x, y, a * 0.5, 2, 0.55 * envelope * (1 - k)); } break; }
    case 11: { const s = f.a > 3 ? f.a : 22; if (ground) glowAt(ctx, x, y, s * 2.2, 3, 0.28 * envelope); else glowAt(ctx, x, y - 20, s * 3.0 + 8, 3, 0.42 * envelope); break; }
    case 12: { glowAt(ctx, x, y - 14, 40, 7, 0.68 * envelope); glowAt(ctx, x, y - 14, 20, 6, 0.5 * envelope * (1 - k)); break; }
    case 13: { const a = f.a > 5 ? f.a : 34; if (ground) glowAt(ctx, x, y, a * 1.5, 3, 0.35 * envelope); else { glowAt(ctx, x, y - 10, a * 2.0, 3, 0.62 * envelope); glowAt(ctx, x, y - 26, a * 1.0, 10, 0.3 * envelope); } break; }
    case 14: { const a = f.a > 5 ? f.a : 34; if (ground) glowAt(ctx, x, y, a * 1.6, 4, 0.28 * envelope); else { glowAt(ctx, x, y, a * 2.0, 4, 0.55 * envelope); glowAt(ctx, x, y, a * 1.0, 6, 0.5 * envelope * (1 - k)); } break; }
    case 15: { const a = f.a > 10 ? f.a : 90; if (ground) glowAt(ctx, x, y, a * 0.9, 8, 0.28 * envelope); else { glowAt(ctx, x, y, a * 1.05 + 10, 10, 0.5 * envelope); glowAt(ctx, x, y, a * 0.45, 10, 0.38 * envelope * (1 - k)); } break; }
    case 16: {
      const dx = f.ax - x, dy = f.ay - y, L = Math.hypot(dx, dy) || 1; const ux = dx / L, uy = dy / L;
      for (let i = 0; i < 4; i++) { const u = 0.15 + i * 0.28; glowAt(ctx, x + dx * u, y + dy * u, 46, 7, 0.42 * envelope); }
      glowAt(ctx, x + ux * L, y + uy * L, 54, 7, 0.55 * envelope);
      break;
    }
    case 17: { const a = f.a > 10 ? f.a : 120; if (ground) glowAt(ctx, x, y, a * 0.8 * (0.5 + 0.5 * k), 2, 0.3 * envelope); else { glowAt(ctx, x, y - 18, a * 0.8, 2, 0.55 * envelope); glowAt(ctx, x, y - 18, 36, 6, 0.45 * envelope * (1 - k)); } break; }
    case 18: { if (!ground) glowAt(ctx, x, y - 12, 30, 6, 0.36 * envelope); break; }
    case 19: { const a = f.a > 6 ? f.a : 40; if (ground) glowAt(ctx, x, y, a * 1.5, c >= 0 ? c : 7, 0.3 * envelope); else { glowAt(ctx, x, y - 12, a * 1.8 + 6, c >= 0 ? c : 7, 0.62 * envelope); glowAt(ctx, x, y - 12, a * 0.6, 6, 0.5 * envelope * (1 - k)); } break; }
    case 20: { const ci = clamp(c, 0, 6), col = DEATH_COL[ci]; if (ground) glowAt(ctx, x, y, 54, col, 0.26 * envelope); else { glowAt(ctx, x, y - 12, 48, col, 0.42 * envelope); glowAt(ctx, x, y - 12, 22, col, 0.34 * envelope * (1 - k)); } break; }
    case 21: { const a = f.a > 6 ? f.a : 60; glowAt(ctx, x, y, a * 0.75, c >= 0 ? c : 2, 0.26 * envelope); break; }
    case 22: { const a = f.a > 5 ? f.a : 20; glowAt(ctx, x, y - 6, a * 1.8 + 8, 9, 0.24 * envelope); break; }
    case 23: { const a = f.a > 6 ? f.a : 40; if (ground) glowAt(ctx, x, y, a * 1.2, c >= 0 ? c : 2, 0.3 * envelope); else glowAt(ctx, x, y - 8, a * 1.4, c >= 0 ? c : 2, 0.5 * envelope); break; }
    case 24: {
      const a = f.a > 20 ? f.a : 90;
      const kk = clamp(k / 0.95, 0, 1), rise = easeOut(clamp((kk - 0.08) / 0.42, 0, 1));
      const my = y - 26 - 34 * rise;
      const env24 = Math.max(0, Math.min(1, k / 0.12)) * Math.min(1, Math.max(0, (1 - k) * 3.2 + 0.15));
      glowAt(ctx, x, my, 140 + 26 * rise, 2, 0.34 * env24);
      glowAt(ctx, x, my, 56 + 10 * rise, 2, 0.3 * env24);
      glowAt(ctx, x, y, a * 1.4, 0, 0.26 * env24);
      break;
    }
    case 25: { const a = f.a > 5 ? f.a : 30; if (ground) glowAt(ctx, x, y, a * 2.4, 2, 0.34 * envelope); else { glowAt(ctx, x, y - 30, 110, 2, 0.62 * envelope); glowAt(ctx, x, y - 24, 56, 6, 0.5 * envelope); } break; }
    case 26: { const a = f.a > 4 ? f.a : 20; glowAt(ctx, x, y - 12, a * 2.0 + 8, 2, 0.4 * envelope); glowAt(ctx, x, y - 12, a * 0.9, 6, 0.28 * envelope); break; }
    case 31: { glowAt(ctx, x, y - 10, 58, 9, 0.5 * envelope); glowAt(ctx, x, y - 10, 26, 6, 0.4 * envelope); break; }
  }
}

// =====================================================================================
// NAMED BURSTS — host-triggered rich particle events (also push composite FX entries)
// =====================================================================================
function qn(v, n) { return Math.max(1, Math.round(n * v.qs)); }
// composite FX pushed by a burst unless opts.noFx (particle-only stress / cheap hit uses)
function bfx(v, o, kind, x, y, opts) { if (o && o.noFx) return null; return pushFx(v, kind, x, y, opts); }

function ringBurstPts(v, x, y, n, r, fn) {
  for (let i = 0; i < n; i++) {
    const a = (i + v.rnd() * 0.7) * TAU / n;
    fn(x + Math.cos(a) * r, y + Math.sin(a) * r, a);
  }
}

function runBurst(v, name, x, y, o) {
  o = o || {};
  const rnd = v.rnd;
  x = +x || 0; y = +y || 0;
  let dir = 0;
  if (o.dir !== undefined) dir = +o.dir;
  else if (o.ax !== undefined || o.ay !== undefined) dir = Math.atan2(+o.ay || 0, +o.ax || 1) || 0;
  else dir = rnd() * TAU;
  const amp = +o.amp || 1;
  const col = o.color !== undefined ? (o.color | 0) : (o.c !== undefined ? (o.c | 0) : -1);
  const cd = Math.cos(dir), sd = Math.sin(dir);
  switch (name) {
    case 'hit': {
      const c = col >= 0 ? col : 2, s = (o.size || 12) * amp;
      bfx(v, o, 3, x, y, { a: s, c });
      for (let i = 0; i < qn(v, 6); i++) {
        const a = dir + (rnd() - 0.5) * 2.6, sp = (150 + rnd() * 190) * amp;
        pSpark(v, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.14 + rnd() * 0.12, rnd() < 0.3 ? 6 : c, 2, 0.034);
      }
      for (let i = 0; i < qn(v, 2); i++) {
        const a = dir + (rnd() - 0.5) * 2.2, sp = (110 + rnd() * 120) * amp;
        pShard(v, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.26 + rnd() * 0.14, c, 1.2 + rnd() * 0.6, rnd() * TAU, (rnd() - 0.5) * 16, L_OVER, 220);
      }
      pGlow(v, x, y, 0, 0, 0.16, s * 2.2, s * 3.4, c, L_ADD, 0, 0.55);
      break;
    }
    case 'heavyHit': {
      const c = col >= 0 ? col : 2, s = (o.size || 22) * amp;
      bfx(v, o, 3, x, y, { a: s, c });
      bfx(v, o, 21, x, y, { a: 46 * amp, c, dur: 0.4 });
      for (let i = 0; i < qn(v, 12); i++) {
        const a = dir + (rnd() - 0.5) * 3.4, sp = (160 + rnd() * 280) * amp;
        pSpark(v, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.16 + rnd() * 0.16, rnd() < 0.3 ? 6 : c, 2, 0.036);
      }
      for (let i = 0; i < qn(v, 5); i++) {
        const a = dir + (rnd() - 0.5) * 2.6, sp = (120 + rnd() * 170) * amp;
        pShard(v, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.3 + rnd() * 0.2, rnd() < 0.4 ? 6 : c, 1.4 + rnd() * 0.8, rnd() * TAU, (rnd() - 0.5) * 18, L_OVER, 240);
      }
      for (let i = 0; i < qn(v, 2); i++) pSmoke(v, x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 10, (rnd() - 0.5) * 30, -12 - rnd() * 14, 0.45 + rnd() * 0.25, 5, 13, 4, L_OVER, -8, 1.8);
      pGlow(v, x, y, 0, 0, 0.22, s * 2.4, s * 4.2, c, L_ADD, 0, 0.6);
      break;
    }
    case 'cleave': {
      const c = col >= 0 ? col : 0;
      bfx(v, o, 21, x, y, { a: 56 * amp, c, dur: 0.42 });
      bfx(v, o, 23, x, y, { a: 40 * amp, c, dur: 0.36 });
      for (let i = 0; i < qn(v, 9); i++) {
        const a = i * TAU / 9 + rnd() * 0.5;
        pPetal(v, x + Math.cos(a) * 14, y + Math.sin(a) * 14, Math.cos(a) * (120 + rnd() * 110) * amp, Math.sin(a) * (90 + rnd() * 80) * amp, 0.4 + rnd() * 0.3, c, 1.0 + rnd() * 0.5, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 60, 2.0);
      }
      for (let i = 0; i < qn(v, 6); i++) {
        const a = i * TAU / 6 + rnd(); const sp = (200 + rnd() * 160) * amp;
        pSpark(v, x + Math.cos(a) * 16, y + Math.sin(a) * 16, Math.cos(a) * sp, Math.sin(a) * sp, 0.16 + rnd() * 0.1, rnd() < 0.4 ? 6 : c, 2, 0.03);
      }
      break;
    }
    case 'kill': {
      const k = o.kind !== undefined ? (o.kind | 0) : (col >= 0 ? col : 0);
      const c = DEATH_COL[clamp(k, 0, 6)];
      const a = (o.size || 14) * amp;
      bfx(v, o, 20, x, y, { a, c: k });
      bfx(v, o, 22, x, y + 4, { a: 14 * amp });
      bfx(v, o, 21, x, y, { a: 40 * amp, c, dur: 0.42 });
      for (let i = 0; i < qn(v, 8); i++) pEmber(v, x + (rnd() - 0.5) * 14, y - 10 + (rnd() - 0.5) * 14, (rnd() - 0.5) * 90, -40 - rnd() * 70, 0.45 + rnd() * 0.45, rnd() < 0.4 ? 6 : c, 1.2 + rnd() * 1.2);
      for (let i = 0; i < qn(v, 4); i++) pPetal(v, x + (rnd() - 0.5) * 12, y - 10 + (rnd() - 0.5) * 10, (rnd() - 0.5) * 120, -30 - rnd() * 70, 0.55 + rnd() * 0.35, rnd() < 0.4 ? 0 : c, 1 + rnd() * 0.4, rnd() * TAU, (rnd() - 0.5) * 10, L_OVER, 50, 1.6);
      for (let i = 0; i < qn(v, 4); i++) pInk(v, x, y - 10, (rnd() - 0.5) * 170, -60 - rnd() * 90, 0.35 + rnd() * 0.25, 1.8 + rnd() * 2, 5, L_OVER, 340, 0.7);
      for (let i = 0; i < qn(v, 3); i++) pSmoke(v, x + (rnd() - 0.5) * 16, y - 8 + (rnd() - 0.5) * 10, (rnd() - 0.5) * 26, -16 - rnd() * 16, 0.55 + rnd() * 0.3, 5, 15, 4, L_OVER, -8, 1.6);
      break;
    }
    case 'parry': {
      const s = 20 * amp;
      bfx(v, o, 4, x, y, { a: s, c: 2 });
      bfx(v, o, 23, x, y, { a: 56 * amp, c: 2, dur: 0.46 });
      for (let i = 0; i < qn(v, 14); i++) {
        const a = rnd() * TAU, sp = (170 + rnd() * 240) * amp;
        pSpark(v, x, y - 4, Math.cos(a) * sp, Math.sin(a) * sp, 0.2 + rnd() * 0.18, rnd() < 0.4 ? 6 : 2, 2, 0.036);
      }
      for (let i = 0; i < qn(v, 9); i++) {
        const a = rnd() * TAU, sp = (110 + rnd() * 170) * amp;
        pPetal(v, x, y - 4, Math.cos(a) * sp, Math.sin(a) * sp - 30, 0.55 + rnd() * 0.4, rnd() < 0.25 ? 6 : 2, 1.1 + rnd() * 0.5, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 50, 1.8);
      }
      for (let i = 0; i < qn(v, 5); i++) {
        const a = rnd() * TAU, sp = (120 + rnd() * 140) * amp;
        pShard(v, x, y - 4, Math.cos(a) * sp, Math.sin(a) * sp, 0.4 + rnd() * 0.25, 2, 1.6 + rnd() * 0.8, rnd() * TAU, (rnd() - 0.5) * 18, L_OVER, 190);
      }
      pGlow(v, x, y - 4, 0, 0, 0.34, s * 2.6, s * 5, 2, L_ADD, 0, 0.7);
      pGlow(v, x, y - 4, 0, 0, 0.2, s, s * 2, 6, L_ADD, 0, 0.7);
      break;
    }
    case 'perfectDodge': {
      bfx(v, o, 31, x, y, { ax: cd, ay: sd, dur: 0.46 });
      bfx(v, o, 21, x, y, { a: 42 * amp, c: 9, dur: 0.36 });
      for (let i = 0; i < qn(v, 8); i++) {
        const a = dir + Math.PI + (rnd() - 0.5) * 1.5, sp = (200 + rnd() * 220) * amp;
        pSpark(v, x - cd * 8, y - 10 - sd * 8, Math.cos(a) * sp, Math.sin(a) * sp, 0.16 + rnd() * 0.14, rnd() < 0.4 ? 6 : 9, 2, 0.04);
      }
      for (let i = 0; i < qn(v, 4); i++) {
        pStreak(v, x - cd * (14 + rnd() * 16) + (rnd() - 0.5) * 10, y - 10 - sd * (14 + rnd() * 16) + (rnd() - 0.5) * 14, -cd * (240 + rnd() * 120), -sd * (240 + rnd() * 120), 0.22 + rnd() * 0.12, 9, 20 + rnd() * 16, L_ADD, 2);
      }
      pGlow(v, x, y - 10, 0, 0, 0.26, 20, 58, 9, L_ADD, 0, 0.6);
      break;
    }
    case 'playerHurt': {
      bfx(v, o, 3, x, y, { a: 20 * amp, c: 8 });
      bfx(v, o, 22, x, y + 4, { a: 16 * amp });
      bfx(v, o, 21, x, y, { a: 50 * amp, c: 8, dur: 0.42 });
      for (let i = 0; i < qn(v, 10); i++) {
        const a = dir + (rnd() - 0.5) * 3.2, sp = (150 + rnd() * 220) * amp;
        pSpark(v, x, y - 10, Math.cos(a) * sp, Math.sin(a) * sp, 0.18 + rnd() * 0.16, rnd() < 0.3 ? 0 : 8, 2, 0.038);
      }
      for (let i = 0; i < qn(v, 8); i++) {
        const a = dir + Math.PI + (rnd() - 0.5) * 2.6, sp = (100 + rnd() * 150) * amp;
        pPetal(v, x, y - 10, Math.cos(a) * sp, Math.sin(a) * sp - 40, 0.55 + rnd() * 0.4, rnd() < 0.5 ? 8 : 0, 1.1 + rnd() * 0.5, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 70, 1.8);
      }
      for (let i = 0; i < qn(v, 5); i++) pInk(v, x, y - 10, (rnd() - 0.5) * 170, -50 - rnd() * 90, 0.35 + rnd() * 0.25, 1.8 + rnd() * 2, rnd() < 0.4 ? 8 : 5, L_OVER, 320, 0.7);
      pGlow(v, x, y - 8, 0, 0, 0.28, 24, 64, 8, L_ADD, 0, 0.55);
      break;
    }
    case 'heal': {
      bfx(v, o, 11, x, y, { a: 22 * amp });
      bfx(v, o, 21, x, y, { a: 38 * amp, c: 3, dur: 0.46 });
      for (let i = 0; i < qn(v, 8); i++) pPlus(v, x + (rnd() - 0.5) * 34, y + (rnd() - 0.5) * 14 - 6, (rnd() - 0.5) * 16, -26 - rnd() * 30, 0.65 + rnd() * 0.45, rnd() < 0.3 ? 2 : 3, 2.4 + rnd() * 1.4, L_ADD, 0.9);
      for (let i = 0; i < qn(v, 6); i++) pStar(v, x + (rnd() - 0.5) * 34, y - 8 - rnd() * 22, (rnd() - 0.5) * 20, -18 - rnd() * 26, 0.45 + rnd() * 0.35, rnd() < 0.5 ? 2 : 3, 2.6 + rnd() * 1.8, L_ADD, 1.0);
      for (let i = 0; i < qn(v, 3); i++) pLeaf(v, x + (rnd() - 0.5) * 22, y - 4, (rnd() - 0.5) * 46, -22 - rnd() * 24, 0.7 + rnd() * 0.35, 3, 1.1 + rnd() * 0.4, rnd() * TAU, (rnd() - 0.5) * 5, L_OVER, -10, 1.4);
      pGlow(v, x, y - 16, 0, 0, 0.4, 20, 54, 3, L_ADD, 0, 0.55);
      break;
    }
    case 'pickup': {
      bfx(v, o, 23, x, y, { a: 18 * amp, c: 2, dur: 0.42 });
      for (let i = 0; i < qn(v, 4); i++) pStar(v, x + (rnd() - 0.5) * 14, y - 6 - rnd() * 10, (rnd() - 0.5) * 40, -26 - rnd() * 24, 0.35 + rnd() * 0.25, 2, 2.6 + rnd() * 1.4, L_ADD, 1.2);
      for (let i = 0; i < qn(v, 4); i++) { const a = rnd() * TAU; pSpark(v, x, y - 4, Math.cos(a) * 110, Math.sin(a) * 110 - 20, 0.14 + rnd() * 0.1, 2, 2, 0.03); }
      pGlow(v, x, y - 4, 0, 0, 0.2, 12, 30, 2, L_ADD, 0, 0.6);
      break;
    }
    case 'levelUp': {
      bfx(v, o, 23, x, y, { a: 60 * amp, c: 2, dur: 0.55 });
      bfx(v, o, 5, x, y, { a: 42 * amp, c: 2, dur: 0.46 });
      bfx(v, o, 19, x, y, { a: 48 * amp, c: 2, dur: 0.56 });
      for (let i = 0; i < qn(v, 12); i++) {
        const a = rnd() * TAU, r = 8 + rnd() * 30;
        pStar(v, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6 - 10, Math.cos(a) * 30, -40 - rnd() * 60, 0.55 + rnd() * 0.45, rnd() < 0.3 ? 6 : 2, 2.6 + rnd() * 2.2, L_ADD, 1.0);
      }
      for (let i = 0; i < qn(v, 12); i++) {
        const a = rnd() * TAU, sp = (90 + rnd() * 150) * amp;
        pPetal(v, x, y - 4, Math.cos(a) * sp, Math.sin(a) * sp * 0.6 - 60, 0.7 + rnd() * 0.5, rnd() < 0.5 ? 2 : 0, 1.2 + rnd() * 0.6, rnd() * TAU, (rnd() - 0.5) * 10, L_OVER, 30, 1.6);
      }
      for (let i = 0; i < qn(v, 8); i++) pEmber(v, x + (rnd() - 0.5) * 40, y - rnd() * 20, (rnd() - 0.5) * 30, -50 - rnd() * 60, 0.6 + rnd() * 0.5, 2, 1.3 + rnd() * 1.1);
      pGlow(v, x, y - 14, 0, 0, 0.5, 22, 66, 2, L_ADD, 0, 0.36);
      break;
    }
    case 'enemyTell': {
      const c = col >= 0 ? col : 8;
      bfx(v, o, 21, x, y, { a: 24 * amp, c, dur: 0.3 });
      for (let i = 0; i < qn(v, 4); i++) {
        const a = rnd() * TAU, sp = 30 + rnd() * 50;
        pInk(v, x, y - 8, Math.cos(a) * sp, Math.sin(a) * sp - 30, 0.3 + rnd() * 0.25, 1.4 + rnd() * 1.4, rnd() < 0.5 ? c : 5, L_OVER, 260, 0.9);
      }
      for (let i = 0; i < qn(v, 3); i++) pEmber(v, x + (rnd() - 0.5) * 16, y - 8 - rnd() * 10, (rnd() - 0.5) * 24, -30 - rnd() * 30, 0.3 + rnd() * 0.3, c, 1.2 + rnd() * 0.9);
      pStar(v, x, y - 16, 0, -18, 0.28, 6, 4.5, L_ADD, 1);
      break;
    }
    case 'bossTell': {
      const c = col >= 0 ? col : 8;
      bfx(v, o, 21, x, y, { a: 74 * amp, c, dur: 0.5 });
      for (let i = 0; i < qn(v, 12); i++) pEmber(v, x + (rnd() - 0.5) * 56, y + (rnd() - 0.5) * 26, (rnd() - 0.5) * 30, -36 - rnd() * 60, 0.55 + rnd() * 0.5, rnd() < 0.4 ? 2 : 1, 1.3 + rnd() * 1.3);
      for (let i = 0; i < qn(v, 4); i++) pSmoke(v, x + (rnd() - 0.5) * 40, y + (rnd() - 0.5) * 16, (rnd() - 0.5) * 20, -14 - rnd() * 14, 0.5 + rnd() * 0.3, 6, 16, 5, L_OVER, -8, 1.5);
      for (let i = 0; i < qn(v, 4); i++) { const a = rnd() * TAU; pDot(v, x + Math.cos(a) * 20, y + Math.sin(a) * 12, Math.cos(a) * 90, Math.sin(a) * 60 - 20, 0.3 + rnd() * 0.2, 8, 2.2, L_OVER, 1.5, 0, 1); }
      pGlow(v, x, y - 8, 0, 0, 0.36, 30, 86, c, L_ADD, 0, 0.5);
      break;
    }
    case 'death': {
      const k = o.kind !== undefined ? (o.kind | 0) : (col >= 0 ? col : 0);
      const c = DEATH_COL[clamp(k, 0, 6)];
      const a = (o.size || 20) * amp;
      bfx(v, o, 20, x, y, { a, c: k });
      bfx(v, o, 22, x, y + 4, { a: 28 * amp });
      bfx(v, o, 21, x, y, { a: 96 * amp, c, dur: 0.55 });
      bfx(v, o, 23, x, y, { a: 52 * amp, c: 2, dur: 0.46 });
      for (let i = 0; i < qn(v, 16); i++) pEmber(v, x + (rnd() - 0.5) * 34, y - 12 + (rnd() - 0.5) * 30, (rnd() - 0.5) * 130, -50 - rnd() * 90, 0.55 + rnd() * 0.6, rnd() < 0.35 ? 6 : c, 1.3 + rnd() * 1.4);
      for (let i = 0; i < qn(v, 8); i++) pSmoke(v, x + (rnd() - 0.5) * 40, y - 10 + (rnd() - 0.5) * 24, (rnd() - 0.5) * 40, -20 - rnd() * 24, 0.7 + rnd() * 0.4, 7, 22, 4, L_OVER, -10, 1.5);
      for (let i = 0; i < qn(v, 10); i++) {
        const a2 = rnd() * TAU, sp = 120 + rnd() * 190;
        pPetal(v, x, y - 12, Math.cos(a2) * sp, Math.sin(a2) * sp - 60, 0.7 + rnd() * 0.5, rnd() < 0.35 ? 0 : c, 1.2 + rnd() * 0.6, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 45, 1.7);
      }
      for (let i = 0; i < qn(v, 8); i++) pInk(v, x, y - 12, (rnd() - 0.5) * 230, -80 - rnd() * 130, 0.45 + rnd() * 0.3, 2 + rnd() * 2.6, 5, L_OVER, 340, 0.7);
      pGlow(v, x, y - 12, 0, 0, 0.5, 30, 110, c, L_ADD, 0, 0.6);
      pGlow(v, x, y - 12, 0, 0, 0.28, 16, 44, 6, L_ADD, 0, 0.6);
      break;
    }
    case 'shieldBreak': {
      bfx(v, o, 14, x, y, { a: 30 * amp });
      bfx(v, o, 21, x, y, { a: 48 * amp, c: 4, dur: 0.42 });
      for (let i = 0; i < qn(v, 12); i++) {
        const a = rnd() * TAU, sp = 150 + rnd() * 230;
        pShard(v, x, y - 10, Math.cos(a) * sp, Math.sin(a) * sp - 40, 0.4 + rnd() * 0.3, rnd() < 0.4 ? 6 : 4, 1.4 + rnd() * 0.9, rnd() * TAU, (rnd() - 0.5) * 20, L_OVER, 280);
      }
      for (let i = 0; i < qn(v, 8); i++) {
        const a = rnd() * TAU, sp = 170 + rnd() * 220;
        pSpark(v, x, y - 10, Math.cos(a) * sp, Math.sin(a) * sp, 0.16 + rnd() * 0.14, rnd() < 0.4 ? 6 : 4, 2, 0.034);
      }
      for (let i = 0; i < qn(v, 4); i++) pStar(v, x + (rnd() - 0.5) * 30, y - 10 + (rnd() - 0.5) * 24, (rnd() - 0.5) * 60, (rnd() - 0.5) * 50, 0.35 + rnd() * 0.25, 4, 2.6 + rnd() * 1.8, L_ADD, 1.5);
      pGlow(v, x, y - 10, 0, 0, 0.3, 26, 70, 4, L_ADD, 0, 0.6);
      break;
    }
    case 'formSwap': {
      const to = o.to !== undefined ? (o.to | 0) : 1;
      const c = to === 1 ? 7 : 0;
      bfx(v, o, 19, x, y, { a: 44 * amp, c, dur: 0.5 });
      bfx(v, o, 12, x, y, { ax: cd, ay: sd, dur: 0.34 });
      bfx(v, o, 21, x, y, { a: 52 * amp, c, dur: 0.42 });
      if (to === 1) {
        for (let i = 0; i < qn(v, 10); i++) {
          const a = rnd() * TAU, sp = 80 + rnd() * 170;
          pInk(v, x, y - 12, Math.cos(a) * sp, Math.sin(a) * sp - 40, 0.4 + rnd() * 0.3, 1.6 + rnd() * 2, rnd() < 0.4 ? 9 : 7, L_OVER, 260, 0.9);
        }
        for (let i = 0; i < qn(v, 5); i++) pEmber(v, x + (rnd() - 0.5) * 26, y - 8 - rnd() * 20, (rnd() - 0.5) * 40, -36 - rnd() * 50, 0.4 + rnd() * 0.35, rnd() < 0.5 ? 3 : 7, 1.3 + rnd() * 1.2);
      } else {
        for (let i = 0; i < qn(v, 14); i++) {
          const a = rnd() * TAU, sp = 80 + rnd() * 170;
          pPetal(v, x, y - 10, Math.cos(a) * sp, Math.sin(a) * sp - 50, 0.55 + rnd() * 0.4, rnd() < 0.3 ? 6 : 0, 1.1 + rnd() * 0.6, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 45, 1.7);
        }
        for (let i = 0; i < qn(v, 5); i++) pStar(v, x + (rnd() - 0.5) * 30, y - 12 + (rnd() - 0.5) * 20, (rnd() - 0.5) * 40, -30 - rnd() * 40, 0.4 + rnd() * 0.3, rnd() < 0.4 ? 6 : 0, 2.8 + rnd() * 2, L_ADD, 1.2);
      }
      pGlow(v, x, y - 12, 0, 0, 0.36, 22, 56, c, L_ADD, 0, 0.42);
      break;
    }
    case 'dash': {
      bfx(v, o, 6, x, y, { ax: cd, ay: sd, dur: 0.36 });
      for (let i = 0; i < qn(v, 4); i++) {
        const off = (rnd() - 0.5) * 12;
        pSmoke(v, x - cd * (6 + rnd() * 14) - sd * off, y - 2 - sd * (6 + rnd() * 14) + cd * off, -cd * (40 + rnd() * 50) + (rnd() - 0.5) * 20, -cd * 0 - 12 - rnd() * 16, 0.38 + rnd() * 0.25, 4, 12, 4, L_OVER, -6, 1.8);
      }
      for (let i = 0; i < qn(v, 3); i++) {
        const a = rnd() * TAU;
        pStreak(v, x - cd * 8 + (rnd() - 0.5) * 10, y - 8 - sd * 8 + (rnd() - 0.5) * 10, -cd * (220 + rnd() * 120), -sd * (220 + rnd() * 120), 0.16 + rnd() * 0.1, 4, 16 + rnd() * 14, L_ADD, 2);
        if (i === 0) pPetal(v, x, y - 4, Math.cos(a) * 90, -50 - rnd() * 40, 0.45 + rnd() * 0.3, rnd() < 0.5 ? 0 : 6, 1.1, rnd() * TAU, 8, L_OVER, 60, 1.7);
      }
      break;
    }
    case 'cast': {
      const c = col >= 0 ? col : (o.form === 1 ? 7 : 0);
      bfx(v, o, 5, x, y, { a: 24 * amp, c, dur: 0.36 });
      for (let i = 0; i < qn(v, 4); i++) pStar(v, x + (rnd() - 0.5) * 20, y - 14 - rnd() * 10, (rnd() - 0.5) * 30, -24 - rnd() * 24, 0.3 + rnd() * 0.25, c, 2.4 + rnd() * 1.6, L_ADD, 1.2);
      for (let i = 0; i < qn(v, 3); i++) { const a = dir + (rnd() - 0.5) * 0.9; pSpark(v, x + cd * 10, y - 14 + sd * 10, Math.cos(a) * 180, Math.sin(a) * 180, 0.12 + rnd() * 0.1, rnd() < 0.4 ? 6 : c, 2, 0.03); }
      pGlow(v, x, y - 14, 0, 0, 0.2, 14, 34, c, L_ADD, 0, 0.55);
      break;
    }
    case 'step': {
      for (let i = 0; i < qn(v, 2); i++) pSmoke(v, x + (rnd() - 0.5) * 8, y - 1, (rnd() - 0.5) * 16 - cd * 12, -6 - rnd() * 10, 0.34 + rnd() * 0.22, 3.2, 9, 4, L_OVER, -4, 2.0);
      if (rnd() < 0.2 * v.qs) pPetal(v, x, y - 2, -cd * (20 + rnd() * 30), -22 - rnd() * 18, 0.5 + rnd() * 0.3, 0, 1.0, rnd() * TAU, (rnd() - 0.5) * 8, L_OVER, 40, 1.6);
      break;
    }
    case 'gateOpen': {
      // 9.0: slim reward pillar so gate labels/rings stay crisp and readable
      bfx(v, o, 23, x, y, { a: 30 * amp, c: 2, dur: 0.44 });
      for (let i = 0; i < qn(v, 7); i++) pStar(v, x + (rnd() - 0.5) * 30, y - 10 - rnd() * 22, (rnd() - 0.5) * 16, -30 - rnd() * 40, 0.5 + rnd() * 0.4, 2, 2.2 + rnd() * 1.4, L_ADD, 1.0);
      for (let i = 0; i < qn(v, 8); i++) pPetal(v, x + (rnd() - 0.5) * 34, y - rnd() * 20, (rnd() - 0.5) * 22, -26 - rnd() * 34, 0.7 + rnd() * 0.4, rnd() < 0.5 ? 2 : 0, 1.1 + rnd() * 0.5, rnd() * TAU, (rnd() - 0.5) * 6, L_OVER, -10, 1.3);
      break;
    }
    default: break;
  }
}

// =====================================================================================
// FX SUPPORT PARTICLES (spawned once when an FX enters the pool)
// =====================================================================================
function fxSupport(v, f) {
  const x = f.x, y = f.y, rnd = v.rnd, q = (n) => Math.max(1, Math.round(n * v.qs));
  switch (f.kind) {
    case 1: {
      const dir = Math.atan2(+f.ay || 0, +f.ax || 1), arc = f.b > 0.1 ? f.b : 1.6, range = f.a > 4 ? f.a : 64, c = f.c | 0;
      for (let i = 0; i < q(2); i++) {
        const a = dir + (rnd() - 0.5) * arc * 0.8, rr = range * (0.62 + rnd() * 0.36);
        if (c === 0) pPetal(v, x + Math.cos(a) * rr, y + Math.sin(a) * rr, Math.cos(a) * 70 + (rnd() - 0.5) * 50, Math.sin(a) * 50 + (rnd() - 0.5) * 50, 0.4 + rnd() * 0.25, 0, 0.9 + rnd() * 0.3, a + Math.PI / 2, (rnd() - 0.5) * 10, L_OVER, 40, 1.8);
      }
      break;
    }
    case 2: {
      const c = f.c | 0, r = f.a > 6 ? f.a : 72;
      for (let i = 0; i < q(9); i++) { const a = rnd() * TAU; pPetal(v, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, Math.cos(a) * (90 + rnd() * 120), Math.sin(a) * (90 + rnd() * 120), 0.45 + rnd() * 0.3, rnd() < 0.3 ? 6 : c, 1.0 + rnd() * 0.5, rnd() * TAU, (rnd() - 0.5) * 10, L_OVER, 45, 1.9); }
      for (let i = 0; i < q(6); i++) { const a = rnd() * TAU, sp = 160 + rnd() * 140; pSpark(v, x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, Math.cos(a) * sp, Math.sin(a) * sp, 0.14 + rnd() * 0.1, c, 2, 0.03); }
      break;
    }
    case 3: {
      const c = f.c | 0, s = f.a > 2 ? f.a : 14;
      for (let i = 0; i < q(3); i++) { const a = rnd() * TAU, sp = (110 + rnd() * 150) * (s / 14); pSpark(v, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.14 + rnd() * 0.1, c, 2, 0.034); }
      if (rnd() < 0.5) pShard(v, x, y, (rnd() - 0.5) * 160, -40 - rnd() * 90, 0.3 + rnd() * 0.12, c, 1.1 + rnd() * 0.4, rnd() * TAU, (rnd() - 0.5) * 16, L_OVER, 230);
      pGlow(v, x, y, 0, 0, 0.16, s * 0.9, s * 1.3, c, L_ADD, 0, 0.28);
      break;
    }
    case 4: {
      for (let i = 0; i < q(12); i++) { const a = rnd() * TAU, sp = 170 + rnd() * 240; pSpark(v, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.2 + rnd() * 0.18, rnd() < 0.4 ? 6 : 2, 2, 0.036); }
      for (let i = 0; i < q(8); i++) { const a = rnd() * TAU, sp = 110 + rnd() * 170; pPetal(v, x, y, Math.cos(a) * sp, Math.sin(a) * sp - 30, 0.55 + rnd() * 0.4, rnd() < 0.3 ? 6 : 2, 1.1 + rnd() * 0.5, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 45, 1.7); }
      for (let i = 0; i < q(5); i++) { const a = rnd() * TAU, sp = 120 + rnd() * 140; pShard(v, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.4 + rnd() * 0.25, 2, 1.6 + rnd() * 0.8, rnd() * TAU, (rnd() - 0.5) * 18, L_OVER, 190); }
      pGlow(v, x, y, 0, 0, 0.34, 30, 86, 2, L_ADD, 0, 0.55);
      break;
    }
    case 5: { const c = f.c | 0; for (let i = 0; i < q(4); i++) { const a = rnd() * TAU; pStar(v, x + Math.cos(a) * 8, y - 8 - rnd() * 10, Math.cos(a) * 16, -26 - rnd() * 26, 0.36 + rnd() * 0.26, c, 2.4 + rnd() * 1.6, L_ADD, 1.2); } break; }
    case 6: {
      for (let i = 0; i < q(4); i++) { const a = rnd() * TAU; pSmoke(v, x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 8, Math.cos(a) * 30, Math.sin(a) * 18 - 10, 0.35 + rnd() * 0.25, 3.5, 11, 4, L_OVER, -6, 1.8); }
      for (let i = 0; i < q(2); i++) { pLeaf(v, x + (rnd() - 0.5) * 12, y - 2, (rnd() - 0.5) * 80, -40 - rnd() * 40, 0.5 + rnd() * 0.3, 3, 1.0, rnd() * TAU, (rnd() - 0.5) * 9, L_OVER, 60, 1.5); }
      break;
    }
    case 7: {
      const a = f.a > 8 ? f.a : 104;
      for (let i = 0; i < q(24); i++) {
        const ang = rnd() * TAU, rr = a * (0.26 + rnd() * 0.16);
        const sp = (0.55 + rnd() * 0.6) * a * 2.2;
        pPetal(v, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * 0.8, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.85 - 20, 0.6 + rnd() * 0.5, rnd() < 0.38 ? 2 : 0, 1.1 + rnd() * 0.7, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 34, 2.6);
      }
      for (let i = 0; i < q(5); i++) { const ang = rnd() * TAU, r = a * (0.36 + rnd() * 0.34); pStar(v, x + Math.cos(ang) * r, y + Math.sin(ang) * r * 0.8, Math.cos(ang) * 60, Math.sin(ang) * 50 - 30, 0.4 + rnd() * 0.36, rnd() < 0.2 ? 2 : 0, 2.2 + rnd() * 1.4, L_ADD, 1.0); }
      pGlow(v, x, y, 0, 0, 0.45, a * 0.34, a * 0.5, 0, L_ADD, 0, 0.16);
      pRing(v, x, y, 0, 0, 0.55, a * 0.25, a * 1.05, 0, 3, L_UNDER, 0.82, 2.0);
      break;
    }
    case 8: {
      const dx = f.ax - x, dy = f.ay - y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      for (let i = 0; i < q(8); i++) { const u = rnd(); pSpark(v, x + dx * u, y + dy * u, -ux * 80 + (rnd() - 0.5) * 140, -uy * 80 + (rnd() - 0.5) * 140, 0.16 + rnd() * 0.14, rnd() < 0.3 ? 6 : 3, 2, 0.03); }
      for (let i = 0; i < q(5); i++) pInk(v, f.ax, f.ay, (rnd() - 0.5) * 150, (rnd() - 0.5) * 150 - 20, 0.3 + rnd() * 0.2, 1.4 + rnd() * 1.6, rnd() < 0.4 ? 9 : 3, L_OVER, 120, 1.4);
      break;
    }
    case 9: {
      const a = f.a > 4 ? f.a : 30;
      for (let i = 0; i < q(9); i++) { const ang = rnd() * TAU, sp = 150 + rnd() * 190; pSpark(v, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp - 20, 0.18 + rnd() * 0.16, rnd() < 0.4 ? 6 : 9, 2, 0.034); }
      for (let i = 0; i < q(3); i++) pSmoke(v, x + (rnd() - 0.5) * a, y + (rnd() - 0.5) * a * 0.6, (rnd() - 0.5) * 30, -20 - rnd() * 20, 0.5 + rnd() * 0.3, 5, 15, 4, L_OVER, -9, 1.6);
      for (let i = 0; i < q(4); i++) pEmber(v, x + (rnd() - 0.5) * a * 1.2, y, (rnd() - 0.5) * 60, -40 - rnd() * 60, 0.4 + rnd() * 0.4, rnd() < 0.5 ? 9 : 3, 1.2 + rnd());
      break;
    }
    case 10: {
      const a = f.a > 8 ? f.a : 64;
      for (let i = 0; i < q(14); i++) { const ang = rnd() * TAU, sp = (0.5 + rnd() * 0.6) * a * 2.0; pPetal(v, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp - 26, 0.55 + rnd() * 0.45, rnd() < 0.35 ? 6 : 0, 1.1 + rnd() * 0.6, rnd() * TAU, (rnd() - 0.5) * 10, L_OVER, 34, 2.4); }
      for (let i = 0; i < q(6); i++) { const ang = rnd() * TAU, r = rnd() * a * 0.5; pStar(v, x + Math.cos(ang) * r, y + Math.sin(ang) * r * 0.8, Math.cos(ang) * 50, Math.sin(ang) * 40 - 30, 0.4 + rnd() * 0.35, rnd() < 0.5 ? 2 : 6, 2.8 + rnd() * 1.8, L_ADD, 1.2); }
      pGlow(v, x, y, 0, 0, 0.4, a * 0.8, a * 1.4, 0, L_ADD, 0, 0.5);
      break;
    }
    case 11: {
      for (let i = 0; i < q(8); i++) pPlus(v, x + (rnd() - 0.5) * 30, y + (rnd() - 0.5) * 10 - 4, (rnd() - 0.5) * 16, -26 - rnd() * 28, 0.7 + rnd() * 0.5, rnd() < 0.3 ? 2 : 3, 2.4 + rnd() * 1.4, L_ADD, 0.9);
      for (let i = 0; i < q(5); i++) pStar(v, x + (rnd() - 0.5) * 28, y - 10 - rnd() * 20, (rnd() - 0.5) * 20, -18 - rnd() * 24, 0.45 + rnd() * 0.35, 2, 2.6 + rnd() * 1.8, L_ADD, 1.0);
      for (let i = 0; i < q(3); i++) pLeaf(v, x + (rnd() - 0.5) * 20, y - 2, (rnd() - 0.5) * 40, -22 - rnd() * 22, 0.7 + rnd() * 0.35, 3, 1.0 + rnd() * 0.4, rnd() * TAU, (rnd() - 0.5) * 5, L_OVER, -10, 1.4);
      break;
    }
    case 12: {
      for (let i = 0; i < q(6); i++) pEmber(v, x + (rnd() - 0.5) * 16, y - 14 + (rnd() - 0.5) * 24, (rnd() - 0.5) * 60, -20 - rnd() * 40, 0.3 + rnd() * 0.25, rnd() < 0.5 ? 7 : 6, 1.2 + rnd() * 1.1);
      pGlow(v, x, y - 14, 0, 0, 0.3, 20, 48, 7, L_ADD, 0, 0.55);
      break;
    }
    case 13: {
      const a = f.a > 5 ? f.a : 34;
      for (let i = 0; i < q(10); i++) { const ang = rnd() * TAU; pEmber(v, x + Math.cos(ang) * a * 0.5, y + Math.sin(ang) * a * 0.4 - 6, Math.cos(ang) * 20 + (rnd() - 0.5) * 20, -40 - rnd() * 50, 0.45 + rnd() * 0.45, rnd() < 0.3 ? 10 : 3, 1.2 + rnd() * 1.2); }
      for (let i = 0; i < q(4); i++) pStar(v, x + (rnd() - 0.5) * a, y - 10 - rnd() * 18, (rnd() - 0.5) * 16, -26 - rnd() * 24, 0.36 + rnd() * 0.26, 3, 2.4 + rnd() * 1.4, L_ADD, 1.0);
      pGlow(v, x, y - 10, 0, 0, 0.36, a * 1.2, a * 2.2, 3, L_ADD, 0, 0.55);
      break;
    }
    case 14: {
      const a = f.a > 5 ? f.a : 34;
      for (let i = 0; i < q(9); i++) { const ang = rnd() * TAU, sp = 150 + rnd() * 200; pShard(v, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.35 + rnd() * 0.25, rnd() < 0.4 ? 6 : 4, 1.2 + rnd() * 0.7, rnd() * TAU, (rnd() - 0.5) * 20, L_OVER, 200); }
      for (let i = 0; i < q(5); i++) { const ang = rnd() * TAU; pStar(v, x + (rnd() - 0.5) * a, y - 8 + (rnd() - 0.5) * a * 0.7, Math.cos(ang) * 40, Math.sin(ang) * 40 - 20, 0.34 + rnd() * 0.26, rnd() < 0.5 ? 6 : 9, 2.6 + rnd() * 1.6, L_ADD, 1.4); }
      pGlow(v, x, y - 4, 0, 0, 0.3, 26, 64, 4, L_ADD, 0, 0.55);
      break;
    }
    case 15: {
      const a = f.a > 10 ? f.a : 90;
      ringBurstPts(v, x, y, q(8), a * 0.55, (px, py, ang) => {
        pSmoke(v, px, py, Math.cos(ang) * 70, Math.sin(ang) * 46 - 16, 0.55 + rnd() * 0.35, 6, 19, 4, L_OVER, -8, 1.7);
      });
      for (let i = 0; i < q(10); i++) { const ang = rnd() * TAU, sp = 140 + rnd() * 220; pShard(v, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp - 60, 0.5 + rnd() * 0.35, rnd() < 0.4 ? 6 : 4, 1.4 + rnd() * 1.0, rnd() * TAU, (rnd() - 0.5) * 18, L_OVER, 320); }
      for (let i = 0; i < q(10); i++) { const ang = rnd() * TAU, sp = 180 + rnd() * 260; pSpark(v, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.8 - 30, 0.2 + rnd() * 0.18, rnd() < 0.4 ? 6 : 10, 2, 0.04); }
      for (let i = 0; i < q(6); i++) pEmber(v, x + (rnd() - 0.5) * a, y + (rnd() - 0.5) * a * 0.5, (rnd() - 0.5) * 60, -40 - rnd() * 70, 0.5 + rnd() * 0.5, rnd() < 0.5 ? 8 : 10, 1.3 + rnd() * 1.3);
      pGlow(v, x, y, 0, 0, 0.44, a * 0.8, a * 1.5, 8, L_ADD, 0, 0.55);
      break;
    }
    case 16: {
      const dx = f.ax - x, dy = f.ay - y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      for (let i = 0; i < q(6); i++) { const u = rnd(); pSmoke(v, x + dx * u + (rnd() - 0.5) * 20, y + dy * u + (rnd() - 0.5) * 16, -ux * 30, -20 - rnd() * 20, 0.45 + rnd() * 0.3, 5, 15, 4, L_OVER, -8, 1.7); }
      for (let i = 0; i < q(8); i++) { const u = rnd(); pSpark(v, x + dx * u, y + dy * u - 6, -ux * 120 + (rnd() - 0.5) * 160, -uy * 120 + (rnd() - 0.5) * 160 - 30, 0.16 + rnd() * 0.14, rnd() < 0.4 ? 6 : 7, 2, 0.03); }
      break;
    }
    case 17: {
      const a = f.a > 10 ? f.a : 120;
      for (let i = 0; i < q(10); i++) { const ang = rnd() * TAU, r = a * (0.25 + rnd() * 0.5); pStar(v, x + Math.cos(ang) * r, y + Math.sin(ang) * r * 0.7 - 10, Math.cos(ang) * 40, Math.sin(ang) * 30 - 26, 0.5 + rnd() * 0.4, 2, 2.6 + rnd() * 1.8, L_ADD, 1.2); }
      for (let i = 0; i < q(6); i++) { const ang = rnd() * TAU; pEmber(v, x + Math.cos(ang) * a * 0.3, y + Math.sin(ang) * a * 0.25, (rnd() - 0.5) * 30, -26 - rnd() * 40, 0.5 + rnd() * 0.4, rnd() < 0.3 ? 6 : 2, 1.2 + rnd() * 1.0); }
      pGlow(v, x, y - 12, 0, 0, 0.5, a * 0.7, a * 1.25, 2, L_ADD, 0, 0.55);
      break;
    }
    case 18: {
      for (let i = 0; i < q(4); i++) pInk(v, x, y - 8, (rnd() - 0.5) * 90, -40 - rnd() * 60, 0.35 + rnd() * 0.2, 1.2 + rnd() * 1.2, 5, L_OVER, 300, 0.8);
      pFeather(v, x + (rnd() - 0.5) * 10, y - 22 - rnd() * 8, (rnd() - 0.5) * 30, 16 + rnd() * 16, 0.55 + rnd() * 0.25, rnd() * TAU, (rnd() - 0.5) * 5, L_OVER, 1.3);
      pGlow(v, x, y - 10, 0, 0, 0.24, 18, 40, 6, L_ADD, 0, 0.45);
      break;
    }
    case 19: {
      const c = f.c | 0, a = f.a > 6 ? f.a : 40;
      for (let i = 0; i < q(7); i++) { const ang = rnd() * TAU, r = rnd() * a * 0.5; pStar(v, x + Math.cos(ang) * r, y - 12 + Math.sin(ang) * r * 0.6, Math.cos(ang) * 60, Math.sin(ang) * 40 - 40, 0.4 + rnd() * 0.36, rnd() < 0.3 ? 2 : c, 2.6 + rnd() * 1.8, L_ADD, 1.2); }
      for (let i = 0; i < q(4); i++) { const ang = rnd() * TAU; pEmber(v, x + Math.cos(ang) * 12, y - 6, Math.cos(ang) * 60, -36 - rnd() * 40, 0.36 + rnd() * 0.3, c, 1.2 + rnd() * 1.0); }
      pGlow(v, x, y - 12, 0, 0, 0.34, a * 1.0, a * 1.8, c, L_ADD, 0, 0.55);
      break;
    }
    case 20: {
      const ci = clamp(f.c | 0, 0, 6), c = DEATH_COL[ci], a = f.a > 4 ? f.a : 16;
      for (let i = 0; i < q(5); i++) { const ang = rnd() * TAU, sp = 90 + rnd() * 170; pEmber(v, x, y - 10, Math.cos(ang) * sp, Math.sin(ang) * sp - 50, 0.45 + rnd() * 0.45, rnd() < 0.25 ? 6 : c, 1.2 + rnd() * 1.2); }
      for (let i = 0; i < q(3); i++) { const ang = rnd() * TAU, sp = 70 + rnd() * 120; pSmoke(v, x + (rnd() - 0.5) * 16, y - 8 + (rnd() - 0.5) * 12, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.6 - 20, 0.5 + rnd() * 0.3, 4.5, 14, 4, L_OVER, -8, 1.6); }
      for (let i = 0; i < q(4); i++) { const ang = rnd() * TAU, sp = 80 + rnd() * 140; pInk(v, x, y - 10, Math.cos(ang) * sp, Math.sin(ang) * sp - 70, 0.34 + rnd() * 0.22, 0.9 + rnd() * 1.1, c, L_OVER, 320, 0.8); }
      for (let i = 0; i < q(4); i++) { const ang = rnd() * TAU, sp = 90 + rnd() * 130; pPetal(v, x, y - 10, Math.cos(ang) * sp, Math.sin(ang) * sp - 40, 0.55 + rnd() * 0.4, rnd() < 0.35 ? 0 : c, 1.0 + rnd() * 0.5, rnd() * TAU, (rnd() - 0.5) * 12, L_OVER, 45, 1.7); }
      pGlow(v, x, y - 10, 0, 0, 0.26, 22, 46, c, L_ADD, 0, 0.45);
      break;
    }
    case 21: {
      const a = f.a > 6 ? f.a : 60, c = f.c | 0;
      ringBurstPts(v, x, y, q(6), a * 0.45, (px, py, ang) => { pSmoke(v, px, py, Math.cos(ang) * 80, Math.sin(ang) * 50 - 12, 0.42 + rnd() * 0.26, 4, 13, 4, L_OVER, -6, 1.8); });
      for (let i = 0; i < q(6); i++) { const ang = rnd() * TAU, sp = 140 + rnd() * 180; pSpark(v, x + Math.cos(ang) * a * 0.3, y + Math.sin(ang) * a * 0.3 * 0.8, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.8, 0.16 + rnd() * 0.12, c, 2, 0.032); }
      break;
    }
    case 22: {
      const a = f.a > 5 ? f.a : 20;
      for (let i = 0; i < q(7); i++) { const ang = rnd() * TAU, sp = 80 + rnd() * 160; pInk(v, x, y - 6, Math.cos(ang) * sp, Math.sin(ang) * sp - 90, 0.4 + rnd() * 0.3, 1.6 + rnd() * 2, 5, L_OVER, 380, 0.8); }
      for (let i = 0; i < q(3); i++) pDot(v, x + (rnd() - 0.5) * a, y - 4, (rnd() - 0.5) * 70, -50 - rnd() * 40, 0.3 + rnd() * 0.25, 9, 2, L_ADD, 1.2, 120);
      break;
    }
    case 23: {
      const c = f.c | 0, a = f.a > 6 ? f.a : 40;
      for (let i = 0; i < q(7); i++) { const ang = rnd() * TAU, r = rnd() * a * 0.6; pStar(v, x + Math.cos(ang) * r, y + Math.sin(ang) * r * 0.6 - 6, Math.cos(ang) * 40, Math.sin(ang) * 30 - 34, 0.4 + rnd() * 0.36, rnd() < 0.3 ? 6 : c, 2.6 + rnd() * 1.8, L_ADD, 1.2); }
      pGlow(v, x, y - 6, 0, 0, 0.34, a * 0.8, a * 1.5, c, L_ADD, 0, 0.5);
      break;
    }
    case 24: {
      const a = f.a > 20 ? f.a : 90;
      for (let i = 0; i < q(26); i++) { const h = rnd(), ang = rnd() * TAU, r = a * (0.2 + rnd() * 0.8); pPetal(v, x + Math.cos(ang) * r, y + Math.sin(ang) * r * 0.6 - rnd() * 20, Math.cos(ang) * 30 + (rnd() - 0.5) * 50, -50 - rnd() * 110, 0.9 + rnd() * 0.7, rnd() < 0.35 ? 6 : 0, 1.2 + rnd() * 0.8, rnd() * TAU, (rnd() - 0.5) * 8 + (h < 0.5 ? 4 : -4), L_OVER, -20, 0.9); }
      for (let i = 0; i < q(10); i++) { const ang = rnd() * TAU, r = rnd() * a; pStar(v, x + Math.cos(ang) * r, y - 30 + Math.sin(ang) * r * 0.7, Math.cos(ang) * 50, -40 - rnd() * 60, 0.6 + rnd() * 0.7, rnd() < 0.5 ? 6 : 2, 2.8 + rnd() * 2.4, L_ADD, 0.9); }
      pGlow(v, x, y - 44, 0, 0, 0.9, 60, 150, 2, L_ADD, 0, 0.5);
      pGlow(v, x, y - 44, 0, 0, 0.7, 30, 80, 6, L_ADD, 0, 0.5);
      pGlow(v, x, y, 0, 0, 0.6, a * 0.7, a * 1.5, 0, L_ADD, 0, 0.4);
      break;
    }
    case 25: {
      const a = f.a > 5 ? f.a : 30;
      for (let i = 0; i < q(14); i++) { const ang = rnd() * TAU, sp = 70 + rnd() * 150; pPetal(v, x, y - 10, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.8 - 80, 0.8 + rnd() * 0.6, rnd() < 0.45 ? 6 : rnd() < 0.5 ? 2 : 0, 1.2 + rnd() * 0.7, rnd() * TAU, (rnd() - 0.5) * 10, L_OVER, -10, 1.4); }
      for (let i = 0; i < q(6); i++) pFeather(v, x + (rnd() - 0.5) * 30, y - 10 - rnd() * 30, (rnd() - 0.5) * 40, -50 - rnd() * 50, 0.9 + rnd() * 0.5, rnd() * TAU, (rnd() - 0.5) * 5, L_OVER, 1.2);
      for (let i = 0; i < q(12); i++) { pStar(v, x + (rnd() - 0.5) * 40, y - 16 - rnd() * 60, (rnd() - 0.5) * 30, -40 - rnd() * 50, 0.5 + rnd() * 0.4, rnd() < 0.4 ? 6 : 2, 2.8 + rnd() * 2.2, L_ADD, 1.0); }
      for (let i = 0; i < q(8); i++) pEmber(v, x + (rnd() - 0.5) * 40, y - rnd() * 30, (rnd() - 0.5) * 40, -60 - rnd() * 80, 0.6 + rnd() * 0.5, rnd() < 0.4 ? 6 : 2, 1.3 + rnd() * 1.2);
      pGlow(v, x, y - 30, 0, 0, 0.9, 50, 130, 2, L_ADD, 0, 0.5);
      pGlow(v, x, y - 24, 0, 0, 0.8, 26, 70, 6, L_ADD, 0, 0.5);
      break;
    }
    case 26: {
      const a = f.a > 4 ? f.a : 20;
      for (let i = 0; i < q(6); i++) { const ang = rnd() * TAU, sp = 150 + rnd() * 200; pSpark(v, x, y - 10, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.16 + rnd() * 0.14, rnd() < 0.35 ? 6 : 9, 2, 0.032); }
      for (let i = 0; i < q(3); i++) { const ang = rnd() * TAU, sp = 110 + rnd() * 140; pShard(v, x, y - 10, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.3 + rnd() * 0.2, rnd() < 0.5 ? 9 : 4, 1.2 + rnd() * 0.6, rnd() * TAU, (rnd() - 0.5) * 18, L_OVER, 220); }
      void a;
      break;
    }
    case 31: {
      for (let i = 0; i < q(7); i++) { const ang = rnd() * TAU, sp = 150 + rnd() * 190; pSpark(v, x, y - 10, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.16 + rnd() * 0.12, rnd() < 0.4 ? 6 : 9, 2, 0.036); }
      break;
    }
  }
}

const GROUND_FX = [0, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0];

// =====================================================================================
// AMBIENT LAYER (host-optional): drifting petals / bamboo leaves / ash + motes + light shafts
// Fully analytic in `time` (no per-frame state besides region fade), safe to call anywhere.
// =====================================================================================
function wrapf(v, a, b) { const r = b - a; return a + ((((v - a) % r) + r) % r); }

function drawAmbient(v, ctx, regionId, time, dt) {
  regionId = regionId | 0;
  if (time === undefined || time === null || !isFinite(time)) time = v.clock;
  if (v._ambReg !== regionId) { if (v._ambReg < 0) v._ambFade = 1; else v._ambFade = 0; v._ambReg = regionId; }
  if (dt > 0) v._ambFade = Math.min(1, v._ambFade + dt * 2.6);
  const fade = v._ambFade;
  if (fade <= 0.01) return;
  ctx.save();
  // ---- light shafts (additive, crisp polygons, low alpha)
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = false;
  const shaftCol = regionId === 1 ? R.jade[3] : regionId === 2 ? R.crimson[3] : R.gold[3];
  const shaftCol2 = regionId === 1 ? R.jade[2] : regionId === 2 ? R.violet[3] : R.paper[3];
  for (let i = 0; i < 3; i++) {
    const h = hash1(regionId * 31 + i * 17 + 3);
    const x0 = 30 + i * 190 + h * 60 + Math.sin(time * 0.25 + i * 2.1) * 22;
    const wTop = 26 + h * 34, wBot = wTop * (2.2 + h), yBot = 372, yTop = -12;
    const xb = x0 - 150 - h * 60 + Math.sin(time * 0.18 + i) * 20;
    const a = (0.035 + 0.03 * (0.5 + 0.5 * Math.sin(time * 0.7 + i * 1.7))) * fade;
    fillPolyPx(ctx, [x0, yTop, x0 + wTop, yTop, xb + wBot, yBot, xb, yBot], i % 2 ? shaftCol : shaftCol2, a);
    fillPolyPx(ctx, [x0 + wTop * 0.3, yTop, x0 + wTop * 0.62, yTop, xb + wBot * 0.6, yBot, xb + wBot * 0.32, yBot], shaftCol2, a * 0.8);
  }
  // ---- dust motes inside the shafts
  ctx.imageSmoothingEnabled = true;
  for (let i = 0; i < 18; i++) {
    const h = hash1(regionId * 71 + i * 13 + 5), h2 = hash1(regionId * 53 + i * 29);
    const px = wrapf(h * 740 + time * (6 + h2 * 10), -20, 680) - Math.sin(time * 0.5 + i) * 10;
    const py = wrapf(h2 * 400 - time * (5 + h * 9), -10, 372);
    const tw = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(time * (1.2 + h2 * 2) + i * 1.9), 2);
    glowAt(ctx, px, py, 4 + h * 6, regionId === 1 ? 2 : regionId === 2 ? 8 : 2, 0.28 * tw * fade);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = false;
  // ---- drifting foreground petals / leaves / ash (crisp pixel stamps)
  if (regionId === 1) {
    for (let i = 0; i < 22; i++) {
      const h = hash1(101 + i * 37), h2 = hash1(211 + i * 17), h3 = hash1(307 + i * 7);
      const sp = 16 + h * 22;
      const px = wrapf(h2 * 720 + time * sp, -24, 700), py = wrapf(h3 * 400 + time * (22 + h * 16) + Math.sin(time * 1.3 + i) * 16, -20, 380);
      const rot = time * (0.9 + h * 1.6) + i + Math.sin(time * 1.7 + i * 2) * 0.7;
      stampMask(ctx, M_LEAF, px, py, rot, R.jade, i % 3 === 0 ? 2 : 3, (0.55 + 0.3 * h) * fade, 0.9 + h * 0.4, 0, 0);
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < 10; i++) {
      const h = hash1(401 + i * 23), h2 = hash1(503 + i * 11);
      const px = wrapf(h * 720 + Math.sin(time * 0.6 + i * 2) * 26 + time * 6, -20, 680), py = 90 + h2 * 230 + Math.cos(time * 0.8 + i * 1.3) * 16;
      const bl = 0.5 + 0.5 * Math.sin(time * (1.4 + h * 1.2) + i * 2.4);
      if (bl > 0.25) { glowAt(ctx, px, py, 6 + bl * 4, 3, 0.45 * bl * fade); diamondPx(ctx, px, py, 1, R.jade[5], 0.9 * bl * fade); }
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
  } else if (regionId === 2) {
    for (let i = 0; i < 18; i++) {
      const h = hash1(701 + i * 37), h2 = hash1(811 + i * 17), h3 = hash1(907 + i * 7);
      const px = wrapf(h2 * 720 - time * (10 + h * 18) + Math.sin(time * 1.1 + i) * 20, -24, 700), py = wrapf(h3 * 400 + time * (16 + h * 16), -20, 380);
      const rot = time * (0.7 + h * 1.4) + i;
      stampMask(ctx, M_PETAL, px, py, rot, R.crimson, i % 3 === 0 ? 2 : 3, (0.42 + 0.3 * h) * fade, 0.9 + h * 0.4, 0, 0);
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < 14; i++) {
      const h = hash1(1001 + i * 23), h2 = hash1(1103 + i * 11);
      const px = wrapf(h * 700 + Math.sin(time * 0.8 + i * 2) * 22, -10, 660), py = wrapf(380 - ((time * (18 + h2 * 26) + h2 * 400) % 400), -10, 372);
      const bl = 0.5 + 0.5 * Math.sin(time * (1.5 + h) + i * 1.7);
      glowAt(ctx, px, py, 5 + h * 5, i % 3 === 0 ? 7 : 8, 0.4 * bl * fade + 0.12 * fade);
      ctx.fillStyle = i % 3 === 0 ? R.violet[4] : R.crimson[4]; ctx.globalAlpha = (0.6 + 0.4 * bl) * fade; ctx.fillRect(Math.round(px), Math.round(py), 2, 2); ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
  } else {
    for (let i = 0; i < 26; i++) {
      const h = hash1(201 + i * 37), h2 = hash1(311 + i * 17), h3 = hash1(407 + i * 7);
      const px = wrapf(h2 * 720 + time * (14 + h * 26), -24, 700), py = wrapf(h3 * 400 + time * (12 + h * 16) + Math.sin(time * 1.2 + i) * 18, -20, 380);
      const rot = time * (0.6 + h * 1.5) + i + Math.sin(time * 1.4 + i * 2) * 0.6;
      if (i % 5 === 0) stampMask(ctx, M_PETAL, px, py, rot, R.paper, 2, (0.5 + 0.3 * h) * fade, 1.0 + h * 0.4, 0, 0);
      else stampMask(ctx, M_PETAL, px, py, rot, R.petal, i % 3 === 0 ? 2 : 3, (0.55 + 0.35 * h) * fade, 0.9 + h * 0.5, 0, 0);
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    if (v.q >= 1) for (let i = 0; i < 8; i++) {
      const h = hash1(601 + i * 23), h2 = hash1(703 + i * 11);
      const px = wrapf(h * 720 + Math.sin(time * 0.5 + i * 2) * 30, -10, 660), py = wrapf(372 - ((time * (8 + h2 * 12) + h2 * 380) % 380), -10, 372);
      const tw = 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(time * (1.1 + h2) + i * 2.2), 2);
      glowAt(ctx, px, py, 7 + h * 8, 2, 0.34 * tw * fade);
      ctx.fillStyle = R.gold[5]; ctx.globalAlpha = 0.7 * tw * fade; ctx.fillRect(Math.round(px), Math.round(py), 1, 1); ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

// =====================================================================================
// ACTOR FLOOR / OVER CUES (drawn around host-owned characters — cosmetic only)
// =====================================================================================
function drawFloorCues(ctx, state, time) {
  const es = state.enemies;
  if (es) for (let i = 0; i < es.length; i++) {
    const e = es[i]; if (!e) continue;
    const x = +e.x, y = +e.y, r = +e.r || 11;
    const st = +e.spawnT || 0;
    if (st > 0) {
      const k = clamp(st / 0.42, 0, 1), rr = r + 4 + 16 * k;
      arcPx(ctx, x, y, rr, 0, TAU, 2, R.ink[4], 0.75 * (1 - k * 0.4), 0.72, Math.max(4, Math.round(rr * 0.5)), time * 20);
      arcPx(ctx, x, y, rr * 0.7, 0, TAU, 2, R.violet[3], 0.65 * (1 - k * 0.4), 0.72, Math.max(4, Math.round(rr * 0.4)), -time * 16);
      discPx(ctx, x, y, rr * 0.75, rr * 0.75 * 0.72, R.ink[1], 0.35 * (1 - k));
    }
    if (e.elite) {
      const rr = r + 6;
      arcPx(ctx, x, y, rr, 0, TAU, 2, R.gold[3], 0.55 + 0.25 * Math.sin(time * 4 + i), 0.72, Math.round(rr * 0.7), time * 8 + i * 5);
      for (let j = 0; j < 3; j++) { const a = time * 1.2 + j * TAU / 3 + i, px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.72; diamondPx(ctx, px, py, 2, INK0, 0.5); diamondPx(ctx, px, py, 1, R.gold[4], 0.9); }
    }
    if (e.flags & 1) arcPx(ctx, x, y - 8, r + 8, -2.4, -0.7, 2, R.steel[4], 0.6 + 0.2 * Math.sin(time * 6 + i), 1, 5, time * 10);
  }
  const b = state.boss;
  if (b && b.present !== 0 && b.x !== undefined) {
    const bx = +b.x, by = +b.y, br = +b.r || 23, ph = +b.phase || 0, st = +b.state || 0;
    if (ph > 0) {
      const rr = br + 9 + Math.sin(time * 3.2) * 2;
      arcPx(ctx, bx, by, rr, 0, TAU, 2, R.crimson[3], 0.55 + 0.2 * Math.sin(time * 5), 0.72, Math.round(rr * 0.42), time * 9);
      for (let j = 0; j < 6; j++) { const a = -time * 0.7 + j * TAU / 6, px = bx + Math.cos(a) * rr, py = by + Math.sin(a) * rr * 0.72; diamondPx(ctx, px, py, 1, j % 2 ? R.crimson[4] : R.gold[4], 0.85); }
    }
    if (st === 5) for (let j = 0; j < 4; j++) { const a0 = j * TAU / 4 + time * 0.8; arcPx(ctx, bx, by, br + 8, a0, a0 + 0.85, 3, R.gold[3], 0.8, 0.72, 0); arcPx(ctx, bx, by, br + 8, a0, a0 + 0.85, 1, R.paper[4], 0.8, 0.72, 0); }
    if (b.counterStance) {
      // gold/white parry halo (crimson = danger, teal = ink; counter is a blade stance)
      const rr = br + 12 + Math.sin(time * 10) * 2;
      arcPx(ctx, bx, by, rr + 2, 0, TAU, 4, INK0, 0.4, 0.72, Math.round(rr * 0.4), time * 24);
      arcPx(ctx, bx, by, rr, 0, TAU, 2, R.gold[4], 0.95, 0.72, Math.round(rr * 0.4), time * 24);
      arcPx(ctx, bx, by, rr - 4, -time * 18, -time * 18 + TAU * 0.55, 1, R.paper[4], 0.85, 0.72, Math.round(rr * 0.4), 0);
      diamondPx(ctx, bx, by - 34, 4, INK0, 0.5); diamondPx(ctx, bx, by - 34, 3, R.gold[4], 0.95); diamondPx(ctx, bx, by - 34, 1, R.paper[5], 0.95);
    }
  }
  const p = state.player;
  if (p && p.x !== undefined) {
    const px = +p.x, py = +p.y;
    if (p.form === 1) {
      arcPx(ctx, px, py, 15 + Math.sin(time * 4) * 1.5, 0, TAU, 2, R.violet[3], 0.45, 0.7, 10, time * 14);
      arcPx(ctx, px, py, 19, 0, TAU, 1, R.violet[4], 0.35, 0.7, 8, -time * 11);
    } else if (p.form === 0) {
      arcPx(ctx, px, py, 17, 0, TAU, 1, R.petal[3], 0.32, 0.7, 9, time * 8);
    }
  }
}

function drawPlayerCues(ctx, state, time) {
  const p = state.player;
  if (!p || p.x === undefined) return;
  const x = +p.x, y = +p.y;
  const sh = +p.shield || 0;
  if (sh > 0) {
    const st = p.shieldT === undefined ? 9 : +p.shieldT;
    const low = st < 0.8 ? (Math.sin(time * 30) > 0 ? 0.45 : 1) : 1;
    const cy = y - 16, r = 24 + Math.sin(time * 5) * 1.5;
    ringPx(ctx, x, cy, r + 1.5, 3, INK0, 0.3 * low, 1);
    arcPx(ctx, x, cy, r, time * 1.5, time * 1.5 + TAU * 0.8, 2, R.petal[3], 0.85 * low, 1, 0);
    arcPx(ctx, x, cy, r + 3, -time * 1.2, -time * 1.2 + TAU * 0.62, 1, R.paper[4], 0.7 * low, 1, 0);
    for (let i = 0; i < 5; i++) {
      const a = time * 1.6 + i * TAU / 5;
      stampMask(ctx, M_PETAL, x + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4), a + Math.PI / 2, R.petal, 3, 0.95 * low, 1.3, 0, 0);
    }
    for (let i = 0; i < 3; i++) {
      const a = -time * 1.1 + i * TAU / 3 + 0.5;
      diamondPx(ctx, x + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6), 1, R.paper[4], 0.8 * low);
    }
  }
  const pst = +p.parrySuccessT || 0;
  if (pst > 0 && pst < 0.4) {
    const k = 1 - pst / 0.4;
    ringPx(ctx, x, y, 18 + 30 * k, 2, R.gold[4], 0.9 * (1 - k));
    arcPx(ctx, x, y, 14 + 18 * k, 0, TAU, 2, R.gold[5], 0.85 * (1 - k), 1, Math.round(20 * k + 4), time * 30);
    star4Px(ctx, x, y - 16, 10 * (1 - k) + 3, 10 * (1 - k) + 3, 2, R.paper[5], 0.9 * (1 - k));
  }
  if (p.form === 1) {
    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.9 + i * 0.37) % 1;
      diamondPx(ctx, x + Math.sin(time * 1.7 + i * 2.3) * (10 + i * 3), y - 4 - ph * 26, 1, i % 2 ? R.violet[4] : R.teal[4], Math.sin(Math.PI * ph) * 0.8);
    }
  }
}

function drawPlayerGlows(ctx, state, time) {
  const p = state.player;
  if (!p || p.x === undefined) return;
  const x = +p.x, y = +p.y;
  if ((+p.shield || 0) > 0) {
    const low = (+p.shieldT || 9) < 0.8 ? (Math.sin(time * 30) > 0 ? 0.4 : 1) : 1;
    glowAt(ctx, x, y - 16, 46, 0, 0.28 * low);
  }
  if (p.form === 1) glowAt(ctx, x, y - 10, 24, 7, 0.16);
  const pst = +p.parrySuccessT || 0;
  if (pst > 0 && pst < 0.4) glowAt(ctx, x, y - 12, 44, 2, 0.5 * (1 - pst / 0.4));
}

// =====================================================================================
// LAYER ENTRY POINTS
// =====================================================================================
function stTime(v, state) {
  return (state && typeof state.time === 'number' && isFinite(state.time)) ? state.time : v.clock;
}

function drawUnderVfx(v, ctx, state) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  const time = stTime(v, state);
  let dtz = time - v._lastT;
  if (!(dtz > 0) || dtz > 0.06) dtz = dtz > 0.06 ? 0.05 : 0;
  v._lastT = time;
  if (state) drawFloorCues(ctx, state, time);
  drawZones(ctx, state, time, v, dtz);
  const F = v._fx;
  const pfx = v.packFx;
  for (let i = 0; i < F.length; i++) {
    const f = F[i], k = f.age / f.dur;
    if (k >= 0 && k <= 1) {
      if (pfx && pfx.handles(f.kind, 'under')) { if (pfx.drawUnder) pfx.drawUnder(ctx, f, k, time); }
      else fxGround(ctx, f, k, time);
    }
  }
  let anyAdd = false;
  for (let i = 0; i < F.length; i++) { const f = F[i]; if (GROUND_FX[f.kind] && !(pfx && pfx.handles(f.kind, 'under')) && f.age >= 0 && f.age <= f.dur) { anyAdd = true; break; } }
  if (anyAdd) {
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true; ctx.globalAlpha = 1;
    for (let i = 0; i < F.length; i++) {
      const f = F[i]; if (!GROUND_FX[f.kind] || (pfx && pfx.handles(f.kind, 'under'))) continue;
      const k = f.age / f.dur;
      if (k >= 0 && k <= 1) fxAdd(ctx, f, k, time, true);
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1;
  }
  if (state) drawTelegraphs(ctx, state, time);
  drawParticlesUnder(ctx, v);
  ctx.restore();
}

function drawOverVfx(v, ctx, state) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  const time = stTime(v, state);
  const F = v._fx;
  if (state && state.projectiles && state.projectiles.length) {
    const pdt = projTimeStep(v, state);
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true; ctx.globalAlpha = 1;
    drawProjectileGlows(ctx, v, state, time, pdt);
    ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1;
    drawProjectileSprites(ctx, v, state, time);
  }
  const pfx = v.packFx;
  for (let i = 0; i < F.length; i++) {
    const f = F[i], k = f.age / f.dur;
    if (k < 0 || k > 1) continue;
    if (pfx && pfx.handles(f.kind, 'over')) { if (pfx.drawOver) pfx.drawOver(ctx, f, k, time); }
    else fxOverNormal(ctx, f, k, time);
  }
  let anyAdd = false;
  for (let i = 0; i < F.length; i++) { const f = F[i]; if (!(pfx && pfx.handles(f.kind, 'over')) && f.age >= 0 && f.age <= f.dur) { anyAdd = true; break; } }
  if (anyAdd || (state && state.player && (+state.player.shield > 0 || +state.player.parrySuccessT > 0))) {
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true; ctx.globalAlpha = 1;
    for (let i = 0; i < F.length; i++) {
      const f = F[i]; if (pfx && pfx.handles(f.kind, 'over')) continue;
      const k = f.age / f.dur;
      if (k >= 0 && k <= 1) fxAdd(ctx, f, k, time, false);
    }
    if (state) drawPlayerGlows(ctx, state, time);
    ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1;
  }
  if (state) drawPlayerCues(ctx, state, time);
  drawParticlesOver(ctx, v);
  ctx.restore();
}


function pushFx(v, kind, x, y, o) {
  const f = {
    kind, x, y, ax: 0, ay: 0, age: 0, dur: (o && o.dur !== undefined ? o.dur : FX_DUR[kind]) || 0.5,
    a: 0, b: 0, c: 0, aux: 0, seed: ((_fxSeq = (_fxSeq * 1664525 + 1013904223) >>> 0) % 9973),
  };
  if (o) for (const k in o) f[k] = o[k];
  const F = v._fx;
  if (F.length >= 96) F.shift();
  F.push(f);
  fxSupport(v, f);
  return f;
}

// =====================================================================================
// INSTANCE
// =====================================================================================
export function createVfx() {
  const CAP = 4200;
  const F32 = () => new Float32Array(CAP);
  const P = {
    x: F32(), y: F32(), vx: F32(), vy: F32(), life: F32(), max: F32(), drag: F32(), grav: F32(),
    size: F32(), size2: F32(), rot: F32(), vrot: F32(), da: F32(), da2: F32(),
    kind: new Uint8Array(CAP), col: new Uint8Array(CAP), layer: new Uint8Array(CAP),
  };
  const v = {
    _p: P, _pn: 0, _cap: CAP, q: 2, qs: 1, rnd: makeRng(0xC0FFEE), clock: 0,
    _fx: [], _zAcc: new Float32Array(32), _pAcc: new Float32Array(64), _lastPT: 0, _lastT: NaN,
    _ambReg: -1, _ambFade: 0,
  };
  v.reset = function () {
    v._pn = 0; v._fx.length = 0; v.clock = 0; v._lastPT = 0; v._lastT = NaN;
    v._zAcc.fill(0); v._pAcc.fill(0); v.rnd = makeRng(0xC0FFEE);
    v._ambReg = -1; v._ambFade = 0;
  };
  v.setQuality = function (q) {
    v.q = clamp(q | 0, 0, 2);
    v.qs = [0.45, 0.72, 1][v.q];
    v._cap = [1200, 2400, 4200][v.q];
    if (v._pn > v._cap) v._pn = v._cap;
  };
  v.update = function (dt) {
    if (!(dt > 0)) return;
    if (dt > 0.05) dt = 0.05;
    v.clock += dt;
    const F = v._fx;
    for (let i = F.length - 1; i >= 0; i--) {
      const f = F[i]; f.age += dt;
      if (f.age >= f.dur) { F[i] = F[F.length - 1]; F.pop(); }
    }
    updateParticles(v, dt);
  };
  v.burst = function (name, x, y, opts) { runBurst(v, name, x, y, opts || {}); };
  v.spawnFx = function (fx) {
    if (!fx) return;
    const kind = fx.kind | 0;
    if (kind < 1 || kind > 26) return;
    const x = +fx.x || 0, y = +fx.y || 0, t = Math.max(0, +fx.t || 0);
    const F = v._fx;
    if (t < 0.06) {
      // ignore an exact duplicate pushed in the same instant (host retry / double call)
      for (let i = F.length - 1; i >= 0; i--) {
        const f = F[i];
        if (f.kind === kind && f.age < 0.05 && Math.abs(f.x - x) < 1 && Math.abs(f.y - y) < 1) return;
      }
    }
    let dur = +fx.dur > 0 ? clamp(+fx.dur, 0.14, 4) : FX_DUR[kind];
    let cIn = fx.c === undefined || fx.c === null ? 0 : (fx.c | 0);
    // 9.0 telegraph grammar: player cleave uses vermilion-id slots — remap to
    // petal so crimson stays exclusively "dodge-only" danger.
    if ((kind === 1 || kind === 2) && cIn === 1) cIn = 0;
    const f = {
      kind, x, y, ax: +fx.ax || 0, ay: +fx.ay || 0, age: Math.min(t, dur * 0.7), dur,
      a: +fx.a || 0, b: +fx.b || 0, c: cIn, aux: +fx.aux || 0,
      seed: ((_fxSeq = (_fxSeq * 1664525 + 1013904223) >>> 0) % 9973),
    };
    if (F.length >= 96) F.shift();
    F.push(f);
    fxSupport(v, f);
  };
  v.ambient = function (ctx, regionId, time, dt) { drawAmbient(v, ctx, regionId, time, dt); };
  v.drawUnder = function (ctx, state) { drawUnderVfx(v, ctx, state); };
  v.drawOver = function (ctx, state) { drawOverVfx(v, ctx, state); };
  v.stats = function () { return { particles: v._pn, fx: v._fx.length, clock: v.clock, quality: v.q }; };
  v.setQuality(2);
  return v;
}

// internal helpers (exported only for the dev lab / QA harness)
export const __vfxInternals = {
  RAMPS, FX_DUR, pushFx: (v, kind, x, y, o) => pushFx(v, kind, x, y, o), fxSupport,
};
