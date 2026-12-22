// The Threshold hub UI: the screen between runs where Embers become permanent
// Sigil ranks. Pure state + canvas drawing, no DOM and no storage: main.js owns
// the mode switch, the Input instance and saveMeta(). The data layer is hub.js
// (SIGILS, sigilCost, buySigil), which mutates only the save.js meta object.
//
//   const state = makeHubState(meta);
//   const hub = makeHub(meta);
//   // each fixed step while world.mode === 'hub':
//   const { launch, changed } = updateHub(input, state, hub);
//   if (changed) saveMeta(meta);
//   if (launch) newRun(HERO_ORDER[world.selectIndex]);
//   // each frame:
//   drawHub(vctx, state, hub, world, world.clock);

import { SW, SH } from './config.js';
import { SIGILS, sigilById, sigilCost, buySigil } from './hub.js';
import { PACTS, pactById, pactHeat } from './pacts.js';
import { pactMultiplier } from './economy.js';

const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';

export const HUB_TABS = ['SIGILS', 'CODEX', 'OPTIONS', 'PACT'];

// A purchase is two presses: the first arms the card for this many seconds,
// the second confirms. Movement and Escape disarm.
export const CONFIRM_WINDOW = 1.5;

const TOAST_TIME = 2.6;

const OPTIONS = [
  { id: 'mute', name: 'Mute audio', desc: 'Silences music and sound cues. main.js may read state.muted.' },
  { id: 'motion', name: 'Reduced motion', desc: 'Stops the pulsing and drifting decoration.' },
];

// ------------------------------------------------------------------ state

/**
 * makeHubState(meta) -> the UI-only state the hub screen needs. `meta` is the
 * save.js object (only read here, never mutated).
 */
export function makeHubState(meta) {
  return {
    tab: 0,
    focus: 0,
    armed: null,       // { id, until } while a purchase waits for confirmation
    toast: null,       // { text, tone, until }
    muted: false,
    reducedMotion: false,
    pacts: meta && Array.isArray(meta.pact) ? meta.pact.slice() : [],
    clock: 0,          // fallback clock when the input has no `clock`
    hint: !meta || !meta.runs,
  };
}

function nextClock(input, state) {
  if (input && Number.isFinite(input.clock)) {
    state.clock = input.clock;
    return input.clock;
  }
  state.clock = (state.clock || 0) + 1 / 60;
  return state.clock;
}

function say(state, text, tone, now) {
  state.toast = { text, tone, until: now + TOAST_TIME };
}

function switchTab(state, tab) {
  state.tab = ((tab % HUB_TABS.length) + HUB_TABS.length) % HUB_TABS.length;
  state.focus = 0;
  state.armed = null;
}

function moveFocus(state, dir, cols, last) {
  const f = state.focus;
  let next = f;
  if (dir === 'left') {
    if (f % cols !== 0) next = f - 1;
  } else if (dir === 'right') {
    if (f % cols !== cols - 1 && f + 1 <= last) next = f + 1;
  } else if (dir === 'up') {
    if (f - cols >= 0) next = f - cols;
  } else if (dir === 'down') {
    if (f + cols <= last) next = f + cols;
  }
  if (next === f) return false;
  state.focus = next;
  state.armed = null;
  return true;
}

function tabColumns(tab) {
  return tab === 0 ? 4 : tab === 3 ? 3 : tab === 1 ? 2 : 1;
}

function codexEntries(hub) {
  const ranks = (hub && hub.ranks) || {};
  return SIGILS.filter((s) => (ranks[s.id] || 0) > 0);
}

function tabItems(tab, state, hub) {
  if (tab === 0) return SIGILS.map((s) => ({ id: s.id, kind: 'sigil' }));
  if (tab === 1) return codexEntries(hub).map((s) => ({ id: s.id, kind: 'codex' }));
  if (tab === 2) return OPTIONS.map((o) => ({ id: o.id, kind: 'option' }));
  if (tab === 3) return PACTS.map((p) => ({ id: `pact:${p.id}`, kind: 'pact' }));
  return [];
}

// ------------------------------------------------------------------ update

