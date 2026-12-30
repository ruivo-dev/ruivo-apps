# KAGAMI 9.0 "Blood Moon" — Round-3 Game Design Critique

**Reviewed:** the brief targeted `origin/main` `3a1bfad` (Round 17 `1ecf377`, Round 18 `c2ff495`). While this review was running, the workspace's `kagami/9.0` branch advanced to `37fa527` (Round 19: keepsakes, weapon aspects, RELICS station), and the live tree followed. R19 only adds the six horizontal Mirror unlocks, the Relics station and a Mirror-panel resize; R17/R18 systems are unchanged. R19-only checks are labelled as a bonus below; excluding R19 would move the overall score by less than 0.1. All live checks ran against a local server of this tree, not the possibly stale deploy.  
**Bar:** unchanged — Hades I/II at 9–10; 6–7 is a solid compact prototype; 7.5–8.5 is a genuinely good indie roguelite.  
**Method:** read sources and ran live Playwright probes for 9-stage structure, all three variants, hazards, statuses, duo bias, weapon Ω, boss phase-2 moves, pacts, saves, title/map, plus the checked-in legal-input `demo-sim.mjs` for `--policy=adaptive` and `--policy=basic` on seed 424242. Captures/logs: `/tmp/opencode/critique/r3/` (not committed). I did not rerun the full QA script because it overwrites checked-in shots; the checked-in QA suite reports 86/86.

---

## 1. Updated scores

**Overall: 6.2 / 10 (up +0.4 from 5.8).**

R17/R18 are substantial, honest additions: nine stages, real chamber-variant tables, telegraphed arena hazards, statuses with pips, reachable duos, weapon Ω identities, three new phase-2 boss patterns, pacts, rank-2 boons, and six horizontal Mirror unlocks. Nothing is vapourware. The score only moves +0.4 because the additions have exposed the next wall: **the game got broader but not harder — a bot that never presses heavy, Ω or any art now clears the whole 9-stage run — and most of the new "variants/patterns" are recombinations inside the same rooms, art and animation strips.**

| Category | r2 | r3 | Δ | One-line reason |
|---|---:|---:|---:|---|
| Combat feel & depth | 7.0 | **7.1** | +0.1 | More verbs, statuses and weapon Ω; but the core loop never forces them and the basic policy wins. |
| Animation & readability | 6.0 | **6.0** | 0.0 | Status pips and new patterns read; no new animation, new boss moves reuse the same attack strip, text-glyph regressions. |
| Enemy & boss design | 5.8 | **6.2** | +0.4 | Adds + three real phase-2 patterns + lower HP; roster is still 7 yokai / 4 behaviours and bosses still fixed cycles. |
| Encounter/room design | 4.8 | **5.7** | +0.9 | Nine chambers, three wave/hazard variants per biome, late-biome pressure; same room art/layout, early rooms 15–20 s, basic bot clears. |
| Progression & build variety | 5.6 | **6.6** | +1.0 | Ten drafts, rank-2 fixed, duo pairing bias, status families, weapon Ω, keepsakes/aspects; still 3 art slots, 3 duos, no patron choice. |
| Presentation / UI / audio | 6.8 | **6.7** | −0.1 | Pause footer and gate dwell fixed; new glyph/title/Mirror-footer bugs, six-stage demo is stale, art collage and upscaled plates unchanged. |
| Replayability | 4.0 | **5.2** | +1.2 | Nine stages, variants, pacts, aspects, keepsakes, six events; still a short, mostly linear run with fixed boss cycles. |
| Accessibility / onboarding | 6.0 | **6.0** | 0.0 | Unchanged; SR gate-dwell text now contradicts actual 0.25 s dwell. |

### Verification of requested claims (all live unless noted)

