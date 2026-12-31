# Emberwake polish scorecard (2026-12-28)

Independent judge: a fresh subagent that read the 26 QA screenshots and the source
(`actors.js`, `main.js`, `fx.js`, `arena.js`, `index.html`, `styles.css`) without
playing the game. Scores are judgements, not measurements, on this scale:

| Score | Means |
|---|---|
| 10 | Best-in-class, something you'd study |
| 9 | Excellent: a trained eye finds almost nothing |
| 8 | Polished and intentional, only minor nits |
| 7 | Good, but a noticeable flaw |
| 6 | Acceptable: works and reads clearly, with visible rough edges |
| 5 | Mediocre: the idea is there, the execution distracts |
| 3–4 | Clearly broken or wrong in places |
| 1–2 | Barely works, or reads as something else |

## Round 1 (baseline)

| Area | Score |
|---|---|
| 1 Hero animation & movement | 5.5 |
| 2 Combat feel & clarity | 7 |
| 3 Enemy & boss design | 7 |
| 4 Visual art direction & readability | 7.5 |
| 5 HUD / UI / UX | 8 |
| 6 Audio (unverified from stills) | 7.5 |
| 7 Performance (from docs/code) | 8.5 |
| 8 Content & progression | 8 |
| 9 Overall polish / first impression | 7.5 |
| **Average** | **7.4** |

Judge's top items: hero animation (5.5 → 8), boss framing/silhouette, per-act arena
identity, combat-text de-clutter, mobile HUD cleanup.

## Round 2 (after fixes)

| Area | Before → After | What changed |
|---|---|---|
| 1 Hero animation & movement | 5.5 → **7.5** | Idle is a braced low guard with weight shift, breathing and head scan; the run has two footfalls, knee lift, pelvis/chest counter-rotation, opposite arm swing, sword-arm tuck, turn bank, start/stop settle and a turn-in-place step. |
| 3 Enemy & boss design | 7 → **8** | Boss camera widened so every silhouette fits; duplicate floating nameplate removed; large boss emissive surfaces dimmed out of bloom white-out. |
| 4 Visual art direction & readability | 7.5 → **8** | Per-act rim dressing: drowned pools/slabs, rime ice clusters, foundry vents. |
| 5 HUD / UI / UX | 8 → **8.5** | Non-interactive desktop ability bar hidden on touch; act pill stays hidden through the banner fade. |
| 9 Overall polish / first impression | 7.5 → **8** | Hero and boss presentation now match the hub's quality more closely. |
| **Average** | 7.4 → **7.9** | Unchanged areas held at their round-1 scores. |

## Round 3 (after foot planting, telegraphs, Vowbreak, bigger act dressing)

| Area | Before → After | What changed |
|---|---|---|
| 1 Hero animation & movement | 7.5 → **8.0** | Root height compensated from the leg pose (stance-foot variation 11.4 cm → 2.2 cm, measured), stride frequency follows ground speed, turn-in-place step. |
| 3 Enemy & boss design | 8 → 8 | Telegraphs now taper, carry a center spine, swept chevrons and circle spokes; boss-scale lanes still dominate the frame. |
| 4 Visual art direction & readability | 8 → **8.5** | Tall rime spires, furnace chimneys with glowing throats, drowned ruin arches. |
| 5 HUD / UI / UX | 8.5 → 8.5 | Untouched this round. |
| 9 Overall polish / first impression | 8 → 8 | Stacked combat text and one-court repetition still hold it back. |
| **Average** | 7.9 → **8.0** | |

Judge's blunt verdict on what keeps it from 10: hero lacks contact IK with heel/toe
roll and a hit-flinch; the boss roster is three bosses sharing one court; the arena is
one court recoloured; braziers clip to white; no adaptive music or barks. Some are
code-fixable (telegraph opacity at boss scale, HUD nits, more arena geometry); the rest
needs content and art volume (bosses, arenas, music, hero variants).

## Round 4 (after flinch/strafe, spell identity, per-act arenas, boss dress, adaptive score)

