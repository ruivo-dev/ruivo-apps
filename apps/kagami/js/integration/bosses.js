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
  const ranged = kind === 'projectile' || kind === 'beam';
  const big = kind === 'aoe' || kind === 'grab';
  const dash = kind === 'dash';
  // A copied player verb is allowed to be fast; everything else keeps the
  // 0.4 s read (0.28 s is the floor for elites and fast copies).
  const fast = !!m.fast || String(m.copies || '').startsWith('light') || String(m.copies || '') === 'dash';
  const floor = fast ? 0.28 : 0.4;
  const shape = kind === 'aoe' ? 'circle' : ranged ? 'line' : 'arc';
  return {
    id: m.id || 'move' + i,
    tw: Math.max(floor, (m.startup ?? 20) / 60),
    th: Math.max(0.08, (m.active ?? 4) / 60),
    tr: Math.max(0.2, (m.recovery ?? 16) / 60),
    reach: Math.max(22, m.range ?? 30),
    dmg: Math.max(3, m.dmg ?? 8),
    lunge: ranged ? 0 : dash ? 220 : kind === 'grab' ? 170 : big ? 60 : 110,
    w: 1,
    ranged,
    heavy: big,
    shape,
    arcDeg: kind === 'grab' ? 50 : 90,
    radius: kind === 'aoe' ? Math.max(24, m.range ?? 40) : undefined,
    telegraph: m.tell || null,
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
      // untilHp is where a phase ENDS, so the next act starts at the previous
      // act's threshold. Phase 1 always starts at full health.
      hpBelow: i === 0 ? 1 : Math.max(0.05, src[i - 1].untilHp ?? (1 - (i - 1) * 0.35)),
      attacks: list,
      prefer: 44 + i * 4,
      range: Math.max(...list.map((a) => a.reach), 60) + 12,
      transition: i === 0 ? 0 : 1.2,
      banner: ph.name || `Phase ${i + 1}`,
      sub: ph.shift || '',
      tier: i,
    });
  }

  // Every boss is three acts. If content is short, split the last act rather
  // than repeating the same pattern: the extra act gets a fresh name.
  while (phases.length < 3) {
    const last = phases[phases.length - 1];
    const threshold = Math.max(0.1, (last.hpBelow || 1) * 0.4);
    phases.push({
      ...last,
      id: phases.length + 1,
      name: phases.length === 1 ? 'Second Movement' : 'Last Ring',
      hpBelow: threshold,
      transition: 1.2,
      banner: phases.length === 1 ? 'SECOND MOVEMENT' : 'LAST RING',
      sub: 'ANSWER IT',
      tier: phases.length,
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
    : phasesFromContent(src, attacks, { mini: false });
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
    // The hand-built Crane still lives on the region curve, like its siblings.
    const hp = bossTotalHp(id);
    if (hp) { boss.hp = hp; boss.maxHp = hp; }
    return boss;
  }
  const def = bossDefFromContent(id);
  if (!def) return null;
  const boss = new Boss(def, world, opts);

  // The Mirror Thief equips copies of the player's own drafted memories: the
  // build is never just a number for the player, it is also the boss's kit.
  if (id === 'mirror_thief') {
    const build = world?.memories;
    if (build && build.ids) {
      boss.copiedTags = Object.keys(build.tags || {}).filter((t) => (build.tags[t] || 0) > 0);
      boss.copiedCapstones = [...(build.capstones || [])];
      boss.dmgMul = 1 + 0.05 * boss.copiedTags.length + 0.1 * boss.copiedCapstones.length;
      boss.hp = Math.round(boss.hp * (1 + 0.05 * build.ids.length));
      boss.maxHp = boss.hp;
      boss.parryNeed += boss.copiedCapstones.length;
      world?.feel?.bannerText?.('THE THIEF WEARS YOUR MEMORIES', boss.copiedTags.join(' · ').toUpperCase() || 'NOTHING YET');
    }
  }
  return boss;
}

export function createArena(id, layer = 'living') {
  // The InkArena is the one arena implementation in combat; it paints strokes
  // and drains, which every boss can share.
  return new InkArena({ layer });
}

export const isMiniBoss = (id) => Boolean(MINI_BOSSES[id]);

export { BOSSES, MINI_BOSSES, INK_CRANE };
