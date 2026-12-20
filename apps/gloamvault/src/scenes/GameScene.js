// The run: dungeon rooms, combat, loot, upgrades and floor descent.

import { bus } from "../bus.js";
import { audio } from "../audio.js";
import {
  VIEW,
  WALL,
  DOOR_GAP,
  PLAY,
  FONT,
  BALANCE,
  themeFor,
  SHAKE_SCALE,
  FX_BUDGET,
  normalizeSettings,
} from "../config.js";
import { generateDungeon, OPPOSITE } from "../dungeon.js";
import { CLASSES } from "../classes.js";
import { ENEMIES } from "../enemies.js";
import { Enemy, Boss, scaleForFloor } from "../enemy.js";
import { Player } from "../player.js";
import { animateEnemy } from "../anim.js";
import { decorateRoom } from "../decor.js";
import { pickUpgrades, upgradeById, TAG_BONUSES } from "../upgrades.js";
import { loadSave, writeSave } from "../save.js";
import { floorSeed } from "../daily.js";
import { createAtmosphere } from "../atmosphere.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Combo palette: teal -> amber -> rose -> violet -> gold as the chain climbs.
const comboColor = (n) =>
  n >= 20
    ? 0xffe08a
    : n >= 15
      ? 0xc4b5fd
      : n >= 10
        ? 0xf472b6
        : n >= 5
          ? 0xffb454
          : 0x5eead4;

const cssHex = (c) => `#${(c >>> 0).toString(16).padStart(6, "0")}`;

// Linear blend between two 0xrrggbb colours (t=0 -> a, t=1 -> b).
const mixColor = (a, b, t) => {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * t) << 16) |
    (Math.round(ag + (bg - ag) * t) << 8) |
    Math.round(ab + (bb - ab) * t)
  );
};

export class GameScene extends Phaser.Scene {
  constructor() {
    super("Game");
  }

  init(data) {
    this.classId = data.classId ?? "warden";
    this.retryData = data;
    // A daily run hands in its date-derived seed; free descent gets a fresh one.
    this.seed = Number.isFinite(data.seed) ? data.seed >>> 0 : null;
    this.dailyKey = typeof data.daily === "string" ? data.daily : null;
  }

  create() {
    this.cls = CLASSES[this.classId];
    this.theme = themeFor(1);
    this.dungeonFloor = 1;
    this.baseSeed = this.seed ?? (Date.now() >>> 0);
    this.dungeon = generateDungeon(1, floorSeed(this.baseSeed, 1));
    this.enemies = [];
    this.roomObjects = [];
    this.pendingSpawns = 0;
    this.run = {
      kills: 0,
      gloam: 0,
      rooms: 0,
      bossKills: 0,
      noHitRooms: 0,
      startedAt: Date.now(),
      seed: this.baseSeed,
      daily: this.dailyKey,
    };
    this.uiPaused = false;
    this.pauseReason = null;
    this.over = false;
    this.dying = false;
    this.transitioning = false;
    this.touchFlags = { dash: false, ability: false };
    this.hudTickAt = 0;
    this.tagTiers = {};
    this.hazardState = [];
    this.interactables = [];
    this.obstacleRects = [];
    // Accessibility choices come from the save file and gate every effect in
    // this scene (and, via the camera patch, effects fired by other modules).
    this.settings = normalizeSettings(loadSave().settings);
    this.dissolvers = 0;
    this.trailGhosts = 0;

    // Combat feel: killstreak combo, floating-text lanes, boss phase and
    // room-clear flourishes. All of it is drawn in-canvas.
    this.combo = {
      count: 0,
      mult: 1,
      expiresAt: 0,
      window: 2600,
      peak: 0,
      punch: 0,
    };
    this.floatLanes = [];
    this.bossPhaseSeen = 0;
    this.roomHadCombat = false;
    this.roomFlourished = false;
    this.grazeAt = -1e9;

    this.physics.world.setBounds(
      WALL,
      WALL,
      VIEW.width - WALL * 2,
      VIEW.height - WALL * 2,
    );

    this.setupGroups();
    this.setupInput();
    this.setupFx();
    this.setupMotionPreferences();
    this.setupCombatFeel();

    this.atmosphere = createAtmosphere(this);
    this.atmosphere.setReducedMotion(this.reducedMotion);

    this.player = new Player(this, this.cls, PLAY.cx, PLAY.cy);
    this.edgeG = this.add.graphics().setDepth(40).setScrollFactor(0).setVisible(false);
    this.applyViewMode();
    this.scale.on("resize", () => this.applyViewMode());
    this.setupColliders();
    this.setupBus();

    audio.startMusic("calm");
    this.loadRoom(this.dungeon.start, null, true);
  }

  // ------------------------------------------------------------------
  // Setup
  // ------------------------------------------------------------------
  setupGroups() {
    this.enemyGroup = this.physics.add.group();
    this.playerBolts = this.physics.add.group({ maxSize: 160 });
    this.enemyBolts = this.physics.add.group({ maxSize: 200 });
    this.pickups = this.physics.add.group({ maxSize: 120 });
    // Ruin blocks per room: plain children with static bodies, cleared on
    // every room change. Colliders are bound once to the group.
    this.obstacleGroup = this.add.group();
  }

  setupInput() {
    this.keys = this.input.keyboard.addKeys(
      "W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,E,ESC,P",
    );
    this.isTouch =
      window.matchMedia?.("(pointer: coarse)")?.matches ||
      (navigator.maxTouchPoints ?? 0) > 0 ||
      this.sys.game.device.input.touch;

    this.joystick = { active: false, id: null, ox: 0, oy: 0, vx: 0, vy: 0 };
    this.joyG = this.add.graphics().setDepth(50).setScrollFactor(0);
    // Phaser keeps one pointer by default; extra pointers let a second finger
    // rest on the canvas (the dash/ability buttons are DOM and need none).
    this.input.addPointer(2);

    const inStickZone = (p) => p.x < VIEW.width * 0.45 && p.y > VIEW.height * 0.4;
    this.input.on("pointerdown", (p) => {
      if (!this.isTouch || this.joystick.active || !inStickZone(p)) return;
      this.joystick = { active: true, id: p.id, ox: p.x, oy: p.y, vx: 0, vy: 0 };
    });
    this.input.on("pointermove", (p) => {
      if (!this.joystick.active || p.id !== this.joystick.id) return;
      const dx = p.x - this.joystick.ox;
      const dy = p.y - this.joystick.oy;
      const d = Math.hypot(dx, dy);
      // Dead zone so a resting thumb does not drift, then a linear ramp to the rim.
      const dead = 7;
      const max = 58;
      const k = d <= dead ? 0 : Math.min(1, (d - dead) / (max - dead));
      this.joystick.vx = d ? (dx / d) * k : 0;
      this.joystick.vy = d ? (dy / d) * k : 0;
    });
    const endStick = (p) => {
      if (p.id !== this.joystick.id) return;
      this.joystick = { active: false, id: null, ox: 0, oy: 0, vx: 0, vy: 0 };
    };
    this.input.on("pointerup", endStick);
    this.input.on("pointerupoutside", endStick);

    this.input.keyboard.on("keydown-ESC", () => this.togglePause());
    this.input.keyboard.on("keydown-P", () => this.togglePause());
  }

  setupFx() {
    this.sparkFx = this.add
      .particles(0, 0, "spark", {
        speed: { min: 40, max: 260 },
        lifespan: { min: 160, max: 520 },
        scale: { start: 1.1, end: 0 },
        alpha: { start: 1, end: 0 },
        blendMode: "ADD",
        emitting: false,
        maxParticles: FX_BUDGET.particles,
      })
      .setDepth(16);
    // Pre-attack tell: a short arc/aim glint that fills in just before the
    // auto-attack lands. Redrawn every frame, never a physics object.
    this.attackTell = this.add.graphics().setDepth(13);
  }

  // The combo meter lives in-canvas (ui.js is owned elsewhere): a glow, a
  // number and a decay bar under the health rail. Created once, then only
  // mutated per frame so the update loop never allocates.
  setupCombatFeel() {
    this.comboX = 26;
    this.comboY = 96;
    this.comboGlow = this.add
      .image(this.comboX + 30, this.comboY, "glow")
      .setDepth(30)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
    this.comboG = this.add.graphics().setDepth(31);
    this.comboNum = this.add
      .text(this.comboX, this.comboY - 2, "×1.0", {
        fontFamily: FONT,
        fontSize: "26px",
        color: "#5eead4",
        fontStyle: "bold",
        stroke: "#070b12",
        strokeThickness: 4,
      })
      .setOrigin(0, 0.5)
      .setDepth(32)
      .setVisible(false);
    this.comboLabel = this.add
      .text(this.comboX + 2, this.comboY + 16, "COMBO 0", {
        fontFamily: FONT,
        fontSize: "9px",
        color: "#8fa0b8",
      })
      .setOrigin(0, 0.5)
      .setDepth(32)
      .setVisible(false);
  }

  // Honour prefers-reduced-motion for the whole scene, including effects
  // fired from modules we don't own (player hurt shake/flash, boss intros).
  setupMotionPreferences() {
    this.motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    this.reducedMotion = this.motionQuery?.matches ?? false;
    this.onMotionChange = (e) => {
      this.reducedMotion = e.matches;
      this.atmosphere?.setReducedMotion(e.matches);
      this.applyCameraMotion();
    };
    if (this.motionQuery?.addEventListener) {
      this.motionQuery.addEventListener("change", this.onMotionChange);
    } else {
      this.motionQuery?.addListener?.(this.onMotionChange);
    }
    this.applyCameraMotion();
  }

  applyCameraMotion() {
    const cam = this.cameras.main;
    if (!this._origShake) {
      this._origShake = cam.shake.bind(cam);
      this._origFlash = cam.flash.bind(cam);
    }
    // The accessibility setting is the base gate; the OS reduced-motion
    // preference can only make it gentler, never louder.
    const settingShake = SHAKE_SCALE[this.settings.shake] ?? 1;
    const shakeScale = this.reducedMotion
      ? Math.min(settingShake, 0.25)
      : settingShake;
    const flashScale = this.reducedMotion
      ? 0.35
      : this.settings.reduceFlash
        ? 0.3
        : 1;
    const durationScale = this.reducedMotion ? 0.6 : 1;

    cam.shake = (duration, intensity, force, cb) => {
      if (shakeScale <= 0) return cam;
      return this._origShake(
        duration * durationScale,
        intensity * shakeScale,
        force,
        cb,
      );
    };
    cam.flash = (duration, r, g, b, force, cb) => {
      if (flashScale <= 0) return cam;
      return this._origFlash(
        Math.max(24, Math.round(duration * flashScale)),
        Math.round(r * flashScale),
        Math.round(g * flashScale),
        Math.round(b * flashScale),
        force,
        cb,
      );
    };
  }

  // Live update from the settings screen: re-gate the camera, the outlines
  // already on screen, and anything future effects read.
  applySettings(next) {
    this.settings = normalizeSettings(next);
    this.applyCameraMotion();
    this.syncEnemyOutlines();
  }

  // Effect strength helpers. Every hand-drawn flourish in this scene reads
  // these instead of hard-coding a flash or a shake.
  get fxMotion() {
    return this.reducedMotion ? 0.3 : 1;
  }

  get fxFlash() {
    if (this.reducedMotion) return 0.35;
    return this.settings.reduceFlash ? 0.3 : 1;
  }

  setupColliders() {
    this.physics.add.overlap(
      this.playerBolts,
      this.enemyGroup,
      this.onBoltHitsEnemy,
      undefined,
      this,
    );
    this.physics.add.overlap(
      this.player.sprite,
      this.enemyBolts,
      this.onBoltHitsPlayer,
      undefined,
      this,
    );
    this.physics.add.overlap(
      this.player.sprite,
      this.enemyGroup,
      this.onEnemyTouchesPlayer,
      undefined,
      this,
    );
    this.physics.add.collider(this.player.sprite, this.obstacleGroup);
    this.physics.add.collider(this.enemyGroup, this.obstacleGroup);
    this.physics.add.collider(
      this.playerBolts,
      this.obstacleGroup,
      this.onBoltHitsObstacle,
      undefined,
      this,
    );
    this.physics.add.collider(
      this.enemyBolts,
      this.obstacleGroup,
      this.onBoltHitsObstacle,
      undefined,
      this,
    );
  }

