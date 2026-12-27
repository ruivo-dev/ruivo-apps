# KAGAMI combat animation standard

Adapted from `.opencode/skills/game-dev-combat-animation` and
`design-action-combat` for a 2D pixel sprite game on a fixed 60 Hz clock.
Every rule is either **test** (checked by `scripts/kagami-qa.mjs`) or
**review** (checked on the frame reel and in-play captures).

## Clock and strips

- The simulation runs at 60 Hz. Visual strips are selected from the same
  `t` / `stateT` clock that drives hit detection, never from wall time.
- Since 4.4 the player strips are built from generated pose cutouts
  (`hero-base/run/windup/slash/rise/cast/guard.png`) plus anchored
  rotation/scale variants; the same frame counts and segment layout below
  apply. Since 4.5 enemy and boss strips are likewise built from
  `mon-*-{idle,strike}.png`, `boss-widow-{idle,strike,slam}.png` and
  `boss-crane-{fly,dive}.png` cutouts (idle 4, windup 5, strike 3; widow
  idle 5 / windup 5 / strike 3; crane fly 5 / dive 4). The old Pen strips
  remain the `?noart` fallback per character.
- A strip is an ordered array of baked poses. The renderer maps attack time to
  the strip in three segments: **pre-contact**, **active**, **post-contact**.

## Player attack rules

1. **Anticipation is not contact.** Every player attack has at least 2
   anticipation frames before its active window and the contact pose is
   reached on the first active tick. (test)
2. **Contact holds for the active window.** While `active[0] <= t <= active[1]`
   the strip plays only its active pose(s); the hit cone opens on `active[0]`
   and the slash FX spawns on the same tick. (test)
3. **Follow-through is animated.** After `active[1]` the strip plays at least
   2 follow-through / recovery frames across the remaining `dur - active[1]`,
   ending near the idle grip so the next state does not pop. (test)
4. **Arc continuity.** For every cut, the blade angle (`sa`) moves
   monotonically through the swing segment and spans at least 1.8 rad between
   anticipation and follow-through; no blade teleports > 2.2 rad between
   adjacent frames. (test)
5. **Body leads the weapon.** Each attack changes at least three of: lean,
   crouch, stance (front/back foot), hand position, tail/wind/ribbon.
   Anticipation and contact poses must not be pixel-identical. (test)
6. **Chain rhythm.** Chaining light1 -> light2 -> light3 -> heavy never shows
   an idle frame between attacks, and the next attack starts on its own
   anticipation pose. (test)
7. **Dedicated states.** Cast (4+ frames), parry (3+ frames including a
   deflect pose), flip (4+ frames) and hurt (2 frames: recoil, recover) each
   read as their own motion, not a reused attack. (test)

## Enemy and boss rules

8. **Wind-ups are multi-frame.** Every enemy wind-up has at least 3 poses and
   escalates its silhouette (larger wind-up / open / raised weapon) toward the
   strike; the telegraph ground shape matches the strike shape. (test)
9. **Strikes have follow-through.** Every enemy strike strip has at least 2
   distinct poses, with the contact pose first and a recovery pose after.
   (test)
10. **Boss phases stay readable.** Boss wind-up and strike strips keep their
    frames, and rage swaps silhouette/palette without changing timing.
    (review)

## Visual review checklist

- Contact frame: weapon tip is at the far edge of the slash arc, torso leans
  into the cut, front foot is planted; the slash FX covers the same arc.
- Recovery: the blade settles low/right and the feet re-centre before idle.
- In play, at 60 fps: no single frame accounts for more than ~45% of an
  attack's active window, and killed enemies do not freeze mid-strike.

## Baseline before this pass

- Hina: atk1/atk2/atk3/heavy/cleave were 3 frames each, dashatk/cast/parry/flip
  2 frames, hurt 1 frame. Renderer switched at phase boundaries only, so the
  contact pose was a single held frame and follow-through was one snap.
- Enemies: sumi/koi wind-ups 2 frames, strikes 2 frames; chochin/kasa/oni
  wind-ups 3 frames, strikes 2 frames.
- No executable assertions covered frame counts, contact-tick sync or blade
  arc continuity.
