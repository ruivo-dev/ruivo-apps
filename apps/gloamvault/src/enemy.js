// Enemy entities: archetype behaviors, elite affixes and the phased bosses.

import { ENEMIES, AFFIXES, bossForFloor } from "./enemies.js";
import { BALANCE, VIEW, PLAY, FONT } from "./config.js";
import { audio } from "./audio.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A beam telegraph for line attacks (charges, aimed volleys).
function telegraphLine(scene, x, y, angle, length, width, duration, color = 0xef4444) {
  const g = scene.add
    .graphics()
    .setDepth(5)
    .setPosition(x, y)
    .setRotation(angle)
    .setBlendMode(Phaser.BlendModes.ADD);
  g.fillStyle(color, 0.12);
  g.fillRect(0, -width / 2, length, width);
  g.lineStyle(2, color, 0.7);
  g.strokeRect(0, -width / 2, length, width);
  g.setScale(0.15, 1);
  scene.tweens.add({
    targets: g,
    scaleX: 1,
    duration,
    ease: "Sine.easeIn",
    onComplete: () => g.destroy(),
  });
  return g;
}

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
    this.sprite.setDepth(this.boss ? 9 : 8);
    this.sprite.setCollideWorldBounds(true);
    this.sprite.body.setCircle(
      def.radius,
      this.sprite.width / 2 - def.radius,
      this.sprite.height / 2 - def.radius,
    );
    this.sprite.setData("ref", this);
    if (scene.anims.exists(`mon-${def.tex}`)) this.sprite.play(`mon-${def.tex}`);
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
    this.contactMult = 1;

    // Archetype state
    this.chargeState = "idle";
    this.nextChargeAt = scene.time.now + 900;
    this.nextBlinkAt = scene.time.now + 2500;
    this.motes = [];

    // Affix state
    this.affix = null;
    this.affixDef = null;
    this.aura = null;
    this.shield = 0;
    this.shieldMax = 0;
    this.shieldRing = null;
    this.shieldRegenAt = 0;
    this.enraged = false;

    this.sprite.once("destroy", () => this.destroyAffixFx());
    this.rollAffix();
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

  // ------------------------------------------------------------------
  // Elite affixes
  // ------------------------------------------------------------------
  rollAffix() {
    const scene = this.scene;
    const def = this.def;
    if (def.affixable === false || def.boss || !scene.currentRoom) return;
    const room = scene.currentRoom;

    let chance = 0;
    if (room.type === "elite") chance = def.elite ? 1 : 0.45;
    else if (room.type === "combat" && (scene.dungeonFloor ?? 1) >= 3) chance = 0.08;
    // Deeper rooms bite harder: the affix odds climb with depth, which is the
    // rising half of the floor's sawtooth (reward rooms have no enemies).
    if (chance > 0 && chance < 1) {
      chance *= 1 + Math.min(0.15, 0.02 * (room.depth ?? 0));
    }
    if (chance <= 0 || Math.random() >= chance) return;

    // At most two affixed enemies per room; the counter resets with the room.
    if (scene._affixRoom !== room) {
      scene._affixRoom = room;
      scene._affixCount = 0;
    }
    if ((scene._affixCount ?? 0) >= 2) return;
    scene._affixCount = (scene._affixCount ?? 0) + 1;

    const keys = Object.keys(AFFIXES);
    this.grantAffix(keys[Math.floor(Math.random() * keys.length)]);
  }

  grantAffix(id) {
    const aff = AFFIXES[id];
    if (!aff) return;
    this.affix = id;
    this.affixDef = aff;
    this.maxHp = Math.round(this.maxHp * 1.1);
    this.hp = this.maxHp;
    // Affixed enemies count as elites for loot: more gloam, better heart odds.
    this.def = {
      ...this.def,
      elite: true,
      gloam: Math.min(8, (this.def.gloam ?? 1) + aff.reward),
    };

    this.aura = this.scene.add
      .image(this.x, this.y, "glow")
      .setDepth(7)
      .setTint(aff.color)
      .setAlpha(0.3)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale((this.def.radius * 3.2) / 128);

    if (id === "shielded") {
      this.shieldMax = Math.round(this.maxHp * 0.4);
      this.shield = this.shieldMax;
      this.makeShieldRing();
    }

    this.scene.damageText(
      this.x,
      this.y - this.def.radius - 12,
      aff.name.toUpperCase(),
      aff.css,
      11,
    );
  }

  makeShieldRing() {
    this.shieldRing?.destroy();
    this.shieldRing = this.scene.add
      .image(this.x, this.y, "affix-shield")
      .setDepth(9)
      .setTint(AFFIXES.shielded.color)
      .setAlpha(0.85)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale((this.def.radius + 8) / 25);
  }

  breakShield() {
    this.shield = 0;
    this.shieldRegenAt = this.scene.time.now + 7000;
    this.scene.burst(this.x, this.y, 0x38bdf8, 18);
    this.scene.ringBurst(this.x, this.y, 0x38bdf8);
    this.scene.damageText(
      this.x,
      this.y - this.def.radius - 16,
      "SHIELD BROKEN",
      "#38bdf8",
      11,
    );
    this.shieldRing?.destroy();
    this.shieldRing = null;
  }

  enrage() {
    this.enraged = true;
    this.speed *= 1.4;
    this.damage *= 1.3;
    this.aura?.setTint(0xef4444);
    this.scene.damageText(
      this.x,
      this.y - this.def.radius - 16,
      "ENRAGED",
      "#ef4444",
      13,
    );
    this.scene.burst(this.x, this.y, 0xef4444, 16);
    audio.play("boss");
  }

  destroyAffixFx() {
    this.aura?.destroy();
    this.aura = null;
    this.shieldRing?.destroy();
    this.shieldRing = null;
  }

  // Per-frame upkeep that must run even while stunned or casting.
  upkeep(dt, now) {
    this.shadow.setPosition(this.x, this.y + this.def.radius);

    if (this.aura) {
      this.aura.setPosition(this.x, this.y);
      const pulse = 0.2 + 0.08 * Math.sin(now / 180 + this.x * 0.01);
      this.aura.setAlpha(
        this.enraged ? 0.32 + 0.14 * Math.sin(now / 90) : pulse,
      );
    }
    if (this.shieldRing) {
      this.shieldRing.setPosition(this.x, this.y);
      this.shieldRing.rotation = now / 650;
    }
    if (
      this.affix === "shielded" &&
      this.shield <= 0 &&
      this.shieldRegenAt &&
      now >= this.shieldRegenAt
    ) {
      this.shield = Math.round(this.shieldMax * 0.5);
      this.shieldRegenAt = 0;
      this.makeShieldRing();
    }
    if (this.affix === "regenerating" && this.hp > 0 && this.hp < this.maxHp) {
      this.regenAt = this.regenAt ?? now + 1000;
      if (now >= this.regenAt) {
        this.regenAt = now + 1000;
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.04);
      }
    }
    if (
      this.affix === "enraged" &&
      !this.enraged &&
      this.hp / this.maxHp < 0.5
    ) {
      this.enrage();
    }
  }

  update(dt, now, player) {
    if (this.dead || !this.sprite.active) return;
    this.upkeep(dt, now);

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
      case "charger":
        this.charger(dx, dy, dist, now, player);
        break;
      case "wisp":
        this.wisp(dt, dx, dy, dist, now, player);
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
    // A lone kiter stops running: cornered, it holds ground inside melee
    // reach (band from the enemy definition) so the last enemy of a room can
    // always be finished by a melee class.
    const alone =
      (this.scene.enemies?.filter((e) => !e.dead).length ?? 1) <= 1;
    const min = alone ? (this.def.kiteMinLast ?? 70) : (this.def.kiteMin ?? 210);
    const max = alone ? (this.def.kiteMaxLast ?? 110) : (this.def.kiteMax ?? 310);
    if (dist < min) {
      this.sprite.setVelocity((-dx / dist) * this.speed, (-dy / dist) * this.speed);
    } else if (dist > max) {
      this.sprite.setVelocity((dx / dist) * this.speed, (dy / dist) * this.speed);
    } else if (alone) {
      this.sprite.setVelocity(0, 0);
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

  // ------------------------------------------------------------------
  // Archetypes
  // ------------------------------------------------------------------
  charger(dx, dy, dist, now, player) {
    if (this.chargeState === "windup") {
      this.sprite.setVelocity(0, 0);
      if (now >= this.chargeAt) {
        this.chargeState = "dash";
        this.chargeUntil = now + (this.def.chargeDur ?? 440);
        this.contactMult = 1.5;
        this.sprite.clearTint();
        audio.play("boss");
      }
      return;
    }

    if (this.chargeState === "dash") {
      this.sprite.setVelocity(
        this.chargeDir.x * (this.def.chargeSpeed ?? 560),
        this.chargeDir.y * (this.def.chargeSpeed ?? 560),
      );
      // Group membership clears collideWorldBounds, so walls are detected
      // by clamping against the arena rect ourselves.
      const minX = PLAY.left + this.radius;
      const maxX = PLAY.right - this.radius;
      const minY = PLAY.top + this.radius;
      const maxY = PLAY.bottom - this.radius;
      const cx = clamp(this.x, minX, maxX);
      const cy = clamp(this.y, minY, maxY);
      const hitWall = cx !== this.x || cy !== this.y;
      if (hitWall) {
        this.sprite.setPosition(cx, cy);
        this.sprite.body.reset(cx, cy);
        this.contactMult = 1;
        this.stunSelf(now, this.def.chargeStun ?? 1100);
      } else if (now >= this.chargeUntil) {
        this.contactMult = 1;
        this.chargeState = "recover";
        this.recoverUntil = now + 650;
      }
      return;
    }

    if (this.chargeState === "recover") {
      this.sprite.setVelocity(0, 0);
      if (now >= this.recoverUntil) {
        this.chargeState = "idle";
        this.nextChargeAt = now + 1400;
      }
      return;
    }

    this.chase(dx, dy, dist);
    if (dist < (this.def.chargeRange ?? 340) && now >= this.nextChargeAt) {
      this.chargeState = "windup";
      this.chargeAt = now + (this.def.chargeTelegraph ?? 520);
      this.chargeDir = { x: dx / dist, y: dy / dist };
      this.sprite.setTint(0xffc2cc);
      telegraphLine(
        this.scene,
        this.x,
        this.y,
        Math.atan2(dy, dx),
        Math.min(560, Math.max(240, dist + 120)),
        26,
        this.def.chargeTelegraph ?? 520,
        0xf43f5e,
      );
      audio.play("hit");
    }
  }

  stunSelf(now, ms) {
    this.stunUntil = now + ms;
    this.chargeState = "recover";
    this.recoverUntil = now + ms + 250;
    this.sprite.setVelocity(0, 0);
    this.sprite.setTint(0xffe4a3);
    this.scene.time.delayedCall(ms, () => {
      if (this.sprite.active) this.sprite.clearTint();
    });
    this.scene.damageText(
      this.x,
      this.y - this.def.radius - 14,
      "STUNNED",
      "#fbbf24",
      13,
    );
    this.scene.burst(this.x, this.y, 0xfbbf24, 12);
    this.scene.shake(90, 0.003);
    audio.play("hit");
  }

  wisp(dt, dx, dy, dist, now, player) {
    if (dist < 230) {
      this.sprite.setVelocity((-dx / dist) * this.speed, (-dy / dist) * this.speed);
    } else if (dist > 330) {
      this.sprite.setVelocity((dx / dist) * this.speed, (dy / dist) * this.speed);
    } else {
      this.sprite.setVelocity(
        (-dy / dist) * this.speed * 0.7,
        (dx / dist) * this.speed * 0.7,
      );
    }

    if (now >= this.nextBlinkAt) {
      this.nextBlinkAt = now + (this.def.blinkCd ?? 3800);
      if (dist > 140) this.blink(player);
    }
    if (now >= this.nextShootAt) {
      this.nextShootAt = now + (this.def.moteCd ?? 2200);
      this.fireMote(now, player);
    }
    this.steerMotes(dt, player);
  }

  blink(player) {
    const a = Math.random() * Math.PI * 2;
    const d = 165 + Math.random() * 70;
    const x = clamp(player.x + Math.cos(a) * d, PLAY.left + 30, PLAY.right - 30);
    const y = clamp(player.y + Math.sin(a) * d, PLAY.top + 30, PLAY.bottom - 30);
    this.scene.burst(this.x, this.y, 0x818cf8, 10);
    this.sprite.body.reset(x, y);
    this.scene.ringBurst(x, y, 0x818cf8);
    audio.play("dash");
  }

  // Mirrors GameScene.fireEnemyBolt but keeps a handle so the mote can home.
  fireMote(now, player) {
    const b = this.scene.enemyBolts.get(this.x, this.y, "bolt");
    if (!b) return;
    b.setActive(true).setVisible(true);
    b.setDepth(11);
    b.setTint(0x818cf8);
    b.setScale(1.15);
    b.setBlendMode(Phaser.BlendModes.ADD);
    b.body.enable = true;
    b.body.reset(this.x, this.y);
    b.body.setCircle(5, 2, 2);
    b.setData("damage", this.damage * 0.8);
    const expires = now + (this.def.moteLife ?? 3400);
    b.setData("expires", expires);
    const angle = Math.atan2(player.y - this.y, player.x - this.x);
    this.scene.physics.velocityFromRotation(
      angle,
      this.def.moteSpeed ?? 112,
      b.body.velocity,
    );
    this.motes.push({ bolt: b, expires });
    audio.play("shoot");
  }

  steerMotes(dt, player) {
    if (!this.motes.length) return;
    const turn = (this.def.moteTurn ?? 0.032) * (dt / 16.7);
    this.motes = this.motes.filter((m) => {
      const b = m.bolt;
      if (!b.active || b.getData("expires") !== m.expires) return false;
      const desired = Math.atan2(player.y - b.y, player.x - b.x);
      const current = Math.atan2(b.body.velocity.y, b.body.velocity.x);
      const next = Phaser.Math.Angle.RotateTo(current, desired, turn);
      const speed = Math.hypot(b.body.velocity.x, b.body.velocity.y) || 1;
      this.scene.physics.velocityFromRotation(next, speed, b.body.velocity);
      return true;
    });
  }

  touchPlayer(player) {
    const now = this.scene.time.now;
    if (this.dead || now < this.nextContactAt) return;
    this.nextContactAt = now + 650;
    player.takeDamage(this.damage * (this.contactMult ?? 1), this);
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    player.sprite.body.velocity.x += (dx / d) * 160;
    player.sprite.body.velocity.y += (dy / d) * 160;
  }

  takeDamage(amount, { crit = false, silent = false, noKnockback = false, knockback = 0 } = {}) {
    if (this.dead) return;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, amount);
      this.shield -= absorbed;
      amount -= absorbed;
      this.flash();
      if (!silent) {
        this.scene.damageText(
          this.x + (Math.random() * 10 - 5),
          this.y - this.def.radius - 6,
          `${Math.round(absorbed)}`,
          "#38bdf8",
          12,
        );
      }
      if (this.shield <= 0) this.breakShield();
      if (amount <= 0) return;
    }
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

    if (this.affix === "volatile") this.volatileBurst(x, y);
    if (this.def.splitInto && byPlayer) this.split(x, y);

    this.scene.burst(x, y, this.def.color ?? 0xa78bfa, this.boss ? 60 : 16);
    audio.play(this.boss ? "bossdown" : "kill");
    this.destroyAffixFx();
    this.shadow.destroy();
    this.sprite.destroy();
    this.scene.removeEnemy(this, byPlayer, x, y);
  }

  volatileBurst(x, y) {
    const radius = 92;
    this.scene.burst(x, y, 0xfb923c, 24);
    this.scene.ringBurst(x, y, 0xfb923c);
    this.scene.explosionCircle(x, y, radius, 0xfb923c);
    this.scene.shake(150, 0.007);
    const p = this.scene.player;
    if (p && !p.dead && Math.hypot(p.x - x, p.y - y) < radius + p.radius) {
      p.takeDamage(this.damage * 1.2, this);
    }
  }

  split(x, y) {
    const childDef = ENEMIES[this.def.splitInto];
    if (!childDef) return;
    const n = this.def.splitCount ?? 2;
    const scaling = scaleForFloor(
      this.scene.dungeonFloor ?? 1,
      this.scene.currentRoom?.depth ?? 1,
    );
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random();
      const cx = clamp(x + Math.cos(a) * 20, PLAY.left + 20, PLAY.right - 20);
      const cy = clamp(y + Math.sin(a) * 20, PLAY.top + 20, PLAY.bottom - 20);
      const child = new Enemy(this.scene, childDef, cx, cy, {
        hp: scaling.hp * 0.9,
        damage: scaling.damage * 0.9,
        speed: scaling.speed,
      });
      this.scene.addEnemy(child);
      this.scene.burst(cx, cy, 0xa3e635, 10);
    }
  }
}

