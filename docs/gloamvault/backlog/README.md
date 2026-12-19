# Gloamvault backlog

A live, in-git backlog for Gloamvault. It exists so multiple agent threads
can work in parallel without picking up each other's tasks.

## Structure

```
docs/gloamvault/backlog/
  README.md          this protocol
  INDEX.md           generated table of every item (do not edit by hand)
  items/GV-001.md    one file per item, with front matter
```

An item file looks like:

```
---
id: GV-002
title: Meta progression shop
workstream: GS-2
status: todo
owner: null
branch: null
updated: 2026-12-19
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
| `done` | merged to `main` (and deployed) |
| `blocked` | cannot proceed; see Notes |

## Workstreams

| stream | area |
|---|---|
| GS-1 | Combat: enemies, bosses, elites, feel |
| GS-2 | Meta: persistent progression, shop, unlocks, save |
| GS-3 | World: dungeon generation, room variety, hazards, relics |
| GS-4 | Presentation: art, audio, mobile, accessibility |
| GS-5 | Product: daily seed, sharing, achievements, stats |
| GS-6 | Quality: balance, performance, automated tests, docs |

## Ownership rules (how agents avoid collisions)

1. **Never self-assign.** Only the orchestrator assigns items. An agent works
   only on the item IDs listed in its own thread prompt.
2. One item belongs to exactly one `owner` (a branch or thread name) at a
   time. `owner` is set in the item file by the orchestrator.
3. Each thread works in its **own git worktree/branch**, never in the shared
   checkout or another thread's worktree.
4. An agent updates **only its own item file(s)**: set `status: in-review`,
   `branch`, `updated`, and add a Notes line with the commit SHA and test
   results. Never edit another item's file.
5. Stay inside the files your item lists under **Touch**. If you need a shared
   file that another item owns, report back to the orchestrator instead of
   editing it silently.
6. Do **not** regenerate `INDEX.md` and do **not** bump versions or changelogs
   from a worker thread. The orchestrator does both on merge.
7. If an agent needs something outside its item (shared file conflict, a bug
   in another module), it reports back to the orchestrator.

## Orchestration loop

1. Read the board:
   `node scripts/backlog.mjs list --root docs/gloamvault/backlog --status todo`
2. Pick the next items, respecting the dependency notes in each item.
3. For each item: set `owner` + `status: claimed` with
   `node scripts/backlog.mjs set GV-002 status=claimed owner=gv-meta --root docs/gloamvault/backlog`,
   commit on `main`, push.
4. Spawn a T3 thread per item group, with its own worktree, and paste the
   item IDs into the prompt.
5. When a thread reports back, review its branch, merge, mark `done`,
   regenerate the index
   (`node scripts/backlog.mjs index --root docs/gloamvault/backlog --title "Gloamvault backlog index"`),
   push.

## Notes

- Push claims early: the doc on `origin/main` is the source of truth.
- A stale claim (older than ~24h with no branch activity) can be reclaimed by
  the orchestrator after a note in the item file.
- Gloamvault deploys from `main` (GitHub Pages -> apps.ruivo.dev). There is
  no separate integration branch yet; feature branches merge straight to
  `main` via PR.
