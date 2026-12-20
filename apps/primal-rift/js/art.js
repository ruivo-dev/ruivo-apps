// Pixel-art helpers and procedural character drawing.
// Everything here draws on the 640x360 art grid with whole-pixel rects.
//
// Ownership: this file owns every character silhouette. game data lives in
// heroes.js / enemies.js / elements.js; art.js only reads it. See
// docs/primal-rift/art.md for the palette, the silhouette rules and how to
// add a new hero or enemy look.

import { ELEMENTS } from './elements.js';

export function pxRect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function pxLine(ctx, x1, y1, x2, y2, w, color) {
  ctx.fillStyle = color;
  const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1)));
  const hw = w / 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    ctx.fillRect(Math.round(x1 + (x2 - x1) * t - hw), Math.round(y1 + (y2 - y1) * t - hw), w, w);
  }
}

export function pxCircle(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  const R = Math.round(r);
  for (let y = -R; y <= R; y++) {
    const w = Math.round(Math.sqrt(Math.max(0, R * R - y * y)));
    if (w > 0) ctx.fillRect(Math.round(cx) - w, Math.round(cy) + y, w * 2, 1);
  }
}

export function pxRing(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  const R = Math.round(r);
  for (let y = -R; y <= R; y++) {
    const w = Math.round(Math.sqrt(Math.max(0, R * R - y * y)));
    if (w > 0) {
      ctx.fillRect(Math.round(cx) - w, Math.round(cy) + y, 1, 1);
      ctx.fillRect(Math.round(cx) + w - 1, Math.round(cy) + y, 1, 1);
    }
  }
}

export function pxEllipse(ctx, cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  const RY = Math.max(1, Math.round(ry));
  for (let y = -RY; y <= RY; y++) {
    const k = 1 - (y * y) / (RY * RY);
    if (k <= 0) continue;
    const w = Math.round(rx * Math.sqrt(k));
    if (w > 0) ctx.fillRect(Math.round(cx) - w, Math.round(cy) + y, w * 2, 1);
  }
}

export function pxDiamond(ctx, cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  const RY = Math.max(1, Math.round(ry));
  for (let y = -RY; y <= RY; y++) {
    const w = Math.round(rx * (1 - Math.abs(y) / (RY + 1)));
    if (w > 0) ctx.fillRect(Math.round(cx) - w, Math.round(cy) + y, w * 2, 1);
  }
}

export function shadow(ctx, x, y, rx = 6, ry = 2, a = 0.4) {
  pxEllipse(ctx, x, y, rx, ry, `rgba(0,0,0,${a})`);
}

// ---------------------------------------------------------------- palette

const INK = '#141018';
const SKIN = '#e8cfae';
const SKIN_D = '#b98d6b';
const STEEL = '#dfe6f2';
const STEEL_D = '#6b7488';
const BONE = '#d8c8a0';

// Per-hero identity. Cloth stays the hero's own colour whatever element a boon
// infuses, so the three silhouettes never collapse into one recoloured blob.
const HERO_LOOK = {
  ember: {
    cloth: '#7a2f1e', clothD: '#3d1710', clothL: '#b85a34',
    trim: '#f2c05a', metal: STEEL, metalD: STEEL_D, eye: '#ffd9a0',
    stance: 4,
  },
  tide: {
    cloth: '#1f6272', clothD: '#0d303a', clothL: '#3f9cac',
    trim: '#a8ece4', metal: '#b8c8c0', metalD: '#4a5c58', eye: '#c8fff8',
    stance: 5,
  },
  gale: {
    cloth: '#3f7a63', clothD: '#1c3b30', clothL: '#74c29c',
    trim: '#d8fff0', metal: BONE, metalD: '#6a5a40', eye: '#e8fff8',
    stance: 3,
  },
  stone: {
    cloth: '#6a5236', clothD: '#3a2c1c', clothL: '#b08a5a',
    trim: '#e8c48c', metal: '#a8a090', metalD: '#4a4034', eye: '#ffe6b0',
    stance: 5,
  },
  storm: {
    cloth: '#5e5020', clothD: '#302810', clothL: '#a08a30',
    trim: '#fff3a0', metal: '#c8c0a0', metalD: '#5a5238', eye: '#fffbe0',
    stance: 3,
  },
  null: {
    cloth: '#4a2a66', clothD: '#241234', clothL: '#8a5ab0',
    trim: '#e0c0ff', metal: '#b0a8c0', metalD: '#4a4258', eye: '#f0e0ff',
    stance: 4,
  },
};

function heroKey(p) {
  if (p.heroId && HERO_LOOK[p.heroId]) return p.heroId;
  if (p.wtype === 'spear') return 'tide';
  if (p.wtype === 'bow') return 'gale';
  return 'ember';
}

// ---------------------------------------------------------------- player

