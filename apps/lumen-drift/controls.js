/**
 * controls.js — unified input for Lumen Drift (LD-027).
 *
 * One module owns every way to fly: keyboard, mouse (drag or optional
 * pointer lock), touch (left stick + right-side look + action buttons) and
 * gamepad. app.js reads a single per-frame snapshot and never touches raw
 * DOM events.
 *
 * Input state contract
 * --------------------
 *   const controls = createControls({ canvas });
 *   ...
 *   const input = controls.sample(dt);
 *
 *   input = {
 *     move:     { x, y },  // -1..1 translation intent.
 *                          //   x: +1 right (strafe), y: +1 forward (throttle)
 *     look:     { x, y },  // radians to apply THIS frame.
 *                          //   x: +1 yaw right, y: +1 pitch up
 *     vertical: number,   // -1..1 world-space up/down thrust
 *     boost:    boolean,  // hold: extra thrust + higher speed cap
 *     brake:    boolean,  // hold: strong velocity damping
 *     hover:    boolean,  // hold: stop and hold altitude
 *     source:   string,   // last device used: "keyboard" | "mouse" |
 *                          //   "touch" | "gamepad"
 *     pointerLocked: boolean,
 *     gamepadConnected: boolean,
 *   }
 *
 * `look` is deliberately a per-frame delta in radians, not a rate: mouse and
 * touch contribute pixel deltas, keys and sticks contribute rate * dt. The
 * consumer just adds it to its own yaw/pitch. `move`, `vertical` and the
 * button flags are level inputs (held state).
 *
 * Binding map (also shown in the in-game legend)
 * ----------------------------------------------
 *   Desktop  W/S throttle · A/D strafe · mouse look (drag, or L / double
 *            click to capture) · arrows look · Space/C climb/dive ·
 *            Shift boost · X brake · H hover
 *   Gamepad  left stick move · right stick look · RT boost · LT brake ·
 *            A hover · RB climb · LB dive
 *   Touch    left stick move · drag right side to look · Boost/Brake/Hover
 *            buttons
 *
 * The module is inert until <body> has the "playing" class (set when the
 * intro is dismissed) and goes quiet again in photo mode ("photo" class).
 * `controls.reset()` clears all held state (called on start/restart).
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const KEY_LOOK_YAW = 1.4;     // rad/s, arrow keys
const KEY_LOOK_PITCH = 0.8;   // rad/s, arrow keys (pitch range is ~1.65 rad)
const MOUSE_LOOK = 0.0022;    // rad per px
const TOUCH_LOOK = 0.0042;    // rad per px
const GAMEPAD_LOOK = 2.1;     // rad/s at full right stick
const GAMEPAD_DEADZONE = 0.16;
const STICK_RADIUS = 46;      // px the touch knob travels
const STICK_HIT_RADIUS = 104; // px around the stick base that grabs the thumb

const MOVE_KEYS = new Set([
  "w", "a", "s", "d",
  "arrowleft", "arrowright", "arrowup", "arrowdown",
  " ", "c", "shift", "x", "h",
]);

// Physical-key mapping (e.code): unaffected by Shift, Caps Lock or layout.
// Using e.key here made Shift+W arrive as a different key on some browsers
// and let Shift+Arrow combinations stick; e.code keeps one identity per key.
const CODE_KEYS = {
  KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d",
  ArrowLeft: "arrowleft", ArrowRight: "arrowright",
  ArrowUp: "arrowup", ArrowDown: "arrowdown",
  Space: " ", KeyC: "c", ShiftLeft: "shift", ShiftRight: "shift",
  KeyX: "x", KeyH: "h", KeyL: "l", Slash: "/", Escape: "escape",
};

export function keyName(e) {
  if (e && e.code && CODE_KEYS[e.code]) return CODE_KEYS[e.code];
  return e && e.key ? e.key.toLowerCase() : "";
}

function axis(value, deadzone) {
  const v = clamp(value, -1, 1);
  const a = Math.abs(v);
  if (a <= deadzone) return 0;
  const scaled = (a - deadzone) / (1 - deadzone);
  return (v < 0 ? -scaled : scaled);
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || "").toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
}

export function createControls(deps = {}) {
  const canvas = deps.canvas || null;
  const doc = deps.document || (typeof document !== "undefined" ? document : null);
  const win = deps.window || (typeof window !== "undefined" ? window : null);
  const nav = deps.navigator || (typeof navigator !== "undefined" ? navigator : null);

  const hasDom = !!doc && !!doc.body;

  const keys = new Set();
  const pointers = new Map(); // pointerId -> { kind, lastX, lastY }
  const stick = { active: false, id: null, x: 0, y: 0 };
  const touchFlags = { boost: false, brake: false, hover: false };
  let lookDX = 0;
  let lookDY = 0;
  let lastSource = "keyboard";
  let legendOpen = false;
  let stickEl = null;
  let knobEl = null;

  const state = {
    move: { x: 0, y: 0 },
    look: { x: 0, y: 0 },
    vertical: 0,
    boost: false,
    brake: false,
    hover: false,
    source: lastSource,
    pointerLocked: false,
    gamepadConnected: false,
  };

  function isActive() {
    if (!hasDom) return false;
    // The hangar overlay owns the screen while it is open (LD-035): no flight
    // input underneath it, same as the controls legend and photo mode.
    return doc.body.classList.contains("playing") &&
      !doc.body.classList.contains("photo") &&
      !doc.body.classList.contains("hangar-open");
  }

  // ---------- Legend overlay ----------
  const helpBtn = hasDom ? doc.getElementById("help-btn") : null;
  const legendEl = hasDom ? doc.getElementById("controls-legend") : null;

  function setLegend(open) {
    if (!legendEl) return;
    legendOpen = !!open;
    legendEl.classList.toggle("is-open", legendOpen);
    legendEl.setAttribute("aria-hidden", String(!legendOpen));
    if (helpBtn) helpBtn.setAttribute("aria-expanded", String(legendOpen));
    if (legendOpen && doc.exitPointerLock) doc.exitPointerLock();
  }

  function toggleLegend(force) {
    setLegend(typeof force === "boolean" ? force : !legendOpen);
  }

  if (legendEl) {
    const closeBtn = legendEl.querySelector("[data-legend-close]");
    if (closeBtn) closeBtn.addEventListener("click", () => setLegend(false));
    legendEl.addEventListener("click", (e) => {
      if (e.target === legendEl) setLegend(false);
    });
  }
  if (helpBtn) helpBtn.addEventListener("click", () => toggleLegend());

  // ---------- Pointer lock (optional) ----------
  function pointerLocked() {
    return !!doc && doc.pointerLockElement === canvas;
  }

  function togglePointerLock() {
    if (!canvas || !isActive()) return;
    try {
      if (pointerLocked()) doc.exitPointerLock();
      else if (canvas.requestPointerLock) {
        const p = canvas.requestPointerLock();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
    } catch (err) {
      // Pointer lock is a nicety; drag-look still works without it.
    }
  }

  // ---------- Touch stick + buttons ----------
  function ensureTouchUi() {
    if (!hasDom || stickEl) return;
    const host = doc.createElement("div");
    host.className = "touch-controls";
    host.id = "touch-controls";

    stickEl = doc.createElement("div");
    stickEl.className = "touch-stick";
    stickEl.id = "touch-stick";
    stickEl.setAttribute("role", "presentation");
    knobEl = doc.createElement("div");
    knobEl.className = "touch-stick-knob";
    stickEl.appendChild(knobEl);
    host.appendChild(stickEl);

    const pad = doc.createElement("div");
    pad.className = "touch-buttons";
    const buttons = [
      { action: "hover", label: "Hover", cls: "touch-btn-hover" },
      { action: "brake", label: "Brake", cls: "touch-btn-brake" },
      { action: "boost", label: "Boost", cls: "touch-btn-boost" },
    ];
    for (const b of buttons) {
      const el = doc.createElement("button");
      el.type = "button";
      el.className = `touch-btn ${b.cls}`;
      el.dataset.action = b.action;
      el.textContent = b.label;
      el.setAttribute("aria-label", `${b.label} (hold)`);
      bindHoldButton(el, b.action);
      pad.appendChild(el);
    }
    host.appendChild(pad);
    doc.body.appendChild(host);

    bindStick();
  }

  function setStickVisual(offX, offY) {
    if (!knobEl) return;
    knobEl.style.transform = `translate(${offX}px, ${offY}px)`;
    if (stickEl) stickEl.classList.toggle("is-active", stick.active);
  }

  function stickCenter() {
    if (!stickEl) return { x: 0, y: 0 };
    const r = stickEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function bindStick() {
    if (!stickEl) return;

    const start = (e) => {
      if (!isActive() || stick.active) return;
      const c = stickCenter();
      const dx = e.clientX - c.x;
      const dy = e.clientY - c.y;
      if (Math.hypot(dx, dy) > STICK_HIT_RADIUS) return;
      stick.active = true;
      stick.id = e.pointerId;
      lastSource = "touch";
      stickEl.setPointerCapture(e.pointerId);
      applyStick(e.clientX - c.x, e.clientY - c.y);
      e.preventDefault();
    };
    const move = (e) => {
      if (!stick.active || e.pointerId !== stick.id) return;
      const c = stickCenter();
      applyStick(e.clientX - c.x, e.clientY - c.y);
      e.preventDefault();
    };
    const end = (e) => {
      if (!stick.active || e.pointerId !== stick.id) return;
      stick.active = false;
      stick.id = null;
      stick.x = 0;
      stick.y = 0;
      setStickVisual(0, 0);
    };
    stickEl.addEventListener("pointerdown", start);
    stickEl.addEventListener("pointermove", move);
    stickEl.addEventListener("pointerup", end);
    stickEl.addEventListener("pointercancel", end);
    stickEl.addEventListener("lostpointercapture", end);
  }

  function applyStick(dx, dy) {
    const len = Math.hypot(dx, dy);
    const scale = len > STICK_RADIUS ? STICK_RADIUS / len : 1;
    const ox = dx * scale;
    const oy = dy * scale;
    stick.x = ox / STICK_RADIUS;   // +1 right
    stick.y = oy / STICK_RADIUS;   // +1 down (screen)
    setStickVisual(ox, oy);
  }

  function bindHoldButton(el, action) {
    const press = (e) => {
      if (!isActive()) return;
      touchFlags[action] = true;
      el.classList.add("is-on");
      lastSource = "touch";
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
      e.stopPropagation();
    };
    const release = (e) => {
      touchFlags[action] = false;
      el.classList.remove("is-on");
    };
    el.addEventListener("pointerdown", press);
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // ---------- Canvas pointers: mouse look / touch look ----------
  function onCanvasDown(e) {
    if (!isActive() || !canvas) return;
    if (legendOpen) return;
    if (e.pointerType === "mouse") {
      if (e.button !== 0 || pointerLocked()) return;
      pointers.set(e.pointerId, { kind: "look", lastX: e.clientX, lastY: e.clientY });
      lastSource = "mouse";
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      return;
    }
    // Touch: the left thumb region is handled by the stick element; anything
    // that reaches the canvas is a look drag.
    pointers.set(e.pointerId, { kind: "look", lastX: e.clientX, lastY: e.clientY });
    lastSource = "touch";
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  }

  function onCanvasMove(e) {
    if (!isActive()) return;
    const p = pointers.get(e.pointerId);
    if (!p || p.kind !== "look") return;
    const sens = e.pointerType === "mouse" ? MOUSE_LOOK : TOUCH_LOOK;
    lookDX += (e.clientX - p.lastX) * sens;
    lookDY += -(e.clientY - p.lastY) * sens;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    e.preventDefault();
  }

  function onCanvasUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
  }

  function onMouseMove(e) {
    if (!isActive() || !pointerLocked()) return;
    lastSource = "mouse";
    lookDX += (e.movementX || 0) * MOUSE_LOOK;
    lookDY += -(e.movementY || 0) * MOUSE_LOOK;
  }

  function onDoubleClick(e) {
    if (!canvas || e.target !== canvas) return;
    togglePointerLock();
  }

  if (canvas) {
    canvas.addEventListener("pointerdown", onCanvasDown);
    canvas.addEventListener("pointermove", onCanvasMove);
    canvas.addEventListener("pointerup", onCanvasUp);
    canvas.addEventListener("pointercancel", onCanvasUp);
    canvas.addEventListener("lostpointercapture", onCanvasUp);
    canvas.addEventListener("dblclick", onDoubleClick);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  if (win) win.addEventListener("mousemove", onMouseMove);

  // ---------- Keyboard ----------
  function onKeyDown(e) {
    if (!win || e.metaKey || e.ctrlKey || e.altKey) return;
    if (isTypingTarget(e.target)) return;
    const k = keyName(e);

    if (k === "?" || k === "/") {
      if (e.repeat) return;
      toggleLegend();
      e.preventDefault();
      return;
    }
    if (legendOpen) {
      if (k === "escape") {
        setLegend(false);
        e.preventDefault();
      }
      return;
    }
    if (k === "l") {
      if (isActive() && !e.repeat) togglePointerLock();
      return;
    }
    if (!isActive()) return;
    if (MOVE_KEYS.has(k)) {
      keys.add(k);
      lastSource = "keyboard";
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    keys.delete(keyName(e));
  }

  function onBlur() {
    keys.clear();
    pointers.clear();
    stick.active = false;
    stick.id = null;
    stick.x = stick.y = 0;
    touchFlags.boost = touchFlags.brake = touchFlags.hover = false;
    if (hasDom) {
      doc.querySelectorAll(".touch-btn.is-on").forEach((el) => el.classList.remove("is-on"));
    }
    setStickVisual(0, 0);
  }

  if (win) {
    win.addEventListener("keydown", onKeyDown);
    win.addEventListener("keyup", onKeyUp);
    win.addEventListener("blur", onBlur);
  }
  if (doc) {
    doc.addEventListener("visibilitychange", () => {
      if (doc.hidden) onBlur();
    });
  }

  // ---------- Gamepad ----------
  function readGamepad() {
    if (!nav || typeof nav.getGamepads !== "function") return null;
    let pads;
    try { pads = nav.getGamepads(); } catch (err) { return null; }
    if (!pads) return null;
    for (const pad of pads) if (pad && pad.connected) return pad;
    return null;
  }

  function padPressed(pad, index) {
    const b = pad && pad.buttons ? pad.buttons[index] : null;
    if (!b) return false;
    return typeof b === "object" ? (b.pressed || b.value > 0.2) : b > 0.2;
  }

  function padValue(pad, index) {
    const b = pad && pad.buttons ? pad.buttons[index] : null;
    if (!b) return 0;
    return typeof b === "object" ? (b.value || (b.pressed ? 1 : 0)) : (b || 0);
  }

  // ---------- Per-frame sample ----------
  function sample(dt) {
    const step = dt > 0 ? Math.min(dt, 0.1) : 0;
    const out = state;
    out.move.x = 0;
    out.move.y = 0;
    out.look.x = 0;
    out.look.y = 0;
    out.vertical = 0;
    out.boost = false;
    out.brake = false;
    out.hover = false;
    out.source = lastSource;
    out.pointerLocked = pointerLocked();

    const pad = readGamepad();
    out.gamepadConnected = !!pad;

    if (!isActive() || legendOpen) {
      lookDX = 0;
      lookDY = 0;
      return out;
    }

    // Keyboard translation.
    if (keys.has("a")) out.move.x -= 1;
    if (keys.has("d")) out.move.x += 1;
    if (keys.has("w")) out.move.y += 1;
    if (keys.has("s")) out.move.y -= 1;

    // Keyboard look (arrows).
    const yawAxis = (keys.has("arrowright") ? 1 : 0) - (keys.has("arrowleft") ? 1 : 0);
    const pitchAxis = (keys.has("arrowup") ? 1 : 0) - (keys.has("arrowdown") ? 1 : 0);
    out.look.x += yawAxis * KEY_LOOK_YAW * step;
    out.look.y += pitchAxis * KEY_LOOK_PITCH * step;

    // Keyboard vertical / actions.
    if (keys.has(" ")) out.vertical += 1;
    if (keys.has("c")) out.vertical -= 1;
    if (keys.has("shift")) out.boost = true;
    if (keys.has("x")) out.brake = true;
    if (keys.has("h")) out.hover = true;

    // Touch stick + buttons.
    if (stick.active) {
      out.move.x += stick.x;
      out.move.y += -stick.y;
    }
    if (touchFlags.boost) out.boost = true;
    if (touchFlags.brake) out.brake = true;
    if (touchFlags.hover) out.hover = true;

    // Mouse / touch look deltas accumulated since the last sample.
    out.look.x += lookDX;
    out.look.y += lookDY;
    lookDX = 0;
    lookDY = 0;

    // Gamepad.
    if (pad) {
      const ax = pad.axes || [];
      const lx = axis(ax[0] || 0, GAMEPAD_DEADZONE);
      const ly = axis(ax[1] || 0, GAMEPAD_DEADZONE);
      const rx = axis(ax[2] || 0, GAMEPAD_DEADZONE);
      const ry = axis(ax[3] || 0, GAMEPAD_DEADZONE);
      if (lx || ly || rx || ry) lastSource = "gamepad";
      out.move.x += lx;
      out.move.y += -ly;
      out.look.x += rx * GAMEPAD_LOOK * step;
      out.look.y += -ry * GAMEPAD_LOOK * 0.7 * step;
      if (padValue(pad, 7) > 0.2) out.boost = true;
      if (padValue(pad, 6) > 0.2) out.brake = true;
      if (padPressed(pad, 0)) out.hover = true;
      if (padPressed(pad, 5)) out.vertical += 1;
      if (padPressed(pad, 4)) out.vertical -= 1;
    }

    out.move.x = clamp(out.move.x, -1, 1);
    out.move.y = clamp(out.move.y, -1, 1);
    const len = Math.hypot(out.move.x, out.move.y);
    if (len > 1) {
      out.move.x /= len;
      out.move.y /= len;
    }
    out.vertical = clamp(out.vertical, -1, 1);
    out.source = lastSource;
    return out;
  }

  function reset() {
    keys.clear();
    pointers.clear();
    stick.active = false;
    stick.id = null;
    stick.x = stick.y = 0;
    touchFlags.boost = touchFlags.brake = touchFlags.hover = false;
    lookDX = 0;
    lookDY = 0;
    if (hasDom) {
      doc.querySelectorAll(".touch-btn.is-on").forEach((el) => el.classList.remove("is-on"));
    }
    setStickVisual(0, 0);
  }

  if (hasDom) ensureTouchUi();

  return {
    sample,
    reset,
    toggleLegend,
    get legendOpen() {
      return legendOpen;
    },
    get state() {
      return state;
    },
  };
}

export default createControls;
