// Chambers: the arena art (themed per depth) and the wave director.

import { WW, WH, PLAY } from './config.js';
import { pxRect, pxCircle, pxRing } from './art.js';
import { clamp } from './rng.js';

// One palette per depth band. Ambient feeds the light map in main.js.
export const THEMES = [
  { name: 'ember',    floor: '#221a18', tile: 'rgba(255,150,90,0.045)', wall: '#2a1f1c', edge: '#5a3a2a', glyph: '#c86a3a', brazier: '#ff8c3c', ambient: 'rgb(86,66,58)',  accent: '#ffb070', fissure: '#ff7a3c' },
  { name: 'cinder',   floor: '#201820', tile: 'rgba(255,120,160,0.04)', wall: '#2a2030', edge: '#4a3050', glyph: '#a85a8a', brazier: '#ff6a5a', ambient: 'rgb(76,58,72)',  accent: '#ff9a8a', fissure: '#ff5a6a' },
  { name: 'drowned',  floor: '#16202a', tile: 'rgba(120,200,255,0.04)', wall: '#1e2a36', edge: '#2e4a60', glyph: '#3a8ab0', brazier: '#4aa0d8', ambient: 'rgb(58,74,90)',  accent: '#8fdcff', fissure: '#3aa0ff' },
  { name: 'stone',    floor: '#221e18', tile: 'rgba(255,220,150,0.035)', wall: '#2a2620', edge: '#4a4030', glyph: '#a08850', brazier: '#d0a050', ambient: 'rgb(78,72,58)',  accent: '#e8c48c', fissure: '#d19a4e' },
  { name: 'gale',     floor: '#182420', tile: 'rgba(140,255,210,0.04)', wall: '#20302a', edge: '#2e5040', glyph: '#4aa080', brazier: '#50d0a0', ambient: 'rgb(62,82,72)',  accent: '#c8fff0', fissure: '#6fe8c0' },
  { name: 'storm',    floor: '#222018', tile: 'rgba(255,240,120,0.04)', wall: '#2a2820', edge: '#505030', glyph: '#c0b040', brazier: '#e0d050', ambient: 'rgb(78,76,56)',  accent: '#fffbe0', fissure: '#ffe66d' },
  { name: 'hollow',   floor: '#1c1824', tile: 'rgba(200,140,255,0.045)', wall: '#241e30', edge: '#40304e', glyph: '#8a5ac0', brazier: '#a05ae0', ambient: 'rgb(70,60,86)', accent: '#ecc8ff', fissure: '#c07aff' },
];

function makeWaves(depth, rng) {
  const pool = ['imp', 'imp'];
  if (depth >= 2) pool.push('wisp');
  if (depth >= 3) pool.push('shade', 'charger');
  if (depth >= 4) pool.push('brute', 'sentinel');
  if (depth >= 6) pool.push('brute', 'shade', 'sentinel', 'charger');

  const waves = [];
  const n = 2 + Math.min(3, Math.floor(depth / 2));
  for (let w = 0; w < n; w++) {
    const count = clamp(2 + Math.floor(depth * 0.8) + w, 2, 7);
    const list = [];
    for (let i = 0; i < count; i++) list.push(rng.pick(pool));
    waves.push(list);
  }
  return waves;
}

