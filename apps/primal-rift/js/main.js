// Entry module: layers, the fixed-step loop, the world graph and the test
// hooks. Every other module is a self-contained system that main wires up.

import { WW, WH, PX, SW, SH, STEP, PLAY, DEPTHS } from './config.js';
import { makeRng, clamp, dist, angleTo } from './rng.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Music } from './music.js';
import { Particles } from './particles.js';
import { vfx } from './vfx.js';
import { Player } from './player.js';
import { HEROES, HERO_ORDER } from './heroes.js';
import { Enemy, ET } from './enemies.js';
import { Chamber, makeRunPlan, planAt, RUN_DEPTHS } from './rooms.js';
import { makeDoorState, moveDoor, confirmDoor } from './doors.js';
import { makeBoss, bossForDepth } from './bosses.js';
import { spawnHumanoid } from './ragdoll.js';
import { offerBoons } from './boons.js';
import { drawHUD } from './hud.js';
import './boss.js';
import './boss-cinder.js';
import './boss-leviathan.js';
import './boss-tempest.js';
import './boss-hollow.js';
import {
  KILL_EMBERS, CLEAR_EMBERS, FIRST_CLEAR_BOSS, FIRST_VICTORY, ELITE_PREMIUM, applyPact,
} from './economy.js';import { ELEMENTS, STATUS, applyStatus, reactionFor } from './elements.js';
import { loadMeta, saveMeta, grantUnlock } from './save.js';
import { makeHub, applyPermanent } from './hub.js';
import { makeHubState, updateHub, drawHub } from './hub-ui.js';
import { attachTouch, drawTouch } from './touch.js';
import { pactMods, pactHeat } from './pacts.js';
import { optionsFor, applyEvolution } from './evolutions.js';
import { drawEvolutionChoice, updateEvolutionChoice } from './evolution-ui.js';

// ---------------------------------------------------------------- canvases
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

const view = document.getElementById('view');
const vctx = view.getContext('2d');
const [artC, actx] = makeCanvas(WW, WH);        // world art
const [lightC, lctx] = makeCanvas(WW / 2, WH / 2); // soft light map
const [light2C, l2ctx] = makeCanvas(WW / 2, WH / 2); // doubled light map (x2)
const [glowC, gctx] = makeCanvas(WW, WH);       // emissive halos
const [litC, litx] = makeCanvas(WW, WH);        // scene x light

const VIGNETTE = (() => {
  const [c, x] = makeCanvas(SW, SH);
  const g = x.createRadialGradient(SW / 2, SH / 2, SH * 0.32, SW / 2, SH / 2, SH * 0.82);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.36)');
  x.fillStyle = g;
  x.fillRect(0, 0, SW, SH);
  return c;
})();

// ---------------------------------------------------------------- systems
const input = new Input();
input.attach(window);
const audio = new Audio();
const music = new Music();
window.addEventListener('keydown', () => { audio.init(); music.start(audio); }, { once: true });
window.addEventListener('pointerdown', () => { audio.init(); music.start(audio); }, { once: true });

const particles = new Particles(1500);
const meta = loadMeta();

const world = {
  rng: makeRng((Date.now() ^ 0x9e3779b9) >>> 0),
  input, audio, particles,
  player: null,
  hero: null,
  mode: 'hub',
  selectIndex: 0,
  hub: null,
  hubState: null,
  ragdollsEnabled: false,
  enemies: [], ragdolls: [], texts: [], projectiles: [],
  chamber: null,
  boss: null,
  runPlan: null,
  doorState: null,
  depth: 1,
  time: 0, clock: 0, frame: 0,
  hitstop: 0, slowmo: 0, shake: 0, flash: 0,
  paused: false, dead: false, choice: null,
  boonIds: [], runBoons: [],
  embersEarned: 0, combo: 0, comboT: 0, hpLag: 100,
  toast: null,
  combatClears: 0,
  bonusEarned: 0, runHeat: 0, runEliteRooms: 0, runBosses: 0, runFirstClears: 0,
  runStartedAt: 0, victory: false,
  won: false, wonBanked: 0,
  token: null,
  tokens: new Set(),
  tokenCap: 2,
  burst: { t: 0, x: 0, y: 0, color: '#ffffff', r: 0 },
  meta,
  hub: null,
  hubState: null,
  bounds: { x: PLAY.x, y: PLAY.y, w: PLAY.w, h: PLAY.h },
};

world.hub = makeHub(meta);
world.hubState = makeHubState(meta);
attachTouch(view, input, () => world.mode);

// ---------------------------------------------------------------- world API
world.addText = (x, y, str, color, size = 5, owner = null) => {
  if (owner) {
    for (let i = world.texts.length - 1; i >= 0; i--) {
      if (world.texts[i].owner === owner) world.texts.splice(i, 1);
    }
  }
  world.texts.push({ x, y, str, color, size, owner, life: 0.38, max: 0.38, vy: -30 });
  if (world.texts.length > 48) world.texts.shift();
};

world.takeToken = (e) => {
  if (world.tokens.has(e)) return true;
  if (world.tokens.size >= world.tokenCap) return false;
  world.tokens.add(e);
  return true;
};
world.releaseToken = (e) => { world.tokens.delete(e); };

world.spawnEnemy = (type, x, y) => {
  const e = new Enemy(type, x, y, world.depth, world.rng);
  const m = world.pactMods;
  if (m) {
    if (m.enemyHpMul !== 1) { e.maxHp = Math.round(e.maxHp * m.enemyHpMul); e.hp = e.maxHp; }
    e.dmg *= m.enemyDmgMul;
    e.speed *= m.enemySpeedMul;
  }
  world.enemies.push(e);
};

