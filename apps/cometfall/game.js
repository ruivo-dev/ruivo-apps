/**
 * game.js - the run.
 *
 * Owns the state machine (title / aim / drop / clear / draft / pause / meta /
 * over), the score and combo, the stage flow and the bridge between the
 * simulation, the view, the HUD and the audio. main.js only feeds it input.
 */

import { BOARD, BALL_R, PEG_COLORS, PEARL_CAP } from "./constants.js";
import { generateStage, wardsLeft, mulberry32, seedFromString, bossPhaseFor, PEG_R } from "./stage.js";
import { createBall, stepBall, updraft, rollDropPlan, laneSpawns } from "./sim.js";
import { baseMods, draft, applyUpgrade, byId } from "./upgrades.js";
import { ANOMALIES } from "./anomalies.js";
import { SLOT_JACKPOT_CHARGE, comboTier, jackpotBase, rollSlot, slotDud, slotPayText } from "./rewards.js";
import { bankRun, runDust, buyPerk, PERKS, todayKey, unlockWorld, cycleWorld as cycleSavedWorld, dailyRuleFor } from "./meta.js";
import { STAGES_PER_WORLD, WORLDS, headStartPicks, isWorldBoss, stageStep, worldForStage } from "./worlds.js";
import { unlock } from "./unlocks.js";

const STEP = 1 / 120;

const BASE_SCORE = {
  peg: 20,
  ward: 90,
  warden: 160,
  guard: 30,
  crystal: 110,
  lucky: 150,
  bomb: 80,
  prism: 65,
  heart: 55,
};