export function drawPlayer(ctx, p, time) {
  const el = ELEMENTS[p.element] || ELEMENTS.fire;
  const key = heroKey(p);
  const L = HERO_LOOK[key];
  const step = p.moving ? Math.sin(time * 12) : 0;
  const bob = p.moving ? Math.round(step) * 0.5 : Math.sin(time * 3) * 0.4;

  // commit the body to the swing: lean in through the active window, less
  // pull-back on later chain hits so the combo flows instead of resetting
  let leanX = 0, leanY = 0;
  if (p.atk && p.atk.t >= 0) {
    const ph = swingPhase(p);
    const commit = (ph.phase === 'wind' ? ph.k * 0.55 : ph.k) * (p.atk.chain === 0 ? 1 : 0.55);
    leanX = Math.cos(p.atk.angle) * commit * 5.0;
    leanY = Math.sin(p.atk.angle) * commit * 3.0;
  }
  const x = Math.round(p.x + leanX);
  const y = Math.round(p.y + bob + leanY);
  const a = p.dirAngle || 0;
  const face = Math.cos(a) >= 0 ? 1 : -1;

  shadow(ctx, Math.round(p.x), Math.round(p.y) + 7, L.stance + 2, 2, 0.45);

  // dash after-images
  for (const t of p.trail || []) {
    ctx.globalAlpha = Math.max(0, t.life / t.max) * 0.3;
    pxDiamond(ctx, Math.round(t.x), Math.round(t.y), L.stance + 1, 7, el.dark);
    ctx.globalAlpha = 1;
  }

  if (p.iframes > 0 && Math.floor(p.iframes * 30) % 2 === 0) ctx.globalAlpha = 0.55;

  if (key === 'tide') drawTideBody(ctx, x, y, el, L, time, p, step, face);
  else if (key === 'gale') drawGaleBody(ctx, x, y, el, L, time, p, step, face);
  else drawEmberBody(ctx, x, y, el, L, time, p, step, face);

  const swinging = p.atk && p.atk.t >= 0;
  if (p.wtype === 'bow') drawBow(ctx, x, y, el, L, time, p, a, swinging);
  else if (p.wtype === 'spear') drawTrident(ctx, x, y, el, L, time, p, a, swinging);
  else if (p.wtype === 'fist') drawFist(ctx, x, y, el, L, time, p, a, swinging);
  else if (p.wtype === 'wand') drawWand(ctx, x, y, el, L, time, p, a, swinging);
  else if (p.wtype === 'scythe') drawScythe(ctx, x, y, el, L, time, p, a, swinging);
  else drawBlade(ctx, x, y, el, L, time, p, a, swinging);

  // hurt flash: a hot ring plus a light wash, so the silhouette survives
  if (p.hurtT > 0) {
    const k = Math.min(1, p.hurtT * 7);
    ctx.globalAlpha = k * 0.35;
    pxDiamond(ctx, x, y, L.stance + 2, 9, '#ff6d7a');
    ctx.globalAlpha = k * 0.8;
    pxRing(ctx, x, y, L.stance + 3, '#ffd0d6');
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 1;
}

// Ember: compact hooded duelist, flame plume, low aggressive triangle.
function drawEmberBody(ctx, x, y, el, L, time, p, step, face) {
  const l = step > 0.3 ? 1 : step < -0.3 ? -1 : 0;
  // short wide legs
  pxRect(ctx, x - 3, y + 3, 2, 3 + l, L.clothD);
  pxRect(ctx, x + 1, y + 3, 2, 3 - l, L.clothD);
  pxRect(ctx, x - 3, y + 6 + l, 3, 1, INK);
  pxRect(ctx, x + 1, y + 6 - l, 3, 1, INK);
  // cloak: a sharp stack that flares at the hem
  pxRect(ctx, x - 4, y - 1, 8, 5, L.clothD);
  pxRect(ctx, x - 3, y + 3, 6, 2, L.clothD);
  pxRect(ctx, x - 2, y + 4, 4, 2, L.cloth);
  // torso
  pxRect(ctx, x - 3, y - 5, 6, 5, L.cloth);
  pxRect(ctx, x - 2, y - 4, 4, 3, L.clothL);
  pxRect(ctx, x - 3, y - 1, 6, 1, L.trim);
  // mantle and pauldrons
  pxRect(ctx, x - 4, y - 6, 8, 2, L.clothL);
  pxRect(ctx, x - 5, y - 5, 2, 2, el.color);
  pxRect(ctx, x + 3, y - 5, 2, 2, el.color);
  // pointed hood leaning forward
  pxRect(ctx, x - 3, y - 10, 6, 4, L.clothD);
  pxRect(ctx, x - 2, y - 12, 4, 2, L.clothD);
  pxRect(ctx, x - 2 + face, y - 13, 3, 1, L.cloth);
  // face opening and one visible eye
  pxRect(ctx, x - 1 + face, y - 9, 2, 2, '#241820');
  pxRect(ctx, x + face, y - 9, 1, 1, L.eye);
  // flame plume above the hood
  const fl = Math.sin(time * 14) > 0 ? 1 : 0;
  pxRect(ctx, x - 1, y - 14 - fl, 2, 2, el.color);
  pxRect(ctx, x, y - 16 - fl, 1, 2, el.light);
  pxRect(ctx, x - face, y - 15 - fl, 1, 1, el.glow);
  // scarf tail streaming behind
  if (face > 0) pxRect(ctx, x - 7, y - 3, 3, 1, el.dark);
  else pxRect(ctx, x + 4, y - 3, 3, 1, el.dark);
  // tier detail on the chest
  if (p.tier >= 2) pxRect(ctx, x, y - 3, 1, 1, el.glow);
  if (p.tier >= 3) pxRect(ctx, x - 1, y - 3, 3, 1, el.light);
}

// Tide: broad stance, head crest fin, hip fins, long trident line.
function drawTideBody(ctx, x, y, el, L, time, p, step, face) {
  const l = step > 0.3 ? 1 : step < -0.3 ? -1 : 0;
  // broad legs
  pxRect(ctx, x - 4, y + 3, 3, 3 + l, L.clothD);
  pxRect(ctx, x + 1, y + 3, 3, 3 - l, L.clothD);
  pxRect(ctx, x - 4, y + 6 + l, 4, 1, INK);
  pxRect(ctx, x + 1, y + 6 - l, 4, 1, INK);
  // skirt and hip fins
  pxRect(ctx, x - 5, y - 1, 10, 5, L.clothD);
  pxRect(ctx, x - 4, y + 2, 8, 2, L.cloth);
  pxRect(ctx, x - 6, y + 1, 2, 2, el.color);
  pxRect(ctx, x + 4, y + 1, 2, 2, el.color);
  // broad torso
  pxRect(ctx, x - 4, y - 6, 8, 6, L.cloth);
  pxRect(ctx, x - 3, y - 5, 6, 4, L.clothL);
  // wide mantle
  pxRect(ctx, x - 5, y - 7, 10, 2, L.clothL);
  pxRect(ctx, x - 6, y - 6, 2, 2, L.trim);
  pxRect(ctx, x + 4, y - 6, 2, 2, L.trim);
  // helm
  pxRect(ctx, x - 2, y - 11, 5, 4, L.clothD);
  pxRect(ctx, x - 1 + face, y - 10, 2, 1, L.eye);
  // crest fin: a triangular sail swept back, not an antenna
  const back = -face;
  pxRect(ctx, x - 2, y - 11, 4, 1, el.dark);
  pxRect(ctx, x - 1, y - 12, 3, 1, el.color);
  pxRect(ctx, x - 1 + back, y - 13, 2, 1, el.light);
  pxRect(ctx, x - 1 + back * 2, y - 14, 1, 2, el.light);
  // belt trim
  pxRect(ctx, x - 3, y - 1, 6, 1, L.trim);
  if (p.tier >= 2) pxRect(ctx, x, y - 4, 1, 1, el.glow);
  if (p.tier >= 3) pxRect(ctx, x - 2, y - 4, 5, 1, el.light);
}

// Gale: slim body, streaming cape, quiver on the back, bow out front.
function drawGaleBody(ctx, x, y, el, L, time, p, step, face) {
  const l = step > 0.3 ? 1 : step < -0.3 ? -1 : 0;
  // slim legs
  pxRect(ctx, x - 2, y + 3, 1, 3 + l, L.clothD);
  pxRect(ctx, x + 1, y + 3, 1, 3 - l, L.clothD);
  pxRect(ctx, x - 2, y + 6 + l, 2, 1, INK);
  pxRect(ctx, x + 1, y + 6 - l, 2, 1, INK);
  // trailing cape, opposite the facing
  const w = Math.round(Math.sin(time * 8) * 1);
  for (let i = 0; i < 4; i++) {
    const cx = x - face * (2 + i * 2);
    const cy = y - 5 + i + (i % 2 ? w : -w);
    pxRect(ctx, cx, cy, 2, 4 - i, i < 2 ? L.clothL : L.clothD);
  }
  // slim torso
  pxRect(ctx, x - 2, y - 6, 5, 9, L.cloth);
  pxRect(ctx, x - 1, y - 5, 3, 5, L.clothL);
  pxRect(ctx, x - 2, y - 1, 5, 1, L.trim);
  // shoulder
  pxRect(ctx, x - 3, y - 7, 6, 2, L.clothL);
  pxRect(ctx, x + 2, y - 6, 2, 1, el.color);
  // head and streaming hair
  pxCircle(ctx, x + face, y - 9, 2.2, SKIN);
  pxCircle(ctx, x + face, y - 8, 1.5, SKIN_D);
  pxCircle(ctx, x + face, y - 9, 1.5, SKIN);
  pxRect(ctx, x - 2 + face, y - 12, 5, 2, L.clothD);
  if (face > 0) pxRect(ctx, x - 3, y - 11, 3, 1, L.clothL);
  else pxRect(ctx, x + 1, y - 11, 3, 1, L.clothL);
  pxRect(ctx, x + face, y - 9, 1, 1, INK);
  // quiver on the back
  pxRect(ctx, x - face * 3, y - 7, 2, 5, L.metalD);
  pxRect(ctx, x - face * 3, y - 10, 1, 3, BONE);
  pxRect(ctx, x - face * 2, y - 9, 1, 2, el.light);
  if (p.tier >= 2) pxRect(ctx, x, y - 4, 1, 1, el.glow);
  if (p.tier >= 3) pxRect(ctx, x - 1, y - 4, 3, 1, el.light);
}

// ---------------------------------------------------------------- weapons

function tierSpark(ctx, tx, ty, el, tier, time) {
  if (tier >= 2) {
    pxRect(ctx, tx, ty, 1, 1, el.glow);
    ctx.globalAlpha = 0.5;
    pxCircle(ctx, tx, ty, 1, el.color);
    ctx.globalAlpha = 1;
  }
  if (tier >= 3) {
    ctx.globalAlpha = 0.5 + Math.sin(time * 8) * 0.25;
    pxRing(ctx, tx, ty, 2, el.light);
    ctx.globalAlpha = 1;
    pxCircle(ctx, tx, ty, 1, el.color);
    pxRect(ctx, tx, ty, 1, 1, '#fff');
  }
}

export function swingPhase(p) {
  const atk = p.atk;
  const c = p.chain && p.chain[Math.min(atk.chain, p.chain.length - 1)];
  if (!c) return { k: 1, speed: 0, phase: 'active' };
  const t = atk.t;
  const cont = atk.chain > 0 ? 0.35 : 0;
  if (t < c.a0) {
    const w = t / Math.max(0.001, c.a0);
    const start = atk.chain > 0 ? cont : -0.28;
    return { k: start * (1 - w), speed: 0.35, phase: 'wind' };
  }
  if (t <= c.a1) {
    const prog = (t - c.a0) / Math.max(0.001, c.a1 - c.a0);
    return { k: cont + (1 - cont) * prog, speed: 1, phase: 'active' };
  }
  const r = Math.min(1, (t - c.a1) / 0.14);
  const hold = r < 0.35 ? 0 : (r - 0.35) / 0.65;
  return { k: 1 + hold * 0.22, speed: 1 - hold * 0.85, phase: 'follow' };
}

function drawBlade(ctx, x, y, el, L, time, p, a, swinging) {
  const atk = p.atk;
  let aim = a + 0.9;
  let len = 9;
  if (swinging && atk.dur > 0) {
    const ph = swingPhase(p);
    const span = atk.chain === 2 ? 1.5 : 1.25;
    aim = atk.angle - span + ph.k * span * 2;
    const cd = p.chain && p.chain[Math.min(atk.chain, p.chain.length - 1)];
    const reach = cd ? Math.min(30, Math.max(14, cd.reach * 0.82)) : 16;
    const bladeLen = cd ? Math.min(17, 11 + cd.dmg * 0.22) : 12;

    // crescent wake: a tapered band along the arc, thin at the tail and
    // fullest at the blade, so it reads as slashed air rather than a spear
    const steps = 14;
    const trailSpan = 1.2;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const aa = aim - (1 - t) * trailSpan;
      const outer = 5 + t * (reach - 5);
      const inner = outer - (1.5 + t * 5.5);
      ctx.globalAlpha = t * t * (0.12 + ph.speed * 0.5);
      pxLine(ctx, x + Math.cos(aa) * inner, y - 2 + Math.sin(aa) * inner,
        x + Math.cos(aa) * outer, y - 2 + Math.sin(aa) * outer,
        t > 0.75 ? 2 : 1,
        t > 0.85 ? '#ffffff' : t > 0.5 ? el.light : el.color);
    }
    // the blade itself: fixed length, hot core
    ctx.globalAlpha = 1;
    pxLine(ctx, x + Math.cos(aim) * 3, y - 2 + Math.sin(aim) * 3,
      x + Math.cos(aim) * bladeLen, y - 2 + Math.sin(aim) * bladeLen, 2, '#ffffff');
    pxLine(ctx, x + Math.cos(aim) * 3, y - 2 + Math.sin(aim) * 3,
      x + Math.cos(aim) * (bladeLen - 2), y - 2 + Math.sin(aim) * (bladeLen - 2), 1, el.light);
    ctx.globalAlpha = 1;
  }
  const hx = x + Math.cos(aim) * 3, hy = y - 2 + Math.sin(aim) * 3;
  const tx = x + Math.cos(aim) * len, ty = y - 2 + Math.sin(aim) * len;
  // grip and crossguard
  pxLine(ctx, x, y - 1, hx, hy, 1, L.metalD);
  pxLine(ctx, hx - Math.sin(aim) * 2, hy + Math.cos(aim) * 2,
    hx + Math.sin(aim) * 2, hy - Math.cos(aim) * 2, 1, L.trim);
  // blade with a hot core
  pxLine(ctx, hx, hy, tx, ty, 2, '#e8eef8');
  pxLine(ctx, hx, hy, tx - Math.cos(aim) * 2, ty - Math.sin(aim) * 2, 1, '#ffffff');
  tierSpark(ctx, tx, ty, el, p.tier, time);
}

