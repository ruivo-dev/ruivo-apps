# KAGAMI 2.0 · The Bloom

*The design pivot after the first playable: from diorama to addiction.*

---

## The diagnosis

The 1.0 build is a beautiful diorama, not a game yet: an empty shrine in one
blue, no immediate threat, no reward cadence, no reason to enter the next room.
The user's words: "boring", "gameboy-like", "I was expecting something more
ARPG style, like Hades, but in pixel art."

The fix is not more content. It is **pressure, reward, and expression**:

1. Something is trying to kill you within ten seconds.
2. Every room pays you.
3. Your build visibly changes how you fight.
4. The screen reacts to every hit like it matters.

---

## Pillars

1. **Fight first.** New Game → intro → first fight in under a minute. The hub
   is a small, warm breather, not a level.
2. **Two forms, one button.** The Mirror Flip is a stance swap, not a filter.
   Living form is the Sakura Blade; reflection form is the Ink Chain.
   Flipping mid-combo is the core tech.
3. **Every room pays.** Petals, a memory, a shard, a talisman, a shortcut, a
   story beat. Never an empty room.
4. **Builds, not runs.** Hades-style boon drafting with **no resets**: memories
   persist across checkpoints and can be re-specced at the hub. No roguelite
   meta, no run currency, no lost progress.
5. **Readable chaos.** Big silhouettes, strong tells, a rank that climbs, and
   an S-rank Bloom that turns the screen up.

---

## The 60-second loop

```
room → doors seal → wave 1 → wave 2 → elite or mini-boss
  → clear → reward choice → door opens → next room
```

- Target 30–60 s per combat room, 2–4 min per wing, 25–40 min per stage.
- Every third room is a choice or a treasure, never another empty corridor.
- A mini-boss every 3–4 rooms; the stage boss at the end.

---

## Combat 2.0

### The two forms

| | Sakura Blade (living) | Ink Chain (reflection) |
|---|---|---|
| range | short, wide arcs | long, narrow, pulls |
| chain | 5 hits, launch finisher | 3 swings, spin, slam |
| special | charged iai slash | yank: drag an enemy to you |
| feel | fast, precise, petals | heavy, sweeping, ink |

- **Flip** swaps form, keeps momentum, and cancels recovery after active
  frames. The **mirror cancel** (flip at the end of a chain) resets the chain
  and grants 20 frames of bonus damage.
- Flipping *through* an enemy deals mirror damage and marks it; marked
  enemies take bonus damage from the other form.
- Dash-attack, dash-cancel, jump-cancel on light finishers.
- **Parry** stays: 10-frame window, perfect parry = 0.35 s slow-mo, Luster
  refund, riposte window.
- **Execution**: a staggered enemy can be finished with a cinematic 4-frame
  cut for big petals and a heal.

### Rank and Bloom

- D → C → B → A → S from hits, parries and variety (not just spamming one
  button). Getting hit drops a rank.
- At S: **Bloom** for 12 s: palette shifts, petals stream, attack speed up,
  Luster fills. The screen tells you you are cooking.

### Enemies that create decisions

- **Chochin** (lantern): hops, spits embers, explodes on death.
- **Kasa** (umbrella): shield in the living world, exposed in the reflection.
- **Sumi-nezumi** (ink rats): swarm, circle, punish greed.
- **Nue** (elite): lightning zones, must be parried.
- **Koi Ascendant** (mini-boss): water arena, dashes through the reflection.
- Elites carry affixes: *Warded*, *Frenzied*, *Mirrorbound*, *Explosive*.

### Bosses

Three phases, a pattern library, one arena hazard, one phase that demands a
flip, one that demands a parry chain. The Mirror Thief equips copies of the
player's own drafted memories.

---

## Memories (boons, no resets)

At a shrine or checkpoint, pick **1 of 3** memories. They stack into a build for
the rest of the story, and can be re-specced at the hub for petals.

