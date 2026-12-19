// Pixel-art helpers and procedural character drawing.
// Everything here draws on the 640x360 art grid with whole-pixel rects.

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

const SKIN = '#e8cfae';
const SKIN_D = '#b98d6b';

export function drawPlayer(ctx, p, time) {
  const el = ELEMENTS[p.element] || ELEMENTS.fire;
  const bob = p.moving ? Math.sin(time * 10) * 0.7 : Math.sin(time * 3) * 0.4;
  const x = Math.round(p.x);
  const y = Math.round(p.y + bob);

  shadow(ctx, x, y + 7, 6, 2, 0.45);

  // dash after-images
  for (const t of p.trail) {
    ctx.globalAlpha = Math.max(0, t.life / t.max) * 0.3;
    pxDiamond(ctx, Math.round(t.x), Math.round(t.y), 5, 7, el.dark);
    ctx.globalAlpha = 1;
  }

  if (p.iframes > 0 && Math.floor(p.iframes * 30) % 2 === 0) ctx.globalAlpha = 0.55;

  // cloak / body
  pxDiamond(ctx, x, y, 7, 9, el.dark);
  pxDiamond(ctx, x, y - 1, 5, 7, el.color);
  // shoulder mantle
  pxLine(ctx, x - 4, y - 4, x + 4, y - 4, 2, el.light);
  // head + hood
  pxCircle(ctx, x, y - 8, 2.6, SKIN);
  pxRect(ctx, x - 2, y - 11, 5, 2, el.dark);
  pxRect(ctx, x - 3, y - 9, 1, 3, el.dark);
  pxRect(ctx, x + 3, y - 9, 1, 3, el.dark);
  // eyes
  pxRect(ctx, x - 1, y - 8, 1, 1, '#1a1420');
  pxRect(ctx, x + 1, y - 8, 1, 1, '#1a1420');
  // element core
  const pulse = 0.7 + Math.sin(time * 6) * 0.3;
  pxCircle(ctx, x, y - 2, 1.6, el.glow);
  if (pulse > 0.8) pxCircle(ctx, x, y - 2, 0.7, '#fff');

  // hero accent
  if (p.heroId === 'ember') {
    const fl = Math.sin(time * 12) > 0 ? 1 : 0;
    pxRect(ctx, x - 1, y - 13 - fl, 2, 2, el.light);
    pxRect(ctx, x, y - 15 - fl, 1, 2, '#fff2c0');
  } else if (p.heroId === 'tide') {
    pxRect(ctx, x - 4, y - 10, 8, 1, el.light);
    pxRect(ctx, x - 2, y - 12, 4, 2, el.dark);
  } else if (p.heroId === 'gale') {
    pxLine(ctx, x - 5, y - 6, x - 9, y - 2, 1, el.light);
    pxLine(ctx, x - 5, y - 4, x - 10, y + 1, 1, el.dark);
  }

  // weapon, per family
  const atk = p.atk;
  const swinging = atk && atk.t >= 0;
  if (p.wtype === 'bow') {
    const a = p.dirAngle;
    const side = a + Math.PI / 2;
    for (let i = -2; i <= 2; i++) {
      const aa = side + i * 0.22;
      pxRect(ctx, x + Math.cos(aa) * 6, y - 1 + Math.sin(aa) * 6, 1, 1, '#8a6a3a');
    }
    pxLine(ctx, x + Math.cos(side) * 6, y - 1 + Math.sin(side) * 6,
      x - Math.cos(side) * 6, y - 1 - Math.sin(side) * 6, 1, '#d8c8a0');
    if (swinging) {
      const k = Math.min(1, atk.t / atk.dur);
      if (k < 0.7) {
        pxLine(ctx, x + Math.cos(a) * 4, y - 1 + Math.sin(a) * 4,
          x + Math.cos(a) * (10 + k * 10), y - 1 + Math.sin(a) * (10 + k * 10), 1, el.light);
        ctx.globalAlpha = 0.5 * (1 - k);
        pxLine(ctx, x, y - 1, x + Math.cos(a) * 22, y - 1 + Math.sin(a) * 22, 1, '#fff');
        ctx.globalAlpha = 1;
      }
    }
  } else if (p.wtype === 'spear') {
    const a = swinging ? atk.angle : p.dirAngle;
    const k = swinging ? Math.min(1, atk.t / atk.dur) : 0;
    const reach = 11 + (swinging ? Math.sin(k * Math.PI) * 16 : 0);
    pxLine(ctx, x - Math.cos(a) * 3, y - 1 - Math.sin(a) * 3,
      x + Math.cos(a) * reach, y - 1 + Math.sin(a) * reach, 1, '#c8b890');
    pxLine(ctx, x + Math.cos(a) * reach, y - 1 + Math.sin(a) * reach,
      x + Math.cos(a) * (reach + 4), y - 1 + Math.sin(a) * (reach + 4), 2, el.glow);
  } else if (swinging) {
    const k = Math.min(1, atk.t / atk.dur);
    const a = atk.angle - 1.15 + k * 2.3;
    const len = 15 - k * 3;
    for (let i = 0; i < 5; i++) {
      const aa = a - i * 0.13;
      ctx.globalAlpha = (1 - i / 5) * 0.7;
      pxLine(ctx, x + Math.cos(aa) * 4, y - 2 + Math.sin(aa) * 4,
        x + Math.cos(aa) * len, y - 2 + Math.sin(aa) * len, 2 - (i > 2 ? 1 : 0), el.light);
    }
    ctx.globalAlpha = 1;
  } else {
    const a = p.dirAngle + 0.9;
    pxLine(ctx, x + Math.cos(a) * 3, y - 1 + Math.sin(a) * 3,
      x + Math.cos(a) * 10, y - 1 + Math.sin(a) * 10, 1, '#cfd6e6');
    pxLine(ctx, x + Math.cos(a) * 10, y - 1 + Math.sin(a) * 10,
      x + Math.cos(a) * 12, y - 1 + Math.sin(a) * 12, 2, el.glow);
  }

  // hurt flash
  if (p.hurtT > 0) {
    ctx.globalAlpha = Math.min(0.8, p.hurtT * 8);
    pxDiamond(ctx, x, y, 7, 9, '#ff6d7a');
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 1;
}

const ENEMY_LOOK = {
  imp: { body: '#c8452f', dark: '#6e1d17', light: '#ff9a5e', eye: '#ffd24a' },
  brute: { body: '#8a5a3c', dark: '#432a1c', light: '#d29a6a', eye: '#ffb03a' },
  wisp: { body: '#3f7f9e', dark: '#1d3a4a', light: '#8fe0ff', eye: '#d8fbff' },
  shade: { body: '#5a4470', dark: '#2a1c38', light: '#b38ad8', eye: '#ff7ad8' },
};

export function drawEnemy(ctx, e, time) {
  const L = ENEMY_LOOK[e.type] || ENEMY_LOOK.imp;
  const x = Math.round(e.x);
  const y = Math.round(e.y + Math.sin(time * 5 + e.seed) * (e.type === 'wisp' ? 1.5 : 0.5));
  shadow(ctx, x, y + e.r + 2, e.r, 2, 0.42);

  if (e.hitT > 0) {
    ctx.globalAlpha = 0.75;
    pxCircle(ctx, x, y, e.r + 2, '#ffe0c0');
    ctx.globalAlpha = 1;
  }

  if (e.type === 'wisp') {
    const fl = Math.sin(time * 7 + e.seed);
    pxCircle(ctx, x, y, 4, L.dark);
    pxCircle(ctx, x, y, 3, L.body);
    pxCircle(ctx, x, y, 1.6, L.light);
    pxRing(ctx, x, y, 5 + (fl > 0 ? 1 : 0), L.light);
    pxRect(ctx, x - 2, y - 1, 1, 1, L.eye);
    pxRect(ctx, x + 2, y - 1, 1, 1, L.eye);
  } else if (e.type === 'brute') {
    pxRect(ctx, x - 8, y - 8, 16, 14, L.dark);
    pxRect(ctx, x - 6, y - 7, 12, 11, L.body);
    pxRect(ctx, x - 6, y - 10, 4, 3, L.light);
    pxRect(ctx, x + 2, y - 10, 4, 3, L.light);
    pxRect(ctx, x - 4, y - 5, 2, 2, L.eye);
    pxRect(ctx, x + 3, y - 5, 2, 2, L.eye);
    pxRect(ctx, x - 9, y - 4, 3, 7, L.dark);
    pxRect(ctx, x + 7, y - 4, 3, 7, L.dark);
    // club
    pxLine(ctx, x + 9, y - 2, x + 13, y - 8, 3, '#4a3a2a');
    pxCircle(ctx, x + 14, y - 9, 3, '#6a5440');
  } else if (e.type === 'shade') {
    pxDiamond(ctx, x, y, 5, 8, L.dark);
    pxDiamond(ctx, x, y - 1, 3, 6, L.body);
    pxCircle(ctx, x, y - 7, 2.4, L.light);
    pxRect(ctx, x - 2, y - 7, 1, 1, L.eye);
    pxRect(ctx, x + 1, y - 7, 1, 1, L.eye);
  } else {
    // imp: horned little fiend
    pxRect(ctx, x - 5, y - 4, 10, 8, L.dark);
    pxRect(ctx, x - 4, y - 5, 8, 7, L.body);
    pxRect(ctx, x - 5, y - 8, 2, 3, L.light);
    pxRect(ctx, x + 3, y - 8, 2, 3, L.light);
    pxRect(ctx, x - 3, y - 3, 2, 2, L.eye);
    pxRect(ctx, x + 2, y - 3, 2, 2, L.eye);
    pxRect(ctx, x - 6, y - 2, 2, 4, L.dark);
    pxRect(ctx, x + 4, y - 2, 2, 4, L.dark);
    // claws
    pxRect(ctx, x - 7, y + 2, 2, 2, L.light);
    pxRect(ctx, x + 5, y + 2, 2, 2, L.light);
  }

  // telegraph glow
  if (e.st === 'wind') {
    const k = e.t / (e.atk && e.atk.wind || 0.6);
    const blink = k > 0.6 && Math.floor(time * 20) % 2 === 0;
    ctx.globalAlpha = 0.25 + k * 0.5;
    pxRing(ctx, x, y, e.r + 4 + (blink ? 2 : 0), blink ? '#fff' : L.eye);
    ctx.globalAlpha = 1;
  }
  if (e.st === 'stagger') {
    pxRect(ctx, x - 2, y - e.r - 8, 1, 2, '#ffe28a');
    pxRect(ctx, x + 2, y - e.r - 9, 1, 1, '#ffe28a');
    pxRect(ctx, x, y - e.r - 11, 1, 1, '#ffe28a');
  }

  // hp bar when hurt
  if (e.hp < e.maxHp && e.hp > 0) {
    const w = Math.max(8, Math.round(e.r * 2));
    const x0 = x - (w >> 1);
    const y0 = y - e.r - 6;
    pxRect(ctx, x0, y0, w, 2, '#1a0d12');
    pxRect(ctx, x0, y0, Math.max(0, Math.round((e.hp / e.maxHp) * w)), 1, e.type === 'brute' ? '#ffb03a' : '#ff5d6c');
    if (e.poise < e.maxPoise) pxRect(ctx, x0, y0 + 1, Math.max(0, Math.round((e.poise / e.maxPoise) * w)), 1, '#8fd8ff');
  }
}
