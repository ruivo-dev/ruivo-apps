// Chambers: the arena art (themed per depth), the wave director, and the
// 20-depth run plan that decides what each depth is.
//
// A run is five strata of four depths (DESIGN-PROGRESSION 2.1). Each stratum
// has the same skeleton: a forced fight, a fight/elite choice, a rest/shop
// choice and a boss gate. makeRunPlan() turns that into 20 concrete entries;
// Chamber consults the room type it is given and behaves accordingly.
//
// Determinism: every roll (plan order, elite chance, wave composition, elite
// affix, shop stock) comes from the seeded rng passed in. No Math.random.

import { WW, WH, PLAY } from './config.js';
import { pxRect, pxCircle, pxRing } from './art.js';
import { clamp, makeRng } from './rng.js';
import { bossById, bossForDepth } from './bosses.js';
import { offerBoons } from './boons.js';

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

// ------------------------------------------------------------------ strata

export const RUN_DEPTHS = 20;

// Five strata, four depths each, ending in a boss (DESIGN-PROGRESSION 2.1).
export const STRATA = [
  { id: 'ember_gate',    name: 'The Ember Gate',    stratum: 1, from: 1,  to: 4,  theme: 'cinder',  boss: 'cinder_colossus' },
  { id: 'drowned_vault', name: 'The Drowned Vault', stratum: 2, from: 5,  to: 8,  theme: 'drowned', boss: 'tidebound_leviathan' },
  { id: 'stonewake',     name: 'Stonewake',         stratum: 3, from: 9,  to: 12, theme: 'stone',   boss: 'rift_warden' },
  { id: 'stormheart',    name: 'Stormheart',        stratum: 4, from: 13, to: 16, theme: 'storm',   boss: 'tempest_sovereign' },
  { id: 'hollow_throne', name: 'The Hollow Throne', stratum: 5, from: 17, to: 20, theme: 'hollow',  boss: 'hollow_sovereign' },
];

/** The stratum a depth belongs to. Past depth 20 the strata cycle S2–S5. */
export function stratumForDepth(depth) {
  const d = Math.max(1, Math.floor(depth) || 1);
  if (d <= RUN_DEPTHS) return STRATA[Math.min(STRATA.length - 1, Math.floor((d - 1) / 4))];
  const k = (d - RUN_DEPTHS - 1) % 16;
  return [STRATA[1], STRATA[2], STRATA[3], STRATA[4]][Math.floor(k / 4)];
}

/** The arena palette for a depth (all seven THEMES stay drawable). */
export function themeForDepth(depth) {
  const d = Math.max(1, Math.floor(depth) || 1);
  const s = stratumForDepth(d);
  return THEMES.find((t) => t.name === s.theme) || THEMES[(d - 1) % THEMES.length];
}

// ------------------------------------------------------------------ plan

// Room archetypes inside a stratum. `doors` is what the door UI offers.
export const ROOM_ARCHETYPES = {
  fight:   { id: 'fight',   name: 'Forced Fight', desc: 'One way forward: clear the chamber.' },
  combat:  { id: 'combat',  name: 'Combat Choice', desc: 'A normal chamber or an elite one.' },
  utility: { id: 'utility', name: 'Utility Choice', desc: 'Sanctum or merchant; the order is rolled.' },
  boss:    { id: 'boss',    name: 'Boss Gate', desc: 'The stratum boss guards the way down.' },
};

function planEntry(stratum, depth, archetype, types, boss = null) {
  return {
    depth,
    stratum: stratum.stratum,
    stratumId: stratum.id,
    stratumName: stratum.name,
    theme: stratum.theme,
    boss,
    archetype,
    doors: types.map((type, i) => ({ type, key: String(i + 1) })),
  };
}

/**
 * Build the 20-depth run plan. Each stratum is:
 *   1  forced fight
 *   2  fight / elite choice (fight / fight in S1; elite rolls 60% from S2)
 *   3  rest / shop choice (order shuffled)
 *   4  boss gate
 * The boss ids are authored in bosses.js (4, 8, 12, 16, 20).
 */
