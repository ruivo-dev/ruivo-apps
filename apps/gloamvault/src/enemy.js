// Enemy entities and the Vault Sentinel boss.

import { ENEMIES, BOSS } from "./enemies.js";
import { BALANCE, VIEW } from "./config.js";
import { audio } from "./audio.js";

export class Enemy {
  constructor(scene, def, x, y, scaling = { hp: 1, damage: 1, speed: 1 }) {
    this.scene = scene;
    this.def = def;
    this.maxHp = Math.round((def.hp ?? 100) * scaling.hp);
    this.hp = this.maxHp;
    this.damage = (def.damage ?? 8) * scaling.damage;
    this.speed = (def.speed ?? 100) * scaling.speed;
    this.dead = false;
    this.boss = !!def.boss;

    this.sprite = scene.physics.add.sprite(x, y, def.tex);
    this.sprite.setDepth(8);
    this.sprite.body.setCircle(
      def.radius,
      this.sprite.width / 2 - def.radius,
      this.sprite.height / 2 - def.radius,
    );
    this.sprite.setData("ref", this);
    this.shadow = scene.add
      .image(x, y + def.radius, "shadow")
      .setDepth(4)
      .setAlpha(0.5)
      .setScale((def.radius * 2) / 44, 1);

    this.nextShootAt = scene.time.now + 600 + Math.random() * 900;
    this.nextContactAt = 0;
    this.nextSlamAt = scene.time.now + 1200;
    this.stunUntil = 0;
    this.burnUntil = 0;
    this.burnDamage = 0;
    this.burnNextTick = 0;
    this.fuseAt = 0;
  }

  get x() {
    return this.sprite.x;
  }

  get y() {
    return this.sprite.y;
  }

  get radius() {
    return this.def.radius;
  }

  update(dt, now, player) {
    if (this.dead || !this.sprite.active) return;
    this.shadow.setPosition(this.x, this.y + this.def.radius);

    if (now < this.stunUntil) {
      this.sprite.setVelocity(0, 0);
      return;
    }

    if (this.burnUntil > now && now >= this.burnNextTick) {
      this.burnNextTick = now + 450;
      this.takeDamage(this.burnDamage, { silent: true, noKnockback: true });
      if (this.dead) return;
    }

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;

    switch (this.def.behavior) {
      case "kite":
        this.kite(dx, dy, dist, now, player);
        break;
      case "bomber":
        this.bomber(dx, dy, dist, now, player);
        break;
      case "brute":
        this.brute(dx, dy, dist, now, player);
        break;
      default:
        this.chase(dx, dy, dist);
        break;
    }
  }

  chase(dx, dy, dist) {
    this.sprite.setVelocity((dx / dist) * this.speed, (dy / dist) * this.speed);
  }

  kite(dx, dy, dist, now, player) {
    if (dist < 210) {
      this.sprite.setVelocity((-dx / dist) * this.speed, (-dy / dist) * this.speed);
    } else if (dist > 310) {
      this.sprite.setVelocity((dx / dist) * this.speed, (dy / dist) * this.speed);
    } else {
      this.sprite.setVelocity((-dy / dist) * this.speed * 0.6, (dx / dist) * this.speed * 0.6);
    }
    if (now >= this.nextShootAt) {
      this.nextShootAt = now + (this.def.shootCd ?? 1700);
      this.scene.fireEnemyBolt({
        x: this.x,
        y: this.y,
        angle: Math.atan2(dy, dx),
        speed: this.def.boltSpeed ?? 230,
        damage: this.damage,
      });
    }
  }

  bomber(dx, dy, dist, now, player) {
    if (this.fuseAt) {
      this.sprite.setVelocity(0, 0);
      const blink = Math.sin(now / 40) > 0;
      this.sprite.setTint(blink ? 0xffffff : 0xff6b6b);
      if (now >= this.fuseAt) this.explode(player);
      return;
    }
    this.chase(dx, dy, dist);
    if (dist < 74) {
      this.fuseAt = now + 780;
      this.scene.damageText(this.x, this.y - 26, "!", "#fb923c", 20);
      audio.play("hit");
    }
  }

