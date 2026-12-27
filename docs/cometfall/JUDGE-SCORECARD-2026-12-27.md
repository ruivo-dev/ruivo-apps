# Abyssfall — independent judge scorecard (2026-12-27)

Build judged: **0.28.0** (live at https://apps.ruivo.dev/cometfall/).
Two independent judges scored the same 10-area rubric (each area = five 0–2 criteria = 10 points).

- Judge A (systems, balance, bosses): [thread](t3-thread://v2/770824ea-5a1b-4773-aa6e-2eda498b9c3e/mcp:772932a4-a972-4aef-89a2-0cc8d81a2fe5)
- Judge B (feel, presentation, UX/mobile): [thread](t3-thread://v2/770824ea-5a1b-4773-aa6e-2eda498b9c3e/mcp:cbeff83b-c4bb-40b8-935e-d872c95a89de)

Benchmark: shipped best-in-class pixel roguelites / arcade hybrids (Balatro, Peglin, Luck be a Landlord, classic arcade cabinets).

Scale: 10 best-in-class · 9 excellent (trained eye finds almost nothing) · 8 polished, minor nits · 7 good with a noticeable flaw · 6 acceptable with rough edges · 5 mediocre · 3–4 broken in places · 1–2 barely works.

## Scores

| # | Area | Judge A | Judge B | Conservative (lower) |
|---|---|---:|---:|---:|
| 1 | Core loop & moment-to-moment fun | 8.0 | 8.0 | 8.0 |
| 2 | Controls, physics & aiming | 7.0 | 8.0 | 7.0 |
| 3 | Scoring, combo & risk/reward | 6.0 | 8.0 | 6.0 |
| 4 | Power-up draft & build variety | 7.0 | 8.0 | 7.0 |
| 5 | Progression, meta & retention | 5.0 | 7.5 | 5.0 |
| 6 | Difficulty curve & balance | 4.0 | 7.5 | 4.0 |
| 7 | Bosses & encounter design | 6.0 | 8.0 | 6.0 |
| 8 | Game feel, juice & audio | 8.0 | 8.5 | 8.0 |
| 9 | Visuals & art direction | 8.0 | 8.5 | 8.0 |
| 10 | UX, onboarding & mobile polish | 7.0 | 8.0 | 7.0 |
| | **Total / average** | **66 · 6.6** | **80 · 8.0** | **66 · 6.6** |

No area reaches the 9 bar yet. Judge A's addendum revised balance 6→4, progression 6→5 and scoring 7→6 after a real-run autoplay (below).

## What the judges agreed on

Strengths: cohesive pixel-cabinet art direction, strong drop/juice loop, clear score/combo/jackpot HUD, readable menus, 390×730 fit, zero console errors, 23/23 logic checks.

| Priority | Blocker | Areas affected |
|---|---|---|
| P0 | **Real-run economy snowball** — Judge A's 72-run live-logic autoplay: naive bot median stage 33 (avg 27.4, max 51), skilled median 31 (avg 29.8, max 62), World-6 start median 56 (avg 52.3); 737–1,152 chips banked per run vs 155 chips total in the Chip Cage; scores in the millions. Pearl income (+2/clear, Cherry +2, Clover +1, +2 per head-start pick) and upgrades compound with no cap or late-game wall. | Balance, Meta, Scoring |
| P0 | **Boss phases are shallow or no-ops** — Dealer prints "NO GUARDS LEFT TO DEAL" and changes nothing when guards are alive; House only speeds up; Pit Boss only taxes; phase banner covers the playfield for ~1s mid-drop; boss rule exists only as a 3s toast. | Bosses, Balance, Core loop |
| P0 | **Reward scale collapse at depth** — Bell 1,250 / dud 200 / jackpot base 900+150×stage become rounding errors against multi-million scores; slot and jackpot no longer feel valuable. | Scoring |
| P1 | **Draft holes** — reroll can return a card from the previous hand (observed duplicate "Loaded Dice"); rarity is unlabeled/colour-only while Lucky Streak depends on it; owned effects are hover-only desktop and invisible on mobile; mostly passive stat cards. | Draft, Core loop, Mobile |
| P1 | **Touch-inaccessible meta/onboarding** — souvenir conditions exist only in `title` attributes; settings/reduce motion/bloom/pixel only in pause; Help omits reroll cost, slot table, boss rules, Daily and world head starts; world picker cycles silently; no Daily modifier/social hook; game-over focus empty; Esc does not close How to Play/draft/game-over. | Meta, UX, Accessibility |
| P1 | **Mobile/HUD legibility** — phone strip crowds "12.5K", values are tiny/unlabeled, world name is dropped, strip/combo/hint use a non-pixel condensed font; normal pegs reuse special-peg hues (red/yellow/green/blue), relying on rings/glyphs. | Visuals, UX |
| P2 | **Feel/controls polish** — `sim.js` anti-stuck uses `Math.random()` (Daily determinism hole); no volume sliders/shake slider/reduce-motion coverage; no first-impact trajectory hint; one narrow gate refund; popups skip odd peg hits; 44px touch target misses. | Controls, Feel, UX |
| P2 | **Boss banner / visual identity** — phases reuse the same boss sprite with rings only; add distinct phase poses/colours and keep banners off playable pegs. | Bosses, Visuals |

## Path to 9+ (prioritized)

### P0 — Economy, scoring, bosses
1. **Rebalance the real run, not only the bare sim.**
   - Stage clear grants +1 pearl (not +2); Cherry +1 or convert Clover to jackpot; remove the automatic +2 pearls per head-start pick and cap head-start picks (5–8 max); cap the pearl bank (~8–10) and convert overflow to score.
   - Dust sublinear: `8 + 2×stage + floor(sqrt(score)/50)` (or similar); total shop 600–1,000 chips so completion takes ~15–25 runs; no single run buys >10–15% of the shop.
   - Add real late-game scaling per cycle: ward count/HP, hazards/tighter gate, lower pearl income, stronger boss HP/mechanics.
   - Target: skilled bot median stage 10–15 (max <25), naive median 7–11, World 6 start ≤ +3–5 stages; chips median 25–40/run.
   - Promote Judge A's real-state bot harness into the repo/CI so balance regressions are caught; add full-run telemetry (median run length, stage histogram, chips/run) and smooth the first-boss onboarding step too (Judge B's bare-sim target: stage-5 clear ≥75% vs 96% at stage 4 — e.g. stage-5 warden HP 7→6 or one fewer ward — while keeping stages 9–10 hard). Reconcile with Judge A's real-run snowball fix: first boss should be fair for new players, late cycles should still wall veterans.
2. **Make every boss phase change the fight state.**
   - Dealer: always spawn/re-deal a fresh guard pair (or rotate/swap guards) at phases 2 and 3 — never a no-op.
   - House: phase 2 adds a second ring/wind current/sweep offset; phase 3 speeds up and reverses/hazard.
   - Pit Boss: phase 2 adds a pull/hazard or moving lane in addition to the skim; phase 3 cuts payout and closes a lane / changes formation.
   - Show the boss rule persistently on the boss bar/HUD chip (including current payout multiplier); move phase banners off the playfield or resolve them at shot end; test state delta for every boss × phase × seed.
3. **Rescale scoring to the run.**
   - Bring peg score, Bell, dud and jackpot into one scale (e.g. Bell ≥ one median drop, dud ≥25% of median; jackpot ≥10% of run score).
   - Make fever mechanical at ×3+ (e.g. +10–15% jackpot charge or payout) and state it in HUD/help.
   - Surface jackpot charge values and slot symbol payoffs before the spin; show next-jackpot projection.

### P1 — Draft, meta, UX/mobile
4. **Draft fixes:** reroll must exclude the entire previous hand (1,000-reroll test); add rarity chip/shape + grayscale-readable legend; tap/hover owned power-ups on desktop and phone (build drawer with stack counts/effects); add 3–4 behaviour-changing epics; add skip-for-pearl; audit pick rates (12–35% band).
5. **Meta/retention:** 12–18 souvenirs with visible unlock copy + skin previews on touch; cost tiers/capstones; Daily rotating modifier + 7-day calendar + shareable result grid; explicit world list sheet with locks, blurb and head-start picks.
6. **Onboarding/accessibility/mobile:** title Settings sheet (reduce motion, bloom, pixel, SFX/Music volume, shake, drop speed), first-run 3-beat contextual tutorial (aim ward → drop → updraft/gate), complete help (slot table, reroll cost, bosses, Daily, worlds, inputs), Esc closes every modal + focus trap, game-over focus on "One more run", ≥44px touch targets, semantic live HUD (not display:none-only), neutralise regular peg colours (or highlight-specials toggle), pixel font/labels/padding/world name on phone HUD.

### P2 — Controls, feel, content depth
7. Seed anti-stuck physics from the run RNG (Daily replay determinism test: same seed + inputs → identical outcome across 10 runs).
8. Gate forgiveness radius 1.0→1.35 and slow the gate ~35% while a ball is low; optional faint first-impact trajectory preview; hold-to-speed-up dead drops; cap natural drop length ≤15s.
9. Guarantee a stage twist from stage 2 (or add a second objective) for within-stage variety; add one extra mid-drop lever beyond updraft.
10. Every-hit popup option, shake/flash/reduce-motion pass, boss-phase audio sting, haptics on ward break/jackpot, phase-distinct boss silhouettes/poses/colours.

## Judge B specifics to fold into the pass
Judge B's report is the source for the feel/UX half of the plan; the concrete asks not already spelled out above:
- **Core loop:** add a visible mid-table beat (e.g. a hot peg at combo ×3 or a table modifier revealed at spawn); verify ≥2 non-aim decisions per drop in tables 1–5 and ≥90% of testers use an updraft by table 2.
- **Controls:** optional first-bounce trajectory hint; short-range aim-snap/hold on touch drag; deterministic Daily test (same seed + inputs → identical replay ×10).
- **Scoring:** touch-accessible jackpot legend (+5 crystal hit, +8 crystal pop, +2 ward, +4 lucky, +3 gate, +15 boss, +12 Lucky 7 / +36 triple) and pre-spin slot symbol payoff table; fever payoff stated in How to Play (×1.25 jackpot charge or +5% payout); 5-player comprehension check ≥4/5 can name what charges jackpot and each symbol.
- **Draft:** rewrite Wardbreaker as a trade-off card (e.g. "wards take 1 extra hit, pay double jackpot and +30% score on hit"); add 3–4 behaviour-changing epics (echo on ward break, updraft blast, every 3rd drop twin); build rail tappable on phone; upgrade-pair matrix test ≥5 worthwhile synergies; every card benefit stated in ≤1 line.
- **Meta:** inline souvenir unlock descriptions + skin swatch previews (all 6 readable without hover at 390px); "House Rules"/ascension tier after World 6 paying bonus chips; Daily streak + yesterday's result + top score surfaced on title; a returning player can name 3 next goals.
- **Bosses:** add a 4th–6th boss or new mechanic per 15-stage cycle so the 6 worlds don't repeat only 3 fights; examples — House adds a moving shadow-peg sweep, Dealer seals one updraft slot at phase 3, Pit Boss visibly launches a pearl-steal projectile; verify first-time viewers can name each boss gimmick.
- **Feel/audio:** settings on title with SFX/music volume sliders and a preview chime; distinct boss-phase audio sting / boss-tier music layer; popup on every peg hit or a setting; Vibration API haptics on ward break/jackpot; 5-person playtest rates hits "punchy" ≥4/5. (Judge B could not audition audio by ear in headless Chrome; audio was source-audited only.)
- **Visuals:** first-glance test — ≥90% of special pegs identified in <1s on 390px captures after neutralising normal pegs; mobile score panel 4–6px padding so "12.5K" never touches the border; world name on phone HUD.
- **UX:** rename "Release ledger" to "Changelog" or "Version log"; explicit world chooser sheet (locked/unlocked, blurb, head-start picks); Slot symbols + all input methods in How to Play; pause toggles ≥44px on 390px; 5-user first-run test completes first drop without asking "what do I do?".
- **Judge B's test result:** 23/23 logic checks, zero console/page errors, no overflow at 390×730 on title/how-to/ledger/game/pause/draft/run-over/Chip Cage; two headless QA timeouts were Chrome concurrency contention and passed sequentially, not a game defect.

## Evidence
- Judge A: live desktop runs (60.5 fps, 772ms boot, real pointer drop, updraft, jackpot takeover), balance sim, 72-run autoplay (`/tmp/opencode/judge-A/bot-runs.json`, `bot-runs.mjs`, `bot-runs.log`), source audit.
- Judge B: live desktop + touch phone runs at 1280×800 and 390×730 (title, how-to, ledger, Chip Cage, gameplay, drops, updraft, pause, draft, run-over, bosses 5/10/15/25/30, Daily), QA logs, measurements, source audit.
- Both: `node scripts/test-cometfall.mjs` → 23/23 pass; no console errors; no 390×730 overflow.