// --------------------------------------------------------------------
// Bosses
// --------------------------------------------------------------------
export class Boss extends Enemy {
  constructor(scene, floor) {
    const def = bossForFloor(floor);
    const hp = Math.round(BALANCE.bossHealth(floor));
    super(
      scene,
      def,
      VIEW.width / 2,
      150,
      { hp: hp / (def.hp ?? 100), damage: BALANCE.bossDamage(floor), speed: 1 },
    );
    this.maxHp = hp;
    this.hp = hp;
    this.floor = floor;
    this.damage = (def.contact ?? 14) * BALANCE.bossDamage(floor);
    this.speed = (def.speed ?? 64) * BALANCE.enemySpeed(floor);
    this.phase = 1;
    this.introUntil = scene.time.now + 1400;
    this.castUntil = this.introUntil;
    this.charging = false;
    this.chargeDir = { x: 1, y: 0 };

    this.attackAt = {};
    let i = 0;
    for (const key of Object.keys(def.attacks ?? {})) {
      this.attackAt[key] = this.introUntil + 700 + i * 450;
      i++;
    }
    this.shadow.setScale(1.8, 1.25);
    this.playIntro();
  }

  playIntro() {
    const scene = this.scene;
    const def = this.def;
    scene.toast(def.intro ?? def.name);
    scene.shake(320, 0.008);
    const r = (def.hue >> 16) & 255;
    const g = (def.hue >> 8) & 255;
    const b = def.hue & 255;
    scene.cameras.main.flash(
      300,
      Math.round(r * 0.5),
      Math.round(g * 0.5),
      Math.round(b * 0.5),
    );
    scene.ringBurst(this.x, this.y, def.hue);
    scene.burst(this.x, this.y, def.hue, 30);

    // Name card in the arena, then it fades.
    const card = scene.add
      .text(this.x, this.y + 84, def.name, {
        fontFamily: FONT,
        fontSize: "20px",
        color: "#e8eef9",
        stroke: "#070b12",
        strokeThickness: 4,
        fontStyle: "bold",
      })
      .setOrigin(0.5)
      .setDepth(21)
      .setAlpha(0);
    scene.tweens.add({
      targets: card,
      alpha: 1,
      y: this.y + 70,
      duration: 240,
      hold: 820,
      yoyo: true,
      onComplete: () => card.destroy(),
    });
  }

