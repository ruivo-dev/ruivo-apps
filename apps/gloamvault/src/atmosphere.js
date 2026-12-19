// Living environment: a procedurally-drawn atmosphere layer that sits
// between the arena floor and the wall bands.
//
// Everything here is generated at runtime (no image assets) and capped:
//   - a parallax field of drifting glyphs, one speed per depth,
//   - soft fog sheets that slide across the arena,
//   - torch light shafts leaning in from the corner braziers,
//   - a handful of wandering motes,
//   - a low floor shimmer.
// GameScene owns one instance and calls setup(theme) per room and
// update(dt, now) every frame. Nothing is added to the room's object list,
// so the layer survives room transitions and only rebuilds its tints.

import { VIEW, WALL, PLAY } from "./config.js";

const CAP = {
  glyphs: 9,
  fog: 4,
  shafts: 4,
  motes: 7,
  shimmer: 5,
};

const WRAP = {
  glyphs: 70,
  fog: 320,
  shimmer: 160,
  motes: 24,
};

// Deterministic PRNG so the generated textures look identical every boot.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function wrap(v, min, max) {
  const span = max - min;
  return ((((v - min) % span) + span) % span) + min;
}

const mix = (a, b, t) => {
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

// ---------------------------------------------------------------------------
// Procedural textures (white, so every layer can be tinted per floor theme)
// ---------------------------------------------------------------------------

function drawGlyph(g, variant) {
  const c = 24;
  g.lineStyle(1.6, 0xffffff, 0.9);
  if (variant === 0) {
    g.strokeCircle(c, c, 14);
    g.lineBetween(c, 4, c, 44);
    g.lineBetween(c - 8, 15, c + 8, 15);
    g.lineBetween(c - 6, 33, c + 6, 33);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(c, c, 2.4);
  } else if (variant === 1) {
    g.beginPath();
    g.moveTo(c, 6);
    g.lineTo(c + 16, c);
    g.lineTo(c, 42);
    g.lineTo(c - 16, c);
    g.closePath();
    g.strokePath();
    g.lineBetween(c - 16, c, c + 16, c);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(c, c, 3);
    for (let i = -1; i <= 1; i += 2) {
      g.lineBetween(c + i * 20, c - 8, c + i * 26, c - 2);
      g.lineBetween(c + i * 20, c + 8, c + i * 26, c + 2);
    }
  } else if (variant === 2) {
    g.beginPath();
    g.moveTo(c, 5);
    g.lineTo(c + 17, 41);
    g.lineTo(c - 17, 41);
    g.closePath();
    g.strokePath();
    g.beginPath();
    g.moveTo(c - 8, 30);
    g.lineTo(c, 17);
    g.lineTo(c + 8, 30);
    g.strokePath();
    g.fillStyle(0xffffff, 0.8);
    g.fillCircle(c, 12, 1.8);
    g.fillCircle(c - 12, 38, 1.4);
    g.fillCircle(c + 12, 38, 1.4);
  } else {
    g.lineBetween(c - 13, 6, c - 13, 42);
    g.lineBetween(c + 13, 6, c + 13, 42);
    g.beginPath();
    g.moveTo(c - 13, 14);
    g.lineTo(c + 13, 34);
    g.strokePath();
    g.beginPath();
    g.moveTo(c + 13, 14);
    g.lineTo(c - 13, 34);
    g.strokePath();
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(c, c, 2.6);
    g.fillCircle(c - 13, 6, 1.6);
    g.fillCircle(c + 13, 42, 1.6);
  }
}

function ensureTextures(scene) {
  if (scene.textures.exists("atmo-fog")) return;
  const g = scene.add.graphics();
  const bake = (key, w, h) => {
    g.generateTexture(key, w, h);
    g.clear();
  };

  // Rune-like glyphs: four variants, reused across the parallax field.
  for (let v = 0; v < 4; v++) {
    drawGlyph(g, v);
    bake(`atmo-glyph-${v}`, 48, 48);
  }

  // A soft fog puff: stacked ellipses fading out towards the rim.
  for (let i = 0; i < 18; i++) {
    const t = i / 18;
    g.fillStyle(0xffffff, 0.03);
    g.fillEllipse(128, 64, 252 * (1 - t * 0.82), 116 * (1 - t * 0.78));
  }
  bake("atmo-fog", 256, 128);

  // A downward-widening torch shaft, brightest at the brazier and soft at
  // the edges so it reads as light rather than a hard wedge.
  for (let y = 0; y < 256; y++) {
    const t = y / 255;
    const w = 8 + t * 72;
    const a = 0.55 * (1 - t) ** 1.6;
    for (let x = 0; x < Math.ceil(w); x++) {
      const u = ((x + 0.5) / w) * 2 - 1;
      const fall = 1 - u * u;
      if (fall <= 0) continue;
      g.fillStyle(0xffffff, a * fall);
      g.fillRect(48 - w / 2 + x, y, 1, 1);
    }
  }
  bake("atmo-shaft", 96, 256);

  // A thin floor glint.
  for (let x = 0; x < 128; x++) {
    const k = Math.sin((x / 127) * Math.PI);
    g.fillStyle(0xffffff, k * k * 0.5);
    g.fillRect(x, 6 - k * 2, 1, 4 + k * 4);
  }
  bake("atmo-shimmer", 128, 16);

  g.destroy();
}

// ---------------------------------------------------------------------------
// The layer
// ---------------------------------------------------------------------------

export class Atmosphere {
  constructor(scene) {
    this.scene = scene;
    this.reduced = false;
    this.built = false;
    this.theme = null;
    // 0..1 charge driven by the killstreak combo; brightens the torch shafts
    // and motes so a hot chain makes the room itself feel alive.
    this.tension = 0;
    this.glyphs = [];
    this.fog = [];
    this.shafts = [];
    this.motes = [];
    this.shimmer = [];
    this.objects = [];
  }

  setReducedMotion(on) {
    this.reduced = !!on;
  }

  // Combo charge, 0..1. Cheap setter: the update loop reads it, nothing is
  // rebuilt or allocated.
  setTension(k) {
    const v = Number.isFinite(k) ? k : 0;
    this.tension = Math.max(0, Math.min(1, v));
  }

  // Called once per room (and per floor): builds once, retints on theme change.
  setup(theme) {
    ensureTextures(this.scene);
    if (!this.built) {
      this.build();
      this.built = true;
    }
    if (theme && theme !== this.theme) {
      this.theme = theme;
      this.applyTheme(theme);
    }
  }

  build() {
    const scene = this.scene;
    const rand = Math.random;
    const inside = { x0: WALL + 20, x1: VIEW.width - WALL - 20, y0: WALL + 20, y1: VIEW.height - WALL - 20 };

    // Far parallax: drifting glyphs, each on its own slow orbit.
    for (let i = 0; i < CAP.glyphs; i++) {
      const img = scene.add
        .image(rand() * VIEW.width, rand() * VIEW.height, `atmo-glyph-${i % 4}`)
        .setDepth(1.2)
        .setScrollFactor(0.55 + rand() * 0.2)
        .setScale(0.55 + rand() * 1.5)
        .setRotation(rand() * Math.PI * 2)
        .setAlpha(0.04 + rand() * 0.05)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.glyphs.push({
        img,
        vx: (rand() < 0.5 ? -1 : 1) * (3 + rand() * 7),
        vy: (rand() * 2 - 1) * 2.4,
        rot: (rand() * 2 - 1) * 0.012,
        base: img.alpha,
        phase: rand() * Math.PI * 2,
      });
      this.objects.push(img);
    }

    // Low floor shimmer, kept faint so it never fights the rune ring.
    for (let i = 0; i < CAP.shimmer; i++) {
      const img = scene.add
        .image(rand() * VIEW.width, PLAY.top + 60 + rand() * (PLAY.height - 120), "atmo-shimmer")
        .setDepth(1.4)
        .setScale(0.8 + rand() * 1.4, 0.6 + rand() * 0.6)
        .setAlpha(0.05)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.shimmer.push({
        img,
        vx: (rand() < 0.5 ? -1 : 1) * (2 + rand() * 5),
        base: 0.03 + rand() * 0.04,
        phase: rand() * Math.PI * 2,
      });
      this.objects.push(img);
    }

    // Fog sheets: wide, slow, and layered at different depths.
    for (let i = 0; i < CAP.fog; i++) {
      const img = scene.add
        .image(rand() * VIEW.width, inside.y0 + rand() * (inside.y1 - inside.y0), "atmo-fog")
        .setDepth(2.2 + i * 0.05)
        .setScrollFactor(0.75)
        .setScale(2.2 + rand() * 1.8, 1.2 + rand() * 1.1)
        .setAlpha(0.05)
        .setBlendMode(Phaser.BlendModes.SCREEN);
      this.fog.push({
        img,
        vx: (rand() < 0.5 ? -1 : 1) * (5 + rand() * 11),
        base: 0.03 + rand() * 0.03,
        phase: rand() * Math.PI * 2,
      });
      this.objects.push(img);
    }

    // Torch shafts leaning in from the four corner braziers.
    const torches = [
      [54, 54],
      [VIEW.width - 54, 54],
      [54, VIEW.height - 54],
      [VIEW.width - 54, VIEW.height - 54],
    ];
    torches.forEach(([x, y], i) => {
      const angle = Math.atan2(PLAY.cy - y, PLAY.cx - x);
      const img = scene.add
        .image(x, y, "atmo-shaft")
        .setOrigin(0.5, 0)
        .setDepth(2.5)
        .setRotation(angle - Math.PI / 2)
        .setScale(0.9 + (i % 2) * 0.2, 0.85 + (i % 2) * 0.15)
        .setAlpha(0.5)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.shafts.push({ img, base: 0.5 + (i % 2) * 0.12, phase: i * 1.7 });
      this.objects.push(img);
    });

    // Wandering motes: a small pool, each drifting on its own sine path.
    for (let i = 0; i < CAP.motes; i++) {
      const img = scene.add
        .image(inside.x0 + rand() * (inside.x1 - inside.x0), inside.y0 + rand() * (inside.y1 - inside.y0), "spark")
        .setDepth(3.4)
        .setScale(0.45 + rand() * 0.7)
        .setAlpha(0.2)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.motes.push({
        img,
        dir: rand() * Math.PI * 2,
        speed: 6 + rand() * 12,
        base: 0.14 + rand() * 0.2,
        phase: rand() * Math.PI * 2,
      });
      this.objects.push(img);
    }
  }

  applyTheme(theme) {
    const accent = theme.accent;
    const cool = mix(accent, 0x8fa0b8, 0.55);
    for (const g of this.glyphs) g.img.setTint(accent);
    for (const f of this.fog) f.img.setTint(cool);
    for (const s of this.shimmer) s.img.setTint(accent);
    for (const m of this.motes) m.img.setTint(mix(accent, 0xfff1cf, 0.35));
    // Shafts stay warm: they belong to the amber braziers, not the theme.
    for (const s of this.shafts) s.img.setTint(0xffc46b);
  }

  update(dt, now) {
    if (!this.built) return;
    // dt is in ms; the reduced-motion factor calms every drift at once.
    const k = (this.reduced ? 0.12 : 1) * (dt / 1000);
    const pulse = this.reduced ? 0.5 : 1;
    const tension = this.tension;

    for (const g of this.glyphs) {
      g.img.x = wrap(g.img.x + g.vx * k, -WRAP.glyphs, VIEW.width + WRAP.glyphs);
      g.img.y = wrap(g.img.y + g.vy * k, -WRAP.glyphs, VIEW.height + WRAP.glyphs);
      g.img.rotation += g.rot * k;
      g.img.alpha = g.base * (0.7 + 0.3 * Math.sin(now / 1600 + g.phase) * pulse);
    }

    for (const s of this.shimmer) {
      s.img.x = wrap(s.img.x + s.vx * k, -WRAP.shimmer, VIEW.width + WRAP.shimmer);
      s.img.alpha = s.base * (0.55 + 0.45 * Math.sin(now / 640 + s.phase) * pulse);
    }

    for (const f of this.fog) {
      f.img.x = wrap(f.img.x + f.vx * k, -WRAP.fog, VIEW.width + WRAP.fog);
      f.img.alpha = f.base * (0.75 + 0.25 * Math.sin(now / 2100 + f.phase) * pulse);
    }

    for (const s of this.shafts) {
      s.img.alpha =
        s.base *
        (0.8 + 0.2 * Math.sin(now / 380 + s.phase) * pulse) *
        (1 + tension * 0.7);
    }

    for (const m of this.motes) {
      const wobble = Math.sin(now / 1700 + m.phase) * 0.9;
      m.img.x = wrap(
        m.img.x + Math.cos(m.dir + wobble) * m.speed * k,
        WALL + WRAP.motes,
        VIEW.width - WALL - WRAP.motes,
      );
      m.img.y = wrap(
        m.img.y + Math.sin(m.dir + wobble * 0.6) * m.speed * 0.6 * k,
        WALL + WRAP.motes,
        VIEW.height - WALL - WRAP.motes,
      );
      m.img.alpha =
        m.base *
        (0.55 + 0.45 * Math.sin(now / 900 + m.phase) * pulse) *
        (1 + tension * 0.5);
      m.dir += 0.25 * k;
    }
  }

  destroy() {
    for (const obj of this.objects) obj.destroy();
    this.objects = [];
    this.glyphs = [];
    this.fog = [];
    this.shafts = [];
    this.motes = [];
    this.shimmer = [];
    this.built = false;
  }
}

export function createAtmosphere(scene) {
  return new Atmosphere(scene);
}
