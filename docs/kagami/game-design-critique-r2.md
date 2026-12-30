# KAGAMI 9.0 "Blood Moon" — Round-2 Game Design Critique

**Reviewed:** branch `kagami/9.0` at `05c399f` (merge `1d279bf`; Rounds 14, 15, R16-lite). The deployed endpoint serves the updated build (`styles.css?v=bfa3465270`, `kagami.wasm` last-modified 2026-12-30 20:47 UTC); headless checks ran against a local server of the same tree.  
**Bar and rubric:** unchanged from the first critique — Hades I/II at 9–10; 5–6 is a promising compact action game, 7–8 a genuinely good indie roguelite, 9+ is Hades-level content, craft and retention.  
**Method:** verified R14–R16-lite claims against Blood/JS sources, checked live Playwright flows (onboarding, gates, boss framing, boss draft chain, pause, weapons), ran the checked-in legal-input `demo-sim.mjs` with `--policy=adaptive` and `--policy=basic`, and sampled the 6:20 demo. Captures/logs are under `/tmp/opencode/critique/r2/` (not committed). Audio was assessed structurally, not by ear.

---

## 1. Updated verdict and scores

**Overall: 5.8 / 10 (up from 4.8).**

Rounds 14–16-lite are a real, verifiable improvement, not a docs-only pass. The invisible choice screens and off-screen bosses are gone; the title now routes through the hub; the first run reaches a draft; dash/magick/boon rules are genuinely deeper; and the demo is now an unassisted legal-input run. The game has moved from "promising vertical slice with broken trust" to **"solid compact action roguelite prototype."** It is not yet close to 9–10: three arenas last 15.2 s / 14.8 s / 24.4 s for the reference adaptive bot with **zero hits**, a full run is 5:44–6:20, and the content (three biomes of one flat room, three bosses, seven enemy behaviours, mostly stat/cooldown builds, nine meta purchases) is still a fraction of Hades.

| Category | Previous | Now | One-line reason |
|---|---:|---:|---|
| Combat feel & depth | 6.0 | **7.0** | Real tuning and new Ω/parry/form/dash boons give the simulator room to breathe; basic bot now dies at the Ink Tengu. But arenas still demand nothing and builds remain passive-heavy. |
| Animation & readability | 5.5 | **6.0** | Gate/boss/spawn framing now makes fights readable; in-hand weapon overlay helps. Bodies, attack strips, hit geometry and floors are unchanged; Hina is still two different characters. |
| Enemy & boss design | 5.0 | **5.8** | Phase-2 adds and lower boss HP are real improvements; every boss and yokai still uses the same fixed scripts/archetypes, with no arena mechanics. |
| Encounter/room design | 3.5 | **4.8** | Gates and spawns are fixed and in-frame; rooms are still one bare rectangle per region with fixed waves that an adaptive bot clears hitless. |
| Progression & build variety | 4.0 | **5.6** | Seven new boons, seven drafts and a visible build strip help; rank 2 for the new boons is unreachable in normal play, duos/statuses/patron choice are still absent, and 3 active slots cap the build. |
| Presentation / UI / audio | 6.0 | **6.8** | Gates, title/hub, draft and boss UI are cleaner; audio payload is 50 MB → 4.1 MB AAC; demo is honest. Pause controls footer still clips, art remains a collage, arena plates remain 2.1–2.3× upscales. |
| Replayability | 3.0 | **4.0** | Boss adds, Kiku reactivity, epilogue variants and extra drafts give runs more texture; still six fixed chambers, no chamber pool, no difficulty ladder, nine total meta purchases. |
| Accessibility / onboarding | 4.0 | **6.0** | Hub-first flow, Arsenal before first run, 2-line cold open and a 3-page dojo that teaches Magick/Ω, Bloom/Moonrise, arts and gates are solid wins. Still 7 confirms + a walk to first control, static text-only tutorial, no remap/gamepad/touch, unreadable at small sizes. |

