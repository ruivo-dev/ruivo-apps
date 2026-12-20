// Evolution choice overlay: the tier-2 / tier-3 branch pick.
//
// Self-contained so main.js can open it exactly like the boon screen:
//   world.evoChoice = { options: optionsFor(heroId, tier, evoIds), index: 0 };
//   // update: const r = updateEvolutionChoice(input, world.evoChoice);
//   //         world.evoChoice.index = r.index;
//   //         if (r.picked) { applyEvolution(player, r.options.id); ... }
//   // draw:   if (world.evoChoice) drawEvolutionChoice(ctx, world.evoChoice.options,
//   //                                                   world, world.clock);
//
// It imports nothing but the canvas constants; no game state is mutated here.

import { SW, SH } from './config.js';

const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';

const TIER_COLOR = { 2: '#ffcf6d', 3: '#d78aff' };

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

function wrap(ctx, str, maxW, size) {
  ctx.font = `600 ${size}px ${MONO}`;
  const words = String(str || '').split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// Draw the choice screen. `options` is the array from optionsFor(); `world` is
// read for the highlighted index (world.evoIndex, default 0) and `time` drives
// the selected card's pulse. Pure drawing: no state changes.
export function drawEvolutionChoice(ctx, options, world, time = 0) {
  const opts = Array.isArray(options) ? options : [];
  const index = Math.max(0, Math.min(opts.length - 1,
    (world && Number.isInteger(world.evoIndex)) ? world.evoIndex : 0));

  ctx.save();
  ctx.fillStyle = 'rgba(4,6,10,0.78)';
  ctx.fillRect(0, 0, SW, SH);

  const tier = opts.length ? (opts[0].tier || 2) : 2;
  const accent = TIER_COLOR[tier] || TIER_COLOR[2];

  text(ctx, 'WEAPON EVOLUTION', SW / 2, 190, 34, '#f0e6cc', 'center');
  text(ctx, `TIER ${tier}  ·  COMMIT TO A BRANCH`, SW / 2, 230, 12, '#8c98b8', 'center');
  text(ctx, '← →  CHOOSE       1 · 2  PICK       ENTER  CONFIRM',
    SW / 2, 262, 12, '#6c7893', 'center', '500');

  const n = Math.max(1, opts.length);
  const cw = 340, ch = 360, gap = 44;
  const total = n * cw + (n - 1) * gap;
  const x0 = (SW - total) / 2;
  const y = 320;
  const pulse = 0.5 + 0.5 * Math.sin(time * 4);

  for (let i = 0; i < opts.length; i++) {
    const o = opts[i];
    const x = x0 + i * (cw + gap);
    const selected = i === index;
    const rc = TIER_COLOR[o.tier] || accent;

    ctx.fillStyle = selected ? 'rgba(22,28,44,0.98)' : 'rgba(12,16,26,0.94)';
    ctx.fillRect(x, y, cw, ch);

    ctx.strokeStyle = rc;
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.globalAlpha = selected ? 0.75 + 0.25 * pulse : 0.55;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    ctx.globalAlpha = 1;

    ctx.fillStyle = rc;
    ctx.globalAlpha = selected ? 0.20 : 0.10;
    ctx.fillRect(x, y, cw, 8);
    ctx.globalAlpha = 1;

    text(ctx, String(i + 1), x + cw / 2, y + 48, 32, rc, 'center');
    text(ctx, (o.name || '').toUpperCase(), x + cw / 2, y + 104, 20, '#f0e6cc', 'center');
    text(ctx, `TIER ${o.tier || tier}  ·  ${(o.tag || 'weapon').toUpperCase()}`,
      x + cw / 2, y + 136, 10, rc, 'center');

    let ly = y + 190;
    for (const line of wrap(ctx, o.desc, cw - 64, 14)) {
      text(ctx, line, x + cw / 2, ly, 14, '#b8c2dc', 'center', '500');
      ly += 24;
    }

    if (selected) text(ctx, '▶', x + 24, y + ch - 30, 16, rc, 'left');
  }

  ctx.restore();
}

// Keyboard handling for one frame. `input` is the game's Input instance and
// `state` is { options, index }. Returns { picked, index }:
//   * picked is true on 1/2/3, Enter or the light-attack key,
//   * index is the new highlight after ←/→.
// It never mutates `state`; the caller stores r.index back.
export function updateEvolutionChoice(input, state) {
  const options = (state && Array.isArray(state.options)) ? state.options : [];
  const n = options.length;
  let index = n ? Math.max(0, Math.min(n - 1, state.index | 0)) : 0;
  let picked = false;

  const tap = (a) => !!(input && typeof input.tap === 'function' && input.tap(a));

  if (n > 1 && tap('left')) index = (index + n - 1) % n;
  if (n > 1 && tap('right')) index = (index + 1) % n;

  if (tap('b1')) { index = 0; picked = n > 0; }
  else if (tap('b2')) { if (n > 1) index = 1; picked = n > 0; }
  else if (tap('b3')) { if (n > 2) index = 2; picked = n > 0; }
  else if (tap('confirm') || tap('light')) picked = n > 0;

  return { picked, index };
}
