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
    hair: ['#fffdf4', '#e6eef7', '#b8cfe4', '#7d9cc0', '#48678f'],
    coat: ['#ff8a60', '#ff5a3c', '#e0352f', '#a51d33', '#5e1028'],
    lining: ['#fff3d6', '#f6c453', '#b97a22'],
    trim: ['#fff8ec', '#f2d39a'],
    hakama: ['#3a467e', '#252f5c', '#181f40', '#0d1229'],
    ribbon: ['#ffd9a0', '#ff6a45', '#b82a31'],
    boot: ['#fffaf0', '#dbe6f0', '#9db4cc', '#556e8e'],
    skin: ['#ffd3ad', '#efaa82', '#c47a5c'],
    eye: ['#241018', '#c8202f', '#ff6a4a', '#ffd9a0'],
    blade: ['#ffffff', '#eaf6ff', '#b9d9ec', '#7395ba'],
    gold: ['#fff0b8', '#f6c453', '#b97a22'],
    crest: '#ffd9e2',
    weapon: 'katana',
    mask: false,
  },
  ink: {
    hair: ['#fffdf4', '#e6eef7', '#b8cfe4', '#7d9cc0', '#48678f'],
    coat: ['#6778b8', '#3a4888', '#262f63', '#181d42', '#0b0d22'],
    lining: ['#e6fff7', '#7fe0b8', '#2b8a76'],
    trim: ['#d2fff0', '#7fe0b8'],
    hakama: ['#2b3560', '#1c2446', '#121830', '#090c1d'],
    ribbon: ['#d2fff0', '#4fc9a2', '#1f7d6a'],
    boot: ['#f2fbff', '#c6dbe6', '#86a4b8', '#4a6480'],
    skin: ['#ffd3ad', '#efaa82', '#c47a5c'],
    eye: ['#0b1420', '#2fc39a', '#9dffdc', '#eafff8'],
    blade: ['#f2fffb', '#9dffdc', '#3bc2a0', '#1a6d68', '#0e2c3a'],
    gold: ['#e6fff7', '#7fe0b8', '#2b8a76'],
    crest: '#9dffdc',
    weapon: 'chain',
    mask: false,
  },
  thief: {
    hair: ['#e8ecf6', '#bfc7dc', '#8a94b4', '#5a6384', '#303756'],
    coat: ['#6a628c', '#463f66', '#2f2a4a', '#1c1932', '#0c0a1c'],
    lining: ['#ffe3ee', '#ff8db8', '#b94a7c'],
    trim: ['#ffd0e2', '#c06a94'],
    hakama: ['#2c2548', '#1e1836', '#141024', '#090714'],
    ribbon: ['#ffd0e2', '#ff8db8', '#a83e70'],
    boot: ['#f4ecf2', '#d4c2d0', '#9c8498', '#5c4a62'],
    skin: ['#f7ece8', '#dcc6ca', '#ab8e9e'],
    eye: ['#1a0d22', '#e2559a', '#ff9ec8', '#fff0f7'],
    blade: ['#ffffff', '#f4d8ff', '#c791e8', '#7a4fb0'],
    gold: ['#ffe3ee', '#ff8db8', '#b94a7c'],
    crest: '#ff8db8',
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
  // Run: eight frames from one stride phase (two contacts, two flight beats).
  const run = [];
  for (let i = 0; i < 8; i++) {
    const p = (i / 8) * TAU;
    const s = Math.sin(p), c = Math.cos(p);
    run.push({
      bob: -1 - Math.round(Math.abs(Math.sin(p * 2)) * 1.4),
      lean: 4 + (i % 2) * 0.5, front: 4 + Math.round(c * 9), frontLift: Math.round(Math.max(0, s) * 6),
      back: -4 - Math.round(c * 9), backLift: Math.round(Math.max(0, -s) * 6),
      handX: 13 + Math.round(c * 3), handY: -45 + Math.round(s * 3), sa: 1.05 + s * 0.18, len: 34,
      tail: 'back', sway: -s * 3, wind: 1.15, ribbon: s * 2.4, backSwing: -6 - c * 3,
      eye: 'open', mouth: 'neutral', offX: -5 - Math.round(c * 3), offY: 9 - Math.round(s * 2),
      curl: 12 + Math.round(s * 3),
    });
  }
  // Light 1 (5f): chamber high behind the shoulder -> diagonal down-cut -> low settle.
  const atk1 = [
    { lean: -3, crouch: 2, front: -1, back: -5, handX: 1, handY: -59, sa: -2.55, len: 38, tail: 'back', wind: 1.1, sway: -1, ribbon: 2, eye: 'fierce', mouth: 'grit', offX: 3, offY: -3, backSwing: -5, bladeBend: -1, curl: 18 },
    { lean: 1, crouch: 1, front: 5, back: -6, frontLift: 1, handX: 10, handY: -58, sa: -1.55, len: 40, tail: 'whip', wind: 1.7, sway: 1, ribbon: 1, eye: 'fierce', mouth: 'grit', offX: 0, offY: 5, backSwing: -2, bladeBend: -2, curl: 8 },
    { lean: 6, front: 11, back: -8, handX: 24, handY: -47, sa: 0.22, len: 43, tail: 'back', wind: 1.9, sway: 2, ribbon: 0, eye: 'fierce', mouth: 'open', offX: -6, offY: 10, backSwing: 4, bladeBend: 1, curl: -4 },
    { lean: 5, crouch: 1, front: 10, back: -7, handX: 21, handY: -36, sa: 0.92, len: 42, tail: 'whip', wind: 1.4, sway: 3, ribbon: -1, eye: 'open', mouth: 'neutral', offX: -5, offY: 12, backSwing: 2, bladeBend: 2, curl: 14 },
    { lean: 2, front: 5, back: -4, handX: 16, handY: -44, sa: 1.12, len: 39, tail: 'idle', wind: 0.7, sway: 1, ribbon: 0, eye: 'open', mouth: 'neutral', offX: -4, offY: 10, curl: 12 },
  ];
  // Light 2 (5f): low gather -> rising cut -> overhead finish.
  const atk2 = [
    { lean: -2, crouch: 3, front: -1, back: -5, handX: 7, handY: -28, sa: 1.85, len: 38, tail: 'back', wind: 1.1, sway: 1, ribbon: 1, eye: 'fierce', mouth: 'grit', offX: 1, offY: 4, backSwing: -3, bladeBend: -1, curl: 16 },
    { lean: 1, crouch: 2, front: 5, back: -6, handX: 16, handY: -34, sa: 0.95, len: 40, tail: 'whip', wind: 1.6, ribbon: 0, eye: 'fierce', mouth: 'grit', offX: -4, offY: 8, bladeBend: -2, curl: 6 },
    { lean: 5, crouch: -1, front: 9, back: -7, frontLift: 1, handX: 24, handY: -58, sa: -0.62, len: 43, tail: 'back', wind: 1.9, sway: -1, ribbon: -1, eye: 'fierce', mouth: 'open', offX: -6, offY: 9, backSwing: 3, bladeBend: 1, curl: -6 },
    { lean: 4, front: 7, back: -5, handX: 20, handY: -68, sa: -1.28, len: 42, tail: 'whip', wind: 1.5, sway: -2, ribbon: 1, eye: 'fierce', mouth: 'neutral', offX: -5, offY: 8, backSwing: 2, bladeBend: 2, curl: 12 },
    { lean: 2, crouch: 1, front: 4, back: -4, handX: 17, handY: -50, sa: -0.7, len: 39, tail: 'idle', wind: 0.7, sway: -1, ribbon: 0, eye: 'open', mouth: 'neutral', curl: 12 },
  ];
  // Light 3 (6f): deep coil -> full-body horizontal sweep -> recoil -> settle.
  const atk3 = [
    { lean: -5, crouch: 3, front: -2, back: -6, handX: -6, handY: -44, sa: 2.65, len: 40, tail: 'back', wind: 1.3, sway: -2, ribbon: 2, eye: 'fierce', mouth: 'grit', offX: 4, offY: -2, backSwing: -5, bladeBend: -1, curl: 18 },
    { lean: -2, crouch: 2, front: 4, back: -7, frontLift: 2, handX: -2, handY: -56, sa: -1.6, len: 42, tail: 'whip', wind: 1.8, sway: -1, ribbon: 1, eye: 'fierce', mouth: 'grit', offX: 2, offY: 0, backSwing: -3, bladeBend: -2, curl: 8 },
    { lean: 7, front: 12, back: -9, handX: 25, handY: -50, sa: 0.08, len: 46, tail: 'whip', wind: 2.1, sway: 0, ribbon: 0, eye: 'fierce', mouth: 'open', offX: -7, offY: 10, backSwing: 4, bladeBend: 2, curl: -8 },
    { lean: 6, crouch: 1, front: 11, back: -8, handX: 22, handY: -37, sa: 0.82, len: 45, tail: 'whip', wind: 1.7, sway: 3, ribbon: -1, eye: 'fierce', mouth: 'open', offX: -6, offY: 11, backSwing: 2, bladeBend: 3, curl: 14 },
    { lean: 3, crouch: 2, front: 8, back: -6, handX: 16, handY: -33, sa: 1.25, len: 43, tail: 'back', wind: 1.1, sway: 2, ribbon: 0, eye: 'open', mouth: 'neutral', offX: -4, offY: 10, backSwing: 1, bladeBend: 1, curl: 16 },
    { lean: 1, front: 4, back: -4, handX: 17, handY: -44, sa: 1.0, len: 39, tail: 'idle', wind: 0.6, sway: 1, ribbon: 0, eye: 'open', mouth: 'neutral', curl: 12 },
  ];
  // Heavy (7f): overhead raise -> peak -> slam start -> impact -> pressed low -> recoil -> settle.
  const heavy = [
    { lean: -3, crouch: 2, front: 0, back: -5, handX: 5, handY: -68, sa: -1.95, len: 40, tail: 'back', wind: 1.2, sway: -1, ribbon: 2, eye: 'fierce', mouth: 'grit', offX: 3, offY: -6, backSwing: -4, bladeBend: -1, curl: 16 },
    { lean: -5, crouch: 4, front: -1, back: -6, handX: 1, handY: -74, sa: -2.35, len: 41, tail: 'whip', wind: 1.5, sway: -2, ribbon: 3, eye: 'fierce', mouth: 'grit', offX: 4, offY: -8, backSwing: -6, bladeBend: -2, curl: 20 },
    { lean: 1, crouch: 2, front: 6, back: -7, frontLift: 2, handX: 12, handY: -66, sa: -1.05, len: 43, tail: 'whip', wind: 1.9, sway: 0, ribbon: 1, eye: 'fierce', mouth: 'open', offX: 1, offY: 2, backSwing: -2, bladeBend: 2, curl: 4 },
    { lean: 7, crouch: 3, front: 12, back: -9, handX: 25, handY: -31, sa: 0.98, len: 45, tail: 'whip', wind: 2.1, sway: 2, ribbon: 0, eye: 'fierce', mouth: 'open', offX: -7, offY: 12, backSwing: 4, bladeBend: 3, curl: -8 },
    { lean: 6, crouch: 4, front: 11, back: -8, handX: 22, handY: -25, sa: 1.24, len: 44, tail: 'back', wind: 1.6, sway: 3, ribbon: -1, eye: 'open', mouth: 'grit', offX: -6, offY: 13, backSwing: 2, bladeBend: 2, curl: 16 },
    { lean: 4, crouch: 2, front: 8, back: -6, handX: 18, handY: -34, sa: 1.12, len: 42, tail: 'back', wind: 1.1, sway: 1, ribbon: 0, eye: 'open', mouth: 'neutral', offX: -4, offY: 10, bladeBend: 1, curl: 14 },
    { lean: 1, front: 4, back: -4, handX: 16, handY: -44, sa: 1.0, len: 38, tail: 'idle', wind: 0.6, eye: 'open', mouth: 'neutral', curl: 12 },
  ];
  // Cleave (8f): two full-turn active frames -> carries through the back -> settles on the grip.
  const cleave = [
    { lean: -4, crouch: 3, front: -2, back: -6, handX: -11, handY: -46, sa: 2.9, len: 40, tail: 'back', wind: 1.4, sway: -2, ribbon: 3, eye: 'fierce', mouth: 'grit', offX: 3, offY: -2, backSwing: -5, bladeBend: -1, curl: 18 },
    { lean: -2, crouch: 2, front: 2, back: -6, handX: -6, handY: -58, sa: -2.7, len: 41, tail: 'whip', wind: 1.8, sway: -1, ribbon: 2, eye: 'fierce', mouth: 'grit', offX: 1, offY: 2, backSwing: -3, bladeBend: -2, curl: 8 },
    { lean: 3, front: 8, back: -7, frontLift: 1, handX: 12, handY: -58, sa: -1.25, len: 44, tail: 'whip', wind: 2.1, ribbon: 0, eye: 'fierce', mouth: 'open', offX: -3, offY: 8, backSwing: 2, bladeBend: 2, curl: 2 },
    { lean: 5, crouch: 1, front: 10, back: -8, handX: 24, handY: -46, sa: 0.2, len: 46, tail: 'whip', wind: 2.2, sway: 2, ribbon: -1, eye: 'fierce', mouth: 'open', offX: -6, offY: 11, backSwing: 4, bladeBend: 3, curl: -8 },
    { lean: 3, crouch: 3, front: 8, back: -7, handX: 10, handY: -30, sa: 1.55, len: 45, tail: 'whip', wind: 1.8, sway: 3, ribbon: 1, eye: 'fierce', mouth: 'grit', offX: -4, offY: 12, backSwing: 2, bladeBend: 2, curl: 18 },
    { lean: 1, crouch: 2, front: 4, back: -5, handX: 0, handY: -40, sa: 2.95, len: 44, tail: 'whip', wind: 1.5, sway: 2, ribbon: 0, eye: 'open', mouth: 'grit', offX: -3, offY: 9, backSwing: 1, bladeBend: 1, curl: 20 },
    { lean: 0, crouch: 1, front: 2, back: -4, handX: 8, handY: -50, sa: -2.2, len: 41, tail: 'back', wind: 1.0, sway: -1, eye: 'open', mouth: 'neutral', offX: -3, offY: 9, curl: 14 },
    { lean: 1, front: 4, back: -4, handX: 15, handY: -46, sa: -0.4, len: 39, tail: 'idle', wind: 0.6, ribbon: 0, eye: 'open', mouth: 'neutral', curl: 12 },
  ];
  // Dash attack (4f): compressed launch -> stretched contact -> follow -> recover.
  const dashatk = [
    { lean: 4, crouch: 2, front: 6, back: -6, frontLift: 1, handX: 7, handY: -50, sa: -1.9, len: 39, tail: 'back', wind: 1.8, sway: -1, ribbon: 2, eye: 'fierce', mouth: 'grit', offX: 2, offY: 2, backSwing: -4, bladeBend: -1, curl: 16 },
    { lean: 8, front: 12, back: -9, handX: 25, handY: -48, sa: 0.15, len: 44, tail: 'whip', wind: 2.2, sway: 1, ribbon: 0, eye: 'fierce', mouth: 'open', offX: -7, offY: 10, backSwing: 4, bladeBend: 2, curl: -6 },
    { lean: 5, crouch: 1, front: 10, back: -7, handX: 20, handY: -36, sa: 0.95, len: 43, tail: 'whip', wind: 1.5, sway: 2, ribbon: -1, eye: 'open', mouth: 'neutral', offX: -5, offY: 11, backSwing: 2, bladeBend: 2, curl: 14 },
    { lean: 2, front: 5, back: -4, handX: 16, handY: -44, sa: 1.05, len: 39, tail: 'idle', wind: 0.7, ribbon: 0, eye: 'open', mouth: 'neutral', curl: 12 },
  ];
  // Cast (4f): draw the mirror in -> lift -> release -> settle.
  const cast = [
    { lean: -1, crouch: 1, handX: 12, handY: -58, sa: -1.9, len: 36, tail: 'back', wind: 0.8, sway: -1, eye: 'fierce', mouth: 'grit', ribbon: 1, offX: -2, offY: 6, curl: 16 },
    { crouch: 0, handX: 16, handY: -64, sa: -1.3, len: 38, tail: 'back', wind: 1.2, ribbon: 2, eye: 'fierce', mouth: 'grit', offX: 0, offY: 2, curl: 10 },
    { lean: 2, front: 5, back: -5, handX: 24, handY: -55, sa: -0.65, len: 40, tail: 'whip', wind: 1.6, sway: 1, eye: 'fierce', mouth: 'open', ribbon: 0, offX: -5, offY: 8, curl: -4 },
    { lean: 1, front: 2, back: -4, handX: 18, handY: -46, sa: 0.2, len: 37, tail: 'back', wind: 0.8, eye: 'open', mouth: 'neutral', ribbon: 0, curl: 12 },
  ];
  // Parry (3f): snap guard -> deflect hold -> recover.
  const parry = [
    { lean: -2, crouch: 2, front: 2, back: -5, handX: 10, handY: -52, sa: -1.75, len: 34, tail: 'back', wind: 0.9, sway: -1, eye: 'fierce', mouth: 'grit', ribbon: 1, offX: -2, offY: 4, backSwing: -3, bladeBend: -1, curl: 16 },
    { lean: -3, crouch: 1, front: 1, back: -5, handX: 20, handY: -56, sa: -1.05, len: 36, tail: 'whip', wind: 1.4, sway: -2, eye: 'fierce', mouth: 'open', ribbon: 0, offX: 2, offY: 0, backSwing: -1, bladeBend: 1, curl: 4 },
    { lean: 0, front: 3, back: -4, handX: 15, handY: -48, sa: 0.4, len: 35, tail: 'idle', wind: 0.7, sway: 0, eye: 'open', mouth: 'neutral', ribbon: 0, curl: 12 },
  ];
  // Flip (4f): dip -> twist -> land -> settle.
  const flip = [
    { bob: -1, crouch: 3, lean: 2, front: 2, back: -3, frontLift: 1, handX: 8, handY: -42, sa: -0.7, len: 35, tail: 'back', wind: 1.6, sway: 1, ribbon: 1, eye: 'fierce', mouth: 'grit', offX: -5, offY: 8, curl: 18 },
    { bob: -3, crouch: 2, lean: 0, front: 4, back: -2, frontLift: 3, backLift: 1, handX: 3, handY: -52, sa: -1.6, len: 36, tail: 'whip', wind: 2.0, sway: -2, ribbon: 2, eye: 'fierce', mouth: 'grit', offX: -7, offY: 4, curl: 6 },
    { bob: -2, crouch: 1, lean: -2, front: 2, back: -1, frontLift: 1, backLift: 3, handX: 10, handY: -50, sa: -2.0, len: 36, tail: 'whip', wind: 1.8, sway: 2, ribbon: 1, eye: 'fierce', mouth: 'grit', offX: -4, offY: 8, curl: 10 },
    { bob: 0, crouch: 2, lean: 1, front: 4, back: -4, handX: 15, handY: -44, sa: 0.0, len: 36, tail: 'idle', wind: 0.8, sway: 0, ribbon: 0, eye: 'open', mouth: 'neutral', offX: -4, offY: 10, curl: 12 },
  ];
  // Hurt (2f): recoil -> recover.
  const hurt = [
    { lean: -5, bob: 1, crouch: 2, front: -1, back: -6, handX: 6, handY: -34, sa: 1.3, len: 35, tail: 'back', wind: 1.1, sway: 2, eye: 'closed', mouth: 'grit', ribbon: -1, offX: -2, offY: 6, curl: 18 },
    { lean: -2, bob: 0, crouch: 1, front: 2, back: -4, handX: 12, handY: -40, sa: 1.05, len: 36, tail: 'idle', wind: 0.7, sway: 0, eye: 'open', mouth: 'grit', ribbon: 0, offX: -3, offY: 9, curl: 12 },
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
  // Back hair mass behind the head, with a soft lower shadow.
  p.ellipse(headX - 2, headY - 3, 14.2, 13.2, H0[3]);
  p.ellipse(headX - 2.4, headY - 5.6, 12.6, 10.2, H0[2]);
  p.ellipse(headX - 4.6, headY - 8, 8.6, 6, H0[1]);
  // Two ahoge strands flicked back-right.
  p.taper(headX - 2, headY - 14, headX + 3, headY - 21, 3.4, 1.4, H0[2]);
  p.taper(headX + 2, headY - 20, headX + 9, headY - 19, 1.8, 0.6, H0[1]);
  p.taper(headX - 5, headY - 13, headX - 9, headY - 20, 2.6, 0.8, H0[3]);
}

function drawHairFront(p, C, headX, headY, pose) {
  const H0 = C.hair;
  // Crown cap, stopping above the brow.
  p.ellipse(headX - 1, headY - 9.2, 12.6, 7.8, H0[2]);
  p.ellipse(headX - 3.4, headY - 11.2, 9.6, 5.2, H0[1]);
  p.poly([[headX - 9.4, headY - 11], [headX - 4.4, headY - 14.6], [headX + 3.4, headY - 14.4], [headX - 0.6, headY - 10.6], [headX - 6, headY - 8.4]], H0[0]);
  // Fringe: five pointed locks across the brow, sweeping to the right.
  p.poly([
    [headX - 12.4, headY - 4.6], [headX - 11.6, headY - 10.4], [headX - 6.4, headY - 13.6], [headX + 1.4, headY - 14.4],
    [headX + 8.6, headY - 12], [headX + 12.8, headY - 7.4], [headX + 13, headY - 3.8],
    [headX + 11.2, headY - 6.6], [headX + 10.2, headY - 4.2], [headX + 9.4, headY - 7.2],
    [headX + 8, headY - 4.4], [headX + 6.8, headY - 7.8], [headX + 5.2, headY - 4.8],
    [headX + 3.6, headY - 8], [headX + 1.8, headY - 4.6], [headX + 0.2, headY - 7.8],
    [headX - 1.8, headY - 4.6], [headX - 3.8, headY - 7.6], [headX - 6, headY - 4.4],
    [headX - 8.2, headY - 7.4], [headX - 10.2, headY - 4.6], [headX - 11.6, headY - 6],
  ], H0[2]);
  // Shadowed inner strands of the fringe.
  p.poly([[headX + 2.6, headY - 12.4], [headX + 8.2, headY - 11], [headX + 11.4, headY - 8], [headX + 8, headY - 8.6], [headX + 4.6, headY - 9.8]], H0[3]);
  p.poly([[headX - 4.2, headY - 12.6], [headX - 1.8, headY - 12], [headX - 3.6, headY - 8], [headX - 5.2, headY - 9.4]], H0[3]);
  // Sheen band across the crown.
  p.poly([[headX - 9.2, headY - 9.2], [headX - 5, headY - 12.4], [headX + 1.4, headY - 12.8], [headX - 1.6, headY - 9.6], [headX - 5.8, headY - 7.8]], H0[1]);
  p.poly([[headX - 7.4, headY - 10.2], [headX - 4.6, headY - 12], [headX - 1.4, headY - 12.2], [headX - 3.6, headY - 9.8]], H0[0]);
  p.poly([[headX + 4, headY - 11.6], [headX + 8.2, headY - 10.4], [headX + 9.8, headY - 7.6], [headX + 6, headY - 9]], H0[1]);
  // Side locks in front of the ears, clear of the eyes.
  p.poly([[headX - 12, headY - 5.4], [headX - 15.4, headY + 2.6], [headX - 14, headY + 13.6], [headX - 11, headY + 7], [headX - 9.6, headY - 2]], H0[2]);
  p.poly([[headX - 13.2, headY - 1], [headX - 14.4, headY + 7.6], [headX - 13, headY + 10.6], [headX - 11.6, headY + 3]], H0[1]);
  p.poly([[headX - 11.4, headY - 3.6], [headX - 12.6, headY + 2], [headX - 12, headY + 6], [headX - 10.4, headY - 0.6]], H0[3]);
  p.poly([[headX + 10.8, headY - 4], [headX + 13.8, headY + 3], [headX + 12.4, headY + 11.4], [headX + 10.2, headY + 4.6], [headX + 9.8, headY - 2]], H0[2]);
  p.poly([[headX + 11.4, headY - 1.4], [headX + 12.6, headY + 4.4], [headX + 11.6, headY + 7.6], [headX + 10.4, headY + 1.6]], H0[1]);
  p.poly([[headX + 12, headY + 1], [headX + 13.2, headY + 4.6], [headX + 12.2, headY + 8.6], [headX + 11, headY + 3.4]], H0[3]);
  // Hairpin: a small lacquer pin with a sakura/jade bead on the left lock.
  const pinY = headY - 3.4, pinX = headX - 11.6;
  p.line(pinX - 2, pinY + 2.2, pinX + 4.6, pinY - 1.6, 1.6, C.lining[1]);
  p.ellipse(pinX - 1.6, pinY + 2.2, 2.4, 2.4, C.lining[0]);
  p.ellipse(pinX - 1.6, pinY + 2.2, 1.2, 1.2, C.lining[2]);
  p.px(pinX + 4.6, pinY - 1.8, C.lining[0]);
  // Brows.
  const brow = H0[4];
  if (pose.eye === 'fierce') {
    p.line(headX + 0.8, headY - 3.6, headX + 4.4, headY - 2.4, 1.6, brow);
    p.line(headX + 6.2, headY - 2.4, headX + 10, headY - 3.6, 1.6, brow);
  } else if (pose.eye !== 'closed') {
    p.line(headX + 0.8, headY - 4.4, headX + 4.2, headY - 4.8, 1.3, H0[3]);
    p.line(headX + 6.4, headY - 4.8, headX + 9.8, headY - 4.2, 1.3, H0[3]);
  }
}

function drawFace(p, C, headX, headY, pose) {
  const S = C.skin;
  // Neck with collar shadow.
  p.rect(headX - 3, headY + 8, 7, 9, S[1]);
  p.rect(headX + 0.6, headY + 8, 3.4, 8, S[2]);
  p.rect(headX - 3, headY + 8, 7, 1.2, S[2]);
  // Head: soft oval with a tapered jaw and warm upper-left light.
  p.ellipse(headX, headY + 0.4, 10.4, 10.8, S[1]);
  p.poly([[headX - 8.4, headY + 4.4], [headX - 4, headY + 10.6], [headX + 1, headY + 11.6], [headX + 6, headY + 9.4], [headX + 8.6, headY + 3.4], [headX + 4, headY + 8.6], [headX - 3, headY + 8]], S[1]);
  p.ellipse(headX - 0.8, headY - 0.8, 9.6, 9, S[0]);
  p.poly([[headX - 8.6, headY + 1.6], [headX - 5.6, headY + 7.6], [headX - 1, headY + 10.2], [headX - 4.4, headY + 9], [headX - 8, headY + 5.4]], S[0]);
  // Lower-right cheek/neck shade.
  p.poly([[headX + 4, headY + 1], [headX + 9.8, headY + 0.2], [headX + 8.6, headY + 5.8], [headX + 4.6, headY + 10.2], [headX + 1.2, headY + 11.2], [headX + 3.6, headY + 6.4]], S[2]);
  // Fringe shadow across the forehead.
  p.poly([[headX - 8.6, headY - 3.2], [headX + 9.6, headY - 3.2], [headX + 9.4, headY - 1.4], [headX + 2, headY - 0.6], [headX - 4.6, headY - 1.4], [headX - 8.2, headY - 0.8]], S[2]);
  // Ear on the far left, mostly tucked under hair.
  p.ellipse(headX - 10, headY + 1.8, 2, 2.8, S[1]);
  p.px(headX - 10.4, headY + 1.6, S[2]);
  // Soft blush.
  p.rect(headX + 6.6, headY + 3.4, 2.4, 1, '#ff8f7a');
  p.px(headX + 0.4, headY + 3.6, '#ff8f7a');

  if (C.mask) {
    // Cracked porcelain mask over the face.
    p.ellipse(headX + 2.4, headY + 1.4, 8.8, 9.6, '#f6ece8');
    p.ellipse(headX + 3.2, headY + 0.8, 6.8, 7.6, '#fffaf6');
    p.poly([[headX + 6.4, headY + 6.8], [headX + 9.6, headY + 4.6], [headX + 8.2, headY + 9.6]], '#d8c2cc');
    // Cracks.
    p.line(headX - 3.6, headY - 5.8, headX - 1.2, headY - 1.6, 1.2, '#7a6f8e');
    p.line(headX - 1.2, headY - 1.6, headX - 3.2, headY + 1.6, 1, '#7a6f8e');
    p.line(headX + 7.4, headY - 5.4, headX + 5.6, headY - 2.2, 1, '#7a6f8e');
    // Hollow eyes with rose glow.
    const dark = '#1b1028';
    p.ellipse(headX + 2.2, headY + 0.6, 2.4, 1.8, dark);
    p.ellipse(headX + 7.6, headY + 0.4, 2.8, 2.1, dark);
    if (pose.eye !== 'closed') {
      p.rect(headX + 1.8, headY + 0.2, 1.6, 1.4, C.eye[2]);
      p.rect(headX + 7.2, headY + 0.2, 1.8, 1.6, C.eye[2]);
      p.px(headX + 2.2, headY + 0.4, C.eye[3]); p.px(headX + 7.6, headY + 0.4, C.eye[3]);
    } else {
      p.line(headX + 0.6, headY + 0.8, headX + 3.8, headY + 0.8, 1.2, C.eye[2]);
      p.line(headX + 5.4, headY + 0.8, headX + 9.4, headY + 0.4, 1.2, C.eye[2]);
    }
    // Painted vermilion tear line under the near eye.
    p.rect(headX + 7.8, headY + 3.2, 1.2, 3.4, '#ff5a6e');
    p.px(headX + 8, headY + 6.8, '#ff5a6e');
    // Small mouth mark.
    p.rect(headX + 3.4, headY + 6.4, 2.6, 1, '#8a6f8e');
    if (pose.mouth === 'open') p.rect(headX + 3.2, headY + 6.2, 3, 2, dark);
    return;
  }

  // Eyes (3/4 facing right): far eye smaller, near eye larger and brighter.
  const ex1 = headX + 2.2, ex2 = headX + 7.4;
  if (pose.eye === 'closed') {
    p.line(ex1 - 2.2, headY + 0.8, ex1 + 1.6, headY + 1.8, 1.6, PAL.ink1);
    p.line(ex2 - 2.8, headY + 1.8, ex2 + 2.2, headY + 0.6, 1.6, PAL.ink1);
    p.line(ex2 + 2.2, headY + 0.6, ex2 + 3.4, headY + 0.2, 1.2, PAL.ink1);
    p.px(ex1 - 2.2, headY + 0.6, PAL.ink1);
  } else {
    const fierce = pose.eye === 'fierce';
    for (const [ex, wid, hh, top, farEye] of [
      [ex1, 2.1, fierce ? 4.2 : 4.0, headY - (fierce ? 2.8 : 2.5), true],
      [ex2, 3.0, fierce ? 5.0 : 4.8, headY - (fierce ? 3.1 : 2.7), false],
    ]) {
      const cy = top + hh / 2;
      // Sclera
      p.ellipse(ex, cy, wid + 0.4, hh / 2 + 0.4, PAL.paper);
      // Iris (base + lower glow + dark upper rim)
      p.ellipse(ex + 0.35, cy + 0.25, wid - 0.15, hh / 2 - 0.1, C.eye[1]);
      p.ellipse(ex + 0.35, cy + hh * 0.24, wid - 0.7, hh * 0.22, C.eye[2]);
      p.ellipse(ex + 0.35, cy - hh * 0.14, wid - 0.6, hh * 0.2, C.eye[0]);
      // Pupil
      p.ellipse(ex + 0.45, cy + 0.3, 1.15, Math.max(1.3, hh / 2 - 1.35), C.eye[0]);
      // Highlights: big top-left and small lower-right
      p.rect(ex - wid + 0.8, top + 0.9, 1.8, 1.8, PAL.paper);
      p.px(ex + wid * 0.55, top + hh - 1.2, PAL.paper);
      if (!farEye) p.px(ex - wid + 2.4, top + 2.4, C.eye[3]);
      // Upper lash, heavier at the outer corner with a flick
      p.line(ex - wid - 0.4, top + 0.4, ex + wid + (fierce ? 0.8 : 0.6), top - (fierce ? 0.9 : 0.2), 1.7, PAL.ink1);
      if (!fierce) {
        p.px(ex + wid + 1.2, top - 0.6, PAL.ink1);
        p.px(ex - wid - 1, top + 0.1, PAL.ink1);
      } else {
        p.line(ex - wid - 0.6, top + 1.2, ex + wid + 1, top - 1.2, 2, PAL.ink1);
      }
      // Lower lid hint
      if (!fierce) p.line(ex - wid + 0.6, top + hh + 0.3, ex + wid - 0.6, top + hh + 0.2, 0.9, C.skin[2]);
    }
  }
  // Nose and mouth.
  p.px(headX + 5, headY + 4.4, C.skin[2]);
  p.px(headX + 4.4, headY + 4.9, C.skin[1]);
  if (pose.mouth === 'open') {
    p.ellipse(headX + 4.6, headY + 7.6, 2, 1.7, '#5e1028');
    p.rect(headX + 3.6, headY + 6.4, 2.2, 1, PAL.paper);
    p.rect(headX + 4, headY + 8.4, 1.8, 0.8, '#ff8f7a');
  } else if (pose.mouth === 'grit') {
    p.rect(headX + 2.6, headY + 6.8, 4.4, 1.6, '#5e1028');
    p.rect(headX + 2.8, headY + 6.9, 4, 0.9, PAL.paper);
    p.rect(headX + 4.8, headY + 6.9, 0.6, 0.9, C.skin[1]);
  } else {
    p.rect(headX + 3.4, headY + 7.2, 2.4, 1, C.skin[2]);
    p.rect(headX + 3.8, headY + 8, 1.8, 0.7, C.skin[1]);
  }
}

function drawPonytail(p, C, root, pose) {
  const H0 = C.hair;
  const sway = pose.sway || 0;
  const wind = pose.wind || 0;
  const rb = pose.ribbon || 0;
  let p1, p2, p3;
  if (pose.tail === 'back' || pose.tail === 'whip') {
    const up = pose.tail === 'whip' ? 15 : 3;
    p1 = [root[0] - 12, root[1] - 4 - wind * 1.6];
    p2 = [root[0] - 25 - wind * 4, root[1] + 3 - up * 0.3 + sway];
    p3 = [root[0] - 34 - wind * 5, root[1] + (pose.tail === 'whip' ? -8 : 15) - up * 0.5 + sway * 1.8 - rb * 1.5];
  } else {
    p1 = [root[0] - 10, root[1] + 1];
    p2 = [root[0] - 17 + sway, root[1] + 15];
    p3 = [root[0] - 13 + sway * 2, root[1] + 29 - rb];
  }
  const pts = cubic(root, p1, p2, p3, 12);
  // Deep under-shadow.
  drawTaperCurve(p, pts.map(([x, y]) => [x + 1.4, y + 1.8]), 11.5, 2, H0[4]);
  // Main mass.
  drawTaperCurve(p, pts, 12, 2.8, H0[3]);
  // Mid-tone upper body of the tail.
  drawTaperCurve(p, pts.slice(0, 10).map(([x, y], i) => [x - 1.4, y - 1.8 - i * 0.25]), 9.4, 3.2, H0[2]);
  // Broad light ribbon.
  drawTaperCurve(p, pts.slice(0, 8).map(([x, y], i) => [x - 2.4, y - 3.2 - i * 0.4]), 5.6, 1.8, H0[1]);
  // Top glint.
  drawTaperCurve(p, pts.slice(0, 5).map(([x, y], i) => [x - 3, y - 3.6 - i * 0.3]), 2.6, 1, H0[0]);
  // Forked tips: two thin strands peeling off the end.
  const tip = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const dx = tip[0] - prev[0], dy = tip[1] - prev[1];
  const dl = Math.hypot(dx, dy) || 1;
  const fx1 = Math.max(5, tip[0] + dx / dl * 6 - dy / dl * 4), fy1 = tip[1] + dy / dl * 6 + dx / dl * 4;
  const fx2 = Math.max(5, tip[0] + dx / dl * 5 + dy / dl * 5), fy2 = tip[1] + dy / dl * 5 - dx / dl * 5;
  p.taper(tip[0], tip[1], fx1, fy1, 2.6, 0.8, H0[2]);
  p.taper(tip[0] - 1, tip[1] - 1, fx2, fy2, 2.2, 0.8, H0[3]);
  // Strand separation lines near the root.
  p.line(root[0] - 5, root[1] + 1, root[0] - 11, root[1] + 4 + sway * 0.4, 1, H0[4]);
  p.line(root[0] - 4, root[1] - 2, root[0] - 13, root[1] - 1 + sway * 0.3, 1, H0[1]);
  // Hair tie knot at the root.
  p.ellipse(root[0] - 1.6, root[1], 3.4, 3.6, C.ribbon[1]);
  p.ellipse(root[0] - 2.2, root[1] - 0.8, 1.8, 1.8, C.ribbon[0]);
  p.ellipse(root[0] - 1.2, root[1] + 1.3, 1.5, 1.4, C.ribbon[2]);
}

function drawRibbon(p, C, headX, headY, pose) {
  const R = C.ribbon;
  const rx = headX - 8.4, ry = headY - 11.4;
  // Bow loops.
  p.poly([[rx, ry], [rx - 8, ry - 6.4], [rx - 10.4, ry - 0.6], [rx - 2.4, ry + 2.4]], R[1]);
  p.poly([[rx, ry], [rx - 6.6, ry - 5], [rx - 7.6, ry - 1.4], [rx - 2, ry + 0.8]], R[0]);
  p.poly([[rx - 1, ry + 0.6], [rx + 5.4, ry - 4.6], [rx + 7.2, ry + 0.8], [rx + 1.2, ry + 3]], R[1]);
  p.poly([[rx - 1, ry + 0.6], [rx + 3.8, ry - 3], [rx + 4.8, ry - 0.2], [rx + 0.8, ry + 1.6]], R[2]);
  // Knot.
  p.ellipse(rx - 0.6, ry + 0.8, 2.8, 2.8, R[2]);
  p.ellipse(rx - 1.2, ry + 0.2, 1.6, 1.6, R[1]);
  p.px(rx - 1.6, ry - 0.4, R[0]);
}

function drawLeg(p, C, cx, hipY, footOffset, lift, far, pose) {
  const hx = cx + (far ? -4 : 3);
  const hy = hipY;
  const fx = cx + footOffset;
  const fy = GY - lift;
  const ankleY = fy - 6;
  const kx = (hx + fx) / 2 + (far ? -1.6 : 1.6);
  const ky = (hy + ankleY) / 2;
  const K = C.hakama;
  const base = far ? K[2] : K[1];
  const shade = far ? K[3] : K[2];
  const deep = far ? K[3] : K[3];
  const hi = far ? K[2] : K[0];
  // Wide hakama leg: hip -> knee -> ankle cuff.
  p.poly([[hx - 7.4, hy], [hx + 7.4, hy], [kx + 7.6, ky], [fx + 5, ankleY], [fx - 5, ankleY], [kx - 7.2, ky]], base);
  // Inner/back shade.
  p.poly([[hx - 1.6, hy], [hx + 7.4, hy], [kx + 7.6, ky], [fx + 5, ankleY], [fx + 1.2, ankleY], [kx + 2, ky]], shade);
  // Deep crease on the far edge.
  p.poly([[hx + 4.6, hy], [hx + 7.4, hy], [kx + 7.6, ky], [fx + 5, ankleY], [fx + 3.6, ankleY], [kx + 5.4, ky]], deep);
  // Pleat highlight along the front of the near leg.
  if (!far) {
    p.line(hx - 4.4, hy + 3, kx - 3.6, ky + 1, 1.5, hi);
    p.line(kx - 3.6, ky + 1, fx - 2.6, ankleY - 2, 1.2, hi);
    p.line(hx - 0.8, hy + 5, kx + 0.4, ky, 1, shade);
  } else {
    p.line(hx - 3.6, hy + 4, kx - 3, ky + 1, 1, base);
  }
  // Hem cuff line.
  p.line(fx - 5, ankleY - 1, fx + 5, ankleY - 1, 1.2, deep);
  // Foot: white tabi + zori sandal with red strap.
  const B = C.boot;
  p.poly([[fx - 5, ankleY - 1], [fx + 4.6, ankleY - 1], [fx + 5.6, fy - 4], [fx + 12, fy - 2.6], [fx + 11, fy], [fx - 6, fy], [fx - 6.4, fy - 3]], far ? B[2] : B[1]);
  p.poly([[fx - 5, ankleY - 1], [fx + 4, ankleY - 1], [fx + 4.6, fy - 4.6], [fx - 4.4, fy - 4.2]], far ? B[1] : B[0]);
  p.line(fx + 2, ankleY, fx + 6.2, fy - 4.6, 1.2, far ? B[3] : B[2]);
  // Sandal sole.
  p.rect(fx - 6, fy - 1, 18, 2.2, far ? PAL.ink1 : '#4c3a2e');
  p.rect(fx - 5, fy + 0.6, 16, 1, '#2a1e1c');
  // Red strap V.
  p.line(fx - 1, fy - 4.4, fx + 3.6, fy - 1.4, 1.4, C.ribbon[2]);
  p.line(fx + 3.6, fy - 1.4, fx + 8, fy - 3.2, 1.4, C.ribbon[1]);
  // Toe split hint.
  p.px(fx + 8, fy - 1.4, far ? B[3] : B[2]);
}

function drawArm(p, C, sh, hand, far, pose, sleeveLen = 1) {
  const dx = hand[0] - sh[0], dy = hand[1] - sh[1];
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l, uy = dy / l;
  const nx = -uy, ny = ux;
  const bend = (pose.backSwing || 0) * (far ? -0.6 : 0.2) + (far ? 3 : -2);
  const ex = sh[0] + dx * 0.52 + nx * bend * 0.6;
  const ey = sh[1] + dy * 0.52 + ny * bend * 0.6 + 2;
  const cuffX = hand[0] - ux * 4.6, cuffY = hand[1] - uy * 4.6;
  const base = far ? C.coat[2] : C.coat[1];
  const shade = far ? C.coat[3] : C.coat[2];
  const deep = far ? C.coat[4] : C.coat[3];
  const hi = far ? C.coat[1] : C.coat[0];
  // Bell sleeve silhouette polygon: shoulder top -> elbow top -> cuff top -> cuff bottom -> hanging sleeve bag -> elbow bottom -> shoulder bottom.
  const top = (a, b, w) => [a[0] - nx * w + (b[0] - a[0]) * 0.1, a[1] - ny * w + (b[1] - a[1]) * 0.1];
  const bot = (a, b, w) => [a[0] + nx * w + (b[0] - a[0]) * 0.1, a[1] + ny * w + (b[1] - a[1]) * 0.1];
  const shTop = [sh[0] - nx * 5.4 - ux * 2, sh[1] - ny * 5.4 - uy * 2];
  const shBot = [sh[0] + nx * 6.2 - ux * 2, sh[1] + ny * 6.2 - uy * 2];
  const elTop = [ex - nx * 7.4, ey - ny * 7.4];
  const elBot = [ex + nx * 8.2, ey + ny * 8.2];
  const bag = [ex + nx * 8.6 - ux * 5 + 0, ey + ny * 8.6 + 6];
  const cuTop = [cuffX - nx * 4.8, cuffY - ny * 4.8];
  const cuBot = [cuffX + nx * 4.8, cuffY + ny * 4.8];
  p.poly([shTop, elTop, cuTop, cuBot, bag, elBot, shBot], base);
  // Lower sleeve shade.
  p.poly([elTop, [ex + nx * 1.2, ey + ny * 1.2], cuTop, cuBot, bag, elBot], shade);
  p.poly([bag, cuBot, [cuffX + nx * 3.2, cuffY + ny * 3.2 + 2], [bag[0] + 1.5, bag[1] + 1]], deep);
  // Top light strip.
  if (!far) {
    p.poly([shTop, elTop, cuTop, [cuffX - nx * 2.6, cuffY - ny * 2.6], [ex - nx * 4, ey - ny * 4 + 1], [sh[0] - nx * 2.6 - ux * 2, sh[1] - ny * 2.6 - uy * 2]], hi);
  } else {
    p.line(shTop[0] + 1, shTop[1] + 1, elTop[0] - 1, elTop[1] - 1, 1.4, hi);
  }
  // Cuff lining band.
  const backX = -ux, backY = -uy;
  p.poly([[cuTop[0], cuTop[1]], [cuBot[0], cuBot[1]], [cuBot[0] + backX * 3.4, cuBot[1] + backY * 3.4], [cuTop[0] + backX * 3.4, cuTop[1] + backY * 3.4]], C.trim[1]);
  p.poly([[cuTop[0] + backX * 1.2, cuTop[1] + backY * 1.2], [cuBot[0] + backX * 1.2, cuBot[1] + backY * 1.2], [cuBot[0] + backX * 3.4, cuBot[1] + backY * 3.4], [cuTop[0] + backX * 3.4, cuTop[1] + backY * 3.4]], C.trim[0]);
  // Inner sleeve crease.
  p.line(ex + nx * 1.4, ey + ny * 1.4, cuffX + nx * 1, cuffY + ny * 1, 1.1, deep);
  // Shoulder crest (sakura petal dot) on the outer sleeve, near arm only.
  if (!far) {
    const mx = (sh[0] + ex) / 2 - nx * 3.2, my = (sh[1] + ey) / 2 - ny * 3.2 - 1;
    p.ellipse(mx, my, 2.6, 2.6, C.crest);
    p.ellipse(mx, my, 1.2, 1.2, C.coat[2]);
    p.px(mx - 1.8, my - 1.8, C.crest); p.px(mx + 1.8, my + 1.8, C.crest);
  }
  // Fist, with knuckle shading.
  p.ellipse(hand[0], hand[1], 3.9, 3.7, far ? C.skin[2] : C.skin[1]);
  p.ellipse(hand[0] - 0.6, hand[1] - 0.9, 2.6, 2.2, far ? C.skin[1] : C.skin[0]);
  p.line(hand[0] + 0.4, hand[1] - 1.4, hand[0] + 0.8, hand[1] + 1.6, 1, C.skin[2]);
}

function drawKatana(p, C, hand, sa, len, bend) {
  const dx = Math.cos(sa), dy = Math.sin(sa);
  const nx = -dy, ny = dx;
  const hx = hand[0], hy = hand[1];
  // Wrapped grip behind the hand, with gold diamond wrap.
  const gx = hx - dx * 8.6, gy = hy - dy * 8.6;
  p.taper(gx, gy, hx, hy, 4.8, 4.4, C.coat[4]);
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    const wx = gx + (hx - gx) * t, wy = gy + (hy - gy) * t;
    p.px(wx + nx * 1.2, wy + ny * 1.2, C.gold[1]);
    p.px(wx - nx * 1.2, wy - ny * 1.2, C.gold[2]);
  }
  // Pommel cap.
  p.ellipse(gx - dx * 0.8, gy - dy * 0.8, 2.6, 2.6, C.gold[2]);
  p.ellipse(gx - dx * 1.4, gy - dy * 1.4, 1.4, 1.4, C.gold[0]);
  // Tsuba: gold guard with an open centre.
  p.ellipse(hx + dx * 2.2, hy + dy * 2.2, 5.8, 5.8, C.gold[2]);
  p.ring(hx + dx * 2.2, hy + dy * 2.2, 4.6, 4.6, 1.4, C.gold[1]);
  p.ellipse(hx + dx * 2.2, hy + dy * 2.2, 2.2, 2.2, C.coat[4]);
  p.ellipse(hx + dx * 1.4, hy + dy * 1.4, 1.1, 1.1, C.gold[0]);
  // Curved blade: spine, mid, bright edge.
  const baseX = hx + dx * 4.2, baseY = hy + dy * 4.2;
  const tipX = baseX + dx * len, tipY = baseY + dy * len;
  const midX = (baseX + tipX) / 2 + nx * bend, midY = (baseY + tipY) / 2 + ny * bend;
  const wBase = 3.9;
  const spine = [[baseX + nx * wBase, baseY + ny * wBase], [midX + nx * wBase * 0.92, midY + ny * wBase * 0.92], [tipX, tipY]];
  const edge = [[tipX - dx * 2.4, tipY - dy * 2.4], [midX - nx * wBase * 0.55, midY - ny * wBase * 0.55], [baseX - nx * wBase * 0.68, baseY - ny * wBase * 0.68]];
  p.poly([spine[0], spine[1], spine[2], edge[0], edge[1], edge[2]], C.blade[2]);
  // Upper bevel (mid tone) and white edge.
  p.poly([spine[0], spine[1], spine[2], [midX + nx * 0.2, midY + ny * 0.2], [baseX + nx * 0.4, baseY + ny * 0.4]], C.blade[1]);
  p.poly([[midX - nx * wBase * 0.1, midY - ny * wBase * 0.1], [tipX - dx * 2.4, tipY - dy * 2.4], edge[1], edge[0], [midX - nx * wBase * 0.5, midY - ny * wBase * 0.5]], C.blade[2]);
  p.poly([[baseX - nx * wBase * 0.62, baseY - ny * wBase * 0.62], [midX - nx * wBase * 0.5, midY - ny * wBase * 0.5], [midX - nx * (wBase * 0.5 - 1.5), midY - ny * (wBase * 0.5 - 1.5)], [baseX - nx * (wBase * 0.62 - 1.4), baseY - ny * (wBase * 0.62 - 1.4)]], C.blade[0]);
  // Dark back ridge.
  p.line(spine[0][0], spine[0][1], spine[1][0], spine[1][1], 1.2, C.blade[3]);
  p.line(spine[1][0], spine[1][1], spine[2][0], spine[2][1], 1, C.blade[3]);
  // Hamon glint + a tiny sparkle near the guard.
  p.line(baseX + dx * 4 - nx * 0.4, baseY + dy * 4 - ny * 0.4, baseX + dx * 10 - nx * 0.6, baseY + dy * 10 - ny * 0.6, 1, PAL.paper);
  p.px(baseX + dx * 8 + nx * 1.6, baseY + dy * 8 + ny * 1.6, PAL.paper);
}

