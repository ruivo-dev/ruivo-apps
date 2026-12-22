// Deterministic fixtures for combat frame data and every Ink Crane phase
// transition. Pure ESM, no DOM: run with
//   node --experimental-default-type=module -e "import('./apps/kagami/js/combat/fixtures.js').then(m => console.log(JSON.stringify(m.runAll(), null, 2)))"

import { Player, FRAME_DATA, PARRY_FRAMES, DASH_IFRAME, DASH_CHARGES, DASH_RECHARGE, RIPOSTE_BONUS } from './player.js';
import { InputBuffer } from './input.js';
import { ComboTracker } from './combo.js';
import { InkCrane, InkArena } from './ink-crane.js';
import { Enemy, ENEMY_TYPES } from './enemy.js';
import { Encounter } from './encounter.js';
import { TalismanSystem } from './talismans.js';
import { Boss } from './boss.js';
import { MemoryBuild, draftChoices } from './memories.js';
import { buildWavePlan, WaveDirector } from './waves.js';
import { Rng } from '../entities/rng.js';

const DT = 1 / 60;

function makeWorld() {
  return {
    layer: 'living',
    bounds: { minX: -300, minY: -300, maxX: 300, maxY: 300 },
    solidAt: () => false,
    enemies: [],
    arena: null,
    hooks: {},
    progress: { petals: 12, charms: ['moonthread'] },
    flip() {
      this.layer = this.layer === 'living' ? 'reflection' : 'living';
      return true;
    },
  };
}

function makeInput() {
  return new InputBuffer({ buffer: 0.14 });
}

function stepPlayer(p, input, world, n, combo = null) {
  for (let i = 0; i < n; i++) {
    input.tick(DT);
    p.update(DT, input, world);
    if (combo) combo.update(DT);
  }
}

// --- frame data -----------------------------------------------------------
export function frameDataFixtures() {
  const out = [];

  // 1. Light chain cancels at the active end into the next link.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    input.press('light');
    stepPlayer(p, input, world, 1);
    const first = p.attackName;
    // press light again during the swing: it is buffered for the chain
    stepPlayer(p, input, world, 5);
    input.press('light');
    stepPlayer(p, input, world, 10);
    out.push({
      name: 'light1 chains into light2 at the active-end cancel window',
      pass: first === 'light1' && p.attackName === 'light2',
      detail: { first, now: p.attackName },
    });
  }

  // 2. The 4th light is the launch finisher and has no chain.
  {
    const A = FRAME_DATA.light4;
    out.push({
      name: 'light4 is the launch finisher with no chain',
      pass: A.launch === true && A.finisher === true && !A.chain,
      detail: { launch: A.launch, chain: A.chain ?? null },
    });
  }

  // 3. Dash i-frames exist only in the early part of the dash, never the tail.
  {
    const results = [];
    for (const frames of [0, Math.floor((DASH_IFRAME[0] + DASH_IFRAME[1]) / 2), DASH_IFRAME[1] + 1]) {
      const world = makeWorld();
      const p = new Player(world);
      const input = makeInput();
      input.press('dash');
      stepPlayer(p, input, world, 1);
      stepPlayer(p, input, world, frames);
      const res = p.hurt(5, p.x + 10, p.y, { melee: true });
      results.push({ frames, res });
    }
    out.push({
      name: 'dash i-frames only early (hit at the start and tail lands)',
      pass: results[0].res !== 'dodge' && results[1].res === 'dodge' && results[2].res !== 'dodge',
      detail: results,
    });
  }

  // 4. Parry has exactly a 10-frame perfect window; after it, a held parry blocks.
  {
    const inside = (() => {
      const world = makeWorld();
      const p = new Player(world);
      const input = makeInput();
      input.press('parry');
      stepPlayer(p, input, world, 1);
      stepPlayer(p, input, world, Math.floor(PARRY_FRAMES / 2));
      return p.hurt(6, p.x + 10, p.y, { melee: true });
    })();
    const late = (() => {
      const world = makeWorld();
      const p = new Player(world);
      const input = makeInput();
      input.hold('parry', true);
      input.press('parry');
      stepPlayer(p, input, world, 1);
      stepPlayer(p, input, world, PARRY_FRAMES + 3);
      return p.hurt(6, p.x + 10, p.y, { melee: true });
    })();
    out.push({
      name: 'parry: perfect inside 10 frames, block after',
      pass: inside === 'parry' && late === 'block',
      detail: { inside, late },
    });
  }

  // 5. Heavy is a guard break with more posture damage than a light.
  {
    out.push({
      name: 'heavy is a guard break with big posture damage',
      pass: FRAME_DATA.heavy.guardBreak === true && FRAME_DATA.heavy.posture > FRAME_DATA.light1.posture * 3,
      detail: { heavy: FRAME_DATA.heavy.posture, light1: FRAME_DATA.light1.posture },
    });
  }

  // 6. Combo rank climbs D -> S and feeds Luster.
  {
    const c = new ComboTracker();
    const seen = [c.rank];
    for (let i = 0; i < 24; i++) {
      c.add(1);
      if (seen[seen.length - 1] !== c.rank) seen.push(c.rank);
    }
    out.push({
      name: 'combo rank climbs D->C->B->A->S and pays more Luster at S',
      pass: seen.join('') === 'DCBAS' && c.lusterPerHit() > 2,
      detail: { seen, perHit: c.lusterPerHit() },
    });
  }

  // 7. Death is a checkpoint: respawn keeps the world's progression object.
  {
    const world = makeWorld();
    const p = new Player(world);
    let respawned = 0;
    world.respawn = (pl) => {
      respawned++;
      pl.hp = pl.maxHp;
    };
    p.hp = 1;
    p.hurt(99, p.x + 5, p.y, {});
    stepPlayer(p, makeInput(), world, 140);
    out.push({
      name: 'death respawns at a checkpoint and keeps progression',
      pass: respawned === 1 && !p.dead && p.hp === p.maxHp && world.progress.petals === 12,
      detail: { respawned, hp: p.hp, petals: world.progress.petals },
    });
  }

  return out;
}

