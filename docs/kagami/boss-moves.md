# KAGAMI 5.2 — Boss move tables

Design reference for the three boss duels. Each row is one committed move:
what the tell is, when it locks, when it resolves and what answers it.
All values come from `apps/kagami/js/game.js` (60 Hz clock).

## Bell Widow (shrine, 540 HP, P2 speed ×0.86)

| ID | Move | When | Aim / lock | Resolution | Parry | Recovery / notes |
|---|---|---|---|---|---|---|
| W1 | BELL SWING | P1, P2 | arc r104, 2.1 rad; .62 s (P2 .533 s); tracks 42% then locks (`tel.ax/ay`) | fires at windup end; 2 dmg inside arc + r; `slashFx` amber | parry staggers `stunT .9`, cancels W2 | `busy .98` (P2 .843), `cd .32` (P2 .275) |
| W2 | SECOND CUT | P2 only | scheduled +.32 s after W1 fires; arc r118, 2.35 rad, .36 s; tracks 34% then locks | 2 dmg; vermilion slash | parryable | skipped if W1 was parried/stunned or boss dead/transition; `busy ≈ .72` from schedule |
| W3 | TOLL / DEEP TOLL | P1, P2 | circle r26 at boss, .5 s (P2 .43 s) | `glassBell` mandala; ring 34→236 over .78 s from startDelay .52 s; P2 second ring 34→236/.62 s from 1.15 s | rings parryable | `busy 1.35` (P2 1.16), `cd .4` |
| W4 | TOSS / GRAVE TOSS | P1, P2 | circle r58 at locked player spot, .74 s (P2 .636 s) | 2 dmg + `glassShatter` + embers | n/a (ground circle) | `busy 1.0` (P2 .86) |
| W5 | BELL ECHO | P2 only | +.78 s after W4 telegraph ends (P2 .67 s); same spot, circle r52, .44 s | 2 dmg + vermilion `glassShatter` | n/a | skipped if stunned/dead/transition; `busy .5` |
| W6 | BELL CHARGE | P2 sequence | line len min(196, d+60), width 48, .58 s (P2 .5 s) | dash .22 s, 2 dmg on overlap, trail puffs | parryable | `busy 1.12`, `cd .35` |

Sequences — P1: `swing, toll, toss, swing, toss`. P2: `swing, charge,
toll, toss, swing, charge, toll`. Overrides: closer than 70 px → `swing`;
beyond 230 px → `charge` becomes `toss`.

## Ink Crane (bamboo, 640 HP, P2 speed ×0.84)

| ID | Move | When | Aim / lock | Resolution | Parry | Recovery / notes |
|---|---|---|---|---|---|---|
| C1 | INK SWEEP / INK FAN | P1, P2 | wave lanes from boss: P1 2 lines ±.22 rad, P2 3 lines −.34/0/+.34; width 22, .58 s (P2 .487 s) | each onFire spawns wave r12, 240 px/s, 1 dmg | waves parryable | `busy .95` (P2 .8), `cd .35` |
| C2 | RETURN STROKE | P2 only | +`dur + .14 s` after C1 telegraph created; line r300, width 24, .46 s; tracks 36% then locks | wave r12, 260 px/s, vermilion, 1 dmg | parryable | skipped if stunned/dead; `busy .62` |
| C3 | DIVE | P1, P2 | line len min(310, d+40), width 56, .72 s (P2 .605 s) | dash .24 s, 2 dmg; lands ink pool r44 (1 dmg/tick .8 s, lives 2.6 s); P2 adds ring 28→118 over .62 s startDelay .28 s | dash hit parryable | `busy 1.35` (P2 1.134), `cd .4` |
| C4 | FEATHER FAN | P1, P2 | 5 line telegraphs width 16, .5 s (P2 .42 s), spread ±.4 rad | each line fires feather r7, 290 px/s, 1 dmg | projectiles parryable + flipped | `busy .95` (P2 .8) |
| C5 | SECOND FAN | P2 only | +`dur + .12 s` after C4 created; re-aimed at player's then position, offset fan ±.4 rad, 5 width-16 lines, .42 s | 5 vermilion feathers r7, 300 px/s | projectiles parryable | skipped if stunned/dead; `busy .62` |
| C6 | INK STORM / DEEP STORM | P1, P2 | 6 (P2 8) circles r36 centered on keeper then ring around; delays .66 s + i×.06 s (×speedUp) | 1 dmg inside circle + ink burst | n/a | `busy 1.85` (P2 1.72), `cd .45` |

