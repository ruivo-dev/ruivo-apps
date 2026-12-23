// Hina, the keeper — frame generator. Every frame is a full pose composed on
// a Pen: ponytail, haori, hakama, boots, face, hair and weapon. Idle has a
// breath and a blink, run has a six-frame stride, each attack has
// anticipation -> contact -> follow-through.

import { PAL, TAU } from './core.js';
import { Pen } from './art.js';

const INK = PAL.ink0;
const W = 112;
const H = 112;
const CX = 58;
const GY = 109;

const PALETTES = {
  sakura: {
    hair: [PAL.paper, PAL.steel4, PAL.steel3, PAL.steel2, PAL.steel1],
    coat: [PAL.verm4, PAL.verm3, PAL.verm2, PAL.verm1, PAL.verm0],
    trim: [PAL.paper, PAL.steel4],
    hakama: [PAL.steel0, PAL.night3, PAL.night2, PAL.night1],
    ribbon: [PAL.verm4, PAL.verm3, PAL.verm2],
    boot: [PAL.paper, PAL.steel3, PAL.steel1],
    skin: [PAL.skin2, PAL.skin1, PAL.skin0],
    eye: [PAL.ink1, PAL.verm3, PAL.amber3],
    blade: [PAL.steel4, PAL.steel3, PAL.steel2],
    gold: [PAL.amber4, PAL.amber3, PAL.amber2],
    weapon: 'katana',
    mask: false,
  },
  ink: {
    hair: [PAL.paper, PAL.steel4, PAL.steel3, PAL.steel2, PAL.steel1],
    coat: [PAL.steel1, PAL.steel0, PAL.night3, PAL.night2, PAL.ink1],
    trim: [PAL.fox4, PAL.fox3],
    hakama: [PAL.night3, PAL.night2, PAL.night1, PAL.ink1],
    ribbon: [PAL.fox4, PAL.fox3, PAL.fox2],
    boot: [PAL.steel4, PAL.steel2, PAL.steel1],
    skin: [PAL.skin2, PAL.skin1, PAL.skin0],
    eye: [PAL.ink1, PAL.fox3, PAL.fox4],
    blade: [PAL.fox4, PAL.fox3, PAL.fox2, PAL.steel2, PAL.ink1],
    gold: [PAL.fox4, PAL.fox3, PAL.fox2],
    weapon: 'chain',
    mask: false,
  },
  thief: {
    hair: [PAL.steel2, PAL.steel1, PAL.steel0, PAL.night3, PAL.ink1],
    coat: [PAL.steel1, PAL.steel0, PAL.night3, PAL.night2, PAL.ink1],
    trim: [PAL.steel3, PAL.steel2],
    hakama: [PAL.night2, PAL.night1, PAL.ink1, PAL.ink0],
    ribbon: [PAL.petal2, PAL.petal1, PAL.petal0],
    boot: [PAL.steel3, PAL.steel1, PAL.steel0],
    skin: [PAL.steel3, PAL.steel2, PAL.steel1],
    eye: [PAL.ink1, PAL.petal2, PAL.paper],
    blade: [PAL.steel4, PAL.steel3, PAL.steel1],
    gold: [PAL.steel3, PAL.steel2, PAL.steel1],
    weapon: 'katana',
    mask: true,
  },
};

const DEFAULT = {
  bob: 0, lean: 0, crouch: 0,
  front: 3, frontLift: 0, back: -3, backLift: 0,
  handX: 20, handY: -44, sa: 0.95, len: 36,
  tail: 'idle', sway: 0, wind: 0,
  eye: 'open', mouth: 'neutral', ribbon: 0,
  offX: -4, offY: 10, backSwing: 0, curl: 12, bladeBend: 0,
};

// ---------------------------------------------------------------------------
// Pose table: letters are frames in the order the renderer plays them.
// ---------------------------------------------------------------------------

function defineAnim(anim) {
  return Object.fromEntries(Object.entries(anim).map(([k, arr]) => [k, arr.map((f) => ({ ...DEFAULT, ...f }))]));
}

