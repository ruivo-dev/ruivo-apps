# Summit Rush backlog

Live task board for the wingsuit game. One file per item in `backlog/`, one
owner per item. The orchestrator assigns items by listing their IDs in a
thread prompt - agents never self-assign.

## Statuses

`todo` → `claimed` → `in-review` → `done` (or `blocked`).

## Workstreams

| Stream | Theme | Items |
|---|---|---|
| WS-1 | Flight & camera | SR-01, SR-02 |
| WS-2 | World & hazards | SR-03, SR-04 |
| WS-3 | Atmosphere & VFX | SR-05, SR-06 |
| WS-4 | HUD, meta & audio | SR-07, SR-08 |

## Ground rules for threads

- Work only on the item IDs in your thread prompt, in your own worktree/branch.
- Only edit files listed under **Files** in your item. `src/main.js` is
  integration-owned: keep any edit to it minimal and mention it in your report.
- Update only your own item file(s): status, branch, notes with commit SHA and
  test results.
- Validate: `node --check` every file you touch, then serve `dist/` and fly a
  run in the browser. No console errors.
- Report branch, commit SHA, files changed, tests, and follow-ups.
