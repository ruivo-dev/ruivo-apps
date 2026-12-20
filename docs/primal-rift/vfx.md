# PRIMAL RIFT — VFX & Particles

Owner files: `apps/primal-rift/js/particles.js`, `apps/primal-rift/js/vfx.js`
and this document.

This is the feel layer: one pooled particle system (`particles.js`) plus a
high-level event API (`vfx.js`) that gameplay modules can call without knowing
anything about particle internals. Everything draws on the 640×360 art grid
with whole-pixel rectangles.

---

## 1. Architecture

```
gameplay event                 vfx.js                    particles.js
──────────────                 ──────                    ────────────
hit / crit        ──▶  vfx.hit(world, x, y, element)  ──▶  burst, ring, embers…
reaction          ──▶  vfx.reaction(world, key, x, y)  ──▶  chain, flames, mud…
death             ──▶  vfx.death(world, enemy)         ──▶  debris, dissolve…
cast / dash       ──▶  vfx.cast / vfx.dash             ──▶  slash, wisps…
```

- `vfx.js` owns the **accent budget** and the element/type vocabulary.
- `particles.js` owns the pool, the physics and every pixel drawer.
- Neither module touches gameplay state, except an optional hit-freeze
  (`opts.freeze`) and the single-slot `world.burst` light that `main.js`
  already renders.

## 2. Determinism

Visual randomness comes from an internal `mulberry32` stream inside
`Particles`, seeded once per instance. It **never** uses `Math.random`, and it
**never** consumes `world.rng`, so effects cannot desync a replay or change a
gameplay roll. `world.rng` stays for simulation only.

## 3. Pool cap

The hard pool cap is preserved (`main.js` constructs `new Particles(1500)`).
`spawn()` recycles the oldest particle when the pool is full, so a busy fight
can never grow memory without bound. A quiet room sits around 50–100
particles; a heavy multi-kill peaks in the low hundreds.

---

## 4. Particle kinds

All positions and sizes are rounded to whole art pixels. `hot` kinds feed the
emissive glow pass; cool kinds never glow.

| Kind | Look | Typical use |
|---|---|---|
| `spark` | 1–2 px square | generic hit sparks, trails |
| `ring` | single px dot flying outward | radial impacts |
| `puff` | cross-shaped dust blob | smoke, landing dust |
| `chip` | small square | rubble flecks |
| `streak` | 1 px tall bar | dash afterimages, charge trails |
| `ember` | glowing dot that rises, flickers | fire hits, braziers, burn |
| `splash` | droplet pair with gravity | water hits, floods, soak |
| `debris` | 1–2 px chunk with gravity | earth hits, brute deaths |
| `shard` | 2×1 or 1×2 splinter | armor breaks, shield shatter |
| `wisp` | curling wind line | gusts, dashes, vortex |
| `voidmote` | pulsing plus-shaped mote that spirals | marks, detonations, shades |
| `dissolve` | single px drifting upward | shade deaths, boss dissolve |
| `mud` | 2×2 wet clod with gravity | mud reaction, soaked earth |
| `flame` | fire blob stepping through a palette | firestorm, fire casts |
| `arc` | jagged lightning segment | conducts, chain casts |
| `slash` | stepped crescent wake | weapon swings |
| `shockwave` | expanding (or imploding) ring | slams, phases, reactions |

### Emitters (`particles.js`)

`spawn`, `burst`, `ring`, `smoke`, `embers`, `splash`, `debris`, `shards`,
`wisps`, `voidMotes`, `dissolve`, `flames`, `mud`, `slash`, `shockwave`,
`arc`, `chain`, plus `update`, `draw`, `glow`, `clear`, `random`, `range`.

```js
world.particles.burst(x, y, { n: 8, color: '#ffd9a0', speed: 60, hot: true });
world.particles.slash(p.x, p.y, p.dirAngle, 20, -0.85, 0.85, { color: '#fffbe0', edge: '#ffe66d' });
world.particles.chain(a.x, a.y, b.x, b.y, { color: '#fff7b0', forks: 3 });
```

`arc` and `chain` are the only multi-particle emitters: one call lays down a
full jagged channel with forks.

---

## 5. Accent budget

`vfx.js` runs a token bucket so effects never flood the screen:

| Constant | Value | Meaning |
|---|---|---|
| `BUDGET.max` | 14 | stored tokens |
| `BUDGET.regen` | 34 / s | refill rate |
| `BUDGET.window` | 0.22 s | concurrency window |
| `BUDGET.cap` | 7 | accents that may start inside one window |

Costs: hit 1 (2 for crit/heavy), slash 1, cast 2, dash 1, status tick 1,
shockwave 1, heal 1, reaction 3 (4 for a big one), death 1–2 (elite 3, boss 5).
When the budget is spent, a hit degrades to a two-pixel spark instead of a
full burst; boss deaths and level banners may pass `{ force: true }`.
Per-body throttling (`0.06 s` per target) collapses rapid multi-hits on one
enemy into one readable accent.

The budget is stored on the world (`world.__vfx`) and cleared by
`vfx.reset(world)` on a new run.

---

## 6. API reference (`vfx.js`)

Every function is exported both as a named export and on the `vfx` object.
`world` is the normal game world (`particles`, `audio`, `burst`, `clock`,
`player`, `addText`). All are safe no-ops if `world.particles` is missing.

### `vfx.hit(world, x, y, element, opts)`

Impact accent for a damaging hit, flavored by element.

```js
vfx.hit(world, e.x, e.y, 'fire', { target: e, dir: ang, crit: true });
```

`opts`: `target` (throttle key), `dir` (angle), `spread`, `crit`, `heavy`,
`force`, `sound: false`, `freeze` (seconds of hitstop), `throttle`.

### `vfx.slash(world, x, y, dir, element, opts)`

Weapon wake plus leading sparks.

```js
vfx.slash(world, p.x, p.y, p.dirAngle, p.element, { r: 22, arc: 1.9, w: 2 });
```

`opts`: `r`, `arc`, `w`, `life`, `n`, `force`, `sound: false`.

### `vfx.reaction(world, name, x, y, opts)`

Signature reaction effects. `name` is `'conduct'`, `'firestorm'`, `'mud'`,
`'detonate'` (or a reaction object with `.key` / `.color`).

```js
vfx.reaction(world, 'conduct', e.x, e.y, { targets: extraSoakedFoes });
vfx.reaction(world, 'firestorm', e.x, e.y);
vfx.reaction(world, 'mud', e.x, e.y);
vfx.reaction(world, 'detonate', e.x, e.y);
```

| Reaction | Signature |
|---|---|
| Conduct | branching white-core arcs (forks of forks), violet-blue halo, snap ring |
| Firestorm | rising flame blobs, embers, low heat shockwave, smoke |
| Mud | heavy falling clods, brown splash, flat slow ring, grit |
| Detonate | void motes converging inward, imploding purple ring, white snap |

`opts`: `targets` (array of `{x, y}` for conduct chaining), `color`, `big`,
`force`, `sound: false`, `freeze`.

### `vfx.death(world, enemy, opts)`

Death burst matched to the monster.

```js
vfx.death(world, e);                 // called from killEnemy
vfx.death(world, boss, { force: true });
```

| Body | Effect |
|---|---|
| imp / wisp / small | small pop: short burst, 3 embers, few dissolve px, small ring |
| brute / sentinel / charger / `r >= 10` | big shatter: stone debris, shards, wide ring, smoke, flat shockwave |
| shade | dissolve: silhouette sheds pixels upward, spiraling void motes, purple ring |
| elite | adds an affix-tinted ring, burst and white shards |
| boss | full detonation: double shockwave, white ring, void motes, long dissolve |

`opts`: `force`, `sound` (default **false**: the caller already plays `die`).

### `vfx.cast(world, element, x, y, dir, opts)`

Cast wind-up and release at the hand.

```js
vfx.cast(world, el.key, p.x, p.y, p.dirAngle);
```

Element-specific: flames, splash, debris, wisps, a chain arc, or void motes.
`opts`: `force`, `sound: false`.

### `vfx.dash(world, player, opts)`

Dash afterimage streaks, element-tinted kick ring and wind wisps.

```js
vfx.dash(world, world.player);
```

`opts`: `force`, `sound: false`.

### `vfx.levelBanner(world, text, opts)`

