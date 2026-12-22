// Chambers: the arena art (themed per depth), the wave director, the arena
// hazards, the chamber events, and the 20-depth run plan that decides what
// each depth is.
//
// A run is five strata of four depths (DESIGN-PROGRESSION 2.1). Each stratum
// has the same skeleton: a forced fight, a fight/elite choice, a rest/shop
// choice and a boss gate. makeRunPlan() turns that into 20 concrete entries;
// Chamber consults the room type it is given and behaves accordingly.
//
// A combat chamber is an encounter, not an empty box with waves: it rolls one
// event (clear / survive / crystals / hold / hunt) and seeds a set of elemental
// arena hazards. The event is the clear condition; when it finishes the
// chamber moves to `reward` exactly like a normal wave clear. See
// docs/primal-rift/events.md for the public API and integration notes.
//
// Determinism: every roll (plan order, elite chance, wave composition, elite
// affix, event pick, hazard placement, shop stock) comes from the seeded rng
// passed in. No Math.random.

import { WW, WH, PLAY } from './config.js';
import { pxRect, pxCircle, pxRing } from './art.js';
import { clamp, dist, makeRng } from './rng.js';
import { bossById, bossForDepth } from './bosses.js';
import { offerBoons } from './boons.js';
import { makeHazardField } from './hazards.js';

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
  if (depth >= 4) pool.push('brute', 'sentinel', 'bomber');
  if (depth >= 5) pool.push('weaver', 'hexer');
  if (depth >= 6) pool.push('brute', 'shade', 'sentinel', 'charger');
  if (depth >= 7) pool.push('mirror');
  return pool;
}

