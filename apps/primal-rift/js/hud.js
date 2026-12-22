// HUD, world text and menus. Drawn at full 1920x1080 resolution, unlit, on top
// of everything. World coordinates are multiplied by PX here.

import { SW, SH, PX, DEPTHS } from './config.js';
import { ELEMENTS } from './elements.js';
import { BOONS } from './boons.js';
import { HEROES, HERO_ORDER } from './heroes.js';
import { drawPlayer } from './art.js';
import { drawDoorChoices } from './doors.js';
import { drawCardIcon } from './icons.js';
import { cardArt, artKeyFor, drawCover } from './cardart.js';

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

const RARITY = { common: '#9aa8c8', rare: '#6fd0ff', element: '#ffcf6d', epic: '#d78aff', duo: '#ff8ad8' };

// Shared card furniture: accent ribbon, corner ticks, dark panel.
function cardFrame(ctx, x, y, w, h, accent, selected = false) {
  ctx.strokeStyle = selected ? accent : 'rgba(90,105,140,0.55)';
  ctx.lineWidth = selected ? 3 : 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = accent;
  const t = 10;
  ctx.fillRect(x, y, t, 2); ctx.fillRect(x, y, 2, t);
  ctx.fillRect(x + w - t, y, t, 2); ctx.fillRect(x + w - 2, y, 2, t);
  ctx.fillRect(x, y + h - 2, t, 2); ctx.fillRect(x, y + h - t, 2, t);
  ctx.fillRect(x + w - t, y + h - 2, t, 2); ctx.fillRect(x + w - 2, y + h - t, 2, t);
}

function card(ctx, x, y, w, h, accent, selected = false) {
  ctx.fillStyle = selected ? 'rgba(20,26,40,0.97)' : 'rgba(12,16,26,0.94)';
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = selected ? 0.16 : 0.09;
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, w, 10);
  ctx.globalAlpha = 1;
  cardFrame(ctx, x, y, w, h, accent, selected);
}

function keycap(ctx, n, x, y, color) {
  ctx.fillStyle = 'rgba(6,8,14,0.92)';
  ctx.fillRect(x - 14, y - 14, 28, 28);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 13.5, y - 13.5, 27, 27);
  text(ctx, String(n), x, y + 1, 16, color, 'center');
}

