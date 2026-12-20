// Seeded RNG for deterministic combat. Never use Math.random inside the
// simulation: the same seed and the same inputs must replay the same fight.
// (WS-1 owns core/rng.js for the engine; this local copy keeps the combat
// workstream standalone until integration replaces it.)

export class Rng {
  constructor(seed = 1) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  // mulberry32
  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a, b) {
    return a + (b - a) * this.next();
  }

  int(n) {
    return (this.next() * n) | 0;
  }

  chance(p) {
    return this.next() < p;
  }

  pick(list) {
    return list[(this.next() * list.length) | 0];
  }

  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }
}

export const rng = new Rng(7);