---

## 2. Status of P1–P9 from the first critique

### P1 — Choice screen hides the choices / first gate trap — **FIXED** (one UX caveat)

- **Source:** stage 0/2/4 gates now at x 320/160/480, y 326; boss gates at x 220/420; BOON is gate 0; gates rooms use fixed camera (320,340) (`progress.blood:628-651`, `render.js:615`).
- **Live:** stage 0 gates project to screen x **320 / 160 / 480**, y 166, labels y 84 — all three rings, glyphs and plates visible and clear of the HUD. Boss gates project to **220 / 420** — both visible. Screenshots `r2/gates-stage0.png`, `r2/gates-boss-live.png`.
- **Flow:** walking up into the centre BOON ring and stopping opened a draft in 51 ticks (`r2-flow.mjs`); the boss BOON gate picked by walking also works, and picking it opens a **second, opposite-pool draft** before stage 2 (`r2-gates-chain.mjs`: first draft `[1,12,19]` → second draft `[25,18,22]`, pref 1 → stage 2). No zero-boon path through the centre ring.
- **Caveat:** holding forward continuously walks straight through the ring without selecting it (my first attempt held up for 180 ticks and ended at y=80 with the gates still open). Selection needs 0.8 s inside the ring or `Enter` (`world.blood:19-23`). The docs' "walking forward takes the draft" is only true if the player stops. Not a blocker; add a visible stop/confirm cue or auto-pick on crossing for players who hold forward.

### P2 — Bosses attack from off-screen; top-edge clamp desyncs sprite from hitbox — **FIXED**

- Director camera blends player+boss midpoint and zooms 0.68–1.0; bosses are soft-leashed to the player (±280/±160 world px) and charges are capped (`render.js:600-641`, `boss.blood:444-459`). `safeTop` is no longer passed in `bossPose`; the world-space clamp bug is gone.
- Live 60 Hz samples with the new zoom-aware screen projection:

| Boss | Sampled frames | Boss centre fully off-screen | Outside central x 30–610 / y 80–300 |
|---|---:|---:|---:|
| Bell Widow (no-cheat run, 21 s, died) | 1,538 | **0 (0%)** (was 27.1%) | **0 (0%)** (was 48.8%) |
| Ink Tengu (god-mode bot, 120 s) | 7,200 | **0 (0%)** (was 17.6%) | **11 (0.2%)** (was 27.8%) |
| Mirror Thief (god-mode bot, ~93 s) | 6,577 | **0 (0%)** (was 2.7%) | **28 (0.4%)** (was 19.5%) |

- Live boss tell screenshot (`r2/boss-tell-live.png`) shows the Widow framed above Hina with the full ring visible; `qa-shots/kagami-9.0-boss-widow.png` and `boss-thief.png` confirm the same. Primary threat is now always readable.

### P3 — Flat arenas cleared by the base kit — **PARTIALLY FIXED**

- **Tuning is real:** dash recharge 0.42 → **0.62 s** (`util.blood:107-110`), post-hit invuln 1.0 → **0.55 s** (`damage.blood:675`), melee token limit **2** even below six enemies (`enemies.blood:105`), boss HP **3300/4400/4600** (`util.blood:508-511`).
- **Checked-in legal bot now separates policies:** `demo-sim.mjs --policy=adaptive` clears the full run (60 kills, 7 drafts, 8 hits taken, 4/8 HP, game time 344.5 s / 5:44); `--policy=basic` (light/cast/dash, no heavy/Ω/arts) dies at the Ink Tengu on stage 3 (39 kills, 4 drafts, 6 hits, 246.6 s). That is a genuine improvement over the one-note clear in the first critique.
- **What did not change:** arenas are still free. In the adaptive run the three arenas took **15.2 s / 14.8 s / 24.4 s** and **all 8 hits taken occurred in boss fights**; stage 0 and stage 4 arenas were hitless. The basic bot also cleared stage 0 hitless (15.2 s) and stage 2 with one hit (21.9 s); only the bosses stop it. Rooms remain one empty 1120×500 rectangle per region with fixed 5/6/6 waves and no hazards or geometry. The difficulty curve is now "trivial arenas → 85–108 s boss walls", not a graduated test.