// --- boss -----------------------------------------------------------------
function runBossScript() {
  const world = makeWorld();
  const arena = new InkArena({ layer: 'living' });
  world.arena = arena;
  const boss = new InkCrane(world, { arena });
  const player = new Player(world);
  player.x = -30;
  player.y = 0;
  world.enemies.push(boss);
  world.player = player;

  const ctx = { player, world, token: true, encounter: null, clock: 0 };
  const step = (n) => {
    for (let i = 0; i < n; i++) boss.update(DT, ctx);
  };
  const trace = [];

  step(24); // clear spawn invulnerability
  const hit1 = boss.hurt(120, 0, player.x, player.y, { clock: 0 });
  trace.push({ at: 'phase0 hit', hp: boss.hp, phase: boss.phase, state: boss.phaseState, landed: hit1?.landed });
  step(6);
  const hit2 = boss.hurt(40, 0, player.x, player.y, { clock: 0 });
  trace.push({ at: 'cross 50%', hp: boss.hp, phase: boss.phase, state: boss.phaseState, landed: hit2?.landed, awaiting: boss.awaitingFlip });
  step(110); // through the 1.4 s transition
  trace.push({ at: 'after transition', phase: boss.phase, state: boss.phaseState, awaiting: boss.awaitingFlip });
  world.layer = 'reflection';
  boss.update(DT, ctx);
  trace.push({ at: 'after flip', state: boss.phaseState, vulnerable: boss.vulnerable > 0 });
  const before = boss.hp;
  const hit3 = boss.hurt(10, 0, player.x, player.y, { clock: 0 });
  trace.push({ at: 'damage in window', hp: boss.hp, dealt: before - boss.hp, landed: hit3?.landed });

  // Defeat sequence and the stage-gate event, exactly once.
  let gates = 0;
  let checkpoints = 0;
  world.hooks.stageClear = () => { gates++; };
  world.hooks.checkpoint = () => { checkpoints++; };
  boss.feel = { request() {}, bannerText() {}, word() {}, hooks: world.hooks };
  boss.hp = 4;
  boss.invulnT = 0;
  boss.hurt(10, 0, player.x, player.y, { clock: 0 });
  step(180);
  trace.push({ at: 'defeat', defeated: boss.defeated, stage: boss.defeatStage, gates, checkpoints });
  return { trace, gates, checkpoints, arenaStrokes: arena.strokes.length };
}

