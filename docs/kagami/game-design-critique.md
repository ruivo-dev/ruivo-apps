# KAGAMI 9.0 "Blood Moon" — Game Design Critique

**Reviewed:** branch `kagami/9.0` at `692e42d` (round 13d), served locally from `apps/kagami` on port 8955.  
**Bar:** Hades I / Hades II. A 9–10 is a game a Hades player would recommend without qualification; a 5 is a promising vertical slice with real craft but not yet a roguelite they would keep playing.  
**Method:** read the five briefed design docs, then verified claims against Blood and JS sources and played the live build headlessly in Chromium (1280×720 and 390×844). I drove a deterministic in-page bot (legal inputs only unless stated), sampled boss fights frame-by-frame, took canvas screenshots, inspected the checked-in QA shots and sampled `qa-shots/kagami-9.0-demo.mp4`. Review captures and probe logs are under `/tmp/opencode/critique/` (not committed). Audio was judged structurally (assets, loop lengths, generator, mix code), not by ear.

---

## 1. Verdict

**Overall: 4.8 / 10.**

This is a real action game with unusually serious combat plumbing and a handsome menu layer, wrapped around a six-room vertical slice. Rounds 8–11 did the hard engineering: real hitstop, input buffering, dash-cancels, parry-riposte, poise/flinch, honest telegraphs and per-kind tell sounds all exist and work. Round 12's larger room then broke the experience layer that was never rebuilt around it: **the choice gates are off-screen, the bosses fight from off-screen, the enemies spawn half off-screen, and the arenas are a flat box that the starting kit clears without using most of its verbs.** The content and build systems on top are still thin enough that the Hades comparison is not close.

The score is low relative to the project's own judge reports (7.4–8.0) because those passes mostly tested state machines and took posed screenshots. Once the game is actually driven as a player would drive it, the failures are structural and immediately visible.

| Category | Score | One-line reason |
|---|---:|---|
| Combat feel & depth | **6.0** | Genuinely responsive verbs and feedback; depth collapses to light + cast + dash because enemies and numbers do not demand more. |
| Animation & readability | **5.5** | 8/12-frame strips and impactful hit FX help; identity is split, weapon animations do not exist, and boss/player framing breaks readability. |
| Enemy & boss design | **5.0** | Seven yokai collapse to four behaviours; bosses have personality and two phases but fixed scripts, no adds/hazards, and attack from off-screen. |
| Encounter/room design | **3.5** | One empty 1120×500 box per region, fixed 5/6/6 waves, off-screen ring spawns, invisible/inaccessible gates. |
| Progression & build variety | **4.0** | Five drafts per run, mostly cooldown buttons and stat sticks; fake rarity; Ω/Magick has zero boon support; 3 weapons are one moveset with number swaps. |
| Presentation / UI / audio | **6.0** | Draft, shop, event, map, ending and boss-intro cards look good; HUD overlaps, pause panel overflows, floors are 2.28× upscaled plates, and the mix of art sources reads as a collage. |
| Replayability | **3.0** | Six fixed chambers, ~8–15 minute run, five drafts, nine total meta purchases, no aspects/variants/difficulty ladder, almost no narrative. |
| Accessibility / onboarding | **4.0** | Good reduced-motion/SR/volume basics; 11 confirmations before control, a static six-page dojo, hidden hub/weapon select, no remap/gamepad/touch. |

---

## 2. What genuinely works

- **The combat plumbing is not vapourware.** Frame data is real (`util.blood:216-252`), dash is a universal cancel, hitstop freezes the simulation, presses during freeze are buffered, and parry is functional: in a controlled Bell Widow test I parried gold swings 2/2 and received `riposteT = 0.85 s`. The problem is what the content does with this machinery, not whether it exists.
- **Telegraph grammar is honest and legible.** Gold/teal/red tells match their hitboxes, lock direction, and sync their fill to real wind-up time (including flinch slowdown). The round-11 fixes are real; the bugs I found are camera/framing and world-vs-screen-space, not fake telegraph sizes.
- **Enemy wind-up staging reads.** 12-frame custom attack strips, two-stage coil, white gleam, strike snap, recovery slump, per-kind tell/strike SFX. When the camera is on the action, the player can see what is about to happen.
- **The menu layer is the strongest part of the game.** Title, boon draft, shop, route map, event, Mirror, settings and the ending ledger are clean, consistent in type/palette, and have a point of view. The boss intro card ("THE INK TENGU — A STROKE THAT NEVER LANDED") lands.
- **Bosses have distinct first impressions.** The Widow's bell/ring grammar, the Tengu's sweeping ink and feather rain, and the Thief's counter stance and nine-tailed phase 2 are recognisable identities. The Thief's counter stance is the single best original combat idea in the build.
- **Player-respecting QOL.** Save at stage entry with Continue, instant chamber retry on the death card, Restart Fight, a full BUILD sheet, reduced motion, shake toggle, volume, focus ring and a polite screen-reader status region.
- **Engineering scaffolding is an asset.** 35 Blood tests, 79 QA checks, a deterministic `?step` harness, snapshot ABI and asset credits. It is already most of the way to the test harness this critique is asking for; it just needs to assert screen-space experience, not only internal state.

---

## 3. Top problems, ranked by player impact

### P1 — The choice screen hides the choices, and the first gate is a trap

**What happens:** `enter_gates` resets the player to about `(320, 376)` and camera to `x≈320`, while gate centres are at `x = -80, 320, 720` for normal gates and `x = -40, 680` for boss gates (`progress.blood:604-651`). The viewport is 640 world px wide. The camera follows only the player (`render.js:608-620`).

