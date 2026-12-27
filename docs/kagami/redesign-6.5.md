# KAGAMI 6.5 — Ascent

*Judge-driven hardening + balance + presentation pass on 6.4 (judge scores:
combat 7.0, visuals 6.8, navigation/UX 6.5, audio 5.0). Fixes every P0/P1
correctness bug the judges found, tightens combat balance, adds real gate
previews and two Mirror rows, and applies a further visual/UI collision pass.*

## 1. P0 correctness fixes (from combat judge)

- **Projectile cull restored for the full-screen floor**: projectiles were
  still deleted at `y < 130`, so top-band ranged enemies fired blank volleys
  and casts near the top vanished. Culling now uses `FLOOR` bounds
  (`x0-60..x1+60`, `y0-70..y1+40`). QA: top-band cast survives 8 ticks and
  hits a top-band target.
- **Gate hitbox == drawn ellipse**: dwell uses the exact drawn ellipse
  (`rx = 44`, `ry = 0.636 × r`) and `GATE_DWELL = 0.2 s`; render and logic
  share the ratio. QA checks standing just outside the drawn ring starts no
  dwell.
- **Press-frame dash & tick order**: `updateTelegraphs` now runs after
  `updatePlayer`; dash i-frames start at `stateT = 0` (also zones use
  `0..0.14`), and `separatePlayer` no longer shoves the keeper while dashing
  or flipping. QA: dash pressed on the same tick as an overlapping projectile
  starts grants the dodge.
- **HUD/map collisions**: route strip widened (nodes `x0=14, step=18`,
  `M MAP` at 124), map panel re-laid (`560×286`, nodes raised, divider 214,
  info 222, controls 238/252/266), petal plate capped 164 px with 12 px
  spacing for 12 petals, boss plate starts 176 (8 px gap), all HUD hidden
  while any overlay is open (`map`, `pause`, `dead`, `draft`).
- **Final-boss save edge**: clearing stage 6 persists `clearedStage = 5`
  before the 1.2 s ending beat; reload resumes the ending scene, pause→
  Restart goes to ending (never replays the kill). Thief pre-fight dialogue
  saves `seen` immediately so it never repeats.
- **Draft with <3 cards** wraps modulo `choices.length`; boss draft subtitle
  no longer hard-codes Shrine.

## 2. Combat balance & feel

- **Cleave is a real directional heavy, not a hoop**: `arc 2.35 rad (~135°)`,
  range 102, dmg 46, active `[0.13, 0.23]`, dmg 46 (hold at 0.11 s); VFX is
  the matching tapered brush wedge. Light3 buffed to 30; dash-attack 28.
- **Parry**: window `[0.02, 0.14]s` (total 0.28 s, cooldown 0.44 s), Mirror
  Eye adds +0.02 s per rank (rank 2 → 0.18 s, mirrored in render); riposte
  multiplier 1.75 → 1.6; boss stun 0.7 s, mob stagger 0.95 s.
- **Form Flip**: cooldown 0.7 → 1.0 s, AoE 10 → 6 dmg, mark duration
  1.6 → 1.1 s. Ink form pierces 2 on Cast, Sakura pierces 1.
- **Bloom helper**: all bloom sources go through `gainBloom()` — Sakura
  +15% applies to hits, boss hits, kills, parries, dodges and skills; while
  Moonrise is active bloom gain is ×0.3 (no near-permanent Moonrise chain).
- **Sakura speed** applies to dash-exit momentum as well as run speed.
- **Melee/body separation**: light lunges trimmed (70/75/110, heavy 70,
  cleave 50, dash-attack 120) and light knockback raised (140/180), so attacks
  no longer stack the hero inside the target; dash ignores body push.
- **Elite Chochin** fires a real 4-lane fan (spread 0.5).
- **Kasa shield** uses the stored facing vector (`fx/fy`, locked during
  windup) so flanking from above/below is no longer "frontal".
- **Implemented-behaviour fixes**: Mirror Image hits twice (2×15×mul);
  Foxfire pool lasts 3 s and description matches; Glass Bell plays one bell
  cue; dead `R` bloom binding removed from keymap/buffer; `CHAMBER CLEAR`
  duplicate floating text removed (now a backed HUD plate).
