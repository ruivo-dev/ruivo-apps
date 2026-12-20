// Input: physical keys map to named actions; modules only ever see actions.
//
// Presses are timestamped on the simulation `clock` (which advances even during
// hitstop), and `tap()` consumes them inside a buffer window. That is what makes a
// press made during a freeze still come out afterwards, and what makes a headless
// `__step` replay identical to a live session.
//
// `axis()` returns a screen-space direction: x right, y down. The world converts it
// to isometric tile space (see world/player.js).

import { MOVE_ACTIONS } from './constants.js';

export const DEFAULT_BINDINGS = Object.freeze({
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  light: ['KeyJ'],
  heavy: ['KeyK'],
  dash: ['ShiftLeft', 'ShiftRight'],
  parry: ['KeyL'],
  cast1: ['KeyI'],
  cast2: ['KeyO'],
  cast3: ['KeyP'],
  flip: ['KeyF'],
  ultimate: ['Space'],
  pause: ['Escape'],
});

// One shared default instance so the architecture's `onInput(handler)` contract works
// without threading an instance through every module.
let defaultInput = null;

export function createInput({ getClock = () => 0, target = typeof window !== 'undefined' ? window : null, bindings = DEFAULT_BINDINGS } = {}) {
  const keyMap = new Map();     // KeyboardEvent.code -> action
  const held = Object.create(null);
  const pressedAt = Object.create(null);
  const listeners = new Set();
  const axisOut = { x: 0, y: 0 };
  let attached = false;

  for (const action of Object.keys(bindings)) {
    for (const code of bindings[action]) keyMap.set(code, action);
  }

  function fire(action) {
    pressedAt[action] = getClock();
    for (const fn of listeners) fn(action);
  }

  function onKeyDown(e) {
    const action = keyMap.get(e.code);
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    if (!held[action]) fire(action);
    held[action] = true;
  }

  function onKeyUp(e) {
    const action = keyMap.get(e.code);
    if (!action) return;
    e.preventDefault();
    held[action] = false;
  }

  function onBlur() {
    input.releaseAll();
  }

  const input = {
    held,
    pressedAt,

    attach() {
      if (attached || !target) return input;
      target.addEventListener('keydown', onKeyDown);
      target.addEventListener('keyup', onKeyUp);
      target.addEventListener('blur', onBlur);
      attached = true;
      return input;
    },
    detach() {
      if (!attached || !target) return input;
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
      attached = false;
      return input;
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    down(action) { return !!held[action]; },

    // Consume a press made in the last `buf` seconds. One press is one action.
    tap(action, buf = 0.14) {
      const t = pressedAt[action];
      if (t !== undefined && getClock() - t <= buf) {
        pressedAt[action] = -1e9;
        return true;
      }
      return false;
    },
    // Read without consuming (for UI that may handle it later in the same tick).
    peek(action, buf = 0.14) {
      const t = pressedAt[action];
      return t !== undefined && getClock() - t <= buf;
    },
    consume(action) { pressedAt[action] = -1e9; },

    // Screen-space input direction, normalised. Reuses `out` unless one is passed.
    axis(out = axisOut) {
      out.x = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      out.y = (held.down ? 1 : 0) - (held.up ? 1 : 0);
      const len = Math.hypot(out.x, out.y);
      if (len > 1) { out.x /= len; out.y /= len; }
      return out;
    },

    // Test / tooling hooks.
    press(action) { fire(action); },
    hold(action, on = true) {
      if (on && !held[action]) fire(action);
      held[action] = on;
    },
    releaseAll() {
      for (const k in held) held[k] = false;
    },
    reset() {
      input.releaseAll();
      for (const k in pressedAt) pressedAt[k] = -1e9;
    },

    bind(action, code) {
      keyMap.set(code, action);
      return input;
    },
    unbind(code) { keyMap.delete(code); return input; },
    getBindings() {
      const out = {};
      for (const [code, action] of keyMap) (out[action] || (out[action] = [])).push(code);
      return out;
    },
  };

  for (const a of MOVE_ACTIONS) held[a] = false;
  input.attach();
  defaultInput = input;
  return input;
}

// Subscribe to action presses on the default input (creates it if needed).
export function onInput(handler) {
  if (!defaultInput) createInput();
  return defaultInput.subscribe(handler);
}

