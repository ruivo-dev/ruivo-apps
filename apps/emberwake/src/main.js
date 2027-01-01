// EMBERWAKE host: loads the Blood-compiled WebAssembly core, translates
// mouse/keyboard intent into world-space input, renders the snapshot through
// Three.js + a HDR post chain, and turns contact events into sound, particles,
// floating damage numbers and HUD state.
//
// v0.2 "Three Acts": the host drives a three-act run (fight -> boon draft ->
// fight -> boss -> story interlude -> next act), a Sanctum hub with three
// weapon aspects, Cinder meta-upgrades, Vow ranks and a story chronicle.
import * as THREE from 'three';
import { Arena, CAM_YAW, BOUND } from './arena.js';
import { PlayerRig, EnemyRig, TelegraphPool, BrandRig, SWING_CONTACT } from './actors.js';
import { FX } from './fx.js';
import { EmberAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const params = new URLSearchParams(location.search);
const QA_MODE = params.has('qa');
const STEP = 1 / 60;
const STATE_FLOATS = 1024, OUT_FLOATS = 1024, EVENTS_OFFSET = 640;
const IN_ATTACK = 1, IN_DASH = 2, IN_FIRE = 4, IN_BOLT = 8, IN_FROST = 16, IN_VOW = 32;
const WAVE_ROMAN = ['I', 'II', 'III'];
const ACT_TITLES = ['THE DROWNED COURT', 'THE RIME VAULTS', 'THE STORM FOUNDRY'];
const ACT_EPITHETS = ['DROWNED COURT', 'RIME VAULTS', 'STORM FOUNDRY'];
const BOSS_NAMES = { 5: 'THE VOWLESS WARDEN', 6: 'THE PALE CHORISTER', 7: 'THE EMBER REGENT' };
const BOSS_PORTRAITS = { 5: 'WARDEN', 6: 'CHORISTER', 7: 'REGENT' };
const ENEMY_NAMES = { 0: 'Thrall', 1: 'Hexer', 2: 'Brute', 3: 'Vowguard', 4: 'Cinderhound' };
const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = reducedMotionQuery.matches;
reducedMotionQuery.addEventListener?.('change', (e) => { reducedMotion = e.matches; });

// ---------------------------------------------------------------- data: boons, aspects, vows, upgrades, story
const PATRONS = {
  forge: { name: 'The Forge', color: '#ff8a3c', glow: 'rgba(255,138,60,0.38)', glyph: '✦' },
  deep: { name: 'The Deep', color: '#8fe6ff', glow: 'rgba(143,230,255,0.34)', glyph: '❄' },
  storm: { name: 'The Storm', color: '#a7b8ff', glow: 'rgba(167,184,255,0.38)', glyph: 'ϟ' },
  blade: { name: 'The Blade', color: '#f5c16c', glow: 'rgba(245,193,108,0.36)', glyph: '⚔' },
  duo: { name: 'Duo Boon', color: '#ffe2a8', glow: 'rgba(255,226,168,0.42)', glyph: '✶' },
  keystone: { name: 'Keystone', color: '#ffe9b8', glow: 'rgba(255,233,184,0.4)', glyph: '✧' },
};
const PATRON_KEYS = ['forge', 'deep', 'storm', 'blade'];
const PATRON_INDEX = { forge: 0, deep: 1, storm: 2, blade: 3 };
const ASCENSION_NAMES = ['FORGE ASCENDANT', 'DEEP ASCENDANT', 'STORM ASCENDANT', 'BLADE ASCENDANT'];
const ASCENSION_DESC = [
  'Three Forge boons: your cleave erupts in a burning blast.',
  'Three Deep boons: your dash ends in a chilling frost patch.',
  'Three Storm boons: your dash shocks everything nearby.',
  'Three Blade boons: blade hits crush foes below 35% health for +30%.',
];
const BOONS = [
  { id: 0, name: 'Kindled Edge', patron: 'forge', desc: 'Your blade finisher ignites every foe it strikes: 5 burn damage every 0.5 s for 2.5 s.', flavor: 'Let the blade remember the forge. What it cuts, it lights.', tags: ['Finisher', 'Burn', '2.5 s'] },
  { id: 1, name: 'Stoked Lance', patron: 'forge', desc: 'Ember Lance and all burn damage deal +25%.', flavor: 'Feed the lance, and it answers with a hungrier roar.', tags: ['Ember Lance', 'Burn', '+25%'] },
  { id: 2, name: 'Wide Blaze', patron: 'forge', desc: 'Ember Lance splash radius grows by +35%.', flavor: 'Stand back. The fire has grown generous.', tags: ['Ember Lance', 'Splash', '+35%'] },
  { id: 3, name: 'Cinder Heart', patron: 'forge', desc: 'Pyre gains +30% from every hit, kill and reaction.', flavor: 'Every blow stokes the pyre a little higher.', tags: ['Pyre', '+30%'] },
  { id: 4, name: 'Rimed Blade', patron: 'deep', desc: 'Your blade finisher chills every foe it strikes.', flavor: 'The edge remembers the cold it was quenched in.', tags: ['Finisher', 'Chill'] },
  { id: 5, name: 'Deep Shard', patron: 'deep', desc: 'Frost Shard damage +30% and cooldown -15%.', flavor: 'A harder shard, flung sooner.', tags: ['Frost Shard', '+30%', '-15% cd'] },
  { id: 6, name: 'Shatterpoint', patron: 'deep', desc: 'Blade hits deal +35% to chilled or frozen foes.', flavor: 'Strike where the ice has already bitten.', tags: ['Blade', 'vs Chilled', '+35%'] },
  { id: 7, name: 'Glacial Vow', patron: 'deep', desc: 'Vowbreak freezes every foe it catches for 1.2 s instead of burning them.', flavor: 'When the pyre breaks, let it break as winter.', tags: ['Vowbreak', 'Freeze', '1.2 s'] },
  { id: 8, name: 'Forked Oath', patron: 'storm', desc: 'Chain Lightning restrike deals double damage (60% instead of 30%).', flavor: 'The second bolt should never be the weaker oath.', tags: ['Chain Lightning', 'Restrike', '×2'] },
  { id: 9, name: 'High Voltage', patron: 'storm', desc: 'Chain Lightning and its restrike deal +25% damage.', flavor: 'More current in every arc.', tags: ['Chain Lightning', '+25%'] },
  { id: 10, name: 'Overcharge', patron: 'storm', desc: 'Overload blasts are 35% larger and deal +40% damage.', flavor: 'Push the overload past its breaking point.', tags: ['Overload', 'Size +35%', 'Dmg +40%'] },
  { id: 11, name: 'Rolling Thunder', patron: 'storm', desc: 'Chain Lightning cooldown -25%.', flavor: 'Thunder comes round again, sooner each time.', tags: ['Chain Lightning', '-25% cd'] },
  { id: 12, name: 'Whetted Edge', patron: 'blade', desc: 'Blade damage +25% and your finisher knocks foes 50% harder.', flavor: 'A keener edge and a heavier finish.', tags: ['Blade', 'Knockback', '+25%'] },
  { id: 13, name: "Reaver's Tempo", patron: 'blade', desc: 'Every kill restores 6 vitality.', flavor: 'Every kill feeds the one who dealt it.', tags: ['Kills', 'Heal 6'] },
  { id: 14, name: 'Second Wind', patron: 'blade', desc: '+1 dash charge.', flavor: 'One more step between you and the dark.', tags: ['Dash', '+1 charge'] },
  { id: 15, name: 'Iron Skin', patron: 'blade', desc: '+25 max vitality, and heal 25 when claimed.', flavor: 'Hard lessons, worn where they show.', tags: ['Vitality', '+25 max', 'Heal 25'] },
  { id: 16, name: 'Cinderstorm', patron: 'duo', parents: 'Forge + Storm', desc: 'Overload blasts also ignite every survivor for 4 burn damage every 0.5 s for 2 s.', flavor: 'Storm and flame share a single breath.', tags: ['Overload', 'Burn', '2 s'] },
  { id: 17, name: 'Steam Veil', patron: 'duo', parents: 'Forge + Deep', desc: 'Melt bursts also scald nearby foes for 10 damage and chill them for 2.4 s.', flavor: 'Melt throws a scalding curtain around its burst.', tags: ['Melt', 'Scald 10', 'Chill'] },
  { id: 18, name: 'Frostfury', patron: 'duo', parents: 'Deep + Storm', desc: 'Superconduct freezes nearby foes for 0.8 s instead of only chilling them.', flavor: 'Superconduct turns the air around it to glass.', tags: ['Superconduct', 'Freeze', '0.8 s'] },
  { id: 19, name: 'Tempest Edge', patron: 'duo', parents: 'Storm + Blade', desc: 'Blade hits against shocked foes deal +30% damage.', flavor: 'Meet the storm with steel, and it strikes twice as true.', tags: ['Blade', 'vs Shocked', '+30%'] },
  { id: 20, name: 'Pyrebrand', patron: 'keystone', desc: 'Vowbreak costs only 50 Pyre instead of all of it, and your blade finisher grants +12 Pyre.', flavor: 'A fire that banked is a fire that answers twice.', tags: ['Vowbreak', '50 Pyre', 'Finisher +12'] },
  { id: 21, name: 'Conductor', patron: 'keystone', desc: 'Each Chain Lightning hop deals +8% more (up to +40%), and the restrike returns to the first target for an extra 50%.', flavor: 'The first mark is never the last to feel the storm.', tags: ['Chain Lightning', 'Hops +8%', 'Restrike ×1.5'] },
  { id: 22, name: 'Shatterglass', patron: 'keystone', desc: 'Frozen foes take +25% damage from everything, and a frozen foe shatters when slain for 10 damage and a chill.', flavor: 'Ice remembers how to break.', tags: ['Frozen +25%', 'Shatter 10', 'Chill 1.5 s'] },
  { id: 23, name: 'Aftershock', patron: 'keystone', desc: 'Your cleave releases an aftershock ring: 12 damage and heavy knockback to every foe within 3.6 m that the arc missed.', flavor: 'The ground keeps the blow after the blade has passed.', tags: ['Cleave', 'Ring 3.6 m', '12 dmg'] },
  { id: 24, name: "Duelist's Oath", patron: 'keystone', desc: 'Dashing through foes deals 12 damage and shocks them for 2 s.', flavor: 'Why only the blade? Let the whole body cut.', tags: ['Dash', '12 dmg', 'Shock 2 s'] },
  { id: 25, name: 'Reactive', patron: 'keystone', desc: 'Reactions (Melt, Overload, Superconduct) deal +35% damage and grant +8 extra Pyre.', flavor: 'Every clash of elements feeds the pyre.', tags: ['Reactions', '+35%', 'Pyre +8'] },
];
const BOON_BY_ID = {};
for (const b of BOONS) BOON_BY_ID[b.id] = b;
const ASPECTS = [
  { id: 0, name: 'Emberwake', tag: 'Forge aspect', color: '#ff8a3c', glyph: '✦', desc: 'Fire damage +25% (Emberwake). Ember Lance burns 50% longer; Lance recharges 15% faster; blade trails burn orange.' },
  { id: 1, name: 'Rimefang', tag: 'Deep aspect', color: '#8fe6ff', glyph: '❄', desc: 'Frost damage +20%, Frost Shard cooldown -25%. Cleave chills foes; blades bite 12% deeper into chilled or frozen enemies.' },
  { id: 2, name: 'Stormvow', tag: 'Storm aspect', color: '#a7b8ff', glyph: 'ϟ', desc: 'Chain Lightning damage +20% and cooldown -20%. Cleave shocks foes, breaking guards and amplifying every hit by 15%.' },
];
const VOW_NAMES = ['NO VOW', 'VOW OF EMBERS', 'VOW OF STEEL', 'VOW OF STORMS', 'VOW OF THE ABYSS'];
function vowDesc(n) {
  if (n <= 0) return 'A clean trial. No modifiers.';
  const pct = Math.round(n * 16), dmg = Math.round(n * 12), sc = Math.round(n * 15);
  let extra = n >= 4 ? ' Two extra foes in every combat chamber.' : n >= 2 ? ' One extra foe in every combat chamber.' : '';
  return `Foes +${pct}% vitality and +${dmg}% damage. Score +${sc}%.${extra}`;
}
const UPGRADES = [
  { key: 'vit', name: 'VITALITY', glyph: '♥', desc: '+15 max vitality per rank', costs: [35, 60, 90] },
  { key: 'might', name: 'MIGHT', glyph: '✦', desc: '+7% all damage per rank', costs: [40, 70, 105] },
  { key: 'pyre', name: 'KINDLING', glyph: '♨', desc: '+10% Pyre gain per rank', costs: [30, 55, 85] },
  { key: 'dash', name: 'SWIFTNESS', glyph: '↯', desc: '-8% dash recharge per rank', costs: [35, 60, 90] },
];
const STORY = {
  1: {
    kicker: 'INTERLUDE I', title: 'WHAT THE WATER KEEPS', artCaption: 'THE DROWNED COURT', glyph: '✦',
    unlock: 'Defeat the Vowless Warden',
    paragraphs: [
      "The Warden's tower shield sinks into the black water, and the court lets out a breath it has held for a hundred years. For one heartbeat the embers on your blade burn clean instead of hungry.",
      "Beneath the flooded floor, a stair of pale stone kindles where no stair stood before. The Vowless were not guarding a place. They were keeping something <em>down</em> — and the way below has just been opened for you.",
      "Cold air climbs the steps. Far beneath the court, a single bell begins to toll.",
    ],
  },
  2: {
    kicker: 'INTERLUDE II', title: 'THE HYMN UNDER ICE', artCaption: 'THE RIME VAULTS', glyph: '❄',
    unlock: 'Defeat the Pale Chorister',
    paragraphs: [
      "The Chorister's last note hangs frozen in the vault, a hymn with no singer left to finish it. Where the ice finally cracks, warm light leaks through.",
      "You came down here carrying a spark. The vaults kept it from going out — and in return they showed you the shape of the fire that made you: a throne of iron, a crown of coals, a vow older than the court itself.",
      "The ice gives way to heat. Somewhere above, hammers begin to fall.",
    ],
  },
  3: {
    kicker: 'FINALE', title: 'EMBERWAKE', artCaption: 'THE STORM FOUNDRY', glyph: '✶',
    unlock: 'Defeat the Ember Regent',
    paragraphs: [
      "The Ember Regent kneels, and the crown rolls free of its head. It does not glow anymore. It is only a ring of scorched metal, small enough for a hand.",
      "Three vows lie broken behind you. The court, the vaults, the foundry — all of them were waiting for someone to climb this far and refuse to kneel.",
      "You take the crown, or you leave it. Either way the fire you carry is your own now. When the next vow is spoken, let it be <em>yours</em>.",
    ],
  },
};

// ---------------------------------------------------------------- meta progression (localStorage)
const SAVE_KEY = 'emberwake-save-v2';
function defaultMeta() { return { best: 0, clears: 0, cinders: 0, upgrades: { vit: 0, might: 0, pyre: 0, dash: 0 }, aspect: 0, vow: 0, story: 0 }; }
function loadMeta() {
  const m = defaultMeta();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      m.best = Math.max(0, +raw.best || 0);
      m.clears = Math.max(0, Math.floor(+raw.clears || 0));
      m.cinders = Math.max(0, Math.floor(+raw.cinders || 0));
      if (raw.upgrades && typeof raw.upgrades === 'object') for (const k of ['vit', 'might', 'pyre', 'dash']) m.upgrades[k] = clamp(Math.floor(+raw.upgrades[k] || 0), 0, 3);
      m.aspect = clamp(Math.floor(+raw.aspect || 0), 0, 2);
      m.vow = clamp(Math.floor(+raw.vow || 0), 0, 4);
      m.story = clamp(Math.floor(+raw.story || 0), 0, 3);
    } else {
      const old = JSON.parse(localStorage.getItem('emberwake-best-v1') || 'null');
      if (old && typeof old === 'object') { m.best = Math.max(0, +old.score || 0); m.clears = Math.max(0, +old.clears || 0); }
    }
  } catch (e) { /* ignore */ }
  m.vow = Math.min(m.vow, Math.min(4, m.clears));
  return m;
}
function saveMeta() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(meta)); } catch (e) { /* ignore */ } }
const meta = loadMeta();