function drawFist(ctx, x, y, el, L, time, p, a, swinging) {
  const atk = p.atk;
  const ph = swinging && atk.dur > 0 ? swingPhase(p) : { k: 0, speed: 0, phase: 'idle' };
  const aim = swinging ? atk.angle : a;
  const ext = swinging ? Math.max(2, 4 + ph.k * 10) : 4;

  for (const off of [-0.42, 0.42]) {
    const aa = aim + off;
    const gx = x + Math.cos(aa) * ext;
    const gy = y - 2 + Math.sin(aa) * ext;
    pxRect(ctx, gx - 2, gy - 2, 4, 4, L.metalD);
    pxRect(ctx, gx - 1, gy - 2, 3, 3, el.color);
    pxRect(ctx, gx, gy - 2, 1, 1, el.light);
    pxRect(ctx, gx - 1, gy + 1, 3, 1, '#3a2c1c');
  }

  if (swinging && ph.speed > 0.2) {
    const cx = x + Math.cos(aim) * 9;
    const cy = y - 2 + Math.sin(aim) * 9;
    ctx.globalAlpha = ph.speed * 0.8;
    pxRing(ctx, cx, cy, 6 + ph.speed * 5, el.light);
    if (atk.chain === 2) pxRing(ctx, cx, cy, 9 + ph.speed * 6, el.color);
    ctx.globalAlpha = 1;
  }

  tierSpark(ctx, x + Math.cos(aim) * (ext + 4), y - 2 + Math.sin(aim) * (ext + 4), el, p.tier, time);
}

