# Tempest Sovereign: fight, integration and tuning

> Code: [`apps/primal-rift/js/boss-tempest.js`](../../apps/primal-rift/js/boss-tempest.js)
> Registry data: [`apps/primal-rift/js/bosses.js`](../../apps/primal-rift/js/bosses.js) (`BOSSES.tempest_sovereign`)
> Design source: [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) §1.5 and §8.1.

The Tempest Sovereign is Stormheart's boss (stratum 4, depth 16): a winged
storm-royal whose fight is a positioning puzzle. The room is the storm, and the
player's job is to make it hit the boss instead of them. `TempestSovereign
extends Boss` and registers itself as `tempest_sovereign`, so `makeBoss()`
builds it without `bosses.js` importing this module.

## Integration

Import the module once for its registration side effect, before any boss is
spawned (next to the other boss imports in `main.js`):

```js
import './boss-tempest.js';
```

Nothing else is required. `world.spawnBoss(x, y, 'tempest_sovereign')`, or the
depth-16 room calling `world.spawnBoss(x, y)` with `bossForDepth(16)`, then
builds the real fight through `makeBoss()`. `bosses.js`, `boss.js`,
`boss-cinder.js`, `boss-leviathan.js` and `main.js` are untouched.

## Testing at depth 16

In the browser console:

```js
__game.start();                       // fresh run
__game.set({ depth: 16 });             // boss depth
__game.world.spawnBoss(320, 140, 'tempest_sovereign');
```

Or, once the depth-16 boss room is wired, just descend to depth 16.

Headless (same shape as `bosses.md` §11): make a fake world with `rng`,
`player`, `bounds`, `audio.play`, `particles`, `addText`, `aoe`,
`spawnProjectile`, `spawnEnemy`, `killBoss`, `shake` and `hitstop`, then

```js
const b = makeBoss('tempest_sovereign', 320, 120, 16, world.rng);
for (let i = 0; i < 12000; i++) {
  if (i % 20 === 0) b.hurt(15, 0, world, { element: 'fire' });
  b.update(1 / 60, world);
}
```

`node --check` on a copy renamed to `.mjs` is the syntax gate. Node 22 runs the
imports directly with `node --experimental-default-type=module`.

## Fight summary

| Phase (HP band) | Name | What changes |
|---|---|---|
| 1 (100–70%) | GALE | Constant outward wind (60 px/s). Gust cones, feather volleys, lightning lanes and the wind shear. Rods are inert scenery. |
| 2 (70–35%) | THUNDERHEAD | It hovers over the tethered rod and takes only 15% damage. Rods wake: a strike on the tethered rod discharges for 120 and grounds it for a 2 s punish. The strike is drawn to the rod nearest the player. |
| 3 (35–0%) | THE EYE | A calm 90 px eye at the centre: no wind inside, +40% damage dealt inside; outside it the wind is 120 px/s and debris hits every 1.5 s. Dives join the pool and crack the floor. |
| 50% beat | THE CROWN SPLITS | Inside phase 2: rod clock 4.0 s → 3.0 s, tether 5.0 s → 3.5 s, hover drops to 25% damage, the dive joins phase 2, and it is knocked down once (0.8 s). |
| Under 10% | LAST GALE | Rod clock 2.2 s, wind ×1.35, wind-ups and recovery ×0.8, a third crossed lane, the dive weighted up. The eye stays calm. |

Phase bands come from `BOSSES.tempest_sovereign.phases`; the 50% and 10% beats
are layered on top by the class.

## Attacks

Registry attacks (timings in `bosses.js`) plus three authored extras (in
`TEMPEST.attacks` in `boss-tempest.js`):

| Attack | Wind | Shape | Damage | Tell | Counterplay |
|---|---|---|---|---|---|
| Gust Cone (`gust_cone`) | 0.70 s | cone, reach 110, 1.8 rad | 20 (wind) + 200 knock | fan edges gathering | leave the cone; it is stationary while casting |
| Feather Volley (`feather_volley`) | 0.80 s | 10 radial orbs at 160 px/s | 10 each (wind) | crest ring | strafe between orbs |
| Thunder Lane (`thunder_lane`) | 0.85 s | full-arena band, 24 px wide | 22 (lightning) | dashed band with crawling chevrons | step ~18 px off the band; it locked when the wind-up began |
| Wind Shear (`wind_shear`) | 0.70 s | pull 120 px/s for 1.1 s, then r 64 blast | 12 + 190 knock on release | closing ring with inward arrows | dash out late; the drag is skipped while dashing |
| Dive (`storm_dive`) | 0.90 s | locked landing, r 34 | 32 (lightning) | crosshair + shadow at the target | move off the locked spot; punish the 0.95 s recovery |
| Rod Strike (`rod_strike`) | 0.90 s | r 36 at a rod | 30 (player) / 120 (boss) | ring + arcs up the rod | leave the ring; bait it onto the tethered rod |

Every attack has its own wind-up and the pool never repeats the same beat twice
in a row. The lane locks at the start of the wind-up, so the telegraph is
honest: it shows exactly where the strike will land.

## Mechanics

- **Wind.** A constant push away from the storm centre: 60 px/s in phases 1–2,
  81 px/s after the crown splits, 120 px/s outside the eye in phase 3, ×1.35
  enraged. It never pushes a dashing player. `wind_shear` is the pull half of
  the same language.
- **Rods and tether.** Three metal rods at radius 140 from the centre:
  `(180,180)`, `(460,180)`, `(320,40)` in the 640×360 grid. From phase 2, one is
  tethered to the Sovereign by a visible beam. A strike resolves on the rod
  nearest the player (the bait) every 4.0 s (3.0 s after 50%, 2.2 s enraged).
  If it hits the tethered rod, the Sovereign takes 120 and is grounded for 2 s.
  After three misses the storm insists and strikes the tethered rod regardless,
  so the hover can never stall the fight.
- **Hover windows.** In phase 2 it rides the storm: 15% damage (25% after 50%)
  except while grounded by a rod discharge, the 50% knockdown or a dive
  recovery. Poise staggers still interrupt its attacks but do not open the
  storm.
- **The eye.** From phase 3, `(320,180)` with r 90. Inside: no wind and the
  player's blows deal +40%. Outside: 120 px/s wind and 8 debris damage every
  1.5 s (10 every 1.0 s enraged). The eye is the survivable place; the dive
  pulls the fight out of it.
- **Dive and cracks.** The landing spot is locked when the wind-up starts, so
  it is baitable. On impact: r 34 lightning AoE, a 3 s cracked-floor hazard
  (8 damage every 0.6 s), and a 1.2 s exposed window. A dive that lands within
  40 px of a rod discharges it (90 damage + 1.5 s stun).
- **Determinism.** Attack choice, lane axis/offset, tether moves, rod selection
  and dive targets all use `world.rng`. Clocks, positions and telegraphs are
  pure state. Render-only jitter uses `this.vnoise()`, which never advances the
  gameplay RNG.

## Tuning knobs

Data-driven values live in `BOSSES.tempest_sovereign` (`bosses.js`) and are
read by the class: `hp: 1300`, `radius: 16`, `poise: 100`, `poiseRegen: 7`,
`speed: 90`, `contact: 10`, `phases[].windMul`, `attacks[].wind / act /
recover / dmg / count / speed`, `mechanics.rods / eyeRadius / windPush`.

Fight-specific constants live in `TEMPEST` at the top of `boss-tempest.js`:

- `rods` (three `[x, y]` points), `eye { x, y, r: 90 }`, `center`.
- `wind.gale: 60`, `wind.eye: 120`; the 50% and enrage multipliers are in
  `updateWind` (1.35 each).
- `hoverMul: 0.15`, `hoverMulLate: 0.25`, `exposedMul: 1.5`.
- `rodStrike`: `warn: 0.9`, `dmg: 30`, `bossDmg: 120`, `radius: 36`,
  `every / deepEvery / rageEvery` (4.0 / 3.0 / 2.2), `tetherEvery /
  tetherEveryLate` (5.0 / 3.5), `stun: 2.0`, `missStreak: 3`.
- `dive`: `radius: 34`, `speed: 340`, `crackLife: 3.0`, `crackRadius: 18`,
  `crackDmg: 8`, `crackTick: 0.6`, `rodRadius: 40`, `rodDmg: 90`,
  `rodStun: 1.5`, `exposed: 1.2`.
- `attacks.thunder_lane / wind_shear / storm_dive` timings and damage.

Keep the numbers deterministic: all gameplay rolls go through `world.rng`;
rod, lane, eye and dive state are pure functions of the simulation. Visual
flicker uses render-time sine waves and `vnoise()` only.

## Validation

Headless run at depth 16 (Node 22, `--experimental-default-type=module`):

```
registered class: TempestSovereign | name: TEMPEST SOVEREIGN | hp: 1300 | r: 16
is TempestSovereign: true
fast bot: phases 1 -> 2 -> 3 at frames 0 / 150 / 396
  50% beat: true | enrage: true | stuns: 1 | rod strikes: 1 | max lanes: 1 | dives: 0 | max cracks: 0 | killed: true
