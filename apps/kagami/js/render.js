// KAGAMI presentation: draws the baked backdrops, actors, VFX, HUD, dialogue,
// draft cards, menus, title and ending. Pure drawing; reads game state only.

import {
  W, H, PAL, clamp, lerp, TAU, drawText, textWidth, wrapLines, rng32,
} from './core.js';
import { getBackground, Pen, FLOOR } from './art.js';
import { getSprites } from './sprites.js';
import { SKILLS, ENEMIES, BOSSES, REGIONS, TOTAL_STAGES, ENDING, stageInfo } from './content.js';

let SP = null;
function sprites() { return SP || (SP = getSprites()); }

let kikuCache = null;
function kikuPortrait() {
  if (kikuCache) return kikuCache;
  const p = new Pen(64, 64);
  const cx = 32, cy = 34;
  // Moon-round frame
  p.ellipse(cx, cy, 29, 29, PAL.amber1);
  p.ellipse(cx, cy, 27, 27, PAL.amber2);
  p.ellipse(cx, cy, 25, 25, PAL.night2);
  p.ellipse(cx, cy - 2, 23, 22, PAL.night3);
  // Ears
  p.poly([[17, 24], [15, 6], [29, 20]], PAL.paper);
  p.poly([[47, 24], [49, 6], [35, 20]], PAL.paper);
  p.poly([[19, 21], [18, 10], [26, 20]], PAL.petal2);
  p.poly([[45, 21], [46, 10], [38, 20]], PAL.petal2);
  // Head + muzzle
  p.ellipse(cx, cy + 1, 18, 15, PAL.paper);
  p.ellipse(cx + 7, cy + 3, 12, 13, PAL.steel4);
  p.ellipse(cx, cy + 10, 9, 6, PAL.steel4);
  // Jade eyes, sly lids
  p.poly([[17, 32], [28, 34], [24, 39], [16, 36]], PAL.fox3);
  p.poly([[47, 32], [36, 34], [40, 39], [48, 36]], PAL.fox3);
  p.rect(21, 35, 3, 4, PAL.ink1);
  p.rect(40, 35, 3, 4, PAL.ink1);
  p.px(22, 35, PAL.fox4); p.px(41, 35, PAL.fox4);
  p.line(15, 30, 28, 33, 2, PAL.ink1);
  p.line(49, 30, 36, 33, 2, PAL.ink1);
  // Nose + mouth
  p.ellipse(cx, cy + 8, 3, 2.4, PAL.ink1);
  p.line(cx, cy + 10, cx - 4, cy + 13, 1.4, PAL.ink1);
  p.line(cx, cy + 10, cx + 4, cy + 13, 1.4, PAL.ink1);
  // Vermilion shrine markings
  p.poly([[cx - 2, cy - 15], [cx + 2, cy - 15], [cx, cy - 6]], PAL.verm3);
  p.line(cx - 12, cy + 2, cx - 6, cy + 5, 2, PAL.verm3);
  p.line(cx + 12, cy + 2, cx + 6, cy + 5, 2, PAL.verm3);
  kikuCache = p.canvas;
  return kikuCache;
}

// ---------------------------------------------------------------------------
// Small drawing utilities
// ---------------------------------------------------------------------------

function panel(ctx, x, y, w, h, opts = {}) {
  const { fill = 'rgba(11,19,34,0.94)', border = PAL.amber2, inner = PAL.steel0, accent = PAL.amber3 } = opts;
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = border;
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
  ctx.fillStyle = inner;
  ctx.fillRect(x + 2, y + 2, w - 4, 1); ctx.fillRect(x + 2, y + h - 3, w - 4, 1);
  ctx.fillStyle = accent;
  ctx.fillRect(x + 2, y + 2, 3, 3); ctx.fillRect(x + w - 5, y + 2, 3, 3);
  ctx.fillRect(x + 2, y + h - 5, 3, 3); ctx.fillRect(x + w - 5, y + h - 5, 3, 3);
}

function drawSprite(ctx, spr, x, y, opts = {}) {
  if (!spr) return;
  const { flip = false, alpha = 1, scale = 1, tint = null, tintAlpha = 0 } = opts;
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(flip ? -scale : scale, scale);
  ctx.drawImage(spr.canvas, -spr.ax, -spr.ay);
  if (tint && tintAlpha > 0) {
    ctx.globalAlpha = Math.max(0, Math.min(1, tintAlpha));
    ctx.drawImage(tint, -spr.ax, -spr.ay);
  }
  ctx.restore();
}

