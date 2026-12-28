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


---

# Hades II — v1.0 Gameplay Showcase analysis (1080p60, 160 s)

Source: Steam trailer 257206304 ("Hades II – v1.0 Showcase"), HLS 1080p60,
kept in `/tmp` only. Sampled at 2 s for structure and at 10 fps (with 60 fps
source) around combat beats: 19.0–22.0 s (Erebus), 28–31 s, 34–38 s,
42–47 s (Oceanus ice), 47.5–53 s ("Wield Night's Weapons" staff duel),
62–68 s (Fierce Guardians boss), 134–136 s, 144–150 s (magick/lightning
endgame).

## What the footage shows
- **Camera and scale.** Higher-resolution, brighter, more saturated palette
  than Hades I: Erebus greys/greens, Oceanus teal/ice, surface snow. The
  camera is closer than Hades I with a soft follow; Melinoë is ~10% of the
  screen height (~110 px at 1080p). The floor around the fight stays visible.
- **Readability through colour.** Every hostile thing is a saturated tracer
  against a desaturated floor: magenta bolt lines with white cores, cyan
  spectral-skull projectiles, green poison pools, red ring telegraphs with
  dark hatch fill, big teal/green beams. Friendly magic is cyan/white/gold;
  enemy danger adds magenta/red. Ground telegraphs are circles, fans and
  lines with crisp bright rims and an interior that fills as the wind-up
  completes (boss rings at 64–68 s show the red border + hatch interior
  clearly).
- **Cast rune circles.** At 19.9–20.4 s and throughout 47.5–53 s a glowing
  cyan/white circular sigil (outer ring + inner star/petals) sits on the floor
  near Melinoë and is re-placed as she moves; in the staff duel the floor ring
  is large (≈ 2.5 body widths) and persists while she fights inside it. Hades
  II's Cast is a placed circle that can be recast/detonated; Omega Cast
  explodes when it expires.
- **Staff swings (47.5–53 s).** Each swing draws a **large dark-ink crescent
  with a white-hot leading edge and gold sparkle streaks**, sweeping around
  the body (roughly 180° for the light swings, near-full circle on the heavy
  spin). Contact frames hold for a beat then the character is already turning
  into the next swing; the floor ring and gold shockwave pulse on the heavy
  hit. Golden lightning strikes land on hit. This is the same
  wind-up → contact → hold → cancel grammar as Hades I, scaled up in colour
  and arc size.
- **Magick & Omega.** HUD keeps HP bottom-left and adds the blue **Magick**
  bar directly under it. Holding Attack/Special channels an **Omega** version
  that costs Magick (Witch's Staff Ω Attack 20 MP, straight line front and
  behind; Ω Special a big AoE sweep; Ω Cast a larger circle that detonates).
  Dashing does not interrupt the channel but cancels the Omega recovery
  (wiki/guides). Melinoë's cast circle, sprint and Omega channels are the
  visible Hades II "verbs" layered on top of the Hades I skeleton.
- **Sprint.** Holding Dash keeps moving faster (sprint) rather than spending a
  fixed dodge; the dash itself is shorter with a tighter i-frame window, and
  sprint is the default way to cross a room and kite. Dash-strike still exists
  and is the main offensive opener.
- **Combos.** Attack → Attack → Special/cast at the contact window cancels the
  light recovery; dash-strike → attack → Special loops; Omega moves finish.
- **Enemy tells & packs.** Enemies are fewer per room than Hades I but cast
  larger shapes, with adds/summons in boss fights (Scylla's band) and
  multi-part red ring telegraphs.

## Comparative matrix — Hades I vs Hades II vs KAGAMI 9.0 (round 10)

| Element | Hades I | Hades II | KAGAMI round 10 |
|---|---|---|---|
| Light attack | 3-hit chain, 5f wind-up / 11f contact / 41f recovery, dash-cancel recovery | Same skeleton, slightly looser cancels, staff arcs huge & high contrast | 3-hit chain .28/.30/.42 s, active .080–.200, hold pose, dash-cancel; white-hot crescent + ink stroke, cross echo on L3 |
| Special | Wide committed swing/spin | Separate Special + hold for Ω Special (Magick cost) | Heavy (tap) .52 s committed; hold → **Ω Special** spin-cleave costs 15 Magick, repeats cost 15 each; no Magick = plain heavy |
| Dash | 2 charges, full i-frames, dash-strike from dash end | Shorter dash; Sprint (hold) carries movement; dash-strike | 2 charges, .15 s i-frames, dash-strike at dash end; **Sprint** on held Dash ×1.32 with trails |
| Cast | Bloodstone projectile | Placed cast circle / ring, Ω Cast detonates | Blade projectile + cast rune ring FX; **cast cancels light recovery at act1** |
| Resource | none (HP only) | **Magick** bar under HP; Ω moves cost it | **MAGICK** bar under BLOOM in HUD, 60 max, 4/s regen, +6/kill, refill on room clear/stage start; Ω Special costs 15 |
| Combo cancel | dash-cancel; attack→special | attack→special/cast at contact window | lights cancel into heavy/cast/arts at act1; heavy committed to full recovery (dash still cancels) |
| Movement feel | fast dash-to-dash | dash → sprint flow, bigger arena | dash → hold → sprint; 264 px/s walk / 348 px/s sprint / 930 px/s dash, accel 46 |
| Camera | fixed-pitch follow, whole room fits | closer follow | zoom 1.055 + smoothed ±16/±9 px look-ahead follow |
| Feedback | hitstop, white flash, slash arcs, accumulating numbers, directional hit FX | same + brighter magic, cast circles, gold lightning, Omega channel rings | real hitstop freeze + buffers, slow-mo perfect dodge, directional streaks, accumulating numbers, contracting cyan Magick ring while channeling Ω |
| Enemy design | attack tokens, gleam wind-up, locked telegraphs, punish recovery | larger shapes, fewer but heavier enemies, adds in bosses | tokens 1–2 melee + 1 ranged, wind-up gleam + flinch delay, punish recovery, flanking, 5/6/6 ring-spawned waves, telegraphs == hitboxes |

Adaptations kept for KAGAMI's smaller run: Magick regenerates 4/s (Hades II is
stingier) so a 3-wave chamber always has Omega plays; the Ω Special reuses the
existing cleave instead of adding a separate button; Cast stays a projectile
because the run's boon system already rewrites it.