world.killEnemy = (e, ang) => {
  const def = e.def || ET[e.type] || ET.imp;
  if (world.ragdollsEnabled) {
    world.ragdolls.push(spawnHumanoid(e.x, e.y, {
      angle: ang,
      power: e.type === 'brute' ? 2 : 1.4,
      scale: e.type === 'brute' ? 1.45 : 1,
      color: def.accent,
      accent: def.color,
    }));
    if (world.ragdolls.length > 12) world.ragdolls.shift();
  }
  particles.burst(e.x, e.y, { n: 14, color: def.accent, speed: 80, life: 0.5, hot: true });
  particles.burst(e.x, e.y, { n: 8, color: def.color, speed: 45, life: 0.7 });
  particles.ring(e.x, e.y, def.accent, 12, 70, 0.4);
  vfx.death(world, e);
  world.combo++;
  world.comboT = 2.4;
  world.playersKills = (world.playersKills || 0) + 1;
  world.player.kills++;
  world.embersEarned += e.elite ? KILL_EMBERS.elite : KILL_EMBERS.normal;
  world.meta.stats.totalKills++;
  world.shake = Math.max(world.shake, 8);
  world.hitstop = Math.max(world.hitstop, 0.07);
  world.slowmo = Math.max(world.slowmo, 0.18);
  audio.play('die');
};

world.spawnBoss = (x, y, id = null) => {
  const bossId = id || bossForDepth(world.depth) || 'rift_warden';
  const b = makeBoss(bossId, x, y, world.depth, world.rng);
  const m = world.pactMods;
  if (m && m.bossMul !== 1) {
    b.maxHp = Math.round(b.maxHp * m.bossMul);
    b.hp = b.maxHp;
  }
  world.enemies.push(b);
  world.boss = b;
};

world.killBoss = (b, ang) => {
  world.boss = null;
  if (world.ragdollsEnabled) {
    world.ragdolls.push(spawnHumanoid(b.x, b.y, {
      angle: ang, power: 2.8, scale: 2.4, color: '#e0c8ff', accent: '#6a5a8a',
    }));
    if (world.ragdolls.length > 12) world.ragdolls.shift();
  }
  particles.burst(b.x, b.y, { n: 44, color: '#e0c8ff', speed: 150, life: 1.1, hot: true });
  particles.burst(b.x, b.y, { n: 26, color: '#ffcf6d', speed: 95, life: 1.3 });
  particles.ring(b.x, b.y, '#ffffff', 30, 240, 0.8);
  vfx.death(world, b, { force: true });
  world.combo += 5;
  world.comboT = 3;
  world.player.kills++;
  const bossId = b.id || (b.def && b.def.id) || b.type || 'rift_warden';
  const firstClear = grantUnlock(world.meta, `boss:${bossId}`);
  const victory = world.depth >= 20 && world.meta.stats.victories === 0;
  world.meta.stats.bossKills[bossId] = (world.meta.stats.bossKills[bossId] || 0) + 1;
  world.runBosses++;
  if (firstClear) world.runFirstClears++;
  world.embersEarned += KILL_EMBERS.boss + CLEAR_EMBERS.boss;
  world.bonusEarned += (firstClear ? FIRST_CLEAR_BOSS : 0) + (victory ? FIRST_VICTORY : 0);
  if (victory) world.victory = true;
  world.shake = 18;
  world.hitstop = 0.16;
  world.slowmo = 0.55;
  world.flash = 0.05;
  world.addText(b.x, b.y - 30, 'WARDEN SLAIN', '#ffe28a', 8);
  audio.play('bossdie', -0.4);
  audio.play('boom', -0.3);
};

function zapLine(a, b) {
  const n = Math.max(2, Math.round(dist(a.x, a.y, b.x, b.y) / 3));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const jx = (Math.random() - 0.5) * 4;
    const jy = (Math.random() - 0.5) * 4;
    particles.spawn({
      kind: 'spark', x: a.x + (b.x - a.x) * t + jx, y: a.y + (b.y - a.y) * t + jy,
      vx: 0, vy: 0, life: 0.14, color: '#fff7b0', hot: true, size: 1,
    });
  }
}

