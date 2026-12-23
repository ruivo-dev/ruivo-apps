// KAGAMI cast: baked 3/4-view character sprites and skill icons. Every sprite
// is composed from crisp filled shapes on a small Pen, then gets one ink
// outline and a cool moon rim. Feet sit at the bottom-centre of each canvas.

import { PAL, TAU } from './core.js';
import { Pen, makeTint } from './art.js';

const INK = PAL.ink0;

function finish(p, tintColor = PAL.steel4) {
  p.outline(INK, true);
  return p.canvas;
}

// ---------------------------------------------------------------------------
// Hina — shrine keeper. Two forms + the Mirror Thief share one body plan.
// ---------------------------------------------------------------------------

const HINA_PAL = {
  sakura: {
    hair: [PAL.paper, PAL.steel4, PAL.steel3, PAL.steel2, PAL.steel1],
    coat: [PAL.verm4, PAL.verm3, PAL.verm2, PAL.verm1, PAL.verm0],
    trim: [PAL.paper, PAL.steel4],
    hakama: [PAL.steel0, PAL.night3, PAL.night2, PAL.night1],
    ribbon: [PAL.verm4, PAL.verm3],
    boot: [PAL.paper, PAL.steel3, PAL.steel1],
    skin: [PAL.skin2, PAL.skin1, PAL.skin0],
    eye: [PAL.ink1, PAL.verm3, PAL.amber3],
    blade: [PAL.steel4, PAL.steel3, PAL.steel2],
    gold: [PAL.amber4, PAL.amber3, PAL.amber2],
    weapon: 'katana',
  },
  ink: {
    hair: [PAL.paper, PAL.steel4, PAL.steel3, PAL.steel2, PAL.steel1],
    coat: [PAL.steel1, PAL.night3, PAL.night2, PAL.ink1, PAL.ink0],
    trim: [PAL.fox4, PAL.fox3],
    hakama: [PAL.night2, PAL.night1, PAL.ink1, PAL.ink0],
    ribbon: [PAL.fox4, PAL.fox3],
    boot: [PAL.steel4, PAL.steel2, PAL.steel1],
    skin: [PAL.skin2, PAL.skin1, PAL.skin0],
    eye: [PAL.ink1, PAL.fox3, PAL.fox4],
    blade: [PAL.steel3, PAL.fox3, PAL.fox1],
    gold: [PAL.fox4, PAL.fox3, PAL.fox2],
    weapon: 'chain',
  },
  thief: {
    hair: [PAL.steel2, PAL.steel1, PAL.steel0, PAL.night3, PAL.ink1],
    coat: [PAL.steel1, PAL.steel0, PAL.night3, PAL.night2, PAL.ink1],
    trim: [PAL.steel3, PAL.steel2],
    hakama: [PAL.night2, PAL.night1, PAL.ink1, PAL.ink0],
    ribbon: [PAL.petal1, PAL.verm2],
    boot: [PAL.steel3, PAL.steel1, PAL.steel0],
    skin: [PAL.steel3, PAL.steel2, PAL.steel1],
    eye: [PAL.petal2, PAL.verm3, PAL.paper],
    blade: [PAL.steel3, PAL.steel2, PAL.steel1],
    gold: [PAL.steel3, PAL.steel2, PAL.steel1],
    weapon: 'katana',
  },
};

const HINA_FRAMES = {
  idle: { lean: 0, bob: 0, front: 0, back: 0, arm: 0, tail: 'droop', sword: 'low' },
  run: { lean: 2, bob: -1, front: 7, back: -6, arm: -4, tail: 'stream', sword: 'low' },
  attack: { lean: 4, bob: 0, front: 9, back: -7, arm: 5, tail: 'lash', sword: 'slash' },
  cast: { lean: 0, bob: -1, front: 3, back: -3, arm: -3, tail: 'stream', sword: 'raise' },
  hurt: { lean: -4, bob: 1, front: -2, back: 3, arm: 2, tail: 'droop', sword: 'low' },
};