Measured live at 1280×720:

- **After the first arena (stage 0):** gate centres project to screen x **-88, 312, 712**. Only the middle ring is visible. The three gates are BOON (left), **REST** (middle), SPIRIT (right) (`progress.blood:626-631`). The visible ring's label plate is placed at `g.y - 112 = 208`, which projects to screen y≈12 and is covered by the "ROOM CLEAR · CHOOSE" HUD at y 6–30. The player sees a plus sign and "+3 PETALS · +8 MOON", not the word REST and not the other two gates. Walking up into the only visible ring picks Rest, heals 3, and **skips the first boon draft entirely**.
- **After a boss (stage 1/3):** gates are at x -40 and 680, projecting to screen x **-48 and 672**. Live capture after the Ink Tengu: the screen shows the player, "ROOM CLEAR · CHOOSE", and no label or glyph at all — only a ~12 px sliver of the right ring at the frame edge, with the left ring entirely outside. Nothing tells the player which way to walk.
- **First run context:** a fresh profile otherwise begins with zero arts (`begin_run_setup` grants one only when the Opening Hand flag is set). Skipping Boon after arena 1 therefore sends a first-time player into the first boss with no boon, no art and no visible explanation.

**The checked-in `qa-shots/kagami-9.0-gates.png` already shows only one ring in frame.** QA misses the bug because it teleports directly to gate coordinates (`coreDebug(11, gate.x, gate.y)`) and checks snapshot fields, never whether a human can see or find the choice.

**Player impact:** this is the roguelite's central reward/identity moment, and the UI hides two of three options at the first choice and all options after every boss. It also silently deletes the first draft for a player who does the obvious thing.

---

### P2 — Bosses attack from off-screen, and the top-edge clamp puts the sprite tens of pixels away from its hitbox

**No boss framing or leash.** The camera target is `player + look-ahead`, clamped to the arena (`render.js:608-620`). Bosses can charge or drift to any point in the 1120×500 floor. In live boss sessions (60 Hz, sampled every tick):

| Boss | Sampled frames | Boss centre fully off-screen | Boss outside central x 30–610 / y 80–300 |
|---|---:|---:|---:|
| Bell Widow (no-cheat run, ended in death at 35 s) | 2,391 | **649 (27.1%)** | **1,168 (48.8%)** |
| Ink Tengu (god-mode run, 120 s) | 7,200 | 1,268 (17.6%) | 2,002 (27.8%) |
| Mirror Thief (god-mode run, 120 s) | 7,200 | 196 (2.7%) | 1,407 (19.5%) |
| **Aggregate** | **16,791** | **2,113 (12.6%)** | **4,577 (27.3%)** |

Worse than the averages are the holds. In the Widow run, at t=5.63 s the boss was at world y=96, projecting to **screen y=-39**, and fired a five-ember barrage at the player from above the frame. From t≈12.77 to 16.9 s she sat around world `(736, 547)`, projecting to screen y≈369–389 (below the frame; floor bottom is 570) and kept throwing rings and projectiles while off-screen. The Tengu had similar stretches at world y≈96–103 for seconds. A boss does not need to be on top of the player; it does need to be visible when it acts. The player cannot read a wind-up, parry timing or projectile origin for a source outside the frame.

**`safeTop` is evaluated in world space, not screen space.** `bossPose` passes `safeTop: 56` (`render.js:899`) and `drawActor` does `if (y < minY) clampY = minY - y` (`sheetrig.js:458-462`). But `drawActor` is called with world coordinates under the camera transform (`render.js:641-645`). So the "don't slide under the HP bar" clamp actually triggers whenever a boss's **world** y is below `56 + spriteHeight × scale`:

- Bell Widow: world y < **150** → up to +57 px downward shift at y=93.
- Ink Tengu: world y < **165** → up to +69 px shift at y=96.
- Mirror Thief (human/fox): world y < **163 / 168**.

The hitbox and collision stay at the true world position. In our logs both Widow and Tengu spent multiple seconds in the y=93–103 band: the sprite is drawn up to ~60 px below the point that actually hits and gets hit. That produces "I hit the air, nothing happened" and "I got hit by the boss's feet" moments near the top lane. The clamp does not even protect against HUD overlap correctly, because it ignores the camera.

**Player impact:** the primary threat can be invisible while attacking, and when it is visible near the top lane its visual and gameplay positions disagree by up to a boss-width. Boss fights are the peak of a roguelite run; this is the most damaging feel bug in the build.

---

### P3 — Arenas are a flat formality that the starting kit clears without most of its verbs

I wrote a small deterministic in-page driver using **legal inputs only** and the simplest useful policy: walk toward the nearest enemy, press light when in range, press cast when off cooldown, dash away/tangent when a telegraph overlaps the player. It never used heavy, hold-cleave/Ω, any skill/art, parry, or form flip. It had no boons.

| Stage (fresh run, no arts, 8 HP) | Time to clear | Kills | Hits taken | End HP |
|---|---:|---:|---:|---:|
| Stage 0 — Vermilion Shrine | **19.4 s** | 17 | **1** | 7/8 |
| Stage 2 — Bamboo Sea of Clouds | **20.1 s** | 17 | 3 | 5/8 |
| Stage 4 — Moonmirror Sanctum | **28.9 s** | 17 | 6 | 2/8 |

The first two waves of the shrine died in 4.3 s and 4.9 s. An idle player does die in 13.6 s in wave 0, so the enemies are not harmless in the abstract — the threat simply collapses as soon as the player moves and uses the default dash/cast. That is the wrong difficulty curve for an action roguelite: the skill floor for survival is very low for two regions, and the build has almost no role in whether you clear.

