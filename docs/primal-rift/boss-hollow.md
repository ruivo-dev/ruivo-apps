# Hollow Sovereign: fight, integration and tuning

> Code: [`apps/primal-rift/js/boss-hollow.js`](../../apps/primal-rift/js/boss-hollow.js)
> Registry data: [`apps/primal-rift/js/bosses.js`](../../apps/primal-rift/js/bosses.js) (`BOSSES.hollow_sovereign`)
> Design source: [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) §1.6 and §8.1.

The Hollow Sovereign is the final boss of the descent (stratum 5, depth 20):
a void monarch on the Hollow Throne that recombines everything the run taught
you. `HollowSovereign extends Boss` and registers itself as
`hollow_sovereign`, so `makeBoss()` builds it without `bosses.js` importing
this module.

**This is the last fight before the ending.** Defeating the depth-20 boss now
ends the run with a victory screen: `main.js` sets `world.victory` in
`world.killBoss` when `world.depth >= 20`, and `winRun()` banks the run and
shows the victory flow. Nothing in this fight needs to trigger that; the
Sovereign is simply the last thing standing before it.

## Integration

Import the module once for its registration side effect, before any boss is
spawned (next to the other boss imports in `main.js`):

```js
import './boss-hollow.js';
```

Nothing else is required. `world.spawnBoss(x, y, 'hollow_sovereign')`, or the
depth-20 boss room calling `world.spawnBoss(x, y)` with `bossForDepth(20)`,
then builds the real fight through `makeBoss()`. `bosses.js`, `boss.js`,
`boss-cinder.js`, `boss-leviathan.js`, `boss-tempest.js` and `main.js` are
untouched.

## Testing at depth 20

In the browser console:

```js
__game.start();                       // fresh run
__game.set({ depth: 20 });             // boss depth
__game.world.spawnBoss(320, 140, 'hollow_sovereign');
```

Or, once the depth-20 boss room is wired, just descend to depth 20. The room is
`The Hollow Throne` and `rooms.js` already asks for `hollow_sovereign` there.

Headless (same shape as `bosses.md` §11): make a fake world with `rng`,
`player`, `bounds`, `audio.play`, `particles`, `addText`, `aoe`,
`spawnProjectile`, `spawnEnemy`, `killBoss`, `shake` and `hitstop`, then

```js
const b = makeBoss('hollow_sovereign', 320, 140, 20, world.rng);
for (let i = 0; i < 12000; i++) {
  if (i % 20 === 0) b.hurt(12, 0, world, { element: 'fire' });
  b.update(1 / 60, world);
}
```

`node --check` on a copy renamed to `.mjs` is the syntax gate. Node 22 runs the
imports directly with `node --experimental-default-type=module`.

## Fight summary

| Phase (HP band) | Name | What changes |
|---|---|---|
| 1 (100–75%) | MIRROR | Copies one earlier boss's kit for the whole phase, seeded per run: Warden, Cinder, Tempest or Leviathan. Copied attacks deal 80% damage. |
| 2 (75–50%) | ECLIPSE | The room darkens around a 110 px light ring that tracks the player. A mark pulse lands every 3 s. Two shade lanterns hold the light hostage until their HP is broken. The Sovereign blinks around the arena. |
| 3 (50–25%) | ECHOES | The 50% beat. Two boss echoes replay earlier attacks. While they live the Sovereign takes half damage; breaking both staggers it for 3 s. It keeps casting marks and void orbs. |
| 4 (25–0%) | HOLLOW | The floor collapses in four rings (596×316 → 400×200). A Rift Collapse forces you onto a safe glyph, and marks detonate on a clock. |
| 10% beat | THE LAST THRONE | Enrage: faster wind-ups and recovery, faster blinks, wards, collapses and rifts. The floor is already at its minimum, so the finish is tight but survivable. |

Phase bands come from `BOSSES.hollow_sovereign.phases`; the mirror kit, the
eclipse shades, the echoes and the phase-4 collapse are layered on top by the
class. The 50% phase is the ECHOES phase gate itself.

## Attacks

Registry attacks (timings in `bosses.js`) plus six authored mirror attacks
(`HOLLOW.attacks` in `boss-hollow.js`):

