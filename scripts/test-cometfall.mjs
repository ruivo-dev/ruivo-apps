#!/usr/bin/env node
// Cometfall logic smoke tests: stage generation, physics invariants, upgrades,
// meta save handling. Run: node scripts/test-cometfall.mjs

import assert from "node:assert/strict";
import { BOARD, BALL_R } from "../apps/cometfall/constants.js";
import { generateStage, mulberry32, wardsLeft, PEG_R, bossPhaseFor } from "../apps/cometfall/stage.js";
import { ANOMALIES, rollAnomaly } from "../apps/cometfall/anomalies.js";
import { createBall, stepBall, updraft, UPDRAFT, rollDropPlan, laneSpawns } from "../apps/cometfall/sim.js";
import { baseMods, draft, applyUpgrade, UPGRADES, byId } from "../apps/cometfall/upgrades.js";
import { freshSave, loadSave, bankRun, buyPerk, perkCost, runDust, unlockWorld, cycleWorld, PERK_TOTAL_COST, DAILY_RULES, dailyRuleFor } from "../apps/cometfall/meta.js";
import { WORLDS, STAGES_PER_WORLD, worldForStage, stageStep, isWorldBoss, headStartPicks } from "../apps/cometfall/worlds.js";
import { BOUNTIES, COMBO_TIERS, SLOT_SYMBOLS, comboTier, rollSlot, slotPayText, slotDud, jackpotBase } from "../apps/cometfall/rewards.js";
import { ACHIEVEMENTS, unlock, cycleSkin } from "../apps/cometfall/unlocks.js";
import { ICONS, SIZE, PALETTE, iconGrid } from "../apps/cometfall/icons.js";

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    console.error(error);
    process.exitCode = 1;
  }
}

test("stage generation is deterministic per seed", () => {
  const a = generateStage(4, mulberry32(1234));
  const b = generateStage(4, mulberry32(1234));
  assert.equal(a.pegs.length, b.pegs.length);
  for (let i = 0; i < a.pegs.length; i += 1) {
    assert.equal(a.pegs[i].x.toFixed(4), b.pegs[i].x.toFixed(4));
    assert.equal(a.pegs[i].y.toFixed(4), b.pegs[i].y.toFixed(4));
  }
});

test("pegs stay on the board and keep passable spacing", () => {
  for (let stage = 1; stage <= 20; stage += 1) {
    const s = generateStage(stage, mulberry32(stage * 99));
    for (const p of s.pegs) {
      assert.ok(p.x > BOARD.minX && p.x < BOARD.maxX, `stage ${stage} peg x`);
      assert.ok(p.y > BOARD.minY && p.y < BOARD.maxY, `stage ${stage} peg y`);
    }
    const normal = s.pegs.filter((p) => p.type === "peg");
    const passable = 2 * PEG_R + 2 * BALL_R;
    for (let i = 0; i < normal.length; i += 1) {
      for (let j = i + 1; j < normal.length; j += 1) {
        const d = Math.hypot(normal[i].x - normal[j].x, normal[i].y - normal[j].y);
        assert.ok(d >= passable - 0.02, `stage ${stage} spacing ${d.toFixed(2)}`);
      }
    }
  }
});

test("every stage has ward targets, boss stages have a warden", () => {
  for (let stage = 1; stage <= 12; stage += 1) {
    const s = generateStage(stage, mulberry32(stage));
    assert.ok(s.wards.length > 0, `stage ${stage} wards`);
    assert.equal(wardsLeft(s), s.wards.length);
    if (stage % 5 === 0) assert.ok(s.pegs.some((p) => p.type === "warden"), `stage ${stage} warden`);
  }
});

test("difficulty curve tightens wards and starting resources", () => {
  const hp = (stage) => generateStage(stage, mulberry32(stage * 3), { forceAnomaly: null }).wards.find((p) => p.type === "ward").hp;
  assert.equal(hp(1), 1);
  assert.equal(hp(3), 1);
  assert.equal(hp(6), 1);
  assert.equal(hp(7), 2);
  assert.equal(hp(14), 3);
  assert.equal(hp(16), 4);
  assert.equal(hp(17), 5);
  assert.equal(baseMods().nudgeMax, 2, "two updrafts by default");
  const boss5 = generateStage(5, mulberry32(5));
  assert.equal(boss5.pegs.find((p) => p.type === "warden").hp, 6);
  assert.ok(boss5.wards.every((p) => p.hp >= 2), "boss wards take multiple hits");
});