export function bossFixtures() {
  const a = runBossScript();
  const b = runBossScript();
  const t = Object.fromEntries(a.trace.map((e) => [e.at, e]));
  const deterministic = JSON.stringify(a.trace) === JSON.stringify(b.trace);
  return [
    {
      name: 'phase 0 holds until the 50% threshold',
      pass: t['phase0 hit'].phase === 0 && t['phase0 hit'].state === 'active',
      detail: t['phase0 hit'],
    },
    {
      name: 'crossing 50% enters phase 1 and demands a flip',
      pass: t['cross 50%'].phase === 1 && t['cross 50%'].awaiting === true,
      detail: t['cross 50%'],
    },
    {
      name: 'the flip opens the vulnerability window',
      pass: t['after flip'].state === 'active' && t['after flip'].vulnerable === true,
      detail: t['after flip'],
    },
    {
      name: 'damage in the window is boosted (x1.5)',
      pass: t['damage in window'].landed === true && t['damage in window'].dealt === 15,
      detail: t['damage in window'],
    },
    {
      name: 'defeat runs the sequence and fires the stage gate once',
      pass: t.defeat.defeated === true && t.defeat.gates === 1 && t.defeat.checkpoints === 1,
      detail: t.defeat,
    },
    {
      name: 'the same seed and inputs replay identically',
      pass: deterministic,
      detail: { deterministic },
    },
  ];
}

