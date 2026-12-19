// The player avatar: stats, auto-attack, dash and class ability.

import { audio } from "./audio.js";
import { HeroAnimator } from "./anim.js";
import { applyMeta } from "./meta.js";

const angleTo = (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1);

export class Player {
  constructor(scene, cls, x, y) {
    this.scene = scene;
    this.cls = cls;
    this.dead = false;

    this.sprite = scene.physics.add.sprite(x, y, `hero-${cls.id}-idle-0`);
    this.sprite.setDepth(10);
    this.sprite.setCollideWorldBounds(true);
    const bodyR = 12;
    this.sprite.body.setCircle(
      bodyR,
      this.sprite.width / 2 - bodyR,
      this.sprite.height / 2 - bodyR,
    );
    this.sprite.setData("ref", this);

    this.shadow = scene.add
      .image(x, y + 14, "shadow")
      .setDepth(4)
      .setAlpha(0.5)
      .setScale(0.9, 0.9);
    this.animator = new HeroAnimator(scene, this);

    this.stats = {
      maxHp: cls.hp,
      hp: cls.hp,
      speed: cls.speed,
      damage: cls.damage,
      attackRate: cls.attackRate,
      range: cls.range,
      critChance: cls.base.critChance ?? 0.05,
      critMult: 1.8,
      projectiles: 1,
      pierce: 0,
      lifesteal: 0,
      dashCd: cls.dashCd,
      abilityCd: cls.abilityCd,
      abilityPower: 1,
      damageReduction: cls.base.damageReduction ?? 0,
      splash: cls.base.splash ?? 0,
      burn: cls.base.burn ?? 0,
      pickupRadius: 30,
      thorns: 0,
      regen: 0,
      revives: 0,
      executioner: 0,
      resetChance: 0,
      echoChance: 0,
      overcharge: false,
    };
    // Permanent shop bonuses are baked in before the run starts.
    applyMeta(this);
    this.upgradeCounts = {};

    this.nextAttackAt = 0;
    this.dashReadyAt = 0;
    this.abilityReadyAt = 0;
    this.invulnUntil = 0;
    this.dashUntil = 0;
    this.dashDir = { x: 1, y: 0 };
    this.aimAngle = 0;
    this.lastMove = { x: 1, y: 0 };
    this.attackCount = 0;
    this.attackAnimAt = -1e9;
    this.attackFx = 0;
  }

  get x() {
    return this.sprite.x;
  }

  get y() {
    return this.sprite.y;
  }

  get radius() {
    return 12;
  }

  update(dt, now, input) {
    if (this.dead) return;
    const s = this.sprite;

    let mx = input.x;
    let my = input.y;
    const len = Math.hypot(mx, my);
    if (len > 0.01) {
      mx /= len;
      my /= len;
      this.lastMove = { x: mx, y: my };
    }

    if (now < this.dashUntil) {
      const k = (this.dashUntil - now) / 150;
      const sp = 720 * (0.55 + 0.45 * k);
      s.setVelocity(this.dashDir.x * sp, this.dashDir.y * sp);
    } else {
      const targetX = mx * this.stats.speed;
      const targetY = my * this.stats.speed;
      const rate = len > 0.01 ? 16 : 22;
      const accel = 1 - Math.exp(-rate * (dt / 1000));
      s.body.velocity.x += (targetX - s.body.velocity.x) * accel;
      s.body.velocity.y += (targetY - s.body.velocity.y) * accel;
    }

    if (this.stats.regen > 0 && this.stats.hp < this.stats.maxHp) {
      this.heal(this.stats.regen * (dt / 1000), true);
    }

    // Auto-attack the nearest enemy in range. Melee only commits when the
    // target is actually inside the cleave, not the acquisition buffer.
    if (now >= this.nextAttackAt) {
      const reach =
        this.cls.attackStyle === "melee"
          ? this.stats.range
          : this.stats.range + 40;
      const target = this.scene.nearestEnemy(s.x, s.y, reach);
      if (target) {
        this.aimAngle = angleTo(s.x, s.y, target.x, target.y);
        this.attack(now);
        this.nextAttackAt = now + 1000 / this.stats.attackRate;
      }
    }

    if (input.dash && now >= this.dashReadyAt) this.dash(now, mx, my);
    if (input.ability && now >= this.abilityReadyAt) this.ability(now);

    s.setFlipX(this.aimAngle > Math.PI / 2 || this.aimAngle < -Math.PI / 2);
    s.setAlpha(now < this.invulnUntil ? 0.55 + 0.45 * Math.sin(now / 45) : 1);
    this.shadow.setPosition(s.x, s.y + 15);
    this.shadow.setVisible(s.active);
    this.animator.update(dt, now, len > 0.01);

    const attacking = now - this.attackAnimAt < 260;
    const animKey = attacking
      ? `hero-${this.cls.id}-attack`
      : len > 0.01
        ? `hero-${this.cls.id}-walk`
        : `hero-${this.cls.id}-idle`;
    this.sprite.anims.play(animKey, true);

    this.attackFx = Math.max(0, this.attackFx - dt);
    audio.setLowHp(this.stats.hp / this.stats.maxHp < 0.25 && !this.dead);
  }

