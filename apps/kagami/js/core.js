// KAGAMI core: constants, palette, math, input, fixed-step loop, pixel font,
// synthesised audio and save storage. No game rules live here.

export const W = 640;
export const H = 360;

export const PAL = {
  night0: '#070a14', night1: '#0d1626', night2: '#15233b', night3: '#1f3352',
  steel0: '#2c4a6b', steel1: '#6992b0', steel2: '#7ba3bf', steel3: '#b4d3e6', steel4: '#e9f5fc',
  verm0: '#3f101c', verm1: '#7a1a2a', verm2: '#b82a31', verm3: '#e84a3c', verm4: '#ff8f66',
  amber0: '#4d2c12', amber1: '#8a4e1c', amber2: '#cf8527', amber3: '#f6c453', amber4: '#ffe9a8',
  petal0: '#6e2947', petal1: '#a63e63', petal2: '#dd7695', petal3: '#f5b0c3', petal4: '#ffe3ea',
  fox0: '#0f3a37', fox1: '#1c6559', fox2: '#359c84', fox3: '#7fe0b8', fox4: '#d2fff0',
  skin0: '#8a4e3e', skin1: '#c47c5c', skin2: '#eab08c',
  paper: '#fff8ec', ink0: '#080d1a', ink1: '#101a2c',
  // A few hand-picked in-between tones for the painted floors and mists.
  floor0: '#101d33', floor1: '#1b304e', floor2: '#274366', floorHi: '#36597f',
  mist: '#3d6072', moss0: '#103436', moss1: '#184a44', moss2: '#256156',
};

export const PAL_LIST = Object.values(PAL);

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const sign = (v) => (v < 0 ? -1 : 1);
export const TAU = Math.PI * 2;

export function rng32(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function angleDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

// ---------------------------------------------------------------------------
// Input. Presses are buffered on the loop clock so an input made during
// hitstop or a lunge still comes out on the first legal frame.
// ---------------------------------------------------------------------------

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyJ: 'light', KeyK: 'heavy', KeyL: 'parry', KeyF: 'flip',
  Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  Digit1: 'skill1', Digit2: 'skill2', Digit3: 'skill3', KeyQ: 'cast',
  Numpad1: 'skill1', Numpad2: 'skill2', Numpad3: 'skill3',
  KeyM: 'map', Enter: 'confirm', NumpadEnter: 'confirm',
  Escape: 'pause',
};

const INPUT_ACTIONS = [
  'up', 'down', 'left', 'right', 'light', 'heavy', 'parry', 'flip', 'dash', 'cast',
  'skill1', 'skill2', 'skill3', 'map', 'confirm', 'pause',
];
const MOVE_ACTIONS = ['up', 'down', 'left', 'right'];