Why it is this easy:

- **Dash is over-supplied.** Two charges base, **0.42 s** recharge each, 930 px/s decaying over 0.15 s with full i-frames for the whole dash (`util.blood:103-108`, `types.blood:735`, `player.blood:109-150, 569`, `damage.blood:590`). Burning both charges and then dashing on recharge gives up to 0.15/0.42 ≈ **36% i-frame uptime** before the 1.0 s invulnerability after any hit (`damage.blood:634`). The test bot used 24 dashes in 19.4 s and still had charges to spare.
- **Attack tokens mean most enemies wait.** Under six alive: at most one melee and one ranged wind-up; two melee only in "crowded" rooms at ≥6 alive (`enemies.blood:90-123`). With five or six enemies spawned far apart, two attack while the rest orbit/strafe.
- **Auto-aim removes hit-expression.** Melee locks to ±120° within 195 px; chain links re-aim 360° within 170 px (`util.blood` auto-aim call sites; `9.0-overhaul.md` §3.5). Hitting is nearly free; only dodging is asked.
- **No geometry.** The arena is a bare rectangle. No pillars, bells, braziers, pits, walls or hazards. There is nothing to body-block, route around, or use against enemies, and nothing that changes how dash/cast/melee relate to space.
- **Spawns start outside the readable field.** Ring spawns are 150–210 px from the player (`enemies.blood:54-97`), while the 640×360 view has a 180 px half-height and HUD takes ~60 px top and bottom. On frame one, enemies are regularly cropped at the top/bottom edges or under the HUD (visible in the shipped `qa-shots/kagami-9.0-arena-spawn.png`, and in live bamboo/sanctum captures where an elite oni is half-hidden under the wave banner and another enemy is cut at the bottom edge).

**Player impact:** a roguelite where a one-note bot clears two regions without taking a meaningful hit is not yet asking the player to engage with its systems. Hades rooms are 30–60 s because enemy mix, geometry and resource pressure make each wave a small problem.

---

### P4 — "Build variety" is mostly a three-button cooldown loadout and some invisible stat sticks

The content count (41 boons) sounds substantial until you trace what a run actually gives you:

- **At most five boon drafts per successful run**, one after each of stages 0–4 (gate tables `progress.blood:626-651`). Everything else is a single rest/moon/shop/event/spirit alternative, and those alternatives replace a draft. A typical run leaves with **two or three active arts and two or three passives/verbs**.
- **The boon pool is dominated by cooldown actives.** 15 active arts with 5–9 s cooldowns, 14 mostly-stat passives (reach +22%, damage +8%, move/dash modifiers, +1 HP, etc. — `content.js:56-70`), 3 duos, and 9 patron verb boons. The 9 verbs are the only direct attack/dash/cast rewrites, and each is a flat rank-1 proc (e.g. "light attacks loose a 7-damage petal blade", "heavy & cleave fire a 12-damage mirror wave"; `content.js:75-83`, `player.blood` branches). The rest of the passives tweak numbers, with a few parry/cleave triggers (`Mirror Heart`, `Thorn Petals`, `Parry Tempo`, `Cleave Mastery`, `Twin Fang`).
- **Ω Special / Magick has no build.** Magick regenerates 4/s, caps at 60, and Ω cleave costs 15 (`types.blood:124-125`, `player.blood:654/704`, `damage.blood:76`). No boon touches Magick, Ω cost, Ω damage, or Ω-adjacent behaviour; `cleave-mastery` only boosts cleave damage/reach like any stat. One third of the Hades II verb kit is outside the build system.
- **Rarity is a lie.** `rarity` exists only in `content.js` and `render.js` (`1390, 1403, 1417, 1648`); no Blood file reads it. The draft card labels Mirror Image **RARE** and Blade Flurry **COMMON**, yet the rank scaling is the same `+25%` per level for both (`9.0-overhaul.md` §3.4, `player.blood` skill multipliers). A player making a "rare vs common" decision is being given a false signal.
- **Duos are mostly dead content.** Each of the three duos requires owning two specific boons among 41 before a later draft can offer it. Drafts offer random owners; there is no god/patron choice, keepsake, or re-roll. With five drafts and three active slots, the expected path to a specific pair is very unlikely, and the duo itself is a single flat effect (heal 1 on Petal Storm, bonus blade on art cast, second Thunder Seal detonation).
- **The HUD hides the build.** Bottom-left shows Q + up to three art icons + form; passives and verbs have no persistent icons or counters. The only place to review them is the pause BUILD sheet, whose footer overflows the panel (P9).

**Player impact:** Hades is "my Attack is now a different god's toy and my dash leaves a blade trail"; this is "I have three cooldown buttons and +8% damage". Runs do not develop a recognisable identity, and picking between cards is mostly power level, not playstyle.

---

### P5 — The three weapons are one moveset with three stat profiles, and you cannot choose one before your first run