/**
 * updateHub(input, state, hub) -> { launch, changed }.
 *
 * Keyboard (all through input.tap, so a held key never repeats):
 *   left/right/up/down  move the focus in the current tab's grid
 *   Tab (Shift+Tab back) switch tab
 *   J / Enter           buy (two presses) or toggle an option
 *   Esc                 cancel a pending purchase, then leave the tab
 *   R                   launch a run (launch: true)
 *
 * `changed` is true only when a purchase mutated hub.meta, i.e. when the caller
 * should saveMeta(hub.meta). UI-only changes (tab, focus, toggles) are not
 * reported that way; read them from `state`.
 */
export function updateHub(input, state, hub) {
  if (!input || !state) return { launch: false, changed: false };

  const now = nextClock(input, state);
  if (state.armed && now > state.armed.until) state.armed = null;
  if (state.toast && now > state.toast.until) state.toast = null;

  const items = tabItems(state.tab, state, hub);
  const cols = tabColumns(state.tab);
  const last = Math.max(0, items.length - 1);
  state.focus = Math.max(0, Math.min(last, state.focus));

  let changed = false;
  let launch = false;

  // ---- tabs
  const tabFwd = input.tap('tab');
  const tabNext = input.tap('tabNext');
  if (tabFwd || tabNext) {
    const back = tabFwd && input.held && input.held('dash');
    switchTab(state, state.tab + (back ? -1 : 1));
  }

  // ---- navigation
  const left = input.tap('left');
  const right = input.tap('right');
  const up = input.tap('up');
  const down = input.tap('down');
  if (left) moveFocus(state, 'left', cols, last);
  if (right) moveFocus(state, 'right', cols, last);
  if (up) moveFocus(state, 'up', cols, last);
  if (down) moveFocus(state, 'down', cols, last);

  // ---- back / cancel
  if (input.tap('pause')) {
    if (state.armed) state.armed = null;
    else if (state.tab !== 0) switchTab(state, 0);
    else state.toast = null;
  }

  // ---- confirm
  const j = input.tap('light');
  const enter = input.tap('confirm');
  if (j || enter) {
    const item = items[state.focus];
    if (state.tab === 0) {
      if (item) {
        const res = actSigil(state, hub, item.id, now);
        changed = res.changed || changed;
      }
    } else if (state.tab === 2) {
      toggleOption(state, item);
    } else if (state.tab === 3 && item) {
      togglePact(state, item.id.replace('pact:', ''), now);
    }
  }

  // ---- descend
  if (input.tap('restart')) launch = true;

  return { launch, changed };
}

function togglePact(state, id, now) {
  const p = pactById(id);
  if (!p) return;
  if (!Array.isArray(state.pacts)) state.pacts = [];
  const i = state.pacts.indexOf(id);
  if (i >= 0) {
    state.pacts.splice(i, 1);
    say(state, `${p.name.toUpperCase()} OFF`, 'info', now);
  } else {
    state.pacts.push(id);
    say(state, `${p.name.toUpperCase()} ON · HEAT +${p.heat}`, 'good', now);
  }
}

function actSigil(state, hub, id, now) {
  const sigil = sigilById(id);
  if (!sigil || !hub || !hub.meta) return { changed: false };

  const rank = (hub.ranks && hub.ranks[id]) || 0;
  const embers = hub.meta.embers || 0;

  if (rank >= sigil.maxRank) {
    state.armed = null;
    say(state, `${sigil.name.toUpperCase()} IS MAXED`, 'info', now);
    return { changed: false };
  }

  const cost = sigilCost(sigil, rank);
  if (embers < cost) {
    state.armed = null;
    say(state, `NEED ${cost - embers} MORE EMBERS`, 'bad', now);
    return { changed: false };
  }

  if (state.armed && state.armed.id === id && now <= state.armed.until) {
    const res = buySigil(hub, id);
    state.armed = null;
    if (res.ok) {
      state.hint = false;
      say(state, `${sigil.name.toUpperCase()} · RANK ${res.rank}`, 'good', now);
      return { changed: true };
    }
    say(state, res.reason === 'insufficient-embers' ? 'NOT ENOUGH EMBERS' : 'CANNOT BUY', 'bad', now);
    return { changed: false };
  }

  // First press only arms: a held or mashed key cannot spend by itself.
  state.armed = { id, until: now + CONFIRM_WINDOW };
  say(state, 'PRESS J AGAIN TO CONFIRM', 'info', now);
  return { changed: false };
}

function toggleOption(state, item) {
  if (!item) return;
  if (item.id === 'mute') state.muted = !state.muted;
  else if (item.id === 'motion') state.reducedMotion = !state.reducedMotion;
}

