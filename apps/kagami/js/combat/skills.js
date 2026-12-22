// Active skills: the visible half of the memory build (KG-053).
//
// A memory with an `active` block is a verb on I/O/P, not a percentage. The
// player equips the first three actives it owns; duplicates raise their rank
// (up to 3) and every rank makes the effect bigger and brighter. Cooldowns,
// cast timing and the descriptor the HUD reads all live here, so neither the
// UI nor game.js needs to know what a skill does.
//
// The effects talk to the world through the same duck-typed surface the rest
// of combat uses: world.enemies, world.encounter (aoe/wards/projectiles),
// world.solidAt. In a fixture with no encounter they still animate and hit.

import { MEMORY_BY_ID } from '../content/memories.js';

export const ACTIVE_MARKS = ['petal', 'chain', 'mirror', 'bell', 'foxfire'];

export function activeMemoryAt(id) {
  const m = MEMORY_BY_ID[id];
  return m && m.active ? m : null;
}

export function activeMemoryList() {
  return Object.values(MEMORY_BY_ID).filter((m) => m.active);
}

export function rankMul(level = 1) {
  return 1 + 0.35 * (Math.max(1, level) - 1);
}

function hitEnemies(player, x, y, radius, dmg, posture, opts = {}) {
  const list = player.world?.enemies;
  if (!list) return 0;
  let n = 0;
  for (const e of list) {
    if (e.dead || e.defeated) continue;
    if ((e.x - x) ** 2 + (e.y - y) ** 2 > (radius + e.radius) ** 2) continue;
    e.hurt(dmg, posture, player.x, player.y, {
      heavy: !!opts.heavy,
      guardBreak: !!opts.guardBreak,
      launch: !!opts.launch,
      clock: player.feel?.clock ?? 0,
      attacker: player,
      form: player.form,
    });
    if (opts.mark) { e.mirrorMark = 3.5; e.mirrorMarkBy = opts.mark; }
    if (opts.slow) { e.slowT = Math.max(e.slowT ?? 0, 1.2); e.slowK = 0.55; }
    if (opts.stagger) e.stagger?.(opts.stagger);
    n++;
  }
  return n;
}

function burst(player, x, y, col, n = 12) {
  const ps = player.particles;
  if (!ps) return;
  for (let i = 0; i < n; i++) {
    const an = (i / n) * Math.PI * 2;
    ps.spawn('petal', {
      x, y, z: 8, vx: Math.cos(an) * 70, vy: Math.sin(an) * 70, vz: 30,
      g: -120, life: 0.55, col, col2: '#ffd3dd', size: 2, wob: i, drag: 1.2,
    });
  }
}