function drawChain(p, C, hand, sa, len, curl, pose) {
  const dx = Math.cos(sa), dy = Math.sin(sa);
  const nx = -dy, ny = dx;
  const hx = hand[0], hy = hand[1];
  // Lacquer handle with jade caps.
  const gx = hx - dx * 8.4, gy = hy - dy * 8.4;
  p.taper(gx, gy, hx, hy, 4.8, 4.4, C.coat[4]);
  p.line(gx, gy, hx, hy, 1.4, C.lining[2]);
  p.ellipse(gx - dx, gy - dy, 2.6, 2.6, C.gold[2]);
  p.ellipse(gx - dx * 1.6, gy - dy * 1.6, 1.2, 1.2, C.gold[0]);
  p.ellipse(hx + dx * 2, hy + dy * 2, 5.2, 5.2, C.gold[1]);
  p.ellipse(hx + dx * 2, hy + dy * 2, 2.4, 2.4, C.coat[4]);
  // Curving ink whip.
  const p0 = [hx + dx * 4, hy + dy * 4];
  const tip = [hx + dx * len, hy + dy * len];
  const p1 = [hx + dx * len * 0.35 + nx * curl * 0.5, hy + dy * len * 0.35 + ny * curl * 0.5];
  const p2 = [hx + dx * len * 0.75 + nx * curl * 1.1, hy + dy * len * 0.75 + ny * curl * 1.1 - 4];
  const pts = cubic(p0, p1, p2, tip, 12);
  // Ink smoke wake under the chain.
  drawTaperCurve(p, pts.map(([x, y]) => [x + 1.2, y + 2]), 6.4, 1.4, C.blade[4]);
  // Chain body: alternating dark steel and jade glow.
  drawTaperCurve(p, pts, 5.6, 1.8, PAL.steel1);
  drawTaperCurve(p, pts.map(([x, y], i) => [x - 0.5, y - 0.9 - i * 0.1]), 3.6, 1.2, C.blade[1]);
  drawTaperCurve(p, pts.map(([x, y], i) => [x - 0.9, y - 1.2 - i * 0.1]), 1.6, 0.7, C.blade[0]);
  // Individual dark links for a chain read.
  for (let i = 1; i < pts.length - 1; i++) {
    const q = pts[i];
    if (i % 2 === 0) p.ellipse(q[0] + 0.6, q[1] + 0.8, 2.1, 2.1, C.blade[3]);
    else p.ellipse(q[0] - 0.4, q[1] - 0.6, 1.8, 1.8, C.blade[2]);
    if (i % 3 === 0) p.px(q[0] - 1, q[1] - 1.4, C.blade[0]);
  }
  // Ink droplets shedding off the curve.
  for (const i of [4, 7, 9]) {
    const q = pts[i];
    p.ellipse(q[0] + 3.2, q[1] + 5, 1.8, 1.4, C.blade[4]);
    p.px(q[0] + 2.6, q[1] + 4.4, C.blade[2]);
  }
  // Tip: a curved sickle hook glowing jade.
  const tx = tip[0], ty = tip[1];
  const ux2 = tx - p2[0], uy2 = ty - p2[1];
  const ul = Math.hypot(ux2, uy2) || 1;
  const tdx = ux2 / ul, tdy = uy2 / ul;
  const tpx = -tdy, tpy = tdx;
  const hook = [
    [tx - tdx * 4 + tpx * 2.2, ty - tdy * 4 + tpy * 2.2],
    [tx + tdx * 8 + tpx * 5, ty + tdy * 8 + tpy * 5],
    [tx + tdx * 16 - tpx * 1, ty + tdy * 16 - tpy * 1],
    [tx + tdx * 10 - tpx * 2.4, ty + tdy * 10 - tpy * 2.4],
    [tx + tdx * 3 - tpx * 1.4, ty + tdy * 3 - tpy * 1.4],
    [tx + tdx * 12 + tpx * 1.4, ty + tdy * 12 + tpy * 1.4],
    [tx + tdx * 6 + tpx * 2.2, ty + tdy * 6 + tpy * 2.2],
  ];
  p.poly(hook, C.blade[2]);
  p.poly([
    [tx - tdx * 4 + tpx * 2.2, ty - tdy * 4 + tpy * 2.2],
    [tx + tdx * 8 + tpx * 5, ty + tdy * 8 + tpy * 5],
    [tx + tdx * 15 - tpx * 0.4, ty + tdy * 15 - tpy * 0.4],
    [tx + tdx * 9 + tpx * 2.4, ty + tdy * 9 + tpy * 2.4],
  ], C.blade[1]);
  p.line(tx - tdx * 2 + tpx * 3, ty - tdy * 2 + tpy * 3, tx + tdx * 8 + tpx * 4.6, ty + tdy * 8 + tpy * 4.6, 1.4, C.blade[0]);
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
  const hipY = 69 + pose.bob + Math.round(pose.crouch * 0.4);
  const tx = cx + lean;
  const shNear = [cx + 7 + lean, 52 + bob];
  const shFar = [cx - 7 + lean, 54 + bob];
  const hand = [cx + pose.handX, GY + pose.handY];
  const wind = pose.wind || 0;

  // Haori tails streaming behind the hips when moving or swinging.
  if (wind > 0.6) {
    const w = wind;
    p.poly([[cx - 9 + lean, 63 + bob], [cx - 20 - w * 7, 72 + bob - w * 2 + pose.sway], [cx - 27 - w * 8, 87 + bob + pose.sway * 2], [cx - 13 + lean, 77 + bob]], C.coat[3]);
    p.poly([[cx - 7 + lean, 66 + bob], [cx - 15 - w * 6, 77 + bob + pose.sway], [cx - 17 - w * 4, 89 + bob + pose.sway * 2], [cx - 10 + lean, 80 + bob]], C.coat[4]);
    p.line(cx - 10 + lean, 68 + bob, cx - 22 - w * 7, 82 + bob + pose.sway * 1.4, 1.2, C.lining[1]);
  }

  // Back hair ribbon tails, ponytail, far arm.
  drawRibbonTails(p, C, tx - 6, 25 + bob, pose);
  drawPonytail(p, C, [cx - 4 + lean, 26 + bob], pose);
  drawArm(p, C, shFar, [cx + pose.offX + lean, GY + pose.offY + bob], true, pose);

  // Legs (far first).
  drawLeg(p, C, cx + lean * 0.35, hipY, pose.back, pose.backLift, true, pose);
  drawLeg(p, C, cx + lean * 0.35, hipY, pose.front, pose.frontLift, false, pose);

  // Hakama waist and pleated front.
  p.poly([[tx - 12, hipY - 7], [tx + 13, hipY - 7], [tx + 16.4, hipY + 10], [tx + 4, hipY + 13.4], [tx - 12.4, hipY + 10]], C.hakama[1]);
  p.poly([[tx + 3.4, hipY - 7], [tx + 13, hipY - 7], [tx + 16.4, hipY + 10], [tx + 5.6, hipY + 12.6]], C.hakama[2]);
  p.poly([[tx + 9.6, hipY - 6.6], [tx + 13, hipY - 7], [tx + 16.4, hipY + 10], [tx + 12, hipY + 11.4]], C.hakama[3]);
  // Pleat lines + highlights.
  p.line(tx - 5.4, hipY + 1, tx - 7.4, hipY + 10.4, 1.3, C.hakama[2]);
  p.line(tx + 0.6, hipY + 2, tx + 0.2, hipY + 11.4, 1.3, C.hakama[2]);
  p.line(tx + 7, hipY + 2, tx + 8.4, hipY + 10.4, 1.3, C.hakama[3]);
  p.line(tx - 9.6, hipY, tx - 10.6, hipY + 8.4, 1.4, C.hakama[0]);

  // Torso haori.
  p.poly([[tx - 13, 48 + bob], [tx + 7.4, 45 + bob], [tx + 16, 53 + bob], [tx + 15, 70 + bob], [tx + 4, 75 + bob], [tx - 13, 71 + bob]], C.coat[1]);
  // Lit chest/shoulder.
  p.poly([[tx - 12.6, 48.4 + bob], [tx - 2.6, 46.4 + bob], [tx + 2.6, 55 + bob], [tx - 2, 68 + bob], [tx - 10.4, 67 + bob]], C.coat[0]);
  p.poly([[tx - 10.6, 50 + bob], [tx - 4.4, 47.6 + bob], [tx - 2.4, 56 + bob], [tx - 7, 60 + bob]], C.coat[1]);
  // Shade side + deep fold.
  p.poly([[tx + 4.4, 47.4 + bob], [tx + 16, 53 + bob], [tx + 15, 70 + bob], [tx + 4, 75 + bob], [tx + 2.4, 65 + bob]], C.coat[2]);
  p.poly([[tx + 10.4, 55 + bob], [tx + 16, 53.4 + bob], [tx + 15, 70 + bob], [tx + 8.6, 73.4 + bob]], C.coat[3]);
  p.line(tx + 12.6, 57 + bob, tx + 12, 69 + bob, 1.2, C.coat[4]);
  // Gold hem band.
  p.rect(tx - 12.8, 70 + bob, 27.6, 2, C.gold[2]);
  p.rect(tx - 12.8, 70 + bob, 27.6, 0.8, C.gold[0]);
  p.rect(tx - 11.6, 72 + bob, 26, 1.4, C.coat[4]);
  // Crossed under-collar (cream V over dark inner robe).
  p.poly([[tx - 4.6, 44 + bob], [tx + 3.4, 44 + bob], [tx + 1.2, 59 + bob], [tx - 1.6, 59 + bob]], C.coat[4]);
  p.poly([[tx - 4.6, 44 + bob], [tx - 1.8, 44 + bob], [tx + 2, 58 + bob], [tx + 0.6, 60 + bob]], C.trim[0]);
  p.poly([[tx + 3.2, 44 + bob], [tx + 9.2, 48.6 + bob], [tx + 4, 62 + bob], [tx + 1.2, 59 + bob], [tx + 5.4, 52 + bob]], C.trim[1]);
  p.line(tx + 2.2, 46 + bob, tx + 3.6, 57 + bob, 1, C.trim[1]);
  // Obi sash with cord and knot.
  p.rect(tx - 12.6, 64.4 + bob, 27.2, 4.6, C.ribbon[1]);
  p.rect(tx - 12.6, 64.4 + bob, 27.2, 1.2, C.ribbon[0]);
  p.rect(tx - 12.6, 68 + bob, 27.2, 1, C.ribbon[2]);
  p.rect(tx - 3.2, 63.4 + bob, 6.2, 6.8, C.gold[1]);
  p.rect(tx - 2.4, 64.2 + bob, 4.6, 5.2, C.gold[0]);
  p.rect(tx - 0.6, 65 + bob, 1.6, 3.6, C.gold[2]);
  // Cord loop hanging from the knot.
  p.line(tx - 2.6, 69 + bob, tx - 4.4, 74 + bob, 1.2, C.gold[2]);
  p.line(tx + 2.8, 69 + bob, tx + 4, 73 + bob, 1.2, C.gold[2]);
  // Shoulder crest near the collar.
  p.ellipse(tx + 8.6, 51.6 + bob, 2.6, 2.6, C.crest);
  p.ellipse(tx + 8.6, 51.6 + bob, 1.3, 1.3, C.coat[2]);

  // Head: back hair -> face -> fringe / side locks -> bow.
  const headX = tx + 1.6;
  const headY = 32 + bob;
  drawHairBack(p, C, headX, headY);
  drawFace(p, C, headX, headY, pose);
  drawHairFront(p, C, headX, headY, pose);
  drawRibbon(p, C, headX, headY, pose);

  // Front arm and weapon.
  drawArm(p, C, shNear, hand, false, pose);
  const sa = pose.sa;
  if (C.weapon === 'katana') drawKatana(p, C, hand, sa, pose.len, pose.bladeBend);
  else drawChain(p, C, hand, sa, pose.len, pose.curl, pose);

  // Ink outline.
  p.outline(INK, true);
  // Moonlit rim light on the upper-left edges of hair, coat and blade.
  p.shade((x, y, d) => {
    if (x === 0 || y === 0) return false;
    const i = (y * W + x) * 4;
    const up = ((y - 1) * W + x) * 4, left = (y * W + x - 1) * 4;
    if (d[up + 3] !== 0 && d[left + 3] !== 0) return false;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    // Only cool/light materials catch moonlight.
    return (b > 140 && g > 120) || (r > 215 && g > 205 && b > 195);
  }, '#ffffff');
  // Soft ground contact darkening at the hem of the hakama.
  p.shade((x, y, d) => y >= GY - 6 && y <= GY - 2 && x > cx - 12 && x < cx + 24, C.hakama[3]);

  return { canvas: p.canvas, ax: CX, ay: GY };
}