- Hina renders from the single `miko` sheet (`sheetrig.js:96`) for every weapon, and every attack kind maps to the same `miko_attack2` 8-frame sword strip (`sheetrig.js:57`, 278-290). `sheetrig.js` has no weapon branch at all; `playerPose` passes `weapon` (`render.js:785`) but nothing consumes it.
- Weapon differences are multipliers, timing and a couple of effects: tessen ×0.94 dmg / ×1.12 move / ×0.85 attack duration / light slows / L3 refunds a dash charge; odachi ×1.20 dmg / ×1.08 reach / ×0.88 move / ×1.15 duration / higher heavy poise; katana gets +0.02 s parry and 1.15× heavy poise (`util.blood:111-147, 239-252`). Sound effects are shared; slash arc tint changes (`vfx.js:2453-2461`).
- So the HUD can say **TESSEN FAN** while Hina performs the same sword thrust/sweep strip and the same range/arc silhouette. The fan's "slow" and the odachi's "cleave" are invisible on the character; the only visible difference is a slash palette swap.
- **The Arsenal is not reachable on a first run.** Title "NEW RUN — ENTER THE MIRROR HALL" bypasses the hub and runs `cold_open -> dojo -> beginRun` (`host.js:122-123, 171-184, 259-270`). The hub (Arsenal, Kiku, Moonfall, Descent) is only reached after an ending, or after death by pressing Esc on the death card. Returning to the title removes hub access again. Weapons are "unlocked from start" only in the sense that they exist behind a post-run door.

**Player impact:** the promise of three weapons collapses to one weapon with stat sliders; players who want a different feel must first finish or abandon a run, and even then the feel changes only in frame numbers and FX colour.

---

### P6 — Enemies and bosses have thin authored variety, and bosses are endurance tests in an empty box

- **Seven yokai, four behaviours.** Chochin fires one ember; Kitsune and Tengu both fire three-shot spreads (same telegraphed lanes, slightly different spread/speed/projectile radius); Sumi is a short cone; Nekomata is a lunge lane; Kasa is a charge lane plus frontal damage reduction; Oni is a circular slam. Elite variants are stat bumps (+60% HP, +2 poise, +2 radius, +6% speed, `enemies.blood:17-39`), with only Elite Oni adding a second slam. There are no enemy-applied statuses, auras, buffs or tethering, and no enemy-combo behaviour beyond sharing the same token budget.
- **Bosses execute fixed cyclic scripts.** `boss_seq_at` lists a fixed 5–6-move order per phase (`boss.blood:40-66`), with only last-move avoidance and the Thief's 4 s counter cooldown. Phase 2 adds the moves missing from phase 1 (one extra for the Tengu, two for the others), faster cooldowns/speed, and a 1.2 s invulnerable shockwave (`boss.blood`, `damage.blood:241-274`). There are **no adds, no hazards, no destructibles, no arena transformation, no mid-fight barks or decisions**. Every fight is the same flat box as the arena with a red/dark colour grade.
- **Base-kit boss DPS is a sponge.** The same legal-input bot (light/cast/dash, no boons/skills/heavy) in god mode spent 104 s of game time on the Ink Tengu and still had 1,365 / 5,600 HP left; on the Mirror Thief, 101 s and 2,828 / 7,200 HP left. The Bell Widow no-cheat run died at 35 s with the boss at 3,255 / 4,400 HP after 7 hits (several of them from off-screen attacks). With actual drafts and heavy/cleave the numbers improve, but the first boss is a long, thin fight before the build comes online.
- The two boss ideas that do carry identity are the Mirror Thief's counter stance (punishes greedy melee, gives a readable 1.1 s window) and the Tengu's feather-rain/ring mix. More of that, fewer generic mirrored lanes, is the direction.

**Player impact:** the roster stops surprising the player after one run, and boss fights become a test of patience and dodging an off-screen actor rather than learning a duel.

---

### P7 — Replayability, meta and narrative are a short, fixed loop

- **Six chambers total:** 3 arena stages + 3 boss stages. Wave lists per region are fixed (`util.blood:451-491`), bosses are fixed, gates have fixed type sets. There is no room pool, no branching path beyond the three gates, no elites-with-modifiers, no daily seed, no heat/Pact analogue. Moonfall is a single toggle: enemy HP ×1.25, speed ×1.05, Moon +25% (`util.blood:149-153`).
- **Expected run length is ~8–15 minutes.** A base-kit bot cleared all three arenas in 68 s combined; gates/drafts/reading add a few minutes; bosses are 1.5–3 minutes each at observed base-kit DPS. Hades expects 25–40 minutes and keeps changing rooms and bosses inside that.
- **Meta is nine purchases, then nothing.** Five Mirror rows, all linear: 4× max HP (40/80/120/160 Moon), 2× parry window (+0.02 s each), Opening Hand (random art, 90), 2× cast cooldown (−15% each), Second Wind revive (120) — **910 Moon total** (`content.js:91-97`). No weapons, aspects, boons, keepsakes, rooms, bosses, difficulties or cosmetics are unlocked. A handful of completed runs or deaths exhausts progression.
- **Narrative is 7 dialogue lines, five hub small-talk pairs and one ending ledger.** Cold open 4 lines, Thief 3 lines, five static Kiku hub exchanges, a fixed ending ledger. No boss speaks, no hub reactivity, no run-to-run story variation, no codex. Hades' central retention engine — "one more run to see what happens next" — is absent.

**Player impact:** once the player has seen the three bosses once, there is little reason to start another run; the roguelite loop has no long tail.

---

### P8 — First-run flow hides the hub and over-teaches the wrong things

