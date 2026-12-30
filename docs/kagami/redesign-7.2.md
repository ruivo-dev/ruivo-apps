# KAGAMI 7.2 — Edge (7.0 judge fixes)

*Follow-up to the 7.0 visual/combat/UX judge reports (6.6 art, 5.9 combat,
5.3 UX), combined with the 7.1 Tengu/Nekomata content drop.*

## Combat fairness / clarity (from 7.0 combat judge P1s)
- **BREAK is now a real interrupt**: breaking guard clears all boss telegraphs,
  rings, boss-team projectiles and boss zones (player projectiles survive),
  zeroes stance/dash, skips boss updates while stunned, and blocks poise
  accumulation/re-trigger during the 1.25 s stun. Removed the floating
  `BREAK` text in favour of a full-width **GUARD BROKEN** banner.
- **Boss dash geometry fixed**: removed the erroneous `*0.62` y compression
  so dash endpoints match line telegraphs; each dash stores its real
  duration (`dashDur`: Bell 0.22 / Crane 0.24 / Thief 0.20) and interpolation
  uses it (no first-frame snap).
- **Ground-hazard language unified**: Mirror Thief P2 MIRROR BURST is now an
  `aoe` telegraph with `parryable:false`; Bell Widow toll rings are
  dodge-only (`parryable:false`) and render orange X marks on the ring rim.
- **Previews tell the truth**: SPIRIT shows the exact target + `+8 MOON` /
  `+1 PETAL` (or `+23 MOON` empty fallback); MOON preview scales with Moon
  Siphon (`+23/+26/+29 MOON`).
- **Fox Vigor cap raised to 15** (so ranks still count with full Mirror
  vitality) and taking it mid-run heals the newly gained max petal.

## Visual readability (from 7.0 visual judge P1s)
- **Damage/status lanes**: normal damage text spawns above enemy HP bars
  (y−74), heavy/crit at y−84, RIPOSTE at y−100 — no overlap with Oni pips or
  status callouts.
- **AOE telemetry**: orange dodge-only telegraphs now draw diagonal hatch
  fill, inner X, and four perimeter X marks outside the actor so the cue
  stays visible when the circle is centred under the hero; tutorial second
  line teaches gold = parry, orange × = dodge only.
- **Boss guard meter**: boss panel widened to 320 px with a segmented GUARD
  bar under the HP bar; `GUARD BROKEN` banner drops below the boss bar with
  impact burst/hitstop/slow-mo.
- **Hub panels** shrink to content height (no 50% dead space); Kiku portrait
  smaller; gate-clear plate shortened to `CHOOSE A GATE` so it clears rings.
- **Portrait policy**: phones in portrait now show an explicit
  `ROTATE TO LANDSCAPE · KAGAMI is a 16:9 keyboard game` overlay instead of
  an unreadable 390×219 strip; landscape/desktop unchanged.

## Verification — QA 108/108, 0 errors
Includes 7.1 enemies (Tengu/Nekomata strips + wave placement) and expanded
BREAK test (hazard/projectile cleanup, player-shot survival, stun immunity,
Fox Vigor cap 15). `?noart` clean; footer `v7.2 · EDGE`.

## Still open for 7.3+
Branching room graph with shop/event/trial/rest exits and recovery; boon
owners/rarity/duos; weapon-specific movesets/aspects; interactive tutorial
practice; gamepad/remap/touch; stereo adaptive audio.
