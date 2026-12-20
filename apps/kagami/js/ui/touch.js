// KAGAMI UI - mobile touch controls.
//
// Self-contained DOM overlay: a virtual stick plus three action buttons,
// safe-area aware, 44 px minimum targets, no browser gesture conflicts.
// Styles are injected by this module so it works without styles.css.
//
// Usage:
//   const touch = createTouchControls({ container, onAction, onMove });
//   touch.setScale(2); touch.setOrientation('portrait'); touch.destroy();

const TOUCH_ACTIONS = Object.freeze(['light', 'dash', 'parry', 'flip', 'heavy', 'cast1', 'cast2', 'cast3', 'ultimate']);
export { TOUCH_ACTIONS };

const ACTION_TEXT = Object.freeze({
  light: 'ATK',
  heavy: 'HVY',
  dash: 'DASH',
  parry: 'GUARD',
  flip: 'FLIP',
  cast1: 'I',
  cast2: 'O',
  cast3: 'P',
  ultimate: 'ULT',
});

const ACTION_ARIA = Object.freeze({
  light: 'Light attack',
  heavy: 'Heavy attack',
  dash: 'Dash',
  parry: 'Parry',
  flip: 'Flip world',
  cast1: 'Talisman one',
  cast2: 'Talisman two',
  cast3: 'Talisman three',
  ultimate: 'Ultimate',
});

const STYLE_ID = 'kagami-touch-styles';

const CSS = `
.kagami-touch {
  --kt-size: 56px;
  --kt-stick: 128px;
  --kt-gap: 10px;
  --kt-ink: #1b1526;
  --kt-ink-deep: #0b0a12;
  --kt-gold: #a8752e;
  --kt-gold-hi: #f2c14e;
  --kt-moon: #f2f7ff;
  --kt-verm: #b8332f;
  --kt-verm-hi: #e8503a;
  position: absolute;
  inset: 0;
  z-index: 30;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--kt-moon);
}
.kagami-touch[data-hidden="true"] { display: none; }
.kagami-touch__stick {
  position: absolute;
  left: max(12px, var(--kt-safe-left, env(safe-area-inset-left)));
  bottom: max(14px, var(--kt-safe-bottom, env(safe-area-inset-bottom)));
  width: var(--kt-stick);
  height: var(--kt-stick);
  pointer-events: auto;
  touch-action: none;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(27,21,38,0.38) 0 40%, rgba(11,10,18,0.55) 41% 100%);
  box-shadow: inset 0 0 0 1px rgba(168,117,46,0.75), inset 0 0 0 6px rgba(11,10,18,0.35);
  display: grid;
  place-items: center;
}
.kagami-touch__stick::before,
.kagami-touch__stick::after {
  content: "";
  position: absolute;
  background: rgba(143,163,200,0.35);
}
.kagami-touch__stick::before { width: 1px; height: 60%; }
.kagami-touch__stick::after { height: 1px; width: 60%; }
.kagami-touch__knob {
  width: calc(var(--kt-stick) * 0.42);
  height: calc(var(--kt-stick) * 0.42);
  border-radius: 50%;
  background: #1b1526;
  box-shadow: inset 0 0 0 1px #a8752e, inset 0 0 0 3px #2b1f3d, 0 0 0 1px #0b0a12;
  transform: translate(0px, 0px);
  will-change: transform;
}
.kagami-touch__stick[data-active="true"] .kagami-touch__knob {
  box-shadow: inset 0 0 0 1px #f2c14e, inset 0 0 0 3px #3d2a55, 0 0 0 1px #0b0a12;
}
.kagami-touch__actions {
  position: absolute;
  right: max(12px, var(--kt-safe-right, env(safe-area-inset-right)));
  bottom: max(14px, var(--kt-safe-bottom, env(safe-area-inset-bottom)));
  display: flex;
  align-items: flex-end;
  gap: var(--kt-gap);
  pointer-events: none;
}
.kagami-touch__button {
  pointer-events: auto;
  touch-action: none;
  position: relative;
  appearance: none;
  border: 0;
  margin: 0;
  padding: 0;
  width: var(--kt-size);
  height: var(--kt-size);
  min-width: 44px;
  min-height: 44px;
  background: #1b1526;
  color: #f2f7ff;
  font: 700 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0.04em;
  clip-path: polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px);
  box-shadow: inset 0 0 0 1px #a8752e, inset 0 0 0 3px #2b1f3d;
  display: grid;
  place-items: center;
  -webkit-tap-highlight-color: transparent;
}
.kagami-touch__button::after {
  content: "";
  position: absolute;
  width: 10px;
  height: 1px;
  background: #a8752e;
  transform: translateY(10px);
}
.kagami-touch__button:nth-child(1) { width: calc(var(--kt-size) * 1.16); height: calc(var(--kt-size) * 1.16); background: #7a1f2b; }
.kagami-touch__button[data-pressed="true"] {
  background: #b8332f;
  color: #ffe6a1;
  box-shadow: inset 0 0 0 1px #f2c14e, inset 0 0 0 3px #7a1f2b;
}
.kagami-touch__button:focus-visible {
  outline: 2px solid #f2c14e;
  outline-offset: 2px;
}
.kagami-touch[data-orientation="portrait"] .kagami-touch__stick {
  --kt-stick: 116px;
  bottom: max(24px, calc(var(--kt-safe-bottom, env(safe-area-inset-bottom)) + 12px));
}
.kagami-touch[data-orientation="portrait"] .kagami-touch__actions {
  display: grid;
  grid-template-columns: repeat(2, auto);
  grid-template-rows: repeat(2, auto);
  align-items: end;
  justify-items: end;
  gap: 8px;
}
.kagami-touch[data-orientation="portrait"] .kagami-touch__button:nth-child(1) { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
.kagami-touch[data-orientation="portrait"] .kagami-touch__button:nth-child(2) { grid-column: 1; grid-row: 1; }
.kagami-touch[data-orientation="portrait"] .kagami-touch__button:nth-child(3) { grid-column: 1; grid-row: 2; }
@media (prefers-reduced-motion: reduce) {
  .kagami-touch__knob { transition: none; }
}
`;

