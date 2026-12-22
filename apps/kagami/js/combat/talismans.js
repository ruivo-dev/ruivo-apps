// The three equipped talismans: Blossom (paper), Chain (ink), Ward (bell).
// Paper cuts spirits, ink breaks shields, bell stuns. Each cast is a short
// committed animation with a cooldown; the effect fires on its frame, not on
// the key press.
//
// The system talks to the encounter through a small duck-typed surface:
//   encounter.aoe(x, y, r, hit)
//   encounter.nearestInCone(x, y, dx, dy, reach, cosHalf)
//   encounter.addWard(x, y, r, life)
// so it never imports the encounter and can run in a fixture.

export const TALISMANS = {
  blossom: {
    id: 'blossom', name: 'Blossom', slot: 'cast1', element: 'paper', col: '#f4a7b9',
    cooldown: 4, cast: 14, effectAt: 6,
    desc: 'Petal AoE; cuts spirits.',
  },
  chain: {
    id: 'chain', name: 'Chain', slot: 'cast2', element: 'ink', col: '#8fa3c8',
    cooldown: 4, cast: 14, effectAt: 6,
    desc: 'Hooks and pulls; breaks shields.',
  },
  ward: {
    id: 'ward', name: 'Ward', slot: 'cast3', element: 'bell', col: '#f2c14e',
    cooldown: 5, cast: 16, effectAt: 7,
    desc: 'Bell ring; stuns anything that crosses it.',
  },
};

export const TALISMAN_ORDER = ['blossom', 'chain', 'ward'];

export class TalismanSystem {
  constructor({ player, encounter = null, feel = null, particles = null, rng = null } = {}) {
    this.player = player;
    this.encounter = encounter;
    this.feel = feel;
    this.particles = particles;
    this.rng = rng;
    this.cooldowns = { blossom: 0, chain: 0, ward: 0 };
    this.ready = { blossom: true, chain: true, ward: true };
    // Active memory skills equipped on I/O/P. Each slot is the descriptor the
    // HUD reads: { id, mark, name, ready, cooldown, remaining, max, level }.
    this.actives = [];
    this.slots = [null, null, null];
    // Array-like access: player.talismans[0] is the first skill descriptor.
    for (let i = 0; i < 3; i++) {
      Object.defineProperty(this, String(i), { get: () => this.slots[i], configurable: true });
    }
    Object.defineProperty(this, 'length', { value: 3 });
  }

  // Called by MemoryBuild/Player whenever the build changes.
  syncActives(actives = [], cooldowns = null) {
    this.actives = actives;
    for (let i = 0; i < 3; i++) {
      const a = actives[i];
      if (!a) {
        this.slots[i] = null;
        continue;
      }
      const cd = cooldowns && cooldowns[a.id] ? cooldowns[a.id] : 0;
      const max = a.def.active.cooldown || 6;
      this.slots[i] = {
        id: a.id,
        mark: a.def.active.mark || a.def.tag || 'petal',
        name: a.def.name,
        level: a.level,
        ready: cd <= 0,
        cooldown: Math.min(1, cd / max),
        remaining: cd,
        max,
        key: ['I', 'O', 'P'][i],
      };
    }
  }

  update(dt) {
    for (const id of TALISMAN_ORDER) {
      const cd = this.cooldowns[id];
      if (cd > 0) {
        this.cooldowns[id] = Math.max(0, cd - dt);
      }
      this.ready[id] = this.cooldowns[id] <= 0;
    }
    if (this.actives.length && this.player) {
      this.syncActives(this.actives, this.player.memoryCooldowns || null);
    }
  }

  canCast(id) {
    return !!TALISMANS[id] && this.cooldowns[id] <= 0;
  }

  durationOf(id) {
    return TALISMANS[id]?.cast ?? 14;
  }

  effectFrameOf(id) {
    return TALISMANS[id]?.effectAt ?? 6;
  }

  // Called by the player when a cast begins.
  begin(id) {
    if (!this.canCast(id)) return false;
    this.cooldowns[id] = TALISMANS[id].cooldown;
    this.ready[id] = false;
    return true;
  }

  // Called by the player on the effect frame.
  resolve(id) {
    const p = this.player;
    const e = this.encounter;
    const def = TALISMANS[id];
    if (!p || !def) return;
    const fx = p.x + p.dirX * 32;
    const fy = p.y + p.dirY * 32;
    if (id === 'blossom') {
      if (e) e.aoe(fx, fy, 42, { dmg: 12, posture: 10, element: 'paper', guardBreak: false, source: p });
      if (this.particles) {
        const rng = this.rng;
        for (let i = 0; i < 26; i++) {
          const an = rng ? rng.range(0, Math.PI * 2) : (i / 26) * Math.PI * 2;
          const v = rng ? rng.range(20, 90) : 60;
          this.particles.spawn('petal', {
            x: fx, y: fy, z: 3 + (i % 5),
            vx: Math.cos(an) * v, vy: Math.sin(an) * v, vz: rng ? rng.range(10, 60) : 30,
            g: -120, life: rng ? rng.range(0.6, 1.4) : 1, col: '#f4a7b9', col2: '#ffd3dd',
            size: 2, wob: i, drag: 1.2,
          });
        }
        this.particles.spawn('ring', { x: fx, y: fy, z: 1, r0: 6, r1: 30, life: 0.4, col: '#f4a7b9', w: 2, flat: 0.5 });
      }
      this.feel?.word?.(p, 'BLOSSOM', def.col);
    } else if (id === 'chain') {
      const target = e ? e.nearestInCone(p.x, p.y, p.dirX, p.dirY, 100, 0.2) : null;
      if (target) {
        target.pullToward(p.x, p.y, 22);
        target.hurt(8, 25, p.x, p.y, { guardBreak: true, clock: this.feel?.clock ?? 0 });
        this.feel?.word?.(target, 'SHIELD BROKEN', def.col);
      }
      if (this.particles) {
        this.particles.spawn('streak', {
          x: fx, y: fy, z: 10, vx: p.dirX * 320, vy: p.dirY * 320,
          life: 0.18, col: '#8fa3c8', len: 0.08, w: 5,
        });
        this.particles.spawn('ring', { x: fx, y: fy, z: 1, r0: 3, r1: 16, life: 0.25, col: '#33478f', w: 1, flat: 0.5 });
      }
      this.feel?.word?.(p, 'CHAIN', def.col);
    } else if (id === 'ward') {
      if (e) e.addWard(p.x, p.y, 38, 5);
      if (this.particles) {
        this.particles.spawn('ring', { x: p.x, y: p.y, z: 1, r0: 4, r1: 38, life: 0.5, col: '#f2c14e', w: 2, flat: 0.5 });
        this.particles.spawn('flare', { x: p.x, y: p.y, z: 18, r1: 10, life: 0.2, col: '#ffe6a1' });
      }
      this.feel?.word?.(p, 'WARD', def.col);
    }
  }
}
