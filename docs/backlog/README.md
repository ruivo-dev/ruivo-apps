# Lumen Drift backlog

A live, in-git backlog of follow-up work for Lumen Drift. It exists so
multiple agent threads can work in parallel without picking up each other's
tasks.

## Structure

```
docs/backlog/
  README.md          this protocol
  INDEX.md           generated table of every item (do not edit by hand)
  items/LD-001.md    one file per item, with front matter
```

An item file looks like:

```
---
id: LD-001
title: Add reed plumes along river banks
workstream: WS-3
status: todo
owner: null
branch: null
updated: 2026-12-17
---
## Goal
...
## Acceptance
...
```

## Statuses

| status | meaning |
|---|---|
| `todo` | unclaimed, ready |
| `claimed` | assigned to a thread, work in progress |
| `in-review` | branch pushed, waiting for the orchestrator to review/merge |
| `done` | merged to `lumen-drift` (and deployed when it is merged to `main`) |
| `blocked` | cannot proceed; see Notes |

## Ownership rules (how agents avoid collisions)

1. **Never self-assign.** Only the orchestrator thread assigns items. An
   agent works only on the item IDs listed in its own thread prompt.
2. One item belongs to exactly one `owner` (a branch or thread name) at a
   time. `owner` is set in the item file by the orchestrator.
3. Each thread works in its **own git worktree/branch**, never in the shared
   checkout or another thread's worktree.
4. An agent updates **only its own item file(s)**: set `status: in-review`,
   `branch`, `updated`, and add a Notes line with the commit SHA and test
   results. Never edit another item's file.
5. If an agent needs something outside its item (shared file conflict, a bug
   in another module), it reports back to the orchestrator instead of fixing
   it silently.
6. When a branch is merged, the orchestrator sets `status: done` on
   `lumen-drift` and regenerates `INDEX.md`.

## Orchestration loop

1. Read the backlog: `node scripts/backlog.mjs list --status todo`.
2. Pick the next items (respect workstream dependencies in
   `docs/lumen-drift-workstreams.md`).
3. For each item: set `owner` + `status: claimed` with
   `node scripts/backlog.mjs set <id> status=claimed owner=<branch>`,
   commit on `lumen-drift`, push.
4. Spawn a T3 thread per item group, with its own worktree, and paste the
   item IDs into the prompt.
5. When a thread reports back, review its branch, merge, mark `done`,
   regenerate the index, push.

## Notes

- Push claims early: the doc on `origin/lumen-drift` is the source of truth.
- A stale claim (older than ~24h with no branch activity) can be reclaimed by
  the orchestrator after a note in the item file.
- The game's deploy branch is `main` (GitHub Pages); `lumen-drift` is the
  integration branch.
- **Automation**: an "orchestration tick" runs every 45 minutes (T3
  automation, 7-day window, created 2026-12-18 for LD-012). Each tick merges
  and releases any finished branch, then dispatches the next wave from the
  `todo` queue and adds new follow-ups as items, so the queue never runs dry.
  Pause it from the automations list if you want to take the wheel.
