// KAGAMI 9.0 Blood bridge: loads kagami.wasm and parses the 3584-float
// snapshot. No game rules live here — Blood owns the whole run simulation.

export const OUT_FLOATS = 3584;
export const SECTIONS = {
  HEADER: 0, PLAYER: 128, BOSS: 192, ENEMIES: 256, PROJECTILES: 1024,
  TELEGRAPHS: 1792, ZONES: 2304, FX: 2688, TEXTS: 3264, CHOICES: 3456,
};
export const N_ENEMIES = 32, E_STRIDE = 24;
export const N_PROJ = 64, P_STRIDE = 12;
export const N_TEL = 32, T_STRIDE = 16;
export const N_ZONES = 32, Z_STRIDE = 12;
export const N_FX = 48, F_STRIDE = 12;
export const N_TEXTS = 24, X_STRIDE = 8;

export const RUN_SCENE = { NONE: 0, ARENA: 1, BOSS: 2, GATES: 3, DRAFT: 4, SHOP: 5, EVENT: 6, DEAD: 7, ENDING: 8 };

export const INPUT = {
  up: 1, down: 2, left: 4, right: 8, light: 16, heavy: 32, dash: 64, parry: 128,
  cast: 256, flip: 512, skill1: 1024, skill2: 2048, skill3: 4096, interact: 8192,
};

export const EV = {
  HIT_ENEMY: 1, KILL: 2, PLAYER_HURT: 4, PARRY: 8, PERFECT_DODGE: 16, SWING_LIGHT: 32,
  SWING_HEAVY: 64, SWING_CLEAVE: 128, DASH: 256, CAST: 512, SKILL_CAST: 1024, BOSS_BREAK: 2048,
  ENEMY_TELL: 4096, BOSS_TELL: 8192, BOSS_PHASE: 16384, ROOM_CLEAR: 32768, GATE_PICKED: 65536,
  DRAFT_OPEN: 131072, SHOP_OPEN: 262144, EVENT_OPEN: 524288, WAVE_START: 1048576, DEATH: 2097152,
  RUN_END: 4194304, REVIVE: 8388608, STUN: 16777216, HEAL: 33554432, FORM_SWAP: 67108864,
  BOSS_DIE: 134217728, STAGE_START: 268435456, SHIELD_BREAK: 536870912, MOONRISE: 1073741824,
};

export const COLORS = [
  [245, 176, 195], [255, 90, 95], [246, 196, 83], [127, 224, 184], [123, 163, 191],
  [24, 26, 48], [255, 243, 224], [125, 92, 255], [214, 58, 63], [64, 214, 200],
];

