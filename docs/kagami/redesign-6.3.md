# KAGAMI 6.3 — Hunt

*The run + readability + authored-motion pass, driven by three judge agents
(combat, visual, animation) and the "characters too big / make more use of
the screen / cooler skills" note. 6.3 makes the top-down court crisp at a
true 1:1 pixel grid, shrinks the cast into a Hades-like size ladder, adds a
real run (HP carry, death banks Moon shards, Mirror of Night meta shop),
retunes enemy HP/region scaling, tightens dodge economy, makes telegraphs
honest, and gives light3 / heavy / cleave / dash-attack their own authored
generated drawings instead of sharing the slash cutout.*

## 1. Crisp 1:1 stage + smaller cast + more space

- **Removed the 1.12 fractional zoom and fractional depth scaling.** World
  now draws 1:1 physical pixels (camera pan and impact-kick are whole pixels)
  over **736×414 plates** with 48/27 px bleed for the pixel pan. No nearest
  resampling of the 640×360 grid.
- **Scale ladder** (`ACTOR_SCALE` / `BOSS_SCALE` in `render.js`):
  hero 0.62 (~64 px tall; was ~106 px at 1:1, ~118 px with the old zoom),
  Sumi 1.12, Chochin 0.82, Kasa 0.72, Koi 0.95, Oni 0.66,
  Bell Widow 0.84, Ink Crane 0.80, Mirror Thief 0.76. Every scaled sprite is
  down-baked once with a high-quality area resample into a cache and then
  drawn 1:1 (no nearest-neighbour row dropout while animating).
- **Bigger floor**: `FLOOR = { x0: 52, x1: 588, y0: 168, y1: 336 }`
  (536×168 vs 6.2's 492×152, +20% area); wave spawns remapped across it.
  Collision radii follow the smaller art (hero 12; yokai 11–15 except oni 20;
  bosses 18–23).
- **Plates regraded at 736×414** from the 1248×832 sources: 3×3 median +
  0.32 blur, saturation .96, contrast .97, exposure 1.02, light radial edge
  wash (3→12%), 56 colours. Means 39–60, detail 3.9–7.4 — brighter and more
  stage-coloured than 6.1's murk while quieter than 6.0 (QA band: mean 36–70,
  std 12–46, hf 2.5–8.2 on 736×414).
- **Crisp presentation**: scanline `fillEllipseCrisp` two-band shadows (no AA
  ellipse, no runtime radial-gradient vignette), outlined floating combat
  text (`outline: PAL.ink0`), soft bg veil removed.

## 2. HUD, draft and Mirror UI

- **HUD lacquer plates** (`inkPlate`): top-left petals + bloom + chamber/wave
  line sit on one plate; top-right style cluster on one plate; skills on a
  strip plate; boss bar framed in a 288×42 plate with 25% tick marks, gold
  outlined name and phase pips. Boss transition label is per-boss
  (`THE BELL RINGS DEEPER` / `INK STORM` / `THE MIRROR CRACKS`).
- **Draft cards**: emblem medallion (2× nearest icon), outlined names,
  stronger selected frame, warmer ink wash and visible arena.
- **Title**: unselected rows brighter (`steel3`), outlined KAGAMI logo,
  `MIRROR` menu item with Moon balance.
- **Mirror of Night overlay** (`drawMirror`, `MIRROR_UPGRADES`): three meta
  upgrades bought with Moon Shards — **Petal Vitality** +1 max petal per
  rank (4 ranks: 40/80/120/160), **Mirror Eye** +0.02 s parry window per
  rank (2 ranks: 50/90), **Opening Hand** start each run with a random
  active skill (90).

## 3. A real run (Hades-style stakes)

- **HP carries between chambers**: `progress.hp` persists through the draft
  into `startStage`; arena clear heals +1, boss clear heals +2 (both saved).
- **Death ends the run**: `killPlayer` banks
  `12 + 4 × stageIndex` Moon Shards (max 32 at stage 6) into
  `progress.meta.moon`, resets stage/skills/lv/hp, saves a fresh run, and the
  dead overlay reads `MOON SHARDS +N / ENTER NEW RUN` with the Moon total and
  an ESC hint. `retryRun()` resets the run clock and restarts stage 0.
