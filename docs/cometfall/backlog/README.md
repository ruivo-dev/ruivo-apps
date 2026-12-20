# Cometfall backlog

Live task board for Cometfall, same protocol as the Lumen Drift board:
one file per item, statuses `todo -> claimed -> in-review -> done` (or
`blocked`), and an orchestrator thread owns assignment.

- `INDEX.md` is generated from the item front matter.
- Work only on item IDs your thread prompt lists.
- Update only your own item files; report branch, commit, tests, screenshots.

Regenerate the index:

```sh
node scripts/cometfall-backlog.mjs index
```