function hinaAnims() {
  // Idle: six-frame breath loop with a blink on the fourth beat.
  const idle = [
    { bob: 0, handY: -44, sa: 0.95, sway: 0 },
    { bob: 1, handY: -43, sa: 0.98, sway: 1.5, ribbon: 1, offY: 11 },
    { bob: 0, handY: -44, sa: 0.94, sway: 2, ribbon: 0, tail: 'idle' },
    { bob: 0, handY: -44, sa: 0.95, sway: 0.5, eye: 'closed' },
    { bob: -1, handY: -45, sa: 0.92, sway: -1.5, ribbon: -1, offY: 9 },
    { bob: 0, handY: -44, sa: 0.94, sway: -0.5, ribbon: 0 },
  ];
  // Run: six frames from one stride phase.
  const run = [];
  for (let i = 0; i < 6; i++) {
    const p = (i / 6) * TAU;
    const s = Math.sin(p), c = Math.cos(p);
    run.push({
      bob: -1 - Math.round(Math.abs(Math.sin(p * 2)) * 1),
      lean: 3, front: 3 + Math.round(c * 8), frontLift: Math.round(Math.max(0, s) * 5),
      back: -3 - Math.round(c * 8), backLift: Math.round(Math.max(0, -s) * 5),
      handX: 13 + Math.round(c * 2), handY: -45 + Math.round(s * 2), sa: 1.05 + s * 0.14, len: 34,
      tail: 'back', sway: -s * 2.5, wind: 1, ribbon: s * 2, backSwing: -5,
      eye: 'open', mouth: 'neutral', offX: -5 - Math.round(c * 2), offY: 9,
    });
  }
  // Light 1: chamber back -> diagonal cut across the front -> low follow.
  const atk1 = [
    { lean: -2, crouch: 1, front: -1, back: -4, handX: 4, handY: -56, sa: -2.25, len: 38, tail: 'back', wind: 1, sway: 0, eye: 'fierce', mouth: 'grit', ribbon: 2, offX: 2, offY: -2, backSwing: -4 },
    { lean: 4, front: 9, back: -6, handX: 22, handY: -48, sa: 0.28, len: 40, tail: 'back', wind: 1.4, sway: 2, eye: 'fierce', mouth: 'grit', ribbon: 1 },
    { lean: 3, crouch: 1, front: 7, back: -5, handX: 16, handY: -34, sa: 1.0, len: 39, tail: 'back', wind: 1, sway: 3, eye: 'open', mouth: 'neutral' },
  ];
  // Light 2: low gather -> rising cut.
  const atk2 = [
    { lean: -1, crouch: 2, front: 2, back: -4, handX: 12, handY: -30, sa: 1.25, len: 37, tail: 'back', wind: 1, sway: 0, eye: 'fierce', mouth: 'grit', ribbon: 1 },
    { lean: 4, front: 8, back: -6, handX: 21, handY: -52, sa: -0.48, len: 40, tail: 'back', wind: 1.4, sway: -1, eye: 'fierce', mouth: 'grit' },
    { lean: 3, front: 6, back: -5, handX: 20, handY: -64, sa: -1.2, len: 39, tail: 'back', wind: 1, sway: 2, eye: 'open', mouth: 'neutral' },
  ];
  // Light 3: full-body finisher, blade far behind -> wide sweep -> settle.
  const atk3 = [
    { lean: -4, crouch: 2, front: -2, back: -5, handX: -4, handY: -44, sa: 2.65, len: 40, tail: 'back', wind: 1.2, sway: -2, eye: 'fierce', mouth: 'grit', ribbon: 2, backSwing: -5 },
    { lean: 6, front: 11, back: -8, handX: 24, handY: -50, sa: 0.1, len: 44, tail: 'whip', wind: 1.8, sway: 0, eye: 'fierce', mouth: 'open', ribbon: 0 },
    { lean: 4, crouch: 1, front: 8, back: -6, handX: 17, handY: -36, sa: 0.85, len: 42, tail: 'back', wind: 1, sway: 3, eye: 'open', mouth: 'neutral' },
  ];
  // Heavy: overhead slam.
  const heavy = [
    { lean: -1, crouch: -1, front: 2, back: -4, handX: 6, handY: -72, sa: -1.25, len: 40, tail: 'back', wind: 1.2, sway: -1, eye: 'fierce', mouth: 'grit', ribbon: 3, offX: 2, offY: -8 },
    { lean: 5, crouch: 2, front: 8, back: -6, handX: 20, handY: -30, sa: 1.05, len: 41, tail: 'whip', wind: 1.6, eye: 'fierce', mouth: 'open' },
    { lean: 4, crouch: 3, front: 7, back: -5, handX: 18, handY: -26, sa: 1.2, len: 40, tail: 'idle', sway: 1, eye: 'open', mouth: 'neutral' },
  ];
  // Cleave: coiled spin into a full crescent.
  const cleave = [
    { lean: -4, crouch: 2, front: -1, back: -5, handX: -12, handY: -46, sa: 2.95, len: 40, tail: 'back', wind: 1.4, sway: -2, eye: 'fierce', mouth: 'grit', ribbon: 3 },
    { lean: 3, front: 10, back: -9, handX: 22, handY: -54, sa: -0.15, len: 42, tail: 'whip', wind: 2.0, eye: 'fierce', mouth: 'open', ribbon: 0 },
    { lean: 2, crouch: 1, front: 7, back: -6, handX: 8, handY: -38, sa: 0.75, len: 41, tail: 'back', wind: 1, sway: 2, eye: 'open', mouth: 'neutral' },
  ];
  const dashatk = [
    { lean: 6, front: 9, back: -7, handX: 21, handY: -48, sa: 0.12, len: 42, tail: 'whip', wind: 1.6, sway: 1, eye: 'fierce', mouth: 'grit' },
    { lean: 4, crouch: 1, front: 7, back: -5, handX: 23, handY: -46, sa: 0.35, len: 42, tail: 'back', wind: 1.2, sway: 2, eye: 'fierce', mouth: 'grit' },
  ];
  const cast = [
    { lean: 0, handX: 14, handY: -60, sa: -1.5, len: 38, tail: 'back', wind: 1.1, sway: -1, eye: 'fierce', mouth: 'grit', ribbon: 2 },
    { lean: 2, handX: 18, handY: -56, sa: -0.95, len: 39, tail: 'back', wind: 1.4, sway: 2, eye: 'fierce', mouth: 'open', ribbon: -1 },
  ];
  const parry = [
    { lean: -1, crouch: 1, front: 2, back: -4, handX: 14, handY: -50, sa: -1.35, len: 34, tail: 'back', wind: 0.9, sway: 0, eye: 'fierce', mouth: 'neutral' },
    { lean: -3, front: 0, back: -5, handX: 20, handY: -55, sa: -1.05, len: 34, tail: 'back', wind: 1.2, sway: -2, eye: 'fierce', mouth: 'open' },
  ];
  const flip = [
    { bob: -2, crouch: 2, lean: 1, front: 1, back: -2, frontLift: 2, backLift: 1, handX: 8, handY: -46, sa: -0.3, len: 36, tail: 'whip', wind: 1.8, sway: 1, eye: 'fierce', mouth: 'grit' },
    { bob: -3, crouch: 2, lean: -1, front: 3, back: -1, frontLift: 1, backLift: 3, handX: 4, handY: -48, sa: -0.9, len: 36, tail: 'whip', wind: 1.8, sway: -2, eye: 'fierce', mouth: 'grit' },
  ];
  const hurt = [
    { lean: -4, bob: 1, crouch: 1, front: -1, back: -5, handX: 8, handY: -36, sa: 1.15, len: 36, tail: 'idle', sway: 1, eye: 'closed', mouth: 'grit', ribbon: -1 },
  ];
  return defineAnim({ idle, run, atk1, atk2, atk3, heavy, cleave, dashatk, cast, parry, flip, hurt });
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

function cubic(p0, p1, p2, p3, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

function drawTaperCurve(p, pts, w0, w1, col) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const wa = w0 + (w1 - w0) * (i / (pts.length - 1));
    const wb = w0 + (w1 - w0) * ((i + 1) / (pts.length - 1));
    p.taper(a[0], a[1], b[0], b[1], wa, wb, col);
  }
}

