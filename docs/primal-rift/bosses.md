# Bosses: registry, base class and integration

> Code: [`apps/primal-rift/js/bosses.js`](../../apps/primal-rift/js/bosses.js) (registry + `Boss`),
> [`apps/primal-rift/js/boss.js`](../../apps/primal-rift/js/boss.js) (the Rift Warden).
> Design source: [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) §1 and §8.1.

The boss framework turns the Rift Warden into one data-driven state machine.
`BOSSES` describes every boss; `Boss` runs it; a concrete boss either uses
`Boss` directly or extends it with its own attack and draw code.

The Warden keeps its exact old interface and behaviour. `main.js`, `hud.js`
and `rooms.js` still work unchanged today; this document lists the small
changes the orchestrator makes when it wires the framework in.

---

## 1. Files and ownership

| File | Owns |
|---|---|
| `js/bosses.js` | `BOSSES`, `BOSS_ORDER`, lookups, `makeBoss`, the `Boss` state machine, shared draw helpers |
| `js/boss.js` | `Warden extends Boss`, its exact attack kit and pixel art, `registerBossImpl('rift_warden', Warden)` |
| `docs/primal-rift/bosses.md` | this document |

`bosses.js` never imports `boss.js`. `boss.js` imports `bosses.js` and registers
its class, so `makeBoss()` can return a `Warden` without a module cycle.

---

## 2. The state machine

`Boss.update(dt, world)` advances one fixed step. All timers are in seconds and
run on the simulation clock (`dt`), never wall time.

```
idle ──choose()──▶ wind ──wind elapsed──▶ act ──act elapsed──▶ recover
  ▲                                                              │
  └──────────────── recover elapsed ─────────────────────────────┘

any state ──hp crosses a phase threshold──▶ phase ──0.8 s──▶ idle
any state ──poise reaches 0──▶ stagger ──0.7 s──▶ idle
```

| State | What happens | Exit |
|---|---|---|
| `idle` | Drifts toward the player while `dist > idleRange` (90 px, `speed` 24 for the Warden). Counts down `cd`. | `cd <= 0` and player alive → `choose()` |
| `wind` | Telegraph only; the attack is locked. | `t >= atk.wind` |
| `act` | `runAttack(atk, dt, world, ang)` executes the blow. | `t >= atk.dur` |
| `recover` | Punish window. | `t >= atk.recover` → `idle`, picks `0.55 + rng.next() * 0.7` as the next cooldown |
| `phase` | Short invulnerable transition with a shockwave, ring, banner text, shake and hitstop. | 0.8 s (`phaseDur`) |
| `stagger` | Poise break. | 0.7 s (`staggerDur`), then poise is restored |

**Phase gates.** `phaseFor(ratio)` walks the registry phases in order and
returns the first phase whose `to` threshold the ratio is strictly above. At
exactly 66% HP the Warden is already in phase 2, matching the original fight.
Phase bands are contiguous (`from` = previous `to`, last `to` = 0).

**Poise.** Every hit removes `damage * 0.6` poise. At zero, the boss staggers,
poise refills and a 4 s stagger cooldown begins. Poise regenerates at
`poiseRegen` per second.

**Hooks a subclass overrides:**

| Hook | Default | Purpose |
|---|---|---|
| `choose(world, d)` | Picks a weighted attack from the current phase's `attacks` with `world.rng.pick` | Attack selection |
| `beginAttack(world, kind, wind, dur, recover, ang)` | Builds `this.atk` and enters `wind` | Shared attack setup and telegraph sound |
| `runAttack(atk, dt, world, ang)` | Executes the registry `kind` (`aoe`, `arc`, `shot`, `dash`, `beam`, `summon`, `pull`, `hazard`) | Attack execution |
| `act(dt, world, ang)` | Calls `runAttack` | Override only for fully custom execution |
| `onPhaseEnter(world)` | Shockwave + ring + `PHASE n` text + shake/hitstop/audio | Phase celebration and mechanics |
| `drawTelegraph/drawCrystals/drawHitFlash/drawStaggerMarks` | Shared pixel helpers | Reused by bespoke art |

