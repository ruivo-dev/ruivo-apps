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

## 4.6 Tempo pass

- Frame budget grew: hero light1/2 7, light3 8, heavy 9, cleave 10, dashatk 6,
  cast 6, parry 4, flip 6, hurt 4, run 8 alternating stride poses, dash 4;
  yokai idle 6 / wind-up 7 / strike 5; Widow 7 / 7 / 5; Crane fly 8 / dive 6.
- Frame data tightened: light1 .18s [.05,.11], light2 .19s [.05,.115],
  light3 .29s [.075,.17], heavy .37s [.125,.24], cleave .43s [.125,.25],
  dash attack .27s [.03,.14]. The contact frame still lands on `active[0]`;
  QA's synthetic strip timing contract uses these exact windows.
- Juice contract: every damaging hit spawns a `hit` star slash, kicks
  `game.zoom`, and attack active frames spawn soft swing afterimages; an
  i-frame dash/flip pass calls `DODGE` once, adds bloom and a slow-mo beat.
  `settings.reduced` keeps zoom at 0; shake toggle guards shake only.

## Baseline before this pass

- Hina: atk1/atk2/atk3/heavy/cleave were 3 frames each, dashatk/cast/parry/flip
  2 frames, hurt 1 frame. Renderer switched at phase boundaries only, so the
  contact pose was a single held frame and follow-through was one snap.
- Enemies: sumi/koi wind-ups 2 frames, strikes 2 frames; chochin/kasa/oni
  wind-ups 3 frames, strikes 2 frames.
- No executable assertions covered frame counts, contact-tick sync or blade
  arc continuity.

## 5.0 Style pass

- **Every projectile is an animated sheet**, not geometry: `ember` 10f, `ink`
  12f, `wave` 8f, `feather` 12f, `blade`/`bladeInk` 10f, `tide` 12f, each with
  1 px ink rim on the solid body and comet-trail particles every 0.04 s.
- **Every active skill is a timed sequence** (cast ring → signature sheet(s) →
  impact/aftermath), not one instant ring. Skill hits still zoom/hitstop;
  Chain Draw and Glass Bell defer their latch/shatter 0.08–0.3 s so the cast
  reads before the payoff.
- **Style rank** gives the player a visible performance curve: hits, parries
  (+16), dodges (+10), guards and kills climb D→S; 2.4 s idle decays; damage
  cuts score to 40%. Rank-up has a ring, callout, zoom and bloom reward; S
  adds a petal storm.
- **VFX craft** (see `.opencode/skills/pixel-vfx-craft`): flash first, hot
  core/cool rim, erosion not alpha fade, projectiles outlined, effects read at
  1× on dark/mid/light ground, spark stays off the body silhouette.
- QA contracts (43/43): 23 sheet minimum frame counts; all 8 skill FX
  sequences appear; projectiles leave trail particles; style climbs past C
  with `CLEAN` callout and breaks on damage; fresh stage resets style to 0.

## 5.1 Performance pass

- **Rule 11 — uneven holds.** Every attack plays a hold sheet (`HINA_HOLDS`),
  not uniform sampling: at least 5 distinct hold lengths, pre holds sum to
  `active[0]`, active holds sum to `active[1]-active[0]`, recovery frames
  each have their own hold (max post hold >= 20 ms). QA asserts sum, sync,
  distinct count and strip length.
- **Rule 12 — a smear drawing before the blow.** Each hero attack has an
  opaque, sheared + stretched smear frame at `pre - 1` (never a soft glow);
  yokai, Bell Widow and Ink Crane replace their last wind-up/start-dive frame
  with a smear of the strike cutout. QA verifies smear frames differ from the
  contact frame and strips keep >= 7/7/9/10/11/6 hero frames.
- **Rule 13 — impact contract.** Light/heavy/crit hits freeze for .055/.095/
  .12 s; struck bodies shove 2–4 px and squash (sx up, sy down) through the
  freeze then settle; sparks stay small and sit on the contact side (>= 3 px
  off centre), flying away from the attacker. QA asserts the tier order,
  recoil decay and off-centre star.
- Enemy/boss wind-ups hold the coil then accelerate into the smear (`k^1.3`);
  strikes burst out of contact and settle (`1-(1-k)^1.7`).

## 5.2 Duel pass

- **Rule 14 — track, then lock.** A boss wind-up may follow the keeper only
  for the first 34–42% of its tell; the telegraph freezes after that and the
  strike resolves against the frozen bearing. Parry/roll after the lock is a
  real dodge. QA: Widow swing `trackSrc`, tracks left then `locked` with
  stable `ax`.