export function createGame({ view, ui, audio, save, onSave }) {
  const state = {
    mode: "title",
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
    mods: baseMods(save.perks),
    owned: new Map(),
    hitCount: 0,
    aimX: 0,
    rng: Math.random,
    daily: false,
    dailyDate: null,
    draftLuck: 0,
    draftRerolled: false,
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
    acc: 0,
    clearTimer: 0,
    pausedFrom: null,
    metaFrom: "title",
    lastOver: null,
    ambientTimer: 0,
    tutorial: false,
    pendingBossBanner: null,
    draftExclude: [],
    draftHand: [],
    secondWindUsed: false,
    dropWardBreak: false,
    houseRules: 0,
    dailyRule: null,
    bossesBroken: 0,
    tutorialStep: 9,
    tutorialDrops: 0,
    wager: null,
    mabCharges: 0,
    mabMax: 1,
    dropHits: 0,
    dropWardHit: false,
  };

  /** Pip the Croupier's one-drop wager for this table. */
  function makeWager() {
    const stage = state.stageIndex;
    if (state.rng() < 0.5) {
      return { id: "ward", title: "Hit a ward", offer: "+1 pearl / -1 pearl", accepted: false, done: false };
    }
    const win = 1400 + stage * 320;
    const loss = 500 + stage * 100;
    return { id: "rich", title: "Hit 6 pegs", offer: `+${win.toLocaleString("en-US")} / -${loss.toLocaleString("en-US")} score`, win, loss, accepted: false, done: false };
  }

  function toggleWager() {
    const w = state.wager;
    if (!w || w.done || state.mode !== "aim") return;
    w.accepted = !w.accepted;
    audio.reel();
    ui.toast(w.accepted ? `Pip's call on · ${w.title}` : "Pip's call off", 1500);
    pushHUD();
  }

  function resolveWager() {
    const w = state.wager;
    if (!w || !w.accepted || w.done) return;
    w.done = true;
    const won = w.id === "ward" ? state.dropWardHit : state.dropHits >= 6;
    if (won) {
      if (w.id === "ward") {
        addPearls(1, true);
        ui.toast("Pip pays · +1 pearl", 1900);
      } else {
        state.score += w.win;
        ui.toast(`Pip pays · +${w.win.toLocaleString("en-US")}`, 1900);
      }
      view.flash(0.1);
      view.coinShower(12);
      audio.coin();
    } else if (w.id === "ward") {
      if (state.comets > 1) {
        state.comets -= 1;
        ui.toast("Pip collects · -1 pearl", 1900);
      } else {
        ui.toast("Pip lets it slide", 1500);
      }
    } else {
      state.score = Math.max(0, state.score - w.loss);
      ui.toast(`Pip collects · -${w.loss.toLocaleString("en-US")}`, 1900);
    }
    pushHUD();
  }

  /** Mab the Railrunner's timed bat: lifts a low pearl back toward aim. */
  function mab() {
    if (state.mode !== "drop" || state.mabCharges <= 0) return;
    const live = state.balls.filter((b) => b.alive);
    if (!live.length) return;
    const ball = live.reduce((a, b) => (a.y <= b.y ? a : b));
    if (ball.y > -3.4) {
      ui.toast("Mab waits until the pearl drops lower", 1400);
      return;
    }
    state.mabCharges -= 1;
    const dx = state.aimX - ball.x;
    ball.vy = Math.max(6.4, Math.abs(ball.vy) * 0.75 + 5.4);
    ball.vx = Math.max(-8.5, Math.min(8.5, ball.vx * 0.45 + dx * 2.6));
    ball.stuck = 0;
    state.hitStop = Math.max(state.hitStop, 0.08);
    const spot = view.project(ball.x, ball.y);
    ui.popup("MAB!", spot.x, spot.y - 12, "crystal");
    view.ring(ball.x, ball.y, 0x6fe7ff, { size: 1.2, life: 0.5 });
    view.burst(ball.x, ball.y, 0x6fe7ff, { count: 14, speed: 5, size: 0.11, life: 0.5 });
    view.shake(0.12);
    audio.nudge();
    pushHUD();
  }

  function haptic(ms = 12) {
    try { navigator.vibrate?.(ms); } catch { /* unsupported */ }
  }

  function showTutorialStep(step) {
    state.tutorialStep = step;
    const touch = typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);
    if (step === 0) ui.setTutorial(touch ? "1/3 · Drag to aim at a red ward" : "1/3 · Aim at a red ward (drag or A/D)");
    else if (step === 1) ui.setTutorial(touch ? "2/3 · Tap the board to drop the pearl" : "2/3 · Drop the pearl (Space, click or release)");
    else if (step === 2) ui.setTutorial(touch ? "3/3 · Updraft lifts a falling pearl · Mab bats it back" : "3/3 · N lifts a falling pearl · B lets Mab bat it back");
  }

  function startTutorial() {
    if (!state.tutorial) return;
    state.tutorialDrops = 0;
    showTutorialStep(0);
  }

  function completeTutorial() {
    if (!state.tutorial) return;
    state.tutorial = false;
    state.tutorialStep = 9;
    save.tutorialDone = true;
    persist();
    ui.setTutorial("");
    ui.toast("Tutorial done · good luck", 1800);
  }

  /** Add pearls up to the bank cap; overflow converts to score. */
  function addPearls(n, silent = false) {
    const gain = Math.max(0, Math.round(n));
    if (!gain) return 0;
    const before = state.comets;
    state.comets = Math.min(PEARL_CAP, state.comets + gain);
    const overflow = before + gain - state.comets;
    if (overflow > 0) {
      const bonus = overflow * (150 + state.stageIndex * 40);
      state.score += bonus;
      if (!silent) ui.toast(`Pearl bank full · +${bonus.toLocaleString("en-US")} score`, 1600);
    }
    return overflow;
  }
  state.gainPearls = addPearls;

  const multNow = () => Math.min(15, 1 + Math.floor(state.combo / 4) * 0.5) * (state.prism > 0 ? 2 : 1);
  const feverNow = () => multNow() >= (state.mods.feverAt ?? 3);

  function persist() {
    onSave?.();
  }

  /** Record a souvenir, its skin unlock and the toast that announces it. */
  function award(id) {
    const achievement = unlock(save, id);
    if (!achievement) return;
    persist();
    ui.toast(`Souvenir · ${achievement.name}`, 2400);
    audio.upgrade();
  }

  // ---------------------------------------------------------------- hud

  function buildList() {
    return [...state.owned.entries()].map(([id, count]) => {
      const up = byId(id);
      return {
        id, icon: up?.icon ?? "?", name: up?.name ?? id, count,
        max: up?.max ?? 1, rarity: up?.rarity ?? "common", tag: up?.tag ?? "", desc: up?.desc ?? "",
      };
    });
  }

  function pushHUD() {
    const warden = state.stage?.pegs.find((p) => p.type === "warden" && p.alive);
    const playing = state.mode === "aim" || state.mode === "drop" || state.mode === "clear";
    ui.setHUD({
      score: state.score,
      stage: stageStep(state.stageIndex),
      stageName: state.stage?.name ?? "",
      world: state.stage?.world ?? worldForStage(state.stageIndex).id,
      wards: state.stage ? wardsLeft(state.stage) : 0,
      boss: playing && warden ? warden.hp / warden.maxHp : 0,
      bossName: state.stage?.bossName ?? "",
      bossChip: bossChipFor(state.stage, warden),
      bossShort: bossShortFor(state.stage, warden),
      wagerState: state.wager ? (state.wager.done ? "done" : state.wager.accepted ? "accepted" : "offer") : "",
      wagerOffer: state.wager ? `${state.wager.title} — ${state.wager.offer}` : "",
      wagerCan: state.mode === "aim",
      mab: state.mabCharges ?? 0,
      canMab: state.mode === "drop" && (state.mabCharges ?? 0) > 0,
      mult: multNow(),
      prism: state.prism > 0,
      fever: feverNow(),
      combo: state.combo,
      comboFill: (state.combo % 4) / 4,
      comets: state.comets,
      jackpot: state.jackpot,
      nudges: state.nudges,
      best: Math.max(save.bestScore, Math.round(state.score)),
      bestBeat: state.recordBeat,
      tier: comboTier(multNow())?.name ?? "",
      canNudge: state.mode === "drop" && state.nudges > 0,
      dropCount: state.mode === "aim" || state.mode === "drop" ? state.dropPlan?.count ?? 1 : 1,
      anomaly: state.stage?.anomaly?.chip ?? "",
      build: buildList(),
      buildKey: [...state.owned.entries()].map(([id, n]) => `${id}${n}`).join(","),
    });
  }

  // ---------------------------------------------------------------- run flow

  function resetRun({ daily = false, seed, date = null, world } = {}) {
    state.mode = "aim";
    view.setTitleMode(false);
    const unlocked = Math.max(1, Math.min(WORLDS.length, save.worldUnlocked ?? 1));
    const startWorld = daily ? 1 : Math.max(1, Math.min(unlocked, Math.round(world ?? save.world ?? 1) || 1));
    state.world = startWorld;
    state.stageIndex = (startWorld - 1) * STAGES_PER_WORLD + 1;
    state.score = 0;
    state.combo = 0;
    state.mult = 1;
    state.bestCombo = 1;
    state.jackpot = 0;
    state.prism = 0;
    state.tierSeen = 0;
    state.recordBeat = false;
    state.draftExclude = [];
    state.draftHand = [];
    state.secondWindUsed = false;
    state.dropWardBreak = false;
    state.slot = null;
    state.slotShown = false;
    state.slotPending = false;
    state.jackpotAtDrop = 0;
    state.hitCount = 0;
    state.owned = new Map();
    state.mods = baseMods(save.perks);
    const dateKey = daily ? date ?? todayKey() : null;
    const dailyRule = daily ? dailyRuleFor(dateKey) : null;
    state.daily = daily;
    state.dailyDate = dateKey;
    state.dailyRule = dailyRule;
    state.houseRules = daily ? 0 : Math.max(0, Math.min(3, save.houseRules ?? 0));
    state.bossesBroken = 0;
    if (dailyRule?.id === "hot") state.mods.jackpotGain *= 1.5;
    if (dailyRule?.id === "triple") state.mods.slotBoost = Math.max(state.mods.slotBoost || 0, 5);
    if (dailyRule?.id === "dice") state.mods.nudgeMax += 1;
    if (dailyRule?.id === "fuse") state.mods.feverAt = Math.min(state.mods.feverAt ?? 2.5, 2.5);
    state.comets = Math.min(PEARL_CAP, 5 + (save.perks.core ?? 0) + (dailyRule?.id === "pockets" ? 2 : 0));
    state.timeScale = 1;
    state.acc = 0;
    state.clearTimer = 0;
    state.rng = seed != null ? mulberry32(seed) : mulberry32((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    // Starting at a later world grants the power-ups a normal run would have
    // drafted on the way there, so skipping ahead stays fair.
    const headStart = daily ? 0 : headStartPicks(startWorld);
    if (headStart > 0) addPearls(Math.min(4, headStart), true);
    for (let i = 0; i < headStart; i += 1) {
      const card = draft(state, state.rng, 0)[0];
      if (!card) break;
      applyUpgrade(state, card);
      if ((state.owned.get(card.id) ?? 0) < card.max) applyUpgrade(state, card);
    }
    state.tutorial = !save.tutorialDone && save.runs === 0 && startWorld === 1 && !daily;
    ui.setPlayChrome(true);
    ui.closeScreens();
    audio.startMusic();
    audio.setIntensity(0.15);
    startStage();
    if (headStart > 0) {
      const area = worldForStage(state.stageIndex);
      ui.toast(`World ${area.id} · ${area.name} · head start: ${headStart} power-ups`, 3400);
    }
    if (dailyRule) ui.toast(`Daily rule · ${dailyRule.name}: ${dailyRule.desc}`, 3600);
    else if (state.houseRules > 0) ui.toast(`House Rules ${["", "I", "II", "III"][state.houseRules]} · +${state.houseRules * 25}% chips`, 3200);
    if (state.tutorial) startTutorial();
  }

  function startRun() {
    resetRun();
  }

  function startDaily() {
    const date = todayKey();
    resetRun({ daily: true, date, seed: seedFromString(`cometfall:${date}`) });
  }

  function startStage(options = {}) {
    state.stage = generateStage(state.stageIndex, state.rng, { ...options, houseRules: state.houseRules });
    view.setStage(state.stage.pegs, state.stage.theme);
    state.balls = [];
    state.gateCatches = state.stage.sealGate ? 0 : 1 + (state.mods.gateBonus ?? 0);
    state.gatePhase = state.stageIndex * 1.7;
    state.mabCharges = 1;
    state.mabMax = 1;
    state.dropHits = 0;
    state.dropWardHit = false;
    const anomaly = state.stage.anomaly;
    state.wager = makeWager();
    state.nudges = state.mods.nudgeMax + (anomaly?.nudgeBonus ?? 0);
    state.prism = 0;
    state.combo = 0;
    state.mult = 1;
    state.tierSeen = 0;
    if (state.stageIndex > 1) addPearls(state.mods.extraComets, true);
    if (anomaly?.cometBonus) addPearls(anomaly.cometBonus);
    if (state.stageIndex >= 10) award("stage-10");
    if (state.stageIndex >= 20) award("stage-20");
    state.mode = "aim";
    state.acc = 0;
    state.timeScale = 1;
    state.pendingBossBanner = null;
    state.dropPlan = rollDropPlan(state.rng, state.mods, anomaly);
    view.setDropPlan(state.dropPlan.lanes);
    view.setAiming(true);
    aim(state.aimX);
    const world = worldForStage(state.stageIndex);
    const kicker = state.stage.boss
      ? `World ${world.id} · Boss${state.stage.bossName ? ` · ${state.stage.bossName}` : ""}`
      : `World ${world.id} · Table ${state.stage.step}/${STAGES_PER_WORLD}`;
    ui.banner(kicker, anomaly ? `${state.stage.name} · ${anomaly.name}` : state.stage.name);
    const hints = [anomaly?.hint, state.stage.bossRule].filter(Boolean);
    if (state.wager) hints.push(`Pip: ${state.wager.title} · ${state.wager.offer}`);
    if (hints.length) ui.toast(hints.join(" · "), 3600);
    if (state.stage.boss) {
      view.flash(0.12);
      view.shake(0.22);
    }
    pushHUD();
  }

  function aim(x) {
    state.aimX = Math.max(BOARD.minX + 0.45, Math.min(BOARD.maxX - 0.45, x));
    if (state.mode === "aim") {
      if (state.dropPlan) view.setDropPlan(state.dropPlan.lanes);
      view.setAim(state.aimX);
    }
    if (state.tutorial && state.mode === "aim" && state.tutorialStep === 0) showTutorialStep(1);
  }

  function aimBy(dx) {
    aim(state.aimX + dx);
  }

  function drop() {
    if (state.mode !== "aim") return;
    state.mode = "drop";
    state.dropHits = 0;
    state.dropWardHit = false;
    if (state.tutorial) {
      state.tutorialDrops = (state.tutorialDrops ?? 0) + 1;
      if (state.tutorialStep <= 1) showTutorialStep(2);
    }
    state.dropScore = state.score;
    state.dropWardBreak = false;
    state.jackpotAtDrop = state.jackpot;
    view.setAiming(false);
    state.comets = Math.max(0, state.comets - 1);
    if (!state.dropPlan) state.dropPlan = rollDropPlan(state.rng, state.mods, state.stage?.anomaly);
    const r = BALL_R * state.mods.radius;
    // Spawn exactly the lanes shown in the aim preview.
    state.balls = laneSpawns(state.aimX, state.dropPlan).map((s) => createBall(s.x, BOARD.spawnY, { r, vx: s.vx, vy: s.vy }));
    state.acc = 0;
    audio.drop();
    view.shake(0.03);
    pushHUD();
  }

  /**
   * Updraft: the one mid-drop control. It kicks the pearl back upward and
   * steers it toward the aim line, so it can rescue a falling pearl or hold
   * it in a cluster for extra hits. Charges are per stage and limited.
   */
  function nudge() {
    if (state.mode !== "drop" || state.nudges <= 0) return;
    const live = state.balls.filter((b) => b.alive);
    if (!live.length) return;
    state.nudges -= 1;
    for (const ball of live) updraft(ball, state.aimX);
    if (state.mods.blast && live.length) {
      const center = live[0];
      for (const other of state.stage.pegs) {
        if (!other.alive) continue;
        if (Math.hypot(other.x - center.x, other.y - center.y) > 1.75) continue;
        if (other.type === "warden" && state.stage.pegs.some((p) => p.type === "guard" && p.alive)) continue;
        other.glow = 1;
        other.hp -= state.mods.blast;
        view.burst(other.x, other.y, 0x6fe7ff, { count: 5, speed: 4, size: 0.09, life: 0.4 });
        if (other.hp <= 0) killPeg(other);
      }
    }
    if (state.tutorial) completeTutorial();
    // A breath of slow motion sells the save and gives the player time to aim.
    state.hitStop = Math.max(state.hitStop, 0.18);
    const lead = live[0];
    view.burst(lead.x, lead.y, 0x8ff5ff, { count: 18, speed: 4.4, size: 0.11, life: 0.6, gravity: -8 });
    view.ring(lead.x, lead.y, 0x8ff5ff, { size: 1.1, life: 0.45 });
    const spot = view.project(lead.x, lead.y);
    ui.popup("UPDRAFT", spot.x, spot.y, "crystal");
    view.shake(0.14);
    audio.nudge();
    pushHUD();
  }

  // ---------------------------------------------------------------- physics

  /** Short persistent rule chip shown on the HUD boss bar. */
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

  /** Ultra-short boss rule tag for the slim phone info line. */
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

  function addGuardAt(x, y, hp = 2) {
    const stage = state.stage;
    const guard = {
      id: stage.pegs.length, x, y, r: PEG_R * 1.15, type: "guard", hp, maxHp: hp,
      alive: true, cool: 0, glow: 1, popT: 0, flash: 0, appear: 0, baseColor: PEG_COLORS.guard,
    };
    stage.pegs.push(guard);
    return guard;
  }

  /** Revive fallen guards, then deal fresh ones from the cleared reserve spots. */
  function reinforceGuards(eye, count = 2) {
    const stage = state.stage;
    const added = [];
    for (const g of stage.pegs) {
      if (added.length >= count) break;
      if (g.type !== "guard" || g.alive) continue;
      g.alive = true;
      g.hp = 2;
      g.maxHp = 2;
      g.popT = 0;
      g.appear = 0;
      g.glow = 1;
      g.cool = 0;
      added.push(g);
    }
    const reserve = stage.bossReserve ?? [];
    while (added.length < count && reserve.length) {
      const spot = reserve.shift();
      if (stage.pegs.some((p) => p.alive && p.type === "guard" && Math.hypot(p.x - spot.x, p.y - spot.y) < p.r + PEG_R * 1.15 + 0.05)) continue;
      added.push(addGuardAt(spot.x, spot.y));
    }
    if (added.length < count) {
      for (const g of stage.pegs) {
        if (added.length >= count) break;
        if (g.type !== "guard" || !g.alive) continue;
        g.maxHp += 1;
        g.hp += 1;
        g.glow = 1;
        added.push(g);
      }
    }
    return added.length;
  }

  function showBossBeat(title, sub, toast) {
    if (state.mode === "drop") state.pendingBossBanner = { title, sub };
    else ui.banner(title, sub);
    if (toast) ui.toast(toast, 2300);
  }

  function flushBossBanner() {
    if (!state.pendingBossBanner) return;
    const beat = state.pendingBossBanner;
    state.pendingBossBanner = null;
    ui.banner(beat.title, beat.sub);
  }

  /**
   * Boss phase beat: every boss changes the fight state at 2/3 and 1/3 HP.
   * House widens then blinks; Dealer re-deals guards; Pit Boss skims + magnet;
   * Shark circles wider/blinks and adds guards; Vault re-plates its shield;
   * Collector skims updraft charges and cuts payout.
   */
  function bossPhaseUp(eye, phase) {
    eye.phase = phase;
    eye.glow = 1;
    const stage = state.stage;
    const kind = stage?.bossKind;
    const name = stage?.bossName ?? "Boss";
    view.flash(0.22, 2);
    view.shake(0.3);
    view.punch(0.03);
    view.ring(eye.x, eye.y, PEG_COLORS.warden, { size: 2.4, life: 0.8 });
    view.burst(eye.x, eye.y, PEG_COLORS.warden, { count: 24, speed: 7, size: 0.17, life: 0.8, gravity: -2 });
    audio.winTier(2);
    let sub = "";
    let toast = "";
    if (kind === "eye") {
      eye.sweepAmp = eye.sweepMax;
      if (phase === 2) {
        sub = "Wide sweep";
        toast = "The House widens its sweep";
      } else {
        eye.sweepMode = "blink";
        eye.blinkK = Math.floor((stage.bossT ?? 0) / 2.4);
        sub = "Blink step";
        toast = "The House blinks across the table";
      }
    } else if (kind === "maw") {
      const n = reinforceGuards(eye, 2);
      sub = `Re-deals ${n} guard${n === 1 ? "" : "s"}`;
      toast = `The Dealer re-deals ${n} guard${n === 1 ? "" : "s"}`;
    } else if (kind === "angler") {
      stage.payout = Math.max(0.45, Math.round((0.75 - (phase - 1) * 0.15) * 100) / 100);
      eye.magnet = phase - 1;
      const skim = state.comets > 1 ? 1 : 0;
      state.comets -= skim;
      sub = phase === 2 ? "Skims a pearl · Magnet" : "Skims a pearl · Strong magnet";
      if (!skim) sub = phase === 2 ? "Magnet · House edge" : "Strong magnet";
      toast = phase === 2 ? "The Pit Boss magnetizes the wheel" : "The Pit Boss turns up the magnet";
      if (skim) {
        const spot = view.project(eye.x, eye.y);
        ui.popup("-1 pearl", spot.x, spot.y - 22, "ward");
      }
    } else if (kind === "shark") {
      eye.sweepAmp = eye.sweepMax;
      if (phase === 2) {
        stage.payout = 0.75;
        const n = reinforceGuards(eye, 1);
        sub = `Wider circles · +${n} guard`;
        toast = "The Shark calls a fin";
      } else {
        eye.sweepMode = "blink";
        eye.blinkK = Math.floor((stage.bossT ?? 0) / 2.4);
        stage.payout = 0.6;
        const n = reinforceGuards(eye, 2);
        sub = `Blink circles · +${n} guards`;
        toast = "The Shark blinks and calls guards";
      }
    } else if (kind === "vault") {
      const n = reinforceGuards(eye, 2);
      eye.shielded = true;
      sub = `Re-plates ${n} guard${n === 1 ? "" : "s"}`;
      toast = `The Vault re-plates ${n} shield${n === 1 ? "" : "s"}`;
    } else if (kind === "collector") {
      stage.payout = phase === 2 ? 0.7 : 0.55;
      const skim = state.nudges > 0 ? 1 : 0;
      state.nudges -= skim;
      if (phase === 3) {
        const n = reinforceGuards(eye, 1);
        sub = `Skims updraft · +${n} guard`;
      } else {
        sub = "Skims an updraft";
      }
      toast = "The Collector skims an updraft";
      if (skim) {
        const spot = view.project(eye.x, eye.y);
        ui.popup("-1 updraft", spot.x, spot.y - 22, "ward");
      }
    }
    showBossBeat(`${name} · phase ${phase}`, sub, toast);
    pushHUD();
  }

  /** Orbiting guards circle their boss; guards and boss speed up per phase. */
  function updateBoss(dt) {
    const stage = state.stage;
    if (!stage?.boss) return;
    const eye = stage.pegs.find((p) => p.type === "warden" && p.alive);
    if (!eye) return;
    const phase = eye.phase ?? 1;
    const rush = phase >= 3 ? 1.95 : phase === 2 ? 1.45 : 1;
    stage.bossT = (stage.bossT ?? 0) + dt * rush;
    if (eye.sweepAxis) {
      let pos;
      if (eye.sweepMode === "blink") {
        const period = 2.4;
        const k = Math.floor(stage.bossT / period);
        if (k !== (eye.blinkK ?? 0)) {
          eye.blinkK = k;
          if (k > 0) {
            view.flash(0.12);
            view.shake(0.16);
            view.ring(eye.x, eye.y, PEG_COLORS.warden, { size: 1.6, life: 0.5 });
            view.burst(eye.x, eye.y, PEG_COLORS.warden, { count: 12, speed: 6, size: 0.14, life: 0.5 });
            audio.reel();
          }
        }
        const side = k % 2 === 0 ? 1 : -1;
        const base = eye.sweepAxis === "x" ? eye.baseX : eye.baseY;
        pos = base + side * eye.sweepAmp + Math.sin(stage.bossT * 2.2) * 0.25;
      } else {
        const base = eye.sweepAxis === "x" ? eye.baseX : eye.baseY;
        pos = base + Math.sin(stage.bossT * 0.85) * eye.sweepAmp;
      }
      if (eye.sweepAxis === "x") eye.x = pos;
      else eye.y = pos;
    }
    for (const peg of stage.pegs) {
      if (peg.type !== "guard" || !peg.alive || !peg.orbit) continue;
      peg.orbitAngle = (peg.orbitAngle ?? 0) + dt * 0.4 * rush;
      peg.x = eye.x + Math.cos(peg.orbitAngle) * (peg.orbitRx ?? 1.9);
      peg.y = eye.y + Math.sin(peg.orbitAngle) * (peg.orbitRy ?? 2.2);
    }
    eye.orbit = true;
    eye.shielded = stage.bossKind === "vault" && stage.pegs.some((p) => p.type === "guard" && p.alive);
    if (stage.bossKind === "angler" && eye.magnet && state.mode === "drop") {
      const pull = 8 + eye.magnet * 5;
      const range = 4.5;
      for (const ball of state.balls) {
        if (!ball.alive) continue;
        const dx = eye.x - ball.x;
        const dy = eye.y - ball.y;
        const d = Math.hypot(dx, dy);
        if (d > range || d < 0.01) continue;
        const a = pull * (1 - d / range) * dt;
        ball.vx += (dx / d) * a;
        ball.vy += (dy / d) * a;
      }
    }
    const want = bossPhaseFor(eye.hp, eye.maxHp);
    while ((eye.phase ?? 1) < want) bossPhaseUp(eye, (eye.phase ?? 1) + 1);
  }

  function event(type, data) {
    if (type === "peg") hitPeg(data.peg, data);
    else if (type === "drain") drainBall(data.ball);
  }

  /**
   * Add charge to the jackpot meter and say so at the source, so the player
   * can connect "crystal / ward / boss / 7" with the meter filling.
   */
  function chargeJackpot(base, worldX, worldY) {
    const amount = Math.round(base * state.mods.jackpotGain * (feverNow() ? 1.25 : 1));
    if (amount <= 0) return 0;
    const before = state.jackpot;
    state.jackpot = Math.min(100, state.jackpot + amount);
    const gained = Math.round(state.jackpot - before);
    if (gained > 0 && worldX != null) {
      const spot = view.project(worldX, worldY);
      ui.popup(`★ +${gained}%`, spot.x, spot.y - 16, "jp");
    }
    return gained;
  }

  /** A comet that falls through the moving vault gate is refunded. */
  function drainBall(ball) {
    const atMouth = !ball || ball.y < BOARD.minY + 0.6;
    const gap = ball ? Math.abs(ball.x - state.gateX) : Infinity;
    const inGate = gap < 1.35;
    if (atMouth && inGate && state.gateCatches > 0) {
      state.gateCatches -= 1;
      addPearls(1, true);
      state.score += 150;
      chargeJackpot(3);
      if (state.jackpot >= 100) checkJackpot();
      const spot = view.project(ball.x, BOARD.minY + 0.2);
      ui.popup("+1 pearl", spot.x, spot.y, "crystal");
      ui.toast("Gate: pearl recovered", 1400);
      view.ring(ball.x, BOARD.minY + 0.1, PEG_COLORS.crystal, { size: 1.6, life: 0.6 });
      view.flash(0.08);
      audio.pop("crystal");
      audio.upgrade();
      pushHUD();
      return;
    }
    if (atMouth && ball) {
      // The gate is a skill target: say why a near miss did not pay.
      const spot = view.project(ball.x, BOARD.minY + 0.2);
      if (state.gateCatches <= 0 && gap < 1.9) ui.popup("gate spent", spot.x, spot.y, "");
      else if (gap < 2.9) ui.popup("so close", spot.x, spot.y, "");
      view.ring(ball.x, BOARD.minY + 0.1, state.gateCatches > 0 ? 0x7d8ce8 : 0x4a4f70, { size: 0.8, life: 0.4 });
      if (state.mods.secondWind && !state.secondWindUsed && !state.dropWardBreak) {
        state.secondWindUsed = true;
        addPearls(1, true);
        ui.toast("Second Wind · pearl refunded", 1800);
        ui.popup("SECOND WIND", spot.x, spot.y, "crystal");
        view.flash(0.1);
        view.ring(ball.x, BOARD.minY + 0.1, PEG_COLORS.crystal, { size: 1.3, life: 0.5 });
        audio.coin();
        pushHUD();
      }
    }
    audio.drain();
  }

  function hitPeg(peg, data) {
    if (!peg.alive) return;
    const crit = state.rng() < state.mods.crit;
    const wardish = peg.type === "ward" || peg.type === "warden" || peg.type === "guard";
    const shielded = peg.type === "warden" && state.stage?.bossKind === "vault" && state.stage.pegs.some((p) => p.type === "guard" && p.alive);
    const damage = shielded ? 0 : 1 + (wardish ? state.mods.wardDamage : 0);
    peg.hp -= damage;
    peg.glow = 1;
    state.dropHits = (state.dropHits ?? 0) + 1;
    if (peg.type === "ward" || peg.type === "warden") state.dropWardHit = true;

    state.combo += 1;
    state.hitCount += 1;
    state.mult = multNow();
    state.bestCombo = Math.max(state.bestCombo, state.mult);
    const tier = comboTier(state.mult);
    if (tier && tier.at > state.tierSeen) {
      state.tierSeen = tier.at;
      if (tier.big) {
        ui.banner(`×${Number(state.mult.toFixed(1))} combo`, tier.name);
        view.punch(0.02 + tier.at * 0.002);
        view.flash(0.1, 2);
        audio.winTier(Math.min(3, Math.max(1, Math.floor(tier.at / 4))));
      }
    }
    if (state.mult >= 5) award("combo-5");
    if (state.mult >= 10) award("combo-10");

    const pay = state.stage?.payout ?? 1;
    const base = BASE_SCORE[peg.type] ?? 10;
    const gain = Math.round(base * multNow() * state.mods.scoreMult * (crit ? 3 : 1) * pay);
    state.score += gain;

    const spot = view.project(data.x, data.y);
    const cls = crit ? "crit" : peg.type === "ward" || peg.type === "warden" ? "ward" : peg.type === "crystal" ? "crystal" : "";
    if (save.settings?.allPopups || crit || peg.type !== "peg" || state.hitCount % 2 === 0) ui.popup(`${crit ? "CRIT " : ""}+${gain}`, spot.x, spot.y, cls);
    if (shielded) ui.popup("SHIELDED", spot.x, spot.y - 15, "ward");

    audio.peg(Math.min(1, state.combo / 32), Math.min(1, (data.speed ?? 6) / 16));
    const fury = Math.min(1, state.mult / 8);
    const pegTint = peg.baseColor ?? PEG_COLORS[peg.type] ?? PEG_COLORS.peg;
    view.burst(data.x, data.y, pegTint, { count: Math.round((crit ? 10 : 4) * (1 + fury)), speed: crit ? 6 : 3.2, size: 0.1, life: 0.45 });
    view.burst(data.x, data.y, 0xffe066, { count: Math.round((crit ? 6 : 3) * (1 + fury)), speed: 2.8, size: 0.075, life: 0.5, gravity: -7 });
    view.ring(data.x, data.y, pegTint, { size: 0.45 + fury * 0.4, life: crit ? 0.4 : 0.3 });

    if (crit) view.shake(0.08);

    if (peg.type === "crystal") {
      chargeJackpot(5, data.x, data.y);
      checkJackpot();
    } else if (peg.type === "lucky") {
      chargeJackpot(4, data.x, data.y);
      audio.coin();
      checkJackpot();
    }

    if (state.mods.chain && state.hitCount % 6 === 0) chainZap(peg);

    if (state.mods.echo && state.rng() < state.mods.echo) {
      state.score += Math.round(gain * 0.6);
      view.burst(data.x, data.y, 0xffe066, { count: 5, speed: 4, size: 0.09, life: 0.5 });
    }

    if (peg.hp <= 0) killPeg(peg);

    if (state.mods.bombDrop && (peg.type === "ward" || peg.type === "warden") && state.rng() < state.mods.bombDrop) {
      view.ring(peg.x, peg.y, PEG_COLORS.bomb, { size: 1.9, life: 0.45 });
      explode(peg, 0);
    }
  }

  function chainZap(from) {
    const strikes = Math.max(1, state.mods.chain);
    const targets = state.stage.pegs
      .filter((p) => p.alive && p !== from)
      .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))
      .slice(0, strikes);
    for (const target of targets) {
      view.burst(target.x, target.y, 0x9f7bff, { count: 8, speed: 5, size: 0.11, life: 0.4 });
      target.glow = 1;
      target.hp -= 1;
      state.score += Math.round(30 * multNow() * state.mods.scoreMult * (state.stage?.payout ?? 1));
      if (target.hp <= 0) killPeg(target);
    }
  }

  function killPeg(peg, depth = 0) {
    if (!peg.alive) return;
    peg.alive = false;
    peg.hp = 0;

    const color = peg.baseColor ?? PEG_COLORS[peg.type] ?? PEG_COLORS.peg;
    const big = peg.type !== "peg" && peg.type !== "guard";
    view.burst(peg.x, peg.y, color, {
      count: big ? 26 : 12,
      speed: big ? 8 : 5,
      size: big ? 0.17 : 0.12,
      life: 0.8,
      gravity: -3,
    });

    const bonus = Math.round((BASE_SCORE[peg.type] ?? 10) * 3 * multNow() * (state.stage?.payout ?? 1));
    state.score += bonus;
    audio.pop(peg.type === "warden" ? "ward" : peg.type);

    if (peg.type === "crystal") {
      chargeJackpot(8, peg.x, peg.y);
      checkJackpot();
    } else if (peg.type === "prism") {
      state.prism = 6 + state.mods.prismTime;
      ui.toast("Prism light: score doubled", 1800);
      view.flash(0.12);
    } else if (peg.type === "heart") {
      addPearls(1);
      ui.toast("+1 pearl", 1600);
    } else if (peg.type === "lucky") {
      state.score += Math.round(300 * multNow());
      chargeJackpot(10, peg.x, peg.y);
      checkJackpot();
      ui.toast("Lucky seven: jackpot +10%", 1800);
      audio.coin();
    } else if (peg.type === "bomb" && depth < 3) {
      explode(peg, depth);
    } else if (peg.type === "guard") {
      const eye = state.stage.pegs.find((p) => p.type === "warden" && p.alive);
      if (eye) {
        eye.hp -= 2;
        eye.glow = 1;
        view.burst(eye.x, eye.y, PEG_COLORS.warden, { count: 16, speed: 6, size: 0.16, life: 0.7 });
        view.shake(0.12);
        if (eye.hp <= 0) killPeg(eye);
      }
    } else if (peg.type === "ward") {
      state.dropWardBreak = true;
      haptic(18);
      audio.wardBreak();
      view.flash(0.07);
      view.shake(0.1);
      view.punch(0.018);
      view.ring(peg.x, peg.y, PEG_COLORS.ward, { size: 1.1, life: 0.5 });
      state.hitStop = Math.max(state.hitStop, 0.07);
      chargeJackpot(2, peg.x, peg.y);
      checkJackpot();
      if (state.mods.wardChain && depth < 2) {
        for (let n = 0; n < state.mods.wardChain; n += 1) {
          const next = state.stage.pegs
            .filter((p) => p.alive && p !== peg)
            .sort((a, b) => Math.hypot(a.x - peg.x, a.y - peg.y) - Math.hypot(b.x - peg.x, b.y - peg.y))[0];
          if (!next) break;
          next.glow = 1;
          next.hp -= 1;
          view.burst(next.x, next.y, 0xffe066, { count: 6, speed: 5, size: 0.1, life: 0.4 });
          if (next.hp <= 0) killPeg(next, depth + 1);
        }
      }
    } else if (peg.type === "warden") {
      state.dropWardBreak = true;
      haptic(35);
      audio.wardBreak();
      view.flash(0.35, 2.5);
      view.shake(0.45);
      view.punch(0.035);
      view.ring(peg.x, peg.y, PEG_COLORS.warden, { size: 2.2, life: 0.7 });
      state.hitStop = Math.max(state.hitStop, 0.14);
      state.score += Math.round(2000 * multNow());
      chargeJackpot(15, peg.x, peg.y);
      checkJackpot();
      ui.banner(`${state.stage?.bossName ?? "Boss"} broken`, "★");
      award("warden-broken");
      if (state.mods.wardChain && depth < 2) {
        for (let n = 0; n < state.mods.wardChain; n += 1) {
          const next = state.stage.pegs
            .filter((p) => p.alive && p !== peg)
            .sort((a, b) => Math.hypot(a.x - peg.x, a.y - peg.y) - Math.hypot(b.x - peg.x, b.y - peg.y))[0];
          if (!next) break;
          next.glow = 1;
          next.hp -= 1;
          view.burst(next.x, next.y, 0xffe066, { count: 6, speed: 5, size: 0.1, life: 0.4 });
          if (next.hp <= 0) killPeg(next, depth + 1);
        }
      }
    }

    if (peg.type !== "peg") pushHUD();
  }

  function explode(peg, depth) {
    view.shake(0.3);
    view.flash(0.14);
    view.burst(peg.x, peg.y, PEG_COLORS.bomb, { count: 44, speed: 11, size: 0.2, life: 0.9, gravity: -2 });
    for (const other of state.stage.pegs) {
      if (!other.alive || other === peg) continue;
      if (Math.hypot(other.x - peg.x, other.y - peg.y) > 2.05) continue;
      other.glow = 1;
      other.hp -= 1;
      if (other.hp <= 0) killPeg(other, depth + 1);
    }
  }

  function checkJackpot() {
    if (state.jackpot < 100) return;
    state.jackpot = 0;
    const gain = Math.round(jackpotBase(state.stageIndex) * multNow());
    state.score += gain;
    haptic([20, 30, 40]);
    audio.jackpot();
    view.flash(0.55, 2);
    view.shake(0.45);
    view.punch(0.06);
    view.coinShower(140);
    ui.jackpot(gain);
    ui.banner("Jackpot", `+${gain.toLocaleString("en-US")} ★`);
    award("first-jackpot");
    for (let i = 0; i < 14; i += 1) {
      view.burst((state.rng() - 0.5) * 8, (state.rng() - 0.5) * 11, i % 2 ? PEG_COLORS.crystal : 0xffcf4a, { count: 20, speed: 8, size: 0.16, life: 1.1 });
    }
    pushHUD();
  }

  function physicsStep(dt) {
    for (const peg of state.stage.pegs) {
      if (peg.cool > 0) peg.cool = Math.max(0, peg.cool - dt);
    }
    for (const ball of state.balls) {
      if (ball.alive) stepBall(ball, state.stage.pegs, dt, state.mods, event);
    }
  }

  function updateDrop(dt) {
    const danger = state.mods.slowDrain && state.balls.some((b) => b.alive && b.nearDrain);
    const stale = state.balls.some((b) => b.alive && b.age > 10);
    const target = state.hitStop > 0 ? 0.08 : danger ? 0.35 : stale ? 2.1 : 1;
    state.hitStop = Math.max(0, state.hitStop - dt);
    state.timeScale += (target - state.timeScale) * Math.min(1, dt * 14);
    state.acc += dt * state.timeScale;
    let steps = 0;
    while (state.acc >= STEP && steps < 12) {
      physicsStep(STEP);
      state.acc -= STEP;
      steps += 1;
    }
    if (steps === 12) state.acc = 0;

    if (wardsLeft(state.stage) === 0) {
      stageCleared();
      return;
    }
    if (!state.balls.some((b) => b.alive)) endShot();
  }

  function endShot() {
    // The combo cools rather than dies, so a stage can build a real multiplier.
    state.combo = Math.floor(state.combo * Math.min(1, 0.5 + state.mods.comboKeep));
    state.mult = multNow();
    state.balls = [];
    state.timeScale = 1;
    // A jackpot that stopped just short of 100 is the cheapest dopamine there
    // is: say it out loud, but only when this drop actually gained charge.
    if (state.jackpot >= 85 && state.jackpot < 100 && state.jackpot > state.jackpotAtDrop) {
      ui.toast(`Jackpot ${Math.round(state.jackpot)}% · so close`, 1600);
      view.flash(0.08, 2.2);
      audio.reel();
    }
    resolveWager();
    if (state.comets <= 0) {
      gameOver();
      return;
    }
    if (state.tutorial && state.tutorialStep === 2 && (state.tutorialDrops ?? 0) >= 2) completeTutorial();
    const gained = state.score - state.dropScore;
    announceWin(gained);
    state.mode = "aim";
    state.dropPlan = rollDropPlan(state.rng, state.mods, state.stage?.anomaly);
    view.setDropPlan(state.dropPlan.lanes);
    view.setAiming(true);
    view.setAim(state.aimX);
    audio.setIntensity(0.15);
    flushBossBanner();
  }

  const WIN_TIERS = [
    { at: 100000, name: "Colossal win", level: 3 },
    { at: 40000, name: "Mega win", level: 2 },
    { at: 15000, name: "Big win", level: 1 },
  ];

  /** A single drop that pays like a slot hit gets the full casino treatment. */
  function announceWin(gained) {
    const tier = WIN_TIERS.find((t) => gained >= t.at);
    if (!tier) return;
    ui.banner(tier.name, `+${Math.round(gained).toLocaleString("en-US")}`);
    view.flash(0.18);
    view.shake(0.25);
    view.punch(0.03);
    view.coinShower(gained >= 40000 ? 40 : 22);
    audio.winTier(tier.level);
    audio.coin();
  }

  function stageCleared() {
    if (state.mode !== "drop") return;
    state.mode = "clear";
    state.clearTimer = 1.3;
    if (state.tutorial) completeTutorial();
    const bonus = 500 + state.stageIndex * 250 + state.comets * 80;
    state.score += bonus;
    addPearls(1, true);
    for (const ball of state.balls) {
      if (ball.alive) view.burst(ball.x, ball.y, PEG_COLORS.crystal, { count: 20, speed: 7, size: 0.15, life: 0.8 });
      ball.alive = false;
    }
    state.pendingBossBanner = null;
    audio.stageClear();
    audio.setIntensity(0.1);
    view.flash(0.22);
    view.shake(0.22);
    ui.banner("Stage clear", `+${bonus}`);
    // Clearing a world boss unlocks the next area and pays a boss cache pearl.
    if (isWorldBoss(state.stageIndex)) {
      addPearls(1 + state.mods.cometHeal);
      const cleared = worldForStage(state.stageIndex);
      const unlocked = unlockWorld(save, cleared.id);
      if (unlocked) {
        persist();
        ui.toast(`Area unlocked · World ${unlocked.id} ${unlocked.name}`, 3000);
        view.coinShower(30);
        audio.winTier(3);
      }
      state.bossesBroken = (state.bossesBroken ?? 0) + 1;
      if (state.bossesBroken >= 3) award("boss-3");
      if (cleared.id === WORLDS.length) {
        const next = Math.min(3, Math.max(1, (save.houseUnlocked ?? 0) + 1));
        if (next > (save.houseUnlocked ?? 0)) {
          save.houseUnlocked = next;
          persist();
          ui.toast(`House Rules ${["", "I", "II", "III"][next]} unlocked in Chip Cage`, 3200);
        }
      }
    }
    // Every clear ends on a slot pull: the reels spin over the board while
    // the draft warms up, and whatever lines up pays before the cards.
    state.slot = rollSlot(state.rng);
    state.slotShown = false;
    state.slotPending = false;
    state.clearTimer = 1.5;
    pushHUD();
  }

  /** The slot pays on settle: a pair pays once, a triple pays three times
   * (five times with High Roller). */
  function applySlot(slot) {
    const stage = state.stageIndex;
    if (!slot.match) {
      const gain = slotDud(stage);
      state.score += gain;
      ui.toast(`No line · +${gain}`, 1600);
      return;
    }
    const times = slot.count === 3 ? (state.mods.slotBoost || 3) : (1 + (state.mods.pairBoost || 0));
    if (slot.match.id === "jackpot") {
      chargeJackpot(SLOT_JACKPOT_CHARGE * times);
    } else {
      for (let i = 0; i < times; i += 1) slot.match.apply(state, stage);
    }
    const triple = slot.count === 3;
    const seven = slot.match.id === "jackpot";
    view.coinShower(triple ? 64 : 28);
    view.shake(triple ? 0.26 : 0.12);
    view.flash(triple ? 0.3 : 0.12, triple ? 2.4 : 3);
    view.punch(triple ? 0.035 : 0.012);
    view.burst(0, 2, seven ? 0xffcf4a : 0xffe066, {
      count: triple ? 34 : 16,
      speed: triple ? 11 : 6,
      size: triple ? 0.18 : 0.12,
      life: 0.9,
      gravity: -3,
    });
    audio.slotWin(slot.count);
    if (state.jackpot >= 100) checkJackpot();
    pushHUD();
  }

  function showDraft() {
    state.draftLuck = state.stage?.boss ? 2 : 0;
    state.draftRerolled = false;
    state.draftExclude = [];
    state.draftHand = [];
    dealDraft();
  }

  function dealDraft() {
    const cards = draft(state, state.rng, state.draftLuck, state.draftExclude);
    state.draftExclude = [];
    state.draftHand = cards.map((c) => c.id);
    if (!cards.length) {
      // Every force is mastered: pay the run out and keep descending.
      const windfall = 500 * state.stageIndex;
      state.score += windfall;
      addPearls(2);
      state.stageIndex += 1;
      ui.banner("Vault overflow", `+${windfall} · +2 pearls`);
      ui.toast("Every power-up maxed: the bank pays out", 2400);
      startStage();
      return;
    }
    state.mode = "draft";
    ui.showDraft(cards, state.owned, pickUpgrade, {
      canReroll: !state.draftRerolled && state.comets > 0,
      used: state.draftRerolled,
      cost: 1,
      onReroll: rerollDraft,
      onSkip: skipDraft,
    });
  }

  /** Press your luck: spend a pearl for a fresh hand at better odds. */
  function rerollDraft() {
    if (state.draftRerolled || state.comets <= 0) return;
    state.draftRerolled = true;
    state.comets -= 1;
    state.draftLuck += 1;
    state.draftExclude = [...state.draftHand];
    audio.reel();
    view.shake(0.06);
    dealDraft();
    pushHUD();
  }

  function pickUpgrade(card) {
    applyUpgrade(state, card);
    if (card.id === "heal") addPearls(1);
    state.stageIndex += 1;
    audio.upgrade();
    ui.toast(`${card.name} acquired`, 1800);
    startStage();
  }

  function skipDraft() {
    if (state.mode !== "draft") return;
    addPearls(1);
    state.stageIndex += 1;
    audio.coin();
    ui.toast("Skipped · +1 pearl", 1600);
    startStage();
  }

  function gameOver() {
    if (state.mode === "over") return;
    if (state.tutorial) completeTutorial();
    state.mode = "over";
    state.balls = [];
    view.setAiming(false);
    const baseDust = runDust({ score: state.score, stage: state.stageIndex });
    const chipMult = (1 + 0.08 * (save.perks.broker ?? 0)) * (1 + 0.25 * (state.houseRules ?? 0));
    const dust = Math.min(60, Math.round(baseDust * chipMult));
    const result = bankRun(save, {
      score: state.score,
      stage: state.stageIndex,
      bestCombo: state.bestCombo,
      dust,
      daily: state.daily,
      dailyDate: state.dailyDate,
    });
    persist();
    const summary = {
      score: state.score,
      stage: state.stageIndex,
      combo: state.bestCombo,
      dust: result.dust,
      record: result.record,
      daily: state.daily,
      dailyDate: state.dailyDate,
      dailyRule: state.dailyRule?.name ?? "",
    };
    state.lastOver = summary;
    if (state.score >= 10000) award("run-10k");
    if (state.score >= 50000) award("run-50k");
    if (state.daily) award("daily-drop");
    if (state.daily && (save.daily.streak ?? 0) >= 3) award("streak-3");
    if ((save.stardust ?? 0) >= 100) award("chips-100");
    ui.setPlayChrome(false);
    ui.showGameOver(summary);
    audio.gameOver();
    audio.stopMusic();
    pushHUD();
  }

  // ---------------------------------------------------------------- screens

  function cycleWorld() {
    if ((save.worldUnlocked ?? 1) <= 1) return;
    cycleSavedWorld(save);
    persist();
    audio.reel();
    ui.showTitle(save);
  }

  function showTitle() {
    state.mode = "title";
    state.balls = [];
    view.setAiming(false);
    view.setTitleMode(true);
    showcase();
    ui.showTitle(save);
    audio.stopMusic();
  }

  function showcase() {
    state.stage = generateStage(2 + Math.floor(Math.random() * 6), mulberry32((Math.random() * 0xffffffff) >>> 0));
    state.stageIndex = state.stage.index;
    view.setStage(state.stage.pegs, state.stage.theme);
    state.ambientTimer = 0;
  }

  function togglePause() {
    if (state.mode === "pause") {
      state.mode = state.pausedFrom ?? "aim";
      ui.closeScreens();
      return;
    }
    if (!["aim", "drop", "clear"].includes(state.mode)) return;
    state.pausedFrom = state.mode;
    state.mode = "pause";
    ui.showPause(save.settings);
  }

  function showMeta() {
    if (state.mode === "meta") return;
    state.metaFrom = state.mode;
    state.mode = "meta";
    ui.showMeta(save, {
      perks: PERKS,
      onBuy: (id) => {
        if (!buyPerk(save, id)) return false;
        persist();
        return true;
      },
      onHouseRules: () => {
        const max = Math.min(3, save.houseUnlocked ?? 0);
        if (max <= 0) return;
        save.houseRules = ((save.houseRules ?? 0) + 1) % (max + 1);
        persist();
        audio.reel();
      },
    });
  }

  function backFromMeta() {
    if (state.metaFrom === "pause") {
      state.mode = "pause";
      ui.showPause(save.settings);
    } else if (state.metaFrom === "over" && state.lastOver) {
      state.mode = "over";
      ui.showGameOver(state.lastOver);
    } else {
      state.mode = "title";
      ui.showTitle(save);
    }
  }

  function abandon() {
    if (state.mode === "pause") gameOver();
  }

  /** QA route: jump straight to a stage with comets to spare. */
  function debugJump(stageIndex, anomalyId) {
    state.stageIndex = Math.max(1, stageIndex | 0);
    state.comets = 99;
    const anomaly = anomalyId ? ANOMALIES.find((a) => a.id === anomalyId) ?? null : undefined;
    startStage(anomaly === undefined ? {} : { forceAnomaly: anomaly });
  }

  /** QA route: break every ward and run the clear -> draft flow. */
  function debugClear() {
    if (!state.stage || state.mode === "over" || state.mode === "draft") return;
    for (const peg of state.stage.pegs) {
      if (peg.type === "ward" || peg.type === "warden") {
        peg.alive = false;
        peg.hp = 0;
        peg.popT = 1;
      }
    }
    state.mode = "drop";
    stageCleared();
  }

  /** QA route: end the run now. */
  function debugOver() {
    if (state.mode !== "over") {
      state.comets = 0;
      gameOver();
    }
  }

  /** QA route: hit one peg once through the live hit pipeline. */
  function debugHit(peg) {
    if (!peg) return;
    hitPeg(peg, { x: peg.x, y: peg.y, speed: 6 });
  }

  /** QA route: jump the combo multiplier into fever range. */
  function debugHot() {
    state.combo = Math.max(state.combo, 16);
    state.mult = multNow();
    state.tierSeen = 0;
    pushHUD();
  }

  // ---------------------------------------------------------------- loop

  /** Beating your own best mid-run is the "one more run" hook: say it loud. */
  function checkRecord() {
    if (state.recordBeat || save.bestScore <= 0) return;
    if (!["aim", "drop", "clear"].includes(state.mode)) return;
    if (state.score <= save.bestScore) return;
    state.recordBeat = true;
    ui.banner("New record", `${Math.round(state.score).toLocaleString("en-US")} · deeper than ever`);
    ui.toast("Personal best beaten", 2200);
    view.flash(0.24, 2);
    view.shake(0.2);
    view.coinShower(28);
    audio.winTier(3);
    audio.coin();
  }

  function update(dt) {
    const step = Math.min(0.05, dt);
    checkRecord();

    if (state.mode === "aim" || state.mode === "drop") {
      const gateSlow = state.mode === "drop" && state.balls.some((b) => b.alive && b.y < -5);
      state.gatePhase += step * (gateSlow ? 0.55 : 1.05);
      state.gateX = Math.sin(state.gatePhase) * 3.3;
      view.setGate(state.gateX, state.gateCatches > 0);
      view.setFever(multNow() >= 3);
      updateBoss(step);
    }

    if (state.mode === "drop") {
      updateDrop(step);
    } else if (state.mode === "clear") {
      state.clearTimer -= step;
      if (!state.slotShown && state.clearTimer <= 0) {
        state.slotShown = true;
        state.slotPending = true;
        const slot = state.slot;
        ui.spinSlot(slot, slotPayText(slot, state.stageIndex, state.mods.slotBoost || 3, 1 + (state.mods.pairBoost || 0)), () => applySlot(slot), () => {
          state.slotPending = false;
        });
      }
      if (state.clearTimer <= 0 && !state.slotPending) showDraft();
    } else if (state.mode === "title") {
      state.ambientTimer -= step;
      if (state.ambientTimer <= 0 && state.stage) {
        state.ambientTimer = 0.5 + Math.random() * 0.7;
        const peg = state.stage.pegs[Math.floor(Math.random() * state.stage.pegs.length)];
        if (peg) {
          peg.glow = 0.8;
          view.burst(peg.x, peg.y, PEG_COLORS[peg.type] ?? PEG_COLORS.peg, { count: 3, speed: 2, size: 0.08, life: 0.7 });
        }
      }
    }

    if (state.prism > 0 && state.mode !== "pause") state.prism = Math.max(0, state.prism - step);

    const intensity = state.mode === "drop" ? Math.min(1, 0.25 + state.combo / 55) : 0.14;
    audio.setIntensity(intensity);
    audio.update(step);
    view.render(step, state.balls);
    if (state.mode === "drop" || state.mode === "aim") pushHUD();
  }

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
  };
}