function drawShadow(ctx, x, y, rx, ry, alpha = 0.4) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = PAL.ink0;
  ctx.beginPath();
  ctx.ellipse(Math.round(x), Math.round(y), rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function pixelRing(ctx, cx, cy, rx, ry, color, size = 2, alpha = 1, dashed = 0, phase = 0) {
  if (rx <= 0) return;
  const steps = Math.max(14, Math.ceil((rx + ry) * 0.85));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const h = size / 2;
  for (let i = 0; i < steps; i++) {
    if (dashed && (i + phase) % dashed === 0) continue;
    const a = (i / steps) * TAU;
    ctx.fillRect(Math.round(cx + Math.cos(a) * rx - h), Math.round(cy + Math.sin(a) * ry - h), size, size);
  }
  ctx.restore();
}

function pixelArc(ctx, cx, cy, r0, r1, a0, a1, color, size = 2, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const span = a1 - a0;
  const steps = Math.max(8, Math.ceil((Math.abs(span) * ((r0 + r1) / 2)) / 2.2));
  const h = size / 2;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + span * (i / steps);
    for (let r = r0; r <= r1; r += 2.2) {
      ctx.fillRect(Math.round(cx + Math.cos(a) * r - h), Math.round(cy + Math.sin(a) * r - h), size, size);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Ambient life over the painted courts
// ---------------------------------------------------------------------------

const AMBIENT = {
  shrine: { count: 26, kind: 'petals', cols: [PAL.petal3, PAL.petal4, PAL.petal2] },
  bamboo: { count: 20, kind: 'leaves', cols: [PAL.fox3, PAL.fox2, PAL.moss2, PAL.fox4] },
  sanctum: { count: 28, kind: 'motes', cols: [PAL.steel3, PAL.petal3, PAL.amber3, PAL.fox3] },
};
const ambSeed = {};
function ambients(regionId) {
  if (ambSeed[regionId]) return ambSeed[regionId];
  const def = AMBIENT[regionId] || AMBIENT.shrine;
  const r = rng32(900 + regionId.length * 31);
  const list = [];
  for (let i = 0; i < def.count; i++) {
    list.push({ x: r() * W, y: r() * H, vy: 10 + r() * 26, vx: -10 - r() * 16, ph: r() * TAU, sp: 0.6 + r() * 1.2, col: def.cols[i % def.cols.length], s: 2 + (i % 2) });
  }
  ambSeed[regionId] = { list, kind: def.kind };
  return ambSeed[regionId];
}

function drawAmbient(ctx, regionId, time) {
  const { list, kind } = ambients(regionId);
  for (const p of list) {
    let y, x;
    if (kind === 'motes') {
      x = p.x + Math.sin(time * 0.5 + p.ph) * 18;
      y = p.y + Math.cos(time * 0.4 + p.ph) * 10;
    } else {
      x = ((p.x + p.vx * time + Math.sin(time * p.sp + p.ph) * 22) % (W + 30) + (W + 30)) % (W + 30) - 15;
      y = ((p.y + p.vy * time) % (H + 20) + (H + 20)) % (H + 20) - 10;
    }
    const blink = kind === 'motes' ? (Math.sin(time * 2.2 + p.ph) > -0.3 ? 1 : 0) : 1;
    if (!blink) continue;
    ctx.fillStyle = p.col;
    if (kind === 'leaves') {
      ctx.fillRect(Math.round(x), Math.round(y), 3, 1);
      ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
    } else if (kind === 'petals') {
      ctx.fillRect(Math.round(x), Math.round(y), p.s, 1);
      if (Math.sin(time * 3 + p.ph) > 0.2) ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
    } else {
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Floor markers, zones, rings, projectiles, slashes, particles
// ---------------------------------------------------------------------------

const TELE_STYLE = {
  danger: { r: 232, g: 74, b: 60, c: PAL.verm3 },
  gold: { r: 246, g: 196, b: 83, c: PAL.amber3 },
  ink: { r: 127, g: 224, b: 184, c: PAL.fox3 },
  petal: { r: 245, g: 176, b: 195, c: PAL.petal3 },
  mirror: { r: 233, g: 245, b: 252, c: PAL.steel4 },
};

function telegraphColor(style) { return TELE_STYLE[style] || TELE_STYLE.danger; }

function drawTelegraphs(ctx, game) {
  for (const t of game.telegraphs) {
    const st = telegraphColor(t.style);
    const k = clamp(t.t / t.dur, 0, 1);
    const urgent = k > 0.72 && Math.floor(game.clock * 24) % 2 === 0;
    const alpha = urgent ? 0.34 : 0.2;
    const fill = `rgba(${st.r},${st.g},${st.b},${alpha})`;
    const edge = `rgba(${st.r},${st.g},${st.b},${0.75 + 0.2 * Math.sin(game.clock * 14)})`;
    ctx.save();
    if (t.shape === 'circle') {
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.ellipse(t.x, t.y, t.r, t.r, 0, 0, TAU); ctx.fill();
      pixelRing(ctx, t.x, t.y, t.r, t.r, st.c, 2, 0.9, 3, Math.floor(game.clock * 10) % 3);
      pixelRing(ctx, t.x, t.y, Math.max(2, t.r * (1 - k)), Math.max(2, t.r * (1 - k)), st.c, 2, 0.35);
    } else if (t.shape === 'line') {
      const ang = Math.atan2(t.ay, t.ax);
      const hw = (t.width || 30) / 2;
      ctx.translate(t.x, t.y);
      ctx.rotate(ang);
      ctx.fillStyle = fill;
      ctx.fillRect(0, -hw, t.len, hw * 2);
      // Progress fill creeping down the lane.
      ctx.fillStyle = `rgba(${st.r},${st.g},${st.b},${0.2 + 0.2 * k})`;
      ctx.fillRect(0, -hw, t.len * k, hw * 2);
      ctx.fillStyle = edge;
      ctx.fillRect(0, -hw, t.len, 1);
      ctx.fillRect(0, hw - 1, t.len, 1);
      // Chevrons at the end.
      for (const s of [-1, 1]) {
        ctx.fillRect(t.len - 8, -hw + 2, 6, 2);
        if (s > 0) ctx.fillRect(t.len - 8, hw - 4, 6, 2);
      }
    } else if (t.shape === 'arc') {
      const base = Math.atan2(t.ay, t.ax);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.arc(t.x, t.y, t.range, base - t.arc / 2, base + t.arc / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.range, base - t.arc / 2, base + t.arc / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x + Math.cos(base - t.arc / 2) * t.range, t.y + Math.sin(base - t.arc / 2) * t.range);
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x + Math.cos(base + t.arc / 2) * t.range, t.y + Math.sin(base + t.arc / 2) * t.range);
      ctx.globalAlpha = 0.5;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawZones(ctx, game) {
  for (const z of game.zones) {
    if (z.kind === 'foxfire') {
      const fade = clamp((z.dur - z.t) / 0.5, 0, 1);
      const pulse = 0.7 + 0.3 * Math.sin(game.clock * 12 + z.x);
      ctx.save();
      ctx.globalAlpha = 0.32 * fade;
      ctx.fillStyle = PAL.fox2;
      ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.62, 0, 0, TAU); ctx.fill();
      ctx.restore();
      pixelRing(ctx, z.x, z.y, z.r, z.r * 0.62, PAL.fox3, 2, 0.75 * fade * pulse, 4, Math.floor(game.clock * 12) % 4);
      pixelRing(ctx, z.x, z.y, z.r * 0.55, z.r * 0.34, PAL.fox4, 2, 0.6 * fade, 3, Math.floor(game.clock * 16) % 3);
    } else if (z.kind === 'inkpool') {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = PAL.ink0;
      ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.55, 0, 0, TAU); ctx.fill();
      ctx.restore();
      pixelRing(ctx, z.x, z.y, z.r * 0.9, z.r * 0.5, PAL.fox2, 2, 0.7 + 0.2 * Math.sin(game.clock * 6), 5, Math.floor(game.clock * 8) % 5);
    } else if (z.kind === 'bell') {
      const pulse = 1 - clamp(z.t / (z.dur || 0.34), 0, 1);
      pixelRing(ctx, z.x, z.y, z.r, z.r * 0.62, PAL.amber3, 2, 0.5 + pulse * 0.5, 3, 0);
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = PAL.amber4;
      ctx.fillRect(Math.round(z.x) - 2, Math.round(z.y) - 26, 4, 10);
      ctx.fillRect(Math.round(z.x) - 5, Math.round(z.y) - 22, 10, 3);
      ctx.restore();
    }
  }
}

function drawRings(ctx, game) {
  if (game.ringsV) {
    for (const f of game.ringsV) {
      const k = clamp(f.t / f.dur, 0, 1);
      const r = lerp(f.r0, f.r1, 1 - Math.pow(1 - k, 2));
      pixelRing(ctx, f.x, f.y - 12, r, r * (f.squash || 0.62), f.color, f.thick || 2, Math.max(0, 1 - k), 0);
    }
  }
  for (const r of game.rings) {
    if (r.t < 0) continue;
    const k = clamp(r.t / r.dur, 0, 1);
    pixelRing(ctx, r.x, r.y - 8, r.r, r.r * 0.62, r.color, 3, 0.85 * (1 - k * 0.5), 0);
    pixelRing(ctx, r.x, r.y - 8, r.r + 5, (r.r + 5) * 0.62, r.color, 2, 0.35 * (1 - k), 0);
  }
}

function drawProjectiles(ctx, game) {
  ctx.save();
  for (const pr of game.projectiles) {
    const x = Math.round(pr.x), y = Math.round(pr.y - 8);
    const ang = Math.atan2(pr.vy, pr.vx);
    const teamCol = pr.team === 'player' ? PAL.steel4 : PAL.verm3;
    if (pr.kind === 'ember') {
      ctx.fillStyle = 'rgba(184,42,49,0.35)'; ctx.fillRect(x - 9, y - 5, 18, 10);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x - 7, y - 5, 14, 10);
      ctx.fillStyle = PAL.amber2; ctx.fillRect(x - 4, y - 3, 8, 6);
      ctx.fillStyle = PAL.amber4; ctx.fillRect(x - 1, y - 2, 3, 3);
      ctx.fillStyle = PAL.paper; ctx.fillRect(x - 1, y - 3, 2, 1);
    } else if (pr.kind === 'ink') {
      ctx.fillStyle = 'rgba(13,22,38,0.7)'; ctx.fillRect(x - 7, y - 6, 14, 12);
      ctx.fillStyle = PAL.steel1; ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.fillStyle = PAL.fox3; ctx.fillRect(x - 2, y - 3, 4, 2);
    } else if (pr.kind === 'wave' || pr.kind === 'tide') {
      const col = pr.team === 'player' ? PAL.fox3 : PAL.steel1;
      const col2 = pr.team === 'player' ? PAL.steel4 : PAL.fox2;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = col; ctx.fillRect(-16, -12, 12, 24); ctx.fillRect(-6, -8, 12, 16);
      ctx.fillStyle = col2; ctx.fillRect(-12, -8, 4, 16); ctx.fillRect(-20, -4, 6, 8);
      ctx.fillStyle = PAL.fox4; ctx.fillRect(-14, -3, 3, 6);
      ctx.restore();
    } else if (pr.kind === 'feather') {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = PAL.steel3; ctx.fillRect(-8, -3, 16, 6);
      ctx.fillStyle = PAL.paper; ctx.fillRect(-5, -2, 11, 2);
      ctx.fillStyle = PAL.ink1; ctx.fillRect(-9, -2, 4, 4);
      ctx.restore();
    } else if (pr.kind === 'blade') {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = pr.color || PAL.petal3; ctx.fillRect(-10, -6, 16, 12);
      ctx.fillStyle = PAL.paper; ctx.fillRect(-6, -3, 14, 5);
      ctx.fillStyle = PAL.steel4; ctx.fillRect(4, -1, 8, 2);
      ctx.restore();
    } else {
      ctx.fillStyle = teamCol; ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.fillStyle = PAL.paper; ctx.fillRect(x - 2, y - 2, 4, 4);
    }
  }
  ctx.restore();
}

function drawSlashes(ctx, game) {
  for (const s of game.slashes) {
    const k = clamp(s.t / s.dur, 0, 1);
    const alpha = 1 - k * k;
    if (s.kind === 'line') {
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1, s.thick + 2) * (1 - k * 0.5);
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      ctx.strokeStyle = s.c2 || PAL.paper;
      ctx.lineWidth = Math.max(1, s.thick * 0.7) * (1 - k * 0.5);
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      ctx.restore();
      continue;
    }
    const cx = s.x, cy = s.y - 24;
    const base = Math.atan2(s.ay, s.ax);
    const full = s.arc >= TAU - 0.01;
    const a0 = full ? 0 : base - s.arc / 2;
    const span = full ? TAU : s.arc;
    const steps = full ? 46 : Math.max(12, Math.ceil(span * 22));
    const radius = s.range * (0.86 + 0.1 * Math.min(1, k * 2.5));
    const thick = Math.max(1.4, s.thick * (1 - k * 0.7));
    ctx.save();
    ctx.globalAlpha = alpha * 0.9;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const taper = full ? 1 : Math.sin(Math.PI * u);
      const a = a0 + span * u;
      const ca = Math.cos(a), sa = Math.sin(a);
      const or = radius + (full ? 0 : 6 * taper);
      const rr1 = or;
      const rr2 = or - thick * 2.1;
      const rr3 = or - thick * 3.3;
      const sz = Math.max(1, Math.round(thick * (0.5 + taper)));
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(cx + ca * rr1) - (sz >> 1), Math.round(cy + sa * rr1 * 0.9) - (sz >> 1), sz, sz);
      if (taper > 0.35) {
        ctx.fillStyle = s.c2 || PAL.paper;
        ctx.fillRect(Math.round(cx + ca * rr2) - 1, Math.round(cy + sa * rr2 * 0.9) - 1, 2, 2);
        if (taper > 0.8) {
          ctx.fillStyle = PAL.paper;
          ctx.fillRect(Math.round(cx + ca * rr3), Math.round(cy + sa * rr3 * 0.9), 1, 1);
        }
      }
    }
    ctx.restore();
  }
}

function drawParticles(ctx, game) {
  ctx.save();
  for (const q of game.particles) {
    const k = q.t / q.dur;
    const x = Math.round(q.x + 0), y = Math.round(q.y - q.z);
    const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    ctx.globalAlpha = clamp(fade, 0, 1);
    if (q.kind === 'spark') {
      ctx.fillStyle = q.col;
      ctx.fillRect(x, y, q.size, Math.max(1, q.size - 1));
      ctx.fillStyle = q.col2 || PAL.paper;
      ctx.fillRect(x, y, 1, 1);
    } else if (q.kind === 'petal') {
      ctx.fillStyle = q.col;
      const flip = Math.sin(q.rot) > 0;
      ctx.fillRect(x - (q.size >> 1), y - 1, flip ? q.size : q.size - 1, flip ? q.size - 1 : q.size);
      if (q.size > 1) ctx.fillRect(x, y - 1, 1, 1);
    } else if (q.kind === 'ink') {
      ctx.fillStyle = q.col;
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.fillStyle = PAL.fox2; ctx.fillRect(x - 1, y - 2, 1, 1);
    } else if (q.kind === 'dust') {
      const r = (0.5 + k) * q.size * 2.4;
      ctx.fillStyle = q.col;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + q.ph;
        ctx.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r * 0.5), 2, 2);
      }
    } else if (q.kind === 'puff') {
      const r = (0.4 + k) * q.size;
      ctx.fillStyle = q.col;
      ctx.fillRect(Math.round(x - r), Math.round(y - 2), Math.round(r * 2), 3);
      ctx.fillRect(Math.round(x - r * 0.5), Math.round(y - 3), Math.round(r), 2);
    } else {
      ctx.fillStyle = q.col;
      ctx.fillRect(x, y, q.size, q.size);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Actors
// ---------------------------------------------------------------------------

function actorSortKey(o) { return o.y; }

function drawEnemy(ctx, e, game, time) {
  const spr = sprites().spr;
  const def = e.def;
  if (e.dead && e.deathT > 0.55) return;
  let name = def.spr;
  if (e.kind === 'kasa' && e.shieldDown > 0) name = 'kasa_open';
  if (e.kind === 'chochin' && (e.state === 'windup' || e.state === 'strike')) name = 'chochin_open';
  const s = spr[name] || spr[def.spr];
  const flip = (e.face || 1) < 0;
  const bob = e.state === 'chase' ? Math.round(Math.sin(time * 6 + e.x * 0.05) * 1.2) : 0;
  const flyY = e.kind === 'koi' ? -10 + Math.sin(time * 3 + e.x * 0.04) * 3 : (e.kind === 'chochin' ? -4 + Math.sin(time * 5 + e.y) * 2 : 0);
  const drawY = e.y + (e.z ? -e.z : 0);
  if (e.state === 'rise') {
    // Rising out of an ink blot: clip below the ground line.
    ctx.save();
    ctx.beginPath(); ctx.rect(e.x - 64, 0, 128, Math.max(0, e.y)); ctx.clip();
    drawSprite(ctx, s, e.x, e.y + (e.rise / Math.max(0.01, e.riseMax)) * 34, { flip });
    ctx.restore();
    pixelRing(ctx, e.x, e.y, 16 + 12 * (1 - e.rise / Math.max(0.01, e.riseMax)), (16 + 12 * (1 - e.rise / Math.max(0.01, e.riseMax))) * 0.5, e.kind === 'koi' || e.kind === 'chochin' ? PAL.amber3 : PAL.steel2, 2, 0.6, 3, 0);
    drawShadow(ctx, e.x, e.y, e.r * 1.1, e.r * 0.45, 0.25);
    return;
  }
  if (!e.dead) drawShadow(ctx, e.x, drawY + 2, def.shadow || e.r, (def.shadow || e.r) * 0.4, 0.38);

  if (e.state === 'windup') {
    // Rising pulse: the tell is readable before the blow.
    const k = clamp(e.t / def.atk.windup, 0, 1);
    pixelRing(ctx, e.x, drawY, e.r + 10 + k * 8, (e.r + 10 + k * 8) * 0.45, PAL.amber3, 2, 0.45 + 0.35 * Math.sin(time * 26), 0);
  }
  let alpha = 1;
  let scale = 1;
  let yOff = flyY + bob;
  if (e.dead) {
    const k = clamp(e.deathT / 0.55, 0, 1);
    alpha = 1 - k * k;
    scale = 1 + 0.25 * k;
    yOff -= k * 14;
  }
  const stagOff = e.state === 'stagger' && !e.dead ? Math.sin(time * 40) * 1.5 : 0;
  const tint = e.hitFlash > 0 ? s.warm : e.slowT > 0 || e.markT > 0 ? s.jade : null;
  const tintA = e.hitFlash > 0 ? Math.min(0.62, e.hitFlash * 8) : Math.max(e.slowT > 0 ? 0.22 : 0, e.markT > 0 ? 0.16 : 0);
  // Squash/stretch from the knockback gives weight without a spritesheet frame.
  const kBounce = e.z > 0 ? 1 + Math.min(0.12, e.z * 0.003) : 1;
  drawSprite(ctx, s, e.x + stagOff, drawY + yOff, { flip, alpha, scale: scale * kBounce, tint, tintAlpha: tintA });
  if (e.state === 'stagger' && !e.dead) {
    // Stagger stars circle above the head.
    for (let i = 0; i < 3; i++) {
      const a = time * 5 + (i / 3) * TAU;
      ctx.fillStyle = PAL.amber4;
      ctx.fillRect(Math.round(e.x + Math.cos(a) * 16), Math.round(drawY - 58 + Math.sin(a) * 4), 2, 2);
    }
  }
  if (e.markT > 0 && !e.dead) {
    ctx.fillStyle = PAL.amber3;
    const mx = Math.round(e.x), my = Math.round(drawY - 66 - (def.fly || 0));
    ctx.fillRect(mx, my, 2, 2); ctx.fillRect(mx - 2, my + 2, 6, 1); ctx.fillRect(mx - 1, my + 3, 4, 1); ctx.fillRect(mx, my + 4, 2, 1);
  }
}

function playerSpriteName(p) {
  const form = p.form === 'ink' ? 'ink' : 'sakura';
  if (p.dead) return `hina_${form}_hurt`;
  switch (p.state) {
    case 'attack': return `hina_${form}_attack`;
    case 'cast': return `hina_${form}_cast`;
    case 'hurt': return `hina_${form}_hurt`;
    case 'dash': return `hina_${form}_run`;
    case 'parry': return `hina_${form}_cast`;
    default: return p.moving ? `hina_${form}_run` : `hina_${form}_idle`;
  }
}

function drawPlayer(ctx, p, game, time) {
  if (!p) return;
  const spr = sprites().spr;
  if (p.dead) {
    drawShadow(ctx, p.x, p.y, 16, 6, 0.3 * Math.max(0, 1 - p.deadT));
    return;
  }
  drawShadow(ctx, p.x, p.y + 1, 16, 6, 0.42);
  const name = playerSpriteName(p);
  const s = spr[name] || spr.hina_sakura_idle;
  const flip = p.face < 0;
  let yOff = 0;
  if (p.state === 'idle') yOff = Math.round(Math.sin(time * 3) * 1);
  else if (p.moving) yOff = -Math.round(Math.abs(Math.sin(p.runT * 15)) * 2);
  if (p.state === 'charge') yOff = 1 + Math.round(p.chargeT * 3);
  if (p.state === 'parry') yOff = p.parryT < 0.17 ? 0 : 1;

  const iFrameBlink = p.inv > 0 && p.state !== 'dash' && p.state !== 'flip' && p.state !== 'hurt' && !game.settings.reduced && Math.floor(time * 30) % 2 === 0;
  const alpha = iFrameBlink ? 0.55 : 1;
  const tint = p.hitFlash > 0 ? s.warm : null;
  drawSprite(ctx, s, p.x, p.y + yOff, { flip, alpha, tint, tintAlpha: p.hitFlash > 0 ? Math.min(0.6, p.hitFlash * 8) : 0 });

  // Bloom aura: petals orbit and a faint pink silhouette rim.
  if (p.bloomT > 0) {
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const a = time * 3.2 + (i / 6) * TAU;
      ctx.fillStyle = i % 2 ? PAL.petal3 : PAL.petal4;
      ctx.fillRect(Math.round(p.x + Math.cos(a) * (26 + (i % 2) * 6)), Math.round(p.y - 30 + Math.sin(a) * 14), 2, 2);
    }
    ctx.restore();
  }
  // Sakura Guard shield: orbiting petal pixels.
  if (p.shield > 0) {
    for (let i = 0; i < 3; i++) {
      const a = time * 2.2 + (i / 3) * TAU;
      const sx = Math.round(p.x + Math.cos(a) * 34), sy = Math.round(p.y - 30 + Math.sin(a) * 20);
      ctx.fillStyle = PAL.petal3; ctx.fillRect(sx - 2, sy - 2, 4, 4);
      ctx.fillStyle = PAL.petal4; ctx.fillRect(sx - 1, sy - 2, 2, 2);
    }
  }
  // Parry stance: a bright crescent in front of the keeper during the window.
  if (p.state === 'parry') {
    const inWindow = p.parryT >= 0.03 && p.parryT <= 0.17;
    const a0 = Math.atan2(p.aimY, p.aimX);
    if (inWindow) {
      pixelArc(ctx, p.x, p.y - 26, 34, 42, a0 - 1.15, a0 + 1.15, p.parrySuccessT > 0 ? PAL.amber4 : PAL.steel4, 3, 0.95);
      pixelArc(ctx, p.x, p.y - 26, 44, 47, a0 - 0.75, a0 + 0.75, PAL.paper, 2, 0.75);
    } else if (p.parryT > 0.17) {
      pixelArc(ctx, p.x, p.y - 26, 34, 37, a0 - 1.0, a0 + 1.0, PAL.steel2, 2, 0.35 * (1 - (p.parryT - 0.17) / 0.13));
    }
  }
  if (p.state === 'flip') {
    const k = clamp(p.flipT / 0.24, 0, 1);
    pixelRing(ctx, p.x, p.y - 28, 24 + k * 34, (24 + k * 34) * 0.75, p.form === 'ink' ? PAL.fox3 : PAL.petal3, 2, 1 - k, 0);
  }
  if (p.state === 'charge' && p.chargeT > 0.14) {
    const k = clamp(p.chargeT / 0.44, 0, 1);
    pixelRing(ctx, p.x, p.y - 28, 20 + k * 16, (20 + k * 16) * 0.5, k >= 1 ? PAL.amber4 : PAL.steel3, 2, 0.45 + 0.45 * k, 3, Math.floor(time * 12) % 3);
  }
  // Foot dust while running.
  if (p.moving && p.state === 'idle') {
    const ph = Math.sin(p.runT * 15);
    if (ph > 0.92) {
      ctx.fillStyle = 'rgba(123,163,191,0.4)';
      ctx.fillRect(Math.round(p.x - 6), Math.round(p.y - 1), 3, 1);
      ctx.fillRect(Math.round(p.x + 4), Math.round(p.y - 2), 2, 1);
    }
  }
}

function drawBoss(ctx, b, game, time) {
  if (!b) return;
  const spr = sprites().spr;
  const def = b.def;
  const rage = b.phase === 1;
  if (b.bossId === 'ink_crane') {
    drawShadow(ctx, b.x, b.y + 2, def.shadow, def.shadow * 0.36, b.dead ? 0.2 : 0.32);
    const name = rage ? def.rage : def.spr;
    const s = spr[name];
    const bob = Math.round(Math.sin(time * 2.6) * 3);
    const fly = b.dead ? lerp(-16, 8, clamp(b.deathT / 0.8, 0, 1)) : (-16 + bob);
    const alpha = b.dead ? clamp(1 - b.deathT / 1.6, 0, 1) : 1;
    const warm = spr.ink_crane_rage.warm;
    drawSprite(ctx, s, b.x, b.y + fly, { flip: b.face < 0, alpha, tint: b.hitFlash > 0 ? warm : null, tintAlpha: b.hitFlash > 0 ? Math.min(0.62, b.hitFlash * 8) : 0 });
    return;
  }
  if (b.bossId === 'mirror_thief') {
    if (!b.dead) drawShadow(ctx, b.x, b.y + 1, def.shadow, def.shadow * 0.4, 0.4);
    const attacking = b.dashT > 0 || (b.busy > 0 && b.stance <= 0 && b.state !== 'transition');
    const name = attacking ? 'thief_attack' : 'thief_idle';
    const s = spr[name];
    const bob = b.dead ? 0 : Math.round(Math.sin(time * 3.2) * 1);
    const alpha = b.dead ? clamp(1 - b.deathT / 1.6, 0, 1) : 1;
    const blink = b.invuln > 0 && !b.dead && !game.settings.reduced && Math.floor(time * 24) % 2 === 0;
    drawSprite(ctx, s, b.x, b.y + bob, {
      flip: b.face < 0, scale: 1.12, alpha: blink ? 0.6 : alpha,
      tint: b.hitFlash > 0 ? s.warm : rage ? s.pink : null,
      tintAlpha: b.hitFlash > 0 ? Math.min(0.62, b.hitFlash * 8) : rage ? 0.18 : 0,
    });
    if (b.stance > 0) {
      // Mirror stance: a bright reflecting ring, the tell not to swing.
      const k = clamp(b.stance / 0.85, 0, 1);
      pixelRing(ctx, b.x, b.y - 34, 30, 34, PAL.steel4, 2, 0.55 + 0.35 * Math.sin(time * 22), 0);
      pixelRing(ctx, b.x, b.y - 34, 38, 42, PAL.petal3, 2, 0.25 + 0.25 * k, 4, Math.floor(time * 14) % 4);
      for (let i = 0; i < 3; i++) {
        const a = time * 2 + (i / 3) * TAU;
        ctx.fillStyle = PAL.steel4;
        ctx.fillRect(Math.round(b.x + Math.cos(a) * 34), Math.round(b.y - 62 + Math.sin(a) * 8), 2, 2);
      }
    }
    if (rage && !b.dead) {
      for (let i = 0; i < 1; i++) {
        ctx.fillStyle = PAL.petal3;
        ctx.fillRect(Math.round(b.x - 26 + Math.sin(time * 6) * 8), Math.round(b.y - 30 + Math.cos(time * 5) * 10), 2, 2);
      }
    }
    return;
  }
  // Bell Widow
  if (!b.dead) drawShadow(ctx, b.x, b.y + 2, def.shadow, def.shadow * 0.38, 0.42);
  const s = spr[rage ? def.rage : def.spr];
  const bob = b.dead ? 0 : Math.round(Math.sin(time * 2.4) * 1.5);
  const alpha = b.dead ? clamp(1 - b.deathT / 1.6, 0, 1) : 1;
  const transitionFlash = b.state === 'transition' && Math.floor(time * 26) % 2 === 0;
  const tint = b.hitFlash > 0 ? s.warm : transitionFlash ? s.gold : b.stunT > 0 ? s.gold : rage ? s.warm : null;
  const tintAlpha = b.hitFlash > 0 ? Math.min(0.62, b.hitFlash * 8) : transitionFlash ? 0.5 : b.stunT > 0 ? 0.22 : rage ? 0.12 : 0;
  drawSprite(ctx, s, b.x, b.y + bob, { flip: b.face < 0, alpha, tint, tintAlpha });
  if (b.dead) return;
  if (b.stunT > 0) {
    for (let i = 0; i < 3; i++) {
      const a = time * 6 + (i / 3) * TAU;
      ctx.fillStyle = PAL.amber4;
      ctx.fillRect(Math.round(b.x + Math.cos(a) * 26), Math.round(b.y - 112 + Math.sin(a) * 6), 3, 3);
    }
  }
  if (b.state === 'transition') {
    const k = clamp(b.t / 1.35, 0, 1);
    pixelRing(ctx, b.x, b.y - 40, 40 + k * 120, (40 + k * 120) * 0.62, rage ? PAL.verm3 : PAL.amber3, 4, 1 - k, 0);
  }
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------

function drawPetalIcon(ctx, x, y, col, col2, empty = false) {
  const rows = [
    '..11..',
    '.1221.',
    '112211',
    '122221',
    '.1221.',
    '..11..',
  ];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < 6; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      ctx.fillStyle = empty ? col : (ch === '1' ? col2 : col);
      ctx.fillRect(x + c * 2, y + r * 2, 2, 2);
    }
  }
}