export function createInput({ target = typeof window !== 'undefined' ? window : null } = {}) {
  const held = Object.create(null);
  const pressedAt = Object.create(null);
  let clock = 0;
  let onFirst = null;
  const axis = { x: 0, y: 0 };

  for (const a of INPUT_ACTIONS) { held[a] = false; pressedAt[a] = -1e9; }

  function press(action) {
    pressedAt[action] = clock;
    if (onFirst) { const fn = onFirst; onFirst = null; fn(); }
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Let native buttons/links handle Enter/Space (e.g. RELOAD ART, RELOAD GAME).
    const el = e.target;
    const tag = el && el.tagName ? String(el.tagName).toUpperCase() : '';
    if ((e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') && (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el && el.isContentEditable))) return;
    const action = KEYMAP[e.code];
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    if (!held[action]) press(action);
    held[action] = true;
  }

  function onKeyUp(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    e.preventDefault();
    held[action] = false;
  }

  function onBlur() { for (const a of INPUT_ACTIONS) held[a] = false; }

  const input = {
    held,
    pressedAt,
    firstInput(fn) { onFirst = fn; },
    setClock(v) { clock = v; },
    attach() {
      if (!target) return input;
      target.addEventListener('keydown', onKeyDown);
      target.addEventListener('keyup', onKeyUp);
      target.addEventListener('blur', onBlur);
      return input;
    },
    down(action) { return Boolean(held[action]); },
    clearTaps() { for (const a of INPUT_ACTIONS) pressedAt[a] = -1e9; },
    // A press within `buf` seconds is consumed by the first caller.
    tap(action, buf = 0.18) {
      const t = pressedAt[action];
      if (t !== -1e9 && clock - t <= buf) { pressedAt[action] = -1e9; return true; }
      return false;
    },
    peek(action, buf = 0.18) {
      const t = pressedAt[action];
      return t !== -1e9 && clock - t <= buf;
    },
    consume(action) { pressedAt[action] = -1e9; },
    press,
    hold(action, on = true) { if (on && !held[action]) press(action); held[action] = on; },
    releaseAll() { for (const a of INPUT_ACTIONS) held[a] = false; },
    axis(out = axis) {
      out.x = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      out.y = (held.down ? 1 : 0) - (held.up ? 1 : 0);
      const l = Math.hypot(out.x, out.y);
      if (l > 1) { out.x /= l; out.y /= l; }
      return out;
    },
  };
  return input;
}

// ---------------------------------------------------------------------------
// Fixed step loop. 60 Hz simulation, render once per animation frame.
// ---------------------------------------------------------------------------

export function createLoop({ tick, render, hz = 60 }) {
  const STEP = 1 / hz;
  let raf = 0;
  let last = 0;
  let acc = 0;
  const state = { manual: false, running: false, clock: 0, steps: 0 };

  function stepOnce() {
    state.clock += STEP;
    state.steps++;
    tick(STEP, state.clock);
  }

  function frame(now) {
    if (!state.running) return;
    raf = requestAnimationFrame(frame);
    if (state.manual) return;
    if (!last) last = now;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 5) { acc -= STEP; n++; stepOnce(); }
    if (n === 5) acc = 0;
    render();
  }

  return {
    state,
    STEP,
    start() {
      if (state.running) return;
      state.running = true;
      last = 0; acc = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() { cancelAnimationFrame(raf); state.running = false; },
    setManual(v) { state.manual = Boolean(v); },
    advance(n = 1) {
      for (let i = 0; i < n; i++) stepOnce();
      render();
    },
  };
}

// ---------------------------------------------------------------------------
// 5x7 pixel font. Uppercase only; all glyphs are drawn as whole pixels.
// ---------------------------------------------------------------------------

const G = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#...#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.....', '..#..'],
  ',': ['.....', '.....', '.....', '.....', '.....', '..#..', '.#...'],
  ':': ['.....', '..#..', '.....', '.....', '.....', '..#..', '.....'],
  ';': ['.....', '..#..', '.....', '.....', '.....', '..#..', '.#...'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  '>': ['.....', '.#...', '..#..', '...#.', '..#..', '.#...', '.....'],
  '<': ['.....', '...#.', '..#..', '.#...', '..#..', '...#.', '.....'],
  '[': ['..##.', '..#..', '..#..', '..#..', '..#..', '..#..', '..##.'],
  ']': ['.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.##..'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '%': ['##..#', '##.#.', '..#..', '.#...', '#..##', '..###', '.....'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '·': ['.....', '.....', '.....', '..#..', '.....', '.....', '.....'],
  '↑': ['..#..', '.###.', '#.#.#', '..#..', '..#..', '..#..', '.....'],
  '↓': ['.....', '..#..', '..#..', '..#..', '#.#.#', '.###.', '..#..'],
  '←': ['.....', '..#..', '.#...', '#####', '.#...', '..#..', '.....'],
  '→': ['.....', '..#..', '...#.', '#####', '...#.', '..#..', '.....'],
  '×': ['.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....'],
  '&': ['.#...', '#.#..', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '—': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '•': ['.....', '.....', '..#..', '.###.', '..#..', '.....', '.....'],
};
export function hasGlyph(ch) { return Object.prototype.hasOwnProperty.call(G, ch); }

export function textWidth(str, size = 1) {
  return str.length ? (str.length * 6 - 1) * size : 0;
}

export function drawText(ctx, str, x, y, opts = {}) {
  const { size = 1, color = PAL.paper, shadow = null, outline = null, align = 'left', alpha = 1 } = opts;
  const s = String(str).toUpperCase();
  if (outline) {
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      drawText(ctx, s, x + ox * size, y + oy * size, { size, color: outline, align, alpha });
    }
  }
  if (shadow) {
    drawText(ctx, s, x + size, y + size, { size, color: shadow, align, alpha });
  }
  let sx = Math.round(x);
  if (align === 'center') sx = Math.round(x - textWidth(s, size) / 2);
  else if (align === 'right') sx = Math.round(x - textWidth(s, size));
  let cx = sx;
  const cy = Math.round(y);
  const prev = ctx.globalAlpha;
  if (alpha !== 1) ctx.globalAlpha = prev * alpha;
  ctx.fillStyle = color;
  for (const ch of s) {
    const glyph = G[ch] || G['?'];
    for (let row = 0; row < 7; row++) {
      const line = glyph[row];
      for (let col = 0; col < 5; col++) {
        if (line[col] === '#') ctx.fillRect(cx + col * size, cy + row * size, size, size);
      }
    }
    cx += 6 * size;
  }
  if (alpha !== 1) ctx.globalAlpha = prev;
}


// ---------------------------------------------------------------------------
// 7x9 heavy display alphabet for titles, act cards and boss names. Body copy
// stays on the 5x7 face; display lettering has 2px stems and wider tracking.
// ---------------------------------------------------------------------------
const D = {
  A: ['..###..', '.##.##.', '##...##', '##...##', '#######', '##...##', '##...##', '##...##', '##...##'],
  B: ['######.', '##...##', '##...##', '##...##', '######.', '##...##', '##...##', '##...##', '######.'],
  C: ['.#####.', '##...##', '##.....', '##.....', '##.....', '##.....', '##.....', '##...##', '.#####.'],
  D: ['#####..', '##..##.', '##...##', '##...##', '##...##', '##...##', '##...##', '##..##.', '#####..'],
  E: ['#######', '##.....', '##.....', '##.....', '#####..', '##.....', '##.....', '##.....', '#######'],
  F: ['#######', '##.....', '##.....', '##.....', '#####..', '##.....', '##.....', '##.....', '##.....'],
  G: ['.#####.', '##...##', '##.....', '##.....', '##..###', '##...##', '##...##', '##...##', '.#####.'],
  H: ['##...##', '##...##', '##...##', '##...##', '#######', '##...##', '##...##', '##...##', '##...##'],
  I: ['#######', '..###..', '..###..', '..###..', '..###..', '..###..', '..###..', '..###..', '#######'],
  J: ['..#####', '....##.', '....##.', '....##.', '....##.', '....##.', '....##.', '##..##.', '.####..'],
  K: ['##...##', '##..##.', '##.##..', '####...', '###....', '####...', '##.##..', '##..##.', '##...##'],
  L: ['##.....', '##.....', '##.....', '##.....', '##.....', '##.....', '##.....', '##.....', '#######'],
  M: ['##...##', '###.###', '#######', '##.#.##', '##...##', '##...##', '##...##', '##...##', '##...##'],
  N: ['##...##', '###..##', '###..##', '##.#.##', '##.#.##', '##..###', '##..###', '##...##', '##...##'],
  O: ['.#####.', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '.#####.'],
  P: ['######.', '##...##', '##...##', '##...##', '######.', '##.....', '##.....', '##.....', '##.....'],
  Q: ['.#####.', '##...##', '##...##', '##...##', '##...##', '##.#.##', '##..##.', '##...##', '.###.##'],
  R: ['######.', '##...##', '##...##', '##...##', '######.', '##.##..', '##..##.', '##...##', '##...##'],
  S: ['.######', '##.....', '##.....', '##.....', '.#####.', '.....##', '.....##', '.....##', '######.'],
  T: ['#######', '..###..', '..###..', '..###..', '..###..', '..###..', '..###..', '..###..', '..###..'],
  U: ['##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '.#####.'],
  V: ['##...##', '##...##', '##...##', '##...##', '##...##', '.##.##.', '.##.##.', '..###..', '...#...'],
  W: ['##...##', '##...##', '##...##', '##...##', '##...##', '##.#.##', '#######', '###.###', '##...##'],
  X: ['##...##', '##...##', '.##.##.', '..###..', '...#...', '..###..', '.##.##.', '##...##', '##...##'],
  Y: ['##...##', '##...##', '.##.##.', '..###..', '..###..', '..###..', '..###..', '..###..', '..###..'],
  Z: ['#######', '.....##', '....##.', '...##..', '..##...', '.##....', '##.....', '##.....', '#######'],
  0: ['.#####.', '##...##', '##..###', '##.#.##', '##.#.##', '###..##', '##...##', '##...##', '.#####.'],
  1: ['..###..', '.####..', '...##..', '...##..', '...##..', '...##..', '...##..', '...##..', '#######'],
  2: ['.#####.', '##...##', '.....##', '....##.', '...##..', '..##...', '.##....', '##.....', '#######'],
  3: ['######.', '.....##', '.....##', '.....##', '.#####.', '.....##', '.....##', '.....##', '######.'],
  4: ['##...##', '##...##', '##...##', '##...##', '#######', '.....##', '.....##', '.....##', '.....##'],
  5: ['#######', '##.....', '##.....', '##.....', '######.', '.....##', '.....##', '.....##', '######.'],
  6: ['.#####.', '##.....', '##.....', '##.....', '######.', '##...##', '##...##', '##...##', '.#####.'],
  7: ['#######', '.....##', '....##.', '....##.', '...##..', '...##..', '..##...', '..##...', '..##...'],
  8: ['.#####.', '##...##', '##...##', '##...##', '.#####.', '##...##', '##...##', '##...##', '.#####.'],
  9: ['.#####.', '##...##', '##...##', '##...##', '.######', '.....##', '.....##', '.....##', '.#####.'],
  ' ': ['.......', '.......', '.......', '.......', '.......', '.......', '.......', '.......', '.......'],
};
const dispFallback = new Map();
function dispRows(ch) {
  if (D[ch]) return D[ch];
  if (!dispFallback.has(ch)) {
    const g = G[ch] || G['?'];
    dispFallback.set(ch, ['.......', ...g.map((r) => `.${r}.`), '.......']);
  }
  return dispFallback.get(ch);
}
export function displayWidth(str, scale = 1) {
  return str.length ? (str.length * 8 - 1) * scale : 0;
}
export function drawDisplay(ctx, str, x, y, opts = {}) {
  const { scale = 1, color = PAL.paper, shadow = null, outline = null, align = 'left', alpha = 1 } = opts;
  const s = String(str).toUpperCase();
  const stepX = 8 * scale;
  let sx = Math.round(x);
  if (align === 'center') sx = Math.round(x - displayWidth(s, scale) / 2);
  else if (align === 'right') sx = Math.round(x - displayWidth(s, scale));
  const cy = Math.round(y);
  const paint = (ox, oy, col) => {
    ctx.fillStyle = col;
    let cx = sx + ox;
    for (const ch of s) {
      const rows = dispRows(ch);
      for (let r = 0; r < 9; r++) {
        const row = rows[r];
        for (let c = 0; c < 7; c++) {
          if (row[c] === '#') ctx.fillRect(cx + c * scale, cy + oy + r * scale, scale, scale);
        }
      }
      cx += stepX;
    }
  };
  const prev = ctx.globalAlpha;
  if (alpha !== 1) ctx.globalAlpha = prev * alpha;
  if (outline) {
    paint(-scale, 0, outline); paint(scale, 0, outline); paint(0, -scale, outline); paint(0, scale, outline);
  }
  if (shadow) paint(scale, scale, shadow);
  paint(0, 0, color);
  if (alpha !== 1) ctx.globalAlpha = prev;
}

export function wrapLines(str, maxWidth, size = 1) {
  const words = String(str).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (textWidth(test, size) > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------------------
// Audio. All sound is synthesised: small WebAudio SFX and a stepped koto/taiko
// loop per scene. Created lazily on the first input so autoplay never blocks.
// ---------------------------------------------------------------------------

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.enabled = true;
    this.volume = 0.8;
    this.track = null;
    this.step = 0;
    this.nextT = 0;
    this.trackDefs = {
      title: { step: 0.26, root: 62, melody: [0, -1, 3, -1, 7, -1, 5, -1, 3, -1, 7, -1, 10, -1, 7, -1], bass: [0, -1, -1, -1, -1, -1, -1, -1, 5, -1, -1, -1, -1, -1, -1, -1], drum: 0 },
      shrine: { step: 0.2, root: 62, melody: [0, 3, 7, 3, 10, 7, 3, 7, 0, 3, 7, 10, 12, 10, 7, 3], bass: [0, -1, -1, 0, -1, -1, 7, -1, 0, -1, -1, 0, -1, -1, 5, -1], drum: 1 },
      bamboo: { step: 0.22, root: 65, melody: [0, -1, 2, 5, -1, 7, -1, 5, 10, -1, 7, 5, -1, 2, -1, 0], bass: [0, -1, -1, -1, 5, -1, -1, -1, 0, -1, -1, -1, 7, -1, -1, -1], drum: 0 },
      sanctum: { step: 0.21, root: 64, melody: [0, 7, 3, 10, 12, 10, 7, 3, 5, 12, 7, 14, 15, 12, 10, 7], bass: [0, -1, -1, -1, -1, -1, 7, -1, 5, -1, -1, -1, -1, -1, 3, -1], drum: 1 },
      boss: { step: 0.155, root: 57, melody: [0, 3, 2, 7, 3, 10, 0, 3, 7, 3, 12, 10, 7, 5, 3, 2, 0, 3, 2, 7, 10, 12, 10, 7, 5, 3, 2, 0, 3, 5, 7, 10], bass: [0, -1, 0, -1, -1, -1, 5, -1, 0, -1, 0, -1, -1, -1, 7, -1], drum: 2 },
      boss_p2: { step: 0.132, root: 56, melody: [0, 3, 2, 7, 3, 10, 0, 3, 7, 3, 12, 15, 12, 10, 7, 3, 0, 3, 2, 7, 10, 12, 15, 12, 10, 7, 5, 3, 2, 0, 3, 7], bass: [0, -1, 0, -1, -1, -1, 5, -1, 0, -1, 0, -1, -1, -1, 7, -1], drum: 2 },
      ending: { step: 0.3, root: 62, melody: [0, -1, 7, -1, 10, -1, 12, -1, 10, -1, 7, -1, 5, -1, 3, -1], bass: [0, -1, -1, -1, -1, -1, -1, -1, 5, -1, -1, -1, -1, -1, -1, -1], drum: 0 },
    };
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      if (this.enabled && !this.musicNode && this.track) this.startSampleMusic(this.track);
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const ctx = new AC();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 20; comp.ratio.value = 6;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? 0.72 * (this.volume ?? 0.8) : 0;
      this.master.connect(comp); comp.connect(ctx.destination);
      this.musicGain = ctx.createGain(); this.musicGain.gain.value = 0.42; this.musicGain.connect(this.master);
      this.sfxGain = ctx.createGain(); this.sfxGain.gain.value = 0.85; this.sfxGain.connect(this.master);
      // Shared reverb send for music + ambience (decaying noise impulse).
      const conv = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 1.8);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      conv.buffer = ir;
      const wet = ctx.createGain(); wet.gain.value = 0.22; conv.connect(wet); wet.connect(this.master);
      this.reverb = conv;
      this.sampleBus = ctx.createGain(); this.sampleBus.gain.value = 1; this.sampleBus.connect(this.master); this.sampleBus.connect(conv);
      this.ambienceGain = ctx.createGain(); this.ambienceGain.gain.value = 0; this.ambienceGain.connect(this.master);
      // Looping filtered-noise ambience bed, level set per track.
      const ab = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
      const ad = ab.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < ad.length; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.08; ad[i] = lp; }
      this.ambSource = ctx.createBufferSource(); this.ambSource.buffer = ab; this.ambSource.loop = true;
      this.ambFilter = ctx.createBiquadFilter(); this.ambFilter.type = 'bandpass'; this.ambFilter.frequency.value = 700; this.ambFilter.Q.value = 0.5;
      this.ambSource.connect(this.ambFilter); this.ambFilter.connect(this.ambienceGain);
      try { this.ambSource.start(); } catch (e) { /* ignore */ }
      if (this.track) this.startSampleMusic(this.track);
      // Music is fetched scene-by-scene inside startSampleMusic (current track
      // only) so the first input unlocks just one ~7 MB loop instead of all 7.
      this._preloaded = true;
      return true;
    } catch { return false; }
  }

  setEnabled(v) {
    this.enabled = Boolean(v);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.enabled ? 0.72 * (this.volume ?? 0.8) : 0, this.ctx.currentTime, 0.03);
    if (this.enabled && this.ctx && !this.musicNode && this.track) this.startSampleMusic(this.track);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.enabled ? 0.72 * this.volume : 0, this.ctx.currentTime, 0.03);
  }

  async loadMusicBuffer(name) {
    if (!this.ctx) return null;
    this.musicBuffers = this.musicBuffers || {};
    if (this.musicBuffers[name]) return this.musicBuffers[name];
    if (this.musicLoading && this.musicLoading[name]) return this.musicLoading[name];
    // Round 16: music ships as AAC (.m4a) — ~50 MB of WAV masters cut to ~5 MB.
    const p = fetch(`./assets/music/${name}.m4a`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('music ' + r.status))))
      .then((ab) => new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)))
      .then((buf) => { this.musicBuffers[name] = buf; return buf; })
      .catch(() => null);
    this.musicLoading = this.musicLoading || {};
    this.musicLoading[name] = p;
    return p;
  }

  stopSampleMusic(fade = 0.25) {
    const cur = this.musicNode;
    if (!cur || !this.ctx) return;
    this.musicNode = null;
    const t = this.ctx.currentTime;
    try { cur.gain.gain.cancelScheduledValues(t); cur.gain.gain.setValueAtTime(cur.gain.gain.value, t); cur.gain.gain.linearRampToValueAtTime(0.0001, t + fade); } catch (e) { /* ignore */ }
    const src = cur.src;
    setTimeout(() => { try { src.stop(); } catch (e) { /* ignore */ } }, Math.ceil(fade * 1000) + 60);
  }

  startSampleMusic(name) {
    if (!this.ctx) return;
    this.musicBuffers = this.musicBuffers || {};
    const token = (this.trackToken = (this.trackToken || 0) + 1);
    this.loadMusicBuffer(name).then((buf) => {
      if (!buf || token !== this.trackToken || this.track !== name) return;
      this.stopSampleMusic(0.35);
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const gain = ctx.createGain(); gain.gain.value = 0.0001;
      src.connect(gain); gain.connect(this.sampleBus || this.musicGain || this.master);
      const t = ctx.currentTime;
      gain.gain.linearRampToValueAtTime(0.62, t + 0.35);
      try { src.start(t); } catch (e) { /* ignore */ }
      this.musicNode = { src, gain, name };
    });
    // Ambience bed character per track
    if (this.ambFilter && this.ambienceGain) {
      const cfg = {
        title: [520, 0.045], shrine: [900, 0.035], bamboo: [1100, 0.04], sanctum: [2400, 0.03],
        boss: [180, 0.05], boss_p2: [220, 0.055], ending: [620, 0.035], hub: [520, 0.04],
      }[name] || [700, 0.03];
      try {
        this.ambFilter.frequency.setTargetAtTime(cfg[0], this.ctx.currentTime, 0.6);
        this.ambienceGain.gain.setTargetAtTime(cfg[1], this.ctx.currentTime, 0.5);
      } catch (e) { /* ignore */ }
    }
  }

  tone({ freq, to = null, dur = 0.12, type = 'triangle', vol = 0.2, when = 0, dest = null, attack = 0.005 }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, freq), t);
    if (to != null) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.03);
  }

  noise({ dur = 0.1, vol = 0.2, freq = 1200, q = 1, type = 'bandpass', when = 0, sweepTo = null, dest = null }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + when;
    const len = Math.max(1, Math.ceil(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest || this.sfxGain);
    src.start(t); src.stop(t + dur + 0.02);
  }

  sfx(name) {
    this.lastSfx = name;
    if (!this.ctx || !this.enabled) return;
    switch (name) {
      case 'swing': { const R = 0.9 + Math.random() * 0.2; this.noise({ dur: 0.11, vol: 0.2, freq: 1500 * R, sweepTo: 450 * R, q: 1.5 }); this.noise({ dur: 0.07, vol: 0.09, freq: 3600 * R, sweepTo: 1800 * R, q: 2.2, when: 0.01 }); this.tone({ freq: 560 * R, to: 240 * R, dur: 0.09, type: 'triangle', vol: 0.05 }); break; }
      case 'swing2': { const R = 0.9 + Math.random() * 0.2; this.noise({ dur: 0.12, vol: 0.2, freq: 1900 * R, sweepTo: 560 * R, q: 1.5 }); this.noise({ dur: 0.07, vol: 0.09, freq: 4200 * R, sweepTo: 2200 * R, q: 2.4, when: 0.01 }); this.tone({ freq: 680 * R, to: 290 * R, dur: 0.1, type: 'triangle', vol: 0.05 }); break; }
      case 'heavy': { const R = 0.92 + Math.random() * 0.16; this.noise({ dur: 0.26, vol: 0.26, freq: 820 * R, sweepTo: 160 * R, q: 0.8 }); this.tone({ freq: 150 * R, to: 55 * R, dur: 0.24, type: 'sawtooth', vol: 0.12 }); this.noise({ dur: 0.08, vol: 0.12, freq: 2400 * R, sweepTo: 900 * R, q: 1.8, when: 0.02 }); break; }
      case 'hit': { const R = 0.88 + Math.random() * 0.24; this.tone({ freq: 210 * R, to: 62 * R, dur: 0.1, type: 'square', vol: 0.16 }); this.tone({ freq: 96 * R, to: 46 * R, dur: 0.14, type: 'sine', vol: 0.2 }); this.noise({ dur: 0.07, vol: 0.2, freq: 2900 * R, q: 0.9 }); this.noise({ dur: 0.04, vol: 0.11, freq: 5200 * R, sweepTo: 3600 * R, q: 2.5, when: 0.005 }); break; }
      case 'hit2': { const R = 0.88 + Math.random() * 0.24; this.tone({ freq: 270 * R, to: 84 * R, dur: 0.09, type: 'triangle', vol: 0.17 }); this.tone({ freq: 120 * R, to: 52 * R, dur: 0.12, type: 'sine', vol: 0.16 }); this.noise({ dur: 0.06, vol: 0.18, freq: 3600 * R, q: 1.0 }); break; }
      case 'heavyhit': { const R = 0.9 + Math.random() * 0.2; this.tone({ freq: 118 * R, to: 38 * R, dur: 0.28, type: 'square', vol: 0.22 }); this.tone({ freq: 64 * R, to: 34 * R, dur: 0.3, type: 'sine', vol: 0.24 }); this.noise({ dur: 0.18, vol: 0.25, freq: 900 * R, sweepTo: 190 * R, q: 0.7 }); this.noise({ dur: 0.08, vol: 0.16, freq: 4200 * R, sweepTo: 2400 * R, q: 1.8, when: 0.01 }); this.tone({ freq: 54 * R, to: 30 * R, dur: 0.24, type: 'sine', vol: 0.10, when: 0.09 }); this.noise({ dur: 0.14, vol: 0.05, freq: 700 * R, sweepTo: 180 * R, q: 0.7, when: 0.07 }); break; }
      case 'block': this.tone({ freq: 760, to: 520, dur: 0.07, type: 'square', vol: 0.09 }); this.noise({ dur: 0.07, vol: 0.14, freq: 4600, q: 2.4 }); break;
      case 'dash': this.noise({ dur: 0.17, vol: 0.17, freq: 380, sweepTo: 2600, q: 1.4 }); this.noise({ dur: 0.06, vol: 0.07, freq: 5200, sweepTo: 2800, q: 2.2, when: 0.02 }); break;
      case 'dodge': { const R = 0.96 + Math.random() * 0.08; this.noise({ dur: 0.2, vol: 0.16, freq: 420, sweepTo: 2400, q: 1.3 }); this.tone({ freq: 1560 * R, dur: 0.22, type: 'sine', vol: 0.1, when: 0.02 }); this.tone({ freq: 2340 * R, dur: 0.2, type: 'sine', vol: 0.06, when: 0.06 }); break; }
      case 'parry': this.tone({ freq: 1320, dur: 0.3, type: 'triangle', vol: 0.22 }); this.tone({ freq: 1980, dur: 0.24, type: 'sine', vol: 0.13 }); this.tone({ freq: 2640, dur: 0.16, type: 'sine', vol: 0.08 }); this.noise({ dur: 0.07, vol: 0.15, freq: 5200, q: 2.2 }); this.tone({ freq: 660, to: 990, dur: 0.12, type: 'triangle', vol: 0.08, when: 0.01 }); break;
      case 'hurt': this.tone({ freq: 210, to: 74, dur: 0.24, type: 'sawtooth', vol: 0.18 }); this.noise({ dur: 0.12, vol: 0.18, freq: 520, q: 0.6 }); this.tone({ freq: 92, to: 48, dur: 0.2, type: 'sine', vol: 0.16, when: 0.01 }); break;
      case 'die': { const R = 0.9 + Math.random() * 0.2; this.noise({ dur: 0.3, vol: 0.2, freq: 1500 * R, sweepTo: 180, q: 0.6 }); this.tone({ freq: 340 * R, to: 52, dur: 0.32, type: 'sawtooth', vol: 0.12 }); this.tone({ freq: 1100 * R, dur: 0.12, type: 'triangle', vol: 0.07, when: 0.02 }); break; }
      case 'playerdie': this.tone({ freq: 392, to: 98, dur: 0.55, type: 'triangle', vol: 0.2 }); this.tone({ freq: 196, to: 55, dur: 0.7, type: 'sine', vol: 0.14, when: 0.06 }); this.noise({ dur: 0.4, vol: 0.12, freq: 900, sweepTo: 160, q: 0.7 }); break;
      case 'cast': this.tone({ freq: 523, to: 784, dur: 0.16, type: 'triangle', vol: 0.12 }); this.tone({ freq: 784, to: 1046, dur: 0.16, type: 'sine', vol: 0.08, when: 0.06 }); break;
      case 'bell': this.tone({ freq: 660, dur: 0.5, type: 'sine', vol: 0.16 }); this.tone({ freq: 990, dur: 0.4, type: 'triangle', vol: 0.08 }); this.tone({ freq: 1310, dur: 0.25, type: 'sine', vol: 0.04 }); break;
      case 'pick': this.tone({ freq: 660, dur: 0.1, type: 'triangle', vol: 0.14 }); this.tone({ freq: 990, dur: 0.18, type: 'triangle', vol: 0.14, when: 0.07 }); break;
      case 'ui': this.tone({ freq: 440, dur: 0.04, type: 'square', vol: 0.06 }); break;
      case 'confirm': this.tone({ freq: 660, dur: 0.06, type: 'square', vol: 0.08 }); this.tone({ freq: 880, dur: 0.1, type: 'square', vol: 0.08, when: 0.05 }); break;
      case 'deny': this.tone({ freq: 180, to: 120, dur: 0.12, type: 'square', vol: 0.08 }); break;
      case 'warn': this.tone({ freq: 800, dur: 0.06, type: 'square', vol: 0.05 }); break;
      case 'phase': this.tone({ freq: 110, to: 40, dur: 0.7, type: 'sawtooth', vol: 0.2 }); this.noise({ dur: 0.5, vol: 0.2, freq: 600, sweepTo: 120, q: 0.7 }); this.tone({ freq: 440, to: 220, dur: 0.5, type: 'triangle', vol: 0.1 }); break;
      case 'roar': this.tone({ freq: 80, to: 36, dur: 0.6, type: 'sawtooth', vol: 0.22 }); this.noise({ dur: 0.5, vol: 0.2, freq: 350, q: 0.6 }); break;
      case 'skill': this.tone({ freq: 392, to: 659, dur: 0.18, type: 'triangle', vol: 0.13 }); this.tone({ freq: 659, to: 988, dur: 0.2, type: 'sine', vol: 0.09, when: 0.08 }); break;
      case 'heal': this.tone({ freq: 784, to: 1175, dur: 0.22, type: 'sine', vol: 0.12 }); break;
      case 'gate': this.noise({ dur: 0.4, vol: 0.14, freq: 300, sweepTo: 1400, q: 0.8 }); this.tone({ freq: 196, to: 392, dur: 0.35, type: 'triangle', vol: 0.09 }); break;
      case 'heartbeat': this.tone({ freq: 118, to: 88, dur: 0.11, type: 'sine', vol: 0.2 }); this.tone({ freq: 104, to: 76, dur: 0.13, type: 'triangle', vol: 0.13, when: 0.17 }); this.noise({ dur: 0.05, vol: 0.04, freq: 180, q: 0.7, when: 0.17 }); break;
      // Round 11: per-kind yokai tell/strike voices (quiet under player swings).
      case 'etell_0': { const R = 0.94 + Math.random() * 0.12; this.tone({ freq: 420 * R, to: 330 * R, dur: 0.07, type: 'square', vol: 0.06 }); break; }
      case 'etell_1': { const R = 0.94 + Math.random() * 0.12; this.tone({ freq: 520 * R, to: 760 * R, dur: 0.12, type: 'triangle', vol: 0.07 }); break; }
      case 'etell_2': { const R = 0.94 + Math.random() * 0.12; this.noise({ dur: 0.16, vol: 0.07, freq: 260 * R, sweepTo: 720 * R, q: 1.4 }); break; }
      case 'etell_3': { const R = 0.94 + Math.random() * 0.12; this.tone({ freq: 600 * R, to: 860 * R, dur: 0.12, type: 'sine', vol: 0.07 }); break; }
      case 'etell_4': { const R = 0.94 + Math.random() * 0.12; this.tone({ freq: 96 * R, to: 58 * R, dur: 0.22, type: 'sawtooth', vol: 0.13 }); break; }
      case 'etell_5': { const R = 0.94 + Math.random() * 0.12; this.tone({ freq: 700 * R, to: 980 * R, dur: 0.08, type: 'triangle', vol: 0.06 }); break; }
      case 'etell_6': { const R = 0.94 + Math.random() * 0.12; this.noise({ dur: 0.14, vol: 0.08, freq: 900 * R, sweepTo: 1800 * R, q: 1.8 }); break; }
      case 'eswing_0': { const R = 0.92 + Math.random() * 0.16; this.noise({ dur: 0.10, vol: 0.14, freq: 1700 * R, sweepTo: 500 * R, q: 1.6 }); this.tone({ freq: 300 * R, to: 180 * R, dur: 0.06, type: 'triangle', vol: 0.05 }); break; }
      case 'eswing_1': case 'eswing_3': case 'eswing_6': { const R = 0.92 + Math.random() * 0.16; this.tone({ freq: 460 * R, to: 220 * R, dur: 0.09, type: 'triangle', vol: 0.10 }); this.noise({ dur: 0.07, vol: 0.08, freq: 1600 * R, sweepTo: 600 * R, q: 1.6 }); break; }
      case 'eswing_2': { const R = 0.92 + Math.random() * 0.16; this.noise({ dur: 0.20, vol: 0.13, freq: 300 * R, sweepTo: 1500 * R, q: 1.2 }); break; }
      case 'eswing_4': { const R = 0.92 + Math.random() * 0.16; this.tone({ freq: 74 * R, to: 38 * R, dur: 0.26, type: 'sine', vol: 0.18 }); this.noise({ dur: 0.18, vol: 0.14, freq: 500 * R, sweepTo: 120 * R, q: 0.8 }); break; }
      case 'eswing_5': { const R = 0.92 + Math.random() * 0.16; this.noise({ dur: 0.09, vol: 0.12, freq: 1200 * R, sweepTo: 2400 * R, q: 1.8 }); break; }
      case 'tell_melee': this.tone({ freq: 760, to: 520, dur: 0.09, type: 'square', vol: 0.1 }); break;
      case 'tell_proj': this.tone({ freq: 540, to: 900, dur: 0.11, type: 'triangle', vol: 0.11 }); break;
      case 'tell_slam': this.tone({ freq: 130, to: 72, dur: 0.2, type: 'sawtooth', vol: 0.14 }); this.noise({ dur: 0.12, vol: 0.08, freq: 320, q: 0.8 }); break;
      case 'tell_charge': this.noise({ dur: 0.18, vol: 0.1, freq: 320, sweepTo: 1300, q: 1.2 }); this.tone({ freq: 150, to: 230, dur: 0.14, type: 'square', vol: 0.08 }); break;
      case 'bosstell_swing': this.noise({ dur: 0.1, vol: 0.109, freq: 1200, sweepTo: 400, q: 1.1 }); this.tone({ freq: 330, to: 240, dur: 0.1, type: 'triangle', vol: 0.093 }); break;
      case 'bosstell_toll': this.tone({ freq: 440, dur: 0.3, type: 'sine', vol: 0.171 }); this.tone({ freq: 660, dur: 0.22, type: 'triangle', vol: 0.093, when: 0.03 }); break;
      case 'bosstell_toss': this.noise({ dur: 0.12, vol: 0.109, freq: 700, sweepTo: 200, q: 0.8 }); this.tone({ freq: 280, to: 180, dur: 0.12, type: 'triangle', vol: 0.093 }); break;
      case 'bosstell_charge': this.noise({ dur: 0.22, vol: 0.124, freq: 240, sweepTo: 1700, q: 1.3 }); this.tone({ freq: 110, to: 220, dur: 0.2, type: 'sawtooth', vol: 0.109 }); break;
      case 'bosstell_sweep': this.noise({ dur: 0.22, vol: 0.124, freq: 420, sweepTo: 1800, q: 1.3 }); this.tone({ freq: 300, to: 520, dur: 0.18, type: 'triangle', vol: 0.093 }); break;
      case 'bosstell_dive': this.tone({ freq: 580, to: 160, dur: 0.28, type: 'sawtooth', vol: 0.124 }); this.noise({ dur: 0.2, vol: 0.109, freq: 1400, sweepTo: 300, q: 0.8 }); break;
      case 'bosstell_feathers': this.noise({ dur: 0.12, vol: 0.093, freq: 2200, sweepTo: 900, q: 2 }); this.tone({ freq: 880, to: 660, dur: 0.1, type: 'triangle', vol: 0.078 }); break;
      case 'bosstell_storm': this.tone({ freq: 220, to: 110, dur: 0.3, type: 'sawtooth', vol: 0.124 }); this.noise({ dur: 0.25, vol: 0.109, freq: 800, sweepTo: 240, q: 0.8, when: 0.05 }); break;
      case 'bosstell_stance': this.tone({ freq: 660, dur: 0.18, type: 'triangle', vol: 0.124 }); this.tone({ freq: 990, dur: 0.2, type: 'sine', vol: 0.078, when: 0.05 }); break;
      case 'bosstell_dash': this.noise({ dur: 0.12, vol: 0.124, freq: 600, sweepTo: 2200, q: 1.5 }); break;
      case 'bosstell_burst': this.tone({ freq: 520, to: 1040, dur: 0.14, type: 'triangle', vol: 0.109 }); break;
      case 'bosstell_rain': this.noise({ dur: 0.18, vol: 0.093, freq: 3200, q: 2, sweepTo: 1500 }); this.tone({ freq: 740, to: 560, dur: 0.14, type: 'sine', vol: 0.078 }); break;
      case 'bosstell_twin': this.noise({ dur: 0.12, vol: 0.124, freq: 1600, sweepTo: 500, q: 1.4 }); this.tone({ freq: 420, to: 300, dur: 0.1, type: 'square', vol: 0.078 }); break;
      default: break;
    }
  }

  setTrack(name) {
    if (this.track === name) return;
    this.track = name;
    this.step = 0;
    this.nextT = 0;
    this.stopSampleMusic(0.28);
    if (this.ctx) this.startSampleMusic(name);
  }

  // Called once per animation frame; schedules a short way ahead.
  pump() {
    if (!this.ctx || !this.enabled) return;
    // Produced sample tracks play through WebAudio buffers; synth fallback only
    // runs if the sample file failed to load.
    if (this.musicNode || this.trackFailed === this.track) return;
    const def = this.trackDefs[this.track];
    if (!def || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.nextT < now - 0.5) this.nextT = now + 0.05;
    while (this.nextT < now + 0.28) {
      this.scheduleStep(def, this.step % def.melody.length, this.nextT);
      this.step++;
      this.nextT += def.step;
    }
  }

  scheduleStep(def, i, when) {
    const t = Math.max(0.01, when - this.ctx.currentTime);
    const m = def.melody[i];
    if (m >= 0) {
      const f = midi(def.root + m + 12);
      this.tone({ freq: f, dur: 0.32, type: 'triangle', vol: 0.085, when: t, dest: this.musicGain });
      this.tone({ freq: f * 2, dur: 0.12, type: 'sine', vol: 0.03, when: t, dest: this.musicGain });
    }
    const b = def.bass[i];
    if (b >= 0) {
      this.tone({ freq: midi(def.root - 12 + b), dur: 0.55, type: 'triangle', vol: 0.12, when: t, dest: this.musicGain });
    }
    if (def.drum >= 1 && i % 4 === 0) {
      this.tone({ freq: 95, to: 45, dur: 0.12, type: 'sine', vol: 0.2, when: t, dest: this.musicGain });
    }
    if (def.drum >= 2 && i % 2 === 0) {
      this.tone({ freq: i % 4 === 0 ? 95 : 130, to: 48, dur: 0.1, type: 'sine', vol: 0.16, when: t, dest: this.musicGain });
    }
    if (def.drum >= 1 && i % 4 === 2) {
      this.noise({ dur: 0.03, vol: 0.04, freq: 6000, q: 1, when: t, dest: this.musicGain });
    }
  }
}

// ---------------------------------------------------------------------------
// Local save.
// ---------------------------------------------------------------------------

const SAVE_KEY = 'kagami_v4_save';
const SETTINGS_KEY = 'kagami_v4_settings';

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch { return null; }
}

export function writeSave(data) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* private mode */ }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

export function loadSettings() {
  // Stored user preferences only; the OS reduced-motion preference is applied
  // at runtime in main.js (never written back over the user's stored prefs).
  const base = { shake: true, reduced: false, sound: true };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) Object.assign(base, JSON.parse(raw));
  } catch { /* ignore */ }
  return base;
}

export function writeSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