function hinaSprite(pal, frameName) {
  const C = HINA_PAL[pal];
  const F = HINA_FRAMES[frameName];
  const p = new Pen(100, 108);
  const ax = 48; // body centre
  const feet = 104;
  const bob = F.bob;
  const lean = F.lean;
  const bx = ax + lean;

  // --- Ponytail behind everything ---
  const tailCols = [C.hair[2], C.hair[3], C.hair[4], C.hair[1]];
  if (F.tail === 'droop') {
    p.poly([[ax - 6 + lean, 22 + bob], [ax - 20, 30 + bob], [ax - 30, 52 + bob], [ax - 24, 70 + bob], [ax - 20, 54 + bob], [ax - 12, 40 + bob], [ax - 4, 32 + bob]], tailCols[0]);
    p.poly([[ax - 12 + lean, 26 + bob], [ax - 24, 38 + bob], [ax - 28, 56 + bob], [ax - 23, 66 + bob], [ax - 21, 50 + bob], [ax - 14, 36 + bob]], tailCols[1]);
    p.poly([[ax - 8 + lean, 24 + bob], [ax - 18, 32 + bob], [ax - 24, 46 + bob], [ax - 17, 37 + bob]], tailCols[2]);
    p.taper(ax - 26, 54 + bob, ax - 18, 76 + bob, 4, 1, tailCols[0]);
    p.taper(ax - 22, 48 + bob, ax - 10, 66 + bob, 3, 1, tailCols[2]);
  } else if (F.tail === 'stream') {
    p.poly([[ax - 4 + lean, 22 + bob], [ax - 22, 22 + bob], [ax - 38, 32 + bob], [ax - 46, 46 + bob], [ax - 34, 40 + bob], [ax - 24, 36 + bob], [ax - 10, 34 + bob]], tailCols[0]);
    p.poly([[ax - 10 + lean, 24 + bob], [ax - 26, 26 + bob], [ax - 40, 36 + bob], [ax - 44, 43 + bob], [ax - 32, 35 + bob], [ax - 18, 31 + bob]], tailCols[1]);
    p.poly([[ax - 6 + lean, 23 + bob], [ax - 20, 23 + bob], [ax - 32, 29 + bob], [ax - 20, 27 + bob]], tailCols[2]);
    p.taper(ax - 36, 34 + bob, ax - 50, 44 + bob, 5, 1, tailCols[0]);
    p.taper(ax - 30, 36 + bob, ax - 40, 54 + bob, 4, 1, tailCols[2]);
  } else {
    p.poly([[ax - 4 + lean, 22 + bob], [ax - 22, 18 + bob], [ax - 42, 16 + bob], [ax - 52, 22 + bob], [ax - 36, 24 + bob], [ax - 22, 27 + bob], [ax - 8, 32 + bob]], tailCols[0]);
    p.poly([[ax - 10 + lean, 24 + bob], [ax - 26, 21 + bob], [ax - 42, 20 + bob], [ax - 34, 23 + bob], [ax - 20, 27 + bob]], tailCols[1]);
    p.poly([[ax - 6 + lean, 23 + bob], [ax - 20, 20 + bob], [ax - 34, 19 + bob], [ax - 18, 23 + bob]], tailCols[2]);
    p.taper(ax - 40, 20 + bob, ax - 54, 28 + bob, 5, 1, tailCols[0]);
  }

  // --- Back arm sleeve (left of body) ---
  p.poly([[bx - 11, 52 + bob], [bx - 22, 60 + bob], [bx - 27, 74 + bob], [bx - 16, 78 + bob], [bx - 8, 66 + bob]], C.coat[2]);
  p.poly([[bx - 11, 52 + bob], [bx - 20, 60 + bob], [bx - 23, 70 + bob], [bx - 18, 64 + bob], [bx - 8, 58 + bob]], C.coat[1]);
  p.poly([[bx - 26, 72 + bob], [bx - 16, 78 + bob], [bx - 14, 75 + bob], [bx - 24, 69 + bob]], C.trim[0]);
  // Back hand
  p.ellipse(bx - 21, 78 + bob, 3.5, 3.5, C.skin[1]);

  // --- Legs / hakama ---
  const fLift = frameName === 'run' ? -3 : 0;
  const fx = bx + 4 + F.front;
  const bxk = bx - 3 + F.back;
  // Back leg
  p.poly([[bx - 9, 68 + bob], [bx - 3, 70 + bob], [bxk + 4, 92], [bxk - 10, 96], [bxk - 14, 89]], C.hakama[2]);
  p.poly([[bx - 9, 68 + bob], [bx - 4, 70 + bob], [bxk + 1, 90], [bxk - 8, 92]], C.hakama[0]);
  // Back boot
  p.poly([[bxk - 12, 94], [bxk + 3, 91], [bxk + 7, 98 + fLift], [bxk + 4, 102 + fLift], [bxk - 12, 102 + fLift]], C.boot[2]);
  p.poly([[bxk - 11, 94], [bxk + 2, 92], [bxk + 3, 96], [bxk - 10, 97]], C.boot[0]);
  // Front leg
  p.poly([[bx + 1, 68 + bob], [bx + 10, 68 + bob], [fx + 10, 94], [fx - 2, 100], [fx - 9, 92]], C.hakama[1]);
  p.poly([[bx + 2, 69 + bob], [bx + 7, 69 + bob], [fx + 4, 91], [fx - 2, 94]], C.hakama[0]);
  // Pleat lines
  p.line(bx + 1, 74 + bob, fx - 1, 92, 1.4, C.hakama[3]);
  p.line(bx - 5, 73 + bob, bxk - 4, 88, 1.4, C.hakama[3]);
  // Front boot
  p.poly([[fx - 6, 96], [fx + 9, 94], [fx + 14, 99], [fx + 12, 104], [fx - 6, 104]], C.boot[1]);
  p.poly([[fx - 4, 97], [fx + 8, 95], [fx + 11, 99], [fx - 4, 100]], C.boot[0]);
  p.rect(fx - 6, 102, 20, 2, C.boot[2]);

  // --- Torso / haori ---
  p.poly([[bx - 13, 50 + bob], [bx + 8, 46 + bob], [bx + 16, 54 + bob], [bx + 15, 72 + bob], [bx + 4, 76 + bob], [bx - 13, 72 + bob]], C.coat[1]);
  // Shadow side
  p.poly([[bx + 6, 48 + bob], [bx + 16, 54 + bob], [bx + 15, 72 + bob], [bx + 4, 76 + bob], [bx + 2, 66 + bob]], C.coat[2]);
  // Light side / shoulder
  p.poly([[bx - 13, 50 + bob], [bx - 2, 48 + bob], [bx + 3, 56 + bob], [bx - 2, 70 + bob], [bx - 10, 68 + bob]], C.coat[0]);
  // Lapels and white under-robe V
  p.poly([[bx - 3, 46 + bob], [bx + 4, 46 + bob], [bx + 1, 62 + bob]], C.trim[0]);
  p.poly([[bx + 4, 46 + bob], [bx + 9, 50 + bob], [bx + 4, 64 + bob]], C.coat[3]);
  // Obi / gold cord
  p.rect(bx - 12, 67 + bob, 27, 3, C.gold[1]);
  p.rect(bx - 12, 67 + bob, 27, 1, C.gold[0]);
  p.rect(bx - 2, 66 + bob, 4, 5, C.gold[2]);

  // --- Front sleeve (right arm) + weapon ---
  const armSwing = F.arm;
  const hx = bx + 19 + armSwing;
  const hy = 63 + bob - (F.sword === 'raise' ? 7 : 0) - (F.sword === 'slash' ? 3 : 0);
  p.poly([[bx + 8, 49 + bob], [bx + 18, 53 + bob], [hx + 4, hy - 2], [hx, hy + 3], [bx + 12, 67 + bob]], C.coat[1]);
  p.poly([[bx + 8, 49 + bob], [bx + 14, 51 + bob], [hx - 2, hy - 3], [hx - 4, hy + 1], [bx + 10, 60 + bob]], C.coat[0]);
  p.poly([[hx - 3, hy + 1], [hx + 4, hy - 2], [hx + 4, hy + 3], [hx - 2, hy + 5]], C.trim[0]);
  p.ellipse(hx, hy + 3, 3.6, 3.6, C.skin[0]);

  if (C.weapon === 'katana') {
    if (F.sword === 'low') {
      // Guard + grip
      p.line(hx, hy + 3, hx + 8, hy + 9, 4, C.gold[2]);
      p.rect(hx + 7, hy + 6, 4, 4, C.gold[1]);
      p.rect(hx + 8, hy + 6, 2, 2, C.gold[0]);
      // Blade angles down-right.
      p.poly([[hx + 10, hy + 8], [hx + 13, hy + 6], [hx + 34, hy + 19], [hx + 36, hy + 22], [hx + 32, hy + 22], [hx + 10, hy + 12]], C.blade[1]);
      p.poly([[hx + 11, hy + 9], [hx + 13, hy + 8], [hx + 34, hy + 20], [hx + 33, hy + 21]], C.blade[0]);
      p.poly([[hx + 10, hy + 12], [hx + 32, hy + 22], [hx + 31, hy + 23], [hx + 9, hy + 13]], C.blade[2]);
    } else if (F.sword === 'slash') {
      p.rect(hx, hy - 1, 8, 4, C.gold[2]);
      p.rect(hx + 7, hy - 4, 4, 10, C.gold[1]);
      p.poly([[hx + 10, hy - 2], [hx + 40, hy - 10], [hx + 48, hy - 9], [hx + 47, hy - 5], [hx + 40, hy - 4], [hx + 10, hy + 2]], C.blade[1]);
      p.poly([[hx + 11, hy - 1], [hx + 40, hy - 9], [hx + 46, hy - 8], [hx + 40, hy - 6], [hx + 11, hy + 0]], C.blade[0]);
      p.poly([[hx + 11, hy + 1], [hx + 40, hy - 5], [hx + 45, hy - 6], [hx + 39, hy - 3], [hx + 11, hy + 2]], C.blade[2]);
    } else {
      p.rect(hx, hy, 7, 4, C.gold[2]);
      p.rect(hx + 6, hy - 7, 4, 10, C.gold[1]);
      p.poly([[hx + 9, hy - 8], [hx + 13, hy - 9], [hx + 20, hy - 30], [hx + 17, hy - 32]], C.blade[1]);
      p.line(hx + 11, hy - 10, hx + 18, hy - 30, 1.4, C.blade[0]);
    }
  } else {
    // Ink chain: a lacquer hilt with a flowing ink ribbon that curls around the hand.
    p.rect(hx, hy, 8, 4, C.gold[2]);
    p.rect(hx + 7, hy - 4, 3, 9, C.gold[1]);
    if (F.sword === 'slash') {
      p.arc(hx + 22, hy - 4, 24, 14, 5, -1.25, 0.75, C.blade[1]);
      p.arc(hx + 22, hy - 4, 24, 14, 2, -1.15, 0.65, C.blade[0]);
      p.line(hx + 10, hy - 1, hx + 40, hy - 14, 3, C.blade[2]);
      p.ellipse(hx + 46, hy + 2, 4, 3, C.blade[1]);
    } else {
      p.arc(hx + 12, hy + 9, 16, 12, 5, -0.6, 2.0, C.blade[1]);
      p.arc(hx + 12, hy + 9, 16, 12, 2, -0.4, 1.7, C.blade[0]);
      p.ellipse(hx + 25, hy + 14, 4, 3, C.blade[2]);
    }
  }

  // --- Neck + head ---
  p.rect(bx - 2, 44 + bob, 8, 8, C.skin[1]);
  const headX = bx + 1;
  const headY = 35 + bob;
  p.ellipse(headX, headY, 11.5, 11, C.skin[1]);
  p.ellipse(headX - 1, headY - 1, 10, 9.5, C.skin[0]);
  // jaw shadow
  p.ellipse(headX + 4, headY + 6, 6, 4, C.skin[1]);
  // Mask for the Thief
  if (pal === 'thief') {
    p.ellipse(headX + 1, headY + 2, 9.5, 8, C.skin[0]);
    p.line(headX - 4, headY - 3, headX - 1, headY + 4, 1.4, PAL.ink1);
    p.line(headX - 1, headY + 4, headX + 4, headY + 7, 1.4, PAL.ink1);
  }
  // --- Hair cap + bangs + side locks ---
  p.ellipse(headX - 1, headY - 5, 13, 9.5, C.hair[2]);
  p.ellipse(headX - 3, headY - 7, 10.5, 6.5, C.hair[1]);
  p.ellipse(headX - 5, headY - 9, 6, 3.5, C.hair[0]);
  // Spiky bangs over the brow (facing right).
  p.poly([[headX - 12, headY - 5], [headX - 8, headY + 2], [headX - 5, headY - 4], [headX - 1, headY + 2], [headX + 2, headY - 5], [headX + 6, headY + 1], [headX + 9, headY - 5], [headX + 12, headY - 2], [headX + 13, headY - 8], [headX + 8, headY - 14], [headX - 6, headY - 14]], C.hair[2]);
  p.poly([[headX - 10, headY - 7], [headX - 7, headY - 2], [headX - 4, headY - 7], [headX - 1, headY - 3], [headX + 1, headY - 8], [headX + 4, headY - 3], [headX + 6, headY - 8], [headX + 8, headY - 12], [headX - 6, headY - 13]], C.hair[1]);
  p.poly([[headX - 9, headY - 9], [headX - 5, headY - 6], [headX - 2, headY - 10], [headX + 1, headY - 7], [headX + 2, headY - 12], [headX - 6, headY - 14]], C.hair[0]);
  // Side locks framing the face.
  p.poly([[headX - 12, headY - 4], [headX - 14, headY + 6], [headX - 11, headY + 14], [headX - 8, headY + 6], [headX - 8, headY - 2]], C.hair[2]);
  p.poly([[headX - 12, headY - 2], [headX - 12, headY + 8], [headX - 10, headY + 10], [headX - 9, headY + 2]], C.hair[1]);
  p.poly([[headX + 10, headY - 4], [headX + 13, headY + 4], [headX + 11, headY + 12], [headX + 8, headY + 4], [headX + 8, headY - 2]], C.hair[2]);
  // Eyes — facing right, far eye narrower. Drawn after the bangs so they read.
  const ex1 = headX + 1, ex2 = headX + 7;
  for (const [ex, w] of [[ex1, 2], [ex2, 2]]) {
    p.rect(ex - w / 2, headY - 2, w, 4, C.eye[0]);
    p.rect(ex - w / 2, headY + 1, w, 1, C.eye[1]);
    p.px(ex - w / 2, headY - 2, C.eye[2]);
    p.px(ex + (w / 2) - 1, headY + 1, C.eye[2]);
  }
  p.line(headX - 1, headY - 4, headX + 3, headY - 4, 1.2, C.hair[3]);
  p.line(headX + 5, headY - 4, headX + 9, headY - 4, 1.2, C.hair[3]);
  p.rect(headX + 4, headY + 6, 2, 1, C.skin[2]);
  // Red ribbon at the ponytail root.
  p.poly([[headX - 10, headY - 10], [headX - 18, headY - 15], [headX - 19, headY - 9], [headX - 12, headY - 6]], C.ribbon[1]);
  p.poly([[headX - 10, headY - 10], [headX - 16, headY - 8], [headX - 15, headY - 3], [headX - 10, headY - 6]], C.ribbon[0]);
  p.ellipse(headX - 10, headY - 9, 2.4, 2.4, C.ribbon[1]);

  finish(p);
  return { canvas: p.canvas, ax: 50, ay: feet + 4 };
}