- **11 confirmations from title to first controllable frame:** title confirm → 4 cold-open pages → 6 dojo pages (5 page turns plus final confirm). I counted this in live `?step` play. The dojo is six static text cards (`TUTORIAL_TIPS`, `content.js:180-187`; `host.js:494-512`), not an interactive drill.
- **The dojo does not teach the systems that confuse new players:** nothing about Bloom/Moonrise, Magick regeneration or why Ω costs 15, art slots/cooldowns, gate types, shop/gilt, draft/patron structure, or the 0.14 s parry window and riposte. It lists controls and the three telegraph colours (which is good) and leaves the rest to inference.
- **The title's promise is false.** "NEW RUN — ENTER THE MIRROR HALL" actually launches cold open/dojo/run, skipping the Mirror Hall. The Mirror is accessible from the title menu, but the Arsenal and Kiku are not. A first-run player never sees the weapon rack, cannot switch weapons, cannot buy an Opening Hand, and goes into battle with no active art.
- **Small-screen / input edges.** At 390×844 the canvas is 390×219 with unreadable 6 px type and only a "rotate to landscape" hint; there is no touch, gamepad or key-remap support. The 1024×576 layout fills correctly and the accessibility basics (SR status, reduced motion, shake, volume, focus ring) are present, which is better than most hobby builds.

**Player impact:** the first ten minutes are spent pressing Enter through text and then being dropped into a combat system with a hidden hub, no build tools explained, and a gate screen that skips the first reward.

---

### P9 — Presentation and QA hygiene: good frames, collage execution, tests that cannot see the problem

- **Up-scaled floors erase the painted-room identity.** All six arena/boss plates are 736×414 (`bg-*.png`) drawn into a **1680×880** world rect at **2.28× horizontally / 2.13× vertically** nearest-neighbour (`art/backdrops.js:251-256`, `render.js:629`). That is why live shrine and bamboo arenas read as the same coarse grey-green stone field with no landmark where the authored illustration used to be; pixel density is now ~2.2× coarser than the 0.6× actors. Sanctum's floor mosaic survives; the rest is generic stone.
- **Hina is two different characters.** Title/ending Hina is the silver ponytail, crimson haori, navy hakama RD Flow key art. In-run Hina is the Sengoku pack `miko`: black hair, white top, red hakama, and a sword for every weapon. Kiku is a pack fox sprite in the hub and a painted/stock portrait in dialogue; bosses cut between painted pack sheets and generated attack strips upscaled 2.5–2.7× (`redesign-9.0.md:655-656`). The UI and FX unify some of this, but it reads as assembled parts, not one art direction.
- **Layout defects in shipped frames.** Pause BUILD footer lines overflow the 426 px panel and clip off-canvas (`render.js:1678-1679`; visible in checked-in `qa-shots/kagami-9.0-pause-build.png`). Gate labels overlap the HUD (P1). Enemies spawn under the HUD/at frame edges (P3). Bosses in the top lane are clamped wrongly (P2).
- **Audio is functional but light.** Seven WAV loops, each **40–45 s**, **7.0–7.6 MB** each, 50 MB total (`apps/kagami/assets/music/`, generated by `scripts/gen-kagami-music.py`), loaded one at a time (~7.4 MB for the title track). SFX are WebAudio synthesis; there are per-kind tells/swings and layered heavy-hit echoes. Structurally this is a placeholder-grade soundtrack budget: short loops, one boss and one boss-p2 track, no layered intensity shifts tied to phase/moves, no voice or barks, and a heavy WAV payload. (Timbre was not judged by ear.)
- **The demo and QA overstate play.** `apps/kagami/dev/demo-video.mjs` sets the player's HP back to 8 every 55 ms inside the bot loop (line 94), uses `debug.killAll()` to finish waves (line 150), and loops `damageBoss(8)` to kill bosses (line 230). The recorded 49 s demo is a feature showcase, not evidence of balance or survivability. QA's 79 checks are real state assertions, but none of them assert that gates, bosses, enemies or labels are inside the viewport or unobstructed, which is how P1/P2 survived a 79/79 pass. `qa-shots/kagami-9.0-room-clear.png` even ships with overlapping debug overkill numbers (`1249999`, `437500`) from `killAll`.

---

## 4. The Hades gap

The gap is no longer "missing hitstop" or "no dash-cancel". Rounds 8–11 closed the mechanical checklist. What remains is the difference between **a combat sandbox with menus** and **a directed roguelite**:

1. **Content density and authorship.** Hades gets its variety from dozens of hand-composed chambers, enemies that each own a distinct silhouette and attack pattern, bosses that change the arena and bring adds/pressure in phase 2, and weapons that each have their own animation set, geometry, upgrade path and aspects. KAGAMI has six rooms, four enemy behaviours, fixed wave lists, cyclic boss scripts in an empty box, and three weapon stat profiles. More particles, hitstop or elite HP will not change this; only authored content volume and distinct mechanics will.

2. **A director for space and attention.** Hades always frames the fight, the door and the next reward. KAGAMI's camera is a generic follow-cam on a room it was not composed for. The result is the cluster of P1/P2/P3 failures: gates outside the frame, bosses attacking from outside the frame, enemies spawning outside the frame, invisible hitbox offsets. The fix is an encounter director: boss-aware camera and leash, gate framing or a fixed choice screen, spawn bounds inside the readable field, HUD-safe top margins, screen-space tests for every interactive object.

3. **Builds that rewrite verbs, not just add buttons.** Hades' boons change what Attack/Special/Cast/Dash do, stack into statuses and duos, and are chosen partly by god and keepsake; rarity is a real power tier. Here the build is 2–3 cooldown arts plus stat passives, 9 flat verb procs, cosmetic rarity, three practically unreachable duos, and zero support for Ω/Magick. A Hades player notices within two drafts that there is no build to chase.

4. **Weapons as identities.** A Hades weapon is a new moveset, timing, range, resource relationship and sound. KAGAMI's three weapons are one sprite, one 8-frame sword strip, one hit geometry class and a palette tint. This is the clearest "hobby project" tell in motion: the HUD says TESSEN FAN while the character swings a katana.

