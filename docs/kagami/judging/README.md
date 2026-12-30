# KAGAMI judge loop

Independent, read-only judges score each release against a fixed rubric and
return P0/P1/P2 issues with evidence. The orchestrator fixes the top items,
re-runs `blood/build.sh`, `kagami-core-check.mjs` and `kagami-qa.mjs`, then
asks a fresh judge pass. No tracked file is edited by judges.

## Score history (holistic game-dev judge)

| Version | Overall | Main blockers |
|---|---:|---|
| 7.9 Reliable | 5.8 | 3-arena vertical slice; AI/Pen art split; 2–3 PNG cutout puppets; shallow run/build; 16 kHz mono loops |
| 9.0 Blood Moon — round 1 | 6.8 | VFX whiteouts (FX re-spawn bug), hold-cleave dominant, no weapon visuals, thin run breadth, 16 kHz audio |
| 9.0 Blood Moon — round 2 | 6.8 → **7.4** | shop mislabel, gate auto-pick, hub hotspot, Thief lanes, dash-atk DPS, audio |
| 9.0 Blood Moon — round 3 | 6.8 → **7.4** → **7.8** | art **6.1 → 6.7 → 6.9**; fixes verified; heavy-mash P1 open |
| 9.0 Blood Moon — round 4 | 6.8 → 7.4 → 7.8 → **8.0** | art **6.1 → 6.7 → 6.9 → 7.5**: procedural cast replaced by CC0 Sengoku sprite sheets + pixel FX strips; heavy commit gate + light armour; boss safe-top framing; hub depth/plaque fixes; lazy music |
| 9.0 Blood Moon — rounds 5–6 | *judging next* | local RD Flow 64 key art/patron portraits/event illustrations; dash-cancel + denser elite waves + weapon FX; boss intro cards; Hades boon draft/shop/dialogue; 9 patron verb boons + mixed drafts |

## Specialist history

| Version | Animation / art | Combat | UX / a11y | Notes |
|---|---:|---:|---:|---|
| 7.7 Attuned | 5.5 | — | 6.5 | selector fixed, art still side-view cutouts |
| 7.8 True Aim | 5.0 | 6.8 | 6.6 | — |
| 7.9 Reliable | 5.2 | 6.8 | 6.6 | restored cutouts, no new art |
| 9.0 Blood Moon | *see art judge round 1* | *see game-dev round 1* | *see game-dev round 1* | Blood core + new rig/VFX/renderer |

## Round 1 artifacts (9.0)

- Briefs: `9.0-judge-brief.md`, `9.0-art-judge-brief.md`.
- QA: `qa-shots/kagami-9.0-qa-report.json` (63/63 checks, 0 errors, 0 warnings).
- Core: `apps/kagami/blood/verify-log.txt` (12/12 Blood tests),
  `node scripts/kagami-core-check.mjs` (29/29 contract checks).
- Shots: `qa-shots/kagami-9.0-*.png`, `qa-shots/rig-*.png`,
  `qa-shots/vfx-*.png`.
- Judge outputs: see `9.0-round1-gamedev.md` and `9.0-round1-art.md`.

## Loop rules

1. Judges do not edit the repo; their reports go to
   `docs/kagami/judging/9.0-roundN-*.md`.
2. P0s must be fixed before the next judge pass; P1s in impact order.
3. Every fix keeps: `blood/build.sh` green, core check 29+/29, QA 63+/63,
   0 console errors/warnings, and refreshed screenshots.
4. A score only counts when a new judge can reproduce the evidence.