function drawWand(ctx, x, y, el, L, time, p, a, swinging) {
  const ph = swinging && p.atk.dur > 0 ? swingPhase(p) : { k: 0, speed: 0 };
  const aim = swinging ? p.atk.angle : a;
  const tipX = x + Math.cos(aim) * 10;
  const tipY = y - 2 + Math.sin(aim) * 10;

  pxLine(ctx, x, y - 1, tipX, tipY, 2, L.metalD);
  pxLine(ctx, x, y - 1, tipX, tipY, 1, L.trim);
  pxCircle(ctx, tipX, tipY, 2, el.color);
  pxRect(ctx, tipX, tipY, 1, 1, '#ffffff');

  if (ph.speed > 0) {
    ctx.globalAlpha = ph.speed;
    pxRing(ctx, tipX, tipY, 4 + ph.speed * 5, el.light);
    ctx.globalAlpha = 1;
  }
  // idle arc between the wand tip and the hand
  if (!swinging && Math.sin(time * 7) > 0.6) {
    pxRect(ctx, x + Math.cos(aim) * 6 + 1, y - 1 + Math.sin(aim) * 6, 1, 1, el.light);
  }
  tierSpark(ctx, tipX, tipY, el, p.tier, time);
}

function drawScythe(ctx, x, y, el, L, time, p, a, swinging) {
  const atk = p.atk;
  const ph = swinging && atk.dur > 0 ? swingPhase(p) : { k: 1, speed: 0 };
  const aim = swinging ? atk.angle - 1.3 + ph.k * 2.6 : a + 0.7;
  const len = 13;

  pxLine(ctx, x, y - 1, x + Math.cos(aim) * len, y - 1 + Math.sin(aim) * len, 1, L.metalD);
  const tipX = x + Math.cos(aim) * len;
  const tipY = y - 1 + Math.sin(aim) * len;
  for (let i = 0; i < 5; i++) {
    const aa = aim + Math.PI / 2 + (i - 2) * 0.24;
    const r = 6 - Math.abs(i - 2);
    pxLine(ctx, tipX, tipY, tipX + Math.cos(aa) * r, tipY + Math.sin(aa) * r, 2, i === 2 ? el.light : el.color);
  }
  if (swinging && ph.speed > 0.15) {
    ctx.globalAlpha = ph.speed * 0.6;
    pxRing(ctx, x, y - 1, 10 + ph.speed * 8, el.light);
    ctx.globalAlpha = 1;
  }
  tierSpark(ctx, tipX, tipY, el, p.tier, time);
}

