// Style rank: a DMC-style letter that climbs as you keep doing varied,
// impressive things and decays when you coast. It rewards variety instead of
// one repeated action.
const RANKS = [
  { id: "D", min: 0 },
  { id: "C", min: 120 },
  { id: "B", min: 300 },
  { id: "A", min: 550 },
  { id: "S", min: 850 },
];
const MAX_STYLE = 1000;
const DECAY = 7; // points lost per second while flying
const RECENT = 8; // events remembered for the variety penalty

export class StyleRank {
  constructor() {
    this.score = 0;
    this.index = 0;
    this._recent = [];
  }

  get rank() {
    return RANKS[this.index];
  }

  // Progress toward the next rank (0..1), or 1 at S.
  get pct() {
    const next = RANKS[this.index + 1];
    if (!next) return 1;
    const span = next.min - this.rank.min;
    return Math.max(0, Math.min(1, (this.score - this.rank.min) / span));
  }

  reset() {
    this.score = 0;
    this.index = 0;
    this._recent = [];
  }

  // Add style for an event type. Repeating the same type soon gives less.
  add(type, amount) {
    const repeats = this._recent.filter((t) => t === type).length;
    const gain = amount / (1 + repeats * 0.3);
    this._recent.push(type);
    if (this._recent.length > RECENT) this._recent.shift();
    this.score = Math.min(MAX_STYLE, this.score + gain);
    const before = this.index;
    this.#sync();
    return { gain, rankedUp: this.index > before, rank: this.rank };
  }

  update(dt) {
    if (dt <= 0) return;
    this.score = Math.max(0, this.score - DECAY * dt);
    this.#sync();
  }

  #sync() {
    let i = 0;
    while (i + 1 < RANKS.length && this.score >= RANKS[i + 1].min) i++;
    this.index = i;
  }
}