`this.atk` keeps the Warden's original shape: `{ kind, behavior, wind, dur,
recover, ang }` plus per-attack runtime fields (`beamAng`, `chargeDir`).
`kind` is the registry attack key; `behavior` is the execution family.

---

## 3. Registry reference

Every entry in `BOSSES` has:

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Registry key |
| `type` | string | Short type used by art/light code (`warden` for the Warden) |
| `name`, `epithet` | string | Banner and HUD text |
| `stratum`, `depth`, `biome` | number/string | Where the boss lives |
| `element`, `secondary` | string | Canonical elements |
| `hp` | number \| `(depth) => number` | Authored HP, or a function |
| `hpPerDepth` | number | Added on top: `hp + hpPerDepth * depth` |
| `radius` | number | Body radius |
| `poise`, `poiseRegen` | number | Poise pool and regeneration |
| `speed`, `contact` | number | Idle drift speed, contact damage |
| `phases[]` | array | Ordered full → empty; each has `id`, `name`, `from`, `to`, `color`, `glow`, `windMul`, optional `recover`, `attacks[]` |
| `attacks` | object | Keyed attack table (see below) |
| `telegraph` | object | `{ color, glow }` used when an attack does not name a tell colour |
| `reward` | object | `{ embers, firstClear, evolution?, rareBoon?, epicBoon?, victory? }` |
| `visual` | object | `{ color, accent, xp, knock }`, exposed as `boss.def` |
| `mechanics`, `variants` | object/array | Boss-specific extras; the framework does not interpret them |

Each attack entry carries the timing contract:

| Field | Meaning |
|---|---|
| `wind`, `act`, `recover` | Telegraph, active and punish seconds |
| `kind` | Execution family (`aoe`, `arc`, `shot`, `dash`, `beam`, `summon`, `pull`, `hazard`) |
| `dmg`, `dmgPerDepth` | Damage is `dmg + dmgPerDepth * depth` |
| `range`, `radius`, `arc` | Reach for line/arc/aoe attacks |
| `count` | Projectiles/summons; an array is indexed by phase (`[8, 12, 12]`) |
| `speed`, `projR`, `life` | Projectile and dash tuning |
| `element` | Passed to `world.aoe` / `spawnProjectile` |
| `tell`, `tellColor`, `tellLen`, `tellWidth` | Telegraph shape and colours |
| `trigger` | Seconds into `act` before the blow fires (default 0.18 for aoe, 0.1 for beam) |
| `shake`, `pull`, `aim` | Optional feel and control fields |

`bossHp(def, depth)` resolves HP. The Warden entry is `hp: 380, hpPerDepth: 60`,
so depth 12 is exactly the old `380 + 12 * 60 = 1100`.

---

## 4. Registering a boss

1. Add the id to `BOSS_ORDER`.
2. Add the data entry to `BOSSES` (copy an existing entry; phases must be
   contiguous and end at 0).
3. Optional: implement a subclass in `boss.js` (or another module that imports
   `bosses.js`) and register it:

```js
import { Boss, BOSSES, registerBossImpl } from './bosses.js';

export class CinderColossus extends Boss {
  constructor(x, y, depth = 4) { super(x, y, depth, BOSSES.cinder_colossus); }
  // override choose/runAttack/onPhaseEnter/draw only where the fight differs
}

registerBossImpl('cinder_colossus', CinderColossus);
```

Without an implementation, `makeBoss` returns a generic `Boss` driven by the
data: it walks to the player, picks phase attacks, executes the common kinds
and draws a phase-coloured placeholder silhouette. That is enough to test
spawn, phase gates and HUD wiring before the fight is authored.

---

## 5. Spawning

```js
import { makeBoss, bossForDepth, BOSS_ORDER } from './bosses.js';