- **Ending**: awards **+80 Moon Shards** (strictly more than any death bank),
  increments `clears`, keeps meta in the save, resets the run so the next run
  benefits.
- **New Game preserves meta**; only the run build resets. Existing v4 saves
  normalize with default meta `{moon,vit,parry,hand}` and `hp:null`.
- **Opening Hand**: if purchased, a fresh stage-1 run starts with one
  active skill chosen from the seeded run RNG at level 1.
- **Draft persistence**: when a draft opens, its exact 3 choices are saved as
  `progress.pendingDraft = { stage, choices }`. Reloading during a draft
  offers Continue and resumes the same draft scene (same cards, same HP),
  so a chamber cannot be replayed for extra heals or re-rolled; picking a
  card clears `pendingDraft` and advances atomically.

## 4. Combat balance & honesty

- **Multi-hit mobs + region scaling**: enemy HP is now
  `round(base × region.hpMul)` (`1 / 1.12 / 1.25`) — finally using the dead
  `hpMul` data. Base HP/poise: Sumi 20/2, Chochin 18/1, Koi 26/2, Kasa 46/3,
  Oni 130/5. Light1 (12) no longer one-shots; a light chain kills fodder;
  Oni needs two heavies or cleave+heavy to stagger.
- **Single-charge committed dash**: base `dashMax = 1` (`wind-step` +1),
  recharge .34 → .46 s, i-frames .01–.14 s (zones .01–.13), dash still cancels
  attacks from t≥.02. **Flip no longer grants i-frames or dodge rewards** —
  it stays a form-swap AoE (0.18 s, 0.75 s cd). Dodge is the dash's job.
- **Honest telegraphs**:
  - Enemy / Crane / Thief projectiles: telegraph lanes are built from the
    same `(vx, vy)` velocity vector as the projectile (no more `sin×0.7`
    lane mismatch) and widths match collision
    `2 × (proj.r + 14)` (Ember 44, Ink/Feather 42/42, Wave 52).
  - Arc hits slack reduced +0.22 → +0.06 rad; Kasa charge lane widened to
    64 px to match its body radius; ranged token cap 1 → 2.
  - Mirror Thief stance window 0.85 → 0.62 s (matches its 0.62 s tell) and
    the mirror counter now goes through `damagePlayer` (shields, i-frames,
    killPlayer all respected) instead of raw `p.hp -= 1`.
- **Boss fixes**: boss AI holds `busy` while `stageIntro > 0.6`; phase
  transition clears telegraphs / rings / projectiles; BELL ECHO now targets
  the keeper's current position at echo time; boss second phase switches to
  a new faster `boss_p2` music track.
- **Audio tells**: distinct enemy warning cues (`tell_melee`, `tell_proj`,
  `tell_slam`, `tell_charge`), boss move tells for every move
  (`bosstell_*` via `BOSS_TELL_SFX`), and a low-health `heartbeat` cue.
- **Draft fallback fix**: never re-offers level-3 skills when the pool runs
  thin.

## 5. Authored hero attack art (animation judge item 1)

Four new Bing Image Creator (MAI-Image-2.6-Flash) green-screen poses were
generated with the 4.4 Hina prompt template + pose clauses, keyed/despilled/
outlined/quantised with the existing `hero_process.py` pipeline (same 224×144
canvas, foot anchor 104/138, ~104 px figure):

| Asset | Pose | Wired into |
|---|---|---|
| `hero-sweep.png` | low wide horizontal sweep with crescent | `light3` contact/active frames + smear |
| `hero-slam.png` | two-handed overhead ground slam, dust burst | `heavy` contact/active frames + smear |
| `hero-cleave.png` | full-turn spinning cleave with painted swirl | `cleave` contact/follow frames + smear |
| `hero-lunge.png` | deep forward lunge thrust with trail | `dash-attack` contact/follow frames + smear |