  explode(player) {
    if (this.dead) return;
    const radius = 96;
    this.scene.burst(this.x, this.y, 0xfb923c, 26);
    this.scene.ringBurst(this.x, this.y, 0xfb923c);
    this.scene.explosionCircle(this.x, this.y, radius, 0xfb923c);
    this.scene.shake(180, 0.009);
    audio.play("kill");
    const dist = Math.hypot(player.x - this.x, player.y - this.y);
    if (dist < radius + player.radius) player.takeDamage(this.damage * 1.6, this);
    this.die(true);
  }

  brute(dx, dy, dist, now, player) {
    this.chase(dx, dy, dist);
    if (dist < 150 && now >= this.nextSlamAt) {
      this.nextSlamAt = now + 3200;
      this.sprite.setVelocity(0, 0);
      this.scene.telegraphCircle(this.x, this.y, 128, 620, () => {
        if (this.dead) return;
        this.scene.explosionCircle(this.x, this.y, 128, 0xef4444);
        this.scene.shake(160, 0.008);
        audio.play("hit");
        const d = Math.hypot(player.x - this.x, player.y - this.y);
        if (d < 128 + player.radius) player.takeDamage(this.damage * 1.5, this);
      });
    }
  }

  touchPlayer(player) {
    const now = this.scene.time.now;
    if (this.dead || now < this.nextContactAt) return;
    this.nextContactAt = now + 650;
    player.takeDamage(this.damage, this);
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    player.sprite.body.velocity.x += (dx / d) * 160;
    player.sprite.body.velocity.y += (dy / d) * 160;
  }

  takeDamage(amount, { crit = false, silent = false, noKnockback = false, knockback = 0 } = {}) {
    if (this.dead) return;
    this.hp -= amount;
    this.flash();
    if (!silent) {
      this.scene.damageText(
        this.x + (Math.random() * 14 - 7),
        this.y - this.def.radius - 6,
        `${Math.round(amount)}`,
        crit ? "#ffb454" : "#e8eef9",
        crit ? 17 : 13,
      );
    }
    if (crit) audio.play("crit");
    if (!noKnockback && knockback && this.def.behavior !== "boss") {
      const p = this.scene.player;
      const dx = this.x - p.x;
      const dy = this.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      this.sprite.body.velocity.x += (dx / d) * knockback;
      this.sprite.body.velocity.y += (dy / d) * knockback;
      this.stunUntil = this.scene.time.now + 130;
    }
    if (this.boss) this.scene.emitBoss();
    if (this.hp <= 0) this.die(true);
  }

  flash() {
    this.sprite.setTint(0xffffff);
    this.sprite.setTintMode(Phaser.TintModes.FILL);
    this.scene.time.delayedCall(60, () => {
      if (this.sprite.active) {
        this.sprite.clearTint();
        this.sprite.setTintMode(Phaser.TintModes.MULTIPLY);
      }
    });
  }

  applyBurn(damage, duration = 2600) {
    this.burnDamage = Math.max(this.burnDamage, damage);
    this.burnUntil = Math.max(this.burnUntil, this.scene.time.now + duration);
    if (!this.burnNextTick) this.burnNextTick = this.scene.time.now + 200;
  }

  die(byPlayer = true) {
    if (this.dead) return;
    this.dead = true;
    const x = this.x;
    const y = this.y;
    this.scene.burst(x, y, this.def.color ?? 0xa78bfa, this.boss ? 60 : 16);
    audio.play(this.boss ? "bossdown" : "kill");
    this.shadow.destroy();
    this.sprite.destroy();
    this.scene.removeEnemy(this, byPlayer, x, y);
  }
}