function drawTrident(ctx, x, y, el, L, time, p, a, swinging) {  const atk = p.atk;
  let aim = a;
  let reach = 12;
  if (swinging && atk.dur > 0) {
    const k = Math.min(1, atk.t / atk.dur);
    aim = atk.angle;
    reach = 12 + Math.sin(k * Math.PI) * 18;
  }
  const fx = Math.cos(aim), fy = Math.sin(aim);
  const px = -fy, py = fx; // perpendicular
  const sx = x - fx * 4, sy = y - 1 - fy * 4;
  const tx = x + fx * reach, ty = y - 1 + fy * reach;
  // shaft
  pxLine(ctx, sx, sy, tx, ty, 1, '#b8a878');
  pxLine(ctx, sx + 1, sy, tx + 1, ty, 1, '#6e5c3a');
  // crossbar and three prongs
  pxLine(ctx, tx + px * 2, ty + py * 2, tx - px * 2, ty - py * 2, 1, L.metal);
  pxLine(ctx, tx, ty, tx + fx * 4, ty + fy * 4, 1, el.light);
  for (const s of [-1, 1]) {
    pxLine(ctx, tx + px * 2 * s, ty + py * 2 * s,
      tx + px * 3 * s + fx * 3, ty + py * 3 * s + fy * 3, 1, el.color);
  }
  // thrust wake
  if (swinging && atk.dur > 0) {
    const k = Math.min(1, atk.t / atk.dur);
    ctx.globalAlpha = (1 - k) * 0.5;
    pxLine(ctx, tx, ty, tx + fx * 8, ty + fy * 8, 1, el.light);
    ctx.globalAlpha = 1;
  }
  tierSpark(ctx, tx + fx * 4, ty + fy * 4, el, p.tier, time);
}

