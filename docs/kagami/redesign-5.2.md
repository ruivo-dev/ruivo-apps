# KAGAMI 5.2 — Duel

*The boss-combat pass. Every boss move is now a committed, telegraphed beat:
aim tracks for the first part of the wind-up, then locks; phase 2 adds a
second decision with its own fresh tell; parrying the first beat answers the
follow-up; every move has a name, a pose and its own effect.*

Design rules came from the installed `game-bosses` skill (commit before
contact, one table row per move, resolve the strike once, add a second
decision in phase 2, leave a punish window, cancel follow-ups on stagger or
death). Move tables live in `boss-moves.md`.

## Aim that tracks, then locks

`updateTelegraphs` supports `trackSrc`, `trackT`, `locked` on any telegraph.
While `t.t < dur * trackT` the telegraph re-aims at the keeper; after that
`ax/ay` freeze and `onFire` resolves against the frozen lane. The result:
walking during the early tell is not enough — you must step after the lock,
and the boss cannot adjust the final arc.

- Bell Widow swings track 42% then lock.
- Her P2 SECOND CUT tracks 34%; Crane RETURN STROKE and Thief second cut 40%.

## Bell Widow — Shrine boss

| Move | Phase | Tell | Contact | Defense / follow-up |
|---|---|---|---|---|
| **BELL SWING** | 1, 2 | arc 104 / 2.1 rad, .62 s (P2 .533 s), track 42% then lock | 2 dmg at fire; `slashFx` + shake | parry staggers; P2 queues **SECOND CUT** |
| **SECOND CUT** | 2 | +.32 s after swing, own arc 118 / 2.35 rad, .36 s, track 34%, callout | 2 dmg; vermilion slash | **cancelled** if first cut was parried / boss stunned |
| **TOLL / DEEP TOLL** | 1, 2 | circle r26, .5 s (P2 .43 s) | `glassBell` mandala + ring 34→236 over .78 s; P2 adds a second ring delayed +.63 s | parryable rings; dash through after the ring passes |
| **TOSS / GRAVE TOSS** | 1, 2 | locked circle r58, .74 s (P2 .636 s) | 2 dmg + `glassShatter` blast | P2 leaves **BELL ECHO** |
| **BELL ECHO** | 2 | +.78 s after toss, same spot, circle r52, .44 s, vermilion callout | 2 dmg + shatter at the locked spot | cancelled if stunned/dead; don't greedily step back in |
| **BELL CHARGE** | 2 sequence | line len ≤196, .58 s (P2 .5 s) | dash .22 s, 2 dmg, trail puffs | parryable; sidestep the lane |

P2 sequence: `swing, charge, toll, toss, swing, charge, toll`. Busy/cd values
keep a ~.3 s recovery window after each beat.

## Ink Crane — Bamboo boss

| Move | Phase | Tell | Contact | Defense / follow-up |
|---|---|---|---|---|
| **INK SWEEP / INK FAN** | 1, 2 | 2 lines ±.22 (P1) or 3 lines −.34/0/+.34 (P2), .58 s (P2 .487 s), width 22 | ink waves, 240 px/s, 1 dmg | step out of lanes / parry waves |
| **RETURN STROKE** | 2 | +.14 s after fan, tracked 36%, line .46 s, width 24, vermilion wave | 260 px/s, 1 dmg | re-aims then locks; dodge after lock |
| **DIVE** | 1, 2 | line len ≤310, width 56, .72 s (P2 .605 s); folds into dive cutout | dash .24 s, 2 dmg; leaves ink puddle (1 dmg/tick); P2 adds expanding ring 28→118 +.28 s after landing | sidestep lane, stay off puddle/ring |
| **FEATHER FAN** | 1, 2 | 5 lines width 16, .5 s (P2 .42 s), one per feather | five feathers, 290 px/s, 1 dmg | step out of the fan |
| **SECOND FAN** | 2 | +.12 s after first fan, re-aimed at keeper's current spot, 5 lines | five vermilion feathers, 300 px/s, 1 dmg | fresh fan tell; keep moving |
| **INK STORM / DEEP** | 1, 2 | 6 circles (P2 8), r36, staggered .06 s, .66 s+ | 1 dmg per circle, ink burst | keep moving to gaps |

