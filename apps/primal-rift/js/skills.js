// Hero combat verbs: the heavy attack per weapon family, and each
// Riftwalker's Special (E) and Ultimate (Q).
//
// This module is pure data + executors. It never imports player.js; every
// executor receives the live player `p` and the world `w` and only uses the
// small helper surface Player exposes:
//   p.strike(w, opts)   hit every foe in a radius/arc once
//   p.addField(w, opts) leave a timed elemental field (pull / status / burst)
//   p.arcFx(w, ...)     spawn a jagged spark line between two points
//   p.powerMul()        stats.dmgMul * tierMul()
//
// Costs and cooldowns live on the data and are spent by player.js, so a hero
// can be retuned here without touching the controller.
//
// Tuning knobs are documented in docs/primal-rift/combat-verbs.md.

import { ELEMENTS, applyStatus } from './elements.js';
import { dist, angleTo } from './rng.js';

const TAU = Math.PI * 2;
const el = (p) => ELEMENTS[p.element] || ELEMENTS.fire;

// ------------------------------------------------------------------ heavy
// One heavy per weapon family. `wind` is the committed wind-up, `active` the
// damaging window, `recover` the punish window. `scale` in player.js grows
// damage/reach from 0.8 (tap) to 1.3 (full charge).
export const HEAVY_KITS = {
  blade: {
    family: 'blade', name: 'Rending Cleave',
    wind: 0.24, active: 0.10, recover: 0.32,
    dmg: 30, reach: 46, arc: 2.8, lunge: 150,
    poiseMul: 2.4, armorBreak: 0.12, knock: 130, chargeGain: 8,
  },
  spear: {
    family: 'spear', name: 'Impaling Thrust',
    wind: 0.26, active: 0.10, recover: 0.34,
    dmg: 28, reach: 84, arc: 0.45, lunge: 300,
    poiseMul: 1.7, knock: 110, chargeGain: 8,
  },
  bow: {
    family: 'bow', name: 'Piercing Draw',
    wind: 0.38, active: 0.06, recover: 0.30,
    dmg: 38, reach: 330, lunge: 10,
    shot: { speed: 430, pierceLeft: 8, r: 5 },
    chargeGain: 9,
  },
  fist: {
    family: 'fist', name: 'Ground Slam',
    wind: 0.32, active: 0.10, recover: 0.40,
    dmg: 28, reach: 56, arc: TAU, lunge: 70,
    poiseMul: 2.6, armorBreak: 0.1, knock: 190, slam: true, chargeGain: 9,
  },
  wand: {
    family: 'wand', name: 'Overcharge Bolt',
    wind: 0.34, active: 0.06, recover: 0.32,
    dmg: 32, reach: 300, lunge: 10,
    shot: { speed: 330, pierceLeft: 2, r: 7, blast: 40, chain: 0.5 },
    chargeGain: 9,
  },
  scythe: {
    family: 'scythe', name: 'Reaping Pull',
    wind: 0.30, active: 0.12, recover: 0.38,
    dmg: 30, reach: 56, arc: 2.9, lunge: 90,
    poiseMul: 1.9, knock: 30, pull: 170, chargeGain: 9,
  },
};

export function heavyFor(wtype) {
  return HEAVY_KITS[wtype] || HEAVY_KITS.blade;
}

