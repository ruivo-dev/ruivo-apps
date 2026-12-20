// Deterministic fixtures for combat frame data and every Ink Crane phase
// transition. Pure ESM, no DOM: run with
//   node --experimental-default-type=module -e "import('./apps/kagami/js/combat/fixtures.js').then(m => console.log(JSON.stringify(m.runAll(), null, 2)))"

import { Player, FRAME_DATA, PARRY_FRAMES, DASH_IFRAME } from './player.js';
import { InputBuffer } from './input.js';
import { ComboTracker } from './combo.js';
import { InkCrane, InkArena } from './ink-crane.js';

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

  // 3. Dash i-frames exist only in the middle of the dash.
  {
    const results = [];
    for (const frames of [1, Math.floor((DASH_IFRAME[0] + DASH_IFRAME[1]) / 2), DASH_IFRAME[1] + 2]) {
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
      name: 'dash i-frames only in the middle (hit at the ends lands)',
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

export function runAll() {
  const results = [...frameDataFixtures(), ...bossFixtures()];
  const pass = results.every((r) => r.pass);
  return { pass, total: results.length, passed: results.filter((r) => r.pass).length, results };
}