- **Rule 15 — second decisions are fresh tells.** Phase 2 follow-ups
  (SECOND CUT, RETURN STROKE, BELL ECHO, SECOND FAN, MIRROR BURST, MIRROR
  HAIL, sequential TWIN CUT) each show their own telegraph with a readable
  wind-up and a punish window; they never reuse a stale hitbox. Defensive
  answers cancel them: parrying Widow's first cut cancels SECOND CUT; parry
  stun / phase transition cancels any queued `later(...)` follow-up via
  `bossCanFollow`.
- **Rule 16 — honest projectile tells.** Every Crane feather has a thin line
  telegraph (width 16) fired on the same tick as its feather; sweeps use
  width 22, return strokes width 24, thief twin cuts width 42. QA: 5 lines →
  ≥5 feathers; P2 sweeps → 3 fan lines + tracked return stroke.
- **Rule 17 — readable boss beats.** Every boss move calls `bossCall` (name
  floating above the boss) and plays move-appropriate VFX/poses: glass-bell
  mandala + rings on TOLL, shatter on TOSS/Echo, mirrorBurst/mirrorCut on
  Thief beats, dash trail puffs on every boss dash, petal storm on death.
- **Rule 18 — no queued attack after death/transition.** Follow-ups check
  `bossCanFollow`; `lastMove` and cycle order are documented in
  `boss-moves.md`. QA verifies P2 swing queues SECOND CUT, parry cancels it,
  BELL ECHO appears at the locked spot, and TWIN CUT gaps ≥20 ticks.

## 6.0 Top-down pass

- **Stage framing**: all arenas use high-angle top-down painted floors with
  a 1.12 camera crop, slow look-ahead toward the keeper, and impact zoom
  layered on top. The camera never shows outside the 640×360 painting
  (clamped follow + shake budget); `settings.reduced` freezes the pan at 0.
- **Feet on the floor**: every actor carries a two-step contact shadow and a
  depth scale from 0.94 (top of floor) to 1.06 (bottom), so moving in y reads
  as depth instead of sliding. Enemy hits expose a temporary health pip for
  1.8 s — instant read of remaining hits.
- **Wave grammar**: arena waves announce themselves with one spawn sigil per
  enemy (gathering ring + floor cast-ring + dust) while the enemy rises; the
  HUD keeps a quiet `CHAMBER · WAVE · FOES` line under the bloom gauge and
  flips to `CLEAR` when the room empties (`CHAMBER CLEAR` + `+1 PETAL`).
- **Verification**: QA asserts background presence for title + 6 rooms,
  every wave spawn inside floor bounds, camera >12px follow ≤22px / ≤8px
  clamps and reduced-motion return to 0, ≥5 spawn sigils on first wave and
  `hpShowT > 0` after a hit (55/55).

## 6.1 Clarity pass

- **Background is a stage, not a competitor.** Arena plates are denoised,
  depth-blurred at the edges, desaturated/darkened and quantised to 40
  colours; a 6% background-only veil runs before ambient/actors/tells; the
  title key art is exempt. Ambient specks drop by ~40%.
- **Readability numbers**: high-frequency luma delta ≤ 4.5, luma mean ≤ 50,
  luma std ≤ 28 on every arena/boss plate — enforced by QA (`clarity`
  contract, 56/56). Characters, health pips, telegraphs, spawn sigils and
  hit numbers now read against every room.

## 6.2 Fluid pass

- **Rule 19 — input is answered on press.** Heavy swings immediately on tap
  (never a charge stance waiting for key-up); continuing to hold heavy
  upgrades the same swing into CLEAVE at 0.15 s, checked only while
  `CLEAVE_HOLD <= atk.t < HEAVY.active[0]` (HEAVY active starts 0.18 s), so
  normal taps stay HEAVY and it never upgrades after active frames or
  double-hits. Holding K repeats cleave after a 0.25 s recovery gap; a heavy
  press during heavy recovery is buffered. Input buffer is 0.32 s.
- **Rule 20 — movement is isotropic and cancel-friendly.** Top-down speed is
  equal on both axes, accel/stop use damp 22, dashes keep momentum into a
  held direction, and any attack can be dash-cancelled after 2 ticks
  (`atk.t >= 0.02`) along with casts, parries and idle. Cast recovery is
  0.14 s with a 0.06 s cancel window into light/heavy/flip/parry; flip is
  0.18 s with a 0.75 s cooldown.