### P4 — Build variety is cooldown arts + stat sticks — **PARTIALLY FIXED**

- **What landed:** seven new boons 41–47 (Deep Well, Omega Edge, Rite of Return, Omega Ward, Tempo Step, Flip Burst, Parry Aegis) with Blood implementations (`damage.blood:7,106,510`, `player.blood:206,668,721`, `util.blood:113-123`) and live effects seen (Deep Well raised Magick to 60/78). Seven drafts per run when picking BOON on stages 1 and 3; verified live. Draft cards now say ART / VERB / DUO / PASSIVE — fake rarity labels are gone (`render.js:1512`). In-run HUD strip shows owned passives/verbs with rank badges; works with 8–9 icons without colliding with the weapon panel (`r2/build-hud-live.png`).
- **Still shallow:** three active slots, 3 fixed duos, no status/ailment families, no patron commitment or keepsake-equivalent, no boons that add interactions between skills beyond flat procs. In the adaptive run, 7 drafts produced only **six unique boons** (3 arts + 3 passives, one rank-up); the finals were mostly stat/trigger modifiers, not transformations. Five of the seven new boons touch Magick and Omega Edge/Omega Ward directly modify Ω cleave, which is the right direction.
- **New defect found in source — rank 2 for ids 41–47 is unreachable in normal play.** `build_draft_choices` admits ids 32–47 only when `levels[id] == 0` (`progress.blood:381-387`); every rank-up path (shop, spirit, events, mystery) loops over ids 0..28 (`:551, :797, :825, :889`). `grant_skill_up` supports rank 2 for 41+ (`:271`), and descriptions promise per-rank/rank-2 effects, but no legal run can ever own those ranks. Debug `grantSkill(id,2)` silently caps them at 1. Fix: include owned 41–47 below cap 2 in passive pools/upgrade shops, and add a test that a rank-2 offer actually appears.

### P5 — Three weapons are one moveset, no choice before first run — **PARTIALLY FIXED**

- **Fixed:** title NEW RUN goes to Mirror Hall; Arsenal is live and cycles Katana → Tessen → Odachi before a run (`r2-arsenal.mjs`: weapon 0→1→2, toast "ARSENAL · ODACHI EQUIPPED"); hub is also a direct title item. In-hand overlay (`drawWeapon`, `render.js:922-990`) draws a pink fan wedge for Tessen, long gold cleaver with swing arc for Odachi, steel blade for Katana, driven by live `atkAct0/atkAct1`. Live attack captures `r2/weapon-{katana,tessen,odachi}-attack.png` confirm the HUD name now matches something the character holds.
- **Not fixed:** Hina still renders from the single `miko` sheet with the same `miko_attack2` 8-frame sword strip for all weapons; hit arcs, attack kinds and body animation are shared (`sheetrig.js:57,96,278-290`); differences remain multipliers/frame timing plus one rider (Tessen slow + L3 refund, Odachi poise/reach, Katana parry +0.02). No weapon-specific move, Ω behaviour, attack geometry, aspect/upgrade track or boon pool. The overlay reads as a small vector prop laid over the sword-swing strip rather than an authored second animation set. This is still the quickest way to make a Hades player say "hobby project".

### P6 — Enemy/boss authored variety and boss pacing — **PARTIALLY FIXED**