  rollDamage(base, guaranteedCrit = false) {
    const crit = guaranteedCrit || Math.random() < this.stats.critChance;
    return { amount: base * (crit ? this.stats.critMult : 1), crit };
  }

  attack(now) {
    const reach =
      this.cls.attackStyle === "melee" ? this.stats.range : this.stats.range + 40;
    const target = this.scene.nearestEnemy(
      this.sprite.x,
      this.sprite.y,
      reach,
    );
    if (!target) return;
    const angle = angleTo(this.sprite.x, this.sprite.y, target.x, target.y);
    this.aimAngle = angle;
    this.animator.onAttack(angle);
    this.attackAnimAt = this.scene.time.now;
    this.sprite.anims.play(`hero-${this.cls.id}-attack`);
    this.attackCount++;
    const guaranteed = this.stats.overcharge && this.attackCount % 6 === 0;

    if (this.cls.attackStyle === "melee") this.meleeAttack(angle, guaranteed);
    else this.rangedAttack(angle, guaranteed);

    if (this.stats.echoChance > 0 && Math.random() < this.stats.echoChance) {
      this.scene.time.delayedCall(90, () => {
        if (this.dead) return;
        if (this.cls.attackStyle === "melee") this.meleeAttack(angle, false);
        else this.rangedAttack(angle, false);
      });
    }
  }