function drawHairBack(p, C, headX, headY) {
  const H0 = C.hair;
  // Back volume of the hair sits behind the head.
  p.ellipse(headX - 1.5, headY - 4, 13.5, 12, H0[3]);
  p.ellipse(headX - 1, headY - 6, 12.5, 9.5, H0[2]);
  // Little ahoge.
  p.taper(headX - 1, headY - 14, headX + 4, headY - 20, 3.2, 1, H0[1]);
  p.taper(headX + 3, headY - 19, headX + 8, headY - 17, 1.6, 0.8, H0[0]);
}

function drawHairFront(p, C, headX, headY, pose) {
  const H0 = C.hair;
  // Crown: top of the head only, stopping above the eyes.
  p.ellipse(headX - 1, headY - 9.5, 12.2, 7.4, H0[2]);
  p.ellipse(headX - 3, headY - 11.5, 9, 4.6, H0[1]);
  p.poly([[headX - 9, headY - 11], [headX - 4, headY - 14], [headX + 3, headY - 14], [headX - 1, headY - 10], [headX - 6, headY - 8]], H0[0]);
  // Fringe: pointed locks across the brow, tips stay above the eyes.
  p.poly([
    [headX - 12, headY - 5], [headX - 11, headY - 10], [headX - 6, headY - 13], [headX + 1, headY - 14],
    [headX + 8, headY - 12], [headX + 12, headY - 8], [headX + 12.5, headY - 4.2],
    [headX + 10.4, headY - 6.4], [headX + 9.2, headY - 4.4],
    [headX + 7.4, headY - 7.2], [headX + 6, headY - 4.6],
    [headX + 4.2, headY - 7.4], [headX + 2.4, headY - 4.4],
    [headX + 0.6, headY - 7.2], [headX - 1.4, headY - 4.5],
    [headX - 3.4, headY - 7.2], [headX - 5.6, headY - 4.4],
    [headX - 7.8, headY - 7], [headX - 9.8, headY - 4.4], [headX - 11.4, headY - 6],
  ], H0[2]);
  // Sheen on the fringe.
  p.poly([[headX - 8.4, headY - 9.6], [headX - 4, headY - 12], [headX + 1.6, headY - 12], [headX - 1.6, headY - 8.8], [headX - 5.4, headY - 7.4]], H0[1]);
  p.poly([[headX + 3.2, headY - 11], [headX + 7.6, headY - 9.6], [headX + 8.8, headY - 6.8], [headX + 5.2, headY - 8.2]], H0[0]);
  // Side locks: in front of the ears, clear of the eyes.
  p.poly([[headX - 12, headY - 5], [headX - 15, headY + 3], [headX - 13, headY + 12], [headX - 10, headY + 6], [headX - 9, headY - 2]], H0[2]);
  p.poly([[headX - 12, headY - 2], [headX - 13, headY + 6], [headX - 11, headY + 8], [headX - 10, headY + 2]], H0[1]);
  p.poly([[headX + 10.4, headY - 4], [headX + 13, headY + 3], [headX + 11.4, headY + 10], [headX + 9.6, headY + 4], [headX + 9.4, headY - 2]], H0[3]);
  // Brows (over the fringe edge)
  const brow = pose.eye === 'fierce' ? H0[4] : H0[3];
  if (pose.eye === 'fierce') {
    p.line(headX + 0.4, headY - 3.8, headX + 3.6, headY - 2.8, 1.5, brow);
    p.line(headX + 5.8, headY - 2.8, headX + 9.4, headY - 3.8, 1.5, brow);
  } else if (pose.eye !== 'closed') {
    p.line(headX + 0.4, headY - 3.8, headX + 3.6, headY - 4.2, 1.3, brow);
    p.line(headX + 5.8, headY - 4.2, headX + 9.2, headY - 3.8, 1.3, brow);
  }
}