| Area | Round 3 → Round 4 | What changed |
|---|---|---|
| 1 Hero animation & movement | 8.0 → **8.5** | Hit flinch on the authored hero (root recoil, spine/chest/head snap, braced lead leg, guard drop), strafe aim (hips and chest turn toward the aim while the legs keep the travel direction), heel-to-toe foot roll. Judge: readable, distinct poses; still held below 9 by the light hub guard and timing that stills cannot show. |
| 2 Combat feel & clarity | 7.0 → **8.0** | Spell identity triptych (Frost cyan ring + spikes + mist, Ember amber pillar + smoke, Chain Lightning violet sky ribbons + white core), reaction callouts as bordered pills that merge and wipe nearby numbers, player damage pinned to the hero's shoulder, plain numbers offset beyond the target, wide boss lanes rendered as rails. Judge: the three named items are fixed; dense brawls still pile a few numbers. |
| 3 Enemy & boss design | 8.0 → **8.5** | Boss chambers gain rune obelisks, twin pulsing rune rings and per-boss tinted bars; wide boss attacks stay readable around the hero. Roster itself unchanged (3 bosses, 5 archetypes, one court shape). |
| 4 Visual art direction & readability | 8.5 → **9.0** | Per-act architecture (Act I moat / broken piers; Act II hex inlay + nested ice arches; Act III gear ring + molten channels), per-act floor sigils, pillar heights and camera yaw/distance; braziers clamped amber instead of clipping white. Judge: "settles the old objection". |
| 5 HUD / UI / UX | 8.5 → 8.5 | Story interlude is an opaque card over a dark blurred backdrop with the HUD hidden; touch stick gains arrows and an active glow; live numeric FPS badge. Held by the mobile act title / kills-row collision and low-contrast cooldown numerals. |
| 6 Audio | 7.5 → **8.0** | Lookahead-scheduled adaptive score: calm bell bed, combat pulse, boss brass + choir layers crossfaded by fight state, low-health tremolo. Judge: unverified by ear, gap addressed on paper. |
| 7 Performance | 8.5 → 8.5 | Isolated render cost at 1920×1200 is 3.2 ms median (structures + dress add 0.5–0.9 ms). Judge held because one QA frame caught the badge at 33 FPS during the Vowbreak burst (capture-time host load; the test host was running at load average 20–100 during the round). |
| 8 Content & progression | 8.0 → 8.0 | No new bosses, enemies, boons or progression this round. |
| 9 Overall polish / first impression | 8.0 → **8.5** | "Looks intentional everywhere"; held from 9 by remaining combat-text clutter and the thin boss roster. |
| **Average** | 8.0 → **8.4** | No area regressed. |

Judge's blunt verdict on what still keeps it from 10 (round 4): combat-text piles in
dense fights, the Chain Lightning column covering its target, thin enemy HP bars, one
arena footprint and camera idiom, mobile banner/grid nits, no spatial audio or barks,
no voice/cinematic direction, and thin content volume (three bosses, one weapon, one
arena layout per act, six boon picks). Roughly half are code-fixable; the rest is
content and art volume (more bosses, arenas, hero variants, barks).

After the round-4 review, and before shipping 0.5.0, the code-fixable nits were
tightened once more: the Warden cone keeps ≥ 0.62 brightness with a fuller fill,
damage-number caps dropped to 12 (9 on touch) with a 0.36 s merge window, the lightning
ribbons are slimmer so they occlude less, cooldown discs are opaque with a gold rim
and 16 px numerals, and the touch act banner is smaller and shifted off the kills row.
These were not re-judged.

## Round 5 (v0.8.0) — independent re-score

A fresh independent judge session read the v0.8.0 evidence on 2026-12-31 right
after v0.8.0 deployed (commit `e761a4a`, live `main.js?v=32e9d901b0`, `game.wasm`
sha256 `533c531e…`): `qa-shots/emberwake-*.png`, `art-review/polish/round4|5|6|7|8/`,
README v0.5–v0.8, CHANGELOG 0.5–0.8, `main.js`/`actors.js`/`audio.js`/`styles.css`.
No live play and audio unverified by ear. (The three older judge sessions were
unreachable that day — `Model unavailable` for `opencode-go/subq-savant-1.4` /
`opencode/subq-savant-1.4-free` — so this round is a fresh judge, not the round-4
reviewer.)