// ---------------------------------------------------------------- wasm core
const core = { e: null, outF32: null, stateF32: null, statePtr: 0, outPtr: 0, bytes: 0 };
async function loadCore() {
  const res = await fetch('game.wasm');
  if (!res.ok) throw new Error(`game.wasm: HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  core.bytes = bytes.byteLength;
  const { instance, module } = await WebAssembly.instantiate(bytes, {});
  const imports = WebAssembly.Module.imports(module);
  if (imports.length) throw new Error('Unexpected WASM imports: ' + imports.map((i) => i.module + '.' + i.name).join(', '));
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  core.e = e;
  core.statePtr = e.blood_alloc(STATE_FLOATS * 4, 16) >>> 0;
  core.outPtr = e.blood_alloc(OUT_FLOATS * 4, 16) >>> 0;
  if (!core.statePtr || !core.outPtr) throw new Error('Blood allocator returned null');
  core.outF32 = new Float32Array(e.memory.buffer, core.outPtr, OUT_FLOATS);
  core.stateF32 = new Float32Array(e.memory.buffer, core.statePtr, STATE_FLOATS);
  e.to_menu(core.statePtr, STATE_FLOATS);
  e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
}

// ---------------------------------------------------------------- snapshot parsing
const snap = {
  mode: 0, time: 0, act: 1, chamber: 1, waveState: 0, waveT: 0, spawnLeft: 0, alive: 0, kills: 0, score: 0, combo: 0, comboT: 0,
  hp: 0, maxHp: 120, dashCharges: 2, dashMax: 2, dashRech: 0, hitstop: 0, shake: 0, flash: 0, evCount: 0, castKind: 0, pAct: 0, pActT: 0, comboIndex: 0,
  endT: 0, bestCombo: 0, dmgTaken: 0, mult: 1, safe: false, waveTotal: 1, pyre: 0, cinders: 0, vow: 0, aspect: 0, story: 0,
  draft: [99, 99, 99], cdMax: { fire: 2, frost: 1.35, bolt: 4.2 }, boonCount: 0, cleared: 0, bossKind: -1, bossHp: 0, bossMax: 0, bossPhase: 0,
  player: { x: 0, z: 0, faceX: 0, faceZ: -1, act: 0, actT: 0, combo: 0, comboGrace: 0, swingX: 0, swingZ: -1, hurtT: 0, cdFire: 0, cdFrost: 0, cdBolt: 0, castKind: 0, castId: 0 },
  enemies: Array.from({ length: 16 }, () => ({ x: 0, z: 0, hp: 0, maxHp: 0, kind: 0, state: 0, aiState: 0, aiT: 0, yawX: 1, yawZ: 0, flash: 0, chill: 0, freeze: 0, burn: 0, shock: 0, attack: 0, phase: 0, brand: 0 })),
  projs: Array.from({ length: 16 }, () => ({ state: 0, kind: 0, x: 0, z: 0, vx: 0, vz: 0 })),
  eprojs: Array.from({ length: 12 }, () => ({ state: 0, x: 0, z: 0, vx: 0, vz: 0, kind: 0 })),
  chains: Array.from({ length: 4 }, () => ({ active: 0, age: 0, life: 0, count: 0, castId: 0, restrikeT: 0, restruck: 0, baseDmg: 0, ox: 0, oz: 0, nodes: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]] })),
  pickups: Array.from({ length: 8 }, () => ({ active: 0, x: 0, z: 0, kind: 0 })),
  hazards: Array.from({ length: 8 }, () => ({ kind: 0, src: 0, x: 0, z: 0, t: 0, life: 0, r: 0 })),
  furyT: 0, rerolls: 1, slowed: false, path: 0,
  boons: [],
  events: [],
};
function parseSnapshot() {
  const o = core.outF32, s = snap;
  s.mode = o[0] | 0; s.time = o[1]; s.act = o[2] | 0; s.chamber = o[3] | 0; s.waveState = o[4] | 0; s.waveT = o[5];
  s.spawnLeft = o[6] | 0; s.alive = o[7] | 0; s.kills = o[8] | 0; s.score = o[9]; s.combo = o[10] | 0; s.comboT = o[11];
  s.hp = o[12]; s.maxHp = o[13]; s.dashCharges = o[14] | 0; s.dashMax = o[15] | 0; s.dashRech = o[16]; s.hitstop = o[17]; s.shake = o[18]; s.flash = o[19];
  s.evCount = Math.min(48, o[20] | 0); s.castKind = o[21] | 0; s.pAct = o[22] | 0; s.pActT = o[23]; s.comboIndex = o[24] | 0;
  s.endT = o[25]; s.bestCombo = o[26] | 0; s.dmgTaken = o[27]; s.mult = o[28]; s.safe = o[29] > 0.5; s.waveTotal = o[30] | 0;
  s.pyre = o[31]; s.cinders = o[32]; s.vow = o[33] | 0; s.aspect = o[34] | 0; s.story = o[35] | 0;
  s.draft[0] = o[36] | 0; s.draft[1] = o[37] | 0; s.draft[2] = o[38] | 0;
  s.cdMax.fire = o[39]; s.cdMax.frost = o[40]; s.cdMax.bolt = o[41];
  s.boonCount = o[42] | 0; s.cleared = o[43] | 0; s.bossKind = Math.round(o[44]); s.bossHp = o[45]; s.bossMax = o[46]; s.bossPhase = o[47];
  const p = s.player;
  p.x = o[48]; p.z = o[49]; p.faceX = o[50]; p.faceZ = o[51]; p.act = o[52] | 0; p.actT = o[53]; p.combo = o[54] | 0; p.comboGrace = o[55];
  p.swingX = o[56]; p.swingZ = o[57]; p.hurtT = o[58]; p.cdFire = o[59]; p.cdFrost = o[60]; p.cdBolt = o[61]; p.castKind = o[62] | 0; p.castId = o[63] | 0;
  for (let i = 0; i < 16; i++) {
    const b = 64 + i * 17, e = s.enemies[i];
    e.x = o[b]; e.z = o[b + 1]; e.hp = o[b + 2]; e.maxHp = o[b + 3]; e.kind = o[b + 4] | 0; e.state = o[b + 5] | 0; e.aiState = o[b + 6] | 0; e.aiT = o[b + 7];
    e.yawX = o[b + 8]; e.yawZ = o[b + 9]; e.flash = o[b + 10]; e.chill = o[b + 11]; e.freeze = o[b + 12]; e.burn = o[b + 13]; e.shock = o[b + 14]; e.attack = o[b + 15] | 0; e.phase = o[b + 16] | 0;
  }
  for (let i = 0; i < 16; i++) { const b = 336 + i * 6, p2 = s.projs[i]; p2.state = o[b]; p2.kind = o[b + 1] | 0; p2.x = o[b + 2]; p2.z = o[b + 3]; p2.vx = o[b + 4]; p2.vz = o[b + 5]; }
  for (let i = 0; i < 12; i++) { const b = 432 + i * 6, p2 = s.eprojs[i]; p2.state = o[b]; p2.x = o[b + 1]; p2.z = o[b + 2]; p2.vx = o[b + 3]; p2.vz = o[b + 4]; p2.kind = o[b + 5] | 0; }
  for (let i = 0; i < 4; i++) {
    const b = 504 + i * 20, c = s.chains[i];
    c.active = o[b]; c.age = o[b + 1]; c.life = o[b + 2]; c.count = o[b + 3] | 0; c.castId = o[b + 4] | 0; c.restrikeT = o[b + 5]; c.restruck = o[b + 6] | 0; c.baseDmg = o[b + 7]; c.ox = o[b + 8]; c.oz = o[b + 9];
    for (let k = 0; k < 5; k++) { c.nodes[k][0] = o[b + 10 + k]; c.nodes[k][1] = o[b + 15 + k]; }
  }
  for (let i = 0; i < 8; i++) { const b = 584 + i * 3, p2 = s.pickups[i]; p2.active = o[b]; p2.x = o[b + 1]; p2.z = o[b + 2]; }
  // v0.7.0 extended state block (brands, pickup kinds, hazards, fury, rerolls) lives in the state floats
  const st = core.stateF32;
  if (st) {
    s.furyT = st[948]; s.rerolls = st[949] | 0; s.slowed = st[950] > 0.5; s.path = st[951] | 0;
    for (let i = 0; i < 16; i++) s.enemies[i].brand = st[860 + i] | 0;
    for (let i = 0; i < 8; i++) s.pickups[i].kind = st[876 + i] | 0;
    for (let k = 0; k < 8; k++) { const h = s.hazards[k], b = 884 + k * 8; h.kind = st[b] | 0; h.src = st[b + 1] | 0; h.x = st[b + 2]; h.z = st[b + 3]; h.t = st[b + 4]; h.life = st[b + 5]; h.r = st[b + 6]; }
  }
  s.boons.length = 0;
  for (let i = 0; i < 8; i++) { const id = Math.round(o[608 + i]); if (id >= 0 && id < 99) s.boons.push(id); }
  s.events.length = 0;
  for (let i = 0; i < s.evCount; i++) {
    const b = EVENTS_OFFSET + i * 8; if (b + 8 > OUT_FLOATS) break;
    s.events.push({ type: o[b] | 0, x: o[b + 1], z: o[b + 2], nx: o[b + 3], nz: o[b + 4], a: o[b + 5], b: o[b + 6], c: o[b + 7] });
  }
  return s;
}

// ---------------------------------------------------------------- boot
const stage = $('stage'), overlay = $('overlay'), octx = overlay.getContext('2d');
let arena, fx, playerRig, enemyRigs = [], telegraphs, audio, brands;
let ready = false;
let envTime = 0;

async function boot() {
  try {
    await loadCore();
    arena = new Arena(stage);
    fx = new FX(arena.scene, arena.camera);
    playerRig = new PlayerRig(arena.scene, arena.renderer);
    await playerRig.loadAuthored();
    await EnemyRig.loadModels(arena.renderer, playerRig.authored ? playerRig.authored.env : null);
    await BrandRig.load();
    for (let i = 0; i < 16; i++) enemyRigs.push(new EnemyRig(arena.scene, i));
    telegraphs = new TelegraphPool(arena.scene);
    brands = new BrandRig(arena.scene);
    audio = new EmberAudio();
    core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
    parseSnapshot();
    resize();
    arena.warmup();
    window.addEventListener('resize', resize);
    bindUi();
    $('tech-size').textContent = `${(core.bytes / 1024).toFixed(1)} KB WASM`;
    refreshHub();
    if (QA_MODE) { document.body.classList.add('qa'); }
    startMenuPresentation();
    if (!QA_MODE) requestAnimationFrame(frame);
    // QA drives the sim manually, but the HUD's live FPS badge should still report real frame timing.
    if (QA_MODE) {
      const fpsTick = (now) => {
        requestAnimationFrame(fpsTick);
        if (!ready) { lastNow = now; return; }
        const rawDt = (now - lastNow) / 1000; lastNow = now;
        tickFps(rawDt);
      };
      lastNow = performance.now();
      requestAnimationFrame(fpsTick);
    }
    ready = true;
    $('boot').classList.add('done');
    present(STEP, STEP, true);
    if (QA_MODE) renderNow();
  } catch (err) {
    console.error(err);
    const b = $('boot'); b.classList.add('error');
    $('boot-sub').textContent = 'The Blood core could not wake: ' + (err && err.message ? err.message : String(err)) + '. WebGL2 and WebAssembly are required.';
  }
}

// ---------------------------------------------------------------- state and UI flow
let uiState = 'menu'; // menu | play | pause | draft | story | end
let paused = false, runOver = false, endShown = false;
let storyArchive = false;
let hitstop = 0, slowmoTimer = 0, slowmoScale = 1;
let acc = 0, lastNow = 0, runStartedAt = 0;
// Live FPS meter shown in the HUD's top-right telemetry stack.
let fpsWindowTime = 0, fpsWindowFrames = 0, fpsValue = 0;
function resetFpsMeter() { fpsWindowTime = 0; fpsWindowFrames = 0; }
function updateFpsBadge() {
  const el = $('fps'), wrap = $('perf-stat'); if (!el || !wrap) return;
  const shown = fpsValue > 0;
  el.textContent = shown ? String(Math.round(fpsValue)) : '—';
  wrap.classList.toggle('idle', !shown);
  wrap.classList.toggle('warn', shown && fpsValue < 56);
  wrap.classList.toggle('bad', shown && fpsValue < 40);
}
// Adaptive resolution: render fewer pixels until frames fit inside the refresh budget again.
const perf = { baseDpr: 1, scale: 1, minScale: 0.62, upStreak: 0, downStreak: 0, lastChange: 0, lastDrop: 0, lowFx: false, auto: true, graceUntil: 0 };
function adaptResolution(fps) {
  if (!perf.auto || QA_MODE || uiState !== 'play' || paused || runOver) return;
  const now = performance.now();
  if (now < perf.graceUntil) return;
  if (now - perf.lastChange < 900) return;
  if (fps < 57.0) {
    perf.upStreak = 0; perf.downStreak++;
    if (perf.downStreak >= 2) {
      perf.downStreak = 0;
      if (perf.scale > perf.minScale + 0.001) {
        perf.scale = Math.max(perf.minScale, perf.scale * 0.86);
        perf.lastChange = now; perf.lastDrop = now;
        applyResolution();
      } else if (fps < 42 && !perf.lowFx) {
        perf.lowFx = true; arena.bloom.enabled = false; perf.lastChange = now;
      }
    }
  } else if (fps > 59.2) {
    perf.downStreak = 0; perf.upStreak++;
    if (perf.upStreak >= 14 && perf.scale < 1 && !perf.lowFx && now - perf.lastDrop > 9000) {
      perf.scale = Math.min(1, perf.scale * 1.035 + 0.01);
      perf.upStreak = 0; perf.lastChange = now; perf.graceUntil = now + 1400;
      applyResolution();
    }
  } else {
    perf.upStreak = 0; perf.downStreak = Math.max(0, perf.downStreak - 1);
  }
}
function tickFps(rawDt) {
  if (rawDt > 1.0) { fpsWindowTime = 0; fpsWindowFrames = 0; return; }
  fpsWindowTime += rawDt; fpsWindowFrames++;
  if (fpsWindowTime >= 0.25) {
    const measured = fpsWindowFrames / fpsWindowTime;
    fpsValue = fpsValue > 0 ? fpsValue * 0.35 + measured * 0.65 : measured;
    fpsWindowTime = 0; fpsWindowFrames = 0; updateFpsBadge();
    adaptResolution(fpsValue);
  }
}
let feedback = { shake: 0, flash: 0, flashR: 1, flashG: 0.6, flashB: 0.3, hurt: 0, dashKick: 0, aberr: 0 };
let prevEnemyState = new Int8Array(16).fill(-1);
const floaters = [];
let bannerTimeout = 0;
let introGrace = 0;

// ---------------------------------------------------------------- hub rendering
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function renderAspects() {
  const wrap = $('aspect-list'); if (!wrap) return; wrap.innerHTML = '';
  for (const a of ASPECTS) {
    const b = el('button', 'aspect-card' + (meta.aspect === a.id ? ' selected' : ''));
    b.type = 'button'; b.dataset.aspect = String(a.id); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(meta.aspect === a.id));
    b.style.setProperty('--aspect-color', a.color);
    b.append(el('span', 'aspect-glyph', a.glyph));
    const head = el('span', 'aspect-head'); head.append(el('span', 'aspect-name', a.name), el('span', 'aspect-tag', a.tag));
    b.append(head, el('span', 'aspect-desc', a.desc));
    b.addEventListener('click', () => { meta.aspect = a.id; saveMeta(); refreshHub(); audio?.init(); audio?.play('ui'); });
    wrap.appendChild(b);
  }
}
function renderVow() {
  const maxVow = Math.min(4, meta.clears);
  if (meta.vow > maxVow) meta.vow = maxVow;
  $('vow-rank').textContent = `RANK ${meta.vow} · ${VOW_NAMES[meta.vow]}`;
  let txt = vowDesc(meta.vow);
  if (maxVow < 4) txt += meta.vow >= maxVow && maxVow === 0 ? ' Clear Act III once to unlock the first Vow.' : ` Clear Act III to unlock Vow ${maxVow + 1}.`;
  $('vow-desc').textContent = txt;
  $('btn-vow-minus').disabled = meta.vow <= 0;
  $('btn-vow-plus').disabled = meta.vow >= maxVow;
}
function renderUpgrades() {
  const wrap = $('upgrades-list'); if (!wrap) return; wrap.innerHTML = '';
  for (const u of UPGRADES) {
    const rank = meta.upgrades[u.key] | 0;
    const row = el('div', 'upgrade-row');
    const info = el('div', 'upgrade-info');
    info.append(el('span', 'upgrade-name', `${u.glyph} ${u.name}`), el('span', 'upgrade-desc', u.desc));
    const pips = el('div', 'upgrade-pips');
    for (let i = 0; i < 3; i++) { const p = el('i', i < rank ? 'on' : ''); pips.appendChild(p); }
    const cost = rank < 3 ? u.costs[rank] : 0;
    const btn = el('button', 'upgrade-buy', rank >= 3 ? 'MAX' : `${cost}`);
    btn.type = 'button'; btn.disabled = rank >= 3 || meta.cinders < cost;
    btn.title = rank >= 3 ? 'Fully kindled' : `Spend ${cost} Cinders`;
    btn.addEventListener('click', () => {
      if (rank >= 3 || meta.cinders < cost) return;
      meta.cinders -= cost; meta.upgrades[u.key] = rank + 1; saveMeta(); refreshHub();
      audio?.init(); audio?.play('pickup');
    });
    row.append(info, pips, btn); wrap.appendChild(row);
  }
}
function renderChronicle() {
  const wrap = $('chronicle-list'); if (!wrap) return; wrap.innerHTML = '';
  const labels = { 1: 'I · DROWNED COURT', 2: 'II · RIME VAULTS', 3: 'III · EMBERWAKE' };
  $('menu-story').textContent = `${meta.story} / 3`;
  for (let i = 1; i <= 3; i++) {
    const unlocked = meta.story >= i;
    const b = el('button', 'chron-card' + (unlocked ? '' : ' locked'));
    b.type = 'button'; b.dataset.story = String(i);
    b.append(el('span', '', labels[i]));
    b.title = unlocked ? `Read: ${STORY[i].title}` : `Locked — ${STORY[i].unlock}`;
    if (unlocked) b.addEventListener('click', () => openStoryArchive(i));
    wrap.appendChild(b);
  }
}
function refreshHub() {
  $('menu-best').textContent = Math.round(meta.best).toLocaleString('en-US');
  $('menu-clears').textContent = `${meta.clears}×`;
  $('menu-cinders').textContent = meta.cinders.toLocaleString('en-US');
  $('hub-cinders').textContent = meta.cinders.toLocaleString('en-US');
  renderAspects(); renderVow(); renderUpgrades(); renderChronicle();
  // sanctum badge and one quiet nudge line under the menu buttons
  const badge = $('sanctum-badge');
  if (badge) { badge.textContent = meta.cinders > 0 ? meta.cinders.toLocaleString('en-US') : ''; badge.classList.toggle('is-hidden', meta.cinders <= 0); }
  const nudge = $('menu-nudge');
  if (nudge) {
    const open = UPGRADES.filter((u) => (meta.upgrades[u.key] | 0) < 3);
    const cheapest = open.length ? Math.min(...open.map((u) => u.costs[meta.upgrades[u.key] | 0])) : Infinity;
    if (meta.cinders >= cheapest) nudge.textContent = `You carry ${meta.cinders.toLocaleString('en-US')} Cinders — the Sanctum has offerings waiting.`;
    else if (meta.best === 0 && meta.clears === 0 && meta.story === 0) nudge.textContent = 'First time in the court? Press ENTER or any move key to step in — HOW TO PLAY has the rest.';
    else nudge.textContent = '';
  }
}

// ---------------------------------------------------------------- main menu drawers
// The first screen stays calm: only the title, one CTA and two doors. Sanctum and How-to-play
// slide in over the court one at a time; Esc, the scrim or the close button dismisses them.
let menuDrawer = null; // 'sanctum' | 'help' | null
function setMenuDrawer(which) {
  const want = which === 'sanctum' || which === 'help' ? which : null;
  menuDrawer = want;
  const menu = $('menu');
  if (menu) menu.classList.toggle('drawer-open', !!want);
  for (const [id, name] of [['sanctum', 'sanctum'], ['help-panel', 'help']]) {
    const el = $(id); if (!el) continue;
    const open = want === name;
    el.classList.toggle('open', open);
    el.setAttribute('aria-hidden', String(!open));
  }
  const bs = $('btn-sanctum'), bh = $('btn-help');
  if (bs) bs.setAttribute('aria-expanded', String(want === 'sanctum'));
  if (bh) bh.setAttribute('aria-expanded', String(want === 'help'));
  if (want) { const d = $(want === 'sanctum' ? 'sanctum' : 'help-panel'); if (d) d.scrollTop = 0; }
  return menuDrawer;
}

function clearInputState() {
  keys.clear(); taps.clear(); mouseDown = false; mouseTapPending = false;
  touch.attack = false; touch.dash = false; touch.cast = 0; touch.stickX = 0; touch.stickY = 0;
}

function clearBattlefield() {
  fx.clear(); telegraphs.hideAll(); floaters.length = 0; prevEnemyState.fill(-1);
  for (const rig of enemyRigs) rig.reset();
  playerRig.reset(snap.player.x, snap.player.z);
}

function startMenuPresentation() {
  uiState = 'menu'; paused = false; runOver = false; endShown = false; storyArchive = false; hitstop = 0; slowmoTimer = 0;
  $('menu').classList.remove('hidden-menu'); $('hud').classList.add('is-hidden'); $('pause').classList.add('is-hidden'); $('end').classList.add('is-hidden');
  $('draft').classList.add('is-hidden'); $('story').classList.add('is-hidden'); $('boss-bar').classList.add('is-hidden');
  $('banner').classList.remove('show', 'clear'); document.body.classList.remove('banner-up'); clearTimeout(bannerTimeout);
  setMenuDrawer(null);
  fx.clear(); telegraphs.hideAll(); floaters.length = 0;
  for (const rig of enemyRigs) rig.reset();
  playerRig.reset(0, 0);
  document.body.classList.remove('in-run', 'story-open', 'draft-open', 'door-open');
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, overlay.width, overlay.height);
  arena.resetCamera(); arena.setTheme(0);
  arena.setGrade({ flash: 0, hurt: 0, low: 0, aberration: 0.0014 });
  refreshHub();
}

// Every run draws a fresh seed so elite rolls, drops, drafts and enemy behaviour differ run to run.
// Add ?seed=N to the URL to replay a specific run; QA keeps its fixed seed unless one is passed.
function nextRunSeed() {
  const fromUrl = Number(params.get('seed'));
  if (Number.isFinite(fromUrl) && fromUrl > 0) return (fromUrl >>> 0) || 1;
  if (QA_MODE) return 0x9e3779b9;
  return (((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;
}
function startRun() {
  if (!ready) return;
  audio?.init();
  const aspect = clamp(meta.aspect | 0, 0, 2);
  const maxVow = Math.min(4, meta.clears);
  const vow = clamp(meta.vow | 0, 0, Math.min(4, maxVow));
  const up = meta.upgrades;
  core.e.start_run(core.statePtr, STATE_FLOATS, aspect, vow, up.vit | 0, up.might | 0, up.pyre | 0, up.dash | 0, nextRunSeed());
  core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
  parseSnapshot();
  uiState = 'play'; paused = false; runOver = false; endShown = false; storyArchive = false; acc = 0; lastNow = performance.now(); runStartedAt = performance.now();
  hitstop = 0; slowmoTimer = 0; slowmoScale = 1; introGrace = 0.18;
  feedback = { shake: 0, flash: 0, flashR: 1, flashG: 0.6, flashB: 0.3, hurt: 0, dashKick: 0, aberr: 0 };
  floaters.length = 0; prevEnemyState.fill(-1);
  fx.clear(); telegraphs.hideAll(); for (const rig of enemyRigs) rig.reset(); playerRig.reset(snap.player.x, snap.player.z);
  $('menu').classList.add('hidden-menu'); $('end').classList.add('is-hidden'); $('pause').classList.add('is-hidden'); $('draft').classList.add('is-hidden'); $('story').classList.add('is-hidden'); $('door').classList.add('is-hidden');
  document.body.classList.remove('door-open');
  setMenuDrawer(null);
  $('hud').classList.remove('is-hidden'); $('boss-bar').classList.add('is-hidden');
  $('combo').classList.remove('show', 'pop'); $('banner').classList.remove('show', 'clear'); document.body.classList.remove('banner-up', 'story-open', 'draft-open', 'door-open'); clearTimeout(bannerTimeout);
  if ($('btn-sound-pause')) $('btn-sound-pause').textContent = audio && audio.muted ? 'SOUND: OFF' : 'SOUND: ON';
  clearInputState(); resetAbilityFlashes(); updateHud(true);
  arena.resetCamera(); arena.setTheme(clamp(snap.act - 1, 0, 2));
  arena.cam.focus.set(snap.player.x, 0.4, snap.player.z); arena.cam.look.set(snap.player.x, 0.55, snap.player.z);
  document.body.classList.add('in-run');
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  audio?.play('ui');
  lastNow = performance.now(); resetFpsMeter();
  perf.graceUntil = performance.now() + 2500; perf.downStreak = 0; perf.upStreak = 0;
}

function quitToMenu() {
  core.e.to_menu(core.statePtr, STATE_FLOATS);
  core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
  parseSnapshot();
  audio?.setDucked(false);
  startMenuPresentation();
  lastNow = performance.now();
}

function setPaused(v) {
  if (uiState !== 'play' && uiState !== 'pause') return;
  if (v && uiState === 'play' && !runOver) {
    paused = true; uiState = 'pause'; $('pause').classList.remove('is-hidden'); audio?.setDucked(true);
    clearInputState();
    $('btn-resume').focus({ preventScroll: true });
  } else if (!v && uiState === 'pause') {
    paused = false; uiState = 'play'; $('pause').classList.add('is-hidden'); audio?.setDucked(false);
    lastNow = performance.now(); acc = 0;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  }
}
function togglePause() { if (uiState === 'play' && !runOver) setPaused(true); else if (uiState === 'pause') setPaused(false); }

function setMuted(m) {
  bestMuted = !!m;
  audio?.init(); audio?.setMuted(bestMuted);
  $('btn-sound').setAttribute('aria-pressed', String(!bestMuted));
  $('btn-sound').textContent = bestMuted ? '♪̶' : '♪';
  if ($('btn-sound-pause')) { $('btn-sound-pause').textContent = bestMuted ? 'SOUND: OFF' : 'SOUND: ON'; $('btn-sound-pause').setAttribute('aria-pressed', String(!bestMuted)); }
}
let bestMuted = false;

// ---------------------------------------------------------------- draft flow
function enterDraft() {
  if (uiState !== 'play') return;
  uiState = 'draft';
  clearInputState();
  document.body.classList.add('draft-open');
  renderDraft();
  const draftEl = $('draft'); draftEl.classList.remove('is-hidden'); draftEl.scrollTop = 0;
  audio?.play('draft');
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
}
// fills the draft overlay from the current snapshot (also used by the reroll)
function renderDraft() {
  const wrap = $('draft-cards'); wrap.innerHTML = '';
  const offers = snap.draft;
  offers.forEach((id, idx) => {
    const b = boonInfo(id); const p = PATRONS[b.patron] || PATRONS.blade;
    const duo = b.patron === 'duo';
    const btn = el('button', 'boon-card' + (duo ? ' duo' : ''));
    btn.type = 'button'; btn.dataset.pick = String(idx);
    btn.style.setProperty('--patron', p.color); btn.style.setProperty('--patron-glow', p.glow); btn.style.setProperty('--i', String(idx));
    btn.setAttribute('aria-label', `${b.name}, ${duo ? 'duo boon' : p.name + ' boon'}: ${b.desc}`);
    // oversized patron glyph bleeding off the lower corner, like a stamped seal
    const wm = el('span', 'boon-watermark', p.glyph); wm.setAttribute('aria-hidden', 'true');
    const head = el('div', 'boon-head');
    const medal = el('span', 'boon-medal');
    const ring = el('span', 'boon-medal-ring'); ring.setAttribute('aria-hidden', 'true');
    medal.append(ring, el('span', 'boon-glyph', p.glyph));
    head.append(medal, el('span', 'boon-key', String(idx + 1)));
    const patron = el('div', 'boon-patron', duo ? `Duo · ${b.parents || 'Two patrons'}` : p.name);
    const nameRow = el('div', 'boon-name-row');
    nameRow.append(el('div', 'boon-name', b.name));
    if (duo) nameRow.append(el('span', 'boon-rare', 'RARE'));
    const desc = el('div', 'boon-desc');
    // bold the numbers in the effect line so "+25%" reads at a glance
    desc.innerHTML = String(b.desc).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/([+\-]?\d+(?:\.\d+)?(?:\s?(?:%|s\b))?)/g, '<b class="boon-num">$1</b>');
    const tags = el('div', 'boon-tags');
    for (const t of (b.tags || [])) tags.append(el('span', 'boon-tag', t));
    const flavor = el('div', 'boon-flavor', b.flavor ? `“${b.flavor}”` : '');
    const foot = el('div', 'boon-foot');
    foot.append(el('span', 'boon-foot-text', duo ? 'DUO BOON' : `${p.name.toUpperCase()} BOON`), el('span', 'boon-mark', duo ? '✶' : p.glyph));
    btn.append(wm, head, patron, nameRow, desc, tags, flavor, foot);
    btn.addEventListener('click', () => chooseBoon(idx));
    wrap.appendChild(btn);
  });
  // carried boons: what this run already holds, so the draft reads as a build in progress
  const own = $('draft-owned'); if (own) {
    own.innerHTML = '';
    if (snap.boons && snap.boons.length) {
      own.classList.remove('is-hidden');
      own.append(el('span', 'draft-owned-label', 'CARRIED'));
      for (const id of snap.boons) {
        const b = boonInfo(id), p = PATRONS[b.patron] || PATRONS.blade;
        const c = el('span', 'boon-chip' + (b.patron === 'duo' ? ' duo' : ''), p.glyph);
        c.style.setProperty('--chip', p.color); c.title = b.name; own.append(c);
      }
      for (let pi = 0; pi < 4; pi++) {
        const n = snap.boons.reduce((acc, id) => acc + (BOON_BY_ID[id] && PATRON_INDEX[BOON_BY_ID[id].patron] === pi ? 1 : 0), 0);
        const pk = PATRON_KEYS[pi];
        if (n >= 3) {
          const a = el('span', 'asc-chip', `${pk.toUpperCase()} ASCENDANT`);
          a.style.setProperty('--asc', PATRONS[pk].color); a.title = ASCENSION_DESC[pi]; own.append(a);
        } else if (n === 2) {
          const a = el('span', 'asc-chip pending', `${pk.toUpperCase()} 2 / 3`);
          a.style.setProperty('--asc', PATRONS[pk].color); a.title = `One more ${PATRONS[pk].name} boon awakens: ${ASCENSION_DESC[pi]}`; own.append(a);
        }
      }
    } else own.classList.add('is-hidden');
  }
  const quietDraft = snap.path === 2 && snap.chamber === 2;
  const trialDraft = snap.path === 1 && snap.chamber === 2;
  $('draft-kicker').textContent = quietDraft ? `ACT ${WAVE_ROMAN[clamp(snap.act, 1, 3) - 1]} · THE QUIET COURT`
    : trialDraft ? `ACT ${WAVE_ROMAN[clamp(snap.act, 1, 3) - 1]} · TRIAL CLEARED`
    : `ACT ${WAVE_ROMAN[clamp(snap.act, 1, 3) - 1]} · CHAMBER ${snap.chamber} CLEARED`;
  $('draft-title').textContent = 'CHOOSE A BOON';
  $('draft-sub').textContent = quietDraft ? 'No blood spilled. Claim one boon before the boss.'
    : trialDraft ? 'The trial is answered. Claim one boon before the boss.'
    : snap.chamber <= 1 ? 'The embers answer. Claim one boon before the second chamber.' : 'The court falls quiet. Claim one boon before the boss.';
  const rb = $('draft-reroll'), rc = $('draft-reroll-cost');
  if (rb) {
    const free = (snap.rerolls | 0) > 0, can = free || snap.pyre >= 15;
    rb.disabled = !can; rb.classList.toggle('is-free', free);
    if (rc) rc.textContent = free ? 'FREE' : '15 PYRE';
    rb.title = free ? 'One free reroll per run' : can ? 'Spend 15 Pyre to redraw the offers' : 'Needs 15 Pyre';
  }
}
// redraw the three offers: the first reroll of a run is free, later ones cost 15 Pyre
function rerollDraft() {
  if (uiState !== 'draft' || !core.e?.reroll_boon) return false;
  const before = snap.draft.slice();
  core.e.reroll_boon(core.statePtr, STATE_FLOATS);
  core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
  parseSnapshot();
  const changed = snap.draft[0] !== before[0] || snap.draft[1] !== before[1] || snap.draft[2] !== before[2];
  if (!changed) return false;
  renderDraft();
  audio?.play('ui');
  return true;
}
// ---------------------------------------------------------------- path door (after chamber 1)
function enterDoor() {
  if (uiState !== 'play') return;
  uiState = 'door';
  clearInputState();
  document.body.classList.add('door-open');
  $('door-kicker').textContent = `ACT ${WAVE_ROMAN[clamp(snap.act, 1, 3) - 1]} · CHAMBER 1 CLEARED`;
  $('door').classList.remove('is-hidden');
  audio?.play('door');
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
}
function choosePath(pick) {
  if (uiState !== 'door') return false;
  const choice = pick | 0 ? 1 : 0;
  core.e.choose_path(core.statePtr, STATE_FLOATS, choice);
  core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
  parseSnapshot();
  $('door').classList.add('is-hidden');
  document.body.classList.remove('door-open');
  uiState = 'play';
  clearInputState();
  audio?.play('ui');
  if (snap.mode === 4) { enterDraft(); return true; }
  // Trial: chamber 2 begins; the wave banner arrives from the core's wave-start event
  introGrace = 0.25; acc = 0; lastNow = performance.now();
  showBanner('THE TRIAL BEGINS', choice === 0 ? 'AN ELITE WALKS THE COURT' : '', false);
  return true;
}
function boonInfo(id) { return BOONS[id] || { id, name: 'Unknown Boon', patron: 'blade', desc: '' }; }
function chooseBoon(i) {
  if (uiState !== 'draft') return false;
  const idx = clamp(i | 0, 0, 2);
  const id = snap.draft[idx];
  if (id < 0 || id >= BOONS.length) return false;
  core.e.choose_boon(core.statePtr, STATE_FLOATS, idx);
  core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
  parseSnapshot();
  $('draft').classList.add('is-hidden');
  document.body.classList.remove('draft-open');
  uiState = 'play'; paused = false; runOver = false; introGrace = 0.25; acc = 0; lastNow = performance.now();
  clearInputState();
  const info = boonInfo(id);
  showBanner('BOON CLAIMED', info.name, false);
  audio?.play('boon');
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  updateHud(true);
  return true;
}

// ---------------------------------------------------------------- story flow
function fillStory(id) {
  const st = STORY[id] || STORY[1];
  $('story-kicker').textContent = st.kicker;
  $('story-title').textContent = st.title;
  const art = $('story-art'); art.dataset.story = String(id);
  $('story-glyph').textContent = st.glyph;
  $('story-art-caption').textContent = st.artCaption;
  const txt = $('story-text'); txt.innerHTML = '';
  for (const para of st.paragraphs) { const p = el('p'); p.innerHTML = para; txt.appendChild(p); }
  const btn = $('btn-story');
  if (storyArchive) btn.innerHTML = 'CLOSE <kbd>ESC</kbd>';
  else if (id >= 3) btn.innerHTML = 'CLAIM THE WAKE <kbd>ENTER</kbd>';
  else btn.innerHTML = 'CONTINUE <kbd>ENTER</kbd>';
}
function enterStory(id, archive) {
  storyArchive = !!archive;
  fillStory(id);
  $('story').classList.remove('is-hidden');
  document.body.classList.add('story-open');
  if (!archive) {
    uiState = 'story';
    clearInputState();
    if (snap.story > meta.story) { meta.story = snap.story; saveMeta(); }
    audio?.play('story');
    $('btn-story').focus({ preventScroll: true });
    updateHud(true);
  } else {
    // opened from the hub chronicle: hide the menu behind it and remember the mode
    if (uiState === 'menu') { $('menu').classList.add('hidden-menu'); uiState = 'story'; }
    audio?.play('ui');
    $('btn-story').focus({ preventScroll: true });
  }
}
function openStoryArchive(id) {
  if (meta.story < id) return false;
  enterStory(id, true);
  return true;
}
function closeStoryArchive() {
  if (!storyArchive) return;
  storyArchive = false;
  $('story').classList.add('is-hidden');
  document.body.classList.remove('story-open');
  if (uiState === 'story') {
    uiState = 'menu';
    $('menu').classList.remove('hidden-menu');
    lastNow = performance.now();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  }
}
function continueStory() {
  if (uiState !== 'story') return;
  if (storyArchive) { closeStoryArchive(); return; }
  core.e.advance_story(core.statePtr, STATE_FLOATS);
  core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS);
  parseSnapshot();
  $('story').classList.add('is-hidden');
  document.body.classList.remove('story-open');
  if (snap.mode === 2) {
    uiState = 'play'; paused = false; runOver = true; acc = 0; lastNow = performance.now();
    slowmoTimer = 1.2; slowmoScale = 0.35; audio?.play('victory'); flashGrade(1.0, 0.78, 0.42, 0.3);
    showEnd();
    return;
  }
  uiState = 'play'; paused = false; runOver = false; endShown = false; acc = 0; lastNow = performance.now();
  introGrace = 0.3; hitstop = 0; slowmoTimer = 0; slowmoScale = 1;
  feedback = { shake: 0, flash: 0, flashR: 1, flashG: 0.6, flashB: 0.3, hurt: 0, dashKick: 0, aberr: 0 };
  clearInputState();
  fx.clear(); telegraphs.hideAll(); floaters.length = 0; prevEnemyState.fill(-1);
  for (const rig of enemyRigs) rig.reset();
  playerRig.reset(snap.player.x, snap.player.z);
  arena.setTheme(clamp(snap.act - 1, 0, 2));
  arena.resetCamera();
  $('combo').classList.remove('show', 'pop');
  audio?.play('ui');
  updateHud(true);
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
}

function syncFlow() {
  if (uiState !== 'play') return;
  if (snap.mode === 4) { enterDraft(); }
  else if (snap.mode === 5) { enterStory(snap.story, false); }
  else if (snap.mode === 6) { enterDoor(); }
  else if (snap.mode === 2 || snap.mode === 3) { runOver = true; }
}

function showEnd() {
  if (endShown) return;
  endShown = true; uiState = 'end';
  const win = snap.mode === 2;
  const score = Math.round(snap.score);
  const earned = Math.round(snap.cinders);
  const newBest = score > meta.best;
  if (newBest) meta.best = score;
  if (win) meta.clears += 1;
  meta.cinders += earned;
  if (win) meta.story = Math.max(meta.story, 3);
  meta.vow = clamp(meta.vow, 0, Math.min(4, meta.clears));
  saveMeta();
  const panel = $('end').querySelector('.end-panel');
  panel.classList.toggle('win', win); panel.classList.toggle('lose', !win);
  const act = clamp(snap.act, 1, 3), chamber = clamp(snap.chamber, 1, 3);
  const actName = ['THE DROWNED COURT', 'THE RIME VAULTS', 'THE STORM FOUNDRY'][act - 1];
  const loseTitle = ['FALLEN IN THE COURT', 'FALLEN IN THE VAULTS', 'FALLEN IN THE FOUNDRY'][act - 1];
  $('end-kicker').textContent = win ? 'THE VOW IS KEPT' : 'THE EMBERS FADE';
  $('end-title').textContent = win ? 'EMBERWAKE' : loseTitle;
  $('end-flavor').textContent = win
    ? `The Ember Regent kneels. Three vows lie broken behind you, and the fire you carry is finally your own.${snap.vow > 0 ? ` Vow Rank ${snap.vow} kept.` : ''} ${earned} Cinders return to the Sanctum with you.`
    : `The Vowless close over you in ${actName}, chamber ${chamber}. You gather ${earned} Cinders from the dark — spend them in the Sanctum, and take the court again.`;
  $('end-score').textContent = score.toLocaleString('en-US');
  $('end-best').classList.toggle('is-hidden', !newBest);
  $('end-record').textContent = `BEST ${Math.round(meta.best).toLocaleString('en-US')}`;
  $('end-kills').textContent = String(snap.kills);
  $('end-time').textContent = fmtTime(snap.time);
  $('end-combo').textContent = `${snap.bestCombo} HIT${snap.bestCombo === 1 ? '' : 'S'}`;
  $('end-wave').textContent = `ACT ${WAVE_ROMAN[act - 1]} · ${chamber} / 3`;
  $('end-damage').textContent = String(Math.round(snap.dmgTaken));
  $('end-cinders').textContent = `+${earned.toLocaleString('en-US')}`;
  const boonsWrap = $('end-boons'); boonsWrap.innerHTML = '';
  for (const id of snap.boons) { const b = boonInfo(id), p = PATRONS[b.patron] || PATRONS.blade; const c = el('span', 'boon-chip' + (b.patron === 'duo' ? ' duo' : ''), p.glyph); c.style.setProperty('--chip', p.color); c.title = b.name; boonsWrap.appendChild(c); }
  $('end').classList.remove('is-hidden');
  $('boss-bar').classList.add('is-hidden');
  $('btn-again').focus({ preventScroll: true });
  refreshHub();
}

// ---------------------------------------------------------------- input
const keys = new Set();
const taps = new Map();
let mouseDown = false;
let mouseTapPending = false;
function queueTap(code) { taps.set(code, performance.now()); }
function consumeTap(code, windowMs = 450) { const t = taps.get(code); if (t !== undefined && performance.now() - t <= windowMs) { taps.delete(code); return true; } return false; }
const mouse = { x: window.innerWidth * 0.62, y: window.innerHeight * 0.34 };
const touch = { active: false, stickId: null, stickX: 0, stickY: 0, attack: false, dash: false, cast: 0, dashId: null, attackId: null, castId: null };
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimHit = new THREE.Vector3();

function isTypingTarget(t) { return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'); }
function abortToMenuOrPause(e) {
  if (e.code === 'Escape') {
    if (uiState === 'menu' && menuDrawer) { e.preventDefault(); setMenuDrawer(null); return true; }
    if (uiState === 'play') { e.preventDefault(); setPaused(true); return true; }
    if (uiState === 'pause') { e.preventDefault(); setPaused(false); return true; }
    return true;
  }
  if (e.code === 'KeyP' && (uiState === 'play' || uiState === 'pause')) { e.preventDefault(); togglePause(); return true; }
  if (e.code === 'KeyM') { setMuted(!bestMuted); return true; }
  return false;
}
window.addEventListener('keydown', (e) => {
  if (isTypingTarget(e.target)) return;
  audio?.init();
  if (uiState === 'draft') {
    if (e.code === 'KeyR') { e.preventDefault(); rerollDraft(); return; }
    const digit = e.code === 'Digit1' || e.code === 'Numpad1' ? 0 : e.code === 'Digit2' || e.code === 'Numpad2' ? 1 : e.code === 'Digit3' || e.code === 'Numpad3' ? 2 : -1;
    if (digit >= 0) { e.preventDefault(); chooseBoon(digit); }
    return;
  }
  if (uiState === 'door') {
    if (e.code === 'Digit1' || e.code === 'Numpad1' || e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); choosePath(0); }
    else if (e.code === 'Digit2' || e.code === 'Numpad2' || e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); choosePath(1); }
    return;
  }
  if (uiState === 'story') {
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space' || e.code === 'KeyE') { e.preventDefault(); continueStory(); }
    else if (e.code === 'Escape' && storyArchive) { e.preventDefault(); closeStoryArchive(); }
    return;
  }
  if (abortToMenuOrPause(e)) return;
  if (uiState === 'menu') {
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      // while a drawer is open Enter dismisses it instead of launching a run from behind it
      if (menuDrawer) { e.preventDefault(); setMenuDrawer(null); return; }
      e.preventDefault(); startRun();
      return;
    }
    // the hub shows the live court, so a movement key must step into the run instead of doing nothing
    if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      if (menuDrawer) return;
      e.preventDefault();
      startRun();
      keys.add(e.code);
    }
    return;
  }
  if (uiState === 'end') {
    if (e.code === 'KeyR' || e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); startRun(); }
    return;
  }
  if (uiState === 'pause') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (['Space', 'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyJ', 'KeyZ'].includes(e.code)) queueTap(e.code);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); });
window.addEventListener('blur', () => { keys.clear(); mouseDown = false; touch.attack = false; touch.dash = false; touch.cast = 0; touch.stickX = 0; touch.stickY = 0; });

stage.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  mouse.x = e.clientX; mouse.y = e.clientY;
});
stage.addEventListener('pointerdown', (e) => {
  audio?.init();
  if (uiState !== 'play' || paused) return;
  if (e.pointerType === 'touch') return;
  if (e.button === 0) { mouseDown = true; mouseTapPending = true; mouse.x = e.clientX; mouse.y = e.clientY; }
  else if (e.button === 2) { keys.add('KeyQ'); queueTap('KeyQ'); }
});
window.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch' && e.button === 0) mouseDown = false; if (e.button === 2) keys.delete('KeyQ'); });
window.addEventListener('pointercancel', () => { mouseDown = false; keys.delete('KeyQ'); });

function setupTouch() {
  const coarse = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches;
  if (!coarse) return;
  document.body.classList.add('touch');
  touch.active = true;
  document.querySelectorAll('.dash-hint').forEach((el) => { el.textContent = 'DASH'; });
  document.querySelectorAll('.ab-key').forEach((el) => { el.textContent = ''; });
  $('touch-ui').setAttribute('aria-hidden', 'false');
  const zone = $('stick-zone'), knob = $('stick-knob');
  const setKnob = () => { knob.style.transform = `translate(${touch.stickX * 36}px, ${-touch.stickY * 36}px)`; };
  zone.addEventListener('pointerdown', (e) => { e.preventDefault(); audio?.init(); touch.stickId = e.pointerId; zone.classList.add('active'); zone.setPointerCapture?.(e.pointerId); updateStick(e); });
  const updateStick = (e) => {
    if (touch.stickId !== e.pointerId) return;
    const r = zone.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.42), dy = (e.clientY - (r.top + r.height / 2)) / (r.height * 0.42);
    const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    touch.stickX = dx; touch.stickY = -dy; setKnob();
  };
  zone.addEventListener('pointermove', updateStick);
  const endStick = (e) => { if (touch.stickId === e.pointerId) { touch.stickId = null; touch.stickX = 0; touch.stickY = 0; zone.classList.remove('active'); setKnob(); } };
  zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick);
  document.querySelectorAll('[data-touch]').forEach((btn) => {
    const act = btn.dataset.touch;
    const down = (e) => { e.preventDefault(); audio?.init(); btn.classList.add('down'); btn.setPointerCapture?.(e.pointerId); setTouchAction(act, true); };
    const up = (e) => { e.preventDefault(); btn.classList.remove('down'); setTouchAction(act, false); };
    btn.addEventListener('pointerdown', down); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
  });
}
function setTouchAction(act, on) {
  if (on) queueTap('touch:' + act);
  if (act === 'attack') touch.attack = on; else if (act === 'dash') touch.dash = on; else if (act === 'fire') touch.cast = on ? 1 : 0; else if (act === 'bolt') touch.cast = on ? 2 : 0; else if (act === 'frost') touch.cast = on ? 3 : 0;
}

function nearestEnemyDir() {
  const p = snap.player; let bestD = 1e9, dx = 0, dz = 0;
  for (let i = 0; i < 16; i++) { const e = snap.enemies[i]; if (e.state !== 2) continue; const ex = e.x - p.x, ez = e.z - p.z, d = ex * ex + ez * ez; if (d < bestD) { bestD = d; dx = ex; dz = ez; } }
  const l = Math.hypot(dx, dz); if (l < 0.01) return [p.faceX, p.faceZ];
  return [dx / l, dz / l];
}
function mouseAimDir() {
  const r = stage.getBoundingClientRect();
  const nx = ((mouse.x - r.left) / r.width) * 2 - 1, ny = -(((mouse.y - r.top) / r.height) * 2 - 1);
  raycaster.setFromCamera({ x: nx, y: ny }, arena.camera);
  if (raycaster.ray.intersectPlane(groundPlane, aimHit)) {
    const dx = aimHit.x - snap.player.x, dz = aimHit.z - snap.player.z, l = Math.hypot(dx, dz);
    if (l > 0.05) return [dx / l, dz / l];
  }
  return [snap.player.faceX, snap.player.faceZ];
}
function cameraBasis() { const s = Math.sin(CAM_YAW), c = Math.cos(CAM_YAW); return { rx: c, rz: -s, ux: -s, uz: -c }; }
function readInput() {
  const b = cameraBasis();
  let sx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  let sy = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  if (touch.active) { sx += touch.stickX; sy += touch.stickY; }
  let mx = sx * b.rx + sy * b.ux, mz = sx * b.rz + sy * b.uz;
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  let bits = 0;
  const atkTap = mouseTapPending || consumeTap('KeyJ') || consumeTap('KeyZ') || consumeTap('touch:attack'); mouseTapPending = false;
  if (mouseDown || keys.has('KeyJ') || keys.has('KeyZ') || touch.attack || atkTap) bits |= IN_ATTACK;
  if (keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.dash || consumeTap('Space') || consumeTap('ShiftLeft') || consumeTap('ShiftRight') || consumeTap('touch:dash')) bits |= IN_DASH;
  if (keys.has('KeyQ') || touch.cast === 1 || consumeTap('KeyQ') || consumeTap('touch:fire')) bits |= IN_FIRE;
  if (keys.has('KeyE') || touch.cast === 2 || consumeTap('KeyE') || consumeTap('touch:bolt')) bits |= IN_BOLT;
  if (keys.has('KeyR') || touch.cast === 3 || consumeTap('KeyR') || consumeTap('touch:frost')) bits |= IN_FROST;
  if (keys.has('KeyF') || consumeTap('KeyF')) bits |= IN_VOW;
  const aim = touch.active ? nearestEnemyDir() : mouseAimDir();
  return { bits, mx, mz, ax: aim[0], az: aim[1] };
}

// ---------------------------------------------------------------- simulation stepping
let swingPrevAct = 0, swingPrevT = 0, swingPrevCombo = -1;
let ascPrev = [0, 0, 0, 0];
function onSwingContact(combo, p) {
  fx.heroSlash(p.x, p.z, p.swingX, p.swingZ, combo, clamp(snap.aspect | 0, 0, 2));
  const heavy = combo === 2;
  if (!reducedMotion) feedback.dashKick = Math.max(feedback.dashKick, heavy ? 0.92 : 0.28);
  addShake(heavy ? 0.5 : 0.1);
  if (heavy) { flashGrade(1, 0.7, 0.42, 0.035); audio?.play('cleaveSlam'); }
}
function trackSwingContact(s) {
  const p = s.player;
  if (p.act === 1 && swingPrevAct === 1 && swingPrevCombo === p.combo) {
    const ct = SWING_CONTACT[clamp(p.combo, 0, 2)];
    if (swingPrevT < ct && p.actT >= ct) onSwingContact(p.combo, p);
  }
  swingPrevAct = p.act; swingPrevT = p.actT; swingPrevCombo = p.combo;
}
function coreStep(dt, inp) {
  const e = core.e;
  e.tick(core.statePtr, STATE_FLOATS, inp.bits, inp.mx, inp.mz, inp.ax, inp.az, dt, core.outPtr, OUT_FLOATS);
  const s = parseSnapshot();
  for (let i = 0; i < 16; i++) {
    const st = s.enemies[i].state;
    if (st === 2 && prevEnemyState[i] === 1) { fx.spawnBurst(s.enemies[i].x, s.enemies[i].z, s.enemies[i].kind, i); audio?.play('spawn'); }
    prevEnemyState[i] = st;
  }
  handleEvents(s);
  trackSwingContact(s);
  syncFlow();
  return s;
}
function decayFeedback(dt) {
  feedback.shake *= Math.exp(-6.5 * dt); if (feedback.shake < 0.004) feedback.shake = 0;
  feedback.flash *= Math.exp(-9.5 * dt); feedback.hurt *= Math.exp(-4.2 * dt);
  feedback.dashKick *= Math.exp(-7.0 * dt);
  if (hitstop > 0) hitstop = Math.max(0, hitstop - dt);
  if (slowmoTimer > 0) slowmoTimer = Math.max(0, slowmoTimer - dt);
}
function updateFloaters(dt) {
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.life -= dt; if (f.life <= 0) { floaters.splice(i, 1); continue; }
    f.y += f.vy * dt; f.x += f.vx * dt; f.vy *= Math.exp(-1.8 * dt);
  }
}
function addFloater(x, y, z, text, color, opt = {}) {
  const key = opt.key || null;
  const react = !!opt.react;
  const numeric = /^[+\-]?[0-9]+$/.test(text);
  if (key && !opt.noMerge && !react && numeric) {
    // merge rapid hits on the same target into one readable number
    for (let i = floaters.length - 1; i >= Math.max(0, floaters.length - 10); i--) {
      const f = floaters[i];
      if (f.key === key && !f.react && f.color === color && (f.max - f.life) < 0.36 && /^[+\-]?[0-9]+$/.test(f.text)) {
        const merged = (parseFloat(f.text) || 0) + (parseFloat(text) || 0);
        f.text = (f.text.startsWith('+') || text.startsWith('+')) && merged >= 0 ? '+' + Math.round(merged) : String(Math.round(merged));
        f.max = Math.max(f.max, opt.life ?? 0.85); f.life = Math.max(f.life, f.max * 0.92);
        f.size = Math.max(f.size, opt.size ?? 20); f.pop = 0.2; f.y = Math.max(f.y, y);
        return;
      }
    }
  }
  // merge repeated reaction callouts on the same target ("OVERLOAD +14" -> "OVERLOAD +28")
  if (key && react) {
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      if (f.key !== key || !f.react || (f.max - f.life) >= 0.42) continue;
      const m = /^(.*?)([+\-]?[0-9]+)$/.exec(f.text), n = /^(.*?)([+\-]?[0-9]+)$/.exec(text);
      if (!m || !n || m[1] !== n[1]) continue;
      const merged = (parseFloat(m[2]) || 0) + (parseFloat(n[2]) || 0);
      f.text = m[1] + (merged >= 0 && (m[2].startsWith('+') || n[2].startsWith('+')) ? '+' + Math.round(merged) : String(Math.round(merged)));
      f.max = Math.max(f.max, opt.life ?? 1.25); f.life = Math.max(f.life, f.max * 0.95);
      f.pop = 0.22; f.y = Math.max(f.y, y);
      return;
    }
  }
  // keep the screen readable: retire the oldest plain number before piling on
  if (!react) {
    const cap = touch.active ? 9 : 12;
    let count = 0;
    for (const f of floaters) if (!f.react && f.life > 0 && /^[+\-]?[0-9]+$/.test(f.text)) count++;
    if (count >= cap) {
      for (let i = 0; i < floaters.length; i++) {
        const f = floaters[i];
        if (!f.react && f.life > 0 && !String(f.text).startsWith('-') && /^[+\-]?[0-9]+$/.test(f.text)) { floaters.splice(i, 1); break; }
      }
    }
  }
  let lane = 0;
  if (key) { let n = 0; for (const f of floaters) if (f.key === key && f.life > 0) n++; lane = n % 5; }
  if (floaters.length > 44) floaters.splice(0, 4);
  floaters.push({ key, react, x: x + (opt.jitter ?? 0.18) * (Math.random() - 0.5), y: y + lane * (opt.laneGap ?? 0.6), z: z + (opt.jitter ?? 0.18) * (Math.random() - 0.5), vx: opt.vx ?? (Math.random() - 0.5) * 0.5, vy: opt.vy ?? 2.3, life: opt.life ?? 0.85, max: opt.life ?? 0.85, text, color, size: opt.size ?? 20, weight: opt.weight ?? 700, pop: 0.24, sx: opt.sx || 0, sy: opt.sy || 0 });
}
const enemyHeight = (kind) => kind === 5 ? 6.1 : kind === 7 ? 6.2 : kind === 6 ? 5.5 : kind === 2 ? 3.1 : kind === 3 ? 2.5 : kind === 4 ? 1.8 : kind === 1 ? 2.7 : 2.1;
const enemyName = (kind) => ENEMY_NAMES[kind] || BOSS_NAMES[kind] || 'Vowless';

function comboPop() { const e = $('combo'); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
function flashGrade(r, g, b, amount) { feedback.flash = Math.max(feedback.flash, amount); feedback.flashR = r; feedback.flashG = g; feedback.flashB = b; }
function addShake(v) { feedback.shake = Math.min(1.6, Math.max(feedback.shake, reducedMotion ? v * 0.3 : v)); }

const STYLE_COLORS = ['#fff2dc', '#fff2dc', '#ffd27a', '#ffb05e', '#ffb05e', '#b9f1ff', '#d3dcff', '#ff9b5c', '#d3dcff', '#ffe3b0', '#fff1cf'];
const REACT_NAMES = { 1: 'MELT', 2: 'OVERLOAD', 3: 'SUPERCONDUCT' };
const REACT_COLORS = { 1: '#ffd27a', 2: '#d3c2ff', 3: '#a8ecff' };
function handleEvents(s) {
  for (const ev of s.events) {
    switch (ev.type) {
      case 1: { // EV_HIT
        const style = Math.round(ev.b), idx = Math.round(ev.c), e = s.enemies[clamp(idx, 0, 15)];
        const heavy = style === 2 || style === 3 || style === 10;
        const h = enemyHeight(e.kind) + 0.45;
        // floaters sit beyond the target, away from the hero, so text never hides the blade or the body
        const hdx = ev.x - s.player.x, hdz = ev.z - s.player.z, hl = Math.hypot(hdx, hdz) || 1;
        const off = style === 7 ? 0.55 : e.kind >= 5 ? 1.15 : 0.88;
        addFloater(ev.x + (hdx / hl) * off, h, ev.z + (hdz / hl) * off, String(Math.round(ev.a)), STYLE_COLORS[clamp(style, 0, 10)], { key: (style === 7 ? 'burn' : 'hit') + idx, size: heavy ? 27 : style === 7 ? 16 : style === 4 ? 18 : style === 9 ? 22 : 21, weight: heavy ? 800 : 700, life: style === 7 ? 0.62 : 0.85, vy: style === 7 ? 1.7 : 2.3, jitter: 0.22 });
        comboPop();
        if (style <= 2) {
          fx.slashHit(ev.x, ev.z, ev.nx, ev.nz, style, heavy);
          audio?.play(heavy ? 'heavyhit' : 'hit');
          addShake(heavy ? 0.82 : 0.34);
          if (!reducedMotion) feedback.dashKick = Math.max(feedback.dashKick, heavy ? 0.44 : 0.16);
          if (heavy) {
            flashGrade(1, 0.66, 0.34, 0.12);
            // short slow-motion accent on cleave contact; the sim already froze for the hit-stop
            if (slowmoTimer < 0.12) { slowmoTimer = 0.12; slowmoScale = 0.4; }
          } else flashGrade(1, 0.82, 0.58, 0.035);
        }
        else if (style === 3 || style === 4) { fx.slashHit(ev.x, ev.z, ev.nx, ev.nz, 1, false); addShake(0.2); }
        else if (style === 5) { addShake(0.16); }
        else if (style === 7) { if (Math.random() < 0.6) fx.slashHit(ev.x, ev.z, ev.nx, ev.nz, 0, false); audio?.play('burn'); }
        else if (style === 9) { fx.slashHit(ev.x, ev.z, ev.nx, ev.nz, 1, false); addShake(0.24); }
        else if (style === 10) { fx.slashHit(ev.x, ev.z, ev.nx, ev.nz, 2, true); addShake(0.3); }
        break;
      }
      case 2: { // EV_DEATH
        const kind = Math.round(ev.a), boss = kind >= 5, h = enemyHeight(kind) + (boss ? 1.6 : 1.75);
        fx.enemyDeath(ev.x, ev.z, kind);
        audio?.play(boss ? 'bossDie' : 'die');
        addFloater(ev.x, h, ev.z, `+${Math.round(ev.b)}`, '#ffd77a', { key: 'score', noMerge: true, size: boss ? 34 : kind === 2 ? 25 : 19, life: boss ? 1.4 : 1.0, vy: 2.1, weight: 700, jitter: 0.05, laneGap: 0.62 });
        addShake(boss ? 0.95 : kind === 2 ? 0.65 : 0.28);
        if (boss) { slowmoTimer = Math.max(slowmoTimer, 0.55); slowmoScale = 0.38; flashGrade(1, 0.85, 0.6, 0.18); }
        break;
      }
      case 3: { // EV_HURT
        feedback.hurt = 0.55; addShake(0.82); flashGrade(1, 0.22, 0.16, 0.04);
        fx.hurt(ev.x, ev.z); audio?.play('hurt');
        // player damage is pinned to the hero's left shoulder in screen space, clear of enemy numbers
        addFloater(s.player.x, 2.15, s.player.z, `-${Math.round(ev.a)}`, '#ff6b5f', { key: 'player', noMerge: true, size: 28, weight: 800, life: 0.95, vy: 1.5, jitter: 0.03, laneGap: 0.5, sx: touch.active ? -52 : -96, sy: 0 });
        break;
      }
      case 4: { // EV_FIRE_HIT
        const direct = ev.c > 0.5;
        fx.fireImpact(ev.x, ev.z, ev.nx, ev.nz, direct); audio?.play('fireHit');
        flashGrade(1.0, 0.42, 0.14, direct ? 0.17 : 0.11); addShake(direct ? 0.6 : 0.38);
        break;
      }
      case 5: { // EV_FROST_HIT
        const direct = ev.c > 0.5;
        fx.frostImpact(ev.x, ev.z, ev.nx, ev.nz, direct); audio?.play('frostHit');
        flashGrade(0.45, 0.72, 1.0, 0.14); addShake(0.3);
        break;
      }
      case 6: { // EV_BOLT_NODE
        const hop = Math.round(ev.b);
        fx.boltAnchor(ev.x, ev.z, hop, ev.a); audio?.play('boltHop', { hop }); addShake(0.22 + hop * 0.035); flashGrade(0.5, 0.62, 1.0, 0.08);
        break;
      }
      case 7: { // EV_BOLT_RESTRIKE
        fx.boltRestrike(ev.x, ev.z); audio?.play('boltRestrike'); addShake(0.22); flashGrade(0.55, 0.65, 1.0, 0.07);
        break;
      }
      case 8: { // EV_WAVE_START (a=act, b=chamber, c=boss)
        const act = clamp(Math.round(ev.a), 1, 3), chamber = clamp(Math.round(ev.b), 1, 3), boss = ev.c > 0.5;
        arena.setTheme(act - 1);
        if (boss) showBanner(`ACT ${WAVE_ROMAN[act - 1]} · FINAL CHAMBER`, BOSS_NAMES[bossKindForAct(act)], false);
        else showBanner(`ACT ${WAVE_ROMAN[act - 1]} · CHAMBER ${chamber} / 3`, ACT_TITLES[act - 1], false);
        audio?.play(boss ? 'bossPhase' : 'wave');
        break;
      }
      case 9: { // EV_WAVE_CLEAR (a=act, b=chamber, c=boss)
        const act = clamp(Math.round(ev.a), 1, 3), chamber = clamp(Math.round(ev.b), 1, 3), boss = ev.c > 0.5;
        showBanner(`ACT ${WAVE_ROMAN[act - 1]} · CHAMBER ${chamber} / 3`, boss ? 'BOSS SLAIN' : 'CHAMBER CLEARED', true);
        audio?.play('clear');
        fx.heal(s.player.x, s.player.z, boss ? 14 : 8);
        addFloater(s.player.x + 0.7, 3.1, s.player.z - 0.2, boss ? '+18%' : '+10', '#a6f4b4', { key: 'heal', noMerge: true, size: 21, life: 0.95, vy: 1.6, jitter: 0.03, laneGap: 0.55 });
        break;
      }
      case 10: { // EV_PICKUP (c = kind: 0 ember heal, 1 ash pyre, 2 shard fury)
        const kind = Math.round(ev.c || 0);
        fx.pickup(ev.x, ev.z, kind);
        if (kind === 1) {
          audio?.play('pickupAsh');
          addFloater(ev.x, 1.35, ev.z, `+${Math.round(ev.a)} PYRE`, '#ffb060', { key: 'pick', noMerge: true, size: 19, weight: 700, life: 0.95, vy: 1.7, jitter: 0.03 });
        } else if (kind === 2) {
          audio?.play('pickupShard');
          addFloater(ev.x, 1.4, ev.z, 'FURY +15%', '#cdb6ff', { key: 'pick', noMerge: true, size: 20, weight: 800, life: 1.15, vy: 1.7, jitter: 0.03 });
        } else {
          audio?.play('pickup');
          addFloater(ev.x, 1.15, ev.z, `+${Math.round(ev.a)}`, '#a6f4b4', { size: 18, life: 0.8, vy: 1.6 });
        }
        break;
      }
      case 12: { // EV_DASH
        audio?.play('dash'); fx.dashBurst(ev.x, ev.z); feedback.dashKick = 1.0; addShake(0.12);
        break;
      }
      case 13: { // EV_SWING
        const c = Math.round(ev.a); audio?.play(c === 2 ? 'cleave' : c === 1 ? 'slash2' : 'slash1');
        break;
      }
      case 14: { // EV_CAST
        const kind = Math.round(ev.a);
        fx.castFlash(kind, ev.x, ev.z, ev.nx, ev.nz); playerRig.onCast(kind);
        audio?.play(kind === 1 ? 'fireCast' : kind === 2 ? 'boltCast' : 'frostCast');
        break;
      }
      case 15: { // EV_ESTRIKE (a=enemy kind, b=hit, c=enemy idx)
        const kind = Math.round(ev.a), hit = ev.b > 0.5;
        if (kind === 0) { audio?.play('strike'); if (hit) fx.enemyStrike(ev.x, ev.z, 0, true); }
        else if (kind === 1) { audio?.play('orbCast'); }
        else if (kind === 2) { fx.enemyStrike(ev.x, ev.z, 2, hit); audio?.play('slam'); addShake(hit ? 0.95 : 0.55); flashGrade(1.0, 0.35, 0.16, hit ? 0.16 : 0.07); }
        else if (kind === 3) { fx.enemyStrike(ev.x, ev.z, 3, hit); audio?.play('strike'); if (hit) addShake(0.4); }
        else if (kind === 4) { fx.enemyStrike(ev.x, ev.z, 4, hit); audio?.play('dash'); audio?.play('strike'); if (hit) addShake(0.35); }
        else if (kind === 6) { audio?.play('orbCast'); fx.enemyStrike(ev.x, ev.z, 6, hit); addShake(0.3); flashGrade(0.6, 0.45, 1.0, 0.08); }
        else if (kind === 5) { fx.enemyStrike(ev.x, ev.z, 5, hit); audio?.play('slam'); addShake(hit ? 0.95 : 0.6); flashGrade(0.4, 0.85, 0.95, hit ? 0.15 : 0.08); }
        else if (kind === 7) { fx.enemyStrike(ev.x, ev.z, 7, hit); audio?.play('slam'); addShake(hit ? 1.0 : 0.65); flashGrade(1.0, 0.42, 0.14, hit ? 0.18 : 0.09); }
        break;
      }
      case 16: { // EV_EWINDUP (a=kind, b=idx, c=attack)
        const kind = Math.round(ev.a);
        if (kind >= 5) audio?.play('bossWindup'); else if (kind === 2) audio?.play('windupBig'); else audio?.play('windup');
        break;
      }
      case 17: { // EV_PLAYER_DIED
        slowmoTimer = 1.8; slowmoScale = 0.26; addShake(1.2); audio?.play('defeat'); runOver = true;
        break;
      }
      case 18: { // EV_VICTORY (legacy, host shows victory through the finale story)
        slowmoTimer = 1.7; slowmoScale = 0.3; audio?.play('victory'); flashGrade(1.0, 0.78, 0.42, 0.3); runOver = true;
        break;
      }
      case 19: { // EV_SPAWN
        const kind = Math.round(ev.a);
        if (kind >= 5) { audio?.play('bossPhase'); addShake(0.45); }
        break;
      }
      case 20: { fx.orbBreak(ev.x, ev.z); audio?.play('orbBreak'); break; }
      case 21: { // EV_REACT (a=type, b=bonus)
        const type = Math.round(ev.a), name = REACT_NAMES[type] || 'REACTION';
        fx.reaction(type, ev.x, ev.z, ev.nx, ev.nz, ev.b);
        audio?.play(type === 1 ? 'reactMelt' : type === 2 ? 'reactOverload' : 'reactSuperconduct');
        for (let i = floaters.length - 1; i >= 0; i--) {
          const f = floaters[i];
          if (f.react) continue;
          if ((f.max - f.life) < 0.9 && Math.hypot(f.x - ev.x, f.z - ev.z) < 3.4 && !String(f.text).startsWith('-')) floaters.splice(i, 1);
        }
        addFloater(ev.x, enemyHeight(s.enemies[clamp(Math.round(ev.c), 0, 15)].kind) + 2.05, ev.z, `${name} +${Math.round(ev.b)}`, REACT_COLORS[type] || '#ffe2a8', { key: 'react' + Math.round(ev.c), react: true, size: 29, weight: 800, life: 1.25, vy: 1.8, jitter: 0.08, laneGap: 0.85 });
        if (type === 1) { flashGrade(1.0, 0.72, 0.36, 0.2); addShake(0.42); }
        else if (type === 2) { flashGrade(0.78, 0.6, 1.0, 0.24); addShake(0.6); }
        else { flashGrade(0.45, 0.82, 1.0, 0.22); addShake(0.48); }
        break;
      }
      case 22: { // EV_BLOCK (c > 0.5 = a Vowbrand Warded elite's ward, else a Vowguard shield)
        const ward = ev.c > 0.5;
        fx.block(ev.x, ev.z, ev.nx, ev.nz); audio?.play('block');
        addFloater(ev.x, enemyHeight(ward ? 2 : 3) + 0.25, ev.z, ward ? 'WARDED' : 'BLOCKED', ward ? '#ffe3ae' : '#ffd9a0', { key: 'block', noMerge: true, size: 18, weight: 800, life: 0.7, vy: 1.7, jitter: 0.1 });
        addShake(0.18);
        break;
      }
      case 31: { // EV_SHOCKRING (a = radius, b = palette: 0 ember, 1 frost, 2 bolt, 3 gold)
        const pal = Math.round(ev.b || 0);
        const warm = pal === 0 ? 1 : pal === 1 ? 0 : pal === 2 ? 0.2 : 0.75;
        fx.decals.add(2, ev.x, ev.z, ev.a, 0.36, 0, warm);
        if (pal === 1) fx.decals.add(1, ev.x, ev.z, ev.a * 0.82, 1.5, Math.random() * 10, 0);
        if (pal === 0) fx.decals.add(0, ev.x, ev.z, ev.a * 0.9, 1.6, Math.random() * 10, 1);
        fx.lights.flash(pal === 1 ? 'frost' : pal === 2 ? 'bolt' : pal === 3 ? 'gold' : 'fire', ev.x, 1.1, ev.z, 26, 0.3);
        if (pal !== 1) addShake(0.16);
        break;
      }
      case 30: { // EV_BRAND (a: 1 Kindled, 2 Frostbound, 3 Warded — elite death effects)
        const br = Math.round(ev.a);
        if (br === 1) {
          audio?.play('burn'); fx.decals.add(0, ev.x, ev.z, 2.3, 3.6, Math.random() * 10, 1);
          addFloater(ev.x, enemyHeight(3) + 0.85, ev.z, 'KINDLED BURSTS', '#ffb060', { key: 'brand', noMerge: true, size: 16, weight: 800, life: 0.8, vy: 1.4, jitter: 0.04 });
        } else if (br === 2) {
          fx.frostImpact(ev.x, ev.z, 0, 1, false); audio?.play('frostHit'); addShake(0.24); flashGrade(0.45, 0.72, 1.0, 0.08);
          addFloater(ev.x, enemyHeight(3) + 0.85, ev.z, 'SHATTER', '#bdefff', { key: 'brand', noMerge: true, size: 18, weight: 800, life: 0.85, vy: 1.5, jitter: 0.04 });
        } else if (br === 3) {
          flashGrade(1, 0.82, 0.45, 0.05); addShake(0.2);
          addFloater(ev.x, enemyHeight(3) + 0.85, ev.z, 'WARD SHATTERED', '#ffe3ae', { key: 'brand', noMerge: true, size: 17, weight: 800, life: 0.9, vy: 1.5, jitter: 0.04 });
        }
        break;
      }
      case 23: { // EV_VOWBREAK
        fx.vowbreak(ev.x, ev.z, ev.a || 5.6); audio?.play('vowbreak');
        addShake(0.9); flashGrade(1.0, 0.66, 0.3, 0.34); slowmoTimer = Math.max(slowmoTimer, 0.28); slowmoScale = 0.45;
        feedback.dashKick = Math.max(feedback.dashKick, 1.2);
        break;
      }
      case 24: { // EV_BOSS_PHASE (b = phase reached: 1 = Phase II, 2 = final stand)
        const kind = Math.round(ev.a), beat = Math.round(ev.b || 1);
        fx.bossPhase(ev.x, ev.z, kind); audio?.play(beat >= 2 ? 'bossWindup' : 'bossPhase'); addShake(beat >= 2 ? 0.95 : 0.8);
        flashGrade(kind === 5 ? 0.45 : kind === 6 ? 0.7 : 1.0, kind === 5 ? 0.85 : 0.55, 1.0, beat >= 2 ? 0.34 : 0.28);
        showBanner(BOSS_NAMES[kind] || 'THE VOW BREAKS', beat >= 2 ? 'FINAL STAND' : 'PHASE II', false);
        break;
      }
      case 25: { break; } // EV_BOON_PICK handled by the draft UI
      case 26: { break; } // EV_STORY handled by syncFlow
      case 27: { break; } // EV_DRAFT handled by syncFlow
      case 28: { // EV_BLINK
        fx.blink(ev.x, ev.z, ev.nx, ev.nz, Math.round(ev.a)); audio?.play('blink'); addShake(0.22);
        break;
      }
      case 29: { break; } // EV_BOSS_DOWN covered by EV_DEATH
      default: break;
    }
  }
}
function bossKindForAct(act) { return act <= 1 ? 5 : act === 2 ? 6 : 7; }
function showBanner(kicker, title, clear) {
  const e = $('banner'); $('banner-kicker').textContent = kicker; $('banner-title').textContent = title;
  e.classList.toggle('clear', !!clear); e.classList.remove('show'); void e.offsetWidth; e.classList.add('show');
  document.body.classList.add('banner-up');
  clearTimeout(bannerTimeout); bannerTimeout = setTimeout(() => {
    e.classList.remove('show');
    // keep the redundant act pill hidden until the banner's fade-out finishes
    setTimeout(() => { if (!e.classList.contains('show')) document.body.classList.remove('banner-up'); }, 520);
  }, clear ? 2100 : 2600);
}

// ---------------------------------------------------------------- HUD
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; const el = $(id); if (el) el.textContent = v; } }
function fmtTime(t) { const s = Math.max(0, Math.floor(t)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
const abilityEls = {};
const abilityWasCooling = {};
let abVowEl = null;
function resetAbilityFlashes() { for (const k of Object.keys(abilityEls)) { abilityEls[k].classList.remove('cooling', 'ready-flash'); abilityWasCooling[k] = false; } if (abVowEl) abVowEl.classList.remove('ready'); }
let boonStripSig = '';
function renderBoonsStrip() {
  const ids = snap.boons; const sig = ids.join(',');
  if (sig === boonStripSig) return; boonStripSig = sig;
  const wrap = $('boons'); if (!wrap) return; wrap.innerHTML = '';
  for (const id of ids) {
    const b = boonInfo(id), p = PATRONS[b.patron] || PATRONS.blade;
    const chip = el('span', 'boon-chip' + (b.patron === 'duo' ? ' duo' : ''), p.glyph);
    chip.style.setProperty('--chip', p.color); chip.title = `${b.name} — ${b.desc}`;
    wrap.appendChild(chip);
  }
}
function updateBossBar() {
  const bar = $('boss-bar'); if (!bar) return;
  const show = snap.bossKind >= 5 && (uiState === 'play' || uiState === 'pause');
  bar.classList.toggle('is-hidden', !show);
  if (!show) return;
  setText('boss-name', BOSS_NAMES[snap.bossKind] || 'BOSS');
  setText('boss-phase', snap.bossPhase > 1.5 ? 'FINAL STAND' : snap.bossPhase > 0.5 ? 'PHASE II' : 'PHASE I');
  const k = clamp(snap.bossHp / Math.max(1, snap.bossMax), 0, 1) * 100;
  $('boss-fill').style.width = `${k}%`; $('boss-lag').style.width = `${k}%`;
  bar.classList.toggle('phase2', snap.bossPhase > 0.5);
}
function updateHud(force = false) {
  const s = snap;
  if (force) { for (const k of Object.keys(hudCache)) delete hudCache[k]; boonStripSig = '?'; }
  setText('wave-label', `ACT ${WAVE_ROMAN[clamp(s.act, 1, 3) - 1]} · CHAMBER ${clamp(s.chamber, 1, 3)} / 3`);
  const pips = $('wave-pips').children; for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < s.chamber);
  setText('score', Math.round(s.score).toLocaleString('en-US'));
  setText('kills', String(s.kills)); setText('time', fmtTime(s.time)); setText('cinders', String(Math.floor(s.cinders)));
  const hpK = clamp(s.hp / Math.max(1, s.maxHp), 0, 1);
  $('hp-fill').style.width = `${hpK * 100}%`; $('hp-lag').style.width = `${hpK * 100}%`;
  setText('hp-text', `${Math.ceil(Math.max(0, s.hp))} / ${Math.round(s.maxHp)}`);
  $('hp-fill').parentElement.classList.toggle('low', hpK <= 0.3);
  // dash pips (2 or 3 with Second Wind)
  const dashMax = Math.max(2, s.dashMax || 2);
  const dp = $('dash-pips').children;
  const dashFull = 0.7 * (1 - 0.08 * (meta.upgrades.dash | 0));
  for (let i = 0; i < dp.length; i++) {
    const hidden = i >= dashMax; dp[i].classList.toggle('is-hidden', hidden);
    if (hidden) continue;
    const on = i < s.dashCharges; dp[i].classList.toggle('on', on);
    dp[i].classList.toggle('part', !on && i === s.dashCharges && s.dashCharges < dashMax);
    dp[i].style.setProperty('--fill', `${clamp(1 - s.dashRech / dashFull, 0, 1) * 100}%`);
  }
  // pyre meter + Vowbreak slot
  const pyre = clamp(s.pyre, 0, 100), ready = pyre >= 99.5;
  $('pyre-fill').style.width = `${pyre}%`;
  const prow = $('pyre-fill').closest('.pyre-row'); if (prow) prow.classList.toggle('ready', ready);
  setText('pyre-hint', touch.active ? (ready ? 'READY' : '') : (ready ? 'F · READY' : 'F'));
  if (abVowEl) { abVowEl.style.setProperty('--pyre', `${pyre}%`); abVowEl.classList.toggle('ready', ready); }
  // combo
  const comboEl = $('combo'); const showCombo = s.combo >= 2 && s.comboT > 0 && (uiState === 'play' || uiState === 'pause');
  comboEl.classList.toggle('show', showCombo);
  if (showCombo) { setText('combo-mult', `×${(1 + Math.min(20, s.combo) * 0.1).toFixed(1)}`); setText('combo-count', `${s.combo} HIT${s.combo === 1 ? '' : 'S'}`); $('combo-fill').style.transform = `scaleX(${clamp(s.comboT / 3, 0, 1)})`; }
  // ability cooldowns
  const p = s.player;
  const cds = { fire: p.cdFire, bolt: p.cdBolt, frost: p.cdFrost, dash: s.dashCharges < dashMax ? s.dashRech : 0 };
  const maxes = { fire: s.cdMax.fire, bolt: s.cdMax.bolt, frost: s.cdMax.frost, dash: dashFull };
  for (const [k, v] of Object.entries(cds)) {
    const e = abilityEls[k]; if (!e) continue; const max = Math.max(0.01, maxes[k]); const cooling = v > 0.02;
    e.classList.toggle('cooling', cooling);
    e.style.setProperty('--cd', String(clamp(v / max, 0, 1)));
    const mask = e.querySelector('.ab-cd'); if (mask) mask.style.transform = `scaleY(${clamp(v / max, 0, 1)})`;
    const txt = e.querySelector('.ab-cdtext'); if (txt) txt.textContent = cooling ? v.toFixed(1) : '';
    if (abilityWasCooling[k] && !cooling) { e.classList.remove('ready-flash'); void e.offsetWidth; e.classList.add('ready-flash'); if (k === 'dash') audio?.play('dashReady'); }
    abilityWasCooling[k] = cooling;
  }
  renderBoonsStrip();
  updateBossBar();
}

// ---------------------------------------------------------------- camera / presentation
const screenV = new THREE.Vector3();
const flashTint = new THREE.Color();
function projectToScreen(x, y, z) {
  screenV.set(x, y, z).project(arena.camera);
  return { x: (screenV.x * 0.5 + 0.5) * window.innerWidth, y: (-screenV.y * 0.5 + 0.5) * window.innerHeight, vis: screenV.z > -1 && screenV.z < 1 };
}

// Ascension: three boons of one patron awaken its gift; announce it the moment it happens.
function updateAscension(s) {
  if (uiState !== 'play' || runOver) { if (uiState === 'menu') ascPrev = [0, 0, 0, 0]; return; }
  const counts = [0, 0, 0, 0];
  for (const id of s.boons) { const b = BOON_BY_ID[id]; if (!b) continue; const pi = PATRON_INDEX[b.patron]; if (pi !== undefined) counts[pi]++; }
  for (let p = 0; p < 4; p++) {
    const on = counts[p] >= 3 ? 1 : 0;
    if (on && !ascPrev[p]) {
      const pk = PATRON_KEYS[p];
      addFloater(s.player.x, 3.0, s.player.z, ASCENSION_NAMES[p], PATRONS[pk].color, { key: 'asc' + p, noMerge: true, size: 27, weight: 800, life: 1.6, vy: 1.0, jitter: 0.02, laneGap: 0.9 });
      addFloater(s.player.x, 2.3, s.player.z, ASCENSION_DESC[p].split(': ')[1] || '', '#e9dcc7', { key: 'asc' + p, noMerge: true, size: 15, weight: 600, life: 1.5, vy: 0.9, jitter: 0.02, laneGap: 0.9 });
      flashGrade(1, 0.86, 0.62, 0.1); addShake(0.3); audio?.play('ascend');
    }
    ascPrev[p] = on;
  }
}

let prevInTide = false;
function updateTideHint(s) {
  if (uiState !== 'play' || runOver || s.act !== 1) { prevInTide = false; return; }
  const inTide = Math.hypot(s.player.x, s.player.z) > 10.8;
  if (inTide && !prevInTide) addFloater(s.player.x, 2.4, s.player.z, 'TIDE · −14%', '#9fe4ee', { key: 'tide', noMerge: true, size: 16, weight: 700, life: 1.5, vy: 0.8, jitter: 0.02, laneGap: 0.9 });
  prevInTide = inTide;
}

function present(dt, dtVisual, render = true) {
  const s = snap;
  envTime += dt;
  const modeName = uiState === 'menu' ? 'menu' : 'play';
  if (uiState === 'menu') arena.setTheme(0); else arena.setTheme(clamp((s.act | 0) - 1, 0, 2));
  playerRig.update(dtVisual, envTime, s, modeName);
  for (let i = 0; i < 16; i++) enemyRigs[i].update(dtVisual, envTime, s.enemies[i], s.player.x, s.player.z);
  telegraphs.update(s, envTime);
  brands.update(envTime, s);
  updateAscension(s);
  updateTideHint(s);
  arena.update(dt, envTime);
  updateFloaters(dt * (hitstop > 0 ? 0.2 : 1));
  const aimX = s.mode === 1 ? s.player.faceX : 0, aimZ = s.mode === 1 ? s.player.faceZ : 0;
  let bossPos = null;
  if (uiState !== 'menu' && s.bossKind >= 5) {
    for (let i = 0; i < 16; i++) { const be = s.enemies[i]; if (be.state === 2 && be.kind === s.bossKind) { bossPos = { x: be.x, z: be.z }; break; } }
  }
  if (uiState === 'menu') arena.updateCamera(dt, 0, 0, 0, 0, 'menu', 0, 0, { reduced: reducedMotion });
  else arena.updateCamera(dt, s.player.x, s.player.z, aimX, aimZ, 'play', feedback.shake, feedback.dashKick, { reduced: reducedMotion, boss: bossPos });
  arena.updateBossPillars(bossPos);
  arena.setBossPresent(bossPos ? s.bossKind : 0);
  // adaptive score: calm below, combat pulse during waves, boss theme + low-health tension on top
  const inFight = uiState === 'play' && !paused && !runOver && snap.hp > 0;
  audio?.setIntensity(inFight ? (bossPos ? 2 : s.alive > 0 ? 1 : 0) : 0, { low: uiState === 'play' && snap.hp / Math.max(1, snap.maxHp) < 0.34 });
  arena.heroLight.position.set(s.player.x + 0.6, 3.4, s.player.z + 1.5);
  arena.heroLight.intensity = uiState === 'menu' ? 4 : 5;
  fx.setPixelHeight(arena.renderer.domElement.height);
  fx.update(dtVisual, envTime, s, uiState === 'menu' ? 'menu' : 'play');
  const low = clamp((0.34 - s.hp / Math.max(1, s.maxHp)) / 0.34, 0, 1) * (uiState === 'menu' ? 0 : 1);
  flashTint.setRGB(feedback.flashR, feedback.flashG, feedback.flashB);
  arena.setGrade({
    flash: reducedMotion ? feedback.flash * 0.45 : feedback.flash, flashColor: flashTint,
    hurt: feedback.hurt, low, aberration: 0.0014 + (s.player.act === 3 ? 0.003 : 0) + (reducedMotion ? 0 : feedback.aberr * 0.003),
    blur: reducedMotion ? 0 : clamp(feedback.dashKick * 0.09 + (s.player.act === 3 ? 0.025 : 0), 0, 0.14), time: envTime,
  });
  if (render) {
    arena.render();
    if (uiState !== 'menu') drawOverlay();
  }
  if (uiState !== 'menu') updateHud();
  checkRunEnd();
}

function checkRunEnd() {
  if (uiState !== 'play' || endShown) return;
  if (snap.mode === 2 || snap.mode === 3) {
    runOver = true;
    const delay = snap.mode === 2 ? 1.55 : 1.2;
    if (snap.endT >= delay) showEnd();
  }
}

function drawOverlay() {
  const w = window.innerWidth, h = window.innerHeight, dpr = overlay._dpr || 1;
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.clearRect(0, 0, w, h);
  if (uiState === 'menu') return;
  const s = snap;
  const t = envTime;
  const TAU2 = Math.PI * 2;
  // act zones: Act I tide ring (slows in the outer band), Act II ice slicks (speed the walk)
  if (uiState === 'play' && (s.act === 1 || s.act === 2)) {
    const zone = (x, z, rad, col, dashOn, alpha, lw = 1.8) => {
      const pr = projectToScreen(x, 0.05, z); if (!pr.vis) return;
      const prx = projectToScreen(x + rad, 0.05, z), prz = projectToScreen(x, 0.05, z + rad);
      const rx = Math.hypot(prx.x - pr.x, prx.y - pr.y), ry = Math.hypot(prz.x - pr.x, prz.y - pr.y);
      if (!(rx > 2 && ry > 2)) return;
      octx.save();
      if (dashOn) {
        // ice slick: glassy cold fill + bright rim so it reads on the blue-grey vault floor
        const g = octx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, rx);
        g.addColorStop(0, `rgba(${col}, ${Math.min(0.46, alpha + 0.1)})`);
        g.addColorStop(0.74, `rgba(${col}, ${alpha * 0.72})`);
        g.addColorStop(1, `rgba(${col}, 0.05)`);
        octx.fillStyle = g; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.fill();
      }
      octx.strokeStyle = `rgba(${col}, ${dashOn ? Math.min(0.95, alpha + 0.42) : alpha})`; octx.lineWidth = dashOn ? 2.4 : lw; if (dashOn) { octx.setLineDash(dashOn); octx.lineDashOffset = -t * 10; }
      octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.stroke();
      octx.restore();
    };
    if (s.act === 1) {
      // Act I tide band (matches TIDE_RADIUS = 10.8 in main.blood): no hard ring around the court;
      // a soft cold wash creeps into the outermost band only as the hero nears or wades into it.
      const heroR = Math.hypot(s.player.x, s.player.z);
      const near = clamp((heroR - 8.9) / 1.9, 0, 1);
      if (near > 0.01) {
        const steps = 26;
        for (let j = 0; j < steps; j++) {
          const u = j / (steps - 1);
          const pul = 1 + 0.12 * Math.sin(t * 1.8 + u * 5.0);
          zone(0, 0, 10.8 + u * 1.5, '120, 220, 228', null, 0.06 * near * pul * (1 - u * 0.8), 3.4);
        }
      }
    } else {
      for (const [zx, zz] of [[-3.6, 3.4], [4.4, 2.2], [-1.2, -5.4]]) zone(zx, zz, 2.2, '176, 238, 255', [7, 6], 0.34);
    }
  }
  // ground hazards: burn patches, hex wells, frost trails (slots 0..3) and foundry vents (slots 4..7)
  for (let k = 0; k < 8; k++) {
    const h = s.hazards[k]; if (!h || h.kind < 0.5) continue;
    const pr = projectToScreen(h.x, 0.06, h.z); if (!pr.vis) continue;
    const prx = projectToScreen(h.x + h.r, 0.06, h.z), prz = projectToScreen(h.x, 0.06, h.z + h.r);
    const rx = Math.max(10, Math.hypot(prx.x - pr.x, prx.y - pr.y)), ry = Math.max(7, Math.hypot(prz.x - pr.x, prz.y - pr.y));
    octx.save();
    if (h.kind === 1) {
      const fade = clamp(h.t / 0.25, 0, 1) * clamp((h.life - h.t) / 0.6, 0, 1);
      const g = octx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, rx);
      g.addColorStop(0, `rgba(255, 128, 44, ${0.2 * fade})`); g.addColorStop(0.62, `rgba(255, 92, 26, ${0.28 * fade})`); g.addColorStop(1, 'rgba(255, 70, 20, 0)');
      octx.fillStyle = g; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.fill();
      octx.strokeStyle = `rgba(255, 156, 70, ${0.78 * fade})`; octx.lineWidth = 2; octx.setLineDash([9, 7]); octx.lineDashOffset = -t * 26;
      octx.beginPath(); octx.ellipse(pr.x, pr.y, rx * 0.94, ry * 0.94, 0, 0, TAU2); octx.stroke();
      octx.setLineDash([]);
      for (let j = 0; j < 7; j++) {
        const a = j * 1.7 + k, rr = 0.3 + 0.55 * ((j * 0.37 + t * 0.11) % 1);
        const px = pr.x + Math.cos(a * 3.1 + t * 0.9) * rx * rr, py = pr.y + Math.sin(a * 2.3 + t * 1.3) * ry * rr - 5 - 4 * Math.sin(t * 5 + j);
        octx.fillStyle = `rgba(255, 196, 102, ${0.6 * fade})`; octx.beginPath(); octx.arc(px, py, 2.1, 0, TAU2); octx.fill();
      }
    } else if (h.kind === 2) {
      const winding = h.t < 0;
      const prog = winding ? clamp(1 + h.t / 0.78, 0, 1) : 1;
      const fade = winding ? clamp(1 + h.t / 0.2, 0.45, 1) : clamp((h.life - h.t) / 0.4, 0, 1) * clamp(h.t / 0.16, 0, 1);
      // ink pool: dark violet well, lit rim and rim-hugging rune ticks (no bright bubble fill)
      const g = octx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, rx);
      g.addColorStop(0, `rgba(18, 7, 38, ${(winding ? 0.34 : 0.46) * fade})`);
      g.addColorStop(0.76, `rgba(32, 13, 66, ${(winding ? 0.4 : 0.52) * fade})`);
      g.addColorStop(1, `rgba(78, 38, 152, ${(winding ? 0.2 : 0.3) * fade})`);
      octx.fillStyle = g; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.fill();
      octx.strokeStyle = `rgba(186, 140, 255, ${(winding ? 0.92 : 0.72 + 0.2 * Math.sin(t * 6 + k)) * fade})`; octx.lineWidth = winding ? 2.2 : 2.4;
      octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.stroke();
      octx.strokeStyle = `rgba(150, 108, 232, ${0.5 * fade})`; octx.lineWidth = 1.3;
      octx.beginPath(); octx.ellipse(pr.x, pr.y, rx * 0.64, ry * 0.64, 0, 0, TAU2); octx.stroke();
      if (winding) {
        // shrinking timing ring: closes in as the well forms
        octx.strokeStyle = `rgba(255, 228, 174, ${0.9 * fade})`; octx.lineWidth = 2.4; octx.setLineDash([10, 6]); octx.lineDashOffset = -t * 30;
        octx.beginPath(); octx.ellipse(pr.x, pr.y, Math.max(1, rx * prog), Math.max(1, ry * prog), 0, 0, TAU2); octx.stroke();
        octx.setLineDash([]);
      }
      octx.strokeStyle = `rgba(206, 170, 255, ${(winding ? 0.7 : 0.8) * fade})`; octx.lineWidth = 1.6;
      const rot = t * (winding ? 1.2 : -0.8) + k;
      for (let j = 0; j < 8; j++) {
        const a = rot + (j / 8) * TAU2;
        octx.beginPath(); octx.moveTo(pr.x + Math.cos(a) * rx * 0.82, pr.y + Math.sin(a) * ry * 0.82); octx.lineTo(pr.x + Math.cos(a) * rx * 0.95, pr.y + Math.sin(a) * ry * 0.95); octx.stroke();
      }
    } else if (h.kind === 3) { // Deep ascension frost trail
      const fade = clamp((h.life - h.t) / 0.5, 0, 1) * clamp(h.t / 0.15, 0, 1);
      const g = octx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, rx);
      g.addColorStop(0, `rgba(120, 200, 255, ${0.16 * fade})`); g.addColorStop(0.7, `rgba(90, 160, 240, ${0.22 * fade})`); g.addColorStop(1, 'rgba(60, 110, 220, 0)');
      octx.fillStyle = g; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.fill();
      octx.strokeStyle = `rgba(176, 232, 255, ${0.82 * fade})`; octx.lineWidth = 2; octx.setLineDash([6, 5]); octx.lineDashOffset = t * 12;
      octx.beginPath(); octx.ellipse(pr.x, pr.y, rx * 0.94, ry * 0.94, 0, 0, TAU2); octx.stroke();
      octx.setLineDash([]);
      octx.strokeStyle = `rgba(214, 244, 255, ${0.55 * fade})`; octx.lineWidth = 1.4;
      for (let j = 0; j < 6; j++) { const a = j * 1.047 + 0.3; octx.beginPath(); octx.moveTo(pr.x + Math.cos(a) * rx * 0.25, pr.y + Math.sin(a) * ry * 0.25); octx.lineTo(pr.x + Math.cos(a) * rx * 0.8, pr.y + Math.sin(a) * ry * 0.8); octx.stroke(); }
    } else if (h.kind === 4) { // Act III foundry vent: t in [0, 4)
      if (h.t < 0.5) {
        const fade = clamp((0.5 - h.t) / 0.5, 0, 1);
        const g = octx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, rx);
        g.addColorStop(0, `rgba(255, 236, 190, ${0.85 * fade})`); g.addColorStop(0.45, `rgba(255, 130, 40, ${0.6 * fade})`); g.addColorStop(1, 'rgba(255, 70, 20, 0)');
        octx.fillStyle = g; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.fill();
        octx.strokeStyle = `rgba(255, 204, 120, ${0.95 * fade})`; octx.lineWidth = 2.4; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.stroke();
      } else if (h.t >= 3.1) {
        const prog = clamp((h.t - 3.1) / 0.9, 0, 1);
        octx.fillStyle = `rgba(255, 110, 36, ${0.1 + 0.16 * prog})`; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.fill();
        octx.strokeStyle = `rgba(255, 150, 60, ${0.5 + 0.3 * prog})`; octx.lineWidth = 2; octx.setLineDash([7, 6]); octx.lineDashOffset = -t * 18;
        octx.beginPath(); octx.ellipse(pr.x, pr.y, rx * 0.94, ry * 0.94, 0, 0, TAU2); octx.stroke();
        octx.setLineDash([]);
        octx.strokeStyle = 'rgba(255, 214, 130, 0.88)'; octx.lineWidth = 3; octx.beginPath(); octx.ellipse(pr.x, pr.y, Math.max(1, rx * prog), Math.max(1, ry * prog), 0, 0, TAU2); octx.stroke();
      }
    }
    octx.restore();
  }
  // Vowbrand rings under branded enemies, plus the shard-fury arc around the hero
  for (let i = 0; i < 16; i++) {
    const e = s.enemies[i]; if ((e.state !== 2 && e.state !== 1) || !(e.brand > 0)) continue;
    const pr = projectToScreen(e.x, 0.06, e.z); if (!pr.vis) continue;
    const prx = projectToScreen(e.x + 0.95, 0.06, e.z);
    const rx = Math.max(12, Math.hypot(prx.x - pr.x, prx.y - pr.y)), ry = rx * 0.56;
    const bc = e.brand === 1 ? '255, 150, 70' : e.brand === 2 ? '150, 226, 255' : '255, 224, 160';
    octx.save();
    octx.globalAlpha = 0.2; octx.fillStyle = `rgb(${bc})`; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.fill();
    octx.globalAlpha = 0.9; octx.strokeStyle = `rgb(${bc})`; octx.lineWidth = 2; octx.setLineDash([6, 5]); octx.lineDashOffset = t * (e.brand === 2 ? -14 : 14);
    octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.stroke();
    octx.restore();
  }
  if (s.furyT > 0 && uiState === 'play') {
    const pr = projectToScreen(s.player.x, 0.06, s.player.z);
    if (pr.vis) {
      const prx = projectToScreen(s.player.x + 0.95, 0.06, s.player.z);
      const rx = Math.max(15, Math.hypot(prx.x - pr.x, prx.y - pr.y)), ry = rx * 0.55;
      const k = clamp(s.furyT / 10, 0, 1);
      octx.save();
      octx.strokeStyle = 'rgba(120, 84, 200, 0.35)'; octx.lineWidth = 3; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, 0, TAU2); octx.stroke();
      octx.strokeStyle = `rgba(206, 182, 255, ${0.75 + 0.2 * Math.sin(t * 8)})`; octx.lineWidth = 3.4; octx.beginPath(); octx.ellipse(pr.x, pr.y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + TAU2 * k); octx.stroke();
      octx.restore();
    }
  }
  // pickups: ember (heal, gold), ash (pyre, ember-orange), shard (fury, violet)
  for (let i = 0; i < 8; i++) {
    const p = s.pickups[i]; if (p.active < 0.5) continue;
    const pr = projectToScreen(p.x, 0.55 + 0.12 * Math.sin(t * 3 + i), p.z); if (!pr.vis) continue;
    const pulse = 0.82 + 0.18 * Math.sin(t * 5 + i * 1.7);
    const kind = p.kind | 0;
    const cols = kind === 1 ? ['rgba(255, 214, 140, 0.95)', 'rgba(255, 128, 44, 0.6)', 'rgba(255, 72, 20, 0)']
      : kind === 2 ? ['rgba(226, 204, 255, 0.95)', 'rgba(150, 104, 255, 0.6)', 'rgba(86, 54, 220, 0)']
      : ['rgba(255, 226, 158, 0.9)', 'rgba(255, 150, 74, 0.55)', 'rgba(255, 100, 40, 0)'];
    const g = octx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, 22 * pulse);
    g.addColorStop(0, cols[0]); g.addColorStop(0.3, cols[1]); g.addColorStop(1, cols[2]);
    octx.fillStyle = g; octx.beginPath(); octx.ellipse(pr.x, pr.y, 22 * pulse, 13 * pulse, 0, 0, TAU2); octx.fill();
    octx.save();
    if (kind === 2) {
      // shard: four-point gem glint
      octx.translate(pr.x, pr.y); octx.rotate(t * 1.4 + i); octx.fillStyle = '#f1e6ff';
      octx.beginPath(); for (let j = 0; j < 8; j++) { const rr = j % 2 ? 1.9 : 5.6; const a = j * Math.PI / 4; octx[j ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); } octx.closePath(); octx.fill();
    } else if (kind === 1) {
      // ash: rising ember diamond
      octx.translate(pr.x, pr.y + 1.5 * Math.sin(t * 6 + i)); octx.rotate(Math.PI / 4); octx.fillStyle = '#fff0d2'; octx.fillRect(-2.6, -2.6, 5.2, 5.2);
    } else {
      octx.fillStyle = '#fff2cf'; octx.beginPath(); octx.arc(pr.x, pr.y, 2.8, 0, TAU2); octx.fill();
    }
    octx.restore();
  }
  // enemy health bars (bosses use the dedicated top-center bar)
  for (let i = 0; i < 16; i++) {
    const e = s.enemies[i]; if (e.state !== 2 || e.kind >= 5) continue;
    const pr = projectToScreen(e.x, enemyHeight(e.kind) + 0.12, e.z); if (!pr.vis) continue;
    const bw = e.kind === 2 ? 88 : e.kind === 3 ? 72 : e.kind === 1 ? 54 : 58, bh = e.kind === 2 || e.kind === 3 ? 7 : 5;
    const k = clamp(e.hp / Math.max(1, e.maxHp), 0, 1);
    octx.fillStyle = 'rgba(6, 4, 9, 0.72)'; octx.fillRect(pr.x - bw / 2 - 1, pr.y - bh - 1, bw + 2, bh + 2);
    octx.strokeStyle = 'rgba(255, 236, 210, 0.24)'; octx.lineWidth = 1; octx.strokeRect(pr.x - bw / 2 - 0.5, pr.y - bh - 0.5, bw + 1, bh + 1);
    const grad = octx.createLinearGradient(pr.x - bw / 2, 0, pr.x + bw / 2, 0);
    if (e.freeze > 0.02) { grad.addColorStop(0, '#4ba8ff'); grad.addColorStop(1, '#d7f6ff'); }
    else if (e.chill > 0.02) { grad.addColorStop(0, '#4e86b8'); grad.addColorStop(1, '#a6e4ff'); }
    else if (e.kind === 1 || e.kind === 6) { grad.addColorStop(0, '#8a3fe0'); grad.addColorStop(1, '#e18aff'); }
    else if (e.kind === 3 || e.kind === 5) { grad.addColorStop(0, '#2a8f9c'); grad.addColorStop(1, '#9ff0e6'); }
    else if (e.kind === 4 || e.kind === 7) { grad.addColorStop(0, '#c2581e'); grad.addColorStop(1, '#ffd27a'); }
    else { grad.addColorStop(0, '#c22a2a'); grad.addColorStop(1, '#ff9954'); }
    octx.fillStyle = grad; octx.fillRect(pr.x - bw / 2, pr.y - bh, bw * k, bh);
    octx.fillStyle = 'rgba(255,255,255,0.28)'; octx.fillRect(pr.x - bw / 2, pr.y - bh, bw * k, 1.5);
    // status glyphs
    let sx = pr.x - bw / 2 + 2;
    octx.font = '700 11px ui-monospace, Menlo, monospace'; octx.textAlign = 'left'; octx.textBaseline = 'middle';
    if (e.burn > 0.02) { octx.fillStyle = '#ffad5c'; octx.fillText('✦', sx, pr.y - bh - 9); sx += 12; }
    if (e.shock > 0.02) { octx.fillStyle = '#c7c2ff'; octx.fillText('ϟ', sx, pr.y - bh - 9); sx += 12; }
    if (e.freeze > 0.02) { octx.fillStyle = '#bdefff'; octx.fillText('❄', sx, pr.y - bh - 9); sx += 12; }
    else if (e.chill > 0.02) { octx.fillStyle = '#9ad8f5'; octx.fillText('❅', sx, pr.y - bh - 9); sx += 12; }
    if (e.brand > 0) {
      // Vowbrand sigil beside the bar: Kindled, Frostbound, Warded
      octx.fillStyle = e.brand === 1 ? '#ffa25a' : e.brand === 2 ? '#a6e4ff' : '#ffe3ae';
      octx.fillText(e.brand === 1 ? '✦' : e.brand === 2 ? '❄' : '◈', sx, pr.y - bh - 9);
    }
  }
  // floating combat text: plain numbers first, reaction callouts on top as bordered pills
  octx.textAlign = 'center'; octx.textBaseline = 'middle';
  const textScale = touch.active ? 0.8 : 1;
  for (let pass = 0; pass < 2; pass++) {
    for (const f of floaters) {
      if ((pass === 1) !== !!f.react) continue;
      const pr = projectToScreen(f.x, f.y, f.z); if (!pr.vis) continue;
      const k = clamp(f.life / f.max, 0, 1);
      const age = f.max - f.life; const pop = clamp(age / f.pop, 0, 1);
      const scale = (0.65 + 0.55 * pop + 0.1 * (1 - k)) * (f.react ? 1.0 : 1) * textScale;
      const alpha = k < 0.25 ? k / 0.25 : 1;
      const px = pr.x + (f.sx || 0), py = pr.y + (f.sy || 0) - (1 - pop) * 5;
      octx.save(); octx.globalAlpha = alpha; octx.translate(px, py); octx.scale(scale, scale);
      octx.font = `${f.weight} ${f.size}px "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`;
      if (f.react) {
        const tw = octx.measureText(f.text).width;
        const pw = tw + 30, ph = f.size + 14, rad = ph / 2;
        octx.beginPath();
        if (octx.roundRect) octx.roundRect(-pw / 2, -ph / 2, pw, ph, rad); else octx.rect(-pw / 2, -ph / 2, pw, ph);
        octx.fillStyle = 'rgba(9, 6, 12, 0.86)'; octx.fill();
        octx.lineWidth = 1.6; octx.strokeStyle = f.color; octx.globalAlpha = alpha * 0.75; octx.stroke();
        octx.globalAlpha = alpha;
        octx.beginPath(); octx.moveTo(-7, ph / 2 - 0.5); octx.lineTo(0, ph / 2 + 8); octx.lineTo(7, ph / 2 - 0.5); octx.closePath();
        octx.fillStyle = 'rgba(9, 6, 12, 0.86)'; octx.fill();
        octx.lineWidth = 3.5; octx.strokeStyle = 'rgba(8, 5, 9, 0.95)'; octx.strokeText(f.text, 0, 0.5);
        octx.fillStyle = f.color; octx.fillText(f.text, 0, 0.5);
      } else {
        octx.lineWidth = 4; octx.strokeStyle = 'rgba(8, 5, 9, 0.9)'; octx.strokeText(f.text, 0, 0);
        octx.fillStyle = f.color; octx.fillText(f.text, 0, 0);
      }
      octx.restore();
    }
  }
  // subtle aiming reticle (mouse only)
  if (!touch.active && uiState === 'play' && !runOver) {
    const x = mouse.x, y = mouse.y;
    octx.save(); octx.translate(x, y); octx.strokeStyle = 'rgba(255, 226, 170, 0.55)'; octx.fillStyle = 'rgba(255, 236, 196, 0.8)'; octx.lineWidth = 1.2;
    octx.beginPath(); octx.arc(0, 0, 9, 0, Math.PI * 2); octx.stroke();
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; octx.beginPath(); octx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12); octx.lineTo(Math.cos(a) * 17, Math.sin(a) * 17); octx.stroke(); }
    octx.beginPath(); octx.arc(0, 0, 1.5, 0, Math.PI * 2); octx.fill(); octx.restore();
  }
  // low-health edge shimmer (cheap screen-space, pairs with shader vignette)
  if (uiState === 'play' && s.hp / Math.max(1, s.maxHp) < 0.3 && s.hp > 0) {
    const k = 0.5 + 0.5 * Math.sin(t * 6.0);
    const g = octx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.66);
    g.addColorStop(0, 'rgba(190, 20, 30, 0)'); g.addColorStop(1, `rgba(190, 20, 30, ${0.16 + k * 0.12})`);
    octx.fillStyle = g; octx.fillRect(0, 0, w, h);
  }
}