function medallion(ctx, x, y, r, color, inner) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.fillStyle = color;
  ctx.fillRect(-r + 3, -r + 3, (r - 3) * 2, (r - 3) * 2);
  ctx.fillStyle = inner || '#fff';
  ctx.fillRect(-r * 0.4, -r * 0.4, r * 0.8, r * 0.8);
  ctx.restore();
}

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

  // ---- stamina: the cost that makes spam a bad plan
  const sk = p.maxStamina ? Math.max(0, p.stamina / p.maxStamina) : 1;
  ctx.fillStyle = 'rgba(6,8,14,0.75)';
  ctx.fillRect(hx - 4, hy + hh + 2, hw + 8, 10);
  ctx.fillStyle = '#1e2a22';
  ctx.fillRect(hx, hy + hh + 4, hw, 5);
  ctx.fillStyle = p.winded > 0 ? '#ff6d7a' : '#6fe8a0';
  ctx.fillRect(hx, hy + hh + 4, hw * sk, 5);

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
    const x = hx + 8 + i * 26, y = hy + 46;
    const full = i < p.dash.charges;
    ctx.fillStyle = full ? '#8fd8ff' : '#25303f';
    ctx.beginPath();
    ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y);
    ctx.closePath(); ctx.fill();
  }

  // ---- Rift Charge (special/ultimate resource; inert until player.js adds it)
  const charge = p.charge ?? 0;
  const maxCharge = p.maxCharge ?? 100;
  if (maxCharge > 0) {
    const ccw = 150, ccy = hy + 62;
    ctx.fillStyle = '#1a2232';
    ctx.fillRect(hx, ccy, ccw, 6);
    ctx.fillStyle = charge >= maxCharge ? '#fff2b0' : el.color;
    ctx.fillRect(hx, ccy, ccw * Math.min(1, charge / maxCharge), 6);
    text(ctx, 'Q', hx + ccw + 14, ccy + 3, 9, charge >= maxCharge ? '#fff2b0' : '#5a6888', 'center');
  }

  // ---- Death Defiance pips (one revive per run, Hades-style)
  if (p.maxDefiances > 0) {
    const dy = hy + 78;
    for (let i = 0; i < p.maxDefiances; i++) {
      const dx = hx + 7 + i * 15;
      ctx.fillStyle = i < p.defiances ? '#c8a8ff' : '#2a2438';
      ctx.beginPath();
      ctx.moveTo(dx, dy - 5); ctx.lineTo(dx + 5, dy); ctx.lineTo(dx, dy + 5); ctx.lineTo(dx - 5, dy);
      ctx.closePath(); ctx.fill();
    }
    text(ctx, p.defiances > 0 ? 'DEFIANCE' : 'SPENT', hx + 12 + p.maxDefiances * 15, dy + 1, 8,
      p.defiances > 0 ? '#9a86c8' : '#4a4458', 'left', '600');
  }

  // ---- cast cooldown
  const cx = hx + 8 + p.dash.max * 26 + 20, cy = hy + 46;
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
  if (world.runHeat > 0) text(ctx, `HEAT ${world.runHeat}`, SW - 48, 116, 11, '#ff9a5c', 'right');

  // ---- chamber objective (events/hazards)
  const ch = world.chamber;
  if (ch && ch.event && ch.eventState === 'active' && ch.state === 'fight') {
    text(ctx, ch.objectiveText, SW / 2, 64, 13, '#e8dcc0', 'center');
    const ow = 220;
    ctx.fillStyle = 'rgba(8,10,16,0.8)';
    ctx.fillRect(SW / 2 - ow / 2, 76, ow, 6);
    ctx.fillStyle = '#ffcf6d';
    ctx.fillRect(SW / 2 - ow / 2, 76, ow * Math.max(0, Math.min(1, ch.progress || 0)), 6);
  }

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
  if (world.chamber.banner > 0 && world.chamber.state === 'fight' && !world.doorState && !world.choice) {
    const k = Math.min(1, world.chamber.banner);
    ctx.globalAlpha = Math.min(1, k * 1.5);
    const wid = 3 + (1 - k) * 8;
    text(ctx, [...world.chamber.bannerText].join(''.padEnd(wid, ' ')), SW / 2, 190, 34, '#e8dcc0', 'center');
    ctx.globalAlpha = 1;
  }

  // ---- toast: confirmation of the last reward
  if (world.toast) {
    const k = Math.min(1, world.toast.t);
    ctx.globalAlpha = Math.min(1, k * 1.6);
    text(ctx, world.toast.text, SW / 2, 252, 16, world.toast.color, 'center');
    ctx.globalAlpha *= 0.4;
    ctx.fillStyle = world.toast.color;
    ctx.fillRect(SW / 2 - 60, 266, 120, 1);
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
  if (world.won) drawVictory(ctx, world);
  if (world.dead) drawDeath(ctx, world);

  ctx.restore();
}

function drawBoons(ctx, world) {
  ctx.fillStyle = 'rgba(4,6,10,0.74)';
  ctx.fillRect(0, 0, SW, SH);
  text(ctx, 'CHOOSE A BOON', SW / 2, 208, 32, '#f0e6cc', 'center');
  text(ctx, 'A PACT TAKES ROOT', SW / 2, 244, 11, '#8c98b8', 'center', '500');

  const n = world.choice.length;
  const cw = 320, ch = 400, gap = 40;
  const total = n * cw + (n - 1) * gap;
  const x0 = (SW - total) / 2;
  for (let i = 0; i < n; i++) {
    const b = world.choice[i];
    const x = x0 + i * (cw + gap);
    const y = 286;
    const rc = RARITY[b.rarity] || '#9aa8c8';
    card(ctx, x, y, cw, ch, rc);
    keycap(ctx, i + 1, x + 30, y + 30, rc);

    const pulse = 0.6 + Math.sin(world.time * 3 + i) * 0.4;
    ctx.globalAlpha = 0.12 + pulse * 0.1;
    ctx.fillStyle = rc;
    ctx.beginPath(); ctx.arc(x + cw / 2, y + 76, 34, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    drawCardIcon(ctx, b, x + cw / 2, y + 76, 96);

    text(ctx, b.rarity.toUpperCase(), x + cw / 2, y + 124, 10, rc, 'center');
    text(ctx, b.name.toUpperCase(), x + cw / 2, y + 154, 18, '#f0e6cc', 'center');
    if (b.tag) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x + cw / 2 - 42, y + 170, 84, 18);
      text(ctx, b.tag.toUpperCase(), x + cw / 2, y + 180, 9, rc, 'center');
    }
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 26, y + 202, cw - 52, 1);
    let ly = y + 230;
    for (const line of wrap(ctx, b.desc, cw - 52, 14)) {
      text(ctx, line, x + cw / 2, ly, 14, '#b8c2dc', 'center', '500');
      ly += 23;
    }
    text(ctx, `PRESS ${i + 1}`, x + cw / 2, y + ch - 22, 9, '#5a6888', 'center');
  }
}