world.damageEnemy = (e, dmg, ang, opts = {}) => {
  if (e.dead) return;
  const f = (world.player && world.player.evoFlags) || {};
  if (e.statuses && e.statuses.soak && f.soakedAmp) dmg *= 1 + f.soakedAmp;
  if (e.statuses && e.statuses.mark && f.markedAmp) dmg *= 1 + f.markedAmp;
  const react = opts.element ? reactionFor(opts.element, e.statuses) : null;
  if (react) {
    vfx.reaction(world, react.key, e.x, e.y);
    dmg *= 1 + react.dmg;
    world.addText(e.x, e.y - 20, react.name, react.color, 6);
    particles.ring(e.x, e.y, react.color, 10, 55, 0.3);
    world.burst = { t: 0.15, x: e.x, y: e.y, color: react.color, r: 42 };
    audio.play('reaction', 0.1);
    world.shake = Math.max(world.shake, 5);
    if (react.key === 'conduct') {
      const extra = world.enemies
        .filter((o) => !o.dead && o !== e && o.statuses.soak && dist(e.x, e.y, o.x, o.y) < 80)
        .slice(0, 2);
      for (const o of extra) {
        zapLine(e, o);
        world.damageEnemy(o, dmg * 0.4, angleTo(e.x, e.y, o.x, o.y), { element: 'lightning', noChain: true });
      }
    } else if (react.key === 'firestorm') {
      for (const o of world.enemies) {
        if (o.dead || o === e || dist(e.x, e.y, o.x, o.y) > 55) continue;
        applyStatus(o, 'burn', 1);
      }
      particles.burst(e.x, e.y, { n: 12, color: '#ff9a3c', speed: 60, life: 0.4, hot: true });
    } else if (react.key === 'mud') {
      e.mudT = react.slow;
      applyStatus(e, 'soak', 1.5);
    } else if (react.key === 'detonate') {
      delete e.statuses.mark;
      particles.burst(e.x, e.y, { n: 14, color: '#c07aff', speed: 80, life: 0.5, hot: true });
    }
  }
  e.hurt(dmg, ang, world, opts);
  vfx.hit(world, e.x, e.y, opts.element, { target: e, dir: ang, crit: opts.crit });
  if (opts.infuse && opts.infuse !== opts.element) {
    const inf = ELEMENTS[opts.infuse];
    if (inf) applyStatus(e, inf.status, 0.8);
  }
  if (opts.noChain) return;
  if (opts.element === 'lightning' && !e.dead && e.statuses.shock) {
    const targets = world.enemies
      .filter((o) => !o.dead && o !== e && dist(e.x, e.y, o.x, o.y) < (o.statuses.soak ? 95 : 60))
      .slice(0, 2);
    for (const o of targets) {
      zapLine(e, o);
      world.damageEnemy(o, dmg * 0.5, angleTo(e.x, e.y, o.x, o.y), { ...opts, noChain: true });
    }
  }
};

world.aoe = (x, y, radius, dmg, element, opts = {}) => {
  const el = ELEMENTS[element] || ELEMENTS.fire;
  particles.ring(x, y, el.light, Math.min(20, Math.round(radius / 3)), radius * 1.8, 0.35);
  particles.burst(x, y, { n: 14, color: el.color, speed: radius * 1.5, life: 0.45, hot: true });
  vfx.shockwave(world, x, y, element, radius * 0.55, { flat: 0.6, life: 0.45 });
  world.burst = { t: 0.22, x, y, color: el.color, r: radius * 1.7 };
  audio.play('boom');
  world.shake = Math.max(world.shake, 6);
  if (opts.playerOnly) {
    const p = world.player;
    if (dist(x, y, p.x, p.y) < radius + p.r) p.hurt(dmg, x, y, world);
    return;
  }
  for (const e of [...world.enemies]) {
    if (e.dead) continue;
    if (dist(x, y, e.x, e.y) > radius + e.r) continue;
    world.damageEnemy(e, dmg, angleTo(x, y, e.x, e.y), { element, knock: opts.knock ?? 90 });
  }
};

world.castElement = (caster, el, c) => {
  const p = caster;
  audio.play('cast');
  vfx.cast(world, el.key, p.x, p.y, p.dirAngle);
  const tierMul = 1 + (p.tier - 1) * 0.3;
  const dmg = c.dmg * tierMul;
  const a = p.dirAngle;
  const range = c.range ?? 60;

  if (c.kind === 'bolt') {
    world.burst = { t: 0.18, x: p.x, y: p.y, color: el.color, r: 36 };
    particles.ring(p.x, p.y, el.light, 10, 55, 0.25);
    world.spawnProjectile({
      x: p.x + Math.cos(a) * 10, y: p.y + Math.sin(a) * 10,
      vx: Math.cos(a) * 200, vy: Math.sin(a) * 200,
      r: 6, dmg, life: (range + 50) / 200, color: el.glow,
      from: 'player', element: el.key, blast: c.radius, pull: !!c.pull,
    });
    return;
  }

  if (c.kind === 'chain') {
    const targets = world.enemies
      .filter((e) => !e.dead && dist(p.x, p.y, e.x, e.y) < range)
      .sort((q, w) => dist(p.x, p.y, q.x, q.y) - dist(p.x, p.y, w.x, w.y))
      .slice(0, 4);
    let from = { x: p.x, y: p.y };
    for (const e of targets) {
      zapLine(from, e);
      world.damageEnemy(e, dmg, angleTo(p.x, p.y, e.x, e.y), {
        element: 'lightning', knock: 40, noChain: true,
      });
      from = e;
    }
    world.burst = { t: 0.16, x: p.x, y: p.y, color: el.color, r: 50 };
    return;
  }

  const x = p.x + Math.cos(a) * range;
  const y = p.y + Math.sin(a) * range;
  world.burst = { t: 0.18, x, y, color: el.color, r: c.radius * 1.5 };
  particles.ring(x, y, el.light, 14, c.radius * 1.4, 0.3);
  world.aoe(x, y, c.radius, dmg, el.key, { knock: c.kind === 'spikes' ? 180 : 90 });

  if (c.kind === 'vortex' || c.kind === 'wave') {
    const outward = c.kind === 'wave';
    for (const e of world.enemies) {
      if (e.dead || dist(x, y, e.x, e.y) > c.radius + e.r) continue;
      const ea = angleTo(x, y, e.x, e.y);
      const k = outward ? 170 : -150;
      e.kx += Math.cos(ea) * k;
      e.ky += Math.sin(ea) * k;
    }
  }
};

