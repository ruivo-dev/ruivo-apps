# PRIMAL RIFT — Threshold Hub UI (`hub-ui.js`)

> The screen between runs where Embers become permanent Sigil ranks.
> Code: `apps/primal-rift/js/hub-ui.js` · data layer: `hub.js` · meta shape:
> `save.js`. Canvas only, no DOM, no storage.

---

## 1. What this module is

`hub-ui.js` is the **view and keyboard controller** for the Threshold. It owns
no game data: it reads `hub.meta` / `hub.ranks` (built by `makeHub(meta)` in
`hub.js`) and calls `buySigil(hub, id)` when a purchase is confirmed. It never
calls `saveMeta`; the caller persists.

```
main.js  ──owns──  meta (save.js), Input, mode switch, saveMeta, newRun
                     │
                     └── hub-ui.js ──reads/writes── hub.js ──mutates── meta
```

Exports:

| Export | Kind | Purpose |
|---|---|---|
| `makeHubState(meta)` | function | create the UI state object |
| `updateHub(input, state, hub)` | function | one fixed step of keyboard handling → `{ launch, changed }` |
| `drawHub(ctx, state, hub, world, time)` | function | draw the full 1920×1080 screen |
| `HUB_TABS` | const | `['SIGILS', 'CODEX', 'OPTIONS']` |
| `CONFIRM_WINDOW` | const | seconds a purchase stays armed (1.5) |

Imports are repo-local only: `./config.js` (`SW`, `SH`) and `./hub.js`
(`SIGILS`, `sigilById`, `sigilCost`, `buySigil`).

---

## 2. API

### `makeHubState(meta) -> state`

```js
{
  tab: 0,               // index into HUB_TABS
  focus: 0,             // focused item in the current tab
  armed: null,          // { id, until } while a purchase waits for a 2nd press
  toast: null,          // { text, tone: 'good'|'bad'|'info', until }
  muted: false,         // OPTIONS toggle, for the caller to apply
  reducedMotion: false, // OPTIONS toggle, honoured by drawHub
  clock: 0,             // fallback clock if input.clock is unavailable
  hint: !meta.runs,      // first-descent hint line
}
```

`meta` is only read (to decide the onboarding hint). Nothing is mutated.

### `updateHub(input, state, hub) -> { launch, changed }`

Call once per fixed step, after `input.step(STEP)` and before drawing.

| Key (Input action) | Effect |
|---|---|
| `left` / `right` | move focus inside the current grid row |
| `up` / `down` | move focus by one grid row (4 columns on SIGILS, 2 on CODEX, 1 on OPTIONS) |
| `tab` (`tabNext` also accepted) | next tab; held `dash` (Shift) makes it previous |
| `light` (J) / `confirm` (Enter) | buy with two presses, or toggle an option |
| `pause` (Esc) | cancel an armed purchase → leave tab → clear toast |
| `restart` (R) | `launch: true` |

- **Two-press purchase.** The first press only arms the focused card
  (`state.armed = { id, until }`) and shows `PRESS J AGAIN`. A second press on
  the same card before `CONFIRM_WINDOW` calls `buySigil`. Moving focus, changing
  tab or pressing Esc disarms.
- **Held keys cannot buy.** Everything goes through `input.tap`, which consumes
  one press; `Input` ignores OS key repeat. Holding J gives exactly one press.
- **`changed`** is `true` only when a purchase mutated `hub.meta` (rank and
  Embers). That is the caller's signal to `saveMeta(hub.meta)`. Navigation,
  tab switches and option toggles are UI-only: read them from `state`.
- **`launch`** is `true` on R. The caller decides what it means (start a run,
  or go to hero select first).

### `drawHub(ctx, state, hub, world, time)`

Draws the whole screen over whatever is beneath it (it starts with a
semi-opaque backdrop, so the arena can glow through). `time` is seconds and
drives the idle animation; `world` is only a fallback for `meta`/`time`, so
`drawHub(ctx, state, hub)` is valid too. It is safe with an empty hub, an empty
tab or a missing world.

---

## 3. Screens

| Tab | Content |
|---|---|
| **SIGILS** | 4×2 grid of the eight `hub.js` Sigils: emblem, name, `RANK n / max`, effect, rank pips, next cost. Affordable cards glow gold and read `READY TO BIND`; unaffordable ones read `NEED n` in red; maxed ones read `MAX RANK`. The focused card gets a gold outline; an armed card pulses red with a countdown bar and `PRESS J AGAIN`. |
| **CODEX** | Summary plaques (runs, best depth, total Sigil ranks) and one row per **owned** Sigil with its effect and pips. With no owned Sigils it shows `NO SIGILS BOUND`. |
| **OPTIONS** | `MUTE AUDIO` and `REDUCED MOTION` toggles plus a controls reference. |

Shared chrome: `PRIMAL RIFT / THE THRESHOLD` title, Ember counter with the
best depth and run count, the tab bar, a purchase toast above the footer, and
`PRESS R TO DESCEND` at the bottom. Type is `ui-monospace` with the same
stroked text style as `hud.js`.