export class Boss extends Enemy {
  constructor(scene, floor) {
    const hp = BALANCE.bossHealth(floor);
    super(
      scene,
      BOSS,
      VIEW.width / 2,
      150,
      { hp: hp / (BOSS.hp ?? 100), damage: BALANCE.bossDamage(floor), speed: 1 },
    );
    this.maxHp = Math.round(hp);
    this.hp = this.maxHp;
    this.damage = 14 * BALANCE.bossDamage(floor);
    this.speed = 64;
    this.floor = floor;
    this.phase = 1;
    this.nextRadialAt = scene.time.now + 1200;
    this.nextAimedAt = scene.time.now + 2200;
    this.nextSummonAt = scene.time.now + 3000;
    this.nextChargeAt = scene.time.now + 5000;
    this.charging = false;
    this.sprite.setDepth(9);
    this.sprite.setScale(1);
    this.shadow.setScale(1.6, 1.2);
    scene.emitBoss();
  }

  update(dt, now, player) {
    if (this.dead) return;
    this.shadow.setPosition(this.x, this.y + 40);

    if (this.charging) {
      this.sprite.setVelocity(this.chargeDir.x * 430, this.chargeDir.y * 430);
      if (now >= this.chargeUntil) {
        this.charging = false;
        this.sprite.setVelocity(0, 0);
        this.nextChargeAt = now + 5000;
      }
      return;
    }

    const hpFrac = this.hp / this.maxHp;
    if (hpFrac < 0.3 && this.phase < 3) {
      this.phase = 3;
      this.scene.toast("The Sentinel enrages");
      this.scene.shake(300, 0.012);
      audio.play("boss");
    } else if (hpFrac < 0.65 && this.phase < 2) {
      this.phase = 2;
      this.scene.toast("The Sentinel stirs");
      audio.play("boss");
    }

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist > 190) {
      this.sprite.setVelocity((dx / dist) * this.speed, (dy / dist) * this.speed);
    } else {
      this.sprite.setVelocity((-dy / dist) * this.speed * 0.5, (dx / dist) * this.speed * 0.5);
    }

    const radialCd = this.phase === 3 ? 1500 : this.phase === 2 ? 1900 : 2500;
    if (now >= this.nextRadialAt) {
      this.nextRadialAt = now + radialCd;
      const count = this.phase === 3 ? 16 : this.phase === 2 ? 12 : 10;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + now / 4000;
        this.scene.fireEnemyBolt({
          x: this.x,
          y: this.y,
          angle: a,
          speed: 185,
          damage: this.damage * 0.7,
          tint: 0xa78bfa,
        });
      }
      audio.play("shoot");
    }

    if (now >= this.nextAimedAt) {
      this.nextAimedAt = now + (this.phase === 3 ? 1600 : 2400);
      const base = Math.atan2(dy, dx);
      for (let i = -1; i <= 1; i++) {
        this.scene.fireEnemyBolt({
          x: this.x,
          y: this.y,
          angle: base + i * 0.16,
          speed: 260,
          damage: this.damage * 0.8,
          tint: 0xf472b6,
          scale: 1.2,
        });
      }
    }

    if (this.phase >= 2 && now >= this.nextSummonAt) {
      this.nextSummonAt = now + 8000;
      this.scene.summonShades(3);
    }

    if (this.phase === 3 && now >= this.nextChargeAt) {
      this.nextChargeAt = now + 5000;
      this.chargeDir = { x: dx / dist, y: dy / dist };
      this.chargeUntil = now + 420;
      this.charging = true;
      this.scene.telegraphCircle(this.x, this.y, 40, 380, () => {});
      audio.play("boss");
    }
  }

  takeDamage(amount, opts = {}) {
    super.takeDamage(amount, { ...opts, noKnockback: true });
  }
}

export function scaleForFloor(floor, depth) {
  return {
    hp: BALANCE.enemyHealth(floor, depth),
    damage: BALANCE.enemyDamage(floor, depth),
    speed: BALANCE.enemySpeed(floor),
  };
}

export { ENEMIES };