// ------------------------------------------------------------------ specials
// Cost 35 Rift Charge, short cooldown, 0.12 s of i-frames. Each is a different
// verb: burst, prison, reposition, wall, chain, pull.
export const SPECIALS = {
  ember: {
    hero: 'ember', name: 'Fire Nova', cost: 35, cd: 3.2, iframes: 0.12,
    exec(p, w) {
      const e = el(p);
      p.strike(w, {
        radius: 80, arc: TAU, dmg: 24, element: 'fire',
        knock: 140, poiseMul: 1.2, chargeGain: 0,
      });
      p.addField(w, {
        r: 70, dur: 0.5, interval: 0.25, element: 'fire',
        status: 'burn', finalDmg: 12, finalKnock: 80, color: e.color,
      });
      w.particles.ring(p.x, p.y, e.light, 18, 130, 0.4);
      w.shake = Math.max(w.shake, 7);
      w.audio.play('boom');
    },
  },

  tide: {
    hero: 'tide', name: 'Bubble Prison', cost: 35, cd: 3.6, iframes: 0.12,
    exec(p, w) {
      const e = el(p);
      p.strike(w, {
        radius: 95, arc: TAU, dmg: 14, element: 'water',
        knock: 40, poiseMul: 1.0, chargeGain: 0,
      });
      for (const foe of w.enemies) {
        if (foe.dead || dist(foe.x, foe.y, p.x, p.y) > 100 + foe.r) continue;
        foe.mudT = Math.max(foe.mudT || 0, 1.6);
        applyStatus(foe, 'soak', 1.5);
      }
      p.addField(w, {
        r: 90, dur: 1.2, interval: 0.3, element: 'water',
        status: 'soak', finalDmg: 10, finalKnock: 120, color: e.color,
      });
      w.particles.ring(p.x, p.y, e.light, 16, 110, 0.5);
      w.shake = Math.max(w.shake, 5);
      w.audio.play('cast');
    },
  },

  gale: {
    hero: 'gale', name: 'Updraft Dash', cost: 35, cd: 2.8, iframes: 0.12,
    exec(p, w) {
      const a = p.dirAngle;
      const e = el(p);
      p.dash.t = 0.16;
      p.dash.dx = Math.cos(a) * 360;
      p.dash.dy = Math.sin(a) * 360;
      p.dash.hit = new Set();
      p.trail.push({ x: p.x, y: p.y, life: 0.22, max: 0.22 });
      p.strike(w, {
        radius: 46, arc: TAU, dmg: 16, element: 'wind',
        knock: 180, poiseMul: 0.8, chargeGain: 0,
      });
      p.addField(w, {
        r: 54, dur: 0.35, interval: 0.15, element: 'wind',
        pull: -400, finalDmg: 8, finalKnock: 160, color: e.color,
      });
      w.audio.play('dash');
    },
  },

  stone: {
    hero: 'stone', name: 'Pillar Wall', cost: 35, cd: 3.4, iframes: 0.12,
    exec(p, w) {
      const a = p.dirAngle;
      const e = el(p);
      for (let i = 1; i <= 3; i++) {
        const x = p.x + Math.cos(a) * (24 + i * 20);
        const y = p.y + Math.sin(a) * (24 + i * 20);
        p.strike(w, {
          x, y, radius: 24, arc: TAU, dmg: 18, element: 'earth',
          knock: 170, poiseMul: 2.2, heavy: true, chargeGain: 0,
        });
        w.particles.ring(x, y, e.light, 8, 45, 0.3);
      }
      w.shake = Math.max(w.shake, 8);
      w.hitstop = Math.max(w.hitstop, 0.06);
      w.audio.play('boom');
    },
  },

  storm: {
    hero: 'storm', name: 'Chain Storm', cost: 35, cd: 3.0, iframes: 0.12,
    exec(p, w) {
      const targets = w.enemies
        .filter((e) => !e.dead && dist(e.x, e.y, p.x, p.y) < 160)
        .sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))
        .slice(0, 6);
      let from = { x: p.x, y: p.y };
      for (const e of targets) {
        p.arcFx(w, from.x, from.y, e.x, e.y, '#fff7b0', 10);
        w.damageEnemy(e, 18 * p.powerMul(), angleTo(from.x, from.y, e.x, e.y), {
          element: 'lightning', knock: 60, noChain: true, poiseMul: 1.1,
        });
        applyStatus(e, 'shock', 1);
        from = e;
      }
      w.shake = Math.max(w.shake, 7);
      w.flash = Math.max(w.flash, 0.04);
      w.audio.play('cast');
    },
  },

  null: {
    hero: 'null', name: 'Singularity', cost: 35, cd: 3.6, iframes: 0.12,
    exec(p, w) {
      const x = p.x + Math.cos(p.dirAngle) * 46;
      const y = p.y + Math.sin(p.dirAngle) * 46;
      const e = el(p);
      p.strike(w, {
        x, y, radius: 60, arc: TAU, dmg: 8, element: 'void',
        knock: 0, chargeGain: 0,
      });
      p.addField(w, {
        x, y, r: 105, dur: 0.9, interval: 0.3, element: 'void',
        pull: 900, status: 'mark', finalDmg: 26, finalKnock: 120, color: e.color,
      });
      w.particles.ring(x, y, e.light, 14, 90, 0.4);
      w.shake = Math.max(w.shake, 6);
      w.audio.play('cast');
    },
  },
};