function drawFace(p, C, headX, headY, pose) {
  // Neck
  p.rect(headX - 3, headY + 8, 7, 8, C.skin[1]);
  p.rect(headX + 1, headY + 8, 3, 7, C.skin[2]);
  // Head: base circle with jaw taper and warm top-left light.
  p.ellipse(headX, headY + 0.5, 10.2, 10.6, C.skin[1]);
  p.ellipse(headX, headY + 2, 8.4, 7.6, C.skin[1]);
  p.ellipse(headX - 0.4, headY - 0.6, 9.8, 9.2, C.skin[0]);
  p.ellipse(headX + 4, headY + 4, 5, 4.2, C.skin[1]);
  p.rect(headX - 4, headY + 1.4, 2, 1, C.skin[0]);

  if (C.mask) {
    p.ellipse(headX + 2.6, headY + 2.4, 7.2, 8.2, C.skin[0]);
    p.line(headX - 7, headY - 1, headX - 3, headY + 5, 1.2, PAL.ink1);
    p.line(headX - 3, headY + 5, headX + 2, headY + 8, 1.2, PAL.ink1);
    p.line(headX + 4, headY - 5, headX + 6, headY + 2, 1, PAL.ink1);
  }

  // Eyes (3/4 facing right): far eye smaller, near eye larger and bright.
  const ex1 = headX + 1.7, ex2 = headX + 7.0;
  if (pose.eye === 'closed') {
    p.line(ex1 - 2, headY + 0.8, ex1 + 2, headY + 1.8, 1.5, PAL.ink1);
    p.line(ex2 - 2.4, headY + 1.8, ex2 + 2.4, headY + 0.4, 1.5, PAL.ink1);
    p.px(ex2 + 2.7, headY + 0.2, PAL.ink1);
  } else {
    const fierce = pose.eye === 'fierce';
    for (const [ex, wid, hh, top] of [[ex1, 1.9, fierce ? 4.4 : 3.8, headY - (fierce ? 3.0 : 2.6)], [ex2, 2.7, fierce ? 5.0 : 4.4, headY - (fierce ? 3.4 : 3.0)]]) {
      // sclera
      p.ellipse(ex, top + hh / 2, wid + 0.5, hh / 2 + 0.5, PAL.paper);
      // iris
      p.ellipse(ex + 0.25, top + hh / 2 + 0.2, wid - 0.2, hh / 2 - 0.25, C.eye[1]);
      // pupil
      p.ellipse(ex + 0.4, top + hh / 2 + 0.3, 1.15, Math.max(1.2, hh / 2 - 1.25), C.eye[0]);
      // highlight + bottom glow
      p.rect(ex - wid + 0.2, top + 0.7, 1.4, 1.4, PAL.paper);
      p.px(ex + wid * 0.5, top + hh - 1.1, C.eye[2]);
      // upper lash, heavier at the outer corner
      p.line(ex - wid - 0.5, top + 0.3, ex + wid + (fierce ? 0.9 : 0.4), top - (fierce ? 0.8 : 0.1), 1.6, PAL.ink1);
      if (!fierce) p.px(ex + wid + 0.8, top - 0.3, PAL.ink1);
      // lower lid hint
      p.line(ex - wid + 0.4, top + hh + 0.2, ex + wid - 0.6, top + hh + 0.1, 1, C.skin[1]);
    }
  }
  // Nose + mouth
  p.px(headX + 5.2, headY + 4.4, C.skin[1]);
  if (pose.mouth === 'open') {
    p.ellipse(headX + 4.6, headY + 7.4, 1.9, 1.6, PAL.verm1);
    p.rect(headX + 4, headY + 6.5, 2.2, 1, PAL.paper);
  } else if (pose.mouth === 'grit') {
    p.rect(headX + 2.7, headY + 6.8, 4, 1.1, PAL.verm1);
    p.px(headX + 4.1, headY + 7.3, PAL.paper);
  } else {
    p.rect(headX + 3.4, headY + 7, 2.4, 1, C.skin[1]);
  }
}