---

## 4. Integration steps for `main.js`

### 4.1 Bind Tab in `input.js`

`Input`'s `BIND` has no Tab entry, so `input.tap('tab')` stays false and the
browser would move focus off the canvas. Add one line to `BIND` in
`js/input.js` (the only change outside `main.js` this feature needs):

```js
Tab: 'tab',
```

J/Enter/Esc/R are already bound (`light`, `confirm`, `pause`, `restart`).

### 4.2 Import and create state

```js
import { makeHubState, updateHub, drawHub } from './hub-ui.js';
import { makeHub } from './hub.js';

const meta = loadMeta();
const hub = makeHub(meta);          // already needed by applyPermanent
world.hubState = makeHubState(meta);
```

### 4.3 Tick: let the hub own the keys

`updateHub` **consumes** presses via `input.tap`. Run it before the existing
select-mode key handling and return, or the same press will be handled twice.

Minimal version, reusing `mode: 'select'` (hub replaces hero select):

```js
if (world.mode === 'select') {
  const { launch, changed } = updateHub(input, world.hubState, hub);
  if (changed) saveMeta(hub.meta);          // persist once per purchase

  if (launch) {
    audio.init();
    music.start(audio);
    audio.play('select');
    newRun(HERO_ORDER[world.selectIndex]); // or set mode 'select' to pick a hero
  }

  if (world.hubState.muted !== audio.muted) audio.muted = world.hubState.muted;
  return;                                  // hub handled this step
}
```

Recommended shape once hero select must stay: add `mode: 'hub'` and keep the
existing `'select'` branch untouched.

```js
if (world.mode === 'hub') {
  const { launch, changed } = updateHub(input, world.hubState, hub);
  if (changed) saveMeta(hub.meta);
  if (launch) world.mode = 'select';        // hub → hero select → run
  return;
}

if (world.mode === 'select') {
  // existing hero-select code, unchanged
}
```

Start in `'hub'` instead of `'select'` if the Threshold should be the first
screen (the design puts it between title and select).

### 4.4 Render

`drawHUD` already draws hero select for `mode: 'select'`. While in hub mode,
draw the hub instead:

```js
if (world.mode === 'hub') {
  drawHub(vctx, world.hubState, hub, world, world.clock);
} else {
  drawHUD(vctx, world);
}
```

If you keep the single `'select'` mode, call `drawHub` after `drawHUD`; its
backdrop covers the select screen.

### 4.5 Persist and apply

- `saveMeta(hub.meta)` whenever `updateHub` returns `changed: true`.
- `applyPermanent(player, hub)` after every `new Player(...)` (see
  `progression.md` §4) so bought ranks actually matter.
- Optional: mirror `state.muted` onto `audio.muted`.

---

## 5. Edge cases handled

| Case | Behaviour |
|---|---|
| Zero Embers | no card arms; toast `NEED n MORE EMBERS`; cost shown in muted red |
| Insufficient Embers for one card | same, while affordable neighbours still glow |
| Maxed Sigil | `MAX RANK` / `FULLY BOUND`, buying shows `… IS MAXED`, never arms |
| Held / repeated key | `input.tap` only: one press per keydown, no auto-buy |
| Second press after the window | armed state expires; the press re-arms instead of buying |
| Focus moved or Esc | armed purchase is cancelled |
| Empty tab (e.g. CODEX before any Sigil) | empty-state panel, focus clamped, J is a no-op |
| Empty / missing hub or world in `drawHub` | falls back to `{ embers: 0, bestDepth: 1, runs: 0 }`, draws safely |
| Keyboard only | no pointer/mouse handling anywhere |

---

## 6. Validation

- `node --check` on a copy renamed `.mjs`: **OK**.
- Node harness (real `Input`, real `hub.js`, stub 2D context): **23 checks
  passed** covering initial state, zero Embers, navigation and grid clamping,
  arm → confirm purchase, held key, Esc cancel, confirm expiry, maxed Sigil,
  Tab/Shift+Tab, empty codex, OPTIONS toggle, R launch, and `drawHub` on all
  three tabs plus armed/toast/empty/missing-world variants.
- Imports: only `./config.js` and `./hub.js` (repo-local).

---

## 7. Follow-ups

- `input.js` needs the `Tab: 'tab'` binding (section 4.1).
- Hero select and the hub should eventually be separate modes with a
  transition (`title → hub → select → run`), per `DESIGN-PROGRESSION.md` §3.1.
- Future tabs from the design (Aspects, Archive, Pact Altar, Daily Rift) can be
  added by extending `tabItems`/`drawOptions`; the empty-tab path is generic.
- Greater Sigils (`Rift Memory`, `Boon Sense`, `Aspect Spark`, `Death Ward`)
  appear in `hub.js`'s `SIGILS` list when that data lands; the grid is
  count-agnostic but currently lays out 4 columns × 2 rows for eight.
- The hub hint clears after the first purchase; it could also clear after the
  first launch.
