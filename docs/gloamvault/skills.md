# Gloamvault - agent skills

Curated third-party skills live in `.opencode/skills/` at the repo root, so
every agent working in this repo (including T3 threads in worktrees based on
`main`) can load them with the `skill` tool.

Vendored from **MengTo/Skills** (MIT, © 2026 Meng To) at commit
`edf092b8dcd15d886a0e0c213bde7f0bb5d34d33`. Attribution and the full licence
text: `.opencode/skills/.notice.md`.

## Installed

| Skill | Use it for |
|---|---|
| `pixel-game` | 2D browser action-game structure, fixed-step loop, hitstop, enemy telegraphs, save/menus |
| `design-action-combat` | attack timing, dodge windows, hit contact, boss phases, combat feedback |
| `tune-enemy-ai` | aggro, spacing, attack choice, retreats, boss behaviour, AI regression tests |
| `design-game-encounters` | arena layout, enemy composition, spawn pacing, reward cadence |
| `create-game-vfx` | readable, performance-safe effects, telegraphs, damage feedback |
| `animated-pixel-backgrounds` | parallax, atmosphere, rain, embers, light shafts for menu/arena backdrops |
| `build-elemental-spells` | fire/lightning/frost spell behaviour, travel, contact, elemental reactions |
| `game-dev-combat-animation` | combat animation standards and review (mostly 3D, but the readability rules transfer) |
| `game-dev-combat-skill-polish` | scoring and polishing combat skills out of 10 |
| `build-game-audio-feedback` | action sounds, combat layers, music states, mobile audio unlock |
| `test-playable-web-games` | deterministic browser QA, controls, mobile, save flows, release checks |
| `ship-web-games` | release builds, deployment verification, smoke tests, rollback notes |
| `no-ai-design-slop` | passive quality gate while building UI |
| `audit-ai-design-slop` | evidence-backed UI review / cleanup plan |
| `design-first-ui-prompting` | spec-driven prompts for UI work |
| `workflow-score-to-target` | rubric-based "score it, then improve to target" loops |

## Conventions

- Load a skill with the `skill` tool by its exact ID (the directory name).
- Skills are guidance, not authority: the Gloamvault brief and backlog items
  win when they disagree.
- They are MIT-licensed third-party content: do not hand-edit them in place.
  To update, re-copy from upstream and update the commit hash in
  `.opencode/skills/.notice.md`.
- Skills are not shipped to the browser: `scripts/build.sh` only copies
  `portal/` and `apps/*/`.
