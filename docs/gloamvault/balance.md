# Gloamvault balance

Measured findings from the GV-012 smoke test and one-off balance probes
(Dec 2026). This is a findings list for a later balance pass - no tuning was
applied in GV-012. Numbers are from the build at the time of writing.

## GV-021 reward cadence and buildcraft

This pass covers offers, relic caps, floor pacing and the enemy-side
compensation for the wave's lower player attack rates. It touches only
`src/config.js`, `src/upgrades.js`, `src/dungeon.js`, `src/enemies.js` and
`src/enemy.js`.

### DPS assumptions (record these before reading any number below)

The orchestrator is lowering player attack rates this wave in
`classes.js`/`player.js` (not this item's files). These values were tuned for:

| class | pre-nerf paper DPS | assumed post-nerf DPS | notes |
|---|---|---|---|
| Warden | 32 (cleave) | ~24 single target | cleave still hits several bodies |
| Strider | 32.4 | ~24 single target | no target leading (known issue) |
| Emberwright | 27 + burn (~36 vs one) | ~20 + burn (~27) | splash makes packs cheaper |

So this is a **-25% DPS assumption**. If the final attack rates differ by a
different factor, scale `enemyHealth`/`enemyDamage` by the ratio: enemy HP eats
the inverse of the DPS change, damage eats a fraction of it.

Time-to-kill targets that follow from 24 DPS: trash 1.0-2.0 s, elite 4-6 s,
floor-1 boss ~26 s of pure uptime. Threat is deliberately not added as HP
(that only makes fights long); it is added as damage, speed and bodies.

### Difficulty curve changes (`src/config.js` `BALANCE`)

| knob | before | after | why |
|---|---|---|---|
| `enemyHealth` | `1 + 0.32(f-1) + 0.05d` | `1 + 0.30(f-1) + 0.055d` | Floors 1-3 keep roughly the same HP (lower floor term offsets the depth term) so slower attacks do not turn trash into sponges; later floors still climb. |
| `enemyDamage` | `1 + 0.2(f-1) + 0.03d` | `1 + 0.22(f-1) + 0.035d` | The real threat knob. A floor-3 depth-8 crawler now hits for 17 instead of 15. |
| `enemySpeed` | `1 + 0.04(f-1)` | `1 + 0.05(f-1)` | Faster floors 2-5 make positioning matter; the player is still faster than every trash mob. |
| `roomEnemies` | `min(9, 2.2 + 0.65d + 1.15(f-1) + mod)` | `min(9, 2.5 + 0.72d + 1.25(f-1) + mod)` | +1 body in the mid-depth rooms of floors 1-3 (floor 1 depth 8: 7 -> 8, floor 2 depth 4: 6 -> 7). The 9 cap is kept for frame time. |

Scaling table after the pass (crawler = 24 HP / 10 damage base):

| floor | enemies/room @d1 | @d8 | crawler HP @d1 | @d8 | crawler damage @d1 | @d8 | boss HP |
|---|---|---|---|---|---|---|---|
| 1 | 3 | 8 | 25 | 35 | 10.4 | 12.8 | 620 |
| 2 | 4 | 9 | 33 | 42 | 12.6 | 15.0 | 930 |
| 3 | 6 | 9 | 40 | 49 | 14.8 | 17.2 | 1240 |
| 4 | 7 | 9 | 47 | 56 | 17.0 | 19.4 | 1550 |
| 5 | 8 | 9 | 54 | 63 | 19.2 | 21.6 | 1860 |

### Pressure sawtooth (intended curve)

Every floor is a fresh dungeon, so depth is a decent proxy for "how far in":
depth 0 is the start room, the boss sits in the deepest room.

```
pressure
  ^        boss peak
  |       /\
  |      /  \        boss peak
  |  /\/    \      /\
  | /   reward dip \/  reward dip
  |/ (treasure/shop)  (treasure/shop)
  +--------------------------------> rooms
   floor N        descend (dip)   floor N+1
```

- **Climb:** `enemyHealth`, `enemyDamage` and the affix chance all rise with
  room depth; `roomEnemies` rises with depth too (table above).
- **Reward dip:** treasure, shop, fountain, secret and start rooms spawn no
  enemies, and they are placed among the deeper rooms. The dip is visible on
  the map because room glyphs show the type before you pick a door.
- **Descend dip:** depth resets to 0 and the player heals 25% on descend.
- **Peak:** the boss room is always the deepest room, with the boss HP table
  above.

### Offer curation (`src/upgrades.js` `OFFER`)

`pickUpgrades` now weights each candidate instead of drawing flat rarity:

```
weight = rarityWeight(rarity, floor)
       / (1 + 0.55 * stacksOwned)          // duplicate dimming
       * min(2.4, 1 + 0.4 * affinity)      // build affinity
       * pity (rare/epic only)
```

- `affinity` = matching staff tags on owned relics, capped at 3 per tag, plus
  `0.6` for a tag that has been dry for 2+ offers (`tagPityAfter`).
- Pity: after 2 offers with no non-common pick, rare/epic weight grows by
  `0.25` per dry offer, capped at `1.75x`.
- Duplicate dimming halves-ish a relic's odds per stack, so compounding
  relics fade out instead of filling every offer.
- The affinity multiplier is capped at `2.4x` so off-build relics keep
  appearing - curate, do not railroad.

Probe (1500 offers each, floor 3, 6 relics owned): a burn-tag relic appears in
`24%` of offers with no burn build and `35%` with four burn relics. Cursed
offers: at most one per offer, one is forced after 3 dry offers (probe: 13 of
40 offers, max dry streak 3).

### Rarity gating by floor (`src/upgrades.js` `RARITY`)

| rarity | floor 1 | floor 2 | floor 3 | floor 5 |
|---|---|---|---|---|
| common | 10 | 9.3 | 8.6 | 7.2 |
| rare | 5 | 5.45 | 5.9 | 6.8 |
| epic | gated | 2.3 | 2.6 | 3.2 |

Epics only exist from floor 2, so a first floor cannot hand out a
run-defining relic in room two. Rares are available immediately. A treasure
chest that asks for a gated rarity falls back to the full pool instead of
offering nothing.

### Power split target

Documented target, not a measured claim: **in-run relics ~60%**, **meta
~15-20%**, **skill ~20-25%** of a deep run's power.

- In-run: 40+ relics, multiplicative, and the only source that scales with
  floor - hence the largest share.
- Meta: 9 upgrades with capped ranks (max 5), flat bonuses baked in at run
  start - strong early, naturally diluting later, which is why the share is
  a band and not a point.
- Skill: positioning, dash timing, ability timing; the difficulty curve is
  tuned around a player who kites, not one who stands still.

### New enabling relics (5)

All max 1 so a line of play cannot become the new baseline:

| relic | rarity | tags | effect |
|---|---|---|---|
| Blink Strike | rare | swift | Your dash detonates a shockwave (90% attack damage, 86px). Turns the defensive button into offense. |
| Last Light | epic | blood/bulwark | -35% max HP, +8% lifesteal, +18 thorns, +50% execute. A low-HP bruiser line with a real cost. |
| Hollow Point | rare | hunter/projectile | +1 pierce, +45% execute, +25% crit damage. A finisher line. |
| Overclock | epic | storm/crit | Every 6th attack crits, -15% ability cooldown. Engines the guaranteed-crit line. |
| Thorn Crown | rare | bulwark/blood | +20 thorns, each hit taken heals 4% max HP. Turns face-tanking into sustain. |

Blink Strike and Thorn Crown wrap the player instance's own `dash` /
`takeDamage` from their `apply()` - no edit to `player.js`, and both are
removed with the run.

### Compounding caps (`src/upgrades.js` `STAT_CAPS`)

Applied inside every relic and set bonus that touches these stats:

| stat | cap | reason |
|---|---|---|
| projectiles | 6 | beyond this the screen is soup, not a build |
| pierce | 5 | every bolt already crosses a room |
| attackRate | 6 /s | avoids a zero-frame attack loop |
| critChance | 60% | crits stay a payoff, not the default |
| lifesteal | 15% | stops immortality stacking |
| resetChance | 45% | ability every kill otherwise |
| echoChance | 50% | double attacks stay special |
| splash | 140 | room-wide splash otherwise |
| burn | 40 | burn already ticks 2-3 times |

Cursed relics that touch a capped stat store the *actual* gain in
`curseState` so a fountain cleanse removes exactly what was added.

### Decision density

- **Risk forks (`src/dungeon.js` `arrangeForks`):** types are swapped between
  existing rooms (never added) so a junction has an elite door next to a
  treasure door, a hazard next to a fountain, or an elite next to a shop.
  Probe over 300 seeds: 1-2 forks per floor (avg 1.27 on floor 1, where there
  is only one elite). Together with the shop and the cursed offer this is
  3+ real choices per floor.
- **Cursed chest cadence:** after 3 clean offers, one of the next three
  cards is cursed (power + price). You can always decline it.
- **Shop:** 3 stock items at 30 / 12 / 35 gloam. A floor yields roughly
  100-130 gloam, so the shop is a "what do I actually need" stop, not a
  shopping spree. Making the stock literally unaffordable-pair would need
  `rollShopStock` in `GameScene.js` (follow-up, not this item's files).

### Meta payout and on-ramp

- Every pickup adds to `run.gloam`, and `endRun` banks it on death or cash-out,
  so a floor-1 death pays something as long as one gloam was collected.
- A typical floor-1 run banks ~100+ gloam; the cheapest meta ranks cost 10-25,
  so the first run buys 2-4 unlocks. That is the front-loaded cadence the meta
  shop was built for.
- A guaranteed minimum payout for a zero-kill death would need a change in
  `GameScene.endRun` (not this item's files) - flagged as a follow-up.

### Enemy roster changes (`src/enemies.js`, `src/enemy.js`)

| enemy | change |
|---|---|
| crawler | speed 112 -> 118, damage 9 -> 10 |
| spitter | HP 20 -> 22, speed 82 -> 86, damage 7 -> 8 |
| charger | HP 44 -> 46, speed 92 -> 96, damage 12 -> 14, `minDepth` 3 -> 2 |
| wisp | damage 6 -> 7 |
| splitter | damage 11 -> 12 |
| splitling | damage 5 -> 6 |
| brute | HP 110 -> 118, speed 62 -> 66, damage 18 -> 20 |
| Sentinel | contact 14 -> 16 |
| Colossus | contact 14 -> 15 |
| Choir | contact 11 -> 13 |

In `src/enemy.js`, elite-affix chance now scales with room depth
(`x(1 + min(0.15, 0.02 * depth))`), which is the rising half of the sawtooth;
the guaranteed affix in elite rooms is unchanged.

### Verification

- `bash scripts/build.sh` then `node apps/gloamvault/test/smoke.mjs`: see the
  item Notes for the run result. The smoke test heals a bot below 40% HP, so
  it proves the run completes; the difficulty claims above are from the
  scaling tables, not from the bot's survival.

## GV-018 content and balance pass

The first tuning pass, driven by the GV-012 findings plus a scripted probe (one
combat room per class per floor with a chase bot, then a 10s idle boss fight,
no relics, headless Chrome 1280×800). The probe is a floor of skill, not a
skill model: it never dodges and starts every floor with base stats.

### Difficulty curve changes (`src/config.js` `BALANCE`)

| knob | before | after | why |
|---|---|---|---|
| `enemyHealth` | `1 + 0.34(f-1) + 0.05d` | `1 + 0.32(f-1) + 0.05d` | Trash HP compounds with the room cap; no-relic probes were being swarmed down on floors 3-5. |
| `enemyDamage` | `1 + 0.22(f-1) + 0.03d` | `1 + 0.2(f-1) + 0.03d` | Same spike, one hit at a time: a floor-5 crawler hit for 17×9 = 153% of a Strider's max HP. |
| `roomEnemies` | `min(10, round(2.5 + 0.7d + 1.2(f-1)))` | `min(9, round(2.2 + 0.65d + 1.15(f-1) + mod.enemyBonus))` | Fewer simultaneous bodies: less swarm burst and frame-time headroom. Floor-1 depth-8 room: 8 → 7. |
| `bossHealth` | `620 * (1 + 0.55(f-1))` | `620 * (1 + 0.5(f-1))` | Low-DPS classes took too long per boss. Floor 5: 1984 → 1860. |
| `bossDamage` | `1 + 0.3(f-1)` | `0.9 + 0.22(f-1)` | The floor-1 Sentinel could take a third of a low-HP class per volley. Floor 1: 1.0 → 0.9, floor 5: 2.2 → 1.78. |
| `roomsPerFloor` | dead code (`10 + 1.5(f-1)`) | `10 + (f-1) + mod.extraRoom`, used by `dungeon.js` | Removes the two sources of truth (old code note 2). Room counts stay 10/11/12/13/14. |

### Boss tuning (`src/enemies.js`, Emberbound Colossus)

Floors 2 and 5 are the Colossus, and the idle probe died there on every class
while the Sentinel and Choir floors survived. It hugs the player, so contact
was its dominant damage. Contact 18 → 14, slam radius 120 → 108, radial bolt
count `[8, 10, 14]` → `[7, 9, 12]`. It still hits hardest when it lands.

### Kiting stall (fixed)

The Rift Spitter's kite band was 210-310px while a Warden's cleave reaches
~113px. The band is now 190-290px normally, and **70-110px with a hold-ground
strafe when it is the last living enemy**, so a melee player can always finish
the room. Verified with a scratch probe: a stationary Warden cleared a lone
spitter in 5.2s at full HP. The fix lives in `Enemy.kite()` (`src/enemy.js`),
which was not in the item's Touch list but also not on its do-not-edit list;
the band itself is data in `src/enemies.js`.

### Floor modifiers (`src/config.js` `FLOOR_MODIFIERS`, applied in `src/dungeon.js`)

One per floor, cycling every five floors:

| floor | modifier | effect |
|---|---|---|
| 1 | Steady Vault | none |
| 2 | Ember Tide | every combat/elite room gets an ember hazard |
| 3 | Frozen Archive | +1 ruin block per room, +1 hazard room |
| 4 | Restless Choir | +1 elite room |
| 5 | Gilded Dark | +1 treasure room, +1 enemy per room |

### New relics (`src/upgrades.js`)

Ten relics that lean on build tags rather than raw stats: Keen Eye, Gloam
Lantern (common); Hunter's Mark, Sanguine Fang, Cinder Lash, Bastion Heart,
Storm Sigil, Splinter Core (rare); Thunderhead, Ricochet Rune (epic). Two new
synergy sets: **Hunter** (2: +25% damage to low-HP enemies, +5% crit) and
**Storm** (2: +20% ability power, -10% ability cooldown). Pool: 27 → 37
relics.

### New scaling table

| floor | rooms | crawler HP @d1 | crawler damage @d1 | enemies/room @d1 | enemies/room @d8 | boss HP | boss damage ×0.7 |
|---|---|---|---|---|---|---|---|
| 1 | 10 | 25 | 9 | 3 | 7 | 620 | 8.8 |
| 2 | 11 | 33 | 11 | 4 | 9 | 930 | 11.0 |
| 3 | 12 | 41 | 13 | 5 | 9 | 1240 | 13.1 |
| 4 | 13 | 48 | 15 | 6 | 9 | 1550 | 15.3 |
| 5 | 14 | 56 | 16 | 8 | 9 | 1860 | 17.4 |

### Probe results (before → after)

One combat room and one boss per class per floor, no relics:

| class | rooms cleared | boss fights survived |
|---|---|---|
| Warden | 2/5 → 3/5 | 3/5 → 3/5 |
| Strider | 1/5 → 2/5 | 3/5 → 3/5 |
| Emberwright | 1/5 → 1/5 | 3/5 → 3/5 |
| **total** | **4/15 → 6/15** | **9/15 → 9/15** |

Average boss HP lost in the final boss probe: Warden 71, Strider 62,
Emberwright 54 (baseline 78 / 68 / 54). Room samples are one room each with
random composition, so treat them as directional. The remaining boss deaths
are all the Colossus floors with an idle player standing in contact range -
expected, not a curve failure.

### FPS

Smoke test after the pass: Warden 61 avg / 60 min, Strider 61/60,
Emberwright 61/61. The floor-5 boss probe dips to ~52 min / 55 avg in
headless Chrome; bolt/particle pooling in `GameScene` is the follow-up (not
this item's files).

## GV-012 baseline findings (historical)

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

## Scaling table (GV-012 baseline, kept for history)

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

*(Fixed in GV-018: the band is 190-290, and a lone spitter holds ground at
70-110. See the GV-018 section above.)*