// By id, with a depth-scaled boss:
const b = makeBoss('rift_warden', 320, 110, world.depth, world.rng);

// By depth (4, 8, 12, 16, 20):
const id = bossForDepth(world.depth);
const b2 = id ? makeBoss(id, 320, 110, world.depth, world.rng) : null;
```

`makeBoss(id, x, y, depth, rng, variant)` returns `null` for an unknown id.
`rng` seeds the generic boss's fallback rolls; gameplay always prefers
`world.rng` when it exists.

**Wiring `main.js` (orchestrator):** the current `world.spawnBoss(x, y)` builds
a `Warden` directly. Replace the body with the factory, keeping the old
signature as the default:

```js
world.spawnBoss = (x, y, id = null) => {
  const bossId = id || (bossForDepth(world.depth) ? bossForDepth(world.depth) : 'rift_warden');
  const b = makeBoss(bossId, x, y, world.depth, world.rng);
  if (!b) return null;
  world.enemies.push(b);
  world.boss = b;
  return b;
};
```

The fallback matters until PR-092 lands: `rooms.js` still spawns a boss every
third depth (`depth % 3 === 0`), and `bossForDepth` only knows the authored
depths 4/8/12/16/20. Passing `'rift_warden'` explicitly preserves today's
behaviour.

**Room banner.** `rooms.js` hardcodes `bannerText = 'RIFT WARDEN'`; read
`world.boss.name` after spawning (or the registry name) when PR-092 reworks the
room plan.

---

## 6. HUD bar

`hud.js` already draws a bar from `world.boss`. To make it boss-agnostic:

```js
const b = world.boss;
text(ctx, b.name, SW / 2, by - 14, 16, b.phaseDef.glow, 'center');
text(ctx, `PHASE ${b.phase} · ${b.phaseDef.name}`, bx + bw, by - 14, 11, '#9a86b8', 'right');

