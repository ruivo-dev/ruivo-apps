# UX / shell integration notes (`ld/ux-shell`)

The UX workstream keeps `app.js`, `gameplay.js`, `onboarding.js`, `controls.js`,
`online.js` and `version.js` untouched. Everything new lives in shell-owned
modules so the orchestrator can wire it in a small, reviewable patch.

Files added on this branch:

| File | Role |
|---|---|
| `apps/lumen-drift/shell.js` | Title slide-over ledger (Daily / About), click-or-any-key start, loading veil, modal focus contract (`inert` + Tab trap + focus restore for `#hangar`, `#controls-legend`, `#pause-overlay`), robust `O` shortcut in flight, photo focus cleanup, live aria-label mirrors |
| `apps/lumen-drift/settings.js` | `lumen-drift:settings:v1` store + DOM applier (`body.reduce-motion`, `body[data-shake]`, `--shake-scale`, …), dispatches `lumen:settings` |
| `apps/lumen-drift/pause.js` | Pause / Settings / mobile Menu sheet (`#pause-overlay`), top-bar `#menu-btn`, audio-slider mirror, `lumen:pause` / `lumen:action` events, `window.__lumenPause` |
| `apps/lumen-drift/fonts/` | Instrument Serif (roman + italic), Instrument Sans, JetBrains Mono + OFL texts |

`index.html` now loads `shell.js`, `pause.js`, then `app.js` as module scripts.
No other HTML/JS order change is required.

---

## 1. Pause → freeze the simulation (`app.js`)

`pause.js` adds `body.pause-open` and dispatches:

```js
window.addEventListener("lumen:pause", (e) => {
  // e.detail = { open, paused, reason }
});
```

Add to `app.js` (next to the existing `photo.active` freeze in `animate()`):

```js
// after the photo.active early-return block
if (document.body.classList.contains("pause-open")) {
  speedLines.visible = false;
  renderFrame();      // keep the frozen last frame on screen
  return;             // no simulate(), no audio schedule
}
```

Audio: suspend/resume with the existing context handle in the same listener:

```js
window.addEventListener("lumen:pause", (e) => {
  if (!audio) return;
  if (e.detail.open) audio.ctx.suspend().catch(() => {});
  else if (started && !photo.active) audio.ctx.resume().catch(() => {});
});
```

If you prefer not to keep rendering while paused, drop the `renderFrame()` line —
the last WebGL frame stays in the canvas (`preserveDrawingBuffer` is off, but
the compositor keeps the presented frame).

## 2. Pause actions (`lumen:action`)

`pause.js` closes the sheet, then dispatches a cancelable event:

```js
window.addEventListener("lumen:action", (e) => {
  const action = e.detail.action; // resume | photo | hangar | controls | map | replay | restart | quit
  if (action === "restart") {
    e.preventDefault();           // tell pause.js the app handled it
    restartRun();                 // your reset + startDrift-style entry (see below)
  } else if (action === "quit") {
    e.preventDefault();
    quitToTitle();
  } else if (action === "replay") {
    e.preventDefault();
    onboarding.replay();
    quitToTitle();                // title now shows the onboarding strip again
  }
});
```

`photo`, `hangar`, `controls`, `map` already have built-in fallbacks in
`pause.js` (it clicks `#photo-btn`, `#hangar-btn`, `#help-btn`, `#map-btn`
after closing), so the event handler is optional for those. `restart`, `quit`
and `replay` fall back to `location.reload()` (replay also clears
`lumen-drift:onboarding:v1`) so the menu is never dead before wiring.

