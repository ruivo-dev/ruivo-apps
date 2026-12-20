// KAGAMI UI - accessibility settings, remapping, colourblind telegraphs and
// the screen-reader bridge for canvas menus.
//
// Standalone by design: no imports from core or art. When core/loop.js is
// available, its ACTIONS list matches the one exported here.

import { UI, clamp } from './theme.js';

export const ACTIONS = Object.freeze([
  'light',
  'heavy',
  'dash',
  'parry',
  'cast1',
  'cast2',
  'cast3',
  'flip',
  'ultimate',
  'pause',
]);

export const ACTION_LABELS = Object.freeze({
  light: 'Light attack',
  heavy: 'Heavy attack',
  dash: 'Dash',
  parry: 'Parry',
  cast1: 'Talisman I',
  cast2: 'Talisman II',
  cast3: 'Talisman III',
  flip: 'Flip',
  ultimate: 'Ultimate',
  pause: 'Pause',
});

export const DEFAULT_BINDINGS = Object.freeze({
  light: 'KeyJ',
  heavy: 'KeyK',
  dash: 'ShiftLeft',
  parry: 'KeyL',
  cast1: 'KeyI',
  cast2: 'KeyO',
  cast3: 'KeyP',
  flip: 'KeyF',
  ultimate: 'Space',
  pause: 'Escape',
});

export const REDUCED_MOTION_VALUES = Object.freeze(['auto', 'on', 'off']);
export const COLORBLIND_VALUES = Object.freeze(['off', 'deuteranopia', 'protanopia', 'tritanopia']);
export const TEXT_SCALE_VALUES = Object.freeze([1, 2]);
export const DAMAGE_ASSIST_VALUES = Object.freeze([1, 0.75, 0.5, 0.25]);
export const PARRY_ASSIST_VALUES = Object.freeze([1, 1.25, 1.5, 2]);

export const SETTINGS_STORAGE_KEY = 'kagami.settings.v1';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export const DEFAULT_SETTINGS = Object.freeze({
  reducedMotion: 'auto',
  screenShake: 1,
  flashes: 1,
  particles: 1,
  colorblind: 'off',
  textScale: 1,
  highContrast: false,
  damageTaken: 1,
  parryWindow: 1,
  bindings: DEFAULT_BINDINGS,
});

function copyBindings(source) {
  const out = {};
  for (let i = 0; i < ACTIONS.length; i++) {
    const action = ACTIONS[i];
    out[action] = source && source[action] ? source[action] : DEFAULT_BINDINGS[action];
  }
  return out;
}

export function sanitizeSettings(raw) {
  const source = raw || {};
  const pick = (value, allowed, fallback) => (allowed.indexOf(value) >= 0 ? value : fallback);
  const unit = (value, fallback) => {
    const n = Number(value);
    if (!isFinite(n)) return fallback;
    return clamp(n, 0, 1);
  };
  return {
    reducedMotion: pick(source.reducedMotion, REDUCED_MOTION_VALUES, 'auto'),
    screenShake: unit(source.screenShake, 1),
    flashes: unit(source.flashes, 1),
    particles: unit(source.particles, 1),
    colorblind: pick(source.colorblind, COLORBLIND_VALUES, 'off'),
    textScale: pick(Number(source.textScale), TEXT_SCALE_VALUES, 1),
    highContrast: Boolean(source.highContrast),
    damageTaken: pick(Number(source.damageTaken), DAMAGE_ASSIST_VALUES, 1),
    parryWindow: pick(Number(source.parryWindow), PARRY_ASSIST_VALUES, 1),
    bindings: copyBindings(source.bindings),
  };
}

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

// ---------------------------------------------------------------------------
// Settings store
// ---------------------------------------------------------------------------

export function createSettingsStore({ storage, initial } = {}) {
  const store =
    storage || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
  let settings = sanitizeSettings(initial);
  if (!initial) {
    try {
      const raw = store.getItem(SETTINGS_STORAGE_KEY);
      if (raw) settings = sanitizeSettings(JSON.parse(raw));
    } catch (error) {
      settings = sanitizeSettings(null);
    }
  }
  const listeners = [];

  function emit() {
    for (let i = 0; i < listeners.length; i++) listeners[i](settings);
  }

  function persist() {
    try {
      store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      // Storage can be full or disabled; settings still apply this session.
    }
  }

  return {
    get() {
      return settings;
    },
    set(patch) {
      settings = sanitizeSettings({ ...settings, ...patch, bindings: patch && patch.bindings ? patch.bindings : settings.bindings });
      persist();
      emit();
      return settings;
    },
    setBinding(action, code) {
      if (ACTIONS.indexOf(action) < 0) return { ok: false, reason: 'unknown-action' };
      if (!code) return { ok: false, reason: 'unknown-key' };
      let swapped = null;
      for (let i = 0; i < ACTIONS.length; i++) {
        const other = ACTIONS[i];
        if (other !== action && settings.bindings[other] === code) {
          swapped = other;
          break;
        }
      }
      const bindings = copyBindings(settings.bindings);
      const previous = bindings[action];
      bindings[action] = code;
      if (swapped) bindings[swapped] = previous;
      settings = { ...settings, bindings };
      persist();
      emit();
      return { ok: true, swapped };
    },
    resetBindings() {
      settings = { ...settings, bindings: copyBindings(DEFAULT_BINDINGS) };
      persist();
      emit();
    },
    subscribe(listener) {
      listeners.push(listener);
      return function unsubscribe() {
        const index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
      };
    },
    toJSON() {
      return JSON.stringify(settings);
    },
  };
}