function drawHud(ctx, game) {
  const p = game.player;
  if (!p) return;
  // Petals
  for (let i = 0; i < p.maxHp; i++) {
    const filled = i < p.hp;
    drawPetalIcon(ctx, 14 + i * 15, 12, filled ? PAL.petal3 : PAL.night3, filled ? PAL.petal2 : PAL.night2, !filled);
    if (filled) {
      ctx.fillStyle = PAL.petal4;
      ctx.fillRect(18 + i * 15, 16, 2, 2);
    }
  }
  // Bloom gauge
  const bw = 110, bh = 5, bx = 14, by = 30;
  ctx.fillStyle = 'rgba(8,13,26,0.75)';
  ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
  ctx.fillStyle = PAL.night3;
  ctx.fillRect(bx, by, bw, bh);
  const frac = p.bloomT > 0 ? clamp(p.bloomT / 6, 0, 1) : clamp(p.bloom / 100, 0, 1);
  if (frac > 0) {
    ctx.fillStyle = p.bloomT > 0 ? PAL.amber3 : (p.bloom >= 100 ? PAL.petal4 : PAL.fox3);
    ctx.fillRect(bx, by, Math.round(bw * frac), bh);
    ctx.fillStyle = PAL.paper;
    ctx.fillRect(bx, by, Math.round(bw * frac), 1);
  }
  if (p.bloom >= 100 && p.bloomT <= 0) {
    const a = 0.65 + 0.35 * Math.sin(game.clock * 8);
    drawText(ctx, 'R  BLOOM', bx + bw + 10, by - 2, { size: 1, color: PAL.petal4, shadow: PAL.ink0, alpha: a });
  } else if (p.bloomT > 0) {
    drawText(ctx, 'BLOOM', bx + bw + 10, by - 2, { size: 1, color: PAL.petal4, shadow: PAL.ink0 });
  }

  // Skills bottom-right
  const slots = game.progress.skills;
  for (let i = 0; i < slots.length; i++) {
    const id = slots[i];
    const def = SKILLS[id];
    const icon = sprites().icons[id];
    if (!def || !icon) continue;
    const x = 640 - 16 - (slots.length - i) * 38, y = 314;
    ctx.fillStyle = 'rgba(8,13,26,0.8)';
    ctx.fillRect(x - 2, y - 2, 32, 32);
    ctx.drawImage(icon.small, x, y);
    const lvl = game.progress.lv[id] || 1;
    if (lvl > 1) {
      drawText(ctx, lvl === 2 ? 'II' : 'III', x + 26, y + 25, { size: 1, color: PAL.amber3, shadow: PAL.ink0, align: 'right' });
    }
    const maxCd = def.cd * (1 - 0.12 * (lvl - 1));
    const cd = p.cds[id] || 0;
    if (cd > 0) {
      const k = clamp(cd / maxCd, 0, 1);
      ctx.fillStyle = 'rgba(7,10,20,0.74)';
      ctx.fillRect(x, y, 28, Math.round(28 * k));
      drawText(ctx, String(Math.ceil(cd)), x + 14, y + 10, { size: 1, color: PAL.paper, shadow: PAL.ink0, align: 'center' });
    }
    // keycap
    ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 3, y - 5, 11, 10);
    ctx.fillStyle = PAL.night3; ctx.fillRect(x - 2, y - 4, 9, 8);
    drawText(ctx, String(i + 1), x + 2, y - 3, { size: 1, color: PAL.amber3, align: 'center' });
  }

  // Boss bar
  const b = game.boss;
  if (b && (!b.dead || b.deathT < 1.2) && !(game.stageIntro > 0.55 && game.kind === 'boss')) {
    const w = 260, x = (W - w) / 2, y = 16;
    drawText(ctx, b.def.name, W / 2, y - 2, { size: 1, color: PAL.paper, shadow: PAL.ink0, align: 'center' });
    ctx.fillStyle = 'rgba(8,13,26,0.82)'; ctx.fillRect(x - 2, y + 11, w + 4, 10);
    ctx.fillStyle = PAL.night3; ctx.fillRect(x, y + 13, w, 6);
    const ratio = clamp(b.hp / b.maxHp, 0, 1);
    ctx.fillStyle = b.phase === 1 ? PAL.verm4 : PAL.verm3;
    ctx.fillRect(x, y + 13, Math.round(w * ratio), 6);
    ctx.fillStyle = b.phase === 1 ? PAL.amber4 : PAL.verm4;
    ctx.fillRect(x, y + 13, Math.round(w * ratio), 2);
    // Phase pips (2)
    for (let i = 0; i < 2; i++) {
      const px = x + w + 8 + i * 9, py = y + 14;
      ctx.fillStyle = i <= b.phase ? PAL.amber3 : PAL.night3;
      ctx.fillRect(px, py, 5, 5);
    }
    if (b.state === 'transition') {
      const a = 0.6 + 0.4 * Math.sin(game.clock * 18);
      drawText(ctx, b.phase === 0 ? 'THE MIRROR CRACKS' : 'ENRAGED', W / 2, y + 24, { size: 1, color: PAL.amber4, shadow: PAL.ink0, align: 'center', alpha: a });
    }
  }

  // Stage intro banner
  if (game.stageIntro > 0) {
    const total = game.kind === 'boss' ? 2.4 : 1.8;
    const age = total - game.stageIntro;
    const alpha = age < 0.25 ? age / 0.25 : game.stageIntro < 0.45 ? game.stageIntro / 0.45 : 1;
    const region = game.region;
    const isBoss = game.kind === 'boss';
    const title = isBoss ? BOSSES[region.boss].name : region.arenaTitle;
    const sub = isBoss ? BOSSES[region.boss].sub : `${region.act} · ${region.name}`;
    if (alpha > 0) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(7,10,20,0.55)';
      const w = Math.max(textWidth(title, 2) + 48, textWidth(sub, 1) + 48);
      ctx.fillRect(Math.round(W / 2 - w / 2), 54, w, 52);
      ctx.fillStyle = isBoss ? PAL.verm3 : PAL.amber3;
      ctx.fillRect(Math.round(W / 2 - w / 2), 54, w, 2);
      ctx.fillStyle = PAL.amber1;
      ctx.fillRect(Math.round(W / 2 - w / 2), 104, w, 1);
      drawText(ctx, sub, W / 2, 60, { size: 1, color: isBoss ? PAL.verm4 : PAL.steel3, align: 'center' });
      drawText(ctx, title, W / 2, 72, { size: 2, color: PAL.paper, shadow: PAL.ink0, align: 'center' });
      ctx.restore();
    }
  }

  // Tutorial strip (first arena only, first 12 s)
  if (game.tutorialT > 0 && game.stageIndex === 0) {
    const a = clamp(game.tutorialT / 1.5, 0, 1);
    drawText(ctx, 'WASD MOVE  ·  J LIGHT  ·  K HEAVY  ·  SPACE DASH  ·  L PARRY  ·  F FLIP', W / 2, 340, { size: 1, color: PAL.steel3, shadow: PAL.ink0, align: 'center', alpha: a });
  }
}

