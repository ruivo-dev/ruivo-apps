// Action input with a press buffer. The engine feeds action names (never
// keycodes); combat reads taps within a buffer window and held state.
//
// Extension of the documented `onInput(handler)` contract: buffering lives
// here so every verb gets the same 140 ms of forgiveness.

export const ACTIONS = ['light', 'heavy', 'dash', 'parry', 'cast1', 'cast2', 'cast3', 'flip', 'ultimate', 'pause'];

export class InputBuffer {
  constructor({ buffer = 0.14 } = {}) {
    this.buffer = buffer;
    this.now = 0;
    this.presses = Object.create(null);
    this.holds = Object.create(null);
    this.ax = 0; // screen-space intent, -1..1
    this.ay = 0;
  }

  tick(dt) {
    this.now += dt;
  }

  press(action) {
    this.presses[action] = this.now;
  }

  hold(action, on = true) {
    if (on && !this.holds[action]) this.presses[action] = this.now;
    this.holds[action] = on;
  }

  release(action) {
    this.holds[action] = false;
  }

  releaseAll() {
    for (const k in this.holds) this.holds[k] = false;
  }

  // Consume a buffered press if it is fresh enough.
  tapped(action, window = this.buffer) {
    const t = this.presses[action];
    if (t === undefined) return false;
    if (this.now - t > window) {
      this.presses[action] = undefined;
      return false;
    }
    this.presses[action] = undefined;
    return true;
  }

  // A tap that stays buffered (for chaining checks that may fail this step).
  peek(action, window = this.buffer) {
    const t = this.presses[action];
    return t !== undefined && this.now - t <= window;
  }

  consume(action) {
    this.presses[action] = undefined;
  }

  held(action) {
    return !!this.holds[action];
  }

  setAxis(x, y) {
    this.ax = x;
    this.ay = y;
  }

  clear() {
    this.presses = Object.create(null);
    this.holds = Object.create(null);
    this.ax = 0;
    this.ay = 0;
  }
}