---

# Hades I — "All Bosses & Ending" (YouTube Ho4ShLqMVDY) analysis → Round 12 overhaul

Source: FFM TV compilation, 38:19, 720p60 (downloaded via yt-dlp with browser
cookies to `/tmp` only; chapters used to slice Megaera / Bone Hydra / Asterius
/ Theseus+Minotaur / Hades fights and sampled at 2 s + 10 fps beats).

## What the footage proves (and the earlier showcase didn't show as clearly)

- **Rooms are 2–3 screens.** In every fight the camera pans across quadrants:
  Megaera's Tartarus hall, the Hydra's lava arena, Asterius's Elysium bowl and
  Hades's snowfield all extend well past the viewport; the boss is frequently
  off-screen or clipped at an edge while its telegraph fills the frame. Hades
  does **not** fit the room on one screen — it scrolls.
- **The player is tiny.** Zagreus is ~65–75 px tall in a 720p frame (~10% of
  screen height) against 2–4× larger bosses. Kiting space is the resource;
  attacks cross 40–50% of the screen (Asterius leaps/charges, Theseus spear
  throws, Hades's full-screen spear sweep at ~28 s in the slice, Hydra heads
  extending across the lava).
- **Telegraphs are room-scale shapes**: Asterius/Theseus purple cast rings
  (~15% of screen width each, several at once), Megaera's red whip rings,
  Hades's sweeping green crescents. They read because the *floor* is empty
  space, not because the shapes are small.
- **Bosses move.** Every boss traverses the arena between attacks (charges,
  leaps, teleports, dashes to player position); none of them camp a corner.
  Their attacks *start* from where they land, which is what makes dash-strike
  positioning a skill rather than a stat check.
- **Weapons change the geometry.** Across the compilation the player cycles
  bow (long thin arrow lines), spear (huge sweeping crescents), fists (short
  rapid bursts) and rail (straight beams) — the *shape and range* of the
  swing is the weapon identity, not a damage multiplier.

## Round 12 response (implemented)

| Hades reference | KAGAMI 9.0 round 12 |
|---|---|
| Scrolling camera, rooms 2–3 screens | Floor enlarged to 1120×500 world px (−240..880 × 70..570, was 560×204); smoothed follow camera with aim look-ahead, centre clamped so the painted plate always covers the view; backdrop now drawn in world space, stretched over the map rect |
| Player ~10% of screen height | Actors 0.75× → **0.60×** scale (Hina ≈ 37 px tall in the 360-high internal frame); bosses 1.2×/0.68× |
| Bosses traverse the arena | Widow charge 280→560 px, thief shade-dash 220→460 px to the wall; ring spawns 150–210 px out so packs arrive from all sides of a real room |
| Weapon = swing geometry | **Per-weapon frame data** (`atk_def_w`): tessen quicker/shorter step (×0.85 dur), odachi slower wind-up (+0.02 s, ×1.15 dur); snapshot exports live `atkAct0/atkAct1` (offsets 61/62) so poses track Blood truth instead of mirrored tables |
| Readable multi-frame swings | Custom RD Flow Hina attack strip (windup/thrust/sweep/guard, seeds in `assets/rdflow/CREDITS.md`) replaces the pack's 4-frame strip for attacks when loaded, pack strip remains fallback |

Deliberately not copied: Hades's per-boss bespoke animation (needs hand-keyed
art beyond RD Flow's pose stills), destructible environments, and the full
weapon roster — the three existing weapons now differ in frame data + feel
instead of only multipliers.
