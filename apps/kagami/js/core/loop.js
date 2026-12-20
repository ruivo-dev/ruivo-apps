// The fixed-step loop. One logic rate, one draw per animation frame, two clocks.
//
//   time  advances with the simulation: frozen during hitstop, slowed by slow-mo.
//         Drives animation, AI timers, particle age.
//   clock always advances by one step per tick, hitstop included.
//         Drives input buffers and hit flashes, so a press during a freeze is kept
//         and a two-frame flash stays two frames.
//
// Hitstop skips the update entirely (it does not scale dt to zero), so window
// comparisons inside an update never drift.

import { ACTIONS } from './constants.js';

export function createLoop({ update = () => {}, draw = () => {}, fixedHz = 60, autoStart = false } = {}) {
  const step = 1 / fixedHz;
  const state = {
    clock: 0,        // always advances
    time: 0,         // simulation time
    frame: 0,
    steps: 0,
    hitstop: 0,
    slowmo: 0,
    acc: 0,
    last: 0,
    manual: false,
    running: false,
    paused: false,
    fps: 60,
  };

  let raf = 0;

  function tick() {
    state.clock += step;
    state.steps++;
    if (state.paused) return;
    if (state.hitstop > 0) { state.hitstop = Math.max(0, state.hitstop - step); return; }
    const dt = step * (state.slowmo > 0 ? 0.3 : 1);
    state.slowmo = Math.max(0, state.slowmo - step);
    state.time += dt;
    state.frame++;
    update(dt, state);
  }

  function frame(now) {
    if (!state.running) return;
    raf = requestAnimationFrame(frame);
    if (state.manual) return;
    const real = state.last ? (now - state.last) / 1000 : 0;
    state.last = now;
    const dt = Math.min(0.05, real);        // a tab switch never fast-forwards the world
    if (dt > 0) state.fps += (1 / dt - state.fps) * 0.05;
    state.acc += dt;
    let n = 0;
    while (state.acc >= step && n < 4) { state.acc -= step; n++; tick(); }
    if (state.acc >= step) state.acc = 0;   // drop the backlog after a long stall
    draw(state.acc / step);
  }

  const loop = {
    state,
    step,
    tick,
    start() {
      if (state.running) return loop;
      state.running = true;
      state.last = 0;
      raf = requestAnimationFrame(frame);
      return loop;
    },
    stop() {
      state.running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      return loop;
    },
    // A test owns the clock: rAF stops advancing the world, `advance` drives it.
    setManual(v = true) { state.manual = v; return loop; },
    // Run n fixed steps and draw once, for deterministic captures.
    advance(n = 1) {
      for (let i = 0; i < n; i++) tick();
      draw(1);
      return state;
    },
    setPaused(v) { state.paused = !!v; return loop; },
    // Max-combined, never summed: two hits in one step freeze once, not twice.
    hitstopFor(seconds) { state.hitstop = Math.max(state.hitstop, seconds); return loop; },
    slowmoFor(seconds) { state.slowmo = Math.max(state.slowmo, seconds); return loop; },
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      state.paused = document.hidden;
      if (!document.hidden) state.last = 0;
    });
  }

  if (autoStart) loop.start();
  return loop;
}

export function startLoop(opts = {}) {
  return createLoop({ ...opts, autoStart: true }).start();
}

export { ACTIONS };
// The architecture lists onInput under loop.js; it lives with input.js.
export { onInput } from './input.js';
