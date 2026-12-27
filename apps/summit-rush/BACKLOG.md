# Summit Rush backlog

Live task board for the wingsuit game. One file per item in `backlog/`, one
owner per item. The orchestrator assigns items by listing their IDs in a
thread prompt - agents never self-assign.

## Statuses

`todo` → `claimed` → `in-review` → `done` (or `blocked`).

## Workstreams

| Stream | Theme | Items |
|---|---|---|
| WS-1 | Flight & camera | SR-01, SR-02, SR-29, SR-64 |
| WS-2 | World & hazards | SR-03, SR-04, SR-15, SR-35, SR-38, SR-39, SR-53, SR-56, SR-60 |
| WS-3 | Atmosphere & VFX | SR-05, SR-06, SR-41 |
| WS-4 | HUD, meta & audio | SR-07, SR-08 |
| WS-5 | Characters | SR-09, SR-10, SR-52 |
| WS-6 | Mountains | SR-11, SR-12, SR-47, SR-54, SR-57, SR-59 |
| WS-7 | Progression UX | SR-13, SR-14, SR-42 |
| WS-8 | Depth & mastery | SR-16 - SR-20, SR-34, SR-36, SR-37, SR-40, SR-58, SR-62, SR-63, SR-65 |
| WS-9 | Terrain & survival | SR-21, SR-22, SR-30 |
| WS-10 | Speed juice | SR-23, SR-24 |
| WS-11 | Presentation | SR-25, SR-26, SR-27, SR-33, SR-43, SR-44, SR-45, SR-46, SR-48, SR-50, SR-61, SR-66, SR-67, SR-68, SR-69, SR-70, SR-71, SR-72, SR-73, SR-74, SR-75, SR-76, SR-77, SR-78, SR-79, SR-80 |
| WS-12 | Polish & audit | SR-28, SR-31, SR-32, SR-49, SR-51, SR-55 |

## Progression foundation (shipped by the orchestrator)

`src/profile.js` (XP, levels, unlocks, persistence), `src/characters.js`,
`src/maps.js`, `src/models.js`, plus the select pickers on the start screen
and XP on the run summary. Rules live in `profile.js` only - UI must read
them from there.

## Ground rules for threads

- Work only on the item IDs in your thread prompt, in your own worktree/branch.
- Only edit files listed under **Files** in your item. `src/main.js` is
  integration-owned: keep any edit to it minimal and mention it in your report.
- Update only your own item file(s): status, branch, notes with commit SHA and
  test results.
- Validate: `node --check` every file you touch, then serve `dist/` and fly a
  run in the browser. No console errors.
- Report branch, commit SHA, files changed, tests, and follow-ups.