// ---------------------------------------------------------------------------
// Derived values
// ---------------------------------------------------------------------------

export function prefersReducedMotion(matchMediaFn) {
  const mm = matchMediaFn || (typeof matchMedia !== 'undefined' ? matchMedia : null);
  if (!mm) return false;
  try {
    return Boolean(mm(REDUCED_MOTION_QUERY).matches);
  } catch (error) {
    return false;
  }
}

export function reducedMotionActive(settings, matchMediaFn) {
  if (!settings) return false;
  if (settings.reducedMotion === 'on') return true;
  if (settings.reducedMotion === 'off') return false;
  return prefersReducedMotion(matchMediaFn);
}

export function motionScale(settings, matchMediaFn) {
  return reducedMotionActive(settings, matchMediaFn) ? 0 : 1;
}

export function shakeScale(settings, matchMediaFn) {
  if (!settings) return 1;
  return motionScale(settings, matchMediaFn) * settings.screenShake;
}

export function flashScale(settings, matchMediaFn) {
  if (!settings) return 1;
  return motionScale(settings, matchMediaFn) * settings.flashes;
}

export function particleScale(settings, matchMediaFn) {
  if (!settings) return 1;
  return motionScale(settings, matchMediaFn) * settings.particles;
}

/** Damage taken after the assist multiplier. */
export function assistDamage(amount, settings) {
  const mult = settings ? settings.damageTaken : 1;
  return Math.max(0, Math.round(amount * mult * 100) / 100);
}

/** Parry window in frames after the assist bonus. */
export function assistParryFrames(baseFrames, settings) {
  const mult = settings ? settings.parryWindow : 1;
  return Math.round(baseFrames * mult);
}

// ---------------------------------------------------------------------------
// Key remapping helpers
// ---------------------------------------------------------------------------

const KEY_LABELS = Object.freeze({
  Space: 'Space',
  Escape: 'Esc',
  Enter: 'Enter',
  Tab: 'Tab',
  ShiftLeft: 'L-Shift',
  ShiftRight: 'R-Shift',
  ControlLeft: 'L-Ctrl',
  ControlRight: 'R-Ctrl',
  AltLeft: 'L-Alt',
  AltRight: 'R-Alt',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Backspace: 'Backspace',
});

export function keyLabel(code) {
  if (!code) return '-';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.indexOf('Key') === 0) return code.slice(3);
  if (code.indexOf('Digit') === 0) return code.slice(5);
  if (code.indexOf('Numpad') === 0) return 'Num ' + code.slice(6);
  return code;
}

export function actionForKey(bindings, code) {
  if (!bindings || !code) return null;
  for (let i = 0; i < ACTIONS.length; i++) {
    const action = ACTIONS[i];
    if (bindings[action] === code) return action;
  }
  return null;
}

export function bindingConflicts(bindings) {
  const seen = {};
  const conflicts = [];
  for (let i = 0; i < ACTIONS.length; i++) {
    const action = ACTIONS[i];
    const code = bindings[action];
    if (seen[code]) conflicts.push([seen[code], action, code]);
    else seen[code] = action;
  }
  return conflicts;
}

// ---------------------------------------------------------------------------
// Colourblind-safe telegraphs
// ---------------------------------------------------------------------------
// Colour is never the only channel: each telegraph has its own silhouette,
// border pattern and glyph.

const TELEGRAPHS = Object.freeze({
  slash: Object.freeze({ shape: 'arc', glyph: 'shard', color: UI.accent, dash: false, label: 'Slash' }),
  thrust: Object.freeze({ shape: 'wedge', glyph: 'fox', color: UI.warn, dash: true, label: 'Thrust' }),
  aoe: Object.freeze({ shape: 'ring', glyph: 'mirror', color: UI.danger, dash: true, label: 'Area' }),
  grab: Object.freeze({ shape: 'jaws', glyph: 'chain', color: UI.good, dash: false, label: 'Grab' }),
  cast: Object.freeze({ shape: 'diamond', glyph: 'bell', color: UI.text, dash: true, label: 'Cast' }),
});

