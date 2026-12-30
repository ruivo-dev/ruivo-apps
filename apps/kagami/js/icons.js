// Skill and passive icons: crisp 28x28 pictograms and 40x40 card tiles.

import { PAL, TAU } from './core.js';
import { Pen } from './art.js';

const INK = PAL.ink0;

export const ICON_KINDS = [
  'petal-storm', 'chain-draw', 'mirror-image', 'glass-bell', 'foxfire-step',
  'ink-tide', 'plum-rain', 'sakura-guard', 'twin-fang', 'mirror-heart',
  'long-reach', 'wind-step', 'fox-swap', 'lotus-bloom', 'blade-flurry', 'thunder-seal',
  'fox-vigor', 'moon-siphon', 'quick-draw', 'cleave-mastery', 'thorn-retaliate',
  'star-needle', 'cinder-fan', 'mirror-bulwark', 'keen-edge', 'flow-state', 'moon-vow',
  'dash-fang', 'parry-tempo', 'tempest-bloom', 'mirror-barrage', 'storm-seal',
];
const ICON_ALIAS = {
  'star-needle': 'blade-flurry', 'cinder-fan': 'foxfire-step', 'mirror-bulwark': 'mirror-image',
  'keen-edge': 'cleave-mastery', 'flow-state': 'wind-step', 'moon-vow': 'moon-siphon',
  'dash-fang': 'wind-step', 'parry-tempo': 'quick-draw', 'tempest-bloom': 'petal-storm',
  'mirror-barrage': 'blade-flurry', 'storm-seal': 'thunder-seal',
};

function iconSprite(kind) {
  kind = ICON_ALIAS[kind] || kind;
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
    case 'fox-swap':
      p.poly([[14, 3], [21, 10], [22, 17], [18, 23], [10, 23], [6, 17], [8, 11], [12, 13]], PAL.fox2);
      p.poly([[14, 7], [18, 13], [18, 19], [14, 22], [11, 19], [11, 14], [14, 15]], PAL.fox3);
      p.line(3, 22, 9, 16, 2.2, PAL.fox4); p.line(19, 9, 25, 4, 2.2, PAL.fox4);
      p.poly([[14, 12], [16, 17], [15, 20], [13, 20], [12, 17]], PAL.fox4);
      break;
    case 'lotus-bloom':
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6, x = 14 + Math.cos(a) * 6.5, y = 15 + Math.sin(a) * 5;
        p.ellipse(x, y, 4.2, 3, i % 2 ? PAL.petal3 : PAL.petal2);
      }
      p.ellipse(14, 15, 4, 3.4, PAL.amber3); p.ellipse(14, 15, 2, 1.6, PAL.paper);
      p.line(14, 20, 14, 26, 2, PAL.fox2); p.line(14, 23, 9, 25, 1.6, PAL.fox3); p.line(14, 23, 19, 25, 1.6, PAL.fox3);
      break;
    case 'blade-flurry':
      for (const [dx, dy] of [[-5, 4], [0, -1], [5, 4]]) {
        p.line(7 + dx, 21 - dy, 20 + dx, 7 - dy, 2.2, PAL.steel4);
        p.poly([[20 + dx, 7 - dy], [17 + dx, 8 - dy], [19 + dx, 11 - dy]], PAL.paper);
        p.rect(7 + dx - 2, 20 - dy - 2, 4, 4, acc);
      }
      break;
    case 'thunder-seal':
      p.rect(4, 4, 20, 20, PAL.ink0); p.rect(6, 6, 16, 16, PAL.amber1); p.rect(8, 8, 12, 12, PAL.amber3);
      p.rect(10, 10, 8, 8, PAL.ink1); p.poly([[14, 11], [11, 16], [14, 16], [13, 21], [18, 14], [15, 14]], acc);
      break;
    case 'fox-vigor':
      p.poly([[14, 4], [22, 8], [22, 15], [14, 24], [6, 15], [6, 8]], PAL.verm2);
      p.poly([[14, 6], [20, 9], [20, 14], [14, 21], [8, 14], [8, 9]], PAL.petal3);
      p.rect(13, 10, 2, 8, PAL.paper); p.rect(10, 13, 8, 2, PAL.paper);
      break;
    case 'moon-siphon':
      p.ellipse(14, 14, 9, 9, PAL.steel4); p.ellipse(17, 11, 8, 8, PAL.night2);
      p.poly([[5, 20], [9, 14], [12, 20]], PAL.steel3); p.poly([[15, 21], [19, 13], [23, 21]], PAL.steel2);
      p.px(8, 7, PAL.paper); p.px(21, 8, PAL.paper); p.px(19, 4, acc);
      break;
    case 'quick-draw':
      p.poly([[5, 9], [15, 7], [21, 12], [19, 19], [11, 22], [5, 19]], PAL.steel2);
      p.poly([[8, 11], [15, 10], [18, 13], [17, 17], [11, 19], [8, 17]], PAL.steel4);
      p.line(3, 23, 24, 5, 2, acc); p.line(21, 20, 25, 24, 2.2, PAL.verm3);
      break;
    case 'cleave-mastery':
      p.arc(14, 17, 11, 9, 3.6, 3.7, 5.8, PAL.petal3);
      p.arc(14, 17, 8, 6, 2.4, 3.9, 5.6, PAL.paper);
      p.line(14, 21, 24, 7, 2.4, PAL.steel4); p.rect(9, 19, 6, 4, acc);
      p.px(6, 8, PAL.petal2); p.px(21, 4, PAL.petal2);
      break;
    case 'thorn-retaliate':
      p.poly([[14, 4], [18, 11], [24, 10], [19, 16], [21, 23], [14, 19], [7, 23], [9, 16], [4, 10], [10, 11]], PAL.verm3);
      p.poly([[14, 8], [16, 13], [20, 13], [17, 16], [18, 20], [14, 17], [10, 20], [11, 16], [8, 13], [12, 13]], PAL.petal3);
      p.ellipse(14, 14, 2.2, 2.2, acc);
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