export function makeRunPlan(rng = makeRng(0x9e3779b9)) {
  const r = rng && typeof rng.chance === 'function' ? rng : makeRng(0x9e3779b9);
  const plan = [];
  for (const stratum of STRATA) {
    for (let i = 0; i < 4; i++) {
      const depth = stratum.from + i;
      if (i === 0) {
        plan.push(planEntry(stratum, depth, 'fight', ['fight', 'fight']));
      } else if (i === 1) {
        const elite = stratum.stratum >= 2 && r.chance(0.6);
        plan.push(planEntry(stratum, depth, 'combat', elite ? ['fight', 'elite'] : ['fight', 'fight']));
      } else if (i === 2) {
        const pair = r.chance(0.5) ? ['rest', 'shop'] : ['shop', 'rest'];
        plan.push(planEntry(stratum, depth, 'utility', pair));
      } else {
        plan.push(planEntry(stratum, depth, 'boss', ['boss', 'boss'], stratum.boss));
      }
    }
  }
  return plan;
}

let DEFAULT_PLAN = null;

/** The canonical plan for callers that do not have one yet. */
export function defaultPlan() {
  if (!DEFAULT_PLAN) DEFAULT_PLAN = makeRunPlan(makeRng(0x9e3779b9));
  return DEFAULT_PLAN;
}

/**
 * The plan entry for a depth. Works with a supplied plan, the default plan, or
 * depths past 20 (endless maps back onto the authored strata).
 */
export function planAt(plan, depth) {
  const d = Math.max(1, Math.floor(depth) || 1);
  const source = Array.isArray(plan) && plan.length ? plan : defaultPlan();
  const direct = source.find((e) => e.depth === d);
  if (direct) return direct;
  if (d > RUN_DEPTHS) {
    const mapped = 5 + ((d - 21) % 16);
    const base = source.find((e) => e.depth === mapped) || source[source.length - 1];
    const s = stratumForDepth(d);
    return {
      ...base,
      depth: d,
      stratum: s.stratum,
      stratumId: s.id,
      stratumName: s.name,
      theme: s.theme,
      boss: d % 4 === 0 ? base.boss : null,
    };
  }
  return source[clamp(d - 1, 0, source.length - 1)];
}

/**
 * Back-compat default for `new Chamber(depth, rng)`:
 * every 4th depth is a boss gate, everything else is a fight.
 */
export function defaultRoomType(depth) {
  return depth % 4 === 0 ? 'boss' : 'fight';
}

// ------------------------------------------------------------------ waves

function enemyPool(depth) {
  const pool = ['imp', 'imp'];
  if (depth >= 2) pool.push('wisp');
  if (depth >= 3) pool.push('shade', 'charger');
  if (depth >= 4) pool.push('brute', 'sentinel');
  if (depth >= 6) pool.push('brute', 'shade', 'sentinel', 'charger');
  return pool;
}

function makeWave(depth, rng, w) {
  const pool = enemyPool(depth);
  const count = clamp(2 + Math.floor(depth * 0.8) + w, 2, 7);
  const list = [];
  for (let i = 0; i < count; i++) list.push(rng.pick(pool));
  return list;
}

function makeWaves(depth, rng, extraWaves = 0) {
  const n = 2 + Math.min(3, Math.floor(depth / 2)) + extraWaves;
  const waves = [];
  for (let w = 0; w < n; w++) waves.push(makeWave(depth, rng, w));
  return waves;
}

// ------------------------------------------------------------------ utility rooms

export const SHOP_PRICE = { common: 30, rare: 55, element: 60, epic: 85 };

function makeRestState() {
  return {
    options: [
      { id: 'heal', title: 'MEND', desc: 'Heal 30% of max health.' },
      { id: 'reroll', title: 'FATE', desc: 'Reroll the next boon offer.' },
      { id: 'vitality', title: 'HARDEN', desc: '+8 max health, heal 8.' },
    ],
    resolved: null,
  };
}

function makeShopStock(rng, ownedIds = []) {
  const stock = offerBoons(rng, ownedIds, 3).map((boon) => ({
    boon,
    rarity: boon.rarity,
    price: SHOP_PRICE[boon.rarity] ?? 30,
    sold: false,
  }));
  return { stock, rerollCost: 15, purchases: 0 };
}

// ------------------------------------------------------------------ chamber