// ---------------------------------------------------------------------------
// Yokai
// ---------------------------------------------------------------------------

function chochinSprite(open = false) {
  // Lantern imp: warm paper body, lacquer caps, little feet, a flame tuft.
  const p = new Pen(60, 66);
  const cx = 30, cy = 36;
  // Feet
  p.ellipse(24, 58, 5, 6, PAL.ink1);
  p.ellipse(37, 58, 5, 6, PAL.ink1);
  p.rect(20, 60, 9, 4, PAL.ink0);
  p.rect(33, 60, 9, 4, PAL.ink0);
  // Lantern body
  p.ellipse(cx, cy, 16, 18, PAL.amber2);
  p.ellipse(cx - 2, cy - 2, 14, 16, PAL.amber3);
  p.ellipse(cx - 5, cy - 5, 8, 10, PAL.amber4);
  // Paper ribs
  for (let i = -1; i <= 1; i++) {
    p.arc(cx, cy, 13 - Math.abs(i) * 1.2, 5, 1.3, 0, Math.PI, PAL.amber1);
  }
  p.rect(cx - 13, cy - 9, 26, 1, PAL.amber1);
  p.rect(cx - 14, cy + 5, 28, 1, PAL.amber1);
  // Lacquer caps
  p.rect(cx - 10, 15, 20, 5, PAL.ink1);
  p.rect(cx - 8, 13, 16, 3, PAL.night3);
  p.rect(cx - 1, 9, 2, 5, PAL.ink1);
  p.rect(cx - 9, 51, 18, 5, PAL.ink1);
  p.rect(cx - 6, 54, 12, 3, PAL.night3);
  // Tassel
  p.rect(cx - 1, 56, 2, 6, PAL.verm3);
  p.rect(cx - 2, 60, 4, 2, PAL.verm2);
  // Face
  if (open) {
    p.ellipse(cx - 6, cy + 1, 3.4, 4, PAL.ink0);
    p.ellipse(cx + 6, cy + 1, 3.4, 4, PAL.ink0);
    p.px(cx - 7, cy - 1, PAL.paper); p.px(cx + 5, cy - 1, PAL.paper);
    p.ellipse(cx, cy + 8, 5, 4, PAL.ink0);
    p.rect(cx - 3, cy + 5, 2, 2, PAL.amber4); p.rect(cx + 1, cy + 5, 2, 2, PAL.amber4);
    p.rect(cx - 2, cy + 10, 4, 2, PAL.verm3);
  } else {
    p.ellipse(cx - 6, cy + 2, 2.2, 2.8, PAL.ink1);
    p.ellipse(cx + 6, cy + 2, 2.2, 2.8, PAL.ink1);
    p.px(cx - 7, cy + 1, PAL.amber4); p.px(cx + 5, cy + 1, PAL.amber4);
    p.poly([[cx - 4, cy + 7], [cx + 4, cy + 7], [cx + 2, cy + 10], [cx - 2, cy + 10]], PAL.ink1);
    p.rect(cx - 1, cy + 10, 2, 2, PAL.verm3);
  }
  // Flame tuft
  p.poly([[cx - 3, 13], [cx + 1, 3], [cx + 4, 11], [cx + 2, 13]], PAL.verm3);
  p.poly([[cx + 1, 3], [cx + 5, 10], [cx + 3, 12]], PAL.amber3);
  finish(p);
  return { canvas: p.canvas, ax: 30, ay: 64 };
}