world.spawnProjectile = (o) => {
  world.projectiles.push({
    ...o,
    r: o.r ?? 4,
    dmg: o.dmg ?? 6,
    life: o.life ?? 3,
    color: o.color ?? '#ffb0d0',
    t: 0,
  });
};

world.offerBoons = () => {
  const rt = world.chamber && world.chamber.roomType;
  if (rt && rt !== 'boss') {
    world.embersEarned += CLEAR_EMBERS[rt] ?? 0;
    if (rt === 'elite') {
      world.runEliteRooms++;
      world.embersEarned += ELITE_PREMIUM;
    }
  }

  const p = world.player;
  const isCombat = rt === 'fight' || rt === 'elite' || rt === 'boss';

  if (rt === 'boss' && world.depth >= RUN_DEPTHS) {
    winRun();
    return;
  }

  if (isCombat) world.combatClears++;
  const rewardMoment = rt === 'boss' || world.combatClears % 2 === 1;

  // Evolution is a reward, and it replaces the boon offer: one screen, one pick.
  const nextTier = Math.min(3, p.tier + 1);
  if (rewardMoment && world.depth >= 3 && nextTier > p.tier) {
    const options = optionsFor(p.heroId, nextTier, p.evoIds || []);
    if (options.length) {
      world.evoChoice = { options, index: 0, tier: nextTier };
      world.evoIndex = 0;
      audio.play('pick');
      music.setMood({ combat: 0 });
      return;
    }
    p.tier = nextTier;
  }

  if (!rewardMoment) {
    // off-beat clears pay out instead of opening a screen (no free healing:
    // health is a real resource in a Hades-shaped run)
    world.embersEarned += 12;
    world.toast = { text: '+12 EMBERS', color: '#ffcf6d', t: 2 };
    openNextDoors();
    return;
  }

  world.choice = offerBoons(world.rng, world.boonIds, 3);
  audio.play('pick');
  music.setMood({ combat: 0 });
};

function openNextDoors() {
  const ds = makeDoorState(world.runPlan, world.depth + 1, world.rng);
  const types = new Set(ds.doors.map((d) => d.type));
  if (types.size <= 1) {
    // no real choice: walk straight in
    world.doorState = null;
    enterChamber(world.depth + 1, ds.doors[0].type);
  } else {
    world.doorState = ds;
  }
}

world.playerDied = () => {
  if (world.dead) return;
  world.dead = true;
  world.shake = 14;
  world.flash = 0.05;
  audio.play('die');
  music.setMood({ combat: 0, boss: 0 });
  particles.burst(world.player.x, world.player.y, { n: 26, color: '#ff6d7a', speed: 90, life: 0.9, hot: true });
  if (world.ragdollsEnabled) {
    world.ragdolls.push(spawnHumanoid(world.player.x, world.player.y, {
      angle: Math.random() * 6.28, power: 2, color: '#ff8a5c', accent: '#7a3a2a',
    }));
  }
  const banked = applyPact(world.embersEarned, world.runHeat) + (world.bonusEarned || 0);
  meta.embers += banked;
  meta.stats.lifetimeEmbers += banked;
  meta.bestDepth = Math.max(meta.bestDepth, world.depth);
  meta.runs++;
  if (world.victory) {
    meta.clears++;
    meta.stats.victories++;
    const t = world.clock - world.runStartedAt;
    meta.stats.bestTime = meta.stats.bestTime == null ? t : Math.min(meta.stats.bestTime, t);
  }
  saveMeta(meta);
};

// ---------------------------------------------------------------- run setup
function newRun(heroId = 'ember') {
  const hero = HEROES[heroId] || HEROES.ember;
  world.mode = 'run';
  world.hero = hero;
  world.player = new Player(WW / 2, WH / 2, hero);
  if (world.hub) applyPermanent(world.player, world.hub);
  world.player.evoIds = [];
  world.player.evoFlags = {};
  world.evoChoice = null;
  const pactIds = (world.hubState && world.hubState.pacts) || [];
  world.pactMods = pactMods(pactIds);
  world.runHeat = pactHeat(pactIds);
  if (world.pactMods.playerHpMul !== 1) {
    world.player.maxHp = Math.round(world.player.maxHp * world.pactMods.playerHpMul);
    world.player.hp = world.player.maxHp;
  }
  world.enemies = [];
  world.ragdolls = [];
  world.texts = [];
  world.projectiles = [];
  world.pendingCastPool = null;
  world.depth = 1;
  world.boonIds = [];
  world.runBoons = [];
  world.embersEarned = 0;
  world.bonusEarned = 0;
  world.runHeat = pactHeat(pactIds);
  world.runEliteRooms = 0;
  world.runBosses = 0;
  world.runFirstClears = 0;
  world.runStartedAt = world.clock;
  world.victory = false;
  world.won = false;
  world.wonBanked = 0;
  world.combo = 0;
  world.comboT = 0;
  world.toast = null;
  world.combatClears = 0;
  world.hpLag = world.player.maxHp;
  world.dead = false;
  world.choice = null;
  world.paused = false;
  world.tokens.clear();
  world.token = null;
  world.hitstop = 0;
  world.slowmo = 0;
  world.shake = 0;
  world.flash = 0;
  particles.clear();
  vfx.reset(world);
  world.runPlan = makeRunPlan(world.rng);
  world.doorState = null;
  world.chamber = new Chamber(1, makeRng(world.rng.int(1, 1e9)), 'fight');
  world.boss = null;
  world.chamber.start(world);
  if (audio.ctx) music.start(audio);
  music.setMood({ depth: world.depth, combat: 0, boss: 0, hp: 1 });
  lastCombat = -1;
  lastHpBucket = -1;
}