export class Chamber {
  /**
   * @param {number} depth
   * @param {object} rng seeded makeRng() instance
   * @param {'fight'|'elite'|'rest'|'shop'|'boss'} [roomType] defaults to
   *   defaultRoomType(depth), so old `new Chamber(depth, rng)` calls keep working.
   */
  constructor(depth, rng, roomType = null) {
    this.depth = depth;
    this.rng = rng || makeRng(0x9e3779b9);
    this.roomType = roomType || defaultRoomType(depth);
    this.theme = themeForDepth(depth);
    this.isBoss = this.roomType === 'boss';
    this.isElite = this.roomType === 'elite';
    this.isRest = this.roomType === 'rest';
    this.isShop = this.roomType === 'shop';

    // Boss gate: the boss is authored per depth in bosses.js.
    this.bossId = this.isBoss ? (bossForDepth(depth) || 'rift_warden') : null;
    this.bossDef = this.bossId ? bossById(this.bossId) : null;

    // Elites get one extra wave and a forced affix on that wave.
    this.eliteAffix = this.isElite ? this.rng.pick(['volatile', 'swift', 'armored']) : null;
    this.eliteWave = -1;
    this.waves = (this.isRest || this.isShop) ? [] : makeWaves(depth, this.rng, this.isElite ? 1 : 0);
    if (this.isElite && this.waves.length) this.eliteWave = this.waves.length - 1;

    this.wave = 0;
    this.state = this.isRest ? 'rest' : this.isShop ? 'shop' : 'fight';
    this.pending = [];
    this.spawnT = 0;
    this.banner = 2.4;
    this.bannerText = '';

    // Utility rooms expose their state for main.js to resolve.
    this.rest = this.isRest ? makeRestState() : null;
    this.shop = this.isShop ? makeShopStock(this.rng) : null;

    this.lights = [
      { x: 70, y: 70, r: 96, hex: this.theme.brazier, fl: 1 },
      { x: WW - 70, y: 70, r: 96, hex: this.theme.brazier, fl: 2 },
      { x: 70, y: WH - 70, r: 96, hex: this.theme.brazier, fl: 3 },
      { x: WW - 70, y: WH - 70, r: 96, hex: this.theme.brazier, fl: 4 },
    ];
    this.decor = [];
    for (let i = 0; i < 34; i++) {
      this.decor.push({
        x: this.rng.range(PLAY.x + 12, PLAY.x + PLAY.w - 12),
        y: this.rng.range(PLAY.y + 12, PLAY.y + PLAY.h - 12),
        w: this.rng.int(2, 10), h: this.rng.int(1, 2),
        a: this.rng.range(0.05, 0.16),
        kind: this.rng.chance(0.3) ? 'rune' : this.rng.chance(0.5) ? 'crack' : 'moss',
      });
    }
    // glowing fissures
    this.fissures = [];
    for (let i = 0; i < 3; i++) {
      const x = this.rng.range(PLAY.x + 50, PLAY.x + PLAY.w - 50);
      const y = this.rng.range(PLAY.y + 50, PLAY.y + PLAY.h - 50);
      this.fissures.push({ x, y, a: this.rng.range(0, 6.28), len: this.rng.int(14, 32), ph: this.rng.range(0, 6) });
    }
  }

  start(world) {
    if (this.shop && world.pactMods && world.pactMods.shopMul !== 1) {
      for (const it of this.shop.stock) it.price = Math.round(it.price * world.pactMods.shopMul);
    }
    if (this.isBoss) {
      this.waves = [[]];
      this.wave = 0;
      this.pending = [];
      this.banner = 3;
      this.bannerText = this.bossDef ? this.bossDef.name : 'RIFT WARDEN';
      // The id is passed so main.js's spawnBoss(id) can build it from bosses.js.
      world.spawnBoss(WW / 2, 110, this.bossId);
      world.audio.play('wave');
      return;
    }
    if (this.isRest || this.isShop) {
      this.banner = 2.4;
      this.bannerText = this.isRest ? 'SANCTUM' : 'MERCHANT RIFT';
      world.audio.play('wave');
      return;
    }
    this.queueWave(world);
  }