function kasaSprite(open = false) {
  // Umbrella yokai: broad lacquer canopy, one big eye underneath, geta feet.
  const p = new Pen(76, 72);
  const cx = 38;
  // Feet
  p.rect(26, 58, 5, 8, PAL.ink1); p.rect(24, 64, 10, 4, PAL.verm2);
  p.rect(45, 58, 5, 8, PAL.ink1); p.rect(43, 64, 10, 4, PAL.verm2);
  // Robe / body under canopy
  p.poly([[24, 40], [52, 40], [50, 62], [26, 62]], PAL.night3);
  p.poly([[38, 40], [52, 40], [50, 62], [38, 62]], PAL.night2);
  p.rect(24, 56, 28, 3, PAL.verm2);
  // Handle post
  p.rect(cx - 2, 20, 4, 44, PAL.amber1);
  p.rect(cx - 1, 20, 1, 44, PAL.amber3);
  // Canopy dome
  p.poly([[6, 34], [12, 22], [24, 14], [38, 11], [52, 14], [64, 22], [70, 34], [60, 38], [38, 40], [16, 38]], PAL.steel1);
  p.poly([[8, 32], [14, 22], [26, 15], [38, 12], [48, 14], [28, 20], [16, 32]], PAL.steel2);
  p.poly([[10, 34], [22, 22], [38, 16], [54, 22], [66, 34], [60, 37], [38, 39], [16, 37]], PAL.steel0);
  // Ribs
  for (const rx of [18, 28, 38, 48, 58]) {
    p.line(cx, 13, rx, 38, 1.6, PAL.steel1);
  }
  p.line(cx, 13, 40, 39, 1.2, PAL.steel3);
  // Red lacquer rim + tassel
  p.poly([[8, 34], [68, 34], [64, 38], [12, 38]], PAL.verm2);
  p.rect(14, 34, 48, 1, PAL.verm3);
  p.rect(cx - 1, 8, 2, 4, PAL.ink1);
  p.rect(cx - 3, 38, 6, 2, PAL.amber1);
  // Single eye under the rim
  if (open) {
    p.ellipse(cx, 48, 9, 8, PAL.paper);
    p.ellipse(cx + 1, 48, 6, 6, PAL.amber3);
    p.ellipse(cx + 2, 48, 3, 4, PAL.ink1);
    p.ellipse(cx - 1, 45, 2.4, 2.4, PAL.amber4);
    p.px(cx - 3, 45, PAL.paper);
  } else {
    p.ellipse(cx, 47, 7, 6, PAL.paper);
    p.ellipse(cx + 1, 47, 4, 4, PAL.amber2);
    p.ellipse(cx + 1, 47, 2, 3, PAL.ink1);
    p.px(cx - 2, 45, PAL.paper);
    // Brow line
    p.line(cx - 9, 41, cx + 9, 43, 2, PAL.steel0);
  }
  finish(p);
  return { canvas: p.canvas, ax: 38, ay: 70 };
}

function sumiSprite() {
  // Ink rat: a low black splash with bright eyes and a curling tail.
  const p = new Pen(48, 38);
  p.taper(8, 26, 2, 18, 4, 2, PAL.ink1);
  p.ellipse(25, 23, 15, 10, PAL.ink1);
  p.ellipse(21, 20, 12, 8, PAL.ink0);
  // Head
  p.ellipse(36, 19, 8, 7, PAL.ink1);
  p.poly([[40, 16], [47, 18], [41, 21]], PAL.ink0);
  // Ears
  p.ellipse(31, 12, 4, 4, PAL.ink1);
  p.ellipse(31, 12, 2, 2, PAL.petal1);
  p.ellipse(39, 12, 3.5, 3.5, PAL.ink1);
  p.ellipse(39, 12, 1.8, 1.8, PAL.petal1);
  // Ink highlights + eyes
  p.ellipse(20, 17, 5, 2.4, PAL.steel0);
  p.ellipse(37, 18, 2, 2, PAL.fox4);
  p.px(37, 18, PAL.ink0);
  p.ellipse(43, 21, 1.2, 1.2, PAL.petal3);
  // Feet + ink drips
  p.rect(19, 31, 5, 3, PAL.ink0); p.rect(29, 31, 5, 3, PAL.ink0);
  p.rect(8, 24, 2, 4, PAL.ink1);
  finish(p);
  return { canvas: p.canvas, ax: 26, ay: 34 };
}