  update(dt, now, player) {
    if (this.dead || !this.sprite.active) return;
    this.upkeep(dt, now);

    if (this.charging) {
      this.sprite.setVelocity(
        this.chargeDir.x * this.chargeSpeed,
        this.chargeDir.y * this.chargeSpeed,
      );
      const cx = clamp(this.x, PLAY.left + this.def.radius, PLAY.right - this.def.radius);
      const cy = clamp(this.y, PLAY.top + this.def.radius, PLAY.bottom - this.def.radius);
      if (cx !== this.x || cy !== this.y) {
        this.sprite.setPosition(cx, cy);
        this.sprite.body.reset(cx, cy);
        this.charging = false;
        this.castUntil = now + 420;
      } else if (now >= this.chargeUntil) {
        this.charging = false;
        this.sprite.setVelocity(0, 0);
        this.castUntil = now + 500;
      }
      return;
    }

    if (now < this.stunUntil) {
      this.sprite.setVelocity(0, 0);
      return;
    }

    this.checkPhase(now);

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;

    if (now < this.castUntil) this.sprite.setVelocity(0, 0);
    else this.move(dx, dy, dist);

    if (now < this.introUntil || now < this.castUntil) return;

    for (const [key, cfg] of Object.entries(this.def.attacks ?? {})) {
      if (this.phase < (cfg.minPhase ?? 1)) continue;
      if (now < (this.attackAt[key] ?? 0)) continue;
      const cds = cfg.cd ?? [3000];
      this.attackAt[key] = now + cds[Math.min(this.phase - 1, cds.length - 1)];
      this.cast(key, cfg);
      break;
    }
  }

