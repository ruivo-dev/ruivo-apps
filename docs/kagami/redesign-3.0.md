# KAGAMI 3.0 · Nightbloom

*The makeover after a clean HUD still wasn't enough.*

---

## 1. The verdict, in evidence

The user's words: **"this still looks awful… I want this to be like Hades, be
more fluid, actually just 1 or 2 story conversations if any, I don't really
care about a decent story, just want to beat the shit out of other NPCs and
bosses, acquire skills."**

Pulled from the live build on 2026-12-22 (title, hub, Torii Path):

1. **One dark purple-blue soup.** Floor, walls, water, sky, props and HUD all
   sit in the same 20–35 % luminance band with the same indigo hue. Nothing
   has value hierarchy, so nothing is the subject.
2. **The floor is the loudest thing on screen.** A full-screen repeating
   diamond lattice + checker dither, with the same contrast as Hina and the
   yokai. Characters drown in wallpaper. Red-brick tile trim repeats like a
   conveyor belt, and five identical torii stand in one room. There is no
   focal point, no light pool, no cast shadow, no depth layer, no foreground.
3. **Sprites are small and camouflaged.** Hina is 24 × 32 px of pale blue-white
   against equally bright flooring; enemies are lantern/umbrella props that
   read as scenery. No silhouette scale contrast between player, swarm, elite
   and boss.
4. **The HUD still talks over the game.** First frame in the hub: location
   lockup, objective banner, weapon chip, door label with a seal sentence and
   a bottom toast — five blocks at once. In a fight: location, objective
   banner, weapon chip, door label, tutorial sentence, petals. Staggered fade
   timers mean *something is always there*. The objective banner is the
   biggest shape on the playfield.
5. **The title is not key art.** Flat navy bands, a plain white disc moon with
   rectangle craters, unexplained ladders at the edges, menu text overlapping
   the tagline and a help line colliding with a dashed rule. It says
   "prototype", not "anime action".
6. **No life or light.** Static backdrops, no parallax, no lantern pools, no
   drifting foreground, no cloth. Only a vignette and a darkening tint.
7. **Thin content, wide surface.** 34 rooms, 4 regions, NPCs, quests, hub
   services, story beats — all at low fidelity. The thing the user wants
   (dense fights, bosses, skills every few minutes) is diluted by corridors,
   story gates, tutorials and walking.

The lesson: another colour tweak or HUD fade will not fix this. **Throw out
the tile-lattice look, the text layer, and the slow story-heavy structure.
Rebuild around painted arenas, poster-grade characters and a fight-first
loop.**

---

## 2. The 3.0 thesis

> **20 seconds into KAGAMI you are dashing through a lit arena, cutting
> through a crowd in a frame that could be a poster, and the next thing you
> pick up visibly changes how you fight.**

Six non-negotiables:

1. **Fight first.** New Game → one short cold open (≤ 15 s, skippable) → first
   arena, enemies on you within 3 s. Dialogue total in the whole game: **2
   conversations**. No NPCs, no quests, no story gates, no hub walking.
2. **Painted, not tiled.** Every arena is a composed illustration: clean
   court, one dominant landmark, warm light pools on cool night, dark
   foreground frame, moving ambience.
3. **Poster-grade characters.** Hina and the yokai are bigger, outlined, rim
   lit, and own colours the world does not.
4. **Hades pace.** Dash is a chain and a universal cancel; attacks cancel into
   dash, flip, parry or the next attack; enemies wind up visibly, get knocked
   around and die loudly; executions, slow-mo parries, 4–8 enemies on screen.
5. **Skills are the reward.** Clear an arena → pick 1 of 3 skill cards, every
   time. Skills are permanent, visible in combat, upgradable, swappable in a
   proper loadout screen.
6. **Silent HUD.** Glyphs and numbers in corners; zero sentences during play;
   zero banners. One 2.5 s caption on room entry. The only big UI in the game
   is the reward card screen.

