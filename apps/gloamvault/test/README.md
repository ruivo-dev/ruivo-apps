# Gloamvault smoke test

A headless-Chrome run of the whole game loop. It boots the built app and, for
each class (Warden, Strider, Emberwright), plays a complete run:

1. menu → class select → start a run,
2. move with the keyboard,
3. enter a combat room, take damage, clear it,
4. claim an upgrade,
5. pause/resume with ESC + the Resume button, then with the P key,
6. kill the Vault Sentinel,
7. descend to floor 2,
8. die and return to the main menu (and check the run was banked).

Any page error or console error fails the run.

## Run it

From the repo root:

```sh
bash scripts/build.sh
node apps/gloamvault/test/smoke.mjs
```

That is the whole command: the test starts its own static server for `dist/`
on a free port, launches its own headless Chrome, and cleans both up
afterwards.

Requirements: Node 22+ (for the global `WebSocket`), Google Chrome, python3.
There is no `npm install` and there are no dependencies - Chrome is driven
over the DevTools protocol (see `cdp.mjs`), not puppeteer.

## Environment

| variable | meaning |
|---|---|
| `CHROME_PATH` | Chrome binary, if not `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` |
| `CHROME_FLAGS` | extra Chrome flags, e.g. `--use-angle=swiftshader` |
| `HEADFUL=1` | run in a visible Chrome window |
| `BASE_URL` | use an already-running server for `dist/` (e.g. `http://localhost:8080`) instead of starting one |

To use the manual server workflow instead:

```sh
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# in another shell:
BASE_URL=http://localhost:8080 node apps/gloamvault/test/smoke.mjs
```

## Output

Each run writes a timestamped folder under `.tmp/smoke-*`:

- `report.json` - per-class steps, FPS samples, errors, timings,
- `console.log` - everything the browser logged,
- `screens/` - menu, combat, boss and game-over screenshots.

`.tmp/` is scratch and is never committed. The process exits `0` on success
and `1` on any failed step, page error or console error.
