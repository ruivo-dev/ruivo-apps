# KAGAMI: deploy, accessibility and UI verification

*WS-6 notes for shipping KAGAMI as a static browser game. The UI modules live in
`apps/kagami/js/ui/`; the standalone harness is `apps/kagami/dev/ui-lab.html`.*

---

## 1. Ship target

- Static site: HTML, CSS, ES modules and code-native art. **No build step, no
  dependencies, no server code.**
- Internal resolution **480 × 270**, integer-scaled by the shell. Every path is
  relative, so the game runs at a domain root or in a subpath
  (`https://example.com/kagami/`).
- Entry: `apps/kagami/index.html` → `apps/kagami/js/main.js` (owned by WS-1).

## 2. Deploy checklist

Copy the **contents of `apps/kagami/`** to the host, preserving the tree
(`index.html`, `styles.css`, `js/`, `assets/`).

- [ ] Serve over **HTTPS**. ES modules do not load from `file://`.
- [ ] Keep every URL relative (`./js/main.js`, `./assets/...`). No root-absolute
      paths.
- [ ] MIME types: `.html` → `text/html`, `.js`/`.mjs` → `text/javascript`,
      `.css` → `text/css`, `.png` → `image/png`, `.webp` → `image/webp`,
      `.json` → `application/json`.
- [ ] `index.html` carries
      `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
      so touch safe-area insets resolve on notched phones.
- [ ] Include a favicon (the UI lab uses an inline data URI) so the first visit
      does not log a 404.
- [ ] Cache policy: revalidate HTML (`Cache-Control: no-cache`); JS/CSS may use
      a short `max-age` (300 s) or a versioned path. There is no service worker
      in v1.
- [ ] No directory listing needed; the host may disable it.
- [ ] Open the deployed URL on desktop and a phone. Confirm zero console errors.
- [ ] Confirm the canvas fills the window at 1×/2×/3× and stays pixel-crisp
      (`image-rendering: pixelated`, integer scale only).
- [ ] Keep the previous deploy (or commit) available for rollback.

### GitHub Pages

1. Publish the contents of `apps/kagami/` to the `gh-pages` branch (or an
   Actions artifact).
2. Enable Pages for that branch; the site lives under
   `https://<user>.github.io/<repo>/`.
3. Because all paths are relative, the subpath needs no configuration.
4. Re-run the smoke test against the published URL before announcing it.

### Rollback

Redeploy the previous artifact (or revert to the previous `gh-pages` commit).
Saves live in the player's `localStorage` under `kagami.saves.v1.*` and
`kagami.settings.v1`, so a rollback does not erase player progress.

## 3. Verification

```sh
# syntax
for f in apps/kagami/js/ui/*.js; do node --check "$f"; done

# serve the repo (ES modules need HTTP)
python3 -m http.server 8877 --bind 127.0.0.1
# open http://127.0.0.1:8877/apps/kagami/dev/ui-lab.html
```

The UI lab has deterministic hooks: `?seed=7&step=120&still=1` boots a fixed
seed, advances exactly 120 fixed steps and stops; `window.__step(n)` advances
`n` more; `window.__ui.measure(n)` returns `{ frames, avg, p95, max }` for
`n` update+draw frames; `window.__smoke` holds the smoke result.

### Headless Playwright smoke

Playwright is not a repo dependency; run it from an environment that has
`playwright` installed. The test uses `?seed=7&step=120`, then `__step`:

```js
const { chromium } = require('playwright');

const url = 'http://127.0.0.1:8877/apps/kagami/dev/ui-lab.html?seed=7&step=120&smoke=1&still=1';
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

await page.goto(url);
await page.waitForFunction(() => window.__ready === true);

const smoke = await page.evaluate(() => window.__smoke);
if (!smoke.pass) {
  throw new Error('smoke failed: ' + JSON.stringify(smoke.checks.filter((c) => !c.ok)));
}

const steps = await page.evaluate(() => window.__step(120));
if (steps !== 240) throw new Error('expected 240 deterministic steps, got ' + steps);
if (errors.length) throw new Error(errors.join('\n'));

await browser.close();
```

The same checks run from the lab's **Run smoke checks** button. They cover the
module surface, seeded determinism, the six-frame intro, save slots, binding
swaps, assist maths, colourblind telegraphs, HUD rendering at every rank, 44 px
touch targets, the screen-reader mirror, continuous-progression copy, and a
clean console.

## 4. Performance

Budgets from `docs/kagami/architecture.md` §6: **16.6 ms** per frame on desktop,
**33 ms** on mobile, fewer than 500/300 draw calls, pooled particles, no
per-frame allocations in update.

Measured UI-only cost (macOS arm64, headless Chromium, 480 × 270 canvas at 2×,
`window.__ui.measure`, update + draw):

| screen | desktop avg / p95 | mobile: 4× CPU throttle avg / p95 |
|---|---|---|
| Title | 0.20 / 0.30 ms | not measured |
| Records | 0.23 / 0.30 ms | not measured |
| HUD | 0.13 / 0.20 ms | 0.61 / 1.20 ms |
| Pause | 0.20 / 0.30 ms | 0.87 / 1.40 ms |
| Settings | 0.23 / 0.30 ms | 0.98 / 1.50 ms |
| Touch (landscape / portrait) | 0.14 / 0.20 ms | 0.61 / 1.20 ms |

The mobile profile is a 390 × 844 viewport at 2× DPR with touch enabled and
`Emulation.setCPUThrottlingRate: 4`. Even at 4× throttle the heaviest UI screen
uses under 3% of the 33 ms mobile budget. This measures the UI layer only; the
full game (world, combat, VFX, audio) must be profiled after integration.

Design for the budget:

- One 480 × 270 canvas; no per-frame canvases, gradients or `getImageData`.
- Pooled title petals (44) and a fixed star field, seeded by `createRng`.
- Menu item lists are rebuilt only when state changes (`invalidate()`), never
  per frame.
- Text is drawn as run-length pixel rects from a static 5×7 table; no font
  rasterisation, no per-glyph canvas allocation.
- Attack/telegraph telegraphs are shared frozen descriptors.
- Touch controls are a DOM overlay with CSS transforms; the stick writes a
  transform only on pointer events.

## 5. Accessibility pass

Settings live in `apps/kagami/js/ui/a11y.js` and persist under
`kagami.settings.v1` (the game shell can inject its own storage).

| Option | Values | Behaviour |
|---|---|---|
| Reduced motion | Auto / On / Off | Auto honours `prefers-reduced-motion`. On freezes parallax, falling petals, pulses, intro reveals and shake/flash scaling. |
| Screen shake | 0–100% | Scales camera shake; forced to 0 by reduced motion. |
| Bright flashes | 0–100% | Scales impact flashes (the game caps flashes at 3 per second). |
| Ambient particles | 0–100% | Petals, motes and foxfire; gameplay-neutral. |
| Colourblind telegraphs | Off / Deutan / Protan / Tritan | Switches telegraph palettes; shape and glyph stay distinct. |
| Text size | Normal / Large | Integer 1× or 2× type. Menus reflow to 5 rows with scroll. |
| High contrast | On / Off | Brighter panel and stage edges. |
| Damage taken | 100 / 75 / 50 / 25% | Assist; `assistDamage()` applies it. |
| Parry window | 100 / 125 / 150 / 200% | Assist; `assistParryFrames()` applies it. |

**Colour is never the only channel.** `telegraph(kind, settings)` returns a
descriptor with a distinct silhouette, border pattern, glyph and label:

| telegraph | shape | glyph | border |
|---|---|---|---|
| Slash | arc | shard | solid |
| Thrust | wedge | fox | dashed |
| Area | ring | mirror | dashed |
| Grab | jaws | chain | solid |
| Cast | diamond | bell | dashed |

**Remappable keys.** All ten actions (`light`, `heavy`, `dash`, `parry`,
`cast1-3`, `flip`, `ultimate`, `pause`) can be rebound in Settings → Controls.
Binding a key already in use swaps the two actions instead of creating a
conflict; Esc cancels capture; “Restore default keys” returns to J/K/Shift/L/
I/O/P/F/Space/Esc.

**Screen readers.** Canvas pixels are invisible to assistive technology, so
every menu is mirrored into an offscreen DOM menu by `syncMenuA11y()`:
`role="menu"`, `role="menuitem"`, `aria-activedescendant`, `aria-checked` for
toggles, `aria-disabled` for unavailable entries, and an `aria-live="polite"`
region that announces the focused row. The title, records and intro screens use
the same mirror. In-game action feedback beyond menus is not fully described in
v1; the mirror covers navigation, settings and records.

**Touch.** The virtual stick and three action buttons are DOM elements with at
least 44 × 44 CSS px targets, `touch-action: none`, no tap highlight, no
long-press callout, and safe-area padding via `env(safe-area-inset-*)`. Layout
adapts to portrait (stick bottom-left, action pad in a 2 × 2 grid) and
landscape (stick left, action row right). The stick is pointer-captured and
supports simultaneous stick + button presses.

**Known limits.** The canvas itself is labelled as an image; only the menu
mirror is navigable by a screen reader. Colourblind modes change telegraph
palettes rather than the whole art direction. Text size has two integer steps
because 3× does not fit a 480 × 270 menu.

## 6. UI integration notes

The UI does not import any other workstream. Everything is injected.

- `drawHud(ctx, state, art?)` accepts the documented game state
  (`player`, `stage`, `boss`, `progress`). `stage.name` and
  `stage.checkpointName` are optional: the HUD falls back to `stage.id` and
  `stage.checkpointId`. Talismans may be ids (`'blossom'`) or objects
  (`{ mark, ready, cooldown, active }`). `art` is optional; pass
  `art/palette.js` when available.
- `drawMenu(ctx, menuState, art?)` is the generic menu contract:
  `{ title, subtitle, items: [{ label, value, disabled, checked }], cursor,
  footer, x, y, w, h, scroll, textScale }`.
- `createSaveStore({ adapter, storage, now })` wraps the save contract.
  `systems/progress.js` can inject
  `{ read(slotId), write(slotId, data), remove(slotId) }`; the UI preserves
  unknown record fields. Default storage keys are
  `kagami.saves.v1.slot1..3` and `kagami.saves.v1.checkpoint`.
- `createTouchControls({ container, onAction, onMove, onDirection, actions })`
  returns `{ el, setScale, setOrientation, setActions, setSafeArea,
  setVisible, readMove, destroy }`.
- `createMenuController({ gameState, settingsStore, onEvent })` emits
  `equip`, `assign`, `travel`, `resume` and `title`; the owning systems apply
  them. It never mutates progress itself. It reads optional UI fields
  (`charms[]`, `talismans[]`, `map.stages[]`) from the injected state; missing
  arrays draw as empty.
- `createSettingsStore({ storage })` exposes `get`, `set`, `setBinding`,
  `resetBindings`, `subscribe`.

## 7. Rollback and saves

- Roll back by redeploying the previous static artifact.
- Saves are forward-only: players keep records and settings in `localStorage`.
  A UI rollback must not delete those keys. `migrateRecord()` fills missing
  fields and preserves unknown ones.
- Death is a checkpoint respawn: the UI copy never offers a run reset, and the
  checkpoint autosave is the newest record used by Continue.
