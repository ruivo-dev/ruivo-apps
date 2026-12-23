> **Superseded by 4.0.** The shipped game is described in `redesign-4.0.md` and `architecture.md`; this document is kept as historical pitch material.

# KAGAMI (鏡)

### A moon in two worlds

*Isometric anime ARPG · hand-pixeled 2D · browser-native*

---

## The pitch

The moon has been stolen, and nobody noticed except the girl whose job it was
to polish it.

You are **Hina**, last keeper of the Moonmirror Shrine. Armed with the
**Broken Mirror** and a nine-tailed fox who is definitely not trustworthy, you
descend through a world that is half painting and half memory to take the moon
back.

## The hook: the Flip

One button. The world turns inside out.

| | Living world (Utsutsu) | Reflection (Utsushimi) |
|---|---|---|
| Palette | vermilion, gold, sakura | indigo, moon silver, foxfire |
| Geometry | the shrine as it is | the shrine as it remembers itself |
| Enemies | flesh-and-lacquer yokai | their true, mirrored forms |
| Traversal | broken bridges, locked doors | mended bridges, stairs made of waterfall |

Rules that make it a game and not a filter:

- Flipping costs **Luster**, which you earn by parrying and keeping a combo.
  It is never on a cooldown you can wait out.
- Some tiles exist only on one side. Some walls exist only on one side.
- Some enemies are solid only in one layer and *vulnerable* only in the other.
- Flipping mid-dash carries momentum and grants one i-frame beat. Flipping
  mid-combo extends the chain. Flipping mid-air slows the fall.
- A perfect parry refunds the flip. That is the loop: **parry → flip → punish**.

Flip is traversal, puzzle, defence and combo extender at once.

## Feel

Fast, readable, anime. Big silhouettes, clear 8-frame tells, a parry that stops
time for a heartbeat, and a combo rank that climbs from **D** to **S** while the
blade starts to sing.

Reference feeling: the crispness of a 2D fighting game, the mood of a Ghibli
night scene, the bite of a good soulslike, the drama of a magical-girl
transformation sequence.

## The loop

One continuous story, no resets.

```
stage → rooms → checkpoint → encounter or mirror puzzle
  → mini-boss → boss → story beat → next stage
```

- Four stages: Vermilion Shrine, Bamboo Sea of Clouds, Inkwell Depths,
  Moonmirror Sanctum.
- Each stage is 25–40 minutes and ends with a boss and a story beat.
- Everything you earn stays: charms, shards, talismans, upgrades, story
  flags, map knowledge.
- Death returns you to the last checkpoint. It never takes your items,
  currency or progress. There is no run to restart.
- The whole story is 2–3 hours in one sitting or across many; the save never
  rewinds.

## Combat

### Verbs

| verb | input | role |
|---|---|---|
| Light | J | 4-hit chain; finisher launches |
| Heavy | K | guard break; big posture damage |
| Dash | Shift | 8-directional, i-frames, passes through enemies in the reflection |
| Parry | L | 10-frame window; perfect parry = 0.35 s slow-mo, Luster, combo |
| Talisman | I / O / P | three equipped casts (Blossom, Chain, Ward) |
| Flip | F | swap layers |
| Ultimate | Space | at full Luster: **Mirror Bloom** cut-in and screen-wide bloom |

### Resources

- **HP** — drawn as sakura petals, not a bar.
- **Luster** — the mirror gauge; earned by parries, perfect dodges and rank
  upkeep; spent on flips and the ultimate.
- **Posture** — enemies stagger when it breaks; bosses have phases instead.

### Talismans

- **Blossom** (paper) — petal AoE, cuts spirit-type enemies.
- **Chain** (ink) — hooks and pulls, breaks shields.
- **Ward** (bell) — a ring that stuns anything that crosses it.

Paper cuts spirits. Ink breaks shields. Bell stuns. Enemies telegraph which one
they fear.

## Characters

**Hina** — 17, shrine keeper, practical to a fault, quietly grieving, always
hungry. She talks to the mirror like it is a difficult coworker.

**Kiku** — a nine-tailed fox spirit who floats, complains about the weather and
knows far more than she says. Comic relief with a knife in her sleeve.

**The Mirror Thief** — a silhouette wearing Hina's face. She fights with Hina's
own moveset, mirrored. She flips when you flip.

**The Moon** — a character, not a place. Wounded, vain, and hiding.

## Regions

1. **Vermilion Shrine** — hub and tutorial. Sakura courtyard, torii path, bell
   pavilion, the polished mirror hall.
2. **Bamboo Sea of Clouds** — floating islands, koi spirits swimming through
   air, wind that pushes you between platforms, vertical rooms.
3. **Inkwell Depths** — a calligraphy abyss. Black water, paper wards, brush
   strokes that become ground, rooms that are unfinished drawings.
4. **Moonmirror Sanctum** — the mirror itself. Everything is reflected; the
   final arena is a folding screen.

## Bosses

| boss | fantasy | teaches |
|---|---|---|
| **The Ink Crane** | a calligraphy crane that paints the arena | read the brush, flip the painting |
| **The Bell Widow** | a bronze bell wearing a kimono | parry rhythm, sound tells |
| **The Mirror Thief** | Hina's reflection | your own moveset, mirrored |
| **The Paper Moon** | the stolen moon, folded from paper | everything; phases unfold the arena |

## Story beats

1. The moon is missing from the sky over the shrine; only the mirror shows it.
2. Kiku arrives, insufferable, claiming to be a "consultant".
3. Descending, Hina finds shards of moon inside normal objects: a bell, a
   lantern, a koi. The world is made of the moon's memory.
4. The Mirror Thief appears. She knows Hina's name before Hina says it.
5. Reveal: the Thief is Hina from the last cycle, who failed. Kiku is the
   moon's messenger, and the moon stole itself to escape being worshipped.
6. Final choice: restore the moon to the sky, or keep the reflection world,
   where the spirits actually live. The ending changes the hub's sky.

## Progression

- **Charms** (passive, 3 slots) from bosses and secrets.
- **Mirror shards** socket into the charms and change their tier.
- **Talisman unlocks** from mini-bosses.
- **Hub upgrades** paid with petals (soft currency): max HP, Luster cap,
  talisman slots, a charm forge, a boss memory gallery.

Death is a checkpoint, not a reset: you respawn at the last shrine or
checkpoint with full progress, keep every item and story flag, and only the
boss you were fighting resets its own fight. No roguelite meta-progression,
no run currency, no lost levels. The story only moves forward.

## Tone and writing

Earnest, a little melancholy, never grimdark. Anime cadence without parody.
Short lines. Portraits with two-frame blinks. Hina is dry; Kiku is theatrical;
the moon is a diva.

## Non-goals

No open world. No crafting spreadsheet. No gacha. No 3D. No multiplayer in v1.