function drawPonytail(p, C, root, pose) {
  const H0 = C.hair;
  const sway = pose.sway || 0;
  const wind = pose.wind || 0;
  const rb = pose.ribbon || 0;
  let p1, p2, p3;
  if (pose.tail === 'back' || pose.tail === 'whip') {
    const up = pose.tail === 'whip' ? 14 : 4;
    p1 = [root[0] - 13, root[1] - 4 - wind * 2];
    p2 = [root[0] - 30 - wind * 5, root[1] + 2 - up * 0.4 + sway];
    p3 = [root[0] - 44 - wind * 7, root[1] + (pose.tail === 'whip' ? -6 : 10) - up * 0.5 + sway * 1.8 - rb * 1.5];
  } else {
    p1 = [root[0] - 10, root[1] + 2];
    p2 = [root[0] - 17 + sway, root[1] + 16];
    p3 = [root[0] - 14 + sway * 1.8, root[1] + 30 - rb];
  }
  const pts = cubic(root, p1, p2, p3, 10);
  // Deep shadow underside
  const shadow = pts.map(([x, y]) => [x + 1.2, y + 1.4]);
  drawTaperCurve(p, shadow, 12, 2.4, H0[4]);
  drawTaperCurve(p, pts, 10.5, 2, H0[3]);
  const upper = pts.map(([x, y], i) => [x - 1.6, y - 1.8 - (i / 10) * 0.6]);
  drawTaperCurve(p, upper.slice(0, 8), 6.2, 2.2, H0[2]);
  drawTaperCurve(p, upper.slice(0, 5), 3.4, 1.4, H0[1]);
  // parting strand at the root
  p.ellipse(root[0] - 2, root[1] - 1, 5, 4.5, H0[2]);
  p.ellipse(root[0] - 3, root[1] - 2.5, 3, 2.2, H0[1]);
}

function drawRibbon(p, C, headX, headY, pose) {
  const R = C.ribbon;
  const rx = headX - 9, ry = headY - 10;
  // Bow loops
  p.poly([[rx, ry], [rx - 7, ry - 6], [rx - 9, ry - 1], [rx - 2, ry + 2]], R[1]);
  p.poly([[rx, ry], [rx - 6, ry - 5], [rx - 7, ry - 2], [rx - 2, ry]], R[0]);
  p.poly([[rx - 1, ry + 1], [rx - 8, ry + 6 + pose.ribbon], [rx - 10, ry + 12 + pose.ribbon], [rx - 4, ry + 6]], R[2]);
  p.poly([[rx - 1, ry + 1], [rx + 2, ry + 8 + pose.ribbon], [rx + 1, ry + 14 + pose.ribbon], [rx - 2, ry + 7]], R[1]);
  p.ellipse(rx - 1, ry, 2.6, 2.6, R[2]);
  p.px(rx - 1, ry - 1, R[0]);
}

function drawLeg(p, C, cx, hipY, footOffset, lift, far, pose) {
  const hx = cx + (far ? -4 : 3);
  const hy = hipY;
  const fx = cx + footOffset;
  const fy = GY - lift;
  const ankleY = fy - 5;
  const kx = (hx + fx) / 2 + (far ? -1.5 : 1.5);
  const ky = (hy + ankleY) / 2;
  const cols = C.hakama;
  const base = far ? cols[2] : cols[0];
  const shade = far ? cols[3] : cols[1];
  const hi = far ? cols[1] : cols[1];
  // Hakama trouser: wide at hip, tapering to a narrow ankle with a slight bell.
  p.poly([[hx - 7, hy], [hx + 7, hy], [kx + 7, ky], [fx + 5, ankleY - 1], [fx - 5, ankleY - 1], [kx - 6, ky]], base);
  // Back/inner shadow edge
  p.poly([[hx - 2, hy], [hx + 7, hy], [kx + 7, ky], [fx + 5, ankleY], [fx + 1, ankleY], [kx + 2, ky]], shade);
  // Pleat highlight
  p.line(hx - 3, hy + 3, kx - 2, ky + 2, 1.5, hi);
  if (!far) p.line(kx - 2, ky + 2, fx - 2, ankleY - 2, 1.2, cols[1]);
  // Boot: tabi + dark sole + strap
  const bc = C.boot;
  p.poly([[fx - 6, ankleY - 1], [fx + 5, ankleY - 2], [fx + 10, fy - 3], [fx + 10, fy], [fx - 6, fy]], far ? bc[2] : bc[1]);
  p.poly([[fx - 5, ankleY - 1], [fx + 4, ankleY - 2], [fx + 7, fy - 4], [fx - 4, fy - 3]], far ? bc[1] : bc[0]);
  p.rect(fx - 5, fy - 1, 15, 2, far ? PAL.ink1 : PAL.steel1);
  // strap
  p.line(fx - 1, ankleY, fx + 2, fy - 3, 1.4, C.ribbon[2]);
  if (far) {
    // Darken the far boot a touch by overdrawing a translucent-like dither row
    p.line(fx - 4, fy - 2, fx + 8, fy - 2, 1, bc[2]);
  }
}