// ------------------------------------------------------------------ ultimates
// Cost 100 Rift Charge, long cooldown, 0.5 s of i-frames. Each one changes the
// whole arena for a beat: big damage, a lingering field, and heavy feedback.
export const ULTS = {
  ember: {
    hero: 'ember', name: 'Sunburst', cost: 100, cd: 20, iframes: 0.5,
    exec(p, w) {
      const e = el(p);
      p.strike(w, {
        radius: 150, arc: TAU, dmg: 70, element: 'fire',
        knock: 220, poiseMul: 2.0, heavy: true, chargeGain: 0,
      });
      p.addField(w, {
        r: 130, dur: 1.2, interval: 0.3, element: 'fire',
        status: 'burn', finalDmg: 30, finalKnock: 140, color: e.color,
      });
      w.particles.ring(p.x, p.y, e.light, 26, 210, 0.7);
      w.shake = Math.max(w.shake, 18);
      w.hitstop = Math.max(w.hitstop, 0.16);
      w.flash = Math.max(w.flash, 0.08);
      w.slowmo = Math.max(w.slowmo, 0.3);
      w.audio.play('boom', -0.2);
    },
  },

  tide: {
    hero: 'tide', name: 'Maelstrom', cost: 100, cd: 20, iframes: 0.5,
    exec(p, w) {
      const e = el(p);
      p.strike(w, {
        radius: 150, arc: TAU, dmg: 55, element: 'water',
        knock: 60, poiseMul: 1.4, heavy: true, chargeGain: 0,
      });
      for (const foe of w.enemies) {
        if (foe.dead || dist(foe.x, foe.y, p.x, p.y) > 160 + foe.r) continue;
        foe.mudT = Math.max(foe.mudT || 0, 2);
        applyStatus(foe, 'soak', 2);
      }
      p.addField(w, {
        r: 150, dur: 1.1, interval: 0.3, element: 'water',
        pull: 1100, status: 'soak', finalDmg: 35, finalKnock: 240, color: e.color,
      });
      w.particles.ring(p.x, p.y, e.light, 24, 190, 0.7);
      w.shake = Math.max(w.shake, 16);
      w.hitstop = Math.max(w.hitstop, 0.14);
      w.flash = Math.max(w.flash, 0.06);
      w.slowmo = Math.max(w.slowmo, 0.3);
      w.audio.play('boom', -0.2);
    },
  },

  gale: {
    hero: 'gale', name: 'Tempest Crown', cost: 100, cd: 19, iframes: 0.5,
    exec(p, w) {
      const e = el(p);
      for (const foe of w.enemies) {
        if (foe.dead || dist(foe.x, foe.y, p.x, p.y) > 150 + foe.r) continue;
        const a = angleTo(foe.x, foe.y, p.x, p.y);
        foe.kx += Math.cos(a) * 260;
        foe.ky += Math.sin(a) * 260;
      }
      p.strike(w, {
        radius: 110, arc: TAU, dmg: 30, element: 'wind',
        knock: 100, poiseMul: 1.0, chargeGain: 0,
      });
      p.addField(w, {
        r: 150, dur: 0.5, interval: 0.25, element: 'wind',
        pull: 1200, finalDmg: 45, finalKnock: 300, color: e.color,
      });
      w.particles.ring(p.x, p.y, e.light, 24, 200, 0.7);
      w.shake = Math.max(w.shake, 16);
      w.hitstop = Math.max(w.hitstop, 0.14);
      w.flash = Math.max(w.flash, 0.06);
      w.slowmo = Math.max(w.slowmo, 0.3);
      w.audio.play('boom', -0.2);
    },
  },

  stone: {
    hero: 'stone', name: 'Worldbreaker', cost: 100, cd: 22, iframes: 0.5,
    exec(p, w) {
      const e = el(p);
      p.strike(w, {
        radius: 180, arc: TAU, dmg: 80, element: 'earth',
        knock: 240, poiseMul: 4.0, armorBreak: 0.2, heavy: true, chargeGain: 0,
      });
      p.addField(w, {
        r: 160, dur: 0.7, interval: 0.25, element: 'earth',
        dmg: 10, poiseMul: 2, finalDmg: 30, finalKnock: 180, color: e.color,
      });
      w.particles.ring(p.x, p.y, e.light, 28, 230, 0.8);
      w.shake = Math.max(w.shake, 22);
      w.hitstop = Math.max(w.hitstop, 0.18);
      w.flash = Math.max(w.flash, 0.07);
      w.slowmo = Math.max(w.slowmo, 0.34);
      w.audio.play('boom', -0.3);
    },
  },

  storm: {
    hero: 'storm', name: 'Thunderhead', cost: 100, cd: 19, iframes: 0.5,
    exec(p, w) {
      const e = el(p);
      const targets = w.enemies
        .filter((o) => !o.dead && dist(o.x, o.y, p.x, p.y) < 220)
        .sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))
        .slice(0, 10);
      let from = { x: p.x, y: p.y };
      for (const foe of targets) {
        p.arcFx(w, from.x, from.y, foe.x, foe.y, '#fff7b0', 12);
        w.damageEnemy(foe, 42 * p.powerMul(), angleTo(from.x, from.y, foe.x, foe.y), {
          element: 'lightning', knock: 120, noChain: true, poiseMul: 1.4, heavy: true,
        });
        applyStatus(foe, 'shock', 1.5);
        from = foe;
      }
      p.addField(w, {
        r: 180, dur: 0.6, interval: 0.2, element: 'lightning',
        dmg: 12, finalDmg: 20, finalKnock: 120, color: e.color,
      });
      w.shake = Math.max(w.shake, 16);
      w.hitstop = Math.max(w.hitstop, 0.13);
      w.flash = Math.max(w.flash, 0.12);
      w.slowmo = Math.max(w.slowmo, 0.26);
      w.audio.play('boom', 0.1);
    },
  },

  null: {
    hero: 'null', name: 'Event Horizon', cost: 100, cd: 21, iframes: 0.5,
    exec(p, w) {
      const e = el(p);
      for (const foe of w.enemies) {
        if (!foe.dead && dist(foe.x, foe.y, p.x, p.y) < 180 + foe.r) applyStatus(foe, 'mark', 1);
      }
      p.addField(w, {
        x: p.x, y: p.y, r: 180, dur: 1.0, interval: 0.3, element: 'void',
        pull: 1600, status: 'mark', finalDmg: 75, finalKnock: 160, color: e.color,
      });
      w.particles.ring(p.x, p.y, e.light, 26, 180, 0.8);
      w.shake = Math.max(w.shake, 18);
      w.hitstop = Math.max(w.hitstop, 0.15);
      w.flash = Math.max(w.flash, 0.07);
      w.slowmo = Math.max(w.slowmo, 0.3);
      w.audio.play('boom', -0.1);
    },
  },
};

export function specialFor(heroId) { return SPECIALS[heroId] || SPECIALS.ember; }
export function ultimateFor(heroId) { return ULTS[heroId] || ULTS.ember; }
