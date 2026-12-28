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

Still short of 8+: combat readability and spell identity (flat additive boss beams,
similar white-blue spell bursts, Vowbreak reads as ordinary sparks), arena structure
variety (one circular court recoloured per act), and hero foot planting/IK.

## Evidence

- Before/after idle and run sheets, act dressing, boss framing and mobile HUD:
  `art-review/polish/` (untracked review material).
- QA screenshots: `qa-shots/emberwake-*.png` (26, regenerated on the shipped commit).
- Automated checks: `node scripts/emberwake-qa.mjs` (46/46).
