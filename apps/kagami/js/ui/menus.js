// KAGAMI UI - pause, Shrine hub, settings and controls menus (3.0).
//
// The Shrine is a menu, not a walking level: three pages over one lacquer
// tablet - Gate (continue / replay cleared arenas / Duels), Mirror (equip the
// three active skills on I/O/P) and Altar (spend petals on capped upgrades).
// It opens from the title, from pause and automatically after a boss.
//
// Standalone controller over plain mock state; it never imports combat,
// content or systems. Choices are emitted as events so the integration thread
// hands them to the owning systems.

import {
  PALETTE,
  UI,
  PANEL_DEEP,
  resolvePalette,
  drawText,
  drawMask,
  panel,
  divider,
  seal,
  pixelRing,
  pixelCircle,
  formatTime,
} from './theme.js';
import {
  ACTIONS,
  ACTION_LABELS,
  keyLabel,
  COLORBLIND_VALUES,
  REDUCED_MOTION_VALUES,
  TEXT_SCALE_VALUES,
  DAMAGE_ASSIST_VALUES,
  PARRY_ASSIST_VALUES,
  syncMenuA11y,
} from './a11y.js';

export const MENU_SCREENS = Object.freeze(['pause', 'shrine', 'settings', 'controls']);

export const SHRINE_PAGES = Object.freeze(['gate', 'mirror', 'altar']);

const PAGE_TITLES = Object.freeze({ gate: 'GATE', mirror: 'MIRROR', altar: 'ALTAR' });

const SCREEN_TITLES = Object.freeze({
  pause: 'PAUSED',
  shrine: 'SHRINE',
  settings: 'SETTINGS',
  controls: 'CONTROLS',
});

const SETTING_ROWS = Object.freeze([
  'reducedMotion',
  'screenShake',
  'flashes',
  'particles',
  'colorblind',
  'textScale',
  'highContrast',
  'damageTaken',
  'parryWindow',
]);

const SETTING_LABELS = Object.freeze({
  reducedMotion: 'Reduced motion',
  screenShake: 'Screen shake',
  flashes: 'Bright flashes',
  particles: 'Ambient particles',
  colorblind: 'Colourblind telegraphs',
  textScale: 'Text size',
  highContrast: 'High contrast',
  damageTaken: 'Damage taken',
  parryWindow: 'Parry window',
});

const COLORBLIND_LABELS = Object.freeze({ off: 'Off', deuteranopia: 'Deutan', protanopia: 'Protan', tritanopia: 'Tritan' });
const MOTION_LABELS = Object.freeze({ auto: 'Auto', on: 'On', off: 'Off' });
const SHAKE_VALUES = Object.freeze([0, 0.33, 0.66, 1]);
const SHAKE_LABELS = Object.freeze({ 0: 'Off', 0.33: 'Low', 0.66: 'Medium', 1: 'Full' });
const PERCENT_LABELS = Object.freeze({ 1: '100%', 0.75: '75%', 0.5: '50%', 0.25: '25%', 1.25: '125%', 1.5: '150%', 2: '200%' });

function percentLabel(value) {
  return PERCENT_LABELS[value] || '100%';
}

function levelLabel(value) {
  const index = SHAKE_VALUES.indexOf(value);
  return index >= 0 ? SHAKE_LABELS[SHAKE_VALUES[index]] : 'Full';
}

function cycle(list, current, dir) {
  const index = list.indexOf(current);
  const next = ((index < 0 ? 0 : index) + dir + list.length) % list.length;
  return list[next];
}

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

