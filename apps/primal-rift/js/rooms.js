// Chambers: the arena floor art and the wave director for a room.

import { WW, WH, PLAY } from './config.js';
import { pxRect, pxCircle, pxRing } from './art.js';
import { clamp } from './rng.js';

function makeWaves(depth, rng) {
  const pool = ['imp', 'imp'];
  if (depth >= 2) pool.push('wisp');
  if (depth >= 3) pool.push('shade');
  if (depth >= 4) pool.push('brute');
  if (depth >= 6) pool.push('brute', 'shade');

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
    this.isBoss = depth % 3 === 0;
    this.waves = makeWaves(depth, rng);
    this.wave = 0;
    this.state = 'fight';
    this.pending = [];
    this.spawnT = 0;
    this.banner = 2.4;
    this.bannerText = '';
    this.lights = [
      { x: 70, y: 70, r: 90, hex: '#ff8c3c', fl: 1 },
      { x: WW - 70, y: 70, r: 90, hex: '#ff8c3c', fl: 2 },
      { x: 70, y: WH - 70, r: 90, hex: '#78b4ff', fl: 3 },
      { x: WW - 70, y: WH - 70, r: 90, hex: '#78b4ff', fl: 4 },
    ];
    this.decor = [];
    for (let i = 0; i < 26; i++) {
      this.decor.push({
        x: rng.range(PLAY.x + 10, PLAY.x + PLAY.w - 10),
        y: rng.range(PLAY.y + 10, PLAY.y + PLAY.h - 10),
        w: rng.int(2, 9), h: rng.int(1, 2),
        a: rng.range(0.06, 0.18),
        kind: rng.chance(0.25) ? 'rune' : 'crack',
      });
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
    // floor
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(0, 0, WW, WH);

    // tiles
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let x = 0; x < WW; x += 32) ctx.fillRect(x, 0, 1, WH);
    for (let y = 0; y < WH; y += 32) ctx.fillRect(0, y, WW, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 16; x < WW; x += 64) ctx.fillRect(x, 0, 1, WH);
    for (let y = 16; y < WH; y += 64) ctx.fillRect(0, y, WW, 1);

    // central glyph
    const pulse = 0.5 + Math.sin(time * 2) * 0.2;
    ctx.globalAlpha = 0.25 + pulse * 0.15;
    pxRing(ctx, WW / 2, WH / 2, 78, '#3a6a8a');
    pxRing(ctx, WW / 2, WH / 2, 62, '#3a6a8a');
    pxRing(ctx, WW / 2, WH / 2, 22, '#4a7a9a');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + time * 0.05;
      pxRect(ctx, WW / 2 + Math.cos(a) * 70, WH / 2 + Math.sin(a) * 70, 2, 2, '#5a8aaa');
    }
    ctx.globalAlpha = 1;

    // decorative cracks / runes
    for (const d of this.decor) {
      if (d.kind === 'rune') {
        ctx.globalAlpha = d.a + 0.05;
        pxRect(ctx, d.x, d.y, 1, d.h + 2, '#6f8fd8');
        pxRect(ctx, d.x - 1, d.y + 1, 3, 1, '#6f8fd8');
      } else {
        ctx.globalAlpha = d.a;
        pxRect(ctx, d.x, d.y, d.w, d.h, '#000');
      }
    }
    ctx.globalAlpha = 1;

    // braziers
    for (const l of this.lights) {
      pxCircle(ctx, l.x, l.y, 5, '#2a2118');
      pxCircle(ctx, l.x, l.y - 1, 3, '#4a3520');
      const fl = 0.7 + Math.sin(time * 9 + l.fl) * 0.2 + Math.sin(time * 23 + l.fl * 0.3) * 0.1;
      pxCircle(ctx, l.x, l.y - 5, 2 * fl + 1, l.hex === '#78b4ff' ? '#6fb8ff' : '#ff9a3c');
      pxRect(ctx, l.x - 1, l.y - 9, 2, 2, '#ffe6a8');
    }

    // walls: thick brick border
    const wallC = '#252e42';
    const edge = '#46587c';
    ctx.fillStyle = wallC;
    ctx.fillRect(0, 0, WW, PLAY.y);
    ctx.fillRect(0, WH - PLAY.y, WW, PLAY.y);
    ctx.fillRect(0, 0, PLAY.x, WH);
    ctx.fillRect(WW - PLAY.x, 0, PLAY.x, WH);
    ctx.fillStyle = edge;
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

    // corner pilasters
    for (const [x, y] of [[PLAY.x, PLAY.y], [WW - PLAY.x, PLAY.y], [PLAY.x, WH - PLAY.y], [WW - PLAY.x, WH - PLAY.y]]) {
      pxRect(ctx, x - 6, y - 6, 12, 12, '#232c40');
      pxRect(ctx, x - 4, y - 4, 8, 8, '#2e3a55');
      pxRect(ctx, x - 2, y - 2, 4, 4, '#3e4e70');
    }
  }
}