test("a comet drains on an empty board", () => {
  const ball = createBall(0, BOARD.maxY - 0.5);
  let drained = false;
  const mods = baseMods();
  for (let i = 0; i < 120 * 6 && !drained; i += 1) {
    stepBall(ball, [], 1 / 120, mods, (type) => { if (type === "drain") drained = true; });
  }
  assert.ok(drained, "expected a drain");
});

test("an updraft lifts the pearl, never sinks it, and steers toward the aim", () => {
  const falling = createBall(0, 0, { vy: -6 });
  updraft(falling, 2);
  assert.ok(falling.vy > 0, "positive vy points up the board");
  assert.equal(falling.vy, UPDRAFT);
  assert.ok(falling.vx > 0, "steers toward an aim on the right");

  const rising = createBall(0, 0, { vy: 14 });
  updraft(rising, 0);
  assert.equal(rising.vy, 14, "an already-rising pearl keeps its speed");

  const left = createBall(0, 0, { vy: 0 });
  updraft(left, -2);
  assert.ok(left.vx < 0, "steers toward an aim on the left");
});

test("a comet never tunnels inside a peg or outside the walls", () => {
  const stage = generateStage(6, mulberry32(7));
  const ball = createBall(0.3, BOARD.maxY - 0.4);
  const mods = baseMods();
  let hits = 0;
  for (let i = 0; i < 120 * 25 && ball.alive; i += 1) {
    stepBall(ball, stage.pegs, 1 / 120, mods, (type) => { if (type === "peg") hits += 1; });
    for (const p of stage.pegs) {
      if (!p.alive) continue;
      const d = Math.hypot(ball.x - p.x, ball.y - p.y);
      assert.ok(d >= ball.r + p.r - 0.02, `overlap ${d.toFixed(3)} vs ${(ball.r + p.r).toFixed(3)}`);
    }
    assert.ok(ball.x >= BOARD.minX - 0.5 && ball.x <= BOARD.maxX + 0.5, "inside walls");
  }
  assert.ok(hits > 0, "expected peg hits");
});

test("drafts are unique, respect stacks and apply modifiers", () => {
  const run = { mods: baseMods(), owned: new Map() };
  const rng = mulberry32(5);
  const cards = draft(run, rng);
  assert.equal(cards.length, 3);
  assert.equal(new Set(cards.map((c) => c.id)).size, 3);
  const comet = cards.find((c) => c.id === "comet") ?? { id: "comet", apply: (m) => { m.extraComets += 1; }, max: 4 };
  applyUpgrade(run, comet);
  assert.ok(run.mods.extraComets >= 1);
  assert.equal(run.owned.get("comet"), 1);
});