- **Rule 21 — attacks aim themselves at the nearest foe.** Every attack,
  chain link, cleave upgrade, dash attack and skill cast runs soft auto-aim
  while moving too (170–280 px), so running attacks connect instead of
  swinging in the run direction.
- **Rule 22 — no slow-motion tax on regular kills.** Arena enemies die at
  full speed (hitstop .06 s, no slow-mo); slow-mo is reserved for boss
  deaths, player death, parries and perfect dodges. Hitstop tiers: light
  .042 s, heavy .082 s, crit .105 s, parry .09 s.
- **QA**: 61/61 including 5 new fluid contracts (instant heavy, hold-upgrade
  pre-active, 2-tick dash cancel, moving soft-aim hit, cast cancel timing,
  no kill slow-mo) and updated impact thresholds.

## 6.3 Hunt pass

- **Rule 23 — authored attack drawings, not slash-for-everything.** light1
  uses `hero-slash`, light2 `hero-rise`, light3 `hero-sweep`, heavy
  `hero-slam`, cleave `hero-cleave`, dash-attack `hero-lunge`; every contact
  frame lands on its own drawing with its own smear and actual-frame
  afterimages. QA loads the four new 224×144 cutouts.
- **Rule 24 — crisp 1:1 grid.** No fractional world scale or fractional
  depth scale; camera pan/kick are whole pixels over 736×414 plates; shadows
  are scanline pixel ellipses; floating combat text is ink-outlined.
- **Rule 25 — one dodge tool.** Dash has 1 base charge (Wind Step +1) with
  0.01–0.14 s i-frames; flip is a form-swap AoE with no i-frames.
- **Rule 26 — honest tells to the pixel.** Projectile lanes use the exact
  projectile velocity direction, widths equal `2*(r+14)`, arcs only +.06 rad
  slack, Kasa lane 64 px, Mirror Thief stance ends with its 0.62 s tell and
  routes through `damagePlayer`.
- **Rule 27 — run stakes.** HP carries between chambers; death banks Moon
  shards and resets the run; Mirror of Night ranks persist and change max
  petals / parry window / opening skill.
- **Rule 28 — keep tells and sprites where the hitbox is.** Projectile
  telegraph origin == spawn point; sprite draws at collision y; lane width =
  `2*(r+14)`; RETURN STROKE speed 230 px/s; cleave VFX covers the full hit
  circle; afterimage ghosts only when the lunge moves the keeper; scaled
  sprites are pre-baked once and drawn 1:1.
- QA 72/72 (HP carry 5→6, death reset + Moon bank 12+4*stage / clear 80,
  Mirror purchase → maxHp 9, multi-hit enemy scaling, draft reload resume,
  Mirror Eye parry at 0.20 s, ranged turn-taking + repeated volleys + no
  strike freeze, telegraph-origin alignment, reload keeps damaged HP,
  post-lock RETURN STROKE truthful).


## 6.4 Descent pass

- **Rule 29 — whole court, static camera.** Playable floor is 73% of the
  canvas; the full arena is always on screen (no follow pan), with only
  whole-pixel kick/shake.
- **Rule 30 — navigation is movement.** Cleared chambers end with two
  walk-in gates (Boon + region reward). Standing in a gate for 0.25 s with a
  filling ring commits; the route map (`M`/`Tab`) is read-only and freezes
  the sim.
- **Rule 31 — every button has an identity.** Q is an instant piercing Cast
  (parry refunds its cooldown); F swaps Sakura (+8% move, +15% bloom) and
  Ink (+15% damage, cast pierce 2) stances; Moonrise auto-triggers at 100
  bloom and chains kill blasts. No dead R/AoE-only flip.
- **Rule 32 — responsive cancels & honest aim.** Parry/cast cancel attack
  startup from 0.02 s; parry window [0,0.16]s (no dead zone); moving
  auto-aim stays inside ±0.65 rad of input direction; parry 360° guard ring.
- **Rule 33 — quiet feedback.** Hitstop ≤0.022/0.05/0.07, shake cap 6, kick
  ≤0.032; damage numbers merge per target; one status word per target;
  light swings no ghost; cleave is a tapered 302° brush sweep.
- **Rule 34 — floor-first plates.** Architecture frames the edge; detail
  and bright glints stay out of the combat centre; ambient motes ≤5 at 55%
  alpha.
