// Seeded simulation RNG (mulberry32) with snapshot / restore.
//
// Rules from the architecture (§5): every simulation random draw comes from here,
// render-only randomness (shake jitter) uses Math.random, and the state travels in
// the save so a reloaded game continues the same sequence.
//
// Snapshot the state before generating a room and restore it afterwards if the room
// must not perturb the loot sequence; the room loader does this.

export function createRng(seed = 7) {
  let origin = seed >>> 0;
  let state = origin;

  const rng = {
    get seed() { return origin; },
    next() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(a, b) { return a + (b - a) * rng.next(); },
    int(n) { return (rng.next() * n) | 0; },
    chance(p) { return rng.next() < p; },
    pick(arr) { return arr[(rng.next() * arr.length) | 0]; },
    getState() { return state; },
    setState(v) { state = v >>> 0; },
    snapshot() { return { seed: origin, state }; },
    restore(s) {
      if (!s) return;
      origin = s.seed >>> 0;
      state = s.state >>> 0;
    },
    reset() { state = origin; },
  };
  return rng;
}