// --- forms, mirror cancel and execution (KG-038 / KG-041) ------------------
export function formFixtures() {
  const out = [];
  const step1 = (p, input, world, n = 1, combo = null) => stepPlayer(p, input, world, n, combo);

  // 1. Sakura is the living form, Ink the reflection, and a flip swaps them.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    const first = p.form;
    world.layer = 'reflection';
    step1(p, input, world, 1);
    const second = p.form;
    out.push({
      name: 'flip swaps Sakura Blade for Ink Chain',
      pass: first === 'sakura' && second === 'ink',
      detail: { first, second },
    });
  }

  // 2. The Sakura chain runs four links and ends in the launch finisher.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    const seen = new Set();
    for (let press = 0; press < 4; press++) {
      input.press('light');
      for (let i = 0; i < 8; i++) {
        step1(p, input, world, 1);
        if (p.attackName) seen.add(p.attackName);
      }
    }
    for (let i = 0; i < 40; i++) {
      step1(p, input, world, 1);
      if (p.attackName) seen.add(p.attackName);
    }
    out.push({
      name: 'Sakura Blade reaches its 4-hit launch finisher',
      pass: seen.has('light4') && seen.has('light1') && !seen.has('light5'),
      detail: { seen: [...seen] },
    });
  }

  // 3. The Ink chain is three swings ending in a slam.
  {
    const world = makeWorld();
    world.layer = 'reflection';
    const p = new Player(world);
    const input = makeInput();
    const seen = new Set();
    for (let press = 0; press < 3; press++) {
      input.press('light');
      for (let i = 0; i < 11; i++) {
        step1(p, input, world, 1);
        if (p.attackName) seen.add(p.attackName);
      }
    }
    out.push({
      name: 'Ink Chain reaches its 3-swing slam',
      pass: seen.has('ink1') && seen.has('ink3') && !seen.has('light1'),
      detail: { seen: [...seen] },
    });
  }

  // 4. Mirror cancel: flipping after the active frames opens the window.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    input.press('light');
    step1(p, input, world, 1);
    step1(p, input, world, 9); // past startup + active
    const before = p.mirrorWindow;
    input.press('flip');
    step1(p, input, world, 1);
    out.push({
      name: 'mirror cancel: flip after active frames opens a damage window',
      pass: before === 0 && p.state === 'flip' && p.mirrorWindow > 0 && p.mirrorCancel === true,
      detail: { before, after: p.mirrorWindow, state: p.state },
    });
  }

  // 5. Flip-through marks a foe, and the mark favours the other form.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    const foe = new Enemy(ENEMY_TYPES.chochin, world, { x: p.x + 10, y: p.y });
    foe.alert = 3;
    world.enemies.push(foe);
    input.press('flip');
    step1(p, input, world, 5);
    out.push({
      name: 'flipping through a foe marks it for the other form',
      pass: foe.mirrorMark > 0 && foe.mirrorMarkBy === 'sakura',
      detail: { mark: Math.round(foe.mirrorMark * 100) / 100, by: foe.mirrorMarkBy },
    });
  }

  // 6. Charged iai: holding heavy charges, releasing fires the big cut.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    input.hold('heavy', true);
    input.press('heavy');
    step1(p, input, world, 1);
    const charging = p.attackName;
    step1(p, input, world, 20);
    input.hold('heavy', false);
    step1(p, input, world, 2);
    out.push({
      name: 'charged iai: hold heavy, release the big cut',
      pass: charging === 'iaiCharge' && p.attackName === 'iai' && p.chargeK > 0.5,
      detail: { charging, now: p.attackName, charge: Math.round(p.chargeK * 100) / 100 },
    });
  }

  // 7. The ink yank drags a distant foe into reach.
  {
    const world = makeWorld();
    world.layer = 'reflection';
    const p = new Player(world);
    p.x = 0;
    p.y = 0;
    p.dirX = 1;
    p.dirY = 0;
    const input = makeInput();
    const foe = new Enemy(ENEMY_TYPES.kasa, world, { x: 80, y: 0 });
    world.enemies.push(foe);
    input.hold('heavy', true);
    input.press('heavy');
    step1(p, input, world, 1);
    step1(p, input, world, 12);
    input.hold('heavy', false);
    step1(p, input, world, 6);
    const dist = Math.hypot(foe.x - p.x, foe.y - p.y);
    out.push({
      name: 'the ink yank pulls a far foe into reach',
      pass: dist < 60,
      detail: { dist: Math.round(dist) },
    });
  }

  // 8. A heavy beside a staggered foe becomes an execution that heals.
  {
    const world = makeWorld();
    const p = new Player(world);
    p.hp = p.maxHp - 20;
    const input = makeInput();
    const foe = new Enemy(ENEMY_TYPES.chochin, world, { x: p.x + 20, y: p.y });
    foe.alert = 3;
    foe.stagger(2);
    world.enemies.push(foe);
    p.dirX = 1;
    p.dirY = 0;
    input.press('heavy');
    step1(p, input, world, 1);
    const started = p.state === 'execute';
    const hp0 = p.hp;
    step1(p, input, world, 12);
    out.push({
      name: 'execution: heavy on a staggered foe cuts in and heals',
      pass: started && p.hp > hp0 && foe.dead,
      detail: { started, hp0, hp: p.hp, dead: foe.dead },
    });
  }

  // 9. Rank S opens a 12-second Bloom; taking a hit drops the rank.
  {
    const c = new ComboTracker();
    for (let i = 0; i < 24; i++) c.add(1);
    const atS = c.rank === 'S' && c.bloomActive && c.bloomTotal >= 12;
    c.drop(1);
    out.push({
      name: 'rank S opens the Bloom; a hit drops the rank',
      pass: atS && c.rank === 'A' && !c.bloomActive,
      detail: { atS, after: c.rank, bloom: c.bloomActive },
    });
  }

  return out;
}