| Attack | Wind | Shape | Damage | Tell | Counterplay |
|---|---|---|---|---|---|
| Mirror Slam (`mirror_slam`) | 0.90 s | r 58 at your locked position | 19 (void) | gathering ring and crosshair | move off the locked spot |
| Mirror Volley (`mirror_volley`) | 0.80 s | 8 radial orbs, 110 px/s | 7 each (void) | core flare | strafe between orbs |
| Mirror Charge (`mirror_charge`) | 0.85 s | 220 px/s line | 16 (void) | scorch line | sidestep, then punish the 0.9 s recovery |
| Mirror Cone (`mirror_cone`) | 0.70 s | cone, reach 100, 1.8 rad | 16 (void) + 180 knock | fan edges gathering | leave the fan |
| Mirror Pull (`mirror_pull`) | 0.80 s | 1.2 s drag at 90 px/s, then r 34 burst | 8 (void) | closing rings | dash out of the drag |
| Mirror Lane (`mirror_lane`) | 0.85 s | full-arena band, 22 px | 18 (void) | dashed band with crawling chevrons | step off the band; it locks at wind start |
| Shadow Lash (`shadow_lash`) | 0.60 s | arc 2.0, reach 48 | 18 (void) | edge lines | dash behind |
| Void Orb (`void_orb`) | 0.90 s | aimed orb, 110 px/s (three in a fan from 50%) | 24 (void) | core ring | sidestep; it is aimed at the wind-up |
| Mark Pulse (`mark_pulse`) | 0.60 s | r 60 ring | 0 + 1 mark | rune ring | leave the ring |

Every attack has its own wind-up, and the pool never repeats the same beat twice
in a row. Ground-targeted attacks lock their position when the wind-up starts,
so the telegraph is honest.

## Mechanics

- **Mirror kit.** On the first update of phase 1, `world.rng.pick` chooses the
  boss whose language the Sovereign borrows for the phase. The kit is fixed for
  the rest of the phase (it is a phase copy, not a new full fight) and the
  copied attacks deal 80% damage (`HOLLOW.mirrorMul`).
- **Marks (the greed tax).** `applyMark` puts up to three marks on the player
  with a 6.5 s fuse. At 0.9 s left the mark warns with a closing ring, then
  bursts for 15 per stack at the player's position. A dash's i-frames negate
  the burst, so a mark is a timing check, not free damage. Sources: Mark Pulse,
  the void ring, and striking the Sovereign during its WARD.
- **Greed ward.** From phase 2, every 9 s the Sovereign wards itself for 2.2 s
  (a double violet shell). Hitting it during the ward halves the blow and adds
  a mark. The correct play is to stop attacking and reposition.
- **Void ring.** The outer 20 px of the arena is void. Two seconds inside it
  deals 20 and adds a mark; leaving it drains the exposure meter 1.5× faster
  than it fills.
- **Blink.** From phase 2 it mirrors out of the way every 7 s (5 s after 50%,
  shorter enraged). A sigil marks the destination for 0.55 s first.
- **Eclipse shades.** Two lantern wraiths orbit it and hold the light. The
  player's light ring is 110 px, +55 px per broken shade. Shade HP is 5.5% of
  the boss's max HP each; 30% of every hit on the boss is split between the
  living shades, so breaking them is paid for with the same damage you were
  already dealing. The mark pulse is telegraphed at where you stand and only
  marks you if you are still inside its r 38 ring when it lands.
- **Echoes.** Two echoes of earlier bosses orbit it and replay their attacks:
  Warden radial volley, Cinder cone, Tempest lane, Leviathan drag. Echo HP is 8%
  of the boss's max HP each. While they live, half of every hit on the boss is
  split between them (the boss effectively takes 50%). Breaking both sets
  `THRONE EXPOSED`: a 3 s stagger with full damage.
- **Floor collapse.** From phase 4 the floor gives way once every 6 s, four
  times, shrinking the safe arena from the room bounds to 400×200. Each collapse
  warns for 1 s with a hatched band and the next safe rectangle outlined; being
  in the band deals 20 and knocks you toward the centre.
- **Rift Collapse.** Every 9 s a glyph appears for 0.9 s. When it resolves,
  anything outside the glyph's 28 px radius takes 35. The glyph is always placed
  inside the current floor, and it never overlaps a floor collapse.
- **Mark detonate.** In phase 4, every 8 s any marks you carry are forced to
  their 0.9 s warning, then burst. Dash through the burst.
- **Determinism.** Mirror kit, echo kinds, blink points, rift glyphs and every
  attack pick go through `world.rng`. Clocks, positions and telegraphs are pure
  state. Render-only jitter uses `this.vnoise()`, which never advances the
  gameplay RNG.

## Tuning knobs

Data-driven values live in `BOSSES.hollow_sovereign` (`bosses.js`) and are read
by the class: `hp: 2200`, `radius: 20`, `poise: 200`, `poiseRegen: 5`,
`speed: 34`, `contact: 0`, `phases[].windMul`, and the timings of the registry
attacks (`mark_pulse`, `shadow_lash`, `void_orb`).

Fight-specific constants live in `HOLLOW` at the top of `boss-hollow.js`:

- `voidBand: 20`, `voidSafe: 2.0`, `voidDmg: 20`.
- `mirrorMul: 0.8`, `mirrorKits` (the four copied kits).
- `teleport`: `every: 7.0`, `late: 5.0`, `warn: 0.55`.
- `eclipse`: `light: 110`, `lightPerShade: 55`, `shades: 2`, `shadeHp: 0.055`,
  `divert: 0.30`, `markEvery: 3.0`, `pulseWarn: 0.6`, `pulseR: 38`.
- `echoes`: `hp: 0.08`, `divert: 0.5`, `castEvery: 3.4`, `warn: 0.75`,
  `stagger: 3.0`, `dmg: 9`.
- `marks`: `max: 3`, `dmg: 15`, `fuse: 6.5`, `warn: 0.9`.
- `ward`: `every: 9.0`, `dur: 2.2`, `dmgMul: 0.5`.
- `collapse`: `every: 6.0`, `warn: 1.0`, `dmg: 20`, `count: 4`, `minW: 400`,
  `minH: 200`, `knock: 90`.
- `rift`: `every: 9.0`, `warn: 0.9`, `dmg: 35`, `safeR: 28`.
- `enrage`: `at: 0.10`, `wind: 0.8`, `rate: 0.75`.
- `attacks`: the six mirror attacks' timings and damage.

The fight length is deliberately endurance-shaped (the design targets
150–210 s). The registry HP is fixed at 2200; effective HP is higher because of
the ward (about 12% mitigation at full uptime) and the echo phase (50% while the
echoes live). If it runs long, lower `echoes.hp` or `echoes.divert` first;
raising the phase `windMul` is the lever that makes it harsher without making
it longer.

Keep the numbers deterministic: all gameplay rolls go through `world.rng`;
timers, positions and telegraphs are pure functions of the simulation. Visual
flicker uses render-time sine waves and `vnoise()` only.

## Validation

Headless run at depth 20 (Node 22, `--experimental-default-type=module`), with a
fake world, a circling player and a reactive dash:

```
PASS registry entry
PASS registered class :: HollowSovereign
PASS hp / radius :: 2200 20
endurance: {"phases":[{"phase":2,"frame":2740,"hp":1648},{"phase":3,"frame":7060,"hp":1099},{"phase":4,"frame":12040,"hp":547}],"maxShades":2,"maxEchoes":2,"maxCollapses":4,"riftSeen":true,"markWarn":true,"maxMarks":3,"enrage":true,"mirror":"warden","lastPhase":4}
PASS phases in order 2,3,4 :: 2,3,4
PASS killed :: hp 0
PASS shades spawned :: 2
PASS echoes spawned :: 2
PASS four floor collapses :: 4
PASS floor reached 400x200 :: 400x200
PASS rift collapse fired
PASS mark warning fired
PASS marks stacked :: 3
PASS enrage fired
PASS mirror kit chosen :: warden
PASS deterministic replay
stationary: {"hits":23,"hp":0,"alive":false} dodging: {"hits":0,"hp":300,"alive":true}
PASS stationary player is punished :: {"hits":23,"hp":0,"alive":false}
PASS dodging player survives :: {"hits":0,"hp":300,"alive":true}
PASS soak run completes :: phase 3 hp 1065 dead false echoes 2
```

Reading it: all four phases are reached in order; both shades, both echoes,
all four floor collapses, a Rift Collapse, the mark warning and the 10%
enrage all fire; the same seed replays identically. A stationary 300 HP player
takes 23 hits and dies, while the same player dashing on telegraphs takes none:
the fight is punishing without being unavoidable.

A separate kit sweep over 16 seeds reached all four mirror kits
(`tempest`, `leviathan`, `warden`, `cinder`) and every attack kind
(`mark_pulse`, `mirror_charge`, `mirror_cone`, `mirror_lane`, `mirror_pull`,
`mirror_slam`, `mirror_volley`, `shadow_lash`, `void_orb`).

## Follow-ups

- Import this module in `main.js` next to the other boss imports; until then
  `makeBoss('hollow_sovereign', ...)` returns the generic data-driven `Boss`.
- `world.killBoss` still prints `WARDEN SLAIN` for every boss and hardcodes the
  Warden palette (`main.js`); the victory flag already works, the banner text
  does not read `b.name` yet.
- The registry's Ascendant variant mods (`collapse_minus`, `echo_plus`) are not
  read by the class yet; each is a small named change when endless mode needs
  them.
- The eclipse currently communicates limited vision with a light ring and the
  shade lanterns rather than a real darkness overlay; a light-map pass in
  `main.js` would make it literal.
- The Hollow Throne room art (throne glyph, void floor tiles) is drawn by the
  boss itself; move it into the room art if the room grows its own dressing.