function drawRibbonTails(p, C, rx, ry, pose) {
  const R = C.ribbon;
  const droop = pose.ribbon || 0;
  const wind = pose.wind || 0;
  const t1 = cubic([rx - 1, ry + 2], [rx - 9, ry + 3 + droop], [rx - 13 - wind * 3, ry + 13 + droop], [rx - 9 - wind * 5.5, ry + 23 + droop], 6);
  drawTaperCurve(p, t1, 4.6, 1.2, R[2]);
  drawTaperCurve(p, t1.map(([x, y]) => [x - 0.8, y - 0.8]), 2.6, 0.8, R[1]);
  const t2 = cubic([rx + 1, ry + 1], [rx - 4, ry + 5], [rx - 4 - wind * 2, ry + 12], [rx - 1 - wind * 3, ry + 18 + droop], 5);
  drawTaperCurve(p, t2, 3.4, 1, R[2]);
  drawTaperCurve(p, t2.map(([x, y]) => [x - 0.4, y - 0.6]), 1.8, 0.7, R[1]);
}

// ---------------------------------------------------------------------------
// Generated character art (4.3): transparent 224x144 PNG poses cut from
// Bing Image Creator output (silver-haired shrine maiden, crimson haori,
// indigo hakama, katana). Registered by main.js before the first render; if
// the files are absent (?noart) buildHinaAnimSet falls back to the vector
// Pen strips below.
// ---------------------------------------------------------------------------

