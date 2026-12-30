/**
 * game.js — Blood core bridge.
 *
 * All gameplay rules live in the Blood WASM core (src/*.blood -> game.wasm).
 * This file mirrors the core snapshot into the existing host state shape,
 * calls the core for input/actions and turns core events into view/ui/audio
 * effects. No scoring, physics, draft, slot or boss rules live here anymore.
 */

import { BOARD, PEG_COLORS, PEARL_CAP } from "./constants.js";
import { UPGRADES, byId } from "./upgrades.js";
import { ANOMALIES } from "./anomalies.js";
import { comboTier, slotPayText, SLOT_SYMBOLS } from "./rewards.js";
import {
  STAGES_PER_WORLD, WORLDS, headStartPicks, isWorldBoss, stageStep,
  stageDisplayName, stageTheme, worldForStage, worldByNumber,
} from "./worlds.js";
import { bankRun, runDust, buyPerk, PERKS, todayKey, unlockWorld, cycleWorld as cycleSavedWorld, dailyRuleFor, persist } from "./meta.js";
import { unlock } from "./unlocks.js";

const OUT_LEN = 6144;
const PEG_OFF = 160, PEG_STRIDE = 24, BALL_OFF = 4000, BALL_STRIDE = 8;
const EVENT_OFF = 4160, EVENT_STRIDE = 8, MAX_EVENTS = 128;
const MODE_NAMES = ["title", "aim", "drop", "clear", "draft", "over"];
const MODE_TITLE = 0, MODE_AIM = 1, MODE_DROP = 2, MODE_CLEAR = 3, MODE_DRAFT = 4, MODE_OVER = 5;

const EV_STAGE_START = 1, EV_HIT = 2, EV_KILL = 3, EV_JACKPOT = 4, EV_DRAIN = 5;
const EV_BOSS_PHASE = 6, EV_WAGER = 7, EV_UPDRAFT = 8, EV_MAB = 9, EV_STAGE_CLEAR = 10;
const EV_WORLD_UNLOCK = 11, EV_SLOT_READY = 12, EV_SLOT_PAID = 13, EV_GAME_OVER = 14;
const EV_BANNER = 15, EV_TOAST = 16, EV_AWARD = 17, EV_TUTORIAL = 18, EV_CHARGE = 19;
const EV_EXPLODE = 20, EV_BURST = 21, EV_DROP = 22, EV_REROLL = 23, EV_UPGRADE = 24, EV_SKIP = 25, EV_BOSS_BLINK = 26;

const BAN_COMBO = 1, BAN_WARDEN = 3, BAN_WIN = 5, BAN_VAULT_OVERFLOW = 6;
const TOAST_BANK_FULL = 1, TOAST_PRISM = 3, TOAST_HEART = 4, TOAST_LUCKY = 5;
const TOAST_JACKPOT_CLOSE = 6, TOAST_VAULT_MAX = 14;
const AWARD_COMBO_5 = 1, AWARD_COMBO_10 = 2, AWARD_WARDEN = 3, AWARD_JACKPOT = 4;
const AWARD_STAGE_10 = 5, AWARD_STAGE_20 = 6, AWARD_BOSS_3 = 7;
const AWARD_IDS = ["", "combo-5", "combo-10", "warden-broken", "first-jackpot", "stage-10", "stage-20", "boss-3"];

const PEG_TYPES = ["peg", "ward", "warden", "guard", "crystal", "bomb", "prism", "heart", "lucky"];
const BOSS_KINDS = [null, "eye", "maw", "angler", "shark", "vault", "collector"];
const BOSS_NAMES = { eye: "The House", maw: "The Dealer", angler: "The Pit Boss", shark: "The Shark", vault: "The Vault", collector: "The Collector" };
const BOSS_RULES = {
  eye: "Hardened wards · The House slides",
  maw: "Gate sealed · Re-deals guards when hurt",
  angler: "Payout -25% · Skims a pearl when hurt",
  shark: "Circles the table · Payout -10%",
  vault: "Shielded while guards live",
  collector: "Skims an updraft · Payout -15%",
};
const DAILY_CODES = { hot: 1, pockets: 2, triple: 3, dice: 4, fuse: 5 };
const CARD_IDS = UPGRADES.map((u) => u.id);
const CARD_INDEX = new Map(CARD_IDS.map((id, i) => [id, i]));
const ANOMALY_NAMES = ["", "crystal-bloom", "comet-rain", "ward-surge", "hollow-vault", "dense-vault", "twin-moons"];