function injectStyles(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.appendChild(style);
}

/**
 * @param {{
 *   container?: Element,
 *   document?: Document,
 *   actions?: string[],
 *   onAction?: (action: string, phase: 'down'|'up') => void,
 *   onMove?: (x: number, y: number, active: boolean) => void,
 *   onDirection?: (dx: number, dy: number) => void,
 *   scale?: number,
 *   orientation?: 'auto'|'portrait'|'landscape',
 * }} options
 */
export function createTouchControls(options = {}) {
  const doc = options.document || document;
  injectStyles(doc);
  const root = options.container || doc.body;
  const el = doc.createElement('div');
  el.className = 'kagami-touch';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Touch controls');

  const orientationQuery = typeof matchMedia !== 'undefined' ? matchMedia('(orientation: portrait)') : null;
  let orientationMode = options.orientation || 'auto';
  function applyOrientation() {
    const portrait = orientationMode === 'portrait' || (orientationMode === 'auto' && Boolean(orientationQuery && orientationQuery.matches));
    el.dataset.orientation = portrait ? 'portrait' : 'landscape';
    el.dataset.orientationMode = orientationMode;
  }
  applyOrientation();
  if (orientationQuery) {
    if (orientationQuery.addEventListener) orientationQuery.addEventListener('change', applyOrientation);
    else if (orientationQuery.addListener) orientationQuery.addListener(applyOrientation);
  }

  const stickEl = doc.createElement('div');
  stickEl.className = 'kagami-touch__stick';
  stickEl.setAttribute('role', 'group');
  stickEl.setAttribute('aria-label', 'Movement stick');
  const knob = doc.createElement('div');
  knob.className = 'kagami-touch__knob';
  stickEl.appendChild(knob);
  el.appendChild(stickEl);

  const actionsEl = doc.createElement('div');
  actionsEl.className = 'kagami-touch__actions';
  actionsEl.setAttribute('role', 'group');
  actionsEl.setAttribute('aria-label', 'Actions');
  el.appendChild(actionsEl);

  let actionIds = (options.actions && options.actions.length ? options.actions : ['light', 'dash', 'parry']).slice();
  const buttons = [];
  let scale = options.scale || 1;
  const move = { x: 0, y: 0, active: false, dirX: 0, dirY: 0 };
  const stickPointer = { id: null };
  const onAction = options.onAction;
  const onMove = options.onMove;
  const onDirection = options.onDirection;

  function buildButtons() {
    for (let i = 0; i < buttons.length; i++) buttons[i].remove();
    buttons.length = 0;
    for (let i = 0; i < actionIds.length; i++) {
      const action = actionIds[i];
      if (TOUCH_ACTIONS.indexOf(action) < 0) continue;
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'kagami-touch__button';
      button.dataset.action = action;
      button.dataset.pressed = 'false';
      button.setAttribute('aria-label', ACTION_ARIA[action] || action);
      button.textContent = ACTION_TEXT[action] || action;
      const pointers = new Set();
      const press = (event) => {
        event.preventDefault();
        pointers.add(event.pointerId);
        button.dataset.pressed = 'true';
        try {
          button.setPointerCapture(event.pointerId);
        } catch (error) {
          // capture is best-effort
        }
        if (onAction) onAction(action, 'down');
      };
      const release = (event) => {
        if (!pointers.has(event.pointerId)) return;
        pointers.delete(event.pointerId);
        if (pointers.size === 0) {
          button.dataset.pressed = 'false';
          if (onAction) onAction(action, 'up');
        }
      };
      button.addEventListener('pointerdown', press);
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
      button.addEventListener('contextmenu', (event) => event.preventDefault());
      button.addEventListener('keydown', (event) => {
        if (event.code !== 'Enter' && event.code !== 'Space') return;
        event.preventDefault();
        if (button.dataset.pressed === 'true') return;
        button.dataset.pressed = 'true';
        if (onAction) onAction(action, 'down');
      });
      button.addEventListener('keyup', (event) => {
        if (event.code !== 'Enter' && event.code !== 'Space') return;
        event.preventDefault();
        if (button.dataset.pressed !== 'true') return;
        button.dataset.pressed = 'false';
        if (onAction) onAction(action, 'up');
      });
      actionsEl.appendChild(button);
      buttons.push(button);
    }
  }

  function stickVector(event) {
    const rect = stickEl.getBoundingClientRect();
    const radius = rect.width * 0.5;
    const cx = rect.left + radius;
    const cy = rect.top + radius;
    const dx = event.clientX - cx;
    const dy = event.clientY - cy;
    const len = Math.sqrt(dx * dx + dy * dy);
    const dead = 0.18;
    const mag = Math.min(1, len / Math.max(1, radius));
    if (mag < dead) {
      move.x = 0;
      move.y = 0;
      move.dirX = 0;
      move.dirY = 0;
    } else {
      const norm = Math.min(1, (mag - dead) / (1 - dead));
      move.x = (dx / len) * norm;
      move.y = (dy / len) * norm;
      const oct = Math.round(Math.atan2(move.y, move.x) / (Math.PI / 4));
      move.dirX = Math.round(Math.cos((oct * Math.PI) / 4));
      move.dirY = Math.round(Math.sin((oct * Math.PI) / 4));
    }
    const knobMax = radius - rect.width * 0.21;
    const kx = Math.round((move.x / (1 - dead)) * knobMax);
    const ky = Math.round((move.y / (1 - dead)) * knobMax);
    knob.style.transform = 'translate(' + kx + 'px, ' + ky + 'px)';
    if (onMove) onMove(move.x, move.y, true);
    if (onDirection) onDirection(move.dirX, move.dirY);
  }

  function resetStick() {
    stickPointer.id = null;
    stickEl.dataset.active = 'false';
    knob.style.transform = 'translate(0px, 0px)';
    move.x = 0;
    move.y = 0;
    move.dirX = 0;
    move.dirY = 0;
    move.active = false;
    if (onMove) onMove(0, 0, false);
    if (onDirection) onDirection(0, 0);
  }

  stickEl.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (stickPointer.id !== null) return;
    stickPointer.id = event.pointerId;
    stickEl.dataset.active = 'true';
    move.active = true;
    try {
      stickEl.setPointerCapture(event.pointerId);
    } catch (error) {
      // capture is best-effort
    }
    stickVector(event);
  });
  stickEl.addEventListener('pointermove', (event) => {
    if (event.pointerId !== stickPointer.id) return;
    event.preventDefault();
    stickVector(event);
  });
  const endStick = (event) => {
    if (event.pointerId !== stickPointer.id) return;
    resetStick();
  };
  stickEl.addEventListener('pointerup', endStick);
  stickEl.addEventListener('pointercancel', endStick);
  stickEl.addEventListener('lostpointercapture', endStick);
  stickEl.addEventListener('contextmenu', (event) => event.preventDefault());

  // Belt and braces against Safari scroll/pinch on the controls only.
  const stopTouch = (event) => {
    if (event.cancelable) event.preventDefault();
  };
  el.addEventListener('touchmove', stopTouch, { passive: false });

  buildButtons();
  root.appendChild(el);

  function setScale(value) {
    scale = Math.max(1, value || 1);
    el.style.setProperty('--kt-size', Math.round(56 * Math.min(scale, 1.6)) + 'px');
    el.style.setProperty('--kt-stick', Math.round(128 * Math.min(scale, 1.4)) + 'px');
  }
  setScale(scale);

  return {
    el,
    setScale,
    setOrientation(orientation) {
      orientationMode = orientation || 'auto';
      applyOrientation();
    },
    setActions(next) {
      actionIds = next.slice();
      buildButtons();
    },
    setSafeArea({ top, right, bottom, left } = {}) {
      if (top !== undefined) el.style.setProperty('--kt-safe-top', top + 'px');
      if (right !== undefined) el.style.setProperty('--kt-safe-right', right + 'px');
      if (bottom !== undefined) el.style.setProperty('--kt-safe-bottom', bottom + 'px');
      if (left !== undefined) el.style.setProperty('--kt-safe-left', left + 'px');
    },
    setVisible(visible) {
      el.dataset.hidden = visible ? 'false' : 'true';
    },
    readMove(out) {
      const target = out || {};
      target.x = move.x;
      target.y = move.y;
      target.dirX = move.dirX;
      target.dirY = move.dirY;
      target.active = move.active;
      return target;
    },
    destroy() {
      resetStick();
      if (orientationQuery) {
        if (orientationQuery.removeEventListener) orientationQuery.removeEventListener('change', applyOrientation);
        else if (orientationQuery.removeListener) orientationQuery.removeListener(applyOrientation);
      }
      el.remove();
    },
  };
}