const HERO_W = 224, HERO_H = 144, HERO_AX = 104, HERO_AY = 138;
const HERO_IMG = {};
const THIEF_IMG = {};

export function registerHeroPose(name, img) {
  if (img && img.width > 0) HERO_IMG[name] = img;
}
export function registerThiefPose(name, img) {
  if (img && img.width > 0) THIEF_IMG[name] = img;
}

export function hasGeneratedHeroArt() { return Boolean(HERO_IMG.base); }

function heroFrameFromImage(img) {
  const c = document.createElement('canvas');
  c.width = HERO_W; c.height = HERO_H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0);
  // Normalize every generated pose to the same foot pivot. Raw cutouts drift
  // 15-25 px horizontally depending on pose (run left, slash/lunge right);
  // without this the character teleports between drawings mid-attack.
  try {
    const data = g.getImageData(0, 0, HERO_W, HERO_H).data;
    let x0 = HERO_W, x1 = -1, y0 = HERO_H, y1 = -1;
    for (let y = 0; y < HERO_H; y++) {
      for (let x = 0; x < HERO_W; x++) {
        if (data[(y * HERO_W + x) * 4 + 3] > 40) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 >= x0 && y1 >= y0) {
      const row0 = y0 + Math.floor((y1 - y0) * 0.8);
      let sx = 0, sw = 0;
      for (let y = row0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (data[(y * HERO_W + x) * 4 + 3] > 40) { sx += x; sw++; }
        }
      }
      const footX = sw ? sx / sw : (x0 + x1) / 2;
      const dx = Math.round(HERO_AX - footX);
      const dy = Math.round(HERO_AY - y1);
      if (dx !== 0 || dy !== 0) {
        g.clearRect(0, 0, HERO_W, HERO_H);
        g.drawImage(img, dx, dy);
      }
    }
  } catch (e) { /* untrusted/blocked readback: keep original placement */ }
  return { canvas: c, ax: HERO_AX, ay: HERO_AY };
}