- QA 81/81 (gates + map + reload resume, right-gate rewards, Q cast/parry
  refund, Moonrise auto, Ink +15%, elite HP, directional cleave, floor 73%
  and static camera, updated hold/impact/auto-aim contracts).


## 6.5 Ascent pass

- **Rule 35 — state resolves after input, bounds match the world.** Player
  update runs before telegraphs; dash i-frames include the press tick and
  skip body push; projectile culling uses the full-screen FLOOR, never a
  y=130 wall.
- **Rule 36 — balance caps:** cleave is a ~135° directional heavy (46 dmg,
  range 102, active .13–.23); parry window [.02,.14] (Mirror Eye +.02/rank,
  total .28, cd .44), riposte ×1.6, stun .7/.95; flip cd 1.0, AoE 6, mark
  1.1; Moonrise gain ×0.3 while active; Sakura bloom bonus applied through
  `gainBloom` everywhere.
- **Rule 37 — honest rewards/previews:** Boon gates preview the first
  pre-rolled card; boss clears offer two Boon pools (active vs passive);
  gate rings are ellipses matching their dwell hitbox; rewards toast.
- **Rule 38 — crisp pixels, grounded shadows:** scaled frames are alpha-
  thresholded and 5-bit posterized; three-band contact shadows; bosses
  0.86–1.02 scale with dedicated floor pools/halos.
- QA 86/86 (top-band projectiles, gate ellipse, press-frame dash, dual-boon
  previews, Mirror 5 rows, Cast Focus/Second Wind, 135° cleave, riposte 1.6×,
  Mirror Eye .18 s, final-fight reload → ending).


## 6.6 Resonance pass

- **Rule 39 — state changes pay once and persist atomically.** Final-boss
  payout/clear/reset happens in settleClear with `endingPending`; ending is a
  display card; reload resumes ending without replay or double-pay.
- **Rule 40 — hitboxes equal drawn shapes.** Ring hits use the 0.62 squash
  ellipse; boss dash lanes match contact width (86/86/76); MIRRORED has
  melee reach; dot ticks skip hitstop/star/text/stagger; foxfire is one
  replaceable pool; stagger immunity 1.8 s; elite Moon claims once per slot.
- **Rule 41 — second drawings, not just warps.** heavy/cleave/light3/
  dash-attack hold frames include authored follow-through cutouts; Mirror
  Thief uses bespoke generated cutouts for her full strip set (no Hina
  recolor).
- **Rule 42 — produced audio.** Seven 20–24 s composed loops with reverb send,
  crossfade, preload and ambience beds; synth fallback remains.
- QA 92/92 (music assets, thief/follow cutouts, foxfire single dot pool,
  stagger immunity, elite claim, MIRRORED reach, tutorial timing, ending
  atomic payout/reload).


## 6.7 Hall pass

- **Rule 43 — runs start from a place.** New Game enters the walkable Mirror
  Hall (Descent gate / Mirror / Arsenal / Kiku); the run starts by walking to
  the gate. Weapons (Katana/Fan/Odachi) persist in meta and change attack
  damage/reach/kb/move without altering frame data or hold sheets.
- **Rule 44 — fair stance & hazards.** MIRRORED counters only in melee reach;
  ranged hits pass through; enemy ring hit band matches drawn thickness;
  stagger immunity applies to poise, parry and Glass Bell; elite Moon pays
  once per slot per save-run; dot ticks ignore mark/stagger multipliers.
- **Rule 45 — ending is idempotent.** Payout once at clear (`endingPaid`),
  endingPending kept through the card, reload resumes ending; dismissal
  clears state and hides Continue.
- QA 95/95 (hub stations, weapons, ending reload/dismiss, gate Enter,
  tutorialDone persisted, 6.6 contracts).


## 6.8 Grounded pass

- **Rule 46 — actors stand on painted ground.** Every stage has an explicit
  walkable shape; player, enemies, spawns and hub NPC/player are clamped to
  it, so nobody can stand on roofs, stairs or buildings. QA checks all wave
  spawns and a roof clamp.
- **Rule 47 — gate/ending staging reads as a place.** Reward gates are full
  torii portals with label plates sized to their dual-boon previews; act
  bands label the route map; ending frames the keeper in a mended-mirror
  moon disc.
- **Rule 48 — hub art carries the same pixel weight as gameplay.** Stations
  are specific props (moon mirror, 3-blade rack, fox shrine keeper) with
  contact shadows and floor light; Kiku's portrait is a bespoke 64×64 pixel
  night-halo fox.