- **What landed:** phase shift now spawns two region-flavoured yokai (`damage.blood:275-290`). Verified in live god-mode runs (`maxAdds = 2` for Tengu and Thief) and in `qa-shots/kagami-9.0-boss-widow-phase2.png` (Widow with Lantern Imp + weasel visible). Boss HP is down ~25%, and the legal adaptive bot now kills Bell Widow in 85.5 s, Ink Tengu in 96.0 s and Mirror Thief in ~108 s.
- **Still thin:** the roster is the same seven yokai collapsing to four behaviours (single shot / three-shot spread / cone / lunge-charge / slam; elites are stat bumps). Bosses still follow fixed cyclic move tables (`boss.blood:40-66`); phase 2 adds one or two moves, speed and two weak adds, with no new patterns, hazards, geometry or arena state. Fights run at the upper edge of (or beyond) the stated 60–90 s median for the adaptive bot, largely held up by HP and adds. Adds are a real step, not yet an authored second phase.

### P7 — Replayability, meta, narrative loop — **OPEN** (texture improved, structure unchanged)

- **Unchanged:** six chambers (3 arenas + 3 bosses), fixed wave tables (`util.blood` wave entries), five linear Mirror rows / nine purchases / 910 Moon (`content.js:102-108`), no chamber pool, no difficulty tiers beyond the Moonfall toggle, no unlock breadth, no new bosses/enemies. Full legal bot clear is 5:44 game time (demo 6:20).
- **Landed:** Kiku now chooses from contextual lines (first death, clear, Tengu reached, Thief reached, save, Moonfall; `host.js:202-222`) and the ending has three epilogue variants (`host.js:415`); the demo is an honest full run. These improve texture, not the long-term loop. After two clears there is still very little new to unlock or discover.

### P8 — First-run flow hides hub and over-teaches the wrong things — **FIXED** (residual friction)

- **Verified live:** title NEW RUN → Mirror Hall hub; 50 ticks walking to Descent; 2-line cold open; 3-page dojo whose text now teaches WASD/J/K/Ω cost/sprint, dash/parry/cast/form/arts/Bloom→Moonrise, telegraph grammar and Magick refill (`content.js:186-190`). Total **7 confirm presses + 50 ticks of walking** from title to first control, down from 11 confirms and no hub. Arsenal cycles weapons before descent.
- **Residual:** 7 confirms is still above the 4-press target; the dojo is static text cards, not a drill; a fresh profile still enters the first arena with no art and must earn the first draft (now guaranteed by the centre BOON gate). 390×844 remains unreadable, and remap/gamepad/touch are absent.

### P9 — Presentation and QA hygiene — **PARTIALLY FIXED**

- **Landed:** gate labels no longer collide with HUD; bosses/spawns are in-frame; pause stat line wraps; audio is 7 AAC `.m4a` files totaling **4.1 MB** (was 50 MB WAV) and `core.js:499-500` loads `.m4a`; the demo has no `setHp`/`killAll`/`damageBoss` (grep of `demo-bot.js`, 6:20/380.7 s video confirmed); QA grew to 84 checks including gate/boss framing and title→hub flow (`scripts/kagami-qa.mjs`).
- **Still open:** pause BUILD controls footer still overflows — `render.js:1790` draws a 71-character line (~426 px at 6 px/char) into a 426 px panel with 28 px padding; live `r2/pause-full-live.png` shows "F FORM" crossing the right border/clipping at the canvas edge. Art direction remains a collage: in-run Hina is still the black-haired `miko` pack sprite while title/ending show the silver-ponytail RD Flow Hina; arena/boss plates are still 736×414 images drawn at 1680×880 (2.1–2.3× upscale), so shrine and bamboo floors remain coarse generic stone.
- Minor scoreboard: no console errors/warnings in any live run; the remaining issues are composition/depth, not crashes.

---

## 3. Top remaining blockers between 5.8 and a genuine 9–10

### 1. Content volume and run structure are still a six-room vertical slice

The complete game is three arena rooms, three boss rooms, three bosses and seven yokai types, with fixed wave tables. The legal adaptive bot clears everything in **5:44** (demo 6:20); a human reads drafts/dialogue and maybe reaches 10–15 minutes. Hades runs 25–40 minutes through many room configurations per biome. R16-lite did not add a chamber, enemy, boss, weapon, meta track or difficulty tier; it added texture to what existed.