export function createMenuController({ gameState, settingsStore, onEvent } = {}) {
  let data = gameState || {};
  const state = {
    screen: 'pause',
    page: 'gate',
    cursor: 0,
    scroll: 0,
    capture: null,
    notice: '',
    noticeT: 0,
  };

  let dirty = true;
  let cachedItems = [];
  let playtimeLabel = formatTime(data.stage ? data.stage.playtime || 0 : 0);

  function settings() {
    return settingsStore ? settingsStore.get() : null;
  }

  function textScale() {
    const s = settings();
    return s && s.textScale === 2 ? 2 : 1;
  }

  function emit(event, payload) {
    if (onEvent) onEvent(event, payload);
  }

  function notify(text) {
    state.notice = text;
    state.noticeT = 2.5;
  }

  function invalidate() {
    dirty = true;
  }

  function setGameState(next) {
    if (next) data = next;
    dirty = true;
  }

  function shrine() {
    return (data && data.shrine) || {};
  }

  // -------------------------------------------------------------------------
  // Item model (rebuilt only when the menu changes)
  // -------------------------------------------------------------------------

  function settingValue(key) {
    const s = settings() || {};
    if (key === 'reducedMotion') return MOTION_LABELS[s.reducedMotion] || 'Auto';
    if (key === 'screenShake') return levelLabel(s.screenShake);
    if (key === 'flashes') return levelLabel(s.flashes);
    if (key === 'particles') return levelLabel(s.particles);
    if (key === 'colorblind') return COLORBLIND_LABELS[s.colorblind] || 'Off';
    if (key === 'textScale') return s.textScale === 2 ? 'Large' : 'Normal';
    if (key === 'highContrast') return s.highContrast ? 'On' : 'Off';
    if (key === 'damageTaken') return percentLabel(s.damageTaken);
    if (key === 'parryWindow') return percentLabel(s.parryWindow);
    return '';
  }

  function shrineItems() {
    const s = shrine();
    if (state.page === 'gate') {
      const out = [];
      if (s.canContinue !== false) {
        out.push({ id: 'continue', kind: 'gate-continue', label: 'Continue', value: s.continueLabel || '' });
      }
      for (const a of s.clearedArenas || []) {
        out.push({ id: a.id, kind: 'gate-replay', label: a.name, value: 'Replay', roomId: a.id });
      }
      for (const d of s.duels || []) {
        out.push({
          id: d.id, kind: 'gate-duel', label: d.name,
          value: d.beaten ? (d.kind === 'boss' ? 'Duel' : 'Echo') : 'Locked',
          disabled: !d.beaten, duelId: d.id,
        });
      }
      return out;
    }
    if (state.page === 'mirror') {
      const loadout = s.loadout || [];
      return [0, 1, 2].map((i) => {
        const skill = loadout[i] || null;
        return {
          id: 'slot' + i, kind: 'mirror-slot', slot: i,
          label: ['I', 'O', 'P'][i],
          value: skill ? skill.name : 'Empty',
          skill,
        };
      });
    }
    return (s.altar || []).map((u) => ({
      id: u.id, kind: 'altar', label: u.name,
      value: u.level >= u.max ? 'MAX' : (u.cost == null ? '-' : u.cost + ' PETALS'),
      desc: u.desc, level: u.level, max: u.max, cost: u.cost, affordable: u.affordable,
    }));
  }

  function buildItems() {
    const items = [];
    if (state.screen === 'pause') {
      const rows = [
        ['resume', 'Resume'],
        ['shrine', 'Shrine'],
        ['settings', 'Settings'],
        ['controls', 'Controls'],
        ['title', 'Title Screen'],
      ];
      for (let i = 0; i < rows.length; i++) items.push({ id: rows[i][0], label: rows[i][1], kind: 'nav' });
    } else if (state.screen === 'shrine') {
      items.push(...shrineItems());
    } else if (state.screen === 'settings') {
      for (let i = 0; i < SETTING_ROWS.length; i++) {
        const key = SETTING_ROWS[i];
        items.push({
          id: key,
          label: SETTING_LABELS[key],
          value: settingValue(key),
          kind: 'setting',
          setting: key,
          checked: key === 'highContrast' ? Boolean(settings() && settings().highContrast) : undefined,
        });
      }
    } else if (state.screen === 'controls') {
      const bindings = settings() ? settings().bindings : {};
      for (let i = 0; i < ACTIONS.length; i++) {
        const action = ACTIONS[i];
        items.push({
          id: action,
          label: ACTION_LABELS[action],
          value: state.capture === action ? 'PRESS KEY' : keyLabel(bindings[action]),
          kind: 'binding',
          action,
        });
      }
      items.push({ id: 'restore', label: 'Restore default keys', value: '', kind: 'restore' });
    }
    return items;
  }

  function items() {
    if (dirty) {
      cachedItems = buildItems();
      dirty = false;
    }
    return cachedItems;
  }

  function visibleRows() {
    if (state.screen === 'shrine' && state.page === 'gate') return 8;
    return textScale() === 2 ? 5 : 8;
  }

  function clampCursor() {
    const list = items();
    if (state.cursor >= list.length) state.cursor = Math.max(0, list.length - 1);
    if (state.cursor < 0) state.cursor = 0;
    const visible = visibleRows();
    if (state.cursor < state.scroll) state.scroll = state.cursor;
    else if (state.cursor >= state.scroll + visible) state.scroll = state.cursor - visible + 1;
  }

  function moveCursor(delta) {
    const list = items();
    if (!list.length) return;
    let next = state.cursor;
    for (let guard = 0; guard < list.length; guard++) {
      next = (next + delta + list.length) % list.length;
      if (!list[next].disabled) break;
    }
    state.cursor = next;
    clampCursor();
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  function open(screen, opts = {}) {
    state.screen = screen || 'pause';
    if (state.screen === 'shrine') {
      state.page = opts.page || shrine().page || 'gate';
      if (!SHRINE_PAGES.includes(state.page)) state.page = 'gate';
    }
    state.cursor = 0;
    state.scroll = 0;
    playtimeLabel = formatTime(data.stage ? data.stage.playtime || 0 : 0);
    invalidate();
  }

  function back() {
    if (state.capture) {
      state.capture = null;
      invalidate();
      return out('capture-cancel', null);
    }
    if (state.screen === 'shrine') {
      // One input leaves the Shrine, as the tablet promises.
      return out('shrine-close', state.page);
    }
    if (state.screen !== 'pause') {
      state.screen = 'pause';
      state.cursor = 0;
      state.scroll = 0;
      invalidate();
      return out('back', 'pause');
    }
    return out('resume', null);
  }

  function cycleSetting(key, dir) {
    const s = settings();
    if (!s || !settingsStore) return;
    if (key === 'reducedMotion') settingsStore.set({ reducedMotion: cycle(REDUCED_MOTION_VALUES, s.reducedMotion, dir) });
    else if (key === 'screenShake') settingsStore.set({ screenShake: cycle(SHAKE_VALUES, s.screenShake, dir) });
    else if (key === 'flashes') settingsStore.set({ flashes: cycle(SHAKE_VALUES, s.flashes, dir) });
    else if (key === 'particles') settingsStore.set({ particles: cycle(SHAKE_VALUES, s.particles, dir) });
    else if (key === 'colorblind') settingsStore.set({ colorblind: cycle(COLORBLIND_VALUES, s.colorblind, dir) });
    else if (key === 'textScale') settingsStore.set({ textScale: cycle(TEXT_SCALE_VALUES, s.textScale, dir) });
    else if (key === 'highContrast') settingsStore.set({ highContrast: !s.highContrast });
    else if (key === 'damageTaken') settingsStore.set({ damageTaken: cycle(DAMAGE_ASSIST_VALUES, s.damageTaken, dir) });
    else if (key === 'parryWindow') settingsStore.set({ parryWindow: cycle(PARRY_ASSIST_VALUES, s.parryWindow, dir) });
    invalidate();
  }

  function out(event, payload) {
    if (event) emit(event, payload);
    return { event, payload };
  }

  function handle(action) {
    if (state.capture) {
      if (action === 'back') return back();
      return out('capture-wait', state.capture);
    }
    const item = items()[state.cursor];
    if (action === 'up') {
      moveCursor(-1);
      return out('move', state.cursor);
    }
    if (action === 'down') {
      moveCursor(1);
      return out('move', state.cursor);
    }
    if (action === 'left' || action === 'right') {
      const dir = action === 'left' ? -1 : 1;
      if (state.screen === 'shrine') {
        const i = SHRINE_PAGES.indexOf(state.page);
        state.page = SHRINE_PAGES[(i + dir + SHRINE_PAGES.length) % SHRINE_PAGES.length];
        state.cursor = 0;
        state.scroll = 0;
        invalidate();
        return out('shrine-page', state.page);
      }
      if (state.screen === 'settings' && item && item.kind === 'setting') {
        cycleSetting(item.setting, dir);
        return out('changed', item.setting);
      }
      return out('move', state.cursor);
    }
    if (action === 'back') return back();
    if (action !== 'confirm') return out(null, null);

    if (!item) return out(null, null);
    if (item.disabled) return out('disabled', item.id);
    if (item.kind === 'nav') {
      if (item.id === 'resume') return out('resume', null);
      if (item.id === 'title') return out('title', null);
      if (item.id === 'shrine') return out('shrine-open', null);
      open(item.id);
      return out('open', item.id);
    }
    if (item.kind === 'gate-continue') return out('shrine-continue', null);
    if (item.kind === 'gate-replay') return out('shrine-replay', item.roomId);
    if (item.kind === 'gate-duel') return out('shrine-duel', item.duelId);
    if (item.kind === 'mirror-slot') return out('shrine-cycle', item.slot);
    if (item.kind === 'altar') return out('shrine-buy', item.id);
    if (item.kind === 'setting') {
      cycleSetting(item.setting, 1);
      return out('changed', item.setting);
    }
    if (item.kind === 'binding') {
      state.capture = item.action;
      invalidate();
      return out('capture-start', item.action);
    }
    if (item.kind === 'restore') {
      if (settingsStore) settingsStore.resetBindings();
      invalidate();
      notify('Default keys restored.');
      return out('bindings-restored', null);
    }
    return out(null, null);
  }

  /** Raw key while capturing a binding. */
  function handleKey(code) {
    if (!state.capture || !settingsStore) return out(null, null);
    if (code === 'Escape') {
      state.capture = null;
      invalidate();
      return out('capture-cancel', null);
    }
    const action = state.capture;
    const result = settingsStore.setBinding(action, code);
    state.capture = null;
    invalidate();
    if (result.ok) {
      notify(result.swapped ? 'Key swapped with ' + ACTION_LABELS[result.swapped] + '.' : 'Key bound.');
      return out('binding', { action, code, swapped: result.swapped });
    }
    notify('That key cannot be bound.');
    return out('binding-failed', { action, code });
  }

  function tick(dt) {
    if (state.noticeT > 0) {
      state.noticeT = Math.max(0, state.noticeT - dt);
      if (state.noticeT === 0) state.notice = '';
    }
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  const p = UI;

  function drawHeader(ctx, title, subtitle) {
    drawText(ctx, title, 24, 14, p.text, 2);
    if (subtitle) drawText(ctx, subtitle, 24, 34, p.textDim, 1);
    divider(ctx, 24, 46, 432, p);
  }

  function drawList(ctx, x, y, w, list, cursor, scroll, visible, rowH) {
    const ts = textScale();
    for (let i = 0; i < visible; i++) {
      const index = i + scroll;
      const item = list[index];
      if (!item) break;
      const iy = y + i * rowH;
      const active = index === cursor;
      if (active) seal(ctx, x - 12, iy - 2, 8 + ts * 2, p, true);
      const col = item.disabled ? p.textFaint : active ? p.text : p.textDim;
      drawText(ctx, item.label, x, iy, col, ts);
      if (item.value) {
        drawText(ctx, item.value, x + w, iy, item.disabled ? p.textFaint : active ? p.edgeHi : p.textFaint, ts, 2);
      }
      if (active) {
        ctx.fillStyle = p.verm0;
        ctx.fillRect(x - 5, iy + 7 * ts - 1, 3, 1);
      }
    }
    if (scroll > 0) {
      ctx.fillStyle = p.textFaint;
      for (let i = 0; i < 3; i++) ctx.fillRect(x - 13 + i, y - 6 + i, 5 - i * 2, 1);
    }
    if (scroll + visible < list.length) {
      ctx.fillStyle = p.textFaint;
      for (let i = 0; i < 3; i++) ctx.fillRect(x - 15 + i, y + visible * rowH - 4 + i, 5 - i * 2, 1);
    }
  }

  function drawPause(ctx) {
    panel(ctx, 24, 52, 216, 176, p, true);
    const list = items();
    drawList(ctx, 48, 70, 176, list, state.cursor, state.scroll, 6, 22);
    panel(ctx, 248, 52, 208, 176, p, true);
    drawText(ctx, 'CURRENT RECORD', 260, 64, p.edgeHi, 1);
    divider(ctx, 260, 74, 184, p);
    const stage = data.stage || {};
    drawText(ctx, stage.name || 'Moonmirror Shrine', 260, 84, p.text, 1);
    drawText(ctx, stage.checkpointName || '', 260, 96, p.textDim, 1);
    drawText(ctx, 'PLAYTIME', 260, 114, p.textFaint, 1);
    drawText(ctx, playtimeLabel, 260, 124, p.gold2, 1);
    const petals = (data.progress && data.progress.petals) || 0;
    drawText(ctx, 'PETALS', 260, 142, p.textFaint, 1);
    drawText(ctx, String(petals), 260, 152, p.sakura2, 1);
    drawMask(ctx, 'petal', 392, 166, p.sakura1, 2);
    drawText(ctx, 'Progress is kept.', 260, 208, p.moon1, 1);
  }

  function drawShrineTabs(ctx, x, y, w) {
    const gap = 6;
    const tw = Math.floor((w - gap * 2) / 3);
    for (let i = 0; i < SHRINE_PAGES.length; i++) {
      const page = SHRINE_PAGES[i];
      const active = page === state.page;
      const tx = x + i * (tw + gap);
      ctx.fillStyle = active ? p.edgeHi : p.moon0;
      ctx.fillRect(tx, y, tw, 15);
      ctx.fillStyle = active ? p.panel : p.panelDeep;
      ctx.fillRect(tx + 1, y + 1, tw - 2, 13);
      drawText(ctx, PAGE_TITLES[page], tx + tw / 2, y + 4, active ? p.text : p.textFaint, 1, 1);
      if (active) {
        ctx.fillStyle = p.verm2;
        ctx.fillRect(tx + 8, y + 13, tw - 16, 1);
      }
    }
    return y + 21;
  }

  function drawShrineGate(ctx, x, y, w) {
    const list = items();
    const s = shrine();
    drawText(ctx, 'THE SHRINE REMEMBERS', x, y, p.edgeHi, 1);
    drawText(ctx, s.regionName || '', x + w, y, p.textFaint, 1, 2);
    drawList(ctx, x + 14, y + 18, w - 20, list, state.cursor, state.scroll, 7, 14);
    drawText(ctx, 'ENTER TRAVEL · LEFT/RIGHT PAGE · ESC LEAVE', x, 228, p.textFaint, 1);
  }

  function drawShrineMirror(ctx, x, y, w) {
    const list = items();
    drawText(ctx, 'THREE ACTIVE SKILLS', x, y, p.edgeHi, 1);
    drawText(ctx, 'I · O · P', x + w, y, p.textFaint, 1, 2);
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const iy = y + 22 + i * 34;
      const active = i === state.cursor;
      ctx.fillStyle = active ? p.edgeHi : p.moon0;
      ctx.fillRect(x, iy, w, 28);
      ctx.fillStyle = p.panelDeep;
      ctx.fillRect(x + 1, iy + 1, w - 2, 26);
      drawText(ctx, item.label, x + 8, iy + 10, active ? p.gold2 : p.textDim, 2);
      const skill = item.skill;
      if (skill) {
        ctx.fillStyle = skill.tagCol || p.sakura1;
        ctx.fillRect(x + 28, iy + 8, 8, 8);
        drawText(ctx, skill.name, x + 42, iy + 6, p.text, 1);
        drawText(ctx, skill.desc || '', x + 42, iy + 16, p.textDim, 1);
        for (let r = 0; r < 3; r++) {
          ctx.fillStyle = r < (skill.rank || 1) ? (skill.tagCol || p.sakura1) : p.ink2;
          ctx.fillRect(x + w - 32 + r * 7, iy + 10, 4, 4);
        }
      } else {
        drawText(ctx, 'Empty', x + 28, iy + 11, p.textFaint, 1);
      }
      if (active) {
        ctx.fillStyle = p.verm2;
        ctx.fillRect(x + 1, iy + 1, 2, 26);
      }
    }
    drawText(ctx, 'ENTER CYCLES SKILL · LEFT/RIGHT PAGE · ESC LEAVE', x, 228, p.textFaint, 1);
  }

  function drawShrineAltar(ctx, x, y, w) {
    const list = items();
    const s = shrine();
    drawText(ctx, 'SPEND PETALS', x, y, p.edgeHi, 1);
    drawText(ctx, String(s.petals || 0) + ' PETALS', x + w, y, p.sakura2, 1, 2);
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const iy = y + 20 + i * 28;
      const active = i === state.cursor;
      ctx.fillStyle = active ? p.edgeHi : p.moon0;
      ctx.fillRect(x, iy, w, 23);
      ctx.fillStyle = p.panelDeep;
      ctx.fillRect(x + 1, iy + 1, w - 2, 21);
      drawText(ctx, item.label, x + 8, iy + 4, item.affordable || item.level >= item.max ? p.text : p.textDim, 1);
      drawText(ctx, item.desc || '', x + 8, iy + 14, p.textFaint, 1);
      for (let r = 0; r < item.max; r++) {
        ctx.fillStyle = r < item.level ? p.gold2 : p.ink2;
        ctx.fillRect(x + w - 96 + r * 6, iy + 5, 4, 4);
      }
      drawText(ctx, item.value, x + w - 8, iy + 4, item.level >= item.max ? p.gold3 : item.affordable ? p.moon2 : p.verm2, 1, 2);
      if (active) {
        ctx.fillStyle = p.verm2;
        ctx.fillRect(x + 1, iy + 1, 2, 21);
      }
    }
    drawText(ctx, 'ENTER BUYS · LEFT/RIGHT PAGE · ESC LEAVE', x, 228, p.textFaint, 1);
  }

  function drawShrine(ctx) {
    // A light scrim: the shrine vista (drawn by the integration) stays visible.
    ctx.fillStyle = 'rgba(7,10,20,0.56)';
    ctx.fillRect(0, 0, 480, 270);
    panel(ctx, 34, 20, 412, 222, p, true);
    drawText(ctx, 'SHRINE', 48, 30, p.text, 2);
    drawText(ctx, 'MOONMIRROR SHRINE · ONE TABLET, THREE PAGES', 48, 49, p.textFaint, 1);
    const top = drawShrineTabs(ctx, 48, 58, 384);
    const x = 52;
    const w = 376;
    if (state.page === 'gate') drawShrineGate(ctx, x, top + 6, w);
    else if (state.page === 'mirror') drawShrineMirror(ctx, x, top + 6, w);
    else drawShrineAltar(ctx, x, top + 6, w);
    if (state.notice) drawText(ctx, state.notice, 240, 234, p.gold2, 1, 1);
  }

  function drawSettings(ctx) {
    panel(ctx, 24, 52, 432, 176, p, true);
    const list = items();
    const ts = textScale();
    drawList(ctx, 48, 68, 340, list, state.cursor, state.scroll, visibleRows(), 8 + 8 * ts);
    if (state.notice) drawText(ctx, state.notice, 48, 208, p.gold2, 1);
    else drawText(ctx, 'ENTER/LEFT/RIGHT CHANGE · CHANGES ARE SAVED', 48, 208, p.textFaint, 1);
  }

  function drawControls(ctx) {
    panel(ctx, 24, 52, 432, 176, p, true);
    const list = items();
    const ts = textScale();
    drawList(ctx, 48, 68, 340, list, state.cursor, state.scroll, visibleRows(), 8 + 8 * ts);
    if (state.capture) drawText(ctx, 'PRESS A KEY FOR ' + ACTION_LABELS[state.capture], 48, 208, p.accent, 1);
    else if (state.notice) drawText(ctx, state.notice, 48, 208, p.gold2, 1);
    else drawText(ctx, 'ENTER REBIND · ESC CANCEL', 48, 208, p.textFaint, 1);
  }

  function draw(ctx) {
    const palette = resolvePalette(null);
    if (state.screen !== 'shrine') {
      ctx.fillStyle = PANEL_DEEP;
      ctx.fillRect(0, 0, 480, 270);
      pixelCircle(ctx, 240, 140, 150, PALETTE.indigo0);
      pixelRing(ctx, 240, 140, 152, 1, PALETTE.indigo1);
      drawHeader(ctx, SCREEN_TITLES[state.screen] || 'MENU', null);
      if (state.screen === 'pause') drawPause(ctx);
      else if (state.screen === 'settings') drawSettings(ctx);
      else if (state.screen === 'controls') drawControls(ctx);
      drawText(ctx, 'ESC BACK', 24, 246, p.textFaint, 1);
      drawText(ctx, 'ENTER SELECT', 456, 246, p.textFaint, 1, 2);
      if (state.notice && state.screen !== 'settings' && state.screen !== 'controls') {
        drawText(ctx, state.notice, 240, 246, palette.gold2, 1, 1);
      }
    } else {
      drawShrine(ctx);
    }
  }

  // -------------------------------------------------------------------------
  // Screen reader mirror
  // -------------------------------------------------------------------------

  function syncA11y(container) {
    const list = items();
    const mapped = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      mapped.push({
        id: String(item.id).replace(/[^a-zA-Z0-9_-]/g, '-'),
        label: item.label,
        value: item.value,
        disabled: item.disabled,
        checked: item.checked,
      });
    }
    syncMenuA11y(container, {
      id: 'kagami-' + state.screen + (state.screen === 'shrine' ? '-' + state.page : ''),
      label: state.screen === 'shrine' ? 'Shrine · ' + PAGE_TITLES[state.page] : SCREEN_TITLES[state.screen],
      cursor: state.cursor,
      items: mapped,
    });
  }

  return {
    state,
    items,
    handle,
    handleKey,
    open,
    back,
    tick,
    draw,
    syncA11y,
    invalidate,
    setGameState,
    get playtimeLabel() {
      return playtimeLabel;
    },
    screenTitle(screen) {
      return SCREEN_TITLES[screen || state.screen];
    },
  };
}