- QA 95/95 (all previous contracts + per-stage floor contract).


## 6.9 Rite pass

- **Rule 49 — intros are safe tables.** No wave spawns or enemy/boss/hazard
  ticks before the stage banner clears; the first-run tutorial strip runs
  only after it. QA holds the keeper untouched through the intro.
- **Rule 50 — runs begin and end in the hall.** Death and ending return to
  the Mirror Hall; NEW RUN confirms before discarding an active save;
  Settings opened from Pause returns to Pause.
- **Rule 51 — crisp pixels, readable feedback.** Scaled sprites are baked
  once with area coverage + palette snap; damage numbers merge/stack; boss
  callouts live on a dedicated plate; hub props are solid, depth-sorted and
  prompts sit on opaque plates; display lettering distinguishes titles from
  body copy.
- **Rule 52 — longer duels, real choices.** Boss HP 1400/1800/2300; no free
  clear heal; REST/MOON gates restore petals; 21 skills with 4 new actives
  and 5 new passives; elite claims reset only on new runs; floor rect
  overlaps allow seam walking; array snapshot updates prevent boss-kill
  crashes.
- QA 103/103.


## 7.0 Guard pass

- **Rule 53 — not every red circle can be parried.** Floor hazards (oni
  slam, bell toss/echo, ink storm, blade rain/hail) are dodge-only and show
  the orange X-marked `aoe` telegraph; parryable arcs, lines and projectiles
  keep their existing styles.
- **Rule 54 — bosses have a guard meter.** Heavy/crit pressure breaks poise
  for a 1.25 s BREAK window; bosses have 3000/4000/5000 HP so phase 2 plays
  out; stance counter radius equals the drawn ring.
- **Rule 55 — attrition and truth.** SPIRIT heals +1 petal and previews the
  exact skill it upgrades; death card shows true depth; ending reload keeps
  the actual payout; Fox Vigor/Moon Siphon every rank has combat value.
- QA 107/107.


## 7.1 Gale & Claw pass
- **Rule 56 — seven archetypes, two new silhouettes.** Tengu Gale reads as a
  long-nosed red crow mask + indigo haori + leaf fan (ranged 3-way wind);
  Nekomata reads as twin tails + heterochromia + bell (fast lunge). Both ship
  authored procedural windup/strike strips, not recolors.
- **Rule 57 — new waves stay grounded.** Every new spawn sits on a painted
  floor shape and is asserted by QA.
- QA 108/108.


## 7.2 Edge pass
- **Rule 58 — BREAK must interrupt.** Guard break cancels in-flight boss
  hazards/projectiles and freezes the boss for the stun; no poise build-up or
  re-trigger during stun; dash endpoints match telegraphs exactly with real
  per-dash durations.
- **Rule 59 — one hazard grammar.** Every floor hazard is orange X / hatch
  and dodge-only (slam, toss, storm, rain, burst, toll rings); damage numbers
  and RIPOSTE occupy lanes above HP bars; boss poise is visible as GUARD.
- QA 108/108.


## 7.3 Clarity pass
- **Rule 60 — hazard colors are a language.** Pale yellow solid = parry;
  crimson hatch + cardinal × = dodge only. Nothing dodge-only is gold.
- **Rule 61 — BREAK is staged without hiding the boss.** GUARD bar sits in
  the boss plate; GUARD BROKEN banner is a compact strip under the plate;
  no duplicate rank text; break cancels hazards; hit flashes tint lightly.
- QA 108/108.


## 7.4 True pass
- **Rule 62 — aim and telegraphs are exact in true space.** No hidden
  projectile Y-compression; Nekomata covers its advertised 150px pounce;
  boss dash lines end at the clamped floor endpoint.
- **Rule 63 — BREAK is a damage window.** Heavy/crit poise (170 threshold),
  1.5s stun, +30% damage taken while broken; boss clears restore 1 petal.
- QA 111/111.

## 7.6 On Model pass
- **Rule 64 — every pose shares one foot pivot.** Generated hero/thief
  cutouts are normalized to HERO_AX 104 / HERO_AY 138 at load.
- **Rule 65 — contact timing is hold-sheet driven.** `HINA_HOLDS` sums equal
  move duration; contact starts on active[0], last active frame holds through
  active[1]; strips end on follow-through drawings, never snap to base.
- QA 111/111.

