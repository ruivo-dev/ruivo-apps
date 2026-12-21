// WS-7 integration: WS-4 enemy data -> the WS-2 Enemy state machine.
//
// The three yokai WS-2 hand-tuned keep their tuned defs. Every other content
// enemy is translated here: frame windows become seconds, the content hp/poste
// curve is lifted onto the combat scale, and the move list becomes attacks.

import { ENEMY_DEFS } from '../content/enemies.js';
import { ENEMY_TYPES as CORE_TYPES } from '../combat/enemy.js';
import { enemyStats } from '../content/curve.js';

const CORE = new Set(['chochin', 'kasa', 'sumiNezumi']);
const HP_MUL = 2.3;
const POSTURE_MUL = 1.6;

const HEIGHT = { skirmisher: 24, bruiser: 30, ranged: 28, flyer: 24, zoner: 30, controller: 28, trickster: 24 };

function attackFromMove(m, i) {
  const kind = m.kind || 'melee';
  const ranged = kind === 'projectile';
  return {
    id: m.id || 'move' + i,
    tw: Math.max(0.25, (m.startup ?? 18) / 60),
    th: Math.max(0.08, (Math.max(3, m.active ?? 4)) / 60),
    tr: Math.max(0.2, (m.recovery ?? 14) / 60),
    reach: Math.max(20, m.range ?? 26),
    dmg: Math.max(1, m.dmg ?? 4),
    lunge: ranged ? 0 : kind === 'dash' ? 210 : kind === 'aoe' ? 20 : 90,
    w: 1,
    ranged,
  };
}

export function enemyDefFor(id) {
  const src = ENEMY_DEFS[id];
  if (!src) return CORE_TYPES[id] || CORE_TYPES.chochin;
  const stats = enemyStats(src, src.region);
  const moves = (src.moves || []).filter((m) => m.kind !== 'stance');
  const attacks = moves.map(attackFromMove);
  const range = Math.max(24, ...attacks.map((a) => a.reach));
  return {
    id: src.id,
    name: src.name,
    hp: Math.round(stats.hp * HP_MUL),
    poise: Math.max(10, Math.round(stats.posture * POSTURE_MUL)),
    speed: Math.round((stats.speed ?? 1) * 60),
    turn: 0.4,
    range,
    spot: 190,
    radius: src.radius ?? 7,
    height: HEIGHT[src.role] ?? 26,
    bw: (src.radius ?? 7) + 2,
    textTop: (HEIGHT[src.role] ?? 26) + 4,
    chipCol: '#f4a7b9',
    col: '#b8332f',
    spirit: src.role === 'flyer' || src.role === 'ranged',
    fear: src.fear,
    combo: 1,
    attacks: attacks.length ? attacks : CORE_TYPES.chochin.attacks,
  };
}

export { ENEMY_DEFS };