function enterChamber(depth, type) {
  world.depth = depth;
  world.chamber = new Chamber(depth, makeRng(world.rng.int(1, 1e9)), type);
  world.chamber.start(world);
  music.setMood({
    depth,
    combat: 0,
    boss: world.chamber.isBoss ? 1 : 0,
    hp: world.player.hp / world.player.maxHp,
  });
  lastCombat = -1;
  lastHpBucket = -1;
}

function nextChamber() {
  const plan = planAt(world.runPlan, world.depth + 1);
  enterChamber(world.depth + 1, plan.doors[0].type);
}

function pickBoon(i) {  const b = world.choice && world.choice[i];
  if (!b) return;
  b.apply(world.player);
  world.boonIds.push(b.id);
  world.runBoons.push(b.name);
  world.choice = null;
  world.paused = false;
  audio.play('boon');
  music.setMood({ combat: 0 });
  world.toast = { text: b.name.toUpperCase(), color: '#ffcf6d', t: 2 };
  openNextDoors();
}

let lastCombat = -1;
let lastHpBucket = -1;

function updateMusicMood() {
  const p = world.player;
  if (!p || world.mode !== 'run') return;
  const combat = world.enemies.some((e) => !e.dead) ? 1 : 0;
  const hpBucket = Math.ceil((p.hp / p.maxHp) * 10);
  if (combat === lastCombat && hpBucket === lastHpBucket) return;
  lastCombat = combat;
  lastHpBucket = hpBucket;
  music.setMood({ combat, boss: world.boss ? 1 : 0, hp: p.hp / p.maxHp });
}

function resolveRest(i) {
  const res = world.chamber.resolveRest(world, i);
  if (!res.ok) return;
  if (res.rerollBoons) world.rerollNextBoons = true;
  audio.play('pick');
  openNextDoors();
}

function buyShop(i) {
  const res = world.chamber.buy(world, i);
  if (!res.ok) return;
  res.boon.apply(world.player);
  world.boonIds.push(res.boon.id);
  world.runBoons.push(res.boon.name);
  audio.play('boon');
}

function winRun() {
  if (world.won) return;
  world.won = true;
  const banked = applyPact(world.embersEarned, world.runHeat) + (world.bonusEarned || 0);
  meta.embers += banked;
  meta.stats.lifetimeEmbers += banked;
  meta.bestDepth = Math.max(meta.bestDepth, world.depth);
  meta.runs++;
  meta.clears++;
  meta.stats.victories++;
  const t = world.clock - world.runStartedAt;
  meta.stats.bestTime = meta.stats.bestTime == null ? t : Math.min(meta.stats.bestTime, t);
  saveMeta(meta);
  world.wonBanked = banked;
  world.shake = 16;
  world.flash = 0.05;
  audio.play('bossdie');
}

function abandonRun() {
  const banked = applyPact(world.embersEarned, world.runHeat) + (world.bonusEarned || 0);
  meta.embers += banked;
  meta.stats.lifetimeEmbers += banked;
  meta.bestDepth = Math.max(meta.bestDepth, world.depth);
  meta.runs++;
  saveMeta(meta);
  world.paused = false;
  world.mode = 'hub';
  world.hubState = makeHubState(meta);
  music.setMood({ combat: 0, boss: 0 });
  audio.play('select');
}