function drawArm(p, C, sh, hand, far, pose, sleeveLen = 1) {
  // Wide haori sleeve from shoulder to cuff near the hand.
  const dx = hand[0] - sh[0], dy = hand[1] - sh[1];
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l, uy = dy / l;
  const nx = -uy, ny = ux;
  const bend = (pose.backSwing || 0) * (far ? -0.6 : 0.2) + (far ? 3 : -2);
  const mx = (sh[0] + hand[0]) / 2 + nx * bend * 0.6;
  const my = (sh[1] + hand[1]) / 2 + ny * bend * 0.6 + 3;
  const cuffX = hand[0] - ux * 5, cuffY = hand[1] - uy * 5;
  const base = far ? C.coat[2] : C.coat[1];
  const shade = far ? C.coat[3] : C.coat[2];
  const hi = far ? C.coat[1] : C.coat[0];
  // Upper sleeve (wide bell)
  p.taper(sh[0], sh[1], mx, my, 15, 14, base);
  p.taper(mx, my, cuffX, cuffY, 14, 9, base);
  // Shade along the lower/outer side
  p.taper(mx + nx * 3, my + ny * 3 + 2, cuffX + nx * 2, cuffY + ny * 2 + 2, 5, 3, shade);
  // Top light
  if (!far) p.taper(sh[0] - 2, sh[1] - 2, mx - 1, my - 2, 3.5, 2.5, hi);
  // Cuff trim band
  p.taper(cuffX + ux * 1.5, cuffY + uy * 1.5, cuffX - ux, cuffY - uy, 10, 9, C.trim[0]);
  // Hand
  p.ellipse(hand[0], hand[1], 3.7, 3.5, far ? C.skin[1] : C.skin[0]);
  p.ellipse(hand[0] - 0.6, hand[1] - 0.8, 2.2, 1.8, C.skin[0]);
}

function drawKatana(p, C, hand, sa, len, bend) {
  const dx = Math.cos(sa), dy = Math.sin(sa);
  const nx = -dy, ny = dx;
  const hx = hand[0], hy = hand[1];
  // Grip behind the hand
  p.taper(hx - dx * 2, hy - dy * 2, hx - dx * 9, hy - dy * 9, 4.6, 4.2, C.coat[3]);
  p.line(hx - dx * 4, hy - dy * 4, hx - dx * 8, hy - dy * 8, 1.2, C.gold[2]);
  p.ellipse(hx - dx * 9, hy - dy * 9, 2.4, 2.4, C.gold[2]);
  // Guard (tsuba)
  p.ellipse(hx + dx * 1, hy + dy * 1, 5.2, 5.2, C.gold[2]);
  p.ellipse(hx + dx * 1, hy + dy * 1, 3.4, 3.4, C.gold[1]);
  p.px(hx + dx * 1 - 1, hy + dy * 1 - 1, C.gold[0]);
  // Blade: tapered polygon with a gentle curve, 3 tones
  const baseX = hx + dx * 3, baseY = hy + dy * 3;
  const tipX = baseX + dx * len, tipY = baseY + dy * len;
  const midX = (baseX + tipX) / 2 + nx * bend, midY = (baseY + tipY) / 2 + ny * bend;
  const wBase = 3.6;
  const spine = [[baseX + nx * wBase, baseY + ny * wBase], [midX + nx * wBase * 0.9, midY + ny * wBase * 0.9], [tipX, tipY]];
  const edge = [[tipX - dx * 2, tipY - dy * 2], [midX - nx * wBase * 0.5, midY - ny * wBase * 0.5], [baseX - nx * wBase * 0.6, baseY - ny * wBase * 0.6]];
  p.poly([spine[0], spine[1], spine[2], edge[0], edge[1], edge[2]], C.blade[1]);
  // bright cutting edge
  p.poly([spine[0], spine[1], spine[2], [midX, midY], [baseX, baseY]], C.blade[0]);
  // dark back side
  p.poly([edge[2], edge[1], edge[0], [midX - nx * 0.2, midY - ny * 0.2]], C.blade[2]);
  // glint near the base
  p.line(baseX + dx * 4 + nx * 1.2, baseY + dy * 4 + ny * 1.2, baseX + dx * 8 + nx * 1.2, baseY + dy * 8 + ny * 1.2, 1.1, PAL.paper);
}

