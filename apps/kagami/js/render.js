// KAGAMI 9.0 renderer: Blood snapshot -> painted pixels.
// Draws backdrops, actors (rig.js), VFX (vfx.js), HUD, run menus and the
// title/hub/ending screens. 640×360 internal resolution.

import {
  W, H, clamp, TAU, drawText, drawDisplay, displayWidth, textWidth, PAL,
} from './core.js';
import { drawActor } from './sheetrig.js';
import { drawBackdrop, drawBackdropWorld, drawAmbient, drawPostFx } from './art/backdrops.js';
import {
  panel, bar, keycap, drawPetalPip, drawGlyph, fadeRect, wrapText, UI, mixHex,
} from './art/ui.js';
import {
  REGIONS, BOSSES, SKILLS, WEAPONS, MIRROR_UPGRADES, EVENTS, GATES, STYLE_RANKS,
  RARITY_COL, OWNER_COL, ENDING, TUTORIAL_TIPS, TEXT_WORDS, DIALOGUE, HUB_STATIONS,
} from './content.js';
import { buildIcons } from './icons.js';
import { drawUiIcon, drawPortrait, portraitReady } from './art/sengoku-ui.js';
import { drawRdflow, rdflowReady, PATRON_TITLE, PATRON_KEY } from './art/rdflow-art.js';
import { RUN_SCENE } from './bridge.js';

const ENEMY_KINDS = ['sumi', 'chochin', 'kasa', 'koi', 'oni', 'nekomata', 'tengu'];
const BOSS_KINDS = ['bell_widow', 'ink_crane', 'thief'];
let ICONS = null;
function icons() { if (!ICONS) ICONS = buildIcons(); return ICONS; }

// Hades-style patron icon map: every boon borrows a pack skill/item icon.
const BOON_UI_ICON = {
  'petal-storm': 'skill_whirlwind', 'chain-draw': 'skill_talisman', 'mirror-image': 'skill_stealth',
  'glass-bell': 'skill_block', 'foxfire-step': 'skill_fire', 'ink-tide': 'skill_cast',
  'plum-rain': 'item_talisman', 'sakura-guard': 'skill_barrier', 'fox-swap': 'skill_dash',
  'lotus-bloom': 'skill_cast', 'blade-flurry': 'skill_shuriken', 'thunder-seal': 'skill_talisman',
  'star-needle': 'skill_thrust', 'cinder-fan': 'skill_fire', 'mirror-bulwark': 'skill_barrier',
  'twin-fang': 'skill_slash', 'mirror-heart': 'item_medicine', 'long-reach': 'skill_thrust',
  'wind-step': 'skill_dash', 'fox-vigor': 'item_onigiri', 'moon-siphon': 'item_koban',
  'quick-draw': 'skill_block', 'cleave-mastery': 'skill_slash', 'thorn-retaliate': 'item_talisman',
  'keen-edge': 'skill_slash', 'flow-state': 'skill_cast', 'moon-vow': 'item_scroll',
  'dash-fang': 'skill_dash', 'parry-tempo': 'skill_block', 'tempest-bloom': 'skill_whirlwind',
  'mirror-barrage': 'skill_shuriken', 'storm-seal': 'skill_talisman',
  'petal-edge': 'skill_slash', 'petal-step': 'skill_dash', 'petal-cast': 'skill_cast',
  'mirror-edge': 'skill_thrust', 'mirror-step': 'skill_dash', 'twin-cast': 'skill_cast',
  'bell-edge': 'skill_block', 'bell-step': 'skill_dash', 'bell-cast': 'skill_talisman',
  'deep-well': 'skill_cast', 'omega-edge': 'skill_slash', 'rite-return': 'skill_talisman',
  'omega-ward': 'skill_block', 'tempo-step': 'skill_dash', 'flip-burst': 'skill_whirlwind', 'parry-aegis': 'skill_block',
};
function drawBoonIcon(ctx, key, x, y, size, alpha = 1) {
  const ui = BOON_UI_ICON[key];
  if (ui && drawUiIcon(ctx, ui, x, y, size, alpha)) return true;
  const ic = icons()[key];
  if (!ic) return false;
  ctx.save(); ctx.imageSmoothingEnabled = false; if (alpha !== 1) ctx.globalAlpha *= alpha;
  if (size >= 38) ctx.drawImage(ic.big, 0, 0, 40, 40, x, y, size, size);
  else ctx.drawImage(ic.small, 0, 0, 28, 28, x, y, size, size);
  ctx.restore();
  return true;
}
const SKILL_BY_ID = SKILLS;
function skillCd(id, lv) {
  const s = SKILLS[id];
  if (!s || s.kind !== 'active') return 0;
  return s.cd * (1 - 0.12 * Math.max(0, lv - 1));
}
function rarityName(r) { return r === 'duo' ? 'DUO' : r.toUpperCase(); }
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------
export function drawFrame(ctx, host, dt = 1 / 60) {
  ctx.imageSmoothingEnabled = false;
  const art = host.art || null;
  const time = host.time;
  ctx.fillStyle = '#070a14'; ctx.fillRect(0, 0, W, H);
  if (host.scene === 'title') drawTitle(ctx, host, art, time);
  else if (host.scene === 'hub') drawHub(ctx, host, art, time);
  else if (host.scene === 'ending') drawEnding(ctx, host, art, time);
  else if (host.scene === 'run') drawRun(ctx, host, art, time, dt);

  // Global overlays that can sit over title/hub/run
  if (host.dialogue) drawDialogue(ctx, host, time);
  if (host.overlay === 'dojo') drawDojo(ctx, host, time);
  else if (host.overlay === 'settings') drawSettings(ctx, host, time);
  else if (host.overlay === 'mirror') drawMirror(ctx, host, time);
  else if (host.overlay === 'confirm') drawConfirm(ctx, host, time);
  if (!host.cleanShot) drawToast(ctx, host, time);
}