function drawPause(ctx, world) {
  ctx.fillStyle = 'rgba(4,6,10,0.8)';
  ctx.fillRect(0, 0, SW, SH);
  const pw = 560, ph = 360;
  const px = (SW - pw) / 2, py = (SH - ph) / 2 - 20;
  card(ctx, px, py, pw, ph, '#8fd8ff', true);
  text(ctx, 'PAUSED', SW / 2, py + 54, 38, '#f0e6cc', 'center');
  text(ctx, `${world.hero ? world.hero.name : ''} · ${world.player.weaponName.toUpperCase()} · DEPTH ${world.depth}`, SW / 2, py + 88, 12, '#8c98b8', 'center');

  const opts = ['RESUME', 'ABANDON RUN → THRESHOLD'];
  opts.forEach((o, i) => {
    const on = i === world.pauseIndex;
    const y = py + 148 + i * 58;
    if (on) {
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(px + 60, y - 22, pw - 120, 44);
      ctx.fillStyle = '#8fd8ff';
      ctx.fillRect(px + 60, y - 22, 3, 44);
    }
    text(ctx, o, px + 96, y, 20, on ? '#f0e6cc' : '#7f8db0', 'left');
    if (on) text(ctx, 'J', px + pw - 84, y, 12, '#8fd8ff', 'center');
  });

  text(ctx, '↑↓ MOVE · J SELECT · ESC RESUME · R ABANDON', SW / 2, py + ph - 28, 10, '#5a6888', 'center', '500');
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
  text(ctx, 'SANCTUM', SW / 2, 238, 34, '#f0e6cc', 'center');
  text(ctx, 'TAKE ONE · THE RIFT HOLDS ITS BREATH', SW / 2, 272, 11, '#8c98b8', 'center', '500');

  const LOOK = {
    heal: { icon: '+', color: '#ff6d7a' },
    reroll: { icon: '↻', color: '#6fd0ff' },
    vitality: { icon: '♦', color: '#ffcf6d' },
  };
  const opts = world.chamber.rest.options;
  const cw = 320, ch = 230, gap = 36;
  const total = opts.length * cw + (opts.length - 1) * gap;
  const x0 = (SW - total) / 2;
  opts.forEach((o, i) => {
    const look = LOOK[o.id] || { icon: '·', color: '#9aa8c8' };
    const x = x0 + i * (cw + gap), y = 330;
    card(ctx, x, y, cw, ch, look.color);
    keycap(ctx, i + 1, x + 30, y + 30, look.color);
    drawCardIcon(ctx, { kind: 'rest', id: o.id, accent: look.color }, x + cw / 2, y + 72, 68);
    text(ctx, o.title, x + cw / 2, y + 118, 20, '#f0e6cc', 'center');
    let ly = y + 150;
    for (const line of wrap(ctx, o.desc, cw - 56, 12)) {
      text(ctx, line, x + cw / 2, ly, 12, '#b8c2dc', 'center', '500');
      ly += 20;
    }
  });
}

