# Tidebound Leviathan: fight, integration and tuning

> Code: [`apps/primal-rift/js/boss-leviathan.js`](../../apps/primal-rift/js/boss-leviathan.js)
> Registry data: [`apps/primal-rift/js/bosses.js`](../../apps/primal-rift/js/bosses.js) (`BOSSES.tidebound_leviathan`)
> Design source: [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) §1.3 and §8.1.

The Drowned King Who Circles is the Drowned Vault's boss (stratum 2, depth 8):
a serpent that swims the arena perimeter, floods the floor, and turns the
arena's shape into the fight. `TideboundLeviathan extends Boss` and registers
itself as `tidebound_leviathan`, so `makeBoss()` builds it without `bosses.js`
importing this module.

## Integration

Import the module once for its registration side effect, before any boss is
spawned (next to the other boss imports in `main.js`):

```js
import './boss-leviathan.js';
```

Nothing else is required. `world.spawnBoss(x, y, 'tidebound_leviathan')`, or
the depth-8 room calling `world.spawnBoss(x, y)` with `bossForDepth(8)`, then
builds the real fight through `makeBoss()`.

## Testing at depth 8

In the browser console:

```js
__game.start();                       // fresh run
__game.set({ depth: 8 });              // boss depth
__game.world.spawnBoss(320, 140, 'tidebound_leviathan');
```

Or, once the depth-8 boss room is wired, just descend to depth 8.

Headless (same shape as `bosses.md` §11): make a fake world with `rng`,
`player`, `bounds`, `audio.play`, `particles`, `addText`, `aoe`,
`spawnProjectile`, `spawnEnemy`, `killBoss`, `shake` and `hitstop`, then

```js
const b = makeBoss('tidebound_leviathan', 320, 140, 8, world.rng);
for (let i = 0; i < 12000; i++) {
  if (i % 24 === 0) b.hurt(12, 0, world, { element: i % 40 === 0 ? 'lightning' : 'fire' });
  b.update(1 / 60, world);
}
```

`node --check` on a copy renamed to `.mjs` is the syntax gate. Node 22 can run
the imports directly with `node --experimental-default-type=module`.

## Fight summary

| Phase (HP band) | Name | What changes |
|---|---|---|
| 1 (100–70%) | UNDERTOW | Circles the perimeter. Head takes full damage, body 20%. Tail Sweep, Water Volley, Undertow. |
| 2 (70–35%) | DELUGE | The floor floods; three dry islands. Standing in water soaks you. Eruption joins the pool; a lightning surge crosses the water on a clock. |
| 3 (35–0%) | MAELSTROM | Whirlpool at the centre pulls 40 px/s. Four rotating spouts; dashing through one severs it for good. |
| 50% beat | THE TIDE TURNS | Inside DELUGE: deep flood, surge clock 8 s → 5.5 s, shorter recovery. |
| Under 10% | DROWNING FURY | Permanent flood, surge every 3.5 s, wind-ups ×0.82, spouts refilled, orbit reverses. |

### Attacks

| Attack | Wind | Shape | Damage | Tell | Counterplay |
|---|---|---|---|---|---|
| Tail Sweep | 0.56–0.80 s | lash line from the tail across the arena | 24 (water) | banded line with chevrons | step off the band; the line is locked when the wind-up starts |
| Water Volley | 0.52–0.75 s | 6 radial orbs (+2 flooded, +2 enraged) | 12 each (water) | crest ring with orbiting motes | strafe between orbs |
| Undertow | 0.76–0.80 s | pull 90 px/s for 1.5 s | 0 | closing ring with inward arrows | dash across the pull; islands halve it |
| Eruption (P2+) | 0.63–0.85 s | r 45 at the player's position when the dive began | 28 (water) | dimple ring growing under you | move off the ring; the head is exposed for 4 s after |
| Spout (P3) | 0.60 s | all live spouts erupt | 18 (water) | rings on each spout | leave the columns, or dash through one to sever it |

Every attack keeps a minimum wind-up (0.4 s, 0.6 s for Spout), even when the
registry entry is shorter, and the pool never repeats the same attack twice in
a row.

### Mechanics

- **The body is a wall.** The head is the boss entity; the trailing body follows
  the same orbit and pushes the player out of it, dealing 12 contact damage.
  Hits within 1.15 rad of the head's travel direction are head hits; anything
  else is BODY (×0.2). While diving for an eruption the head is submerged
  (×0.5) and the body is inert.
- **Soak and conduct.** In the flood, standing off an island sets SOAKED.
  Lightning on wet scales deals ×1.5 (CONDUCT), on top of the existing soak
  reaction. The surge itself deals 14, ×1.5 while soaked.
- **The surge.** In DELUGE a lightning surge crosses the water every 8 s
  (5.5 s deep, 3.5 s enraged) after a 1.3 s arc telegraph. On an island it
  cannot reach you; anywhere else it conducts through the water.
- **Islands.** Three dry platforms at `(320,82)`, `(192,232)`, `(448,232)`,
  70×40. They are the only safe floor during a surge.
- **Spouts.** In MAELSTROM four spouts orbit at r 115 on a 4.2 s cycle
  (2.0 s dormant, 0.8 s glow, 1.1 s erupt, 0.3 s fade), offset so one erupts at
  a time. A dash through an erupting or glowing spout severs it permanently.
- **Whirlpool.** From MAELSTROM on, the centre drags the player in at 40 px/s
  (the pull is paused during phase transitions).

## Tuning knobs

Data-driven values live in `BOSSES.tidebound_leviathan` (`bosses.js`) and are
read by the class: `hp: 900`, `radius: 18`, `poise: 160`, `poiseRegen: 5`,
`speed`, `contact: 12`, `phases[].windMul`, `attacks[].wind / act / recover /
dmg / count / speed`, `mechanics.islands / spouts`.

Shape and mechanic constants live in `LEVIATHAN` at the top of
`boss-leviathan.js`:

- `arena` (`rx: 250, ry: 132` around `320,180`), `segments: 13`, `segStep`,
  `segRadius`, `segFalloff`, `orbitSpeed: 0.42`, `windPace: 0.18`.
- `headArc: 1.15`, `bodyMul: 0.2`, `exposedMul: 1.25`, `submergedMul: 0.5`,
  `conductMul: 1.5`.
- `islands`, `island.w / h`.
- `flood.rise / surgeEvery / deepEvery / rageEvery / warn / dmg`.
- `spout.count / orbit / spin / cycle / glowAt / eruptAt / fadeAt / radius / dmg`.
- `whirl: 40`.

Keep the numbers deterministic: all gameplay rolls go through `world.rng`;
orbit, segments, spout timing, flood and surge clocks are pure state. Visual
jitter uses `this.vnoise()` and render-time sine waves only.

## Validation

Headless run at depth 8 (Node 22, `--experimental-default-type=module`):

```
registered class: TideboundLeviathan | name: TIDEBOUND LEVIATHAN | hp: 900 | r: 18
phases reached: 1 -> 2 -> 3
half beat: true | enrage: true | exposed: true | spouts: true | pools: true | max flood: 1.00
dodging player hits: 4 | hp left: 22 | aoes: 3 | projectiles: 6 | killed: true
forced coverage phases: 1 -> 2 -> 3 | half: true | enrage: true | spouts: true | exposed: true
deterministic replay: true
stationary player hits in 30 s: 5 | hp left: 0
frames eaten by hitstop: 324 / 12000
```

A stationary 100 HP player dies inside 30 s; an orbiting player finishes the
fight at 22 HP. The same seed replays identically, and every phase, the 50%
beat, the 10% enrage, the exposed window, spouts and pools were all exercised.