function parse(f, prev) {
  const S = SECTIONS;
  const h = S.HEADER, p0 = S.PLAYER, b0 = S.BOSS;
  const header = {
    runScene: f[h] | 0, stage: f[h + 1] | 0, region: f[h + 2] | 0, kind: f[h + 3] | 0,
    wave: f[h + 4] | 0, waveCount: f[h + 5] | 0, aliveEnemies: f[h + 6] | 0, roomClearT: f[h + 7],
    gateCount: f[h + 8] | 0, gateNear: Math.round(f[h + 9]), gateDwell: f[h + 10], runTime: f[h + 11],
    hitstop: f[h + 12], shake: f[h + 13], flash: f[h + 14],
    flashR: f[h + 15], flashG: f[h + 16], flashB: f[h + 17],
    zoom: f[h + 18], slowmo: f[h + 19], styleScore: f[h + 20], styleRank: f[h + 21] | 0, styleT: f[h + 22],
    bloom: f[h + 23], bloomT: f[h + 24], gilt: f[h + 25] | 0, kills: f[h + 26] | 0, moonBonus: f[h + 27],
    draftPref: f[h + 28] | 0, shopCount: f[h + 29] | 0, eventId: Math.round(f[h + 30]), eventOptCount: f[h + 31] | 0,
    events: ((((f[h + 41] >>> 0) & 0xff) << 24) | ((f[h + 32] >>> 0) & 0xffffff)) >>> 0, bossMoveId: f[h + 33] | 0, bossTellRemain: f[h + 34],
    reviveUsed: f[h + 35] > 0.5, roomT: f[h + 36], version: f[h + 40] | 0, variant: f[h + 42] | 0,
  };
  const player = {
    x: f[p0], y: f[p0 + 1], vx: f[p0 + 2], vy: f[p0 + 3], aimX: f[p0 + 4], aimY: f[p0 + 5],
    face: f[p0 + 6] || 1, state: f[p0 + 7] | 0, stateT: f[p0 + 8], stateDur: f[p0 + 9],
    atkKind: f[p0 + 10] | 0, atkT: f[p0 + 11], atkDur: f[p0 + 12], atkActive: f[p0 + 13] > 0.5,
    hp: f[p0 + 14], maxHp: f[p0 + 15], inv: f[p0 + 16], hurtT: f[p0 + 17], parryT: f[p0 + 18],
    parryCd: f[p0 + 19], parrySuccessT: f[p0 + 20], dashT: f[p0 + 21], dashCharges: f[p0 + 22] | 0,
    dashMax: f[p0 + 23] | 0, dashDirX: f[p0 + 24], dashDirY: f[p0 + 25], flipT: f[p0 + 26], flipCd: f[p0 + 27],
    form: f[p0 + 28] | 0, bloom: f[p0 + 29], bloomT: f[p0 + 30], shield: f[p0 + 31] | 0, shieldT: f[p0 + 32],
    riposteT: f[p0 + 33], moving: f[p0 + 34] > 0.5, runT: f[p0 + 35], castCd: f[p0 + 36], hitFlash: f[p0 + 37],
    skillId: [Math.round(f[p0 + 38]), Math.round(f[p0 + 39]), Math.round(f[p0 + 40])],
    skillCd: [f[p0 + 41], f[p0 + 42], f[p0 + 43]],
    skillLv: [f[p0 + 44] | 0, f[p0 + 45] | 0, f[p0 + 46] | 0],
    perfectDodgeT: f[p0 + 47], chargeT: f[p0 + 48], chargeHeld: f[p0 + 49] > 0.5,
    weapon: f[p0 + 50] | 0, foxfireT: f[p0 + 51], cleaveRepeatT: f[p0 + 52],
    castSkillId: Math.round(f[p0 + 53]), hurtDirX: f[p0 + 56], hurtDirY: f[p0 + 57],
    magick: f[p0 + 58], magickMax: f[p0 + 59] || 60, sprinting: f[p0 + 60] > 0.5,
    atkAct0: f[p0 + 61] || 0, atkAct1: f[p0 + 62] || 0,
  };
  const bossPresent = f[b0] > 0.5;
  const boss = bossPresent ? {
    present: true, x: f[b0 + 1], y: f[b0 + 2], r: f[b0 + 3], hp: f[b0 + 4], maxHp: f[b0 + 5],
    phase: f[b0 + 6] | 0, state: f[b0 + 7] | 0, stateT: f[b0 + 8], stateDur: f[b0 + 9],
    moveId: f[b0 + 10] | 0, poise: f[b0 + 11], poiseMax: f[b0 + 12] || 1, breakT: f[b0 + 13],
    aimX: f[b0 + 14], aimY: f[b0 + 15], face: f[b0 + 16] || 1, invuln: f[b0 + 17], flyZ: f[b0 + 18],
    hitFlash: f[b0 + 19], stunT: f[b0 + 20], dashFromX: f[b0 + 21], dashFromY: f[b0 + 22],
    dashToX: f[b0 + 23], dashToY: f[b0 + 24], counterStance: f[b0 + 25] > 0.5, stanceT: f[b0 + 26],
    moveAge: f[b0 + 27],
  } : { present: false };

  const enemies = [];
  for (let i = 0; i < N_ENEMIES; i++) {
    const o = S.ENEMIES + i * E_STRIDE;
    if (f[o] < 0.5) continue;
    enemies.push({
      idx: i, kind: f[o + 1] | 0, x: f[o + 2], y: f[o + 3], vx: f[o + 4], vy: f[o + 5], r: f[o + 6],
      hp: f[o + 7], maxHp: f[o + 8], state: f[o + 9] | 0, stateT: f[o + 10], stateDur: f[o + 11],
      attackType: f[o + 12] | 0, aimX: f[o + 13], aimY: f[o + 14], elite: f[o + 15] > 0.5,
      poise: f[o + 16], poiseMax: f[o + 17], stunT: f[o + 18], hitFlash: f[o + 19],
      face: f[o + 20] || 1, flags: f[o + 21] | 0, hurtT: f[o + 22], spawnT: f[o + 23],
    });
  }
  const projectiles = [];
  for (let i = 0; i < N_PROJ; i++) {
    const o = S.PROJECTILES + i * P_STRIDE;
    if (f[o] < 0.5) continue;
    projectiles.push({
      idx: i, team: f[o + 1] | 0, kind: f[o + 2] | 0, x: f[o + 3], y: f[o + 4], vx: f[o + 5], vy: f[o + 6],
      r: f[o + 7], life: f[o + 8], maxLife: f[o + 9] || 0.01, pierce: f[o + 10], aux: f[o + 11],
    });
  }
  const telegraphs = [];
  for (let i = 0; i < N_TEL; i++) {
    const o = S.TELEGRAPHS + i * T_STRIDE;
    if (f[o] < 0.5) continue;
    telegraphs.push({
      idx: i, shape: f[o + 1] | 0, x: f[o + 2], y: f[o + 3], ax: f[o + 4], ay: f[o + 5], a: f[o + 6], b: f[o + 7],
      style: f[o + 8] | 0, t: f[o + 9], dur: f[o + 10] || 0.01, kind: f[o + 11] | 0, locked: f[o + 12] > 0.5,
      owner: f[o + 13] | 0, ownerIdx: f[o + 14] | 0, extra: f[o + 15],
    });
  }
  const zones = [];
  for (let i = 0; i < N_ZONES; i++) {
    const o = S.ZONES + i * Z_STRIDE;
    if (f[o] < 0.5) continue;
    zones.push({
      idx: i, kind: f[o + 1] | 0, x: f[o + 2], y: f[o + 3], r: f[o + 4], t: f[o + 5], dur: f[o + 6],
      tick: f[o + 7], team: f[o + 8] | 0, aux: f[o + 9], vx: f[o + 10], vy: f[o + 11],
    });
  }
  const fx = [];
  for (let i = 0; i < N_FX; i++) {
    const o = S.FX + i * F_STRIDE;
    if (f[o] < 0.5) continue;
    fx.push({
      idx: i, kind: f[o + 1] | 0, x: f[o + 2], y: f[o + 3], ax: f[o + 4], ay: f[o + 5],
      t: f[o + 6], dur: f[o + 7] || 0.2, a: f[o + 8], b: f[o + 9], c: f[o + 10] | 0, aux: f[o + 11],
    });
  }
  const texts = [];
  for (let i = 0; i < N_TEXTS; i++) {
    const o = S.TEXTS + i * X_STRIDE;
    if (f[o] < 0.5) continue;
    texts.push({
      idx: i, x: f[o + 1], y: f[o + 2], t: f[o + 3], dur: f[o + 4] || 0.7, kind: f[o + 5] | 0,
      value: f[o + 6], size: f[o + 7] | 0 || 1,
    });
  }
  const c = S.CHOICES;
  const choices = {
    draftCount: f[c] | 0,
    draft: [0, 1, 2].map((i) => ({ id: Math.round(f[c + 1 + i * 2]), nextRank: f[c + 2 + i * 2] | 0 })).slice(0, f[c] | 0),
    draftPref: f[c + 7] | 0,
    shopCount: f[c + 8] | 0,
    shop: [0, 1, 2].map((i) => ({
      type: f[c + 9 + i * 4] | 0, id: Math.round(f[c + 10 + i * 4]), cost: f[c + 11 + i * 4] | 0, sold: f[c + 12 + i * 4] > 0.5,
    })).slice(0, f[c + 8] | 0),
    gateCount: f[c + 21] | 0,
    gates: [0, 1, 2].map((i) => ({ type: f[c + 22 + i * 4] | 0, x: f[c + 23 + i * 4], y: f[c + 24 + i * 4], r: f[c + 25 + i * 4] })).slice(0, f[c + 21] | 0),
    eventId: Math.round(f[c + 34]), eventOptCount: f[c + 35] | 0,
    lv: Array.from({ length: 48 }, (_, i) => f[c + 64 + i] | 0),
  };
  return { header, player, boss, enemies, projectiles, telegraphs, zones, fx, texts, choices, raw: f };
}