function drawBow(ctx, x, y, el, L, time, p, a, swinging) {
  const fx = Math.cos(a), fy = Math.sin(a);
  const sx = -fy, sy = fx; // side
  const hx = x + fx * 4, hy = y - 1 + fy * 4;
  let tipAx = hx, tipAy = hy, tipBx = hx, tipBy = hy;
  // curved limbs: tips trail back, grip bulges forward
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    const bulge = (1 - Math.abs(t)) * 2;
    const bx = hx + sx * t * 6 + fx * bulge;
    const by = hy + sy * t * 6 + fy * bulge;
    pxRect(ctx, bx, by, 1, 1, i === 0 ? L.metal : L.metalD);
    if (i === -3) { tipAx = bx; tipAy = by; }
    if (i === 3) { tipBx = bx; tipBy = by; }
  }
  const atk = p.atk;
  if (swinging && atk.dur > 0) {
    const k = Math.min(1, atk.t / atk.dur);
    const pull = Math.sin(Math.min(1, k / 0.5) * Math.PI * 0.5) * 5;
    const mx = (tipAx + tipBx) / 2 - fx * pull;
    const my = (tipAy + tipBy) / 2 - fy * pull;
    // drawn string
    pxLine(ctx, tipAx, tipAy, mx, my, 1, L.trim);
    pxLine(ctx, mx, my, tipBx, tipBy, 1, L.trim);
    // nocked arrow, then its streak
    const ax = mx + fx * (6 + k * 10), ay = my + fy * (6 + k * 10);
    pxLine(ctx, mx, my, ax, ay, 1, BONE);
    pxRect(ctx, ax, ay, 1, 1, el.light);
    if (k > 0.5) {
      ctx.globalAlpha = Math.max(0, 1 - k) * 0.8;
      pxLine(ctx, ax, ay, ax + fx * 14, ay + fy * 14, 1, el.light);
      ctx.globalAlpha = 1;
    }
    if (p.tier >= 2) pxRect(ctx, ax + fx * 2, ay + fy * 2, 1, 1, el.glow);
  } else {
    pxLine(ctx, tipAx, tipAy, tipBx, tipBy, 1, L.trim);
  }
  tierSpark(ctx, hx, hy, el, p.tier, time);
}

// ---------------------------------------------------------------- enemies

const ENEMY_LOOK = {
  imp: { body: '#c8452f', dark: '#6e1d17', light: '#ff9a5e', eye: '#ffd24a' },
  brute: { body: '#8a5a3c', dark: '#432a1c', light: '#d29a6a', eye: '#ffb03a' },
  wisp: { body: '#3f7f9e', dark: '#1d3a4a', light: '#8fe0ff', eye: '#d8fbff' },
  shade: { body: '#5a4470', dark: '#2a1c38', light: '#b38ad8', eye: '#ff7ad8' },
};

// Unknown types still get a deliberate silhouette, never the imp's colours.
const RIFT_LOOK = { body: '#6a6070', dark: '#332c3a', light: '#9a90a8', eye: '#ffd24a' };

