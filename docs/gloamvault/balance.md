# Gloamvault balance

Measured findings from the GV-012 smoke test and one-off balance probes
(Dec 2026). This is a findings list for a later balance pass - no tuning was
applied in GV-012. Numbers are from the build at the time of writing.

## Method

- **Smoke test** (`apps/gloamvault/test/smoke.mjs`): full scripted runs, three
  classes, used for FPS and end-to-end health.
- **Idle-bot probe** (scratch script, not committed): a run where the player
  never moves, dashes or uses an ability - only auto-attack. This is the
  *floor* of player skill, not a skill model; a real player kites and dodges.
  - 4 combat rooms per class on floor 1 (12 rooms total),
  - 2 Vault Sentinel fights per class on floor 1 (6 fights),
  - headless Chrome, 1280×800, WebGL.
- Scaling numbers are read directly from `src/config.js` (`BALANCE`) and
  `src/enemies.js`.

## Scaling table (from `BALANCE`)

| floor | rooms generated (dungeon.js) | crawler HP @depth 1 | crawler damage @depth 1 | enemies/room @depth 1 | enemies/room @depth 8 | boss HP | boss bolt damage ×0.7 |
|---|---|---|---|---|---|---|---|
| 1 | 10 | 25 | 9 | 3 | 8 | 620 | 9.8 |
| 2 | 11 | 33 | 11 | 4 | 9 | 961 | 12.7 |
| 3 | 12 | 42 | 13 | 6 | 10 | 1302 | 15.7 |
| 4 | 13 | 50 | 15 | 7 | 10 | 1643 | 18.6 |
| 5 | 14 | 58 | 17 | 8 | 10 | 1984 | 21.6 |

Paper DPS: Warden 32 (melee cleave), Strider 32.4 (single target), Emberwright
27 + burn (~36 effective vs one target) + splash. Class HP is 130 / 85 / 75.

`enemySpeed` only adds 4% per floor, and `roomEnemies` caps at 10.

## Measured: floor-1 rooms (idle bot)

| class | room composition | trials | cleared | died | notes |
|---|---|---|---|---|---|
| Warden | crawler | 1 | 1 | 0 | 3.3s, untouched |
| Warden | spitter | 3 | 0 | 3 | 22-39s, 0-1 kills |
| Strider | crawler | 2 | 2 | 0 | ~3s, untouched |
| Strider | spitter | 2 | 0 | 2 | 22s, 1-2 kills |
| Emberwright | crawler / mixed | 3 | 3 | 0 | 2.8-4.0s, 0-9 damage |
| Emberwright | spitter | 1 | 1 | 0 | 2.8s, 7 damage |

Findings:

- **Crawler rooms are free** for every class when standing still - the
  auto-attack kills them before they connect.
- **Spitters are a hard counter to melee.** They hold 210-310px, while
  Warden's actual melee reach is `range + enemy radius` ≈ 113px. Without
  moving, a Warden can never damage them, and dies in every spitter room.
- **Strider barely lands hits on spitters.** He out-ranges them (520px) but
  his bolts are aimed at the target's current position, with no target
  leading. An instrumented run showed a strafing spitter staying at full HP
  for ~20s while bolts passed just behind it, flew off-screen and expired.
  Emberwright's homing embers do hit, and he clears the same room in 2.8s.
- Suggested for a later pass: shorten the spitter retreat band (e.g.
  150-260px) or slow its strafe, and/or lead moving targets when firing
  ranged bolts (`src/player.js`), and/or raise Warden's reach.

## Measured: Vault Sentinel, floor 1 (idle bot, 620 HP)

| class | outcome | duration | boss HP left | player HP left (min during fight) |
|---|---|---|---|---|
| Warden | boss killed 2/2 | 21.8s / 20.7s | 0 | 85 (min 15) / 79 (min 9) |
| Strider | player died 2/2 | 14.6s / 14.1s | 179 / 174 | 0 |
| Emberwright | player died 2/2 | 13.2s / 11.4s | 300 / 354 | 0 |

Findings:

- **The Sentinel does not back off when the player is close.** It strafes at
  its current distance instead, so a stationary melee Warden can out-trade it
  and wins both fights while idle.
- **The two low-HP classes lose while idle**, taking roughly 6-8 HP/s from the
  radial and aimed volleys. Class HP (130 / 85 / 75) matters more than DPS
  (32 / 32.4 / 27) here.
- The aimed 3-bolt volley has no telegraph; dodging it is reaction-only.
- Suggested: lower floor-1 radial bolt count or damage, add a brief
  telegraph to the aimed volley, and/or narrow the class HP spread.

## Measured: FPS

| scenario | avg | min |
|---|---|---|
| Smoke test, Warden run | 59 | 57 |
| Smoke test, Strider run | 56 | 54 |
| Smoke test, Emberwright run | 60 | 60 |
| Idle-bot probes | 60-61 | - |

- No frame-rate regression found; headless WebGL holds ~60fps on floor 1
  with up to 3 enemies on screen.
- Right after the first `Game` scene starts the counter briefly reads ~45fps
  while boot textures/scene objects are created, then recovers within a
  second.
- Not measured: floor 5 with the 10-enemy room cap and many stacked relics;
  worth profiling once those floors are commonly reached.

## Bugs and code notes hit while testing

Recorded, not fixed - these live outside GV-012's touch list.

1. **Ranged bolts don't lead moving targets** (`src/player.js`,
   `rangedAttack`). Against strafing spitters, Strider's shots consistently
   miss. Homing (Emberwright) is unaffected.
2. **Two sources of truth for rooms per floor.** `BALANCE.roomsPerFloor`
   (`src/config.js`) is dead code - `src/dungeon.js` computes its own target,
   so floor 3 generates 12 rooms, not the 13 config says.
3. **Pending-spawn race on room change** (`src/scenes/GameScene.js`).
   `spawnPortal` tweens are not cancelled when a room is unloaded, and
   `loadRoom` resets `pendingSpawns = 0`. A portal from the old room finishing
   in the new one calls `checkRoomClear()`, which can mark a freshly loaded
   room cleared before its enemies spawn. Reachable by leaving the boss room
   while summoned shades are still spawning; low severity.
4. **Delayed upgrade offer from a treasure room** can fire after the player
   has already left it (500ms delay vs 450ms door grace), pausing the next
   room.
5. **Boss HP scaling is fragile** (`src/enemy.js`): the `Boss` constructor
   divides by `BOSS.hp ?? 100`, which only works because `BOSS` has no `hp`
   field today. Give `BOSS` an explicit base HP before adding one.

## Found by the smoke test: kiting stall

A stationary melee player can never reach a Rift Spitter: it keeps 210-310px
away while the Warden's cleave reaches 100px. A human chases (Warden speed 185
> spitter 82), so this is not a soft-lock, but it makes melee feel bad when the
last enemy is a kiter.

Suggested fix for a later balance pass: shrink the spitter's kite band
(e.g. 150-230) or let it hold ground once it is the last enemy in the room.
The smoke test now pulls a stalled enemy into melee after 12s so the harness
does not flake on it.
