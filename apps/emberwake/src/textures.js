// Emberwake authored procedural texture library for the 3D character rigs.
// Every texture is painted at boot on a canvas (no network, no external files):
// woven tabard, engraved shields, molten iron, constellation silk and etched plate.
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texFrom(c, { repeat = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.needsUpdate = true;
  return t;
}
const cache = new Map();
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

function weave(ctx, W, H, seed, alpha = 0.07, count = 1400) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * W, y = r() * H, len = 4 + r() * 26;
    ctx.strokeStyle = r() > 0.5 ? `rgba(255,224,196,${alpha * r()})` : `rgba(8,3,6,${alpha * 1.2 * r()})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (i % 2 === 0) { ctx.moveTo(x, y); ctx.lineTo(x, y + len); } else { ctx.moveTo(x, y); ctx.lineTo(x + len, y); }
    ctx.stroke();
  }
}
function rivet(ctx, x, y, r, hi = 'rgba(255,232,176,0.75)', lo = 'rgba(20,12,8,0.8)') {
  ctx.fillStyle = lo; ctx.beginPath(); ctx.arc(x + 0.8, y + 1.0, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = hi; ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0, Math.PI * 2); ctx.fill();
}

// ---------------------------------------------------------------- woven tabard
export function tabardTexture() {
  return cached('tabard', () => {
    const W = 384, H = 768, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const r = rng(0x7ab4d);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#8f1a28'); g.addColorStop(0.42, '#6d111d'); g.addColorStop(0.8, '#4a0b14'); g.addColorStop(1, '#32070e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // darker side folds
    for (const x of [34, W - 34]) {
      const fg = ctx.createLinearGradient(x - 30, 0, x + 30, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.5, 'rgba(10,2,4,0.42)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg; ctx.fillRect(x - 30, 0, 60, H);
    }
    weave(ctx, W, H, 0x3f11, 0.09, 2200);
    // gold borders
    ctx.strokeStyle = '#d9a44d'; ctx.lineWidth = 6; ctx.strokeRect(17, 17, W - 34, H - 34);
    ctx.strokeStyle = 'rgba(255,224,160,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(28, 28, W - 56, H - 56);
    ctx.strokeStyle = 'rgba(120,74,24,0.8)'; ctx.lineWidth = 1.5; ctx.strokeRect(38, 38, W - 76, H - 76);
    // gold side rune columns
    for (const x of [68, W - 68]) {
      ctx.strokeStyle = 'rgba(224,170,90,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, 76); ctx.lineTo(x, H - 96); ctx.stroke();
      for (let y = 120; y < H - 120; y += 76) {
        ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x + 11, y); ctx.lineTo(x, y + 14); ctx.lineTo(x - 11, y); ctx.closePath(); ctx.stroke();
      }
    }
    // central ember sun sigil
    const cx = W / 2, cy = 290;
    ctx.save(); ctx.translate(cx, cy);
    ctx.shadowColor = 'rgba(255,150,64,0.9)'; ctx.shadowBlur = 26;
    ctx.fillStyle = 'rgba(255,140,52,0.35)'; ctx.beginPath(); ctx.arc(0, 0, 94, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    // radiating flame petals
    for (let i = 0; i < 8; i++) {
      ctx.save(); ctx.rotate(i * Math.PI / 4);
      const pg = ctx.createLinearGradient(0, -78, 0, -118);
      pg.addColorStop(0, '#ffe2a8'); pg.addColorStop(1, 'rgba(255,138,60,0)');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.moveTo(0, -76); ctx.quadraticCurveTo(15, -96, 0, -122); ctx.quadraticCurveTo(-15, -96, 0, -76); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = '#e1b25a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, 92, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffe4ae'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 78, 0, Math.PI * 2); ctx.stroke();
    // inner flame-diamond
    const dg = ctx.createLinearGradient(0, -58, 0, 62);
    dg.addColorStop(0, '#fff2cf'); dg.addColorStop(0.45, '#ffb45c'); dg.addColorStop(1, '#e2551c');
    ctx.fillStyle = dg; ctx.beginPath(); ctx.moveTo(0, -62); ctx.lineTo(34, -6); ctx.lineTo(0, 58); ctx.lineTo(-34, -6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a2c0e'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(13, -8); ctx.lineTo(0, 22); ctx.lineTo(-13, -8); ctx.closePath(); ctx.fill();
    ctx.restore();
    // lower sigil chain
    for (let i = 0; i < 4; i++) {
      const y = 466 + i * 62;
      ctx.strokeStyle = 'rgba(240,196,116,0.9)'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.beginPath();
      if (i % 2 === 0) { ctx.moveTo(cx, y - 20); ctx.lineTo(cx + 20, y); ctx.lineTo(cx, y + 20); ctx.lineTo(cx - 20, y); ctx.closePath(); }
      else { ctx.moveTo(cx - 22, y); ctx.lineTo(cx + 22, y); ctx.moveTo(cx, y - 22); ctx.lineTo(cx, y + 22); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, y, 13, 0, Math.PI * 2); }
      ctx.stroke();
    }
    // bottom hem
    ctx.fillStyle = 'rgba(217,164,77,0.9)'; ctx.fillRect(30, H - 64, W - 60, 8);
    ctx.fillStyle = 'rgba(255,224,160,0.55)'; ctx.fillRect(30, H - 50, W - 60, 2);
    const em = ctx.createLinearGradient(0, H - 120, 0, H);
    em.addColorStop(0, 'rgba(255,120,40,0)'); em.addColorStop(1, 'rgba(255,120,40,0.55)');
    ctx.fillStyle = em; ctx.fillRect(0, H - 120, W, 120);
    // edge vignette
    const vg = ctx.createLinearGradient(0, 0, W, 0);
    vg.addColorStop(0, 'rgba(10,2,5,0.55)'); vg.addColorStop(0.12, 'rgba(10,2,5,0)'); vg.addColorStop(0.88, 'rgba(10,2,5,0)'); vg.addColorStop(1, 'rgba(10,2,5,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    void r;
    return texFrom(c);
  });
}

// ---------------------------------------------------------------- etched plate metal
export function plateTexture(variant = 'steel') {
  return cached('plate-' + variant, () => {
    const W = 512, H = 512, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const r = rng(variant === 'teal' ? 0x7ea1 : 0x51ee1);
    const teal = variant === 'teal';
    const g = ctx.createLinearGradient(0, 0, W, H);
    if (teal) { g.addColorStop(0, '#2a525e'); g.addColorStop(0.5, '#1c3d48'); g.addColorStop(1, '#102832'); }
    else { g.addColorStop(0, '#4d5b7c'); g.addColorStop(0.5, '#394664'); g.addColorStop(1, '#232d46'); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // brushed metal noise
    for (let i = 0; i < 900; i++) {
      const x = r() * W, y = r() * H, len = 8 + r() * 40;
      ctx.strokeStyle = r() > 0.5 ? `rgba(210,226,255,${0.035 * r()})` : `rgba(4,6,12,${0.08 * r()})`;
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + (r() - 0.5) * 3); ctx.stroke();
    }
    // engraved filigree scrolls, mirrored
    const ink = teal ? 'rgba(226,180,96,0.55)' : 'rgba(222,180,104,0.5)';
    const hi = teal ? 'rgba(255,232,178,0.32)' : 'rgba(255,232,178,0.28)';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const scroll = (x, y, s, flip) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(flip ? -s : s, s);
      ctx.strokeStyle = ink; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(26, -18, 52, -2, 44, 20); ctx.bezierCurveTo(36, 42, 8, 34, 14, 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(44, 20); ctx.bezierCurveTo(70, 24, 84, 46, 68, 58); ctx.bezierCurveTo(54, 68, 40, 52, 52, 42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-22, 12, -34, 36, -18, 48); ctx.stroke();
      ctx.strokeStyle = hi; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(2, -3); ctx.bezierCurveTo(26, -20, 52, -5, 44, 17); ctx.stroke();
      ctx.restore();
    };
    scroll(128, 120, 1, false); scroll(256, 70, 1.2, false); scroll(384, 120, 1, true);
    scroll(90, 330, 0.9, false); scroll(422, 330, 0.9, true);
    // mirrored central knot
    ctx.strokeStyle = ink; ctx.lineWidth = 3.4;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(256, 282); ctx.bezierCurveTo(256 + s * 42, 238, 256 + s * 86, 260, 256 + s * 72, 302); ctx.bezierCurveTo(256 + s * 60, 338, 256 + s * 20, 330, 256 + s * 30, 300); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(256, 250); ctx.lineTo(278, 284); ctx.lineTo(256, 322); ctx.lineTo(234, 284); ctx.closePath(); ctx.stroke();
    // panel seams & rivets
    ctx.strokeStyle = 'rgba(6,9,16,0.55)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 190); ctx.lineTo(W, 190); ctx.moveTo(0, 420); ctx.lineTo(W, 420); ctx.stroke();
    ctx.strokeStyle = teal ? 'rgba(210,170,96,0.55)' : 'rgba(180,190,215,0.35)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 194); ctx.lineTo(W, 194); ctx.moveTo(0, 424); ctx.lineTo(W, 424); ctx.stroke();
    for (let x = 32; x < W; x += 64) { rivet(ctx, x, 196, 4.2, teal ? 'rgba(255,232,178,0.8)' : 'rgba(220,230,255,0.7)'); }
    for (let x = 32; x < W; x += 64) { rivet(ctx, x, 16, 3.8); rivet(ctx, x, W - 16, 3.8); }
    // soot / wear
    for (let i = 0; i < 26; i++) {
      const x = r() * W, y = r() * H, rad = 20 + r() * 70;
      const sg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      sg.addColorStop(0, r() > 0.5 ? 'rgba(6,8,14,0.16)' : 'rgba(255,230,200,0.05)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    return texFrom(c, { repeat: true });
  });
}

// ---------------------------------------------------------------- tower shield faces
export function shieldTexture(kind = 'warden') {
  return cached('shield-' + kind, () => {
    const W = 384, H = 640, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const r = rng(kind === 'warden' ? 0x5a1e1d : 0x70a9d);
    const warden = kind === 'warden';
    // rim
    const rimG = ctx.createLinearGradient(0, 0, W, H);
    rimG.addColorStop(0, warden ? '#c3984a' : '#a3824a'); rimG.addColorStop(0.45, '#6e4a22'); rimG.addColorStop(0.7, '#e0b568'); rimG.addColorStop(1, '#54361a');
    ctx.fillStyle = rimG; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(20,12,8,0.5)'; ctx.fillRect(10, 10, W - 20, H - 20);
    // field
    const fg = ctx.createRadialGradient(W / 2, H * 0.46, 20, W / 2, H * 0.5, H * 0.68);
    if (warden) { fg.addColorStop(0, '#1c5a62'); fg.addColorStop(0.45, '#0f3841'); fg.addColorStop(1, '#061a20'); }
    else { fg.addColorStop(0, '#2b5a6e'); fg.addColorStop(0.5, '#173a4c'); fg.addColorStop(1, '#091c28'); }
    ctx.fillStyle = fg; ctx.fillRect(20, 20, W - 40, H - 40);
    // subtle vertical brushed steel
    for (let i = 0; i < 240; i++) { ctx.strokeStyle = `rgba(${r() > 0.5 ? '180,220,240' : '0,8,12'},${0.03 + r() * 0.05})`; ctx.lineWidth = 1; const x = 22 + r() * (W - 44); ctx.beginPath(); ctx.moveTo(x, 22); ctx.lineTo(x + (r() - 0.5) * 6, H - 22); ctx.stroke(); }
    // inner gold border + rivets
    ctx.strokeStyle = '#d2a955'; ctx.lineWidth = 5; ctx.strokeRect(34, 34, W - 68, H - 68);
    ctx.strokeStyle = 'rgba(255,228,166,0.55)'; ctx.lineWidth = 1.6; ctx.strokeRect(46, 46, W - 92, H - 92);
    for (let y = 62; y < H - 40; y += 64) { rivet(ctx, 24, y, 5.2); rivet(ctx, W - 24, y, 5.2); }
    for (let x = 62; x < W - 40; x += 64) { rivet(ctx, x, 24, 5.2); rivet(ctx, x, H - 24, 5.2); }
    // filigree quarter scrolls
    ctx.lineCap = 'round';
    const scroll = (cx, cy, sx, sy) => {
      ctx.save(); ctx.translate(cx, cy); ctx.scale(sx, sy);
      ctx.strokeStyle = warden ? 'rgba(214,172,92,0.8)' : 'rgba(200,164,96,0.7)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(34, -16, 62, 8, 50, 34); ctx.bezierCurveTo(40, 56, 10, 46, 18, 24); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-10, 44, 16, 80, 46, 66); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(50, 34); ctx.bezierCurveTo(74, 48, 76, 84, 50, 92); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,232,180,0.35)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(3, -3); ctx.bezierCurveTo(34, -19, 60, 4, 48, 30); ctx.stroke();
      ctx.restore();
    };
    scroll(104, 150, 1, 1); scroll(W - 104, 150, -1, 1); scroll(104, H - 180, 1, -1); scroll(W - 104, H - 180, -1, -1);
    // central emblem
    const cx = W / 2, cy = H * 0.47;
    ctx.save(); ctx.translate(cx, cy);
    if (warden) {
      // glow halo
      const gg = ctx.createRadialGradient(0, 0, 4, 0, 0, 150);
      gg.addColorStop(0, 'rgba(120,245,255,0.65)'); gg.addColorStop(0.45, 'rgba(60,200,230,0.25)'); gg.addColorStop(1, 'rgba(20,120,150,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, 150, 0, Math.PI * 2); ctx.fill();
      // ornate gold setting
      ctx.strokeStyle = '#e0b05a'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(0, -140); ctx.lineTo(92, 0); ctx.lineTo(0, 140); ctx.lineTo(-92, 0); ctx.closePath(); ctx.stroke();
      ctx.strokeStyle = '#6e4a22'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -126); ctx.lineTo(82, 0); ctx.lineTo(0, 126); ctx.lineTo(-82, 0); ctx.closePath(); ctx.stroke();
      // gem facets
      const facets = [
        ['#e8ffff', [[0, -104], [38, -28], [0, 0]]], ['#a5f6ff', [[0, -104], [-38, -28], [0, 0]]],
        ['#63dbe8', [[38, -28], [56, 0], [0, 0]]], ['#3fb9cd', [[-38, -28], [-56, 0], [0, 0]]],
        ['#bdf9ff', [[56, 0], [36, 52], [0, 0]]], ['#2d9fb8', [[-56, 0], [-36, 52], [0, 0]]],
        ['#7be6f0', [[36, 52], [0, 104], [0, 0]]], ['#1d7b98', [[-36, 52], [0, 104], [0, 0]]],
      ];
      for (const [col, pts] of facets) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < 3; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill(); }
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -100); ctx.lineTo(33, -27); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(0, -88); ctx.lineTo(16, -34); ctx.lineTo(0, -14); ctx.lineTo(-16, -34); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      // setting prongs
      for (const [px, py] of [[0, -140], [92, 0], [0, 140], [-92, 0]]) rivet(ctx, px, py, 7.5, '#ffe4ae', '#5a3a1a');
      // small gems above / below
      ctx.fillStyle = '#9ff4ff'; ctx.beginPath(); ctx.moveTo(0, -196); ctx.lineTo(16, -172); ctx.lineTo(0, -148); ctx.lineTo(-16, -172); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#63dbe8'; ctx.beginPath(); ctx.moveTo(0, 168); ctx.lineTo(14, 188); ctx.lineTo(0, 208); ctx.lineTo(-14, 188); ctx.closePath(); ctx.fill();
    } else {
      // Vowguard crest: gold wings around a watchful teal eye
      ctx.strokeStyle = '#d8ad5c'; ctx.lineWidth = 8; ctx.lineJoin = 'round';
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(s * 20, 10); ctx.bezierCurveTo(s * 70, -38, s * 128, -36, s * 150, -6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s * 26, 34); ctx.bezierCurveTo(s * 78, 4, s * 122, 12, s * 138, 36); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s * 26, 58); ctx.bezierCurveTo(s * 62, 42, s * 96, 46, s * 112, 62); ctx.lineWidth = 5; ctx.stroke(); ctx.lineWidth = 8;
      }
      // eye
      const gg = ctx.createRadialGradient(0, 30, 4, 0, 30, 120);
      gg.addColorStop(0, 'rgba(110,240,225,0.6)'); gg.addColorStop(0.5, 'rgba(50,180,190,0.2)'); gg.addColorStop(1, 'rgba(10,60,80,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 30, 120, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#081820'; ctx.beginPath(); ctx.moveTo(-112, 30); ctx.quadraticCurveTo(0, -58, 112, 30); ctx.quadraticCurveTo(0, 118, -112, 30); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e0b05a'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-112, 30); ctx.quadraticCurveTo(0, -58, 112, 30); ctx.quadraticCurveTo(0, 118, -112, 30); ctx.closePath(); ctx.stroke();
      const ig = ctx.createRadialGradient(0, 30, 2, 0, 30, 48);
      ig.addColorStop(0, '#f2ffff'); ig.addColorStop(0.4, '#6fe8e2'); ig.addColorStop(1, '#146a7c');
      ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(0, 30, 44, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#06141c'; ctx.beginPath(); ctx.ellipse(0, 30, 14, 34, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-12, 14, 7, 0, Math.PI * 2); ctx.fill();
      // chevrons below
      ctx.strokeStyle = 'rgba(224,176,90,0.85)'; ctx.lineWidth = 8; ctx.lineJoin = 'round';
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-42, 198 + i * 26); ctx.lineTo(0, 172 + i * 26); ctx.lineTo(42, 198 + i * 26); ctx.stroke(); }
      // top shield mark
      ctx.fillStyle = 'rgba(224,176,90,0.9)'; ctx.beginPath(); ctx.moveTo(0, -232); ctx.lineTo(24, -196); ctx.lineTo(0, -160); ctx.lineTo(-24, -196); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // wear & scratches
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = `rgba(220,235,245,${0.08 + r() * 0.12})`; ctx.lineWidth = 1 + r() * 1.5;
      const x = 30 + r() * (W - 60), y = 30 + r() * (H - 60), a = r() * Math.PI, l = 10 + r() * 40;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    const vg = ctx.createLinearGradient(0, 0, W, H);
    vg.addColorStop(0, 'rgba(255,235,200,0.12)'); vg.addColorStop(0.3, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    return texFrom(c);
  });
}

// ---------------------------------------------------------------- molten iron (Regent)
export function moltenTexture() {
  return cached('molten', () => {
    const S = 512, c = makeCanvas(S, S), ctx = c.getContext('2d');
    const r = rng(0x6d011);
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#1d1114'); g.addColorStop(0.5, '#130b0e'); g.addColorStop(1, '#1e1211');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    // mottled charred plate
    for (let i = 0; i < 160; i++) {
      const x = r() * S, y = r() * S, rad = 10 + r() * 60;
      const sg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      sg.addColorStop(0, r() > 0.55 ? 'rgba(70,40,32,0.22)' : 'rgba(2,2,4,0.3)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // plate seams
    ctx.strokeStyle = 'rgba(4,3,5,0.8)'; ctx.lineWidth = 5;
    for (const y of [128, 300, 440]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y + (r() - 0.5) * 16); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,150,80,0.14)'; ctx.lineWidth = 1.5;
    for (const y of [132, 304, 444]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
    for (let i = 0; i < 9; i++) rivet(ctx, 30 + i * 56, 120, 4, 'rgba(120,90,80,0.7)', 'rgba(0,0,0,0.85)');
    // lava cracks
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const cracks = [];
    for (let i = 0; i < 15; i++) {
      let x = r() * S, y = r() * S, a = r() * Math.PI * 2;
      const pts = [[x, y]];
      const n = 5 + Math.floor(r() * 7);
      for (let k = 0; k < n; k++) {
        a += (r() - 0.5) * 1.5;
        const l = 16 + r() * 42;
        x += Math.cos(a) * l; y += Math.sin(a) * l;
        pts.push([x, y]);
        if (r() < 0.35) {
          const ba = a + (r() > 0.5 ? 1 : -1) * (0.6 + r() * 0.7), bl = 12 + r() * 34;
          cracks.push([[x, y], [x + Math.cos(ba) * bl, y + Math.sin(ba) * bl], [x + Math.cos(ba) * bl * 1.2 + (r() - 0.5) * 16, y + Math.sin(ba) * bl * 1.2 + (r() - 0.5) * 16]]);
        }
      }
      cracks.push(pts);
    }
    const strokeAll = (width, color, blur) => {
      ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.shadowColor = blur ? '#ff6a1e' : 'transparent'; ctx.shadowBlur = blur;
      for (const pts of cracks) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke(); }
      ctx.shadowBlur = 0;
    };
    strokeAll(15, 'rgba(255,90,20,0.22)', 28);
    strokeAll(6.5, 'rgba(255,120,34,0.85)', 12);
    strokeAll(2.6, '#ffd27a', 0);
    strokeAll(1.1, '#fff6de', 0);
    // ember flecks
    for (let i = 0; i < 60; i++) {
      const x = r() * S, y = r() * S, rad = 1 + r() * 2.4;
      ctx.fillStyle = r() > 0.4 ? 'rgba(255,180,90,0.85)' : 'rgba(255,240,200,0.9)';
      ctx.shadowColor = '#ff7a2a'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;
    return texFrom(c, { repeat: true });
  });
}

// ---------------------------------------------------------------- constellation silk (Chorister)
export function constellationTexture() {
  return cached('constellation', () => {
    const S = 512, c = makeCanvas(S, S), ctx = c.getContext('2d');
    const r = rng(0xc0a57);
    // deep midnight silk
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#1b2350'); g.addColorStop(0.4, '#141b40'); g.addColorStop(0.75, '#0e1433'); g.addColorStop(1, '#080c24');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    // soft violet nebula washes
    for (let i = 0; i < 9; i++) {
      const x = r() * S, y = r() * S, rad = 60 + r() * 110;
      const ng = ctx.createRadialGradient(x, y, 0, x, y, rad);
      ng.addColorStop(0, i % 3 === 0 ? 'rgba(126,86,220,0.26)' : (i % 3 === 1 ? 'rgba(56,120,210,0.22)' : 'rgba(200,150,255,0.14)'));
      ng.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ng; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // soft silk folds with faint moonlit ridges
    for (let i = 0; i < 14; i++) {
      const x = r() * S, w = 24 + r() * 56;
      const fg = ctx.createLinearGradient(x - w, 0, x + w, 0);
      fg.addColorStop(0, 'rgba(190,200,255,0)'); fg.addColorStop(0.5, r() > 0.5 ? 'rgba(190,205,255,0.12)' : 'rgba(2,4,16,0.28)'); fg.addColorStop(1, 'rgba(190,200,255,0)');
      ctx.fillStyle = fg; ctx.fillRect(x - w, 0, w * 2, S);
    }
    // constellations: bright star chains with fine link lines
    ctx.lineCap = 'round';
    for (let cIdx = 0; cIdx < 9; cIdx++) {
      const ox = 46 + r() * (S - 92), oy = 46 + r() * (S - 92);
      const pts = [[ox, oy]]; const n = 4 + Math.floor(r() * 4);
      const spread = cIdx < 3 ? 105 : 74;
      for (let i = 1; i < n; i++) pts.push([ox + (r() - 0.5) * spread * 2, oy + (r() - 0.5) * spread * 1.5]);
      ctx.strokeStyle = 'rgba(196,214,255,0.62)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
      for (const [x, y] of pts) {
        const sr = 2.6 + r() * 3.2;
        const sg = ctx.createRadialGradient(x, y, 0, x, y, sr * 4.5);
        sg.addColorStop(0, 'rgba(255,250,230,0.95)'); sg.addColorStop(0.35, 'rgba(255,225,160,0.55)'); sg.addColorStop(1, 'rgba(255,220,140,0)');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(x, y, sr * 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, sr, 0, Math.PI * 2); ctx.fill();
        if (r() < 0.45) {
          ctx.strokeStyle = 'rgba(255,244,214,0.85)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(x - sr * 3.2, y); ctx.lineTo(x + sr * 3.2, y); ctx.moveTo(x, y - sr * 3.2); ctx.lineTo(x, y + sr * 3.2); ctx.stroke();
        }
      }
    }
    // crescent moons and dense starfield
    for (let i = 0; i < 6; i++) {
      const x = 34 + r() * (S - 68), y = 34 + r() * (S - 68), rad = 10 + r() * 12;
      ctx.save(); ctx.translate(x, y); ctx.rotate(r() * Math.PI);
      ctx.strokeStyle = 'rgba(255,236,186,0.9)'; ctx.lineWidth = 3;
      ctx.shadowColor = '#ffd98a'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(0, 0, rad, 0.4, Math.PI * 1.6); ctx.stroke();
      ctx.restore();
    }
    ctx.shadowBlur = 0;
    for (let i = 0; i < 340; i++) {
      const x = r() * S, y = r() * S, rad = 0.5 + r() * 1.5;
      ctx.fillStyle = `rgba(${r() > 0.75 ? '255,238,196' : '224,234,255'},${0.35 + r() * 0.6})`;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
    // hem band: gold rune border top and bottom
    ctx.fillStyle = 'rgba(214,176,96,0.85)'; ctx.fillRect(0, 14, S, 5); ctx.fillRect(0, S - 19, S, 5);
    ctx.fillStyle = 'rgba(255,230,170,0.5)'; ctx.fillRect(0, 23, S, 1.5); ctx.fillRect(0, S - 28, S, 1.5);
    // gentle vignette
    const vg = ctx.createLinearGradient(0, 0, 0, S);
    vg.addColorStop(0, 'rgba(120,140,220,0.08)'); vg.addColorStop(0.7, 'rgba(6,8,26,0.08)'); vg.addColorStop(1, 'rgba(2,3,14,0.42)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S);
    return texFrom(c, { repeat: true });
  });
}