function computeBaseDpr(w, h) {
  const native = window.devicePixelRatio || 1;
  const coarse = matchMedia('(pointer: coarse)').matches || document.body.classList.contains('touch');
  const cap = coarse ? 1.25 : 1.5;
  const budget = coarse ? 1_200_000 : 2_400_000;
  return Math.max(0.55, Math.min(native, cap, Math.sqrt(budget / Math.max(1, w * h))));
}
function applyResolution() {
  if (!arena) return;
  const w = Math.max(320, window.innerWidth), h = Math.max(240, window.innerHeight);
  const dpr = Math.max(0.5, perf.baseDpr * perf.scale);
  arena.resize(w, h, dpr);
  const odpr = Math.min(window.devicePixelRatio || 1, 2);
  const ow = Math.round(w * odpr), oh = Math.round(h * odpr);
  if (overlay.width !== ow || overlay.height !== oh) { overlay.width = ow; overlay.height = oh; }
  overlay._dpr = odpr; overlay.style.width = w + 'px'; overlay.style.height = h + 'px';
  fx.setPixelHeight(Math.floor(h * dpr));
}
function resize() {
  if (!arena) return;
  perf.baseDpr = computeBaseDpr(Math.max(320, window.innerWidth), Math.max(240, window.innerHeight));
  applyResolution();
}