// ---------------------------------------------------------------------------
// Dialogue, draft, overlays, ending
// ---------------------------------------------------------------------------

function drawDialogue(ctx, game) {
  const d = game.dialogue;
  if (!d) return;
  const line = d.lines[d.i];
  ctx.fillStyle = 'rgba(7,10,20,0.45)';
  ctx.fillRect(0, 0, W, H);
  const x = 64, y = 232, w = 512, h = 104;
  panel(ctx, x, y, w, h, { fill: 'rgba(10,18,32,0.96)', border: PAL.amber2 });
  // Name plate
  const nw = textWidth(line.who, 1) + 18;
  ctx.fillStyle = PAL.verm2; ctx.fillRect(x + 14, y - 9, nw, 15);
  ctx.fillStyle = PAL.verm3; ctx.fillRect(x + 14, y - 9, nw, 1);
  ctx.fillStyle = PAL.verm0; ctx.fillRect(x + 14, y + 5, nw, 1);
  drawText(ctx, line.who, x + 23, y - 5, { size: 1, color: PAL.paper });

  // Portrait 76x78
  const px = x + 14, py = y + 14, pw = 76, ph = 78;
  ctx.fillStyle = PAL.ink0; ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = PAL.night2; ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
  ctx.save();
  ctx.beginPath(); ctx.rect(px + 1, py + 1, pw - 2, ph - 2); ctx.clip();
  if (line.mark === 'fox') {
    ctx.drawImage(kikuPortrait(), px + 6, py + 6, 64, 64);
  } else if (line.mark === 'thief') {
    drawSprite(ctx, sprites().spr.thief_idle, px + 40, py + 112, { scale: 1, flip: false });
  } else {
    drawSprite(ctx, sprites().spr.hina_sakura_idle, px + 38, py + 112, { flip: false });
  }
  ctx.restore();
  ctx.fillStyle = PAL.amber1; ctx.fillRect(px, py, pw, 1); ctx.fillRect(px, py + ph - 1, pw, 1); ctx.fillRect(px, py, 1, ph); ctx.fillRect(px + pw - 1, py, 1, ph);

  // Text with typewriter
  const shown = line.text.slice(0, Math.floor(d.chars));
  const lines = wrapLines(line.text, w - 112, 1);
  const vis = wrapLines(shown, w - 112, 1);
  let ly = y + 18;
  const tx = x + 102;
  for (let i = 0; i < lines.length; i++) {
    if (i < vis.length) drawText(ctx, vis[i], tx, ly, { size: 1, color: PAL.paper, shadow: PAL.ink0 });
    ly += 12;
  }
  const done = d.chars >= line.text.length;
  ctx.fillStyle = PAL.night3; ctx.fillRect(x + 98, y + 10, 1, h - 20);
  if (done) {
    const blink = Math.floor(game.clock * 3) % 2 === 0;
    drawText(ctx, d.i + 1 < d.lines.length ? 'ENTER' : 'ENTER', x + w - 52, y + h - 14, { size: 1, color: blink ? PAL.amber3 : PAL.amber1 });
  }
  drawText(ctx, 'ESC SKIP', x + w - 14, y + h - 14, { size: 1, color: PAL.steel1, align: 'right' });
  // Progress dots
  for (let i = 0; i < d.lines.length; i++) {
    ctx.fillStyle = i === d.i ? PAL.amber3 : i < d.i ? PAL.steel1 : PAL.night3;
    ctx.fillRect(tx + i * 8, y + h - 11, 4, 4);
  }
}

