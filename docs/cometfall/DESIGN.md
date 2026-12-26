# Cometfall - design

A cosmic drop roguelite in Three.js. You are the last comet-keeper of a
collapsing vault: aim a comet at the top of a star-peg chamber, let gravity and
bounce do the rest, and break every ward before your comets run out.

Different from the rest of the repo on purpose: Lumen Drift is a free-flight
open world and Gloamvault is a top-down 2D roguelite. Cometfall is a
physics-arcade roguelite - short shots, cascading feedback, one-more-drop.

## Pillars

1. **One more drop.** A shot is 15-40 seconds, a stage is 1-3 minutes, a run
   is 10-30. Restart is instant and the next drop always looks different.
2. **Readable chaos.** The physics can surprise you, but every peg, bonus and
   danger telegraphs before it matters. The player always knows why they lost.
3. **Builds, not luck.** Drafted upgrades change what a drop does, not just a
   number. Two runs with the same board should feel different.
4. **Juicy spectacle.** Bloom, trails, particles, hit-stop, pitch-rising
   plucks, screen shake. Every hit should feel like a small reward.

## Core loop

1. Aim the launcher left/right (mouse, touch, arrows / A-D).
2. Drop a comet (click / Space). Gravity pulls it through the peg vault.
3. Pegs bounce the comet and charge the combo meter. Ward pegs take hits and
   must all break to clear the stage.
4. The comet drains at the bottom (or all wards break). Stage cleared ->
   draft one of three upgrades -> next chamber, deeper and richer.
5. Out of comets: the run ends. Score and stardust are banked.

## Mechanics

- **Combo multiplier.** Every peg hit raises the combo. Multiplier steps up
  every few hits and resets when a shot ends (some upgrades keep it).
- **Nudge.** A limited board tilt that pushes the falling comet. Skill save,
  or a way to force a peg cluster. Recharges per stage.
- **Special pegs.**
  | peg | effect |
  |---|---|
  | ward | the stage target; breaks after N hits |
  | crystal | big score, feeds the jackpot meter |
  | bomb | pops and blasts neighbouring pegs |
  | prism | doubles the multiplier for a few seconds |
  | heart | +1 comet |
  | anchor | heavy, high bounce, worth a lot |
- **Jackpot.** Filling the crystal meter triggers a jackpot burst: a ring of
  free bonus score and a screen-wide flash.
- **Draft.** After every stage, pick 1 of 3 upgrades (rarity weighted).
- **Meta.** Stardust earned per run buys permanent perks between runs.
- **Daily Drop.** Same seeded run for everyone for the day, separate best.

## Stages

Stages are seeded and hand-tuned in bands:

1-2 The Shallows: sparse grids, 3 wards, generous pegs.
3-4 Glass Reef: staggered rings, crystals, 4-5 wards.
5 Warden: a big multi-hit boss cluster with guard pegs.
6+ Deep Vault: denser patterns, bombs, prisms, more wards.

After the 5th stage the vault loops with rising difficulty and richer
rewards, so a run is endless until the comets run out.

## Look

Dark indigo vault, glassy peg rings, a warm comet with a long ember trail,
nebula haze behind the board, thin gold frame. Camera is a perspective view
with a slight parallax follow, so the board reads as a physical object with
depth rather than a flat canvas. Post chain: bloom + grade + vignette.

## Feel

- Peg hit: pluck, pitch climbs with combo, peg flash + ring.
- Pop: bright thump, particle burst, small shake.
- Drain: low thud, brief slow-mo as the comet crosses the lip.
- Jackpot: rising arpeggio, white flash, big shake, confetti.
- Stage clear: warm chord, wards implode, camera pull-back.

## Accessibility

Keyboard aiming and dropping, a visible focus ring, reduced-motion setting
that trims shake and particles, mute, and contrast-safe text over the board.

## Tuning log

Numbers are set from `scripts/cometfall-balance.mjs`, which runs hundreds of
drops through the real physics and stage generator:

- Peg bounce: restitution 0.88 plus a small normal kick. Hits per drop rose
  from 4.0 to ~4.6 and score per drop from ~168 to ~224 without lengthening
  drops much.
- Wards: 1.35x peg radius and an attraction field (range 2.8). Early stages
  clear in about 3 drops, 95%+ of the time within 6.
- Warden: the eye has 6 hp; breaking a guard wounds it for 2. That turned a
  0%-clear wall into a ~76% clear in 6 drops.
- Comets: start at 6, +2 per cleared stage (plus perks and upgrades).
- Stardust: `floor(score / 700) + 2 per stage past the first`.
- Deep stages (8+) deliberately get harder for a fresh loadout; a real run
  arrives with a drafted build and a comet surplus.
- 0.28 tuning pass: start 5 pearls, 2 updrafts, 1 gate catch. Wards scale
  count `min(5, 2 + floor(stage/3))` and HP `1 + floor((stage+4)/10)`;
  warden HP `7 + floor(stage/10)` with phases at 2/3 and 1/3. Fresh-loadout
  6-drop clear rates (stages 1-20): 99/99/95/96/62/73/70/76/62/61/58/60/
  56/60/46/28/29/28/21/29. Bosses phase at 2/3 and 1/3 HP: The House slides
  across a sweep-cleared lane, The Dealer revives 2 guards, The Pit Boss
  skims a pearl and cuts payout to 0.60 then 0.45.

