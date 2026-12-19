// SB-004 owns this file. Contract: docs/skybound-design.md
// PLACEHOLDER — SB-004 replaces with pooled particles/debris/shockwaves + synth Sound.
export class FX {
  constructor(scene, camera) { this.scene = scene; this.camera = camera; this.shakeAmt = 0; }
  burst(pos, colorHex, n = 24, speed = 8) {}
  shockwave(pos, colorHex) {}
  kick(amount) { this.shakeAmt = Math.min(1, this.shakeAmt + amount); }
  speedFov(s) { return 62 + s * 16; }
  update(dt) { this.shakeAmt *= Math.max(0, 1 - 5 * dt); }
}
export class Sound {
  constructor() { this.ctx = null; this.muted = false; }
  resume() { try { this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === "suspended") this.ctx.resume(); } catch {} }
  setMuted(b) { this.muted = b; }
  pickup(step = 1) {} smash() {} dash() {} rescue() {} ui() {} gameOver() {}
}