export function drawEnemy(ctx, e, time) {
  const L = ENEMY_LOOK[e.type] || RIFT_LOOK;
  const r = Math.max(3, e.r || 6);
  const seed = e.seed || 0;
  const floaty = e.type === 'wisp' || e.type === 'shade';
  const bob = Math.sin(time * 5 + seed) * (floaty ? 1.5 : 0.5);
  const rec = Math.min(1, (e.hitT || 0) * 10);
  const x = Math.round(e.x + Math.max(-5, Math.min(5, (e.kx || 0) * 0.035)) * rec);
  const y = Math.round(e.y + bob);
  const face = e.face || 1;

  shadow(ctx, x, Math.round(e.y + r + 2), r + (e.type === 'brute' ? 3 : 0), 2, floaty ? 0.3 : 0.42);

  if (e.hitT > 0) {
    const k = Math.min(1, e.hitT * 8);
    ctx.globalAlpha = k * 0.85;
    pxRing(ctx, x, y, r + 1, '#ffe0c0');
    pxRing(ctx, x, y, r + 2, '#ffa860');
    ctx.globalAlpha = 1;
  }

  if (e.type === 'wisp') drawWisp(ctx, x, y, r, L, time, seed);
  else if (e.type === 'brute') drawBrute(ctx, x, y, r, L, time, seed, face);
  else if (e.type === 'shade') drawShade(ctx, x, y, r, L, time, seed, face);
  else if (e.type === 'imp') drawImp(ctx, x, y, r, L, time, seed, face);
  else drawRiftling(ctx, x, y, r, L, time, seed, face);

  // telegraph glow
  if (e.st === 'wind' && e.atk) {
    const wind = e.atk.wind || 0.6;
    const k = Math.min(1, (e.t || 0) / wind);
    const blink = k > 0.6 && Math.floor(time * 20) % 2 === 0;
    ctx.globalAlpha = 0.22 + k * 0.55;
    pxRing(ctx, x, y, r + 4 + (blink ? 2 : 0), blink ? '#fff' : L.eye);
    // tick toward where the blow will land
    if (e.atk.ang != null) {
      const aa = e.atk.ang;
      const dd = r + 8 + k * 6;
      pxLine(ctx, x + Math.cos(aa) * (r + 2), y + Math.sin(aa) * (r + 2),
        x + Math.cos(aa) * dd, y + Math.sin(aa) * dd, blink ? 2 : 1, L.eye);
    }
    ctx.globalAlpha = 1;
  }
  if (e.st === 'stagger') {
    const sy = y - r - 9;
    const wob = Math.round(Math.sin(time * 8 + seed) * 2);
    pxRect(ctx, x - 3 + wob, sy, 1, 2, '#ffe28a');
    pxRect(ctx, x + 2 - wob, sy - 1, 1, 1, '#ffe28a');
    pxRect(ctx, x + wob, sy - 3, 1, 1, '#ffe28a');
  }

  // hp bar when hurt
  if (e.hp < e.maxHp && e.hp > 0) {
    const w = Math.max(10, Math.round(r * 2.2));
    const x0 = x - (w >> 1);
    const y0 = y - r - 5;
    pxRect(ctx, x0 - 1, y0 - 1, w + 2, 4, 'rgba(10,6,12,0.8)');
    pxRect(ctx, x0, y0, w, 2, '#1a0d12');
    const hpColor = e.type === 'brute' ? '#ffb03a'
      : e.type === 'wisp' ? '#8fe0ff'
        : e.type === 'shade' ? '#c07aff' : '#ff5d6c';
    pxRect(ctx, x0, y0, Math.max(0, Math.round((e.hp / Math.max(1, e.maxHp)) * w)), 1, hpColor);
    if (e.maxPoise && e.poise < e.maxPoise) {
      pxRect(ctx, x0, y0 + 1, Math.max(0, Math.round((e.poise / e.maxPoise) * w)), 1, '#8fd8ff');
    }
  }
}

// Imp: small horned fiend, hunched, claws forward.
function drawImp(ctx, x, y, r, L, time, seed, face) {
  const w = Math.max(4, Math.round(r * 0.9));
  const h = Math.max(4, Math.round(r * 0.8));
  // hunched body
  pxRect(ctx, x - w, y - h, w * 2, h + 3, L.dark);
  pxRect(ctx, x - w + 1, y - h + 1, w * 2 - 2, h + 1, L.body);
  pxRect(ctx, x - 2, y - 1, 4, 2, L.light);
  // legs
  pxRect(ctx, x - 3, y + 3, 2, 3, L.dark);
  pxRect(ctx, x + 1, y + 3, 2, 3, L.dark);
  // low head, pushed toward the facing side
  pxRect(ctx, x - 3 + face, y - h - 3, 6, 4, L.dark);
  pxRect(ctx, x - 2 + face, y - h - 2, 4, 2, L.body);
  // horns
  pxRect(ctx, x - 4 + face, y - h - 5, 1, 3, L.light);
  pxRect(ctx, x + 3 + face, y - h - 5, 1, 3, L.light);
  // eyes
  pxRect(ctx, x - 2 + face, y - h - 1, 1, 1, L.eye);
  pxRect(ctx, x + 1 + face, y - h - 1, 1, 1, L.eye);
  // arms and snapping claws
  const claw = Math.sin(time * 9 + seed) > 0 ? 1 : 0;
  pxRect(ctx, x - w - 1, y - 2, 2, 3, L.dark);
  pxRect(ctx, x + w, y - 2, 2, 3, L.dark);
  pxRect(ctx, x - w - 2, y - 1 + claw, 3, 1, L.light);
  pxRect(ctx, x + w, y - 1 - claw, 3, 1, L.light);
  // tail
  pxRect(ctx, x - w - 1 - face, y + 2, 2, 1, L.dark);
}

