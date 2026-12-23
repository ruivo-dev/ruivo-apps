# KAGAMI 4.0 — A Proper Fight

*The rebuild after "this looks like AI slop, the pixel art sucks, the gameplay
sucks, what are we even doing here."*

KAGAMI 3.0 was deleted, not patched. The new game lives in `apps/kagami/` as
7 modules (~6k lines) under a new save key (`kagami_v4_save`). Old 3.0 saves
do not load; there is no migration and no legacy code left in the app.

## What was wrong with 3.0

- **Too many systems, no game.** 34 iso rooms, hub walking, NPCs, quests,
  charms, talismans, 88 modules, and a movement system stacked on top of a
  tile renderer. Every new pass added surface instead of proving the fight.
- **The art was runtime noise.** Tiny 30 px isometric sprites on 480×270,
  Bayer-dithered lances of floor, primitive canvas shapes pretending to be
  characters. Nothing was composed; there was no focal point, no scale, no
  stage presence.
- **No readable combat grammar.** Telegraphs were thin or missing,
  telegraph shapes were drawn in iso world space, attacks didn't cancel
  cleanly, and fights were corridor skirmishes, not arena pressure.

## The remake in one sentence

**One screen, one keeper, two blades' worth of verbs, three regions ×
(swarm arena + boss), one real skill choice after every fight.**

### View and canvas

- **640×360 internal**, 16:9, integer-scaled by CSS (2× at 1280×720, 3× at
  1080p). `imageSmoothingEnabled = false`, every shape and sprite lands on
  whole art pixels.
- **Three-quarter top-down arena** instead of 2:1 isometric tiles. The
  arena is a single 640×360 painted court; characters stand at `(x, y)` on
  the floor, depth-sorted by `y`, no camera scroll. Shake is whole-pixel
  and deterministic from the clock.
- Player is ~80 px tall, bosses 112–150 px. Five yokai + three bosses.

### Art pipeline — baked, not wiggled at runtime

All art is composed by a small scanline rasteriser (`js/art.js`, `Pen`)
that fills whole pixels only, then baked once at boot:

- **Three painted arenas** (`shrine`, `bamboo`, `sanctum`) plus darker/red
  **boss variants**, built from the same 30-colour palette: dark navy night,
  silver moonlight, vermilion lacquer, amber lanterns, sakura, jade foxfire.
  Every scene has a focal landmark (grand torii, jade moon, giant mirror),
  a lit court in the middle, lantern pools, atmospheric depths and animated
  petals/leaves/motes drifting over it.
- **Character sprites** are built from layered filled shapes (ponytail,
  haori, hakama, katana, ribbons), get a 1 px ink outline and baked warm,
  cool, gold, jade, pink and dark tint copies for hit flashes, slow, marks
  and afterimages. Hina has 10 baked frames (2 forms × idle/run/attack/cast/
  hurt); enemies and bosses have normal/open or calm/rage frames.
- **The title is key art**, not a gradient with a menu: Hina on the torii
  crossbeam, a cracked moon, shrine roofs, drifting petals, a custom
  vermilion seal and the pixel logotype.
- **UI is one language**: ink-lacquer panels, thin gold edges, vermilion
  accents, one 5×7 pixel font, a petal HP row, one bloom rail, three skill
  tiles.

> Note: image generation was not available for this build (the image API
> refused with an empty account balance and OpenCode Go exposes no image
> model), so the remake was authored with the deterministic rasteriser
> above instead of external generated sheets. Replacing the baked art later
> only means swapping `art.js` / `sprites.js`; `game.js` and `render.js`
> speak in sprite/background ids.

### Controls

| verb | input | details |
|---|---|---|
| Move | WASD / arrows | 8-way, instant acceleration (208 px/s), hard floor bounds |
| Light | J | 3-hit chain (12 / 14 / 24), buffered, chains from active-end, can be dash-cancelled |
| Heavy | K | tap = heavy slash (32, big knockback); hold ≥0.13 s = **Cleave** (52, 360° nova, breaks kasa guards) |
| Dash | Space / Shift | 2 charges (0.34 s recharge), 0.15 s, i-frames in the first 0.11 s; **cancels any attack/cast recovery**; dash + J/K = dash attack (22, wide) |
| Parry | L | 0.03–0.17 s window inside a 0.3 s stance. Perfect parry: no damage, +22 bloom, 0.2 s slow-mo, +10 hitstop, staggers the attacker 1.3 s, reflects projectiles at ×1.7, free counter-swing |
| Flip | F | swaps Sakura Blade ⇄ Ink Chain, 0.24 s with i-frames, 68 px mirror ring that deals 10 and marks foes (+20 % damage); 1.05 s cooldown; cancels recovery |
| Skills | 1 · 2 · 3 | the three drafted active skills, 4–9 s cooldowns, scaled by level |
| Bloom | R | at 100 gauge: 6 s of +25 % damage, faster dashes/skills, petal aura |
| Pause | Esc | Resume / Restart fight / Settings / Quit to title |

Hidden depth worth knowing, not required: parry can be pressed out of attack
recovery; the third light hit into a buffered light continues into heavy;
dash-attack is a two-beat wide arc; the Mirror Thief's glowing stance is a
counter — let it expire and dodge the blades instead of mashing.

### Combat grammar