Big centered announcement without touching `hud.js` (it uses
`world.addText` plus a ring and embers).

```js
vfx.levelBanner(world, 'DEPTH 2', { sub: 'Cinder Halls', color: '#ffe28a' });
vfx.levelBanner(world, 'WEAPON EVOLVED', { sub: 'Phoenix Fang', size: 7 });
```

`opts`: `sub`, `color`, `subColor`, `size`, `sound: false`.

### `vfx.statusTick(world, target, kind, opts)`

Cheap, throttled per-body status accent (`burn`, `shock`, `soak`, `mark`,
`gust`, `quake`).

```js
vfx.statusTick(world, e, 'burn');
```

`opts`: `throttle` (default 0.12 s).

### `vfx.shockwave(world, x, y, element, r, opts)`

Standalone ground ring for slams, boss phases and doors.

```js
vfx.shockwave(world, b.x, b.y, 'earth', 40, { flat: 0.6, life: 0.45 });
```

`opts`: `r0`, `color`, `life`, `flat`, `force`.

### `vfx.heal(world, x, y, opts)`

Warm rising motes for heals and rest rewards.

```js
vfx.heal(world, p.x, p.y);
```

`opts`: `color`, `force`, `sound: false`.

### `vfx.reset(world)`

Clears the budget bookkeeping. Call it from `newRun()`.

```js
vfx.reset(world);
```

### `vfx.budget`

The tuning constants (`max`, `regen`, `window`, `cap`) exposed read-only for
tests and options.

---

## 7. Call-site integration

`main.js`, `enemies.js` and `player.js` are owned by other agents and were
**not edited** here. The wiring below is the intended drop-in.

| File / function | Change |
|---|---|
| `main.js` `newRun()` | `vfx.reset(world);` next to `particles.clear()` |
| `main.js` `world.killEnemy()` | `vfx.death(world, e);` replaces the three inline `particles.*` calls |
| `main.js` `world.killBoss()` | `vfx.death(world, b, { force: true });` before the existing `world.burst` bookkeeping |
| `main.js` `world.damageEnemy()` reaction block | `vfx.reaction(world, react, e.x, e.y, { targets: extra, element: opts.element });` keeps the damage/status logic |
| `main.js` `world.damageEnemy()` after `e.hurt` | `vfx.hit(world, e.x, e.y, opts.element, { target: e, dir: ang, crit: opts.crit, heavy: opts.heavy });` |
| `main.js` `world.castElement()` | `vfx.cast(world, el.key, p.x, p.y, a);` at the top |
| `main.js` `world.aoe()` | `vfx.shockwave(world, x, y, element, radius, { life: 0.35 });` |
| `enemies.js` `Enemy.hurt()` | `vfx.hit(world, this.x, this.y, opts.element, { target: this, dir: ang, crit: opts.crit, heavy: opts.heavy });` |
| `enemies.js` `Enemy.die()` | `vfx.death(world, this);` after `world.killEnemy(this, ang)` |
| `enemies.js` `tickStatuses()` | `vfx.statusTick(world, this, k);` for burn/shock/soak |
| `player.js` `sweep()` / attack active frame | `vfx.slash(world, this.x, this.y, this.atk.angle, this.element, { r: reach, arc });` |
| `player.js` `tryDash()` | `vfx.dash(world, this);` after the dash state is set |
| `player.js` `hurt()` | `vfx.hit(world, this.x, this.y, 'void', { dir: ang, force: true });` |
| `bosses.js` `Boss.die()` | `vfx.death(world, this, { force: true });` |
| `rooms.js` / `hub-ui.js` depth changes | `vfx.levelBanner(world, 'DEPTH ' + depth, { sub: stratumName });` |

Import once per module:

```js
import { vfx } from './vfx.js';
```

## 8. Validation

- `node --check` passes on `.mjs` copies of `particles.js` and `vfx.js`.
- Runtime smoke (mock canvas + mock world): every emitter, every `vfx.*`
  function and all reaction/death branches run without throwing; the 50-slot
  pool stays capped under 200 spawns.
- Budget flood: 100 simultaneous `vfx.hit` calls spawn 305 particles instead of
  ~1200, and after one second of clock regen 20 hits spawn 152 again.