// ------------------------------------------------------------------ drawing

function text(ctx, str, x, y, size, color, align = 'left', weight = '700') {
  ctx.font = `${weight} ${size}px ${MONO}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, size * 0.16);
  ctx.strokeStyle = 'rgba(4,6,10,0.85)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function measure(ctx, str, size, weight = '700') {
  ctx.font = `${weight} ${size}px ${MONO}`;
  return ctx.measureText(str).width;
}

function wrap(ctx, str, maxW, size, weight = '500') {
  ctx.font = `${weight} ${size}px ${MONO}`;
  const words = String(str).split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function rr(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.lineTo(x + w - k, y);
  ctx.arcTo(x + w, y, x + w, y + k, k);
  ctx.lineTo(x + w, y + h - k);
  ctx.arcTo(x + w, y + h, x + w - k, y + h, k);
  ctx.lineTo(x + k, y + h);
  ctx.arcTo(x, y + h, x, y + h - k, k);
  ctx.lineTo(x, y + k);
  ctx.arcTo(x, y, x + k, y, k);
  ctx.closePath();
}

function diamond(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.7, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.7, y);
  ctx.closePath();
}

function emberIcon(ctx, x, y, r, color) {
  ctx.save();
  ctx.fillStyle = color;
  diamond(ctx, x, y, r);
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#fff4d8';
  diamond(ctx, x, y, r * 0.45);
  ctx.fill();
  ctx.restore();
}

function pip(ctx, x, y, r, filled, color) {
  diamond(ctx, x, y, r);
  if (filled) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(140,152,184,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function sigilGlyph(ctx, x, y, r, i, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;

  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();

  ctx.globalAlpha = 0.12;
  ctx.beginPath(); ctx.arc(0, 0, r - 6, 0, Math.PI * 2); ctx.fill();

  ctx.globalAlpha = 0.9;
  const q = r * 0.5;
  const k = i % 4;
  if (k === 0) {
    ctx.beginPath();
    ctx.moveTo(0, -q); ctx.lineTo(q, 0); ctx.lineTo(0, q); ctx.lineTo(-q, 0);
    ctx.closePath(); ctx.stroke();
  } else if (k === 1) {
    ctx.beginPath();
    ctx.moveTo(0, -q); ctx.lineTo(q * 0.9, q * 0.7); ctx.lineTo(-q * 0.9, q * 0.7);
    ctx.closePath(); ctx.stroke();
  } else if (k === 2) {
    ctx.beginPath(); ctx.rect(-q * 0.8, -q * 0.8, q * 1.6, q * 1.6); ctx.stroke();
  } else {
    ctx.beginPath();
    for (let n = 0; n < 6; n++) {
      const a = -Math.PI / 2 + (n * Math.PI) / 3;
      const px = Math.cos(a) * q;
      const py = Math.sin(a) * q;
      if (n) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.stroke();
  }

  for (let n = 0; n < 4; n++) {
    const a = (n * Math.PI) / 2 + i * 0.4;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5), 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBackdrop(ctx, state, t) {
  const g = ctx.createLinearGradient(0, 0, 0, SH);
  g.addColorStop(0, 'rgba(10,8,18,0.92)');
  g.addColorStop(0.55, 'rgba(5,7,13,0.9)');
  g.addColorStop(1, 'rgba(3,4,8,0.94)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SW, SH);

  const glow = ctx.createRadialGradient(SW / 2, 430, 80, SW / 2, 430, 720);
  glow.addColorStop(0, 'rgba(120,70,180,0.16)');
  glow.addColorStop(0.55, 'rgba(70,40,110,0.06)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SW, SH);

  const drift = state && state.reducedMotion ? 0 : t;
  for (let i = 0; i < 44; i++) {
    const seed = i * 0.61803398875;
    const x = (seed * SW + Math.sin(drift * 0.2 + i) * 26 + SW) % SW;
    const y = SH - ((i * 97 + drift * (10 + (i % 5) * 6)) % (SH + 120));
    const s = 1 + (i % 3);
    ctx.globalAlpha = 0.08 + (i % 4) * 0.035;
    ctx.fillStyle = i % 3 ? '#ff9a5c' : '#c89aff';
    ctx.fillRect(x, y, s, s);
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(255,207,109,0.05)';
  ctx.lineWidth = 2;
  for (const r of [260, 340, 430]) {
    ctx.beginPath(); ctx.arc(SW / 2, 470, r, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawHeader(ctx, state, meta, t) {
  text(ctx, 'PRIMAL RIFT', 80, 80, 42, '#f0e6cc');
  text(ctx, 'THE THRESHOLD', 82, 118, 12, '#8c98b8', 'left', '600');

  const ex = SW - 80;
  const embers = meta.embers || 0;
  text(ctx, 'EMBERS', ex, 56, 11, '#b9a06a', 'right', '600');
  const w = measure(ctx, String(embers), 40);
  emberIcon(ctx, ex - w - 26, 88, 11, '#ffcf6d');
  text(ctx, String(embers), ex, 88, 40, '#ffcf6d', 'right');
  text(ctx, `BEST DEPTH ${meta.bestDepth || 1}  ·  RUNS ${meta.runs || 0}`, ex, 122, 10, '#6c7893', 'right', '500');

  if (state.hint) {
    text(ctx, 'FIRST DESCENT · BUY A SIGIL, THEN PRESS R TO BEGIN', SW / 2, 152, 12, '#8c98b8', 'center', '500');
  }
}

function drawTabs(ctx, state, t) {
  const y = 188;
  const gap = 54;
  const widths = HUB_TABS.map((label) => measure(ctx, label, 18, '700'));
  const total = widths.reduce((a, b) => a + b, 0) + gap * (HUB_TABS.length - 1);
  let x = (SW - total) / 2;

  for (let i = 0; i < HUB_TABS.length; i++) {
    const on = i === state.tab;
    const w = widths[i];
    text(ctx, HUB_TABS[i], x + w / 2, y, 18, on ? '#f0e6cc' : '#5f6b88', 'center');
    if (on) {
      ctx.fillStyle = '#ffcf6d';
      ctx.fillRect(x, y + 20, w, 3);
      ctx.globalAlpha = 0.5;
      ctx.fillRect(x - 12, y + 21, w + 24, 1);
      ctx.globalAlpha = 1;
    }
    x += w + gap;
  }

  ctx.strokeStyle = 'rgba(120,132,168,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(112, 222);
  ctx.lineTo(SW - 112, 222);
  ctx.stroke();
}

const CARD_W = 400;
const CARD_H = 276;
const GAP_X = 32;
const GAP_Y = 30;
const GRID_X = (SW - (CARD_W * 4 + GAP_X * 3)) / 2;
const GRID_Y = 260;

function drawSigils(ctx, state, hub, meta, t) {
  const ranks = hub.ranks || {};
  const embers = meta.embers || 0;
  const focus = Math.min(state.focus, SIGILS.length - 1);
  const now = Number.isFinite(state.clock) ? state.clock : 0;

  SIGILS.forEach((sigil, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = GRID_X + col * (CARD_W + GAP_X);
    const y = GRID_Y + row * (CARD_H + GAP_Y);
    const rank = ranks[sigil.id] || 0;
    const maxed = rank >= sigil.maxRank;
    const cost = maxed ? 0 : sigilCost(sigil, rank);
    const afford = !maxed && embers >= cost;
    const focused = i === focus;
    const armed = !!(state.armed && state.armed.id === sigil.id);
    const accent = maxed ? '#b9a06a' : afford ? '#ffcf6d' : '#6c7893';
    const pulse = state.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * 8);

    // plate
    ctx.fillStyle = armed
      ? 'rgba(40,24,30,0.96)'
      : focused ? 'rgba(24,28,42,0.96)' : 'rgba(12,16,26,0.9)';
    rr(ctx, x, y, CARD_W, CARD_H, 10);
    ctx.fill();

    if (afford) {
      ctx.save();
      rr(ctx, x, y, CARD_W, CARD_H, 10);
      ctx.clip();
      const strip = ctx.createLinearGradient(x, y, x, y + 120);
      strip.addColorStop(0, 'rgba(255,207,109,0.14)');
      strip.addColorStop(1, 'rgba(255,207,109,0)');
      ctx.fillStyle = strip;
      ctx.fillRect(x, y, CARD_W, 120);
      ctx.restore();
    }

    // border
    ctx.strokeStyle = armed
      ? `rgba(255,120,90,${0.45 + pulse * 0.55})`
      : focused ? '#ffcf6d' : maxed ? 'rgba(185,160,106,0.5)' : 'rgba(60,72,102,0.8)';
    ctx.lineWidth = focused || armed ? 3 : 1;
    rr(ctx, x + 0.5, y + 0.5, CARD_W - 1, CARD_H - 1, 10);
    ctx.stroke();

    // emblem
    sigilGlyph(ctx, x + CARD_W / 2, y + 52, 24, i, accent);

    text(ctx, sigil.name.toUpperCase(), x + CARD_W / 2, y + 102, 21, maxed ? '#d8c8a0' : '#e8eefc', 'center');
    text(ctx, `RANK ${rank} / ${sigil.maxRank}`, x + CARD_W / 2, y + 126, 10, '#6c7893', 'center', '500');

    let ly = y + 152;
    for (const line of wrap(ctx, sigil.desc, CARD_W - 64, 13)) {
      text(ctx, line, x + CARD_W / 2, ly, 13, '#9aa8c8', 'center', '500');
      ly += 20;
    }

    // rank pips
    const pipR = 6;
    const pipGap = 18;
    const pipW = (sigil.maxRank - 1) * pipGap;
    for (let n = 0; n < sigil.maxRank; n++) {
      pip(ctx, x + CARD_W / 2 - pipW / 2 + n * pipGap, y + 206, pipR, n < rank, maxed ? '#ffcf6d' : '#e8c27a');
    }

    // cost / status
    if (maxed) {
      text(ctx, 'MAX RANK', x + CARD_W / 2, y + 234, 16, '#b9a06a', 'center');
      text(ctx, 'FULLY BOUND', x + CARD_W / 2, y + 256, 10, '#6c7893', 'center', '500');
    } else {
      const cw = measure(ctx, `NEXT ${cost}`, 16);
      emberIcon(ctx, x + CARD_W / 2 - cw / 2 - 12, y + 234, 7, afford ? '#ffcf6d' : '#5a3a44');
      text(ctx, `NEXT ${cost}`, x + CARD_W / 2 + 6, y + 234, 16, afford ? '#ffcf6d' : '#7a4a55', 'center');
      if (armed) {
        text(ctx, 'PRESS J AGAIN', x + CARD_W / 2, y + 256, 10, '#ff8a5c', 'center');
      } else if (afford) {
        text(ctx, 'READY TO BIND', x + CARD_W / 2, y + 256, 10, '#8c98b8', 'center', '500');
      } else {
        text(ctx, `NEED ${cost - embers}`, x + CARD_W / 2, y + 256, 10, '#ff7a8a', 'center', '500');
      }
    }

    if (armed) {
      const k = Math.max(0, Math.min(1, (state.armed.until - now) / CONFIRM_WINDOW));
      ctx.fillStyle = 'rgba(255,120,90,0.22)';
      ctx.fillRect(x + 10, y + CARD_H - 6, CARD_W - 20, 3);
      ctx.fillStyle = '#ff8a5c';
      ctx.fillRect(x + 10, y + CARD_H - 6, (CARD_W - 20) * k, 3);
    }
  });
}

function drawCodex(ctx, state, hub, meta, t) {
  const entries = codexEntries(hub);
  const ranks = hub.ranks || {};

  // summary strip
  const totalRanks = SIGILS.reduce((n, s) => n + (ranks[s.id] || 0), 0);
  const stats = [
    ['RUNS', String(meta.runs || 0)],
    ['BEST DEPTH', String(meta.bestDepth || 1)],
    ['SIGIL RANKS', String(totalRanks)],
  ];
  const sw = 320;
  const sx = (SW - (stats.length * sw + (stats.length - 1) * 24)) / 2;
  stats.forEach(([label, value], i) => {
    const x = sx + i * (sw + 24);
    ctx.fillStyle = 'rgba(12,16,26,0.82)';
    rr(ctx, x, 244, sw, 76, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,72,102,0.7)';
    ctx.lineWidth = 1;
    rr(ctx, x + 0.5, 244.5, sw - 1, 75, 8);
    ctx.stroke();
    text(ctx, label, x + 24, 266, 10, '#6c7893', 'left', '600');
    text(ctx, value, x + 24, 296, 26, '#e8eefc', 'left');
  });

  if (!entries.length) {
    drawEmpty(ctx, 'NO SIGILS BOUND', 'EARN EMBERS IN THE RIFT, THEN BUY SIGILS AT THE ALTAR.');
    return;
  }

  const focus = Math.min(state.focus, entries.length - 1);
  const colW = (SW - 224 - GAP_X) / 2;
  const rowH = 92;
  entries.forEach((sigil, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 112 + col * (colW + GAP_X);
    const y = 344 + row * (rowH + 18);
    const rank = ranks[sigil.id] || 0;
    const focused = i === focus;

    ctx.fillStyle = focused ? 'rgba(24,28,42,0.96)' : 'rgba(12,16,26,0.86)';
    rr(ctx, x, y, colW, rowH, 8);
    ctx.fill();
    ctx.strokeStyle = focused ? '#ffcf6d' : 'rgba(60,72,102,0.7)';
    ctx.lineWidth = focused ? 2 : 1;
    rr(ctx, x + 0.5, y + 0.5, colW - 1, rowH - 1, 8);
    ctx.stroke();

    sigilGlyph(ctx, x + 44, y + rowH / 2, 18, i, focused ? '#ffcf6d' : '#8c98b8');
    text(ctx, sigil.name.toUpperCase(), x + 84, y + 34, 17, '#e8eefc');
    text(ctx, sigil.desc, x + 84, y + 62, 12, '#9aa8c8', 'left', '500');
    text(ctx, `RANK ${rank} / ${sigil.maxRank}`, x + colW - 24, y + 34, 12, '#ffcf6d', 'right');

    for (let n = 0; n < sigil.maxRank; n++) {
      pip(ctx, x + colW - 24 - (sigil.maxRank - 1 - n) * 16, y + 64, 5, n < rank, '#e8c27a');
    }
  });
}

function drawOptions(ctx, state, t) {
  if (!OPTIONS.length) {
    drawEmpty(ctx, 'NO OPTIONS', 'NOTHING TO CONFIGURE YET.');
    return;
  }

  const w = 896;
  const x = (SW - w) / 2;
  const h = 92;
  const focus = Math.min(state.focus, OPTIONS.length - 1);

  OPTIONS.forEach((opt, i) => {
    const y = 286 + i * 112;
    const on = opt.id === 'mute' ? state.muted : state.reducedMotion;
    const focused = i === focus;

    ctx.fillStyle = focused ? 'rgba(24,28,42,0.96)' : 'rgba(12,16,26,0.86)';
    rr(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = focused ? '#ffcf6d' : 'rgba(60,72,102,0.7)';
    ctx.lineWidth = focused ? 2 : 1;
    rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 8);
    ctx.stroke();

    text(ctx, opt.name.toUpperCase(), x + 32, y + 34, 19, '#e8eefc');
    text(ctx, opt.desc, x + 32, y + 64, 12, '#9aa8c8', 'left', '500');

    const pw = 96;
    const px = x + w - pw - 32;
    const py = y + (h - 36) / 2;
    ctx.fillStyle = on ? 'rgba(255,207,109,0.18)' : 'rgba(60,72,102,0.28)';
    rr(ctx, px, py, pw, 36, 18);
    ctx.fill();
    ctx.strokeStyle = on ? '#ffcf6d' : 'rgba(120,132,168,0.5)';
    ctx.lineWidth = 1.5;
    rr(ctx, px + 0.5, py + 0.5, pw - 1, 35, 18);
    ctx.stroke();
    text(ctx, on ? 'ON' : 'OFF', px + pw / 2, py + 19, 13, on ? '#ffcf6d' : '#8c98b8', 'center');
  });

  // controls reference
  const cy = 540;
  ctx.fillStyle = 'rgba(12,16,26,0.82)';
  rr(ctx, x, cy, w, 330, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,72,102,0.7)';
  ctx.lineWidth = 1;
  rr(ctx, x + 0.5, cy + 0.5, w - 1, 329, 8);
  ctx.stroke();

  text(ctx, 'CONTROLS', x + 32, cy + 36, 14, '#ffcf6d', 'left', '600');
  const rows = [
    ['← → ↑ ↓', 'move the altar cursor'],
    ['TAB', 'switch tab (SHIFT+TAB back)'],
    ['J / ENTER', 'buy · confirm · toggle'],
    ['ESC', 'cancel a purchase · leave tab'],
    ['R', 'descend into the Rift'],
    ['M', 'mute (inside a run)'],
  ];
  rows.forEach(([key, label], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const rx = x + 32 + col * (w / 2 - 16);
    const ry = cy + 84 + row * 54;
    text(ctx, key, rx, ry, 14, '#e8eefc', 'left', '600');
    text(ctx, label, rx + 132, ry, 13, '#9aa8c8', 'left', '500');
  });
}

function drawIntro(ctx, state, meta, t) {
  const pulse = 0.65 + Math.sin(t * 2.2) * 0.35;
  text(ctx, 'PRIMAL RIFT', SW / 2, 280, 72, '#f0e6cc', 'center');
  text(ctx, 'THE THRESHOLD', SW / 2, 340, 15, '#8c98b8', 'center', '600');

  ctx.globalAlpha = 0.55 + pulse * 0.45;
  text(ctx, 'PRESS R TO DESCEND', SW / 2, 520, 28, '#ffcf6d', 'center');
  ctx.globalAlpha = 1;

  text(ctx, 'WASD MOVE   ·   J ATTACK   ·   K CAST   ·   SPACE DASH', SW / 2, 640, 12, '#9aa8c8', 'center', '500');
  text(ctx, 'E SPECIAL   ·   Q ULTIMATE   ·   ESC PAUSE', SW / 2, 668, 12, '#9aa8c8', 'center', '500');
  text(ctx, 'AFTER YOUR FIRST DESCENT, EMBERS BUY PERMANENT SIGILS HERE', SW / 2, 730, 12, '#6c7893', 'center', '500');
  text(ctx, 'TAB SWITCHES TABS   ·   J CONFIRM   ·   ESC BACK', SW / 2, 762, 11, '#5a6888', 'center', '500');
}

function drawPact(ctx, state, t) {  const ids = state.pacts || [];
  const heat = pactHeat(ids);
  const mult = pactMultiplier(heat);

  text(ctx, `HEAT ${heat}`, 96, 300, 24, '#ffcf6d', 'left');
  text(ctx, `EMBER REWARD ×${mult.toFixed(2)}`, SW - 96, 300, 14, '#e8c48c', 'right');
  ctx.fillStyle = 'rgba(60,72,102,0.5)';
  ctx.fillRect(96, 316, SW - 192, 3);
  ctx.fillStyle = '#ff9a5c';
  ctx.fillRect(96, 316, (SW - 192) * Math.min(1, heat / 12), 3);

  const cw = 420, ch = 120, gap = 28, cols = 3;
  const x0 = (SW - (cols * cw + (cols - 1) * gap)) / 2;
  PACTS.forEach((p, i) => {
    const x = x0 + (i % cols) * (cw + gap);
    const y = 348 + Math.floor(i / cols) * (ch + 24);
    const on = ids.includes(p.id);
    const focused = i === state.focus;

    ctx.fillStyle = on ? 'rgba(40,28,20,0.95)' : 'rgba(12,16,26,0.86)';
    rr(ctx, x, y, cw, ch, 8);
    ctx.fill();
    ctx.strokeStyle = focused ? '#ffcf6d' : on ? 'rgba(255,160,90,0.6)' : 'rgba(60,72,102,0.7)';
    ctx.lineWidth = focused ? 2 : 1;
    rr(ctx, x + 0.5, y + 0.5, cw - 1, ch - 1, 8);
    ctx.stroke();

    text(ctx, p.name.toUpperCase(), x + 24, y + 34, 18, on ? '#ffcf6d' : '#e8eefc');
    text(ctx, p.desc, x + 24, y + 62, 12, '#9aa8c8', 'left', '500');
    text(ctx, `+${p.heat} HEAT`, x + cw - 24, y + 34, 11, on ? '#ff9a5c' : '#6c7893', 'right');

    ctx.fillStyle = on ? 'rgba(255,207,109,0.18)' : 'rgba(60,72,102,0.28)';
    rr(ctx, x + cw - 104, y + ch - 42, 80, 26, 13);
    ctx.fill();
    ctx.strokeStyle = on ? '#ffcf6d' : 'rgba(120,132,168,0.5)';
    ctx.lineWidth = 1.5;
    rr(ctx, x + cw - 103.5, y + ch - 41.5, 79, 25, 13);
    ctx.stroke();
    text(ctx, on ? 'ON' : 'OFF', x + cw - 64, y + ch - 28, 11, on ? '#ffcf6d' : '#8c98b8', 'center');
  });

  text(ctx, 'PACT HEAT RAISES EMBER PAYOUTS · J TOGGLES · R DESCENDS', SW / 2, 792, 11, '#6c7893', 'center', '500');
}

function drawEmpty(ctx, title, sub) {  const w = 900;
  const h = 220;
  const x = (SW - w) / 2;
  const y = 420;

  ctx.fillStyle = 'rgba(10,14,24,0.8)';
  rr(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,104,136,0.4)';
  ctx.lineWidth = 1;
  rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 12);
  ctx.stroke();

  sigilGlyph(ctx, SW / 2, y + 66, 22, 3, '#5f6b88');
  text(ctx, title, SW / 2, y + 128, 22, '#8c98b8', 'center');
  text(ctx, sub, SW / 2, y + 162, 12, '#5f6b88', 'center', '500');
}

function drawToast(ctx, state) {
  const toast = state.toast;
  if (!toast) return;
  const now = Number.isFinite(state.clock) ? state.clock : 0;
  const left = Math.max(0, toast.until - now);
  const alpha = Math.min(1, left / 0.35);
  if (alpha <= 0) return;

  const w = measure(ctx, toast.text, 15, '600') + 64;
  const x = (SW - w) / 2;
  const y = 902;
  const h = 38;
  const tone = toast.tone === 'good' ? '#ffcf6d' : toast.tone === 'bad' ? '#ff7a8a' : '#9fb0d8';

  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(8,10,18,0.92)';
  rr(ctx, x, y, w, h, 19);
  ctx.fill();
  ctx.strokeStyle = tone;
  ctx.globalAlpha = alpha * 0.6;
  ctx.lineWidth = 1.5;
  rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 19);
  ctx.stroke();
  ctx.globalAlpha = alpha;
  text(ctx, toast.text, SW / 2, y + h / 2 + 1, 15, tone, 'center', '600');
  ctx.globalAlpha = 1;
}

function drawFooter(ctx, state, t) {
  const pulse = state.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.2);
  const w = 460;
  const h = 54;
  const x = (SW - w) / 2;
  const y = 946;

  ctx.fillStyle = 'rgba(20,14,10,0.85)';
  rr(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,207,109,${0.35 + pulse * 0.4})`;
  ctx.lineWidth = 2;
  rr(ctx, x + 1, y + 1, w - 2, h - 2, 8);
  ctx.stroke();

  emberIcon(ctx, x + 42, y + h / 2, 8, '#ffcf6d');
  text(ctx, 'PRESS R TO DESCEND', SW / 2 + 8, y + h / 2 + 1, 20, '#ffcf6d', 'center');
  emberIcon(ctx, x + w - 42, y + h / 2, 8, '#ffcf6d');

  text(
    ctx,
    state.armed
      ? 'J / ENTER CONFIRM   ·   ESC CANCEL'
      : '← → ↑ ↓ NAVIGATE   ·   TAB TABS   ·   J / ENTER CONFIRM   ·   ESC BACK',
    SW / 2, 1032, 11, '#6c7893', 'center', '500',
  );
}

