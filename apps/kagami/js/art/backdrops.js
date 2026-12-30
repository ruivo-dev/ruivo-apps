// KAGAMI 9.0 backdrops: painted pixel-art plates + live layers (petals, mist,
// light shafts, lantern glow). Procedural fallbacks keep ?noart coherent.
// All drawing is in the 640×360 internal canvas space.

import { W, H, TAU, clamp } from '../core.js';

export const BACKDROP_URLS = {
  title: './assets/bg-title.png',
  shrine: './assets/bg-shrine.png',
  shrineBoss: './assets/bg-shrine-boss.png',
  bamboo: './assets/bg-bamboo.png',
  bambooBoss: './assets/bg-bamboo-boss.png',
  sanctum: './assets/bg-sanctum.png',
  sanctumBoss: './assets/bg-sanctum-boss.png',
};

function loadOne(src, timeout = 12000) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const fin = (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
    const t = setTimeout(() => fin(null), timeout);
    img.onload = () => fin(img);
    img.onerror = () => fin(null);
    img.src = src;
  });
}

// All-or-nothing plate pack: never mix painted plates with procedural ones.
export async function loadArt({ noart = false } = {}) {
  const art = { images: {}, ok: false, failed: [], tryCount: 48 };
  if (noart) return art;
  const keys = Object.keys(BACKDROP_URLS);
  const first = await Promise.all(keys.map((k) => loadOne(BACKDROP_URLS[k])));
  const missing = keys.filter((k, i) => !first[i]);
  if (missing.length) {
    await new Promise((r) => setTimeout(r, 450));
    const retry = await Promise.all(missing.map((k) => loadOne(BACKDROP_URLS[k])));
    missing.forEach((k, i) => { if (retry[i]) first[keys.indexOf(k)] = retry[i]; });
  }
  const stillMissing = keys.filter((k, i) => !first[i]);
  if (stillMissing.length) { art.failed = stillMissing; return art; }
  keys.forEach((k, i) => { art.images[k] = first[i]; });
  art.ok = true;
  return art;
}

function rgba(r, g, b, a = 1) { return `rgba(${r},${g},${b},${a})`; }

function drawPlate(ctx, img) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, W, H);
}