function heroTransform(spr, o = {}) {
  const angle = o.angle || 0, dx = o.dx || 0, dy = o.dy || 0;
  const sx = o.sx ?? 1, sy = o.sy ?? 1;
  if (!angle && !dx && !dy && sx === 1 && sy === 1) return spr;
  const c = document.createElement('canvas');
  c.width = HERO_W; c.height = HERO_H;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.translate(HERO_AX + dx, HERO_AY + dy);
  g.rotate(angle);
  if (o.skew) g.transform(1, 0, o.skew, 1, 0, 0);
  g.scale(sx, sy);
  g.translate(-HERO_AX, -HERO_AY);
  g.drawImage(spr.canvas, 0, 0);
  return { canvas: c, ax: HERO_AX, ay: HERO_AY };
}

// Smear drawing (pixel-motion): one opaque, lightly sheared + stretched take
// of the strike pose, shown for a single beat right before contact instead of
// more in-betweens. Reads as speed, not as a soft glow or a double exposure.
function heroSmear(spr, o = {}) {
  const c = document.createElement('canvas');
  c.width = HERO_W; c.height = HERO_H;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const dx = o.dx ?? 4, dy = o.dy ?? 0, ang = o.angle ?? 0.08;
  const sx = o.sx ?? 1.1, sy = o.sy ?? 0.95, skew = o.skew ?? -0.1;
  g.save();
  g.translate(HERO_AX + dx, HERO_AY + dy);
  g.rotate(ang);
  g.transform(1, 0, skew, 1, 0, 0);
  g.scale(sx, sy);
  g.translate(-HERO_AX, -HERO_AY);
  g.drawImage(spr.canvas, 0, 0);
  g.restore();
  return { canvas: c, ax: HERO_AX, ay: HERO_AY };
}

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 1e-6) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, mx <= 0 ? 0 : d / mx, mx];
}

function hsvToRgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

// Palette swap for Ink form (indigo coat + jade trim) and the Mirror Thief
// (violet coat + rose trim + pale hair). Skin hues (20-34°) are left alone.
function recolorHeroFrame(spr, mode) {
  if (mode === 'sakura') return spr;
  const c = document.createElement('canvas');
  c.width = HERO_W; c.height = HERO_H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(spr.canvas, 0, 0);
  const id = g.getImageData(0, 0, HERO_W, HERO_H);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    let [h, s, v] = rgbToHsv(d[i], d[i + 1], d[i + 2]);
    const red = s > 0.32 && (h < 18 || h > 340);
    const gold = s > 0.32 && h >= 36 && h <= 64;
    const silver = s < 0.18 && v > 0.68;
    const skin = s > 0.12 && s < 0.46 && h > 18 && h < 36;
    if (mode === 'ink') {
      if (red) { h = 224 + (v - 0.5) * 16; s = Math.min(0.8, s * 0.95); v = Math.min(1, v * 0.9 + 0.03); }
      else if (gold) { h = 162; s = Math.max(0.35, s * 0.8); v = Math.min(1, v * 1.08 + 0.04); }
      else if (silver) { h = 208; s = 0.1; }
      else if (skin) { s *= 0.9; }
    } else if (mode === 'thief') {
      if (red) { h = 284 + (v - 0.5) * 14; s = Math.min(0.72, s * 0.9); v = Math.min(1, v * 0.9 + 0.02); }
      else if (gold) { h = 326; s = Math.min(0.82, s * 0.85); v = Math.min(1, v * 1.05 + 0.03); }
      else if (silver) { h = 286; s = 0.16; v = Math.min(1, v * 0.96 + 0.04); }
      else if (skin) { s *= 0.62; v = Math.min(1, v * 1.05 + 0.04); }
    }
    const [nr, ng, nb] = hsvToRgb(h, s, v);
    d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
  }
  g.putImageData(id, 0, 0);
  return { canvas: c, ax: HERO_AX, ay: HERO_AY };
}

