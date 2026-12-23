// Skill and passive icons: crisp 28x28 pictograms and 40x40 card tiles.

import { PAL, TAU } from './core.js';
import { Pen } from './art.js';

const INK = PAL.ink0;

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

export function buildIcons() {
  const icons = {};
  for (const k of ICON_KINDS) icons[k] = { small: iconSprite(k), big: bigIconSprite(k) };
  return icons;
}