export class Chamber {
  constructor(depth, rng) {
    this.depth = depth;
    this.rng = rng;
    this.theme = THEMES[(depth - 1) % THEMES.length];
    this.isBoss = depth % 3 === 0;
    this.waves = makeWaves(depth, rng);
    this.wave = 0;
    this.state = 'fight';
    this.pending = [];
    this.spawnT = 0;
    this.banner = 2.4;
    this.bannerText = '';
    this.lights = [
      { x: 70, y: 70, r: 96, hex: this.theme.brazier, fl: 1 },
      { x: WW - 70, y: 70, r: 96, hex: this.theme.brazier, fl: 2 },
      { x: 70, y: WH - 70, r: 96, hex: this.theme.brazier, fl: 3 },
      { x: WW - 70, y: WH - 70, r: 96, hex: this.theme.brazier, fl: 4 },
    ];
    this.decor = [];
    for (let i = 0; i < 34; i++) {
      this.decor.push({
        x: rng.range(PLAY.x + 12, PLAY.x + PLAY.w - 12),
        y: rng.range(PLAY.y + 12, PLAY.y + PLAY.h - 12),
        w: rng.int(2, 10), h: rng.int(1, 2),
        a: rng.range(0.05, 0.16),
        kind: rng.chance(0.3) ? 'rune' : rng.chance(0.5) ? 'crack' : 'moss',
      });
    }
    // glowing fissures
    this.fissures = [];
    for (let i = 0; i < 3; i++) {
      const x = rng.range(PLAY.x + 50, PLAY.x + PLAY.w - 50);
      const y = rng.range(PLAY.y + 50, PLAY.y + PLAY.h - 50);
      this.fissures.push({ x, y, a: rng.range(0, 6.28), len: rng.int(14, 32), ph: rng.range(0, 6) });
    }
  }

  start(world) {
    if (this.isBoss) {
      this.waves = [[]];
      this.wave = 0;
      this.pending = [];
      this.banner = 3;
      this.bannerText = 'RIFT WARDEN';
      world.spawnBoss(WW / 2, 110);
      world.audio.play('wave');
      return;
    }
    this.queueWave(world);
  }

  queueWave(world) {
    const list = this.waves[this.wave] || [];
    this.pending = list.slice();
    this.spawnT = 0.6;
    this.banner = 2.2;
    this.bannerText = this.wave === this.waves.length - 1 ? 'FINAL WAVE' : `WAVE ${this.wave + 1}`;
    world.audio.play('wave');
  }

  spawnPoint(rng, player) {
    for (let tries = 0; tries < 20; tries++) {
      const x = rng.range(PLAY.x + 40, PLAY.x + PLAY.w - 40);
      const y = rng.range(PLAY.y + 40, PLAY.y + PLAY.h - 40);
      if (Math.hypot(x - player.x, y - player.y) > 130) return { x, y };
    }
    return { x: PLAY.x + PLAY.w / 2, y: PLAY.y + 40 };
  }