function buildGeneratedHeroSet(mode) {
  const raw = {};
  if (mode === 'thief' && THIEF_IMG.base) {
    // Bespoke Mirror Thief cutouts (twin blades, mirror-shard silhouette);
    // mapped onto the shared strip builder without recoloring Hina.
    const map = {
      base: 'base', run: 'base', runB: 'dash', windup: 'base', slash: 'slash', rise: 'slash',
      cleave: 'slash', slam: 'slash', sweep: 'slash', lunge: 'slash', dash: 'dash', cast: 'cast', guard: 'base', hurt: 'base',
    };
    for (const [k, src] of Object.entries(map)) if (THIEF_IMG[src]) raw[k] = heroFrameFromImage(THIEF_IMG[src]);
  } else {
    for (const k of ['base', 'run', 'runB', 'windup', 'slash', 'rise', 'cleave', 'slam', 'sweep', 'lunge', 'followSlam', 'followCleave', 'followSweep', 'followLunge', 'dash', 'cast', 'guard', 'hurt']) {
      if (HERO_IMG[k]) raw[k] = recolorHeroFrame(heroFrameFromImage(HERO_IMG[k]), mode);
    }
  }
  if (!raw.base) return null;
  const base = raw.base;
  const runP = raw.run || base;
  const runB = raw.runB || runP;
  const windup = raw.windup || base;
  const slash = raw.slash || base;
  const rise = raw.rise || slash;
  const cleaveP = raw.cleave || slash;
  const slamP = raw.slam || slash;
  const sweepP = raw.sweep || slash;
  const lungeP = raw.lunge || slash;
  const followSlam = raw.followSlam || slamP;
  const followCleave = raw.followCleave || cleaveP;
  const spinP = sweepP;
  const followSweep = raw.followSweep || sweepP;
  const followLunge = raw.followLunge || lungeP;
  const dashP = raw.dash || runP;
  const cast = raw.cast || base;
  const guard = raw.guard || base;
  const hurtP = raw.hurt || base;
  const fx = (spr, o) => heroTransform(spr, o);

  const idle = [
    base,
    fx(base, { angle: 0.012, dy: -1 }),
    fx(base, { angle: 0.006, sx: 1.008, sy: 0.992 }),
    fx(base, { angle: -0.004 }),
    fx(base, { angle: -0.012, dy: -1 }),
    fx(base, { angle: -0.004, sx: 0.995, sy: 1.004 }),
  ];
  // Eight-frame run alternates the two generated stride poses.
  const run = [];
  for (let i = 0; i < 8; i++) {
    const ph = (i / 8) * TAU;
    const pose = i % 2 === 0 ? runP : runB;
    run.push(fx(pose, {
      angle: -0.035 + Math.sin(ph * 2) * 0.028,
      dx: Math.round(Math.sin(ph * 2) * 1.2),
      dy: -Math.round(Math.abs(Math.sin(ph)) * 2.4),
      sx: 1 + Math.max(0, -Math.cos(ph)) * 0.02,
      sy: 1 - Math.abs(Math.sin(ph)) * 0.018,
    }));
  }
  const dash = [
    fx(dashP, { angle: -0.03, sx: 1.02, sy: 0.98 }),
    fx(dashP, { angle: 0, sx: 1.045, sy: 0.955, dy: -1 }),
    fx(dashP, { angle: 0.02, sx: 1.03, sy: 0.97 }),
    fx(dashP, { angle: 0, sx: 1.01, sy: 0.99 }),
  ];
  // Generated attacks carry one opaque smear drawing right before contact.
  // Frame layout: [anticipation | SMEAR | contact(active) | carry-through | settle]
  // Horizontal strips use the horizontal drawings; vertical strips stay on
  // rising/slam poses and end on follow-through drawings (never snap to base).
  const atk1 = [
    fx(base, { angle: -0.015 }),
    fx(windup, { angle: -0.05, sx: 0.98, sy: 1.02, dy: -1 }),
    fx(windup, { angle: 0.05, dx: 2, sx: 1.03, sy: 0.97 }),
    slash,
    fx(followSweep, { angle: 0.03, dy: 1 }),
    fx(followSweep, { angle: 0.06, dx: 1, dy: 2, sx: 0.98, sy: 0.98 }),
    fx(followSweep, { angle: 0.12, dx: 1, dy: 2, sx: 0.94, sy: 0.96 }),
  ];
  const atk2 = [
    fx(base, { angle: -0.02 }),
    fx(windup, { angle: 0.04, dy: 2, sx: 0.96, sy: 1.04 }),
    fx(lungeP, { angle: -0.04, dy: 1, sx: 0.98, sy: 1.02 }),
    lungeP,
    followLunge,
    fx(followLunge, { angle: 0.06, dx: 1, dy: 1, sx: 0.98, sy: 0.98 }),
    fx(followLunge, { angle: 0.11, dx: 1, dy: 2, sx: 0.94, sy: 0.96 }),
  ];
  const atk3 = [
    fx(base, { angle: -0.03 }),
    fx(windup, { angle: -0.05, dy: -1, sx: 1.02, sy: 0.98 }),
    fx(windup, { angle: 0.04, dx: 2, sx: 1.04, sy: 0.96 }),
    sweepP,
    fx(followSweep, { angle: 0.03, dy: 1 }),
    fx(followSweep, { angle: 0.08, dx: 1, dy: 2, sx: 0.98, sy: 0.98 }),
    fx(followSweep, { angle: 0.12, dx: 2, dy: 2, sx: 0.94, sy: 0.96 }),
    fx(followSweep, { angle: 0.16, dx: 1, dy: 3, sx: 0.92, sy: 0.95 }),
    fx(followSweep, { angle: 0.2, dy: 3, sx: 0.9, sy: 0.95 }),
  ];
  const heavy = [
    base,
    fx(windup, { angle: -0.03 }),
    fx(windup, { angle: -0.08, dy: -1, sx: 1.02, sy: 0.98 }),
    fx(sweepP, { angle: -0.04, dy: -1, sx: 1.03, sy: 0.97 }),
    sweepP,
    fx(sweepP, { angle: 0.05, dx: 1, dy: 1, sx: 1.02, sy: 0.98 }),
    followSweep,
    fx(followSweep, { angle: 0.03, dy: 1, sx: 0.99, sy: 1.01 }),
    fx(followSweep, { angle: 0.07, dx: 1, dy: 2, sx: 0.96, sy: 0.99 }),
    fx(followSweep, { angle: 0.11, dx: 2, dy: 2, sx: 0.94, sy: 0.98 }),
  ];
  const cleave = [
    fx(windup, { angle: -0.02 }),
    fx(windup, { angle: 0.04, sx: 0.97, sy: 1.03 }),
    fx(spinP, { angle: -0.06, dy: 1, sx: 1.02, sy: 0.98 }),
    fx(spinP, { angle: -0.04 }),
    fx(spinP, { angle: 0.08, dx: 1, dy: 1, sx: 1.02 }),
    followCleave,
    fx(followCleave, { angle: -0.04, dx: -1, dy: 1, sx: 0.98, sy: 0.98 }),
    followSweep,
    fx(followSweep, { angle: 0.05, dx: 1, dy: 1, sx: 0.97, sy: 0.98 }),
    fx(followSweep, { angle: 0.1, dx: 1, dy: 2, sx: 0.95, sy: 0.97 }),
    fx(followSweep, { angle: 0.14, dx: 1, dy: 3, sx: 0.93, sy: 0.96 }),
  ];
  const dashatk = [
    fx(dashP, { angle: -0.02, sx: 1.02, sy: 0.98 }),
    fx(lungeP, { angle: -0.03, dx: 2, dy: -1, sx: 1.02, sy: 0.98 }),
    lungeP,
    followLunge,
    fx(followLunge, { angle: 0.04, dx: -1, dy: 1, sx: 0.97, sy: 0.99 }),
    fx(followLunge, { angle: 0.08, dy: 2, sx: 0.95, sy: 0.98 }),
  ];
  // Upward strips recover on rising poses; downward strips recover on slam
  // poses (no sideways follow-through or sandwiched unrelated poses).
  const atk1U = [
    fx(base, { angle: -0.015 }), fx(windup, { angle: -0.05, sx: 0.98, sy: 1.02, dy: -1 }),
    fx(windup, { angle: -0.02, dy: -2, sx: 1.02, sy: 0.98 }), rise,
    fx(rise, { angle: 0.03, dy: 1, sx: 0.98, sy: 0.98 }), fx(rise, { angle: 0.07, dx: 1, dy: 2, sx: 0.95, sy: 0.97 }), fx(rise, { angle: 0.1, dy: 2, sx: 0.92, sy: 0.96 }),
  ];
  const atk1D = [
    fx(base, { angle: -0.015 }), fx(windup, { angle: -0.05, sx: 0.98, sy: 1.02, dy: -1 }),
    fx(slamP, { angle: -0.03, dy: -1, sx: 1.03, sy: 0.97 }), slamP,
    fx(followSlam, { angle: 0.03, dy: 1 }), fx(followSlam, { angle: 0.06, dx: 1, sx: 0.97, sy: 0.99 }), fx(followSlam, { angle: 0.09, dy: 2, sx: 0.94, sy: 0.97 }),
  ];
  const atk2U = [
    fx(base, { angle: -0.02 }), fx(windup, { angle: 0.04, dy: 2, sx: 0.96, sy: 1.04 }),
    fx(rise, { angle: -0.04, dy: 1, sx: 0.98, sy: 1.02 }), rise,
    fx(rise, { angle: 0.02, dy: 1, sx: 0.98, sy: 0.98 }), fx(rise, { angle: 0.06, dx: 1, dy: 2, sx: 0.95, sy: 0.97 }), fx(rise, { angle: 0.09, dy: 2, sx: 0.92, sy: 0.96 }),
  ];
  const atk2D = [
    fx(base, { angle: -0.02 }), fx(windup, { angle: -0.04, dy: -1 }),
    fx(slamP, { angle: -0.03, dy: -1 }), slamP,
    fx(followSlam, { angle: 0.03, dy: 1 }), fx(followSlam, { angle: 0.06, dx: 1, sx: 0.97, sy: 0.99 }), fx(followSlam, { angle: 0.09, dy: 2, sx: 0.94, sy: 0.97 }),
  ];
  const atk3U = [
    fx(base, { angle: -0.03 }), fx(windup, { angle: -0.05, dy: -1, sx: 1.02, sy: 0.98 }),
    fx(windup, { angle: -0.02, dy: -2, sx: 1.04, sy: 0.96 }), rise,
    fx(rise, { angle: 0.02, dy: 1, sx: 0.98, sy: 0.98 }), fx(rise, { angle: 0.05, dx: 1, dy: 1, sx: 0.96, sy: 0.97 }),
    fx(rise, { angle: 0.08, dx: 1, dy: 2, sx: 0.94, sy: 0.96 }), fx(rise, { angle: 0.11, dx: 1, dy: 2, sx: 0.92, sy: 0.95 }), fx(rise, { angle: 0.14, dy: 3, sx: 0.9, sy: 0.95 }),
  ];
  const atk3D = [
    fx(base, { angle: -0.03 }), fx(windup, { angle: -0.05, dy: -1, sx: 1.02, sy: 0.98 }),
    fx(slamP, { angle: -0.04, dy: -2, sx: 1.04, sy: 0.96 }), slamP,
    fx(followSlam, { angle: 0.03, dy: 1 }), fx(followSlam, { angle: 0.08, dx: 1, dy: 2, sx: 0.98, sy: 0.98 }),
    fx(followSlam, { angle: 0.04, dx: 1, dy: 1, sx: 0.97, sy: 0.98 }), fx(followSlam, { angle: 0.08, dy: 2, sx: 0.96, sy: 0.97 }), fx(followSlam, { angle: 0.11, dy: 2, sx: 0.93, sy: 0.96 }),
  ];
  const heavyU = [
    base, fx(windup, { angle: -0.03 }), fx(windup, { angle: -0.08, dy: -1, sx: 1.02, sy: 0.98 }),
    fx(rise, { angle: -0.05, dy: 1, sx: 1.03, sy: 0.97 }), rise,
    fx(rise, { angle: 0.04, dx: 1, dy: 1, sx: 1.02, sy: 0.98 }),
    fx(rise, { angle: 0.02, dy: 1 }), fx(rise, { angle: 0.05, dx: 1, dy: 2, sx: 0.97, sy: 0.98 }), fx(rise, { angle: 0.08, dy: 2, sx: 0.95, sy: 0.97 }), fx(rise, { angle: 0.11, dx: 1, dy: 3, sx: 0.93, sy: 0.96 }),
  ];
  const heavyD = [
    base, fx(windup, { angle: -0.03 }), fx(windup, { angle: -0.08, dy: -1, sx: 1.02, sy: 0.98 }),
    fx(slamP, { angle: -0.04, dy: -1, sx: 1.03, sy: 0.97 }), slamP,
    fx(slamP, { angle: 0.04, dx: 1, dy: 1, sx: 1.02, sy: 0.98 }),
    followSlam, fx(followSlam, { angle: 0.03, dy: 1, sx: 0.99, sy: 1.01 }), fx(followSlam, { angle: 0.07, dx: 1, dy: 2, sx: 0.96, sy: 0.99 }), fx(followSlam, { angle: 0.11, dx: 2, dy: 2, sx: 0.94, sy: 0.98 }),
  ];
  const cleaveU = [
    fx(windup, { angle: -0.02 }), fx(windup, { angle: 0.04, sx: 0.97, sy: 1.03 }),
    fx(rise, { angle: -0.05, dy: 1, sx: 1.02, sy: 0.98 }), fx(rise, { angle: -0.03 }),
    fx(rise, { angle: 0.06, dy: 1, sx: 1.02, sy: 0.98 }),
    fx(rise, { angle: 0.02, dy: 1, sx: 0.98, sy: 0.98 }), fx(rise, { angle: 0.06, dx: 1, dy: 2, sx: 0.96, sy: 0.97 }),
    fx(rise, { angle: 0.09, dx: 1, dy: 2, sx: 0.94, sy: 0.97 }), fx(rise, { angle: 0.11, dy: 2, sx: 0.93, sy: 0.96 }), fx(rise, { angle: 0.13, dy: 3, sx: 0.92, sy: 0.96 }), fx(rise, { angle: 0.15, dy: 3, sx: 0.9, sy: 0.95 }),
  ];
  const cleaveD = [
    fx(windup, { angle: -0.02 }), fx(windup, { angle: 0.04, sx: 0.97, sy: 1.03 }),
    fx(slamP, { angle: -0.04, dy: -1, sx: 1.02, sy: 0.98 }), fx(slamP, { angle: -0.02 }),
    fx(slamP, { angle: 0.06, dx: 1, dy: 1, sx: 1.02, sy: 0.98 }),
    fx(followSlam, { angle: 0.03, dy: 1 }), fx(followSlam, { angle: 0.03, dx: 1, dy: 1, sx: 0.99, sy: 0.99 }),
    fx(followSlam, { angle: 0.05, dx: 1, dy: 2, sx: 0.97, sy: 0.98 }), fx(followSlam, { angle: 0.08, dx: 1, dy: 2, sx: 0.95, sy: 0.97 }),
    fx(followSlam, { angle: 0.1, dy: 2, sx: 0.94, sy: 0.97 }), fx(followSlam, { angle: 0.12, dy: 3, sx: 0.93, sy: 0.96 }),
  ];
  const dashatkU = [
    fx(dashP, { angle: -0.02, sx: 1.02, sy: 0.98 }), fx(rise, { angle: -0.03, dy: 1, sx: 1.02, sy: 0.98 }),
    rise, fx(rise, { angle: 0.02, dy: 1 }), fx(rise, { angle: 0.06, dx: -1, dy: 1, sx: 0.97, sy: 0.99 }), fx(rise, { angle: 0.09, dy: 2, sx: 0.94, sy: 0.97 }),
  ];
  const dashatkD = [
    fx(dashP, { angle: -0.02, sx: 1.02, sy: 0.98 }), fx(slamP, { angle: -0.03, dy: 1, sx: 1.02, sy: 0.98 }),
    slamP, followSlam, fx(followSlam, { angle: 0.04, dx: 1, dy: 1, sx: 0.97, sy: 0.99 }), fx(followSlam, { angle: 0.08, dy: 1, sx: 0.94, sy: 0.97 }),
  ];
  const castAnim = [
    fx(base, { angle: -0.01 }),
    fx(cast, { angle: -0.05, dy: -1, sx: 1.02, sy: 0.98 }),
    fx(cast, { angle: -0.02, dy: -2, sx: 1.03, sy: 1.01 }),
    fx(cast, { angle: 0.03, dx: 1, dy: -1, sx: 1.01 }),
    fx(cast, { angle: 0.05, dy: 0, sx: 0.99, sy: 1.01 }),
    base,
  ];
  const parry = [
    guard,
    fx(guard, { angle: 0.03, dx: 2, dy: -1, sx: 1.02, sy: 1.01 }),
    fx(guard, { angle: 0.06, dx: 3, dy: -2, sx: 1.04, sy: 1.02 }),
    base,
  ];
  const flip = [
    fx(base, { sx: 1.05, sy: 0.94 }),
    fx(dashP, { angle: -0.12, dy: -2, sx: 1.03, sy: 0.97 }),
    fx(rise, { angle: -0.2, dy: -4, sx: 0.98, sy: 0.95 }),
    fx(rise, { angle: 0.16, dy: -4, sx: 0.98, sy: 0.93 }),
    fx(dashP, { angle: 0.06, dy: -1, sx: 1.01, sy: 0.96 }),
    base,
  ];
  const hurt = [
    hurtP,
    fx(hurtP, { angle: -0.04, dx: -2, dy: 1 }),
    fx(hurtP, { angle: -0.02, dx: -1 }),
    base,
  ];
  return { idle, run, dash, atk1, atk2, atk3, atk1U, atk1D, atk2U, atk2D, atk3U, atk3D, heavyU, heavyD, cleaveU, cleaveD, dashatkU, dashatkD, heavy, cleave, dashatk, cast: castAnim, parry, flip, hurt };
}

export function hinaAnimAudit() {
  const a = hinaAnims();
  const out = {};
  for (const k of Object.keys(a)) out[k] = a[k].map((f) => ({ sa: f.sa, handX: f.handX, handY: f.handY, lean: f.lean ?? 0, crouch: f.crouch ?? 0, front: f.front ?? 0, back: f.back ?? 0 }));
  return out;
}

export function buildHinaAnimSet() {
  const out = {};
  if (HERO_IMG.base) {
    for (const pal of ['sakura', 'ink', 'thief']) {
      const set = buildGeneratedHeroSet(pal);
      if (set) out[pal] = set;
    }
    if (out.sakura) return out;
  }
  for (const pal of ['sakura', 'ink', 'thief']) {
    const anim = hinaAnims();
    const set = {};
    const keep = pal === 'thief' ? ['idle', 'run', 'atk1', 'atk2', 'cast', 'hurt', 'flip'] : Object.keys(anim);
    for (const name of keep) {
      set[name] = anim[name].map((pose) => drawHinaFrame(pal, pose));
    }
    out[pal] = set;
  }
  return out;
}