Sequences — P1: `sweep, dive, feathers, sweep, dive`. P2: `sweep, dive,
storm, feathers, sweep, dive, storm`.

## Mirror Thief (sanctum, 780 HP, P2 speed ×0.82)

| ID | Move | When | Aim / lock | Resolution | Parry / defense | Recovery / notes |
|---|---|---|---|---|---|---|
| T1 | SHADE / MIRROR DASH | P1, P2 | line len min(206, d+70), width 46, .5 s (P2 .41 s) | dash .2 s, 2 dmg on overlap, trail puffs | dash hit parryable; stance? no | `busy .92` (P2 .754), `cd .35` |
| T2 | MIRROR BURST | P2 only | +.24 s after T1 telegraph ends; circle r46 at landing spot, .42 s | 1 dmg + `mirrorBurst` + ring | n/a | skipped if stunned/dead; `busy .52` |
| T3 | MIRROR STANCE | P1, P2 | stance .85 s (P2 .697 s), ring + `mirrorBurst` | hit during stance → `MIRRORED` (1 dmg if player not i-frame/dashing, hop-back dash .2 s, hitstop .09, slow-mo .16); if untouched on expiry fires 3 blades 280 px/s | do not hit; wait / bait blades | `busy 1.15`, `cd .35`, `stanceCd 4.2` (P2 3.0) |
| T4 | BLADE RAIN / DEEP | P1, P2 | 5 circles r34: keeper then 4 around at r≈96×50; delays .62 + i×.08 ×speedUp | 1 dmg + slash + `mirrorCut` | n/a | `busy 1.8` (P2 1.476), `cd .45` |
| T5 | MIRROR HAIL | P2 only | +.3 s after T4 telegraphs created; 4 circles r34 around keeper's then-spot, delays .5 + i×.05 | 1 dmg + vermilion slash | n/a | skipped if stunned/dead; `busy .9` |
| T6 | TWIN CUT | P2 only | first line width 42, .5 s (P2 .41 s) at aim −.42 rad, locked | 2 dmg inside line lane | n/a | `busy 1.15` (P2 .943), `cd .4` |
| T7 | SECOND CUT | P2 only | +.5 s ×speedUp +.06 s after T6 created; line width 42, .48 s ×speedUp, tracks 40% then locks, cross angle +.42 rad from keeper's then-spot | 2 dmg, vermilion slash | after lock dodge | skipped if stunned/dead; `busy .48×speedUp + .18` |

Sequences — P1: `dash, stance, dash, stance`. P2: `dash, stance, rain,
dash, twin, stance, dash`. Stance is skipped while `stanceCd > 0`.

## Replay evidence (deterministic QA)

`scripts/kagami-qa.mjs` 5.2 contracts:

- **W1 track/lock**: creates tracked arc; after moving left `tel.ax < -0.5`;
  after track window `locked === true` and `ax` stays fixed when the keeper
  teleports to the far right.
- **W2 queue + parry cancel**: no-parry P2 swing → `lastMove === 'SECOND CUT'`
  with an arc range 118 telegraph; parry at `t ≥ dur − .07` → `PARRY`,
  `stunT > 0`, no `SECOND CUT` in the next 70 ticks.
- **C4/C5**: P1 `cycle=2` feather move → 5 width-16 line telegraphs, ≥5
  feather projectiles; P2 `cycle=0` sweep → 3 width-22 lines and tracked
  width-24 RETURN STROKE.
- **W5**: P2 `cycle=3` toss → `lastMove === 'BELL ECHO'` with circle r52
  telegraph at the locked spot.
- **T6/T7**: P2 `cycle=4` twin → first width-42 line, `TWIN CUT` then
  `SECOND CUT` ≥20 ticks later with its own line telegraph.

Known untested edge cases: late entry into an active ring, boss dying during
a `later(...)` follow-up (guarded by `bossCanFollow` but not covered by a
dedicated test), and player dash/flip i-frame overlap at exact tick
boundaries.