// ---------------------------------------------------------------------------
// Title
// ---------------------------------------------------------------------------
function drawGreatMoon(ctx, mx, my, r, time) {
  ctx.save();
  const halo = 0.5 + Math.sin(time * 1.1) * 0.08;
  const g = ctx.createRadialGradient(mx, my, r * 0.4, mx, my, r * 3.2);
  g.addColorStop(0, `rgba(255,226,160,${0.26 + halo * 0.1})`); g.addColorStop(0.45, 'rgba(255,170,120,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(mx - r * 3.2, my - r * 3.2, r * 6.4, r * 6.4);
  ctx.strokeStyle = 'rgba(255,220,150,0.22)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(mx, my, r + 12, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,200,130,0.12)'; ctx.beginPath(); ctx.arc(mx, my, r + 22, 0, TAU); ctx.stroke();
  // slow breathing light rays
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(mx, my); ctx.rotate(time * 0.04);
  for (let i = 0; i < 10; i++) {
    ctx.rotate(TAU / 10);
    const rg = ctx.createLinearGradient(r, 0, r * 2.9, 0);
    rg.addColorStop(0, `rgba(255,220,150,${0.06 + 0.025 * Math.sin(time * 1.5 + i)})`); rg.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.moveTo(r + 4, -5); ctx.lineTo(r * 2.9, -15); ctx.lineTo(r * 2.9, 15); ctx.lineTo(r + 4, 5); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const dg = ctx.createRadialGradient(mx - r * 0.3, my - r * 0.3, r * 0.1, mx, my, r);
  dg.addColorStop(0, '#fff7dc'); dg.addColorStop(0.55, '#ffe2a0'); dg.addColorStop(1, '#f2b45e');
  ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(mx, my, r, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(200,140,80,0.36)';
  for (const [ox, oy, rr] of [[-0.28, -0.18, 0.2], [0.22, 0.12, 0.14], [-0.02, 0.32, 0.1], [0.34, -0.26, 0.08], [-0.4, 0.18, 0.07]]) {
    ctx.beginPath(); ctx.arc(mx + ox * r, my + oy * r, rr * r, 0, TAU); ctx.fill();
  }
  ctx.restore();
  ctx.restore();
}

let _bannerBuf = null, _bannerCtx = null;
function drawHeroBanner(ctx, footX, footY, scale, time, dx, dy) {
  // Draw the exact gameplay rig at 1x into a small buffer, then nearest-scale
  // it up so the title/ending hero is literally the same sprite as in combat.
  const BW = 128, BH = 104, AX = 64, AY = 92;
  if (!_bannerBuf) {
    _bannerBuf = document.createElement('canvas'); _bannerBuf.width = BW; _bannerBuf.height = BH;
    _bannerCtx = _bannerBuf.getContext('2d');
  }
  _bannerCtx.setTransform(1, 0, 0, 1, 0, 0);
  _bannerCtx.clearRect(0, 0, BW, BH);
  _bannerCtx.imageSmoothingEnabled = false;
  drawActor(_bannerCtx, 'hina', AX, AY, { clip: 'idle', t: time, dur: 0, dirX: dx, dirY: dy, form: 0, alpha: 1, time, seed: 1, scale: 1 });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(_bannerBuf, 0, 0, BW, BH, Math.round(footX - AX * scale), Math.round(footY - AY * scale), BW * scale, BH * scale);
}

function drawHinaKeyArt(ctx, footX, footY, scale, time, alpha = 1, flip = false) {
  if (!rdflowReady('hina')) return false;
  ctx.save(); ctx.globalAlpha = alpha;
  // ground shadow + soft warm glow under the key art
  ctx.fillStyle = 'rgba(4,6,14,0.5)'; ctx.beginPath(); ctx.ellipse(footX, footY + 1, scale * 9.5, scale * 2.2, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(footX, footY - scale * 14, 4, footX, footY - scale * 14, scale * 28);
  g.addColorStop(0, 'rgba(255,130,110,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(footX - scale * 30, footY - scale * 46, scale * 60, scale * 60); ctx.restore();
  // RD Flow 64 anchor: opaque bbox x 5..61 (centre 33), feet row 63
  const ax = flip ? 31 : 33;
  drawRdflow(ctx, 'hina', footX - ax * scale, footY - 63 * scale, scale, { alpha: 1, flip });
  ctx.restore();
  return true;
}

function drawTitle(ctx, host, art, time) {
  // Night-graded shrine court + the great moon + the same pixel-rig Hina the
  // player controls (one art identity from title to boss).
  const plate = art && art.images && art.images.shrineBoss;
  if (plate) {
    ctx.imageSmoothingEnabled = false; ctx.drawImage(plate, 0, 0, W, H);
    ctx.fillStyle = 'rgba(10,9,32,0.47)'; ctx.fillRect(0, 0, W, H);
  } else {
    drawBackdrop(ctx, 'shrineBoss', time, art);
    ctx.fillStyle = 'rgba(9,8,30,0.2)'; ctx.fillRect(0, 0, W, H);
  }
  const vg = ctx.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(5,6,20,0.55)'); vg.addColorStop(0.42, 'rgba(5,6,20,0)'); vg.addColorStop(1, 'rgba(5,6,20,0.78)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  drawGreatMoon(ctx, 304, 94, 58, time);
  drawAmbient(ctx, 'title', time, false);
  if (host.dialogue) { drawAmbient(ctx, 'title', time, true); drawPostFx(ctx, time, { reduced: host.settings.reduced }); return; }
  // soft ground glow under the keeper
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const hg = ctx.createRadialGradient(168, 336, 6, 168, 336, 100);
  hg.addColorStop(0, 'rgba(255,120,110,0.24)'); hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(168, 336, 104, 24, 0, 0, TAU); ctx.fill(); ctx.restore();
  // Hades-style hero key art (RD Flow 64) with the gameplay sheet as fallback
  if (!drawHinaKeyArt(ctx, 176, 336, 4, time, 1)) drawHeroBanner(ctx, 168, 336, 3, time, 0.95, 0.08);
  drawAmbient(ctx, 'title', time, true);
  // logo lockup
  const lx = 34, ly = 22;
  drawDisplay(ctx, 'KAGAMI', lx + 3, ly + 4, { scale: 3, color: 'rgba(0,0,0,0.5)' });
  drawDisplay(ctx, 'KAGAMI', lx, ly, { scale: 3, color: UI.paper, outline: '#3f101c' });
  const lw = displayWidth('KAGAMI', 3);
  ctx.fillStyle = '#b82a31'; ctx.fillRect(lx + lw + 8, ly + 4, 26, 26);
  ctx.fillStyle = UI.gold; ctx.fillRect(lx + lw + 8, ly + 4, 26, 1); ctx.fillRect(lx + lw + 8, ly + 29, 26, 1); ctx.fillRect(lx + lw + 8, ly + 4, 1, 26); ctx.fillRect(lx + lw + 33, ly + 4, 1, 26);
  drawPetalPip(ctx, lx + lw + 18, ly + 12, true, { color: '#ffe3ea', hi: '#fff8ec' });
  drawText(ctx, 'A MOON IN TWO WORLDS', lx + 2, ly + 42, { size: 1, color: UI.goldHi, shadow: '#3f101c' });
  drawText(ctx, 'v9.0 · BLOOD MOON', W - 14, 12, { size: 1, color: UI.steel3, align: 'right', shadow: '#070a14' });
  drawText(ctx, 'BLOOD CORE · WASM', W - 14, 22, { size: 1, color: UI.steel1, align: 'right', shadow: '#070a14' });

  // menu (right side: keeps Hina's silhouette clear on the left)
  const items = host.titleItems;
  const px = 372, pw = 232, rowH = 32, py = 150;
  const ph = items.length * rowH + 14;
  panel(ctx, px - 6, py - 8, pw, ph, { fill: 'rgba(7,11,24,0.90)' });
  for (let i = 0; i < items.length; i++) {
    const it = items[i], sel = i === host.titleCursor;
    const y = py + i * rowH;
    if (sel) {
      ctx.fillStyle = 'rgba(246,196,83,0.16)'; ctx.fillRect(px, y, pw - 12, rowH - 4);
      ctx.fillStyle = UI.gold; ctx.fillRect(px, y, 3, rowH - 4);
      drawText(ctx, '>', px + 8, y + 4, { size: 2, color: UI.goldHi });
    } else {
      ctx.fillStyle = 'rgba(180,211,230,0.05)'; ctx.fillRect(px, y, pw - 12, rowH - 4);
    }
    drawDisplay(ctx, it.label, px + 22, y + 3, { scale: 1, color: sel ? '#fff3d6' : UI.steel3 });
    if (it.sub) drawText(ctx, it.sub, px + 22, y + 15, { size: 1, color: sel ? UI.goldHi : UI.steel1 });
  }
  drawText(ctx, '↑↓ SELECT · ENTER CONFIRM', W / 2, H - 13, { size: 1, color: UI.steel2, align: 'center', shadow: '#070a14' });
  drawText(ctx, `MOON ${host.meta.moon} · CLEARS ${host.meta.clears}`, W - 14, H - 16, { size: 1, color: UI.goldHi, align: 'right', shadow: '#070a14' });
  drawText(ctx, 'J LIGHT · K HEAVY/OMEGA · SPACE DASH/HOLD SPRINT · L PARRY · Q CAST · F FORM', W - 14, H - 28, { size: 1, color: UI.steel2, align: 'right', shadow: '#070a14' });
  drawPostFx(ctx, time, { reduced: host.settings.reduced });
}

// ---------------------------------------------------------------------------
// Hub
// ---------------------------------------------------------------------------
function drawStationProp(ctx, s, host, time, near) {
  const { x, y } = s;
  const bob = Math.sin(time * 1.6 + x) * 1.5;
  // ground glow
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y + 8, 2, x, y + 8, near ? 48 : 34);
  g.addColorStop(0, near ? 'rgba(255,220,140,0.30)' : 'rgba(180,200,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y + 8, near ? 50 : 36, near ? 22 : 16, 0, 0, TAU); ctx.fill();
  ctx.restore();
  // stepped stone dais (shared)
  ctx.fillStyle = 'rgba(4,6,16,0.55)'; ctx.beginPath(); ctx.ellipse(x, y + 12, 30, 11, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#0e1326'; ctx.beginPath(); ctx.ellipse(x, y + 10, 26, 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#232c4e'; ctx.beginPath(); ctx.ellipse(x, y + 7, 24, 8, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#33406c'; ctx.beginPath(); ctx.ellipse(x, y + 5, 22, 7, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = near ? 'rgba(255,233,168,0.9)' : 'rgba(180,211,230,0.45)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(x, y + 7, 24, 8, 0, 0, TAU); ctx.stroke();
  // rune notches on the dais rim
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + 0.2;
    ctx.fillStyle = near ? '#ffe9a8' : 'rgba(123,163,191,0.7)';
    ctx.fillRect(Math.round(x + Math.cos(a) * 22), Math.round(y + 7 + Math.sin(a) * 7), 2, 2);
  }

  if (s.id === 'mirror') {
    // standing cheval mirror: carved wood frame, gold inlay, crescent in the glass
    ctx.fillStyle = '#1a1220'; ctx.fillRect(x - 16, y - 35, 32, 40);
    ctx.fillStyle = '#3f101c'; ctx.fillRect(x - 14, y - 33, 28, 36);
    ctx.fillStyle = '#f6c453'; ctx.fillRect(x - 12, y - 31, 24, 32);
    ctx.fillStyle = '#7a4e1e'; ctx.fillRect(x - 10, y - 29, 20, 28);
    for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#ffe9a8' : '#cf8527'; ctx.fillRect(x - 14, y - 28 + i * 7, 2, 2); ctx.fillRect(x + 12, y - 28 + i * 7, 2, 2); }
    // glass
    const gg = ctx.createLinearGradient(x - 8, y - 27, x + 8, y - 1);
    gg.addColorStop(0, '#1b2b5c'); gg.addColorStop(0.42, '#5d86c8'); gg.addColorStop(0.62, '#d6ebff'); gg.addColorStop(0.8, '#3f5fa0'); gg.addColorStop(1, '#161f48');
    ctx.fillStyle = gg; ctx.fillRect(x - 8, y - 27, 16, 24);
    // reflected crescent moon + tiny stars
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(x + 1, y - 18, 5.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3a5a9c'; ctx.beginPath(); ctx.arc(x + 3, y - 19.5, 4.6, 0, TAU); ctx.fill();
    const tw = 0.5 + 0.5 * Math.sin(time * 3 + x);
    ctx.fillStyle = `rgba(255,248,236,${0.4 + 0.5 * tw})`; ctx.fillRect(x - 5, y - 24, 2, 2); ctx.fillRect(x + 4, y - 8, 1, 1); ctx.fillRect(x - 4, y - 10, 1, 1);
    // travelling glass shine
    const sx2 = x - 6 + ((time * 9) % 14);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(Math.round(sx2), y - 25, 2, 18);
    // crown ornament
    ctx.fillStyle = '#f6c453'; ctx.fillRect(x - 4, y - 40, 8, 6); ctx.fillStyle = '#b82a31'; ctx.fillRect(x - 2, y - 38, 4, 3);
    // little tassel
    ctx.fillStyle = '#d63a3f'; ctx.fillRect(x + 12, y - 22, 2, 7); ctx.fillStyle = '#ffe9a8'; ctx.fillRect(x + 11, y - 23, 4, 2);
    ctx.fillStyle = '#3f101c'; ctx.fillRect(x - 18, y + 4, 36, 4); ctx.fillStyle = '#f6c453'; ctx.fillRect(x - 18, y + 4, 36, 1);
  } else if (s.id === 'arsenal') {
    // weapon rack with three detailed weapons; the equipped one glows
    ctx.fillStyle = '#1c100c'; ctx.fillRect(x - 30, y - 4, 60, 22);
    ctx.fillStyle = '#3a2216'; ctx.fillRect(x - 28, y - 12, 56, 22);
    ctx.fillStyle = '#5a3622'; ctx.fillRect(x - 28, y - 12, 56, 2); ctx.fillRect(x - 28, y - 12, 2, 22); ctx.fillRect(x + 26, y - 12, 2, 22);
    ctx.fillStyle = '#2a180e'; for (let i = 0; i < 4; i++) ctx.fillRect(x - 22 + i * 12, y - 8, 1, 14);
    ctx.fillStyle = '#f6c453'; ctx.fillRect(x - 28, y + 7, 56, 2); ctx.fillStyle = '#7a1a2a'; ctx.fillRect(x - 28, y + 9, 56, 2);
    const w = host.meta.weapon | 0;
    const drawSword = (ox, oy, ang, len, width, hiltCol, glow, curved) => {
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(ang);
      if (glow) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,233,168,0.22)'; ctx.fillRect(-6, -len - 4, 12, len + 12); ctx.restore(); }
      // blade (tapered pixel wedge, slight curve for katana/odachi)
      for (let i = 0; i < len; i++) {
        const u = i / len, wd = Math.max(1, Math.round(width * (0.55 + 0.45 * (1 - u)) + (curved ? Math.sin(u * 2.2) * 2.2 : 0)));
        ctx.fillStyle = glow ? '#f4fbff' : '#7d8ca6';
        ctx.fillRect(-Math.floor(wd / 2) - (curved ? Math.round(Math.sin(u * 2.2) * 2) : 0), -len + i, wd, 1);
        if (glow) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(-Math.floor(wd / 2) + 1, -len + i, 1, 1); }
      }
      ctx.fillStyle = '#f6c453'; ctx.fillRect(-6, 0, 12, 3); ctx.fillRect(-1, -3, 2, 3);
      ctx.fillStyle = hiltCol; ctx.fillRect(-2, 3, 4, 9);
      for (let i = 0; i < 3; i++) { ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-2, 4 + i * 3, 4, 1); }
      ctx.fillStyle = '#f6c453'; ctx.fillRect(-2, 12, 4, 2);
      ctx.restore();
    };
    drawSword(x - 17, y + 2, -0.42, 30, 4, '#3f101c', w === 0, true);   // katana
    // tessen fan (folded open)
    ctx.save(); ctx.translate(x, y - 3);
    const fanHot = w === 1;
    if (fanHot) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,220,230,0.2)'; ctx.beginPath(); ctx.arc(0, -8, 16, Math.PI, 0); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = fanHot ? '#ffe3ea' : '#6f7c96'; ctx.beginPath(); ctx.moveTo(0, -4); ctx.arc(0, -8, 15, Math.PI * 1.12, Math.PI * 1.88); ctx.closePath(); ctx.fill();
    ctx.fillStyle = fanHot ? '#d63a3f' : '#5a3a2a'; ctx.beginPath(); ctx.moveTo(0, -4); ctx.arc(0, -8, 15, Math.PI * 1.0, Math.PI * 1.12); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.arc(0, -8, 15, Math.PI * 1.88, Math.PI * 2.0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = fanHot ? '#f6c453' : '#3a2a20'; ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) { const a = Math.PI * (1.12 + 0.76 * i / 4); ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(Math.cos(a) * 14, -8 + Math.sin(a) * 14); ctx.stroke(); }
    ctx.fillStyle = '#f6c453'; ctx.fillRect(-1, -4, 2, 9); ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-2, 6, 4, 2);
    ctx.restore();
    drawSword(x + 17, y + 2, 0.46, 36, 5, '#1a2740', w === 2, true);    // odachi
    // equipped bracket marker
    const bx = w === 0 ? x - 17 : w === 1 ? x : x + 17;
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(bx - 4, y + 15, 8, 2); ctx.fillRect(bx - 2, y + 17, 4, 2);
  } else if (s.id === 'descent') {
    // torii gate with curved lintel, paper charms and a swirling golden portal
    const by = y - 6 + bob * 0.4;
    // portal glow behind
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const pg = ctx.createLinearGradient(x, by - 44, x, by + 10);
    pg.addColorStop(0, 'rgba(255,220,140,0.34)'); pg.addColorStop(0.6, 'rgba(255,180,110,0.16)'); pg.addColorStop(1, 'rgba(255,150,90,0.02)');
    ctx.fillStyle = pg; ctx.fillRect(x - 21, by - 44, 42, 52);
    ctx.restore();
    // swirling portal streaks
    for (let i = 0; i < 3; i++) {
      const p = ((time * 0.35 + i / 3) % 1);
      const rr = 8 + p * 13;
      ctx.strokeStyle = `rgba(255,233,168,${0.45 * Math.sin(Math.PI * p)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(x, by - 16, rr, rr * 0.72, 0, 0, TAU); ctx.stroke();
    }
    // stone steps
    ctx.fillStyle = '#1a2138'; ctx.fillRect(x - 28, by + 8, 56, 4); ctx.fillRect(x - 22, by + 4, 44, 4);
    ctx.fillStyle = '#2c3758'; ctx.fillRect(x - 26, by + 8, 52, 1); ctx.fillRect(x - 20, by + 4, 40, 1);
    // pillars: deep red with highlight and shadow
    for (const sx of [-23, 17]) {
      ctx.fillStyle = '#5c1220'; ctx.fillRect(x + sx, by - 46, 8, 56);
      ctx.fillStyle = '#b82a31'; ctx.fillRect(x + sx + 1, by - 46, 5, 56);
      ctx.fillStyle = '#ff6a5a'; ctx.fillRect(x + sx + 1, by - 46, 1, 56);
      ctx.fillStyle = '#2c0a12'; ctx.fillRect(x + sx + 6, by - 46, 2, 56);
      ctx.fillStyle = '#f6c453'; ctx.fillRect(x + sx - 1, by - 4, 10, 3);
      ctx.fillStyle = '#1a1014'; ctx.fillRect(x + sx - 2, by + 2, 12, 3);
    }
    // lower tie beam
    ctx.fillStyle = '#5c1220'; ctx.fillRect(x - 29, by - 38, 58, 6);
    ctx.fillStyle = '#b82a31'; ctx.fillRect(x - 29, by - 38, 58, 4);
    // upper curved lintel: stepped pixel arch
    for (let i = -38; i <= 30; i++) {
      const u = (i + 4) / 34, lift = Math.round(u * u * 5);
      ctx.fillStyle = '#5c1220'; ctx.fillRect(x + i, by - 54 - lift, 8, 8);
      ctx.fillStyle = '#b82a31'; ctx.fillRect(x + i, by - 53 - lift, 8, 4);
      ctx.fillStyle = '#f6c453'; ctx.fillRect(x + i, by - 56 - lift, 8, 2);
    }
    // centre plaque + shimenawa rope + shide charms
    ctx.fillStyle = '#1a1014'; ctx.fillRect(x - 8, by - 43, 16, 12);
    ctx.fillStyle = '#f6c453'; ctx.fillRect(x - 7, by - 42, 14, 10);
    ctx.fillStyle = '#3f101c'; ctx.fillRect(x - 4, by - 39, 8, 4); ctx.fillRect(x - 2, by - 35, 4, 2);
    ctx.strokeStyle = '#d8b46a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 22, by - 32); ctx.quadraticCurveTo(x, by - 27, x + 21, by - 32); ctx.stroke();
    for (const u of [-0.55, 0, 0.55]) {
      const px = x + u * 20, py = by - 29 + Math.abs(u) * 3;
      ctx.fillStyle = '#fff8ec'; ctx.fillRect(px - 2, py, 5, 3); ctx.fillRect(px, py + 3, 4, 3); ctx.fillRect(px - 2, py + 6, 5, 3);
    }
    // rising motes
    for (let i = 0; i < 6; i++) { const p = ((time * 0.5 + i * 0.17) % 1); ctx.fillStyle = `rgba(255,233,168,${0.8 * (1 - p)})`; ctx.fillRect(Math.round(x - 16 + i * 6 + Math.sin(time * 2 + i) * 3), Math.round(by + 2 - p * 46), 2, 2); }
  } else if (s.id === 'relics') {
    // Relic stand: small lacquer table with three keepsake charms; equipped one glows.
    ctx.fillStyle = '#1a1220'; ctx.fillRect(x - 22, y - 2, 44, 8);
    ctx.fillStyle = '#5c1220'; ctx.fillRect(x - 24, y - 6, 48, 4);
    ctx.fillStyle = '#f6c453'; ctx.fillRect(x - 24, y - 6, 48, 1);
    ctx.fillStyle = '#3f101c'; ctx.fillRect(x - 14, y - 18, 4, 12); ctx.fillRect(x - 2, y - 18, 4, 12); ctx.fillRect(x + 10, y - 18, 4, 12);
    const rel = clamp(host.meta.relic | 0, 0, 3);
    const cols = ['#ffd27a', '#7fe0b8', '#b4d3e6', '#f6c453'];
    for (let i = 0; i < 3; i++) {
      const on = rel === i + 1;
      if (on) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,233,168,0.28)'; ctx.beginPath(); ctx.arc(x - 12 + i * 12, y - 22, 10, 0, TAU); ctx.fill(); ctx.restore(); }
      ctx.fillStyle = cols[i + 1]; ctx.fillRect(x - 15 + i * 12, y - 26, 7, 8);
      ctx.fillStyle = on ? '#fff8ec' : '#10182c'; ctx.fillRect(x - 13 + i * 12, y - 24, 3, 3);
    }
  } else if (s.id === 'kiku') {
    // Kiku the lantern fox — silver kitsune sprite sheet (same pack as the cast)
    drawActor(ctx, 'kiku', x, y + 14, { clip: 'idle', t: time + 1.2, dur: 0, dirX: -1, dirY: 0.2, face: -1, alpha: 1, time, seed: 3, scale: 1 });
  } else if (s.id === 'moonfall') {
    // Moonfall pact dial: bronze armillary ring, crescent, crimson gem when ON
    const locked = host.meta.clears < 1, pl = locked ? 0 : clamp(host.meta.pact | 0, 0, 3), on = pl > 0;
    const glow = on ? 'rgba(255,90,95,0.35)' : locked ? 'rgba(105,146,176,0.12)' : 'rgba(255,220,140,0.22)';
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y - 20, 26, 0, TAU); ctx.fill(); ctx.restore();
    // pedestal plinth
    ctx.fillStyle = '#1a1220'; ctx.fillRect(x - 18, y - 2, 36, 8);
    ctx.fillStyle = '#3a2a1c'; ctx.fillRect(x - 14, y - 6, 28, 6);
    ctx.fillStyle = '#f6c453'; ctx.fillRect(x - 14, y - 6, 28, 1);
    // armillary ring
    ctx.strokeStyle = '#7a4e1e'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y - 24, 16, 0, TAU); ctx.stroke();
    ctx.strokeStyle = locked ? '#49708f' : '#f6c453'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y - 24, 16, 0, TAU); ctx.stroke();
    ctx.strokeStyle = locked ? '#2c4a6b' : '#ffe9a8'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y - 24, 15, -2.2, -0.5); ctx.stroke();
    // crescent disc
    ctx.fillStyle = locked ? '#1f3352' : '#1a2148'; ctx.beginPath(); ctx.arc(x, y - 24, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = locked ? '#49708f' : on ? '#ff8f66' : '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y - 24, 9, 0, TAU); ctx.arc(x + 4, y - 25, 7.2, 0, TAU, true); ctx.fill('evenodd');
    // gem
    ctx.fillStyle = on ? '#ff5a5f' : locked ? '#2c4a6b' : '#7fe0b8'; ctx.fillRect(x - 2, y - 1, 4, 4);
    if (on) { ctx.fillStyle = `rgba(255,233,168,${0.5 + 0.4 * Math.sin(time * 5)})`; ctx.fillRect(x - 1, y, 2, 2); }
    // orbiting tick marks
    const rot = time * (on ? 1.6 : 0.5);
    for (let i = 0; i < 4; i++) {
      const a = rot + i * TAU / 4;
      ctx.fillStyle = locked ? '#2c4a6b' : on ? '#ff8f66' : '#f6c453';
      ctx.fillRect(Math.round(x + Math.cos(a) * 20), Math.round(y - 24 + Math.sin(a) * 20), 2, 2);
    }
  }
}

function drawStationLabel(ctx, s, host, time, near) {
  const { x, y } = s;
  const ly = y - (s.id === 'descent' ? 98 : s.id === 'moonfall' ? 62 : s.id === 'kiku' ? 74 : 60);
  let sub = s.sub;
  if (s.id === 'arsenal') sub = WEAPONS[host.meta.weapon | 0].name;
  if (s.id === 'descent') sub = host.runSave ? `CONTINUE · STAGE ${(host.runSave.stage | 0) + 1}` : 'BEGIN RUN';
  if (s.id === 'mirror') sub = `${host.meta.moon} MOON`;
  if (s.id === 'moonfall') sub = host.meta.clears < 1 ? 'LOCKED · CLEAR THE MOON' : (host.meta.pact | 0) > 0 ? `MOONFALL ${'I'.repeat(clamp(host.meta.pact | 0, 0, 3))} · +${25 * clamp(host.meta.pact | 0, 0, 3)}% MOON` : 'OFF · TURN IT UP';
  if (s.id === 'relics') { const rn = ['NONE', 'FOX CHARM', 'MIRROR LENS', 'BELL TOKEN'][clamp(host.meta.relic | 0, 0, 3)]; sub = `KEEPSAKE · ${rn}`; }
  const lwidth = Math.max(displayWidth(s.label, 1), textWidth(sub || '', 1)) + 14;
  panel(ctx, x - lwidth / 2, ly - 4, lwidth, sub ? 24 : 14, {
    fill: 'rgba(7,11,24,0.88)', border: near ? 'rgba(255,233,168,0.95)' : 'rgba(105,146,176,0.45)',
    accent: near ? '#ffe9a8' : null, corner: false, inner: null, shadow: false,
  });
  drawDisplay(ctx, s.label, x, ly, { scale: 1, color: near ? '#fff3d6' : UI.paper, align: 'center' });
  if (sub) drawText(ctx, sub, x, ly + 10, { size: 1, color: near ? UI.goldHi : s.id === 'moonfall' && host.meta.moonfall ? '#ff9a8a' : UI.steel2, align: 'center' });
}

function drawHub(ctx, host, art, time) {
  drawBackdrop(ctx, 'hub', time, art);
  drawAmbient(ctx, 'hub', time, false);
  const h = host.hub;
  // station props (behind Hina); Kiku is depth-sorted by foot line (feet at
  // y+14) so she stands in front when Hina is behind her, behind when in front.
  const kikuFront = h.y < 230;
  for (const s of HUB_STATIONS) {
    if (s.id === 'kiku' && kikuFront) continue;
    drawStationProp(ctx, s, host, time, h.near && h.near.id === s.id);
  }
  // Hina
  const moving = Math.hypot(h.dirX, h.dirY) > 0 && h.runT > 0;
  drawActor(ctx, 'hina', h.x, h.y, {
    clip: moving ? 'run' : 'idle', t: moving ? h.runT : time, dur: 0,
    dirX: h.dirX || 0, dirY: h.dirY || 1, form: 0, alpha: 1, time, seed: 1, scale: 1.05,
  });
  if (kikuFront) for (const s of HUB_STATIONS) if (s.id === 'kiku') drawStationProp(ctx, s, host, time, h.near && h.near.id === s.id);
  drawAmbient(ctx, 'hub', time, true);
  // station plaques sit above the actors; the active station hides its plaque
  // (the bottom prompt names the action) so a plaque never covers Hina's head.
  for (const s of HUB_STATIONS) {
    if (h.near && h.near.id === s.id) continue;
    drawStationLabel(ctx, s, host, time, false);
  }
  // HUD chips
  panel(ctx, 10, 8, 172, 30, { fill: 'rgba(7,11,24,0.82)' });
  drawText(ctx, `MOON ${host.meta.moon}`, 18, 13, { size: 1, color: UI.goldHi });
  drawText(ctx, `CLEARS ${host.meta.clears}`, 92, 13, { size: 1, color: UI.steel3 });
  drawText(ctx, `BLADE ${WEAPONS[host.meta.weapon | 0].name}`, 18, 24, { size: 1, color: UI.steel2 });
  panel(ctx, W - 190, 8, 180, 30, { fill: 'rgba(7,11,24,0.82)' });
  drawDisplay(ctx, 'THE MIRROR HALL', W - 100, 13, { scale: 1, color: UI.paper, align: 'center' });
  drawText(ctx, 'BETWEEN RUNS · SPEND MOON', W - 100, 25, { size: 1, color: UI.steel2, align: 'center' });
  // prompt
  if (h.near && !h.msg) {
    const p = h.near.id === 'descent' ? (host.runSave ? 'CONTINUE RUN' : 'BEGIN A RUN')
      : h.near.id === 'mirror' ? 'OPEN THE MIRROR'
      : h.near.id === 'arsenal' ? 'CYCLE BLADE'
      : h.near.id === 'relics' ? 'CYCLE KEEPSAKE'
      : h.near.id === 'moonfall' ? (host.meta.clears < 1 ? 'MOONFALL LOCKED · CLEAR THE MOON' : `RAISE MOONFALL ${'I'.repeat(clamp(((host.meta.pact | 0) % 3) + 1, 1, 3))} · +${25 * (((host.meta.pact | 0) % 3) + 1)}% MOON`)
      : 'TALK TO KIKU';
    const w = textWidth(p, 1) + 54;
    panel(ctx, 320 - w / 2, H - 34, w, 24, { fill: 'rgba(7,11,24,0.88)' });
    keycap(ctx, 'ENTER', 320 - w / 2 + 9, H - 28, { active: true });
    drawText(ctx, p, 320 - w / 2 + 48, H - 28, { size: 1, color: '#fff3d6' });
  }
  drawText(ctx, 'WASD MOVE · ENTER INTERACT · ESC TITLE', W - 12, H - 12, { size: 1, color: UI.steel2, align: 'right', shadow: '#070a14' });
  // Kiku message box
  if (h.msg) {
    const bw = 460, bh = 84, bx = (W - bw) / 2, by = H - 112;
    panel(ctx, bx, by, bw, bh, { fill: 'rgba(7,11,24,0.95)' });
    ctx.fillStyle = '#3f101c'; ctx.fillRect(bx + 10, by + 9, 58, 16);
    drawText(ctx, h.msg.who, bx + 16, by + 13, { size: 1, color: UI.petalHi });
    for (let i = 0; i < h.msg.lines.length; i++) drawText(ctx, h.msg.lines[i], bx + 14, by + 32 + i * 12, { size: 1, color: UI.paper });
    drawText(ctx, 'ENTER CLOSE', bx + bw - 12, by + bh - 12, { size: 1, color: UI.steel2, align: 'right' });
  }
  drawPostFx(ctx, time, { reduced: host.settings.reduced });
}

// ---------------------------------------------------------------------------
// Ending
// ---------------------------------------------------------------------------
function drawEnding(ctx, host, art, time) {
  // Same world as the run: painted shrine court + restored moon + pixel-rig Hina.
  const plate = art && art.images && art.images.shrine;
  if (plate) {
    ctx.imageSmoothingEnabled = false; ctx.drawImage(plate, 0, 0, W, H);
    ctx.fillStyle = 'rgba(9,9,30,0.42)'; ctx.fillRect(0, 0, W, H);
  } else {
    drawBackdrop(ctx, 'shrine', time, art);
  }
  drawGreatMoon(ctx, 462, 92, 56, time);
  drawAmbient(ctx, 'ending', time, false);
  // warm horizon band
  const hg = ctx.createLinearGradient(0, 150, 0, 280);
  hg.addColorStop(0, 'rgba(255,190,110,0)'); hg.addColorStop(0.55, 'rgba(255,190,110,0.14)'); hg.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.fillStyle = hg; ctx.fillRect(0, 150, W, 130);
  // keeper watching the moon (right side, clear of the ledger)
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g2 = ctx.createRadialGradient(556, 344, 6, 556, 344, 96);
  g2.addColorStop(0, 'rgba(255,214,150,0.24)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2; ctx.beginPath(); ctx.ellipse(556, 344, 100, 22, 0, 0, TAU); ctx.fill(); ctx.restore();
  if (!drawHinaKeyArt(ctx, 548, 346, 3, time, 1, true)) drawHeroBanner(ctx, 558, 346, 3, time, -0.8, -0.35);
  drawAmbient(ctx, 'ending', time, true);
  // dark gradients for text
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(4,6,16,0.62)'); g.addColorStop(0.28, 'rgba(4,6,16,0.1)'); g.addColorStop(0.66, 'rgba(4,6,16,0.25)'); g.addColorStop(1, 'rgba(4,6,16,0.88)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const bob = Math.sin(time * 1.4) * 2;
  drawDisplay(ctx, 'THE MOON REMEMBERS', 36, 24 + bob, { scale: 2, color: '#fff3d6', outline: '#3f101c' });
  const e = host.endingInfo || {};
  drawText(ctx, e.epilogue || 'THE MIRROR IS WHOLE. THE SKY IS QUIET. FOR NOW.', 38, 56 + bob, { size: 1, color: UI.goldHi, outline: '#3f101c' });
  // stats panel (left, clear of Hina on the right)
  const pw = 380, px = 40, py = 202;
  panel(ctx, px, py, pw, 108, { fill: 'rgba(7,11,24,0.88)' });
  drawDisplay(ctx, 'THE KEEPER\'S LEDGER', px + 16, py + 10, { scale: 1, color: UI.gold });
  const row = (i, k, v) => { drawText(ctx, k, px + 18, py + 30 + i * 13, { size: 1, color: UI.steel2 }); drawText(ctx, v, px + pw - 18, py + 30 + i * 13, { size: 1, color: UI.paper, align: 'right' }); };
  row(0, 'TIME BELOW', fmtTime(e.time || 0));
  row(1, 'FOES FELLED', String(e.kills || 0));
  row(2, 'MOON EARNED', `+${e.moon || 0}`);
  row(3, 'MOON HELD', String(e.total || 0));
  row(4, 'CLEARS', String(e.clears || 0));
  drawText(ctx, 'ENTER · RETURN TO THE MIRROR HALL', W / 2, H - 28, { size: 1, color: UI.goldHi, align: 'center', shadow: '#070a14' });
  drawText(ctx, 'THE SKY REMEMBERS YOU', W / 2, H - 15, { size: 1, color: UI.steel3, align: 'center', shadow: '#070a14' });
  drawPostFx(ctx, time, { reduced: host.settings.reduced });
}

// ---------------------------------------------------------------------------
// Dialogue overlay
// ---------------------------------------------------------------------------
function drawDialogue(ctx, host, time) {
  const d = host.dialogue;
  if (!d) return;
  ctx.fillStyle = 'rgba(4,6,16,0.45)'; ctx.fillRect(0, 0, W, H);
  const line = d.lines[d.i] || { who: '', text: '' };
  const bw = 572, bh = 112, bx = (W - bw) / 2, by = H - bh - 20;
  panel(ctx, bx, by, bw, bh, { fill: 'rgba(7,11,24,0.96)' });
  const wcol = line.mark === 'hina' ? UI.vermHi : line.mark === 'thief' ? '#c98bff' : line.mark === 'fox' ? '#7fe0b8' : UI.goldHi;
  ctx.fillStyle = wcol; ctx.fillRect(bx + 1, by + 1, 5, bh - 2);
  // speaker portrait frame (Hades-style talking bust)
  const pbx = bx + 13, pby = by + 11, pbw = 72, pbh = bh - 22;
  ctx.fillStyle = '#0b1322'; ctx.fillRect(pbx, pby, pbw, pbh);
  ctx.fillStyle = mixHex(wcol, '#0b1020', 0.35); ctx.fillRect(pbx, pby, pbw, 1); ctx.fillRect(pbx, pby + pbh - 1, pbw, 1); ctx.fillRect(pbx, pby, 1, pbh); ctx.fillRect(pbx + pbw - 1, pby, 1, pbh);
  let drew = false;
  ctx.save(); ctx.beginPath(); ctx.rect(pbx + 1, pby + 1, pbw - 2, pbh - 2); ctx.clip();
  if (line.mark === 'hina' && rdflowReady('hina')) {
    drawRdflow(ctx, 'hina', pbx + (pbw - 64) / 2, pby + (pbh - 64) / 2, 1);
    drew = true;
  } else if (line.mark === 'fox' && rdflowReady('kiku')) {
    drawRdflow(ctx, 'kiku', pbx + (pbw - 64) / 2, pby + (pbh - 64) / 2, 1);
    drew = true;
  } else if (line.mark === 'hina') {
    drawActor(ctx, 'hina', pbx + pbw / 2, pby + pbh - 3, { clip: 'idle', t: time, dur: 0, dirX: 1, dirY: 0.1, face: 1, form: 0, alpha: 1, time, seed: 1, scale: 1 });
    drew = true;
  } else if (line.mark === 'fox') {
    drawActor(ctx, 'kiku', pbx + pbw / 2 - 2, pby + pbh - 3, { clip: 'idle', t: time + 0.7, dur: 0, dirX: -1, dirY: 0.1, face: -1, alpha: 1, time, seed: 2, scale: 1 });
    drew = true;
  } else if (line.mark === 'thief') {
    // cropped bust: the 150px Tamamo sheet framed as a portrait
    drawActor(ctx, 'thief', pbx + pbw / 2, pby + pbh + 44, { clip: 'idle', t: time, dur: 0, dirX: -1, dirY: 0.1, face: -1, phase: 0, alpha: 1, time, seed: 3, scale: 1 });
    drew = true;
  }
  if (!drew) {
    ctx.save(); ctx.globalAlpha = 0.9;
    if (line.mark === 'fox') drawGlyph(ctx, 'spirit', pbx + pbw / 2, pby + pbh / 2, 24, wcol, time);
    else if (line.mark === 'thief') drawGlyph(ctx, 'event', pbx + pbw / 2, pby + pbh / 2, 24, wcol, time);
    else drawGlyph(ctx, 'art', pbx + pbw / 2, pby + pbh / 2, 24, wcol, time);
    ctx.restore();
  }
  ctx.restore();
  const tx = bx + 96;
  drawDisplay(ctx, line.who, tx, by + 12, { scale: 1, color: wcol });
  drawText(ctx, `${d.i + 1}/${d.lines.length}`, bx + bw - 16, by + 12, { size: 1, color: UI.steel2, align: 'right' });
  const text = line.text;
  const lines = wrapText(ctx, text, bw - 124, 1);
  for (let i = 0; i < lines.length; i++) drawText(ctx, lines[i], tx, by + 34 + i * 12, { size: 1, color: UI.paper });
  const blink = Math.sin(time * 5) > -0.2 ? 1 : 0.4;
  ctx.save(); ctx.globalAlpha = blink;
  drawText(ctx, 'ENTER NEXT · ESC SKIP', bx + bw - 14, by + bh - 12, { size: 1, color: UI.goldHi, align: 'right' });
  ctx.restore();
}

function drawBossSlain(ctx, b, snap, time) {
  const st = b.stateT || 0;
  const inU = easeOutCubic(clamp01(st / 0.12));
  const inset = Math.round(56 * (1 - inU));
  const aIn = clamp01((st - 0.05) / 0.13);
  ctx.save();
  ctx.fillStyle = 'rgba(4,6,14,0.85)';
  ctx.fillRect(inset, 0, W - 2 * inset, 40);
  ctx.fillRect(inset, H - 40, W - 2 * inset, 40);
  ctx.globalAlpha = aIn;
  drawDisplay(ctx, 'SLAIN', W / 2, H / 2 - 54, { scale: 3, color: '#ffe9a8', align: 'center', outline: '#070a14' });
  const bname = (BOSSES[clamp(snap.header.region | 0, 0, 2)] || {}).name || '';
  if (bname) drawText(ctx, bname, W / 2, H / 2 - 30, { size: 1, color: '#ffe9a8', align: 'center', outline: '#070a14' });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
function drawRun(ctx, host, art, time, dt) {
  const snap = host.snap;
  if (!snap) return;
  const h = snap.header, p = snap.player, b = snap.boss;
  const region = REGIONS[clamp(h.region | 0, 0, 2)];
  const bgId = h.kind === 1 ? region.bgBoss : region.bg;
  const ambientId = ['shrine', 'bamboo', 'sanctum'][clamp(h.region | 0, 0, 2)];
  const vfx = host.vfx;
  snap.time = time;
  snap.scene = h.runScene;

  if (vfx && vfx.ambient) { try { vfx.ambient(ctx, clamp(h.region | 0, 0, 2), time, dt); } catch { drawAmbient(ctx, ambientId, time, false); } }
  else drawAmbient(ctx, ambientId, time, false);

  // World transform: shake + zoom kick + director camera (round 14).
  // - Gates room: fixed framing at (320,340) so every ring + label is in view.
  // - Arena: scroll with the Keeper (+ aim/velocity look-ahead).
  // - Boss: frame the midpoint of Keeper and boss, zooming out just enough
  //   to keep both on screen (boss is also leashed within ±280/±160 px).
  // Reduced motion keeps the follow camera (needed to see the game) but
  // drops look-ahead, shake and zoom kicks.
  const reduced = host.settings.reduced || !host.settings.shake;
  const sh = reduced ? 0 : Math.min(1, h.shake || 0);
  const sx = sh > 0 ? Math.sin(time * 83.1) * 5 * sh + Math.sin(time * 37.3) * 2 * sh : 0;
  const sy = sh > 0 ? Math.cos(time * 71.7) * 4 * sh : 0;
  const gateScene = h.runScene === RUN_SCENE.GATES && snap.choices.gateCount > 0;
  const bossLive = h.kind === 1 && b && b.present && (b.state | 0) !== 6;
  const camOn = !host.cleanShot && !!p;
  let zoomBase = 1, tcx = 320, tcy = 320;
  if (gateScene) { tcx = 320; tcy = 340; zoomBase = 1; }
  else if (camOn) {
    const tsp = Math.hypot(p.vx || 0, p.vy || 0);
    const vdx = (!reduced && tsp > 40) ? (p.vx || 0) / tsp : 0, vdy = (!reduced && tsp > 40) ? (p.vy || 0) / tsp : 0;
    const lookX = reduced ? 0 : clamp((p.aimX || 0) * 8 + vdx * 16, -22, 22);
    const lookY = reduced ? 0 : clamp((p.aimY || 0) * 5 + vdy * 10, -14, 14);
    tcx = p.x + lookX; tcy = p.y + lookY;
    if (bossLive) {
      tcx = (tcx + b.x) * 0.5; tcy = (tcy + b.y) * 0.5;
      const needX = W / (Math.abs(b.x - p.x) + 270);
      const needY = H / (Math.abs(b.y - p.y) + 310);
      zoomBase = clamp(Math.min(needX, needY, 1), 0.68, 1);
    }
  }
  host.camZoom = host.camZoom == null ? zoomBase : host.camZoom + (zoomBase - host.camZoom) * Math.min(1, dt * (reduced ? 9 : 3.5));
  const camZ = gateScene ? 1 : (host.camZoom || 1);
  const zoom = camZ + (reduced ? 0 : clamp(h.zoom || 0, -0.05, 0.12) * 0.7);
  if (gateScene) { host.camCx = 320; host.camCy = 340; }
  else if (camOn) {
    const hw = W / (2 * camZ), hh = H / (2 * camZ);
    tcx = clamp(tcx, -520 + hw, 1160 - hw);
    tcy = clamp(tcy, -120 + hh, 760 - hh);
    host.camCx = host.camCx == null ? tcx : host.camCx + (tcx - host.camCx) * Math.min(1, dt * 5.5);
    host.camCy = host.camCy == null ? tcy : host.camCy + (tcy - host.camCy) * Math.min(1, dt * 5.5);
  } else { host.camCx = 320; host.camCy = 320; }
  const camX = (host.camCx == null ? 320 : host.camCx) - W / 2;
  const camY = (host.camCy == null ? 320 : host.camCy) - H / 2;
  ctx.save();
  ctx.translate(Math.round(W / 2 + sx), Math.round(H / 2 + sy));
  ctx.scale(zoom, zoom);
  ctx.translate(-(W / 2 + camX), -(H / 2 + camY));

  drawBackdropWorld(ctx, bgId, time, host.art, { x: -520, y: -120, w: 1680, h: 880 });
  if (vfx) vfx.drawUnder(ctx, snap);

  // gates (room clear): floor rings under actors, label plates above all VFX
  if (!host.cleanShot && h.runScene === RUN_SCENE.GATES && snap.choices.gateCount > 0) drawGates(ctx, snap, host, time, 'rings');

  // Actors render into a transparent layer so one per-arena light grade
  // (cool moon from above, warm lantern pools at the sides) can be composited
  // only over character pixels (source-atop), then the layer is blitted.
  const { cv: layerCv, c: lctx } = actorLayer();
  lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, W, H);
  lctx.imageSmoothingEnabled = false;
  lctx.setTransform(ctx.getTransform());
  const actors = [];
  if (p) actors.push({ y: p.y + 2, player: true, draw: () => drawPlayerActor(lctx, p, time) });
  if (b && b.present) actors.push({ y: b.y + 1, draw: () => drawActor(lctx, BOSS_KINDS[clamp(h.region | 0, 0, 2)], b.x, b.y, bossPose(b, h, time)) });
  for (const e of snap.enemies) actors.push({ y: e.y + 1, draw: () => drawActor(lctx, ENEMY_KINDS[clamp(e.kind | 0, 0, 6)], e.x, e.y, enemyPose(e, time)) });
  actors.sort((a, c) => a.y - c.y);
  // the keeper is always drawn last (on top) so boss sprites never hide her
  for (const a of actors) if (!a.player) a.draw();
  for (const a of actors) if (a.player) a.draw();
  // Round 18: status pips above yokai (chill cyan / mark pink / burn orange).
  for (const e of snap.enemies) {
    const fl = e.flags | 0;
    let k = 0;
    const py = Math.round(e.y - 48);
    const pip = (col) => {
      const px = Math.round(e.x - 7 + k * 6);
      lctx.fillStyle = '#070a14'; lctx.fillRect(px - 1, py - 1, 6, 6);
      lctx.fillStyle = col; lctx.fillRect(px, py, 4, 4);
      k++;
    };
    if ((fl & 2) !== 0) pip('#7fd8ff');
    if ((fl & 4) !== 0) pip('#ff8ab0');
    if ((fl & 8) !== 0) pip('#ff9a4d');
  }
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  lctx.globalCompositeOperation = 'source-atop';
  lctx.drawImage(getActorGrade(h.region | 0), 0, 0);
  lctx.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(layerCv, 0, 0); ctx.restore();

  if (vfx) vfx.drawOver(ctx, snap);
  // Boss tells are large and can sit under the boss body or at the screen
  // edge (thin floor pass): re-stroke their edges above the actors so the
  // danger shape is always readable without hiding anyone.
  if (!host.cleanShot) drawBossTellOutlines(ctx, snap, time);
  if (!host.cleanShot && h.runScene === RUN_SCENE.GATES && snap.choices.gateCount > 0) drawGates(ctx, snap, host, time, 'labels');
  ctx.restore();

  // foreground ambient + post
  drawAmbient(ctx, ambientId, time, true);
  drawPostFx(ctx, time, { lowHp: p.hp <= 2.5 && p.hp > 0 ? (2.6 - p.hp) / 2.6 : 0, reduced });

  // moonrise / form aura glow around player (screen-space after restore)
  if (!host.cleanShot) drawTexts(ctx, snap, time);
  // flash (full-screen flashes are suppressed under reduced motion)
  if (!host.cleanShot && !host.settings.reduced && h.flash > 0.01) {
    ctx.fillStyle = `rgba(${Math.round(h.flashR)},${Math.round(h.flashG)},${Math.round(h.flashB)},${Math.min(0.35, h.flash * 0.4)})`;
    ctx.fillRect(0, 0, W, H);
  }

  // Boss slain letterbox stamp (during the 1.0 s death animation).
  if (!host.cleanShot && h.kind === 1 && b && b.present && (b.state | 0) === 6) drawBossSlain(ctx, b, snap, time);

  // run scenes
  if (h.runScene === RUN_SCENE.DRAFT) { drawDraft(ctx, host, snap, time); return; }
  if (h.runScene === RUN_SCENE.SHOP) { drawShop(ctx, host, snap, time); return; }
  if (h.runScene === RUN_SCENE.EVENT) { drawEvent(ctx, host, snap, time); return; }
  if (h.runScene === RUN_SCENE.DEAD) { drawHud(ctx, host, snap, time); drawDead(ctx, host, snap, time); return; }

  if (host.cleanShot) return;
  drawHud(ctx, host, snap, time);
  if (h.kind === 1 && b && b.present && (h.roomT || 0) < 1.35) drawBossIntro(ctx, snap, time);

  // Host overlays inside the run
  if (host.overlay === 'pause') drawPause(ctx, host, snap, time);
  else if (host.overlay === 'map') drawMap(ctx, host, snap, time);
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function easeOutCubic(u) { const c = 1 - clamp01(u); return 1 - c * c * c; }
// Attack phase timings mirrored from Blood atk_def (Round 8): wind-up /
// active contact / full recovery. Drives anticipation, snap and hold poses.
const HINA_ATK = {
  1: { a0: 0.080, a1: 0.155, dur: 0.28 },
  2: { a0: 0.080, a1: 0.150, dur: 0.30 },
  3: { a0: 0.105, a1: 0.200, dur: 0.42 },
  4: { a0: 0.190, a1: 0.300, dur: 0.52 },
  5: { a0: 0.160, a1: 0.280, dur: 0.56 },
  6: { a0: 0.050, a1: 0.150, dur: 0.34 },
};
function atkMotion(kind, t, dur, ax, ay, face, a0in, a1in) {
  const TA = HINA_ATK[kind] || HINA_ATK[1];
  const A = { a0: a0in > 0 ? a0in : TA.a0, a1: a1in > a0in ? a1in : TA.a1, dur: TA.dur };
  const hm = kind === 4 || kind === 5 ? 1.32 : kind === 3 ? 1.14 : kind === 6 ? 1.22 : 1.0;
  const pull = 3.2 * hm, push = (kind === 6 ? 9.0 : 5.4) * hm;
  if (t < A.a0) {
    const e = easeOutCubic(t / A.a0);
    return { offX: -ax * pull * e, offY: -ay * pull * 0.5 * e + 0.9 * e, rot: -0.13 * face * hm * e, sx: 1 + 0.045 * e, sy: 1 - 0.05 * e };
  }
  if (t <= A.a1) {
    const e = easeOutCubic((t - A.a0) / Math.max(0.001, A.a1 - A.a0));
    const amt = -pull + (push + pull) * e;
    return {
      offX: ax * amt, offY: ay * amt * 0.5 + 0.6 * (1 - e),
      rot: (-0.13 + 0.31 * e) * face * hm,
      sx: 1 + (0.045 + 0.10 * e) * hm, sy: 1 - (0.05 + 0.035 * e) * hm,
    };
  }
  // Hold the contact key pose, then settle back to guard in the last 55%.
  const r = clamp01((t - A.a1) / Math.max(0.001, (dur || A.dur) - A.a1));
  const hold = 1 - easeOutCubic((r - 0.38) / 0.62);
  return {
    offX: ax * push * hold, offY: ay * push * 0.5 * hold,
    rot: 0.18 * face * hm * hold,
    sx: 1 + 0.145 * hm * hold, sy: 1 - 0.085 * hm * hold,
  };
}

function playerPose(p, time) {
  const st = p.state | 0;
  let clip = 'idle', t = time, dur = 0;
  let rot = 0, sx = 1, sy = 1, offX = 0, offY = 0, alpha = 1;
  let ax = p.aimX || 0, ay = p.aimY || 0;
  const al = Math.hypot(ax, ay);
  if (al > 0.01) { ax /= al; ay /= al; } else { ax = p.face || 1; ay = 0; }
  const face = p.face || 1;
  if (st === 7) { clip = 'dead'; t = p.stateT; dur = 0.8; }
  else if (st === 2) {
    clip = 'dash'; t = p.stateT; dur = 0.15;
    rot = 0.13 * face; sx = 1.16; sy = 0.93;
  } else if (st === 3) {
    clip = 'parry'; t = p.stateT; dur = 0.28;
    offX = -ax * 1.2; rot = -0.07 * face; sx = 1.02; sy = 0.96;
  } else if (st === 4) {
    clip = 'cast'; t = p.stateT; dur = 0.16;
    const rc = Math.sin(Math.PI * clamp01((p.stateT || 0) / 0.14));
    offX = -ax * 2.6 * rc; rot = -0.05 * face * rc; sx = 1 + 0.04 * rc; sy = 1 - 0.025 * rc;
  } else if (st === 5) {
    clip = 'hurt'; t = p.stateT; dur = 0.2;
    const u = clamp01((p.stateT || 0) / 0.2), hx = p.hurtDirX || -face;
    offX = hx * 4 * (1 - u); rot = -0.14 * Math.sign(hx || 1) * (1 - u * 0.6); sy = 1 - 0.04 * (1 - u);
  } else if (st === 6) {
    clip = 'flip'; t = p.stateT; dur = 0.12;
    const u = clamp01((p.stateT || 0) / 0.12);
    sx = Math.max(0.16, Math.abs(Math.cos(Math.PI * u))); sy = 1 + 0.08 * Math.sin(Math.PI * u);
    alpha = 0.78 + 0.22 * Math.cos(Math.PI * u);
  } else if (st === 8) {
    clip = 'charge'; t = p.stateT; dur = 0.38;
    sy = 0.92; sx = 1.07; rot = -0.06 * face; offX = Math.sin(time * 60) * 0.35;
  } else if (st === 1) {
    const k = p.atkKind | 0;
    clip = k === 1 ? 'light1' : k === 2 ? 'light2' : k === 3 ? 'light3' : k === 4 ? 'heavy' : k === 5 ? 'cleave' : k === 6 ? 'dashatk' : 'cast';
    t = p.atkT; dur = p.atkDur || ({ 1: 0.28, 2: 0.30, 3: 0.42, 4: 0.52, 5: 0.56, 6: 0.34 }[k] || 0.3);
    if (k >= 1 && k <= 6) {
      const m = atkMotion(k, p.atkT, dur, ax, ay, face, p.atkAct0 || 0, p.atkAct1 || 0);
      rot = m.rot; sx = m.sx; sy = m.sy; offX = m.offX; offY = m.offY;
    }
  } else if (p.moving) {
    const sprint = Boolean(p.sprinting);
    clip = 'run'; t = (p.runT || 0) * (sprint ? 1.85 : 1.35); dur = 0;
    const sp = Math.min(1, Math.hypot(p.vx || 0, p.vy || 0) / (sprint ? 320 : 240));
    offY = -Math.abs(Math.sin((p.runT || 0) * (sprint ? 17.8 : 13))) * (sprint ? 0.8 : 1.3) * sp;
    sy = 1 + 0.015 * Math.sin((p.runT || 0) * 26);
    rot = (sprint ? 0.11 : 0.06) * face * sp;
  } else {
    sy = 1 + 0.012 * Math.sin(time * 2.2);
    offY = -0.6 * (0.5 + 0.5 * Math.sin(time * 2.2));
  }
  return {
    clip, t, dur, dirX: ax, dirY: ay, form: p.form | 0, weapon: p.weapon | 0, face,
    hitFlash: clamp((p.hitFlash || 0) * 5, 0, 1), alpha, time, seed: 0, scale: 1,
    offX, offY, rot, sx, sy, shadowK: st === 2 ? 0.85 : 1,
    inv: p.inv, parryT: p.parryT, atkActive: p.atkActive, parrySuccessT: p.parrySuccessT,
    atkAct0: p.atkAct0 || 0, atkAct1: p.atkAct1 || 0,
  };
}

function enemyPose(e, time) {
  const st = e.state | 0;
  let clip = 'chase', t = time + e.idx * 0.37, dur = 0;
  let rot = 0, sx = 1, sy = 1, offX = 0, offY = 0, alpha = 1;
  let dx, dy;
  if (st === 1) {
    // Chase drives direction from true velocity; fall back to stored facing.
    dx = e.vx || 0; dy = e.vy || 0;
    if (Math.hypot(dx, dy) <= 4) { dx = e.face || 1; dy = 0.35; }
  } else {
    dx = e.aimX; dy = e.aimY;
    if (!dx && !dy) { dx = e.vx; dy = e.vy; }
    if (!dx && !dy) { dx = e.face || 1; dy = 0.35; }
  }
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const face = st === 1 ? (e.face || 1) : (Math.abs(dx) > 0.05 ? Math.sign(dx) : (e.face || 1));
  let hitFlash = clamp((e.hitFlash || 0) * 6, 0, 1);
  if (st === 0) {
    clip = 'rise'; t = clamp(e.spawnT, 0, 0.42); dur = 0.42;
    const u = clamp01((e.spawnT || 0) / 0.42), e2 = easeOutCubic(u);
    sy = 0.72 + 0.28 * e2; sx = 1.08 - 0.08 * e2; alpha = 0.35 + 0.65 * e2; offY = 5 * (1 - e2);
  } else if (st === 2) {
    // Wind-up: coil back + crouch while a white-hot gleam ramps up (the
    // Hades "gleaming white" anticipation tell), with a late tremble.
    clip = 'windup'; t = e.stateT; dur = Math.max(0.08, e.stateDur);
    const u = clamp01((e.stateT || 0) / Math.max(0.08, e.stateDur));
    // Coil only ramps after the settle beat (matches the two-stage strip).
    const e2 = easeOutCubic(clamp01((u - 0.32) / 0.68));
    offX = -dx * 3.2 * e2; offY = -dy * 2.0 * e2 + 0.8 * e2;
    rot = -0.14 * face * e2; sx = 1 + 0.07 * e2; sy = 1 - 0.07 * e2;
    if (u > 0.78) { offX += Math.sin(time * 52 + e.idx * 1.9) * 0.7; offY += Math.cos(time * 47 + e.idx) * 0.5; }
    const gleam = u > 0.3 ? clamp01((u - 0.3) / 0.55) : 0;
    if (gleam > 0) hitFlash = Math.max(hitFlash, gleam * (0.62 + 0.22 * Math.sin(time * 36 + e.idx * 1.3)));
  } else if (st === 3) {
    clip = 'strike'; t = e.stateT; dur = Math.max(0.06, e.stateDur);
    const u = clamp01((e.stateT || 0) / Math.max(0.06, e.stateDur)), e2 = easeOutCubic(u);
    offX = dx * 7.5 * e2; offY = dy * 4.5 * e2; rot = 0.16 * face * e2; sx = 1 + 0.12 * e2; sy = 1 - 0.08 * e2;
  } else if (st === 4) {
    // Recovery: visible slump = punish window.
    clip = 'recover'; t = e.stateT; dur = Math.max(0.08, e.stateDur);
    const u = clamp01((e.stateT || 0) / Math.max(0.08, e.stateDur));
    sx = 1.035; sy = 0.925; rot = 0.09 * face * (1 - 0.35 * u); offX = -dx * 1.2 * (1 - u);
  } else if (st === 7) {
    clip = 'stun'; t = e.stateT; dur = 0;
    rot = Math.sin(time * 16 + e.idx * 2.1) * 0.09; sy = 0.95; sx = 1.03;
  } else if (st === 1) {
    const mv = Math.hypot(e.vx || 0, e.vy || 0);
    if (mv > 4) { rot = 0.08 * (e.vx >= 0 ? 1 : -1) * Math.min(1, mv / 60); offY = -Math.abs(Math.sin(time * 9 + e.idx * 1.7)) * 1.4; }
  }
  // flinch pop on real damage (not the wind-up gleam tell)
  const rawHf = clamp((e.hitFlash || 0) * 6, 0, 1);
  if (rawHf > 0.08 && st !== 2) {
    const pop = rawHf * 0.085;
    sx *= 1 + pop; sy *= 1 - pop * 0.6;
    rot += (e.face || 1) * -0.05 * rawHf;
  }
  return {
    clip, t, dur, dirX: st === 1 ? (e.face || 1) : dx, dirY: dy, elite: e.elite, face, hitFlash, flags: e.flags | 0, state: st, stateT: e.stateT, stateDur: e.stateDur,
    attackType: e.attackType | 0, moveId: e.attackType | 0, seed: e.idx, time, alpha, scale: 1,
    offX, offY, rot, sx, sy,
  };
}

function bossPose(b, h, time) {
  const st = b.state | 0;
  let clip = 'idle', t = time, dur = 0;
  let rot = 0, sx = 1, sy = 1, offX = 0, offY = 0, hitFlash = clamp((b.hitFlash || 0) * 5, 0, 1);
  let dx = b.aimX, dy = b.aimY;
  if (!dx && !dy) { dx = b.face || 1; dy = 0.4; }
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const face = Math.abs(dx) > 0.05 ? Math.sign(dx) : (b.face || 1);
  if (st === 0) {
    if ((h.roomT || 0) < 0.9) { clip = 'intro'; t = h.roomT || 0; dur = 0.9; } else { clip = 'idle'; t = time; }
    sy = 1 + 0.01 * Math.sin(time * 1.8);
  } else if (st === 1) {
    clip = 'tell'; t = b.stateT; dur = Math.max(0.1, b.stateDur);
    const u = clamp01((b.stateT || 0) / Math.max(0.1, b.stateDur)), e2 = easeOutCubic(clamp01((u - 0.30) / 0.70));
    offX = -dx * 3.5 * e2; offY = -dy * 2.0 * e2; rot = -0.07 * face * e2; sx = 1 + 0.035 * e2; sy = 1 - 0.035 * e2;
    if (u > 0.78) { offX += Math.sin(time * 46 + b.x * 0.1) * 0.9; }
    const gleam = u > 0.35 ? clamp01((u - 0.35) / 0.55) : 0;
    if (gleam > 0) hitFlash = Math.max(hitFlash, gleam * (0.42 + 0.18 * Math.sin(time * 30)));
  } else if (st === 2) {
    clip = 'strike'; t = b.stateT; dur = Math.max(0.08, b.stateDur);
    const u = clamp01((b.stateT || 0) / Math.max(0.08, b.stateDur)), e2 = easeOutCubic(u);
    offX = dx * 6 * e2; offY = dy * 3.5 * e2; rot = 0.06 * face * e2; sx = 1 + 0.04 * e2; sy = 1 - 0.03 * e2;
  } else if (st === 3) {
    clip = 'recover'; t = b.stateT; dur = Math.max(0.1, b.stateDur);
    sy = 0.965; sx = 1.02; rot = 0.035 * face;
  } else if (st === 4) {
    clip = 'phaseShift'; t = b.stateT; dur = Math.max(0.3, b.stateDur);
    const u = clamp01((b.stateT || 0) / Math.max(0.3, b.stateDur));
    const pulse = Math.sin(Math.PI * clamp01(u * 1.6));
    sx = 1 + 0.07 * pulse; sy = 1 + 0.07 * pulse; hitFlash = Math.max(hitFlash, 0.45 * pulse);
  } else if (st === 5) {
    clip = 'break'; t = b.stateT; dur = 1.5;
    rot = Math.sin(time * 14) * 0.06 * (1 - clamp01((b.stateT || 0) / 1.5) * 0.5);
    sy = 0.94; sx = 1.04;
  } else if (st === 6) {
    clip = 'dead'; t = b.stateT; dur = 1.0;
  }
  if (b.counterStance) { clip = 'counter'; t = b.stanceT; dur = 1.1; rot = -0.04 * face; }
  const bHf = clamp((b.hitFlash || 0) * 5, 0, 1);
  if (bHf > 0.1 && st !== 1) { const pop = bHf * 0.035; sx *= 1 + pop; sy *= 1 - pop * 0.6; }
  return {
    clip, t, dur, dirX: dx, dirY: dy, phase: b.phase | 0, enraged: (b.phase | 0) >= 1, face,
    hitFlash, moveId: b.moveId | 0, state: st, stateT: b.stateT, stateDur: b.stateDur,
    seed: 7, time, alpha: 1, scale: h.region === 2 ? 1.12 : 1, counter: b.counterStance,
    offX, offY, rot, sx, sy,
  };
}

// Round 15: visible weapon identity. Katana (pale steel), tessen (pink fan
// wedge) and odachi (long gold cleaver) are drawn in-hand and swing with the
// real attack window, so the HUD weapon name matches what the Keeper is doing.
function drawWeapon(lctx, p, time) {
  const w = p.weapon | 0;
  const face = (p.face || 1) >= 0 ? 1 : -1;
  const st = p.state | 0;
  const kind = p.atkKind | 0;
  let swing = 0.85;
  let active = 0;
  if (st === 1 && kind >= 1 && kind <= 6) {
    const dur = p.atkDur || 0.3;
    const a0 = p.atkAct0 > 0 ? p.atkAct0 : 0.08;
    const a1 = p.atkAct1 > a0 ? p.atkAct1 : 0.15;
    const t = p.atkT || 0;
    if (t < a0) swing = -1.15 + 0.22 * (t / Math.max(0.001, a0));
    else if (t <= a1) { const u = (t - a0) / Math.max(0.001, a1 - a0); swing = -0.93 + 2.0 * (1 - Math.pow(1 - u, 3)); active = 1; }
    else swing = 1.07 - 0.3 * Math.min(1, (t - a1) / Math.max(0.001, dur - a1));
    if (kind === 5) swing = -1.1 + 2.2 * Math.min(1, t / Math.max(0.001, a1)); // Ω cleave spins wider
  } else if (st === 2) swing = 1.25;
  else if (st === 3) swing = -0.45;
  else if (st === 4) swing = -0.15;
  else if (st === 5) swing = 0.4;
  else if (p.moving) swing = p.sprinting ? 1.18 : 0.92 + Math.sin((p.runT || 0) * 13) * 0.16;
  const ang = face > 0 ? swing : Math.PI - swing;
  const bobY = p.moving && st === 0 ? -Math.abs(Math.sin((p.runT || 0) * 13)) * 0.9 : 0;
  const hx = p.x + face * 4.5, hy = p.y - 19 + bobY;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const dark = '#121628';
  const put = (x, y, ww, hh, col) => { lctx.fillStyle = col; lctx.fillRect(Math.round(x), Math.round(y), ww, hh); };
  if (w === 1) {
    // Tessen fan: a 3-rib wedge of pale pink/white blades.
    const L = 12;
    for (let i = -2; i <= 2; i++) {
      const a = ang + i * 0.17;
      for (let s2 = 2; s2 <= 5; s2++) {
        const u = s2 / 5;
        put(hx + Math.cos(a) * L * u - 1, hy + Math.sin(a) * L * u - 1, 2, 2, i === 0 ? '#fff3f8' : (i % 2 === 0 ? '#ffd0de' : '#f5b0c3'));
      }
    }
    put(hx - 1, hy - 1, 3, 3, dark);
    put(hx - 1, hy - 1, 2, 2, '#ffe9a8');
  } else {
    const L = w === 2 ? 27 : 18;
    const col = w === 2 ? '#ffd98a' : '#dfeefc';
    const hot = w === 2 ? '#fff6dc' : '#ffffff';
    // ink outline first
    for (let s2 = 2; s2 <= L; s2++) put(hx + cos * s2 - 1, hy + sin * s2 - 1, 3, 3, dark);
    // blade body (thicker for odachi)
    const bw = w === 2 ? 2 : 1;
    for (let s2 = 2; s2 <= L; s2++) {
      const tip = s2 > L * 0.62;
      put(hx + cos * s2 - 1 + (tip ? 1 : 0), hy + sin * s2 - 1 + (tip ? 1 : 0), tip ? bw : bw + 1, tip ? bw : bw + 1, tip ? hot : col);
    }
    // guard
    put(hx + cos * 2 - 2, hy + sin * 2 - 2, 4, 4, w === 2 ? '#f6c453' : '#b9a6ff');
    if (active && w === 2) {
      lctx.save();
      lctx.globalAlpha = 0.5; lctx.strokeStyle = '#ffe9a8'; lctx.lineWidth = 1.5;
      lctx.beginPath();
      if (face > 0) lctx.arc(hx, hy, L, -1.0, 1.05); else lctx.arc(hx, hy, L, Math.PI - 1.05, Math.PI + 1.0);
      lctx.stroke(); lctx.restore();
    }
  }
}

// Player sprite + Hades-style dash / dash-strike afterimage trail (tinted
// silhouettes trailing behind travel direction).
function drawPlayerActor(lctx, p, time) {
  const st = p.state | 0;
  const col = (p.form | 0) === 1 ? '#9db7ff' : '#ffd9e6';
  // Hades II Omega channel: a contracting Magick ring while holding Special.
  if (st === 1 && (p.atkKind | 0) === 4 && p.chargeHeld && (p.chargeT || 0) > 0.025) {
    const u = clamp01((p.chargeT || 0) / 0.15);
    const canPay = (p.magick || 0) >= 15;
    const rr = 30 - 18 * u;
    lctx.save();
    lctx.strokeStyle = canPay ? '#8fe4ff' : '#ff9a8a';
    lctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 26);
    lctx.lineWidth = 1.5;
    lctx.beginPath(); lctx.ellipse(p.x, p.y - 1, rr, rr * 0.55, 0, 0, Math.PI * 2); lctx.stroke();
    // converging sparks
    lctx.fillStyle = canPay ? '#d8f6ff' : '#ffd0c4';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + time * 3 + u * 2;
      lctx.fillRect(Math.round(p.x + Math.cos(a) * (rr + 6)), Math.round(p.y - 1 + Math.sin(a) * (rr + 6) * 0.55), 2, 2);
    }
    lctx.restore();
  }
  // Hades II Sprint: one faint afterimage + wind streaks along velocity.
  if (p.sprinting) {
    const vx = p.vx || 0, vy = p.vy || 0, sp = Math.hypot(vx, vy) || 1;
    const dx = vx / sp, dy = vy / sp;
    drawActor(lctx, 'hina', p.x - dx * 11, p.y - dy * 11, {
      clip: 'run', t: (p.runT || 0) * 1.85, dur: 0, dirX: dx, dirY: dy, face: p.face || 1, form: p.form | 0,
      silhouette: col, alpha: 0.2, shadow: false,
    });
    lctx.save(); lctx.fillStyle = col; lctx.globalAlpha = 0.42;
    for (let i = -1; i <= 1; i++) {
      const bx0 = p.x - dx * (15 + i * 2) - dy * 5 * i, by0 = p.y - 22 - dy * (15 + i * 2) + dx * 5 * i;
      for (let s = 0; s < 6; s++) lctx.fillRect(Math.round(bx0 - dx * s * 4), Math.round(by0 - dy * s * 2.4), s < 2 ? 2 : 1, 1);
    }
    lctx.restore();
  }
  // swing smear: three crisp speed-lines trailing the blade on contact frames
  if (st === 1) {
    const k = p.atkKind | 0, A = HINA_ATK[k];
    if (A && p.atkT >= A.a0 - 0.008 && p.atkT <= A.a1 + 0.03) {
      const al = Math.hypot(p.aimX, p.aimY) || 1, dx = p.aimX / al, dy = p.aimY / al;
      const u = clamp01((p.atkT - A.a0) / Math.max(0.001, A.a1 - A.a0));
      const fade = 1 - u * 0.55;
      lctx.save();
      lctx.fillStyle = (p.form | 0) === 1 ? '#cfe8ff' : '#fff4f8';
      lctx.globalAlpha = 0.6 * fade;
      for (let i = -1; i <= 1; i++) {
        const px = -dy * 5.5 * i, py = dx * 4.5 * i;
        const len = (14 + u * 10 + (k === 4 || k === 5 ? 8 : 0)) * (i === 0 ? 1.2 : 0.85);
        const bx = Math.round(p.x + px - dx * (11 + i * 2)), by = Math.round(p.y - 23 + py - dy * 11);
        lctx.fillRect(bx, by, 2, 2);
        for (let sIdx = 1; sIdx <= Math.round(len / 4); sIdx++) {
          lctx.fillRect(Math.round(bx + px * 0.0 - dx * sIdx * 4), Math.round(by - dy * sIdx * 2.4), 1 + (sIdx > 2 ? 0 : 1), 1);
        }
      }
      lctx.restore();
    }
  }
  if (st === 2) {
    const dx = p.dashDirX || 1, dy = p.dashDirY || 0;
    for (let i = 3; i >= 1; i--) {
      drawActor(lctx, 'hina', p.x - dx * i * 13, p.y - dy * i * 13, {
        clip: 'dash', t: 0.06, dur: 0.15, dirX: dx, dirY: dy, face: p.face || 1, form: p.form | 0,
        silhouette: col, alpha: 0.36 - i * 0.085, shadow: false,
      });
    }
  } else if (st === 1 && (p.atkKind | 0) === 6) {
    const al = Math.hypot(p.aimX, p.aimY) || 1, dx = p.aimX / al, dy = p.aimY / al;
    for (let i = 2; i >= 1; i--) {
      drawActor(lctx, 'hina', p.x - dx * i * 10, p.y - dy * i * 10, {
        clip: 'dash', t: 0.06, dur: 0.15, dirX: dx, dirY: dy, face: p.face || 1, form: p.form | 0,
        silhouette: col, alpha: 0.27 - i * 0.07, shadow: false,
      });
    }
  }
  drawActor(lctx, 'hina', p.x, p.y, playerPose(p, time));
  drawWeapon(lctx, p, time);
}

// ---------------------------------------------------------------------------
// Gates (room clear)
// ---------------------------------------------------------------------------
// part = 'rings' (floor layer under actors) | 'labels' (above VFX so rewards
// can never bury the choice) | 'all'.
function drawGates(ctx, snap, host, time, part = 'all') {
  const gates = snap.choices.gates, h = snap.header;
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i], info = GATES[g.type] || GATES[0];
    const near = h.gateNear === i;
    const rx = g.r, ry = g.r * 0.62;
    const col = info.color || '#f6c453';
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + i * 1.7);
    const c = hexToRgb(col);
    if (part !== 'labels') {
      ctx.save();
      // floor glow (soft; never bright enough to wash out the floor plate)
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(g.x, g.y, rx * 0.15, g.x, g.y, rx * 1.25);
      rg.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${0.13 + pulse * 0.05})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.translate(g.x, g.y); ctx.scale(1, 0.62); ctx.translate(-g.x, -g.y);
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(g.x, g.y, rx * 1.25, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.restore();
      // ring
      ctx.save();
      ctx.strokeStyle = col; ctx.lineWidth = near ? 3 : 2; ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.ellipse(g.x, g.y, rx, ry, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(g.x, g.y, rx - 3, ry - 2, 0, 0, TAU); ctx.stroke();
      if (near && h.gateDwell > 0) {
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 4; ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.ellipse(g.x, g.y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(h.gateDwell, 0, 1)); ctx.stroke();
      }
      ctx.restore();
      // rising motes
      for (let k = 0; k < 4; k++) {
        const p = ((time * 0.6 + k * 0.25 + i * 0.13) % 1);
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.65 * (1 - p)})`;
        ctx.fillRect(Math.round(g.x + Math.sin(k * 2.1 + i) * rx * 0.5), Math.round(g.y - p * 60), 2, 2);
      }
    }
    if (part !== 'rings') {
      // floating glyph
      const gy = g.y - 46 + Math.sin(time * 2 + i) * 3;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gg = ctx.createRadialGradient(g.x, gy, 2, g.x, gy, 28);
      gg.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},0.24)`); gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg; ctx.fillRect(g.x - 30, gy - 30, 60, 60);
      ctx.restore();
      drawGlyph(ctx, info.glyph, g.x, gy, 26, col, time);
      // label plate (near-opaque, drawn above all VFX)
      const lw = Math.max(textWidth(info.label, 2) + 26, textWidth(info.sub || '', 1) + 22);
      const ly = g.y - 82;
      panel(ctx, g.x - lw / 2, ly, lw, 34, { fill: 'rgba(7,11,24,0.96)', border: near ? '#ffe9a8' : 'rgba(246,196,83,0.7)', accent: near ? '#ffe9a8' : null, inner: 'rgba(180,211,230,0.10)' });
      drawText(ctx, info.label, g.x, ly + 7, { size: 2, color: near ? '#fff3d6' : UI.paper, align: 'center' });
      drawText(ctx, info.sub || '', g.x, ly + 22, { size: 1, color: near ? UI.goldHi : UI.steel2, align: 'center' });
      if (near) keycap(ctx, 'ENTER', g.x - 20, g.y + 8, { active: true });
    }
  }
}
const TELL_COL = { 0: '#ffe9a8', 1: '#7ff0e4', 2: '#ff8a86', 3: '#ffd0dc', 4: '#fff8ec' };

let _actorLayer = null, _actorCtx = null;
const _actorGrades = {};
function actorLayer() {
  if (!_actorLayer) {
    _actorLayer = document.createElement('canvas'); _actorLayer.width = W; _actorLayer.height = H;
    _actorCtx = _actorLayer.getContext('2d');
  }
  return { cv: _actorLayer, c: _actorCtx };
}
function getActorGrade(regionId) {
  const r = clamp(regionId | 0, 0, 2);
  if (_actorGrades[r]) return _actorGrades[r];
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const [top, bottom, warm] = [
    ['rgba(86,108,186,0.34)', 'rgba(40,26,40,0.16)', 'rgba(255,158,96,0.30)'],
    ['rgba(52,132,132,0.34)', 'rgba(14,40,44,0.18)', 'rgba(176,238,186,0.20)'],
    ['rgba(122,96,214,0.36)', 'rgba(58,22,70,0.20)', 'rgba(255,128,172,0.24)'],
  ][r];
  // cool moonlit top arc, warm lantern pools at the sides, tinted floor bounce
  const lg = g.createLinearGradient(0, 0, 0, H);
  lg.addColorStop(0, top); lg.addColorStop(0.52, 'rgba(0,0,0,0)'); lg.addColorStop(1, bottom);
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  for (const lx of [70, 570]) {
    const rg = g.createRadialGradient(lx, 160, 8, lx, 160, 200);
    rg.addColorStop(0, warm); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
  }
  const mg = g.createRadialGradient(320, 10, 8, 320, 10, 250);
  mg.addColorStop(0, 'rgba(214,228,255,0.20)'); mg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = mg; g.fillRect(0, 0, W, H);
  _actorGrades[r] = c; return c;
}

function drawBossTellOutlines(ctx, snap, time) {
  const tels = snap.telegraphs;
  if (!tels || !tels.length) return;
  ctx.save();
  ctx.lineJoin = 'round';
  for (const t of tels) {
    if (t.owner !== 1) continue;
    const k = clamp(t.t / Math.max(0.01, t.dur), 0, 1);
    const col = TELL_COL[t.style] || '#ffe9a8';
    const a = 0.66 + 0.3 * k;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.globalAlpha = a; ctx.lineWidth = 2.4;
    if (t.shape === 0) {
      const ang = Math.atan2(t.ay, t.ax), hw = Math.max(4, t.b), len = t.a;
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(ang);
      ctx.strokeRect(0.5, -hw + 0.5, len, hw * 2 - 1);
      // leading chevron at the far end
      const cxm = len - 4, s = Math.min(7, hw * 0.5 + 2);
      ctx.beginPath(); ctx.moveTo(cxm - s, -hw + 3); ctx.lineTo(cxm + 2, 0); ctx.lineTo(cxm - s, hw - 3); ctx.stroke();
      ctx.restore();
    } else if (t.shape === 2) {
      const ang = Math.atan2(t.ay, t.ax), half = Math.max(0.12, t.b);
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + Math.cos(ang - half) * t.a, t.y + Math.sin(ang - half) * t.a);
      ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + Math.cos(ang + half) * t.a, t.y + Math.sin(ang + half) * t.a);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(t.x, t.y, t.a, ang - half, ang + half); ctx.stroke();
    } else if (t.shape === 1) {
      ctx.beginPath(); ctx.arc(t.x, t.y, t.a, 0, TAU); ctx.stroke();
    } else if (t.shape === 3) {
      ctx.beginPath(); ctx.arc(t.x, t.y, t.a, 0, TAU); ctx.stroke();
      if (t.b > 0) { ctx.globalAlpha = a * 0.6; ctx.beginPath(); ctx.arc(t.x, t.y, t.b, 0, TAU); ctx.stroke(); }
    }
  }
  ctx.restore();
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// ---------------------------------------------------------------------------
// Floating texts — Hades-style: ordinary damage hits accumulate into a single
// ticking number when they land close together in time+space; criticals break
// out onto their own number (patch 040/041 behaviour).
// ---------------------------------------------------------------------------
let _dmgAcc = [];
let _dmgRun = -1;
let _dmgSlots = [];
function drawTexts(ctx, snap, time) {
  const rt = (snap.header && snap.header.runTime) || 0;
  if (rt < _dmgRun - 0.5 || rt - _dmgRun > 2.5) { _dmgAcc.length = 0; _dmgSlots.length = 0; }
  _dmgRun = rt;
  const placed = [];
  for (const t of snap.texts) {
    const k = (t.t || 0) / (t.dur || 0.7);
    if (k < 0) continue;
    if (t.kind === 0) {
      // Same text persists across snapshots in a fixed slot: only accumulate
      // on its first observed frame (new slot, age reset, or value change).
      const si = t.idx | 0, prev = _dmgSlots[si];
      if (prev && t.t >= prev.age - 0.001 && t.value === prev.value && t.kind === prev.kind) continue;
      _dmgSlots[si] = { age: t.t, value: t.value, kind: t.kind };
      // accumulate into a nearby live counter (same target area)
      let hit = null;
      for (const a of _dmgAcc) {
        if (Math.abs(a.x - t.x) < 26 && Math.abs(a.y - t.y) < 30 && time - a.born < 0.55) { hit = a; break; }
      }
      if (hit) {
        hit.value += +t.value || 0;
        hit.born = time; hit.ttl = Math.max(hit.ttl, 0.78); hit.pop = 1.0;
        hit.big = hit.big || hit.value >= 45;
      } else {
        _dmgAcc.push({ x: t.x, y: t.y, value: +t.value || 0, born: time, ttl: 0.78, pop: 1.0, big: t.value >= 45 });
      }
      continue;
    }
    const alpha = k > 0.7 ? clamp(1 - (k - 0.7) / 0.3, 0, 1) : 1;
    const rise = Math.min(22, k * 30);
    let x = Math.round(t.x), y = Math.round(t.y - rise);
    for (let tries = 0; tries < 6 && placed.some((q) => Math.abs(q.x - x) < 15 && Math.abs(q.y - y) < 9); tries++) {
      x += (tries % 2 === 0 ? 1 : -1) * (13 + tries * 2);
      y -= 8;
    }
    placed.push({ x, y });
    ctx.save(); ctx.globalAlpha = alpha;
    let txt = String(Math.round(t.value));
    let col = UI.paper, big = false;
    if (t.kind === 1) { col = '#ff6a6a'; big = true; }
    else if (t.kind === 2) { col = '#ffe08a'; big = true; txt = String(Math.round(t.value)) + '!'; }
    else if (t.kind === 3) {
      const w = TEXT_WORDS[Math.round(t.value)] || '';
      txt = w; col = w === 'CLEAR' ? '#ffe9a8' : w === 'PARRY' ? '#ffe9a8' : w === 'BREAK' ? '#ffd45e' : w === 'DODGE!' ? '#7fe0b8' : w === 'COUNTER' ? '#c98bff' : UI.steel4; big = true;
    }
    else if (t.kind === 4) { txt = '+' + Math.round(t.value); col = '#8ff0c4'; big = true; }
    else if (t.kind === 5) { txt = TEXT_WORDS[Math.round(t.value)] || ''; col = '#ffe9a8'; big = true; }
    else if (t.kind === 6) { txt = '+' + Math.round(t.value); col = '#ffd45e'; }
    if (t.size >= 2) big = true;
    if (big) drawDisplay(ctx, txt, x, y, { scale: 1, color: col, align: 'center', outline: '#0a0d1c', shadow: 'rgba(0,0,0,0.5)' });
    else drawText(ctx, txt, x, y, { size: 1, color: col, align: 'center', outline: '#0a0d1c' });
    ctx.restore();
  }
  // accumulated damage counters (rise, fade, pop on each new hit)
  for (let i = _dmgAcc.length - 1; i >= 0; i--) {
    const a = _dmgAcc[i];
    const age = time - a.born;
    if (age > a.ttl) { _dmgAcc.splice(i, 1); continue; }
    const fade = age > a.ttl - 0.24 ? Math.max(0, (a.ttl - age) / 0.24) : 1;
    a.pop = Math.max(0, (a.pop || 0) - 0.16);
    const rise = Math.min(16, age * 26);
    const x = Math.round(a.x), y = Math.round(a.y - 16 - rise);
    ctx.save(); ctx.globalAlpha = fade;
    const txt = String(Math.round(a.value));
    if (a.big) drawDisplay(ctx, txt, x, y, { scale: 1, color: '#ffe9a8', align: 'center', outline: '#0a0d1c', shadow: 'rgba(0,0,0,0.5)' });
    else drawText(ctx, txt, x, y, { size: 1, color: '#fff8ec', align: 'center', outline: '#0a0d1c' });
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
function drawHud(ctx, host, snap, time) {
  const h = snap.header, p = snap.player;
  // --- top-left: petals + moonrise
  const hp = Math.max(0, Math.ceil(p.hp)), maxHp = Math.round(p.maxHp);
  panel(ctx, 8, 6, 156, 58, { fill: 'rgba(7,11,24,0.84)', inner: 'rgba(180,211,230,0.08)' });
  const pipsPerRow = 8;
  for (let i = 0; i < maxHp; i++) {
    const row = Math.floor(i / pipsPerRow), colI = i % pipsPerRow;
    const full = i < hp;
    const pulse = full && hp <= 2 ? (Math.sin(time * 8) > 0 ? 1 : 0.5) : 1;
    ctx.save(); if (pulse < 1) ctx.globalAlpha = pulse;
    drawPetalPip(ctx, 15 + colI * 17, 11 + row * 9, full && p.shield > 0 ? true : full, {
      color: p.shield > 0 ? '#b4d3e6' : '#f5b0c3', hi: '#fff8ec',
    });
    ctx.restore();
  }
  // bloom bar
  const bx = 15, by = 36, bw = 104, bh = 5;
  const moonActive = p.bloomT > 0;
  bar(ctx, bx, by, bw, bh, moonActive ? clamp(p.bloomT / (5.5 + 0.5 * (snap.choices.lv[20] || 0)), 0, 1) : p.bloom / 100, moonActive ? '#ffe08a' : '#f5b0c3', { glow: true });
  drawText(ctx, moonActive ? 'MOONRISE' : 'BLOOM', bx, by - 8, { size: 1, color: moonActive ? '#ffe9a8' : UI.petalHi });
  if (moonActive) drawText(ctx, `${p.bloomT.toFixed(1)}S`, bx + bw, by - 8, { size: 1, color: '#fff3d6', align: 'right' });
  // Hades II Magick bar: fuels the Omega Special (hold Special to spin-cleave).
  const mMax = Math.max(1, p.magickMax || 60), mFrac = clamp((p.magick || 0) / mMax, 0, 1);
  const mReady = (p.magick || 0) >= 15;
  bar(ctx, bx, 53, bw, 5, mFrac, mReady ? '#6fd0ff' : '#4a7fa8', { glow: mReady });
  drawText(ctx, 'MAGICK', bx, 45, { size: 1, color: mReady ? '#a8e6ff' : UI.steel2 });
  drawText(ctx, `${Math.floor(p.magick || 0)}/${Math.round(mMax)}`, bx + bw, 45, { size: 1, color: mReady ? '#d8f4ff' : UI.steel2, align: 'right' });
  // gilt chip under HP panel
  panel(ctx, 8, 67, 128, 16, { fill: 'rgba(7,11,24,0.8)', corner: false, border: 'rgba(180,211,230,0.35)', inner: null });
  drawGlyph(ctx, 'coin', 17, 75, 9, UI.gold);
  drawText(ctx, String(h.gilt), 26, 72, { size: 1, color: UI.goldHi });
  drawText(ctx, `KILLS ${h.kills}`, 80, 72, { size: 1, color: UI.steel3 });

  // --- top-right: style rank
  const rank = STYLE_RANKS[clamp(h.styleRank | 0, 0, 4)];
  panel(ctx, W - 118, 6, 110, 38, { fill: 'rgba(7,11,24,0.84)', inner: 'rgba(180,211,230,0.08)' });
  drawDisplay(ctx, rank.name, W - 104, 12, { scale: 2, color: rank.color, outline: '#070a14' });
  drawText(ctx, rank.word, W - 70, 13, { size: 1, color: rank.color });
  const next = STYLE_RANKS[Math.min(4, (h.styleRank | 0) + 1)];
  const curMin = rank.min, nextMin = next.min;
  const frac = curMin === nextMin ? 1 : clamp((h.styleScore - curMin) / (nextMin - curMin), 0, 1);
  bar(ctx, W - 106, 34, 86, 4, frac, rank.color);

  // --- top-center: wave pill or boss bar
  if (h.kind === 1 && snap.boss.present) {
    const b = snap.boss, def = BOSSES[clamp(h.region | 0, 0, 2)];
    const bw2 = 288, x0 = (W - bw2) / 2, y0 = 6;
    panel(ctx, x0 - 8, y0, bw2 + 16, 44, { fill: 'rgba(7,11,24,0.84)', inner: 'rgba(180,211,230,0.08)' });
    drawDisplay(ctx, def.name, W / 2, y0 + 6, { scale: 1, color: '#fff3d6', align: 'center', outline: '#070a14' });
    // phase pips
    drawText(ctx, b.phase ? 'ENRAGED' : 'PHASE 1', x0 + bw2 - 2, y0 + 6, { size: 1, color: b.phase ? '#ff8f66' : UI.steel2, align: 'right' });
    // hp bar with delayed ghost drain (round 13, Delayed Health Bars trick):
    // a pale strip holds the pre-hit value briefly, then drains to current.
    const frac = clamp(b.hp / Math.max(1, b.maxHp), 0, 1);
    const nowT = host.time || 0;
    if (host._bgMax !== b.maxHp || host._bgFrac == null) { host._bgFrac = frac; host._bgMax = b.maxHp; host._bgHitT = nowT; }
    if (frac > host._bgFrac) { host._bgFrac = frac; host._bgHitT = nowT; }
    else if (frac < host._bgFrac - 0.001) {
      if (nowT - (host._bgHitT ?? nowT) > 0.35) {
        const dtBar = clamp(nowT - (host._bgLastT ?? nowT), 0, 0.05);
        host._bgFrac = Math.max(frac, host._bgFrac - dtBar * 0.85);
      }
    } else host._bgHitT = nowT;
    host._bgLastT = nowT;
    if (host._bgFrac > frac + 0.002) bar(ctx, x0, y0 + 18, bw2, 8, host._bgFrac, 'rgba(255,214,188,0.75)', { edge: null });
    bar(ctx, x0, y0 + 18, bw2, 8, frac, b.phase >= 1 ? '#ff6a5a' : '#e84a3c', { glow: true });
    // phase notch at 50%
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(Math.round(x0 + bw2 * 0.5), y0 + 18, 1, 8);
    // poise bar
    const pf = clamp(1 - b.poise / Math.max(1, b.poiseMax), 0, 1);
    bar(ctx, x0, y0 + 28, bw2, 3, pf, b.state === 5 ? '#ffe08a' : '#f6c453', { edge: null, bg: 'rgba(6,10,22,0.8)' });
    // break / tell tags
    if (b.state === 5) drawText(ctx, 'BREAK!', W / 2, y0 + 34, { size: 1, color: '#ffe08a', align: 'center', outline: '#070a14' });
    else if (b.state === 1) {
      const mv = def.moves[b.moveId % def.moves.length] || '';
      drawText(ctx, mv, W / 2, y0 + 34, { size: 1, color: '#ffe9a8', align: 'center', outline: '#070a14' });
    }
  } else if (h.runScene === RUN_SCENE.GATES) {
    panel(ctx, W / 2 - 76, 6, 152, 24, { fill: 'rgba(7,11,24,0.84)' });
    drawDisplay(ctx, 'ROOM CLEAR · CHOOSE', W / 2, 13, { scale: 1, color: UI.goldHi, align: 'center' });
  } else if (h.waveCount > 0) {
    const label = `WAVE ${Math.min(h.waveCount, h.wave + 1)} / ${h.waveCount}${h.aliveEnemies > 0 ? ' · ' + h.aliveEnemies + ' FOE' + (h.aliveEnemies === 1 ? '' : 'S') : ''}`;
    const w = displayWidth(label, 1) + 24;
    panel(ctx, W / 2 - w / 2, 6, w, 24, { fill: 'rgba(7,11,24,0.84)' });
    drawDisplay(ctx, label, W / 2, 13, { scale: 1, color: UI.paper, align: 'center' });
  }

  // --- bottom-left: cast + arts + form
  const slots = [];
  slots.push({ key: 'Q', kind: 'cast', cd: p.castCd, cdMax: 1.0 * (1 - 0.15 * (host.meta.castCd || 0)), color: p.form ? '#7fe0b8' : '#f5b0c3', icon: null, glyph: 'art' });
  for (let i = 0; i < 3; i++) {
    const id = p.skillId[i], lv = p.skillLv[i];
    if (id >= 0 && id < 32) slots.push({ key: String(i + 1), kind: 'art', id, lv, cd: p.skillCd[i], cdMax: skillCd(id, Math.max(1, lv)), color: SKILLS[id].color });
  }
  const sw = 32, gap = 5, totalW = slots.length * sw + (slots.length - 1) * gap;
  // Round 15: own-build strip — every owned passive / verb / duo / omega boon
  // as a small icon beside the art slots (rank shown as a pips/L badge).
  const lvAll = snap.choices.lv || [];
  const owned = [];
  for (let id = 15; id < SKILLS.length; id++) {
    if (id < 15 || id >= lvAll.length) continue;
    if ((lvAll[id] | 0) > 0 && SKILLS[id]) owned.push([id, lvAll[id] | 0]);
  }
  const shown = owned.slice(0, 9);
  const stripW = shown.length ? shown.length * 19 + 6 : 0;
  panel(ctx, 8, H - 51, totalW + 14 + 66 + stripW, 45, { fill: 'rgba(7,11,24,0.84)', inner: 'rgba(180,211,230,0.08)' });
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i], x = 15 + i * (sw + gap), y = H - 39;
    const ready = s.cd <= 0.001;
    ctx.fillStyle = ready ? '#1a2742' : '#0c1324'; ctx.fillRect(x, y, sw, sw);
    ctx.fillStyle = ready ? s.color : 'rgba(105,146,176,0.55)';
    ctx.fillRect(x, y, sw, 1); ctx.fillRect(x, y + sw - 1, sw, 1); ctx.fillRect(x, y, 1, sw); ctx.fillRect(x + sw - 1, y, 1, sw);
    if (s.kind === 'art' && s.id >= 0 && SKILLS[s.id]) {
      drawBoonIcon(ctx, SKILLS[s.id].key, x + 2, y + 2, 28, ready ? 1 : 0.38);
      if (!ready) { ctx.fillStyle = 'rgba(7,11,24,0.55)'; ctx.fillRect(x + 1, y + 1, sw - 2, sw - 2); }
      if (!ready) drawText(ctx, s.cd >= 1 ? s.cd.toFixed(0) : s.cd.toFixed(1), x + sw / 2, y + 12, { size: 1, color: '#fff8ec', align: 'center', outline: '#070a14' });
      if (s.lv > 1) drawText(ctx, `L${s.lv}`, x + sw - 2, y + sw - 9, { size: 1, color: UI.goldHi, align: 'right', outline: '#070a14' });
    } else {
      drawGlyph(ctx, 'art', x + sw / 2, y + sw / 2, 14, ready ? s.color : 'rgba(105,146,176,0.6)', time);
      if (!ready) drawText(ctx, s.cd.toFixed(1), x + sw / 2, y + 12, { size: 1, color: '#fff8ec', align: 'center', outline: '#070a14' });
    }
    // key badge inside the frame (no overlap with the panel border)
    ctx.fillStyle = 'rgba(4,8,18,0.95)'; ctx.fillRect(x, y - 8, 11, 8);
    ctx.fillStyle = 'rgba(246,196,83,0.55)'; ctx.fillRect(x, y - 8, 11, 1);
    drawText(ctx, s.key, x + 2, y - 7, { size: 1, color: UI.goldHi });
  }
  // form chip
  const fx = 15 + slots.length * (sw + gap) + 2, fy = H - 39;
  ctx.fillStyle = p.form ? 'rgba(125,92,255,0.35)' : 'rgba(214,58,63,0.32)'; ctx.fillRect(fx, fy - 1, 58, 31);
  ctx.fillStyle = p.form ? '#b9a6ff' : '#ff9aa8'; ctx.fillRect(fx, fy - 1, 58, 1); ctx.fillRect(fx, fy + 29, 58, 1); ctx.fillRect(fx, fy - 1, 1, 31); ctx.fillRect(fx + 57, fy - 1, 1, 31);
  drawText(ctx, p.form ? 'INK' : 'SAKURA', fx + 29, fy + 5, { size: 1, color: '#fff8ec', align: 'center' });
  drawText(ctx, `F`, fx + 6, fy + 17, { size: 1, color: UI.goldHi });
  drawText(ctx, p.form ? 'PIERCE' : 'SWIFT', fx + 16, fy + 17, { size: 1, color: p.form ? '#d8ccff' : '#ffd9df' });

  // own-build strip icons
  for (let i = 0; i < shown.length; i++) {
    const [id, lv] = shown[i];
    const ix = fx + 66 + i * 19, iy = fy - 1;
    const isDuo = id >= 29 && id <= 31;
    ctx.fillStyle = isDuo ? 'rgba(246,196,83,0.22)' : 'rgba(30,46,74,0.85)';
    ctx.fillRect(ix, iy, 18, 31);
    ctx.fillStyle = isDuo ? '#f6c453' : (id >= 41 ? '#6fd0ff' : (SKILLS[id].color || '#b4d3e6'));
    ctx.fillRect(ix, iy, 18, 1); ctx.fillRect(ix, iy + 30, 18, 1); ctx.fillRect(ix, iy, 1, 31); ctx.fillRect(ix + 17, iy, 1, 31);
    drawBoonIcon(ctx, SKILLS[id].key, ix + 1, iy + 3, 16, 1);
    if (lv > 1) drawText(ctx, `L${lv}`, ix + 17, iy + 21, { size: 1, color: UI.goldHi, align: 'right', outline: '#070a14' });
  }
  if (owned.length > shown.length) drawText(ctx, `+${owned.length - shown.length}`, fx + 66 + shown.length * 19, fy + 10, { size: 1, color: UI.steel2 });

  // --- bottom-right: weapon + dash charges
  panel(ctx, W - 128, H - 34, 120, 28, { fill: 'rgba(7,11,24,0.84)', inner: null });
  drawText(ctx, WEAPONS[clamp(p.weapon | 0, 0, 2)].name, W - 120, H - 27, { size: 1, color: UI.goldHi });
  for (let i = 0; i < Math.max(p.dashMax, 1); i++) {
    const on = i < p.dashCharges;
    ctx.fillStyle = on ? '#7fe0b8' : 'rgba(105,146,176,0.4)';
    ctx.fillRect(W - 22 - i * 11, H - 27, 8, 8);
    if (on) { ctx.fillStyle = '#d2fff0'; ctx.fillRect(W - 22 - i * 11, H - 27, 3, 2); }
  }
  drawText(ctx, p.sprinting ? 'SPRINT' : 'DASH', W - 120, H - 15, { size: 1, color: p.sprinting ? '#a8e6ff' : UI.steel2 });
  if (p.riposteT > 0) drawText(ctx, 'RIPOSTE', W - 112, H - 15, { size: 1, color: '#ffe9a8' });
  if (p.shield > 0) drawText(ctx, `WARD ${p.shield}`, W - 14, H - 15, { size: 1, color: '#b4d3e6', align: 'right' });

  // --- context hints
  if (h.runScene === RUN_SCENE.ARENA && h.wave === 0 && h.roomT < 2.6) {
    const regSet = REGIONS[clamp(h.region | 0, 0, 2)];
  drawText(ctx, (regSet.arenaTitles || [regSet.arenaTitle])[clamp(h.variant | 0, 0, 2)], W / 2, 78, { size: 1, color: UI.goldHi, align: 'center', outline: '#070a14' });
  }
}

// ---------------------------------------------------------------------------
// Run sub-screens
// ---------------------------------------------------------------------------
function drawDraft(ctx, host, snap, time) {
  const chs = snap.choices.draft;
  if (!chs.length) return;
  fadeRect(ctx, 0.84);
  const lv = snap.choices.lv;
  const n = chs.length;
  host.draftCursor = clamp(host.draftCursor, 0, n - 1);
  const curS = SKILLS[chs[host.draftCursor].id];
  const curOwner = curS ? (OWNER_COL[curS.owner] || '#ffe9a8') : '#ffe9a8';
  // patron-coloured aura behind the spread (Hades boon screen)
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const aura = ctx.createRadialGradient(W / 2, 20, 4, W / 2, 60, 420);
  aura.addColorStop(0, mixHex(curOwner, '#000000', 0.25)); aura.addColorStop(0.5, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.22; ctx.fillStyle = aura; ctx.fillRect(0, 0, W, H); ctx.restore();
  const dcx = 397;
  // patron panel (left): large RD Flow god portrait in owner colours
  const ownerName = curS ? curS.owner : 'KIKU';
  const pKey = PATRON_KEY[ownerName] || 'kiku';
  panel(ctx, 8, 58, 142, 244, { fill: mixHex(curOwner, '#0b1020', 0.82), border: mixHex(curOwner, '#0b1020', 0.28), accent: curOwner, inner: 'rgba(180,211,230,0.06)' });
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const pg = ctx.createRadialGradient(79, 138, 6, 79, 138, 92);
  pg.addColorStop(0, mixHex(curOwner, '#000000', 0.25)); pg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.42; ctx.fillStyle = pg; ctx.fillRect(8, 58, 142, 190); ctx.restore();
  if (!drawRdflow(ctx, pKey, 15, 72, 2)) drawGlyph(ctx, 'spirit', 79, 138, 42, curOwner, time);
  ctx.fillStyle = 'rgba(246,196,83,0.55)'; ctx.fillRect(30, 208, 98, 1);
  drawDisplay(ctx, ownerName, 79, 214, { scale: 2, color: '#fff3d6', outline: '#3f101c', align: 'center' });
  const pt = PATRON_TITLE[ownerName] || 'PATRON';
  drawText(ctx, pt.replace(' OF ', ' OF ').split(' OF ')[0] + ' OF', 79, 236, { size: 1, color: UI.steel2, align: 'center' });
  drawText(ctx, (pt.split(' OF ')[1] || ''), 79, 248, { size: 1, color: mixHex(curOwner, '#ffffff', 0.3), align: 'center' });
  // ornamental patron rule + header centred over the card grid
  ctx.fillStyle = mixHex(curOwner, '#070a14', 0.35); ctx.fillRect(dcx - 150, 40, 300, 1);
  ctx.fillStyle = curOwner; ctx.fillRect(dcx - 2, 38, 4, 4); ctx.fillRect(dcx - 118, 39, 2, 2); ctx.fillRect(dcx + 116, 39, 2, 2);
  drawText(ctx, `BLESSING OF ${ownerName}`, dcx, 10, { size: 1, color: curOwner, align: 'center', outline: '#070a14' });
  drawDisplay(ctx, 'CHOOSE A BOON', dcx, 18, { scale: 2, color: '#fff3d6', outline: '#3f101c', align: 'center' });
  drawText(ctx, 'ONE GIFT STAYS WITH YOU', dcx, 45, { size: 1, color: UI.steel2, align: 'center' });

  const cw = 150, gap = 10, x0 = Math.round(dcx - (n * cw + (n - 1) * gap) / 2), cy = 58, chh = 246;
  for (let i = 0; i < n; i++) {
    const c = chs[i], s = SKILLS[c.id], sel = i === host.draftCursor;
    const x = x0 + i * (cw + gap), y = cy - (sel ? 5 : 0);
    const rc = RARITY_COL[s.rarity] || UI.steel3;
    const oc = OWNER_COL[s.owner] || '#b4d3e6';
    if (sel) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const gl = ctx.createRadialGradient(x + cw / 2, y + 72, 12, x + cw / 2, y + 72, 154);
      gl.addColorStop(0, mixHex(oc, '#000000', 0.2)); gl.addColorStop(0.55, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.2; ctx.fillStyle = gl; ctx.fillRect(x - 56, y - 24, cw + 112, chh + 70); ctx.restore();
    }
    panel(ctx, x, y, cw, chh, { fill: sel ? mixHex(oc, '#0c1226', 0.84) : 'rgba(9,14,28,0.95)', border: sel ? '#ffe9a8' : mixHex(oc, '#162036', 0.45), accent: oc, inner: 'rgba(180,211,230,0.08)' });
    // patron band
    ctx.fillStyle = mixHex(oc, '#0b1020', 0.55); ctx.fillRect(x + 1, y + 1, cw - 2, 20);
    ctx.fillStyle = oc; ctx.fillRect(x + 1, y + 21, cw - 2, 1);
    drawText(ctx, s.owner, x + 8, y + 6, { size: 1, color: mixHex(oc, '#ffffff', 0.35) });
    const duoHint = SKILLS.find((d) => d.rarity === 'duo' && d.duo && (lv[d.id] | 0) === 0 && ((d.duo[0] === s.id && (lv[d.duo[1]] | 0) > 0) || (d.duo[1] === s.id && (lv[d.duo[0]] | 0) > 0)));
    drawText(ctx, duoHint ? 'DUO PAIR' : (s.kind === 'active' ? 'ART' : s.verb ? 'VERB' : s.rarity === 'duo' ? 'DUO' : 'PASSIVE'), x + cw - 8, y + 6, { size: 1, color: duoHint ? '#ffd45e' : (sel ? UI.goldHi : oc), align: 'right' });
    // icon medallion: 64x64 pack icon in a 68px tile with patron glow
    const ix = x + cw / 2 - 34, iy = y + 28;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const ig = ctx.createRadialGradient(x + cw / 2, iy + 34, 4, x + cw / 2, iy + 34, 52);
    ig.addColorStop(0, mixHex(oc, '#000000', 0.3)); ig.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = 0.35; ctx.fillStyle = ig; ctx.fillRect(ix - 18, iy - 18, 104, 104); ctx.restore();
    ctx.fillStyle = '#0b1322'; ctx.fillRect(ix, iy, 68, 68);
    ctx.fillStyle = mixHex(oc, '#0b1020', 0.2); ctx.fillRect(ix, iy, 68, 1); ctx.fillRect(ix, iy + 67, 68, 1); ctx.fillRect(ix, iy, 1, 68); ctx.fillRect(ix + 67, iy, 1, 68);
    if (!drawBoonIcon(ctx, s.key, ix + 2, iy + 2, 64)) drawGlyph(ctx, 'art', x + cw / 2, iy + 34, 26, oc, time);
    // corner studs
    ctx.fillStyle = oc; ctx.fillRect(ix - 3, iy + 31, 2, 2); ctx.fillRect(ix + 69, iy + 31, 2, 2);
    // name
    drawDisplay(ctx, s.name, x + cw / 2, y + 106, { scale: 1, color: '#fff3d6', align: 'center' });
    // kind line
    const kindTxt = s.kind === 'active' ? 'ACTIVE ART' : s.verb ? `${s.verb} BOON` : s.rarity === 'duo' ? 'DUO BOON' : 'PASSIVE BOON';
    const slotIdx = s.kind === 'active' ? findSlot(snap, c.id) : -1;
    drawText(ctx, kindTxt, x + cw / 2, y + 120, { size: 1, color: sel ? UI.goldHi : oc, align: 'center' });
    drawText(ctx, s.kind === 'active' ? (slotIdx >= 0 ? `SLOT ${slotIdx + 1}` : 'NEW SLOT') : s.verb ? `REWRITES ${s.verb}` : (s.kind === 'passive' ? 'ALWAYS ON' : 'DUO'), x + cw / 2, y + 132, { size: 1, color: UI.steel2, align: 'center' });
    ctx.fillStyle = 'rgba(180,211,230,0.22)'; ctx.fillRect(x + 14, y + 144, cw - 28, 1);
    // desc
    const dl = wrapText(ctx, s.desc, cw - 26, 1);
    for (let k = 0; k < Math.min(3, dl.length); k++) drawText(ctx, dl[k], x + 13, y + 151 + k * 10, { size: 1, color: UI.paper });
    // level / effect
    const cur = c.nextRank - 1;
    const lvlTxt = c.nextRank <= 1 ? 'NEW' : `LV ${cur} → ${c.nextRank}`;
    drawText(ctx, lvlTxt, x + 12, y + chh - 26, { size: 1, color: '#ffe9a8' });
    let eff = '';
    if (s.kind === 'active') {
      const flow = 1 - 0.08 * Math.min(3, lv[25] || 0);
      eff = `CD ${(s.cd * (1 - 0.12 * Math.max(0, c.nextRank - 1)) * flow).toFixed(1)}S`;
    }
    drawText(ctx, eff, x + cw - 12, y + chh - 26, { size: 1, color: UI.steel2, align: 'right' });
    drawText(ctx, s.kind === 'active' ? `RANK ${c.nextRank} · +25% POWER` : `RANK ${c.nextRank}`, x + 12, y + chh - 15, { size: 1, color: sel ? UI.goldHi : UI.steel1 });
    if (sel) {
      ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.moveTo(x + cw / 2 - 5, y + chh + 5); ctx.lineTo(x + cw / 2 + 5, y + chh + 5); ctx.lineTo(x + cw / 2, y + chh + 11); ctx.closePath(); ctx.fill();
    }
  }
  // footer
  const fy = 328;
  let kx = W / 2 - 108;
  kx += keycap(ctx, '←', kx, fy) + 4; kx += keycap(ctx, '→', kx, fy) + 10;
  drawText(ctx, 'MOVE', kx, fy + 3, { size: 1, color: UI.steel2 }); kx += 34;
  kx += keycap(ctx, 'ENTER', kx, fy) + 10;
  drawText(ctx, 'PICK', kx, fy + 3, { size: 1, color: UI.steel2 }); kx += 36;
  kx += keycap(ctx, '1', kx, fy) + 3; kx += keycap(ctx, '2', kx, fy) + 3; kx += keycap(ctx, '3', kx, fy) + 10;
  drawText(ctx, 'DIRECT', kx, fy + 3, { size: 1, color: UI.steel2 });
}
function drawBossIntro(ctx, snap, time) {
  const h = snap.header, b = snap.boss;
  if (!b || !b.present || h.kind !== 1) return;
  const t = +(h.roomT || 0);
  if (t > 1.3) return;
  const a = t < 0.16 ? t / 0.16 : t > 0.92 ? Math.max(0, 1 - (t - 0.92) / 0.34) : 1;
  if (a <= 0.01) return;
  const def = BOSSES[clamp(h.region | 0, 0, 2)];
  const reg = REGIONS[clamp(h.region | 0, 0, 2)];
  const cx = W / 2;
  ctx.save(); ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(0, 198, 0, 292);
  g.addColorStop(0, 'rgba(4,6,16,0)'); g.addColorStop(0.32, 'rgba(4,6,16,0.88)'); g.addColorStop(0.72, 'rgba(4,6,16,0.88)'); g.addColorStop(1, 'rgba(4,6,16,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 198, W, 94);
  const slide = Math.round((1 - Math.min(1, t / 0.3)) * 14);
  drawText(ctx, `${reg.act} · BOSS`, cx, 212, { size: 1, color: UI.goldHi, align: 'center', outline: '#070a14' });
  drawDisplay(ctx, def.name, cx + slide, 222, { scale: 2, color: '#fff3d6', outline: '#3f101c', align: 'center' });
  // ornate rule
  ctx.fillStyle = 'rgba(246,196,83,0.75)'; ctx.fillRect(cx - 164, 250, 328, 1);
  ctx.fillStyle = '#ffe9a8'; ctx.fillRect(cx - 3, 248, 6, 6); ctx.fillStyle = 'rgba(246,196,83,0.7)'; ctx.fillRect(cx - 96, 252, 2, 2); ctx.fillRect(cx + 94, 252, 2, 2); ctx.fillRect(cx - 74, 252, 2, 2); ctx.fillRect(cx + 72, 252, 2, 2);
  drawText(ctx, def.sub, cx, 262, { size: 1, color: UI.goldHi, align: 'center', outline: '#070a14' });
  // flanking diamonds
  ctx.fillStyle = 'rgba(246,196,83,0.75)';
  for (const d of [-1, 1]) { ctx.fillRect(cx + d * 182 - 2, 232, 5, 5); ctx.fillRect(cx + d * 170 - 1, 234, 3, 1); ctx.fillRect(cx + d * 170 - 1, 236, 3, 1); }
  ctx.restore();
}

function findSlot(snap, id) {
  for (let i = 0; i < 3; i++) if (snap.player.skillId[i] === id) return i;
  return -1;
}

const LEAVE_ROW = 9; // sentinel (never 2: that is the Mystery Boon offer type)
export function shopRowsOf(ch) {
  const rows = [];
  for (let i = 0; i < ch.shopCount; i++) rows.push({ ...ch.shop[i], idx: i });
  rows.push({ type: LEAVE_ROW, idx: ch.shopCount });
  return rows;
}

function drawShop(ctx, host, snap, time) {
  fadeRect(ctx, 0.74);
  const ch = snap.choices, h = snap.header;
  // peddler portrait on the left, shop panel on the right (Hades shopkeep)
  panel(ctx, 18, 78, 136, 160, { fill: 'rgba(8,12,26,0.94)', border: 'rgba(246,196,83,0.45)' });
  if (!drawPortrait(ctx, 'merchant_happy', 22, 86, 128)) drawGlyph(ctx, 'shop', 86, 150, 30, UI.gold, time);
  ctx.fillStyle = 'rgba(246,196,83,0.5)'; ctx.fillRect(34, 219, 104, 1);
  drawText(ctx, 'TEA & RELICS', 86, 225, { size: 1, color: UI.goldHi, align: 'center' });
  const pw = 456, ph = 262, px = 168, py = 46, cx = px + pw / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(8,12,26,0.97)' });
  drawDisplay(ctx, 'THE PEDDLER', cx, py + 14, { scale: 2, color: '#fff3d6', outline: '#3f101c', align: 'center' });
  drawText(ctx, `GILT ${h.gilt} · SPEND ON RELICS OR LEAVE`, cx, py + 40, { size: 1, color: UI.goldHi, align: 'center' });
  // Header lists only the offers actually present in this shop.
  const rows0 = shopRowsOf(ch);
  const hparts = [];
  if (rows0.some((o) => o.type === 1)) hparts.push(`RANK UPS ${Math.min(...rows0.filter((o) => o.type === 1).map((o) => o.cost))}`);
  if (rows0.some((o) => o.type === 2)) hparts.push(`MYSTERY BOON ${rows0.find((o) => o.type === 2).cost}`);
  if (rows0.some((o) => o.type === 0)) hparts.push(`TONIC ${rows0.find((o) => o.type === 0).cost}`);
  drawText(ctx, hparts.join(' · '), cx, py + 51, { size: 1, color: UI.steel1, align: 'center' });
  const rows = shopRowsOf(ch);
  const total = rows.length;
  host.shopCursor = clamp(host.shopCursor, 0, total - 1);
  for (let i = 0; i < total; i++) {
    const o = rows[i], sel = i === host.shopCursor;
    const y = py + 66 + i * 38;
    ctx.fillStyle = sel ? 'rgba(246,196,83,0.16)' : 'rgba(180,211,230,0.04)'; ctx.fillRect(px + 12, y, pw - 24, 34);
    if (sel) { ctx.fillStyle = UI.gold; ctx.fillRect(px + 12, y, 3, 34); }
    if (o.type === LEAVE_ROW) {
      drawText(ctx, 'LEAVE', px + 28, y + 7, { size: 2, color: sel ? '#fff3d6' : UI.paper });
      drawText(ctx, 'CONTINUE THE DESCENT', px + 28, y + 23, { size: 1, color: UI.steel2 });
    } else {
      let name, desc, col;
      if (o.type === 0) { name = 'PETAL TONIC'; desc = '+3 PETALS NOW'; col = '#f5b0c3'; }
      else if (o.type === 2) { name = 'MYSTERY BOON'; desc = 'A RANDOM NEW BOON · ACTIVE FIRST'; col = '#ffe9a8'; }
      else {
        const s = SKILLS[clamp(o.id | 0, 0, 31)];
        name = `${s.name} · RANK UP`; desc = s.desc; col = s.color;
      }
      ctx.fillStyle = '#0b1322'; ctx.fillRect(px + 22, y + 3, 28, 28);
      ctx.fillStyle = col; ctx.fillRect(px + 22, y + 3, 28, 1); ctx.fillRect(px + 22, y + 30, 28, 1); ctx.fillRect(px + 22, y + 3, 1, 28); ctx.fillRect(px + 49, y + 3, 1, 28);
      const sold = Boolean(o.sold);
      ctx.save(); if (sold) ctx.globalAlpha = 0.4;
      if (o.type === 0) drawPetalPip(ctx, px + 29, y + 10, true, { size: 2 });
      else if (o.type === 2) drawGlyph(ctx, 'art', px + 36, y + 17, 18, '#ffe9a8', time);
      else if (!drawBoonIcon(ctx, SKILLS[clamp(o.id | 0, 0, 31)].key, px + 23, y + 4, 26)) { const oic = icons()[SKILLS[clamp(o.id | 0, 0, 31)].key]; if (oic) { ctx.imageSmoothingEnabled = false; ctx.drawImage(oic.small, 0, 0, 28, 28, px + 22, y + 3, 28, 28); } }
      ctx.restore();
      drawText(ctx, name, px + 58, y + 5, { size: 1, color: sold ? UI.steel1 : '#fff3d6' });
      drawText(ctx, desc, px + 58, y + 17, { size: 1, color: sold ? UI.steel1 : UI.steel2 });
      if (sold) drawText(ctx, 'SOLD', px + pw - 22, y + 12, { size: 1, color: UI.steel1, align: 'right' });
      else {
        const afford = h.gilt >= o.cost;
        drawText(ctx, `${o.cost} GILT`, px + pw - 22, y + 12, { size: 1, color: afford ? UI.goldHi : '#ff8a86', align: 'right' });
      }
    }
  }
  drawText(ctx, '↑↓ SELECT · ENTER BUY · ESC LEAVE', cx, py + ph - 14, { size: 1, color: UI.steel2, align: 'center' });
}

function drawEvent(ctx, host, snap, time) {
  fadeRect(ctx, 0.78);
  const ev = EVENTS[clamp(snap.choices.eventId, 0, EVENTS.length - 1)] || EVENTS[0];
  // illustration panel on the left: pack portrait / fox sprite by event
  panel(ctx, 24, 96, 152, 176, { fill: 'rgba(8,12,26,0.94)', border: 'rgba(127,224,184,0.45)' });
  const frameCx = 100, frameCy = 178;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const eg = ctx.createRadialGradient(frameCx, frameCy, 6, frameCx, frameCy, 92);
  eg.addColorStop(0, 'rgba(127,224,184,0.28)'); eg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = eg; ctx.fillRect(24, 96, 152, 176); ctx.restore();
  let drewArt = false;
  // bespoke RD Flow 64 event illustration (2× = 128 px) with pack fallbacks
  if (rdflowReady(ev.art || ev.key)) {
    drawRdflow(ctx, ev.art || ev.key, 36, 112, 2);
    drewArt = true;
  } else if (ev.key === 'lantern_fox') {
    // the white fox itself — kitsune sheet, 1× on a soft lantern glow
    ctx.save(); ctx.beginPath(); ctx.rect(26, 98, 148, 148); ctx.clip();
    drawGlyph(ctx, 'spirit', frameCx, 150, 40, '#7fe0b8', time);
    drawActor(ctx, 'koi', frameCx, 248, { clip: 'idle', t: time, dur: 0, dirX: -1, dirY: 0.2, face: -1, alpha: 1, time, seed: 2, scale: 1 });
    ctx.restore();
    drewArt = true;
  } else {
    const pKey = ev.key === 'mirror_bargain' ? 'onmyoji_angry' : ev.key === 'moon_forge' ? 'smith_neutral' : 'teahouse_neutral';
    if (drawPortrait(ctx, pKey, 36, 116, 128, { alpha: 1 })) drewArt = true;
  }
  if (!drewArt) drawGlyph(ctx, 'event', frameCx, frameCy, 34, UI.jade, time);
  ctx.fillStyle = 'rgba(127,224,184,0.45)'; ctx.fillRect(40, 248, 120, 1);
  drawText(ctx, ev.speaker, frameCx, 254, { size: 1, color: UI.jade, align: 'center' });

  const pw = 352, ph = 246, px = 282, py = 50, cx = px + pw / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(8,12,26,0.97)' });
  drawDisplay(ctx, ev.title, cx, py + 20, { scale: 2, color: '#fff3d6', outline: '#3f101c', align: 'center' });
  const tl = wrapText(ctx, ev.text, pw - 48, 1);
  for (let i = 0; i < tl.length; i++) drawText(ctx, tl[i], cx, py + 54 + i * 11, { size: 1, color: UI.steel3, align: 'center' });
  const n = Math.min(ev.options.length, Math.max(1, snap.choices.eventOptCount));
  host.eventCursor = clamp(host.eventCursor, 0, n - 1);
  for (let i = 0; i < n; i++) {
    const o = ev.options[i], sel = i === host.eventCursor;
    const y = py + 96 + i * 52;
    ctx.fillStyle = sel ? 'rgba(246,196,83,0.16)' : 'rgba(180,211,230,0.05)'; ctx.fillRect(px + 16, y, pw - 32, 44);
    if (sel) { ctx.fillStyle = UI.gold; ctx.fillRect(px + 16, y, 4, 44); }
    drawText(ctx, o.label, px + 30, y + 8, { size: 1, color: sel ? '#fff3d6' : UI.paper });
    drawText(ctx, o.desc, px + 30, y + 22, { size: 1, color: sel ? UI.goldHi : UI.steel2 });
    if (sel) { drawText(ctx, '>', px + pw - 28, y + 13, { size: 2, color: UI.goldHi }); }
  }
  drawText(ctx, '←→ SELECT · ENTER CONFIRM', cx, py + ph - 16, { size: 1, color: UI.steel2, align: 'center' });
}

function drawDead(ctx, host, snap, time) {
  fadeRect(ctx, 0.7);
  const d = host.deadInfo || { pay: 0, total: host.meta.moon, depth: (snap.header.stage | 0) + 1 };
  const pw = 380, ph = 180, px = (W - pw) / 2, py = 90;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(8,12,26,0.96)', border: 'rgba(232,74,60,0.8)' });
  drawDisplay(ctx, 'THE MOON REMEMBERS YOU', W / 2, py + 16, { scale: 1, color: '#ff9a8a', align: 'center' });
  drawText(ctx, `DEPTH ${d.depth} OF 9`, W / 2, py + 38, { size: 1, color: UI.steel2, align: 'center' });
  drawText(ctx, `MOON PAY  +${d.pay}`, W / 2, py + 56, { size: 2, color: UI.goldHi, align: 'center' });
  drawText(ctx, `MOON HELD  ${d.total}`, W / 2, py + 78, { size: 1, color: UI.paper, align: 'center' });
  drawText(ctx, `FOES ${snap.header.kills | 0} · TIME ${fmtTime(snap.header.runTime || 0)} · STAGE ${d.depth}/9`, W / 2, py + 92, { size: 1, color: UI.steel3, align: 'center' });
  drawText(ctx, 'ENTER · RETRY THE CHAMBER INSTANTLY (PAY FORFEITED)', W / 2, py + 118, { size: 1, color: '#ffe9a8', align: 'center' });
  drawText(ctx, `ESC · BANK +${d.pay} MOON & RETURN TO HALL`, W / 2, py + 134, { size: 1, color: UI.steel2, align: 'center' });
}

// ---------------------------------------------------------------------------
// Pause + BUILD inspector
// ---------------------------------------------------------------------------
const PAUSE_ITEMS = ['RESUME', 'RESTART FIGHT', 'SETTINGS', 'ABANDON RUN'];
function drawPause(ctx, host, snap, time) {
  fadeRect(ctx, 0.66);
  // left menu
  const lx = 18, ly = 78, lw = 172, lh = 160;
  panel(ctx, lx, ly, lw, lh, { fill: 'rgba(8,12,26,0.96)' });
  drawDisplay(ctx, 'PAUSED', lx + 14, ly + 11, { scale: 2, color: '#fff3d6' });
  for (let i = 0; i < PAUSE_ITEMS.length; i++) {
    const sel = i === host.overlayCursor, y = ly + 44 + i * 24;
    ctx.fillStyle = sel ? 'rgba(246,196,83,0.18)' : 'rgba(180,211,230,0.04)'; ctx.fillRect(lx + 10, y, lw - 20, 22);
    if (sel) { ctx.fillStyle = UI.gold; ctx.fillRect(lx + 10, y, 3, 22); }
    drawDisplay(ctx, PAUSE_ITEMS[i], lx + 22, y + 6, { scale: 1, color: sel ? '#fff3d6' : UI.steel3 });
  }
  drawText(ctx, 'ESC RESUME', lx + 12, ly + lh - 14, { size: 1, color: UI.steel1 });

  // BUILD panel
  const bx = 200, by = 20, bw = 426, bh = 316;
  panel(ctx, bx, by, bw, bh, { fill: 'rgba(8,12,26,0.96)' });
  drawDisplay(ctx, 'BUILD', bx + 14, by + 8, { scale: 2, color: UI.goldHi });
  const p = snap.player, lv = snap.choices.lv;
  const wpn = WEAPONS[clamp(p.weapon | 0, 0, 2)];
  const wline = `${wpn.name} · ${wpn.desc}`;
  drawText(ctx, textWidth(wline, 1) > bw - 30 ? wline.slice(0, Math.floor((bw - 30) / 6)) : wline, bx + 14, by + 29, { size: 1, color: UI.steel3 });
  ctx.fillStyle = 'rgba(180,211,230,0.2)'; ctx.fillRect(bx + 12, by + 41, bw - 24, 1);
  let y = by + 46;
  // arts
  drawText(ctx, 'ARTS · 1-3 CAST', bx + 14, y, { size: 1, color: UI.gold }); y += 10;
  let artsShown = 0;
  for (let i = 0; i < 3; i++) {
    const id = p.skillId[i];
    if (id < 0 || id >= 32 || !(lv[id] > 0)) continue;
    const s = SKILLS[id];
    const flow = 1 - 0.08 * Math.min(3, lv[25] || 0);
    const effCd = s.cd * (1 - 0.12 * (lv[id] - 1)) * flow;
    drawText(ctx, `${i + 1}  ${s.name}  LV${lv[id]}  ${effCd.toFixed(1)}S`, bx + 16, y, { size: 1, color: '#fff3d6' });
    drawText(ctx, `[${s.cd.toFixed(0)}S BASE]`, bx + bw - 14, y, { size: 1, color: UI.steel1, align: 'right' });
    y += 9;
    const dl = wrapText(ctx, s.desc, bw - 36, 1);
    for (const ln of dl.slice(0, 2)) { drawText(ctx, ln, bx + 22, y, { size: 1, color: UI.steel2 }); y += 8; }
    artsShown++;
  }
  if (!artsShown) { drawText(ctx, 'NO ARTS YET · PICK A BOON AFTER THE NEXT ROOM', bx + 16, y, { size: 1, color: UI.steel1 }); y += 10; }
  y += 3;
  ctx.fillStyle = 'rgba(180,211,230,0.2)'; ctx.fillRect(bx + 12, y, bw - 24, 1); y += 5;
  drawText(ctx, 'PASSIVES', bx + 14, y, { size: 1, color: UI.gold }); y += 11;
  // passives in 2 or 3 columns with wrapped descriptions
  const pass = [];
  for (let id = 0; id < SKILLS.length; id++) if (SKILLS[id].kind === 'passive' && lv[id] > 0) pass.push(id);
  const cols = pass.length > 8 ? 3 : 2;
  const colW = Math.floor((bw - 24 - (cols - 1) * 8) / cols);
  const bottom = by + bh - 54;
  for (let c = 0; c < cols; c++) {
    let cy = y;
    for (const id of pass.filter((_, idx) => idx % cols === c)) {
      const s = SKILLS[id];
      const dl = wrapText(ctx, s.desc, colW - 4, 1);
      const need = 8 + dl.slice(0, (cols === 3 ? 3 : 2)).length * 8 + 2;
      if (cy + need > bottom + 4) break;
      drawText(ctx, `${s.name} LV${lv[id]}`, bx + 14 + c * (colW + 8), cy, { size: 1, color: '#fff3d6' }); cy += 8;
      for (const ln of dl.slice(0, cols === 3 ? 3 : 2)) { drawText(ctx, ln, bx + 17 + c * (colW + 8), cy, { size: 1, color: UI.steel2 }); cy += 8; }
      cy += 2;
    }
  }
  // bottom stats + controls (both wrapped so nothing clips off the panel)
  ctx.fillStyle = 'rgba(180,211,230,0.2)'; ctx.fillRect(bx + 12, by + bh - 50, bw - 24, 1);
  const statTxt = `HP ${Math.ceil(p.hp)}/${Math.round(p.maxHp)} · MAGICK ${Math.floor(p.magick)}/${Math.round(p.magickMax)} · GILT ${snap.header.gilt} · MOONRISE ${p.bloomT > 0 ? p.bloomT.toFixed(1) + 'S' : '0%'} · DASH ${p.dashCharges}/${p.dashMax} · BLOOM ${Math.round(p.bloom)}%`;
  const statLines = wrapText(ctx, statTxt, bw - 28, 1);
  for (let i = 0; i < Math.min(2, statLines.length); i++) drawText(ctx, statLines[i], bx + 14, by + bh - 44 + i * 9, { size: 1, color: UI.steel2 });
  const ctrlLines = wrapText(ctx, 'J LIGHT · K HEAVY/OMEGA · SPACE DASH/SPRINT · L PARRY · Q CAST · F FORM', bw - 28, 1);
  for (let i = 0; i < Math.min(2, ctrlLines.length); i++) drawText(ctx, ctrlLines[i], bx + 14, by + bh - 25 + i * 9, { size: 1, color: UI.steel1 });
}

function drawMap(ctx, host, snap, time) {
  fadeRect(ctx, 0.74);
  const pw = 548, ph = 286, px = (W - pw) / 2, py = 30;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(8,12,26,0.97)' });
  drawDisplay(ctx, 'ROUTE MAP', px + 20, py + 12, { scale: 2, color: '#fff3d6' });
  drawText(ctx, `STAGE ${snap.header.stage + 1} OF 9`, px + pw - 20, py + 22, { size: 1, color: UI.goldHi, align: 'right' });
  // route: 9 nodes grouped by act (arena -> arena -> boss per biome)
  const nodes = [];
  for (let r = 0; r < 3; r++) {
    for (let j = 0; j < 3; j++) {
      const i = r * 3 + j;
      nodes.push({ i, x: px + 64 + r * 160 + j * 44, y: py + 108, boss: j === 2, region: r });
    }
  }
  // path lines
  ctx.strokeStyle = 'rgba(180,211,230,0.28)'; ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(nodes[i].x, nodes[i].y); ctx.lineTo(nodes[i + 1].x, nodes[i + 1].y); ctx.stroke(); }
  // act bands
  const regCols = ['#ff8f66', '#7fe0b8', '#b4a6ff'];
  for (let r = 0; r < 3; r++) {
    const rx = px + 40 + r * 160;
    ctx.fillStyle = 'rgba(180,211,230,0.05)'; ctx.fillRect(rx, py + 48, 150, 112);
    ctx.fillStyle = regCols[r]; ctx.fillRect(rx, py + 48, 150, 1);
    drawText(ctx, REGIONS[r].act, rx + 75, py + 54, { size: 1, color: regCols[r], align: 'center' });
    drawText(ctx, REGIONS[r].name, rx + 75, py + 64, { size: 1, color: UI.steel3, align: 'center' });
  }
  for (const n of nodes) {
    const cur = n.i === (snap.header.stage | 0);
    const cleared = n.i < (snap.header.stage | 0);
    const col = regCols[n.region];
    const pulse = cur ? 2 + Math.sin(time * 4) * 1.5 : 0;
    if (cur) { ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(n.x, n.y, 14 + pulse, 0, TAU); ctx.stroke(); }
    ctx.fillStyle = cleared ? '#233250' : cur ? '#223058' : '#10182c';
    ctx.beginPath(); ctx.arc(n.x, n.y, 12, 0, TAU); ctx.fill();
    ctx.strokeStyle = cleared ? 'rgba(180,211,230,0.6)' : cur ? '#ffe9a8' : mixHex(col, '#0b1020', 0.4); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(n.x, n.y, 12, 0, TAU); ctx.stroke();
    drawGlyph(ctx, n.boss ? 'skull' : 'art', n.x, n.y, n.boss ? 12 : 11, cleared ? UI.steel2 : cur ? '#fff3d6' : col, time);
    drawText(ctx, n.boss ? 'BOSS' : 'ARENA', n.x, n.y + 17, { size: 1, color: cur ? '#ffe9a8' : UI.steel2, align: 'center' });
    if (cleared) { ctx.fillStyle = '#7fe0b8'; ctx.fillRect(n.x + 6, n.y - 13, 7, 3); ctx.fillRect(n.x + 10, n.y - 15, 3, 7); }
  }
  // legend + controls
  ctx.fillStyle = 'rgba(180,211,230,0.2)'; ctx.fillRect(px + 20, py + 168, pw - 40, 1);
  drawDisplay(ctx, 'TELEGRAPH GRAMMAR', px + 20, py + 177, { scale: 1, color: UI.goldHi });
  const leg = [
    ['GOLD', '#f6c453', 'PARRYABLE STRIKE', 'PRESS L IN THE WINDOW · PARRY OPENS A RIPOSTE'],
    ['TEAL', '#40d6c8', 'INK / PROJECTILE', 'CUT IT, DEFLECT IT, OR STEP OUT OF THE LANE'],
    ['RED HATCH', '#e84a3c', 'DODGE ONLY', 'DO NOT PARRY · DASH THROUGH OR LEAVE THE CIRCLE'],
  ];
  for (let i = 0; i < leg.length; i++) {
    const x = px + 22 + i * 172, y = py + 194;
    ctx.fillStyle = leg[i][1];
    if (i === 2) { for (let s = 0; s < 22; s += 4) ctx.fillRect(x + s, y + 2, 2, 10); ctx.fillRect(x, y, 24, 2); ctx.fillRect(x, y + 12, 24, 2); ctx.fillRect(x, y, 2, 14); ctx.fillRect(x + 22, y, 2, 14); }
    else { ctx.fillRect(x, y, 24, 14); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 4, y + 4, 16, 6); }
    drawText(ctx, leg[i][0], x + 30, y + 1, { size: 1, color: leg[i][1] });
    drawText(ctx, leg[i][2], x, y + 19, { size: 1, color: UI.paper });
    const dl = wrapText(ctx, leg[i][3], 164, 1);
    for (let k = 0; k < Math.min(2, dl.length); k++) drawText(ctx, dl[k], x, y + 29 + k * 9, { size: 1, color: UI.steel1 });
  }
  drawText(ctx, '1-3 ARTS · M / ESC CLOSE', W / 2, py + ph - 14, { size: 1, color: UI.steel2, align: 'center' });
}

// ---------------------------------------------------------------------------
// Settings / Mirror / Confirm / Dojo / Toast (shared overlays)
// ---------------------------------------------------------------------------
const SETTINGS_ROWS = [
  { id: 'shake', label: 'SCREEN SHAKE' },
  { id: 'reduced', label: 'REDUCED MOTION' },
  { id: 'sound', label: 'SOUND' },
  { id: 'volume', label: 'VOLUME' },
  { id: 'back', label: 'BACK' },
];
function settingsValue(host, id) {
  const s = host.settings;
  if (id === 'shake') return s.shake ? 'ON' : 'OFF';
  if (id === 'reduced') return s.reduced ? 'ON' : 'OFF';
  if (id === 'sound') return s.sound ? 'ON' : 'OFF';
  if (id === 'volume') return `${Math.round((s.volume ?? 0.8) * 100)}%`;
  return '';
}
function drawSettings(ctx, host, time) {
  fadeRect(ctx, 0.68);
  const pw = 356, ph = 246, px = (W - pw) / 2, py = 56;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(8,12,26,0.97)' });
  drawDisplay(ctx, 'SETTINGS', W / 2, py + 14, { scale: 2, color: '#fff3d6', align: 'center' });
  for (let i = 0; i < SETTINGS_ROWS.length; i++) {
    const row = SETTINGS_ROWS[i], sel = i === host.settingsCursor, y = py + 46 + i * 29;
    const locked = (row.id === 'reduced' && host.settings.osReduced) || (row.id === 'shake' && host.settings.osReduced && host.settings.reduced);
    ctx.fillStyle = sel ? 'rgba(246,196,83,0.16)' : 'rgba(180,211,230,0.04)'; ctx.fillRect(px + 16, y, pw - 32, 26);
    if (sel) { ctx.fillStyle = UI.gold; ctx.fillRect(px + 16, y, 3, 26); }
    drawText(ctx, row.label, px + 30, y + 7, { size: 2, color: sel ? '#fff3d6' : UI.steel3 });
    const val = settingsValue(host, row.id);
    if (val) {
      drawText(ctx, val, px + pw - 34, y + 7, { size: 2, color: locked ? UI.steel1 : sel ? UI.goldHi : UI.paper, align: 'right' });
      if (locked) drawText(ctx, 'LOCKED', px + pw - 96, y + 10, { size: 1, color: UI.steel1, align: 'right' });
      if (row.id === 'volume' && !locked) {
        const steps = 8, on = Math.round((host.settings.volume ?? 0.8) * steps);
        for (let k = 0; k < steps; k++) {
          ctx.fillStyle = k < on ? UI.gold : 'rgba(105,146,176,0.35)';
          ctx.fillRect(px + pw - 168 + k * 6, y + 16, 4, 3);
        }
      }
    }
  }
  const note = host.settings.osReduced ? 'SYSTEM REDUCED MOTION IS ON · SHAKE + MOTION LOCKED' : 'REDUCED MOTION STOPS SHAKE, ZOOM AND FLASHES';
  ctx.fillStyle = 'rgba(180,211,230,0.14)'; ctx.fillRect(px + 14, py + ph - 42, pw - 28, 1);
  drawText(ctx, note, W / 2, py + ph - 34, { size: 1, color: host.settings.osReduced ? UI.goldHi : UI.steel1, align: 'center' });
  drawText(ctx, '↑↓ SELECT · ←→ CHANGE · ENTER TOGGLE · ESC BACK', W / 2, py + ph - 16, { size: 1, color: UI.steel2, align: 'center' });
}

function drawMirror(ctx, host, time) {
  fadeRect(ctx, 0.72);
  const pw = 520, ph = 332, px = (W - pw) / 2, py = 10;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(8,12,26,0.97)' });
  drawDisplay(ctx, 'MIRROR OF NIGHT', W / 2, py + 7, { scale: 2, color: '#fff3d6', align: 'center' });
  drawText(ctx, `MOON SHARDS  ${host.meta.moon}`, W / 2, py + 28, { size: 1, color: UI.goldHi, align: 'center' });
  for (let i = 0; i < MIRROR_UPGRADES.length; i++) {
    const u = MIRROR_UPGRADES[i], sel = i === host.mirrorCursor, y = py + 42 + i * 24;
    const rank = host.meta[u.id] || 0, maxed = rank >= u.max;
    const cost = maxed ? 0 : u.costs[rank];
    const afford = !maxed && host.meta.moon >= cost;
    ctx.fillStyle = sel ? 'rgba(246,196,83,0.16)' : 'rgba(180,211,230,0.04)'; ctx.fillRect(px + 12, y, pw - 24, 22);
    if (sel) { ctx.fillStyle = UI.gold; ctx.fillRect(px + 12, y, 3, 22); }
    const isNew = u.id.startsWith('relic') || u.id.startsWith('aspect');
    drawText(ctx, u.name, px + 22, y + 3, { size: 1, color: sel ? '#fff3d6' : (isNew ? '#ffe9a8' : UI.paper) });
    drawText(ctx, u.desc, px + 22, y + 12, { size: 1, color: UI.steel2 });
    for (let k = 0; k < u.max; k++) {
      ctx.fillStyle = k < rank ? '#ffe9a8' : 'rgba(105,146,176,0.4)';
      ctx.fillRect(px + pw - 104 + k * 9, y + 7, 6, 6);
    }
    drawText(ctx, maxed ? 'OWNED' : `${cost} MOON`, px + pw - 20, y + 8, { size: 1, color: maxed ? UI.steel2 : afford ? UI.goldHi : '#ff8a86', align: 'right' });
  }
  drawText(ctx, '↑↓ SELECT · ENTER BUY · ESC BACK', W / 2, py + ph - 14, { size: 1, color: UI.steel2, align: 'center' });
}

function drawConfirm(ctx, host, time) {
  fadeRect(ctx, 0.66);
  const c = host.confirm;
  if (!c) return;
  const pw = 380, ph = 118, px = (W - pw) / 2, py = 126;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(8,12,26,0.97)' });
  drawDisplay(ctx, c.title, W / 2, py + 14, { scale: 1, color: '#fff3d6', align: 'center' });
  if (c.sub) drawText(ctx, c.sub, W / 2, py + 34, { size: 1, color: UI.steel2, align: 'center' });
  const bw = 132, y = py + 62;
  for (let i = 0; i < 2; i++) {
    const sel = (c.cursor | 0) === i, x = px + 36 + i * (bw + 26);
    ctx.fillStyle = sel ? (i === 1 ? '#d63a3f' : '#3a4e72') : '#172238'; ctx.fillRect(x, y, bw, 34);
    ctx.strokeStyle = sel ? '#ffe9a8' : 'rgba(105,146,176,0.5)'; ctx.lineWidth = sel ? 2 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, 33);
    drawText(ctx, i === 0 ? 'CANCEL' : 'CONFIRM', x + bw / 2, y + 10, { size: 2, color: '#fff8ec', align: 'center' });
  }
  drawText(ctx, '←→ SELECT · ENTER · ESC CANCEL', W / 2, py + ph - 11, { size: 1, color: UI.steel2, align: 'center' });
}

function drawDojo(ctx, host, time) {
  fadeRect(ctx, 0.82);
  const page = clamp(host.dojoPage, 0, TUTORIAL_TIPS.length - 1);
  const tip = TUTORIAL_TIPS[page];
  const pw = 468, ph = 204, px = (W - pw) / 2, py = 78;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(8,12,26,0.97)' });
  drawDisplay(ctx, 'THE DOJO', px + 20, py + 14, { scale: 2, color: UI.goldHi });
  drawText(ctx, `LESSON ${page + 1} OF ${TUTORIAL_TIPS.length}`, px + pw - 20, py + 22, { size: 1, color: UI.steel2, align: 'right' });
  const ic = icons()[['wind-step', 'petal-storm', 'cleave-mastery', 'quick-draw', 'foxfire-step', 'glass-bell'][page] || 'petal-storm'];
  if (ic) ctx.drawImage(ic.big, 0, 0, 40, 40, px + 24, py + 56, 48, 48);
  drawDisplay(ctx, tip[0], px + 88, py + 60, { scale: 2, color: '#fff3d6' });
  const dl = wrapText(ctx, tip[1], pw - 106, 1);
  for (let i = 0; i < dl.length; i++) drawText(ctx, dl[i], px + 88, py + 88 + i * 11, { size: 1, color: UI.steel3 });
  // page dots
  for (let i = 0; i < TUTORIAL_TIPS.length; i++) {
    ctx.fillStyle = i === page ? UI.goldHi : i < page ? UI.steel2 : 'rgba(105,146,176,0.4)';
    ctx.fillRect(px + 24 + i * 14, py + 130, 10, 4);
  }
  // telegraph legend strip
  const ly = py + 148;
  ctx.fillStyle = 'rgba(180,211,230,0.16)'; ctx.fillRect(px + 20, ly - 8, pw - 40, 1);
  drawText(ctx, 'GOLD = PARRY', px + 24, ly, { size: 1, color: '#f6c453' });
  drawText(ctx, 'TEAL = INK (DODGE OR CUT)', px + 126, ly, { size: 1, color: '#40d6c8' });
  drawText(ctx, 'RED HATCH = DODGE ONLY', px + 300, ly, { size: 1, color: '#ff7a6a' });
  // footer
  let kx = px + 24;
  kx += keycap(ctx, '←', kx, py + ph - 27) + 3; kx += keycap(ctx, '→', kx, py + ph - 27) + 8;
  drawText(ctx, 'PAGE', kx, py + ph - 24, { size: 1, color: UI.steel2 }); kx += 34;
  kx += keycap(ctx, 'ENTER', kx, py + ph - 27, { active: true }) + 8;
  drawText(ctx, page >= TUTORIAL_TIPS.length - 1 ? 'FINISH' : 'NEXT', kx, py + ph - 24, { size: 1, color: UI.goldHi });
  drawText(ctx, 'ESC SKIP', px + pw - 24, py + ph - 24, { size: 1, color: UI.steel2, align: 'right' });
}

function drawToast(ctx, host, time) {
  const t = host.toast;
  if (!t) return;
  const a = t.t > t.dur - 0.3 ? clamp((t.dur - t.t) / 0.3, 0, 1) : 1;
  const w = textWidth(t.text, 1) + 26;
  const y = host.scene === 'run' && host.snap && host.snap.header.kind === 1 ? 58 : 40;
  ctx.save(); ctx.globalAlpha = a;
  panel(ctx, W / 2 - w / 2, y, w, 21, { fill: 'rgba(7,11,24,0.92)', border: t.color || UI.gold, accent: t.color || UI.gold, corner: false, inner: null });
  drawText(ctx, t.text, W / 2, y + 7, { size: 1, color: t.color || '#ffe9a8', align: 'center' });
  ctx.restore();
}