5. **Story and character as the reason to press Retry.** Hades turns every death into new dialogue, a new relationship beat or a new hub state. KAGAMI's narrative is a cold open, three Thief lines, five hub exchanges and an ending ledger; bosses never speak, the hub never changes, and the ending does not vary. Without that layer, replayability has to come entirely from systems, and the systems are currently 5 drafts deep.

6. **One coherent art pipeline.** Hades is instantly recognisable in every frame because character, UI, environment and animation share a style and pixel/3D density. KAGAMI is a collage of Sengoku pack sprites, RD Flow key art and strips, painted plates upscaled 2.1–2.3×, and generated event/key art. Choosing one Hina design, one world-scale room-art pipeline and hand-keyed boss/weapon strips would raise perceived quality more than another VFX pass.

**What not to do:** do not add more particles, afterimage ribbons, hitstop layers, duplicate full-screen glows, another +8% passive, or more enemies to the same 5/6/6 waves. The token cap means extra enemies mostly orbit, and the white-share QA guard already exists because effects were previously burying the fight. The next round must be **composition, flow and systems**, not juice.

**Scope reality:** matching Hades' production volume is not a realistic next step for this asset budget. The achievable target is a compact, clearly authored 15–20 minute roguelite: 12–15 composed chambers across the three biomes, 2–3 variants per biome, 8–10 build-defining boon families that change buttons including Ω, three genuinely different weapon movesets, bosses with adds/arena beats, and a meta that unlocks horizontal variety rather than nine stat ranks. That could honestly reach 8+/10 on this scale. Calling the current six-room slice 9/10 is not supported by play.

---

## 5. Quick wins, medium work, art/scope-heavy work

### Quick wins (≤1 round, existing assets)

| Fix | Why it pays now | Verify |
|---|---|---|
| **Frame the gates / make gate choice a designed screen** — place gates inside view (e.g. x 160/320/480 and y≈300), pull camera to a fixed gate framing, or make gates a 3-card choice overlay; keep labels below y=70. | Fixes P1 instantly: first draft stops being skipped, boss rewards become visible. | Playwright: after walking into gates (no teleport), assert all gates and labels project inside x 24–616, y 66–292; screenshot stage0 and stage1 gates. |
| **First gate always BOON; never allow a zero-boon path through the early run.** | Guarantees every run gets its first build toy and the draft screen is seen. | Flow test from fresh profile: title→hub→run→clear arena→draft reached in <3 minutes of simulated play. |
| **Boss-aware camera + soft leash** — camera target blends player and boss with a `y`/`x` bias, and bosses stop at a margin inside the view; when charging off-screen, stop at the view edge + 40 px. | Removes off-screen attacks, makes parries and tells usable. | Every boss tick: assert boss screen centre in x 40–600, y 90–290; assert <1% outliers. |
| **Fix `safeTop` correctly** — either remove it (camera/leash should handle framing) or convert boss screen position before clamping; never draw a sprite offset from its world position. | Removes 50–70 px visual/hitbox desync near the top lane. | Unit/integration assert sprite draw anchor equals world transform within 2 px; screenshot at world y=96. |
| **Stage spawns inside the readable field** — spawn ring uses view bounds minus HUD margins, or show edge markers/pause until rise completes in view. | Stops first-frame enemies appearing cropped/under the HUD. | Assert every spawned enemy screen centre within x 32–608, y 72–290 at spawn. |
| **Title NEW RUN → Mirror Hall hub; add HUB to title; Descent starts the run.** | Makes weapon choice, Kiku, Mirror and Moonfall part of the first ten minutes instead of a hidden post-death screen. | Fresh-profile flow test: title→hub→Arsenal cycle weapon→Descent→run; assert weapon reflected in snapshot. |
| **Compress onboarding:** cold open 1–2 pages, dojo 3 pages or an optional interactive drill, ≤4 confirms to control; add Bloom/Magick/art-slot teaching. | Reduces first-run drop-off and actually teaches the systems players must use. | Count confirm presses to first control; SR text and screenshot of condensed dojo. |
| **Wrap BUILD footer, move gate wave/HUD labels, delete fake rarity labels until real.** | Removes immediate visual defects and false signals; purely presentational. | Screenshot review at 1280 and 1024; manual word-wrap test. |

### Medium (2–3 rounds)

- **Encounter director + arena composition.** 2–3 composed layouts per biome (obstacles, bell/lantern hazards, pits/ink pools, walls, landmarks), 8–10 chambers per run, branching route choices, wave variants per chamber. Boss leashing, adds or environmental interactions in phase 2. Measure: 30–60 s arenas with real decisions, zero off-screen enemies/bosses.
- **Enemy & boss roster differentiation.** Give each archetype a distinct pattern and counterplay (e.g. Chochin homing/telegraphed embers, Kitsune foxfire zones, Tengu crossing lanes, Kasa directional shield that must be flanked/broken, Nekomata multi-pounce, Oni arena cracks). Elites get modifiers/new moves rather than +HP. Rewrite boss phase 2 with 2–3 genuinely new patterns, an add or arena beat, and dialogue/audio accents.
- **Build system 2.0.** 10–15 new verb/Ω/parry/dash-attack/form boons; two or three status families with visible effects and real duos; rarity becomes actual rank/power or is removed; patron commitment (choose a patron door or keepsake, or make drafts patron-biased); 7–8 drafts per run; 4 active slots or shorter cooldowns so actives are not the whole build; HUD strip of passive/verb icons. Measure: 30%+ of cards are button-rewriting, 20%+ of simulated runs complete a duo, ≥3 distinct winning build archetypes per weapon.
- **Weapon identity pass.** Each weapon needs its own attack strip set, hit geometry, timing feel, unique Ω behaviour and at least one exclusive boon interaction; selectable before a run. Measure: blind respondents can identify the weapon from a 3-second gameplay clip; frame data and sprite strip differ per weapon.
- **Meta & run structure.** Replace the five linear stat rows with horizontal unlocks: weapon aspects/variants, boon families, keepsakes, chamber variants, difficulty pacts/tiers, daily seed. Add 3–5 narrative barks/dialogue beats that trigger on deaths/bosses. Measure: meta has at least 3 unlock tracks that change play, not just numbers; 10-run retention target exists and is measured.