function koiSprite() {
  // Koi spirit: a plump red-and-white fish swimming through air.
  const p = new Pen(64, 54);
  const cx = 31, cy = 27;
  // Tail
  p.poly([[12, 27], [1, 16], [5, 26], [1, 38]], PAL.verm3);
  p.poly([[12, 27], [5, 20], [8, 27], [5, 34]], PAL.verm4);
  // Fins
  p.poly([[24, 14], [30, 5], [36, 14]], PAL.paper);
  p.poly([[26, 39], [32, 47], [38, 38]], PAL.verm2);
  // Body
  p.ellipse(cx, cy, 20, 12, PAL.paper);
  p.ellipse(cx + 2, cy + 2, 17, 9, PAL.steel3);
  // Red patches
  p.ellipse(36, 22, 9, 6, PAL.verm3);
  p.ellipse(22, 30, 7, 5, PAL.verm2);
  p.ellipse(44, 29, 5, 4, PAL.verm3);
  p.ellipse(30, 20, 5, 3, PAL.verm4);
  // Scales hint
  p.arc(30, 27, 9, 8, 1.2, 2.4, 4.4, PAL.steel2);
  p.arc(36, 27, 9, 8, 1.2, 2.4, 4.4, PAL.steel2);
  // Eye + mouth
  p.ellipse(46, 24, 3, 3, PAL.paper);
  p.ellipse(47, 24, 1.8, 1.8, PAL.ink1);
  p.px(46, 23, PAL.paper);
  p.line(52, 30, 48, 31, 1.6, PAL.verm1);
  finish(p);
  return { canvas: p.canvas, ax: 32, ay: 40 };
}

function oniSprite() {
  // Oni brute: huge shoulders, iron club, tusks.
  const p = new Pen(110, 112);
  const cx = 52, feet = 106;
  // Legs
  p.poly([[34, 76], [50, 78], [48, 100], [34, 104], [28, 96]], PAL.night3);
  p.poly([[56, 78], [74, 76], [78, 96], [68, 104], [56, 100]], PAL.night2);
  p.rect(28, 98, 22, 8, PAL.ink1); p.rect(58, 98, 24, 8, PAL.ink1);
  // Belly sash
  p.poly([[34, 62], [72, 62], [76, 84], [56, 90], [32, 84]], PAL.verm2);
  p.poly([[52, 62], [72, 62], [76, 84], [56, 90]], PAL.verm1);
  p.rect(32, 68, 44, 5, PAL.amber1);
  p.rect(48, 64, 12, 14, PAL.gold || PAL.amber2);
  // Torso
  p.poly([[30, 40], [74, 40], [80, 64], [26, 66]], PAL.steel0);
  p.poly([[52, 40], [74, 40], [80, 64], [54, 66]], PAL.steel1);
  // Huge shoulders
  p.ellipse(24, 46, 15, 14, PAL.steel0);
  p.ellipse(20, 40, 10, 8, PAL.steel1);
  p.ellipse(80, 44, 16, 15, PAL.steel0);
  p.ellipse(76, 38, 10, 8, PAL.steel1);
  // Arms
  p.poly([[12, 50], [28, 54], [24, 76], [10, 72]], PAL.steel0);
  p.poly([[12, 50], [20, 52], [18, 72], [10, 72]], PAL.steel1);
  p.ellipse(16, 78, 6, 6, PAL.skin1);
  // Club arm (right) raised
  p.poly([[78, 50], [94, 46], [102, 64], [88, 70]], PAL.steel0);
  p.poly([[86, 44], [104, 30], [110, 36], [96, 54]], PAL.night3);
  p.poly([[86, 44], [104, 30], [106, 33], [90, 48]], PAL.steel0);
  p.ellipse(102, 26, 10, 9, PAL.steel1);
  p.ellipse(100, 22, 6, 5, PAL.steel2);
  p.rect(94, 28, 18, 3, PAL.night3);
  // Head
  p.ellipse(cx, 34, 17, 15, PAL.skin1);
  p.ellipse(cx - 2, 32, 14, 13, PAL.skin2);
  p.ellipse(cx + 8, 36, 8, 9, PAL.skin1);
  // Ears
  p.poly([[cx - 17, 28], [cx - 25, 22], [cx - 14, 24]], PAL.skin1);
  p.poly([[cx + 16, 28], [cx + 25, 20], [cx + 13, 24]], PAL.skin1);
  // Horns
  p.poly([[cx - 12, 22], [cx - 15, 5], [cx - 6, 18]], PAL.amber3);
  p.poly([[cx - 12, 22], [cx - 13, 10], [cx - 9, 18]], PAL.amber4);
  p.poly([[cx + 10, 20], [cx + 16, 4], [cx + 17, 20]], PAL.amber2);
  p.poly([[cx + 12, 20], [cx + 15, 9], [cx + 15, 19]], PAL.amber3);
  // Brows, eyes, tusks
  p.line(cx - 13, 24, cx - 2, 28, 3, PAL.night3);
  p.line(cx + 2, 27, cx + 13, 23, 3, PAL.night3);
  p.ellipse(cx - 7, 33, 3.6, 3.4, PAL.amber4);
  p.ellipse(cx + 7, 33, 3.6, 3.4, PAL.amber4);
  p.rect(cx - 8, 32, 2, 3, PAL.ink1); p.rect(cx + 6, 32, 2, 3, PAL.ink1);
  // Mouth + tusks
  p.poly([[cx - 8, 41], [cx + 8, 41], [cx + 6, 48], [cx - 4, 48]], PAL.night3);
  p.poly([[cx - 5, 43], [cx - 3, 37], [cx - 1, 43]], PAL.paper);
  p.poly([[cx + 3, 43], [cx + 5, 37], [cx + 7, 43]], PAL.paper);
  // Topknot
  p.ellipse(cx, 18, 5, 4, PAL.night2);
  finish(p);
  return { canvas: p.canvas, ax: 54, ay: 108 };
}

// ---------------------------------------------------------------------------
// Bosses
// ---------------------------------------------------------------------------