Minimal `restartRun()` seam for `app.js` (reuse `startDrift()`'s reset block):
set `started = false`-equivalent state without re-showing the intro, then run
the same resets `startDrift()` does (`initOrbs`, `initVisitors`, `ecosystem.reset`,
`fauna.reset`, `ships.reset`, `structures.reset`, `gameplay.reset()`,
`wind.reset()`, `online.beginRun()`, `meta.beginRun()`, `onboarding.begin()` or
skip onboarding, reset camera + `pulse`). `startDrift()` itself early-returns
when `started` is true, so either factor its reset body into `beginRun()` or
temporarily set `started = false` before calling it and re-add the body classes.

`quitToTitle()`: remove `body.playing`, clear `body.is-onboarding`,
`body.onboarding-intro`, `hangar-open`; `intro.classList.remove("is-hidden")`;
`meta.close()`; `controls.toggleLegend(false)`; `photo.setActive(false)`;
reset `score`/HUD (`scoreEl`, `visitorChip`), suspend audio; next
`startDrift()` should reuse the fresh-start path. `online.flushRun()` before
quitting if you want the unfinished run recorded.

## 3. Settings (`settings.js` → `app.js` / `controls.js`)

Persisted JSON at `lumen-drift:settings:v1`. `window.__lumenSettings` exists
once `pause.js` runs. Every change dispatches `lumen:settings` with
`{ settings, reducedMotion, reduceFlashes, reason }` and mirrors state on
`<body>` / `:root`:

| Setting | DOM mirror | Suggested app hook |
|---|---|---|
| `sensitivity` 0.5–2.0 | `body.dataset.sensitivity` | multiply look input in `controls.js` (`MOUSE_LOOK`, right stick, touch drag) by `Number(document.body.dataset.sensitivity) \|\| 1` |
| `invertY` bool | `body.dataset.invertY` (`"1"/"0"`) | flip sign of look-Y (`lookDY`, right stick Y, touch drag, pitch keys) when `"1"` |
| `reducedMotion` `auto\|on\|off` | `body.reduce-motion` + `body.dataset.reduceMotion` | when active: `CAMERA.shake = 0`; skip/×0.35 the boost FOV kick (`fovBoost`); disable intro `idleSway`/camera roll; disable `pulse` bloom flash + collect pulse; keep gentle drift. `body.reduce-motion` already kills CSS animations/transitions and the hangar trail animation |
| `reduceFlashes` `auto\|on\|off` | `body.reduce-flashes` + `body.dataset.reduceFlashes` | soften storm lightning / season-bloom flash: replace with a slow crossfade or lower peak opacity |
| `shake` 0–100 | `body.dataset.shake`, `:root --shake-scale` (0–1) | multiply `CAMERA.shake` amplitude by `--shake-scale` (or `Number(body.dataset.shake)/100`) |
| `quality` `auto\|low\|mid\|high` | `body.dataset.qualitySetting` | resolve tier at boot (below); live change = reload or re-init caps |

Boot-time quality resolution (`app.js`, replaces the current
`qualityOverride` line):

```js
const settings = window.__lumenSettings ? window.__lumenSettings.get() : { quality: "auto" };
const qualityOverride = qualityFromSearch(window.location.search) ||
  (settings.quality !== "auto" ? settings.quality : null);
```

`?quality=` still wins, so QA links keep working. `pause.js` tells the player
quality applies on the next launch; if you want it live, listen to
`lumen:settings` and call `location.reload()` after a quality change (save is
already persisted) or re-run renderer tier setup.

Reduced motion example in `app.js` animate/simulate:

```js
const reduced = document.body.classList.contains("reduce-motion");
const fade = document.body.classList.contains("reduce-flashes");
// CAMERA.shake amplitude: shake * (reduced ? 0 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--shake-scale")) || 1)
```

`settings.js` re-applies automatically when the OS
`prefers-reduced-motion` flips while in `auto` mode, so the fields are correct
on first load without app intervention.

## 4. Loading veil (`index.html`, `shell.js`)

`<body class="is-loading">` + `#loading-veil` paint a lacquer/wordmark veil
immediately. `shell.js` lifts it automatically after `window.load` + two rAFs +
420 ms (safety net at 4.5 s). For a precise hand-off after shader warm-up call:

```js
window.__lumenShell.hideVeil();   // after renderer.compileAsync/renderer.render first frame
// or body.classList.remove("is-loading")
```

Pair with the performance workstream's startup-grace patch (ignore the first
~1.5 s of frame samples in `degradePerformance`).

## 5. Modal focus / accessibility already handled

`shell.js` watches `#hangar.is-open`, `#controls-legend.is-open` and
`#pause-overlay.is-open` via MutationObserver:

- sets `inert` on every other direct child of `<body>` while a dialog is open
  (and removes it on close), so Tab can never walk behind the dialog;
- contains Tab / Shift+Tab inside the dialog;
- restores focus to the opener when the dialog closes (compatible with the
  existing focus calls in `meta.js` and `pause.js`);
- the `O` audio mix shortcut works after closing hangar/legend from any focus
  state during flight; `Escape` in flight closes the audio popover first, then
  opens Pause;
- title ledger drawers (`Daily pilots`, `About`) trap focus themselves, close
  on Esc / scrim / ×, and make the title panel `inert` while open.

## 6. Meta / onboarding changes made inside owned files

- `meta.js`: upsell toasts (`checkAffordable`) are muted while
  `body.is-onboarding` / `body.onboarding-intro` and for the first 45 s after
  `meta.beginRun()` (called by `app.js` in `startDrift()`).
- `meta.js`: region postcard toast is muted while onboarding classes are on
  `body` (the postcard + +3 lumen are still awarded silently).
- `meta.js`: `#hangar` is rebuilt as the field locker (inline SVG ship/trail/
  postcard/upgrade plates, explicit `Unlock · N` / `Equip` / `Upgrade · N` /
  `Equipped` actions, `Account & save` collapsible `<details open>` preserving
  all IDs/labels the smoke suite drives). `#hangar-btn` is inserted before
  `#menu-btn`.
- `photo.js`: photo bar now carries a FOV slider (restored to the chase-camera
  FOV on exit), a pointer-aware gesture hint that stays visible on phones, and
  `Enter`/`P` behave as before; PNG export path unchanged.
- `minimap.js`: field-cartography palette + Instrument Sans labels; phones
  show the nearest-light distance only (single `23u`), keeping the Lights row
  visible at every size.
- `performance.js`: stats overlay is re-positioned via CSS only (bottom-left,
  above the wind pill, clear of the onboarding card). No API change.

## 7. Optional: real region captures for postcards

Postcards are now illustrated SVG plates (painted silhouette/colour per
region). If you later want live captures, the smallest seam is:

1. in `app.js` after `renderFrame()` when a region is first visited and no
   capture exists: `const url = canvas.toDataURL("image/jpeg", 0.72)` (same
   task as the render; downscale through an offscreen 640×360 canvas first);
2. persist under a new top-level key on the meta blob — `meta.state` already
   preserves unknown keys, e.g. `state.exportSave()` → add
   `postcards: { [region]: url }` via a tiny new `state.setPostcardImage(id, url)`;
3. expose it in `meta.js` `postcardArt()` as an `<image href>` layered behind
   the existing stamp frame (SVG inline `<image>` is fine offline, data URL).

Not implemented now to keep the save schema and payload small (4 JPEGs
≈ 120–200 kB would otherwise land in the cloud save blob).

## 8. Verification commands

```bash
bash scripts/build.sh
NODE_PATH=/Users/ruivo/Projects/lumen-harness/node_modules node scripts/smoke.mjs .
NODE_PATH=/Users/ruivo/Projects/lumen-harness/node_modules node scripts/test-meta.mjs
NODE_PATH=/Users/ruivo/Projects/lumen-harness/node_modules node scripts/lumen-shots.mjs docs/judging/lumen-drift/after/ux-shell
```