// ---------------------------------------------------------------- QA-driven stepping (also used by rAF)
function qaInput(inp = {}) {
  let bits = 0;
  if (inp.attack) bits |= IN_ATTACK; if (inp.dash) bits |= IN_DASH; if (inp.fire) bits |= IN_FIRE; if (inp.bolt) bits |= IN_BOLT; if (inp.frost) bits |= IN_FROST; if (inp.vow) bits |= IN_VOW;
  let ax = inp.ax, az = inp.az;
  if (ax === undefined || az === undefined) {
    if (inp.autoAim !== false) { const a = nearestEnemyDir(); ax = a[0]; az = a[1]; } else { ax = snap.player.faceX; az = snap.player.faceZ; }
  }
  return { bits, mx: inp.mx || 0, mz: inp.mz || 0, ax, az };
}
function qaStep(n, inp = {}) {
  const dt = 1 / 60;
  for (let k = 0; k < n; k++) {
    if (uiState === 'menu') break;
    if (uiState !== 'play' && uiState !== 'end') break;
    if (!runOver && uiState === 'play') {
      const i = qaInput(inp);
      coreStep(dt, i);
      applyCoreFeedback();
      if (uiState !== 'play') break;
    } else if (runOver && uiState === 'play') {
      core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, dt, core.outPtr, OUT_FLOATS);
      parseSnapshot();
    }
    decayFeedback(dt);
    present(dt, dt, false);
  }
  return {
    mode: snap.mode, act: snap.act, chamber: snap.chamber, waveState: snap.waveState, hp: snap.hp, kills: snap.kills, alive: snap.alive, left: snap.spawnLeft,
    score: snap.score, over: runOver, endShown, uiState, pyre: snap.pyre, cinders: snap.cinders, story: snap.story, draft: snap.draft.slice(), boons: snap.boons.slice(),
    enemies: snap.enemies.filter((e) => e.state === 2 || e.state === 1).map((e) => ({ x: e.x, z: e.z, hp: e.hp, maxHp: e.maxHp, kind: e.kind, state: e.state, aiState: e.aiState, aiT: e.aiT, freeze: e.freeze, chill: e.chill, burn: e.burn, shock: e.shock, attack: e.attack, phase: e.phase })),
    p: { x: snap.player.x, z: snap.player.z, hp: snap.hp, cdFire: snap.player.cdFire, cdFrost: snap.player.cdFrost, cdBolt: snap.player.cdBolt, dash: snap.dashCharges },
  };
}
function applyCoreFeedback() {
  if (snap.hitstop > 0) hitstop = Math.max(hitstop, snap.hitstop);
  if (snap.shake > 0) addShake(snap.shake);
  if (snap.flash > 0) flashGrade(1, 0.5, 0.28, snap.flash * 0.18);
}
function renderNow() { arena.render(); drawOverlay(); }

