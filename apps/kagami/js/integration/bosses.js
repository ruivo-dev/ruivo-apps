// WS-7 integration: content boss briefs -> the combat Boss framework.
//
// WS-4 owns the roster, phases and move intent. WS-2 owns the phase machine.
// This adapter translates one into the other, and keeps the hand-tuned Ink
// Crane (the one boss WS-2 built with its own flip phase) for its arena.

import { Boss } from '../combat/boss.js';
import { InkCrane, InkArena, INK_CRANE } from '../combat/ink-crane.js';
import { BOSSES, MINI_BOSSES } from '../content/bosses.js';
import { ENEMY_DEFS } from '../content/enemies.js';
import { bossTotalHp } from '../content/curve.js';

function attackFromMove(m, i) {
  const kind = m.kind || 'melee';
  const ranged = kind === 'projectile';
  const big = kind === 'aoe' || kind === 'grab' || kind === 'aoe';
  return {
    id: m.id || 'move' + i,
    tw: Math.max(0.25, (m.startup ?? 20) / 60),
    th: Math.max(0.08, (m.active ?? 4) / 60),
    tr: Math.max(0.2, (m.recovery ?? 16) / 60),
    reach: Math.max(22, m.range ?? 30),
    dmg: Math.max(3, m.dmg ?? 8),
    lunge: ranged ? 0 : kind === 'grab' ? 170 : big ? 60 : 110,
    w: 1,
    ranged,
    heavy: big,
  };
}

function phasesFromContent(def, baseAttacks, opts = {}) {
  const src = def.phasesData && def.phasesData.length ? def.phasesData : [{ id: 1, name: def.title || def.name, untilHp: 0 }];
  const phases = [];
  for (let i = 0; i < src.length; i++) {
    const ph = src[i];
    const moveIds = ph.unlock && ph.unlock.length ? ph.unlock : null;
    const attacks = moveIds
      ? baseAttacks.filter((a) => moveIds.includes(a.id))
      : baseAttacks;
    const list = attacks.length ? attacks : baseAttacks;
    phases.push({
      id: ph.id ?? i + 1,
      name: ph.name || `Phase ${i + 1}`,
      hpBelow: i === 0 ? 1 : Math.max(0.05, ph.untilHp ?? (1 - i * 0.35)),
      attacks: list,
      prefer: 44 + i * 4,
      range: Math.max(...list.map((a) => a.reach), 60) + 12,
      transition: i === 0 ? 0 : 1.2,
      banner: ph.name || `Phase ${i + 1}`,
      sub: ph.shift || '',
      requiresFlip: opts.requireFlipPhase === i,
      flipTo: i % 2 ? 'living' : 'reflection',
      flipWindow: 7,
    });
  }
  return phases;
}

const BOSS_COLOUR = {
  bell_widow: { chip: '#f2c14e', col: '#a8752e', fear: 'ward' },
  ink_crane: { chip: '#c9d8ee', col: '#f2f7ff', fear: 'flip' },
  mirror_thief: { chip: '#f4a7b9', col: '#b8332f', fear: 'chain' },
  paper_moon: { chip: '#f2f7ff', col: '#8fa3c8', fear: 'blossom' },
};

export function bossDefFromContent(id) {
  const src = BOSSES[id] || MINI_BOSSES[id];
  if (!src) return null;
  const isMini = !BOSSES[id];
  const baseEnemy = isMini ? ENEMY_DEFS[src.base] : null;
  const moves = isMini && baseEnemy ? baseEnemy.moves : src.moves || [];
  const attacks = moves.map(attackFromMove);
  const colours = BOSS_COLOUR[id] || { chip: '#c9d8ee', col: '#8fa3c8', fear: 'blossom' };
  const hp = isMini
    ? Math.round((baseEnemy?.hp ?? 30) * (src.hpMul ?? 3) * 2)
    : bossTotalHp(id) || src.hp || 400;
  const phases = isMini
    ? [{ id: 1, name: src.name, hpBelow: 1, attacks, prefer: 48, range: 90, transition: 0 }]
    : phasesFromContent(src, attacks, { requireFlipPhase: id === 'mirror_thief' ? 1 : -1 });
  return {
    id,
    name: src.name,
    hp,
    poise: 1e9,
    speed: isMini ? 48 : 46,
    turn: 0.2,
    range: 90,
    spot: 420,
    radius: isMini ? 11 : 16,
    height: isMini ? 32 : 42,
    bw: isMini ? 12 : 18,
    textTop: isMini ? 38 : 52,
    chipCol: colours.chip,
    col: colours.col,
    combo: 1,
    fear: colours.fear,
    attacks,
    phases,
  };
}

export function createBoss(id, world, opts = {}) {
  if (id === 'ink_crane') {
    const boss = new InkCrane(world, { ...opts, arena: opts.arena || new InkArena({ layer: world?.layer || 'living' }) });
    return boss;
  }
  const def = bossDefFromContent(id);
  if (!def) return null;
  return new Boss(def, world, opts);
}

export function createArena(id, layer = 'living') {
  // The InkArena is the one arena implementation in combat; it paints strokes
  // and drains, which every boss can share.
  return new InkArena({ layer });
}

export const isMiniBoss = (id) => Boolean(MINI_BOSSES[id]);

export { BOSSES, MINI_BOSSES, INK_CRANE };
