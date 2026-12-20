# KAGAMI backlog

The live task board for KAGAMI. Same protocol as `docs/backlog/README.md`:
one file per item, an owner per item, no self-assignment, one worktree per
thread.

```
docs/kagami/backlog/
  README.md   this protocol
  INDEX.md    generated table (do not edit by hand)
  items/KG-001.md
```

Tool: `node scripts/backlog.mjs --root docs/kagami/backlog <command>`.

```
node scripts/backlog.mjs --root docs/kagami/backlog list --status todo
node scripts/backlog.mjs --root docs/kagami/backlog show KG-001
node scripts/backlog.mjs --root docs/kagami/backlog index --title "KAGAMI backlog index"
```

Statuses: `todo`, `claimed`, `in-review`, `done`, `blocked`.

Workstreams and branches:

| ws | name | branch |
|---|---|---|
| WS-1 | Engine and foundation | `kagami/ws1-engine` |
| WS-2 | Combat and bosses | `kagami/ws2-combat` |
| WS-3 | Art and VFX | `kagami/ws3-art` |
| WS-4 | World and content | `kagami/ws4-content` |
| WS-5 | Audio | `kagami/ws5-audio` |
| WS-6 | UI, accessibility and ship | `kagami/ws6-ui` |

Rules: an agent updates only its own items (status, branch, updated date,
Notes with commit SHA, tests, screenshots). The orchestrator reviews, merges
and marks items `done`.
