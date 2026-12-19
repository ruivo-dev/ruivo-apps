// Door offers: the between-chamber choice.
//
// This module is pure state plus an optional HUD helper. The orchestrator owns
// the flow (see docs/primal-rift/doors.md):
//
//   world.doorState = makeDoorState(world.runPlan, world.depth + 1, world.rng);
//   ...input: moveDoor(state, -1|1) / confirmDoor(state)...
//   const { type, next } = confirmDoor(state);
//   world.depth = next.depth;
//   world.chamber = new Chamber(next.depth, makeRng(...), type);
//
// makeDoorState(plan, depth, rng) builds the offer for *entering* `depth`
// (normally the depth after the one just cleared). Every state carries exactly
// two door cards; duplicate types (two fights, two boss-gate framings) still
// have distinct titles so the two options always read differently.
//
// Determinism: the only randomness is the rng passed in. No Math.random.

import { SW, SH } from './config.js';
import { makeRng } from './rng.js';
import { planAt } from './rooms.js';
import { bossById } from './bosses.js';

const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';

// Copy shown on a door card. `color` is the card accent.
export const ROOM_DOOR_META = {
  fight: { title: 'CHAMBER', subtitle: 'Waves of foes', reward: 'Boon pick · +5 Embers', risk: 'Moderate', color: '#9aa8c8' },
  elite: { title: 'ELITE CHAMBER', subtitle: 'A stronger wave', reward: 'Rare+ boon · +8 Embers', risk: 'High', color: '#ff9a5e' },
  rest: { title: 'SANCTUM', subtitle: 'A moment of calm', reward: 'Heal · reroll · +8 HP', risk: 'None', color: '#6fe8c0' },
  shop: { title: 'MERCHANT RIFT', subtitle: 'Spend your Embers', reward: 'Boons for sale', risk: 'None', color: '#ffcf6d' },
  boss: { title: 'BOSS GATE', subtitle: 'The way down', reward: 'Epic boon · evolution', risk: 'Lethal', color: '#e0c8ff' },
};

function doorFor(type, i, entry, sameType) {
  const meta = ROOM_DOOR_META[type] || ROOM_DOOR_META.fight;
  let title = meta.title;
  if (type === 'boss') {
    const boss = entry.boss ? bossById(entry.boss) : null;
    title = i === 0 && boss ? boss.name : 'THE GATE';
  } else if (sameType > 1 && i > 0) {
    title = `INNER ${meta.title}`;
  }
  return {
    index: i,
    key: String(i + 1),
    type,
    title,
    subtitle: type === 'boss' && entry.stratumName ? entry.stratumName : meta.subtitle,
    reward: meta.reward,
    risk: meta.risk,
    color: meta.color,
    gate: type === 'boss' || entry.archetype === 'fight',
  };
}

/**
 * Build a door offer.
 * @param {Array} plan run plan from rooms.js makeRunPlan()
 * @param {number} depth the depth the doors lead into
 * @param {object} rng seeded makeRng() instance
 */
export function makeDoorState(plan, depth, rng) {
  const d = Math.max(1, Math.floor(depth) || 1);
  const r = rng && typeof rng.chance === 'function'
    ? rng
    : makeRng((0x9e3779b9 ^ (d * 2654435761)) >>> 0);
  const entry = planAt(plan, d);

  // A plan entry seeds the doors. Sparse or hand-authored plans are padded so
  // the UI always has two cards.
  const seeds = entry.doors && entry.doors.length ? entry.doors.slice() : [{ type: 'fight' }];
  while (seeds.length < 2) seeds.push({ ...seeds[0] });

  const picked = seeds.slice(0, 2);
  const doors = picked.map((seed, i) => doorFor(
    seed.type, i, { ...entry, doors: picked },
    picked.filter((s) => s.type === seed.type).length,
  ));

  return {
    depth: d,
    stratum: entry.stratum,
    stratumName: entry.stratumName,
    theme: entry.theme,
    boss: entry.boss,
    archetype: entry.archetype,
    doors,
    index: 0,
    confirmed: false,
    // Deterministic visual phase so identical offers do not look frozen.
    tilt: typeof r.int === 'function' ? (r.int(0, 999) / 999) * 0.6 : 0,
  };
}