// ---------------------------------------------------------------- tick
function tick() {
  world.clock += STEP;
  input.step(STEP);

  if (input.tap('mute')) audio.muted = !audio.muted;

  if (world.mode === 'hub') {
    const { launch, changed } = updateHub(input, world.hubState, world.hub);
    if (changed) saveMeta(world.hub.meta);
    if (world.hubState.muted !== audio.muted) audio.muted = world.hubState.muted;
    if (launch) {
      world.hub.meta.pact = (world.hubState.pacts || []).slice();
      saveMeta(world.hub.meta);
      audio.init();
      music.start(audio);
      audio.play('select');
      world.mode = 'select';
    }
    return;
  }

  if (world.mode === 'select') {
    const n = HERO_ORDER.length;
    if (input.tap('left') || input.tap('up')) world.selectIndex = (world.selectIndex + n - 1) % n;
    if (input.tap('right') || input.tap('down')) world.selectIndex = (world.selectIndex + 1) % n;
    if (input.tap('b1')) { newRun(HERO_ORDER[0]); return; }
    if (input.tap('b2')) { newRun(HERO_ORDER[1]); return; }
    if (input.tap('b3')) { newRun(HERO_ORDER[2]); return; }
    if (input.tap('b4')) { newRun(HERO_ORDER[3]); return; }
    if (input.tap('b5')) { newRun(HERO_ORDER[4]); return; }
    if (input.tap('b6')) { newRun(HERO_ORDER[5]); return; }
    if (input.tap('light') || input.tap('confirm') || input.tap('cast')) {
      audio.init();
      music.start(audio);
      audio.play('select');
      newRun(HERO_ORDER[world.selectIndex]);
    }
    return;
  }

  if (world.won) {
    if (input.tap('restart', 0.4) || input.tap('confirm', 0.4)) {
      world.won = false;
      world.mode = 'hub';
      world.hubState = makeHubState(meta);
    }
    return;
  }

  if (world.dead) {
    updateTexts(STEP);
    if (input.tap('restart', 0.4)) newRun(world.hero ? world.hero.id : 'ember');
    if (input.tap('pause', 0.4)) {
      world.dead = false;
      world.mode = 'hub';
      world.hubState = makeHubState(world.hub.meta);
    }
    return;
  }

  if (world.evoChoice) {
    const r = updateEvolutionChoice(input, world.evoChoice);
    world.evoChoice.index = r.index;
    world.evoIndex = r.index;
    if (r.picked) {
      const evo = world.evoChoice.options[r.index];
      const res = applyEvolution(world.player, evo.id);
      if (res.ok) {
        world.player.tier = res.evo.tier;
        world.addText(world.player.x, world.player.y - 28, 'WEAPON EVOLVED', '#ffe28a', 7);
        world.particles.ring(world.player.x, world.player.y, '#ffe28a', 16, 90, 0.5);
        world.audio.play('evolve');
        world.toast = { text: res.evo.name.toUpperCase(), color: '#ffe28a', t: 2 };
      }
      world.evoChoice = null;
      openNextDoors();
    }
    return;
  }

  if (world.choice) {
    if (input.tap('b1')) pickBoon(0);
    else if (input.tap('b2')) pickBoon(1);
    else if (input.tap('b3')) pickBoon(2);
    return;
  }

  if (world.doorState) {
    if (input.tap('left')) moveDoor(world.doorState, -1);
    if (input.tap('right')) moveDoor(world.doorState, 1);
    if (input.tap('b1')) world.doorState.index = 0;
    if (input.tap('b2')) world.doorState.index = 1;
    if (input.tap('confirm') || input.tap('light')) {
      const { type, next } = confirmDoor(world.doorState);
      world.doorState = null;
      audio.play('select');
      enterChamber(next.depth, type);
    }
    return;
  }

  if (world.chamber && world.chamber.state === 'rest') {
    if (input.tap('b1')) resolveRest(0);
    else if (input.tap('b2')) resolveRest(1);
    else if (input.tap('b3')) resolveRest(2);
    return;
  }

  if (world.chamber && world.chamber.state === 'shop') {
    if (input.tap('b1')) buyShop(0);
    else if (input.tap('b2')) buyShop(1);
    else if (input.tap('b3')) buyShop(2);
    if (input.tap('cast')) world.chamber.rerollShop(world);
    if (input.tap('confirm') || input.tap('light')) {
      world.chamber.leaveShop();
      openNextDoors();
    }
    return;
  }

  if (input.tap('pause')) {
    world.paused = !world.paused;
    if (world.paused) world.pauseIndex = 0;
    audio.play('ui');
  }
  if (world.paused) {
    if (input.tap('up') || input.tap('down')) {
      world.pauseIndex = (world.pauseIndex + 1) % 2;
      audio.play('ui');
    }
    if (input.tap('confirm') || input.tap('light')) {
      if (world.pauseIndex === 0) world.paused = false;
      else abandonRun();
    }
    if (input.tap('restart', 0.3)) abandonRun();
    return;
  }

  if (world.hitstop > 0) { world.hitstop -= STEP; return; }

  const dt = STEP * (world.slowmo > 0 ? 0.35 : 1);
  world.slowmo = Math.max(0, world.slowmo - STEP);
  world.time += dt;
  world.frame++;

  const p = world.player;
  p.update(dt, input, world);

  for (const e of world.enemies) e.update(dt, world);
  separateBodies();

  world.chamber.update(dt, world);
  updateMusicMood();
  updateProjectiles(dt);

  for (const rd of world.ragdolls) rd.update(dt, world.bounds);

  particles.update(dt);
  updateTexts(dt);

  if (world.pendingCastPool) {
    world.pendingCastPool.t -= dt;
    if (world.pendingCastPool.t <= 0) {
      const pool = world.pendingCastPool;
      world.pendingCastPool = null;
      world.aoe(pool.x, pool.y, 34, 8 * world.player.stats.dmgMul, pool.element, { knock: 20 });
    }
  }

  if (world.comboT > 0) {
    world.comboT -= dt;
    if (world.comboT <= 0) world.combo = 0;
  }

  if (world.toast) {
    world.toast.t -= dt;
    if (world.toast.t <= 0) world.toast = null;
  }

  world.hpLag = Math.max(p.hp, world.hpLag - 26 * dt);
  if (p.hp > world.hpLag) world.hpLag = p.hp;

  world.shake *= Math.exp(-9 * STEP);
  world.flash *= Math.exp(-7 * STEP);
  if (world.burst.t > 0) world.burst.t -= dt;
  if (world.shake < 0.05) world.shake = 0;
}

function updateTexts(dt) {
  for (let i = world.texts.length - 1; i >= 0; i--) {
    const t = world.texts[i];
    t.life -= dt;
    t.y += t.vy * dt;
    t.vy *= Math.exp(-3 * dt);
    if (t.life <= 0) world.texts.splice(i, 1);
  }
}

function separateBodies() {
  const p = world.player;
  const list = world.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.dead) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.dead) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1e-4;
      const min = a.r + b.r;
      if (d < min) {
        const push = ((min - d) / d) * 0.5;
        a.x -= dx * push; a.y -= dy * push;
        b.x += dx * push; b.y += dy * push;
      }
    }
    if (p.dash.t <= 0 && p.alive) {
      const dx = p.x - a.x, dy = p.y - a.y;
      const d = Math.hypot(dx, dy) || 1e-4;
      const min = p.r + a.r;
      if (d < min) {
        const push = (min - d) / d;
        p.x += dx * push * 0.8; p.y += dy * push * 0.8;
        a.x -= dx * push * 0.2; a.y -= dy * push * 0.2;
      }
    }
  }
}