function drawChain(p, C, hand, sa, len, curl, pose) {
  const dx = Math.cos(sa), dy = Math.sin(sa);
  const nx = -dy, ny = dx;
  const hx = hand[0], hy = hand[1];
  // Lacquer handle
  p.taper(hx - dx * 2, hy - dy * 2, hx - dx * 8, hy - dy * 8, 4.6, 4, C.gold[2]);
  p.ellipse(hx - dx * 8, hy - dy * 8, 2.3, 2.3, C.gold[1]);
  p.ellipse(hx + dx * 1, hy + dy * 1, 4.4, 4.4, C.gold[1]);
  p.ellipse(hx + dx * 1, hy + dy * 1, 2.4, 2.4, C.gold[0]);
  // Cut a curving ink whip: three control points curving off the aim line.
  const sign = pose.tail === 'whip' ? 1 : 1;
  const p0 = [hx + dx * 4, hy + dy * 4];
  const tip = [hx + dx * len, hy + dy * len];
  const p1 = [hx + dx * len * 0.35 + nx * curl * 0.5 * sign, hy + dy * len * 0.35 + ny * curl * 0.5 * sign];
  const p2 = [hx + dx * len * 0.75 + nx * curl * 1.1 * sign, hy + dy * len * 0.75 + ny * curl * 1.1 * sign - 4];
  const pts = cubic(p0, p1, p2, tip, 11);
  // Dark ink ribbon body with a bright jade inner line and steel links.
  drawTaperCurve(p, pts, 5.5, 1.6, C.blade[4]);
  drawTaperCurve(p, pts.map(([x, y]) => [x - 0.8, y - 0.8]), 3.6, 1.2, C.blade[3]);
  drawTaperCurve(p, pts.slice(1, 10).map(([x, y]) => [x - 1.2, y - 1.4]), 1.8, 0.9, C.blade[1]);
  // Gold links along the whip
  for (let i = 1; i < pts.length - 1; i += 2) {
    p.ellipse(pts[i][0] - 0.5, pts[i][1] - 0.5, 2, 2, C.gold[2]);
    p.ellipse(pts[i][0] - 0.5, pts[i][1] - 0.5, 1, 1, C.gold[0]);
  }
  // Hook blade at the tip
  const tx = tip[0], ty = tip[1];
  const ux2 = tx - p2[0], uy2 = ty - p2[1];
  const ul = Math.hypot(ux2, uy2) || 1;
  const tdx = ux2 / ul, tdy = uy2 / ul;
  const tpx = -tdy, tpy = tdx;
  p.poly([[tx - tdx * 3 + tpx * 2, ty - tdy * 3 + tpy * 2], [tx + tdx * 9 + tpx * 4, ty + tdy * 9 + tpy * 4], [tx + tdx * 13 - tpx * 2, ty + tdy * 13 - tpy * 2], [tx + tdx * 2 - tpx * 1, ty + tdy * 2 - tpy * 1]], C.blade[1]);
  p.line(tx, ty, tx + tdx * 10 + tpx * 2.4, ty + tdy * 10 + tpy * 2.4, 1.4, C.blade[0]);
}

// ---------------------------------------------------------------------------
// Full frame
// ---------------------------------------------------------------------------