// --- waves (KG-039) --------------------------------------------------------
export function waveFixtures() {
  const out = [];
  // 1. A room with no authored spawns still fields a fight.
  {
    const plan = buildWavePlan({ spawns: [] }, { regionId: 'shrine', rng: new Rng(7), roomIndex: 1 });
    const bodies = plan.waves.reduce((n, w) => n + w.spawns.length, 0);
    out.push({
      name: 'an empty combat room still spawns waves',
      pass: plan.waves.length >= 2 && bodies >= 2,
      detail: { waves: plan.waves.length, bodies },
    });
  }
  // 2. The director escalates to the final wave and then reports a clear.
  {
    const plan = buildWavePlan({ spawns: [] }, { regionId: 'sanctum', rng: new Rng(3), roomIndex: 0 });
    const spawned = [];
    let waves = 0;
    let cleared = 0;
    const d = new WaveDirector({
      plan,
      spawn: () => {
        const e = { dead: false };
        spawned.push(e);
        return e;
      },
      onWave: () => waves++,
      onClear: () => cleared++,
    });
    d.start();
    const alive = () => spawned.filter((e) => !e.dead).length;
    let killed = 0;
    for (let i = 0; i < 240 && !d.done; i++) {
      if (d.pending <= 0 && killed < spawned.length) {
        for (const e of spawned) e.dead = true;
        killed = spawned.length;
      }
      d.update(1 / 60, alive());
    }
    out.push({
      name: 'waves escalate and the last one clears the room',
      pass: waves === plan.waves.length && cleared === 1 && d.done,
      detail: { waves, of: plan.waves.length, cleared },
    });
  }
  // 3. The final wave carries an elite with a readable affix.
  {
    const plan = buildWavePlan({ spawns: [{ type: 'chochin', at: [2, 2] }, { type: 'kasa', at: [4, 4] }] }, { regionId: 'inkwell', rng: new Rng(5), roomIndex: 1 });
    const elites = plan.waves.flatMap((w) => w.spawns).filter((s) => s.elite);
    out.push({
      name: 'the final wave carries an elite with an affix',
      pass: elites.length >= 1 && Boolean(elites[0].affix),
      detail: { elites: elites.map((e) => e.affix) },
    });
  }
  return out;
}

// --- memories (KG-040) ----------------------------------------------------
export function memoryFixtures() {
  const out = [];
  // 1. A draft offers three, spread across tags.
  {
    const choices = draftChoices(new Rng(11), [], 3);
    const tags = new Set(choices.map((m) => m.tag));
    out.push({
      name: 'a draft offers 1 of 3 across different tags',
      pass: choices.length === 3 && tags.size === 3,
      detail: { choices: choices.map((m) => `${m.id}:${m.tag}`) },
    });
  }
  // 2. Three of a tag opens the capstone and folds its effect in.
  {
    const b = new MemoryBuild(['foxfire-edge', 'paper-storm', 'petal-dance']);
    out.push({
      name: 'three Petal memories open the Petal Storm capstone',
      pass: b.tagCount('petal') === 3 && b.capstone('petal') && (b.effects.killPetals ?? 0) >= 7,
      detail: { tags: b.tags, capstones: b.capstones, killPetals: b.effects.killPetals },
    });
  }
  // 3. A build survives JSON round-trip (the save format).
  {
    const b = new MemoryBuild(['mirror-heart', 'glass-step', 'second-moon', 'bell-toll']);
    const back = MemoryBuild.from(JSON.parse(JSON.stringify(b.ids)));
    out.push({
      name: 'a build round-trips through the save JSON',
      pass: back.ids.join(',') === b.ids.join(',') && back.capstone('mirror') === b.capstone('mirror'),
      detail: { ids: back.ids, capstones: back.capstones },
    });
  }
  return out;
}