`buildGeneratedHeroSet` now loads `sweep`/`lunge` and uses them (previously
`cleave`/`slam` fell back to `slash`, so five attacks shared one drawing).
**Afterimages for active swings now resolve the actual attack frame**
(`akey` + `form` → `HINA_ATTACK_ANIM` frame) instead of the static
`hina_*_attack` alias. `cleave` VFX is a 0.84-turn crescent with a deliberate
gap drawn **under** actors plus a subtle ground shock ring (no more two
perfect circles over the hero); attack arcs draw under actors, hit stars and
line slashes over.

## 6. Judge-agent hardening (6.3 final)

After the first 6.3 QA pass, three judge agents reviewed the build (combat
6.5, enemy design 5.5, run loop 4.5, readability 6.5, audio 5.5; visuals
6.4 overall). Their exploitable/bug findings were fixed before shipping:

- **Run integrity**: pause → RESTART FIGHT now carries the keeper's actual
  current HP (no free heal from stale stage-entry HP); arena drafts persist
  via `pendingDraft` (no reload heal/reroll, no lost Continue); `hasActiveRun`
  also recognizes an active stage-0 run via `hp`/`pendingDraft`; `retryRun`
  resets `game.time`.
- **Economy**: clear pays 80 Moon; death bank is `12 + 4 × stage` (max 32),
  so finishing the run always beats dying deep.
- **Mirror Eye is visible and real**: the parry crescent/frames use
  `0.17 + 0.02 × rank`, matching `damagePlayer`.
- **Balance**: Oni 130 → 118 HP; Sanctum W2 split so one Oni is in each wave
  (no double-slam spike); ranged foes take turns again (`Boolean(melee)` token
  fix, 1 ranged windup at a time); hold-cleave keeps its full-circle hitbox
  and the VFX now matches it (full `TAU` ring, no drawn gap inside the hit).
- **Honest projectile lanes**: enemy/boss telegraphs now start at the exact
  spawn point of the projectile (`sx, sy`) and projectiles are drawn at their
  collision `y` (removed the -8 px visual offset); RETURN STROKE flies at a
  consistent 230 px/s speed with its velocity-matched lane; phase transition
  clears zones and rings too.
- **HUD/UI**: wave readout off-by-one fixed (`W1/2` on first wave); compact
  labels + dynamic petal spacing keep the top-left plate clear of the boss
  plate at 12 max petals; dynamic `;` glyph added and Wind Step copy uses a
  comma; draft/title/dead polish (cursor chevron, non-overlapping title panel,
  dead summary card with Moon total + ESC hint); boss phase transition
  names; empty petals visible.
- **Audio**: enemy/boss tells raised to audible mix levels (~0.09–0.18),
  heartbeat moved to 118→88 Hz with a low layer, separate `playerdie` cue,
  chamber-clear heal chime always plays.
- **Contact readability**: hero afterimages only spawn when the lunge moved
  the keeper (≥3 px and lunge ≥60) and use lower alpha; enemy hit-flash cap
  lowered to 0.36 (bosses 0.42); damage/STAGGER text raised apart.
- **Plates**: second de-speckle pass pulls isolated bright glints toward the
  blurred plate before quantising (keeps stage colour, cuts VFX camouflage);
  ambient count reduced to 10/8/10.
- **Crisp actors**: scaled sprite cache (see §1) removes nearest-neighbour
  animation crawl.

## Verification — QA 71/71, 0 console errors

New/updated contracts:

1. title menu `new,mirror,settings`.
2. every arena plate is 736×414 inside the readability band (mean 36–70,
   std 12–46, hf 2.5–8.2).
3. mobs are multi-hit (Sumi 20 → 12 leaves 8, +14 kills with no slow-mo),
   bamboo scales Sumi to 22, dash max 1 (+1 with Wind Step).
4. new authored hero cutouts load at 224×144.
5. HP carries + arena clear heal (5 → 6) into Bell Widow; boss clear +2.
6. reload during a draft resumes the same draft; reload mid-run offers
   Continue with carried HP/build.
7. death banks `12 + 4×stage` Moon, resets stage/skills/lv/save, and new run
   starts at stage 1 with full petals.
8. ending keeps meta in save; Mirror purchase (Petal Vitality 40) deducts
   Moon, persists to save, and the next run starts with maxHp 9 / hp 9.