**What it takes:** 12–20 chambers per run from per-biome pools (2–4 layouts each), branching structure with elites/hazards/shops/events, at least 2–3 new enemy kinds and 1–2 new bosses, chamber variants and a difficulty ladder. This is content production, not a systems pass.

### 2. Arenas are still free; difficulty is a boss wall, not an encounter curve

All 8 hits the adaptive bot took happened in boss fights. Arenas took **15.2 s / 14.8 s / 24.4 s** with zero hits (15.2 s and 24.4 s hitless; stage 2 also hitless for adaptive). Basic bot clears stage 0 hitless and stage 2 with one hit, then dies at the first real wall (Ink Tengu). The flat box has no hazards, obstacles, zones, destructibles or enemy-position interactions, and the fixed 5/6/6 waves do not test builds or movement.

**What it takes:** compose 2–3 arena layouts per biome with 30–60 s encounter budgets, mix ranged/melee in ways that close escape lanes, add one or two room hazards/terrain features and wave variants with elites that change rules (not only HP). Tune with arena-specific targets: the adaptive bot should take 2–4 hits and 35–50 s per arena; basic bot should fail or lose ≥50% HP by region 2, not only at the Tengu.

### 3. Builds still end as "three cooldown arts + a passive strip"

Seven new boons and seven drafts are the right direction, but the final adaptive build after seven drafts was six unique cards (3 arts, 3 passives, one rank-up). Three of the new boons are Magick/Ω riders on one existing move (cleave), two more are rank-1-only procs, and none of the seven can reach rank 2 in normal play because no draft/shop/event offers owned 41–47. There are still only 3 duos, no status/ailment families, no patron choice, no keepsakes, and active slots cap at 3 while 15 actives compete for them. This is not yet "my Attack/Dash/Cast becomes a different toy and stacks into a build".

**What it takes:** make 41–47 rank-able first (bug fix), then add real status families and ≥6–8 achievable duos, patron commitment/draft bias, more verb boons covering every weapon's Ω and L3, and either four active slots or an art/energy rework. Target: ≥40% of draft cards are button/rule rewrites; ≥30% of runs complete a duo; at least three distinct winning build archetypes per weapon in a 200-run sim.

### 4. Weapons are still one moveset with a visual overlay

Hina's body animation, attack frames, hit geometry and moveset are shared across katana/tessen/odachi; only timing, numbers, one rider and the new overlay differ. The overlay makes the HUD honest but exposes the gap: a fan/cleaver layered over the same sword thrust/sweep strip. There are no weapon-specific specials, Ω behaviours, upgrade aspects or boon pools.

**What it takes:** author separate attack strips (or at least per-weapon pose sets) and genuinely different attack shapes/geometry, Ω behaviour and one exclusive build axis per weapon; add aspects/variants as meta unlocks. Verification: muted 3-second weapon clips identified ≥80% by 5 blind reviewers, plus distinct damage/range/arc data and bot policy differences. This is art-and-design heavy.

### 5. Bosses/enemies still lack authored variety and finish as endurance tests

Phase-2 adds are welcome, but bosses still run the same cyclic scripts with two extra low-threat yokai and no arena transformation. Adaptive boss times are **85.5 s / 96.0 s / ~108 s** — at or beyond the 60–90 s goal and carried by HP/adds. The seven-yokai roster still has four behaviours, and elites are stat bumps.

**What it takes:** one genuinely new pattern per boss phase 2, one arena hazard/state change per boss, adds that interact with boss mechanics rather than standing alone, and 2–3 new enemy kinds with distinct counterplay. Tune to 60–90 s with P90 ≤ 120 s for the adaptive bot and verify by attack-pattern coverage (every move used, every phase-2 mechanic seen).

