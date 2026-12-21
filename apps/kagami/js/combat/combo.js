// Combo rank D -> S. Rank feeds Luster: every landed hit earns more at a
// higher rank, and holding a rank drips Luster between exchanges. The combo
// drops after a quiet window; the rank steps down one grade at a time.
//
// Variety is part of the grade, not just the count: a hit that uses a verb you
// have not used in this chain is worth extra. Taking a hit drops a rank.
//
// At S, the BLOOM opens: twelve seconds of attack speed, extra Luster and a
// palette shift (the game draws it). It is the "you are cooking" state.

export const RANKS = ['D', 'C', 'B', 'A', 'S'];
const THRESHOLDS = [0, 4, 9, 15, 23];
const HIT_LUSTER = [0.5, 1, 1.5, 2, 3];
const UPKEEP_LUSTER = [0, 0.4, 0.8, 1.2, 1.8];

export const BLOOM_SECONDS = 12;
export const BLOOM_ATTACK_SPEED = 1.25;

export class ComboTracker {
  constructor({ window = 3, decay = 0.8 } = {}) {
    this.window = window;
    this.decay = decay;
    this.points = 0;
    this.timer = 0;
    this.rankIndex = 0;
    this.best = 0;
    this.decayT = 0;
    this.pendingDecay = false;
    this.variety = new Set();
    this.varietyCount = 0;
    this.bloomT = 0;
    this.bloomTotal = 0;
    this.blooms = 0;
    this.bloomBonus = 0; // seconds, from memories
    this.decayMul = 1;   // rank decay multiplier, from memories
    this.lastRank = 0;
  }

  get rank() {
    return RANKS[this.rankIndex];
  }

  get combo() {
    return this.points;
  }

  get bloomActive() {
    return this.bloomT > 0;
  }

  get bloomK() {
    return this.bloomTotal > 0 ? Math.max(0, this.bloomT / this.bloomTotal) : 0;
  }

  attackSpeed() {
    return this.bloomActive ? BLOOM_ATTACK_SPEED : 1;
  }

  add(n = 1) {
    this.points += n;
    this.timer = this.window;
    this.pendingDecay = false;
    let i = 0;
    while (i < RANKS.length - 1 && this.points >= THRESHOLDS[i + 1]) i++;
    if (i > this.rankIndex) this.rankIndex = i;
    if (this.points > this.best) this.best = this.points;
    if (this.rankIndex >= RANKS.length - 1 && this.lastRank < RANKS.length - 1) this.enterBloom();
    this.lastRank = this.rankIndex;
  }

  // A new verb in the chain is worth an extra point, once.
  register(kind) {
    if (!kind || this.variety.has(kind)) return false;
    this.variety.add(kind);
    this.varietyCount++;
    this.add(1);
    return true;
  }

  parry() {
    this.add(2);
  }

  enterBloom() {
    this.blooms++;
    this.bloomTotal = BLOOM_SECONDS + this.bloomBonus;
    this.bloomT = this.bloomTotal;
  }

  // Taking a hit costs a rank and the Bloom.
  drop(n = 1) {
    this.rankIndex = Math.max(0, this.rankIndex - n);
    this.points = Math.max(0, this.points - 5 * n);
    this.timer = 0;
    this.pendingDecay = this.rankIndex > 0;
    this.decayT = 0;
    this.bloomT = 0;
    this.lastRank = this.rankIndex;
  }

  update(dt) {
    if (this.bloomT > 0) this.bloomT = Math.max(0, this.bloomT - dt);
    if (this.timer > 0) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.points = 0;
        this.variety.clear();
        this.varietyCount = 0;
        this.pendingDecay = true;
        this.decayT = 0;
      }
      return;
    }
    if (this.pendingDecay) {
      this.decayT += dt;
      if (this.decayT >= this.decay * this.decayMul) {
        this.decayT = 0;
        if (this.rankIndex > 0) this.rankIndex--;
        else this.pendingDecay = false;
        this.lastRank = this.rankIndex;
      }
    }
  }

  upkeep(dt) {
    return UPKEEP_LUSTER[this.rankIndex] * dt;
  }

  lusterPerHit() {
    return HIT_LUSTER[this.rankIndex];
  }

  reset() {
    this.points = 0;
    this.timer = 0;
    this.rankIndex = 0;
    this.pendingDecay = false;
    this.decayT = 0;
    this.variety.clear();
    this.varietyCount = 0;
    this.bloomT = 0;
    this.bloomTotal = 0;
    this.lastRank = 0;
  }
}