- **9-stage flow — works.** Stages 0–8 map to `region = stage/3`, boss at 2/5/8. Live `forceStage` probe confirmed: 0 arena, 1 arena, 2 Widow (3000 HP), 3 arena, 4 arena, 5 Tengu (3800 HP), 6 arena, 7 arena, 8 Thief (3900 HP). Legal adaptive sim clears all 9 stages, 114 kills, 10 drafts, 12 hits, 397.7 s game time (6:38), 8/8 HP. Basic sim also clears: 114 kills, 10 drafts, 12 hits, 472.2 s (7:52), 5/8 HP.
- **Three variants — work, within limits.** Seed 12345 (`forceStage`) hits all three: v1 at stage 0 (`[6,7,7]`, twin red bursts count=2, a=34, player + mirrored point), v0 at stage 1 (`[5,6,6]`, single chase burst a=36/44), v2 at stage 3 (`[6,7,7]`, expanding ring shape 3, a=110, kind 11). Variant banners update ("PILGRIM'S COURT" vs "COURT OF BELLS"); wave tables are distinct in `util.blood:486-580`, hazards in `world.blood:34-81`. Caveat: the room plate and layout do not change; a "variant" is a wave list plus one hazard pattern.
- **Statuses — work, with gaps.** Live Boss MARK: unmarked cast hit = 16, Glass Bell applied mark and hit for 10 (8×1.25), next cast = 20 (16×1.25), ratio 1.25. Live Oni: flags 12 = MARK+BURN; Burn ticks of 3 HP every ~0.45 s for 3.5 s then flags clear; CHILL verified via Tessen L1 setting flag 2. Pips render as 4×4 cyan/pink/orange squares above yokai (`render.js:684-698`; live screenshots). Gaps: MARK is applied only by Petal Storm / Plum Rain / Glass Bell, BURN only by Cinder Fan, CHILL by Tessen/Ink Tide/Cinder Fan; no status interactions; bosses have no pip or exported mark timer, so boss MARK is invisible except in the damage numbers.
- **Duo bias — works.** Starting with Mirror Image (2) owned, the next draft contained Blade Flurry (10) and the card rendered a gold **DUO PAIR** tag (live `r3/duo-pair-draft.png`); bias fallback lives in `progress.blood:457-484`. Only three duos exist and their effects remain one-line riders.
- **Weapon Ω — works.** Live Tessen Ω produced the 360° cleave event (`atkKind 5`, SWING_CLEAVE, Magick spent; source `util.blood:280-287`, arc 6.283) with enemies hit all around. Live Odachi Ω spawned a team-0 `PK_WAVE` crescent on cleave (`player.blood:707/760`; Magick 60→45). Bodies, hit arcs, and the attack strip are still shared across weapons.
- **Phase-2 boss moves — work; no mapping bug found.** Phase shift spawned 2 adds in every case (Widow `[1,0]`; Tengu `[3,1]`; Thief `[5,0]`). Live target tells appeared with correct callouts: Widow move 6 **REQUIEM** (0.9 s tell, two rings 150/110 + 8 embers), Tengu move 5 **CROSSING STORM** (four cardinal teal lanes 260×33), Thief move 6 **THOUSAND CUTS** (three gold lanes 160×32.5). `content.js` move arrays and `sheetrig.js:110-114` mappings include the new IDs. Caveat: all three play the same generic custom attack strip — new patterns, no new boss animation.
- **Pacts — work.** Live enemy HP at stage 0: pact 0→3 multiplied exactly ×1.25 per tier (e.g. sumi 20→25→30→35, chochin 18→23→27→32); hub Moonfall station cycles I→II→III→off with correct toasts; ending payout at 0 moonBonus = 80/100/120/140 Moon for tiers 0–3 (`host.js:410`). Pacts are a linear HP/speed/Moon multiplier, not varied curse modifiers.
- **Save/continue at 3/5/8 — works.** After `forceStage(3/5/8)` + reload, title showed CONTINUE and resumed stage 3 (bamboo arena, weapon 2), stage 5 (Tengu 3800), stage 8 (Thief 3900); route map SR read "Stage 4/6/9 of 9". **But title's region label is wrong for stages 2 and 5** (see blocker 6).
- **New horizontal unlocks (bonus, not in brief).** Mirror now has 11 rows: 3 keepsakes (Fox Charm/Mirror Lens/Bell Token, 70/80/90) and 3 aspects (Katana/Tessen/Odachi, 100 each), wired via `runFlags` bits 4–7 and `relic_of`/`aspect_of` in `util.blood:130-136`, `progress.blood:244-252`. Mirror purchase and Relics cycling verified live.
- **Route map/HUD at 9 stages — works** (9 nodes in three 3-node bands, current/cleared states, "STAGE X OF 9"; live stage-5 map matches current Act II boss node). Death/ledger/ARIA copy is updated to 9.