  update(dt, world) {
    if (this.banner > 0) this.banner -= dt;
    if (this.state !== 'fight') return;

    if (this.pending.length) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 0.35;
        const type = this.pending.shift();
        const pt = this.spawnPoint(this.rng, world.player);
        world.spawnEnemy(type, pt.x, pt.y);
      }
    }

    const alive = world.enemies.filter((e) => !e.dead).length;
    if (alive === 0 && this.pending.length === 0) {
      this.wave++;
      if (this.wave < this.waves.length) {
        this.queueWave(world);
      } else {
        this.state = 'reward';
        world.offerBoons();
      }
    }
  }

  draw(ctx, time) {
    const th = this.theme;

    // floor
    ctx.fillStyle = th.floor;
    ctx.fillRect(0, 0, WW, WH);

    // tiles
    ctx.fillStyle = th.tile;
    for (let x = 0; x < WW; x += 32) ctx.fillRect(x, 0, 1, WH);
    for (let y = 0; y < WH; y += 32) ctx.fillRect(0, y, WW, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = 16; x < WW; x += 64) ctx.fillRect(x, 0, 1, WH);
    for (let y = 16; y < WH; y += 64) ctx.fillRect(0, y, WW, 1);

    // central glyph
    const pulse = 0.5 + Math.sin(time * 2) * 0.2;
    ctx.globalAlpha = 0.22 + pulse * 0.16;
    pxRing(ctx, WW / 2, WH / 2, 78, th.glyph);
    pxRing(ctx, WW / 2, WH / 2, 62, th.glyph);
    pxRing(ctx, WW / 2, WH / 2, 22, th.glyph);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + time * 0.05;
      pxRect(ctx, WW / 2 + Math.cos(a) * 70, WH / 2 + Math.sin(a) * 70, 2, 2, th.accent);
    }
    // spokes
    ctx.globalAlpha = 0.1;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      for (let d = 24; d < 62; d += 3) {
        pxRect(ctx, WW / 2 + Math.cos(a) * d, WH / 2 + Math.sin(a) * d, 1, 1, th.glyph);
      }
    }
    ctx.globalAlpha = 1;

    // floor decor
    for (const d of this.decor) {
      ctx.globalAlpha = d.a + 0.04;
      if (d.kind === 'rune') {
        pxRect(ctx, d.x, d.y, 1, d.h + 2, th.glyph);
        pxRect(ctx, d.x - 1, d.y + 1, 3, 1, th.glyph);
      } else if (d.kind === 'moss') {
        pxRect(ctx, d.x, d.y, d.w, d.h, th.accent);
      } else {
        pxRect(ctx, d.x, d.y, d.w, d.h, '#000');
      }
    }
    ctx.globalAlpha = 1;

    // glowing fissures
    for (const f of this.fissures) {
      const k = 0.35 + Math.sin(time * 1.6 + f.ph) * 0.25;
      ctx.globalAlpha = k;
      for (let i = 0; i < f.len; i += 4) {
        const jx = Math.sin(i * 0.9 + f.ph) * 2;
        pxRect(ctx, f.x + Math.cos(f.a) * i + jx, f.y + Math.sin(f.a) * i, 3, 1, th.fissure);
      }
      ctx.globalAlpha = 1;
    }

    // braziers
    for (const l of this.lights) {
      pxCircle(ctx, l.x, l.y, 5, '#2a2118');
      pxCircle(ctx, l.x, l.y - 1, 3, '#4a3520');
      const fl = 0.7 + Math.sin(time * 9 + l.fl) * 0.2 + Math.sin(time * 23 + l.fl * 0.3) * 0.1;
      pxCircle(ctx, l.x, l.y - 5, 2 * fl + 1, l.hex);
      pxRect(ctx, l.x - 1, l.y - 9, 2, 2, '#ffe6a8');
      pxRect(ctx, l.x - 2, l.y - 11, 1, 1, '#fff4d0');
    }

    // walls
    ctx.fillStyle = th.wall;
    ctx.fillRect(0, 0, WW, PLAY.y);
    ctx.fillRect(0, WH - PLAY.y, WW, PLAY.y);
    ctx.fillRect(0, 0, PLAY.x, WH);
    ctx.fillRect(WW - PLAY.x, 0, PLAY.x, WH);
    ctx.fillStyle = th.edge;
    ctx.fillRect(PLAY.x - 2, PLAY.y - 2, PLAY.w + 4, 2);
    ctx.fillRect(PLAY.x - 2, PLAY.y + PLAY.h, PLAY.w + 4, 2);
    ctx.fillRect(PLAY.x - 2, PLAY.y - 2, 2, PLAY.h + 4);
    ctx.fillRect(PLAY.x + PLAY.w, PLAY.y - 2, 2, PLAY.h + 4);

    // brick seams
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 0; x < WW; x += 24) {
      ctx.fillRect(x, 0, 1, PLAY.y);
      ctx.fillRect(x, WH - PLAY.y, 1, PLAY.y);
    }
    for (let y = 0; y < WH; y += 24) {
      ctx.fillRect(0, y, PLAY.x, 1);
      ctx.fillRect(WW - PLAY.x, y, 1, 1);
    }

    // wall torches
    ctx.fillStyle = th.accent;
    for (let x = WW / 2 - 60; x <= WW / 2 + 60; x += 120) {
      const fl = Math.sin(time * 7 + x) > 0 ? 1 : 0;
      pxRect(ctx, x, PLAY.y - 8, 1, 3, '#3a2a1a');
      pxRect(ctx, x - 1, PLAY.y - 11 - fl, 3, 2, th.brazier);
      pxRect(ctx, x, PLAY.y - 13 - fl, 1, 2, '#ffe6a8');
    }

    // corner pilasters
    for (const [x, y] of [[PLAY.x, PLAY.y], [WW - PLAY.x, PLAY.y], [PLAY.x, WH - PLAY.y], [WW - PLAY.x, WH - PLAY.y]]) {
      pxRect(ctx, x - 6, y - 6, 12, 12, th.wall);
      pxRect(ctx, x - 4, y - 4, 8, 8, th.edge);
      pxRect(ctx, x - 2, y - 2, 4, 4, th.accent);
    }
  }
}