function makeWave(depth, rng, w) {
  const pool = enemyPool(depth);
  const count = clamp(2 + Math.floor(depth * 0.8) + w, 2, 8);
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

// ------------------------------------------------------------------ events

// The clear condition rolled for a combat chamber. `clear` is the original
// wave director; the others are encounter objectives layered over it.
export const EVENT_TYPES = {
  clear:    { id: 'clear',    name: 'Clear the Chamber',    banner: 'CLEAR THE CHAMBER' },
  survive:  { id: 'survive',  name: 'Survive',              banner: 'SURVIVE' },
  crystals: { id: 'crystals', name: 'Shatter the Crystals', banner: 'SHATTER THE CRYSTALS' },
  hold:     { id: 'hold',     name: 'Hold the Zone',        banner: 'HOLD THE ZONE' },
  hunt:     { id: 'hunt',     name: 'Hunt the Elite',       banner: 'HUNT THE ELITE' },
  boss:     { id: 'boss',     name: 'Slay the Boss',        banner: 'BOSS GATE' },
};

const EVENT_WEIGHTS = {
  fight: [['clear', 34], ['survive', 22], ['crystals', 16], ['hold', 16], ['hunt', 12]],
  elite: [['hunt', 34], ['clear', 18], ['survive', 16], ['crystals', 16], ['hold', 16]],
};

/** Roll the chamber event for a room type. Pure seeded rng. */
export function pickChamberEvent(rng, roomType) {
  if (roomType === 'boss') return EVENT_TYPES.boss;
  if (roomType === 'rest' || roomType === 'shop') return null;
  const table = EVENT_WEIGHTS[roomType] || EVENT_WEIGHTS.fight;
  let total = 0;
  for (const [, w] of table) total += w;
  let roll = rng.next() * total;
  for (const [id, w] of table) {
    roll -= w;
    if (roll <= 0) return EVENT_TYPES[id];
  }
  return EVENT_TYPES.clear;
}

// ------------------------------------------------------------------ utility rooms

export const SHOP_PRICE = { common: 30, rare: 55, element: 60, epic: 85 };

function makeRestState() {
  return {
    options: [
      { id: 'heal', title: 'MEND', desc: 'Heal 20% of max health.' },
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

// A chamber objective that lives in world.enemies so the existing combat
// pipeline (player sweep, projectiles, world.damageEnemy) can break it without
// any changes to main.js or player.js. It implements the small slice of the
// Enemy interface those systems touch: x/y/r/hp/maxHp/dead/statuses,
// update(), hurt() and draw().
class EventCrystal {
  constructor(x, y, theme, hp, rng) {
    this.type = 'event_crystal';
    this.x = x;
    this.y = y;
    this.r = 8;
    this.maxHp = hp;
    this.hp = hp;
    this.dead = false;
    this.statuses = {};
    this.theme = theme;
    this.def = { color: theme.glyph, accent: theme.accent };
    this.seed = rng ? rng.range(0, Math.PI * 2) : 0;
    this.t = 0;
    this.hitT = 0;
  }

  update(dt) {
    this.t += dt;
    if (this.hitT > 0) this.hitT -= dt;
  }

  hurt(dmg, ang, world = {}) {
    if (this.dead) return;
    const total = Math.max(1, dmg);
    this.hp -= total;
    this.hitT = 0.12;
    if (world.addText) world.addText(this.x, this.y - 14, `${Math.round(total)}`, '#ffd9f0', 5);
    if (world.particles) {
      world.particles.burst(this.x, this.y, { n: 6, color: this.def.accent, speed: 40, life: 0.3, hot: true });
    }
    if (this.hp <= 0) this.die(world);
  }

  die(world = {}) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    if (world.particles) {
      world.particles.burst(this.x, this.y, { n: 16, color: this.def.accent, speed: 70, life: 0.5, hot: true });
      world.particles.ring(this.x, this.y, '#ecc8ff', 12, 44, 0.35);
    }
    if (world.audio) world.audio.play('die');
    if (world.addText) world.addText(this.x, this.y - 18, 'SHATTERED', '#ecc8ff', 6);
  }

  draw(ctx, time) {
    const x = Math.round(this.x);
    const y = Math.round(this.y);
    const th = this.theme;
    const k = 0.5 + Math.sin(time * 3 + this.seed) * 0.25;

    ctx.globalAlpha = 0.2 + k * 0.2;
    pxRing(ctx, x, y - 4, 13, th.accent);
    ctx.globalAlpha = 1;

    pxRect(ctx, x - 5, y + 5, 11, 2, 'rgba(0,0,0,0.45)');
    pxRect(ctx, x - 1, y - 15, 3, 19, th.glyph);
    pxRect(ctx, x - 3, y - 10, 7, 13, th.glyph);
    pxRect(ctx, x - 2, y - 12, 2, 12, th.accent);
    pxRect(ctx, x - 1, y - 17, 2, 3, th.accent);
    pxRect(ctx, x - 5, y + 5, 11, 2, th.edge);
    if (this.hitT > 0) {
      ctx.globalAlpha = 0.7;
      pxCircle(ctx, x, y - 4, 6, '#ffffff');
      ctx.globalAlpha = 1;
    }
  }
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

    // Encounter layer -----------------------------------------------------
    // One event per combat chamber: it is the clear condition (see
    // docs/primal-rift/events.md). `clear` keeps the original wave director.
    this.event = pickChamberEvent(this.rng, this.roomType);
    this.eventId = this.event ? this.event.id : null;
    this.eventState = this.event ? 'active' : 'idle';
    this.progress = 0;
    this.objectiveText = '';
    this.eventT = 0;
    this.eventDuration = 0;
    this.supportT = 3.0;
    this.eventTarget = null;
    this.crystals = [];
    this.holdZone = null;
    this.holdHeld = 0;
    this.holdNeeded = 0;
    this.holdInside = false;

    // Arena hazards: seeded, themed, and skipped for utility and boss rooms
    // (bosses bring their own arena mechanics).
    this.hazards = (!this.isRest && !this.isShop && !this.isBoss)
      ? makeHazardField(depth, this.rng, this.theme, { elite: this.isElite })
      : null;

    this.lights = [
      { x: 70, y: 70, r: 96, hex: this.theme.brazier, fl: 1 },
      { x: WW - 70, y: 70, r: 96, hex: this.theme.brazier, fl: 2 },
      { x: 70, y: WH - 70, r: 96, hex: this.theme.brazier, fl: 3 },
      { x: WW - 70, y: WH - 70, r: 96, hex: this.theme.brazier, fl: 4 },
    ];
    if (this.hazards) {
      for (const l of this.hazards.lightAnchors()) {
        l.baseR = l.r;
        this.lights.push(l);
      }
    }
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

    this.refreshObjective();
  }

  start(world) {
    // Attack tokens: how many foes may commit to an attack at once. One
    // "gentlemen's queue" made every fight a duel; Hades pressures you from
    // several angles. Thicker packs get more tokens as you descend.
    if (world.tokens) world.tokens.clear();
    const tokenBase = this.isBoss ? 1 : clamp(2 + Math.floor((this.depth - 1) / 4) + (this.isElite ? 1 : 0), 2, 4);
    world.tokenCap = tokenBase;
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
    this.startEvent(world);
  }

  // ---------------------------------------------------------- event API

  /**
   * Seed the rolled event: crystals, zone, hunt target or a timer.
   * Public state after this: chamber.event, chamber.eventId,
   * chamber.objectiveText, chamber.progress.
   */
  startEvent(world) {
    const id = this.eventId;
    if (id === 'survive') {
      this.eventDuration = 16 + Math.min(26, this.depth * 2);
      this.bannerText = 'SURVIVE';
    } else if (id === 'crystals') {
      this.spawnCrystals(world);
      this.bannerText = 'SHATTER THE CRYSTALS';
    } else if (id === 'hold') {
      this.makeHoldZone();
      this.bannerText = 'HOLD THE ZONE';
    } else if (id === 'hunt') {
      this.spawnHuntTarget(world);
      this.bannerText = 'HUNT THE ELITE';
    } else if (id === 'clear') {
      this.bannerText = 'CLEAR THE CHAMBER';
    }
    this.refreshObjective();
  }

  spawnCrystals(world) {
    const n = 3;
    const hp = 16 + this.depth * 3;
    for (let i = 0; i < n; i++) {
      const pt = this.spawnPoint(this.rng, world.player);
      const c = new EventCrystal(pt.x, pt.y, this.theme, hp, this.rng);
      world.enemies.push(c);
      this.crystals.push(c);
    }
  }

  spawnHuntTarget(world) {
    const type = this.rng.pick(enemyPool(this.depth));
    const pt = this.spawnPoint(this.rng, world.player);
    const before = world.enemies.length;
    world.spawnEnemy(type, pt.x, pt.y);
    const foe = world.enemies[before] || world.enemies[world.enemies.length - 1];
    if (!foe) return;
    if (typeof foe.applyAffix === 'function') {
      foe.applyAffix(this.rng.pick(['volatile', 'swift', 'armored']));
    }
    foe.isEventTarget = true;
    this.eventTarget = foe;
  }

  makeHoldZone() {
    this.holdZone = {
      x: this.rng.range(PLAY.x + 80, PLAY.x + PLAY.w - 80),
      y: this.rng.range(PLAY.y + 60, PLAY.y + PLAY.h - 60),
      r: 36,
    };
    this.holdNeeded = 6 + Math.min(8, this.depth * 0.35);
    this.holdHeld = 0;
  }

  refreshObjective() {
    const id = this.eventId;
    if (!this.event) { this.objectiveText = ''; return; }
    if (id === 'survive') this.objectiveText = `SURVIVE ${Math.ceil(this.eventDuration)}s`;
    else if (id === 'crystals') this.objectiveText = `SHATTER CRYSTALS 0/${this.crystals.length || 3}`;
    else if (id === 'hold') this.objectiveText = 'HOLD THE ZONE 0%';
    else if (id === 'hunt') this.objectiveText = 'HUNT THE ELITE';
    else if (id === 'boss') this.objectiveText = this.bossDef ? `SLAY ${this.bossDef.name}` : 'SLAY THE WARDEN';
    else this.objectiveText = 'CLEAR THE CHAMBER';
  }

  /** Keep pressure on during objective events: recycle waves while they last. */
  maintainPressure(dt, world) {
    this.supportT -= dt;
    const alive = world.enemies.filter((e) => !e.dead).length;
    if (this.supportT > 0 || alive >= 7 || this.pending.length) return;
    this.supportT = 3.6;
    this.pending.push(...makeWave(this.depth, this.rng, 0));
    this.spawnT = Math.max(this.spawnT, 0.3);
  }

  updateEvent(dt, world) {
    this.eventT += dt;
    this.maintainPressure(dt, world);
    const id = this.eventId;

    if (id === 'survive') {
      const left = Math.max(0, this.eventDuration - this.eventT);
      this.progress = this.eventDuration > 0 ? 1 - left / this.eventDuration : 1;
      this.objectiveText = `SURVIVE ${Math.ceil(left)}s`;
      if (left <= 0) this.finish(world);
      return;
    }

    if (id === 'crystals') {
      const total = this.crystals.length || 1;
      const broken = this.crystals.filter((c) => c.dead).length;
      this.progress = broken / total;
      this.objectiveText = `SHATTER CRYSTALS ${broken}/${total}`;
      if (broken >= total) this.finish(world);
      return;
    }

    if (id === 'hold') {
      const p = world.player;
      const inside = !!(p && p.alive && this.holdZone
        && dist(p.x, p.y, this.holdZone.x, this.holdZone.y) <= this.holdZone.r);
      this.holdInside = inside;
      if (inside) this.holdHeld = Math.min(this.holdNeeded, this.holdHeld + dt);
      else this.holdHeld = Math.max(0, this.holdHeld - dt * 0.5);
      this.progress = this.holdNeeded ? this.holdHeld / this.holdNeeded : 0;
      this.objectiveText = `HOLD THE ZONE ${Math.floor(this.progress * 100)}%`;
      if (this.holdHeld >= this.holdNeeded) this.finish(world);
      return;
    }

    if (id === 'hunt') {
      const t = this.eventTarget;
      const killed = !t || t.dead;
      this.progress = killed ? 1 : clamp(1 - t.hp / Math.max(1, t.maxHp), 0, 1);
      this.objectiveText = killed ? 'ELITE SLAIN' : 'HUNT THE ELITE';
      if (killed) this.finish(world);
    }
  }

  /** End the encounter: reward state, no leftover foes, boon offer. */
  finish(world) {
    if (this.state !== 'fight') return;
    this.state = 'reward';
    this.eventState = 'done';
    this.progress = 1;
    this.pending.length = 0;
    this.banish(world);
    world.offerBoons();
  }

  /**
   * Objective events can end with foes still standing. Mark them dead and
   * release the attack token so the next chamber starts clean (no reward is
   * paid for banished foes; the event clear pays the chamber bounty).
   */
  banish(world) {
    for (const e of world.enemies) {
      if (e.dead) continue;
      e.dead = true;
      e.hp = 0;
      if (world.releaseToken) world.releaseToken(e);
      if (world.particles) world.particles.ring(e.x, e.y, this.theme.accent, 6, 22, 0.25);
    }
  }

  syncHazardLights() {
    if (!this.hazards) return;
    for (const l of this.lights) {
      if (l.hazard) l.r = l.baseR * (0.55 + (l.hazard.glow || 0) * 0.45);
    }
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

    // ambient life: slow themed motes in every room (and outside combat)
    this.ambientT = (this.ambientT || 0) - dt;
    if (this.ambientT <= 0) {
      this.ambientT = 0.18;
      world.particles.spawn({
        kind: 'mote',
        x: this.rng.range(PLAY.x, PLAY.x + PLAY.w),
        y: this.rng.range(PLAY.y, PLAY.y + PLAY.h),
        vx: this.rng.range(-5, 5),
        vy: this.rng.range(-9, -2),
        life: 3 + this.rng.next() * 2,
        color: this.theme.accent,
        size: 1,
        drag: 0.2,
      });
    }

    if (this.state !== 'fight') return;

    // Arena hazards run for every combat chamber that has them.
    if (this.hazards) {
      this.hazards.update(dt, world);
      this.syncHazardLights();
    }
    if (world.dead) return;

    if (this.pending.length) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 0.35;
        const type = this.pending.shift();
        this.spawnFoe(world, type);
      }
    }

    // `clear` and the boss gate keep the original wave director behaviour.
    if (!this.event || this.eventId === 'clear' || this.eventId === 'boss') {
      const alive = world.enemies.filter((e) => !e.dead).length;
      if (alive === 0 && this.pending.length === 0) {
        this.wave++;
        if (this.wave < this.waves.length) {
          this.queueWave(world);
        } else {
          this.finish(world);
        }
      }
      return;
    }

    this.updateEvent(dt, world);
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
      const amt = Math.round(p.maxHp * 0.2);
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

    // arena hazards sit on the floor, under bodies and walls
    if (this.hazards) this.hazards.draw(ctx, time);

    // hold-the-zone objective
    if (this.holdZone) {
      const z = this.holdZone;
      const pulse = 0.5 + Math.sin(time * 3) * 0.2;
      ctx.globalAlpha = 0.1 + pulse * 0.06 + (this.holdInside ? 0.08 : 0);
      pxCircle(ctx, z.x, z.y, z.r, th.glyph);
      ctx.globalAlpha = this.holdInside ? 0.8 : 0.4;
      pxRing(ctx, z.x, z.y, z.r, th.accent);
      pxRing(ctx, z.x, z.y, z.r - 4, th.glyph);
      const n = Math.round(this.progress * 16);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i / 16) * Math.PI * 2;
        pxRect(ctx, z.x + Math.cos(a) * (z.r - 9), z.y + Math.sin(a) * (z.r - 9), 2, 2, th.accent);
      }
      ctx.globalAlpha = 1;
    }

    // braziers (hazard lights are light-map anchors only, not braziers)
    for (const l of this.lights) {
      if (l.hazard) continue;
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

    // hunt target marker (drawn over the arena so it never gets lost)
    if (this.eventTarget && !this.eventTarget.dead) {
      const e = this.eventTarget;
      ctx.globalAlpha = 0.5 + Math.sin(time * 6) * 0.25;
      pxRing(ctx, e.x, e.y, e.r + 9, '#ff9a5e');
      pxRect(ctx, e.x - 1, e.y - e.r - 21, 3, 5, '#ffcf6d');
      pxRect(ctx, e.x - 2, e.y - e.r - 15, 5, 2, '#ffcf6d');
      ctx.globalAlpha = 1;
    }

    // objective progress, tucked into the bottom wall band
    if (this.event && this.eventState === 'active' && this.eventId !== 'clear' && this.eventId !== 'boss') {
      const bw = 92;
      const bh = 4;
      const bx = WW / 2 - bw / 2;
      const by = WH - PLAY.y + 9;
      const color = this.eventId === 'hunt' ? '#ff9a5e'
        : this.eventId === 'hold' ? '#6fe8c0'
          : this.eventId === 'crystals' ? '#c07aff' : '#ffcf6d';
      pxRect(ctx, bx - 1, by - 1, bw + 2, bh + 2, '#0a0c10');
      pxRect(ctx, bx, by, bw, bh, '#1c2230');
      pxRect(ctx, bx, by, Math.round(bw * clamp(this.progress, 0, 1)), bh, color);
    }
  }
}