// phase notches: every phase boundary except the final 0
for (const p of b.data.phases.slice(0, -1)) {
  ctx.fillStyle = '#0a0610';
  ctx.fillRect(bx + bw * p.to, by, 2, bh);
}
// bar colour from the phase, not a fixed gradient
```

The public fields the HUD and main loop rely on are stable:
`type, name, x, y, r, hp, maxHp, phase, dead, poise, statuses`, plus `hpK`,
`phaseDef` and `reward`.

---

## 7. Rewards and the kill

`world.killBoss(b, ang)` currently hardcodes the Warden palette, the
`WARDEN SLAIN` text and `30 + depth * 6` Embers. Read the registry instead:

```js
const r = b.reward;
world.embersEarned += r.embers ?? 15;
world.addText(b.x, b.y - 30, `${b.name} SLAIN`, b.phaseDef.glow, 8);
if (r.evolution) world.pendingEvolution = true; // tier-2/3 choice
```

`reward.firstClear` is a meta payout (one-time per boss), not run Embers;
`rareBoon`, `epicBoon` and `victory` are flags for the boon and victory screens.
Death still goes through `Boss.die()` → `world.killBoss(this, ang)`, so the
existing death effects keep working.

---

## 8. Adding a new attack kind

Example: a radial shock that expands outward.

**1. Data** in the boss's `attacks`:

```js
shock_nova: {
  kind: 'nova', wind: 0.8, act: 0.35, recover: 0.6,
  dmg: 14, dmgPerDepth: 1, radius: 90, speed: 180,
  element: 'lightning', tell: 'ring', tellColor: '#fff7b0',
},
```

**2. Execution** in `Boss.runAttack` (or a subclass override):

```js
case 'nova': {
  if (!this.did) {
    this.did = true;
    this.novaR = 10;
    this.novaHit = new Set();
    world.audio.play('cast', 0.1);
  }
  this.novaR += (a.speed ?? 180) * dt;
  for (const e of [...world.enemies, world.player]) {
    if (!e || e === this || e.dead || this.novaHit.has(e)) continue;
    if (dist(this.x, this.y, e.x, e.y) > this.novaR + e.r) continue;
    this.novaHit.add(e);
    if (e === world.player) { if (e.alive) e.hurt(this.attackDmg(a), this.x, this.y, world); }
    else world.damageEnemy(e, this.attackDmg(a), angleTo(this.x, this.y, e.x, e.y), { element: a.element });
  }
  world.particles.ring(this.x, this.y, this.phaseDef.glow, 6, this.novaR, 0.2);
  break;
}
```

**3. Telegraph.** Reuse `tell: 'ring' | 'ring2' | 'line' | 'sweep'`, or override
`drawTelegraph(ctx, x, y)` and call `telegraphRing` / `telegraphLine`. Keep the
telegraph readable: it must show where and when the blow lands.

**4. Test** with a fake world (see §11) and confirm the attack fires once per
`act`, that `did` resets on the next `wind → act`, and that it consumes RNG
only through `world.rng`.

---

## 9. Determinism

- Gameplay rolls use `world.rng` (or the seeded `rng` passed to the
  constructor). Never `Math.random` for damage, attack choice, counts or drops.
- Rendering jitter uses `vnoise(k)` (a hash of the boss's deterministic seed),
  so it never advances the gameplay RNG.
- The boss seed comes from `(x, y, depth)`, not from `Math.random`.
- The simulation is fixed-step: all timers advance by `dt`; no wall-clock reads.
- Replays stay valid because attack choice, cooldown rolls and summon placement
  all come from the same seeded stream in the same order.

---

## 10. Warden compatibility

The refactor keeps the old public surface and behaviour:

- `new Warden(x, y, depth)` (depth defaults to 3).
- `update(dt, world)`, `hurt(dmg, ang, world, opts)`, `die(world, ang)`,
  `draw(ctx, time)`.
- `type: 'warden'`, `name: 'RIFT WARDEN'`, `maxHp = 380 + depth * 60`, `r = 20`,
  `maxPoise = 140`, three phases at 66% / 33% (`STONE → STORM → FRENZY`), the
  same attack pools, timings, damage formulas, summon counts and pixel art.
- `this.def` is still `{ color: '#7a6a9a', accent: '#e0c8ff', xp: 12, knock: 0 }`.

Validation compares the old and new Warden side by side on four seeds for 6000
frames each: state (`st, t, phase, x, y, hp, poise, cd, did, face, contact,
atk`) and every world event (`aoe`, projectiles, summons, player hits) are
identical.

---

## 11. Validating a boss

```js
const world = {
  rng: makeRng(1),
  player: { x: 340, y: 180, r: 8, alive: true, hurt() {} },
  bounds: { x: 16, y: 52, w: 608, h: 256 },
  audio: { play() {} },
  particles: { ring() {}, burst() {}, spawn() {} },
  addText() {}, aoe() {}, spawnProjectile() {}, spawnEnemy() {},
  killBoss(b) { b.dead = true; }, shake: 0, hitstop: 0,
};
const b = makeBoss('cinder_colossus', 320, 140, 12, world.rng);
for (let i = 0; i < 6000; i++) {
  if (i % 20 === 0) b.hurt(12, 0, world, {});
  b.update(1 / 60, world);
}
```

Check: phase gates are reached in order, the last phase is reached, the boss
can die, and no branch throws. `node --check` on both modules (as `.mjs`) is
the minimum syntax gate.

---

## 12. Follow-ups

- PR-092 wires `planRoom` / door choice, so `rooms.js` stops using
  `depth % 3` and spawns the authored boss at depths 4/8/12/16/20.
- PR-094/095 author the Cinder Colossus and Tidebound Leviathan subclasses;
  their registry entries are data stubs today (generic `Boss` behaviour).
- HUD phase notches and the boss banner should read the registry
  (`b.data.phases`, `b.name`) instead of the hardcoded Warden values.
- `world.killBoss` should read `b.reward` and stop hardcoding the Warden
  palette and Ember payout.
