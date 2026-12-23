// Kiku, the nine-tailed consultant: a 40x40 dialogue portrait.
//
// Same moon-round framing language as HINA_PORTRAIT so the two can sit in one
// dialogue box. Two-frame blink, compiled like every other sprite and
// registered as 'kiku_portrait'. WS-13 draws it with:
//
//   import { KIKU_PORTRAIT } from '../art/kiku.js';
//   drawSprite(ctx, KIKU_PORTRAIT, frame, x + 20, y + 20);
//
// (anchor is the centre, [20,20], so x/y is the portrait's top-left corner).

import { Paint } from './kit.js';
import { compileSprite, registerSprite } from './sprite.js';

const LEGEND = {
  k: 'ink1', K: 'ink0', p: 'night3',
  m: 'steel1', M: 'steel2', N: 'steel3', S: 'steel4',
  a: 'petal1', A: 'petal2', B: 'petal3',
  j: 'fox0', J: 'fox1', q: 'fox2', Q: 'fox3', R: 'fox4',
  g: 'amber0', G: 'amber1', Y: 'amber2', Z: 'amber3',
  v: 'vermilion1', V: 'vermilion2',
};

function base() {
  const P = new Paint(40, 40, '.');
  // Ears first, behind the head: tall triangles, jade inside.
  for (const side of [-1, 1]) {
    const ex = 20 + side * 8;
    for (let i = 0; i < 12; i++) {
      const half = Math.max(1, 5 - Math.floor(i / 2));
      for (let x = -half; x <= half; x++) {
        const edge = Math.abs(x) >= half - 1;
        P.set(ex + x, 3 + i, edge ? 'k' : i < 7 ? 'A' : 'a');
      }
    }
    P.set(ex, 5, 'B');
    P.set(ex - 1, 8, 'a');
  }
  // Head mass: a wide fox face, pointed chin.
  P.ellipse(20, 22, 12, 10, 'k');
  P.ellipse(19, 21, 11, 9, 'S');
  P.ellipse(20, 24, 10, 8, 'N');
  P.ellipse(17, 19, 8, 7, 'S');
  // Cheek ruffs: three spikes each side.
  for (const side of [-1, 1]) {
    const bx = 20 + side * 12;
    for (let i = 0; i < 3; i++) {
      P.set(bx, 22 + i * 3, 'k');
      P.set(bx + side, 22 + i * 3, 'N');
      P.set(bx - side, 23 + i * 3, 'M');
    }
  }
  // Forehead marking: a jade crescent.
  P.set(20, 12, 'J');
  P.set(19, 13, 'q');
  P.set(21, 13, 'q');
  P.set(18, 14, 'J');
  P.set(22, 14, 'J');
  P.set(20, 15, 'j');
  // Muzzle: a white wedge with a dark nose.
  P.ellipse(20, 28, 5, 4, 'S');
  P.ellipse(20, 29, 4, 3, 'N');
  P.set(20, 27, 'k');
  P.set(19, 27, 'K');
  P.set(21, 27, 'K');
  P.set(20, 29, 'm');
  // Blush.
  P.set(13, 27, 'A');
  P.set(27, 27, 'A');
  P.set(12, 28, 'a');
  P.set(28, 28, 'a');
  // Earrings: gold rings, one pixel of shine.
  for (const side of [-1, 1]) {
    const ex = 20 + side * 14;
    P.set(ex, 20, 'G');
    P.set(ex, 21, 'Y');
    P.set(ex, 22, 'G');
    P.set(ex + side, 21, 'g');
  }
  // Foxfire wisps off the shoulders.
  P.set(6, 33, 'q');
  P.set(5, 34, 'J');
  P.set(6, 35, 'j');
  P.set(33, 33, 'q');
  P.set(34, 34, 'J');
  P.set(33, 35, 'j');
  return P;
}

function eyes(P, blink = false, half = false) {
  const draw = (x, side) => {
    if (blink) {
      P.hline(x, x + 5, 21, 'k');
      P.set(x + 2, 22, 'm');
      return;
    }
    const h = half ? 2 : 4;
    // Almond socket, wide enough to read at 1x.
    P.rect(x, 19, 6, h, 'k');
    P.rect(x + 1, 19, 4, h - 1, 'Q');
    P.rect(x + 2, 20, 2, h - 2, 'K');
    P.set(x + 1, 19, 'R');
    P.set(x + 3, 20, 'R');
    // Smug lid, tilted inward toward the nose.
    P.set(x + (side < 0 ? 0 : 5), 18, 'k');
    P.set(x + (side < 0 ? 1 : 4), 18, 'M');
    P.set(x + (side < 0 ? 2 : 3), 18, 'N');
  };
  draw(10, -1);
  draw(24, 1);
}

function frame(blink, half) {
  const P = base();
  eyes(P, blink, half);
  // Moon-round frame, last so nothing paints over it.
  P.circle(19.5, 19.5, 19, 'k');
  P.circle(19.5, 19.5, 18, 'G');
  P.circle(19.5, 19.5, 17, 'g');
  return P.out();
}

export const KIKU_FRAMES = {
  open: frame(false, false),
  blink: frame(true, false),
  half: frame(false, true),
};

export const KIKU_PORTRAIT = compileSprite({
  w: 40,
  h: 40,
  anchor: [20, 20],
  legend: LEGEND,
  frames: [KIKU_FRAMES.open, KIKU_FRAMES.open, KIKU_FRAMES.open, KIKU_FRAMES.blink, KIKU_FRAMES.half],
  states: {
    idle: { frames: [0, 0, 0, 1, 2], loop: true, fps: 2 },
    blink: { frames: [1], loop: false, fps: 2 },
  },
  fps: 2,
  name: 'kiku_portrait',
});
registerSprite('kiku_portrait', KIKU_PORTRAIT);