test("boss pegs never overlap other pegs", () => {
  for (let stage = 5; stage <= 25; stage += 5) {
    for (let seed = 0; seed < 10; seed += 1) {
      const s = generateStage(stage, mulberry32(stage * 100 + seed));
      for (let i = 0; i < s.pegs.length; i += 1) {
        for (let j = i + 1; j < s.pegs.length; j += 1) {
          const a = s.pegs[i];
          const b = s.pegs[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          assert.ok(d >= a.r + b.r - 0.03, `stage ${stage} seed ${seed}: ${a.type}/${b.type} at ${d.toFixed(2)}`);
        }
      }
    }
  }
});

test("the rotating guard ring never overlaps the vault, even while the boss sweeps", () => {
  for (let stage = 5; stage <= 30; stage += 5) {
    for (let seed = 0; seed < 5; seed += 1) {
      const s = generateStage(stage, mulberry32(stage * 100 + seed));
      const eye = s.pegs.find((p) => p.type === "warden");
      assert.ok(eye, `stage ${stage} warden`);
      const orbiting = s.pegs.filter((p) => p.type === "guard" && p.orbit);
      assert.ok(orbiting.length > 0, `stage ${stage} orbiting guards`);
      const others = s.pegs.filter((p) => p.type !== "warden" && p.type !== "guard");
      const centers = [];
      if (eye.sweepMax > 0) {
        for (let i = 0; i < 16; i += 1) {
          const d = Math.sin((i / 16) * Math.PI * 2) * eye.sweepMax;
          centers.push(eye.sweepAxis === "x" ? [eye.baseX + d, eye.baseY] : [eye.baseX, eye.baseY + d]);
        }
      } else {
        centers.push([eye.baseX, eye.baseY]);
      }
      for (const spot of s.bossReserve ?? []) {
        for (const p of others) {
          assert.ok(Math.hypot(spot.x - p.x, spot.y - p.y) >= PEG_R * 1.15 + p.r, `stage ${stage} reserve overlaps ${p.type}`);
        }
      }
      for (const [cx, cy] of centers) {
        for (const p of others) {
          const de = Math.hypot(cx - p.x, cy - p.y);
          assert.ok(de >= eye.r + p.r - 0.03, `stage ${stage} seed ${seed}: warden overlaps ${p.type} at ${de.toFixed(2)}`);
        }
        for (let step = 0; step < 16; step += 1) {
          for (const g of orbiting) {
            const a = g.orbitAngle + step * 0.4;
            const x = cx + Math.cos(a) * g.orbitRx;
            const y = cy + Math.sin(a) * g.orbitRy;
            for (const p of others) {
              const d = Math.hypot(x - p.x, y - p.y);
              assert.ok(d >= g.r + p.r - 0.03, `stage ${stage} seed ${seed}: guard overlaps ${p.type} at ${d.toFixed(2)}`);
            }
          }
        }
      }
    }
  }
});

test("boss phases step down at two-thirds and one-third health", () => {
  assert.equal(bossPhaseFor(9, 9), 1);
  assert.equal(bossPhaseFor(7, 9), 1);
  assert.equal(bossPhaseFor(6, 9), 2);
  assert.equal(bossPhaseFor(4, 9), 2);
  assert.equal(bossPhaseFor(3, 9), 3);
  assert.equal(bossPhaseFor(1, 9), 3);
  assert.equal(bossPhaseFor(0, 9), 0);
  assert.equal(bossPhaseFor(6, 10), 2);
  assert.equal(bossPhaseFor(4, 10), 2);
  assert.equal(bossPhaseFor(3, 10), 3);
});

test("bosses rotate through the roster with their own rules", () => {
  const kinds = [5, 10, 15, 20, 25, 30].map((stage) => generateStage(stage, mulberry32(stage)).bossKind);
  assert.deepEqual(kinds, ["eye", "maw", "angler", "shark", "vault", "collector"]);
  for (const stage of [5, 10, 15, 20, 25, 30]) {
    const s = generateStage(stage, mulberry32(stage));
    assert.ok(s.boss);
    assert.ok(s.bossName && s.bossRule, `stage ${stage} boss identity`);
    assert.ok(s.wards.length > 0, `stage ${stage} ward objective`);
    const eye = s.pegs.find((p) => p.type === "warden");
    const late = Math.max(0, Math.floor((stage - 13) / 2)) + Math.max(0, Math.floor((stage - 21) / 3));
    const baseHp = 5 + Math.floor(stage / 5) + late;
    assert.equal(eye.hp, baseHp, `stage ${stage} boss hp`);
    assert.equal(eye.maxHp, baseHp);
    assert.equal(eye.phase, 1);
    assert.equal(s.bossT, 0);
    if (s.bossKind === "eye") {
      assert.equal(eye.sweepAxis, "x");
      assert.ok(eye.sweepAmp > 0 && eye.sweepMax > eye.sweepAmp, "the House slides with a wider phase sweep");
      assert.ok(s.pegs.filter((p) => p.type === "ward").every((p) => p.hp === 2), "hardened wards");
      assert.ok(/slides/i.test(s.bossRule));
      assert.equal(s.bossReserve.length, 0);
    } else if (s.bossKind === "shark") {
      assert.equal(eye.sweepAxis, "y");
      assert.ok(eye.sweepAmp > 0 && eye.sweepMax > eye.sweepAmp, "the Shark circles vertically");
      assert.equal(s.payout, 0.9);
      assert.ok(/circles/i.test(s.bossRule));
      assert.equal(s.bossReserve.length, 4);
    } else {
      assert.equal(eye.sweepAmp, 0);
    }
    if (s.bossKind === "maw") {
      assert.ok(s.sealGate, "maw seals the gate");
      assert.ok(/re-deals/i.test(s.bossRule));
      assert.equal(s.bossReserve.length, 4);
    }
    if (s.bossKind === "angler") {
      assert.ok(s.payout < 1, "angler dims payouts");
      assert.ok(/skims/i.test(s.bossRule));
      assert.equal(s.bossReserve.length, 0);
    }
    if (s.bossKind === "vault") {
      assert.ok(/shielded/i.test(s.bossRule));
      assert.equal(s.bossReserve.length, 4);
    }
    if (s.bossKind === "collector") {
      assert.equal(s.payout, 0.85);
      assert.ok(/updraft/i.test(s.bossRule));
      assert.equal(s.bossReserve.length, 4);
    }
  }
});

test("boss drafts are luckier", () => {
  const value = (cards) => cards.reduce((sum, c) => sum + (c.rarity === "epic" ? 3 : c.rarity === "rare" ? 2 : 1), 0);
  let plain = 0;
  let lucky = 0;
  for (let seed = 0; seed < 120; seed += 1) {
    const run = { mods: baseMods(), owned: new Map() };
    plain += value(draft(run, mulberry32(seed)));
    lucky += value(draft(run, mulberry32(seed), 2));
  }
  assert.ok(lucky > plain, `lucky ${lucky} vs plain ${plain}`);
});

test("rerolls never repeat the previous hand", () => {
  for (let seed = 0; seed < 300; seed += 1) {
    const run = { mods: baseMods(), owned: new Map() };
    const rng = mulberry32(seed * 17 + 3);
    const hand = draft(run, rng);
    const before = hand.map((c) => c.id);
    const next = draft(run, rng, 0, before);
    assert.equal(next.length, 3);
    for (const card of next) assert.ok(!before.includes(card.id), `seed ${seed}: repeated ${card.id}`);
  }
});

test("physics replays deterministically with no stray Math.random", () => {
  const a = generateStage(6, mulberry32(7), { forceAnomaly: null });
  const b = generateStage(6, mulberry32(7), { forceAnomaly: null });
  const ba = createBall(0.3, BOARD.maxY - 0.4, { vx: 0.2, vy: -1.2 });
  const bb = createBall(0.3, BOARD.maxY - 0.4, { vx: 0.2, vy: -1.2 });
  const mods = baseMods();
  for (let i = 0; i < 900; i += 1) {
    stepBall(ba, a.pegs, 1 / 120, mods, () => {});
    stepBall(bb, b.pegs, 1 / 120, mods, () => {});
  }
  assert.equal(ba.alive, bb.alive);
  assert.ok(Math.abs(ba.x - bb.x) < 1e-9 && Math.abs(ba.y - bb.y) < 1e-9, "trajectories diverged");
});

test("new epic power-ups apply their modifiers and High Roller boosts triples", () => {
  const run = { mods: baseMods(), owned: new Map() };
  applyUpgrade(run, byId("bombard"));
  assert.equal(run.mods.bombDrop, 0.25);
  applyUpgrade(run, byId("secondwind"));
  assert.equal(run.mods.secondWind, true);
  applyUpgrade(run, byId("slots"));
  assert.equal(run.mods.slotBoost, 5);
  const triple = { reels: [], match: SLOT_SYMBOLS.find((x) => x.id === "bell"), count: 3 };
  assert.ok(slotPayText(triple, 5, 5).includes("×5"));
  assert.ok(slotPayText(triple, 5).includes("×3"));
  applyUpgrade(run, byId("pairup"));
  assert.equal(run.mods.pairBoost, 1);
  applyUpgrade(run, byId("blast"));
  assert.equal(run.mods.blast, 1);
  applyUpgrade(run, byId("wardchain"));
  assert.equal(run.mods.wardChain, 1);
  const pair = { reels: [], match: SLOT_SYMBOLS.find((x) => x.id === "bell"), count: 2 };
  assert.ok(slotPayText(pair, 5, 3, 2).includes("×2"));
  applyUpgrade(run, byId("triple"));
  assert.equal(run.mods.tripleShot, true);
});

test("drop plans pre-roll 1, 2 or 3 lanes and Triple Shot overrides Twin", () => {
  const none = baseMods();
  const single = rollDropPlan(() => 0.9, none, null);
  assert.equal(single.count, 1);
  assert.equal(single.lanes.length, 1);
  assert.equal(single.lanes[0].dx, 0);
  const twinAnomaly = rollDropPlan(() => 0.9, none, { twin: true });
  assert.equal(twinAnomaly.count, 2);
  assert.ok(twinAnomaly.lanes[0].vx < 0 && twinAnomaly.lanes[1].vx > 0, "twin lanes fan out");
  const split = rollDropPlan(() => 0.05, { ...none, multiball: 0.2 }, null);
  assert.equal(split.count, 2);
  const triple = rollDropPlan(() => 0.9, { ...none, tripleShot: true, multiball: 1 }, { twin: true });
  assert.equal(triple.count, 3);
  assert.equal(triple.lanes.length, 3);
  assert.ok(triple.lanes[0].dx < 0 && triple.lanes[1].dx === 0 && triple.lanes[2].dx > 0);
  const spawns = laneSpawns(1.5, triple);
  assert.equal(spawns.length, 3);
  assert.equal(spawns[1].x, 1.5);
  assert.ok(spawns[0].x < spawns[1].x && spawns[2].x > spawns[1].x);
});

test("draft runs dry only when every force is maxed", () => {
  const run = { mods: baseMods(), owned: new Map(UPGRADES.map((u) => [u.id, u.max])) };
  assert.equal(draft(run, mulberry32(1)).length, 0);
});

test("anomalies are deterministic, stage-gated and boss-safe", () => {
  const a = generateStage(7, mulberry32(4242));
  const b = generateStage(7, mulberry32(4242));
  assert.equal(a.anomaly?.id ?? null, b.anomaly?.id ?? null);
  assert.equal(a.pegs.length, b.pegs.length);

  for (let seed = 0; seed < 200; seed += 1) {
    assert.equal(rollAnomaly(1, mulberry32(seed)), null, "stage 1 has no anomaly");
    assert.ok(rollAnomaly(2, mulberry32(seed)), "every stage 2+ table gets a twist");
    const bossAnomaly = rollAnomaly(10, mulberry32(seed), { boss: true });
    assert.ok(bossAnomaly && bossAnomaly.boss, `${bossAnomaly?.id} must be boss-safe`);
  }
  const seen = new Set();
  for (let seed = 0; seed < 500; seed += 1) {
    const anomaly = rollAnomaly(6, mulberry32(seed));
    if (anomaly) seen.add(anomaly.id);
  }
  assert.equal(seen.size, ANOMALIES.length, `all anomalies reachable, saw ${[...seen]}`);
});

test("each anomaly applies exactly its declared rule", () => {
  const base = generateStage(6, mulberry32(31), { forceAnomaly: null });
  const sameBoard = (s) => s.pegs.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.type},${p.hp}`).join("|");
  const byId = (id) => ANOMALIES.find((a) => a.id === id);
  const crystals = (s) => s.pegs.filter((p) => p.type === "crystal").length;

  const bloom = generateStage(6, mulberry32(31), { forceAnomaly: byId("crystal-bloom") });
  assert.equal(crystals(bloom), crystals(base) + byId("crystal-bloom").crystalBonus);
  assert.equal(wardsLeft(bloom), wardsLeft(base));

  const baseWardHp = base.wards.find((p) => p.type === "ward").hp;
  const surge = generateStage(6, mulberry32(31), { forceAnomaly: byId("ward-surge") });
  for (const ward of surge.wards.filter((p) => p.type === "ward")) {
    assert.equal(ward.hp, baseWardHp + 1, "stage 6 ward gains the surge hp");
  }
  assert.ok(surge.wards.length > 0);

  const hollow = generateStage(6, mulberry32(31), { forceAnomaly: byId("hollow-vault") });
  assert.ok(hollow.pegs.length < base.pegs.length && hollow.pegs.length >= 24);
  assert.ok(wardsLeft(hollow) > 0);

  const dense = generateStage(6, mulberry32(31), { forceAnomaly: byId("dense-vault") });
  assert.ok(dense.pegs.length > base.pegs.length);

  // Run-level anomalies must not touch the board at all.
  assert.equal(sameBoard(generateStage(6, mulberry32(31), { forceAnomaly: byId("comet-rain") })), sameBoard(base));
  assert.equal(sameBoard(generateStage(6, mulberry32(31), { forceAnomaly: byId("twin-moons") })), sameBoard(base));
});

test("souvenirs unlock once, grant their skin and survive the save", () => {
  const save = freshSave();
  assert.equal(save.skins.selected, "ember");
  assert.ok(unlock(save, "first-jackpot"));
  assert.equal(unlock(save, "first-jackpot"), null, "unlocks are idempotent");
  assert.ok(save.skins.unlocked.includes("rose"));
  assert.equal(cycleSkin(save).id, "rose");
  assert.equal(save.skins.selected, "rose");
  assert.equal(ACHIEVEMENTS.length, 12);

  // Hostile or stale save data falls back to Ember and known ids only.
  const store = new Map();
  store.getItem = () => JSON.stringify({
    skins: { unlocked: ["ember", "nope", "azure"], selected: "nope" },
    achievements: { "first-jackpot": true, hacked: true },
  });
  const loaded = loadSave(store);
  assert.deepEqual(loaded.skins.unlocked, ["ember", "azure"]);
  assert.equal(loaded.skins.selected, "ember");
  assert.ok(loaded.achievements["first-jackpot"]);
  assert.equal(loaded.achievements.hacked, undefined);
  const settingsStore = new Map();
  settingsStore.getItem = () => JSON.stringify({ settings: { musicVolume: 5, sfxVolume: -2, shake: false }, tutorialDone: 1 });
  const loadedSettings = loadSave(settingsStore);
  assert.equal(loadedSettings.settings.musicVolume, 1);
  assert.equal(loadedSettings.settings.sfxVolume, 0);
  assert.equal(loadedSettings.settings.shake, false);
  assert.equal(loadedSettings.tutorialDone, true);
});

test("every upgrade has a valid 16x16 pixel sigil", () => {
  for (const upgrade of UPGRADES) {
    assert.ok(ICONS[upgrade.id], `missing icon for ${upgrade.id}`);
    const rows = iconGrid(upgrade.id);
    assert.equal(rows.length, SIZE, `${upgrade.id} height`);
    for (const row of rows) {
      assert.equal(row.length, SIZE, `${upgrade.id} row width`);
      for (const ch of row) assert.ok(ch === "." || PALETTE[ch], `bad colour ${ch} in ${upgrade.id}`);
    }
  }
});

test("lucky clovers appear from stage 3 and never displace wards", () => {
  for (const stage of [1, 2]) {
    const s = generateStage(stage, mulberry32(stage));
    assert.equal(s.pegs.filter((p) => p.type === "lucky").length, 0, `stage ${stage} has no clover`);
  }
  for (let stage = 3; stage <= 15; stage += 1) {
    const s = generateStage(stage, mulberry32(stage * 7));
    assert.ok(s.pegs.some((p) => p.type === "lucky"), `stage ${stage} clover`);
    assert.ok(s.wards.length > 0, `stage ${stage} wards`);
    if (stage % 5 !== 0) assert.equal(s.wards.length, Math.min(5, 2 + Math.floor(stage / 5)), `stage ${stage} ward count`);
  }
});

test("meta perks, daily rules and house rules stay deterministic and safe", () => {
  assert.ok(PERK_TOTAL_COST >= 600 && PERK_TOTAL_COST <= 1000, `shop total ${PERK_TOTAL_COST}`);
  assert.equal(dailyRuleFor("2026-12-27").id, dailyRuleFor("2026-12-27").id);
  const seen = new Set();
  for (let day = 1; day <= 31; day += 1) seen.add(dailyRuleFor(`2026-12-${String(day).padStart(2, "0")}`).id);
  assert.equal(seen.size, DAILY_RULES.length, "all daily rules rotate through a month");
  const mods = baseMods({ gate: 2, boost: 2, spark: 2 });
  assert.equal(mods.gateBonus, 2);
  assert.ok(Math.abs(mods.jackpotGain - 1.16) < 1e-9);
  assert.equal(mods.feverAt, 2);

  const store = new Map();
  store.getItem = () => JSON.stringify({
    houseRules: 9, houseUnlocked: 2,
    daily: { history: [{ date: "2026-12-26", score: 1200 }, { date: "bad", score: 5 }, { date: "2026-12-27", score: 3400 }] },
  });
  const loaded = loadSave(store);
  assert.equal(loaded.houseUnlocked, 2);
  assert.equal(loaded.houseRules, 2);
  assert.equal(loaded.daily.history.length, 2);
  assert.equal(loaded.daily.history[1].score, 3400);

  const save = freshSave();
  bankRun(save, { score: 500, stage: 1, daily: true, dailyDate: "2026-12-26", dust: 0 });
  bankRun(save, { score: 900, stage: 1, daily: true, dailyDate: "2026-12-27", dust: 0 });
  bankRun(save, { score: 300, stage: 1, daily: true, dailyDate: "2026-12-27", dust: 0 });
  assert.equal(save.daily.history.length, 2);
  assert.equal(save.daily.history[1].score, 900, "same-day daily keeps its best");
});

test("daily streaks count consecutive days and reset on a gap", () => {
  const save = freshSave();
  bankRun(save, { score: 100, stage: 1, daily: true, dailyDate: "2026-12-18", dust: 0 });
  assert.equal(save.daily.streak, 1);
  bankRun(save, { score: 200, stage: 1, daily: true, dailyDate: "2026-12-19", dust: 0 });
  assert.equal(save.daily.streak, 2);
  bankRun(save, { score: 300, stage: 1, daily: true, dailyDate: "2026-12-19", dust: 0 });
  assert.equal(save.daily.streak, 2, "same day does not double");
  bankRun(save, { score: 400, stage: 1, daily: true, dailyDate: "2026-12-21", dust: 0 });
  assert.equal(save.daily.streak, 1, "a skipped day resets");
  bankRun(save, { score: 500, stage: 1, daily: true, dailyDate: "2027-01-01", dust: 0 });
  assert.equal(save.daily.streak, 1);
  bankRun(save, { score: 600, stage: 1, daily: true, dailyDate: "2027-01-02", dust: 0 });
  assert.equal(save.daily.streak, 2, "year boundary still consecutive");
});

test("meta save banks runs, buys perks and survives corruption", () => {
  const save = freshSave();
  const earned = runDust({ score: 5000, stage: 4 });
  assert.equal(earned, 12);
  assert.equal(runDust({ score: 0, stage: 1 }), 6);
  assert.equal(runDust({ score: 999999999, stage: 99 }), 45, "chips per run are capped");
  const { dust, record } = bankRun(save, { score: 5000, stage: 4, bestCombo: 3.5, dust: earned });
  assert.equal(dust, earned);
  assert.ok(record);
  assert.equal(save.bestScore, 5000);
  assert.equal(save.bestStage, 4);
  save.stardust = 100;
  const cost = perkCost(save, "core");
  assert.ok(buyPerk(save, "core"));
  assert.equal(save.perks.core, 1);
  assert.equal(save.stardust, 100 - cost);

  // Daily bests are separate from the all-time best and never go down.
  bankRun(save, { score: 1234, stage: 2, daily: true, dailyDate: "2026-12-20", dust: 0 });
  assert.equal(save.daily.best, 1234);
  assert.equal(save.daily.date, "2026-12-20");
  assert.equal(save.bestScore, 5000);
  bankRun(save, { score: 900, stage: 1, daily: true, dailyDate: "2026-12-20", dust: 0 });
  assert.equal(save.daily.best, 1234);

  const store = new Map();
  store.getItem = () => "{ not json";
  const corrupt = loadSave(store);
  assert.equal(corrupt.bestScore, 0);
  assert.equal(corrupt.perks.core, 0);
});

test("the combo ladder descends and every bounty pays its declared effect", () => {
  assert.equal(comboTier(1), null);
  assert.equal(comboTier(1.9), null);
  assert.equal(comboTier(2).name, "WARM");
  assert.equal(comboTier(4.5).name, "GREAT");
  assert.equal(comboTier(99).name, "ABYSSAL");
  for (let i = 1; i < COMBO_TIERS.length; i += 1) {
    assert.ok(COMBO_TIERS[i - 1].at > COMBO_TIERS[i].at, "the ladder runs brightest first");
  }

  const run = () => ({ comets: 0, score: 0, jackpot: 0, nudges: 0, mods: { nudgeMax: 0 } });
  const byId = (id) => BOUNTIES.find((b) => b.id === id);
  const s = run();
  byId("cherry").apply(s, 3);
  assert.equal(s.comets, 1);
  byId("bell").apply(s, 3);
  assert.equal(s.score, 2850);
  assert.equal(slotDud(5), 1800);
  assert.equal(jackpotBase(10), 5400);
  byId("lemon").apply(s, 3);
  assert.equal(s.nudges, 1);
  byId("clover").apply(s, 3);
  assert.equal(s.comets, 1, "clover feeds jackpot, not pearls");
  assert.equal(s.jackpot, 10);
  byId("diamond").apply(s, 3);
  assert.equal(s.jackpot, 25);
  byId("bar").apply(s, 3);
  assert.equal(s.mods.nudgeMax, 1);
  assert.equal(s.nudges, 2);
  // The slot has no pot or heat table any more: every bounty maps to scoring.
  assert.deepEqual(BOUNTIES.map((b) => b.id), ["cherry", "bell", "lemon", "clover", "diamond", "bar"]);

  // The stage slot only shows table symbols, and its match count is real.
  const seen = new Set();
  let triples = 0;
  const rng = mulberry32(7);
  for (let i = 0; i < 1200; i += 1) {
    const slot = rollSlot(rng);
    assert.equal(slot.reels.length, 3);
    for (const reel of slot.reels) assert.ok(SLOT_SYMBOLS.includes(reel));
    if (slot.match) {
      assert.equal(slot.reels.filter((r) => r.id === slot.match.id).length, slot.count);
      assert.ok(slot.count >= 2);
      seen.add(slot.match.id);
    } else {
      assert.equal(new Set(slot.reels.map((r) => r.id)).size, 3, "no pair means three different symbols");
    }
    if (slot.count === 3) triples += 1;
    assert.ok(slotPayText(slot, 3).length > 0);
  }
  assert.ok(triples > 0, "triples happen");
  assert.ok(seen.size >= 4, "most symbols can pair");
  // Every reel has classic slot art and a readable name for the payout line.
  for (const symbol of SLOT_SYMBOLS) {
    assert.ok(symbol.art, `${symbol.id} art`);
    assert.ok(symbol.name, `${symbol.id} name`);
  }
  const triple = { reels: [], match: SLOT_SYMBOLS[0], count: 3 };
  assert.ok(slotPayText(triple, 2).includes(SLOT_SYMBOLS[0].name));
  assert.ok(slotPayText(triple, 2).includes("TRIPLE"));
  const seven = { reels: [], match: SLOT_SYMBOLS.find((x) => x.id === "jackpot"), count: 2 };
  assert.ok(slotPayText(seven, 2).includes("+12%"));
  // Seeded spins are deterministic.
  const ids = (slot) => slot.reels.map((r) => r.id).join(",");
  assert.equal(ids(rollSlot(mulberry32(7))), ids(rollSlot(mulberry32(7))));
});

test("worlds group stages in fives and saved progress unlocks the next area", () => {
  assert.equal(STAGES_PER_WORLD, 5);
  assert.equal(WORLDS.length, 6);
  assert.equal(worldForStage(1).name, "Brass Lobby");
  assert.equal(worldForStage(5).name, "Brass Lobby");
  assert.equal(worldForStage(6).name, "Emerald Room");
  assert.equal(stageStep(5), 5);
  assert.equal(stageStep(6), 1);
  assert.ok(isWorldBoss(5));
  assert.ok(!isWorldBoss(6));
  assert.equal(headStartPicks(1), 0);
  assert.equal(headStartPicks(3), 4);
  assert.equal(headStartPicks(6), 8);

  // A world shares one room theme, and its last stage is the boss table.
  const a = generateStage(3, mulberry32(42));
  const b = generateStage(4, mulberry32(42));
  assert.equal(a.world, 1);
  assert.equal(a.theme, b.theme, "all tables in a world share the room");
  assert.equal(generateStage(7, mulberry32(42)).world, 2);
  assert.notEqual(generateStage(7, mulberry32(42)).theme, a.theme);
  assert.ok(generateStage(5, mulberry32(1)).boss);

  // Save progression: clearing a boss unlocks and selects the next area.
  const save = freshSave();
  assert.equal(save.world, 1);
  assert.equal(save.worldUnlocked, 1);
  assert.equal(unlockWorld(save, 1).name, "Emerald Room");
  assert.equal(save.worldUnlocked, 2);
  assert.equal(save.world, 2);
  assert.equal(unlockWorld(save, 1), null, "re-clearing an old boss never re-unlocks");
  assert.equal(cycleWorld(save), 1);
  assert.equal(save.world, 1);

  // Hostile saves cannot select a locked area.
  const store = new Map();
  store.getItem = () => JSON.stringify({ world: 99, worldUnlocked: 99 });
  const loaded = loadSave(store);
  assert.equal(loaded.worldUnlocked, WORLDS.length);
  assert.equal(loaded.world, WORLDS.length);
  const weird = new Map();
  weird.getItem = () => JSON.stringify({ world: 5, worldUnlocked: 2 });
  assert.equal(loadSave(weird).world, 2);
});

console.log(`\n${passed} checks passed${process.exitCode ? " (with failures)" : ""}`);