---

## 2. Top remaining blockers to a genuine 9–10

### 1. The game no longer resists a one-note player — difficulty and health economy are inverted

This is the headline problem. The checked-in legal bot with `--policy=basic` (light, cast and dash only; it cannot use heavy, Ω or any art) now **clears all nine stages**: 114 kills, 10 drafts, 12 hits, 7:52 game time, ending at 5/8 HP. The adaptive bot clears in 6:38 with the **same 12 hits**, ending at 8/8. Basic bot boss times are 99.0 s / 93.4 s / ~142.5 s; adaptive is 83.8 s / 83.1 s / ~101.6 s. Arenas are 19.4 / 15.2 / 20.4 / 15.3 / 26.3 / 32.4 s for adaptive.

Why: starting at 8 HP, a player gets **+1 HP for every arena clear and every boss kill** (`progress.blood` `settle_arena_clear`; `damage.blood` `kill_boss`) — up to +9 free healing per run — plus Rest/Moon/Spirit gates, event heals and Second Wind. Ten drafts also make both policies strong even when the bot ignores most buttons. In practice, 12 hits over ~7 minutes are absorbed by the healing, so bosses deal damage without creating danger. Every new system (heavy/Ω, statuses, arts, weapon Ω) is therefore optional expression, not a requirement. Until the basic policy fails, the depth added in R15/R18 cannot be felt as depth.

### 2. "Variants", hazards and phase-2 patterns are recombinations, not authored encounters

- Variants change wave tables and one hazard pattern, but reuse the same arena plate, floor size and empty layout per biome. Hazards are single circles at the player's feet, twin circles, or an expanding ring every 3.2–4.0 s (`world.blood:38-81`); they are dodgeable with one step or a dash. They add pressure but little decision-making, and they are the only new arena content.
- Bosses still run fixed cyclic move tables (`boss.blood:40-66`). Phase 2 adds two yokai and one new geometric pattern per boss on top of the same cycle and the **same 12-frame generic attack strip** (`sheetrig.js:390-425` selects custom boss strip for every tell/strike/recover). There are no new poses, no arena change, no new phase mechanic beyond more projectiles/lanes.
- The seven-yokai roster and four behaviours are unchanged; elite variants are still stat bumps.
- Bosses now eat most of the run. Adaptive spends ~268 s of 398 s (4.5 of 6.6 min) in three boss fights that mostly reuse known tells; six arenas total ~129 s. Hades varies rooms and encounter shapes across that time; here the middle of the run is three long boss DPS checks plus six short wave rooms.

### 3. Builds and weapons improved, but are still far from Hades' verb-level depth

- Ten drafts produced **eight unique cards** for the adaptive bot (3 arts: Foxfire Step L2, Cinder Fan L2, Mirror Bulwark L1; plus Mirror Heart, Quick Draw, Thorn Petals, Moon Vow, Tempo Step) — better than six, but still three cooldown buttons + passives with two rank-ups. Only 3 active slots remain; only 3 duos exist; the 3 statuses have narrow sources and no cross-status reactions or status-driven duos; there is still no patron choice or keepsake-style draft control.
- New boons 41–47 can now genuinely reach rank 2 (source-verified: `skill_cap` in `util.blood:86-88` is used across draft/shop/events, with a dedicated Blood test). Good fix. But the pool is still small: 48 boons total, of which 15 are cooldown arts competing for 3 slots; ~half the cards are +% stats or one-line procs.
- Weapons have real Ω identities now (Tessen 360° cleave, Odachi crescent wave, Katana parry/poise) and in-hand overlays; that is a meaningful improvement. But Hina still plays the same body strip and attack kinds for all three weapons, and the three new aspects are single riders ("L3 fires a wave", "Ω costs 3 less / chill +0.4 s", "heavy poise +25% / wave +25%"). A Hades player still sees one moveset with three stat skins and three special cases.
- Pacts are three steps of +25% HP/speed/+25% Moon, not a curse system with trade-offs or mechanical modifiers.

### 4. Production cohesion and animation remain hobby-tier in a way more systems cannot hide