  queueWave(world) {
    const list = this.waves[this.wave] || [];
    this.pending = list.slice();
    const extra = (world.pactMods && world.pactMods.extraFoes) || 0;
    for (let i = 0; i < extra; i++) this.pending.push(this.rng.pick(['imp', 'wisp']));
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

  spawnFoe(world, type) {
    const pt = this.spawnPoint(this.rng, world.player);
    const before = world.enemies.length;
    world.spawnEnemy(type, pt.x, pt.y);
    // Force the elite affix on the elite wave. The enemy constructor supports
    // it, but the world spawn API does not take an affix yet, so apply it to
    // the foe that was just pushed.
    if (this.isElite && this.wave === this.eliteWave && world.enemies.length > before) {
      const foe = world.enemies[before];
      if (foe && typeof foe.applyAffix === 'function') foe.applyAffix(this.eliteAffix);
    }
  }

  update(dt, world) {
    if (this.banner > 0) this.banner -= dt;
    if (this.state !== 'fight') return;

    if (this.pending.length) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 0.35;
        const type = this.pending.shift();
        this.spawnFoe(world, type);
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

  // ---------------------------------------------------------- rest room API

  /**
   * Resolve the sanctum choice. Returns
   * `{ ok, id, rerollBoons, next: 'chamber' }`; main.js applies `rerollBoons`
   * to the next boon offer and advances to the next chamber.
   */
  resolveRest(world, choice) {
    if (!this.rest) return { ok: false, reason: 'not-rest' };
    if (this.rest.resolved) return { ok: false, reason: 'resolved', id: this.rest.resolved };
    const opt = typeof choice === 'number'
      ? this.rest.options[choice]
      : this.rest.options.find((o) => o.id === choice);
    if (!opt) return { ok: false, reason: 'unknown-option' };

    const p = world.player;
    let rerollBoons = false;
    if (opt.id === 'heal' && p) {
      const amt = Math.round(p.maxHp * 0.3);
      p.hp = Math.min(p.maxHp, p.hp + amt);
    } else if (opt.id === 'vitality' && p) {
      p.maxHp += 8;
      p.hp = Math.min(p.maxHp, p.hp + 8);
    } else if (opt.id === 'reroll') {
      rerollBoons = true;
    }

    this.rest.resolved = opt.id;
    this.state = 'done';
    this.banner = 2;
    this.bannerText = opt.title;
    return { ok: true, id: opt.id, rerollBoons, next: 'chamber' };
  }

  // ---------------------------------------------------------- shop room API

  /** Buy stock `index`. Does not apply the boon; main.js does that. */
  buy(world, index) {
    if (!this.shop) return { ok: false, reason: 'not-shop' };
    const item = this.shop.stock[index];
    if (!item) return { ok: false, reason: 'unknown-item' };
    if (item.sold) return { ok: false, reason: 'sold' };
    const purse = world.embersEarned || 0;
    if (purse < item.price) return { ok: false, reason: 'insufficient', price: item.price, purse };
    world.embersEarned = purse - item.price;
    item.sold = true;
    this.shop.purchases++;
    return { ok: true, boon: item.boon, price: item.price };
  }

  /** Reroll unsold stock for the shop's reroll cost. */
  rerollShop(world) {
    if (!this.shop) return { ok: false, reason: 'not-shop' };
    const cost = this.shop.rerollCost;
    const purse = world.embersEarned || 0;
    if (purse < cost) return { ok: false, reason: 'insufficient', price: cost, purse };
    world.embersEarned = purse - cost;
    const owned = [
      ...(world.boonIds || []),
      ...this.shop.stock.filter((s) => s.sold).map((s) => s.boon.id),
    ];
    this.shop.stock = offerBoons(this.rng, owned, 3).map((boon) => ({
      boon,
      rarity: boon.rarity,
      price: SHOP_PRICE[boon.rarity] ?? 30,
      sold: false,
    }));
    return { ok: true, stock: this.shop.stock };
  }

  /** Close the shop; main.js advances to the next chamber. */
  leaveShop() {
    if (!this.shop) return { ok: false, reason: 'not-shop' };
    this.state = 'done';
    return { ok: true, next: 'chamber' };
  }

  // ---------------------------------------------------------------- draw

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