P2 sequence: `sweep, dive, storm, feathers, sweep, dive, storm`; P2 speed
factor .84.

## Mirror Thief — Sanctum boss

| Move | Phase | Tell | Contact | Defense / follow-up |
|---|---|---|---|---|
| **SHADE / MIRROR DASH** | 1, 2 | line len ≤206, width 46, .5 s (P2 .41 s) | dash .2 s, 2 dmg | sidestep / dash through; P2 adds BURST |
| **MIRROR BURST** | 2 | +.24 s after dash, circle r46 at landing spot, .42 s | 1 dmg + `mirrorBurst` | step off the landing spot |
| **MIRROR STANCE** | 1, 2 | .85 s (P2 .697 s) guard stance, ring | counters a greedy hit (`MIRRORED`, 1 dmg, hops back); if untouched fires 3 blades | wait / bait, punish after the blades |
| **BLADE RAIN** | 1, 2 | 5 circles r34 staggered .08 s, .62 s+, collapsed around keeper | 1 dmg each + slash | walk out of overlapping circles |
| **MIRROR HAIL** | 2 | +.3 s after rain, 4 circles r34 around keeper's then-spot, .5 s | 1 dmg + vermilion slash | keep moving after the first set |
| **TWIN CUT** | 2 | first line width 42, .41 s at aim −.42 rad | 2 dmg, `slashFx` | first cut is locked and hits at .41 s |
| **SECOND CUT** | 2 | +.06 s after first cut, own line .48 s tracking 40%, cross angle | 2 dmg, vermilion slash | separate tell; dash/roll after it locks |

P2 sequence: `dash, stance, rain, dash, twin, stance, dash`; P2 speed factor
.82. Stance cooldown gates repeat stances.

## Presentation

- **Callouts**: `bossCall(b, move, name, color)` floats the move name above
  the boss, stores `b.move` (for pose selection) and `b.lastMove` (for QA).
- **Move-specific poses**: Thief draws its dash cutout while dashing, cast
  frame for rain stacks, atk2 for twin cuts, parry stance for guard/burst;
  Crane folds into dive cutout during dive wind-up and flaps faster during
  sweep/storm/feathers; Widow keeps the eased wind-up/strike with slam
  poses.
- **VFX**: `glassBell` + `glassShatter` on Widow bell beats, `mirrorBurst` /
  `mirrorCut` on Thief beats, `petalStorm` on boss death, and colored trail
  puffs + petals during every boss dash.

## Verification

`scripts/kagami-qa.mjs` → **51/51, 0 console errors**. New contracts:

1. Bell Widow swing creates a `trackSrc` telegraph, follows the keeper left
   while tracking, then freezes (`locked`) with stable `ax`.
2. P2 swing without parry queues `SECOND CUT` (arc 118 / 2.35); parrying the
   first cut at the right tick staggers her and no `SECOND CUT` appears.
3. Crane FEATHER FAN creates 5 width-16 line telegraphs that resolve into ≥5
   feather projectiles; P2 INK FAN creates 3 width-22 lines and queues a
   tracked width-24 RETURN STROKE.
4. P2 TOSS queues BELL ECHO with a circle r52 telegraph at the locked spot.
5. P2 TWIN CUT shows a first width-42 line, then `SECOND CUT` at least 20
   ticks later with its own line.

Artifacts (untracked in `qa-shots/`):
`kagami-5.2-before-after-bosses.png`,
`kagami-5.2-boss-duel-reel.webm` (15 s, 1280×720 VP9, verified frame-by-frame
in Chromium).

## Files changed

- `js/game.js` (boss state, `bossCall`/`bossCanFollow`, track-lock
  `updateTelegraphs`, rewritten `updateBellWidow`, `updateInkCrane`,
  `updateMirrorThief`, dash trails, boss VFX, boss death petal storm)
- `js/render.js` (`pickBossFrame` move-specific poses, footer `v5.2 · DUEL`)
- `js/main.js` (`ART_VERSION` 52), `scripts/kagami-qa.mjs` (+5 contracts)
- `docs/kagami/redesign-5.2.md`, `boss-moves.md`, `architecture.md`,
  `combat-animation-standard.md`, `CHANGELOG.md`, backlog KG-066