Examples:

- **Foxfire Edge** · dashes leave a burning afterimage.
- **Paper Storm** · third blade hit throws talismans.
- **Mirror Heart** · flipping refunds 25 % of its Luster and heals 1 HP on a
  perfect parry.
- **Bell Toll** · parries ring a bell that stuns nearby enemies.
- **Crescent Draw** · the chain pull is instant and marks the target.
- **Petal Dance** · kills release homing petals.
- **Ink Tide** · reflection attacks leave pools that slow.
- **Second Moon** · rank S lasts 50 % longer and Bloom starts at A.

Tags (Petal, Ink, Mirror, Bell) create synergies. Three memories of a tag
unlocks a capstone. The Thief copies your tags, so a broken build is also a
harder boss.

---

## Presentation 2.0

- **Kill the mono-blue.** The palette is vermilion, gold, sakura, foxfire,
  moon silver and indigo. Every room has a warm light source and a cold
  shadow. The reflection inverts them.
- **Fewer, better pixels.** Bigger sprites, 3–5 shape clusters, less noise
  dither, stronger value separation, real depth (wall height, contact
  shadows, foreground fronds).
- **HUD hierarchy**: one location lockup (region + room, no overlap), petal
  HP, crescent Luster, talisman slips, rank stamp, boss bar. Nothing else.
- **Impact**: hitstop, warm flash, sparks, chips, petals, ink, one banner,
  damage numbers in lanes, impact frames on heavies, slow-mo on kills.
- **The first minute**: a title that sets the tone, a six-frame intro, then
  action. No wandering.

---

## Continuous progression (non-negotiable)

- One story, four stages, checkpoints. Death = respawn at the checkpoint with
  every item, memory, petal and flag kept; only the current fight resets.
- No run resets, no roguelite meta, no lost currency. Build choices persist.
- New memories, talismans, charms and shards keep arriving all the way to the
  final boss, so the build grows with the story.

---

## 2.0 acceptance

- Five minutes of play includes at least three enemy types, one reward
  choice, one elite or mini-boss, and one form swap that matters.
- No room is empty for more than 15 seconds.
- A player can explain their build in one sentence after ten minutes.
- The S-rank Bloom is reachable in the first stage.
- The hub reads as warm, colourful and alive, not a blue test map.

---

## Movement is the brand

KAGAMI is a movement game that happens to have swords.

- Dash is core, not a cooldown: short recovery, dash-cancel out of any attack
  recovery, dash-attack, flip-dash, chain pull. Every attack displaces the
  player or the enemy.
- Hades pace: 0.2-0.3 s between chain swings, attacks cancel into dash, dash
  has i-frames, enemies get knocked around and die loudly.
- Camera leads the movement, punches on impact, zooms on finishers and slows
  on a perfect parry.
- The first 20 seconds of play include a dash and a hit.
- Enemies are many and readable early; density creates the Hades pressure.

## Modern, uncluttered

"Modern" here means confident restraint, not more ornament.

- **HUD**: one location line, never stacked. Resources sit at the edge of the
  play field: a thin petal HP row, a Luster ring around the player, talisman
  marks as small glyphs. Rank is one big letter. Contextual prompts only.
  Combat chrome hides during dialogue and cut-ins. No box per system.
- **World composition**: fewer props, bigger shapes, one focal point per room
  (the moon, a torii, the boss). Warm practicals against a cool night, value
  separation before detail, foreground framing, contact shadows.
- **Type**: one pixel face, two sizes maximum, generous letter spacing.
- **Motion**: parallax, lantern flicker, petal drift, water shimmer, cloth
  sway, enemy anticipation. Always moving, never noisy.
- References for the feel: Hyper Light Drifter's restraint, Hades' punch,
  Dead Cells' readability.

## Not bland: the checklist

Every screen must pass: a focal point, a warm light, a cool shadow, a moving
thing, a readable silhouette, and at most three text elements.