function drawDraft(ctx, game) {
  const d = game.draft;
  if (!d) return;
  ctx.fillStyle = 'rgba(7,10,20,0.86)';
  ctx.fillRect(0, 0, W, H);
  const isBoss = game.kind === 'boss';
  drawText(ctx, isBoss ? 'THE SHRINE REMEMBERS' : 'CHOOSE A MEMORY', W / 2, 30, { size: 2, color: PAL.paper, shadow: PAL.ink0, align: 'center' });
  drawText(ctx, 'ONE PICK  ·  IT STAYS WITH YOU', W / 2, 52, { size: 1, color: PAL.amber3, align: 'center' });

  const cw = 160, ch = 204, gap = 18;
  const n = d.choices.length;
  const x0 = Math.round((W - (cw * n + gap * (n - 1))) / 2);
  for (let i = 0; i < n; i++) {
    const c = d.choices[i];
    const s = SKILLS[c.id];
    const icon = sprites().icons[c.id];
    const cur = game.progress.lv[c.id] || 0;
    const next = cur + 1;
    const selected = i === d.cursor;
    const cx = x0 + i * (cw + gap);
    const cy = 74 - (selected ? 6 : 0);
    // Card body
    ctx.fillStyle = selected ? '#111e36' : '#0b1528';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.fillStyle = 'rgba(7,10,20,0.55)';
    ctx.fillRect(cx, cy + ch - 26, cw, 26);
    // Tag band
    ctx.fillStyle = s.color;
    ctx.fillRect(cx, cy, cw, 3);
    ctx.fillRect(cx + 10, cy + 12, 10, 10);
    drawText(ctx, s.tag, cx + 26, cy + 13, { size: 1, color: s.color });
    drawText(ctx, s.kind === 'active' ? 'ACTIVE' : 'PASSIVE', cx + cw - 10, cy + 13, { size: 1, color: PAL.steel1, align: 'right' });
    // Icon
    if (icon) ctx.drawImage(icon.big, Math.round(cx + cw / 2 - 20), cy + 30);
    // Name
    drawText(ctx, s.name, cx + cw / 2, cy + 80, { size: 2, color: PAL.paper, shadow: PAL.ink0, align: 'center' });
    // Divider
    ctx.fillStyle = PAL.steel0; ctx.fillRect(cx + 12, cy + 100, cw - 24, 1);
    ctx.fillStyle = s.color; ctx.fillRect(cx + 12, cy + 100, 18, 1);
    // Description
    const lines = wrapLines(s.desc, cw - 24, 1);
    let ly = cy + 112;
    for (const ln of lines.slice(0, 4)) {
      drawText(ctx, ln, cx + 12, ly, { size: 1, color: PAL.steel3 });
      ly += 11;
    }
    // Status (new / upgrade)
    const slotText = c.active ? `SLOT ${(game.progress.skills.indexOf(c.id) >= 0 ? game.progress.skills.indexOf(c.id) : game.progress.skills.length) + 1}` : '';
    const status = c.active ? (cur === 0 ? 'NEW · ' + slotText : `LEVEL ${cur} → ${next}`) : (cur === 0 ? 'NEW' : `LEVEL ${cur} → ${next}`);
    drawText(ctx, status, cx + 12, cy + ch - 19, { size: 1, color: c.active && cur === 0 ? PAL.amber3 : PAL.steel3 });
    // Level pips (next level count)
    for (let p = 0; p < 3; p++) {
      ctx.fillStyle = p < next ? s.color : PAL.night3;
      ctx.fillRect(cx + cw - 34 + p * 8, cy + ch - 17, 5, 5);
      if (p < next) { ctx.fillStyle = PAL.paper; ctx.fillRect(cx + cw - 34 + p * 8, cy + ch - 17, 5, 1); }
    }
    // Border
    ctx.fillStyle = selected ? PAL.amber3 : PAL.steel0;
    ctx.fillRect(cx, cy, cw, selected ? 2 : 1); ctx.fillRect(cx, cy + ch - 1, cw, 1);
    ctx.fillRect(cx, cy, 1, ch); ctx.fillRect(cx + cw - 1, cy, 1, ch);
    if (selected) {
      ctx.fillStyle = PAL.amber4;
      ctx.fillRect(cx + 3, cy + 3, 3, 3); ctx.fillRect(cx + cw - 6, cy + 3, 3, 3);
      ctx.fillStyle = PAL.verm3;
      ctx.fillRect(cx + 4, cy + ch - 30, cw - 8, 1);
    }
    // Keycap
    ctx.fillStyle = 'rgba(8,13,26,0.85)'; ctx.fillRect(cx + 6, cy + 6, 14, 13);
    ctx.fillStyle = PAL.night3; ctx.fillRect(cx + 7, cy + 7, 12, 11);
    drawText(ctx, String(i + 1), cx + 13, cy + 9, { size: 1, color: selected ? PAL.amber3 : PAL.steel2, align: 'center' });
  }
  if (d.cursor < n) {
    // Cursor wedge under the chosen card.
    const cx = x0 + d.cursor * (cw + gap);
    ctx.fillStyle = PAL.verm3;
    ctx.fillRect(cx + cw / 2 - 5, 74 + ch + 2, 10, 3);
  }
  drawText(ctx, '1  2  3   OR  ← → + ENTER', W / 2, 322, { size: 1, color: PAL.steel3, align: 'center' });
}

