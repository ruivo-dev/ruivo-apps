// KAGAMI game rules: flow, combat, enemies, bosses, draft and save.
// Rendering lives in render.js; this module never touches a canvas.

import {
  W, H, PAL, clamp, lerp, damp, dist, rng32, TAU, angleDiff, loadSave, writeSave, clearSave,
} from './core.js';
import { FLOOR, setStageFloor, clampToStageFloor, inStageFloor } from './art.js';
import { REGIONS, TOTAL_STAGES, stageInfo, ENEMIES, BOSSES, SKILLS, DIALOGUE, STYLE_RANKS, MIRROR_UPGRADES, WEAPONS, EVENTS } from './content.js';

const MOVE_SPEED = 234;
const ACCEL = 3400;
const FRICTION = 3200;
const DASH_SPEED = 840;
const DASH_TIME = 0.14;
const DASH_RECHARGE = 0.42;
const MAX_HP = 8;
const PARRY_TOTAL = 0.28;
const PARRY_WIN = [0, 0.14];
const FLIP_CD = 1.0;
const GATE_DWELL = 0.8;
const GATE_RY = 0.636;
const BUFFER_TIME = 0.32;
const CLEAVE_HOLD = 0.15;
const CLEAVE_REPEAT = 0.25;
const TUTORIAL_STEP_TIME = 6;
const BASIC_CAST_CD = 1.0;
const STYLE_DECAY_AFTER = 2.4;
const STYLE_DECAY_RATE = 34;
function styleRankIdx(score) { let idx = 0; for (let i = 0; i < STYLE_RANKS.length; i++) if (score >= STYLE_RANKS[i].min) idx = i; return idx; }

// Player attack frames in seconds.
const LIGHT = [
  { name: 'light1', dur: 0.16, active: [0.052, 0.095], range: 66, arc: 1.5, dmg: 11, poise: 1, kb: 140, lunge: 70, sfx: 'swing', heavy: false },
  { name: 'light2', dur: 0.17, active: [0.052, 0.105], range: 68, arc: 1.55, dmg: 13, poise: 1, kb: 160, lunge: 75, sfx: 'swing2', heavy: false },
  { name: 'light3', dur: 0.26, active: [0.060, 0.15], range: 82, arc: 2.1, dmg: 18, poise: 2, kb: 240, lunge: 110, sfx: 'heavy', heavy: true },
];
const HEAVY = { name: 'heavy', dur: 0.38, active: [0.18, 0.28], range: 90, arc: 2.3, dmg: 68, poise: 3, kb: 300, lunge: 70, sfx: 'heavy', heavy: true };
const CLEAVE = { name: 'cleave', dur: 0.40, active: [0.13, 0.23], range: 110, arc: 2.35, dmg: 78, poise: 4, kb: 200, lunge: 70, sfx: 'heavy', heavy: true, ring: true };
const DASH_ATK = { name: 'dashatk', dur: 0.24, active: [0.034, 0.13], range: 100, arc: 2.4, dmg: 68, poise: 3, kb: 260, lunge: 120, sfx: 'swing2', heavy: true };
function weaponById(id) { return WEAPONS[id] || WEAPONS.katana; }

function defaultMeta() { return { moon: 0, vit: 0, parry: 0, hand: 0, castCd: 0, revive: 0, weapon: 'katana' }; }
function maxHpOf(progress) {
  const m = (progress && progress.meta) || {};
  const lv = (progress && progress.lv) || {};
  const vigor = clamp(Number(lv['fox-vigor']) || 0, 0, 3);
  return Math.min(15, MAX_HP + clamp(Number(m.vit) || 0, 0, 4) + vigor);
}

function newProgress() {
  return {
    v: 4, stage: 0, skills: [], lv: {}, seen: [], deaths: 0, totalTime: 0, completed: false,
    hp: null, meta: defaultMeta(), clears: 0, pendingDraft: null, healedStage: -1, clearedStage: null, usedRevive: false, endingPending: false, endingPaid: false, eliteClaims: [], tutorialDone: false, gilt: 0,
  };
}

function f32(n) { return Math.round(n * 1000) / 1000; }