// ---------------------------------------------------------------- real-time loop
function frame(now) {
  requestAnimationFrame(frame);
  if (!ready) return;
  const rawDt = (now - lastNow) / 1000; lastNow = now;
  tickFps(rawDt);
  const dtReal = clamp(rawDt, 0.001, 0.05);
  if (uiState === 'menu') {
    decayFeedback(dtReal); slowmoTimer = 0;
    present(dtReal, dtReal, true);
    return;
  }
  if (uiState === 'pause') { return; }
  if (uiState === 'draft' || uiState === 'story') {
    // keep the arena breathing behind the choice card without advancing the simulation
    decayFeedback(dtReal);
    present(dtReal, dtReal * 0.25, true);
    return;
  }
  let dtVisual = dtReal;
  if (uiState === 'play' && !runOver) {
    if (introGrace > 0) introGrace -= dtReal;
    if (hitstop > 0) {
      dtVisual = dtReal * 0.12;
    } else {
      const scale = slowmoTimer > 0 ? slowmoScale : 1;
      acc += dtReal * scale;
      let steps = 0;
      while (acc >= STEP && steps < 4) {
        const inp = introGrace > 0 ? { bits: 0, mx: 0, mz: 0, ax: snap.player.faceX, az: snap.player.faceZ } : readInput();
        coreStep(STEP, inp);
        acc -= STEP; steps++;
        if (snap.hitstop > 0) { hitstop = Math.max(hitstop, snap.hitstop); acc = 0; break; }
        if (snap.mode !== 1 || uiState !== 'play') break;
      }
      if (acc > STEP * 4) acc = 0;
      const coreShake = snap.shake; if (coreShake > 0 && steps > 0) addShake(coreShake);
      if (snap.flash > 0 && steps > 0) flashGrade(1, 0.5, 0.28, snap.flash * 0.18);
      dtVisual = dtReal * (slowmoTimer > 0 ? Math.max(0.5, slowmoScale * 1.8) : 1);
    }
  } else if (runOver && uiState === 'play') {
    core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, dtReal, core.outPtr, OUT_FLOATS);
    parseSnapshot();
    dtVisual = dtReal * (slowmoTimer > 0 ? slowmoScale * 1.6 : 0.55);
  }
  decayFeedback(dtReal);
  present(dtReal, dtVisual, true);
}