9. Crane feather lanes match projectile velocity (<0.03 rad error) and use
   width 42; P2 sweep has 3 width-52 lanes + tracked RETURN STROKE.
10. Opening Hand grants one active; Mirror Eye parries at parryT 0.20 at
    rank 2 and not at rank 0; every skill/mirror/dialogue glyph exists in the
    font; ranged foes take turns; projectile telegraph origin matches spawn
    (<1.5 px cross-track); pause Restart Fight keeps current HP; clear Moon
    (80) beats max death bank (32).
11. all 5.0–6.2 contracts still pass (boss tells, style, VFX sheets, hold
    sheets, smears, impact tiers, fluid inputs).

`?noart` fallback smoke tested; saves remain `kagami_v4_save` (normalized).

Artifacts (untracked in `qa-shots/`):
- `kagami-6.3-before-after-arenas.png` — 6.2 vs 6.3, six rooms same setup.
- `kagami-6.3-features.png` — title/mirror/dead/draft/new hero cutouts/action.
- `kagami-6.3-hunt-reel.webm` — 9.8 s, 60 fps, 1280×720 VP9, frame-verified
  in Chromium.

## Files changed

- `apps/kagami/assets/bg-*.png` (six 736×414 56-colour plates),
  `hero-{sweep,slam,cleave,lunge}.png` (new)
- `apps/kagami/js/{game,render,content,core,hina,art,main}.js`
- `scripts/kagami-qa.mjs` (63 checks)
- `docs/kagami/redesign-6.3.md`, `architecture.md`,
  `combat-animation-standard.md`, `CHANGELOG.md`, backlog KG-070


## 6.3.1 — Judge follow-up fixes

A second judge pass on final 6.3 scored combat **7.0/10** and visuals
**8.0/10 overall** (crispness 9.0, plates 8.5, menus 8.5). The combat judge
found four correctness issues that were fixed and covered by QA:

1. **Ranged enemies froze after one shot.** `Chochin`/`Koi` attacks lacked
   `strike`, so `e.t >= undefined` never transitioned out of `strike`; the
   token then blocked every other ranged foe. Added `strike: 0.12` (+
   defensive fallback in `updateEnemy`), so they recover, cooldown and fire
   repeated volleys.
2. **Refresh still restored stage-entry HP.** `damagePlayer` and Mirror Heart
   now write `progress.hp` and save immediately. Test: damage 4→3, reload,
   Continue → 3 HP.
3. **Post-clear heal replay exploit.** `settleClear()` now runs at clear:
   clears telegraphs/projectiles/zones, heals once per stage via
   `progress.healedStage`, builds and persists `pendingDraft` immediately,
   then saves; `retryStage` routes an existing `pendingDraft` straight to
   `enterDraft` instead of replaying; `openDraft` was split into
   `buildDraftChoices` + `enterDraft`; dead-player guards on draft/ending.
   Boss transition/death additionally clear `zones`, `ringsV` and `timers`;
   Crane dive's delayed inkpool checks `bossCanFollow`.
4. **RETURN STROKE lied after lock.** The return wave now uses `rt.ax/ay` at
   fire time and a collinear spawn offset (`+18 px` along the lane); sweep
   and feather spawns are collinear too. QA moves the keeper after lock and
   asserts angle error <0.03 rad and cross-track <1.5 px.

Also: parry renders a full 360° guard ring plus facing crescent; riposte
chains heavy and skills; removed the duplicate `b.cycle++` in Mirror Thief
stance; HUD counts rising foes; ending shows `MOON SHARDS +80 · MOON HELD`;
footer `v6.3.1`. QA is now **72/72**.

### Visual judge's 6.4 backlog (not in 6.3.1)

- Directional tapered cleave arc (not a uniform circle) + suppress the inner
  ring during cleave.
- Declutter hit-moment text/star (radial offsets, status above HP bar).
- Re-grade koi luminance (~-15%), Oni contrast, ground puddle/shard contrast
  under actors, subtle stage ambient multiply on sprites.
- True second-drawing follow-through frames for signature attacks + 4-draw
  run cycle; enemy idle breaths.