// Effect verbs. Each fires once, on the cast's effect frame.
const KINDS = {
  // Petal Storm: a nova of petals around the hero.
  nova(player, def, level) {
    const a = def.active;
    const radius = (a.radius ?? 44) + (level - 1) * 6;
    const dmg = Math.round((a.dmg ?? 10) * rankMul(level));
    const n = hitEnemies(player, player.x, player.y, radius, dmg, a.posture ?? 10, { launch: level >= 3 });
    burst(player, player.x, player.y, def.tag === 'ink' ? '#8fa3c8' : '#f4a7b9', 14 + level * 4);
    player.particles?.spawn('ring', { x: player.x, y: player.y, z: 1, r0: 6, r1: radius, life: 0.35, col: '#f4a7b9', w: 2, flat: 0.5 });
    player.feel?.request({ hitstop: n ? 0.06 : 0, shake: n ? 6 : 2 });
    player.feel?.hooks?.sfx?.('skill-nova');
  },

  // Chain Draw: hook the nearest foe in front, drag it in, mark it.
  hook(player, def, level) {
    const a = def.active;
    const enc = player.world?.encounter;
    const reach = (a.range ?? 110) + (level - 1) * 12;
    const target = enc?.nearestInCone
      ? enc.nearestInCone(player.x, player.y, player.dirX, player.dirY, reach, 0.1)
      : null;
    let hitX = player.x + player.dirX * reach * 0.7;
    let hitY = player.y + player.dirY * reach * 0.7;
    if (target) {
      target.pullToward?.(player.x, player.y, 24);
      target.hurt(Math.round((a.dmg ?? 9) * rankMul(level)), a.posture ?? 20, player.x, player.y, {
        guardBreak: true, clock: player.feel?.clock ?? 0, attacker: player,
      });
      target.mirrorMark = 3.5;
      target.mirrorMarkBy = 'ink';
      hitX = target.x;
      hitY = target.y;
      player.feel?.word?.(target, 'DRAWN', '#8fa3c8');
    }
    player.particles?.spawn('streak', {
      x: player.x, y: player.y, z: 12, vx: player.dirX * 380, vy: player.dirY * 380,
      life: 0.16, col: '#8fa3c8', len: 0.1, w: 4,
    });
    player.particles?.spawn('ring', { x: hitX, y: hitY, z: 1, r0: 2, r1: 14, life: 0.25, col: '#33478f', w: 1, flat: 0.5 });
    player.feel?.request({ hitstop: target ? 0.05 : 0, shake: target ? 4 : 1 });
    player.feel?.hooks?.sfx?.('skill-hook');
  },

  // Mirror Image: an afterimage burst that cuts around you and blinks you clear.
  afterimage(player, def, level) {
    const a = def.active;
    const radius = (a.radius ?? 40) + (level - 1) * 5;
    hitEnemies(player, player.x, player.y, radius, Math.round((a.dmg ?? 8) * rankMul(level)), a.posture ?? 8, {
      mark: 'sakura',
    });
    player.inv = Math.max(player.inv, 0.4);
    for (let i = 0; i < 3 + level; i++) {
      const an = (i / (3 + level)) * Math.PI * 2;
      player.ghosts.push({
        x: player.x + Math.cos(an) * 14, y: player.y + Math.sin(an) * 14, z: 0,
        face: i % 2 ? 1 : -1, life: 0.22, form: i % 2 ? 'ink' : 'sakura',
      });
    }
    player.particles?.spawn('ring', { x: player.x, y: player.y, z: 1, r0: 4, r1: radius, life: 0.3, col: '#c9d8ee', w: 1, flat: 0.5 });
    player.feel?.request({ hitstop: 0.05, shake: 4 });
    player.feel?.hooks?.sfx?.('skill-afterimage');
  },

  // Glass Bell: a ring under your feet that stuns whatever crosses it.
  ring(player, def, level) {
    const a = def.active;
    const enc = player.world?.encounter;
    const radius = (a.radius ?? 40) + (level - 1) * 4;
    enc?.addWard?.(player.x, player.y, radius, 3 + level);
    hitEnemies(player, player.x, player.y, radius, Math.round((a.dmg ?? 4) * rankMul(level)), 6, {
      stagger: 0.5 + level * 0.2,
    });
    player.particles?.spawn('ring', { x: player.x, y: player.y, z: 1, r0: 4, r1: radius, life: 0.45, col: '#f2c14e', w: 2, flat: 0.5 });
    player.feel?.hooks?.sfx?.('skill-ring');
  },

  // Foxfire Step: blink along your facing, burning the line you cross.
  dash(player, def, level) {
    const a = def.active;
    const dist = (a.range ?? 48) + (level - 1) * 8;
    const steps = 8;
    const startX = player.x;
    const startY = player.y;
    for (let i = 1; i <= steps; i++) {
      const nx = startX + player.dirX * (dist * i) / steps;
      const ny = startY + player.dirY * (dist * i) / steps;
      if (player.world?.solidAt && player.world.solidAt(nx, ny, player.world.layer)) break;
      player.x = nx;
      player.y = ny;
    }
    player.inv = Math.max(player.inv, 0.3);
    hitEnemies(player, player.x, player.y, 30, Math.round((a.dmg ?? 8) * rankMul(level)), a.posture ?? 8, {
      heavy: true, mark: 'sakura',
    });
    const ps = player.particles;
    if (ps) {
      for (let i = 0; i < 6 + level * 2; i++) {
        const u = i / (6 + level * 2);
        ps.spawn('mote', {
          x: startX + (player.x - startX) * u, y: startY + (player.y - startY) * u,
          z: 10, life: 0.3, col: i % 2 ? '#ffb45a' : '#f4a7b9', size: 2, drag: 2,
        });
      }
      ps.spawn('ring', { x: player.x, y: player.y, z: 1, r0: 4, r1: 26, life: 0.3, col: '#ffb45a', w: 1, flat: 0.5 });
    }
    player.feel?.hooks?.sfx?.('skill-dash');
  },

  // Ink Tide: a wave of ink in front that cuts and slows.
  wave(player, def, level) {
    const a = def.active;
    const reach = (a.range ?? 90) + (level - 1) * 10;
    let n = 0;
    const list = player.world?.enemies;
    if (list) {
      const cos = Math.cos((70 * Math.PI) / 180);
      for (const e of list) {
        if (e.dead || e.defeated) continue;
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d > reach + e.radius) continue;
        if ((dx / d) * player.dirX + (dy / d) * player.dirY < cos) continue;
        e.hurt(Math.round((a.dmg ?? 12) * rankMul(level)), a.posture ?? 12, player.x, player.y, {
          clock: player.feel?.clock ?? 0, attacker: player,
        });
        e.slowT = Math.max(e.slowT ?? 0, 1.6);
        e.slowK = 0.5;
        n++;
      }
    }
    const ps = player.particles;
    if (ps) {
      for (let i = 0; i < 14; i++) {
        const u = i / 14;
        const an = Math.atan2(player.dirY, player.dirX) + (u - 0.5) * 1.2;
        ps.spawn('streak', {
          x: player.x + Math.cos(an) * (12 + u * reach * 0.7),
          y: player.y + Math.sin(an) * (12 + u * reach * 0.7),
          z: 8, vx: Math.cos(an) * 120, vy: Math.sin(an) * 120,
          life: 0.3, col: i % 2 ? '#33478f' : '#8fa3c8', len: 0.12, w: 3,
        });
      }
      ps.spawn('ring', { x: player.x + player.dirX * reach * 0.4, y: player.y + player.dirY * reach * 0.4, z: 1, r0: 4, r1: reach * 0.6, life: 0.35, col: '#33478f', w: 2, flat: 0.5 });
    }
    player.feel?.request({ hitstop: n ? 0.05 : 0, shake: n ? 5 : 1 });
    player.feel?.hooks?.sfx?.('skill-wave');
  },

  // Plum Rain: petals fall on the ground ahead, each one a small cut.
  rain(player, def, level) {
    const a = def.active;
    const cx = player.x + player.dirX * 40;
    const cy = player.y + player.dirY * 40;
    const n = 3 + level;
    const radius = 18;
    for (let i = 0; i < n; i++) {
      const an = (i / n) * Math.PI * 2;
      const x = cx + Math.cos(an) * (i ? 18 : 0);
      const y = cy + Math.sin(an) * (i ? 18 : 0);
      hitEnemies(player, x, y, radius, Math.round((a.dmg ?? 6) * rankMul(level)), a.posture ?? 6, {});
      player.particles?.spawn('ring', { x, y, z: 1, r0: 2, r1: radius, life: 0.25, col: '#dd7695', w: 1, flat: 0.5 });
      for (let k = 0; k < 4; k++) {
        player.particles?.spawn('petal', {
          x, y, z: 30, vx: 0, vy: 0, vz: -60, g: -60, life: 0.4,
          col: '#dd7695', col2: '#ffe3ea', size: 2, wob: k, drag: 0.4,
        });
      }
    }
    player.feel?.request({ hitstop: 0.04, shake: 4 });
    player.feel?.hooks?.sfx?.('skill-rain');
  },

  // Sakura Guard: a petal ward that stuns the ring and steadies you.
  guard(player, def, level) {
    const a = def.active;
    const enc = player.world?.encounter;
    const radius = (a.radius ?? 34) + (level - 1) * 4;
    enc?.addWard?.(player.x, player.y, radius, 2 + level);
    hitEnemies(player, player.x, player.y, radius, Math.round((a.dmg ?? 2) * rankMul(level)), 8, { stagger: 0.8 });
    player.inv = Math.max(player.inv, 0.5 + level * 0.1);
    player.hp = Math.min(player.maxHp, player.hp + 4 * level);
    player.particles?.spawn('ring', { x: player.x, y: player.y, z: 1, r0: 4, r1: radius, life: 0.5, col: '#f5b0c3', w: 2, flat: 0.5 });
    player.feel?.hooks?.sfx?.('skill-guard');
  },
};

export const ACTIVE_KINDS = Object.keys(KINDS);

export function fireActiveSkill(player, def, level = 1) {
  const kind = def?.active?.kind;
  const fn = KINDS[kind];
  if (!fn) return false;
  fn(player, def, level);
  return true;
}
