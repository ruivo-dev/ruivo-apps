// HUD, world text and menus. Drawn at full 1920x1080 resolution, unlit, on top
// of everything. World coordinates are multiplied by PX here.

import { SW, SH, PX, DEPTHS } from './config.js';
import { ELEMENTS } from './elements.js';
import { BOONS } from './boons.js';
import { HEROES, HERO_ORDER } from './heroes.js';
import { drawPlayer } from './art.js';
import { drawDoorChoices } from './doors.js';

const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';

function text(ctx, str, x, y, size, color, align = 'left', weight = '700') {
  ctx.font = `${weight} ${size}px ${MONO}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, size * 0.16);
  ctx.strokeStyle = 'rgba(4,6,10,0.85)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, maxW, size) {
  ctx.font = `600 ${size}px ${MONO}`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

const RARITY = { common: '#9aa8c8', rare: '#6fd0ff', element: '#ffcf6d', epic: '#d78aff' };

export function drawHUD(ctx, world) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (world.mode === 'select' || !world.player) {
    drawSelect(ctx, world);
    ctx.restore();
    return;
  }
  const p = world.player;

  // ---- floating world text (damage numbers, status words)
  for (const t of world.texts) {
    const k = Math.max(0, t.life / t.max);
    ctx.globalAlpha = Math.min(1, k * 2);
    text(ctx, t.str, t.x * PX, t.y * PX, (t.size || 5) * PX, t.color, 'center');
  }
  ctx.globalAlpha = 1;

  // ---- health
  const hx = 48, hy = 44, hw = 340, hh = 16;
  ctx.fillStyle = 'rgba(6,8,14,0.75)';
  ctx.fillRect(hx - 4, hy - 4, hw + 8, hh + 8);
  ctx.fillStyle = '#2a1a24';
  ctx.fillRect(hx, hy, hw, hh);
  // lag trail
  ctx.fillStyle = '#f3d9b0';
  ctx.fillRect(hx, hy, Math.max(0, (world.hpLag / p.maxHp) * hw), hh);
  const hpK = Math.max(0, p.hp / p.maxHp);
  const g = ctx.createLinearGradient(hx, 0, hx + hw, 0);
  g.addColorStop(0, '#ff4d5e');
  g.addColorStop(1, '#ff8a5c');
  ctx.fillStyle = g;
  ctx.fillRect(hx, hy, hpK * hw, hh);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(hx, hy, hpK * hw, 4);
  text(ctx, `${Math.ceil(p.hp)} / ${p.maxHp}`, hx + hw / 2, hy + hh / 2 + 1, 12, '#1a0d12', 'center');

  // ---- element orb
  const el = ELEMENTS[p.element] || ELEMENTS.fire;
  const ox = hx + hw + 44, oy = hy + 8;
  ctx.fillStyle = 'rgba(6,8,14,0.75)';
  ctx.beginPath(); ctx.arc(ox, oy, 26, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = el.color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(ox, oy, 22, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = el.glow;
  ctx.beginPath(); ctx.arc(ox, oy, 12 + Math.sin(world.time * 5) * 2, 0, Math.PI * 2); ctx.fill();
  text(ctx, el.name.toUpperCase() + (p.infuse ? ` + ${ELEMENTS[p.infuse].name.toUpperCase()}` : ''), ox, oy + 40, 10, el.light, 'center');
  text(ctx, p.weaponName.toUpperCase(), ox, oy + 54, 8, '#8c98b8', 'center');
  if (p.infuse) {
    ctx.fillStyle = ELEMENTS[p.infuse].color;
    ctx.beginPath(); ctx.arc(ox + 20, oy - 15, 4, 0, Math.PI * 2); ctx.fill();
  }

  // ---- dash pips
  for (let i = 0; i < p.dash.max; i++) {
    const x = hx + 8 + i * 26, y = hy + 34;
    const full = i < p.dash.charges;
    ctx.fillStyle = full ? '#8fd8ff' : '#25303f';
    ctx.beginPath();
    ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y);
    ctx.closePath(); ctx.fill();
  }

  // ---- cast cooldown
  const cx = hx + 8 + p.dash.max * 26 + 20, cy = hy + 34;
  const ck = 1 - Math.max(0, p.castCd) / ((ELEMENTS[p.element] || ELEMENTS.fire).cast.cd * p.stats.castCdMul);
  ctx.strokeStyle = '#25303f'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx + 8, cy, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = el.color;
  ctx.beginPath(); ctx.arc(cx + 8, cy, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ck); ctx.stroke();
  text(ctx, 'K', cx + 8, cy + 1, 10, '#c8d4ee', 'center');

  // ---- depth / room info
  text(ctx, `DEPTH ${world.depth}`, SW - 48, 44, 18, '#dfe7ff', 'right');
  text(ctx, (DEPTHS[Math.min(DEPTHS.length - 1, world.depth - 1)] || '').toUpperCase(), SW - 48, 68, 11, '#7f8db0', 'right');
  text(ctx, `FOES ${world.enemies.filter((e) => !e.dead).length + (world.chamber.pending.length || 0)}`, SW - 48, 92, 11, '#7f8db0', 'right');

  // ---- boss bar
  if (world.boss && !world.boss.dead) {
    const b = world.boss;
    const bw = 640, bh = 14, bx = (SW - bw) / 2, by = 112;
    ctx.fillStyle = 'rgba(6,8,14,0.8)';
    ctx.fillRect(bx - 6, by - 30, bw + 12, bh + 44);
    text(ctx, 'RIFT WARDEN', SW / 2, by - 14, 16, '#e0c8ff', 'center');
    text(ctx, `PHASE ${b.phase}`, bx + bw, by - 14, 11, '#9a86b8', 'right');
    ctx.fillStyle = '#2a1a34';
    ctx.fillRect(bx, by, bw, bh);
    const k = Math.max(0, b.hp / b.maxHp);
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    g.addColorStop(0, '#8a5cff'); g.addColorStop(0.6, '#d86aff'); g.addColorStop(1, '#ff8a5c');
    ctx.fillStyle = g;
    ctx.fillRect(bx, by, k * bw, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(bx, by, k * bw, 4);
    ctx.fillStyle = '#0a0610';
    for (const f of [0.33, 0.66]) ctx.fillRect(bx + bw * f, by, 2, bh);
  }

  // ---- combo
  if (world.combo > 1) {
    text(ctx, `x${world.combo}`, SW - 60, 150, 30, '#ffe28a', 'right');
    text(ctx, 'COMBO', SW - 60, 176, 10, '#b9a06a', 'right');
  }

  // ---- banner
  if (world.chamber.banner > 0 && !world.doorState && !world.choice) {
    const k = Math.min(1, world.chamber.banner);
    ctx.globalAlpha = Math.min(1, k * 1.5);
    const wid = 3 + (1 - k) * 8;
    text(ctx, [...world.chamber.bannerText].join(''.padEnd(wid, ' ')), SW / 2, 190, 34, '#e8dcc0', 'center');
    ctx.globalAlpha = 1;
  }

  // ---- low health vignette handled in composite; a heartbeat word here
  if (p.hp > 0 && p.hp / p.maxHp < 0.3) {
    const beat = Math.abs(Math.sin(world.time * 4));
    ctx.globalAlpha = 0.4 + beat * 0.4;
    text(ctx, 'LOW', SW / 2, SH - 90, 14, '#ff4d5e', 'center');
    ctx.globalAlpha = 1;
  }

  if (world.choice) drawBoons(ctx, world);
  if (world.doorState) drawDoorChoices(ctx, world.doorState, world, world.clock);
  if (world.chamber && world.chamber.state === 'rest') drawRest(ctx, world);
  if (world.chamber && world.chamber.state === 'shop') drawShop(ctx, world);
  if (world.paused) drawPause(ctx, world);
  if (world.dead) drawDeath(ctx, world);

  ctx.restore();
}

function drawBoons(ctx, world) {
  ctx.fillStyle = 'rgba(4,6,10,0.72)';
  ctx.fillRect(0, 0, SW, SH);
  text(ctx, 'CHOOSE A BOON', SW / 2, 210, 30, '#f0e6cc', 'center');
  text(ctx, 'PRESS 1 · 2 · 3', SW / 2, 246, 12, '#8c98b8', 'center');

  const n = world.choice.length;
  const cw = 300, ch = 380, gap = 36;
  const total = n * cw + (n - 1) * gap;
  const x0 = (SW - total) / 2;
  for (let i = 0; i < n; i++) {
    const b = world.choice[i];
    const x = x0 + i * (cw + gap);
    const y = 300;
    const rc = RARITY[b.rarity] || '#9aa8c8';
    ctx.fillStyle = 'rgba(12,16,26,0.95)';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = rc;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    ctx.fillStyle = rc;
    ctx.globalAlpha = 0.12;
    ctx.fillRect(x, y, cw, 6);
    ctx.globalAlpha = 1;

    text(ctx, String(i + 1), x + cw / 2, y + 44, 30, rc, 'center');
    text(ctx, b.name.toUpperCase(), x + cw / 2, y + 96, 18, '#f0e6cc', 'center');
    text(ctx, b.rarity.toUpperCase(), x + cw / 2, y + 126, 10, rc, 'center');

    let ly = y + 180;
    for (const line of wrap(ctx, b.desc, cw - 56, 14)) {
      text(ctx, line, x + cw / 2, ly, 14, '#b8c2dc', 'center', '500');
      ly += 24;
    }
  }
}

function drawPause(ctx, world) {
  ctx.fillStyle = 'rgba(4,6,10,0.78)';
  ctx.fillRect(0, 0, SW, SH);
  text(ctx, 'PAUSED', SW / 2, SH / 2 - 120, 46, '#f0e6cc', 'center');
  text(ctx, `${world.hero ? world.hero.name : ''} · ${world.player.weaponName.toUpperCase()} · DEPTH ${world.depth}`, SW / 2, SH / 2 - 80, 13, '#8c98b8', 'center');
  const lines = [
    'WASD / ARROWS   move',
    'J               attack (3-hit chain)',
    'K               elemental cast',
    'SPACE / SHIFT   dash (i-frames)',
    '1 · 2 · 3       pick a boon',
    'ESC             resume',
  ];
  lines.forEach((l, i) => text(ctx, l, SW / 2, SH / 2 - 40 + i * 34, 15, '#a9b6d4', 'center', '500'));
  text(ctx, `BOONS: ${world.runBoons.length ? world.runBoons.join(' · ') : 'none yet'}`, SW / 2, SH / 2 + 190, 12, '#6c7893', 'center', '500');
}

function drawDeath(ctx, world) {
  ctx.fillStyle = 'rgba(10,2,6,0.78)';
  ctx.fillRect(0, 0, SW, SH);
  text(ctx, 'YOU FELL', SW / 2, SH / 2 - 90, 52, '#ff5d6c', 'center');
  text(ctx, `${world.hero ? world.hero.name + ' · ' : ''}DEPTH ${world.depth} · ${world.player.kills} SLAIN`, SW / 2, SH / 2 - 30, 18, '#d8b0b8', 'center');
  text(ctx, `+${world.embersEarned} EMBERS BANKED`, SW / 2, SH / 2 + 10, 16, '#ffcf6d', 'center');
  text(ctx, 'PRESS R TO RISE AGAIN · ESC FOR THE THRESHOLD', SW / 2, SH / 2 + 80, 18, '#f0e6cc', 'center');
}

const PREVIEW_CACHE = {};

function heroPreview(ctx, hero, x, y, w, h) {
  let c = PREVIEW_CACHE[hero.id];
  if (!c) {
    c = document.createElement('canvas');
    c.width = 32; c.height = 40;
    const cx = c.getContext('2d');
    cx.imageSmoothingEnabled = false;
    const p = {
      x: 16, y: 28, element: hero.element, wtype: hero.wtype, heroId: hero.id,
      tier: 1, moving: 0, dirAngle: 0.5, atk: { t: -1 }, iframes: 0, trail: [], hurtT: 0,
    };
    drawPlayer(cx, p, 0);
    PREVIEW_CACHE[hero.id] = c;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(c, x, y, w, h);
}

function drawRest(ctx, world) {
  ctx.fillStyle = 'rgba(4,6,10,0.6)';
  ctx.fillRect(0, 0, SW, SH);
  text(ctx, 'SANCTUM', SW / 2, 240, 34, '#f0e6cc', 'center');
  text(ctx, 'TAKE ONE', SW / 2, 274, 12, '#8c98b8', 'center');
  const opts = world.chamber.rest.options;
  const cw = 300, gap = 32;
  const total = opts.length * cw + (opts.length - 1) * gap;
  const x0 = (SW - total) / 2;
  opts.forEach((o, i) => {
    const x = x0 + i * (cw + gap), y = 330;
    ctx.fillStyle = 'rgba(12,16,26,0.95)';
    ctx.fillRect(x, y, cw, 180);
    ctx.strokeStyle = '#3a4a6a';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, 179);
    text(ctx, String(i + 1), x + cw / 2, y + 36, 24, '#8fd8ff', 'center');
    text(ctx, o.title, x + cw / 2, y + 80, 20, '#f0e6cc', 'center');
    text(ctx, o.desc, x + cw / 2, y + 116, 12, '#b8c2dc', 'center', '500');
  });
}

function drawShop(ctx, world) {
  const shop = world.chamber.shop;
  ctx.fillStyle = 'rgba(4,6,10,0.6)';
  ctx.fillRect(0, 0, SW, SH);
  text(ctx, 'MERCHANT RIFT', SW / 2, 210, 34, '#f0e6cc', 'center');
  text(ctx, `PURSE ${Math.floor(world.embersEarned || 0)}`, SW / 2, 244, 12, '#ffcf6d', 'center');
  const cw = 300, gap = 32;
  const x0 = (SW - (3 * cw + 2 * gap)) / 2;
  shop.stock.forEach((it, i) => {
    const x = x0 + i * (cw + gap), y = 300;
    ctx.fillStyle = 'rgba(12,16,26,0.95)';
    ctx.fillRect(x, y, cw, 240);
    ctx.strokeStyle = it.sold ? '#333a4a' : (world.embersEarned >= it.price ? (RARITY[it.rarity] || '#9aa8c8') : '#5a3038');
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, 239);
    text(ctx, String(i + 1), x + cw / 2, y + 32, 22, '#8fd8ff', 'center');
    text(ctx, it.boon.name.toUpperCase(), x + cw / 2, y + 84, 18, it.sold ? '#4a5266' : '#f0e6cc', 'center');
    text(ctx, it.rarity.toUpperCase(), x + cw / 2, y + 110, 10, RARITY[it.rarity] || '#9aa8c8', 'center');
    let ly = y + 150;
    for (const line of wrap(ctx, it.boon.desc, cw - 56, 12)) {
      text(ctx, line, x + cw / 2, ly, 12, '#b8c2dc', 'center', '500');
      ly += 20;
    }
    text(ctx, it.sold ? 'SOLD' : `${it.price} EMBERS`, x + cw / 2, y + 212, 13, it.sold ? '#4a5266' : '#ffcf6d', 'center');
  });
  text(ctx, 'J / ENTER LEAVE   ·   K REROLL', SW / 2, 600, 12, '#6c7893', 'center');
}

function drawSelect(ctx, world) {
  ctx.fillStyle = 'rgba(4,6,10,0.6)';
  ctx.fillRect(0, 0, SW, SH);

  text(ctx, 'PRIMAL RIFT', SW / 2, 140, 64, '#f0e6cc', 'center');
  text(ctx, 'CHOOSE YOUR RIFTWALKER', SW / 2, 196, 15, '#8c98b8', 'center');

  const cw = 360, ch = 440, gap = 44;
  const total = HERO_ORDER.length * cw + (HERO_ORDER.length - 1) * gap;
  const x0 = (SW - total) / 2;

  HERO_ORDER.forEach((id, i) => {
    const h = HEROES[id];
    const el = ELEMENTS[h.element];
    const x = x0 + i * (cw + gap);
    const y = 290;
    const on = i === world.selectIndex;

    ctx.fillStyle = on ? 'rgba(22,28,44,0.97)' : 'rgba(12,16,26,0.9)';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = on ? el.light : '#2a3346';
    ctx.lineWidth = on ? 3 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    if (on) {
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = el.color;
      ctx.fillRect(x, y, cw, ch);
      ctx.globalAlpha = 1;
    }

    const ex = x + cw / 2, ey = y + 84;
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = el.color;
    ctx.beginPath(); ctx.arc(ex, ey, 62, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    heroPreview(ctx, h, ex - 48, y + 22, 96, 120);

    text(ctx, h.name, x + cw / 2, y + 172, 30, on ? '#fff' : '#c8d0e0', 'center');
    text(ctx, h.title.toUpperCase(), x + cw / 2, y + 198, 10, el.light, 'center');
    text(ctx, `${h.range} · ${h.weapon.toUpperCase()}`, x + cw / 2, y + 220, 10, '#8c98b8', 'center');

    let ly = y + 256;
    for (const line of wrap(ctx, h.blurb, cw - 64, 13)) {
      text(ctx, line, x + cw / 2, ly, 13, '#b8c2dc', 'center', '500');
      ly += 22;
    }

    const bar = (label, val, max, yy, color) => {
      text(ctx, label, x + 40, yy, 9, '#6c7893', 'left');
      ctx.fillStyle = '#1a2232';
      ctx.fillRect(x + 40, yy + 10, cw - 80, 5);
      ctx.fillStyle = color;
      ctx.fillRect(x + 40, yy + 10, (cw - 80) * Math.min(1, val / max), 5);
    };
    bar('VITALITY', h.hp, 130, y + 338, '#ff5d6c');
    bar('MOBILITY', h.speed, 115, y + 370, '#6fd0ff');

    text(ctx, String(i + 1), x + cw / 2, y + ch - 34, 18, on ? el.light : '#5a6888', 'center');
  });

  text(ctx, '← → SELECT   ·   J / ENTER CONFIRM   ·   1 2 3 QUICK PICK', SW / 2, 810, 13, '#6c7893', 'center');
}