/**
 * drawHub(ctx, state, hub, world, time) draws the whole 1920×1080 Threshold
 * screen over whatever is beneath it. `world` is only a fallback source for
 * meta/time; `time` is seconds and drives the idle animation.
 */
export function drawHub(ctx, state, hub, world, time) {
  if (!ctx || !state) return;
  const t = Number.isFinite(time) ? time : (world && world.time) || 0;
  const meta = (hub && hub.meta) || (world && world.meta) || { embers: 0, bestDepth: 1, runs: 0, unlocked: [] };
  const safeHub = { meta, ranks: {}, others: [], ...(hub || {}) };
  if (!safeHub.meta) safeHub.meta = meta;
  if (!safeHub.ranks) safeHub.ranks = {};

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawBackdrop(ctx, state, t);

  // First visit: a title screen, not a wall of Sigils.
  if (!meta.runs && !meta.embers) {
    drawIntro(ctx, state, meta, t);
    drawToast(ctx, state);
    ctx.restore();
    return;
  }

  drawHeader(ctx, state, meta, t);
  drawTabs(ctx, state, t);
  if (state.tab === 3) drawPact(ctx, state, t);
  else if (state.tab === 1) drawCodex(ctx, state, safeHub, meta, t);
  else if (state.tab === 2) drawOptions(ctx, state, t);
  else drawSigils(ctx, state, safeHub, meta, t);
  drawToast(ctx, state);
  drawFooter(ctx, state, t);
  ctx.restore();
}