### Art / scope-heavy

- **One character bible and hand-authored core animation set.** Lock Hina's design across key art, in-run sprite, portraits, ending and UI; hand-draw or hand-clean 8–12 frame attack/runs per weapon and per boss, 4- or 8-direction where gameplay needs it. Replace generated in-between drift with deliberate keys.
- **World-scale room art.** Build real 2D side-on top-down tilesets/plates at native 640×360 density for the 1120×500 floor (or shrink the floor to the art). Compose 2–3 rooms per biome as actual places with landmarks, foreground framing, hazards and lighting, rather than stretching one 736×414 painting 2.28×. Bespoke boss arenas with phase-specific props/breakage.
- **Boss production.** Bespoke multi-phase score/audio layers, intro/phase/death cinematics, boss dialogue, adds/arena mechanics, distinct silhouettes per phase, unique hit reactions. Two phases should feel like two fights, not one fight at +20% speed.
- **Audio production.** Replace 50 MB of 40–45 s WAV synth loops with compressed, layered stems (exploration/boss phase 1/phase 2), real dynamic transitions, more ambient identity per biome, hit/voice variation. Compress to OGG/Opus or WebAudio streaming; target <10 MB total audio and <2 MB first load.
- **Narrative and worldbuilding.** Written hub cast with changing dialogue, boss banter, event chains, codex/prophecy-like long-term goals, ending variations. This is the expensive part of Hades that no shader recreates, and it is the main reason its runs feel meaningful.

---

## 6. Three-round plan (Round 14 / 15 / 16)

> Sizing note: if one "round" is a single agent-day, Round 15 and Round 16 below are each 2–3 such passes. Do not start Round 15 before Round 14's framing tests exist; otherwise new content inherits the same off-screen bugs.

### Round 14 — "Eyes on the fight" (trust, framing, first-run flow)

**Theme:** every choice, threat and reward is visible, and a new player reaches the real game in under a minute.

**Deliverables**
1. Gate presentation rebuilt (fixed gate camera or in-frame gate layout; labels below y=70; stage0/2/4 gates inside view; stage1/3 both gates visible or a modal); first gate always BOON.
2. Boss director: boss-aware camera blend, soft arena leash, removal/fix of world-space `safeTop`, no off-screen attacks.
3. Spawn staging: all wave spawns start inside the readable viewport; rise-in is visible.
4. First-run flow: Title NEW RUN → Mirror Hall (Arsenal/Kiku/Mirror visible), Descent → run; title HUB item once unlocked; cold open 1–2 skippable pages + condensed 3-page dojo; explain Bloom/Magick/arts once.
5. BUILD footer wrap, label/HUD collision pass, BUILD screenshot refresh; delete fake rarity labels or mark as flavor until Round 15 implements real rarity.
6. QA additions: Playwright framing invariants and a no-debug flow test; update demo driver so the combat bot plays without `setHp`/`killAll` cheats for at least the arena segment.

**Target outcomes & verification**
- Gate/interaction framing: 100% of gates and gate labels inside `x 24–616, y 66–292` on gates entry for every stage; screenshot stage0 and stage1.
- Boss framing: boss centre inside `x 40–600, y 90–290` for ≥99% of boss ticks across scripted Widow/Tengu/Thief runs; no fully off-screen boss frames; assert sprite anchor equals collision anchor within 2 px.
- Spawn framing: 100% of enemies spawn within the readable field on 20 seeds.
- First-run flow: fresh profile reaches controllable run in ≤4 confirm presses and has visited the hub; first arena clear leads to a Boon draft by walking forward, without teleporting.
- Technical: all existing Blood/QA checks green, 0 console errors/warnings, 1024 and 1280 screenshots reviewed; add ≥10 framing/flow checks and show they fail on `692e42d` before passing.
- Estimated critic score after R14: **5.8–6.3** (fixes the worst trust bugs; does not add depth).

### Round 15 — "Builds that change the buttons" (combat depth + weapon identity)

**Theme:** a run is remembered by what it let you do, not by which numbers it added.

**Deliverables**
1. **Boon system 2.0 (Blood):** 12–15 new boons that modify Ω Special/cleave, parry, dash-attack, form flip and cast; 2–3 status families with visible markers and real interactions; at least 4 meaningful duos with achievable prerequisites (draft/shop/event logic aware of pairs). Make rarity a real mechanic (rank/power tier with visible delta) or remove rarity labels.
2. **Draft/economy:** at least 7 drafts per run (add chambers or guaranteed draft after stages 0–4 plus mid-run events); patron commitment mechanism (patron door, keepsake or bias after first pick); active slots 4 or a cooldown/cost rework so one third of the draft pool is not unplayable; add a small own-build strip to the HUD.
3. **Weapon identity:** unique attack strips, hit geometry, Ω behaviour and SFX for tessen and odachi (e.g. tessen multi-hit arcs + wind slow, odachi wide slow cleave with heavy knockback/poise break); per-weapon KB/slow/poise not just scalars; selection available before every run.
4. **Combat tuning pass:** react to the bot baseline — raise dash recharge to ~0.65–0.75 s or reduce base charges to 1 unless Wind Step, reduce post-hit invulnerability to ~0.4–0.5 s, raise enemy aggression windows/elite modifiers, so light+cast+dash alone no longer clears everything. Use data, not vibes.
5. **HUD/pause:** passive/verb/duo icons, effective numbers, synergy hints on cards ("You own X — pair for Y").