function bellWidowSprite(rage = false) {
  // Bell Widow: bronze bell for a head, long dark kimono, broad sleeves,
  // a temple striker in one hand. Huge vertical silhouette with a flared hem.
  const p = new Pen(116, 134);
  const cx = 58, feet = 128;
  // Flowing veil behind
  p.poly([[44, 30], [26, 50], [16, 92], [30, 120], [22, 128], [42, 118], [52, 74]], PAL.night2);
  p.poly([[44, 30], [32, 48], [24, 86], [32, 108], [38, 70]], PAL.night3);
  // Kimono body — tall, bell-shaped
  p.poly([[48, 48], [70, 48], [88, 86], [100, 120], [74, 128], [56, 124], [36, 128], [18, 120], [32, 84]], rage ? PAL.verm0 : PAL.night3);
  p.poly([[60, 48], [70, 48], [88, 86], [100, 120], [74, 128], [60, 120], [64, 80]], rage ? PAL.verm1 : PAL.night2);
  p.poly([[46, 50], [56, 48], [44, 86], [32, 122], [18, 120], [32, 84]], rage ? PAL.verm1 : PAL.night2);
  // Robe hem trim (gold) + pattern dots
  p.poly([[18, 116], [100, 116], [100, 122], [18, 122]], PAL.amber1);
  p.poly([[18, 116], [100, 116], [100, 118], [18, 118]], PAL.amber2);
  for (let i = 0; i < 6; i++) {
    p.ellipse(28 + i * 12, 98 + (i % 2) * 8, 3, 2, i % 2 ? PAL.amber1 : PAL.verm2);
  }
  // Obi sash
  p.poly([[44, 78], [72, 78], [74, 92], [42, 92]], rage ? PAL.verm2 : PAL.amber1);
  p.poly([[44, 78], [72, 78], [72, 81], [44, 81]], PAL.amber3);
  p.ellipse(58, 85, 5, 5, PAL.verm3);
  p.ellipse(58, 85, 2, 2, PAL.amber4);
  // Left sleeve (hanging wide)
  p.poly([[46, 50], [30, 62], [18, 90], [34, 98], [44, 78]], rage ? PAL.verm1 : PAL.night2);
  p.poly([[46, 50], [34, 62], [24, 86], [32, 90], [42, 68]], rage ? PAL.verm2 : PAL.night3);
  p.poly([[18, 90], [34, 98], [32, 102], [18, 96]], PAL.amber1);
  // Right sleeve holding the striker
  p.poly([[70, 50], [88, 62], [100, 84], [86, 94], [72, 76]], rage ? PAL.verm1 : PAL.night2);
  p.poly([[70, 50], [84, 60], [94, 80], [88, 84], [74, 66]], rage ? PAL.verm3 : PAL.night3);
  p.poly([[100, 84], [86, 94], [84, 98], [102, 90]], PAL.amber1);
  // Hand
  p.ellipse(94, 90, 5, 5, PAL.skin1);
  // Temple striker: long lacquer mallet crossing diagonally.
  p.line(82, 112, 112, 50, 5, PAL.verm1);
  p.line(84, 110, 112, 54, 2, PAL.verm2);
  p.poly([[102, 36], [122, 42], [118, 58], [98, 52]], PAL.steel1);
  p.poly([[102, 36], [122, 42], [121, 46], [101, 40]], PAL.steel2);
  p.poly([[100, 48], [119, 54], [118, 58], [98, 52]], PAL.steel0);
  p.rect(108, 42, 6, 12, PAL.amber2);
  // Hanging bell sleeve-cords / gold ornaments
  for (const [sx, sy] of [[38, 54], [78, 58]]) {
    p.rect(sx - 2, sy, 4, 4, PAL.amber2);
    p.rect(sx - 1, sy + 4, 2, 8, PAL.amber1);
  }
  // Bell head
  p.ellipse(58, 42, 24, 12, PAL.amber1);
  p.poly([[36, 40], [42, 22], [54, 14], [62, 14], [74, 22], [80, 40], [72, 44], [58, 46], [44, 44]], rage ? PAL.verm2 : PAL.amber2);
  p.poly([[40, 38], [44, 24], [54, 17], [60, 17], [50, 26], [46, 40]], rage ? PAL.verm3 : PAL.amber3);
  p.poly([[58, 18], [72, 24], [78, 38], [72, 42], [66, 28]], PAL.amber1);
  // Bell slit + bronze patina lines
  p.rect(42, 38, 32, 3, PAL.amber0);
  p.rect(46, 30, 24, 2, PAL.amber0);
  p.rect(52, 22, 12, 2, PAL.amber0);
  p.rect(60, 18, 3, 24, PAL.amber1);
  // Crack when enraged
  if (rage) {
    p.line(52, 16, 57, 28, 2, PAL.paper);
    p.line(57, 28, 53, 38, 2, PAL.paper);
  }
  // Eyes under the rim: two burning slits
  p.ellipse(51, 46, 4, 2.6, rage ? PAL.verm4 : PAL.amber4);
  p.ellipse(64, 46, 4, 2.6, rage ? PAL.verm4 : PAL.amber4);
  p.rect(51, 45, 2, 3, PAL.ink1); p.rect(64, 45, 2, 3, PAL.ink1);
  // Veil drapes from the crown of the bell
  p.poly([[44, 16], [30, 28], [22, 52], [30, 48], [40, 28], [48, 18]], rage ? PAL.verm2 : PAL.verm1);
  p.poly([[64, 14], [82, 28], [90, 50], [80, 44], [70, 28]], rage ? PAL.verm1 : PAL.night2);
  p.rect(56, 6, 4, 9, PAL.ink1);
  p.ellipse(58, 5, 5, 5, PAL.amber2);
  p.ellipse(57, 4, 2.4, 2.4, PAL.amber4);
  finish(p);
  return { canvas: p.canvas, ax: 58, ay: 130 };
}

