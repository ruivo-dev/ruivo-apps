// KAGAMI UI - pause, charms, talismans, map and settings menus.
//
// Standalone controller over plain mock state; it never imports combat,
// content or systems. Assignments and travel are emitted as events so the
// integration thread can hand them to the owning systems.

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
  torii,
  paperSlip,
  crescent,
  pixelRing,
  pixelCircle,
  clamp,
  stageName,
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

export const MENU_SCREENS = Object.freeze(['pause', 'charms', 'talismans', 'map', 'settings', 'controls']);

const SCREEN_TITLES = Object.freeze({
  pause: 'PAUSED',
  charms: 'CHARMS',
  talismans: 'TALISMANS',
  map: 'MAP',
  settings: 'SETTINGS',
  controls: 'CONTROLS',
});

const SCREEN_SUBTITLES = Object.freeze({
  pause: 'The story waits where you left it.',
  charms: 'Three slots. Every charm you find stays yours.',
  talismans: 'Paper, ink and bell - set what I, O and P carry.',
  map: 'One path forward. Every room you enter is remembered.',
  settings: 'Changes apply at once and are kept.',
  controls: 'Press a key to bind it. Esc cancels.',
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

function equippedSlot(player, slot) {
  return player.charms && player.charms[slot] ? player.charms[slot] : null;
}

function findCharm(charms, id) {
  for (let i = 0; i < charms.length; i++) if (charms[i].id === id) return charms[i];
  return null;
}

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

export function createMenuController({ gameState, settingsStore, onEvent } = {}) {
  const state = {
    screen: 'pause',
    stack: ['pause'],
    cursor: 0,
    scroll: 0,
    charmSlot: 0,
    talismanSlot: 0,
    mapStage: 0,
    mapRoom: 0,
    capture: null,
    notice: '',
    noticeT: 0,
  };

  let dirty = true;
  let cachedItems = [];
  let playtimeLabel = formatTime(gameState && gameState.stage ? gameState.stage.playtime || 0 : 0);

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

  function currentCharms() {
    return (gameState && gameState.charms) || [];
  }

  function currentTalismans() {
    return (gameState && gameState.talismans) || [];
  }

  function mapStages() {
    return (gameState && gameState.map && gameState.map.stages) || [];
  }

  function currentStage() {
    const stages = mapStages();
    return stages.length ? stages[clamp(state.mapStage, 0, stages.length - 1)] : null;
  }

  function currentRoom() {
    const stage = currentStage();
    if (!stage || !stage.rooms || !stage.rooms.length) return null;
    return stage.rooms[clamp(state.mapRoom, 0, stage.rooms.length - 1)];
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

  function buildItems() {
    const items = [];
    if (state.screen === 'pause') {
      const rows = [
        ['resume', 'Resume'],
        ['charms', 'Charms'],
        ['talismans', 'Talismans'],
        ['map', 'Map'],
        ['settings', 'Settings'],
        ['title', 'Title Screen'],
      ];
      for (let i = 0; i < rows.length; i++) items.push({ id: rows[i][0], label: rows[i][1], kind: 'nav' });
    } else if (state.screen === 'charms') {
      for (let i = 0; i < 3; i++) {
        const id = equippedSlot(gameState.player, i);
        const charm = id ? findCharm(currentCharms(), id) : null;
        items.push({ id: 'slot' + i, label: 'Slot ' + (i + 1), value: charm ? charm.name : 'Empty', kind: 'charm-slot', slot: i });
      }
      const charms = currentCharms();
      for (let i = 0; i < charms.length; i++) {
        const charm = charms[i];
        items.push({
          id: charm.id,
          label: charm.name,
          value: 'Tier ' + (charm.tier || 1),
          kind: 'charm',
          charmId: charm.id,
        });
      }
    } else if (state.screen === 'talismans') {
      const player = gameState.player;
      for (let i = 0; i < 3; i++) {
        const talisman = player.talismans ? player.talismans[i] : null;
        items.push({ id: 'tslot' + i, label: ['I', 'O', 'P'][i] + ' slot', value: talisman ? talisman.label : 'Empty', kind: 'talisman-slot', slot: i });
      }
      const list = currentTalismans();
      for (let i = 0; i < list.length; i++) {
        items.push({ id: list[i].id, label: list[i].label, value: list[i].mark, kind: 'talisman', talismanId: list[i].id });
      }
    } else if (state.screen === 'map') {
      const room = currentRoom();
      if (room) items.push({ id: room.id, label: room.name, value: room.kind, kind: 'map-room', roomId: room.id });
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

  function clampCursor() {
    const list = items();
    if (state.cursor >= list.length) state.cursor = Math.max(0, list.length - 1);
    if (state.cursor < 0) state.cursor = 0;
    const visible = visibleRows();
    if (state.cursor < state.scroll) state.scroll = state.cursor;
    else if (state.cursor >= state.scroll + visible) state.scroll = state.cursor - visible + 1;
  }

  function visibleRows() {
    return textScale() === 2 ? 5 : 9;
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

  function open(screen) {
    state.screen = screen;
    state.stack.push(screen);
    state.cursor = 0;
    state.scroll = 0;
    if (screen === 'charms' || screen === 'talismans') {
      state.charmSlot = 0;
      state.talismanSlot = 0;
    }
    if (screen === 'map') {
      const stages = mapStages();
      state.mapStage = 0;
      state.mapRoom = 0;
      for (let i = 0; i < stages.length; i++) {
        if (stages[i].current) {
          state.mapStage = i;
          const rooms = stages[i].rooms || [];
          for (let r = 0; r < rooms.length; r++) if (rooms[r].current) state.mapRoom = r;
        }
      }
    }
    playtimeLabel = formatTime(gameState && gameState.stage ? gameState.stage.playtime || 0 : 0);
    invalidate();
  }

  function back() {
    if (state.capture) {
      state.capture = null;
      invalidate();
      return out('capture-cancel', null);
    }
    if (state.screen !== 'pause') {
      state.screen = 'pause';
      state.stack = ['pause'];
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
    if (state.capture) {      if (action === 'back') return back();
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
      if (state.screen === 'settings' && item && item.kind === 'setting') {
        cycleSetting(item.setting, dir);
        return out('changed', item.setting);
      }
      if (state.screen === 'charms') {
        state.charmSlot = (state.charmSlot + dir + 3) % 3;
        return out('slot', state.charmSlot);
      }
      if (state.screen === 'talismans') {
        state.talismanSlot = (state.talismanSlot + dir + 3) % 3;
        return out('slot', state.talismanSlot);
      }
      if (state.screen === 'map') {
        const stages = mapStages();
        state.mapStage = (state.mapStage + dir + stages.length) % Math.max(1, stages.length);
        state.mapRoom = 0;
        invalidate();
        return out('stage', state.mapStage);
      }
      return out('move', state.cursor);
    }
    if (action === 'back') return back();
    if (action !== 'confirm') return out(null, null);

    if (!item) return out(null, null);
    if (item.kind === 'nav') {
      if (item.id === 'resume') return out('resume', null);
      if (item.id === 'title') return out('title', null);
      open(item.id);
      return out('open', item.id);
    }
    if (item.kind === 'charm') {
      return out('equip', { charmId: item.charmId, slot: state.charmSlot });
    }
    if (item.kind === 'charm-slot') {
      state.charmSlot = item.slot;
      return out('slot', item.slot);
    }
    if (item.kind === 'talisman') {
      return out('assign', { talismanId: item.talismanId, slot: state.talismanSlot });
    }
    if (item.kind === 'talisman-slot') {
      state.talismanSlot = item.slot;
      return out('slot', item.slot);
    }
    if (item.kind === 'map-room') {
      return out('travel', item.roomId);
    }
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

  function drawHeader(ctx) {
    drawText(ctx, SCREEN_TITLES[state.screen], 24, 14, p.text, 2);
    drawText(ctx, SCREEN_SUBTITLES[state.screen], 24, 34, p.textDim, 1);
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
      drawText(ctx, item.label, x, iy, active ? p.text : p.textDim, ts);
      if (item.value) drawText(ctx, item.value, x + w, iy, active ? p.edgeHi : p.textFaint, ts, 2);
      if (active) {
        ctx.fillStyle = p.verm0;
        ctx.fillRect(x - 5, iy + 7 * ts - 1, 3, 1);
      }
    }
    // overflow chevrons in the seal column, never over labels
    if (scroll > 0) {
      ctx.fillStyle = p.textFaint;
      for (let i = 0; i < 3; i++) ctx.fillRect(x - 13 + i, y - 6 + i, 5 - i * 2, 1);
    }
    if (scroll + visible < list.length) {
      ctx.fillStyle = p.textFaint;
      for (let i = 0; i < 3; i++) ctx.fillRect(x - 15 + i, y + visible * rowH - 4 + i, 5 - i * 2, 1);
    }
  }

  /** Draw only items of one kind from the cached item list, no allocation. */
  function drawFilteredList(ctx, x, y, w, all, kind, cursor, visible, rowH) {
    const ts = textScale();
    let total = 0;
    let cursorRow = 0;
    for (let i = 0; i < all.length; i++) {
      if (all[i].kind !== kind) continue;
      if (i === cursor) cursorRow = total;
      total++;
    }
    const offset = Math.max(0, Math.min(cursorRow - visible + 1, total - visible));
    let row = 0;
    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      if (item.kind !== kind) continue;
      if (row >= offset && row - offset < visible) {
        const iy = y + (row - offset) * rowH;
        const active = i === cursor;
        if (active) seal(ctx, x - 12, iy - 2, 8 + ts * 2, p, true);
        drawText(ctx, item.label, x, iy, active ? p.text : p.textDim, ts);
        if (item.value) drawText(ctx, item.value, x + w, iy, active ? p.edgeHi : p.textFaint, ts, 2);
      }
      row++;
    }
  }

  function drawPause(ctx) {
    panel(ctx, 24, 52, 216, 176, p, true);
    const list = items();
    drawList(ctx, 48, 68, 180, list, state.cursor, state.scroll, 6, 22);
    panel(ctx, 248, 52, 208, 176, p, true);
    drawText(ctx, 'CURRENT RECORD', 260, 64, p.edgeHi, 1);
    divider(ctx, 260, 74, 184, p);
    const stage = gameState.stage;
    drawText(ctx, stage.name, 260, 84, p.text, 1);
    drawText(ctx, stage.checkpointName, 260, 96, p.textDim, 1);
    drawText(ctx, 'PLAYTIME', 260, 114, p.textFaint, 1);
    drawText(ctx, playtimeLabel, 260, 124, p.gold2, 1);
    drawText(ctx, 'CHARMS', 260, 142, p.textFaint, 1);
    const charmTotal = (gameState.progress && gameState.progress.charms) || 0;
    for (let i = 0; i < Math.min(8, charmTotal); i++) drawMask(ctx, 'magatama', 308 + i * 9, 141, p.gold2, 1);
    drawText(ctx, 'SHARDS', 260, 156, p.textFaint, 1);
    const shardTotal = (gameState.progress && gameState.progress.shards) || 0;
    for (let i = 0; i < Math.min(8, shardTotal); i++) {
      ctx.fillStyle = p.moon2;
      ctx.fillRect(308 + i * 7, 157, 4, 4);
    }
    crescent(ctx, 400, 178, 22, p.moon2, 0.42, 0.8);
    drawMask(ctx, 'petal', 392, 166, p.sakura1, 1);
    drawText(ctx, 'Progress is kept.', 260, 208, p.moon1, 1);
  }

  function drawCharms(ctx) {
    panel(ctx, 24, 52, 132, 176, p, true);
    drawText(ctx, 'SLOTS', 36, 62, p.edgeHi, 1);
    for (let i = 0; i < 3; i++) {
      const x = 36;
      const y = 76 + i * 48;
      const active = state.charmSlot === i;
      const id = equippedSlot(gameState.player, i);
      const charm = id ? findCharm(currentCharms(), id) : null;
      ctx.fillStyle = active ? p.edgeHi : p.moon0;
      ctx.fillRect(x, y, 34, 34);
      ctx.fillStyle = p.panelDeep;
      ctx.fillRect(x + 1, y + 1, 32, 32);
      if (charm) drawMask(ctx, 'charm', x + 8, y + 8, p.text, 2);
      else {
        ctx.fillStyle = p.textFaint;
        for (let d = 0; d < 4; d++) ctx.fillRect(x + 6 + d * 6, y + 17, 3, 1);
      }
      drawText(ctx, charm ? charm.name : 'Empty', x + 40, y + 10, charm ? p.textDim : p.textFaint, 1);
    }
    panel(ctx, 164, 52, 292, 176, p, true);
    drawFilteredList(ctx, 182, 68, 256, items(), 'charm', state.cursor, 8, 18);
    drawText(ctx, 'LEFT/RIGHT SLOT · ENTER EQUIP', 182, 210, p.textFaint, 1);
  }

  function drawTalismans(ctx) {
    panel(ctx, 24, 52, 164, 176, p, true);
    const cx = 106;
    const cy = 132;
    const r = 48;
    pixelRing(ctx, cx, cy, r, 1, p.moon0);
    crescent(ctx, cx, cy, 13, p.moon2, 0.4, 0.82);
    for (let i = 0; i < 3; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      const nx = Math.round(cx + Math.cos(angle) * r);
      const ny = Math.round(cy + Math.sin(angle) * r);
      ctx.fillStyle = p.moon0;
      ctx.fillRect(Math.round(cx + Math.cos(angle) * 20), Math.round(cy + Math.sin(angle) * 20), 1, 1);
      const active = state.talismanSlot === i;
      const talisman = gameState.player.talismans ? gameState.player.talismans[i] : null;
      if (active) pixelRing(ctx, nx, ny, 18, 1, p.edgeHi);
      paperSlip(ctx, nx - 12, ny - 16, 24, 32, p, talisman && talisman.mark ? talisman.mark : 'petal', Boolean(talisman));
      drawText(ctx, ['I', 'O', 'P'][i], nx, ny + 20, active ? p.gold2 : p.textFaint, 1, 1);
    }
    panel(ctx, 196, 52, 260, 176, p, true);
    drawFilteredList(ctx, 214, 68, 224, items(), 'talisman', state.cursor, 7, 18);
    drawText(ctx, 'LEFT/RIGHT SLOT · ENTER ASSIGN', 214, 210, p.textFaint, 1);
  }

  function drawNode(ctx, room, x, y, active) {
    const color = room.kind === 'checkpoint' ? p.accent : room.kind === 'boss' ? p.verm2 : room.kind === 'hub' ? p.gold2 : p.moon1;
    if (room.kind === 'checkpoint') torii(ctx, x - 6, y - 6, 12, 10, p, true);
    else if (room.kind === 'boss') {
      pixelCircle(ctx, x, y, 4, color);
      ctx.fillStyle = p.ink0;
      ctx.fillRect(x - 2, y - 2, 1, 1);
      ctx.fillRect(x + 1, y - 2, 1, 1);
    } else if (room.kind === 'hub') {
      pixelCircle(ctx, x, y, 5, color);
      crescent(ctx, x, y, 3, p.ink0, 0.5, 0.8);
    } else {
      ctx.fillStyle = color;
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.fillStyle = p.ink0;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    if (room.charm) {
      drawMask(ctx, 'magatama', x + 6, y - 6, p.gold2, 1);
    }
    if (active) pixelRing(ctx, x, y, 10, 1, p.gold3);
    if (room.current) pixelRing(ctx, x, y, 8, 1, p.accent);
  }

  function drawMap(ctx) {
    panel(ctx, 24, 52, 432, 176, p, true);
    const stages = mapStages();
    const stage = currentStage();
    // stage tabs
    for (let i = 0; i < stages.length; i++) {
      const x = 40 + i * 104;
      const active = i === state.mapStage;
      const s = stages[i];
      ctx.fillStyle = active ? p.edgeHi : p.moon0;
      ctx.fillRect(x, 62, 94, 14);
      ctx.fillStyle = active ? p.panel : p.panelDeep;
      ctx.fillRect(x + 1, 63, 92, 12);
      drawText(ctx, s.short || stageName(s.id), x + 47, 66, active ? p.text : p.textFaint, 1, 1);
    }
    drawText(ctx, stage ? stage.name : '', 40, 84, p.text, 1);
    // The checkpoint name lives here now, not in the field HUD.
    if (gameState.stage && gameState.stage.checkpointName) {
      drawText(ctx, 'CHECKPOINT · ' + gameState.stage.checkpointName, 448, 84, p.gold2, 1, 2);
    }
    if (!stage) return;
    const ox = 44;
    const oy = 100;
    const rooms = stage.rooms || [];
    const links = stage.links || [];
    // path
    for (let i = 0; i < links.length; i++) {
      const a = rooms[links[i][0]];
      const b = rooms[links[i][1]];
      if (!a || !b) continue;
      const x0 = ox + a.x;
      const y0 = oy + a.y;
      const x1 = ox + b.x;
      const y1 = oy + b.y;
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let s = 0; s <= steps; s += 4) {
        const t = steps === 0 ? 0 : s / steps;
        ctx.fillStyle = i < stage.progressLink ? p.gold1 : p.moon0;
        ctx.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), 1, 1);
      }
    }
    for (let i = 0; i < rooms.length; i++) {
      const room = rooms[i];
      drawNode(ctx, room, ox + room.x, oy + room.y, i === state.mapRoom);
    }
    // detail
    const room = currentRoom();
    if (room) {
      panel(ctx, 314, 96, 128, 116, p, false);
      drawText(ctx, room.name, 324, 106, p.text, 1);
      drawText(ctx, room.kind === 'checkpoint' ? 'Checkpoint' : room.kind === 'boss' ? 'Boss' : room.kind === 'hub' ? 'Shrine' : 'Room', 324, 120, p.textDim, 1);
      if (room.charm) drawText(ctx, 'Charm found', 324, 136, p.gold2, 1);
      if (room.current) drawText(ctx, 'You are here', 324, 148, p.accent, 1);
      drawText(ctx, room.visited ? 'Visited' : 'Unvisited', 324, 164, p.textFaint, 1);
    }
    drawText(ctx, 'LEFT/RIGHT STAGE · UP/DOWN ROOM', 40, 208, p.textFaint, 1);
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

  function draw(ctx, art) {
    const palette = resolvePalette(art);
    ctx.fillStyle = PANEL_DEEP;
    ctx.fillRect(0, 0, 480, 270);
    // moon ghost
    pixelCircle(ctx, 240, 140, 150, PALETTE.indigo0);
    pixelRing(ctx, 240, 140, 152, 1, PALETTE.indigo1);
    drawHeader(ctx);
    if (state.screen === 'pause') drawPause(ctx);
    else if (state.screen === 'charms') drawCharms(ctx);
    else if (state.screen === 'talismans') drawTalismans(ctx);
    else if (state.screen === 'map') drawMap(ctx);
    else if (state.screen === 'settings') drawSettings(ctx);
    else if (state.screen === 'controls') drawControls(ctx);
    drawText(ctx, 'ESC BACK', 24, 246, p.textFaint, 1);
    drawText(ctx, 'ENTER SELECT', 456, 246, p.textFaint, 1, 2);
    if (state.notice && state.screen !== 'settings' && state.screen !== 'controls') {
      drawText(ctx, state.notice, 240, 246, palette.gold2, 1, 1);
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
      id: 'kagami-' + state.screen,
      label: SCREEN_TITLES[state.screen],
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
    get playtimeLabel() {
      return playtimeLabel;
    },
    screenTitle(screen) {
      return SCREEN_TITLES[screen || state.screen];
    },
  };
}
