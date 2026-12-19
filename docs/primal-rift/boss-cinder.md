# Cinder Colossus: fight, integration and tuning

> Code: [`apps/primal-rift/js/boss-cinder.js`](../../apps/primal-rift/js/boss-cinder.js)
> Registry data: [`apps/primal-rift/js/bosses.js`](../../apps/primal-rift/js/bosses.js) (`BOSSES.cinder_colossus`)
> Design source: [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) §1.2 and §8.1.

The Cinder Colossus is the Ember Gate opener (stratum 1, depth 4): a squat
furnace-golem with a hammer and four floor vents. `CinderColossus extends Boss`
and registers itself as `cinder_colossus`, so `makeBoss()` builds it without
`bosses.js` importing this module.

## Integration

Import the module once for its registration side effect, before any boss is
spawned (for example next to the other boss imports in the run setup):

```js
import './boss-cinder.js';
```

Nothing else is required. `world.spawnBoss(x, y, 'cinder_colossus')`, or the
depth-4 room calling `world.spawnBoss(x, y)` with `bossForDepth(4)`, then builds
the real fight through `makeBoss()`.

## Testing at depth 4

In the browser console:

```js
__game.start();                       // fresh run
__game.set({ depth: 4 });              // boss depth
__game.world.spawnBoss(320, 140, 'cinder_colossus');
```

Or, once the depth-4 boss room is wired, just descend to depth 4.

Headless (same shape as `bosses.md` §11): make a fake world with `rng`,
`player`, `bounds`, `audio.play`, `particles`, `addText`, `aoe`,
`spawnProjectile`, `spawnEnemy`, `killBoss`, `shake` and `hitstop`, then

```js
const b = makeBoss('cinder_colossus', 320, 140, 4, world.rng);
for (let i = 0; i < 6000; i++) {
  if (i % 20 === 0) b.hurt(12, 0, world, { element: 'fire' });
  b.update(1 / 60, world);
}
```

Check that phases 1 → 2 → 3 are reached in order, Overload begins at 10%,
breaking the three nodes executes the boss, and a completed cast heals it to
20%. `node --check` on a copy renamed to `.mjs` is the syntax gate.

## Fight summary

| Phase (HP band) | Name | What changes |
|---|---|---|
| 1 (100–66%) | FORGE | Frontal plates cut damage 40%. Slow, deliberate. Hammerfall cone, Cinder Sweep, Ember Volley. |
| 2 (66–33%) | BELLOWS | Plates open (no frontal DR), speed +25%, Charge added, four vents begin cycling. |
| 3 (33–0%) | MELTDOWN | Core exposed (+50% damage taken), faster attacks, Charge and hammerfall leave 2 s fire patches. |
| 50% beat | FURNACE STOKED | A second visible phase change inside BELLOWS: vent clock +18%, wind-ups and recovery shorter. |
| Under 10% | OVERLOAD | Body invulnerable for a 6 s cast; three 30 HP nodes ring it. Break all three to execute. Fail: arena-wide 45 damage and it heals to 20%. |

### Attacks

| Attack | Wind | Shape | Damage | Tell | Counterplay |
|---|---|---|---|---|---|
| Hammerfall | 0.90 s | cone, reach 64, 1.7 rad | 24 (earth) | gathering wedge and raised hammer | step out of the cone; hit the flank |
| Cinder Sweep | 0.70 s | arc 2.4, reach 46 | 18 (fire) | hammer drags low, edge lines | dash behind: frontal DR is directional |
| Ember Volley | 0.80 s | 8 radial orbs (+2 in P3, +1 stoked) | 8 each (fire) | core flare | strafe between orbs |
| Charge (P2+) | 0.85 s | 170 px line at 240 px/s | 20 (fire) | scorch line | sidestep, then punish the 1 s recovery |

Every attack has its own wind-up; the pool never repeats the same attack twice
in a row.

### Mechanics

- **Armor with a back.** In FORGE a hit from the facing hemisphere is reduced
  40% (`×0.6`) unless it is Earth, the boss is staggered, or the plates are
  broken. The facing turns at 3.4 rad/s and locks during a wind-up, so a dash
  behind the hammer is real back damage. A glowing vent on the back marks it.
- **Vents (P2+).** Four vents cycle 6 s (3.6 dormant, 0.6 glow, 1.2 erupt,
  0.6 fade), offset 1.5 s so one erupts every 1.5 s. An eruption is r 26, deals
  12 to the player and 60 to the Colossus. A boss caught in one is staggered
  2 s and its plates stay broken 4 s (during which it takes +20%).
- **Overload.** At 10% HP the body is warded: only a blow aimed at a node's own
  face (within 0.7 rad) connects, so the player must circle the ring. The cast
  clock runs 6 s while the vents erupt at double rate. Three nodes at 40 px,
  30 HP each. All three broken = instant kill with full reward. Cast completed =
  45 arena damage and a heal to 20%.

## Tuning knobs

Data-driven values live in `BOSSES.cinder_colossus` (`bosses.js`) and are read
by the class, so they can be tuned without touching the fight code:

- `hp: 620`, `radius`, `poise`, `poiseRegen`, `speed`.
- `phases[].windMul` and `attacks[].wind / act / recover / dmg`.
- `mechanics.vents`: `cycle`, `glow`, `erupt`, `fade`, `offset`, `radius`,
  `dmg`, `bossDmg`, `stagger`, `points`.
- `mechanics.overload`: `at`, `duration`, `nodes`, `nodeHp`, `ring`, `failDmg`,
  `failHealTo`.

Fight-specific constants at the top of `boss-cinder.js` and in the class:

- `HAMMER_ARC = 1.7` (hammer cone width), `NODE_RING = 40`,
  `NODE_CONE = 0.7` (how precisely a node must be faced).
- `staggerDur = 2.0` (vent stagger), frontal armor `×0.6`, broken plates
  `×1.2`, exposed core `×1.5`.
- Stoked vent rate `1.18`, Overload vent rate `2`, fire patch life `2.0 s` /
  `8` damage, charge trail every `0.1 s` in MELTDOWN.

Keep the numbers deterministic: all gameplay rolls go through `world.rng`;
vent timing, node placement and telegraphs are pure state. Visual flicker uses
render-time sine waves only.