Kept from 2.0: continuous progression (no resets, no lost items, death =
retry the current arena), the two-form Mirror Flip, parry/riposte, rank/Bloom
(simplified), 480 × 270 integer-scaled canvas, fixed 60 Hz step, seeded RNG,
code-native deterministic tests, zero console errors.

---

## 3. Art reset: "Moonlit Lacquer"

One art direction: **ink-night navy, warm lacquer light, vermilion and
sakura hero, foxfire magic.** The reference feeling is Hades' strong
comic-value staging crossed with anime key art — not a pastel diorama.

### 3.1 Master palette (30 colours, replaces the 2.0 set)

Ramps hue-rotate from shadow → highlight; never grey. New names are
additive; keep old `PAL.*` aliases in `art/palette.js` mapped onto these so
existing callers don't break.

| ramp | swatches (dark → light) |
|---|---|
| **Night / Ink** | `#070a14` `#0d1626` `#15233b` `#1f3352` |
| **Steel / Moon** | `#2c4a6b` `#49708f` `#7ba3bf` `#b4d3e6` `#e9f5fc` |
| **Vermilion** | `#3f101c` `#7a1a2a` `#b82a31` `#e84a3c` `#ff8f66` |
| **Gold / Amber** | `#4d2c12` `#8a4e1c` `#cf8527` `#f6c453` `#ffe9a8` |
| **Sakura / Petal** | `#6e2947` `#a63e63` `#dd7695` `#f5b0c3` `#ffe3ea` |
| **Foxfire / Jade** | `#0f3a37` `#1c6559` `#359c84` `#7fe0b8` `#d2fff0` |
| **Paper** | `#fff8ec` |

Hard rules:

- **Night is navy, not purple.** Background pixels: 80 % in Night/Steel, hue
  separated between shadow and lit faces; plum is demoted to a rare accent.
- **The hero owns vermilion + paper-white + bright sakura.** Non-hero pixels
  in any arena may use at most ~3 % within 10 OKLab units of her `#e84a3c`
  haori or `#e9f5fc` hair. Torii are deep vermilion (`#7a1a2a`/`#b82a31`),
  never `#e84a3c`.
- **Brightest = gameplay.** Light sources, attack telegraphs, hit VFX and
  Hina's blade are the only L > 85 % pixels. Enemy wind-up cores/eyes flash
  gold `#ffe9a8`→red `#ff8f66`; nothing ambient in the scene is that bright.
- **Lighting:** warm ellipses painted under lanterns/windows using 4×4 Bayer
  only in a narrow transition band; broad moon rim + cool cast shadows;
  vignette stays, but corners go to Night 0 (`#070a14`), not flat black.
- **Dither only in light/shadow transitions and water/mist** (< 8 % of frame).
  No checkerboard floors. No brick stripes. No tile-scale pattern whose
  luminance swings more than 5 %.
- **Palette share target per arena frame:** 65–80 % deep navy/steel values
  (L 10–35 %), 10–20 % warm lit surfaces, 5–10 % saturated accents
  (vermilion/sakura/gold/jade), < 5 % near-white (hero, blades, telegraphs,
  highlights).

### 3.2 Arenas: paint the whole court, never tile wallpaper

Replace the per-tile lattice as the visible style. A room is rendered from
its collision grid + region + theme into **one cached backdrop painting per
(room, layer)** plus a short list of animated overlays. Implementation lives
in `js/integration/art.js` + `js/art/tiles.js` (new `paintArena` path); keep
`drawRoomArt(r, room, layer, time)` as the entry point.

Composition recipe (every arena, both layers):

1. **Back plate (far):** sky/hall wall/treeline/distant roofs in 2–3 flat
   tones; moon or large window shapes; slight parallax (0.94× camera).
2. **Landmark:** one big, off-centre, behind-the-court silhouette ≥ 64 px
   wide — grand torii, shrine roof + steps, bell tower, giant koi statue,
   ink waterfall, folding screen, moon disc, dead tree with ribbons. Three
   tones max, no interior noise. This is the room's identity.