| Area | Round 4 → Round 5 | Judge evidence |
|---|---|---|
| 1 Hero animation & movement | 8.5 → **8.5** | Rig/locomotion untouched since R4; v0.7 heavy wind-ups read in `sheet-lights` / `sheet-cleave`, but stills can't show hit-stop; contact IK and a recorded clip remain the 8.5→9 gap. |
| 2 Combat feel & clarity | 8.0 → **8.5** | Cleave now has real weight (brake, lunge, slam star, stone chips, dust), hex well ring/spokes/wind-up reads cleanly, typed pickups and FINAL STAND stagger add tactical texture. Held below 9 by active text pile-up. |
| 3 Enemy & boss design | 8.5 → **9.0** | Vowbrand elites (three distinct rules + underfoot ring), Hexer hex well, Blender sigils, FINAL STAND pill and stagger cycle, boss obelisks/rings. Still 3 bosses, 5 archetypes, one court footprint; obelisk cluster can hide the boss. |
| 4 Visual art direction & readability | 9.0 → **9.0** | New screens (ascension draft, path door, vents, hub) match the round-4 acts, but Act II ice slicks are near-invisible on the blue floor (`r11-slicks`). |
| 5 HUD / UI / UX | 8.5 → **9.0** | Calm hub + keycap strip + move-key start, Sanctum drawer with Cinder badge, draft `CARRIED`/`ASCENDANT`/`2 / 3` chips + REROLL, clean two-card path door, readable cooldown discs. Nits: phone cast buttons are bare letters, phone act title dominates the frame, top-right HUD masks world bars. |
| 6 Audio | 8.0 → **8.5** | Contact-timed slash/cleave whooshes, `cleaveSlam`, `heavyhit`, `ascend` chime, per-pickup tones, layered adaptive score; still unverified by ear, no spatial mix or barks. |
| 7 Performance | 8.5 → **8.5** | Isolated render 2.1–2.2 ms median (p90 2.8–3.1) at 1920×1200, but round-7 plates show the badge at 39 and 48 FPS and there is no independent re-profile. |
| 8 Content & progression | 8.0 → **8.5** | 6 keystones, 4 ascensions, duos, reroll, per-run seeds, Trial/Quiet path, hazards, FINAL STAND and elite brands genuinely deepen builds and runs; roster volume (3 bosses, 5 enemy kinds, 1 weapon, 9 chambers) is unchanged. |
| 9 Overall polish / first impression | 8.5 → **9.0** | Hub, draft, path door and boss intro look like a shipped game; held from 9.5 by text pile-up and the thin roster. |
| **Average** | 8.39 → **8.72** | 78.5 / 9; round 4 was 75.5 / 9. No area regressed. |

**Remaining blockers, flagged:**
- **Code-fixable:** floater collision/merge across keys and colours (`WARDED` block callout is `noMerge` and collides with numbers in `r11-sigil-3` and `QA 25-mobile-play`; `KINDLED BURSTS` + numbers + `+130` mash in `round7/burnpatch.png`; `17/14` stack in `r11-sigil-1/2`); raise Act II slick contrast (`main.js` hazard draw: `rgba(160,228,255)` fill at 0.32 alpha + 2 px dashed stroke) and keep vents distinct from braziers; obelisk keep-out so they never occlude the boss during FINAL STAND (`r11-boss-stagger.png`); HUD safe zone so the top-right KILLS/TIME/CINDERS box stops sitting on elite bars and sigils (`r11-sigil-1`); brand sigil floats inside the elite's head silhouette from the camera angle and reads as a hat; cleave contact frame washes the hero white/gold (`sheet-cleave` frame 3); phone cast buttons show bare letters and the phone act title is oversized.
- **Evidence gap:** independent re-profile on a quiet host (round-7 badge 39/48 vs round-8 plates 58–63); recorded motion clip for hero timing.
- **Content / art volume:** more bosses and enemy kinds, another weapon/aspect, more court shapes, spatial audio and boss barks.

## Evidence

- Round-4 plates (spells triptych, telegraphs sheet, arena acts, boss dress, combat text,
  hero strafe and flinch sequences, story overlay) and full-res frames:
  `art-review/polish/round4/` (untracked review material).
- Earlier before/after idle and run sheets, act dressing, boss framing and mobile HUD:
  `art-review/polish/` (untracked review material).
- QA screenshots: `qa-shots/emberwake-*.png` (28 current shots, regenerated on the v0.8.0 commit).
- Automated checks: `node scripts/emberwake-qa.mjs` (52/52); Blood core tests 30/30.
- Round-7 variety and heavy-swing proof frames: `art-review/polish/round7/` (untracked review material).
- Round-5 boon draft redesign before/after, hover, duo + carried, landscape phone:
  `art-review/polish/round5/` (untracked review material).
- Round-7 heavy swing sheets, Vowbrand variety and hub key strips: `art-review/polish/round7/` (untracked).
- Round-8 plates (Act I tide ring, Act II ice slicks, Act III vent eruption, keystone + ascension draft, boss FINAL STAND, three sigil captures, path door): `art-review/polish/round8/` (untracked review material); QA shots `qa-shots/emberwake-08b-path-door.png`, `emberwake-08-boon-draft.png`.
- v0.8.0 checks: `node scripts/emberwake-qa.mjs` (54/54), Blood core tests 35/35; isolated render cost 2.1–2.2 ms median at 1920×1200 (p90 2.8–3.1 ms).
