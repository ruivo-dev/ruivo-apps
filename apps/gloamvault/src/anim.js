// Procedural animation layer. The sprites are single-frame procedural
// textures, so life comes from transform animation (squash/stretch, lean,
// wind-up) plus particles - no sprite sheets required.

import { audio } from "./audio.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const easeOut = (t) => 1 - (1 - t) ** 3;

export class HeroAnimator {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.sprite = player.sprite;
    this.stride = 0;
    this.lastStep = 0;
    this.attackAt = -1e9;
    this.attackDir = 0;
    this.dashAt = -1e9;
    this.hurtAt = -1e9;
  }

  onAttack(angle) {
    this.attackAt = this.scene.time.now;
    this.attackDir = angle;
  }

  onDash() {
    this.dashAt = this.scene.time.now;
  }

  onHurt() {
    this.hurtAt = this.scene.time.now;
  }

  update(dt, now, moving) {
    const s = this.sprite;
    if (!s.active) return;
    let sx = 1;
    let sy = 1;
    let angle = 0;

    const breathe = Math.sin(now / 420) * 0.022;

    if (moving) {
      this.stride += dt / 85;
      const bounce = Math.sin(this.stride);
      sx *= 1 + bounce * 0.055;
      sy *= 1 - bounce * 0.055;
      angle += bounce * 2.6;
      const step = Math.floor(this.stride / Math.PI);
      if (step !== this.lastStep) {
        this.lastStep = step;
        this.stepDust();
      }
    } else {
      sy *= 1 + breathe;
      sx *= 1 - breathe * 0.6;
      angle += Math.sin(now / 900) * 1.3;
    }

    // Attack: wind-up -> strike -> settle.
    const at = now - this.attackAt;
    if (at < 330) {
      const dir = Math.cos(this.attackDir) >= 0 ? 1 : -1;
      if (at < 90) {
        const k = at / 90;
        sx *= 1 - 0.12 * k;
        sy *= 1 + 0.1 * k;
        angle -= dir * 8 * k;
      } else if (at < 175) {
        const k = (at - 90) / 85;
        sx *= 1 + 0.2 * k;
        sy *= 1 - 0.11 * k;
        angle += dir * 15 * k;
      } else {
        const k = 1 - easeOut((at - 175) / 155);
        sx *= 1 + 0.2 * k;
        sy *= 1 - 0.11 * k;
        angle += dir * 15 * k;
      }
    }

    // Dash: stretch along the dash direction.
    const dAt = now - this.dashAt;
    if (dAt < 190) {
      const k = 1 - dAt / 190;
      const dx = Math.abs(this.player.dashDir?.x ?? 1);
      sx *= 1 + 0.28 * k * (0.4 + (1 - dx) * 0.6);
      sy *= 1 + 0.28 * k * (0.4 + dx * 0.6);
    }

    // Hurt: quick wobble.
    const hAt = now - this.hurtAt;
    if (hAt < 260) {
      const k = 1 - hAt / 260;
      angle += Math.sin(hAt / 22) * 9 * k;
    }

    s.setScale(sx, sy);
    s.setAngle(clamp(angle, -18, 18));
  }

  stepDust() {
    const p = this.player;
    const dust = this.scene.add
      .image(p.x, p.y + 13, "spark")
      .setTint(0x8fa0b8)
      .setAlpha(0.3)
      .setScale(2.4)
      .setDepth(5)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: dust,
      alpha: 0,
      scale: 0.7,
      y: dust.y + 7,
      duration: 380,
      ease: "Cubic.easeOut",
      onComplete: () => dust.destroy(),
    });
  }
}

// Per-enemy procedural animation: locomotion squash, lean, attack wind-ups
// and the bomber's fuse. Called from GameScene's update loop.
export function animateEnemy(scene, e, now) {
  if (e.dead || !e.sprite?.active) return;
  const v = e.sprite.body?.velocity;
  const speed = v ? Math.hypot(v.x, v.y) : 0;
  if (e.animSeed === undefined) e.animSeed = Math.random() * 10;
  const seed = e.animSeed;

  let sx = 1;
  let sy = 1;
  let angle = 0;

  const moveK = clamp(speed / 120, 0, 1);
  const phase = now / 165 + seed;
  sx *= 1 + Math.sin(phase) * 0.055 * moveK;
  sy *= 1 - Math.sin(phase) * 0.055 * moveK;
  angle += clamp((v?.x ?? 0) / 55, -6, 6);

  if (speed < 12) {
    sy *= 1 + Math.sin(now / 520 + seed) * 0.03;
    sx *= 1 - Math.sin(now / 520 + seed) * 0.018;
  }

  // Ranged wind-up: swell just before the shot.
  let wind = 0;
  if (e.def.behavior === "kite") {
    wind = clamp(1 - (e.nextShootAt - now) / 260, 0, 1);
    if (wind > 0) {
      sy *= 1 + wind * 0.2;
      sx *= 1 + wind * 0.14;
    }
  }

  // Brute slam wind-up.
  if (e.def.behavior === "brute") {
    wind = Math.max(wind, clamp(1 - (e.nextSlamAt - now) / 420, 0, 1));
    if (wind > 0 && speed < 60) {
      sy *= 1 + wind * 0.24;
      sx *= 1 + wind * 0.18;
    }
  }

  // The glint is the tell: a bright spark + chime just before the blow.
  if (wind > 0.65 && now > (e.glintAt ?? 0)) {
    e.glintAt = now + 1400;
    const glint = scene.add
      .image(e.x, e.y - (e.def.radius ?? 12) - 6, "spark")
      .setDepth(16)
      .setTint(0xfff3c4)
      .setScale(2.2)
      .setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({
      targets: glint,
      scale: 0.4,
      alpha: 0,
      duration: 260,
      ease: "Cubic.easeOut",
      onComplete: () => glint.destroy(),
    });
    audio.play("tell");
  }

  // Bomber fuse panic.
  if (e.fuseAt) {
    const k = Math.abs(Math.sin(now / 45));
    sx *= 1 + k * 0.18;
    sy *= 1 + k * 0.18;
  }

  // Boss breathing menace.
  if (e.boss) {
    sy *= 1 + Math.sin(now / 360) * 0.035;
    sx *= 1 - Math.sin(now / 360) * 0.025;
  }

  // Hit reaction: a short punch and wobble on the struck frame.
  const hitK = 1 - Math.min(1, (now - (e.hitAt ?? -1e9)) / 150);
  if (hitK > 0) {
    sx *= 1 + hitK * 0.24;
    sy *= 1 - hitK * 0.12;
    angle += Math.sin(now / 20) * 9 * hitK;
  }

  e.sprite.setScale(sx, sy);
  e.sprite.setAngle(clamp(angle, -14, 14));
}