// ---------------------------------------------------------------- UI bindings
function bindUi() {
  setupTouch();
  document.querySelectorAll('.ability[data-act]').forEach((e) => { abilityEls[e.dataset.act] = e; });
  abVowEl = $('ab-vow');
  $('btn-start').addEventListener('click', () => startRun());
  $('btn-sanctum')?.addEventListener('click', () => { audio?.play('ui'); setMenuDrawer(menuDrawer === 'sanctum' ? null : 'sanctum'); });
  $('btn-help')?.addEventListener('click', () => { audio?.play('ui'); setMenuDrawer(menuDrawer === 'help' ? null : 'help'); });
  $('btn-sanctum-close')?.addEventListener('click', () => setMenuDrawer(null));
  $('btn-help-close')?.addEventListener('click', () => setMenuDrawer(null));
  $('menu-scrim')?.addEventListener('click', () => setMenuDrawer(null));
  $('draft-reroll')?.addEventListener('click', () => rerollDraft());
  $('btn-again').addEventListener('click', () => startRun());
  $('btn-menu').addEventListener('click', () => quitToMenu());
  $('btn-resume').addEventListener('click', () => setPaused(false));
  $('btn-restart').addEventListener('click', () => startRun());
  $('btn-quit-pause').addEventListener('click', () => quitToMenu());
  $('btn-sound').addEventListener('click', () => setMuted(!bestMuted));
  $('btn-sound-pause').addEventListener('click', () => setMuted(!bestMuted));
  $('btn-story').addEventListener('click', () => continueStory());
  document.querySelectorAll('#door-cards .door-card').forEach((b) => b.addEventListener('click', () => choosePath(b.dataset.pick | 0)));
  $('btn-vow-minus').addEventListener('click', () => { const max = Math.min(4, meta.clears); meta.vow = clamp(meta.vow - 1, 0, max); saveMeta(); refreshHub(); audio?.init(); audio?.play('ui'); });
  $('btn-vow-plus').addEventListener('click', () => { const max = Math.min(4, meta.clears); meta.vow = clamp(meta.vow + 1, 0, max); saveMeta(); refreshHub(); audio?.init(); audio?.play('ui'); });
  $('btn-sound').setAttribute('aria-pressed', String(!bestMuted));
  document.querySelectorAll('#pause, #end, #draft, #story').forEach((e) => e.addEventListener('pointerdown', (ev) => ev.stopPropagation()));
  refreshHub();
  const unlock = () => { audio?.init(); };
  window.addEventListener('pointerdown', unlock, { once: true, passive: true });
  window.addEventListener('keydown', unlock, { once: true, passive: true });
}