The core art facts from r2 are unchanged: silver-ponytail key-art Hina vs black-haired `miko` gameplay sprite; 736×414 arena plates upscaled ~2.1–2.3× into a 1680×880 world; all three variants of a biome share one stone-floor plate; statuses are 4-pixel squares; bosses' new signature moves have no new animation. Added R18 systems make the game wider but also make the seams more visible: dozens of tiny status/boon overlays sit on top of the same coarse floors and shared strips. Hades' 9–10 is substantially an art/animation/audio production achievement; with generated strips, upscaled plates and reused poses this pipeline realistically tops out below that regardless of design fixes.

### 5. Meta and narrative retention are still thin

The six new horizontal Mirror unlocks are welcome (3 keepsakes + 3 aspects; Mirror now 11 rows), and the pacts add replay value. But there is still no chamber/boss/enemy/boon-family unlock, no daily/seed mode besides typing a seed, no branching route map, and no narrative changes since R16-lite: same Kiku pool, same three epilogues, six short events (the new three reuse old illustrations and are two-choice resource swaps). After two or three clears, the only novelty is chasing higher pact tiers on the same nine stages with the same fixed boss cycles.

### 6. Cleanup regressions from the 9-stage / R18 migration (small, but real)

- **Title CONTINUE shows the wrong act at boss stages.** `host.js:126` still computes region as `Math.floor(st / 2)`: stage 2 (Vermilion Shrine boss) shows "STAGE 3 · ACT II · BOSS"; stage 5 (Bamboo boss) shows "STAGE 6 · ACT III · BOSS" (both verified live; should be `Math.floor(st / 3)`).
- **Ω and ° glyphs render as `?`** in the pixel font. `qa-shots/kagami-9.0-pause-build.png` shows `SWIFT · SLOW/CHILL HITS · ? 360? PETAL SPIN`; source strings are in `content.js:101-102`. Use "OMEGA" / "360 DEG" or add glyphs.
- **Mirror footer sits outside the panel with 11 rows.** `render.js:1958` draws the help line at `H-9` (y=351) while the panel ends at y=340; live screenshot shows it under the border overlapping the title menu hints.
- **Screen-reader copy contradicts the gate rule:** `host.js:1061` still says "walk into a ring for 0.8 seconds" while `world.blood:21` uses 0.25 s.
- **Stale showcase asset and docs:** `qa-shots/kagami-9.0-demo.mp4` is still the 6:20 six-stage R15 run (no variants, statuses, pacts, new boss patterns, or stage 9). `9.0-overhaul.md` still describes stage IDs 0..5 / bosses at 1/3/5 and "if 6 → ENDING" in its snapshot sections. The new 9-stage flow itself works (verified by sims and saves).

---

## 3. Honest verdict

**Current score: 6.2/10.** This is a real, compact action roguelite now: nine stages, three variants per biome, real statuses, real duos, real weapon specials, real boss phase-2 patterns, real pacts, working saves and map, and a legitimate 114-kill clear. It is no longer a six-room demo. It is also not yet a "good" roguelite by Hades-relative standards, because the first-time basic policy beats it, the variants are wave/hazard recombinations in unchanged rooms, and the art/animation layer has not moved.

**Realistic ceiling with this pipeline:** roughly **7.3–7.8** if the team fixes difficulty/economy, tightens builds/weapons with existing assets, and cleans up the migration bugs — a strong compact indie roguelite. **9–10 is not reachable by adding more boons, statuses or patterns to this foundation.** That requires a production step: hand-keyed weapon and boss animations, authored room/boss art at native density, a coherent Hina/character bible, new enemy/room/boss content rather than recombinations, a varied pact/heat system, and reactive narrative. With the current pack/RD-Flow/synth pipeline, treat 9–10 as a scope decision, not a balance target.

**Single highest-leverage next pass: a combat-pressure and health-economy pass gated by the bot ladder, before any new content.** Concretely: remove or sharply limit automatic +1 heals on arena/boss clear (make healing a gate/event/Mirror decision), raise enemy/boss pressure or trim player healing/draft power until **the basic light/cast/dash bot can no longer clear** (it should die by stage 4–5), and tune until the adaptive bot finishes 9 stages at 2–4/8 HP with boss medians in the 60–90 s target (current 84/83/102 s). Then re-tune hazards/variants so arenas run 30–45 s and force movement/verb use. Only after that does adding bespoke animation, room art, a 9-stage demo, or more content pay off; doing it before means more systems the player never needs.