export function createGame({ input, audio, settings, onSettingsChange }) {
  const game = {
    scene: 'title',
    time: 0, clock: 0, frame: 0,
    hitstop: 0, slowmo: 0, shake: 0, flash: 0, flashCol: '#ffd9b0', zoom: 0,
    input, audio, settings,
    overlay: null, overlayReturn: null, overlayCursor: 0,
    titleCursor: 0, titleItems: [],
    rand: rng32(0x5eed),
    bgId: 'title',
    region: REGIONS[0], regionIndex: 0, kind: 'arena', stageIndex: 0,
    stageIntro: 0, stageTime: 0, introKind: 'arena',
    progress: newProgress(), save: null,
    player: null, enemies: [], boss: null,
    projectiles: [], telegraphs: [], zones: [], rings: [], timers: [], particles: [], texts: [], slashes: [], afterimages: [], fx: [],
    draft: null, draftCursor: 0, dialogue: null, endingT: 0, shop: null, event: null,
    waveIndex: 0, waveDelay: 0, waves: [], clearedT: 0, awaitingClear: false, deathOverlayT: 0,
    gates: [], gateOpen: 0, gateNear: null, clearPhase: null, toast: null,
    hub: { x: 320, y: 300, face: 1, moving: false, runT: 0, near: null, msg: null },
    hubTalkIdx: 0,
    tutorialT: 0, tutorialDone: false, hintUsed: {},
    bloomT: 0, questFx: [],
    titlePetals: [],
    version: '3.0',
  };

  for (let i = 0; i < 26; i++) {
    const r = rng32(100 + i);
    game.titlePetals.push({ x: r() * W, y: r() * H, vx: -8 - r() * 14, vy: 12 + r() * 22, ph: r() * TAU, sp: 0.5 + r() * 1.4, col: i % 3 === 0 ? PAL.petal4 : i % 3 === 1 ? PAL.petal3 : PAL.petal2 });
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------

  function normalizeProgress(p) {
    if (!p || p.v !== 4 || !Array.isArray(p.skills)) return null;
    const out = { ...newProgress(), ...p };
    out.skills = (out.skills || []).filter((id, i, a) => SKILLS[id] && SKILLS[id].kind === 'active' && a.indexOf(id) === i).slice(0, 3);
    out.lv = out.lv && typeof out.lv === 'object' ? out.lv : {};
    for (const id of Object.keys(out.lv)) if (!SKILLS[id]) delete out.lv[id];
    for (const id of out.skills) if (!out.lv[id]) out.lv[id] = 1;
    if (!Array.isArray(out.seen)) out.seen = [];
    out.stage = clamp(Number(out.stage) || 0, 0, TOTAL_STAGES - 1);
    out.deaths = Number(out.deaths) || 0;
    out.totalTime = Number(out.totalTime) || 0;
    out.clears = Number(out.clears) || 0;
    out.completed = false;
    const m = { ...defaultMeta(), ...(out.meta || {}) };
    m.moon = Math.max(0, Math.round(Number(m.moon) || 0));
    m.vit = clamp(Math.round(Number(m.vit) || 0), 0, 4);
    m.parry = clamp(Math.round(Number(m.parry) || 0), 0, 2);
    m.hand = clamp(Math.round(Number(m.hand) || 0), 0, 1);
    m.castCd = clamp(Math.round(Number(m.castCd) || 0), 0, 2);
    m.revive = clamp(Math.round(Number(m.revive) || 0), 0, 1);
    m.weapon = ['katana', 'fan', 'odachi'].includes(m.weapon) ? m.weapon : 'katana';
    out.meta = m;
    out.usedRevive = Boolean(out.usedRevive);
    out.endingPending = Boolean(out.endingPending);
    out.endingPaid = Boolean(out.endingPaid);
    out.tutorialDone = Boolean(out.tutorialDone);
    out.gilt = Math.max(0, Math.round(Number(p.gilt) || 0));
    out.lastMoon = Math.max(0, Math.round(Number(p.lastMoon) || 0));
    out.eliteClaims = Array.isArray(out.eliteClaims) ? out.eliteClaims.filter((x) => typeof x === 'string').slice(-64) : [];
    out.healedStage = Number.isFinite(Number(out.healedStage)) ? Math.round(Number(out.healedStage)) : -1;
    out.clearedStage = Number.isFinite(Number(out.clearedStage)) && p.clearedStage !== null ? clamp(Math.round(Number(out.clearedStage)), 0, TOTAL_STAGES - 1) : null;
    out.hp = typeof out.hp === 'number' && Number.isFinite(out.hp) ? clamp(Math.round(out.hp), 1, maxHpOf(out)) : null;
    out.pendingDraft = null;
    const pd = p.pendingDraft;
    if (pd && typeof pd === 'object' && Array.isArray(pd.choices)) {
      const ch = pd.choices
        .filter((c) => c && SKILLS[c.id])
        .map((c) => ({ id: c.id, new: Boolean(c.new), active: Boolean(c.active) }))
        .slice(0, 3);
      const norm = (arr) => (arr || []).filter((c) => c && SKILLS[c.id]).map((c) => ({ id: c.id, new: Boolean(c.new), active: Boolean(c.active) })).slice(0, 3);
      const chB = norm(pd.choicesB);
      const hasGateProp = Object.prototype.hasOwnProperty.call(pd, 'gate');
      const gate = hasGateProp ? (['boon', 'shop', 'event'].includes(pd.gate) ? pd.gate : null) : 'boon';
      if (ch.length) out.pendingDraft = { stage: clamp(Number(pd.stage ?? out.stage) || 0, 0, TOTAL_STAGES - 1), gate, choices: ch, choicesB: chB.length ? chB : ch };
    }
    if (out.pendingDraft && out.pendingDraft.gate === 'boon') out.clearedStage = null;
    return out;
  }

  function saveProgress() {
    game.progress.totalTime = f32(game.time);
    game.save = JSON.parse(JSON.stringify(game.progress));
    writeSave(game.save);
  }

  function resumeDraft(s) {
    const pd = s.pendingDraft;
    const stage = pd.stage;
    const info = stageInfo(stage);
    game.progress = s;
    game.save = JSON.parse(JSON.stringify(s));
    game.stageIndex = stage; game.progress.stage = stage;
    game.region = info.region; game.regionIndex = info.regionIndex; game.kind = info.kind;
    game.bgId = info.kind === 'boss' ? info.region.bgBoss : info.region.bg;
    setStageFloor(game.bgId);
    game.stageTime = 0; game.clearedT = 0; game.awaitingClear = true; game.overlay = null;
    game.stageIntro = 0; game.tutorialT = 0; game.hitstop = 0; game.slowmo = 0; game.shake = 0; game.flash = 0; game.zoom = 0;
    game.enemies = []; game.boss = null; game.projectiles = []; game.telegraphs = []; game.zones = [];
    game.rings = []; game.ringsV = []; game.timers = []; game.particles = []; game.texts = []; game.slashes = [];
    game.afterimages = []; game.fx = []; game.dialogue = null; game.waves = []; game.waveIndex = 0;
    game.gates = []; game.gateOpen = 0; game.gateNear = null; game.clearPhase = null;
    game.cam = { x: 0, y: 0 };
    game.player = createPlayer();
    game.player.maxHp = maxHpOf(game.progress);
    const hp = typeof s.hp === 'number' ? s.hp : game.player.maxHp;
    game.player.hp = clamp(hp, 1, game.player.maxHp);
    game.progress.hp = game.player.hp;
    game.draft = { choices: pd.choices.map((c) => ({ ...c })), cursor: 0, t: 0 };
    game.draftCursor = 0;
    game.scene = 'draft';
    game.input.clearTaps();
    game.time = Number(s.totalTime) || 0;
    game.audio.setTrack(info.kind === 'boss' ? 'boss' : info.region.music);
  }

  function resumedClearState(s, stage) {
    const info = stageInfo(stage);
    const pd = s.pendingDraft;
    game.progress = s;
    game.save = JSON.parse(JSON.stringify(s));
    game.stageIndex = stage; game.progress.stage = stage;
    game.region = info.region; game.regionIndex = info.regionIndex; game.kind = info.kind;
    game.bgId = info.kind === 'boss' ? info.region.bgBoss : info.region.bg;
    setStageFloor(game.bgId);
    game.stageTime = 0; game.clearedT = 0.0001; game.awaitingClear = true; game.overlay = null;
    game.stageIntro = 0; game.tutorialT = 0; game.hitstop = 0; game.slowmo = 0; game.shake = 0; game.flash = 0; game.zoom = 0;
    game.enemies = []; game.boss = null; game.projectiles = []; game.telegraphs = []; game.zones = [];
    game.rings = []; game.ringsV = []; game.timers = []; game.particles = []; game.texts = []; game.slashes = [];
    game.afterimages = []; game.fx = []; game.dialogue = null; game.waves = []; game.waveIndex = 0;
    game.cam = { x: 0, y: 0 };
    game.player = createPlayer();
    game.player.maxHp = maxHpOf(game.progress);
    const hp = typeof s.hp === 'number' ? s.hp : game.player.maxHp;
    game.player.hp = clamp(hp, 1, game.player.maxHp);
    game.progress.hp = game.player.hp;
    game.time = Number(s.totalTime) || 0;
    game.draft = null;
    pd.stage = stage;
    return { info, pd };
  }

  function resumeGates(s) {
    const pd = s.pendingDraft;
    const { info } = resumedClearState(s, pd.stage);
    game.progress.clearedStage = pd.stage;
    game.clearedT = 0.0001;
    game.clearPhase = 'gates';
    game.gates = makeGates();
    game.gateOpen = 0; game.gateNear = null;
    game.scene = 'play';
    game.audio.setTrack(info.region.music);
  }

  function loadGame() {
    const s = normalizeProgress(loadSave());
    if (!s) return false;
    game.time = Number(s.totalTime) || 0;
    // Saved after the final boss died: resume ending; payout already happened in settleClear.
    const legacyFinal = s.clearedStage === TOTAL_STAGES - 1 && s.stage === TOTAL_STAGES - 1 && !s.pendingDraft;
    if (s.endingPending || legacyFinal) {
      if ((legacyFinal || !s.endingPaid) && !s.endingPaid) {
        // Migrate a 6.5 save that landed before the payout refactor: pay once.
        const m = s.meta || (s.meta = defaultMeta());
        m.moon = (m.moon || 0) + 80;
        s.clears = (s.clears || 0) + 1;
        s.stage = 0; s.skills = []; s.lv = {}; s.hp = null; s.clearedStage = null; s.healedStage = -1; s.pendingDraft = null; s.usedRevive = false; s.eliteClaims = [];
        game.lastMoon = 80;
      } else if (game.lastMoon == null) game.lastMoon = s.lastMoon || 80;
      // Keep endingPending true through the ending card so a second reload
      // replays the ending; it is cleared only when the player returns to title.
      s.endingPending = true;
      if (s.endingPaid == null) s.endingPaid = true;
      game.progress = s; game.save = JSON.parse(JSON.stringify(s)); writeSave(game.save);
      game.stageIndex = TOTAL_STAGES - 1; game.region = REGIONS[2]; game.regionIndex = 2; game.kind = 'boss'; game.bgId = 'sanctumBoss';
      game.scene = 'ending'; game.endingT = 1.7; game.overlay = null; game.player = null; game.enemies = []; game.boss = null;
      game.gates = []; game.clearPhase = null;
      game.audio.setTrack('ending');
      return true;
    }
    if (s.pendingDraft && s.pendingDraft.gate === 'boon') { resumeDraft(s); return true; }
    if (s.pendingDraft || (typeof s.clearedStage === 'number' && s.clearedStage === s.stage)) {
      // Legacy clear-phase saves without pre-rolled cards: rebuild the gates draft.
      if (!s.pendingDraft) {
        game.progress = s; game.progress.lv = game.progress.lv || {}; game.progress.skills = game.progress.skills || [];
        const ch = buildDraftChoices();
        s.pendingDraft = { stage: s.stage, gate: null, choices: ch.map((c) => ({ ...c })) };
      }
      resumeGates(s);
      return true;
    }
    game.progress = s;
    game.save = s;
    startStage(s.stage, { fromContinue: true });
    return true;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  const targets = () => {
    const out = [];
    for (const e of game.enemies) if (!e.dead && e.state !== 'rise') out.push(e);
    if (game.boss && !game.boss.dead) out.push(game.boss);
    return out;
  };

  const clampFloor = (o) => {
    const r = (o.r || 10) * 0.62;
    const c = clampToStageFloor(game.bgId, o.x, o.y, r);
    o.x = c.x; o.y = Math.min(c.y, 338);
  };

  const later = (t, fn) => { game.timers.push({ t, fn }); };

  function kickZoom(v) { game.zoom = Math.max(game.zoom || 0, v); }
  function weaponFactor(key) { return (currentWeapon()[key] ?? 1); }
  function currentWeapon() { const id = game.progress && game.progress.meta && game.progress.meta.weapon; return WEAPONS[id] || WEAPONS.katana; }
  function gainBloom(amount) {
    const p = game.player;
    if (!p || !(amount > 0)) return;
    const formMul = p.form === 'sakura' ? 1.15 : 1;
    const moonMul = p.bloomT > 0 ? 0.3 : 1;
    p.bloom = Math.min(100, p.bloom + amount * formMul * moonMul);
  }
  function setToast(text, color = PAL.amber4) {
    game.toast = { text, color, t: 2.4 };
  }

  function addStyle(p, amount) {
    if (!p || p.dead || amount <= 0) return;
    const before = styleRankIdx(p.style || 0);
    p.style = Math.min(999, (p.style || 0) + amount);
    p.styleT = 0;
    const after = styleRankIdx(p.style);
    if (after > before) {
      const r = STYLE_RANKS[after];
      p.styleRankUp = 0.9;
      ringFx(p.x, p.y - 24, 10, 44 + after * 10, r.color, 0.32, 3, 0.8);
      kickZoom(0.018 + after * 0.005);
      gainBloom(3 * after);
      if (after >= 4) {
        burst(p.x, p.y - 26, { n: 18, kind: 'petal', cols: [PAL.petal4, PAL.amber4, PAL.paper], speed: 260, dur: 0.6, vz: 90 });
        spawnFx('petalStorm', { x: p.x, y: p.y - 2, dur: 0.36, scale: 0.55 });
      }
    }
  }

  function breakStyle(p) {
    if (!p) return;
    if ((p.style || 0) > 0) { p.style = Math.round(p.style * 0.4); p.styleT = 0; p.styleRankUp = 0; }
  }

  function hitFlashStar(x, y, heavy = false, crit = false, color = PAL.petal3) {
    game.slashes.push({
      kind: 'hit', x, y, t: 0,
      dur: crit ? 0.18 : heavy ? 0.15 : 0.12,
      color: crit ? PAL.paper : heavy ? PAL.amber4 : PAL.paper,
      c2: color || PAL.petal3,
      size: crit ? 15 : heavy ? 11 : 8,
    });
  }

  function addText(x, y, text, color = PAL.paper, size = 1, opts = {}) {
    const t = { x, y, text: String(text), color, size, t: 0, dur: opts.dur ?? 0.7, vy: opts.vy ?? -34 };
    if (opts.owner) { t.owner = opts.owner; t.kind = opts.kind || 'text'; }
    game.texts.push(t);
    if (game.texts.length > 24) game.texts.shift();
    return t;
  }
  function addStatusText(owner, x, y, text, color = PAL.amber4, size = 1) {
    for (let i = game.texts.length - 1; i >= 0; i--) {
      const q = game.texts[i];
      if (q.owner === owner && q.kind === 'status') game.texts.splice(i, 1);
    }
    return addText(x, y, text, color, size, { owner, kind: 'status', dur: 0.62, vy: -18 });
  }
  function addDamageText(owner, x, y, dmg, color = PAL.paper, size = 1) {
    const ex = game.texts.find((q) => q.owner === owner && q.kind === 'dmg' && q.t < 0.5);
    if (ex) {
      ex.total = (ex.total || Number(ex.text) || 0) + dmg;
      ex.text = String(ex.total);
      ex.t = 0; ex.color = color; ex.size = Math.max(ex.size, size); ex.dur = 0.55;
      return ex;
    }
    // Stack simultaneous damage numbers instead of letting them pile on top of
    // each other; merge windows above already collapse rapid hits per owner.
    let tx = clamp(x, 34, W - 34), ty = clamp(y, 54, 326);
    for (let tries = 0; tries < 10; tries++) {
      let hit = false;
      for (const q of game.texts) {
        if (q.kind !== 'dmg') continue;
        if (Math.abs(q.x - tx) < 30 && Math.abs(q.y - ty) < 14) {
          ty -= 14; tx = clamp(tx + (tries % 2 ? 14 : -14), 34, W - 34);
          hit = true; break;
        }
      }
      if (!hit) break;
    }
    const t = addText(tx, ty, String(dmg), color, size, { owner, kind: 'dmg', dur: 0.55, vy: -26 });
    t.total = dmg;
    return t;
  }

  function particle(kind, x, y, opts = {}) {
    if (game.particles.length > 420) return;
    game.particles.push({
      kind, x, y, vx: opts.vx || 0, vy: opts.vy || 0, g: opts.g ?? 0, z: opts.z || 0, vz: opts.vz || 0,
      t: 0, dur: opts.dur || 0.5, size: opts.size || 2, col: opts.col || PAL.paper, col2: opts.col2 || null,
      drag: opts.drag ?? 0.9, spin: opts.spin || 0, rot: opts.rot || 0, wob: opts.wob || 0, ph: opts.ph || game.rand() * TAU,
    });
  }

  function burst(x, y, opts = {}) {
    const n = opts.n || 8;
    const cols = opts.cols || [PAL.petal3, PAL.petal4, PAL.petal2];
    for (let i = 0; i < n; i++) {
      const a = (opts.a0 ?? 0) + (opts.spread ?? TAU) * (i / Math.max(1, n)) + (game.rand() - 0.5) * (opts.jitter ?? 0.6);
      const sp = (opts.speed ?? 150) * (0.45 + game.rand() * 0.75);
      particle(opts.kind || 'petal', x, y, {
        vx: Math.cos(a) * sp + (opts.vx || 0), vy: Math.sin(a) * sp * 0.7 + (opts.vy || 0),
        z: opts.z ?? 18 + game.rand() * 16, vz: (opts.vz ?? 60) * (0.4 + game.rand()),
        g: opts.g ?? -150, dur: (opts.dur ?? 0.55) * (0.65 + game.rand() * 0.7),
        size: opts.size || (2 + Math.floor(game.rand() * 2)),
        col: cols[Math.floor(game.rand() * cols.length)], col2: opts.col2 || null,
        spin: 2 + game.rand() * 5, drag: opts.drag ?? 1.4, wob: opts.wob || 0,
      });
    }
  }

  function pixelBurst(x, y) {
    game.flash = Math.max(game.flash, 0.12); game.flashCol = PAL.paper;
    ringFx(x, y - 16, 8, 36, PAL.paper, 0.18, 2, 0.62);
  }

  function ringFx(x, y, r0, r1, color, dur = 0.35, thick = 2, squash = 0.62) {
    game.ringsV = game.ringsV || [];
    game.ringsV.push({ x, y, r0, r1, color, t: 0, dur, thick, squash, kind: 'fx' });
  }

  function slashFx(x, y, ax, ay, range, arc, color = PAL.steel4, c2 = PAL.petal3, dur = 0.17, thick = 3, top = false) {
    game.slashes.push({ x, y, ax, ay, range, arc, color, c2, t: 0, dur, thick, flip: ax < 0, top });
  }

  function spawnFx(name, o = {}) {
    const f = {
      name, x: o.x ?? 0, y: o.y ?? 0, t: 0, dur: o.dur ?? 0.5,
      fps: o.fps || 0, loop: o.loop ?? false, rot: o.rot ?? 0, spin: o.spin ?? 0,
      scale: o.scale ?? 1, sx: o.sx ?? 1, sy: o.sy ?? 1, alpha: o.alpha ?? 1,
      additive: o.additive ?? false, layer: o.layer || 'over',
      vx: o.vx ?? 0, vy: o.vy ?? 0, color: o.color || null,
      x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, ease: o.ease || 'out',
    };
    game.fx.push(f);
    return f;
  }

  function updateFx(dt) {
    for (let i = game.fx.length - 1; i >= 0; i--) {
      const f = game.fx[i];
      f.t += dt;
      if (f.vx) f.x += f.vx * dt;
      if (f.vy) f.y += f.vy * dt;
      if (f.spin) f.rot += f.spin * dt;
      if (f.t >= f.dur) game.fx.splice(i, 1);
    }
  }

  function spawnParticlesOverTarget(t, type) {
    burst(t.x, t.y - 28, {
      n: type === 'heavy' ? 7 : 4, kind: type === 'heavy' ? 'petal' : 'spark',
      cols: type === 'heavy' ? [PAL.petal4, PAL.petal3, PAL.amber4] : [PAL.paper, PAL.amber4, PAL.steel4],
      speed: type === 'heavy' ? 240 : 170, dur: 0.4, vz: 80,
    });
  }

  // -------------------------------------------------------------------------
  // Flow
  // -------------------------------------------------------------------------

  function goTitle() {
    game.input.clearTaps();
    game.scene = 'title';
    game.overlay = null;
    game.bgId = 'title';
    game.player = null; game.enemies = []; game.boss = null;
    game.projectiles = []; game.telegraphs = []; game.zones = []; game.rings = []; game.ringsV = [];
    game.timers = []; game.particles = []; game.texts = []; game.slashes = []; game.afterimages = []; game.fx = [];
    game.dialogue = null; game.draft = null; game.titleCursor = 0;
    setStageFloor(null);
    game.gates = []; game.gateOpen = 0; game.gateNear = null; game.clearPhase = null;
    game.save = normalizeProgress(loadSave());
    game.progress = game.save ? { ...game.save } : newProgress();
    buildTitleItems();
    game.audio.setTrack('title');
  }

  function hasActiveRun(sv) {
    return Boolean(sv && (sv.endingPending || sv.pendingDraft || typeof sv.hp === 'number' || sv.stage > 0 || (sv.skills && sv.skills.length) || (sv.lv && Object.keys(sv.lv).length)));
  }

  function buildTitleItems() {
    const items = [];
    if (game.save && hasActiveRun(game.save)) {
      if (game.save.endingPending) {
        items.push({ id: 'continue', label: 'CONTINUE', sub: 'ENDING · THE MOON REMEMBERS' });
      } else {
        const si = stageInfo(game.save.stage);
        items.push({ id: 'continue', label: 'CONTINUE', sub: `${si.region.act} · ${si.kind === 'boss' ? BOSSES[si.region.boss].name : si.region.name}` });
      }
    }
    items.push({ id: 'new', label: 'NEW RUN', sub: 'ENTER MIRROR HALL' });
    const moon = (game.save && game.save.meta && game.save.meta.moon) || (game.progress && game.progress.meta && game.progress.meta.moon) || 0;
    items.push({ id: 'mirror', label: 'MIRROR', sub: `MOON ${moon} · CLEARS ${(game.save && game.save.clears) || 0}` });
    items.push({ id: 'settings', label: 'SETTINGS', sub: '' });
    game.titleItems = items;
    game.titleCursor = clamp(game.titleCursor, 0, items.length - 1);
  }

  function newGame() {
    const prevSave = game.progress || {};
    const prevMeta = (game.save && game.save.meta) ? game.save.meta : prevSave.meta || defaultMeta();
    const meta = { ...defaultMeta(), ...JSON.parse(JSON.stringify(prevMeta)) };
    const seen = Array.isArray(prevSave.seen) ? [...prevSave.seen] : [];
    const tutDone = Boolean(prevSave.tutorialDone);
    clearSave();
    game.progress = newProgress();
    game.progress.meta = meta;
    game.progress.seen = seen;
    game.progress.tutorialDone = tutDone;
    game.save = null;
    game.time = 0;
    saveProgress();
    enterHub();
  }

  function enterHub() {
    game.input.clearTaps();
    game.scene = 'hub';
    game.overlay = null;
    game.bgId = 'sanctumBoss';
    setStageFloor('sanctumBoss');
    game.player = null; game.enemies = []; game.boss = null;
    game.projectiles = []; game.telegraphs = []; game.zones = []; game.rings = []; game.ringsV = [];
    game.timers = []; game.particles = []; game.texts = []; game.slashes = []; game.afterimages = []; game.fx = [];
    game.dialogue = null; game.draft = null; game.gates = []; game.clearPhase = null;
    game.hub = { x: 320, y: 300, face: 1, moving: false, runT: 0, near: null, msg: null };
    game.audio.setTrack('title');
  }

  const HUB_STATIONS = [
    { id: 'gate', x: 320, y: 132, r: 56, label: 'DESCENT', anchorY: 236, block: 44, talkR: 50 },
    { id: 'mirror', x: 140, y: 196, r: 52, label: 'MIRROR', anchorY: 298, block: 34, talkR: 52 },
    { id: 'arsenal', x: 238, y: 146, r: 46, label: 'ARSENAL', anchorY: 254, block: 34, talkR: 56 },
    { id: 'kiku', x: 500, y: 196, r: 52, label: 'KIKU', anchorY: 298, block: 34, talkR: 52 },
  ];
  const KIKU_HUB_LINES = [
    'THE MIRROR KEEPS WHAT YOU SPEND, KEEPER.',
    'TRY ANOTHER WEAPON AT THE RACK. A FAN OR AN ODACHI CHANGES THE RHYTHM.',
    'STAND IN A GATE TO CHOOSE YOUR PATH. THE RING FILLS AS YOU STAY.',
    'PARRY, THEN CAST. THE MIRROR REWARDS RHYTHM.',
    'MOON SHARDS BUY PERMANENT RANKS AT THE MIRROR.',
  ];

  function startRunFromHub() {
    game.scene = 'play';
    game.hub.msg = null;
    if (!game.progress.seen.includes('cold_open')) startDialogue('cold_open', () => { startStage(0); });
    else startStage(0);
  }

  function updateHub(dt) {
    const h = game.hub || (game.hub = { x: 320, y: 300, face: 1, moving: false, runT: 0, near: null, msg: null });
    if (game.overlay) return;
    if (h.msg) {
      if (game.input.tap('confirm') || game.input.tap('light') || game.input.tap('pause')) { h.msg = null; game.audio.sfx('ui'); }
      return;
    }
    const ax = (game.input.down('right') ? 1 : 0) - (game.input.down('left') ? 1 : 0);
    const ay = (game.input.down('down') ? 1 : 0) - (game.input.down('up') ? 1 : 0);
    const l = Math.hypot(ax, ay);
    h.moving = Boolean(ax || ay);
    if (h.moving) {
      const nx = h.x + (ax / (l || 1)) * 190 * dt, ny = h.y + (ay / (l || 1)) * 150 * dt;
      const hc = clampToStageFloor('sanctumBoss', nx, ny, 14);
      h.x = hc.x; h.y = Math.min(hc.y, 330);
      // Solid station props: walk around them, never through/under the art.
      for (const st of HUB_STATIONS) {
        const by = st.y + 24, R = st.block || 34;
        let dx = h.x - st.x, dy = h.y - by;
        const d = Math.hypot(dx, dy);
        if (d < R) {
          if (d < 0.001) { dx = 0; dy = 1; }
          const inv = R / Math.max(0.001, Math.hypot(dx, dy));
          h.x = st.x + dx * inv; h.y = by + dy * inv;
        }
      }
      const hf = clampToStageFloor('sanctumBoss', h.x, h.y, 12);
      h.x = hf.x; h.y = Math.min(hf.y, 330);
      if (Math.abs(ax) > 0.01) h.face = ax < 0 ? -1 : 1;
      h.runT += dt;
    } else h.runT = 0;
    h.near = null;
    let best = 1e9;
    for (const st of HUB_STATIONS) {
      const dd = Math.hypot(h.x - st.x, h.y - (st.anchorY ?? st.y));
      if (dd < (st.talkR || 40) && dd < best) { best = dd; h.near = st; }
    }
    if (game.input.tap('pause')) { game.audio.sfx('ui'); goTitle(); return; }
    if (game.input.tap('confirm') || game.input.tap('light')) {
      if (!h.near) return;
      const st = h.near;
      if (st.id === 'gate') { game.audio.sfx('confirm'); startRunFromHub(); }
      else if (st.id === 'mirror') { game.audio.sfx('ui'); game.overlay = 'mirror'; game.overlayReturn = 'hub'; game.overlayCursor = 0; }
      else if (st.id === 'arsenal') {
        const order = ['katana', 'fan', 'odachi'];
        const cur = game.progress.meta.weapon || 'katana';
        const next = order[(order.indexOf(cur) + 1) % order.length];
        game.progress.meta.weapon = next;
        saveProgress();
        game.audio.sfx('pick');
        h.msg = { who: 'ARSENAL', text: `${weaponById(next).name} — ${weaponById(next).desc}` };
      } else if (st.id === 'kiku') {
        const clears = game.progress.clears || 0;
        const lines = clears > 0
          ? [`YOU BROUGHT THE MOON BACK ${clears === 1 ? 'ONCE' : clears + ' TIMES'}. THE HALL REMEMBERS, KEEPER.`].concat(KIKU_HUB_LINES)
          : KIKU_HUB_LINES;
        const idx = (game.hubTalkIdx || 0) % lines.length;
        game.hubTalkIdx = idx + 1;
        game.audio.sfx('ui');
        h.msg = { who: 'KIKU', text: lines[idx] };
      }
    }
  }

  function startDialogue(id, onEnd) {
    const lines = DIALOGUE[id];
    if (!lines || !lines.length) { if (onEnd) onEnd(); return; }
    game.dialogue = { id, lines, i: 0, chars: 0, t: 0, onEnd };
    if (!game.progress.seen.includes(id)) game.progress.seen.push(id);
    game.scene = 'dialogue';
    game.audio.sfx('ui');
  }

  function finishDialogue() {
    const d = game.dialogue;
    if (!d) return;
    game.dialogue = null;
    if (game.scene === 'dialogue') game.scene = 'play';
    const cb = d.onEnd;
    if (cb) cb();
  }

  function startStage(index, opts = {}) {
    if (index >= TOTAL_STAGES) { showEnding(); return; }
    const info = stageInfo(index);
    const prevStage = game.progress.stage;
    game.progress.stage = index;
    game.stageIndex = index;
    game.region = info.region;
    game.regionIndex = info.regionIndex;
    game.kind = info.kind;
    game.bgId = info.kind === 'boss' ? info.region.bgBoss : info.region.bg;
    game.stageTime = 0;
    game.clearedT = 0;
    game.awaitingClear = false;
    game.overlay = null;
    game.hitstop = 0; game.slowmo = 0; game.shake = 0; game.flash = 0; game.zoom = 0;
    game.enemies = []; game.boss = null; game.projectiles = []; game.telegraphs = []; game.zones = [];
    game.rings = []; game.ringsV = []; game.timers = []; game.particles = []; game.texts = []; game.slashes = [];
    game.afterimages = []; game.fx = []; game.draft = null; game.dialogue = null; game.shop = null; game.event = null;
    game.progress.pendingDraft = null;
    game.progress.clearedStage = null;
    game.gates = []; game.gateOpen = 0; game.gateNear = null; game.clearPhase = null; game.bossCall = null; game.breakT = 0;
    game.waveIndex = 0; game.waveDelay = 0.55; game.waves = info.kind === 'arena' ? info.region.waves : [];
    game.tutorialT = index === 0 && !game.progress.tutorialDone && !game.tutorialDone ? TUTORIAL_STEP_TIME : 0;
    game.tutorialStep = 0;
    game.bloomT = 0;
    game.cam = { x: 0, y: 0 };
    game.rand = rng32(1000 + index * 77 + (game.progress.deaths || 0) * 13);

    // Opening Hand meta: a fresh run starts with one random active skill.
    if (index === 0 && game.progress.skills.length === 0 && game.progress.meta && game.progress.meta.hand) {
      const actives = Object.keys(SKILLS).filter((id) => SKILLS[id].kind === 'active');
      if (actives.length) {
        const pick = actives[Math.min(actives.length - 1, Math.floor(game.rand() * actives.length))];
        game.progress.skills = [pick];
        game.progress.lv = { [pick]: 1 };
      }
    }
    game.player = createPlayer();
    game.player.maxHp = maxHpOf(game.progress);
    const carryHp = typeof game.progress.hp === 'number' ? game.progress.hp : game.player.maxHp;
    game.player.hp = clamp(carryHp, 1, game.player.maxHp);
    game.progress.hp = game.player.hp;
    if (info.kind === 'boss') {
      spawnBoss(info.region.boss);
      game.stageIntro = 2.4;
    } else {
      game.stageIntro = 1.8;
    }
    game.scene = 'play';
    game.input.clearTaps();
    game.audio.sfx('gate');
    game.audio.setTrack(info.kind === 'boss' ? 'boss' : info.region.music);
    if (!opts.fromContinue && !opts.retry) saveProgress();
    else if (opts.retry) { game.progress.stage = index; saveProgress(); }

    // Pre-final conversation, once, right before the Mirror Thief arena.
    if (info.kind === 'boss' && info.region.boss === 'mirror_thief' && !game.progress.seen.includes('thief')) {
      startDialogue('thief', () => { /* fight resumes */ });
      saveProgress();
    }
  }

  function retryStage() {
    game.overlay = null;
    game.deathOverlayT = 0;
    // Final boss already defeated: go to the ending, never replay the kill.
    if (game.progress.endingPending || (game.kind === 'boss' && game.stageIndex >= TOTAL_STAGES - 1 && game.progress.clearedStage === game.stageIndex)) { showEnding(); return; }
    // A cleared chamber is not replayed: stay on its gates or open its draft.
    if (game.progress.pendingDraft) {
      if (game.progress.pendingDraft.gate === 'boon') enterDraft();
      else { game.gates = game.gates.length ? game.gates : makeGates(); game.clearPhase = 'gates'; }
      return;
    }
    // Restart carries the keeper's actual current petals (no free heal from
    // stale stage-entry HP).
    if (game.player && !game.player.dead) {
      game.progress.hp = clamp(Math.round(game.player.hp), 1, game.player.maxHp);
    }
    startStage(game.progress.stage, { retry: true });
  }

  // Death ends the run: build and floor progress reset, Moon shards persist.
  function retryRun() {
    game.overlay = null;
    game.deathOverlayT = 0;
    game.time = 0;
    game.progress.stage = 0;
    game.progress.skills = [];
    game.progress.lv = {};
    game.progress.hp = null;
    game.progress.pendingDraft = null;
    game.progress.healedStage = -1;
    game.progress.clearedStage = null;
    game.progress.usedRevive = false; game.progress.endingPending = false; game.progress.endingPaid = false; game.progress.gilt = 0;
    game.progress.eliteClaims = [];
    saveProgress();
    enterHub();
  }

  function showEnding() {
    game.scene = 'ending';
    game.endingT = 0;
    game.progress.endingPending = true;
    game.progress.endingPaid = true;
    game.progress.clearedStage = null;
    game.gates = []; game.clearPhase = null;
    if (game.lastMoon == null) game.lastMoon = 80;
    game.save = JSON.parse(JSON.stringify(game.progress));
    writeSave(game.save);
    game.audio.setTrack('ending');
    game.audio.sfx('bell');
  }

  // -------------------------------------------------------------------------
  // Player
  // -------------------------------------------------------------------------

  function skillLvl(id) { return game.progress.lv[id] || 0; }
  function hasSkill(id) { return skillLvl(id) > 0; }
  function activeSlots() { return game.progress.skills; }
  function reachMul() { return 1 + 0.22 * skillLvl('long-reach'); }
  function moonMul() { return 1 + 0.15 * clamp(skillLvl('moon-siphon'), 0, 3); }
  function dashMax() { return 1 + (skillLvl('wind-step') >= 1 ? 1 : 0); }
  function dashRecharge() { return DASH_RECHARGE * (1 - 0.12 * skillLvl('wind-step')); }

  function createPlayer() {
    const p = {
      x: 320, y: 292, r: 12, vx: 0, vy: 0, aimX: 1, aimY: 0, face: 1,
      hp: MAX_HP, maxHp: MAX_HP,
      state: 'idle', stateT: 0, atk: null, combo: 0, comboT: 0,
      buf: {}, dashCharges: dashMax(), dashMax: dashMax(), dashRechargeT: 0, dashT: 0, dashDirX: 1, dashDirY: 0, cleaveRepeatT: 0,
      dashBuf: null, inv: 0, hurtT: 0, parryT: 0, parryCd: 0, parrySuccessT: 0,
      flipCd: 0, flipT: 0, flipStruck: false, form: 'sakura',
      chargeT: 0, hitFlash: 0, moveT: 0, moving: false, runT: 0,
      bloom: 0, bloomT: 0, shield: 0, shieldT: 0, heartCd: 0, foxfireT: 0, riposteT: 0,
      cds: {}, dead: false, deadT: 0, afterT: 0, dodgeFx: false,
      castT: 0, castFx: null, castCd: 0,
      style: 0, styleT: 0, styleRankUp: 0,
    };
    return p;
  }

  function bufferInputs(p) {
    const list = ['light', 'heavy', 'dash', 'parry', 'flip', 'cast', 'skill1', 'skill2', 'skill3'];
    for (const a of list) {
      if (p.buf[a] > 0) p.buf[a] -= 1 / 60;
      if (game.input.tap(a)) p.buf[a] = BUFFER_TIME;
    }
  }

  function consume(p, a) { p.buf[a] = 0; }

  function playerFlipX(p) {
    return p.aimX < 0;
  }

  function setAimFromMove(p, ax, ay) {
    if (ax || ay) {
      const l = Math.hypot(ax, ay) || 1;
      p.aimX = ax / l; p.aimY = ay / l;
      if (Math.abs(ax) > 0.01) p.face = ax < 0 ? -1 : 1;
    }
  }

  function startDash(p, dx, dy) {
    if (p.dashCharges < 1) return false;
    if (dx === 0 && dy === 0) { dx = p.aimX; dy = p.aimY; }
    const l = Math.hypot(dx, dy) || 1;
    p.dashDirX = dx / l; p.dashDirY = dy / l;
    p.aimX = p.dashDirX; p.aimY = p.dashDirY;
    if (Math.abs(dx) > 0.01) p.face = dx < 0 ? -1 : 1;
    p.dashCharges -= 1;
    if (p.dashCharges === p.dashMax - 1) p.dashRechargeT = 0;
    p.state = 'dash'; p.stateT = 0; p.dashT = 0;
    p.dashBuf = null; p.dodgeFx = false;
    p.atk = null;
    consume(p, 'dash');
    game.audio.sfx('dash');
    particle('puff', p.x, p.y, { kind: 'puff', col: PAL.steel2, size: 6, dur: 0.3, vz: 10, z: 2, vx: -p.dashDirX * 20, vy: -p.dashDirY * 10 });
    if (p.foxfireT > 0) {
      // Foxfire Step: ignite a short trail along the dash.
      spawnFx('foxfireBurst', { x: p.x, y: p.y - 4, dur: 0.3, sy: 0.8, scale: 0.7 });
      game.zones = game.zones.filter((z) => z.kind !== 'foxfire');
      addZone({ x: p.x, y: p.y, r: 26, dmg: 4 + 2 * skillLvl('foxfire-step'), team: 'player', dur: 3.0, tick: 0.45, kind: 'foxfire', dot: true });
    }
    return true;
  }

  function startParry(p) {
    if (p.parryCd > 0) return false;
    p.state = 'parry'; p.stateT = 0; p.parryT = 0; p.parryCd = PARRY_TOTAL + 0.16; p.atk = null;
    consume(p, 'parry');
    p.vx = 0; p.vy = 0;
    game.audio.sfx('swing');
    return true;
  }

  function startFlip(p) {
    if (p.flipCd > 0) return false;
    p.state = 'flip'; p.stateT = 0; p.flipT = 0; p.flipStruck = false;
    p.dodgeFx = false; p.atk = null;
    p.form = p.form === 'sakura' ? 'ink' : 'sakura';
    p.flipCd = FLIP_CD;
    consume(p, 'flip');
    game.audio.sfx('cast');
    ringFx(p.x, p.y - 12, 10, 58, p.form === 'ink' ? PAL.fox3 : PAL.petal3, 0.26, 3, 0.7);
    burst(p.x, p.y - 22, { n: 10, kind: 'petal', cols: p.form === 'ink' ? [PAL.fox3, PAL.fox4, PAL.steel3] : [PAL.petal3, PAL.petal4, PAL.paper], speed: 150, dur: 0.45, vz: 40 });
    return true;
  }

  // Soft aim: a standing swing snaps toward the nearest foe within reach so
  // keyboard combat never whiffs because an enemy stood a few degrees off.
  function autoAim(p, range = 150, maxAngle = 1.15) {
    let best = null, bd = 1e9;
    const aimAng = Math.atan2(p.aimY, p.aimX);
    for (const t of targets()) {
      const dx = t.x - p.x, dy = t.y - p.y;
      const d = Math.hypot(dx, dy) - t.r;
      if (d <= range && d < bd) {
        if (Math.abs(angleDiff(Math.atan2(dy, dx), aimAng)) > maxAngle) continue;
        bd = d; best = t;
      }
    }
    if (!best) return null;
    const dx = best.x - p.x, dy = best.y - p.y;
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  }

  // Full-circle nearest target used for chain re-aim and dash-attack exits:
  // a target that circles behind the keeper is still valid after a buffered link.
  function nearestTargetAny(p, range = 240) {
    let best = null, bd = 1e9;
    for (const t of targets()) {
      const d = Math.hypot(t.x - p.x, t.y - p.y) - t.r;
      if (d <= range && d < bd) { bd = d; best = t; }
    }
    if (!best) return null;
    const dx = best.x - p.x, dy = best.y - p.y;
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  }

  // Soft auto-aim used by every attack and skill: snap to the nearest foe in
  // reach regardless of whether the keeper is moving, so keyboard combat
  // never swings away from the target.
  function softAim(p, range = 190) {
    const best = autoAim(p, range);
    if (!best) return false;
    p.aimX = best[0]; p.aimY = best[1];
    if (Math.abs(best[0]) > 0.01) p.face = best[0] < 0 ? -1 : 1;
    return true;
  }

  function startAttack(p, def, dirX, dirY) {
    const wid = game.progress.meta && game.progress.meta.weapon;
    if (def && WEAPONS[wid]) {
      const w = WEAPONS[wid];
      const cm = def.name === 'cleave' ? clamp(skillLvl('cleave-mastery'), 0, 3) : 0;
      const keen = 1 + 0.08 * clamp(skillLvl('keen-edge'), 0, 3);
      const dashBonus = def.name === 'dashatk' ? 1 + 0.25 * clamp(skillLvl('dash-fang'), 0, 3) : 1;
      def = { ...def, dmg: Math.max(1, Math.round(def.dmg * w.dmg * (1 + 0.15 * cm) * keen * dashBonus)), range: Math.round(def.range * w.reach * (1 + 0.06 * cm)), kb: Math.round(def.kb * w.kb), lunge: Math.round(def.lunge * w.lunge * 10) / 10 };
    }
    const l = Math.hypot(dirX, dirY) || 1;
    const prevAimX = p.aimX, prevAimY = p.aimY;
    const prevDef = p.state === 'attack' && p.atk ? p.atk.def.name : null;
    p.aimX = dirX / l; p.aimY = dirY / l;
    p.state = 'attack'; p.stateT = 0;
    p.atk = { def, t: 0, hit: new Set(), fxDone: false, fxDone2: false, chargeMul: 1, riposte: p.riposteT > 0 && !def.skill, ghostT: 0, from: prevDef, fromAimX: prevAimX, fromAimY: prevAimY };
    if (p.atk.riposte) { p.riposteT = 0; }
    p.comboT = 0.55;
    p.ghostX = p.x; p.ghostY = p.y;
    if (def.name === 'light1') p.combo = 1;
    else if (def.name === 'light2') p.combo = 2;
    else if (def.name === 'light3') p.combo = 0;
    else if (def.name === 'heavy' || def.name === 'dashatk') p.combo = 0;
    if (Math.abs(dirX) > 0.01) p.face = dirX < 0 ? -1 : 1;
    p.vx = 0; p.vy = 0;
  }

  function startLight(p, index) {
    const fromMove = Math.hypot(p.moving ? 1 : 0, 0);
    let dx = p.aimX, dy = p.aimY;
    startAttack(p, LIGHT[index], dx, dy);
    consume(p, 'light');
    p.stateT = 0;
  }

  function startHeavy(p) {
    startAttack(p, HEAVY, p.aimX, p.aimY);
    consume(p, 'heavy');
  }

  function startCleave(p) {
    startAttack(p, CLEAVE, p.aimX, p.aimY);
    consume(p, 'heavy');
    game.audio.sfx('heavy');
  }

  function startDashAttack(p) {
    startAttack(p, DASH_ATK, p.dashDirX, p.dashDirY);
    p.aimX = p.dashDirX; p.aimY = p.dashDirY;
  }

  function basicCast(p) {
    if (p.castCd > 0) return false;
    const cdr = clamp(Number((game.progress.meta && game.progress.meta.castCd) || 0), 0, 2);
    p.castCd = BASIC_CAST_CD * (1 - 0.15 * cdr);
    // Instant cast: fires on the press tick and never locks movement or attacks.
    softAim(p, 260);
    const ax = p.aimX, ay = p.aimY;
    const ink = p.form === 'ink';
    spawnProj({
      x: p.x + ax * 24, y: p.y + ay * 24 - 8, vx: ax * 430, vy: ay * 430, r: 16,
      dmg: Math.round(16 * (ink ? 1.15 : 1)), team: 'player', kind: 'blade',
      pierce: ink ? 2 : 1, life: 0.82, color: ink ? PAL.fox3 : PAL.petal3,
    });
    spawnFx('castRing', { x: p.x, y: p.y + 1, dur: 0.18, scale: 0.5, layer: 'floor' });
    burst(p.x + ax * 20, p.y + ay * 14 - 14, { n: 3, kind: 'spark', cols: ink ? [PAL.fox3, PAL.fox4] : [PAL.petal3, PAL.paper], speed: 110, dur: 0.22 });
    kickZoom(0.006);
    game.audio.sfx('swing2');
    return true;
  }

  function startCharge(p) {
    p.state = 'charge'; p.stateT = 0; p.chargeT = 0; p.atk = null;
    consume(p, 'heavy');
  }

  function tryCastBuffered(p, allowEarly) {
    const sl = activeSlots();
    for (let i = 0; i < 3; i++) {
      const key = 'skill' + (i + 1);
      if (p.buf[key] > 0 && sl[i]) {
        const id = sl[i];
        if ((p.cds[id] || 0) <= 0) {
          consume(p, key);
          castSkill(p, id, i);
          return true;
        }
      }
    }
    if (p.buf.flip > 0 && p.flipCd <= 0) { consume(p, 'flip'); return startFlip(p); }
    if (p.buf.parry > 0 && p.parryCd <= 0) { consume(p, 'parry'); return startParry(p); }
    return false;
  }

  function castSkill(p, id, slot) {
    const lvl = skillLvl(id);
    const mul = 1 + 0.25 * (lvl - 1);
    const def = SKILLS[id];
    const flow = 1 - 0.08 * clamp(skillLvl('flow-state'), 0, 3);
    const cd = def.cd * (1 - 0.12 * (lvl - 1)) * flow;
    p.cds[id] = cd;
    p.state = 'cast'; p.stateT = 0; p.castT = 0.14; p.atk = null;
    p.castFx = id;
    if (!softAim(p, 280) && p.moving) { /* keep move aim */ }
    const ax = p.aimX, ay = p.aimY;
    const px = p.x, py = p.y;
    game.audio.sfx('skill');
    game.flash = Math.max(game.flash, 0.1); game.flashCol = def.color;
    kickZoom(0.022);
    spawnFx('castRing', { x: px, y: py + 1, dur: 0.34, scale: 1 + 0.08 * (lvl - 1), layer: 'floor' });

    switch (id) {
      case 'petal-storm': {
        spawnFx('petalStorm', { x: px, y: py - 2, dur: 0.5, scale: 1 + 0.08 * (lvl - 1) });
        ringFx(px, py, 20, 108, PAL.petal3, 0.32, 4, 0.62);
        burst(px, py - 18, { n: 36, kind: 'petal', cols: [PAL.petal3, PAL.petal4, PAL.petal2, PAL.petal1], speed: 320, dur: 0.8, vz: 90 });
        areaHit(px, py, 106 + (lvl - 1) * 6, 24 * mul, { poise: 2, kb: 220, skill: true, heavy: true });
        if (hasSkill('tempest-bloom') && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + 1); game.progress.hp = p.hp; addText(p.x, p.y - 90, '+1', PAL.petal4, 1); game.audio.sfx('heal'); }
        kickZoom(0.035);
        break;
      }
      case 'chain-draw': {
        const len = 210 + 14 * (lvl - 1);
        const ex = px + ax * len, ey = py + ay * len;
        spawnFx('chainBeam', { x1: px, y1: py - 16, x2: ex, y2: ey - 16, dur: 0.4, color: def.color });
        burst(px + ax * 20, py + ay * 12 - 18, { n: 6, kind: 'spark', cols: [PAL.fox3, PAL.steel3], speed: 130, dur: 0.25 });
        for (const t of targets()) {
          const proj = pointSeg(t.x, t.y, px, py, ex, ey);
          if (proj.d < (34 + (lvl - 1) * 4) + t.r) {
            dealHit(t, 18 * mul, { poise: 1, kb: 0, skill: true, bloom: 6, noKnock: true });
            if (!t.dead) {
              const dx = px - t.x, dy = py - t.y;
              const d = Math.hypot(dx, dy) || 1;
              const want = Math.min(d, 70 + (lvl - 1) * 10);
              if (!t.isBoss) { t.x = px + (dx / d) * want * -1; t.y = py + (dy / d) * want * -1; clampFloor(t); }
              t.kx = (dx / d) * 175; t.ky = (dy / d) * 175;
              burst(t.x, t.y - 24, { n: 8, kind: 'spark', cols: [PAL.fox3, PAL.steel3, PAL.paper], speed: 150, dur: 0.35 });
              spawnFx('mirrorBurst', { x: t.x, y: t.y - 22, dur: 0.24, scale: 0.42 });
            }
          }
        }
        kickZoom(0.028);
        break;
      }
      case 'mirror-image': {
        const len = 200 + 12 * (lvl - 1);
        const ex = px + ax * len, ey = py + ay * len;
        spawnFx('mirrorDash', { x1: px, y1: py, x2: ex, y2: ey, dur: 0.32 });
        later(0.08, () => {
          const rot = Math.atan2(ay * 0.8, ax);
          spawnFx('mirrorCut', { x: px + ax * len * 0.82, y: py + ay * len * 0.82 - 24, rot, dur: 0.26 });
          spawnFx('mirrorBurst', { x: px + ax * len * 0.58, y: py + ay * len * 0.58 - 22, dur: 0.34 });
          if (lvl >= 2) spawnFx('mirrorCut', { x: px + ax * len * 0.55, y: py + ay * len * 0.55 - 20, rot: rot + 2.2, dur: 0.26, sy: -1 });
          game.slashes.push({ kind: 'line', x: px, y: py - 26, x2: ex, y2: ey - 26, color: PAL.steel4, c2: PAL.fox3, t: 0, dur: 0.25, thick: 5 });
          for (const t of targets()) {
            const proj = pointSeg(t.x, t.y, px, py, ex, ey);
            if (proj.d < 30 + t.r) {
              dealHit(t, 15 * mul, { poise: 1, kb: 90, skill: true, bloom: 4 });
              if (!t.dead) dealHit(t, 15 * mul, { poise: 1, kb: 160, skill: true, bloom: 4 });
            }
          }
          burst(ex, ey - 22, { n: 14, kind: 'petal', cols: [PAL.fox3, PAL.steel4, PAL.petal3], speed: 200, dur: 0.45 });
        });
        p.inv = Math.max(p.inv, 0.16);
        kickZoom(0.035);
        break;
      }
      case 'glass-bell': {
        const rr = 108 + (lvl - 1) * 5;
        spawnFx('glassBell', { x: px, y: py - 2, dur: 0.42, sy: 0.72, scale: 1 + (lvl - 1) * 0.04 });
        addZone({
          x: px, y: py, r: rr, dmg: 12 * mul, team: 'player', dur: 0.38, tick: 9, kind: 'bell', stun: 1.5 + (lvl - 1) * 0.15, oneShot: true,
          onDone: () => {
            spawnFx('glassShatter', { x: px, y: py - 4, dur: 0.55, sy: 0.72 });
            burst(px, py - 10, { n: 18, kind: 'spark', cols: [PAL.amber4, PAL.paper, PAL.amber3], speed: 240, dur: 0.5, vz: 80 });
            kickZoom(0.04);
          },
        });
        break;
      }
      case 'foxfire-step': {
        p.foxfireT = 4 + (lvl >= 3 ? 1 : 0);
        spawnFx('foxfireBurst', { x: px, y: py - 4, dur: 0.36, sy: 0.8 });
        ringFx(px, py, 16, 64, PAL.fox3, 0.3, 3, 0.62);
        burst(px, py - 20, { n: 12, kind: 'ember', cols: [PAL.fox3, PAL.fox4, PAL.amber3], speed: 150, dur: 0.55 });
        kickZoom(0.02);
        break;
      }
      case 'ink-tide': {
        spawnProj({ x: px + ax * 26, y: py + ay * 26 - 8, vx: ax * 380, vy: ay * 380, r: 28 + (lvl - 1) * 3, dmg: 22 * mul, team: 'player', kind: 'tide', pierce: 99, life: 0.72, slowT: 1.6, skill: true });
        burst(px + ax * 24, py + ay * 18 - 18, { n: 12, kind: 'ink', cols: [PAL.ink1, PAL.steel1, PAL.fox3], speed: 190, dur: 0.38, vx: ax * 80, vy: ay * 60 });
        game.audio.sfx('dash');
        kickZoom(0.03);
        break;
      }
      case 'plum-rain': {
        const ts = targets();
        ts.sort((a, b) => dist(a.x, a.y, px, py) - dist(b.x, b.y, px, py));
        const picks = ts.slice(0, Math.min(5, Math.max(2, ts.length)));
        if (!picks.length) picks.push({ x: px + ax * 90, y: py + ay * 60, fake: true });
        picks.forEach((t, i) => {
          const tx = clamp(t.x, FLOOR.x0, FLOOR.x1), ty = clamp(t.y, FLOOR.y0, FLOOR.y1);
          later(0.06 * i, () => {
            spawnFx('plumMark', { x: tx, y: ty - 1, dur: 0.56, loop: true, sy: 0.9 });
            spawnFx('plumBolt', { x: tx, y: ty - 64, vy: 112, dur: 0.57, loop: true, fps: 24 });
            addTelegraph({
              shape: 'circle', x: tx, y: ty, r: 38, dur: 0.5, style: 'petal',
              onFire: () => {
                spawnFx('plumBurst', { x: tx, y: ty - 12, dur: 0.42, scale: 1 + 0.06 * (lvl - 1) });
                areaHit(tx, ty, 40 + (lvl - 1) * 3, 14 * mul, { poise: 1, kb: 60, skill: true, bloom: 4 });
                burst(tx, ty - 10, { n: 14, kind: 'petal', cols: [PAL.petal3, PAL.petal4, PAL.petal2], speed: 170, dur: 0.65, vz: 60 });
                ringFx(tx, ty, 8, 44, PAL.petal3, 0.3, 2, 0.62);
              },
            });
          });
        });
        break;
      }
      case 'sakura-guard': {
        p.shield = 2 + (lvl - 1);
        // Duration stays below cooldown at every rank (5 / 5.4 / 5.8s vs
        // 9 / 7.92 / 6.84s) so the ward cannot be kept up permanently.
        p.shieldT = 4.1 + 0.1 * (lvl - 1);
        spawnFx('petalStorm', { x: px, y: py - 4, dur: 0.3, scale: 0.55 });
        ringFx(px, py - 20, 14, 52, PAL.petal3, 0.4, 3, 0.8);
        burst(px, py - 20, { n: 16, kind: 'petal', cols: [PAL.petal3, PAL.petal4, PAL.paper], speed: 150, dur: 0.5, vz: 50 });
        p.inv = Math.max(p.inv, 0.2);
        kickZoom(0.025);
        game.audio.sfx('heal');
        break;
      }
      case 'fox-swap': {
        const len = 130 + 14 * (lvl - 1);
        const ec = clampToStageFloor(game.bgId, px + ax * len, py + ay * len, 8);
        const ex = ec.x, ey = ec.y;
        spawnFx('mirrorDash', { x1: px, y1: py, x2: ex, y2: ey, dur: 0.28 });
        spawnFx('foxfireBurst', { x: px, y: py - 4, dur: 0.34, sy: 0.8 });
        spawnFx('foxfireBurst', { x: ex, y: ey - 4, dur: 0.34, sy: 0.8 });
        ringFx(px, py, 14, 54, PAL.fox3, 0.26, 3, 0.62);
        ringFx(ex, ey, 14, 66, PAL.fox3, 0.28, 3, 0.62);
        for (const t of targets()) {
          const pr = pointSeg(t.x, t.y, px, py, ex, ey);
          if (pr.d < 30 + t.r) dealHit(t, 18 * mul, { poise: 1, kb: 130, skill: true, bloom: 4, dirX: ax, dirY: ay });
        }
        p.x = ex; p.y = ey; p.inv = Math.max(p.inv, 0.28);
        p.vx = 0; p.vy = 0;
        burst(ex, ey - 20, { n: 12, kind: 'ember', cols: [PAL.fox3, PAL.fox4, PAL.petal3], speed: 170, dur: 0.45 });
        kickZoom(0.032);
        break;
      }
      case 'lotus-bloom': {
        const tx = clamp(px + ax * 140, FLOOR.x0 + 20, FLOOR.x1 - 20);
        const ty = clamp(py + ay * 96, FLOOR.y0 + 12, FLOOR.y1 - 8);
        spawnFx('plumMark', { x: tx, y: ty - 1, dur: 0.6, loop: true, sy: 1 });
        addTelegraph({
          shape: 'circle', x: tx, y: ty, r: 62, dur: 0.55, style: 'petal',
          onFire: () => {
            spawnFx('plumBurst', { x: tx, y: ty - 10, dur: 0.44, scale: 1.25 });
            spawnFx('petalStorm', { x: tx, y: ty - 4, dur: 0.42, scale: 0.75 });
            ringFx(tx, ty, 18, 70, PAL.petal3, 0.32, 4, 0.62);
            areaHit(tx, ty, 64, 24 * mul, { poise: 2, kb: 170, skill: true, heavy: true, bloom: 5 });
            burst(tx, ty - 12, { n: 22, kind: 'petal', cols: [PAL.petal3, PAL.petal4, PAL.amber4], speed: 220, dur: 0.62, vz: 75 });
            kickZoom(0.03);
          },
        });
        break;
      }
      case 'blade-flurry': {
        const base = Math.atan2(ay, ax);
        const n = 3 + (lvl >= 3 ? 2 : 0);
        for (let i = 0; i < n; i++) {
          const ang = base + (i - (n - 1) / 2) * 0.2;
          spawnProj({
            x: px + Math.cos(ang) * 22, y: py + Math.sin(ang) * 16 - 8,
            vx: Math.cos(ang) * 470, vy: Math.sin(ang) * 470, r: 13,
            dmg: Math.round(12 * mul), team: 'player', kind: 'blade', pierce: lvl >= 2 ? 2 : 1, life: 0.72, color: PAL.steel4,
          });
        }
        spawnFx('mirrorCut', { x: px + ax * 44, y: py + ay * 32 - 22, rot: base, dur: 0.22 });
        burst(px + ax * 24, py + ay * 16 - 18, { n: 8, kind: 'spark', cols: [PAL.steel4, PAL.petal3, PAL.paper], speed: 170, dur: 0.3 });
        kickZoom(0.026);
        break;
      }
      case 'star-needle': {
        const base = Math.atan2(ay, ax);
        for (let i = -1; i <= 1; i++) {
          const ang = base + i * 0.17;
          spawnProj({ x: px + Math.cos(ang) * 20, y: py + Math.sin(ang) * 16 - 8, vx: Math.cos(ang) * 520, vy: Math.sin(ang) * 520, r: 11, dmg: Math.round(13 * mul), team: 'player', kind: 'blade', pierce: 2, life: 0.7, color: PAL.steel4 });
        }
        spawnFx('mirrorCut', { x: px + ax * 40, y: py + ay * 30 - 22, rot: Math.atan2(ay, ax), dur: 0.24 });
        burst(px + ax * 24, py + ay * 16 - 18, { n: 8, kind: 'spark', cols: [PAL.steel4, PAL.steel3, PAL.paper], speed: 190, dur: 0.32 });
        kickZoom(0.026);
        break;
      }
      case 'cinder-fan': {
        const base = Math.atan2(ay, ax);
        for (let i = 0; i < 5; i++) {
          const ang = base + (i - 2) * 0.2;
          spawnProj({ x: px + Math.cos(ang) * 18, y: py + Math.sin(ang) * 14 - 8, vx: Math.cos(ang) * 430, vy: Math.sin(ang) * 430, r: 10, dmg: Math.round(11 * mul), team: 'player', kind: 'ember', pierce: 1, life: 0.55, slowT: 0.9, color: PAL.verm4 });
        }
        burst(px + ax * 22, py + ay * 16 - 16, { n: 12, kind: 'ember', cols: [PAL.fox3, PAL.verm4, PAL.amber3], speed: 180, dur: 0.4 });
        kickZoom(0.024);
        break;
      }
      case 'mirror-bulwark': {
        p.shield = Math.max(p.shield || 0, 1 + (lvl >= 3 ? 1 : 0));
        p.shieldT = Math.max(p.shieldT || 0, 4 + 0.3 * (lvl - 1));
        p.inv = Math.max(p.inv, 0.2);
        areaHit(px, py, 90, Math.round(20 * mul), { poise: 1, kb: 260, skill: true, bloom: 4 });
        ringFx(px, py - 18, 16, 86, PAL.steel4, 0.34, 3, 0.8);
        spawnFx('mirrorBurst', { x: px, y: py - 20, dur: 0.34, scale: 0.85 });
        burst(px, py - 20, { n: 14, kind: 'spark', cols: [PAL.steel4, PAL.steel3, PAL.petal3], speed: 200, dur: 0.45 });
        kickZoom(0.028);
        break;
      }
      case 'thunder-seal': {
        const ts = targets().filter((t) => !t.dead).sort((a, b) => dist(a.x, a.y, px, py) - dist(b.x, b.y, px, py)).slice(0, 2 + lvl);
        const marks = ts.map((t) => ({ x: t.x, y: t.y }));
        if (!marks.length) marks.push({ x: clamp(px + ax * 110, FLOOR.x0 + 20, FLOOR.x1 - 20), y: clamp(py + ay * 80, FLOOR.y0 + 12, FLOOR.y1 - 8) });
        marks.forEach((mk, i) => {
          later(0.05 * i, () => {
            spawnFx('plumMark', { x: mk.x, y: mk.y - 1, dur: 0.5, loop: true, sy: 0.85 });
            addTelegraph({
              shape: 'circle', x: mk.x, y: mk.y, r: 44, dur: 0.45, style: 'petal',
              onFire: () => {
                spawnFx('glassShatter', { x: mk.x, y: mk.y - 4, dur: 0.42, sy: 0.55 });
                ringFx(mk.x, mk.y, 10, 50, PAL.amber4, 0.26, 3, 0.62);
                areaHit(mk.x, mk.y, 46, 18 * mul, { poise: 2, kb: 100, skill: true, bloom: 4 });
                burst(mk.x, mk.y - 14, { n: 12, kind: 'spark', cols: [PAL.amber4, PAL.paper, PAL.steel3], speed: 200, dur: 0.36, vz: 55 });
                if (hasSkill('storm-seal')) later(0.24, () => { areaHit(mk.x, mk.y, 46, 9 * mul, { poise: 1, kb: 70, skill: true, bloom: 2 }); ringFx(mk.x, mk.y, 8, 44, PAL.amber4, 0.22, 2, 0.62); });
              },
            });
          });
        });
        kickZoom(0.03);
        break;
      }
      default: break;
    }
    if (hasSkill('mirror-barrage')) {
      spawnProj({ x: px + ax * 26, y: py + ay * 22 - 8, vx: ax * 440, vy: ay * 440, r: 11, dmg: Math.round(10 * mul), team: 'player', kind: 'blade', pierce: 1, life: 0.6, color: PAL.steel4 });
    }
    gainBloom(4);
  }

  function pointSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    let t = ((px - ax) * dx + (py - ay) * dy) / l2;
    t = clamp(t, 0, 1);
    const cx = ax + dx * t, cy = ay + dy * t;
    return { d: Math.hypot(px - cx, py - cy), t, x: cx, y: cy };
  }

  function areaHit(x, y, r, dmg, opts = {}) {
    for (const t of targets()) {
      const d = dist(t.x, t.y, x, y);
      if (d <= r + t.r) {
        const dx = (t.x - x) / (d || 1), dy = (t.y - y) / (d || 1);
        dealHit(t, dmg, { ...opts, fromX: x, fromY: y, dirX: dx, dirY: dy });
      }
    }
  }

  function coneHit(px, py, ax, ay, range, arc, dmg, opts = {}) {
    const base = Math.atan2(ay, ax);
    let any = false;
    for (const t of targets()) {
      if (opts.hitSet) { if (opts.hitSet.has(t)) continue; }
      const dx = t.x - px, dy = t.y - py;
      const d = Math.hypot(dx, dy);
      if (d > range + t.r) continue;
      if (arc < TAU - 0.01) {
        const a = Math.atan2(dy, dx);
        if (Math.abs(angleDiff(a, base)) > arc / 2 + Math.min(0.35, Math.atan2(t.r, Math.max(20, d)))) continue;
      }
      const inv = 1 / (d || 1);
      if (opts.hitSet) opts.hitSet.add(t);
      dealHit(t, dmg, { ...opts, fromX: px, fromY: py, dirX: dx * inv, dirY: dy * inv });
      any = true;
    }
    return any;
  }

  function columnHit(px, py, ax, ay, range, width, dmg, opts = {}) {
    const ex = px + ax * range, ey = py + ay * range;
    for (const t of targets()) {
      const pr = pointSeg(t.x, t.y, px, py, ex, ey);
      if (pr.d <= width * 0.5 + t.r) {
        dealHit(t, dmg, { ...opts, fromX: px, fromY: py, dirX: ax, dirY: ay });
      }
    }
  }

  function dealHit(t, baseDmg, opts = {}) {
    if (!t || t.dead) return 'none';
    const p = game.player;
    let dmg = baseDmg;
    if (p.bloomT > 0) dmg *= 1.25;
    if (!opts.dot) {
      if (t.markT > 0) dmg *= 1.2;
      if (t.staggerT > 0 || t.stunT > 0) dmg *= 1.3;
    }
    if (!t.isBoss && (t.z || 0) > 3) dmg *= 1.12;
    if (p.form === 'ink') dmg *= 1.15;
    dmg = Math.max(1, Math.round(dmg));
    if (t.isBoss) return damageBoss(t, dmg, opts);
    return damageEnemy(t, dmg, opts);
  }

  // -------------------------------------------------------------------------
  // Damage to enemies / boss
  // -------------------------------------------------------------------------

  function damageEnemy(e, dmg, opts = {}) {
    if (e.dead) return 'none';
    const p = game.player;
    const dirX = opts.dirX ?? (e.x >= p.x ? 1 : -1);
    const dirY = opts.dirY ?? 0;

    // Umbrella yokai: the canopy turns away light blows from the front.
    if (e.def.shield && e.shieldDown <= 0 && !opts.skill) {
      const fx = e.fx || e.face || 1, fy = e.fy || 0;
      const facingPlayer = ((p.x - e.x) * fx + (p.y - e.y) * fy) >= 0;
      const heavy = Boolean(opts.heavy);
      if (facingPlayer && !heavy) {
        e.poise -= 0.35;
        e.hitFlash = 0.05;
        game.audio.sfx('block');
        burst(e.x - dirX * 14, e.y - 26, { n: 3, kind: 'spark', cols: [PAL.paper, PAL.steel3], speed: 120, dur: 0.25 });
        if (e.poise <= 0) {
          e.poise = e.maxPoise; e.shieldDown = 2.2; e.staggerT = 1.1; e.state = 'stagger'; e.t = 0; cancelEnemyTelegraphs(e);
          addStatusText(e, e.x, e.y - 58, 'GUARD BREAK', PAL.amber4, 1);
          game.audio.sfx('heavyhit');
        }
        return 'blocked';
      }
      if (heavy) {
        e.shieldDown = Math.max(e.shieldDown, 1.3);
        addStatusText(e, e.x, e.y - 58, 'GUARD BREAK', PAL.amber4, 1);
        game.audio.sfx('heavyhit');
      }
    }

    const dot = Boolean(opts.dot);
    const heavy = Boolean((opts.heavy || opts.skill) && !dot);
    e.hp -= dmg;
    if (!dot && game.progress.meta && game.progress.meta.weapon === 'fan' && !e.isBoss) e.slowT = Math.max(e.slowT || 0, 0.6);
    if (!dot) {
      e.hitFlash = 0.13;
      e.hpShowT = 1.8;
      e.recoilT = e.recoilDur = opts.crit ? 0.14 : heavy ? 0.12 : 0.08;
      e.recoilDir = dirX; e.recoilHeavy = Boolean(heavy || opts.crit);
      e.markT = opts.mark ? 1.1 : Math.max(e.markT || 0, 0.15);
    }
    const kb = (opts.kb ?? 100);
    const kbMul = (e.def.heavy ? 0.45 : 1) * (opts.noKnock ? 0 : 1) * ((e.state === 'windup' || e.state === 'strike') ? 0 : 1);
    e.kx = (e.kx || 0) + dirX * kb * kbMul;
    e.ky = (e.ky || 0) + dirY * kb * 0.55 * kbMul;
    if (!e.def.heavy && !e.isBoss && opts.kb > 190) {
      e.vz = Math.max(e.vz || 0, heavy ? 155 : 100);
      e.z = Math.max(e.z || 0, 1);
    }

    if (dot) {
      if (e.hp <= 0) killEnemy(e, dirX, dirY, false);
      return 'hit';
    }
    const poiseDmg = (opts.poise ?? 1) * (opts.heavy ? 1.3 : 1);
    if (opts.poise !== 0 && !(e.staggerImmune > 0)) {
      e.poise -= poiseDmg;
      if (e.poise <= 0 && e.hp > 0 && !e.staggerT) {
        e.poise = e.maxPoise;
        e.staggerT = 1.0 + (e.def.heavy ? 0.2 : 0);
        e.staggerImmune = 1.8;
        e.state = 'stagger'; e.t = 0;
        cancelEnemyTelegraphs(e);
        e.shieldDown = Math.max(e.shieldDown || 0, 1.4);
        burst(e.x, e.y - 28, { n: 4, kind: 'spark', cols: [PAL.amber4, PAL.paper], speed: 160, dur: 0.35 });
      }
    }

    gainBloom(opts.bloom ?? (heavy ? 9 : 5));
    // Clean, snappy hit feedback: short freezes, restrained camera chatter.
    game.hitstop = Math.max(game.hitstop, opts.crit ? 0.07 : heavy ? 0.05 : 0.018);
    kickZoom(opts.crit ? 0.032 : heavy ? 0.02 : 0.004);
    hitFlashStar(e.x - dirX * Math.min(18, 6 + e.r * 0.25), e.y - 30, heavy, Boolean(opts.crit), e.kind === 'chochin' ? PAL.amber3 : PAL.petal3);
    if (game.settings.shake) game.shake = Math.min(6, game.shake + (opts.crit ? 2.5 : heavy ? 1.5 : 0.6));
    game.audio.sfx(heavy ? 'heavyhit' : (game.rand() > 0.5 ? 'hit' : 'hit2'));
    spawnParticlesOverTarget(e, heavy ? 'heavy' : 'light');
    addDamageText(e, e.x + (game.rand() - 0.5) * 10, e.y - (opts.crit || heavy ? 84 : 74), dmg, opts.crit ? PAL.amber4 : heavy ? PAL.amber4 : PAL.paper, opts.crit ? 2 : heavy ? 2 : 1);
    if (opts.crit) addStatusText(e, e.x, e.y - 100, 'RIPOSTE', PAL.paper, 1);
    burst(e.x - dirX * 6, e.y - 27, { n: heavy ? 8 : 4, kind: 'spark', cols: [PAL.paper, PAL.amber4, PAL.petal3], speed: heavy ? 270 : 170, dur: 0.28, vz: 50, vx: dirX * 45 });
    if (heavy) {
      ringFx(e.x, e.y - 16, 8, 38, opts.crit ? PAL.paper : PAL.amber4, 0.18, 2, 0.62);
      game.flash = Math.max(game.flash, opts.crit ? 0.14 : 0.06); game.flashCol = PAL.amber4;
    }

    addStyle(game.player, opts.skill ? 7 : heavy ? 7 : 4);
    if (opts.crit) addStyle(game.player, 6);
    if (e.hp <= 0) killEnemy(e, dirX, dirY, heavy);
    return 'hit';
  }

  function cancelEnemyTelegraphs(e) {
    for (let i = game.telegraphs.length - 1; i >= 0; i--) {
      if (game.telegraphs[i] && game.telegraphs[i].src === e) game.telegraphs.splice(i, 1);
    }
  }

  function killEnemy(e, dirX = 0, dirY = 0, heavy = false) {
    if (e.dead) return;
    e.dead = true; e.deathT = 0; e.hp = 0; e.staggerT = 0;
    game.progress.gilt = (game.progress.gilt || 0) + (e.elite ? 4 : 1);
    cancelEnemyTelegraphs(e);
    e.vz = Math.max(e.vz || 0, heavy ? 165 : 110);
    e.z = Math.max(e.z || 0, 2);
    e.kx = (e.kx || 0) + dirX * (heavy ? 260 : 170); e.ky = (e.ky || 0) + dirY * (heavy ? 130 : 80);
    const p = game.player;
    gainBloom(7);
    addStyle(p, 12 + (heavy ? 5 : 0));
    game.hitstop = Math.max(game.hitstop, 0.032);
    kickZoom(heavy ? 0.024 : 0.01);
    hitFlashStar(e.x, e.y - 26, true, heavy, PAL.paper);
    if (game.settings.shake) game.shake = Math.min(7, game.shake + (heavy ? 3 : 1.5));
    game.audio.sfx('die');
    const cols = e.kind === 'chochin' ? [PAL.amber3, PAL.verm3, PAL.amber4] : e.kind === 'koi' ? [PAL.verm3, PAL.paper, PAL.steel3] : e.kind === 'kasa' ? [PAL.steel2, PAL.steel3, PAL.verm3] : [PAL.steel2, PAL.petal3, PAL.steel3];
    burst(e.x, e.y - 26, { n: 11, kind: 'petal', cols, speed: 210, dur: 0.7, vz: 100 });
    burst(e.x, e.y - 26, { n: 4, kind: 'spark', cols: [PAL.paper, PAL.amber4], speed: 230, dur: 0.35 });
    ringFx(e.x, e.y - 6, 6, 44, PAL.steel3, 0.24, 2, 0.62);
    if (e.elite) {
      const claims = game.progress.eliteClaims || (game.progress.eliteClaims = []);
      const key = e.eliteKey || `${game.stageIndex}:${Math.round(e.x)}:${Math.round(e.y)}`;
      if (!claims.includes(key)) {
        claims.push(key);
        const meta = game.progress.meta || (game.progress.meta = defaultMeta());
        meta.moon = (meta.moon || 0) + 4;
        saveProgress();
        addText(e.x, e.y - 78, '+4 MOON', PAL.amber4, 1, { dur: 0.9, vy: -20 });
      }
    }
    // Moonrise chain: kills detonate a petal blast into nearby foes.
    if (p.bloomT > 0) {
      const cx = e.x, cy = e.y;
      ringFx(cx, cy - 10, 12, 60, PAL.petal3, 0.24, 2, 0.62);
      for (const t of targets()) {
        if (dist(t.x, t.y, cx, cy) > 60 + t.r) continue;
        const ddx = t.x - cx, ddy = t.y - cy, dd = Math.hypot(ddx, ddy) || 1;
        dealHit(t, 10, { poise: 1, kb: 120, skill: true, bloom: 0, dirX: ddx / dd, dirY: ddy / dd });
      }
    }
  }

  function staggerEnemy(e, time = 1.2) {
    if (!e || e.dead) return;
    if (e.isBoss) { e.stunT = Math.max(e.stunT || 0, time * 0.7); e.busy = Math.max(e.busy || 0, 0.35); return; }
    if (e.staggerImmune > 0) { e.staggerT = Math.max(e.staggerT || 0, time * 0.35); e.state = 'stagger'; e.t = 0; cancelEnemyTelegraphs(e); return; }
    e.staggerT = Math.max(e.staggerT || 0, time);
    e.staggerImmune = 1.8;
    e.state = 'stagger'; e.t = 0; e.kx = 0; e.ky = 0;
    cancelEnemyTelegraphs(e);
    e.shieldDown = Math.max(e.shieldDown || 0, time);
  }

  // -------------------------------------------------------------------------
  // Player damage / parry
  // -------------------------------------------------------------------------

  function damagePlayer(dmg, sx, sy, opts = {}) {
    const p = game.player;
    if (!p || p.dead) return 'none';
    if (p.inv > 0 && !opts.ignoreInv) return 'none';
    const dashing = p.state === 'dash' && p.stateT >= 0 && p.stateT <= 0.14;
    if (dashing && !opts.unblockable) {
      // Perfect dodge: reward an i-frame pass with a small bloom beat and callout.
      if (!p.dodgeFx) {
        p.dodgeFx = true;
        game.slowmo = Math.max(game.slowmo, 0.03);
        gainBloom(4);
        addStyle(p, 10);
        addText(p.x, p.y - 70, 'DODGE', PAL.steel4, 1);
        burst(p.x, p.y - 26, { n: 8, kind: 'petal', cols: [PAL.petal3, PAL.steel4, PAL.paper], speed: 150, dur: 0.3 });
        slashFx(p.x, p.y, p.aimX, p.aimY, 36, 1.3, PAL.steel4, PAL.paper, 0.16, 2);
      }
      return 'dodged';
    }

    const parryHi = PARRY_WIN[1] + 0.02 * clamp(Number((game.progress.meta && game.progress.meta.parry) || 0), 0, 2) + 0.02 * clamp(skillLvl('quick-draw'), 0, 3);
    if (p.state === 'parry' && p.parryT >= PARRY_WIN[0] && p.parryT <= parryHi && opts.parryable !== false) {
      parrySuccess(p, sx, sy, opts);
      return 'parry';
    }

    if (p.shield > 0 && !opts.unblockable) {
      p.shield -= 1;
      p.hitFlash = 0.08;
      p.inv = Math.max(p.inv, 0.35);
      game.audio.sfx('block');
      ringFx(p.x, p.y - 20, 22, 56, PAL.petal3, 0.28, 3, 0.8);
      spawnFx('guardBreak', { x: p.x, y: p.y - 28, dur: 0.36 });
      burst(p.x, p.y - 24, { n: 10, kind: 'petal', cols: [PAL.petal3, PAL.petal4], speed: 190, dur: 0.4 });
      addText(p.x, p.y - 72, 'GUARDED', PAL.petal3, 1);
      addStyle(p, 4);
      return 'shield';
    }

    p.hp -= dmg;
    p.inv = 0.7;
    p.hitFlash = 0.1;
    p.hurtT = 0.14;
    if (p.state !== 'dead') { p.state = 'hurt'; p.stateT = 0; p.atk = null; p.dashBuf = null; }
    const dx = p.x - sx, dy = p.y - sy;
    const d = Math.hypot(dx, dy) || 1;
    p.vx = (dx / d) * 200; p.vy = (dy / d) * 130;
    game.hitstop = Math.max(game.hitstop, 0.035);
    kickZoom(0.016);
    if (game.settings.shake) game.shake = Math.min(5, game.shake + 2.5);
    game.flash = Math.max(game.flash, 0.2); game.flashCol = '#ff8f66';
    game.audio.sfx('hurt');
    burst(p.x, p.y - 28, { n: 8, kind: 'petal', cols: [PAL.petal2, PAL.petal1, PAL.verm3, PAL.petal3], speed: 190, dur: 0.5, vz: 60 });
    addText(p.x, p.y - 70, '-' + dmg, PAL.verm4, 2, { dur: 0.6 });
    breakStyle(p);
    p.bloom = Math.max(0, p.bloom - 18);
    if (p.hp <= 0) { killPlayer(); return 'hit'; }
    // Persist damage immediately so a reload can never restore stage-entry HP.
    game.progress.hp = p.hp;
    saveProgress();
    return 'hit';
  }

  function parrySuccess(p, sx, sy, opts) {
    p.parrySuccessT = 0.2;
    p.riposteT = 0.85;
    addStyle(p, 16);
    gainBloom(22 + 8 * skillLvl('mirror-heart'));
    p.inv = Math.max(p.inv, 0.22);
    p.castCd = 0;
    if (hasSkill('parry-tempo')) { for (const id of Object.keys(p.cds)) p.cds[id] = Math.max(0, p.cds[id] - 1); }
    game.hitstop = Math.max(game.hitstop, 0.05);
    game.slowmo = Math.max(game.slowmo, 0.1); kickZoom(0.026);
    hitFlashStar(p.x + (p.face || 1) * 16, p.y - 30, false, true, PAL.amber4);
    if (game.settings.shake) game.shake = Math.min(6, game.shake + 2.5);
    game.flash = Math.max(game.flash, 0.18); game.flashCol = '#ffe9a8';
    game.audio.sfx('parry');
    const ang = Math.atan2(p.y - sy, p.x - sx);
    slashFx(p.x, p.y, Math.cos(ang), Math.sin(ang), 42, 1.6, PAL.amber4, PAL.paper, 0.22, 4);
    ringFx(p.x, p.y - 22, 12, 64, PAL.amber4, 0.26, 3, 0.8);
    burst(p.x, p.y - 26, { n: 16, kind: 'spark', cols: [PAL.amber4, PAL.paper, PAL.petal4], speed: 250, dur: 0.4, vz: 90 });
    addText(p.x, p.y - 82, 'PARRY', PAL.amber4, 2);
    // Thorn Petals: perfect parry detonates a petal ring.
    const thorn = clamp(skillLvl('thorn-retaliate'), 0, 3);
    if (thorn > 0) {
      spawnFx('petalStorm', { x: p.x, y: p.y - 4, dur: 0.3, scale: 0.5 + 0.06 * thorn });
      ringFx(p.x, p.y, 16, 72 + 6 * thorn, PAL.petal3, 0.28, 3, 0.62);
      areaHit(p.x, p.y, 70 + 6 * thorn, 12 + 6 * thorn, { poise: 1, kb: 130, skill: true, bloom: 3 });
    }
    // Mirror Heart: a perfect parry restores a petal.
    if (hasSkill('mirror-heart') && p.heartCd <= 0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 1);
      p.heartCd = 2.2;
      game.progress.hp = p.hp;
      saveProgress();
      addText(p.x, p.y - 100, '+1', PAL.petal4, 1);
      game.audio.sfx('heal');
    }
    // Stagger whatever threw the blow.
    if (opts.source && opts.source.isBoss) {
      opts.source.stunT = Math.max(opts.source.stunT || 0, 0.7);
      opts.source.busy = Math.max(opts.source.busy || 0, 0.42);
    } else if (opts.source && !opts.source.dead && opts.source.kind !== 'zone') {
      staggerEnemy(opts.source, 0.95);
    }
  }

  function killPlayer() {
    const p = game.player;
    if (p.dead) return;
    const metaR = game.progress.meta || (game.progress.meta = defaultMeta());
    // Second Wind (Mirror of Night): once per run, rise with 4 petals.
    if (metaR.revive && !game.progress.usedRevive) {
      game.progress.usedRevive = true;
      p.dead = false; p.deadT = 0; p.hp = Math.min(p.maxHp, 4);
      p.state = 'idle'; p.stateT = 0; p.atk = null; p.dashBuf = null; p.inv = 1.6;
      p.hitFlash = 0.1; p.bloom = 0; p.bloomT = 0; p.vx = 0; p.vy = 0;
      game.progress.hp = p.hp;
      game.hitstop = 0.08; game.slowmo = 0.22; game.flash = 0.3; game.flashCol = PAL.petal4;
      game.audio.sfx('phase');
      ringFx(p.x, p.y - 20, 16, 150, PAL.petal4, 0.6, 4, 0.62);
      burst(p.x, p.y - 26, { n: 18, kind: 'petal', cols: [PAL.petal4, PAL.petal3, PAL.paper], speed: 280, dur: 0.8, vz: 90 });
      addText(p.x, p.y - 90, 'SECOND WIND', PAL.petal4, 2, { dur: 1.0 });
      saveProgress();
      return;
    }
    p.dead = true; p.deadT = 0; p.hp = 0; p.state = 'dead';
    const g = game.progress;
    g.usedRevive = false;
    g.deaths = (g.deaths || 0) + 1;
    // Run over: bank Moon shards by depth, wipe the build and return to stage 1.
    game.lastDepth = (game.stageIndex || 0) + 1;
    const reward = 12 + 4 * (game.stageIndex || 0);
    const meta = g.meta || (g.meta = defaultMeta());
    meta.moon = (meta.moon || 0) + reward;
    game.lastMoon = reward;
    g.stage = 0; g.skills = []; g.lv = {}; g.hp = null; g.pendingDraft = null; g.healedStage = -1; g.clearedStage = null;
    g.usedRevive = false; g.endingPending = false; g.endingPaid = false;
    game.gates = []; game.gateOpen = 0; game.gateNear = null; game.clearPhase = null;
    game.slowmo = 0.7;
    game.hitstop = 0.1;
    if (game.settings.shake) game.shake = 12;
    game.audio.sfx('playerdie');
    burst(p.x, p.y - 28, { n: 26, kind: 'petal', cols: [PAL.petal3, PAL.petal2, PAL.petal1, PAL.steel3], speed: 230, dur: 1.1, vz: 90 });
    saveProgress();
  }

  // -------------------------------------------------------------------------
  // Enemies
  // -------------------------------------------------------------------------

  function spawnEnemy(kind, x, y, delay = 0, opts = {}) {
    const def = ENEMIES[kind];
    const hpMul = (game.region && game.region.hpMul) || 1;
    const elite = Boolean(opts.elite);
    const hp = Math.max(1, Math.round(def.hp * hpMul * (elite ? 1.6 : 1)));
    const e = {
      kind, def, x, y, elite, r: def.r + (elite ? 2 : 0), hp, maxHp: hp, poise: def.poise + (elite ? 1 : 0), maxPoise: def.poise + (elite ? 1 : 0),
      speedMul: elite ? 1.06 : 1,
      state: 'rise', t: 0, rise: 0.42 + delay, riseMax: 0.42 + delay,
      face: 1, fx: 0, fy: 0, vx: 0, vy: 0, kx: 0, ky: 0, z: 0, vz: 0,
      hitFlash: 0, staggerT: 0, staggerImmune: 0, slowT: 0, cd: 0.5 + game.rand() * 0.9, shieldDown: 0,
      atkState: null, dead: false, deathT: 0, zOnGround: true, isBoss: false, markT: 0,
    };
    game.enemies.push(e);
    return e;
  }

  function spawnBoss(id) {
    const def = BOSSES[id];
    const b = {
      kind: 'boss', bossId: id, def, isBoss: true, x: 320, y: 236, r: def.r, hp: def.hp, maxHp: def.hp,
      phase: 0, hpMax: def.hp, state: 'idle', t: 0, face: 1, kx: 0, ky: 0, hitFlash: 0,
      busy: 0.8, cd: 0.8, cycle: 0, stunT: 0, dead: false, deathT: 0, invuln: 0.35,
      dashT: 0, dashFromX: 0, dashFromY: 0, dashToX: 0, dashToY: 0, dashLen: 0, dashHit: false, dashTrailT: 0,
      stance: 0, stanceArmed: false, stanceCd: 4, markT: 0, x0: 320, y0: 236,
      driftT: 0, targetX: 320, targetY: 236, subt: 0, blinkT: 0, slowT: 0, counterDone: false,
      move: null, moveT: 0, lastMove: null, poise: 0, poiseMax: 170,
    };
    if (id === 'bell_widow') { b.x = 320; b.y = 182; }
    else if (id === 'ink_crane') { b.x = 320; b.y = 170; b.targetX = 320; b.targetY = 172; }
    else { b.x = 320; b.y = 190; b.stanceCd = 3.5; }
    game.boss = b;
    return b;
  }

  function enemyToken(e) {
    const me = Boolean(e.def.melee);
    let n = 0;
    for (const o of game.enemies) {
      if (o.dead || o === e) continue;
      if ((o.state === 'windup' || o.state === 'strike') && Boolean(o.def.melee) === me) n++;
    }
    return me ? n < 2 : n < 1;
  }

  function startEnemyWindup(e) {
    const def = e.def;
    const p = game.player;
    const a = def.atk;
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    e.face = ux < 0 ? -1 : 1;
    e.state = 'windup'; e.t = 0; e.atkState = { glinted: false, fired: false, lockUx: ux, lockUy: uy }; e.kx = 0; e.ky = 0;
    const windup = a.windup;
    game.audio.sfx(def.melee ? (a.type === 'slam' ? 'tell_slam' : a.type === 'charge' ? 'tell_charge' : 'tell_melee') : 'tell_proj');
    if (def.melee && a.type === 'melee' && e.kind === 'nekomata') {
      const ep = clampToStageFloor(game.bgId, e.x + ux * (a.lunge || 130), e.y + uy * (a.lunge || 130) * 0.8, e.r);
      const pdx = ep.x - e.x, pdy = ep.y - e.y;
      const plen = Math.hypot(pdx, pdy) || 1;
      e.atkState.pounce = { sx: e.x, sy: e.y, ex: ep.x, ey: ep.y, ux: pdx / plen, uy: pdy / plen, len: plen, hit: false };
      e.face = pdx < 0 ? -1 : 1;
      addTelegraph({ src: e, shape: 'line', x: e.x, y: e.y, ax: pdx / plen, ay: pdy / plen, len: plen, width: 40, dur: windup, style: 'gold', onFire: () => {
        game.audio.sfx('swing');
      } });
    } else if (def.melee && a.type === 'melee') {
      const range = a.range;
      addTelegraph({ src: e, shape: 'arc', x: e.x, y: e.y, ax: ux, ay: uy, range, arc: a.arc, dur: windup, style: 'gold', onFire: () => {
        // Hit check at fire time, in case the keeper moved into the arc.
        const cur = game.player;
        const ddx = cur.x - e.x, ddy = cur.y - e.y;
        const dd = Math.hypot(ddx, ddy);
        if (dd <= range + cur.r && Math.abs(angleDiff(Math.atan2(ddy, ddx), Math.atan2(uy, ux))) <= a.arc / 2 + 0.06) {
          const res = damagePlayer(a.dmg, e.x, e.y, { source: e });
          if (res === 'parry') e.atkState.parried = true;
        }
        slashFx(e.x, e.y, ux, uy, range, a.arc, PAL.verm3, PAL.amber3, 0.16, 2);
        game.audio.sfx('swing');
      } });
    } else if (a.type === 'charge') {
      const len = Math.min(a.range, d + 44);
      const tx = clamp(e.x + ux * len, FLOOR.x0 + 20, FLOOR.x1 - 20);
      const ty = clamp(e.y + uy * len, FLOOR.y0, FLOOR.y1);
      const rdx = tx - e.x, rdy = ty - e.y;
      const rl = Math.hypot(rdx, rdy) || 1;
      e.atkState.charge = { ux: rdx / rl, uy: rdy / rl, len: rl, tx, ty };
      addTelegraph({ src: e, shape: 'line', x: e.x, y: e.y, ax: rdx / rl, ay: rdy / rl, len: rl, width: Math.max(a.width, 64), dur: windup, style: 'gold', onFire: () => {
        game.audio.sfx('dash');
      } });
    } else if (a.type === 'slam') {
      const tx = clamp(p.x, FLOOR.x0 + 30, FLOOR.x1 - 30);
      const ty = clamp(p.y, FLOOR.y0 + 10, FLOOR.y1 - 4);
      e.atkState.slam = { tx, ty };
      addTelegraph({ src: e, shape: 'circle', x: tx, y: ty, r: a.radius, dur: windup, style: 'aoe', onFire: () => {
        const cur = game.player;
        if (dist(cur.x, cur.y, tx, ty) <= a.radius) damagePlayer(a.dmg, tx, ty, { source: e, parryable: false });
        ringFx(tx, ty, 12, a.radius, PAL.verm3, 0.32, 4, 0.62);
        burst(tx, ty - 8, { n: 10, kind: 'dust', cols: [PAL.steel2, PAL.steel1, PAL.petal2], speed: 180, dur: 0.5, vz: 35 });
        if (game.settings.shake) game.shake = Math.min(7, game.shake + 3);
        game.audio.sfx('heavyhit');
        if (e.elite) {
          later(0.3, () => {
            if (e.dead || !game.player || game.player.dead || game.awaitingClear) return;
            const cur = game.player;
            const tx2 = clamp(cur.x, FLOOR.x0 + 30, FLOOR.x1 - 30);
            const ty2 = clamp(cur.y, FLOOR.y0 + 10, FLOOR.y1 - 4);
            addTelegraph({ src: e, shape: 'circle', x: tx2, y: ty2, r: a.radius * 0.85, dur: 0.52, style: 'aoe', onFire: () => {
              const c2 = game.player;
              if (dist(c2.x, c2.y, tx2, ty2) <= a.radius * 0.85) damagePlayer(a.dmg, tx2, ty2, { source: e, parryable: false });
              ringFx(tx2, ty2, 10, a.radius * 0.85, PAL.verm4, 0.28, 3, 0.62);
              burst(tx2, ty2 - 8, { n: 8, kind: 'dust', cols: [PAL.steel2, PAL.verm3, PAL.petal2], speed: 180, dur: 0.45, vz: 35 });
              game.audio.sfx('heavyhit');
            } });
          });
        }
      } });
    } else if (a.type === 'proj') {
      // One honest lane per shot, locked at wind-up. Step out of the lane.
      const base = Math.atan2(uy, ux);
      const eliteChochin = e.elite && e.kind === 'chochin';
      const n = eliteChochin ? 4 : (a.count || 1) + (e.elite ? 1 : 0);
      const spread = eliteChochin ? 0.5 : (a.spread || (e.elite ? 0.28 : 0));
      const angles = [];
      for (let i = 0; i < n; i++) angles.push(base + (n > 1 ? (i - (n - 1) / 2) * (spread / Math.max(1, (n - 1) / 2)) : 0));
      const pw = Math.max(24, Math.round((a.proj.r + 14) * 2));
      for (const ang of angles) {
        const vx = Math.cos(ang) * a.proj.speed, vy = Math.sin(ang) * a.proj.speed;
        const mag = Math.hypot(vx, vy) || 1;
        const sx = e.x + Math.cos(ang) * 18, sy = e.y + Math.sin(ang) * 10 - 14;
        addTelegraph({ src: e, shape: 'line', x: sx, y: sy, ax: vx / mag, ay: vy / mag, len: 300, width: pw, dur: windup, style: 'ink', onFire: () => {
          spawnProj({ x: sx, y: sy, vx, vy, r: a.proj.r, dmg: a.proj.dmg, team: 'enemy', kind: a.proj.kind });
          game.audio.sfx(a.proj.kind === 'ink' ? 'cast' : 'heavy');
        } });
      }
    }
  }

  function updateEnemy(e, dt) {
    if (e.dead) {
      e.deathT += dt;
      e.x += e.kx * dt; e.y += e.ky * dt;
      e.kx *= Math.exp(-7 * dt); e.ky *= Math.exp(-7 * dt);
      if ((e.z || 0) > 0 || (e.vz || 0) > 0) {
        e.z = (e.z || 0) + (e.vz || 0) * dt;
        e.vz = (e.vz || 0) - 330 * dt;
        if (e.z <= 0) { e.z = 0; e.vz = 0; }
      }
      clampFloor(e);
      return;
    }
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.staggerImmune > 0) e.staggerImmune = Math.max(0, e.staggerImmune - dt);
    if (e.hpShowT > 0) e.hpShowT = Math.max(0, e.hpShowT - dt);
    if (e.recoilT > 0) e.recoilT = Math.max(0, e.recoilT - dt);
    if (e.markT > 0) e.markT -= dt;
    if (e.slowT > 0) e.slowT -= dt;
    if (e.shieldDown > 0) e.shieldDown -= dt;
    const slowMul = e.slowT > 0 ? 0.55 : 1;
    e.cd -= dt * slowMul;

    // Knockback / knock-up.
    if (e.kx || e.ky) {
      e.x += e.kx * dt; e.y += e.ky * dt;
      const k = Math.exp(-7 * dt);
      e.kx *= k; e.ky *= k;
      if (Math.abs(e.kx) < 2) e.kx = 0;
      if (Math.abs(e.ky) < 2) e.ky = 0;
    }
    if (e.z > 0 || e.vz > 0) {
      const wasAir = e.z > 1;
      e.z += e.vz * dt;
      e.vz -= 560 * dt;
      if (e.z <= 0) {
        e.z = 0; e.vz = 0;
        if (wasAir && e.hp > 0) {
          burst(e.x, e.y - 4, { n: 4, kind: 'dust', cols: [PAL.steel2, PAL.steel1], speed: 60, dur: 0.28, vz: 10 });
          if (game.settings.shake && e.def.heavy) game.shake = Math.min(8, game.shake + 3);
        }
      }
    }
    clampFloor(e);

    if (e.state === 'rise') {
      e.rise -= dt;
      if (e.rise <= 0) { e.state = 'chase'; e.rise = 0; e.t = 0; }
      return;
    }
    if (e.staggerT > 0) {
      e.staggerT -= dt;
      e.state = 'stagger';
      if (e.staggerT <= 0) { e.state = 'chase'; e.t = 0; e.cd = Math.max(e.cd, 0.25); }
      return;
    }

    const p = game.player;
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    const a = e.def.atk;
    if (e.state === 'chase') { e.fx = ux; e.fy = uy; }

    if (e.state === 'windup') {
      e.t += dt;
      // Facing is locked to the committed attack direction while winding up.
      if (e.atkState.pounce) e.face = e.atkState.pounce.ux < 0 ? -1 : 1;
      else if (e.atkState.lockUx !== undefined) e.face = e.atkState.lockUx < 0 ? -1 : 1;
      if (!e.atkState.glinted && e.t >= a.windup * 0.55) {
        e.atkState.glinted = true;
        game.audio.sfx('warn');
        burst(e.x, e.y - 30, { n: 2, kind: 'spark', cols: [PAL.amber4, PAL.paper], speed: 60, dur: 0.2 });
      }
      if (e.t >= a.windup) {
        e.state = 'strike'; e.t = 0;
        if (!(a.strike > 0)) a.strike = 0.12;
        e.atkState.fired = true;
        if (a.type === 'melee' || a.type === 'slam' || a.type === 'proj') e.atkState.lunge = a.lunge || 0;
        if (a.type === 'charge') { e.atkState.sx = e.x; e.atkState.sy = e.y; e.atkState.hit = false; e.shieldDown = Math.max(e.shieldDown, 1.2); }
      }
      return;
    }

    if (e.state === 'strike') {
      e.t += dt;
      if (e.kind === 'nekomata' && e.atkState.pounce) {
        const pa = e.atkState.pounce;
        const dur = Math.max(0.06, a.strike || 0.1);
        const k = clamp(e.t / dur, 0, 1);
        e.x = lerp(pa.sx, pa.ex, k); e.y = lerp(pa.sy, pa.ey, k);
        if (!pa.hit && k >= 0.35) {
          const pp = game.player;
          if (dist(e.x, e.y, pp.x, pp.y) < e.r + pp.r + 10) {
            const res = damagePlayer(a.dmg, e.x, e.y, { source: e });
            pa.hit = true;
            if (res === 'parry') { e.atkState.parried = true; e.staggerT = 1.4; e.state = 'stagger'; e.t = 0; return; }
          }
        }
        if (e.t >= dur) { e.state = 'recover'; e.t = 0; }
        return;
      }
      if (a.type === 'charge') {
        const c = e.atkState.charge;
        const k = clamp(e.t / a.strike, 0, 1);
        e.x = lerp(e.atkState.sx, c.tx, k);
        e.y = lerp(e.atkState.sy, c.ty, k);
        if (!e.atkState.hit && dist(e.x, e.y, p.x, p.y) < e.r + p.r) {
          const res = damagePlayer(a.dmg, e.x, e.y, { source: e });
          e.atkState.hit = true;
          if (res === 'parry') { e.atkState.parried = true; e.staggerT = 1.4; e.state = 'stagger'; e.t = 0; e.kx = 0; e.ky = 0; return; }
        }
        if (e.atkState.parried) { e.state = 'stagger'; e.t = 0; return; }
      } else if (a.type === 'melee' && e.atkState.lunge && !e.atkState.parried) {
        const l = a.lunge * Math.exp(-5 * e.t);
        const lux = e.atkState.lockUx ?? ux, luy = e.atkState.lockUy ?? uy;
        e.x += lux * l * dt; e.y += luy * l * dt * 0.8;
      }
      if (e.t >= (a.strike > 0 ? a.strike : 0.12)) {
        e.state = 'recover'; e.t = 0;
        if (e.def.shield) e.shieldDown = Math.max(e.shieldDown, a.recover + 0.5);
      }
      return;
    }

    if (e.state === 'recover') {
      e.t += dt;
      if (e.t >= a.recover) {
        e.state = 'chase'; e.t = 0;
        const c = a.cd;
        e.cd = (c[0] + game.rand() * (c[1] - c[0])) * (e.def.ranged ? 1 : 1);
      }
      return;
    }

    // chase
    let mx = 0, my = 0;
    if (e.def.ranged) {
      const [minD, maxD] = e.def.standoff;
      if (d < minD) { mx = -ux; my = -uy; }
      else if (d > maxD) { mx = ux; my = uy; }
      else { mx = -uy * 0.35 * (e.face || 1); my = ux * 0.35; }
      if (e.kind === 'chochin' && d < 70) { mx = -ux; my = -uy; }
    } else {
      const want = a.type === 'slam' ? 120 : (a.type === 'charge' ? 150 : (e.kind === 'nekomata' ? 84 : 52));
      if (d > want) { mx = ux; my = uy; }
      else if (d < want * 0.6) { mx = -ux * 0.5; my = -uy * 0.5; }
    }
    // Separation from other bodies.
    let sx = 0, sy = 0;
    for (const o of game.enemies) {
      if (o === e || o.dead || o.state === 'rise') continue;
      const ddx = e.x - o.x, ddy = e.y - o.y;
      const dd = Math.hypot(ddx, ddy);
      const min = e.r + o.r + 4;
      if (dd < min && dd > 0.01) { const push = (min - dd) / min; sx += (ddx / dd) * push; sy += (ddy / dd) * push; }
    }
    const speed = e.def.speed * slowMul * (e.speedMul || 1);
    e.x += (mx * speed + sx * speed * 2.2) * dt;
    e.y += (my * speed * 0.72 + sy * speed * 1.9) * dt;
    clampFloor(e);
    if (Math.abs(mx) > 0.2) e.face = mx < 0 ? -1 : 1;

    // Decide to attack.
    if (e.cd <= 0 && e.state === 'chase' && p && !p.dead) {
      let inRange = false;
      if (a.type === 'slam') inRange = d < 190;
      else if (a.type === 'charge') inRange = d < 235 && d > 30;
      else if (a.type === 'proj') inRange = d < 320;
      else inRange = d < (e.kind === 'nekomata' ? 92 : 128);
      if (inRange && enemyToken(e)) startEnemyWindup(e);
    }
  }

  // -------------------------------------------------------------------------
  // Bosses
  // -------------------------------------------------------------------------

  function addTelegraph(t) {
    t.t = 0; t.fired = false;
    game.telegraphs.push(t);
    return t;
  }

  function telegraphLine(b, ax, ay, len, width, dur, style, onFire) {
    addTelegraph({ shape: 'line', x: b.x, y: b.y, ax, ay, len, width, dur, style, onFire });
  }
  function telegraphCircle(x, y, r, dur, style, onFire) {
    addTelegraph({ shape: 'circle', x, y, r, dur, style, onFire });
  }

  function bossAim(b) {
    const p = game.player;
    const dx = p.x - b.x, dy = p.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    return { dx: dx / d, dy: dy / d, d, ang: Math.atan2(dy, dx) };
  }

  function bossHit(b, dmg, sx, sy, opts = {}) {
    const res = damagePlayer(dmg, sx ?? b.x, sy ?? b.y, { source: b, ...opts });
    return res;
  }

  // Move calls: store the current move (for pose selection / QA), a readable
  // callout above the boss, and let follow-up phases share one clock.
  const BOSS_TELL_SFX = {
    swing: 'bosstell_swing', swing2: 'bosstell_swing', toll: 'bosstell_toll', toss: 'bosstell_toss', toss_echo: 'bosstell_toss',
    charge: 'bosstell_charge', sweep: 'bosstell_sweep', sweep2: 'bosstell_sweep', dive: 'bosstell_dive',
    feathers: 'bosstell_feathers', feathers2: 'bosstell_feathers', storm: 'bosstell_storm',
    dash: 'bosstell_dash', stance: 'bosstell_stance', stance_end: 'bosstell_stance', burst: 'bosstell_burst',
    rain: 'bosstell_rain', rain2: 'bosstell_rain', twin: 'bosstell_twin', twin2: 'bosstell_twin',
  };
  function bossCall(b, move, name, color = PAL.amber3) {
    if (!b) return;
    if (b.move !== move) { b.move = move; b.moveT = 0; }
    b.lastMove = name;
    game.audio.sfx(BOSS_TELL_SFX[move] || 'warn');
    // Callouts live in a dedicated plate under the boss bar so they never
    // collide with the boss sprite, damage numbers or telegraphs.
    game.bossCall = { text: name, color, t: 1.1 };
  }

  function bossCanFollow(b) {
    if (!b || b.dead || game.boss !== b) return false;
    if (b.state === 'dead' || b.state === 'transition') return false;
    if (b.stunT > 0 || b.invuln > 0) return false;
    return true;
  }

  function updateBoss(b, dt) {
    if (!b) return;
    if (b.dead) {
      b.deathT += dt;
      b.x += b.kx * dt; b.y += b.ky * dt;
      b.kx *= Math.exp(-6 * dt); b.ky *= Math.exp(-6 * dt);
      return;
    }
    b.hitFlash = Math.max(0, b.hitFlash - dt);
    b.moveT += dt;
    if (b.recoilT > 0) b.recoilT = Math.max(0, b.recoilT - dt);
    if (b.markT > 0) b.markT -= dt;
    if (b.invuln > 0) b.invuln -= dt;
    if (b.stunT > 0) b.stunT -= dt;
    if (b.busy > 0) b.busy -= dt;
    if (b.cd > 0) b.cd -= dt;
    if (b.stanceCd > 0) b.stanceCd -= dt;
    // No boss pressure under the stage intro banner.
    if (game.stageIntro > 0.6) b.busy = Math.max(b.busy, game.stageIntro - 0.6);
    if ((b.stunT || 0) > 0 && b.state !== 'transition' && b.state !== 'dead') { b.stance = 0; return; }
    const p = game.player;
    if (b.kx || b.ky) {
      if (!(b.busy > 0.12 || b.stunT > 0)) {
        b.x += b.kx * dt; b.y += b.ky * dt;
      }
      const k = Math.exp(-8 * dt); b.kx *= k; b.ky *= k;
    }
    if (b.dashT > 0) {
      b.dashT -= dt;
      const k = clamp(1 - b.dashT / (b.dashDur || 0.22), 0, 1);
      const kx = lerp(b.dashFromX, b.dashToX, k), ky = lerp(b.dashFromY, b.dashToY, k);
      b.x = kx; b.y = ky;
      // Dash afterimage puffs so a charge/dive/dash reads as a body crossing the floor.
      b.dashTrailT -= dt;
      if (b.dashTrailT <= 0) {
        b.dashTrailT = 0.026;
        const col = b.bossId === 'ink_crane' ? PAL.fox3 : b.bossId === 'mirror_thief' ? PAL.petal3 : PAL.amber3;
        particle('puff', b.x, b.y - 10, { kind: 'puff', col, size: 5, dur: 0.3, vz: 8, z: 8, vx: (b.dashFromX - b.dashToX) * 0.6, vy: (b.dashFromY - b.dashToY) * 0.45 });
        particle('petal', b.x, b.y - 18, { kind: 'petal', col, size: 2, dur: 0.32, vz: 24, z: 12, vx: (b.dashFromX - b.dashToX) * 0.3, vy: (b.dashFromY - b.dashToY) * 0.2, spin: 6 });
      }
      if (!b.dashHit && dist(b.x, b.y, p.x, p.y) < b.r + p.r + 8) {
        b.dashHit = true;
        bossHit(b, 2, b.x, b.y);
      }
      return;
    }
    clampFloor(b);

    if (b.state === 'transition') {
      b.t += dt;
      if (b.t >= 1.35) {
        b.state = 'idle'; b.phase = 1; b.busy = 0.5; b.cd = 0.5; b.cycle = 0; b.stanceCd = Math.min(b.stanceCd, 1.6);
        game.audio.sfx('roar');
      }
      return;
    }
    if (b.state === 'dead') return;

    const aim = bossAim(b);
    const activeTrack = game.telegraphs.find((t) => t.trackSrc === b && !t.locked);
    if (activeTrack && Math.abs(activeTrack.ax) > 0.05) b.face = activeTrack.ax < 0 ? -1 : 1;
    else if (!(b.busy > 0.08 || b.dashT > 0) && Math.abs(aim.dx) > 0.05) b.face = aim.dx < 0 ? -1 : 1;

    if (b.bossId === 'bell_widow') updateBellWidow(b, dt, aim);
    else if (b.bossId === 'ink_crane') updateInkCrane(b, dt, aim);
    else updateMirrorThief(b, dt, aim);
  }

  function bossTryAttack(b) {
    if (b.busy > 0 || b.cd > 0 || b.stunT > 0 || b.phase === -1) return false;
    return true;
  }

  // --- Boss 1: Bell Widow ---------------------------------------------------
  function updateBellWidow(b, dt, aim) {
    const p = game.player;
    // Drift toward the keeper, keeping a duelling distance.
    const want = b.phase ? 110 : 130;
    let mx = 0, my = 0;
    if (aim.d > want + 12) { mx = aim.dx; my = aim.dy; }
    else if (aim.d < want - 30) { mx = -aim.dx; my = -aim.dy; }
    if (b.state === 'idle' && b.busy <= 0) {
      b.x += mx * (b.phase ? 54 : 40) * dt;
      b.y += my * 30 * dt;
    }
    if (!bossTryAttack(b)) return;
    const P2 = b.phase === 1;
    const seq = P2 ? ['swing', 'charge', 'toll', 'toss', 'swing', 'charge', 'toll'] : ['swing', 'toll', 'toss', 'swing', 'toss'];
    let pick = seq[b.cycle % seq.length];
    // Keep the full move cycle at every range (no melee one-move lock);
    // only swap a far charge into a toss so she can still reach.
    if (aim.d > 230 && pick === 'charge') pick = 'toss';
    b.cycle++;
    const speedUp = P2 ? 0.86 : 1;
    const tint = P2 ? PAL.verm4 : PAL.amber3;

    if (pick === 'swing') {
      b.busy = 0.98 * speedUp; b.cd = 0.32 * speedUp;
      bossCall(b, 'swing', 'BELL SWING', tint);
      const dur = 0.62 * speedUp;
      // Track the keeper for the first 42% of the windup, then lock: a step
      // sideways after the freeze is a real dodge, not a homing hit.
      const tel = addTelegraph({
        shape: 'arc', x: b.x, y: b.y, ax: aim.dx, ay: aim.dy, range: 104, arc: 2.1, dur, style: 'gold',
        trackSrc: b, trackT: 0.42,
        onFire: () => {
          const ux = tel.ax, uy = tel.ay;
          const cur = game.player;
          const ddx = cur.x - b.x, ddy = cur.y - b.y;
          const dd = Math.hypot(ddx, ddy);
          let parried = false;
          if (dd <= 104 + cur.r && Math.abs(angleDiff(Math.atan2(ddy, ddx), Math.atan2(uy, ux))) <= 1.05 + 0.06) {
            parried = bossHit(b, 2, b.x, b.y) === 'parry';
          }
          slashFx(b.x, b.y - 4, ux, uy, 104, 2.1, PAL.amber3, PAL.paper, 0.22, 4);
          game.audio.sfx('heavy');
          if (game.settings.shake) game.shake = Math.min(9, game.shake + 4);
          // Phase 2 second decision: a return cut from the other side. Parrying
          // the first cut staggers the Widow and cancels it.
          if (P2 && !parried) {
            later(0.32, () => {
              if (!bossCanFollow(b)) return;
              const c2 = game.player;
              const dx2 = c2.x - b.x, dy2 = c2.y - b.y, d2 = Math.hypot(dx2, dy2) || 1;
              bossCall(b, 'swing2', 'SECOND CUT', PAL.verm4);
              b.busy = Math.max(b.busy, 0.72);
              b.cd = Math.max(b.cd, 0.45);
              const tel2 = addTelegraph({
                shape: 'arc', x: b.x, y: b.y, ax: dx2 / d2, ay: dy2 / d2, range: 118, arc: 2.35, dur: 0.36, style: 'gold',
                trackSrc: b, trackT: 0.34,
                onFire: () => {
                  const ku = tel2.ax, kv = tel2.ay;
                  const c3 = game.player;
                  const ex = c3.x - b.x, ey = c3.y - b.y, ed = Math.hypot(ex, ey);
                  if (ed <= 118 + c3.r && Math.abs(angleDiff(Math.atan2(ey, ex), Math.atan2(ku, kv))) <= 1.175 + 0.06) bossHit(b, 2, b.x, b.y);
                  slashFx(b.x, b.y - 4, ku, kv, 118, 2.35, PAL.verm4, PAL.paper, 0.22, 4);
                  game.audio.sfx('heavy');
                  if (game.settings.shake) game.shake = Math.min(10, game.shake + 5);
                },
              });
            });
          }
        },
      });
    } else if (pick === 'toll') {
      b.busy = 1.35 * speedUp; b.cd = 0.4 * speedUp;
      bossCall(b, 'toll', P2 ? 'DEEP TOLL' : 'TOLL', tint);
      addTelegraph({ shape: 'circle', x: b.x, y: b.y, r: 26, dur: 0.5 * speedUp, style: 'gold', onFire: () => {
        game.audio.sfx('bell');
        spawnFx('glassBell', { x: b.x, y: b.y - 4, dur: 0.46, sy: 0.72, scale: P2 ? 1.35 : 1.15 });
        ringFx(b.x, b.y - 16, 26, 220, PAL.amber3, 0.9, 4, 0.62);
        addEnemyRing(b, b.x, b.y, 34, 236, 0.78, 1, PAL.amber3, 0.52);
        if (P2) {
          addEnemyRing(b, b.x, b.y, 34, 236, 0.62, 1, PAL.verm3, 1.15);
          ringFx(b.x, b.y - 16, 34, 180, PAL.verm4, 0.7, 3, 0.62);
        }
        if (game.settings.shake) game.shake = Math.min(8, game.shake + 3);
      } });
    } else if (pick === 'toss') {
      b.busy = 1.0 * speedUp; b.cd = 0.35 * speedUp;
      bossCall(b, 'toss', P2 ? 'GRAVE TOSS' : 'BELL TOSS', tint);
      const tx = clamp(p.x, FLOOR.x0 + 20, FLOOR.x1 - 20);
      const ty = clamp(p.y, FLOOR.y0 + 8, FLOOR.y1 - 6);
      const blast = (x, y, r, col) => () => {
        const cur = game.player;
        if (dist(cur.x, cur.y, x, y) <= r) bossHit(b, 2, x, y, { parryable: false });
        ringFx(x, y, 10, r + 6, col, 0.34, 4, 0.62);
        spawnFx('glassShatter', { x, y: y - 4, dur: 0.44, sy: 0.72, scale: r > 54 ? 0.92 : 0.8 });
        burst(x, y - 8, { n: 14, kind: 'ember', cols: [col, PAL.amber4, PAL.verm3], speed: 220, dur: 0.5 });
        game.audio.sfx('heavyhit');
        if (game.settings.shake) game.shake = Math.min(10, game.shake + 5);
      };
      telegraphCircle(tx, ty, 58, 0.74 * speedUp, 'aoe', blast(tx, ty, 58, PAL.amber3));
      if (P2) {
        later(0.78 * speedUp, () => {
          if (!bossCanFollow(b)) return;
          bossCall(b, 'toss_echo', 'BELL ECHO', PAL.verm4);
          b.busy = Math.max(b.busy, 0.5);
          const cur2 = game.player;
          const ex2 = clamp(cur2.x, FLOOR.x0 + 20, FLOOR.x1 - 20);
          const ey2 = clamp(cur2.y, FLOOR.y0 + 8, FLOOR.y1 - 6);
          telegraphCircle(ex2, ey2, 52, 0.44, 'aoe', blast(ex2, ey2, 52, PAL.verm4));
        });
      }
    } else if (pick === 'charge') {
      b.busy = 1.12 * speedUp; b.cd = 0.35 * speedUp;
      bossCall(b, 'charge', 'BELL CHARGE', PAL.verm4);
      const len = Math.min(196, aim.d + 60);
      const dA = clampToStageFloor(game.bgId, b.x + aim.dx * len, b.y + aim.dy * len, b.r);
      const cdA = Math.hypot(dA.x - b.x, dA.y - b.y) || 1;
      const ux = (dA.x - b.x) / cdA, uy = (dA.y - b.y) / cdA;
      telegraphLine(b, ux, uy, cdA, 86, 0.58 * speedUp, 'gold', () => {
        b.dashFromX = b.x; b.dashFromY = b.y;
        b.dashToX = dA.x; b.dashToY = dA.y;
        b.dashT = 0.22; b.dashDur = 0.22; b.dashHit = false; b.dashTrailT = 0;
        game.audio.sfx('dash');
        burst(b.x, b.y - 20, { n: 10, kind: 'ember', cols: [PAL.amber3, PAL.verm3], speed: 180, dur: 0.35 });
      });
    }
  }

  function addEnemyRing(b, x, y, r0, r1, dur, dmg, color, startDelay = 0) {
    game.rings.push({ x, y, r: r0, r0, r1, t: -startDelay, dur, dmg, color, width: 12, hit: false, source: b, kind: 'ring', parryable: false });
  }

  // --- Boss 2: Ink Crane ----------------------------------------------------
  function updateInkCrane(b, dt, aim) {
    const p = game.player;
    const P2 = b.phase === 1;
    b.driftT -= dt;
    if (b.driftT <= 0) {
      b.driftT = P2 ? 1.5 : 2.0;
      // Pick a hover point in the upper-middle of the court.
      const r = game.rand();
      b.targetX = 160 + r * 320;
      b.targetY = 142 + game.rand() * 50;
    }
    if (b.state === 'idle' && b.busy <= 0) {
      const dx = b.targetX - b.x, dy = b.targetY - b.y;
      const d = Math.hypot(dx, dy) || 1;
      const sp = P2 ? 120 : 86;
      if (d > 4) { b.x += (dx / d) * Math.min(d, sp * dt); b.y += (dy / d) * Math.min(d, sp * dt * 0.6); }
    }
    if (!bossTryAttack(b)) return;
    const speedUp = P2 ? 0.84 : 1;
    const seq = P2 ? ['sweep', 'dive', 'storm', 'feathers', 'sweep', 'dive', 'storm'] : ['sweep', 'dive', 'feathers', 'sweep', 'dive'];
    const pick = seq[b.cycle % seq.length];
    b.cycle++;
    const tint = P2 ? PAL.fox3 : PAL.steel3;

    if (pick === 'sweep') {
      b.busy = 0.95 * speedUp; b.cd = 0.35 * speedUp;
      bossCall(b, 'sweep', P2 ? 'INK FAN' : 'INK SWEEP', tint);
      const base = aim.ang;
      const offsets = P2 ? [-0.34, 0, 0.34] : [-0.22, 0.22];
      const dur = 0.58 * speedUp;
      const waveW = Math.round((12 + 14) * 2);
      for (const off of offsets) {
        const ang = base + off;
        const vx = Math.cos(ang) * 240, vy = Math.sin(ang) * 240;
        const mag = Math.hypot(vx, vy) || 1;
        const sx = b.x + Math.cos(ang) * 18, sy = b.y + Math.sin(ang) * 18;
        addTelegraph({ shape: 'line', x: sx, y: sy, ax: vx / mag, ay: vy / mag, len: 300, width: waveW, dur, style: 'ink', onFire: () => {
          spawnProj({ x: sx, y: sy, vx, vy, r: 12, dmg: 1, team: 'enemy', kind: 'wave', color: PAL.steel2 });
        } });
      }
      later(0.24, () => game.audio.sfx('cast'));
      if (P2) {
        later(dur + 0.14, () => {
          if (!bossCanFollow(b)) return;
          const cur = game.player;
          const dx = cur.x - b.x, dy = cur.y - b.y, d = Math.hypot(dx, dy) || 1;
          const ux = dx / d, uy = dy / d;
          const rvx = ux * 230, rvy = uy * 230;
          const rmag = Math.hypot(rvx, rvy) || 1;
          bossCall(b, 'sweep2', 'RETURN STROKE', PAL.verm4);
          b.busy = Math.max(b.busy, 0.62);
          const rt = addTelegraph({
            shape: 'line', x: b.x, y: b.y, ax: rvx / rmag, ay: rvy / rmag, len: 300, width: Math.round((12 + 14) * 2), dur: 0.46, style: 'ink',
            trackSrc: b, trackT: 0.36,
            onFire: () => {
              // Fire down the LOCKED track direction (may have turned while tracking).
              const ax = rt.ax, ay = rt.ay;
              spawnProj({ x: rt.x + ax * 18, y: rt.y + ay * 18, vx: ax * 230, vy: ay * 230, r: 12, dmg: 1, team: 'enemy', kind: 'wave', color: PAL.verm3 });
              game.audio.sfx('cast');
            },
          });
        });
      }
    } else if (pick === 'dive') {
      b.busy = 1.35 * speedUp; b.cd = 0.4 * speedUp;
      bossCall(b, 'dive', 'DIVE', tint);
      const tx = clamp(p.x, FLOOR.x0 + 20, FLOOR.x1 - 20);
      const ty = clamp(p.y, FLOOR.y0 + 6, FLOOR.y1 - 4);
      const dx = tx - b.x, dy = ty - b.y;
      const d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      const len = Math.min(310, d + 40);
      const dB = clampToStageFloor(game.bgId, b.x + ux * len, b.y + uy * len, b.r);
      const cdB = Math.hypot(dB.x - b.x, dB.y - b.y) || 1;
      const bux = (dB.x - b.x) / cdB, buy = (dB.y - b.y) / cdB;
      telegraphLine(b, bux, buy, cdB, 86, 0.72 * speedUp, 'gold', () => {
        b.dashFromX = b.x; b.dashFromY = b.y;
        b.dashToX = dB.x; b.dashToY = dB.y;
        b.dashT = 0.24; b.dashDur = 0.24; b.dashHit = false; b.dashTrailT = 0;
        slashFx(b.x, b.y, bux, buy, cdB, 1.2, PAL.fox3, PAL.steel4, 0.24, 4);
        game.audio.sfx('heavy');
        // Ink puddle where it lands; phase 2 adds a floor shock ring.
        later(0.24, () => {
          if (!bossCanFollow(b)) return;
          addZone({ x: b.dashToX, y: b.dashToY, r: 44, dmg: 1, team: 'enemy', dur: 2.6, tick: 0.8, kind: 'inkpool' });
          burst(b.dashToX, b.dashToY - 6, { n: 14, kind: 'dust', cols: [PAL.ink1, PAL.steel1, PAL.fox2], speed: 170, dur: 0.5 });
          if (P2) {
            addEnemyRing(b, b.dashToX, b.dashToY, 28, 118, 0.62, 1, PAL.verm3, 0.28);
            ringFx(b.dashToX, b.dashToY - 6, 18, 80, PAL.fox3, 0.34, 3, 0.62);
          }
        });
      });
    } else if (pick === 'feathers') {
      b.busy = 0.95 * speedUp; b.cd = 0.4 * speedUp;
      bossCall(b, 'feathers', P2 ? 'FEATHER FAN ×2' : 'FEATHER FAN', tint);
      const base = aim.ang;
      const dur = 0.5 * speedUp;
      const featherW = Math.round((7 + 14) * 2);
      for (let i = 0; i < 5; i++) {
        const ang = base + (i - 2) * 0.2;
        const vx = Math.cos(ang) * 290, vy = Math.sin(ang) * 290;
        const mag = Math.hypot(vx, vy) || 1;
        const sx = b.x + Math.cos(ang) * 16, sy = b.y + Math.sin(ang) * 16;
        addTelegraph({ shape: 'line', x: sx, y: sy, ax: vx / mag, ay: vy / mag, len: 300, width: featherW, dur, style: 'ink', onFire: () => {
          spawnProj({ x: sx, y: sy, vx, vy, r: 7, dmg: 1, team: 'enemy', kind: 'feather', color: PAL.steel3 });
        } });
      }
      if (P2) {
        later(dur + 0.12, () => {
          if (!bossCanFollow(b)) return;
          const cur = game.player;
          const ang2 = Math.atan2(cur.y - b.y, cur.x - b.x);
          bossCall(b, 'feathers2', 'SECOND FAN', PAL.verm4);
          b.busy = Math.max(b.busy, 0.62);
          for (let i = 0; i < 5; i++) {
            const ang = ang2 + (i - 2 + 0.5) * 0.2;
            const vx = Math.cos(ang) * 300, vy = Math.sin(ang) * 300;
            const mag = Math.hypot(vx, vy) || 1;
            const sx = b.x + Math.cos(ang) * 16, sy = b.y + Math.sin(ang) * 16;
            addTelegraph({ shape: 'line', x: sx, y: sy, ax: vx / mag, ay: vy / mag, len: 300, width: featherW, dur, style: 'ink', onFire: () => {
              spawnProj({ x: sx, y: sy, vx, vy, r: 7, dmg: 1, team: 'enemy', kind: 'feather', color: PAL.verm3 });
            } });
          }
        });
      }
    } else if (pick === 'storm') {
      b.busy = (P2 ? 2.05 : 1.85) * speedUp; b.cd = 0.45 * speedUp;
      bossCall(b, 'storm', P2 ? 'INK STORM · DEEP' : 'INK STORM', tint);
      const spots = [[clamp(p.x, FLOOR.x0 + 24, FLOOR.x1 - 24), clamp(p.y, FLOOR.y0 + 6, FLOOR.y1 - 6)]];
      const extra = P2 ? 7 : 5;
      for (let i = 0; i < extra; i++) {
        const a = (i / extra) * TAU + game.rand();
        spots.push([clamp(p.x + Math.cos(a) * (70 + game.rand() * 70), FLOOR.x0 + 24, FLOOR.x1 - 24), clamp(p.y + Math.sin(a) * (40 + game.rand() * 36), FLOOR.y0 + 6, FLOOR.y1 - 6)]);
      }
      spots.forEach(([x, y], i) => {
        telegraphCircle(x, y, 36, (0.66 + i * 0.06) * speedUp, 'aoe', () => {
          const cur = game.player;
          if (dist(cur.x, cur.y, x, y) <= 36) bossHit(b, 1, x, y, { parryable: false });
          ringFx(x, y, 6, 40, PAL.fox3, 0.25, 3, 0.62);
          burst(x, y - 6, { n: 7, kind: 'ink', cols: [PAL.ink1, PAL.fox2, PAL.steel2], speed: 150, dur: 0.4 });
        });
      });
    }
    // Keep the crane's drawn body a little above the floor while "flying".
    b.y = clamp(b.y, FLOOR.y0 - 10, FLOOR.y1 - 4);
  }

  // --- Boss 3: Mirror Thief -------------------------------------------------
  function updateMirrorThief(b, dt, aim) {
    const p = game.player;
    const P2 = b.phase === 1;
    if (b.stance > 0) {
      b.stance -= dt;
      if (b.stance <= 0) {
        // Nobody took the bait: the mirror spits blades.
        b.busy = Math.max(b.busy, 0.35);
        bossCall(b, 'stance_end', 'MIRROR SPITE', PAL.steel3);
        const base = Math.atan2(p.y - b.y, p.x - b.x);
        for (const off of [-0.3, 0, 0.3]) {
          const ang = base + off;
          spawnProj({ x: b.x + Math.cos(ang) * 18, y: b.y + Math.sin(ang) * 10 - 12, vx: Math.cos(ang) * 280, vy: Math.sin(ang) * 280, r: 8, dmg: 1, team: 'enemy', kind: 'blade', color: PAL.petal3 });
        }
        game.audio.sfx('swing2');
        ringFx(b.x, b.y - 20, 16, 56, PAL.petal3, 0.25, 2, 0.7);
      }
      return;
    }
    // Drift toward the keeper like a duelist.
    const want = 96;
    if (b.state === 'idle' && b.busy <= 0) {
      if (aim.d > want + 14) { b.x += aim.dx * 92 * dt; b.y += aim.dy * 66 * dt; }
      else if (aim.d < 54) { b.x -= aim.dx * 70 * dt; b.y -= aim.dy * 50 * dt; }
    }
    if (!bossTryAttack(b)) return;
    const speedUp = P2 ? 0.82 : 1;
    const seq = P2 ? ['dash', 'stance', 'rain', 'dash', 'twin', 'stance', 'dash'] : ['dash', 'stance', 'rain', 'dash', 'stance'];
    let pick = seq[b.cycle % seq.length];
    if (pick === 'stance' && b.stanceCd > 0) pick = 'dash';
    b.cycle++;

    if (pick === 'dash') {
      b.busy = 0.92 * speedUp; b.cd = 0.35 * speedUp;
      bossCall(b, 'dash', P2 ? 'MIRROR DASH' : 'SHADE DASH', P2 ? PAL.verm4 : PAL.petal3);
      const ux = aim.dx, uy = aim.dy;
      const len = Math.min(206, aim.d + 70);
      const dC = clampToStageFloor(game.bgId, b.x + ux * len, b.y + uy * len, b.r);
      const cdC = Math.hypot(dC.x - b.x, dC.y - b.y) || 1;
      const tux = (dC.x - b.x) / cdC, tuy = (dC.y - b.y) / cdC;
      telegraphLine(b, tux, tuy, cdC, 76, 0.5 * speedUp, 'gold', () => {
        b.dashFromX = b.x; b.dashFromY = b.y;
        b.dashToX = dC.x; b.dashToY = dC.y;
        b.dashT = 0.2; b.dashDur = 0.2; b.dashHit = false; b.dashTrailT = 0;
        slashFx(b.x, b.y - 4, tux, tuy, cdC, 1.2, PAL.petal3, PAL.paper, 0.22, 4);
        game.audio.sfx('swing2');
        if (P2) {
          later(0.24, () => {
            if (!bossCanFollow(b)) return;
            const cx = b.x, cy = b.y;
            bossCall(b, 'burst', 'MIRROR BURST', PAL.steel4);
            b.busy = Math.max(b.busy, 0.52);
            telegraphCircle(cx, cy, 46, 0.42, 'aoe', () => {
              const cur = game.player;
              if (dist(cur.x, cur.y, cx, cy) <= 46) bossHit(b, 1, cx, cy, { parryable: false });
              spawnFx('mirrorBurst', { x: cx, y: cy - 18, dur: 0.32, scale: 0.72 });
              ringFx(cx, cy, 10, 54, PAL.steel4, 0.28, 3, 0.7);
              burst(cx, cy - 20, { n: 8, kind: 'petal', cols: [PAL.petal3, PAL.steel4, PAL.paper], speed: 160, dur: 0.35 });
            });
          });
        }
      });
    } else if (pick === 'stance') {
      b.busy = 1.15 * speedUp; b.cd = 0.35 * speedUp; b.stanceCd = P2 ? 3.0 : 4.2;
      b.stance = 0.62 * speedUp;
      bossCall(b, 'stance', 'MIRROR STANCE', PAL.petal3);
      game.audio.sfx('cast');
      spawnFx('mirrorBurst', { x: b.x, y: b.y - 22, dur: 0.36, scale: 0.7 });
      ringFx(b.x, b.y - 22, 14, 58, PAL.steel3, 0.3, 3, 0.75);
      addTelegraph({ shape: 'circle', x: b.x, y: b.y, r: 46 + (p ? p.r : 11), dur: 0.62 * speedUp, style: 'mirror', onFire: () => {} });
    } else if (pick === 'rain') {
      b.busy = 1.8 * speedUp; b.cd = 0.45 * speedUp;
      bossCall(b, 'rain', P2 ? 'BLADE RAIN · DEEP' : 'BLADE RAIN', PAL.petal3);
      const spots = [[p.x, p.y]];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.4;
        spots.push([clamp(p.x + Math.cos(a) * 96, FLOOR.x0 + 24, FLOOR.x1 - 24), clamp(p.y + Math.sin(a) * 50, FLOOR.y0 + 6, FLOOR.y1 - 6)]);
      }
      spots.forEach(([x, y], i) => {
        telegraphCircle(x, y, 34, (0.62 + i * 0.08) * speedUp, 'aoe', () => {
          const cur = game.player;
          if (dist(cur.x, cur.y, x, y) <= 34) bossHit(b, 1, x, y, { parryable: false });
          slashFx(x, y, 0.2, 1, 46, 1.2, PAL.petal3, PAL.steel4, 0.2, 3);
          spawnFx('mirrorCut', { x, y: y - 18, dur: 0.24, rot: 1.25, scale: 0.72, sy: 0.85 });
          ringFx(x, y, 6, 38, PAL.steel3, 0.24, 2, 0.62);
        });
      });
      if (P2) {
        later(0.3, () => {
          if (!bossCanFollow(b)) return;
          const cur = game.player;
          bossCall(b, 'rain2', 'MIRROR HAIL', PAL.verm4);
          b.busy = Math.max(b.busy, 0.9);
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * TAU + 1.1;
            const x = clamp(cur.x + Math.cos(a) * 72, FLOOR.x0 + 24, FLOOR.x1 - 24);
            const y = clamp(cur.y + Math.sin(a) * 38, FLOOR.y0 + 6, FLOOR.y1 - 6);
            telegraphCircle(x, y, 34, (0.5 + i * 0.05) * speedUp, 'aoe', () => {
              const c2 = game.player;
              if (dist(c2.x, c2.y, x, y) <= 34) bossHit(b, 1, x, y, { parryable: false });
              slashFx(x, y, 0.2, 1, 46, 1.2, PAL.verm3, PAL.paper, 0.2, 3);
              spawnFx('mirrorCut', { x, y: y - 18, dur: 0.24, rot: 1.25, scale: 0.72, sy: 0.85 });
              ringFx(x, y, 6, 38, PAL.verm3, 0.24, 2, 0.62);
            });
          }
        });
      }
    } else if (pick === 'twin') {
      b.busy = 1.15 * speedUp; b.cd = 0.4 * speedUp;
      bossCall(b, 'twin', 'TWIN CUT', PAL.petal3);
      const swingCut = (tel, range, col) => {
        const ux = tel.ax, uy = tel.ay;
        const cur = game.player;
        const pr = pointSeg(cur.x, cur.y, b.x, b.y, b.x + ux * range, b.y + uy * range);
        if (pr.d < 24 + cur.r) bossHit(b, 2, cur.x - ux * 20, cur.y - uy * 20);
        slashFx(b.x, b.y - 4, ux, uy, range, 0.7, col, PAL.paper, 0.22, 4);
        game.audio.sfx('heavy');
      };
      const a1 = aim.ang - 0.42;
      const tel1 = addTelegraph({ shape: 'line', x: b.x, y: b.y, ax: Math.cos(a1), ay: Math.sin(a1), len: 250, width: 42, dur: 0.5 * speedUp, style: 'gold',
        onFire: () => swingCut(tel1, 250, PAL.petal3) });
      later(0.5 * speedUp + 0.06, () => {
        if (!bossCanFollow(b)) return;
        const cur = game.player;
        bossCall(b, 'twin2', 'SECOND CUT', PAL.verm4);
        b.busy = Math.max(b.busy, 0.48 * speedUp + 0.18);
        const a2 = Math.atan2(cur.y - b.y, cur.x - b.x) + 0.42;
        const tel2 = addTelegraph({ shape: 'line', x: b.x, y: b.y, ax: Math.cos(a2), ay: Math.sin(a2), len: 250, width: 42, dur: 0.48 * speedUp, style: 'gold', trackSrc: b, trackT: 0.4,
          onFire: () => swingCut(tel2, 250, PAL.verm4) });
      });
    }
  }

  function damageBoss(b, dmg, opts = {}) {
    const p = game.player;
    if (b.dead || b.invuln > 0 || b.state === 'transition') return 'none';
    // Mirror Thief's stance counters a greedy swing.
    if (b.bossId === 'mirror_thief' && b.stance > 0.08 && !opts.unblockable && dist(p.x, p.y, b.x, b.y) <= 46 + p.r) {
      b.stance = 0;
      b.busy = 0.55;
      b.markT = 0;
      game.audio.sfx('parry');
      game.hitstop = Math.max(game.hitstop, 0.09);
      game.slowmo = Math.max(game.slowmo, 0.16);
      ringFx(b.x, b.y - 22, 12, 64, PAL.petal3, 0.28, 3, 0.8);
      addText(b.x, b.y - 86, 'MIRRORED', PAL.petal3, 2);
      burst(b.x, b.y - 28, { n: 12, kind: 'spark', cols: [PAL.petal3, PAL.paper, PAL.steel3], speed: 230, dur: 0.4 });
      if (dist(p.x, p.y, b.x, b.y) <= 46 + p.r) damagePlayer(1, b.x, b.y, { source: b, parryable: false });
      // Hop back out of range.
      const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 1;
      b.dashFromX = b.x; b.dashFromY = b.y;
      const dD = clampToStageFloor(game.bgId, b.x + (dx / d) * 90, b.y + (dy / d) * 60, b.r);
      b.dashToX = dD.x; b.dashToY = dD.y;
      b.dashT = 0.2; b.dashDur = 0.2; b.dashHit = true;
      return 'blocked';
    }

    if (opts.lightChain && !(b.stunT > 0) && !opts.crit) dmg = Math.max(1, Math.round(dmg * 0.65));
    b.hp -= dmg;
    if (!opts.dot) {
      b.hitFlash = 0.12;
      const bdx = opts.dirX ?? (b.x >= p.x ? 1 : -1);
      b.recoilT = b.recoilDur = opts.crit ? 0.14 : opts.heavy ? 0.12 : 0.08;
      b.recoilDir = bdx; b.recoilHeavy = Boolean(opts.heavy || opts.crit);
      addStyle(p, opts.skill ? 6 : opts.heavy ? 6 : 3);
      if (opts.crit) addStyle(p, 6);
      b.markT = opts.mark ? 1.1 : Math.max(b.markT || 0, 0.15);
      const kb = opts.kb ?? 80;
      b.kx += (opts.dirX ?? 0) * kb * (b.bossId === 'ink_crane' ? 0.9 : 0.22);
      b.ky += (opts.dirY ?? 0) * kb * 0.2;
      gainBloom(opts.bloom ?? 5);
      game.hitstop = Math.max(game.hitstop, opts.crit ? 0.07 : opts.heavy ? 0.05 : 0.022);
      kickZoom(opts.crit ? 0.032 : opts.heavy ? 0.02 : 0.004);
      hitFlashStar(b.x - bdx * (b.bossId === 'ink_crane' ? 14 : 20), b.y - (b.bossId === 'ink_crane' ? 36 : 46), Boolean(opts.heavy), Boolean(opts.crit), b.bossId === 'ink_crane' ? PAL.steel3 : PAL.amber3);
      if (game.settings.shake) game.shake = Math.min(6, game.shake + (opts.crit ? 2.5 : opts.heavy ? 1.5 : 0.6));
      game.audio.sfx(opts.heavy ? 'heavyhit' : 'hit');
      burst(b.x - bdx * 8, b.y - (b.bossId === 'ink_crane' ? 35 : 41), { n: opts.heavy ? 8 : 4, kind: 'spark', cols: [PAL.paper, PAL.amber4, PAL.petal3], speed: opts.heavy ? 250 : 150, dur: 0.3, vz: 50, vx: bdx * 45 });
      addDamageText(b, b.x + (game.rand() - 0.5) * 14, b.y - (b.bossId === 'ink_crane' ? 82 : 88), dmg, opts.crit ? PAL.amber4 : opts.heavy ? PAL.amber4 : PAL.paper, opts.heavy || opts.crit ? 2 : 1);
      if (opts.crit) addStatusText(b, b.x, b.y - (b.bossId === 'ink_crane' ? 102 : 108), 'RIPOSTE', PAL.paper, 1);
      if (opts.heavy || opts.crit) {
        ringFx(b.x, b.y - 24, 10, 54, opts.crit ? PAL.paper : PAL.amber4, 0.2, 2, 0.62);
        game.flash = Math.max(game.flash, opts.crit ? 0.14 : 0.06); game.flashCol = PAL.amber4;
      }
    } else {
      gainBloom(0.4);
    }

    // Boss poise: sustained heavy/crit pressure breaks the guardian's guard
    // for a real punish window (no damage-over-time credit).
    if (!opts.dot && b.hp > 0 && b.state !== 'transition' && b.invuln <= 0 && (b.stunT || 0) <= 0) {
      b.poise = (b.poise || 0) + (opts.crit ? 14 : opts.heavy ? 10 : 2);
      if (b.poise >= (b.poiseMax || 170)) {
        b.poise = 0;
        b.stunT = Math.max(b.stunT || 0, 1.5);
        b.busy = Math.max(b.busy || 0, 1.5);
        b.cd = Math.max(b.cd || 0, 0.85);
        b.stance = 0; b.dashT = 0;
        // Breaking the guard cancels every boss-owned hazard already in play.
        game.telegraphs.length = 0; game.rings.length = 0;
        if (game.ringsV) game.ringsV.length = 0;
        if (game.projectiles && game.projectiles.filter) game.projectiles = game.projectiles.filter((pr) => pr.team === 'player');
        if (game.zones && game.zones.filter) game.zones = game.zones.filter((z) => z.team === 'player');
        game.breakT = 1.35;
        ringFx(b.x, b.y - 22, 14, 90, PAL.amber4, 0.34, 4, 0.62);
        burst(b.x, b.y - 28, { n: 18, kind: 'spark', cols: [PAL.amber4, PAL.paper, PAL.steel3], speed: 240, dur: 0.45, vz: 70 });
        game.hitstop = Math.max(game.hitstop, 0.08);
        game.slowmo = Math.max(game.slowmo, 0.16);
        game.audio.sfx('heavyhit');
        if (game.settings.shake) game.shake = Math.min(8, game.shake + 4);
      }
    }

    if (b.phase === 0 && b.hp <= b.maxHp * 0.5 && b.hp > 0) {
      b.hp = Math.max(1, b.hp);
      b.poise = 0;
      b.state = 'transition'; b.t = 0; b.invuln = 1.5; b.busy = 1.7; b.cd = 0.6; b.stance = 0;
      game.telegraphs.length = 0; game.rings.length = 0; game.projectiles.length = 0; game.zones.length = 0; game.ringsV.length = 0; game.timers.length = 0;
      game.audio.setTrack('boss_p2');
      game.hitstop = 0.1; game.slowmo = 0.4; kickZoom(0.06);
      game.flash = 0.5; game.flashCol = b.bossId === 'ink_crane' ? PAL.fox3 : PAL.verm4;
      if (game.settings.shake) game.shake = 12;
      game.audio.sfx('phase');
      ringFx(b.x, b.y - 24, 20, 190, PAL.petal3, 0.65, 5, 0.62);
      burst(b.x, b.y - 36, { n: 30, kind: 'petal', cols: b.bossId === 'ink_crane' ? [PAL.fox3, PAL.steel3, PAL.ink1] : [PAL.petal3, PAL.verm3, PAL.amber3], speed: 320, dur: 0.9, vz: 110 });
      addText(b.x, b.y - 110, b.bossId === 'ink_crane' ? 'INK STORM' : 'THE BELL RINGS DEEPER', b.bossId === 'ink_crane' ? PAL.fox3 : PAL.verm4, 1);
      if (b.bossId === 'bell_widow') {
        spawnEnemy('chochin', 120, 278, 0.5);
        spawnEnemy('chochin', 520, 278, 0.7);
      }
      if (b.bossId === 'ink_crane') later(0.9, () => { b.x = 320; b.y = 170; ringFx(b.x, b.y - 20, 10, 90, PAL.fox3, 0.4, 3, 0.62); });
      return 'transition';
    }

    if (b.hp <= 0) {
      b.hp = 0; b.dead = true; b.deathT = 0; b.state = 'dead';
      b.stance = 0; b.invuln = 99;
      game.slowmo = 0.9; game.hitstop = 0.14; kickZoom(0.075);
      if (game.settings.shake) game.shake = 14;
      game.flash = 0.55; game.flashCol = PAL.paper;
      game.audio.sfx('roar');
      game.audio.sfx('die');
      spawnFx('petalStorm', { x: b.x, y: b.y - 6, dur: 0.62, scale: b.bossId === 'bell_widow' ? 1.3 : 1.5 });
      burst(b.x, b.y - 34, { n: 46, kind: 'petal', cols: b.bossId === 'ink_crane' ? [PAL.fox3, PAL.fox4, PAL.steel3, PAL.ink1] : b.bossId === 'mirror_thief' ? [PAL.petal3, PAL.steel3, PAL.verm3, PAL.paper] : [PAL.amber3, PAL.amber4, PAL.verm3, PAL.paper], speed: 360, dur: 1.2, vz: 140 });
      ringFx(b.x, b.y - 20, 20, 240, PAL.petal3, 0.8, 5, 0.62);
      // Clear pressure so the death beat belongs to the player.
      game.telegraphs = [];
      game.projectiles = [];
      game.rings = [];
      game.ringsV = [];
      game.zones = [];
      game.timers = [];
      for (const e of game.enemies) if (!e.dead) killEnemy(e, 0, 0, false);
      game.clearedT = 0;
      game.awaitingClear = true;
    }
    return 'hit';
  }

  // -------------------------------------------------------------------------
  // Projectiles, zones, rings, telegraphs
  // -------------------------------------------------------------------------

  function spawnProj(o) {
    game.projectiles.push({
      x: o.x, y: o.y, vx: o.vx, vy: o.vy, r: o.r || 8, dmg: o.dmg || 1, team: o.team || 'enemy',
      kind: o.kind || 'ember', pierce: o.pierce ?? 1, life: o.life ?? 4, t: 0, hit: new Set(),
      slowT: o.slowT || 0, color: o.color || null, deflectCd: 0,
    });
  }

  function removeFrom(arr, item) {
    if (!arr) return;
    const ix = arr.indexOf(item);
    if (ix >= 0) arr.splice(ix, 1);
  }

  function updateProjectiles(dt) {
    const p = game.player;
    // Snapshot iteration: a projectile kill can trigger a boss phase change or
    // boss death that clears/replaces the live arrays mid-tick.
    for (const pr of game.projectiles.slice()) {
      if (pr.dead || !game.projectiles.includes(pr)) continue;
      pr.t += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      // Comet trail / ink droplets behind every projectile.
      pr.trailT = (pr.trailT ?? 0) - dt;
      if (pr.trailT <= 0) {
        pr.trailT = 0.04;
        const l = Math.hypot(pr.vx, pr.vy) || 1;
        const bx = pr.x - (pr.vx / l) * 12, by = pr.y - 8 - (pr.vy / l) * 8;
        if (pr.kind === 'ember') particle('spark', bx + (game.rand() - 0.5) * 6, by + (game.rand() - 0.5) * 6, { vx: -pr.vx * 0.08 + (game.rand() - 0.5) * 25, vy: -pr.vy * 0.08 - 10, dur: 0.28, size: 2, col: game.rand() > 0.5 ? PAL.amber3 : PAL.verm3, col2: PAL.amber4, drag: 2.2 });
        else if (pr.kind === 'ink' || pr.kind === 'wave' || pr.kind === 'tide') particle('ink', bx + (game.rand() - 0.5) * 8, by + (game.rand() - 0.5) * 8, { vx: -pr.vx * 0.06 + (game.rand() - 0.5) * 20, vy: -pr.vy * 0.06 + 12, dur: 0.34, size: pr.kind === 'tide' ? 3 : 2, col: game.rand() > 0.35 ? PAL.steel1 : PAL.fox3, col2: PAL.fox4, drag: 2.0, z: 4 });
        else if (pr.kind === 'feather') particle('petal', bx, by, { vx: -pr.vx * 0.05 + (game.rand() - 0.5) * 18, vy: -8, dur: 0.32, size: 2, col: game.rand() > 0.5 ? PAL.steel3 : PAL.ink1, col2: PAL.paper, drag: 2.4, spin: 4 });
        else particle('petal', bx, by, { vx: -pr.vx * 0.05 + (game.rand() - 0.5) * 22, vy: -8, dur: 0.34, size: 2, col: pr.color === PAL.fox3 ? PAL.fox3 : PAL.petal3, col2: PAL.paper, drag: 2.2, spin: 5 });
      }
      if (pr.kind === 'feather' || pr.kind === 'blade') pr.vy += 0; // flies flat across the floor
      if (pr.t > pr.life || pr.x < FLOOR.x0 - 60 || pr.x > FLOOR.x1 + 60 || pr.y < FLOOR.y0 - 70 || pr.y > FLOOR.y1 + 40) {
        pr.dead = true; removeFrom(game.projectiles, pr); continue;
      }
      if (pr.team === 'enemy') {
        if (pr.deflectCd > 0) pr.deflectCd -= dt;
        if (p && !p.dead && dist(pr.x, pr.y, p.x, p.y) < pr.r + p.r) {
          const res = damagePlayer(pr.dmg, pr.x - pr.vx * 0.05, pr.y - pr.vy * 0.05, { parryable: true });
          if (res === 'parry') {
            pr.team = 'player'; pr.vx *= -1.7; pr.vy *= -1.7; pr.dmg *= 2; pr.hit = new Set(); pr.life = Math.max(pr.life, pr.t + 1.5);
            continue;
          }
          if (res !== 'none') {
            burst(pr.x, pr.y - 8, { n: 8, kind: pr.kind === 'ink' || pr.kind === 'wave' ? 'ink' : 'spark', cols: [PAL.amber3, PAL.amber4, PAL.steel3], speed: 150, dur: 0.35 });
            pr.dead = true; removeFrom(game.projectiles, pr); continue;
          }
        }
      } else {
        for (const t of targets()) {
          if (pr.dead || !game.projectiles.includes(pr)) break;
          if (pr.hit.has(t)) continue;
          if (dist(pr.x, pr.y, t.x, t.y) < pr.r + t.r) {
            pr.hit.add(t);
            dealHit(t, pr.dmg, { poise: 1, kb: 90, dirX: pr.vx / (Math.hypot(pr.vx, pr.vy) || 1), dirY: pr.vy / (Math.hypot(pr.vx, pr.vy) || 1), skill: pr.kind === 'tide' || pr.kind === 'blade', bloom: 4 });
            if (!game.projectiles.includes(pr)) break;
            if (pr.slowT && t.isBoss === false) t.slowT = Math.max(t.slowT || 0, pr.slowT);
            if (pr.kind === 'tide') pr.slowT = 1.6;
            pr.pierce -= 1;
            burst(pr.x, pr.y - 8, { n: 5, kind: pr.kind === 'blade' ? 'petal' : 'ink', cols: [PAL.steel3, PAL.fox3, PAL.petal3], speed: 140, dur: 0.3 });
            if (pr.pierce <= 0) { pr.dead = true; removeFrom(game.projectiles, pr); break; }
          }
        }
      }
    }
  }

  function addZone(z) {
    game.zones.push({ x: z.x, y: z.y, r: z.r || 30, dmg: z.dmg || 5, team: z.team || 'enemy', dur: z.dur || 2, tick: z.tick || 0.5, t: 0, next: 0, kind: z.kind || 'ink', oneShot: Boolean(z.oneShot), stun: z.stun || 0, onDone: z.onDone || null, hit: new Set(), color: z.color || null, dot: Boolean(z.dot) });
  }

  function updateZones(dt) {
    const p = game.player;
    for (const z of game.zones.slice()) {
      if (z.dead || !game.zones.includes(z)) continue;
      z.t += dt;
      if (z.oneShot) {
        if (!z.done && z.t >= 0.3) {
          z.done = true;
          if (z.onDone) z.onDone();
          if (!game.zones.includes(z)) continue;
          game.audio.sfx('bell');
          ringFx(z.x, z.y, 20, z.r, PAL.amber3, 0.35, 4, 0.62);
          for (const t of targets()) {
            if (z.dead || !game.zones.includes(z)) break;
            if (dist(t.x, t.y, z.x, z.y) <= z.r + t.r) {
              dealHit(t, z.dmg, { poise: 2, kb: 60, skill: true, dirX: 0, dirY: 0 });
              if (!t.dead) {
                if (t.isBoss) { t.stunT = Math.max(t.stunT || 0, z.stun * 0.75); t.busy = Math.max(t.busy || 0, 0.45); }
                else if (!(t.staggerImmune > 0)) { t.staggerT = Math.max(t.staggerT || 0, z.stun); t.staggerImmune = 1.8; t.state = 'stagger'; t.t = 0; cancelEnemyTelegraphs(t); }
                else { t.staggerT = Math.max(t.staggerT || 0, z.stun * 0.35); t.state = 'stagger'; t.t = 0; cancelEnemyTelegraphs(t); }
                t.markT = 1.1;
              }
            }
          }
        }
        if (game.zones.includes(z) && z.t >= z.dur) { z.dead = true; removeFrom(game.zones, z); }
        continue;
      }
      if (z.t >= z.next) {
        z.next += z.tick;
        if (z.team === 'enemy') {
          if (p && !p.dead && dist(p.x, p.y, z.x, z.y) < z.r && p.inv <= 0 && !(p.state === 'dash' && p.stateT >= 0 && p.stateT <= 0.14)) {
            // Zones are floor hazards: not parryable.
            damagePlayer(z.dmg, z.x, z.y, { parryable: false, unblockable: false });
          }
          if (z.kind === 'inkpool') {
            burst(z.x + (game.rand() - 0.5) * z.r * 1.2, z.y + (game.rand() - 0.5) * z.r * 0.5, { n: 2, kind: 'ink', cols: [PAL.ink1, PAL.fox2], speed: 30, dur: 0.5, vz: 30 });
          }
        } else {
          for (const t of targets()) {
            if (z.dead || !game.zones.includes(z)) break;
            if (dist(t.x, t.y, z.x, z.y) <= z.r + t.r) {
              if (z.dot) dealHit(t, z.dmg, { poise: 0, kb: 0, skill: false, dot: true, bloom: 0.4, dirX: 0, dirY: 0, heavy: false });
              else dealHit(t, z.dmg, { poise: 1, kb: 40, skill: true, bloom: 3, dirX: 0, dirY: 0, heavy: false });
            }
          }
        }
      }
      if (game.zones.includes(z) && z.t >= z.dur) { z.dead = true; removeFrom(game.zones, z); }
    }
  }

  function updateRings(dt) {
    const p = game.player;
    for (const r of game.rings.slice()) {
      if (r.dead || !game.rings.includes(r)) continue;
      r.t += dt;
      if (r.t < 0) continue;
      const k = clamp(r.t / r.dur, 0, 1);
      r.r = lerp(r.r0, r.r1, 1 - Math.pow(1 - k, 1.6));
      if (!r.hit && p && !p.dead) {
        const d = Math.hypot(p.x - r.x, (p.y - (r.y - 8)) / 0.62);
        if (Math.abs(d - r.r) <= r.width * 0.5 + 4) {
          const res = damagePlayer(r.dmg, r.x, r.y, { source: r.source, parryable: r.parryable !== false });
          if (res !== 'none') r.hit = true;
          if (res === 'parry') { r.life = 0; }
        }
      }
      if (game.rings.includes(r) && r.t >= r.dur) { r.dead = true; removeFrom(game.rings, r); }
    }
    if (game.ringsV) {
      for (const f of game.ringsV.slice()) {
        if (f.dead || !game.ringsV.includes(f)) continue;
        f.t += dt;
        if (f.t >= f.dur) { f.dead = true; removeFrom(game.ringsV, f); }
      }
    }
  }

  function updateTelegraphs(dt) {
    const p = game.player;
    for (const t of game.telegraphs.slice()) {
      if (t.dead || !game.telegraphs.includes(t)) continue;
      t.t += dt;
      // Track-then-lock tells: aim follows the keeper while t.t < trackT of
      // the wind-up, then freezes so a step/roll after the lock is the dodge.
      if (t.trackSrc && !t.locked) {
        const cut = t.dur * (t.trackT ?? 0.45);
        const src = t.trackSrc;
        if (t.t < cut && p && !p.dead && src && !src.dead && game.boss === src) {
          const dx = p.x - t.x, dy = p.y - t.y;
          const d = Math.hypot(dx, dy) || 1;
          t.ax = dx / d; t.ay = dy / d;
        } else {
          t.locked = true; t.lockT = 0;
        }
      }
      if (t.t >= t.dur) {
        t.dead = true; removeFrom(game.telegraphs, t);
        if (!t.fired) {
          t.fired = true;
          const s = t.src;
          const owner = s || (t.trackSrc && t.trackSrc.isBoss ? t.trackSrc : null);
          const cancelled = owner && (owner.dead || owner.staggerT > 0 || owner.stunT > 0 || owner.state === 'stagger');
          if (t.onFire && !cancelled) t.onFire();
        }
      }
    }
  }

  function updateTimers(dt) {
    for (const t of game.timers.slice()) {
      if (t.dead || !game.timers.includes(t)) continue;
      t.t -= dt;
      if (t.t <= 0) { t.dead = true; removeFrom(game.timers, t); t.fn(); }
    }
  }

  function updateTexts(dt) {
    for (let i = game.texts.length - 1; i >= 0; i--) {
      const t = game.texts[i];
      t.t += dt; t.y += t.vy * dt; t.vy *= Math.exp(-2.5 * dt);
      if (t.t >= t.dur) game.texts.splice(i, 1);
    }
  }

  function updateParticles(dt) {
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const q = game.particles[i];
      q.t += dt;
      if (q.t >= q.dur) { game.particles.splice(i, 1); continue; }
      q.vz += q.g * dt;
      q.z += q.vz * dt;
      if (q.z < 0) { q.z = 0; q.vz = 0; q.vx *= 0.5; q.vy *= 0.5; }
      const drag = Math.exp(-q.drag * dt);
      q.vx *= drag; q.vy *= drag;
      q.x += q.vx * dt + (q.wob ? Math.sin(q.t * 7 + q.ph) * q.wob * dt : 0);
      q.y += q.vy * dt;
      q.rot += q.spin * dt;
    }
    for (let i = game.slashes.length - 1; i >= 0; i--) {
      const s = game.slashes[i];
      s.t += dt;
      if (s.t >= s.dur) game.slashes.splice(i, 1);
    }
    for (let i = game.afterimages.length - 1; i >= 0; i--) {
      const a = game.afterimages[i];
      a.t += dt;
      if (a.t >= a.dur) game.afterimages.splice(i, 1);
    }
  }

  // -------------------------------------------------------------------------
  // Player update
  // -------------------------------------------------------------------------

  function updatePlayer(p, dt) {
    p.cleaveRepeatT = Math.max(0, (p.cleaveRepeatT || 0) - dt);
    if (p.dead) {
      p.deadT += dt;
      if (p.deadT >= 0.85 && !game.overlay) {
        game.overlay = 'dead'; game.overlayCursor = 0;
      }
      return;
    }
    // Timers
    p.inv = Math.max(0, p.inv - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.parryCd = Math.max(0, p.parryCd - dt);
    p.flipCd = Math.max(0, p.flipCd - dt);
    p.parrySuccessT = Math.max(0, p.parrySuccessT - dt);
    p.heartCd = Math.max(0, p.heartCd - dt);
    p.castCd = Math.max(0, p.castCd - dt);
    p.riposteT = Math.max(0, p.riposteT - dt);
    p.shieldT = Math.max(0, p.shieldT - dt);
    if (p.shieldT <= 0) p.shield = 0;
    if (p.foxfireT > 0) p.foxfireT -= dt;
    if (p.bloomT > 0) p.bloomT -= dt;
    if (p.comboT > 0) { p.comboT -= dt; if (p.comboT <= 0) p.combo = 0; }
    if (p.styleRankUp > 0) p.styleRankUp = Math.max(0, p.styleRankUp - dt);
    if (p.styleT !== undefined) p.styleT += dt;
    if ((p.style || 0) > 0 && p.styleT > STYLE_DECAY_AFTER) p.style = Math.max(0, p.style - STYLE_DECAY_RATE * dt);
    for (const id of Object.keys(p.cds)) if (p.cds[id] > 0) p.cds[id] = Math.max(0, p.cds[id] - dt);

    // Dash charges recharge.
    if (p.dashCharges < p.dashMax) {
      p.dashRechargeT += dt * (p.bloomT > 0 ? 1.3 : 1);
      const rc = dashRecharge();
      if (p.dashRechargeT >= rc) {
        p.dashRechargeT -= rc;
        p.dashCharges = Math.min(p.dashMax, p.dashCharges + 1);
        if (p.dashCharges < p.dashMax) p.dashRechargeT = 0;
      }
    } else p.dashRechargeT = 0;

    bufferInputs(p);
    // Moonrise auto-triggers at full bloom (no extra button).
    if (p.bloom >= 100 && p.bloomT <= 0) {
      p.bloom = 0; p.bloomT = 5.5 + 0.5 * clamp(skillLvl('moon-siphon'), 0, 3);
      if (hasSkill('moon-vow') && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + 1); game.progress.hp = p.hp; addText(p.x, p.y - 96, '+1 MOON VOW', PAL.petal4, 1); game.audio.sfx('heal'); }
      game.slowmo = Math.max(game.slowmo, 0.12);
      game.flash = Math.max(game.flash, 0.12); game.flashCol = PAL.petal3;
      game.audio.sfx('phase');
      ringFx(p.x, p.y - 20, 20, 150, PAL.petal3, 0.5, 4, 0.62);
      burst(p.x, p.y - 26, { n: 14, kind: 'petal', cols: [PAL.petal3, PAL.petal4, PAL.petal2], speed: 260, dur: 0.8, vz: 90 });
      addText(p.x, p.y - 86, 'MOONRISE', PAL.petal4, 1, { dur: 0.8 });
    }

    const axRaw = (game.input.down('right') ? 1 : 0) - (game.input.down('left') ? 1 : 0);
    const ayRaw = (game.input.down('down') ? 1 : 0) - (game.input.down('up') ? 1 : 0);
    let ax = axRaw, ay = ayRaw;
    const al = Math.hypot(ax, ay);
    if (al > 1) { ax /= al; ay /= al; }
    p.moving = Boolean(ax || ay);
    p.moveT += dt;
    if (p.moving) p.runT += dt;
    else p.runT = 0;

    // Global escape hatches: Hades-style dash cancel out of almost anything
    // (including slow attack startups and casts) once the swing has begun.
    const canDash = p.buf.dash > 0 && p.dashCharges > 0 && p.state !== 'dash' && p.state !== 'hurt' && p.state !== 'flip';
    if (canDash) {
      const cancelAttack = p.state === 'attack' && p.atk && p.atk.t >= 0.02;
      const cancelState = p.state === 'charge' || p.state === 'cast' || p.state === 'idle' || (p.state === 'parry' && p.parrySuccessT <= 0);
      if (cancelAttack || cancelState) { startDash(p, ax || p.aimX, ay || p.aimY); return; }
    }
    // Parry and Cast can also cancel attack start-up / charge / cast recovery.
    if (p.state === 'attack' && p.atk && p.atk.t >= 0.02) {
      if (p.buf.parry > 0 && p.parryCd <= 0) { consume(p, 'parry'); if (startParry(p)) return; }
      if (p.buf.cast > 0 && p.castCd <= 0) { consume(p, 'cast'); if (basicCast(p)) { /* keep swing going */ } }
    }

    switch (p.state) {
      case 'idle': {
        // Isotropic top-down movement with a tight accel/stop curve.
        if (p.moving) {
          setAimFromMove(p, ax, ay);
          const ms = MOVE_SPEED * (p.form === 'sakura' ? 1.08 : 1) * weaponFactor('move');
          p.vx += (ax * ms - p.vx) * damp(25, dt);
          p.vy += (ay * ms - p.vy) * damp(25, dt);
        } else {
          const f = damp(25, dt);
          p.vx += (0 - p.vx) * f; p.vy += (0 - p.vy) * f;
        }
        p.x += p.vx * dt; p.y += p.vy * dt;

        if (tryCastBuffered(p, false)) break;
        if (p.buf.cast > 0 && p.castCd <= 0) { consume(p, 'cast'); if (basicCast(p)) break; }
        if (p.buf.heavy > 0 || (game.input.down('heavy') && (p.cleaveRepeatT || 0) <= 0)) {
          consume(p, 'heavy');
          let dx = p.moving ? ax : p.face, dy = p.moving ? ay : 0;
          const aa = autoAim(p, 195); if (aa) { dx = aa[0]; dy = aa[1]; }
          startAttack(p, HEAVY, dx, dy);
          break;
        }
        if (p.buf.light > 0) {
          const idx = p.comboT > 0 ? (p.combo % 3) : 0;
          let dx = p.moving ? ax : p.face, dy = p.moving ? ay : 0;
          const aa = autoAim(p, 195); if (aa) { dx = aa[0]; dy = aa[1]; }
          startAttack(p, LIGHT[idx], dx, dy);
          consume(p, 'light');
          break;
        }
        break;
      }
      case 'dash': {
        p.stateT += dt; p.dashT += dt;
        const sp = DASH_SPEED * (1 - 0.45 * (p.stateT / DASH_TIME));
        p.x += p.dashDirX * sp * dt;
        p.y += p.dashDirY * sp * dt;
        p.afterT -= dt;
        if (p.afterT <= 0) {
          p.afterT = 0.028;
          game.afterimages.push({ spr: p.form === 'ink' ? 'hina_ink_dash' : 'hina_sakura_dash', x: p.x, y: p.y, t: 0, dur: 0.22, col: p.form === 'ink' ? PAL.fox3 : PAL.petal3, flip: p.face < 0 });
        }
        if (p.buf.light > 0 || p.buf.heavy > 0) {
          p.dashBuf = p.buf.light > 0 ? 'light' : 'heavy';
          consume(p, p.dashBuf === 'light' ? 'light' : 'heavy');
        }
        if (p.dashT >= DASH_TIME) {
          p.state = 'idle'; p.stateT = 0;
          // Carry momentum straight into the held direction so dashes chain
          // into runs without a dead stop.
          if (ax || ay) { const ms = MOVE_SPEED * (p.form === 'sakura' ? 1.08 : 1) * weaponFactor('move'); p.vx = ax * ms; p.vy = ay * ms; }
          else { p.vx = 0; p.vy = 0; }
          if (p.dashBuf) {
            const b = p.dashBuf; p.dashBuf = null;
            // Match chain rule: held movement wins; neutral uses 360° nearest.
            let ddx = p.dashDirX, ddy = p.dashDirY;
            if (ax || ay) { const ml = Math.hypot(ax, ay) || 1; ddx = ax / ml; ddy = ay / ml; }
            else { const aa = nearestTargetAny(p, 240); if (aa) { ddx = aa[0]; ddy = aa[1]; } }
            startAttack(p, DASH_ATK, ddx, ddy);
            consume(p, 'light'); consume(p, 'heavy');
            void b;
          }
        }
        break;
      }
      case 'attack': {
        const a = p.atk;
        if (!a) { p.state = 'idle'; break; }
        const def = a.def;
        a.t += dt;
        // Hold heavy through the wind-up to upgrade the slam into a full
        // cleave (checked before heavy's active frame, so it never double-hits).
        if (def.name === 'heavy' && a.t >= CLEAVE_HOLD && a.t < def.active[0] && game.input.down('heavy')) {
          const aa = autoAim(p, 200);
          const dx = aa ? aa[0] : p.aimX, dy = aa ? aa[1] : p.aimY;
          const carried = Math.min(0.11, a.t + 0.02);
          startAttack(p, CLEAVE, dx, dy);
          // Upgrade in place: carry elapsed time into the cleave wind-up so
          // holding K hits ~0.11s after the press instead of replaying a full
          // wind-up (and no crouch→stand pop at the switch).
          p.atk.t = carried;
          p.stateT = carried;
          game.audio.sfx('heavy');
          kickZoom(0.018);
          break;
        }
        // lunge during startup + active
        if (a.t < def.active[1]) {
          const l = def.lunge * (a.t < def.active[0] ? 1 : 0.35);
          p.x += p.aimX * l * dt;
          p.y += p.aimY * l * dt;
        }
        const rm = reachMul();
        const range = def.range * rm;
        if (!a.fxDone && a.t >= def.active[0]) {
          a.fxDone = true;
          game.audio.sfx(def.sfx);
          const colBody = p.form === 'ink' ? PAL.fox3 : PAL.petal3;
          const colCore = p.form === 'ink' ? PAL.fox4 : PAL.paper;
          if (def.ring) {
            // Cleave: one directional tapered ink-brush sweep matching its hit arc.
            const ringBody = p.form === 'ink' ? PAL.fox3 : PAL.verm3;
            const ringCore = p.form === 'ink' ? PAL.fox4 : PAL.amber4;
            slashFx(p.x, p.y, p.aimX, p.aimY, range * 0.96, def.arc, ringBody, ringCore, 0.24, 5, true);
            burst(p.x + p.aimX * 22, p.y + p.aimY * 22 - 14, { n: 4, kind: 'petal', cols: [ringBody, ringCore, PAL.paper], speed: 150, dur: 0.3, vz: 40 });
          } else {
            slashFx(p.x, p.y, p.aimX, p.aimY, range, def.arc, colBody, colCore, 0.16, def.heavy ? 4 : 3, true);
          }
        }
        if (a.t >= def.active[0] && a.t <= def.active[1]) {
          // resolve once per enemy using the Set in a.hit; new enemies entering still get hit.
          const riposte = Boolean(a.riposte);
          const wNow = WEAPONS[game.progress.meta && game.progress.meta.weapon] ? game.progress.meta.weapon : 'katana';
          const odP = wNow === 'odachi' && (def.name === 'heavy' || def.name === 'cleave') ? 1.5 : 1;
          const hitNow = coneHit(p.x, p.y, p.aimX, p.aimY, range, def.arc, def.dmg * a.chargeMul * (riposte ? 1.6 : 1), {
            poise: def.poise * odP, kb: def.kb * (riposte ? 1.15 : 1), heavy: def.heavy, hitSet: a.hit, skill: def.name === 'cleave', crit: riposte,
            lightChain: def.name === 'light1' || def.name === 'light2' || def.name === 'light3',
          });
          if (def.name === 'light3' && wNow === 'fan') p.dashCharges = Math.min(p.dashMax, p.dashCharges + 1);
          void hitNow;
          // Twin Fang: the finisher also looses a blade wave.
          if (def.name === 'light3' && hasSkill('twin-fang') && !a.waved) {
            a.waved = true;
            const lv = skillLvl('twin-fang');
            spawnProj({ x: p.x + p.aimX * 30, y: p.y + p.aimY * 30 - 10, vx: p.aimX * 430, vy: p.aimY * 430, r: 20, dmg: 10 + 5 * (lv - 1), team: 'player', kind: 'blade', pierce: 99, life: 0.45, color: p.form === 'ink' ? PAL.fox3 : PAL.petal3 });
          }
        }
        const activeEnd = def.active[1];
        // Cancels / chains after the active frames, but always leave at least
        // one rendered beat after the contact frame lands.
        const chainAt = Math.max(def.active[0] + 0.02, activeEnd - 0.03);
        if (a.t >= chainAt) {
          if (tryCastBuffered(p, false)) break;
          if (p.buf.cast > 0 && p.castCd <= 0) { consume(p, 'cast'); if (basicCast(p)) break; }
          if (p.buf.flip > 0 && p.flipCd <= 0) { consume(p, 'flip'); if (startFlip(p)) break; }
          if (p.buf.parry > 0 && p.parryCd <= 0) { consume(p, 'parry'); if (startParry(p)) break; }
          if (p.buf.dash > 0 && p.dashCharges > 0) { consume(p, 'dash'); if (startDash(p, ax || p.aimX, ay || p.aimY)) break; }
          // Each chain link re-aims from current movement intent, else the
          // nearest foe in any direction (never a stale cone-locked aim).
          const aimLink = () => {
            if (p.moving) {
              const ml = Math.hypot(ax, ay) || 1;
              return [ax / ml, ay / ml];
            }
            const aa = nearestTargetAny(p, 240);
            return aa ? aa : [p.aimX, p.aimY];
          };
          if (p.buf.heavy > 0 && (def.name === 'light1' || def.name === 'light2')) {
            consume(p, 'heavy');
            const [lx, ly] = aimLink(); startAttack(p, HEAVY, lx, ly); break;
          }
          if (p.buf.light > 0 && def.name !== 'dashatk' && def.name !== 'cleave') {
            if (def.name === 'light1') { consume(p, 'light'); const [lx, ly] = aimLink(); startAttack(p, LIGHT[1], lx, ly); break; }
            if (def.name === 'light2') { consume(p, 'light'); const [lx, ly] = aimLink(); startAttack(p, LIGHT[2], lx, ly); break; }
            if (def.name === 'light3') { consume(p, 'light'); const [lx, ly] = aimLink(); startAttack(p, LIGHT[0], lx, ly); break; }
            if (def.name === 'heavy') { consume(p, 'light'); const [lx, ly] = aimLink(); startAttack(p, LIGHT[0], lx, ly); break; }
          }
        }
        if (a.t >= def.dur) { if (def.name === 'cleave') p.cleaveRepeatT = CLEAVE_REPEAT; p.state = 'idle'; p.stateT = 0; p.atk = null; }
        break;
      }
      case 'charge': {
        p.stateT += dt; p.chargeT += dt;
        if (p.moving) { p.vx += (ax * MOVE_SPEED * 0.45 - p.vx) * damp(14, dt); p.vy += (ay * MOVE_SPEED * 0.36 - p.vy) * damp(14, dt); }
        else { p.vx += (0 - p.vx) * damp(18, dt); p.vy += (0 - p.vy) * damp(18, dt); }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.moving) setAimFromMove(p, ax, ay);
        if (p.chargeT > 0.06 && Math.floor(p.chargeT * 60) % 6 === 0) {
          particle('spark', p.x + (game.rand() - 0.5) * 30, p.y - 10 - game.rand() * 30, { vx: (game.rand() - 0.5) * 30, vy: -30 - game.rand() * 40, z: 20 + game.rand() * 20, dur: 0.3, col: p.chargeT > 0.26 ? PAL.amber4 : PAL.steel3, size: 2 });
        }
        // Release or auto-fire at full charge; snap toward the nearest foe when standing still.
        const release = !game.input.down('heavy') || p.chargeT >= 0.44;
        if (release) {
          if (!p.moving) { const aa = autoAim(p, 170); if (aa) { p.aimX = aa[0]; p.aimY = aa[1]; if (Math.abs(aa[0]) > 0.01) p.face = aa[0] < 0 ? -1 : 1; } }
          if (p.chargeT >= 0.13) startCleave(p);
          else startHeavy(p);
          break;
        }
        if (p.buf.flip > 0 && p.flipCd <= 0) { consume(p, 'flip'); if (startFlip(p)) break; }
        break;
      }
      case 'cast': {
        p.stateT += dt;
        const f = damp(22, dt);
        p.vx += (0 - p.vx) * f; p.vy += (0 - p.vy) * f;
        p.x += p.vx * dt; p.y += p.vy * dt;
        // Cancel the short cast recovery into the next action.
        if (p.stateT >= 0.06 && (p.buf.light > 0 || p.buf.heavy > 0 || p.buf.flip > 0 || p.buf.parry > 0)) {
          p.state = 'idle'; p.castFx = null; break;
        }
        if (p.stateT >= 0.14) { p.state = 'idle'; p.castFx = null; }
        break;
      }
      case 'parry': {
        p.parryT += dt;
        p.vx += (0 - p.vx) * damp(20, dt); p.vy += (0 - p.vy) * damp(20, dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.parrySuccessT > 0) {
          // Brief frozen riposte window; can chain straight into any attack or skill.
          if (p.buf.light > 0) { consume(p, 'light'); startAttack(p, LIGHT[0], p.aimX, p.aimY); break; }
          if (p.buf.heavy > 0) {
            consume(p, 'heavy');
            const aa = autoAim(p, 180);
            startAttack(p, HEAVY, aa ? aa[0] : p.aimX, aa ? aa[1] : p.aimY);
            break;
          }
          if (tryCastBuffered(p, false)) break;
        }
        if (p.parryT >= PARRY_TOTAL) { p.state = 'idle'; p.parryT = 0; }
        break;
      }
      case 'flip': {
        p.flipT += dt;
        p.x += p.vx * dt * 0.4; p.y += p.vy * dt * 0.4;
        if (!p.flipStruck && p.flipT >= 0.06) {
          p.flipStruck = true;
          slashFx(p.x, p.y, p.x + 20, p.y, 68, TAU, p.form === 'ink' ? PAL.fox3 : PAL.petal3, PAL.paper, 0.22, 4);
          for (const t of targets()) {
            if (dist(t.x, t.y, p.x, p.y) <= 68 + t.r) {
              dealHit(t, 6, { poise: 1, kb: 100, dirX: Math.sign(t.x - p.x) || 1, dirY: 0, skill: true, bloom: 3, mark: true });
            }
          }
          game.afterimages.push({ spr: p.form === 'ink' ? 'hina_sakura_dash' : 'hina_ink_dash', x: p.x, y: p.y, t: 0, dur: 0.28, col: PAL.steel3, flip: p.face < 0 });
        }
        if (p.flipT >= 0.18) { p.state = 'idle'; p.flipT = 0; }
        break;
      }
      case 'hurt': {
        p.hurtT -= dt;
        p.vx *= Math.exp(-5 * dt); p.vy *= Math.exp(-5 * dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.hurtT <= 0) { p.state = 'idle'; p.hurtT = 0; }
        break;
      }
      default: break;
    }
    clampFloor(p);
  }

  // -------------------------------------------------------------------------
  // Wave / stage clearing
  // -------------------------------------------------------------------------

  function waveAlive() {
    for (const e of game.enemies) if (!e.dead) return true;
    return false;
  }

  function spawnWave(index) {
    const wave = game.waves[index];
    if (!wave) return;
    const regionCol = game.region && game.region.id === 'bamboo' ? PAL.fox3 : game.region && game.region.id === 'sanctum' ? PAL.petal3 : PAL.amber3;
    wave.forEach((s, i) => {
      const ep = clampToStageFloor(game.bgId, s.x, s.y, 12);
      const e = spawnEnemy(s.k, ep.x, ep.y, i * 0.1, { elite: Boolean(s.elite) });
      e.eliteKey = `${game.stageIndex}:${index}:${i}`;
      e.face = s.x < game.player.x ? 1 : -1;
      // Spawn sigil: a gathering ring and cast-ring sheet under each rise slot.
      ringFx(s.x, s.y, 44, 8, regionCol, 0.52, 3, 0.62);
      spawnFx('castRing', { x: s.x, y: s.y, dur: 0.55, scale: 0.9 + (i % 2) * 0.08, layer: 'floor' });
      burst(s.x, s.y - 4, { n: 6, kind: 'dust', cols: [regionCol, PAL.steel2, PAL.ink1], speed: 70, dur: 0.5, vz: 20 });
    });
  }

  function onFightCleared() {
    // Only the final boss bypasses gates and goes to the ending.
    if (game.kind === 'boss' && game.stageIndex >= TOTAL_STAGES - 1) {
      later(1.2, () => { if (game.scene === 'play' && game.player && !game.player.dead) showEnding(); });
    }
  }

  function spiritTarget() {
    const lv = game.progress.lv || {};
    const order = Object.keys(SKILLS);
    const cand = order.filter((id) => (lv[id] || 0) > 0 && (lv[id] || 0) < 3).sort((a, b) => (lv[b] - lv[a]) || (order.indexOf(a) - order.indexOf(b)));
    return cand[0] || null;
  }

  function gateRightInfo() {
    const ri = game.regionIndex || 0;
    if (ri === 0) return { type: 'rest', label: 'REST', sub: '+3 PETALS · +8 MOON', color: PAL.fox3 };
    if (ri === 1) return { type: 'moon', label: 'MOON', sub: `+${Math.round(20 * moonMul())} MOON · +2 PETALS`, color: PAL.amber3 };
    const st = spiritTarget();
    return { type: 'spirit', label: 'SPIRIT', sub: st ? `SKILL UP · ${SKILLS[st].name.toUpperCase()} · +8 MOON · +1 PETAL` : '+23 MOON · +1 PETAL', color: PAL.steel3 };
  }

  function makeGates() {
    const y = FLOOR.y0 + 122;
    const pd = game.progress.pendingDraft;
    const leftCard = pd && pd.choices && pd.choices[0] ? SKILLS[pd.choices[0].id] : null;
    let left = {
      side: 'left', slot: 0, type: 'boon', x: 178, y, r: 44, label: 'BOON',
      sub: leftCard ? `${leftCard.kind === 'active' ? 'ACTIVE' : 'PASSIVE'} · ${leftCard.name.toUpperCase()}` : 'CHOOSE A MEMORY', color: PAL.verm4,
    };
    if (game.stageIndex === 2) left = { side: 'left', slot: 0, type: 'shop', x: 178, y, r: 44, label: 'SHOP', sub: 'SPEND GILT · BUY RELICS', color: PAL.amber3 };
    else if (game.stageIndex === 4) left = { side: 'left', slot: 0, type: 'event', x: 178, y, r: 44, label: 'EVENT', sub: 'A VOICE AT THE GATE', color: PAL.fox3 };
    const dual = game.stageIndex % 2 === 1 && pd && pd.choicesB && pd.choicesB.length;
    let right;
    if (dual) {
      const rc = SKILLS[pd.choicesB[0].id];
      right = { side: 'right', slot: 1, type: 'boon', x: 462, y, r: 44, label: 'BOON', sub: rc ? `${rc.kind === 'active' ? 'ACTIVE' : 'PASSIVE'} · ${rc.name.toUpperCase()}` : 'CHOOSE A MEMORY', color: PAL.steel3 };
    } else {
      const r = gateRightInfo();
      right = { side: 'right', slot: 1, type: r.type, x: 462, y, r: 44, label: r.label, sub: r.sub, color: r.color };
    }
    return [left, right];
  }

  function commitGate(g) {
    if (!g || game.clearPhase !== 'gates') return;
    const p = game.player;
    const meta = game.progress.meta || (game.progress.meta = defaultMeta());
    if (g.type === 'shop') { openShop(); return; }
    if (g.type === 'event') { openEvent(); return; }
    if (g.type === 'boon') {
      const pd = game.progress.pendingDraft;
      if (!pd || !pd.choices || !pd.choices.length) return;
      if (g.slot === 1 && pd.choicesB && pd.choicesB.length) pd.choices = pd.choicesB.map((c) => ({ ...c }));
      pd.gate = 'boon';
      game.progress.clearedStage = null;
      game.gates = []; game.gateOpen = 0; game.gateNear = null; game.clearPhase = null;
      saveProgress();
      game.gates = [];
      enterDraft();
      return;
    }
    if (g.type === 'rest') {
      p.hp = Math.min(p.maxHp, p.hp + 3);
      meta.moon = (meta.moon || 0) + 8;
      game.audio.sfx('heal');
      setToast('REST · +3 PETALS · +8 MOON', PAL.fox3);
    } else if (g.type === 'moon') {
      p.hp = Math.min(p.maxHp, p.hp + 2);
      const pay = Math.round(20 * moonMul());
      meta.moon = (meta.moon || 0) + pay;
      game.audio.sfx('pick');
      setToast(`MOON · +${pay} MOON · +2 PETALS`, PAL.amber4);
    } else if (g.type === 'spirit') {
      p.hp = Math.min(p.maxHp, p.hp + 1);
      const id = spiritTarget();
      if (id) {
        game.progress.lv[id] = Math.min(3, (game.progress.lv[id] || 0) + 1);
        game.audio.sfx('pick');
        setToast(`SPIRIT · ${SKILLS[id].name.toUpperCase()} LV ${game.progress.lv[id]} · +8 MOON · +1 PETAL`, PAL.steel3);
      } else {
        meta.moon = (meta.moon || 0) + 15;
        game.audio.sfx('pick');
        setToast('SPIRIT · +23 MOON · +1 PETAL', PAL.steel3);
      }
      meta.moon = (meta.moon || 0) + 8;
    }
    game.progress.hp = p.hp;
    game.progress.clearedStage = null;
    game.progress.pendingDraft = null;
    game.gates = []; game.gateOpen = 0; game.gateNear = null; game.clearPhase = null;
    saveProgress();
    nextStage();
  }

  function buildDraftChoices(pref = 'active') {
    const lv = game.progress.lv;
    const slots = game.progress.skills;
    const actives = [], passives = [];
    for (const id of Object.keys(SKILLS)) {
      const s = SKILLS[id];
      const cur = lv[id] || 0;
      if (s.kind === 'active') {
        if (cur === 0 && slots.length < 3) actives.push({ id, new: true, active: true });
        else if (cur > 0 && cur < 3) actives.push({ id, new: false, active: true });
      } else if (cur < 3) {
        passives.push({ id, new: cur === 0, active: false });
      }
    }
    const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(game.rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
    shuffle(actives); shuffle(passives);
    const choices = [];
    // Duo boons unlock once both prerequisite skills are owned.
    const duos = [];
    for (const id of Object.keys(SKILLS)) {
      const sk = SKILLS[id];
      if (!sk.duo || (lv[id] || 0) >= 1) continue;
      if ((lv[sk.duo[0]] || 0) > 0 && (lv[sk.duo[1]] || 0) > 0) duos.push({ id, new: true, active: false });
    }
    if (duos.length) choices.push(duos[0]);
    // Active gate favours actives (new arts / upgrades); Passive gate favours passives.
    const order = pref === 'passive' ? [passives, actives] : [actives, passives];
    for (const pool of order) {
      while (choices.length < 3 && pool.length) choices.push(pool.shift());
    }
    if (choices.length < 3) {
      for (const s of SKILL_IDS) {
        if (choices.length >= 3) break;
        if (choices.some((c) => c.id === s)) continue;
        const cur = lv[s] || 0;
        if (cur >= 3) continue;
        if (SKILLS[s].kind === 'passive' || (cur > 0 && slots.length <= 3)) choices.push({ id: s, new: cur === 0, active: SKILLS[s].kind === 'active' });
      }
    }
    return choices.slice(0, 3);
  }

  function enterDraft() {
    if (!game.player || game.player.dead) return;
    if (game.scene !== 'play' && game.scene !== 'draft') return;
    const pd = game.progress.pendingDraft;
    if (!pd || !pd.choices || !pd.choices.length) { nextStage(); return; }
    game.gates = []; game.clearPhase = null; game.gateOpen = 0; game.gateNear = null;
    game.draft = { choices: pd.choices.map((c) => ({ ...c })), cursor: 0, t: 0 };
    game.scene = 'draft';
    game.draftCursor = 0;
    game.input.clearTaps();
    game.audio.sfx('ui');
  }

  function settleClear(heal) {
    const p = game.player;
    if (!p || p.dead) return;
    // Clear hostile pressure before the fanfare so a stray projectile/zone can
    // never steal the clear heal or race the gate choice.
    game.telegraphs.length = 0; game.projectiles.length = 0; game.zones.length = 0;
    if (game.progress.healedStage !== game.stageIndex) {
      if (heal > 0 && p.hp < p.maxHp) {
        const before = p.hp;
        p.hp = Math.min(p.maxHp, p.hp + heal);
        const gained = p.hp - before;
        if (gained > 0) addText(p.x, p.y - 92, `+${gained} PETAL`, PAL.petal4, 1, { dur: 1.0, vy: -22 });
      }
      game.progress.healedStage = game.stageIndex;
      game.audio.sfx('heal');
    }
    game.progress.hp = p.hp;
    const isFinal = game.kind === 'boss' && game.stageIndex >= TOTAL_STAGES - 1;
    if (isFinal) {
      // Pay out once at clear; the ending card is display-only so reloads can
      // never lose or duplicate the reward.
      const meta = game.progress.meta || (game.progress.meta = defaultMeta());
      const pay = Math.round(80 * moonMul());
      meta.moon = (meta.moon || 0) + pay;
      game.lastMoon = pay;
      game.progress.lastMoon = pay;
      game.progress.clears = (game.progress.clears || 0) + 1;
      game.progress.stage = 0; game.progress.skills = []; game.progress.lv = {}; game.progress.hp = null;
      game.progress.healedStage = -1; game.progress.clearedStage = null; game.progress.pendingDraft = null;
      game.progress.usedRevive = false; game.progress.eliteClaims = []; game.progress.endingPending = true; game.progress.endingPaid = true;
      game.clearPhase = null; game.gates = [];
      saveProgress();
      onFightCleared();
      return;
    }
    // Clear stipend in gilt for the room shop, then pre-roll both boon pools.
    game.progress.gilt = (game.progress.gilt || 0) + (game.kind === 'boss' ? 8 : 5);
    const choices = buildDraftChoices('active').map((c) => ({ ...c }));
    const choicesB = buildDraftChoices('passive').map((c) => ({ ...c }));
    game.progress.pendingDraft = { stage: game.stageIndex, gate: null, choices, choicesB };
    game.progress.clearedStage = game.stageIndex;
    game.clearPhase = 'gates';
    game.gates = makeGates();
    game.gateOpen = 0; game.gateNear = null;
    game.audio.sfx('pick');
    saveProgress();
  }

  const SKILL_IDS = Object.keys(SKILLS);

  function grantSkill(id) {
    const lv = game.progress.lv;
    const s = SKILLS[id];
    if (!s) return;
    if (s.kind === 'active') {
      if (!lv[id]) { if (game.progress.skills.length < 3) game.progress.skills.push(id); lv[id] = 1; }
      else lv[id] = Math.min(3, lv[id] + 1);
    } else lv[id] = Math.min(3, (lv[id] || 0) + 1);
    if (game.player) {
      const nm = maxHpOf(game.progress);
      const gain = Math.max(0, nm - game.player.maxHp);
      game.player.maxHp = nm;
      if (gain > 0) game.player.hp = Math.min(nm, game.player.hp + gain);
      game.progress.hp = game.player.hp;
    }
  }

  function makeShopOffers() {
    const pool = [];
    const a = buildDraftChoices('active')[0];
    const b = buildDraftChoices('passive')[0];
    if (a) pool.push(a.id);
    if (b && !pool.includes(b.id)) pool.push(b.id);
    if (pool.length < 2) { const c = buildDraftChoices('passive').find((x) => !pool.includes(x.id)); if (c) pool.push(c.id); }
    const offers = pool.map((id) => ({ kind: 'skill', id, cost: 10, sold: false }));
    offers.push({ kind: 'heal', cost: 6, sold: false });
    return offers;
  }

  function openShop() {
    game.progress.pendingDraft.gate = 'shop';
    game.shop = { offers: makeShopOffers(), cursor: 0 };
    game.gates = []; game.gateOpen = 0; game.gateNear = null; game.clearPhase = null;
    game.scene = 'shop';
    game.input.clearTaps();
    game.audio.sfx('ui');
  }

  function finishShop() {
    game.shop = null;
    game.progress.pendingDraft = null;
    game.progress.clearedStage = null;
    game.scene = 'play';
    saveProgress();
    nextStage();
  }

  function updateShop(dt) {
    const sh = game.shop;
    if (!sh) { finishShop(); return; }
    const n = sh.offers.length + 1;
    if (game.input.tap('up')) { sh.cursor = (sh.cursor + n - 1) % n; game.audio.sfx('ui'); }
    if (game.input.tap('down')) { sh.cursor = (sh.cursor + 1) % n; game.audio.sfx('ui'); }
    if (game.input.tap('pause')) { finishShop(); return; }
    if (game.input.tap('confirm') || game.input.tap('light')) {
      if (sh.cursor === sh.offers.length) { finishShop(); return; }
      const o = sh.offers[sh.cursor];
      if (!o || o.sold) return;
      if ((game.progress.gilt || 0) < o.cost) { game.audio.sfx('deny'); return; }
      game.progress.gilt -= o.cost; o.sold = true;
      if (o.kind === 'heal') {
        game.player.hp = Math.min(game.player.maxHp, game.player.hp + 3);
        game.progress.hp = game.player.hp;
        game.audio.sfx('heal');
      } else { grantSkill(o.id); game.audio.sfx('pick'); }
      saveProgress();
    }
  }

  function openEvent() {
    const ids = Object.keys(EVENTS);
    const id = ids[Math.min(ids.length - 1, Math.floor(game.rand() * ids.length))];
    game.event = { id, cursor: 0, t: 0 };
    game.progress.pendingDraft.gate = 'event';
    game.gates = []; game.gateOpen = 0; game.gateNear = null; game.clearPhase = null;
    game.scene = 'event';
    game.input.clearTaps();
    game.audio.sfx('ui');
  }

  function finishEvent() {
    game.event = null;
    game.progress.pendingDraft = null;
    game.progress.clearedStage = null;
    game.scene = 'play';
    saveProgress();
    nextStage();
  }

  function updateEvent(dt) {
    const ev = game.event;
    if (!ev) { finishEvent(); return; }
    if (game.input.tap('left') || game.input.tap('up') || game.input.tap('right') || game.input.tap('down')) { ev.cursor = ev.cursor ? 0 : 1; game.audio.sfx('ui'); }
    if (game.input.tap('confirm') || game.input.tap('light')) {
      const p = game.player;
      if (ev.id === 'mirror_bargain') {
        if (ev.cursor === 0) {
          const elig = Object.keys(game.progress.lv).filter((id) => SKILLS[id] && (game.progress.lv[id] || 0) < 3 && !SKILLS[id].duo);
          if (elig.length) grantSkill(elig[Math.floor(game.rand() * elig.length)]);
          p.hp = Math.max(1, p.hp - 1); game.progress.hp = p.hp;
          game.audio.sfx('pick');
        } else {
          game.progress.gilt = (game.progress.gilt || 0) + 12;
          game.audio.sfx('confirm');
        }
      } else {
        if (ev.cursor === 0) {
          p.hp = p.maxHp; game.progress.hp = p.hp; game.progress.gilt = (game.progress.gilt || 0) + 8;
          game.audio.sfx('heal');
        } else {
          const pick = buildDraftChoices('passive')[0];
          if (pick) grantSkill(pick.id);
          game.audio.sfx('pick');
        }
      }
      finishEvent();
    }
  }

  function pickDraft(i) {
    const d = game.draft;
    if (!d) return;
    const c = d.choices[i];
    if (!c) return;
    const lv = game.progress.lv;
    const s = SKILLS[c.id];
    if (s.kind === 'active') {
      if (!lv[c.id]) {
        if (game.progress.skills.length < 3) game.progress.skills.push(c.id);
        lv[c.id] = 1;
      } else lv[c.id] = Math.min(3, lv[c.id] + 1);
    } else {
      lv[c.id] = Math.min(3, (lv[c.id] || 0) + 1);
    }
    // Fox Vigor picked mid-run: max HP rise also grants the new petal.
    if (game.player) {
      const nm = maxHpOf(game.progress);
      const gain = Math.max(0, nm - game.player.maxHp);
      game.player.maxHp = nm;
      if (gain > 0) game.player.hp = Math.min(nm, game.player.hp + gain);
      game.progress.hp = game.player.hp;
    }
    game.draft = null;
    game.progress.pendingDraft = null;
    game.progress.clearedStage = null;
    game.gates = []; game.clearPhase = null;
    game.audio.sfx('pick');
    saveProgress();
    nextStage();
  }

  function nextStage() {
    const next = game.stageIndex + 1;
    if (next >= TOTAL_STAGES) { showEnding(); return; }
    startStage(next);
  }

  // -------------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------------

  function toggleSetting(k) {
    const s = game.settings;
    if ((k === 'reduced' || k === 'shake') && s.osReduced) { game.audio.sfx('deny'); return; }
    if (k === 'shake' && s.reduced) { game.audio.sfx('deny'); return; }
    s[k] = !s[k];
    if (k === 'reduced' && s.reduced) s.shake = false;
    if (onSettingsChange) onSettingsChange(s);
    game.audio.sfx('confirm');
  }

  function updateOverlayInput() {
    if (game.overlay === 'confirm') {
      const c = game.confirm || { action: 'new', cursor: 0 };
      if (game.input.tap('left') || game.input.tap('right') || game.input.tap('up') || game.input.tap('down')) { c.cursor = c.cursor ? 0 : 1; game.overlayCursor = c.cursor; game.audio.sfx('ui'); }
      if (game.input.tap('pause')) { game.overlay = null; game.confirm = null; game.overlayCursor = 0; game.audio.sfx('ui'); return true; }
      if (game.input.tap('confirm') || game.input.tap('light')) {
        const yes = c.cursor === 1;
        game.overlay = null; game.confirm = null; game.overlayCursor = 0;
        if (yes) { game.audio.sfx('confirm'); newGame(); } else game.audio.sfx('ui');
      }
      return true;
    }
    if (game.overlay === 'pause') {
      const items = ['RESUME', 'RESTART FIGHT', 'SETTINGS', 'QUIT TO TITLE'];
      if (game.input.tap('up')) { game.overlayCursor = (game.overlayCursor + items.length - 1) % items.length; game.audio.sfx('ui'); }
      if (game.input.tap('down')) { game.overlayCursor = (game.overlayCursor + 1) % items.length; game.audio.sfx('ui'); }
      if (game.input.tap('pause')) { game.overlay = null; game.audio.sfx('ui'); return; }
      if (game.input.tap('confirm') || game.input.tap('light')) {
        const c = game.overlayCursor;
        if (c === 0) { game.overlay = null; game.audio.sfx('ui'); }
        else if (c === 1) { game.overlay = null; retryStage(); }
        else if (c === 2) { game.overlay = null; game.overlayReturn = 'pause'; game.overlay = 'settings'; game.overlayCursor = 0; game.audio.sfx('confirm'); }
        else if (c === 3) { game.overlay = null; game.audio.sfx('confirm'); toTitleFromPlay(); }
      }
      return true;
    }
    if (game.overlay === 'settings') {
      const items = ['shake', 'reduced', 'sound', 'back'];
      const closeSettings = () => {
        const ret = game.overlayReturn; game.overlayReturn = null;
        game.overlay = ret === 'pause' ? 'pause' : null;
        game.overlayCursor = ret === 'pause' ? 2 : 0;
        game.audio.sfx('ui');
      };
      if (game.input.tap('up')) { game.overlayCursor = (game.overlayCursor + items.length - 1) % items.length; game.audio.sfx('ui'); }
      if (game.input.tap('down')) { game.overlayCursor = (game.overlayCursor + 1) % items.length; game.audio.sfx('ui'); }
      if (game.input.tap('pause')) { closeSettings(); return true; }
      if (game.input.tap('confirm') || game.input.tap('light')) {
        const k = items[game.overlayCursor];
        if (k === 'back') { closeSettings(); return true; }
        toggleSetting(k);
      }
      return true;
    }
    if (game.overlay === 'dead') {
      if (game.input.tap('confirm') || game.input.tap('light')) { game.audio.sfx('confirm'); retryRun(); }
      else if (game.input.tap('pause')) { game.overlay = null; game.audio.sfx('ui'); toTitleFromPlay(); }
      return true;
    }
    if (game.overlay === 'mirror') {
      const items = MIRROR_UPGRADES;
      const n = items.length;
      if (game.input.tap('up')) { game.overlayCursor = (game.overlayCursor + n - 1) % n; game.audio.sfx('ui'); }
      if (game.input.tap('down')) { game.overlayCursor = (game.overlayCursor + 1) % n; game.audio.sfx('ui'); }
      if (game.input.tap('pause')) { game.overlay = null; game.overlayCursor = 0; game.audio.sfx('ui'); return true; }
      if (game.input.tap('confirm') || game.input.tap('light')) {
        const u = items[game.overlayCursor];
        const meta = game.progress.meta || (game.progress.meta = defaultMeta());
        const rank = Number(meta[u.id] || 0);
        const cost = u.costs[rank];
        if (u && rank < u.max && meta.moon >= cost) {
          meta.moon -= cost; meta[u.id] = rank + 1;
          game.audio.sfx('confirm');
          game.save = JSON.parse(JSON.stringify(game.progress));
          writeSave(game.save);
          buildTitleItems();
        } else game.audio.sfx('deny');
      }
      return true;
    }
    return false;
  }

  function toTitleFromPlay() {
    if (game.player && !game.player.dead && game.scene === 'play') game.progress.hp = game.player.hp;
    saveProgress();
    goTitle();
  }

  function updateTitle() {
    buildTitleItems();
    const n = game.titleItems.length;
    if (game.input.tap('up')) { game.titleCursor = (game.titleCursor + n - 1) % n; game.audio.sfx('ui'); }
    if (game.input.tap('down')) { game.titleCursor = (game.titleCursor + 1) % n; game.audio.sfx('ui'); }
    if (game.input.tap('confirm') || game.input.tap('light')) {
      const it = game.titleItems[game.titleCursor];
      game.audio.sfx('confirm');
      if (it.id === 'continue') { game.progress = { ...game.save }; loadGame(); }
      else if (it.id === 'new') {
        if (game.save && hasActiveRun(game.save)) {
          game.overlay = 'confirm';
          game.confirm = { action: 'new', title: 'ABANDON CURRENT RUN?', sub: 'RUN PROGRESS IS LOST · MOON AND MIRROR STAY', cursor: 0 };
          game.overlayCursor = 0;
          game.audio.sfx('warn');
        } else newGame();
      }
      else if (it.id === 'mirror') { game.overlay = 'mirror'; game.overlayReturn = 'title'; game.overlayCursor = 0; }
      else if (it.id === 'settings') { game.overlay = 'settings'; game.overlayReturn = 'title'; game.overlayCursor = 0; }
    }
  }

  function updateDialogue(dt) {
    const d = game.dialogue;
    if (!d) { game.scene = 'play'; return; }
    d.t += dt;
    const line = d.lines[d.i];
    const full = line.text.length;
    if (d.chars < full) d.chars = Math.min(full, d.chars + dt * 46);
    if (game.input.tap('pause')) { game.audio.sfx('ui'); finishDialogue(); return; }
    if (game.input.tap('confirm') || game.input.tap('light')) {
      if (d.chars < full) d.chars = full;
      else if (d.i + 1 < d.lines.length) { d.i++; d.chars = 0; d.t = 0; game.audio.sfx('ui'); }
      else finishDialogue();
    }
  }

  function updateDraft(dt) {
    const d = game.draft;
    if (!d) { game.scene = 'play'; return; }
    d.t += dt;
    const dn = Math.max(1, d.choices.length);
    if (game.input.tap('left') || game.input.tap('up')) { d.cursor = (d.cursor + dn - 1) % dn; game.draftCursor = d.cursor; game.audio.sfx('ui'); }
    if (game.input.tap('right') || game.input.tap('down')) { d.cursor = (d.cursor + 1) % dn; game.draftCursor = d.cursor; game.audio.sfx('ui'); }
    for (let i = 0; i < dn; i++) if (game.input.tap('skill' + (i + 1))) { pickDraft(i); return; }
    if (game.input.tap('confirm') || game.input.tap('light')) pickDraft(d.cursor);
  }

  function updateEnding(dt) {
    game.endingT += dt;
    if (game.endingT > 1.6 && (game.input.tap('confirm') || game.input.tap('light'))) {
      game.audio.sfx('confirm');
      // Dismissing the ending completes the run save: no Continue afterwards.
      if (game.progress.endingPending) {
        game.progress.endingPending = false; game.progress.endingPaid = false;
        game.save = JSON.parse(JSON.stringify(game.progress)); writeSave(game.save);
      }
      enterHub();
    }
  }

  function tick(step) {
    game.clock += step;
    game.frame++;
    game.input.setClock(game.clock);
    // Overlays work in play only; title settings overlay handled here too.
    if (game.overlay) {
      if (game.overlay === 'map') {
        if (game.input.tap('map') || game.input.tap('pause') || game.input.tap('confirm')) { game.overlay = null; game.audio.sfx('ui'); }
        return;
      }
      if (game.overlay === 'settings' && game.overlayReturn === 'title') {
        const items = ['shake', 'reduced', 'sound', 'back'];
        if (game.input.tap('up')) { game.overlayCursor = (game.overlayCursor + items.length - 1) % items.length; game.audio.sfx('ui'); }
        if (game.input.tap('down')) { game.overlayCursor = (game.overlayCursor + 1) % items.length; game.audio.sfx('ui'); }
        if (game.input.tap('pause')) { game.overlay = null; game.overlayCursor = 0; game.audio.sfx('ui'); }
        else if (game.input.tap('confirm') || game.input.tap('light')) {
          const k = items[game.overlayCursor];
          if (k === 'back') { game.overlay = null; game.overlayCursor = 0; game.audio.sfx('ui'); }
          else toggleSetting(k);
        }
        return;
      }
      updateOverlayInput();
      // decay transient screens while paused
      game.shake *= Math.exp(-6 * step);
      game.flash *= Math.exp(-5 * step);
      game.zoom = (game.zoom || 0) * Math.exp(-9 * step);
      return;
    }

    if (game.scene === 'title') { updateTitle(); return; }
    if (game.scene === 'hub') { updateHub(step); return; }
    if (game.scene === 'dialogue') { updateDialogue(step); return; }
    if (game.scene === 'draft') { updateDraft(step); return; }
    if (game.scene === 'shop') { updateShop(step); return; }
    if (game.scene === 'event') { updateEvent(step); return; }
    if (game.scene === 'ending') { updateEnding(step); return; }

    // scene === 'play'
    if (game.hitstop > 0) {
      game.hitstop = Math.max(0, game.hitstop - step);
      game.shake *= Math.exp(-9 * step);
      game.zoom = (game.zoom || 0) * Math.exp(-9 * step);
      if (game.zoom < 0.001) game.zoom = 0;
      return;
    }
    if (game.input.tap('map') && game.player && !game.player.dead) { game.overlay = 'map'; game.audio.sfx('ui'); return; }
    if (game.input.tap('pause') && game.player && !game.player.dead) { game.overlay = 'pause'; game.overlayCursor = 0; game.audio.sfx('ui'); return; }
    if (game.hitstop > 0) return;
    const slow = game.slowmo > 0;
    const dt = step * (slow ? 0.34 : 1);
    game.slowmo = Math.max(0, game.slowmo - step);
    game.time += dt;
    game.frame = game.frame || 0;
    game.stageTime += dt;
    if (game.stageIntro > 0) game.stageIntro = Math.max(0, game.stageIntro - step);
    // First-run tutorial is player-paced: each prompt advances on its action,
    // Enter (skip), or a 6 s safety timeout; enemies/waves wait until done.
    const tutorialLock = game.stageIndex === 0 && game.tutorialT > 0;
    if (game.tutorialT > 0 && game.stageIntro <= 0 && game.player && !game.player.dead) {
      game.tutorialT = Math.max(0, game.tutorialT - dt);
      const pl = game.player;
      const stp = game.tutorialStep || 0;
      const didAction = stp === 0 ? Boolean(pl.moving)
        : stp === 1 ? (pl.state === 'attack' && pl.atk && String(pl.atk.def.name).startsWith('light'))
        : stp === 2 ? (pl.state === 'attack' && pl.atk && (pl.atk.def.name === 'heavy' || pl.atk.def.name === 'cleave'))
        : stp === 3 ? (pl.state === 'parry' || pl.state === 'dash')
        : stp === 4 ? (pl.state === 'cast' || pl.state === 'flip' || Boolean(game.input.peek && (game.input.peek('cast') || game.input.peek('flip'))))
        : false;
      const skip = game.input.tap('confirm');
      if (game.tutorialT <= 0 || skip || didAction) {
        if (skip) game.input.consume('confirm');
        if (stp < 5) { game.tutorialStep = stp + 1; game.tutorialT = TUTORIAL_STEP_TIME; }
        else {
          game.tutorialT = 0; game.tutorialDone = true; game.progress.tutorialDone = true;
          game.stageIntro = 0; saveProgress();
        }
      }
    }

    game.shake *= Math.exp(-8 * step);
    if (game.shake < 0.2) game.shake = 0;
    game.flash *= Math.exp(-7 * step);
    game.zoom = (game.zoom || 0) * Math.exp(-10 * step);
    if (game.zoom < 0.001) game.zoom = 0;

    const p = game.player;
    if (!p) return;

    updateTimers(dt);
    if (!p.dead) updatePlayer(p, dt);
    else updatePlayer(p, dt);
    updateTelegraphs(dt);
    // Hades-style gates: stand inside a gate ring for 0.25 s to commit.
    if (game.clearPhase === 'gates' && game.gates.length && !p.dead) {
      let near = null;
      for (const g of game.gates) {
        const ex = (p.x - g.x) / g.r, ey = (p.y - g.y) / (g.r * GATE_RY);
        if (ex * ex + ey * ey <= 1) { near = g; break; }
      }
      if (near) {
        if (game.gateNear !== near) { game.gateNear = near; game.gateOpen = 0; }
        game.gateOpen += step;
        if (game.gateOpen >= GATE_DWELL || game.input.tap('confirm')) { commitGate(near); return; }
      } else { game.gateNear = null; game.gateOpen = 0; }
    }
    if (game.toast) { game.toast.t -= dt; if (game.toast.t <= 0) game.toast = null; }
    if (game.bossCall) { game.bossCall.t -= step; if (game.bossCall.t <= 0) game.bossCall = null; }
    if (game.breakT) { game.breakT -= step; if (game.breakT <= 0) game.breakT = 0; }
    // Low-health heartbeat cue.
    if (!p.dead && p.hp <= 2) {
      game.heartbeatT = (game.heartbeatT || 0) - dt;
      if (game.heartbeatT <= 0) { game.heartbeatT = 0.8; game.audio.sfx('heartbeat'); }
    } else game.heartbeatT = 0;

    // Waves: alternate spawn -> fight -> short breath -> spawn, then clear.
    if (game.kind === 'arena' && !game.awaitingClear && game.waves.length && game.stageIntro <= 0 && !tutorialLock) {
      const alive = waveAlive();
      if (!alive) {
        if (game.waveIndex >= game.waves.length) {
          if (game.waveDelay > 0) game.waveDelay -= dt;
          if (game.waveDelay <= 0) game.awaitingClear = true;
        } else {
          if (game.waveDelay > 0) game.waveDelay -= dt;
          if (game.waveDelay <= 0) {
            spawnWave(game.waveIndex);
            game.waveIndex++;
            game.waveDelay = 0.9;
          }
        }
      }
      if (game.awaitingClear && game.clearedT === 0 && !alive && !p.dead) {
        game.clearedT = 0.0001;
        settleClear(0);
      }
    }

    // The stage intro is a safe tableau: no enemy, boss, projectile or
    // hazard ticks until the banner clears.
    if (game.stageIntro <= 0 && !tutorialLock) {
      for (const e of game.enemies) updateEnemy(e, dt);
      if (game.boss) updateBoss(game.boss, dt);
      updateProjectiles(dt);
      updateZones(dt);
      updateRings(dt);
    }
    updateParticles(dt);
    updateFx(dt);
    updateTexts(dt);

    // Cleanup dead enemies (keep them for the death animation).
    for (let i = game.enemies.length - 1; i >= 0; i--) {
      const e = game.enemies[i];
      if (e.dead && e.deathT > 0.55) game.enemies.splice(i, 1);
    }

    // Boss death beat.
    if (game.boss && game.boss.dead) {
      if (game.awaitingClear && game.clearedT === 0) {
        game.clearedT = 0.0001;
        settleClear(1);
      }
      if (game.boss.deathT > 3) game.boss = null;
    } else if (game.boss && game.awaitingClear && game.clearedT === 0) {
      // already handled in damageBoss
      game.clearedT = 0.0001;
    }

    // Enemy/player body overlap: keep the keeper from standing inside enemies.
    separatePlayer(p);

    // Top-down follow camera: a soft look-ahead toward the keeper's position
    // and facing, clamped so the painted arena always fills the frame.
    if (!game.cam) game.cam = { x: 0, y: 0 };
    const cam = game.cam;
    const camBias = (p.state === 'attack' || p.state === 'cast' || p.state === 'dash') ? 1 : 0.35;
    // Static full-arena camera: the whole court stays readable; only impact kick/shake move it.
    const camTx = 0;
    const camTy = 0;
    const camA = damp(10, step);
    cam.x = lerp(cam.x, camTx, camA);
    cam.y = lerp(cam.y, camTy, camA);

    // Falling ambient in play handled by renderer.

    // Progress save occasionally while time passes? Save on fight start/clear is enough.
  }

  function separatePlayer(p) {
    if (!p || p.dead) return;
    if (p.state === 'dash' || p.state === 'flip') return;
    const all = [];
    for (const e of game.enemies) if (!e.dead && e.state !== 'rise') all.push(e);
    if (game.boss && !game.boss.dead) all.push(game.boss);
    for (const e of all) {
      const dx = p.x - e.x, dy = (p.y - e.y) * 1.3;
      const d = Math.hypot(dx, dy);
      const min = p.r + e.r - 2;
      if (d < min && d > 0.01) {
        const push = (min - d) * 0.55;
        const ux = dx / d, uy = dy / d;
        p.x += ux * push; p.y += uy * push / 1.3;
        clampFloor(p);
      }
    }
  }

  // Expose internals for tests / renderer.
  Object.assign(game, {
    tick, goTitle, newGame, loadGame, retryStage, retryRun, startStage, pickDraft, draftPick: pickDraft, enterHub, startRunFromHub, weaponById, HUB_STATIONS,
    startDialogue, finishDialogue,
    debug: {
      spawnEnemy, spawnBoss, startStage, castSkill, damageBoss, damageEnemy, killEnemy, dealHit, spawnProj, addZone, addTelegraph,
      SKILL_IDS, newProgress, skillLvl, hasSkill, maxHpOf, styleRankIdx, MIRROR_UPGRADES, damagePlayer, clampToStageFloor, inStageFloor,
      ATTACKS: { LIGHT, HEAVY, CLEAVE, DASH_ATK },
    },
  });

  // Boot directly on the title with any existing save already loaded, so a
  // real page reload shows Continue immediately.
  const bootSave = normalizeProgress(loadSave());
  game.save = bootSave;
  game.progress = bootSave ? { ...bootSave } : newProgress();
  buildTitleItems();
  game.bgId = 'title';
  return game;
}