export function drawHinaFrame(palName, poseIn) {
  const C = PALETTES[palName];
  const pose = { ...DEFAULT, ...poseIn };
  const p = new Pen(W, H);
  const bob = pose.bob + pose.crouch;
  const lean = pose.lean;
  const cx = CX;
  const hipY = 70 + pose.bob + Math.round(pose.crouch * 0.4);
  const shNear = [cx + 7 + lean, 53 + bob];
  const shFar = [cx - 7 + lean, 55 + bob];
  const hand = [cx + pose.handX, GY + pose.handY];

  // Cloth tails / haori hem streaming behind the hips.
  if (pose.wind > 0.6) {
    const w = pose.wind;
    p.poly([[cx - 8 + lean, 64 + bob], [cx - 18 - w * 7, 72 + bob - w * 2 + pose.sway], [cx - 24 - w * 8, 86 + bob + pose.sway * 2], [cx - 12 + lean, 76 + bob]], C.coat[3]);
    p.poly([[cx - 6 + lean, 68 + bob], [cx - 14 - w * 6, 78 + bob + pose.sway], [cx - 16 - w * 4, 88 + bob + pose.sway * 2], [cx - 9 + lean, 79 + bob]], C.coat[4]);
  }

  // Back ponytail, then back arm (drawn before the body so it sits behind).
  drawPonytail(p, C, [cx - 5 + lean, 27 + bob], pose);
  drawArm(p, C, shFar, [cx + pose.offX + lean, GY + pose.offY + bob], true, pose);
  drawRibbon(p, C, cx + 0 + lean, 35 + bob, pose);

  // Legs (far first)
  drawLeg(p, C, cx + lean * 0.35, hipY, pose.back, pose.backLift, true, pose);
  drawLeg(p, C, cx + lean * 0.35, hipY, pose.front, pose.frontLift, false, pose);

  // Hakama waist and pleated front cloth
  p.poly([[cx - 12 + lean * 0.3, hipY - 6], [cx + 14 + lean * 0.3, hipY - 6], [cx + 17 + lean * 0.4, hipY + 10], [cx + 4 + lean * 0.3, hipY + 13], [cx - 12 + lean * 0.4, hipY + 10]], C.hakama[0]);
  p.poly([[cx + 4 + lean * 0.3, hipY - 6], [cx + 14 + lean * 0.3, hipY - 6], [cx + 17 + lean * 0.4, hipY + 10], [cx + 6 + lean * 0.3, hipY + 12]], C.hakama[1]);
  p.line(cx - 2 + lean * 0.3, hipY + 2, cx - 4 + lean * 0.3, hipY + 11, 1.4, C.hakama[2]);
  p.line(cx + 7 + lean * 0.3, hipY + 2, cx + 8 + lean * 0.3, hipY + 11, 1.4, C.hakama[2]);

  // Torso haori
  const tx = cx + lean;
  p.poly([[tx - 13, 50 + bob], [tx + 8, 47 + bob], [tx + 16, 54 + bob], [tx + 15, 71 + bob], [tx + 4, 75 + bob], [tx - 13, 72 + bob]], C.coat[1]);
  // Shadow side
  p.poly([[tx + 6, 48 + bob], [tx + 16, 54 + bob], [tx + 15, 71 + bob], [tx + 4, 75 + bob], [tx + 2, 66 + bob]], C.coat[2]);
  p.poly([[tx + 11, 57 + bob], [tx + 15, 55 + bob], [tx + 14, 70 + bob], [tx + 8, 73 + bob]], C.coat[3]);
  // Lit shoulder / chest
  p.poly([[tx - 13, 50 + bob], [tx - 2, 48 + bob], [tx + 3, 56 + bob], [tx - 2, 69 + bob], [tx - 10, 68 + bob]], C.coat[0]);
  p.poly([[tx - 10, 52 + bob], [tx - 4, 50 + bob], [tx - 2, 58 + bob], [tx - 7, 61 + bob]], C.coat[1]);
  // White under-robe collar V
  p.poly([[tx - 4, 46 + bob], [tx + 3, 46 + bob], [tx + 1, 60 + bob], [tx - 1, 60 + bob]], C.trim[0]);
  p.poly([[tx + 3, 46 + bob], [tx + 9, 50 + bob], [tx + 4, 63 + bob], [tx + 1, 60 + bob]], C.coat[3]);
  p.line(tx + 2, 48 + bob, tx + 2, 60 + bob, 1.2, C.coat[2]);
  // Obi / sash with gold knot
  p.rect(tx - 12, 66 + bob, 27, 4, C.ribbon[1]);
  p.rect(tx - 12, 66 + bob, 27, 1, C.ribbon[0]);
  p.rect(tx - 3, 65 + bob, 5, 6, C.gold[2]);
  p.rect(tx - 2, 66 + bob, 2, 4, C.gold[0]);
  // Gold hem stitch
  p.rect(tx - 12, 72 + bob, 26, 1, C.gold[1]);
  p.rect(tx - 12, 73 + bob, 26, 1, C.coat[3]);

  // Head: back hair -> face -> fringe / side locks
  const headX = tx + 1;
  const headY = 35 + bob;
  drawHairBack(p, C, headX, headY);
  drawFace(p, C, headX, headY, pose);
  drawHairFront(p, C, headX, headY, pose);

  // Front arm and weapon
  drawArm(p, C, shNear, hand, false, pose);
  const sa = pose.sa;
  if (C.weapon === 'katana') drawKatana(p, C, hand, sa, pose.len, pose.bladeBend);
  else drawChain(p, C, hand, sa, pose.len, pose.curl, pose);

  // Outline, then a warm moon-side rim on the top-left silhouette of hair/coat.
  p.outline(INK, true);
  // Subtle rim light: one pass of steel4 on opaque pixels whose upper-left neighbour is empty.
  p.shade((x, y, d) => {
    if (x === 0 || y === 0) return false;
    const i = (y * W + x) * 4;
    const up = ((y - 1) * W + x) * 4, left = (y * W + x - 1) * 4;
    const edge = d[up + 3] === 0 || d[left + 3] === 0;
    if (!edge) return false;
    // Only brighten pixels that are not dark coat/hakama colours.
    const r = d[i], g = d[i + 1], b = d[i + 2];
    return (r > 120 && g > 110) || (b > 140 && g > 90 && r < 200);
  }, PAL.steel4);

  return { canvas: p.canvas, ax: CX, ay: GY };
}

export function buildHinaAnimSet() {
  const out = {};
  for (const pal of ['sakura', 'ink', 'thief']) {
    const anim = hinaAnims();
    const set = {};
    // The Thief only needs the frames she actually plays; keep the set small.
    const keep = pal === 'thief' ? ['idle', 'run', 'atk1', 'atk2', 'cast', 'hurt', 'flip'] : Object.keys(anim);
    for (const name of keep) {
      set[name] = anim[name].map((pose) => drawHinaFrame(pal, pose));
    }
    out[pal] = set;
  }
  return out;
}