  meleeAttack(angle, guaranteedCrit) {
    const { x, y } = this.sprite;
    for (const e of [...this.scene.enemies]) {
      if (e.dead) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > this.stats.range + e.radius) continue;
      const diff = Math.abs(
        Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - angle),
      );
      if (diff > this.cls.arc / 2) continue;
      const { amount, crit } = this.rollDamage(this.stats.damage, guaranteedCrit);
      this.scene.damageEnemy(e, amount, {
        crit,
        knockback: 210,
        from: this,
      });
    }
    this.scene.meleeArc(x, y, angle, this.stats.range, this.cls.arc, this.cls.color);
    audio.play("slash");
    this.scene.shake(45, 0.002);
  }

  rangedAttack(angle, guaranteedCrit) {
    const n = Math.max(1, Math.round(this.stats.projectiles));
    const spread = 0.14;
    for (let i = 0; i < n; i++) {
      const offset = (i - (n - 1) / 2) * spread;
      const { amount, crit } = this.rollDamage(this.stats.damage, guaranteedCrit);
      this.scene.firePlayerBolt({
        x: this.sprite.x,
        y: this.sprite.y,
        angle: angle + offset,
        speed: this.cls.projectileSpeed,
        damage: amount,
        crit,
        pierce: this.stats.pierce,
        homing: this.cls.attackStyle === "homing",
        splash: this.stats.splash,
        burn: this.stats.burn,
        tint: this.cls.color,
        scale: this.cls.attackStyle === "homing" ? 1.3 : 1,
      });
    }
    audio.play(this.cls.attackStyle === "homing" ? "ember" : "shoot");
  }

  dash(now, mx, my) {
    const hasInput = mx !== 0 || my !== 0;
    let dx = hasInput ? mx : this.lastMove.x;
    let dy = hasInput ? my : this.lastMove.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    this.dashDir = { x: dx, y: dy };
    this.dashUntil = now + 150;
    this.invulnUntil = Math.max(this.invulnUntil, now + 230);
    this.dashReadyAt = now + this.stats.dashCd;
    audio.play("dash");
    this.animator.onDash();
    this.scene.dashTrail(this);
  }

  ability(now) {
    const power = this.stats.abilityPower;
    const target = this.scene.nearestEnemy(this.sprite.x, this.sprite.y, 600);
    const angle = target
      ? angleTo(this.sprite.x, this.sprite.y, target.x, target.y)
      : this.aimAngle;

    if (this.cls.id === "warden") {
      this.scene.aoeAt(
        this.sprite.x,
        this.sprite.y,
        170,
        this.stats.damage * 2.2 * power,
        { stun: 1000, color: this.cls.color, knockback: 280 },
      );
    } else if (this.cls.id === "strider") {
      for (let i = 0; i < 7; i++) {
        this.scene.firePlayerBolt({
          x: this.sprite.x,
          y: this.sprite.y,
          angle: angle + (i - 3) * 0.17,
          speed: 720,
          damage: this.stats.damage * 0.8 * power,
          pierce: this.stats.pierce + 2,
          tint: this.cls.color,
          scale: 1.1,
        });
      }
    } else {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        this.scene.firePlayerBolt({
          x: this.sprite.x,
          y: this.sprite.y,
          angle: a,
          speed: 380,
          damage: this.stats.damage * 0.55 * power,
          pierce: 1,
          burn: this.stats.burn * 2,
          splash: this.stats.splash,
          tint: this.cls.color,
          scale: 1.15,
        });
      }
    }
    audio.play(`ability-${this.cls.id}`);
    this.scene.ringBurst(this.sprite.x, this.sprite.y, this.cls.color);
    this.abilityReadyAt = now + this.stats.abilityCd;
  }

  takeDamage(amount, source = null) {
    const now = this.scene.time.now;
    if (this.dead || now < this.invulnUntil) return false;
    const dmg = Math.max(1, amount * (1 - this.stats.damageReduction));
    this.stats.hp -= dmg;
    this.invulnUntil = now + 650;
    this.animator.onHurt();
    this.scene.onPlayerHurt?.();
    this.scene.cameras.main.shake(120, 0.006);
    this.scene.cameras.main.flash(110, 130, 20, 30);
    audio.play("hurt");
    this.scene.damageText(this.sprite.x, this.sprite.y - 22, `-${Math.round(dmg)}`, "#ef4444", 15);
    if (source && this.stats.thorns > 0) {
      this.scene.damageEnemy(source, this.stats.thorns, { crit: false });
    }
    if (this.stats.hp <= 0) {
      if (this.stats.revives > 0) {
        this.stats.revives--;
        this.stats.hp = this.stats.maxHp * 0.5;
        this.invulnUntil = now + 2200;
        this.scene.ringBurst(this.sprite.x, this.sprite.y, 0xffb454);
        this.scene.toast("Phoenix Feather burns again");
        audio.play("upgrade");
      } else {
        this.stats.hp = 0;
        this.dead = true;
        audio.setLowHp(false);
        this.scene.onPlayerDeath();
      }
    }
    this.scene.emitHud();
    return true;
  }

  heal(amount, silent = false) {
    if (this.dead) return;
    const before = this.stats.hp;
    this.stats.hp = Math.min(this.stats.maxHp, this.stats.hp + amount);
    if (!silent && this.stats.hp > before) {
      this.scene.damageText(this.sprite.x, this.sprite.y - 22, `+${Math.round(this.stats.hp - before)}`, "#5eead4", 14);
    }
    this.scene.emitHud();
  }

  applyUpgrade(upg) {
    upg.apply(this);
    this.upgradeCounts[upg.id] = (this.upgradeCounts[upg.id] ?? 0) + 1;
    this.scene.emitHud();
  }

  destroy() {
    this.shadow.destroy();
    this.sprite.destroy();
  }
}