3. **Court floor (walkable):** the collision-true floor drawn as a clean
   court — large stone slabs / packed earth / planks / shallow water — base
   tone within one ramp step, sparse cluster detail only (3–5 moss tufts,
   cracks, 1 inlaid crest or moon-phase ring at a focal spot, fallen petals
   in corners). Keep the centre 70 % calm so fighters read. Boundary comes
   from the real collision shape: low curb, railing, water edge or steps,
   not a repeating red-brick conveyor.
4. **Edges / level change:** walls, cliffs and voids become dark solid
   masses with a 1 px cool moon edge on top; stagger silhouettes, cluster
   props instead of scattering.
5. **Warm light:** 2–4 lantern/brazier pools painted on the floor and on
   the nearest wall face; one cool moon sheen across the court. Each region
   shifts the key: shrine = amber + vermilion; bamboo = jade-green moon +
   gold; inkwell = cold moon + cyan foxfire; sanctum = silver + rose.
6. **Foreground frame:** dark silhouettes touching 1–2 corners (bamboo,
   branch, banner, roof eave) in Night 1–2, no outline, drawn after entities
   at 1.05× parallax.
7. **Life:** at least two ambient motions per room — drifting petals/leaves,
   embers/fireflies, lantern or flame flicker, water shimmer/koi ripple,
   banner/cloth sway, incense. Cheap, deterministic, reduced-motion aware.
8. **Reflection layer:** same composition, re-lit — warm pools become jade
   or cold silver, sky shifts to indigo/rose, water turns bright, edge rim
   becomes foxfire. It must read as "the same place turned inside out", not
   a tint slider.

