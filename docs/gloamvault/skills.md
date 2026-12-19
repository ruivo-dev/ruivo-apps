# Gloamvault agent skills

Project-level skills for Gloamvault threads live in `.opencode/skills/`
(OpenCode discovers them automatically for any session working in this repo).
They are curated from [MengTo/Skills](https://github.com/MengTo/Skills)
(MIT, © 2026 Meng To) - see `.opencode/skills/.notice.md` for attribution.

Nothing under `.opencode/` ships: `scripts/build.sh` only copies `portal/` and
`apps/*/` into `dist/`.

## Installed

| Skill | Use it for |
|---|---|
| `pixel-game` | 2D browser action-game architecture: fixed-step loop, hitstop, sprite strips, enemy state machines, telegraphs, hit feel, HUD, save, menus, headless-test hooks |
| `design-action-combat` | Attack timing, dodge/guard windows, contact, boss phases, combat feedback, deterministic combat tests |
| `tune-enemy-ai` | Aggro, spacing, attack choice, telegraphs, retreats, boss behavior, AI regression tests |
| `create-game-vfx` | Readable, performance-safe effects: impacts, status effects, trails, telegraphs, quality tiers, reduced-motion |
| `design-game-encounters` | Arena layout, enemy composition, spawn pacing, objectives, reward cadence, difficulty validation |
| `animated-pixel-backgrounds` | Living 2D backdrops: parallax, drifting clouds, embers, motes, fireflies, fog, rain, light shafts |
| `build-game-audio-feedback` | Action SFX, combat layers, music states, mix priorities, mute, mobile audio unlock |
| `test-playable-web-games` | End-to-end browser QA: deterministic fixtures, controls, mobile, save flows, console checks, perf smoke tests |
| `ship-web-games` | Release builds, deployment verification, release notes, rollback readiness |
| `game-dev-combat-animation` | A written standard for combat animation readability and per-frame review |
| `game-dev-combat-skill-polish` | Score combat skills out of 10 with blind judges, then raise the weakest ones |
| `build-elemental-spells` | Fire/lightning/frost spell implementation principles (targeting, travel, contact, status) |
| `no-ai-design-slop` | Passive quality gate for UI work: remove generic AI design defaults |
| `audit-ai-design-slop` | Evidence-backed anti-slop review of a screen or design code |
| `design-first-ui-prompting` | Spec-driven prompts for UI generation, typography and spacing rules |
| `workflow-score-to-target` | Rubric-scored iteration until a target score is reached |

## Using them

Ask a thread to load a skill by id (the harness exposes them as `@skill-id`)
or read `.opencode/skills/<id>/SKILL.md` directly. Threads working in a
worktree only see these skills once their worktree is based on a commit that
contains this directory.

## Updating

Re-copy the directories from the upstream repo, update the source commit in
`.opencode/skills/.notice.md`, and keep the upstream MIT notice.
