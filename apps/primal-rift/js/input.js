// Keyboard input with a press buffer. One press is one action: tap() consumes
// the press so holding a key never repeats an attack.

const BIND = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyJ: 'light', KeyZ: 'light',
  KeyL: 'heavy',
  KeyK: 'cast', KeyX: 'cast',
  KeyE: 'special', KeyC: 'special',
  KeyQ: 'ult',
  Escape: 'pause', KeyP: 'pause',
  Tab: 'tab',
  Enter: 'confirm',
  Digit1: 'b1', Digit2: 'b2', Digit3: 'b3', Digit4: 'b4', Digit5: 'b5', Digit6: 'b6',
  KeyR: 'restart',
  KeyM: 'mute',
};

export class Input {
  constructor() {
    this.down = {};
    this.pressed = {};
    this.clock = 0;
    this.any = false;
    this.touchVec = { x: 0, y: 0, m: 0 };
    this.touchActive = false;
  }

  attach(target = window) {
    target.addEventListener('keydown', (e) => {
      const a = BIND[e.code];
      if (a) e.preventDefault();
      if (e.repeat || !a) return;
      this.down[a] = true;
      this.pressed[a] = this.clock;
      this.any = true;
    });
    target.addEventListener('keyup', (e) => {
      const a = BIND[e.code];
      if (a) this.down[a] = false;
    });
    target.addEventListener('blur', () => { this.down = {}; });
  }

  step(dt) { this.clock += dt; }

  /** Consume a press made within the last `buf` seconds. */
  tap(a, buf = 0.14) {
    if (this.clock - (this.pressed[a] ?? -1e9) <= buf) {
      this.pressed[a] = -1e9;
      return true;
    }
    return false;
  }

  held(a) { return !!this.down[a]; }

  /** Inject an action from a touch control (same path as a key press). */
  pressAction(a) {
    this.down[a] = true;
    this.pressed[a] = this.clock;
    this.any = true;
  }

  releaseAction(a) { this.down[a] = false; }

  axis() {
    if (this.touchVec && this.touchVec.m > 0.18) return this.touchVec;
    const x = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    const y = (this.held('down') ? 1 : 0) - (this.held('up') ? 1 : 0);
    const m = Math.hypot(x, y);
    if (!m) return { x: 0, y: 0, m: 0 };
    return { x: x / m, y: y / m, m: 1 };
  }

  clear() { this.pressed = {}; }
}
