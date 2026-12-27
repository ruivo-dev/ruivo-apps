# Harness mapping (pixel-motion)

Capabilities named in SKILL.md are written without tool names. Look up your harness here. If a row says "not available", do the step yourself, in order, in the main thread.

| Capability (word used in SKILL.md) | Claude Code | Codex CLI | Gemini CLI | OpenCode | Cursor | Copilot / VS Code | Goose | Amp |
|---|---|---|---|---|---|---|---|---|
| Skill location | `.claude/skills/` | `.agents/skills/` | `.gemini/skills/` or `.agents/skills/` | `.opencode/skills/`, `.claude/skills/`, `.agents/skills/` | `.cursor/skills/` | `.github/skills/` | `.agents/skills/` | unverified |
| Invoke by hand | `/name` | `$name` or `/skills` | ask by name (`activate_skill`) | ask by name | unverified | `/name` | unverified | unverified |
| Read a file | Read | shell / file tool | file tool | read tool | file tool | file tool | developer tools | unverified |
| Run a shell command | Bash | shell | shell tool | bash tool | terminal | terminal tool | shell | unverified |
| Run a shell command in the background | Bash `run_in_background` | unverified | unverified | unverified | unverified | unverified | unverified | unverified |
| Spawn a sub-agent | Agent tool; `.claude/agents/*.md` | ask "spawn an agent"; `.codex/agents/*.toml` | `.gemini/agents/*.md` | `subagent` tool; `.opencode/agents/*.md` | `.cursor/agents/` (unverified) | skill `context: fork` (experimental) | unverified | unverified |
| Several sub-agents in parallel | several Agent calls in one message | yes; cap `agents.max_concurrent_threads_per_session` | unverified | child sessions run in background | unverified | not available (unverified) | unverified | unverified |
| Message a running agent | SendMessage | steer by asking; `/subagents` | not available | unverified | unverified | not available | unverified | unverified |
| Cheap model for mechanical jobs | `model: haiku` | `model` in agent TOML | `model:` in agent file | `model: provider/model` | unverified | unverified | unverified | unverified |
| Strong model for design and hard causes | `model: opus` | `model`, `model_reasoning_effort` | `model:` | `model: provider/model#high` | unverified | unverified | unverified | unverified |
| Persistent memory file | CLAUDE.md and memory dir | AGENTS.md | GEMINI.md | AGENTS.md | rules / AGENTS.md | `.github/copilot-instructions.md` / AGENTS.md | unverified | AGENTS.md |
| Scheduled or periodic wake-up | `/loop`, `schedule` | not available (use OS cron + CLI) | not available (use OS cron + CLI) | not available (use OS cron + CLI) | unverified | unverified | unverified | unverified |
| Ask the user a question | AskUserQuestion | plain message | plain message | plain message | plain message | plain message | plain message | plain message |
| Keep a checklist | TodoWrite | plan tool | unverified | todo tool | unverified | unverified | unverified | unverified |

Cells marked unverified in this template were not confirmed from primary sources; confirm before relying on them, and replace with the exact value or "not available".

## Fallback when the harness has no skills
1. Add to the always-on file (AGENTS.md or equivalent): "For <task>, read `<path>/SKILL.md` first."
2. Or paste the SKILL.md body into the rules file or first message.
3. Read `references/` files on demand from disk; if the harness cannot read disk, paste only the one needed.

## Fallback when a capability is "not available"
- Sub-agent: do the job in the main thread, then re-read the result as a reviewer would.
- Parallel: run one after another, smallest first.
- Message a running agent: end each hand-off with a final report; start a new agent for follow-ups.
- Model choice: use the one model you have; shorten the step instead.
- Wake-up: ask the user to re-run, or use OS cron.

## This skill family

- This set needs only three capabilities: read files, open a PNG image (to look at a frame strip), and run shell commands. No sub-agents, no scheduling. In a harness that cannot show images, run the same `measure.mjs` numbers and ask the user to look at the strips.
- Install every `pixel-motion*` folder side by side in one skills directory. The skills refer to each other by name; `pixel-motion-smears/smear.js` is meant to be copied next to the act (as `_smear.js`).
- Scripts are plain Node.js (18+), ES modules, no packages. `measure.mjs` and `example-punch.js` need a checkout of patch-gg/pixelfx (MIT); run `node measure.mjs <category>/<name> --root <pixelfx folder>` from any shell.
- "Next skill: X" means: read the skill X now. Without native skill loading, open its `SKILL.md` by path.
- There are no unit tests in this set; the review script is the check.