// ---------------------------------------------------------------- QA / debug API
function installDebug() {
  window.__emberwake = {
    get ready() { return ready; },
    get snap() { return snap; },
    get uiState() { return uiState; },
    get best() { return { score: meta.best, clears: meta.clears, cinders: meta.cinders }; },
    get meta() { return JSON.parse(JSON.stringify(meta)); },
    get wasmBytes() { return core.bytes; },
    get state() { return core.stateF32 ? Array.from(core.stateF32) : null; },
    start() { startRun(); return { uiState, mode: snap.mode }; },
    menu() { quitToMenu(); return { uiState }; },
    pause(v) { if (v === undefined) togglePause(); else setPaused(!!v); return { paused, uiState }; },
    step(n = 1, inp = {}) { return qaStep(n, inp); },
    render() { renderNow(); return true; },
    nearest() { const p = snap.player; let bi = -1, bd = 1e9; for (let i = 0; i < 16; i++) { const e = snap.enemies[i]; if (e.state !== 2) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; bi = i; } } return { index: bi, dist: bd, x: bi >= 0 ? snap.enemies[bi].x : 0, z: bi >= 0 ? snap.enemies[bi].z : 0, hp: bi >= 0 ? snap.enemies[bi].hp : 0, kind: bi >= 0 ? snap.enemies[bi].kind : -1 }; },
    spawnSummary() { return snap.enemies.map((e, i) => ({ i, kind: e.kind, state: e.state, hp: e.hp, maxHp: e.maxHp, x: e.x, z: e.z, ai: e.aiState, aiT: e.aiT, freeze: e.freeze, chill: e.chill, burn: e.burn, shock: e.shock, attack: e.attack, phase: e.phase })).filter((e) => e.state !== 0); },
    events() { return snap.events.map((e) => ({ ...e })); },
    setMuted(m) { setMuted(!!m); return bestMuted; },
    setTestHp(v) { const st = core.stateF32; if (st) { st[52] = v; st[53] = v; } return v; },
    // QA-only: write an active enemy's hp in the Blood state (used to stage phase transitions)
    setEnemyTestHp(kind, v) { const st = core.stateF32; if (!st) return false; for (let i = 0; i < 16; i++) { const b = 80 + i * 25; const k = st[b + 4] | 0, e = st[b + 5] | 0; if (k === kind && (e === 2 || e === 1)) { st[b + 2] = v; return true; } } return false; },
    warp(act = 1, chamber = 1, seed = 0) {
      if (!core.e || !core.stateF32) return false;
      const st = core.stateF32;
      core.e.to_menu(core.statePtr, STATE_FLOATS);
      const a = clamp(act | 0, 1, 3), c = clamp(chamber | 0, 1, 3);
      st[0] = 1; st[1] = 0; st[2] = a; st[3] = c; st[4] = 0; st[5] = 0.15; st[6] = 0; st[7] = 0;
      if (seed) st[8] = seed >>> 0;
      st[48] = 0; st[49] = 0; st[50] = 0; st[51] = -1;
      for (let i = 860; i < 960; i++) st[i] = 0; st[949] = 1;
      runOver = false; endShown = false; storyArchive = false; uiState = 'play'; paused = false; hitstop = 0; slowmoTimer = 0; introGrace = 0;
      $('menu').classList.add('hidden-menu'); $('end').classList.add('is-hidden'); $('pause').classList.add('is-hidden'); $('draft').classList.add('is-hidden'); $('story').classList.add('is-hidden'); $('door').classList.add('is-hidden'); $('hud').classList.remove('is-hidden'); document.body.classList.remove('story-open', 'draft-open', 'door-open'); setMenuDrawer(null);
      clearInputState(); fx.clear(); telegraphs.hideAll(); floaters.length = 0; for (const rig of enemyRigs) rig.reset(); playerRig.reset(0, 0);
      arena.setTheme(a - 1); arena.resetCamera(); resetAbilityFlashes();
      lastNow = performance.now(); acc = 0; perf.graceUntil = performance.now() + 2500; perf.downStreak = 0; perf.upStreak = 0;
      core.e.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0, 0, 0, core.outPtr, OUT_FLOATS); parseSnapshot(); updateHud(true);
      return { uiState, act: snap.act, chamber: snap.chamber };
    },
    chooseBoon(i) { const ok = chooseBoon(i); return { ok, uiState, mode: snap.mode, act: snap.act, chamber: snap.chamber, boonCount: snap.boonCount, boons: snap.boons.slice() }; },
    choosePath(i) { const ok = choosePath(i); return { ok, uiState, mode: snap.mode, act: snap.act, chamber: snap.chamber, path: snap.path }; },
    menuDrawer(name) { return setMenuDrawer(name); },
    rerollDraft() { return rerollDraft(); },
    // QA-only: render the draft overlay for arbitrary offers / carried boons without touching the Blood core
    previewDraft(ids = [0, 1, 2], owned = [], act = 1, chamber = 2) {
      snap.draft[0] = clamp(ids[0] | 0, 0, BOONS.length - 1); snap.draft[1] = clamp(ids[1] | 0, 0, BOONS.length - 1); snap.draft[2] = clamp(ids[2] | 0, 0, BOONS.length - 1);
      snap.boons.length = 0; for (const b of owned) snap.boons.push(b | 0);
      snap.act = clamp(act | 0, 1, 3); snap.chamber = clamp(chamber | 0, 1, 3); uiState = 'play'; enterDraft();
      return { uiState, cards: document.querySelectorAll('#draft-cards .boon-card').length };
    },
    continueStory() { continueStory(); return { uiState, mode: snap.mode, act: snap.act, chamber: snap.chamber, story: snap.story }; },
    openStory(id) { const ok = openStoryArchive(id | 0); return { ok, uiState, archive: storyArchive }; },
    closeStory() { closeStoryArchive(); return { uiState, archive: storyArchive }; },
    setHub(patch = {}) {
      if (patch && typeof patch === 'object') {
        if (patch.cinders !== undefined) meta.cinders = Math.max(0, Math.floor(+patch.cinders || 0));
        if (patch.clears !== undefined) meta.clears = Math.max(0, Math.floor(+patch.clears || 0));
        if (patch.story !== undefined) meta.story = clamp(Math.floor(+patch.story || 0), 0, 3);
        if (patch.aspect !== undefined) meta.aspect = clamp(Math.floor(+patch.aspect || 0), 0, 2);
        if (patch.vow !== undefined) meta.vow = clamp(Math.floor(+patch.vow || 0), 0, Math.min(4, meta.clears));
        if (patch.upgrades && typeof patch.upgrades === 'object') for (const k of ['vit', 'might', 'pyre', 'dash']) if (patch.upgrades[k] !== undefined) meta.upgrades[k] = clamp(Math.floor(+patch.upgrades[k] || 0), 0, 3);
        saveMeta(); refreshHub();
      }
      return JSON.parse(JSON.stringify(meta));
    },
    hubAction(kind) {
      if (kind === 'aspect0' || kind === 'aspect1' || kind === 'aspect2') { const b = document.querySelector(`#aspect-list [data-aspect="${kind.slice(-1)}"]`); b?.click(); }
      else if (kind === 'upgrade-vit') document.querySelectorAll('#upgrades-list .upgrade-buy')[0]?.click();
      else if (kind === 'vow-plus') $('btn-vow-plus').click();
      else if (kind === 'vow-minus') $('btn-vow-minus').click();
      return JSON.parse(JSON.stringify(meta));
    },
    _debug() { return { arena, fx, playerRig, enemyRigs, telegraphs, THREE, perf, applyResolution, meta, refreshHub }; },
  };
}

// ---------------------------------------------------------------- go
boot().then(() => { if (core.e) { installDebug(); } });