/** The two door cards. */
export function doorOptions(state) {
  return state && state.doors ? state.doors : [];
}

/** Move the selection left (-1) or right (+1), wrapping. Returns the index. */
export function moveDoor(state, dir) {
  const doors = doorOptions(state);
  if (!doors.length) return 0;
  const n = doors.length;
  state.index = (((state.index + (dir < 0 ? -1 : 1)) % n) + n) % n;
  return state.index;
}

/**
 * Confirm the selected door.
 * @returns {{type: string|null, next: object|null}} `next` is the resolved
 *   chamber descriptor (`depth`, `roomType`, `theme`, `boss`, ...).
 */
export function confirmDoor(state) {
  const doors = doorOptions(state);
  if (!doors.length) return { type: null, next: null };
  const door = doors[state.index] || doors[0];
  state.confirmed = true;
  return {
    type: door.type,
    next: {
      depth: state.depth,
      roomType: door.type,
      stratum: state.stratum,
      stratumName: state.stratumName,
      theme: state.theme,
      boss: door.type === 'boss' ? state.boss : null,
    },
  };
}

// ------------------------------------------------------------------ HUD helper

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

function wrap(ctx, str, maxW, size, weight = '600') {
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

/**
 * Optional HUD overlay for a door offer, drawn at full 1920x1080 resolution
 * like hud.js. The orchestrator can call it from drawHUD while
 * `world.doorState` is set, or replace it with its own presentation.
 */
export function drawDoorChoices(ctx, state, world, time = 0) {
  if (!state || !state.doors) return;
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = 'rgba(4,6,10,0.78)';
  ctx.fillRect(0, 0, SW, SH);

  text(ctx, 'CHOOSE YOUR PATH', SW / 2, 140, 34, '#f0e6cc', 'center');
  text(ctx, '← →  MOVE   ·   J  CONFIRM   ·   1 / 2  PICK', SW / 2, 182, 13, '#8c98b8', 'center');

  const doors = state.doors;
  const n = doors.length;
  const cw = 420, ch = 460, gap = 64;
  const total = n * cw + (n - 1) * gap;
  const x0 = (SW - total) / 2;
  const y = 260;
  const purse = world && typeof world.embersEarned === 'number' ? world.embersEarned : 0;

  doors.forEach((door, i) => {
    const on = i === state.index;
    const x = x0 + i * (cw + gap);
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + i + (state.tilt || 0));

    ctx.fillStyle = on ? 'rgba(22,28,44,0.97)' : 'rgba(12,16,26,0.9)';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = on ? door.color : '#2a3346';
    ctx.lineWidth = on ? 3 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    if (on) {
      ctx.globalAlpha = 0.08 + pulse * 0.05;
      ctx.fillStyle = door.color;
      ctx.fillRect(x, y, cw, ch);
      ctx.globalAlpha = 1;
    }

    // key badge
    ctx.fillStyle = on ? door.color : '#2a3346';
    ctx.fillRect(x + 24, y + 24, 46, 46);
    text(ctx, door.key, x + 47, y + 48, 24, on ? '#0a0d14' : '#8c98b8', 'center');

    text(ctx, door.title, x + cw / 2, y + 130, 26, on ? '#fff' : '#c8d0e0', 'center');
    text(ctx, door.subtitle.toUpperCase(), x + cw / 2, y + 164, 11, door.color, 'center');

    let ly = y + 220;
    text(ctx, 'REWARD', x + 40, ly, 10, '#6c7893');
    ly += 26;
    for (const line of wrap(ctx, door.reward, cw - 80, 14)) {
      text(ctx, line, x + 40, ly, 14, '#b8c2dc', 'left', '500');
      ly += 22;
    }

    ly += 20;
    text(ctx, 'RISK', x + 40, ly, 10, '#6c7893');
    ly += 26;
    text(ctx, door.risk, x + 40, ly, 14, door.risk === 'Lethal' ? '#ff8a8a' : '#b8c2dc', 'left', '500');

    if (door.type === 'shop' && purse < 30) {
      text(ctx, `THIN PURSE · ${purse}`, x + cw / 2, y + ch - 30, 10, '#c88a4a', 'center');
    }
  });

  ctx.restore();
}