// Brute: a slab of a body, tiny sunken head, huge shoulders, a club.
function drawBrute(ctx, x, y, r, L, time, seed, face) {
  const w = r - 1;
  // legs
  pxRect(ctx, x - 6, y + 5, 5, 5, L.dark);
  pxRect(ctx, x + 1, y + 5, 5, 5, L.dark);
  pxRect(ctx, x - 7, y + 9, 6, 2, L.body);
  pxRect(ctx, x + 1, y + 9, 6, 2, L.body);
  // torso: heavy slab
  pxRect(ctx, x - w + 2, y - r + 1, w * 2 - 4, r + 6, L.dark);
  pxRect(ctx, x - w + 3, y - r + 2, w * 2 - 6, r + 3, L.body);
  pxRect(ctx, x - 5, y - 6, 10, 5, L.light);
  pxRect(ctx, x - 4, y + 1, 8, 2, L.dark);
  // massive shoulders
  pxRect(ctx, x - w - 1, y - r, 5, 6, L.dark);
  pxRect(ctx, x + w - 4, y - r, 5, 6, L.dark);
  pxRect(ctx, x - w, y - r + 1, 3, 4, L.light);
  pxRect(ctx, x + w - 3, y - r + 1, 3, 4, L.light);
  // small head sunk between the shoulders
  pxRect(ctx, x - 3, y - r - 1, 6, 4, L.dark);
  pxRect(ctx, x - 2, y - r, 4, 2, L.body);
  pxRect(ctx, x - 2, y - r + 1, 1, 1, L.eye);
  pxRect(ctx, x + 1, y - r + 1, 1, 1, L.eye);
  // club arm
  const swing = Math.sin(time * 4 + seed) * 1;
  pxRect(ctx, x + w + 1, y - 3, 3, 6, L.dark);
  pxLine(ctx, x + w + 2, y - 1, x + w + 8, y - r + 2 + swing, 2, '#4a3a2a');
  pxCircle(ctx, x + w + 9, y - r + 1 + swing, 3, '#6a5440');
  pxRect(ctx, x + w + 8, y - r + swing, 1, 1, '#8a7050');
}

// Wisp: a floating orb with a halo, eyes and trailing motes.
function drawWisp(ctx, x, y, r, L, time, seed) {
  const fl = Math.sin(time * 7 + seed);
  const rr = Math.max(3, Math.round(r * 0.8));
  // trailing wisps
  for (let i = 0; i < 3; i++) {
    const wx = x + Math.round(Math.sin(time * 4 + seed + i * 1.7) * 2);
    pxRect(ctx, wx, y + rr + i * 2, 1, 2, i === 0 ? L.body : L.dark);
  }
  // orb
  pxCircle(ctx, x, y, rr, L.dark);
  pxCircle(ctx, x, y - 1, rr - 1, L.body);
  pxCircle(ctx, x, y - 2, Math.max(1, rr - 3), L.light);
  // halo
  pxRing(ctx, x, y, rr + 2 + (fl > 0 ? 1 : 0), L.light);
  // eyes
  pxRect(ctx, x - 2, y - 1, 1, 1, L.eye);
  pxRect(ctx, x + 2, y - 1, 1, 1, L.eye);
  // orbiting mote
  const ma = time * 3 + seed;
  pxRect(ctx, x + Math.cos(ma) * (rr + 3), y + Math.sin(ma) * (rr + 3), 1, 1, L.eye);
}

// Shade: tall tattered wraith, void face, floating shards.
function drawShade(ctx, x, y, r, L, time, seed, face) {
  const h = r + 5;
  // hood
  pxRect(ctx, x - 3, y - h, 6, 5, L.dark);
  pxRect(ctx, x - 2, y - h + 1, 4, 3, L.body);
  // void face
  pxRect(ctx, x - 1, y - h + 2, 3, 2, '#0a0610');
  pxRect(ctx, x - 1, y - h + 2, 1, 1, L.eye);
  pxRect(ctx, x + 1, y - h + 2, 1, 1, L.eye);
  // shoulders and robe
  pxRect(ctx, x - 4, y - h + 5, 8, 2, L.dark);
  pxRect(ctx, x - 3, y - h + 6, 6, 8, L.dark);
  pxRect(ctx, x - 2, y - h + 7, 4, 6, L.body);
  // tattered tail
  for (let i = -1; i <= 1; i++) {
    const wob = Math.round(Math.sin(time * 4 + seed + i * 2) * 1);
    pxRect(ctx, x + i * 2 + wob, y + 2, 1, 4 - Math.abs(i), L.dark);
  }
  // long claw
  pxLine(ctx, x + 3, y - 3, x + 7 + face, y - 7, 1, L.light);
  // drifting shard
  const sa = time * 2 + seed;
  pxRect(ctx, x + Math.cos(sa) * 7, y - 2 + Math.sin(sa) * 4, 1, 1, L.eye);
}

// Fallback: a neutral riftling so an unknown type never reads as an imp.
function drawRiftling(ctx, x, y, r, L, time, seed, face) {
  const w = Math.max(4, Math.round(r * 0.8));
  const bob = Math.sin(time * 6 + seed) > 0 ? 1 : 0;
  pxDiamond(ctx, x, y, w, w + 2, L.dark);
  pxDiamond(ctx, x, y - 1, Math.max(2, w - 1), w, L.body);
  pxCircle(ctx, x, y - 2, 1, L.light);
  pxRect(ctx, x - 2, y - 3, 1, 1, L.eye);
  pxRect(ctx, x + 2, y - 3, 1, 1, L.eye);
  pxRect(ctx, x - w - 1, y - 1 + bob, 2, 1, L.light);
  pxRect(ctx, x + w, y - 1 - bob, 2, 1, L.light);
}