### 6. Meta and narrative still give no long-tail reason to return

Nine linear stat purchases exhaust the Mirror; no weapons/aspects/boons/chambers/difficulties unlock; no daily seed; three epilogue variants and a handful of Kiku lines are a nice first step but not a retention system. Hades' answer is horizontal unlocks plus evolving story; the current build has neither at scale.

**What it takes:** 3+ horizontal unlock tracks (weapon aspects, new boon families, keepsakes/start relics, chamber variants), a 3-tier curse/pact system, a seeded daily, and enough reactive dialogue/events to make the first 10–20 runs feel different. This is medium scope for systems, large scope for writing.

### 7. Cohesion and finish still read "assembled" rather than "produced"

The miko vs silver-haired Hina split persists across title/ending vs gameplay; the RD Flow bosses/floor plates have a visibly different pixel density from 0.6× pack actors; arena floors are upscaled 2.1–2.3× and lose regional identity; pause footer still clips; gate selection requires stopping/Enter. None alone is a blocker; together they separate "very good hobby project" from Hades-level finish.

### Honest reality check on scope

The gap is no longer engineering trust or missing mechanics — R14–R16-lite fixed those well. The remaining gap is **authored content and production pipeline**. With the current solo/hobby asset pipeline, getting from 5.8 to **7.5–8.0** is realistic in roughly 3–5 focused passes: fix the 41–47 rank path, rebuild arenas around real encounter budgets, add one weapon/boon/status depth pass and one meta/difficulty pass, and clean up the footer/gate/art consistency. Reaching **9–10** is a different scope decision: roughly 3–5× the chamber/boss/enemy/weapon content, hand-keyed animation and world-scale environment art, a real soundtrack/voice layer, and a narrative system with reactive runs. No amount of extra boons on the existing three rooms closes that gap; calling the current six-room slice 9/10 would not be credible to a Hades player.

---

### Evidence index (review workspace, not committed)

- Gate framing/flow: `/tmp/opencode/critique/r2/flow-log.json`, `gates-stage0.png`, `gates-boss-live.png`, `draft-live.png`; boss draft chain & visible gates: `r2-gates-chain.mjs` output (first draft `[1,12,19]` → second `[25,18,22]` → stage 2).
- Boss framing (zoom-aware projection; 60 Hz): `boss1-result.json` (1538 frames, 0 off-screen, 0 outside central), `boss3-result.json` (7200 frames, 0, 11 = 0.2%), `boss5-result.json` (6577 frames, 0, 28 = 0.4%); screenshots `boss-tell-live.png`, `qa-shots/kagami-9.0-boss-widow.png`, `boss-thief.png`, `boss-widow-phase2.png`.
- Legal bot baselines (`apps/kagami/dev/demo-sim.mjs --seed=424242 --verbose`): adaptive clear — 344.5 s game, 60 kills, 7 drafts, 8 hits all in boss fights, arenas 15.2/14.8/24.4 s, HP 4/8; basic death at Ink Tengu stage 3 — 246.6 s, 39 kills, 4 drafts, 6 hits; logs `sim-adaptive.log`, `sim-basic.log`.
- Onboarding: `flow-log.json` — title→hub→walk 50 ticks to Descent→2-line cold open→3-page dojo→run; 7 confirm presses total.
- Weapons: `weapon-{katana,tessen,odachi}-{idle,attack}.png`, `build-hud-live.png`, `r2-arsenal.mjs` (Arsenal 0→1→2 live); source `sheetrig.js:57,96,278-290`, `render.js:922-990`.
- Residual defects: `pause-full-live.png` + `render.js:1790`; rank-2 path `progress.blood:381-387, 551, 797, 825, 889`; gate dwell `world.blood:19-23`; sound files `apps/kagami/assets/music/*.m4a` (4.1 MB total); demo `qa-shots/kagami-9.0-demo.mp4` (380.68 s, H.264/AAC).
