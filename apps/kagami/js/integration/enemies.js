// WS-7 integration: WS-4 enemy data -> the WS-2 Enemy state machine.
//
// Content owns the roster, regions and intent; combat owns the state machine.
// This adapter translates one into the other: frame windows become seconds,
// the content hp/posture curve is lifted onto the combat scale, moves become
// attacks, and behaviour flags (shield, exploder, blink, split, armour,
// shockwave) pass straight through so a data yokai is a real archetype.

import { ENEMY_DEFS } from '../content/enemies.js';
import { ENEMY_TYPES as CORE_TYPES } from '../combat/enemy.js';
import { enemyStats } from '../content/curve.js';

const HP_MUL = 2.3;
const POSTURE_MUL = 1.6;

const HEIGHT = { skirmisher: 24, bruiser: 30, ranged: 28, flyer: 24, zoner: 30, controller: 28, trickster: 24 };

// Anything the Enemy class reads on its def.
const BEHAVIOUR_KEYS = [
  'archetype', 'exploder', 'explodeRadius', 'explodeDmg', 'shielded', 'shieldArc',
  'teleport', 'blinkRange', 'split', 'armored', 'keepAway', 'spirit',
];

function attackFromMove(m, i) {
  const kind = m.kind || 'melee';
  const ranged = kind === 'projectile' || kind === 'beam';
  return {
    id: m.id || 'move' + i,
    // The 3.0 telegraph law: 0.4 s of wind-up, 0.28 s for an elite's fast move.
    tw: Math.max(0.4, (m.startup ?? 18) / 60),
    th: Math.max(0.08, (Math.max(3, m.active ?? 4)) / 60),
    tr: Math.max(0.2, (m.recovery ?? 14) / 60),
    reach: Math.max(20, m.range ?? 26),
    dmg: Math.max(1, m.dmg ?? 4),
    lunge: ranged ? 0 : kind === 'dash' ? 210 : kind === 'aoe' ? 20 : 90,
    w: 1,
    ranged,
    heavy: kind === 'aoe' || !!m.armored,
    guardBreak: kind === 'aoe',
    shape: m.shape || (kind === 'aoe' ? 'circle' : ranged ? 'line' : 'arc'),
    radius: kind === 'aoe' ? Math.max(20, m.range ?? 30) : undefined,
    shockwave: m.shockwave || null,
    stun: m.stun || 0,
    projectileSpeed: m.projectileSpeed || 140,
  };
}

export function enemyDefFor(id) {
  const src = ENEMY_DEFS[id];
  if (!src) return CORE_TYPES[id] || CORE_TYPES.chochin;
  const stats = enemyStats(src, src.region);
  const moves = (src.moves || []).filter((m) => m.kind !== 'stance');
  const attacks = moves.map(attackFromMove);
  const range = Math.max(24, ...attacks.map((a) => a.reach));
  const def = {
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
  for (const key of BEHAVIOUR_KEYS) {
    if (src[key] !== undefined) def[key] = src[key];
  }
  return def;
}

export { ENEMY_DEFS };