  move(dx, dy, dist) {
    const style = this.def.style;
    if (style === "lumber") {
      this.sprite.setVelocity((dx / dist) * this.speed, (dy / dist) * this.speed);
    } else if (style === "drift") {
      if (dist < 230) {
        this.sprite.setVelocity((-dx / dist) * this.speed, (-dy / dist) * this.speed);
      } else if (dist > 330) {
        this.sprite.setVelocity((dx / dist) * this.speed, (dy / dist) * this.speed);
      } else {
        this.sprite.setVelocity(
          (-dy / dist) * this.speed * 0.6,
          (dx / dist) * this.speed * 0.6,
        );
      }
    } else if (dist > 190) {
      this.sprite.setVelocity((dx / dist) * this.speed, (dy / dist) * this.speed);
    } else {
      this.sprite.setVelocity(
        (-dy / dist) * this.speed * 0.5,
        (dx / dist) * this.speed * 0.5,
      );
    }
  }

  checkPhase(now) {
    const frac = this.hp / this.maxHp;
    const target = frac < 0.3 ? 3 : frac < 0.65 ? 2 : 1;
    if (target <= this.phase) return;
    this.phase = target;
    this.speed *= 1.12;
    const msg = this.def.phaseText?.[target - 2] ?? "The Sentinel enrages";
    this.scene.toast(msg);
    this.scene.shake(280, 0.011);
    this.scene.ringBurst(this.x, this.y, this.def.hue);
    this.scene.burst(this.x, this.y, this.def.hue, 26);
    this.scene.damageText(this.x, this.y - 50, `PHASE ${target}`, "#ffb454", 15);
    audio.play("boss");
    this.castUntil = Math.max(this.castUntil, now + 500);
    this.scene.emitBoss();
  }