function explodeSpell(pr) {
  if (pr.pull) {
    for (const e of world.enemies) {
      if (e.dead || dist(pr.x, pr.y, e.x, e.y) > pr.blast + e.r) continue;
      const a = angleTo(e.x, e.y, pr.x, pr.y);
      e.kx += Math.cos(a) * 140;
      e.ky += Math.sin(a) * 140;
    }
  }
  world.aoe(pr.x, pr.y, pr.blast, pr.dmg, pr.element, { knock: 70 });
  world.particles.ring(pr.x, pr.y, pr.color, 12, 80, 0.3);
}

function updateProjectiles(dt) {
  const p = world.player;
  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const pr = world.projectiles[i];
    pr.t += dt;
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.life -= dt;
    if (world.frame % 2 === 0) {
      particles.spawn({ kind: 'spark', x: pr.x, y: pr.y, vx: 0, vy: 0, life: 0.2, color: pr.color, hot: true });
    }
    const out = pr.x < world.bounds.x || pr.x > world.bounds.x + world.bounds.w
      || pr.y < world.bounds.y || pr.y > world.bounds.y + world.bounds.h;
    let kill = pr.life <= 0 || out;

    if (pr.from === 'player' && !kill) {
      if (!pr.hitSet) pr.hitSet = new Set();
      for (const e of world.enemies) {
        if (e.dead || pr.hitSet.has(e)) continue;
        if (dist(pr.x, pr.y, e.x, e.y) > pr.r + e.r) continue;
        pr.hitSet.add(e);
        if (pr.blast) { explodeSpell(pr); kill = true; break; }
        world.damageEnemy(e, pr.dmg, Math.atan2(pr.vy, pr.vx), { element: pr.element, knock: 80 });
        if (pr.mark) applyStatus(e, 'mark', 1);
        if (pr.shock) applyStatus(e, 'shock', 1);
        if (pr.chainShot) {
          const next = world.enemies.find((o) => !o.dead && o !== e && dist(e.x, e.y, o.x, o.y) < 90);
          if (next) {
            zapLine(e, next);
            world.damageEnemy(next, pr.dmg * pr.chainShot, angleTo(e.x, e.y, next.x, next.y), { element: pr.element, noChain: true });
          }
        }
        if (pr.pierceLeft > 0) pr.pierceLeft--;
        else if (!pr.pierce) { kill = true; break; }
      }
    } else if (pr.from !== 'player' && !kill && p && p.alive) {
      if (dist(pr.x, pr.y, p.x, p.y) < pr.r + p.r) {
        p.hurt(pr.dmg, pr.x, pr.y, world);
        particles.burst(pr.x, pr.y, { n: 10, color: pr.color, speed: 60, life: 0.35, hot: true });
        kill = true;
      }
    }

    if (kill) {
      if (pr.from === 'player' && pr.blast) explodeSpell(pr);
      world.projectiles.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- render
function render() {
  actx.imageSmoothingEnabled = false;
  world.chamber.draw(actx, world.time);

  const items = [];
  for (const rd of world.ragdolls) items.push({ y: rd.p[2].y, f: () => rd.draw(actx) });
  for (const e of world.enemies) if (!e.dead) items.push({ y: e.y, f: () => e.draw(actx, world.time) });
  for (const pr of world.projectiles) {
    items.push({
      y: pr.y, f: () => {
        actx.fillStyle = pr.color;
        actx.fillRect(Math.round(pr.x) - 1, Math.round(pr.y) - 1, 3, 3);
        actx.globalAlpha = 0.4;
        actx.fillRect(Math.round(pr.x - pr.vx * 0.02) - 1, Math.round(pr.y - pr.vy * 0.02) - 1, 2, 2);
        actx.globalAlpha = 1;
      },
    });
  }
  const p = world.player;
  if (p && p.alive) items.push({ y: p.y, f: () => p.draw(actx, world.time) });
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.f();

  // status pips above foes: one colored dot per active element status
  for (const e of world.enemies) {
    if (e.dead || !e.statuses) continue;
    let i = 0;
    for (const k in e.statuses) {
      const st = STATUS[k];
      if (!st) continue;
      actx.fillStyle = st.color;
      actx.fillRect(Math.round(e.x) - 6 + i * 4, Math.round(e.y - e.r - 10), 2, 2);
      i++;
    }
  }

  particles.draw(actx);
}

function lights() {
  lctx.globalCompositeOperation = 'source-over';
  lctx.fillStyle = liftRgb(world.chamber.theme ? world.chamber.theme.ambient : 'rgb(78,84,110)', 1.3);
  lctx.fillRect(0, 0, lightC.width, lightC.height);
  lctx.globalCompositeOperation = 'lighter';

  for (const l of world.chamber.lights) {
    const fl = 0.85 + Math.sin(world.time * 9 + l.fl) * 0.1 + Math.sin(world.time * 23 + l.fl * 0.3) * 0.06;
    lightAdd(l.x, l.y - 6, l.r, l.hex || '#ff8c3c', fl);
  }

  const p = world.player;
  if (p && p.alive) {
    const el = ELEMENTS[p.element] || ELEMENTS.fire;
    lightAdd(p.x, p.y, 110, el.color, 1);
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    const def = ET[e.type] || ET.imp;
    lightAdd(e.x, e.y, 34, def.accent, 0.45);
  }
  if (world.burst.t > 0) {
    const k = world.burst.t / 0.22;
    lightAdd(world.burst.x, world.burst.y, world.burst.r, world.burst.color, k * 1.4);
  }
}

function liftRgb(rgb, k) {
  const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(rgb);
  if (!m) return rgb;
  return `rgb(${Math.min(255, Math.round(m[1] * k))},${Math.min(255, Math.round(m[2] * k))},${Math.min(255, Math.round(m[3] * k))})`;
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lightAdd(x, y, radius, hex, strength = 1) {
  const [r, g, b] = hexRgb(hex);
  const X = x / 2, Y = y / 2, R = radius / 2;
  const grad = lctx.createRadialGradient(X, Y, 0, X, Y, R);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(0.5, `rgba(${r},${g},${b},0.32)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  lctx.globalAlpha = Math.min(1, strength * 0.8);
  lctx.fillStyle = grad;
  lctx.fillRect(X - R, Y - R, R * 2, R * 2);
  lctx.globalAlpha = 1;
}

function composite() {
  lights();

  // x2 the light map at half resolution (cheap) instead of a second full-res pass
  l2ctx.globalCompositeOperation = 'copy';
  l2ctx.drawImage(lightC, 0, 0);
  l2ctx.globalCompositeOperation = 'lighter';
  l2ctx.drawImage(lightC, 0, 0);

  // scene x light
  litx.globalCompositeOperation = 'copy';
  litx.drawImage(artC, 0, 0);
  litx.globalCompositeOperation = 'multiply';
  litx.imageSmoothingEnabled = true;
  litx.drawImage(light2C, 0, 0, WW, WH);
  litx.imageSmoothingEnabled = false;

  // halo layer
  gctx.clearRect(0, 0, WW, WH);
  const hasGlow = particles.glow(gctx);

  const shakeX = world.shake > 0.3 ? snap((Math.random() * 2 - 1) * world.shake) : 0;
  const shakeY = world.shake > 0.3 ? snap((Math.random() * 2 - 1) * world.shake * 0.6) : 0;
  const sway = Math.round(Math.sin(world.time * 0.43) * 3 + Math.sin(world.time * 0.19 + 1) * 2);

  vctx.globalCompositeOperation = 'source-over';
  vctx.imageSmoothingEnabled = false;
  vctx.drawImage(litC, sway - shakeX, -shakeY, SW, SH);

  if (hasGlow) {
    vctx.globalCompositeOperation = 'lighter';
    vctx.imageSmoothingEnabled = true;
    vctx.globalAlpha = 0.9;
    vctx.drawImage(glowC, sway - shakeX, -shakeY, SW, SH);
    vctx.globalAlpha = 1;
    vctx.imageSmoothingEnabled = false;
  }

  vctx.globalCompositeOperation = 'source-over';
  vctx.drawImage(VIGNETTE, 0, 0);

  // low-health heartbeat
  const p = world.player;
  if (p && p.alive && p.hp / p.maxHp < 0.3) {
    const beat = Math.pow(Math.abs(Math.sin(world.time * 4)), 3);
    const g = vctx.createRadialGradient(SW / 2, SH / 2, SH * 0.3, SW / 2, SH / 2, SH * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(120,0,20,${0.18 + beat * 0.2})`);
    vctx.fillStyle = g;
    vctx.fillRect(0, 0, SW, SH);
  }

  if (world.flash > 0.004) {
    vctx.globalCompositeOperation = 'lighter';
    vctx.fillStyle = `rgba(200,225,255,${Math.min(0.05, world.flash)})`;
    vctx.fillRect(0, 0, SW, SH);
    vctx.globalCompositeOperation = 'source-over';
  }

  if (world.mode === 'hub') {
    drawHub(vctx, world.hubState, world.hub, world, world.clock);
  } else {
    drawHUD(vctx, world);
    if (world.evoChoice) {
      drawEvolutionChoice(vctx, world.evoChoice.options, { evoIndex: world.evoChoice.index }, world.clock);
    }
  }
  drawTouch(vctx, input, world.mode);
}

function snap(v) { return Math.round(v / PX) * PX; }

// ---------------------------------------------------------------- loop
let acc = 0, last = 0, manual = false;

function loop(now) {
  requestAnimationFrame(loop);
  if (manual) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  acc += dt;
  let n = 0;
  while (acc >= STEP && n < 4) { acc -= STEP; n++; tick(); }
  // render at simulation rate, not display rate: on 120/144 Hz screens this
  // removes the frames the fixed step never advanced
  if (n > 0) { render(); composite(); }
}

// ---------------------------------------------------------------- test hooks
window.__game = {
  get world() { return world; },
  get player() { return world.player; },
  get enemies() { return world.enemies; },
  get chamber() { return world.chamber; },
  get ragdolls() { return world.ragdolls; },
  press(a) { input.down[a] = true; input.pressed[a] = input.clock; },
  release(a) { input.down[a] = false; },
  hold(a, on) { input.down[a] = !!on; },
  set(o) { Object.assign(world, o); },
  spawn(type, x, y) { world.spawnEnemy(type, x, y); },
  spawnBoss(x = 320, y = 110) { world.spawnBoss(x, y); },
  start(heroId = 'ember') { newRun(heroId); },
  select(i) { world.selectIndex = i; },
  resume() { manual = false; },
};
window.__step = (n = 1) => {
  manual = true;
  for (let i = 0; i < n; i++) tick();
  render();
  composite();
};

world.chamber = new Chamber(1, makeRng(world.rng.int(1, 1e9)));
render();
composite();
requestAnimationFrame(loop);