deterministic replay: true
slow bot: phases 1 -> 2 -> 3 | 50% true | enrage true | stuns 4 | rod strikes 3 | max lanes 1 | dives 1 | max cracks 0 | killed true
dodging 100 HP player: hits 2 | hp left 82 | dead false | boss killed true | phases 1->2->3
standing still in phase 1: hits 5 | hp left 0 | dead true at 34.5s
standing still in phase 2: hits 6 | hp left 0 | dead true at 30.5s
standing still in phase 3: hits 8 | hp left 0 | dead true at 6.6s
forced dive (floor): impacted true | cracks 1 | phase 3
forced dive (onto rod): impacted true | cracks 1 | rod discharge stun true
enraged lane set: 3 lanes (h,h,v)
```

Reading it: all three phases are reached in order; the 50% beat and the 10%
enrage fire; the rod discharge, the dive, the cracked floor and the enraged
lane set all execute; the same seed replays identically. A stationary 100 HP
player dies in every phase (34.5 s / 30.5 s / 6.6 s), while a moving player
survives and kills the boss. The "fast bot" (150 dps) clears phase 2 quickly
because its authored punish windows multiply its damage; the slower bot shows
the intended rod-driven pace (three strikes, four stuns).

## Follow-ups

- Import this module in `main.js` when the depth-16 boss room is wired, and
  make the room banner read `world.boss.name` (`rooms.js` still hardcodes
  `RIFT WARDEN`).
- `world.killBoss` still prints `WARDEN SLAIN` and hardcodes the Warden palette
  (`main.js`); the Tempest reward (`reward.epicBoon`) is not consumed yet.
- The registry's Ascendant variant mods (`rods_plus`, `moving_eye`,
  `dive_shock`) are not read by the class yet; each is a small, named change
  when endless mode needs them.
- The Stormheart arena floor art (rods as permanent scenery, storm tiles) is
  currently drawn by the boss itself; move it into the room art if the room
  grows its own set dressing.