// --- boss phases (KG-041) -------------------------------------------------
function makeBossTest() {
  const world = makeWorld();
  const attack = { id: 'ring', tw: 0.3, th: 0.1, tr: 0.3, reach: 30, dmg: 5, lunge: 0, w: 1 };
  const def = {
    id: 'test_boss', name: 'Test Boss', hp: 300, poise: 1e9, speed: 0, turn: 0.2,
    range: 90, spot: 400, radius: 14, height: 36, bw: 16, textTop: 40,
    chipCol: '#f2c14e', col: '#b8332f', combo: 1, attacks: [attack],
    phases: [
      { name: 'One', hpBelow: 1, attacks: [attack], prefer: 40, range: 90, transition: 0 },
      { name: 'Two', hpBelow: 0.6, attacks: [attack], prefer: 40, range: 90, transition: 0.4, requiresFlip: true, flipTo: 'reflection', flipWindow: 6 },
      { name: 'Three', hpBelow: 0.2, attacks: [attack], prefer: 40, range: 90, transition: 0.4, requiresParry: true, parryCount: 2, parryWindow: 6 },
    ],
  };
  const player = { x: 40, y: 0, z: 0, radius: 7, height: 20, dead: false, dirX: -1, dirY: 0, combo: null, hurt() { return 'dodge'; } };
  const boss = new Boss(def, world, { x: 0, y: 0 });
  const ctx = { player, world, token: true, encounter: null, clock: 0 };
  const step = (n) => { for (let i = 0; i < n; i++) boss.update(DT, ctx); };
  return { world, boss, step, player };
}

export function bossPhaseFixtures() {
  const out = [];
  {
    const { world, boss, step, player } = makeBossTest();
    step(24);
    boss.hurt(130, 0, player.x, player.y, { clock: 0 });
    const phase1 = { phase: boss.phase, flip: boss.awaitingFlip, state: boss.phaseState };
    step(40);
    world.layer = 'reflection';
    step(2);
    const opened = { active: boss.phaseState === 'active', vulnerable: boss.vulnerableNow };
    step(30);
    boss.hurt(80, 0, player.x, player.y, { clock: 0 });
    const phase2 = { phase: boss.phase, parry: boss.awaitingParry, state: boss.phaseState };
    step(40);
    const immune = boss.hurt(10, 0, player.x, player.y, { clock: 0 });
    boss.onPlayerParry(player);
    const half = boss.awaitingParry;
    boss.onPlayerParry(player);
    const done = { parry: boss.awaitingParry, vulnerable: boss.vulnerableNow };
    out.push({
      name: 'boss phase 2 demands a flip and opens when it comes',
      pass: phase1.flip === true && opened.active && opened.vulnerable,
      detail: { phase1, opened },
    });
    out.push({
      name: 'boss phase 3 demands two parries and then opens',
      pass: phase2.parry === true && immune.immune === true && half === true && done.parry === false && done.vulnerable,
      detail: { phase2, immune: immune.immune, half, done },
    });
  }
  return out;
}