const COLORBLIND_TELEGRAPHS = Object.freeze({
  slash: Object.freeze({ shape: 'arc', glyph: 'shard', color: '#f2c14e', dash: false, label: 'Slash' }),
  thrust: Object.freeze({ shape: 'wedge', glyph: 'fox', color: '#f2f7ff', dash: true, label: 'Thrust' }),
  aoe: Object.freeze({ shape: 'ring', glyph: 'mirror', color: '#f4a7b9', dash: true, label: 'Area' }),
  grab: Object.freeze({ shape: 'jaws', glyph: 'chain', color: '#7fd6b2', dash: false, label: 'Grab' }),
  cast: Object.freeze({ shape: 'diamond', glyph: 'bell', color: '#c9d8ee', dash: true, label: 'Cast' }),
});

export function telegraph(kind, settings) {
  const table = settings && settings.colorblind !== 'off' ? COLORBLIND_TELEGRAPHS : TELEGRAPHS;
  return table[kind] || table.slash;
}

// ---------------------------------------------------------------------------
// Canvas menu -> screen reader bridge
// ---------------------------------------------------------------------------

function menuKey(menu) {
  if (!menu || !menu.items) return '';
  let key = menu.id || menu.label || 'menu';
  for (let i = 0; i < menu.items.length; i++) key += '|' + menu.items[i].id;
  return key;
}

function setAria(node, name, value) {
  if (value === null || value === undefined) {
    if (node.hasAttribute(name)) node.removeAttribute(name);
  } else if (node.getAttribute(name) !== String(value)) {
    node.setAttribute(name, String(value));
  }
}

/**
 * Mirror a canvas menu into an offscreen DOM menu.
 *
 * menu = {
 *   id, label, cursor,
 *   items: [{ id, label, value, disabled, checked, hint }]
 * }
 *
 * The DOM is rebuilt only when the item structure changes; labels and states
 * are patched in place so this is safe to call on menu events (not per frame).
 */
export function syncMenuA11y(container, menu) {
  if (!container || !menu || !menu.items) return;
  let cache = container.__kagamiA11y;
  const key = menuKey(menu);
  if (!cache || cache.key !== key) {
    container.textContent = '';
    const list = document.createElement('ul');
    list.setAttribute('role', 'menu');
    list.className = 'kagami-sr-menu';
    list.tabIndex = -1;
    const nodes = [];
    for (let i = 0; i < menu.items.length; i++) {
      const item = menu.items[i];
      const li = document.createElement('li');
      li.setAttribute('role', item.role || 'menuitem');
      li.id = (menu.id || 'menu') + '-' + item.id;
      li.tabIndex = -1;
      list.appendChild(li);
      nodes.push(li);
    }
    const live = document.createElement('div');
    live.className = 'kagami-sr-live';
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    container.appendChild(list);
    container.appendChild(live);
    cache = { key, list, nodes, live, lastAnnounce: '' };
    container.__kagamiA11y = cache;
  }
  setAria(cache.list, 'aria-label', menu.label || 'Menu');
  const cursor = typeof menu.cursor === 'number' ? menu.cursor : -1;
  let activeId = null;
  for (let i = 0; i < menu.items.length; i++) {
    const item = menu.items[i];
    const node = cache.nodes[i];
    if (!node) continue;
    const label = item.value ? item.label + ', ' + item.value : item.label;
    if (node.textContent !== label) node.textContent = label;
    setAria(node, 'aria-disabled', item.disabled ? 'true' : null);
    setAria(node, 'aria-checked', item.checked === undefined ? null : item.checked ? 'true' : 'false');
    setAria(node, 'aria-current', i === cursor ? 'true' : null);
    setAria(node, 'aria-describedby', null);
    if (i === cursor) activeId = node.id;
  }
  setAria(cache.list, 'aria-activedescendant', activeId);
  if (cursor >= 0 && cache.nodes[cursor]) {
    const current = menu.items[cursor];
    const text = current.value ? current.label + ', ' + current.value : current.label;
    if (text !== cache.lastAnnounce) {
      cache.lastAnnounce = text;
      cache.live.textContent = text;
    }
  }
}

// ---------------------------------------------------------------------------
// Applying settings to a DOM root
// ---------------------------------------------------------------------------

export function applySettings(root, settings, matchMediaFn) {
  if (!root || !settings) return;
  const reduced = reducedMotionActive(settings, matchMediaFn);
  root.classList.toggle('a11y-reduced-motion', reduced);
  root.classList.toggle('a11y-high-contrast', Boolean(settings.highContrast));
  root.classList.toggle('a11y-colorblind', settings.colorblind !== 'off');
  root.dataset.colorblind = settings.colorblind;
  root.dataset.textScale = String(settings.textScale);
  root.style.setProperty('--ui-text-scale', String(settings.textScale));
  root.style.setProperty('--ui-shake', String(shakeScale(settings, matchMediaFn)));
  root.style.setProperty('--ui-flash', String(flashScale(settings, matchMediaFn)));
  root.style.setProperty('--ui-particles', String(particleScale(settings, matchMediaFn)));
}
