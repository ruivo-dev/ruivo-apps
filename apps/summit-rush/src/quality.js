// Adaptive resolution: trades post-chain pixels (never gameplay) to hold the
// frame budget on weaker GPUs. Starts at the sharpest ratio for the device and
// steps down only after sustained slow frames, then steps back up after a
// longer stretch of healthy ones. Hysteresis plus cooldowns stop oscillation.
export class AdaptiveResolution {
  constructor({
    steps,
    onChange,
    dropFps = 55,
    raiseFps = 58,
    window = 32,
    dropCooldown = 1200,
    raiseCooldown = 7000,
  } = {}) {
    this.steps = steps?.length ? steps : [1];
    this.index = this.steps.length - 1;
    this.onChange = onChange;
    this.dropMs = 1000 / dropFps;
    this.raiseMs = 1000 / raiseFps;
    this.window = window;
    this.dropCooldown = dropCooldown;
    this.raiseCooldown = raiseCooldown;
    this._acc = 0;
    this._n = 0;
    this._lastChange = -Infinity;
    this._raisedAt = -Infinity;
    this._raiseBackoff = 1; // doubles when a raise is quickly undone by a drop
    this.drops = 0;
    this.raises = 0;
  }

  get ratio() {
    return this.steps[this.index];
  }

  // Feed one frame's duration (ms). `now` is injectable for tests.
  sample(dtMs, now = performance.now()) {
    if (typeof document !== "undefined" && document.hidden) return;
    if (!(dtMs > 0) || dtMs > 250) return; // hitch or throttled tab, not load
    this._acc += dtMs;
    this._n++;
    if (this._n < this.window) return;

    const avg = this._acc / this._n;
    this._acc = 0;
    this._n = 0;

    if (avg > this.dropMs && this.index > 0 && now - this._lastChange > this.dropCooldown) {
      // A drop soon after a raise means that level was too much: wait longer
      // before trying it again so the resolution cannot ping-pong.
      if (now - this._raisedAt < 6000) this._raiseBackoff = Math.min(this._raiseBackoff * 2, 8);
      this.index--;
      this._lastChange = now;
      this.drops++;
      this.onChange?.(this.ratio);
    } else if (
      avg < this.raiseMs &&
      this.index < this.steps.length - 1 &&
      now - this._lastChange > this.raiseCooldown * this._raiseBackoff
    ) {
      this.index++;
      this._lastChange = now;
      this._raisedAt = now;
      this.raises++;
      this.onChange?.(this.ratio);
    }
  }
}