Delete from the renderer: repeating diamond/checker ground fill, per-tile
rim highlights, brick-trim walls, identical prop copy-paste (max 1 torii per
room, and it's the landmark), ladders/stairs at screen corners.

### 3.3 Characters

- **Hina: 36–40 px tall** (up from ~28), 1 px ink outline (`#0d1626`) all
  around + 1 px moon rim on her upper-left silhouette. Silhouette first:
  large silver-white hair mass with two trailing tails, short vermilion
  haori, dark hakama, long katana held low, white ribbon. Face: 2 px eye
  highlights, readable at 1×. Every state has anticipation → smear/action →
  follow-through: idle (breath, hair sway, blink), run (3-frame stride with
  hair/cloth lag, dust), dash (lean, streak, 2 afterimages), 4-hit light
  chain (distinct arc each, smear frame), heavy, flip, parry, execute, hurt,
  death. Animations 10 fps, movement stays 60 fps and snaps to pixels.
- **Yokai: 32–64 px, one exaggerated silhouette each, glowing weak core.**
  Sumi rat swarm (low, 20 px, many), Chochin lantern (round jaw + tongue
  flame), Kasa umbrella (wide carapace + one eye under the rim), Oni brute
  (tall, huge shoulders + club), Nue (thin lightning tail), Koi spirit
  (floating ribbon body), Bell monk (round bell head), Paper apparition
  (folded sheet body). Idle = cool/dark with rim; wind-up = bright core/eye
  + body pull-back + glint; strike = saturated smear. Tell colours always
  brighter than the scene.
- **Bosses: 72–128 px**, 3–5 big masses, cloth/appendages animated. Each
  phase visibly changes the body (armor cracks, glow shifts, arena hazard
  appears) — no invisible scaling.
- **Elites:** palette shift + one added silhouette feature (horns, halo,
  wing pair); do not scale sprites off-grid.

### 3.4 VFX

- Slash arcs read from across the room: 3–4 px white core, 8–12 px coloured
  body, 2–3 frame anticipation-free smear, trailing petals/ink. Heavy/crit
  adds a brief 2-frame impact flash and frame freeze.
- Parry: gold star burst + expanding 2-frame ring + 4-frame slow-mo + bright
  Luster pickup.
- Execution: 0.3 s beat — ink brush cut across the screen, red seal stamp,
  enemy bursts into petals. No dialogue text.
- Dash: 2–3 afterimages in the player's key colour + a small ground dust.
- Hit flash is a 2-frame warm per-channel gain (never white silhouette);
  damage numbers are tiny, 4–6 px digits, drifting up, capped at 3 per
  target, never over the hero.
- Tick-aligned: every effect on the fx layer at 1 art pixel = 1 px; no
  sub-pixel alpha smear.

### 3.5 Title screen (key art, not a list on a gradient)

Full-bleed illustrated poster at 480 × 270: Hina seen from behind/side on a
torii crossbeam or shrine roof edge, katana drawn, coat and hair moving in
the wind, the giant moon behind her cracked like a mirror, shrine roofs and
a glow of lanterns below, sakura petals sweeping across. Three parallax
layers + animated petals/clouds/blade glint. Title logotype `KAGAMI` hand-cut
and large (≥ 140 px wide) with a vermilion seal 鏡; subtitle
`A MOON IN TWO WORLDS` in the 5 × 7 font. Menu: three items bottom-left on a
single ink-lacquer strip (New Game / Continue / Settings), vermilion seal
cursor. Zero overlapping text; the help line is one row at the very bottom
with generous margin. Title state honours reduced-motion.

### 3.6 HUD (silent by default)

No panel boxes around every system. No objective banner, no form chip, no
memory counters, no talisman boxes, no door sentences, no tutorial walls.
All text is 5 × 7 pixel font; keycaps only where context demands.

**Safe / between fights — persistent elements: 3 max, 0 words.**
- Top-left: petal HP row (8–12 petals; lost petals hollow, 1 px ink plate
  only where it overlaps busy art) + Luster as a slim crescent gauge below.
- Bottom-right: three active-skill glyphs with keycaps I/O/P, cooldown dim.
- Room caption bottom-left: one line, small, for 2.5 s on entry, fades.
- Interaction: glowing gate glyph on the floor; only when the player is
  within ~1 tile, a single keycap prompt (`ENTER`); sealed gates show a lock
  glyph and a red barrier, never a sentence.

**Combat — add only 2 contextual pieces.**
- Top-right: combo/rank brush letter (appears at combo ≥ 3 or rank ≥ C;
  D–S colour ramp, pulses at S/Bloom). At S a brief "BLOOM" glyph tag.
- Boss: name + long HP bar with phase pips at bottom centre.
- Player HP/Luster and skill slots stay corner-anchored and do not move.

**Reward draft — the one big UI moment.**
Darken playfield, 3 lacquer cards (≈ 104 × 132 px) side by side with 24 px
icon art, skill name, one-line effect, tag sigil, rank pips, keycap 1/2/3.
Cursor/keys select; chosen card flashes into a seal. No paragraphs, max 9
words per card description.

**Menus (Shrine hub / pause / settings):** one tabbed lacquer tablet over
the shrine vista or dimmed arena; big header, list rows with seal cursor,
keybind hints in one footer row. Keyboard + mouse, visible focus, ESC back.

---

## 4. Combat 3.0: Hades pace

Target feeling: never waiting for an animation to finish; always choosing
the next verb; every enemy action readable the first time.

### 4.1 Player kit & cancel law

- **Move:** near-instant acceleration (≤ 0.08 s to full speed), crisp stop,
  no slide; run 160 u/s equivalent, diagonal normalised.
- **Dash:** 2 charges, 0.22 s recharge, 0.14 s dash, i-frames in the first
  70 % (not the tail), can chain from frame 4 of the previous dash, can
  cancel *any* attack recovery and any recovery from frame 0 of recovery.
  Dash-attack: attack pressed during dash becomes a wide 2-hit slash.
- **Light chain:** 4 hits, ~0.22 s each, 0.06–0.08 s active window, buffered
  next input (0.15 s) fires on the first legal frame; hitstop 0.05–0.06 s.
  Hit 4 launches. Recovery cancels into dash, flip, parry, or next attack.
- **Heavy:** hold to charge up to 0.35 s, release for armour-break launcher;
  dash/flip cancels out.
- **Flip (F):** swaps Sakura Blade ⇄ Ink Chain with momentum kept; deals a
  mirror cut on crossing an enemy; start/active/recovery shortened; cancels
  out of attack recovery; mirror cancel after active resets the chain.
- **Parry (L):** 0.12 s perfect window; perfect = 0.25 s slow-mo, Luster
  refund, enemy stagger, riposte prompt (next hit ×1.8); projectiles batted
  back.
- **Execute:** when an enemy is staggered/poise-broken, prompt appears;
  input triggers 0.35 s execute (brief invuln), kills normal foes, heals 1
  petal, bursts VFX. Bosses take big chunk damage instead.
- **Input:** WASD/arrows, J/K/L/F/Shift/Space, I/O/P, plus touch controls;
  0.15 s buffer on every verb; never eat an input during hitstop.

### 4.2 Enemies & bosses

- Every enemy attack has: wind-up ≥ 0.4 s (elite fast attacks ≥ 0.28 s),
  glow + glint at 80 % wind-up, a sound cue, then a committed strike with a
  visible floor shape (arc, line, circle). Attack tokens: up to 2 melee
  wind-ups at once, staggered; ranged enemies alternate.
- 8 archetypes across the 4 regions (see §3.3): swarm, exploder, shielded
  front, heavy slam, teleport-zoner, ranged arc, buffer/shockwave, splitter.
  Each region introduces 2 and combines them in its arena waves.
- Poise/stagger, knockback, launch juggling; enemies die in 2–5 clean hits;
  bodies fly away from the blow and dissolve into petals/ink.
- **Four bosses, three phases each** (order = region order):
  1. **Bell Widow** — bell swings and shockwave rings; teaches parry timing.
  2. **Ink Crane** — brushes ink lines across the floor; teaches dash
     spacing and flip through paint.
  3. **Mirror Thief** — copies Hina's chain/dash and flips when you flip;
     duel of verbs.
  4. **Paper Moon** — folded moon phases; arena panels fold/rotate hazards;
     all verbs.
  Each phase change: 1.2 s stagger + body transformation + new pattern +
  brighter arena light. Boss intros are a 1.2 s name stamp (name + one
  tagline), skippable.
- **Mini-bosses:** one elite-with-adds arena before each boss.

### 4.3 Feedback & camera

- Hitstop (0.05–0.12 s), snapped shake (2–6 px, setting-scalable), warm
  2-frame flash, sparks/petals/ink, small damage digits, sound. Kills get
  0.12 s slow-mo + burst + launch. No full-screen white flashes.
- Camera leads the hero's velocity by ~20 px, clamps to the arena, stays
  rock-steady otherwise; impact "zoom" is done with a 2 px push + shake +
  edge bars, never by scaling the framebuffer (pixel grid stays 1:1).
- Arena lock: gates slam shut visually (red barrier + chains) and the
  camera holds the court; no wandering.

---

## 5. Flow 3.0: fight, loot, fight

```
Title → New Game
  → Cold Open (Kiku, ≤ 8 lines, skippable) ──┐
  → Arena (25–50 s, 2–3 waves, 4–8 on screen) │
  → Pick 1 of 3 Skills (3 s) → next Arena     │  ×4 per region
  → Mini-boss Arena → Skill draft             │
  → Boss (3 phases, name stamp) → Keystone    ┘
  → Next Region … → Paper Moon → ending still → Shrine (Duels unlocked)
```

- **4 regions × 5 fights = 20 arenas**, 8–10 painted arena sets reused with
  different wave mixes/lighting. 34 rooms and their corridors/gates/secrets
  are retired.
- **Death:** 0.8 s death beat → RETRY card (Enter to retry the arena, Esc to
  Shrine). Full HP/Luster restored; skills, petals, unlocks untouched. No
  run reset, no currency loss.
- **Story: exactly two conversations.**
  1. **Cold Open** — Kiku: the moon is gone, go hit whatever took it.
     ≤ 8 short lines, portraits, Enter to advance, Esc to skip.
  2. **The Thief** — before the final boss: Mirror Thief is Hina's failed
     previous self; six lines, no exposition beyond that.
  Everything else is cut. No NPCs, no quests, no story flags, no hub
  chatter, no branching ending dialogue. Ending = one illustrated still +
  "THE END" + New Game+/Duel loop.
- **Shrine (hub) is a menu, not a walking level:**
  - **Gate** — continue to next arena / region select for cleared regions /
    Duel list (rematch any beaten boss or mini-boss, tougher, no rewards
    needed).
  - **Mirror** — loadout: swap the 3 active skills (I/O/P), view passives.
  - **Altar** — spend petals: +1 max HP (up to 12), +Luster cap, dash
    recharge −1 frame ×3, skill power +10 % ×3.
  Opened automatically after a boss and from the title/pause; one input to
  leave. Background is the illustrated Grand Shrine vista.
- **Tutorials:** never more than 3 words, shown as a keycap near the HUD only
  the first time the verb is available, gone as soon as it is used:
  `SHIFT DASH`, `J STRIKE`, `L PARRY`, `F FLIP`. No tutorial walls.

### 5.1 Skills 3.0 (the reward)

- Every arena clear (and mini-boss) → **pick 1 of 3 cards**. Bosses → **1 of
  3 Keystones** (unique upgrades: extra dash charge, 4th skill slot, form
  capstone, etc.).
- **16 skills, 4 tags (Petal / Ink / Mirror / Bell), 3 ranks each.** A
  duplicate pick levels the skill (Lv 2, Lv 3) with a visible jump. 8–10
  are **active verbs** on I / O / P (cooldown 4–10 s) and are the player's
  visible new toys; the rest are passives that change how existing verbs
  behave (dash leaves foxfire, third slash throws a wave, parry rings a
  bell, execution bursts petals, etc.).
- No percent-stat soup: every card must pass "can you see it on screen?".
  Suggested active set: **Petal Storm** (nova), **Chain Draw** (hook/pull),
  **Mirror Image** (afterimage burst), **Glass Bell** (ring stun),
  **Foxfire Step**, **Ink Tide**, **Plum Rain**, **Sakura Guard**.
- Tag resonance: 3 skills of one tag = a small capstone rule (visible
  glyph), replacing the old capstone/counters UI.
- Loadout editable at the Mirror; no cost to swap. Petals buy Altar
  upgrades only.
- Old charms/talisman/quest systems are merged into Skills and deleted from
  the UI and flow.

---

## 6. Acceptance gates

Every workstream reports with `?step`-driven browser captures at 1920×1080
native pixels, zero console errors, 60 fps.

**Presentation (per shipped screenshot: title, hub vista, 1 arena safe, 1
arena mid-fight, 1 boss arena, reflection layer):**
- One clear focal point; ≥ 1 warm light pool; ≥ 2 animated ambient motions
  in-game; foreground frame present.
- Floor is calm: no repeating tile-scale pattern > 5 % luminance; checker/
  dither < 8 % of frame; 80 % background pixels in Night/Steel ramps.
- Grayscale 1×: Hina's outline↔fill range spans ≥ 60 % luminance and her
  silhouette reads against every arena floor in < 0.5 s. Hero height ≥ 34 px.
- HUD budget: 3 persistent corner elements, 0 words safe (except 2.5 s room
  caption), + rank/boss pieces in combat; **zero** center banners/toasts/
  door sentences/tutorial walls.
- Title: no overlapping text boxes, 3 menu rows, poster fills the frame.

**Combat (bot + scripted captures):**
- From New Game to first hit ≤ 12 s (cold open skippable included); first
  player-held dash within 10 s of control.
- Input-to-hit latency ≤ 4 frames after buffer; ≥ 90 % of buffered chain
  inputs fire; dash cancel legal from every attack recovery; 2 dash charges
  with ≤ 0.25 s effective gap while chaining.
- First 10 s of arena 1: ≥ 4 enemies on screen, ≥ 2 types; arena 1 clears in
  ≤ 45 s for the bot.
- 4 bosses: 3 phases each, phase changes visible, bot can clear each phase;
  no unavoidable damage (all attacks telegraphed ≥ 0.28 s with cue).
- `?auto=all` labs, fixtures, 35-room/arena sweep, `node --check` all green.

**Flow (browser run from New Game):**
- Whole script contains exactly 2 conversations (cold open + Thief); grep
  for dialogue IDs shows none reachable elsewhere.
- Every arena clear offers 3 distinct cards; picking applies immediately;
  loadout change persists across reload; death retries the same arena with
  all skills kept.
- Hub has exactly 3 pages (Gate / Mirror / Altar); Duel rematch works for
  any beaten boss.
- A full bot/scripted run reaches the ending.

---

## 7. Wave 1 workstreams (parallel, one worktree each)

| WS | branch | owns (do not edit outside) | items |
|---|---|---|---|
| **WS-11 · Presentation 3.0** | `kagami/present3` | `js/art/**`, `js/core/render.js`, `js/core/pixel.js`, `js/integration/art.js`, `js/world/ambient.js`, `js/ui/hud.js`, `js/ui/title.js`, `js/ui/theme.js`, `styles.css`, `dev/art-lab.html`, `dev/ui-lab.html` | KG-050 arena/palette/sprite/VFX reset; KG-051 title key art + silent HUD |
| **WS-12 · Action 3.0** | `kagami/action3` | `js/combat/**`, `js/entities/**`, `js/audio/**`, `js/content/enemies.js`, `js/content/bosses.js`, `js/content/memories.js`, `js/content/pacing.js`, `js/content/curve.js`, `js/content/talismans.js`, `js/integration/bosses.js`, `js/integration/enemies.js`, `dev/combat-lab.html`, `dev/redesign-lab.html`, `dev/audio-lab.html` | KG-052 fluid combat law; KG-053 enemies/bosses + active skills |
| **WS-13 · Flow 3.0** | `kagami/flow3` | `js/integration/game.js`, `js/integration/rooms.js`, `js/content/rooms/**`, `js/content/dialogue.js`, `js/content/npcs.js`, `js/content/charms.js`, `js/content/index.js`, `js/content/schema.js`, `js/ui/menus.js`, `js/ui/save.js`, `js/ui/touch.js`, `js/ui/a11y.js`, `js/systems/progress.js`, `dev/content-lab.html` | KG-054 story strip + silent HUD wiring + fast start; KG-055 arena gauntlet, skill draft, Shrine menu, duel |

Contracts between branches:

- `drawRoomArt(r, room, layer, time)` and the `ART` export stay stable for
  `game.js`; `drawHud(ctx, state, art)` and `hudState()` keep their shape
  (`stage`, `player`, `boss`, `dialogue`, `settings`, `time`).
- Skills keep riding the memories pipeline: `MEMORY_BY_ID` entries gain
  optional `desc`, `active`, `rank`, `kinds`; active skills bind to I/O/P
  and appear on `player.talismans` as `{ mark, name, ready, cooldown }` so
  HUD/loadout code can render them without knowing combat internals.
- WS-13 owns all `game.js` HUD wiring: once merged, the old banner/toast/
  wayfinding/form/memory draws are gone and only `drawHud()` + reward cards
  + dialogue + menu remain.
- WS-11 never edits `game.js`; WS-12 never edits `game.js` or art.

**Wave 2 (after merging Wave 1):** full 16-skill pool + keystones + duel
tiers + audio pass + final QA sweep and deploy.

---

## 8. What gets deleted (be ruthless)

- Walkable hub, 4 hub NPCs, quest hooks, hub services, secrets, story gates.
- 34-room corridor/dungeon graph → 20 arena fights over 8–10 painted sets.
- Story beats 1–6, ending choice dialogue, Kiku barks, tutorials,
  `drawBanner`, `drawToast`, `drawHint`, objective list, wayfinding name
  plates, form chip, memory counters, talisman boxes, ladders/scaffold
  props, full-floor tile patterns, red-brick wall trim.
- Charms / talismans / memories as three parallel systems → one Skills
  system (memories pipeline underneath) + petals currency + Altar upgrades.

What survives and gets amplified: **Hina, Kiku, the two forms and Flip,
dash/parry/execute/Bloom, the four boss identities, the four regions'
themes, the four visual tags, continuous saves.**
