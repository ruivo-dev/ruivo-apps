# AGENTS.md

## Working preferences

- **Parallelize with T3 Code threads, not in-session subagents.** When a task
  splits into independent workstreams (parallel code changes, reviews,
  research), spawn T3 threads via `create_threads` / `t3_thread_launch`
  instead of running subagents inside the current session. T3 threads run
  natively and reliably; in-session subagents have crashed.
- When several threads edit the same repo, give each one its own git
  worktree and branch so parallel edits cannot collide. Merge their branches
  back into the integration branch afterwards.

## Backlog coordination

- `docs/backlog/` is the live task board (see `docs/backlog/README.md`).
  `docs/backlog/INDEX.md` is generated: `node scripts/backlog.mjs index`.
- **Never self-assign backlog items.** Work only on item IDs explicitly
  listed in your thread prompt by the orchestrator.
- Work in your own worktree/branch. Update only your own item file(s) in
  `docs/backlog/items/` (status, branch, notes with commit SHA and test
  results). Never edit another item's file.
- When your item is done and pushed, set it to `in-review` and report back:
  branch, commit SHA, files changed, tests, screenshots, follow-ups. The
  orchestrator reviews, merges, and marks it `done`.
- If you finish early, do not grab another item. Report and stop.

## Version and changelog

- `apps/lumen-drift/version.js` holds the version shown on the intro screen and
  the newest changelog entries; `CHANGELOG.md` at the repo root is the full
  history.
- When your change is merged and deployed, bump `VERSION` (minor for features,
  patch for fixes), add an entry to `CHANGELOG` in `version.js` and to
  `CHANGELOG.md`. The orchestrator does this on merge; do not bump versions for
  unmerged work.
