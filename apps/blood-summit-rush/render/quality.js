// Adaptive resolution: trades post-chain pixels (never gameplay) to hold the
// frame budget on weaker GPUs. Starts at the sharpest sensible ratio for the
// device and steps down only after a sustained run of slow frames, then steps
// back up after a longer stretch of healthy ones.
//
// Robustness matters more than speed here: a single shader-compile or GC hitch
// must not cost a sharpness step. The window average trims its slowest
// samples, and a short grace period (hold) is available after world rebuilds.
export class AdaptiveResolution {
  constructor({
    steps,
    onChange,
    dropFps = 55,
    raiseFps = 58,
    window = 24,
    dropCooldown = 1200,
    raiseCooldown = 7000,
    startIndex = null,
    trimSlow = 2,
  } = {}) {
    this.steps = steps?.length ? steps : [1];
    this.index =
      Number.isInteger(startIndex) && startIndex >= 0 && startIndex < this.steps.length
        ? startIndex
        : this.steps.length - 1;
    this.onChange = onChange;
    this.dropMs = 1000 / dropFps;
    this.raiseMs = 1000 / raiseFps;
    this.window = Math.max(8, window);
    this.trimSlow = Math.min(Math.max(0, trimSlow), this.window - 8);
    this.dropCooldown = dropCooldown;
    this.raiseCooldown = raiseCooldown;
    this._samples = [];
    // Start the cooldowns when the sampler is constructed so an explicit
    // lower startIndex (mobile / low-power 0.85 start) is actually observed
    // for a while instead of raising on the first healthy window.
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    this._lastChange = t0;
    this._raisedAt = -Infinity;
    this._graceUntil = -Infinity;
    this._raiseBackoff = 1; // doubles when a raise is quickly undone by a drop
    this._blockedUntil = new Map(); // step index -> timestamp after which it may be retried
    this.drops = 0;
    this.raises = 0;
  }

  get ratio() {
    return this.steps[this.index];
  }

  // Ignore frame times for a while (shader compiles, world rebuilds) so a
  // loading stall is never mistaken for a slow GPU.
  hold(ms = 1000, now = performance.now()) {
    this._graceUntil = Math.max(this._graceUntil, now + ms);
    this._samples.length = 0;
  }

  // Jump straight to a step (quality presets / resize), clearing history.
  setIndex(index, now = performance.now()) {
    const next = Math.max(0, Math.min(this.steps.length - 1, index));
    this._samples.length = 0;
    this._lastChange = now;
    if (next === this.index) return false;
    this.index = next;
    this.onChange?.(this.ratio);
    return true;
  }

  // Feed one frame's duration (ms). `now` is injectable for tests.
  sample(dtMs, now = performance.now()) {
    if (typeof document !== "undefined" && document.hidden) return;
    if (!(dtMs > 0) || dtMs > 250) return; // hitch or throttled tab, not load
    if (now < this._graceUntil) return; // just rebuilt the world / started
    this._samples.push(dtMs);
    if (this._samples.length < this.window) return;

    const sorted = this._samples.slice().sort((a, b) => a - b);
    const end = Math.max(1, sorted.length - this.trimSlow);
    let sum = 0;
    for (let i = 0; i < end; i++) sum += sorted[i];
    const avg = sum / end;
    this._samples.length = 0;

    if (avg > this.dropMs && this.index > 0 && now - this._lastChange > this.dropCooldown) {
      // A drop soon after a raise means that level was too much: wait longer
      // before trying it again so the resolution cannot ping-pong. A top step
      // that fails is blacklisted for this session (no 1.5 <-> 2.0 pumping).
      const failed = this.index;
      const soonAfterRaise = now - this._raisedAt < 8000;
      if (soonAfterRaise) this._raiseBackoff = Math.min(this._raiseBackoff * 2, 4);
      // The top step gets a long cooldown so 1.5 <-> 2.0 never pumps; a step
      // that fails right after being raised gets a shorter cooldown and is
      // retried automatically later instead of being stranded for good.
      if (failed === this.steps.length - 1) this._blockedUntil.set(failed, now + 60000);
      else if (soonAfterRaise) this._blockedUntil.set(failed, now + 20000);
      this.index--;
      this._lastChange = now;
      this.drops++;
      this.onChange?.(this.ratio);
    } else if (avg < this.raiseMs && now - this._lastChange > this.raiseCooldown * this._raiseBackoff) {
      let next = this.index + 1;
      while (next < this.steps.length && (this._blockedUntil.get(next) || 0) > now) next++;
      if (next < this.steps.length) {
        this.index = next;
        this._lastChange = now;
        this._raisedAt = now;
        this.raises++;
        this.onChange?.(this.ratio);
      }
    }
  }
}