function drawPause(ctx, game) {
  ctx.fillStyle = 'rgba(7,10,20,0.74)';
  ctx.fillRect(0, 0, W, H);
  const px = 170, py = 62, pw = 300, ph = 226;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.97)' });
  drawText(ctx, 'PAUSED', W / 2, py + 20, { size: 2, color: PAL.paper, align: 'center', shadow: PAL.ink0 });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(px + pw / 2 - 36, py + 42, 72, 2);
  const items = ['RESUME', 'RESTART FIGHT', 'SETTINGS', 'QUIT TO TITLE'];
  for (let i = 0; i < items.length; i++) {
    const y = py + 66 + i * 32;
    const on = i === game.overlayCursor;
    if (on) {
      ctx.fillStyle = 'rgba(122,26,42,0.55)'; ctx.fillRect(px + 26, y - 5, pw - 52, 24);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(px + 26, y - 5, 3, 24);
      drawText(ctx, items[i], px + 44, y, { size: 2, color: PAL.paper, shadow: PAL.ink0 });
    } else {
      drawText(ctx, items[i], px + 44, y, { size: 2, color: PAL.steel2 });
    }
  }
  drawText(ctx, 'ENTER SELECT  ·  ESC RESUME', W / 2, py + ph - 22, { size: 1, color: PAL.steel1, align: 'center' });
}

