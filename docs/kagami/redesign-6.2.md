# KAGAMI 6.2 — Fluid

*The movement and combat-feel pass. The 6.0/6.1 arenas finally look like a
top-down action game; 6.2 removes the friction between the player and the
keeper: instant heavy, hold-to-cleave, soft auto-aim on every swing, dash
cancel out of slow startups, isotropic movement, short cast recovery and no
slow-motion tax on regular kills.*

## Why it felt clunky

Audit of the 6.1 build:

1. **Every regular kill triggered a 0.22 s slow-motion beat** — clearing a
   5-enemy wave meant five time-dilated kills, stop-start stop-start.
2. **Heavy was press-and-release.** Pressing K entered a rooted `charge`
   state, waited for key-up, and only then chose HEAVY (<0.13 s held) or
   CLEAVE (≥0.13 s). Every heavy had key-up latency and a hidden timer.
3. **Moving attacks swung where you ran.** Soft auto-aim only ran while
   standing still; running left and pressing J swung left past the enemy
   standing on your right.
4. **Dash couldn't cancel heavy/cleave startup** until `active[0]−0.02`
   (125 ms into heavy), so a committed slow swing could not be aborted.
5. **Skills rooted you for 0.2 s** and ignored light/heavy until they ended.
6. **Vertical movement was slower than horizontal** (×0.82 move, ×0.72 dash
   and lunge) — a leftover from the side-view floor. Diagonal dashes and
   vertical dodges felt inconsistent in the top-down court.
7. **Light hitstop 55 ms on every hit** plus long hitstop on heavies made
   chained pressure feel stuttery; the camera lagged at damp 6.
8. Input buffer was 0.19 s; flip was a 0.24 s root on a 1.05 s cooldown.

## Fixes

| Area | 6.1 | 6.2 |
|---|---|---|
| Heavy tap | charge state → wait key-up → HEAVY | **HEAVY swings on press** (same tick) |
| Hold heavy | release after ≥.13 s → CLEAVE | **upgrades to CLEAVE at .13 s while held**, checked before heavy's active frame (never double-hits, never hits on upgrade tick) |
| Moving light/heavy | aim = run direction, misses | **soft auto-aim** to nearest foe (195 px) even while moving |
| Chains | aim locked from first swing | **each chain link re-aims** (200 px) |
| Dash attack | fixed dash direction | **soft-aims nearest foe** (180 px) at dash end |
| Skills | auto-aim only when standing; 0.2 s cast lock | **soft-aim always (280 px)**; cast 0.14 s; cancel into light/heavy/flip/parry after .06 s |
| Dash cancel | attack from `active[0]−.02` | **any attack from `t ≥ .02 s`** + cast/parry/idle |
| Dash end | velocity zeroed (dead stop) | **momentum handed to held direction** (full MOVE_SPEED) |
| Move speed | y ×0.82, dash/lunge y ×0.72 | **isotropic** x = y; accel/stop damp 22 |
| Input buffer | .19 s | **.26 s** |
| Dash i-frames | .01–.125 s (zones .015–.115) | **.01–.14 s** (zones .01–.13) |
| Hitstop | light .055 / heavy .095 / crit .12 / parry .10 | **.042 / .082 / .105 / .09** |
| Regular kill | slow-mo .22 s + hitstop .08 s | **no slow-mo**, hitstop .06 s |
| Flip | .24 s root, 1.05 s cd | **.18 s**, 0.75 s cd |
| Camera follow | damp 6 | **damp 10** |
| Tutorial | `K HEAVY` | `K HEAVY / HOLD = CLEAVE` |

Slow-motion remains for boss deaths (.9), player death (.7), parries (.18),
perfect dodges (.06) and Bloom — the moments that should breathe.

## Verification

`scripts/kagami-qa.mjs` → **61/61, 0 console errors**. New contracts:

1. **heavy is instant on tap and upgrades to cleave only when held** —
   tap → `state attack / move heavy` on tick 1; hold 12 ticks → `move
   cleave`, `hits === 0` (never hit with heavy then cleave).
2. **dash cancels heavy startup within two ticks** — hold heavy 2 ticks,
   press dash, 2 ticks → `state dash`, 1 charge spent, `atk === null`.
3. **moving attacks softly re-aim at nearby foes and connect** — holding
   left with a foe on the right: press light → `face 1`, `aimX 1`, enemy
   hp 999 → 987.
4. **cast recovery ends within 0.16 s and cancels into the next light** —
   cast started, back to idle ≤16 ticks; cast → buffered light reaches
   `attack/light1` in ≤8 ticks after the light press.
5. **regular enemy kills no longer trigger slow motion** — kill a 1 HP
   Ink Rat: `slowmo === 0`.

Existing impact thresholds updated to the retuned tiers (light ≤ .05,
heavy ≥ .075, crit ≥ .098); all 56 other contracts still pass. `?noart`
smoke clean; saves/controls unchanged (heavy still K, hold K still cleave).

Artifacts (untracked in `qa-shots/`):
- `kagami-6.2-before-after-input.png` — frame strips for heavy tap, hold
  heavy, moving attack and cast→light (6.1 vs 6.2).
- `kagami-6.2-fluid-reel.webm` — 9.8 s, **60 fps**, 1280×720 VP9,
  frame-verified in Chromium: shrine wave dash/chain, tap-vs-hold heavy,
  skill/light/dash/flip strings, Bell Widow parry + hold-cleave.

## Files changed

- `apps/kagami/js/game.js` (constants, softAim, input buffer, instant
  heavy + hold-upgrade, dash cancels, momentum, isotropic movement, cast /
  flip timing, hitstop / kill slow-mo tuning, camera damp)
- `apps/kagami/js/render.js` (cast / flip strip timing, tutorial string,
  footer `v6.2 · FLUID`)
- `apps/kagami/js/main.js` (`ART_VERSION` 62)
- `scripts/kagami-qa.mjs` (5 new contracts, impact thresholds → 61 checks)
- `docs/kagami/redesign-6.2.md`, `architecture.md`,
  `combat-animation-standard.md`, `CHANGELOG.md`, backlog KG-069