// ---------------------------------------------------------------------------
// Procedural fallbacks (used only when plates are unavailable)
// ---------------------------------------------------------------------------
function fallbackArena(ctx, region, boss) {
  ctx.fillStyle = '#070b16';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (region === 0) { g.addColorStop(0, '#1a1430'); g.addColorStop(0.55, '#2a1c3a'); g.addColorStop(1, '#0d1020'); }
  else if (region === 1) { g.addColorStop(0, '#0a2630'); g.addColorStop(0.55, '#124a44'); g.addColorStop(1, '#071318'); }
  else { g.addColorStop(0, '#17102e'); g.addColorStop(0.55, '#2a1a4a'); g.addColorStop(1, '#090a18'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // moon / sky glow
  const moonX = 320, moonY = 70;
  const mg = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 130);
  mg.addColorStop(0, region === 0 ? 'rgba(255,214,150,0.55)' : region === 1 ? 'rgba(140,240,220,0.35)' : 'rgba(210,170,255,0.45)');
  mg.addColorStop(0.35, 'rgba(255,200,160,0.12)'); mg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mg; ctx.fillRect(moonX - 140, 0, 280, 220);
  ctx.fillStyle = region === 1 ? '#d8f4e6' : '#ffe6b8';
  ctx.beginPath(); ctx.arc(moonX, moonY, 38, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(200,160,120,0.35)';
  ctx.beginPath(); ctx.arc(moonX - 12, moonY - 8, 9, 0, TAU); ctx.arc(moonX + 14, moonY + 10, 6, 0, TAU); ctx.arc(moonX + 4, moonY - 16, 4, 0, TAU); ctx.fill();
  // silhouette temple roofs
  ctx.fillStyle = '#0a0e1c';
  for (const [x, w, h] of [[40, 150, 44], [220, 120, 30], [400, 180, 52], [560, 110, 36]]) {
    ctx.beginPath(); ctx.moveTo(x - 16, 150); ctx.lineTo(x + w * 0.5, 150 - h); ctx.lineTo(x + w + 16, 150); ctx.lineTo(x + w, 160); ctx.lineTo(x, 160); ctx.fill();
  }
  // pillars
  ctx.fillStyle = region === 1 ? 'rgba(24,84,72,0.9)' : 'rgba(120,32,40,0.85)';
  for (let i = 0; i < 7; i++) { const x = 24 + i * 98; ctx.fillRect(x, 40, 9, 160); ctx.fillRect(x - 4, 52, 17, 5); }
  // floor
  const fg = ctx.createRadialGradient(320, 250, 30, 320, 250, 300);
  fg.addColorStop(0, region === 0 ? '#2a3a5a' : region === 1 ? '#1c4a48' : '#38306a');
  fg.addColorStop(0.6, region === 0 ? '#182644' : region === 1 ? '#0f2c30' : '#201a44');
  fg.addColorStop(1, '#070b16');
  ctx.fillStyle = fg;
  ctx.beginPath(); ctx.ellipse(320, 244, 300, 132, 0, 0, TAU); ctx.fill();
  // stone seams
  ctx.strokeStyle = 'rgba(6,10,22,0.55)'; ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    ctx.beginPath(); ctx.moveTo(320 + Math.cos(a) * 60, 244 + Math.sin(a) * 26); ctx.lineTo(320 + Math.cos(a) * 300, 244 + Math.sin(a) * 132); ctx.stroke();
  }
  for (const ry of [40, 82, 132, 188, 248]) {
    ctx.beginPath(); ctx.ellipse(320, 244, ry * 2.1, ry * 0.92, 0, 0, TAU); ctx.stroke();
  }
  // torii accent
  ctx.fillStyle = '#b82a31';
  ctx.fillRect(284, 78, 8, 92); ctx.fillRect(348, 78, 8, 92); ctx.fillRect(268, 70, 104, 8); ctx.fillRect(278, 84, 84, 6);
  if (boss) { const v = ctx.createRadialGradient(320, 200, 40, 320, 200, 320); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(4,6,14,0.55)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
}

// ---------------------------------------------------------------------------
// Hub: the Mirror Hall — a moonlit hall around the giant mirror.
// ---------------------------------------------------------------------------
function drawSanctumMirror(ctx, time, art) {
  if (art && art.images.sanctum) drawPlate(ctx, art.images.sanctum);
  else fallbackArena(ctx, 2, false);
  // dim the plate toward a calm hall
  ctx.fillStyle = 'rgba(7,10,24,0.42)'; ctx.fillRect(0, 0, W, H);
  // the great mirror at center back
  const cx = 320, cy = 128, rx = 74, ry = 86;
  const glow = 0.65 + Math.sin(time * 1.4) * 0.08;
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 140);
  g.addColorStop(0, rgba(190, 225, 255, 0.36 * glow)); g.addColorStop(0.5, rgba(120, 160, 255, 0.12)); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(cx - 150, 0, 300, 300);
  // frame: carved indigo wood, beaded gold inlay, top crest
  ctx.fillStyle = '#0f1226'; ctx.beginPath(); ctx.ellipse(cx, cy, rx + 12, ry + 12, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2a2030'; ctx.beginPath(); ctx.ellipse(cx, cy, rx + 9, ry + 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f6c453'; ctx.beginPath(); ctx.ellipse(cx, cy, rx + 5, ry + 5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7a4e1e'; ctx.beginPath(); ctx.ellipse(cx, cy, rx + 2, ry + 2, 0, 0, TAU); ctx.fill();
  // beaded ornaments around the frame
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU + 0.11;
    const bx = cx + Math.cos(a) * (rx + 7), by = cy + Math.sin(a) * (ry + 7);
    const big = i % 7 === 0;
    ctx.fillStyle = big ? '#ffe9a8' : '#c98b2e';
    ctx.fillRect(Math.round(bx) - (big ? 2 : 1), Math.round(by) - (big ? 2 : 1), big ? 5 : 3, big ? 5 : 3);
    if (big) { ctx.fillStyle = '#fff8ec'; ctx.fillRect(Math.round(bx) - 1, Math.round(by) - 1, 2, 2); }
  }
  // crest: crescent gem above the frame
  const crestY = cy - ry - 14;
  ctx.fillStyle = '#0f1226'; ctx.fillRect(cx - 22, crestY - 4, 44, 18);
  ctx.fillStyle = '#f6c453'; ctx.fillRect(cx - 22, crestY - 4, 44, 2); ctx.fillRect(cx - 22, crestY + 12, 44, 2); ctx.fillRect(cx - 22, crestY - 4, 2, 18); ctx.fillRect(cx + 20, crestY - 4, 2, 18);
  ctx.fillStyle = '#b82a31'; ctx.beginPath(); ctx.arc(cx, crestY + 5, 7, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(cx + 3, crestY + 3, 6, 0, TAU); ctx.fill();
  // glass with sky reflection
  const gg = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
  gg.addColorStop(0, '#16244c'); gg.addColorStop(0.38, '#3f63a6'); gg.addColorStop(0.58, '#cfe7ff'); gg.addColorStop(0.72, '#6b93d6'); gg.addColorStop(1, '#1d2757');
  ctx.fillStyle = gg; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.fill();
  // inner vignette ring
  ctx.strokeStyle = 'rgba(10,16,40,0.55)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(cx, cy, rx - 2, ry - 2, 0, 0, TAU); ctx.stroke();
  // reflected moon with halo
  const my = cy - 22;
  ctx.fillStyle = 'rgba(255,225,150,0.22)'; ctx.beginPath(); ctx.arc(cx + 14, my, 42 + Math.sin(time * 1.2) * 3, 0, TAU); ctx.fill();
  ctx.fillStyle = `rgba(255,240,200,${0.85 + Math.sin(time * 1.2) * 0.07})`;
  ctx.beginPath(); ctx.arc(cx + 14, my, 25, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(210,170,110,0.45)';
  ctx.beginPath(); ctx.arc(cx + 6, my - 6, 5, 0, TAU); ctx.arc(cx + 22, my + 7, 4, 0, TAU); ctx.arc(cx + 16, my - 12, 2.5, 0, TAU); ctx.fill();
  // reflected shrine skyline at the bottom of the glass
  ctx.fillStyle = 'rgba(10,14,34,0.6)';
  ctx.beginPath(); ctx.ellipse(cx, cy + ry - 8, rx - 6, 22, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(184,42,49,0.8)';
  ctx.fillRect(cx - 26, cy + ry - 42, 4, 26); ctx.fillRect(cx - 4, cy + ry - 42, 4, 26); ctx.fillRect(cx - 32, cy + ry - 46, 44, 4);
  // moving glass shine slashes
  ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.clip();
  const shx = cx - rx + ((time * 14) % (rx * 2 + 60)) - 20;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(shx, cy - ry); ctx.lineTo(shx - 34, cy + ry); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(shx + 14, cy - ry); ctx.lineTo(shx - 20, cy + ry); ctx.stroke();
  ctx.restore();
  // twinkling star glints on the glass
  for (let i = 0; i < 4; i++) {
    const tw = Math.sin(time * 2.2 + i * 1.9);
    if (tw > 0.2) {
      const sx = cx - 40 + i * 24, sy = cy - 52 + ((i * 37) % 84);
      ctx.fillStyle = `rgba(255,248,236,${0.5 + 0.4 * tw})`;
      ctx.fillRect(sx - 3, sy, 7, 1); ctx.fillRect(sx, sy - 3, 1, 7);
    }
  }
  // pedestal (stepped stone with gold trim and shadow)
  ctx.fillStyle = 'rgba(4,6,16,0.5)'; ctx.beginPath(); ctx.ellipse(cx, cy + ry + 26, 74, 12, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3a2a1c'; ctx.fillRect(cx - 52, cy + ry + 4, 104, 14);
  ctx.fillStyle = '#5a422c'; ctx.fillRect(cx - 52, cy + ry + 4, 104, 3);
  ctx.fillStyle = '#f6c453'; ctx.fillRect(cx - 52, cy + ry + 4, 104, 1);
  ctx.fillStyle = '#241a14'; ctx.fillRect(cx - 62, cy + ry + 18, 124, 9);
  ctx.fillStyle = '#120e14'; ctx.fillRect(cx - 70, cy + ry + 27, 140, 6);
  // shimenawa rope swag with paper shide
  ctx.strokeStyle = '#d8b46a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx - 104, cy - ry + 14); ctx.quadraticCurveTo(cx, cy - ry + 40, cx + 104, cy - ry + 14); ctx.stroke();
  for (const u of [0.28, 0.5, 0.72]) {
    const sx = cx + (u - 0.5) * 190, sy = cy - ry + 30 - Math.abs(u - 0.5) * 30;
    ctx.fillStyle = '#fff8ec'; ctx.fillRect(sx - 3, sy, 6, 4); ctx.fillRect(sx - 1, sy + 4, 5, 4); ctx.fillRect(sx - 3, sy + 8, 5, 4); ctx.fillRect(sx - 1, sy + 12, 5, 4);
  }
  // floor ring glow around stations
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const p = ((time * 0.25 + i / 3) % 1);
    ctx.strokeStyle = `rgba(180,211,230,${0.16 * (1 - p)})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(320, 262, 60 + p * 240, 22 + p * 84, 0, 0, TAU); ctx.stroke();
  }
  ctx.restore();
  // hanging lanterns either side
  for (const [lx, ly] of [[150, 60], [490, 58], [96, 96], [544, 94]]) {
    const fl = 0.8 + Math.sin(time * 5 + lx) * 0.12;
    const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 34);
    lg.addColorStop(0, rgba(255, 180, 90, 0.35 * fl)); lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg; ctx.fillRect(lx - 36, ly - 36, 72, 72);
    ctx.fillStyle = '#b8322e'; ctx.fillRect(lx - 5, ly - 8, 10, 16);
    ctx.fillStyle = '#ffd98a'; ctx.fillRect(lx - 3, ly - 5, 6, 10);
  }
  // bottom vignette
  const vg = ctx.createLinearGradient(0, 250, 0, H);
  vg.addColorStop(0, 'rgba(4,6,16,0)'); vg.addColorStop(1, 'rgba(4,6,16,0.55)');
  ctx.fillStyle = vg; ctx.fillRect(0, 250, W, H - 250);
}

// ---------------------------------------------------------------------------
// Ending backdrop: the restored moon over the title shrine.
// ---------------------------------------------------------------------------
function drawEndingPlate(ctx, time, art) {
  if (art && art.images.title) drawPlate(ctx, art.images.title);
  else { fallbackArena(ctx, 0, false); }
  // warm restored-moon bloom on the title moon (around 300, 78)
  const cx = 300, cy = 78;
  const pulse = 0.5 + Math.sin(time * 1.1) * 0.08;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(cx, cy, 20, cx, cy, 190);
  g.addColorStop(0, `rgba(255,236,190,${0.32 * pulse + 0.14})`); g.addColorStop(0.4, 'rgba(255,200,120,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // rotating light rays
  ctx.translate(cx, cy);
  ctx.rotate(time * 0.05);
  for (let i = 0; i < 12; i++) {
    ctx.rotate(TAU / 12);
    const rg = ctx.createLinearGradient(0, 0, 210, 0);
    rg.addColorStop(0, `rgba(255,230,170,${0.07 + 0.03 * Math.sin(time * 1.7 + i)})`); rg.addColorStop(1, 'rgba(255,230,170,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.moveTo(10, -10); ctx.lineTo(230, -30); ctx.lineTo(230, 30); ctx.lineTo(10, 10); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // horizon glow
  const hg = ctx.createLinearGradient(0, 170, 0, 280);
  hg.addColorStop(0, 'rgba(255,180,110,0)'); hg.addColorStop(0.6, 'rgba(255,180,110,0.12)'); hg.addColorStop(1, 'rgba(255,180,110,0)');
  ctx.fillStyle = hg; ctx.fillRect(0, 170, W, 110);
}

// ---------------------------------------------------------------------------
// Unified drawBackdrop(ctx, id, time, art)
// id: title | hub | ending | shrine | shrineBoss | bamboo | bambooBoss | sanctum | sanctumBoss
// ---------------------------------------------------------------------------
// World-space backdrop for the scrolling arena (round 12): the plate is
// stretched over the map rect instead of the screen, so the camera pans
// across a room larger than the viewport like Hades.
export function drawBackdropWorld(ctx, id, time, art, rect) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const img = art && art.images && art.images[id];
  if (img) {
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);
  } else {
    const region = id.startsWith('shrine') ? 0 : id.startsWith('bamboo') ? 1 : 2;
    ctx.save();
    ctx.translate(rect.x, rect.y);
    ctx.scale(rect.w / W, rect.h / H);
    fallbackArena(ctx, region, id.endsWith('Boss'));
    ctx.restore();
  }
  if (id === 'sanctumBoss') {
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h * 0.55;
    const dg = ctx.createRadialGradient(cx, cy, 60, cx, cy, rect.w * 0.48);
    dg.addColorStop(0, 'rgba(8,6,26,0.42)'); dg.addColorStop(0.55, 'rgba(8,6,26,0.22)'); dg.addColorStop(1, 'rgba(6,6,20,0.04)');
    ctx.fillStyle = dg; ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }
  ctx.restore();
}

export function drawBackdrop(ctx, id, time, art) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (id === 'hub') {
    drawSanctumMirror(ctx, time, art);
  } else if (id === 'ending') {
    drawEndingPlate(ctx, time, art);
  } else {
    const img = art && art.images && art.images[id];
    if (img) drawPlate(ctx, img);
    else {
      const region = id.startsWith('shrine') ? 0 : id.startsWith('bamboo') ? 1 : id.startsWith('sanctum') ? 2 : id === 'title' ? 0 : 0;
      if (id === 'title') drawTitleFallback(ctx, time);
      else fallbackArena(ctx, region, id.endsWith('Boss'));
    }
    // The pale trefoil centre of the sanctum boss plate swallows the Mirror
    // Thief's sprite: deepen it with a soft ink pool so both actors read.
    if (id === 'sanctumBoss') {
      const dg = ctx.createRadialGradient(320, 196, 40, 320, 196, 310);
      dg.addColorStop(0, 'rgba(8,6,26,0.42)'); dg.addColorStop(0.55, 'rgba(8,6,26,0.22)'); dg.addColorStop(1, 'rgba(6,6,20,0.04)');
      ctx.fillStyle = dg; ctx.fillRect(0, 0, W, H);
    }
    // soft top glow + bottom vignette for depth
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(4,6,16,0.22)'); shade.addColorStop(0.25, 'rgba(4,6,16,0)');
    shade.addColorStop(0.78, 'rgba(4,6,16,0)'); shade.addColorStop(1, 'rgba(4,6,16,0.5)');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
    // slow drifting mist band over the far floor
    const mistA = 0.05 + Math.sin(time * 0.35) * 0.02;
    ctx.fillStyle = id.startsWith('sanctum') ? `rgba(170,150,255,${mistA})` : id.startsWith('bamboo') ? `rgba(130,230,200,${mistA})` : `rgba(150,170,230,${mistA})`;
    for (let i = 0; i < 3; i++) {
      const x = ((time * (6 + i * 3) + i * 230) % (W + 240)) - 120;
      ctx.beginPath(); ctx.ellipse(x, 190 + i * 34, 130, 22, 0, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

function drawTitleFallback(ctx, time) {
  ctx.fillStyle = '#0a0d1c'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(300, 80, 20, 300, 80, 360);
  g.addColorStop(0, '#3a2a5a'); g.addColorStop(0.5, '#1a1736'); g.addColorStop(1, '#070a16');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffe6a8'; ctx.beginPath(); ctx.arc(300, 80, 62, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(200,150,90,0.35)'; ctx.beginPath(); ctx.arc(282, 72, 14, 0, TAU); ctx.arc(318, 96, 10, 0, TAU); ctx.fill();
  ctx.fillStyle = '#b82a31';
  ctx.fillRect(452, 88, 12, 120); ctx.fillRect(560, 96, 12, 120); ctx.fillRect(436, 78, 152, 12); ctx.fillRect(446, 100, 132, 8);
  ctx.fillStyle = '#171226'; ctx.beginPath(); ctx.moveTo(0, 300); ctx.lineTo(180, 240); ctx.lineTo(360, 280); ctx.lineTo(640, 226); ctx.lineTo(640, 360); ctx.lineTo(0, 360); ctx.fill();
  // sail-like ribbons for the silhouette
  ctx.fillStyle = '#141830'; ctx.beginPath(); ctx.moveTo(140, 250); ctx.quadraticCurveTo(210, 190, 240, 250); ctx.lineTo(230, 360); ctx.lineTo(120, 360); ctx.fill();
  ctx.fillStyle = '#d8dcea'; ctx.beginPath(); ctx.moveTo(150, 240); ctx.quadraticCurveTo(220, 190, 232, 262); ctx.quadraticCurveTo(190, 260, 150, 300); ctx.fill();
}

// ---------------------------------------------------------------------------
// Ambient particles (stateless, deterministic from time)
// ---------------------------------------------------------------------------
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function petal(ctx, x, y, s, col, rot) {
  ctx.save(); ctx.translate(x | 0, y | 0); ctx.rotate(rot);
  ctx.fillStyle = col;
  ctx.fillRect(-s, -1, s * 2, 2);
  ctx.fillRect(-s + 1, -2, s, 1);
  ctx.fillRect(-s + 1, 1, s - 1, 1);
  ctx.restore();
}

export function drawAmbient(ctx, kind, time, front = false) {
  ctx.save();
  // kind: 'title' | 'hub' | 'ending' | 'shrine' | 'bamboo' | 'sanctum' (boss plates pass the region)
  const n = front ? 12 : 22;
  const region = kind === 'title' || kind === 'ending' || kind === 'hub' || kind === 'shrine' ? 0 : kind === 'bamboo' ? 1 : kind === 'sanctum' ? 2 : 0;
  for (let i = 0; i < n; i++) {
    const sd = i + (front ? 40 : 0);
    if (region === 0) {
      // sakura petals drifting with the wind; ending rises
      const rise = kind === 'ending';
      const sp = 14 + hash(sd * 3.1) * 26;
      const dirn = (hash(sd * 5.3) * 2 - 1);
      let x = (hash(sd * 1.7) * (W + 80) + (rise ? dirn * 12 + Math.sin(time * 0.7 + i) * 18 : -time * sp)) % (W + 80); if (x < 0) x += W + 80;
      let y = (hash(sd * 2.9) * (H + 60) + (rise ? -time * sp : time * (10 + hash(sd * 4.3) * 16))) % (H + 60); if (y < 0) y += H + 60;
      x -= 40; y -= 30;
      if (front && y < 180) continue;
      const col = hash(sd * 7.1) > 0.55 ? 'rgba(255,227,234,0.85)' : hash(sd * 8.3) > 0.5 ? 'rgba(245,176,195,0.9)' : 'rgba(221,118,149,0.85)';
      petal(ctx, x + Math.sin(time * 1.3 + i * 2) * 10, y, 2 + ((i % 3) === 0 ? 1 : 0), col, Math.sin(time * 1.1 + i) * 1.2);
    } else if (region === 1) {
      // bamboo leaves + motes
      const x = (hash(sd * 1.3) * (W + 60) + time * (18 + hash(sd) * 18)) % (W + 60) - 30;
      const y = (hash(sd * 2.7) * (H + 40) + time * (18 + hash(sd * 3.9) * 22)) % (H + 40) - 20;
      if (front && y < 190) continue;
      const a = Math.sin(time * 1.6 + i);
      ctx.save(); ctx.translate(x | 0, y | 0); ctx.rotate(a * 1.4);
      ctx.fillStyle = hash(sd * 5.1) > 0.5 ? 'rgba(127,224,184,0.8)' : 'rgba(53,156,132,0.8)';
      ctx.fillRect(-3, -1, 6, 2); ctx.fillRect(-1, -2, 2, 1);
      ctx.restore();
      if (i % 3 === 0) { ctx.fillStyle = `rgba(210,255,240,${0.25 + 0.2 * Math.sin(time * 2 + i)})`; ctx.fillRect((hash(sd * 9.1) * W + Math.sin(time * 0.6 + i) * 12) | 0, (hash(sd * 4.1) * H - time * 6 % H + H) % H | 0, 2, 2); }
    } else {
      // sanctum: rising violet and gold motes
      const x = (hash(sd * 1.9) * W + Math.sin(time * 0.5 + i * 1.7) * 14) | 0;
      const y = ((hash(sd * 3.3) * H - time * (8 + hash(sd) * 14)) % H + H) % H;
      if (front && y < 190) continue;
      const tw = 0.35 + 0.3 * Math.sin(time * 2.2 + i * 1.3);
      ctx.fillStyle = i % 4 === 0 ? `rgba(255,233,168,${tw})` : `rgba(180,211,230,${tw})`;
      ctx.fillRect(x | 0, y | 0, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
    }
  }
  ctx.restore();
}

// Front glow / vignette pass after actors.
export function drawPostFx(ctx, time, opts = {}) {
  const { lowHp = 0, reduced = false } = opts;
  ctx.save();
  // corner vignette
  const v = ctx.createRadialGradient(320, 190, 150, 320, 190, 420);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(3,5,12,0.6)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (lowHp > 0) {
    const pulse = 0.5 + 0.5 * Math.sin(time * (reduced ? 2 : 5));
    const a = clamp(lowHp, 0, 1) * (0.2 + 0.22 * pulse);
    const r = ctx.createRadialGradient(320, 190, 150, 320, 190, 390);
    r.addColorStop(0, 'rgba(180,20,40,0)'); r.addColorStop(1, `rgba(190,24,44,${a})`);
    ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}
