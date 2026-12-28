# Hades combat reference analysis → KAGAMI 9.0 round 8

Reference studied: the official **Hades v1.0 Gameplay Showcase** (Steam trailer
256801288, 720p30 HLS; downloaded to `/tmp` only for analysis and not
redistributed), plus public frame-by-frame breakdowns (Zezhong Wang, *Hades:
Melee Combat System Breakdown*, 2021; teemo.dev *Game Feel & Juice*; Hades
patch notes 022–042).

## What the reference does

### Rhythm and state machine
- The player has five verbs: Attack, Special, Cast, Dash (and Call). **Dash is
  the universal cancel** — full damage immunity for the hop and it cancels any
  move; taking another action ends the immunity early. Recovery animations are
  long (blade swing ≈ 5 wind-up frames, 11 contact frames, 41 recovery frames
  at 60 fps ≈ .08 s / .18 s / .68 s) but are routinely dash-cancelled, and the
  strike animation *starts from the dash's end position* (dash-strike).
- Light combos are 3-hit chains with distinct arcs; Special is a wider
  committed swing; Cast fires from an instant stance with a visible recoil;
  enemies attack in readable wind-ups that must be answered with a dash or
  parry, then sit in a punishable recovery.
- Enemies take turns: exaggerated wind-ups with a **white-hot gleam** on the
  enemy sprite and a ground telegraph showing the exact danger shape.

### What we measured from the trailer frames (30 fps)
- 1.35–1.95 s (Tartarus, Stygian Blade vs a brute): dash-strike freezes at the
  contact pose while the enemy flashes bright orange/white for ~3 frames, a
  radial impact burst + ground decal appears, and `25` pops and ticks upward
  into `30` as follow-up hits land. The hero is small (~110 px tall on 1080p,
  ~10% of screen height) against a large readable arena.
- 1.82–2.00 s: second swing — wind-up leans back, contact snaps forward, white
  slash crescent covers the swing arc, star glint at the blade head, damage
  counter merges the hit into the same floating number.
- 2.55–2.82 s (Asphodel): dash leaves a **tinted afterimage trail** behind the
  hero; a fan-shaped telegraph under an enemy has a white/gold outline and a
  dark interior fill, then a red danger fill grows with the wind-up; the actual
  strike is a single fast frame after a long hold.
- The trailer's crisp hit feedback is sparse: one star burst, a few slivers,
  a damage number, hitstop and directional shake — not a cloud of particles.

## How KAGAMI 9.0 round 8 maps it

| Hades reference | KAGAMI 9.0 implementation |
|---|---|
| Wind-up → contact → long recovery | `atk_def`: L1 .28 s (.080–.155), L2 .30 s (.080–.150), L3 .42 s (.105–.200), heavy .52 s (.19–.30), cleave .56 s (.16–.28), dash-strike .34 s (.05–.15) |
| Dash cancels anything; other moves don't cut recovery | Dash interrupts any attack at any time; cast / arts / parry / flip wait for `atk_t ≥ act1` (heavy: full dur) and use the .32 s input buffer; light chains link at act1 within .72 s grace |
| Dash-strike starts from the dash's end | Attack buffered during dash (or .16 s after) launches `AK_DASHATK` with 34 px lunge, echo arc FX and afterimage ghosts |
| Strike steps into the target | Lunge is a total-px ease-out snap inside the active window (16 / 18 / 28 / 22 / 8 / 34 px); wind-up holds ground |
| Held contact pose, then settle | `atkMotion` in `render.js`: anticipation lean-back (−.13 rad, −3.2 px, crouch) → snap forward (+.18 rad, +5.4 px, stretch) → hold key pose through 45% of recovery → ease back |
| Exaggerated enemy anticipation + white gleam | `enemyPose`: wind-up coils back/crouches while `hitFlash` ramps up as a pulsing white gleam (late tremble); strike snaps +7.5 px & stretches; recover slumps for the punish window; mobs reassure with 1 melee + 1 ranged token (<5 alive) and wider ring spacing |
| Telegraph = exact danger shape with growing fill | `tgPrep`: brighter fill & sweep alpha (interior fills with progress), dimmer teal projectile lanes (46%), smaller melee cone (56 px / .34 rad), narrower charge/pounce lanes |
| Slash crescent: white-hot edge, ink outline, star glint | Procedural `fxSlashArc`: 3-frame sweep, held crescent, erosion to slivers; ramp bands white → pale → saturated → rose tail, ink under-stroke, head glint, speed accents; reverse sweep for L2, echo arc for L3 / dash-strike; tessen = ice, odachi = gold |
| Sparse crisp hit burst | `fxHitSpark`: contrast frame → 4-ray white-core star → 3 slivers; half the petals and support sparks removed |
| Accumulating damage numbers (patch 040) | `drawTexts` merges normal hits within 26×30 px and .55 s into one ticking counter with a pop; crits break out separately |
| Dash afterimage trail | `drawPlayerActor`: 3 tinted silhouette ghosts along the dash / dash-strike vector, plus the sprite's own streak frame |
| Directional impact shake + hitstop | Hitstop light .028 / heavy .045 / crit .055 s, player .024; shake .13–.45, zoom .035–.16 by hit weight |

## Round 9 follow-up — the feel layers that were still missing

Inspecting the round-8 build showed that two of the Hades "feel" mechanisms
were only cosmetic or actively inverted in KAGAMI:

1. **Enemy stun-lock.** Base enemy poise of 2–5 meant two light jabs broke
   poise and cancelled a wind-up with a 1.0 s stun — mashing light removed all
   enemy threat. Fix: poise 5/3/8/5/12/6/7, 0.85 s break stun, and a flinch
   (`hurt_t`) that recoils/delays wind-ups (×0.40 timer) instead of cancelling
   them. Hades enemies mostly trade through light hits and punish over-commitment.
2. **Hitstop was VFX-only.** `w.hitstop` froze particles but not the
   simulation. Now `tick_world` freezes the world for 2–4 frames on connect
   (Hades holds the contact frame) and captures buffered inputs during the
   freeze. Slow-motion is now applied at the host timestep (0.45×) after
   hitstop releases.
3. **Directional impact + flinch.** Hades patch 040 gives hit FX
   directionality: `FX_HIT_SPARK` now takes the hit vector, drawing a long
   white slash streak + rays along the blow; sprites pop/flinch on damage;
   Hina drags three speed lines on contact frames.
4. **Audio.** Hades pitch-randomizes weapon impacts; KAGAMI's SFX now layer
   low thuds with crunch/bright click noise and jitter pitch ±8–12% per hit,
   with a dedicated chime for perfect dodges.