// --- KAGAMI 3.0 combat law (KG-052 / KG-053) ------------------------------
export function combat3Fixtures() {
  const out = [];
  const step1 = (p, input, world, n = 1) => stepPlayer(p, input, world, n);

  // 1. Dash is two charges with a 0.22 s refill, not a chain counter.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    input.press('dash');
    step1(p, input, world, 1);
    const one = { state: p.state, charges: Math.round(p.dashCharges * 100) / 100 };
    step1(p, input, world, 12);
    p.dashCharges = 0;
    input.press('dash');
    step1(p, input, world, 1);
    const empty = { state: p.state };
    step1(p, input, world, Math.ceil(DASH_RECHARGE * 60) + 1);
    input.press('dash');
    step1(p, input, world, 1);
    const refilled = { state: p.state };
    out.push({
      name: `dash: ${DASH_CHARGES} charges, then a ${DASH_RECHARGE}s recharge`,
      pass: DASH_CHARGES === 2 && one.state === 'dash' && one.charges < 2 && empty.state !== 'dash' && refilled.state === 'dash',
      detail: { one, empty, refilled },
    });
  }

  // 2. Dash cancels attack recovery from its first frame.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    p.dirX = 1; p.dirY = 0;
    input.press('light');
    step1(p, input, world, 1);
    const A = FRAME_DATA.light1;
    step1(p, input, world, A.startup + A.active); // first recovery frames
    const before = { state: p.state, attack: p.attackName };
    input.press('dash');
    step1(p, input, world, 1);
    out.push({
      name: 'dash cancels attack recovery from frame 0',
      pass: before.state === 'attack' && p.state === 'dash',
      detail: { before, after: p.state },
    });
  }

  // 3. A buffered press is never eaten by hitstop: the input clock runs, the
  // world does not, and the press fires on the first legal frame.
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    input.press('light');
    for (let i = 0; i < 6; i++) input.tick(DT); // 0.1 s frozen
    step1(p, input, world, 1);
    const fired = { state: p.state, attack: p.attackName };
    const p2 = new Player(makeWorld());
    const stale = makeInput();
    stale.press('light');
    for (let i = 0; i < 12; i++) stale.tick(DT); // past the 0.15 s buffer
    step1(p2, stale, makeWorld(), 1);
    const expired = p2.state !== 'attack';
    out.push({
      name: 'a press survives hitstop and fires after it',
      pass: fired.state === 'attack' && fired.attack === 'light1' && expired,
      detail: { fired, expired },
    });
  }

  // 4. Parry: 0.12 s perfect window, then a block; the riposte pays x1.8.
  {
    const world = makeWorld();
    const p = new Player(world);
    p.state = 'parry';
    p.t = 6 / 60;
    const inside = p.hurt(6, p.x + 10, p.y, { melee: true });
    step1(p, makeInput(), world, Math.ceil(6 / 60 * 60));
    const input = makeInput();
    input.press('light');
    step1(p, input, world, 1);
    const riposte = { state: p.state, bonus: p.riposteBonus };
    const world2 = makeWorld();
    const q = new Player(world2);
    q.state = 'parry';
    q.t = 8 / 60;
    const late = q.hurt(6, q.x + 10, q.y, { melee: true });
    out.push({
      name: 'parry: 0.12 s window, then block; riposte x1.8',
      pass: PARRY_FRAMES === 7 && inside === 'parry' && late === 'block' && riposte.bonus === RIPOSTE_BONUS,
      detail: { frames: PARRY_FRAMES, inside, late, riposte },
    });
  }

  // 5. Every core yokai wind-up is readable: >= 0.4 s before the strike.
  {
    let worst = Infinity;
    let who = null;
    for (const def of Object.values(ENEMY_TYPES)) {
      for (const a of def.attacks) {
        if (a.tw < worst) { worst = a.tw; who = def.id + ':' + a.id; }
      }
    }
    out.push({
      name: 'every yokai attack winds up at least 0.4 s',
      pass: worst >= 0.4,
      detail: { worst: Math.round(worst * 100) / 100, who },
    });
  }

  // 6. Two melee tokens and one ranged; a third melee waits its turn.
  {
    const enc = new Encounter({ world: makeWorld(), rng: new Rng(3) });
    const a = enc.spawn('sumiNezumi', 0, 0);
    const b = enc.spawn('kasa', 0, 0);
    const c = enc.spawn('chochin', 0, 0);
    const slots = [enc.claim(a, 'melee'), enc.claim(b, 'melee'), enc.claim(c, 'melee')];
    a.state = 'wind'; b.state = 'wind'; // holders are actually mid-attack
    const blocked = enc.claim(c, 'melee');
    const ranged = enc.claim(c, 'ranged');
    out.push({
      name: 'two melee tokens plus one ranged; the third melee queues',
      pass: slots[0] === 0 && slots[1] === 1 && slots[2] === -1 && blocked === -1 && ranged === 0,
      detail: { slots, blocked, ranged },
    });
  }

  // 7. The eight archetypes exist, each with its own behaviour.
  {
    const ids = ['sumiNezumi', 'chochin', 'kasa', 'oniBrute', 'nue', 'koiSpirit', 'bellMonk', 'paperApparition'];
    const archetypes = new Set(ids.map((id) => ENEMY_TYPES[id]?.archetype));
    out.push({
      name: 'eight functional yokai archetypes',
      pass: ids.every((id) => !!ENEMY_TYPES[id]) && archetypes.size === 8,
      detail: { missing: ids.filter((id) => !ENEMY_TYPES[id]), archetypes: [...archetypes] },
    });
  }

  // 8. Active skills: cast on I, damage, cooldown, rank-up on duplicate.
  {
    const world = makeWorld();
    const foe = new Enemy(ENEMY_TYPES.kasa, world, { x: 12, y: 0 });
    world.enemies.push(foe);
    const p = new Player(world);
    const tal = new TalismanSystem({ player: p, encounter: null });
    p.talismans = tal;
    const build = new MemoryBuild(['petal-storm', 'petal-storm', 'chain-draw']);
    build.applyTo({ player: p });
    const hp0 = foe.hp;
    p.castSlot(0);
    step1(p, makeInput(), world, 8);
    const slot = p.talismans[0];
    out.push({
      name: 'active skill: I casts, hits, cools down, duplicate ranks up',
      pass: foe.hp < hp0 && p.memoryCooldowns['petal-storm'] > 0
        && p.actives[0]?.level === 2 && build.rankOf('petal-storm') === 2
        && slot?.name === 'Petal Storm' && slot?.ready === false,
      detail: {
        hp0, hp: foe.hp, cd: Math.round((p.memoryCooldowns['petal-storm'] || 0) * 10) / 10,
        level: p.actives[0]?.level, slot: slot && { name: slot.name, ready: slot.ready, mark: slot.mark },
      },
    });
  }

  // 9. Old passives still apply as passives, and equip no active slot.
  {
    const p = new Player(makeWorld());
    new MemoryBuild(['foxfire-edge', 'sakura-draw']).applyTo({ player: p });
    out.push({
      name: 'passive memories still work and take no skill slot',
      pass: p.fx('dashBurn') === 4 && p.fx('sakuraDmg') > 0 && p.actives.length === 0,
      detail: { dashBurn: p.fx('dashBurn'), sakuraDmg: p.fx('sakuraDmg'), actives: p.actives.length },
    });
  }

  // 10. A press during startup is buffered, not eaten: the next link starts on
  // the first legal recovery frame (the 0.15 s buffer).
  {
    const world = makeWorld();
    const p = new Player(world);
    const input = makeInput();
    input.press('light');
    step1(p, input, world, 1);
    input.press('light'); // early, during startup
    step1(p, input, world, 1);
    const A = FRAME_DATA.light1;
    const toRecovery = A.startup + A.active - 1;
    step1(p, input, world, toRecovery);
    out.push({
      name: 'a buffered light fires the next link on the first legal frame',
      pass: p.attackName === 'light2',
      detail: { attack: p.attackName, frames: toRecovery },
    });
  }

  // 11. Dash-attack is a wide two-beat slash: one button, two hits.
  {
    const world = makeWorld();
    const p = new Player(world);
    p.dirX = 1;
    p.dirY = 0;
    const foe = new Enemy(ENEMY_TYPES.oniBrute, world, { x: 26, y: 0 });
    foe.alert = 3;
    foe.stagger(3);
    world.enemies.push(foe);
    const input = makeInput();
    input.press('dash');
    step1(p, input, world, 1);
    input.press('light');
    let hits = 0;
    for (let i = 0; i < 22; i++) {
      const hp = foe.hp;
      step1(p, input, world, 1);
      if (foe.hp < hp) hits++;
    }
    out.push({
      name: 'dash-attack lands two beats',
      pass: hits >= 2,
      detail: { hits, attack: FRAME_DATA.sakuraDash.hitWindows.length },
    });
  }

  return out;
}

export function runAll() {
  const results = [
    ...frameDataFixtures(),
    ...bossFixtures(),
    ...formFixtures(),
    ...waveFixtures(),
    ...memoryFixtures(),
    ...bossPhaseFixtures(),
    ...combat3Fixtures(),
  ];
  const pass = results.every((r) => r.pass);
  return { pass, total: results.length, passed: results.filter((r) => r.pass).length, results };
}