- **Feedback**: gate rewards now show a toast for 2.4 s on the next chamber
  (`REST +2 PETALS · +8 MOON`, `SPIRIT · SKILL LV N · +8 MOON`, etc.).

## 3. Navigation & meta depth

- **Two real Boon doors after bosses**: every boss clear offers two BOON
  gates — left pre-rolls an active-biased draft, right pre-rolls a
  passive-biased draft; arena clears offer BOON (active-biased) vs the
  region reward (REST/MOON/SPIRIT). Each Boon gate label previews the first
  card of its pre-rolled draft (e.g. `BOON · MIRROR IMAGE` vs `BOON · WIND
  STEP`), so the choice is informed. Pending gates persist both pools and
  reload cleanly.
- **Mirror of Night expanded to 5 tracks**: Petal Vitality, Mirror Eye,
  Opening Hand, **Cast Focus** (-15% basic cast cooldown per rank, 2 ranks
  60/100 Moon), **Second Wind** (once per run revive with 4 petals, 120
  Moon; tracked as `usedRevive`, reset on new run/death/ending). Driven by
  `MIRROR_UPGRADES`; overlay redesigned as a 5-row panel; `defaultMeta` and
  normalization extended.
- **Onboarding made real**: `tutorialT` now draws a small bottom-centre
  prompt plate in stage 1 cycling `WASD MOVE · J ATTACK · K HEAVY / HOLD
  CLEAVE` → `Q CAST · SPACE DASH · L PARRY` → `F FORM SWAP · M MAP · WALK
  INTO GATES`. Pause screen shows the full control legend.

## 4. Visual / declutter pass (from visual judge)

- **Crisp actor pixels**: scaled sprite cache now hard-thresholds alpha
  (`<120 → 0`) and posterizes RGB to 5-bit steps, removing 1 px fringes and
  blurry resampling against the plate pixel grid; Mirror Thief's purple
  palette is preserved.
- **Grounding**: `drawShadow` is a three-band crisp shadow (outer pool, mid
  body, dense contact occlusion). Mirror Thief boss is now 1.02 scale
  (~1.6× hero height) with a floor light pool, orbiting mirror shards and a
  stronger shadow; Bell Widow 0.90, Ink Crane 0.86.
- **Gates grounded**: ink-outlined torii, lit inner rim, floor shadow, glow
  pool + white floor light, label plates with 2 px ink frame, matching
  ellipse ring. `CHAMBER CLEAR` sits on an ink plate clear of hero/gates.
- **HUD accent cleanup**: Q/F kit borders use steel/amber/petal1/ fox1
  instead of neon pink; style chip now shows rank letter + word
  (`D DRAW`, `B BRUTAL`) + bar; route strip no longer overlaps `M MAP`;
  petal plate no longer overlaps icons at 12 HP.
- **Map overlay**: full screen-dim with HUD hidden, re-laid panel, no
  collisions between labels/info/legend, controls legend fully inside panel.
- **Cold open**: compact 468×84 dialogue panel, name tag inside panel,
  portrait 56×56, text/controls spaced; Kiku portrait pixelised.

## 5. Verification — QA 86/86, 0 console errors

New 6.5 contracts:
- top-band projectile survives and hits (no y<130 cull);
- elite Chochin fans 4 lanes; gate dwell only inside drawn ellipse;
  press-frame dash grants i-frames;
- final-boss clear persists `clearedStage`; reload resumes ending
  (verified across a page reload);
- Mirror has 5 rows; Cast Focus rank 2 → 0.7 s Q cooldown; Second Wind
  revives once at 4 petals then next lethal kills;
- boss clear opens two Boon preview gates with distinct card previews;
- cleave VFX arc is a 135° directional sweep;
- updated: riposte 1.6×, Mirror Eye 0.18 s at rank 2, cleave hold sheet
  timing, bloom auto-trigger without R, action screenshots clear stale text.
- All 6.3/6.4 contracts still pass (81 prior checks + new).

## 6. Remaining gaps (for next pass)

- Visual: no dedicated Mirror Thief bespoke full-body animation (still hero
  lineage), attack follow-through still affine-settle frames, gates/map can
  use more bespoke ink art.
- Content: 6-room linear route, 5 mook archetypes, no hub scene/weapons/
  patron boons/trial rooms; Mirror 5 rows; audio is still synth loops.