  setupBus() {
    const offs = [];
    this.listen = (evt, fn) => offs.push(bus.on(evt, fn));

    this.listen("ui:upgrade", ({ id }) => {
      if (this.pauseReason !== "upgrade") return;
      const upg = upgradeById(id);
      if (upg) {
        this.player.applyUpgrade(upg);
        this.applySetBonuses();
        audio.play("upgrade");
        this.toast(
          `${upg.cursed ? "☠ " : ""}${upg.icon} ${upg.name}` +
            (this.player.upgradeCounts[upg.id] > 1
              ? ` · ${this.player.upgradeCounts[upg.id]}x`
              : ""),
        );
      }
      this.resumeFromUi();
    });

    this.listen("ui:resume", () => this.resumeFromPause());
    this.listen("ui:abandon", () => {
      if (this.over) return;
      this.endRun("abandon");
    });
    this.listen("ui:descend", () => {
      if (this.pauseReason !== "descend") return;
      this.resumeFromUi();
      this.descend();
    });
    this.listen("ui:cashout", () => {
      if (this.pauseReason !== "descend") return;
      this.endRun("cashout");
    });
    this.listen("input:dash", () => {
      this.touchFlags.dash = true;
    });
    this.listen("input:ability", () => {
      this.touchFlags.ability = true;
    });

    this.listen("settings:changed", (next) => this.applySettings(next));

    this.events.once("shutdown", () => {
      for (const off of offs) off();
      if (this.motionQuery?.removeEventListener) {
        this.motionQuery.removeEventListener("change", this.onMotionChange);
      } else {
        this.motionQuery?.removeListener?.(this.onMotionChange);
      }
      this.restoreSlowMotion();
      this.atmosphere?.destroy();
      this.atmosphere = null;
      audio.stopMusic();
    });
  }

  // ------------------------------------------------------------------
  // Rooms
  // ------------------------------------------------------------------
  loadRoom(room, entryDir = null, first = false) {
    this.clearRoomEntities();
    this.currentRoom = room;
    room.visited = true;
    this.roomCleared = room.cleared;
    this.boss = null;
    this.pendingSpawns = 0;
    this.resetCombo(true);
    this.bossPhaseSeen = 0;
    this.roomHadCombat = false;
    this.roomFlourished = false;
    this.theme = themeFor(this.dungeonFloor);

    this.buildArena(room);
    this.atmosphere?.setup(this.theme);
    this.positionPlayer(entryDir, first);
    // Per-room damage ledger: a fight cleared without losing HP is flawless.
    this.roomDamage = 0;
    this.lastHp = this.player.stats.hp;

    if (!room.cleared) {
      if (room.type === "treasure") {
        room.cleared = true;
        this.roomCleared = true;
        this.dropPickup(PLAY.cx, PLAY.cy, "heart", 1);
        this.dropPickup(PLAY.cx - 22, PLAY.cy, "gloam", 5);
        this.dropPickup(PLAY.cx + 22, PLAY.cy, "gloam", 5);
        this.time.delayedCall(500, () => this.offerUpgrade({ minRarity: "rare" }));
      } else if (room.type === "secret") {
        // Hidden cache: the biggest reward of the floor.
        room.cleared = true;
        this.roomCleared = true;
        this.dropPickup(PLAY.cx, PLAY.cy, "heart", 1);
        for (let i = 0; i < 4; i++) {
          this.dropPickup(
            PLAY.cx + (Math.random() * 120 - 60),
            PLAY.cy + (Math.random() * 60 - 30),
            "gloam",
            4,
          );
        }
        this.time.delayedCall(500, () => this.offerUpgrade({ minRarity: "rare" }));
      } else if (room.type === "fountain" || room.type === "shop") {
        // Safe rooms: the room itself is the reward, doors open at once.
        room.cleared = true;
        this.roomCleared = true;
      } else if (room.type === "boss") {
        this.spawnBoss();
      } else {
        this.spawnEnemies(room);
      }
    }

    if (room.type === "secret") room.discovered = true;
    if (this.roomCleared) this.discoverAdjacentSecrets(room);

    this.drawWalls();
    this.emitHud();
    this.emitMap();
    this.doorGraceUntil = this.time.now + 450;
    if (room.type === "boss" && !room.cleared) {
      audio.setMood("boss");
      audio.play("boss");
    } else {
      audio.setMood("calm");
    }
  }

  positionPlayer(entryDir, first) {
    const p = this.player.sprite;
    if (first || !entryDir) {
      p.setPosition(PLAY.cx, PLAY.cy);
    } else {
      const door = OPPOSITE[entryDir];
      const inset = 72;
      if (door === "n") p.setPosition(PLAY.cx, PLAY.top + inset);
      else if (door === "s") p.setPosition(PLAY.cx, PLAY.bottom - inset);
      else if (door === "w") p.setPosition(PLAY.left + inset, PLAY.cy);
      else p.setPosition(PLAY.right - inset, PLAY.cy);
    }
    p.body.reset(p.x, p.y);
    this.player.lastMove = { x: 1, y: 0 };
  }

  buildArena(room) {
    const t = this.theme;
    const fw = this.portraitPlay ? VIEW.width + 1200 : VIEW.width;
    const fh = this.portraitPlay ? VIEW.height + 600 : VIEW.height;
    const floor = this.add
      .tileSprite(VIEW.width / 2, VIEW.height / 2, fw, fh, "floor")
      .setDepth(0)
      // Every vault shifts the whole arena's hue, not just the rune: the
      // shared tile is tinted toward the theme's accent.
      .setTint(mixColor(0xffffff, t.accent, 0.22));
    this.roomObjects.push(floor);

    // Ambient wash: a huge soft accent glow under the props that lifts the
    // room out of neutral blue-grey.
    const ambient = this.add
      .image(PLAY.cx, PLAY.cy, "glow")
      .setDepth(0.5)
      .setTint(t.accent)
      .setAlpha(0.06)
      .setScale(6.6)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.roomObjects.push(ambient);

    const rune = this.add
      .image(PLAY.cx, PLAY.cy, "rune")
      .setDepth(1)
      .setAlpha(0.13)
      .setTint(t.accent)
      .setScale(1.45);
    this.tweens.add({ targets: rune, angle: 360, duration: 140000, repeat: -1 });
    const runeInner = this.add
      .image(PLAY.cx, PLAY.cy, "rune")
      .setDepth(1)
      .setAlpha(0.08)
      .setTint(t.accent)
      .setScale(0.7)
      .setFlipY(true);
    this.tweens.add({ targets: runeInner, angle: -360, duration: 90000, repeat: -1 });
    this.roomObjects.push(rune, runeInner);

    // Props, braziers, grime and light pools.
    this.roomObjects.push(...decorateRoom(this, room, t, this.dungeonFloor));

    const dust = this.add
      .particles(0, 0, "spark", {
        x: { min: WALL, max: VIEW.width - WALL },
        y: { min: WALL, max: VIEW.height - WALL },
        lifespan: 7000,
        speedX: { min: -5, max: 5 },
        speedY: { min: -10, max: -2 },
        scale: { start: 0.35, end: 0 },
        alpha: { start: 0.16, end: 0 },
        frequency: 420,
        quantity: 1,
        tint: 0x8fa0b8,
        maxParticles: 60,
      })
      .setDepth(3);
    this.roomObjects.push(dust);

    const embers = this.add
      .particles(0, 0, "spark", {
        x: { min: WALL, max: VIEW.width - WALL },
        y: VIEW.height - WALL,
        lifespan: 7000,
        speedY: { min: -26, max: -8 },
        speedX: { min: -9, max: 9 },
        scale: { start: 0.55, end: 0 },
        alpha: { start: 0.4, end: 0 },
        tint: 0xffb454,
        frequency: 420,
        blendMode: "ADD",
        maxParticles: 50,
      })
      .setDepth(3);
    this.roomObjects.push(embers);

    this.doorRects = [];
    for (const [dir, open] of Object.entries(room.doors)) {
      if (!open) continue;
      const rect =
        dir === "n"
          ? new Phaser.Geom.Rectangle(PLAY.cx - DOOR_GAP / 2, WALL - 10, DOOR_GAP, 44)
          : dir === "s"
            ? new Phaser.Geom.Rectangle(PLAY.cx - DOOR_GAP / 2, VIEW.height - WALL - 34, DOOR_GAP, 44)
            : dir === "w"
              ? new Phaser.Geom.Rectangle(WALL - 10, PLAY.cy - DOOR_GAP / 2, 44, DOOR_GAP)
              : new Phaser.Geom.Rectangle(VIEW.width - WALL - 34, PLAY.cy - DOOR_GAP / 2, 44, DOOR_GAP);
      this.doorRects.push({ dir, rect });
    }

    this.obstacleRects = room.obstacles ?? [];
    this.buildObstacles(room);
    this.buildHazards(room);
    if (room.type === "fountain") this.buildFountain(room);
    if (room.type === "shop") this.buildShop(room);
  }

  drawWalls() {
    if (this.wallG) this.wallG.destroy();
    const g = this.add.graphics().setDepth(6);
    this.wallG = g;
    const t = this.theme;
    const room = this.currentRoom;
    const locked = !this.roomCleared;

    const drawDoor = (side) => {
      const accent = t.accent;
      const horizontal = side === "n" || side === "s";
      const y0 = side === "n" ? 0 : VIEW.height - WALL;
      const x0 = side === "w" ? 0 : VIEW.width - WALL;
      if (horizontal) {
        const gx = PLAY.cx - DOOR_GAP / 2;
        const gy = y0;
        g.fillStyle(accent, 0.08);
        g.fillRect(gx, gy, DOOR_GAP, WALL);
        g.fillStyle(accent, 0.5);
        g.fillRect(gx - 3, gy, 3, WALL);
        g.fillRect(gx + DOOR_GAP, gy, 3, WALL);
        if (locked) {
          for (let i = 1; i <= 3; i++) {
            g.fillStyle(accent, 0.32);
            g.fillRect(gx + (DOOR_GAP / 4) * i - 2, gy + 2, 4, WALL - 4);
          }
          g.fillStyle(accent, 0.85);
          g.fillCircle(PLAY.cx, gy + WALL / 2, 3);
        } else {
          g.fillStyle(accent, 0.16);
          g.fillRect(gx, gy + WALL / 2 - 2, DOOR_GAP, 4);
        }
      } else {
        const gx = x0;
        const gy = PLAY.cy - DOOR_GAP / 2;
        g.fillStyle(accent, 0.08);
        g.fillRect(gx, gy, WALL, DOOR_GAP);
        g.fillStyle(accent, 0.5);
        g.fillRect(gx, gy - 3, WALL, 3);
        g.fillRect(gx, gy + DOOR_GAP, WALL, 3);
        if (locked) {
          for (let i = 1; i <= 3; i++) {
            g.fillStyle(accent, 0.32);
            g.fillRect(gx + 2, gy + (DOOR_GAP / 4) * i - 2, WALL - 4, 4);
          }
          g.fillStyle(accent, 0.85);
          g.fillCircle(gx + WALL / 2, PLAY.cy, 3);
        } else {
          g.fillStyle(accent, 0.16);
          g.fillRect(gx + WALL / 2 - 2, gy, 4, DOOR_GAP);
        }
      }
    };

    const band = (x, y, w, h) => {
      g.fillStyle(0x04070d, 0.9);
      g.fillRect(x, y, w, h);
      g.fillStyle(t.wall, 1);
      g.fillRect(x + 2, y + 2, w - 4, h - 4);
      // The beveled edge carries the floor theme's accent, so the walls
      // change colour with the vault instead of staying one blue-grey.
      g.fillStyle(mixColor(t.wall, t.accent, 0.32), 0.6);
      if (w > h) g.fillRect(x + 2, y + h - 5, w - 4, 3);
      else g.fillRect(x + w - 5, y + 2, 3, h - 4);
      g.lineStyle(1, t.accent, 0.16);
      if (w > h) g.lineBetween(x + 2, y + 2, x + w - 2, y + 2);
      else g.lineBetween(x + 2, y + 2, x + 2, y + h - 2);
      g.lineStyle(1, 0x0a101a, 0.65);
      if (w > h) {
        for (let bx = x + 26; bx < x + w; bx += 52) g.lineBetween(bx, y + 2, bx, y + h - 2);
      } else {
        for (let by = y + 26; by < y + h; by += 52) g.lineBetween(x + 2, by, x + w - 2, by);
      }
    };

    const hasN = room.doors.n;
    const hasS = room.doors.s;
    const hasW = room.doors.w;
    const hasE = room.doors.e;
    const gap0 = PLAY.cx - DOOR_GAP / 2;
    const gap1 = PLAY.cx + DOOR_GAP / 2;
    const vgap0 = PLAY.cy - DOOR_GAP / 2;
    const vgap1 = PLAY.cy + DOOR_GAP / 2;

    // top
    if (hasN) {
      band(0, 0, gap0, WALL);
      band(gap1, 0, VIEW.width - gap1, WALL);
    } else band(0, 0, VIEW.width, WALL);
    // bottom
    if (hasS) {
      band(0, VIEW.height - WALL, gap0, WALL);
      band(gap1, VIEW.height - WALL, VIEW.width - gap1, WALL);
    } else band(0, VIEW.height - WALL, VIEW.width, WALL);
    // left
    if (hasW) {
      band(0, WALL, WALL, vgap0 - WALL);
      band(0, vgap1, WALL, VIEW.height - WALL - vgap1);
    } else band(0, WALL, WALL, VIEW.height - WALL * 2);
    // right
    if (hasE) {
      band(VIEW.width - WALL, WALL, WALL, vgap0 - WALL);
      band(VIEW.width - WALL, vgap1, WALL, VIEW.height - WALL - vgap1);
    } else band(VIEW.width - WALL, WALL, WALL, VIEW.height - WALL * 2);

    // corner posts
    g.fillStyle(0x04070d, 1);
    for (const [cx, cy] of [
      [0, 0],
      [VIEW.width - WALL, 0],
      [0, VIEW.height - WALL],
      [VIEW.width - WALL, VIEW.height - WALL],
    ]) {
      g.fillRect(cx, cy, WALL, WALL);
    }

    for (const side of Object.keys(room.doors)) drawDoor(side);
  }