  cast(key, cfg) {
    const now = this.scene.time.now;
    // Only one cast at a time: nudge the rest of the schedule forward.
    for (const k of Object.keys(this.attackAt)) {
      if (this.attackAt[k] < now + 500) this.attackAt[k] = now + 500;
    }
    switch (key) {
      case "radial":
        return this.castRadial(cfg, now);
      case "spiral":
        return this.castSpiral(cfg, now);
      case "aimed":
        return this.castAimed(cfg, now);
      case "slam":
        return this.castSlam(cfg, now);
      case "charge":
        return this.castCharge(cfg, now);
      case "summon":
        return this.castSummon(cfg, now);
      case "blink":
        return this.castBlink(cfg, now);
      default:
        return undefined;
    }
  }

  castRadial(cfg, now) {
    const x = this.x;
    const y = this.y;
    const wait = cfg.telegraph ?? 450;
    this.castUntil = now + wait + 220;
    this.scene.telegraphCircle(x, y, 90, wait, () => {
      if (this.dead) return;
      const counts = cfg.count ?? [10];
      const count = counts[Math.min(this.phase - 1, counts.length - 1)];
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + now / 4000;
        this.scene.fireEnemyBolt({
          x,
          y,
          angle: a,
          speed: cfg.speed ?? 185,
          damage: this.damage * 0.7,
          tint: cfg.tint ?? this.def.hue,
          scale: cfg.scale ?? 1,
        });
      }
      this.scene.ringBurst(x, y, cfg.tint ?? this.def.hue);
      audio.play("shoot");
    });
  }

  castSpiral(cfg, now) {
    this.castUntil = now + 900;
    this.scene.ringBurst(this.x, this.y, this.def.hue);
    const waves = cfg.waves ?? 3;
    const counts = cfg.count ?? [5];
    const count = counts[Math.min(this.phase - 1, counts.length - 1)];
    for (let wave = 0; wave < waves; wave++) {
      this.scene.time.delayedCall(140 + wave * 230, () => {
        if (this.dead || !this.sprite.active) return;
        const base = now / 600 + wave * 0.55;
        for (let i = 0; i < count; i++) {
          const a = base + (i / count) * Math.PI * 2;
          this.scene.fireEnemyBolt({
            x: this.x,
            y: this.y,
            angle: a,
            speed: cfg.speed ?? 190,
            damage: this.damage * 0.6,
            tint: cfg.tint ?? this.def.hue,
            scale: 1.05,
          });
        }
        audio.play("shoot");
      });
    }
  }

  castAimed(cfg, now) {
    const player = this.scene.player;
    const angle = Math.atan2(player.y - this.y, player.x - this.x);
    const wait = cfg.telegraph ?? 400;
    this.castUntil = now + wait + 180;
    telegraphLine(
      this.scene,
      this.x,
      this.y,
      angle,
      620,
      26,
      wait,
      cfg.tint ?? this.def.hue,
    );
    this.scene.time.delayedCall(wait, () => {
      if (this.dead || !this.sprite.active) return;
      const volley = cfg.volley ?? 3;
      for (let i = -(volley - 1) / 2; i <= (volley - 1) / 2; i++) {
        this.scene.fireEnemyBolt({
          x: this.x,
          y: this.y,
          angle: angle + i * (cfg.spread ?? 0.16),
          speed: cfg.speed ?? 250,
          damage: this.damage * 0.8,
          tint: cfg.tint ?? this.def.hue,
          scale: 1.15,
        });
      }
      audio.play("shoot");
    });
  }

  castSlam(cfg, now) {
    const player = this.scene.player;
    const tx = player.x;
    const ty = player.y;
    const radius = cfg.radius ?? 120;
    const wait = cfg.telegraph ?? 700;
    this.castUntil = now + wait + 220;
    this.scene.telegraphCircle(tx, ty, radius, wait, () => {
      if (this.dead) return;
      this.scene.explosionCircle(tx, ty, radius, this.def.hue);
      this.scene.burst(tx, ty, this.def.hue, 24);
      this.scene.shake(160, 0.009);
      audio.play("hit");
      const p = this.scene.player;
      if (p && !p.dead && Math.hypot(p.x - tx, p.y - ty) < radius + p.radius) {
        p.takeDamage(this.damage * 1.25, this);
      }
    });
  }

  castCharge(cfg, now) {
    const player = this.scene.player;
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const dir = { x: dx / d, y: dy / d };
    const wait = cfg.telegraph ?? 480;
    this.castUntil = now + wait + (cfg.duration ?? 420) + 420;
    telegraphLine(
      this.scene,
      this.x,
      this.y,
      Math.atan2(dy, dx),
      540,
      34,
      wait,
      this.def.hue,
    );
    this.scene.time.delayedCall(wait, () => {
      if (this.dead || !this.sprite.active) return;
      this.chargeDir = dir;
      this.chargeSpeed = cfg.speed ?? 430;
      this.chargeUntil = this.scene.time.now + (cfg.duration ?? 420);
      this.charging = true;
      audio.play("boss");
    });
  }

  castSummon(cfg, now) {
    this.castUntil = now + 800;
    const mob = ENEMIES[cfg.mob] ?? ENEMIES.shade;
    const n = cfg.count ?? 3;
    this.scene.ringBurst(this.x, this.y, this.def.hue);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + now / 900;
      const x = clamp(this.x + Math.cos(a) * 95, PLAY.left + 40, PLAY.right - 40);
      const y = clamp(this.y + Math.sin(a) * 95, PLAY.top + 40, PLAY.bottom - 40);
      this.scene.spawnPortal(x, y, () => {
        if (this.dead || this.scene.roomCleared) return;
        const e = new Enemy(
          this.scene,
          mob,
          x,
          y,
          scaleForFloor(this.scene.dungeonFloor, 4),
        );
        this.scene.addEnemy(e);
      });
    }
    audio.play("boss");
  }

  castBlink(cfg, now) {
    const player = this.scene.player;
    const a = Math.random() * Math.PI * 2;
    const x = clamp(player.x + Math.cos(a) * 175, PLAY.left + 60, PLAY.right - 60);
    const y = clamp(player.y + Math.sin(a) * 175, PLAY.top + 60, PLAY.bottom - 60);
    this.scene.burst(this.x, this.y, this.def.hue, 20);
    this.scene.ringBurst(this.x, this.y, this.def.hue);
    this.sprite.body.reset(x, y);
    this.scene.burst(x, y, this.def.hue, 20);
    audio.play("dash");
    this.castUntil = now + 700;
    this.scene.time.delayedCall(260, () => {
      if (this.dead || !this.sprite.active) return;
      const angle = Math.atan2(player.y - this.y, player.x - this.x);
      for (let i = -1; i <= 1; i++) {
        this.scene.fireEnemyBolt({
          x: this.x,
          y: this.y,
          angle: angle + i * 0.2,
          speed: 250,
          damage: this.damage * 0.7,
          tint: this.def.hue,
          scale: 1.1,
        });
      }
    });
  }

  takeDamage(amount, opts = {}) {
    super.takeDamage(amount, { ...opts, noKnockback: true });
  }

  die(byPlayer = true) {
    if (this.dead) return;
    const floor = this.floor ?? 1;
    const x = this.x;
    const y = this.y;
    // Floor-scaled shard shower on top of the scene's fixed boss reward.
    const extra = Math.min(20, 4 + floor * 3);
    for (let i = 0; i < extra; i++) {
      this.scene.dropPickup(
        x + (Math.random() * 140 - 70),
        y + (Math.random() * 140 - 70),
        "gloam",
        1 + Math.floor(floor / 3),
      );
    }
    this.scene.dropPickup(x, y, "heart", 1);
    super.die(byPlayer);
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
