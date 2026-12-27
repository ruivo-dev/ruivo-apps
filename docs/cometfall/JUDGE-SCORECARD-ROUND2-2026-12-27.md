# Abyssfall — independent judge scorecard, round 2 (2026-12-27)

Build judged: **0.33.0** (after five shipped phases from 0.28.0).
Same two judges, same 10-area rubric and anchors as round 1.

- Judge A (systems, balance, bosses): [thread](t3-thread://v2/770824ea-5a1b-4773-aa6e-2eda498b9c3e/mcp:772932a4-a972-4aef-89a2-0cc8d81a2fe5)
- Judge B (feel, presentation, UX/mobile): [thread](t3-thread://v2/770824ea-5a1b-4773-aa6e-2eda498b9c3e/mcp:cbeff83b-c4bb-40b8-935e-d872c95a89de)

## Scores

| # | Area | Judge A 0.28 → 0.33 | Judge B 0.28 → 0.33 | Conservative |
|---|---|---:|---:|---:|
| 1 | Core loop & moment-to-moment fun | 8 → 9 | 8.0 → 8.5 | 8.5 |
| 2 | Controls, physics & aiming | 7 → 8 | 8.0 → 8.5 | 8.0 |
| 3 | Scoring, combo & risk/reward | 6 → 9 | 8.0 → 8.5 | 8.5 |
| 4 | Power-up draft & build variety | 7 → 9 | 8.0 → 8.5 | 8.5 |
| 5 | Progression, meta & retention | 5 → 8 | 7.5 → 8.5 | 8.0 |
| 6 | Difficulty curve & balance | 4 → 8 | 7.5 → 8.5 | 8.0 |
| 7 | Bosses & encounter design | 6 → 9 | 8.0 → 9.0 | 9.0 |
| 8 | Game feel, juice & audio | 8 → 9 | 8.5 → 9.0 | 9.0 |
| 9 | Visuals & art direction | 8 → 9 | 8.5 → 9.0 | 9.0 |
| 10 | UX, onboarding & mobile polish | 7 → 9 | 8.0 → 8.5 | 8.5 |
| | **Total / average** | **66 → 87 · 8.7** | **80 → 86.5 · 8.7** | **85 · 8.5** |

All prior blockers verified fixed: Dealer no-op, reroll duplicates, Wardbreaker copy, build inspection/skip, souvenir touch info, title Settings, slot/jackpot values in help, world chooser, neutral special-vs-normal pegs, phone HUD area name, House Rules, Daily rule/calendar/share, tutorial/Esc/focus, 642-chip perk track, 12 souvenirs/8 skins, 6 bosses with state-changing phases.

## Path to 10s (merged)

| Area | Current blocker | Concrete change |
|---|---|---|
| 1 Core loop (8.5) | One reactive verb; static table within itself | Add one mid-table event (golden/hot peg at ×3, one-shot bonus lane) and a second post-release action (updraft lift vs pull-to-aim); verify p50 drop 6–10s, p95 ≤14s, ≥1 intentional mid-drop action per 2 drops. |
| 2 Controls (8.0) | Preview off by default, straight line; touch/gamepad parity unverified | Default-on faint first-bounce/impact prediction (auto-off under reduce motion), move actual moving-guard/boss arrival sampling into preview, touch-specific copy ("drag"), touch aim snap option, run mouse/keyboard/pad/touch parity at 390×730 & 390×844, gate refund 50–70%. |
| 3 Scoring (8.5) | Values only in How to Play; no risk decision | Surface +5/+8/+2/+3/+15/+12 micro-labels at sources, symbol legend inside slot cabinet before spin, "FEVER · ★ +25%" chip next to combo; add one opt-in risk choice (overcharge jackpot ×1.5 or bank it), show projected payout; verify jackpot ≥10% of run score, Mega ≤10% drops, Colossal ≤2%. |
| 4 Draft (8.5) | 13+/20 picks passive % | Add 4–6 more behaviour-changing cards (updraft blast, ward-break chain, slot-symbol synergy), "what this stacks into" hint on hover/long-press, weight ≥1 epic per two drafts after W2; verify pick-rate floor ≥12%, ceiling ≤35%, 5 viable archetypes. |
| 5 Progression (8.0) | Skins are tints; House Rules only HP/chips; local-only Daily | Per-tier rule modifiers (e.g. no gate +1 pearl, moving wards), skins changing trail/particles, Daily/weekly leaderboard or rival ghost + weekly modifiers, more House Rules tiers/milestones. |
| 6 Balance (8.0) | Non-monotonic stages 7–10; bot medians 9–11 rarely reach W4–6; bare sim vs real-run unwired | Smooth stages 7–10 (target 73/76/80/84/80) and lift W2–W3 survival to skilled median 14–16; publish run-length histogram; add `cometfall-runs` bands to CI; verify 3 seeds ×24+ trials, skill median 9–12? Keep target 12–15 compromise and max ≤25, chips 25–45. |
| 7 Bosses (9.0) | Phases mostly speed/range/guards/tax; repeat per cycle | One telegraphed attack pattern per phase (new geometry/hazard, not just modifiers), per-cycle boss variants under House Rules, live payout in boss chip; scripted clear 60–90s; test each phase board delta. |
| 8 Feel/audio (9.0) | Odd-hit popup thinning; fever boost quiet; no boss audio layer; audio not auditioned | Every-hit score default (or cleaner thinning design), distinct fever sting + boss phase stinger/music layer, flash-intensity setting + haptic opt-out, cap flashes <3/s, record audio levels/headroom, measure reduced-motion/shake-off captures. |
| 9 Visuals (9.0) | New layout bugs + boss phases effect-led | Fix desktop intro banner overflow into side rails; clamp/wrap banner to board; give each boss 2 distinct phase silhouette/pose changes; phone HUD density/OCR check. |
| 10 UX/mobile (8.5) | Pause buttons 29px; overlay collisions; phone How-to/boss strip/Chip Cage clipping | Make all `.menu .btn` ≥44px at ≤480px; remove duplicate pause toggles; single overlay stack so tutorial/twist/boss chip never collide above the board; top margin for phone How-to over slot reels; shorten/row-wrap boss strip; Chip Cage phone text ≥10px with full requirement visible; touch-specific tutorial copy; exact 390×730 capture, screen-reader walkthrough, extend tutorial to draft/first boss. |

## New bugs found in round 2 (fix first)
- Desktop intro banner ("BRASS LOBBY · HOT ROLL") overflows the board frame into both side rails at 1280×800.
- Fresh-save boss/twist tables collide: tutorial pill + twist intro hint + boss rule chip on the same bottom row (clipped "TWO EXTRA PEA…", "CRYSTALS DOU…", "ARDS LIVE"); clean only once tutorialDone.
- Pause menu buttons measure 250×29px at 390×730 (below 44px); other menu screens not exhaustively measured.
- Phone boss strip truncates ("THE VAULT · SHIELD"); Chip Cage phone text ~7–8px and "+1 gate refund each…" truncates.
- Phone How-to heading overlaps the background slot reels; tutorial says "drag or A/D" on touch.

## Evidence
- Judge A: live/source parity, `test-cometfall.mjs` 27/27, bare sim 250×6, QA ux/progress/boss/reroll PASS, code/source audit; bot re-run not completed at cutoff.
- Judge B: live desktop 1280×800 + phone 390×730 screenshot flows (title, how, settings, world, meta, draft, build, pause, bosses 5/10/15/20/25/30 with/without tutorial, Daily), QA ux/boss/progress/daily, bot observed W6 median 26; no layout overflow reported by metrics but screenshots show the banner/overlay issues above.