  spawnEnemies(room) {
    this.roomHadCombat = true;
    const count = BALANCE.roomEnemies(this.dungeonFloor, room.depth);
    const scaling = scaleForFloor(this.dungeonFloor, room.depth);
    const pool = Object.values(ENEMIES).filter(
      (d) => d.weight > 0 && d.minDepth <= room.depth + (this.dungeonFloor - 1),
    );
    const total = pool.reduce((s, d) => s + d.weight, 0);
    const pick = () => {
      let roll = Math.random() * total;
      for (const d of pool) {
        roll -= d.weight;
        if (roll <= 0) return d;
      }
      return pool[pool.length - 1] ?? ENEMIES.crawler;
    };

    const defs = [];
    if (room.type === "elite") defs.push(ENEMIES.brute);
    for (let i = defs.length; i < count; i++) defs.push(pick());

    defs.forEach((def, i) => {
      const pos = this.randomSpawnPoint();
      this.time.delayedCall(i * 140, () => {
        if (this.currentRoom !== room) return;
        this.spawnPortal(pos.x, pos.y, () => {
          if (this.currentRoom !== room || this.roomCleared) return;
          const e = new Enemy(this, def, pos.x, pos.y, scaling);
          this.addEnemy(e);
        });
      });
    });
  }

  spawnBoss() {
    this.roomHadCombat = true;
    this.spawnPortal(PLAY.cx, 170, () => {
      if (this.currentRoom.type !== "boss") return;
      this.boss = new Boss(this, this.dungeonFloor);
      this.addEnemy(this.boss);
      this.bossPhaseSeen = this.boss.phase;
      this.emitBoss();
      this.showBossCard(this.boss);
      this.bossAura = this.add
        .image(this.boss.x, this.boss.y, "glow")
        .setDepth(3)
        .setTint(0xa78bfa)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(3.2)
        .setAlpha(0.16);
      this.roomObjects.push(this.bossAura);
      this.cameras.main.flash(350, 90, 30, 120);
      this.shake(320, 0.01);
      this.bossIntroBeat(this.boss);
    });
  }

  // The arrival beat: letterbox bars snap in, a halo blooms behind the
  // Sentinel and an accent ring rolls out. Held just long enough to read,
  // then everything leaves before the fight starts.
  bossIntroBeat(boss) {
    if (!boss) return;
    const hue = boss.def?.hue ?? 0xa78bfa;
    const barH = 46;
    const top = this.add
      .rectangle(VIEW.width / 2, -barH / 2, VIEW.width, barH, 0x04060b, 0.85)
      .setDepth(27);
    const bottom = this.add
      .rectangle(VIEW.width / 2, VIEW.height + barH / 2, VIEW.width, barH, 0x04060b, 0.85)
      .setDepth(27);
    const fast = this.reducedMotion;
    const slide = fast ? 140 : 240;
    this.tweens.add({ targets: top, y: barH / 2, duration: slide, ease: "Cubic.easeOut" });
    this.tweens.add({ targets: bottom, y: VIEW.height - barH / 2, duration: slide, ease: "Cubic.easeOut" });

    const halo = this.add
      .image(boss.x, boss.y, "glow")
      .setDepth(6)
      .setTint(hue)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(fast ? 2.4 : 1.2)
      .setAlpha(0);
    this.tweens.add({
      targets: halo,
      alpha: 0.34 * this.fxFlash,
      scale: 3.4,
      duration: fast ? 180 : 460,
      yoyo: true,
      hold: fast ? 80 : 260,
      onComplete: () => halo.destroy(),
    });

    const ring = this.add
      .image(boss.x, boss.y, "rune")
      .setDepth(5)
      .setTint(hue)
      .setAlpha(0)
      .setScale(0.2);
    this.tweens.add({
      targets: ring,
      alpha: 0.5 * this.fxFlash,
      scale: 1.5,
      angle: 60,
      duration: fast ? 220 : 620,
      ease: "Cubic.easeOut",
      onComplete: () => {
        this.tweens.add({
          targets: ring,
          alpha: 0,
          duration: 240,
          onComplete: () => ring.destroy(),
        });
      },
    });

    this.time.delayedCall(fast ? 520 : 980, () => {
      this.tweens.add({
        targets: top,
        y: -barH / 2,
        duration: slide,
        ease: "Cubic.easeIn",
        onComplete: () => top.destroy(),
      });
      this.tweens.add({
        targets: bottom,
        y: VIEW.height + barH / 2,
        duration: slide,
        ease: "Cubic.easeIn",
        onComplete: () => bottom.destroy(),
      });
    });
  }