## 7.7 Attuned pass
- **Rule 66 — aim direction picks the strip, not a fallback.** Vertical and
  45° aims must select `*U/*D` strips; cleave has authored vertical strips.
- **Rule 67 — chained attacks carry the prior follow pose.** The opening
  beat of a buffered light/heavy follow-up shows the previous strip's
  post-contact frame, then coils into its own windup; no upright-base pop.
- **Rule 68 — telegraph origin is frozen.** Enemy knockback multiplier is 0
  during windup/strike and lunge direction locks at windup start.
- QA 114/114; attack sheet `qa-shots/kagami-7.7-attack-sheet.png`.

## 7.8 True Aim pass
- **Rule 69 — buffered chains re-aim from current intent.** Movement input
  wins while moving; standing chains target the nearest foe in any direction
  within 240px (never the stale ±66° cone). Dash-attack exit and chained
  follow-ups use the same rule.
- **Rule 70 — attacks own their telegraph.** Enemy telegraphs carry `src`;
  kill, poise-break and stagger remove them and `onFire` skips dead or
  staggered sources. Committed wind-up/strike facing is locked.
- **Rule 71 — holds are visible at 60 Hz.** Every hold-sheet entry is at
  least one 60Hz tick (0.0167s), sums match frame data, and vertical strips
  end on follow-through drawings, never upright base.
- **Rule 72 — one FX layer.** Slash/rise/sweep cutouts carry no baked white
  arcs; the engine slash crescent/ring is the only attack FX.
- **Rule 73 — build numbers are truthful.** Pause BUILD uses effective
  cooldown `base*(1-0.12*(rank-1))`, shows passive meanings, weapon and
  Mirror ranks, and all owned passives; draft cards show next-rank deltas.
- QA 127/127; attack sheet `qa-shots/kagami-7.8-attack-sheet.png`.

## 7.9 Reliable pass
- **Rule 74 — HEAVY is reachable by a normal tap.** CLEAVE_HOLD 0.15s,
  HEAVY dur 0.38s active [0.18,0.28]; held cleave repeats only after a
  0.25s gap so sustained hold-K is below light-chain DPS.
- **Rule 75 — boss facing follows its live tell.** While a tracking
  telegraph is unlocked, boss facing follows tel.ax; once locked, facing
  freezes with it (no facing/hitbox contradiction).
- **Rule 76 — every stagger path cancels source telegraphs.** Stagger-immune,
  Kasa shield-break and Glass Bell paths plus `onFire` owner guards.
- **Rule 77 — dash-attack aim follows held movement**, neutral falls back to
  360° nearest; matches chain re-aim semantics. Chain links unlock at
  `max(active[0]+0.02, activeEnd-0.03)` so the contact drawing lands for at
  least one 60 Hz tick before a buffered follow-up starts.
- **Rule 78 — build/draft numbers are per-skill truthful.** Active rank
  effects come from `buildArtEffect` (no generic DMG% on utility skills,
  no missing minus glyph); draft effect lines wrap within the card; QA scans
  every skill/rank for width/lines/glyphs.
- QA 134/134; attack sheet `qa-shots/kagami-7.9-attack-sheet.png`.

## 8.0 Mirror Pact pass
- **Rule 79 — telegraph colour is a contract.** Gold = parryable strike,
  teal = projectile/deflect, red hatched = dodge-only. Enforced across enemy
  melee/charge/projectile, Widow/Crane/Thief tells; legend in map/pause/dojo.
- **Rule 80 — the dojo teaches systems, not just keys.** Six player-paced
  steps advance on their real action (or Enter/timeout): move, light chain,
  heavy/hold cleave, dash/parry, cast/form, telegraph legend.
- **Rule 81 — branching room choice every arena.** Gate choices vary by act
  (SHOP in Bamboo, EVENT in Sanctum, room rewards, dual boss boon pools);
  shop spends gilt earned from kills/clears.
- **Rule 82 — boons have identity.** 32 skills carry owner/rarity metadata;
  duos unlock only after both prerequisites and are offered first.
- **Rule 83 — weapons are mechanics, not just stats.** Fan slows on light
  hits and refills dash on light3; Odachi heavy/cleave adds +50% poise.
- **Rule 84 — bosses resist light spam.** Light-chain hits deal 65% to
  unbroken, unstunned bosses; heavy/cleave/dash/skills add real poise.
- QA 137/137; `qa-shots/kagami-8.0-attack-sheet.png`.