function drawShop(ctx, world) {
  const shop = world.chamber.shop;
  ctx.fillStyle = 'rgba(4,6,10,0.6)';
  ctx.fillRect(0, 0, SW, SH);
  text(ctx, 'MERCHANT RIFT', SW / 2, 208, 34, '#f0e6cc', 'center');
  text(ctx, `PURSE ${Math.floor(world.embersEarned || 0)} EMBERS`, SW / 2, 242, 12, '#ffcf6d', 'center');

  const cw = 320, ch = 300, gap = 36;
  const x0 = (SW - (3 * cw + 2 * gap)) / 2;
  shop.stock.forEach((it, i) => {
    const x = x0 + i * (cw + gap), y = 290;
    const rc = RARITY[it.rarity] || '#9aa8c8';
    const can = (world.embersEarned || 0) >= it.price;
    card(ctx, x, y, cw, ch, it.sold ? '#3a4256' : can ? rc : '#5a3038');
    keycap(ctx, i + 1, x + 30, y + 30, it.sold ? '#4a5266' : rc);

    ctx.globalAlpha = it.sold ? 0.3 : 1;
    drawCardIcon(ctx, it.boon, x + cw / 2, y + 78, 72);    text(ctx, it.boon.name.toUpperCase(), x + cw / 2, y + 126, 17, it.sold ? '#4a5266' : '#f0e6cc', 'center');
    text(ctx, it.rarity.toUpperCase(), x + cw / 2, y + 150, 10, it.sold ? '#3a4256' : rc, 'center');
    let ly = y + 180;
    for (const line of wrap(ctx, it.boon.desc, cw - 52, 12)) {
      text(ctx, line, x + cw / 2, ly, 12, it.sold ? '#333a4a' : '#b8c2dc', 'center', '500');
      ly += 20;
    }
    ctx.globalAlpha = 1;

    // price badge
    const by = y + ch - 36;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(x + cw / 2 - 70, by - 14, 140, 28);
    text(ctx, it.sold ? 'SOLD' : `${it.price} ◆`, x + cw / 2, by, 13, it.sold ? '#4a5266' : can ? '#ffcf6d' : '#ff6d7a', 'center');

    if (it.sold) {
      ctx.save();
      ctx.translate(x + cw / 2, y + ch / 2);
      ctx.rotate(-0.18);
      ctx.globalAlpha = 0.5;
      text(ctx, 'SOLD', 0, 0, 36, '#5a3038', 'center');
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  });
  text(ctx, 'J / ENTER LEAVE   ·   K REROLL', SW / 2, 640, 12, '#6c7893', 'center');
}

function drawVictory(ctx, world) {
  ctx.fillStyle = 'rgba(4,10,8,0.84)';
  ctx.fillRect(0, 0, SW, SH);
  const gold = '#ffe28a';
  text(ctx, 'THE RIFT IS SEALED', SW / 2, SH / 2 - 150, 46, gold, 'center');
  text(ctx, `${world.hero ? world.hero.name : ''} · ${world.player.weaponName.toUpperCase()}`, SW / 2, SH / 2 - 100, 14, '#c8d4ee', 'center', '500');

  const t = Math.max(0, world.clock - world.runStartedAt);
  const mm = Math.floor(t / 60);
  const ss = String(Math.floor(t % 60)).padStart(2, '0');
  const stats = [
    ['DEPTH', world.depth],
    ['SLAIN', world.player.kills],
    ['TIME', `${mm}:${ss}`],
    ['EMBERS', `+${world.wonBanked}`],
  ];
  stats.forEach(([k, v], i) => {
    const x = SW / 2 - 300 + i * 200;
    text(ctx, String(v), x, SH / 2 - 20, 30, '#ffffff', 'center');
    text(ctx, k, x, SH / 2 + 10, 10, '#8c98b8', 'center');
  });

  ctx.fillStyle = 'rgba(255,226,138,0.35)';
  ctx.fillRect(SW / 2 - 320, SH / 2 + 46, 640, 1);
  text(ctx, `BOONS ${world.runBoons.length} · BEST DEPTH ${world.meta.bestDepth} · VICTORIES ${world.meta.stats.victories}`,
    SW / 2, SH / 2 + 78, 12, '#9aa8c8', 'center', '500');
  text(ctx, 'PRESS R TO RETURN TO THE THRESHOLD', SW / 2, SH / 2 + 150, 16, gold, 'center');
}

function drawSelect(ctx, world) {
  ctx.fillStyle = 'rgba(4,6,10,0.6)';
  ctx.fillRect(0, 0, SW, SH);

  text(ctx, 'PRIMAL RIFT', SW / 2, 140, 64, '#f0e6cc', 'center');
  text(ctx, 'CHOOSE YOUR RIFTWALKER', SW / 2, 196, 15, '#8c98b8', 'center');

  const n = HERO_ORDER.length;
  const gap = 34;
  const cw = Math.min(360, Math.floor((SW - 140 - (n - 1) * gap) / n));
  const ch = 440;
  const total = n * cw + (n - 1) * gap;
  const x0 = (SW - total) / 2;

  HERO_ORDER.forEach((id, i) => {
    const h = HEROES[id];
    const el = ELEMENTS[h.element];
    const x = x0 + i * (cw + gap);
    const y = 290;
    const on = i === world.selectIndex;

    card(ctx, x, y, cw, ch, el.light, on);
    if (on) {
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = el.color;
      ctx.fillRect(x, y, cw, ch);
      ctx.globalAlpha = 1;
      ctx.fillStyle = el.light;
      ctx.fillRect(x + cw / 2 - 40, y + 2, 80, 2);
      text(ctx, 'CHOSEN', x + cw / 2, y + 12, 8, el.light, 'center');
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
    const narrow = cw < 310;
    const descSize = narrow ? 11 : 13;
    const lines = wrap(ctx, h.blurb, cw - (narrow ? 40 : 64), descSize).slice(0, narrow ? 3 : 8);
    for (const line of lines) {
      text(ctx, line, x + cw / 2, ly, descSize, '#b8c2dc', 'center', '500');
      ly += narrow ? 18 : 22;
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

  text(ctx, `← → SELECT   ·   J / ENTER CONFIRM   ·   1–${HERO_ORDER.length} QUICK PICK`, SW / 2, 810, 13, '#6c7893', 'center');
}