  summonShades(n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = clamp(this.boss.x + Math.cos(a) * 90, WALL + 40, VIEW.width - WALL - 40);
      const y = clamp(this.boss.y + Math.sin(a) * 90, WALL + 40, VIEW.height - WALL - 40);
      this.spawnPortal(x, y, () => {
        if (!this.boss || this.boss.dead || this.roomCleared) return;
        const e = new Enemy(this, ENEMIES.shade, x, y, scaleForFloor(this.dungeonFloor, 4));
        this.addEnemy(e);
      });
    }
  }

  randomSpawnPoint() {
    const obstacles = this.currentRoom?.obstacles ?? [];
    for (let i = 0; i < 40; i++) {
      const x = WALL + 60 + Math.random() * (VIEW.width - WALL * 2 - 120);
      const y = WALL + 60 + Math.random() * (VIEW.height - WALL * 2 - 120);
      if (Math.hypot(x - this.player.x, y - this.player.y) <= 170) continue;
      if (
        obstacles.some(
          (o) =>
            Math.abs(x - o.x) < o.w / 2 + 24 &&
            Math.abs(y - o.y) < o.h / 2 + 24,
        )
      )
        continue;
      if (
        this.hazardState.some(
          (h) =>
            Math.abs(x - h.def.x) < (h.def.w ?? 0) / 2 + 18 &&
            Math.abs(y - h.def.y) < (h.def.h ?? 0) / 2 + 18,
        )
      )
        continue;
      return { x, y };
    }
    return { x: PLAY.cx, y: PLAY.top + 80 };
  }

  addEnemy(e) {
    this.enemies.push(e);
    this.enemyGroup.add(e.sprite);
    e.sprite.setData("ref", e);

    // Wrap this instance's death so the body can dissolve before enemy.js
    // tears the sprite down. No other module is edited: the wrapper is local
    // to the entity the scene just created.
    const die = e.die.bind(e);
    e.die = (byPlayer = true) => {
      if (!e.dead) this.spawnDeathDissolve(e);
      die(byPlayer);
    };

    if (this.settings.enemyOutline) this.attachEnemyOutline(e);
  }

  // ------------------------------------------------------------------
  // Accessibility: high-contrast outlines and death dissolves
  // ------------------------------------------------------------------
  attachEnemyOutline(e) {
    if (!e || e.dead || e.outline || !e.sprite?.active) return;
    const key = `hc-${e.sprite.texture.key}`;
    if (!this.textures.exists(key)) return;
    e.outline = this.add
      .image(e.sprite.x, e.sprite.y, key)
      .setDepth((e.sprite.depth ?? 8) - 0.1)
      .setTint(0xffffff)
      .setAlpha(0.9);
  }

  removeEnemyOutline(e) {
    e?.outline?.destroy();
    if (e) e.outline = null;
  }

  syncEnemyOutlines() {
    for (const e of this.enemies) {
      if (!this.settings.enemyOutline || e.dead) this.removeEnemyOutline(e);
      else this.attachEnemyOutline(e);
    }
  }

  // Mirrors the animated sprite's current frame, scale and lean so the baked
  // outline always hugs the real silhouette.
  updateEnemyOutlines() {
    if (!this.settings.enemyOutline) return;
    for (const e of this.enemies) {
      if (e.dead || !e.sprite?.active) {
        this.removeEnemyOutline(e);
        continue;
      }
      const key = `hc-${e.sprite.texture.key}`;
      if (!this.textures.exists(key)) {
        e.outline?.setVisible(false);
        continue;
      }
      if (!e.outline) this.attachEnemyOutline(e);
      if (!e.outline) continue;
      if (e.outline.texture.key !== key) e.outline.setTexture(key);
      e.outline
        .setPosition(e.sprite.x, e.sprite.y)
        .setScale(e.sprite.scaleX, e.sprite.scaleY)
        .setAngle(e.sprite.angle)
        .setAlpha(e.sprite.alpha * 0.9)
        .setVisible(e.sprite.visible);
    }
  }

  // Break the fallen body into a few drifting after-images instead of letting
  // it vanish on one frame. Capped so a swarm cannot flood the scene.
  spawnDeathDissolve(e) {
    const sprite = e.sprite;
    if (!sprite?.active || this.dissolvers >= FX_BUDGET.dissolvers) return;
    this.dissolvers++;
    const key = sprite.texture.key;
    const frame = sprite.frame.name;
    const x = sprite.x;
    const y = sprite.y;
    const tint = e.def.color ?? e.def.hue ?? 0xa78bfa;
    const pieces = e.boss ? 5 : 3;
    for (let i = 0; i < pieces; i++) {
      const ghost = this.add
        .image(x + (Math.random() * 10 - 5), y + (Math.random() * 10 - 5), key, frame)
        .setDepth(7.5)
        .setTint(tint)
        .setAlpha(0.5 - i * 0.1)
        .setScale(sprite.scaleX, sprite.scaleY)
        .setAngle(sprite.angle)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: ghost,
        x: ghost.x + (Math.random() * 30 - 15),
        y: ghost.y - 12 - Math.random() * 22,
        alpha: 0,
        scaleX: ghost.scaleX * 0.6,
        scaleY: ghost.scaleY * 0.6,
        angle: ghost.angle + (Math.random() * 20 - 10),
        duration: 300 + i * 60,
        ease: "Cubic.easeOut",
        onComplete: () => {
          ghost.destroy();
          this.dissolvers = Math.max(0, this.dissolvers - 1);
        },
      });
    }
    this.burst(x, y, tint, 8);
  }

  removeEnemy(e, byPlayer, x, y) {
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);
    this.removeEnemyOutline(e);

    if (byPlayer) {
      this.run.kills++;
      this.registerKill(x, y, e);
      const loot = e.def.gloam ?? 1;
      // A live chain pays out a few extra shards - small, visible, capped.
      const drops = Math.min(10, loot + this.comboLootBonus());
      for (let k = 0; k < drops; k++) {
        this.dropPickup(
          x + (Math.random() * 30 - 15),
          y + (Math.random() * 30 - 15),
          "gloam",
          1,
        );
      }
      if (
        !this.player.stats.noHearts &&
        Math.random() < (e.def.elite ? 0.35 : 0.07)
      ) {
        this.dropPickup(x, y, "heart", 1);
      }
      if (
        this.player.stats.resetChance > 0 &&
        Math.random() < this.player.stats.resetChance
      ) {
        this.player.abilityReadyAt = Math.min(
          this.player.abilityReadyAt,
          this.time.now,
        );
        this.toast("↻ Chrono Reset");
      }
      if (e.boss) {
        this.hitstop(120);
        this.onBossDefeated(x, y);
      } else if (e.def.elite) {
        this.hitstop(55);
      }
    }
    this.checkRoomClear();
  }

  checkRoomClear() {
    if (this.roomCleared || this.transitioning) return;
    if (this.enemies.some((e) => !e.dead) || this.pendingSpawns > 0) return;
    this.roomCleared = true;
    this.currentRoom.cleared = true;
    this.run.rooms++;
    if (this.roomHadCombat && this.roomDamage === 0) {
      this.run.noHitRooms++;
      this.toast("◇ Flawless room");
    }
    this.discoverAdjacentSecrets(this.currentRoom);
    this.drawWalls();
    this.emitMap();
    this.emitHud();
    this.roomClearFlourish();
    if (this.currentRoom.type !== "boss") {
      audio.play("door");
      this.toast("Room cleared");
      this.time.delayedCall(400, () => {
        if (this.currentRoom?.type !== "start") this.offerUpgrade();
      });
    }
  }

  // The beat when the last foe falls: a short slow-mo, the doors flaring
  // open and a reward portal rising in the middle of the room.
  roomClearFlourish() {
    if (!this.roomHadCombat || this.roomFlourished) return;
    this.roomFlourished = true;
    this.flareDoors();
    if (this.currentRoom?.type !== "start") this.riseRewardPortal();
    this.slowMotion(180, 0.5);
  }

  flareDoors() {
    const accent = this.theme?.accent ?? 0x5eead4;
    for (const { dir, rect } of this.doorRects ?? []) {
      const horizontal = dir === "n" || dir === "s";
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      const g = this.add
        .graphics()
        .setDepth(7)
        .setPosition(cx, cy)
        .setBlendMode(Phaser.BlendModes.ADD);
      if (horizontal) {
        g.fillStyle(accent, 0.4);
        g.fillRect(-rect.width / 2, -2, rect.width, 4);
        g.fillStyle(0xffffff, 0.55);
        g.fillRect(-rect.width / 2 + 8, -1, rect.width - 16, 2);
      } else {
        g.fillStyle(accent, 0.4);
        g.fillRect(-2, -rect.height / 2, 4, rect.height);
        g.fillStyle(0xffffff, 0.55);
        g.fillRect(-1, -rect.height / 2 + 8, 2, rect.height - 16);
      }
      this.roomObjects.push(g);
      this.tweens.add({
        targets: g,
        alpha: { from: 0.25, to: 0.95 },
        scaleX: horizontal ? 1.18 : 2,
        scaleY: horizontal ? 2 : 1.18,
        yoyo: true,
        duration: 240,
        ease: "Cubic.easeOut",
        onComplete: () => g.destroy(),
      });
    }
  }

  riseRewardPortal() {
    const accent = this.theme?.accent ?? 0x5eead4;
    const x = PLAY.cx;
    const y = PLAY.cy;
    const ring = this.add
      .image(x, y + 44, "rune")
      .setDepth(3)
      .setTint(accent)
      .setAlpha(0)
      .setScale(0.2);
    const glow = this.add
      .image(x, y + 44, "glow")
      .setDepth(2)
      .setTint(accent)
      .setAlpha(0)
      .setScale(0.4)
      .setBlendMode(Phaser.BlendModes.ADD);
    const portal = this.add
      .image(x, y + 44, "portal")
      .setDepth(4)
      .setTint(accent)
      .setAlpha(0)
      .setScale(0.2)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.roomObjects.push(ring, glow, portal);
    this.tweens.add({
      targets: [ring, glow, portal],
      y: y - 6,
      alpha: { from: 0, to: 0.55 },
      duration: 520,
      ease: "Cubic.easeOut",
    });
    this.tweens.add({
      targets: portal,
      angle: 240,
      scaleX: 1.15,
      scaleY: 1.15,
      duration: 900,
      ease: "Sine.easeOut",
    });
    this.tweens.add({
      targets: ring,
      angle: 180,
      scaleX: 0.7,
      scaleY: 0.7,
      duration: 900,
      ease: "Sine.easeOut",
    });
    this.tweens.add({
      targets: glow,
      scaleX: 1.4,
      scaleY: 1.4,
      duration: 900,
      ease: "Sine.easeOut",
    });
    this.time.delayedCall(1100, () => {
      // The room may have changed and torn the portal down already.
      if (!portal.active) return;
      this.tweens.add({
        targets: [ring, glow, portal],
        alpha: 0,
        duration: 420,
        onComplete: () => {
          ring.destroy();
          glow.destroy();
          portal.destroy();
        },
      });
    });
  }

  onBossDefeated(x = PLAY.cx, y = PLAY.cy) {
    this.run.bossKills++;
    this.currentRoom.cleared = true;
    this.roomCleared = true;
    this.boss = null;
    this.bossPhaseSeen = 0;
    bus.emit("game:boss", null);
    this.emitMap();
    this.drawWalls();
    audio.setMood("calm");
    this.cameras.main.flash(500, 180, 160, 255);
    // A longer, deeper kill beat than a normal hitstop.
    this.slowMotion(560, 0.22);
    this.bossKillBurst(x, y);
    this.player.heal(this.player.stats.maxHp * 0.4);
    for (let i = 0; i < 24; i++) {
      this.dropPickup(
        PLAY.cx + (Math.random() * 160 - 80),
        PLAY.cy + (Math.random() * 160 - 80),
        "gloam",
        2,
      );
    }
    this.dropPickup(PLAY.cx, PLAY.cy, "heart", 1);
    this.toast("The Sentinel falls");
    this.time.delayedCall(1100, () => this.offerDescend());
  }

  offerUpgrade(opts = {}) {
    if (this.over || this.uiPaused) return;
    const relicCount = Object.values(this.player.upgradeCounts).reduce(
      (a, b) => a + b,
      0,
    );
    const offers = pickUpgrades(this.player, 3, {
      ...opts,
      floor: this.dungeonFloor,
      relicCount,
      curseCount: this.countCurses(),
    });
    if (!offers.length) return;
    this.uiPaused = true;
    this.pauseReason = "upgrade";
    this.physics.world.pause();
    const tagText = (o) =>
      (o.tags ?? []).map((t) => TAG_BONUSES[t]?.label ?? t).join("/");
    bus.emit("game:offers", {
      offers: offers.map((o) => ({
        id: o.id,
        name: o.cursed ? `☠ ${o.name}` : o.name,
        icon: o.icon,
        rarity: o.rarity,
        desc: o.tags?.length ? `${o.desc} · ${tagText(o)}` : o.desc,
      })),
      floor: this.dungeonFloor,
      room: this.currentRoom.type,
    });
  }

  offerDescend() {
    if (this.over) return;
    this.uiPaused = true;
    this.pauseReason = "descend";
    this.physics.world.pause();
    bus.emit("game:descend-offer", {
      floor: this.dungeonFloor,
      hp: Math.round(this.player.stats.hp),
      maxHp: Math.round(this.player.stats.maxHp),
      kills: this.run.kills,
      gloam: Math.round(this.run.gloam),
    });
  }

  descend() {
    this.dungeonFloor++;
    this.dungeon = generateDungeon(
      this.dungeonFloor,
      floorSeed(this.baseSeed, this.dungeonFloor),
    );
    this.player.heal(this.player.stats.maxHp * 0.25);
    this.loadRoom(this.dungeon.start, null, true);
    this.toast(`Floor ${this.dungeonFloor} · ${themeFor(this.dungeonFloor).name}`);
    audio.play("descend");
  }

  goThroughDoor(dir) {
    if (this.transitioning || !this.roomCleared) return;
    const next = this.dungeon.rooms.get(
      `${this.currentRoom.x + { n: 0, s: 0, e: 1, w: -1 }[dir]},${
        this.currentRoom.y + { n: -1, s: 1, e: 0, w: 0 }[dir]
      }`,
    );
    if (!next) return;
    this.transitioning = true;
    audio.play("door");
    this.doorSweep(dir);
    this.cameras.main.fadeOut(180, 0, 0, 0);
    this.cameras.main.once(
      Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
      () => {
        this.loadRoom(next, dir);
        this.cameras.main.fadeIn(220, 0, 0, 0);
        this.transitioning = false;
      },
    );
  }

  // A soft accent band sweeps across the screen in the direction of travel,
  // so a room change reads as passing through a door rather than a hard cut.
  doorSweep(dir) {
    if (this.reducedMotion) return;
    const vec = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir] ?? [0, -1];
    const horizontal = vec[0] !== 0;
    const accent = this.theme?.accent ?? 0x5eead4;
    const g = this.add
      .graphics()
      .setDepth(28)
      .setScrollFactor(0)
      .setBlendMode(Phaser.BlendModes.ADD);
    const strips = 16;
    for (let i = 0; i < strips; i++) {
      const t = i / strips;
      g.fillStyle(accent, 0.26 * (1 - t) ** 1.4);
      if (horizontal) g.fillRect(0, (VIEW.height * t) / strips, VIEW.width, VIEW.height / strips);
      else g.fillRect((VIEW.width * t) / strips, 0, VIEW.width / strips, VIEW.height);
    }
    const alphaScale = this.settings.reduceFlash ? 0.4 : 1;
    g.setAlpha(alphaScale);
    g.x = horizontal ? -vec[0] * VIEW.width : 0;
    g.y = horizontal ? 0 : -vec[1] * VIEW.height;
    this.tweens.add({
      targets: g,
      x: horizontal ? vec[0] * VIEW.width : 0,
      y: horizontal ? 0 : vec[1] * VIEW.height,
      alpha: 0,
      duration: 300,
      ease: "Sine.easeIn",
      onComplete: () => g.destroy(),
    });
  }

  checkDoors() {
    if (!this.roomCleared || this.transitioning) return;
    for (const { dir, rect } of this.doorRects) {
      if (Phaser.Geom.Rectangle.Contains(rect, this.player.x, this.player.y)) {
        this.goThroughDoor(dir);
        return;
      }
    }
  }

  clearRoomEntities() {
    for (const e of [...this.enemies]) {
      this.removeEnemyOutline(e);
      if (!e.dead) {
        e.dead = true;
        e.shadow?.destroy();
        e.sprite?.destroy();
      }
    }
    this.enemies = [];
    if (this.enemyGroup) this.enemyGroup.clear(true, true);
    for (const group of [this.playerBolts, this.enemyBolts, this.pickups]) {
      if (!group) continue;
      group.getChildren().forEach((c) => {
        group.killAndHide(c);
        if (c.body) c.body.enable = false;
      });
    }
    for (const obj of this.roomObjects) {
      this.tweens.killTweensOf(obj);
      obj.destroy();
    }
    this.roomObjects = [];
    this.obstacleGroup?.clear(true, true);
    this.obstacleRects = [];
    this.hazardState = [];
    this.interactables = [];
    if (this.wallG) {
      this.wallG.destroy();
      this.wallG = null;
    }
    this.boss = null;
  }

  // ------------------------------------------------------------------
  // Room dressing: obstacles, hazards and special rooms
  // ------------------------------------------------------------------
  buildObstacles(room) {
    for (const o of room.obstacles ?? []) {
      const block = this.add
        .rectangle(o.x, o.y, o.w, o.h, 0x1c2739)
        .setDepth(5)
        .setStrokeStyle(2, 0x2b3a52, 0.9);
      this.physics.add.existing(block, true);
      this.obstacleGroup.add(block);

      const cap = this.add
        .rectangle(o.x, o.y - o.h / 2 + 5, o.w - 10, 5, 0x31425e, 0.9)
        .setDepth(5);
      const foot = this.add
        .rectangle(o.x, o.y + o.h / 2 - 4, o.w - 6, 3, 0x0a101a, 0.8)
        .setDepth(5);
      this.roomObjects.push(cap, foot);
    }
  }

  buildHazards(room) {
    for (const def of room.hazards ?? []) {
      const g = this.add.graphics().setDepth(3);
      this.roomObjects.push(g);
      if (def.kind === "spike") {
        this.hazardState.push({
          def,
          g,
          phase: "idle",
          nextAt: this.time.now + 700 + Math.random() * 900,
          hit: new Set(),
        });
      } else {
        g.fillStyle(0xfb923c, 0.14);
        g.fillCircle(def.x, def.y, def.r);
        g.fillStyle(0xffb454, 0.1);
        g.fillCircle(def.x, def.y, def.r * 0.66);
        g.fillStyle(0xfde68a, 0.12);
        g.fillCircle(def.x, def.y, def.r * 0.3);
        for (let i = 0; i < 10; i++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.random() * def.r * 0.85;
          g.fillStyle(0xfde68a, 0.25);
          g.fillCircle(def.x + Math.cos(a) * d, def.y + Math.sin(a) * d, 1.6);
        }
        this.hazardState.push({ def, g, kind: "ember" });
      }
    }
  }

  buildFountain(room) {
    const x = PLAY.cx;
    const y = PLAY.cy;
    const glow = this.add
      .image(x, y, "glow")
      .setDepth(2)
      .setTint(0x5eead4)
      .setAlpha(0.18)
      .setScale(2.4)
      .setBlendMode(Phaser.BlendModes.ADD);
    const ring = this.add
      .image(x, y, "rune")
      .setDepth(2)
      .setTint(0x5eead4)
      .setAlpha(0.22)
      .setScale(0.75);
    this.tweens.add({ targets: ring, angle: 360, duration: 60000, repeat: -1 });
    const basin = this.add.graphics().setDepth(3);
    basin.fillStyle(0x0b1420, 1);
    basin.fillCircle(x, y, 36);
    basin.lineStyle(3, 0x5eead4, 0.8);
    basin.strokeCircle(x, y, 36);
    basin.lineStyle(1, 0x5eead4, 0.35);
    basin.strokeCircle(x, y, 25);
    basin.fillStyle(0x5eead4, 0.2);
    basin.fillCircle(x, y, 20);
    const label = this.add
      .text(
        x,
        y + 52,
        room.fountainUsed ? "The waters are still" : "Drink · heal + cleanse",
        {
          fontFamily: FONT,
          fontSize: "11px",
          color: room.fountainUsed ? "#8fa0b8" : "#5eead4",
        },
      )
      .setOrigin(0.5)
      .setDepth(7);
    this.roomObjects.push(glow, ring, basin, label);
    this.interactables.push({ kind: "fountain", x, y, room, label });
  }

  buildShop(room) {
    if (!room.shopStock) room.shopStock = this.rollShopStock();
    const xs = [PLAY.cx - 150, PLAY.cx, PLAY.cx + 150];
    room.shopStock.forEach((item, i) => {
      const x = xs[i];
      const y = PLAY.cy;
      const base = this.add
        .image(x, y + 10, "rune")
        .setDepth(2)
        .setTint(0xffb454)
        .setAlpha(0.16)
        .setScale(0.3);
      const icon = this.add
        .image(x, y - 12, item.kind === "heart" ? "heart" : "shard")
        .setDepth(3)
        .setScale(item.kind === "heart" ? 1.8 : 2.6)
        .setTint(item.kind === "heart" ? 0xef4444 : 0xffb454)
        .setBlendMode(Phaser.BlendModes.ADD);
      const label = this.add
        .text(x, y + 40, this.shopLabel(item), {
          fontFamily: FONT,
          fontSize: "10px",
          color: item.sold ? "#55657e" : "#ffb454",
          align: "center",
        })
        .setOrigin(0.5)
        .setDepth(7);
      this.roomObjects.push(base, icon, label);
      this.interactables.push({ kind: "shop", x, y, item, label });
    });
  }

  shopLabel(item) {
    if (item.sold) return "Sold";
    return `${item.name}\n${item.price} gloam`;
  }

  rollShopStock() {
    const relicCount = Object.values(this.player.upgradeCounts).reduce(
      (a, b) => a + b,
      0,
    );
    const relic = pickUpgrades(this.player, 1, {
      floor: this.dungeonFloor,
      relicCount,
      curseCount: this.countCurses(),
    })[0];
    return [
      {
        kind: "relic",
        id: relic?.id ?? null,
        name: relic ? `${relic.icon} ${relic.cursed ? "☠ " : ""}${relic.name}` : "Empty",
        price: 30,
        sold: !relic,
      },
      { kind: "heart", name: "Heart", price: 12, sold: false },
      { kind: "reforge", name: "Reforge", price: 35, sold: false },
    ];
  }

  updateInteractables(now) {
    for (const it of this.interactables) {
      const d = Math.hypot(this.player.x - it.x, this.player.y - it.y);
      if (it.kind === "fountain") {
        if (!it.room.fountainUsed && d < 48) this.useFountain(it);
      } else if (it.kind === "shop" && !it.item.sold && d < 36) {
        this.tryShopPurchase(it, now);
      }
    }
  }

  useFountain(it) {
    it.room.fountainUsed = true;
    this.player.heal(this.player.stats.maxHp * 0.3);
    const curse = this.cleanseCurse();
    it.label.setText("The waters are still").setColor("#8fa0b8");
    this.burst(it.x, it.y, 0x5eead4, 22);
    this.ringBurst(it.x, it.y, 0x5eead4);
    audio.play("heart");
    this.toast(
      curse ? `Fountain cleanses ${curse.name}` : "Fountain · wounds close",
    );
    this.emitHud();
  }

  tryShopPurchase(it, now) {
    const item = it.item;
    if (this.run.gloam < item.price) {
      if (now >= (it.msgAt ?? 0)) {
        it.msgAt = now + 1600;
        this.toast(`Need ${item.price} gloam`);
      }
      return;
    }
    this.run.gloam -= item.price;
    item.sold = true;
    if (item.kind === "relic") {
      const upg = upgradeById(item.id);
      if (upg) {
        this.player.applyUpgrade(upg);
        this.applySetBonuses();
        this.toast(`Claimed ${upg.icon} ${upg.name}`);
      }
    } else if (item.kind === "heart") {
      this.player.heal(this.player.stats.maxHp * 0.3);
    } else {
      this.reforge();
    }
    it.label.setText("Sold").setColor("#55657e");
    audio.play("upgrade");
    this.emitHud();
  }

  reforge() {
    const options = Object.keys(this.player.upgradeCounts)
      .map((id) => upgradeById(id))
      .filter(
        (u) => u && !u.cursed && (this.player.upgradeCounts[u.id] ?? 0) < u.max,
      );
    if (!options.length) {
      this.player.heal(this.player.stats.maxHp * 0.2);
      this.toast("Nothing to reforge · healed instead");
      return;
    }
    const upg = options[Math.floor(Math.random() * options.length)];
    this.player.applyUpgrade(upg);
    this.applySetBonuses();
    this.toast(`Reforged ${upg.icon} ${upg.name}`);
  }

  countCurses() {
    let n = 0;
    for (const id of Object.keys(this.player.upgradeCounts)) {
      if (upgradeById(id)?.cursed) n += this.player.upgradeCounts[id];
    }
    return n;
  }

  cleanseCurse() {
    const ids = Object.keys(this.player.upgradeCounts).filter(
      (id) => upgradeById(id)?.cursed,
    );
    if (!ids.length) return null;
    const id = ids[ids.length - 1];
    const upg = upgradeById(id);
    upg.undo?.(this.player);
    if ((this.player.upgradeCounts[id] ?? 0) <= 1) {
      delete this.player.upgradeCounts[id];
    } else {
      this.player.upgradeCounts[id]--;
    }
    this.player.stats.hp = Math.min(
      this.player.stats.hp,
      this.player.stats.maxHp,
    );
    return upg;
  }

  applySetBonuses() {
    const counts = {};
    for (const id of Object.keys(this.player.upgradeCounts)) {
      const upg = upgradeById(id);
      for (const tag of upg?.tags ?? []) counts[tag] = (counts[tag] ?? 0) + 1;
    }
    for (const [tag, count] of Object.entries(counts)) {
      const def = TAG_BONUSES[tag];
      if (!def) continue;
      let tier = -1;
      def.tiers.forEach((t, i) => {
        if (count >= t.count) tier = i;
      });
      const had = this.tagTiers[tag] ?? -1;
      for (let i = had + 1; i <= tier; i++) {
        def.tiers[i].apply(this.player);
        this.toast(`${def.label} set · ${def.tiers[i].desc}`);
        this.ringBurst(this.player.x, this.player.y, 0x5eead4);
        audio.play("upgrade");
      }
      this.tagTiers[tag] = Math.max(had, tier);
    }
  }

  discoverAdjacentSecrets(room) {
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
    ]) {
      const next = this.dungeon.rooms.get(`${room.x + dx},${room.y + dy}`);
      if (next?.type === "secret" && !next.discovered) {
        next.discovered = true;
        this.toast("A hidden cache reveals itself");
        audio.play("door");
        this.emitMap();
      }
    }
  }

  updateHazards(dt, now) {
    if (!this.hazardState.length) return;
    const scale = BALANCE.enemyDamage(
      this.dungeonFloor,
      this.currentRoom?.depth ?? 0,
    );
    for (const h of this.hazardState) {
      if (h.def.kind === "spike") {
        if (now >= h.nextAt) {
          if (h.phase === "idle") {
            h.phase = "warn";
            h.nextAt = now + 900;
            h.hit = new Set();
          } else if (h.phase === "warn") {
            h.phase = "active";
            h.nextAt = now + 520;
          } else {
            h.phase = "idle";
            h.nextAt = now + 1900 + Math.random() * 900;
          }
        }
        this.drawSpikes(h, now);
        if (h.phase === "active" && !this.roomCleared) {
          this.spikeDamage(h, 9 * scale);
        }
      } else {
        h.g.setAlpha(0.6 + 0.4 * Math.sin(now / 260 + h.def.x));
        if (!this.roomCleared) this.emberDamage(h, 3.5 * scale, now);
      }
    }
  }

  drawSpikes(h, now) {
    const g = h.g;
    const { x, y, w, h: hh } = h.def;
    const left = x - w / 2;
    const top = y - hh / 2;
    g.clear();
    g.fillStyle(0x0a101a, 0.85);
    g.fillRect(left, top, w, hh);
    const warn = h.phase === "warn";
    const active = h.phase === "active";
    g.lineStyle(
      1,
      0xef4444,
      warn ? 0.55 + 0.35 * Math.sin(now / 55) : active ? 0.9 : 0.2,
    );
    g.strokeRect(left, top, w, hh);
    const cols = 4;
    const rows = 3;
    const cw = w / cols;
    const ch = hh / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const px = left + cw * (i + 0.5);
        const py = top + ch * (j + 0.5);
        if (active) {
          g.fillStyle(0xef4444, 0.9);
          g.fillTriangle(px - 6, py + 7, px, py - 10, px + 6, py + 7);
          g.fillStyle(0xfecaca, 0.9);
          g.fillTriangle(px - 2, py + 3, px, py - 6, px + 2, py + 3);
        } else {
          g.fillStyle(0xef4444, warn ? 0.4 + 0.3 * Math.sin(now / 55) : 0.12);
          g.fillCircle(px, py, 2.2);
        }
      }
    }
  }

  spikeDamage(h, dmg) {
    const rect = new Phaser.Geom.Rectangle(
      h.def.x - h.def.w / 2,
      h.def.y - h.def.h / 2,
      h.def.w,
      h.def.h,
    );
    if (Phaser.Geom.Rectangle.Contains(rect, this.player.x, this.player.y)) {
      this.player.takeDamage(dmg);
    }
    for (const e of [...this.enemies]) {
      if (e.dead || h.hit.has(e)) continue;
      if (!Phaser.Geom.Rectangle.Contains(rect, e.x, e.y)) continue;
      h.hit.add(e);
      e.takeDamage(dmg, { noKnockback: true });
    }
  }

  emberDamage(h, dmg, now) {
    const reach = (obj, radius) =>
      Math.hypot(obj.x - h.def.x, obj.y - h.def.y) < h.def.r + radius;
    if (reach(this.player, this.player.radius)) this.player.takeDamage(dmg);
    for (const e of [...this.enemies]) {
      if (e.dead || now < (e.emberNextAt ?? 0)) continue;
      if (!reach(e, e.radius)) continue;
      e.emberNextAt = now + 700;
      e.takeDamage(dmg, { noKnockback: true });
    }
  }

  onBoltHitsObstacle(a, b) {
    for (const obj of [a, b]) {
      if (this.playerBolts.contains(obj)) {
        this.killBolt(obj, this.playerBolts);
        return;
      }
      if (this.enemyBolts.contains(obj)) {
        this.killBolt(obj, this.enemyBolts);
        return;
      }
    }
  }

  // ------------------------------------------------------------------
  // Per-frame
  // ------------------------------------------------------------------
  update(time, delta) {
    if (this.over || this.dying) return;
    const dt = Math.min(50, delta);
    const now = this.time.now;

    if (this.uiPaused) {
      this.attackTell?.clear();
      this.drawJoystick();
      return;
    }

    const k = this.keys;
    const left = k.A.isDown || k.LEFT.isDown;
    const right = k.D.isDown || k.RIGHT.isDown;
    const up = k.W.isDown || k.UP.isDown;
    const down = k.S.isDown || k.DOWN.isDown;
    let x = (right ? 1 : 0) - (left ? 1 : 0);
    let y = (down ? 1 : 0) - (up ? 1 : 0);
    if (this.joystick.active && (this.joystick.vx || this.joystick.vy)) {
      x = this.joystick.vx;
      y = this.joystick.vy;
    }

    const dash =
      Phaser.Input.Keyboard.JustDown(k.SPACE) ||
      Phaser.Input.Keyboard.JustDown(k.SHIFT) ||
      this.touchFlags.dash;
    const ability =
      Phaser.Input.Keyboard.JustDown(k.E) || this.touchFlags.ability;
    this.touchFlags.dash = false;
    this.touchFlags.ability = false;

    this.player.update(dt, now, { x, y, dash, ability });
    if (this.player.stats.hp < this.lastHp) {
      this.roomDamage += this.lastHp - this.player.stats.hp;
    }
    this.lastHp = this.player.stats.hp;

    for (const e of [...this.enemies]) {
      e.update(dt, now, this.player);
      animateEnemy(this, e, now);
      if (e.boss && this.bossAura) {
        this.bossAura.setPosition(e.x, e.y + 8);
        this.bossAura.setAlpha(0.14 + Math.sin(now / 300) * 0.04);
      }
    }
    this.separateEnemies();
    this.updateEnemyOutlines();
    this.checkBossPhase();

    this.updateHazards(dt, now);
    this.updateInteractables(now);
    this.updateBolts(now);
    this.updatePickups(dt, now);
    this.updateAttackTell(now);
    this.updateCombo(dt, now);
    this.atmosphere?.update(dt, now);
    if (this.portraitPlay) this.frameCamera();
    this.drawJoystick();
    this.drawEdgeIndicators();

    if (now >= this.hudTickAt) {
      this.emitHud();
      this.hudTickAt = now + 100;
    }
    if (now > this.doorGraceUntil) this.checkDoors();
  }

  // Bodies never overlap: push stacked enemies apart each frame. Bosses
  // push others but are never pushed themselves.
  separateEnemies() {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead || !a.sprite?.body) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead || !b.sprite?.body) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.radius + b.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const overlap = min - d;
        const nx = dx / d;
        const ny = dy / d;
        const shareA = a.boss ? 0 : b.boss ? 1 : 0.5;
        const shareB = b.boss ? 0 : a.boss ? 1 : 0.5;
        a.sprite.body.position.x -= nx * overlap * shareA;
        a.sprite.body.position.y -= ny * overlap * shareA;
        b.sprite.body.position.x += nx * overlap * shareB;
        b.sprite.body.position.y += ny * overlap * shareB;
      }
    }
  }

  // Portrait phones: the camera follows the hero manually so the narrow
  // visible slice stays centred on the action; desktop/landscape keeps the
  // whole room framed. Manual scrolling avoids Phaser's follow-lerp state,
  // which can go NaN across an orientation change.
  applyViewMode() {
    if (!this.player) return;
    const portrait = window.innerHeight > window.innerWidth;
    const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
    this.portraitPlay = portrait && coarse;
    this.edgeG?.setVisible(this.portraitPlay);
    this.frameCamera();
  }

  frameCamera() {
    const cam = this.cameras.main;
    if (!this.player || !cam) return;
    if (!Number.isFinite(cam.scrollX) || !Number.isFinite(cam.scrollY)) {
      cam.scrollX = 0;
      cam.scrollY = 0;
    }
    if (this.portraitPlay) {
      cam.scrollX = Phaser.Math.Clamp(
        this.player.x - cam.width / 2,
        -560,
        560,
      );
      cam.scrollY = 0;
    } else {
      cam.scrollX = 0;
      cam.scrollY = 0;
    }
  }

  // Chevrons at the edges of the visible slice for enemies outside it.
  drawEdgeIndicators() {
    const g = this.edgeG;
    if (!g) return;
    g.clear();
    if (!this.portraitPlay) return;
    const cam = this.cameras.main;
    const half = 116;
    const cx = cam.width / 2;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const sx = e.x - cam.scrollX;
      if (sx >= cx - half && sx <= cx + half) continue;
      const dir = sx < cx - half ? -1 : 1;
      const edge = cx + dir * half;
      const y = Math.max(64, Math.min(cam.height - 76, e.y - cam.scrollY));
      const col = e.boss ? 0xf472b6 : e.def.elite ? 0xffb454 : 0xa78bfa;
      g.fillStyle(col, 0.16);
      g.fillCircle(edge, y, 10);
      g.fillStyle(col, 0.9);
      g.fillTriangle(
        edge + dir * 9,
        y,
        edge - dir * 5,
        y - 6,
        edge - dir * 5,
        y + 6,
      );
    }
  }

  drawJoystick() {    const g = this.joyG;
    if (!g) return;
    g.clear();
    if (!this.joystick.active) return;
    const { ox, oy, vx, vy } = this.joystick;
    g.fillStyle(0xe8eef9, 0.06);
    g.fillCircle(ox, oy, 58);
    g.lineStyle(2, 0xe8eef9, 0.18);
    g.strokeCircle(ox, oy, 58);
    g.fillStyle(0x5eead4, 0.35);
    g.fillCircle(ox + vx * 46, oy + vy * 46, 22);
    g.lineStyle(2, 0x5eead4, 0.6);
    g.strokeCircle(ox + vx * 46, oy + vy * 46, 22);
  }

  // A readable wind-up for the auto-attack: the last stretch of the cooldown
  // fills an arc (melee) or an aim line (ranged) towards the current target,
  // so the strike never comes out of nowhere.
  updateAttackTell(now) {
    const g = this.attackTell;
    if (!g) return;
    g.clear();
    const p = this.player;
    if (!p || p.dead) return;
    const WIND = Math.min(180, Math.max(90, (1000 / p.stats.attackRate) * 0.4));
    const remaining = p.nextAttackAt - now;
    if (!(remaining > 0 && remaining <= WIND)) return;
    const target = this.nearestEnemy(p.x, p.y, p.stats.range + 40);
    if (!target) return;

    const k = 1 - remaining / WIND;
    const eased = k * k;
    const angle = Math.atan2(target.y - p.y, target.x - p.x);
    const color = this.cls.color;
    const pulse = this.reducedMotion ? 0.7 : 0.55 + 0.45 * Math.sin(now / 45);

    if (this.cls.attackStyle === "melee") {
      const r = p.stats.range * (0.78 + 0.22 * eased);
      const half = (this.cls.arc / 2) * (0.55 + 0.45 * eased);
      g.lineStyle(2, color, 0.16 + 0.32 * eased);
      g.beginPath();
      g.arc(p.x, p.y, r, angle - half, angle + half, false);
      g.strokePath();
      g.fillStyle(0xffffff, (0.25 + 0.45 * eased) * pulse);
      g.fillCircle(p.x + Math.cos(angle) * r, p.y + Math.sin(angle) * r, 1.8 + 2 * eased);
    } else {
      const len = Math.min(190, Math.hypot(target.x - p.x, target.y - p.y));
      const ex = p.x + Math.cos(angle) * len;
      const ey = p.y + Math.sin(angle) * len;
      g.lineStyle(1.5, color, 0.14 + 0.3 * eased);
      g.lineBetween(p.x, p.y, ex, ey);
      g.fillStyle(0xffffff, (0.2 + 0.4 * eased) * pulse);
      g.fillCircle(ex, ey, 1.5 + 1.5 * eased);
    }
  }

  updateBolts(now) {
    for (const b of this.playerBolts.getChildren()) {
      if (!b.active) continue;
      if (now > b.getData("expires")) {
        this.killBolt(b, this.playerBolts);
        continue;
      }
      // Short colour-matched trail behind player shots.
      const nextTrail = b.getData("nextTrail") ?? 0;
      if (now >= nextTrail) {
        b.setData("nextTrail", now + 38);
        this.spawnTrail(b, b.getData("color"), b.scaleX * 0.9, 0.42);
      }
      if (b.getData("homing")) {
        const target = this.nearestEnemy(b.x, b.y, 340);
        if (target) {
          const desired = Math.atan2(target.y - b.y, target.x - b.x);
          const current = Math.atan2(b.body.velocity.y, b.body.velocity.x);
          const next = Phaser.Math.Angle.RotateTo(current, desired, 0.16);
          const speed = Math.hypot(b.body.velocity.x, b.body.velocity.y);
          this.physics.velocityFromRotation(next, speed, b.body.velocity);
        }
      }
    }
    for (const b of this.enemyBolts.getChildren()) {
      if (!b.active) continue;
      if (now > b.getData("expires")) {
        this.killBolt(b, this.enemyBolts);
        continue;
      }
      this.checkGraze(b, now);
      const nextTrail = b.getData("nextTrail") ?? 0;
      if (now >= nextTrail) {
        b.setData("nextTrail", now + 60);
        this.spawnTrail(b, b.tintTopLeft || 0xef4444, b.scaleX * 0.8, 0.28);
      }
    }
  }

  // Near-miss reward: a shot that slips past inside i-frames (or just close)
  // sparks a "grazed" flourish and refunds a sliver of ability cooldown.
  checkGraze(bolt, now) {
    if (bolt.getData("grazed")) return;
    const p = this.player;
    if (!p || p.dead) return;
    const d = Math.hypot(bolt.x - p.x, bolt.y - p.y);
    const iframe = now < p.invulnUntil;
    // Too close means it is a hit, not a graze.
    if (d < p.radius + 4) return;
    if (d > p.radius + (iframe ? 26 : 17)) return;

    bolt.setData("grazed", true);
    if (now - this.grazeAt < 90) return;
    this.grazeAt = now;

    const col = iframe ? 0x5eead4 : 0xffe08a;
    const mx = (bolt.x + p.x) / 2;
    const my = (bolt.y + p.y) / 2;
    this.burst(mx, my, col, iframe ? 10 : 6);
    const refund = iframe ? 160 : 90;
    p.abilityReadyAt = Math.max(now, p.abilityReadyAt - refund);
    this.damageText(p.x, p.y - 26, iframe ? "GRAZED" : "NEAR", cssHex(col), 11);
    audio.play("pickup");
  }

  updatePickups(dt, now) {
    for (const p of this.pickups.getChildren()) {
      if (!p.active) continue;
      const dx = this.player.x - p.x;
      const dy = this.player.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const magnet = 90 + this.player.stats.pickupRadius;
      if (d < magnet) {
        const speed = 240 + (magnet - d) * 3;
        p.body.velocity.x = (dx / d) * speed;
        p.body.velocity.y = (dy / d) * speed;
      }
      if (d < 24) this.collectPickup(p);
    }
  }

  collectPickup(p) {
    const kind = p.getData("kind");
    if (kind === "gloam") {
      this.run.gloam +=
        (p.getData("value") ?? 1) * (this.player.stats.gloamMult ?? 1);
      audio.play("pickup");
    } else if (kind === "heart") {
      this.player.heal(18);
      audio.play("heart");
    }
    this.burst(p.x, p.y, kind === "heart" ? 0xef4444 : 0x5eead4, 8);
    this.pickups.killAndHide(p);
    if (p.body) p.body.enable = false;
    this.emitHud();
  }

  // ------------------------------------------------------------------
  // Combat helpers
  // ------------------------------------------------------------------
  nearestEnemy(x, y, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------
  // Combo / killstreak
  // ------------------------------------------------------------------
  registerKill(x, y, e) {
    const c = this.combo;
    if (!c) return;
    const now = this.time.now;
    if (now > c.expiresAt) c.count = 0;
    c.count++;
    c.peak = Math.max(c.peak, c.count);
    c.expiresAt = now + c.window;
    c.mult = 1 + Math.min(2, c.count * 0.08);
    c.punch = 1;

    const col = comboColor(c.count);
    if (c.count % 5 === 0) {
      this.ringBurst(x, y, col);
      this.burst(x, y, col, 10);
      this.damageText(
        x,
        y - (e?.def?.radius ?? 16) - 20,
        `CHAIN ×${c.mult.toFixed(1)}`,
        cssHex(col),
        12,
      );
      audio.play("crit");
    } else if (c.count >= 3) {
      this.burst(x, y, col, 3);
    }
  }

  comboLootBonus() {
    return Math.min(3, Math.floor((this.combo?.count ?? 0) / 5));
  }

  resetCombo(quiet = false) {
    const c = this.combo;
    if (!c) return;
    if (!quiet && c.count >= 5) {
      this.damageText(
        this.player.x,
        this.player.y - 30,
        "COMBO LOST",
        "#ef4444",
        11,
      );
    }
    c.count = 0;
    c.mult = 1;
    c.expiresAt = 0;
    c.punch = 0;
    c._numText = null;
    c._labelText = null;
    c._col = null;
    this.comboG?.clear();
    this.comboGlow?.setVisible(false);
    this.comboNum?.setVisible(false);
    this.comboLabel?.setVisible(false);
    this.atmosphere?.setTension(0);
  }

  updateCombo(dt, now) {
    const c = this.combo;
    const g = this.comboG;
    if (!c || !g) return;
    if (c.count > 0 && now >= c.expiresAt) this.resetCombo(true);
    c.punch = Math.max(0, c.punch - dt / 240);
    const active = c.count > 0;
    this.comboGlow.setVisible(active);
    this.comboNum.setVisible(active);
    this.comboLabel.setVisible(active);
    g.clear();
    if (!active) {
      this.atmosphere?.setTension(0);
      return;
    }

    const x = this.comboX;
    const y = this.comboY;
    const col = comboColor(c.count);
    const hot = Math.min(1, c.count / 18);
    const frac = clamp((c.expiresAt - now) / c.window, 0, 1);
    const pulse = this.reducedMotion ? 0 : 0.5 + 0.5 * Math.sin(now / 90);

    // Left accent and one pip per five kills.
    g.fillStyle(col, 0.85);
    g.fillRect(x - 8, y - 13, 2, 27);
    for (let i = 0; i < 5; i++) {
      g.fillStyle(col, i < Math.min(5, Math.ceil(c.count / 5)) ? 0.9 : 0.14);
      g.fillCircle(x + 2 + i * 9, y - 20, 1.6);
    }
    // Decay bar: the window draining until the chain drops.
    g.fillStyle(0xffffff, 0.07);
    g.fillRect(x, y + 24, 112, 2);
    g.fillStyle(col, 0.55 + hot * 0.35);
    g.fillRect(x, y + 24, 112 * frac, 2);

    this.comboGlow
      .setPosition(x + 30, y)
      .setAlpha(0.12 + hot * 0.2 + c.punch * 0.18)
      .setScale(0.75 + hot * 0.9 + c.punch * 0.45 + pulse * 0.05);

    // Text/colour setters rebuild the text texture, so only touch them when
    // the value actually changes.
    const numText = `×${c.mult.toFixed(1)}`;
    if (c._numText !== numText) {
      c._numText = numText;
      this.comboNum.setText(numText);
    }
    const labelText = `COMBO ${c.count}`;
    if (c._labelText !== labelText) {
      c._labelText = labelText;
      this.comboLabel.setText(labelText);
    }
    if (c._col !== col) {
      c._col = col;
      this.comboNum.setColor(cssHex(col));
      this.comboLabel.setColor(cssHex(col));
      this.comboGlow.setTint(col);
    }
    this.comboNum.setScale(1 + c.punch * 0.26);
    this.comboLabel.setAlpha(0.7);
    this.atmosphere?.setTension(hot * 0.8 + c.punch * 0.2);
  }

  damageEnemy(enemy, amount, opts = {}) {
    if (!enemy || enemy.dead) return;
    const from = opts.from ?? this.player;
    let dmg = amount;
    if (from.stats.executioner && enemy.hp / enemy.maxHp < 0.3) {
      dmg *= 1 + from.stats.executioner;
    }
    enemy.hitAt = this.time.now;
    enemy.takeDamage(dmg, opts);
    if (from.stats.lifesteal) from.heal(dmg * from.stats.lifesteal, true);
    if (opts.crit) {
      // Two-frame warm flash on the struck sprite itself, never the white
      // cut-out that the default hit flash uses. Applied in the same tick as
      // the damage so the white tint never reaches the screen.
      this.warmCritFlash(enemy);
      // Crit freeze scales a little with the chain so a hot combo lands
      // heavier, but stays inside the 1-2 frame range that reads as impact
      // rather than a stutter.
      const chain = Math.min(1, (this.combo?.count ?? 0) / 12);
      this.hitstop(74 + Math.round(chain * 26));
      this.impactFlash(enemy.x, enemy.y, 0xffb454, 2);
      this.ringBurst(enemy.x, enemy.y, 0xffb454);
      this.shake(60, 0.006);
      this.punchZoom(0.012);
    } else if (enemy.boss) {
      this.hitstop(22);
    }
  }

  warmCritFlash(enemy) {
    const sprite = enemy?.sprite;
    if (!sprite?.active) return;
    sprite.setTint(0xffb454);
    sprite.setTintMode(Phaser.TintModes.MULTIPLY);
    this.time.delayedCall(28, () => {
      if (sprite.active) sprite.setTint(0xffe6b8);
    });
    // The enemy's own hit flash clears at 60ms; make sure the warm read ends
    // clean even if that timer was invalidated by a kill.
    this.time.delayedCall(66, () => {
      if (sprite.active) {
        sprite.clearTint();
        sprite.setTintMode(Phaser.TintModes.MULTIPLY);
      }
    });
  }

  // Brief freeze-frame on impactful hits. The scene clock keeps running, so
  // delayed resumes are safe; a newer hitstop invalidates older ones.
  hitstop(ms) {
    if (this.uiPaused || this.over || this.dying) return;
    this.hitstopToken = (this.hitstopToken ?? 0) + 1;
    const token = this.hitstopToken;
    this.physics.world.pause();
    this.time.delayedCall(ms, () => {
      if (token !== this.hitstopToken) return;
      if (this.uiPaused || this.over || this.dying) return;
      this.physics.world.resume();
    });
  }

  // Boss-kill beat: a brief slow-motion hold instead of a plain freeze.
  // Physics and tween/timer playback are scaled; the restore timer is a
  // TimerEvent, so scheduling it at realMs * scale fires after realMs of
  // wall time.
  slowMotion(realMs = 320, scale = 0.35) {
    if (this.over || this.dying || this.uiPaused) return;
    if (this.reducedMotion) {
      this.hitstop(90);
      return;
    }
    // Take over from any hitstop that was just queued for this kill.
    this.hitstopToken = (this.hitstopToken ?? 0) + 1;
    this.physics.world.resume();
    this.restoreSlowMotion();
    this.physics.world.timeScale = 1 / scale;
    this.time.timeScale = scale;
    this.tweens.timeScale = scale;
    this.slowMoToken = (this.slowMoToken ?? 0) + 1;
    const token = this.slowMoToken;
    this.time.delayedCall(realMs * scale, () => {
      if (token !== this.slowMoToken) return;
      this.restoreSlowMotion();
    });
  }

  restoreSlowMotion() {
    this.slowMoToken = (this.slowMoToken ?? 0) + 1;
    if (this.physics?.world) this.physics.world.timeScale = 1;
    if (this.time) this.time.timeScale = 1;
    if (this.tweens) this.tweens.timeScale = 1;
  }

  impactFlash(x, y, color, scale = 1) {
    const img = this.add
      .image(x, y, "glow")
      .setDepth(15)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.2 * scale)
      .setAlpha(0.85 * this.fxFlash);
    this.tweens.add({
      targets: img,
      scale: 0.7 * scale,
      alpha: 0,
      duration: 200,
      ease: "Cubic.easeOut",
      onComplete: () => img.destroy(),
    });
  }

  aoeAt(x, y, radius, damage, opts = {}) {
    this.explosionCircle(x, y, radius, opts.color ?? 0xffffff);
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      if (Math.hypot(e.x - x, e.y - y) <= radius + e.radius) {
        this.damageEnemy(e, damage, {
          crit: Math.random() < this.player.stats.critChance,
          knockback: opts.knockback ?? 220,
        });
        if (opts.stun && !e.boss) e.stunUntil = this.time.now + opts.stun;
      }
    }
    this.shake(160, 0.008);
  }

  firePlayerBolt(opts) {
    const b = this.playerBolts.get(opts.x, opts.y, "bolt");
    if (!b) return;
    b.setActive(true).setVisible(true);
    b.setDepth(12);
    b.setTint(opts.tint ?? 0xffffff);
    b.setScale(opts.scale ?? 1);
    b.setBlendMode(Phaser.BlendModes.ADD);
    b.body.enable = true;
    b.body.reset(opts.x, opts.y);
    b.body.setCircle(5, 2, 2);
    b.setData("hits", new Set());
    b.setData("damage", opts.damage ?? 5);
    b.setData("crit", !!opts.crit);
    b.setData("pierce", opts.pierce ?? 0);
    b.setData("splash", opts.splash ?? 0);
    b.setData("burn", opts.burn ?? 0);
    b.setData("homing", !!opts.homing);
    b.setData("color", opts.tint ?? 0xffffff);
    b.setData("expires", this.time.now + 1700);
    this.physics.velocityFromRotation(
      opts.angle,
      opts.speed ?? 520,
      b.body.velocity,
    );
  }

  fireEnemyBolt({ x, y, angle, speed, damage, tint = 0xef4444, scale = 1 }) {
    const b = this.enemyBolts.get(x, y, "bolt");
    if (!b) return;
    b.setActive(true).setVisible(true);
    b.setDepth(11);
    b.setTint(tint);
    b.setScale(scale);
    b.setBlendMode(Phaser.BlendModes.ADD);
    b.body.enable = true;
    b.body.reset(x, y);
    b.body.setCircle(5, 2, 2);
    b.setData("damage", damage ?? 6);
    b.setData("expires", this.time.now + 2400);
    this.physics.velocityFromRotation(angle, speed ?? 220, b.body.velocity);
  }

  killBolt(bolt, group) {
    group.killAndHide(bolt);
    if (bolt.body) bolt.body.enable = false;
  }

  onBoltHitsEnemy(bolt, sprite) {
    if (!bolt.active || !sprite.active) return;
    const enemy = sprite.getData("ref");
    if (!enemy || enemy.dead) return;
    let hits = bolt.getData("hits");
    if (!hits) {
      hits = new Set();
      bolt.setData("hits", hits);
    }
    if (hits.has(enemy)) return;
    hits.add(enemy);
    this.damageEnemy(enemy, bolt.getData("damage"), {
      crit: bolt.getData("crit"),
      knockback: 90,
    });
    const splash = bolt.getData("splash");
    if (splash > 0) {
      for (const e of [...this.enemies]) {
        if (e === enemy || e.dead) continue;
        if (Math.hypot(e.x - enemy.x, e.y - enemy.y) <= splash) {
          this.damageEnemy(e, bolt.getData("damage") * 0.45, {});
        }
      }
      this.explosionCircle(enemy.x, enemy.y, splash, bolt.getData("color"));
    }
    const burn = bolt.getData("burn");
    if (burn > 0) enemy.applyBurn(burn);
    this.burst(bolt.x, bolt.y, bolt.getData("color"), 5);
    const pierce = bolt.getData("pierce") ?? 0;
    if (pierce > 0) bolt.setData("pierce", pierce - 1);
    else this.killBolt(bolt, this.playerBolts);
  }

  onBoltHitsPlayer(playerSprite, bolt) {
    if (!bolt.active) return;
    this.player.takeDamage(bolt.getData("damage") ?? 6);
    this.burst(bolt.x, bolt.y, 0xef4444, 6);
    this.killBolt(bolt, this.enemyBolts);
  }

  onEnemyTouchesPlayer(playerSprite, sprite) {
    const enemy = sprite.getData("ref");
    if (enemy && !enemy.dead) enemy.touchPlayer(this.player);
  }

  // ------------------------------------------------------------------
  // VFX
  // ------------------------------------------------------------------
  // A tapered, colour-matched streak behind a bolt. Concurrent ghosts are
  // budgeted, so a bullet-hell room degrades gracefully instead of tanking.
  spawnTrail(bolt, color = 0xffffff, scale = 1, alpha = 0.35) {
    if ((this.trailGhosts ?? 0) >= FX_BUDGET.trails) return;
    if (!bolt?.body) return;
    const v = bolt.body.velocity;
    const angle = v && (v.x || v.y) ? Math.atan2(v.y, v.x) : 0;
    const ghost = this.add
      .image(bolt.x, bolt.y, "trail")
      .setOrigin(1, 0.5)
      .setRotation(angle)
      .setDepth(10)
      .setTint(color)
      .setScale(scale, Math.max(0.4, scale * 0.7))
      .setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.trailGhosts = (this.trailGhosts ?? 0) + 1;
    this.tweens.add({
      targets: ghost,
      alpha: 0,
      scaleX: ghost.scaleX * 0.35,
      duration: 190,
      ease: "Cubic.easeOut",
      onComplete: () => {
        ghost.destroy();
        this.trailGhosts = Math.max(0, (this.trailGhosts ?? 1) - 1);
      },
    });
  }

  burst(x, y, color, count = 12) {
    const n = Math.min(FX_BUDGET.burst, count);
    if (this.sparkFx.setParticleTint) this.sparkFx.setParticleTint(color);
    this.sparkFx.explode(n, x, y);
    if (n >= 14) {
      const ring = this.add
        .graphics()
        .setDepth(15)
        .setPosition(x, y)
        .setBlendMode(Phaser.BlendModes.ADD);
      ring.lineStyle(2, color, 0.8);
      ring.strokeCircle(0, 0, 16);
      this.tweens.add({
        targets: ring,
        scale: 3.2,
        alpha: 0,
        duration: 380,
        ease: "Cubic.easeOut",
        onComplete: () => ring.destroy(),
      });
    }
  }

  ringBurst(x, y, color) {
    const g = this.add
      .graphics()
      .setDepth(15)
      .setPosition(x, y)
      .setBlendMode(Phaser.BlendModes.ADD);
    g.lineStyle(3, color, 0.9);
    g.strokeCircle(0, 0, 12);
    this.tweens.add({
      targets: g,
      scale: 6,
      alpha: 0,
      duration: 420,
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  // A full-width canvas name card when a Sentinel arrives.
  showBossCard(boss) {
    const def = boss?.def;
    if (!def) return;
    const hue = def.hue ?? 0xa78bfa;
    const cx = VIEW.width / 2;
    const cy = 80;
    const g = this.add.graphics().setDepth(24);
    g.lineStyle(1, hue, 0.75);
    g.lineBetween(cx - 220, cy + 6, cx - 96, cy + 6);
    g.lineBetween(cx + 96, cy + 6, cx + 220, cy + 6);
    g.fillStyle(hue, 0.9);
    g.fillCircle(cx - 90, cy + 6, 2);
    g.fillCircle(cx + 90, cy + 6, 2);
    const title = this.add
      .text(cx, cy, def.name.toUpperCase(), {
        fontFamily: FONT,
        fontSize: "26px",
        color: "#f5f3ff",
        fontStyle: "bold",
        stroke: "#070b12",
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(25);
    const sub = this.add
      .text(cx, cy + 24, `FLOOR ${this.dungeonFloor} · ${(this.theme?.name ?? "THE VAULT").toUpperCase()}`, {
        fontFamily: FONT,
        fontSize: "9px",
        color: "#c4b5fd",
      })
      .setOrigin(0.5)
      .setDepth(25);

    for (const o of [g, title, sub]) o.setAlpha(0);
    const hold = this.reducedMotion ? 420 : 900;
    this.tweens.add({
      targets: [g, title, sub],
      alpha: 1,
      duration: 170,
      hold,
      yoyo: true,
    });
    if (!this.reducedMotion) {
      title.setScale(1.22);
      this.tweens.add({
        targets: title,
        scaleX: 1,
        scaleY: 1,
        duration: 620,
        ease: "Cubic.easeOut",
      });
    }
    this.time.delayedCall(hold + 520, () => {
      g.destroy();
      title.destroy();
      sub.destroy();
    });
  }

  // The boss owns its phase logic (enemy.js); the scene just watches the
  // phase number and answers each step up with a burst.
  checkBossPhase() {
    const b = this.boss;
    if (!b || b.dead) {
      this.bossPhaseSeen = 0;
      return;
    }
    if (!this.bossPhaseSeen) {
      this.bossPhaseSeen = b.phase;
      return;
    }
    if (b.phase > this.bossPhaseSeen) {
      this.bossPhaseSeen = b.phase;
      this.bossPhaseBurst(b);
    }
  }

  bossPhaseBurst(b) {
    const hue = b.def.hue ?? 0xa78bfa;
    const x = b.x;
    const y = b.y;
    this.ringBurst(x, y, hue);
    this.explosionCircle(x, y, 150, hue);
    this.burst(x, y, hue, 26);
    this.shake(220, 0.009);
    const r = (hue >> 16) & 255;
    const g = (hue >> 8) & 255;
    const bl = hue & 255;
    this.cameras.main.flash(
      160,
      Math.round(r * 0.4),
      Math.round(g * 0.4),
      Math.round(bl * 0.4),
    );
    const ring = this.add
      .graphics()
      .setDepth(14)
      .setPosition(x, y)
      .setBlendMode(Phaser.BlendModes.ADD);
    ring.lineStyle(3, hue, 0.9);
    ring.strokeCircle(0, 0, 18);
    ring.lineStyle(1, 0xffffff, 0.6);
    ring.strokeCircle(0, 0, 10);
    this.tweens.add({
      targets: ring,
      scale: 5.5,
      alpha: 0,
      duration: 520,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
    this.hitstop(60);
    this.damageText(x, y - 60, `PHASE ${b.phase}`, "#ffe08a", 16);
  }

  bossKillBurst(x, y) {
    this.ringBurst(x, y, 0xffe08a);
    this.ringBurst(x, y, 0xa78bfa);
    this.explosionCircle(x, y, 220, 0xffe08a);
    this.burst(x, y, 0xffe08a, 30);
    this.showCenterWord("SENTINEL FELLED", "#ffe08a");
  }

  showCenterWord(text, color = "#ffe08a") {
    const t = this.add
      .text(VIEW.width / 2, 148, text, {
        fontFamily: FONT,
        fontSize: "22px",
        color,
        fontStyle: "bold",
        stroke: "#070b12",
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(26)
      .setAlpha(0)
      .setScale(1.25);
    this.tweens.add({
      targets: t,
      scaleX: 1,
      scaleY: 1,
      duration: 240,
      ease: "Cubic.easeOut",
    });
    this.tweens.add({
      targets: t,
      alpha: 1,
      duration: 200,
      hold: 760,
      yoyo: true,
      onComplete: () => t.destroy(),
    });
  }

  explosionCircle(x, y, radius, color) {
    const g = this.add
      .graphics()
      .setDepth(14)
      .setPosition(x, y)
      .setBlendMode(Phaser.BlendModes.ADD);
    g.fillStyle(color, 0.18);
    g.fillCircle(0, 0, radius);
    g.lineStyle(2, color, 0.75);
    g.strokeCircle(0, 0, radius);
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 300,
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  telegraphCircle(x, y, radius, duration, cb) {
    const g = this.add
      .graphics()
      .setDepth(5)
      .setPosition(x, y)
      .setScale(0.2);
    g.fillStyle(0xef4444, 0.12);
    g.fillCircle(0, 0, radius);
    g.lineStyle(2, 0xef4444, 0.75);
    g.strokeCircle(0, 0, radius);
    this.tweens.add({
      targets: g,
      scale: 1,
      duration,
      ease: "Sine.easeIn",
      onComplete: () => {
        g.destroy();
        cb();
      },
    });
  }

  meleeArc(x, y, angle, range, arc, color) {
    const g = this.add
      .graphics()
      .setDepth(14)
      .setBlendMode(Phaser.BlendModes.ADD);
    g.fillStyle(color, 0.22);
    g.slice(x, y, range, angle - arc / 2, angle + arc / 2, false);
    g.fillPath();
    g.lineStyle(2, color, 0.9);
    g.beginPath();
    g.arc(x, y, range, angle - arc / 2, angle + arc / 2, false);
    g.strokePath();
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 190,
      onComplete: () => g.destroy(),
    });
  }

  dashTrail(player) {
    for (let i = 0; i < 4; i++) {
      this.time.delayedCall(i * 34, () => {
        if (player.dead) return;
        const ghost = this.add
          .image(player.x, player.y, `hero-${player.cls.id}`)
          .setDepth(9)
          .setTint(player.cls.color)
          .setAlpha(0.35)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: ghost,
          alpha: 0,
          duration: 240,
          onComplete: () => ghost.destroy(),
        });
      });
    }
  }

  // Floating numbers stack in lanes above the target instead of printing on
  // top of each other. Lanes expire fast, so the list stays tiny.
  damageText(x, y, text, color = "#e8eef9", size = 14) {
    const now = this.time.now;
    const lanes = this.floatLanes ?? (this.floatLanes = []);
    for (let i = lanes.length - 1; i >= 0; i--) {
      const f = lanes[i];
      if (!f.obj.active || now - f.at > 700) lanes.splice(i, 1);
    }
    let stack = 0;
    for (const f of lanes) {
      if (Math.abs(f.x - x) < 36) stack++;
    }
    const lane = Math.min(4, stack);
    const laneH = Math.max(15, size + 4);
    const tx = x + (lane % 2 === 0 ? 0 : 5);
    const ty = y - lane * laneH;

    const t = this.add
      .text(tx, ty, text, {
        fontFamily: FONT,
        fontSize: `${size}px`,
        color,
        stroke: "#070b12",
        strokeThickness: 3,
        fontStyle: "bold",
      })
      .setOrigin(0.5)
      .setDepth(20 + lane)
      .setScale(size >= 15 ? 1.3 : 1.05);
    lanes.push({ x, at: now, obj: t });
    if (lanes.length > 40) {
      const old = lanes.shift();
      this.tweens.killTweensOf(old.obj);
      old.obj.destroy();
    }
    this.tweens.add({
      targets: t,
      y: ty - 30 - lane * 3,
      scaleX: 1,
      scaleY: 1,
      alpha: 0,
      duration: 560 + lane * 50,
      ease: "Cubic.easeOut",
      onComplete: () => t.destroy(),
    });
  }

  shake(duration, intensity) {
    this.cameras.main.shake(duration, intensity);
  }

  // A tiny camera push that settles back. Never fires with shake off or
  // reduced motion - it is a punch, not information.
  punchZoom(amount = 0.012) {
    if (this.reducedMotion || this.settings.shake === "off") return;
    const cam = this.cameras.main;
    cam.setZoom(1 + amount * (this.settings.shake === "reduced" ? 0.5 : 1));
    this.tweens.add({
      targets: cam,
      zoom: 1,
      duration: 120,
      ease: "Cubic.easeOut",
    });
  }

  onPlayerHurt() {
    this.resetCombo();
    bus.emit("game:hurt");
  }

  spawnPortal(x, y, cb) {
    this.pendingSpawns++;
    const portal = this.add
      .image(x, y, "portal")
      .setDepth(5)
      .setTint(0xa78bfa)
      .setAlpha(0.9)
      .setScale(0.2)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({
      targets: portal,
      scale: 1,
      alpha: 0.4,
      angle: 180,
      duration: 520,
      ease: "Sine.easeOut",
      onComplete: () => {
        portal.destroy();
        this.pendingSpawns = Math.max(0, this.pendingSpawns - 1);
        cb();
        this.checkRoomClear();
      },
    });
  }

  dropPickup(x, y, kind, value = 1) {
    const key = kind === "heart" ? "heart" : "shard";
    const p = this.pickups.get(x, y, key);
    if (!p) return;
    p.setActive(true).setVisible(true);
    p.setDepth(6);
    p.setTint(kind === "heart" ? 0xef4444 : 0x5eead4);
    p.setBlendMode(Phaser.BlendModes.ADD);
    p.body.enable = true;
    p.body.reset(x, y);
    p.body.setCircle(6, key === "heart" ? 3 : 0, key === "heart" ? 2 : 0);
    p.setData("kind", kind);
    p.setData("value", value);
    const a = Math.random() * Math.PI * 2;
    p.body.velocity.x = Math.cos(a) * 80;
    p.body.velocity.y = Math.sin(a) * 80;
    p.body.drag.set(160);
  }

  // ------------------------------------------------------------------
  // HUD / UI plumbing
  // ------------------------------------------------------------------
  emitHud() {
    if (!this.player) return;
    const now = this.time.now;
    const s = this.player.stats;
    bus.emit("hud", {
      hp: Math.max(0, Math.round(s.hp)),
      maxHp: Math.round(s.maxHp),
      floor: this.dungeonFloor,
      theme: this.theme?.name ?? "",
      classId: this.cls.id,
      className: this.cls.name,
      classCss: this.cls.css,
      glyph: this.cls.glyph,
      dash: clamp(1 - (this.player.dashReadyAt - now) / s.dashCd, 0, 1),
      ability: clamp(1 - (this.player.abilityReadyAt - now) / s.abilityCd, 0, 1),
      abilityName: this.cls.ability.name,
      gloam: Math.round(this.run.gloam),
      kills: this.run.kills,
      damage: Math.round(s.damage),
      crit: Math.round(s.critChance * 100),
    });
  }

  emitBoss() {
    if (!this.boss || this.boss.dead) {
      bus.emit("game:boss", null);
      return;
    }
    bus.emit("game:boss", {
      name: this.boss.def.name,
      hp: Math.max(0, Math.round(this.boss.hp)),
      maxHp: this.boss.maxHp,
    });
  }

  emitMap() {
    if (!this.dungeon) return;
    bus.emit("map", {
      floor: this.dungeonFloor,
      cols: this.dungeon.cols,
      rows: this.dungeon.rows,
      rooms: [...this.dungeon.rooms.values()].map((r) => ({
        x: r.x,
        y: r.y,
        type: r.type,
        cleared: r.cleared,
        visited: r.visited,
        current: r === this.currentRoom,
      })),
      current: this.currentRoom
        ? { x: this.currentRoom.x, y: this.currentRoom.y }
        : null,
    });
  }

  toast(text) {
    bus.emit("game:toast", { text });
  }

  togglePause() {
    if (this.over || this.dying) return;
    if (this.uiPaused) {
      if (this.pauseReason === "pause") this.resumeFromPause();
      return;
    }
    this.uiPaused = true;
    this.pauseReason = "pause";
    this.physics.world.pause();
    bus.emit("game:pause", {
      floor: this.dungeonFloor,
      classId: this.classId,
      className: this.cls.name,
    });
  }

  resumeFromPause() {
    if (this.pauseReason !== "pause") return;
    this.resumeFromUi();
    bus.emit("game:resume");
  }

  resumeFromUi() {
    this.uiPaused = false;
    this.pauseReason = null;
    this.physics.world.resume();
  }

  onPlayerDeath() {
    if (this.dying || this.over) return;    this.dying = true;
    this.physics.world.pause();
    this.burst(this.player.x, this.player.y, this.cls.color, 40);
    this.ringBurst(this.player.x, this.player.y, this.cls.color);
    this.player.sprite.setVisible(false);
    this.player.shadow.setVisible(false);
    this.shake(300, 0.014);
    this.cameras.main.flash(200, 120, 10, 30);
    audio.play("death");
    this.time.delayedCall(1000, () => this.endRun("death"));
  }

  endRun(reason) {
    if (this.over) return;
    this.over = true;
    this.uiPaused = true;
    this.dying = false;
    this.physics.world.pause();

    const duration = Math.round((Date.now() - this.run.startedAt) / 1000);
    const save = loadSave();
    const banked = Math.round(this.run.gloam);
    const summary = {
      reason,
      floor: this.dungeonFloor,
      kills: this.run.kills,
      gloam: banked,
      rooms: this.run.rooms,
      bossKills: this.run.bossKills,
      duration,
      classId: this.classId,
      className: this.cls.name,
      classCss: this.cls.css,
      glyph: this.cls.glyph,
      best: Math.max(save.bestFloor, this.dungeonFloor),
      seed: this.baseSeed,
      daily: this.dailyKey,
      curses: this.countCurses(),
      noHitRooms: this.run.noHitRooms,
    };

    writeSave({
      gloam: save.gloam + banked,
      bestFloor: summary.best,
      runs: save.runs + 1,
      kills: save.kills + this.run.kills,
      bossKills: (save.bossKills ?? 0) + this.run.bossKills,
      totalRooms: (save.totalRooms ?? 0) + this.run.rooms,
      playTime: (save.playTime ?? 0) + duration,
      classPlays: {
        ...save.classPlays,
        [this.classId]: (save.classPlays?.[this.classId] ?? 0) + 1,
      },
      classBest: {
        ...save.classBest,
        [this.classId]: Math.max(
          save.classBest?.[this.classId] ?? 0,
          this.dungeonFloor,
        ),
      },
    });

    audio.stopMusic();
    bus.emit("game:boss", null);
    bus.emit("game:over", summary);
  }
}