**Target outcomes & verification**
- A legal-input "basic" bot using only light + cast + dash and no boons fails to clear stage 4 (or takes ≥2× more damage/time than an adaptive bot that uses heavy/Ω/arts), while an adaptive bot clears through stage 5 using at least three distinct action types; record both.
- 500-run draft simulator: ≥30% of picks are verb/Ω/status modifiers; ≥20% of runs complete a duo; ≥3 distinct build archetypes per weapon reach stage 5; no single active/verb exceeds 40% pick rate in its category.
- Blind weapon check: 5 reviewers identify katana/tessen/odachi from 3-second muted clips at ≥80% accuracy.
- All new boons/statuses have Blood unit tests; frames/geometry snapshots per weapon; screenshot contact sheet per weapon and per status.
- Estimated critic score after R15: **6.8–7.4**.

### Round 16 — "Chambers, bosses, and reasons to return" (content + replay + presentation)

**Theme:** a run is a journey through authored places, not six iterations of the same box.

**Deliverables**
1. **Chamber system:** 8–10 chambers per run, 2–3 composed layouts per biome (hazards, props, obstacles, landmarks, wave variants), branching route choices (e.g. elite/hazard for extra gilt or boon quality vs shop/rest), first biome always teaches with safer shapes, final biome twists.
2. **Boss 2.0:** phase-2 adds or arena changes/hazards, at least one new pattern per boss, HP/DPS tuned to a **60–90 s median** with a real build; boss barks/dialogue and distinct phase-2 audio treatment; dedicated boss arenas with phase props.
3. **Meta & difficulty:** horizontal unlock tracks (weapon aspects/variants, new boon families, keepsakes/starting relics, chamber variants), a 3-tier curse/pact system (Moonfall tiers) for score/Moon, and a seeded daily run.
4. **Narrative & presentation:** reactive hub dialogue across deaths/clears/boss kills, boss intro dialogue beyond title cards, at least two ending variants or epilogue lines, event pool expanded to 5–6; one Hina character sheet across art; compress audio and add 2–3 dynamic stems; refresh title/hub/ending art with the locked Hina.
5. **Playtest programme:** 5 external players (not the authors), think-aloud first-run and two-run sessions; record time-to-control, first-draft comprehension, deaths/stage, and "what was your build?" recall.

**Target outcomes & verification**
- Run length 20–30 minutes with 8–10 chambers; median boss time 60–90 s (P90 ≤ 120 s) at median player skill; boss off-screen frames <1%.
- 100-run simulated ladder across three policy tiers (mash / adaptive / skilled): report clear rates, hits taken, build diversity, duo frequency; no single card or weapon dominates >40% of winning builds.
- First-run test: ≥4/5 external players reach the first draft, explain one card's effect and remember one passive/verb unprompted; ≥3/5 choose to start a second run.
- Meta audit: at least three unlock tracks that change how a run plays; no stat-only row is the best purchase after run 3.
- All legacy QA + new framing/flow/difficulty checks green; demo re-recorded from a no-cheat bot or labelled human play; contact sheets for every chamber, boss phase and weapon.
- Estimated critic score after R16: **7.8–8.4**. A 9 requires Round 16 plus a genuinely produced art/audio/narrative layer — hand-keyed animation, cohesive world-scale environments, dynamic score, reactive story — which is a separate, larger scope decision.

---

## Evidence index (reproducible in the review workspace)

- **Arena bot runs (legal inputs, no cheats, no boons):** stage 0 clear 19.4 s / 17 kills / 1 hit; stage 2 clear 20.1 s / 3 hits; stage 4 clear 28.9 s / 6 hits. Idle player dies at 13.6 s in wave 0.
- **Boss frame samples (60 Hz):** Bell Widow 2391 frames (27.1% off-screen, 48.8% outside central field); Ink Tengu 7200 frames (17.6% / 27.8%); Mirror Thief 7200 frames (2.7% / 19.5%). Aggregate 16,791 frames: 12.6% off-screen, 27.3% outside central.
- **Live gate projections (1280×720, camera centre x=328):** stage 0 gates at screen x -88 / 312 / 712 (BOON / REST / SPIRIT); stage 1/3 boss gates at -48 / 672. Gate label plate for the centre gate projects to y≈12, under the HUD.
- **Parry probe:** controlled Bell Widow cone parries 2/2, `riposteT` 0.85 s.
- **Upstream reference screenshots:** `qa-shots/kagami-9.0-gates.png` (single visible ring), `qa-shots/kagami-9.0-pause-build.png` (footer overflow), `qa-shots/kagami-9.0-boss-widow.png` (boss in top band), `qa-shots/kagami-9.0-arena-spawn.png` (cropped spawn), `qa-shots/kagami-9.0-draft.png` (fake rarity hierarchy), `qa-shots/kagami-9.0-boss-widow-phase2.png`.
- **Demo driver cheats:** `apps/kagami/dev/demo-video.mjs:94` (`setHp(8)` every 55 ms), `:150` (`killAll`), `:230` (`damageBoss(8)` loop).