function inkCraneSprite(rage = false) {
  // Ink Crane: a great origami crane, pale steel wings out, ink feather tips,
  // a curved neck with a red crown, trailing legs.
  const p = new Pen(156, 132);
  const cx = 78, cy = 70;
  // Tail feathers (ink)
  p.poly([[58, 82], [18, 110], [40, 106], [52, 114], [70, 92]], PAL.ink1);
  p.poly([[60, 80], [26, 100], [46, 98], [56, 104], [72, 88]], PAL.ink0);
  p.line(62, 84, 24, 106, 2, PAL.steel1);
  // Far wing (behind)
  p.poly([[76, 62], [50, 20], [76, 30], [92, 10], [110, 34], [128, 22], [114, 56], [98, 74]], PAL.steel2);
  p.poly([[84, 62], [72, 30], [92, 36], [104, 18], [110, 40], [118, 34], [108, 58]], PAL.steel3);
  for (const [x1, y1, x2, y2] of [[86, 58, 66, 26], [92, 56, 92, 26], [98, 58, 112, 24], [102, 60, 126, 30]]) {
    p.line(x1, y1, x2, y2, 2, PAL.steel1);
  }
  p.poly([[110, 34], [128, 22], [114, 56], [98, 74], [100, 58], [116, 44]], PAL.ink1);
  p.poly([[128, 22], [126, 34], [116, 46], [116, 44]], PAL.ink0);
  // Body
  p.ellipse(cx, cy + 4, 28, 19, PAL.paper);
  p.ellipse(cx + 2, cy + 7, 25, 16, PAL.steel3);
  p.ellipse(cx + 12, cy + 12, 16, 11, PAL.steel2);
  // Ink-dipped breast
  p.poly([[62, 80], [84, 84], [104, 78], [98, 92], [74, 94]], PAL.ink1);
  p.poly([[72, 84], [90, 86], [100, 82], [92, 90], [78, 90]], PAL.ink0);
  // Near wing (in front, sweeping up-left)
  p.poly([[70, 64], [30, 44], [10, 14], [34, 26], [52, 10], [66, 36], [86, 22], [78, 50], [84, 68]], PAL.steel3);
  p.poly([[18, 18], [34, 28], [52, 14], [60, 32], [40, 34], [24, 40]], PAL.steel4);
  for (const [x1, y1, x2, y2] of [[62, 60, 26, 36], [64, 56, 46, 22], [68, 54, 76, 26], [66, 62, 42, 50]]) {
    p.line(x1, y1, x2, y2, 2, PAL.steel1);
  }
  p.poly([[10, 14], [34, 26], [24, 36], [6, 22]], PAL.ink1);
  p.poly([[52, 10], [66, 36], [56, 38], [46, 22]], PAL.ink1);
  p.poly([[86, 22], [78, 50], [84, 68], [72, 56], [76, 34]], PAL.steel2);
  // Neck + head (S-curve up-right)
  p.taper(cx + 18, cy - 4, 112, 42, 11, 8, PAL.paper);
  p.taper(112, 42, 126, 44, 9, 8, PAL.steel3);
  p.line(104, 46, 118, 42, 2, PAL.steel2);
  p.ellipse(130, 46, 10, 8, PAL.paper);
  p.ellipse(131, 48, 8, 6, PAL.steel3);
  // Red crown
  p.ellipse(127, 38, 7, 4, PAL.verm3);
  p.ellipse(125, 37, 4, 2, PAL.verm4);
  // Beak
  p.poly([[138, 44], [156, 48], [138, 52], [140, 48]], PAL.amber2);
  p.poly([[140, 46], [156, 48], [142, 49]], PAL.amber3);
  // Eye
  p.ellipse(134, 44, 2.2, 2.2, PAL.ink1);
  p.px(133, 43, PAL.amber4);
  // Legs trailing
  p.line(70, 88, 44, 118, 3, PAL.amber1);
  p.line(44, 118, 34, 126, 2, PAL.amber2);
  p.line(44, 118, 52, 126, 2, PAL.amber2);
  p.line(82, 90, 70, 122, 3, PAL.amber1);
  p.line(70, 122, 60, 128, 2, PAL.amber2);
  p.line(70, 122, 78, 126, 2, PAL.amber2);
  // Ink drips in rage
  if (rage) {
    p.rect(20, 60, 2, 12, PAL.ink1); p.rect(36, 66, 2, 9, PAL.ink0); p.rect(112, 66, 2, 10, PAL.ink1);
    p.ellipse(128, 42, 4, 2, PAL.fox3);
  }
  finish(p);
  return { canvas: p.canvas, ax: 78, ay: 126 };
}

function thiefSprite() {
  // The Mirror Thief uses Hina's body plan in dark lacquer, scaled up 1.2x and
  // carrying twin blades. Baked from the shared drawer with a few extra marks.
  const base = hinaSprite('thief', 'idle');
  const p = new Pen(116, 128);
  const s = 1.18;
  const dw = Math.round(100 * s), dh = Math.round(108 * s);
  p.g.imageSmoothingEnabled = true;
  p.g.drawImage(base.canvas, 0, 0, 100, 108, 28, 24, dw, dh);
  p.g.imageSmoothingEnabled = false;
  finish(p);
  return { canvas: p.canvas, ax: 28 + Math.round(50 * s), ay: 24 + Math.round(108 * s) };
}

// ---------------------------------------------------------------------------
// Skill icons (28x28): crisp pictograms on a small lacquer tile.
// ---------------------------------------------------------------------------

export const ICON_KINDS = [
  'petal-storm', 'chain-draw', 'mirror-image', 'glass-bell', 'foxfire-step',
  'ink-tide', 'plum-rain', 'sakura-guard', 'twin-fang', 'mirror-heart',
  'long-reach', 'wind-step',
];