- **Every enemy blow is telegraphed on the floor** with its real hit shape —
  circle slam, lane charge, projectile lane (one lane per shot for the koi
  fan), or cone arc — plus a wind-up pose/tell sound and a brightening pulse.
  Telegraphs are pixel rings/rects/arcs in the floor plane, so what you see
  is what hits.
- **Attack tokens** cap melee wind-ups to two and ranged to one at a time;
  mobs tag-team instead of swinging in sync.
- **Poise** breaks into a 1.0–1.2 s stagger (staggered foes take +35 %).
  Kasa umbrellas block light hits from the front, break to heavy hits or a
  parry, and are open during their charge recovery (visible open sprite).
- **Hit feel**: 0.04–0.065 s hitstop (0.08 on parry, 0.14 on boss death),
  snapped shake, warm tint flash (never a white cutout, capped at 62 %),
  spark/petal bursts, floating digits, slow-motion kills, ring bursts.
- **Bosses have two phases** at 50 % health with a 1.35 s invulnerable
  transition, a new palette/sprite, phase bar pips, and new/faster patterns.
  All three are beatable, distinct, and tuned for 45–90 s human fights
  (540 / 640 / 780 HP).

### Content

**Regions** (one arena + one boss each; both fights drop to a 1-of-3 card):

1. **Act I · Vermilion Shrine** — Court of Bells → *The Bell Widow*
   (bell-head matriarch: swing arc, expanding toll rings, bell toss, phase-2
   charge + lantern imps).
2. **Act II · Bamboo Sea of Clouds** — Swaying Grove → *The Ink Crane*
   (origami crane: ink-wave lanes, diving line + ink pools, feather fans,
   phase-2 ink storm).
3. **Act III · Moonmirror Sanctum** — Folded Hall → *The Mirror Thief*
   (your dark reflection: slash dashes, a mirror stance that punishes greedy
   swings, blade fans, phase-2 crossing twin dashes + rain).

**Yokai**: Ink Rat (pack lunge), Lantern Imp (ember lane), Umbrella Yokai
(shielded charge), Koi Spirit (three-shot fan), Oni Brute (big telegraphed
circle slam).

**Draft pool** — 8 actives + 4 passives, 3 levels each via duplicates; the
first three actives fill slots 1–3, passives stack freely:

- Actives: Petal Storm, Chain Draw, Mirror Image, Glass Bell, Foxfire Step,
  Ink Tide, Plum Rain, Sakura Guard.
- Passives: Twin Fang (finisher adds a blade wave), Mirror Heart (parry
  heals a petal), Long Reach (+22 % melee range per level), Wind Step
  (+1 dash charge, faster recharge).

**Story**: exactly two conversations, forever — a 4-line cold open with Kiku
and a 3-line Mirror Thief exchange before the final arena. No hub, no NPCs,
no quests, no branching endings; the ending is one still with time/deaths.

**Progression**: stage-start checkpoints; death → YOU DIED → Enter retries
the same fight with every petal, skill level and passive intact, Esc returns
to the title without losing progress. Save is one `localStorage` object,
written at every fight start, draft pick and retry. Continue appears on the
title on reload. Finishing the game clears the save for a clean run.

## Acceptance evidence

`node scripts/kagami-qa.mjs` boots the real page, drives it through
`window.__step`, prints per-check detail and writes 1280×720 stills to
`qa-shots/`:

- 25/25 checks pass, 0 console/page errors: title → cold open → arena,
  movement, dash, 3-hit chain, charged cleave, dash-attack, flip, bloom,
  parry, arena clear → draft → pick → boss, boss phase transition,
  boss kill → draft → next region, death → retry with skills kept, reload →
  Continue, exactly 2 dialogue trees, content scope (3 regions / 3 bosses /
  12 skills), final boss → ending → clean title.
- `qa-shots/kagami4-*.png`: title, cold-open, arena-shrine, draft,
  boss-bell-widow, arena-bamboo, boss-ink-crane, arena-sanctum,
  boss-mirror-thief, ending.

## Module map

| file | role |
|---|---|
| `apps/kagami/index.html`, `styles.css` | shell, integer-scaled 640×360 canvas |
| `apps/kagami/js/core.js` | palette, math, input buffer, fixed-step loop, 5×7 font, WebAudio synth SFX + koto/taiko sequencer, save/settings |
| `apps/kagami/js/art.js` | `Pen` scanline rasteriser + three arena paintings, boss variants and title key art |
| `apps/kagami/js/sprites.js` | Hina frames, yokai, bosses, skill icons + tinted copies |
| `apps/kagami/js/content.js` | regions, waves, enemy data, boss data, 12 skills, two dialogues, ending text |
| `apps/kagami/js/game.js` | flow, combat, enemy/boss AI, skills, draft, progression, save |
| `apps/kagami/js/render.js` | backdrops, actors, VFX, HUD, dialogue, draft cards, menus, title, ending |
| `apps/kagami/js/main.js` | boot, scale-to-fit, hooks (`__game`, `__step`, `__snap`) |
| `apps/kagami/dev/art.html` | art lab: title/shrine/bamboo/sanctum/boss mock, cast sheet, icons |
| `scripts/kagami-qa.mjs` | headless QA + screenshots |

## Deliberate cuts

No iso renderer, no hub, no NPCs/quests/charms/talisman boxes, no
roguelite resets, no run currency, no procedural tile lattice, no dither
noise, no three-way stat systems, no untelegraphed attacks, no 20-room
corridors, no mobile touch controls yet.