export async function loadCore({ url = './kagami.wasm' } = {}) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`fetch ${url}: ${res.status}`);
  const bytes = await res.arrayBuffer();
  const mod = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length) throw new Error(`kagami.wasm must have zero imports, found ${imports.map((i) => i.name).join(', ')}`);
  const instance = new WebAssembly.Instance(mod, {});
  const ex = instance.exports;
  if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
  const required = ['k_init', 'k_version', 'k_begin_run', 'k_resume_run', 'k_set_slot', 'k_set_passive', 'k_tick', 'k_action', 'k_debug', 'k_root', 'blood_alloc', 'memory'];
  const missing = required.filter((k) => !(k in ex));
  if (missing.length) throw new Error(`kagami.wasm missing exports: ${missing.join(', ')}`);
  const handle = ex.k_init();
  if (!handle) throw new Error('k_init returned 0');
  const outPtr = ex.blood_alloc(OUT_FLOATS * 4, 16) >>> 0;
  if (!outPtr) throw new Error('blood_alloc failed');
  const raw = new Float32Array(ex.memory.buffer, outPtr, OUT_FLOATS);
  let prevSnap = null;

  const core = {
    exports: ex, handle, outPtr, bytes: bytes.byteLength, version: ex.k_version() >>> 0,
    get raw() {
      if (raw.buffer !== ex.memory.buffer) return new Float32Array(ex.memory.buffer, outPtr, OUT_FLOATS);
      return raw;
    },
    beginRun({ seed = 1, weapon = 0, maxHp = 8, hp = 8, parryBonus = 0, castCdMul = 1, flags = 0 } = {}) {
      return ex.k_begin_run(handle, seed >>> 0, weapon >>> 0, +maxHp, +hp, +parryBonus, +castCdMul, flags >>> 0) >>> 0;
    },
    resumeRun({ seed, weapon, stage, maxHp, hp, parryBonus = 0, castCdMul = 1, flags = 0, gilt = 0, moonBonus = 0, runTime = 0 }) {
      return ex.k_resume_run(handle, seed >>> 0, weapon >>> 0, stage >>> 0, +maxHp, +hp, +parryBonus, +castCdMul, flags >>> 0, gilt >>> 0, +moonBonus, +runTime) >>> 0;
    },
    setSlot(slot, id, lv) { return ex.k_set_slot(handle, slot >>> 0, id >>> 0, lv >>> 0) >>> 0; },
    setPassive(id, lv) { return ex.k_set_passive(handle, id >>> 0, lv >>> 0) >>> 0; },
    tick(held, pressed, ax, ay, dt = 1 / 60) {
      ex.k_tick(handle, held >>> 0, pressed >>> 0, +ax, +ay, +dt, outPtr, OUT_FLOATS);
      return core.parse();
    },
    parse() {
      prevSnap = parse(core.raw, prevSnap);
      return prevSnap;
    },
    action(a, arg = 0) { return ex.k_action(handle, a >>> 0, arg >>> 0) >>> 0; },
    debug(cmd, a = 0, b = 0) { return ex.k_debug(handle, cmd >>> 0, +a, +b) >>> 0; },
  };
  return core;
}
