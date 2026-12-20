// Combo rank D -> S. Rank feeds Luster: every landed hit earns more at a
// higher rank, and holding a rank drips Luster between exchanges. The combo
// drops after a quiet window; the rank steps down one grade at a time.

export const RANKS = ['D', 'C', 'B', 'A', 'S'];
const THRESHOLDS = [0, 4, 9, 15, 23];
const HIT_LUSTER = [0.5, 1, 1.5, 2, 3];
const UPKEEP_LUSTER = [0, 0.4, 0.8, 1.2, 1.8];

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
  }

  get rank() {
    return RANKS[this.rankIndex];
  }

  get combo() {
    return this.points;
  }

  add(n = 1) {
    this.points += n;
    this.timer = this.window;
    this.pendingDecay = false;
    let i = 0;
    while (i < RANKS.length - 1 && this.points >= THRESHOLDS[i + 1]) i++;
    if (i > this.rankIndex) this.rankIndex = i;
    if (this.points > this.best) this.best = this.points;
  }

  parry() {
    this.add(2);
  }

  update(dt) {
    if (this.timer > 0) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.points = 0;
        this.pendingDecay = true;
        this.decayT = 0;
      }
      return;
    }
    if (this.pendingDecay) {
      this.decayT += dt;
      if (this.decayT >= this.decay) {
        this.decayT = 0;
        if (this.rankIndex > 0) this.rankIndex--;
        else this.pendingDecay = false;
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
  }
}