export async function loadBloodEngine(url = "game.wasm") {
  const bytes = await fetch(url).then((r) => r.arrayBuffer());
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const exports = instance.exports;
  if (exports.__wasm_call_ctors) exports.__wasm_call_ctors();
  return { exports, memory: exports.memory };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;

function seedFromString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function anomalyFromCode(code) {
  const id = ANOMALY_NAMES[code];
  return id ? ANOMALIES.find((a) => a.id === id) ?? null : null;
}

function stageBossRule(kind) {
  return BOSS_RULES[kind] ?? "";
}

export function createGame({ view, ui, audio, save, onSave, engine }) {
  const core = engine.exports;
  const handle = core.game_new(1);
  if (!handle) throw new Error("Blood core failed to allocate game state");
  if (typeof core.blood_alloc !== "function") throw new Error("Blood core is missing blood_alloc");
  const outPtr = core.blood_alloc(OUT_LEN * 8, 8);
  if (!outPtr) throw new Error("Blood core failed to allocate snapshot buffer");

  let f64 = new Float64Array(core.memory.buffer, outPtr, OUT_LEN);
  const snapshot = () => {
    core.game_snapshot(handle, outPtr, OUT_LEN);
    if (f64.buffer !== core.memory.buffer) f64 = new Float64Array(core.memory.buffer, outPtr, OUT_LEN);
    return f64;
  };

  const state = {
    mode: "title",
    _coreMode: MODE_TITLE,
    world: 1,
    stageIndex: 1,
    stage: null,
    balls: [],
    comets: 5,
    score: 0,
    combo: 0,
    mult: 1,
    bestCombo: 1,
    jackpot: 0,
    nudges: 2,
    prism: 0,
    mods: {},
    owned: new Map(),
    hitCount: 0,
    aimX: 0,
    daily: false,
    dailyDate: null,
    dailyRule: null,
    draftLuck: 0,
    draftRerolled: false,
    draftHand: [],
    gateX: 0,
    gatePhase: 0,
    gateCatches: 0,
    dropPlan: null,
    timeScale: 1,
    hitStop: 0,
    dropScore: 0,
    jackpotAtDrop: 0,
    tierSeen: 0,
    recordBeat: false,
    slot: null,
    slotShown: false,
    slotPending: false,
    clearTimer: 0,
    secondWindUsed: false,
    dropWardBreak: false,
    houseRules: 0,
    bossesBroken: 0,
    tutorial: false,
    tutorialStep: 9,
    tutorialDrops: 0,
    wager: null,
    mabCharges: 0,
    mabMax: 1,
    dropHits: 0,
    dropWardHit: false,
    lastOver: null,
  };

  let overlay = null; // null | "pause" | "meta"
  let metaFrom = "title";
  let recordBeat = false;
  let viewTitleMode = false;
  let prevCoreMode = MODE_TITLE;
  let needStageRebuild = true;
  let lastStageIndex = -1;
  let hostPegs = [];
  let hostBalls = [];
  let pendingDraftRerender = false;
  let slotSpinning = false;
  const ownedCache = new Int32Array(CARD_IDS.length).fill(-1);
  let draftIds0 = -1, draftIds1 = -1, draftIds2 = -1, draftIdsN = -1;
  let wagerKey = "";
  let currentDaily = false;
  let currentDailyDate = null;
  let currentDailyRule = null;

  const boostLabels = ["", "I", "II", "III"];

  function award(id) {
    const achievement = unlock(save, id);
    if (!achievement) return;
    persist(save);
    ui.toast(`Souvenir · ${achievement.name}`, 2400);
    audio.upgrade();
  }

  function buildList() {
    const out = [];
    for (const [id, count] of state.owned) {
      const up = byId(id);
      out.push({
        id, icon: up?.icon ?? "?", name: up?.name ?? id, count,
        max: up?.max ?? 1, rarity: up?.rarity ?? "common", tag: up?.tag ?? "", desc: up?.desc ?? "",
      });
    }
    return out;
  }

  function bossChipFor(stage, warden) {
    if (!stage?.boss) return "";
    const phase = warden?.phase ?? 1;
    if (stage.bossKind === "eye") return phase >= 3 ? "BLINK STEP" : phase === 2 ? "WIDE SWEEP" : "HARDENED · SLIDES";
    if (stage.bossKind === "maw") return phase >= 2 ? "GATE SEALED · RE-DEALS" : "GATE SEALED";
    if (stage.bossKind === "angler") return `PAY ${(stage.payout ?? 1).toFixed(2)}X${phase >= 2 ? " · MAGNET" : ""}`;
    if (stage.bossKind === "shark") return phase >= 3 ? "BLINK CIRCLES · 0.60X" : phase === 2 ? "WIDE CIRCLES · 0.75X" : "CIRCLES · PAY 0.90X";
    if (stage.bossKind === "vault") return stage.pegs.some((p) => p.type === "guard" && p.alive) ? "SHIELDED · BREAK GUARDS" : "CORE EXPOSED";
    if (stage.bossKind === "collector") return phase >= 3 ? "SKIMS UPDRAFT · 0.55X" : phase === 2 ? "SKIMS UPDRAFT · 0.70X" : "UPDRAFT SKIM · 0.85X";
    return stage.bossRule ?? "";
  }

  function bossShortFor(stage, warden) {
    if (!stage?.boss) return "";
    const phase = warden?.phase ?? 1;
    if (stage.bossKind === "eye") return phase >= 3 ? "BLINK" : phase === 2 ? "SWEEP" : "SLIDE";
    if (stage.bossKind === "maw") return phase >= 2 ? "RE-DEALS" : "SEALED";
    if (stage.bossKind === "angler") return `PAY ${(stage.payout ?? 1).toFixed(2)}`;
    if (stage.bossKind === "shark") return phase >= 3 ? "BLINK" : phase === 2 ? "WIDE" : "CIRCLE";
    if (stage.bossKind === "vault") return stage.pegs.some((p) => p.type === "guard" && p.alive) ? "SHIELDED" : "EXPOSED";
    if (stage.bossKind === "collector") return `SKIM ${Math.round((stage.payout ?? 1) * 100)}%`;
    return "";
  }

  function wardsLeftHost() {
    let n = 0;
    for (const p of hostPegs) if (p.alive && (p.type === "ward" || p.type === "warden")) n += 1;
    return n;
  }

  function pushHUD() {
    const warden = state.stage?.pegs.find((p) => p.type === "warden" && p.alive);
    const playing = state.mode === "aim" || state.mode === "drop" || state.mode === "clear";
    const tier = comboTier(state.mult);
    const offer = state.wager ? `${state.wager.title} — ${state.wager.offer}` : "";
    ui.setHUD({
      score: state.score,
      stage: stageStep(state.stageIndex),
      stageName: state.stage?.name ?? "",
      world: state.stage?.world ?? worldForStage(state.stageIndex).id,
      wards: state.stage ? wardsLeftHost() : 0,
      boss: playing && warden ? warden.hp / warden.maxHp : 0,
      bossName: state.stage?.bossName ?? "",
      bossChip: bossChipFor(state.stage, warden),
      bossShort: bossShortFor(state.stage, warden),
      wagerState: state.wager ? (state.wager.done ? "done" : state.wager.accepted ? "accepted" : "offer") : "",
      wagerOffer: offer,
      wagerCan: state.mode === "aim",
      mab: state.mabCharges ?? 0,
      canMab: state.mode === "drop" && (state.mabCharges ?? 0) > 0,
      mult: state.mult,
      prism: state.prism > 0,
      fever: state.mult >= (state.mods.feverAt ?? 3),
      combo: state.combo,
      comboFill: (state.combo % 4) / 4,
      comets: state.comets,
      jackpot: state.jackpot,
      nudges: state.nudges,
      best: Math.max(save.bestScore, Math.round(state.score)),
      bestBeat: recordBeat,
      tier: tier?.name ?? "",
      canNudge: state.mode === "drop" && state.nudges > 0,
      dropCount: state.mode === "aim" || state.mode === "drop" ? state.dropPlan?.count ?? 1 : 1,
      anomaly: state.stage?.anomaly?.chip ?? "",
      build: buildList(),
      buildKey: [...state.owned.entries()].map(([id, n]) => `${id}${n}`).join(","),
    });
  }

  function hostPegFromSnapshot(h, i) {
    const o = PEG_OFF + i * PEG_STRIDE;
    return {
      id: i,
      x: h[o], y: h[o + 1], r: h[o + 2],
      type: PEG_TYPES[h[o + 3] | 0] ?? "peg",
      hp: h[o + 4], maxHp: h[o + 5],
      alive: Boolean(h[o + 6]),
      cool: h[o + 7],
      orbit: Boolean(h[o + 8]),
      orbitRx: h[o + 9], orbitRy: h[o + 10], orbitAngle: h[o + 11],
      variant: BOSS_KINDS[h[o + 12] | 0] ?? undefined,
      phase: h[o + 13],
      shielded: Boolean(h[o + 14]),
      magnet: h[o + 15],
      sweepAxis: (h[o + 16] | 0) === 0 ? "x" : (h[o + 16] | 0) === 1 ? "y" : null, sweepAmp: h[o + 17], sweepMax: h[o + 18], sweepMode: (h[o + 19] | 0) === 1 ? "blink" : "sweep",
      baseX: h[o + 20], baseY: h[o + 21],
      glow: 0, popT: 0, appear: 1,
    };
  }

  function syncHostPe(g, o, h, o2) { void g; void o; void h; void o2; }

  function parseSnapshot(h, full) {
    const coreMode = h[0] | 0;
    state._coreMode = coreMode;
    state.mode = overlay ?? MODE_NAMES[coreMode] ?? "title";
    state.score = h[1];
    state.combo = h[2] | 0;
    state.mult = h[3];
    state.bestCombo = h[4];
    state.jackpot = h[5];
    state.comets = h[6] | 0;
    state.nudges = h[7] | 0;
    state.prism = h[8];
    state.aimX = h[9];
    state.stageIndex = h[10] | 0;
    const world = h[11] | 0, step = h[12] | 0;
    const boss = Boolean(h[13]);
    const bossKind = BOSS_KINDS[h[14] | 0] ?? null;
    const payout = h[15];
    const sealGate = Boolean(h[16]);
    const anomaly = anomalyFromCode(h[17] | 0);
    state.gateX = h[18]; state.gateCatches = h[19] | 0; state.gatePhase = h[20];
    const planCount = h[21] | 0;
    if (planCount > 0) {
      if (!state.dropPlan || state.dropPlan.count !== planCount) {
        state.dropPlan = { count: planCount, lanes: Array.from({ length: planCount }, () => ({ dx: 0, vx: 0, vy: 0 })) };
      }
      const lanes = state.dropPlan.lanes;
      for (let i = 0; i < planCount; i += 1) {
        const lane = lanes[i];
        lane.dx = h[22 + i * 3]; lane.vx = h[23 + i * 3]; lane.vy = h[24 + i * 3];
      }
    } else state.dropPlan = null;
    state.dropHits = h[31] | 0;
    state.dropWardHit = Boolean(h[32]);
    state.dropScore = h[33];
    state.jackpotAtDrop = h[34];
    state.tierSeen = h[35] | 0;
    state.hitCount = h[36] | 0;
    state.clearTimer = h[37];
    state.slotShown = Boolean(h[38]);
    state.slotPending = Boolean(h[39]);
    const slotMatch = h[43];
    const slotCount = h[44] | 0;
    if (slotMatch >= 0 || slotCount > 0 || h[40] !== 0 || h[41] !== 0 || h[42] !== 0) {
      const reels = [h[40] | 0, h[41] | 0, h[42] | 0].map((id) => SLOT_SYMBOLS[id]);
      state.slot = { reels, match: slotMatch >= 0 ? SLOT_SYMBOLS[slotMatch | 0] : null, count: slotCount };
    } else state.slot = null;
    const draftCount = h[45] | 0;
    const d0 = h[46] | 0, d1 = h[47] | 0, d2 = h[48] | 0;
    if (draftCount !== draftIdsN || d0 !== draftIds0 || d1 !== draftIds1 || d2 !== draftIds2) {
      draftIdsN = draftCount; draftIds0 = d0; draftIds1 = d1; draftIds2 = d2;
      state.draftHand = [];
      for (let i = 0; i < draftCount; i += 1) state.draftHand.push(CARD_IDS[h[46 + i] | 0] ?? "");
    }
    state.draftRerolled = Boolean(h[49]);
    state.draftLuck = h[50] | 0;
    state.secondWindUsed = Boolean(h[51]);
    state.dropWardBreak = Boolean(h[52]);
    state.houseRules = h[53] | 0;
    state.bossesBroken = h[54] | 0;
    const wid = h[55] | 0;
    if (wid) {
      if (full || !state.wager || (state.wager.id === "ward") !== (wid === 1)) {
        const win = h[58], loss = h[59];
        const key = `${wid}|${win}|${loss}`;
        if (key !== wagerKey || !state.wager) {
          wagerKey = key;
          state.wager = wid === 1
            ? { id: "ward", title: "Hit a ward", offer: "+1 pearl / -1 pearl", accepted: false, done: false, win: 0, loss: 0 }
            : { id: "rich", title: "Hit 6 pegs", offer: `+${Math.round(win).toLocaleString("en-US")} / -${Math.round(loss).toLocaleString("en-US")} score`, accepted: false, done: false, win, loss };
        }
      }
      state.wager.accepted = Boolean(h[56]); state.wager.done = Boolean(h[57]);
    } else { wagerKey = ""; state.wager = null; }
    state.mabCharges = h[60] | 0;
    state.mabMax = h[61] | 0;
    state.tutorial = Boolean(h[62]);
    state.tutorialStep = h[63] | 0;
    state.tutorialDrops = h[64] | 0;
    state.daily = Boolean(h[65]);
    state.dailyDate = currentDailyDate;
    state.dailyRule = currentDailyRule;

    if (full) {
      state.mods = state.mods ?? {};
      const m = state.mods;
      m.extraComets = h[80] | 0; m.nudgeMax = h[81] | 0; m.scoreMult = h[82]; m.multiball = h[83];
      m.bounce = h[84]; m.radius = h[85]; m.comboKeep = h[86]; m.magnet = h[87] | 0; m.pull = h[88];
      m.chain = h[89] | 0; m.wardDamage = h[90] | 0; m.crit = h[91]; m.slowDrain = Boolean(h[92]);
      m.prismTime = h[93]; m.jackpotGain = h[94]; m.gateBonus = h[95] | 0; m.feverAt = h[96];
      m.echo = h[97]; m.luck = h[98] | 0; m.cometHeal = h[99] | 0; m.bombDrop = h[100];
      m.secondWind = Boolean(h[101]); m.slotBoost = h[102] | 0; m.pairBoost = h[103] | 0;
      m.blast = h[104] | 0; m.wardChain = h[105] | 0; m.tripleShot = Boolean(h[106]);
      let ownedChanged = false;
      for (let i = 0; i < CARD_IDS.length; i += 1) {
        const n = h[112 + i] | 0;
        if (ownedCache[i] !== n) { ownedCache[i] = n; ownedChanged = true; }
      }
      if (ownedChanged) {
        state.owned.clear();
        for (let i = 0; i < CARD_IDS.length; i += 1) {
          const n = ownedCache[i];
          if (n > 0) state.owned.set(CARD_IDS[i], n);
        }
      }
    }

    const pcount = Math.min(160, h[70] | 0);
    const rebuilt = needStageRebuild || lastStageIndex !== state.stageIndex || hostPegs.length !== pcount;
    if (rebuilt) {
      hostPegs = new Array(pcount);
      for (let i = 0; i < pcount; i += 1) hostPegs[i] = hostPegFromSnapshot(h, i);
      state.stage = {
        index: state.stageIndex, world, step, boss, bossKind, bossName: BOSS_NAMES[bossKind] ?? "",
        bossRule: stageBossRule(bossKind), payout, sealGate, anomaly, theme: stageTheme(state.stageIndex),
        name: stageDisplayName(state.stageIndex), pegs: hostPegs,
      };
      view.setStage(hostPegs, state.stage.theme);
      lastStageIndex = state.stageIndex;
      needStageRebuild = false;
    } else {
      if (full) {
        state.stage.world = world; state.stage.step = step; state.stage.boss = boss; state.stage.bossKind = bossKind;
        state.stage.bossName = BOSS_NAMES[bossKind] ?? ""; state.stage.bossRule = stageBossRule(bossKind);
        state.stage.payout = payout; state.stage.sealGate = sealGate; state.stage.anomaly = anomaly;
      }
      if (full || boss) {
        for (let i = 0; i < pcount; i += 1) {
          const o = PEG_OFF + i * PEG_STRIDE;
          const peg = hostPegs[i];
          peg.x = h[o]; peg.y = h[o + 1]; peg.hp = h[o + 4]; peg.maxHp = h[o + 5];
          peg.alive = Boolean(h[o + 6]); peg.cool = h[o + 7]; peg.orbitAngle = h[o + 11];
          peg.phase = h[o + 13]; peg.shielded = Boolean(h[o + 14]); peg.magnet = h[o + 15];
          peg.sweepAmp = h[o + 17]; peg.sweepMode = (h[o + 19] | 0) === 1 ? "blink" : "sweep";
        }
      }
    }
    state.stage.pegs = hostPegs;

    const bcount = Math.min(16, h[71] | 0);
    while (hostBalls.length > bcount) hostBalls.pop();
    for (let i = 0; i < bcount; i += 1) {
      const o = BALL_OFF + i * BALL_STRIDE;
      if (!hostBalls[i]) hostBalls[i] = { x: 0, y: 0, vx: 0, vy: 0, r: 0, alive: false, age: 0, stuck: 0, nearDrain: false };
      const b = hostBalls[i];
      b.x = h[o]; b.y = h[o + 1]; b.vx = h[o + 2]; b.vy = h[o + 3]; b.r = h[o + 4];
      b.alive = Boolean(h[o + 5]); b.age = h[o + 6]; b.nearDrain = Boolean(h[o + 7]);
    }
    state.balls = hostBalls;
  }

  function tutorialText(step) {
    const touch = typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);
    if (step === 0) return touch ? "1/3 · Drag to aim at a red ward" : "1/3 · Aim at a red ward (drag or A/D)";
    if (step === 1) return touch ? "2/3 · Tap the board to drop the pearl" : "2/3 · Drop the pearl (Space, click or release)";
    return touch ? "3/3 · Updraft lifts a falling pearl · Mab bats it back" : "3/3 · N lifts a falling pearl · B lets Mab bat it back";
  }

  function presentDraft() {
    const cards = state.draftHand.map((id) => byId(id)).filter(Boolean);
    const owned = state.owned;
    const reroll = {
      canReroll: !state.draftRerolled && state.comets > 0,
      used: state.draftRerolled,
      cost: 1,
      onReroll: () => {
        core.game_reroll_draft(handle);
        syncFromCore();
      },
      onSkip: () => {
        core.game_skip_draft(handle);
        syncFromCore();
      },
    };
    ui.showDraft(cards, owned, (card) => pickUpgrade(card), reroll);
  }

  function bossPhaseText(kind, phase, amount) {
    const name = BOSS_NAMES[kind] ?? "Boss";
    let sub = "";
    let toast = "";
    if (kind === "eye") {
      if (phase === 2) { sub = "Wide sweep"; toast = "The House widens its sweep"; }
      else { sub = "Blink step"; toast = "The House blinks across the table"; }
    } else if (kind === "maw") {
      const n = Math.round(amount);
      sub = `Re-deals ${n} guard${n === 1 ? "" : "s"}`;
      toast = `The Dealer re-deals ${n} guard${n === 1 ? "" : "s"}`;
    } else if (kind === "angler") {
      const skim = amount >= 0.5;
      sub = phase === 2 ? (skim ? "Skims a pearl · Magnet" : "Magnet · House edge") : (skim ? "Skims a pearl · Strong magnet" : "Strong magnet");
      toast = phase === 2 ? "The Pit Boss magnetizes the wheel" : "The Pit Boss turns up the magnet";
    } else if (kind === "shark") {
      if (phase === 2) { sub = `Wider circles · +${Math.round(amount)} guard`; toast = "The Shark calls a fin"; }
      else { sub = `Blink circles · +${Math.round(amount)} guards`; toast = "The Shark blinks and calls guards"; }
    } else if (kind === "vault") {
      const n = Math.round(amount);
      sub = `Re-plates ${n} guard${n === 1 ? "" : "s"}`;
      toast = `The Vault re-plates ${n} shield${n === 1 ? "" : "s"}`;
    } else if (kind === "collector") {
      const skim = amount >= 100;
      const n = Math.round(skim ? amount - 100 : amount);
      sub = phase === 3 ? `Skims updraft · +${n} guard` : "Skims an updraft";
      toast = "The Collector skims an updraft";
    }
    return { title: `${name} · phase ${phase}`, sub, toast };
  }

  function handleEvent(code, a, b, c, d, e, ff, g) {
    if (code === EV_STAGE_START) {
      if (a > 0) {
        ui.closeScreens();
        const anomaly = state.stage?.anomaly ?? null;
        const world = worldForStage(state.stageIndex);
        const kicker = state.stage?.boss
          ? `World ${world.id} · Boss${state.stage.bossName ? ` · ${state.stage.bossName}` : ""}`
          : `World ${world.id} · Table ${state.stage?.step ?? stageStep(state.stageIndex)}/${STAGES_PER_WORLD}`;
        ui.banner(kicker, anomaly ? `${state.stage.name} · ${anomaly.name}` : state.stage?.name ?? "");
        const hints = [anomaly?.hint, state.stage?.bossRule].filter(Boolean);
        if (state.wager) hints.push(`Pip: ${state.wager.title} · ${state.wager.offer}`);
        if (hints.length) ui.toast(hints.join(" · "), 3600);
        if (state.stage?.boss) { view.flash(0.12); view.shake(0.22); }
      } else {
        if (state.dropPlan) view.setDropPlan(state.dropPlan.lanes);
        view.setAiming(true);
        view.setAim(state.aimX);
      }
      return;
    }
    if (code === EV_DROP) { audio.drop(); view.shake(0.03); return; }
    if (code === EV_HIT) {
      const pegIdx = a | 0;
      const peg = hostPegs[pegIdx];
      if (peg) peg.glow = 1;
      const kind = PEG_TYPES[b === undefined ? 0 : (e | 0)] ?? "peg";
      const crit = Boolean(ff);
      const shielded = Boolean(g);
      const gain = d;
      const spot = view.project(b, c);
      const cls = crit ? "crit" : (kind === "ward" || kind === "warden") ? "ward" : kind === "crystal" ? "crystal" : "";
      if (save.settings?.allPopups || crit || kind !== "peg" || state.hitCount % 2 === 0) {
        ui.popup(`${crit ? "CRIT " : ""}+${Math.round(gain)}`, spot.x, spot.y, cls);
      }
      if (shielded) ui.popup("SHIELDED", spot.x, spot.y - 15, "ward");
      audio.peg(Math.min(1, state.combo / 32), 0.5);
      const fury = Math.min(1, state.mult / 8);
      const tint = PEG_COLORS[kind] ?? PEG_COLORS.peg;
      view.burst(b, c, tint, { count: Math.round((crit ? 10 : 4) * (1 + fury)), speed: crit ? 6 : 3.2, size: 0.1, life: 0.45 });
      view.burst(b, c, 0xffe066, { count: Math.round((crit ? 6 : 3) * (1 + fury)), speed: 2.8, size: 0.075, life: 0.5, gravity: -7 });
      view.ring(b, c, tint, { size: 0.45 + fury * 0.4, life: crit ? 0.4 : 0.3 });
      if (crit) view.shake(0.08);
      if (kind === "lucky") audio.coin();
      return;
    }
    if (code === EV_KILL) {
      const kind = PEG_TYPES[d | 0] ?? "peg";
      const color = PEG_COLORS[kind] ?? PEG_COLORS.peg;
      const big = kind !== "peg" && kind !== "guard";
      view.burst(b, c, color, { count: big ? 26 : 12, speed: big ? 8 : 5, size: big ? 0.17 : 0.12, life: 0.8, gravity: -3 });
      audio.pop(kind === "warden" ? "ward" : kind);
      if (kind === "guard") {
        const eye = hostPegs.find((p) => p.type === "warden" && p.alive);
        if (eye) { view.burst(eye.x, eye.y, PEG_COLORS.warden, { count: 16, speed: 6, size: 0.16, life: 0.7 }); view.shake(0.12); }
      } else if (kind === "ward") {
        try { navigator.vibrate?.(18); } catch { /* unsupported */ }
        audio.wardBreak(); view.flash(0.07); view.shake(0.1); view.punch(0.018);
        view.ring(b, c, PEG_COLORS.ward, { size: 1.1, life: 0.5 });
      } else if (kind === "warden") {
        try { navigator.vibrate?.(35); } catch { /* unsupported */ }
        audio.wardBreak(); view.flash(0.35, 2.5); view.shake(0.45); view.punch(0.035);
        view.ring(b, c, PEG_COLORS.warden, { size: 2.2, life: 0.7 });
      }
      return;
    }
    if (code === EV_JACKPOT) {
      const gain = a;
      try { navigator.vibrate?.([20, 30, 40]); } catch { /* unsupported */ }
      audio.jackpot();
      view.flash(0.55, 2); view.shake(0.45); view.punch(0.06); view.coinShower(140);
      ui.jackpot(gain);
      ui.banner("Jackpot", `+${Math.round(gain).toLocaleString("en-US")} ★`);
      for (let i = 0; i < 14; i += 1) {
        view.burst((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 11, i % 2 ? PEG_COLORS.crystal : 0xffcf4a, { count: 20, speed: 8, size: 0.16, life: 1.1 });
      }
      return;
    }
    if (code === EV_DRAIN) {
      const flags = c | 0;
      if (flags & 1) {
        const spot = view.project(a, BOARD.minY + 0.2);
        ui.popup("+1 pearl", spot.x, spot.y, "crystal");
        ui.toast("Gate: pearl recovered", 1400);
        view.ring(a, BOARD.minY + 0.1, PEG_COLORS.crystal, { size: 1.6, life: 0.6 });
        view.flash(0.08);
        audio.pop("crystal");
        audio.upgrade();
        return;
      }
      if (flags & 16) {
        const spot = view.project(a, BOARD.minY + 0.2);
        if (flags & 2) ui.popup("gate spent", spot.x, spot.y, "");
        else if (flags & 4) ui.popup("so close", spot.x, spot.y, "");
        view.ring(a, BOARD.minY + 0.1, state.mode === "drop" ? 0x7d8ce8 : 0x4a4f70, { size: 0.8, life: 0.4 });
        if (flags & 8) {
          ui.toast("Second Wind · pearl refunded", 1800);
          ui.popup("SECOND WIND", spot.x, spot.y, "crystal");
          view.flash(0.1);
          view.ring(a, BOARD.minY + 0.1, PEG_COLORS.crystal, { size: 1.3, life: 0.5 });
          audio.coin();
        }
      }
      audio.drain();
      return;
    }
    if (code === EV_BOSS_PHASE) {
      const kind = BOSS_KINDS[a | 0] ?? "eye";
      const phase = b | 0;
      const amount = c;
      const bx = d, by = e;
      const eye = hostPegs.find((p) => p.type === "warden" && p.alive);
      const ex = eye?.x ?? bx, ey = eye?.y ?? by;
      view.flash(0.22, 2); view.shake(0.3); view.punch(0.03);
      view.ring(ex, ey, PEG_COLORS.warden, { size: 2.4, life: 0.8 });
      view.burst(ex, ey, PEG_COLORS.warden, { count: 24, speed: 7, size: 0.17, life: 0.8, gravity: -2 });
      audio.winTier(2);
      const txt = bossPhaseText(kind, phase, amount);
      ui.banner(txt.title, txt.sub);
      if (txt.toast) ui.toast(txt.toast, 2300);
      if (kind === "angler" && amount >= 0.5) {
        const spot = view.project(ex, ey);
        ui.popup("-1 pearl", spot.x, spot.y - 22, "ward");
      }
      if (kind === "collector" && amount >= 100) {
        const spot = view.project(ex, ey);
        ui.popup("-1 updraft", spot.x, spot.y - 22, "ward");
      }
      return;
    }
    if (code === EV_BOSS_BLINK) {
      view.flash(0.12); view.shake(0.16);
      view.ring(a, b, PEG_COLORS.warden, { size: 1.6, life: 0.5 });
      view.burst(a, b, PEG_COLORS.warden, { count: 12, speed: 6, size: 0.14, life: 0.5 });
      audio.reel();
      return;
    }
    if (code === EV_WAGER) {
      const act = a | 0;
      const title = state.wager?.title ?? "wager";
      if (act === 1) { audio.reel(); ui.toast(`Pip's call on · ${title}`, 1500); }
      else if (act === 2) { audio.reel(); ui.toast("Pip's call off", 1500); }
      else if (act === 3) { ui.toast("Pip pays · +1 pearl", 1900); view.flash(0.1); view.coinShower(12); audio.coin(); }
      else if (act === 4) { ui.toast(`Pip pays · +${Math.round(b).toLocaleString("en-US")}`, 1900); view.flash(0.1); view.coinShower(12); audio.coin(); }
      else if (act === 5) ui.toast("Pip collects · -1 pearl", 1900);
      else if (act === 6) ui.toast("Pip lets it slide", 1500);
      else if (act === 7) ui.toast(`Pip collects · -${Math.round(b).toLocaleString("en-US")}`, 1900);
      return;
    }
    if (code === EV_UPDRAFT) {
      view.burst(a, b, 0x8ff5ff, { count: 18, speed: 4.4, size: 0.11, life: 0.6, gravity: -8 });
      view.ring(a, b, 0x8ff5ff, { size: 1.1, life: 0.45 });
      const spot = view.project(a, b);
      ui.popup("UPDRAFT", spot.x, spot.y, "crystal");
      view.shake(0.14);
      audio.nudge();
      return;
    }
    if (code === EV_MAB) {
      if (a >= 0.5) {
        const spot = view.project(b, c);
        ui.popup("MAB!", spot.x, spot.y - 12, "crystal");
        view.ring(b, c, 0x6fe7ff, { size: 1.2, life: 0.5 });
        view.burst(b, c, 0x6fe7ff, { count: 14, speed: 5, size: 0.11, life: 0.5 });
        view.shake(0.12);
        audio.nudge();
      } else ui.toast("Mab waits until the pearl drops lower", 1400);
      return;
    }
    if (code === EV_STAGE_CLEAR) {
      audio.stageClear(); audio.setIntensity(0.1);
      view.flash(0.22); view.shake(0.22);
      ui.banner("Stage clear", `+${Math.round(a)}`);
      return;
    }
    if (code === EV_WORLD_UNLOCK) {
      const cleared = a | 0;
      const unlocked = unlockWorld(save, cleared);
      if (unlocked) {
        persist(save);
        ui.toast(`Area unlocked · World ${unlocked.id} ${unlocked.name}`, 3000);
        view.coinShower(30);
        audio.winTier(3);
      }
      if (cleared === WORLDS.length) {
        const next = Math.min(3, Math.max(1, (save.houseUnlocked ?? 0) + 1));
        if (next > (save.houseUnlocked ?? 0)) {
          save.houseUnlocked = next;
          persist(save);
          ui.toast(`House Rules ${boostLabels[next]} unlocked in Chip Cage`, 3200);
        }
      }
      return;
    }
    if (code === EV_SLOT_READY) {
      if (slotSpinning) return;
      const slot = state.slot;
      if (!slot) return;
      slotSpinning = true;
      const pay = slotPayText(slot, state.stageIndex, state.mods.slotBoost || 3, 1 + (state.mods.pairBoost || 0));
      ui.spinSlot(slot, pay, () => {
        queueMicrotask(() => {
          core.game_slot_paid(handle);
          syncFromCore();
        });
      }, () => {
        queueMicrotask(() => {
          slotSpinning = false;
          core.game_slot_done(handle);
          syncFromCore();
        });
      });
      return;
    }
    if (code === EV_SLOT_PAID) {
      if (a < 0) {
        ui.toast(`No line · +${Math.round(d)}`, 1600);
        return;
      }
      const triple = (b | 0) === 3;
      const seven = (a | 0) === 6;
      view.coinShower(triple ? 64 : 28);
      view.shake(triple ? 0.26 : 0.12);
      view.flash(triple ? 0.3 : 0.12, triple ? 2.4 : 3);
      view.punch(triple ? 0.035 : 0.012);
      view.burst(0, 2, seven ? 0xffcf4a : 0xffe066, {
        count: triple ? 34 : 16, speed: triple ? 11 : 6, size: triple ? 0.18 : 0.12, life: 0.9, gravity: -3,
      });
      audio.slotWin(b | 0);
      return;
    }
    if (code === EV_GAME_OVER) {
      const score = a, stageIndex = b | 0, comboVal = c, houseRules = d | 0;
      const baseDust = runDust({ score, stage: stageIndex });
      const chipMult = (1 + 0.08 * (save.perks.broker ?? 0)) * (1 + 0.25 * houseRules);
      const dust = Math.min(60, Math.round(baseDust * chipMult));
      const result = bankRun(save, {
        score, stage: stageIndex, bestCombo: comboVal, dust,
        daily: state.daily, dailyDate: currentDailyDate,
      });
      persist(save);
      const summary = {
        score, stage: stageIndex, combo: comboVal, dust: result.dust, record: result.record,
        daily: state.daily, dailyDate: currentDailyDate, dailyRule: currentDailyRule?.name ?? "",
      };
      state.lastOver = summary;
      if (score >= 10000) award("run-10k");
      if (score >= 50000) award("run-50k");
      if (state.daily) award("daily-drop");
      if (state.daily && (save.daily.streak ?? 0) >= 3) award("streak-3");
      if ((save.stardust ?? 0) >= 100) award("chips-100");
      ui.setPlayChrome(false);
      ui.showGameOver(summary);
      audio.gameOver();
      audio.stopMusic();
      return;
    }
    if (code === EV_BANNER) {
      const kind = a | 0;
      if (kind === BAN_COMBO) {
        const mult = b, tierAt = c | 0;
        const tierName = comboTier(mult)?.name ?? "";
        ui.banner(`×${Number(mult.toFixed(1))} combo`, tierName);
        view.punch(0.02 + tierAt * 0.002);
        view.flash(0.1, 2);
        audio.winTier(Math.min(3, Math.max(1, Math.floor(tierAt / 4))));
      } else if (kind === BAN_WARDEN) {
        const name = BOSS_NAMES[state.stage?.bossKind] ?? "Boss";
        ui.banner(`${name} broken`, "★");
      } else if (kind === BAN_WIN) {
        const level = b | 0, gained = c;
        const name = level >= 3 ? "Colossal win" : level === 2 ? "Mega win" : "Big win";
        ui.banner(name, `+${Math.round(gained).toLocaleString("en-US")}`);
        view.flash(0.18); view.shake(0.25); view.punch(0.03);
        view.coinShower(gained >= 40000 ? 40 : 22);
        audio.winTier(level); audio.coin();
      } else if (kind === BAN_VAULT_OVERFLOW) {
        ui.banner("Vault overflow", `+${Math.round(b)} · +${Math.round(c)} pearls`);
      }
      return;
    }
    if (code === EV_TOAST) {
      const kind = a | 0;
      if (kind === TOAST_BANK_FULL) ui.toast(`Pearl bank full · +${Math.round(b).toLocaleString("en-US")} score`, 1600);
      else if (kind === TOAST_PRISM) { ui.toast("Prism light: score doubled", 1800); view.flash(0.12); }
      else if (kind === TOAST_HEART) ui.toast("+1 pearl", 1600);
      else if (kind === TOAST_LUCKY) { ui.toast("Lucky seven: jackpot +10%", 1800); audio.coin(); }
      else if (kind === TOAST_JACKPOT_CLOSE) { ui.toast(`Jackpot ${Math.round(b)}% · so close`, 1600); view.flash(0.08, 2.2); audio.reel(); }
      else if (kind === TOAST_VAULT_MAX) ui.toast("Every power-up maxed: the bank pays out", 2400);
      return;
    }
    if (code === EV_AWARD) {
      const id = AWARD_IDS[a | 0];
      if (id) award(id);
      return;
    }
    if (code === EV_TUTORIAL) {
      const step = a | 0;
      if (step >= 9) {
        save.tutorialDone = true;
        persist(save);
        ui.setTutorial("");
        ui.toast("Tutorial done · good luck", 1800);
      } else {
        ui.setTutorial(tutorialText(step));
      }
      return;
    }
    if (code === EV_CHARGE) {
      const spot = view.project(b, c);
      ui.popup(`★ +${Math.round(a)}%`, spot.x, spot.y - 16, "jp");
      return;
    }
    if (code === EV_EXPLODE) {
      view.shake(0.3); view.flash(0.14);
      view.burst(a, b, PEG_COLORS.bomb, { count: 44, speed: 11, size: 0.2, life: 0.9, gravity: -2 });
      return;
    }
    if (code === EV_BURST) {
      const colId = c | 0;
      const col = colId === 1 ? PEG_COLORS.crystal : colId === 2 ? 0xffe066 : colId === 3 ? 0x9f7bff : 0xffcf4a;
      const count = Math.max(1, d | 0);
      view.burst(a, b, col, { count, speed: colId === 1 ? 7 : 5, size: 0.12, life: 0.5 });
      return;
    }
    if (code === EV_REROLL) {
      audio.reel(); view.shake(0.06);
      pendingDraftRerender = true;
      return;
    }
    if (code === EV_UPGRADE) {
      const card = byId(CARD_IDS[a | 0]);
      ui.toast(`${card?.name ?? "Power-up"} acquired`, 1800);
      audio.upgrade();
      return;
    }
    if (code === EV_SKIP) {
      audio.coin();
      ui.toast("Skipped · +1 pearl", 1600);
    }
  }

  function syncFromCore(forceFull = false) {
    const h = snapshot();
    const evCount = Math.min(MAX_EVENTS, h[69] | 0);
    if (evCount > 0) {
      for (let i = 0; i < evCount; i += 1) {
        const o = EVENT_OFF + i * EVENT_STRIDE;
        if ((h[o] | 0) === EV_STAGE_START && h[o + 1] > 0) { needStageRebuild = true; break; }
      }
    }
    const changedStage = lastStageIndex !== (h[10] | 0) || hostPegs.length !== Math.min(160, h[70] | 0);
    const full = forceFull || evCount > 0 || needStageRebuild || changedStage;
    parseSnapshot(h, full);
    if (evCount > 0) {
      for (let i = 0; i < evCount; i += 1) {
        const o = EVENT_OFF + i * EVENT_STRIDE;
        handleEvent(h[o] | 0, h[o + 1], h[o + 2], h[o + 3], h[o + 4], h[o + 5], h[o + 6], h[o + 7]);
      }
      core.game_clear_events(handle);
    }

    const coreMode = state._coreMode;
    if (!overlay) {
      if (coreMode === MODE_AIM) {
        if (state.dropPlan) view.setDropPlan(state.dropPlan.lanes);
        view.setAim(state.aimX);
        view.setAiming(true);
      } else if (coreMode === MODE_DROP) {
        view.setAiming(false);
      }
      if (coreMode === MODE_AIM || coreMode === MODE_DROP) {
        view.setGate(state.gateX, state.gateCatches > 0);
        view.setFever(state.mult >= 3);
      }
    }
    if (coreMode === MODE_DRAFT && (prevCoreMode !== MODE_DRAFT || pendingDraftRerender)) {
      pendingDraftRerender = false;
      presentDraft();
    }
    if (coreMode !== MODE_DRAFT) pendingDraftRerender = false;
    prevCoreMode = coreMode;

    if (!overlay && (coreMode === MODE_AIM || coreMode === MODE_DROP || coreMode === MODE_CLEAR)) pushHUD();
  }

  // ------------------------------------------------------------ actions

  function resetRun({ daily = false, world, seed = null, date = null } = {}) {
    overlay = null;
    recordBeat = false;
    state.recordBeat = false;
    view.setTitleMode(false);
    viewTitleMode = false;
    const unlocked = Math.max(1, Math.min(WORLDS.length, save.worldUnlocked ?? 1));
    const startWorld = daily ? 1 : Math.max(1, Math.min(unlocked, Math.round(world ?? save.world ?? 1) || 1));
    currentDaily = daily;
    currentDailyDate = daily ? date ?? todayKey() : null;
    currentDailyRule = daily ? dailyRuleFor(currentDailyDate) : null;
    const runSeed = seed != null ? seed : daily ? seedFromString(`cometfall:${currentDailyDate}`) : ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    const houseRules = daily ? 0 : Math.max(0, Math.min(3, save.houseRules ?? 0));
    const tutorialActive = !save.tutorialDone && save.runs === 0 && startWorld === 1 && !daily;
    const p = save.perks ?? {};
    ui.setPlayChrome(true);
    ui.closeScreens();
    audio.startMusic();
    audio.setIntensity(0.15);
    needStageRebuild = true;
    lastStageIndex = -1;
    core.game_reset(
      handle, runSeed, startWorld, daily ? 1 : 0,
      currentDailyRule ? (DAILY_CODES[currentDailyRule.id] ?? 0) : 0,
      houseRules,
      p.core ?? 0, p.tilt ?? 0, p.lens ?? 0, p.twin ?? 0, p.gate ?? 0, p.boost ?? 0, p.broker ?? 0, p.spark ?? 0,
      tutorialActive ? 1 : 0,
    );
    syncFromCore();
    const headStart = daily ? 0 : headStartPicks(startWorld);
    if (headStart > 0) {
      const area = worldForStage(state.stageIndex);
      ui.toast(`World ${area.id} · ${area.name} · head start: ${headStart} power-ups`, 3400);
    }
    if (currentDailyRule) ui.toast(`Daily rule · ${currentDailyRule.name}: ${currentDailyRule.desc}`, 3600);
    else if (state.houseRules > 0) ui.toast(`House Rules ${boostLabels[state.houseRules]} · +${state.houseRules * 25}% chips`, 3200);
  }

  function startRun() { resetRun(); }
  function startDaily() { const date = todayKey(); resetRun({ daily: true, date, seed: seedFromString(`cometfall:${date}`) }); }

  function aim(x) {
    const nx = clamp(x, BOARD.minX + 0.45, BOARD.maxX - 0.45);
    core.game_aim(handle, nx);
    state.aimX = nx;
    if (state._coreMode === MODE_AIM) view.setAim(nx);
    if (state.tutorial) syncFromCore();
  }
  function aimBy(dx) { aim(state.aimX + dx); }

  function drop() {
    core.game_drop(handle);
    syncFromCore();
  }
  function nudge() { core.game_nudge(handle); syncFromCore(); }
  function mab() { core.game_mab(handle); syncFromCore(); }
  function toggleWager() { core.game_toggle_wager(handle); syncFromCore(); }

  function pickUpgrade(card) {
    if (!card) return;
    const idx = typeof card === "number" ? card : CARD_INDEX.get(card.id);
    if (idx == null) return;
    core.game_pick_upgrade(handle, idx);
    syncFromCore();
  }
  function skipDraft() { core.game_skip_draft(handle); syncFromCore(); }

  function gameOverHost() { /* handled by EV_GAME_OVER */ }

  function togglePause() {
    if (state.mode === "pause" && overlay === "pause") {
      overlay = null;
      state.mode = MODE_NAMES[state._coreMode] ?? "aim";
      ui.closeScreens();
      return;
    }
    if (!["aim", "drop", "clear"].includes(state.mode)) return;
    overlay = "pause";
    state.mode = "pause";
    ui.showPause(save.settings);
  }

  function showTitle() {
    overlay = null;
    metaFrom = "title";
    core.game_show_title(handle);
    syncFromCore();
    view.setAiming(false);
    view.setTitleMode(true);
    viewTitleMode = true;
    state.mode = "title";
    ui.showTitle(save);
    audio.stopMusic();
  }

  function cycleWorld() {
    if ((save.worldUnlocked ?? 1) <= 1) return;
    cycleSavedWorld(save);
    persist(save);
    audio.reel();
    ui.showTitle(save);
  }

  function showMeta() {
    if (state.mode === "meta") return;
    metaFrom = state.mode;
    overlay = "meta";
    state.mode = "meta";
    ui.showMeta(save, {
      perks: PERKS,
      onBuy: (id) => {
        if (!buyPerk(save, id)) return false;
        persist(save);
        return true;
      },
      onHouseRules: () => {
        const max = Math.min(3, save.houseUnlocked ?? 0);
        if (max <= 0) return;
        save.houseRules = ((save.houseRules ?? 0) + 1) % (max + 1);
        persist(save);
        audio.reel();
      },
    });
  }

  function backFromMeta() {
    if (metaFrom === "pause") {
      overlay = "pause";
      state.mode = "pause";
      ui.showPause(save.settings);
    } else if (metaFrom === "over" && state.lastOver) {
      overlay = null;
      state.mode = "over";
      ui.showGameOver(state.lastOver);
    } else {
      overlay = null;
      state.mode = "title";
      ui.showTitle(save);
    }
  }

  function abandon() {
    if (state.mode === "pause") {
      overlay = null;
      core.game_abandon(handle);
      syncFromCore();
    }
  }

  function debugJump(stageIndex, anomalyId) {
    let code = -1;
    if (anomalyId) {
      const idx = ANOMALIES.findIndex((a) => a.id === anomalyId);
      code = idx >= 0 ? idx + 1 : 0;
    }
    needStageRebuild = true;
    core.game_debug_jump(handle, Math.max(1, stageIndex | 0), code);
    syncFromCore();
  }
  function debugClear() { core.game_debug_clear(handle); syncFromCore(); }
  function debugOver() { core.game_debug_over(handle); syncFromCore(); }
  function debugHot() { core.game_debug_hot(handle); syncFromCore(); }
  function debugHit(peg) {
    const idx = typeof peg === "number" ? peg : hostPegs.indexOf(peg);
    if (idx >= 0) { core.game_debug_hit(handle, idx); syncFromCore(); }
  }

  function checkRecord() {
    if (recordBeat || (save.bestScore ?? 0) <= 0) return;
    if (!["aim", "drop", "clear"].includes(state.mode)) return;
    if (state.score <= save.bestScore) return;
    recordBeat = true;
    state.recordBeat = true;
    ui.banner("New record", `${Math.round(state.score).toLocaleString("en-US")} · deeper than ever`);
    ui.toast("Personal best beaten", 2200);
    view.flash(0.24, 2); view.shake(0.2); view.coinShower(28);
    audio.winTier(3); audio.coin();
  }

  function update(dt) {
    const step = Math.min(0.05, Math.max(0, dt));
    if (!overlay) {
      core.game_tick(handle, dt);
      syncFromCore();
      checkRecord();
    }
    const intensity = state.mode === "drop" ? Math.min(1, 0.25 + state.combo / 55) : 0.14;
    audio.setIntensity(intensity);
    audio.update(step);
    view.render(step, state.balls);
  }

  function debugSet(key, value) { core.game_debug_set(handle, key, value); syncFromCore(true); }
  function debugSetPeg(peg, hp, alive, shielded = peg?.shielded) {
    const idx = typeof peg === "number" ? peg : hostPegs.indexOf(peg);
    if (idx >= 0) { core.game_debug_set_peg(handle, idx, Math.round(hp), alive ? 1 : 0, shielded ? 1 : 0); syncFromCore(true); }
  }
  function debugSpawnBall(x, y, age = 3) { core.game_debug_spawn_ball(handle, x, y, age); syncFromCore(); }
  state.gainPearls = (n) => { const over = core.game_add_pearls(handle, Math.round(n)); syncFromCore(); return over; };

  // Initial snapshot/UI state.
  syncFromCore();
  state.mode = "title";

  return {
    state,
    startRun,
    startDaily,
    cycleWorld,
    drop,
    nudge,
    aim,
    aimBy,
    update,
    togglePause,
    showTitle,
    showMeta,
    backFromMeta,
    abandon,
    pickUpgrade,
    debugJump,
    debugClear,
    debugOver,
    debugHot,
    debugHit,
    skipDraft,
    toggleWager,
    mab,
    _core: core,
    _handle: handle,
    _debugSet: debugSet,
    _debugSetPeg: debugSetPeg,
    _debugSpawnBall: debugSpawnBall,
  };
}