function iconSprite(kind) {
  const p = new Pen(28, 28);
  const c = '#c8d8ee';
  const acc = '#f6c453';
  // Subtle dark tile with gold inner edge.
  p.rect(0, 0, 28, 28, PAL.ink1);
  p.rect(1, 1, 26, 26, PAL.night2);
  p.rect(2, 2, 24, 1, PAL.steel0);
  p.rect(2, 25, 24, 1, PAL.ink0);
  switch (kind) {
    case 'petal-storm':
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * TAU) / 5;
        p.ellipse(14 + Math.cos(a) * 6, 14 + Math.sin(a) * 6, 4, 3, i % 2 ? PAL.petal3 : PAL.petal2);
      }
      p.ellipse(14, 14, 3, 3, PAL.amber3);
      p.px(13, 13, PAL.paper);
      break;
    case 'chain-draw':
      p.line(5, 22, 19, 9, 3.4, PAL.steel2);
      for (const [x, y] of [[7, 20], [11, 16], [15, 13]]) p.ellipse(x, y, 2.4, 2.4, PAL.night2);
      p.arc(20, 8, 3, 3, 2.4, 0.4, 4.4, PAL.fox3);
      p.line(5, 22, 2, 26, 2, acc);
      break;
    case 'mirror-image':
      p.poly([[14, 4], [22, 14], [14, 24], [6, 14]], PAL.fox3);
      p.poly([[14, 6], [19, 14], [14, 21], [9, 14]], PAL.steel4);
      p.line(14, 6, 14, 21, 1.4, PAL.steel1);
      p.ellipse(9, 20, 1.8, 1.8, acc);
      break;
    case 'glass-bell':
      p.poly([[8, 18], [10, 8], [14, 5], [18, 8], [20, 18]], acc);
      p.rect(7, 18, 14, 2, PAL.amber2);
      p.ellipse(14, 22, 2.4, 2.4, PAL.amber4);
      p.arc(14, 13, 7.5, 8, 1, 3.6, 5.4, PAL.paper);
      break;
    case 'foxfire-step':
      p.poly([[14, 3], [21, 12], [22, 19], [18, 24], [10, 24], [6, 18], [8, 12], [12, 14], [12, 8]], PAL.fox2);
      p.poly([[14, 7], [18, 14], [18, 20], [14, 23], [11, 20], [11, 15], [14, 16]], PAL.fox3);
      p.poly([[14, 13], [16, 17], [15, 21], [13, 21], [12, 17]], PAL.fox4);
      break;
    case 'ink-tide':
      p.poly([[3, 19], [7, 11], [13, 8], [20, 10], [24, 16], [25, 22], [11, 23], [5, 22]], PAL.steel1);
      p.poly([[5, 18], [9, 12], [14, 10], [19, 12], [16, 14], [11, 14], [8, 18], [6, 20]], PAL.steel3);
      p.arc(15, 17, 5, 4, 1.6, 0.2, 3.0, PAL.steel4);
      p.px(20, 9, PAL.steel4); p.px(22, 14, PAL.steel2);
      break;
    case 'plum-rain':
      for (const [x, y, col] of [[9, 8, PAL.petal3], [17, 7, PAL.petal2], [13, 13, PAL.petal4], [7, 17, PAL.petal2], [19, 16, PAL.petal3], [14, 21, PAL.petal2]]) {
        p.ellipse(x, y, 2.4, 3, col);
        p.px(x, y - 3, PAL.paper);
      }
      break;
    case 'sakura-guard':
      p.poly([[14, 4], [23, 7], [22, 16], [14, 24], [6, 16], [5, 7]], PAL.verm2);
      p.poly([[14, 6], [21, 9], [20, 16], [14, 22], [8, 16], [7, 9]], PAL.steel2);
      p.poly([[14, 8], [19, 10], [18, 15], [14, 19], [10, 15], [9, 10]], PAL.petal3);
      p.ellipse(14, 13, 2.4, 2.4, PAL.amber3);
      break;
    case 'twin-fang':
      p.line(5, 22, 22, 5, 2.6, PAL.steel3);
      p.line(6, 5, 22, 22, 2.6, PAL.petal3);
      p.rect(4, 20, 4, 4, acc);
      p.rect(20, 20, 4, 4, acc);
      break;
    case 'mirror-heart':
      p.ellipse(10, 11, 5.4, 5.4, PAL.petal3);
      p.ellipse(18, 11, 5.4, 5.4, PAL.petal3);
      p.poly([[5, 14], [23, 14], [14, 24]], PAL.petal3);
      p.line(14, 8, 11, 14, 1.6, PAL.steel4);
      p.line(11, 14, 15, 17, 1.6, PAL.steel4);
      p.ellipse(9, 10, 1.8, 1.8, PAL.petal4);
      break;
    case 'long-reach':
      p.line(4, 20, 22, 6, 2.6, PAL.steel3);
      p.poly([[22, 6], [16, 6], [20, 11]], acc);
      p.line(7, 23, 24, 23, 1.6, PAL.steel1);
      p.line(10, 20, 10, 23, 1.6, PAL.steel1);
      p.line(16, 16, 16, 23, 1.6, PAL.steel1);
      break;
    case 'wind-step':
      p.arc(12, 14, 7, 5, 2.4, 3.3, 5.6, PAL.steel3);
      p.arc(14, 18, 8, 5, 2.2, 3.5, 5.9, PAL.fox3);
      p.line(6, 10, 17, 10, 1.8, PAL.steel2);
      p.line(9, 22, 22, 22, 1.8, PAL.steel2);
      p.poly([[22, 14], [25, 17], [22, 20], [22, 18], [12, 18], [12, 16], [22, 16]], acc);
      break;
    default: break;
  }
  p.outline(INK, false);
  return p.canvas;
}

// Skill card art uses a larger 40x40 rendering of the same pictogram.
function bigIconSprite(kind) {
  const small = iconSprite(kind);
  const p = new Pen(40, 40);
  p.rect(0, 0, 40, 40, PAL.night1);
  p.rect(1, 1, 38, 38, PAL.night2);
  p.rect(1, 1, 38, 1, PAL.steel0);
  p.g.imageSmoothingEnabled = false;
  // Upscale the inner 24x24 art to 36x36 (crisp nearest, 1.5x handled by drawImage? use 36 integer from 24 = 1.5)
  // Instead draw the 24x24 icon area at 24x24 centered, clean and uncramped.
  p.g.drawImage(small, 2, 2, 24, 24, 8, 8, 24, 24);
  p.rect(4, 4, 3, 1, PAL.amber2); p.rect(4, 4, 1, 3, PAL.amber2);
  p.rect(33, 36, 3, 1, PAL.amber1); p.rect(35, 34, 1, 3, PAL.amber1);
  return p.canvas;
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

function wrap(canvas, ax, ay) {
  return {
    canvas, w: canvas.width, h: canvas.height, ax, ay,
    white: makeTint(canvas, PAL.paper),
    cool: makeTint(canvas, PAL.steel3),
    pink: makeTint(canvas, PAL.petal3),
    gold: makeTint(canvas, PAL.amber4),
    jade: makeTint(canvas, PAL.fox3),
    warm: makeTint(canvas, PAL.verm4),
    dark: makeTint(canvas, PAL.night0),
  };
}

let cached = null;

export function getSprites() {
  if (cached) return cached;
  const spr = {};
  const add = (name, obj) => { spr[name] = wrap(obj.canvas, obj.ax, obj.ay); };
  add('hina_sakura_idle', hinaSprite('sakura', 'idle'));
  add('hina_sakura_run', hinaSprite('sakura', 'run'));
  add('hina_sakura_attack', hinaSprite('sakura', 'attack'));
  add('hina_sakura_cast', hinaSprite('sakura', 'cast'));
  add('hina_sakura_hurt', hinaSprite('sakura', 'hurt'));
  add('hina_ink_idle', hinaSprite('ink', 'idle'));
  add('hina_ink_run', hinaSprite('ink', 'run'));
  add('hina_ink_attack', hinaSprite('ink', 'attack'));
  add('hina_ink_cast', hinaSprite('ink', 'cast'));
  add('hina_ink_hurt', hinaSprite('ink', 'hurt'));
  add('chochin', chochinSprite(false));
  add('chochin_open', chochinSprite(true));
  add('kasa', kasaSprite(false));
  add('kasa_open', kasaSprite(true));
  add('sumi', sumiSprite());
  add('koi', koiSprite());
  add('oni', oniSprite());
  add('bell_widow', bellWidowSprite(false));
  add('bell_widow_rage', bellWidowSprite(true));
  add('ink_crane', inkCraneSprite(false));
  add('ink_crane_rage', inkCraneSprite(true));
  add('thief_idle', hinaSprite('thief', 'idle'));
  add('thief_attack', hinaSprite('thief', 'attack'));
  const icons = {};
  for (const k of ICON_KINDS) icons[k] = { small: iconSprite(k), big: bigIconSprite(k) };
  cached = { spr, icons };
  return cached;
}