function drawSettings(ctx, game) {
  ctx.fillStyle = 'rgba(7,10,20,0.78)';
  ctx.fillRect(0, 0, W, H);
  const px = 140, py = 66, pw = 360, ph = 224;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.97)' });
  drawText(ctx, 'SETTINGS', W / 2, py + 20, { size: 2, color: PAL.paper, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(px + pw / 2 - 36, py + 42, 72, 2);
  const s = game.settings;
  const rows = [
    ['SCREEN SHAKE', s.shake ? 'ON' : 'OFF', s.shake],
    ['REDUCED MOTION', s.reduced ? 'ON' : 'OFF', s.reduced],
    ['SOUND', s.sound ? 'ON' : 'OFF', s.sound],
    ['BACK', '', null],
  ];
  for (let i = 0; i < rows.length; i++) {
    const y = py + 66 + i * 32;
    const on = i === game.overlayCursor;
    if (on) {
      ctx.fillStyle = 'rgba(122,26,42,0.55)'; ctx.fillRect(px + 24, y - 5, pw - 48, 24);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(px + 24, y - 5, 3, 24);
    }
    drawText(ctx, rows[i][0], px + 42, y, { size: 2, color: on ? PAL.paper : PAL.steel2, shadow: on ? PAL.ink0 : null });
    if (rows[i][2] !== null) {
      ctx.fillStyle = rows[i][2] ? PAL.fox3 : PAL.steel0;
      ctx.fillRect(px + pw - 92, y + 2, 12, 12);
      drawText(ctx, rows[i][1], px + pw - 72, y, { size: 2, color: rows[i][2] ? PAL.fox3 : PAL.steel1 });
    }
  }
  drawText(ctx, '↑ ↓ MOVE  ·  ENTER TOGGLE  ·  ESC BACK', W / 2, py + ph - 22, { size: 1, color: PAL.steel1, align: 'center' });
}

function drawDead(ctx, game) {
  ctx.fillStyle = 'rgba(7,10,20,0.74)';
  ctx.fillRect(0, 0, W, H);
  drawText(ctx, 'YOU DIED', W / 2, 118, { size: 3, color: PAL.verm3, shadow: PAL.ink0, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(W / 2 - 70, 166, 140, 2);
  drawText(ctx, 'SKILLS ARE KEPT', W / 2, 180, { size: 1, color: PAL.amber3, align: 'center' });
  const a = 0.65 + 0.35 * Math.sin(game.clock * 5);
  drawText(ctx, 'ENTER  RETRY', W / 2, 216, { size: 2, color: PAL.paper, shadow: PAL.ink0, align: 'center', alpha: a });
  drawText(ctx, 'ESC  RETURN TO TITLE', W / 2, 244, { size: 1, color: PAL.steel2, align: 'center' });
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

function drawTitle(ctx, game) {
  ctx.drawImage(getBackground('title'), 0, 0);
  const t = game.clock;
  // The keeper on the crossbeam.
  drawShadow(ctx, 240, 314, 26, 7, 0.35);
  const bob = Math.round(Math.sin(t * 1.8) * 1);
  drawSprite(ctx, sprites().spr.hina_sakura_idle, 240, 314 + bob);
  // Falling petals.
  for (const p of game.titlePetals) {
    const x = ((p.x + p.vx * t + Math.sin(t * p.sp + p.ph) * 18) % (W + 20) + (W + 20)) % (W + 20) - 10;
    const y = ((p.y + p.vy * t) % (H + 20) + (H + 20)) % (H + 20) - 10;
    ctx.fillStyle = p.col;
    ctx.fillRect(Math.round(x), Math.round(y), 3, 1);
    if (Math.sin(t * 2 + p.ph) > 0.3) ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
  }
  // Logo, on a quiet ink wash so the sakura branch never cuts through it.
  ctx.fillStyle = 'rgba(7,10,20,0.52)';
  ctx.fillRect(20, 18, 228, 66);
  ctx.fillStyle = 'rgba(184,42,49,0.5)';
  ctx.fillRect(20, 18, 3, 66);
  drawText(ctx, 'KAGAMI', 34, 28, { size: 4, color: PAL.paper, shadow: PAL.verm1 });
  // Vermilion seal with a carved mirror mark
  ctx.fillStyle = PAL.verm2; ctx.fillRect(186, 30, 30, 30);
  ctx.fillStyle = PAL.verm3; ctx.fillRect(186, 30, 30, 2);
  ctx.fillStyle = PAL.paper;
  ctx.fillRect(196, 37, 10, 2); ctx.fillRect(196, 44, 10, 2); ctx.fillRect(200, 35, 2, 20); ctx.fillRect(191, 41, 6, 2); ctx.fillRect(205, 47, 6, 2);
  drawText(ctx, 'A MOON IN TWO WORLDS', 36, 62, { size: 1, color: PAL.steel3, shadow: PAL.ink0 });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(36, 74, 54, 2);

  // Menu
  const items = game.titleItems;
  let y = items.length > 2 ? 198 : 214;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const on = i === game.titleCursor;
    if (on) {
      // cursor seal
      ctx.fillStyle = PAL.verm2; ctx.fillRect(34, y + 4, 9, 9);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(37, y + 7, 3, 3);
      ctx.fillStyle = 'rgba(7,10,20,0.55)'; ctx.fillRect(46, y - 4, textWidth(it.label, 2) + 18, 24);
    }
    drawText(ctx, it.label, 54, y, { size: 2, color: on ? PAL.paper : PAL.steel2, shadow: on ? PAL.ink0 : null });
    if (on && it.sub) drawText(ctx, it.sub, 54 + textWidth(it.label, 2) + 12, y + 6, { size: 1, color: PAL.amber3, shadow: PAL.ink0 });
    y += 34;
  }
  drawText(ctx, 'ENTER SELECT  ·  ↑↓ MOVE', 36, 342, { size: 1, color: PAL.steel1, shadow: PAL.ink0 });
  drawText(ctx, 'v4.0  ·  A PROPER FIGHT', W - 30, 342, { size: 1, color: PAL.steel1, shadow: PAL.ink0, align: 'right' });

  if (game.overlay === 'settings') drawSettings(ctx, game);
}

function drawEnding(ctx, game) {
  ctx.drawImage(getBackground('sanctumBoss'), 0, 0);
  ctx.fillStyle = 'rgba(7,10,20,0.42)';
  ctx.fillRect(0, 0, W, H);
  const t = game.endingT;
  // Keeper at rest on the mirror floor.
  drawShadow(ctx, 320, 306, 22, 6, 0.35);
  drawSprite(ctx, sprites().spr.hina_sakura_idle, 320, 304, { flip: false });
  for (const p of game.titlePetals) {
    const x = ((p.x + p.vx * t * 0.6 + Math.sin(t * p.sp + p.ph) * 16) % (W + 20) + (W + 20)) % (W + 20) - 10;
    const y = ((p.y + p.vy * t * 0.45) % (H + 20) + (H + 20)) % (H + 20) - 10;
    ctx.fillStyle = p.col; ctx.fillRect(Math.round(x), Math.round(y), 2, 1);
  }
  ctx.fillStyle = 'rgba(7,10,20,0.62)';
  ctx.fillRect(0, 40, W, 110);
  ctx.fillStyle = PAL.amber2; ctx.fillRect(0, 40, W, 1); ctx.fillRect(0, 149, W, 1);
  drawText(ctx, ENDING.title, W / 2, 52, { size: 3, color: PAL.paper, shadow: PAL.ink0, align: 'center' });
  ctx.fillStyle = PAL.amber3; ctx.fillRect(W / 2 - 84, 82, 168, 2);
  drawText(ctx, ENDING.lines[0], W / 2, 94, { size: 1, color: PAL.steel3, shadow: PAL.ink0, align: 'center' });
  drawText(ctx, ENDING.lines[1], W / 2, 106, { size: 1, color: PAL.steel2, shadow: PAL.ink0, align: 'center' });
  const mins = Math.floor(game.time / 60), secs = Math.floor(game.time % 60);
  drawText(ctx, `TIME ${mins}:${String(secs).padStart(2, '0')}   ·   DEATHS ${game.progress.deaths || 0}`, W / 2, 126, { size: 1, color: PAL.amber3, shadow: PAL.ink0, align: 'center' });
  if (t > 1.6) {
    const a = 0.6 + 0.4 * Math.sin(game.clock * 4);
    drawText(ctx, 'ENTER  RETURN TO TITLE', W / 2, 328, { size: 1, color: PAL.paper, shadow: PAL.ink0, align: 'center', alpha: a });
  }
}

function drawPlay(ctx, game) {
  const time = game.time;
  const bg = getBackground(game.bgId);
  ctx.drawImage(bg, 0, 0);
  const regionId = game.region.id;
  drawAmbient(ctx, regionId, game.clock * 0.6);

  // Camera shake in whole pixels, deterministic from the clock.
  const sh = game.settings.shake ? game.shake : 0;
  const shakeX = sh > 0.2 ? Math.round(Math.sin(game.clock * 97.3) * sh) : 0;
  const shakeY = sh > 0.2 ? Math.round(Math.cos(game.clock * 83.1) * sh * 0.6) : 0;

  ctx.save();
  ctx.translate(shakeX, shakeY);

  // Floor layer
  drawTelegraphs(ctx, game);
  drawZones(ctx, game);
  drawRings(ctx, game);
  if (game.boss && game.boss.phase === 1 && game.boss.bossId === 'mirror_thief' && !game.boss.dead) {
    ctx.fillStyle = 'rgba(8,13,26,0.16)';
    ctx.fillRect(0, 0, W, H);
  }

  // Afterimages under actors
  for (const a of game.afterimages) {
    const s = sprites().spr[a.spr];
    if (!s) continue;
    const k = a.t / a.dur;
    drawSprite(ctx, s, a.x, a.y, { flip: a.flip, alpha: (1 - k) * 0.5, tint: s.cool, tintAlpha: (1 - k) * 0.5 });
  }

  // Depth-sorted actors
  const actors = [];
  if (game.player) actors.push({ y: game.player.y, kind: 'player', o: game.player });
  for (const e of game.enemies) {
    if (e.dead && e.deathT > 0.55) continue;
    actors.push({ y: e.y, kind: 'enemy', o: e });
  }
  if (game.boss) actors.push({ y: game.boss.y, kind: 'boss', o: game.boss });
  actors.sort((a, b) => a.y - b.y);
  for (const a of actors) {
    if (a.kind === 'player') drawPlayer(ctx, a.o, game, time);
    else if (a.kind === 'boss') drawBoss(ctx, a.o, game, time);
    else drawEnemy(ctx, a.o, game, time);
  }

  drawSlashes(ctx, game);
  drawProjectiles(ctx, game);
  drawParticles(ctx, game);

  // Floating damage / status text
  for (const t of game.texts) {
    const k = t.t / t.dur;
    const a = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    drawText(ctx, t.text, t.x, t.y, { size: t.size || 1, color: t.color, shadow: PAL.ink0, align: 'center', alpha: a });
  }
  ctx.restore();

  // Soft screen flash (warm, capped).
  if (game.flash > 0.01) {
    const f = Math.min(0.22, game.flash * 0.35);
    ctx.fillStyle = game.flashCol || '#ffd9b0';
    ctx.globalAlpha = f;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  // Low-health warning vignette.
  const p = game.player;
  if (p && !p.dead && p.hp <= 2) {
    const a = 0.08 + 0.06 * Math.sin(game.clock * 6);
    ctx.fillStyle = `rgba(184,42,49,${a})`;
    ctx.fillRect(0, 0, W, 26); ctx.fillRect(0, H - 26, W, 26); ctx.fillRect(0, 0, 22, H); ctx.fillRect(W - 22, 0, 22, H);
  }
  if (p && p.bloomT > 0) {
    ctx.fillStyle = 'rgba(245,176,195,0.05)';
    ctx.fillRect(0, 0, W, H);
  }

  drawHud(ctx, game);

  if (game.scene === 'dialogue' || game.dialogue) drawDialogue(ctx, game);
  if (game.scene === 'draft') drawDraft(ctx, game);
  if (game.overlay === 'pause') drawPause(ctx, game);
  if (game.overlay === 'settings') drawSettings(ctx, game);
  if (game.overlay === 'dead') drawDead(ctx, game);
}

export function drawFrame(ctx, game) {
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  if (game.scene === 'title') { drawTitle(ctx, game); return; }
  if (game.scene === 'ending') { drawEnding(ctx, game); return; }
  if (game.scene === 'dialogue' && game.dialogue && game.dialogue.id === 'cold_open') {
    // Cold open plays over the first court before the world exists.
    ctx.drawImage(getBackground('shrine'), 0, 0);
    drawAmbient(ctx, 'shrine', game.clock * 0.6);
    ctx.fillStyle = 'rgba(7,10,20,0.35)';
    ctx.fillRect(0, 0, W, H);
    drawText(ctx, 'VERMILION SHRINE', 24, 22, { size: 1, color: PAL.steel3, shadow: PAL.ink0 });
    drawText(ctx, 'COURT OF BELLS', 24, 34, { size: 2, color: PAL.paper, shadow: PAL.ink0 });
    drawDialogue(ctx, game);
    return;
  }
  drawPlay(ctx, game);
}
